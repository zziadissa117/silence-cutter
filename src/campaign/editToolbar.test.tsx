// The edit screen's toolbar, made simpler (his ask, 2026-12-15): no Text,
// Captions or Headline tiles - his words are in Overlay, the captions behind
// the up arrow, the headline tapped on the video - Pop-in and Zooms under
// Extra edits, and one panel open at a time.

import { act, useState, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor } from './CutsEditor'
import type { CutCheck } from './noiseCuts'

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

type Switch = { on: boolean; onChange: (on: boolean) => void }

type Grip = NonNullable<ComponentProps<typeof CutsEditor>['captionGrip']>

async function open({
  pops,
  zooms,
  checks,
  cutsOnly = false,
  fitScreen = false,
  quick = false,
  approve,
  captionGrip,
}: { pops?: Switch; zooms?: Switch; checks?: CutCheck[]; cutsOnly?: boolean; fitScreen?: boolean; quick?: boolean; approve?: { label: string; onApprove: () => void }; captionGrip?: Grip } = {}) {
  await act(async () =>
    root.render(
      <CutsEditor
        fitScreen={fitScreen}
        quick={quick}
        approve={approve}
        captionGrip={captionGrip}
        name="take.mov"
        file={null}
        duration={10}
        initial={[
          { start: 0, end: 4 },
          { start: 5, end: 10 },
        ]}
        words={[]}
        checks={checks}
        headline={{ look: { text: 'wait for it', position: 'top', style: 'outline', size: 'medium' }, seconds: 3, place: null, onPlace: () => {} }}
        pops={pops}
        zooms={zooms}
        cutsOnly={cutsOnly}
        onDone={() => {}}
        onCancel={() => {}}
      />,
    ),
  )
  await act(async () => {})
}

/** The toolbar's tiles, by name. */
const tools = () => [...host.querySelectorAll('nav.tl-tools button')].map((b) => b.getAttribute('aria-label'))
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())
const overlayPicker = () => host.querySelector('.pic-picker:not(.sound-picker)')
const soundPicker = () => host.querySelector('.sound-picker')
const on = () => ({ on: true, onChange: vi.fn() })

describe('the toolbar, nothing tapped', () => {
  it('is Overlay, Sound and Extra edits - no Text, Captions, Pop-in, Zooms or Headline tiles', async () => {
    await open({ pops: on(), zooms: on() })
    expect(tools()).toEqual(['Overlay', 'Sound', 'Extra edits'])
  })

  it('keeps Check N when there are sounds to check', async () => {
    await open({ pops: on(), zooms: on(), checks: [{ start: 2, end: 2.5, kind: 'long-sound', cut: false }] })
    expect(tools()).toEqual(['Overlay', 'Sound', 'Extra edits', 'Check 1'])
  })

  it('has no Extra edits where there are no pop-ins or zooms to switch', async () => {
    await open()
    expect(tools()).toEqual(['Overlay', 'Sound'])
  })

  it('has only its hint on a batch clip (cuts only)', async () => {
    await open({ cutsOnly: true })
    expect(tools()).toEqual([])
    expect(host.querySelector('.tl-cuts-only')).not.toBeNull()
  })
})

describe('Extra edits', () => {
  it('turns the row into Back, Pop-in and Zooms, each switched there', async () => {
    const pops = on()
    const zooms = on()
    await open({ pops, zooms })
    await tap(tool('Extra edits'))
    expect(tools()).toEqual(['Back', 'Pop-in on', 'Zooms on'])
    expect(host.querySelector('nav.tl-tools')?.getAttribute('aria-label')).toBe('Extra edits')
    await tap(tool('Pop-in on'))
    expect(pops.onChange).toHaveBeenCalledWith(false)
    await tap(tool('Zooms on'))
    expect(zooms.onChange).toHaveBeenCalledWith(false)
    await tap(tool('Back'))
    expect(tools()).toEqual(['Overlay', 'Sound', 'Extra edits'])
  })

  it('shows what is off', async () => {
    await open({ pops: { on: false, onChange: () => {} }, zooms: on() })
    await tap(tool('Extra edits'))
    expect(tools()).toEqual(['Back', 'Pop-in off', 'Zooms on'])
  })

  it('has only the one that is there', async () => {
    await open({ zooms: on() })
    await tap(tool('Extra edits'))
    expect(tools()).toEqual(['Back', 'Zooms on'])
  })

  it('closes an open picker, and goes when a clip is tapped', async () => {
    await open({ pops: on(), zooms: on() })
    await tap(tool('Overlay'))
    expect(overlayPicker()).not.toBeNull()
    await tap(tool('Extra edits'))
    expect(overlayPicker()).toBeNull()
    await tap(host.querySelector('.tl-clip'))
    expect(tools()).toEqual(['Back', 'Split', 'Delete', 'Speed'])
    await tap(tool('Back'))
    expect(tools()).toEqual(['Overlay', 'Sound', 'Extra edits'])
  })
})

