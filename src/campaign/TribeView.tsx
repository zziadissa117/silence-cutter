// The Tribe tab (tribe.ts): every video he made for Tribe, kept on the phone
// with its recording until he marks it approved. Waiting on Tribe on top -
// watch it, save it again, edit it again when Tribe asks for a change - and
// the approved ones folded below (their recording gone, the video kept).

import { useEffect, useRef, useState } from 'react'

import { FullPage } from './FullPage'
import { CloseIcon } from './icons'
import { formatTime } from './jobs'
import { canShareFiles, share } from './jobs'
import { approveTribe, forgetJob, hasRecording, loadHeldVideo, tribeKept, unapproveTribe, type StoredJob } from './store'
import { approvedOnServer, backUpAll, backupOn, bringBack, deleteFromServer, needsBackup, serverOnly } from './tribeBackup'

interface TribeVideo {
  id: string
  name: string
  headline: string
  seconds: number
  madeAt: number
  version: number
  approvedAt?: number
  /** Its campaign's name ('' for Trybe's own). */
  campaign: string
  campaignId: string
  /** A Two of you video: its pair (twinMake.pairCombo). */
  twin?: string
  /** Being made again (Edit again): its last version is what shows. */
  editing?: boolean
  recording: boolean
  /** On his server too (tribeBackup.ts). */
  backedUp: boolean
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
  const backingUp = useRef(false)
  const [unsaved, setUnsaved] = useState(0)
  /** Kept on his server, not on this phone (a phone wiped, or another one). */
  const [onServer, setOnServer] = useState<StoredJob[]>([])

  useEffect(() => {
    let alive = true
    void serverOnly()
      .then((rows) => alive && setOnServer(rows))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [readAgain])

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
          recording: await hasRecording(r.id),
          backedUp: !needsBackup(r),
        })),
      )
      if (!alive) return
      setVideos(list.sort((a, b) => b.madeAt - a.madeAt))
      // One being made again goes up once it is made.
      const mine = all.filter((r) => !r.editing)
      // What hasn't gone up to his server yet goes now, in the background.
      if (backupOn() && mine.some(needsBackup) && !backingUp.current) {
        backingUp.current = true
        void backUpAll(mine)
          .then((missed) => {
            setUnsaved(missed)
            if (missed < mine.filter(needsBackup).length) setReadAgain((n) => n + 1)
          })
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
        return
      }
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    })

  const waiting = (videos ?? []).filter((v) => !v.approvedAt)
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
          {backupOn() ? (v.backedUp ? ' · on your server ✓' : ' · going to your server…') : ''}
        </span>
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
        Add your videos as usual and pick Trybe for them. They&rsquo;re made, never posted, and kept here with their recording until you mark them approved -
        edit again whenever Trybe asks for a change.
      </p>
      {editing > 0 ? (
        <p className="hint">
          {editing} being edited on Videos{editing === 1 ? '' : ' now'}.
        </p>
      ) : null}
      {said ? <p className="hint warn-text">{said}</p> : null}
      {!backupOn() ? (
        <p className="hint">Only on this phone. Connect your server in Settings → Server and every Trybe video is backed up there too.</p>
      ) : unsaved > 0 ? (
        <p className="hint warn-text">
          {unsaved} not on your server yet (no signal, or its disk is full) - tried again next time you open Trybe.
        </p>
      ) : null}
      {onServer.length > 0 ? (
        <div className="group">
          <div className="group-title">
            On your server, not on this phone <span className="bank-count">{onServer.length}</span>
          </div>
          <ul className="tribe-list">
            {onServer.map((r) => (
              <li key={r.id} className="tribe-item">
                <div className="tribe-text">
                  <span className="row-name">{r.held?.headline || r.headlineText || r.fileName}</span>
                  <span className="hint">
                    {r.madeAt ? `Made ${dayOf(r.madeAt)}` : 'Made'}
                    {(r.version ?? 1) > 1 ? ` · edit ${r.version}` : ''}
                    {r.tribe?.approvedAt ? ` · approved ${dayOf(r.tribe.approvedAt)}` : ''}
                  </span>
                  <div className="actions-row">
                    <button type="button" className="btn small primary" disabled={busy !== null} onClick={() => void act(r.id, () => bringBack(r))}>
                      {busy === r.id ? 'Bringing it back…' : 'Bring back to this phone'}
                    </button>
                    <button
                      type="button"
                      className="linkbtn warn-text"
                      disabled={busy !== null}
                      onClick={() => {
                        if (window.confirm('Delete this video from your server?')) void act(r.id, () => deleteFromServer(r.id))
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {videos === null ? null : waiting.length === 0 ? (
        <p className="empty">Nothing waiting on Trybe.</p>
      ) : (
        <div className="group">
          <div className="group-title">
            Waiting on Trybe <span className="bank-count">{waiting.length}</span>
          </div>
          {[...new Set(waiting.map((v) => v.campaign))].map((name) => (
            <div key={name || '-'}>
              {name ? (
                <div className="list-title">
                  {name} <span className="bank-count">{waiting.filter((v) => v.campaign === name).length}</span>
                </div>
              ) : null}
              <ul className="tribe-list">{waiting.filter((v) => v.campaign === name).map(row)}</ul>
            </div>
          ))}
        </div>
      )}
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
