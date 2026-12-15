// Claude checks a video's captions by itself the first time they open, and
// what he types meanwhile stays his.

import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { phraseTexts, type AskedCheck } from './captionCheck'
import { CaptionReview, markChecked } from './CaptionReview'
import type { CaptionWord } from './captions'
import type { RecheckResult } from './posting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const words = [
  { text: 'I', start: 1, end: 1.1 },
  { text: 'use', start: 1.2, end: 1.4 },
  { text: 'virtues.', start: 1.5, end: 2 },
  { text: 'Go', start: 3, end: 3.2 },
  { text: 'by', start: 3.3, end: 3.5 },
  { text: 'it.', start: 3.6, end: 4 },
]

async function show(onRecheck: (phrases: string[]) => Promise<RecheckResult>) {
  await act(async () =>
    root.render(
      <CaptionReview
        name="take.mov"
        file={null}
        initial={words}
        approveLabel="Approve"
        onChange={() => {}}
        onApprove={() => {}}
        onSkip={() => {}}
        onClose={() => {}}
        onRecheck={onRecheck}
        recheckKey="job-1"
      />,
    ),
  )
}

// The phrases are in their sheet over the screen (CaptionSheet.tsx), open on a caption check.
const boxes = () => [...document.querySelectorAll('.caption-sheet textarea')] as HTMLTextAreaElement[]

describe("Claude's check of the captions", () => {
  it('lets its answer go when the phrases were replaced while it read (the edit screen started them again)', async () => {
    let answer: () => void = () => {}
    const onRecheck = vi.fn((phrases: string[]) => new Promise<RecheckResult>((resolve) => (answer = () => resolve({ phrases: phrases.map((p) => p.toUpperCase()), changed: [0, 1], costCents: 1 }))))
    const onChange = vi.fn()
    await act(async () =>
      root.render(
        <CaptionReview name="take.mov" file={null} initial={words} approveLabel="Approve" onChange={onChange} onApprove={() => {}} onSkip={() => {}} onClose={() => {}} onRecheck={onRecheck} recheckKey="job-1" />,
      ),
    )
    expect(onRecheck).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
    await act(async () => answer())
    expect(onChange).not.toHaveBeenCalled()
    root = createRoot(host)
  })

  it('runs by itself when they open, once a video', async () => {
    const onRecheck = vi.fn(async (phrases: string[]) => ({ phrases: phrases.map((p) => p.replace('virtues', 'Vertus').replace('by', 'buy')), changed: [0, 1], costCents: 1 }))
    await show(onRecheck)
    expect(onRecheck).toHaveBeenCalledTimes(1)
    expect(boxes().map((b) => b.value).join(' ')).toContain('Vertus')
    expect(document.body.textContent).toContain('Claude fixed')
    act(() => root.unmount())
    root = createRoot(host)
    await show(onRecheck)
    expect(onRecheck).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('Check again with Claude')
    // Its cost said once: "about 1¢", never "about about 1¢".
    expect(document.body.textContent).not.toContain('about about')
    expect(document.body.textContent).toMatch(/· (about \d+¢|under 1¢) of credits/)
  })

  it('leaves a phrase he typed into while it checked', async () => {
    let answer: (r: RecheckResult) => void = () => {}
    const onRecheck = vi.fn((phrases: string[]) => new Promise<RecheckResult>((resolve) => (answer = () => resolve({ phrases: phrases.map((p) => p.toUpperCase()), changed: phrases.map((_, i) => i), costCents: 1 }))))
    await show(onRecheck)
    const first = boxes()[0]
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(first, 'I use Vertus.')
      first.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => answer({} as RecheckResult))
    expect(boxes()[0].value).toBe('I use Vertus.')
    expect(boxes().slice(1).some((b) => b.value === b.value.toUpperCase() && /[A-Z]/.test(b.value))).toBe(true)
  })
})

