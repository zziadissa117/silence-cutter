// Back from the edit screen goes back to the questions page it came from
// (his ask, 2026-12-15) - any other way in, to the list - and the questions
// page after it says what is on the video's timeline.

import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CheckQuestions } from './CheckQuestions'
import { EditScreen } from './EditScreen'
import { autoPictureOf, autoVideoOf, backFromEdit, cameByItself, forNewPlace, picturesOn } from './editRoundTrip'
import type { Job } from './jobs'
import type { Angle, Campaign } from './look'
import type { ManualPicture } from './manualPictures'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (id: string, source: ManualPicture['source'] = { kind: 'phone', name: 'x.png', type: 'image/png' }): ManualPicture => ({ id, source, at: 1, seconds: 2, position: 'middle', widthPct: 40 })

describe('where Back on the edit screen goes', () => {
  const sorted = new Set(['a', 'b', 'c'])
  const toCheck = (id: string) => sorted.has(id)

  it('come from the questions page: back to it, for this video and the rest of its round still to check', () => {
    expect(backFromEdit(['b', 'c'], true, toCheck)).toEqual(['b', 'c'])
    // One approved on the way (Approve & next): not asked again.
    expect(backFromEdit(['x', 'b'], true, toCheck)).toEqual(['b'])
  })

  it('any other way in - a set-up row, the Timeline editor, Edit again, Trybe: the Videos list', () => {
    expect(backFromEdit(['a'], false, toCheck)).toBeNull()
    expect(backFromEdit(null, true, toCheck)).toBeNull()
    expect(backFromEdit(['x'], true, toCheck)).toBeNull()
  })
})

describe('what came up by itself on a kept edit', () => {
  it('knows the pictures and bank videos that came up by themselves from his own', () => {
    expect(autoPictureOf(item('auto-p-pic-1-0'))).toBe('pic-1')
    expect(autoPictureOf(item('auto-b-bank-7-2', { kind: 'bank', pictureId: 'bank-7' }))).toBe('bank-7')
    expect(autoVideoOf(item('auto-v-vid-3-0', { kind: 'video', videoId: 'vid-3' }))).toBe('vid-3')
    expect(cameByItself(item('mine-1'))).toBe(false)
    expect(cameByItself(item('auto-v-vid-3-0'))).toBe(true)
    expect([...picturesOn([item('auto-p-pic-1-0'), item('auto-p-pic-1-1'), item('auto-b-bank-7-0'), item('mine-1')])]).toEqual(['pic-1', 'bank-7'])
  })

  it('a new "Goes to": the old campaign\'s come off, his own stay, what he took off stays off', () => {
    const day: { picturesByHand?: boolean; overlays?: ManualPicture[]; skipPictures?: string[]; skipPops?: string[] } = {
      picturesByHand: true,
      overlays: [item('auto-p-toyota-0'), item('mine-1'), item('auto-v-clip-0', { kind: 'video', videoId: 'clip' })],
      skipPictures: ['old'],
    }
    // The old campaign offered Toyota and Siri, and the bank video "clip" and "intro".
    const offered = [item('auto-p-toyota-0'), item('auto-p-siri-0'), item('auto-v-clip-0'), item('auto-v-intro-0')]
    const { day: moved, dropped } = forNewPlace(day, offered)
    expect(moved.overlays?.map((o) => o.id)).toEqual(['mine-1'])
    expect(moved.picturesByHand).toBeUndefined()
    expect(moved.skipPictures).toEqual(['old', 'siri'])
    expect(moved.skipPops).toEqual(['intro'])
    expect(dropped.map((o) => o.id)).toEqual(['auto-p-toyota-0', 'auto-v-clip-0'])
  })

  it('a video never edited is left as it is', () => {
    const day = { skipPictures: ['a'] }
    expect(forNewPlace(day, [item('auto-p-b-0')])).toEqual({ day, dropped: [] })
  })
})

