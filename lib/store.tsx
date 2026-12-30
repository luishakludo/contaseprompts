"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import type { Account, AccountStatus, Prompt, Reference, ReferenceCategory } from "./types"
import { supabase, APP_STATE_ID, APP_STATE_TABLE } from "./supabase"
import { shrinkImage } from "./image"
import { createReferenceSync, loadReferenceRows, saveReferenceRows, withLegacyItems, type ReferenceSync } from "./reference-rows"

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
// Essas linhas nunca sao apagadas automaticamente: so uma exclusao explicita poderia justificar, e o custo de manter e minimo.
const AVATAR_PREFIX = "avatar:"
const MAX_AVATAR_CHARS = 60_000
const BATCH_CHARS = 600_000
const LOAD_PAGE_SIZE = 40

// Copias de seguranca da linha "main": uma por dia e uma antes de qualquer salvamento que reduza a quantidade de itens.
const BACKUP_DAILY_PREFIX = "backup:daily:"
const BACKUP_SHRINK_PREFIX = "backup:shrink:"
const MAX_BACKUPS_PER_KIND = 30
const SHRINK_BACKUP_INTERVAL_MS = 30_000
const MAX_CONFLICT_RETRIES = 3

const EMPTY_STATE: StoreData = { accounts: [], prompts: [], referenceCategories: [], references: [] }

interface SyncState {
  exists: boolean
  rev: number | null
  base: StoreData | null
}

class ConflictError extends Error {
  constructor() {
    super("O banco foi alterado em outro dispositivo")
  }
}

let lastShrinkBackupAt = 0

const stripAvatars = <T extends { avatar: string }>(items: T[]): T[] => items.map((item) => (item.avatar ? { ...item, avatar: "" } : item))
const fillAvatars = <T extends { id: string; avatar: string }>(items: T[], avatars: Map<string, string>): T[] =>
  items.map((item) => (!item.avatar && avatars.has(item.id) ? { ...item, avatar: avatars.get(item.id)! } : item))
// A linha "main" guarda so contas e prompts. Categorias e perfis de referencia ficam em linhas proprias (lib/reference-rows.ts).
const stripSnapshot = (state: StoreData) => ({ accounts: stripAvatars(state.accounts), prompts: state.prompts })
const countItems = (state: StoreData) => state.accounts.length + state.prompts.length
const shrank = (prev: StoreData, next: StoreData) => next.accounts.length < prev.accounts.length || next.prompts.length < prev.prompts.length

async function fetchMain(): Promise<{ state: StoreData | null; rev: number | null }> {
  const { data, error } = await supabase.from(APP_STATE_TABLE).select("data").eq("id", APP_STATE_ID).maybeSingle()
  if (error) throw error
  if (!data?.data) return { state: null, rev: null }
  const parsed = data.data as Partial<StoreData> & { rev?: number }
  return {
    state: {
      accounts: parsed.accounts ?? [],
      prompts: parsed.prompts ?? [],
      referenceCategories: parsed.referenceCategories ?? [],
      references: parsed.references ?? [],
    },
    rev: typeof parsed.rev === "number" ? parsed.rev : null,
  }
}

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

async function pruneBackups(prefix: string) {
  const { data } = await supabase
    .from(APP_STATE_TABLE)
    .select("id")
    .like("id", `${prefix}%`)
    .order("id", { ascending: false })
    .range(MAX_BACKUPS_PER_KIND, MAX_BACKUPS_PER_KIND + 100)
  if (data?.length) await supabase.from(APP_STATE_TABLE).delete().in("id", data.map((row) => row.id))
}

async function saveBackup(prefix: string, id: string, state: StoreData) {
  try {
    const { error } = await supabase.from(APP_STATE_TABLE).insert({ id, data: stripSnapshot(state) })
    if (error) throw error
    await pruneBackups(prefix)
  } catch (error) {
    console.log("[v0] backup nao salvo:", error)
  }
}

