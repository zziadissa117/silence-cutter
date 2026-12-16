// The edit screen opens at the very start when the video has a video before
// it. Asked "When a video already has a video before it, the edit screen
// opens at your first word, so Play starts after that clip (you slide back
// to see it). Open at the very start instead, so Play shows the clip
// first?", his answer (2026-12-15): "Open at the very start". Here as
// CampaignApp has it: the questions page, Next, the quick check, its
// Timeline editor - and round again after Back.

import { act, useState, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CaptionWord } from './captions'
import { CheckQuestions } from './CheckQuestions'
import type { ClipInfo } from './clips'
import { ClipsField } from './ClipsField'
import type { EndClips } from './CutsEditor'
import { EditScreen } from './EditScreen'
import { backFromEdit } from './editRoundTrip'
import type { EndState } from './endClips'
import type { Job } from './jobs'
import type { Angle, Campaign } from './look'
import type { PlaySegment } from './playClock'
import type { RecheckResult } from './posting'

// A pretend Cutter's Play: the clips joined on ready at once, the segments
// it is asked to play kept, nothing drawn.
const { runs, joins } = vi.hoisted(() => ({
  runs: [] as { segs: PlaySegment[]; stopped: boolean }[],
  joins: new Map<string, Blob | null>(),
}))
vi.mock('./previewPlayer', () => {
  class PreviewPlayer {
    static async open() {
      return new PreviewPlayer()
    }
    async join(place: string, file: Blob | null) {
      joins.set(place, file)
      return file !== null
    }
    joinedRange(place: string) {
      return joins.get(place) ? { first: 0, end: 3 } : null
    }
    lastSegment() {
      return null
    }
    play(segs: PlaySegment[]) {
      for (const r of runs) r.stopped = true
      runs.push({ segs, stopped: false })
    }
    stop() {
      const run = runs[runs.length - 1]
      if (run) run.stopped = true
      return null
    }
    numbers() {
      return null
    }
    close() {}
  }
  return { PreviewPlayer, playLine: () => '' }
})
// No small pictures read from the pretend files.
vi.mock('./filmstrip', async (original) => ({ ...(await original<typeof import('./filmstrip')>()), useFilmstrip: () => ({ step: 1, frames: [] }) }))
// The music bank lives in the phone's database; none here.
vi.mock('./musicBank', async (original) => ({ ...(await original<typeof import('./musicBank')>()), useMusicBank: () => [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const restore: (() => void)[] = []
/** The canvas calls made (fillText: words drawn - the captions, the headline). */
const painted: string[] = []

beforeEach(() => {
  runs.length = 0
  joins.clear()
  painted.length = 0
  window.scrollTo = vi.fn() as never
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  URL.createObjectURL = vi.fn(() => 'blob:thing')
  URL.revokeObjectURL = vi.fn()
  const g = globalThis as { AudioContext?: unknown }
  const had = g.AudioContext
  g.AudioContext = class {
    close() {
      return Promise.resolve()
    }
    resume() {
      return Promise.resolve()
    }
  }
  // jsdom has no canvas and lays nothing out: letters 10 px wide, a frame 200 x 400.
  const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 10, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 5 }) } as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : () => void painted.push(String(key))),
    set: () => true,
  })
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof getContext
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 200 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
  const { pause, load } = HTMLMediaElement.prototype
  HTMLMediaElement.prototype.pause = () => {}
  HTMLMediaElement.prototype.load = () => {}
  restore.push(() => {
    g.AudioContext = had
    HTMLCanvasElement.prototype.getContext = getContext
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
    if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
    HTMLMediaElement.prototype.pause = pause
    HTMLMediaElement.prototype.load = load
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const undo of restore.splice(0)) undo()
})

const clip = (id: string, seconds: number): ClipInfo => ({ id, name: `${id}.mp4`, type: 'video/mp4', size: 10, seconds, addedAt: 0 })
const HOOK = clip('hook', 3)
const NEW = clip('new', 2.5)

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

/** The list, the questions page and the edit screen, as CampaignApp has
 *  them: the clips at the ends kept for the video (job.day.clips) as the
 *  edit screen changes them, and read again each time it opens. */
