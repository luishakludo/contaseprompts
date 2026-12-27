"use client"

import { FormEvent, Suspense, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react"
import { SESSION_DAYS, saveAccessSession, verifyAccessPassword } from "@/components/auth-gate"

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [password, setPassword] = useState("")
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setLoading(true)
    try {
      if (await verifyAccessPassword(password)) {
        saveAccessSession()
        router.replace(searchParams.get("next") || "/")
      } else {
        setError("Senha incorreta. Tente novamente.")
      }
    } catch {
      setError("Não foi possível validar o acesso agora.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="clay-theme flex min-h-dvh items-center justify-center px-5 py-10">
      <section className="clay w-full max-w-sm p-7 sm:p-8">
        <div className="clay-primary flex h-14 w-14 items-center justify-center !rounded-[1.25rem]">
          <LockKeyhole className="h-6 w-6" />
        </div>

        <p className="mt-7 text-xs font-bold uppercase tracking-[0.22em] text-[#8a8a92]">Área privada</p>
        <h1 className="mt-2 text-balance text-[1.75rem] font-extrabold leading-tight tracking-tight text-white">
          Digite sua senha para entrar
        </h1>

        <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-3">
          <input
            type="text"
            name="username"
            autoComplete="username"
            defaultValue="acesso"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            readOnly
          />

          <label htmlFor="password" className="sr-only">
            Senha de acesso
          </label>
          <div className="clay-inset relative !rounded-full focus-within:ring-2 focus-within:ring-[#f0c8a0]/45">
            <input
              id="password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Senha de acesso"
              required
              className="h-13 w-full rounded-full bg-transparent px-5 pr-14 text-[15px] font-medium text-white outline-none placeholder:text-[#6b6b73]"
            />
            <button
              type="button"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={visible}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#8a8a92] transition hover:bg-white/5 hover:text-white"
            >
              {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="clay-primary mt-1 flex h-13 w-full items-center justify-center gap-2 text-[15px] font-extrabold disabled:cursor-wait"
          >
            {loading ? "Validando..." : "Entrar"}
            {!loading && <ArrowRight className="h-4 w-4" />}
          </button>

          {error && (
            <p role="alert" className="text-center text-sm font-medium text-[#f08a8a]">
              {error}
            </p>
          )}
        </form>

        <p className="mt-6 flex items-center justify-center gap-2 text-center text-[13px] leading-relaxed text-[#8a8a92]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#8fe3a8]" />
          Você fica conectado por {SESSION_DAYS} dias neste aparelho.
        </p>
      </section>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-black" />}>
      <LoginForm />
    </Suspense>
  )
}
