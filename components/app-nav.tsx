"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { AtSign, Bookmark, Copy } from "lucide-react"
import { SettingsMenu } from "@/components/settings-menu"
import { cn } from "@/lib/utils"

export function AppNav() {
  const pathname = usePathname()

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-8">
      <nav aria-label="Principal" className="flex items-center justify-center">
        <div className="clay-inset flex items-center gap-1 rounded-full p-1.5">
          <NavLink href="/" active={pathname === "/"} icon={<AtSign className="h-4 w-4" />} label="Contas" />
          <NavLink href="/prompts" active={pathname.startsWith("/prompts")} icon={<Copy className="h-4 w-4" />} label="Prompts" />
          <NavLink href="/referencias" active={pathname.startsWith("/referencias")} icon={<Bookmark className="h-4 w-4" />} label="Referências" />
          <span aria-hidden className="mx-1 h-5 w-px bg-white/10" />
          <SettingsMenu />
        </div>
      </nav>
    </div>
  )
}

function NavLink({ href, active, icon, label }: { href: string; active: boolean; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-bold transition sm:px-4",
        active ? "clay-primary" : "text-[#8a8a92] hover:bg-white/5 hover:text-white",
      )}
    >
      {icon}
      <span className={cn(!active && "max-sm:hidden")}>{label}</span>
    </Link>
  )
}
