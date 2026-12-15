// The edit screen as TikTok's editor: the headline on the video to drag and
// size, words of his own (Overlay -> Words), and a picture or video over him
// (Overlay) - each kept on the video when he is done.

import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor, overlayRows } from './CutsEditor'
import type { HeadlinePlace } from './look'
import type { ManualPicture } from './manualPictures'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []

/** jsdom has no canvas and lays nothing out: a canvas that measures every
 *  letter 10 px wide, and a frame 200 x 400. */
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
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

const headlineLook = { text: 'wait for it', position: 'top', style: 'outline', size: 'medium' } as const

async function open({ overlays = [] as ManualPicture[], place = null as HeadlinePlace | null } = {}) {
  const onDone = vi.fn()
  const onPlace = vi.fn()
  await act(async () =>
    root.render(
      <CutsEditor
        name="take.mov"
        file={null}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        overlays={overlays}
        videoBank={[{ id: 'v1', name: 'Screen recording', seconds: 7, loadStill: async () => null }]}
        loadVideo={async () => new Blob(['mp4'], { type: 'video/mp4' })}
        headline={{ look: headlineLook, seconds: 4, place, onPlace }}
        onDone={onDone}
        onCancel={() => {}}
      />,
    ),
  )
  await act(async () => {})
  return { onDone, onPlace }
}

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label) as HTMLButtonElement
/** The toolbar's buttons along the bottom, by name. */
const toolbar = () => [...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const set = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const done = (onDone: ReturnType<typeof vi.fn>) => {
  act(() => button('Done').click())
  return onDone.mock.calls.at(-1)![1] as ManualPicture[]
}
/** Overlay's first choice, Words: his own words put on at the playhead (no
 *  Text tile since 2026-12-15). */
const addWords = async () => {
  await act(async () => button('Overlay').click())
  const words = [...host.querySelectorAll('.pic-picker .pic-cell')].find((c) => c.textContent?.includes('Words')) as HTMLButtonElement
  await act(async () => words.click())
}
const pointer = (target: Element, type: string, x: number, y: number, id = 1) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }) as MouseEvent & { pointerId: number }
  Object.defineProperty(e, 'pointerId', { value: id })
  target.dispatchEvent(e)
}

describe('words of his own', () => {
  it('go on at the playhead in the middle, in the headline look, typed right on the video', async () => {
    const { onDone } = await open()
    await addWords()
    // Typed where they are, as the headline is - no box over the timeline
    // (his report, 2026-12-15).
    const box = host.querySelector('.review-frame textarea.headline-typing[aria-label="Your words"]') as HTMLTextAreaElement
    expect(box).not.toBeNull()
    expect(document.activeElement).toBe(box)
    expect(box.placeholder).toBe('Type your words')
    expect(host.querySelector('.tl-float')).toBeNull()
    expect(toolbar()).toEqual(['Done'])
    await act(async () => set(box, 'link in bio'))
    // The keyboard put away: their tools, and drawn where they will be - a
    // box over them to take hold of.
    await act(async () => box.blur())
    expect(toolbar()).toEqual(['Done', 'Edit', 'Style', 'Whole video', 'Delete'])
    expect(host.querySelector('.cuts-text-hold[aria-label^="Your words"]')).not.toBeNull()
    // Their look: the toolbar's row turns into Back and the three looks.
    await act(async () => tool('Style').click())
    expect(toolbar()).toEqual(['Back', 'White box', 'Outline', 'Snapchat'])
    expect(tool('Outline').classList.contains('on')).toBe(true)
    await act(async () => tool('Snapchat').click())
    expect(tool('Snapchat').classList.contains('on')).toBe(true)
    await act(async () => tool('Back').click())
    expect(toolbar()).toEqual(['Done', 'Edit', 'Style', 'Whole video', 'Delete'])
    await act(async () => tool('Done').click())
    const [words] = done(onDone)
    expect(words.source).toEqual({ kind: 'text', text: 'link in bio', style: 'snap' })
    expect(words.center).toEqual({ x: 0.5, y: 0.42 })
    expect(words.at).toBe(0)
  })

  it('are dropped when nothing was typed in them', async () => {
    const { onDone } = await open()
    await addWords()
    await act(async () => tool('Done').click())
    expect(done(onDone)).toEqual([])
  })

  it('are dragged and pinched like a picture', async () => {
    const words: ManualPicture = { id: 't1', source: { kind: 'text', text: 'hi', style: 'box' }, at: 0, seconds: 3, position: 'middle', widthPct: 40, center: { x: 0.5, y: 0.42 } }
    const { onDone } = await open({ overlays: [words] })
    const frame = host.querySelector('.review-frame') as HTMLElement
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    const hold = host.querySelector('.cuts-text-hold[aria-label^="Your words"]')!
    await act(async () => pointer(hold, 'pointerdown', 100, 100))
    await act(async () => pointer(hold, 'pointermove', 140, 180))
    await act(async () => pointer(hold, 'pointerup', 140, 180))
    const [moved] = done(onDone)
    expect(moved.center!.x).toBeCloseTo(0.7, 2)
    expect(moved.center!.y).toBeCloseTo(0.62, 2)
  })
})