describe('Overlay', () => {
  it('offers Words first, next to the pictures and videos', async () => {
    await open()
    await tap(tool('Overlay'))
    const first = overlayPicker()!.querySelector('.pic-cell')!
    expect(first.textContent).toContain('Words')
    await tap(first)
    // His words on at the playhead, their box ready to type in; the picker shut.
    expect(overlayPicker()).toBeNull()
    const box = host.querySelector('.pic-edit textarea[aria-label="Your words"]')
    expect(box).not.toBeNull()
    expect(document.activeElement).toBe(box)
    expect(tools()).toEqual(['Done', 'Delete'])
  })
})

describe('one panel at a time (his ask, 2026-12-15)', () => {
  it('opening Sound closes Overlay, and the other way round', async () => {
    await open({ pops: on(), zooms: on() })
    await tap(tool('Sound'))
    expect(soundPicker()).not.toBeNull()
    expect(overlayPicker()).toBeNull()
    await tap(tool('Overlay'))
    expect(overlayPicker()).not.toBeNull()
    expect(soundPicker()).toBeNull()
    await tap(tool('Sound'))
    expect(soundPicker()).not.toBeNull()
    expect(overlayPicker()).toBeNull()
    // The same tile again closes it.
    await tap(tool('Sound'))
    expect(soundPicker()).toBeNull()
  })

  it('a clip or a bar tapped closes the open picker: its own tools come up, as in TikTok', async () => {
    await open()
    await tap(tool('Overlay'))
    await tap(host.querySelector('.tl-clip'))
    expect(overlayPicker()).toBeNull()
    await tap(tool('Back'))
    expect(overlayPicker()).toBeNull()
    await tap(tool('Sound'))
    await tap(host.querySelector('.tl-bar.headline'))
    expect(soundPicker()).toBeNull()
    // The headline's own tools - no box over the timeline (his report, 2026-12-15).
    expect(host.querySelector('.pic-edit')).toBeNull()
    expect(tools()).toEqual(['Done'])
  })

  it("a clip's speeds close with Back and don't come back on the next clip", async () => {
    await open()
    await tap(host.querySelectorAll('.tl-clip')[0])
    await tap(tool('Speed'))
    expect(host.querySelector('.tl-speeds')).not.toBeNull()
    await tap(host.querySelectorAll('.tl-clip')[1])
    expect(host.querySelector('.tl-speeds')).toBeNull()
    await tap(tool('Speed'))
    expect(host.querySelector('.tl-speeds')).not.toBeNull()
    await tap(tool('Back'))
    expect(host.querySelector('.tl-speeds')).toBeNull()
    await tap(host.querySelectorAll('.tl-clip')[1])
    expect(host.querySelector('.tl-speeds')).toBeNull()
  })
})

