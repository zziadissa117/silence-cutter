// One raw video in, one finished campaign video out, in two steps that can
// happen apart:
//
//   listen - find the pauses, and hear every word (telling the model the
//            names first). The slow, memory-heavy part.
//   make   - cut and brand it for one campaign and angle, in a single render,
//            from what was heard.
//
// Picking a campaign and angle first runs the two back to back. Dropping a
// whole day listens to every video, sorts them, waits for his approval, and
// only then makes each - without listening again.

import { renderTwin, type TwinInput } from './twinRender'
import { DEFAULT_POP_POSITION, POP_SIZE, type PopPosition } from './popVideo'
import type { Voices } from './voiceProfile'
import type { AngleEffects } from './effects'
import { SilenceCutError } from '../media/errors'
import { isFillerWord, isFillerWordDetectionSupported } from '../media/fillerWords'
import { cutSilence, cutSilenceFromFile } from '../media/silenceCut'
import type { SilenceSettings } from '../media/silenceMath'
import { keptLength } from './cuts'
import { listeningPrompt } from './keywords'
import {
  angleProblems,
  campaignProblems,
  videoLook,
  wordsToHear,
  type Angle,
  type AngleMusic,
  type BankPicture,
  type PopCue,
  type Campaign,
  type HeadlinePlace,
} from './look'
import { isText, isVideo, manualCues, textHeadline, type ManualPicture } from './manualPictures'
import { wordMoments } from './moments'
import { cutNoiseOn } from './noiseSetting'
import { umsOn } from './umSetting'
import { captionWords, type CaptionSpot, type CaptionSize, type CaptionStyle, type CaptionWord } from './captions'
import { placeCues } from './cueClips'
import { renderGreenScreen, type Corner } from './greenScreenRender'
import { renderSplit, type SplitInput } from './splitRender'
import { renderCountdown, type CountdownInput } from './countdownRender'
import { renderDm, type DmInput } from './dmRender'
import type { ClipPlace, JoinedClips } from './clips'
import { planCampaignCut, type CampaignPlan } from './plan'
import { renderSongSwap } from './songSwap'
import { renderMontage } from './montageRender'
import { talksIn } from './reaction'
import { renderReaction } from './reactionRender'
import { renderCampaignCut } from './render'
import type { MotionSound } from './motion/sfx'
import { firstLineHeadline } from './sort'

export interface CampaignResult {
  blob: Blob
  storedAs: string | null
  /** Its sound without the music, for changing the music later (musicFree.ts). */
  voiceOnly?: Blob
  originalDurationSec: number
  newDurationSec: number
  cuts: number
  /** Sounds with no speech that were cut and could have been quiet words: worth
   *  a listen (Edit again, Cuts). */
  soundsToCheck?: number
  /** What was heard and cut, when the video was heard inside makeCampaignVideo
   *  - kept so it can be edited again. */
  plan?: CampaignPlan
  fillerWords?: number
  stutters?: number
  /** When the logo came up in the finished video. */
  logoAt: number[]
  /** When any picture came up - the angle's own or the bank's - in order. */
  picturesAt: number[]
  /** The headline the video actually got. */
  headline: string
  /** Words the look listens for that were never heard, so he knows the logo
   *  or a sound did not fire - and why. The bank is not listed: most videos
   *  mention none of it, and that is fine. */
  notHeard: string[]
  /** A little of what the model did hear, shown only when something was
   *  missed, so he can see what it made of the name. */
  heardSample?: string
  /** Set when the look could not be added and this is the plain cut
   *  instead: why the look failed. */
  lookFailed?: string
  /** How many times the phone's decoder gave up partway and was picked up
   *  again from the last frame. */
  recovered?: number
  /** Every word he says in the finished video, for the caption written when
   *  it is posted. Absent for the plain cut. */
  said?: string
  /** A reaction video: how long each part came out, and whether he talked
   *  over the product. */
  reaction?: { reactionSec: number; productSec: number; talking: boolean }
  /** The videos joined on before and after him, and any that were meant to
   *  be but couldn't be read or weren't on the phone. Absent when none. */
  clips?: {
    beforeSec: number
    afterSec: number
    leftOut: ClipPlace[]
    /** How long the videos played in the middle came out. */
    middleSec?: number
    /** Phrases of the angle's videos in the middle that this video never says. */
    notSaid?: string[]
    /** Videos in the middle that were said but couldn't be read, or are gone. */
    middleLeftOut?: number
  }
  /** A video of clips and music, no talking: how long each clip came out,
   *  the track under it, and why it went without one when it had to. */
  montage?: { seconds: number[]; music: string | null; musicFailed?: string }
  /** A talking-head video made without its music, and why. */
  musicFailed?: string
  /** A talking video: the name of the track under it, when there is one. */
  music?: string
  /** When a bank video popped up in the finished video. */
  popsAt?: number[]
  /** Bank videos he said that couldn't be played and were left out. */
  popsLeftOut?: number
  /** Videos he put on in the edit screen that couldn't be played here. */
  overlaysLeftOut?: number
}

