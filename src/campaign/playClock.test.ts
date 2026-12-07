import { describe, expect, it } from 'vitest'

import type { Part } from './cuts'
import { momentAt, playLength, segmentsFrom, soundPieces } from './playClock'

const keep: Part[] = [
  { start: 0.5, end: 2 },
  { start: 3, end: 5, speed: 2 },
  { start: 6, end: 7 },
]

describe("the edit screen's Play clock", () => {
  it('lays the clips back to back from where Play starts', () => {
    const segs = segmentsFrom(keep, 1)
    expect(segs).toEqual([
      { start: 1, end: 2, speed: 1, at: 0 },
      { start: 3, end: 5, speed: 2, at: 1 },
      { start: 6, end: 7, speed: 1, at: 2 },
    ])
    expect(playLength(segs)).toBe(3)
  })

  it('never shows a moment that was cut', () => {
    const segs = segmentsFrom(keep, 1)
    expect(momentAt(segs, 0)).toEqual({ index: 0, raw: 1 })
    expect(momentAt(segs, 0.999)?.raw).toBeCloseTo(1.999)
    // The cut from 2 to 3 is never shown: the next instant is 3.
    expect(momentAt(segs, 1)).toEqual({ index: 1, raw: 3 })
    // Twice as fast in the second clip.
    expect(momentAt(segs, 1.5)).toEqual({ index: 1, raw: 4 })
    expect(momentAt(segs, 2.25)).toEqual({ index: 2, raw: 6.25 })
    expect(momentAt(segs, 3)).toBeNull()
  })

  it('starting inside a cut starts on the next clip', () => {
    expect(segmentsFrom(keep, 2.5)[0]).toEqual({ start: 3, end: 5, speed: 2, at: 0 })
    expect(segmentsFrom(keep, 9)).toEqual([])
  })

  it("cuts the sound into short pieces that meet exactly, faded only at a clip's ends", () => {
    const pieces = soundPieces(segmentsFrom([{ start: 0, end: 4 }, { start: 5, end: 6, speed: 2 }] as Part[], 0), 1.5)
    expect(pieces.map((p) => [p.start, p.end, p.at, p.fadeIn, p.fadeOut])).toEqual([
      [0, 4 / 3, 0, true, false],
      [4 / 3, 8 / 3, 4 / 3, false, false],
      [8 / 3, 4, 8 / 3, false, true],
      [5, 6, 4, true, true],
    ])
  })
})
