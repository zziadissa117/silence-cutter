// The videos joined on before and after him (clips.ts) on the edit screen's
// timeline (his ask, 2026-12-15: "A + button on a white square at the very
// start of the first clip on the timeline, and the same + button at the very
// end of the whole timeline ... The added video shows on the timeline as its
// own clip at the start or end, plays in the preview, and is in the finished
// video"). The clips are the questions page's own (job.day.clips: a clip's
// id, "none", or the angle's): only where they are added and seen is new.
//
// Here only the arithmetic of a timeline that starts with the clip before
// and ends with the clip after - the finished video's own clock, as the
// render lays it out (render.ts: the clip before from 0, him from its end,
// the clip after from his end): everything of his - the headline, captions,
// what he put on - keeps its moment on his recording and sits after the clip
// before, as in the finished video.

import type { Range } from '../media/silenceMath'
import { CLIP_PLACES, clipFor, type ClipPlace } from './clips'
import { keptLength, outputTime, partAt, sourceAt } from './cuts'
import type { JobClips } from './store'

/** How long the clip before and the clip after run (seconds; 0 for none). */
export interface EndLengths {
  lead: number
  tail: number
}

/** The playhead in one of the clips at the ends: `local` seconds into it,
 *  from its first frame shown. */
export interface EndSpot {
  place: ClipPlace
  local: number
}

/** This video's own picks at its ends (job.day.clips): a clip's id, "none",
 *  or nothing for its angle's. */
export type EndPicks = Partial<Record<ClipPlace, string>>
/** Each end's clip without its sound (true) or with it (false). */
export type EndMute = Partial<Record<ClipPlace, boolean>>

/** The clips at the ends as the edit screen holds them: Undo puts them back. */
export interface EndState {
  picks: EndPicks
  mute: EndMute
}

/** The clip at one end: the video's own pick, none, or its angle's. */
export function endClipId(state: EndState, angle: EndPicks, place: ClipPlace): string | null {
  return clipFor(state.picks[place], angle[place])
}

/** The pick that takes one end's clip off this video: "none" when its angle
 *  has one there (it would come back otherwise), else no pick at all - as the
 *  questions page's "None" does (ClipsField). */
export function offPick(angle: EndPicks, place: ClipPlace): string | undefined {
  return angle[place] ? 'none' : undefined
}

/** The timeline's whole length: the clip before, his kept parts, the clip after. */
export function timelineLength(keep: readonly Range[], ends: EndLengths): number {
  return ends.lead + keptLength(keep) + ends.tail
}

/** Where raw moment `raw` of his recording sits on the timeline. */
export function rawPos(keep: readonly Range[], ends: EndLengths, raw: number): number {
  return ends.lead + outputTime(keep, raw)
}

/** Where a spot in a clip at an end sits on the timeline. */
export function spotPos(keep: readonly Range[], ends: EndLengths, spot: EndSpot): number {
  return spot.place === 'before' ? spot.local : ends.lead + keptLength(keep) + spot.local
}

/** His moment nearest a clip at an end: his first kept moment for the clip
 *  before, his last for the clip after - where his recording waits under it. */
export function nearestRaw(keep: readonly Range[], place: ClipPlace): number {
  if (keep.length === 0) return 0
  if (place === 'before') return keep[0].start
  const last = keep[keep.length - 1]
  return Math.max(last.start, last.end - 0.001)
}

/** Where the playhead opens on the timeline editor (his answer, 2026-12-15,
 *  to "Open at the very start instead, so Play shows the clip first?": "Open
 *  at the very start"): with a clip before him (`lead` long), on its first
 *  frame - 0 of the finished video, Play from there plays it, him, the clip
 *  after; without one, null: on his own video, where it opened before. */
export function openSpotFor(lead: number): EndSpot | null {
  return lead > 0 ? { place: 'before', local: 0 } : null
}

/** The clip before as the timeline shows it: which clip (none: null) and
 *  how long it runs there (0: not on the timeline). */
export interface BeforeClip {
  id: string | null
  lead: number
}

/** Where the playhead goes when the clip before changes, so the very start
 *  of the video is what he sees: `start` - one came (the timeline editor
 *  shown on a video with one, one added with the +, brought back by Undo or
 *  Redo, another in its place): on its first frame (`openSpotFor`); `his` -
 *  it went (Delete, Undo of its add, Redo of its Delete, not on the phone
 *  any more): on his first moment, the video's start now; null - neither (its
 *  sound changed, or only the clip after): the playhead stays where it is. */
export function beforeMove(was: BeforeClip, now: BeforeClip): 'start' | 'his' | null {
  if (now.lead > 0 && now.id !== null && (was.lead <= 0 || was.id !== now.id)) return 'start'
  if (now.lead <= 0 && was.lead > 0) return 'his'
  return null
}

/** What is at `pos` seconds of the timeline: a spot in a clip at an end, or
 *  his recording's raw moment (past his last frame: on it). */
export function placeAt(keep: readonly Range[], ends: EndLengths, pos: number): { end: EndSpot } | { raw: number } {
  const at = Math.max(0, pos)
  const kept = keptLength(keep)
  if (ends.lead > 0 && at < ends.lead) return { end: { place: 'before', local: at } }
  if (ends.tail > 0 && at >= ends.lead + kept) return { end: { place: 'after', local: Math.min(at - ends.lead - kept, Math.max(0, ends.tail - 0.001)) } }
  let raw = sourceAt(keep, at - ends.lead)
  if (partAt(keep, raw) < 0 && keep.length > 0) raw = nearestRaw(keep, 'after')
  return { raw }
}

/** A video's clips at its ends as the edit screen starts from them: its own
 *  picks (job.day.clips), and the sound each end plays with - its own, else
 *  as last set for its angle (`muted`: clips.clipMuted). */
export function endStateOf(clips: JobClips | undefined, muted: (place: ClipPlace) => boolean): EndState {
  const picks: EndPicks = {}
  const mute: EndMute = {}
  for (const place of CLIP_PLACES) {
    const pick = clips?.[place]
    if (pick) picks[place] = pick
    mute[place] = muted(place)
  }
  return { picks, mute }
}

/** A video's clips (job.day.clips) with the edit screen's in: its own pick
 *  at each end - a clip's id, "none", or none for its angle's, as the
 *  questions page's Add and None set them - and, at each end whose sound was
 *  changed there (`muted`: as it was), its sound for this video, as the
 *  questions page's Muted sets it; the ends whose sound changed, for the
 *  angle's next videos (clips.keepClipMuted). Nothing left to keep: none. */
export function withEnds(clips: JobClips | undefined, state: EndState, muted: (place: ClipPlace) => boolean): { clips: JobClips | undefined; sound: ClipPlace[] } {
  const next: JobClips = { ...clips }
  const sound: ClipPlace[] = []
  for (const place of CLIP_PLACES) {
    const pick = state.picks[place]
    if (pick) next[place] = pick
    else delete next[place]
    const now = state.mute[place] === true
    if (now !== muted(place)) {
      next.mute = { ...next.mute, [place]: now }
      sound.push(place)
    }
  }
  return { clips: next.before || next.after || next.cues || next.mute ? next : undefined, sound }
}
