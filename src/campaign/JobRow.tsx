// One video in the list: a dot for its state, its name, one line saying
// where it is, and the one thing to do next - approve it, send it, try it
// again. The rest (what it heard, what is joined on) opens on a tap, and
// opens by itself when it needs him. Where it goes, its headline and music,
// and the pictures it shows are asked on its Captions screen
// (CheckQuestions) - in the row only for a video that has none.
//
// Rows never move: the list stays in the order the videos were added, so
// approving one does not slide the next under his thumb.

import { LinesInput } from './LinesInput'
import { useEffect, useMemo, useState, type ReactNode } from 'react'

import { keptLength } from './cuts'
import { ChevronDown, CloseIcon } from './icons'
import type { PictureChoice } from './skipPictures'
import { formatTime, outputName, type Job } from './jobs'
import { hasShareSheet, shareVideo, useSharable } from './shareFile'
import { clipsOf } from './noTalk'
import { firstLineHeadline } from './sort'
import { HEADLINE_STYLES, LIMITS, type Campaign, type HeadlineStyle } from './look'
import { songFile, useMusicBank } from './musicBank'
import { loadBankFile } from './store'
import { cutLength, songAgainstVideo, songTime, useSongLengths } from './songLength'
import { PlayButton } from './TrackPlayer'

type Tone = 'now' | 'later' | 'ok' | 'warn' | 'bad'

/** How long the clips joined on before and after came out. */
const joinedSec = (result: NonNullable<Job['result']>) =>
  (result.clips?.beforeSec ?? 0) + (result.clips?.afterSec ?? 0) + (result.clips?.middleSec ?? 0)
/** His own part, cut. */
const cutSec = (result: NonNullable<Job['result']>) => result.newDurationSec - joinedSec(result)

const WORKING: Record<Job['phase'], string> = {
  reading: 'Reading the sound',
  model: 'Getting the speech model',
  listening: 'Listening',
  cutting: 'Making it',
  joining: 'Putting the parts together',
  cutout: 'Cutting you out - once per reaction',
  sending: 'Sending it to the server',
}

