import { describe, expect, it } from 'vitest'

import type { WordChunk } from '../media/fillerWords'
import type { Range } from '../media/silenceMath'
import { captionWords, withRestored, type CaptionWord } from './captions'
import { joinParts } from './cuts'
import { findRepeats } from './repeats'
import { allHeard, cutRetakes, heardIn, wordsLeft } from './retakes'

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
    const words = speak([{ say: 'so the best way to' }, { say: 'so the best way to do it is simple', pauseBefore: 0.6 }])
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

/** A word as heard, at its own time. */
const at = (said: string, start: number, length = 0.32): WordChunk => ({ text: ` ${said}`, start, end: +(start + length).toFixed(3) })
/** Seconds of [a, b] still in the video. */
const inVideo = (keep: Range[], a: number, b: number) => keep.reduce((n, r) => n + Math.max(0, Math.min(r.end, b) - Math.max(r.start, a)), 0)
const captionsOf = (words: WordChunk[], r: { keep: Range[]; gone: Set<number> }, rough = true) =>
  text(captionWords(words.filter((w) => !r.gone.has(w.start)), r.keep, { rough }))

describe('only the tries are cut - never a word before, between or after them', () => {
  it('a word before the first try stays whole, though the try\'s first word was heard early and captioned with it', () => {
    // The speech model heard the first try's "the" 0.04 s before its
    // stretch: its caption sits at the end of "okay listen", and the cut
    // started there - half of "listen" went (found by testing).
    const words = [at('okay', 0.49), at('listen', 0.96), at('the', 2.44), at('trick', 3.04), at('is', 3.41), at('to', 3.79), at('post', 4.1), at('the', 5.65), at('trick', 6.05), at('is', 6.5), at('to', 6.88), at('post', 7.26), at('every', 7.64), at('single', 8.02), at('day.', 8.4)]
    const keep = [{ start: 0.45, end: 1.38 }, { start: 2.48, end: 4.52 }, { start: 5.58, end: 8.84 }]
    expect(captionWords(words, keep, { rough: true })[2].start).toBeLessThan(1.38)
    const r = cutRetakes(words, keep, true)
    expect(r.keep).toEqual([keep[0], keep[2]])
    expect(captionsOf(words, r)).toBe('okay listen the trick is to post every single day.')
  })

  it('a word between two retakes, heard just before its stretch, stays whole', () => {
    // "then." heard 0.08 s before its stretch is captioned at the end of the
    // stretch before: the second retake's cut took its stretch back to the
    // start and "then." with it (found by testing).
    const words = [at('first', 0.49), at('you', 1.01), at('have', 1.39), at('to', 1.77), at('film', 2.15), at('you', 3.0), at('have', 3.38), at('to', 3.76), at('film', 4.14), at('every', 4.52), at('day.', 4.9), at('then.', 5.92), at('post', 6.54), at('it', 6.92), at('at', 7.3), at('night', 7.68), at('post', 8.5), at('it', 8.88), at('at', 9.26), at('post', 10.1), at('it', 10.48), at('at', 10.86), at('noon.', 11.24)]
    const keep = [{ start: 0.45, end: 2.55 }, { start: 2.9, end: 5.3 }, { start: 6.0, end: 8.1 }, { start: 8.4, end: 9.7 }, { start: 10.0, end: 11.66 }]
    expect(captionWords(words, keep, { rough: true })[11].start).toBeLessThan(5.3)
    const r = cutRetakes(words, keep, true)
    expect(r.cut).toHaveLength(3)
    expect(inVideo(r.keep, 5.92, 6.24)).toBeCloseTo(6.24 - 6.0, 5)
    expect(captionsOf(words, r)).toBe('first you have to film every day. then. post it at noon.')
  })

  it('the last word cut and the first kept heard at the same moment: that try is left in, nothing lost', () => {
    const words = [at('hey.', 0.5), at('so', 1.5), at('the', 1.9), at('best', 2.3), at('way', 2.7), at('so', 2.7), at('the', 3.1), at('best', 3.5), at('way', 3.9), at('to', 4.3), at('win.', 4.7)]
    const keep = keepOf(words)
    const r = cutRetakes(words, keep, true)
    expect(r.keep).toEqual(keep)
    expect(r.gone.size).toBe(0)
    expect(captionsOf(words, r)).toBe('hey. so the best way so the best way to win.')
  })

  it('the word before the first try and its first word heard at the same moment: that try is left in, the word whole', () => {
    const words = [at('okay', 0.5), at('listen', 0.9), at('so', 0.9), at('the', 1.3), at('best', 1.7), at('way', 2.1), at('so', 3.0), at('the', 3.4), at('best', 3.8), at('way', 4.2), at('to', 4.6), at('win.', 5.0)]
    const keep = keepOf(words)
    const r = cutRetakes(words, keep, true)
    expect(r.keep).toEqual(keep)
    expect(captionsOf(words, r)).toBe('okay listen so the best way so the best way to win.')
  })

  it('six tries, and ten: only the last stays', () => {
    const tries = (n: number) =>
      speak([
        { say: 'welcome back.' },
        ...Array.from({ length: n - 1 }, (_, k) => ({ say: `this one app changed ${['my', 'my whole', 'my whole life'][k % 3]}`, pauseBefore: 0.7 })),
        { say: 'this one app changed my whole business.', pauseBefore: 0.7 },
        { say: 'here is how.', pauseBefore: 0.7 },
      ])
    for (const n of [6, 10]) expect(said(tries(n))).toBe('welcome back. this one app changed my whole business. here is how.')
  })

  it('two retakes in one video: both cut, the words between them kept', () => {
    const words = speak([
      { say: 'first' },
      { say: 'you have to film', pauseBefore: 0.6 },
      { say: 'you have to film every day.', pauseBefore: 0.6 },
      { say: 'then.', pauseBefore: 0.8 },
      { say: 'post it at night', pauseBefore: 0.6 },
      { say: 'post it at', pauseBefore: 0.6 },
      { say: 'post it at noon.', pauseBefore: 0.6 },
    ])
    expect(said(words)).toBe('first you have to film every day. then. post it at noon.')
  })

  it('said again far apart, or with more than three words between: left alone, as findRepeats says', () => {
    const far = speak([{ say: 'the best way to grow is simple.' }, { say: 'post daily.', pauseBefore: 0.8 }, { say: 'the best way to grow is patience.', pauseBefore: 9 }])
    expect(said(far)).toBe(text(far))
    const between = speak([{ say: 'so the best way' }, { say: 'wait no hold on', pauseBefore: 0.6 }, { say: 'so the best way to do it.', pauseBefore: 0.6 }])
    expect(said(between)).toBe(text(between))
  })

  it('random talk full of repeats: it only ever takes away, and never a word outside a try it cut', () => {
    const vocab = ['so', 'the', 'best', 'way', 'to', 'post', 'is', 'daily', 'and', 'you', 'win', 'it', 'works']
    for (let seed = 1; seed <= 200; seed++) {
      let s = seed
      const random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
      const words: WordChunk[] = []
      let t = 0.4
      const next = (said: string) => {
        words.push(at(said, +t.toFixed(3), 0.25))
        t += 0.3 + (random() < 0.2 ? random() * 1.2 : 0)
      }
      for (let k = 0, n = 10 + Math.floor(random() * 70); k < n; k++) {
        if (words.length > 4 && random() < 0.15) {
          const from = Math.floor(random() * (words.length - 3))
          for (const w of words.slice(from, from + 3 + Math.floor(random() * 4))) next(w.text.trim())
        } else next(vocab[Math.floor(random() * vocab.length)])
      }
      const keep = keepOf(words)
      const r = cutRetakes(words, keep, random() < 0.5)
      for (const k of r.keep) expect(keep.some((o) => k.start >= o.start && k.end <= o.end)).toBe(true)
      for (const w of words) {
        if (r.gone.has(w.start)) expect(inVideo(r.keep, w.start, w.end), `seed ${seed}: "${w.text}" ${w.start}`).toBeLessThan(0.01)
        else expect(inVideo(r.keep, w.start, w.end), `seed ${seed}: "${w.text}" ${w.start}`).toBeCloseTo(inVideo(keep, w.start, w.end), 5)
      }
    }
  })
})

