// Marking a song's beat drop for a batch (his ask, 2026-11-23). Rebuilt
// after "it is unusable" (2026-12-04): the drop is found by itself from the
// song's loudness (beatDrop.findDrop) and shown on the song's wave - most
// of the time Save is all there is to do. To move it: tap or drag on the
// wave (it lands on the hit nearest the finger, beatDrop.snapToHit), tap
// "The drop is here" while the song plays (it keeps playing), or nudge it.
// Hear it plays the seconds around it. The clock and the playhead move
// smoothly (every frame, not the audio element's few updates a second).

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

import type { BankFile } from './batch'
import { STEP, findDrop, loudness, snapToHit } from './beatDrop'
import { FullPage } from './FullPage'
import { CloseIcon } from './icons'
import { loadBankFile } from './store'

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`

/** The wave's bars: the loudness in `count` slices, 0-1. */
function barsOf(level: Float32Array, count: number): number[] {
  const per = Math.max(1, Math.floor(level.length / count))
  const out: number[] = []
  let top = 1e-6
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (let k = i * per; k < Math.min(level.length, (i + 1) * per); k++) sum += level[k]
    const v = sum / per
    out.push(v)
    top = Math.max(top, v)
  }
  return out.map((v) => Math.sqrt(v / top))
}

export function BeatDropPicker({ file, drop, onSave, onClose }: { file: BankFile; drop: number | null; onSave: (drop: number | null) => void; onClose: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const wave = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [level, setLevel] = useState<Float32Array | null>(null)
  const [at, setAt] = useState<number | null>(drop)
  /** Found by itself, not yet moved by him. */
  const [found, setFound] = useState(false)
  const [now, setNow] = useState(0)
  const [length, setLength] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [reading, setReading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  /** Hear it: where it stops by itself. */
  const stopAt = useRef<number | null>(null)
  const dragging = useRef(false)

  useEffect(() => {
    let alive = true
    let made: string | null = null
    void loadBankFile(file).then(async (blob) => {
      if (!alive) return
      if (!blob) {
        setReading(false)
        return setProblem('This song is no longer on this phone.')
      }
      made = URL.createObjectURL(blob)
      setUrl(made)
      try {
        const context = new OfflineAudioContext(1, 1, 22050)
        const decoded = await context.decodeAudioData(await blob.arrayBuffer())
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c))
        const lvl = loudness(channels, decoded.sampleRate)
        if (!alive) return
        setLevel(lvl)
        setLength((l) => l || decoded.duration)
        // None marked yet: the one it hears.
        if (drop === null) {
          const guess = findDrop(lvl)
          if (guess !== null) {
            setAt(guess)
            setFound(true)
          }
        }
      } catch {
        // Not decodable here: no wave, the tap is used as it is.
      } finally {
        if (alive) setReading(false)
      }
    })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [file, drop])

  // The clock and the playhead, every frame while it plays.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      const el = audio.current
      if (el) {
        setNow(el.currentTime)
        if (stopAt.current !== null && el.currentTime >= stopAt.current) {
          el.pause()
          setPlaying(false)
          stopAt.current = null
          return
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const play = (from?: number) => {
    const el = audio.current
    if (!el) return
    if (from !== undefined) {
      el.currentTime = Math.max(0, from)
      setNow(el.currentTime)
    }
    void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }
  const pause = () => {
    audio.current?.pause()
    setPlaying(false)
    stopAt.current = null
  }
  const hear = (t = at) => {
    if (t === null) return
    stopAt.current = t + 2.5
    play(t - 3)
  }
  const snap = (t: number) => (level ? snapToHit(level, t, 0.3, 0.3) : t)

  /** "The drop is here", while it plays: the song keeps playing. */
  const mark = () => {
    const el = audio.current
    if (!el) return
    setAt(snap(el.currentTime))
    setFound(false)
  }
  const nudge = (by: number) => {
    setFound(false)
    setAt((a) => (a === null ? a : Math.max(0, Math.round((a + by) * 1000) / 1000)))
  }

  // The wave: a tap or a drag puts the drop where the finger is.
  const timeAt = (clientX: number) => {
    const box = wave.current?.getBoundingClientRect()
    if (!box || !length) return null
    return Math.min(length, Math.max(0, ((clientX - box.left) / box.width) * length))
  }
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = timeAt(e.clientX)
    if (t === null) return
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    pause()
    setFound(false)
    setAt(t)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    const t = timeAt(e.clientX)
    if (t !== null) setAt(t)
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    dragging.current = false
    const t = timeAt(e.clientX)
    if (t === null) return
    const hit = snap(t)
    setAt(hit)
    hear(hit)
  }

  const bars = level ? barsOf(level, 120) : null
  const share = (t: number | null) => (t === null || !length ? 0 : (t / length) * 100)

  return (
    <FullPage>
      <div className="beat-drop">
        <div className="clip-editor-head">
          <span className="clip-editor-title">
            <span className="row-name">Beat drop</span>
            <span className="hint">{file.name}</span>
          </span>
          <button type="button" className="clip-editor-close" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {problem ? <p className="hint warn-text">{problem}</p> : null}
        {url ? (
          <audio
            ref={audio}
            src={url}
            preload="auto"
            onLoadedMetadata={(e) => setLength(e.currentTarget.duration || 0)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
        ) : null}

        <div className="beat-drop-time">{at !== null ? clock(at) : reading ? 'Listening…' : '—'}</div>
        <p className="hint beat-drop-say">
          {reading
            ? 'Finding the beat drop…'
            : at === null
              ? "Couldn't hear a clear drop. Tap where it is on the song below, or play it and tap the button on the drop."
              : found
                ? 'Found by itself. Hear it - if it is right, Save.'
                : 'Your beat drop. Hear it, or move it on the song.'}
        </p>

        <div
          ref={wave}
          className="beat-wave"
          role="slider"
          aria-label="The song - tap where the beat drops"
          aria-valuemin={0}
          aria-valuemax={Math.round(length * 100) / 100}
          aria-valuenow={at ?? 0}
          tabIndex={0}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => (dragging.current = false)}
        >
          {bars
            ? bars.map((h, i) => <span key={i} className="beat-bar" style={{ height: `${Math.max(4, h * 100)}%` }} />)
            : <span className="hint">{reading ? '' : 'Tap where the beat drops'}</span>}
          {at !== null ? <span className="beat-drop-line" style={{ left: `${share(at)}%` }} /> : null}
          {playing || now > 0 ? <span className="beat-play-line" style={{ left: `${share(now)}%` }} /> : null}
        </div>
        <div className="beat-wave-times">
          <span>{clock(now)}</span>
          <span>{clock(length)}</span>
        </div>

        <div className="actions-row beat-drop-row">
          <button type="button" className="btn" disabled={!url} onClick={() => (playing ? pause() : play())}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="btn" disabled={at === null || !url} onClick={() => hear()}>
            Hear it
          </button>
        </div>
        {playing ? (
          <button type="button" className="btn primary beat-drop-tap" onClick={mark}>
            The drop is here
          </button>
        ) : null}

        {at !== null ? (
          <div className="actions-row beat-drop-row">
            {[-0.1, -0.02, 0.02, 0.1].map((by) => (
              <button key={by} type="button" className="btn small" onClick={() => nudge(by)}>
                {by > 0 ? '+' : '−'}
                {Math.abs(by).toFixed(2)} s
              </button>
            ))}
          </div>
        ) : null}

        <div className="editor-foot sticky">
          {drop !== null ? (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                onSave(null)
                onClose()
              }}
            >
              Remove
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn primary"
            disabled={at === null}
            onClick={() => {
              onSave(at === null ? null : Math.round(at / STEP) * STEP)
              onClose()
            }}
          >
            Save
          </button>
        </div>
      </div>
    </FullPage>
  )
}
