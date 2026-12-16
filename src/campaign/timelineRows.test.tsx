// The timeline editor never slides up or down (his report, 2026-12-16: "When
// three pics are stacked against each other, it should not be scrollable at
// all. It should never be scrollable. It should be maybe zoomed out a
// little"): three rows of things put on at full height, as before; more, and
// every row gets thinner together to fit the timeline's room - down to a
// fingertip's thickness, then the timeline takes more of the screen, never
// more than half of what the video and the rows share.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CutsEditor, ROW_MIN, rowLayout, sharedRoom } from './CutsEditor'
import type { ManualPicture } from './manualPictures'
import type { CutCheck } from './noiseCuts'

// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The timeline from the top: the time marks (24), the clips (56) and 8 px. */
const ROWS_TOP = 24 + 56 + 8
/** The room the timeline keeps for rows: three of 34 px. */
const ROOM = 3 * 34

describe('how tall each row is (rowLayout)', () => {
  it('keeps three rows or fewer at full height, as before', () => {
    for (const n of [1, 2, 3]) expect(rowLayout(n)).toEqual({ rowH: 34, barH: 28, rowsH: n * 34, thin: false })
    // Whatever the screen.
    expect(rowLayout(3, 200)).toEqual({ rowH: 34, barH: 28, rowsH: 102, thin: false })
  })

  it('fits four rows in the room kept for three, each a little thinner', () => {
    expect(rowLayout(4)).toEqual({ rowH: 25, barH: 21, rowsH: ROOM, thin: true })
  })

  it('stops thinning at a fingertip: five rows and more take more of the screen', () => {
    expect(ROW_MIN).toBe(24)
    expect(rowLayout(5)).toEqual({ rowH: 24, barH: 20, rowsH: 120, thin: true })
    expect(rowLayout(8)).toEqual({ rowH: 24, barH: 20, rowsH: 192, thin: true })
    // A tall screen: the same (half of 513 is 256, more than 8 rows need).
    expect(rowLayout(8, 513)).toEqual({ rowH: 24, barH: 20, rowsH: 192, thin: true })
  })

  it('never takes more than half of what the video and the rows share: thinner still past that', () => {
    // A short phone (390 x 664: the video 231 px tall over three rows).
    expect(rowLayout(6, 333).rowH).toBe(24)
    expect(rowLayout(7, 333)).toEqual({ rowH: 23, barH: 19, rowsH: 161, thin: true })
    expect(rowLayout(8, 333)).toEqual({ rowH: 20, barH: 16, rowsH: 160, thin: true })
    for (let n = 4; n <= 40; n++) expect(rowLayout(n, 333).rowsH).toBeLessThanOrEqual(166)
    // A screen with less than three rows' worth of half: the room kept for
    // three is always theirs.
    expect(rowLayout(5, 150)).toEqual({ rowH: 20, barH: 16, rowsH: ROOM, thin: true })
  })

  it('always has room for every row - none hidden, nothing to slide to - and a gap between them', () => {
    for (const shared of [null, 150, 333, 513, 601])
      for (let n = 1; n <= 30; n++) {
        const { rowH, barH, rowsH } = rowLayout(n, shared)
        expect(rowsH).toBeGreaterThanOrEqual(n * rowH)
        expect(barH).toBeGreaterThan(0)
        expect(rowH - barH).toBeGreaterThanOrEqual(2)
        // At a fingertip or more while the screen has room for it.
        if (shared === null || n * ROW_MIN <= Math.max(ROOM, shared / 2)) expect(rowH).toBeGreaterThanOrEqual(Math.min(34, ROW_MIN))
      }
  })

  it('gets thinner only with more rows, and back to full height with three again', () => {
    for (const shared of [null, 333, 513])
      for (let n = 1; n < 30; n++) expect(rowLayout(n + 1, shared).rowH).toBeLessThanOrEqual(rowLayout(n, shared).rowH)
    expect(rowLayout(3)).toEqual(rowLayout(3, 333))
  })
})

