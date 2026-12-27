"use client"

import { useEffect, useState } from "react"
import { CheckCircle2, Download, LogOut, Share, User, X } from "lucide-react"
import { clearAccessSession } from "@/components/auth-gate"
import { promptInstall, usePwa } from "@/lib/pwa"

export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const pwa = usePwa()

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false)
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [open])

  function close() {
    setOpen(false)
    setShowHelp(false)
  }

  async function handleInstall() {
    if (pwa.canPrompt) {
      const accepted = await promptInstall()
      if (accepted) close()
      return
    }
    setShowHelp((value) => !value)
  }

  function handleLogout() {
    clearAccessSession()
    window.location.href = "/login"
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Perfil e configurações"
        aria-haspopup="dialog"
        className="flex h-9 w-9 items-center justify-center rounded-full text-[#8a8a92] transition hover:bg-white/5 hover:text-white"
      >
        <User className="h-4 w-4" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="clay relative w-full max-w-sm rounded-b-none p-5 sm:rounded-b-3xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 id="settings-title" className="text-lg font-extrabold text-white">
                Configurações
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label="Fechar"
                className="clay-chip flex h-9 w-9 items-center justify-center text-[#a8a8b0] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {pwa.installed ? (
                <div className="clay-inset flex items-center gap-3 px-4 py-3.5 text-sm font-bold text-[#8fe3a8]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  Aplicativo já instalado
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleInstall}
                    className="clay-primary flex h-12 w-full items-center justify-center gap-2 text-sm font-extrabold"
                  >
                    <Download className="h-4 w-4" />
                    Instalar aplicativo
                  </button>
                  {showHelp && (
                    <p className="clay-inset px-4 py-3 text-[13px] leading-relaxed text-[#a8a8b0]">
                      {pwa.ios ? (
                        <>
                          No iPhone, toque em <Share className="mx-0.5 inline h-3.5 w-3.5 align-text-bottom" />{" "}
                          <strong className="text-white">Compartilhar</strong> e depois em{" "}
                          <strong className="text-white">Adicionar à Tela de Início</strong>.
                        </>
                      ) : (
                        <>
                          Abra o menu do navegador e escolha{" "}
                          <strong className="text-white">Instalar aplicativo</strong> ou{" "}
                          <strong className="text-white">Adicionar à tela inicial</strong>.
                        </>
                      )}
                    </p>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="clay-chip flex h-12 w-full items-center justify-center gap-2 text-sm font-bold text-[#f08a8a] hover:text-[#ff9d9d]"
              >
                <LogOut className="h-4 w-4" />
                Sair da conta
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
