// The little pictures along the edit screen's clip bar, as in TikTok (his
// ask, 2026-11-10): small frames of the recording every `step` seconds, read
// once when the editor opens and kept as small JPEGs. They come in a few at a
// time, so the bar fills while he already works; one the phone can't read
// leaves its tile dark.

import { useEffect, useMemo, useRef, useState } from 'react'
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny'

/** A frame's size: tall and narrow, like the tiles they fill. */
export const THUMB = { width: 40, height: 56 } as const
/** No more than this many frames for one recording. */
const MOST = 240

export interface Filmstrip {
  /** Seconds between frames. */
  step: number
  /** Each frame as an image URL, by its number (frame n is at n * step);
   *  null while it hasn't come. */
  frames: (string | null)[]
}

/** How far apart the frames are for a recording `duration` long: a frame
 *  every quarter second at most, MOST in all. */
export function stepFor(duration: number): number {
  return Math.max(0.25, Math.ceil((duration / MOST) * 100) / 100)
}

/** The frame nearest raw moment `t` - or, while it hasn't come, the
 *  nearest one that has (a few tiles alike, never a grey hole). */
export function frameAt(strip: Filmstrip, t: number): string | null {
  const { frames } = strip
  const n = Math.min(frames.length - 1, Math.max(0, Math.round(t / strip.step)))
  if (frames[n]) return frames[n]
  for (let d = 1; d < 16; d++) {
    if (frames[n - d]) return frames[n - d]
    if (frames[n + d]) return frames[n + d]
  }
  return null
}

/** The order the frames are read in: every 8th across the whole recording
 *  first, then every 4th, 2nd and the rest - so wherever he scrolls, the bar
 *  already has pictures there (his report, 2026-11-30: scrolled fast, it
 *  stayed grey). Each pass in time order, as the decoder reads best. */
export function readOrder(count: number): number[][] {
  const seen = new Set<number>()
  return [8, 4, 2, 1].map((stride) => {
    const pass: number[] = []
    for (let n = 0; n < count; n += stride) {
      if (seen.has(n)) continue
      seen.add(n)
      pass.push(n)
    }
    return pass
  })
}

/** The frames of `file`, read in the background - waiting while `paused`
 *  (the edit screen's Play: reading them competed with it for the phone). */
export function useFilmstrip(file: Blob | null, duration: number, paused = false): Filmstrip {
  const step = stepFor(duration)
  const count = Math.max(1, Math.floor(duration / step) + 1)
  const [frames, setFrames] = useState<(string | null)[]>(() => Array.from({ length: count }, () => null))
  const pausedRef = useRef(paused)
  /** Lets the reading go on, while it waits. */
  const resume = useRef<(() => void) | null>(null)
  useEffect(() => {
    pausedRef.current = paused
    if (paused) return
    resume.current?.()
    resume.current = null
  }, [paused])
  useEffect(() => {
    setFrames(Array.from({ length: count }, () => null))
    if (!file || typeof document === 'undefined') return
    let alive = true
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
    void (async () => {
      const track = await input.getPrimaryVideoTrack()
      if (!track || !(await track.canDecode())) return
      // Twice the size on screen, for a sharp tile on a phone's screen.
      const sink = new CanvasSink(track, { width: THUMB.width * 2, height: THUMB.height * 2, fit: 'cover', poolSize: 0 })
      const first = Math.max(0, await track.getFirstTimestamp())
      const times = Array.from({ length: count }, (_, n) => Math.max(first, n * step))
      const out = document.createElement('canvas')
      out.width = THUMB.width * 2
      out.height = THUMB.height * 2
      const ctx = out.getContext('2d')
      if (!ctx) return
      let got: (string | null)[] = Array.from({ length: count }, () => null)
      let done = 0
      for (const pass of readOrder(count)) {
        let i = 0
        for await (const wrapped of sink.canvasesAtTimestamps(pass.map((n) => times[n]))) {
          if (!alive) return
          const n = pass[i++]
          if (wrapped) {
            ctx.drawImage(wrapped.canvas as CanvasImageSource, 0, 0)
            got[n] = out.toDataURL('image/jpeg', 0.6)
          }
          done++
          // A few at a time: each update draws the bar again.
          if (done % 12 === 0 || i === pass.length) {
            setFrames(got)
            got = [...got]
          }
          // Not while Play runs: the next frames once it stops.
          while (pausedRef.current && alive) await new Promise<void>((go) => (resume.current = go))
          if (!alive) return
        }
      }
    })()
      .catch(() => {
        // Left dark: the bar works the same without its pictures.
      })
      .finally(() => input.dispose())
    return () => {
      alive = false
      // A reading waiting for Play to stop ends.
      resume.current?.()
      resume.current = null
    }
  }, [file, count, step])
  // The same strip until a frame comes: the clips aren't drawn again for nothing.
  return useMemo(() => ({ step, frames }), [step, frames])
}
