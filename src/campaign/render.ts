// Cuts the pauses out AND puts the campaign's look on, in one pass: one
// decode, one encode, one file.
//
// This is a sibling of renderCut in media/silenceCut.ts, not a change to it.
// The plain cutter works and stays exactly as it is; this borrows its parts
// (the one-decoder range reader, the forward-only clocks, the streamed output)
// and walks the kept ranges the same way. What differs:
//
//   - every frame is drawn onto a canvas, because that is how the headline
//     and logo get onto it. The canvas is at most 1080×1920 - TikTok plays
//     nothing bigger, and a 4K canvas is four times the memory. It also means
//     HDR footage comes out as ordinary colour, which is the plain cutter's
//     own fallback and what TikTok shows anyway.
//   - the sounds are mixed into the audio as it goes past.
//   - the voice is made louder and clearer on the way (voice.ts), measured
//     first from the kept audio alone.
//   - his background music goes under the voice, set by the voice's
//     loudness and dipping while he talks (music.ts).
//   - moments he said the brand's name are placed with each range's real
//     shift, not its nominal length; see timeline.ts.
//   - the angle's effects move the frame (zooms at cuts, the hook push-in,
//     the brand punch) before the headline and logo go on top, steady; see
//     effects.ts.
//   - a clip can be joined on before and after him (clips.ts): whole, filling
//     the frame, nothing drawn over it, its sound set to his voice's level.
//     Everything of his own - the headline, the start sounds, the hook
//     push-in - starts when he comes on, so the clip before plays clean.

import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  CanvasSink,
  EncodedPacketSink,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_MEDIUM,
  VideoSample,
  VideoSampleSink,
  VideoSampleSource,
  type WrappedCanvas,
} from 'mediabunny'

import { throttled } from '../media/audio'
import { SilenceCutError, UNREADABLE_FORMAT } from '../media/errors'
import { contiguousAudio, forwardOnly } from '../media/forwardOnly'
import { createOutputSink } from '../media/outputSink'
import { RangeReader, inTimestampOrder } from '../media/rangeReader'
import { audioConversionFor, isSilenceCutSupported } from '../media/silenceCut'
import type { Range } from '../media/silenceMath'
import { frameSlots, keptLength, partLength, speedOf } from './cuts'
import { stretch } from './timeStretch'
import type { VideoLook } from './look'
import { CAPTION_LEAD, captionAt, drawStyledCaption, captionRanges, type CaptionSpot, type CaptionSize, type CaptionStyle, type CaptionWord, PHRASE_HOLD_SEC } from './captions'
import { decoderGaveUp, eachSound, firstShown, openClip, pause, planesOf, visibleAgain, wholeOf, writeWhole, type Clip } from './clipParts'
import { MAX_RECOVERIES, StoppedEarly, asRenderError, stalledProblem, stoppedEarly } from '../media/recovery'
import { traceRead, traceStart, traceStep, traceWritten } from './renderTrace'
import type { ClipPlace } from './clips'
import { framingAt, logoPop, placeFrame, planMotion } from './effects'
import { ColourCheck } from './colourCheck'
import { VoiceJoin, cutEdges, fadeAtCuts, insidePart, nearCut, type JoinedBlock } from './cutFades'
import { headlineFontReady } from './headlineFont'
import { framedSize, landscapeMode, planFrame } from './framing916'
import { bandsIn } from './blackBands'
import { TOGETHER_SEC, cameUpTogether, drawHeadline, drawLogo, drawPoppedLogo, layoutHeadline, layoutLogo, sideBySide, type LogoLayout } from './overlay'
import type { HeadlinePlace, HeadlineStyle, LogoPosition } from './look'
import { dbToGain, mixInto, musicProblem, prepareMusic, prepareSound, type PlacedSound, type PreparedSound } from './sounds'
import { MomentPlacer, inWindow } from './timeline'
import { MusicBed, musicGain, trackLoudness, type MusicLevel } from './music'
import { MusicFreeCopy } from './musicFree'
import { liftMusic, soloMusicGain } from './montageRender'
import { cover } from './reaction'
import { Voice, measureLoudness, type WalkAudio } from './voice'
import { frameRateOf, makeSize, videoQuality } from './quality'
import { PopFrames, drawPop, occurrencesOf, popAt, popLayout, type PopLayout, type PopPosition } from './popVideo'
import { report as reportProblem } from '../report'
import { formatOf, type EmphasisStyle, type Storyboard } from '../../supabase/functions/postiz/motion.ts'
import { behindAt, type Kinetic } from './motion/glass'
import { LiveCutout } from './motion/liveCutout'
import { makeSound, type MotionSound } from './motion/sfx'
import { captionPositionAt, drawMotion, faceDropAt, fillBehindFace } from './motion/draw'
import { MotionTrack, cutTiming } from './motion/track'

/** A pop-up clip's frames from its own start, timed from 0. */
async function* fromStart(sink: CanvasSink, first: number, seconds: number): AsyncGenerator<WrappedCanvas> {
  for await (const frame of sink.canvases(first, first + seconds)) yield { ...frame, timestamp: frame.timestamp - first }
}

/** The most a quiet clip is lifted to meet his voice: more only brings up
 *  its hiss. */
const CLIP_MAX_LIFT_DB = 12

/** A sped-up or slowed-down part's sound goes to the joiner in blocks this long. */
const STRETCHED_BLOCK = 4096

/** A part's sound, read in pieces, as one run per channel. */
function joinPlanes(pieces: readonly Float32Array[][]): Float32Array[] {
  const channels = pieces[0]?.length ?? 0
  const length = pieces.reduce((n, p) => n + (p[0]?.length ?? 0), 0)
  return Array.from({ length: channels }, (_, c) => {
    const plane = new Float32Array(length)
    let at = 0
    for (const piece of pieces) {
      plane.set(piece[c], at)
      at += piece[c].length
    }
    return plane
  })
}

