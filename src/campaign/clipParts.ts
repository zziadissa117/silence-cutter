// Reading a clip that is joined onto another video - a reaction and its
// product, a hook before a talking head, a showcase after it: its picture
// track, and its sound brought to the finished video's rate and channels.

import { stretch } from './timeStretch'
import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  BlobSource,
  EncodedPacketSink,
  Input,
  VideoSampleSink,
  type InputAudioTrack,
  type InputVideoTrack,
  type VideoSample,
} from 'mediabunny'

import { SilenceCutError } from '../media/errors'
import { report } from '../report'
import { RangeReader, inTimestampOrder } from '../media/rangeReader'
import type { Range } from '../media/silenceMath'
import { Resampler, fitChannels } from './reaction'

export { decoderGaveUp, pause, visibleAgain } from '../media/recovery'
import { StoppedEarly, asRenderError, decoderGaveUp, pause, stalledProblem, stoppedEarly, visibleAgain } from '../media/recovery'

export interface Clip {
  input: Input
  video: InputVideoTrack
  /** Null when the clip has no sound, or sound this browser can't read. */
  audio: InputAudioTrack | null
  /** It has a sound track at all - read another way when `audio` can't be
   *  (soundOf). */
  hasSound?: boolean
  /** The file itself, for reading its sound another way. */
  file?: Blob
  width: number
  height: number
  /** Where its picture starts and the clip ends, on its own timeline. */
  first: number
  duration: number
}

/** Where a track's picture starts being shown: its first frame, or 0 when
 *  frames come before that. A clip trimmed on the iPhone keeps the frames
 *  from the key frame before the cut - every other one - marked never to be
 *  shown. Every player skips them, but they read as coming first, at a time
 *  before 0, and drawn from there a reaction opened on up to a second of what
 *  he had cut, at half the frame rate: "half of the hooks are really laggy",
 *  every video from the reactions with the most of them, never from the rest. */
export async function firstShown(track: Pick<InputVideoTrack, 'getFirstTimestamp'>): Promise<number> {
  return Math.max(0, await track.getFirstTimestamp())
}

/** Frames this far past a clip's start are read to find where it goes steady. */
const STEADY_LOOK = 3
/** Gaps in a row, each no longer than one and a half frames, that count as steady. */
const STEADY_RUN = 6
/** The most of a clip's start ever skipped to get to its steady frames. */
const MAX_SKIP = 1

/**
 * Where a clip's picture plays steadily from, at or after `from`: `from`
 * itself for an ordinary file. A file whose first frame comes late - the
 * video froze on it until the next - or whose first frames come every other
 * one or worse - laggy, then normal - starts at its first frame from which
 * the frames follow each other evenly. "It's just supposed to play the
 * video": the reactions he trims on the iPhone came in both kinds.
 */
export function steadyFrom(times: readonly number[], from: number): number {
  const shown = [...new Set(times)].filter((t) => t >= from - 1e-6).sort((a, b) => a - b)
  if (shown.length < 3) return Math.max(from, shown[0] ?? from)
  const gaps = shown.slice(1).map((t, k) => t - shown[k])
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
  const steady = (gap: number) => gap <= usual * 1.5
  for (let k = 0; k < gaps.length; k++) {
    if (shown[k] - from > MAX_SKIP) break
    if (!gaps.slice(k, k + STEADY_RUN).every(steady)) continue
    // On time and steady from the start: exactly where it was asked to.
    return k === 0 && steady(shown[0] - from) ? from : shown[k]
  }
  return steady(shown[0] - from) ? from : shown[0]
}

/** The start of a clip's steady frames (steadyFrom), read off its packets
 *  alone - nothing decoded. */
export async function steadyStart(video: InputVideoTrack, from: number, duration: number): Promise<number> {
  const times: number[] = []
  try {
    for await (const packet of new EncodedPacketSink(video).packets(undefined, undefined, { metadataOnly: true })) {
      times.push(packet.timestamp)
      // Past the part looked at - a little further, for frames stored out of order.
      if (packet.timestamp > from + STEADY_LOOK + 0.5 || times.length > 400) break
    }
  } catch {
    return from
  }
  const start = steadyFrom(times.filter((t) => t <= from + STEADY_LOOK), from)
  // Never so much that little of the clip is left.
  return duration - start >= 0.5 ? start : from
}

