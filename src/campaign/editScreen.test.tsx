// The one edit screen: the cuts and the captions of a video on the same page.

import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { captionWords, type CaptionWord } from './captions'
import { EditScreen } from './EditScreen'
import { lastHookChoice, switchHookCaptions, wordsToCheck } from './hookChoice'
import type { RecheckResult } from './posting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  window.scrollTo = vi.fn() as never
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const words = [
  { text: 'This', start: 0.5, end: 0.8 },
  { text: 'app', start: 0.9, end: 1.2 },
  { text: 'rocks.', start: 1.3, end: 1.7 },
  { text: 'Link', start: 6, end: 6.3 },
  { text: 'in', start: 6.4, end: 6.5 },
  { text: 'bio.', start: 6.6, end: 7 },
]

function show(
  fields: { onKeep?: () => void; onChange?: () => void; onFinish?: () => void; review?: Record<string, unknown>; hook?: { on: boolean; onChange: (on: boolean) => void } } = {},
) {
  act(() =>
    root.render(
      <EditScreen
        id="job1"
        name="take.mov"
        file={null}
        cuts={{ duration: 10, initial: [{ start: 0, end: 4 }, { start: 5, end: 10 }], words }}
        shown={words}
        hook={fields.hook}
        review={{ approveLabel: 'Approve', ...fields.review }}
        onKeep={fields.onKeep ?? (() => {})}
        onChange={fields.onChange ?? (() => {})}
        onFinish={fields.onFinish ?? (() => {})}
      />,
    ),
  )
}

const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text)
/** Taps clip `n` of the timeline: its tools come up along the bottom. */
const tapClip = (n: number) => act(() => host.querySelectorAll<HTMLElement>('.tl-clip')[n].click())

describe('the edit screen', () => {
  it('has the cuts and the captions on one page, in the timeline editor', () => {
    show()
    act(() => button('Timeline editor')!.click())
    expect(host.querySelector('.cuts.quick')).toBeNull()
    tapClip(0)
    expect(button('Split')).toBeTruthy()
    expect(button('Delete')).toBeTruthy()
    // The captions' sheet starts closed - the screen is his for the cuts -
    // and the up arrow opens it over the screen (his ask, 2026-11-13), on
    // the same page: no second video.
    expect(document.querySelector('.caption-sheet')).toBeNull()
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    const sheet = document.querySelector('.caption-sheet') as HTMLElement
    expect(sheet).toBeTruthy()
    const phrases = [...sheet.querySelectorAll<HTMLTextAreaElement>('.phrases textarea')].map((t) => t.value)
    expect(phrases).toEqual(['This app rocks.', 'Link in bio.'])
    // Closed again: as he leaves it, next time too.
    act(() => (sheet.querySelector('[aria-label="Close the captions"]') as HTMLButtonElement).click())
    expect(document.querySelector('.caption-sheet')).toBeNull()
    expect(localStorage.getItem('captions.sheetEdit')).toBe('false')
    // Approve is in the toolbar's row when nothing is tapped (his ask, 2026-12-15).
    expect(host.querySelector('nav.tl-tools .tl-approve')).toBeNull()
    act(() => (host.querySelector('nav.tl-tools button[aria-label="Back"]') as HTMLButtonElement).click())
    expect(host.querySelector('nav.tl-tools .tl-approve')?.textContent).toBe('Approve')
    expect(host.querySelector('.review-head')?.textContent).not.toContain('Captions')
    expect(button('Cuts')).toBeUndefined()
  })

  it("has no Captions tool: the up arrow opens the captions' sheet (his ask, 2026-12-15)", () => {
    show()
    act(() => button('Timeline editor')!.click())
    expect(host.querySelector('nav.tl-tools button[aria-label="Captions"]')).toBeNull()
    expect(host.querySelector('nav.tl-tools button[aria-label="Text"]')).toBeNull()
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    expect(document.querySelectorAll('.caption-sheet .phrases textarea')).toHaveLength(2)
    expect(localStorage.getItem('captions.sheetEdit')).toBe('true')
  })

  it("has the caption style and size at the bottom of the captions' sheet, not under the timeline (his ask, 2026-12-15)", () => {
    const onCaptionStyle = vi.fn()
    const onSize = vi.fn()
    show({ review: { onCaptionStyle, onSize, captionStyle: 'word', size: 'normal' } })
    // The quick check has neither.
    expect(document.querySelector('.caption-style')).toBeNull()
    act(() => button('Timeline editor')!.click())
    expect(host.querySelector('.review-look .caption-style')).toBeNull()
    expect(host.querySelector('.review-look .caption-size')).toBeNull()
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    const foot = document.querySelector('.caption-sheet .caption-sheet-foot')!
    act(() => ([...foot.querySelectorAll('.caption-style button')].find((b) => b.textContent === 'Phrase') as HTMLButtonElement).click())
    act(() => ([...foot.querySelectorAll('.caption-size button')].find((b) => b.textContent === 'Huge') as HTMLButtonElement).click())
    expect(onCaptionStyle).toHaveBeenCalledWith('phrase')
    expect(onSize).toHaveBeenCalledWith('huge')
  })

  it('has no headline box under the timeline: the headline is typed on the video (his ask, 2026-12-15)', () => {
    show()
    act(() => button('Timeline editor')!.click())
    expect(host.querySelector('.review-headline')).toBeNull()
    expect([...host.querySelectorAll('.review-look .label')].map((l) => l.textContent)).not.toContain('Headline')
  })

  it('tells the captions to follow a change to the cuts once it settles', () => {
    const onKeep = vi.fn()
    show({ onKeep })
    tapClip(0)
    act(() => button('Delete')!.click())
    expect(onKeep).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(500))
    expect(onKeep).toHaveBeenCalledWith([{ start: 5, end: 10 }], [{ start: 0, end: 4 }, { start: 5, end: 10 }])
  })

  it('approves with the cuts and the captions as he left them', () => {
    const onFinish = vi.fn()
    show({ onFinish })
    tapClip(0)
    act(() => button('Delete')!.click())
    act(() => button('Approve')!.click())
    expect(onFinish).toHaveBeenCalledTimes(1)
    const [how, cuts, said] = onFinish.mock.calls[0]
    expect(how).toBe('with')
    expect(cuts.keep).toEqual([{ start: 5, end: 10 }])
    expect(said.map((w: { text: string }) => w.text)).toEqual(words.map((w) => w.text))
  })
})