export function JobRow({
  job,
  label,
  campaigns,
  onApprove,
  onCheck,
  onCuts,
  onMusic,
  pictures,
  onSkipPicture,
  onChoose,
  onHeadline,
  onHeadlineDone,
  onHeadlineStyle,
  onRetry,
  onRemove,
  onReaction,
  onStop,
  onPost,
  onEditAgain,
  sendTo,
  postingNote,
  onPickAccounts,
  clips,
  joinWith,
  onJoin,
  suggestJoin,
  parts,
  behind = null,
}: {
  job: Job
  label: string
  campaigns: Campaign[]
  /** Why a waiting video has not started: what is being made before it
   *  ("after the batch video being made"). */
  behind?: string | null
  /** Auto approve, once he says yes: made as it was heard, no check. */
  onApprove: () => void
  /** Edit: its usual check - where it goes, music, pictures, captions. */
  onCheck?: () => void
  /** Opens the video's cuts to fix by hand before it is made - absent for
   *  a reaction he doesn't talk in, which is kept whole. */
  onCuts?: () => void
  /** Picks the track under this video: "campaignId:angleId", "none", or ""
   *  for its angle's own. */
  onMusic: (choice: string) => void
  pictures: PictureChoice[]
  onSkipPicture: (pictureId: string, skip: boolean) => void
  onChoose: (campaignId: string, angleId: string) => void
  onHeadline: (text: string) => void
  onHeadlineDone: () => void
  /** Picks this video's headline look: White box, Outline or Snapchat. */
  onHeadlineStyle?: (style: HeadlineStyle) => void
  onRetry: () => void
  onRemove: () => void
  /** A reaction (no talking): the headline's length and words on each clip. */
  onReaction?: (fields: { headlineWhole?: boolean; clipTexts?: string[] }) => void
  /** Stops it while it is being made or joined - approved by mistake. */
  onStop?: () => void
  /** Sends a finished video to Postiz by hand, when it didn't go itself. */
  onPost?: () => void
  /** A made video that went nowhere: back to be edited, given a campaign
   *  and made again. */
  onEditAgain?: () => void
  /** The same, sent as it is under a campaign that posts somewhere. */
  sendTo?: { campaigns: { id: string; name: string }[]; onSend: (campaignId: string) => void }
  /** Why a finished video was not sent to Postiz, when posting is set up. */
  postingNote?: string
  /** Opens the campaign's posting set-up, where accounts are picked. */
  onPickAccounts?: () => void
  /** What is joined onto a sorted video - its Add list. */
  clips?: ReactNode
  /** Other recordings this one can be joined with - it goes first. */
  joinWith?: { id: string; label: string }[]
  onJoin?: (otherId: string) => void
  /** A recording filmed right after this one, offered to be joined. */
  suggestJoin?: { name: string; onJoin: () => void; onDismiss: () => void }
  /** A joined video's recordings, and taking it apart again. */
  parts?: { names: string[]; onSplit: () => void }
}) {
  const unsure = job.status === 'sorted' && job.day?.guess?.sure === false
  // A row that needs him opens by itself - unsure where it goes, or failed,
  // with the reason inside - rather than waiting to be found.
  const needsHim = unsure || job.status === 'failed' || job.status === 'held'
  const [open, setOpen] = useState(needsHim)
  useEffect(() => {
    if (needsHim) setOpen(true)
  }, [needsHim])
  const [shareFailed, setShareFailed] = useState(false)
  const result = job.result
  const name = outputName(job.name, label)
  const file = useMemo(() => (result ? new File([result.blob], name, { type: 'video/mp4' }) : null), [result, name])
  const missed = result && result.notHeard.length > 0
  const plain = Boolean(result?.lookFailed)
  const noMusic = Boolean(result?.montage?.musicFailed || result?.musicFailed)

  const tone: Tone =
    job.status === 'done'
      ? missed || plain || noMusic
        ? 'warn'
        : 'ok'
      : job.status === 'failed' || job.status === 'held'
        ? 'bad'
        : unsure
          ? 'warn'
          : job.status === 'sorted' || job.status === 'working'
            ? 'now'
            : 'later'

  const line =
    job.status === 'queued'
      ? job.prejoin || (job.day?.parts && !job.day.plan)
        ? 'Waiting to be put together'
        : job.onServer
        ? 'On the server · waiting to be listened to'
        : job.day
        ? `Waiting to be listened to${behind ? ` · ${behind}` : ''}`
        : `Waiting · ${label}${behind ? ` · ${behind}` : ''}`
      : job.status === 'working'
        ? `${job.onServer && job.phase !== 'sending' ? 'On the server · ' : ''}${WORKING[job.phase]}… ${Math.round(job.progress * 100)}%`
        : job.status === 'sorted'
          ? unsure
            ? `Needs you · ${job.day?.guess?.why ?? ''}`
            : [job.day?.noSpeech ? 'Reaction, no talking · music only' : null, label, job.headlineText && `"${job.headlineText}"`].filter(Boolean).join(' · ')
          : job.status === 'approved'
            ? job.onServer
              ? `Approved · going to the server to be made · ${label}`
              : `Approved · waiting its turn to be made · ${label}`
            : job.status === 'done' && job.madeOnServer
              ? `Made on the server · on its way to Postiz · ${label}`
              : job.status === 'done' && job.ownEdit === 'keep' && result
              ? `Kept for you to look at · not posted · ${formatTime(result.newDurationSec)}`
            : job.status === 'done' && result
              ? plain
                ? `Plain cut · the look couldn't be added · ${formatTime(result.newDurationSec)}`
                : result.montage
                ? `${label} · ${result.montage.seconds.length} clip${result.montage.seconds.length === 1 ? '' : 's'} · ${formatTime(result.newDurationSec)}${result.montage.music ? '' : ' · no music'}`
                : result.reaction
                ? `${label} · ${formatTime(result.reaction.reactionSec)} reaction + ${formatTime(result.reaction.productSec)} product`
                : `${label} · ${formatTime(result.originalDurationSec)} → ${formatTime(cutSec(result))}${joinedSec(result) ? ` · ${formatTime(result.newDurationSec)} with clips` : ''}${missed ? ` · didn't hear "${result.notHeard[0]}"` : ''}`
              : job.status === 'held'
                ? 'Stopped - left alone'
                : 'Failed'

  const fine = job.status !== 'failed' && job.status !== 'held'
  // A wide clip he asked to only make 9:16 says so, so a video with its
  // pauses still in is never a surprise.
  const shownLine = `${line}${job.ownEdit && fine ? (job.ownEdit === 'keep' && job.status !== 'done' ? ' · your edit, kept, not posted' : ' · your edit') : job.noCut && fine ? ' · not cut, only made 9:16' : ''}${job.later && fine ? ' · for the next days' : ''}`

  // An in-memory copy for the share sheet (shareFile.ts): Save opened an
  // empty preview on his iPhone.
  const sharable = useSharable(job.status === 'done' ? result?.blob : null, name)
  const send = async () => {
    if (!sharable) return
    if (!(await shareVideo(sharable))) setShareFailed(true)
  }

  // Two choices for a video waiting for him (his ask, 2026-12-03): Edit -
  // the usual check (where it goes, music, pictures, captions) - or Auto
  // approve, "I trust the Cutter": made as it was heard, then waiting in
  // Posts like any other, where Edit again still works.
  const edit = onCheck ?? onCuts
  const autoApprove = () => {
    if (window.confirm('Are you sure you want to approve this video without editing it?')) onApprove()
  }
  const action =
    job.status === 'sorted' ? (
      <>
        {edit ? (
          <button type="button" className="btn small" onClick={edit}>
            Edit
          </button>
        ) : null}
        <button type="button" className="btn small primary" onClick={autoApprove}>
          Auto approve
        </button>
      </>
    ) : job.status === 'done' && file && job.url ? (
      hasShareSheet() ? (
        <button type="button" className="btn small" disabled={!sharable} onClick={() => void send()}>
          {!sharable ? 'Getting it…' : shareFailed ? 'Save · try again' : 'Save'}
        </button>
      ) : (
        <a className="btn small" href={job.url} download={name}>
          Save
        </a>
      )
    ) : job.status === 'held' || job.status === 'failed' ? (
      <button type="button" className="btn small" onClick={onRetry}>
        Try again
      </button>
    ) : null

  const expandable = job.status !== 'working'
  // A video is known by what he says in it, not by IMG_1256.mov: once it has
  // been listened to, its first line is the title and the file name moves
  // inside the row. A clip with no talking keeps its name.
  const plan = job.day?.plan
  const spokenTitle = plan && !job.day?.noSpeech ? firstLineHeadline(plan.spoken ?? plan.words) : ''
  const title = spokenTitle || job.name

  return (
    <li className={`vrow${open ? ' open' : ''}`}>
      <div className="vrow-top">
        <button
          type="button"
          className="vrow-open"
          aria-expanded={expandable ? open : undefined}
          disabled={!expandable}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={`dot ${tone}`} aria-hidden />
          <span className="vrow-text">
            <span className="vrow-name">{title}</span>
            <span className={`vrow-line${tone === 'warn' ? ' warn' : tone === 'bad' ? ' bad' : ''}`}>{shownLine}</span>
          </span>
          {expandable ? (
            <span className="vrow-chevron">
              <ChevronDown />
            </span>
          ) : null}
        </button>
        {action ? <div className={`vrow-action${job.status === 'sorted' ? ' two' : ''}`}>{action}</div> : null}
      </div>

      {suggestJoin ? (
        <div className="join-hint">
          <span className="hint">Filmed right before {suggestJoin.name}</span>
          <button type="button" className="btn small" onClick={suggestJoin.onJoin}>
            Join them
          </button>
          <button type="button" className="iconbtn" aria-label="Keep them apart" onClick={suggestJoin.onDismiss}>
            <CloseIcon />
          </button>
        </div>
      ) : null}

      {job.status === 'working' ? (
        <div className="vrow-working">
          <div className="bar">
            <div style={{ width: `${Math.round(job.progress * 100)}%` }} />
          </div>
          {onStop ? (
            <button type="button" className="btn small" onClick={onStop}>
              Stop
            </button>
          ) : null}
        </div>
      ) : null}

      {open && expandable ? (
        <div className="vrow-details">
          {job.status === 'sorted' && job.day?.plan ? (
            <SortedDetails
              job={job}
              campaigns={campaigns}
              onChoose={onChoose}
              onHeadline={onHeadline}
              onHeadlineDone={onHeadlineDone}
              onHeadlineStyle={onHeadlineStyle}
              onCuts={onCheck ? undefined : onCuts}
              asked={Boolean(onCheck)}
              onMusic={onMusic}
              pictures={pictures}
              onSkipPicture={onSkipPicture}
              clips={clips}
              joinWith={joinWith}
              onJoin={onJoin}
              parts={parts}
              onReaction={onReaction}
            />
          ) : null}

          {job.status === 'done' && result ? (
            <>
              {result.montage ? (
                <div className="facts">
                  {result.montage.seconds.map(formatTime).join(' + ')}
                  {result.headline ? ` · "${result.headline}"` : ''}
                  {result.montage.music ? ` · music: ${result.montage.music}` : ''}
                </div>
              ) : (
              <div className="facts">
                {result.cuts} pause{result.cuts === 1 ? '' : 's'} cut
                {result.fillerWords ? ` · ${result.fillerWords} "um"` : ''}
                {result.stutters ? ` · ${result.stutters} stumble` : ''}
                {result.logoAt.length > 0 ? ` · logo at ${result.logoAt.map(formatTime).join(', ')}` : ''}
                {result.picturesAt.length > 0 ? ` · picture at ${result.picturesAt.map(formatTime).join(', ')}` : ''}
                {result.headline ? ` · "${result.headline}"` : ''}
                {result.music ? ` · music: ${result.music}` : ''}
                {result.soundsToCheck ? ` · ${result.soundsToCheck} cut sound${result.soundsToCheck === 1 ? '' : 's'} could be quiet words - Edit again to check` : ''}
                {result.clips?.beforeSec ? ` · ${formatTime(result.clips.beforeSec)} video before` : ''}
                {result.clips?.afterSec ? ` · ${formatTime(result.clips.afterSec)} video after` : ''}
                {result.clips?.middleSec ? ` · ${formatTime(result.clips.middleSec)} video in the middle` : ''}
              </div>
              )}
              {result.montage?.musicFailed || result.musicFailed ? (
                <div className="hint warn-text">Made without the music - {result.montage?.musicFailed ?? result.musicFailed}.</div>
              ) : null}
              {result.clips?.notSaid?.length ? (
                <div className="hint">
                  No video in the middle for "{result.clips.notSaid.join('", "')}" - not said in this video.
                </div>
              ) : null}
              {result.overlaysLeftOut ? (
                <div className="hint warn-text">
                  Made without {result.overlaysLeftOut === 1 ? 'a video' : `${result.overlaysLeftOut} videos`} you put on - this phone couldn't play{' '}
                  {result.overlaysLeftOut === 1 ? 'it' : 'them'} here.
                </div>
              ) : null}
              {result.clips?.middleLeftOut ? (
                <div className="hint warn-text">Made without a video in the middle - it isn't on this phone any more, or couldn't be read.</div>
              ) : null}
              {result.clips && result.clips.leftOut.length > 0 ? (
                <div className="hint warn-text">
                  Made without the video {result.clips.leftOut.join(' or ')} - it isn't on this phone any more, or couldn't be
                  read.
                </div>
              ) : null}
              {plain ? (
                <div className="hint warn-text">
                  The look couldn't be added ({result.lookFailed}), so this is the plain cut - add the headline and logo in
                  TikTok.
                </div>
              ) : null}
              {missed ? (
                <div className="hint warn-text">
                  Didn't hear "{result.notHeard.join('" or "')}", so what it brings up didn't happen.{' '}
                  {result.heardSample ? `It heard: "${result.heardSample}"` : 'It heard no words at all.'}
                </div>
              ) : null}
              {postingNote ? (
                <div className="hint warn-text">
                  {postingNote}{' '}
                  {onPickAccounts ? (
                    <button type="button" className="linkbtn" onClick={onPickAccounts}>
                      Pick accounts
                    </button>
                  ) : null}
                </div>
              ) : null}
              {onPost ? (
                <button type="button" className="linkbtn" onClick={onPost}>
                  Send to Postiz
                </button>
              ) : null}
              {onEditAgain || sendTo ? (
                <div className="went-nowhere">
                  <div className="hint">Not sent anywhere - no campaign posts it.</div>
                  {onEditAgain ? (
                    <button type="button" className="btn small" onClick={onEditAgain}>
                      Edit again and pick its campaign
                    </button>
                  ) : null}
                  {sendTo && sendTo.campaigns.length > 0 ? (
                    <label className="field">
                      <span className="label">Or send it as it is to</span>
                      <select
                        value=""
                        aria-label="Send it as it is to a campaign"
                        onChange={(e) => {
                          if (e.target.value) sendTo.onSend(e.target.value)
                        }}
                      >
                        <option value="">Pick a campaign…</option>
                        {sendTo.campaigns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {title !== job.name ? <div className="hint">{job.name}</div> : null}
          {job.status === 'failed' || job.status === 'held' ? <div className="error">{job.error}</div> : null}

          {job.status === 'queued' || job.status === 'sorted' || job.status === 'held' || job.status === 'failed' || job.status === 'approved' ? (
            <button type="button" className="linkbtn" onClick={onRemove}>
              Remove
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

/** Every track set on any angle, once each - the tracks to pick from. */
export function musicTracks(campaigns: Campaign[]): { value: string; name: string }[] {
  const seen = new Set<string>()
  const out: { value: string; name: string }[] = []
  for (const c of campaigns) {
    for (const a of c.angles) {
      if (!a.music || seen.has(a.music.name)) continue
      seen.add(a.music.name)
      out.push({ value: `${c.id}:${a.id}`, name: a.music.name })
    }
  }
  return out
}

/** The pictures that come up in a video when their words are said, each with
 *  a tick to keep or drop it - on the Captions screen, or in the row of a
 *  video that has none. With `sayNone`, a video with no pictures says so. */
export function PictureToggles({
  pictures,
  skipped,
  onSkip,
  sayNone = false,
}: {
  pictures: PictureChoice[]
  skipped?: readonly string[]
  onSkip: (pictureId: string, skip: boolean) => void
  sayNone?: boolean
}) {
  if (pictures.length === 0) return sayNone ? <div className="hint">No pictures come up in this video.</div> : null
  return (
    <div className="field">
      <span className="label">Pictures in this video</span>
      {pictures.map((p) => (
        <PictureToggle key={p.id} picture={p} shown={!skipped?.includes(p.id)} onChange={(shown) => onSkip(p.id, !shown)} />
      ))}
    </div>
  )
}

/** One picture that comes up in the video, with a tick to keep or drop it. */
function PictureToggle({ picture, shown, onChange }: { picture: PictureChoice; shown: boolean; onChange: (shown: boolean) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const made = URL.createObjectURL(picture.image)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [picture.image])
  return (
    <label className="toggle">
      <input type="checkbox" checked={shown} onChange={(e) => onChange(e.target.checked)} />
      {url ? <img src={url} alt="" width={36} height={36} style={{ objectFit: 'cover', borderRadius: 4 }} /> : null}
      <span className="label">
        {picture.words}
        <span className="hint" style={{ display: 'block' }}>{shown ? 'Shown when you say it' : 'Left out of this video'}</span>
      </span>
    </label>
  )
}

function SortedDetails({
  job,
  campaigns,
  onChoose,
  onHeadline,
  onHeadlineDone,
  onHeadlineStyle,
  onCuts,
  asked,
  onMusic,
  pictures,
  onSkipPicture,
  clips,
  joinWith,
  onJoin,
  parts,
  onReaction,
}: {
  onReaction?: (fields: { headlineWhole?: boolean; clipTexts?: string[] }) => void
  job: Job
  campaigns: Campaign[]
  onChoose: (campaignId: string, angleId: string) => void
  onHeadline: (text: string) => void
  onHeadlineDone: () => void
  onHeadlineStyle?: (style: HeadlineStyle) => void
  onCuts?: () => void
  /** Where it goes, its headline and music are asked on its Captions
   *  screen, so they are not here too. */
  asked: boolean
  onMusic: (choice: string) => void
  pictures: PictureChoice[]
  onSkipPicture: (pictureId: string, skip: boolean) => void
  clips?: ReactNode
  joinWith?: { id: string; label: string }[]
  onJoin?: (otherId: string) => void
  parts?: { names: string[]; onSplit: () => void }
}) {
  const plan = job.day?.plan
  const kept = job.day?.keep ?? plan?.keep ?? []
  const heard = (job.day?.plan?.words ?? []).map((w) => w.text.trim()).join(' ')
  // Sounds the cutter took out that could have been quiet words, or left that are long and wordless.
  const toCheck = (plan?.checks ?? []).filter((c) => c.kind !== 'noise').length
  return (
    <>
      {/* A reaction: what the model made up over the sound is not shown. */}
      <div className="quote">{heard && !job.day?.noSpeech ? `"${heard.length > 160 ? `${heard.slice(0, 160)}…` : heard}"` : 'No words heard.'}</div>
      {asked ? null : (
        <VideoFields
          job={job}
          campaigns={campaigns}
          onChoose={onChoose}
          onHeadline={onHeadline}
          onHeadlineDone={onHeadlineDone}
          onHeadlineStyle={onHeadlineStyle}
          onMusic={onMusic}
        />
      )}
      {job.day?.noSpeech && onReaction ? <ReactionFields job={job} onReaction={onReaction} /> : null}
      {asked ? null : <PictureToggles pictures={pictures} skipped={job.day?.skipPictures} onSkip={onSkipPicture} />}
      {clips}
      {parts ? (
        <div className="cuts-row">
          <span className="facts">Joined from {parts.names.join(' + ')}</span>
          <button type="button" className="linkbtn" onClick={parts.onSplit}>
            Split apart
          </button>
        </div>
      ) : null}
      {joinWith && joinWith.length > 0 && onJoin ? (
        <label className="field">
          <span className="label">Join with another recording</span>
          <select value="" onChange={(e) => e.target.value && onJoin(e.target.value)}>
            <option value="" disabled>
              It goes after this one…
            </option>
            {joinWith.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {onCuts ? (
        <div className="cuts-row">
          <span className="facts">
            {job.reaction ? 'Product clip: ' : ''}
            {plan ? `${formatTime(plan.duration)} → ${formatTime(keptLength(kept))}` : ''}
            {job.day?.keep ? ' · cuts fixed by hand' : ''}
            {toCheck > 0 ? ` · ${toCheck} sound${toCheck === 1 ? '' : 's'} to check` : ''}
          </span>
          <button type="button" className={`btn small${toCheck > 0 ? ' primary' : ''}`} onClick={onCuts}>
            {toCheck > 0 ? 'Check cuts' : 'Edit cuts'}
          </button>
        </div>
      ) : job.reaction && !asked ? (
        <div className="facts">No talking over the product, so it is kept whole.</div>
      ) : null}
    </>
  )
}

/** A video with no talking: a reaction (noTalk.ts). Kept whole with no
 *  captions; the headline the whole video or only the first clip, and words
 *  on each clip after it - asked simply, here (his ask, 2026-11-06). */
function ReactionFields({ job, onReaction }: { job: Job; onReaction: (fields: { headlineWhole?: boolean; clipTexts?: string[] }) => void }) {
  const clips = clipsOf(job.day?.marks, job.day?.plan?.duration ?? 0)
  const texts = job.day?.clipTexts ?? []
  const whole = job.day?.headlineWhole === true
  return (
    <div className="reaction-fields">
      <div className="facts">No talking, so it's a reaction: kept whole, no captions.</div>
      {clips.length > 1 ? (
        <>
          <div className="field">
            <span className="label">The headline stays on</span>
            <div className="seg full" role="radiogroup" aria-label="How long the headline stays">
              {[
                { whole: false, label: 'First clip only' },
                { whole: true, label: 'Whole video' },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  role="radio"
                  aria-checked={whole === o.whole}
                  className={whole === o.whole ? 'active' : ''}
                  onClick={() => onReaction({ headlineWhole: o.whole })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {clips.slice(1).map((clip, i) => (
            <label className="field" key={i}>
              <span className="label">
                Words on clip {i + 2} <span className="hint">({formatTime(clip.start)} on)</span>
              </span>
              <LinesInput
                value={texts[i] ?? ''}
                maxLength={LIMITS.headlineChars}
                placeholder="None"
                onChange={(value) => {
                  const next = clips.slice(1).map((_, k) => (k === i ? value : (texts[k] ?? '')))
                  onReaction({ clipTexts: next })
                }}
              />
            </label>
          ))}
        </>
      ) : (
        <div className="hint">Flip the camera while recording to make clips: then you can put other words on each one.</div>
      )}
    </div>
  )
}

/** Where a video goes, its headline and how it looks, and its music: asked
 *  on the screen Captions opens (CheckQuestions), or in the row of a video
 *  that has no Captions screen. */
export function VideoFields({
  job,
  campaigns,
  onChoose,
  onHeadline,
  onHeadlineDone,
  onHeadlineStyle,
  onMusic,
}: {
  job: Job
  campaigns: Campaign[]
  onChoose: (campaignId: string, angleId: string) => void
  onHeadline: (text: string) => void
  onHeadlineDone: () => void
  onHeadlineStyle?: (style: HeadlineStyle) => void
  onMusic: (choice: string) => void
}) {
  const songs = useMusicBank()
  // The track picked, to hear before the video is made.
  const choice = job.day?.music ?? ''
  const picked = ((): { name: string; load: () => Promise<Blob | null> } | null => {
    if (choice === 'none') return null
    if (choice.startsWith('bank:')) {
      const song = songs.find((x) => `bank:${x.id}` === choice)
      return song ? { name: song.name, load: () => songFile(song) } : null
    }
    const [campaignId, angleId] = choice ? choice.split(':') : [job.campaignId, job.angleId]
    const music = campaigns.find((c) => c.id === campaignId)?.angles.find((a) => a.id === angleId)?.music
    return music ? { name: music.name, load: async () => music.audio } : null
  })()
  const angle = campaigns.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
  // Each song's length against the video's once cut (songLength.ts): bank
  // songs measured only when on the phone, never downloaded for it.
  const tracks = musicTracks(campaigns)
  const angleTrack = (value: string) => {
    const [c, a] = value.split(':')
    return campaigns.find((x) => x.id === c)?.angles.find((x) => x.id === a)?.music ?? null
  }
  const lengths = useSongLengths([
    ...songs.map((song) => ({ key: `bank:${song.id}`, seconds: song.seconds, load: () => loadBankFile(song) })),
    ...tracks.map((t) => ({ key: t.value, load: async () => angleTrack(t.value)?.audio ?? null })),
    ...(choice ? [] : [{ key: `${job.campaignId}:${job.angleId}`, load: async () => angle?.music?.audio ?? null }]),
    ...(choice.startsWith('bank:') && picked ? [{ key: choice, load: picked.load }] : []),
  ])
  const video = cutLength(job)
  const lengthOf = (key: string) => (lengths[key] ? ` · ${songTime(lengths[key])}${video !== null && lengths[key] < video - 0.5 ? ' (too short)' : ''}` : '')
  const said = choice === 'none' ? null : songAgainstVideo(lengths[choice || `${job.campaignId}:${job.angleId}`], video)
  return (
    <>
      <label className="field">
        <span className="label">Goes to</span>
        <select
          value={`${job.campaignId}|${job.angleId}`}
          onChange={(e) => {
            const [campaignId, angleId] = e.target.value.split('|')
            onChoose(campaignId, angleId)
          }}
        >
          {campaigns.map((c) => (
            <optgroup key={c.id} label={c.name}>
              {c.angles.map((a) => (
                <option key={a.id} value={`${c.id}|${a.id}`}>
                  {c.general ? a.name : `${c.name} · ${a.name}`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="label">Headline</span>
        <LinesInput value={job.headlineText} maxLength={LIMITS.headlineChars} placeholder="No headline" onChange={onHeadline} onBlur={onHeadlineDone} />
        {angle?.headline.fromFirstLine && !job.day?.noSpeech ? <span className="hint">{job.headlineMine ? 'Yours.' : 'Written from the video.'}</span> : null}
      </label>
      {onHeadlineStyle ? <HeadlineLook value={job.day?.headlineStyle ?? angle?.headline.style ?? 'box'} onPick={onHeadlineStyle} /> : null}
      <label className="field">
        <span className="label">Music</span>
        <div className="music-pick">
          <select value={job.day?.music ?? ''} onChange={(e) => onMusic(e.target.value)}>
            <option value="">{angle?.music ? `Angle default: ${angle.music.name}${lengthOf(`${job.campaignId}:${job.angleId}`)}` : 'Angle default: no music'}</option>
            {songs.length > 0 ? (
              <optgroup label="Music bank">
                {songs.map((song) => (
                  <option key={song.id} value={`bank:${song.id}`}>
                    {`${song.name}${lengthOf(`bank:${song.id}`)}`}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {tracks
              .filter((t) => t.value !== `${job.campaignId}:${job.angleId}`)
              .map((t) => (
                <option key={t.value} value={t.value}>
                  {`${t.name}${lengthOf(t.value)}`}
                </option>
              ))}
            <option value="none">No music</option>
          </select>
          {picked ? <PlayButton key={choice || 'angle'} name={picked.name} load={picked.load} /> : null}
        </div>
        {said ? <span className={`hint${said.short ? ' warn-text' : ''}`}>{said.text}</span> : null}
        {songs.length === 0 ? <span className="hint">Keep songs with names in Bank → Music to pick them here.</span> : null}
      </label>
    </>
  )
}

/** White box / Outline / Snapchat, right where the headline is written. */
export function HeadlineLook({ value, onPick }: { value: HeadlineStyle; onPick: (style: HeadlineStyle) => void }) {
  return (
    <div className="seg full headline-look" role="radiogroup" aria-label="Headline style">
      {HEADLINE_STYLES.map((s) => (
        <button key={s.value} type="button" role="radio" aria-checked={s.value === value} className={s.value === value ? 'active' : ''} onClick={() => onPick(s.value)}>
          {s.label}
        </button>
      ))}
    </div>
  )
}
