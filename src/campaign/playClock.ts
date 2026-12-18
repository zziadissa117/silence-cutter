// The clock of the edit screen's Play (his ask, 2026-12-07: "like TikTok's
// editor: the playhead stays fixed in the middle, the timeline scrolls under
// it smoothly every frame, and the picture plays without stopping at cuts").
// Play no longer asks the phone's player to jump at each cut: the preview
// draws the frames itself and lays his sound clip after clip on one audio
// clock (previewPlayer.ts). Here is only the arithmetic: from the kept clips
// and where Play starts, which moment of the recording is showing at each
// instant of playing, and the sound in short pieces.

import type { ClipPlace } from './clips'
import { outputTime, speedOf } from './cuts'
import type { Range } from '../media/silenceMath'

/** One kept clip as Play goes through it: its stretch of the recording, its
 *  speed, and where it starts on Play's own clock (seconds since Play). */
export interface PlaySegment {
  start: number
  end: number
  speed: number
  at: number
  /** A video joined on before or after him (clips.ts, endClips.ts), read
   *  from its own file - `origin` its first frame shown there
   *  (clipParts.openClip), `muted` not heard - not from his recording. */
  clip?: { place: ClipPlace; origin: number; muted: boolean }
}

/** The clips from `from` on - the first starting at `from` - each placed on
 *  Play's clock right after the one before: no gap, nothing of a cut. */
export function segmentsFrom(keep: readonly Range[], from: number): PlaySegment[] {
  const out: PlaySegment[] = []
  let at = 0
  for (const part of keep) {
    if (part.end <= from + 1e-6) continue
    const start = Math.max(part.start, from)
    const speed = speedOf(part)
    out.push({ start, end: part.end, speed, at })
    at += (part.end - start) / speed
  }
  return out
}

/** A video joined on, as Play reads it: its stretch of its own file, from
 *  its first frame shown to its end - the render's own (clipParts.openClip:
 *  `first`, `duration`) - and whether it is heard. */
export interface JoinedRange {
  first: number
  end: number
  muted: boolean
}

/** Play's clips on a timeline with videos joined on at its ends (his ask,
 *  2026-12-15: the added video "plays in the preview"), from where the
 *  playhead is - in the clip before (`local` seconds into it), on his
 *  recording (raw moment), or in the clip after: the clip before from there,
 *  his kept parts, the clip after - each on Play's clock right after the one
 *  before, as the finished video plays them. Each clip joined on plays whole,
 *  at its own speed. One not ready to play (absent from `joined`) is left
 *  out, as the render leaves out one it can't read. */
export function joinedSegments(
  keep: readonly Range[],
  from: { raw: number } | { end: { place: ClipPlace; local: number } },
  joined: Partial<Record<ClipPlace, JoinedRange>>,
): PlaySegment[] {
  const out: PlaySegment[] = []
  const add = (place: ClipPlace, range: JoinedRange, local: number) => {
    const start = Math.min(range.end, range.first + Math.max(0, local))
    if (range.end - start <= 1e-6) return
    out.push({ start, end: range.end, speed: 1, at: playLength(out), clip: { place, origin: range.first, muted: range.muted } })
  }
  if ('end' in from && from.end.place === 'after') {
    if (joined.after) add('after', joined.after, from.end.local)
    return out
  }
  if ('end' in from && joined.before) add('before', joined.before, from.end.local)
  const raw = 'end' in from ? (keep[0]?.start ?? 0) : from.raw
  const lead = playLength(out)
  for (const s of segmentsFrom(keep, raw)) out.push({ ...s, at: s.at + lead })
  if (joined.after) add('after', joined.after, 0)
  return out
}

/** How long Play lasts, on its clock. */
export function playLength(segs: readonly PlaySegment[]): number {
  const last = segs[segs.length - 1]
  return last ? last.at + (last.end - last.start) / last.speed : 0
}

/** Which clip is playing `clock` seconds into Play, and the moment of the
 *  recording showing then - null once Play is past its end. */
export function momentAt(segs: readonly PlaySegment[], clock: number): { index: number; raw: number } | null {
  if (segs.length === 0 || clock >= playLength(segs)) return null
  const t = Math.max(0, clock)
  let i = segs.length - 1
  while (i > 0 && segs[i].at > t) i--
  const s = segs[i]
  return { index: i, raw: Math.min(s.end, s.start + (t - s.at) * s.speed) }
}

/** A piece of his sound: a stretch of one clip, short enough to be ready in
 *  a moment, placed on Play's clock. Only a clip's own ends are faded (a few
 *  milliseconds, so a cut never clicks); pieces inside a clip meet exactly. */
export interface SoundPiece {
  segment: number
  start: number
  end: number
  speed: number
  at: number
  fadeIn: boolean
  fadeOut: boolean
  /** Read from a video joined on (PlaySegment.clip), not his recording. */
  clip?: ClipPlace
}

/** The sound of `segs` in pieces of at most `longest` seconds of recording. */
export function soundPieces(segs: readonly PlaySegment[], longest = 1.5): SoundPiece[] {
  const out: SoundPiece[] = []
  segs.forEach((s, segment) => {
    const n = Math.max(1, Math.ceil((s.end - s.start) / longest - 1e-9))
    const step = (s.end - s.start) / n
    for (let k = 0; k < n; k++) {
      const start = s.start + k * step
      const end = k === n - 1 ? s.end : start + step
      out.push({ segment, start, end, speed: s.speed, at: s.at + (start - s.start) / s.speed, fadeIn: k === 0, fadeOut: k === n - 1, ...(s.clip ? { clip: s.clip.place } : {}) })
    }
  })
  return out
}