describe('the speech model\'s own words (plan.words) go with the words of `spoken` they are', () => {
  // A first try and the try kept, as the captions have them (`spoken`).
  const spoken = [at('stop', 0.6), at('scrolling', 0.98), at('right', 1.36), at('now', 1.74), at('stop', 2.6), at('scrolling', 2.98), at('right', 3.36), at('now.', 3.74)]
  const cut = { gone: new Set([0.6, 0.98, 1.36, 1.74]), removed: [{ start: 0.48, end: 2.48 }] }

  it('the try kept keeps its first word heard early, a cut try loses its last heard late', () => {
    // By their own times: the kept "stop" 0.4 s early - its middle in the
    // cut - and the cut "now" 0.66 s late - its middle after it.
    const words = [at('stop', 0.6), at('scrolling', 0.98), at('right', 1.36), at('now', 2.4), at('stop', 2.2), at('scrolling', 2.98), at('right', 3.36), at('now.', 3.74)]
    expect(text(wordsLeft(words, spoken, cut))).toBe('stop scrolling right now.')
  })

  it('a piece `spoken` joins ("2", ".8", "%") and an "um" go by where their middle is, as before', () => {
    const heard = [at('it', 0.5), at('is', 0.9), { text: ' 2.8%', start: 1.3, end: 1.6 }, at('um', 1.8), at('it', 2.6), at('is', 3.0), { text: ' 3%.', start: 3.4, end: 3.6 }]
    const words = [at('it', 0.5), at('is', 0.9), at('2', 1.3, 0.1), { text: '.8', start: 1.4, end: 1.5 }, { text: '%', start: 1.5, end: 1.6 }, at('um', 1.8), at('it', 2.6), at('is', 3.0), at('3', 3.4, 0.1), { text: '%.', start: 3.5, end: 3.6 }]
    expect(text(wordsLeft(words, heard, { gone: new Set([0.5, 0.9, 1.3]), removed: [{ start: 0.4, end: 2.5 }] }))).toBe('it is 3 %.')
  })

  it('no `spoken`: the tries were found on these words, gone by their own times', () => {
    const words = [at('so', 0.5), at('the', 0.9), at('best', 1.3), at('so', 2.0), at('the', 2.4), at('best', 2.8), at('way.', 3.2)]
    expect(text(wordsLeft(words, undefined, { gone: new Set([0.5, 0.9, 1.3]), removed: [] }))).toBe('so the best way.')
  })
})

