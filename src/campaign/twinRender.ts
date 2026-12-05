// "Two of you" (twin.ts): a left take and a right take from one tripod, made
// into one video where the two of him talk to each other. The left half is
// the left take, the right half the right take, joined softly where the
// backgrounds match best, the right take's brightness brought to the
// left's. Each side's frames come from its own take at the moment the
// conversation (twin.conversation) says; his voice is the side that talks,
// the other side is muted. His captions, headline, own texts and pictures
// go over it, the batch song under it. A sibling of splitRender.ts.

import {
  AudioSample,
  AudioSampleSource,
  canEncodeAudio,
  Mp4OutputFormat,
  Output,
  QUALITY_MEDIUM,
  VideoSample,
  VideoSampleSink,
  VideoSampleSource,
  type InputVideoTrack,
} from 'mediabunny'

import { decodeAudio } from '../media/audio'
import { SilenceCutError } from '../media/errors'
import { BALANCED_SETTINGS, findSilentRanges } from '../media/silenceMath'
import { createOutputSink } from '../media/outputSink'
import { MAX_CHANNELS, SAFE_SAMPLE_RATE, isSilenceCutSupported } from '../media/silenceCut'
import { CAPTION_LEAD, PHRASE_HOLD_SEC, captionAt, captionRanges, drawStyledCaption, type CaptionSize, type CaptionSpot, type CaptionStyle, type CaptionWord } from './captions'
import { eachSound, openClip, type Clip } from './clipParts'
import { onEncodedPacketMatchingColour } from './colourCheck'
import { headlineFontReady } from './headlineFont'
import type { HeadlinePlace, HeadlineStyle, VideoLook } from './look'
import { FPS, verticalSize } from './montageRender'
import { musicGain, trackLoudness } from './music'
import { drawHeadline, layoutHeadline, type HeadlineLayout } from './overlay'
import { makeSize, videoQuality } from './quality'
import { cover } from './reaction'
import { prepareMusic } from './sounds'
import { drawOverlay, readyOverlay, type OverlayPlace, type ReadyOverlay } from './stepOverlays'
import { colourMatch, conversation, pairTurns, seamColumn, voiceEnds, type Conversation, type Shot, type Span, type TwinSide } from './twin'
import { byScript, type ScriptLine } from './twinScript'
import { Limiter } from './voice'
import { report } from '../report'

const RATE = SAFE_SAMPLE_RATE
const CHANNELS = MAX_CHANNELS
/** His voice, as loud as in his talking videos. */
const VOICE_LUFS = -14
/** The soft join between the halves, as a share of the width. */
const FEATHER = 0.04
/** Each piece of his voice fades in and out this long - no clicks at cuts. */
const FADE_SEC = 0.012

export interface TwinInput {
  left: Blob
  right: Blob
  /** His words in each take, on the take's own clock (talkCaptions.talkWords). */
  leftWords: CaptionWord[]
  rightWords: CaptionWord[]
  /** Fix sync for a take saved from an app: its picture this much later. */
  leftLag?: number
  rightLag?: number
  music: { audio: Blob; name: string } | null
  look: VideoLook
  headlineText: string
  headlinePlace?: HeadlinePlace | null
  /** His captions' look; null for none. */
  captions: { style: CaptionStyle; position: CaptionSpot; size: CaptionSize } | null
  /** His own words, each where he put it, for the whole video. */
  texts?: { text: string; place?: HeadlinePlace; style?: HeadlineStyle }[]
  /** His own pictures and videos, for the whole video. */
  overlays?: { file: Blob; type: string; place: OverlayPlace; still?: boolean }[]
  /** His LEFT:/RIGHT: script (twinScript.ts): who talks, in what order,
   *  each line whole. None: turns found from his pauses, the left first. */
  script?: ScriptLine[] | null
  /** The screen recording the script cuts to. */
  screen?: Blob | null
}

export interface TwinResult {
  blob: Blob
  storedAs: string | null
  totalSec: number
  conversation: Conversation
  seam: number
  musicFailed?: string
}

