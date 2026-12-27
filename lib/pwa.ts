"use client"

import { useSyncExternalStore } from "react"

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

type PwaState = { canPrompt: boolean; installed: boolean; ios: boolean }

const serverState: PwaState = { canPrompt: false, installed: false, ios: false }

let deferredPrompt: InstallPromptEvent | null = null
let state: PwaState = serverState
const listeners = new Set<() => void>()

function emit(next: Partial<PwaState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function initPwa() {
  if (typeof window === "undefined") return

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  emit({ ios, installed: isStandalone() })

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferredPrompt = event as InstallPromptEvent
    emit({ canPrompt: true })
  })

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null
    emit({ canPrompt: false, installed: true })
  })

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined)
  }
}

export async function promptInstall() {
  if (!deferredPrompt) return false
  await deferredPrompt.prompt()
  const choice = await deferredPrompt.userChoice
  deferredPrompt = null
  emit({ canPrompt: false })
  return choice.outcome === "accepted"
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePwa() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  )
}