/** How long one of a clip's frames usually lasts from `from` on - the middle
 *  of the spacings of its frames there, read off its packets alone. Hidden
 *  lead-in frames before `from` don't count, so a trimmed 30 a second clip
 *  reads as 30. 1/30 when it can't be told. */
export async function usualFrame(video: InputVideoTrack, from: number): Promise<number> {
  const times: number[] = []
  try {
    for await (const packet of new EncodedPacketSink(video).packets(undefined, undefined, { metadataOnly: true })) {
      if (packet.timestamp >= from - 1e-6) times.push(packet.timestamp)
      if (packet.timestamp > from + STEADY_LOOK + 0.5 || times.length > 400) break
    }
  } catch {
    return 1 / 30
  }
  const shown = [...new Set(times)].sort((a, b) => a - b)
  const gaps = shown.slice(1).map((t, k) => t - shown[k])
  return gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 1 / 30
}

/** The clip's sound track this phone can decode. A newer iPhone's video can
 *  hold more than one - Spatial Audio first, which the browser can't decode,
 *  then ordinary stereo - and only the first was ever tried: his friend's 4K
 *  clips came out silent in the middle of a variation (2026-12-03). */
export async function readableSound(input: Input): Promise<{ track: InputAudioTrack | null; any: boolean; codecs: string[] }> {
  const tracks = await input.getAudioTracks().catch(() => [] as InputAudioTrack[])
  for (const track of tracks) if (await track.canDecode().catch(() => false)) return { track, any: true, codecs: [] }
  const codecs = await Promise.all(tracks.map((t) => t.getCodecParameterString().catch(() => null).then((c) => c ?? String(t.codec ?? '?'))))
  return { track: null, any: tracks.length > 0, codecs }
}

/** Opens a clip, or says in plain words why it can't be used. The caller
 *  disposes `input`. */
export async function openClip(file: Blob, which: string): Promise<Clip> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const [video, sound] = await Promise.all([input.getPrimaryVideoTrack(), readableSound(input)])
    const audio = sound.track
    if (!video) throw new SilenceCutError(`The ${which} clip has no picture in it.`)
    if (!(await video.canDecode())) {
      throw new SilenceCutError(`This browser can't read the ${which} clip's format. Try saving it again from Photos.`)
    }
    const [width, height, shownFrom, duration] = await Promise.all([
      video.getDisplayWidth(),
      video.getDisplayHeight(),
      firstShown(video),
      input.computeDuration(),
    ])
    if (!(duration > shownFrom)) throw new SilenceCutError(`The ${which} clip is empty.`)
    const first = await steadyStart(video, shownFrom, duration)
    if (!audio && sound.any) {
      // Its sound can only be read the slow way (soundOf), if at all: said,
      // so a clip that comes out silent is never a mystery.
      report({ kind: 'check', phase: 'clip sound', message: `${file instanceof File ? file.name : which}: no sound track this phone can decode (${sound.codecs.join(', ')}) - read with the audio decoder instead` })
    }
    return { input, video, audio, hasSound: sound.any, file, width, height, first, duration }
  } catch (error) {
    input.dispose()
    throw error
  }
}

/** The whole of a clip, on its own timeline. */
export function wholeOf(clip: Clip): Range {
  return { start: clip.first, end: clip.duration }
}

/** A sample's audio, one array per channel - here and in render.ts. */
export function planesOf(sample: AudioSample): Float32Array[] {
  return Array.from({ length: sample.numberOfChannels }, (_, c) => {
    const plane = new Float32Array(sample.numberOfFrames)
    sample.copyTo(plane, { planeIndex: c, format: 'f32-planar' })
    return plane
  })
}

/** Clips whose sound the phone's video decoder couldn't decode: read the
 *  other way (soundOf) from then on. */
const unplayable = new WeakSet<Clip>()

/** A clip's whole sound read by the browser's own audio decoder (Web Audio),
 *  at `rate` - for when the video decoder's (WebCodecs) can't: the iPhone's
 *  failed on his video before ("InternalAudioDecoderCocoa decoding failed")
 *  and it went silent (2026-11-04); Safari's audio decoder reads the same
 *  file. Null when that can't either. Once per clip and rate. */
