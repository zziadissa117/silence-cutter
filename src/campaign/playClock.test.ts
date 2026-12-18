import { describe, expect, it } from 'vitest'

import type { Part } from './cuts'
import { CLOCK_DEAD_MS, ClockWatch, FrameClock, joinedSegments, momentAt, momentsPassed, playLength, redrawMoments, segmentsFrom, soundPieces } from './playClock'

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

describe('Play through the videos joined on at the ends (his ask, 2026-12-15)', () => {
  // A 3 s clip before (its first frame shown at 0.2 s of its file), a 4 s
  // clip after, muted.
  const joined = { before: { first: 0.2, end: 3.2, muted: false }, after: { first: 0, end: 4, muted: true } }

  it('plays the clip before from where the playhead is in it, then him, then the clip after', () => {
    const segs = joinedSegments(keep, { end: { place: 'before', local: 1 } }, joined)
    expect(segs.map((s) => [s.clip?.place ?? 'him', s.start, s.end, s.at])).toEqual([
      ['before', 1.2, 3.2, 0],
      ['him', 0.5, 2, 2],
      ['him', 3, 5, 3.5],
      ['him', 6, 7, 4.5],
      ['after', 0, 4, 5.5],
    ])
    expect(segs[0].clip).toEqual({ place: 'before', origin: 0.2, muted: false })
    expect(segs[4].clip).toEqual({ place: 'after', origin: 0, muted: true })
    expect(playLength(segs)).toBe(9.5)
    // Its moment on its own file's clock; his after it, nothing cut shown.
    expect(momentAt(segs, 1.5)).toEqual({ index: 0, raw: 2.7 })
    expect(momentAt(segs, 2)).toEqual({ index: 1, raw: 0.5 })
    expect(momentAt(segs, 9)).toEqual({ index: 4, raw: 3.5 })
  })

  it('from his video: him from there, then the clip after - the clip before is behind the playhead', () => {
    const segs = joinedSegments(keep, { raw: 6.5 }, joined)
    expect(segs.map((s) => [s.clip?.place ?? 'him', s.start, s.end, s.at])).toEqual([
      ['him', 6.5, 7, 0],
      ['after', 0, 4, 0.5],
    ])
  })

  it('in the clip after: the rest of it', () => {
    expect(joinedSegments(keep, { end: { place: 'after', local: 2.5 } }, joined).map((s) => [s.start, s.end, s.at])).toEqual([[2.5, 4, 0]])
    // At its very end: nothing left to play.
    expect(joinedSegments(keep, { end: { place: 'after', local: 4 } }, joined)).toEqual([])
  })

  it("leaves out a clip that isn't ready, as the render leaves out one it can't read", () => {
    expect(joinedSegments(keep, { end: { place: 'before', local: 1 } }, {})).toEqual(segmentsFrom(keep, 0.5))
    expect(joinedSegments(keep, { raw: 1 }, { before: joined.before })).toEqual(segmentsFrom(keep, 1))
  })

  it("reads each clip's sound from its own file", () => {
    const pieces = soundPieces(joinedSegments(keep, { end: { place: 'before', local: 1 } }, joined), 1.5)
    const round = (x: number) => Math.round(x * 1000) / 1000
    expect(pieces.filter((p) => p.clip === 'before').map((p) => [p.start, p.end, p.at].map(round))).toEqual([
      [1.2, 2.2, 0],
      [2.2, 3.2, 1],
    ])
    expect(pieces.filter((p) => !p.clip)).toHaveLength(4)
    expect(pieces.filter((p) => p.clip === 'after')).toHaveLength(3)
  })
})

/** The screen's refreshes (60 a second) from `fromMs`, and the sound's clock
 *  as the page reads it at each: the time since the start (plus `skew` a
 *  second), seen only in steps of `step` seconds - the phone's sound buffer. */
function refreshes(count: number, step: number, { fromMs = 1000, skew = 0, start = 0 } = {}) {
  return Array.from({ length: count }, (_, i) => {
    const frameMs = fromMs + (i * 1000) / 60
    // Read a moment into the refresh, a little later each time and back.
    const readAt = (frameMs - fromMs + ((i * 7) % 5)) / 1000
    const truth = start + readAt * (1 + skew)
    return { frameMs, truth, sound: Math.floor(truth / step) * step }
  })
}

