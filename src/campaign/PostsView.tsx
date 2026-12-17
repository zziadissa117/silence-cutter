// The Posts screen: every finished video on its way to Postiz, and what
// became of it.
//
// In the order he reads it (his ask, 2026-11-13): what waits for his yes,
// always on top; then what is set to go out, a block per day - Today,
// Tomorrow, then each day by name; what went out in the last few hours; and
// at the bottom what didn't go out and won't go again by itself
// (postsList.postsOrder). A post that didn't go out goes again by itself at
// the next free time, and he is told by a notification that opens it here:
// post it himself now, or let the Cutter post it (MissedSheet). Every post can be saved to the
// phone or shared, from the phone's own copy while it has one, Postiz's
// otherwise: Inflow's and Lock in's approvals go out by hand.
//
// Rows never move under his thumb: each list keeps its order while he is on
// the screen, and a post only changes list when he acts on it.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import { shortNumber } from './analytics'
import { dayLabel } from './batch'
import { hasShareSheet, shareVideo, useSharable } from './shareFile'
import { ChevronDown, ChevronLeft, PlusIcon } from './icons'
import type { Campaign } from './look'
import { NewPost } from './NewPost'
import { SavePicker } from './SavePicker'
import { StopPicker } from './StopPicker'
import { jobOfPostKey, EDIT_WINDOW_MS } from './store'
import { dateInput, scheduledAt, timeGone } from './schedulePick'
import { MusicAfter, useCanChangeMusic } from './MusicAfter'
import { JUST_POSTED_MS, byDay, campaignsIn, goingAgain, localDay, missedAccounts, missedPost, postsOrder, rememberShown, shownCampaign } from './postsList'
import { PlatformIcons } from './PlatformIcons'
import { canAddMusic } from './musicAfterSend'
import { copyKind, forgetSend, localVideo, retryStuck, sending, tidySends, watchSending, type Sending } from './outbox'
import {
  PostingError,
  accountLabel,
  postLinks,
  isBeingRemade,
  lastPosts,
  listPosts,
  placeFor,
  postAction,
  postingHere,
  redoCaptions,
  redoSaid,
  stoppable,
  stillToGoOut,
  whenLabel,
  type PostAction,
  type RedoMode,
  type ServerPost,
} from './posting'

const POLL_MS = 15_000
/** As the server's batch.ts BATCH_TRUST: his 3rd yes in a batch approves the rest. */
const BATCH_TRUST = 3
/** Where he disconnects and reconnects an account that won't post. */
const POSTIZ_ACCOUNTS = 'https://platform.postiz.com/launches'

function useSending(): Sending[] {
  const [now, setNow] = useState(sending)
  useEffect(() => watchSending(() => setNow(sending())), [])
  return now
}

function videoName(post: ServerPost): string {
  const base = (post.fileName ?? 'video').replace(/\.[^./]+$/, '')
  const tag = post.campaignName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()
  return `${base}_${tag || 'post'}.mp4`
}

interface Copy {
  file: File | null
  /** A copy kept in the database is read into memory whole, so it waits to
   *  be asked for - and so does Postiz's copy, fetched over the network. */
  load: (() => void) | null
  loading: boolean
  /** Asked for, and it couldn't be had. */
  failed: boolean
}

/** The phone's own copy of a post's video. One in private files is found as
 *  the card appears - it is read from disk as it plays or goes - so Save can
 *  open the share sheet straight from the tap. */
function useCopy(key: string, remote: string | null = null): Copy {
  const [file, setFile] = useState<File | null>(null)
  const [lazy, setLazy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const fetchIt = useCallback(async () => {
    let blob = await localVideo(key)
    // The phone lets go of its copy once a post has gone out; Postiz keeps
    // one, and lets this page fetch it.
    if (!blob && remote) {
      const response = await fetch(remote).catch(() => null)
      blob = response?.ok ? await response.blob().catch(() => null) : null
    }
    if (blob && blob.size > 0) setFile(new File([blob], `${key}.mp4`, { type: 'video/mp4' }))
    else setFailed(true)
  }, [key, remote])
  useEffect(() => {
    let cancelled = false
    void copyKind(key).then((kind) => {
      if (cancelled) return
      if (kind === 'opfs') void fetchIt()
      else if (kind === 'idb' || remote) setLazy(true)
    })
    return () => {
      cancelled = true
    }
  }, [key, remote, fetchIt])
  const load = useMemo(
    () =>
      lazy && !file && !failed
        ? () => {
            setLoading(true)
            void fetchIt().finally(() => setLoading(false))
          }
        : null,
    [lazy, file, failed, fetchIt],
  )
  return { file, load, loading, failed }
}

/** Whether `el` is on screen or within a screen of it. A phone that can't
 *  tell says yes. */
function useNearScreen(el: Element | null): boolean {
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (!el || typeof IntersectionObserver === 'undefined') return
    const watch = new IntersectionObserver((seen) => setNear(seen[seen.length - 1].isIntersecting), { rootMargin: '100% 0px' })
    watch.observe(el)
    return () => watch.disconnect()
  }, [el])
  return near
}

function SaveVideo({ post, primary = false, auto = false }: { post: ServerPost; primary?: boolean; auto?: boolean }) {
  const { file: copy, load, loading } = useCopy(post.key, post.videoUrl)
  // Only for the cards on screen or about to be: with 20 videos to approve,
  // every one fetched and held in memory at once can empty the page on an
  // iPhone (review, 2026-12-05). One scrolled away lets go of the copy
  // made for the share sheet.
  const [el, setEl] = useState<Element | null>(null)
  const near = useNearScreen(el)
  // Fetched as the card shows (a waiting post), so Save is one tap - the
  // share sheet only opens straight from a tap (his ask, 2026-12-05: "Why
  // do we have to get the video before?").
  useEffect(() => {
    if (auto && near && !loading) load?.()
  }, [auto, near, load, loading])
  // In memory for the share sheet (shareFile.ts): Save opened an empty
  // preview on his iPhone when it was read from storage.
  const sharable = useSharable(near ? copy : null, videoName(post))
  const [shareFailed, setShareFailed] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!copy) return
    const next = URL.createObjectURL(copy)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [copy])
  const className = `btn small${primary ? ' primary' : ''}`
  if (load) {
    return (
      <button ref={setEl} type="button" className={className} disabled={loading} onClick={load}>
        {loading ? 'Getting it…' : 'Get video'}
      </button>
    )
  }
  if (copy && hasShareSheet()) {
    return (
      <button ref={setEl} type="button" className={className} disabled={!sharable} onClick={() => sharable && void shareVideo(sharable).then((ok) => setShareFailed(!ok))}>
        {!sharable ? 'Getting it…' : shareFailed ? 'Save video · try again' : 'Save video'}
      </button>
    )
  }
  const href = url ?? post.videoUrl
  if (!href) return null
  return (
    <a ref={setEl} className={className} href={href} download={videoName(post)} target={url ? undefined : '_blank'} rel="noreferrer">
      {url ? 'Save video' : 'Open video'}
    </a>
  )
}