describe("Claude's check asked before the captions opened (the questions page, his ask 2026-12-15)", () => {
  async function open(fields: { asked?: AskedCheck; onRecheck?: (phrases: string[]) => Promise<RecheckResult>; onChange?: (words: CaptionWord[]) => void }) {
    await act(async () =>
      root.render(
        <CaptionReview
          name="take.mov"
          file={null}
          initial={words}
          approveLabel="Approve"
          onChange={fields.onChange ?? (() => {})}
          onApprove={() => {}}
          onSkip={() => {}}
          onClose={() => {}}
          onRecheck={fields.onRecheck ?? vi.fn(async () => ({ phrases: [], changed: [], costCents: 0 }))}
          recheckKey="job-1"
          asked={fields.asked}
        />,
      ),
    )
  }

  it('reads exactly the phrases the questions page sent', async () => {
    const onRecheck = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 }))
    await open({ onRecheck })
    expect(onRecheck).toHaveBeenCalledWith(phraseTexts(words))
  })

  it('answered already: its fixes are in and marked at once, nothing asked again', async () => {
    const onRecheck = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 }))
    const onChange = vi.fn()
    const answered = { texts: ['I use Vertus.', 'Go by it.'], changed: [0], unsure: [], before: ['I use virtues.', 'Go by it.'], cents: 1 }
    await open({ onRecheck, onChange, asked: { answered } })
    expect(onRecheck).not.toHaveBeenCalled()
    expect(boxes()[0].value).toBe('I use Vertus.')
    expect(document.body.textContent).toContain('Claude fixed 1 phrase')
    // Kept with the rest of his captions straight away.
    const saved = onChange.mock.calls[onChange.mock.calls.length - 1][0] as CaptionWord[]
    expect(saved.map((w) => w.text).join(' ')).toBe('I use Vertus. Go by it.')
    expect(document.body.textContent).toContain('Check again with Claude')
  })

  it("on its way: waited for, even on a video checked before - and never asked twice", async () => {
    markChecked('job-1')
    const onRecheck = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 }))
    let answer: (r: RecheckResult) => void = () => {}
    const waiting = new Promise<RecheckResult>((resolve) => (answer = resolve))
    await open({ onRecheck, asked: { waiting } })
    expect(document.body.textContent).toContain('Claude is checking')
    await act(async () => answer({ phrases: ['I use Vertus.', 'Go by it.'], changed: [0], costCents: 1 }))
    expect(boxes()[0].value).toBe('I use Vertus.')
    expect(onRecheck).not.toHaveBeenCalled()
  })

  it('an answer that comes after they closed is never put on them', async () => {
    let answer: (r: RecheckResult) => void = () => {}
    const onRecheck = vi.fn(() => new Promise<RecheckResult>((resolve) => (answer = resolve)))
    const onChange = vi.fn()
    await open({ onRecheck, onChange })
    act(() => root.unmount())
    root = createRoot(host)
    await act(async () => answer({ phrases: ['I use Vertus.', 'Go by it.'], changed: [0], costCents: 1 }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('under StrictMode, waited for once and put in once', async () => {
    const onRecheck = vi.fn(async (phrases: string[]) => ({ phrases, changed: [], costCents: 0 }))
    const onChange = vi.fn()
    let answer: (r: RecheckResult) => void = () => {}
    const waiting = new Promise<RecheckResult>((resolve) => (answer = resolve))
    await act(async () =>
      root.render(
        <StrictMode>
          <CaptionReview name="take.mov" file={null} initial={words} approveLabel="Approve" onChange={onChange} onApprove={() => {}} onSkip={() => {}} onClose={() => {}} onRecheck={onRecheck} recheckKey="job-1" asked={{ waiting }} />
        </StrictMode>,
      ),
    )
    await act(async () => answer({ phrases: ['I use Vertus.', 'Go by it.'], changed: [0], costCents: 1 }))
    expect(onRecheck).not.toHaveBeenCalled()
    expect(boxes()[0].value).toBe('I use Vertus.')
    expect(new Set(onChange.mock.calls.map((c) => (c[0] as CaptionWord[]).map((w) => w.text).join(' ')))).toEqual(new Set(['I use Vertus. Go by it.']))
  })
})