describe('only after a pause (his answer, 2026-12-15: "Only cut after a pause")', () => {
  // His own lines, from the videos he posted: phrases said again on purpose,
  // kept in what he posted, and real retakes. Said straight through, both
  // tries stay; with a pause cut between them, the first goes - the pause
  // decides, never the words.
  const lines: [string, { say: string; again: string; before?: string }, string][] = [
    ['said on purpose', { say: 'you can be good at making study type videos,', again: 'you can be good at making reaction videos.' }, 'you can be good at making reaction videos.'],
    ['said on purpose', { before: 'she did two ads,', say: 'one with the jeans,', again: 'one with the sports betting.' }, 'she did two ads, one with the sports betting.'],
    ['said on purpose', { before: 'this is', say: 'not for you,', again: 'not for you.' }, 'this is not for you.'],
    ['said on purpose', { before: 'take a risk and lose', say: 'a little bit of time or', again: 'a little bit of money.' }, 'take a risk and lose a little bit of money.'],
    ['said on purpose', { before: "and no, that's not", say: "how much I made today, that's", again: 'how much I made while I was sleeping.' }, "and no, that's not how much I made while I was sleeping."],
    ['a retake', { before: "it's called moneypilot.com, and", say: 'automatically matches me with campaigns. It', again: 'automatically matches me with settlements.' }, "it's called moneypilot.com, and automatically matches me with settlements."],
    ['a retake', { say: 'a lot of people see,', again: 'a lot of people have ai agencies.' }, 'a lot of people have ai agencies.'],
    ['a retake', { say: 'If you want.', again: 'If you want about vertus, comment.' }, 'If you want about vertus, comment.'],
  ]
  const take = (l: { say: string; again: string; before?: string }, pause: number) =>
    speak([...(l.before ? [{ say: l.before }] : []), { say: l.say, pauseBefore: l.before ? 0.05 : 0 }, { say: l.again, pauseBefore: pause }])

  for (const [kind, line, cut] of lines) {
    it(`${kind}, straight through: both stay - "${line.say} ${line.again}"`, () => {
      const words = take(line, 0.05)
      const keep = keepOf(words)
      expect(findRepeats(captionWords(words, keep))).toHaveLength(1)
      const r = cutRetakes(words, keep, true)
      expect(r.keep).toEqual(keep)
      expect(r.gone.size).toBe(0)
    })
    it(`${kind}, a pause before saying it again: the first goes - "${line.say} ${line.again}"`, () => {
      expect(said(take(line, 0.7))).toBe(cut)
    })
  }

  it('three tries, a pause only after the first: the first goes, the last two said straight through stay', () => {
    const words = speak([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: 0.7 }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    expect(said(words)).toBe('so the best way so the best way to make money.')
  })

  it('three tries, a pause only before the last: both earlier ones go - the pause comes after each, before the try kept', () => {
    const words = speak([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: 0.05 }, { say: 'so the best way to make money.', pauseBefore: 0.7 }])
    expect(said(words)).toBe('so the best way to make money.')
  })

  it('a phrase the speech model loops on ("what is this guy, what is this guy, ...") over sound that never stops: nothing cut', () => {
    const words = speak([{ say: "I've been doing his cars" }, { say: Array.from({ length: 12 }, () => 'what is this guy,').join(' '), pauseBefore: 0.05 }])
    const keep = keepOf(words)
    expect(findRepeats(captionWords(words, keep)).length).toBeGreaterThan(1)
    const r = cutRetakes(words, keep, true)
    expect(r.keep).toEqual(keep)
    expect(r.cut).toEqual([])
  })

  it('a pause in the false start after the first try still counts - he stopped before saying it again', () => {
    const words = speak([{ say: 'this app makes' }, { say: 'wait no', pauseBefore: 0.7 }, { say: 'this app makes videos for me.', pauseBefore: 0.05 }])
    expect(said(words)).toBe('this app makes videos for me.')
  })

  it('a pause before the first try, or inside it, is not one between the tries: both stay', () => {
    const words = speak([{ say: 'okay.' }, { say: 'so the', pauseBefore: 0.7 }, { say: 'best way so the best way to win.', pauseBefore: 0.7 }])
    const keep = keepOf(words)
    expect(findRepeats(captionWords(words, keep))).toHaveLength(1)
    expect(cutRetakes(words, keep, true).keep).toEqual(keep)
  })
})