export function Watch({ post }: { post: ServerPost }) {
  const { file: copy, load } = useCopy(post.key)
  useEffect(() => load?.(), [load])
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!copy) return
    const next = URL.createObjectURL(copy)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [copy])
  const src = url ?? post.videoUrl
  // "#t=0.1": its first moment shows before Play, on the iPhone too.
  if (src) return <video className="post-video" src={`${src}#t=0.1`} controls playsInline preload="metadata" />
  return <div className="hint">No copy of this video on the phone, and Postiz has none yet.</div>
}

/** One post waiting for him: its caption to read (or paste), its time, and
 *  the button that lets it go. */
/** Fix sync on a post (CampaignApp.fixSync): his lips read against his
 *  voice, the video made again in sync. `syncing` is the post being checked. */
const FixSync = createContext<{ onFixSync?: (key: string) => void; syncing: string | null }>({ syncing: null })

/** Opens the video's cuts, captions and music again, while its recording is
 *  still on the phone. A post that already went out says a new one is needed. */
function EditAgain({
  post,
  editable,
  onEdit,
}: {
  post: ServerPost
  editable: Record<string, number>
  onEdit: (key: string) => void
}) {
  const madeAt = editable[jobOfPostKey(post.key)]
  if (madeAt === undefined || post.status === 'rejected') return null
  // Until it goes out it can always be edited (his ask, 2026-11-13); once
  // out, for the rest of the window, as a new post.
  const out = !stillToGoOut(post)
  const left = Math.max(0, madeAt + EDIT_WINDOW_MS - Date.now())
  const minutes = Math.ceil(left / 60_000)
  const label = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`
  return (
    <>
      <button
        type="button"
        className="linkbtn"
        title={out ? 'Already posted: editing makes a new post.' : 'Replaces this post.'}
        onClick={() => onEdit(post.key)}
      >
        {out ? `Edit as new post · ${label} left` : 'Edit again'}
      </button>
      <FixSyncButton post={post} />
    </>
  )
}

/** "Fix sync": only on a post that hasn't gone out - a talking video whose
 *  voice and lips came out apart (a TikTok recording with an effect). */
function FixSyncButton({ post }: { post: ServerPost }) {
  const { onFixSync, syncing } = useContext(FixSync)
  if (!onFixSync || !stillToGoOut(post)) return null
  const mine = syncing === post.key
  return (
    <button
      type="button"
      className="linkbtn"
      disabled={syncing !== null}
      title="Reads your lips against your voice and makes the video again in sync."
      onClick={() => onFixSync(post.key)}
    >
      {mine ? 'Checking the sync…' : 'Fix sync'}
    </button>
  )
}

function WaitingPost({
  post,
  busy,
  problem,
  onAct,
  editable,
  onEdit,
}: {
  post: ServerPost
  busy: boolean
  editable: Record<string, number>
  onEdit: (key: string) => void
  /** What his last tap on it came back with. */
  problem?: string
  onAct: (action: PostAction, fields?: { caption?: string; at?: string; disliked?: boolean }) => void
}) {
  // His own words while he types; null means the box shows the caption as
  // the server has it - so a caption the server rewrites or re-tags
  // meanwhile shows up, instead of the old one going back on the next tap.
  const [typed, setTyped] = useState<string | null>(null)
  const caption = typed ?? post.caption ?? ''
  useEffect(() => {
    if (typed !== null && typed === (post.caption ?? '')) setTyped(null)
  }, [post.caption, typed])
  const [scheduling, setScheduling] = useState(false)
  // The post's own day, or today when that day has gone by.
  const [day, setDay] = useState(() => dateInput(post.postAt && Date.parse(post.postAt) > Date.now() ? new Date(post.postAt) : new Date()))
  const [time, setTime] = useState('')
  const brand = post.approval === 'brand'
  const paste = post.captionBy === 'paste'
  const edited = typed !== null && typed !== (post.caption ?? '')
  const fields = () => (edited ? { caption } : {})
  const schedule = () => {
    const at = scheduledAt(day, time)
    if (!at) return
    setScheduling(false)
    onAct('approve', { ...fields(), at: at.toISOString() })
  }

  return (
    <li className="post">
      <div className="post-head">
        <span className="post-time">{post.status === 'waiting' ? dayAndTime(post.postAt) : timeLabel(post.postAt)}</span>
        <span className="post-title">{post.campaignName}{post.repost ? ' · repost' : ''}</span>
        <span className="state-chip now">{post.ready ? 'Tap Post' : brand ? 'Brand' : 'To approve'}</span>
      </div>
      <div className="post-line">
        <PlatformIcons accounts={post.accounts} />
        {post.accounts.some((a) => a.held) ? (
          <span className="post-held">
            {post.accounts
              .filter((a) => a.held)
              .map((a) => `${accountLabel(a)} ${a.held === 'paused' ? 'paused' : a.held === 'added' ? 'being added' : "at today's limit"}`)
              .join(', ')}
          </span>
        ) : null}
      </div>
      {post.error ? <div className="hint warn-text">{post.error}</div> : null}
      {post.ready ? (
        <div className="hint">Approved - it waits here until you tap Post. Save the video first if you want it.</div>
      ) : brand ? (
        <div className="hint">Send it to the brand first - Save video - then Brand approved when they say yes.</div>
      ) : null}
      {/* The video always there, its first moment showing; beside it, all
          there is to do with it (his ask, 2026-12-05). */}
      <div className="post-body">
        <Watch post={post} />
        <div className="post-buttons">
          <button type="button" className="btn small primary" disabled={busy || !caption.trim()} onClick={() => onAct('approve', fields())}>
            {busy ? 'Sending…' : post.ready ? 'Post' : brand ? 'Brand approved' : 'Approve'}
          </button>
          {/* Approved and out now, whatever its time (2026-10-29, his ask):
              a time of now goes to Postiz as "post now" (postiz schedule). */}
          <button type="button" className="btn small" disabled={busy || !caption.trim()} onClick={() => onAct('approve', { ...fields(), at: new Date().toISOString() })}>
            Post now
          </button>
          <button type="button" className={`btn small${scheduling ? ' on' : ''}`} disabled={busy || !caption.trim()} onClick={() => setScheduling((on) => !on)}>
            Schedule
          </button>
          <SaveVideo post={post} auto />
          {/* The caption beside the video, in the room between the buttons
              (his ask, 2026-12-05), not under it all. */}
          <textarea
            className="post-caption beside"
            rows={3}
            value={caption}
            aria-label={`Caption for ${post.campaignName}`}
            placeholder={paste ? 'Paste the tracking caption' : 'Caption'}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => edited && onAct('edit', { caption })}
          />
          {/* Always in sight while it waits (his ask, 2026-11-13). */}
          <EditAgain post={post} editable={editable} onEdit={onEdit} />
          <button
            type="button"
            className="linkbtn danger"
            disabled={busy}
            onClick={() =>
              window.confirm(`Reject this ${post.campaignName} post? It won't be posted.${post.batch ? ' The batch makes another in its place.' : ''}`) &&
              onAct('reject', { disliked: true })
            }
          >
            Reject
          </button>
        </div>
      </div>
      {scheduling ? (
        <div className="post-schedule">
          <label className="field">
            <span className="label">Day</span>
            <input type="date" value={day} min={dateInput()} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Time</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <button type="button" className="btn small primary" disabled={busy || !scheduledAt(day, time, () => 0) || timeGone(day, time)} onClick={schedule}>
            Schedule it
          </button>
          {timeGone(day, time) ? (
            <span className="hint warn-text">That time has gone.</span>
          ) : time ? null : (
            <span className="hint">No time: one is picked for you, in the morning when it can be.</span>
          )}
        </div>
      ) : null}
      {problem ? <p className="hint warn-text">{problem}</p> : null}
    </li>
  )
}

