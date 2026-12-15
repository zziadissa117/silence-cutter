// What he picks on the video in the edit screen - a picture, a video, his
// words, a sound - opens nothing over the preview or the timeline (his
// report, 2026-12-15: "we don't need the thing that says 'starts at certain
// second, ends at certain second,' just the whole video and the delete
// picture ... so I can actually see the whole preview, and it doesn't block
// the preview at all"): its tools are the toolbar's row, its bar's ends stay
// free to drag.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor } from './CutsEditor'
import type { BankPicture } from './look'
import type { ManualPicture } from './manualPictures'

// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
  URL.createObjectURL = vi.fn(() => 'blob:thing')
  URL.revokeObjectURL = vi.fn()
  // jsdom has no canvas and lays nothing out: letters 10 px wide, a frame 200 x 400.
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
  restore.push(() => {
    HTMLCanvasElement.prototype.getContext = getContext
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
    if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

const PICTURE: ManualPicture = { id: 'p1', source: { kind: 'phone', name: 'logo.png', type: 'image/png' }, at: 2, seconds: 3, position: 'top-right', widthPct: 40 }
const SHORT_VIDEO: ManualPicture = { id: 'v1', source: { kind: 'video', videoId: 'bank-1' }, at: 1, seconds: 4, length: 4, position: 'middle', widthPct: 70 }
const LONG_VIDEO: ManualPicture = { ...SHORT_VIDEO, id: 'v2', length: 30 }
const WORDS: ManualPicture = { id: 'w1', source: { kind: 'text', text: 'link in bio', style: 'box' }, at: 0, seconds: 3, position: 'middle', widthPct: 40, center: { x: 0.5, y: 0.42 } }
const SOUND: ManualPicture = {
  id: 's1',
  source: { kind: 'sound', from: 'effect', ref: 'pop', name: 'Pop', volumeDb: -6 },
  at: 0,
  seconds: 2,
  length: 60,
  position: 'middle',
  widthPct: 0,
}

async function open({
  overlays = [] as ManualPicture[],
  fitScreen = true,
  onPhonePicture,
}: { overlays?: ManualPicture[]; fitScreen?: boolean; onPhonePicture?: (image: Blob) => Promise<BankPicture | null> } = {}) {
  const onDone = vi.fn()
  await act(async () =>
    root.render(
      <CutsEditor
        fitScreen={fitScreen}
        name="take.mov"
        file={null}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        overlays={overlays}
        loadImage={async () => new Blob(['png'], { type: 'image/png' })}
        loadVideo={async () => new Blob(['mp4'], { type: 'video/mp4' })}
        onPhonePicture={onPhonePicture}
        onNamePicture={() => {}}
        onDone={onDone}
        onCancel={() => {}}
      />,
    ),
  )
  await act(async () => {})
  return onDone
}

/** The toolbar's buttons along the bottom, by name. */
const tools = () => [...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())
const section = () => host.querySelector('section.cuts') as HTMLElement
/** Kept as it is now: the cuts editor's Done at the top. */
const kept = (onDone: ReturnType<typeof vi.fn>) => {
  act(() => (host.querySelector('.review-head button[aria-label="Done"]') as HTMLButtonElement).click())
  return onDone.mock.calls.at(-1)![1] as ManualPicture[]
}
const pointer = (target: Element, type: string, x: number, y: number, id = 1) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }) as MouseEvent & { pointerId: number }
  Object.defineProperty(e, 'pointerId', { value: id })
  target.dispatchEvent(e)
}
/** Nothing floats over the timeline, nothing opens under it. */
const nothingOver = () => {
  expect(host.querySelector('.tl-float')).toBeNull()
  expect(host.querySelector('.pic-edit')).toBeNull()
  expect(section().classList.contains('panel-open')).toBe(false)
}

describe('a picture he put on, picked', () => {
  it('has Done, Whole video and Delete in the toolbar - nothing over the preview or the timeline, no Starts / Ends', async () => {
    await open({ overlays: [PICTURE] })
    await tap(host.querySelector('.tl-bar.picture'))
    expect(tools()).toEqual(['Done', 'Whole video', 'Delete'])
    nothingOver()
    expect(host.textContent).not.toMatch(/Starts|Ends|Start here|End here/)
    // The captions' arrow steps aside while it is picked.
    expect(section().classList.contains('picked')).toBe(true)
    await tap(tool('Done'))
    expect(tools()).toEqual(['Overlay', 'Sound'])
    expect(section().classList.contains('picked')).toBe(false)
  })

  it("keeps its bar's ends free to drag while it is picked", async () => {
    const onDone = await open({ overlays: [PICTURE] })
    await tap(host.querySelector('.tl-bar.picture'))
    const end = host.querySelector('.tl-bar.picture.on .tl-bar-end.end')!
    expect(end).not.toBeNull()
    // A timeline 1000 px wide: the finger far from its edges, where it would slide by itself.
    ;(host.querySelector('.cuts-strip') as HTMLElement).getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 200, right: 1000, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    await act(async () => pointer(end, 'pointerdown', 300, 10))
    await act(async () => pointer(end, 'pointermove', 330, 10))
    await act(async () => pointer(end, 'pointermove', 355, 10))
    await act(async () => pointer(end, 'pointerup', 355, 10))
    // 110 px a second: 55 px more is half a second longer.
    expect(kept(onDone)[0]).toMatchObject({ at: 2, seconds: 3.5 })
  })

  it('works the same where the screen scrolls (the editor without captions): no box under the toolbar', async () => {
    await open({ overlays: [PICTURE], fitScreen: false })
    await tap(host.querySelector('.tl-bar.picture'))
    expect(tools()).toEqual(['Done', 'Whole video', 'Delete'])
    nothingOver()
  })
})

