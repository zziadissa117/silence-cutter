// A warm-up made from a post already done (his idea, 2026-12-18): his raw
// clip filling the upright frame, the done post's headline over all of it -
// its words, look and place as Claude read them - and the done post's own
// sound under it exactly as it is, from its start. The video is as long as
// his clip; the sound stops where the clip ends, with no fade ("Don't make a
// fading sound at the end") - only a few milliseconds so it never clicks.

import { AudioSample, AudioSampleSource, canEncodeAudio, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSource } from 'mediabunny'

import { SilenceCutError } from '../media/errors'
import { createOutputSink } from '../media/outputSink'
import { MAX_CHANNELS, SAFE_SAMPLE_RATE, isSilenceCutSupported } from '../media/silenceCut'
import { openClip, type Clip } from './clipParts'
import { onEncodedPacketMatchingColour } from './colourCheck'
import { headlineFontReady } from './headlineFont'
import type { HeadlineSize, HeadlineStyle } from './look'
import { FPS, soloMusicGain, verticalSize } from './montageRender'
import { trackLoudness } from './music'
import { drawHeadline, layoutHeadline } from './overlay'
import { makeSize, videoQuality } from './quality'
import { cover } from './reaction'
import { prepareMusic } from './sounds'
import { soundOf, TopFrames } from './splitRender'

const RATE = SAFE_SAMPLE_RATE
const CHANNELS = MAX_CHANNELS
/** Just enough at the very end that the sound never clicks - not a fade. */
const NO_CLICK_SEC = 0.012

export interface WarmupLook {
  text: string
  style: HeadlineStyle
  outlineColor: string
  size: HeadlineSize
  /** The middle of the words, as fractions of the frame. */
  x: number
  y: number
}

/** The last few milliseconds brought down so the cut never clicks. */
export function endWithoutClick(planes: Float32Array[], frames: number, rate: number): void {
  const n = Math.min(frames, Math.round(NO_CLICK_SEC * rate))
  for (const plane of planes) for (let k = 0; k < n; k++) {
    const at = frames - 1 - k
    if (at >= 0 && at < plane.length) plane[at] *= k / n
  }
}

/** The sound under it: a done post's own (its video), or a song of the bank
 *  (brought to a song's loudness, as on every batch video). */
export type WarmupSound = { post: Blob } | { song: Blob; name: string } | null

export async function renderWarmup(
  input: { clip: Blob; sound: WarmupSound; look: WarmupLook },
  onProgress?: (fraction: number) => void,
): Promise<{ blob: Blob; totalSec: number; soundSec: number }> {
  if (!(await isSilenceCutSupported())) throw new SilenceCutError("This browser can't make video yet. Update to the newest iOS/Safari, or use a computer.")
  if (!(await canEncodeAudio('aac', { sampleRate: RATE, numberOfChannels: CHANNELS }))) throw new SilenceCutError("This browser can't write the video's sound. Try Safari or Chrome.")
  const clips: Clip[] = []
  const readers: TopFrames[] = []
  const sink = await createOutputSink()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  try {
    const clip = await openClip(input.clip, 'raw')
    clips.push(clip)
    const length = Math.max(0.1, clip.duration - clip.first)
    const frames = Math.round(length * RATE)
    // The sound, from its start, cut where the clip ends - no fade.
    let mix: Float32Array[] = Array.from({ length: CHANNELS }, () => new Float32Array(frames))
    let postLength = 0
    if (input.sound && 'post' in input.sound) {
      const post = await openClip(input.sound.post, 'warm-up post')
      clips.push(post)
      postLength = Math.max(0, post.duration - post.first)
      mix = await soundOf(post, frames)
    } else if (input.sound) {
      const { channels } = await prepareMusic(input.sound.song, input.sound.name, length, RATE, 0)
      const gain = soloMusicGain(trackLoudness(channels, RATE))
      postLength = (channels[0]?.length ?? 0) / RATE
      for (let c = 0; c < CHANNELS; c++) {
        const from = channels[c] ?? channels[0]
        if (!from) continue
        const n = Math.min(frames, from.length)
        for (let k = 0; k < n; k++) mix[c][k] = from[k] * gain
      }
    }
    endWithoutClick(mix, Math.min(frames, Math.round(postLength * RATE)), RATE)

    const { width, height } = makeSize((maxShort) => verticalSize(1080, 1920, maxShort))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SilenceCutError("This phone couldn't prepare the canvas for the video.")
    await headlineFontReady()
    const words = layoutHeadline(ctx, width, height, {
      text: input.look.text,
      position: 'top',
      style: input.look.style,
      size: input.look.size,
      outlineColor: input.look.outlineColor,
      place: { x: input.look.x, y: input.look.y, scale: 1 },
    })

    const picture = new TopFrames(clip.video, clip.first, length, false)
    readers.push(picture)
    const videoSource = new VideoSampleSource({ codec: 'avc', quality: videoQuality(width, height, FPS), onEncodedPacket: onEncodedPacketMatchingColour })
    const audioSource = new AudioSampleSource({ codec: 'aac', quality: QUALITY_HIGH })
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)
    await output.start()

    let soundAt = 0
    const soundTo = async (until: number) => {
      const stop = Math.min(frames, Math.round(until * RATE))
      while (soundAt < stop) {
        const n = Math.min(RATE / 10, stop - soundAt)
        const data = new Float32Array(n * CHANNELS)
        for (let c = 0; c < CHANNELS; c++) data.set(mix[c].subarray(soundAt, soundAt + n), c * n)
        const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: CHANNELS, sampleRate: RATE, timestamp: soundAt / RATE })
        try {
          await audioSource.add(sample)
        } finally {
          sample.close()
        }
        soundAt += n
      }
    }

    const count = Math.max(1, Math.round(length * FPS))
    for (let made = 0; made < count; made++) {
      const t = made / FPS
      onProgress?.(Math.min(0.99, t / length))
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      const frame = await picture.at(t)
      if (frame) {
        const place = cover(clip.width, clip.height, width, height)
        frame.draw(ctx, place.x, place.y, place.width, place.height)
      }
      if (words) drawHeadline(ctx, words)
      const out = new VideoSample(canvas, { timestamp: t, duration: 1 / FPS })
      await videoSource.add(out)
      out.close()
      await soundTo(t + 1 / FPS)
    }
    await soundTo(count / FPS)
    await output.finalize()
    const blob = await sink.finish()
    if (blob.size === 0) throw new SilenceCutError('Making the video finished but produced no file. Try again.')
    finished = true
    onProgress?.(1)
    return { blob, totalSec: count / FPS, soundSec: postLength }
  } finally {
    for (const reader of readers) await reader.dispose().catch(() => {})
    for (const c of clips) c.input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
    }
  }
}
