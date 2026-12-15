import { describe, expect, it, vi } from 'vitest'

import { followOverlay, newRun, overlayLine, rest, unlock, type FollowArgs, type OverlayMedia } from './overlayPlay'

/** A pretend <video>: its play() answered as `answer` says, every seek noted. */
class Media implements OverlayMedia {
  private time = 0
  seeks: number[] = []
  plays = 0
  pauses = 0
  playbackRate = 1
  muted = true
  paused = true
  ended = false
  seeking = false
  readyState = 4
  duration = 6
  answers: ('ok' | 'abort' | 'refuse' | 'pending')[] = []
  get currentTime() {
    return this.time
  }
  set currentTime(t: number) {
    this.time = t
    this.seeks.push(t)
  }
  /** Moves on by itself (playing), without counting as a seek. */
  advance(seconds: number) {
    this.time += seconds
  }
  play(): Promise<void> {
    this.plays++
    const answer = this.answers.shift() ?? 'ok'
    if (answer === 'refuse') return Promise.reject(new DOMException('not allowed', 'NotAllowedError'))
    this.paused = false
    if (answer === 'abort') {
      this.paused = true
      return Promise.reject(new DOMException('interrupted', 'AbortError'))
    }
    if (answer === 'pending') return new Promise(() => {})
    return Promise.resolve()
  }
  pause() {
    this.pauses++
    this.paused = true
  }
}

const args = (over: Partial<FollowArgs>): FollowArgs => ({ local: 0, seconds: 4, clockOn: true, now: 0, sound: false, picture: true, ...over })
/** Lets play()'s answer come back. */
const settle = () => new Promise((go) => setTimeout(go, 0))