describe('the headline on the video', () => {
  it('is dragged where he wants it, kept once the finger lets go', async () => {
    const { onPlace } = await open()
    const frame = host.querySelector('.review-frame') as HTMLElement
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    const hold = host.querySelector('.cuts-text-hold[aria-label^="The headline"]')!
    expect(hold).not.toBeNull()
    await act(async () => pointer(hold, 'pointerdown', 100, 80))
    expect(onPlace).not.toHaveBeenCalled()
    await act(async () => pointer(hold, 'pointermove', 100, 280))
    await act(async () => pointer(hold, 'pointerup', 100, 280))
    expect(onPlace).toHaveBeenCalledTimes(1)
    const place = onPlace.mock.calls[0][0] as HeadlinePlace
    expect(place.x).toBeCloseTo(0.5, 2)
    expect(place.y).toBeGreaterThan(0.6)
    expect(place.scale).toBe(1)
  })

  it('tapped, opens no box over the timeline (his report, 2026-12-15): sized by pinching it, Put back in the toolbar', async () => {
    const { onPlace } = await open({ place: { x: 0.5, y: 0.7, scale: 1 } })
    // Its bar on the timeline picks it (no Headline tile since 2026-12-15).
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    expect(host.querySelector('.pic-edit')).toBeNull()
    expect(host.querySelector('[aria-label="How big the headline is"]')).toBeNull()
    const tools = () => [...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))
    expect(tools()).toEqual(['Done', 'Put back'])
    // Two fingers on the video, spread apart: bigger.
    const frame = host.querySelector('.review-frame') as HTMLElement
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    const hold = host.querySelector('.cuts-text-hold[aria-label^="The headline"]')!
    await act(async () => pointer(hold, 'pointerdown', 90, 280, 1))
    await act(async () => pointer(frame, 'pointerdown', 110, 280, 2))
    await act(async () => pointer(frame, 'pointermove', 130, 280, 2))
    await act(async () => pointer(frame, 'pointerup', 130, 280, 2))
    await act(async () => pointer(hold, 'pointerup', 90, 280, 1))
    const place = onPlace.mock.calls.at(-1)![0] as HeadlinePlace
    expect(place.scale).toBeGreaterThan(1.5)
    expect(place.y).toBeCloseTo(0.7, 2)
    await act(async () => button('Put back').click())
    expect(onPlace).toHaveBeenLastCalledWith(null)
    expect(tools()).toEqual(['Done'])
  })

  it("keeps its bar's end free to drag while it is picked: longer, kept when the finger lets go", async () => {
    const onSeconds = vi.fn()
    await act(async () =>
      root.render(
        <CutsEditor
          name="take.mov"
          file={null}
          duration={10}
          initial={[{ start: 0, end: 10 }]}
          words={[]}
          headline={{ look: headlineLook, seconds: 4, place: null, onPlace: () => {}, onSeconds }}
          onDone={() => {}}
          onCancel={() => {}}
          fitScreen
        />,
      ),
    )
    await act(async () => {})
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    // Nothing floats over the timeline; its end's arrow is there to take hold of.
    expect(host.querySelector('.tl-float')).toBeNull()
    const end = host.querySelector('.tl-bar.headline.on .tl-bar-end.end')!
    expect(end).not.toBeNull()
    // A timeline 1000 px wide: the finger far from its edges, where it would slide by itself.
    ;(host.querySelector('.cuts-strip') as HTMLElement).getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 200, right: 1000, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    await act(async () => pointer(end, 'pointerdown', 440, 10))
    await act(async () => pointer(end, 'pointermove', 480, 10))
    await act(async () => pointer(end, 'pointermove', 550, 10))
    await act(async () => pointer(end, 'pointerup', 550, 10))
    // 110 px a second at first: 110 px more is a second longer.
    expect(onSeconds).toHaveBeenCalledWith(5)
  })
})