describe('what the video and the rows share (sharedRoom)', () => {
  it('is unknown while nothing is laid out', () => {
    expect(sharedRoom(0, 102, 0)).toBeNull()
  })

  it('is the video’s room and the rows’ together', () => {
    expect(sharedRoom(230.8, 102, 0)).toBe(333)
    expect(sharedRoom(172.8, 160, 0)).toBe(333)
  })

  it('takes off what spilled past the bottom of the screen (the video squeezed to nothing)', () => {
    // The part the video sits in no taller than its head (56 px): its room -56.
    expect(sharedRoom(-56, 360, 83)).toBe(221)
  })
})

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

/** Things put on at one moment (2 s, under the headline): words, pictures and sounds. */
const words = (id: string): ManualPicture => ({ id, source: { kind: 'text', text: id, style: 'box' }, at: 2, seconds: 3, position: 'middle', widthPct: 60, center: { x: 0.5, y: 0.42 } })
const picture = (id: string): ManualPicture => ({ id, source: { kind: 'bank', pictureId: id }, at: 2, seconds: 3, position: 'middle', widthPct: 60 })
const sound = (id: string): ManualPicture => ({ id, source: { kind: 'sound', from: 'bank', ref: id, name: id, volumeDb: -6 }, at: 2, seconds: 3, position: 'middle', widthPct: 0 })

async function open({ overlays = [] as ManualPicture[], fitScreen = true, quick = false, checks = undefined as CutCheck[] | undefined } = {}) {
  await act(async () =>
    root.render(
      <CutsEditor
        fitScreen={fitScreen}
        quick={quick}
        checks={checks}
        name="take.mov"
        file={null}
        duration={10}
        initial={[{ start: 0, end: 10 }]}
        words={[]}
        overlays={overlays}
        headline={{ look: { text: 'wait for it', position: 'top', style: 'outline', size: 'medium' }, seconds: 4, place: null, onPlace: () => {} }}
        onDone={() => {}}
        onCancel={() => {}}
      />,
    ),
  )
  await act(async () => {})
}

const section = () => host.querySelector('section.cuts') as HTMLElement
const ruler = () => host.querySelector('.cuts-ruler') as HTMLElement
const strip = () => host.querySelector('.cuts-strip') as HTMLElement
const tool = (label: string) => host.querySelector(`nav.tl-tools button[aria-label="${label}"]`) as HTMLButtonElement
const tap = (el: Element | null) => act(async () => (el as HTMLElement).click())
/** Each row's top on the timeline, top to bottom (bars in the same row once). */
const rowTops = () => [...new Set([...host.querySelectorAll<HTMLElement>('.tl-bar')].map((b) => parseFloat(b.style.top)))].sort((a, b) => a - b)
/** The headline, two words and two pictures at one moment: with the sound
 *  lane, six rows. */
const STACK = [sound('song'), words('one'), words('two'), picture('moonbrew'), picture('notely')]

