// Fix sync: how far his voice runs ahead of (or behind) his lips in a
// recording - measured when he asks (Posts -> Fix sync, fixSync.ts) and, for
// a recording saved from an app, by itself before it is made (autoSync.ts).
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
//
// Only when it is sure (judge, 2026-12-17): Emile's recordings, saved from
// an app, were read -800..+630 ms off from one video to the next on weak
// fits - one phone filming one way, so not a real delay - and each was
// moved by that guess and came out off. Now the read is also cut in pieces
// of about 6 s, each finding its own shift: a real delay is the same all
// through, so the picture is moved only when every piece (all but one of
// four or more) agrees with the whole within 60 ms, the fit is clearly good
// and clearly better than in sync (the best within the lips' natural lead),
// and the shift is not at the end of the search; and a shift inside the
// lips' natural lead - echo and all, -180..+70 ms - is in sync. Calibrated
// on synthetic talk (lipSync.test.ts: no move on noise or in an echoing
// room; steady delays of 250-500 ms either way caught, and a picture 150 ms
// late) and on every 'lip sync' report the phones sent.

import { ALL_FORMATS, AudioSampleSink, BlobSource, CanvasSink, Input } from 'mediabunny'

import { readableSound } from './clipParts'
import { MEDIAPIPE_VERSION } from './cutout'