describe('the headline typed right on the video (his ask, 2026-12-15)', () => {
  /** The page around it: the headline's words kept as he types them. */
  function Page({ onText, onTextDone, start = 'wait for it' }: { onText: (text: string) => void; onTextDone: () => void; start?: string }) {
    const [text, setText] = useState(start)
    return (
      <CutsEditor
        name="take.mov"
        file={null}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        headline={{
          look: { ...headlineLook, text },
          seconds: 4,
          place: null,
          onPlace: () => {},
          onText: (next) => {
            onText(next)
            setText(next)
          },
          onTextDone,
        }}
        onDone={() => {}}
        onCancel={() => {}}
      />
    )
  }
  const mount = async (start?: string) => {
    const onText = vi.fn()
    const onTextDone = vi.fn()
    await act(async () => root.render(<Page onText={onText} onTextDone={onTextDone} start={start} />))
    await act(async () => {})
    return { onText, onTextDone }
  }
  const hold = () => host.querySelector('.cuts-text-hold[aria-label^="The headline"]') as HTMLElement | null
  const typing = () => host.querySelector('textarea.headline-typing') as HTMLTextAreaElement | null
  const tools = () => [...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))

  it('tapped: Done and Edit; Edit opens a box over it with its words, the keyboard up', async () => {
    const { onText, onTextDone } = await mount()
    await act(async () => pointer(hold()!, 'pointerdown', 100, 80))
    await act(async () => pointer(hold()!, 'pointerup', 100, 80))
    expect(tools()).toEqual(['Done', 'Edit'])
    await act(async () => button('Edit').click())
    const box = typing()!
    expect(box).not.toBeNull()
    expect(box.closest('.review-frame')).not.toBeNull()
    expect(box.value).toBe('wait for it')
    expect(box.maxLength).toBe(80)
    expect(document.activeElement).toBe(box)
    // While he types, the box shows the words - no hold box over the drawn ones.
    expect(hold()).toBeNull()
    expect(tools()).toEqual(['Done'])
    await act(async () => set(box, 'wait for it\nreally'))
    expect(onText).toHaveBeenLastCalledWith('wait for it\nreally')
    expect(typing()!.value).toBe('wait for it\nreally')
    expect(onTextDone).not.toHaveBeenCalled()
    // The toolbar's Done: kept once, drawn on the video again.
    await act(async () => (host.querySelector('nav.tl-tools button[aria-label="Done"]') as HTMLButtonElement).click())
    expect(typing()).toBeNull()
    expect(onTextDone).toHaveBeenCalledTimes(1)
  })

  it('a tap off the box (on the video) is done typing - kept, and not a tap to play', async () => {
    const { onTextDone } = await mount()
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    await act(async () => button('Edit').click())
    await act(async () => (host.querySelector('.review-frame') as HTMLElement).click())
    expect(typing()).toBeNull()
    expect(onTextDone).toHaveBeenCalledTimes(1)
    expect(button('Pause')).toBeUndefined()
    // Still picked, its words drawn again.
    expect(tools()).toEqual(['Done', 'Edit'])
    expect(hold()).not.toBeNull()
  })

  it('a second tap on the picked headline, without dragging it, is its Edit', async () => {
    await mount()
    await act(async () => pointer(hold()!, 'pointerdown', 100, 80))
    await act(async () => pointer(hold()!, 'pointerup', 100, 80))
    await act(async () => hold()!.click())
    expect(typing()).toBeNull()
    await act(async () => pointer(hold()!, 'pointerdown', 100, 80))
    await act(async () => pointer(hold()!, 'pointerup', 100, 80))
    await act(async () => hold()!.click())
    expect(typing()).not.toBeNull()
  })

  it('keeps its box while he empties it, and an empty headline is left unpicked', async () => {
    const { onText, onTextDone } = await mount()
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    await act(async () => button('Edit').click())
    await act(async () => set(typing()!, ''))
    expect(onText).toHaveBeenLastCalledWith('')
    expect(typing()).not.toBeNull()
    await act(async () => set(typing()!, 'new'))
    expect(typing()!.value).toBe('new')
    await act(async () => set(typing()!, ''))
    // The keyboard put away.
    await act(async () => typing()!.blur())
    expect(onTextDone).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.tl-bar.headline')).toBeNull()
    expect(tools()).not.toContain('Edit')
  })

  it('its bar, tapped with the playhead past its seconds, takes the playhead to its start and picks it', async () => {
    await mount()
    const strip = host.querySelector('.cuts-strip') as HTMLElement
    strip.scrollLeft = 6 * 110
    await act(async () => strip.dispatchEvent(new Event('scroll')))
    await act(async () => new Promise((r) => setTimeout(r, 200)))
    expect(host.querySelector('.cuts-timer')!.textContent).toMatch(/^0:06/)
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    await act(async () => new Promise((r) => setTimeout(r, 50)))
    expect(host.querySelector('.cuts-timer')!.textContent).toMatch(/^0:00\.000/)
    expect(tools()).toEqual(['Done', 'Edit'])
  })

  it('can not be typed where the page gives no way to keep it', async () => {
    await open()
    await act(async () => (host.querySelector('.tl-bar.headline') as HTMLElement).click())
    expect(tools()).toEqual(['Done'])
  })
})

