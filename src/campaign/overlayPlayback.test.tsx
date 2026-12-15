// A video he put on over his video, in the edit screen's Play (his report,
// 2026-12-15: "Overlay video sometimes doesn't play when I press Play"): it is
// on the page all along, hidden until its moment; the tap on Play lets it play
// later; one the phone can't play is said once.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor } from './CutsEditor'
import type { ManualPicture } from './manualPictures'

const { report } = vi.hoisted(() => ({ report: vi.fn() }))
vi.mock('../report', () => ({ report }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []
/** Each play() on a media element: which, and whether it was muted then. */
let plays: { el: HTMLMediaElement; muted: boolean }[] = []

/** jsdom has no canvas, lays nothing out and plays nothing: a canvas that
 *  measures every letter 10 px wide, a frame 200 x 400, media that say yes. */
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
  report.mockClear()
  plays = []
  URL.createObjectURL = vi.fn(() => 'blob:thing')
  URL.revokeObjectURL = vi.fn()
  const ctx = new Proxy(
    { measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>,
    { get: (target, key) => (key in target ? target[key as string] : () => {}), set: () => true },
  )
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof getContext
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 200 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    plays.push({ el: this, muted: this.muted })
    return Promise.resolve()
  })
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  restore.push(() => {
    HTMLCanvasElement.prototype.getContext = getContext
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
    if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
    play.mockRestore()
    pause.mockRestore()
    load.mockRestore()
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

/** A video from the bank over him from `at` for 3 s. */
const video = (id: string, at: number): ManualPicture => ({ id, source: { kind: 'video', videoId: 'v1' }, at, seconds: 3, position: 'middle', widthPct: 70 })

async function open(overlays: ManualPicture[]) {
  await act(async () =>
    root.render(
      <CutsEditor
        name="take.mov"
        file={new Blob(['mp4'], { type: 'video/mp4' })}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        overlays={overlays}
        videoBank={[{ id: 'v1', name: 'Screen recording', seconds: 7, loadStill: async () => null }]}
        loadVideo={async () => new Blob(['mp4'], { type: 'video/mp4' })}
        onDone={() => {}}
        onCancel={() => {}}
      />,
    ),
  )
  await act(async () => {})
}

const overlayVideos = () => [...host.querySelectorAll<HTMLVideoElement>('video.cuts-video-preview')]
const playButton = () => host.querySelector('button.tl-play') as HTMLButtonElement

describe('a video he put on, in Play', () => {
  it('is on the page all along - hidden, untouchable, until its moment', async () => {
    await open([video('now', 0), video('later', 5)])
    const [now, later] = overlayVideos()
    expect(overlayVideos()).toHaveLength(2)
    expect(now.style.visibility).toBe('')
    expect(later.style.visibility).toBe('hidden')
    expect(later.style.pointerEvents).toBe('none')
  })

  it('is let play later by the tap on Play: played and paused within it, muted, once', async () => {
    await open([video('later', 5)])
    const [later] = overlayVideos()
    await act(async () => playButton().click())
    const unlocking = plays.filter((p) => p.el === later)
    expect(unlocking).toEqual([{ el: later, muted: true }])
    // Pause, and Play again: not again.
    await act(async () => playButton().click())
    await act(async () => playButton().click())
    expect(plays.filter((p) => p.el === later)).toHaveLength(1)
  })

  it('one the phone cannot play is said once a page', async () => {
    await open([video('a', 0), video('b', 0)])
    const [a, b] = overlayVideos()
    await act(async () => {
      a.dispatchEvent(new Event('error'))
      b.dispatchEvent(new Event('error'))
    })
    const said = report.mock.calls.filter(([r]) => r.phase === 'overlay play')
    expect(said).toHaveLength(1)
    expect(said[0][0]).toMatchObject({ kind: 'fallback', phase: 'overlay play' })
    expect(said[0][0].message).toMatch(/^a video put on can't be played on this phone/)
  })
})
