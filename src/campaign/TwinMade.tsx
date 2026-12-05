// Two of you, made at once (twinMake.ts): on the format's card, "Make them
// now" makes every pair not made yet, first in the phone's line, and every
// video made sits in a grid - tap one to watch it (‹ › to the next), save
// them all to the phone at once. Never scheduled, never posted, no Claude.

import { useEffect, useState } from 'react'

import type { BatchBank, BatchFormat } from './batch'
import { PHASE_LABEL, canShareFiles, formatTime, share, type Job } from './jobs'
import { forgetJob, heldVideos, loadHeldVideo, type PendingJob } from './store'
import { pairsToMake } from './twinMake'
import { Still, Viewer } from './VariationsPanel'

interface Made {
  id: string
  name: string
  combo: string
  seconds: number
}

export function TwinMade({
  format,
  jobs,
  heldVersion,
  onMake,
  onRetry,
  onRemove,
  lefts,
  rights,
  onCaptions,
  takeLabel = () => '',
  listening = 0,
}: {
  /** Fix the captions of a made video's takes (its pair, by combo). */
  onCaptions: (combo: string) => void
  /** A take's short name on the card, "L1" or "R2": which takes each video
   *  is made of (his question, 2026-12-05: "Is there even a difference?"). */
  takeLabel?: (id: string) => string
  /** Takes still being listened to: the videos wait for their captions. */
  listening?: number
  /** Left and right takes in the pairs: what one more take adds. */
  lefts: number
  rights: number
  bank?: BatchBank
  format: BatchFormat
  /** This campaign's batch jobs on this phone (the ones of this format are picked out). */
  jobs: Job[]
  heldVersion?: number
  /** Makes these pairs (`from`: how many were made before, for the songs
   *  and headlines in turn) - after his caption check. */
  onMake: (pairs: { left: string; right: string }[], from: number) => void
  onRetry: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [made, setMade] = useState<Made[]>([])
  const [readAgain, setReadAgain] = useState(0)
  const [watching, setWatching] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const mine = (combo: string | undefined) => Boolean(combo?.startsWith(`twin:${format.id}:`))
  const ours = jobs.filter((j) => mine(j.batch?.kept?.combo))
  const making = ours.filter((j) => j.status !== 'failed' && j.status !== 'done' && j.status !== 'held')
  const failed = ours.filter((j) => j.status === 'failed' || j.status === 'held')
  const working = making.find((j) => j.status === 'working')

  // Read the kept ones again whenever one is made (a job of ours finished).
  const doneCount = ours.length
  useEffect(() => {
    let alive = true
    void heldVideos().then((rows: PendingJob[]) => {
      if (!alive) return
      setMade(
        rows
          .filter((r) => mine(r.batch?.kept?.combo) && r.held)
          .map((r) => ({ id: r.id, name: r.fileName, combo: r.batch!.kept!.combo, seconds: r.held!.duration })),
      )
    })
    return () => {
      alive = false
    }
  }, [format.id, heldVersion, readAgain, doneCount]) // eslint-disable-line react-hooks/exhaustive-deps

  const taken = new Set([...made.map((m) => m.combo), ...ours.flatMap((j) => (j.batch?.kept ? [j.batch.kept.combo] : []))])
  const toMake = pairsToMake(format, taken)

  const make = () => {
    if (toMake.length === 0) return
    setSaid(null)
    onMake(toMake, taken.size)
  }

  const fileOf = async (m: Made, n: number): Promise<File | null> => {
    const blob = await loadHeldVideo(m.id)
    return blob ? new File([blob], `${String(n + 1).padStart(2, '0')} ${m.name.replace(/\.[^./]+$/, '')}.mp4`, { type: 'video/mp4' }) : null
  }

  const saveAll = async (list: Made[]) => {
    setBusy('Getting them ready…')
    setSaid(null)
    try {
      const files = (await Promise.all(list.map((m) => fileOf(m, made.indexOf(m))))).filter((f): f is File => f !== null)
      if (files.length === 0) return setSaid('Those videos are no longer on this phone.')
      if (canShareFiles(files)) {
        if (!(await share(files))) setSaid("They couldn't be shared all at once - try fewer, or one at a time.")
        return
      }
      for (const file of files) {
        const url = URL.createObjectURL(file)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
    } finally {
      setBusy(null)
    }
  }

  const remove = async (list: Made[]) => {
    for (const m of list) await forgetJob(m.id).catch(() => {})
    setWatching(null)
    setReadAgain((n) => n + 1)
  }

  const pairs = format.pairs?.length ?? 0
  const pairLabel = (combo: string) => {
    const [l, r] = combo.slice(`twin:${format.id}:`.length).split('+')
    const a = takeLabel(l)
    const b = takeLabel(r)
    return a && b ? `${a} + ${b}` : ''
  }
  return (
    <div className="twin-made">
      <button type="button" className="btn primary batch-make" disabled={toMake.length === 0 || listening > 0} onClick={make}>
        {listening > 0 && toMake.length > 0
          ? `Listening to your takes… ${listening} left`
          : toMake.length === 0
          ? pairs > 0 && taken.size >= pairs
            ? 'Every video is made'
            : 'Make them now'
          : made.length + making.length > 0
            ? `Make the ${toMake.length} not made yet`
            : `Make ${toMake.length === 1 ? 'it' : `all ${toMake.length}`} now`}
      </button>
      {lefts > 0 && rights > 0 ? (
        <p className="hint">
          Every left take with every right take: {lefts} left × {rights} right = {lefts * rights} video{lefts * rights === 1 ? '' : 's'}, each a different pair (L1 + R2 is left take 1 talking to right take 2). The captions of every take are checked first.
        </p>
      ) : null}
      <p className="hint">Made right away, first in line, and kept on your phone - here and in the Trybe tab, under this campaign - to watch and save. Never posted. Keep the app open while they&rsquo;re made.</p>
      {pairs > 0 && toMake.length === 0 && taken.size >= pairs ? (
        <p className="hint warn-text twin-more">
          All {pairs} are made. To make more, film this script again in the same spot: one more left take makes {rights} new video{rights === 1 ? '' : 's'}, one more right take {lefts}. Or film a new script and give it its own Two of you format.
        </p>
      ) : null}

      {making.length > 0 ? (
        <div className="batch-progress">
          <div className="label">
            Making {making.length} video{making.length === 1 ? '' : 's'}
            {working ? ` · ${PHASE_LABEL[working.phase]}` : ''}
          </div>
          <div className="bar">
            <div style={{ width: `${Math.round((working?.progress ?? 0) * 100)}%` }} />
          </div>
        </div>
      ) : null}

      {failed.length > 0 ? (
        <ul className="bank-list">
          {failed.map((job) => (
            <li key={job.id} className="bank-item failed">
              <span className="bank-text">
                <span className="bank-name">{job.name}</span>
                <span className="hint">{job.error ?? 'Failed'}</span>
              </span>
              <button type="button" className="btn small" onClick={() => onRetry(job.id)}>
                Try again
              </button>
              <button type="button" className="linkbtn" onClick={() => onRemove(job.id)}>
                Skip
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {made.length > 0 ? (
        <>
          <div className="bank-head var-head">
            <span className="group-title">
              Made <span className="bank-count">{made.length}</span>
            </span>
            <button
              type="button"
              className="linkbtn warn-text"
              onClick={() => {
                if (window.confirm(`Delete all ${made.length} videos from this phone? Save the ones you want first. Their pairs can be made again.`)) void remove(made)
              }}
            >
              Delete all
            </button>
          </div>
          <ul className="var-grid">
            {made.map((m, i) => (
              <li key={m.id}>
                <button type="button" className="var-cell" onClick={() => setWatching(i)} aria-label={`Watch video ${i + 1}: ${m.name}`}>
                  <Still id={m.id} />
                  <span className="var-num">{pairLabel(m.combo) || i + 1}</span>
                  <span className="var-len">{formatTime(m.seconds)}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn primary wide" disabled={busy !== null} onClick={() => void saveAll(made)}>
            {busy ?? `Save all ${made.length} to my phone`}
          </button>
        </>
      ) : null}
      {said ? <p className="hint warn-text">{said}</p> : null}

      {watching !== null && made[watching] ? (
        <Viewer
          video={made[watching]}
          what="Video"
          at={watching}
          of={made.length}
          onPrev={watching > 0 ? () => setWatching(watching - 1) : undefined}
          onNext={watching < made.length - 1 ? () => setWatching(watching + 1) : undefined}
          onSave={() => void saveAll([made[watching]])}
          onCaptions={() => {
            const combo = made[watching].combo
            setWatching(null)
            onCaptions(combo)
          }}
          onDelete={() => {
            if (window.confirm('Delete this video from this phone? Its pair can be made again.')) void remove([made[watching]])
          }}
          onClose={() => setWatching(null)}
        />
      ) : null}
    </div>
  )
}
