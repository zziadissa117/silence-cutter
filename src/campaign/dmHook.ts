// DM batches (his ask, 2026-12-15, from a reel he showed: "Trying to edit a
// video when suddenly... 😭"). Upright 9:16.
//
//   Hook   him at his laptop typing, full screen, the title (the batch's
//          headline) on top and his chat video over him - a client offering
//          $25, him typing "Sorry I don't do charity work", the client
//          correcting it to $250, him retyping "Hey! 250 sounds perfect :)".
//          It lasts as long as the chat video; its sound (the typing) and his
//          clip's own are both kept.
//   Then   two halves, as in his reel: his screen recording on top - the
//          steps already written along its bottom, its own sound kept - and
//          him under it (his word, 2026-12-16: "I want to be at the bottom").
//          Under each part of the recording, the take of him that goes with
//          it (his ask, 2026-12-16): working, typing (telling the AI what to
//          do), chilling while the AI does it all - and through the fully
//          edited video - then working again. The parts are found by
//          themselves, where the recording's step words change (`findParts`).
//   End    a few seconds of him full screen (the thumbs up) with the call to
//          action ('Comment "EDIT" for the full process') - only when he has
//          added such a clip; else the call to action over the last seconds.
//
// Made by dmRender.ts.

import type { BankFile, BatchStep } from './batch'

/** The format's clips as the mixing reads them: one of each in every video
 *  (typing, chilling and the end only when he added some). */
export const DM_STEPS = {
  chat: { id: 'dm-chat', name: 'The chat over you' },
  screen: { id: 'dm-screen', name: 'Your screen recording' },
  work: { id: 'dm-face', name: 'You working' },
  type: { id: 'dm-type', name: 'You typing' },
  chill: { id: 'dm-chill', name: 'You chilling' },
  end: { id: 'dm-end', name: 'You at the end' },
} as const

/** A DM format clip's part: 'chat' - the chat video over the hook (with the
 *  products); with his clips, 'face' - him working (kept from the first
 *  version, when it was "you watching"), 'type' - him typing, 'chill' - him
 *  sitting back while the AI works, 'end' - him at the end. Absent: the hook
 *  (his clips) or the screen recording (the products). */
export type DmRole = 'chat' | 'end' | 'type' | 'chill'

/** What he is doing under a part of the recording. */
export type TakeKind = 'work' | 'type' | 'chill'

const ROLE_OF: Record<TakeKind, BankFile['role']> = { work: 'face', type: 'type', chill: 'chill' }
export const takesOf = (reactions: readonly BankFile[], kind: TakeKind): BankFile[] => reactions.filter((f) => f.role === ROLE_OF[kind])

export function dmSteps(reactions: readonly BankFile[], products: readonly BankFile[]): BatchStep[] {
  const ends = reactions.filter((f) => f.role === 'end')
  const types = takesOf(reactions, 'type')
  const chills = takesOf(reactions, 'chill')
  return [
    { ...DM_STEPS.chat, files: products.filter((f) => f.role === 'chat') },
    { ...DM_STEPS.screen, files: products.filter((f) => !f.role) },
    { ...DM_STEPS.work, files: takesOf(reactions, 'work') },
    ...(types.length > 0 ? [{ ...DM_STEPS.type, files: types }] : []),
    ...(chills.length > 0 ? [{ ...DM_STEPS.chill, files: chills }] : []),
    ...(ends.length > 0 ? [{ ...DM_STEPS.end, files: ends }] : []),
  ]
}

/** His hook clips: his clips with no part of their own. */
export const dmHooks = (reactions: readonly BankFile[]): BankFile[] => reactions.filter((f) => !f.role)

/** His example (2026-12-15), the start of a new format - changed on its card. */
export const EXAMPLE_DM_CTA = 'Comment "EDIT" for the full process'

/** Where the chat sits over the hook, measured on his reel: centred across,
 *  its middle 72% of the way down, 70% of the width. */
export const CHAT_PLACE = { x: 0.5, y: 0.723, width: 0.704 }

/** The end: at most this long (his reel's is 2.2 s). */
export const END_SEC = 2.4

/** The call to action with no end clip: over this many last seconds. */
export const CTA_SEC = 2.4

/** His recording's parts in order, by what he does under each (his words,
 *  2026-12-16): working (upload the footage), typing (tell the AI how), chilling
 *  (the AI edits it), the fully edited video (still chilling - the same take,
 *  2026-12-17: "four different cuts in that whole screen recording"), working
 *  again (download, send it to the client). Parts past these: working. */