/** The bank videos a talking video may pop up, and how they look on it. */
export interface PopSettings {
  videos: PopCue[]
  sizePct: number
  position: PopPosition
  /** Reads a bank video off the phone, only once it is known to be said. */
  load: (id: string) => Promise<Blob | null>
  /** His edit screen's Pop-in off: every picture, bank picture, logo and
   *  pop-up video shown as it is, no pop-in (his ask, 2026-12-04). */
  still?: boolean
}

export const NO_POPS: PopSettings = { videos: [], sizePct: POP_SIZE.default, position: DEFAULT_POP_POSITION, load: async () => null }

export interface CampaignCallbacks {
  onAnalyseProgress?: (fraction: number) => void
  onModelDownload?: (fraction: number) => void
  onTranscribeProgress?: (fraction: number) => void
  onRenderProgress?: (fraction: number) => void
}

const HEARD_SAMPLE_CHARS = 160

/** Finds the pauses and, when `hear` is set, every word - telling the model
 *  `names` first, so it writes them the way he typed them. */
export async function listen(
  file: Blob,
  settings: SilenceSettings,
  {
    cleanSpeech,
    hear,
    names,
    align = false,
    quietIsFine = false,
    keepWhole = false,
    cutNoise = cutNoiseOn(),
    ums = umsOn(),
    voices,
  }: { cleanSpeech: boolean; hear: boolean; names: string[]; align?: boolean; quietIsFine?: boolean; keepWhole?: boolean; cutNoise?: boolean; ums?: boolean; voices?: Voices },
  callbacks: CampaignCallbacks = {},
): Promise<CampaignPlan> {
  if (hear && !isFillerWordDetectionSupported()) {
    throw new SilenceCutError(
      "This browser can't run the speech model, so it can't hear what is said. Try Safari or Chrome.",
    )
  }
  // Cutting noise needs the words, so it listens even when nothing else
  // wanted them - where this browser can run the speech model at all.
  const wantNoise = cutNoise && !quietIsFine && !keepWhole && isFillerWordDetectionSupported()
  return planCampaignCut(file, settings, {
    cleanSpeech,
    listen: hear || wantNoise,
    // With the "um"s to cut, the model is told to write them down (see
    // keywords.FILLER_PROMPT); a stretch it gets stuck on is heard again
    // with the names alone.
    prompt: listeningPrompt(names, { fillers: cleanSpeech }),
    fallbackPrompt: listeningPrompt(names),
    align,
    quietIsFine,
    keepWhole,
    cutNoise: wantNoise,
    // Off in Settings: the "um"s are not looked for by their sound.
    ...(ums ? {} : { noUms: true }),
    // English or French, told from the video itself (his ask, 2026-11-12).
    detectLanguage: true,
    ...(voices ? { voices } : {}),
    onAnalyseProgress: callbacks.onAnalyseProgress,
    onModelDownload: callbacks.onModelDownload,
    onTranscribeProgress: callbacks.onTranscribeProgress,
  })
}