/** A post whose time can still change (Change time, RC's ask 2026-12-17):
 *  not out yet, its time more than a few minutes ahead. */
export function canMove(post: Pick<ServerPost, 'status' | 'postAt'>, now = Date.now()): boolean {
  if (!['uploading', 'writing', 'approved', 'scheduled'].includes(post.status)) return false
  return post.postAt === null || Date.parse(post.postAt) > now + 5 * 60_000
}

/** A new day and time for a post not out yet: its own to start with. */
function MoveTime({ post, busy, onMove }: { post: ServerPost; busy: boolean; onMove: (at: string) => void }) {
  const was = post.postAt ? new Date(post.postAt) : null
  const [day, setDay] = useState(() => dateInput(was ?? new Date()))
  const [time, setTime] = useState(() => (was ? `${String(was.getHours()).padStart(2, '0')}:${String(was.getMinutes()).padStart(2, '0')}` : ''))
  const at = time ? scheduledAt(day, time, () => 0) : null
  const gone = timeGone(day, time)
  return (
    <div className="post-schedule">
      <label className="field">
        <span className="label">Day</span>
        <input type="date" value={day} min={dateInput()} onChange={(e) => setDay(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Time</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <button type="button" className="btn small primary" disabled={busy || !at || gone} onClick={() => at && onMove(at.toISOString())}>
        Save the time
      </button>
      {gone ? <span className="hint warn-text">That time has gone.</span> : null}
    </div>
  )
}

/** Scheduled - or approved, which is the same to him - with its time still
 *  ahead: what the blue clock means. */
function waitingForTime(post: ServerPost, now = Date.now()): boolean {
  return (post.status === 'scheduled' || post.status === 'approved') && post.postAt !== null && Date.parse(post.postAt) > now
}

function OtherPost({
  post,
  busy,
  problem,
  onAct,
  editable,
  onEdit,
  campaigns,
  onChanged,
  onRedo,
}: {
  post: ServerPost
  busy: boolean
  editable: Record<string, number>
  onEdit: (key: string) => void
  campaigns: Campaign[]
  onChanged: (message: string) => void
  /** What his last tap on it came back with. */
  problem?: string
  onAct: (action: PostAction, fields?: { at?: string }) => void
  /** A batch post still to go: its batch's captions redone. */
  onRedo?: (mode: RedoMode) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [addingMusic, setAddingMusic] = useState(false)
  const [retiming, setRetiming] = useState(false)
  const musicWord = useCanChangeMusic(post) ? 'Change music' : 'Add music'
  const missed = missedPost(post)
  const again = goingAgain(post)
  const tone = again ? 'warn' : post.status === 'posted' ? (post.error ? 'warn' : 'ok') : missed ? 'bad' : 'later'
  // Sent through Buffer, the backup, instead of Postiz.
  const viaBuffer = (post.viaBuffer ?? []).length > 0 ? ' · via Buffer' : ''
  const live = post.accounts.filter((a) => !a.held)
  // In the row, the platforms' marks; the usernames once it is opened (his
  // ask, 2026-11-13).
  const line = missed ? (
    <>
      <span>Didn't go out on</span>
      <PlatformIcons accounts={missedAccounts(post)} />
      {again ? <span>· posting again {timeLabel(post.retryAt)}</span> : null}
    </>
  ) : (
    <>
      <PlatformIcons accounts={post.status === 'posted' ? live : post.accounts} />
      {post.status === 'writing' ? <span>{post.error ?? 'Writing the caption…'}</span> : null}
      {post.status === 'uploading' ? <span>Sending…</span> : null}
      {viaBuffer ? <span>{viaBuffer.slice(3)}</span> : null}
    </>
  )
  const links = postLinks(post)
  // Its views, once the server has read them (postiz/views.ts).
  const views = post.status === 'posted' && post.views ? Object.values(post.views).reduce((n, v) => n + (Number(v) || 0), 0) : null
  return (
    <li className={`post${missed ? ' missed-row' : ''}`}>
      <button type="button" className="post-head as-button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="post-time">{again ? timeLabel(post.retryAt) : post.status === 'failed' ? '-' : timeLabel(post.postAt)}</span>
        <span className="post-title">{post.campaignName}</span>
        <span className={`state-chip ${tone}`}>
          {again
            ? 'Posting again'
            : post.status === 'posted'
              ? post.error?.startsWith('Not posted to')
                ? 'Partly'
                : 'Posted'
              : post.status === 'failed'
                ? 'Not posted'
                : post.status === 'error'
                  ? 'Failed'
                  : waitingForTime(post)
                    ? 'Scheduled'
                    : 'Going out'}
        </span>
      </button>
      <div className={`post-line icons${tone === 'bad' ? ' bad' : tone === 'warn' && missed ? ' warn' : ''}`}>
        {line}
        {views !== null ? <span className="views-pill">{shortNumber(views)} views</span> : null}
      </div>
      {open ? (
        <>
          <div className="post-accounts">{post.accounts.map(accountLabel).join(', ')}</div>
          {post.error && (missed || post.status === 'posted') ? <div className="hint warn-text">{post.error}</div> : null}
          {post.caption ? <div className="post-caption-read">{post.caption}</div> : null}
          <Watch post={post} />
          {onRedo ? <RedoBatch onRedo={onRedo} /> : null}
        </>
      ) : null}
      {(post.status === 'scheduled' || post.status === 'approved') && post.error ? (
        <div className={`hint${post.error.startsWith("The caption couldn't") ? ' warn-text' : ''}`}>{post.error}</div>
      ) : null}
      {post.repostDue ? (
        <div className="hint warn-text">Time to repost - open the post and tap Repost.</div>
      ) : null}
      {links.length > 0 ? (
        <div className="post-links">
          {links.map((link) => (
            <a key={link.key} className="linkbtn" href={link.href} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          ))}
        </div>
      ) : null}
      {addingMusic ? <MusicAfter post={post} campaigns={campaigns} onDone={onChanged} onClose={() => setAddingMusic(false)} /> : null}
      {retiming && canMove(post) ? (
        <MoveTime
          post={post}
          busy={busy}
          onMove={(at) => {
            setRetiming(false)
            onAct('move', { at })
          }}
        />
      ) : null}
      {problem ? <p className="hint warn-text">{problem}</p> : null}
      {/* A missed row stays one line in the list; opened, his two ways. */}
      {missed && !open ? null : (
      <>
      {missed ? <MissedChoice post={post} busy={busy} onAct={onAct} /> : null}
      <div className="post-actions">
        {missed ? null : <SaveVideo post={post} />}
        <EditAgain post={post} editable={editable} onEdit={onEdit} />
        {canMove(post) ? (
          <button type="button" className={`linkbtn${retiming ? ' on' : ''}`} disabled={busy} onClick={() => setRetiming((r) => !r)}>
            Change time
          </button>
        ) : null}
        {canAddMusic(post) ? (
          <button type="button" className="linkbtn" onClick={() => setAddingMusic((m) => !m)}>
            {addingMusic ? 'Hide music' : musicWord}
          </button>
        ) : null}
        {post.status === 'error' || (post.status === 'posted' && post.error?.startsWith('Not posted to')) ? (
          <>
            <button type="button" className="linkbtn" disabled={busy} onClick={() => onAct('retry-accounts')}>
              {busy ? 'Trying…' : 'Post again now'}
            </button>
            {/* An account that won't post (mostly YouTube): disconnect and
                reconnect it there, then the button above posts to it at once,
                under the new id Postiz gives it (postiz retryAccounts). */}
            <a className="linkbtn" href={POSTIZ_ACCOUNTS} target="_blank" rel="noreferrer">
              Reconnect in Postiz
            </a>
          </>
        ) : null}
        {post.status === 'approved' || (post.status === 'scheduled' && post.postAt && new Date(post.postAt).getTime() > Date.now()) ? (
          <button type="button" className="linkbtn" disabled={busy} onClick={() => onAct('unschedule')}>
            Take back
          </button>
        ) : null}
        {post.status === 'failed' ? (
          <button type="button" className="linkbtn danger" disabled={busy} onClick={() => onAct('reject')}>
            Remove
          </button>
        ) : null}
      </div>
      </>
      )}
    </li>
  )
}

/** Copies the caption, for posting it by hand. */
function CopyCaption({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="btn small"
      onClick={() =>
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setCopied(true))
          .catch(() => setCopied(false))
      }
    >
      {copied ? 'Caption copied' : 'Copy caption'}
    </button>
  )
}

/** A post that didn't go out: his two ways (his ask, 2026-11-13: "Do you
 *  want to post it yourself now, or do you want the cutter to post it back
 *  later?"). The Cutter has already set it to go again at the next free time
 *  (postiz missedFields); posting it himself stops that, and hands him the
 *  video and its caption. */
function MissedChoice({ post, busy, onAct }: { post: ServerPost; busy: boolean; onAct: (action: PostAction) => void }) {
  const mine = Boolean(post.error?.startsWith('You posted it yourself'))
  const [chose, setChose] = useState<'self' | 'later' | null>(mine ? 'self' : null)
  const again = goingAgain(post)
  if (chose === 'self' || mine) {
    return (
      <div className="missed-choice">
        <p className="hint">
          Save the video, copy the caption, and post it on {missedAccounts(post).map(accountLabel).join(', ')}.{mine ? " The Cutter won't post it again." : ''}
        </p>
        {/* Only said once the server has it: a tap that didn't get through
            leaves the Cutter's own try on, and it would go out twice. */}
        {mine || busy ? null : (
          <p className="hint warn-text">
            The Cutter didn't get that - it may still post it.{' '}
            <button type="button" className="btn small" onClick={() => onAct('self')}>
              Tell it again
            </button>
          </p>
        )}
        <div className="post-actions">
          <SaveVideo post={post} primary />
          {post.caption ? <CopyCaption text={post.caption} /> : null}
        </div>
      </div>
    )
  }
  if (chose === 'later' && again) {
    return <p className="hint missed-choice">The Cutter posts it again {whenLabel(post.retryAt)}. Nothing to do.</p>
  }
  return (
    <div className="missed-choice">
      <p className="missed-ask">
        {again
          ? `The Cutter posts it again ${whenLabel(post.retryAt)}. Or post it yourself now?`
          : post.status === 'failed'
            ? 'Post it yourself now, or let the Cutter try again?'
            : 'Post it yourself now, or let the Cutter post it at the next free time?'}
      </p>
      <div className="post-actions">
        <button
          type="button"
          className="btn small primary"
          disabled={busy}
          onClick={() => {
            setChose('self')
            onAct('self')
          }}
        >
          Post it myself
        </button>
        <button
          type="button"
          className="btn small"
          disabled={busy}
          onClick={() => {
            setChose('later')
            if (!again) onAct('later')
          }}
        >
          {again ? 'Let the Cutter post it' : busy ? 'Setting it…' : 'Let the Cutter post it'}
        </button>
      </div>
    </div>
  )
}

/** The post a "didn't go out" notification opens, on top of the Posts
 *  screen: what missed, the video, and his two ways. */
function MissedSheet({
  post,
  loaded,
  busy,
  problem,
  onAct,
  onClose,
}: {
  post: ServerPost | null
  loaded: boolean
  busy: boolean
  problem?: string
  onAct: (action: PostAction) => void
  onClose: () => void
}) {
  return (
    <div className="missed-sheet" role="dialog" aria-label="A post that didn't go out">
      <div className="missed-sheet-head">
        <span className="missed-sheet-title">{post ? post.campaignName : "Didn't go out"}</span>
        <button type="button" className="linkbtn" onClick={onClose}>
          Close
        </button>
      </div>
      {!post ? (
        <p className="hint">{loaded ? 'That post is no longer here.' : 'Getting it…'}</p>
      ) : !missedPost(post) && !post.error?.startsWith('You posted it yourself') ? (
        <p className="hint">It went out after all - nothing to do.</p>
      ) : (
        <>
          <div className={`post-line icons${missedPost(post) ? ' bad' : ''}`}>
            <span>{missedPost(post) ? "Didn't go out on" : 'Yours to post on'}</span>
            <PlatformIcons accounts={missedPost(post) ? missedAccounts(post) : post.accounts} size={24} />
          </div>
          {post.error ? <div className="hint">{post.error.replace(/ (Posting again|Still not posted)\b.*$/s, '')}</div> : null}
          <Watch post={post} />
          {problem ? <p className="hint warn-text">{problem}</p> : null}
          <MissedChoice post={post} busy={busy} onAct={onAct} />
        </>
      )}
    </div>
  )
}

/** The post id in "#posts/missed/<id>", the link a notification opens. */
function missedIn(hash: string): string | null {
  return hash.match(/^#posts\/missed\/([\w-]+)/)?.[1] ?? null
}

/** "7:55 PM" - the day is the list's own heading. */
function timeLabel(iso: string | null): string {
  if (!iso) return 'No time'
  const at = new Date(iso)
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  // Still to come: under its day's heading. Gone out on another day: the day too.
  if (at.getTime() >= Date.now() || localDay(iso) === localDay(new Date().toISOString())) return time
  return whenLabel(iso)
}

/** When a video to approve goes (his ask, 2026-11-24): today, just its time;
 *  tomorrow, "Tomorrow"; later, its date - "November 28th". */
export function dayAndTime(iso: string | null, now = new Date()): string {
  if (!iso) return 'No time'
  const at = new Date(iso)
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(at) - day(now)) / 86_400_000)
  // Its day has gone by: yesterday's 7:55 PM would read as tonight's.
  if (days < 0) return 'Goes when approved'
  if (days === 0) return time
  if (days === 1) return `Tomorrow · ${time}`
  const n = at.getDate()
  const th = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'
  return `${at.toLocaleDateString('en-US', { month: 'long' })} ${n}${th} · ${time}`
}

/** His batch's captions redone with its campaign's rules as they are now. */
function RedoBatch({ onRedo }: { onRedo: (mode: RedoMode) => Promise<void> }) {
  const [redoing, setRedoing] = useState<RedoMode | null>(null)
  return (
    <div className="post-actions">
      {(['hashtags', 'rewrite'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className="linkbtn"
          disabled={redoing !== null}
          onClick={() => {
            setRedoing(mode)
            void onRedo(mode).finally(() => setRedoing(null))
          }}
        >
          {redoing === mode ? 'Working…' : mode === 'hashtags' ? "Add missing hashtags to this batch" : "Rewrite this batch's captions"}
        </button>
      ))}
    </div>
  )
}

/** A day block's heading: "Today" / "Fri, Nov 13", "Tomorrow" / "Sat, Nov
 *  14", then the weekday itself - "Sunday" / "Nov 15" - for the week ahead. */
function dayTitle(date: string | null): { name: string; date: string } {
  if (!date) return { name: 'No time yet', date: '' }
  const today = localDay(new Date().toISOString())
  if (date === today) return { name: 'Today', date: dayLabel(date) }
  if (date === localDay(new Date(Date.now() + 24 * 3_600_000).toISOString())) return { name: 'Tomorrow', date: dayLabel(date) }
  const at = new Date(`${date}T12:00:00`)
  const ahead = (at.getTime() - Date.now()) / 86_400_000
  if (ahead < 6.5) return { name: at.toLocaleDateString(undefined, { weekday: 'long' }), date: at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
  return { name: dayLabel(date), date: '' }
}

/** A video to show him on its own: one that can't go up until he does
 *  something, or one that has failed again and again while it is tried by
 *  itself - it sat as "1 video going up" for days with no word of why and
 *  no way to stop it (Ilyan's Vugola video, 2026-12-02). */
export function needsHim(item: Pick<Sending, 'entry' | 'now'>): boolean {
  // No signal is not his to act on: it goes when there is (the line says so).
  const error = item.entry.error ?? ''
  return Boolean(item.entry.stuck) || (!item.now && item.entry.tries >= 3 && error !== '' && !/^No connection/i.test(error))
}

/** A video that can't go up until he does something - its copy gone from
 *  the phone, signed out - or that keeps failing: what is wrong, and his two
 *  ways out. */
function SendingRow({ item, onRemove }: { item: Sending; onRemove: () => void }) {
  const { entry } = item
  const retrying = !entry.stuck
  return (
    <li className="post">
      <div className="post-head">
        <span className="dot bad" aria-hidden />
        <span className="post-title">{entry.campaign.name}</span>
        <span className="post-when">{retrying ? `Tried ${entry.tries} times` : 'Not sent'}</span>
      </div>
      <div className="post-line bad">
        {entry.meta.fileName}: {entry.error}
      </div>
      {retrying ? <div className="hint">Still tried again by itself - or stop it if you don't need it.</div> : null}
      <div className="post-actions">
        <button type="button" className="btn small" onClick={() => void retryStuck(entry.key)}>
          Try again
        </button>
        <button
          type="button"
          className="linkbtn danger"
          onClick={() => window.confirm("Stop sending this video? It won't be posted.") && onRemove()}
        >
          Stop sending
        </button>
      </div>
    </li>
  )
}

/** Everything still on its way, as one line: the videos going up from this
 *  phone - one at a time, so the rest are only waiting their turn - and what
 *  the server is still getting ready. Each one shows in Up next as soon as
 *  it is ready. Open it to see them one by one. */
function OnTheWay({ sending, working }: { sending: Sending[]; working: ServerPost[] }) {
  const [open, setOpen] = useState(false)
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  const now = sending.find((item) => item.now)
  const writing = working.filter((p) => p.status === 'writing').length
  const arriving = working.length - writing
  const count = sending.length
  const head =
    count > 0
      ? `${count} video${count === 1 ? '' : 's'} going up`
      : `${working.length} getting ready`
  const line = [
    count === 0
      ? null
      : offline
        ? 'No signal - they go up by themselves when there is.'
        : now
          ? `Now ${now.entry.meta.fileName} · ${Math.round(now.progress * 100)}%${count > 1 ? ` · ${count - 1} waiting their turn` : ''}`
          : 'Starting again in a moment…',
    arriving > 0 ? `${arriving} arriving on the server` : null,
    writing > 0 ? `Claude is writing ${writing === 1 ? 'a caption' : `${writing} captions`}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="post">
      <button type="button" className="post-head as-button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`dot ${offline && count > 0 ? 'warn' : 'later'}`} aria-hidden />
        <span className="post-title">{head}</span>
        <span className="post-when">{open ? 'Hide' : 'Show'}</span>
      </button>
      <div className="post-line">{line}</div>
      {now ? (
        <div className="bar">
          <div style={{ width: `${Math.round(now.progress * 100)}%` }} />
        </div>
      ) : null}
      <div className="hint">Each one shows in Up next as soon as it is ready - nothing to do here.</div>
      {open ? (
        <ul className="posts-list batch-inside">
          {sending.map((item) => (
            <li key={item.entry.key} className="post">
              <div className="post-head">
                <span className="dot later" aria-hidden />
                <span className="post-title">{item.entry.campaign.name}</span>
                <span className="post-when">{item.now ? `${Math.round(item.progress * 100)}%` : 'Waiting its turn'}</span>
              </div>
              <div className="post-line">{item.entry.meta.fileName}</div>
            </li>
          ))}
          {working.map((post) => (
            <li key={post.id} className="post">
              <div className="post-head">
                <span className="dot later" aria-hidden />
                <span className="post-title">{post.campaignName}</span>
                <span className="post-when">{post.status === 'writing' ? 'Caption' : 'Arriving'}</span>
              </div>
              <div className="post-line">{post.status === 'writing' ? (post.error ?? 'Claude is writing the caption…') : 'The last parts are arriving…'}</div>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function PostsView({
  campaigns,
  onBack,
  editable,
  onEditAgain,
  onFixSync,
  syncing = null,
  remaking = [],
  newPost = true,
}: {
  campaigns: Campaign[]
  /** "+ New post" offered: not to a Trial-reels-only login, which can post
   *  nothing else (the server refuses it). */
  newPost?: boolean
  /** Back where it was opened from; none as a tab of its own. */
  onBack?: () => void
  editable: Record<string, number>
  onEditAgain: (key: string) => void
  /** Fix sync on a post, and the post being checked. */
  onFixSync?: (key: string) => void
  syncing?: string | null
  /** Post keys he is making again: not shown until the new version replaces them. */
  remaking?: string[]
}) {
  const [allPosts, setPosts] = useState<ServerPost[]>(lastPosts)
  const remakingSet = new Set(remaking)
  const posts = allPosts.filter((p) => !isBeingRemade(p, remakingSet))
  const [making, setMaking] = useState(false)
  const profile = postingHere()?.profile ?? null
  const [problem, setProblem] = useState<string | null>(null)
  // What a tap on a post came back with, shown under that post - at the top
  // of a long list it went unseen, and "Post again" looked like it did
  // nothing (2026-10-29).
  const [postProblems, setPostProblems] = useState<Record<string, string>>({})
  const postProblem = (id: string, message: string | null) =>
    setPostProblems((all) => {
      const { [id]: _gone, ...rest } = all
      return message ? { ...rest, [id]: message } : rest
    })
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [approvingAll, setApprovingAll] = useState(false)
  // Ticking posts to stop - a whole campaign, or one by one.
  const [stopping, setStopping] = useState(false)
  /** Saving videos waiting for approval to the phone, many at once (SavePicker). */
  const [savingMany, setSavingMany] = useState(false)
  // One campaign at a time, or all of them - remembered on this phone.
  const [shown, setShown] = useState<string | null>(shownCampaign)
  // Day blocks he opened or closed; by itself Today and Tomorrow are open,
  // later days are one line each he opens with a tap.
  const [dayOpen, setDayOpen] = useState<Record<string, boolean>>({})
  const outgoing = useSending()
  const [loaded, setLoaded] = useState(false)
  // The post a "didn't go out" notification opened (#posts/missed/<id>).
  const [focus, setFocus] = useState<string | null>(() => missedIn(window.location.hash))
  useEffect(() => {
    const onHash = () => {
      const id = missedIn(window.location.hash)
      if (!id) return
      setFocus(id)
      window.scrollTo?.(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const closeFocus = () => {
    setFocus(null)
    if (missedIn(window.location.hash)) history.replaceState(null, '', `${window.location.pathname}#posts`)
  }

  const load = useCallback(async (fresh = false) => {
    try {
      const next = await listPosts(fresh)
      setPosts(next)
      setLoaded(true)
      setProblem(null)
      void tidySends(next)
    } catch (error) {
      setProblem(error instanceof PostingError && error.later ? 'No connection - showing the posts as they last were.' : String((error as Error).message ?? error))
    }
  }, [])

  /** Music was added to a post and sent as a new version: say so, and look again. */
  const onMusicDone = (message: string) => {
    setSaid(message)
    void load(true)
  }

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  // A video that just finished going up shows as soon as the server has it.
  const sentCount = outgoing.filter((s) => s.entry.state === 'sent').length
  useEffect(() => {
    if (sentCount > 0) void load(true)
  }, [sentCount, load])

  const act = async (post: ServerPost, action: PostAction, fields?: { caption?: string; at?: string; disliked?: boolean }) => {
    // Saving an edit happens as he leaves the box - often by tapping
    // Approve, which carries the same words. It never holds the buttons,
    // or that tap would land on a disabled one and be lost.
    if (action === 'edit') {
      void postAction('edit', post.id, fields).catch(() => {})
      return
    }
    setBusy((b) => new Set(b).add(post.id))
    try {
      const { alsoApproved, ...next } = await postAction(action, post.id, fields)
      // An action's reply carries Postiz's link only: the server's own, from
      // the list, stays until the next read.
      setPosts((ps) => ps.map((p) => (p.id === next.id ? { ...next, videoUrl: next.videoUrl ?? p.videoUrl } : p)))
      postProblem(post.id, next.status === 'waiting' && next.error && action === 'approve' ? next.error : null)
      // His third yes in a batch approves the rest of it on the server.
      if (alsoApproved) {
        setSaid(`The other ${alsoApproved} of this batch are approved too.`)
        void load(true)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      postProblem(
        post.id,
        (action === 'ready' || action === 'self' || action === 'later') && /unknown action/i.test(message)
          ? 'This needs the server updated first - run ./deploy-server.sh in silence-cutter.'
          : message,
      )
    } finally {
      setBusy((b) => {
        const rest = new Set(b)
        rest.delete(post.id)
        return rest
      })
    }
  }

  const inPosts = campaignsIn(posts)
  const showing = shown && inPosts.some((c) => c.id === shown) ? shown : null
  const view = showing ? posts.filter((p) => p.campaignId === showing) : posts
  const show = (id: string | null) => {
    setShown(id)
    rememberShown(id)
  }
  /** One batch's captions written again with its campaign's rules as they
   *  are now - after he added a hashtag, say. */
  const redoBatch = async (batch: ServerPost[], mode: RedoMode) => {
    const owner = campaigns.find((c) => c.id === batch[0].campaignId)
    if (!owner?.posting) {
      setProblem(`${batch[0].campaignName} has no caption rules on this phone - set them in its Posting first.`)
      return
    }
    const tags = owner.posting.hashtags
    if (mode === 'hashtags' && tags.length === 0) {
      setProblem(`${owner.name} has no hashtags yet - add them in its Posting, then come back.`)
      return
    }
    const ask =
      mode === 'hashtags'
        ? `Add ${tags.join(' ')} to these ${batch.length} ${owner.name} posts? Captions stay as they are; times stay the same.`
        : `Have Claude write these ${batch.length} ${owner.name} captions again with its caption rules${tags.length > 0 ? ` and ${tags.join(' ')}` : ''}? Times stay the same.`
    if (!window.confirm(ask)) return
    try {
      setSaid(redoSaid(owner.name, await redoCaptions(owner.id, owner.posting, batch.map((p) => p.id), mode), mode, tags))
      void load(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setProblem(/unknown action/i.test(message) ? 'Redoing captions needs the server updated first - run ./deploy-server.sh in silence-cutter.' : message)
    }
  }
  const waiting = view.filter((p) => p.status === 'waiting' && !p.ready)
  const approvable = waiting.filter((p) => p.approval !== 'brand' && p.caption?.trim())
  const sendingNow = outgoing.filter((s) => s.entry.state === 'sending')
  const sendingKeys = new Set(sendingNow.map((s) => s.entry.key))
  // On the way: what is still going up from this phone, and what the server
  // is still getting ready (the last parts arriving, Claude writing the
  // caption) - seconds to minutes, then each goes into Up next.
  const working = view.filter((p) => (p.status === 'uploading' || p.status === 'writing') && !sendingKeys.has(p.key))
  // To approve on top; then what is set to go, by day; then what went out in
  // the last hours (postsList.postsOrder). Approved is scheduled, to him.
  const order = postsOrder(view)
  /** A batch post still to go: its batch's captions can be redone. */
  const redoFor = (post: ServerPost) => {
    if (!post.batch) return undefined
    const batch = [...order.toApprove, ...order.next].filter((p) => p.batch && p.campaignId === post.campaignId && !missedPost(p))
    return (mode: RedoMode) => redoBatch(batch, mode)
  }
  const other = (post: ServerPost) => (
    <OtherPost
      key={post.id}
      editable={editable}
      onEdit={onEditAgain}
      campaigns={campaigns}
      onChanged={onMusicDone}
      post={post}
      busy={busy.has(post.id)}
      problem={postProblems[post.id]}
      onAct={(action, fields) => void act(post, action, fields)}
      onRedo={post.status === 'scheduled' || post.status === 'approved' ? redoFor(post) : undefined}
    />
  )

  /** Three at a time: each approval waits on the server putting the post
   *  into Postiz, and 25 one after another kept the screen on for minutes. */
  const approveThese = async (these: ServerPost[]) => {
    const queue = [...these]
    const worker = async () => {
      for (let post = queue.shift(); post; post = queue.shift()) await act(post, 'approve')
    }
    await Promise.all([worker(), worker(), worker()])
  }
  const approveAll = async () => {
    setApprovingAll(true)
    await approveThese(approvable)
    setApprovingAll(false)
  }

  const nothing = posts.length === 0 && sendingNow.length === 0
  // Accounts picked somewhere - not just a campaign with times saved.
  const profileNow = postingHere()?.profile
  const anyAccounts = Boolean(profileNow) && campaigns.some((c) => placeFor(profileNow!, c.id).accounts.length > 0)
  const canStop = stoppable(posts)

  return (
    <FixSync.Provider value={{ onFixSync, syncing }}>
    <section className="screen posts">
      {onBack ? (
        <button type="button" className="back" onClick={onBack}>
          <ChevronLeft /> Videos
        </button>
      ) : null}
      <div className="screen-head">
        <h1>Posts</h1>
        <div className="actions-row">
          {canStop.length > 0 && !stopping ? (
            <button type="button" className="btn small" onClick={() => setStopping(true)}>
              Select
            </button>
          ) : null}
          {profile && newPost && !making && !stopping ? (
            <button type="button" className="btn small" onClick={() => setMaking(true)}>
              <PlusIcon /> New post
            </button>
          ) : null}
        </div>
      </div>

      {stopping ? (
        <StopPicker
          posts={canStop}
          onCancel={() => setStopping(false)}
          onDone={(message) => {
            setStopping(false)
            setSaid(message)
            void load(true)
          }}
        />
      ) : null}

      {savingMany && !stopping ? <SavePicker posts={order.toApprove} onClose={() => setSavingMany(false)} /> : null}

      {/* While picking, only the picker: the lists below would be the same
          posts twice. */}
      {stopping || savingMany ? null : (
      <>
      {profile && making ? (
        <NewPost campaigns={campaigns} profile={profile} onDone={() => setMaking(false)} onCancel={() => setMaking(false)} />
      ) : null}

      {said ? (
        <div className="notice">
          <span>{said}</span>
          <button type="button" className="linkbtn" onClick={() => setSaid(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {problem ? (
        <div className="notice">
          <span>{problem}</span>
          <button type="button" className="linkbtn" onClick={() => setProblem(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {focus ? (
        <MissedSheet
          post={allPosts.find((p) => p.id === focus) ?? null}
          loaded={loaded}
          busy={busy.has(focus)}
          problem={postProblems[focus]}
          onAct={(action) => {
            const post = allPosts.find((p) => p.id === focus)
            if (post) void act(post, action)
          }}
          onClose={closeFocus}
        />
      ) : null}

      {inPosts.length > 1 ? (
        // One box, not a button for each of up to 30 campaigns.
        <select className="posts-filter" aria-label="Show campaign" value={showing ?? ''} onChange={(e) => show(e.target.value || null)}>
          <option value="">All campaigns · {posts.length}</option>
          {inPosts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.count}
            </option>
          ))}
        </select>
      ) : null}

      {nothing ? (
        <p className="empty">
          {!anyAccounts
            ? 'No campaign has accounts picked yet, so nothing is sent. Pick them in Campaigns - open a campaign, then Posting.'
            : 'Nothing yet. Finished videos show up here on their way to Postiz.'}
        </p>
      ) : null}

      {sendingNow.length > 0 || working.length > 0 ? (
        <ul className="posts-list on-the-way">
          {/* What he has to act on, one by one; the rest is one line. */}
          {sendingNow
            .filter((item) => needsHim(item))
            .map((item) => (
              <SendingRow key={item.entry.key} item={item} onRemove={() => void forgetSend(item.entry.key)} />
            ))}
          {sendingNow.some((item) => !needsHim(item)) || working.length > 0 ? (
            <OnTheWay sending={sendingNow.filter((item) => !needsHim(item))} working={working} />
          ) : null}
        </ul>
      ) : null}

      {order.toApprove.length > 0 ? (
        <section className="post-group to-approve">
          <div className="group-head">
            <span className="group-name">To approve</span>
            <span className="group-count">{order.toApprove.length}</span>
            {/* Save them all to the phone at once, or the ones he picks. */}
            {order.toApprove.length > 1 && !stopping ? (
              <button type="button" className="btn small" onClick={() => setSavingMany(true)}>
                Save
              </button>
            ) : null}
            {approvable.length > 1 && !stopping ? (
              <button type="button" className="btn small primary" disabled={approvingAll} onClick={() => void approveAll()}>
                {approvingAll ? 'Approving…' : `Approve all ${approvable.length}`}
              </button>
            ) : null}
          </div>
          {order.toApprove.some((p) => p.batch) ? <p className="hint tip">Approve {BATCH_TRUST} of a batch and the rest of it goes by itself.</p> : null}
          <ul className="posts-list">
            {order.toApprove.map((post) => (
              <WaitingPost
                key={post.id}
                editable={editable}
                onEdit={onEditAgain}
                post={post}
                busy={busy.has(post.id)}
                problem={postProblems[post.id]}
                onAct={(action, fields) => void act(post, action, fields)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {byDay(order.next).map(({ date, posts: day }, i) => {
        const key = date ?? 'none'
        const title = dayTitle(date)
        // Today and Tomorrow open by themselves - or the first day there is.
        const near = i === 0 || title.name === 'Today' || title.name === 'Tomorrow'
        const isOpen = dayOpen[key] ?? near
        const missing = day.filter((p) => goingAgain(p)).length
        return (
          <section key={key} className={`post-group day-block${isOpen ? ' open' : ''}`}>
            <button
              type="button"
              className="group-head day-title"
              aria-expanded={isOpen}
              onClick={() => setDayOpen((all) => ({ ...all, [key]: !isOpen }))}
            >
              <span className="group-name">{title.name}</span>
              {title.date ? <span className="group-date">{title.date}</span> : null}
              {missing > 0 ? <span className="state-chip warn">{missing} again</span> : null}
              <span className="group-count">{day.length}</span>
              <span className="group-chevron" aria-hidden>
                <ChevronDown />
              </span>
            </button>
            {isOpen ? <ul className="posts-list">{day.map((post) => other(post))}</ul> : null}
          </section>
        )
      })}

      {order.justPosted.length > 0 ? (
        <section className="post-group done">
          <div className="group-head">
            <span className="group-name">Just posted</span>
            <span className="group-date">last {JUST_POSTED_MS / 3_600_000} hours</span>
            <span className="group-count">{order.justPosted.length}</span>
          </div>
          <ul className="posts-list">{order.justPosted.map((post) => other(post))}</ul>
        </section>
      ) : null}

      {/* What didn't go out and won't go again by itself: at the bottom, one
          line he opens - each one also came as a notification. */}
      {order.missed.length > 0 ? (
        <section className={`post-group missed${dayOpen.missed ? ' open' : ''}`}>
          <button
            type="button"
            className="group-head day-title"
            aria-expanded={Boolean(dayOpen.missed)}
            onClick={() => setDayOpen((all) => ({ ...all, missed: !all.missed }))}
          >
            <span className="group-name">Didn't go out</span>
            <span className="group-date">last 24 hours</span>
            <span className="group-count">{order.missed.length}</span>
            <span className="group-chevron" aria-hidden>
              <ChevronDown />
            </span>
          </button>
          {dayOpen.missed ? <ul className="posts-list">{order.missed.map((post) => other(post))}</ul> : null}
        </section>
      ) : null}
      </>
      )}
    </section>
    </FixSync.Provider>
  )
}
