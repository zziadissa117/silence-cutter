// The parts of a 3-2-1 format's card (countdown.ts) beyond its clips: the
// steps' words and the call to action, and - once per screen recording -
// where each step starts in it, found from its sound effects and shown to
// check (moved a tenth of a second at a time if one is off).

import { useEffect, useRef, useState } from 'react'

import type { BankFile, BatchFormat } from './batch'
import { openClip } from './clipParts'
import { findMarks, marksFor, marksNeeded, numbered, type CountdownLook } from './countdown'
import { levelsOf, soundOf } from './splitRender'
import { SAFE_SAMPLE_RATE } from '../media/silenceCut'

export const lookOf = (f: Pick<BatchFormat, 'countSteps' | 'cta'>): CountdownLook => ({ steps: f.countSteps ?? [], cta: f.cta ?? '' })

/** The steps, one a line, and the call to action - saved when he leaves the box. */
export function CountdownWords({ format, onSave }: { format: BatchFormat; onSave: (change: Partial<BatchFormat>) => void }) {
  const [steps, setSteps] = useState((format.countSteps ?? []).join('\n'))
  const [cta, setCta] = useState(format.cta ?? '')
  return (
    <div className="countdown-words">
      <label className="field">
        <span className="label">The steps, one a line</span>
        <textarea
          rows={Math.max(4, steps.split('\n').length + 1)}
          value={steps}
          aria-label="The steps, one a line"
          onChange={(e) => setSteps(e.target.value)}
          onBlur={() => onSave({ countSteps: steps.split('\n').map((s) => s.trim()).filter(Boolean) })}
        />
        <span className="hint">Numbered for you (1., 2., ...), each written between you and your screen from its sound effect on.</span>
      </label>
      <label className="field">
        <span className="label">Call to action at the end</span>
        <input type="text" value={cta} maxLength={120} aria-label="Call to action" onChange={(e) => setCta(e.target.value)} onBlur={() => onSave({ cta: cta.trim() })} />
        <span className="hint">Over the end of your recording - the stopwatch stops there. Empty: none.</span>
      </label>
    </div>
  )
}

/** Where each step starts in one screen recording: found from its sound the
 *  first time (and again when the steps change), to check once. */
export function CountdownMarks({
  look,
  recording,
  loadFile,
  onSave,
}: {
  look: CountdownLook
  recording: BankFile
  loadFile: (file: BankFile) => Promise<Blob | null>
  onSave: (marks: number[], checked: boolean) => void
}) {
  const kept = marksFor(recording, look)
  const [finding, setFinding] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const needed = marksNeeded(look)
  const lines = [...numbered(look.steps), ...(look.cta.trim() ? [look.cta.trim()] : [])]

  // The recording, to watch each step from its mark.
  useEffect(() => {
    let made: string | null = null
    let alive = true
    void loadFile(recording).then((blob) => {
      if (!alive || !blob) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [recording.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Found from its sound when it has none that fit the steps.
  useEffect(() => {
    if (kept || needed === 0 || finding) return
    let alive = true
    setFinding(true)
    void (async () => {
      try {
        const blob = await loadFile(recording)
        if (!blob) return
        const clip = await openClip(blob, 'screen recording')
        try {
          const length = Math.max(0.1, clip.duration - clip.first)
          const sound = await soundOf(clip, Math.ceil(length * SAFE_SAMPLE_RATE))
          if (alive) onSave(findMarks(levelsOf(sound, SAFE_SAMPLE_RATE), needed, length), false)
        } finally {
          clip.input.dispose()
        }
      } catch {
        // Found again when the video is made.
      } finally {
        if (alive) setFinding(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [recording.id, needed, Boolean(kept)]) // eslint-disable-line react-hooks/exhaustive-deps

  const watch = (from: number) => {
    const v = video.current
    if (!v) return
    v.currentTime = from
    void v.play().catch(() => {})
  }
  const move = (i: number, by: number) => {
    if (!kept) return
    const next = kept.slice()
    const low = (next[i - 1] ?? 0) + 0.2
    const high = (next[i + 1] ?? Infinity) - 0.2
    next[i] = Math.round(Math.min(high, Math.max(low, next[i] + by)) * 10) / 10
    onSave(next, false)
    watch(Math.max(0, next[i] - 0.3))
  }

  return (
    <div className="countdown-marks">
      <span className="row-name">{recording.name}</span>
      {url ? <video ref={video} src={url} playsInline muted={false} controls preload="metadata" className="countdown-marks-video" /> : null}
      {needed === 0 ? (
        <p className="hint">One step: it plays the whole recording.</p>
      ) : !kept ? (
        <p className="hint">{finding ? 'Finding each step from its sound effect…' : 'The steps are found when the video is made.'}</p>
      ) : (
        <>
          <p className="hint">{recording.marksChecked ? 'Checked ✓ - each step changes on these moments.' : 'Each step starts on its sound effect. Tap one to watch it, ‹ › to move it.'}</p>
          <ol className="countdown-mark-list">
            <li>
              <button type="button" className="linkbtn" onClick={() => watch(0)}>
                {lines[0]} · 0.0 s
              </button>
            </li>
            {kept.map((m, i) => (
              <li key={i}>
                <button type="button" className="linkbtn" onClick={() => watch(Math.max(0, m - 0.3))}>
                  {lines[i + 1] ?? ''} · {m.toFixed(1)} s
                </button>
                <span className="countdown-mark-move">
                  <button type="button" className="btn small" aria-label="Earlier" onClick={() => move(i, -0.1)}>
                    ‹
                  </button>
                  <button type="button" className="btn small" aria-label="Later" onClick={() => move(i, 0.1)}>
                    ›
                  </button>
                </span>
              </li>
            ))}
          </ol>
          {recording.marksChecked ? null : (
            <button type="button" className="btn small" onClick={() => onSave(kept, true)}>
              They&rsquo;re right
            </button>
          )}
        </>
      )}
    </div>
  )
}
