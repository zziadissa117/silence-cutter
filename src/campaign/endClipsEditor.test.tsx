// "Add a video before / after" on the edit screen's timeline (his ask,
// 2026-12-15: "A + button on a white square at the very start of the first
// clip on the timeline, and the same + button at the very end of the whole
// timeline. Tapping the start + adds a video from my phone before the video;
// the end + adds one after. Instantly, right from the timeline ... It can be
// removed like anything else on the timeline").

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ClipInfo } from './clips'
import { CutsEditor, type EndClips } from './CutsEditor'
import type { EndState } from './endClips'
import type { PlaySegment } from './playClock'

// A pretend Cutter's Play: the clips joined on ready at once, the segments
// it is asked to play kept, nothing drawn.
const { runs, joins, held } = vi.hoisted(() => ({
  runs: [] as { segs: PlaySegment[]; stopped: boolean }[],
  joins: new Map<string, Blob | null>(),
  // Opening a video joined on held until released (a slow phone, a big file).
  held: { on: false, release: [] as (() => void)[] },
}))
vi.mock('./previewPlayer', () => {
  class PreviewPlayer {
    static async open() {
      return new PreviewPlayer()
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
      return null
    }
    play(segs: PlaySegment[]) {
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

beforeEach(() => {
  runs.length = 0
  joins.clear()
  held.on = false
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
  const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : () => {}),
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

/** The edit screen's timeline editor over a 10 s take kept whole, with the
 *  videos joined on given. */
async function open({
  start = { picks: {}, mute: {} } as EndState,
  angle = {} as EndClips['angle'],
  quick = false,
  cutsOnly = false,
  withEnds = true,
  approve,
}: { start?: EndState; angle?: EndClips['angle']; quick?: boolean; cutsOnly?: boolean; withEnds?: boolean; approve?: { label: string; onApprove: () => void } } = {}) {
  const onChange = vi.fn<(state: EndState) => void>()
  const add = vi.fn(async (file: File) => {
    void file
    return NEW
  })
  const ends: EndClips = {
    start,
    angle,
    all: [HOOK, SHOWCASE, TINY],
    load: async (id) => new Blob([id], { type: 'video/mp4' }),
    add,
    onChange,
  }
  await act(async () =>
    root.render(
      <CutsEditor
        key={++opened}
        fitScreen
        quick={quick}
        cutsOnly={cutsOnly}
        name="take.mov"
        file={new Blob(['mp4'], { type: 'video/mp4' })}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        headline={{ look: { text: 'My headline', position: 'top', style: 'box', size: 'medium' }, seconds: 3, place: null, onPlace: () => {} }}
        onDone={() => {}}
        onCancel={() => {}}
        ends={withEnds ? ends : undefined}
        approve={approve}
      />,
    ),
  )
  // The pretend player opened; the clips' files read.
  await act(async () => {})
  await act(async () => {})
  return { onChange, add }
}

const plus = (place: 'before' | 'after') => host.querySelector(`input[aria-label="Add a video ${place}"]`) as HTMLInputElement | null
const tile = (place: 'before' | 'after') => host.querySelector(`.tl-end.${place}`) as HTMLElement | null
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())
const timer = () => host.querySelector('.cuts-timer')?.textContent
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
    // The playhead on his first moment, the whole timeline 3 + 10 + 4 s.
    expect(timer()).toBe('0:03.000 / 0:17.000')
  })

  it('Play runs through them: the clip before from where the playhead is in it, him, the clip after', async () => {
    await open({ start: { picks: { before: 'hook', after: 'showcase' }, mute: { after: true } } })
    // From his first moment: him, then the clip after (muted).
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