/** One side's frames, read front to back; jumps start the reading again. */
class SideFrames {
  private iterator: AsyncIterator<VideoSample> | null = null
  private current: VideoSample | null = null
  private next: VideoSample | null = null
  private readonly track: InputVideoTrack

  constructor(track: InputVideoTrack) {
    this.track = track
  }

  private async pull(): Promise<VideoSample | null> {
    const step = await this.iterator!.next()
    return step.done ? null : step.value
  }

  private async restart(at: number): Promise<void> {
    await this.dispose()
    this.iterator = new VideoSampleSink(this.track).samples(Math.max(0, at))[Symbol.asyncIterator]()
    this.current = await this.pull()
    this.next = this.current ? await this.pull() : null
  }

  async at(t: number): Promise<VideoSample | null> {
    const shownUntil = this.next?.timestamp ?? Infinity
    // Back before the frame up, or far ahead: start reading there.
    if (!this.current || t < this.current.timestamp - 0.02 || t > shownUntil + 1.5) await this.restart(t)
    while (this.next && this.next.timestamp <= t + 1e-6) {
      this.current?.close()
      this.current = this.next
      this.next = await this.pull()
    }
    return this.current
  }

  async dispose(): Promise<void> {
    this.current?.close()
    this.next?.close()
    this.current = null
    this.next = null
    await this.iterator?.return?.().catch(() => {})
    this.iterator = null
  }
}

/** Where each side is in its take at `t` on the finished video. */
export function sourceAt(shot: Shot, side: TwinSide, t: number): number {
  const span = shot[side]
  const into = Math.min(1, Math.max(0, (t - shot.at) / shot.length))
  return span.from + (span.to - span.from) * into
}

/** A frame's grey levels at a small size, and its colour along a column. */
function readSmall(sample: VideoSample, w: number, h: number): { luma: number[]; data: Uint8ClampedArray } {
  const small = new OffscreenCanvas(w, h)
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  sample.draw(sctx, 0, 0, w, h)
  const data = sctx.getImageData(0, 0, w, h).data
  const luma: number[] = []
  for (let i = 0; i < data.length; i += 4) luma.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
  return { luma, data }
}

/** The mean colour of a band of columns around `x` (0-1). */
function bandColour(data: Uint8ClampedArray, w: number, h: number, x: number): number[] {
  const from = Math.max(0, Math.round((x - 0.06) * w))
  const to = Math.min(w, Math.round((x + 0.06) * w))
  const sum = [0, 0, 0]
  let n = 0
  for (let y = 0; y < h; y++) {
    for (let c = from; c < to; c++) {
      const k = (y * w + c) * 4
      sum[0] += data[k]
      sum[1] += data[k + 1]
      sum[2] += data[k + 2]
      n++
    }
  }
  return sum.map((s) => s / Math.max(1, n))
}

/** The quiet in a take's sound (0.2 s or more), on its clock - nothing when
 *  it can't be read: the lines are then as the words say. */
async function quietOf(clip: Clip): Promise<Span[]> {
  if (!clip.audio) return []
  try {
    const { levels } = await decodeAudio(clip.audio, false, clip.duration)
    return findSilentRanges(levels, { ...BALANCED_SETTINGS, minSilenceSec: 0.2 }).map((r) => ({ from: r.start, to: r.end }))
  } catch {
    return []
  }
}

