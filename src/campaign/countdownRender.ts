// A 3-2-1 video (countdown.ts): square, 1080 x 1080.
//
//   Hook   his countdown clip filling the square under a black band with the
//          title. Silent - his reels have no sound there.
//   Then   him doing the work on top (held on its last frame if it is
//          shorter), the screen recording under him with its own sound (the
//          sound effects), the step's words in a black band across the middle,
//          and the stopwatch - his timer asset's own digits - at the bottom of
//          his half, counting from 00:00.00 and stopped on the call to action.
//
// A song only when he turned music on for the format, under the whole of it,
// its beat drop on the moment the countdown ends. A sibling of splitRender.ts
// (its frame reader and sound helpers).

import { AudioSample, AudioSampleSource, canEncodeAudio, Mp4OutputFormat, Output, QUALITY_MEDIUM, VideoSample, VideoSampleSource } from 'mediabunny'

import { SilenceCutError } from '../media/errors'
import { contiguousAudio, forwardOnly } from '../media/forwardOnly'
import { createOutputSink } from '../media/outputSink'
import { MAX_RECOVERIES } from '../media/recovery'
import { MAX_CHANNELS, SAFE_SAMPLE_RATE, isSilenceCutSupported } from '../media/silenceCut'
import timerDigits from './assets/timer-digits.png'
import { songStart } from './beatDrop'
import { openClip, writeWhole, type Clip } from './clipParts'
import { onEncodedPacketMatchingColour } from './colourCheck'
import { bandAt, findMarks, marksNeeded, stopwatch, timerAt, type CountdownLook } from './countdown'
import { HEADLINE_FAMILY, headlineFontReady } from './headlineFont'
import type { VideoLook } from './look'
import { FPS, framesBy, soloMusicGain } from './montageRender'
import { musicVolume } from './backgroundSound'
import { trackLoudness } from './music'
import { makeSize, videoQuality } from './quality'
import { cover } from './reaction'
import { prepareMusic } from './sounds'
import { levelsOf, mixIn, soundOf, TopFrames } from './splitRender'
import { Limiter } from './voice'

const RATE = SAFE_SAMPLE_RATE
const CHANNELS = MAX_CHANNELS
/** The song under the recording's own sound. */
const MUSIC_SHARE = 0.35

export interface CountdownInput {
  /** Him counting down 3-2-1 and snapping: the hook. */
  hook: Blob
  /** Him doing the work: the top half. */
  face: Blob
  /** His laptop's screen recording, every step in it: the bottom half. */
  screen: Blob
  /** Where each step starts in the recording; null: found here from its sound. */
  marks: number[] | null
  look: VideoLook
  /** The title over the hook; empty for none. */
  headlineText: string
  countdown: CountdownLook
  music: { audio: Blob; name: string; drop: number | null; /** His level for this format, dB (BatchFormat.musicDb); absent: by itself (backgroundSound.ts). */ volumeDb?: number | null } | null
}

/** The timer asset's characters, as cut from it at half size
 *  (assets/timer-digits.png): 0-9, ':' and '.', each in a cell CELL_W x CELL_H. */
const CELL_W = 78
const CELL_H = 111
/** Where each character of "00:00.00" is centred in the asset (its own
 *  pixels), and the span from the first cell's left edge to the last's right. */
const CENTRES = [215.5, 371.5, 476.5, 580.5, 737.5, 842.5, 946.5, 1102.5]
const SPAN_LEFT = 137.5
const SPAN_WIDTH = 1043

let digits: Promise<ImageBitmap> | null = null
function timerSprite(): Promise<ImageBitmap> {
  digits ??= fetch(timerDigits)
    .then((res) => res.blob())
    .then((blob) => createImageBitmap(blob))
  return digits
}