export interface CampaignRenderInput {
  keep: Range[]
  /** Fix sync (lipSync.ts): seconds the recording's picture runs behind his
   *  voice - each frame is taken this much later, so his lips meet his
   *  words. The cut, captions and sound stay on his voice's clock. 0: as
   *  filmed. */
  pictureLag?: number
  look: VideoLook
  /** The headline for this video - the look's, or what he changed it to for
   *  this batch. Empty for none. */
  headlineText: string
  /** When the logo's words were said, on the raw video's timeline. */
  logoMoments: number[]
  /** Per sound in look.sounds, when it plays on the raw video's timeline.
   *  Start sounds are not listed here; they play at 0:00 of the output. */
  soundMoments: number[][]
  /** When the brand was said, for the brand punch-in. Empty when it is off. */
  brandMoments: number[]
  /** Per picture in look.pictures, when its words were said. */
  pictureMoments: number[][]
  /** The bank's pictures that were mentioned, and when. Shown in the
   *  angle's bank placement, one at a time. */
  bankCues: { image: Blob; position?: LogoPosition; moments: number[] }[]
  /** Makes this video's variations its own; the same seed moves the same
   *  way. */
  seed: string
  /** A second go after the phone's decoder gave up: no zooms, the heaviest
   *  thing drawn, so the phone has less to do. Headline, logo, pictures and
   *  sounds are all still there. */
  gentle?: boolean
  /** One word at a time, as he checked them. None when captions are off. */
  captions?: CaptionWord[]
  /** Where the captions sit on the frame; usual when not given. */
  captionPosition?: CaptionSpot
  /** How big the captions are. */
  captionSize?: CaptionSize
  /** One word at a time, or the phrase with the spoken word lit. */
  captionStyle?: CaptionStyle
  /** Make it 9:16 even when the Wide clips setting is Off. */
  forceVertical?: boolean
  /** Makes the voice louder and clearer; see voice.ts. */
  voice?: boolean
  /** A track to play under the voice; see music.ts. */
  music?: { audio: Blob; level: MusicLevel } | null
  /** A reaction - no talking (noTalk.ts): its own sound is muted and the
   *  music is the only sound, the whole video long, at the level a batch
   *  song plays (his ask, 2026-11-11: "the music should take up 100% ...
   *  mute the clip and just do the music ... at a normal volume"). */
  musicOnly?: boolean
  /** Videos joined on whole, before him and after him. */
  clips?: Partial<Record<ClipPlace, Blob | null>> & { muted?: ClipPlace[] }
  /** Videos played whole in the middle of him, each after kept part `after`
   *  (cueClips.ts splits the cut so each lands between two parts). */
  inserts?: { after: number; file: Blob }[]
  /** Bank videos that pop up over him when their words are said, muted,
   *  each playing to its end - see popVideo.ts. */
  pops?: {
    clips: { file: Blob; seconds: number; width: number; height: number; moments: number[] }[]
    sizePct: number
    position: PopPosition
    /** Shown as they are, no pop-in. */
    still?: boolean
  }
  /** Words he put on in the edit screen: each laid out as a headline where
   *  he left it, up from `at` (on the raw video) for `seconds`. */
  texts?: { headline: { text: string; style: HeadlineStyle; position: 'middle'; size: 'medium'; place: HeadlinePlace }; at: number; seconds: number }[]
  /** Videos he put over himself in the edit screen: muted, each in its box
   *  (laid out as a picture is), from `at` for `seconds` or to its end. */
  overlays?: { file: Blob; at: number; seconds: number; position: LogoPosition; widthPct: number; center?: { x: number; y: number } }[]
  /** Sounds he put on in the edit screen's sound row (manualPictures
   *  SoundSource): a file (a song, a sound effect of his) or one of the
   *  Cutter's own effects, from `at` on the raw video for `seconds`, over his
   *  voice at `volumeDb`. One that can't be read is left out. */
  sounds?: { file: Blob | null; effect?: MotionSound; name: string; at: number; seconds: number; volumeDb: number }[]
  /** Motion graphics (More -> Motion graphics): the storyboard, and the
   *  words its numbers point at, on the raw video's timeline. While a scene
   *  is up his face moves down under the board (motion/draw.ts). */
  motion?: {
    board: Storyboard
    words: { start: number; end: number }[]
    /** The glass look: his words in its caption bar - in place of the
     *  captions (motion/glass.ts). */
    kinetic?: { words: { text: string; start: number; end: number }[]; phrases: [number, number][]; styles: (EmphasisStyle | null)[]; centerY?: number; scale?: number }
    /** Its sound effects (motion/sfx.ts): each of his effects (`file`, from
     *  the music bank's Sound effects), when it plays on the raw video's
     *  timeline, and how loud. One without a file isn't played - the Cutter's
     *  own made-up sounds are gone (his ask, 2026-11-11). */
    sounds?: { name: MotionSound; moments: number[]; volumeDb: number; file?: Blob }[]
  }
}

export interface CampaignRenderResult {
  blob: Blob
  storedAs: string | null
  /** Its sound without the music, when it has music (musicFree.ts). */
  voiceOnly?: Blob
  /** When the logo actually came up in the finished video, in seconds. */
  logoAt: number[]
  /** When each picture came up, in seconds, in look.pictures order. */
  picturesAt: number[][]
  /** When a bank picture came up, in seconds. */
  bankAt: number[]
  /** How many times the phone's decoder gave up partway and a fresh one
   *  carried on from the last frame written. */
  recovered: number
  /** How long the clips joined on came out, and any that couldn't be read
   *  and were left out. */
  clips: { beforeSec: number; afterSec: number; leftOut: ClipPlace[]; middleSec: number; middleLeftOut: number }
  /** When a pop-up video came up, in seconds. */
  popsAt: number[]
  /** Pop-up videos that couldn't be played here and were left out. */
  popsLeftOut: number
  /** Videos he put on that couldn't be played here and were left out. */
  overlaysLeftOut: number
  /** Why the music was left off, when it had to be. */
  musicFailed?: string
}

/** A part's picture running past its sound by more than this means some of
 *  his voice never came from the decoder (a frame and the cut's overlap are
 *  the most it ever runs on). */
const SOUND_SHORT_SEC = 0.25

