// "Add a video before / after" on the edit screen's timeline (his ask,
// 2026-12-15: "A + button on a white square at the very start of the first
// clip on the timeline, and the same + button at the very end of the whole
// timeline. Tapping the start + adds a video from my phone before the video;
// the end + adds one after. Instantly, right from the timeline ... It can be
// removed like anything else on the timeline").

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ClipInfo } from './clips'
import { CutsEditor, type CutsControl, type EndClips } from './CutsEditor'
import type { EndState } from './endClips'
import type { ManualPicture } from './manualPictures'
import type { PlaySegment } from './playClock'

// A pretend Cutter's Play: the clips joined on ready at once, the segments
// it is asked to play kept, nothing drawn.
const { runs, joins, held, phonePlays, drawing } = vi.hoisted(() => ({
  runs: [] as { segs: PlaySegment[]; stopped: boolean }[],
  joins: new Map<string, Blob | null>(),
  // Opening a video joined on held until released (a slow phone, a big file).
  held: { on: false, release: [] as (() => void)[] },
  // The Cutter's own Play not on this phone: the phone's player plays.
  phonePlays: { on: false },
  // Play draws its frames (its canvas up) and stops on his video at `at`.
  drawing: { on: false, at: 0 },
}))
vi.mock('./previewPlayer', () => {
  class PreviewPlayer {
    static async open() {
      return phonePlays.on ? null : new PreviewPlayer()
    }
    async join(place: string, file: Blob | null) {
      if (held.on && file) await new Promise<void>((resolve) => held.release.push(resolve))
      joins.set(place, file)
      return file !== null
    }
    joinedRange(place: string) {
      return joins.get(place) ? { first: 0, end: place === 'before' ? 3 : 4 } : null
    }
    lastSegment() {
      return drawing.on ? { start: 0, end: 10, speed: 1, at: 0 } : null
    }
    play(segs: PlaySegment[], _canvas: unknown, _sound: unknown, events?: { onStarted?: () => void }) {
      for (const r of runs) r.stopped = true
      runs.push({ segs, stopped: false })
      if (drawing.on) events?.onStarted?.()
    }
    stop() {
      const run = runs[runs.length - 1]
      if (run) run.stopped = true
      return drawing.on ? drawing.at : null
    }
    numbers() {
      return null
    }
    close() {}
  }
  return { PreviewPlayer, playLine: () => '' }
})
// No small pictures read from the pretend files.
vi.mock('./filmstrip', async (original) => ({ ...(await original<typeof import('./filmstrip')>()), useFilmstrip: () => ({ step: 1, frames: [] }) }))
// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []
/** The canvas calls made since the test began (clearRect, fillText...). */
const painted: string[] = []

