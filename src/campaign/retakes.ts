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
// Only after a pause (his answer, 2026-12-15: "Only cut after a pause"): an
// earlier try goes only when the Cutter already cut a pause between it and the
// next one - he stopped before saying it again (`pausedBetween`). Said
// straight through, both stay: "not for you, not for you" is how he talks.
// A pause the sound itself found there counts too, though the cut kept it
// (his answer, 2026-12-15: "Yes count it"): a word timed over it holds it in
// the cut. And one the sound found inside the earlier try (his answer,
// 2026-12-15: "Yes, cut those too"): he stopped in the middle of it, then
// started again.
//
// The words of the tries cut leave the words the captions are made from
// (plan.spoken) - or the captions would pull the first of them back in - and
// are kept aside (plan.retaken), so a try he brings back on the timeline (the
// red +) is captioned again: `allHeard`, `heardIn`.

import { isFillerWord, type WordChunk } from '../media/fillerWords'
import type { Range } from '../media/silenceMath'
import { captionWords, heardTime, type CaptionWord } from './captions'
import { cutOut } from './noiseCuts'
import { findRepeats, type Repeat } from './repeats'

/** Rounds of finding again on the words left. */
const ROUNDS = 4
/** How much may come before a try's first word in its kept part for the part
 *  to go whole: the pause's padding and a breath - never a word. */
const PART_LEAD_SEC = 0.6
/** How far apart the speech model's own time for a word (plan.words) and its
 *  time in `spoken` can be and still be the same word. */
const SAME_WORD_SEC = 1

/** How much shorter than his pacing's shortest pause a pause the sound found
 *  may measure and still be one - findSilentRanges' own slack. */
const SLACK_SEC = 1e-6

/** The pauses the sound found (plan.ts `silences`: findSilentRanges, before
 *  any word put one back) and the shortest pause his pacing cuts
 *  (`minSilenceSec`) - the same that decides the pauses the cut takes out. */
export interface SoundPauses {
  silences: readonly Range[]
  shortest: number
}

/** A word as findRepeats compares them: lower case, letters, digits and '. */
const sameWay = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '')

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
 *  with it, the lead-in before the try kept stays - as a pause is cut. A
 *  word counts by its caption or by when it was heard: a word heard just
 *  before the part has its caption at the end of the part before it, while
 *  its sound runs on into this one ("then." went with the try after it). */
export function wholeParts(range: Range, keep: readonly Range[], words: readonly CaptionWord[]): Range {
  const head = (t: number) => {
    const part = keep.find((k) => t >= k.start && t < k.end)
    if (!part || t - part.start > PART_LEAD_SEC) return t
    const before = (w: CaptionWord) => (w.start >= part.start && w.start < t) || (heardTime(w).end > part.start && heardTime(w).start < t)
    return words.some(before) ? t : part.start
  }
  return { start: head(range.start), end: head(range.end) }
}

/** A repeat's cut on the recording: from when the first try's first word
 *  was heard to when the next try's was. findRepeats gives where their
 *  captions show, and captionWords can show a caption away from its word
 *  near a cut - a word heard just before a stretch at the end of the one
 *  before it, a word crowded after another later than it is said - so cut
 *  there, a retake took the end of the sentence before it ("okay listen"
 *  lost half of "listen") or the start of the try kept. Two words heard at
 *  the same moment where a cut would go - the word before the first try and
 *  its first word, or the last word cut and the first kept - can't be told
 *  apart: that try is not cut (nothing: an empty range), as before. */
export function heardCut(r: Repeat, words: readonly CaptionWord[]): Range {
  const i = words.findIndex((w) => w.start === r.cut.start)
  const j = words.findIndex((w, k) => k > i && w.start === r.cut.end)
  if (i < 0 || j < 0) return r.cut
  const at = (k: number) => heardTime(words[k]).start
  if ((i > 0 && at(i - 1) >= at(i)) || at(j - 1) >= at(j)) return { start: at(i), end: at(i) }
  return { start: at(i), end: at(j) }
}

/** Whether he stopped before saying it again: a pause the Cutter already cut
 *  - a stretch out of `keep`, silence or an "um" - between the end of the
 *  first try and the start of the next, by when they were heard (from the
 *  middle of the one word to the middle of the other: the speech model's
 *  times run 0.2 s either way). A false start after the first try ("um wait
 *  no") is still before the next. `keep` is the cut before any try was taken
 *  out: a try cut is no pause.
 *
 *  Or a pause the sound itself found there (`pauses`, each at least as long
 *  as the pause his pacing cuts) though the cut kept it - his answer,
 *  2026-12-15, "Yes count it": a word timed over the pause holds it in the
 *  cut (IMG_2935, "And you probably already tried to fix it." twice, one
 *  kept part over both, the second "And" timed 1.74 s long). Looked for up
 *  to the END of the next try's first word, as that word can be the one
 *  stretched over it.
 *
 *  With `inside`, also one the sound found inside the earlier try - his
 *  answer, 2026-12-15, "Yes, cut those too": IMG_2935's first try, "...tried
 *  [a second] to fix it.", the next begun 0.3 s after. A pause starting once
 *  he has started the try: from its first word's start by the letter
 *  model's exact times; by the speech model's own (`rough`) only once that
 *  word has ended - it times a word starting far too early, pulled back over
 *  the pause before it (IMG_2935's second "And", 1.75 s), and a pause before
 *  the try, or its second half after a breath, then began after that start:
 *  a line said straight through lost its first half. Never in a try made of
 *  pieces put back together across a try already cut (`gone`, a word cut
 *  between its words): the pauses of the try cut between them counted as
 *  its own, and the try kept lost its first words. */