export const PART_KINDS: TakeKind[] = ['work', 'type', 'chill', 'chill', 'work']

/** The bottom of the recording, where its step words are: this share of its height. */
export const WORDS_BAND = 0.14
/** A change in the words: the band's mean change (0-255) between two looks 0.1 s apart. */
const WORDS_CHANGE = 22
/** Two changes closer than this are one. */
const CHANGE_GAP_SEC = 1

/** Where the recording's step words change, from its words band looked at
 *  every `step` seconds (grey values, one array a look): the parts' starts
 *  after 0. With fewer than two changes found (no words along its bottom),
 *  the recording is split evenly into the five parts instead. */
export function findParts(bands: readonly Float32Array[], step: number, length: number): number[] {
  const starts: number[] = []
  for (let i = 1; i < bands.length; i++) {
    const a = bands[i - 1]
    const b = bands[i]
    let sum = 0
    for (let k = 0; k < b.length; k++) sum += Math.abs(b[k] - a[k])
    const t = i * step
    if (sum / Math.max(1, b.length) >= WORDS_CHANGE && t - (starts.at(-1) ?? -CHANGE_GAP_SEC) >= CHANGE_GAP_SEC && t > 0.3 && t < length - 0.3) starts.push(t)
  }
  if (starts.length >= 2) return starts
  return PART_KINDS.slice(1).map((_, i) => ((i + 1) * length) / PART_KINDS.length)
}

/** The take of him under each part: the kind the part wants, the one the
 *  mixing picked first, the others of that kind after it (working at the start
 *  and the end: two different takes when there are; chilling through the
 *  edited video: the same take on). A kind he has no takes of: working, else
 *  any take. */
export function partTakes(
  starts: readonly number[],
  length: number,
  takes: Readonly<Record<TakeKind, readonly string[]>>,
  picked: Partial<Record<TakeKind, string>>,
): { id: string; kind: TakeKind; start: number; end: number }[] {
  const seen: Record<TakeKind, number> = { work: 0, type: 0, chill: 0 }
  const bounds = [0, ...starts, length]
  const all = [...takes.work, ...takes.type, ...takes.chill]
  const out: { id: string; kind: TakeKind; start: number; end: number }[] = []
  for (let i = 0; i + 1 < bounds.length; i++) {
    const want = PART_KINDS[i] ?? 'work'
    // A part that wants what the part before it wanted (chilling through the
    // edited video) goes on with the same take: four cuts of him, never five
    // (his ask, 2026-12-17).
    const last = out.at(-1)
    if (i > 0 && last && (PART_KINDS[i - 1] ?? 'work') === want) {
      last.end = bounds[i + 1]
      continue
    }
    const kind: TakeKind = takes[want].length > 0 ? want : takes.work.length > 0 ? 'work' : want
    const list = takes[kind].length > 0 ? takes[kind] : all
    if (list.length === 0) continue
    const at = Math.max(0, list.indexOf(picked[kind] ?? ''))
    const id = list[(at + seen[kind]++) % list.length]
    // The same take on through a part that follows it (no typing take: working
    // twice in a row): one cut, not two.
    if (last && last.id === id) last.end = bounds[i + 1]
    else out.push({ id, kind, start: bounds[i], end: bounds[i + 1] })
  }
  return out
}

/** The chat's box in a `width` x `height` video for a chat `w` x `h`. */
export function chatBox(width: number, height: number, w: number, h: number): { x: number; y: number; width: number; height: number } {
  const boxW = width * CHAT_PLACE.width
  const boxH = w > 0 ? (boxW * h) / w : boxW / 2
  return { x: width * CHAT_PLACE.x - boxW / 2, y: height * CHAT_PLACE.y - boxH / 2, width: boxW, height: boxH }
}

/** Whether a DM recording's own sound is in the video (his ask, 2026-12-17:
 *  "choose to mute some recordings and unmute others, at will"): his pick on
 *  the recording, else its kind's usual - him typing at the laptop (a clip of
 *  him with no role), the chat and the screen recording heard; his takes under
 *  the recording and his end clip not. */
export function dmSoundOn(file: { role?: string; sound?: boolean }, kind: 'reactions' | 'products'): boolean {
  if (typeof file.sound === 'boolean') return file.sound
  if (kind === 'products') return !file.role || file.role === 'chat'
  return !file.role
}
