// The Tribe tab (tribe.ts): every video he made for Tribe, kept on the phone
// with its recording until he marks it approved. To send on top - watch it,
// save it, edit it again, Submitted once he has sent it (asked right after he
// saves it); then Revisions, folded: the ones sent, waiting on Trybe's word -
// edit again when they ask for a change; the approved ones folded below
// (their recording gone, the video kept). Backed up to his server quietly
// (his ask, 2026-12-15: only the video, edit again, save, approve).

import { useEffect, useRef, useState } from 'react'

import { FullPage } from './FullPage'
import { CloseIcon } from './icons'
import { formatTime } from './jobs'
import { canShareFiles, share } from './jobs'
import { approveTribe, forgetJob, hasRecording, loadHeldVideo, submitTribe, tribeKept, unapproveTribe, unsubmitTribe } from './store'
import { tribePlace } from './tribe'
import { approvedOnServer, backUpAll, backupOn, deleteFromServer, needsBackup } from './tribeBackup'

interface TribeVideo {
  id: string
  name: string
  headline: string
  seconds: number
  madeAt: number
  version: number
  approvedAt?: number
  /** The go of it he sent to Trybe (Submitted). */
  submitted?: number
  /** Its campaign's name ('' for Trybe's own). */
  campaign: string
  campaignId: string
  /** A Two of you video: its pair (twinMake.pairCombo). */
  twin?: string
  /** Being made again (Edit again): its last version is what shows. */
  editing?: boolean
  recording: boolean
}

const dayOf = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

