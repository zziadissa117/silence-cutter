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
