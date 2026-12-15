// Claude's caption check starts on the questions page and the edit screen
// takes its answer: one request per thing asked, never two, a failed one
// asked again (his ask, 2026-12-15).

import { StrictMode, act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import { CaptionChecks, answerOn, marksFrom, phraseTexts, shownOf, type CheckInput } from './captionCheck'
import type { RecheckResult } from './posting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const context = { campaign: 'Moonbrew', brand: ['Moonbrew'], about: '', angle: '', headline: 'This app fixed my mornings' }

const input = (fields: Partial<CheckInput> = {}): CheckInput => ({
  job: 'job1',
  campaign: 'moonbrew',
  angle: 'morning',
  shown: 'after 3',
  phrases: ['it changed my mornings.', 'Go try moon brew.'],
  vocabulary: ['Moonbrew'],
  context,
  ...fields,
})

/** Claude, by hand: each request waits until answered or failed. */
function claude() {
  const asked: { input: CheckInput; answer: (r?: Partial<RecheckResult>) => void; fail: (e: Error) => void }[] = []
  const send = vi.fn(
    (sent: CheckInput) =>
      new Promise<RecheckResult>((resolve, reject) =>
        asked.push({
          input: sent,
          answer: (r = {}) => resolve({ phrases: sent.phrases.map((p) => p.replace('moon brew', 'Moonbrew')), changed: sent.phrases.flatMap((p, i) => (p.includes('moon brew') ? [i] : [])), unsure: [], costCents: 1, ...r }),
          fail: reject,
        }),
      ),
  )
  return { send, asked }
}

const settle = () => act(async () => {})

describe("Claude's caption check, one per thing asked", () => {
  it('started on the questions page, then asked by the edit screen: one request, one answer', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    expect(checks.start(input())).toBe(true)
    expect(checks.start(input())).toBe(false)
    const fromEditScreen = checks.ask(input())
    expect(send).toHaveBeenCalledTimes(1)
    asked[0].answer()
    expect((await fromEditScreen).phrases[1]).toBe('Go try Moonbrew.')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('a change to what Claude reads is a new check: another campaign, angle, or the hook', () => {
    const { send } = claude()
    const checks = new CaptionChecks(send, 10)
    checks.start(input())
    expect(checks.start(input({ campaign: 'fitpocket' }))).toBe(true)
    expect(checks.start(input({ angle: 'general' }))).toBe(true)
    expect(checks.start(input({ shown: 'all', phrases: ['Okay so I found this', 'it changed my mornings.', 'Go try moon brew.'] }))).toBe(true)
    expect(send).toHaveBeenCalledTimes(4)
    // His own fixes since change nothing: the same video set the same way.
    expect(checks.start(input({ phrases: ['it changed my mornings!', 'Go try Moonbrew.'] }))).toBe(false)
    expect(send).toHaveBeenCalledTimes(4)
  })

  it('the hook switched and back again: the first check is still the one', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send, 10)
    const withHook = { shown: 'all', phrases: ['Okay so I found this', 'it changed my mornings.', 'Go try moon brew.'] }
    checks.start(input())
    checks.start(input(withHook))
    asked[0].answer()
    asked[1].answer()
    await settle()
    expect(checks.start(input())).toBe(false)
    expect(checks.start(input(withHook))).toBe(false)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('a failed check is asked again - on Next, or by the edit screen', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].fail(new Error('No connection.'))
    await settle()
    expect(checks.start(input())).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
    asked[1].fail(new Error('No connection.'))
    await settle()
    const again = checks.ask(input())
    expect(send).toHaveBeenCalledTimes(3)
    asked[2].answer()
    expect((await again).changed).toEqual([1])
  })

  it('asked again on an answered check: asked anew; one on its way is the same one', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    const first = checks.ask(input())
    expect(checks.ask(input())).toBe(first)
    asked[0].answer()
    await first
    void checks.ask(input())
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('a video Claude checked before this session is not checked again by the questions page', () => {
    const { send } = claude()
    const checks = new CaptionChecks(send)
    expect(checks.start(input(), true)).toBe(false)
    expect(send).not.toHaveBeenCalled()
    // Asked about this session (the edit screen's own check), then set another way: checked again.
    void checks.ask(input())
    expect(checks.start(input({ campaign: 'fitpocket' }), true)).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('nothing to read sends nothing', async () => {
    const { send } = claude()
    const checks = new CaptionChecks(send)
    expect(checks.start(input({ phrases: [] }))).toBe(false)
    expect(await checks.ask(input({ phrases: [] }))).toEqual({ phrases: [], changed: [], costCents: 0 })
    expect(send).not.toHaveBeenCalled()
  })

  it('Edit N: a few at a time, in order - the video he is on goes at once', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send, 2)
    for (const job of ['a', 'b', 'c', 'd']) checks.start(input({ job }))
    expect(asked.map((a) => a.input.job)).toEqual(['a', 'b'])
    checks.hurry('d')
    expect(asked.map((a) => a.input.job)).toEqual(['a', 'b', 'd'])
    asked[0].answer()
    await settle()
    expect(asked.map((a) => a.input.job)).toEqual(['a', 'b', 'd', 'c'])
  })

  it('a video set another way before its turn: the old one is never sent', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send, 1)
    checks.start(input({ job: 'a' }))
    checks.start(input({ job: 'b' }))
    checks.start(input({ job: 'b', campaign: 'fitpocket' }))
    asked[0].answer()
    await settle()
    expect(asked.map((a) => [a.input.job, a.input.campaign])).toEqual([
      ['a', 'moonbrew'],
      ['b', 'fitpocket'],
    ])
  })

  it('Edit N, the hook switched on and off again before their turn: the hook\'s checks still waiting are never sent', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send, 2)
    for (const job of ['a', 'b', 'c']) checks.start(input({ job }))
    // On: the hook's checks wait behind the first two.
    for (const job of ['a', 'b', 'c']) checks.start(input({ job, shown: 'all' }))
    // Off again: as first asked - nothing waiting for the hook is sent.
    for (const job of ['a', 'b', 'c']) checks.start(input({ job }))
    for (let i = 0; i < 6 && asked.length > i; i++) {
      asked[i].answer()
      await settle()
    }
    expect(asked.map((a) => [a.input.job, a.input.shown])).toEqual([
      ['a', 'after 3'],
      ['b', 'after 3'],
      ['c', 'after 3'],
    ])
  })

  it('he left the questions page: the checks still waiting their turn are never sent', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send, 2)
    for (const job of ['a', 'b', 'c', 'd']) checks.start(input({ job }))
    checks.drop()
    asked[0].answer()
    asked[1].answer()
    await settle()
    expect(asked.map((a) => a.input.job)).toEqual(['a', 'b'])
    // Opened again later: asked then.
    expect(checks.start(input({ job: 'c' }))).toBe(true)
    expect(asked.map((a) => a.input.job)).toEqual(['a', 'b', 'c'])
  })

  it('the hook switched off after Claude was asked with it on: every phrase read already - not paid for twice', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    const all = ['Okay so I found this', 'it changed my mornings.', 'Go try moon brew.']
    const after = all.slice(1)
    expect(checks.start(input({ shown: 'all', phrases: all }))).toBe(true)
    expect(checks.start(input({ phrases: after }))).toBe(false)
    // The edit screen, the hook off: waits on the one on its way.
    const got = checks.asked(input(), after)
    expect(got && 'waiting' in got).toBe(true)
    asked[0].answer()
    const answer = await (got as { waiting: Promise<RecheckResult> }).waiting
    expect(answer).toEqual({ phrases: ['it changed my mornings.', 'Go try Moonbrew.'], changed: [1], unsure: [], costCents: 1 })
    // Answered: its marks, and still one request.
    expect(checks.asked(input(), after)).toEqual({ answered: { texts: ['it changed my mornings.', 'Go try Moonbrew.'], changed: [1], unsure: [], before: after, cents: 1 } })
    expect(checks.start(input({ phrases: after }))).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
    // Its fix put in since (the edit screen), then the hook switched off
    // there and Back: still read - Claude wrote it.
    expect(checks.start(input({ phrases: ['it changed my mornings.', 'Go try Moonbrew.'] }))).toBe(false)
    // His own words typed since: Claude never read those.
    expect(checks.start(input({ phrases: ['it changed my mornings!', 'Go try Moonbrew.'] }))).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
    // The hook on again where Claude never read it: a new check.
    expect(checks.start(input({ job: 'job2', phrases: after }))).toBe(true)
    expect(checks.start(input({ job: 'job2', shown: 'all', phrases: all }))).toBe(true)
    expect(send).toHaveBeenCalledTimes(4)
  })

  it('started from an effect under StrictMode (run twice): one request', async () => {
    const { send } = claude()
    const checks = new CaptionChecks(send)
    function Page() {
      useEffect(() => {
        checks.start(input())
      }, [])
      return null
    }
    const host = document.createElement('div')
    const root = createRoot(host)
    await act(async () =>
      root.render(
        <StrictMode>
          <Page />
        </StrictMode>,
      ),
    )
    expect(send).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })
})