// The flow as CampaignApp has it: the list, the questions page, the edit
// screen - and where each Back goes.
const angle = { id: 'a1', name: 'Main', headline: { style: 'box', text: '' } } as unknown as Angle
const campaign = { id: 'c1', name: 'Inflow', angles: [angle] } as unknown as Campaign
const words = [
  { text: 'This', start: 0.5, end: 0.8 },
  { text: 'app', start: 0.9, end: 1.2 },
  { text: 'rocks.', start: 1.3, end: 1.7 },
]
const job = {
  id: 'j1',
  name: 'j1.mov',
  campaignId: 'c1',
  angleId: 'a1',
  label: 'Inflow',
  headlineText: '',
  status: 'sorted',
  phase: 'cutting',
  progress: 0,
  day: { plan: { keep: [{ start: 0, end: 4 }], duration: 5, words, checks: [] } },
} as unknown as Job

function Flow({ onFinish }: { onFinish?: (how: unknown) => void }) {
  const [asking, setAsking] = useState<string[] | null>(null)
  const [reviewing, setReviewing] = useState<string[] | null>(null)
  const [fromQuestions, setFromQuestions] = useState(false)
  const none = () => {}
  if (asking) {
    return (
      <CheckQuestions
        videos={[job]}
        campaigns={[campaign]}
        hasHook={() => false}
        pictures={() => []}
        onSkipPicture={none}
        onChoose={none}
        onHeadline={none}
        onHeadlineDone={none}
        onHeadlineStyle={none}
        onMusic={none}
        onNext={() => {
          setAsking(null)
          setFromQuestions(true)
          setReviewing(asking)
        }}
        onCancel={() => {
          setAsking(null)
          setFromQuestions(false)
        }}
      />
    )
  }
  if (reviewing) {
    return (
      <EditScreen
        id="j1"
        name="j1.mov"
        file={null}
        cuts={{ duration: 5, initial: [{ start: 0, end: 4 }], words }}
        shown={words}
        review={{ approveLabel: 'Approve' }}
        onKeep={none}
        onChange={none}
        onFinish={(how) => {
          onFinish?.(how)
          if (how) return setReviewing(null)
          const questions = backFromEdit(reviewing, fromQuestions, () => true)
          if (questions) setAsking(questions)
          setReviewing(null)
        }}
      />
    )
  }
  return (
    <ul className="vlist">
      <button type="button" onClick={() => setAsking(['j1'])}>
        Edit
      </button>
      <button
        type="button"
        onClick={() => {
          setFromQuestions(false)
          setReviewing(['j1'])
        }}
      >
        Edit set up
      </button>
    </ul>
  )
}

describe('Back on the edit screen, in the flow', () => {
  let host: HTMLElement
  let root: Root
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text) as HTMLButtonElement
  const screen = () => (host.querySelector('.check-questions') ? 'questions' : host.querySelector('.cuts') ? 'edit' : host.querySelector('.vlist') ? 'list' : 'none')

  beforeEach(() => {
    window.scrollTo = vi.fn() as never
    localStorage.clear()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('from the questions page: back to it, and its own Back to the list', () => {
    const onFinish = vi.fn()
    act(() => root.render(<Flow onFinish={onFinish} />))
    act(() => button('Edit').click())
    expect(screen()).toBe('questions')
    act(() => button('Next').click())
    expect(screen()).toBe('edit')
    act(() => button('Back').click())
    // His edit is kept on the way (keepEdit, with Back as false).
    expect(onFinish).toHaveBeenCalledWith(false)
    expect(screen()).toBe('questions')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    // And round again, as many times as he likes.
    act(() => button('Next').click())
    expect(screen()).toBe('edit')
    act(() => button('Back').click())
    expect(screen()).toBe('questions')
    act(() => button('Videos').click())
    expect(screen()).toBe('list')
  })

  it('any other way in: Back is the list', () => {
    act(() => root.render(<Flow />))
    act(() => button('Edit set up').click())
    expect(screen()).toBe('edit')
    act(() => button('Back').click())
    expect(screen()).toBe('list')
    // A questions round that ended on the list doesn't carry over.
    act(() => button('Edit').click())
    act(() => button('Videos').click())
    act(() => button('Edit set up').click())
    act(() => button('Back').click())
    expect(screen()).toBe('list')
  })
})