describe('one screen, nothing to scroll (his ask, 2026-12-15)', () => {
  const timeline = (fields: Parameters<typeof show>[0] = {}) => {
    show(fields)
    act(() => button('Timeline editor')!.click())
  }
  const openSheet = () => act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())

  it('is the whole screen: the video, the timeline and the toolbar - nothing under it', () => {
    timeline({ review: { onPosition: () => {}, position: 'usual' } })
    expect(host.querySelector('.cuts.fits')).not.toBeNull()
    // No Captions title, no Top / Middle / Bottom (captions are dragged on
    // the video), no Approve foot - Approve is in the toolbar.
    expect(host.querySelector('.review-embedded-title')).toBeNull()
    expect(host.querySelector('.caption-position')).toBeNull()
    expect(host.querySelector('.caption-drag-hint')).toBeNull()
    expect(host.querySelector('.editor-foot')).toBeNull()
    expect(host.querySelector('.cuts-hint')).toBeNull()
    // What is left of the captions on the page sits in a box of no size (their arrow floats).
    expect(host.querySelector('.cuts-below .caption-sheet-open')).not.toBeNull()
  })

  it('Approve in the toolbar approves the cuts and the captions as they are', () => {
    const onFinish = vi.fn()
    timeline({ onFinish })
    tapClip(0)
    act(() => button('Delete')!.click())
    const approve = host.querySelector('nav.tl-tools .tl-approve') as HTMLButtonElement
    expect(approve.textContent).toBe('Approve')
    act(() => approve.click())
    expect(onFinish).toHaveBeenCalledTimes(1)
    const [how, cuts, said] = onFinish.mock.calls[0]
    expect(how).toBe('with')
    expect(cuts.keep).toEqual([{ start: 5, end: 10 }])
    expect(said.map((w: { text: string }) => w.text)).toEqual(words.map((w) => w.text))
  })

  it('says "Approve & next" there when more videos are waiting', () => {
    timeline({ review: { approveLabel: 'Approve & next' } })
    expect(host.querySelector('nav.tl-tools .tl-approve')?.textContent).toBe('Approve & next')
  })

  it("the captions' sheet has Approve at its top and 'Make it without captions' at its bottom", () => {
    const onFinish = vi.fn()
    timeline({ onFinish })
    openSheet()
    const sheet = document.querySelector('.caption-sheet') as HTMLElement
    const approve = sheet.querySelector('.caption-sheet-head .sheet-approve') as HTMLButtonElement
    expect(approve.textContent).toBe('Approve')
    const skip = sheet.querySelector('.caption-sheet-foot .sheet-skip') as HTMLButtonElement
    expect(skip.textContent).toBe('Make it without captions')
    act(() => skip.click())
    expect(onFinish.mock.calls[0][0]).toBe('without')
    act(() => approve.click())
    expect(onFinish.mock.calls[1][0]).toBe('with')
  })

  it('has the "um"s cut in the captions\' sheet, under the phrases, to put back', () => {
    timeline({ review: { ums: [{ start: 4.2, end: 4.5 }] } })
    expect(host.querySelector('.um-flags')).toBeNull()
    openSheet()
    const ums = document.querySelector('.caption-sheet .caption-sheet-body .um-flags') as HTMLElement
    expect(ums).not.toBeNull()
    expect(ums.previousElementSibling?.classList.contains('phrases')).toBe(true)
    expect(ums.textContent).toContain('Put back')
  })

  it('opens Check N as a list floating over the timeline, and closes it again', () => {
    const onKeep = vi.fn()
    act(() =>
      root.render(
        <EditScreen
          id="job1"
          name="take.mov"
          file={null}
          cuts={{ duration: 10, initial: [{ start: 0, end: 4 }, { start: 5, end: 10 }], words, checks: [{ start: 4.2, end: 4.8, kind: 'maybe-word', cut: true }] }}
          shown={words}
          review={{ approveLabel: 'Approve' }}
          onKeep={onKeep}
          onChange={() => {}}
          onFinish={() => {}}
        />,
      ),
    )
    act(() => button('Timeline editor')!.click())
    expect(host.querySelector('.cuts-checks')).toBeNull()
    act(() => (host.querySelector('nav.tl-tools button[aria-label="Check 1"]') as HTMLButtonElement).click())
    expect(host.querySelector('.tl-dock > .tl-float .cuts-checks')).not.toBeNull()
    act(() => button('Put it back')!.click())
    act(() => vi.advanceTimersByTime(500))
    expect(onKeep.mock.calls[0][0]).toContainEqual({ start: 4.2, end: 4.8 })
    act(() => (host.querySelector('nav.tl-tools button[aria-label="Check 1"]') as HTMLButtonElement).click())
    expect(host.querySelector('.tl-float')).toBeNull()
  })

  it('keeps the quick check as it was', () => {
    show()
    expect(host.querySelector('.cuts.fits')).toBeNull()
    expect(host.querySelector('.quick-foot')).not.toBeNull()
  })
})

