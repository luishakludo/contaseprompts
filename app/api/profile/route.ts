import { NextResponse } from "next/server"
import { parseReferenceUrl, type Platform } from "@/lib/references"

export const runtime = "nodejs"
export const maxDuration = 20

const BOT_UA = "Googlebot/2.1 (+http://www.google.com/bot.html)"
const MAX_IMAGE_BYTES = 800_000
const unavatarProviders: Partial<Record<Platform, string>> = {
  tiktok: "tiktok",
  twitter: "twitter",
  youtube: "youtube",
  twitch: "twitch",
  github: "github",
}

function isSafeImageUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== "https:") return false
    const host = url.hostname
    if (host === "localhost" || /^[\d.]+$/.test(host) || host.includes(":") || host.endsWith(".local") || host.endsWith(".internal")) return false
    return true
  } catch {
    return false
  }
}

async function downloadAsDataUrl(imageUrl: string): Promise<string | null> {
  if (!isSafeImageUrl(imageUrl)) return null
  try {
    const response = await fetch(imageUrl, { headers: { "User-Agent": BOT_UA }, signal: AbortSignal.timeout(8000), redirect: "follow" })
    if (!response.ok) return null
    const type = response.headers.get("content-type") ?? ""
    if (!type.startsWith("image/")) return null
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) return null
    return `data:${type};base64,${buffer.toString("base64")}`
  } catch {
    return null
  }
}

function decodeHtml(value: string) {
  return value.replace(/&amp;/g, "&").replace(/&#x2F;/g, "/").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
}

async function scrapeOgImage(profileUrl: string): Promise<string | null> {
  try {
    const response = await fetch(profileUrl, { headers: { "User-Agent": BOT_UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(8000), redirect: "follow" })
    if (!response.ok) return null
    const html = (await response.text()).slice(0, 400_000)
    const match = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
    return match ? decodeHtml(match[1]) : null
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") ?? ""
  const parsed = parseReferenceUrl(raw)
  if (!parsed || parsed.platform === "outro") return NextResponse.json({ avatar: null }, { status: 200 })

  let avatar: string | null = null

  if (parsed.platform === "instagram") {
    const ogImage = await scrapeOgImage(parsed.url)
    if (ogImage) avatar = await downloadAsDataUrl(ogImage)
  } else {
    const provider = unavatarProviders[parsed.platform]
    if (provider) avatar = await downloadAsDataUrl(`https://unavatar.io/${provider}/${encodeURIComponent(parsed.handle)}?fallback=false`)
    if (!avatar) {
      const ogImage = await scrapeOgImage(parsed.url)
      if (ogImage) avatar = await downloadAsDataUrl(ogImage)
    }
  }

  return NextResponse.json({ avatar, platform: parsed.platform, handle: parsed.handle })
}
