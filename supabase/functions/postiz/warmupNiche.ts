// Which niche a warm-up video is (his pick, 2026-12-15: "Cutter guesses" -
// Claude looks at one frame of each video he drops in; one tap changes it).
// The niches are the warm-up bank's (cutter/warmbank.ts).
//
// Plain TypeScript, for Deno and the tests.

import { NICHES, isNiche, type NicheId } from '../cutter/warmbank.ts'

export const NICHE_SYSTEM = `You sort short vertical videos (TikTok, Instagram Reels) into one niche, from one frame of the video. The niches:
${NICHES.map((n) => `- ${n.id}: ${n.name}`).join('\n')}

"news" is current events and news. "self" is self-improvement, mindset, productivity, discipline. "editing" is video editing, content creation, filming. "finance" is money, investing, trading, crypto, business income. "betting" is sports betting and sports picks.

Pick the one niche the video most clearly belongs to, from what it shows: the screen, the objects, the setting, any words on it. Answer with JSON only: {"niche": "<one id>"}`

export const NICHE_SCHEMA = {
  type: 'object',
  properties: { niche: { type: 'string', enum: NICHES.map((n) => n.id) } },
  required: ['niche'],
  additionalProperties: false,
} as const

/** Claude's answer, or null when it isn't one of the niches. */
export function nicheFrom(value: unknown): NicheId | null {
  const niche = value && typeof value === 'object' ? (value as { niche?: unknown }).niche : null
  return isNiche(niche) ? niche : null
}

// --- A dropped video read: its niche, and the headline on it if it has one ---
//
// His idea (2026-12-18): he drops two kinds of videos - warm-up posts already
// done (a headline over them, their sound on) and raw clips. Claude says
// which niche each is, and reads a done post's headline - its words, look and
// place - so it goes on his raw clips of that niche with the post's sound.

export const READ_SYSTEM = `You look at stills from a short vertical video (TikTok, Instagram Reels): the first moments, then later on.

1. niche - the one niche it most clearly belongs to:
${NICHES.map((n) => `   - ${n.id}: ${n.name}`).join('\n')}
   "news" is current events and news. "self" is self-improvement, mindset, productivity, discipline. "editing" is video editing, content creation, filming. "finance" is money, investing, trading, crypto, business income. "betting" is sports betting and sports picks.

2. headline - words someone ADDED over the video as its hook, the big text a creator types on a post. Not words that are part of what was filmed (a phone or computer screen, a sign, a shirt, a product), not an app's own interface (usernames, buttons, like counts), not small captions of speech. A raw clip has none: text "".
   - text: the hook exactly as written, line breaks as \\n, capitals, punctuation and emoji kept. "" when there is none.
   - style: "box" for words in white (or light) rounded boxes; "snap" for one see-through dark band across the width; "outline" for anything else.
   - outlineColor: the outline or shadow colour as #rrggbb (#000000 when none or unsure).
   - size: "small", "medium" or "large" against the frame.
   - x, y: the middle of the block of words, as fractions of the video's width and height (0,0 top left).

Answer with JSON only.`

export const READ_SCHEMA = {
  type: 'object',
  properties: {
    niche: { type: 'string', enum: NICHES.map((n) => n.id) },
    headline: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        style: { type: 'string', enum: ['box', 'outline', 'snap'] },
        outlineColor: { type: 'string' },
        size: { type: 'string', enum: ['small', 'medium', 'large'] },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['text', 'style', 'outlineColor', 'size', 'x', 'y'],
      additionalProperties: false,
    },
  },
  required: ['niche', 'headline'],
  additionalProperties: false,
} as const

export interface PostLook {
  text: string
  style: 'box' | 'outline' | 'snap'
  outlineColor: string
  size: 'small' | 'medium' | 'large'
  x: number
  y: number
}

const within = (n: unknown, low: number, high: number, fallback: number) => {
  const v = Number(n)
  return Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback
}

/** Claude's read made safe: the niche (null when not one of them) and the
 *  headline (null for a raw clip). */
export function readFrom(value: unknown): { niche: NicheId | null; headline: PostLook | null } {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const niche = isNiche(v.niche) ? v.niche : null
  const h = v.headline && typeof v.headline === 'object' ? (v.headline as Record<string, unknown>) : null
  const text = typeof h?.text === 'string' ? h.text.trim().slice(0, 300) : ''
  if (!h || !text) return { niche, headline: null }
  return {
    niche,
    headline: {
      text,
      style: h.style === 'box' || h.style === 'snap' ? h.style : 'outline',
      outlineColor: typeof h.outlineColor === 'string' && /^#[0-9a-f]{6}$/i.test(h.outlineColor) ? h.outlineColor.toLowerCase() : '#000000',
      size: h.size === 'small' || h.size === 'large' ? h.size : 'medium',
      x: within(h.x, 0.05, 0.95, 0.5),
      y: within(h.y, 0.05, 0.95, 0.3),
    },
  }
}
