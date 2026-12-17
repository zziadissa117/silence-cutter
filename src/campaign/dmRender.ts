// A DM video (dmHook.ts): upright 1080 x 1920.
//
//   Hook   his clip at the laptop filling the screen, the title on top and the
//          chat video over him (dmHook.CHAT_PLACE) - as long as the chat; his
//          clip held on its last frame if it is shorter. His clip's sound and
//          the chat's (the typing) both kept.
//   Then   his screen recording on top, its own sound kept; him under it,
//          the take that goes with each part of the recording (working,
//          typing, chilling - dmHook.partTakes), the parts found where its
//          step words change (dmHook.findParts); their sound left out.
//   End    his end clip full screen with the call to action, silent - or, with
//          no end clip, the call to action over the last seconds.
//
// Every clip is read alongside the clock (splitRender.TopFrames); the sound
// is mixed once, before the frames. A song only when he turned music on.

import { AudioSample, AudioSampleSource, CanvasSink, canEncodeAudio, Mp4OutputFormat, Output, QUALITY_MEDIUM, VideoSample, VideoSampleSource, type InputVideoTrack } from 'mediabunny'

import { SilenceCutError } from '../media/errors'
import { createOutputSink } from '../media/outputSink'
import { MAX_CHANNELS, SAFE_SAMPLE_RATE, isSilenceCutSupported } from '../media/silenceCut'
import { songStart } from './beatDrop'
import { openClip, type Clip } from './clipParts'
import { onEncodedPacketMatchingColour } from './colourCheck'
import { chatBox, CTA_SEC, END_SEC, findParts, partTakes, WORDS_BAND, type TakeKind } from './dmHook'
import { headlineFontReady } from './headlineFont'
import type { VideoLook } from './look'
import { FPS, soloMusicGain, verticalSize } from './montageRender'
import { musicVolume } from './backgroundSound'
import { trackLoudness } from './music'
import { drawHeadline, layoutHeadline } from './overlay'
import { makeSize, videoQuality } from './quality'
import { cover } from './reaction'
import { prepareMusic } from './sounds'
import { mixIn, soundOf, TopFrames } from './splitRender'
import { Limiter } from './voice'

const RATE = SAFE_SAMPLE_RATE
const CHANNELS = MAX_CHANNELS
/** The song under the recording's own sound. */
const MUSIC_SHARE = 0.35

export interface DmInput {
  /** Him at the laptop typing: the hook, full screen. */
  hook: Blob
  /** The chat video over him. */
  chat: Blob
  /** His screen recording: the top half. */
  screen: Blob
  /** His takes under it - working, typing, chilling - each with its id. */
  takes: { id: string; kind: TakeKind; file: Blob; /** Its own sound heard under the recording (BankFile.sound). */ sound?: boolean }[]
  /** The take of each kind the mixing picked (the others follow it). */
  picked: Partial<Record<TakeKind, string>>
  /** Him at the end (the thumbs up); null: none. */
  end: Blob | null
  look: VideoLook
  /** The title over the hook; empty for none. */
  headlineText: string
  /** Where he put it (HookPlace.tsx); absent: near the top. */
  headlinePlace?: { x: number; y: number; scale: number } | null
  /** The call to action at the end; empty for none. */
  cta: string
  music: { audio: Blob; name: string; drop: number | null; /** His level for this format, dB (BatchFormat.musicDb); absent: by itself (backgroundSound.ts). */ volumeDb?: number | null } | null
  /** Which recordings' own sound is heard - his pick per recording
   *  (dmHook.dmSoundOn, his ask 2026-12-17). Absent: the hook, the chat and
   *  the screen recording heard, the end clip not. */
  sound?: { hook?: boolean; chat?: boolean; screen?: boolean; end?: boolean }
}

/** How often the recording's words band is looked at to find its parts. */
const LOOK_SEC = 0.1

/** The recording's words band, small and grey, every LOOK_SEC: where its
 *  step words change are its parts (dmHook.findParts). */
