// Captions on the hook switched on the edit screen while editing several
// videos at once: it goes for all of them still to check - his answer
// (2026-12-15): "All of them", as the questions page asks once for all.

import { act, useState, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CaptionChecks, START_AGAIN_MS, phraseTexts, shownOf, type CheckInput } from './captionCheck'
import { wasChecked } from './CaptionReview'
import { captionWords, type CaptionWord } from './captions'
import { EditScreen } from './EditScreen'
import { checkingFor, hookRound, lastHookChoice, recheckRound, switchHookCaptions, wordsToCheck, type Checking } from './hookChoice'
import type { RecheckResult } from './posting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const keep = [
  { start: 0, end: 4 },
  { start: 5, end: 10 },
]
/** How long each headline is up: the words before it are the hook. */
const HOOK = 3
const heard: Record<string, { text: string; start: number; end: number }[]> = {
  a: [
    { text: 'This', start: 0.5, end: 0.8 },
    { text: 'app', start: 0.9, end: 1.2 },
    { text: 'rocks.', start: 1.3, end: 1.7 },
    { text: 'Link', start: 6, end: 6.3 },
    { text: 'in', start: 6.4, end: 6.5 },
    { text: 'bio.', start: 6.6, end: 7 },
  ],
  b: [
    { text: 'So', start: 0.5, end: 0.8 },
    { text: 'good.', start: 0.9, end: 1.3 },
    { text: 'Try', start: 6, end: 6.3 },
    { text: 'it', start: 6.4, end: 6.5 },
    { text: 'now.', start: 6.6, end: 7 },
  ],
  c: [
    { text: 'Old', start: 0.5, end: 0.8 },
    { text: 'one.', start: 0.9, end: 1.3 },
    { text: 'Done', start: 6, end: 6.3 },
    { text: 'already.', start: 6.4, end: 7 },
  ],
}
const context = { campaign: 'Moonbrew', brand: [], about: '', angle: '', headline: 'Big news' }

interface Video {
  id: string
  status: 'sorted' | 'approved'
  day: { hookCaptions?: boolean; captions?: CaptionWord[] }
}

/** Claude, by hand: each request waits until answered - or, `atOnce`, answers straight away. */
function claude(atOnce = false) {
  const asked: { input: CheckInput; answer: () => void }[] = []
  const send = vi.fn(
    (input: CheckInput) =>
      new Promise<RecheckResult>((resolve) => {
        const answer = () => resolve({ phrases: input.phrases, changed: [], unsure: [], costCents: 1 })
        asked.push({ input, answer })
        if (atOnce) answer()
      }),
  )
  return { send, asked }
}

/** The round as CampaignApp keeps it: its videos, the edit screen's round
 *  (`reviewing`, the one on screen first), the questions page Back reopens
 *  and its hook answer, what is saved (recordDay), and Claude's checks. */
