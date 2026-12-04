// Random posting times inside a window, for a campaign with no times of its
// own.
//
// With no times, every video used to post the moment it was ready. A window
// - "between 10:00 and 22:00, 2 a day" - gives each day its own random times
// inside it instead, half an hour apart or more while they fit (closer when
// he wants more a day than that). The same campaign and date always give the
// same times, so a time is still a slot ("2026-10-09 14:37") that holds one
// video, exactly like one of his own times: everything that keeps two videos
// off one slot works unchanged.
//
// A window is his: it is used as he set it, all of it. One that ends at or
// before its start runs past midnight - 1 AM to 1 AM is the whole day.
//
// No imports: the posting function runs it on Deno, the phone's Batch tab and
// New post read it to show the same times, and the tests run it under Vitest.

export interface PostingWindow {
  /** "HH:MM", start of the window. */
  from: string
  /** "HH:MM", end of the window - later than `from`. */
  to: string
  /** How many times each day gets. */
  perDay: number
}

/** Times are this far apart while that many fit in the window. */
export const WINDOW_GAP_MINUTES = 30
/** The closest two times get when he wants more a day than fit half an hour
 *  apart - 125 a day on one account (his aim) is 11 minutes in a whole day.
 *  A time is a minute, so this is no limit at all. */
export const LEAST_GAP_MINUTES = 1
/** Every post also lands 0-9 minutes after its time (slots.ts jitterMinutes),
 *  so the last time is drawn this far before the window's end. */
const JITTER_ROOM = 10
export const MAX_PER_DAY = 12
const DAY_MINUTES = 24 * 60

/** What a campaign with neither its own times nor a window of its own posts
 *  by: the middle of the day, when posts do best. */
export const DEFAULT_WINDOW: PostingWindow = { from: '11:00', to: '18:00', perDay: 3 }

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** How long a window is, in minutes. One that ends at or before its start
 *  runs past midnight: 10 PM to 2 AM is 4 hours, 1 AM to 1 AM the whole day. */
export function lengthOf(window: Pick<PostingWindow, 'from' | 'to'>): number {
  const length = (minutesOf(window.to) - minutesOf(window.from) + DAY_MINUTES) % DAY_MINUTES
  return length === 0 ? DAY_MINUTES : length
}

/** Whether a window runs past midnight (lengthOf). */
export function pastMidnight(window: Pick<PostingWindow, 'from' | 'to'>): boolean {
  return minutesOf(window.to) <= minutesOf(window.from)
}

/** A window that can be used, or null. */
export function cleanWindow(value: unknown): PostingWindow | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const from = typeof v.from === 'string' ? v.from.trim() : ''
  const to = typeof v.to === 'string' ? v.to.trim() : ''
  const perDay = Number(v.perDay)
  if (!HHMM.test(from) || !HHMM.test(to)) return null
  if (lengthOf({ from, to }) <= JITTER_ROOM) return null
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > MAX_PER_DAY) return null
  return { from, to, perDay }
}

/** The minutes a window's times are drawn over: up to JITTER_ROOM before
 *  its end. */
export function spanOf(window: PostingWindow): number {
  return lengthOf(window) - JITTER_ROOM
}

/** How many times the window really fits `gap` apart: fewer than asked when
 *  it is too short for that many. */
export function fits(window: PostingWindow, gap = WINDOW_GAP_MINUTES): number {
  const span = spanOf(window)
  return Math.max(1, Math.min(window.perDay, Math.floor(span / gap) + 1))
}

/** The gap that fits `count` times in the window: half an hour when there
 *  is room, closer when he wants more than that allows (25 a day in 10 AM -
 *  10 PM is 29 minutes, 125 in the whole day 11), never under `least` - past
 *  that the window simply holds fewer. */
export function gapFor(window: PostingWindow, count: number, least = LEAST_GAP_MINUTES): number {
  if (count <= 1) return WINDOW_GAP_MINUTES
  const span = spanOf(window)
  return Math.max(least, Math.min(WINDOW_GAP_MINUTES, Math.floor(span / (count - 1))))
}

/** A small seeded generator: the same seed, the same numbers. */
function seeded(seed: string): () => number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  let state = hash >>> 0
  return () => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The day's times, in order. `key` is the campaign's id, so two campaigns
 *  with the same window still post at different times. Half an hour apart
 *  while as many as it asks for fit, closer when they don't (gapFor). In a
 *  window past midnight, the times after midnight are that date's early
 *  ones. */
export function windowTimes(window: PostingWindow, key: string, date: string, gap = gapFor(window, window.perDay)): string[] {
  const n = fits(window, gap)
  const start = minutesOf(window.from)
  const span = spanOf(window)
  // n points in the slack left after the gaps, then each pushed along by
  // the gaps before it: random, and never closer than the gap.
  const slack = span - (n - 1) * gap
  const random = seeded(`${key}|${date}`)
  const offsets = Array.from({ length: n }, () => Math.floor(random() * (slack + 1))).sort((a, b) => a - b)
  return offsets.map((offset, i) => hhmm((start + offset + i * gap) % DAY_MINUTES)).sort()
}

/** `count` times spread evenly from `from` to `to` (minutes of the day - the
 *  whole day unless said), his words (2026-10-26): "If it's 2 posts, 10 posts,
 *  or 50, it all has to be evenly separated and operated over a 24-hour
 *  period", and "I don't want them to always be in the same minute". One
 *  every (to - from) / count minutes; the whole row moved by a quarter to three
 *  quarters of a step - a different amount each day, so the minutes change -
 *  and each time nudged by up to a tenth of a step. Across midnight, the last
 *  of one day and the first of the next stay half a step to a step and a half
 *  apart. With a step of a few minutes or more, a time never lands on a minute
 *  ending in 0 or 5: those are his own round times, which the server nudges
 *  0-9 minutes (batch.ts batchChoices), and these must stay where they are. */