/** How many of a 30 fps video's frames stay up exactly two refreshes. */
function heldTwo(clocks: readonly number[]): number {
  const shown = clocks.map((c) => Math.floor(c * 30 + 1e-9))
  const runs: number[] = []
  let run = 1
  for (let i = 1; i < shown.length; i++) {
    if (shown[i] === shown[i - 1]) run++
    else {
      runs.push(run)
      run = 1
    }
  }
  // The first and last are cut short by where the count starts and ends.
  const whole = runs.slice(1)
  return whole.filter((r) => r === 2).length / whole.length
}

describe("the picture's clock while Play runs (FrameClock)", () => {
  it('starts on the sound\'s clock as it is', () => {
    const clock = new FrameClock()
    expect(clock.at(500, 0.25)).toBe(0.25)
  })

  it('moves by the screen\'s own time, evenly, while the sound\'s clock moves in steps', () => {
    for (const step of [0.0053, 0.0107, 0.0213, 0.0427]) {
      const clock = new FrameClock()
      const frames = refreshes(600, step)
      const out = frames.map((f) => clock.at(f.frameMs, f.sound))
      for (let i = 2; i < out.length; i++) {
        // A refresh's worth, give or take the half millisecond it is drawn by.
        expect(Math.abs(out[i] - out[i - 1] - 1 / 60)).toBeLessThanOrEqual(0.0005 + 1e-9)
      }
      // Never further from the sound than its steps.
      for (let i = 60; i < out.length; i++) expect(Math.abs(out[i] - frames[i].truth)).toBeLessThan(step + 0.003)
    }
  })

  it('keeps each frame of a 30 fps video up exactly two refreshes, where the sound\'s clock alone did not', () => {
    const frames = refreshes(600, 0.0213)
    const clock = new FrameClock()
    const smooth = heldTwo(frames.map((f) => clock.at(f.frameMs, f.sound)))
    const raw = heldTwo(frames.map((f) => f.sound))
    expect(smooth).toBeGreaterThanOrEqual(0.97)
    expect(raw).toBeLessThan(0.8)
  })

  it('follows a sound clock that runs a little fast, without jumping', () => {
    const clock = new FrameClock()
    // A tenth of a percent fast, for ten seconds.
    const frames = refreshes(600, 0.0107, { skew: 0.001 })
    const out = frames.map((f) => clock.at(f.frameMs, f.sound))
    for (let i = 2; i < out.length; i++) expect(Math.abs(out[i] - out[i - 1] - 1 / 60)).toBeLessThanOrEqual(0.0005 + 1e-9)
    expect(Math.abs(out[out.length - 1] - frames[frames.length - 1].truth)).toBeLessThan(0.015)
  })

  it('takes the sound\'s clock as it is when it jumps, and after a reset (a hold)', () => {
    const clock = new FrameClock()
    for (const f of refreshes(30, 0.0107)) clock.at(f.frameMs, f.sound)
    // Played on 60 ms further than the screen says: no slow catching up.
    expect(clock.at(1500, 0.56)).toBe(0.56)
    clock.reset()
    expect(clock.at(1600, 0.3)).toBe(0.3)
    expect(clock.at(1600 + 1000 / 60, 0.3)).toBeCloseTo(0.3 + 1 / 60 - 0.0005, 6)
  })

  it('gives the sound\'s clock back when a time is missing', () => {
    const clock = new FrameClock()
    clock.at(1000, 0.1)
    expect(clock.at(Number.NaN, 0.2)).toBe(0.2)
    // The lock was let go: the next refresh starts again from the sound.
    expect(clock.at(1100, 0.21)).toBe(0.21)
  })
})

