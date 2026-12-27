"use client"

import { useMemo, useRef, useState } from "react"
import { ArrowLeft, ExternalLink, Facebook, Folder, Github, Instagram, Link2, Loader2, Music2, Pencil, Plus, RefreshCw, Search, Trash2, Twitch, Twitter, X, Youtube } from "lucide-react"
import { useStore } from "@/lib/store"
import { extractLinks, parseReferenceUrl, platformLabel, type Platform } from "@/lib/references"
import type { Reference } from "@/lib/types"

const platformIcon: Partial<Record<Platform, typeof Link2>> = {
  instagram: Instagram,
  tiktok: Music2,
  twitter: Twitter,
  youtube: Youtube,
  facebook: Facebook,
  twitch: Twitch,
  github: Github,
}

async function shrinkImage(dataUrl: string, size = 160): Promise<string> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext("2d")
      if (!context) return resolve(dataUrl)
      const side = Math.min(image.width, image.height)
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size)
      resolve(canvas.toDataURL("image/jpeg", 0.82))
    }
    image.onerror = () => resolve(dataUrl)
    image.src = dataUrl
  })
}

async function fetchAvatar(url: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/profile?url=${encodeURIComponent(url)}`)
    if (!response.ok) return null
    const data = (await response.json()) as { avatar: string | null }
    return data.avatar ? await shrinkImage(data.avatar) : null
  } catch {
    return null
  }
}

export function ReferencesApp() {
  const { referenceCategories, references, saveState, hydrated, addReferenceCategory, renameReferenceCategory, deleteReferenceCategory, addReferences, updateReference, deleteReference } = useStore()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [linksText, setLinksText] = useState("")
  const [feedback, setFeedback] = useState("")
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set())
  const [categoryDialog, setCategoryDialog] = useState<{ id: string | null; name: string } | null>(null)
  const queueRef = useRef<Reference[]>([])
  const runningRef = useRef(0)

  const activeCategory = referenceCategories.find((category) => category.id === activeId) ?? null
  const categoryReferences = useMemo(() => (activeCategory ? references.filter((item) => item.categoryId === activeCategory.id) : []), [references, activeCategory])
  const visibleReferences = categoryReferences.filter((item) => `${item.handle} ${item.platform}`.toLowerCase().includes(query.toLowerCase()))
  const missingAvatars = categoryReferences.filter((item) => !item.avatar && item.platform !== "outro" && !loadingIds.has(item.id))

  function pump() {
    while (runningRef.current < 3 && queueRef.current.length > 0) {
      const item = queueRef.current.shift()!
      runningRef.current += 1
      setLoadingIds((current) => new Set(current).add(item.id))
      fetchAvatar(item.url)
        .then((avatar) => { if (avatar) updateReference(item.id, { avatar }) })
        .finally(() => {
          runningRef.current -= 1
          setLoadingIds((current) => {
            const next = new Set(current)
            next.delete(item.id)
            return next
          })
          pump()
        })
    }
  }

  function loadAvatars(items: Reference[]) {
    const queued = new Set(queueRef.current.map((item) => item.id))
    queueRef.current.push(...items.filter((item) => !queued.has(item.id) && item.platform !== "outro"))
    pump()
  }

  function handleAddLinks() {
    if (!activeCategory) return
    const known = new Set(references.filter((item) => item.categoryId === activeCategory.id).map((item) => item.url))
    const parsed = extractLinks(linksText).map(parseReferenceUrl)
    const invalid = parsed.filter((item) => item === null).length
    const fresh: NonNullable<(typeof parsed)[number]>[] = []
    let duplicates = 0
    for (const item of parsed) {
      if (!item) continue
      if (known.has(item.url)) { duplicates += 1; continue }
      known.add(item.url)
      fresh.push(item)
    }
    if (fresh.length === 0) {
      setFeedback(invalid > 0 ? "Nenhum link de perfil válido encontrado." : duplicates > 0 ? "Esses perfis já estão nesta categoria." : "Cole pelo menos um link.")
      return
    }
    const created = addReferences(activeCategory.id, fresh)
    loadAvatars(created)
    setLinksText("")
    const notes = [duplicates > 0 ? `${duplicates} repetido${duplicates > 1 ? "s" : ""}` : "", invalid > 0 ? `${invalid} ignorado${invalid > 1 ? "s" : ""}` : ""].filter(Boolean)
    setFeedback(`${created.length} adicionado${created.length > 1 ? "s" : ""}${notes.length ? ` (${notes.join(", ")})` : ""}.`)
  }

  function submitCategory() {
    if (!categoryDialog || !categoryDialog.name.trim()) return
    if (categoryDialog.id) renameReferenceCategory(categoryDialog.id, categoryDialog.name)
    else setActiveId(addReferenceCategory(categoryDialog.name))
    setCategoryDialog(null)
  }

  function removeCategory(id: string, name: string) {
    if (!window.confirm(`Excluir a categoria "${name}" e todas as referências dela?`)) return
    deleteReferenceCategory(id)
    if (activeId === id) setActiveId(null)
    setQuery("")
  }

  function openCategory(id: string) {
    setActiveId(id)
    setQuery("")
    setFeedback("")
    setLinksText("")
  }

  const saveLabel = saveState === "error" ? "Erro ao salvar" : saveState === "saving" ? "Salvando..." : saveState === "saved" ? "Salvo" : ""
  const saveTone = saveState === "error" ? "text-[#fb7185]" : saveState === "saving" ? "text-[#fbbf24]" : saveState === "saved" ? "text-[#4ade80]" : "text-[#666]"

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8 sm:px-8">
      <header className="mb-7 flex items-center justify-between gap-4">
        {activeCategory ? (
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => { setActiveId(null); setQuery("") }} aria-label="Voltar para as categorias" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#242424] bg-[#111] text-[#aaa] transition hover:border-[#444] hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{activeCategory.name}</h1>
              <p className="mt-1 text-sm text-[#777]">{categoryReferences.length} {categoryReferences.length === 1 ? "referência" : "referências"}</p>
            </div>
          </div>
        ) : (
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Referências</h1>
            <p className="mt-1 text-sm text-[#777]">Perfis que te inspiram, separados por categoria.</p>
          </div>
        )}
        <div className="flex shrink-0 items-center gap-3">
          <span className={`text-[11px] font-bold ${saveTone}`}>{saveLabel}</span>
          {activeCategory ? (
            <div className="flex items-center gap-1">
              <button onClick={() => setCategoryDialog({ id: activeCategory.id, name: activeCategory.name })} aria-label="Renomear categoria" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#242424] bg-[#111] text-[#aaa] transition hover:border-[#444] hover:text-white"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => removeCategory(activeCategory.id, activeCategory.name)} aria-label="Excluir categoria" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#242424] bg-[#111] text-[#aaa] transition hover:border-[#702735] hover:bg-[#2a151b] hover:text-[#fb7185]"><Trash2 className="h-4 w-4" /></button>
            </div>
          ) : (
            <button onClick={() => setCategoryDialog({ id: null, name: "" })} aria-label="Nova categoria" className="flex h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-black transition hover:bg-[#d9d9d9]">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Categoria</span>
            </button>
          )}
        </div>
      </header>

      {!hydrated ? (
        <div className="rounded-2xl border border-dashed border-[#303030] px-6 py-16 text-center text-sm text-[#666]">Carregando...</div>
      ) : !activeCategory ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {referenceCategories.map((category) => (
            <CategoryBlock
              key={category.id}
              name={category.name}
              items={references.filter((item) => item.categoryId === category.id)}
              onOpen={() => openCategory(category.id)}
              onRename={() => setCategoryDialog({ id: category.id, name: category.name })}
              onDelete={() => removeCategory(category.id, category.name)}
            />
          ))}
          <li>
            <button onClick={() => setCategoryDialog({ id: null, name: "" })} className="flex h-full min-h-56 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#303030] bg-transparent p-6 text-[#666] transition hover:border-[#666] hover:text-white">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#151515]"><Plus className="h-5 w-5" /></span>
              <span className="text-sm font-bold">Nova categoria</span>
            </button>
          </li>
        </ul>
      ) : (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#242424] bg-[#111] p-4">
            <label htmlFor="links" className="mb-3 block text-xs font-bold uppercase tracking-wider text-[#888]">Colar links de perfis</label>
            <textarea
              id="links"
              value={linksText}
              onChange={(event) => { setLinksText(event.target.value); setFeedback("") }}
              placeholder={"Cole um ou vários links, um por linha\nhttps://instagram.com/usuario"}
              rows={3}
              className="w-full resize-y rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm text-white outline-none placeholder:text-[#555] focus:border-[#555]"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#777]" aria-live="polite">{feedback || "Instagram, TikTok, X, YouTube, Threads e mais. A foto e o @ são puxados do link."}</p>
              <button onClick={handleAddLinks} disabled={!linksText.trim()} className="rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-black transition hover:bg-[#d9d9d9] disabled:cursor-not-allowed disabled:opacity-40">Adicionar</button>
            </div>
          </section>

          {categoryReferences.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-[#242424] bg-[#111] px-4 py-3">
                <Search className="h-4 w-4 text-[#686868]" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por @..." aria-label="Buscar referências" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#555]" />
              </div>
              {missingAvatars.length > 0 && (
                <button onClick={() => loadAvatars(missingAvatars)} className="flex items-center gap-2 rounded-xl border border-[#242424] bg-[#111] px-3 py-3 text-xs font-bold text-[#aaa] transition hover:border-[#444] hover:text-white">
                  <RefreshCw className="h-3.5 w-3.5" />Buscar {missingAvatars.length} foto{missingAvatars.length > 1 ? "s" : ""} faltante{missingAvatars.length > 1 ? "s" : ""}
                </button>
              )}
            </div>
          )}

          {categoryReferences.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#303030] px-6 py-16 text-center text-sm text-[#666]">Nenhuma referência aqui ainda. Cole os links acima.</div>
          ) : visibleReferences.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#303030] px-6 py-12 text-center text-sm text-[#666]">Nada encontrado para essa busca.</div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visibleReferences.map((item) => (
                <ReferenceButton key={item.id} item={item} loading={loadingIds.has(item.id)} onDelete={() => deleteReference(item.id)} />
              ))}
            </ul>
          )}
        </div>
      )}

      {categoryDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={categoryDialog.id ? "Renomear categoria" : "Nova categoria"}>
          <div className="w-full max-w-sm rounded-2xl border border-[#292929] bg-[#111] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-extrabold text-white">{categoryDialog.id ? "Renomear categoria" : "Nova categoria"}</h2>
              <button onClick={() => setCategoryDialog(null)} aria-label="Fechar" className="rounded-lg p-1.5 text-[#777] hover:bg-[#202020] hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); submitCategory() }} className="space-y-4">
              <input autoFocus value={categoryDialog.name} onChange={(event) => setCategoryDialog({ ...categoryDialog, name: event.target.value })} placeholder="Ex.: Referências da minha conta" aria-label="Nome da categoria" className="w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm text-white outline-none placeholder:text-[#555] focus:border-[#555]" />
              <button type="submit" disabled={!categoryDialog.name.trim()} className="w-full rounded-xl bg-white px-4 py-3 text-sm font-extrabold text-black transition hover:bg-[#d9d9d9] disabled:cursor-not-allowed disabled:opacity-40">{categoryDialog.id ? "Salvar" : "Criar categoria"}</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function CategoryBlock({ name, items, onOpen, onRename, onDelete }: { name: string; items: Reference[]; onOpen: () => void; onRename: () => void; onDelete: () => void }) {
  const previews = items.slice(0, 4)
  return (
    <li className="group relative">
      <button onClick={onOpen} aria-label={`Abrir categoria ${name}`} className="flex h-full min-h-56 w-full flex-col overflow-hidden rounded-2xl border border-[#252525] bg-[#111] text-left transition hover:-translate-y-0.5 hover:border-[#555]">
        <span className="grid h-32 w-full grid-cols-4 gap-px bg-[#1a1a1a]">
          {previews.length === 0 ? (
            <span className="col-span-4 flex items-center justify-center bg-[#151515] text-[#444]"><Folder className="h-8 w-8" /></span>
          ) : (
            Array.from({ length: 4 }).map((_, index) => {
              const item = previews[index]
              return (
                <span key={index} className="flex items-center justify-center overflow-hidden bg-[#181818] text-lg font-extrabold text-[#555]">
                  {item?.avatar ? <img src={item.avatar || "/placeholder.svg"} alt="" className="h-full w-full object-cover" /> : item ? item.handle.slice(0, 1).toUpperCase() : null}
                </span>
              )
            })
          )}
        </span>
        <span className="flex flex-1 flex-col justify-end gap-1 p-4">
          <span className="line-clamp-2 text-lg font-extrabold leading-tight text-white">{name}</span>
          <span className="text-xs font-bold uppercase tracking-wider text-[#777]">{items.length} {items.length === 1 ? "perfil" : "perfis"}</span>
        </span>
      </button>
      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
        <button onClick={onRename} aria-label={`Renomear ${name}`} className="rounded-lg bg-black/70 p-2 text-[#bbb] transition hover:bg-black hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
        <button onClick={onDelete} aria-label={`Excluir ${name}`} className="rounded-lg bg-black/70 p-2 text-[#bbb] transition hover:bg-[#2a151b] hover:text-[#fb7185]"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </li>
  )
}

function ReferenceButton({ item, loading, onDelete }: { item: Reference; loading: boolean; onDelete: () => void }) {
  const platform = item.platform as Platform
  const Icon = platformIcon[platform] ?? Link2
  return (
    <li className="group relative">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex h-full flex-col items-center gap-3 rounded-2xl border border-[#252525] bg-[#111] px-3 pb-4 pt-5 text-center transition hover:-translate-y-0.5 hover:border-[#555]">
        <span className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-[#252525] text-2xl font-extrabold text-white ring-1 ring-[#363636]">
          {item.avatar ? <img src={item.avatar || "/placeholder.svg"} alt="" className="h-full w-full object-cover" /> : item.handle.slice(0, 1).toUpperCase()}
          {loading && <span className="absolute inset-0 flex items-center justify-center bg-black/60"><Loader2 className="h-5 w-5 animate-spin text-white" /></span>}
        </span>
        <span className="w-full min-w-0">
          <span className="block truncate text-sm font-extrabold text-white">{platform === "outro" ? item.handle : `@${item.handle}`}</span>
          <span className="mt-1 flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#777]"><Icon className="h-3 w-3" />{platformLabel[platform] ?? "Link"}</span>
        </span>
        <ExternalLink className="absolute left-3 top-3 h-3.5 w-3.5 text-[#555] opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
        <span className="sr-only">Abrir perfil em nova aba</span>
      </a>
      <button onClick={onDelete} aria-label={`Remover ${item.handle}`} className="absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-[#888] opacity-0 transition hover:bg-[#2a151b] hover:text-[#fb7185] focus:opacity-100 group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
    </li>
  )
}
