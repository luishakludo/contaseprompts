export type Platform = "instagram" | "tiktok" | "twitter" | "youtube" | "threads" | "facebook" | "pinterest" | "twitch" | "github" | "kwai" | "outro"

export const platformLabel: Record<Platform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  twitter: "X",
  youtube: "YouTube",
  threads: "Threads",
  facebook: "Facebook",
  pinterest: "Pinterest",
  twitch: "Twitch",
  github: "GitHub",
  kwai: "Kwai",
  outro: "Link",
}

export interface ParsedReference {
  platform: Platform
  handle: string
  url: string
}

const hostMap: Array<[RegExp, Platform]> = [
  [/(^|\.)instagram\.com$|(^|\.)instagr\.am$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(twitter|x)\.com$/, "twitter"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "youtube"],
  [/(^|\.)threads\.(net|com)$/, "threads"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$/, "facebook"],
  [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"],
  [/(^|\.)twitch\.tv$/, "twitch"],
  [/(^|\.)github\.com$/, "github"],
  [/(^|\.)kwai\.com$/, "kwai"],
]

const reservedSegments = new Set([
  "p", "reel", "reels", "explore", "stories", "tv", "accounts", "direct", "about", "i", "home", "search", "hashtag",
  "watch", "shorts", "playlist", "feed", "login", "share", "intent", "settings", "notifications", "messages", "video", "videos", "foryou", "discover",
])

export function extractLinks(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((piece) => piece.trim())
    .filter(Boolean)
}

export function parseReferenceUrl(raw: string): ParsedReference | null {
  let value = raw.trim().replace(/^<|>$/g, "")
  if (!value) return null
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (!url.hostname.includes(".")) return null

  const host = url.hostname.toLowerCase()
  const platform = hostMap.find(([pattern]) => pattern.test(host))?.[1] ?? "outro"
  const segments = url.pathname.split("/").filter(Boolean).map((segment) => decodeURIComponent(segment))

  if (platform === "outro") {
    return { platform, handle: host.replace(/^www\./, ""), url: url.toString() }
  }

  if (platform === "youtube") {
    const at = segments.find((segment) => segment.startsWith("@"))
    if (at) return { platform, handle: at.replace(/^@/, ""), url: `https://www.youtube.com/${at}` }
    if (["channel", "c", "user"].includes(segments[0]) && segments[1]) {
      return { platform, handle: segments[1], url: `https://www.youtube.com/${segments[0]}/${segments[1]}` }
    }
    return null
  }

  const first = segments[0]
  if (!first) return null
  const cleaned = first.replace(/^@/, "")
  if (!cleaned || reservedSegments.has(cleaned.toLowerCase())) return null
  if (!/^[A-Za-z0-9._-]+$/.test(cleaned)) return null

  const profileUrls: Record<Exclude<Platform, "outro" | "youtube">, string> = {
    instagram: `https://www.instagram.com/${cleaned}/`,
    tiktok: `https://www.tiktok.com/@${cleaned}`,
    twitter: `https://x.com/${cleaned}`,
    threads: `https://www.threads.net/@${cleaned}`,
    facebook: `https://www.facebook.com/${cleaned}`,
    pinterest: `https://www.pinterest.com/${cleaned}/`,
    twitch: `https://www.twitch.tv/${cleaned}`,
    github: `https://github.com/${cleaned}`,
    kwai: `https://www.kwai.com/@${cleaned}`,
  }

  return { platform, handle: cleaned, url: profileUrls[platform] }
}
