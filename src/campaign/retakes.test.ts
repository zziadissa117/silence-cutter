import { describe, expect, it } from 'vitest'

import type { WordChunk } from '../media/fillerWords'
import type { Range } from '../media/silenceMath'
import { captionWords, withRestored, type CaptionWord } from './captions'
import { joinParts } from './cuts'
import { findRepeats } from './repeats'
import { allHeard, cutRetakes, heardIn } from './retakes'

/** Words as the speech model writes them, a pause before each part. */
function speak(parts: { say: string; pauseBefore?: number }[], from = 0.5): WordChunk[] {
  const out: WordChunk[] = []
  let t = from
  for (const p of parts) {
    t += p.pauseBefore ?? 0
    for (const word of p.say.split(' ')) {
      out.push({ text: ` ${word}`, start: +t.toFixed(3), end: +(t + 0.32).toFixed(3) })
      t += 0.38
    }
  }
  return out
}

/** The silence cut: a part per stretch of talk, padded. */
function keepOf(words: WordChunk[]): Range[] {
  const keep: Range[] = []
  for (const w of words) {
    const last = keep[keep.length - 1]
    if (last && w.start - (last.end - 0.12) < 0.45) last.end = w.end + 0.12
    else keep.push({ start: w.start - 0.12, end: w.end + 0.12 })
  }
  return keep
}

const text = (words: { text: string }[]) => words.map((w) => w.text.trim()).join(' ')

/** What the finished video says, as its captions are made. */
function said(words: WordChunk[]): string {
  const { keep, gone } = cutRetakes(words, keepOf(words), false)
  return text(captionWords(words.filter((w) => !gone.has(w.start)), keep))
}

/** The plan as planCampaignCut leaves it: the tries cut, their words out of
 *  `spoken` and kept in `retaken`. */
function planOf(words: WordChunk[]) {
  const { keep, gone } = cutRetakes(words, keepOf(words), false)
  return { keep, words, spoken: words.filter((w) => !gone.has(w.start)), retaken: words.filter((w) => gone.has(w.start)) }
}

/** The timeline's red + between clip `i - 1` and clip `i` (CutsEditor
 *  bringBack): what was cut between them put back. */
function redPlus(keep: Range[], i: number): Range[] {
  const next = keep.map((r) => ({ ...r }))
  next[i - 1].end = keep[i].start
  return joinParts(next)
}

const threeTries = () =>
  speak([
    { say: 'okay so the thing nobody tells you.' },
    { say: 'so the best way to make', pauseBefore: 0.9 },
    { say: 'so the best way', pauseBefore: 0.8 },
    { say: 'so the best way to make money is to start small.', pauseBefore: 1.0 },
  ])

describe('every earlier try of a phrase said again is cut (his ask, 2026-12-15)', () => {
  it('three tries: the first two go, the last stays', () => {
    expect(said(threeTries())).toBe('okay so the thing nobody tells you. so the best way to make money is to start small.')
  })

  it('the tries go whole, as a pause is cut: no sliver of breath before the last try', () => {
    const words = speak([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'so the best way to make', pauseBefore: 0.9 },
      { say: 'so the best way to make money is to start small.', pauseBefore: 1.0 },
    ])
    const keep = keepOf(words)
    expect(cutRetakes(words, keep, false).keep).toEqual([keep[0], keep[2]])
  })

  it('four tries', () => {
    const words = speak([
      { say: 'here is the trick' },
      { say: 'here is the', pauseBefore: 0.7 },
      { say: 'here is the trick nobody', pauseBefore: 0.7 },
      { say: 'here is the trick nobody uses.', pauseBefore: 0.9 },
    ])
    expect(said(words)).toBe('here is the trick nobody uses.')
  })

  it('a first try that ran on further than the second goes once the second is out', () => {
    const words = speak([
      { say: 'the best way to grow on tiktok is' },
      { say: 'the best way to', pauseBefore: 0.8 },
      { say: 'the best way to grow on tiktok is to post every day.', pauseBefore: 0.9 },
    ])
    expect(said(words)).toBe('the best way to grow on tiktok is to post every day.')
  })

  it('a try run straight on from the sentence before: only the try goes, none of its words come back in the captions', () => {
    const words = speak([
      { say: 'okay listen' },
      { say: 'so the best way to make', pauseBefore: 0.05 },
      { say: 'so the best way to make money is this.', pauseBefore: 0.8 },
    ])
    expect(said(words)).toBe('okay listen so the best way to make money is this.')
  })

  it('a false start between the tries goes with them', () => {
    const words = speak([{ say: 'this app makes um wait no' }, { say: 'this app makes videos for me.', pauseBefore: 0.8 }])
    expect(said(words)).toBe('this app makes videos for me.')
  })

  it('nothing said twice: the cut is untouched', () => {
    const words = speak([{ say: 'one two three four five.' }, { say: 'six seven eight nine.', pauseBefore: 0.8 }])
    const keep = keepOf(words)
    const r = cutRetakes(words, keep, false)
    expect(r.keep).toEqual(keep)
    expect(r.cut).toEqual([])
    expect(r.gone.size).toBe(0)
  })

  it('found exactly as the caption check finds them: findRepeats is unchanged', () => {
    const words = speak([{ say: 'so the best way to so the best way to do it is simple' }])
    const keep = keepOf(words)
    expect(cutRetakes(words, keep, false).cut).toEqual(findRepeats(captionWords(words, keep)))
  })

  it('the three tries are the chain findRepeats gives - 1->2, then 2->3', () => {
    const words = threeTries()
    const keep = keepOf(words)
    const first = findRepeats(captionWords(words, keep))
    expect(first).toHaveLength(2)
    expect(first[0].second).toBe(first[1].first)
    expect(cutRetakes(words, keep, false).cut).toEqual(first)
  })
})