beforeEach(() => {
  runs.length = 0
  joins.clear()
  held.on = false
  phonePlays.on = false
  drawing.on = false
  held.release.length = 0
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
    resume() {
      return Promise.resolve()
    }
  }
  // jsdom has no canvas and lays nothing out: letters 10 px wide, a frame 200 x 400.
  // What is drawn on a canvas, by name (the captions, the headline, his words).
  painted.length = 0
  const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : () => void painted.push(String(key))),
    set: () => true,
  })
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof getContext
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 200 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
  const { pause, load } = HTMLMediaElement.prototype
  HTMLMediaElement.prototype.pause = () => {}
  HTMLMediaElement.prototype.load = () => {}
  restore.push(() => {
    g.AudioContext = had
    HTMLCanvasElement.prototype.getContext = getContext
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
    if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
    HTMLMediaElement.prototype.pause = pause
    HTMLMediaElement.prototype.load = load
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

/** Each open is a new edit screen, as each video's is. */
let opened = 0

const clip = (id: string, seconds: number): ClipInfo => ({ id, name: `${id}.mp4`, type: 'video/mp4', size: 10, seconds, addedAt: 0 })
const HOOK = clip('hook', 3)
const SHOWCASE = clip('showcase', 4)
const NEW = clip('new', 2.5)
const TINY = clip('tiny', 0.4)
const LONG = clip('long', 30)

/** The edit screen's timeline editor over a 10 s take kept whole, with the
 *  videos joined on given. */
async function open({
  start = { picks: {}, mute: {} } as EndState,
  angle = {} as EndClips['angle'],
  quick = false,
  cutsOnly = false,
  withEnds = true,
  approve,
  initial = [{ start: 0, end: 10 }],
  load = async (id: string) => new Blob([id], { type: 'video/mp4' }),
  paintOver,
  control,
  overlays,
}: {
  start?: EndState
  angle?: EndClips['angle']
  quick?: boolean
  cutsOnly?: boolean
  withEnds?: boolean
  approve?: { label: string; onApprove: () => void }
  initial?: { start: number; end: number }[]
  load?: (id: string) => Promise<Blob | null>
  paintOver?: (ctx: CanvasRenderingContext2D, width: number, height: number, t: number, playing: boolean) => void
  control?: { current: CutsControl | null }
  overlays?: ManualPicture[]
} = {}) {
  const onChange = vi.fn<(state: EndState) => void>()
  const add = vi.fn(async (file: File) => {
    void file
    return NEW
  })
  const ends: EndClips = {
    start,
    angle,
    all: [HOOK, SHOWCASE, TINY, LONG],
    load,
    add,
    onChange,
  }
  const key = ++opened
  // What the screen is drawn with now: the clips' lists and picks can change
  // under it (rerender), the quick check give way to the timeline (toTimeline).
  let shownEnds = ends
  let shownQuick = quick
  // One recording for the screen, as the edit screen has it: a new one each
  // time it is drawn opened the Cutter's Play again under it.
  const recording = new Blob(['mp4'], { type: 'video/mp4' })
  const screen = (asQuick: boolean) => (
    <CutsEditor
      key={key}
      fitScreen
      quick={asQuick}
      cutsOnly={cutsOnly}
      name="take.mov"
      file={recording}
      duration={10}
      initial={initial}
      words={[]}
      headline={{ look: { text: 'My headline', position: 'top', style: 'box', size: 'medium' }, seconds: 3, place: null, onPlace: () => {} }}
      overlays={overlays}
      loadImage={async () => new Blob(['png'], { type: 'image/png' })}
      paintOver={paintOver}
      control={control}
      onDone={() => {}}
      onCancel={() => {}}
      ends={withEnds ? shownEnds : undefined}
      approve={approve}
    />
  )
  await act(async () => root.render(screen(quick)))
  // The pretend player opened; the clips' files read.
  await act(async () => {})
  await act(async () => {})
  /** The quick check's "Timeline editor": the same screen, its timeline shown. */
  const toTimeline = async () => {
    shownQuick = false
    await act(async () => root.render(screen(false)))
    await act(async () => {})
    await act(async () => {})
  }
  /** The same screen drawn again with the video's clips changed under it -
   *  its angle's, or its own picks, read or kept after it opened. */
  const rerender = async (over: Partial<EndClips>) => {
    shownEnds = { ...shownEnds, ...over }
    await act(async () => root.render(screen(shownQuick)))
    await act(async () => {})
    await act(async () => {})
  }
  return { onChange, add, toTimeline, rerender }
}

const plus = (place: 'before' | 'after') => host.querySelector(`input[aria-label="Add a video ${place}"]`) as HTMLInputElement | null
const tile = (place: 'before' | 'after') => host.querySelector(`.tl-end.${place}`) as HTMLElement | null
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())
const timer = () => host.querySelector('.cuts-timer')?.textContent
/** The timeline slid by his finger to `x` px (110 a second): the playhead there. */
async function slide(x: number) {
  const strip = host.querySelector('.cuts-strip') as HTMLElement
  strip.scrollLeft = x
  await act(async () => strip.dispatchEvent(new Event('scroll')))
  await act(async () => new Promise((r) => setTimeout(r, 150)))
}
/** A video picked from the phone in the + square's own file input. */
async function pickVideo(input: HTMLInputElement) {
  const file = new File(['mp4'], 'hook.mp4', { type: 'video/mp4' })
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  await act(async () => {})
  return file
}

describe('the white + at each end of the timeline', () => {
  it("is the phone's file input itself, laid over a thumb-sized white square - the tap lands on it", async () => {
    await open()
    for (const place of ['before', 'after'] as const) {
      const input = plus(place)!
      expect(input.type).toBe('file')
      expect(input.accept).toContain('video/*')
      // The square it covers: the + at that end of the timeline.
      const square = input.closest('.tl-end-add-slot') as HTMLElement
      expect(square.closest('.cuts-ruler')).not.toBeNull()
      expect(parseFloat(square.style.width)).toBeGreaterThanOrEqual(44)
      expect(parseFloat(square.style.height)).toBeGreaterThanOrEqual(44)
      expect(input.parentElement?.classList.contains(`tl-end-add`)).toBe(true)
    }
    // At the start, left of his first clip; at the end, right of his last.
    const before = parseFloat((plus('before')!.closest('.tl-end-add-slot') as HTMLElement).style.left)
    const after = parseFloat((plus('after')!.closest('.tl-end-add-slot') as HTMLElement).style.left)
    expect(before + 44).toBeLessThanOrEqual(0)
    expect(after).toBeGreaterThanOrEqual(10 * 110)
  })

  it("steps clear of his clip's trim arrow while that clip is tapped", async () => {
    await open()
    const left = () => parseFloat((plus('before')!.closest('.tl-end-add-slot') as HTMLElement).style.left)
    const was = left()
    await tap(host.querySelector('.tl-clip:not(.tl-end)'))
    // The arrow: 22 px left of the clip, and a finger's 12 px around it.
    expect(left() + 44).toBeLessThanOrEqual(-34)
    expect(left()).toBeLessThan(was)
  })

  it("isn't on the quick check, a clip's own timeline, or a video with no ends (a reaction)", async () => {
    await open({ quick: true })
    expect(plus('before')).toBeNull()
    expect(plus('after')).toBeNull()
    await open({ cutsOnly: true })
    expect(plus('before')).toBeNull()
    await open({ withEnds: false })
    expect(plus('before')).toBeNull()
    expect(host.querySelector('.tl-end')).toBeNull()
  })

  it("isn't at an end that has a clip - his own or the angle's - and is back when 'none' takes the angle's off", async () => {
    await open({ start: { picks: { before: 'hook' }, mute: {} }, angle: { after: 'showcase' } })
    expect(plus('before')).toBeNull()
    expect(plus('after')).toBeNull()
    expect(tile('before')).not.toBeNull()
    expect(tile('after')).not.toBeNull()
    await open({ start: { picks: { after: 'none' }, mute: {} }, angle: { after: 'showcase' } })
    expect(plus('after')).not.toBeNull()
    expect(tile('after')).toBeNull()
  })
})

describe('a video added from the timeline', () => {
  it('is kept as the questions page keeps it, and is at that end at once, its first frame under the playhead', async () => {
    const { add, onChange } = await open()
    const file = await pickVideo(plus('before')!)
    expect(add).toHaveBeenCalledWith(file)
    expect(onChange).toHaveBeenLastCalledWith({ picks: { before: 'new' }, mute: {} })
    expect(tile('before')).not.toBeNull()
    expect(plus('before')).toBeNull()
    expect(plus('after')).not.toBeNull()
    // 2.5 s before his 10: the playhead on its first frame, nothing over it.
    expect(timer()).toBe('0:00.000 / 0:12.500')
    expect(host.querySelector('section.cuts')!.classList.contains('at-end')).toBe(true)
    expect(host.querySelector('video.end-view.on')).not.toBeNull()
  })

  it('at the end: after him', async () => {
    const { onChange } = await open()
    await pickVideo(plus('after')!)
    expect(onChange).toHaveBeenLastCalledWith({ picks: { after: 'new' }, mute: {} })
    expect(parseFloat(tile('after')!.style.left)).toBe(10 * 110)
    expect(timer()).toBe('0:10.000 / 0:12.500')
  })

  it("can't be read: said, nothing added", async () => {
    const { add, onChange } = await open()
    add.mockRejectedValueOnce(new Error("That video can't be read here. Try saving it again from Photos."))
    await pickVideo(plus('before')!)
    expect(onChange).not.toHaveBeenCalled()
    expect(tile('before')).toBeNull()
    expect(host.textContent).toContain("That video can't be read here")
  })

  it('Undo takes it off, Redo puts it back', async () => {
    const { onChange } = await open()
    await pickVideo(plus('before')!)
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(onChange).toHaveBeenLastCalledWith({ picks: {}, mute: {} })
    expect(tile('before')).toBeNull()
    expect(plus('before')).not.toBeNull()
    await tap(host.querySelector('button[aria-label="Redo"]'))
    expect(onChange).toHaveBeenLastCalledWith({ picks: { before: 'new' }, mute: {} })
    expect(tile('before')).not.toBeNull()
  })
})

describe('a video joined on, tapped', () => {
  it('has its own row - Done, its sound, Delete - and nothing opens over the timeline', async () => {
    await open({ start: { picks: { before: 'hook' }, mute: { before: false } } })
    await tap(tile('before'))
    expect([...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Done', 'Sound on', 'Delete'])
    expect(host.querySelector('.tl-float')).toBeNull()
    await tap(tool('Done'))
    expect(tool('Overlay')).not.toBeNull()
  })

  it('Muted / Sound on: kept for the video, undone with Undo', async () => {
    const { onChange } = await open({ start: { picks: { before: 'hook' }, mute: { before: false } } })
    await tap(tile('before'))
    await tap(tool('Sound on'))
    expect(onChange).toHaveBeenLastCalledWith({ picks: { before: 'hook' }, mute: { before: true } })
    expect(tool('Muted')).not.toBeNull()
    expect(tile('before')!.getAttribute('aria-label')).toBe('Video before, muted')
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(onChange).toHaveBeenLastCalledWith({ picks: { before: 'hook' }, mute: { before: false } })
  })

  it("Delete takes it off this video: his own pick goes; the angle's is 'none' on this video, as the questions page does", async () => {
    const own = await open({ start: { picks: { before: 'hook' }, mute: {} } })
    await tap(tile('before'))
    await tap(tool('Delete'))
    expect(own.onChange).toHaveBeenLastCalledWith({ picks: {}, mute: {} })
    expect(tile('before')).toBeNull()
    expect(plus('before')).not.toBeNull()

    const angles = await open({ angle: { before: 'hook' } })
    await tap(tile('before'))
    await tap(tool('Delete'))
    expect(angles.onChange).toHaveBeenLastCalledWith({ picks: { before: 'none' }, mute: {} })
    expect(tile('before')).toBeNull()
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(angles.onChange).toHaveBeenLastCalledWith({ picks: {}, mute: {} })
    expect(tile('before')).not.toBeNull()
  })
})

describe('his video after the video before, as in the finished video', () => {
  it('puts his clips, the headline and the timer after it', async () => {
    await open({ start: { picks: { before: 'hook', after: 'showcase' }, mute: {} } })
    expect(parseFloat(tile('before')!.style.width)).toBe(3 * 110)
    expect(parseFloat((host.querySelector('.tl-clip:not(.tl-end)') as HTMLElement).style.left)).toBe(3 * 110)
    expect(parseFloat((host.querySelector('.tl-bar.headline') as HTMLElement).style.left)).toBe(3 * 110)
    expect(parseFloat(tile('after')!.style.left)).toBe(13 * 110)
    // The playhead at the very start (his answer, 2026-12-15), the whole
    // timeline 3 + 10 + 4 s; his first moment 3 s in.
    expect(timer()).toBe('0:00.000 / 0:17.000')
    await slide(3 * 110)
    expect(timer()).toBe('0:03.000 / 0:17.000')
  })

  it('Play runs through them: the clip before from where the playhead is in it, him, the clip after', async () => {
    await open({ start: { picks: { before: 'hook', after: 'showcase' }, mute: { after: true } } })
    // From his first moment: him, then the clip after (muted).
    await slide(3 * 110)
    await tap(host.querySelector('button.tl-play'))
    expect(runs[0].segs.map((s) => s.clip?.place ?? 'him')).toEqual(['him', 'after'])
    expect(runs[0].segs[1].clip?.muted).toBe(true)
    await tap(host.querySelector('button.tl-play'))
    // The timeline slid 1 s into the clip before: from there.
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    expect(timer()).toBe('0:01.000 / 0:17.000')
    await tap(host.querySelector('button.tl-play'))
    const segs = runs[runs.length - 1].segs
    expect(segs.map((s) => s.clip?.place ?? 'him')).toEqual(['before', 'him', 'after'])
    expect(segs[0].start).toBeCloseTo(1)
  })

  it('nothing is put over a video joined on: the playhead is to go onto his video first', async () => {
    await open({ start: { picks: { before: 'hook' }, mute: {} } })
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await tap(tool('Overlay'))
    expect(host.querySelector('.pic-picker')).toBeNull()
    expect(host.textContent).toContain('Move the playhead onto your own video')
    // On his video again: the note goes.
    strip.scrollLeft = 4 * 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await act(async () => new Promise((r) => requestAnimationFrame(() => r(undefined))))
    expect(host.textContent).not.toContain('Move the playhead onto your own video')
  })
})

describe('tried hard (2026-12-15)', () => {
  it("the clip after - and the + after - slide with his clips while a clip's start is dragged, never under his last clip", async () => {
    for (const start of [{ picks: { after: 'showcase' }, mute: {} }, { picks: {}, mute: {} }] as EndState[]) {
      await open({ start })
      const proto = HTMLElement.prototype as HTMLElement & { setPointerCapture?: (id: number) => void }
      const had = proto.setPointerCapture
      proto.setPointerCapture = () => {}
      restore.push(() => {
        proto.setPointerCapture = had as (id: number) => void
      })
      const clip = host.querySelector('.tl-clip:not(.tl-end)') as HTMLElement
      await tap(clip)
      const handle = host.querySelector('.tl-handle.start') as HTMLElement
      // The finger on its start arrow, 110 px (1 s) inward, still down.
      await act(async () => handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 })))
      await act(async () => handle.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 210 })))
      await act(async () => new Promise((r) => requestAnimationFrame(() => r(undefined))))
      const left = parseFloat(clip.style.left)
      const right = left + parseFloat(clip.style.width)
      // About 1 s of the 10 trimmed, the clip slid under the finger: its end stays at 10 s.
      expect(left).toBeGreaterThan(100)
      expect(right).toBeCloseTo(10 * 110)
      if (start.picks.after) expect(parseFloat(tile('after')!.style.left)).toBeCloseTo(right)
      else expect(parseFloat((plus('after')!.closest('.tl-end-add-slot') as HTMLElement).style.left)).toBeGreaterThanOrEqual(right + 38)
      await act(async () => handle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 210 })))
    }
  })

  it("Approve waits while a video from the + is still being kept - approved then, the video was made without it", async () => {
    const onApprove = vi.fn()
    const { add, onChange } = await open({ approve: { label: 'Approve', onApprove } })
    let kept: (clip: ClipInfo) => void = () => {}
    add.mockImplementationOnce(() => new Promise<ClipInfo>((resolve) => (kept = resolve)))
    await pickVideo(plus('before')!)
    const button = host.querySelector('button.tl-approve') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    await tap(button)
    expect(onApprove).not.toHaveBeenCalled()
    await act(async () => kept(NEW))
    expect(onChange).toHaveBeenLastCalledWith({ picks: { before: 'new' }, mute: {} })
    expect(button.disabled).toBe(false)
    await tap(button)
    expect(onApprove).toHaveBeenCalledTimes(1)
  })

  it("Overlay's \"Put on at\" is on the timer's clock - after the video before, as the timer and the timeline say it", async () => {
    await open({ start: { picks: { before: 'hook' }, mute: {} } })
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = 5 * 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await act(async () => new Promise((r) => setTimeout(r, 150)))
    expect(timer()).toBe('0:05.000 / 0:13.000')
    await tap(tool('Overlay'))
    expect(host.querySelector('.pic-picker .group-title')?.textContent).toBe('Put on at 0:05.000')
  })

  it('Play tapped while a video joined on is still being opened waits for it - started at once, it played on past it', async () => {
    held.on = true
    await open({ start: { picks: { after: 'showcase' }, mute: {} } })
    await tap(host.querySelector('button.tl-play'))
    // Not started without the clip after.
    expect(runs).toHaveLength(0)
    await act(async () => {
      for (const go of held.release.splice(0)) go()
    })
    await act(async () => new Promise((r) => setTimeout(r, 120)))
    expect(runs).toHaveLength(1)
    expect(runs[0].segs.map((seg) => seg.clip?.place ?? 'him')).toEqual(['him', 'after'])
  })

  it('a clip joined on too short for its name shows none - it stuck out over his first clip', async () => {
    await open({ start: { picks: { before: 'tiny', after: 'showcase' }, mute: {} } })
    expect(parseFloat(tile('before')!.style.width)).toBeCloseTo(0.4 * 110)
    expect(tile('before')!.querySelector('.tl-end-tag')).toBeNull()
    expect(tile('after')!.querySelector('.tl-end-tag')?.textContent).toBe('After')
  })
})

