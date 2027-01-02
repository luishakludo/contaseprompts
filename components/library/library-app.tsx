"use client"

import { useState } from "react"
import { Copy, Eye, EyeOff, Plus, Search, Trash2, X, Check, ShieldAlert, Ban, CircleCheck, Upload, ChevronLeft, ChevronRight, Archive, ArchiveRestore, Pin, PinOff, MailSearch } from "lucide-react"
import { useStore } from "@/lib/store"
import { EmailChecker } from "./email-checker"
import { shrinkImage } from "@/lib/image"
import type { AccountStatus } from "@/lib/types"

const statusInfo: Record<AccountStatus, { label: string; className: string; icon: typeof CircleCheck }> = {
  ativa: { label: "Ativa", className: "text-[#6ee7a0] bg-[#14633a]", icon: CircleCheck },
  aquecimento: { label: "Em aquecimento", className: "text-[#7cb8ff] bg-[#1d4f96]", icon: CircleCheck },
  analise: { label: "Pedir análise", className: "text-[#ffd36b] bg-[#6e5610]", icon: ShieldAlert },
  contencao: { label: "Em contenção", className: "text-[#d9b8ff] bg-[#5d309b]", icon: ShieldAlert },
  pouca_atencao: { label: "Pouca Atenção", className: "text-[#ffae5c] bg-[#7d4410]", icon: ShieldAlert },
  restrita: { label: "Restritas", className: "text-[#d9b8ff] bg-[#5d309b]", icon: ShieldAlert },
  banida: { label: "Banida", className: "text-[#ff8a99] bg-[#8a2231]", icon: Ban },
}

type AccountForm = { handle: string; avatar: string; email: string; password: string; status: AccountStatus; needsReview: boolean; notes: string }
const emptyAccount: AccountForm = { handle: "", avatar: "", email: "", password: "", status: "ativa", needsReview: false, notes: "" }