const ENGINE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`
const MODEL = '/models/face_landmarker.task'

/** Furthest the picture is looked for either way. */
export const MAX_LAG = 0.8
/** In sync: lips open a little before the sound comes, so a recording
 *  filmed in sync reads a little early - the clearly read ones in the
 *  phones' reports (fit 0.5 and up, 2026-12-03..17) mostly -70..+40 ms -
 *  and a room's echo, trailing the voice, makes it read earlier still:
 *  made-up talk filmed in sync with the lips 120 ms ahead, in an echoing
 *  room, reads down to -190 ms (lipSync.test.ts). Measured anywhere in
 *  here, never moved: nobody sees it. In ms, inclusive. */
const IN_SYNC = { from: -180, to: 70 }
/** Where a recording filmed in sync reads best: the lips' natural lead,
 *  echo and all. A shift has to fit clearly better than the best of these,
 *  not only better than no shift - an echoing room lifts a side peak a
 *  syllable early (-0.3 s, every stretch alike) above "as filmed", but not
 *  above "in sync" (adversarial test, 2026-12-17). In ms, inclusive. */
const NATURAL_LEAD = { from: -180, to: 0 }
/** Sure enough to move the picture: his face seen this often, the fit at
 *  the shift at least MIN_FIT and MIN_GAIN better than in sync (the best of
 *  NATURAL_LEAD), the shift no nearer the end of the search than EDGE, each
 *  piece's own shift within AGREE of the whole's. */
const MIN_SEEN = 0.6
const MIN_FIT = 0.4
const MIN_GAIN = 0.08
const EDGE = 0.15
const AGREE = 0.06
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

/** What a read says: `off` - sure the picture is off by `lag`, moved;
 *  `in-sync` - clearly read and inside the lips' natural lead; `unsure` -
 *  not clear enough to act on, left as filmed. */
export type SyncVerdict = 'off' | 'in-sync' | 'unsure'

export interface LipSync {
  /** Seconds the picture is behind his voice (negative: ahead). */
  lag: number
  /** How well mouth and voice move together at `lag` (-1..1). */
  score: number
  /** The same at no shift - how much better the shift fits. */
  atZero: number
  /** Share of frames where his face was found. */
  seen: number
  /** Each piece of the read on its own (bestLag). */
  pieces: LagFit[]
  verdict: SyncVerdict
  /** Why the picture isn't moved, in plain words (empty when it is). */
  held: string[]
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

/** Running sums for Pearson's r: pairs added one by one, pieces added
 *  together (the same r as one long list of pairs). */
class Sums {
  n = 0
  x = 0
  y = 0
  xx = 0
  yy = 0
  xy = 0
  add(x: number, y: number): void {
    this.n++
    this.x += x
    this.y += y
    this.xx += x * x
    this.yy += y * y
    this.xy += x * y
  }
  plus(o: Sums): void {
    this.n += o.n
    this.x += o.x
    this.y += o.y
    this.xx += o.xx
    this.yy += o.yy
    this.xy += o.xy
  }
  /** Pearson's r, or null with too few pairs. */
  r(): number | null {
    if (this.n < 50) return null
    const sxx = this.xx - (this.x * this.x) / this.n
    const syy = this.yy - (this.y * this.y) / this.n
    const sxy = this.xy - (this.x * this.y) / this.n
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null
  }
}

/** Where mouth and voice line up best, and how well. */
export interface LagFit {
  /** Seconds the picture is behind his voice (negative: ahead). */
  lag: number
  /** How well they move together at `lag` (-1..1). */
  score: number
  /** The same at no shift. */
  atZero: number
  /** The best within the lips' natural lead (NATURAL_LEAD): how well it
   *  fits in sync, as filmed. Absent: as atZero. */
  inLead?: number
}

/** The best shift over every stretch together, and each piece's own: a
 *  stretch is also read in pieces of about PIECE seconds (a recording read
 *  whole, in three at least), so a shift that is really there - the same all
 *  through - can be told from a peak that one stretch's chance made. */
export interface Lags extends LagFit {
  pieces: LagFit[]
}

/** Each piece read on its own: long enough to find a shift in. */
const PIECE = 6.4
const SHORTEST_PIECE = 3

/** The shift that lines the mouth up with the voice best, over every
 *  stretch together - and in each piece of them on its own. `voice` and
 *  `mouth` are paired stretch by stretch. */
export function bestLag(stretches: readonly { mouth: Series; voice: Series }[], maxLag = MAX_LAG): Lags | null {
  const steps = Math.round(maxLag / HOP)
  const pieces: Sums[][] = []
  const read = stretches.filter(({ voice }) => voice.t.length > 0)
  for (const { mouth, voice } of read) {
    // Kept maxLag inside the stretch, so every shift is tried on the same moments.
    const from = voice.t[0] + maxLag
    const to = voice.t[voice.t.length - 1] - maxLag
    if (to < from) continue
    const count = Math.floor((to - from) / HOP + 1e-6) + 1
    const span = to - from
    // A recording read whole: in three pieces at least, when they can be
    // SHORTEST_PIECE long - two agree by chance too easily.
    const fewest = read.length > 1 ? 1 : Math.min(3, Math.floor(span / SHORTEST_PIECE))
    const n = Math.max(1, fewest, Math.round(span / PIECE))
    const own = Array.from({ length: n }, () => Array.from({ length: 2 * steps + 1 }, () => new Sums()))
    for (let i = 0; i < count; i++) {
      const t = from + i * HOP
      const a = valueAt(voice, t, 0.05)
      if (a === null) continue
      const sums = own[Math.min(n - 1, Math.floor((i * n) / count))]
      for (let k = -steps; k <= steps; k++) {
        const m = valueAt(mouth, t + k * HOP)
        if (m !== null) sums[k + steps].add(m, a)
      }
    }
    pieces.push(...own)
  }
  const fitOf = (sums: (k: number) => Sums): LagFit | null => {
    let best: { lag: number; score: number } | null = null
    let atZero = 0
    let inLead: number | null = null
    for (let k = -steps; k <= steps; k++) {
      const r = sums(k).r()
      if (r === null) continue
      if (k === 0) atZero = r
      const ms = Math.round(k * HOP * 1000)
      if (ms >= NATURAL_LEAD.from && ms <= NATURAL_LEAD.to && (inLead === null || r > inLead)) inLead = r
      if (!best || r > best.score) best = { lag: k * HOP, score: r }
    }
    return best ? { ...best, atZero, inLead: inLead ?? atZero } : null
  }
  const all = fitOf((k) => {
    const total = new Sums()
    for (const piece of pieces) total.plus(piece[k + steps])
    return total
  })
  if (!all) return null
  const own = pieces.map((piece) => fitOf((k) => piece[k + steps])).filter((f): f is LagFit => f !== null)
  return { ...all, pieces: own }
}

/** Whether a shift is inside the lips' natural lead: in sync. */
export function inSync(lag: number): boolean {
  const ms = Math.round(lag * 1000)
  return ms >= IN_SYNC.from && ms <= IN_SYNC.to
}

/** How many pieces must agree with the whole: all of three; all but one of
 *  four or more - one stretch where he laughs or turns away can't veto a
 *  shift every other one shows. Fewer than three never moves the picture:
 *  two agree by chance too easily. */
const agreeing = (pieces: number): number => (pieces < 3 ? Infinity : pieces === 3 ? 3 : pieces - 1)

const signedMs = (seconds: number) => `${seconds > 0 ? '+' : ''}${Math.round(seconds * 1000)} ms`
/** A number that fell short, rounded down: never shown as the bar it missed. */
const short = (x: number) => (Math.floor(x * 100 + 1e-9) / 100).toFixed(2)

/** How well a read fits in sync, as filmed: the best within the lips'
 *  natural lead (bestLag gives it), at least the fit at no shift. */
const inSyncFit = (m: LagFit): number => Math.max(m.atZero, m.inLead ?? m.atZero)

/** Whether a read is sure enough to move the picture, and if not, why -
 *  every rule that held it back, for the 'lip sync' report. */
export function judge(m: LagFit & { seen: number; pieces: readonly LagFit[] }): { verdict: SyncVerdict; held: string[] } {
  const held: string[] = []
  if (m.seen < MIN_SEEN) held.push(`face seen on ${Math.floor(m.seen * 100 + 1e-9)}% of frames (needs ${MIN_SEEN * 100}%)`)
  if (m.score < MIN_FIT) held.push(`fit ${short(m.score)} (needs ${MIN_FIT.toFixed(2)})`)
  if (inSync(m.lag)) {
    held.push(`in sync: within the lips' natural lead (${IN_SYNC.from}..+${IN_SYNC.to} ms)`)
    return { verdict: held.length === 1 ? 'in-sync' : 'unsure', held }
  }
  if (Math.abs(m.lag) > MAX_LAG - EDGE + 1e-6) held.push(`at the end of the search (${signedMs(m.lag)}, looked for up to ${MAX_LAG * 1000} ms)`)
  const gain = m.score - inSyncFit(m)
  if (gain < MIN_GAIN - 1e-6) held.push(`only ${short(gain)} better than in sync (needs ${MIN_GAIN.toFixed(2)})`)
  const agree = m.pieces.filter((p) => Math.abs(p.lag - m.lag) <= AGREE + 1e-6).length
  const need = agreeing(m.pieces.length)
  if (agree < need) {
    held.push(
      m.pieces.length < 3
        ? `${m.pieces.length} stretch${m.pieces.length === 1 ? '' : 'es'} read - too few to check against each other (needs 3)`
        : `${agree} of ${m.pieces.length} stretches agree (needs ${need})`,
    )
  }
  return { verdict: held.length === 0 ? 'off' : 'unsure', held }
}