async function wordBands(track: InputVideoTrack, first: number, length: number): Promise<Float32Array[]> {
  const w = 96
  const h = 96
  const sink = new CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 1 })
  const times = Array.from({ length: Math.max(1, Math.floor(length / LOOK_SEC)) }, (_, i) => first + i * LOOK_SEC)
  const top = Math.floor(h * (1 - WORDS_BAND))
  const out: Float32Array[] = []
  for await (const wrapped of sink.canvasesAtTimestamps(times)) {
    const band = new Float32Array(w * (h - top))
    if (wrapped) {
      const c = wrapped.canvas as OffscreenCanvas | HTMLCanvasElement
      const g = (c.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null)?.getImageData(0, top, w, h - top).data
      if (g) for (let k = 0; k < band.length; k++) band[k] = (g[k * 4] + g[k * 4 + 1] + g[k * 4 + 2]) / 3
    }
    out.push(band)
  }
  return out
}

const gainTo = (planes: Float32Array[], lufs: number, most: number) => {
  const now = trackLoudness(planes, RATE)
  return Number.isFinite(now) ? Math.min(most, 10 ** ((lufs - now) / 20)) : 0
}

export async function renderDm(input: DmInput, onProgress?: (fraction: number) => void): Promise<{ blob: Blob; storedAs: string | null; totalSec: number; musicFailed?: string }> {
  if (!(await isSilenceCutSupported())) {
    throw new SilenceCutError("This browser can't make video yet. Update to the newest iOS/Safari, or use a computer.")
  }
  if (!(await canEncodeAudio('aac', { sampleRate: RATE, numberOfChannels: CHANNELS }))) {
    throw new SilenceCutError("This browser can't write the video's sound. Try Safari or Chrome.")
  }
  const clips: Clip[] = []
  const readers: TopFrames[] = []
  const sink = await createOutputSink()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  try {
    const hook = await openClip(input.hook, 'hook')
    const chat = await openClip(input.chat, 'chat video')
    const screen = await openClip(input.screen, 'screen recording')
    const end = input.end ? await openClip(input.end, 'end clip') : null
    clips.push(hook, chat, screen, ...(end ? [end] : []))
    const lengthOf = (clip: Clip) => Math.max(0.1, clip.duration - clip.first)
    const hookLen = lengthOf(chat)
    const screenLen = lengthOf(screen)
    const endLen = end ? Math.min(END_SEC, lengthOf(end)) : 0
    const total = hookLen + screenLen + endLen
    const frames = Math.ceil(total * RATE)
    const hookFrames = Math.round(hookLen * RATE)

    // The sound: his typing and the chat's over the hook, then the recording's own.
    const mix = Array.from({ length: CHANNELS }, () => new Float32Array(frames))
    // Each only when he left its sound on (dmHook.dmSoundOn).
    const heard = { hook: input.sound?.hook !== false, chat: input.sound?.chat !== false, screen: input.sound?.screen !== false, end: input.sound?.end === true }
    if (heard.hook) {
      const typing = await soundOf(hook, hookFrames)
      mixIn(mix, typing, 0, gainTo(typing, -18, 4))
    }
    if (heard.chat) {
      const chatSound = await soundOf(chat, hookFrames)
      mixIn(mix, chatSound, 0, gainTo(chatSound, -18, 4))
    }
    if (heard.screen) {
      const screenSound = await soundOf(screen, Math.round(screenLen * RATE))
      mixIn(mix, screenSound, hookFrames, gainTo(screenSound, -14, 8))
    }
    if (heard.end && end) {
      const endSound = await soundOf(end, Math.round(endLen * RATE))
      mixIn(mix, endSound, hookFrames + Math.round(screenLen * RATE), gainTo(endSound, -16, 6))
    }
    let musicFailed: string | undefined
    if (input.music) {
      try {
        // The drop where the recording starts.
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

    const { width, height } = makeSize((maxShort) => verticalSize(1080, 1920, maxShort))
    const half = Math.round(height / 2)
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SilenceCutError("This phone couldn't prepare the canvas for the video.")
    await headlineFontReady()
    const title = input.headlineText.trim() ? layoutHeadline(ctx, width, height, { ...input.look.headline, text: input.headlineText, place: input.headlinePlace ?? null }) : null
    const cta = input.cta.trim() ? layoutHeadline(ctx, width, height, { ...input.look.headline, text: input.cta.trim(), place: null }) : null

    const him = new TopFrames(hook.video, hook.first, lengthOf(hook), false)
    const chatFrames = new TopFrames(chat.video, chat.first, hookLen, false)
    const screenFrames = new TopFrames(screen.video, screen.first, screenLen, false)
    const endFrames = end ? new TopFrames(end.video, end.first, endLen, false) : null
    readers.push(him, chatFrames, screenFrames, ...(endFrames ? [endFrames] : []))

    // Him under the recording: the take for each of its parts, each opened for its turn.
    const starts = findParts(await wordBands(screen.video, screen.first, screenLen).catch(() => []), LOOK_SEC, screenLen)
    const ids = (kind: TakeKind) => input.takes.filter((t) => t.kind === kind).map((t) => t.id)
    const turns = partTakes(starts, screenLen, { work: ids('work'), type: ids('type'), chill: ids('chill') }, input.picked)
    // A take he turned the sound on for: heard under the recording for each of
    // its turns, from its start as its picture plays (and again when it loops).
    for (const turn of turns) {
      const take = input.takes.find((f) => f.id === turn.id)
      if (!take?.sound) continue
      const clip = await openClip(take.file, 'take of you')
      try {
        const own = await soundOf(clip, Math.max(1, Math.round(lengthOf(clip) * RATE)))
        const gain = gainTo(own, -18, 4)
        const from = hookFrames + Math.round(turn.start * RATE)
        const to = hookFrames + Math.round(turn.end * RATE)
        for (let at = from; at < to; at += own[0].length) mixIn(mix, own.map((p) => p.subarray(0, Math.min(p.length, to - at))), at, gain)
      } finally {
        clip.input.dispose()
      }
    }
    const limiter = new Limiter(RATE, CHANNELS)
    for (let at = 0; at < frames; at += RATE) limiter.process(mix.map((p) => p.subarray(at, Math.min(frames, at + RATE))))
    let turnAt = -1
    let face: { clip: Clip; frames: TopFrames } | null = null
    const faceAt = async (t: number) => {
      let i = turns.findIndex((turn) => t < turn.end)
      if (i < 0) i = turns.length - 1
      if (i !== turnAt) {
        if (face) {
          await face.frames.dispose().catch(() => {})
          face.clip.input.dispose()
          face = null
        }
        turnAt = i
        const file = input.takes.find((f) => f.id === turns[i]?.id)?.file ?? input.takes[0]?.file
        if (file) {
          const clip = await openClip(file, 'take of you')
          face = { clip, frames: new TopFrames(clip.video, clip.first, lengthOf(clip), true) }
        }
      }
      return face && turns[i] ? { frame: await face.frames.at(t - turns[i].start), clip: face.clip } : null
    }

    const videoSource = new VideoSampleSource({ codec: 'avc', quality: videoQuality(width, height, FPS), onEncodedPacket: onEncodedPacketMatchingColour })
    const audioSource = new AudioSampleSource({ codec: 'aac', quality: QUALITY_MEDIUM })
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)
    await output.start()

    let soundAt = 0
    const soundTo = async (until: number) => {
      const stop = Math.min(frames, Math.round(until * RATE))
      while (soundAt < stop) {
        const length = Math.min(RATE / 10, stop - soundAt)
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

    const count = Math.round(total * FPS)
    try {
      for (let made = 0; made < count; made++) {
        const t = made / FPS
        onProgress?.(Math.min(0.99, t / total))
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, width, height)
        if (t < hookLen) {
          fill(await him.at(t), 0, 0, width, height, hook)
          const box = chatBox(width, height, chat.width, chat.height)
          const frame = await chatFrames.at(t)
          if (frame) frame.draw(ctx, box.x, box.y, box.width, box.height)
          if (title) drawHeadline(ctx, title)
        } else if (t < hookLen + screenLen) {
          const into = t - hookLen
          // His recording on top, him under it (his word, 2026-12-16).
          fill(await screenFrames.at(into), 0, 0, width, half, screen)
          const under = await faceAt(into)
          if (under) fill(under.frame, 0, half, width, height - half, under.clip)
          if (!endFrames && cta && into >= screenLen - CTA_SEC) drawHeadline(ctx, cta)
        } else if (endFrames && end) {
          fill(await endFrames.at(t - hookLen - screenLen), 0, 0, width, height, end)
          if (cta) drawHeadline(ctx, cta)
        }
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
      return { blob, storedAs: sink.storedAs, totalSec: count / FPS, ...(musicFailed ? { musicFailed } : {}) }
    } finally {
      const last = face as { clip: Clip; frames: TopFrames } | null
      if (last) {
        await last.frames.dispose().catch(() => {})
        last.clip.input.dispose()
      }
    }
  } finally {
    for (const reader of readers) await reader.dispose().catch(() => {})
    for (const clip of clips) clip.input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
    }
  }
}