describe('an overlay video in Play (overlayPlay)', () => {
  it("waits on the frame under the playhead until Play's first frame is up", () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ clockOn: false, local: 1.2 }))
    followOverlay(el, run, args({ clockOn: false, local: 1.2, now: 16 }))
    expect(el.seeks).toEqual([1.2])
    expect(el.plays).toBe(0)
    expect(el.paused).toBe(true)
  })

  it('sits on its first frame, still, until its moment', () => {
    const el = new Media()
    el.advance(3)
    el.paused = false
    followOverlay(el, newRun(), args({ local: -0.5 }))
    expect(el.paused).toBe(true)
    expect(el.seeks).toEqual([0])
    expect(el.plays).toBe(0)
  })

  it('starts at its moment, once, from where the clock is', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0.02 }))
    // Close enough to its frame: no seek before it starts.
    expect(el.seeks).toEqual([])
    expect(el.plays).toBe(1)
    await settle()
    followOverlay(el, run, args({ local: 0.04, now: 16 }))
    expect(el.plays).toBe(1)
    expect(run.started).toBe(true)
    expect(run.upAt).toBe(0)
  })

  it('is sent to the clock first when it starts far from it (Play pressed inside it)', () => {
    const el = new Media()
    followOverlay(el, newRun(), args({ local: 2.5 }))
    expect(el.seeks).toEqual([2.5])
    expect(el.plays).toBe(1)
  })

  it('keeps with the clock by playing a touch faster or slower, not by seeking', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    el.advance(0.3)
    followOverlay(el, run, args({ local: 0.15, now: 100 }))
    expect(run.movingAt).toBe(100)
    // 0.15 s ahead: a little slower.
    expect(el.playbackRate).toBeCloseTo(0.94)
    el.advance(0.05)
    followOverlay(el, run, args({ local: 0.34, now: 500 }))
    // Back with the clock: its own speed.
    expect(el.playbackRate).toBe(1)
    // 0.1 s behind: a little faster.
    followOverlay(el, run, args({ local: 0.45, now: 600 }))
    expect(el.playbackRate).toBeCloseTo(1.06)
    expect(el.seeks).toEqual([])
    expect(run.nudged).toBe(2)
  })

  it('far off: sent to the clock once - never over a seek still going, then not again for a while', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    el.advance(0.1)
    followOverlay(el, run, args({ local: 0.1, now: 100 }))
    // A second behind.
    followOverlay(el, run, args({ local: 1.1, now: 500 }))
    expect(el.seeks.length).toBe(1)
    expect(el.seeks[0]).toBeCloseTo(1.2)
    // The seek takes 400 ms: no other one meanwhile...
    el.seeking = true
    for (let now = 516; now < 900; now += 16) followOverlay(el, run, args({ local: 1.1 + (now - 500) / 1000, now }))
    el.seeking = false
    // ...and, still behind, none for a second and a half.
    el.advance(-0.5)
    followOverlay(el, run, args({ local: 1.5, now: 900 }))
    followOverlay(el, run, args({ local: 1.9, now: 1300 }))
    expect(el.seeks.length).toBe(1)
    // Then one more, landing as far ahead as the last seek took.
    followOverlay(el, run, args({ local: 2.1, now: 2000 }))
    expect(el.seeks.length).toBe(2)
    expect(el.seeks[1]).toBeCloseTo(2.1 + 0.4)
    expect(run.fixes).toBe(2)
  })

  it('never more than three seeks in one Play', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    el.advance(0.1)
    followOverlay(el, run, args({ local: 0.1, now: 100 }))
    for (let k = 0; k < 6; k++) {
      el.advance(-2)
      followOverlay(el, run, args({ local: 3, now: 2000 * (k + 1) }))
    }
    expect(run.fixes).toBe(3)
  })

  it('is left alone while it is still starting', async () => {
    const el = new Media()
    const run = newRun()
    el.answers = ['pending']
    followOverlay(el, run, args({ local: 0 }))
    // Asked to play, its picture not moving yet, the clock going on.
    followOverlay(el, run, args({ local: 0.8, now: 800 }))
    expect(el.seeks).toEqual([])
    expect(el.playbackRate).toBe(1)
    expect(el.plays).toBe(1)
  })

  it('is never started again once it has ended, nor sent back in its last moments', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0, seconds: 8 }))
    await settle()
    el.advance(5.98)
    // Its last moments: left to end, even far from the clock.
    followOverlay(el, run, args({ local: 7, seconds: 8, now: 6000 }))
    expect(el.seeks).toEqual([])
    el.ended = true
    el.paused = true
    followOverlay(el, run, args({ local: 7.1, seconds: 8, now: 6100 }))
    followOverlay(el, run, args({ local: 7.2, seconds: 8, now: 7200 }))
    expect(el.plays).toBe(1)
    expect(run.ended).toBe(true)
  })

  it('stopped by the phone after it started: asked again now and then, four times at most', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    for (let now = 100; now < 8000; now += 100) {
      el.paused = true
      followOverlay(el, run, args({ local: now / 1000, now }))
      await settle()
    }
    expect(el.plays).toBe(4)
    expect(run.done).toBe(true)
  })

  it("waits with Play's clock when it waits for a clip, and goes on with it at once", async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 1 }))
    await settle()
    el.advance(0.2)
    followOverlay(el, run, args({ local: 1.2, now: 200 }))
    // The clock waits: so does it, on the clock's frame.
    followOverlay(el, run, args({ local: 1.2, clockOn: false, now: 216 }))
    expect(el.paused).toBe(true)
    // The clock goes on 300 ms later: started again at once, not a second later.
    followOverlay(el, run, args({ local: 1.2, now: 516 }))
    expect(el.plays).toBe(2)
    expect(el.paused).toBe(false)
    await settle()
    // Many waits in one Play: never given up on.
    for (let k = 0; k < 6; k++) {
      followOverlay(el, run, args({ local: 1.3, clockOn: false, now: 600 + k * 100 }))
      followOverlay(el, run, args({ local: 1.3, now: 650 + k * 100 }))
      await settle()
    }
    expect(el.plays).toBe(8)
    expect(run.done).toBe(false)
  })

  it('a refused video is said once and not asked again until the next tap', async () => {
    const el = new Media()
    const run = newRun()
    const onRefused = vi.fn()
    el.answers = ['refuse']
    followOverlay(el, run, args({ local: 0, onRefused }))
    await settle()
    for (let now = 16; now < 2000; now += 16) followOverlay(el, run, args({ local: now / 1000, now, onRefused }))
    expect(el.plays).toBe(1)
    expect(onRefused).toHaveBeenCalledTimes(1)
    expect(onRefused).toHaveBeenCalledWith('NotAllowedError')
  })

  it("a video's sound refused: it plays muted (the finished video keeps its sound)", async () => {
    const el = new Media()
    const run = newRun()
    const onRefused = vi.fn()
    el.answers = ['refuse', 'ok']
    followOverlay(el, run, args({ local: 0, sound: true, onRefused }))
    expect(el.muted).toBe(false)
    await settle()
    followOverlay(el, run, args({ local: 0.02, sound: true, now: 16, onRefused }))
    expect(el.plays).toBe(2)
    expect(el.muted).toBe(true)
    expect(onRefused).not.toHaveBeenCalled()
  })

  it('a sound refused is said - never played muted, where it would be no sound at all', async () => {
    const el = new Media()
    const run = newRun()
    const onRefused = vi.fn()
    el.answers = ['refuse']
    followOverlay(el, run, args({ local: 0, sound: true, picture: false, onRefused }))
    await settle()
    followOverlay(el, run, args({ local: 0.02, sound: true, picture: false, now: 16, onRefused }))
    expect(el.plays).toBe(1)
    expect(onRefused).toHaveBeenCalledTimes(1)
  })

  it('a start broken off (a pause, a seek) is asked again on the next frame', async () => {
    const el = new Media()
    const run = newRun()
    el.answers = ['abort', 'ok']
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    followOverlay(el, run, args({ local: 0.02, now: 16 }))
    expect(el.plays).toBe(2)
    expect(el.paused).toBe(false)
  })

  it('gone: paused, left where it ended', async () => {
    const el = new Media()
    const run = newRun()
    followOverlay(el, run, args({ local: 0 }))
    await settle()
    el.advance(4)
    followOverlay(el, run, args({ local: 4.01, now: 4010 }))
    expect(el.paused).toBe(true)
    expect(el.seeks).toEqual([])
  })
})

