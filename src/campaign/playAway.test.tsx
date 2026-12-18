// Away from the app and back with the timeline open (his report, 2026-12-18:
// "whenever i leave the app momentarely while editing in the timeline ...
// When i go back to it, the timeline never plays even when i press play, to
// fix it usually i press back so i can go back in the edit caption section and
// then when i go back inside the timeline editor it works again"). iOS leaves
// the sound's clock the Cutter's Play runs on stopped; going Back and in again
// made a fresh one. Now: Play stops as he leaves, the clock and the player are
// made fresh as he comes back, a tap meanwhile waits for them - and a clock
// that still stands still under Play makes a fresh one instead of a Play that
// never moves.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor } from './CutsEditor'
import { CLOCK_STOPPED, type PlaySegment } from './playClock'
import type { PlayHandlers } from './previewPlayer'

interface PretendClock {
  closed: boolean
  resumes: number
  state: string
  resume(): Promise<void>
}
interface PretendRun {
  on: PlayHandlers
  stopped: boolean
}
interface PretendPlayer {
  ctx: PretendClock
  runs: PretendRun[]
  closed: boolean
}

// A pretend Cutter's Play: each player kept with the clock it was opened on,
// each Play with its handlers; an opening held back on purpose (`gate`).
const { players, reports, gate } = vi.hoisted(() => ({
  players: [] as PretendPlayer[],
  reports: [] as { kind: string; phase?: string; message: string }[],
  gate: { held: null as Promise<void> | null },
}))
vi.mock('./previewPlayer', () => {
  class PreviewPlayer {
    readonly me: PretendPlayer
    constructor(ctx: PretendClock) {
      this.me = { ctx, runs: [], closed: false }
      players.push(this.me)
    }
    get ctx() {
      return this.me.ctx
    }
    static async open(_file: Blob, ctx: PretendClock) {
      if (gate.held) await gate.held
      return new PreviewPlayer(ctx)
    }
    play(_segs: PlaySegment[], _canvas: HTMLCanvasElement, _withSound: boolean, on: PlayHandlers) {
      // As the real one: its clock started in the tap.
      void this.me.ctx.resume()
      for (const r of this.me.runs) r.stopped = true
      this.me.runs.push({ on, stopped: false })
    }
    stop() {
      const run = this.me.runs[this.me.runs.length - 1]
      if (run) run.stopped = true
      return null
    }
    numbers() {
      return null
    }
    async join() {
      return false
    }
    joinedRange() {
      return null
    }
    lastSegment() {
      return null
    }
    close() {
      this.me.closed = true
    }
  }
  return { PreviewPlayer, playLine: () => '' }
})
vi.mock('../report', () => ({ report: (r: { kind: string; phase?: string; message: string }) => void reports.push(r) }))
// No small pictures read from the pretend recording.
vi.mock('./filmstrip', async (original) => ({ ...(await original<typeof import('./filmstrip')>()), useFilmstrip: () => ({ step: 1, frames: [] }) }))
// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []
/** Every sound clock made, in order. */
const clocks: PretendClock[] = []
/** The phone's own player asked to play (his <video>): never, here. */
let phonePlays = 0
let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  players.length = 0
  reports.length = 0
  clocks.length = 0
  gate.held = null
  phonePlays = 0
  visibility = 'visible'
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
  URL.createObjectURL = vi.fn(() => 'blob:thing')
  URL.revokeObjectURL = vi.fn()
  const g = globalThis as { AudioContext?: unknown }
  const had = g.AudioContext
  g.AudioContext = class {
    closed = false
    resumes = 0
    state = 'suspended'
    constructor() {
      clocks.push(this)
    }
    close() {
      this.closed = true
      this.state = 'closed'
      return Promise.resolve()
    }
    resume() {
      this.resumes++
      this.state = 'running'
      return Promise.resolve()
    }
  }
  const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : () => {}),
    set: () => true,
  })
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof getContext
  const { pause, play, load } = HTMLMediaElement.prototype
  HTMLMediaElement.prototype.pause = () => {}
  HTMLMediaElement.prototype.load = () => {}
  HTMLMediaElement.prototype.play = () => {
    phonePlays++
    return Promise.resolve()
  }
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  restore.push(() => {
    g.AudioContext = had
    HTMLCanvasElement.prototype.getContext = getContext
    Object.assign(HTMLMediaElement.prototype, { pause, play, load })
    delete (document as { visibilityState?: unknown }).visibilityState
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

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
        overlays={[]}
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
const tapPlay = () => act(async () => playButton().click())
/** He leaves the app (another app, the home or lock screen), or comes back. */
const leave = () =>
  act(async () => {
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
  })
const comeBack = () =>
  act(async () => {
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
  })
const latest = () => players[players.length - 1]

describe('the timeline after the app was away (his report, 2026-12-18)', () => {
  it('stops Play as he leaves, and plays again as he comes back - on a fresh clock and player, as going Back and in again did', async () => {
    await open()
    expect(clocks).toHaveLength(1)
    expect(players).toHaveLength(1)
    expect(players[0].ctx).toBe(clocks[0])
    await tapPlay()
    expect(players[0].runs).toHaveLength(1)
    expect(playButton().getAttribute('aria-label')).toBe('Pause')

    await leave()
    expect(players[0].runs[0].stopped).toBe(true)
    expect(playButton().getAttribute('aria-label')).toBe('Play')
    // Still away: nothing made yet.
    expect(clocks).toHaveLength(1)

    await comeBack()
    await act(async () => {})
    // The old clock and player let go of, fresh ones made.
    expect(clocks).toHaveLength(2)
    expect(clocks[0].closed).toBe(true)
    expect(players[0].closed).toBe(true)
    expect(players).toHaveLength(2)
    expect(players[1].ctx).toBe(clocks[1])
    // What iOS left the clock as is said, once a page.
    expect(reports.filter((r) => r.phase === 'play' && /^back in the app with the timeline open: its sound clock was \w+ - made fresh$/.test(r.message))).toHaveLength(1)

    // Play plays - on the fresh one, its clock started in the tap.
    await tapPlay()
    expect(players[1].runs).toHaveLength(1)
    expect(players[0].runs).toHaveLength(1)
    expect(clocks[1].resumes).toBeGreaterThan(0)
    expect(playButton().getAttribute('aria-label')).toBe('Pause')
    expect(phonePlays).toBe(0)
  })

  it('leaves the clock and player as they are when he never left', async () => {
    await open()
    await comeBack()
    await act(async () => {})
    expect(clocks).toHaveLength(1)
    expect(players).toHaveLength(1)
    // Left with nothing playing: made fresh all the same.
    await leave()
    await comeBack()
    await act(async () => {})
    expect(clocks).toHaveLength(2)
    expect(players).toHaveLength(2)
  })

  it('a tap while the fresh player is still being opened waits for it - never the phone\'s own player', async () => {
    await open()
    let open2!: () => void
    gate.held = new Promise<void>((resolve) => (open2 = resolve))
    await leave()
    await comeBack()
    expect(clocks).toHaveLength(2)
    expect(players).toHaveLength(1)
    await tapPlay()
    // Its clock started in the tap, Play waiting for the player.
    expect(clocks[1].resumes).toBe(1)
    expect(phonePlays).toBe(0)
    expect(players[0].runs).toHaveLength(0)
    gate.held = null
    await act(async () => open2())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })
    expect(players).toHaveLength(2)
    expect(players[1].runs).toHaveLength(1)
    expect(phonePlays).toBe(0)
    expect(playButton().getAttribute('aria-label')).toBe('Pause')
  })

  it('a sound clock still standing under Play makes a fresh clock and player for the next tap, however often - never the phone\'s player', async () => {
    await open()
    for (let i = 0; i < 3; i++) {
      const p = latest()
      await tapPlay()
      expect(p.runs).toHaveLength(1)
      await act(async () => p.runs[0].on.onFail(CLOCK_STOPPED))
      await act(async () => {})
      expect(playButton().getAttribute('aria-label')).toBe('Play')
      expect(clocks).toHaveLength(i + 2)
      expect(clocks[i].closed).toBe(true)
      expect(latest().ctx).toBe(clocks[i + 1])
    }
    expect(reports.filter((r) => r.kind === 'retried' && r.message.includes(CLOCK_STOPPED))).toHaveLength(3)
    await tapPlay()
    expect(latest().runs).toHaveLength(1)
    expect(phonePlays).toBe(0)
  })

  it("two of the video's own failures in a row still hand it to the phone's player, as before", async () => {
    await open()
    for (let i = 0; i < 2; i++) {
      const p = latest()
      await tapPlay()
      await act(async () => p.runs[0].on.onFail('Decoder failure'))
      await act(async () => {})
    }
    // The clock kept: only the player was opened again.
    expect(clocks).toHaveLength(1)
    await tapPlay()
    expect(phonePlays).toBe(1)
  })
})