function Flow({
  start,
  angleClips = {},
  adding,
  said = words,
  check = {},
}: {
  start: EndState
  angleClips?: EndClips['angle']
  adding?: Promise<void>
  /** What he says in the video (its captions). */
  said?: CaptionWord[]
  /** What the quick check's cards come from: sounds the cutter was unsure of, Claude's check. */
  check?: Pick<ComponentProps<typeof EditScreen>['review'], 'riskSpans' | 'onRecheck' | 'recheckKey'>
}) {
  const [asking, setAsking] = useState<string[] | null>(null)
  const [reviewing, setReviewing] = useState<string[] | null>(null)
  const [fromQuestions, setFromQuestions] = useState(false)
  const [kept, setKept] = useState(start)
  const [all, setAll] = useState<ClipInfo[]>([HOOK])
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
        // Its Add... list (CampaignApp.clipsField): a new clip from the phone
        // kept (clips.addClip - a big one takes seconds on a phone), then
        // picked for the video (setClip) - after Next, if he was quick.
        clips={
          adding
            ? () => (
                <ClipsField
                  picks={kept.picks}
                  angle={angleClips}
                  all={all}
                  onPick={(place, choice) => setKept((k) => ({ ...k, picks: { ...k.picks, [place]: choice || undefined } }))}
                  onNew={async (place) => {
                    await adding
                    setAll((list) => [...list, NEW])
                    setKept((k) => ({ ...k, picks: { ...k.picks, [place]: NEW.id } }))
                  }}
                />
              )
            : undefined
        }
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
        key="j1"
        id="j1"
        name="j1.mov"
        file={new Blob(['mp4'], { type: 'video/mp4' })}
        cuts={{
          duration: 5,
          initial: [{ start: 0, end: 4 }],
          words: said,
          headline: { look: { text: 'Stop scrolling', position: 'top', style: 'box', size: 'medium' }, seconds: 2, place: null, onPlace: none },
          ends: {
            start: kept,
            angle: angleClips,
            all,
            load: async (id) => new Blob([id], { type: 'video/mp4' }),
            add: async () => {
              setAll((list) => [...list, NEW])
              return NEW
            },
            onChange: setKept,
          },
        }}
        shown={said}
        review={{ approveLabel: 'Approve', captionStyle: 'word', ...check }}
        onKeep={none}
        onChange={none}
        onFinish={(how) => {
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
    </ul>
  )
}

const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text) as HTMLButtonElement
const click = async (el: Element | null | undefined) => {
  await act(async () => (el as HTMLElement).click())
  await act(async () => {})
  await act(async () => {})
}
const timer = () => host.querySelector('.cuts-timer')?.textContent
const atEnd = () => host.querySelector('section.cuts')!.classList.contains('at-end')
/** The timeline slid by his finger to `x` px (110 a second): the playhead there. */
async function slide(x: number) {
  const strip = host.querySelector('.cuts-strip') as HTMLElement
  strip.scrollLeft = x
  await act(async () => strip.dispatchEvent(new Event('scroll')))
  await act(async () => new Promise((r) => setTimeout(r, 150)))
}
/** What Play plays from where the playhead is, then stopped again. */
async function playsFrom() {
  await click(host.querySelector('button.tl-play'))
  const segs = runs[runs.length - 1].segs
  await click(host.querySelector('button.tl-play'))
  return segs.map((s) => `${s.clip?.place ?? 'him'}@${s.start}`)
}