// Asked "When a video already has a video before it, the edit screen opens
// at your first word, so Play starts after that clip (you slide back to see
// it). Open at the very start instead, so Play shows the clip first?", his
// answer (2026-12-15): "Open at the very start".
describe('the very start: the timeline editor opens on the video before (his answer, 2026-12-15)', () => {
  const BOTH: EndState = { picks: { before: 'hook', after: 'showcase' }, mute: {} }
  const atEnd = () => host.querySelector('section.cuts')!.classList.contains('at-end')
  const scrolled = () => (host.querySelector('.cuts-strip') as HTMLElement).scrollLeft
  /** Which views of the videos joined on show (the one before first). */
  const views = () => [...host.querySelectorAll('video.end-view')].map((v) => v.classList.contains('on'))
  /** What Play plays from where the playhead is - each piece and where it
   *  starts on its own clock - then stopped again. */
  async function playsFrom() {
    await tap(host.querySelector('button.tl-play'))
    const segs = runs[runs.length - 1].segs
    await tap(host.querySelector('button.tl-play'))
    return segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)
  }
  /** campaign.css on the page: what it hides and shows, as a phone does. */
  function withCss() {
    const style = document.createElement('style')
    style.textContent = readFileSync(join(__dirname, 'campaign.css'), 'utf8')
    document.head.appendChild(style)
    restore.push(() => style.remove())
  }

  it("opens on the video before's first frame - its own pick or the angle's: the playhead and the timer at 0", async () => {
    await open({ start: BOTH })
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(scrolled()).toBe(0)
    expect(atEnd()).toBe(true)
    expect(views()).toEqual([true, false])
    // Play from there: the video before from its first frame, him, the video after.
    expect(await playsFrom()).toEqual(['before@0', 'him@0', 'after@0'])

    await open({ angle: { before: 'hook' } })
    expect(timer()).toBe('0:00.000 / 0:13.000')
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('Play from there plays the video before, him from his first moment, then the video after', async () => {
    await open({ start: BOTH, initial: [{ start: 2, end: 6 }, { start: 7, end: 10 }] })
    expect(timer()).toBe('0:00.000 / 0:14.000')
    expect(await playsFrom()).toEqual(['before@0', 'him@2', 'him@7', 'after@0'])
  })

  it('nothing of his is over it there - the headline, his words, a picture, the captions: each hidden, none drawn - and all of it back on his video', async () => {
    withCss()
    const paintOver = vi.fn()
    const overlays: ManualPicture[] = [
      { id: 'p1', source: { kind: 'phone', name: 'logo.png', type: 'image/png' }, at: 0, seconds: 3, position: 'middle', widthPct: 40 },
      { id: 'w1', source: { kind: 'text', text: 'link in bio', style: 'box' }, at: 0, seconds: 3, position: 'middle', widthPct: 40, center: { x: 0.5, y: 0.6 } },
    ]
    await open({ start: BOTH, overlays, paintOver })
    await act(async () => {})
    const frame = host.querySelector('.review-frame') as HTMLElement
    // His things are on the page, ready for his first moment...
    expect(frame.querySelector('img.cuts-pic-preview')).not.toBeNull()
    expect(frame.querySelectorAll('.cuts-text-hold')).toHaveLength(2)
    // ...and none shows over the video before: only its own view, and Play's canvas when it plays.
    const seen = [...frame.children].filter((el) => getComputedStyle(el).visibility !== 'hidden').map((el) => el.className)
    expect(seen).toEqual(['end-view on', 'review-playing'])
    // Nothing drawn: no captions, no headline, no words.
    expect(paintOver).not.toHaveBeenCalled()
    expect(painted.filter((call) => call !== 'clearRect' && call !== 'save' && call !== 'restore' && call !== 'setTransform')).toEqual([])

    // On his first moment: all of it.
    await slide(3 * 110)
    expect(atEnd()).toBe(false)
    expect(getComputedStyle(frame.querySelector('img.cuts-pic-preview')!).visibility).not.toBe('hidden')
    expect([...frame.querySelectorAll('.cuts-text-hold')].every((el) => getComputedStyle(el).visibility !== 'hidden')).toBe(true)
    expect(paintOver).toHaveBeenCalled()
    expect(painted.some((call) => call === 'fillText' || call === 'fill')).toBe(true)
  })

  it('without a video before, nothing changes: it opens on his first moment, as before', async () => {
    const initial = [{ start: 2, end: 10 }]
    await open({ start: { picks: { after: 'showcase' }, mute: {} }, initial })
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:12.000')
    expect(await playsFrom()).toEqual(['him@2', 'after@0'])
    // The angle's taken off this video ("none"): the same.
    await open({ start: { picks: { before: 'none' }, mute: {} }, angle: { before: 'hook' }, initial })
    expect(atEnd()).toBe(false)
    expect(tile('before')).toBeNull()
    expect(await playsFrom()).toEqual(['him@2'])
    // No videos joined on at all (a reaction).
    await open({ withEnds: false, initial })
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:08.000')
    expect(await playsFrom()).toEqual(['him@2'])
  })

  it('the quick check is unchanged: no video joined on, on his own video', async () => {
    await open({ quick: true, start: BOTH })
    expect(atEnd()).toBe(false)
    expect(host.querySelector('.tl-end')).toBeNull()
    expect(host.querySelector('video.end-view')).toBeNull()
    expect(timer()).toBe('0:00.000 / 0:10.000')
    expect(await playsFrom()).toEqual(['him@0'])
  })

  it("shown from the quick check, on the video before's first frame - wherever the quick check had the playhead, its Play stopped", async () => {
    const control: { current: CutsControl | null } = { current: null }
    /** The quick check's caption card puts the playhead on a phrase 5 s in,
     *  read a moment before the timeline is asked for. */
    const onPhrase = async () => {
      await act(async () => control.current!.seek(5))
      await act(async () => new Promise((r) => setTimeout(r, 150)))
    }
    const quick = await open({ quick: true, start: BOTH, control })
    await onPhrase()
    expect(timer()).toBe('0:05.000 / 0:10.000')
    await quick.toTimeline()
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(scrolled()).toBe(0)
    expect(atEnd()).toBe(true)
    expect(views()).toEqual([true, false])
    expect(await playsFrom()).toEqual(['before@0', 'him@0', 'after@0'])

    // Playing when he asks for the timeline: stopped there, at the start -
    // the last frame Play drew of him (1.4 s in) not left up over the video before.
    drawing.on = true
    drawing.at = 1.4
    const playing = await open({ quick: true, start: BOTH })
    await tap(host.querySelector('button.tl-play'))
    expect(runs[runs.length - 1].stopped).toBe(false)
    const drawn = host.querySelector('canvas.play-canvas') as HTMLCanvasElement
    expect(drawn.classList.contains('on')).toBe(true)
    await playing.toTimeline()
    expect(runs[runs.length - 1].stopped).toBe(true)
    expect(host.querySelector('button.tl-play')!.getAttribute('aria-label')).toBe('Play')
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(atEnd()).toBe(true)
    expect(drawn.classList.contains('on')).toBe(false)
    drawing.on = false

    // No video before: where the quick check left it, as before.
    const after = await open({ quick: true, start: { picks: { after: 'showcase' }, mute: {} }, control })
    await onPhrase()
    await after.toTimeline()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:05.000 / 0:14.000')
  })

  it('the + before takes the playhead to the very start, wherever it was - he sees what he added', async () => {
    await open({ start: { picks: { after: 'showcase' }, mute: {} } })
    await slide(5 * 110)
    expect(timer()).toBe('0:05.000 / 0:14.000')
    await pickVideo(plus('before')!)
    expect(timer()).toBe('0:00.000 / 0:16.500')
    expect(scrolled()).toBe(0)
    expect(atEnd()).toBe(true)
    expect(views()).toEqual([true, false])
    expect(await playsFrom()).toEqual(['before@0', 'him@0', 'after@0'])
  })

  it("Delete puts the playhead on his first moment - the video's start now - from the video before or from anywhere on his", async () => {
    const initial = [{ start: 2, end: 10 }]
    await open({ start: BOTH, initial })
    await tap(tile('before'))
    await tap(tool('Delete'))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:12.000')
    expect(scrolled()).toBe(0)
    expect(await playsFrom()).toEqual(['him@2', 'after@0'])

    await open({ start: BOTH, initial })
    await slide((3 + 4) * 110)
    expect(timer()).toBe('0:07.000 / 0:15.000')
    await tap(tile('before'))
    await tap(tool('Delete'))
    expect(timer()).toBe('0:00.000 / 0:12.000')
    expect(await playsFrom()).toEqual(['him@2', 'after@0'])
  })

  it('Undo and Redo: the video before back - on its first frame; gone again - on his first moment', async () => {
    const initial = [{ start: 2, end: 10 }]
    const undo = () => tap(host.querySelector('button[aria-label="Undo"]'))
    const redo = () => tap(host.querySelector('button[aria-label="Redo"]'))

    // Its add undone and redone.
    await open({ initial })
    await pickVideo(plus('before')!)
    await slide((2.5 + 3) * 110)
    expect(timer()).toBe('0:05.500 / 0:10.500')
    await undo()
    expect(tile('before')).toBeNull()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:08.000')
    expect(await playsFrom()).toEqual(['him@2'])
    await redo()
    expect(tile('before')).not.toBeNull()
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:10.500')
    expect(await playsFrom()).toEqual(['before@0', 'him@2'])

    // Its Delete undone and redone.
    await open({ start: BOTH, initial })
    await tap(tile('before'))
    await tap(tool('Delete'))
    await slide(4 * 110)
    expect(timer()).toBe('0:04.000 / 0:12.000')
    await undo()
    expect(tile('before')).not.toBeNull()
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:15.000')
    expect(views()).toEqual([true, false])
    expect(await playsFrom()).toEqual(['before@0', 'him@2', 'after@0'])
    await redo()
    expect(tile('before')).toBeNull()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:12.000')
    expect(await playsFrom()).toEqual(['him@2', 'after@0'])

    // Undone while Play plays: Play stops, the playhead at the start.
    await tap(host.querySelector('button.tl-play'))
    expect(runs[runs.length - 1].stopped).toBe(false)
    await undo()
    expect(runs[runs.length - 1].stopped).toBe(true)
    expect(host.querySelector('button.tl-play')!.getAttribute('aria-label')).toBe('Play')
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:15.000')
  })

  it("Undo of something else leaves the playhead where it is; so does the video before's sound", async () => {
    await open({ start: BOTH })
    await slide((3 + 5) * 110)
    expect(timer()).toBe('0:08.000 / 0:17.000')
    await tap(tile('before'))
    await tap(tool('Sound on'))
    expect(tool('Muted')).not.toBeNull()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:08.000 / 0:17.000')
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:08.000 / 0:17.000')
  })

  it('the video before no longer on the phone: on his first moment, as the finished video leaves it out', async () => {
    await open({ start: BOTH, initial: [{ start: 2, end: 10 }], load: async (id) => (id === 'hook' ? null : new Blob([id], { type: 'video/mp4' })) })
    expect(tile('before')).toBeNull()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:12.000')
    expect(await playsFrom()).toEqual(['him@2', 'after@0'])
  })

  it("the video before's view, just loaded, is sent to its first frame - though it says it is there already", async () => {
    await open({ start: BOTH })
    const view = host.querySelector('video.end-view.on') as HTMLVideoElement
    const sent: number[] = []
    Object.defineProperty(view, 'readyState', { configurable: true, get: () => 1 })
    Object.defineProperty(view, 'currentTime', { configurable: true, get: () => 0, set: (to: number) => void sent.push(to) })
    await act(async () => view.dispatchEvent(new Event('loadedmetadata')))
    expect(sent).toEqual([0])
  })

  it("the phone's own player (the Cutter's Play not on this phone) plays his video from the start: shown at once", async () => {
    phonePlays.on = true
    const proto = HTMLMediaElement.prototype
    const had = proto.play
    const played: number[] = []
    proto.play = function (this: HTMLMediaElement) {
      played.push(this.currentTime)
      return Promise.resolve()
    }
    restore.push(() => {
      proto.play = had
    })
    await open({ start: BOTH, initial: [{ start: 2, end: 10 }] })
    expect(atEnd()).toBe(true)
    await tap(host.querySelector('button.tl-play'))
    // His own video, from his first moment, not hidden under the clip's place.
    expect(played).toEqual([2])
    expect(atEnd()).toBe(false)
  })

  it('opened again (Back to the questions page, then Next): at the very start again', async () => {
    await open({ start: BOTH })
    await slide((3 + 6) * 110)
    expect(timer()).toBe('0:09.000 / 0:17.000')
    expect(atEnd()).toBe(false)
    await open({ start: BOTH })
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(atEnd()).toBe(true)
    expect(scrolled()).toBe(0)
  })
})

describe('the very start, tried hard (2026-12-15)', () => {
  const BOTH: EndState = { picks: { before: 'hook', after: 'showcase' }, mute: {} }
  const atEnd = () => host.querySelector('section.cuts')!.classList.contains('at-end')
  const scrolled = () => (host.querySelector('.cuts-strip') as HTMLElement).scrollLeft
  const views = () => [...host.querySelectorAll('video.end-view')].map((v) => v.classList.contains('on'))
  async function playsFrom() {
    await tap(host.querySelector('button.tl-play'))
    const segs = runs[runs.length - 1].segs
    await tap(host.querySelector('button.tl-play'))
    return segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)
  }
  /** The timeline slid by his finger, the next frame drawn (the timer follows it there). */
  async function slideNow(x: number) {
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = x
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await act(async () => new Promise((r) => requestAnimationFrame(() => r(undefined))))
  }

  it('a 0.4 s clip before: at its first frame; a finger right away - in it, past it onto him, back', async () => {
    await open({ start: { picks: { before: 'tiny' }, mute: {} } })
    expect(timer()).toBe('0:00.000 / 0:10.400')
    expect(atEnd()).toBe(true)
    expect(scrolled()).toBe(0)
    await slideNow(20)
    expect(timer()).toBe('0:00.182 / 0:10.400')
    expect(atEnd()).toBe(true)
    await slideNow(50)
    expect(timer()).toBe('0:00.455 / 0:10.400')
    expect(atEnd()).toBe(false)
    await slideNow(0)
    expect(timer()).toBe('0:00.000 / 0:10.400')
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('slid back to the very start, a pixel at a time: on its first frame again, not a pixel in', async () => {
    await open({ start: BOTH })
    await slideNow(30)
    await slideNow(1)
    expect(timer()).toBe('0:00.009 / 0:17.000')
    await slideNow(0)
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(await playsFrom()).toEqual(['before@0', 'him@0', 'after@0'])
  })

  it('a 30 s clip before: at its first frame, Play from it', async () => {
    await open({ start: { picks: { before: 'long' }, mute: {} } })
    expect(timer()).toBe('0:00.000 / 0:40.000')
    expect(scrolled()).toBe(0)
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('Play tapped the moment it opens, the clips still being opened: waits, then plays from the very start', async () => {
    held.on = true
    await open({ start: BOTH })
    await tap(host.querySelector('button.tl-play'))
    expect(runs).toHaveLength(0)
    expect(timer()).toBe('0:00.000 / 0:17.000')
    await act(async () => {
      for (const go of held.release.splice(0)) go()
    })
    await act(async () => new Promise((r) => setTimeout(r, 120)))
    expect(runs).toHaveLength(1)
    expect(runs[0].segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)).toEqual(['before@0', 'him@0', 'after@0'])
  })

  it("the angle's clip known only after it opened (read off the phone late): on its first frame", async () => {
    const screen = await open({ initial: [{ start: 2, end: 10 }] })
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:08.000')
    await screen.rerender({ angle: { before: 'hook' } })
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:11.000')
    expect(views()).toEqual([true])
    expect(await playsFrom()).toEqual(['before@0', 'him@2'])
  })

  it("a clip's own timeline (cutsOnly) with clips given: as before, on his first moment", async () => {
    await open({ start: BOTH, cutsOnly: true, initial: [{ start: 2, end: 10 }] })
    expect(atEnd()).toBe(false)
    expect(host.querySelector('.tl-end')).toBeNull()
    expect(timer()).toBe('0:00.000 / 0:08.000')
    expect(await playsFrom()).toEqual(['him@2'])
  })

  it('full screen at once: plays from the very start', async () => {
    await open({ start: BOTH })
    await tap(host.querySelector('.tl-bar-tools button[aria-label="Full screen"]'))
    expect(host.querySelector('section.cuts')!.classList.contains('full')).toBe(true)
    expect(runs[runs.length - 1].segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)).toEqual(['before@0', 'him@0', 'after@0'])
    await tap(host.querySelector('button[aria-label="Close full screen"]'))
    expect(runs[runs.length - 1].stopped).toBe(true)
    expect(host.querySelector('section.cuts')!.classList.contains('full')).toBe(false)
    expect(atEnd()).toBe(true)
  })

  it('from the quick check while the clip before is still being read: at the start, black until its view, then its view', async () => {
    held.on = true
    let give: (b: Blob) => void = () => {}
    const screen = await open({ quick: true, start: BOTH, load: (id) => (id === 'hook' ? new Promise<Blob>((r) => (give = r)) : Promise.resolve(new Blob([id]))) })
    await screen.toTimeline()
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(atEnd()).toBe(true)
    // Only the clip after's view so far, not shown: nothing up yet (his video hidden by .at-end).
    expect(views()).toEqual([false])
    await act(async () => give(new Blob(['hook'], { type: 'video/mp4' })))
    await act(async () => {})
    expect(views()).toEqual([true, false])
    await act(async () => {
      for (const go of held.release.splice(0)) go()
    })
    expect(await playsFrom()).toEqual(['before@0', 'him@0', 'after@0'])
  })

  it('one screen after another (an Edit round): each opens where its own video starts', async () => {
    await open({ start: BOTH })
    expect(timer()).toBe('0:00.000 / 0:17.000')
    await slideNow(8 * 110)
    await open({ initial: [{ start: 2, end: 10 }] })
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:08.000')
    expect(scrolled()).toBe(0)
    await open({ start: { picks: { before: 'tiny' }, mute: {} } })
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:10.400')
  })

  it("at the start: its sound, the clip after's Delete and the + after leave the very start - or go where they always went", async () => {
    await open({ start: BOTH })
    await tap(tile('before'))
    await tap(tool('Sound on'))
    expect(timer()).toBe('0:00.000 / 0:17.000')
    expect(atEnd()).toBe(true)
    await tap(tool('Done'))
    await tap(tile('after'))
    await tap(tool('Delete'))
    expect(timer()).toBe('0:00.000 / 0:13.000')
    expect(atEnd()).toBe(true)
    expect(views()).toEqual([true])
    // The + after: on its first frame, as always.
    await pickVideo(plus('after')!)
    expect(timer()).toBe('0:13.000 / 0:15.500')
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(tile('after')).toBeNull()
    expect(tile('before')).not.toBeNull()
  })

  it('at the start, a phrase tapped in the captions (seek) or played from (playFrom): onto his video there', async () => {
    const control: { current: CutsControl | null } = { current: null }
    await open({ start: BOTH, control })
    await act(async () => control.current!.seek(5))
    await act(async () => new Promise((r) => setTimeout(r, 150)))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:08.000 / 0:17.000')
    await open({ start: BOTH, control })
    await act(async () => control.current!.playFrom(2))
    expect(runs[runs.length - 1].segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)).toEqual(['him@2', 'after@0'])
  })

  it("at the start, the headline's bar tapped: the playhead onto his video, where it comes up", async () => {
    await open({ start: BOTH })
    await tap(host.querySelector('.tl-bar.headline'))
    await act(async () => new Promise((r) => setTimeout(r, 150)))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:03.000 / 0:17.000')
  })
})

describe('a video before picked on the questions page lands after the edit screen opened (Next tapped while it was still "Adding...")', () => {
  it('shows in the timeline editor - on its first frame - and a change to the ends there keeps it', async () => {
    const screen = await open({ quick: true, initial: [{ start: 2, end: 10 }] })
    // The questions page's add lands now: job.day.clips.before set (CampaignApp.setClip).
    await screen.rerender({ start: { picks: { before: 'hook' }, mute: {} } })
    await screen.toTimeline()
    expect(tile('before')).not.toBeNull()
    expect(host.querySelector('section.cuts')!.classList.contains('at-end')).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:11.000')
    // The + after: the ends kept for the video still have the video before.
    await pickVideo(plus('after')!)
    expect(screen.onChange).toHaveBeenLastCalledWith({ picks: { before: 'hook', after: 'new' }, mute: {} })
  })

  it('already in the timeline editor: it comes as one put back by Undo - on its first frame, Play stopped', async () => {
    const screen = await open({ initial: [{ start: 2, end: 10 }] })
    await tap(host.querySelector('button.tl-play'))
    expect(runs[runs.length - 1].stopped).toBe(false)
    await screen.rerender({ start: { picks: { before: 'hook' }, mute: {} } })
    expect(runs[runs.length - 1].stopped).toBe(true)
    expect(tile('before')).not.toBeNull()
    expect(timer()).toBe('0:00.000 / 0:11.000')
  })

  it('Undo of a change made before it came leaves it on', async () => {
    const control: { current: CutsControl | null } = { current: null }
    const screen = await open({ initial: [{ start: 0, end: 4 }, { start: 6, end: 10 }], control })
    // A cut put back ("an um that was a word") before the pick lands.
    await act(async () => control.current!.putBack({ start: 4, end: 6 }))
    expect(timer()).toBe('0:00.000 / 0:10.000')
    await screen.rerender({ start: { picks: { before: 'hook' }, mute: {} } })
    expect(tile('before')).not.toBeNull()
    await tap(host.querySelector('button[aria-label="Undo"]'))
    // The cut is back; the video before stays, and nothing was written over it.
    expect(timer()).toBe('0:00.000 / 0:11.000')
    expect(tile('before')).not.toBeNull()
    expect(screen.onChange).not.toHaveBeenCalled()
  })

  it("once he has changed the ends here, the screen's own stay - what comes back from the video isn't taken for new", async () => {
    const screen = await open({ start: { picks: { before: 'hook' }, mute: {} } })
    await tap(tile('before'))
    await tap(tool('Delete'))
    expect(screen.onChange).toHaveBeenLastCalledWith({ picks: {}, mute: {} })
    // The video's clips as they were a moment ago, drawn once more before the change reaches it.
    await screen.rerender({ start: { picks: { before: 'hook' }, mute: {} } })
    expect(tile('before')).toBeNull()
    expect(screen.onChange).toHaveBeenCalledTimes(1)
  })
})