describe('one screen, nothing to scroll (his ask, 2026-12-15)', () => {
  const section = () => host.querySelector('section.cuts') as HTMLElement

  it('floats the panel open over the timeline, just above the toolbar', async () => {
    await open({ fitScreen: true, pops: on(), zooms: on() })
    expect(section().classList.contains('fits')).toBe(true)
    await tap(tool('Overlay'))
    expect(host.querySelector('.tl-dock > .tl-float .pic-picker')).not.toBeNull()
    expect(section().classList.contains('panel-open')).toBe(true)
    await tap(tool('Sound'))
    expect(host.querySelector('.tl-float .sound-picker')).not.toBeNull()
    expect(host.querySelector('.tl-float .pic-picker:not(.sound-picker)')).toBeNull()
    await tap(tool('Sound'))
    expect(host.querySelector('.tl-float')).toBeNull()
    expect(section().classList.contains('panel-open')).toBe(false)
    // The headline tapped floats nothing: its bar stays free to drag (his
    // report, 2026-12-15: "it opens the box on top of it").
    await tap(host.querySelector('.tl-bar.headline'))
    expect(host.querySelector('.tl-float')).toBeNull()
    expect(section().classList.contains('panel-open')).toBe(false)
    expect(host.querySelector('.tl-bar.headline.on')).not.toBeNull()
    // The captions' arrow steps aside while it is picked (no bar's end under it).
    expect(section().classList.contains('picked')).toBe(true)
    await tap(tool('Done'))
    expect(section().classList.contains('picked')).toBe(false)
    // A clip's speeds float there.
    await tap(host.querySelector('.tl-clip'))
    await tap(tool('Speed'))
    expect(host.querySelector('.tl-float .tl-speeds')).not.toBeNull()
  })

  it('shows three rows of things put on, the rest sliding inside the timeline', async () => {
    await open({ fitScreen: true })
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${24 + 56 + 8 + 3 * 34 + 8}px`)
  })

  it('leaves the panels under the toolbar where the screen scrolls (the editor without captions, a batch clip)', async () => {
    await open()
    await tap(tool('Overlay'))
    expect(host.querySelector('.tl-float')).toBeNull()
    expect(host.querySelector('section.cuts > .pic-picker')).not.toBeNull()
    expect(section().classList.contains('fits')).toBe(false)
  })

  it('keeps the quick check as it was', async () => {
    await open({ fitScreen: true, quick: true })
    expect(section().classList.contains('fits')).toBe(false)
  })

  it('has Approve at the right of the toolbar when nothing is tapped', async () => {
    const onApprove = vi.fn()
    await open({ fitScreen: true, pops: on(), approve: { label: 'Approve', onApprove } })
    const nav = host.querySelector('nav.tl-tools')!
    expect(nav.lastElementChild?.classList.contains('tl-approve')).toBe(true)
    await tap(nav.querySelector('.tl-approve'))
    expect(onApprove).toHaveBeenCalledTimes(1)
    // A clip's tools, or Extra edits', have the row to themselves.
    await tap(host.querySelector('.tl-clip'))
    expect(host.querySelector('.tl-approve')).toBeNull()
    await tap(tool('Back'))
    await tap(tool('Extra edits'))
    expect(host.querySelector('.tl-approve')).toBeNull()
  })

  it('has no Approve in the toolbar where the screen scrolls', async () => {
    await open({ approve: { label: 'Approve', onApprove: () => {} } })
    expect(host.querySelector('.tl-approve')).toBeNull()
  })

  it('opens Check N as a floating list', async () => {
    await open({ fitScreen: true, checks: [{ start: 2, end: 2.5, kind: 'long-sound', cut: false }] })
    expect(host.querySelector('.cuts-checks')).toBeNull()
    await tap(tool('Check 1'))
    expect(host.querySelector('.tl-float .cuts-checks')).not.toBeNull()
    expect(tool('Check 1').classList.contains('on')).toBe(true)
    await tap(tool('Check 1'))
    expect(host.querySelector('.cuts-checks')).toBeNull()
  })
})

describe('the captions dragged on the video by themselves (his ask, 2026-12-15)', () => {
  const pointer = (target: Element, type: string, y: number) => {
    const e = new MouseEvent(type, { bubbles: true, clientX: 100, clientY: y }) as MouseEvent & { pointerId: number }
    Object.defineProperty(e, 'pointerId', { value: 1 })
    target.dispatchEvent(e)
  }
  const grip = (up: boolean) => ({ y: 0.66, onMove: vi.fn(), onDone: vi.fn(), at: () => (up ? { y: 0.66, lines: 1, scale: 1 } : null) })
  const frameOf = () => {
    const frame = host.querySelector('.review-frame') as HTMLElement
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
  }

  it('a finger on the caption moves it up or down, kept when it lets go', async () => {
    const captionGrip = grip(true)
    await open({ fitScreen: true, captionGrip })
    frameOf()
    const hold = host.querySelector('.caption-hold')!
    expect(hold).not.toBeNull()
    await act(async () => pointer(hold, 'pointerdown', 264))
    await act(async () => pointer(hold, 'pointermove', 230))
    await act(async () => pointer(hold, 'pointermove', 200))
    expect(captionGrip.onMove).toHaveBeenLastCalledWith(0.5)
    await act(async () => pointer(hold, 'pointerup', 200))
    expect(captionGrip.onDone).toHaveBeenCalledWith(0.5)
  })

  it('a tap on it is not a drag', async () => {
    const captionGrip = grip(true)
    await open({ fitScreen: true, captionGrip })
    frameOf()
    const hold = host.querySelector('.caption-hold')!
    await act(async () => pointer(hold, 'pointerdown', 264))
    await act(async () => pointer(hold, 'pointerup', 266))
    expect(captionGrip.onMove).not.toHaveBeenCalled()
    expect(captionGrip.onDone).not.toHaveBeenCalled()
  })

  it('is there only while a caption is up - the grip stays for the rest', async () => {
    await open({ fitScreen: true, captionGrip: grip(false) })
    expect(host.querySelector('.caption-hold')).toBeNull()
    expect(host.querySelector('.caption-grip')).not.toBeNull()
  })
})

describe('on one screen, a thing picked keeps its panel closed while its bar is used (the panel floats over the timeline)', () => {
  const pointer = (target: Element, type: string, x: number) => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 10 }) as MouseEvent & { pointerId: number }
    Object.defineProperty(e, 'pointerId', { value: 1 })
    target.dispatchEvent(e)
  }
  /** Words on the video from the start, and a headline. */
  function Page() {
    const [text, setText] = useState('wait for it')
    return (
      <CutsEditor
        fitScreen
        name="take.mov"
        file={null}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        overlays={[{ id: 'w1', source: { kind: 'text', text: 'link in bio', style: 'outline' }, at: 0, seconds: 3, position: 'middle', widthPct: 60, center: { x: 0.5, y: 0.42 } }]}
        headline={{ look: { text, position: 'top', style: 'outline', size: 'medium' }, seconds: 3, place: null, onPlace: () => {}, onSeconds: () => {}, onText: setText, onTextDone: () => {} }}
        onDone={() => {}}
        onCancel={() => {}}
      />
    )
  }
  const mount = async () => {
    await act(async () => root.render(<Page />))
    await act(async () => {})
  }
  const float = () => host.querySelector('.tl-float')

  it('a bar dragged: picked, its tools in the toolbar, but no panel over the bar; a tap on it opens the panel', async () => {
    await mount()
    const bar = host.querySelector('.tl-bar.words')!
    await act(async () => pointer(bar, 'pointerdown', 100))
    // While the finger is down too: the bar stays in view.
    expect(float()).toBeNull()
    await act(async () => pointer(bar, 'pointermove', 160))
    await act(async () => pointer(bar, 'pointerup', 160))
    expect(float()).toBeNull()
    expect(tools()).toEqual(['Done', 'Delete'])
    expect(host.querySelector('.tl-bar.words')!.classList.contains('on')).toBe(true)
    // A tap (no drag): its panel, as before.
    await act(async () => pointer(host.querySelector('.tl-bar.words')!, 'pointerdown', 100))
    await act(async () => pointer(host.querySelector('.tl-bar.words')!, 'pointerup', 100))
    expect(host.querySelector('.tl-float .pic-edit')).not.toBeNull()
  })

  it("picked on the video while the captions' sheet is up: no second panel under the sheet", async () => {
    await mount()
    const words = () => host.querySelector('.cuts-text-hold[aria-label^="Your words"]')!
    document.documentElement.classList.add('caption-sheet-up')
    try {
      await act(async () => pointer(words(), 'pointerdown', 100))
      await act(async () => pointer(words(), 'pointerup', 100))
      expect(tools()).toEqual(['Done', 'Delete'])
      expect(float()).toBeNull()
    } finally {
      document.documentElement.classList.remove('caption-sheet-up')
    }
    // The sheet down, a tap on them on the video: their panel.
    await tap(tool('Done'))
    await act(async () => pointer(words(), 'pointerdown', 100))
    await act(async () => pointer(words(), 'pointerup', 100))
    expect(host.querySelector('.tl-float .pic-edit')).not.toBeNull()
  })
})

describe("on one screen, every panel hides the captions' arrow", () => {
  it('Extra edits too: the sheet never opens over it', async () => {
    await open({ fitScreen: true, pops: on(), zooms: on() })
    const section = host.querySelector('section.cuts')!
    expect(section.classList.contains('panel-open')).toBe(false)
    await tap(tool('Extra edits'))
    expect(section.classList.contains('panel-open')).toBe(true)
    await tap(tool('Back'))
    expect(section.classList.contains('panel-open')).toBe(false)
  })
})

describe('only short noises cut', () => {
  const noises: CutCheck[] = [
    { start: 2, end: 2.2, kind: 'noise', cut: true },
    { start: 6, end: 6.3, kind: 'noise', cut: true },
  ]

  it('on one screen, Check N opens their list, unfolded - it is nowhere else there', async () => {
    await open({ fitScreen: true, checks: noises })
    expect(tools()).toEqual(['Overlay', 'Sound', 'Check 2'])
    await tap(tool('Check 2'))
    const list = host.querySelector('.tl-float .cuts-checks')!
    expect(list.querySelector('.bank-count')?.textContent).toBe('2')
    expect((list.querySelector('details.cuts-noises') as HTMLDetailsElement).open).toBe(true)
    expect(list.querySelectorAll('.cuts-check').length).toBe(2)
  })

  it('where the screen scrolls, they stay folded in the list under the timeline, with no tile (as before)', async () => {
    await open({ checks: noises })
    expect(tools()).toEqual(['Overlay', 'Sound'])
    expect((host.querySelector('section.cuts > .cuts-checks details.cuts-noises') as HTMLDetailsElement).open).toBe(false)
  })
})