describe('the timeline editor with many rows (his report, 2026-12-16)', () => {
  it('shows every row at once, all thinner - nothing to slide up or down', async () => {
    await open({ overlays: STACK })
    expect(section().classList.contains('rows-thin')).toBe(true)
    // Six rows of 24 px (bars of 20): the timeline as tall as all of them.
    expect(rowTops()).toEqual([0, 1, 2, 3, 4, 5].map((r) => ROWS_TOP + r * 24))
    expect(section().style.getPropertyValue('--bar-h')).toBe('20px')
    expect(ruler().style.height).toBe(`${ROWS_TOP + 6 * 24 + 8}px`)
    expect(section().style.getPropertyValue('--strip-max')).toBe(ruler().style.height)
  })

  it('keeps three rows or fewer as they were: full height, the room for three', async () => {
    await open({ overlays: [words('one')] })
    expect(section().classList.contains('rows-thin')).toBe(false)
    expect(section().style.getPropertyValue('--bar-h')).toBe('')
    // The sound lane ("Add sound"), the headline, his words.
    expect(host.querySelector('.tl-add-sound')).not.toBeNull()
    expect(rowTops()).toEqual([ROWS_TOP + 34, ROWS_TOP + 68])
    expect(ruler().style.height).toBe(`${ROWS_TOP + 3 * 34 + 8}px`)
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${ROWS_TOP + 3 * 34 + 8}px`)
  })

  it('fits four rows in the room kept for three', async () => {
    await open({ overlays: [words('one'), picture('moonbrew')] })
    expect(rowTops()).toEqual([1, 2, 3].map((r) => ROWS_TOP + r * 25))
    expect(section().style.getPropertyValue('--bar-h')).toBe('21px')
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${ROWS_TOP + 3 * 34 + 8}px`)
  })

  it('never slides the timeline up or down to show the bar he picks', async () => {
    await open({ overlays: STACK })
    // Laid out as on a phone: the timeline 198 px tall from 500, each bar
    // where its row puts it - the last ones below 198 if the timeline still
    // kept room for three rows only.
    const box = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const at = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 390, width: 390, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
      if (this.classList.contains('cuts-strip')) return at(500, ROWS_TOP + ROOM + 8)
      if (this.classList.contains('tl-bar')) return at(500 + parseFloat(this.style.top), 20)
      return box.call(this)
    }
    restore.push(() => {
      HTMLElement.prototype.getBoundingClientRect = box
    })
    for (const id of ['notely', 'song', 'one']) {
      const bar = [...host.querySelectorAll('.tl-bar')].find((b) => b.getAttribute('aria-label')?.startsWith(id === 'one' ? 'one' : id === 'song' ? '♪ song' : 'Picture'))
      await tap(bar ?? null)
      expect(host.querySelector('.tl-bar.on')).not.toBeNull()
      expect(strip().scrollTop).toBe(0)
      await tap(tool('Done'))
    }
  })

  it('goes back to full height when things put on go, and thin again with Undo', async () => {
    await open({ overlays: STACK })
    for (const id of ['two', 'moonbrew', 'notely']) {
      const bar = [...host.querySelectorAll('.tl-bar')].find((b) => b.getAttribute('aria-label')?.startsWith(id === 'two' ? 'two' : 'Picture'))
      await tap(bar ?? null)
      await tap(tool('Delete'))
    }
    // The sound, the headline, his words: three rows again.
    expect(section().classList.contains('rows-thin')).toBe(false)
    expect(rowTops()).toEqual([ROWS_TOP, ROWS_TOP + 34, ROWS_TOP + 68])
    expect(ruler().style.height).toBe(`${ROWS_TOP + 3 * 34 + 8}px`)
    await tap(host.querySelector('button[aria-label="Undo"]'))
    expect(section().classList.contains('rows-thin')).toBe(true)
    expect(rowTops()).toEqual([0, 1, 2, 3].map((r) => ROWS_TOP + r * 25))
  })

  it('on a short phone takes at most half of what the video and the rows share', async () => {
    // A 390 x 664 screen: the video 231 px tall over three rows - it takes
    // what the rows leave of 333 px. The toolbar at the screen's bottom.
    const box = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const at = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
      const rows = () => parseFloat((document.querySelector('.cuts-ruler') as HTMLElement).style.height) - ROWS_TOP - 8
      if (this.classList.contains('review-top')) return at(0, 56 + 333 - rows())
      if (this.classList.contains('review-frame')) return at(56, 56 + 333 - rows())
      if (this.matches('section.cuts') || this.classList.contains('tl-dock')) return at(0, 664)
      return box.call(this)
    }
    restore.push(() => {
      HTMLElement.prototype.getBoundingClientRect = box
    })
    // Eight rows: two sounds, the headline and five things at one moment.
    await open({ overlays: [sound('a'), sound('b'), words('one'), words('two'), picture('m1'), picture('m2'), picture('m3')] })
    expect(rowTops()).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((r) => ROWS_TOP + r * 20))
    expect(section().style.getPropertyValue('--bar-h')).toBe('16px')
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${ROWS_TOP + 8 * 20 + 8}px`)
    // Five rows there: at a fingertip, the timeline a little taller.
    await act(async () => root.unmount())
    root = createRoot(host)
    await open({ overlays: [sound('a'), words('one'), picture('m1'), picture('m2')] })
    expect(rowTops()).toEqual([0, 1, 2, 3, 4].map((r) => ROWS_TOP + r * 24))
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${ROWS_TOP + 5 * 24 + 8}px`)
  })

  it('leaves the quick check and the editor whose page scrolls (no captions, a batch clip) as they were', async () => {
    await open({ overlays: STACK, fitScreen: false })
    expect(section().classList.contains('rows-thin')).toBe(false)
    expect(rowTops()).toEqual([0, 1, 2, 3, 4, 5].map((r) => ROWS_TOP + r * 34))
    expect(ruler().style.height).toBe(`${ROWS_TOP + 6 * 34 + 8}px`)
    expect(section().style.getPropertyValue('--strip-max')).toBe('')
    await act(async () => root.unmount())
    root = createRoot(host)
    await open({ overlays: STACK, quick: true })
    expect(section().classList.contains('rows-thin')).toBe(false)
    expect(rowTops()).toEqual([0, 1, 2, 3, 4, 5].map((r) => ROWS_TOP + r * 34))
  })
})