describe('a pause the sound found counts too, though the cut kept it (his answer, 2026-12-15: "Yes count it")', () => {
  // IMG_2935 on his iPhone (2026-12-15): "And you probably already tried to
  // fix it." twice, one kept part over both (36.84-42.77 s), both tries left in.
  const keep = [{ start: 36.84, end: 42.77 }, { start: 43.78, end: 45.44 }]
  const after = 'Wolf power alone is not'
  // The speech model's own times on that run: the second "And" timed 1.74 s
  // long, over the pause.
  const heard = [at('And', 36.76, 0.18), at('you', 36.94, 0.3), at('probably', 37.26, 0.32), at('already', 37.58, 0.22), at('tried', 37.8, 0.12), at('to', 37.98, 0.14), at('fix', 38.02, 0.48), at('it.', 38.5, 0.68), at('And', 39.26, 1.74), at('you', 41.06, 0.1), at('probably', 41.06, 0.54), at('already', 41.6, 0.24), at('tried', 41.84, 0.16), at('to', 42.02, 0.14), at('fix', 42.16, 0.44), at('it.', 42.6, 0.98), at('Wolf', 43.88, 0.16), at('power', 44.12, 0.2), at('alone', 44.32, 0.24), at('is', 44.56, 0.18), at('not', 44.7, 0.48)]
  // The letter model's times on that run (what the captions use).
  const timed = [at('And', 36.92, 0.08), at('you', 37.04, 0.08), at('probably', 37.2, 0.26), at('already', 37.6, 0.32), at('tried', 37.94, 1.52), at('to', 39.52, 0.08), at('fix', 40.16, 0.17), at('it.', 40.49, 0.22), at('And', 41.01, 0.06), at('you', 41.11, 0.08), at('probably', 41.27, 0.22), at('already', 41.55, 0.26), at('tried', 41.89, 0.22), at('to', 42.15, 0.06), at('fix', 42.29, 0.12), at('it.', 42.51, 0.14), at('Wolf', 43.88, 0.18), at('power', 44.08, 0.24), at('alone', 44.38, 0.26), at('is', 44.74, 0.06), at('not', 44.88, 0.14)]
  const pause = { start: 39.3, end: 40.9 }
  const balanced = (silences: Range[]) => ({ silences, shortest: 0.35 })

  it('IMG_2935, the speech model\'s times: the first try now goes', () => {
    expect(cutRetakes(heard, keep, true).cut).toEqual([])
    const r = cutRetakes(heard, keep, true, balanced([pause]))
    expect(r.cut).toHaveLength(1)
    expect(inVideo(r.keep, 36.76, 39.18)).toBe(0)
    expect(captionsOf(heard, r)).toBe(`And you probably already tried to fix it. ${after}`)
  })

  it('IMG_2935, the letter model\'s times: the first try goes when the pause the sound found reaches past the middle of its last word', () => {
    expect(cutRetakes(timed, keep, false).cut).toEqual([])
    const r = cutRetakes(timed, keep, false, balanced([pause]))
    expect(r.keep).toEqual([{ start: 41.01, end: 42.77 }, keep[1]])
    expect(captionsOf(timed, r, false)).toBe(`And you probably already tried to fix it. ${after}`)
    // A pause those times put inside the first try - before its "to fix it."
    // - goes too since his answer "Yes, cut those too".
    expect(cutRetakes(timed, keep, false, balanced([{ start: 39.3, end: 40.1 }])).keep).toEqual([{ start: 41.01, end: 42.77 }, keep[1]])
  })

  it('a pause shorter than his pacing cuts is no pause', () => {
    const short = [{ start: 39.3, end: 39.6 }]
    expect(cutRetakes(heard, keep, true, { silences: short, shortest: 0.35 }).cut).toEqual([])
    expect(cutRetakes(heard, keep, true, { silences: short, shortest: 0.2 }).cut).toHaveLength(1)
  })

  it('his lines said straight through stay, whatever pauses the sound found before and after them', () => {
    const lines = [
      ['you can be good at making study type videos,', 'you can be good at making reaction videos.'],
      ['one with the jeans,', 'one with the sports betting.'],
      ['not for you,', 'not for you.'],
      ['a little bit of time or', 'a little bit of money.'],
      ["how much I made today, that's", 'how much I made while I was sleeping.'],
    ]
    for (const [say, again] of lines) {
      const words = speak([{ say: 'okay.' }, { say, pauseBefore: 0.9 }, { say: again, pauseBefore: 0.05 }, { say: 'that is it.', pauseBefore: 0.9 }])
      const keep = keepOf(words)
      expect(findRepeats(captionWords(words, keep))).toHaveLength(1)
      const end = (k: number) => words[k].end
      const first = words.findIndex((w, k) => k > 0 && w.start - end(k - 1) > 0.5)
      const last = words.length - 3
      const sound = balanced([{ start: end(first - 1) + 0.05, end: words[first].start - 0.05 }, { start: end(last - 1) + 0.05, end: words[last].start - 0.05 }])
      expect(cutRetakes(words, keep, true, sound).keep, say).toEqual(keep)
    }
  })

  it('a pause after the next try\'s first word is not one between the tries', () => {
    const words = speak([{ say: 'so the best way to make' }, { say: 'so', pauseBefore: 0.05 }, { say: 'the best way to make money.', pauseBefore: 0.7 }])
    const keep = [{ start: words[0].start - 0.12, end: words[words.length - 1].end + 0.12 }]
    const so = words[6]
    expect(cutRetakes(words, keep, true, balanced([{ start: so.end + 0.03, end: words[7].start - 0.03 }])).cut).toEqual([])
  })

  it('IMG_2935: the speech model\'s second "And", 1.75 s before the letter model\'s, stays in plan.words with the try kept', () => {
    // Cut by the letter model's times, the first try's words gone: the speech
    // model's "And" (39.26-41.0 s, pulled back over the pause) is the
    // captions' "And" at 41.01 s by its end. By its start it matched none and
    // went by its middle (40.13 s, in the cut) - the headline's "Stop
    // scrolling right now" lost its "Stop" the same way.
    const gone = new Set(timed.slice(0, 8).map((w) => w.start))
    const left = wordsLeft(heard, timed, { gone, removed: [{ start: 36.92, end: 41.01 }] })
    expect(text(left)).toBe(`And you probably already tried to fix it. ${after}`)
    expect(left[0].start).toBe(39.26)
  })

  it('three tries in one kept part: each goes by the pause the sound found after it', () => {
    const tries = (first: number, second: number) => speak([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: first }, { say: 'so the best way to make money.', pauseBefore: second }])
    const run = (words: WordChunk[]) => {
      const keep = [{ start: words[0].start - 0.12, end: words[words.length - 1].end + 0.12 }]
      const silences = words.slice(1).flatMap((w, k) => (w.start - words[k].end > 0.5 ? [{ start: words[k].end + 0.03, end: w.start - 0.03 }] : []))
      const r = cutRetakes(words, keep, true, balanced(silences))
      return text(captionWords(words.filter((w) => !r.gone.has(w.start)), r.keep, { rough: true }))
    }
    expect(run(tries(0.7, 0.05))).toBe('so the best way so the best way to make money.')
    expect(run(tries(0.05, 0.7))).toBe('so the best way to make money.')
    expect(run(tries(0.05, 0.05))).toBe('so the best way to make so the best way so the best way to make money.')
  })
})

