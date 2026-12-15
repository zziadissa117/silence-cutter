// The headline over a talking video, written by Claude from what he says in
// it - not his first line. His ask (2026-11-04): "Stop automatically putting
// the headline as the first line ... take a sort of summary of the whole
// video and make a headline about it that's going to grab people's
// attention. Take as an example my previous headlines."
//
// His report (2026-12-15): it was "almost always too long or too corny, and I
// rewrite it every time". What made it so, and what changed:
// - The examples were 30 bare headlines from his last 400 posts, batch posts
//   included - 22 of them batch formulas ("Claude + Roblox = $968/day"), and
//   Claude was told to copy their "casing". Now: his own talking videos only,
//   posted or scheduled, the same campaign first - each as what he said and
//   the headline he used, so Claude learns how he turns his words into one.
// - The rules: one glance (3 to 5 words, 6 at most), one concrete thing from
//   the video, a statement not a question, his spoken words, never an ad's or
//   an AI's (headlineStyle.ts, thrown out in code too).
// - Three are asked for, best first; the first that fits is used, so one too
//   long or too corny no longer means asking again.
//
// Plain TypeScript, for Deno and the tests.

import { HEADLINE_STYLE_RULE, cornyIn } from './headlineStyle.ts'
import { HEADLINE_LENGTH_RULE, fitsHeadline, headlineWords } from './headlineWords.ts'

/** How many Claude writes, best first. */
export const HEADLINE_CHOICES = 3

export const VIDEO_HEADLINE_SYSTEM = `You write the headline that sits over a short vertical talking video for a brand campaign (TikTok, Instagram Reels, YouTube Shorts). It is the hook, read in one glance - under a second and a half - while the viewer decides whether to swipe.

You are given what the creator says in the video, the campaign's name, and how he turned his past videos into headlines: what he said, then the headline he used, with views a video when known.

Write the headline the way he would:
- The one thing this video delivers - its most surprising, useful or specific point or promise, taken from the whole video - in his own words from it where they work.
- Concrete: a number, a price, a name, a result, or who it is for - only ones he says.
- Leave one small gap the video closes: the result, not how. Say "this" only when the video shows it.
- A statement, not a question - never a question the viewer can answer "no".
- Talk to the viewer ("you") when it fits.
- ${HEADLINE_LENGTH_RULE} Three to five words is best.
- ${HEADLINE_STYLE_RULE}
- From his past headlines take the angle and the kind of detail that worked. Do not copy one.
- Only say what the video itself says. Never invent facts, numbers, prices or results that are not in it.
- One line, in the language the video is spoken in (French stays French, never translated).

Before answering, check each one: read in one glance, he would say it out loud, true to this video, none of the words above. Write ${HEADLINE_CHOICES}, the best first.

Answer with JSON only: {"headlines": ["...", "...", "..."]}`

export const VIDEO_HEADLINE_SCHEMA = {
  type: 'object',
  properties: { headlines: { type: 'array', items: { type: 'string' } } },
  required: ['headlines'],
  additionalProperties: false,
}

export interface PastHeadline {
  text: string
  /** Views a video, when known. */
  views: number | null
}

/** His past headlines, each once, most viewed first, at most `max` - the
 *  Trial reels' examples (trialHeadlines.ts). */
export function pastHeadlines(rows: readonly { headline: string | null; views: number | null }[], max = 30): PastHeadline[] {
  const seen = new Map<string, { text: string; views: number[] }>()
  for (const row of rows) {
    const text = (row.headline ?? '').replace(/\s+/g, ' ').trim()
    if (!text || text.length > 160) continue
    const key = text.toLowerCase()
    const entry = seen.get(key) ?? { text, views: [] }
    if (typeof row.views === 'number' && Number.isFinite(row.views)) entry.views.push(row.views)
    seen.set(key, entry)
  }
  return [...seen.values()]
    .map((e) => ({ text: e.text, views: e.views.length > 0 ? Math.round(e.views.reduce((a, b) => a + b, 0) / e.views.length) : null }))
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
    .slice(0, max)
}

/** One of his own talking videos as cutter_posts keeps it. */
export interface PastVideo {
  headline: string | null
  /** The captions of the finished video. */
  transcript: string | null
  campaign_name: string | null
  /** Views per account. */
  views: Record<string, unknown> | null
}

/** A past video shown to Claude: the start of what he said, and the headline
 *  he used. */