export async function renderTwin(input: TwinInput, onProgress?: (fraction: number) => void): Promise<TwinResult> {
  if (!(await isSilenceCutSupported())) {
    throw new SilenceCutError("This browser can't make video yet. Update to the newest iOS/Safari, or use a computer.")
  }
  if (!(await canEncodeAudio('aac', { sampleRate: RATE, numberOfChannels: CHANNELS }))) {
    throw new SilenceCutError("This browser can't write the video's sound. Try Safari or Chrome.")
  }
  const clips: Clip[] = []
  const sides: SideFrames[] = []
  const overlays: ReadyOverlay[] = []
  const sink = await createOutputSink()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  try {
    const left = await openClip(input.left, 'left take')
    const right = await openClip(input.right, 'right take')
    clips.push(left, right)
    const scripted = input.script ? byScript(input.leftWords, input.rightWords, input.script) : null
    const heard = scripted ?? pairTurns(input.leftWords, input.rightWords)
    // Each line ended where his voice stops in the take, not where the
    // speech reader stretched its last word to (twin.voiceEnds).
    const [leftQuiet, rightQuiet] = await Promise.all([quietOf(left), quietOf(right)])
    const turns = { ...heard, left: voiceEnds(heard.left, leftQuiet), right: voiceEnds(heard.right, rightQuiet) }
    // What it went by, for his reports: the script's lines found in each take.
    const found = (list: readonly unknown[]) => `${list.filter(Boolean).length}/${list.length}`
    report({
      kind: 'check',
      phase: 'twin',
      message: scripted
        ? `by the script: ${input.script!.length} lines, the picture's left take says the ${scripted.leftSays.toUpperCase()} lines; lines heard - left take ${found(scripted.left)}, right take ${found(scripted.right)}`
        : `no LEFT:/RIGHT: script: turns from his pauses (${turns.left.length} left, ${turns.right.length} right)`,
    })
    const talk = conversation({ turns: turns.left, length: left.duration }, { turns: turns.right, length: right.duration }, scripted?.order)
    // The screen recording the script cuts to, when there is one.
    const screen = input.screen && talk.shots.some((sh) => sh.screen) ? await openClip(input.screen, 'screen recording').catch(() => null) : null
    if (screen) clips.push(screen)
    if (talk.shots.length === 0 || talk.length < 1) throw new SilenceCutError("No talking was heard in these two takes, so there is no conversation to make.")
    const total = talk.length
    const frames = Math.ceil(total * RATE)

    // His voice: each side only while it talks, faded at every cut, each
    // side brought to the same loudness.
    const voices: Record<TwinSide, Float32Array[]> = {
      left: Array.from({ length: CHANNELS }, () => new Float32Array(frames)),
      right: Array.from({ length: CHANNELS }, () => new Float32Array(frames)),
    }
    for (const shot of talk.shots) {
      const clip = shot.speaker === 'left' ? left : right
      const into = voices[shot.speaker]
      const span = shot[shot.speaker]
      let at = Math.round(shot.at * RATE)
      const start = at
      const end = Math.min(frames, Math.round((shot.at + shot.length) * RATE))
      await eachSound(clip, [{ start: span.from, end: span.to }], RATE, CHANNELS, (planes) => {
        const n = Math.min(planes[0].length, end - at)
        if (n <= 0) return
        for (let c = 0; c < CHANNELS; c++) into[c].set((planes[c] ?? planes[0]).subarray(0, n), at)
        at += n
      }).catch(() => undefined)
      const fade = Math.round(FADE_SEC * RATE)
      for (let c = 0; c < CHANNELS; c++) {
        for (let k = 0; k < fade && start + k < end; k++) into[c][start + k] *= k / fade
        for (let k = 0; k < fade && end - 1 - k >= start; k++) into[c][end - 1 - k] *= k / fade
      }
    }
    const mix = Array.from({ length: CHANNELS }, () => new Float32Array(frames))
    for (const side of ['left', 'right'] as const) {
      const now = trackLoudness(voices[side], RATE)
      const gain = Number.isFinite(now) ? Math.min(16, 10 ** ((VOICE_LUFS - now) / 20)) : 1
      for (let c = 0; c < CHANNELS; c++) for (let k = 0; k < frames; k++) mix[c][k] += voices[side][c][k] * gain
    }
    let musicFailed: string | undefined
    if (input.music) {
      try {
        const { channels } = await prepareMusic(input.music.audio, input.music.name, total, RATE, 0)
        // Under his voice, as in a talking head batch.
        const gain = musicGain(trackLoudness(channels, RATE), VOICE_LUFS, 'low')
        if (gain > 0) {
          const fade = Math.round(RATE * 0.6)
          for (let at = 0; at < frames && channels[0].length > 0; at += channels[0].length) {
            for (let c = 0; c < CHANNELS; c++) {
              const src = channels[c] ?? channels[0]
              const n = Math.min(src.length, frames - at)
              for (let k = 0; k < n; k++) mix[c][at + k] += src[k] * gain * (at + k > frames - fade ? (frames - at - k) / fade : 1)
            }
          }
        } else musicFailed = 'the track is silent'
      } catch (error) {
        musicFailed = error instanceof Error ? error.message : String(error)
      }
    }
    const limiter = new Limiter(RATE, CHANNELS)
    for (let at = 0; at < frames; at += RATE) limiter.process(mix.map((p) => p.subarray(at, Math.min(frames, at + RATE))))

    const { width, height } = makeSize((maxShort) => verticalSize(1080, 1920, maxShort))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    const rightCanvas = new OffscreenCanvas(width, height)
    const rctx = rightCanvas.getContext('2d')
    if (!ctx || !rctx) throw new SilenceCutError("This phone couldn't prepare the canvas for the video.")
    sides.push(new SideFrames(left.video), new SideFrames(right.video))
    const [leftFrames, rightFrames] = sides
    const screenFrames = screen ? new SideFrames(screen.video) : null
    if (screenFrames) sides.push(screenFrames)
    // The screen recording plays on through every part over it, from its
    // start (round again if it runs out).
    const screenClock = (shot: Shot, t: number) => {
      let before = 0
      for (const sh of talk.shots) {
        if (sh === shot) break
        if (sh.screen) before += sh.length
      }
      const into = before + (t - shot.at)
      return screen && screen.duration > 0 ? into % screen.duration : into
    }
    const leftLag = input.leftLag ?? 0
    const rightLag = input.rightLag ?? 0

    // Where the halves meet and how the right's brightness is brought to the
    // left's: from one moment where both are on screen, early on.
    const camera = talk.shots.filter((sh) => !sh.screen)
    const probe = camera[Math.min(1, camera.length - 1)] ?? talk.shots[0]
    const probeAt = probe.at + probe.length / 2
    const sw = 108
    const sh = 192
    const a = await leftFrames.at(sourceAt(probe, 'left', probeAt) + leftLag)
    const b = await rightFrames.at(sourceAt(probe, 'right', probeAt) + rightLag)
    let seam = 0.5
    let gain = 1
    if (a && b) {
      const sa = readSmall(a, sw, sh)
      const sb = readSmall(b, sw, sh)
      seam = seamColumn(sa.luma, sb.luma, sw, sh)
      const [gr, gg, gb] = colourMatch(bandColour(sa.data, sw, sh, seam), bandColour(sb.data, sw, sh, seam))
      gain = (gr + gg + gb) / 3
    }
    const seamX = seam * width
    const feather = FEATHER * width
    const mask = rctx.createLinearGradient(seamX - feather / 2, 0, seamX + feather / 2, 0)
    mask.addColorStop(0, 'rgba(0,0,0,0)')
    mask.addColorStop(1, 'rgba(0,0,0,1)')

    await headlineFontReady()
    const title: HeadlineLayout | null = input.headlineText.trim() ? layoutHeadline(ctx, width, height, { ...input.look.headline, text: input.headlineText, place: input.headlinePlace ?? null }) : null
    const ownTexts = (input.texts ?? [])
      .map((w) => layoutHeadline(ctx, width, height, { ...input.look.headline, style: w.style ?? 'outline', text: w.text, place: w.place ?? null }))
      .filter((l): l is HeadlineLayout => l !== null)
    for (const o of input.overlays ?? []) {
      const ready = await readyOverlay(o.file, o.type, o.place, width, height).catch(() => null)
      if (ready) overlays.push(o.still ? { ...ready, still: true } : ready)
    }
    const words = talk.words
    // Phrases within each turn only: one side's words never share a line
    // with the other's.
    const ranges: [number, number][] = []
    if (input.captions) {
      for (let i = 0; i < words.length; ) {
        let j = i
        while (j < words.length && talk.turnOfWord[j] === talk.turnOfWord[i]) j++
        for (const [a, b] of captionRanges(words.slice(i, j), input.captions.style)) ranges.push([a + i, b + i])
        i = j
      }
    }
    const times = words.map((w) => w.start)

    const videoSource = new VideoSampleSource({ codec: 'avc', quality: videoQuality(width, height, FPS), onEncodedPacket: onEncodedPacketMatchingColour })
    const audioSource = new AudioSampleSource({ codec: 'aac', quality: QUALITY_MEDIUM })
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)
    await output.start()

    let soundAt = 0
    const soundTo = async (end: number) => {
      const until = Math.min(frames, Math.round(end * RATE))
      while (soundAt < until) {
        const length = Math.min(RATE / 10, until - soundAt)
        const data = new Float32Array(length * CHANNELS)
        for (let c = 0; c < CHANNELS; c++) data.set(mix[c].subarray(soundAt, soundAt + length), c * length)
        const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: CHANNELS, sampleRate: RATE, timestamp: soundAt / RATE })
        try {
          await audioSource.add(sample)
        } finally {
          sample.close()
        }
        soundAt += length
      }
    }

    const fill = (c: OffscreenCanvasRenderingContext2D, frame: VideoSample, clip: Clip) => {
      const place = cover(clip.width, clip.height, width, height)
      frame.draw(c, place.x, place.y, place.width, place.height)
    }

    const count = Math.max(1, Math.round(total * FPS))
    let shotIndex = 0
    for (let n = 0; n < count; n++) {
      const t = n / FPS
      while (shotIndex < talk.shots.length - 1 && t >= talk.shots[shotIndex].at + talk.shots[shotIndex].length) shotIndex++
      const shot = talk.shots[shotIndex]
      const onScreen = shot.screen && screen && screenFrames ? await screenFrames.at(screenClock(shot, t)) : null
      const lf = onScreen ? null : await leftFrames.at(sourceAt(shot, 'left', t) + leftLag)
      const rf = onScreen ? null : await rightFrames.at(sourceAt(shot, 'right', t) + rightLag)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      if (onScreen && screen) fill(ctx, onScreen, screen)
      if (lf) fill(ctx, lf, left)
      if (rf) {
        rctx.globalCompositeOperation = 'source-over'
        rctx.globalAlpha = 1
        rctx.clearRect(0, 0, width, height)
        fill(rctx, rf, right)
        // Brought to the left's brightness: a wash of black when it is
        // brighter, itself added again when it is darker - the same on
        // every browser.
        if (gain < 0.995) {
          rctx.fillStyle = `rgba(0,0,0,${1 - gain})`
          rctx.fillRect(0, 0, width, height)
        } else if (gain > 1.005) {
          rctx.globalCompositeOperation = 'lighter'
          rctx.globalAlpha = Math.min(1, gain - 1)
          fill(rctx, rf, right)
          rctx.globalAlpha = 1
        }
        rctx.globalCompositeOperation = 'destination-in'
        rctx.fillStyle = mask
        rctx.fillRect(0, 0, width, height)
        rctx.globalCompositeOperation = 'source-over'
        ctx.drawImage(rightCanvas, 0, 0)
      }
      for (const overlay of overlays) await drawOverlay(ctx, overlay, t, total - t)
      if (title) drawHeadline(ctx, title)
      for (const own of ownTexts) drawHeadline(ctx, own)
      if (input.captions && words.length > 0) {
        const word = captionAt(times, words, t, input.captions.style === 'word' ? undefined : PHRASE_HOLD_SEC)
        if (word >= 0) drawStyledCaption(ctx, width, height, words, ranges, word, t + CAPTION_LEAD - times[word], false, input.captions.position, input.captions.size, input.captions.style)
      }
      const frame = new VideoSample(canvas, { timestamp: t, duration: 1 / FPS })
      try {
        await videoSource.add(frame)
      } finally {
        frame.close()
      }
      await soundTo(t + 1 / FPS)
      onProgress?.(Math.min(0.99, (n + 1) / count))
    }
    await soundTo(count / FPS)
    await output.finalize()
    const blob = await sink.finish()
    if (blob.size === 0) throw new SilenceCutError('Making the video finished but produced no file. Try again.')
    finished = true
    onProgress?.(1)
    return { blob, storedAs: sink.storedAs, totalSec: count / FPS, conversation: talk, seam, ...(musicFailed ? { musicFailed } : {}) }
  } finally {
    for (const side of sides) await side.dispose().catch(() => {})
    for (const o of overlays) await o.close().catch(() => {})
    for (const clip of clips) clip.input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
    }
  }
}
