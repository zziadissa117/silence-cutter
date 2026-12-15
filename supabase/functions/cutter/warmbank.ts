// The warm-up bank (his ask, 2026-12-15, replacing the warm-up ideas): "a bank
// of different headlines for the warmup posts, with a bank of different
// musics for those warmup posts, ... classified by category" - seven niches,
// fixed. He drops in videos; each gets its niche's headline and song.
//
// One row of cutter_config per niche, `warmbank:<niche>`: its headlines and
// its songs (taken from his music bank, files at music/<sha>). Every login
// reads the bank (his OK: everyone, read-only); only the owner - and his
// CUTTER bot, for headlines - changes it.
//
// No imports: the cutter function and the bot run it on Deno, the tests under Vitest.

export const WARM_BANK_KEY = 'warmbank:'

export const NICHES = [
  { id: 'ai', name: 'AI/tech' },
  { id: 'fitness', name: 'Fitness' },
  { id: 'editing', name: 'Video editing' },
  { id: 'finance', name: 'Finance/trading' },
  { id: 'news', name: 'Actualities' },
  { id: 'self', name: 'Self-improvement' },
  { id: 'betting', name: 'Sports betting' },
] as const

export type NicheId = (typeof NICHES)[number]['id']

export const isNiche = (value: unknown): value is NicheId => typeof value === 'string' && NICHES.some((n) => n.id === value)

/** A song of the bank: one of his music bank's, by what is in it. */
export interface WarmSong {
  id: string
  name: string
  sha: string
  type: string
  size: number
}

export interface WarmNiche {
  id: NicheId
  name: string
  headlines: string[]
  songs: WarmSong[]
}

export const MAX_HEADLINES = 300
export const MAX_SONGS = 60
const SHA = /^[0-9a-f]{64}$/

/** A headline as it goes on a video: one line, no quotes around it, not too long. */
export function cleanHeadline(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim()
  return text && text.length <= 140 ? text : null
}

/** Headlines kept once each (whatever their case), in the order given. */
export function cleanHeadlines(value: unknown): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of Array.isArray(value) ? value : []) {
    const text = cleanHeadline(item)
    if (!text || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    out.push(text)
  }
  return out.slice(0, MAX_HEADLINES)
}

export function cleanSongs(value: unknown): WarmSong[] {
  const out: WarmSong[] = []
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== 'object') continue
    const s = item as Record<string, unknown>
    if (typeof s.sha !== 'string' || !SHA.test(s.sha) || out.some((o) => o.sha === s.sha)) continue
    if (typeof s.type !== 'string' || !/^audio\/[\w.+-]+$/.test(s.type)) continue
    const name = typeof s.name === 'string' ? s.name.trim().slice(0, 120) : ''
    const id = typeof s.id === 'string' ? s.id.slice(0, 80) : s.sha
    const size = Number(s.size)
    out.push({ id, name: name || 'Song', sha: s.sha, type: s.type, size: Number.isFinite(size) && size > 0 ? size : 0 })
  }
  return out.slice(0, MAX_SONGS)
}

/** The whole bank from its rows: every niche, in order, empty when it has no row. */
export function bankFrom(rows: readonly { key: string; value: string }[]): WarmNiche[] {
  return NICHES.map((n) => {
    const row = rows.find((r) => r.key === `${WARM_BANK_KEY}${n.id}`)
    let parsed: Record<string, unknown> = {}
    try {
      parsed = row ? (JSON.parse(row.value) as Record<string, unknown>) : {}
    } catch {
      parsed = {}
    }
    return { id: n.id, name: n.name, headlines: cleanHeadlines(parsed.headlines), songs: cleanSongs(parsed.songs) }
  })
}

/** Headlines added to a niche's: the new ones after the ones there, none twice. */
export function withHeadlines(have: readonly string[], add: unknown): { headlines: string[]; added: string[] } {
  const known = new Set(have.map((h) => h.toLowerCase()))
  const added = cleanHeadlines(add).filter((h) => !known.has(h.toLowerCase()))
  return { headlines: cleanHeadlines([...have, ...added]), added }
}

/** Every song file of the bank: what a login may fetch. */
export const bankShas = (bank: readonly WarmNiche[]): Set<string> => new Set(bank.flatMap((n) => n.songs.map((s) => s.sha)))