describe('a pause the sound found inside the earlier try counts too (his answer, 2026-12-15: "Yes, cut those too")', () => {
  // His IMG_2935 on his iPhone with 6a596ba: "...tried [a second] to fix it."
  // then "And you probably already tried to fix it." 0.30 s later, one kept
  // part over both - both tries stayed. The sound's own pauses on that run,
  // his pacing's shortest 0.35 s.
  const keep = [{ start: 36.84, end: 42.77 }]
  const sound = { silences: [{ start: 28.66, end: 36.92 }, { start: 38.46, end: 39.42 }, { start: 42.64, end: 43.86 }], shortest: 0.35 }
  const once = 'And you probably already tried to fix it.'
  // The letter model's times (the captions'): "tried" over the pause.
  const timed = [at('And', 36.92, 0.08), at('you', 37.04, 0.08), at('probably', 37.2, 0.26), at('already', 37.6, 0.32), at('tried', 37.94, 1.52), at('to', 39.52, 0.08), at('fix', 40.16, 0.17), at('it.', 40.49, 0.22), at('And', 41.01, 0.06), at('you', 41.11, 0.08), at('probably', 41.27, 0.22), at('already', 41.55, 0.26), at('tried', 41.89, 0.22), at('to', 42.15, 0.06), at('fix', 42.29, 0.12), at('it.', 42.51, 0.14)]
  // The speech model's own times: its first "And" 0.16 s early, its second
  // pulled back over the pause.
  const heard = [at('And', 36.76, 0.18), at('you', 36.94, 0.3), at('probably', 37.26, 0.32), at('already', 37.58, 0.22), at('tried', 37.8, 0.12), at('to', 37.98, 0.14), at('fix', 38.02, 0.48), at('it.', 38.5, 0.68), at('And', 39.26, 1.74), at('you', 41.06, 0.1), at('probably', 41.06, 0.54), at('already', 41.6, 0.24), at('tried', 41.84, 0.16), at('to', 42.02, 0.14), at('fix', 42.16, 0.44), at('it.', 42.6, 0.98)]
  const outside = { silences: [sound.silences[0], sound.silences[2]], shortest: 0.35 }

  it('IMG_2935, his iPhone run: the first try now goes - "And you probably already tried to fix it." once', () => {
    expect(cutRetakes(timed, keep, false, outside).cut).toEqual([])
    const r = cutRetakes(timed, keep, false, sound)
    expect(r.keep).toEqual([{ start: 41.01, end: 42.77 }])
    expect(captionsOf(timed, r, false)).toBe(once)
  })

  it('IMG_2935 by the speech model\'s times: the same', () => {
    expect(cutRetakes(heard, keep, true, outside).cut).toEqual([])
    expect(captionsOf(heard, cutRetakes(heard, keep, true, sound))).toBe(once)
  })

  it('his lines said straight through stay: a pause before them - a first word heard early reaches into it - after them, or inside shorter than his pacing cuts', () => {
    const lines = [
      ['you can be good at making study type videos,', 'you can be good at making reaction videos.'],
      ['one with the jeans,', 'one with the sports betting.'],
      ['not for you,', 'not for you.'],
      ['a little bit of time or', 'a little bit of money.'],
    ]
    for (const [say, again] of lines) {
      for (const early of [0, 0.38]) {
        const words = speak([{ say: 'okay.' }, { say, pauseBefore: 1.2 }, { say: again, pauseBefore: 0.05 }, { say: 'that is it.', pauseBefore: 0.9 }])
        const first = words.findIndex((w, k) => k > 0 && w.start - words[k - 1].end > 1)
        const last = words.length - 3
        const silences = [
          { start: words[first - 1].end + 0.05, end: words[first].start },
          // A breath inside the first try, shorter than his pacing cuts.
          { start: words[first + 1].end + 0.01, end: words[first + 1].end + 0.05 },
          { start: words[last - 1].end + 0.05, end: words[last].start - 0.05 },
        ]
        // The speech model can hear his first word early, back into the pause.
        const heardAs = words.map((w, k) => (k === first ? { ...w, start: +(w.start - early).toFixed(3) } : w))
        const keep = keepOf(words)
        expect(findRepeats(captionWords(heardAs, keep, { rough: true })), say).toHaveLength(1)
        expect(cutRetakes(heardAs, keep, true, { silences, shortest: 0.35 }).keep, `${say} ${early}`).toEqual(keep)
      }
    }
  })

  it('a pause inside the earlier try, wherever it is - after its first word, in the middle, before its last: the first try goes', () => {
    const words = speak([{ say: 'okay.' }, { say: 'so the best way to make', pauseBefore: 0.9 }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    const keep = [{ start: words[0].start - 0.12, end: words[0].end + 0.12 }, { start: words[1].start - 0.12, end: words[words.length - 1].end + 0.12 }]
    for (const k of [1, 3, 5]) {
      const silences = [{ start: words[k].end + 0.01, end: words[k].end + 0.4 }]
      const r = cutRetakes(words, keep, true, { silences, shortest: 0.35 })
      expect(text(captionWords(words.filter((w) => !r.gone.has(w.start)), r.keep, { rough: true })), `after word ${k}`).toBe('okay. so the best way to make money.')
    }
  })

  it('a pause inside the next try, after its first word, is not one of the earlier try: both stay', () => {
    const words = speak([{ say: 'so the best way to make' }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    const keep = [{ start: words[0].start - 0.12, end: words[words.length - 1].end + 0.12 }]
    for (const k of [6, 8]) expect(cutRetakes(words, keep, true, { silences: [{ start: words[k].end + 0.01, end: words[k].end + 0.4 }], shortest: 0.35 }).cut, `after word ${k}`).toEqual([])
  })

  it('three tries said straight on, a pause inside one of them: the tries before the try kept that held a pause go', () => {
    const tries = speak([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: 0.05 }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    const keep = [{ start: tries[0].start - 0.12, end: tries[tries.length - 1].end + 0.12 }]
    const run = (k: number) => {
      const r = cutRetakes(tries, keep, true, { silences: [{ start: tries[k].end + 0.01, end: tries[k].end + 0.4 }], shortest: 0.35 })
      return text(captionWords(tries.filter((w) => !r.gone.has(w.start)), r.keep, { rough: true }))
    }
    // Inside the first: it goes; the last two, said straight through, stay.
    expect(run(2)).toBe('so the best way so the best way to make money.')
    // Inside the middle one: it goes, and then the first - paired with the
    // last, the middle one's pause between them.
    expect(run(6)).toBe('so the best way to make money.')
    // Inside the last, past its first word: no try goes.
    expect(run(11)).toBe(text(tries))
  })
})

describe('a pause inside the earlier try, tried hard: never one before it, never one in pieces across a try cut, never a try cut before left in', () => {
  /** The sound's pauses: every gap between words of more than 0.3 s, a little in from each word. */
  const pausesOf = (words: WordChunk[]) => words.slice(1).flatMap((w, k) => (w.start - words[k].end > 0.3 ? [{ start: +(words[k].end + 0.02).toFixed(3), end: +(w.start - 0.02).toFixed(3) }] : []))
  const lines = [
    ['okay so listen.', 'you can be good at making study type videos,', 'you can be good at making reaction videos.'],
    ['she did two ads,', 'one with the jeans,', 'one with the sports betting.'],
    ['go away, this is', 'not for you,', 'not for you.'],
    ['take a risk and lose', 'a little bit of time or', 'a little bit of money.'],
  ]

  it('his lines said straight through, a pause before them: the speech model\'s own times pull the first word back over it - both stay', () => {
    // The speech model (no letter model: French, captions off, the letter
    // model stopping) times a word starting right after the word before,
    // over the pause between them - IMG_2935's second "And", 1.75 s early.
    // 1375233 counted the pause as one inside the try - the sound's pause
    // starting after that start (the word before's sound running on past its
    // time), or its second half after a breath - and cut the first half.
    for (const [before, say, again] of lines) {
      const words = speak([{ say: before }, { say, pauseBefore: 1.2 }, { say: again, pauseBefore: 0.05 }, { say: 'that is it.', pauseBefore: 0.9 }])
      const first = words.findIndex((w, k) => k > 0 && w.start - words[k - 1].end > 1)
      const heard = words.map((w, k) => (k === first ? { ...w, start: +(words[k - 1].end + 0.04).toFixed(3) } : w))
      const keep = keepOf(words)
      const gap = { start: words[first - 1].end, end: words[first].start }
      const runOn = [{ start: +(gap.start + 0.08).toFixed(3), end: gap.end }, ...pausesOf(words).filter((p) => p.start > gap.end)]
      const breath = [{ start: gap.start + 0.02, end: +(gap.start + 0.5).toFixed(3) }, { start: +(gap.start + 0.62).toFixed(3), end: gap.end }, ...pausesOf(words).filter((p) => p.start > gap.end)]
      expect(findRepeats(captionWords(heard, keep, { rough: true })), say).toHaveLength(1)
      for (const silences of [runOn, breath]) {
        for (const shortest of [0.2, 0.35, 0.5]) expect(cutRetakes(heard, keep, true, { silences, shortest }).keep, say).toEqual(keep)
      }
      // A pause inside the first try after its first word has ended: it goes.
      const second = [...breath, { start: words[first + 1].end + 0.01, end: words[first + 1].end + 0.6 }]
      expect(captionsOf(heard, cutRetakes(heard, keep, true, { silences: second, shortest: 0.35 }))).toBe(`${before} ${again} that is it.`)
    }
  })

  it('by the speech model\'s own times, a pause right after the first word counts once that word has ended - its time often runs into the pause', () => {
    const words = speak([{ say: 'okay.' }, { say: 'so the best way to make', pauseBefore: 0.9 }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    const keep = keepOf(words)
    const silences = [{ start: words[1].end + 0.01, end: words[1].end + 0.6 }]
    expect(captionsOf(words, cutRetakes(words, keep, true, { silences, shortest: 0.35 }))).toBe('okay. so the best way to make money.')
    // "so" timed ending 0.1 s into the pause: by the speech model, no pause
    // after it; by the letter model's exact start, the pause counts.
    const late = words.map((w, k) => (k === 1 ? { ...w, end: +(w.end + 0.1).toFixed(3) } : w))
    expect(cutRetakes(late, keep, true, { silences, shortest: 0.35 }).cut).toEqual([])
    expect(captionsOf(late, cutRetakes(late, keep, false, { silences, shortest: 0.35 }), false)).toBe('okay. so the best way to make money.')
  })

  it('his line said four times, two pauses inside tries: the try kept keeps every word', () => {
    // 1375233: "one with the sports betting." - on the second look a "try"
    // made of the first try's "with the jeans" and the try kept's "one" held
    // the pauses of the tries cut between them.
    const words = speak([
      { say: 'okay listen.' },
      { say: 'one with the jeans, one with the sports', pauseBefore: 0.9 },
      { say: 'betting.', pauseBefore: 0.7 },
      { say: 'one with', pauseBefore: 0.05 },
      { say: 'the jeans, one', pauseBefore: 0.7 },
      { say: 'one with', pauseBefore: 0.7 },
      { say: 'the jeans, one with the', pauseBefore: 0.7 },
      { say: 'one with the jeans, one with the sports betting.', pauseBefore: 0.05 },
      { say: 'that is it.', pauseBefore: 0.9 },
    ])
    const keep = keepOf(words)
    for (const rough of [false, true]) {
      const r = cutRetakes(words, keep, rough, { silences: pausesOf(words), shortest: 0.35 })
      expect(captionsOf(words, r, rough), `rough ${rough}`).toBe('okay listen. one with the jeans, one with the sports betting. that is it.')
      for (const w of words.slice(-12)) expect(inVideo(r.keep, w.start, w.end), `rough ${rough}: "${w.text}"`).toBeCloseTo(inVideo(keep, w.start, w.end), 5)
    }
  })

  it('a try cut before is still cut: four tries, one with a pause inside it between two cut for a pause after them', () => {
    // 1375233 cut the third try (the pause inside it) on the same look as the
    // second, and the first - cut before, paired with the third on the next
    // look - was then more than 8 s from the try kept: never paired, it
    // stayed. Now every try is first cut exactly as before, then those with
    // a pause inside.
    for (const [p1, p2] of [[1, 1], [1.4, 1.8], [2.2, 1]]) {
      const words = speak([
        { say: 'okay.' },
        { say: 'the best way to make money online is to start', pauseBefore: 0.9 },
        { say: 'the best way to', pauseBefore: 0.05 },
        { say: 'the best way', pauseBefore: p1 },
        { say: 'to make money online is to start a small', pauseBefore: p2 },
        { say: 'the best way to make money online is to start a small page.', pauseBefore: 0.05 },
        { say: 'that is it.', pauseBefore: 0.9 },
      ])
      const keep = keepOf(words)
      expect(captionsOf(words, cutRetakes(words, keep, false, { silences: pausesOf(words), shortest: 0.35 }), false), `${p1} ${p2}`).toBe(
        'okay. the best way to make money online is to start a small page. that is it.',
      )
    }
  })
})