const decoded = new WeakMap<Clip, Map<number, Promise<AudioBuffer | null>>>()
export function soundOf(clip: Clip, rate: number): Promise<AudioBuffer | null> {
  let byRate = decoded.get(clip)
  if (!byRate) decoded.set(clip, (byRate = new Map()))
  let buffer = byRate.get(rate)
  if (!buffer) {
    buffer = (async () => {
      if (!clip.file || typeof OfflineAudioContext === 'undefined') return null
      try {
        const context = new OfflineAudioContext(2, 1, rate)
        return await context.decodeAudioData(await clip.file.arrayBuffer())
      } catch (error) {
        console.warn("A clip's sound couldn't be read either way:", error)
        report({ kind: 'fallback', phase: 'clip sound', message: `${clip.file instanceof File ? clip.file.name : 'a clip'} (${Math.round((clip.file?.size ?? 0) / 1e6)} MB): its sound couldn't be read either way, so it plays silent - ${error instanceof Error ? error.message : String(error)}` })
        return null
      }
    })()
    byRate.set(rate, buffer)
  }
  return buffer
}

/** The sound of `ranges` of a clip at `rate` with `channels` channels, each
 *  range exactly as long as its picture - silence where the clip has no
 *  sound, or where the phone can't decode it. His report (2026-11-03,
 *  "InternalAudioDecoderCocoa decoding failed"): the iPhone's audio decoder
 *  gave up on a clip joined on, and the whole look fell back to the plain
 *  cut. A clip whose sound won't decode now plays silent instead; its
 *  picture and everything else is made as usual. */
export async function eachSound(
  clip: Clip,
  ranges: Range[],
  rate: number,
  channels: number,
  visit: (planes: Float32Array[]) => Promise<void> | void,
): Promise<void> {
  for (const range of ranges) {
    const needed = Math.round((range.end - range.start) * rate)
    let given = 0
    if (clip.audio && !unplayable.has(clip)) {
      const resampler = new Resampler(await clip.audio.getSampleRate(), rate)
      const samples = new AudioSampleSink(clip.audio).samples(range.start, range.end)[Symbol.asyncIterator]()
      try {
        while (given < needed) {
          let next: IteratorResult<AudioSample>
          try {
            next = await samples.next()
          } catch (error) {
            unplayable.add(clip)
            console.warn("A clip's sound couldn't be decoded by the video decoder; read another way:", error)
            report({ kind: 'fallback', phase: 'clip sound', message: `${error instanceof Error ? error.message : String(error)} - read with the audio decoder instead` })
            break
          }
          if (next.done) break
          const sample = next.value
          // Sound that starts after the picture - a screen recording's often
          // does - is placed where it belongs, silence before it, rather
          // than pulled forward to the first frame.
          const due = Math.min(needed, Math.round((Math.max(sample.timestamp, range.start) - range.start) * rate))
          while (given < due) {
            const length = Math.min(Math.round(rate / 10), due - given)
            await visit(Array.from({ length: channels }, () => new Float32Array(length)))
            given += length
          }
          const sampleRate = sample.sampleRate
          const from = Math.max(0, Math.round((range.start - sample.timestamp) * sampleRate))
          const to = Math.min(sample.numberOfFrames, Math.round((range.end - sample.timestamp) * sampleRate))
          const planes = to > from ? planesOf(sample).map((p) => p.subarray(from, to)) : null
          sample.close()
          if (!planes) continue
          let out = resampler.push(fitChannels(planes, channels))
          if (given + out[0].length > needed) out = out.map((p) => p.subarray(0, needed - given))
          if (out[0].length > 0) {
            await visit(out)
            given += out[0].length
          }
        }
      } finally {
        await samples.return?.().catch(() => {})
      }
    }
    // The video decoder couldn't (or the track can't be read that way): the
    // browser's audio decoder, from where it got to.
    if (given < needed && clip.hasSound && (unplayable.has(clip) || !clip.audio)) {
      const buffer = await soundOf(clip, rate)
      if (buffer) {
        const planes = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
        let at = Math.round(range.start * rate) + given
        while (given < needed && at < buffer.length) {
          const length = Math.min(Math.round(rate / 10), needed - given, buffer.length - at)
          await visit(fitChannels(planes.map((p) => p.slice(at, at + length)), channels))
          given += length
          at += length
        }
      }
    }
    while (given < needed) {
      const length = Math.min(Math.round(rate / 10), needed - given)
      await visit(Array.from({ length: channels }, () => new Float32Array(length)))
      given += length
    }
  }
}

