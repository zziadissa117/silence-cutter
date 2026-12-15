// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { playLine, Stretcher, type PlayNumbers } from './previewPlayer'
import type { StretchReply, StretchRequest } from './stretch.worker'
import { stretch } from './timeStretch'

/** A second of a voice-like sound, two channels. */
function voice(rate = 8000): Float32Array[] {
  return [0, 1].map((c) => Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * (180 + c * 20) * i) / rate) * Math.sin((Math.PI * i) / rate)))
}

/** A pretend worker: answers with what `reply` makes of each request, now or
 *  never (`silent`), or fails. */
class FakeWorker {
  onmessage: ((event: MessageEvent<StretchReply>) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  sent: StretchRequest[] = []
  static mode: 'answer' | 'silent' | 'fail' = 'answer'
  postMessage(request: StretchRequest) {
    this.sent.push(request)
    if (FakeWorker.mode === 'fail') {
      queueMicrotask(() => this.onerror?.())
      return
    }
    if (FakeWorker.mode === 'silent') return
    const planes = stretch(request.planes, request.rate, request.speed)
    queueMicrotask(() => this.onmessage?.({ data: { id: request.id, planes } } as MessageEvent<StretchReply>))
  }
  terminate() {
    this.terminated = true
  }
}

afterEach(() => {
  FakeWorker.mode = 'answer'
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("his voice at a clip's speed, off the page (Stretcher)", () => {
  it('gives exactly what the finished video has (timeStretch.stretch), from the worker', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    let made: FakeWorker | null = null
    const stretcher = new Stretcher(() => (made = new FakeWorker()) as unknown as Worker)
    const planes = voice()
    const out = await stretcher.stretch(planes, 8000, 1.5)
    expect(made!.sent).toHaveLength(1)
    expect(out).toEqual(stretch(voice(), 8000, 1.5))
    stretcher.close()
    expect(made!.terminated).toBe(true)
  })

  it('works it out on the page when there is no worker', async () => {
    const make = vi.fn(() => new FakeWorker() as unknown as Worker)
    const stretcher = new Stretcher(make)
    expect(await stretcher.stretch(voice(), 8000, 0.75)).toEqual(stretch(voice(), 8000, 0.75))
    expect(make).not.toHaveBeenCalled()
  })

  it('works it out on the page when the worker fails, and from then on', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    FakeWorker.mode = 'fail'
    const make = vi.fn(() => new FakeWorker() as unknown as Worker)
    const stretcher = new Stretcher(make)
    expect(await stretcher.stretch(voice(), 8000, 2)).toEqual(stretch(voice(), 8000, 2))
    expect(await stretcher.stretch(voice(), 8000, 2)).toEqual(stretch(voice(), 8000, 2))
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('never waits long on a worker that stopped answering', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', FakeWorker)
    FakeWorker.mode = 'silent'
    let made: FakeWorker | null = null
    const stretcher = new Stretcher(() => (made = new FakeWorker()) as unknown as Worker)
    const out = stretcher.stretch(voice(), 8000, 1.25)
    await vi.advanceTimersByTimeAsync(2500)
    expect(await out).toEqual(stretch(voice(), 8000, 1.25))
    expect(made!.terminated).toBe(true)
  })

  it('does nothing more for a screen that closed meanwhile', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    FakeWorker.mode = 'silent'
    const stretcher = new Stretcher(() => new FakeWorker() as unknown as Worker)
    const planes = voice()
    const out = stretcher.stretch(planes, 8000, 1.5)
    stretcher.close()
    expect(await out).toBe(planes)
  })
})

describe('the worker itself (stretch.worker.ts)', () => {
  it('answers each request with the stretched sound, handed back', async () => {
    const posted: { message: StretchReply; options?: { transfer?: Transferable[] } }[] = []
    const scope: { onmessage: ((event: MessageEvent<StretchRequest>) => void) | null; postMessage: (message: StretchReply, options?: { transfer?: Transferable[] }) => void } = {
      onmessage: null,
      postMessage: (message, options) => posted.push({ message, options }),
    }
    vi.stubGlobal('self', scope)
    await import('./stretch.worker')
    scope.onmessage!({ data: { id: 7, planes: voice(), rate: 8000, speed: 1.5 } } as MessageEvent<StretchRequest>)
    expect(posted).toHaveLength(1)
    const { message, options } = posted[0]
    expect(message.id).toBe(7)
    expect('planes' in message && message.planes).toEqual(stretch(voice(), 8000, 1.5))
    expect(options?.transfer).toHaveLength(2)
  })
})

describe("a Play's report line", () => {
  const numbers: PlayNumbers = {
    firstMs: 412.4,
    holds: 1,
    heldMs: 120.2,
    drawn: 300,
    longestGapMs: 140.6,
    soundLate: 0,
    movingMs: 9900.3,
    movingDrawn: 296,
    skipped: 4,
    over50: 2,
    over100: 1,
    longestMovingMs: 117,
    drawMs: [3.2, 4.1, 2.9, 9.6],
    clockSteps: { 21: 400, 0: 120, 43: 12 },
    outputLatencyMs: 0,
    baseLatencyMs: 10.7,
    clips: 4,
    clipsNot1x: 1,
    retries: 0,
    source: '2160x3840',
    canvas: '654x1164',
  }

  it('reads as the older reports did, then says where it stuttered - one line, numbers only', () => {
    const line = playLine(numbers, 2)
    expect(line.startsWith('drawn 2 · first frame 412ms · held 1x 120ms · 300 frames, longest gap 141ms · sound late 0 · ')).toBe(true)
    expect(line).toContain('moving 9900ms: 296 of 300 frames, over 50ms 2, over 100ms 1, longest 117ms')
    expect(line).toContain('draw 3.2/9.6ms')
    expect(line).toContain('clock steps 21ms:400 0ms:120 43ms:12')
    expect(line).toContain('latency 0+11ms')
    expect(line).toContain('4 clips, 1 not 1x')
    expect(line).toContain('2160x3840 on 654x1164')
    expect(line).not.toContain('\n')
    expect(line.length).toBeLessThan(2000)
  })
})
