// The captions' phrases in a sheet over the screen (his ask, 2026-11-13):
// see-through, half or three quarters of the screen, closed and opened, kept
// as he leaves it, and on the keyboard while he types.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CaptionReview } from './CaptionReview'
import { CaptionSheet } from './CaptionSheet'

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
  { text: 'This', start: 1, end: 1.2 },
  { text: 'app', start: 1.3, end: 1.5 },
  { text: 'rocks.', start: 1.6, end: 2 },
  { text: 'Link', start: 3, end: 3.2 },
  { text: 'in', start: 3.3, end: 3.4 },
  { text: 'bio.', start: 3.5, end: 3.8 },
]

const review = () =>
  act(async () =>
    root.render(
      <CaptionReview name="take.mov" file={null} initial={words} approveLabel="Approve" onChange={() => {}} onApprove={() => {}} onSkip={() => {}} onClose={() => {}} />,
    ),
  )
const sheet = () => document.querySelector('.caption-sheet') as HTMLElement | null

describe("the captions' sheet", () => {
  it('has no "Captions on the hook" switch on the checks other than the edit screen (batch clips, Two of you, Motion graphics, Trial reels)', async () => {
    await review()
    expect(sheet()).not.toBeNull()
    expect(document.querySelector('.hook-switch')).toBeNull()
    act(() => root.unmount())
    root = createRoot(host)
    // The quick check on a page of its own video (Motion graphics, Trial reels).
    const embedded = { seek: vi.fn(), playFrom: vi.fn(), subscribe: () => () => {}, onTyping: vi.fn() }
    await act(async () =>
      root.render(
        <CaptionReview name="take.mov" file={null} initial={words} approveLabel="Approve" quick embedded={embedded} onChange={() => {}} onApprove={() => {}} onSkip={() => {}} onClose={() => {}} />,
      ),
    )
    expect(host.querySelector('.quick-foot')).not.toBeNull()
    expect(document.querySelector('.hook-switch')).toBeNull()
  })

  it('opens on a caption check over the screen, closes, and stays as he left it', async () => {
    await review()
    // Over the whole screen (on the page's body), not in the page's flow.
    expect(sheet()?.parentElement).toBe(document.body)
    expect([...sheet()!.querySelectorAll('textarea')].map((t) => t.value)).toEqual(['This app rocks.', 'Link in bio.'])
    // Open: only the sheet's own arrow; no row saying "Captions" over the screen.
    expect(host.querySelector('.caption-sheet-open')).toBeNull()
    expect(sheet()!.textContent).not.toContain('Captions')
    await act(async () => (sheet()!.querySelector('[aria-label="Close the captions"]') as HTMLButtonElement).click())
    expect(sheet()).toBeNull()
    // The approve and the look are the page's, the screen his.
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Approve')).toBe(true)
    act(() => root.unmount())
    root = createRoot(host)
    await review()
    expect(sheet()).toBeNull()
    await act(async () => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    expect(sheet()).toBeTruthy()
  })

  it('half the screen or three quarters, from its grip - kept for next time', async () => {
    await act(async () => root.render(<CaptionSheet open title="Captions" onClose={() => {}}>phrases</CaptionSheet>))
    expect(sheet()?.classList.contains('tall')).toBe(false)
    await act(async () => (sheet()!.querySelector('.caption-sheet-grip') as HTMLButtonElement).click())
    expect(sheet()?.classList.contains('tall')).toBe(true)
    expect(localStorage.getItem('captions.sheetTall')).toBe('true')
  })

  it('sits on the keyboard while he types', async () => {
    const listeners: (() => void)[] = []
    const vv = { height: 844, offsetTop: 0, addEventListener: (_: string, f: () => void) => listeners.push(f), removeEventListener: () => {} }
    vi.stubGlobal('visualViewport', vv)
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true })
    await act(async () => root.render(<CaptionSheet open title="Captions" onClose={() => {}}>phrases</CaptionSheet>))
    expect(sheet()!.style.bottom).toBe('')
    // The keyboard comes up: 336 px of the screen left above it.
    vv.height = 508
    await act(async () => listeners.forEach((f) => f()))
    expect(sheet()!.style.bottom).toBe('336px')
    expect(parseFloat(sheet()!.style.height)).toBeLessThanOrEqual(508 - 64)
    vi.unstubAllGlobals()
  })
})

describe("the caption look (style and size), his ask 2026-12-15", () => {
  const look = (lookInSheet: boolean, onCaptionStyle = vi.fn(), onSize = vi.fn()) =>
    act(async () =>
      root.render(
        <CaptionReview
          name="take.mov"
          file={null}
          initial={words}
          approveLabel="Approve"
          captionStyle="word"
          onCaptionStyle={onCaptionStyle}
          size="normal"
          onSize={onSize}
          lookInSheet={lookInSheet}
          onChange={() => {}}
          onApprove={() => {}}
          onSkip={() => {}}
          onClose={() => {}}
        />,
      ),
    )

  it('is at the bottom of the sheet, under the phrases, where the page asks for it (the edit screen)', async () => {
    const onCaptionStyle = vi.fn()
    const onSize = vi.fn()
    await look(true, onCaptionStyle, onSize)
    const foot = sheet()!.querySelector('.caption-sheet-foot')!
    expect(foot).not.toBeNull()
    expect(foot.previousElementSibling?.classList.contains('caption-sheet-body')).toBe(true)
    expect([...foot.querySelectorAll('.caption-style button')].map((b) => b.textContent)).toEqual(['Classic', 'One word', 'Highlight', 'Phrase'])
    expect([...foot.querySelectorAll('.caption-size button')].map((b) => b.textContent)).toEqual(['Small', 'Normal', 'Large', 'Huge'])
    await act(async () => ([...foot.querySelectorAll('button')].find((b) => b.textContent === 'Highlight') as HTMLButtonElement).click())
    await act(async () => ([...foot.querySelectorAll('button')].find((b) => b.textContent === 'Large') as HTMLButtonElement).click())
    expect(onCaptionStyle).toHaveBeenCalledWith('highlight')
    expect(onSize).toHaveBeenCalledWith('large')
    // Not twice: nothing of it left under the video.
    expect(host.querySelector('.review-look .caption-style')).toBeNull()
    expect(host.querySelector('.review-look .caption-size')).toBeNull()
  })

  it('stays under the video everywhere else (the Batch clip check, Two of you, Motion graphics)', async () => {
    await look(false)
    expect(sheet()!.querySelector('.caption-sheet-foot')).toBeNull()
    expect(host.querySelector('.review-look .caption-style')).not.toBeNull()
    expect(host.querySelector('.review-look .caption-size')).not.toBeNull()
  })
})

describe('the sheet keeps clear of the video', () => {
  it('starts under the video, between 28% and 55% of the screen', async () => {
    const { sheetUnderVideo } = await import('./CaptionSheet')
    expect(sheetUnderVideo(664, 466)).toBe(192)
    expect(sheetUnderVideo(844, 300)).toBe(Math.round(844 * 0.55))
    expect(sheetUnderVideo(664, 600)).toBe(Math.round(664 * 0.28))
    expect(sheetUnderVideo(664, null)).toBeNull()
  })
})