function refuseBroken(campaign: Campaign, angle: Angle): void {
  const problems = [...campaignProblems(campaign), ...angleProblems(campaign, angle)]
  if (problems.length > 0) {
    throw new SilenceCutError(`${campaign.name || 'This campaign'} · ${angle.name} needs fixing first: ${problems.join(' ')}`)
  }
}

/** The headline a video starts with: the angle's own, or - for an angle that
 *  makes it from the first line - his own first line. */
export function headlineFor(angle: Angle, plan: CampaignPlan, given: string): string {
  return angle.headline.fromFirstLine ? firstLineHeadline(plan.words) : given
}

/** Cuts and brands a video that has already been listened to. */
export async function make(
  file: Blob,
  /** With `pictureLag` when Fix sync measured his picture late (lipSync.ts). */
  plan: CampaignPlan & { pictureLag?: number },
  campaign: Campaign,
  angle: Angle,
  bank: BankPicture[],
  headlineText: string,
  seed: string,
  onRenderProgress?: (fraction: number) => void,
  /** No zooms - a second go after the phone's decoder gave up. */
  gentle = false,
  /** One word at a time, burned in. Empty for none. */
  captions: CaptionWord[] = [],
  /** Makes the voice louder and clearer. */
  voice = false,
  /** The track under his voice: the angle's own when not given, none when
   *  null. */
  music?: AngleMusic | null,
  /** Videos joined on before and after him. */
  clips: JoinedClips = {},
  /** The effects for an angle that sets none; null for none on this video. */
  defaults: AngleEffects | null = null,
  /** Picture ids left out of this video. */
  skipPictures: readonly string[] = [],
  /** Where the captions sit on the frame. */
  captionPosition: CaptionSpot = 'usual',
  /** Made 9:16 even when the Wide clips setting is Off (he asked for 9:16). */
  forceVertical = false,
  /** Pictures he put on this video by hand, each with its image. */
  manual: { picture: ManualPicture; image: Blob }[] = [],
  /** How big the captions are. */
  captionSize: CaptionSize = 'normal',
  /** One word at a time, or the phrase with the spoken word lit. */
  captionStyle: CaptionStyle = 'word',
  /** Bank videos that pop up when their words are said. */
  pop: PopSettings = NO_POPS,
  /** Words and videos he put on this video by hand in the edit screen -
   *  each video with its file. */
  byHand: {
    texts?: readonly ManualPicture[]
    videos?: readonly { picture: ManualPicture; file: Blob }[]
    /** His sounds, each with its file - none for one of the Cutter's own effects. */
    sounds?: readonly { picture: ManualPicture; file: Blob | null }[]
  } = {},
  /** A reaction (no talking): its own sound muted, the music its only sound. */
  musicOnly = false,
): Promise<CampaignResult> {
  refuseBroken(campaign, angle)
  const base = videoLook(campaign, angle, bank, defaults, skipPictures, pop.videos)
  // A picture put on by hand is just another picture cue, shown at the moment
  // he picked instead of when words are said.
  const hand = manualCues(manual.map((m) => m.picture), new Map(manual.map((m) => [m.picture.id, m.image])))
  const look = { ...base, pictures: [...base.pictures, ...hand.cues], ...(pop.still ? { effects: { ...base.effects, logoPop: false } } : {}) }
  const track = music === undefined ? (angle.music ?? null) : music

  // Timed from the captions' exact words, pictures a touch before - see moments.ts.
  const moments = wordMoments(plan, look, hand.at)
  const { notHeard } = moments
  // Only the videos he said are read off the phone.
  let popsMissing = 0
  const popClips: { file: Blob; seconds: number; width: number; height: number; moments: number[] }[] = []
  for (const video of moments.videos) {
    const file = await pop.load(video.id).catch(() => null)
    if (file) popClips.push({ ...video, file })
    else popsMissing++
  }

  // The videos in the middle: each after its phrase, the cut split there.
  const cueWords = captions.length > 0 ? captions : captionWords(plan.spoken ?? plan.words, plan.keep, { rough: !plan.aligned })
  let middle = placeCues(cueWords, plan.keep, clips.cues ?? [])
  if (middle.notSaid.length > 0 && captions.length > 0) {
    // Said under the headline, where the captions don't show: the words heard.
    const heardWords = captionWords(plan.spoken ?? plan.words, plan.keep, { rough: !plan.aligned })
    const again = placeCues(heardWords, plan.keep, clips.cues ?? [])
    if (again.placed.length > middle.placed.length) middle = again
  }

  const rendered = await renderCampaignCut(
    file,
    {
      keep: middle.keep,
      ...(plan.pictureLag ? { pictureLag: plan.pictureLag } : {}),
      look,
      headlineText,
      logoMoments: moments.logo,
      soundMoments: moments.sounds,
      brandMoments: moments.brand,
      pictureMoments: moments.pictures,
      bankCues: moments.bank,
      seed,
      gentle,
      captions,
      captionPosition,
      captionSize,
      captionStyle,
      forceVertical,
      voice,
      music: track ? { audio: track.audio, level: track.level } : null,
      ...(musicOnly ? { musicOnly } : {}),
      clips: { before: clips.before, after: clips.after, ...(clips.muted?.length ? { muted: clips.muted } : {}) },
      inserts: middle.placed.map((p) => ({ after: p.after, file: clips.cues![p.cue].file })),
      pops: { clips: popClips, sizePct: pop.sizePct, position: pop.position, ...(pop.still ? { still: true } : {}) },
      texts: (byHand.texts ?? []).filter(isText).flatMap((m) => {
        const headline = textHeadline(m)
        return headline ? [{ headline, at: m.at, seconds: m.seconds }] : []
      }),
      overlays: (byHand.videos ?? [])
        .filter((v) => isVideo(v.picture))
        .map(({ picture, file }) => ({ file, at: picture.at, seconds: picture.seconds, position: picture.position, widthPct: picture.widthPct, center: picture.center })),
      sounds: (byHand.sounds ?? []).flatMap(({ picture, file }) => {
        const source = picture.source
        if (source.kind !== 'sound') return []
        const effect = source.from === 'effect' ? (source.ref as MotionSound) : undefined
        if (!effect && !file) return []
        return [{ file, ...(effect ? { effect } : {}), name: source.name, at: picture.at, seconds: picture.seconds, volumeDb: source.volumeDb }]
      }).concat(
        // A video put on with its own sound on (his ask, 2026-12-05): its
        // sound plays with it, as long as it is up.
        (byHand.videos ?? [])
          .filter((v) => isVideo(v.picture) && v.picture.withSound)
          .map(({ picture, file }) => ({ file, name: 'the video you put on', at: picture.at, seconds: picture.seconds, volumeDb: 0 })),
      ),
    },
    onRenderProgress,
  )
  const popsLeftOut = popsMissing + rendered.popsLeftOut
  const joined = {
    ...rendered.clips,
    leftOut: [...(clips.missing ?? []), ...rendered.clips.leftOut],
    notSaid: middle.notSaid,
    middleLeftOut: rendered.clips.middleLeftOut + (clips.cuesMissing ?? 0),
  }

  const missed = [...new Map(notHeard.map((w) => [w.toLowerCase(), w])).values()]
  const heard = plan.words
    .filter((w) => !isFillerWord(w.text))
    .map((w) => w.text.trim())
    .join(' ')
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    ...(rendered.voiceOnly ? { voiceOnly: rendered.voiceOnly } : {}),
    originalDurationSec: plan.duration,
    newDurationSec: keptLength(middle.keep) + joined.beforeSec + joined.afterSec + joined.middleSec,
    cuts: plan.silences,
    ...(plan.checks?.some((c) => c.cut && c.kind === 'maybe-word') ? { soundsToCheck: plan.checks.filter((c) => c.cut && c.kind === 'maybe-word').length } : {}),
    ...(plan.cleanSpeech ? { fillerWords: plan.fillerWords, stutters: plan.stutters } : {}),
    ...(joined.beforeSec || joined.afterSec || joined.middleSec || joined.leftOut.length || joined.notSaid.length || joined.middleLeftOut
      ? { clips: joined }
      : {}),
    ...(track ? { music: track.name } : {}),
    ...(rendered.popsAt.length > 0 ? { popsAt: rendered.popsAt } : {}),
    ...(popsLeftOut > 0 ? { popsLeftOut } : {}),
    ...(rendered.overlaysLeftOut > 0 ? { overlaysLeftOut: rendered.overlaysLeftOut } : {}),
    logoAt: rendered.logoAt,
    picturesAt: [...rendered.picturesAt.flat(), ...rendered.bankAt].sort((a, b) => a - b),
    headline: headlineText,
    notHeard: missed,
    recovered: rendered.recovered,
    ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    said: captionWords(plan.spoken ?? plan.words, plan.keep, { rough: !plan.aligned })
      .map((w) => w.text.trim())
      .filter(Boolean)
      .join(' '),
    ...(missed.length > 0
      ? { heardSample: heard.length > HEARD_SAMPLE_CHARS ? `${heard.slice(0, HEARD_SAMPLE_CHARS)}…` : heard }
      : {}),
  }
}