function makeRound(send: (input: CheckInput) => Promise<RecheckResult>) {
  const state = {
    jobs: [
      { id: 'a', status: 'sorted', day: { hookCaptions: false } },
      { id: 'b', status: 'sorted', day: { hookCaptions: false } },
      // Approved earlier in this round: left out of what is switched.
      { id: 'c', status: 'approved', day: { hookCaptions: false } },
    ] as Video[],
    reviewing: ['a', 'b', 'c'] as string[] | null,
    asking: null as string[] | null,
    askHook: false,
    saved: [] as { id: string; hookCaptions?: boolean }[],
    version: 0,
  }
  const listeners = new Set<() => void>()
  const change = (fields: Partial<typeof state>) => {
    Object.assign(state, fields, { version: state.version + 1 })
    listeners.forEach((l) => l())
  }
  const setDay = (id: string, day: Video['day'], status?: Video['status']) =>
    change({ jobs: state.jobs.map((j) => (j.id === id ? { ...j, day, ...(status ? { status } : {}) } : j)) })
  const checks = new CaptionChecks(send)
  const roundRecheck = { current: 0 }

  const shapeOf = (job: Video, hookOn: boolean) => ({ job: job.id, campaign: 'moonbrew', angle: 'morning', shown: shownOf(HOOK, hookOn) })
  const wordsOf = (job: Video, hookOn: boolean) => wordsToCheck(captionWords(job.day.captions ?? heard[job.id], keep), keep, HOOK, hookOn)
  // CampaignApp.startChecks
  const startChecks = (ids: readonly string[], hookOn: (job: Video) => boolean) => {
    for (const id of ids) {
      const job = state.jobs.find((j) => j.id === id && j.status === 'sorted')
      if (!job) continue
      const words = wordsOf(job, hookOn(job))
      const phrases = phraseTexts(words.shown.map((i) => words.all[i]))
      if (phrases.length > 0) checks.start({ ...shapeOf(job, hookOn(job)), phrases, vocabulary: [], context }, wasChecked(id))
    }
  }
  // CampaignApp.setHookCaptions
  const setHookCaptions = (id: string, on: boolean) => {
    const ids = hookRound(id, state.reviewing, (other) => state.jobs.some((j) => j.id === other && j.status === 'sorted'))
    const days = new Map<string, Video['day']>()
    for (const rid of ids) {
      const job = state.jobs.find((j) => j.id === rid)
      if (!job) continue
      const day = switchHookCaptions(job.day, on)
      days.set(rid, day)
      state.saved.push({ id: rid, hookCaptions: day.hookCaptions })
    }
    change({ jobs: state.jobs.map((j) => (days.has(j.id) ? { ...j, day: days.get(j.id)! } : j)) })
    recheckRound(roundRecheck, ids.slice(1), (later) => startChecks(later.filter((rid) => rid !== state.reviewing?.[0]), (job) => Boolean(job.day.hookCaptions)), START_AGAIN_MS)
  }

  /** The screen CampaignApp shows: the edit screen on the round's first video, the questions page, or the list. */
  function Screen() {
    useSyncExternalStore(
      (l) => {
        listeners.add(l)
        return () => listeners.delete(l)
      },
      () => state.version,
    )
    const [checked, setChecked] = useState<Checking | null>(null)
    if (state.asking) return <p className="questions">Captions on the hook too: {state.askHook ? 'on' : 'off'}</p>
    const round = state.reviewing
    const job = round ? state.jobs.find((j) => j.id === round[0]) : undefined
    if (!round || !job) return <p className="list">Videos</p>
    const on = Boolean(job.day.hookCaptions)
    // CampaignApp's review: worked out once per set of phrases (checkingFor).
    const toCheck = checkingFor(checked, round, job.id, keep, on, () => wordsOf(job, on))
    if (toCheck.key !== checked?.key || toCheck.visit !== checked.visit) setChecked(toCheck)
    const review = toCheck.words
    const shown = review.shown.map((i) => review.all[i])
    const shape = shapeOf(job, on)
    return (
      <EditScreen
        key={job.id}
        id={job.id}
        name={`${job.id}.mov`}
        file={null}
        cuts={{ duration: 10, initial: keep, words: heard[job.id] }}
        shown={shown}
        hook={{ on, onChange: (next) => setHookCaptions(job.id, next) }}
        review={{
          approveLabel: round.length > 1 ? 'Approve & next' : 'Approve',
          onRecheck: (phrases) => checks.ask({ ...shape, phrases, vocabulary: [], context }),
          recheckKey: job.id,
          asked: checks.asked(shape, phraseTexts(shown), wasChecked(job.id)),
        }}
        onKeep={() => {}}
        onChange={(words) => setDay(job.id, { ...job.day, captions: review.merge(words) })}
        onFinish={(how, _cuts, words) => {
          setDay(job.id, { ...job.day, captions: review.merge(words) }, how ? 'approved' : undefined)
          if (how) {
            // nextReview
            const rest = round.slice(1).filter((id) => state.jobs.some((j) => j.id === id && j.status === 'sorted'))
            change({ reviewing: rest.length > 0 ? rest : null })
            return
          }
          // Back: to the questions page, with this video's hook answer.
          change({ askHook: job.day.hookCaptions ?? lastHookChoice(), asking: round.filter((id) => state.jobs.some((j) => j.id === id && j.status === 'sorted')), reviewing: null })
        }}
      />
    )
  }
  return { state, checks, startChecks, Screen }
}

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

const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text) as HTMLButtonElement | undefined
const hookSwitch = () => document.querySelector<HTMLInputElement>('.hook-switch input[type=checkbox]')
const sheetPhrases = () => [...document.querySelectorAll<HTMLTextAreaElement>('.caption-sheet .phrases textarea')].map((t) => t.value)
const settle = () => act(async () => {})
const hookOf = (state: { jobs: Video[] }, id: string) => state.jobs.find((j) => j.id === id)?.day.hookCaptions

