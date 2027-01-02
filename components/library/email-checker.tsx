"use client"

import { useMemo, useState } from "react"
import { Check, CircleCheck, Copy, CircleX } from "lucide-react"

type CheckableAccount = { id: string; handle: string; email: string; status: string }
type Filter = "todos" | "existem" | "livres"

const splitEmails = (text: string) => {
  const seen = new Set<string>()
  const list: string[] = []
  let repeated = 0
  for (const raw of text.split(/[\s,;]+/)) {
    const email = raw.trim().replace(/^[<"']+|[>"']+$/g, "").toLowerCase()
    if (!email) continue
    if (seen.has(email)) { repeated += 1; continue }
    seen.add(email)
    list.push(email)
  }
  return { list, repeated }
}

export function EmailChecker({ accounts, statusLabel, onOpenAccount }: { accounts: CheckableAccount[]; statusLabel: (status: string) => string; onOpenAccount: (account: CheckableAccount) => void }) {
  const [text, setText] = useState("")
  const [filter, setFilter] = useState<Filter>("todos")
  const [copied, setCopied] = useState(false)

  const byEmail = useMemo(() => {
    const map = new Map<string, CheckableAccount[]>()
    for (const account of accounts) {
      const key = account.email.trim().toLowerCase()
      if (!key) continue
      map.set(key, [...(map.get(key) ?? []), account])
    }
    return map
  }, [accounts])

  const { list, repeated } = useMemo(() => splitEmails(text), [text])
  const results = useMemo(() => list.map((email) => ({ email, matches: byEmail.get(email) ?? [] })), [list, byEmail])
  const existing = results.filter((item) => item.matches.length > 0)
  const free = results.filter((item) => item.matches.length === 0)
  const visible = filter === "existem" ? existing : filter === "livres" ? free : results

  const copyFree = async () => {
    await navigator.clipboard.writeText(free.map((item) => item.email).join("\n"))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "todos", label: "Todos", count: results.length },
    { id: "existem", label: "Já existem", count: existing.length },
    { id: "livres", label: "Não existem", count: free.length },
  ]

  return <div className="space-y-4">
    <label className="block text-xs font-bold uppercase tracking-wider text-[#888]">
      Emails para verificar
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={5} placeholder={"Cole um ou vários emails.\nSepare por linha, vírgula ou espaço."} className="mt-2 w-full resize-none rounded-xl border border-[#292929] bg-[#151515] px-3 py-3 text-sm font-normal normal-case tracking-normal text-white outline-none placeholder:text-[#555]" />
    </label>

    {results.length === 0 ? <p className="text-center text-xs text-[#777]">Cole os emails acima e o resultado aparece aqui na hora.</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8d8b86]">
        <span><strong className="text-white">{results.length}</strong> {results.length === 1 ? "email" : "emails"} verificados{repeated > 0 ? `, ${repeated} repetido${repeated > 1 ? "s" : ""} na lista ignorado${repeated > 1 ? "s" : ""}` : ""}</span>
      </div>

      <div className="clay-inset flex gap-1 p-1.5" style={{ borderRadius: 9999 }} role="tablist" aria-label="Filtrar resultado">
        {filters.map((item) => <button key={item.id} role="tab" aria-selected={filter === item.id} onClick={() => setFilter(item.id)} className={`flex-1 rounded-full px-3 py-2 text-[11px] font-semibold transition ${filter === item.id ? "clay-primary" : "text-[#8d8b86] hover:text-white"}`}>{item.label} <span className="ml-1 opacity-50">{item.count}</span></button>)}
      </div>

      <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {visible.length === 0 && <li className="py-4 text-center text-xs text-[#777]">Nenhum email nesta lista.</li>}
        {visible.map(({ email, matches }) => <li key={email} className="clay-inset flex items-start gap-3 px-3 py-3">
          {matches.length > 0 ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6ee7a0]" aria-hidden="true" /> : <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-[#ff8a99]" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="break-all text-sm font-semibold text-white">{email}</p>
            {matches.length > 0 ? <div className="mt-1.5 flex flex-wrap gap-2">{matches.map((account) => <button key={account.id} onClick={() => onOpenAccount(account)} className="rounded-full bg-[#14633a] px-3 py-1 text-[11px] font-semibold text-[#6ee7a0] transition hover:brightness-125">{account.handle} <span className="opacity-60">· {statusLabel(account.status)}</span></button>)}</div> : <p className="mt-1 text-[11px] text-[#ff8a99]">Nenhuma conta com esse email</p>}
          </div>
        </li>)}
      </ul>

      {free.length > 0 && <button onClick={copyFree} className="clay-primary flex w-full items-center justify-center gap-2 px-4 py-3 text-xs font-bold">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copiado" : `Copiar os ${free.length} que não existem`}</button>}
    </>}
  </div>
}