export function evenTimes(count: number, key: string, date: string, from = 0, to = DAY_MINUTES, hours?: readonly number[]): string[] {
  const room = Math.max(0, to - from)
  const n = Math.max(0, Math.min(Math.floor(count), room))
  if (n === 0) return []
  const step = room / n
  // One a minute or two: the plain grid.
  if (step < 3) return Array.from({ length: n }, (_, i) => hhmm(from + Math.floor(i * step)))
  // More at the day's best hours (bestHours.ts): evenly apart in the hours'
  // weight, so closer where it is high and further where it is low - never
  // closer than LEAST_EVEN_GAP while the day allows it.
  const scale = weightScale(hours, from, to, step)
  const random = seeded(`${key}|${date}|even`)
  const phase = step * (0.25 + 0.5 * random())
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    let m = Math.round(scale.minuteAt(from + phase + i * step + (random() - 0.5) * 0.2 * step))
    if (m % 5 === 0) m += random() < 0.5 ? -1 : 1
    m = Math.min(to - 1, Math.max(from, m, (out[i - 1] ?? from - 1) + 1))
    out.push(m)
  }
  return out.map(hhmm)
}

/** The closest two of a campaign's times come at its best hours, while the
 *  day's even step allows it: posting back to back gets accounts flagged
 *  (his words, 2026-11-01). */
export const LEAST_EVEN_GAP = 8
/** The most an hour's weight raises or lowers its rate: twice the day's
 *  usual at the best hours, half at the weakest - it always keeps posting. */
export const MOST_WEIGHT = 2

/** A day's hours (24 weights, 1 the day's usual rate) made safe to use: none
 *  or the wrong shape is no weighting; above all, each pulled toward 1 just
 *  enough that the best hour's gap stays LEAST_EVEN_GAP or more. */
export function usableHours(hours: readonly number[] | undefined, step: number): number[] | null {
  if (!hours || hours.length !== 24 || hours.some((w) => !Number.isFinite(w) || w <= 0)) return null
  const mean = hours.reduce((a, b) => a + b, 0) / 24
  const clamped = hours.map((w) => Math.min(MOST_WEIGHT, Math.max(1 / MOST_WEIGHT, w / mean)))
  const top = Math.min(MOST_WEIGHT, Math.max(1, step / LEAST_EVEN_GAP))
  const high = Math.max(...clamped)
  const pull = high > top ? (top - 1) / (high - 1) : 1
  const out = clamped.map((w) => 1 + (w - 1) * pull)
  return out.every((w) => Math.abs(w - 1) < 1e-6) ? null : out
}

/** Between the clock and the day's hours' weight, over `from` to `to`:
 *  `minuteAt` takes a place spread evenly over the span to the minute it
 *  falls on, `placeOf` a minute back. Without weights, both are the minute
 *  itself. */
export function weightScale(hours: readonly number[] | undefined, from: number, to: number, step: number) {
  const w = usableHours(hours, step)
  if (!w || to - from < 2) return { minuteAt: (x: number) => x, placeOf: (m: number) => m }
  const room = to - from
  // Weight before each minute of the span, then scaled to the span's length.
  const cum = new Float64Array(room + 1)
  for (let i = 0; i < room; i++) cum[i + 1] = cum[i] + w[Math.floor(((from + i) % DAY_MINUTES) / 60)]
  const total = cum[room]
  const placeOf = (m: number) => {
    const x = Math.min(room, Math.max(0, m - from))
    const i = Math.min(room - 1, Math.floor(x))
    return from + ((cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / total) * room
  }
  const minuteAt = (place: number) => {
    const target = (Math.min(room, Math.max(0, place - from)) / room) * total
    let lo = 0
    let hi = room
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (cum[mid] <= target) lo = mid
      else hi = mid
    }
    const part = cum[hi] - cum[lo]
    return from + lo + (part > 0 ? (target - cum[lo]) / part : 0)
  }
  return { minuteAt, placeOf }
}

/** The part of the day a campaign's batch posts in (his ask, 2026-12-04:
 *  "lets say i put from 11-12 am to post for a certain campaign the batch has
 *  to respect it too"): the hours he set - any window other than the one
 *  every campaign starts with - in minutes, `to` past 24 h for a window
 *  across midnight. Null: the whole day, as before (his pick: a campaign
 *  still on the starting 11-6 keeps its batch around the clock). */
export function batchSpan(window: unknown): { from: number; to: number } | null {
  const clean = cleanWindow(window)
  if (!clean) return null
  if (clean.from === DEFAULT_WINDOW.from && clean.to === DEFAULT_WINDOW.to) return null
  const from = minutesOf(clean.from)
  const to = from + lengthOf(clean)
  return { from, to }
}

/** evenTimes inside a batch's span (batchSpan), or the whole day: "HH:MM",
 *  in order. Across midnight, the times after it are that date's early ones
 *  (as windowTimes), without the day's best hours. */
export function evenTimesIn(count: number, key: string, date: string, span: { from: number; to: number } | null, hours?: readonly number[]): string[] {
  if (!span) return evenTimes(count, key, date, 0, DAY_MINUTES, hours)
  if (span.to <= DAY_MINUTES) return evenTimes(count, key, date, span.from, span.to, hours)
  return evenTimes(count, key, date, span.from, span.to)
    .map((t) => hhmm(minutesOf(t) % DAY_MINUTES))
    .sort()
}
