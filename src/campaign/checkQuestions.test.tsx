// Captions asks everything about a video on one screen before its edit
// screen - where it goes, its headline and look, its music, captions on the
// hook - and its row in the list no longer carries them, nor Effects or
// Edit cuts.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CheckQuestions } from './CheckQuestions'
import type { Job } from './jobs'
import { JobRow } from './JobRow'
import type { Angle, Campaign } from './look'
import type { PictureChoice } from './skipPictures'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const angle = { id: 'a1', name: 'Main', headline: { style: 'box', text: '' } } as unknown as Angle
const other = { id: 'a2', name: 'Second', headline: { style: 'outline', text: '' } } as unknown as Angle
const campaign = { id: 'inflow', name: 'Inflow', angles: [angle, other] } as unknown as Campaign

let host: HTMLElement
let root: Root

beforeEach(() => {
  window.scrollTo = vi.fn() as never
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  localStorage.clear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const sorted = (id = 'j1', headlineText = 'wait for it') =>
  ({
    id,
    name: `${id}.mov`,
    campaignId: 'inflow',
    angleId: 'a1',
    label: 'Inflow',
    headlineText,
    status: 'sorted',
    phase: 'cutting',
    progress: 0,
    day: { plan: { keep: [{ start: 0, end: 4 }], duration: 5, words: [{ text: 'hi', start: 0, end: 1 }], checks: [] } },
  }) as unknown as Job

const buttons = () => [...host.querySelectorAll('button')]
const button = (text: string) => buttons().find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined

async function ask(videos: Job[], hasHook = (job: Job) => job.headlineText.trim() !== '', pictures = (_job: Job): PictureChoice[] => []) {
  const calls = {
    onSkipPicture: vi.fn(),
    onChoose: vi.fn(),
    onHeadline: vi.fn(),
    onHeadlineDone: vi.fn(),
    onHeadlineStyle: vi.fn(),
    onMusic: vi.fn(),
    onNext: vi.fn(),
    onCancel: vi.fn(),
  }
  await act(async () => root.render(<CheckQuestions videos={videos} campaigns={[campaign]} hasHook={hasHook} pictures={pictures} {...calls} />))
  return calls
}

describe('the questions Captions asks', () => {
  it('has where it goes, the headline and its look, the music and the hook, then goes on', async () => {
    const calls = await ask([sorted()])
    expect(host.textContent).toContain('Goes to')
    expect(host.querySelector('textarea.lines-input')).not.toBeNull()
    expect(host.querySelector('[aria-label="Headline style"]')).not.toBeNull()
    expect(host.textContent).toContain('Music')
    expect(host.textContent).not.toContain('Effects')

    const select = host.querySelector('select') as HTMLSelectElement
    await act(async () => {
      select.value = 'inflow|a2'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(calls.onChoose).toHaveBeenCalledWith('j1', 'inflow', 'a2')

    await act(async () => button('Snapchat')!.click())
    expect(calls.onHeadlineStyle).toHaveBeenCalledWith('j1', 'snap')

    const hook = host.querySelector('.check-hook input[type=checkbox]') as HTMLInputElement
    expect(hook.checked).toBe(false)
    await act(async () => hook.click())
    await act(async () => button('Next')!.click())
    expect(calls.onNext).toHaveBeenCalledWith(true)
  })

  it('shows the pictures that come up in the video, each to keep or leave out', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:picture')
    URL.revokeObjectURL = vi.fn()
    const logo = { id: 'p1', words: 'lovable', image: new Blob(['png'], { type: 'image/png' }) }
    const calls = await ask([sorted()], undefined, () => [logo])
    expect(host.textContent).toContain('Pictures in this video')
    expect(host.textContent).toContain('lovable')
    const tick = host.querySelector('.toggle input[type=checkbox]') as HTMLInputElement
    expect(tick.checked).toBe(true)
    await act(async () => tick.click())
    expect(calls.onSkipPicture).toHaveBeenCalledWith('j1', 'p1', true)
  })

  it('after Back from the edit screen: ticked as they are on its timeline, and opened at the top', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:picture')
    URL.revokeObjectURL = vi.fn()
    const image = new Blob(['png'], { type: 'image/png' })
    const onSkipPicture = vi.fn()
    const none = () => {}
    await act(async () =>
      root.render(
        <CheckQuestions
          videos={[sorted()]}
          campaigns={[campaign]}
          hasHook={() => false}
          pictures={() => [
            { id: 'p1', words: 'toyota', image },
            { id: 'p2', words: 'siri', image },
          ]}
          skipped={() => ['p2']}
          onSkipPicture={onSkipPicture}
          onChoose={none}
          onHeadline={none}
          onHeadlineDone={none}
          onHeadlineStyle={none}
          onMusic={none}
          onNext={none}
          onCancel={none}
        />,
      ),
    )
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    expect(host.textContent).not.toContain('No pictures come up')
    const ticks = [...host.querySelectorAll('.toggle input[type=checkbox]')] as HTMLInputElement[]
    expect(ticks.map((t) => t.checked)).toEqual([true, false])
    await act(async () => ticks[1].click())
    expect(onSkipPicture).toHaveBeenCalledWith('j1', 'p2', false)
  })

  it('says so when no picture comes up', async () => {
    await ask([sorted()])
    expect(host.textContent).toContain('No pictures come up in this video.')
  })

  it('starts the hook switch the way it was set last, so Next alone keeps it', async () => {
    await ask([sorted()])
    await act(async () => (host.querySelector('.check-hook input[type=checkbox]') as HTMLInputElement).click())
    await act(async () => button('Next')!.click())
    const calls = await ask([sorted('j2')])
    expect((host.querySelector('.check-hook input[type=checkbox]') as HTMLInputElement).checked).toBe(true)
    await act(async () => button('Next')!.click())
    expect(calls.onNext).toHaveBeenCalledWith(true)
  })

  it('says each change of the hook to the page around - it changes what Claude reads - and shows what it holds', async () => {
    const onHookOn = vi.fn()
    const onNext = vi.fn()
    const none = () => {}
    const page = (hookOn: boolean) => (
      <CheckQuestions videos={[sorted()]} campaigns={[campaign]} hasHook={() => true} pictures={() => []} hookOn={hookOn} onHookOn={onHookOn} onSkipPicture={none} onChoose={none} onHeadline={none} onHeadlineDone={none} onHeadlineStyle={none} onMusic={none} onNext={onNext} onCancel={none} />
    )
    await act(async () => root.render(page(true)))
    const hook = () => host.querySelector('.check-hook input[type=checkbox]') as HTMLInputElement
    expect(hook().checked).toBe(true)
    await act(async () => hook().click())
    expect(onHookOn).toHaveBeenCalledWith(false)
    await act(async () => root.render(page(false)))
    expect(hook().checked).toBe(false)
    await act(async () => button('Next')!.click())
    expect(onNext).toHaveBeenCalledWith(false)
  })

  it('asks no hook question for a video with no headline - just Next', async () => {
    const calls = await ask([sorted('j1', '')])
    expect(host.textContent).not.toContain('Captions on the hook?')
    await act(async () => button('Next')!.click())
    expect(calls.onNext).toHaveBeenCalledWith(undefined)
  })

  it('asks for each video when several are checked, the hook once', async () => {
    const calls = await ask([sorted('j1'), sorted('j2')])
    expect(host.querySelectorAll('.check-video')).toHaveLength(2)
    expect(host.textContent).toContain('This goes for all 2 videos')
    const headlines = host.querySelectorAll('textarea.lines-input')
    expect(headlines).toHaveLength(2)
    await act(async () => {
      const input = headlines[1] as HTMLTextAreaElement
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      set.call(input, 'new one')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(calls.onHeadline).toHaveBeenCalledWith('j2', 'new one')
  })
})

async function row(onCheck?: () => void, onCuts?: () => void, onApprove: () => void = () => {}) {
  await act(async () =>
    root.render(
      <ul>
        <JobRow
          job={sorted()}
          label="Inflow"
          campaigns={[campaign]}
          onApprove={onApprove}
          onCheck={onCheck}
          onCuts={onCuts}
          onMusic={() => {}}
          pictures={[]}
          onSkipPicture={() => {}}
          onChoose={() => {}}
          onHeadline={() => {}}
          onHeadlineDone={() => {}}
          onHeadlineStyle={() => {}}
          onRetry={() => {}}
          onRemove={() => {}}
        />
      </ul>,
    ),
  )
  const open = host.querySelector('.vrow-open') as HTMLButtonElement
  if (open.getAttribute('aria-expanded') === 'false') await act(async () => open.click())
}

describe("a video's row", () => {
  it('opened, is a quick set-up: where it goes, headline, music, pictures - no joining, no file name', async () => {
    await row(() => {}, () => {})
    expect(button('Edit')).toBeDefined()
    expect(host.textContent).toContain('Goes to')
    expect(host.textContent).toContain('Headline')
    expect(host.textContent).toContain('Music')
    expect(host.textContent).toContain('No pictures come up')
    expect(host.textContent).not.toContain('Effects')
    expect(host.textContent).not.toContain('Join with another recording')
    expect(host.textContent).not.toContain('.mov')
    expect(button('Edit cuts')).toBeUndefined()
    expect(button('Check cuts')).toBeUndefined()
  })

  it('keeps them for a video with no Captions screen, but never Effects', async () => {
    await row(undefined, () => {})
    expect(host.textContent).toContain('Goes to')
    expect(host.textContent).toContain('Music')
    expect(host.textContent).not.toContain('Effects')
    expect(button('Edit cuts')).toBeDefined()
  })

  it('has two choices: Edit opens its check, Auto approve asks first', async () => {
    const onCheck = vi.fn()
    const onApprove = vi.fn()
    await row(onCheck, undefined, onApprove)
    const top = [...host.querySelectorAll('.vrow-action button')].map((b) => b.textContent)
    expect(top).toEqual(['Edit', 'Auto approve'])
    await act(async () => button('Edit')!.click())
    expect(onCheck).toHaveBeenCalled()
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    await act(async () => button('Auto approve')!.click())
    expect(onApprove).not.toHaveBeenCalled()
    await act(async () => button('Auto approve')!.click())
    expect(ask).toHaveBeenCalledWith('Are you sure you want to approve this video without editing it?')
    expect(onApprove).toHaveBeenCalledTimes(1)
    ask.mockRestore()
  })
})