describe('where the edit screen is drawn again while Play runs (redrawMoments)', () => {
  const keep: Part[] = [
    { start: 0.5, end: 2 },
    { start: 3, end: 5, speed: 2 },
    { start: 6, end: 7 },
  ]

  it('is each thing put on coming up and going, and the headline going, on the finished video\'s clock', () => {
    const items = [
      { at: 1, seconds: 0.5 },
      { at: 3.5, seconds: 1 },
    ]
    // At 1 s of the recording: 0.5 s into the video; at 3.5 s: 1.5 + 0.5 / 2.
    expect(redrawMoments(keep, items, 1)).toEqual([0.5, 1, 1.75, 2.75])
    expect(redrawMoments(keep, items, null)).toEqual([0.5, 1, 1.75, 2.75])
    expect(redrawMoments(keep, [], 2)).toEqual([2])
    expect(redrawMoments(keep, [{ at: 1, seconds: Number.NaN }], Number.POSITIVE_INFINITY)).toEqual([0.5])
  })

  it('counts the moments reached: a thing is up from its first moment and gone at its last', () => {
    const moments = [0.5, 1, 1.75]
    expect(momentsPassed(moments, 0)).toBe(0)
    expect(momentsPassed(moments, 0.4999)).toBe(0)
    expect(momentsPassed(moments, 0.5)).toBe(1)
    expect(momentsPassed(moments, 0.99)).toBe(1)
    expect(momentsPassed(moments, 1)).toBe(2)
    expect(momentsPassed(moments, 9)).toBe(3)
    expect(momentsPassed([], 3)).toBe(0)
  })
})

describe("the phone's sound clock under Play, watched (his report, 2026-12-18)", () => {
  // Away from the app and back with the timeline open, iOS left the sound's
  // clock stopped: Play showed nothing moving until he went Back and into the
  // timeline again. Seen standing still, Play stops and the clock is made fresh.

  /** Looks once a refresh (60 Hz) for `ms`, the clock moving by `step` each. */
  function watch(w: ClockWatch, from: number, ms: number, step: number, held = false, start = 0): { stoppedAt: number | null; clock: number } {
    let clock = from
    for (let now = start; now <= start + ms; now += 16) {
      if (w.stopped(clock, held, now)) return { stoppedAt: now, clock }
      clock += step
    }
    return { stoppedAt: null, clock }
  }

  it('never stops a clock that moves - however slowly, in the steps the phones take', () => {
    expect(watch(new ClockWatch(), 10, 20_000, 0.016).stoppedAt).toBeNull()
    // A phone whose clock moves every other refresh (its sound buffer's steps).
    const w = new ClockWatch()
    let clock = 0
    for (let now = 0; now < 20_000; now += 16) {
      if (Math.round(now / 16) % 2 === 0) clock += 0.032
      expect(w.stopped(clock, false, now)).toBe(false)
    }
  })

  it(`stops one that stands still ${CLOCK_DEAD_MS / 1000} s, not before`, () => {
    const w = new ClockWatch()
    for (let now = 0; now < CLOCK_DEAD_MS; now += 16) expect(w.stopped(42.5, false, now)).toBe(false)
    expect(w.stopped(42.5, false, CLOCK_DEAD_MS)).toBe(true)
  })

  it('stops one that stood still from the tap - Play started on a stopped clock', () => {
    expect(watch(new ClockWatch(), 7, 5000, 0).stoppedAt).toBe(Math.ceil(CLOCK_DEAD_MS / 16) * 16)
  })

  it("never stops one the Cutter holds itself (waiting for a clip), and counts again from the hold's end", () => {
    const w = new ClockWatch()
    watch(w, 3, 1000, 0.016)
    // Held 10 s: its sound suspended on purpose, the clock still.
    expect(watch(w, 4, 10_000, 0, true, 1016).stoppedAt).toBeNull()
    // Let go (its last held look at 11.016 s): still at first - the phone takes a
    // moment to start again - and stopped only the full wait after the hold.
    const after = watch(w, 4, 5000, 0, false, 11_032)
    expect(after.stoppedAt).toBe(11_016 + CLOCK_DEAD_MS)
  })

  it('takes a page that was asleep (no refresh for a while) as asleep, not as a stopped clock', () => {
    const w = new ClockWatch()
    watch(w, 0, 1000, 0.016)
    // Nothing drawn for 30 s (the app away), the clock where it was: not stopped
    // on the first look back - the count starts again there.
    expect(w.stopped(1, false, 31_000)).toBe(false)
    expect(w.stopped(1, false, 31_000 + CLOCK_DEAD_MS - 16)).toBe(false)
  })

  it('a clock that starts moving again in time is never stopped', () => {
    const w = new ClockWatch()
    // Still 1.5 s (the phone slow to start its sound), then moving.
    expect(watch(w, 2, 1500, 0).stoppedAt).toBeNull()
    expect(watch(w, 2, 10_000, 0.016, false, 1516).stoppedAt).toBeNull()
  })
})