describe('the quick check', () => {
  const recheck = vi.fn(async (phrases: string[]) => ({ phrases: phrases.map((p) => (p === 'Link in bio.' ? 'Link in my bio.' : p)), changed: [1], costCents: 1 }))

  beforeEach(() => {
    localStorage.clear()
    recheck.mockClear()
  })

  it('opens on the video and the phrases Claude changed, one card at a time', async () => {
    show({ review: { onRecheck: recheck, recheckKey: 'job1' } })
    expect(host.querySelector('.cuts.quick')).not.toBeNull()
    expect(host.querySelector('.phrases')).toBeNull()
    await act(async () => {})
    expect(recheck).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('1 of 1 to look at')
    expect(host.querySelector('.quick-text')?.textContent).toBe('Link in my bio.')
    expect(host.textContent).toContain('Claude changed it from Link in bio.')
    act(() => button('Good')!.click())
    expect(host.textContent).toContain('All 1 checked')
  })

  it("Undo change puts back what was heard, and Approve takes it as it is", async () => {
    const onFinish = vi.fn()
    show({ onFinish, review: { onRecheck: recheck, recheckKey: 'job1' } })
    await act(async () => {})
    act(() => button('Undo change')!.click())
    act(() => button('Approve')!.click())
    const said = onFinish.mock.calls[0][2] as { text: string }[]
    expect(onFinish.mock.calls[0][0]).toBe('with')
    expect(said.map((w) => w.text).join(' ')).toBe('This app rocks. Link in bio.')
  })

  it('Fix opens a box for that one phrase only', async () => {
    const onChange = vi.fn()
    show({ onChange, review: { onRecheck: recheck, recheckKey: 'job1' } })
    await act(async () => {})
    act(() => button('Fix')!.click())
    const box = host.querySelector<HTMLInputElement>('input.quick-fix')!
    expect(box.value).toBe('Link in my bio.')
    expect(host.querySelectorAll('textarea')).toHaveLength(0)
  })

  it('says so when nothing needs a look', async () => {
    const none = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 }))
    show({ review: { onRecheck: none, recheckKey: 'job1' } })
    await act(async () => {})
    expect(host.textContent).toContain('Every caption looks right')
    expect(host.textContent).toContain('Claude read them all')
  })

  it("never says Claude read them when Claude didn't (posting not set up)", async () => {
    show({ review: { recheckKey: 'job1' } })
    await act(async () => {})
    expect(host.textContent).toContain('Every caption looks right')
    expect(host.textContent).not.toContain('Claude read them all')
    expect(host.textContent).toContain('Nothing in them looks misheard.')
  })
})