describe('"Captions on the hook" switched on the edit screen, editing several at once', () => {
  it('goes for every video of the round still to check - saved on each, remembered for the next questions page', async () => {
    const { send } = claude(true)
    const round = makeRound(send)
    act(() => root.render(<round.Screen />))
    await settle()
    expect(host.textContent).toContain('Approve & next')
    act(() => hookSwitch()!.click())
    expect(hookOf(round.state, 'a')).toBe(true)
    expect(hookOf(round.state, 'b')).toBe(true)
    // Approved already: as it was.
    expect(hookOf(round.state, 'c')).toBe(false)
    expect(round.state.saved).toEqual([
      { id: 'a', hookCaptions: true },
      { id: 'b', hookCaptions: true },
    ])
    expect(lastHookChoice()).toBe(true)
    // The video on screen as before: its hook's phrases come in at once.
    act(() => button('Timeline editor')!.click())
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    expect(sheetPhrases()).toEqual(['This app rocks.', 'Link in bio.'])
  })

  it('the next video opens with the switch as set, its hook phrases there to check', async () => {
    const { send } = claude(true)
    const round = makeRound(send)
    act(() => root.render(<round.Screen />))
    await settle()
    act(() => hookSwitch()!.click())
    act(() => button('Approve & next')!.click())
    await settle()
    expect(round.state.reviewing).toEqual(['b'])
    expect(hookSwitch()!.checked).toBe(true)
    act(() => button('Timeline editor')!.click())
    act(() => (host.querySelector('.caption-sheet-open') as HTMLButtonElement).click())
    expect(sheetPhrases()).toEqual(['So good.', 'Try it now.'])
    // Switched off there: the rest of the round (none left) and this one.
    act(() => hookSwitch()!.click())
    expect(sheetPhrases()).toEqual(['Try it now.'])
    expect(hookOf(round.state, 'b')).toBe(false)
  })

  it("Claude reads the rest of the round again as now set, a moment later - never twice for the same phrases, never the one on screen", async () => {
    const { send, asked } = claude()
    const round = makeRound(send)
    // The questions page started both, the hook off.
    round.startChecks(['a', 'b', 'c'], () => false)
    expect(send).toHaveBeenCalledTimes(2)
    asked.forEach((a) => a.answer())
    act(() => root.render(<round.Screen />))
    await settle()
    expect(send).toHaveBeenCalledTimes(2)

    act(() => hookSwitch()!.click())
    act(() => vi.advanceTimersByTime(START_AGAIN_MS - 1))
    expect(send).toHaveBeenCalledTimes(2)
    act(() => vi.advanceTimersByTime(1))
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls[2][0]).toMatchObject({ job: 'b', shown: 'all', phrases: ['So good.', 'Try it now.'] })

    // Off and on again: each way was asked once already - nothing more.
    act(() => hookSwitch()!.click())
    act(() => vi.advanceTimersByTime(START_AGAIN_MS))
    act(() => hookSwitch()!.click())
    act(() => vi.advanceTimersByTime(START_AGAIN_MS))
    expect(send).toHaveBeenCalledTimes(3)

    // On to the next: it takes that answer - not asked again.
    asked[2].answer()
    await settle()
    act(() => button('Approve & next')!.click())
    await settle()
    expect(hookSwitch()!.checked).toBe(true)
    expect(host.textContent).toContain('Claude read them all')
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('Approve & next before Claude started again: the next video asks for itself, and that is the only time', async () => {
    const { send, asked } = claude()
    const round = makeRound(send)
    round.startChecks(['a', 'b'], () => false)
    asked.forEach((a) => a.answer())
    act(() => root.render(<round.Screen />))
    await settle()
    act(() => hookSwitch()!.click())
    act(() => button('Approve & next')!.click())
    await settle()
    // On the next video, set on: its own captions ask about its phrases now.
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls[2][0]).toMatchObject({ job: 'b', shown: 'all' })
    expect(host.textContent).toContain('Claude is reading the captions')
    act(() => vi.advanceTimersByTime(START_AGAIN_MS))
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('switched off and on again before Claude went: nothing is asked for the way taken back', async () => {
    const { send, asked } = claude()
    const round = makeRound(send)
    round.startChecks(['a', 'b'], () => false)
    asked.forEach((a) => a.answer())
    act(() => root.render(<round.Screen />))
    await settle()
    act(() => hookSwitch()!.click())
    act(() => vi.advanceTimersByTime(START_AGAIN_MS / 2))
    act(() => hookSwitch()!.click())
    act(() => vi.advanceTimersByTime(START_AGAIN_MS))
    expect(hookOf(round.state, 'b')).toBe(false)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('Back to the questions page shows the new answer', async () => {
    const { send } = claude(true)
    const round = makeRound(send)
    act(() => root.render(<round.Screen />))
    await settle()
    act(() => hookSwitch()!.click())
    act(() => button('Back')!.click())
    expect(round.state.asking).toEqual(['a', 'b'])
    expect(host.querySelector('.questions')?.textContent).toBe('Captions on the hook too: on')
  })
})