describe('the edit screen of a video with a video before it (his answer, 2026-12-15: "Open at the very start")', () => {
  it("Edit, Next, Timeline editor: on the video before's first frame - and again after Back to the questions page and Next", async () => {
    await act(async () => root.render(<Flow start={{ picks: { before: 'hook' }, mute: {} }} />))
    await click(button('Edit'))
    await click(button('Next'))
    // The quick check is as it was: his video, nothing joined on.
    expect(host.querySelector('.cuts.quick')).not.toBeNull()
    expect(atEnd()).toBe(false)
    expect(host.querySelector('.tl-end')).toBeNull()
    await click(button('Timeline editor'))
    expect(host.querySelector('.cuts.quick')).toBeNull()
    expect(timer()).toBe('0:00.000 / 0:07.000')
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])

    // Somewhere on his video, then Back: the questions page; Next, and the
    // timeline editor opens at the very start again.
    await slide((3 + 2) * 110)
    expect(timer()).toBe('0:05.000 / 0:07.000')
    await click(button('Back'))
    expect(host.querySelector('.check-questions')).not.toBeNull()
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(timer()).toBe('0:00.000 / 0:07.000')
    expect(atEnd()).toBe(true)
    expect((host.querySelector('.cuts-strip') as HTMLElement).scrollLeft).toBe(0)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('a video he just recorded, straight to the timeline editor (startFull): on the video before', async () => {
    const none = () => {}
    await act(async () =>
      root.render(
        <EditScreen
          id="j1"
          name="j1.mov"
          startFull
          file={new Blob(['mp4'], { type: 'video/mp4' })}
          cuts={{
            duration: 5,
            initial: [{ start: 0, end: 4 }],
            words,
            ends: { start: { picks: { before: 'hook' }, mute: {} }, angle: {}, all: [HOOK], load: async (id) => new Blob([id]), add: async () => NEW, onChange: none },
          }}
          shown={words}
          review={{ approveLabel: 'Approve' }}
          onKeep={none}
          onChange={none}
          onFinish={none}
        />,
      ),
    )
    await act(async () => {})
    await act(async () => {})
    expect(host.querySelector('.cuts.quick')).toBeNull()
    expect(timer()).toBe('0:00.000 / 0:07.000')
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it("the angle's video before: the same", async () => {
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} angleClips={{ before: 'hook' }} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(timer()).toBe('0:00.000 / 0:07.000')
    expect(atEnd()).toBe(true)
  })

  it('one added with the + on the edit screen: shown at once, and the edit screen opens on it after Back and Next', async () => {
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    // No video before: on his first moment, as before.
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:00.000 / 0:04.000')
    await slide(2 * 110)
    const input = host.querySelector('input[aria-label="Add a video before"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['mp4'], 'hook.mp4', { type: 'video/mp4' })] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => {})
    expect(timer()).toBe('0:00.000 / 0:06.500')
    expect(atEnd()).toBe(true)
    await slide((2.5 + 1) * 110)
    await click(button('Back'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(timer()).toBe('0:00.000 / 0:06.500')
    expect(atEnd()).toBe(true)
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('a video before added on the questions page, Next tapped while it was still being kept: the timeline editor opens on it once it is in', async () => {
    let land: () => void = () => {}
    const adding = new Promise<void>((resolve) => (land = resolve))
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} adding={adding} />))
    await click(button('Edit'))
    const add = host.querySelector('select[aria-label="Add to this video"]') as HTMLSelectElement
    add.value = 'before'
    await act(async () => add.dispatchEvent(new Event('change', { bubbles: true })))
    const input = host.querySelector('input[aria-label="A new video before from your phone"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['mp4'], 'hook.mp4', { type: 'video/mp4' })] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    expect(host.textContent).toContain('Adding…')
    await click(button('Next'))
    // Kept now, the quick check open.
    await act(async () => land())
    await act(async () => {})
    await click(button('Timeline editor'))
    expect(host.querySelector('.tl-end.before')).not.toBeNull()
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:06.500')
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('no captions and no headline drawn over the video before; both on his video', async () => {
    await act(async () => root.render(<Flow start={{ picks: { before: 'hook' }, mute: {} }} />))
    await click(button('Edit'))
    await click(button('Next'))
    // The quick check draws the headline over his video...
    expect(painted).toContain('fillText')
    // ...the timeline editor opens on the video before: nothing drawn over it.
    painted.length = 0
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(true)
    expect(painted.filter((call) => call === 'fillText' || call === 'strokeText' || call === 'fill' || call === 'fillRect')).toEqual([])
    expect(painted).toContain('clearRect')
    // His first moment, 3 s in: the headline; "This app" 1 s into him.
    await slide(3 * 110)
    expect(atEnd()).toBe(false)
    expect(painted).toContain('fillText')
    painted.length = 0
    await slide((3 + 1) * 110)
    expect(painted).toContain('fillText')
  })
})

// Asked "On the quick check, Claude's caption cards move the video to the
// phrase being checked. If you tap Timeline editor while a card is showing,
// and the video has a video before, it now opens at 0:00 on that video
// instead of on the phrase. Which do you want?", his answer (2026-12-16):
// "On that phrase" - "With a caption card showing, it opens on that phrase.
// With no card showing, it opens at 0:00 on the video before."
describe('the quick check, then Timeline editor, with a video before (his answer, 2026-12-16: "On that phrase")', () => {
  /** Two phrases: "This app rocks." and "Get it now." (from 2 s, 5 s into the finished video). */
  const said: CaptionWord[] = [
    { text: 'This', start: 0.5, end: 0.8 },
    { text: 'app', start: 0.9, end: 1.2 },
    { text: 'rocks.', start: 1.3, end: 1.7 },
    { text: 'Get', start: 2.0, end: 2.3 },
    { text: 'it', start: 2.4, end: 2.6 },
    { text: 'now.', start: 2.7, end: 3.2 },
  ]
  /** A sound the cutter was unsure of in "Get it now.": its card. */
  const unsure = { riskSpans: [{ start: 2.45, end: 2.55 }] }
  const before: EndState = { picks: { before: 'hook' }, mute: {} }
  const cardText = () => host.querySelector('.quick-card .quick-text')?.textContent
  /** Claude's check, answered when the test says. */
  function claude() {
    let answer: (result: RecheckResult) => void = () => {}
    const onRecheck = vi.fn(() => new Promise<RecheckResult>((resolve) => (answer = resolve)))
    return { check: { onRecheck, recheckKey: `j1:${Math.random()}` }, answer: (result: RecheckResult) => act(async () => answer(result)) }
  }

  it("Claude's card up on \"Get it now.\": the timeline editor opens on that phrase - his video, the timer on it - not at 0:00 on the video before", async () => {
    const asked = claude()
    await act(async () => root.render(<Flow start={before} said={said} check={asked.check} />))
    await click(button('Edit'))
    await click(button('Next'))
    expect(host.textContent).toContain('Claude is reading the captions')
    await asked.answer({ phrases: ['This app rocks.', 'Get it now!'], changed: [1], unsure: [], costCents: 1 })
    expect(host.textContent).toContain('1 of 1 to look at')
    expect(cardText()).toBe('Get it now!')
    await click(button('Timeline editor'))
    expect(host.querySelector('.cuts.quick')).toBeNull()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:05.020 / 0:07.000')
    expect((host.querySelector('.cuts-strip') as HTMLElement).scrollLeft).toBeCloseTo(5.02 * 110)
    expect(await playsFrom()).toEqual(['him@2.02'])
    // The video before is still at the start of the timeline.
    expect(host.querySelector('.tl-end.before')).not.toBeNull()
  })

  it('Claude still reading: no card - at 0:00 on the video before', async () => {
    const asked = claude()
    await act(async () => root.render(<Flow start={before} said={said} check={{ ...asked.check, ...unsure }} />))
    await click(button('Edit'))
    await click(button('Next'))
    expect(host.textContent).toContain('Claude is reading the captions')
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:07.000')
    expect(await playsFrom()).toEqual(['before@0', 'him@0'])
  })

  it('every card looked at (past the last one), or none to look at: at 0:00 on the video before', async () => {
    await act(async () => root.render(<Flow start={before} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    expect(cardText()).toBe('Get it now.')
    await click(button('Good'))
    expect(host.textContent).toContain('All 1 checked')
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:07.000')

    act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Flow start={before} said={said} />))
    await click(button('Edit'))
    await click(button('Next'))
    expect(host.textContent).toContain('Every caption looks right')
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:07.000')
  })

  it("the card's phrase still playing (Play it): Play stops and the editor opens on that phrase", async () => {
    await act(async () => root.render(<Flow start={before} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('▶ Play it'))
    expect(runs[runs.length - 1].stopped).toBe(false)
    expect(runs[runs.length - 1].segs[0].start).toBeCloseTo(1.7)
    await click(button('Timeline editor'))
    expect(runs[runs.length - 1].stopped).toBe(true)
    expect(button('Play')).not.toBeUndefined()
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:05.020 / 0:07.000')
  })

  it('Back to the questions page, then Next again: the same rule again', async () => {
    await act(async () => root.render(<Flow start={before} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(timer()).toBe('0:05.020 / 0:07.000')
    await click(button('Back'))
    expect(host.querySelector('.check-questions')).not.toBeNull()
    await click(button('Next'))
    // Its card up again: on the phrase again.
    expect(cardText()).toBe('Get it now.')
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:05.020 / 0:07.000')
    // Round again, the card looked at first: at 0:00 on the video before.
    await click(button('Back'))
    await click(button('Next'))
    await click(button('Good'))
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(true)
    expect(timer()).toBe('0:00.000 / 0:07.000')
  })

  it("the angle's video before: the same", async () => {
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} angleClips={{ before: 'hook' }} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:05.020 / 0:07.000')
  })

  it('without a video before nothing changes: on the phrase as the quick check had it - and a phrase playing plays on', async () => {
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('Timeline editor'))
    expect(atEnd()).toBe(false)
    expect(timer()).toBe('0:02.020 / 0:04.000')

    act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Flow start={{ picks: {}, mute: {} }} said={said} check={unsure} />))
    await click(button('Edit'))
    await click(button('Next'))
    await click(button('▶ Play it'))
    await click(button('Timeline editor'))
    expect(runs[runs.length - 1].stopped).toBe(false)
    expect(button('Pause')).not.toBeUndefined()
  })

  it("a fix being typed in the card as Timeline editor is tapped (no Done): the editor opens on the phrase, not left in the keyboard's layout - the video small, the captions' arrow gone (tried, 2026-12-16; it was so before)", async () => {
    const typing = () => host.querySelector('section.cuts')!.classList.contains('typing')
    for (const start of [before, { picks: {}, mute: {} }] as EndState[]) {
      act(() => root.unmount())
      root = createRoot(host)
      await act(async () => root.render(<Flow start={start} said={said} check={unsure} />))
      await click(button('Edit'))
      await click(button('Next'))
      await click(button('Fix'))
      const input = host.querySelector('input.quick-fix') as HTMLInputElement
      await act(async () => input.focus())
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setValue.call(input, 'Get it right now.')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(typing()).toBe(true)
      await click(button('Timeline editor'))
      expect(host.querySelector('.cuts.quick')).toBeNull()
      expect(typing()).toBe(false)
      expect(atEnd()).toBe(false)
      expect(timer()).toBe(start.picks.before ? '0:05.020 / 0:07.000' : '0:02.020 / 0:04.000')
    }
  })
})