/** How far the picture's clock is moved towards the sound's in one frame, at
 *  most: half a millisecond, never seen. */
const NUDGE_SEC = 0.0005
/** The share of the difference taken back each frame. */
const NUDGE_SHARE = 0.05
/** Further apart than this - Play starting, a hold, the sound's clock
 *  jumping - the picture takes the sound's clock as it is. */
const RELOCK_SEC = 0.05

/** The picture's clock while Play runs (his ask, 2026-12-15: "Play is
 *  smoother than before, but it still isn't as smooth as it should be").
 *  The sound's clock, read from the page, moves in steps of the phone's sound
 *  buffer - 9, 12, 20, 29 ms here - so a frame of his 30 fps video stayed up
 *  1, 2 or 3 screen refreshes by chance (a quarter of them not 2), and the
 *  timeline moved 0 to 6 pixels a refresh. Here the clock runs on the
 *  screen's own time - each refresh's timestamp - locked to the sound's
 *  clock and drawn towards it by at most half a millisecond a refresh: even,
 *  and still with his voice. The sound itself is laid exactly as before. */
export class FrameClock {
  private lock: { clock: number; at: number } | null = null

  /** Forgets the lock: the next frame takes the sound's clock as it is
   *  (Play starting, a hold). */
  reset(): void {
    this.lock = null
  }

  /** Play's clock (seconds) for the refresh drawn at `frameMs` (its
   *  timestamp, ms), given the sound's clock `sound` as read now. */
  at(frameMs: number, sound: number): number {
    if (!Number.isFinite(frameMs) || !Number.isFinite(sound)) {
      this.lock = null
      return sound
    }
    const lock = this.lock
    if (!lock) {
      this.lock = { clock: sound, at: frameMs }
      return sound
    }
    const expected = lock.clock + (frameMs - lock.at) / 1000
    const off = sound - expected
    if (Math.abs(off) > RELOCK_SEC) {
      this.lock = { clock: sound, at: frameMs }
      return sound
    }
    const clock = expected + Math.max(-NUDGE_SEC, Math.min(NUDGE_SEC, off * NUDGE_SHARE))
    this.lock = { clock, at: frameMs }
    return clock
  }
}

/** Why Play stopped when the phone's sound clock stood still under it
 *  (ClockWatch): not the video's fault - the edit screen makes the clock and
 *  the player fresh (CutsEditor), never hands the video to the phone's player. */
export const CLOCK_STOPPED = "the phone's sound clock stopped"
/** The sound's clock standing still this long while Play should be moving:
 *  stopped under it. iOS leaves it so for a page that was away - another app,
 *  the lock screen - and Play never moved again until he went Back and into
 *  the timeline (his report, 2026-12-18). Never held this long by the phone:
 *  its clock moves every refresh while it plays (the play reports' clock steps). */
export const CLOCK_DEAD_MS = 2000
/** Two looks this far apart: the page was asleep (no frame is drawn while it
 *  is away), not the clock standing still. */
const ASLEEP_MS = 500

/** Watches the sound's clock under Play, a look each refresh. */
export class ClockWatch {
  private seen: number | null = null
  private movedAt = 0
  private lookedAt: number | null = null

  /** `clock`: the sound's clock now (AudioContext.currentTime); `held`: held
   *  by the Cutter itself (waiting for a clip, its sound suspended on
   *  purpose); `now`: the page's clock (ms). True once it has stood still
   *  CLOCK_DEAD_MS while it should have moved. */
  stopped(clock: number, held: boolean, now: number): boolean {
    const asleep = this.lookedAt !== null && now - this.lookedAt > ASLEEP_MS
    this.lookedAt = now
    if (this.seen === null || clock !== this.seen || held || asleep) {
      this.seen = clock
      this.movedAt = now
      return false
    }
    return now - this.movedAt >= CLOCK_DEAD_MS
  }
}

/** The moments of the finished video (seconds, sorted) at which something the
 *  edit screen draws with React changes while Play runs: each thing he put on
 *  (a picture, a video, words, a sound) coming up and going, and the headline
 *  going. Between two of them only the timer, the canvas over the video and
 *  the captions move - drawn each frame without React (CutsEditor.followTime). */
export function redrawMoments(keep: readonly Range[], items: readonly { at: number; seconds: number }[], headlineSecs: number | null): number[] {
  const out: number[] = []
  for (const o of items) {
    const from = outputTime(keep, o.at)
    out.push(from, from + o.seconds)
  }
  if (headlineSecs !== null && Number.isFinite(headlineSecs)) out.push(headlineSecs)
  return [...new Set(out.filter((x) => Number.isFinite(x)))].sort((a, b) => a - b)
}

/** How many of `moments` (sorted) moment `out` has reached: it changes exactly
 *  when one is crossed - a thing comes up at its first moment (`out >= from`)
 *  and is gone at its last (`out >= from + seconds`). */
export function momentsPassed(moments: readonly number[], out: number): number {
  let lo = 0
  let hi = moments.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (moments[mid] <= out) lo = mid + 1
    else hi = mid
  }
  return lo
}