export function pausedBetween(
  r: Repeat,
  words: readonly CaptionWord[],
  keep: readonly Range[],
  pauses: readonly Range[] = [],
  inside?: { rough: boolean; gone: ReadonlySet<number> },
): boolean {
  const i = words.findIndex((w) => w.start === r.cut.start)
  const j = words.findIndex((w, k) => k > i && w.start === r.cut.end)
  if (i < 0 || j < 0) return false
  // The first try's words as findRepeats matched them.
  let n = 0
  while (i + n < j && j + n < words.length && sameWay(words[i + n].text) && sameWay(words[i + n].text) === sameWay(words[j + n].text)) n++
  const first = heardTime(words[i])
  const last = heardTime(words[i + Math.max(0, n - 1)])
  const next = heardTime(words[j])
  const from = (last.start + last.end) / 2
  const to = (next.start + next.end) / 2
  const parts = [...keep].sort((a, b) => a.start - b.start)
  if (parts.some((part, k) => k > 0 && part.start > parts[k - 1].end && part.start > from && parts[k - 1].end < to)) return true
  if (pauses.some((p) => p.end > from && p.start < next.end)) return true
  if (!inside || [...inside.gone].some((t) => t > first.start && t < last.start)) return false
  const started = inside.rough ? first.end : first.start
  return pauses.some((p) => p.start >= started && p.start < next.end)
}

/** `keep` with every earlier try of each phrase said again - and followed by
 *  a pause, `pausedBetween` - cut out. `heard` are the words as the captions
 *  are made from them (plan.spoken ?? words); `sound`, the pauses the sound
 *  found, for one the cut kept.
 *
 *  First every try exactly as before his answer "Yes, cut those too" - by a
 *  pause between it and the next - then, on what is left, those with a pause
 *  inside them too. Both at once, a try cut for the pause inside it could
 *  take away the try an earlier one paired with, and that one, now more than
 *  8 s from the next try left, stayed: a try cut before was left in. */
export function cutRetakes(heard: readonly WordChunk[], keep: readonly Range[], rough: boolean, sound?: SoundPauses): Retakes {
  const pauses = (sound?.silences ?? []).filter((p) => p.end - p.start >= (sound?.shortest ?? 0) - SLACK_SEC)
  let kept: Range[] = keep.map((k) => ({ ...k }))
  const cut: Repeat[] = []
  const removed: Range[] = []
  const gone = new Set<number>()
  for (const inside of [undefined, { rough, gone }]) {
    for (let round = 0; round < ROUNDS; round++) {
      const words = captionWords(
        heard.filter((w) => !gone.has(w.start)),
        kept,
        { rough },
      )
      const found = findRepeats(words)
      if (found.length === 0) break
      for (const r of found) {
        if (!pausedBetween(r, words, keep, pauses, inside)) continue
        const range = wholeParts(heardCut(r, words), kept, words)
        if (range.end <= range.start) continue
        kept = cutOut(kept, range)
        cut.push(r)
        removed.push(range)
        for (const w of words) if (w.start >= r.cut.start && w.start < r.cut.end) gone.add(heardTime(w).start)
      }
    }
  }
  return { keep: kept, cut, removed, gone }
}

/** The speech model's own words (plan.words) without those of the tries cut.
 *  Each goes when the word of `spoken` it is - the nearest said the same
 *  way, starting within a second, or ending within one for a word the
 *  speech model timed starting long before it is said (pulled back over a
 *  pause of a second or more before it) - went with a try (`gone`): taken
 *  out by their own, rougher times, the try kept could lose its first word
 *  ("Stop scrolling right now" made the headline "Scrolling right now"), a
 *  cut try keep its last, and a word just before the tries go with them.
 *  One with no such word - an "um", never captioned, or a piece `spoken`
 *  joins to the word before it ("2", ".8", "%") - goes by where its middle
 *  is, as before. With no `spoken` the tries were found on these words
 *  themselves: `gone` holds their own times. `spoken` as it was before the
 *  cut. */
export function wordsLeft(words: readonly WordChunk[], spoken: readonly WordChunk[] | undefined, { gone, removed }: Pick<Retakes, 'gone' | 'removed'>): WordChunk[] {
  const middleOut = (w: WordChunk) => removed.some((r) => (w.start + w.end) / 2 >= r.start && (w.start + w.end) / 2 < r.end)
  if (!spoken) return words.some((w) => gone.has(w.start)) ? words.filter((w) => !gone.has(w.start)) : words.filter((w) => !middleOut(w))
  return words.filter((w) => {
    const text = sameWay(w.text)
    let near: WordChunk | undefined
    if (text && !isFillerWord(w.text)) {
      for (const s of spoken) {
        // By its start, or by its end when the speech model timed it starting
        // long before it is said - pulled back over the pause before it.
        if (sameWay(s.text) !== text || (Math.abs(s.start - w.start) > SAME_WORD_SEC && Math.abs(s.end - w.end) > SAME_WORD_SEC)) continue
        if (!near || Math.abs(s.start - w.start) < Math.abs(near.start - w.start)) near = s
      }
    }
    return near ? !gone.has(near.start) : !middleOut(w)
  })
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