/** Runs `attempt` - one pass over a clip's frames from `from` on, with a
 *  decoder opened for it - and runs it again each time the phone's decoder
 *  gives up partway (decoderGaveUp: "Decoder failure", or frames that stop
 *  coming with no error, StoppedEarly), from the last frame written, up to
 *  `maxRecoveries` times; past that the failure is passed on, a stall as
 *  stalledProblem. Taken away because the page went to the background (iOS
 *  does that) is not the video's fault: it waits for the page to be in front
 *  and is not counted. Anything else fails the render as it came
 *  (asRenderError). `letGo` disposes the decoder of the attempt that failed,
 *  before the next one opens. Returns how many times it recovered, with
 *  `recovered` - recoveries already spent on this video - counted in, so one
 *  count covers a video made of several clips. The loop render.ts runs for
 *  his own video, written down once for the clips (writeWhole,
 *  reactionRender). */
export async function withDecoderRecovery(
  attempt: (from: number) => Promise<void>,
  {
    start,
    lastWritten,
    letGo,
    maxRecoveries,
    recovered = 0,
  }: {
    /** Where the pass starts, on the clip's own timeline. */
    start: number
    /** The last frame written so far, on the clip's timeline; -Infinity for none. */
    lastWritten: () => number
    letGo: () => Promise<void>
    maxRecoveries: number
    recovered?: number
  },
): Promise<number> {
  let from = start
  for (;;) {
    try {
      await attempt(from)
      return recovered
    } catch (error) {
      if (!decoderGaveUp(error)) throw asRenderError(error)
      await letGo()
      if (document.visibilityState !== 'visible') await visibleAgain()
      else {
        if (recovered >= maxRecoveries) throw error instanceof StoppedEarly ? stalledProblem(error.at) : error
        recovered++
        // A breath for the phone, then a fresh decoder from where this one
        // stopped.
        await pause(500)
      }
      from = Math.max(start, lastWritten())
    }
  }
}

/** Writes a whole clip into a video being made, from `at` on its timeline:
 *  every frame through `onFrame` (which draws and adds it; the sample is
 *  closed after), its sound at `rate` and `channels` through `onSound`,
 *  exactly as long as its picture. The phone's decoder giving up partway is
 *  picked up again from the last frame, as the render does for his own
 *  video. Returns where the clip ends. */
/** A first frame this much after a clip's start is late (a frame and a half at 30 fps). */
const LATE_FIRST = 0.05