describe('a video he put on, picked', () => {
  it('has Done, its sound and Delete - Whole video only when it is long enough to cover it', async () => {
    const onDone = await open({ overlays: [SHORT_VIDEO, LONG_VIDEO] })
    const bars = host.querySelectorAll('.tl-bar.video')
    await tap(bars[0])
    expect(tools()).toEqual(['Done', 'Muted', 'Delete'])
    nothingOver()
    await tap(tool('Muted'))
    expect(tools()).toEqual(['Done', 'Sound on', 'Delete'])
    expect(tool('Sound on').classList.contains('on')).toBe(true)
    await tap(host.querySelectorAll('.tl-bar.video')[1])
    expect(tools()).toEqual(['Done', 'Muted', 'Whole video', 'Delete'])
    await tap(tool('Whole video'))
    const videos = kept(onDone)
    expect(videos.find((v) => v.id === 'v1')?.withSound).toBe(true)
    expect(videos.find((v) => v.id === 'v2')).toMatchObject({ at: 0, seconds: 10 })
  })
})

describe('a sound he put on, picked', () => {
  it('has Done, Volume, Whole video and Delete; Volume is a slider in the toolbar row, behind a Back', async () => {
    const onDone = await open({ overlays: [SOUND] })
    await tap(host.querySelector('.tl-bar.sound'))
    expect(tools()).toEqual(['Done', 'Volume', 'Whole video', 'Delete'])
    nothingOver()
    await tap(tool('Volume'))
    expect(tools()).toEqual(['Back'])
    expect(host.querySelector('nav.tl-tools')?.getAttribute('aria-label')).toBe('Volume')
    const slider = host.querySelector('nav.tl-tools input[aria-label="How loud the sound is"]') as HTMLInputElement
    expect(slider.value).toBe('-6')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '3')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('nav.tl-tools output')?.textContent).toBe('+3 dB')
    nothingOver()
    await tap(tool('Back'))
    expect(tools()).toEqual(['Done', 'Volume', 'Whole video', 'Delete'])
    const [sound] = kept(onDone)
    expect(sound.source).toMatchObject({ kind: 'sound', volumeDb: 3 })
  })

  it("closes its Volume when it is let go: the next thing picked shows its own tools", async () => {
    await open({ overlays: [SOUND, PICTURE] })
    await tap(host.querySelector('.tl-bar.sound'))
    await tap(tool('Volume'))
    await tap(host.querySelector('.tl-bar.picture'))
    expect(tools()).toEqual(['Done', 'Whole video', 'Delete'])
    await tap(host.querySelector('.tl-bar.sound'))
    expect(tools()).toEqual(['Done', 'Volume', 'Whole video', 'Delete'])
  })
})

describe('his words, picked', () => {
  const box = () => host.querySelector('.review-frame textarea.headline-typing[aria-label="Your words"]') as HTMLTextAreaElement | null
  const hold = () => host.querySelector('.cuts-text-hold[aria-label^="Your words"]') as HTMLElement

  it('are typed right on the video with Edit, their words in the box, the keyboard up; a tap off it is done, not Play', async () => {
    await open({ overlays: [WORDS] })
    await tap(host.querySelector('.tl-bar.words'))
    expect(tools()).toEqual(['Done', 'Edit', 'Style', 'Whole video', 'Delete'])
    nothingOver()
    await tap(tool('Edit'))
    expect(box()?.value).toBe('link in bio')
    expect(document.activeElement).toBe(box())
    expect(tools()).toEqual(['Done'])
    // While he types, the box shows them: nothing drawn under it to take hold of.
    expect(host.querySelector('.cuts-text-hold[aria-label^="Your words"]')).toBeNull()
    await tap(host.querySelector('.review-frame'))
    expect(box()).toBeNull()
    expect(host.querySelector('button[aria-label="Pause"]')).toBeNull()
    expect(tools()).toEqual(['Done', 'Edit', 'Style', 'Whole video', 'Delete'])
  })

  it('a second tap on them, without dragging, is their Edit - as for the headline', async () => {
    await open({ overlays: [WORDS] })
    await act(async () => pointer(hold(), 'pointerdown', 100, 168))
    await act(async () => pointer(hold(), 'pointerup', 100, 168))
    await tap(hold())
    expect(box()).toBeNull()
    await act(async () => pointer(hold(), 'pointerdown', 100, 168))
    await act(async () => pointer(hold(), 'pointerup', 100, 168))
    await tap(hold())
    expect(box()?.value).toBe('link in bio')
  })

  it('emptied while typing, they go when he is done', async () => {
    const onDone = await open({ overlays: [WORDS] })
    await tap(host.querySelector('.tl-bar.words'))
    await tap(tool('Edit'))
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box()!, '')
      box()!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => box()!.blur())
    expect(tools()).toEqual(['Overlay', 'Sound'])
    expect(kept(onDone)).toEqual([])
  })
})