export function LibraryApp({ tab }: { tab: "contas" | "prompts" }) {
  const { accounts, prompts, saveState, addAccount, updateAccount, deleteAccount, addPrompt, updatePrompt, deletePrompt } = useStore()
  const [query, setQuery] = useState("")
  const [dialog, setDialog] = useState<"account" | "prompt" | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [accountForm, setAccountForm] = useState<AccountForm>(emptyAccount)
  const [promptForm, setPromptForm] = useState<{ title: string; content: string; archived: boolean; pinned: boolean; color: "default" | "red" | "yellow" | "blue" }>({ title: "", content: "", archived: false, pinned: false, color: "default" })
  const [promptView, setPromptView] = useState<"ativos" | "arquivados">("ativos")
  const [accountStep, setAccountStep] = useState(1)
  const [showPassword, setShowPassword] = useState(true)
  const [detailAccount, setDetailAccount] = useState<any | null>(null)
  const [emailCheckOpen, setEmailCheckOpen] = useState(false)

  const openAccount = (id?: string) => {
    const item = accounts.find((account) => account.id === id)
    setEditing(id ?? null)
    setAccountForm(item ? { handle: item.handle, avatar: item.avatar, email: item.email, password: item.password, status: item.status, needsReview: item.needsReview, notes: item.notes } : emptyAccount)
    setAccountStep(1)
    setShowPassword(true)
    setDialog("account")
  }
  const openPrompt = (id?: string) => {
    const item = prompts.find((prompt) => prompt.id === id)
    setEditing(id ?? null)
    setPromptForm(item ? { title: item.title, content: item.content, archived: item.archived ?? false, pinned: item.pinned ?? false, color: item.color ?? "default" } : { title: "", content: "", archived: false, pinned: false, color: "default" })
    setDialog("prompt")
  }
  const saveAccount = () => { if (!accountForm.handle.trim()) return; const normalizedStatus = accountForm.status; const accountData = { handle: accountForm.handle.trim(), avatar: accountForm.avatar, email: accountForm.email, password: accountForm.password, status: normalizedStatus, needsReview: normalizedStatus === "analise", notes: accountForm.notes }; if (editing) updateAccount(editing, accountData); else addAccount(accountData); setDialog(null) }
  const savePrompt = () => { if (!promptForm.title.trim() || !promptForm.content.trim()) return; editing ? updatePrompt(editing, promptForm) : addPrompt({ title: promptForm.title, content: promptForm.content }); setDialog(null) }
  const togglePromptArchived = (id: string, archived: boolean) => updatePrompt(id, { archived })
  const togglePromptPinned = (id: string, pinned: boolean) => updatePrompt(id, { pinned })
  const copyPrompt = async (id: string, content: string) => { await navigator.clipboard.writeText(content); setCopied(id); setTimeout(() => setCopied(null), 1600) }
  const handleAvatarUpload = (file: File | undefined) => { if (!file || !file.type.startsWith("image/")) return; const reader = new FileReader(); reader.onload = async () => { const avatar = await shrinkImage(String(reader.result), 256); setAccountForm((current) => ({ ...current, avatar })) }; reader.readAsDataURL(file) }
  const filteredAccounts = accounts.filter((item) => `${item.handle} ${item.email}`.toLowerCase().includes(query.toLowerCase()))
  const filteredPrompts = prompts.filter((item) => (item.archived ?? false) === (promptView === "arquivados") && `${item.title} ${item.content}`.toLowerCase().includes(query.toLowerCase()))
  const pinnedPrompts = filteredPrompts.filter((item) => item.pinned ?? false)
  const otherPrompts = filteredPrompts.filter((item) => !(item.pinned ?? false))
  const renderPrompt = (prompt: (typeof prompts)[number]) => <PromptCard key={prompt.id} prompt={prompt} copied={copied === prompt.id} onCopy={() => copyPrompt(prompt.id, prompt.content)} onEdit={() => openPrompt(prompt.id)} onDelete={() => deletePrompt(prompt.id)} onArchive={() => togglePromptArchived(prompt.id, !(prompt.archived ?? false))} onPin={() => togglePromptPinned(prompt.id, !(prompt.pinned ?? false))} onColor={() => updatePrompt(prompt.id, { color: prompt.color === "default" ? "red" : prompt.color === "red" ? "yellow" : prompt.color === "yellow" ? "blue" : "default" })} />

  return <div className={`mx-auto w-full max-w-6xl px-4 pb-20 sm:px-8 clay-theme pt-6`}>
    <header className="mb-7 flex items-center justify-between gap-4"><div><h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{tab === "contas" ? "Contas" : "Prompts"}</h1><p className="mt-1 text-sm text-[#777]">{tab === "contas" ? "Dados de acesso e situação das contas." : "Textos salvos para reutilizar quando precisar."}</p></div><div className="flex items-center gap-3"><span className={`text-[11px] font-bold ${saveState === "error" ? "text-[#fb7185]" : saveState === "saving" ? "text-[#fbbf24]" : saveState === "saved" ? "text-[#4ade80]" : "text-[#666]"}`}>{saveState === "error" ? "Erro ao salvar" : saveState === "saving" ? "Salvando..." : saveState === "saved" ? "Salvo" : ""}</span>{tab === "contas" && <button onClick={() => setEmailCheckOpen(true)} aria-label="Verificar emails" title="Verificar emails" className="clay-inset flex h-11 w-11 shrink-0 items-center justify-center text-[#8d8b86] transition hover:text-white"><MailSearch className="h-4 w-4" /></button>}<button onClick={() => tab === "contas" ? openAccount() : openPrompt()} aria-label="Adicionar" className="clay-primary flex h-11 w-11 shrink-0 items-center justify-center"><Plus className="h-4 w-4" /></button></div></header>
    <div className="clay-inset mb-5 flex items-center gap-3 px-4 py-3"><Search className="h-4 w-4 text-[#686868]" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tab === "contas" ? "Buscar por @ ou email..." : "Buscar prompts..."} className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#555]" /></div>
    {tab === "contas" ? <AccountGroups key={accounts.map((account) => `${account.id}:${account.status}`).join("|")} accounts={filteredAccounts} onEdit={openAccount} onDetails={setDetailAccount} onDelete={deleteAccount} /> : <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="clay-inset flex gap-1 p-1.5" style={{ borderRadius: 9999 }}><button onClick={() => setPromptView("ativos")} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${promptView === "ativos" ? "clay-primary" : "text-[#8d8b86] hover:text-white"}`}>Ativos <span className="ml-1 opacity-50">{prompts.filter((item) => !item.archived).length}</span></button><button onClick={() => setPromptView("arquivados")} className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${promptView === "arquivados" ? "clay-primary" : "text-[#8d8b86] hover:text-white"}`}><Archive className="h-3.5 w-3.5" />Arquivados <span className="opacity-50">{prompts.filter((item) => item.archived).length}</span></button></div><p className="text-xs text-[#8d8b86]">{promptView === "ativos" ? "Fixe os favoritos e use cores para encontrar mais rápido." : "Prompts guardados fora da sua lista principal."}</p></div>{pinnedPrompts.length > 0 && <section aria-labelledby="prompts-fixados" className="space-y-3"><h2 id="prompts-fixados" className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#8d8b86]"><Pin className="h-3 w-3 fill-current text-[#f2c9a0]" />Fixados</h2><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{pinnedPrompts.map(renderPrompt)}</div></section>}{otherPrompts.length > 0 && <section aria-label="Outros prompts" className="space-y-3">{pinnedPrompts.length > 0 && <h2 className="pt-2 text-[11px] font-bold uppercase tracking-wider text-[#8d8b86]">Outros</h2>}<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{otherPrompts.map(renderPrompt)}</div></section>}{filteredPrompts.length === 0 && <Empty text={promptView === "ativos" ? "Nenhum prompt ativo ainda." : "Nenhum prompt arquivado."} />}</div>}
    {emailCheckOpen && <Dialog title="Verificar emails" onClose={() => setEmailCheckOpen(false)}><EmailChecker accounts={accounts} statusLabel={(status) => statusInfo[status as AccountStatus]?.label ?? status} onOpenAccount={(account) => { setEmailCheckOpen(false); setDetailAccount(account) }} /></Dialog>}
    {detailAccount && <Dialog title={detailAccount.handle} onClose={() => setDetailAccount(null)}><AccountDetails account={detailAccount} onEdit={() => { setDetailAccount(null); openAccount(detailAccount.id) }} /></Dialog>}
    {dialog && <Dialog title={editing ? (tab === "contas" ? "Editar conta" : "Editar prompt") : (tab === "contas" ? "Nova conta" : "Novo prompt")} onClose={() => setDialog(null)}>{dialog === "account" ? <div className="space-y-5">{accountStep === 1 && <><StepLabel current={1} /><div className="flex flex-col items-center gap-3"><label className="clay-inset group relative flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden text-[#8d8b86] hover:text-white">{accountForm.avatar ? <img src={accountForm.avatar} alt="Prévia da foto de perfil" className="h-full w-full object-cover" /> : <div className="flex flex-col items-center gap-2 text-xs"><Upload className="h-5 w-5" />Escolher foto</div>}<input type="file" accept="image/*" className="sr-only" onChange={(event) => handleAvatarUpload(event.target.files?.[0])} /></label>{accountForm.avatar && <button onClick={() => setAccountForm({ ...accountForm, avatar: "" })} className="text-xs text-[#888] hover:text-white">Remover foto</button>}</div><Field label="@ da conta" value={accountForm.handle} onChange={(value) => setAccountForm({ ...accountForm, handle: value })} placeholder="@minhaconta" /><Field label="Email" value={accountForm.email} onChange={(value) => setAccountForm({ ...accountForm, email: value })} placeholder="email@exemplo.com" /><label className="block text-xs font-bold uppercase tracking-wider text-[#888]">Senha<div className="relative mt-2"><input type={showPassword ? "text" : "password"} value={accountForm.password} onChange={(event) => setAccountForm({ ...accountForm, password: event.target.value })} placeholder="Senha da conta" className="w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 pr-11 text-sm text-white outline-none placeholder:text-[#555]" /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777] hover:text-white">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></label>{editing && <label className="block text-xs font-bold uppercase tracking-wider text-[#888]">Status da conta<select value={accountForm.status} onChange={(event) => setAccountForm({ ...accountForm, status: event.target.value as AccountStatus, needsReview: event.target.value === "analise" })} className="mt-2 w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm font-semibold text-white outline-none"><option value="ativa">Ativa</option><option value="aquecimento">Em aquecimento</option><option value="analise">Pedir análise</option><option value="contencao">Em contenção</option><option value="pouca_atencao">Pouca Atenção</option><option value="restrita">Restritas</option><option value="banida">Banida</option></select></label>}<button onClick={editing ? saveAccount : () => setAccountStep(2)} disabled={!accountForm.handle.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-extrabold text-black disabled:cursor-not-allowed disabled:opacity-40">{editing ? "Salvar alterações" : <>Continuar <ChevronRight className="h-4 w-4" /></>}</button></>}{!editing && accountStep === 2 && <><StepLabel current={2} /><Field label="Email" value={accountForm.email} onChange={(value) => setAccountForm({ ...accountForm, email: value })} placeholder="email@exemplo.com" /><label className="block text-xs font-bold uppercase tracking-wider text-[#888]">Senha<div className="relative mt-2"><input type={showPassword ? "text" : "password"} value={accountForm.password} onChange={(event) => setAccountForm({ ...accountForm, password: event.target.value })} placeholder="Senha da conta" className="w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 pr-11 text-sm text-white outline-none placeholder:text-[#555]" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777] hover:text-white">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></label><div className="flex gap-2"><button onClick={() => setAccountStep(1)} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#333] py-3 text-sm font-bold text-[#aaa] hover:text-white"><ChevronLeft className="h-4 w-4" /> Voltar</button><button onClick={() => setAccountStep(3)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-extrabold text-black">Continuar <ChevronRight className="h-4 w-4" /></button></div></>}{!editing && accountStep === 3 && <><StepLabel current={3} /><label className="block text-xs font-bold uppercase tracking-wider text-[#888]">Status<select value={accountForm.status} onChange={(event) => setAccountForm({ ...accountForm, status: event.target.value as AccountStatus })} className="mt-2 w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm text-white outline-none"><option value="ativa">Ativa</option><option value="aquecimento">Em aquecimento</option><option value="analise">Precisa pedir análise</option><option value="contencao">Em contenção</option><option value="pouca_atencao">Pouca atenção</option><option value="restrita">Restrita</option><option value="banida">Banida</option></select></label><label className="flex items-center gap-3 text-sm text-[#bbb]"><input type="checkbox" checked={accountForm.needsReview} onChange={(event) => setAccountForm({ ...accountForm, needsReview: event.target.checked })} className="h-4 w-4 accent-white" /> Marcar como precisando de análise</label><Field label="Observações (opcional)" value={accountForm.notes} onChange={(value) => setAccountForm({ ...accountForm, notes: value })} placeholder="Anotações importantes" /><div className="flex gap-2"><button onClick={() => setAccountStep(2)} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#333] py-3 text-sm font-bold text-[#aaa] hover:text-white"><ChevronLeft className="h-4 w-4" /> Voltar</button><button onClick={saveAccount} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-extrabold text-black"><Check className="h-4 w-4" /> Salvar conta</button></div></>}</div> : <div className="space-y-4"><Field label="Título" value={promptForm.title} onChange={(value) => setPromptForm({ ...promptForm, title: value })} placeholder="Ex.: Responder cliente" /><label className="block text-xs font-bold uppercase tracking-wider text-[#888]">Prompt<textarea value={promptForm.content} onChange={(event) => setPromptForm({ ...promptForm, content: event.target.value })} placeholder="Cole seu prompt aqui..." rows={8} className="mt-2 w-full resize-y rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm text-white outline-none placeholder:text-[#555]" /></label><button onClick={savePrompt} className="w-full rounded-xl bg-white py-3 text-sm font-extrabold text-black">Salvar prompt</button></div>}</Dialog>}
  </div>
}

function StepLabel({ current }: { current: number }) { return <div className="flex items-center justify-between border-b border-[#292929] pb-4 text-xs font-bold uppercase tracking-wider text-[#777]"><span className="text-white">Etapa {current} de 3</span><div className="flex gap-1">{[1, 2, 3].map((step) => <span key={step} className={`h-1 w-10 rounded-full ${step <= current ? "bg-white" : "bg-[#333]"}`} />)}</div></div> }
type AccountTabId = "principais" | "aquecimento" | "contencao" | "pouca_atencao" | "restritas" | "banidas"

function AccountGroups({ accounts, onEdit, onDetails, onDelete }: { accounts: any[]; onEdit: (id: string) => void; onDetails: (account: any) => void; onDelete: (id: string) => void }) {
  const [activeTab, setActiveTab] = useState<AccountTabId>("principais")
  const mainTabs = [
    { id: "principais" as const, label: "Principais", subtitle: "Ativas e em análise", tone: "text-[#6ee7a0]", dot: "bg-[#6ee7a0]", items: accounts.filter((account) => account.status === "ativa" || account.status === "analise") },
    { id: "aquecimento" as const, label: "Em aquecimento", subtitle: "Sendo preparadas", tone: "text-[#7cb8ff]", dot: "bg-[#7cb8ff]", items: accounts.filter((account) => account.status === "aquecimento" && !account.needsReview) },
    { id: "contencao" as const, label: "Contenção", subtitle: "Em observação", tone: "text-[#d9b8ff]", dot: "bg-[#d9b8ff]", items: accounts.filter((account) => account.status === "contencao") },
    { id: "pouca_atencao" as const, label: "Pouca Atenção", subtitle: "Exigem monitoramento", tone: "text-[#ffae5c]", dot: "bg-[#ffae5c]", items: accounts.filter((account) => account.status === "pouca_atencao") },
  ]
  const otherTabs = [
    { id: "restritas" as const, label: "Restritas", subtitle: "Contas com restrições", tone: "text-[#d9b8ff]", dot: "bg-[#d9b8ff]", items: accounts.filter((account) => account.status === "restrita") },
    { id: "banidas" as const, label: "Banidas", subtitle: "Fora de operação", tone: "text-[#ff8a99]", dot: "bg-[#ff8a99]", items: accounts.filter((account) => account.status === "banida") },
  ]
  const current = [...mainTabs, ...otherTabs].find((tab) => tab.id === activeTab) ?? mainTabs[0]
  if (accounts.length === 0) return <Empty text="Nenhuma conta cadastrada ainda." />
  return (
    <div className="space-y-6">
      <div className="clay-inset grid grid-cols-2 gap-1.5 p-1.5 lg:grid-cols-4" style={{ borderRadius: "1.75rem" }}>
        {mainTabs.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex min-h-14 items-center justify-between gap-3 px-5 py-2 text-left transition ${active ? "clay-primary" : "rounded-full text-[#8d8b86] hover:text-white"}`}>
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-sm font-bold"><span className={`h-2 w-2 shrink-0 rounded-full ${tab.dot}`} /><span className="truncate">{tab.label}</span></span>
                <span className={`mt-0.5 hidden truncate pl-4 text-[11px] sm:block ${active ? "text-[#6b655a]" : "text-[#6f6d68]"}`}>{tab.subtitle}</span>
              </span>
              <span className={`text-lg font-extrabold ${active ? "" : "text-[#6f6d68]"}`}>{tab.items.length}</span>
            </button>
          )
        })}
      </div>
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className={`text-lg font-extrabold tracking-tight ${current.tone}`}>{current.label}</h2>
            <p className="text-xs text-[#8d8b86]">{current.items.length} {current.items.length === 1 ? "conta" : "contas"}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="mr-1 hidden text-[11px] font-semibold uppercase tracking-wider text-[#6f6d68] sm:block">Outras</span>
            {otherTabs.map((tab) => <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`px-4 py-2 text-xs font-semibold ${activeTab === tab.id ? "clay-primary" : `clay-chip ${tab.tone}`}`}>{tab.label} ({tab.items.length})</button>)}
          </div>
        </div>
        {current.items.length > 0 ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{current.items.map((account) => <AccountCard key={account.id} account={account} onEdit={() => onEdit(account.id)} onDetails={() => onDetails(account)} onDelete={() => onDelete(account.id)} />)}</div> : <Empty text={`Nenhuma conta ${current.label.toLowerCase()} no momento.`} />}
      </section>
    </div>
  )
}

function AccountDetails({ account, onEdit }: { account: any; onEdit: () => void }) {
  const info = statusInfo[account.status as AccountStatus]
  const StatusIcon = info.icon
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 pb-2">
        <div className="clay-inset h-16 w-16 shrink-0 p-1" style={{ borderRadius: "1.2rem" }}><div className="flex h-full w-full items-center justify-center overflow-hidden rounded-[0.9rem] text-xl font-extrabold text-white">{account.avatar ? <img src={account.avatar} alt="Foto da conta" className="h-full w-full object-cover" /> : account.handle.replace("@", "").slice(0, 1).toUpperCase()}</div></div>
        <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#8d8b86]">Conta</p><p className="truncate text-lg font-extrabold text-white">{account.handle}</p></div>
      </div>
      <div className="clay-inset p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#8d8b86]">Email</p><p className="mt-1 break-all text-sm font-semibold text-white">{account.email || "Não informado"}</p></div>
      <div className="clay-inset p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#8d8b86]">Senha</p><p className="mt-1 break-all font-mono text-sm font-semibold text-white">{account.password || "Não informada"}</p></div>
      <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${info.className}`}><StatusIcon className="h-4 w-4" /><div><p className="text-[11px] font-semibold uppercase tracking-wider opacity-70">Status atual</p><p className="font-extrabold">{info.label}</p></div></div>
      {account.notes && <div className="clay-inset p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#8d8b86]">Observações</p><p className="mt-1 text-sm leading-6 text-[#b3b1aa]">{account.notes}</p></div>}
      <button onClick={onEdit} className="clay-primary flex w-full items-center justify-center px-4 py-3 text-sm font-bold">Editar conta, @, status e foto</button>
    </div>
  )
}

function AccountCard({ account, onEdit, onDetails, onDelete }: { account: any; onEdit: () => void; onDetails: () => void; onDelete: () => void }) {
  const info = statusInfo[account.status as AccountStatus]
  const StatusIcon = info.icon
  const review = account.status === "analise"
  return (
    <article style={review ? { background: "linear-gradient(150deg, #6e5610 0%, #4d3c0b 100%)" } : undefined} className="clay clay-hover flex flex-col">
      <button onClick={onDetails} aria-label={`Ver detalhes de ${account.handle}`} className="flex flex-col items-center px-5 pb-4 pt-6 text-center">
        <div className="clay-inset mb-4 h-24 w-24 p-1.5" style={{ borderRadius: "1.7rem" }}>
          <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-[1.25rem] text-3xl font-extrabold text-white">{account.avatar ? <img src={account.avatar} alt="" className="h-full w-full object-cover" /> : account.handle.replace("@", "").slice(0, 1).toUpperCase()}</div>
        </div>
        <h2 className="max-w-full truncate text-lg font-extrabold text-white">{account.handle}</h2>
        <p className="mt-1 max-w-full truncate text-sm text-[#8d8b86]">{account.email || "Sem email informado"}</p>
        <span className={`mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${info.className}`}><StatusIcon className="h-3 w-3" />{info.label}</span>
        {account.needsReview && <span className="mt-2 text-[11px] text-[#ffd36b]">Precisa de análise</span>}
      </button>
      <div className="mt-auto flex items-center gap-2 px-4 pb-4">
        <button onClick={onDetails} className="clay-chip flex-1 py-2.5 text-xs font-semibold text-[#b8b6b0] hover:text-white">Ver detalhes</button>
        <button onClick={onDelete} aria-label="Excluir conta" className="clay-chip flex h-9 w-9 items-center justify-center text-[#b8b6b0] hover:!text-[#ff8a99]"><Trash2 className="h-4 w-4" /></button>
      </div>
    </article>
  )
}
function PromptCard({ prompt, copied, onCopy, onEdit, onDelete, onArchive, onPin, onColor }: { prompt: any; copied: boolean; onCopy: () => void; onEdit: () => void; onDelete: () => void; onArchive: () => void; onPin: () => void; onColor: () => void }) {
  const tints: Record<string, { background: string; dot: string }> = {
    default: { background: "", dot: "bg-[#6b6a66]" },
    red: { background: "linear-gradient(150deg, #7a2030 0%, #531624 100%)", dot: "bg-[#ff8a99]" },
    yellow: { background: "linear-gradient(150deg, #6e5610 0%, #4d3c0b 100%)", dot: "bg-[#ffd36b]" },
    blue: { background: "linear-gradient(150deg, #1d4f96 0%, #123566 100%)", dot: "bg-[#7cb8ff]" },
  }
  const tint = tints[prompt.color ?? "default"] ?? tints.default
  const action = "clay-chip flex h-8 w-8 items-center justify-center text-[#b8b6b0] hover:text-white"
  return (
    <article onClick={onCopy} title="Clique para copiar o prompt" style={tint.background ? { background: tint.background } : undefined} className="clay clay-hover group relative flex min-h-40 cursor-pointer flex-col p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <h2 className="line-clamp-2 pr-1 font-bold leading-snug text-white">{prompt.title}</h2>
          {prompt.pinned && <Pin className="mt-1 h-3.5 w-3.5 shrink-0 fill-current text-[#f2c9a0]" />}
        </div>
        <span className={`clay-chip flex h-8 w-8 shrink-0 items-center justify-center ${copied ? "text-[#6ee7a0]" : "text-[#b8b6b0]"}`}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</span>
      </div>
      <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-[#b3b1aa]">{prompt.content}</p>
      <div className="mt-auto flex items-center gap-1.5 pt-4">
        <span className="mr-auto hidden text-[11px] font-semibold uppercase tracking-wider text-[#8d8b86] sm:inline">{copied ? "Copiado" : "Clique para copiar"}</span>
        <button onClick={(event) => { event.stopPropagation(); onPin() }} aria-label={prompt.pinned ? "Desafixar prompt" : "Fixar prompt"} className={action}>{prompt.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}</button>
        <button onClick={(event) => { event.stopPropagation(); onColor() }} aria-label="Mudar cor do prompt" className={action}><span className={`block h-3 w-3 rounded-full ${tint.dot}`} /></button>
        <button onClick={(event) => { event.stopPropagation(); onArchive() }} aria-label={prompt.archived ? "Desarquivar prompt" : "Arquivar prompt"} className={action}>{prompt.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
        <button onClick={(event) => { event.stopPropagation(); onEdit() }} aria-label="Editar prompt" className="clay-chip flex-1 px-3 py-1.5 text-xs sm:flex-none font-semibold text-[#b8b6b0] hover:text-white">Editar</button>
        <button onClick={(event) => { event.stopPropagation(); onDelete() }} aria-label="Excluir prompt" className={`${action} hover:!text-[#ff8a99]`}><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </article>
  )
}
function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) { return <label className="block text-xs font-bold uppercase tracking-wider text-[#888]">{label}<input type="text" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm text-white outline-none placeholder:text-[#555]" /></label> }
function Empty({ text }: { text: string }) { return <div className="col-span-full rounded-2xl border border-dashed border-[#303030] px-6 py-16 text-center text-sm text-[#666] [.clay-theme_&]:clay-inset [.clay-theme_&]:border-0 [.clay-theme_&]:py-12 [.clay-theme_&]:text-[#8d8b86]">{text}</div> }
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"><div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#303030] bg-[#101010] p-5 shadow-2xl [.clay-theme_&]:clay [.clay-theme_&]:border-0"><div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-extrabold text-white">{title}</h2><button onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-[#777] hover:bg-[#222] hover:text-white"><X className="h-4 w-4" /></button></div>{children}</div></div> }