/** Both steps for a video whose campaign and angle he picked himself. */
export async function makeCampaignVideo(
  file: Blob,
  campaign: Campaign,
  angle: Angle,
  bank: BankPicture[],
  headlineText: string,
  settings: SilenceSettings,
  cleanSpeech: boolean,
  /** Makes this video's effect variations its own. */
  seed: string,
  callbacks: CampaignCallbacks = {},
  gentle = false,
  voice = false,
  clips: JoinedClips = {},
  /** Nothing is cut; it is only made 9:16 (a wide clip he did not want cut). */
  noCut = false,
  /** The effects for an angle that sets none; null for none. */
  defaults: AngleEffects | null = null,
): Promise<CampaignResult> {
  refuseBroken(campaign, angle)
  const names = wordsToHear(videoLook(campaign, angle, bank))
  const plan = await listen(
    file,
    settings,
    {
      cleanSpeech,
      hear: names.length > 0 || cleanSpeech || Boolean(angle.headline.fromFirstLine),
      // The brand first, so the model knows it before anything else.
      names: [...campaign.brandWords, ...names],
      keepWhole: noCut,
    },
    callbacks,
  )
  const made = await make(file, plan, campaign, angle, bank, headlineFor(angle, plan, headlineText), seed, callbacks.onRenderProgress, gentle, [], voice, undefined, clips, defaults, [], 'usual', noCut)
  return { ...made, plan }
}