/** Laid out as on a screen `tall` px high: the play row (56), the timeline
 *  (12 over its ruler), the toolbar (86) and three gaps of 8 under the part
 *  the video sits in, which takes what they leave - nothing when they need
 *  more than the screen, the toolbar then pushed past its bottom; the video
 *  56 px down in that part, under the Back button. */
function layAs(tall: number) {
  const box = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const at = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    const shown = document.querySelector<HTMLElement>('.cuts-ruler')
    const rest = 56 + 12 + (shown ? parseFloat(shown.style.height) : 0) + 86 + 3 * 8
    const part = Math.max(0, tall - rest)
    const foot = Math.max(tall, rest)
    if (this.classList.contains('review-top')) return at(0, part)
    if (this.classList.contains('review-frame')) return at(56, Math.max(56, part))
    if (this.matches('section.cuts')) return at(0, tall)
    if (this.classList.contains('tl-dock')) return at(foot - 86, foot)
    return box.call(this)
  }
  restore.push(() => {
    HTMLElement.prototype.getBoundingClientRect = box
  })
}

describe('a window too short for the rows (tried hard, 2026-12-16)', () => {
  /** Eight rows: two sounds, the headline and five things at one moment. */
  const EIGHT = [sound('a'), sound('b'), words('one'), words('two'), picture('m1'), picture('m2'), picture('m3')]

  it('counts a video squeezed to nothing, the toolbar still on the screen, as measured - not unknown', () => {
    // 390 x 500, eight rows of 24 px: the part the video sits in 34 px tall, under its 56 px head.
    expect(sharedRoom(-22, 192, 0)).toBe(170)
  })

  it('keeps the rows in the room for three when the screen has no room even for that', () => {
    expect(rowLayout(8, -10)).toEqual({ rowH: 12, barH: 10, rowsH: ROOM, thin: true })
    expect(rowLayout(8, 0).rowsH).toBe(ROOM)
  })

  it('thins the rows rather than squeezing the video to nothing (a window 480 px tall)', async () => {
    layAs(480)
    await open({ overlays: EIGHT })
    // Eight rows of 24 px would leave the part the video sits in 14 px, under
    // its 56 px head. They and the video share 150 px: the rows keep the room
    // for three, the video the other 48.
    expect(ruler().style.height).toBe(`${ROWS_TOP + ROOM + 8}px`)
    expect(rowTops()).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((r) => ROWS_TOP + r * 12))
  })

  it('pushes the toolbar no lower than three rows do on a screen too short for them (320 px)', async () => {
    layAs(320)
    await open({ overlays: EIGHT })
    expect(ruler().style.height).toBe(`${ROWS_TOP + ROOM + 8}px`)
    expect(section().style.getPropertyValue('--strip-max')).toBe(`${ROWS_TOP + ROOM + 8}px`)
  })
})

