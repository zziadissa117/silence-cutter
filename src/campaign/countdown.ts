// 3-2-1 batches (his ask, 2026-12-13, from two reels he showed: "Using Roblox
// to pay my rent in under 35 seconds", "Using AI dropshipping to pay off my
// debt in under 30 seconds"). Square (1:1), never 9:16 - "that is the format".
//
//   Hook   him counting down 3, 2, 1 on his fingers, then a snap; the title
//          (the batch's headline) in a black band on top. No sound of its own.
//   Then   the square in two halves: on top him doing the work (a face take,
//          a different one from video to video - the slow sip while Ted calls
//          is in the take), under him his laptop's screen recording - one
//          recording holds every step, its own sound kept: the sound effects
//          are in it. Between the halves, in a black band, the step's words
//          ("1. Find a local business"), changing on each sound effect; at the
//          bottom of his half a stopwatch counting up from 00:00.00 (his
//          timer asset's own digits, assets/timer-digits.png), stopped on the
//          call to action.
//   End    the call to action ('Comment "TED" for the website I use') in the
//          band over the end of the recording - the result.
//
// The recording's steps are found once from its sound - each sound effect
// starts a step - and kept on the recording (BankFile.marks), shown on the
// format's card to check. Made by countdownRender.ts.

import type { BankFile, BatchStep } from './batch'

/** The format's clips as the mixing reads them, after the hook: one face
 *  take and one screen recording in every video. */
export const COUNTDOWN_STEPS = {
  face: { id: 'countdown-face', name: 'You doing it' },
  screen: { id: 'countdown-screen', name: 'Your screen recording' },
} as const

export function countdownSteps(reactions: readonly BankFile[], products: readonly BankFile[]): BatchStep[] {
  return [
    { ...COUNTDOWN_STEPS.face, files: reactions.filter((f) => f.role === 'face') },
    { ...COUNTDOWN_STEPS.screen, files: products.slice() },
  ]
}

/** What a 3-2-1 video needs beyond its clips: the step words and the call to
 *  action. */
export interface CountdownLook {
  steps: string[]
  cta: string
}

/** His example (2026-12-13), the start of a new format - changed on its card. */
export const EXAMPLE_STEPS = [
  'Find a local business',
  'Go to Foundable',
  'Tell Ted "Create a store for [the AI product]"',
  'Name it',
  'Let Ted cook',
  'Store built',
  'Tell Ted "call 5 local businesses"',
  'Sit back while Ted cold calls',
  'Sell [product] to these businesses',
]
export const EXAMPLE_CTA = 'Comment "TED" for the website I use'

/** The steps as written, each numbered: "1. Find a local business". A line
 *  he numbered himself keeps his number. */
export function numbered(steps: readonly string[]): string[] {
  const kept = steps.map((s) => s.trim()).filter(Boolean)
  return kept.map((s, i) => (/^\d+[.)]\s/.test(s) ? s : `${i + 1}. ${s}`))
}

/** How many marks a recording needs: where each step after the first starts,
 *  and where the call to action does. */
export function marksNeeded(look: CountdownLook): number {
  return Math.max(0, numbered(look.steps).length - 1) + (look.cta.trim() ? 1 : 0)
}

/** Where each step starts (seconds into the recording), and the call to
 *  action - the first step at 0, not kept. From the recording's loudness in
 *  `step`-second windows: each sound effect is a sudden jump in it. The
 *  strongest jumps at least MIN_APART apart are taken; when there are fewer
 *  than needed, the longest stretches are split in even parts. */
export function findMarks(levels: readonly number[], needed: number, length: number, step = 0.05): number[] {
  if (needed <= 0) return []
  const db = levels.map((l) => 20 * Math.log10(Math.max(1e-6, l)))
  const jumps: { at: number; by: number }[] = []
  for (let i = 4; i < db.length; i++) {
    const before = (db[i - 1] + db[i - 2] + db[i - 3] + db[i - 4]) / 4
    const by = db[i] - before
    // A local peak of the jump, a real sound (not silence breathing).
    if (by >= JUMP_DB && by >= (db[i + 1] ?? -Infinity) - before && db[i] > -50) jumps.push({ at: i * step, by })
  }
  const taken: number[] = []
  for (const j of jumps.sort((a, b) => b.by - a.by)) {
    if (taken.length >= needed) break
    if (j.at < MIN_APART || j.at > length - MIN_APART / 2) continue
    if (taken.some((t) => Math.abs(t - j.at) < MIN_APART)) continue
    taken.push(j.at)
  }
  const marks = taken.sort((a, b) => a - b)
  // Not enough sound effects heard: the longest stretches split evenly.
  while (marks.length < needed) {
    const bounds = [0, ...marks, length]
    let widest = 0
    for (let i = 1; i < bounds.length; i++) if (bounds[i] - bounds[i - 1] > bounds[widest + 1] - bounds[widest]) widest = i - 1
    marks.push((bounds[widest] + bounds[widest + 1]) / 2)
    marks.sort((a, b) => a - b)
  }
  return marks.map((m) => Math.round(m * 100) / 100)
}

/** A jump in loudness of at least this much (dB) over the moment before is a
 *  sound effect. */
const JUMP_DB = 9
/** Two steps never closer than this (seconds). */
const MIN_APART = 0.6

/** The marks to use for a recording: its own when they fit the steps, else
 *  found again (`find`) - a step added or taken out changes how many. */
export function marksFor(file: Pick<BankFile, 'marks'>, look: CountdownLook): number[] | null {
  const needed = marksNeeded(look)
  return file.marks && file.marks.length === needed ? file.marks : null
}

/** What the band says `t` seconds into the recording, and whether the call to
 *  action is up. */
export function bandAt(look: CountdownLook, marks: readonly number[], t: number): { text: string; cta: boolean } | null {
  const steps = numbered(look.steps)
  const cta = look.cta.trim()
  const starts = [0, ...marks]
  let i = starts.length - 1
  while (i > 0 && starts[i] > t) i--
  if (i < steps.length) return steps[i] ? { text: steps[i], cta: false } : null
  return cta ? { text: cta, cta: true } : null
}

/** The stopwatch `t` seconds into the recording: counting from 0, stopped
 *  when the call to action comes up. */
export function timerAt(look: CountdownLook, marks: readonly number[], t: number): number {
  const stop = look.cta.trim() && marks.length > 0 ? marks[marks.length - 1] : Infinity
  return Math.max(0, Math.min(t, stop))
}

/** "00:09.62", as the iPhone's stopwatch shows it. */
export function stopwatch(seconds: number): string {
  const hundredths = Math.floor(Math.max(0, seconds) * 100 + 1e-6)
  const m = Math.floor(hundredths / 6000) % 100
  const s = Math.floor(hundredths / 100) % 60
  const h = hundredths % 100
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(m)}:${two(s)}.${two(h)}`
}