describe('what the edit screen starts from', () => {
  const texts = ['it changed my mornings.', 'Go try moon brew.']

  it("waits on the check still on its way - the same promise each time it's drawn", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    const first = checks.asked(input(), texts)
    expect(first && 'waiting' in first).toBe(true)
    const again = checks.asked(input(), texts)
    expect(again && 'waiting' in again && first && 'waiting' in first && again.waiting === first.waiting).toBe(true)
    asked[0].answer()
    const answer = await (first as { waiting: Promise<RecheckResult> }).waiting
    expect(answer.changed).toEqual([1])
  })

  it("answered before it opened: Claude's fixes to put in, marked", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].answer({ unsure: [0] })
    await settle()
    const got = checks.asked(input(), texts)
    expect(got).toEqual({ answered: { texts: ['it changed my mornings.', 'Go try Moonbrew.'], changed: [1], unsure: [0], before: texts, cents: 1 } })
  })

  it('opened again (Back, then Next): its marks are still there, nothing put in twice', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].answer()
    await settle()
    checks.seen('job1', 'it changed my mornings. Go try Moonbrew.')
    const fixed = ['it changed my mornings.', 'Go try Moonbrew.']
    expect(checks.asked(input(), fixed)).toEqual({ answered: { texts: fixed, changed: [1], unsure: [], before: texts, cents: 1 } })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("a fix he took back (Undo) is not put back by itself - nor is that phrase said to be Claude's", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    checks.start(input({ job: 'job2' }))
    asked[0].answer()
    asked[1].answer({ unsure: [0] })
    await settle()
    for (const job of ['job1', 'job2']) {
      checks.seen(job, 'it changed my mornings. Go try Moonbrew.')
      // Undo: back to what was heard.
      checks.seen(job, 'it changed my mornings. Go try moon brew.')
    }
    // Nothing else to point out: no "Claude found nothing to fix" either.
    expect(checks.asked(input(), texts, true)).toBeUndefined()
    // Something else Claude marked: still shown, the fix still not put back.
    const got = checks.asked(input({ job: 'job2' }), texts, true)
    expect(got).toEqual({ answered: { texts, changed: [], unsure: [0], before: texts, cents: 1 } })
  })

  it("a fix he took back is not put back by a check still on its way either (asked again for another campaign, or the hook)", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].answer()
    await settle()
    checks.seen('job1', 'it changed my mornings. Go try Moonbrew.')
    // Undo, then Goes to another campaign: Claude reads it again.
    checks.seen('job1', 'it changed my mornings. Go try moon brew.')
    checks.start(input({ angle: 'money' }))
    const got = checks.asked(input({ angle: 'money' }), texts, true)
    asked[1].answer()
    const answer = await (got as { waiting: Promise<RecheckResult> }).waiting
    expect(answer.phrases).toEqual(texts)
    expect(answer.changed).toEqual([])
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("the cuts changed while Claude read: its answer lands on the phrases still there", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    const got = checks.asked(input(), ['Go try moon brew.'])
    asked[0].answer()
    const answer = await (got as { waiting: Promise<RecheckResult> }).waiting
    expect(answer).toEqual({ phrases: ['Go try Moonbrew.'], changed: [0], unsure: [], costCents: 1 })
  })

  it('phrases switched on since (the hook) that Claude never read: nothing, so the captions ask themselves', async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].answer({ phrases: texts, changed: [] })
    await settle()
    const withHook = ['Okay so I found this', ...texts]
    expect(checks.asked(input({ shown: 'all' }), withHook)).toBeUndefined()
    // Checked before (they won't ask): what Claude did mark is still shown.
    asked.length = 0
    checks.start(input({ job: 'job2' }))
    asked[0].answer()
    await settle()
    const marked = checks.asked(input({ job: 'job2', shown: 'all' }), withHook, true)
    expect(marked && 'answered' in marked && marked.answered.changed).toEqual([2])
  })

  it("another campaign's answer is not this campaign's", async () => {
    const { send, asked } = claude()
    const checks = new CaptionChecks(send)
    checks.start(input())
    asked[0].answer()
    await settle()
    expect(checks.asked(input({ campaign: 'fitpocket' }), texts)).toBeUndefined()
  })
})