describe("a new picture's name", () => {
  it('is asked in the toolbar row, over nothing; Later brings its tools back', async () => {
    const picture: BankPicture = { id: 'bank-9', words: [], position: 'middle', widthPct: 40, seconds: 3, campaignId: 'c1' } as unknown as BankPicture
    await open({ onPhonePicture: async () => picture })
    await tap(tool('Overlay'))
    const input = host.querySelector('.pic-picker input[type=file]') as HTMLInputElement
    const file = new File(['png'], 'logo.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => {})
    const card = host.querySelector('nav.tl-tools .tl-float.in-row .pic-name-card')
    expect(card).not.toBeNull()
    expect(host.querySelector('nav.tl-tools')?.getAttribute('aria-label')).toBe('Name it')
    expect(host.querySelector('.tl-float:not(.in-row)')).toBeNull()
    expect(section().classList.contains('panel-open')).toBe(false)
    await tap([...card!.querySelectorAll('button')].find((b) => b.textContent === 'Later')!)
    expect(tools()).toEqual(['Done', 'Whole video', 'Delete'])
  })
})

describe('a thing just put on', () => {
  /** The playhead taken to `seconds` by his finger on the timeline (110 px a second). */
  const scrollTo = async (seconds: number) => {
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = seconds * 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await act(async () => new Promise((r) => setTimeout(r, 200)))
  }
  const putOnPhonePicture = async () => {
    await tap(tool('Overlay'))
    const input = host.querySelector('.pic-picker input[type=file]') as HTMLInputElement
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['png'], 'logo.png', { type: 'image/png' })] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => {})
  }

  it('stays on the video when he taps Done, the playhead between two hundredths (it started after the playhead)', async () => {
    const onDone = await open()
    await scrollTo(6.006)
    expect(host.querySelector('.cuts-timer')!.textContent).toMatch(/^0:06\.006/)
    await putOnPhonePicture()
    expect(host.querySelectorAll('img.cuts-pic-preview')).toHaveLength(1)
    await tap(tool('Done'))
    expect(host.querySelectorAll('img.cuts-pic-preview')).toHaveLength(1)
    // Kept from the playhead's hundredth, never after it.
    expect(kept(onDone)[0].at).toBe(6)
  })

  it('deleted and brought back by Undo keeps its file from the phone: it is still in the finished video', async () => {
    const onDone = await open()
    await putOnPhonePicture()
    await tap(tool('Delete'))
    expect(host.querySelectorAll('.tl-bar.picture')).toHaveLength(0)
    await tap(host.querySelector('button[aria-label="Undo"]'))
    const [picture] = kept(onDone)
    const files = onDone.mock.calls.at(-1)![2] as Map<string, Blob>
    expect(picture.source).toMatchObject({ kind: 'phone', name: 'logo.png' })
    expect(files.get(picture.id)).toBeInstanceOf(Blob)
  })

  it('taken away by Undo is no longer picked: the tools and the captions\' arrow come back', async () => {
    await open()
    await putOnPhonePicture()
    expect(tools()).toEqual(['Done', 'Whole video', 'Delete'])
    expect(section().classList.contains('picked')).toBe(true)
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(host.querySelectorAll('.tl-bar.picture')).toHaveLength(0)
    expect(tools()).toEqual(['Overlay', 'Sound'])
    expect(section().classList.contains('picked')).toBe(false)
    // Redo puts it back, not picked.
    await tap(host.querySelector('button[aria-label="Redo"]'))
    expect(host.querySelectorAll('.tl-bar.picture')).toHaveLength(1)
    expect(tools()).toEqual(['Overlay', 'Sound'])
  })
})

describe("his words' look", () => {
  it('is a step of its own: Undo puts the look back and keeps the words', async () => {
    const onDone = await open({ overlays: [WORDS] })
    await tap(host.querySelector('.tl-bar.words'))
    await tap(tool('Style'))
    expect(tools()).toEqual(['Back', 'White box', 'Outline', 'Snapchat'])
    await tap(tool('Snapchat'))
    expect(tool('Snapchat').classList.contains('on')).toBe(true)
    // The look he already has: nothing to undo.
    await tap(tool('Snapchat'))
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(tool('White box').classList.contains('on')).toBe(true)
    expect(host.querySelector('button[aria-label="Undo"]')?.hasAttribute('disabled')).toBe(true)
    const [words] = kept(onDone)
    expect(words.source).toMatchObject({ kind: 'text', text: 'link in bio', style: 'box' })
  })
})