async function ensureDailyBackup(state: StoreData) {
  if (countItems(state) === 0) return
  try {
    const id = `${BACKUP_DAILY_PREFIX}${new Date().toISOString().slice(0, 10)}`
    const { data } = await supabase.from(APP_STATE_TABLE).select("id").eq("id", id).maybeSingle()
    if (!data) await saveBackup(BACKUP_DAILY_PREFIX, id, state)
  } catch (error) {
    console.log("[v0] backup diario nao salvo:", error)
  }
}

// Escrita condicional: so grava se ninguem alterou a linha desde que este dispositivo a leu.
async function writeMain(snapshot: StoreData, sync: SyncState) {
  if (sync.base && shrank(sync.base, snapshot) && Date.now() - lastShrinkBackupAt > SHRINK_BACKUP_INTERVAL_MS) {
    lastShrinkBackupAt = Date.now()
    await saveBackup(BACKUP_SHRINK_PREFIX, `${BACKUP_SHRINK_PREFIX}${now()}`, sync.base)
  }

  const nextRev = (sync.rev ?? 0) + 1
  const payload = { ...stripSnapshot(snapshot), rev: nextRev }

  if (!sync.exists) {
    const { error } = await supabase.from(APP_STATE_TABLE).insert({ id: APP_STATE_ID, data: payload })
    if (error) {
      if (error.code === "23505") throw new ConflictError()
      throw error
    }
  } else {
    const query = supabase.from(APP_STATE_TABLE).update({ data: payload }).eq("id", APP_STATE_ID)
    const guarded = sync.rev === null ? query.is("data->>rev", null) : query.eq("data->>rev", String(sync.rev))
    const { data, error } = await guarded.select("id")
    if (error) throw error
    if (!data || data.length === 0) throw new ConflictError()
  }

  sync.exists = true
  sync.rev = nextRev
  sync.base = snapshot
}

// Mescla por id usando tres versoes: a base (ultima sincronizada), a local (editada aqui) e a remota (salva por outro dispositivo).
function mergeList<T extends { id: string }>(base: T[], local: T[], remote: T[]): T[] {
  const baseById = new Map(base.map((item) => [item.id, item]))
  const localById = new Map(local.map((item) => [item.id, item]))
  const remoteIds = new Set(remote.map((item) => item.id))

  const merged: T[] = []
  for (const item of remote) {
    const mine = localById.get(item.id)
    const original = baseById.get(item.id)
    if (!mine) {
      if (original) continue // apagado aqui
      merged.push(item)
      continue
    }
    merged.push(!original || JSON.stringify(mine) !== JSON.stringify(original) ? mine : item)
  }
  const added = local.filter((item) => !remoteIds.has(item.id) && !baseById.has(item.id))
  return [...added, ...merged]
}

async function resolveConflict(local: StoreData, sync: SyncState): Promise<StoreData> {
  const { state: remote, rev } = await fetchMain()
  const avatars = await loadAvatars()
  const remoteFull = remote ? { ...remote, accounts: fillAvatars(remote.accounts, avatars), references: fillAvatars(remote.references, avatars) } : null
  const base = sync.base ?? EMPTY_STATE

  sync.exists = remote !== null
  sync.rev = rev
  sync.base = remoteFull

  if (!remoteFull) return local
  return {
    accounts: mergeList(base.accounts, local.accounts, remoteFull.accounts),
    prompts: mergeList(base.prompts, local.prompts, remoteFull.prompts),
    referenceCategories: local.referenceCategories,
    references: local.references,
  }
}

