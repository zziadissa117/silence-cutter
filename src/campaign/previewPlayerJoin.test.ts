// @vitest-environment node
// The edit screen's own Play reads the videos joined on before and after him
// (his ask, 2026-12-15: the added video "plays in the preview") from their
// own files, opened as the finished video opens them (clipParts.openClip).

import { afterEach, describe, expect, it, vi } from 'vitest'

const { opened } = vi.hoisted(() => ({ opened: [] as { file: Blob; dispose: ReturnType<typeof vi.fn> }[] }))
vi.mock('./clipParts', () => ({
  openClip: vi.fn(async (file: Blob) => {
    if ((await file.text()) === 'broken') throw new Error("This browser can't read the clip's format.")
    const dispose = vi.fn()
    opened.push({ file, dispose })
    return { input: { dispose }, video: { track: 'picture' }, audio: { track: 'sound' }, width: 720, height: 1280, first: 0.2, duration: 3.2 }
  }),
}))
// Sinks that only say which track they read.
vi.mock('mediabunny', async (original) => ({
  ...(await original<typeof import('mediabunny')>()),
  VideoSampleSink: class {
    track: unknown
    constructor(track: unknown) {
      this.track = track
    }
  },
  AudioBufferSink: class {
    track: unknown
    constructor(track: unknown) {
      this.track = track
    }
  },
}))

import { PreviewPlayer } from './previewPlayer'

afterEach(() => {
  opened.length = 0
  vi.unstubAllGlobals()
})

/** A player for his recording, made directly: his own sinks are `his-video` and `his-sound`. */
function player() {
  vi.stubGlobal('VideoDecoder', class {})
  vi.stubGlobal('AudioDecoder', class {})
  const Made = PreviewPlayer as unknown as new (...args: unknown[]) => PreviewPlayer
  const out = { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, disconnect: vi.fn() }
  const ctx = { currentTime: 0, state: 'running', resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}) }
  return new Made({ dispose: vi.fn() }, 'his-video', 'his-sound', ctx, out)
}

describe("the Cutter's Play and the videos joined on", () => {
  it("opens a clip joined on, and reads its frames and sound from its own file - his from his", async () => {
    const p = player()
    expect(await p.join('before', new Blob(['hook']))).toBe(true)
    expect(p.joinedRange('before')).toEqual({ first: 0.2, end: 3.2 })
    expect(p.joinedRange('after')).toBeNull()
    const clip = { place: 'before' as const, origin: 0.2, muted: false }
    expect(p.videoFor({ start: 0.2, end: 3.2, speed: 1, at: 0, clip })).toEqual({ track: { track: 'picture' } })
    expect(p.audioFor('before')).toEqual({ track: { track: 'sound' } })
    expect(p.videoFor({ start: 0, end: 1, speed: 1, at: 0 })).toBe('his-video')
    expect(p.audioFor()).toBe('his-sound')
  })

  it('opens each file once, and lets go of it when another or none takes its place', async () => {
    const p = player()
    const hook = new Blob(['hook'])
    await p.join('before', hook)
    await p.join('before', hook)
    expect(opened).toHaveLength(1)
    await p.join('before', new Blob(['other']))
    await Promise.resolve()
    expect(opened).toHaveLength(2)
    expect(opened[0].dispose).toHaveBeenCalled()
    expect(await p.join('before', null)).toBe(false)
    await Promise.resolve()
    expect(opened[1].dispose).toHaveBeenCalled()
    expect(p.joinedRange('before')).toBeNull()
  })

  it("leaves out one this phone can't play, as the render does", async () => {
    const p = player()
    expect(await p.join('after', new Blob(['broken']))).toBe(false)
    expect(p.joinedRange('after')).toBeNull()
    expect(p.audioFor('after')).toBeNull()
  })

  it('lets go of them all when it closes', async () => {
    const p = player()
    await p.join('before', new Blob(['hook']))
    await p.join('after', new Blob(['showcase']))
    p.close()
    await Promise.resolve()
    expect(opened.every((o) => o.dispose.mock.calls.length === 1)).toBe(true)
    expect(p.joinedRange('before')).toBeNull()
  })
})
