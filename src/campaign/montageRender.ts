// A video with no talking: his clips one after another - a reaction, then a
// product showcase, or however many he picks - with the headline over the
// first, and nothing heard but the music. The clips' own sound is left out.
//
// The frame is always upright. Each clip is written whole: an upright one
// filling it (its edges trimmed if its shape is a little off), a wide one -
// landscape, square, 3:4 - shown whole across the middle on black, nothing
// cut off and nothing moved (his ask, 2026-11-13: "it keeps being
// horizontal, and that's it ... just don't change anything about the video
// itself"); an upright clip with black bands already made into it is left
// exactly as it is too (blackBands.ts).
// The phone's decoder giving up
// partway is picked up again from the last frame, as everywhere else
// (clipParts.ts).

import { songStart } from './beatDrop'
import {
  AudioSample,
  AudioSampleSource,
  canEncodeAudio,
  Mp4OutputFormat,
  Output,
  QUALITY_MEDIUM,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny'

import { throttled } from '../media/audio'
import { SilenceCutError } from '../media/errors'
import { contiguousAudio, forwardOnly } from '../media/forwardOnly'
import { createOutputSink } from '../media/outputSink'
import { MAX_RECOVERIES } from '../media/recovery'
import { MAX_CHANNELS, SAFE_SAMPLE_RATE, isSilenceCutSupported } from '../media/silenceCut'
import { eachSound, openClip, usualFrame, writeWhole, type Clip } from './clipParts'
import { framingAt, planMotion, randomFrom, reactionZoom, slowZoom as slowZoomAt, zoomPlace } from './effects'
import { ONLY_HOOK_ELSE } from './batch'
import { CAPTION_LEAD, PHRASE_HOLD_SEC, captionAt, captionRanges, drawStyledCaption, type CaptionSize, type CaptionSpot, type CaptionStyle, type CaptionWord } from './captions'
import { drawFormula, formulaPush, layoutFormula, type FormulaFit, type FormulaLayout } from './formulaOverlay'
import { headlineFontReady } from './headlineFont'
import type { HeadlinePlace } from './look'
import type { VideoLook } from './look'
import { MusicBed, musicGain, trackLoudness } from './music'
import { Limiter, measureLoudness } from './voice'
import { TIKTOK_ZONES, drawHeadline, layoutHeadline, outputSize, type HeadlineLayout, type LogoLayout } from './overlay'
import { makeSize, videoQuality } from './quality'
import { cover } from './reaction'
import { isUpright } from './framing916'
import { bandsIn } from './blackBands'
import { drawOverlay, readyOverlay, type OverlayPlace, type ReadyOverlay } from './stepOverlays'
import { fitShowcase, pickPiece, readActivity } from './stepPiece'
import { musicProblem, prepareMusic } from './sounds'
import { report as reportProblem } from '../report'
import { onEncodedPacketMatchingColour } from './colourCheck'
import { voiceSpan } from './voiceSpan'
import { TAIL_LEEWAY_SEC, type SilenceSettings } from '../media/silenceMath'

/** Every video written at one rate, stereo - what every AAC encoder takes
 *  (media/silenceCut.ts). */
const RATE = SAFE_SAMPLE_RATE
const CHANNELS = MAX_CHANNELS
/** With nothing else to hear, the music is the sound: every song is set to
 *  about where TikTok plays things - a loud master brought down, a quiet one
 *  brought up, its peaks held under a limiter so it never clips. A quiet
 *  song used to be left as it was, and in a batch some came out barely
 *  there: "just play the song no matter if it's quiet". */
const MUSIC_LUFS = -14
/** A talking batch's voice is taken as about this loud, for the music under
 *  it - what an iPhone's mic gives a voice at arm's length. */
const VOICE_LUFS = -20
/** How far the sound is written behind the picture in a talking batch, in
 *  seconds: a clip's sound can come a little after its frames. */
const VOICE_LEAD = 1.5
/** The most a quiet song is turned up - 24 dB - so a near-silent one stays
 *  a quiet song, not a wall of hiss. */
const MAX_LIFT = 10 ** (24 / 20)
/** Frames a second of every video made here, steady from its first moment.
 *  The clips' own frames came through as they were - a screen recording's
 *  uneven ones, a reaction at another rate, a first frame late - and posted,
 *  some batch videos stuttered at the start, though they played smoothly
 *  here: the platforms re-encode to a steady rate, and an uneven start is
 *  where that shows. */
export const FPS = 30
/** A batch video's words - the hook, the step names, Claude + X - sit this
 *  much lower than the angle puts its headline, as a share of the height:
 *  "i want the text to be a little lower". */
export const BATCH_LOWER = 0.04

/** Where a clip goes in the upright frame, and whether it is shown whole: an
 *  upright clip (a phone held upright) fills the frame, its edges trimmed if
 *  its shape is a little off; a wide one keeps its shape, as wide as the
 *  frame, in the middle. */
export function clipPlace(clipWidth: number, clipHeight: number, width: number, height: number): { box: { x: number; y: number; width: number; height: number }; whole: boolean } {
  if (clipWidth <= 0 || clipHeight <= 0 || isUpright(clipWidth, clipHeight)) return { box: cover(clipWidth, clipHeight, width, height), whole: false }
  const scale = Math.min(width / clipWidth, height / clipHeight)
  const w = clipWidth * scale
  const h = clipHeight * scale
  return { box: { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h }, whole: true }
}

/** How many frames of a steady `fps` start before `until` seconds - the ones
 *  a clip's frame starting there takes over from. */
export function framesBy(until: number, fps: number): number {
  return Math.max(0, Math.ceil(until * fps - FRAME_SLACK))
}

/** A frame stamped a hair after its slot still takes that slot. Clips whose
 *  times are whole milliseconds - 33, 67, 100 ms - put every third frame
 *  just after its 30-a-second slot (66.7 ms); taken as the next slot's, the
 *  frame before showed twice and that one never did, so the clip juddered at
 *  20 a second (his report, 2026-11-29: "a couple of videos' frame rates are
 *  horrible" - the clips he had trimmed; their check said "15 of its first 46
 *  frames repeat the one before"). A tenth of a frame: 3 ms at 30 a second. */
const FRAME_SLACK = 0.1

/** How much of the start of a video is watched for a hook that froze or lagged. */
export const OPENING = 1.5

/** What was wrong with how the first clip's frames came at the start of the
 *  video, in words, or null when they came steadily. `opening` says when each
 *  of its frames came, in its own time and the video's; `frame` is how long
 *  one of its own frames lasts (clipParts.usualFrame).
 *
 *  Counted as it is watched: of the steady frames up to its last one here,
 *  how many show the same picture as the one before - a first picture held,
 *  a gap, or frames that come every other one, each shown twice ("laggy") -
 *  beyond what its own rate explains (a 24 a second clip repeats one in
 *  five). One spare is allowed: a clip a hair slower than 30 a second can
 *  show its first picture twice, which nobody sees. */
export function openingProblem(opening: readonly { own: number; at: number }[], frame = 1 / FPS): string | null {
  if (opening.length === 0) return 'no frame in its first second and a half'
  const steady = opening.map((f) => framesBy(f.at, FPS))
  // Each picture stays until the next one's steady frame; the first is also
  // on every steady frame before its own.
  let repeats = steady[0]
  for (let k = 1; k < steady.length; k++) repeats += Math.max(0, steady[k] - steady[k - 1] - 1)
  const watched = steady[steady.length - 1] + 1
  const explained = watched * Math.max(0, 1 - 1 / (frame * FPS))
  if (repeats <= explained + 1) return null
  const held = opening[0].at
  const gaps = opening.slice(1).map((f, k) => f.at - opening[k].at)
  const worst = gaps.length ? Math.max(...gaps) : 0
  const ms = (s: number) => `${Math.round(s * 1000)} ms`
  const own = opening.slice(0, 16).map((f) => Math.round(f.own * 1000)).join(' ')
  return (
    `${repeats} of its first ${watched} frames repeat the one before (${Math.round(explained)} from its own ${Math.round(1 / frame)} a second), ` +
    `first frame at ${ms(held)}, longest gap ${ms(worst)}, ${opening.length} frames in 1.5 s; its own times ${own}`
  )
}

/** A headline moved BATCH_LOWER down, never into the caption at the bottom. */
export function lowered(layout: HeadlineLayout | null, height: number): HeadlineLayout | null {
  if (!layout) return null
  const block = layout.lines.length * layout.lineHeight
  const room = height * (1 - TIKTOK_ZONES.bottom) - (layout.top + block)
  // ...and lifted out of the dead zone at the bottom if it was already in it.
  return { ...layout, top: Math.min(layout.top + Math.max(0, Math.min(height * BATCH_LOWER, room)), Math.max(height * TIKTOK_ZONES.top, height * (1 - TIKTOK_ZONES.bottom) - block)) }
}

/** Claude + X's logos and money line moved BATCH_LOWER down together. */
function loweredFormula(layout: FormulaLayout | null, height: number): FormulaLayout | null {
  if (!layout) return null
  const dy = height * BATCH_LOWER
  const down = (logo: LogoLayout | null) => (logo ? { ...logo, y: logo.y + dy } : null)
  return {
    left: down(layout.left),
    right: down(layout.right),
    plus: { ...layout.plus, y: layout.plus.y + dy },
    line: layout.line ? { ...layout.line, top: layout.line.top + dy } : null,
  }
}

/** Where two of a talking head's clips meet (his ask, 2026-11-14: "start
 *  next clip after last word"): the one before ends this long after his last
 *  sound has faded, the next starts this long before his first - the
 *  measured edges already hold a word's soft start and fading end
 *  (silenceMath.findSilentRanges), so his voice follows straight on. */
const JOIN_TAIL_SEC = 0.04
const JOIN_LEAD_SEC = 0.03
/** The very start of the video: this little before his first word (his ask,
 *  2026-11-14: "We need the very, very start to be cut, just a little bit")
 *  - he is talking from the first moment, his first sound whole. */
const OPEN_LEAD_SEC = 0.05
/** Each join's sound faded out and in over this long, so the cut between two
 *  takes' room sound never clicks. */
const JOIN_FADE_SEC = 0.006

export interface MontageRenderInput {
  clips: Blob[]
  /** The headline's look and the campaign's effects; the logo and pictures are not used. */
  look: VideoLook
  headlineText: string
  music: { audio: Blob; name: string } | null
  /** Makes this video's effect variations its own (look.effects says which). */
  seed?: string
  /** The "Claude + X = $ a day" hook instead of a headline: the two logos,
   *  and this video's money line. The reaction pushes in slowly under it. */
  formula?: { left: Blob | null; right: Blob | null; line: string; plain?: boolean; fit?: FormulaFit } | null
  /** Per clip, in order: true to play only the moment something happens in
   *  it (a batch's product steps, stepPiece.ts); false, or absent, for all
   *  of it. */
  windows?: boolean[]
  /** The first clip is his reaction (a batch): it slowly pushes in for its
   *  whole length when the campaign's push-in is on (effects.reactionZoom). */
  reactionFirst?: boolean
  /** His slow zoom-in on the reaction (BatchFormat.slowZoom): true - it
   *  zooms in slowly and further, whatever the campaign's effects; false -
   *  it stays still. Absent: the usual push with the campaign's push-in. */
  slowZoom?: boolean
  /** Where he put the hook's headline for this batch format (HookPlace.tsx):
   *  drawn exactly there, not lowered. Only the hook's headline. */
  headlinePlace?: HeadlinePlace | null
  /** A talking batch: the first clip's own sound - his voice - is kept, and
   *  the music goes under it, dipping while he talks (his ask, 2026-11-03:
   *  "some talking batches and some reaction-only"). Absent: music alone. */
  voice?: boolean
  /** A talking head batch: every clip keeps its own sound, not only the
   *  first - his product steps come edited, with him saying what to do over
   *  them ("Step one: go to this website", his ask 2026-11-08). The music
   *  goes under all of it, dipping while he talks. */
  voiceAll?: boolean
  /** Per clip, in order: words over all of it in the headline's look - a
   *  batch's product step, its name (batch.stepTitle); null or absent for
   *  none. */
  titles?: (string | null)[]
  /** Per clip, in order: a product step's own words, each where he put it
   *  (batch.StepText) - in place of `titles` for that clip when given. */
  stepTexts?: ({ text: string; place?: { x: number; y: number; scale: number }; style?: 'outline' | 'box' | 'snap' }[] | null)[]
  /** Per clip, in order: the pictures and videos he put on a product step
   *  (stepOverlays.ts), each popping in as the step comes on - under the
   *  words. Null or absent for none. */
  stepOverlays?: ({ file: Blob; type: string; place: OverlayPlace; window?: { from: number; to: number }; still?: boolean }[] | null)[]
  /** A Trial loop's video (trialLoop.ts): white (above 0) or black (below)
   *  this strong over every frame, under the words - a touch brighter or
   *  darker. 0 or absent: the frame as it is. */
  brightness?: number
  /** A Trial loop's video: the words keep the viral reel's own lines - a
   *  little smaller rather than break onto another line it didn't have. */
  keepLines?: boolean
  /** The video keeps the first clip's own shape - a horizontal clip stays
   *  horizontal (a Trial reel, his ask 2026-11-06) - instead of 9:16. */
  keepShape?: boolean
  /** A Trial loop's video: this many seconds off the end of the first clip -
   *  an 8 s reel sometimes 7 or 6, so Instagram doesn't take every copy for
   *  the same video (his ask, 2026-11-11). Never more than a quarter of it. */
  shorterBy?: number
  /** A Trial reel copy's micro cut: a piece this long taken out of the
   *  first clip at this share of it (trialLoop.TrialLook.cut). */
  cutOut?: { at: number; sec: number } | null
  /** The song's beat drop, in seconds into it: the music starts so it lands
   *  as the video switches from its first clip (beatDrop.songStart). */
  beatDrop?: number | null
  /** A talking head whose hooks are kept as filmed ("Use edits in hooks"
   *  off - BatchFormat.rawHooks): the first clip plays exactly as he filmed
   *  it, his own sound and nothing else - no captions, headline, zoom or
   *  music (his ask, 2026-11-14: "When 'Use edits in hook' is off, then the
   *  raw clip should play. That's it ... once the first product step starts,
   *  then the music can start"). The music and the headline start with the
   *  second clip; with no second clip there are none. */
  rawFirst?: boolean
  /** A talking head: his talking videos' pause settings, for finding his
   *  voice in each clip. Every clip after the first starts right on his first
   *  word, and every clip ends right after his last - the next one follows
   *  straight on (his asks, 2026-11-14: "in between clips, there's too much
   *  separation" and "start next clip after last word"), and the video itself
   *  starts just before his first word ("I need to talk the whole time so the
   *  viewer can stay engaged"); the last clip keeps a breath after his last
   *  word (voiceSpan.ts). */
  joinTight?: SilenceSettings
  /** With `joinTight`: the clips he cut himself (BankFile.ownCut), each
   *  played exactly as he gave it - a step he shows after his last word is
   *  never cut off at the join. */
  asGiven?: boolean[]
  /** Every clip played this much faster, its sound's pitch kept - a Trial
   *  reel copy (trialLoop.TrialLook.speed). 1 when absent. */
  speed?: number
  /** The picture a little tighter (`scale` above 1) and moved within what
   *  that leaves (`x`, `y` from -1 to 1) - a Trial reel copy
   *  (trialLoop.TrialLook.reframe). None when absent. */
  reframe?: { scale: number; x: number; y: number } | null
  /** A slightly warmer (above 0) or cooler (below 0) picture, -1..1 - a Trial
   *  reel copy (trialLoop.TrialLook.tint). None when absent. */
  tint?: number | null
  /** The clips shown flipped left to right (BankFile.mirror): flipped as each
   *  frame is drawn - no extra encode, no quality lost. Words and pictures
   *  over them are not flipped. */
  mirrored?: boolean[]
  /** A talking batch's captions: what he says in the first clip, on that
   *  clip's own timeline (talkCaptions.ts), drawn as his talking videos'. */
  captions?: {
    words: CaptionWord[]
    /** A named height, or the format's own dragged one (0 to 1). */
    position: CaptionSpot
    size: CaptionSize
    style: CaptionStyle
    /** A talking head batch: what he says in each clip after the first (his
     *  product steps, talked over), on each clip's own timeline - null for a
     *  clip he doesn't talk in (his ask, 2026-11-13: captions on the steps). */
    steps?: (CaptionWord[] | null)[]
  } | null
}

/** The headline laid out a little smaller, step by step, until it takes no
 *  more lines than its words have (a Trial loop's copy of a viral reel's
 *  one-line hook stays one line). Never under 60% of its size. */
function keepingLines(
  lay: (place: HeadlineLayoutInput['place']) => HeadlineLayout | null,
  headline: HeadlineLayoutInput,
): HeadlineLayout | null {
  const wanted = headline.text.trim().split('\n').length
  const place = headline.place ?? { x: 0.5, y: 0.3, scale: 1 }
  let layout = lay(headline.place)
  for (let scale = place.scale - 0.05; layout && layout.lines.length > wanted && scale >= 0.6 * place.scale; scale -= 0.05) {
    layout = lay({ ...place, scale })
  }
  return layout
}

type HeadlineLayoutInput = Parameters<typeof layoutHeadline>[3]

export interface MontageRenderResult {
  blob: Blob
  storedAs: string | null
  /** How long each clip came out, in order. */
  seconds: number[]
  totalSec: number
  /** Why the music couldn't go on, when it couldn't. */
  musicFailed?: string
}

/** The finished video's frame: the first clip's own when it is upright -
 *  a phone video, a screen recording - and a 1080x1920 one when it lies on
 *  its side, so a landscape reaction still makes a video for TikTok and
 *  Reels, filled edge to edge. */
export function verticalSize(width: number, height: number, maxShort = 2160): { width: number; height: number } {
  if (height > width) return outputSize(width, height, maxShort)
  const short = Math.max(1080, height)
  return outputSize(short, (short * 16) / 9, maxShort)
}

/** The video's frame: 9:16 (verticalSize), or - keeping its shape - the
 *  first clip's own, horizontal or upright, at most 1080 on its short side. */
export function montageSize(width: number, height: number, keepShape: boolean, maxShort = 2160): { width: number; height: number } {
  return keepShape ? outputSize(width, height, maxShort) : verticalSize(width, height, maxShort)
}

/** How loud his voice is in the clips that keep their sound - the first,
 *  or every clip of a talking head - over the parts that play. */
async function voiceLoudness(clips: readonly Clip[], parts: readonly { start: number; end: number }[], all: boolean): Promise<number> {
  const talking = all ? clips.map((_, i) => i) : [0]
  return measureLoudness(RATE, CHANNELS, async (visit) => {
    for (const i of talking) if (clips[i] && parts[i]) await eachSound(clips[i], [parts[i]], RATE, CHANNELS, visit)
  })
}

/** The linear gain that puts a track at MUSIC_LUFS, up or down. */
export function soloMusicGain(trackLufs: number): number {
  if (!Number.isFinite(trackLufs)) return 0
  return Math.min(MAX_LIFT, 10 ** ((MUSIC_LUFS - trackLufs) / 20))
}

/** `channels` at `gain`, in place, under the voice's limiter so a song
 *  turned up keeps its peaks under full scale. */
/** The sound of a batch video: the music alone, laid over the finished
 *  video as one unbroken track from its first moment to its last - nothing
 *  to do with where the clips change (cut per clip, it dropped out at every
 *  change: a pop). Each call writes it on up to `end` seconds. It is written
 *  as the picture goes, never after it: the file is written as it is made,
 *  and held back to the end it would keep every frame in memory first. */
export function musicTrack(
  bed: Pick<MusicBed, 'mixInto'> | null,
  add: (sample: AudioSample) => Promise<void>,
  /** A talking batch's voice, the whole video long: put in first, the music
   *  under it, through a limiter. */
  voice: Float32Array[] | null = null,
): (end: number) => Promise<void> {
  let at = 0
  const limiter = voice ? new Limiter(RATE, CHANNELS) : null
  return async (end) => {
    const until = Math.round(end * RATE)
    while (at < until) {
      const length = Math.min(RATE / 10, until - at)
      const data = new Float32Array(length * CHANNELS)
      const out = Array.from({ length: CHANNELS }, (_, c) => data.subarray(c * length, (c + 1) * length))
      if (voice) for (let c = 0; c < CHANNELS; c++) out[c].set(voice[c].subarray(at, Math.min(voice[c].length, at + length)))
      bed?.mixInto(out, at)
      if (limiter) limiter.process(out)
      else for (const plane of out) for (let k = 0; k < plane.length; k++) plane[k] = Math.max(-1, Math.min(1, plane[k]))
      const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: CHANNELS, sampleRate: RATE, timestamp: at / RATE })
      try {
        await add(sample)
      } finally {
        sample.close()
      }
      at += length
    }
  }
}