/** A reaction video: the reaction clip whole with the headline over it,
 *  then the product clip - with its pauses cut and captions when he talks
 *  over it (the plan is the product clip's, listened to first), whole when
 *  he doesn't. */
export async function makeReaction(
  reaction: Blob,
  product: Blob,
  plan: CampaignPlan | undefined,
  campaign: Campaign,
  angle: Angle,
  headlineText: string,
  onRenderProgress?: (fraction: number) => void,
  captions: CaptionWord[] = [],
  voice = false,
  music?: AngleMusic | null,
  /** What varies per video: its seed, the default effects for an angle with
   *  none (null for none), and where its captions sit. */
  extra: { seed?: string; defaults?: AngleEffects | null; captionPosition?: CaptionSpot; captionSize?: CaptionSize; captionStyle?: CaptionStyle } = {},
): Promise<CampaignResult> {
  const talking = plan ? talksIn(plan.words, plan.keep) : false
  const track = music === undefined ? (angle.music ?? null) : music
  const rendered = await renderReaction(
    {
      reaction,
      product,
      productKeep: talking && plan ? plan.keep : null,
      look: videoLook(campaign, angle, [], extra.defaults ?? null),
      headlineText,
      seed: extra.seed,
      captionPosition: extra.captionPosition,
      captionSize: extra.captionSize,
      captionStyle: extra.captionStyle,
      switchSound: campaign.switchSound === 'none' ? null : (campaign.switchSound ?? 'whoosh'),
      captions: talking ? captions : [],
      voice,
      music: track ? { audio: track.audio, level: track.level } : null,
    },
    onRenderProgress,
  )
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.reactionSec + (plan?.duration ?? rendered.productSec),
    newDurationSec: rendered.totalSec,
    cuts: talking && plan ? plan.silences : 0,
    logoAt: [],
    picturesAt: [],
    headline: headlineText,
    notHeard: [],
    said:
      talking && plan
        ? captionWords(plan.spoken ?? plan.words, plan.keep, { rough: !plan.aligned })
            .map((w) => w.text.trim())
            .filter(Boolean)
            .join(' ')
        : '',
    recovered: rendered.recovered,
    reaction: { reactionSec: rendered.reactionSec, productSec: rendered.productSec, talking },
  }
}