describe('every count of rows, 1 to 12 (tried hard, 2026-12-16)', () => {
  it('lays every row inside the timeline, none on another, thinner past three', async () => {
    for (let k = 0; k <= 10; k++) {
      // The "Add sound" lane, the headline and k things at one moment.
      const n = k + 2
      await open({ overlays: Array.from({ length: k }, (_, i) => (i % 2 ? picture(`p${i}`) : words(`w${i}`))) })
      const { rowH, barH, rowsH, thin } = rowLayout(n)
      expect(section().classList.contains('rows-thin')).toBe(thin)
      expect(thin).toBe(n > 3)
      // The bars from the second row down (the first is "Add sound"), a row apart.
      expect(rowTops()).toEqual(Array.from({ length: n - 1 }, (_, r) => ROWS_TOP + (r + 1) * rowH))
      expect(parseFloat((host.querySelector('.tl-add-sound') as HTMLElement).style.top)).toBe(ROWS_TOP)
      // Every row inside the ruler, and the timeline as tall as the ruler: nothing past it to slide to.
      const tall = parseFloat(ruler().style.height)
      expect(tall).toBe(ROWS_TOP + rowsH + 8)
      expect(ROWS_TOP + n * rowH).toBeLessThanOrEqual(tall - 8)
      expect(parseFloat(section().style.getPropertyValue('--strip-max'))).toBeGreaterThanOrEqual(tall)
      if (thin) expect(section().style.getPropertyValue('--bar-h')).toBe(`${barH}px`)
      expect(barH).toBeLessThan(rowH)
      await act(async () => root.unmount())
      root = createRoot(host)
    }
  })

  /** Every scroll up or down anything is given from here on. */
  function watchScrolls(): string[] {
    const slid: string[] = []
    const top = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!
    const into = Element.prototype.scrollIntoView
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get() {
        return top.get!.call(this)
      },
      set(v: number) {
        if (v !== 0) slid.push(`scrollTop ${String((this as Element).className)} = ${v}`)
        top.set!.call(this, v)
      },
    })
    Element.prototype.scrollIntoView = function (this: Element) {
      slid.push(`scrollIntoView ${String(this.className)}`)
    }
    restore.push(() => {
      Object.defineProperty(Element.prototype, 'scrollTop', top)
      Element.prototype.scrollIntoView = into
    })
    return slid
  }

  it('never scrolls anything up or down: each bar picked, Done, Delete, Undo, Redo', async () => {
    const slid = watchScrolls()
    await open({ overlays: [...STACK, picture('m3'), words('three')] })
    for (const label of ['♪ song', 'wait for it', 'one', 'two', 'Picture', 'three']) {
      await tap([...host.querySelectorAll('.tl-bar')].find((b) => b.getAttribute('aria-label')?.startsWith(label)) ?? null)
      expect(host.querySelector('.tl-bar.on')).not.toBeNull()
      await tap(tool('Done'))
    }
    for (let i = 0; i < 3; i++) {
      await tap(host.querySelectorAll('.tl-bar.picture, .tl-bar.words')[0] ?? null)
      await tap(tool('Delete'))
    }
    for (let i = 0; i < 3; i++) await tap(host.querySelector('button[aria-label="Undo"]'))
    for (let i = 0; i < 2; i++) await tap(host.querySelector('button[aria-label="Redo"]'))
    expect(slid).toEqual([])
  })

  it('floats Check N’s list over the rows: going to a sound, cutting it - nothing under it moves', async () => {
    const slid = watchScrolls()
    await open({ overlays: [...STACK, picture('m3')], checks: [{ start: 6, end: 6.5, kind: 'long-sound', cut: false }] })
    const tall = ruler().style.height
    const tops = rowTops()
    await tap(tool('Check 1'))
    expect(host.querySelector('.tl-float .cuts-checks')).not.toBeNull()
    await tap(host.querySelector('.tl-float .cuts-check-main'))
    await tap([...host.querySelectorAll('.tl-float .cuts-check button')].find((b) => /cut it/i.test(b.textContent ?? '')) ?? null)
    expect(host.querySelector('.tl-float .cuts-check-title')?.textContent).toMatch(/cut$/)
    expect(ruler().style.height).toBe(tall)
    expect(rowTops()).toEqual(tops)
    expect(slid).toEqual([])
  })
})