export function TribeView({
  version,
  editing,
  onEditAgain,
  onEditCaptions = () => {},
  campaignName = () => '',
}: {
  version: number
  editing: number
  onEditAgain: (id: string) => void
  /** A Two of you video's captions fixed (its takes'), and it made again. */
  onEditCaptions?: (campaignId: string, combo: string) => void
  /** The campaign a video was made for: Two of you videos come in from
   *  every campaign's Batch tab (his ask, 2026-12-05), listed under its name. */
  campaignName?: (campaignId: string) => string
}) {
  const [videos, setVideos] = useState<TribeVideo[] | null>(null)
  const [readAgain, setReadAgain] = useState(0)
  const [watching, setWatching] = useState<TribeVideo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [showApproved, setShowApproved] = useState(false)
  const [showRevisions, setShowRevisions] = useState(false)
  /** Just saved: Submitted asked for right there, so it isn't forgotten. */
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const backingUp = useRef(false)

  useEffect(() => {
    let alive = true
    void tribeKept().then(async (rows) => {
      const all = rows.filter((r) => r.held)
      const list = await Promise.all(
        all.map(async (r) => ({
          id: r.id,
          name: r.fileName,
          headline: r.held!.headline || r.headlineText || '',
          seconds: r.held!.duration,
          madeAt: r.at,
          campaign: campaignName(r.campaignId),
          campaignId: r.campaignId,
          ...(r.batch?.kept?.combo.startsWith('twin:') ? { twin: r.batch.kept.combo } : {}),
          ...(r.editing ? { editing: true } : {}),
          version: r.version ?? 1,
          ...(r.tribe?.approvedAt ? { approvedAt: r.tribe.approvedAt } : {}),
          ...(r.tribe?.submitted !== undefined ? { submitted: r.tribe.submitted } : {}),
          recording: await hasRecording(r.id),
        })),
      )
      if (!alive) return
      setVideos(list.sort((a, b) => b.madeAt - a.madeAt))
      // One being made again goes up once it is made.
      const mine = all.filter((r) => !r.editing)
      // What hasn't gone up to his server yet goes now, quietly in the background.
      if (backupOn() && mine.some(needsBackup) && !backingUp.current) {
        backingUp.current = true
        void backUpAll(mine)
          .catch(() => 0)
          .finally(() => (backingUp.current = false))
      }
    })
    return () => {
      alive = false
    }
  }, [version, readAgain])

  const act = async (id: string, what: () => Promise<void>) => {
    setBusy(id)
    setSaid(null)
    try {
      await what()
      setReadAgain((n) => n + 1)
    } catch (error) {
      setSaid(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const save = (v: TribeVideo) =>
    act(v.id, async () => {
      const blob = await loadHeldVideo(v.id)
      if (!blob) throw new Error('This video is no longer on the phone.')
      const file = new File([blob], `${v.name.replace(/\.[^./]+$/, '')}${v.version > 1 ? ` v${v.version}` : ''}.mp4`, { type: 'video/mp4' })
      if (canShareFiles([file])) {
        await share([file])
      } else {
        const url = URL.createObjectURL(file)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
      // Saved to send: Submitted asked for right away (not once it is sent).
      if (tribePlace(v) === 'send') setJustSaved(v.id)
    })

  const submit = (v: TribeVideo) =>
    act(v.id, async () => {
      await submitTribe(v.id, v.version)
      setJustSaved(null)
    })

  const toSend = (videos ?? []).filter((v) => tribePlace(v) === 'send')
  const revisions = (videos ?? []).filter((v) => tribePlace(v) === 'revisions')
  const approved = (videos ?? []).filter((v) => v.approvedAt)

  const row = (v: TribeVideo) => (
    <li key={v.id} className="tribe-item">
      <button type="button" className="tribe-still" aria-label={`Watch ${v.name}`} onClick={() => setWatching(v)}>
        <Still id={v.id} />
        <span className="var-len">{formatTime(v.seconds)}</span>
      </button>
      <div className="tribe-text">
        <span className="row-name">{v.headline || v.name}</span>
        <span className="hint">
          Made {dayOf(v.madeAt)}
          {v.version > 1 ? ` · edit ${v.version}` : ''}
          {v.editing ? ' · being edited - this is the last version' : ''}
          {v.approvedAt ? ` · approved ${dayOf(v.approvedAt)}` : ''}
          {!v.approvedAt && v.submitted !== undefined && v.submitted < v.version ? ` · edit ${v.submitted} was submitted` : ''}
        </span>
        {justSaved === v.id ? (
          <div className="tribe-submit-ask">
            <span>Saved. Sent it to Trybe?</span>
            <button type="button" className="btn small primary" disabled={busy !== null} onClick={() => void submit(v)}>
              Submitted
            </button>
          </div>
        ) : null}
        <div className="actions-row">
          <button type="button" className="btn small" disabled={busy !== null} onClick={() => void save(v)}>
            Save
          </button>
          {!v.approvedAt ? (
            <>
              {v.twin ? (
                <button type="button" className="btn small" disabled={busy !== null} onClick={() => onEditCaptions(v.campaignId, v.twin!)}>
                  Edit captions
                </button>
              ) : (
                <button type="button" className="btn small" disabled={busy !== null || !v.recording || v.editing} onClick={() => onEditAgain(v.id)}>
                  {v.editing ? 'Being edited' : 'Edit again'}
                </button>
              )}
              <button
                type="button"
                className="btn small primary"
                disabled={busy !== null}
                onClick={() => {
                  if (window.confirm('Trybe approved it? Its recording leaves the phone to free space - the finished video stays here.')) {
                    void act(v.id, async () => {
                      await approveTribe(v.id)
                      await approvedOnServer(v.id)
                    })
                  }
                }}
              >
                Approved ✓
              </button>
              {tribePlace(v) === 'send' && justSaved !== v.id ? (
                <button type="button" className="btn small" disabled={busy !== null || v.editing} onClick={() => void submit(v)}>
                  Submitted
                </button>
              ) : null}
              {tribePlace(v) === 'revisions' ? (
                <button type="button" className="linkbtn" disabled={busy !== null} onClick={() => void act(v.id, () => unsubmitTribe(v.id))}>
                  Not submitted
                </button>
              ) : null}
            </>
          ) : (
            <>
              <button type="button" className="btn small" disabled={busy !== null} onClick={() => void act(v.id, () => unapproveTribe(v.id))}>
                Not approved
              </button>
              <button
                type="button"
                className="linkbtn warn-text"
                disabled={busy !== null}
                onClick={() => {
                  if (window.confirm(`Delete this video from the phone${backupOn() ? ' and your server' : ''}?`)) {
                    void act(v.id, async () => {
                      await forgetJob(v.id)
                      await deleteFromServer(v.id)
                    })
                  }
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
        {!v.approvedAt && !v.recording ? <span className="hint warn-text">Its recording is gone - it can be saved, not edited again.</span> : null}
      </div>
    </li>
  )

  return (
    <section className="screen tribe">
      <div className="screen-head">
        <h1>Trybe</h1>
      </div>
      <p className="hint tip">
        Save a video, send it to Trybe, tap Submitted: it moves to Revisions, where you edit it again when Trybe asks for a change. Approved when
        they say it&rsquo;s fine.
      </p>
      {editing > 0 ? (
        <p className="hint">
          {editing} being edited on Videos{editing === 1 ? '' : ' now'}.
        </p>
      ) : null}
      {said ? <p className="hint warn-text">{said}</p> : null}
      {videos === null ? null : toSend.length === 0 ? (
        <p className="empty">Nothing to send to Trybe.</p>
      ) : (
        <div className="group">
          <div className="group-title">
            To send to Trybe <span className="bank-count">{toSend.length}</span>
          </div>
          {[...new Set(toSend.map((v) => v.campaign))].map((name) => (
            <div key={name || '-'}>
              {name ? (
                <div className="list-title">
                  {name} <span className="bank-count">{toSend.filter((v) => v.campaign === name).length}</span>
                </div>
              ) : null}
              <ul className="tribe-list">{toSend.filter((v) => v.campaign === name).map(row)}</ul>
            </div>
          ))}
        </div>
      )}
      {revisions.length > 0 ? (
        <div className="group">
          <button type="button" className="linkbtn" aria-expanded={showRevisions} onClick={() => setShowRevisions((s) => !s)}>
            {showRevisions ? 'Hide' : 'Show'} revisions ({revisions.length})
          </button>
          {showRevisions ? <ul className="tribe-list">{revisions.map(row)}</ul> : null}
        </div>
      ) : null}
      {approved.length > 0 ? (
        <div className="group">
          <button type="button" className="linkbtn" onClick={() => setShowApproved((s) => !s)}>
            {showApproved ? 'Hide' : 'Show'} approved ({approved.length})
          </button>
          {showApproved ? <ul className="tribe-list">{approved.map(row)}</ul> : null}
        </div>
      ) : null}

      {watching ? (
        <FullPage>
          <div className="var-viewer" role="dialog" aria-label={watching.name}>
            <div className="var-viewer-head">
              <span className="row-name">{watching.headline || watching.name}</span>
              <button type="button" className="clip-editor-close" aria-label="Close" onClick={() => setWatching(null)}>
                <CloseIcon />
              </button>
            </div>
            <div className="var-viewer-video">
              <Player id={watching.id} />
            </div>
          </div>
        </FullPage>
      ) : null}
    </section>
  )
}

/** A kept video's object URL while it is shown. */
function useHeldUrl(id: string): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    void loadHeldVideo(id).then((blob) => {
      if (!alive || !blob) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
      setUrl(null)
    }
  }, [id])
  return url
}

function Still({ id }: { id: string }) {
  const url = useHeldUrl(id)
  return url ? <video className="var-still" src={`${url}#t=0.5`} muted playsInline preload="metadata" /> : <span className="var-still" />
}

function Player({ id }: { id: string }) {
  const url = useHeldUrl(id)
  return url ? <video key={url} src={url} autoPlay playsInline loop controls /> : <p className="hint">Getting it…</p>
}
