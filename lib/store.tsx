"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import type { Account, AccountStatus, Prompt, Reference, ReferenceCategory } from "./types"
import { supabase, APP_STATE_ID, APP_STATE_TABLE } from "./supabase"
import { shrinkImage } from "./image"

interface StoreData {
  accounts: Account[]
  prompts: Prompt[]
  referenceCategories: ReferenceCategory[]
  references: Reference[]
}

interface StoreContextValue extends StoreData {
  hydrated: boolean
  saveState: "idle" | "saving" | "saved" | "error"
  addAccount: (data: Omit<Account, "id" | "createdAt">) => void
  updateAccount: (id: string, patch: Partial<Omit<Account, "id" | "createdAt">>) => void
  deleteAccount: (id: string) => void
  addPrompt: (data: Pick<Prompt, "title" | "content">) => void
  updatePrompt: (id: string, patch: Partial<Pick<Prompt, "title" | "content" | "archived" | "pinned" | "color">>) => void
  deletePrompt: (id: string) => void
  addReferenceCategory: (name: string) => string
  renameReferenceCategory: (id: string, name: string) => void
  updateReferenceCategory: (id: string, patch: Partial<Pick<ReferenceCategory, "archived" | "pinned">>) => void
  deleteReferenceCategory: (id: string) => void
  addReferences: (categoryId: string, items: Array<Pick<Reference, "url" | "platform" | "handle">>) => Reference[]
  updateReference: (id: string, patch: Partial<Pick<Reference, "avatar" | "handle">>) => void
  deleteReference: (id: string) => void
}

const StoreContext = createContext<StoreContextValue | null>(null)
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
const now = () => new Date().toISOString()

// Cada foto fica numa linha propria (id "avatar:<id>") para a linha "main" nao estourar o limite do banco.
const AVATAR_PREFIX = "avatar:"
const MAX_AVATAR_CHARS = 60_000
const BATCH_CHARS = 600_000
const LOAD_PAGE_SIZE = 40

const stripAvatars = <T extends { avatar: string }>(items: T[]): T[] => items.map((item) => (item.avatar ? { ...item, avatar: "" } : item))

async function loadAvatars(): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  for (let from = 0; ; from += LOAD_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(APP_STATE_TABLE)
      .select("id,data")
      .like("id", `${AVATAR_PREFIX}%`)
      .order("id")
      .range(from, from + LOAD_PAGE_SIZE - 1)
    if (error) throw error
    for (const row of data ?? []) {
      const avatar = (row.data as { avatar?: string } | null)?.avatar
      if (avatar) result.set(String(row.id).slice(AVATAR_PREFIX.length), avatar)
    }
    if (!data || data.length < LOAD_PAGE_SIZE) break
  }
  return result
}