/** A video with no talking: the clips one after another, the headline on
 *  the first, the music the only sound. */
export async function makeMontage(
  clips: Blob[],
  campaign: Campaign,
  angle: Angle,
  headlineText: string,
  music: { audio: Blob; name: string } | null,
  onRenderProgress?: (fraction: number) => void,
  extra: {
    seed?: string
    defaults?: AngleEffects | null
    formula?: { left: Blob | null; right: Blob | null; line: string; plain?: boolean; fit?: import('./formulaOverlay').FormulaFit } | null
    /** Per clip: true to play only the moment something happens in it (a
     *  batch's product steps, stepPiece.ts). */
    windows?: boolean[]
    /** The first clip is a batch reaction: it always pushes in slowly. */
    reactionFirst?: boolean
    /** His slow zoom-in on the reaction, for this video (BatchFormat.slowZoom). */
    slowZoom?: boolean
    /** Where he put the hook's headline for the batch format (HookPlace.tsx). */
    headlinePlace?: HeadlinePlace | null
    /** A talking batch: the reaction keeps his voice (montageRender). */
    voice?: boolean
    /** A talking head batch: every clip keeps its sound (montageRender). */
    voiceAll?: boolean
    /** Per clip: words over it in the headline's look (a step's name). */
    titles?: (string | null)[]
    /** Product steps' own words where he put them (batch.StepText). */
    stepTexts?: Parameters<typeof renderMontage>[0]['stepTexts']
    /** The pictures and videos on each product step (stepOverlays.ts). */
    stepOverlays?: Parameters<typeof renderMontage>[0]['stepOverlays']
    /** A Trial loop's video: a touch brighter (above 0) or darker, its
     *  words kept on the viral reel's lines. */
    brightness?: number
    keepLines?: boolean
    keepShape?: boolean
    /** A Trial loop's video: seconds off its end (trialLoop.TrialLook.trimSec). */
    shorterBy?: number
    /** A Trial loop's video: a micro cut in its middle (trialLoop.TrialLook.cut). */
    cutOut?: { at: number; sec: number }
    /** A batch synced to its song's beat drop (beatDrop.ts): the drop, in seconds into the song. */
    beatDrop?: number | null
    /** A Trial loop's video: a touch faster, framed a little tighter (trialLoop.TrialLook). */
    speed?: number
    reframe?: Parameters<typeof renderMontage>[0]['reframe']
    tint?: number
    /** A talking head's hook kept as filmed: nothing over it, no music
     *  under it (montageRender). */
    rawFirst?: boolean
    /** A talking head: each clip from just before his first word to just
     *  after his last (montageRender, voiceSpan.ts). */
    joinTight?: Parameters<typeof renderMontage>[0]['joinTight']
    asGiven?: boolean[]
    mirrored?: boolean[]
    /** A talking batch's captions (talkCaptions.ts). */
    captions?: Parameters<typeof renderMontage>[0]['captions']
  } = {},
): Promise<CampaignResult> {
  const rendered = await renderMontage(
    {
      clips,
      look: videoLook(campaign, angle, [], extra.defaults ?? null),
      headlineText,
      music,
      seed: extra.seed,
      formula: extra.formula ?? null,
      windows: extra.windows,
      reactionFirst: extra.reactionFirst,
      ...(extra.slowZoom !== undefined ? { slowZoom: extra.slowZoom } : {}),
      headlinePlace: extra.headlinePlace ?? null,
      voice: extra.voice,
      voiceAll: extra.voiceAll,
      titles: extra.titles,
      stepTexts: extra.stepTexts,
      stepOverlays: extra.stepOverlays,
      brightness: extra.brightness,
      keepLines: extra.keepLines,
      keepShape: extra.keepShape,
      shorterBy: extra.shorterBy,
      cutOut: extra.cutOut ?? null,
      beatDrop: extra.beatDrop ?? null,
      speed: extra.speed,
      reframe: extra.reframe ?? null,
      tint: extra.tint ?? null,
      rawFirst: extra.rawFirst,
      joinTight: extra.joinTight,
      asGiven: extra.asGiven,
      mirrored: extra.mirrored,
      captions: extra.captions ?? null,
    },
    onRenderProgress,
  )
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: headlineText.trim(),
    notHeard: [],
    said: '',
    montage: {
      seconds: rendered.seconds,
      music: music && !rendered.musicFailed ? music.name : null,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** One video, new song (songSwap.ts): the picture as it is, the song in
 *  place of its sound - or under his voice when he talks in it. */
export async function makeSongCopy(
  video: Blob,
  music: { audio: Blob; name: string },
  keepVoice: boolean,
  onRenderProgress?: (fraction: number) => void,
): Promise<CampaignResult> {
  const rendered = await renderSongSwap({ video, song: music.audio, songName: music.name, keepVoice }, onRenderProgress)
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: '',
    notHeard: [],
    said: '',
    montage: {
      seconds: [rendered.totalSec],
      music: rendered.musicFailed ? null : music.name,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** A 3-2-1 video (countdownRender.ts): square - his countdown under the
 *  title, then him on top, his screen recording under him, the steps and the
 *  stopwatch between. */
export async function makeCountdown(
  input: Omit<CountdownInput, 'look'>,
  campaign: Campaign,
  angle: Angle,
  onRenderProgress?: (fraction: number) => void,
): Promise<CampaignResult> {
  const rendered = await renderCountdown({ ...input, look: videoLook(campaign, angle, [], null) }, onRenderProgress)
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: input.headlineText.trim(),
    notHeard: [],
    said: '',
    montage: {
      seconds: [rendered.totalSec],
      music: input.music && !rendered.musicFailed ? input.music.name : null,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** A DM video (dmRender.ts): him typing with the chat over him, then his
 *  screen recording on top and him watching under it, the call to action. */
export async function makeDm(
  input: Omit<DmInput, 'look'>,
  campaign: Campaign,
  angle: Angle,
  onRenderProgress?: (fraction: number) => void,
): Promise<CampaignResult> {
  const rendered = await renderDm({ ...input, look: videoLook(campaign, angle, [], null) }, onRenderProgress)
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: input.headlineText.trim(),
    notHeard: [],
    said: '',
    montage: {
      seconds: [rendered.totalSec],
      music: input.music && !rendered.musicFailed ? input.music.name : null,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** A split screen video (splitRender.ts): him on top, the match then the
 *  product under him, the money on the goal, the step lines between. */
export async function makeSplit(
  input: Omit<SplitInput, 'look'>,
  campaign: Campaign,
  angle: Angle,
  onRenderProgress?: (fraction: number) => void,
): Promise<CampaignResult> {
  const rendered = await renderSplit({ ...input, look: videoLook(campaign, angle, [], null) }, onRenderProgress)
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: input.headlineText.trim(),
    notHeard: [],
    said: '',
    montage: {
      seconds: [rendered.totalSec],
      music: input.music && !rendered.musicFailed ? input.music.name : null,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** A "two of you" video: his left take and his right take talking to each
 *  other (twinRender.ts). */
export async function makeTwin(
  input: Omit<TwinInput, 'look'>,
  campaign: Campaign,
  angle: Angle,
  onRenderProgress?: (fraction: number) => void,
): Promise<CampaignResult> {
  const rendered = await renderTwin({ ...input, look: videoLook(campaign, angle, [], null) }, onRenderProgress)
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: input.headlineText.trim(),
    notHeard: [],
    said: rendered.conversation.words.map((w) => w.text.trim()).filter(Boolean).join(' '),
    montage: {
      seconds: [rendered.totalSec],
      music: input.music && !rendered.musicFailed ? input.music.name : null,
      ...(rendered.musicFailed ? { musicFailed: rendered.musicFailed } : {}),
    },
  }
}

/** A green screen video: the campaign's video behind, him cut out in a
 *  corner over it, the background's sound only (greenScreenRender.ts). */
export async function makeGreenScreen(
  background: Blob | Blob[],
  cutout: Blob,
  campaign: Campaign,
  angle: Angle,
  headlineText: string,
  corner: Corner,
  onRenderProgress?: (fraction: number) => void,
  extra: { reactionName?: string; voice?: Blob; stepTexts?: Parameters<typeof renderGreenScreen>[0]['stepTexts']; headlinePlace?: HeadlinePlace | null } = {},
): Promise<CampaignResult> {
  const rendered = await renderGreenScreen(
    { background, cutout, look: videoLook(campaign, angle, [], null), headlineText, corner, reactionName: extra.reactionName, voice: extra.voice, stepTexts: extra.stepTexts, headlinePlace: extra.headlinePlace ?? null },
    onRenderProgress,
  )
  return {
    blob: rendered.blob,
    storedAs: rendered.storedAs,
    originalDurationSec: rendered.totalSec,
    newDurationSec: rendered.totalSec,
    cuts: 0,
    logoAt: [],
    picturesAt: [],
    headline: headlineText.trim(),
    notHeard: [],
    said: '',
    montage: { seconds: [rendered.totalSec], music: null },
  }
}

/** The way out when the look will not go on: the same cut, plain, made by
 *  the plain cutter's own render - the part that has always worked. He still
 *  has a video to post; the headline and logo can go on in TikTok.
 *
 *  With the day's plan in hand the cut is exactly the one he approved;
 *  without it (a video for a chosen angle) the pauses are found again. */
export async function plainCut(
  file: Blob,
  plan: CampaignPlan | undefined,
  settings: SilenceSettings,
  why: string,
  onProgress?: (fraction: number) => void,
  /** Cut the "um"s too, as he asked for the video - the look failing is no
   *  reason to put them back. */
  cleanSpeech = false,
): Promise<CampaignResult> {
  const empty = { logoAt: [], picturesAt: [], headline: '', notHeard: [], lookFailed: why }
  if (plan) {
    const { blob, storedAs, outputDuration } = await cutSilence(file, plan.keep, onProgress)
    return {
      blob,
      storedAs,
      originalDurationSec: plan.duration,
      newDurationSec: outputDuration,
      cuts: plan.silences,
      ...empty,
    }
  }
  const cut = await cutSilenceFromFile(file, onProgress, settings, { detectFillerWords: cleanSpeech })
  return {
    blob: cut.blob,
    storedAs: cut.storedAs,
    originalDurationSec: cut.originalDurationSec,
    newDurationSec: cut.newDurationSec,
    cuts: cut.cuts,
    ...empty,
  }
}