describe('a tap on Play lets each overlay play later (unlock)', () => {
  it('plays and pauses it within the tap, muted, once per element', async () => {
    const el = new Media()
    el.muted = false
    const muteSeen: boolean[] = []
    const play = el.play.bind(el)
    el.play = () => {
      muteSeen.push(el.muted)
      return play()
    }
    const done = new WeakSet<object>()
    unlock(el, done)
    unlock(el, done)
    await settle()
    expect(el.plays).toBe(1)
    expect(muteSeen).toEqual([true])
    expect(el.paused).toBe(true)
    // Its own sound setting back.
    expect(el.muted).toBe(false)
  })

  it('never throws, whatever the element does', () => {
    const el = new Media()
    el.play = () => {
      throw new Error('no')
    }
    expect(() => unlock(el, new WeakSet())).not.toThrow()
  })

  it('rest leaves it still at its own speed', () => {
    const el = new Media()
    el.paused = false
    el.playbackRate = 1.06
    rest(el)
    expect(el.paused).toBe(true)
    expect(el.playbackRate).toBe(1)
  })
})

describe("the overlays' report line", () => {
  it('says how they went - numbers only, one line', () => {
    const a = { ...newRun(), upAt: 1000, movingAt: 1040, maxDrift: 0.07, nudged: 1 }
    const b = { ...newRun(), upAt: 3000, movingAt: 3120, fixes: 1, ended: true }
    const c = { ...newRun(), upAt: 5000, refused: true }
    const d = newRun()
    expect(overlayLine([a, b, c, d], 7000)).toBe('overlays · 3 came up · moving after 40/120ms · never 1 · off up to 70ms · seeks 1 · nudged 1 · refused 1 · ended 1')
    expect(overlayLine([d], 7000)).toBeNull()
  })
})
