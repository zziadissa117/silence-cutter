// Fix sync: how far his voice runs ahead of (or behind) his lips in a
// recording, measured only when he asks (Posts -> Fix sync), never on every
// video (his call, 2026-12-04: it would slow every video down).
//
// Why: TikTok saves a video filmed with an effect (the background behind
// him) with the picture late - his "The UFC fighter I HATE" take had his
// voice 0.25-0.35 s before his mouth moved, in TikTok's own file; the Cutter
// copied it faithfully (measured 2026-12-04, within a frame at 19 points).
//
// How: MediaPipe's face landmarker (the same engine as the cut-out, its model
// kept with the app in public/models) reads how open his mouth is on every
// frame of a few stretches of the recording; his voice's loudness is read
// for the same stretches; the picture is slid against the sound until the
// two move together best. `lag` > 0: the picture is late - what he says at t
// shows on his lips at t + lag. The video is then made again with the
// picture taken `lag` later (render.ts `pictureLag`) - the cut, captions and
// sound stay exactly as they are, all of them timed on his voice.

import { ALL_FORMATS, AudioSampleSink, BlobSource, CanvasSink, Input } from 'mediabunny'

import { readableSound } from './clipParts'
import { MEDIAPIPE_VERSION } from './cutout'

const ENGINE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`
const MODEL = '/models/face_landmarker.task'

/** Furthest the picture is looked for either way. */
export const MAX_LAG = 0.8
/** Closer than this is in sync: nobody sees it. */
export const IN_SYNC = 0.07
/** The grid both are compared on. */
const HOP = 0.01
/** Each stretch read, and how many. */
const STRETCH = 8
const STRETCHES = 3

export interface Series {
  /** Seconds on the recording's clock, rising. */
  t: number[]
  v: number[]
}

export interface LipSync {
  /** Seconds the picture is behind his voice (negative: ahead). */
  lag: number
  /** How well mouth and voice move together at `lag` (-1..1). */
  score: number
  /** The same at no shift - how much better the shift fits. */
  atZero: number
  /** Share of frames where his face was found. */
  seen: number
  /** Clear enough to act on. */
  sure: boolean
}

/** How open the mouth is, by the face's own size: inner lips (13, 14) over
 *  forehead to chin (10, 152). Null without those points. */
export function mouthOpenness(points: readonly { x: number; y: number }[]): number | null {
  const [top, bottom, brow, chin] = [points[13], points[14], points[10], points[152]]
  if (!top || !bottom || !brow || !chin) return null
  const face = Math.hypot(brow.x - chin.x, brow.y - chin.y)
  return face > 0 ? Math.hypot(top.x - bottom.x, top.y - bottom.y) / face : null
}

/** A value of `s` at `t`, straight between its points; null off its ends or
 *  across a gap (a frame without his face). */
export function valueAt(s: Series, t: number, maxGap = 0.12): number | null {
  const { t: ts, v } = s
  if (ts.length === 0 || t < ts[0] || t > ts[ts.length - 1]) return null
  let lo = 0
  let hi = ts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (ts[mid] <= t) lo = mid
    else hi = mid
  }
  if (ts[hi] - ts[lo] > maxGap) return null
  if (ts[hi] === ts[lo]) return v[lo]
  const k = (t - ts[lo]) / (ts[hi] - ts[lo])
  return v[lo] + (v[hi] - v[lo]) * k
}

/** Pearson's r of pairs, or null with too few. */
function correlation(xs: number[], ys: number[]): number | null {
  const n = xs.length
  if (n < 50) return null
  let mx = 0
  let my = 0
  for (let i = 0; i < n; i++) {
    mx += xs[i]
    my += ys[i]
  }
  mx /= n
  my /= n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx
    const dy = ys[i] - my
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null
}

/** The shift that lines the mouth up with the voice best, over every
 *  stretch together. `voice` and `mouth` are paired stretch by stretch. */
export function bestLag(stretches: readonly { mouth: Series; voice: Series }[], maxLag = MAX_LAG): { lag: number; score: number; atZero: number } | null {
  let best: { lag: number; score: number } | null = null
  let atZero = 0
  const steps = Math.round(maxLag / HOP)
  for (let k = -steps; k <= steps; k++) {
    const lag = k * HOP
    const xs: number[] = []
    const ys: number[] = []
    for (const { mouth, voice } of stretches) {
      if (voice.t.length === 0) continue
      const from = voice.t[0] + maxLag
      const to = voice.t[voice.t.length - 1] - maxLag
      for (let t = from; t <= to; t += HOP) {
        const m = valueAt(mouth, t + lag)
        const a = valueAt(voice, t, 0.05)
        if (m === null || a === null) continue
        xs.push(m)
        ys.push(a)
      }
    }
    const r = correlation(xs, ys)
    if (r === null) continue
    if (k === 0) atZero = r
    if (!best || r > best.score) best = { lag, score: r }
  }
  return best ? { ...best, atZero } : null
}

/** Whether a measure is clear enough to make the video again on. */
export function isSure(m: { score: number; atZero: number }, seen: number): boolean {
  return seen >= 0.6 && m.score >= 0.25 && m.score - m.atZero >= 0.03
}

/** The stretches read: a few spread through the recording, or all of it
 *  when it is short. */
export function stretchesOf(duration: number): [number, number][] {
  if (duration <= STRETCH * STRETCHES + 2) return [[0, duration]]
  return Array.from({ length: STRETCHES }, (_, i) => {
    const middle = (duration * (i + 1)) / (STRETCHES + 1)
    return [middle - STRETCH / 2, middle + STRETCH / 2] as [number, number]
  })
}

/** His voice's loudness on the HOP grid: RMS of each slot, smoothed a touch. */
export function loudness(mono: Float32Array, rate: number, start: number): Series {
  const size = Math.max(1, Math.round(rate * HOP))
  const raw: number[] = []
  for (let i = 0; i + size <= mono.length; i += size) {
    let sum = 0
    for (let j = i; j < i + size; j++) sum += mono[j] * mono[j]
    raw.push(Math.sqrt(sum / size))
  }
  const v = raw.map((_, i) => {
    let sum = 0
    let n = 0
    for (let j = Math.max(0, i - 2); j <= Math.min(raw.length - 1, i + 2); j++) {
      sum += raw[j]
      n++
    }
    return sum / n
  })
  return { t: v.map((_, i) => start + (i + 0.5) * HOP), v }
}

export interface Landmarker {
  detectForVideo(frame: TexImageSource, timestamp: number): { faceLandmarks: { x: number; y: number }[][] }
  close(): void
}

export async function openLandmarker(): Promise<Landmarker> {
  const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
  const engine = await FilesetResolver.forVisionTasks(ENGINE)
  const errors: string[] = []
  // The graphics chip first; Safari has refused it to the cut-out before
  // (cutout.ts SEGMENTER_WAYS), so the processor after.
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : undefined
      return (await FaceLandmarker.createFromOptions(engine, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        ...(canvas && delegate === 'GPU' ? { canvas } : {}),
      })) as unknown as Landmarker
    } catch (error) {
      errors.push(`${delegate}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`the face reader couldn't start (${errors.join('; ')})`)
}