async function persistState(snapshot: StoreData, saved: Map<string, string>, sync: SyncState, refSync: ReferenceSync) {
  // Referencias primeiro (so as linhas alteradas): a linha "main" so deixa de guardar a copia antiga depois que elas foram gravadas.
  await saveReferenceRows(supabase, { references: snapshot.references, categories: snapshot.referenceCategories }, refSync)
  await writeMain(snapshot, sync)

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
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [referenceCategories, setReferenceCategories] = useState<ReferenceCategory[]>([])
  const [references, setReferences] = useState<Reference[]>([])
  const [hydrated, setHydrated] = useState(false)
  const [avatarsReady, setAvatarsReady] = useState(false)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const pendingStateRef = useRef<StoreData | null>(null)
  const savedAvatarsRef = useRef<Map<string, string>>(new Map())
  const syncRef = useRef<SyncState>({ exists: false, rev: null, base: null })
  const refSyncRef = useRef<ReferenceSync>(createReferenceSync())

  useEffect(() => {
    let active = true
    ;(async () => {
      // Nunca libera a tela (e portanto nunca permite salvar) com uma lista vazia por falha de rede: tenta de novo ate carregar.
      let main: Awaited<ReturnType<typeof fetchMain>> | null = null
      let rows: Awaited<ReturnType<typeof loadReferenceRows>> | null = null
      for (let attempt = 0; active && !(main && rows); attempt++) {
        try {
          ;[main, rows] = await Promise.all([fetchMain(), loadReferenceRows(supabase)])
        } catch (error) {
          console.log("[v0] erro ao carregar biblioteca, tentando de novo:", error)
          await new Promise((resolve) => setTimeout(resolve, Math.min(2000 * (attempt + 1), 10000)))
        }
      }
      if (!active || !main || !rows) return

      const loaded = main.state
      syncRef.current = { exists: loaded !== null, rev: main.rev, base: loaded }
      refSyncRef.current = rows.sync

      // Itens que so existem na linha antiga "main" sao migrados para linhas proprias no proximo salvamento.
      const legacyCategories = loaded?.referenceCategories ?? []
      const legacyReferences = loaded?.references ?? []
      if (legacyCategories.length > 0 || legacyReferences.length > 0 || rows.needsMigration) dirtyRef.current = true
      // Dados antigos com foto dentro da linha "main": marca para migrar no proximo salvamento.
      if (loaded && [...loaded.accounts, ...legacyReferences].some((item) => item.avatar)) dirtyRef.current = true

      if (loaded) {
        setAccounts(loaded.accounts)
        setPrompts(loaded.prompts)
        void ensureDailyBackup(loaded)
      }
      setReferenceCategories(withLegacyItems(rows.categories, legacyCategories, rows.deleted))
      setReferences(withLegacyItems(rows.references, legacyReferences, rows.deleted))
      setHydrated(true)

      try {
        const avatars = await loadAvatars()
        if (!active) return
        for (const [id, avatar] of avatars) savedAvatarsRef.current.set(id, avatar)
        const base = syncRef.current.base
        if (base) syncRef.current.base = { ...base, accounts: fillAvatars(base.accounts, avatars), references: fillAvatars(base.references, avatars) }
        setAccounts((items) => fillAvatars(items, avatars))
        setReferences((items) => fillAvatars(items, avatars))
      } catch (error) {
        console.log("[v0] erro ao carregar fotos:", error)
      } finally {
        if (active) setAvatarsReady(true)
      }
    })()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!hydrated || !avatarsReady || !dirtyRef.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    pendingStateRef.current = { accounts, prompts, referenceCategories, references }
    saveTimer.current = setTimeout(async () => {
      if (savingRef.current) return
      savingRef.current = true
      setSaveState("saving")
      let failed = false
      try {
        let conflicts = 0
        while (pendingStateRef.current) {
          const snapshot = pendingStateRef.current
          try {
            await persistState(snapshot, savedAvatarsRef.current, syncRef.current, refSyncRef.current)
          } catch (error) {
            if (!(error instanceof ConflictError) || ++conflicts > MAX_CONFLICT_RETRIES) throw error
            console.log("[v0] outro dispositivo salvou antes; mesclando alteracoes")
            const merged = await resolveConflict(snapshot, syncRef.current)
            pendingStateRef.current = merged
            setAccounts(merged.accounts)
            setPrompts(merged.prompts)
            setReferenceCategories(merged.referenceCategories)
            setReferences(merged.references)
            continue
          }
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
  }, [accounts, prompts, referenceCategories, references, hydrated, avatarsReady])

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
    // Datas decrescentes por posicao: ao recarregar (ordenado por data) a lista colada continua na mesma ordem.
    const stamp = Date.now()
    const created: Reference[] = items.map((item, index) => ({ ...item, id: uid(), categoryId, avatar: "", createdAt: new Date(stamp - index).toISOString() }))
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