export interface HeadlineExample {
  said: string
  headline: string
  /** Views a video on one account, when read. */
  views: number | null
  /** From this video's campaign. */
  same: boolean
}

/** How many words of each past video Claude sees - his hook is in the first
 *  sentence or two. */
const SAID_WORDS = 30

/** How many past videos Claude sees: the same campaign's first. */
const EXAMPLES = 16
const SAME_CAMPAIGN = 10

/** Views a video on one account: the accounts' counts, averaged - a video
 *  posted to four accounts is not four times as good. */
function perAccount(views: Record<string, unknown> | null): number | null {
  const counts = Object.values(views ?? {}).filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
  return counts.length > 0 ? Math.round(counts.reduce((a, b) => a + b, 0) / counts.length) : null
}

/** His talking videos (newest first, as read) as examples: each headline
 *  once, the campaign's own first (newest first - his style as it is now),
 *  then the others most viewed first. */
export function headlineExamples(rows: readonly PastVideo[], campaign: string): HeadlineExample[] {
  const seen = new Set<string>()
  const all: HeadlineExample[] = []
  for (const row of rows) {
    const headline = (row.headline ?? '').replace(/\s+/g, ' ').trim()
    const said = (row.transcript ?? '').replace(/\s+/g, ' ').trim().split(' ').slice(0, SAID_WORDS).join(' ')
    if (!headline || headline.length > 160 || !said) continue
    const key = headline.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const same = !!campaign.trim() && (row.campaign_name ?? '').trim().toLowerCase() === campaign.trim().toLowerCase()
    all.push({ said, headline, views: perAccount(row.views), same })
  }
  const same = all.filter((e) => e.same).slice(0, SAME_CAMPAIGN)
  const others = all
    .filter((e) => !e.same)
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
    .slice(0, EXAMPLES - same.length)
  return [...same, ...others]
}

/** What Claude is told. */
export function videoHeadlineMessage(words: string, campaign: string, past: readonly HeadlineExample[]): string {
  const line = (e: HeadlineExample) => `- He said: "${e.said}…" -> Headline: ${e.headline}${e.views !== null ? ` (${e.views} views a video)` : ''}`
  const same = past.filter((e) => e.same)
  const others = past.filter((e) => !e.same)
  return [
    `Campaign: ${campaign.slice(0, 120)}`,
    '',
    'His past videos and the headlines he used:',
    ...(past.length === 0 ? ['(none yet)'] : []),
    ...(same.length > 0 ? ['This campaign:', ...same.map(line)] : []),
    ...(others.length > 0 ? [same.length > 0 ? 'Other campaigns:' : 'His campaigns:', ...others.map(line)] : []),
    '',
    'What he says in this video:',
    words.slice(0, 6000),
  ].join('\n')
}

/** One of Claude's headlines made safe: one line, no quotes around it, no
 *  emoji, within six words, not corny. Empty when it isn't usable. */
function cleanOne(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const text = raw
    .replace(/\s*#\S+/g, '')
    // No emoji (his ask, 2026-12-05: "why is it always doing the skull emoji?"):
    // copied from one past headline, every new one had it, and those became
    // the past headlines the next ones copied.
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️⃣]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim()
  if (!text || text.length > 120 || !fitsHeadline(text) || cornyIn(text)) return ''
  return text
}

/** What Claude wrote, best first: its list, or one headline from an older
 *  answer. */
export function headlineChoices(value: unknown): string[] {
  if (!value || typeof value !== 'object') return []
  const { headlines, headline } = value as { headlines?: unknown; headline?: unknown }
  if (Array.isArray(headlines)) return headlines.filter((h): h is string => typeof h === 'string')
  return typeof headline === 'string' ? [headline] : []
}

/** Why one of Claude's headlines can't be used, as Claude is told it when
 *  asked again; null when it can. */
export function headlineProblem(raw: string): string | null {
  if (cleanOne(raw)) return null
  const corny = cornyIn(raw)
  if (corny) return `"${raw.trim()}" says "${corny}"`
  return `"${raw.trim()}" is ${headlineWords(raw)} words`
}

/** The first of Claude's headlines that is usable. Empty when none is - the
 *  phone then uses his first line. */
export function cleanVideoHeadline(value: unknown): string {
  for (const choice of headlineChoices(value)) {
    const text = cleanOne(choice)
    if (text) return text
  }
  return ''
}