async function persistState(snapshot: StoreData, saved: Map<string, string>) {
  // A linha principal (lista de perfis, contas, categorias) vai primeiro: exclusoes e edicoes nao dependem das fotos.
  const { error: mainError } = await supabase
    .from(APP_STATE_TABLE)
    .upsert({ id: APP_STATE_ID, data: { ...snapshot, accounts: stripAvatars(snapshot.accounts), references: stripAvatars(snapshot.references) } }, { onConflict: "id" })
  if (mainError) throw mainError

  const current = new Map<string, string>()
  for (const item of [...snapshot.accounts, ...snapshot.references]) if (item.avatar) current.set(item.id, item.avatar)

  let batch: Array<{ id: string; data: { avatar: string } }> = []
  let entries: Array<[string, string]> = []
  let size = 0
  const flush = async () => {
    if (batch.length === 0) return
    const { error } = await supabase.from(APP_STATE_TABLE).upsert(batch, { onConflict: "id" })
    if (error) {
      // Uma foto problematica nao pode travar as outras: tenta uma a uma e pula a que falhar.
      for (const [index, row] of batch.entries()) {
        const { error: rowError } = await supabase.from(APP_STATE_TABLE).upsert(row, { onConflict: "id" })
        if (rowError) console.log("[v0] foto nao salva, ignorada:", row.id, rowError.message)
        else saved.set(entries[index][0], entries[index][1])
      }
    } else {
      for (const [id, avatar] of entries) saved.set(id, avatar)
    }
    batch = []
    entries = []
    size = 0
  }

  for (const [id, avatar] of current) {
    if (saved.get(id) === avatar) continue
    const stored = avatar.length > MAX_AVATAR_CHARS ? await shrinkImage(avatar, 256, 0.8) : avatar
    if (size + stored.length > BATCH_CHARS) await flush()
    batch.push({ id: `${AVATAR_PREFIX}${id}`, data: { avatar: stored } })
    entries.push([id, avatar])
    size += stored.length
  }
  await flush()

  const orphans = [...saved.keys()].filter((id) => !current.has(id))
  for (let from = 0; from < orphans.length; from += 40) {
    const chunk = orphans.slice(from, from + 40)
    const { error: deleteError } = await supabase.from(APP_STATE_TABLE).delete().in("id", chunk.map((id) => `${AVATAR_PREFIX}${id}`))
    if (!deleteError) for (const id of chunk) saved.delete(id)
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [referenceCategories, setReferenceCategories] = useState<ReferenceCategory[]>([])
  const [references, setReferences] = useState<Reference[]>([])
  const [hydrated, setHydrated] = useState(false)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const pendingStateRef = useRef<StoreData | null>(null)
  const savedAvatarsRef = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const { data, error } = await supabase.from(APP_STATE_TABLE).select("data").eq("id", APP_STATE_ID).maybeSingle()
        if (error) throw error
        if (active && data?.data) {
          const parsed = data.data as Partial<StoreData>
          const loadedAccounts = parsed.accounts ?? []
          const loadedReferences = parsed.references ?? []
          // Dados antigos com foto dentro da linha "main": marca para migrar no proximo salvamento.
          if ([...loadedAccounts, ...loadedReferences].some((item) => item.avatar)) dirtyRef.current = true
          setAccounts(loadedAccounts)
          setPrompts(parsed.prompts ?? [])
          setReferenceCategories(parsed.referenceCategories ?? [])
          setReferences(loadedReferences)
        }
      } catch (error) {
        console.log("[v0] erro ao carregar biblioteca:", error)
      }
      if (!active) return
      setHydrated(true)

      try {
        const avatars = await loadAvatars()
        if (!active) return
        for (const [id, avatar] of avatars) savedAvatarsRef.current.set(id, avatar)
        const merge = <T extends { id: string; avatar: string }>(items: T[]): T[] => items.map((item) => (!item.avatar && avatars.has(item.id) ? { ...item, avatar: avatars.get(item.id)! } : item))
        setAccounts(merge)
        setReferences(merge)
      } catch (error) {
        console.log("[v0] erro ao carregar fotos:", error)
      }
    })()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!hydrated || !dirtyRef.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    pendingStateRef.current = { accounts, prompts, referenceCategories, references }
    saveTimer.current = setTimeout(async () => {
      if (savingRef.current) return
      savingRef.current = true
      setSaveState("saving")
      let failed = false
      try {
        while (pendingStateRef.current) {
          const snapshot = pendingStateRef.current
          await persistState(snapshot, savedAvatarsRef.current)
          if (pendingStateRef.current === snapshot) {
            pendingStateRef.current = null
            dirtyRef.current = false
            setSaveState("saved")
          }
        }
      } catch (error) {
        failed = true
        console.log("[v0] erro ao salvar biblioteca no Supabase:", error)
        setSaveState("error")
      } finally {
        savingRef.current = false
        if (pendingStateRef.current) {
          saveTimer.current = setTimeout(() => {
            if (pendingStateRef.current && !savingRef.current) {
              window.dispatchEvent(new Event("library-save-retry"))
            }
          }, failed ? 4000 : 500)
        }
      }
    }, 500)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [accounts, prompts, referenceCategories, references, hydrated])

  useEffect(() => {
    const retry = () => {
      if (!hydrated || savingRef.current || !pendingStateRef.current) return
      setAccounts((items) => [...items])
    }
    window.addEventListener("library-save-retry", retry)
    return () => window.removeEventListener("library-save-retry", retry)
  }, [hydrated])

  useEffect(() => {
    const warnUnsaved = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warnUnsaved)
    return () => window.removeEventListener("beforeunload", warnUnsaved)
  }, [])

  const markDirty = () => { dirtyRef.current = true }
  const addAccount = useCallback((data: Omit<Account, "id" | "createdAt">) => { markDirty(); setAccounts((items) => [{ ...data, id: uid(), createdAt: now() }, ...items]) }, [])
  const updateAccount = useCallback((id: string, patch: Partial<Omit<Account, "id" | "createdAt">>) => { markDirty(); setAccounts((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)) }, [])
  const deleteAccount = useCallback((id: string) => { markDirty(); setAccounts((items) => items.filter((item) => item.id !== id)) }, [])
  const addPrompt = useCallback((data: Pick<Prompt, "title" | "content">) => { markDirty(); setPrompts((items) => [{ ...data, id: uid(), createdAt: now(), updatedAt: now(), archived: false, pinned: false, color: "default" }, ...items]) }, [])
  const updatePrompt = useCallback((id: string, patch: Partial<Pick<Prompt, "title" | "content" | "archived" | "pinned" | "color">>) => { markDirty(); setPrompts((items) => items.map((item) => item.id === id ? { ...item, ...patch, updatedAt: now() } : item)) }, [])
  const deletePrompt = useCallback((id: string) => { markDirty(); setPrompts((items) => items.filter((item) => item.id !== id)) }, [])

  const addReferenceCategory = useCallback((name: string) => {
    const id = uid()
    markDirty()
    setReferenceCategories((items) => [...items, { id, name: name.trim(), createdAt: now() }])
    return id
  }, [])
  const renameReferenceCategory = useCallback((id: string, name: string) => { markDirty(); setReferenceCategories((items) => items.map((item) => item.id === id ? { ...item, name: name.trim() } : item)) }, [])
  const updateReferenceCategory = useCallback((id: string, patch: Partial<Pick<ReferenceCategory, "archived" | "pinned">>) => { markDirty(); setReferenceCategories((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)) }, [])
  const deleteReferenceCategory = useCallback((id: string) => {
    markDirty()
    setReferenceCategories((items) => items.filter((item) => item.id !== id))
    setReferences((items) => items.filter((item) => item.categoryId !== id))
  }, [])
  const addReferences = useCallback((categoryId: string, items: Array<Pick<Reference, "url" | "platform" | "handle">>) => {
    const created: Reference[] = items.map((item) => ({ ...item, id: uid(), categoryId, avatar: "", createdAt: now() }))
    if (created.length === 0) return created
    markDirty()
    setReferences((current) => [...created, ...current])
    return created
  }, [])
  const updateReference = useCallback((id: string, patch: Partial<Pick<Reference, "avatar" | "handle">>) => { markDirty(); setReferences((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)) }, [])
  const deleteReference = useCallback((id: string) => { markDirty(); setReferences((items) => items.filter((item) => item.id !== id)) }, [])

  return <StoreContext.Provider value={{ accounts, prompts, referenceCategories, references, hydrated, saveState, addAccount, updateAccount, deleteAccount, addPrompt, updatePrompt, deletePrompt, addReferenceCategory, renameReferenceCategory, updateReferenceCategory, deleteReferenceCategory, addReferences, updateReference, deleteReference }}>{children}</StoreContext.Provider>
}

export function useStore() {
  const context = useContext(StoreContext)
  if (!context) throw new Error("useStore deve ser usado dentro de StoreProvider")
  return context
}
