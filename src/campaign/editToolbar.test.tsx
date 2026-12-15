// The edit screen's toolbar, made simpler (his ask, 2026-12-15): no Text,
// Captions or Headline tiles - his words are in Overlay, the captions behind
// the up arrow, the headline tapped on the video - Pop-in and Zooms under
// Extra edits, and one panel open at a time.

import { act } from 'react'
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

async function open({ pops, zooms, checks, cutsOnly = false }: { pops?: Switch; zooms?: Switch; checks?: CutCheck[]; cutsOnly?: boolean } = {}) {
  await act(async () =>
    root.render(
      <CutsEditor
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
    expect(host.querySelector('.pic-edit')?.getAttribute('aria-label')).toBe('The headline')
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