/** Measures how far his voice and lips are apart in `file`. */
export async function measureLipSync(file: Blob, onProgress?: (fraction: number) => void): Promise<LipSync> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  let landmarker: Landmarker | null = null
  try {
    const [video, sound] = await Promise.all([input.getPrimaryVideoTrack(), readableSound(input)])
    if (!video || !(await video.canDecode())) throw new Error("this phone can't read the recording's picture")
    if (!sound.track) throw new Error("this phone can't read the recording's sound")
    const duration = await input.computeDuration()
    const stretches = stretchesOf(duration)
    const total = stretches.reduce((n, [a, b]) => n + (b - a), 0)
    landmarker = await openLandmarker()
    const width = 360
    const frames = new CanvasSink(video, { width, poolSize: 1 })
    const voiceSink = new AudioSampleSink(sound.track)
    const read: { mouth: Series; voice: Series }[] = []
    let done = 0
    let shown = 0
    let found = 0
    let lastMs = -1
    for (const [from, to] of stretches) {
      const mouth: Series = { t: [], v: [] }
      for await (const { canvas, timestamp } of frames.canvases(from, to)) {
        shown++
        // The landmarker needs its clock to keep rising, stretch to stretch.
        const ms = Math.max(lastMs + 1, Math.round(timestamp * 1000))
        lastMs = ms
        const faces = landmarker.detectForVideo(canvas as TexImageSource, ms).faceLandmarks
        const open = faces[0] ? mouthOpenness(faces[0]) : null
        if (open !== null) {
          found++
          mouth.t.push(timestamp)
          mouth.v.push(open)
        }
        onProgress?.(Math.min(0.99, (done + (timestamp - from)) / total))
      }
      const rate = await sound.track.getSampleRate()
      const chunks: Float32Array[] = []
      let start: number | null = null
      for await (const sample of voiceSink.samples(from, to)) {
        start ??= sample.timestamp
        const mono = new Float32Array(sample.numberOfFrames)
        const plane = new Float32Array(sample.numberOfFrames)
        for (let c = 0; c < sample.numberOfChannels; c++) {
          sample.copyTo(plane, { planeIndex: c, format: 'f32-planar' })
          for (let i = 0; i < plane.length; i++) mono[i] += plane[i] / sample.numberOfChannels
        }
        chunks.push(mono)
        sample.close()
      }
      const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
      let at = 0
      for (const c of chunks) {
        all.set(c, at)
        at += c.length
      }
      read.push({ mouth, voice: loudness(all, rate, start ?? from) })
      done += to - from
    }
    const seen = shown > 0 ? found / shown : 0
    const best = bestLag(read)
    if (!best) return { lag: 0, score: 0, atZero: 0, seen, sure: false }
    return { ...best, seen, sure: isSure(best, seen) }
  } finally {
    landmarker?.close()
    input.dispose()
  }
}
