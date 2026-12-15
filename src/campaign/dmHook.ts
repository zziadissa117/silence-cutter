// DM batches (his ask, 2026-12-15, from a reel he showed: "Trying to edit a
// video when suddenly... 😭"). Upright 9:16.
//
//   Hook   him at his laptop typing, full screen, the title (the batch's
//          headline) on top and his chat video over him - a client offering
//          $25, him typing "Sorry I don't do charity work", the client
//          correcting it to $250, him retyping "Hey! 250 sounds perfect :)".
//          It lasts as long as the chat video; its sound (the typing) and his
//          clip's own are both kept.
//   Then   two halves: him on top watching, a different take every few
//          seconds, and his screen recording under him - the steps already
//          written in it, its own sound kept. (His reel has them the other
//          way; he wants himself on top, 2026-12-15.)
//   End    a few seconds of him full screen (the thumbs up) with the call to
//          action ('Comment "EDIT" for the full process') - only when he has
//          added such a clip; else the call to action over the last seconds.
//
// Made by dmRender.ts.

import type { BankFile, BatchStep } from './batch'

/** The format's clips as the mixing reads them: one of each in every video
 *  (the end only when he added one). */
export const DM_STEPS = {
  chat: { id: 'dm-chat', name: 'The chat over you' },
  screen: { id: 'dm-screen', name: 'Your screen recording' },
  face: { id: 'dm-face', name: 'You watching' },
  end: { id: 'dm-end', name: 'You at the end' },
} as const

/** A DM format clip's part: 'chat' - the chat video over the hook (with the
 *  products); 'face' - him watching, on top; 'end' - him at
 *  the end (with his clips). Absent: the hook (his clips) or the screen
 *  recording (the products). */
export type DmRole = 'chat' | 'end'

export function dmSteps(reactions: readonly BankFile[], products: readonly BankFile[]): BatchStep[] {
  const ends = reactions.filter((f) => f.role === 'end')
  return [
    { ...DM_STEPS.chat, files: products.filter((f) => f.role === 'chat') },
    { ...DM_STEPS.screen, files: products.filter((f) => !f.role) },
    { ...DM_STEPS.face, files: reactions.filter((f) => f.role === 'face') },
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

/** How long one take of him watching stays before the next (his reel: three
 *  takes over 20 seconds). */
export const FACE_TURN_SEC = 7

/** The end: at most this long (his reel's is 2.2 s). */
export const END_SEC = 2.4

/** The call to action with no end clip: over this many last seconds. */
export const CTA_SEC = 2.4

/** The takes of him watching over a recording `length` seconds long: `first`
 *  (the one the mixing picked) and then the others in order after it, each
 *  for an equal share - one every FACE_TURN_SEC or so, never one twice. */
export function faceTurns(length: number, takes: readonly string[], first: string): { id: string; start: number; end: number }[] {
  const at = Math.max(0, takes.indexOf(first))
  const order = takes.length > 0 ? [...takes.slice(at), ...takes.slice(0, at)] : [first]
  const count = Math.max(1, Math.min(order.length, Math.round(length / FACE_TURN_SEC)))
  const each = length / count
  return order.slice(0, count).map((id, i) => ({ id, start: i * each, end: i === count - 1 ? length : (i + 1) * each }))
}

/** The chat's box in a `width` x `height` video for a chat `w` x `h`. */
export function chatBox(width: number, height: number, w: number, h: number): { x: number; y: number; width: number; height: number } {
  const boxW = width * CHAT_PLACE.width
  const boxH = w > 0 ? (boxW * h) / w : boxW / 2
  return { x: width * CHAT_PLACE.x - boxW / 2, y: height * CHAT_PLACE.y - boxH / 2, width: boxW, height: boxH }
}