describe('the quick check after Claude', () => {
  beforeEach(() => localStorage.clear())

  it("shows what Claude wasn't sure of, and not the cutter's unsure moments Claude already read", async () => {
    const unsure = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], unsure: [0], costCents: 1 }))
    // A sound the cutter was unsure about, right on "Link in bio."
    show({ review: { onRecheck: unsure, recheckKey: 'job2', riskSpans: [{ start: 6.1, end: 6.2 }] } })
    await act(async () => {})
    expect(host.textContent).toContain('1 of 1 to look at')
    expect(host.querySelector('.quick-text')?.textContent).toBe('This app rocks.')
  })
})

describe('the timeline editor', () => {
  const arrow = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!

  it('undoes and redoes with the arrows at the top', () => {
    const onKeep = vi.fn()
    show({ onKeep })
    act(() => button('Timeline editor')!.click())
    expect(arrow('Undo').disabled).toBe(true)
    tapClip(0)
    act(() => button('Delete')!.click())
    expect(arrow('Undo').disabled).toBe(false)
    act(() => arrow('Undo').click())
    act(() => vi.advanceTimersByTime(500))
    expect(arrow('Redo').disabled).toBe(false)
    act(() => arrow('Redo').click())
    act(() => vi.advanceTimersByTime(500))
    expect(onKeep).toHaveBeenLastCalledWith([{ start: 5, end: 10 }], expect.anything())
    expect(arrow('Redo').disabled).toBe(true)
  })

  it('has no zoom buttons - the timeline is pinched', () => {
    show()
    act(() => button('Timeline editor')!.click())
    expect(arrow('Zoom in')).toBeNull()
    expect(arrow('Zoom out')).toBeNull()
    expect(host.querySelector('.cuts-strip')).not.toBeNull()
  })

  it('opens full screen from the top', () => {
    show()
    act(() => arrow('Full screen').click())
    expect(host.querySelector('.cuts.full')).not.toBeNull()
    act(() => arrow('Close full screen').click())
    expect(host.querySelector('.cuts.full')).toBeNull()
  })
})

