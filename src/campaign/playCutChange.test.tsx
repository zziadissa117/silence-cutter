// The edit screen's own Play (previewPlayer.ts) plays the clips as they were
// when he tapped Play. A change to the cut while it plays - Undo, Redo, a
// clip's speed, a cut brought back - stops it (2026-12-15: its picture and
// his voice went on with the old clips under a timeline of the new ones);
// a change to what is put on over the video does not.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor } from './CutsEditor'
import type { ManualPicture } from './manualPictures'

// A pretend Cutter's Play: started and stopped, nothing drawn.
const { runs } = vi.hoisted(() => ({ runs: [] as { segs: unknown[]; stopped: boolean }[] }))
vi.mock('./previewPlayer', () => {
  class PreviewPlayer {
    static async open() {
      return new PreviewPlayer()
    }
    play(segs: unknown[]) {
      for (const r of runs) r.stopped = true
      runs.push({ segs, stopped: false })
    }
    stop() {
      const run = runs[runs.length - 1]
      if (run) run.stopped = true
      return null
    }
    numbers() {
      return null
    }
    // No videos joined on here.
    async join() {
      return false
    }
    joinedRange() {
      return null
    }
    lastSegment() {
      return null
    }
    close() {}
  }
  return { PreviewPlayer, playLine: () => '' }
})
// No small pictures read from the pretend recording.
vi.mock('./filmstrip', async (original) => ({ ...(await original<typeof import('./filmstrip')>()), useFilmstrip: () => ({ step: 1, frames: [] }) }))
// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []

beforeEach(() => {
  runs.length = 0
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
  URL.createObjectURL = vi.fn(() => 'blob:thing')
  URL.revokeObjectURL = vi.fn()
  const g = globalThis as { AudioContext?: unknown }
  const had = g.AudioContext
  g.AudioContext = class {
    close() {
      return Promise.resolve()
    }
  }
  const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : () => {}),
    set: () => true,
  })
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof getContext
  const pause = HTMLMediaElement.prototype.pause
  HTMLMediaElement.prototype.pause = () => {}
  restore.push(() => {
    g.AudioContext = had
    HTMLCanvasElement.prototype.getContext = getContext
    HTMLMediaElement.prototype.pause = pause
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

const PICTURE: ManualPicture = { id: 'p1', source: { kind: 'phone', name: 'logo.png', type: 'image/png' }, at: 1, seconds: 2, position: 'middle', widthPct: 40 }

async function open() {
  await act(async () =>
    root.render(
      <CutsEditor
        fitScreen
        name="take.mov"
        file={new Blob(['mp4'], { type: 'video/mp4' })}
        duration={10}
        initial={[
          { start: 0, end: 4 },
          { start: 5, end: 10 },
        ]}
        words={[]}
        overlays={[PICTURE]}
        loadImage={async () => new Blob(['png'], { type: 'image/png' })}
        onDone={() => {}}
        onCancel={() => {}}
      />,
    ),
  )
  // The pretend player opened.
  await act(async () => {})
}

const playButton = () => host.querySelector('button.tl-play') as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())

describe("a change to the cut while the Cutter's own Play plays", () => {
  it('stops it: the cut brought back, then Undo', async () => {
    await open()
    await tap(playButton())
    expect(playButton().getAttribute('aria-label')).toBe('Pause')
    expect(runs).toHaveLength(1)
    await tap(host.querySelector('button[aria-label^="Bring back the"]'))
    expect(runs[0].stopped).toBe(true)
    expect(playButton().getAttribute('aria-label')).toBe('Play')
    // Played again on the new cut, then Undo while it plays.
    await tap(playButton())
    expect(runs).toHaveLength(2)
    expect(playButton().getAttribute('aria-label')).toBe('Pause')
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(runs[1].stopped).toBe(true)
    expect(playButton().getAttribute('aria-label')).toBe('Play')
  })

  it('does not stop it for what is put on over the video', async () => {
    await open()
    await tap(playButton())
    await tap(host.querySelector('.tl-bar.picture'))
    await tap(host.querySelector('nav.tl-tools button[aria-label="Whole video"]'))
    expect(runs).toHaveLength(1)
    expect(runs[0].stopped).toBe(false)
    expect(playButton().getAttribute('aria-label')).toBe('Pause')
  })
})