describe('a cut try he brings back with the red + gets its captions back', () => {
  const said3 = 'okay so the thing nobody tells you. so the best way to make so the best way so the best way to make money is to start small.'

  it('the cut tries keep their words aside, in the order they were said', () => {
    const words = threeTries()
    const plan = planOf(words)
    expect(text(plan.retaken)).toBe('so the best way to make so the best way')
    expect(allHeard(plan)).toEqual(words)
  })

  it('captions he fixed: the brought-back tries come back with them (CampaignApp.followCuts)', () => {
    const plan = planOf(threeTries())
    // The captions as he checked them, one of them fixed.
    const checked: CaptionWord[] = captionWords(plan.spoken, plan.keep).map((w) => (w.text === 'nobody' ? { ...w, text: 'NOBODY' } : w))
    const back = redPlus(plan.keep, 1)
    const captions = withRestored(checked, allHeard(plan), plan.keep, back)
    expect(text(captionWords(captions, back))).toBe(said3.replace('nobody', 'NOBODY'))
  })

  it('captions never fixed: the brought-back tries are captioned from what was heard (CampaignApp.captionWordsFor)', () => {
    const plan = planOf(threeTries())
    const back = redPlus(plan.keep, 1)
    expect(text(captionWords(heardIn(plan, plan.keep, back), back))).toBe(said3)
  })

  it('nothing brought back: the captions are made from exactly the plan\'s own words', () => {
    const plan = planOf(threeTries())
    expect(heardIn(plan, plan.keep, plan.keep)).toBe(plan.spoken)
    // Another part cut by hand - still no word of a cut try.
    const less = plan.keep.slice(0, -1)
    expect(heardIn(plan, plan.keep, less)).toBe(plan.spoken)
    expect(withRestored(captionWords(plan.spoken, plan.keep), allHeard(plan), plan.keep, less)).toEqual(captionWords(plan.spoken, plan.keep))
  })

  it('a try run straight on from the sentence before, brought back, has all its words - and none before', () => {
    const words = speak([
      { say: 'okay listen' },
      { say: 'so the best way to make', pauseBefore: 0.05 },
      { say: 'so the best way to make money is this.', pauseBefore: 0.8 },
    ])
    const plan = planOf(words)
    expect(text(captionWords(heardIn(plan, plan.keep, plan.keep), plan.keep))).toBe('okay listen so the best way to make money is this.')
    const back = redPlus(plan.keep, 1)
    expect(text(captionWords(heardIn(plan, plan.keep, back), back))).toBe('okay listen so the best way to make so the best way to make money is this.')
  })

  it('a plan from before this change (no `retaken`): exactly as before', () => {
    const words = threeTries()
    const old = { keep: keepOf(words), words, spoken: words }
    expect(allHeard(old)).toBe(words)
    expect(heardIn(old, old.keep, redPlus(old.keep, 1))).toBe(words)
  })
})