/** The title split into lines that fit `width` at the current font. */
function wrap(ctx: OffscreenCanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

export async function renderCountdown(
  input: CountdownInput,
  onProgress?: (fraction: number) => void,
): Promise<{ blob: Blob; storedAs: string | null; totalSec: number; marks: number[]; musicFailed?: string }> {
  if (!(await isSilenceCutSupported())) {
    throw new SilenceCutError("This browser can't make video yet. Update to the newest iOS/Safari, or use a computer.")
  }
  if (!(await canEncodeAudio('aac', { sampleRate: RATE, numberOfChannels: CHANNELS }))) {
    throw new SilenceCutError("This browser can't write the video's sound. Try Safari or Chrome.")
  }
  const clips: Clip[] = []
  const tops: TopFrames[] = []
  const sink = await createOutputSink()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  try {
    const hook = await openClip(input.hook, 'countdown')
    const face = await openClip(input.face, 'face take')
    const screen = await openClip(input.screen, 'screen recording')
    clips.push(hook, face, screen)
    const lengthOf = (clip: Clip) => Math.max(0.1, clip.duration - clip.first)
    const hookLen = lengthOf(hook)
    const screenLen = lengthOf(screen)
    const total = hookLen + screenLen
    const frames = Math.ceil(total * RATE)
    const hookFrames = Math.round(hookLen * RATE)

    // The sound: the recording's own, from the end of the countdown.
    const screenSound = await soundOf(screen, frames - hookFrames)
    const marks = input.marks ?? findMarks(levelsOf(screenSound, RATE), marksNeeded(input.countdown), screenLen)
    const mix = Array.from({ length: CHANNELS }, () => new Float32Array(frames))
    const loud = trackLoudness(screenSound, RATE)
    mixIn(mix, screenSound, hookFrames, Number.isFinite(loud) ? Math.min(8, 10 ** ((-14 - loud) / 20)) : 1)
    let musicFailed: string | undefined
    if (input.music) {
      try {
        // The drop where the countdown ends.
        const from = input.music.drop ? songStart(input.music.drop, hookLen) : 0
        const { channels } = await prepareMusic(input.music.audio, input.music.name, total, RATE, from)
        const gain = soloMusicGain(trackLoudness(channels, RATE)) * MUSIC_SHARE * musicVolume(channels, RATE, input.music.volumeDb)
        if (gain > 0) {
          const fade = Math.round(RATE * 0.6)
          for (let at = 0; at < frames && channels[0].length > 0; at += channels[0].length) mixIn(mix, channels, at, gain)
          for (let c = 0; c < CHANNELS; c++) for (let k = Math.max(0, frames - fade); k < frames; k++) mix[c][k] *= (frames - k) / fade
        } else musicFailed = 'the track is silent'
      } catch (error) {
        musicFailed = error instanceof Error ? error.message : String(error)
      }
    }
    const limiter = new Limiter(RATE, CHANNELS)
    for (let at = 0; at < frames; at += RATE) limiter.process(mix.map((p) => p.subarray(at, Math.min(frames, at + RATE))))

    // Square: never 9:16 (his ask).
    const { width } = makeSize((maxShort) => ({ width: Math.min(1080, maxShort), height: Math.min(1080, maxShort) }))
    const height = width
    const half = Math.round(height / 2)
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SilenceCutError("This phone couldn't prepare the canvas for the video.")
    await headlineFontReady()
    const sprite = await timerSprite()

    // The title band over the hook.
    const titleSize = Math.round(width * 0.05)
    ctx.font = `700 ${titleSize}px ${HEADLINE_FAMILY}`
    const titleLines = input.headlineText.trim() ? wrap(ctx, input.headlineText.trim(), width * 0.88).slice(0, 3) : []
    const titleBand = titleLines.length > 0 ? Math.round(titleLines.length * titleSize * 1.25 + titleSize * 1.4) : 0

    tops.push(new TopFrames(face.video, face.first, lengthOf(face), false))
    const [him] = tops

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

    type Drawable = { draw: (c: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void }
    const fill = (frame: Drawable | null, x: number, y: number, w: number, h: number, size: { width: number; height: number }) => {
      if (!frame) return
      const place = cover(size.width, size.height, w, h)
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      frame.draw(ctx, x + place.x, y + place.y, place.width, place.height)
      ctx.restore()
    }

    const drawTitle = () => {
      if (titleBand === 0) return
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, titleBand)
      ctx.save()
      ctx.font = `700 ${titleSize}px ${HEADLINE_FAMILY}`
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const lineH = titleSize * 1.25
      const top = (titleBand - titleLines.length * lineH) / 2 + lineH / 2
      titleLines.forEach((line, i) => ctx.fillText(line, width / 2, top + i * lineH))
      ctx.restore()
    }

    /** The step's words in a black band across the middle; its top. */
    const drawBand = (text: string): number => {
      const size = Math.round(width * 0.046)
      ctx.save()
      ctx.font = `700 ${size}px ${HEADLINE_FAMILY}`
      const lines = wrap(ctx, text, width * 0.9).slice(0, 2)
      const lineH = size * 1.22
      const band = Math.round(lines.length * lineH + size * 0.9)
      const top = Math.round(half - band / 2)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, top, width, band)
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      lines.forEach((line, i) => ctx.fillText(line, width / 2, top + size * 0.45 + lineH / 2 + i * lineH))
      ctx.restore()
      return top
    }

    /** The stopwatch, its bottom on `bottom`. Measured in the asset's own
     *  pixels (a character cell is 156 x 222 there, CELL_W x CELL_H in the
     *  sprite), scaled to the drawn height. */
    const drawTimer = (seconds: number, bottom: number) => {
      const text = stopwatch(seconds)
      const cellH = width * 0.072
      const k = cellH / (CELL_H * 2)
      const padX = cellH * 0.28
      const boxW = SPAN_WIDTH * k + padX * 2
      const boxH = cellH * 0.98
      const left = (width - boxW) / 2
      const top = bottom - boxH
      ctx.fillStyle = 'rgba(0,0,0,0.9)'
      ctx.beginPath()
      ctx.roundRect(left, top, boxW, boxH, cellH * 0.12)
      ctx.fill()
      const glyphTop = top + (boxH - cellH) / 2
      for (let i = 0; i < CENTRES.length; i++) {
        const ch = text[i]
        const index = ch === ':' ? 10 : ch === '.' ? 11 : Number(ch)
        const x = left + padX + (CENTRES[i] - CELL_W - SPAN_LEFT) * k
        ctx.drawImage(sprite, index * CELL_W, 0, CELL_W, CELL_H, x, glyphTop, CELL_W * 2 * k, cellH)
      }
    }

    // One frame: the countdown under its title, or the two halves, the band
    // and the stopwatch.
    const draw = async (sample: VideoSample, size: { width: number; height: number }, timestamp: number) => {
      onProgress?.(Math.min(0.99, timestamp / total))
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      if (timestamp < hookLen) {
        fill(sample, 0, titleBand, width, height - titleBand, size)
        drawTitle()
      } else {
        const t = timestamp - hookLen
        fill(sample, 0, half, width, height - half, size)
        fill(await him.at(t), 0, 0, width, half, face)
        const band = bandAt(input.countdown, marks, t)
        const bandTop = band ? drawBand(band.text) : half
        drawTimer(timerAt(input.countdown, marks, t), bandTop)
      }
      const out = new VideoSample(canvas, { timestamp, duration: 1 / FPS })
      await videoSource.add(out)
      out.close()
      await soundTo(timestamp + 1 / FPS)
    }

    let made = 0
    let shown: { sample: VideoSample; size: { width: number; height: number } } | null = null
    try {
      const videoClock = forwardOnly()
      const audioClock = contiguousAudio()
      let at = 0
      for (const clip of [hook, screen]) {
        const size = { width: clip.width, height: clip.height }
        at = await writeWhole(clip, at, {
          rate: RATE,
          channels: CHANNELS,
          videoClock,
          audioClock,
          maxRecoveries: MAX_RECOVERIES,
          onFrame: async (sample, timestamp) => {
            const before = shown ?? { sample, size }
            for (const by = framesBy(timestamp, FPS); made < by; made++) await draw(before.sample, before.size, made / FPS)
            shown?.sample.close()
            shown = { sample: sample.clone(), size }
          },
        })
        // The recording starts right where the countdown ends.
        if (clip === hook) at = Math.max(at, hookLen)
      }
      const last = shown as { sample: VideoSample; size: { width: number; height: number } } | null
      if (last) for (const by = framesBy(Math.min(at, total), FPS); made < by; made++) await draw(last.sample, last.size, made / FPS)
      await soundTo(made / FPS)
      await output.finalize()
      const blob = await sink.finish()
      if (blob.size === 0) throw new SilenceCutError('Making the video finished but produced no file. Try again.')
      finished = true
      onProgress?.(1)
      return { blob, storedAs: sink.storedAs, totalSec: made / FPS, marks, ...(musicFailed ? { musicFailed } : {}) }
    } finally {
      ;(shown as { sample: VideoSample } | null)?.sample.close()
    }
  } finally {
    for (const top of tops) await top.dispose().catch(() => {})
    for (const clip of clips) clip.input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
    }
  }
}