export async function writeWhole(
  clip: Clip,
  at: number,
  {
    rate,
    channels,
    videoClock,
    audioClock,
    maxRecoveries,
    onFrame,
    onSound,
    window,
    speed,
    skip,
  }: {
    rate: number
    channels: number
    videoClock: (timestamp: number) => number
    audioClock: (timestamp: number, duration: number) => number
    maxRecoveries: number
    onFrame: (sample: VideoSample, timestamp: number) => Promise<void>
    /** The clip's own sound; absent when the video's sound is laid over
     *  it whole (a batch's music), so the clip's is never read. */
    onSound?: (planes: Float32Array[], timestamp: number) => Promise<void>
    /** Only this part of the clip (a batch step's few seconds); all of it
     *  when absent. */
    window?: Range
    /** Played this much faster (a Trial reel copy, his ask 2026-11-15: "maybe
     *  speed it up a little bit"): its frames land sooner, its sound is
     *  stretched with its pitch kept (timeStretch.ts). 1 when absent. */
    speed?: number
    /** A piece left out of the middle, on the clip's own clock (a Trial reel
     *  copy's micro cut, his ask 2026-11-17): what follows plays on straight
     *  after what came before it. */
    skip?: Range
  },
): Promise<number> {
  const sp = speed && speed > 0 ? speed : 1
  const all = wholeOf(clip)
  const whole = window ? { start: Math.max(all.start, window.start), end: Math.min(all.end, window.end) } : all
  const gap = skip && skip.start > whole.start && skip.end < whole.end && skip.end > skip.start ? skip : null
  const gapLength = gap ? gap.end - gap.start : 0
  const spans = gap ? [{ start: whole.start, end: gap.start }, { start: gap.end, end: whole.end }] : [whole]
  const packets = new EncodedPacketSink(clip.video)
  // Where the clip's own picture ends - its sound may run on past it.
  const pictureEnd = Promise.resolve()
    .then(() => clip.video.computeDuration())
    .catch(() => Infinity)
  const keyAt = async (t: number) => (await packets.getKeyPacket(t, { verifyKeyPackets: true }))?.timestamp ?? -Infinity
  let videoEnd = at
  let audioEnd = at
  let written = 0
  await Promise.all([
    (async () => {
      let done = -Infinity
      // Where the clip's time 0 is: its start - or, under music (a batch),
      // its first frame when that only comes later, so the video plays from
      // it instead of freezing on it until it is due.
      let origin: number | null = null
      let frames = null as RangeReader<VideoSample> | null
      const letGo = async () => {
        await frames?.dispose().catch(() => {})
      }
      try {
        await withDecoderRecovery(
          async (from) => {
            frames = new RangeReader(inTimestampOrder(new VideoSampleSink(clip.video).samples(from, whole.end)))
            let seen = -Infinity
            for await (const sample of frames.range(from, whole.end, await keyAt(from))) {
              seen = Math.max(seen, sample.timestamp)
              if (sample.timestamp <= done) {
                sample.close()
                continue
              }
              // In the piece left out: never shown.
              if (gap && sample.timestamp >= gap.start && sample.timestamp < gap.end) {
                done = sample.timestamp
                sample.close()
                continue
              }
              origin ??= !onSound && sample.timestamp - whole.start > LATE_FIRST ? sample.timestamp : whole.start
              const after = gap && sample.timestamp >= gap.end ? gapLength : 0
              const timestamp = videoClock(at + Math.max(0, sample.timestamp - origin - after) / sp)
              const sourceTime = sample.timestamp
              const sourceDuration = sample.duration
              try {
                await onFrame(sample, timestamp)
              } finally {
                sample.close()
              }
              // Marked done only once it is written, so a frame the encoder
              // refused is tried again rather than skipped.
              videoEnd = timestamp + sourceDuration / sp
              done = sourceTime
            }
            // The frames ran out before the clip's end, with no error: the
            // decoder stopped - never held frozen, picked up again.
            if (stoppedEarly(seen, from, whole.end, await pictureEnd)) throw new StoppedEarly(Math.max(seen, from))
          },
          { start: whole.start, lastWritten: () => done, letGo, maxRecoveries },
        )
      } finally {
        await letGo()
      }
    })(),
    onSound
      ? (async () => {
          const write = async (planes: Float32Array[]) => {
            const length = planes[0].length
            const timestamp = audioClock(at + written / rate, length / rate)
            written += length
            audioEnd = timestamp + length / rate
            await onSound(planes, timestamp)
          }
          if (sp === 1) return eachSound(clip, spans, rate, channels, write)
          // Faster: the sound read whole, stretched once, then written in
          // pieces on the video's clock.
          const read: Float32Array[][] = []
          await eachSound(clip, spans, rate, channels, async (planes) => void read.push(planes.map((p) => p.slice())))
          if (read.length === 0) return
          const stretched = stretch(joinPieces(read), rate, sp)
          const step = Math.round(rate / 10)
          for (let from = 0; from < (stretched[0]?.length ?? 0); from += step) await write(stretched.map((p) => p.subarray(from, from + step)))
        })()
      : null,
  ])
  if (!onSound) return videoEnd
  // The last frame usually runs a little past the cut (up to a frame), past
  // where the sound stops: the sound is filled up to it, so the next clip's
  // sound follows on with no hole. In a batch the music is the sound, and it
  // dropped out for that moment at every change of clip - a pop each time.
  const short = Math.round((videoEnd - audioEnd) * rate)
  if (short > 0) {
    const timestamp = audioClock(audioEnd, short / rate)
    audioEnd = timestamp + short / rate
    await onSound(Array.from({ length: channels }, () => new Float32Array(short)), timestamp)
  }
  return Math.max(videoEnd, audioEnd)
}

/** Sound read in pieces, as one run per channel. */
function joinPieces(pieces: readonly Float32Array[][]): Float32Array[] {
  const channels = pieces[0]?.length ?? 0
  const length = pieces.reduce((n, p) => n + (p[0]?.length ?? 0), 0)
  return Array.from({ length: channels }, (_, c) => {
    const plane = new Float32Array(length)
    let at = 0
    for (const piece of pieces) {
      plane.set(piece[c] ?? piece[0], at)
      at += piece[0].length
    }
    return plane
  })
}
