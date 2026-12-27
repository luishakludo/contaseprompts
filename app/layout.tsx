import type React from "react"
import type { Metadata, Viewport } from "next"

import "./globals.css"

import { StoreProvider } from "@/lib/store"
import { AuthGate } from "@/components/auth-gate"
import { PwaRegister } from "@/components/pwa-register"

export const metadata: Metadata = {
  title: "Contas e Prompts",
  description: "Organize suas contas, prompts e referências.",
  applicationName: "Contas e Prompts",
  appleWebApp: { capable: true, title: "Contas", statusBarStyle: "black-translucent" },
  icons: { icon: "/brand-favicon.png", apple: "/brand-favicon.png" },
  formatDetection: { telephone: false },
  generator: "v0.app",
}

export const viewport: Viewport = {
  themeColor: "#050507",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className="dark bg-black">
      <body className="font-sans antialiased">
        <PwaRegister />
        <AuthGate><StoreProvider>{children}</StoreProvider></AuthGate>
      </body>
    </html>
  )
}
