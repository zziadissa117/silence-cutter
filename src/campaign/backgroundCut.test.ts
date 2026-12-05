import { describe, expect, it } from 'vitest'

import { backgroundGaps, surePauses, without } from './backgroundCut'

const settings = { thresholdDb: -35, minSilenceSec: 0.3, paddingSec: 0.05 }
const word = (text: string, start: number, end = start + 0.3) => ({ text, start, end })

describe('pauses under a sound that never stops (his report, 2026-12-05)', () => {
  it('cuts the gaps between his words in a long stretch with no pause found - a TikTok green screen part', () => {
    // 0-12 s: a video plays behind him, so nothing was quiet enough to cut.
    const keep = [{ start: 0, end: 12 }]
    const words = [word('look', 2), word('at', 2.4), word('this', 2.8), word('no', 7), word('way', 7.4)]
    const cuts = backgroundGaps(keep, words, settings)
    const expected = [
      [0, 1.85],
      [3.25, 6.85],
      [7.85, 12],
    ]
    expect(cuts).toHaveLength(3)
    cuts.forEach((c, i) => {
      expect(c.start).toBeCloseTo(expected[i][0], 6)
      expect(c.end).toBeCloseTo(expected[i][1], 6)
    })
  })

  it('never touches a normal take: stretches between pauses are short', () => {
    const keep = [
      { start: 0.5, end: 3 },
      { start: 3.6, end: 7.5 },
    ]
    expect(backgroundGaps(keep, [word('hi', 1), word('there', 4.5)], settings)).toEqual([])
  })

  it('keeps a short breath between words, and a long stretch with nothing heard as it is', () => {
    const keep = [{ start: 0, end: 8 }]
    const words = [word('one', 0), word('two', 0.6), word('three', 1.2), word('four', 1.8), word('five', 2.4), word('six', 3), word('seven', 3.6), word('eight', 4.2), word('nine', 4.8), word('ten', 5.4), word('eleven', 6), word('twelve', 6.6), word('end', 7.2, 8)]
    expect(backgroundGaps(keep, words, settings)).toEqual([])
    expect(backgroundGaps(keep, [], settings)).toEqual([])
  })
})

describe('a long pause found by the sound is always cut (his report, 2026-12-05)', () => {
  it('cuts the middle of a 2.7 s silence, a little kept beside each word', () => {
    expect(surePauses([{ start: 15.42, end: 18.18 }], 41.2)).toEqual([{ start: 15.67, end: 17.93 }])
  })

  it('leaves short pauses to the usual cut, and runs to the very start and end', () => {
    expect(surePauses([{ start: 3, end: 3.5 }], 10)).toEqual([])
    expect(surePauses([{ start: 0, end: 2 }, { start: 8, end: 10 }], 10)).toEqual([
      { start: 0, end: 1.75 },
      { start: 8.25, end: 10 },
    ])
  })

  it('never cuts a quiet word he really said inside one', () => {
    expect(without({ start: 1, end: 5 }, [{ start: 2, end: 2.5 }])).toEqual([
      { start: 1, end: 2 },
      { start: 2.5, end: 5 },
    ])
    expect(without({ start: 1, end: 2 }, [{ start: 0.5, end: 3 }])).toEqual([])
  })
})
