// @vitest-environment node
// The Cutter's own Play on a sound clock the phone left stopped (his report,
// 2026-12-18: away from the app and back, Play showed nothing moving until he
// went Back and into the timeline again): it stops and says CLOCK_STOPPED -
// the edit screen then makes the clock fresh - never a Play that stands still
// for good. A clock that moves, or one the Cutter holds itself, plays on.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CLOCK_DEAD_MS, CLOCK_STOPPED, type PlaySegment } from './playClock'
import { PlayRunForTests, type PlayHandlers, type PreviewPlayer } from './previewPlayer'

let now = 0
let frames: FrameRequestCallback[] = []

beforeEach(() => {
  now = 0
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** A player whose sound clock is `clock.t`, its frames never decoded (the
 *  first frame not there yet: Play waits on it). */
function playerOn(clock: { t: number }) {
  const ctx = {
    get currentTime() {
      return clock.t
    },
    state: 'running',
    baseLatency: 0,
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
  }
  /** Frames asked for and never there. */
  const never = () => ({ next: () => new Promise<never>(() => {}), return: async () => ({ done: true as const, value: undefined }) })
  return {
    ctx,
    audio: null,
    size: '2160x3840',
    fade: vi.fn(),
    videoFor: () => ({ samples: () => never() }),
    audioFor: () => null,
  } as unknown as PreviewPlayer
}

const SEGS: PlaySegment[] = [{ start: 0, end: 5, speed: 1, at: 0 }]
const canvas = { width: 360, height: 640, getContext: () => null } as unknown as HTMLCanvasElement

/** Plays for `ms`, a refresh each 16 ms, the sound clock moved `step` s each. */
function play(clock: { t: number }, ms: number, step: number) {
  const on: PlayHandlers = { onStarted: vi.fn(), onTime: vi.fn(), onEnd: vi.fn(), onFail: vi.fn() }
  const Run = PlayRunForTests as unknown as new (...args: unknown[]) => { stop(): number | null }
  const run = new Run(playerOn(clock), SEGS, canvas, false, on)
  for (now = 16; now <= ms; now += 16) {
    clock.t += step
    const next = frames.shift()
    if (!next) break
    next(now)
  }
  return { on, run }
}

describe("the Cutter's Play on a stopped sound clock (his report, 2026-12-18)", () => {
  it(`stops and says why once the clock has stood still ${CLOCK_DEAD_MS / 1000} s`, () => {
    const { on } = play({ t: 12.5 }, 6000, 0)
    expect(on.onFail).toHaveBeenCalledTimes(1)
    expect(on.onFail).toHaveBeenCalledWith(CLOCK_STOPPED)
    // Not a moment before.
    expect(now).toBeGreaterThanOrEqual(CLOCK_DEAD_MS)
    expect(now).toBeLessThan(CLOCK_DEAD_MS + 50)
    expect(frames).toHaveLength(0)
  })

  it('never stops while the clock moves, waiting for its first frame however long', () => {
    const { on, run } = play({ t: 0 }, 10_000, 0.016)
    expect(on.onFail).not.toHaveBeenCalled()
    run.stop()
  })
})
