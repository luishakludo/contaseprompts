"use client"

import { useMemo, useRef, useState } from "react"
import { Archive, ArchiveRestore, ArrowLeft, Facebook, Folder, Github, Instagram, Link2, Loader2, Music2, Pencil, Pin, PinOff, Plus, RefreshCw, Search, Trash2, Twitch, Twitter, X, Youtube } from "lucide-react"
import { useStore } from "@/lib/store"
import { shrinkImage } from "@/lib/image"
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

async function fetchAvatarOnce(url: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/profile?url=${encodeURIComponent(url)}`, { cache: "no-store" })
    if (!response.ok) return null
    const data = (await response.json()) as { avatar: string | null }
    return data.avatar ? await shrinkImage(data.avatar) : null
  } catch {
    return null
  }
}

async function fetchAvatar(url: string): Promise<string | null> {
  const first = await fetchAvatarOnce(url)
  if (first) return first
  await new Promise((resolve) => setTimeout(resolve, 1500))
  return fetchAvatarOnce(url)
}

export function ReferencesApp() {
  const { referenceCategories, references, saveState, hydrated, addReferenceCategory, renameReferenceCategory, updateReferenceCategory, deleteReferenceCategory, addReferences, updateReference, deleteReference } = useStore()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [categoryView, setCategoryView] = useState<"ativas" | "arquivadas">("ativas")
  const [query, setQuery] = useState("")
  const [linksText, setLinksText] = useState("")
  const [feedback, setFeedback] = useState("")
  const [linksOpen, setLinksOpen] = useState(false)
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set())
  const [categoryDialog, setCategoryDialog] = useState<{ id: string | null; name: string } | null>(null)
  const queueRef = useRef<Reference[]>([])
  const runningRef = useRef(0)

  const activeCategory = referenceCategories.find((category) => category.id === activeId) ?? null
  const visibleCategories = referenceCategories.filter((category) => Boolean(category.archived) === (categoryView === "arquivadas"))
  const pinnedCategories = visibleCategories.filter((category) => Boolean(category.pinned))
  const otherCategories = visibleCategories.filter((category) => !category.pinned)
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
    setFeedback("")
    setLinksOpen(false)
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
    setLinksOpen(false)
  }

  const renderCategory = (category: (typeof referenceCategories)[number]) => (
    <CategoryBlock
      key={category.id}
      name={category.name}
      items={references.filter((item) => item.categoryId === category.id)}
      pinned={Boolean(category.pinned)}
      archived={Boolean(category.archived)}
      onOpen={() => openCategory(category.id)}
      onRename={() => setCategoryDialog({ id: category.id, name: category.name })}
      onDelete={() => removeCategory(category.id, category.name)}
      onPin={() => updateReferenceCategory(category.id, { pinned: !category.pinned })}
      onArchive={() => updateReferenceCategory(category.id, { archived: !category.archived })}
    />
  )

  const saveLabel = saveState === "error" ? "Erro ao salvar" : saveState === "saving" ? "Salvando..." : saveState === "saved" ? "Salvo" : ""
  const saveTone = saveState === "error" ? "text-[#ff8a99]" : saveState === "saving" ? "text-[#ffd36b]" : saveState === "saved" ? "text-[#6ee7a0]" : "text-[#6b6a66]"

  return (
    <div className="clay-theme mx-auto w-full max-w-6xl px-4 pb-20 pt-6 sm:px-8">
      <header className="mb-6 flex items-center justify-between gap-4">
        {activeCategory ? (
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => { setActiveId(null); setQuery("") }} aria-label="Voltar para as categorias" className="clay-chip flex h-11 w-11 shrink-0 items-center justify-center text-[#b8b6b0] hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold tracking-tight text-white sm:text-[1.75rem]">{activeCategory.name}</h1>
              <p className="mt-1 text-sm text-[#8d8b86]">{categoryReferences.length} {categoryReferences.length === 1 ? "referência" : "referências"}</p>
            </div>
          </div>
        ) : (
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-[1.75rem]">Referências</h1>
            <p className="mt-1 text-sm text-[#8d8b86]">Perfis que te inspiram, separados por categoria.</p>
          </div>
        )}
        <div className="flex shrink-0 items-center gap-3">
          <span className={`text-[11px] font-bold ${saveTone}`}>{saveLabel}</span>
          {activeCategory ? (
            <div className="flex items-center gap-2">
              <button onClick={() => { setFeedback(""); setLinksOpen(true) }} className="clay-primary flex h-11 items-center gap-2 px-4 text-sm font-bold">
                <Plus className="h-4 w-4" />Adicionar
              </button>
              <button onClick={() => setCategoryDialog({ id: activeCategory.id, name: activeCategory.name })} aria-label="Renomear categoria" className="clay-chip flex h-11 w-11 items-center justify-center text-[#b8b6b0] hover:text-white"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => removeCategory(activeCategory.id, activeCategory.name)} aria-label="Excluir categoria" className="clay-chip flex h-11 w-11 items-center justify-center text-[#b8b6b0] hover:text-[#ff8a99]"><Trash2 className="h-4 w-4" /></button>
            </div>
          ) : (
            <button onClick={() => setCategoryDialog({ id: null, name: "" })} aria-label="Nova categoria" className="clay-primary flex h-11 items-center gap-2 px-4 text-sm font-bold">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Categoria</span>
            </button>
          )}
        </div>
      </header>

      {!hydrated ? (
        <div className="clay-inset px-6 py-14 text-center text-sm text-[#8d8b86]">Carregando...</div>
      ) : !activeCategory ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2" role="group" aria-label="Filtrar categorias">
            {(["ativas", "arquivadas"] as const).map((view) => (
              <button key={view} type="button" aria-pressed={categoryView === view} onClick={() => setCategoryView(view)} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${categoryView === view ? "clay-primary" : "clay-chip text-[#8d8b86] hover:text-white"}`}>
                {view === "ativas" ? "Ativas" : "Arquivadas"}
                <span className="ml-2 text-xs opacity-70">{referenceCategories.filter((category) => Boolean(category.archived) === (view === "arquivadas")).length}</span>
              </button>
            ))}
          </div>
          {pinnedCategories.length > 0 && (
            <section aria-labelledby="categorias-fixadas" className="space-y-3">
              <h2 id="categorias-fixadas" className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#8d8b86]"><Pin className="h-3 w-3 fill-current text-[#f2c9a0]" />Fixadas</h2>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{pinnedCategories.map(renderCategory)}</ul>
            </section>
          )}
          {pinnedCategories.length > 0 && <h2 className="pt-2 text-[11px] font-bold uppercase tracking-wider text-[#8d8b86]">Outras</h2>}
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otherCategories.map(renderCategory)}
            {categoryView === "ativas" && (
              <li>
                <button onClick={() => setCategoryDialog({ id: null, name: "" })} className="clay-inset flex h-full min-h-44 w-full flex-col items-center justify-center gap-2 p-5 text-[#8d8b86] transition hover:text-white">
                  <span className="clay-chip flex h-11 w-11 items-center justify-center"><Plus className="h-5 w-5" /></span>
                  <span className="text-sm font-bold">Nova categoria</span>
                </button>
              </li>
            )}
            {visibleCategories.length === 0 && <li className="clay-inset col-span-full px-6 py-12 text-center text-sm text-[#8d8b86]">{categoryView === "ativas" ? "Nenhuma categoria ativa ainda." : "Nenhuma categoria arquivada."}</li>}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          {categoryReferences.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="clay-inset flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
                <Search className="h-4 w-4 text-[#686868]" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por @..." aria-label="Buscar referências" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#6b6a66]" />
              </div>
              {missingAvatars.length > 0 && (
                <button onClick={() => loadAvatars(missingAvatars)} className="clay-chip flex items-center gap-2 px-4 py-3 text-xs font-semibold text-[#b8b6b0] hover:text-white">
                  <RefreshCw className="h-3.5 w-3.5" />Buscar {missingAvatars.length} foto{missingAvatars.length > 1 ? "s" : ""} faltante{missingAvatars.length > 1 ? "s" : ""}
                </button>
              )}
            </div>
          )}

          {categoryReferences.length === 0 ? (
            <div className="clay-inset px-6 py-12 text-center text-sm text-[#8d8b86]">Nenhuma referência aqui ainda. Toque em Adicionar para colar os links.</div>
          ) : visibleReferences.length === 0 ? (
            <div className="clay-inset px-6 py-10 text-center text-sm text-[#8d8b86]">Nada encontrado para essa busca.</div>
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visibleReferences.map((item) => (
                <ReferenceButton key={item.id} item={item} loading={loadingIds.has(item.id)} onDelete={() => deleteReference(item.id)} />
              ))}
            </ul>
          )}
        </div>
      )}

      {linksOpen && activeCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Adicionar referências">
          <div className="clay w-full max-w-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold text-white">Adicionar em {activeCategory.name}</h2>
              <button onClick={() => setLinksOpen(false)} aria-label="Fechar" className="clay-chip p-2 text-[#b8b6b0] hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <textarea
              autoFocus
              value={linksText}
              onChange={(event) => { setLinksText(event.target.value); setFeedback("") }}
              placeholder={"Cole um ou vários links, um por linha\nhttps://instagram.com/usuario"}
              aria-label="Links de perfis"
              rows={6}
              className="w-full resize-y px-4 py-3 text-sm text-white outline-none placeholder:text-[#6b6a66]"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#8d8b86]" aria-live="polite">{feedback || "Instagram, TikTok, X, YouTube, Threads e mais."}</p>
              <button onClick={handleAddLinks} disabled={!linksText.trim()} className="clay-primary px-5 py-2.5 text-sm font-bold">Adicionar</button>
            </div>
          </div>
        </div>
      )}

      {categoryDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={categoryDialog.id ? "Renomear categoria" : "Nova categoria"}>
          <div className="clay w-full max-w-sm p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold text-white">{categoryDialog.id ? "Renomear categoria" : "Nova categoria"}</h2>
              <button onClick={() => setCategoryDialog(null)} aria-label="Fechar" className="clay-chip p-2 text-[#b8b6b0] hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); submitCategory() }} className="space-y-4">
              <input autoFocus value={categoryDialog.name} onChange={(event) => setCategoryDialog({ ...categoryDialog, name: event.target.value })} placeholder="Ex.: Referências da minha conta" aria-label="Nome da categoria" className="w-full px-4 py-3 text-sm text-white outline-none placeholder:text-[#6b6a66]" />
              <button type="submit" disabled={!categoryDialog.name.trim()} className="clay-primary w-full px-4 py-3 text-sm font-bold">{categoryDialog.id ? "Salvar" : "Criar categoria"}</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function CategoryBlock({ name, items, pinned, archived, onOpen, onRename, onDelete, onPin, onArchive }: { name: string; items: Reference[]; pinned: boolean; archived: boolean; onOpen: () => void; onRename: () => void; onDelete: () => void; onPin: () => void; onArchive: () => void }) {
  const previews = items.slice(0, 4)
  return (
    <li className="group relative">
      <button onClick={onOpen} aria-label={`Abrir categoria ${name}`} className="clay clay-hover flex h-full w-full flex-col gap-4 p-4 text-left">
        <span className="clay-inset grid h-20 w-full grid-cols-4 gap-2 p-2">
          {previews.length === 0 ? (
            <span className="col-span-4 flex items-center justify-center text-[#5a5955]"><Folder className="h-7 w-7" /></span>
          ) : (
            Array.from({ length: 4 }).map((_, index) => {
              const item = previews[index]
              return (
                <span key={index} className={`flex items-center justify-center overflow-hidden rounded-2xl text-base font-bold text-[#8d8b86] ${item ? "bg-[#2b2b33] shadow-[0_3px_6px_-2px_rgba(0,0,0,0.5)]" : ""}`}>
                  {item?.avatar ? <img src={item.avatar || "/placeholder.svg"} alt="" className="h-full w-full object-cover" /> : item ? item.handle.slice(0, 1).toUpperCase() : null}
                </span>
              )
            })
          )}
        </span>
        <span className="flex flex-col gap-1 px-1 pb-1">
          <span className="flex items-center gap-2"><span className="line-clamp-2 text-lg font-bold leading-tight text-white">{name}</span>{pinned && <Pin className="h-3.5 w-3.5 shrink-0 fill-current text-[#f2c9a0]" />}</span>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#8d8b86]">{items.length} {items.length === 1 ? "perfil" : "perfis"}</span>
        </span>
      </button>
      <div className="absolute right-3 top-3 flex gap-1.5 opacity-100 transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
        <button onClick={(event) => { event.stopPropagation(); onPin() }} aria-label={pinned ? `Desafixar ${name}` : `Fixar ${name}`} title={pinned ? "Desafixar" : "Fixar"} className="clay-chip p-2 text-[#b8b6b0] hover:text-white"><span className="sr-only">{pinned ? "Desafixar" : "Fixar"}</span>{pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}</button>
        <button onClick={(event) => { event.stopPropagation(); onArchive() }} aria-label={archived ? `Desarquivar ${name}` : `Arquivar ${name}`} title={archived ? "Desarquivar" : "Arquivar"} className="clay-chip p-2 text-[#b8b6b0] hover:text-white"><span className="sr-only">{archived ? "Desarquivar" : "Arquivar"}</span>{archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
        <button onClick={(event) => { event.stopPropagation(); onRename() }} aria-label={`Renomear ${name}`} className="clay-chip p-2 text-[#b8b6b0] hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
        <button onClick={(event) => { event.stopPropagation(); onDelete() }} aria-label={`Excluir ${name}`} className="clay-chip p-2 text-[#b8b6b0] hover:text-[#ff8a99]"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </li>
  )
}

function ReferenceButton({ item, loading, onDelete }: { item: Reference; loading: boolean; onDelete: () => void }) {
  const platform = item.platform as Platform
  const Icon = platformIcon[platform] ?? Link2
  return (
    <li className="group relative">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="clay clay-hover flex h-full flex-col items-center gap-3 px-3 pb-4 pt-4 text-center">
        <span className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#33333c] text-2xl font-bold text-white shadow-[0_6px_12px_-4px_rgba(0,0,0,0.6),inset_0_0_0_3px_rgba(255,255,255,0.06)]">
          {item.avatar ? <img src={item.avatar || "/placeholder.svg"} alt="" className="h-full w-full object-cover" /> : item.handle.slice(0, 1).toUpperCase()}
          {loading && <span className="absolute inset-0 flex items-center justify-center bg-black/55"><Loader2 className="h-5 w-5 animate-spin text-white" /></span>}
        </span>
        <span className="w-full min-w-0">
          <span className="block truncate text-sm font-bold text-white">{platform === "outro" ? item.handle : `@${item.handle}`}</span>
          <span className="clay-inset mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#a19f99]" style={{ borderRadius: 9999 }}><Icon className="h-3 w-3" />{platformLabel[platform] ?? "Link"}</span>
        </span>
        <span className="sr-only">Abrir perfil em nova aba</span>
      </a>
      <button onClick={onDelete} aria-label={`Remover ${item.handle}`} className="clay-chip absolute right-2 top-2 p-2 text-[#b8b6b0] opacity-100 transition hover:text-[#ff8a99] focus:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
    </li>
  )
}
