// The clock of the edit screen's Play (his ask, 2026-12-07: "like TikTok's
// editor: the playhead stays fixed in the middle, the timeline scrolls under
// it smoothly every frame, and the picture plays without stopping at cuts").
// Play no longer asks the phone's player to jump at each cut: the preview
// draws the frames itself and lays his sound clip after clip on one audio
// clock (previewPlayer.ts). Here is only the arithmetic: from the kept clips
// and where Play starts, which moment of the recording is showing at each
// instant of playing, and the sound in short pieces.

import { speedOf } from './cuts'
import type { Range } from '../media/silenceMath'

/** One kept clip as Play goes through it: its stretch of the recording, its
 *  speed, and where it starts on Play's own clock (seconds since Play). */
export interface PlaySegment {
  start: number
  end: number
  speed: number
  at: number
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
      out.push({ segment, start, end, speed: s.speed, at: s.at + (start - s.start) / s.speed, fadeIn: k === 0, fadeOut: k === n - 1 })
    }
  })
  return out
}
