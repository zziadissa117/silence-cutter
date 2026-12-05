// Pauses under a sound that never stops (his report, 2026-12-05: a video
// that starts as a TikTok green screen - a video playing behind him, a
// woman talking - then him to the camera: the first part was not cut at
// all, the rest perfectly). The Cutter finds pauses by how quiet the sound
// gets (silenceMath.findSilentRanges); under a video or music playing the
// whole time, it never gets quiet, so nothing there is a pause.
//
// So: a stretch kept whole for a long time with no pause found in it is
// cut by his words instead - the gaps between the words heard in it, as
// long as a pause the preset would cut, go. Only such stretches: in a
// normal take a pause is found every few seconds, and nothing changes.

import type { Range, SilenceSettings } from '../media/silenceMath'

/** A kept stretch this long with no pause found is under a sound that
 *  never stops: cut by the words in it. */
export const BACKGROUND_RUN_SEC = 6
/** A gap between his words this long (at least) is a pause there - word
 *  times are rougher than the sound, so a little more than the preset's. */
const SHORTEST_GAP_SEC = 0.5
/** Kept either side of each word there. */
const WORD_PAD_SEC = 0.15

/** The pauses to cut in the long stretches of `keep`, from the words heard
 *  (`words`: on the video's clock). A stretch with no word heard is left as
 *  it is - nothing is known about it. */
export function backgroundGaps(
  keep: readonly Range[],
  words: readonly { text: string; start: number; end: number }[],
  settings: SilenceSettings,
): Range[] {
  const shortest = Math.max(settings.minSilenceSec, SHORTEST_GAP_SEC)
  const pad = Math.max(settings.paddingSec, WORD_PAD_SEC)
  const cuts: Range[] = []
  for (const k of keep) {
    if (k.end - k.start < BACKGROUND_RUN_SEC) continue
    const inside = words
      .filter((w) => w.text.trim() !== '' && w.end > k.start && w.start < k.end)
      .sort((a, b) => a.start - b.start)
    if (inside.length === 0) continue
    // The quiet between his words: before the first, between each, after the last.
    let from = k.start
    let first = true
    for (const w of inside) {
      const to = w.start
      if (to - from >= shortest) {
        const start = first ? from : from + pad
        const end = to - pad
        if (end - start > 0.05) cuts.push({ start, end })
      }
      from = Math.max(from, w.end)
      first = false
    }
    if (k.end - from >= shortest) {
      const start = from + pad
      if (k.end - start > 0.05) cuts.push({ start, end: k.end })
    }
  }
  return cuts
}

/** A pause found by the sound this long or more is always cut, whatever
 *  the words step does after (his report, 2026-12-05: a 2.7 s silence the
 *  pause finder had found came back - a word timed into it kept its "end").
 *  Its middle goes; this much is left at each side, room for a word's soft
 *  start or end. */
export const SURE_PAUSE_SEC = 0.8
export const SURE_EDGE_SEC = 0.25

/** The middles of the long pauses found by the sound, to cut again after
 *  everything the words put back. */
export function surePauses(silences: readonly Range[], duration: number): Range[] {
  return silences
    .filter((s) => s.end - s.start >= SURE_PAUSE_SEC)
    .map((s) => ({
      // At the very start or end of the video, no word is beside it there.
      start: s.start <= 0.01 ? 0 : s.start + SURE_EDGE_SEC,
      end: s.end >= duration - 0.01 ? duration : s.end - SURE_EDGE_SEC,
    }))
    .filter((r) => r.end - r.start > 0.05)
}

/** `range` with every one of `holes` taken out of it. */
export function without(range: Range, holes: readonly Range[]): Range[] {
  let parts: Range[] = [{ ...range }]
  for (const h of holes) {
    parts = parts.flatMap((p) => {
      if (h.end <= p.start || h.start >= p.end) return [p]
      const out: Range[] = []
      if (h.start > p.start) out.push({ start: p.start, end: h.start })
      if (h.end < p.end) out.push({ start: h.end, end: p.end })
      return out
    })
  }
  return parts.filter((p) => p.end - p.start > 0.05)
}