describe('an overlay', () => {
  it('can be a video from the video bank, up for its own length, muted', async () => {
    const { onDone } = await open()
    await act(async () => button('Overlay').click())
    expect(host.querySelector('.pic-picker')?.textContent).toContain('A photo or video from my phone')
    const cell = [...host.querySelectorAll('.pic-cell')].find((c) => c.textContent?.includes('Screen recording')) as HTMLButtonElement
    await act(async () => cell.click())
    await act(async () => {})
    // Its tools in the toolbar's row - nothing over the video or the timeline,
    // no Starts / Ends; 7 s of a 10 s video: no Whole video.
    expect(host.querySelector('.tl-float, .pic-edit')).toBeNull()
    expect(toolbar()).toEqual(['Done', 'Muted', 'Delete'])
    expect(host.textContent).not.toMatch(/Starts|Ends/)
    expect((host.querySelector('video.cuts-video-preview') as HTMLVideoElement).muted).toBe(true)
    await act(async () => tool('Done').click())
    const [video] = done(onDone)
    expect(video.source).toEqual({ kind: 'video', videoId: 'v1' })
    expect(video).toMatchObject({ seconds: 7, length: 7, position: 'middle', widthPct: 70 })
    expect(video.withSound).toBeUndefined()
  })

  it("can have its own sound turned on (his ask, 2026-12-05), muted until then", async () => {
    const { onDone } = await open()
    await act(async () => button('Overlay').click())
    const cell = [...host.querySelectorAll('.pic-cell')].find((c) => c.textContent?.includes('Screen recording')) as HTMLButtonElement
    await act(async () => cell.click())
    await act(async () => {})
    await act(async () => (host.querySelector('[aria-label="Muted"]') as HTMLButtonElement).click())
    expect(host.querySelector('[aria-label="Sound on"]')).not.toBeNull()
    expect((host.querySelector('video.cuts-video-preview') as HTMLVideoElement).muted).toBe(false)
    await act(async () => tool('Done').click())
    const [video] = done(onDone)
    expect(video.withSound).toBe(true)
  })
})

describe('the timeline', () => {
  it('gives things up at the same time rows of their own', () => {
    const { row, rows } = overlayRows([
      { id: 'a', at: 0, seconds: 3 },
      { id: 'b', at: 1, seconds: 3 },
      { id: 'c', at: 3, seconds: 1 },
      { id: 'd', at: 4, seconds: 1 },
    ])
    expect(rows).toBe(2)
    expect(['a', 'b', 'c', 'd'].map((id) => row.get(id))).toEqual([0, 1, 0, 0])
  })
})

describe("a clip's Speed (his pick with Split and Delete)", () => {
  it('sets the tapped clip faster or slower: shorter on the timeline, kept when he is done, undone with Undo', async () => {
    const { onDone } = await open()
    await act(async () => (host.querySelector('.tl-clip') as HTMLElement).click())
    await act(async () => button('Speed').click())
    const two = [...host.querySelectorAll('.tl-speeds button')].find((b) => b.textContent === '2×') as HTMLButtonElement
    await act(async () => two.click())
    expect(two.getAttribute('aria-checked')).toBe('true')
    // 10 s at 2x: 5 s on the clock, and a badge on the clip.
    expect(host.textContent).toContain('/ 0:05.000')
    expect(host.querySelector('.tl-speed')?.textContent).toBe('2×')
    await act(async () => button('Done').click())
    expect(onDone.mock.calls[0][0]).toEqual([{ start: 0, end: 10, speed: 2 }])
    await act(async () => button('Undo').click())
    expect(host.textContent).toContain('/ 0:10.000')
  })
})