/** The music from `from()` seconds into the video on, silent before it (a
 *  hook kept as filmed): the song starts, faded in, where the first product
 *  step does. `from` is read as the sound is written, so it can be set once
 *  that step's real start is known. */
export function musicFrom(bed: Pick<MusicBed, 'mixInto'>, from: () => number, rate: number): Pick<MusicBed, 'mixInto'> {
  return {
    mixInto(planes, firstFrame) {
      const start = Math.round(from() * rate)
      const length = planes[0]?.length ?? 0
      if (firstFrame + length <= start) return
      if (firstFrame >= start) return bed.mixInto(planes, firstFrame - start)
      const skip = start - firstFrame
      bed.mixInto(
        planes.map((p) => p.subarray(skip)),
        0,
      )
    },
  }
}

export function liftMusic(channels: Float32Array[], gain: number, sampleRate: number): void {
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= gain
  new Limiter(sampleRate, channels.length).process(channels)
}

export async function renderMontage(
  { clips: files, look, headlineText, music, seed = '', formula = null, windows = [], reactionFirst = false, slowZoom, headlinePlace = null, titles = [], stepTexts = [], stepOverlays = [], voice = false, voiceAll = false, brightness = 0, keepLines = false, keepShape = false, shorterBy = 0, cutOut = null, beatDrop = null, rawFirst = false, joinTight, asGiven = [], mirrored = [], captions = null, speed = 1, reframe = null, tint = null }: MontageRenderInput,
  onProgress?: (fraction: number) => void,
): Promise<MontageRenderResult> {
  if (files.length === 0) throw new SilenceCutError('Add at least one clip.')
  if (!(await isSilenceCutSupported())) {
    throw new SilenceCutError("This browser can't make video yet. Update to the newest iOS/Safari, or use a computer.")
  }
  if (!(await canEncodeAudio('aac', { sampleRate: RATE, numberOfChannels: CHANNELS }))) {
    throw new SilenceCutError("This browser can't write the video's sound. Try Safari or Chrome.")
  }

  const clips: Clip[] = []
  const sink = await createOutputSink()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: sink.target })
  let finished = false
  let logos: { left: ImageBitmap | null; right: ImageBitmap | null } | null = null
  /** The pictures and videos on each clip, ready to draw (let go at the end). */
  const overlaysMade: ReadyOverlay[][] = []
  try {
    for (const [i, file] of files.entries()) clips.push(await openClip(file, `number ${i + 1}`))
    // The part of each clip that plays: a step's moment, found in the clip
    // and picked with this video's own seed, or all of it.
    const random = randomFrom(`${seed || 'montage'}-steps`)
    const parts: { start: number; end: number }[] = []
    for (const [i, clip] of clips.entries()) {
      if (!windows[i]) {
        parts.push({ start: clip.first, end: clip.duration })
        continue
      }
      // Unreadable sizes only mean no moment is found: a random couple of
      // seconds plays instead.
      const activity = await readActivity(clip.video, clip.first, clip.duration).catch(() => null)
      parts.push(pickPiece(activity, clip.first, clip.duration, random))
    }
    // A talking head: each clip from right on his first word to right after
    // his last (voiceSpan.ts) - the next one follows straight on. Its sound
    // can't be read: the clip as it is.
    const trimmed: boolean[] = []
    if (joinTight) {
      for (const [i, clip] of clips.entries()) {
        if (windows[i] || asGiven[i]) continue
        const voice = await voiceSpan(clip, joinTight).catch(() => null)
        if (!voice) continue
        const part = parts[i]
        // The video opens just before his first word; every join is tight.
        const from = Math.max(part.start, voice.start - (i === 0 ? OPEN_LEAD_SEC : JOIN_LEAD_SEC))
        const to = Math.min(part.end, voice.end + (i === clips.length - 1 ? TAIL_LEEWAY_SEC : JOIN_TAIL_SEC))
        if (to - from < 0.2 || (from - part.start < 0.02 && part.end - to < 0.02)) continue
        parts[i] = { start: from, end: to }
        trimmed[i] = true
      }
    }
    if (shorterBy > 0 && parts[0]) {
      const first = parts[0]
      first.end = Math.max(first.start + (first.end - first.start) * 0.75, first.end - shorterBy)
    }
    // A micro cut in the middle of a Trial reel copy: never more than a
    // fifth of it, never near either end.
    let skip: { start: number; end: number } | null = null
    if (cutOut && cutOut.sec > 0 && parts[0]) {
      const first = parts[0]
      const length = first.end - first.start
      const at = first.start + length * Math.min(0.8, Math.max(0.2, cutOut.at))
      if (cutOut.sec < length * 0.2) skip = { start: at, end: at + cutOut.sec }
    }
    const stepped = parts.flatMap((_, i) => (windows[i] ? [i] : []))
    fitShowcase(stepped.map((i) => parts[i])).forEach((piece, k) => (parts[stepped[k]] = piece))
    // Played faster, every part lasts less on the video's clock.
    const sp = speed > 0 ? speed : 1
    const total = parts.reduce((sum, p) => sum + (p.end - p.start) / sp, 0) - (skip ? (skip.end - skip.start) / sp : 0)
    // A hook kept as filmed: the music starts with the first product step -
    // where it is planned to, then where it really does (stepStart).
    const hookOnly = rawFirst && clips.length < 2
    let stepStart = rawFirst ? (parts[0].end - parts[0].start - (skip ? skip.end - skip.start : 0)) / sp : 0
    const musicLength = total - stepStart

    let bed: MusicBed | null = null
    let musicFailed: string | undefined
    if (music && !hookOnly) {
      try {
        // Only as much of the song as the video uses is decoded (sounds.ts).
        // Synced to its beat drop: the drop on the switch from the first clip.
        const switchAt = (parts[0].end - parts[0].start - (skip ? skip.end - skip.start : 0)) / sp
        const from = beatDrop && clips.length > 1 ? songStart(beatDrop, switchAt, rawFirst) : 0
        const { channels } = await prepareMusic(music.audio, music.name, musicLength, RATE, from)
        const loudness = trackLoudness(channels, RATE)
        if (voice) {
          // Under his voice, as in a talking video, dipping while he talks -
          // quieter than in a talking video of his: he says what to do, and
          // every word has to be heard (his ask, 2026-11-08). Under his voice
          // as loud as it really is in this video's clips: they are kept as
          // they are, and a clip the Cutter cut and cleaned is far louder than
          // one kept as filmed - against a voice taken to be -20, the music
          // under the cut ones was nearly gone (his report, 2026-11-29: one
          // talking head format's music "very, very low", the other's fine).
          const heard = await voiceLoudness(clips, parts, voiceAll).catch(() => -Infinity)
          const voiceLufs = Number.isFinite(heard) ? Math.min(-8, Math.max(-32, heard)) : VOICE_LUFS
          const gain = musicGain(loudness, voiceLufs, 'low')
          if (gain > 0) bed = new MusicBed(channels, RATE, Math.round(musicLength * RATE), gain, voiceLufs)
          else musicFailed = 'the track is silent'
        } else {
          const gain = soloMusicGain(loudness)
          if (gain > 0) {
            liftMusic(channels, gain, RATE)
            // Nothing else is heard, so nothing ever dips it. A Trial reel's
            // sound is the viral reel's own, for this clip: it never starts
            // over (Ilyan's copies looped, 2026-11-06).
            bed = new MusicBed(channels, RATE, Math.round(musicLength * RATE), 1, Infinity, !keepLines)
          }
          else musicFailed = 'the track is silent'
        }
      } catch (error) {
        musicFailed = error instanceof Error ? error.message : String(error)
      }
      if (musicFailed) reportProblem({ kind: 'fallback', phase: 'music', message: musicProblem(new Error(musicFailed), music.audio) })
    }

    // 1080p at a steady FPS, at a bitrate to match (quality.ts).
    const { width, height } = makeSize((maxShort) => montageSize(clips[0].width, clips[0].height, keepShape, maxShort))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SilenceCutError("This browser couldn't prepare a canvas to draw the headline on.")
    await headlineFontReady()
    // A batch's words sit a little lower (BATCH_LOWER).
    const place = (layout: HeadlineLayout | null) => (reactionFirst ? lowered(layout, height) : layout)
    const words = { ...look.headline, text: headlineText, ...(headlinePlace ? { place: headlinePlace } : {}) }
    const hookPlace = (layout: HeadlineLayout | null) => (headlinePlace ? layout : place(layout))
    const headline = hookPlace(
      formula || !headlineText.trim()
        ? null
        : keepLines
          ? keepingLines((at) => layoutHeadline(ctx, width, height, { ...words, place: at }), words)
          : layoutHeadline(ctx, width, height, words),
    )
    // Each step's name over its clip, laid out once - always in the outline
    // look: Snapchat (and the white box) is for the hook alone.
    const titleLayouts = clips.map((_, i) => {
      // His own words for the step, each where he put it: drawn exactly there.
      const own = stepTexts[i]
      if (own) {
        return own
          .map((w) => {
            const laid = layoutHeadline(ctx, width, height, { ...look.headline, style: w.style ?? ONLY_HOOK_ELSE, text: w.text, place: w.place ?? null })
            return w.place ? laid : place(laid)
          })
          .filter((l): l is HeadlineLayout => l !== null)
      }
      const laid = place(titles[i]?.trim() ? layoutHeadline(ctx, width, height, { ...look.headline, style: ONLY_HOOK_ELSE, text: titles[i]! }) : null)
      return laid ? [laid] : []
    })
    // The formula's logos, decoded once for every frame.
    const decode = async (blob: Blob | null) => {
      if (!blob) return null
      try {
        return await createImageBitmap(blob)
      } catch {
        throw new SilenceCutError("One of the hook's logos couldn't be read. Pick it again as a PNG or JPG.")
      }
    }
    logos = formula ? { left: await decode(formula.left), right: await decode(formula.right) } : null
    const laidFormula =
      formula && logos
        ? layoutFormula(ctx, width, height, { left: logos.left, right: logos.right }, formula.line, { ...look.headline, style: ONLY_HOOK_ELSE }, formula.plain === true, formula.fit ?? {})
        : null
    // Where he put it (FormulaPlace.tsx): exactly there, not lowered.
    const formulaLayout = reactionFirst && !formula?.fit?.place ? loweredFormula(laidFormula, height) : laidFormula

    const videoSource = new VideoSampleSource({ codec: 'avc', quality: videoQuality(width, height, FPS), onEncodedPacket: onEncodedPacketMatchingColour })
    const audioSource = new AudioSampleSource({ codec: 'aac', quality: QUALITY_MEDIUM })
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)
    await output.start()

    // Zoom effects: each clip is a stretch, so a punch can land at every cut.
    const motion = planMotion(look.effects, parts.map((p) => Math.max(0.1, (p.end - p.start) / sp)), seed || 'montage')
    const videoClock = forwardOnly()
    // A talking batch: his voice, written here as its clip is read, and the
    // sound written a little behind the picture so his voice is always in
    // before the music is laid under it.
    const voicePlanes = voice ? Array.from({ length: CHANNELS }, () => new Float32Array(Math.ceil((total + 2) * RATE))) : null
    const soundTo = musicTrack(bed && rawFirst ? musicFrom(bed, () => stepStart, RATE) : bed, (sample) => audioSource.add(sample), voicePlanes)
    /** The clip the headline (or the formula) is over: the hook, or with the
     *  hook kept as filmed the first product step. */
    const headlineOn = rawFirst ? 1 : 0
    const behind = voicePlanes ? VOICE_LEAD : 0
    /** How loud his voice got, for the report when a talking clip gave no sound. */
    let voicePeak = 0
    const seconds: number[] = []
    let at = 0
    // Frames written so far, at a steady FPS. Each steady frame shows the
    // clip's frame on screen at that moment - the last one starting at or
    // before it - read off the frames' own timestamps alone: a 60 fps screen
    // recording's every other frame, a slower clip's twice, a first frame that
    // came late from the very start. Never off a frame's duration, which a
    // file can state wrong and which had frames skipped or held too long.
    let made = 0
    // The frame on screen until the next one starts, kept past its own turn.
    let shown: { sample: VideoSample; clip: number } | null = null
    // When the first clip's frames came, in its own time and in the video's,
    // for its first second and a half: a start that froze or lagged says so.
    const opening: { own: number; at: number }[] = []
    /** Each clip's frames as they came: its own time, and the video's from the clip's start. */
    const played: { own: number; at: number }[][] = []
    /** Each clip's place, and whether it is drawn exactly as it is (`still`):
     *  a wide one shown whole, or an upright one with bands made into it -
     *  undecided (null) until a frame shows enough to tell. */
    const stretches: { fill: ReturnType<typeof cover>; whole: boolean; still: boolean | null; start: number; length: number }[] = []
    const overlays = overlaysMade
    /** What he says over each clip after the first, on the video's timeline. */
    const stepSaid: { words: CaptionWord[]; times: number[]; ranges: ReturnType<typeof captionRanges> }[] = []
    // His words over the first clip, on the video's timeline: the clip plays
    // from its first frame shown (clips[0].first).
    // From where the first clip starts playing (its first frame, or just
    // before his first word).
    const opensAt = parts[0]?.start ?? clips[0].first
    const said = captions?.words.length
      ? captions.words.filter((w) => w.end > opensAt).map((w) => ({ ...w, start: Math.max(0, w.start - opensAt) / sp, end: (w.end - opensAt) / sp }))
      : []
    const saidRanges = captions ? captionRanges(said, captions.style) : []
    const saidTimes = said.map((w) => w.start)
    const report = throttled(onProgress)
    /** The picture's box a little tighter and moved (`reframe`), the move
     *  never past what the tighter box leaves - no edge shows. */
    const reframed = (b: { x: number; y: number; width: number; height: number }) => {
      if (!reframe || reframe.scale <= 1) return b
      const w = b.width * reframe.scale
      const h = b.height * reframe.scale
      const spareX = (w - b.width) / 2
      const spareY = (h - b.height) / 2
      return { x: b.x - spareX + reframe.x * spareX, y: b.y - spareY + reframe.y * spareY, width: w, height: h }
    }
    const frameAt = async (sample: VideoSample, i: number, t: number) => {
      const stretch = stretches[i]
      const { fill, whole, start, length } = stretch
      if (!whole && stretch.still === null) {
        const banded = bandsIn((c, w, h) => sample.draw(c, 0, 0, w, h))
        if (banded !== null) stretch.still = banded
      }
      report(t / total)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      // The hook kept as filmed: its picture exactly as it is, nothing over it.
      const raw = rawFirst && i === 0
      // Under the formula, the reaction pushes in slowly for its whole
      // length instead of the usual opening push.
      // A batch's reaction always pushes in slowly too, or the angle's
      // own push-in where that is closer.
      // Both are push-ins, so they come only with the campaign's push-in on:
      // a campaign with no effects has none at all (his rule, 2026-11-03).
      const own = framingAt(motion, i, t - start, [])
      const pushes = look.effects.hookPush !== 'off'
      // His own pick for the format wins (BatchFormat.slowZoom): a slow,
      // clear zoom-in on him, or none at all.
      const framing =
        i === 0 && reactionFirst && slowZoom === true
          ? { ...own, scale: Math.max(own.scale, slowZoomAt(t - start, length)) }
          : i === 0 && reactionFirst && slowZoom === false
            ? own
            : i === 0 && formulaLayout && pushes
              ? formulaPush(t - start, length)
              : i === 0 && reactionFirst && pushes
                ? { ...own, scale: Math.max(own.scale, reactionZoom(t - start, length)) }
                : own
      // Mirrored: left and right swapped for this clip's picture only.
      const flip = Boolean(mirrored[i])
      if (flip) {
        ctx.save()
        ctx.translate(width, 0)
        ctx.scale(-1, 1)
      }
      if (raw || whole || stretch.still !== false) {
        // Drawn exactly as it is: a wide clip whole on black, a clip with its
        // own bands as made - nothing zoomed (a clip still undecided: its
        // first dark frames, not moved either).
        const box = reframed(fill)
        sample.draw(ctx, box.x, box.y, box.width, box.height)
      } else {
        const spot = reframed(zoomPlace(fill, framing, width, height))
        sample.draw(ctx, spot.x, spot.y, spot.width, spot.height)
      }
      if (flip) ctx.restore()
      if (brightness) {
        // A see-through wash rather than a canvas filter: the same on every
        // browser the app runs in. Over the picture only, not the black
        // around a wide clip.
        ctx.fillStyle = brightness > 0 ? `rgba(255,255,255,${Math.min(1, brightness)})` : `rgba(0,0,0,${Math.min(1, -brightness)})`
        if (whole) ctx.fillRect(fill.x, fill.y, fill.width, fill.height)
        else ctx.fillRect(0, 0, width, height)
      }
      // Warmer or cooler: a light orange or blue laid over the picture in
      // soft light - blend modes draw the same on every browser it runs in.
      if (tint) {
        ctx.save()
        ctx.globalCompositeOperation = 'soft-light'
        const a = Math.min(0.3, Math.abs(tint) * 1.6)
        ctx.fillStyle = tint > 0 ? `rgba(255,150,60,${a})` : `rgba(60,140,255,${a})`
        if (whole) ctx.fillRect(fill.x, fill.y, fill.width, fill.height)
        else ctx.fillRect(0, 0, width, height)
        ctx.restore()
      }
      // His pictures and videos on the step, under its words.
      if (!raw) {
        for (const overlay of overlays[i] ?? []) {
          // One after another: each only in its share of the step, popping
          // in as its share starts.
          const from = overlay.window ? overlay.window.from * length : 0
          const to = overlay.window ? overlay.window.to * length : length
          if (t - start < from || t - start >= to) continue
          await drawOverlay(ctx, overlay, t - start - from, start + to - t)
        }
      }
      if (i === headlineOn && headline) drawHeadline(ctx, headline)
      if (!raw) for (const title of titleLayouts[i] ?? []) drawHeadline(ctx, title)
      if (i === headlineOn && formulaLayout && logos) drawFormula(ctx, formulaLayout, logos)
      // What he says, on top of everything, while his clip plays.
      if (i === 0 && !raw && captions && said.length > 0) {
        const word = captionAt(saidTimes, said, t, captions.style === 'word' ? undefined : PHRASE_HOLD_SEC)
        if (word >= 0) drawStyledCaption(ctx, width, height, said, saidRanges, word, t + CAPTION_LEAD - saidTimes[word], false, captions.position, captions.size, captions.style)
      }
      // And what he says over a product step, the same way.
      const over = i > 0 && captions ? stepSaid[i] : undefined
      if (over && captions) {
        const word = captionAt(over.times, over.words, t, captions.style === 'word' ? undefined : PHRASE_HOLD_SEC)
        if (word >= 0) drawStyledCaption(ctx, width, height, over.words, over.ranges, word, t + CAPTION_LEAD - over.times[word], false, captions.position, captions.size, captions.style)
      }
      const frame = new VideoSample(canvas, { timestamp: t, duration: 1 / FPS })
      try {
        await videoSource.add(frame)
      } finally {
        frame.close()
      }
      // The music keeps up with the picture, in one piece.
      await soundTo(t + 1 / FPS - behind)
    }
    try {
      for (const [i, clip] of clips.entries()) {
        const start = at
        // The first product step after a hook kept as filmed: the music
        // starts here, where it really does.
        if (rawFirst && i === 1) stepStart = start
        // A tight join: the sound before it faded out, the next clip's faded
        // in as it comes (onSound), so the cut never clicks.
        // The video's own start, when its quiet was cut: faded in too.
        const joinAt = joinTight && voicePlanes && (i > 0 || trimmed[0]) ? Math.round(start * RATE) : null
        const fade = Math.round(JOIN_FADE_SEC * RATE)
        if (joinAt !== null && voicePlanes) {
          for (const plane of voicePlanes) for (let k = Math.max(0, joinAt - fade); k < Math.min(joinAt, plane.length); k++) plane[k] *= (joinAt - k) / fade
        }
        const placed = clipPlace(clip.width, clip.height, width, height)
        stretches[i] = { fill: placed.box, whole: placed.whole, still: placed.whole ? true : null, start, length: Math.max(0.1, (parts[i].end - parts[i].start - (i === 0 && skip ? skip.end - skip.start : 0)) / sp) }
        // The pictures and videos he put on it; one this browser can't read
        // is left out, never the video.
        const ownOverlays = stepOverlays[i]
        if (ownOverlays?.length) {
          const ready = await Promise.all(
            ownOverlays.map((o) =>
              readyOverlay(o.file, o.type, o.place, width, height)
                .then((r) => (r ? { ...r, ...(o.window ? { window: o.window } : {}), ...(o.still ? { still: true } : {}) } : r))
                .catch(() => null),
            ),
          )
          overlays[i] = ready.filter((o): o is ReadyOverlay => o !== null)
          if (overlays[i].length < ownOverlays.length) reportProblem({ kind: 'fallback', phase: 'step overlay', message: `${ownOverlays.length - overlays[i].length} of clip ${i + 1}'s overlays couldn't be read` })
        }
        // His words over a step he talks in, played whole (or from just
        // before his first word): from where it starts, onto the video's timeline.
        const own = i > 0 && !windows[i] ? captions?.steps?.[i - 1] : null
        if (own?.length && captions) {
          const from = parts[i].start
          const words = own.filter((w) => w.end > from && w.start < parts[i].end).map((w) => ({ ...w, start: (w.start - from) / sp + start, end: (w.end - from) / sp + start }))
          stepSaid[i] = { words, times: words.map((w) => w.start), ranges: captionRanges(words, captions.style) }
        }
        at = await writeWhole(clip, at, {
          // A Trial reel copy made shorter (shorterBy): only that much of it -
          // its picture played whole before (fixed 2026-11-15).
          window: windows[i] || trimmed[i] || (i === 0 && shorterBy > 0) ? parts[i] : undefined,
          ...(i === 0 && skip ? { skip } : {}),
          ...(sp !== 1 ? { speed: sp } : {}),
          rate: RATE,
          channels: CHANNELS,
          videoClock,
          audioClock: contiguousAudio(),
          maxRecoveries: MAX_RECOVERIES,
          ...(voicePlanes && (i === 0 || voiceAll)
            ? {
                onSound: async (planes: Float32Array[], timestamp: number) => {
                  const from = Math.round(timestamp * RATE)
                  for (let c = 0; c < CHANNELS; c++) {
                    const into = voicePlanes[c]
                    const plane = planes[c] ?? planes[0]
                    if (!plane || from >= into.length) continue
                    for (let k = 0; k < plane.length; k += 64) voicePeak = Math.max(voicePeak, Math.abs(plane[k]))
                    into.set(from < 0 ? plane.subarray(-from) : plane.subarray(0, into.length - from), Math.max(0, from))
                    if (joinAt !== null) for (let k = Math.max(from, joinAt); k < Math.min(joinAt + fade, from + plane.length, into.length); k++) into[k] *= (k - joinAt) / fade
                  }
                },
              }
            : {}),
          onFrame: async (sample, timestamp) => {
            if (i === 0 && timestamp < OPENING) opening.push({ own: sample.timestamp, at: timestamp })
            // Every clip's frames, the whole way (his report, 2026-11-29:
            // "some are still a little laggy") - on the video's clock from
            // where the clip starts.
            if (timestamp >= start) (played[i] ??= []).push({ own: sample.timestamp, at: timestamp - start })
            // Every steady frame before this one starts shows the one before
            // it (the very first frame of the video: this one).
            const before = shown ?? { sample, clip: i }
            for (const by = framesBy(timestamp, FPS); made < by; made++) await frameAt(before.sample, before.clip, made / FPS)
            shown?.sample.close()
            shown = { sample: sample.clone(), clip: i }
          },
        })
        seconds.push(at - start)
      }
      // The last frame, to the very end.
      const last = shown as { sample: VideoSample; clip: number } | null
      if (last) for (const by = framesBy(at, FPS); made < by; made++) await frameAt(last.sample, last.clip, made / FPS)
    } finally {
      ;(shown as { sample: VideoSample } | null)?.sample.close()
    }
    at = Math.max(at, made / FPS)
    await soundTo(at)
    // A talking clip that gave no sound: said, so a muted video is never a
    // mystery (his report, 2026-11-08: "all the reaction clips are muted").
    if (voicePlanes && voicePeak < 0.002) {
      reportProblem({
        kind: 'check',
        phase: 'voice',
        message: `${files[0] instanceof File ? files[0].name : 'clip 1'}: his voice was to be kept but the clip gave ${voicePeak > 0 ? 'almost ' : ''}no sound (sound track: ${clips[0].hasSound ? (clips[0].audio ? 'readable' : 'not readable here') : 'none'})`,
      })
    }
    const start = openingProblem(opening, await usualFrame(clips[0].video, clips[0].first))
    if (start) reportProblem({ kind: 'check', phase: 'start', message: `${files[0] instanceof File ? files[0].name : 'clip 1'}: ${start}` })
    // Any clip whose frames came unevenly anywhere in it: which, and how.
    for (const [i, frames] of played.entries()) {
      if (!frames || frames.length < 3) continue
      const uneven = openingProblem(frames, await usualFrame(clips[i].video, clips[i].first).catch(() => 1 / FPS))
      if (uneven) {
        reportProblem({
          kind: 'check',
          phase: 'frames',
          message: `${files[i] instanceof File ? files[i].name : `clip ${i + 1}`} (clip ${i + 1} of ${clips.length}, ${clips[i].width}x${clips[i].height}): ${uneven.replace('of its first', 'of its')}`,
        })
      }
    }

    await output.finalize()
    const blob = await sink.finish()
    if (blob.size === 0) throw new SilenceCutError('Making the video finished but produced no file. Try again.')
    finished = true
    onProgress?.(1)
    return { blob, storedAs: sink.storedAs, seconds, totalSec: at, ...(musicFailed ? { musicFailed } : {}) }
  } finally {
    logos?.left?.close()
    logos?.right?.close()
    // Only the clips that have some: the others are holes in the list.
    for (const list of overlaysMade) for (const overlay of list ?? []) await overlay.close().catch(() => {})
    for (const clip of clips) clip.input.dispose()
    if (!finished) {
      await output.cancel().catch(() => {})
      await sink.discard()
    }
  }
}