export async function renderCampaignCut(
  file: Blob,
  {
    keep,
    look,
    headlineText,
    logoMoments,
    soundMoments,
    brandMoments,
    pictureMoments,
    bankCues,
    seed,
    gentle,
    captions = [],
    captionPosition = 'usual',
    captionSize = 'normal',
    captionStyle = 'word',
    forceVertical = false,
    voice: boostVoice = false,
    music = null,
    musicOnly = false,
    clips: joining = {},
    inserts = [],
    pops,
    texts: handTexts = [],
    overlays: handVideos = [],
    sounds: handSounds = [],
    motion: graphics,
    pictureLag = 0,
  }: CampaignRenderInput,
  onProgress?: (fraction: number) => void,
): Promise<CampaignRenderResult> {
  if (!(await isSilenceCutSupported())) {
    throw new SilenceCutError(
      "This browser can't cut video yet. Update to the newest iOS/Safari, or use the Mac version.",
    )
  }

  const report = throttled(onProgress)
  traceStart()
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  traceStep('opening where the video is written')
  const sink = await createOutputSink()
  traceStep('reading the video')
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  // The sound without the music, kept beside a video that has music.
  let musicFree: MusicFreeCopy | null = null
  let videoFrames: RangeReader<VideoSample> | null = null
  let audioFrames: RangeReader<AudioSample> | null = null
  let logoImage: ImageBitmap | null = null
  const pictureImages: ImageBitmap[] = []
  const bankImages: ImageBitmap[] = []
  const joined: Clip[] = []
  const popInputs: Input[] = []
  let popPlayer: PopFrames<WrappedCanvas> | null = null
  /** Cuts him out of the frames where a glass card sits behind him. */
  let cutout: LiveCutout | null = null
  let overlayPlayer: PopFrames<WrappedCanvas> | null = null

  try {
    const [videoTrack, audioTrack] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()])
    if (!videoTrack) throw new SilenceCutError('No video track found in this file.')
    if (!audioTrack) throw new SilenceCutError('This video has no sound, so there is nothing to detect silence from.')
    const [videoReadable, audioReadable] = await Promise.all([videoTrack.canDecode(), audioTrack.canDecode()])
    if (!videoReadable || !audioReadable) throw new SilenceCutError(UNREADABLE_FORMAT)

    const [displayWidth, displayHeight, sampleRate, channels] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      audioTrack.getSampleRate(),
      audioTrack.getNumberOfChannels(),
    ])
    const videoPackets = new EncodedPacketSink(videoTrack)
    const audioPackets = new EncodedPacketSink(audioTrack)
    const keyAt = async (packets: EncodedPacketSink, timestamp: number) =>
      (await packets.getKeyPacket(timestamp, { verifyKeyPackets: true }))?.timestamp ?? -Infinity
    const spanStart = keep[0].start
    const spanEnd = keep[keep.length - 1].end

    // Everything that can fail on the look's own files fails here, before a
    // single frame is written.
    if (look.logo.image) {
      try {
        logoImage = await createImageBitmap(look.logo.image)
      } catch {
        throw new SilenceCutError("The campaign's logo image couldn't be opened. Pick it again in the campaign's setup.")
      }
    }
    for (const [i, picture] of look.pictures.entries()) {
      try {
        pictureImages.push(await createImageBitmap(picture.image))
      } catch {
        throw new SilenceCutError(`Picture ${i + 1} couldn't be opened. Pick it again in the angle's setup.`)
      }
    }
    for (const cue of bankCues) {
      try {
        bankImages.push(await createImageBitmap(cue.image))
      } catch {
        throw new SilenceCutError("A picture from the bank couldn't be opened. Replace it in the picture bank.")
      }
    }
    const prepared: PreparedSound[] = []
    for (const sound of look.sounds) {
      try {
        prepared.push(await prepareSound(sound.source, sampleRate))
      } catch (error) {
        throw new SilenceCutError(error instanceof Error ? `${error.message[0].toUpperCase()}${error.message.slice(1)}.` : String(error))
      }
    }
    // His own sounds (the edit screen's sound row): only as much of each as
    // plays, ended with a short fade so a song cut off doesn't click.
    const ownSounds: { prepared: PreparedSound; placer: MomentPlacer; gain: number }[] = []
    for (const sound of handSounds) {
      try {
        const channels = sound.effect
          ? [makeSound(sound.effect, sampleRate)]
          : sound.file
            ? (await prepareMusic(sound.file, sound.name, sound.seconds, sampleRate)).channels
            : null
        if (!channels) continue
        ownSounds.push({ prepared: { channels: playedFor(channels, sound.seconds, sampleRate) }, placer: new MomentPlacer([sound.at], keep), gain: dbToGain(sound.volumeDb) })
      } catch (error) {
        reportProblem({ kind: 'fallback', phase: 'sound put on by hand', message: error instanceof Error ? error.message : String(error) })
      }
    }
    // Motion graphics' sound effects: his own files, each made as loud at its
    // peak as the others, then set under his voice.
    const motionPrepared: { prepared: PreparedSound; moments: number[]; gain: number }[] = []
    for (const sound of graphics?.sounds ?? []) {
      if (!sound.file) continue
      try {
        const { channels } = await prepareMusic(sound.file, sound.name, 4, sampleRate)
        let peak = 0
        for (const c of channels) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]))
        if (peak <= 0) continue
        motionPrepared.push({ prepared: { channels: playedFor(channels, 4, sampleRate) }, moments: sound.moments, gain: dbToGain(sound.volumeDb) / peak })
      } catch (error) {
        reportProblem({ kind: 'fallback', phase: 'motion sound effect', message: error instanceof Error ? error.message : String(error) })
      }
    }
    // The clips joined on are opened here too - but one that can't be read
    // is left out, never the reason the video isn't made.
    const leftOut: ClipPlace[] = []
    const openJoined = async (place: ClipPlace): Promise<Clip | null> => {
      const file = joining[place]
      if (!file) return null
      try {
        const clip = await openClip(file, `video ${place}`)
        joined.push(clip)
        return clip
      } catch (error) {
        console.warn(`The video ${place} couldn't be read, so it is left out:`, error)
        leftOut.push(place)
        return null
      }
    }
    const beforeClip = await openJoined('before')
    const afterClip = await openJoined('after')
    const beforeSec = beforeClip ? beforeClip.duration - beforeClip.first : 0
    const afterSec = afterClip ? afterClip.duration - afterClip.first : 0
    // The videos in the middle, the same way: one that can't be read is left out.
    let middleLeftOut = 0
    const middle: { after: number; clip: Clip }[] = []
    for (const insert of inserts) {
      try {
        const clip = await openClip(insert.file, 'video in the middle')
        joined.push(clip)
        middle.push({ after: insert.after, clip })
      } catch (error) {
        console.warn("A video in the middle couldn't be read, so it is left out:", error)
        middleLeftOut++
      }
    }
    const middleSec = middle.reduce((sum, m) => sum + (m.clip.duration - m.clip.first), 0)
    const keptSec = keptLength(keep)
    const allSec = beforeSec + keptSec + middleSec + afterSec

    // The voice is measured on exactly the audio the video will have, read
    // through once or twice more - a second or two, audio only - so it lands
    // at the same loudness whatever the take. If that goes wrong the video is
    // still made, just as it was recorded.
    const walkKeptAudio: WalkAudio = async (visit) => {
      const reader = new RangeReader(inTimestampOrder(new AudioSampleSink(audioTrack).samples(spanStart, spanEnd)))
      try {
        for (const { start, end } of keep) {
          for await (const sample of reader.range(start, end, await keyAt(audioPackets, start))) {
            visit(planesOf(sample))
            sample.close()
          }
        }
      } finally {
        await reader.dispose().catch(() => {})
      }
    }
    let voice: Voice | null = null
    traceStep('measuring the voice')
    if (boostVoice && !musicOnly) {
      try {
        voice = await Voice.measure(sampleRate, channels, walkKeptAudio)
      } catch (error) {
        console.warn('The voice could not be measured, so it is left as recorded:', error)
        voice = null
      }
    }

    // The music, set under the voice as it will sound: where the boost lands
    // it, or as recorded. A track that can't be read leaves the video
    // without music rather than without a video.
    // The kept audio's loudness, measured once however many things ask.
    let keptLufsPromise: Promise<number> | null = null
    const keptLufs = () => (keptLufsPromise ??= voice ? Promise.resolve(voice.lufs) : measureLoudness(sampleRate, channels, walkKeptAudio))
    let bed: MusicBed | null = null
    let musicFailed: string | undefined
    traceStep('the music')
    if (music) {
      try {
        // Only as much of the track as the video uses is decoded (sounds.ts).
        const channelsNeeded = (await prepareMusic(music.audio, 'music', allSec, sampleRate)).channels
        const trackLufs = trackLoudness(channelsNeeded, sampleRate)
        if (musicOnly) {
          // Nothing else is heard: the song set to where a batch song plays,
          // up or down, under a limiter, and never dipped.
          const lift = soloMusicGain(trackLufs)
          if (lift > 0) {
            liftMusic(channelsNeeded, lift, sampleRate)
            bed = new MusicBed(channelsNeeded, sampleRate, Math.round(allSec * sampleRate), 1, Infinity, true)
          } else musicFailed = 'the track is silent'
        } else {
          const voiceLufs = await keptLufs()
          const gain = musicGain(trackLufs, voiceLufs, music.level)
          if (gain > 0) bed = new MusicBed(channelsNeeded, sampleRate, Math.round(allSec * sampleRate), gain, voiceLufs, false)
          else musicFailed = Number.isFinite(trackLufs) ? "the voice couldn't be measured" : 'the track is silent'
        }
      } catch (error) {
        console.warn('The music could not be added, so the video is made without it:', error)
        reportProblem({ kind: 'fallback', phase: 'music', message: musicProblem(error, music.audio) })
        musicFailed = error instanceof Error ? error.message : String(error)
        bed = null
      }
    }
    if (bed) musicFree = new MusicFreeCopy(sampleRate, channels, voice !== null)

    // A clip's own sound, set to where his voice sits, so the video doesn't
    // jump in loudness at the join. Left as it is if it can't be measured.
    let voiceLevel: number | null = null
    const levelFor = async (clip: Clip | null): Promise<number> => {
      if (!clip?.audio) return 1
      try {
        const clipLufs = await measureLoudness(sampleRate, channels, (visit) =>
          eachSound(clip, [wholeOf(clip)], sampleRate, channels, visit),
        )
        voiceLevel ??= await keptLufs()
        if (!Number.isFinite(clipLufs) || !Number.isFinite(voiceLevel)) return 1
        return dbToGain(Math.min(CLIP_MAX_LIFT_DB, voiceLevel - clipLufs))
      } catch (error) {
        console.warn('A clip could not be measured, so its sound is left as recorded:', error)
        return 1
      }
    }
    traceStep('the clips joined on')
    const beforeGain = joining.muted?.includes('before') ? 0 : await levelFor(beforeClip)
    const afterGain = joining.muted?.includes('after') ? 0 : await levelFor(afterClip)
    const middleGains: number[] = []
    for (const m of middle) middleGains.push(await levelFor(m.clip))

    // A wide clip (Meta glasses) becomes 9:16; one already 9:16 is untouched.
    const mode = forceVertical && landscapeMode() === 'off' ? 'fit' : landscapeMode()
    // 1080p at its own frame rate, at a bitrate to match (quality.ts).
    const fps = await frameRateOf(videoTrack)
    const { width, height } = makeSize((maxShort) => framedSize(displayWidth, displayHeight, mode, maxShort))
    const framePlan = planFrame(displayWidth, displayHeight, width, height, mode)
    // An upright recording with black bands already made into it (a wide
    // video put in 9:16) is drawn as it is - no zoom, which would crop it
    // (his ask, 2026-11-13). Told from its first frames that show anything.
    let banded: boolean | null = framePlan.whole ? true : null
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SilenceCutError("This browser couldn't prepare a canvas to draw the headline on.")
    // Measured in TikTok Sans, so it has to be here before the lines are laid out.
    traceStep('the headline font')
    await headlineFontReady()
    const headline = layoutHeadline(ctx, width, height, { ...look.headline, text: headlineText })
    const logo = logoImage ? layoutLogo(width, height, logoImage, look.logo) : null
    const pictures = look.pictures.map((picture, i) => ({
      picture,
      image: pictureImages[i],
      layout: layoutLogo(width, height, pictureImages[i], picture),
      placer: new MomentPlacer(pictureMoments[i] ?? [], keep),
    }))
    const bank = bankCues.map((cue, i) => ({
      image: bankImages[i],
      layout: layoutLogo(width, height, bankImages[i], cue.position ? { ...look.bankPlacement, position: cue.position } : look.bankPlacement),
      placer: new MomentPlacer(cue.moments, keep),
    }))
    // Pop-up videos: each read already shrunk to its box, so a 4K clip costs
    // no more than a small one. One that can't be read here is left out,
    // never the whole video.
    let popsLeftOut = 0
    traceStep('the pop-up videos')
    const popClips: { seconds: number; layout: PopLayout; placer: MomentPlacer; open: () => AsyncIterator<WrappedCanvas> }[] = []
    for (const clip of pops?.clips ?? []) {
      try {
        const popInput = new Input({ source: new BlobSource(clip.file), formats: ALL_FORMATS })
        popInputs.push(popInput)
        const track = await popInput.getPrimaryVideoTrack()
        if (!track || !(await track.canDecode())) throw new Error("this phone can't play it here")
        const first = await firstShown(track)
        const layout = popLayout(width, height, clip, pops!.sizePct, pops!.position)
        const sink = new CanvasSink(track, { width: layout.width, height: layout.height, fit: 'cover', poolSize: 3 })
        popClips.push({ seconds: clip.seconds, layout, placer: new MomentPlacer(clip.moments, keep), open: () => fromStart(sink, first, clip.seconds) })
      } catch (error) {
        popsLeftOut += clip.moments.length > 0 ? 1 : 0
        reportProblem({ kind: 'fallback', phase: 'pop-up video', message: error instanceof Error ? error.message : String(error) })
      }
    }
    if (popClips.length > 0) popPlayer = new PopFrames((i) => popClips[i].open())
    let popsOn = popClips.length > 0

    // His own words, laid out once, and his own videos over him - read
    // already shrunk to their box, one decoder for all of them, like the
    // pop-ups. One that can't be read here is left out, never the video.
    const texts = handTexts.flatMap((t) => {
      const layout = layoutHeadline(ctx, width, height, t.headline)
      return layout ? [{ layout, seconds: t.seconds, placer: new MomentPlacer([t.at], keep) }] : []
    })
    let overlaysLeftOut = 0
    if (handVideos.length > 0) traceStep('the videos put on by hand')
    const overlayClips: { seconds: number; layout: LogoLayout; placer: MomentPlacer; open: () => AsyncIterator<WrappedCanvas> }[] = []
    for (const clip of handVideos) {
      try {
        const clipInput = new Input({ source: new BlobSource(clip.file), formats: ALL_FORMATS })
        popInputs.push(clipInput)
        const track = await clipInput.getPrimaryVideoTrack()
        if (!track || !(await track.canDecode())) throw new Error("this phone can't play it here")
        const first = await firstShown(track)
        const [shownWidth, shownHeight, end] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.computeDuration()])
        const box = layoutLogo(width, height, { width: shownWidth, height: shownHeight }, clip)
        const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
        const layout = { x: Math.round(box.x), y: Math.round(box.y), width: even(box.width), height: even(box.height) }
        const seconds = Math.max(0.1, Math.min(clip.seconds, end - first))
        const sink = new CanvasSink(track, { width: layout.width, height: layout.height, fit: 'fill', poolSize: 3 })
        overlayClips.push({ seconds, layout, placer: new MomentPlacer([clip.at], keep), open: () => fromStart(sink, first, seconds) })
      } catch (error) {
        overlaysLeftOut++
        reportProblem({ kind: 'fallback', phase: 'video put on by hand', message: error instanceof Error ? error.message : String(error) })
      }
    }
    if (overlayClips.length > 0) overlayPlayer = new PopFrames((i) => overlayClips[i].open())
    let overlaysOn = overlayClips.length > 0

    traceStep('starting the encoder')
    // What the colour went through, sent once (colourCheck.ts).
    const colour = new ColourCheck()
    await colour.noteSource(videoTrack)
    const videoSource = new VideoSampleSource({
      codec: 'avc',
      quality: videoQuality(width, height, fps),
      onEncodedPacket: colour.onEncodedPacket,
    })
    const audioSource = new AudioSampleSource({
      codec: 'aac',
      quality: QUALITY_MEDIUM,
      ...(await audioConversionFor(audioTrack)),
    })
    // `draw` bakes the rotation into the pixels, so the track carries none.
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)
    await output.start()

    const logoPlacer = new MomentPlacer(logoMoments, keep)
    // Each word placed on the output's timeline with its range's real shift,
    // like the logo, so it pops on the frame the word is heard.
    // Highlight shows each word in its phrase; worked out once for the video.
    const captionPhrases = captionRanges(captions, captionStyle)
    const captionPlacer = new MomentPlacer(
      captions.map((w) => w.start),
      keep,
    )
    const brandPlacer = new MomentPlacer(brandMoments, keep)
    const motionTrack =
      graphics && (graphics.board.scenes.length + (graphics.board.hook ? 1 : 0) + (graphics.board.end ? 1 : 0) > 0 || graphics.kinetic) ? new MotionTrack(graphics.words, keep) : null
    if (graphics && formatOf(graphics.board) === 'glass' && graphics.board.scenes.some((s) => s.parts.some((p) => 'place' in p && p.place === 'behind'))) cutout = new LiveCutout()
    // The whole plan's timing, every word known, for when each graphic comes
    // and goes (the track's fills in as the render walks the parts).
    const motionPlanTiming = graphics ? cutTiming(graphics.words, keep) : null
    // The glass look's captions: his shown words placed like the captions.
    const kineticTrack = graphics?.kinetic ? new MotionTrack(graphics.kinetic.words, keep) : null
    const kinetic: Kinetic | undefined =
      graphics?.kinetic && kineticTrack
        ? {
            words: graphics.kinetic.words,
            phrases: graphics.kinetic.phrases,
            timing: kineticTrack.timing,
            styleOf: (i) => graphics.kinetic!.styles[i] ?? null,
            centerY: graphics.kinetic.centerY,
            scale: graphics.kinetic.scale,
          }
        : undefined
    const motion = planMotion(
      gentle ? { ...look.effects, cutPunch: 'off', hookPush: 'off', brandHit: 'off' } : look.effects,
      keep.map(partLength),
      seed,
      brandMoments.length,
    )
    const soundPlacers = look.sounds.map((sound, i) =>
      sound.trigger.kind === 'start' ? null : new MomentPlacer(soundMoments[i] ?? [], keep),
    )
    // Start sounds go in when he comes on; the rest are added range by range
    // as their moments are placed.
    const placed: PlacedSound[] = []
    const placeStartSounds = (at: number) =>
      look.sounds.forEach((sound, i) => {
        if (sound.trigger.kind === 'start') placed.push({ ...prepared[i], startFrame: Math.round(at * sampleRate), gain: dbToGain(sound.volumeDb) })
      })
    // Motion graphics' own sounds, placed with each part like the look's.
    const motionSounds = motionPrepared.map((sound) => ({
      prepared: sound.prepared,
      placer: new MomentPlacer(sound.moments, keep),
      gain: sound.gain,
    }))
    const placeSounds = (index: number, shift: number) => {
      for (const sound of [...motionSounds, ...ownSounds]) {
        const before = sound.placer.times.length
        sound.placer.enterRange(index, shift)
        for (const t of sound.placer.times.slice(before)) placed.push({ ...sound.prepared, startFrame: Math.round(t * sampleRate), gain: sound.gain })
      }
      soundPlacers.forEach((placer, i) => {
        if (!placer) return
        const before = placer.times.length
        placer.enterRange(index, shift)
        for (const t of placer.times.slice(before)) {
          placed.push({ ...prepared[i], startFrame: Math.round(t * sampleRate), gain: dbToGain(look.sounds[i].volumeDb) })
        }
      })
    }

    traceStep('making the frames')
    // Fix sync: the picture read `pictureLag` later and its frames
    // relabelled back onto his voice's clock (0: exactly as before).
    const pictureFrom = (from: number) =>
      new RangeReader(inTimestampOrder(relabelled(new VideoSampleSink(videoTrack).samples(from + pictureLag, spanEnd + pictureLag), -pictureLag)))
    const pictureKeyAt = async (t: number) => (await keyAt(videoPackets, t + pictureLag)) - pictureLag
    videoFrames = pictureFrom(spanStart)
    audioFrames = new RangeReader(inTimestampOrder(new AudioSampleSink(audioTrack).samples(spanStart, spanEnd)))
    // On an iPhone the video decoder can give up partway through a long 4K
    // video ("Decoder failure") - drawing every frame onto the canvas keeps
    // it far busier than the plain cutter does. Starting the whole video
    // again only walks into the same wall, so a fresh decoder picks up just
    // after the last frame written, and nothing already made is lost.
    let lastWritten = -Infinity
    let recovered = 0
    /** The same for his sound, and how far into the recording it was taken. */
    let soundRecovered = 0
    let soundTaken = -Infinity
    /** The worst part whose sound came short of its picture (SOUND_SHORT_SEC). */
    let soundShort = { by: 0, at: 0, part: 0 }
    // Where the video's own frames end: frames stopping before it are the
    // decoder having stopped (StoppedEarly), not the video.
    const [videoLength, audioLength] = await Promise.all([videoTrack.computeDuration(), audioTrack.computeDuration()])

    const total = allSec
    let doneSoFar = 0
    let cursor = 0
    // How far the file has run past the plan - a frame at every cut - so
    // the music's fade-out is timed against what is really left.
    let planDrift = 0
    const videoClock = forwardOnly()
    const audioClock = contiguousAudio()

    /** A clip joined on whole, from `at` on the finished video: its picture
     *  filling the frame with nothing over it, its sound levelled by `gain`
     *  with the music under it. Returns where it ends. */
    const writeClip = (clip: Clip, at: number, gain: number): Promise<number> => {
      const place = cover(clip.width, clip.height, width, height)
      // Its sound fades in and out over a few ms too, so it doesn't click
      // against him either side (cutFades.ts).
      const clipEnd = at + (clip.duration - clip.first)
      const clipEdges = { fadeIn: true, fadeOut: true }
      return writeWhole(clip, at, {
        rate: sampleRate,
        channels,
        videoClock,
        audioClock,
        maxRecoveries: MAX_RECOVERIES,
        onFrame: async (sample, timestamp) => {
          traceRead()
          report(timestamp / total)
          ctx.fillStyle = '#000'
          ctx.fillRect(0, 0, width, height)
          sample.draw(ctx, place.x, place.y, place.width, place.height)
          const frame = new VideoSample(canvas, { timestamp, duration: sample.duration })
          try {
            await videoSource.add(frame)
          } finally {
            frame.close()
          }
          traceWritten()
        },
        onSound: async (planes, timestamp) => {
          const length = planes[0].length
          const data = new Float32Array(length * channels)
          const out = planes.map((plane, c) => {
            const into = data.subarray(c * length, (c + 1) * length)
            for (let i = 0; i < length; i++) into[i] = plane[i] * gain
            return into
          })
          const firstFrame = Math.round(timestamp * sampleRate)
          if (nearCut(timestamp, length / sampleRate, at, clipEnd, clipEdges)) fadeAtCuts(out, timestamp, sampleRate, at, clipEnd, clipEdges)
          if (musicFree) {
            const dry = out.map((plane) => plane.slice())
            mixInto(dry, firstFrame, placed, !voice)
            await musicFree.add(dry, timestamp, sampleRate)
          }
          bed?.mixInto(out, firstFrame, allSec - (timestamp - planDrift))
          mixInto(out, firstFrame, placed, !voice)
          if (voice) voice.limit(out)
          else for (const plane of out) for (let i = 0; i < plane.length; i++) plane[i] = Math.max(-1, Math.min(1, plane[i]))
          const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels, sampleRate, timestamp })
          await audioSource.add(sample)
          sample.close()
        },
      })
    }

    if (beforeClip) {
      cursor = await writeClip(beforeClip, 0, beforeGain)
      doneSoFar = cursor
    }
    // Where he comes on: his headline, start sounds and hook push-in are
    // timed from here.
    const talkStart = cursor
    placeStartSounds(talkStart)
    // Which ends of each kept part are a cut, where his sound fades.
    const edges = cutEdges(keep, middle.map((m) => m.after))
    // His sound, cut to the sample at every part and overlapped a few ms at
    // each cut - never a hole or a dead moment (cutFades.ts VoiceJoin).
    const join = new VoiceJoin(sampleRate, channels)
    const writeVoice = async (block: JoinedBlock) => {
      const length = block.planes[0].length
      if (length === 0) return
      const timestamp = audioClock(block.timestamp, length / sampleRate)
      const data = new Float32Array(length * channels)
      const planes = block.planes.map((plane, c) => {
        const into = data.subarray(c * length, (c + 1) * length)
        // A reaction's own sound is left out: the music is its sound.
        if (!musicOnly) into.set(plane)
        return into
      })
      const firstFrame = Math.round(timestamp * sampleRate)
      // Voice first, then the music under it and the sounds over it, then
      // the ceiling over all of them.
      voice?.shape(planes)
      if (musicFree) {
        const dry = planes.map((plane) => plane.slice())
        mixInto(dry, firstFrame, placed, !voice)
        await musicFree.add(dry, timestamp, sampleRate)
      }
      bed?.mixInto(planes, firstFrame, allSec - (timestamp - planDrift))
      mixInto(planes, firstFrame, placed, !voice)
      if (voice) voice.limit(planes)
      else for (const plane of planes) for (let i = 0; i < plane.length; i++) plane[i] = Math.max(-1, Math.min(1, plane[i]))
      const shaped = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels, sampleRate, timestamp })
      await audioSource.add(shaped)
      shaped.close()
    }

    for (let index = 0; index < keep.length; index++) {
      const { start, end } = keep[index]
      // A part set to play faster or slower in the edit screen (cuts.Part).
      const speed = speedOf(keep[index])
      /** Sped up: the next frame is written no sooner than this (cuts.frameSlots). */
      let nextOut = -Infinity
      planDrift = cursor - doneSoFar
      let videoShift: number | null = null
      let videoEnd = cursor
      // After a video joined on, his sound picks up where it ended.
      join.skipTo(cursor)
      const partStart = join.begin(edges[index].fadeIn)
      const audioShift = partStart - start
      placeSounds(index, audioShift)
      const [videoFrom, audioFrom] = await Promise.all([pictureKeyAt(start), keyAt(audioPackets, start)])

      await Promise.all([
        (async () => {
          let from = start
          let decodeFrom = videoFrom
          for (;;) {
            try {
              let seen = -Infinity
              for await (const sample of videoFrames!.range(from, end, decodeFrom)) {
                seen = Math.max(seen, sample.timestamp)
                // Written before the decoder gave up.
                if (sample.timestamp <= lastWritten) {
                  sample.close()
                  continue
                }
                traceRead()
                report((doneSoFar + (sample.timestamp - start) / speed) / total)
                if (videoShift === null) {
                  // The part's own start lands on the cursor - exactly where
                  // its sound starts (audioShift) - not its first frame: that
                  // one can start up to a frame before or after the cut, and
                  // lining the picture up on it put his voice up to a frame
                  // off his lips at every cut, a different amount each time
                  // (measured 2026-11-23: -6 to +32 ms over 58 cuts, slowed
                  // parts +40 ms).
                  videoShift = cursor - start
                  logoPlacer.enterRange(index, videoShift)
                  captionPlacer.enterRange(index, videoShift)
                  brandPlacer.enterRange(index, videoShift)
                  for (const p of pictures) p.placer.enterRange(index, videoShift)
                  for (const b of bank) b.placer.enterRange(index, videoShift)
                  for (const p of popClips) p.placer.enterRange(index, videoShift)
                  for (const t of texts) t.placer.enterRange(index, videoShift)
                  for (const o of overlayClips) o.placer.enterRange(index, videoShift)
                  motionTrack?.enterRange(index, videoShift)
                  kineticTrack?.enterRange(index, videoShift)
                }
                // At its part's speed: where the frame now falls - dropped when
                // sped up past the source's own frame rate, held over several
                // frames when slowed down (cuts.frameSlots). At 1x, once, as it is.
                // A frame already up when the part starts shows from its start.
                const slots = frameSlots(
                  Math.max(cursor, start + videoShift + (sample.timestamp - start) / speed),
                  sample.duration,
                  speed,
                  nextOut,
                  speed === 1 ? Infinity : start + videoShift + (end - start) / speed,
                )
                if (slots.length === 0) {
                  sample.close()
                  lastWritten = sample.timestamp
                  continue
                }
                // Sped up: one frame per source frame's length on the
                // finished clock, kept on a steady grid - from the last frame
                // written it dropped every other frame at 1.1x (16.5 fps from
                // 30, under Instagram's 23 - his clips, 2026-11-15).
                const wrote = slots[slots.length - 1].t
                nextOut = (nextOut === -Infinity ? wrote : Math.max(nextOut, wrote - sample.duration)) + sample.duration
                if (banded === null) banded = bandsIn((c, w, h) => sample.draw(c, 0, 0, w, h))
                colour.noteFrame(sample)
                for (const slot of slots) {
                const timestamp = videoClock(slot.t)
                const duration = slot.d
                videoEnd = timestamp + duration
                const framing =
                  banded !== false
                    ? { scale: 1, dx: 0 }
                    : framingAt(
                        motion,
                        index,
                        timestamp - talkStart,
                        talkStart === 0 ? brandPlacer.times : brandPlacer.times.map((at) => at - talkStart),
                      )
                // With motion graphics up, his face moves down under the board.
                const drop = motionTrack && graphics ? faceDropAt(graphics.board, motionTrack.timing, timestamp, height) : 0
                if (drop > 0) fillBehindFace(ctx, width, drop)
                if (framePlan.whole) {
                  // Fit: the whole picture on black, as it is; no zoom here.
                  ctx.fillStyle = '#000'
                  ctx.fillRect(0, drop, width, height)
                  const m = framePlan.main
                  sample.draw(ctx, m.x, m.y + drop, m.width, m.height)
                } else if (framing.scale === 1 && framing.dx === 0) {
                  const m = framePlan.main
                  sample.draw(ctx, m.x, m.y + drop, m.width, m.height)
                } else {
                  // Drawn larger than the canvas, from the full-size frame - so a
                  // zoom into 4K footage loses no sharpness at all.
                  const m = framePlan.main
                  const inner = placeFrame(framing, m.width, m.height)
                  const x = Math.min(0, Math.max(width - inner.width, m.x + inner.x))
                  const y = Math.min(0, Math.max(height - inner.height, m.y + inner.y))
                  sample.draw(ctx, x, y + drop, inner.width, inner.height)
                }
                // Pictures under the headline and logo: those two always read.
                // Ones that came up together - one word bringing up two - sit
                // side by side instead of on top of each other.
                const up = pictures.flatMap((p) =>
                  inWindow(timestamp, p.placer.times, p.picture.seconds)
                    ? [{ item: p, start: Math.max(...p.placer.times.filter((at) => at <= timestamp)) }]
                    : [],
                )
                const startOf = new Map(up.map((u) => [u.item, u.start]))
                for (const group of cameUpTogether(up)) {
                  const placed = sideBySide(group.map((p) => p.layout), width, height)
                  group.forEach((p, k) => {
                    const since = timestamp - startOf.get(p)!
                    if (look.effects.logoPop) drawPoppedLogo(ctx, p.image, placed[k], logoPop(since, p.picture.seconds - since))
                    else drawLogo(ctx, p.image, placed[k])
                  })
                }
                // The bank's pictures share one spot: the newest one mentioned
                // replaces whatever was there - and ones mentioned with it, by
                // the same word, share the spot side by side.
                const live: { entry: (typeof bank)[number]; at: number }[] = []
                for (const entry of bank) {
                  const at = Math.max(-Infinity, ...entry.placer.times.filter((a) => a <= timestamp && timestamp < a + look.bankPlacement.seconds))
                  if (Number.isFinite(at)) live.push({ entry, at })
                }
                const newest = Math.max(-Infinity, ...live.map((l) => l.at))
                const shown = live.filter((l) => newest - l.at < TOGETHER_SEC).sort((a, b) => a.at - b.at)
                if (shown.length > 0) {
                  const placed = sideBySide(shown.map((l) => l.entry.layout), width, height)
                  shown.forEach((l, k) => {
                    const since = timestamp - l.at
                    if (look.effects.logoPop) drawPoppedLogo(ctx, l.entry.image, placed[k], logoPop(since, look.bankPlacement.seconds - since))
                    else drawLogo(ctx, l.entry.image, placed[k])
                  })
                }
                // A pop-up video over him and the pictures, under the
                // headline, logo and captions. Muted: its sound is never read.
                if (popsOn && popPlayer) {
                  const on = popAt(occurrencesOf(popClips.map((p) => ({ seconds: p.seconds, times: p.placer.times }))), timestamp)
                  try {
                    if (on) {
                      const frame = await popPlayer.at(on, timestamp - on.at)
                      if (frame) drawPop(ctx, frame.canvas, popClips[on.clip].layout, pops?.still ? { scale: 1, alpha: 1 } : logoPop(timestamp - on.at, on.at + on.seconds - timestamp))
                    } else await popPlayer.stop()
                  } catch (error) {
                    // The phone couldn't keep two videos going: the rest of
                    // this one is made without pop-ups rather than not at all.
                    popsOn = false
                    popsLeftOut = Math.max(popsLeftOut, 1)
                    await popPlayer.stop().catch(() => {})
                    reportProblem({ kind: 'fallback', phase: 'pop-up video', message: error instanceof Error ? error.message : String(error) })
                  }
                }
                // His own videos over everything of the look's, then his own
                // words - under the headline, logo and captions, as TikTok's
                // own text sits under its captions.
                if (overlaysOn && overlayPlayer) {
                  const on = popAt(occurrencesOf(overlayClips.map((o) => ({ seconds: o.seconds, times: o.placer.times }))), timestamp)
                  try {
                    if (on) {
                      const frame = await overlayPlayer.at(on, timestamp - on.at)
                      if (frame) drawLogo(ctx, frame.canvas, overlayClips[on.clip].layout)
                    } else await overlayPlayer.stop()
                  } catch (error) {
                    overlaysOn = false
                    overlaysLeftOut = Math.max(overlaysLeftOut, 1)
                    await overlayPlayer.stop().catch(() => {})
                    reportProblem({ kind: 'fallback', phase: 'video put on by hand', message: error instanceof Error ? error.message : String(error) })
                  }
                }
                // The motion graphics over everything but the words: his own
                // texts, the headline, logo and captions still read on top.
                if (motionTrack && graphics) {
                  const mask = cutout && behindAt(graphics.board, motionTrack.timing, timestamp) ? await cutout.maskOf(canvas) : null
                  drawMotion(ctx, width, height, graphics.board, motionTrack.timing, timestamp, kinetic, mask, motionPlanTiming ?? undefined)
                }
                for (const t of texts) if (inWindow(timestamp, t.placer.times, t.seconds)) drawHeadline(ctx, t.layout)
                if (headline && timestamp - talkStart < look.headline.seconds) drawHeadline(ctx, headline)
                if (logo && logoImage && inWindow(timestamp, logoPlacer.times, look.logo.seconds)) {
                  if (look.effects.logoPop) {
                    const since = timestamp - Math.max(...logoPlacer.times.filter((at) => at <= timestamp))
                    drawPoppedLogo(ctx, logoImage, logo, logoPop(since, look.logo.seconds - since))
                  } else drawLogo(ctx, logoImage, logo)
                }
                // The caption on top of everything: it is what is being said.
                const word = captionAt(captionPlacer.times, captions, timestamp, captionStyle === 'word' ? undefined : PHRASE_HOLD_SEC)
                if (word >= 0) {
                  const since = timestamp + CAPTION_LEAD - captionPlacer.times[word]
                  drawStyledCaption(
                    ctx,
                    width,
                    height,
                    captions,
                    captionPhrases,
                    word,
                    since,
                    false,
                    // Under the motion graphics' board while it is up (motion/draw.ts).
                    motionTrack && graphics ? captionPositionAt(graphics.board, motionTrack.timing, timestamp, captionPosition) : captionPosition,
                    captionSize,
                    captionStyle,
                  )
                }
                // The new sample copies the canvas, so one canvas does every frame.
                const frame = new VideoSample(canvas, { timestamp, duration })
                try {
                  await videoSource.add(frame)
                } finally {
                  frame.close()
                }
                traceWritten()
                }
                sample.close()
                lastWritten = sample.timestamp
              }
              // The frames ran out before the part's end, with no error: the
              // decoder stopped. Never held frozen - picked up again.
              if (stoppedEarly(seen, from, end, videoLength - pictureLag)) throw new StoppedEarly(Math.max(seen, from))
              return
            } catch (error) {
              if (!decoderGaveUp(error)) throw asRenderError(error)
              await videoFrames?.dispose().catch(() => {})
              if (document.visibilityState !== 'visible') {
                // Taken away because he left the app: not the video's fault,
                // and not counted. It carries on from here when he is back.
                await visibleAgain()
              } else {
                if (recovered >= MAX_RECOVERIES) throw error instanceof StoppedEarly ? stalledProblem(error.at) : error
                recovered++
                // A breath for the phone, then a fresh decoder from where
                // this one stopped.
                await pause(500)
              }
              from = Math.max(start, lastWritten)
              videoFrames = pictureFrom(from)
              decodeFrom = await pictureKeyAt(from)
            }
          }
        })(),
        (async () => {
          // A part at another speed: its sound read whole, then stretched to
          // the new length with his pitch kept (timeStretch.ts).
          const held: Float32Array[][] = []
          // The sound's decoder can give up partway too (an iPhone under a
          // long, heavy video). Unnoticed, the rest of his voice went missing
          // and every picture after it was squeezed against the sound's end -
          // so a fresh one carries on from the last sound taken, as the
          // picture's does, and nothing is read twice.
          let from = start
          let decodeFrom = audioFrom
          for (;;) {
            try {
              let seen = -Infinity
              for await (const sample of audioFrames!.range(from, end, decodeFrom)) {
                seen = Math.max(seen, sample.timestamp)
                const planes = planesOf(sample)
                const [first, last] = insidePart(sample.timestamp, sample.numberOfFrames, sample.sampleRate, from, end)
                const takenTo = sample.timestamp + last / sample.sampleRate
                sample.close()
                if (last <= first) continue
                soundTaken = Math.max(soundTaken, takenTo)
                const part = planes.map((plane) => plane.subarray(first, last))
                if (speed !== 1) held.push(part)
                else for (const block of join.push(part)) await writeVoice(block)
              }
              if (stoppedEarly(seen, from, end, audioLength)) throw new StoppedEarly(Math.max(seen, from))
              break
            } catch (error) {
              if (!decoderGaveUp(error)) throw asRenderError(error)
              await audioFrames?.dispose().catch(() => {})
              if (document.visibilityState !== 'visible') await visibleAgain()
              else {
                if (soundRecovered >= MAX_RECOVERIES) throw error instanceof StoppedEarly ? stalledProblem(error.at) : error
                soundRecovered++
                await pause(500)
              }
              from = Math.max(from, Math.min(end, soundTaken))
              audioFrames = new RangeReader(inTimestampOrder(new AudioSampleSink(audioTrack).samples(from, spanEnd)))
              decodeFrom = await keyAt(audioPackets, from)
            }
          }
          if (speed === 1 || held.length === 0) return
          const stretched = stretch(joinPlanes(held), sampleRate, speed)
          for (let at = 0; at < stretched[0].length; at += STRETCHED_BLOCK) {
            for (const block of join.push(stretched.map((plane) => plane.subarray(at, at + STRETCHED_BLOCK)))) await writeVoice(block)
          }
        })(),
      ])
      // Straight on to his next part: it starts where this one's sound
      // overlaps it. Before a video joined on, or at the end, his sound fades
      // out and is filled with silence up to the end of the picture.
      const joinsNext = index < keep.length - 1 && !middle.some((m) => m.after === index)
      for (const block of join.end(edges[index].fadeOut, joinsNext)) await writeVoice(block)
      // The picture ran on past his sound by more than a frame and the cut's
      // overlap: some of his voice never came. Told once, at the end.
      const short = videoEnd - join.position
      if (short > SOUND_SHORT_SEC && short > soundShort.by) soundShort = { by: short, at: cursor, part: index }
      if (joinsNext) cursor = join.position
      else {
        cursor = Math.max(videoEnd, join.position)
        for (const block of join.padTo(cursor)) await writeVoice(block)
      }
      doneSoFar += (end - start) / speed
      onProgress?.(Math.min(0.99, doneSoFar / total))
      // A video in the middle, said for right here: it plays whole, and the
      // next part - and everything timed in it - starts after it.
      for (const [i, m] of middle.entries()) {
        if (m.after !== index) continue
        const startedAt = cursor
        cursor = await writeClip(m.clip, cursor, middleGains[i])
        doneSoFar += cursor - startedAt
      }
    }

    const afterStart = cursor
    if (afterClip) cursor = await writeClip(afterClip, afterStart, afterGain)
    if (soundShort.by > 0) {
      reportProblem({
        kind: 'check',
        phase: 'sound short',
        message: `His sound came ${Math.round(soundShort.by * 1000)} ms short of the picture in part ${soundShort.part + 1} of ${keep.length} (at ${soundShort.at.toFixed(1)} s of ${cursor.toFixed(1)} s); sound decoder restarted ${soundRecovered} time(s), picture ${recovered}`,
      })
    }

    traceStep('finishing the file')
    await output.finalize()
    const blob = await sink.finish()
    if (blob.size === 0) throw new SilenceCutError('Rendering finished but produced no file. Try again.')
    const voiceOnly = musicFree ? await musicFree.finish() : null
    finished = true
    onProgress?.(1)
    // Only moments inside the finished video: a mention in a trailing part
    // that was cut is placed past the end, where nothing is ever shown.
    const shown = (times: readonly number[]) => times.filter((t) => t < cursor)
    return {
      blob,
      storedAs: sink.storedAs,
      ...(voiceOnly ? { voiceOnly } : {}),
      logoAt: shown(logoPlacer.times),
      picturesAt: pictures.map((p) => shown(p.placer.times)),
      bankAt: shown(bank.flatMap((b) => [...b.placer.times])).sort((a, b) => a - b),
      recovered: recovered + soundRecovered,
      clips: { beforeSec: talkStart, afterSec: afterClip ? cursor - afterStart : 0, leftOut, middleSec, middleLeftOut },
      popsAt: shown(popClips.flatMap((p) => [...p.placer.times])).sort((a, b) => a - b),
      ...(musicFailed ? { musicFailed } : {}),
      popsLeftOut,
      overlaysLeftOut,
    }
  } finally {
    logoImage?.close()
    for (const image of [...pictureImages, ...bankImages]) image.close()
    await Promise.all([videoFrames?.dispose(), audioFrames?.dispose()]).catch(() => {})
    for (const clip of joined) clip.input.dispose()
    await popPlayer?.stop().catch(() => {})
    await overlayPlayer?.stop().catch(() => {})
    cutout?.close()
    for (const popInput of popInputs) popInput.dispose()
    input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
      await musicFree?.cancel()
    }
  }
}

/** A sound's first `seconds`, its last moment faded out so it ends without a
 *  click (a song he put on for part of the video). */
export function playedFor(channels: Float32Array[], seconds: number, sampleRate: number): Float32Array[] {
  const length = Math.max(1, Math.round(seconds * sampleRate))
  const fade = Math.round(0.04 * sampleRate)
  return channels.map((c) => {
    if (c.length <= length) return c
    const out = c.slice(0, length)
    for (let i = 0; i < Math.min(fade, length); i++) out[length - 1 - i] *= i / fade
    return out
  })
}

/** Frames moved on the clock by `by` seconds (Fix sync); as they are at 0. */
async function* relabelled(frames: AsyncIterable<VideoSample>, by: number): AsyncGenerator<VideoSample> {
  for await (const frame of frames) {
    if (by !== 0) frame.setTimestamp(frame.timestamp + by)
    yield frame
  }
}
