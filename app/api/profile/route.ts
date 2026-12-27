import { NextResponse } from "next/server"
import { parseReferenceUrl, type Platform } from "@/lib/references"

export const runtime = "nodejs"
export const maxDuration = 30

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
const MOBILE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
const CRAWLER_UAS = [
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Twitterbot/1.0",
  "Googlebot/2.1 (+http://www.google.com/bot.html)",
  "WhatsApp/2.23.20.0",
  "TelegramBot (like TwitterBot)",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
]
const MAX_IMAGE_BYTES = 800_000
const IG_APP_ID = "936619743392459"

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

function isProfileImage(value: string) {
  if (/rsrc\.php|static\.cdninstagram\.com|\/images\/ig\//i.test(value)) return false
  return true
}

async function downloadAsDataUrl(imageUrl: string): Promise<string | null> {
  if (!isSafeImageUrl(imageUrl)) return null
  try {
    const response = await fetch(imageUrl, { headers: { "User-Agent": BROWSER_UA, Accept: "image/avif,image/webp,image/*,*/*;q=0.8" }, signal: AbortSignal.timeout(8000), redirect: "follow", cache: "no-store" })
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
  return value.replace(/&amp;/g, "&").replace(/&#x2F;/g, "/").replace(/&#064;/g, "@").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
}

async function scrapeOgImage(profileUrl: string, userAgent: string): Promise<string | null> {
  try {
    const response = await fetch(profileUrl, {
      headers: { "User-Agent": userAgent, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
      cache: "no-store",
    })
    if (!response.ok || response.url.includes("/accounts/login")) return null
    const html = (await response.text()).slice(0, 400_000)
    const match = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
    const found = match ? decodeHtml(match[1]) : null
    return found && isProfileImage(found) ? found : null
  } catch {
    return null
  }
}

async function instagramApiImage(handle: string): Promise<string | null> {
  const endpoints = [
    `https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`,
    `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`,
  ]
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        headers: { "User-Agent": MOBILE_UA, "x-ig-app-id": IG_APP_ID, Accept: "*/*", "Accept-Language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      })
      if (!response.ok) continue
      const json = (await response.json()) as { data?: { user?: { profile_pic_url_hd?: string; profile_pic_url?: string } } }
      const url = json.data?.user?.profile_pic_url_hd ?? json.data?.user?.profile_pic_url
      if (url && isProfileImage(url)) return url
    } catch {
      continue
    }
  }
  return null
}

async function unavatarImage(provider: string, handle: string): Promise<string | null> {
  const key = process.env.UNAVATAR_API_KEY
  try {
    const response = await fetch(`https://unavatar.io/${provider}/${encodeURIComponent(handle)}?fallback=false`, {
      headers: key ? { "x-api-key": key, "User-Agent": BROWSER_UA } : { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
      cache: "no-store",
    })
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

function firstSuccess<T>(tasks: Array<Promise<T | null>>): Promise<T | null> {
  return new Promise((resolve) => {
    let pending = tasks.length
    if (pending === 0) return resolve(null)
    for (const task of tasks) {
      task
        .then((value) => {
          if (value) resolve(value)
        })
        .catch(() => null)
        .finally(() => {
          pending -= 1
          if (pending === 0) resolve(null)
        })
    }
  })
}

async function resolveInstagram(profileUrl: string, handle: string): Promise<string | null> {
  const candidates = await firstSuccess<string>([
    ...CRAWLER_UAS.map((agent) => scrapeOgImage(profileUrl, agent)),
    instagramApiImage(handle),
  ])
  if (candidates) {
    const image = await downloadAsDataUrl(candidates)
    if (image) return image
  }
  if (process.env.UNAVATAR_API_KEY) return unavatarImage("instagram", handle)
  return null
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") ?? ""
  const parsed = parseReferenceUrl(raw)
  if (!parsed || parsed.platform === "outro") return NextResponse.json({ avatar: null }, { status: 200 })

  let avatar: string | null = null

  if (parsed.platform === "instagram") {
    avatar = await resolveInstagram(parsed.url, parsed.handle)
  } else {
    const provider = unavatarProviders[parsed.platform]
    if (provider) avatar = await unavatarImage(provider, parsed.handle)
    if (!avatar) {
      const ogImage = await firstSuccess<string>(CRAWLER_UAS.slice(0, 3).map((agent) => scrapeOgImage(parsed.url, agent)))
      if (ogImage) avatar = await downloadAsDataUrl(ogImage)
    }
  }

  return NextResponse.json({ avatar, platform: parsed.platform, handle: parsed.handle }, { headers: { "Cache-Control": "no-store" } })
}