describe('captions on the hook (his ask, 2026-12-15)', () => {
  const keep = [
    { start: 0, end: 4 },
    { start: 5, end: 10 },
  ]
  const hookSwitch = () => document.querySelector<HTMLInputElement>('.hook-switch input[type=checkbox]')
  const sheetPhrases = () => [...document.querySelectorAll<HTMLTextAreaElement>('.caption-sheet .phrases textarea')].map((t) => t.value)
  const typeInto = (box: HTMLTextAreaElement, text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })

  /** The edit screen as CampaignApp gives it: the video's day, the words it
   *  shows worked out from it (a 3 s headline over "This app rocks."), his
   *  fixes merged into its captions, the switch kept on it. */
  function Video({ onDay, onFinish }: { onDay: (day: { hookCaptions?: boolean; captions?: CaptionWord[] }) => void; onFinish?: (...args: unknown[]) => void }) {
    const [day, setDay] = useState<{ hookCaptions?: boolean; captions?: CaptionWord[] }>({ hookCaptions: false })
    const review = wordsToCheck(captionWords(day.captions ?? words, keep), keep, 3, Boolean(day.hookCaptions))
    const keepDay = (next: typeof day) => {
      onDay(next)
      setDay(next)
    }
    return (
      <EditScreen
        id="job1"
        name="take.mov"
        file={null}
        cuts={{ duration: 10, initial: keep, words }}
        shown={review.shown.map((i) => review.all[i])}
        hook={{ on: Boolean(day.hookCaptions), onChange: (on) => keepDay(switchHookCaptions(day, on)) }}
        review={{ approveLabel: 'Approve' }}
        onKeep={() => {}}
        onChange={(edited) => keepDay({ ...day, captions: review.merge(edited) })}
        onFinish={onFinish ?? (() => {})}
      />
    )
  }

  it('is not there for a video with no hook', () => {
    show()
    expect(hookSwitch()).toBeNull()
    act(() => button('Timeline editor')!.click())
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    expect(document.querySelector('.caption-sheet')).not.toBeNull()
    expect(hookSwitch()).toBeNull()
  })

  it('is one switch just above Approve on the quick check', () => {
    const onChange = vi.fn()
    show({ hook: { on: false, onChange } })
    const foot = host.querySelector('.quick-foot')!
    const row = foot.firstElementChild as HTMLElement
    expect(row.classList.contains('hook-switch')).toBe(true)
    expect(row.textContent).toBe('Captions on the hook')
    expect(row.nextElementSibling?.textContent).toBe('Approve')
    expect(hookSwitch()!.checked).toBe(false)
    act(() => hookSwitch()!.click())
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('is at the top of the phrases sheet in the timeline editor', () => {
    show({ hook: { on: true, onChange: () => {} }, review: { onRecheck: vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 })) } })
    act(() => button('Timeline editor')!.click())
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    const extra = document.querySelector('.caption-sheet .caption-sheet-extra')!
    expect(extra.firstElementChild?.classList.contains('hook-switch')).toBe(true)
    expect(hookSwitch()!.checked).toBe(true)
  })

  it("is still while Claude reads the phrases - they'd change under his answer", async () => {
    let answer: (result: RecheckResult) => void = () => {}
    const slow = vi.fn((phrases: string[]) => new Promise<RecheckResult>((resolve) => (answer = () => resolve({ phrases, changed: [], costCents: 0 }))))
    show({ hook: { on: false, onChange: () => {} }, review: { onRecheck: slow, recheckKey: 'job-hook' } })
    await act(async () => {})
    expect(host.textContent).toContain('Claude is reading the captions')
    expect(hookSwitch()!.disabled).toBe(true)
    await act(async () => answer({ phrases: [], changed: [], costCents: 0 }))
    expect(hookSwitch()!.disabled).toBe(false)
  })

  it('switched, the phrases he checks change - what he typed kept - and it is kept on the video and the phone', () => {
    const onDay = vi.fn()
    act(() => root.render(<Video onDay={onDay} />))
    act(() => button('Timeline editor')!.click())
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    // Off: only what is said after the headline.
    expect(sheetPhrases()).toEqual(['Link in bio.'])
    typeInto(document.querySelector<HTMLTextAreaElement>('.caption-sheet .phrases textarea')!, 'Link in my bio.')

    act(() => hookSwitch()!.click())
    expect(onDay).toHaveBeenLastCalledWith(expect.objectContaining({ hookCaptions: true }))
    expect(lastHookChoice()).toBe(true)
    expect(sheetPhrases()).toEqual(['This app rocks.', 'Link in my bio.'])
    expect(hookSwitch()!.checked).toBe(true)

    act(() => hookSwitch()!.click())
    expect(onDay).toHaveBeenLastCalledWith(expect.objectContaining({ hookCaptions: false }))
    expect(lastHookChoice()).toBe(false)
    expect(sheetPhrases()).toEqual(['Link in my bio.'])
  })

  it('switched on the quick check, Approve takes the hook words too; switched back, Back leaves them out', () => {
    const onFinish = vi.fn()
    act(() => root.render(<Video onDay={() => {}} onFinish={onFinish} />))
    act(() => hookSwitch()!.click())
    act(() => button('Approve')!.click())
    expect(onFinish.mock.calls[0][0]).toBe('with')
    expect((onFinish.mock.calls[0][2] as CaptionWord[]).map((w) => w.text).join(' ')).toBe('This app rocks. Link in bio.')

    act(() => hookSwitch()!.click())
    act(() => button('Back')!.click())
    expect(onFinish.mock.calls[1][0]).toBe(false)
    expect((onFinish.mock.calls[1][2] as CaptionWord[]).map((w) => w.text).join(' ')).toBe('Link in bio.')
  })
})
