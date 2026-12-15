// A phrase said again - a retake, two, three or more tries - cut by itself:
// every earlier try goes, only the last stays (his ask, 2026-12-15: "When I
// say the same phrase 2 or 3 times in a row (retakes), the Cutter must always
// cut every earlier try and keep only the last one, automatically. No button,
// never ask me ... don't change how repeats are found").
//
// Found exactly as the caption check found them (repeats.findRepeats, not
// changed): on the words still in the video, the captions through the cut.
// findRepeats pairs each try with the next one - 1->2, then 2->3 from try 2 -
// so cutting the first try of every pair leaves only the last. Then found
// again on what is left, as the check did after each "Cut the first": a first
// try that ran on further than the second only pairs with the last once the
// second is out.
//
// The words of the tries cut leave the words the captions are made from
// (plan.spoken) - or the captions would pull the first of them back in - and
// are kept aside (plan.retaken), so a try he brings back on the timeline (the
// red +) is captioned again: `allHeard`, `heardIn`.

import type { WordChunk } from '../media/fillerWords'
import type { Range } from '../media/silenceMath'
import { captionWords, heardTime, type CaptionWord } from './captions'
import { cutOut } from './noiseCuts'
import { findRepeats, type Repeat } from './repeats'

/** Rounds of finding again on the words left. */
const ROUNDS = 4
/** How much may come before a try's first word in its kept part for the part
 *  to go whole: the pause's padding and a breath - never a word. */
const PART_LEAD_SEC = 0.6

export interface Retakes {
  keep: Range[]
  /** Each try cut, as findRepeats gave it, in the order found. */
  cut: Repeat[]
  /** What was taken out of the recording. */
  removed: Range[]
  /** The words that went with them, by when each was heard. */
  gone: Set<number>
}

/** A cut's ends taken back to the start of the kept part each is in when
 *  nothing he said is before it there: the breath before the first try goes
 *  with it, the lead-in before the try kept stays - as a pause is cut. */
export function wholeParts(range: Range, keep: readonly Range[], words: readonly CaptionWord[]): Range {
  const head = (t: number) => {
    const part = keep.find((k) => t >= k.start && t < k.end)
    if (!part || t - part.start > PART_LEAD_SEC) return t
    return words.some((w) => w.start >= part.start && w.start < t) ? t : part.start
  }
  return { start: head(range.start), end: head(range.end) }
}

/** `keep` with every earlier try of each phrase said again cut out. `heard`
 *  are the words as the captions are made from them (plan.spoken ?? words). */
export function cutRetakes(heard: readonly WordChunk[], keep: readonly Range[], rough: boolean): Retakes {
  let kept: Range[] = keep.map((k) => ({ ...k }))
  const cut: Repeat[] = []
  const removed: Range[] = []
  const gone = new Set<number>()
  for (let round = 0; round < ROUNDS; round++) {
    const words = captionWords(
      heard.filter((w) => !gone.has(w.start)),
      kept,
      { rough },
    )
    const found = findRepeats(words)
    if (found.length === 0) break
    for (const r of found) {
      const range = wholeParts(r.cut, kept, words)
      if (range.end <= range.start) continue
      kept = cutOut(kept, range)
      cut.push(r)
      removed.push(range)
      for (const w of words) if (w.start >= r.cut.start && w.start < r.cut.end) gone.add(heardTime(w).start)
    }
  }
  return { keep: kept, cut, removed, gone }
}

/** What of a plan the words come from: the words heard for the captions
 *  (`spoken`, else `words`) and the cut tries' (`retaken`). */
export interface HeardPlan {
  words: WordChunk[]
  spoken?: WordChunk[]
  retaken?: WordChunk[]
}

const byTime = (words: WordChunk[]) => [...words].sort((a, b) => a.start - b.start)
const overlaps = (w: { start: number; end: number }, keep: readonly Range[]) => keep.some((r) => w.end > r.start && w.start < r.end)

/** Every word heard, the cut tries' too, in time order: what a stretch he
 *  brings back gets its captions from (captions.withRestored). */
export function allHeard(plan: HeardPlan): WordChunk[] {
  const heard = plan.spoken ?? plan.words
  return plan.retaken?.length ? byTime([...heard, ...plan.retaken]) : heard
}

/** The words the captions are made from through `keep`, the cut as it is
 *  now: the plan's own, and the words of a cut try he has brought back since
 *  - outside `made`, the cut the Cutter made, and inside `keep` - the way
 *  withRestored brings back a part's words. Nothing brought back: exactly
 *  the plan's own words. */
export function heardIn(plan: HeardPlan, made: readonly Range[], keep: readonly Range[]): WordChunk[] {
  const heard = plan.spoken ?? plan.words
  const back = (plan.retaken ?? []).filter((w) => !overlaps(w, made) && overlaps(w, keep))
  return back.length > 0 ? byTime([...heard, ...back]) : heard
}