/** A read in a line, for the 'lip sync' report: the shift, the fits (as
 *  filmed, and in sync - the best within the lips' natural lead), the face,
 *  and each stretch's own shift and fit. */
export function summary(m: LagFit & { seen: number; pieces: readonly LagFit[] }): string {
  const by = Math.round(Math.abs(m.lag) * 1000)
  const each = m.pieces.map((p) => `${signedMs(p.lag)} ${p.score.toFixed(2)}`).join(', ')
  return `picture ${m.lag >= 0 ? 'behind' : 'ahead of'} the voice by ${by} ms · fit ${m.score.toFixed(2)} (${m.atZero.toFixed(2)} as filmed, ${inSyncFit(m).toFixed(2)} in sync) · face seen ${Math.round(m.seen * 100)}% · each stretch: ${each || 'none'}`
}

/** The stretches read: a few spread through the recording, or all of it
 *  when it is short. `harder` (Fix sync): twice as many, or all of a
 *  recording up to 50 s. */
export function stretchesOf(duration: number, harder = false): [number, number][] {
  const count = harder ? STRETCHES * 2 : STRETCHES
  if (duration <= STRETCH * count + 2) return [[0, duration]]
  return Array.from({ length: count }, (_, i) => {
    const middle = (duration * (i + 1)) / (count + 1)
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

/** Measures how far his voice and lips are apart in `file`, and whether
 *  that is sure enough to act on. `harder` (Fix sync): reads twice as much. */
export async function measureLipSync(file: Blob, { harder = false, onProgress }: { harder?: boolean; onProgress?: (fraction: number) => void } = {}): Promise<LipSync> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  let landmarker: Landmarker | null = null
  try {
    const [video, sound] = await Promise.all([input.getPrimaryVideoTrack(), readableSound(input)])
    if (!video || !(await video.canDecode())) throw new Error("this phone can't read the recording's picture")
    if (!sound.track) throw new Error("this phone can't read the recording's sound")
    const duration = await input.computeDuration()
    const stretches = stretchesOf(duration, harder)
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
    if (!best) return { lag: 0, score: 0, atZero: 0, seen, pieces: [], verdict: 'unsure', held: ['too little of it to read'] }
    const measured = { ...best, seen }
    return { ...measured, ...judge(measured) }
  } finally {
    landmarker?.close()
    input.dispose()
  }
}