describe('putting an answer on the phrases there now', () => {
  const result: RecheckResult = { phrases: ['A b.', 'C D.', 'e f.'], changed: [1], unsure: [2], costCents: 2 }

  it('reads an answer for phrases that moved', () => {
    expect(answerOn(['e f.', 'c d.'], ['a b.', 'c d.', 'e f.'], result)).toEqual({ phrases: ['e f.', 'C D.'], changed: [1], unsure: [0], costCents: 2 })
  })

  it('the newest answer decides; an older one may have written the phrase', () => {
    const older = { asked: ['a b.', 'c d.'], result: { phrases: ['a b.', 'C D.'], changed: [1], unsure: [], costCents: 1 } }
    const newer = { asked: ['x y.', 'a b.', 'C D.'], result: { phrases: ['X Y.', 'a b.', 'C D.'], changed: [0], unsure: [1], costCents: 3 } }
    const marks = marksFrom(['x y.', 'a b.', 'C D.'], [newer, older])
    expect(marks).toEqual({ texts: ['X Y.', 'a b.', 'C D.'], changed: [0, 2], unsure: [1], before: ['x y.', 'a b.', 'c d.'], cents: 3, covered: 3 })
  })

  it("an answer that didn't line up says so", () => {
    const marks = marksFrom(['a b.'], [{ asked: ['a b.'], result: { phrases: ['a b.'], changed: [], costCents: 1, error: "Claude's answer didn't line up" } }])
    expect(marks?.error).toBe("Claude's answer didn't line up")
    expect(marks?.unsure).toBeUndefined()
  })

  it('groups phrases as the captions do', () => {
    const words = ['I', 'use', 'virtues.', 'Go', 'by', 'it.'].map((text, i) => ({ text, start: i < 3 ? 1 + i * 0.3 : 3 + (i - 3) * 0.3, end: i < 3 ? 1.2 + i * 0.3 : 3.2 + (i - 3) * 0.3 }))
    expect(phraseTexts(words)).toEqual(['I use virtues.', 'Go by it.'])
    expect(shownOf(3, false)).toBe('after 3')
    expect(shownOf(3, true)).toBe('all')
    expect(shownOf(0, false)).toBe('all')
  })
})
