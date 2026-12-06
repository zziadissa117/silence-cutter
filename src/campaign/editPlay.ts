// The edit screen's Play, at the cuts (his ask, 2026-12-06: "Whenever a clip
// ends and we're at the cut part, it should end exactly where it should end
// and then restart exactly at the cut. Right now ... it's continuously
// playing"). The phone's player goes on playing what was cut while it looks
// for the next clip, so asking it to jump once the clip's end has gone by is
// always late. Here the end is worked out ahead - from where the player last
// said it was and the clock since - so the player can be stopped on it, moved
// while stopped, and started again on the next clip's first frame.

import type { Range } from '../media/silenceMath'

/** Clips this close are one: nothing was cut between them (a clip split
 *  for its speed). */
const TOUCHING = 0.02

/** Where the player is now: where it last said it was, plus the clock since
 *  at the clip's speed - it only says every so often. Never more than a
 *  quarter second ahead of what it said. */
export function playingAt(said: number, saidAt: number, now: number, rate: number): number {
  return said + Math.min(0.25, Math.max(0, (now - saidAt) / 1000)) * rate
}

/** What comes at the end of clip `part`: 'on' when the next clip starts right
 *  there (nothing to jump), the next clip's start to jump to, or null at the
 *  end of the last one. */
export function afterClip(keep: readonly Range[], part: number): 'on' | number | null {
  const next = keep[part + 1]
  if (!next) return null
  return next.start - keep[part].end < TOUCHING ? 'on' : next.start
}

/** Seconds on the clock until clip `part` ends, playing from `at` at `rate`. */
export function clockLeft(keep: readonly Range[], part: number, at: number, rate: number): number {
  return (keep[part].end - at) / Math.max(0.1, rate)
}
