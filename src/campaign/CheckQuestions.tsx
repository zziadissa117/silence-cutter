// What Captions asks before a video's edit screen opens, all on one screen:
// where it goes, its headline and how it looks, its music, the pictures that
// come up in it (each to keep or leave out) - and, when it has a headline,
// whether the hook (the first seconds, while the headline is up) gets
// captions too. He sets them here, then goes on to the edit screen.
// The same fields are in the video's row, opened (his ask, 2026-12-04): set
// there, Edit skips this screen and goes straight to the captions.
//
// Everything starts as it would be made - the angle's headline, look and
// music - so with nothing to change it is one tap on. Checking several
// videos at once asks for each of them here, and the hook once for all.
// The hook answer given last on this phone - here or on the edit screen - is
// the one offered first (hookChoice.ts).
// Claude starts reading the captions as this page opens (captionCheck.ts,
// his ask 2026-12-15): the hook answer is the page around's to hold, as it
// changes what Claude reads.

import { useLayoutEffect, useState, type ReactNode } from 'react'

import { lastHookChoice, rememberHookChoice } from './hookChoice'
import { ChevronLeft } from './icons'
import type { Job } from './jobs'
import { PictureToggles, VideoFields } from './JobRow'
import type { Campaign, HeadlineStyle } from './look'
import { firstLineHeadline } from './sort'
import type { PictureChoice } from './skipPictures'

export function CheckQuestions({
  videos,
  campaigns,
  hasHook,
  onChoose,
  onHeadline,
  onHeadlineDone,
  onHeadlineStyle,
  onMusic,
  pictures,
  skipped = (job) => job.day?.skipPictures,
  onSkipPicture,
  clips,
  hookOn: hookAnswer,
  onHookOn,
  onNext,
  onCancel,
}: {
  /** Captions on the hook as set on this page, held by the page around
   *  (it changes what Claude reads); absent, held here. */
  hookOn?: boolean
  onHookOn?: (on: boolean) => void
  /** The videos joined on before and after it, to watch, change or mute -
   *  so he sees they are in it (2026-11-06). */
  clips?: (job: Job) => ReactNode
  /** The videos about to be checked. */
  videos: Job[]
  campaigns: Campaign[]
  /** Whether a video opens on a headline, for the hook question. */
  hasHook: (job: Job) => boolean
  onChoose: (id: string, campaignId: string, angleId: string) => void
  onHeadline: (id: string, text: string) => void
  onHeadlineDone: (id: string) => void
  onHeadlineStyle: (id: string, style: HeadlineStyle) => void
  onMusic: (id: string, choice: string) => void
  /** The pictures a video shows when their words are said. */
  pictures: (job: Job) => PictureChoice[]
  /** Those of them left out of it - after Back from its edit screen, those
   *  not on its timeline (editRoundTrip). */
  skipped?: (job: Job) => readonly string[] | undefined
  onSkipPicture: (id: string, pictureId: string, skip: boolean) => void
  /** On to the edit screen - with the hook answer when it was asked. */
  onNext: (hookCaptions?: boolean) => void
  onCancel: () => void
}) {
  const hook = videos.some(hasHook)
  // Set as it was last time; one tap on Next keeps it. It was two buttons to
  // choose between on every video, 25 times a day, for an answer that is
  // nearly always the last one.
  const [ownHook, setOwnHook] = useState(lastHookChoice)
  const hookOn = hookAnswer ?? ownHook
  const setHookOn = (on: boolean) => {
    setOwnHook(on)
    onHookOn?.(on)
  }
  const next = () => {
    if (hook) rememberHookChoice(hookOn)
    onNext(hook ? hookOn : undefined)
  }
  // Opened at its top, whatever the screen before it was scrolled to (the
  // list, or the edit screen it is back from): it opened part way down, its
  // title and "Goes to" above the screen.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  return (
    <section className="screen check-questions">
      <button type="button" className="back" onClick={onCancel}>
        <ChevronLeft /> Videos
      </button>
      <h2>{videos.length === 1 ? titleOf(videos[0]) : `${videos.length} videos`}</h2>
      {videos.map((job) => (
        <div key={job.id} className="group check-video">
          {videos.length > 1 ? <div className="group-title">{titleOf(job)}</div> : null}
          <VideoFields
            job={job}
            campaigns={campaigns}
            onChoose={(campaignId, angleId) => onChoose(job.id, campaignId, angleId)}
            onHeadline={(text) => onHeadline(job.id, text)}
            onHeadlineDone={() => onHeadlineDone(job.id)}
            onHeadlineStyle={(style) => onHeadlineStyle(job.id, style)}
            onMusic={(choice) => onMusic(job.id, choice)}
          />
          <PictureToggles
            pictures={pictures(job)}
            skipped={skipped(job)}
            onSkip={(pictureId, skip) => onSkipPicture(job.id, pictureId, skip)}
            sayNone
          />
          {clips?.(job)}
        </div>
      ))}
      {hook ? (
        <div className="check-hook group">
          <label className="toggle">
            <input type="checkbox" checked={hookOn} onChange={(e) => setHookOn(e.target.checked)} />
            <span>
              <span className="label">Captions on the hook too</span>
              <span className="hint" style={{ display: 'block' }}>
                The hook is the start of the video, while the headline is up. Off, the captions start after it.
                {videos.length > 1 ? ` This goes for all ${videos.length} videos.` : ''}
              </span>
            </span>
          </label>
        </div>
      ) : null}
      <button type="button" className="btn primary wide" onClick={next}>
        Next
      </button>
    </section>
  )
}

/** A video by what he says in it, never by its file name (IMG_1256.mov) -
 *  like its row in the list. */
function titleOf(job: Job): string {
  const plan = job.day?.plan
  return (plan && !job.day?.noSpeech ? firstLineHeadline(plan.spoken ?? plan.words) : '') || job.name
}
