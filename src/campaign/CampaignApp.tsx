// Campaign videos: drop in the day's raw videos, approve where each goes, get
// back each one cut AND branded - the angle's headline up front, the logo
// when he says the brand, the angle's sounds - ready to open in TikTok, where
// he adds captions and music and posts.
//
// Four tabs, so the day's work is never buried under the setting up:
// Videos (add, approve, send), Campaigns (brands and their angles), Pictures
// (the bank) and Settings. The planner's tab bar, so it is second nature.
//
// Its own page, its own queue, its own storage. The plain cutter is not
// touched by any of this; see ModeNav.tsx for why the two are separate pages.

import { openPrompter } from './prompterLink'
import { LinesInput } from './LinesInput'
import { isValidElement, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { forgetCut } from '../media/outputSink'
import { SilenceCutError, isSilenceCutSupported } from '../media/silenceCut'
import { type Range, PRESETS, type PresetName } from '../media/silenceMath'
import { pageLeaving } from '../leaving'
import { within } from '../media/within'
import { BUSY_ELSEWHERE, BUSY_RECHECK_MS, withWorkLock } from '../media/workLock'
import { StallError, firstRestartFor } from './stallRestart'
import { marksFor } from './countdown'
import { dmSoundOn, type TakeKind } from './dmHook'
import { describeVideo, traceLine, traceReset, traceStarted } from './renderTrace'
import { healthAdvice, healthLine, mediaHealth } from './mediaProbe'
import { lostPick, pickArrived, pickQuiet, pickSaved, whenPickGoesWrong } from '../pickWatch'
import { report } from '../report'
import { fixSyncFor, type FixSyncAnswer } from './fixSync'
import { autoPictureLag, orderPictureLag, pictureLagFor, syncCheckDue } from './autoSync'
import { backUpSetup, restoreSetup } from './setupBackup'
import { fitToScript } from './captionScript'
import { scriptOf } from './twin'
import { parseTwinScript, sideByScript } from './twinScript'
import { typedBack } from './captionFixes'
import { reportStorage } from './storageReport'
import { UPDATE_READY_EVENT, UpdateBanner, reloadIntoUpdate, updateDownloaded } from '../UpdateBanner'
import { VideoPicker } from '../VideoPicker'
import { BankView } from './BankView'
import { MusicBankView } from './MusicBankView'
import { VideoBankView } from './VideoBankView'
import { findSong, loadMusicBank, songFile, songName, syncSongs } from './musicBank'
import { BatchView } from './BatchView'
import { copiesToMake, dislikedBy, keepStopped, nextInLine, oneAtATime, overfull, settled, startOver, stopBatch, takenBy, topUp, trimDown, type BatchVideo } from './batchRun'
import { NOT_ALLOWED, trialAngle, trialFileName, withAccounts } from './trialLoop'
import { AnalyticsView, addHeadline, answerSuggestion, dropWorst, saveTarget, useCampaignRows } from './AnalyticsView'
import { FormatAlarmLine } from './FormatAlarm'
import { newestFirst } from './campaignOrder'
import { addToCampaignBank, campaignPictureId, picturesOf, sharedPictures, shrinkBotPictures } from './campaignBank'
import { newTribeCampaign, setTribeOn, tribeCampaign, tribeOn } from './tribe'
import { TribeView } from './TribeView'
import { backUp, backupOn } from './tribeBackup'
import type { FormulaFit } from './formulaOverlay'
import { StillPosting } from './StillPosting'
import { FormatsView, type FormatClips } from './FormatsView'
import { WarmupView } from './WarmupView'
import { TrialView } from './TrialView'
import { MotionView } from './MotionView'
import { afterMixing, daysLine, mixesOf, spreadOver } from './formats'
import type { ViewsByAccount } from './analytics'
import { bareName, batchCaptionLook, filesOf, formatOfReaction, formatTalks, formatsOf, stepTexts, stepTitle, styleFor, stylesOf, withoutName, type BankFile, type BatchBank } from './batch'
import { overlayWindows } from './stepOverlays'
import { dropFor } from './beatDrop'
import { followFavour } from './batchFavour'
import { playsWhole } from './stepPiece'
import { CampaignsView } from './CampaignsView'
import { CloudError, currentSession, signOut, syncNow, type Session, type SyncState } from './cloud'
import { AngleEditor, CampaignEditor } from './Editors'
import { ChevronRight, UploadIcon } from './icons'
import { HeadlineLook, JobRow } from './JobRow'
import { wasChecked, type PictureReview } from './CaptionReview'
import { CaptionChecks, START_AGAIN_MS, phraseText, phraseTexts, shownOf, type CheckInput, type CheckShape } from './captionCheck'
import { autoPictureOf, backFromEdit, forNewPlace, picturesOn } from './editRoundTrip'
import { CutsEditor } from './CutsEditor'
import { EditScreen, type EditedCuts } from './EditScreen'
import { endStateOf, withEnds, type EndState } from './endClips'
import { VoiceSetup, voiceReminder } from './VoiceSetup'
import { ActionTiles, CampaignRow, HomeHeader, TodayCard } from './HomeTop'
import { WeekTracker } from './WeekTracker'
import { CheckQuestions } from './CheckQuestions'
import { checkingFor, hookRound, lastHookChoice, recheckRound, switchHookCaptions, wordsToCheck, type Checking } from './hookChoice'
import { keptWords, talkWords } from './talkCaptions'
import {
  captionWords,
  withRestored,
  captionedIndices,
  defaultCaptionPosition,
  defaultCaptionSize,
  defaultCaptionStyle,
  drawnWords,
  setDefaultCaptionStyle,
  type CaptionSpot,
  type CaptionSize,
  type CaptionStyle,
  type CaptionWord,
  setDefaultCaptionPosition,
  setDefaultCaptionSize,
} from './captions'
import { allHeard, heardIn } from './retakes'
import {
  CLIP_PLACES,
  addClip,
  angleKey,
  clipMuted,
  keepClipMuted,
  clipFile,
  clipFor,
  listClips,
  loadAngleClips,
  saveAngleClips,
  tidyClips,
  type AngleClips,
  type ClipInfo,
  type ClipPlace,
  type JoinedClips,
} from './clips'
import { ClipsField, clipName } from './ClipsField'
import { findPhrase } from './cueClips'
import { ClipsMaker, type Montage } from './ClipsMaker'
import { JoinPicker, type EditGoes } from './JoinPicker'
import { rawDay } from './rawEdit'
import { filmingOf, joinSuggestions, type Filming } from './filming'
import { joinRecordings } from './joinRender'
import { joinCaptions, joinPlans, type CampaignPlan } from './plan'
import { tidyParts } from './cuts'
import { checkPhone } from './phoneCheck'
import { PHASE_LABEL, canShareFiles, labelFor, labelOf, outputName, share, type Job } from './jobs'
import {
  withGeneralAngle,
  videoLook,
  wordsToHear,
  LIMITS,
  NO_POSTING,
  blankAngle,
  blankCampaign,
  isReaction,
  reactionChoices,
  copyAngle,
  generalCampaign,
  type Angle,
  type AngleMusic,
  type BankPicture,
  type Campaign,
  type CampaignPosting,
  type HeadlinePlace,
  type HeadlineStyle,
  withHeadlinePlace,
  withHeadlineStyle,
} from './look'
import { postKind } from './postKind'
import { forgetSend, keepVoiceOnly, queueSend, replaceNow, sending, startSending, watchSending } from './outbox'
import { headlineFor, listen, make, makeCampaignVideo, makeGreenScreen, makeMontage, makeReaction, makeSongCopy, makeSplit, makeCountdown, makeDm,
  makeTwin, plainCut, type CampaignResult, type PopSettings } from './pipeline'
import { makeCutout } from './cutout'
import { keepCampaignVideo, popCue, posterOf, updateVideo, useVideoBank, videoFile, videosFor, type BankVideo } from './videoBank'
import { wordMoments } from './moments'
import { DEFAULT_POP_POSITION, POP_SIZE } from './popVideo'
import { PostingEditor } from './PostingEditor'
import { PostingSetup } from './PostingSetup'
import {
  disconnect as disconnectPosting,
  isBeingRemade,
  lastPosts,
  goingOutJobs,
  lastInsights,
  lastViews,
  listInsights,
  listViews,
  saveBestHoursOff,
  headlineIdeas,
  pauseAccount,
  setFormatAlarm,
  formatChanged,
  attachAccounts,
  attachSummary,
  listPosts,
  placeFor,
  postAction,
  postingHere,
  recheckCaptions,
  type RecheckContext,
  refreshProfile,
  saveCampaignPlace,
  sendsFrom,
  setSendHere,
  stopCampaignPosts,
  stopPostsNow,
  stoppable,
  timeLabel,
  windowLabel,
  windowOf,
  ownDayTimes,
  redoCaptions,
  redoSaid,
  type CampaignPlace,
  type RedoMode,
  type LocalPosting,
  videoHeadline,
  watchPosting,
  findMyPosting,
} from './posting'
import { PostsView } from './PostsView'
import { pushState, refreshPush, turnOffPush, turnOnPush, type PushState } from './push'
import { BatchEdit } from './BatchEdit'
import { VIDEO_SECONDS_MAX, isPicture, isSound, isText, isVideo, ownFile, type ManualPicture } from './manualPictures'
import { headlinePlaceOf, rememberPlace } from './headlinePlace'
import { WideAsk } from './WideAsk'
import { defaultEffects } from './defaultEffects'
import { picturesHeard, type PictureChoice } from './skipPictures'
import { talksIn } from './reaction'
import { SettingsView } from './SettingsView'
import { slowZoomFor, withoutZooms, type AngleEffects } from './effects'
import { SignIn } from './SignIn'
import { dayWords, sortVideo } from './sort'
import {
  MAX_ATTEMPTS,
  claimAttempt,
  deleteCampaign,
  EDIT_WINDOW_MS,
  UNSENT_KEEP_MS,
  editableJobs,
  expireMade,
  forgetJob,
  jobOfPostKey,
  keepJobVideo,
  holdMade,
  holdTribe,
  deleteBankPicture,
  saveBankPicture,
  heldVideos,
  loadHeldVideo,
  madeNotSent,
  markJobSent,
  markMade,
  peekMadeBatch,
  loadRecording,
  madePictureLag,
  keepPictureLag,
  type PendingJob,
  postKeyOf,
  reopenBatchJob,
  reopenJob,
  loadBank,
  loadBatchBank,
  saveBatchBank,
  loadOverlayFile,
  saveOverlayFile,
  loadCutout,
  saveCutout,
  deleteOverlayFile,
  loadCampaigns,
  deleteFormatScript,
  loadBankFile,
  loadFormatScript,
  loadJobFile,
  loadMontageFile,
  loadPendingJobs,
  holdJob,
  setJobFields,
  loadProductFile,
  persistJob,
  persistJobRow,
  persistMontage,
  persistJoined,
  persistProduct,
  recordDay,
  recordFailure,
  recordPhase,
  resetAttempts,
  saveCampaign,
  saveFormatScript,
  spaceOnDevice,
  retireBankFiles,
  finishPrejoin,
  splitJoined,
  sweepRetiredBankFiles,
  whenChangedLocally,
  type JobClips,
  type JobPhase,
  BATCH_BANK_SAVED,
} from './store'
import { SERVER_MODE } from './serverFlag'
import { keepEven } from './keepEven'
import { linkBatches, SERVER_URL_EVENT, serverUrl } from './serverLink'
import { dropTalk, orderListen, orderMake, serverLetDown, talkNow, talkPlan, talkServerUp, upload } from './talkLink'
import { voicesHere } from './voiceProfile'
import { umsOn } from './umSetting'
import { popsSaid, talkFileId, toServer, type MakeOrder, type TalkSummary } from './talkOrder'
import { clipTexts, clipsOf, headlineSeconds, noSpeechIn, songForReaction } from './noTalk'
import { reportMaking, SERVER_BANKS_EVENT, SERVER_COMMAND_EVENT, SERVER_STOP_EVENT, serverLog, type ServerCommand, type ServerMaking } from './serverMode'
import { TabBar, type Tab } from './TabBar'
import { BackToMore, MoreView } from './MoreView'
import { VariationsPanel } from './VariationsPanel'
import { Recorder } from './Recorder'
import { keepScreenOn } from './wakeLock'

const LAST_KEY = 'campaign.last'

/** How long a video may go without any progress before it counts as
 *  stuck. Well past the slowest real step on a phone - a long window of
 *  listening, or finishing a big file. */
const STALL_MS = 90_000
/** How long Remove can be undone. */
const UNDO_MS = 6000
/** How often a video hidden mid-way goes back in line before a failure
 *  counts as one - the page is hidden every time he sends a video on, so
 *  without a cap a video that really fails loops for ever. */
const MAX_INTERRUPTIONS = 2
/** The models say nothing while they load from the phone's storage, and
 *  the letter model has taken over a minute to on a phone that had just run
 *  the speech model (plan.ts ALIGN_LOADING_MS): more patience there, or a
 *  slow load counted as the phone stuck and restarted the page for nothing. */
const MODEL_STALL_MS = 180_000
const stallLimit = (phase: JobPhase) => (phase === 'model' || phase === 'listening' || phase === 'syncing' ? MODEL_STALL_MS : STALL_MS)


/** The campaign and angle last used, so the page opens on them. */
function remembered(): { campaignId?: string; angleId?: string } {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as { campaignId?: string; angleId?: string }
  } catch {
    return {}
  }
}

function remember(campaignId: string, angleId: string | null): void {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ campaignId, angleId }))
  } catch {
    // Private mode or storage blocked: it just won't be preselected.
  }
}

const MODE_KEY = 'campaign.mode'
const LAST_REACTION_KEY = 'campaign.lastReaction'
const HEADLINE_WHOLE_KEY = 'campaign.reactionHeadlineWhole'
/** The reaction campaign his last no-talking video went to. */
function lastReactionCampaign(): string | null {
  try {
    return localStorage.getItem(LAST_REACTION_KEY)
  } catch {
    return null
  }
}
function keepLastReactionCampaign(id: string): void {
  try {
    localStorage.setItem(LAST_REACTION_KEY, id)
  } catch {
    // Asked again next time.
  }
}
/** Whether his last reaction's headline stayed the whole video. */
function lastHeadlineWhole(): boolean {
  try {
    return localStorage.getItem(HEADLINE_WHOLE_KEY) === '1'
  } catch {
    return false
  }
}
function keepLastHeadlineWhole(whole: boolean): void {
  try {
    localStorage.setItem(HEADLINE_WHOLE_KEY, whole ? '1' : '0')
  } catch {
    // Asked again next time.
  }
}

type Mode = 'one' | 'day' | 'clips' | 'join' | 'together'

/** Sorting the day is where it starts; picking the campaign by hand is the
 *  exception, remembered only when he chose it. */
function rememberedMode(): Mode {
  try {
    // Reaction videos are no longer made from here (his ask, 2026-11-24):
    // the day's videos it is.
    localStorage.removeItem(MODE_KEY)
    return 'day'
  } catch {
    return 'day'
  }
}


/** A setting kept on this phone between visits. */
function usePref<T extends string | boolean>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      if (stored === null) return initial
      return (typeof initial === 'boolean' ? stored === 'true' : stored) as T
    } catch {
      return initial
    }
  })
  const set = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // Just won't be remembered.
    }
  }
  return [value, set]
}

/** "3 to approve · 2 sending", or that nothing waits. */
function postsLine(toApprove: number, sendingCount: number, unsent: number): string {
  const parts: string[] = []
  if (unsent > 0) parts.push(`${unsent} finished video${unsent === 1 ? '' : 's'} not sent - no accounts picked for ${unsent === 1 ? 'its' : 'their'} campaign`)
  if (toApprove > 0) parts.push(`${toApprove} to approve`)
  if (sendingCount > 0) parts.push(`${sendingCount} sending`)
  return parts.length > 0 ? parts.join(' · ') : 'Nothing waiting for you'
}

/** The General campaign last, after his own. */
/** Newest made first, the General campaign last (campaignOrder.ts). */
function ordered(campaigns: Campaign[]): Campaign[] {
  return newestFirst(campaigns, lastInsights().campaignDates ?? {})
}

type Editing =
  | { kind: 'campaign'; campaign: Campaign; isNew: boolean }
  | { kind: 'angle'; campaign: Campaign; angle: Angle; isNew: boolean; copiedFrom?: string }
  | { kind: 'posting'; campaign: Campaign }

const VIDEO_PATTERN = /\.(mov|mp4|m4v|mkv|avi|webm|mts|3gp)$/i

function videoFilesFrom(list: Iterable<File>): File[] {
  return Array.from(list).filter((f) => f.type.startsWith('video/') || VIDEO_PATTERN.test(f.name))
}

let nextId = 0

/** These videos' ids, and every recording joined into them. */
function withParts(ids: string[], jobs: Job[]): Set<string> {
  const out = new Set<string>()
  const add = (id: string) => {
    if (out.has(id)) return
    out.add(id)
    for (const part of jobs.find((j) => j.id === id)?.day?.parts ?? []) add(part)
  }
  ids.forEach(add)
  return out
}

/** How long Make now waits for its videos to be queued before it lets go. */
const RUSH_WAIT_MS = 2 * 60_000

export function CampaignApp() {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [campaignId, setCampaignId] = useState<string | null>(null)
  const [angleId, setAngleId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [headlineText, setHeadlineText] = useState('')
  // The look of the headline on reaction videos made from Videos - White box,
  // Outline or Snapchat (his ask, 2026-11-02) - remembered per campaign, so
  // the one he picked is there next time. Absent: the angle's own.
  const [reactionLooks, setReactionLooks] = useState<Record<string, HeadlineStyle>>(() => {
    try {
      return JSON.parse(localStorage.getItem('cutter.reactionLook') ?? '{}') as Record<string, HeadlineStyle>
    } catch {
      return {}
    }
  })
  const pickReactionLook = (campaignId: string, style: HeadlineStyle) =>
    setReactionLooks((all) => {
      const next = { ...all, [campaignId]: style }
      try {
        localStorage.setItem('cutter.reactionLook', JSON.stringify(next))
      } catch {
        // Kept for this visit only.
      }
      return next
    })
  // The product clip for the reaction videos being added: picked once, used
  // for every reaction clip added after it until he picks another.
  const [product, setProduct] = useState<{ id: string; file: File } | null>(null)
  const [storedPreset, setPreset] = usePref<string>('campaign.pacing', 'balanced')
  const preset: PresetName = storedPreset in PRESETS ? (storedPreset as PresetName) : 'balanced'
  const [cleanSpeech, setCleanSpeech] = usePref<boolean>('campaign.cleanSpeech', false)
  const [captionsOn, setCaptionsOn] = usePref<boolean>('campaign.captions', true)
  const captionsRef = useRef(captionsOn)
  captionsRef.current = captionsOn
  const [bareCaptions, setBareCaptions] = usePref<boolean>('campaign.bareCaptions', false)
  const bareRef = useRef(bareCaptions)
  bareRef.current = bareCaptions
  const [voiceOn, setVoiceOn] = usePref<boolean>('campaign.voice', true)
  const voiceRef = useRef(voiceOn)
  voiceRef.current = voiceOn
  /** How long a video's headline is up. The hook reads on its own, so no
   *  captions until it has gone; 0 when there is no headline. */
  const hookFor = (job: Job): number => {
    if (job.reaction) return 0
    const angle = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
    return angle && job.headlineText.trim() ? angle.headline.seconds : 0
  }

  /** The bank videos a video may pop up, as he set them for it. */
  const popsFor = (job: Job): PopSettings => {
    const skipped = new Set(job.day?.skipPops ?? [])
    return {
      // Put on its timeline as his own: none pop up by themselves.
      videos: job.day?.picturesByHand ? [] : videosFor(videoBankRef.current, job.campaignId).filter((v) => !skipped.has(v.id)).map(popCue),
      sizePct: job.day?.popSize ?? POP_SIZE.default,
      position: job.day?.popPosition ?? DEFAULT_POP_POSITION,
      // Pop-in off for this video (the edit screen's switch).
      ...(job.day?.noPop ? { still: true } : {}),
      load: async (id) => {
        const video = videoBankRef.current.find((v) => v.id === id)
        return video ? videoFile(video) : null
      },
    }
  }

  /** Settings' default effects for a video: none when it was set to none,
   *  and without their zooms when its Zooms switch is off. */
  const effectDefaults = (job: Job): AngleEffects | null => {
    if (job.day?.noEffects) return null
    return job.day?.noZooms ? withoutZooms(defaultEffects()) : defaultEffects()
  }

  /** A reaction with no song - none picked, none on its angle - still gets
   *  one: a song from his music bank, the same one each time for the same
   *  video. Its own sound is muted, so the music is all there is. */
  const reactionSongFor = async (job: Job): Promise<string | undefined> => {
    if (!job.day?.noSpeech) return undefined
    if (campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)?.music) return undefined
    const song = songForReaction(await loadMusicBank().catch(() => []), job.id)
    return song ? `bank:${song.id}` : undefined
  }

  /** The track under a video: the one picked for it - a song from the
   *  music bank or another angle's - or its angle's. */
  const musicFor = async (job: Job): Promise<AngleMusic | null | undefined> => {
    const picked = job.day?.music ?? (await reactionSongFor(job))
    if (picked === 'none') return null
    if (!picked) return undefined
    if (picked.startsWith('bank:')) {
      const song = await findSong(picked.slice('bank:'.length))
      const audio = song ? await songFile(song) : null
      if (!song || !audio) throw new SilenceCutError('The song picked for this video is no longer in the music bank. Pick another and make it again.')
      const own = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)?.music
      return { name: song.name, audio, level: own?.level ?? 'normal' }
    }
    const [campaignId, angleId] = picked.split(':')
    return campaignsRef.current.find((c) => c.id === campaignId)?.angles.find((a) => a.id === angleId)?.music ?? undefined
  }

  /** The videos joined on before and after a video: its own picks, else its
   *  angle's - read from the phone as it is made, so a pick made a moment
   *  ago counts. One no longer on the phone is noted, not failed. */
  const clipsFor = async (job: Job): Promise<JoinedClips> => {
    const angle = (await loadAngleClips().catch(() => ({}) as Record<string, AngleClips>))[angleKey(job.campaignId, job.angleId)] ?? {}
    const joined: JoinedClips = {}
    const missing: ClipPlace[] = []
    for (const place of CLIP_PLACES) {
      const id = clipFor(job.day?.clips?.[place], angle[place])
      if (!id) continue
      const file = await clipFile(id).catch(() => null)
      if (file) {
        joined[place] = file
        if (clipMuted(job.day?.clips?.mute?.[place], job.campaignId, job.angleId, place)) joined.muted = [...(joined.muted ?? []), place]
      } else missing.push(place)
    }
    // The angle's videos in the middle, unless he left them off this one.
    if (job.day?.clips?.cues !== 'none') {
      let cuesMissing = 0
      const cues: { phrase: string; file: Blob }[] = []
      for (const cue of angle.cues ?? []) {
        const file = await clipFile(cue.clip).catch(() => null)
        if (file) cues.push({ phrase: cue.phrase, file })
        else cuesMissing++
      }
      if (cues.length > 0) joined.cues = cues
      if (cuesMissing > 0) joined.cuesMissing = cuesMissing
    }
    return missing.length > 0 ? { ...joined, missing } : joined
  }

  /** A reaction video's product clip: in hand, or read back from the phone. */
  const productOf = async (job: Job): Promise<File> => {
    const parts = job.reaction!
    const file = parts.productFile ?? (await loadProductFile(parts).catch(() => null))
    if (!file) throw new SilenceCutError("This video's product clip is no longer on this phone. Remove it and add it again.")
    return file
  }

  /** A file from a batch's bank, or why the video can't be made without it. */
  const bankFileOf = async (file: BankFile): Promise<File> => {
    const found = await loadBankFile(file).catch(() => null)
    if (!found) throw new SilenceCutError(`${file.name} was taken out, or is no longer on this phone. Skip this video.`)
    return found
  }

  /** A clips-and-music video's clips after the first: in hand, or read
   *  back from the phone - a batch's product from its bank. */
  const montageClips = async (job: Job): Promise<File[]> => {
    const parts = job.montage!
    // A Trial reel's copy is its clean clip alone: its "product" is that same
    // clip, which played a second time after it without the words - Ilyan's
    // copies came out twice as long (2026-11-06).
    if (parts.bank?.trial || parts.bank?.copy) return []
    if (parts.bank?.steps?.length) return Promise.all(parts.bank.steps.map((step) => bankFileOf(step.file)))
    if (parts.bank) return [await bankFileOf(parts.bank.product)]
    const files: File[] = []
    for (const [i, clip] of parts.clips.entries()) {
      const file = parts.files?.[i] ?? (await loadMontageFile(job.id, i + 1, clip.name, clip.type).catch(() => null))
      if (!file) throw new SilenceCutError(`Clip ${i + 2} of this video is no longer on this phone. Remove it and make it again.`)
      files.push(file)
    }
    return files
  }

  /** The track under a clips-and-music video: a song he picked for it, an
   *  angle's, or none. */
  const montageMusic = async (job: Job): Promise<{ audio: Blob; name: string } | null> => {
    const parts = job.montage!
    if (parts.bank) return parts.bank.music ? { audio: await bankFileOf(parts.bank.music), name: parts.bank.music.name } : null
    if (parts.music === 'none') return null
    if (parts.music === 'song') {
      const song =
        parts.songFile ??
        (parts.song ? await loadMontageFile(job.id, 'song', parts.song.name, parts.song.type).catch(() => null) : null)
      if (!song) throw new SilenceCutError("This video's song is no longer on this phone. Remove it and make it again.")
      return { audio: song, name: song.name }
    }
    const [campaignId, angleId] = parts.music ? parts.music.split(':') : [job.campaignId, job.angleId]
    const track = campaignsRef.current.find((c) => c.id === campaignId)?.angles.find((a) => a.id === angleId)?.music
    return track ? { audio: track.audio, name: track.name } : null
  }

  /** Whether a video has talking to check and cut: every talking-head one,
   *  and a reaction only when he talks over the product. */
  const talkingIn = (job: Job): boolean =>
    !job.montage && !job.day?.noSpeech && (!job.reaction || Boolean(job.day?.plan && talksIn(job.day.plan.words, job.day.plan.keep)))

  /** A video's plan with its cuts as he fixed them, if he did. */
  /** A reaction (no talking - noTalk.ts): how long its headline stays and
   *  the words he put on its clips, for making it. */
  const reactionHeadlineSeconds = (job: Job, angle: Angle): number | undefined =>
    job.day?.noSpeech ? headlineSeconds(job.day.headlineWhole === true, clipsOf(job.day.marks, job.day.plan?.duration ?? 0), angle.headline.seconds) : undefined
  const reactionTexts = (job: Job): ManualPicture[] => {
    if (!job.day?.noSpeech) return []
    const angle = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
    const place = headlinePlaceOf(job.day, job.angleId)
    return clipTexts(job.day.clipTexts, clipsOf(job.day.marks, job.day.plan?.duration ?? 0), job.day.headlineStyle ?? angle?.headline.style ?? 'box', place ? { x: place.x, y: place.y } : undefined)
  }

  /** What a video becomes once it has been listened to - here or on the
   *  Cutter server (talkLink.ts): sorted into a campaign and angle (unless he
   *  chose them), its headline written, kept on the phone. Returns the job's
   *  new fields. */
  const afterListen = async (next: Job, plan: CampaignPlan): Promise<Partial<Job>> => {
    // No talking at all: a reaction (his ask, 2026-11-06) - kept whole, no
    // captions, in the reaction campaign he used last.
    if (!next.reaction && !next.forFormat && !next.day?.chosen && noSpeechIn(plan.words)) {
      const reactions = reactionChoices(campaignsRef.current)
      const last = reactions.find((c) => c.id === lastReactionCampaign())
      const campaign = last ?? reactions[0] ?? campaignsRef.current.find((c) => c.general)
      const angle = campaign?.angles.find((a) => !a.isFormat) ?? campaign?.angles[0]
      const guess = {
        campaignId: campaign?.id ?? '',
        angleId: angle?.id ?? '',
        sure: Boolean(last),
        why: last ? 'No talking: a reaction, for the campaign of your last one' : 'No talking: a reaction - which campaign?',
      }
      const headlineText = angle && !angle.headline.fromFirstLine ? angle.headline.text : ''
      const day = {
        plan,
        guess,
        approved: false,
        noSpeech: true,
        keep: [{ start: 0, end: plan.duration }],
        noCaptions: true,
        headlineWhole: lastHeadlineWhole(),
        ...(next.day?.marks ? { marks: next.day.marks } : {}),
      }
      await recordDay(next.id, day, { campaignId: guess.campaignId, angleId: guess.angleId, headlineText })
      return { status: 'sorted', day, campaignId: guess.campaignId, angleId: guess.angleId, headlineText, label: campaign && angle ? labelOf(campaign, angle) : '' }
    }
    const campaigns = campaignsRef.current.filter((c) => !isReaction(c) || c.id === next.campaignId)
    // A video he added for a campaign himself stays there: it was
    // listened to for its captions, not to be sorted.
    // A format is never a guess: his takes go to one by hand.
    const guess = next.day?.chosen
      ? { campaignId: next.campaignId, angleId: next.angleId, sure: true, why: 'Chosen by you' }
      : sortVideo(
          plan.words,
          campaigns.filter((c) => !isReaction(c)).map((c) => ({ ...c, angles: c.angles.filter((a) => !a.isFormat || a.general) })),
        )
    const campaign = campaigns.find((c) => c.id === guess.campaignId)
    const angle = campaign?.angles.find((a) => a.id === guess.angleId)
    // A reaction's headline is the hook he typed, never a line he says.
    // An angle that writes its own: Claude, from all he says in the
    // video, like his past headlines (his ask, 2026-11-04: "stop
    // automatically putting the headline as the first line"); his first
    // line only when Claude can't be reached.
    const typed = Boolean(next.day?.chosen && next.headlineText)
    const written =
      !next.reaction && angle?.headline.fromFirstLine && !typed
        ? await videoHeadline(plan.words.map((w) => w.text.trim()).filter(Boolean).join(' '), campaign?.name ?? '')
        : ''
    const headlineText = next.reaction
      ? next.headlineText
      : angle
        ? written || headlineFor(angle, plan, typed ? next.headlineText : angle.headline.text)
        : ''
    // A format's take is made straight away: he checks the finished
    // videos on the Formats tab instead.
    const approved = Boolean(next.forFormat)
    const day = { plan, guess, approved, ...(next.day?.chosen ? { chosen: true } : {}), ...(next.day?.marks ? { marks: next.day.marks } : {}) }
    await recordDay(next.id, day, { campaignId: guess.campaignId, angleId: guess.angleId, headlineText, ...(written ? { videoHeadline: written } : {}) })
    return {
      status: approved ? 'approved' : 'sorted',
      day,
      campaignId: guess.campaignId,
      angleId: guess.angleId,
      headlineText,
      ...(written ? { videoHeadline: written } : {}),
      label: campaign && angle ? labelOf(campaign, angle) : '',
    }
  }

  // --- His talking videos on the Cutter server (talkOrder.ts, talkLink.ts) ---
  //
  // Three or more waiting to be listened to, and a server that is up: they go
  // up one after another and are listened to there, several at once; what is
  // heard comes back and they are sorted and given a headline here, as
  // always, for him to check. Approved, one listened to there is made there
  // and sent to Postiz from there. Any trouble: the phone does it itself.

  /** A video waiting to be listened to that the server could take. */
  function listensOnServer(j: Job): boolean {
    return j.status === 'queued' && Boolean(j.day) && !j.day?.plan && !j.onServer && !j.prejoin && !j.day?.parts && !j.reaction && !j.montage && !j.batch && !j.forFormat
  }

  /** Recordings sent and asked for in this visit (the server keeps them
   *  across a reload: asking again changes nothing there). */
  const talkOrdered = useRef(new Set<string>())
  /** Where each clip of a recording made in the Cutter starts, by its name. */
  const recordedClips = useRef(new Map<string, number[]>())
  /** The server said no lately (talkServerUp): the phone listens itself. */
  const [talkDown, setTalkDown] = useState(false)
  const talkSending = useRef(false)
  const talkLooking = useRef(false)

  const patchJob = (id: string, fields: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...fields } : j)))

  /** Back to the phone: it does this one itself. */
  const backToPhone = (job: Job) => {
    talkOrdered.current.delete(job.id)
    const status = job.day?.plan ? (job.day.approved ? 'approved' : 'sorted') : 'queued'
    patchJob(job.id, { onServer: undefined, status, progress: 0 })
    void setJobFields(job.id, { onServer: undefined })
  }

  /** Whether a listened-to video can be made on the server: one this phone
   *  sends (the server sends it the same way), not a remake of a post. */
  const makesOnServer = (job: Job): boolean => {
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const local = postingHere()
    return Boolean(campaign && local && sendsFrom(campaign, local) && planFor(job) && job.ownEdit !== 'keep' && !job.version && !job.replaces && !job.reaction && !job.montage && !job.batch && !job.forFormat)
  }

  /** Everything the server needs to make it as the phone would - the same
   *  choices as the phone's own make below - and its files sent up first. */
  const makeOrderFor = async (job: Job): Promise<MakeOrder> => {
    const plan = planFor(job)!
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)!
    const local = postingHere()!
    const up = async (fileId: string, blob: Blob | null | undefined, name: string): Promise<string | null> => {
      if (!blob) return null
      await upload(fileId, blob, name, blob.type || 'video/mp4')
      return fileId
    }
    // The videos before, after and in the middle, as clipsFor reads them.
    const angleClips = (await loadAngleClips().catch(() => ({}) as Record<string, AngleClips>))[angleKey(job.campaignId, job.angleId)] ?? {}
    const clips: MakeOrder['clips'] = {}
    for (const place of CLIP_PLACES) {
      const id = clipFor(job.day?.clips?.[place], angleClips[place])
      if (!id) continue
      const fileId = await up(talkFileId('clip', id), await clipFile(id).catch(() => null), `${place}.mp4`)
      if (fileId) {
        clips[place] = fileId
        if (clipMuted(job.day?.clips?.mute?.[place], job.campaignId, job.angleId, place)) clips.muted = [...(clips.muted ?? []), place]
      } else clips.missing = [...(clips.missing ?? []), place]
    }
    if (job.day?.clips?.cues !== 'none') {
      for (const cue of angleClips.cues ?? []) {
        const fileId = await up(talkFileId('clip', cue.clip), await clipFile(cue.clip).catch(() => null), 'cue.mp4')
        if (fileId) clips.cues = [...(clips.cues ?? []), { phrase: cue.phrase, fileId }]
        else clips.cuesMissing = (clips.cuesMissing ?? 0) + 1
      }
    }
    const manual: MakeOrder['manual'] = []
    for (const picture of (job.day?.overlays ?? []).filter(isPicture)) {
      if (picture.source.kind === 'bank') {
        const id = picture.source.pictureId
        if (bankRef.current.some((b) => b.id === id)) manual.push({ picture })
        else {
          // Deleted from the bank since: this video's own copy goes instead.
          const fileId = await up(talkFileId('ov', job.id, picture.id), await ownOverlay(job.id, picture), 'picture.png')
          if (fileId) manual.push({ picture, fileId })
        }
      } else if (picture.source.kind === 'phone') {
        const fileId = await up(talkFileId('ov', job.id, picture.id), await loadOverlayFile(job.id, picture.id, picture.source.type).catch(() => null), picture.source.name)
        if (fileId) manual.push({ picture, fileId })
      }
    }
    const handVideos: MakeOrder['byHand']['videos'] = []
    for (const picture of (job.day?.overlays ?? []).filter(isVideo)) {
      const source = picture.source
      const fileId =
        source.kind === 'video'
          ? ((await up(talkFileId('vb', source.videoId), await bankVideoFile(source.videoId), 'video.mp4')) ??
            (await up(talkFileId('ov', job.id, picture.id), await ownOverlay(job.id, picture), 'video.mp4')))
          : source.kind === 'phone'
            ? await up(talkFileId('ov', job.id, picture.id), await ownOverlay(job.id, picture), source.name)
            : null
      if (fileId) handVideos.push({ picture, fileId })
    }
    const handSounds: MakeOrder['byHand']['sounds'] = []
    for (const picture of (job.day?.overlays ?? []).filter(isSound)) {
      const source = picture.source
      if (source.kind !== 'sound') continue
      if (source.from === 'effect') {
        handSounds.push({ picture })
        continue
      }
      const id = source.from === 'bank' ? talkFileId('snd', source.ref) : talkFileId('ov', job.id, picture.id)
      const fileId = await up(id, await soundFileOf(job.id, picture), source.name)
      if (fileId) handSounds.push({ picture, fileId })
    }
    // Only the bank videos it says the words of: the others never come up.
    const pops = popsFor(job)
    const said = popsSaid(pops.videos, plan.words)
    const popFiles: Record<string, string> = {}
    for (const cue of said) {
      const video = videoBankRef.current.find((v) => v.id === cue.id)
      const fileId = video ? await up(talkFileId('vb', cue.id), await videoFile(video), video.name ?? 'pop.mp4') : null
      if (fileId) popFiles[cue.id] = fileId
    }
    // A Camera-app recording goes as filmed, as on the phone: told apart
    // here - his server's readable copy of an HEVC or HDR one has lost the
    // Camera app's tags (autoSync.orderPictureLag).
    const pictureLag = await orderPictureLag(plan.pictureLag, job.file ?? (await loadJobFile(job.id).catch(() => null)), job.name)
    return {
      id: job.id,
      fileId: talkFileId('t', job.id),
      plan: pictureLag === undefined ? plan : { ...plan, pictureLag },
      campaignId: job.campaignId,
      angleId: job.angleId,
      ...(job.day?.headlineStyle ? { headlineStyle: job.day.headlineStyle } : {}),
      headlinePlace: headlinePlaceOf(job.day, job.angleId),
      ...((): { headlineSeconds?: number } => {
        const own = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
        const seconds = job.day?.headlineSeconds ?? (own ? reactionHeadlineSeconds(job, own) : undefined)
        return seconds ? { headlineSeconds: seconds } : {}
      })(),
      headlineText: job.headlineText,
      captions: wantsCaptions(job) ? drawnWords(captionsFor(job, plan), bareRef.current) : [],
      voice: voiceRef.current,
      ...(await (async () => {
        const music = job.day?.music ?? (await reactionSongFor(job))
        return music ? { music } : {}
      })()),
      ...(job.day?.noSpeech ? { musicOnly: true } : {}),
      clips,
      defaults: effectDefaults(job),
      skipPictures: skipOf(job),
      bankIds: bankRef.current.map((b) => b.id),
      captionPosition: job.day?.captionPosition ?? defaultCaptionPosition(),
      noCut: job.noCut === true,
      manual,
      captionSize: job.day?.captionSize ?? defaultCaptionSize(),
      captionStyle: job.day?.captionStyle ?? defaultCaptionStyle(),
      pops: { videos: said.filter((c) => popFiles[c.id]), files: popFiles, sizePct: pops.sizePct, position: pops.position, ...(pops.still ? { still: true } : {}) },
      byHand: { texts: [...(job.day?.overlays ?? []).filter(isText), ...reactionTexts(job)], videos: handVideos, sounds: handSounds },
      send: {
        key: postKeyOf(job.id, job.version),
        profileId: local.profile.id,
        campaign: { id: campaign.id, name: campaign.name, posting: campaign.posting ?? NO_POSTING },
        transcript: captionWordsFor(job, plan)
          .map((w) => w.text.trim())
          .filter(Boolean)
          .join(' '),
        fileName: job.name,
      },
    }
  }

  /** The recordings going to be listened to there, up one after another,
   *  each with its order. A failure hands what is left back to the phone. */
  const sendForListening = async () => {
    if (talkSending.current) return
    talkSending.current = true
    try {
      for (;;) {
        const job = jobsRef.current.find((j) => j.onServer === 'listen' && !talkOrdered.current.has(j.id))
        if (!job) return
        try {
          const file = job.file ?? (await loadJobFile(job.id))
          if (!file) throw new Error('The recording is not on the phone.')
          patchJob(job.id, { status: 'working', phase: 'sending', progress: 0 })
          await upload(talkFileId('t', job.id), file, job.name, file.type || 'video/mp4', (f) => patchJob(job.id, { progress: f }))
          const campaigns = campaignsRef.current.filter((c) => !isReaction(c))
          await orderListen({
            id: job.id,
            fileId: talkFileId('t', job.id),
            settings: job.settings,
            cleanSpeech: job.cleanSpeech,
            names: dayWords(campaigns, [...bankRef.current, ...videoBankRef.current]),
            align: captionsRef.current,
            keepWhole: job.noCut === true,
            // His voices: the server's page has none of its own.
            voices: voicesHere(),
            ...(umsOn() ? {} : { ums: false }),
          })
          talkOrdered.current.add(job.id)
          patchJob(job.id, { status: 'queued', progress: 0 })
        } catch (error) {
          report({ page: 'campaign', kind: 'fallback', phase: 'server', message: `Talking videos back to the phone: ${error instanceof Error ? error.message : String(error)}` })
          serverLetDown()
          for (const j of jobsRef.current.filter((x) => x.onServer === 'listen' && !talkOrdered.current.has(x.id))) backToPhone(j)
          return
        }
      }
    } finally {
      talkSending.current = false
    }
  }

  /** Every few seconds: new videos to hand over, and what the server did. */
  const talkTick = async () => {
    if (SERVER_MODE || !serverUrl() || talkLooking.current) return
    talkLooking.current = true
    try {
      const jobsNow = jobsRef.current
      const waiting = jobsNow.filter(listensOnServer)
      const listening = jobsNow.filter((j) => j.onServer === 'listen').length
      const up = waiting.length > 0 ? await talkServerUp() : !talkDown
      if (up === talkDown) setTalkDown(!up)
      if (waiting.length > 0 && toServer({ waiting: waiting.length, onServer: listening, serverUp: up })) {
        const ids = new Set(waiting.map((j) => j.id))
        setJobs((js) => js.map((j) => (ids.has(j.id) && j.status === 'queued' ? { ...j, onServer: 'listen' } : j)))
        for (const id of ids) await setJobFields(id, { onServer: 'listen' })
        jobsRef.current = jobsRef.current.map((j) => (ids.has(j.id) && j.status === 'queued' ? { ...j, onServer: 'listen' } : j))
      }
      if (jobsRef.current.some((j) => j.onServer === 'listen' && !talkOrdered.current.has(j.id))) void sendForListening()

      const mine = jobsRef.current.filter((j) => j.onServer)
      if (mine.length === 0) return
      let there: Record<string, TalkSummary>
      try {
        there = await talkNow()
      } catch {
        return
      }
      for (const job of mine) {
        const rec = there[job.id]
        if (job.onServer === 'listen') {
          if (!talkOrdered.current.has(job.id)) {
            // Sent before this visit and still there: carried on.
            if (rec?.kind === 'listen') talkOrdered.current.add(job.id)
            else continue
          }
          if (!rec) {
            // The server lost it (a new disk): sent again.
            talkOrdered.current.delete(job.id)
            continue
          }
          if (rec.state === 'listened') {
            const plan = await talkPlan(job.id).catch(() => null)
            if (!plan) continue
            const fields = await afterListen(job, plan)
            patchJob(job.id, { ...fields, onServer: 'listened', progress: 0 })
            await setJobFields(job.id, { onServer: 'listened' })
          } else if (rec.state === 'failed') {
            report({ page: 'campaign', kind: 'fallback', phase: 'server listening', message: rec.error ?? 'failed' })
            backToPhone(job)
          } else if (rec.state === 'listening') patchJob(job.id, { status: 'working', phase: 'listening', progress: rec.progress })
        } else if (job.onServer === 'listened' && job.status === 'approved') {
          if (!rec || !makesOnServer(job) || !(await talkServerUp())) {
            backToPhone(job)
            continue
          }
          try {
            await orderMake(await makeOrderFor(job))
            patchJob(job.id, { onServer: 'make' })
            await setJobFields(job.id, { onServer: 'make' })
          } catch (error) {
            report({ page: 'campaign', kind: 'fallback', phase: 'server making', message: error instanceof Error ? error.message : String(error) })
            backToPhone(job)
          }
        } else if (job.onServer === 'make') {
          if (!rec || rec.kind !== 'make') {
            // Lost there, or the order never arrived: asked again.
            patchJob(job.id, { onServer: 'listened', status: 'approved' })
            continue
          }
          if (rec.state === 'made') {
            // The picture shift his server made it with (its own sync check,
            // autoSync.ts), kept on the video like one made here: Fix sync
            // decides against it, and an Edit again doesn't check it again.
            const lag = rec.made?.pictureLag
            const synced = job.day && job.day.pictureLag === undefined && lag !== undefined ? { ...job.day, pictureLag: lag } : null
            patchJob(job.id, { status: 'done', madeOnServer: true, onServer: undefined, progress: 1, ...(synced ? { day: synced } : {}) })
            // Kept like one made here - its recording and edits stay on the
            // phone, so Edit again works (it was let go of at once, and he
            // couldn't edit a video waiting for approval, 2026-11-13).
            if (synced) await recordDay(job.id, synced)
            await setJobFields(job.id, { onServer: undefined })
            await markMade(job.id)
            void refreshEditable()
            void dropTalk(job.id)
          } else if (rec.state === 'failed') {
            report({ page: 'campaign', kind: 'fallback', phase: 'server making', message: rec.error ?? 'failed' })
            backToPhone(job)
          } else if (rec.state === 'making') patchJob(job.id, { status: 'working', phase: 'cutting', progress: rec.progress })
        }
      }
    } finally {
      talkLooking.current = false
    }
  }
  const talkTickRef = useRef(talkTick)
  talkTickRef.current = talkTick
  useEffect(() => {
    if (SERVER_MODE) return
    const timer = window.setInterval(() => void talkTickRef.current(), 3000)
    return () => window.clearInterval(timer)
  }, [])


  const planFor = (job: Job): (CampaignPlan & { pictureLag?: number }) | undefined => {
    const plan = job.day?.plan
    const cut = plan && job.day?.keep ? { ...plan, keep: job.day.keep } : plan
    // Fix sync's measure goes with the plan - to make() here, or in the
    // order to his Cutter server - so the picture meets his voice there too.
    // 0: checked and left as filmed - not checked again on the server.
    return cut && job.day?.pictureLag !== undefined ? { ...cut, pictureLag: job.day.pictureLag } : cut
  }

  /** Every word still in the video once it is cut: the ones he checked, or
   *  all heard - put through the cut again, so fixing the cuts after
   *  checking the captions takes out the words that went with them. All
   *  heard includes a retake he brought back on the timeline (retakes.heardIn). */
  const captionWordsFor = (job: Job, plan: CampaignPlan): CaptionWord[] =>
    captionWords(job.day?.captions ?? heardIn(plan, job.day?.plan?.keep ?? plan.keep, plan.keep), plan.keep, { rough: !plan.aligned })

  /** The captions burned into a video: every word he checked (or, if he
   *  never opened them, every word heard) said after the headline - or none,
   *  when he chose to make it without. */
  /** Whether a video gets captions: the Settings toggle, unless he already
   *  checked this video's captions - those are his work and go on whatever
   *  the toggle says now. (A video he approved without captions says so in
   *  its day, and captionsFor returns none for it.) */
  const wantsCaptions = (job: Job): boolean => captionsRef.current || Boolean(job.day?.captions && !job.day.noCaptions)

  const captionsFor = (job: Job, plan: CampaignPlan): CaptionWord[] => {
    if (job.day?.noCaptions) return []
    const all = captionWordsFor(job, plan)
    if (job.day?.hookCaptions) return all
    return captionedIndices(all, plan.keep, hookFor(job)).map((i) => all[i])
  }

  /** Sends a finished video to Postiz, when this phone posts its campaign.
   *  The plain cut never goes by itself - it is missing the look - but can
   *  be sent from its row. */
  /** An edited video replaces the post it was made again from, when that has
   *  not gone out: the old post is rejected (taken out of Postiz if it was
   *  already scheduled) once the new one is on the server - the key returned
   *  goes with the new one's send (outbox.retireReplaced). Rejected before,
   *  a send that stalled left nothing at all. One due too soon to wait is
   *  rejected now, as before; one already posted can't be taken back, so the
   *  new one goes out as a post of its own - said. */
  const retireOld = async (job: Job): Promise<string | undefined> => {
    if (!job.replaces) return
    try {
      const posts = await listPosts(true).catch(() => lastPosts())
      const old = posts.find((p) => p.key === job.replaces)
      if (!old || old.status === 'rejected') return
      const wentOut = old.status === 'posted' || (old.status === 'scheduled' && old.postAt !== null && new Date(old.postAt).getTime() <= Date.now())
      if (wentOut) {
        setNotice('The first version was already posted, so the edited one goes out as a new post.')
        return
      }
      if (!replaceNow(old)) return old.key
      await postAction('reject', old.id)
      await forgetSend(old.key).catch(() => {})
    } catch (error) {
      setNotice(`The edited video was sent, but the old post could not be removed - reject it in Posts. (${error instanceof Error ? error.message : String(error)})`)
    }
  }

  /** Bumped when a format video is kept or scheduled: Formats reads them again. */
  const [heldVersion, setHeldVersion] = useState(0)
  // Tribe (tribe.ts): on in Settings, a purple campaign and its own tab.
  const [tribe, setTribe] = useState(tribeOn)
  /** A Two of you video's captions to fix, from the Trybe tab (BatchView). */
  const [twinFix, setTwinFix] = useState<{ campaignId: string; combo: string } | null>(null)
  /** A copy of a shared format just added (Settings, Shared formats): opened on the Batch tab. */
  const [openCopy, setOpenCopy] = useState<{ campaignId: string; formatId: string } | null>(null)
  // Spelled Trybe (his correction, 2026-11-27): a campaign made as "Tribe" renamed once.
  useEffect(() => {
    const old = campaigns ? tribeCampaign(campaigns) : undefined
    if (!old || old.name !== 'Tribe') return
    const renamed = { ...old, name: 'Trybe', angles: old.angles.map((a) => (a.name === 'Tribe' ? { ...a, name: 'Trybe' } : a)) }
    void saveCampaign(renamed).then((saved) => setCampaigns((cs) => (cs ? cs.map((c) => (c.id === saved.id ? saved : c)) : cs)))
  }, [campaigns])
  useEffect(() => {
    if (!tribe || !campaigns || tribeCampaign(campaigns)) return
    void saveCampaign(newTribeCampaign()).then((made) => setCampaigns((cs) => (cs && !tribeCampaign(cs) ? ordered([made, ...cs]) : cs)))
  }, [tribe, campaigns])
  /** A Tribe video made: kept with its recording until he marks it approved. */
  const holdTribeVideo = async (job: Job, result: CampaignResult, plan: CampaignPlan | null): Promise<void> => {
    const held = { transcript: transcriptOf(job, result, plan), headline: result.headline, duration: result.newDurationSec, size: result.blob.size }
    if (!(await holdTribe(job.id, result.blob, held))) {
      setNotice(`${job.name} is made, but the phone had no room to keep it - save it from the Trybe tab before you close the app.`)
    } else if (backupOn()) {
      // Up to his own server too, in the background (tribeBackup.ts).
      void backUp(job.id)
        .then(() => setHeldVersion((v) => v + 1))
        .catch(() => undefined)
    }
    setHeldVersion((v) => v + 1)
  }
  /** Tribe asked for a change: the video back on Videos, its edit screen open. */
  const editTribe = async (id: string) => {
    const reopened = await reopenJob(id, '')
    if (!reopened) {
      setNotice("This Trybe video's recording is no longer on the phone - it can be saved, not edited again.")
      return
    }
    const restored = restoredJob(reopened)
    setJobs((js) => [restored, ...js.filter((j) => j.id !== restored.id)])
    setTab('videos')
    setOpenFull((all) => new Set(all).add(restored.id))
    setFromQuestions(false)
    setReviewing([restored.id])
  }
  /** A format's take, made: kept on the phone with what its post needs (the
   *  words heard, for the caption), not sent, until he schedules it from the
   *  Formats tab. */
  /** The words heard in a video, for its caption to be written from. */
  const transcriptOf = (job: Job, result: CampaignResult, plan: CampaignPlan | null): string =>
    plan
      ? captionWordsFor(job, plan)
          .map((w) => w.text.trim())
          .filter(Boolean)
          .join(' ')
      : (result.said ?? '')
  const holdFormat = async (job: Job, result: CampaignResult, plan: CampaignPlan | null, plain = false): Promise<void> => {
    const transcript = transcriptOf(job, result, plan)
    const held = { transcript, headline: result.headline, duration: result.newDurationSec, size: result.blob.size, ...(plain ? { plain: true } : {}) }
    if (!(await holdMade(job.id, result.blob, held))) {
      setNotice(`${job.name} is made, but the phone had no room to keep it - save it to your phone from Formats before you close the app.`)
    }
    setHeldVersion((v) => v + 1)
  }

  /** Make on a format: a video for every opening not made yet, mixed from
   *  its script (formats.mixesOf) - its takes joined, listened to for the
   *  captions, made with the format's look and clips, and kept, not sent,
   *  for the Formats tab. Each is keyed on what its opening is, so tapping
   *  twice never makes one twice. The jobs are saved before the script
   *  moves their openings out, and the openings go from the phone once no
   *  video still to be made needs them. Says how many. */
  const makeFormat = async (owner: Campaign, angle: Angle): Promise<number> => {
    const script = await loadFormatScript(angle.id)
    const mixes = mixesOf(script)
    if (mixes.length === 0) return 0
    const settings = { ...PRESETS[preset] }
    const have = new Set(jobsRef.current.map((j) => j.id))
    const added: Job[] = mixes
      .map((takes): Job => ({
        // An opening added again on purpose makes a video of its own.
        id: `format-${angle.id}-${takes[0].fp ?? takes[0].id}${takes[0].again ? `-${takes[0].again}` : ''}`,
        name: `${takes.map((t) => t.name.replace(/\.[^./]+$/, '')).join(' + ')}.mp4`,
        file: null,
        campaignId: owner.id,
        angleId: angle.id,
        label: labelOf(owner, angle),
        headlineText: '',
        settings,
        cleanSpeech,
        status: 'queued',
        phase: takes.length > 1 ? 'joining' : 'cutting',
        progress: 0,
        day: { approved: false, chosen: true },
        forFormat: angle.id,
        formatMix: takes,
        ...(takes.length > 1 ? { prejoin: { clips: takes.slice(1).map((t) => ({ name: t.name, type: t.type })) } } : {}),
      }))
      .filter((job) => !have.has(job.id))
    await Promise.all(
      added.map((job) =>
        persistJobRow({
          id: job.id,
          fileName: job.name,
          fileType: job.formatMix![0].type,
          campaignId: job.campaignId,
          angleId: job.angleId,
          headlineText: '',
          settings,
          cleanSpeech,
          day: job.day,
          forFormat: angle.id,
          formatMix: job.formatMix,
          ...(job.prejoin ? { prejoin: { clips: job.prejoin.clips } } : {}),
        }),
      ),
    )
    setJobs((current) => [...current, ...added])
    await saveFormatScript(afterMixing(script, mixes))
    await retireBankFiles(mixes.map((takes) => takes[0].id))
    sweepBank()
    return added.length
  }

  /** Returns whether it went: false when nothing here sends it. */
  const sendToPostiz = (job: Job, campaign: Campaign, result: CampaignResult, byHand = false): boolean => {
    const local = postingHere()
    if (!local || (!byHand && (result.lookFailed || !sendsFrom(campaign, local)))) return false
    const plan = planFor(job)
    const transcript = plan
      ? captionWordsFor(job, plan)
          .map((w) => w.text.trim())
          .filter(Boolean)
          .join(' ')
      : (result.said ?? '')
    const retired = retireOld(job)
    // Talking head or reaction, for the campaign's caption text of that kind.
    const kindNow = (async () => {
      const bank = job.batch?.format ? await loadBatchBank(job.campaignId).catch(() => null) : null
      const format = bank && job.batch?.format ? formatsOf(bank).find((f) => f.id === job.batch!.format) : null
      return postKind({
        format,
        ...(format || !job.montage?.bank ? {} : { talks: Boolean(job.montage.bank.voice || job.montage.bank.reaction.talks) }),
        noSpeech: Boolean(job.day?.noSpeech),
        reactionCampaign: isReaction(campaign),
      })
    })()
    const queued = Promise.all([retired, kindNow]).then(([later, kind]) => queueSend(
      {
        key: postKeyOf(job.id, job.version),
        ...(later ? { replaces: later } : {}),
        profileId: local.profile.id,
        campaign: { id: campaign.id, name: campaign.name, posting: campaign.posting ?? NO_POSTING },
        meta: {
          transcript,
          headline: result.headline,
          duration: result.newDurationSec,
          fileName: job.name,
          later: job.later === true,
          kind,
          // A Trial loop's video waits for his yes like any batch video,
          // until 3 copies of its viral reel have it (postiz trustKey).
          ...(job.batch ? { batch: job.batch } : {}),
        },
      },
      result.blob,
    ).then(async () => {
      // Its sound without the music, so the music can be changed later.
      if (result.voiceOnly) await keepVoiceOnly(postKeyOf(job.id, job.version), result.voiceOnly).catch(() => {})
      return true
    })).catch((error: unknown) => {
      const why = error instanceof Error ? error.message : String(error)
      report({ page: 'campaign', kind: 'failed', phase: 'posting', message: `Could not keep a copy to send: ${why}` })
      setNotice(`${job.name} is made but not on its way: a copy to send couldn't be kept (${why}). Open it and tap Send to Postiz to try again.`)
      return false
    })
    copying.current.set(job.id, queued)
    void queued.finally(() => copying.current.delete(job.id))
    return true
  }

  // The videos whose captions are being checked, one after another; the
  // first is the one on screen.
  const [reviewing, setReviewing] = useState<string[] | null>(null)
  // The round on the edit screen as it is now, its video on screen first -
  // for what runs a moment later (setHookCaptions).
  const reviewingRef = useRef(reviewing)
  reviewingRef.current = reviewing
  /** Campaigns whose batch videos go first in the phone's line (Make now on
   *  the Batch tab, his ask 2026-11-15): from the tap - before its videos are
   *  even queued (`seen` once they are) - until none of them is waiting. */
  const [rush, setRush] = useState<{ id: string; at: number; seen: boolean }[]>([])
  // The video whose cuts are being fixed by hand - over the list, or over
  // the caption check it was opened from.
  const [cutting, setCutting] = useState<{ id: string } | null>(null)
  /** An edit screen, cuts editor or campaign editor is open (restartPage waits). */
  const inEditor = useRef(false)
  inEditor.current = reviewing !== null || cutting !== null || editing !== null
  /** On a screen he is in the middle of (approving, a question, setting
   *  posting up): set where the screen is picked, below. */
  const inFlowRef = useRef(false)
  // A new version downloaded: the batch makes no new video, and once the one
  // being made is done the Cutter starts again into it (restartPage, the
  // same safe moment as after a stall) and carries on where it was. Waiting
  // for an empty queue meant never, with a batch topping itself up - his
  // friend's phone stayed days behind.
  const [updateWaiting, setUpdateWaiting] = useState(updateDownloaded)
  useEffect(() => {
    const onReady = () => setUpdateWaiting(true)
    window.addEventListener(UPDATE_READY_EVENT, onReady)
    return () => window.removeEventListener(UPDATE_READY_EVENT, onReady)
  }, [])
  // Videos about to be checked, waiting on whether the hook gets captions.
  const [asking, setAsking] = useState<string[] | null>(null)
  /** Captions on the hook as set on the questions page: it changes what
   *  Claude reads, and Claude starts as the page opens. */
  const [askHook, setAskHook] = useState(lastHookChoice)
  /** The edit screen open came from the questions page: its Back goes back
   *  there, not to the list (his ask, 2026-12-15 - editRoundTrip.ts). */
  const [fromQuestions, setFromQuestions] = useState(false)
  /** Claude's caption checks this session (captionCheck.ts): started on the
   *  questions page, taken by the edit screen, never asked twice. */
  const [captionChecks] = useState(() => new CaptionChecks((input) => recheckCaptions(input.phrases, input.vocabulary, input.campaign, input.context)))
  // Dropped videos that are not 9:16, waiting for: cut them too, or only 9:16?
  const [askWide, setAskWide] = useState<{ order: { file: File; filming: Filming }[]; names: string[] } | null>(null)
  // A made batch video being fixed: its headline and track.
  const [batchEditing, setBatchEditing] = useState<{
    id: string
    postKey: string
    name: string
    headline: string
    music: BankFile | null
    options: BankFile[]
    posted: boolean
  } | null>(null)
  // Posting to Postiz: this phone's setup, the Posts screen, the keys.
  const [posting, setPosting] = useState<LocalPosting | null>(postingHere)
  // Videos added while this is on are for the next days: they take their
  // campaign's times from tomorrow instead of all going out today.
  const [settingUpPosting, setSettingUpPosting] = useState(false)
  /** The Cutter's own camera (Recorder.tsx) is open. */
  const [recordingOpen, setRecordingOpen] = useState(false)
  // Your voice (VoiceSetup.tsx), from the reminder on the Videos tab.
  const [voiceOpen, setVoiceOpen] = useState(false)
  /** What he just recorded, by its name: opened in the timeline editor by
   *  itself once it is cut (his ask, 2026-11-03: ✓ brings him there). */
  const [editorWanted, setEditorWanted] = useState<string | null>(null)
  /** Videos whose edit screen opens on the timeline, not the quick check. */
  const [openFull, setOpenFull] = useState<Set<string>>(() => new Set())
  const [push, setPush] = useState<PushState>('off')
  const [toApprove, setToApprove] = useState(() => lastPosts().filter((p) => p.status === 'waiting').length)
  const [outgoing, setOutgoing] = useState(sending)
  // Finished videos still being copied for Postiz: their cut stays until
  // the copy is made, whatever is cleared meanwhile.
  const copying = useRef(new Map<string, Promise<boolean>>())
  // Caption fixes are written to disk a moment after each change - see the
  // caption check below.
  const captionSaveTimer = useRef(0)
  // The words the edit screen's phrases were made from, kept while he fixes
  // them (hookChoice.checkingFor).
  const toCheck = useRef<Checking | null>(null)
  // Claude's check of the rest of a round, started again a moment after the
  // hook is switched on the edit screen (setHookCaptions).
  const roundRecheck = useRef(0)
  const [tab, setTab] = useState<Tab>(() => (window.location.hash.startsWith('#posts') ? 'posts' : window.location.hash === '#analytics' ? 'analytics' : 'videos'))
  const voiceAsk = useMemo(() => voiceReminder(), [voiceOpen, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  // Posts is a tab of its own now (TabBar): opening it is going to it.
  const showPosts = tab === 'posts'
  const setShowPosts = useCallback((on: boolean) => setTab(on ? 'posts' : 'videos'), [])
  const [openCampaignId, setOpenCampaignId] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  // Videos just added: looked at at once, not in up to 3 s.
  const listenCandidates = jobs.filter(listensOnServer).length
  useEffect(() => {
    if (listenCandidates > 0) void talkTickRef.current()
  }, [listenCandidates])
  /** Posts being made again (Edit again): kept out of Posts and its count
   *  until the new version is sent and replaces them. */
  const remaking = useMemo(() => jobs.flatMap((j) => (j.replaces ? [j.replaces] : [])), [jobs])
  const remakingRef = useRef(new Set<string>())
  remakingRef.current = new Set(remaking)
  const jobsRef = useRef(jobs)
  jobsRef.current = jobs
  const [bank, setBank] = useState<BankPicture[]>([])
  // Videos joined on before and after his own, kept on this phone: every
  // clip there is, and which ones each angle uses. See clips.ts.
  const [clipList, setClipList] = useState<ClipInfo[]>([])
  const [angleClips, setAngleClips] = useState<Record<string, AngleClips>>({})
  const [session, setSession] = useState<Session | null>(currentSession)
  const [showSignIn, setShowSignIn] = useState(false)
  const [syncState, setSyncState] = useState<SyncState>(() => (currentSession() ? { kind: 'syncing' } : { kind: 'signed-out' }))
  const [mode, setModeState] = useState<Mode>(rememberedMode)
  const setMode = (next: Mode) => {
    setModeState(next)
    // Only the lasting choice is kept: a one-off flow - clips, joining - is
    // not where the page should open tomorrow.
    if (next !== 'one' && next !== 'day') return
    try {
      localStorage.setItem(MODE_KEY, next)
    } catch {
      // Just won't be remembered.
    }
  }
  const [notice, setNotice] = useState<string | null>(null)

  // Made videos whose recording is still on the phone, so they can be edited
  // and made again: job id -> when made. They go once their post has gone
  // out and EDIT_WINDOW_MS has passed (store.stillKept).
  const [editable, setEditable] = useState<Record<string, number>>({})
  // Made videos sent nowhere, kept for days - shown after a restart so they
  // can still be given a campaign.
  const [notMadeSent, setNotMadeSent] = useState<PendingJob[]>([])
  const sweepBankRef = useRef<() => void>(() => {})
  const refreshEditable = useCallback(async () => {
    // Kept as long as their post hasn't gone out, whatever the window.
    const goingOut = goingOutJobs(lastPosts())
    if ((await expireMade(Date.now(), goingOut).catch(() => 0)) > 0) sweepBankRef.current()
    setEditable(await editableJobs(Date.now(), goingOut).catch(() => ({})))
    setNotMadeSent(await madeNotSent().catch(() => []))
  }, [])
  useEffect(() => {
    void refreshEditable()
    // A minute in, out of the way of whatever opening the page started.
    const storage = window.setTimeout(() => void reportStorage().catch(() => {}), 60_000)
    const timer = window.setInterval(() => void refreshEditable(), 5 * 60 * 1000)
    return () => {
      window.clearTimeout(storage)
      window.clearInterval(timer)
    }
  }, [refreshEditable])
  const [phoneProblem, setPhoneProblem] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  const processing = useRef(false)
  const persisting = useRef(new Map<string, Promise<unknown>>())
  /** Starting the page again (restartPage), or the phone's storage or video
 *  maker not answering (mediaProbe): nothing new is begun meanwhile. */
  const restarting = useRef(false)
  /** The page again, fresh - once nothing would be lost: not while he types,
   *  picks videos, or a video is still being kept on the phone. Every video
   *  not finished is picked up again on the load. */
  const restartPage = () => {
    restarting.current = true
    const go = async () => {
      const active = document.activeElement as HTMLElement | null
      const typing = active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.type !== 'file') || Boolean(active?.isContentEditable)
      // Nor over an open edit screen or editor, or a screen he is going
      // through: what he has done there is written only when he finishes,
      // and a reload would lose it.
      if (document.visibilityState !== 'visible' || typing || inEditor.current || inFlowRef.current) return void window.setTimeout(() => void go(), 2000)
      await pickQuiet()
      await within(Promise.allSettled([...persisting.current.values(), ...copying.current.values()]), 60_000, undefined)
      reloadIntoUpdate()
    }
    // A moment for him to read why, and for the report to be kept.
    window.setTimeout(() => void go(), 2500)
  }
  // Read by the queue when a video's turn comes, so an edit to an angle
  // reaches every video of it that has not started yet.
  const campaignsRef = useRef<Campaign[]>([])
  campaignsRef.current = campaigns ?? []
  const bankRef = useRef<BankPicture[]>([])
  const videoBank = useVideoBank()
  const videoBankRef = useRef<BankVideo[]>(videoBank)
  videoBankRef.current = videoBank
  /** The video bank for the edit screen's + Overlay, each with its still:
   *  the campaign's own videos first, then the shared ones. */
  const videoBankChoices = useMemo(
    () => videoBank.map((v) => ({ id: v.id, name: v.name, seconds: v.seconds, campaignId: v.campaignId, loadStill: () => posterOf(v) })),
    [videoBank],
  )
  const editorVideos = (campaignId: string) => {
    const mine = videoBankChoices.filter((v) => !v.campaignId || v.campaignId === campaignId)
    return [...mine.filter((v) => v.campaignId), ...mine.filter((v) => !v.campaignId)]
  }
  bankRef.current = bank

  const campaign = useMemo(() => campaigns?.find((c) => c.id === campaignId) ?? null, [campaigns, campaignId])
  const angle = useMemo(
    () => campaign?.angles.find((a) => a.id === angleId) ?? campaign?.angles[0] ?? null,
    [campaign, angleId],
  )

  /** Makes this campaign and angle the ones videos are added for. */
  const select = useCallback((next: Campaign | null, nextAngle?: Angle | null) => {
    const chosen = nextAngle ?? next?.angles[0] ?? null
    setCampaignId(next?.id ?? null)
    setAngleId(chosen?.id ?? null)
    setHeadlineText(chosen?.headline.text ?? '')
    if (next) remember(next.id, chosen?.id ?? null)
  }, [])
  // An angle the other phone removed: the angle and headline new videos are
  // added for follow what is really there, not the deleted one's.
  useEffect(() => {
    if (campaign && angleId && !campaign.angles.some((a) => a.id === angleId)) select(campaign, campaign.angles[0] ?? null)
  }, [campaign, angleId, select])

  /** Reads campaigns and the bank again - after the shared login brought
   *  changes - keeping what is selected when it still exists. */
  const reload = useCallback(async () => {
    const [stored, fetched] = await Promise.all([loadCampaigns(), loadBank()])
    // Pictures the CUTTER bot added come at full size: made video-sized here
    // once (the Cutter server only reads, and leaves that to the phones).
    const loadedBank = SERVER_MODE ? fetched : await shrinkBotPictures(fetched).catch(() => fetched)
    const loaded = ordered(stored.some((c) => c.general) ? stored : [...stored, generalCampaign()])
    setCampaigns(loaded)
    setBank(loadedBank)
    setCampaignId((id) => (loaded.some((c) => c.id === id) ? id : (loaded[0]?.id ?? null)))
  }, [])

  const runSync = useCallback(() => {
    if (!currentSession()) return
    setSyncState({ kind: 'syncing' })
    // The music bank everyone shares goes its own way, beside the setups.
    void syncSongs().catch(() => {})
    syncNow()
      .then(async (changed) => {
        if (changed) await reload()
        setSyncState({ kind: 'synced', at: Date.now() })
      })
      .catch((err: unknown) => {
        if (err instanceof CloudError && err.message === 'signed-out') {
          setSession(null)
          setSyncState({ kind: 'signed-out' })
        } else setSyncState({ kind: 'waiting', reason: err instanceof Error ? err.message : String(err) })
      })
  }, [reload])

  // Changes go out a moment after they are made; the other phone's come in
  // on opening, on coming back to the app, and when the signal returns.
  useEffect(() => {
    let timer = 0
    whenChangedLocally(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(runSync, 1500)
    })
    const onVisible = () => document.visibilityState === 'visible' && runSync()
    window.addEventListener('online', runSync)
    document.addEventListener('visibilitychange', onVisible)
    runSync()
    return () => {
      window.clearTimeout(timer)
      whenChangedLocally(() => {})
      window.removeEventListener('online', runSync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [runSync])

  // On the Cutter server the page stays open for days: what he changes on a
  // phone - a campaign's look, its posting times and accounts - is read again
  // every few minutes, as a phone does each time it is opened.
  useEffect(() => {
    if (!SERVER_MODE) return
    const timer = window.setInterval(() => {
      runSync()
      if (postingHere()) void refreshProfile().then(() => setPosting(postingHere())).catch(() => {})
    }, 5 * 60_000)
    return () => window.clearInterval(timer)
  }, [runSync])

  // Posting: finished videos keep going up whenever the page is open; the
  // profile and the notification address are brought up to date on
  // opening; the Posts screen opens from a notification.
  useEffect(() => startSending(), [])
  useEffect(() => watchSending(() => setOutgoing(sending())), [])
  // The server can say the profile is gone from inside any call; the screen
  // follows, instead of offering Send buttons that then fail.
  useEffect(() => watchPosting(() => setPosting(postingHere())), [])
  // Signed in with no posting on this phone (signed out, or its storage
  // gone): the login's posting taken back from the server by itself - his
  // keys stay sealed there, nothing to type again (his report, 2026-12-04).
  useEffect(() => {
    if (postingHere() || !session) return
    void findMyPosting().catch(() => {})
  }, [session])
  // His voices and his server's and engine's addresses: put back from his
  // login when this phone lost them, then kept with it as they change
  // (setupBackup.ts). Never on the Cutter server itself: its storage is its own.
  useEffect(() => {
    if (!session || SERVER_MODE) return
    let stop = false
    void restoreSetup()
      .then((back) => {
        if (stop || !back) return
        window.dispatchEvent(new Event(SERVER_URL_EVENT))
        setNotice('Your voices and your server came back from your login.')
      })
      .catch(() => {})
      .finally(() => {
        if (!stop) void backUpSetup().catch(() => {})
      })
    const every = window.setInterval(() => void backUpSetup().catch(() => {}), 5 * 60_000)
    return () => {
      stop = true
      window.clearInterval(every)
    }
  }, [session])
  useEffect(() => {
    void pushState().then(setPush)
    if (!postingHere()) return
    void refreshProfile()
      .then(() => setPosting(postingHere()))
      .catch(() => setPosting(postingHere()))
    void refreshPush()
  }, [])
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; hash?: string } | null
      if (data?.type !== 'open') return
      // "Change the format now" opens Analytics, where the accounts are.
      if (data.hash === '#analytics') {
        setTab('analytics')
        return
      }
      setShowPosts(true)
      // A notification about one post ("didn't go out") opens it there.
      if (data.hash && data.hash.startsWith('#posts/')) {
        history.replaceState(null, '', `${window.location.pathname}${data.hash}`)
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      }
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [])
  // How many posts wait for him, for the line on the Videos screen.
  const countPosts = useCallback(() => {
    if (!postingHere()) return
    void listPosts()
      .then((posts) => setToApprove(posts.filter((p) => p.status === 'waiting' && !isBeingRemade(p, remakingRef.current)).length))
      .catch(() => {})
  }, [])
  const sentNow = outgoing.filter((o) => o.entry.state === 'sent').length
  useEffect(() => {
    countPosts()
    const onVisible = () => document.visibilityState === 'visible' && countPosts()
    const timer = window.setInterval(() => document.visibilityState === 'visible' && countPosts(), 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [countPosts, showPosts, sentNow])

  useEffect(() => {
    let cancelled = false
    void isSilenceCutSupported().then((ok) => {
      if (!cancelled) setSupported(ok)
    })
    void loadBank()
      .then((loaded) => !cancelled && setBank(loaded))
      .catch(() => {})
    void loadCampaigns().then(async (stored) => {
      // General is always there, for videos with no campaign in them.
      let loaded = stored
      if (!stored.some((c) => c.general)) {
        const general = await saveCampaign(generalCampaign(), { asIs: true }).catch(() => generalCampaign())
        loaded = [...stored, general]
      }
      loaded = ordered(loaded)
      if (cancelled) return
      setCampaigns(loaded)
      const last = remembered()
      const chosen = loaded.find((c) => c.id === last.campaignId) ?? loaded[0] ?? null
      select(chosen, chosen?.angles.find((a) => a.id === last.angleId))
    })
    return () => {
      cancelled = true
    }
  }, [select])

  useEffect(() => {
    void listClips().then(setClipList).catch(() => {})
    void loadAngleClips().then(setAngleClips).catch(() => {})
  }, [])
  // Once a visit, the clips nothing uses any more are let go - once the
  // campaigns are known, so no angle's clips are mistaken for unused.
  const tidied = useRef(false)
  useEffect(() => {
    if (tidied.current || !campaigns || campaigns.length === 0) return
    tidied.current = true
    void tidyClips(campaigns.flatMap((c) => c.angles.map((a) => angleKey(c.id, a.id))))
      .then(async () => {
        setClipList(await listClips())
        setAngleClips(await loadAngleClips())
      })
      .catch(() => {})
  }, [campaigns])

  /** A clip picked for one video: a clip's id, "none", or "" for its
   *  angle's own again. */
  const setClip = (id: string, place: ClipPlace, choice: string) => {
    const job = jobsRef.current.find((j) => j.id === id)
    if (!job?.day) return
    const clips: JobClips = { ...job.day.clips }
    if (choice) clips[place] = choice
    else delete clips[place]
    const day = { ...job.day, clips: clips.before || clips.after || clips.cues ? clips : undefined }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** A video before or after with its sound off or on - for this video, and
   *  the angle's next ones. */
  const setClipMute = (id: string, place: ClipPlace, muted: boolean) => {
    const job = jobsRef.current.find((j) => j.id === id)
    if (!job?.day) return
    keepClipMuted(job.campaignId, job.angleId, place, muted)
    const clips: JobClips = { ...job.day.clips, mute: { ...job.day.clips?.mute, [place]: muted } }
    const day = { ...job.day, clips }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** A video's clips before and after as the edit screen's timeline sets
   *  them (his ask, 2026-12-15: the white + at each end, Delete, Muted, Undo
   *  and Redo) - the questions page's own choices (setClip, setClipMute),
   *  each change written whole at once, so two in one tap both land. */
  const setEndClips = (id: string, state: EndState) => {
    const job = jobsRef.current.find((j) => j.id === id)
    if (!job?.day) return
    const next = withEnds(job.day.clips, state, (place) => clipMuted(job.day?.clips?.mute?.[place], job.campaignId, job.angleId, place))
    // Its sound, as on the questions page: for the angle's next videos too.
    for (const place of next.sound) keepClipMuted(job.campaignId, job.angleId, place, state.mute[place] === true)
    const day = { ...job.day, clips: next.clips }
    jobsRef.current = jobsRef.current.map((j) => (j.id === id ? { ...j, day } : j))
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** The angle's videos in the middle left off one video, or put back on. */
  const setCuesOff = (id: string, off: boolean) => {
    const job = jobsRef.current.find((j) => j.id === id)
    if (!job?.day) return
    const clips: JobClips = { ...job.day.clips }
    if (off) clips.cues = 'none'
    else delete clips.cues
    const day = { ...job.day, clips: clips.before || clips.after || clips.cues ? clips : undefined }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** The angle's videos in the middle, and whether this video says each one's phrase. */
  const cuesOf = (job: Job) => {
    const plan = planFor(job)
    const words = plan ? captionWordsFor(job, plan) : []
    return (angleClips[angleKey(job.campaignId, job.angleId)]?.cues ?? []).map((cue) => {
      const clip = clipList.find((c) => c.id === cue.clip)
      return { phrase: cue.phrase, clipName: clip ? clipName(clip) : 'a clip no longer on this phone', said: findPhrase(words, cue.phrase) >= 0 }
    })
  }

  /** Keeps a clip from the phone, to join onto videos. */
  const newClip = async (file: File): Promise<ClipInfo> => {
    const clip = await addClip(file)
    setClipList(await listClips().catch(() => [clip]))
    return clip
  }

  /** A video's Add list - talking-head videos only; a reaction has its own
   *  two parts. Defined before the rows that call it while rendering. */
  const clipsField = (job: Job, compact = false) =>
    job.reaction || !job.day ? undefined : (
      <ClipsField
        picks={job.day.clips ?? {}}
        angle={angleClips[angleKey(job.campaignId, job.angleId)] ?? {}}
        all={clipList}
        compact={compact}
        onPick={(place, choice) => setClip(job.id, place, choice)}
        onNew={async (place, file) => {
          const clip = await newClip(file)
          setClip(job.id, place, clip.id)
        }}
        cues={cuesOf(job)}
        cuesOff={job.day.clips?.cues === 'none'}
        onCuesOff={(off) => setCuesOff(job.id, off)}
        muted={(place) => clipMuted(job.day?.clips?.mute?.[place], job.campaignId, job.angleId, place)}
        onMute={(place, muted) => setClipMute(job.id, place, muted)}
      />
    )

  /** A recording that can be joined with another: listened to, waiting
   *  for him, and not a reaction (those have two parts of their own). */
  const joinable = (j: Job) => j.status === 'sorted' && !j.reaction && Boolean(j.day?.plan)

  /** One video filmed as two recordings: the second goes after the first.
   *  The two rows become one, put together in the queue like any work, and
   *  the recordings are kept, hidden, until it is made - so it can be split
   *  apart again. */
  const joinVideos = (firstId: string, secondId: string) => {
    const a = jobsRef.current.find((j) => j.id === firstId)
    const b = jobsRef.current.find((j) => j.id === secondId)
    if (!a || !b || a === b || !joinable(a) || !joinable(b)) return
    const id = `${Date.now()}-${nextId++}`
    const day: NonNullable<Job['day']> = {
      approved: false,
      ...(a.day!.chosen ? { chosen: true } : {}),
      ...(a.day!.guess ? { guess: { ...a.day!.guess, sure: true } } : {}),
      ...(a.day!.music ? { music: a.day!.music } : {}),
      ...(a.day!.clips ? { clips: a.day!.clips } : {}),
      // What he already answered about the first part holds for the whole.
      ...(a.day!.hookCaptions !== undefined ? { hookCaptions: a.day!.hookCaptions } : {}),
      ...(a.day!.noCaptions ? { noCaptions: true } : {}),
      parts: [a.id, b.id],
    }
    const joined: Job = {
      id,
      name: `${a.name} + ${b.name}`,
      file: null,
      campaignId: a.campaignId,
      angleId: a.angleId,
      label: a.label,
      headlineText: a.headlineText,
      settings: a.settings,
      cleanSpeech: a.cleanSpeech,
      status: 'queued',
      phase: 'joining',
      progress: 0,
      day,
      ...(a.later || b.later ? { later: true } : {}),
    }
    setJobs((current) =>
      current.flatMap((j) => {
        const hidden = j.id === a.id || j.id === b.id ? { ...j, status: 'joined' as const, joinedInto: id } : j
        return j.id === a.id ? [joined, hidden] : [hidden]
      }),
    )
    persisting.current.set(
      id,
      persistJoined({
        id,
        fileName: joined.name,
        fileType: 'video/mp4',
        campaignId: joined.campaignId,
        angleId: joined.angleId,
        headlineText: joined.headlineText,
        settings: joined.settings,
        cleanSpeech: joined.cleanSpeech,
        day,
        ...(joined.later ? { later: true } : {}),
      }).catch(() => {}),
    )
  }

  /** Takes a joined video apart: its recordings come back where they were. */
  const splitVideo = (id: string, why?: string) => {
    const joined = jobsRef.current.find((j) => j.id === id)
    const parts = joined?.day?.parts
    if (!joined || !parts) return
    setJobs((js) =>
      js
        .filter((j) => j.id !== id)
        .map((j) => (parts.includes(j.id) ? { ...j, status: j.day?.plan ? ('sorted' as const) : ('queued' as const), joinedInto: undefined } : j)),
    )
    if (joined.joinedAs) void forgetCut(joined.joinedAs)
    void (persisting.current.get(id) ?? Promise.resolve()).then(() => splitJoined(id))
    if (why) setNotice(why)
  }

  /** Puts a joined video's recordings together into one file and moves what
   *  was heard in each to its place in it. If it can't, the recordings come
   *  back as they were: a join never costs a video. */
  /** Recordings he joined before anything else, put together into one video
   *  that then goes on like any he drops in: heard, sorted, checked. A
   *  failure keeps the recordings, so Try again joins them again. */
  const joinFirst = async (
    next: Job,
    setPhase: (phase: JobPhase, progress: number) => void,
    watched: <T>(work: Promise<T>) => Promise<T>,
    interrupted: () => boolean,
  ): Promise<void> => {
    const parts = next.prejoin!
    // A format video's takes are the format's, read one at a time.
    const mix = next.formatMix
    try {
      const first = next.file ?? (mix ? await bankFileOf(mix[0]) : await loadJobFile(next.id))
      if (!first) throw new SilenceCutError('The first recording is no longer on this phone. Remove this video and join them again.')
      const rest: File[] = []
      for (const [i, clip] of parts.clips.entries()) {
        const file =
          parts.files?.[i] ?? (mix ? await bankFileOf(mix[i + 1]) : await loadMontageFile(next.id, i + 1, clip.name, clip.type).catch(() => null))
        if (!file) throw new SilenceCutError(`Recording ${i + 2} is no longer on this phone. Remove this video and join them again.`)
        rest.push(file)
      }
      setPhase('joining', 0)
      const joined = await watched(joinRecordings([first, ...rest], (f) => setPhase('joining', f)))
      const file = new File([joined.blob], next.name, { type: 'video/mp4' })
      persisting.current.set(next.id, finishPrejoin(next.id, file))
      setJobs((js) =>
        js.map((j) =>
          j.id === next.id
            ? { ...j, file, prejoin: undefined, status: 'queued' as const, progress: 0, joinedAs: joined.storedAs, seconds: joined.duration }
            : j,
        ),
      )
      await resetAttempts(next.id)
    } catch (error) {
      if (pageLeaving()) return
      const why = error instanceof Error ? error.message : String(error)
      if (!(error instanceof SilenceCutError) && interrupted()) {
        // Taken away while the app was in the background: again on return.
        setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: 'queued' as const, progress: 0 } : j)))
        await resetAttempts(next.id)
        return
      }
      const message = error instanceof SilenceCutError ? why : `The recordings couldn't be put together (${why}). Try again.`
      setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: 'failed' as const, error: message } : j)))
      await recordFailure(next.id, message)
      report({ page: 'campaign', kind: 'failed', phase: 'joining', message: `Joining first failed: ${why}` })
    }
  }

  const joinParts = async (
    next: Job,
    setPhase: (phase: JobPhase, progress: number) => void,
    watched: <T>(work: Promise<T>) => Promise<T>,
    interrupted: () => boolean,
  ): Promise<void> => {
    const parts = (next.day?.parts ?? []).map((id) => jobsRef.current.find((j) => j.id === id))
    try {
      if (parts.some((p) => !p?.day?.plan)) throw new SilenceCutError('One of its recordings is no longer in the list.')
      const files = await Promise.all(parts.map(async (p) => p!.file ?? (await loadJobFile(p!.id))))
      if (files.some((f) => !f)) throw new SilenceCutError('One of its recordings is no longer on this phone.')
      setPhase('joining', 0)
      const joined = await watched(joinRecordings(files as File[], (f) => setPhase('joining', f)))
      const file = new File([joined.blob], next.name, { type: 'video/mp4' })
      persisting.current.set(next.id, keepJobVideo(next.id, file))
      const plan = joinPlans(
        parts.map((p) => planFor(p!)!),
        joined.offsets,
        joined.duration,
      )
      // Caption fixes made on a part come along; the joined video counts
      // as checked only when every part was.
      const captions = joinCaptions(
        parts.map((p) => ({ captions: p!.day?.captions, plan: planFor(p!)! })),
        joined.offsets,
        joined.duration,
      )
      const day = {
        ...next.day!,
        plan,
        ...(captions ? { captions, ...(parts.every((p) => p!.day?.checked) ? { checked: true } : {}) } : {}),
      }
      setJobs((js) =>
        js.map((j) => (j.id === next.id ? { ...j, status: 'sorted' as const, file, day, progress: 0, joinedAs: joined.storedAs } : j)),
      )
      await resetAttempts(next.id)
      await recordDay(next.id, day)
    } catch (error) {
      if (pageLeaving()) return
      const why = error instanceof Error ? error.message : String(error)
      if (!(error instanceof SilenceCutError) && interrupted()) {
        // Taken away while the app was in the background: again on return.
        setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: 'queued' as const, progress: 0 } : j)))
        await resetAttempts(next.id)
        return
      }
      report({ page: 'campaign', kind: 'failed', phase: 'joining', message: `Joining failed: ${why}` })
      splitVideo(next.id, `${next.name} couldn't be put together (${why}). The recordings are back as they were.`)
    }
  }

  // A video picked just before the page restarted never arrived; say so
  // rather than showing an empty list as if nothing happened.
  useEffect(() => {
    const lost = lostPick('campaign')
    if (lost) setNotice(lost)
    whenPickGoesWrong(setNotice)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadPendingJobs().then((pending) => {
      sweepBank()
      if (cancelled) return
      // After an update, check the phone - only when nothing is waiting to
      // be made, so the check never competes with a real video.
      if (pending.length === 0) {
        void checkPhone().then((problem) => !cancelled && setPhoneProblem(problem))
        return
      }
      const restored: Job[] = pending.map((p) => ({
        id: p.id,
        name: p.fileName,
        file: null,
        campaignId: p.campaignId,
        angleId: p.angleId,
        label: '',
        headlineText: p.headlineText,
        ...(p.headlineMine ? { headlineMine: true } : {}),
        ...(p.videoHeadline ? { videoHeadline: p.videoHeadline } : {}),
        ...(p.onServer ? { onServer: p.onServer } : {}),
        ...(p.ownEdit ? { ownEdit: p.ownEdit } : {}),
        ...(p.raw ? { raw: true as const } : {}),
        settings: p.settings,
        cleanSpeech: p.cleanSpeech,
        status: p.joinedInto
          ? ('joined' as const)
          : p.failed
          ? ('failed' as const)
          : p.attempts >= MAX_ATTEMPTS
            ? ('held' as const)
            : p.day?.plan
              ? p.day.approved
                ? ('approved' as const)
                : ('sorted' as const)
              : ('queued' as const),
        phase: 'cutting' as const,
        progress: 0,
        lastPhase: p.lastPhase,
        ...(p.failed ? { error: p.failed } : {}),
        ...(p.day ? { day: p.day } : {}),
        ...(p.later ? { later: true } : {}),
        ...(p.noCut ? { noCut: true } : {}),
        ...(p.version ? { version: p.version } : {}),
        ...(p.replaces ? { replaces: p.replaces } : {}),
        ...(p.joinedInto ? { joinedInto: p.joinedInto } : {}),
        ...(p.filmedAt !== undefined ? { filmedAt: p.filmedAt, seconds: p.seconds } : {}),
        ...(p.reaction ? { reaction: p.reaction } : {}),
        ...(p.montage ? { montage: p.montage } : {}),
        ...(p.batch ? { batch: p.batch } : {}),
        ...(p.forFormat ? { forFormat: p.forFormat } : {}),
        ...(p.formatMix ? { formatMix: p.formatMix } : {}),
        ...(p.prejoin ? { prejoin: p.prejoin } : {}),
      }))
      setJobs((current) => [...restored, ...current])
      const held = restored.filter((j) => j.status === 'held').length
      // Videos picked up again simply carry on: no note about it (his ask,
      // 2026-12-06: "Please stop saying ... picked up two videos that hadn't
      // finished. It's so useless."). Only stopped ones need him.
      if (held > 0) {
        setNotice(`${held} video${held === 1 ? ' is' : 's are'} stopped - by you, or because ${held === 1 ? 'it' : 'they'} stopped the page more than once. Start ${held === 1 ? 'it' : 'them'} by hand, or remove ${held === 1 ? 'it' : 'them'}.`)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // One at a time, as in the plain cutter: two renders at once on a phone
  // makes both slower and gets the tab killed for memory. Videos he has
  // approved go first - he is waiting on those - then the videos he just
  // added, to be listened to (he is waiting to check them), then anything
  // else he added by hand (a reaction, clips and music), and last the batch
  // and format videos the app makes by itself: those used to come before
  // the listening, and a batch topping itself up kept a video he had just
  // added at "Waiting to be listened to" for as long as the batch took.
  useEffect(() => {
    // Nothing starts in the background: iOS takes the video decoder away
    // from a hidden page, so it would only fail.
    if (processing.current || restarting.current || campaigns === null || !visible) return
    // A new version is waiting: nothing new starts, so it loads between two videos.
    if (updateWaiting) return
    // While he checks captions, only listening goes on - that is sound
    // alone. Making a video would have the page's decoder and the player on
    // screen fighting over the phone's video hardware.
    // A video the Cutter server is doing (talkLink.ts) is left to it - and
    // while enough wait for the server to take them, none is started here.
    const serverTakes = !SERVER_MODE && Boolean(serverUrl()) && !talkDown && toServer({ waiting: jobs.filter(listensOnServer).length, onServer: jobs.filter((j) => j.onServer === 'listen').length, serverUp: true })
    const here = jobs.filter((j) => !j.onServer && !(serverTakes && listensOnServer(j)))
    const next = reviewing
      ? here.find((j) => j.status === 'queued' && j.day && !j.day.parts && !j.prejoin)
      : (here.find((j) => j.status === 'approved') ??
        here.find((j) => j.status === 'queued' && j.batch && rush.some((r) => r.id === j.campaignId)) ??
        here.find((j) => j.status === 'queued' && j.day) ??
        here.find((j) => j.status === 'queued' && !j.day && !j.batch && !j.forFormat) ??
        here.find((j) => j.status === 'queued' && !j.day))
    if (!next) return
    processing.current = true

    const patch = (fields: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, ...fields } : j)))
    // Written by setPhase from inside the work, so not narrowed here.
    let phase = 'reading' as JobPhase
    // A video that stops moving with no error at all - the phone's encoder
    // or decoder going quiet - would otherwise sit at the same percent for
    // ever. After a stretch with no progress it is given up on and takes
    // the same way out as any failure: another go, the plain cut, Try again.
    let lastMoved = Date.now()
    const watched = <T,>(work: Promise<T>): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        lastMoved = Date.now()
        const timer = window.setInterval(() => {
          // Hidden, the work waits on purpose; that is not stalling.
          if (document.visibilityState !== 'visible') lastMoved = Date.now()
          else if (Date.now() - lastMoved > stallLimit(phase)) {
            window.clearInterval(timer)
            reject(new StallError(`The phone stopped ${PHASE_LABEL[phase]} - nothing moved for ${stallLimit(phase) / 1000} seconds`))
          }
        }, 5000)
        work.then(
          (value) => {
            window.clearInterval(timer)
            resolve(value)
          },
          (error: unknown) => {
            window.clearInterval(timer)
            reject(error)
          },
        )
      })
    const setPhase = (entered: JobPhase, progress: number) => {
      phase = entered
      lastMoved = Date.now()
      patch({ status: 'working', phase, progress })
      if (progress === 0) void recordPhase(next.id, phase)
    }
    const listening = next.day && next.status === 'queued'
    // Sending a finished video to TikTok puts this page in the background,
    // and iOS then takes its video decoder away: the video being made fails
    // with "Decoder failure". That is not the video's fault, so a video that
    // was hidden at any point goes back in line and starts again on return.
    let interrupted = document.visibilityState !== 'visible'
    traceReset()
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') interrupted = true
    }
    document.addEventListener('visibilitychange', onVisibility)
    // The video in hand, for falling back to the plain cut and for reports.
    let kept: File | null = null

    // One tab at a time (media/workLock.ts): another tab already on the
    // videos is left to it, and this one looks again in a moment.
    void withWorkLock(async () => {
      setNotice((current) => (current === BUSY_ELSEWHERE ? null : current))
      try {
        // A stuck save never holds a video up: it is made from the copy in
        // hand either way.
        await within(persisting.current.get(next.id) ?? Promise.resolve(), 60_000, undefined)
        persisting.current.delete(next.id)
        const allowed = await claimAttempt(next.id)
        if (!allowed) {
          patch({ status: 'held', error: 'This one stopped the page twice, so it has been left alone.' })
          return
        }
        if (next.prejoin) {
          await joinFirst(next, setPhase, watched, () => interrupted)
          return
        }
        if (next.day?.parts && !next.day.plan) {
          await joinParts(next, setPhase, watched, () => interrupted)
          return
        }
        // A batch video's first clip is its reaction, read from the bank; a
        // one-line format's video is its take, read from the format's keeping
        // (several takes were joined into the job's own file first).
        const file =
          next.file ??
          (next.montage?.bank
            ? await bankFileOf(next.montage.bank.reaction)
            : next.formatMix?.length === 1
              ? await bankFileOf(next.formatMix[0])
              : await loadJobFile(next.id))
        if (!file && next.day?.parts) {
          // Its joined file didn't keep: put the parts together again.
          const day = { ...next.day, plan: undefined, captions: undefined, checked: undefined, keep: undefined }
          patch({ status: 'queued', day, progress: 0 })
          await recordDay(next.id, day)
          return
        }
        if (!file) {
          patch({ status: 'failed', error: 'That video is no longer available on this device.' })
          await forgetJob(next.id)
          return
        }
        kept = file

        if (listening && next.raw) {
          // The timeline editor, raw: nothing listened to - straight into
          // the editor as filmed (rawEdit.ts).
          setPhase('reading', 0)
          patch(await rawDay(next, file, campaignsRef.current))
          await resetAttempts(next.id)
          return
        }
        if (listening) {
          // Heard once, with every campaign's names told to the model, and
          // kept - the video itself too - until he approves where it goes.
          // A reaction video's own clip is him reacting; what is listened to
          // is the product clip - whether he talks over it, and what he says.
          // Reaction campaigns are never sorted into: they are chosen.
          const campaigns = campaignsRef.current.filter((c) => !isReaction(c) || c.id === next.campaignId)
          const heard = next.reaction ? await productOf(next) : file
          setPhase('reading', 0)
          const plan = await watched(listen(
            heard,
            next.settings,
            {
              cleanSpeech: next.cleanSpeech,
              hear: true,
              names: next.reaction
                ? (campaigns.find((c) => c.id === next.campaignId)?.brandWords ?? [])
                : dayWords(campaigns.filter((c) => !isReaction(c)), [...bankRef.current, ...videoBankRef.current]),
              align: captionsRef.current,
              quietIsFine: Boolean(next.reaction),
              keepWhole: next.noCut === true,
            },
            {
              onAnalyseProgress: (p) => setPhase('reading', p),
              onModelDownload: (p) => setPhase('model', p),
              onTranscribeProgress: (p) => setPhase('listening', p),
            },
          ))
          patch(await afterListen(next, plan))
          await resetAttempts(next.id)
          return
        }

        const jobCampaign = campaignsRef.current.find((c) => c.id === next.campaignId)
        const ownAngle = jobCampaign?.angles.find((a) => a.id === next.angleId)
        if (!jobCampaign || !ownAngle) {
          // Kept, video and all: the campaign going - here or on the other
          // phone - is no reason to lose the video.
          const message = `The ${jobCampaign ? 'angle' : 'campaign'} this video was added for has been deleted. Remove it, or add it again for another campaign.`
          patch({ status: 'failed', error: message })
          await recordFailure(next.id, message)
          return
        }
        patch({ label: labelOf(jobCampaign, ownAngle) })
        // The headline look picked for this video, or for its batch (the one
        // it was mixed with, while he still has it picked), in place of the
        // angle's.
        const batchBank = next.batch ? await loadBatchBank(next.campaignId, Boolean(next.batch.variation)).catch(() => null) : null
        // Its format set to no headline: no words over him - reaching videos
        // planned before he switched it (BatchFormat.noHeadline).
        const jobFormat = next.batch?.format && batchBank ? formatsOf(batchBank).find((f) => f.id === next.batch!.format) : undefined
        const noHook = Boolean(jobFormat?.noHeadline)
        const hookText = noHook ? '' : next.headlineText
        const batchStyle = batchBank ? styleFor(next.montage?.bank?.headlineStyle, stylesOf(batchBank), next.id) : undefined
        // A Trial loop's video: the viral reel's words, in its look, at this
        // video's place (trialLoop.ts).
        const trialLook = next.montage?.bank?.trial
        // The timeline editor, raw: only what he put on it by hand - none of
        // the campaign's look (rawEdit.ts).
        let jobAngle = next.raw
          ? { ...blankAngle(ownAngle.id, ownAngle.name), general: ownAngle.general }
          : trialLook
            ? trialAngle(ownAngle, trialLook)
            : withHeadlineStyle(ownAngle, next.day?.headlineStyle ?? batchStyle)
        // Zooms off for this video (the edit screen's Zooms switch).
        if (next.day?.noZooms) jobAngle = { ...jobAngle, effects: withoutZooms(jobAngle.effects) }
        // A talking head with "Use edits in hooks" off: its hook plays as he
        // filmed it - nothing over it, no music under it; the music and the
        // headline start with the first product step (his ask, 2026-11-14).
        const rawHook = Boolean(next.montage?.bank) && !trialLook && jobFormat?.kind === 'talking' && Boolean(jobFormat.rawHooks)
        // The kept copy of the video stays until it is made, so a failure
        // can always be tried again - even after a restart. What is made is
        // 1080p, well under the size of a 4K original.
        const { free } = await spaceOnDevice()
        const needed = file.size * 0.8
        if (free !== null && free < needed) {
          throw new SilenceCutError(
            `This video needs about ${Math.ceil(needed / 1e6)} MB of space and this phone will only give the app ${Math.floor(free / 1e6)} MB. Clear some space, or cut it in two halves.`,
          )
        }

        const plan = planFor(next)
        let result: CampaignResult
        const green = next.montage?.bank?.greenScreen
        // His voice kept: the video says so, or its clip is in a format he
        // talks in - so a video planned without the mark (a remake, one
        // planned before the fix) is never made muted (his report, 2026-11-08).
        const reactionFormat = batchBank && next.montage?.bank ? formatOfReaction(batchBank, next.montage.bank.reaction.id) : null
        const keepsVoice = next.montage?.bank?.voice === true || (reactionFormat ? formatTalks(reactionFormat) : false)
        const copy = next.montage?.bank?.copy
        if (next.montage?.bank && copy) {
          // One video, new songs: the picture as it is, only the sound new.
          const track = await montageMusic(next)
          if (!track) throw new SilenceCutError("This copy's song is no longer on this phone. Remove it, and the batch makes another.")
          setPhase('cutting', 0)
          result = await watched(makeSongCopy(file, track, copy.talks, (p) => setPhase('cutting', p)))
        } else if (next.montage?.bank?.twin) {
          // Two of you: his left take and his right take talking to each
          // other (twinRender.ts) - each heard once, the words kept.
          const twin = next.montage.bank.twin
          const leftClip = batchBank?.reactions.find((r) => r.id === next.montage!.bank!.reaction.id) ?? next.montage.bank.reaction
          const rightClip = batchBank?.reactions.find((r) => r.id === twin.right.id) ?? twin.right
          const rightFile = await bankFileOf(rightClip)
          const heard = async (clip: BankFile, blob: Blob) => {
            if (!keptWords(clip)) setPhase('listening', 0)
            return drawnWords(
              await watched(
                talkWords(clip, blob, {
                  settings: next.settings,
                  names: jobCampaign.brandWords ?? [],
                  onModel: (p) => setPhase('model', p),
                  onListen: (p) => setPhase('listening', p),
                }),
              ),
              bareRef.current,
            )
          }
          // His words, with his script's spelling when he pasted his scripts
          // (each side matched to the script most of its words are in). A
          // LEFT:/RIGHT: script decides the whole video (twinScript.ts):
          // each take spelled by its own side's lines.
          const scripts = (jobFormat?.scripts ?? []).filter((x) => x.trim())
          const twinLines = scripts.map(parseTwinScript).find((l) => l !== null) ?? null
          const spelled = (words: CaptionWord[], clip: BankFile) => {
            // Captions he fixed by hand (TwinCaptions.tsx) are his, as he typed them.
            if (clip.checked) return words
            if (twinLines) {
              const side = sideByScript(words, twinLines)
              return side ? fitToScript(words, twinLines.filter((l) => l.side === side).map((l) => l.text).join(' ')).words : words
            }
            const n = scripts.length > 0 ? scriptOf(words, scripts) : null
            return n === null ? words : fitToScript(words, scripts[n]).words
          }
          const screenClip = twin.screen ? (batchBank?.reactions.find((r) => r.id === twin.screen!.id) ?? twin.screen) : null
          const screenFile = screenClip ? await bankFileOf(screenClip).catch(() => null) : null
          const leftWords = spelled(await heard(leftClip, file), leftClip)
          const rightWords = spelled(await heard(rightClip, rightFile), rightClip)
          // Saved from an app (TikTok): each side's sync, checked here - moved
          // only when sure (autoSync.ts).
          setPhase('syncing', 0)
          const leftLag = await pictureLagFor(leftClip.pictureLag, file, leftClip.name)
          const rightLag = await pictureLagFor(rightClip.pictureLag, rightFile, rightClip.name)
          const track = await montageMusic(next)
          const overlays = (
            await Promise.all(
              (jobFormat?.overlays ?? []).map(async (o) => {
                const blob = await loadBankFile(o.file).catch(() => null)
                return blob ? { file: blob, type: o.file.type, place: o.place, ...(jobFormat?.overlayStill ? { still: true } : {}) } : null
              }),
            )
          ).filter((o): o is NonNullable<typeof o> => o !== null)
          setPhase('cutting', 0)
          result = await watched(
            makeTwin(
              {
                left: file,
                right: rightFile,
                leftWords,
                rightWords,
                ...(leftLag ? { leftLag } : {}),
                ...(rightLag ? { rightLag } : {}),
                music: track,
                headlineText: hookText,
                headlinePlace: jobFormat?.headlinePlace ?? null,
                captions: captionsRef.current
                  ? {
                      position: jobFormat?.captionY ?? defaultCaptionPosition(),
                      ...batchCaptionLook(jobFormat, batchBank, { style: defaultCaptionStyle(), size: defaultCaptionSize() }),
                    }
                  : null,
                texts: (jobFormat?.texts ?? []).filter((t) => t.text.trim()).map((t) => ({ text: t.text, place: t.place, ...(t.style ? { style: t.style } : {}) })),
                overlays,
                script: twinLines,
                screen: screenFile,
              },
              jobCampaign,
              jobAngle,
              (p) => setPhase('cutting', p),
            ),
          )
        } else if (next.montage?.bank?.dm && (next.montage.bank.steps?.length ?? 0) >= 3) {
          // DM: the chat over him typing, then his screen recording on top and
          // him under it - working, typing, chilling: the takes picked first,
          // his others of each kind after them. Each step known by its clip's part.
          const picks = next.montage.bank.steps!.map((st) => st.file)
          // Each recording's sound as he has it now (dmHook.dmSoundOn), not as planned.
          const liveDm = (f: BankFile, kind: 'reactions' | 'products') => batchBank?.[kind].find((x) => x.id === f.id) ?? f
          const chatFile = picks.find((f) => f.role === 'chat')
          const screenFile = picks.find((f) => !f.role)
          const endFile = picks.find((f) => f.role === 'end')
          if (!chatFile || !screenFile) throw new Error('This DM video is missing its chat or its screen recording.')
          const kindOf = (f: BankFile): TakeKind | null => (f.role === 'face' ? 'work' : f.role === 'type' ? 'type' : f.role === 'chill' ? 'chill' : null)
          const mineToo = (batchBank?.reactions ?? []).filter((r) => kindOf(r) && (!jobFormat || r.formats?.includes(jobFormat.id)))
          const pickedTakes = picks.filter((f) => kindOf(f))
          const allTakes = [...pickedTakes, ...mineToo.filter((r) => !pickedTakes.some((p) => p.id === r.id))]
          const [chat, screen, end] = await Promise.all([bankFileOf(chatFile), bankFileOf(screenFile), endFile ? bankFileOf(endFile) : Promise.resolve(null)])
          const takes = (
            await Promise.all(allTakes.map(async (t) => ({ id: t.id, kind: kindOf(t)!, file: (await bankFileOf(t).catch(() => null)) as Blob | null, sound: dmSoundOn(liveDm(t, 'reactions'), 'reactions') })))
          ).filter((f): f is { id: string; kind: TakeKind; file: Blob; sound: boolean } => f.file !== null)
          const picked = Object.fromEntries(pickedTakes.map((f) => [kindOf(f)!, f.id])) as Partial<Record<TakeKind, string>>
          const track = await montageMusic(next)
          const drop = dropFor(batchBank, { syncDrop: true }, next.montage.bank.music?.id)
          setPhase('cutting', 0)
          result = await watched(
            makeDm(
              {
                hook: file,
                chat,
                screen,
                takes,
                picked,
                end,
                music: track ? { ...track, drop, volumeDb: jobFormat?.musicDb } : null,
                headlineText: hookText,
                headlinePlace: jobFormat?.headlinePlace ?? null,
                cta: jobFormat?.cta ?? next.montage.bank.dm.cta,
                sound: {
                  hook: dmSoundOn(liveDm(next.montage.bank.reaction, 'reactions'), 'reactions'),
                  chat: dmSoundOn(liveDm(chatFile, 'products'), 'products'),
                  screen: dmSoundOn(liveDm(screenFile, 'products'), 'products'),
                  end: endFile ? dmSoundOn(liveDm(endFile, 'reactions'), 'reactions') : false,
                },
              },
              jobCampaign,
              jobAngle,
              (p) => setPhase('cutting', p),
            ),
          )
        } else if (next.montage?.bank?.countdown && next.montage.bank.steps?.length === 2) {
          // 3-2-1: his countdown, then him on top, his screen recording under him.
          const [faceStep, screenStep] = next.montage.bank.steps
          const [face, screen] = await Promise.all([bankFileOf(faceStep.file), bankFileOf(screenStep.file)])
          const track = await montageMusic(next)
          const drop = dropFor(batchBank, { syncDrop: true }, next.montage.bank.music?.id)
          // The steps and marks as they are now, else as planned.
          const look = { steps: jobFormat?.countSteps ?? next.montage.bank.countdown.steps, cta: jobFormat?.cta ?? next.montage.bank.countdown.cta }
          const recording = batchBank?.products.find((p) => p.id === screenStep.file.id) ?? screenStep.file
          setPhase('cutting', 0)
          result = await watched(
            makeCountdown(
              {
                hook: file,
                face,
                screen,
                marks: marksFor(recording, look),
                countdown: look,
                music: track ? { ...track, drop, volumeDb: jobFormat?.musicDb } : null,
                headlineText: hookText,
              },
              jobCampaign,
              jobAngle,
              (p) => setPhase('cutting', p),
            ),
          )
        } else if (next.montage?.bank?.split && next.montage.bank.steps?.length === 3) {
          // Split screen: him on top, the match then the product under him.
          const [under, desk, product] = await Promise.all(next.montage.bank.steps.map((s) => bankFileOf(s.file)))
          const track = await montageMusic(next)
          // The song's beat drop on the goal, where one is marked.
          const drop = dropFor(batchBank, { syncDrop: true }, next.montage.bank.music?.id)
          setPhase('cutting', 0)
          result = await watched(
            makeSplit(
              {
                reaction: file,
                under,
                desk,
                product,
                music: track ? { ...track, drop, volumeDb: jobFormat?.musicDb } : null,
                headlineText: hookText,
                headlinePlace: jobFormat?.headlinePlace ?? null,
                // The lines as they are set now, else as planned.
                lines: jobFormat?.lines ?? next.montage.bank.split.lines,
                amount: next.montage.bank.split.amount,
                reactionName: file instanceof File ? file.name : undefined,
              },
              jobCampaign,
              jobAngle,
              (p) => setPhase('cutting', p),
            ),
          )
        } else if (next.montage?.bank && green) {
          // Green screen: him cut out once per reaction, then over the background.
          const reactionId = next.montage.bank.reaction.id
          // The product steps' clips one after the other, or the one video.
          const stepFiles = next.montage.bank.steps
          const background = stepFiles?.length ? await Promise.all(stepFiles.map((s) => bankFileOf(s.file))) : await bankFileOf(next.montage.bank.product)
          let cut = await loadCutout(reactionId).catch(() => null)
          if (!cut) {
            setPhase('cutout', 0)
            cut = await watched(makeCutout(file, (p) => setPhase('cutout', p)))
            await saveCutout(reactionId, cut).catch((error: unknown) => {
              // Not kept: the next video cuts him out again, slower but fine.
              console.warn('The cut-out could not be kept:', error)
            })
          }
          setPhase('cutting', 0)
          result = await watched(
            makeGreenScreen(background, cut, jobCampaign, jobAngle, hookText, green, (p) => setPhase('cutting', p), {
              reactionName: file instanceof File ? file.name : undefined,
              headlinePlace: jobFormat?.headlinePlace ?? null,
              // A reaction he talks in keeps his voice (batch.talksIn).
              ...(keepsVoice ? { voice: file } : {}),
              // Each product step's own words, where he put them (StepTexts.tsx) -
              // as the step is set now; a step without his own words has none.
              ...(stepFiles?.length
                ? {
                    stepTexts: stepFiles.map((s) => {
                      const known = batchBank?.steps?.find((k) => k.files.some((f) => f.id === s.file.id))
                      return known?.texts ? stepTexts(known) : null
                    }),
                  }
                : {}),
            }),
          )
        } else if (next.montage) {
          const rest = await montageClips(next)
          // A talking head with Music off: no song - videos planned before he
          // switched it too (BatchFormat.noMusic).
          const noMusic = jobFormat?.kind === 'talking' && jobFormat.noMusic
          const track = noMusic ? null : await montageMusic(next)
          // A reaction with no song in its batch (or its Variations) had its
          // own sound muted and nothing in its place - it came out silent
          // (his friend's Trybe variations, 2026-12-03): with no song, each
          // clip keeps its own sound.
          const ownSound = !track && !keepsVoice && Boolean(next.montage.bank) && !next.montage.bank?.trial
          // A talking head batch: what he says, heard once per clip
          // (talkCaptions.ts), drawn over it - unless captions are off.
          let said: CaptionWord[] = []
          // A talking Trial clip: the captions he checked once, the same on
          // every copy (trialLoop.TrialTalk) - never heard again.
          const trialTalk = trialLook ? batchBank?.trial?.sources.find((s) => s.id === trialLook.sourceId)?.talk : undefined
          if (trialTalk && captionsRef.current) said = drawnWords(trialTalk.words, bareRef.current)
          // As the clip is in the bank now: its captions as he checked them
          // (BankFile.captions), whenever this video was planned.
          const talkingClip =
            next.montage.bank && keepsVoice && !trialLook
              ? (batchBank?.reactions.find((r) => r.id === next.montage!.bank!.reaction.id) ?? next.montage.bank.reaction)
              : null
          // A hook kept as filmed has no captions: not even heard.
          if (talkingClip && captionsRef.current && !rawHook) {
            try {
              if (!keptWords(talkingClip)) setPhase('listening', 0)
              said = drawnWords(
                await watched(
                  talkWords(talkingClip, file, {
                    settings: next.settings,
                    names: jobCampaign.brandWords ?? [],
                    onModel: (p) => setPhase('model', p),
                    onListen: (p) => setPhase('listening', p),
                  }),
                ),
                bareRef.current,
              )
            } catch (error) {
              // Made without its captions rather than not at all.
              report({ page: 'campaign', kind: 'fallback', phase: 'talk captions', message: error instanceof Error ? error.message : String(error) })
            }
          }
          // A talking head's product steps, talked over: his words on each
          // too, heard once per clip like the talking one (his ask,
          // 2026-11-13: captions on the steps, not words typed as their name).
          const stepClips = next.montage.bank?.steps
          /** A step's clip as it is in the batch now. */
          const stepFileNow = (file: BankFile) => batchBank?.steps?.flatMap((st) => st.files).find((f) => f.id === file.id) ?? file
          const stepSaid: (CaptionWord[] | null)[] = []
          if (talkingClip && captionsRef.current && stepClips?.length) {
            for (const [k, step] of stepClips.entries()) {
              const clip = rest[k]
              if (!clip) {
                stepSaid.push(null)
                continue
              }
              const stepFile = batchBank?.steps?.flatMap((st) => st.files).find((f) => f.id === step.file.id) ?? step.file
              try {
                if (!keptWords(stepFile)) setPhase('listening', 0)
                const words = await watched(
                  talkWords(stepFile, clip, {
                    settings: next.settings,
                    names: jobCampaign.brandWords ?? [],
                    onModel: (p) => setPhase('model', p),
                    onListen: (p) => setPhase('listening', p),
                  }),
                )
                stepSaid.push(words.length > 0 ? drawnWords(words, bareRef.current) : null)
              } catch (error) {
                stepSaid.push(null)
                report({ page: 'campaign', kind: 'fallback', phase: 'step captions', message: error instanceof Error ? error.message : String(error) })
              }
            }
          }
          setPhase('cutting', 0)
          // Each step's name over its clip. Videos planned before the name was
          // kept with them take it from the campaign's steps as they are now -
          // as does whether a step holds a single clip, which then plays whole.
          const stepped = next.montage.bank?.steps
          const known = stepped ? (batchBank ?? (await loadBatchBank(next.campaignId, Boolean(next.batch?.variation)).catch(() => null))) : null
          const stepOf = (s: NonNullable<typeof stepped>[number]) => known?.steps?.find((k) => k.files.some((f) => f.id === s.file.id))
          // A talking head never has its steps' names over them (his rule,
          // 2026-11-13: "I don't want a headline every single time there's a
          // new clip ... I only need the captions, and whenever I want, I can
          // put a picture, a video, or text myself") - not even when a clip's
          // words weren't heard. Other batches: each step's name over it.
          const titles = stepped && !keepsVoice ? [null, ...stepped.map((s) => stepTitle(s.name ?? stepOf(s)?.name) || null)] : undefined
          // A step's own words, each where he put it on the phone screen
          // (StepTexts.tsx) - as the step is set now; on a talking head,
          // never just the step's name (batch.withoutName).
          const ownTexts = stepped
            ? [
                null,
                ...stepped.map((s) => {
                  const step = stepOf(s)
                  if (!step?.texts) return null
                  const own = keepsVoice ? withoutName(step, stepTexts(step)) : stepTexts(step)
                  return own.length > 0 ? own : null
                }),
              ]
            : undefined
          // The pictures and videos he put on each step, as the step is set
          // now; one no longer on the phone is left out, never the video.
          const ownOverlays = stepped
            ? [
                null,
                ...(await Promise.all(
                  stepped.map(async (s) => {
                    const list = stepOf(s)?.overlays ?? []
                    if (list.length === 0) return null
                    // All at once, or one after another as he split them.
                    const turns = stepOf(s)?.overlayTurns
                    const shares = overlayWindows(list.length, turns)
                    const read = await Promise.all(
                      list.map(async (o, k) => {
                        const file = await loadBankFile(o.file).catch(() => null)
                        return file ? { file, type: o.file.type || file.type, place: o.place, ...(turns ? { window: shares[k] } : {}), ...(stepOf(s)?.overlayStill ? { still: true } : {}) } : null
                      }),
                    )
                    const kept = read.filter((o): o is NonNullable<typeof o> => o !== null)
                    return kept.length > 0 ? kept : null
                  }),
                )),
              ]
            : undefined
          const hook = noHook ? undefined : next.montage.bank?.formula
          const formula = hook
            ? {
                left: hook.left ? await bankFileOf(hook.left) : null,
                right: hook.right ? await bankFileOf(hook.right) : null,
                line: hook.line,
                ...(hook.plain ? { plain: true } : {}),
                // Where he put it and how big, as the batch has it now.
                ...((): { fit?: FormulaFit } => {
                  const f = batchBank?.formula
                  return f && (f.place || f.logoScale || f.textScale || f.gap !== undefined)
                    ? { fit: { ...(f.place ? { place: f.place } : {}), ...(f.logoScale ? { logoScale: f.logoScale } : {}), ...(f.textScale ? { textScale: f.textScale } : {}), ...(f.gap !== undefined ? { gap: f.gap } : {}) } }
                    : {}
                })(),
              }
            : null
          result = await watched(
            makeMontage([file, ...rest], jobCampaign, jobAngle, hookText, track, (p) => setPhase('cutting', p), {
              seed: next.id,
              // A batch takes its campaign's effects and nothing else - not
              // Settings' default effects: "if a campaign says no effects,
              // then there's not going to be any effects" (his rule,
              // 2026-11-03). Other clips videos keep Settings' defaults.
              defaults: next.montage.bank ? null : effectDefaults(next),
              formula,
              // A batch: the reaction always zooms in slowly, and each
              // product step plays the moment something happens in it - a
              // step with a single clip plays whole (stepPiece.playsWhole).
              reactionFirst: Boolean(next.montage.bank) && !trialLook,
              // His slow zoom-in for this format: in every video, about every
              // other one (decided by the video, the same each time), or never.
              ...((): { slowZoom?: boolean } => {
                const zoom = trialLook ? undefined : slowZoomFor(jobFormat?.slowZoom, next.id)
                return zoom === undefined ? {} : { slowZoom: zoom }
              })(),
              // Where he put the hook's headline for this format (HookPlace.tsx).
              headlinePlace: trialLook ? null : (jobFormat?.headlinePlace ?? null),
              brightness: trialLook?.brightness,
              // Sometimes a second or two shorter, so no two copies are alike.
              shorterBy: trialLook?.trimSec,
              // A touch faster or framed a little tighter, now and then (trialLoop).
              ...(trialLook?.speed ? { speed: trialLook.speed } : {}),
              ...(trialLook?.reframe ? { reframe: trialLook.reframe } : {}),
              ...(trialLook?.tint ? { tint: trialLook.tint } : {}),
              // A small piece out of its middle, most times (trialLoop.cutFor).
              ...(trialLook?.cut ? { cutOut: trialLook.cut } : {}),
              // Synced to its song's beat drop: the switch lands on the drop.
              ...((): { beatDrop?: number } => {
                const drop = dropFor(batchBank, jobFormat, next.montage?.bank?.music?.id)
                return drop ? { beatDrop: drop } : {}
              })(),
              keepLines: Boolean(trialLook),
              rawFirst: rawHook,
              // A talking head: no long pause where one clip meets the next -
              // each from just before his first word to just after his last,
              // with his talking videos' pause settings (voiceSpan.ts).
              joinTight: keepsVoice && jobFormat?.kind === 'talking' && stepped?.length ? next.settings : undefined,
              // The clips he cut himself play exactly as he gave them; the
              // ones he mirrored are flipped - each as it is in the batch now.
              // A hook kept as filmed ("Edit my hooks" off) too: never trimmed to
              // its first and last word (his report, 2026-11-15).
              asGiven: [Boolean(talkingClip?.ownCut) || Boolean(rawHook), ...(stepped ?? []).map((s) => Boolean(stepFileNow(s.file).ownCut))],
              mirrored: [Boolean(talkingClip?.mirror), ...(stepped ?? []).map((s) => Boolean(stepFileNow(s.file).mirror))],
              ...(said.length > 0 || stepSaid.some(Boolean)
                ? {
                    captions: {
                      words: said,
                      // The height he dragged them to for this format, or the usual;
                      // the look he picked on its caption check (DropCheck.tsx).
                      position: jobFormat?.captionY ?? defaultCaptionPosition(),
                      // Full phrases on a talking head unless he picked another
                      // look; on the Cutter server, his phone's (batchCaptionLook).
                      ...batchCaptionLook(jobFormat, batchBank, { style: defaultCaptionStyle(), size: defaultCaptionSize() }),
                      steps: stepSaid,
                    },
                  }
                : {}),
              // A Trial reel keeps its clip's shape: horizontal stays horizontal.
              keepShape: Boolean(trialLook),
              voice: keepsVoice || ownSound,
              // A talking head: his product steps come edited, with him
              // talking over them - each plays whole, with its sound, its
              // step's name over it (his ask, 2026-11-08). Otherwise each
              // step plays its moment, muted under the music.
              voiceAll: keepsVoice || ownSound,
              windows: stepped && !keepsVoice ? [false, ...stepped.map((s) => !playsWhole(stepOf(s)))] : undefined,
              titles,
              stepTexts: ownTexts,
              stepOverlays: ownOverlays,
            }),
          )
        } else if (next.reaction) {
          const productFile = await productOf(next)
          setPhase('cutting', 0)
          result = await watched(
            makeReaction(
              file,
              productFile,
              plan,
              jobCampaign,
              jobAngle,
              next.headlineText,
              (p) => setPhase('cutting', p),
              wantsCaptions(next) && plan ? drawnWords(captionsFor(next, plan), bareRef.current) : [],
              voiceRef.current,
              await musicFor(next),
              {
                seed: next.id,
                defaults: effectDefaults(next),
                captionPosition: next.day?.captionPosition ?? defaultCaptionPosition(),
                captionSize: next.day?.captionSize ?? defaultCaptionSize(),
                captionStyle: next.day?.captionStyle ?? defaultCaptionStyle(),
              },
            ),
          )
        } else if (plan) {
          // Saved from an app (TikTok), not the Camera app: his lips are
          // lined up with his voice before it is made, once (autoSync.ts) -
          // never on top of a shift already decided (Fix sync's, 0 included:
          // planFor already carries it).
          let synced = plan
          if (next.day && syncCheckDue(next)) {
            setPhase('syncing', 0)
            const lag = await autoPictureLag(file, next.name)
            const day = { ...next.day, pictureLag: lag }
            void recordDay(next.id, day)
            setJobs((js) => js.map((j) => (j.id === next.id && j.day ? { ...j, day: { ...j.day, pictureLag: lag } } : j)))
            if (lag) synced = { ...plan, pictureLag: lag }
          }
          setPhase('cutting', 0)
          result = await watched(
            make(
              file,
            synced,
            jobCampaign,
            // Where he moved the headline in the edit screen.
            ((placed) => {
              // Its own length, dragged on its timeline; else a reaction's.
              const seconds = next.day?.headlineSeconds ?? reactionHeadlineSeconds(next, placed)
              return seconds ? { ...placed, headline: { ...placed.headline, seconds } } : placed
            })(withHeadlinePlace(jobAngle, headlinePlaceOf(next.day, next.angleId))),
            bankRef.current,
            next.headlineText,
            next.id,
            (p) => setPhase('cutting', p),
            next.retried === true,
              wantsCaptions(next) ? drawnWords(captionsFor(next, plan), bareRef.current) : [],
              voiceRef.current,
              await musicFor(next),
              await clipsFor(next),
              effectDefaults(next),
              skipOf(next),
              next.day?.captionPosition ?? defaultCaptionPosition(),
              next.noCut === true,
              await manualPicturesFor(next),
              next.day?.captionSize ?? defaultCaptionSize(),
              next.day?.captionStyle ?? defaultCaptionStyle(),
              popsFor(next),
              await byHandFor(next),
              next.day?.noSpeech === true,
            ),
          )
        } else {
          setPhase('reading', 0)
          result = await watched(
            makeCampaignVideo(
              file,
            jobCampaign,
            jobAngle,
            bankRef.current,
            next.headlineText,
            next.settings,
            next.cleanSpeech,
            next.id,
            {
              onAnalyseProgress: (p) => setPhase('reading', p),
              onModelDownload: (p) => setPhase('model', p),
              onTranscribeProgress: (p) => setPhase('listening', p),
              onRenderProgress: (p) => setPhase('cutting', p),
            },
            next.retried === true,
              voiceRef.current,
              await clipsFor(next),
              next.noCut === true,
              effectDefaults(next),
            ),
          )
        }
        // Saved by a fresh decoder partway - worth knowing, though it worked.
        if (result.recovered) {
          report({
            page: 'campaign',
            kind: 'retried',
            phase: 'cutting',
            message: `Decoder gave up ${result.recovered} time(s) mid-video; carried on from the last frame and finished${next.retried ? ' (gentle second go)' : ''}`,
            video: file,
          })
        }
        patch({ status: 'done', result, url: next.batch ? undefined : URL.createObjectURL(result.blob) })
        if (next.forFormat) {
          await holdFormat(next, result, plan ?? result.plan ?? null)
          return
        }
        // Tribe: made, never posted, kept with its recording until approved.
        if (jobCampaign.tribe) {
          await holdTribeVideo(next, result, plan ?? result.plan ?? null)
          setJobs((js) => js.filter((j) => j.id !== next.id))
          return
        }
        // Two of you: made, never posted - in the Trybe tab under its
        // campaign's name (his ask, 2026-12-05), and in its card's grid.
        if (next.batch?.kept?.combo.startsWith('twin:')) {
          await holdTribeVideo(next, result, plan ?? result.plan ?? null)
          setJobs((js) => js.filter((j) => j.id !== next.id))
          return
        }
        // A variation (More -> Variations): kept on the phone for his grid,
        // never sent anywhere.
        if (next.batch?.variation || next.batch?.kept) {
          await holdFormat(next, result, plan ?? result.plan ?? null)
          // In his grid now (VariationsPanel reads the kept ones).
          setJobs((js) => js.filter((j) => j.id !== next.id))
          return
        }
        // Edited by hand to keep (TimelinePicker): made, not posted.
        const sent = next.ownEdit === 'keep' ? false : sendToPostiz(next, jobCampaign, result)
        // A talking video keeps its recording and edits for a couple of hours,
        // so a caption, a cut or the music can be fixed and it made again.
        const keepTalking = (plan ?? result.plan) && !next.reaction && !next.montage && !next.batch && !next.prejoin && !next.day?.parts
        // A batch video's footage is the bank's, kept while a job row names it,
        // so keeping the (small) row keeps the footage for the edit window.
        const keepBatch = Boolean(next.batch && next.montage?.bank)
        if (keepTalking || keepBatch) {
          // Heard inside the making: keep what was heard so it can be edited again.
          if (!plan && result.plan) {
            const day = { plan: result.plan, approved: true, chosen: true }
            await recordDay(next.id, day)
          }
          // One sent nowhere (no campaign in it, or its campaign posts nowhere)
          // is kept for days, to be given a campaign and sent.
          await markMade(next.id, !sent && !next.batch)
          void refreshEditable()
        } else await forgetJob(next.id)
        if (next.batch) {
          // Footage let go of once the last video from it is made.
          sweepBank()
          // On its way to Postiz, with its own copy: it leaves the phone's
          // list, and its made file goes.
          const copy = copying.current.get(next.id)
          if (copy) {
            const cut = result.storedAs
            void copy.then((ok) => {
              // Still here, with its file, rather than gone without a word:
              // the notice says to open it and send it by hand.
              if (!ok) {
                patch({ batch: undefined, error: "Couldn't keep a copy to send it. Send it to Postiz from here, or free some space and make the batch again." })
                return
              }
              if (cut) void forgetCut(cut)
              setJobs((js) => js.filter((j) => j.id !== next.id))
            })
          }
        }
      } catch (err) {
        // Cut short by the page going away: it comes back on the next load.
        if (pageLeaving()) return
        const known = err instanceof SilenceCutError
        const why = err instanceof Error ? err.message : String(err)
        // The page ran out of memory (the speech model after a long session
        // of recording: "[wasm] RangeError: Out of memory", 2026-11-06): only a
        // fresh page gets it back. The Cutter starts again by itself - once
        // per video - and this video carries on where it was.
        if (/out of memory/i.test(why) && firstRestartFor(next.id)) {
          patch({ status: next.status, progress: 0 })
          await resetAttempts(next.id)
          report({ page: 'campaign', kind: 'retried', phase, message: `${why} - the Cutter starts again by itself to free memory`, video: kept })
          setNotice('The phone ran out of memory for the Cutter, so it is starting again to free it. Your videos carry on where they were.')
          restartPage()
          return
        }
        // The phone's video maker went quiet. On an iPhone it then stays
        // quiet for as long as the page is open: every go after it sat at 0%
        // too - three tries of one video, then the next one (2026-10-22). A
        // fresh page gets it back, so the Cutter starts again by itself -
        // once per video - and carries on where it was.
        if (err instanceof StallError) {
          // Where it stopped, what the video is, and whether the phone's
          // storage and video maker still answer - so the report says why.
          const where = traceStarted() ? ` - ${traceLine()}` : ''
          const what = kept ? await describeVideo(kept) : ''
          const health = await mediaHealth()
          const said = `${why}${where}${what ? ` - the video: ${what}` : ''} - ${healthLine(health)}`
          const advice = healthAdvice(health)
          if (advice) {
            // The iPhone itself, not the video: every video would stop the
            // same way, so none is tried (or failed) until it is restarted.
            patch({ status: next.status, progress: 0 })
            await resetAttempts(next.id)
            report({ page: 'campaign', kind: 'interrupted', phase, message: said, video: kept })
            restarting.current = true
            setNotice(advice)
            // Asked again every minute: once they answer, the videos go on.
            const recheck = window.setInterval(() => {
              void mediaHealth().then((now) => {
                if (healthAdvice(now)) return
                window.clearInterval(recheck)
                restarting.current = false
                setNotice(null)
                setJobs((js) => [...js])
              })
            }, 60_000)
            return
          }
          if (firstRestartFor(next.id)) {
            patch({ status: next.status, progress: 0 })
            await resetAttempts(next.id)
            report({ page: 'campaign', kind: 'retried', phase, message: `${said} - the Cutter starts again by itself`, video: kept })
            setNotice('The phone stopped making a video, so the Cutter is starting again to free it. Your videos carry on where they were.')
            restartPage()
            return
          }
          // Stuck again in a fresh page: it is this video, and another go -
          // or the plain cut, made the same way - only waits again. It is
          // let go at once, so the videos behind it are made.
          const message = `The phone couldn't make this video - it stopped at the start every time, even after the Cutter started again. Try again later, or Remove it.${what ? ` (${what})` : ''}`
          patch({ status: 'failed', error: message })
          await recordFailure(next.id, message)
          report({ page: 'campaign', kind: 'failed', phase, message: said, video: kept })
          return
        }
        if (!known && interrupted && (next.interruptions ?? 0) < MAX_INTERRUPTIONS) {
          patch({ status: next.status, progress: 0, interruptions: (next.interruptions ?? 0) + 1 })
          await resetAttempts(next.id)
          report({ page: 'campaign', kind: 'interrupted', phase, message: why, video: kept })
          return
        }
        // Anything unexpected gets one more go by itself before it counts:
        // the phone's decoder giving up can be a passing thing - memory
        // still being handed back after listening.
        if (!known && !next.retried) {
          patch({ status: next.status, progress: 0, retried: true })
          report({ page: 'campaign', kind: 'retried', phase, message: why, video: kept })
          return
        }
        // Still failing while the look was going on: he gets the plain cut
        // rather than nothing, and can post it.
        let plainWhy = ''
        if (!known && phase === 'cutting' && kept && !next.reaction && !next.montage) {
          try {
            const result = await watched(
              plainCut(kept, planFor(next), next.settings, why, (p) => setPhase('cutting', p), next.cleanSpeech),
            )
            patch({ status: 'done', result, url: URL.createObjectURL(result.blob) })
            report({ page: 'campaign', kind: 'fallback', phase, message: why, video: kept })
            // A format's take is kept all the same, marked as a plain cut.
            if (next.forFormat) await holdFormat(next, result, planFor(next) ?? null, true)
            else await forgetJob(next.id)
            return
          } catch (plainError) {
            if (pageLeaving()) return
            plainWhy = ` The plain cut failed too (${plainError instanceof Error ? plainError.message : String(plainError)}).`
          }
        }
        const message = known
          ? err.message
          : `Something went wrong while ${PHASE_LABEL[phase]} (${why}).${plainWhy}`
        // Kept, video and all, so Try again works - even after a restart.
        patch({ status: 'failed', error: message })
        await recordFailure(next.id, message)
        report({ page: 'campaign', kind: 'failed', phase, message, video: kept })
      } finally {
        document.removeEventListener('visibilitychange', onVisibility)
        processing.current = false
        setJobs((js) => [...js])
      }
    }).then((outcome) => {
      if (outcome !== 'busy') return
      document.removeEventListener('visibilitychange', onVisibility)
      processing.current = false
      setNotice(BUSY_ELSEWHERE)
      window.setTimeout(() => setJobs((js) => [...js]), BUSY_RECHECK_MS)
    })
  }, [jobs, campaigns, visible, reviewing, updateWaiting, talkDown, rush])

  // The new version, once no video is being made (the queue starts none
  // while it waits): the same safe restart as after a stall - never while he
  // types, edits or goes through a screen, and only once what is being kept
  // and sent is saved. Queued videos are on the phone and carry on after it.
  useEffect(() => {
    if (!updateWaiting || processing.current || restarting.current) return
    restartPage()
  }, [updateWaiting, jobs]) // eslint-disable-line react-hooks/exhaustive-deps

  // The screen stays on while there is work to do, so auto-lock cannot stop
  // a day's videos halfway.
  const working = jobs.some((j) => j.status === 'working' || j.status === 'queued' || j.status === 'approved')
  useEffect(() => {
    keepScreenOn(working)
    return () => keepScreenOn(false)
  }, [working])

  /** Moves a sorted video to another campaign and angle. A headline he typed
   *  stays as he wrote it (2026-11-04: changing the campaign "resets the
   *  headline to how it was before"); else the new angle's - Claude's, from
   *  this video, for an angle that writes its own. */
  const chooseFor = (id: string, campaignId: string, angleId: string) => {
    const job = jobs.find((j) => j.id === id)
    const campaign = campaigns?.find((c) => c.id === campaignId)
    const angle = campaign?.angles.find((a) => a.id === angleId)
    if (!job?.day?.plan || !campaign || !angle) return
    const headlineText = job.headlineMine
      ? job.headlineText
      : angle.headline.fromFirstLine && job.videoHeadline
        ? job.videoHeadline
        : headlineFor(angle, job.day.plan, angle.headline.text)
    // Its edit kept (Back from the edit screen, then Goes to): the old
    // campaign's pictures come off its timeline and the new one's come up -
    // his own items stay (editRoundTrip.forNewPlace).
    const moved = (campaignId !== job.campaignId || angleId !== job.angleId) && job.day.picturesByHand
    const { day, dropped } = moved ? forNewPlace(job.day, autoOverlaysFor({ ...job, day: { ...job.day, picturesByHand: undefined } })) : { day: job.day, dropped: [] }
    for (const old of dropped) if (ownFile(old)) void deleteOverlayFile(id, old.id).catch(() => {})
    setJobs((js) =>
      js.map((j) => (j.id === id ? { ...j, campaignId, angleId, headlineText, label: labelOf(campaign, angle), day } : j)),
    )
    void recordDay(id, day, { campaignId, angleId, headlineText })
    // A reaction put in a reaction campaign: the next one goes there by itself.
    if (job.day.noSpeech && isReaction(campaign)) keepLastReactionCampaign(campaign.id)
  }

  const setHeadline = (id: string, headlineText: string) =>
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, headlineText, headlineMine: true } : j)))

  const saveHeadline = (id: string) => {
    // The phone's latest copy (jobsRef): the edit screen closing while he
    // types the headline on the video saves it after its edits were kept -
    // the copy this render holds is older and wrote them over.
    const job = jobsRef.current.find((j) => j.id === id)
    if (job?.day) void recordDay(id, job.day, { headlineText: job.headlineText, ...(job.headlineMine ? { headlineMine: true } : {}) })
  }

  const approve = (ids: string[]) => {
    setJobs((js) =>
      js.map((j) => (ids.includes(j.id) && j.status === 'sorted' && j.day ? { ...j, status: 'approved', day: { ...j.day, approved: true } } : j)),
    )
    for (const id of ids) {
      const job = jobs.find((j) => j.id === id)
      if (job?.day && job.status === 'sorted') {
        void recordDay(id, { ...job.day, approved: true }, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
      }
    }
  }

  /** Makes a batch video again with the headline and track he changed; its
   *  post is replaced when it is sent. */
  const makeBatchAgain = async (edit: NonNullable<typeof batchEditing>, fields: { headline: string; music: BankFile | null }) => {
    const row = await reopenBatchJob(edit.id, edit.postKey, { headlineText: fields.headline, music: fields.music }, goingOutJobs(lastPosts()))
    setBatchEditing(null)
    if (row) holdWhileRemade(edit.postKey)
    if (!row?.montage || !row.batch) {
      setNotice(`This video's footage is no longer on the phone (it is kept until the post goes out, and ${EDIT_WINDOW_MS / 3_600_000} hours after).`)
      void refreshEditable()
      return
    }
    const campaign = campaignsRef.current.find((c) => c.id === row.campaignId)
    const angle = campaign?.angles.find((a) => a.id === row.angleId)
    const job: Job = {
      id: row.id,
      name: row.fileName,
      file: null,
      campaignId: row.campaignId,
      angleId: row.angleId,
      label: campaign && angle ? labelOf(campaign, angle) : '',
      headlineText: row.headlineText,
      settings: row.settings,
      cleanSpeech: false,
      status: 'queued',
      phase: 'cutting',
      progress: 0,
      montage: row.montage,
      batch: row.batch,
      version: row.version,
      replaces: row.replaces,
    }
    setJobs((js) => [...js.filter((j) => j.id !== job.id), job])
    void refreshEditable()
    setNotice('Making it again. Its old post is replaced when this one is sent.')
  }

  /** Opens a made video's cuts, captions and music again, from the post it
   *  went out as. Making it again replaces that post if it hasn't gone out. */
  /** A made job taken back to be made again, as a row in the list. */
  const restoredJob = (reopened: PendingJob): Job => {
    const restored: Job = {
      id: reopened.id,
      name: reopened.fileName,
      file: null,
      campaignId: reopened.campaignId,
      angleId: reopened.angleId,
      label: '',
      headlineText: reopened.headlineText,
      settings: reopened.settings,
      cleanSpeech: reopened.cleanSpeech,
      status: 'sorted',
      phase: 'cutting',
      progress: 0,
      ...(reopened.day ? { day: reopened.day } : {}),
      ...(reopened.later ? { later: true } : {}),
      ...(reopened.noCut ? { noCut: true } : {}),
      version: reopened.version,
      replaces: reopened.replaces,
    }
    const campaign = campaignsRef.current.find((c) => c.id === restored.campaignId)
    const angle = campaign?.angles.find((a) => a.id === restored.angleId)
    if (campaign && angle) restored.label = labelOf(campaign, angle)
    return restored
  }

  /** "Edit again" on a made video that went nowhere: back in the list with
   *  its cuts, captions and headline, to pick its campaign and approve - it
   *  is made again with that campaign's look, and sent. */
  const editMade = async (jobId: string) => {
    const reopened = await reopenJob(jobId, '')
    if (!reopened) {
      setNotice('Its recording is no longer on this phone, so it can only be sent as it is.')
      void refreshEditable()
      return
    }
    const restored = restoredJob(reopened)
    setJobs((js) => [restored, ...js.filter((j) => j.id !== restored.id)])
    setNotMadeSent((list) => list.filter((j) => j.id !== jobId))
    void refreshEditable()
    setTab('videos')
    setNotice(`${restored.name}: pick its campaign below and approve it - it's made again with that campaign's look and sent.`)
  }

  /** "Send as it is" to a campaign, for a made video that went nowhere. */
  const sendAsIs = (job: Job, campaignId: string) => {
    const chosen = campaignsRef.current.find((c) => c.id === campaignId)
    if (!chosen || !job.result) return
    const angle = chosen.angles[0]
    const moved = { ...job, campaignId: chosen.id, angleId: angle.id, label: labelOf(chosen, angle) }
    setJobs((js) => js.map((j) => (j.id === job.id ? moved : j)))
    if (sendToPostiz(moved, chosen, job.result, true)) {
      void markJobSent(job.id)
      setNotice(`${job.name} is on its way to ${chosen.name} - approve it in Posts.`)
    }
  }

  /** A made video that went nowhere this session: no campaign accounts, not
   *  being sent, not a batch video. */
  const wentNowhere = (job: Job): boolean => {
    if (job.status !== 'done' || !job.result || job.batch || job.forFormat || job.reaction || job.montage) return false
    if (outgoing.some((o) => jobOfPostKey(o.entry.key) === job.id)) return false
    const owner = campaigns?.find((c) => c.id === job.campaignId)
    return !posting || !owner || placeFor(posting.profile, owner.id).accounts.length === 0
  }

  const editAgain = async (postKey: string) => {
    const goingOut = goingOutJobs(lastPosts())
    const batchRow = await peekMadeBatch(jobOfPostKey(postKey), goingOut)
    if (batchRow?.montage?.bank) {
      const bank = await loadBatchBank(batchRow.campaignId).catch(() => null)
      const current = batchRow.montage.bank.music
      const options = [...(bank?.music ?? [])]
      if (current && !options.some((o) => o.id === current.id)) options.unshift(current)
      const old = lastPosts().find((p) => p.key === postKey)
      setShowPosts(false)
      setBatchEditing({ id: batchRow.id, postKey, name: batchRow.fileName, headline: batchRow.headlineText, music: current, options, posted: old?.status === 'posted' })
      return
    }
    const reopened = await reopenJob(jobOfPostKey(postKey), postKey, goingOut)
    if (!reopened) {
      setNotice(`This video's recording is no longer on the phone (it is kept until the post goes out, and ${EDIT_WINDOW_MS / 3_600_000} hours after).`)
      void refreshEditable()
      return
    }
    const restored = restoredJob(reopened)
    setJobs((js) => [restored, ...js.filter((j) => j.id !== restored.id)])
    holdWhileRemade(postKey)
    void refreshEditable()
    setShowPosts(false)
    setTab('videos')
    setFromQuestions(false)
    setReviewing([restored.id])
  }

  /** Fix sync, on a post in Posts (his ask, 2026-12-04; Emile's report,
   *  2026-12-17): his lips read against his voice in the recording - only
   *  now, harder than the automatic check - and decided against the shift
   *  the video has now (fixSync.ts): made again with a new shift, made again
   *  as filmed (a wrong guess taken off), or left as it is, replacing the
   *  post when made again. Nothing else about it changes, and what it
   *  decides is final for the video. */
  const [syncing, setSyncing] = useState<string | null>(null)
  // One check at a time: a second tap while the first is still reading the
  // phone's storage (before the button greys out) would read his lips twice
  // at once and remake twice.
  const fixingSync = useRef(false)
  const fixSync = async (postKey: string) => {
    if (syncing || fixingSync.current) return
    fixingSync.current = true
    try {
      await fixSyncNow(postKey)
    } finally {
      fixingSync.current = false
    }
  }
  const fixSyncNow = async (postKey: string) => {
    const jobId = jobOfPostKey(postKey)
    const goingOut = goingOutJobs(lastPosts())
    if (await peekMadeBatch(jobId, goingOut)) {
      setNotice('Fix sync is for your talking videos - this is a batch video.')
      return
    }
    const recording = await loadRecording(jobId)
    if (!recording) {
      setNotice(`This video's recording is no longer on the phone (it is kept until the post goes out, and ${EDIT_WINDOW_MS / 3_600_000} hours after).`)
      void refreshEditable()
      return
    }
    const now = await madePictureLag(jobId)
    setSyncing(postKey)
    // 2.4-2.7 min for his 4K recordings on an iPhone 17 (real test, 2026-12-18).
    setNotice('Checking your lips against your voice - up to 3 minutes. Keep the Cutter open.')
    let answer: FixSyncAnswer
    try {
      answer = await fixSyncFor(recording, now)
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error)
      report({ kind: 'fallback', phase: 'lip sync', message: why })
      setNotice(`Couldn't check the sync: ${why}. Try again, or use Edit again.`)
      return
    } finally {
      setSyncing(null)
    }
    report({ kind: 'check', phase: 'lip sync', message: answer.report })
    if (answer.remake === null) {
      // Left as it is - and decided: an Edit again later doesn't check it again.
      if (now === undefined) {
        void keepPictureLag(jobId, answer.keep)
        setJobs((js) => js.map((j) => (j.id === jobId && j.day && j.day.pictureLag === undefined ? { ...j, day: { ...j.day, pictureLag: answer.keep } } : j)))
      }
      setNotice(answer.notice)
      return
    }
    const reopened = await reopenJob(jobId, postKey, goingOut)
    if (!reopened?.day) {
      setNotice(`This video's recording is no longer on the phone (it is kept until the post goes out, and ${EDIT_WINDOW_MS / 3_600_000} hours after).`)
      void refreshEditable()
      return
    }
    const restored = restoredJob(reopened)
    // 0 included: made as filmed, and never checked again on top (autoSync.syncCheckDue).
    const day = { ...reopened.day, approved: true, pictureLag: answer.remake }
    setJobs((js) => [{ ...restored, status: 'approved', day }, ...js.filter((j) => j.id !== restored.id)])
    void recordDay(restored.id, day, { campaignId: restored.campaignId, angleId: restored.angleId, headlineText: restored.headlineText })
    holdWhileRemade(postKey)
    void refreshEditable()
    setNotice(answer.notice)
  }

  /** The post being made again leaves Posts at once (remaking), and if it was
   *  already scheduled in Postiz it is taken back out, so the old version
   *  can't go out while he edits; the new one replaces it when sent. */
  const holdWhileRemade = (postKey: string) => {
    const old = lastPosts().find((p) => p.key === postKey)
    if (old?.status === 'scheduled' && old.postAt !== null && Date.parse(old.postAt) > Date.now()) {
      void postAction('unschedule', old.id).catch(() => {})
    }
    countPosts()
  }

  /** Adds the picked videos to the list. `cutWide`: a wide clip (not 9:16)
   *  is cut like the rest; false means he asked to only make it 9:16. A clip
   *  that is already 9:16 is always cut. */
  const commitAdd = (order: { file: File; filming: Filming }[], cutWide: boolean) => {
        const files = order.map((o) => o.file)
        const settings = { ...PRESETS[preset] }
        // Picking the campaign by hand is only for reaction videos now.
        const day = mode === 'day' || (mode === 'one' && !(campaign && isReaction(campaign)))
        // With captions on, a video for a campaign he picked is listened to
        // first too, so he can check its captions before it is made.
        const check = !day && captionsOn
        const added: Job[] = files.map((file) => ({
          id: `${Date.now()}-${nextId++}`,
          name: file.name,
          file,
          campaignId: day ? '' : campaign!.id,
          angleId: day ? '' : angle!.id,
          label: day ? '' : labelOf(campaign!, angle!),
          headlineText: day ? '' : headlineText,
          settings,
          cleanSpeech,
          status: 'queued',
          phase: 'cutting',
          progress: 0,
          ...(day
            ? { day: { approved: false, ...(recordedClips.current.get(file.name) ? { marks: recordedClips.current.get(file.name) } : {}) } }
            : check
              ? { day: { approved: false, chosen: true } }
              : {}),
          ...order[files.indexOf(file)].filming,
          // A wide clip he asked to only make 9:16; a 9:16 one is always cut.
          ...(!cutWide && order[files.indexOf(file)].filming.vertical === false ? { noCut: true } : {}),
        }))
        setJobs((current) => [...current, ...added])
        setNotice(null)
        const saving: Promise<unknown>[] = []
        for (const job of added) {
          const saved = persistJob({
            id: job.id,
            fileBlob: job.file!,
            fileName: job.name,
            fileType: job.file!.type,
            campaignId: job.campaignId,
            angleId: job.angleId,
            headlineText: job.headlineText,
            settings: job.settings,
            cleanSpeech: job.cleanSpeech,
            ...(job.day ? { day: job.day } : {}),
            ...(job.later ? { later: true } : {}),
            ...(job.noCut ? { noCut: true } : {}),
            ...(job.filmedAt !== undefined ? { filmedAt: job.filmedAt } : {}),
            ...(job.seconds !== undefined ? { seconds: job.seconds } : {}),
          }).catch(() => {})
          persisting.current.set(job.id, saved)
          saving.push(saved)
        }
        void Promise.all(saving).finally(pickSaved)
  }
  const commitRef = useRef(commitAdd)
  commitRef.current = commitAdd

  const addFiles = useCallback(
    (incoming: Iterable<File> | null, fromPicker = false, recorded = false) => {
      if (!incoming || (mode === 'one' && (!campaign || !angle))) {
        pickSaved()
        return
      }
      // The picker only offers videos, so everything it hands over is kept:
      // a file it names oddly then fails on its row, where he can see it,
      // instead of vanishing.
      const picked = fromPicker ? Array.from(incoming) : videoFilesFrom(incoming)
      if (picked.length === 0) return
      void (async () => {
        // When each was filmed, from the file: the batch goes into the list in
        // filming order, and recordings filmed moments apart are offered to be
        // joined. A file that won't say keeps the picker's order for all.
        const filming = await Promise.all(picked.map(filmingOf))
        const order = picked.map((file, i) => ({ file, filming: filming[i] }))
        if (order.every((o) => o.filming.filmedAt !== undefined)) order.sort((a, b) => a.filming.filmedAt! - b.filming.filmedAt!)
        const wide = order.filter((o) => o.filming.vertical === false)
        // A clip that is not 9:16: ask whether to cut it too. Already-9:16
        // clips are never asked about and are always cut.
        // What he recorded in the Cutter is always cut - never asked about.
        if (wide.length > 0 && !recorded) {
          setAskWide({ order, names: wide.map((o) => o.file.name) })
          return
        }
        commitRef.current(order, true)
      })()
    },
    [angle, campaign, captionsOn, cleanSpeech, headlineText, mode, preset],
  )

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth++
      setDragging(true)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      if (e.dataTransfer?.files && !editing) addFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles, editing])

  /** Tries a held or failed video again, from where it had got to: a day's
   *  video he already approved is made again, not listened to again. */
  /** He approved by mistake: the video being made or joined stops at once
   *  and the phone is free again. The page starts again - the only way to
   *  take the phone's video maker off it - and the video comes back as it
   *  was before he approved it (to check again), or, stopped while being
   *  joined or listened to, left alone until he taps Start or Remove. */
  const stopJob = async (id: string) => {
    const job = jobs.find((j) => j.id === id)
    if (!job || job.status !== 'working') return
    // On the server: it stops there; the phone was never busy with it.
    if (job.onServer) {
      void dropTalk(id)
      talkOrdered.current.delete(id)
      const back = job.day?.plan ? { status: 'sorted' as const, day: { ...job.day, approved: false } } : { status: 'held' as const }
      setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...back, onServer: undefined, progress: 0 } : j)))
      if (back.status === 'held') await holdJob(id)
      else await recordDay(id, back.day!)
      await setJobFields(id, { onServer: undefined })
      return
    }
    if (job.day?.plan && job.day.approved) {
      await recordDay(id, { ...job.day, approved: false })
      await resetAttempts(id)
    } else await holdJob(id)
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, status: job.day?.plan ? 'sorted' : 'held', progress: 0 } : j)))
    setNotice('Stopped. The Cutter starts again in a moment to free the phone.')
    restartPage()
  }

  const startHeld = useCallback((id: string) => {
    void resetAttempts(id).finally(() => {
      setJobs((js) =>
        js.map((j) =>
          j.id === id
            ? {
                ...j,
                status: j.day?.plan ? (j.day.approved ? 'approved' : 'sorted') : 'queued',
                error: undefined,
                retried: false,
              }
            : j,
        ),
      )
    })
  }, [])

  // A removed video is only gone for good after a moment: Remove sits in the
  // row and deletes the kept copy, so a wrong tap gets an Undo.
  const [undo, setUndo] = useState<{ label: string; onUndo: () => void } | null>(null)
  const removeJob = useCallback((id: string) => {
    const all = jobsRef.current
    const gone = withParts([id], all)
    const going = all.filter((j) => gone.has(j.id))
    if (going.length === 0) return
    setJobs((js) => js.filter((j) => !gone.has(j.id)))
    const forget = () => {
      setUndo((current) => (current?.label === label ? null : current))
      for (const job of going) {
        if (job.url) URL.revokeObjectURL(job.url)
        if (job.result?.storedAs) {
          const cut = job.result.storedAs
          void (copying.current.get(job.id) ?? Promise.resolve()).finally(() => forgetCut(cut))
        }
        if (job.joinedAs) void forgetCut(job.joinedAs)
        if (job.onServer) void dropTalk(job.id)
      }
      void (persisting.current.get(id) ?? Promise.resolve())
        .then(() => forgetJob(id))
        .then(() => sweepBank())
    }
    const timer = window.setTimeout(forget, UNDO_MS)
    const label = `Removed ${going.find((j) => j.id === id)?.name ?? 'the video'}.`
    setUndo({
      label,
      onUndo: () => {
        window.clearTimeout(timer)
        setUndo(null)
        setJobs((js) => {
          const here = new Set(js.map((j) => j.id))
          return [...js, ...going.filter((j) => !here.has(j.id))]
        })
      },
    })
  }, [])

  const clearFinished = useCallback(() => {
    setJobs((current) => {
      // Batch and format videos are followed, and cleared, on their own tabs.
      const finished = (j: Job) => (j.status === 'done' || j.status === 'failed') && !j.batch && !j.forFormat
      for (const j of current) {
        if (!finished(j)) continue
        if (j.url) URL.revokeObjectURL(j.url)
        if (j.status === 'done' && j.result?.storedAs) {
          const cut = j.result.storedAs
          void (copying.current.get(j.id) ?? Promise.resolve()).finally(() => forgetCut(cut))
        }
        // A failed video is kept for Try again until it is cleared.
        if (j.status === 'failed') void forgetJob(j.id)
        if (j.joinedAs) void forgetCut(j.joinedAs)
      }
      const gone = withParts(current.filter(finished).map((j) => j.id), current)
      return current.filter((j) => !gone.has(j.id))
    })
  }, [])

  /** Stores a campaign and puts it in the list, newest first. */
  const store = async (edited: Campaign): Promise<Campaign> => {
    const saved = await saveCampaign(withGeneralAngle(edited))
    setCampaigns((cs) => ordered([saved, ...(cs ?? []).filter((c) => c.id !== saved.id)]))
    return saved
  }

  const saveCampaignEdit = async (edited: Campaign, isNew: boolean) => {
    const saved = await store(edited)
    if (isNew) {
      // Usable at once: its videos go to its General angle until he adds
      // angles of his own. Its page opens, where the General angle's look,
      // new angles and its posting are.
      select(saved, saved.angles.find((a) => a.general) ?? saved.angles[0])
      setEditing(null)
      setTab('campaigns')
      setOpenCampaignId(saved.id)
    } else {
      select(saved, saved.angles.find((a) => a.id === angleId))
      setEditing(null)
    }
  }

  const saveAngleEdit = async (owner: Campaign, edited: Angle, clips?: AngleClips) => {
    if (clips) setAngleClips(await saveAngleClips(angleKey(owner.id, edited.id), clips))
    const exists = owner.angles.some((a) => a.id === edited.id)
    const angles = exists ? owner.angles.map((a) => (a.id === edited.id ? edited : a)) : [...owner.angles, edited]
    const saved = await store({ ...owner, angles })
    select(saved, edited)
    setEditing(null)
  }

  /** The brand's rules go with the campaign, to both phones; his own
   *  accounts and times go to his profile. */
  const savePosting = async (owner: Campaign, rules: CampaignPosting, place: CampaignPlace | null, catchUp: string[] = [], redo: RedoMode | null = null, seen?: string[]) => {
    if (place) {
      await saveCampaignPlace(owner.id, place, seen)
      setPosting(postingHere())
      // Videos already made were fixed to the accounts the campaign had; the
      // ones he just added are caught up when he asked for it. A failure here
      // is said, not swallowed - the new accounts are saved either way, and
      // saving again retries it.
      if (catchUp.length > 0) {
        await attachAccounts(owner.id, catchUp)
          .then((result) => setNotice(attachSummary(result)))
          .catch((error: unknown) =>
            setNotice(`The new account is saved, but the videos already made could not be updated: ${error instanceof Error ? error.message : String(error)} Save posting again to retry.`),
          )
      }
    }
    const saved = await store({ ...owner, posting: rules })
    select(saved, saved.angles.find((a) => a.id === angleId))
    setEditing(null)
    // Captions already made, written again with the rules just saved.
    if (redo) {
      await redoCaptions(owner.id, rules, undefined, redo)
        .then((result) => setNotice(redoSaid(owner.name, result, redo, rules.hashtags)))
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          setNotice(
            /unknown action/i.test(message)
              ? 'The rules are saved, but redoing captions needs the server updated first - run ./deploy-server.sh, then Save posting again with it ticked.'
              : `The rules are saved, but the captions could not be redone: ${message} Save posting again to retry.`,
          )
        })
    }
  }

  /** "2 accounts · 6 PM, 8 PM · you approve" - how a campaign posts, from
   *  this phone. */
  const postingLine = (owner: Campaign): string => {
    const rules = owner.posting ?? NO_POSTING
    const approval = rules.approval === 'direct' ? 'straight away' : rules.approval === 'brand' ? 'brand approves' : 'you approve'
    if (!posting) return owner.posting ? `Not set up on this phone · ${approval}` : 'Not set up - finished videos stay on the phone'
    const place = placeFor(posting.profile, owner.id)
    if (place.accounts.length === 0) return 'No accounts picked - its videos are not sent'
    // His own times, else random ones from its window or the default one.
    const own = ownDayTimes(place)
    const times = own.length > 0 ? own.map(timeLabel).join(', ') : windowLabel(windowOf(place))
    return `${place.accounts.length} account${place.accounts.length === 1 ? '' : 's'} · ${times} · ${approval}`
  }

  /** The posting profile on this phone changed (saved by posting.ts). */
  const postingChanged = useCallback(() => setPosting(postingHere()), [])

  /** Every post of one campaign not out yet, stopped - what it did, in words. */
  const stopPosts = async (owner: Campaign): Promise<string> => {
    let stopped: number
    let unposting = 0
    let failed = 0
    try {
      ;({ stopped, unposting } = await stopCampaignPosts(owner.id))
    } catch (error) {
      // A server from before stop-campaign: stop its posts one by one instead.
      if (!(error instanceof Error) || !/unknown action/i.test(error.message)) throw error
      const outcome = await stopPostsNow(stoppable((await listPosts(true)).filter((p) => p.campaignId === owner.id)))
      stopped = outcome.stopped
      failed = outcome.failed.length
    }
    countPosts()
    if (failed > 0) return `Stopped ${stopped} ${owner.name} posts; ${failed} didn't stop - press again to retry them.`
    if (stopped === 0) return `No ${owner.name} posts were waiting or scheduled.`
    const done = `Stopped ${stopped} ${owner.name} post${stopped === 1 ? '' : 's'} - none of them will go out.`
    return unposting > 0
      ? `${done} ${unposting} ${unposting === 1 ? 'is' : 'are'} being taken out of Postiz over the next few minutes.`
      : done
  }

  /** A format deleted (or its campaign): its script and takes go too. */
  const forgetFormats = async (angles: readonly Angle[]) => {
    const takes = (await Promise.all(angles.filter((a) => a.isFormat).map((a) => deleteFormatScript(a.id).catch(() => [])))).flat()
    if (takes.length > 0) await retireBankFiles(takes).then(sweepBank)
  }

  const removeCampaign = async (id: string) => {
    void forgetFormats((campaigns ?? []).find((c) => c.id === id)?.angles ?? [])
    await deleteCampaign(id)
    const rest = ordered((campaigns ?? []).filter((c) => c.id !== id))
    setCampaigns(rest)
    setEditing(null)
    select(rest[0] ?? null)
  }

  const removeAngle = async (owner: Campaign, id: string) => {
    void forgetFormats(owner.angles.filter((a) => a.id === id))
    setAngleClips(await saveAngleClips(angleKey(owner.id, id), {}).catch(() => angleClips))
    const saved = await store({ ...owner, angles: owner.angles.filter((a) => a.id !== id) })
    select(saved)
    setEditing(null)
  }

  const newAngle = (owner: Campaign, from: Angle) => {
    const angle = copyAngle(from, crypto.randomUUID(), `Angle ${owner.angles.filter((a) => !a.general).length + 1}`)
    setEditing({ kind: 'angle', campaign: owner, angle, isNew: true, copiedFrom: from.name })
  }

  /** A new format: the campaign's General look to start from, under his
   *  name, then straight into its editor to set the clips joined onto every
   *  take. Never used to sort a day's videos (no words to listen for). */
  const newFormat = (owner: Campaign, name: string) => {
    const from = owner.angles.find((a) => a.general) ?? owner.angles[0]
    const angle: Angle = { ...copyAngle(from, crypto.randomUUID(), name), isFormat: true, recognize: [] }
    setEditing({ kind: 'angle', campaign: owner, angle, isNew: true, copiedFrom: from.name })
  }

  /** The clips a format joins onto every take, by name. */
  const formatClips = (owner: Campaign, angle: Angle): FormatClips => {
    const set = angleClips[angleKey(owner.id, angle.id)] ?? {}
    const name = (id: string | undefined) => {
      const clip = id ? clipList.find((c) => c.id === id) : undefined
      return clip ? clipName(clip) : undefined
    }
    return { before: name(set.before), after: name(set.after), middle: set.cues?.length ?? 0 }
  }

  /** A format video taken out: still being made, made this session, or kept
   *  from before - none of them posted anywhere yet. */
  const removeFormatVideo = (id: string) => {
    if (jobsRef.current.some((j) => j.id === id)) removeJob(id)
    else void forgetJob(id).finally(() => setHeldVersion((v) => v + 1))
    setTimeout(() => setHeldVersion((v) => v + 1), 500)
  }

  /** "Schedule for the week" (or the next 5 days) on a format: its made
   *  videos spread over those days at the campaign's times (formats.ts), sent
   *  as scheduled - they go at their time without asking again. Each leaves
   *  the phone's keeping once the outbox has its own copy. Says how it went. */
  const scheduleFormat = async (owner: Campaign, _angle: Angle, ids: string[], days: number): Promise<string> => {
    const local = postingHere()
    if (!local) return 'Set posting up in Settings first.'
    const place = placeFor(local.profile, owner.id)
    if (place.accounts.length === 0) return `Pick ${owner.name}'s accounts first: Campaigns, open it, then Posting.`
    const kept = (await heldVideos()).filter((r) => ids.includes(r.id) && r.held)
    // Made this session but not kept (the phone had no room): from memory.
    const memory = jobsRef.current.filter((j) => ids.includes(j.id) && j.status === 'done' && j.result && !kept.some((r) => r.id === j.id))
    const items = [
      ...kept.map((r) => ({ id: r.id, version: r.version, name: r.fileName, held: r.held!, blob: null as Blob | null })),
      ...memory.map((j) => ({
        id: j.id,
        version: j.version,
        name: j.name,
        held: { transcript: transcriptOf(j, j.result!, planFor(j) ?? null), headline: j.result!.headline, duration: j.result!.newDurationSec, size: j.result!.blob.size },
        blob: j.result!.blob as Blob | null,
      })),
    ]
    if (items.length === 0) return 'Nothing left to schedule.'
    const slots = spreadOver({ count: items.length, days, place, campaignId: owner.id, taken: takenBy(lastPosts(), jobsRef.current, owner.id) })
    const batchId = `f-${Date.now().toString(36)}`
    const went: typeof slots = []
    for (const [i, item] of items.entries()) {
      const slot = slots[i]
      const blob = item.blob ?? (await loadHeldVideo(item.id))
      if (!slot || !blob) continue
      await queueSend(
        {
          key: postKeyOf(item.id, item.version),
          profileId: local.profile.id,
          campaign: { id: owner.id, name: owner.name, posting: owner.posting ?? NO_POSTING },
          meta: {
            transcript: item.held.transcript,
            headline: item.held.headline,
            duration: item.held.duration,
            fileName: item.name,
            batch: { id: batchId, date: slot.date, time: slot.time, size: items.length },
            scheduled: true,
          },
        },
        blob,
      )
      await forgetJob(item.id)
      setJobs((js) => js.filter((j) => j.id !== item.id))
      went.push(slot)
    }
    setHeldVersion((v) => v + 1)
    if (went.length === 0) return "They couldn't be scheduled - they're no longer on this phone."
    return `${went.length} scheduled: ${daysLine(went)}, at ${owner.name}'s times. They post by themselves - see them in Posts.`
  }

  const finished = useMemo(() => jobs.filter((j) => j.status === 'done' && j.result && !j.batch && !j.forFormat), [jobs])
  // "Approve all" never covers a video marked Needs you - those wait for him
  // to look.
  const sorted = jobs.filter((j) => j.status === 'sorted' && j.day?.guess?.sure !== false)
  const reactionCampaigns = reactionChoices(campaigns ?? [])
  // Batch videos are followed on the Batch tab, format takes on Formats.
  const listed = useMemo(() => jobs.filter((j) => j.status !== 'joined' && !j.batch && !j.forFormat), [jobs])
  // Variations (More -> Variations) are on their own screen, never the batch's.
  const batchJobs = useMemo(() => jobs.filter((j) => j.batch && !j.batch.variation), [jobs])
  const variationJobs = useMemo(() => jobs.filter((j) => j.batch?.variation), [jobs])
  // What the phone is busy with that isn't a batch video - the batch's
  // videos wait their turn behind it (the line above), and the Batch tab
  // says so rather than looking stuck.
  const busyWith = jobs.find((j) => j.status === 'working' && !j.batch) ?? null
  // Make now is done once none of that campaign's batch videos is waiting.
  useEffect(() => {
    if (rush.length === 0) return
    const now = Date.now()
    const next = rush.flatMap((r) => {
      if (jobs.some((j) => j.campaignId === r.id && j.batch && !j.batch.variation && !j.batch.kept && j.status === 'queued')) return [r.seen ? r : { ...r, seen: true }]
      // All of them started - or none ever came (nothing was due).
      return r.seen || now - r.at > RUSH_WAIT_MS ? [] : [r]
    })
    if (next.length !== rush.length || next.some((r, i) => r !== rush[i])) setRush(next)
  }, [jobs, rush])
  // A check open on a video that is no longer there to check (taken out,
  // or heard again): nothing is on screen, yet the line still held every
  // batch video back for it.
  useEffect(() => {
    if (!reviewing) return
    if (jobs.some((j) => j.id === reviewing[0] && j.day?.plan)) return
    const rest = reviewing.slice(1).filter((id) => jobs.some((j) => j.id === id && j.day?.plan))
    setReviewing(rest.length > 0 ? rest : null)
  }, [jobs, reviewing])
  const formatJobs = useMemo(() => jobs.filter((j) => j.forFormat), [jobs])
  const [dismissedJoins, setDismissedJoins] = useState<Set<string>>(() => new Set())
  // Recordings filmed one right after the other, offered to be joined.
  const joinPairs = useMemo(
    () => new Map(joinSuggestions(jobs.filter(joinable).map((j) => ({ id: j.id, filmedAt: j.filmedAt, seconds: j.seconds })), dismissedJoins)),
    [jobs, dismissedJoins], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const summary = useMemo(() => {
    if (listed.length === 0) return ''
    const parts: string[] = []
    const unsure = jobs.filter((j) => j.status === 'sorted' && j.day?.guess?.sure === false).length
    const toApprove = jobs.filter((j) => j.status === 'sorted').length - unsure
    const failed = listed.filter((j) => j.status === 'failed' || j.status === 'held').length
    if (unsure > 0) parts.push(`${unsure} need${unsure === 1 ? 's' : ''} you`)
    if (toApprove > 0) parts.push(`${toApprove} to approve`)
    parts.push(`${finished.length} of ${listed.length} ready`)
    if (failed > 0) parts.push(`${failed} failed`)
    return parts.join(' · ')
  }, [finished, jobs, listed])
  // Videos he set up in their row (where it goes, headline, music,
  // pictures): Edit goes straight to the captions, not the questions he
  // already answered there (his ask, 2026-12-04).
  const [setUp, setSetUp] = useState<ReadonlySet<string>>(() => new Set())
  const markSetUp = (id: string) => setSetUp((s) => (s.has(id) ? s : new Set(s).add(id)))
  // Only the videos that need him are rows (his pick, 2026-12-03); the
  // ones being made or done fold into one quiet line he can open.
  const [seeAll, setSeeAll] = useState(false)
  const needsHimNow = (j: Job) => j.status === 'sorted' || j.status === 'failed' || j.status === 'held'
  const background = useMemo(() => listed.filter((j) => !needsHimNow(j)), [listed])
  const shownJobs = seeAll ? listed : listed.filter(needsHimNow)
  const backgroundLine = useMemo(() => {
    const made = background.filter((j) => j.status === 'done').length
    const making = background.length - made
    return [making > 0 ? `${making} being made` : null, made > 0 ? `${made} done` : null].filter(Boolean).join(' · ')
  }, [background])
  const shareAll = useMemo(
    () => finished.map((j) => new File([j.result!.blob], outputName(j.name, j.label), { type: 'video/mp4' })),
    [finished],
  )
  const canShareAll = useMemo(() => shareAll.length > 1 && canShareFiles(shareAll), [shareAll])
  const [shareAllFailed, setShareAllFailed] = useState(false)

  const busy = jobs.some((j) => j.status === 'working')
  const workToLose = async () => {
    if (busy) return 'A video is being made right now. Leaving stops it; it starts again when you come back. Leave anyway?'
    if (finished.length > 0) return "Leaving clears the finished videos on this page. Send them first if you haven't. Leave anyway?"
    return null
  }

  const ownCampaigns = (campaigns ?? []).filter((c) => !c.general)
  /** The Trial reels campaign (TrialView): posting to his Instagram account
   *  around the clock, each video at its time with no approval. Kept as a
   *  reaction campaign so no talking video is ever sorted into it. */
  const createTrialCampaign = async (accountId: string): Promise<Campaign> => {
    const id = crypto.randomUUID()
    await saveCampaignPlace(id, { accounts: [accountId], times: [] })
    setPosting(postingHere())
    return store({
      ...blankCampaign(id),
      name: 'Trial reels',
      trial: true,
      format: 'reaction',
      posting: { caption: 'claude', rules: '', hashtags: [], approval: 'direct', remind: false },
      updatedAt: Date.now(),
    })
  }

  const startNewCampaign = () => setEditing({ kind: 'campaign', campaign: { ...blankCampaign(crypto.randomUUID()), createdAt: Date.now() }, isNew: true })

  /** Each reaction clip becomes a video with the product clip picked for
   *  them, listened to first - the product clip - for any talking. */
  const addReactions = (picked: File[]) => {
    if (!campaign || !angle || !product) {
      pickSaved()
      return
    }
    const settings = { ...PRESETS[preset] }
    const parts = { productId: product.id, productName: product.file.name, productType: product.file.type }
    // The headline look picked above the clips, when it isn't the angle's own.
    const look = reactionLooks[campaign.id]
    const headlineStyle = look && look !== angle.headline.style ? { headlineStyle: look } : {}
    const added: Job[] = picked.map((file) => ({
      id: `${Date.now()}-${nextId++}`,
      name: file.name,
      file,
      campaignId: campaign.id,
      angleId: angle.id,
      label: labelOf(campaign, angle),
      headlineText,
      settings,
      cleanSpeech,
      status: 'queued',
      phase: 'cutting',
      progress: 0,
      day: { approved: false, chosen: true, ...headlineStyle },
      reaction: { ...parts, productFile: product.file },
    }))
    setJobs((current) => [...current, ...added])
    setNotice(null)
    const productSaved = persistProduct(product.id, product.file)
    const saving = added.map((job) => {
      const saved = productSaved
        .then(() =>
          persistJob({
            id: job.id,
            fileBlob: job.file!,
            fileName: job.name,
            fileType: job.file!.type,
            campaignId: job.campaignId,
            angleId: job.angleId,
            headlineText: job.headlineText,
            settings: job.settings,
            cleanSpeech: job.cleanSpeech,
            day: job.day,
            reaction: parts,
            ...(job.later ? { later: true } : {}),
          }),
        )
        .catch(() => {})
      persisting.current.set(job.id, saved)
      return saved
    })
    void Promise.all(saving).finally(pickSaved)
  }

  /** The bank files the videos on the page are still to be made from. */
  const jobsNow = useRef<Job[]>([])
  jobsNow.current = jobs
  /** Deletes the footage a spent bank let go of, once nothing needs it. */
  const sweepBank = () => {
    sweepBankRef.current = sweepBank
    const inUse = jobsNow.current.flatMap((j) =>
      j.status === 'done' ? [] : [...(j.montage?.bank ? filesOf(j.montage.bank) : []), ...(j.formatMix ?? []).map((take) => take.id)],
    )
    void sweepRetiredBankFiles(inUse)
  }

  /** A batch from the Batch tab: each video is a clips-and-music video of
   *  a reaction and a product from the bank, made in turn, then sent up to
   *  wait for his approval at its day and time. */
  const addBatch = (owner: Campaign, ownerAngle: Angle, videos: BatchVideo[], retire: string[] = []) => {
    const settings = { ...PRESETS[preset] }
    const added: Job[] = videos.map((v) => ({
      id: `${Date.now()}-${nextId++}`,
      name: v.trial
        ? trialFileName(v.reaction)
        : v.copy
          ? `${bareName(v.reaction.name)} + ${bareName(v.music?.name ?? 'song')}.mp4`
          : `${[v.reaction, ...(v.steps ? v.steps.map((s) => s.file) : [v.product])].map((f) => f.name.replace(/\.[^./]+$/, '')).join(' + ')}.mp4`,
      file: null,
      campaignId: owner.id,
      angleId: ownerAngle.id,
      label: labelOf(owner, ownerAngle),
      headlineText: v.headline,
      settings,
      cleanSpeech: false,
      status: 'queued',
      phase: 'cutting',
      progress: 0,
      montage: {
        bank: {
          reaction: v.reaction,
          product: v.product,
          music: v.music,
          ...(v.voice ? { voice: true } : {}),
          ...(v.formula ? { formula: v.formula } : {}),
          ...(v.greenScreen ? { greenScreen: v.greenScreen } : {}),
          ...(v.split ? { split: v.split } : {}),
          ...(v.countdown ? { countdown: v.countdown } : {}),
          ...(v.dm ? { dm: v.dm } : {}),
          ...(v.twin ? { twin: v.twin } : {}),
          ...(v.steps ? { steps: v.steps } : {}),
          ...(v.headlineStyle ? { headlineStyle: v.headlineStyle } : {}),
          ...(v.trial ? { trial: v.trial } : {}),
          ...(v.copy ? { copy: v.copy } : {}),
        },
        clips: [],
        music: 'bank',
      },
      // Its look goes with it, for how each hook does (batchHooks.ts).
      batch: {
        ...v.batch,
        look: v.formula ? ('formula' as const) : (v.headlineStyle ?? ownerAngle.headline.style),
        // Its song too, for how each song does (Analytics).
        ...(v.music ? { song: bareName(v.music.name) } : {}),
      },
    }))
    setJobs((current) => [...current, ...added])
    for (const job of added) {
      const saved = persistJobRow({
        id: job.id,
        fileName: job.name,
        fileType: 'video/mp4',
        campaignId: job.campaignId,
        angleId: job.angleId,
        headlineText: job.headlineText,
        settings,
        cleanSpeech: false,
        montage: { bank: job.montage!.bank, clips: [], music: 'bank' },
        batch: job.batch,
      })
      persisting.current.set(job.id, saved)
    }
    // A spent bank's footage: deleted once these videos, saved first, no
    // longer need it.
    if (retire.length > 0) {
      void Promise.all(added.map((j) => persisting.current.get(j.id)))
        .then(() => retireBankFiles(retire))
        .then(() => sweepBank())
    }
  }

  const addBatchRef = useRef(addBatch)
  addBatchRef.current = addBatch
  /** Runs every batch's top-up now - after its number changed from the
   *  Analytics tab, say. Set by the effect below. */
  const runBatchesRef = useRef<() => void>(() => {})
  // Each campaign's scheduled videos evenly spread over the whole day
  // (keepEven.ts): whenever the app is open - opened, back on screen, every
  // half hour. Everything already scheduled once after this update, then any
  // campaign whose coming days came out uneven. On the Cutter server too
  // ("why does it not do it on the server?"): it is open day and night, so
  // nobody has to keep the app open while a few hundred are moved. Both at
  // once is harmless - the posting function moves each video once.
  useEffect(() => {
    if (!posting?.profile) return
    const run = () => {
      if (document.visibilityState !== 'visible') return
      void keepEven().then(({ moved, left }) => {
        if (SERVER_MODE || moved === 0) return
        setNotice(
          left > 0
            ? `Spreading your scheduled videos evenly over the whole day: ${moved} moved, ${left} to go. Postiz takes only so many changes an hour, so the rest follow by themselves, soonest first - the app can be closed.`
            : `Spread ${moved} scheduled video${moved === 1 ? '' : 's'} evenly over the whole day.`,
        )
      })
    }
    run()
    document.addEventListener('visibilitychange', run)
    const timer = window.setInterval(run, 30 * 60_000)
    return () => {
      document.removeEventListener('visibilitychange', run)
      window.clearInterval(timer)
    }
  }, [posting?.profile?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Batches that keep going (batchRun.ts): whenever the app is open - opened,
  // back on screen, or every half hour - each running batch keeps up with its
  // number: days over it lose the extra, days missing are made. The Batch tab
  // does its own campaign while it is open, so this waits until it is closed.
  useEffect(() => {
    const profile = posting?.profile
    if (!profile || !campaigns || tab === 'batch') return
    let alive = true
    const run = async () => {
      for (const owner of campaigns) {
        if (!alive || document.visibilityState !== 'visible') return
        const place = placeFor(profile, owner.id)
        if (place.accounts.length === 0) continue
        // Read inside the lock, so it is never a copy from before another
        // top-up of it saved.
        await oneAtATime(owner.id, async () => {
          let bank = await loadBatchBank(owner.id)
          // A batch moved to the Cutter server is made there, never here too.
          if (!alive || !bank || !(bank.running || copiesToMake(bank) > 0) || (bank.where === 'server' && !SERVER_MODE)) return null
          if (bank.layout === 'trial') {
            // A Trial loop: no more a day than Instagram takes trials on its
            // account, and nothing at all where it takes none.
            const allowed = withAccounts(bank, profile.settings.trial, place.accounts)
            if (allowed !== bank) await saveBatchBank((bank = allowed))
            if (bank.runProblem === NOT_ALLOWED || !profile.trialReels) return null
          }
          if (overfull(bank, new Date(), dislikedBy(lastPosts(), owner.id)).length > 0) {
            ;({ bank } = await trimDown({ bank, campaignId: owner.id, jobs: jobsRef.current, removeJob, save: keepStopped(saveBatchBank, loadBatchBank) }))
            if (!bank.running) return null
          }
          const angle = owner.angles.find((a) => a.id === bank.angleId) ?? owner.angles[0]
          return topUp({
            bank,
            campaign: owner,
            place,
            profileId: profile.id,
            taken: takenBy(lastPosts(), jobsRef.current, owner.id),
            disliked: dislikedBy(lastPosts(), owner.id),
            save: keepStopped(saveBatchBank, loadBatchBank),
            make: (videos, retire) => addBatchRef.current(owner, angle, videos, retire),
          })
        }).catch(() => {})
      }
    }
    void run()
    runBatchesRef.current = () => void run()
    const onShow = () => {
      if (document.visibilityState === 'visible') void run()
    }
    document.addEventListener('visibilitychange', onShow)
    const timer = window.setInterval(() => void run(), 30 * 60_000)
    return () => {
      alive = false
      runBatchesRef.current = () => {}
      document.removeEventListener('visibilitychange', onShow)
      window.clearInterval(timer)
    }
  }, [posting?.profile, campaigns, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  // On the Cutter server (serverMode.ts): a bank from the phone is made at
  // once; Start over and "back to the phone" are carried out with the jobs
  // here; and what is being made is reported for the phone to show.
  useEffect(() => {
    if (!SERVER_MODE) return
    const onBanks = () => runBatchesRef.current()
    const onCommand = (event: Event) => {
      const { campaignId, command, done } = (event as CustomEvent<ServerCommand>).detail
      void (async () => {
        const bank = await loadBatchBank(campaignId)
        if (bank && command === 'start-over') {
          // Start and Stop stay the phone's: it stopped the batch itself when
          // he tapped Start over, and may have started it again since.
          const save = async (next: BatchBank) => saveBatchBank({ ...next, running: (await loadBatchBank(campaignId))?.running ?? next.running })
          // After a top-up of it that is running, never instead of it.
          let done = null
          for (let tries = 0; done === null && tries < 20; tries++) {
            await settled(campaignId)
            const latest = (await loadBatchBank(campaignId)) ?? bank
            done = await oneAtATime(campaignId, () => startOver({ bank: latest, campaignId, jobs: jobsRef.current, removeJob, save }))
          }
        }
        if (bank && command === 'back-to-phone') {
          for (const job of jobsRef.current) if (job.campaignId === campaignId && job.batch && !job.batch.variation && !job.batch.kept && job.status === 'queued') removeJob(job.id)
          await saveBatchBank({ ...bank, running: false })
        }
      })()
        .catch((error) => serverLog(`${command}: ${error instanceof Error ? error.message : String(error)}`))
        .finally(done)
    }
    // Stopped on the phone: nothing more of it is made here - the videos
    // queued and not started go, the days counted from what is left
    // (batchRun.stopBatch), as Stop does on the phone.
    const onStop = (event: Event) => {
      const campaignId = (event as CustomEvent<string>).detail
      const queued = () => jobsRef.current.some((j) => j.campaignId === campaignId && j.batch && !j.batch.variation && !j.batch.kept && j.status === 'queued')
      if (!queued()) return
      void nextInLine(campaignId, async () => {
        const bank = await loadBatchBank(campaignId)
        if (!bank || bank.running || copiesToMake(bank) > 0 || !queued()) return
        const posts = await listPosts(true)
        await saveBatchBank(stopBatch({ bank, campaignId, jobs: jobsRef.current, posts, removeJob }))
      }).catch((error) => serverLog(`stop: ${error instanceof Error ? error.message : String(error)}`))
    }
    window.addEventListener(SERVER_BANKS_EVENT, onBanks)
    window.addEventListener(SERVER_COMMAND_EVENT, onCommand)
    window.addEventListener(SERVER_STOP_EVENT, onStop)
    reportMaking(() => {
      const making: Record<string, ServerMaking> = {}
      for (const job of jobsRef.current) {
        if (!job.batch || job.batch.variation || job.batch.kept) continue
        const one = (making[job.campaignId] ??= { queued: 0, now: null, failed: 0 })
        if (job.status === 'queued') one.queued++
        else if (job.status === 'failed' || job.status === 'held') one.failed = (one.failed ?? 0) + 1
        else if (job.status !== 'done') {
          one.now = job.name
          one.progress = job.progress
        }
      }
      return making
    })
    return () => {
      window.removeEventListener(SERVER_BANKS_EVENT, onBanks)
      window.removeEventListener(SERVER_COMMAND_EVENT, onCommand)
      window.removeEventListener(SERVER_STOP_EVENT, onStop)
    }
  }, [removeJob])

  // The Cutter server (serverLink.ts): once its address is in Settings, every
  // batch is made there - handed over, sent each change he makes, and what it
  // made read back - whenever the app is open; nothing waits on it.
  useEffect(() => {
    const profile = posting?.profile
    if (SERVER_MODE || !profile || !campaigns) return
    let alive = true
    const ids = campaigns.filter((c) => placeFor(profile, c.id).accounts.length > 0).map((c) => c.id)
    const run = () => {
      if (!alive || !serverUrl() || document.visibilityState !== 'visible') return
      void linkBatches({ campaignIds: ids, jobs: () => jobsRef.current, removeJob }).catch(() => {})
    }
    let soon = 0
    const onSaved = () => {
      window.clearTimeout(soon)
      soon = window.setTimeout(run, 2000)
    }
    run()
    window.addEventListener(BATCH_BANK_SAVED, onSaved)
    window.addEventListener(SERVER_URL_EVENT, run)
    document.addEventListener('visibilitychange', run)
    const timer = window.setInterval(run, 30_000)
    return () => {
      alive = false
      window.clearTimeout(soon)
      window.clearInterval(timer)
      window.removeEventListener(BATCH_BANK_SAVED, onSaved)
      window.removeEventListener(SERVER_URL_EVENT, run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [posting?.profile, campaigns, removeJob]) // eslint-disable-line react-hooks/exhaustive-deps

  // Analytics: each account's views as the server last read them (views.ts),
  // fetched when the app opens, comes back on screen, and every half hour.
  const [accountViews, setAccountViews] = useState<ViewsByAccount>(() => lastViews())
  const [viewsLoading, setViewsLoading] = useState(false)
  // What works in each batch campaign (hookInsights.ts), with the views.
  const [insights, setInsights] = useState(() => lastInsights())
  // The campaigns put in order again once their first videos' dates come in.
  const datesKey = JSON.stringify(insights.campaignDates ?? {})
  useEffect(() => {
    setCampaigns((cs) => (cs ? ordered(cs) : cs))
  }, [datesKey])
  /** Bumped to read the batches again: after a change from Analytics, and
   *  whenever Analytics opens (the Batch tab changes them too). */
  const [bankVersion, setBankVersion] = useState(0)
  useEffect(() => {
    if (!posting?.profile) return
    let alive = true
    const load = () => {
      setViewsLoading(true)
      void listInsights()
        .then(async (got) => {
          if (!alive) return
          setInsights(got)
          // "Use the best hooks" follows the numbers as they change.
          let changed = false
          for (const hooks of got.campaigns) {
            const bank = await loadBatchBank(hooks.id).catch(() => null)
            const next = bank ? followFavour(bank, hooks) : null
            if (next) {
              await saveBatchBank(next)
              changed = true
            }
          }
          if (changed && alive) setBankVersion((v) => v + 1)
        })
        .catch(() => {})
      void listViews()
        .then((got) => {
          if (alive) setAccountViews(got)
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setViewsLoading(false)
        })
    }
    load()
    const onShow = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onShow)
    const timer = window.setInterval(load, 30 * 60_000)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onShow)
      window.clearInterval(timer)
    }
  }, [posting?.profile])
  useEffect(() => {
    if (tab === 'analytics') setBankVersion((v) => v + 1)
  }, [tab])
  const analyticsRows = useCampaignRows(campaigns, posting?.profile ?? null, accountViews, bankVersion)
  /** Yes (the new number) or Not now (null) to a suggestion: the batch
   *  follows a yes at once. */
  const answerRate = (campaignId: string, to: number | null) =>
    void answerSuggestion(campaignId, to).then(() => {
      setBankVersion((v) => v + 1)
      if (to !== null) runBatchesRef.current()
    })
  const setViewTarget = (campaignId: string, target: number | null) => void saveTarget(campaignId, target).then(() => setBankVersion((v) => v + 1))
  /** "Use the best hooks" on (with what the numbers say now) or off. */
  const setUseBest = (campaignId: string, on: boolean) =>
    void (async () => {
      const bank = await loadBatchBank(campaignId)
      if (!bank) return
      const hooks = insights.campaigns.find((c) => c.id === campaignId)
      const next = on ? (followFavour({ ...bank, useBest: true, favour: undefined }, hooks) ?? { ...bank, useBest: true }) : { ...bank, useBest: false }
      await saveBatchBank(next)
      setBankVersion((v) => v + 1)
    })()
  /** Posting more at the best hours, on or off. */
  const setBestHoursOff = (off: boolean) =>
    void saveBestHoursOff(off)
      .then(() => setPosting(postingHere()))
      .catch(() => {})

  /** Recordings he joined before adding: one video, put together first,
   *  then heard and sorted like any other he drops in. */
  /** From the timeline editor's picker (JoinPicker): one video or several put
   *  together, opened in the timeline editor once heard. Through the silence
   *  cutter as usual, or nothing cut by itself - then posted, or kept. */
  /** Join clips: put together in this order, then cut, captioned and named
   *  like any of his videos, on the list to approve. */
  const addJoinClips = (files: File[]) => {
    if (files.length === 0) return
    if (files.length === 1) addFiles(files, true, true)
    else addJoined(files)
  }

  /** Timeline editor: opened raw, as filmed (rawEdit.ts) - several put
   *  together first - and kept, not posted. */
  const addOwnEdit = (files: File[], goes: EditGoes = 'keep') => {
    if (files.length === 0) return
    setEditorWanted(files.length === 1 ? files[0].name : files.map((f) => f.name).join(' + '))
    if (goes === 'cut') {
      if (files.length === 1) addFiles(files, true, true)
      else addJoined(files)
      return
    }
    const own = { noCut: true as const, ownEdit: goes, ...(goes === 'keep' ? { raw: true as const } : {}) }
    if (files.length > 1) {
      addJoined(files, own)
      return
    }
    const file = files[0]
    const settings = { ...PRESETS[preset] }
    const job: Job = {
      id: `${Date.now()}-${nextId++}`,
      name: file.name,
      file,
      campaignId: '',
      angleId: '',
      label: '',
      headlineText: '',
      settings,
      cleanSpeech,
      status: 'queued',
      phase: 'cutting',
      progress: 0,
      day: { approved: false },
      ...own,
    }
    setJobs((current) => [...current, job])
    setNotice(null)
    const saved = persistJob({
      id: job.id,
      fileBlob: file,
      fileName: job.name,
      fileType: file.type,
      campaignId: '',
      angleId: '',
      headlineText: '',
      settings,
      cleanSpeech,
      day: job.day,
      ...own,
    }).catch(() => {})
    persisting.current.set(job.id, saved)
  }

  const addJoined = (files: File[], own?: { noCut: true; ownEdit: 'post' | 'keep'; raw?: true }) => {
    if (files.length < 2) return
    const [first, ...rest] = files
    const settings = { ...PRESETS[preset] }
    const clips = rest.map((f) => ({ name: f.name, type: f.type }))
    const job: Job = {
      id: `${Date.now()}-${nextId++}`,
      name: files.map((f) => f.name).join(' + '),
      file: first,
      campaignId: '',
      angleId: '',
      label: '',
      headlineText: '',
      settings,
      cleanSpeech,
      status: 'queued',
      phase: 'joining',
      progress: 0,
      day: { approved: false, ...(recordedClips.current.get(files.map((f) => f.name).join(' + ')) ? { marks: recordedClips.current.get(files.map((f) => f.name).join(' + ')) } : {}) },
      prejoin: { clips, files: rest },
      ...(own ?? {}),
    }
    setJobs((current) => [...current, job])
    setNotice(null)
    const saved = persistJob({
      id: job.id,
      fileBlob: first,
      fileName: job.name,
      fileType: first.type,
      campaignId: '',
      angleId: '',
      headlineText: '',
      settings,
      cleanSpeech,
      day: job.day,
      prejoin: { clips },
      ...(job.later ? { later: true } : {}),
      ...(own ?? {}),
    })
      .then(() => persistMontage(job.id, rest, null))
      .catch(() => {})
    persisting.current.set(job.id, saved)
  }

  /** A clips-and-music video he put together: nothing to listen to or
   *  approve, so it is made in turn straight away. */
  const addMontage = ({ files, music, song }: Montage) => {
    if (!campaign || !angle || files.length === 0) return
    const [first, ...rest] = files
    const parts = {
      clips: rest.map((f) => ({ name: f.name, type: f.type })),
      music,
      ...(song ? { song: { name: song.name, type: song.type } } : {}),
    }
    const settings = { ...PRESETS[preset] }
    const job: Job = {
      id: `${Date.now()}-${nextId++}`,
      name: first.name,
      file: first,
      campaignId: campaign.id,
      angleId: angle.id,
      label: labelOf(campaign, angle),
      headlineText,
      settings,
      cleanSpeech: false,
      status: 'queued',
      phase: 'cutting',
      progress: 0,
      montage: { ...parts, files: rest, ...(song ? { songFile: song } : {}) },
    }
    setJobs((current) => [...current, job])
    setNotice(null)
    const saved = persistJob({
      id: job.id,
      fileBlob: first,
      fileName: first.name,
      fileType: first.type,
      campaignId: job.campaignId,
      angleId: job.angleId,
      headlineText,
      settings,
      cleanSpeech: false,
      montage: parts,
      ...(job.later ? { later: true } : {}),
    })
      .then(() => persistMontage(job.id, rest, song))
      .catch(() => {})
    persisting.current.set(job.id, saved)
  }

  const onReactionsPicked = (picked: File[]) => {
    const problem = pickArrived(picked)
    if (problem) setNotice(problem)
    else addReactions(picked)
  }

  const onProductPicked = (picked: File[]) => {
    const problem = pickArrived(picked)
    if (problem) {
      setNotice(problem)
      return
    }
    setProduct({ id: crypto.randomUUID(), file: picked[0] })
    pickSaved()
  }

  const onPicked = (picked: File[]) => {
    const problem = pickArrived(picked)
    if (problem) setNotice(problem)
    else addFiles(picked, true)
  }

  const dropZone = (label: string, hint: string, onFiles: (files: File[]) => void = onPicked) =>
    listed.length > 0 && !dragging ? (
      // With a list to look at, adding more is one button, not half the
      // screen.
      <VideoPicker className="btn add-more" label={label} tip onFiles={onFiles}>
        <UploadIcon /> {label === "Add today's videos" ? 'Add more videos' : label}
      </VideoPicker>
    ) : (
      <VideoPicker className={dragging ? 'drop over' : 'drop'} label={label} tip onFiles={onFiles}>
        <span className="icon">
          <UploadIcon />
        </span>
        <span className="big">{dragging ? 'Drop them anywhere' : label}</span>
        <span className="hint">{hint}</span>
      </VideoPicker>
    )

  /** Finished videos that went nowhere because their campaign has no
   *  accounts picked on this phone - said, not left to be wondered about. */
  const unsent = posting
    ? jobs.filter((j) => {
        const owner = campaigns?.find((c) => c.id === j.campaignId)
        return j.status === 'done' && j.result && !j.forFormat && owner && placeFor(posting.profile, owner.id).accounts.length === 0
      })
    : []

  /** "Send to Postiz" on a finished video that didn't go by itself - the
   *  plain cut, or one made before posting was set up. */
  const postByHand = (job: Job): (() => void) | undefined => {
    const owner = campaigns?.find((c) => c.id === job.campaignId)
    if (job.status !== 'done' || !job.result || !posting || !owner) return undefined
    if (placeFor(posting.profile, owner.id).accounts.length === 0) return undefined
    if (outgoing.some((o) => jobOfPostKey(o.entry.key) === job.id)) return undefined
    return () => sendToPostiz(job, owner, job.result!, true)
  }

  /** What he has to know now - a video that stopped, the phone not
   *  answering - shown on whichever tab he is on, not only Videos. */
  const notices = (
    <>
      {phoneProblem ? (
        <div className="notice">
          <span className="warn-text">{phoneProblem}</span>
          <button type="button" className="linkbtn" onClick={() => setPhoneProblem(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className="notice">
          <span>{notice}</span>
          <button type="button" className="linkbtn" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {undo ? (
        <div className="notice">
          <span>{undo.label}</span>
          <button type="button" className="linkbtn" onClick={undo.onUndo}>
            Undo
          </button>
        </div>
      ) : null}
    </>
  )

  // What a waiting video is waiting behind - a batch video the app is making
  // by itself is not on this list, so the row says so.
  const making = jobs.find((j) => j.status === 'working')
  const behindLine = !making ? null : making.batch ? 'after the batch video being made' : making.forFormat ? 'after the format video being made' : `after ${making.name}`

  // Join clips / Timeline editor: only adding the videos in order - nothing
  // else of the Videos tab around it (his ask, 2026-11-24).
  const picking = mode === 'join' || mode === 'together'
  const joinPicker = (
        <JoinPicker
          key={mode}
          kind={mode === 'together' ? 'join' : 'editor'}
          onJoin={(files) => {
            if (mode === 'together') addJoinClips(files)
            else addOwnEdit(files, 'keep')
            setMode('day')
          }}
          onBack={() => setMode('day')}
          onNotice={setNotice}
        />
  )

  const videos = picking ? (
    <section className="screen home">
      <h1 className="visually-hidden">{mode === 'together' ? 'Join clips' : 'Timeline editor'}</h1>
      {notices}
      {joinPicker}
    </section>
  ) : (
    <section className="screen home">
      <h1 className="visually-hidden">Videos</h1>
      <HomeHeader
        name={session?.name ?? ''}
        sync={session ? (syncState.kind === 'waiting' ? 'Not synced' : syncState.kind === 'syncing' ? 'Syncing' : 'Shared') : 'Not shared'}
        warn={!session || syncState.kind === 'waiting'}
        onSync={() => setTab('settings')}
      />

      {notices}

      {posting ? <FormatAlarmLine alarms={insights.formatAlarms ?? []} onOpen={() => setTab('analytics')} /> : null}
      {posting && campaigns ? (
        <StillPosting
          campaigns={campaigns}
          dates={insights.campaignDates ?? {}}
          posts={(id) => placeFor(posting.profile, id).accounts.length > 0}
          onOpen={(id) => {
            setOpenCampaignId(id)
            setTab('campaigns')
          }}
        />
      ) : null}
      {posting && mode === 'day' ? <TodayCard toApprove={toApprove} onPosts={() => setTab('posts')} /> : null}

      {/* Posts has its own tab, with how many wait to be approved on it: here
          only what is still going up, or can't. */}
      {posting && (unsent.length > 0 || outgoing.some((o) => o.entry.state === 'sending')) ? (
        <button type="button" className="callout posts-link" onClick={() => setShowPosts(true)}>
          <span>
            <span className="label">Posts</span>
            <span className={`hint${unsent.length > 0 ? ' warn-text' : toApprove > 0 ? ' now-text' : ''}`} style={{ display: 'block' }}>
              {postsLine(toApprove, outgoing.filter((o) => o.entry.state === 'sending').length, unsent.length)}
            </span>
          </span>
          <ChevronRight />
        </button>
      ) : null}

      {ownCampaigns.length === 0 ? (
        <div className="callout">
          <div>
            <div className="label">Set up your first campaign</div>
            <div className="hint tip">Until then, videos go to General.</div>
          </div>
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              setTab('campaigns')
              startNewCampaign()
            }}
          >
            Set up
          </button>
        </div>
      ) : null}

      {picking ? (
        joinPicker
      ) : mode === 'clips' && campaign && angle ? (
        <ClipsMaker
          campaigns={campaigns ?? []}
          campaign={campaign}
          angle={angle}
          headline={headlineText}
          onSelect={select}
          onHeadline={setHeadlineText}
          onMake={addMontage}
          onBack={() => setMode('day')}
          onNotice={setNotice}
        />
      ) : mode === 'day' || !campaign || !angle || (mode === 'one' && !isReaction(campaign)) ? (
        <>
          {voiceAsk ? (
            <div className="callout voice-ask">
              <span>
                {voiceAsk === 'none'
                  ? 'Set up your voice - 45 seconds, once, so cuts never touch your words.'
                  : 'Your last videos sound like none of your voices - another mic? Add it as a voice (45 s), or pin one in Settings.'}
              </span>
              <button type="button" className="btn small primary" onClick={() => setVoiceOpen(true)}>
                {voiceAsk === 'none' ? 'Set up' : 'Add a voice'}
              </button>
            </div>
          ) : null}
          {dragging ? (
            dropZone("Add today's videos", "Each is sorted into its campaign - you approve before anything's made")
          ) : (
            <ActionTiles
              onRecord={() => setRecordingOpen(true)}
              add={
                <VideoPicker className="action-tile add" label="Add today's videos" tip onFiles={onPicked}>
                  <span className="tile-icon" aria-hidden>
                    <UploadIcon />
                  </span>
                  <span className="tile-title">Add videos</span>
                  <span className="tile-sub">Sorted into campaigns</span>
                </VideoPicker>
              }
            />
          )}
          {/* Which campaigns posted, which are covered, where to make videos. */}
          {posting ? <WeekTracker campaigns={campaigns ?? []} refresh={toApprove} /> : null}
          <CampaignRow campaigns={ownCampaigns} onOpen={() => setTab('campaigns')} onAll={() => setTab('campaigns')} />
          {campaign && angle ? (
            <div className="under-drop-links">
              <span className="under-drop-title">More ways to make one</span>
              <button type="button" className="btn small" onClick={() => setMode('together')}>
                Join clips
              </button>
              <button type="button" className="btn small" onClick={() => setMode('join')}>
                Timeline editor
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="chooser">
          <div className="chooser-head">
            <span className="label">Reaction video for</span>
            <button type="button" className="linkbtn" onClick={() => setMode('day')}>
              Back
            </button>
          </div>
          <select aria-label="Campaign" value={campaign.id} onChange={(e) => select(campaigns?.find((c) => c.id === e.target.value) ?? null)}>
            {reactionCampaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {campaign.angles.length > 1 ? (
            <div className="seg chips" role="radiogroup" aria-label="Angle">
              {campaign.angles.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={a.id === angle.id}
                  className={a.id === angle.id ? 'active' : ''}
                  onClick={() => select(campaign, a)}
                >
                  {a.name}
                </button>
              ))}
            </div>
          ) : null}
          {angle.headline.fromFirstLine && !isReaction(campaign) ? null : (
            <LinesInput
              aria-label="Headline for these videos"
              value={headlineText}
              maxLength={LIMITS.headlineChars}
              placeholder={isReaction(campaign) ? 'Headline on the reaction, if any' : 'Headline for these videos, if any'}
              onChange={setHeadlineText}
            />
          )}
          {isReaction(campaign) && headlineText.trim() ? (
            <HeadlineLook value={reactionLooks[campaign.id] ?? angle.headline.style ?? 'box'} onPick={(style) => pickReactionLook(campaign.id, style)} />
          ) : null}
          {isReaction(campaign) ? (
            <>
              <div className="product-row">
                <span className="product-text">
                  <span className="label">Product clip</span>
                  <span className="hint">{product ? product.file.name : 'Shown after each reaction'}</span>
                </span>
                <VideoPicker className={product ? 'btn small' : 'btn small primary'} label="Choose the product clip" onFiles={onProductPicked}>
                  {product ? 'Change' : 'Choose'}
                </VideoPicker>
              </div>
              {product ? (
                dropZone(`Add reaction clips for ${labelOf(campaign, angle)}`, 'Each one becomes a video: your reaction, then the product clip', onReactionsPicked)
              ) : (
                <p className="hint">Choose the product clip first, then add your reaction clips.</p>
              )}
            </>
          ) : (
            dropZone(
              `Add videos for ${labelOf(campaign, angle)}`,
              captionsOn ? 'Listened to first, so you can check the captions' : 'Made straight away, one at a time',
            )
          )}
        </div>
      )}

      {listed.length > 0 ? (
        <>
          <div className="summary">
            <span className="hint">{summary}</span>
            <div className="summary-actions">
              {sorted.length > 1 ? (
                <>
                  <button type="button" className="btn small" onClick={() => checkAll()}>
                    Edit {sorted.length}
                  </button>
                  <button
                    type="button"
                    className="btn small primary"
                    onClick={() => {
                      if (window.confirm(`Are you sure you want to approve these ${sorted.length} videos without editing them?`)) approve(sorted.map((j) => j.id))
                    }}
                  >
                    Auto approve {sorted.length}
                  </button>
                </>
              ) : null}
              {canShareAll && !shareAllFailed ? (
                <button
                  type="button"
                  className="btn small primary"
                  onClick={() => void share(shareAll).then((ok) => !ok && setShareAllFailed(true))}
                >
                  Share all {shareAll.length}
                </button>
              ) : null}
            </div>
          </div>
          <ul className="vlist">
            {shownJobs.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                label={job.label || labelFor(campaigns ?? [], job)}
                campaigns={campaigns ?? []}
                onApprove={() => approve([job.id])}
                behind={job.status === 'queued' ? behindLine : null}
                onCheck={
                  captionsOn || !talkingIn(job)
                    ? () => {
                        if (!(setUp.has(job.id) && job.day?.plan)) return startCheck([job.id])
                        // Set up in its row: no questions - its Back is the list.
                        setFromQuestions(false)
                        setReviewing([job.id])
                      }
                    : undefined
                }
                onCuts={talkingIn(job) && !captionsOn ? () => setCutting({ id: job.id }) : undefined}
                onMusic={(choice) => {
                  markSetUp(job.id)
                  setMusic(job.id, choice)
                }}
                onHeadlineStyle={(style) => {
                  markSetUp(job.id)
                  setHeadlineStyle(job.id, style)
                }}
                pictures={picturesFor(job)}
                onSkipPicture={(pictureId, skip) => {
                  markSetUp(job.id)
                  setSkipPicture(job.id, pictureId, skip)
                }}
                suggestJoin={
                  joinPairs.has(job.id)
                    ? {
                        name: jobs.find((j) => j.id === joinPairs.get(job.id))?.name ?? '',
                        onJoin: () => joinVideos(job.id, joinPairs.get(job.id)!),
                        onDismiss: () => setDismissedJoins((d) => new Set(d).add(`${job.id}|${joinPairs.get(job.id)}`)),
                      }
                    : undefined
                }
                parts={
                  job.day?.parts && job.status === 'sorted'
                    ? { names: job.day.parts.map((id) => jobs.find((j) => j.id === id)?.name ?? ''), onSplit: () => splitVideo(job.id) }
                    : undefined
                }
                onChoose={(campaignId, angleId) => {
                  markSetUp(job.id)
                  chooseFor(job.id, campaignId, angleId)
                }}
                onHeadline={(text) => {
                  markSetUp(job.id)
                  setHeadline(job.id, text)
                }}
                onHeadlineDone={() => saveHeadline(job.id)}
                onRetry={() => startHeld(job.id)}
                onRemove={() => removeJob(job.id)}
                onStop={() => void stopJob(job.id)}
                onReaction={(fields) => setReaction(job.id, fields)}
                onPost={postByHand(job)}
                postingNote={unsent.includes(job) ? 'Not sent to Postiz: no accounts are picked for this campaign.' : undefined}
                onPickAccounts={
                  unsent.includes(job)
                    ? () => {
                        const owner = campaigns?.find((c) => c.id === job.campaignId)
                        if (owner) setEditing({ kind: 'posting', campaign: owner })
                      }
                    : undefined
                }
                onEditAgain={wentNowhere(job) && editable[job.id] ? () => void editMade(job.id) : undefined}
                sendTo={
                  wentNowhere(job) && posting
                    ? {
                        campaigns: (campaigns ?? []).filter((c) => placeFor(posting.profile, c.id).accounts.length > 0).map((c) => ({ id: c.id, name: c.name })),
                        onSend: (campaignId) => sendAsIs(job, campaignId),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
          {background.length > 0 ? (
            <button type="button" className="vlist-rest" aria-expanded={seeAll} onClick={() => setSeeAll((v) => !v)}>
              {background.some((j) => j.status !== 'done') ? <span className="spin-dot" aria-hidden /> : null}
              <span className="grow">{seeAll ? backgroundLine : `${backgroundLine} in the background`}</span>
              <span className="see">{seeAll ? 'Hide ‹' : 'See ›'}</span>
            </button>
          ) : null}
          {listed.some((j) => j.status === 'done' || j.status === 'failed') ? (
            <button type="button" className="linkbtn" onClick={clearFinished}>
              Clear finished
            </button>
          ) : null}
        </>
      ) : (
        <p className="empty">Nothing yet. The day's videos show up here.</p>
      )}
      {notMadeSent.filter((m) => !jobs.some((j) => j.id === m.id)).length > 0 ? (
        <div className="group made-not-sent">
          <div className="group-title">Made, not sent</div>
          <p className="hint">No campaign posts these. Edit again to pick one - it's made again with that campaign's look and sent.</p>
          <ul className="bank-list">
            {notMadeSent
              .filter((m) => !jobs.some((j) => j.id === m.id))
              .map((m) => {
                const owner = campaigns?.find((c) => c.id === m.campaignId)
                const until = new Date((m.madeAt ?? Date.now()) + UNSENT_KEEP_MS).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
                return (
                  <li key={m.id} className="bank-item">
                    <span className="bank-name">{m.fileName}</span>
                    <span className="hint">
                      {owner?.name ?? 'No campaign'} · kept until {until}
                    </span>
                    <button type="button" className="btn small" onClick={() => void editMade(m.id)}>
                      Edit again
                    </button>
                    <button
                      type="button"
                      className="linkbtn"
                      onClick={() => {
                        if (!window.confirm(`Remove ${m.fileName}? Its recording goes from this phone.`)) return
                        void forgetJob(m.id).then(() => setNotMadeSent((list) => list.filter((j) => j.id !== m.id)))
                      }}
                    >
                      Remove
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>
      ) : null}
    </section>
  )

  const reviewJob = reviewing ? jobs.find((j) => j.id === reviewing[0] && j.day?.plan) : undefined
  const cutsJob = cutting ? jobs.find((j) => j.id === cutting.id && j.day?.plan) : undefined
  // The words along the cuts timeline, worked out once per video opened -
  // not again on every render while listening carries on behind the editor.
  const cutsWords = useMemo(
    () =>
      cutsJob
        ? captionWords(allHeard(cutsJob.day!.plan!), [{ start: 0, end: cutsJob.day!.plan!.duration }])
        : [],
    [cutsJob?.id], // eslint-disable-line react-hooks/exhaustive-deps
  )
  // The recording on screen - for checking captions or fixing cuts - read
  // from storage once per video opened.
  const openJob = cutsJob ?? reviewJob
  const [reviewFile, setReviewFile] = useState<{ id: string; file: Blob | null; missing: boolean } | null>(null)
  useEffect(() => {
    if (!openJob) return
    if (openJob.file && !openJob.reaction) {
      setReviewFile({ id: openJob.id, file: openJob.file, missing: false })
      return
    }
    let cancelled = false
    // A reaction's words and cuts are the product clip's.
    void (openJob.reaction ? productOf(openJob) : loadJobFile(openJob.id))
      .catch(() => null)
      .then((file) => !cancelled && setReviewFile({ id: openJob.id, file, missing: !file }))
    return () => {
      cancelled = true
    }
    // The file is read once per video opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openJob?.id])

  /** The track picked for one video, or its angle's again for "". */
  const setHeadlineStyle = (id: string, style: HeadlineStyle) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, headlineStyle: style }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** Where he moved this video's headline (null: back to its angle's spot) -
   *  and where the next videos of its angle start. */
  const setHeadlinePlace = (id: string, place: HeadlinePlace | null) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    rememberPlace(job.angleId, place)
    const day = { ...job.day, headlinePlace: place }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** How long this video's headline stays up, dragged on its timeline (his
   *  ask, 2026-11-16). */
  const setHeadlineSeconds = (id: string, seconds: number) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, headlineSeconds: seconds }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  const setMusic = (id: string, choice: string) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, music: choice || undefined }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** Where a picture he puts on starts: the angle's picture-bank spot. */
  function angleBankDefaults(job: Job) {
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    return angle ? { position: angle.bank.position, widthPct: angle.bank.widthPct, seconds: angle.bank.seconds } : undefined
  }

  /** The pictures he put on this video by hand, with their images: a bank
   *  picture from the bank, one from his phone from storage. A picture whose
   *  image is gone is left off - and he is told, not left wondering. */
  async function manualPicturesFor(job: Job): Promise<{ picture: ManualPicture; image: Blob }[]> {
    const found: { picture: ManualPicture; image: Blob }[] = []
    let lost = 0
    for (const picture of (job.day?.overlays ?? []).filter(isPicture)) {
      let image: Blob | null | undefined = null
      if (picture.source.kind === 'bank') {
        const id = picture.source.pictureId
        image = bankRef.current.find((b) => b.id === id)?.image ?? (await ownOverlay(job.id, picture))
      } else if (picture.source.kind === 'phone') image = await loadOverlayFile(job.id, picture.id, picture.source.type).catch(() => null)
      if (image) found.push({ picture, image })
      else lost++
    }
    if (lost > 0) setNotice(`${lost} picture${lost === 1 ? '' : 's'} you put on this video could not be found, so ${lost === 1 ? 'it was' : 'they were'} left off.`)
    return found
  }

  /** The file of a sound he put on: from the music bank, or kept with the
   *  video; null for one of the Cutter's own effects, or one that is gone. */
  async function soundFileOf(jobId: string, picture: ManualPicture): Promise<Blob | null> {
    const source = picture.source
    if (source.kind !== 'sound') return null
    if (source.from === 'bank') {
      const song = await findSong(source.ref).catch(() => null)
      return song ? await songFile(song).catch(() => null) : null
    }
    if (source.from === 'phone') return loadOverlayFile(jobId, picture.id, source.type ?? 'audio/mp4').catch(() => null)
    return null
  }

  /** The words and videos he put on this video by hand in the edit screen,
   *  each video with its file: one from the video bank from the bank, one
   *  from his phone from storage. A video that is gone is left off - and he
   *  is told. */
  async function byHandFor(job: Job): Promise<{ texts: ManualPicture[]; videos: { picture: ManualPicture; file: Blob }[]; sounds: { picture: ManualPicture; file: Blob | null }[] }> {
    const overlays = job.day?.overlays ?? []
    const videos: { picture: ManualPicture; file: Blob }[] = []
    let lost = 0
    for (const picture of overlays.filter(isVideo)) {
      const source = picture.source
      const file =
        source.kind === 'video'
          ? ((await bankVideoFile(source.videoId)) ?? (await ownOverlay(job.id, picture)))
          : source.kind === 'phone'
            ? await ownOverlay(job.id, picture)
            : null
      if (file) videos.push({ picture, file })
      else lost++
    }
    if (lost > 0) setNotice(`${lost} video${lost === 1 ? '' : 's'} you put on this video could not be found, so ${lost === 1 ? 'it was' : 'they were'} left off.`)
    // His sounds: a song or effect from the music bank (fetched if this phone
    // hasn't it yet), a file of his, or one of the Cutter's own effects.
    const sounds: { picture: ManualPicture; file: Blob | null }[] = []
    let silent = 0
    for (const picture of overlays.filter(isSound)) {
      const file = await soundFileOf(job.id, picture)
      if (file || picture.source.kind === 'sound' && picture.source.from === 'effect') sounds.push({ picture, file })
      else silent++
    }
    if (silent > 0) setNotice(`${silent} sound${silent === 1 ? '' : 's'} you put on this video could not be found, so ${silent === 1 ? 'it was' : 'they were'} left off.`)
    return { texts: [...overlays.filter(isText), ...reactionTexts(job)], videos, sounds }
  }

  /** A talking video's headline on the edit screen: as it will be made, at
   *  its place, to drag - and its words typed right on the video (his ask,
   *  2026-12-15: "Tap the headline on the preview -> Edit -> type it right
   *  there"). Still given while he has emptied it as he types (nothing is
   *  drawn then), so the box he types in stays. None for a reaction - its
   *  headline is on the reaction, not the clip being edited. */
  function headlineEditFor(job: Job) {
    const angle = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
    if (job.reaction || !angle) return undefined
    const look = withHeadlineStyle(angle, job.day?.headlineStyle).headline
    return {
      look: { text: job.headlineText, position: look.position, style: look.style, size: look.size, outlineColor: look.outlineColor, outlineWidth: look.outlineWidth },
      seconds: job.day?.headlineSeconds ?? look.seconds,
      place: headlinePlaceOf(job.day, job.angleId),
      onPlace: (place: HeadlinePlace | null) => setHeadlinePlace(job.id, place),
      onSeconds: (seconds: number) => setHeadlineSeconds(job.id, seconds),
      onText: (text: string) => setHeadline(job.id, text),
      onTextDone: () => saveHeadline(job.id),
    }
  }

  /** A video from the video bank, read off the phone; null when it is gone. */
  async function bankVideoFile(id: string): Promise<Blob | null> {
    const video = videoBankRef.current.find((v) => v.id === id)
    return video ? videoFile(video).catch(() => null) : null
  }

  /** The names this video's campaign uses - brand words, the words that bring
   *  up its logo and pictures - for spotting and fixing a name heard wrong. */
  /** What a video is for, for Claude's check of its captions. */
  function recheckContextFor(job: Job): RecheckContext {
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    return {
      campaign: campaign?.name ?? '',
      brand: campaign?.brandWords ?? [],
      about: campaign?.posting?.rules ?? '',
      angle: angle && !angle.general ? angle.name : '',
      headline: job.headlineText ?? '',
    }
  }

  function vocabularyFor(job: Job): string[] {
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    if (!campaign || !angle) return []
    return [...new Set([...campaign.brandWords, ...wordsToHear(videoLook(campaign, angle, bankRef.current, null, [], videosFor(videoBankRef.current, campaign.id).map(popCue)))])]
  }

  /** The bank videos this take says, for sizing and placing them on the
   *  caption check - undefined when it says none (or its angle doesn't use
   *  the bank). */
  /** The pictures and logo a video will show, for the caption check to
   *  draw them as they will be (CaptionReview.paintPictures). */
  function pictureReviewFor(job: Job): PictureReview | undefined {
    const plan = job.day?.plan
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    if (!plan || !campaign || !angle) return undefined
    // Only the logo: the pictures that come up by themselves are on the
    // edit screen's timeline as his own (editorOverlays).
    const look = videoLook(campaign, angle, bankRef.current, effectDefaults(job), allPictureIds(angle))
    const at = wordMoments(plan, look)
    const items: PictureReview['items'] = [
      ...look.pictures.map((picture, i) => ({ key: `p:${picture.id}`, image: picture.image, at: at.pictures[i] ?? [], seconds: picture.seconds, place: picture })),
      ...at.bank.map((cue, i) => ({ key: `b:${i}`, image: cue.image, at: cue.moments, seconds: look.bankPlacement.seconds, place: cue.position ? { ...look.bankPlacement, position: cue.position } : look.bankPlacement, bank: true })),
      ...(look.logo.image ? [{ key: 'logo', image: look.logo.image, at: at.logo, seconds: look.logo.seconds, place: look.logo }] : []),
    ].filter((item) => item.at.length > 0)
    return items.length > 0 ? { items, pop: look.effects.logoPop } : undefined
  }



  /** Every picture that could come up by itself on a video of this angle:
   *  the angle's own and the whole bank's - left out together. */
  function allPictureIds(angle: Angle): string[] {
    return [...angle.pictures.map((p) => p.id), ...bankRef.current.map((b) => b.id)]
  }

  /** The pictures left out of a video: all that would come up by themselves
   *  once they were put on its timeline as his own, else those he took off. */
  function skipOf(job: Job): string[] {
    if (job.day?.picturesByHand) {
      const angle = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
      return angle ? allPictureIds(angle) : [...bankRef.current.map((b) => b.id)]
    }
    return job.day?.skipPictures ?? []
  }

  /** The files of automatic pictures put on a timeline (the angle's own
   *  pictures, kept with the video once he keeps the edit), by video and id. */
  const autoFiles = useRef(new Map<string, Blob>())

  /** What comes up by itself on a video - the angle's pictures on their
   *  words, the picture bank's, the bank videos it says - as pictures of his
   *  own on the edit screen's timeline, where they will be: each to move,
   *  change or take off, and the video then showing exactly the timeline
   *  (his report, 2026-11-16: "pictures that I've never put in myself ...
   *  The preview from the timeline editor is not real"). */
  function autoOverlaysFor(job: Job): ManualPicture[] {
    const plan = job.day?.plan
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    if (!plan || !campaign || !angle || job.day?.picturesByHand) return []
    const look = videoLook(campaign, angle, bankRef.current, null, job.day?.skipPictures ?? [], popsFor(job).videos)
    const at = wordMoments(plan, look)
    const out: ManualPicture[] = []
    look.pictures.forEach((picture, i) => {
      for (const [k, moment] of (at.pictures[i] ?? []).entries()) {
        const id = `auto-p-${picture.id}-${k}`
        autoFiles.current.set(`${job.id}:${id}`, picture.image)
        out.push({
          id,
          source: { kind: 'phone', name: picture.words[0] ?? 'Picture', type: picture.image.type || 'image/png' },
          at: Math.max(0, moment),
          seconds: picture.seconds,
          position: picture.position,
          widthPct: picture.widthPct,
          ...(picture.center ? { center: picture.center } : {}),
        })
      }
    })
    for (const cue of at.bank) {
      for (const [k, moment] of cue.moments.entries()) {
        out.push({
          id: `auto-b-${cue.id}-${k}`,
          source: { kind: 'bank', pictureId: cue.id },
          at: Math.max(0, moment),
          seconds: look.bankPlacement.seconds,
          position: cue.position ?? look.bankPlacement.position,
          widthPct: look.bankPlacement.widthPct,
        })
      }
    }
    const pops = popsFor(job)
    const popY = { top: 0.3, middle: 0.45, bottom: 0.62 }[pops.position] ?? 0.45
    for (const cue of at.videos) {
      for (const [k, moment] of cue.moments.entries()) {
        out.push({
          id: `auto-v-${cue.id}-${k}`,
          source: { kind: 'video', videoId: cue.id },
          at: Math.max(0, moment),
          seconds: Math.min(cue.seconds, VIDEO_SECONDS_MAX),
          length: cue.seconds,
          position: 'middle',
          widthPct: pops.sizePct,
          center: { x: 0.5, y: popY },
        })
      }
    }
    return out.sort((a, b) => a.at - b.at)
  }

  /** What the edit screen's timeline starts with: his own, and - until he
   *  has kept an edit of it - what would come up by itself. */
  function editorOverlays(job: Job): ManualPicture[] {
    return [...(job.day?.overlays ?? []), ...autoOverlaysFor(job)]
  }

  /** An automatic picture's file, while it is only on the timeline. */
  /** A picture, video or sound of his kept with a video - or, a video from
   *  his phone whose copy is gone, the same one kept in the campaign's video
   *  bank (his report, 2026-12-06: on Edit again it was on the timeline but
   *  not on the video). */
  const ownOverlay = async (jobId: string, m: ManualPicture): Promise<Blob | null> => {
    // A bank picture or video deleted from its bank since: the copy this
    // video kept of it then (store.keepCopiesFor).
    if (m.source.kind === 'bank') return loadOverlayFile(jobId, m.id, 'image/png').catch(() => null)
    if (m.source.kind === 'video') return loadOverlayFile(jobId, m.id, 'video/mp4').catch(() => null)
    const type = ownFile(m)
    if (!type) return null
    const kept = await loadOverlayFile(jobId, m.id, type).catch(() => null)
    if (kept || m.source.kind !== 'phone' || !isVideo(m)) return kept
    const name = songName(m.source.name)
    const same = videoBankRef.current.find((v) => v.name === name && (!m.length || Math.abs(v.seconds - m.length) < 0.5))
    return same ? videoFile(same).catch(() => null) : null
  }
  const autoImage = (job: Job, m: ManualPicture): Promise<Blob | null> | null => {
    const file = autoFiles.current.get(`${job.id}:${m.id}`)
    return file ? Promise.resolve(file) : null
  }

  /** The pictures a sorted video will show, for leaving any of them out. */
  function picturesFor(job: Job): PictureChoice[] {
    if (job.day?.picturesByHand) return []
    const plan = job.day?.plan
    const campaign = campaignsRef.current.find((c) => c.id === job.campaignId)
    const angle = campaign?.angles.find((a) => a.id === job.angleId)
    return plan && angle ? picturesHeard(angle, bankRef.current, plan, job.campaignId, popsFor(job).videos) : []
  }

  /** The pictures the questions page lists: those that come up by
   *  themselves - on a video whose edit was kept (Back from the edit screen),
   *  as they are on its timeline, where they are now (editRoundTrip). It said
   *  "No pictures come up" there. */
  function questionPictures(job: Job): PictureChoice[] {
    if (!job.day?.picturesByHand) return picturesFor(job)
    const said = picturesFor({ ...job, day: { ...job.day, picturesByHand: undefined } })
    const angle = campaignsRef.current.find((c) => c.id === job.campaignId)?.angles.find((a) => a.id === job.angleId)
    const more = [...picturesOn(job.day.overlays)]
      .filter((pictureId) => !said.some((p) => p.id === pictureId))
      .flatMap((pictureId) => {
        const picture = angle?.pictures.find((p) => p.id === pictureId) ?? bankRef.current.find((p) => p.id === pictureId)
        return picture ? [{ id: picture.id, words: picture.words.join(', '), image: picture.image }] : []
      })
    return [...said, ...more]
  }

  /** The pictures left out, as the questions page ticks them: on a kept
   *  edit, those not on its timeline. */
  function questionSkipped(job: Job): string[] | undefined {
    if (!job.day?.picturesByHand) return job.day?.skipPictures
    const on = picturesOn(job.day.overlays)
    return questionPictures(job)
      .filter((p) => !on.has(p.id))
      .map((p) => p.id)
  }

  const setSkipPicture = (id: string, pictureId: string, skip: boolean) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    if (job.day.picturesByHand) {
      // Its edit kept: the picture comes off its timeline, or goes back on
      // where it comes up by itself (the questions page after Back).
      const items = job.day.overlays ?? []
      const gone = items.filter((o) => autoPictureOf(o) === pictureId)
      for (const old of skip ? gone : []) if (ownFile(old)) void deleteOverlayFile(id, old.id).catch(() => {})
      const back = skip ? [] : autoOverlaysFor({ ...job, day: { ...job.day, picturesByHand: undefined, skipPictures: undefined } }).filter((o) => autoPictureOf(o) === pictureId)
      for (const [overlayId, blob] of withAutoFiles(id, back, new Map())) void saveOverlayFile(id, overlayId, blob).catch(() => {})
      const overlays = [...items.filter((o) => autoPictureOf(o) !== pictureId), ...back]
      const day = { ...job.day, overlays: overlays.length > 0 ? overlays : undefined }
      setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
      void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
      return
    }
    const now = job.day.skipPictures ?? []
    const next = skip ? [...new Set([...now, pictureId])] : now.filter((p) => p !== pictureId)
    const day = { ...job.day, skipPictures: next.length > 0 ? next : undefined }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** One word at a time or Highlight, for this video - and the next ones:
   *  the style he picks last is where new videos start. */
  const setCaptionStyle = (id: string, captionStyle: CaptionStyle) => {
    setDefaultCaptionStyle(captionStyle)
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, captionStyle }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** Makes this video's captions bigger or smaller - and the next ones
   *  start that size, like the style. */
  const setCaptionSize = (id: string, captionSize: CaptionSize) => {
    setDefaultCaptionSize(captionSize)
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, captionSize }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** This video's pop-up videos: how big, where, and which are left out. */
  /** A reaction's headline length and words on its clips; the length is
   *  remembered for the next one. */
  const setReaction = (id: string, fields: { headlineWhole?: boolean; clipTexts?: string[] }) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, ...fields }
    if (fields.headlineWhole !== undefined) keepLastHeadlineWhole(fields.headlineWhole)
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }


  /** Moves this video's captions (top, middle, usual, bottom) - and the
   *  next ones start there. */
  const setCaptionPosition = (id: string, captionPosition: CaptionSpot) => {
    setDefaultCaptionPosition(captionPosition)
    const job = jobs.find((j) => j.id === id)
    if (!job?.day) return
    const day = { ...job.day, captionPosition }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** The files to keep with a video: the new ones he picked, and the
   *  automatic pictures' that are still on its timeline. */
  const withAutoFiles = (jobId: string, overlays: readonly ManualPicture[], files: Map<string, Blob>): Map<string, Blob> => {
    const all = new Map(files)
    for (const o of overlays) {
      const file = autoFiles.current.get(`${jobId}:${o.id}`)
      if (file && !all.has(o.id)) all.set(o.id, file)
    }
    return all
  }

  /** The kept parts as he fixed them, or none when they are the plan's own. */
  /** The pictures the edit screen offers for a campaign's video: its own
   *  picture bank first, then the shared one (campaignBank.ts). */
  const editorBank = (campaignId: string) => [...picturesOf(bankRef.current, campaignId), ...sharedPictures(bankRef.current)]

  /** Pictures from his phone put on a campaign's video go into its picture
   *  bank by themselves, once (campaignBank.ts). */
  const bankPhonePictures = (campaignId: string, overlays: ManualPicture[], files: Map<string, Blob>) => {
    // Unnamed, in its campaign's bank (General's: the shared one) - the Bank
    // page asks him to name it (his ask, 2026-11-27).
    const campaign = campaignsRef.current.find((c) => c.id === campaignId)
    const images = overlays.flatMap((o) => (o.source.kind === 'phone' && o.source.type.startsWith('image/') && files.get(o.id) ? [files.get(o.id)!] : []))
    if (images.length === 0) return
    void addToCampaignBank(campaign && !campaign.general ? campaignId : undefined, images, bankRef.current)
      .then((added) => {
        if (added.length > 0) setBank((b) => [...b, ...added])
      })
      .catch(() => {})
  }

  /** A picture from his phone put on in the edit screen: in its campaign's
   *  bank at once (General's: the shared one), to put on again right after. */
  const keepPhonePicture = async (campaignId: string, image: Blob): Promise<BankPicture | null> => {
    const campaign = campaignsRef.current.find((c) => c.id === campaignId)
    const into = campaign && !campaign.general ? campaignId : undefined
    const added = await addToCampaignBank(into, [image], bankRef.current)
    if (added.length > 0) {
      bankRef.current = [...bankRef.current, ...added]
      setBank((b) => [...b, ...added.filter((a) => !b.some((x) => x.id === a.id))])
      return added[0]
    }
    const id = await campaignPictureId(into, image)
    return bankRef.current.find((p) => p.id === id) ?? null
  }
  /** A video from his phone put on in the edit screen: in its campaign's
   *  bank at once (General's: the shared one), like a picture. */
  const keepPhoneVideo = async (campaignId: string, video: File) => {
    const campaign = campaignsRef.current.find((c) => c.id === campaignId)
    return keepCampaignVideo(video, campaign && !campaign.general ? campaignId : undefined)
  }
  const nameVideo = (videoId: string, words: string[]) => void updateVideo(videoId, { words }).catch(() => {})
  /** Its name, given right there: it pops up when he says it. */
  const namePicture = (pictureId: string, words: string[]) => {
    const picture = bankRef.current.find((p) => p.id === pictureId)
    if (!picture) return
    const named = { ...picture, words }
    bankRef.current = bankRef.current.map((p) => (p.id === pictureId ? named : p))
    setBank((b) => b.map((p) => (p.id === pictureId ? named : p)))
    void saveBankPicture(named).catch(() => {})
  }

  const keepCuts = (id: string, fixed: Range[], overlays: ManualPicture[] = [], files: Map<string, Blob> = new Map()) => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day?.plan) return
    bankPhonePictures(job.campaignId, overlays, files)
    // Touching parts (a Split never followed by Delete) are one part again.
    const keep = tidyParts(fixed)
    const same = JSON.stringify(keep) === JSON.stringify(job.day.plan.keep)
    // Pictures picked from the phone are kept under this video; ones he took
    // off are let go.
    const kept = new Set(overlays.map((o) => o.id))
    for (const [pictureId, blob] of withAutoFiles(id, overlays, files)) if (kept.has(pictureId)) void saveOverlayFile(id, pictureId, blob).catch(() => {})
    for (const old of job.day.overlays ?? []) if (ownFile(old) && !kept.has(old.id)) void deleteOverlayFile(id, old.id).catch(() => {})
    // What was on the timeline is the video now: nothing else comes up by itself.
    const day = { ...job.day, keep: same ? undefined : keep, overlays: overlays.length > 0 ? overlays : undefined, picturesByHand: true }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** A first or last word he typed back in: which step lost it. */
  const reportTypedBack = (job: Job, shown: CaptionWord[], approved: CaptionWord[]) => {
    const plan = planFor(job)
    if (!plan) return
    for (const fix of typedBack(shown, approved, plan.words)) {
      report({
        page: 'campaign',
        kind: 'check',
        phase: 'captions',
        message: `${fix.where} word "${fix.word}" typed back · ${fix.heard ? 'heard, left out of the captions' : 'never heard by the speech model'} · ${plan.aligned ? 'aligned' : 'rough times'} · headline ${hookFor(job)} s${job.day?.hookCaptions ? ' (captioned)' : ''}`,
      })
    }
  }

  /** A video's cuts and captions as he left them on the one edit screen,
   *  kept together - and, approved, whether the video gets captions at all. */
  const keepEdit = (id: string, cuts: EditedCuts, words: CaptionWord[], approved: false | 'with' | 'without') => {
    const job = jobs.find((j) => j.id === id)
    if (!job?.day?.plan) return
    const same = JSON.stringify(cuts.keep) === JSON.stringify(job.day.plan.keep)
    const kept = new Set(cuts.overlays.map((o) => o.id))
    for (const [pictureId, blob] of withAutoFiles(id, cuts.overlays, cuts.files)) if (kept.has(pictureId)) void saveOverlayFile(id, pictureId, blob).catch(() => {})
    for (const old of job.day.overlays ?? []) if (ownFile(old) && !kept.has(old.id)) void deleteOverlayFile(id, old.id).catch(() => {})
    const day = {
      ...job.day,
      keep: same ? undefined : cuts.keep,
      overlays: cuts.overlays.length > 0 ? cuts.overlays : undefined,
      // What was on the timeline is the video now: nothing else comes up by itself.
      picturesByHand: true,
      captions: words,
      ...(approved ? { checked: true, approved: true, noCaptions: approved === 'without' } : {}),
      // Approved where its headline is now: a headline moved on a later
      // video of its angle doesn't move this one's.
      ...(approved ? { headlinePlace: headlinePlaceOf(job.day, job.angleId) } : {}),
    }
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, day, ...(approved ? { status: 'approved' as const } : {}) } : j)))
    void recordDay(id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
  }

  /** The cuts changed on the edit screen: the captions follow - his fixes
   *  kept, the words of a part brought back back with it (a retake cut by
   *  itself too: retakes.allHeard). Kept for good when he leaves the screen. */
  const followCuts = (id: string, keep: Range[], before: Range[]) =>
    setJobs((js) =>
      js.map((j) => {
        if (j.id !== id || !j.day?.plan) return j
        const plan = j.day.plan
        const same = JSON.stringify(keep) === JSON.stringify(plan.keep)
        const captions = j.day.captions ? withRestored(j.day.captions, allHeard(plan), before, keep) : undefined
        return { ...j, day: { ...j.day, keep: same ? undefined : keep, ...(captions ? { captions } : {}) } }
      }),
    )

  // Every word of the video is kept, fixed or not; only those captioned -
  // the ones said after the headline has gone, or all of them with captions
  // on the hook - are put in front of him (hookChoice.wordsToCheck). Worked
  // out as the phrases are put there and kept while he fixes them
  // (hookChoice.checkingFor): his fixes never move a word between the two.
  const review = (() => {
    const plan = reviewJob ? planFor(reviewJob) : undefined
    if (!reviewJob || !plan) return null
    const on = Boolean(reviewJob.day?.hookCaptions)
    toCheck.current = checkingFor(toCheck.current, reviewing, reviewJob.id, plan.keep, on, () =>
      wordsToCheck(captionWordsFor(reviewJob, plan), plan.keep, hookFor(reviewJob), on),
    )
    return toCheck.current.words
  })()

  /** Captions on the hook switched on the edit screen (his ask, 2026-12-15),
   *  for the video on screen and - editing several at once - every other one
   *  of its round still to check (his answer that day: "All of them", as the
   *  questions page asks once for all); offered first on the next questions
   *  page. Claude reads the others again as they are now set, a moment after
   *  he stops, as when the hook changes on the questions page; the one on
   *  screen is as it was (its own phrases start again, EditScreen). */
  const setHookCaptions = (id: string, on: boolean) => {
    const ids = hookRound(id, reviewing, (other) => jobsRef.current.some((j) => j.id === other && j.status === 'sorted'))
    const days = new Map<string, NonNullable<Job['day']>>()
    for (const rid of ids) {
      const job = jobsRef.current.find((j) => j.id === rid)
      if (!job?.day) continue
      const day = switchHookCaptions(job.day, on)
      days.set(rid, day)
      void recordDay(rid, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
    }
    setJobs((js) => js.map((j) => (days.has(j.id) ? { ...j, day: days.get(j.id) } : j)))
    recheckRound(
      roundRecheck,
      ids.slice(1),
      (later) => startChecks(later.filter((rid) => rid !== reviewingRef.current?.[0]), (job) => Boolean(job.day?.hookCaptions)),
      START_AGAIN_MS,
    )
  }

  /** A video as Claude's check of its captions is asked about it: where it
   *  goes, and its words with captions on the hook or not. */
  const checkShapeOf = (job: Job, hookOn: boolean): CheckShape => ({ job: job.id, campaign: job.campaignId, angle: job.angleId, shown: shownOf(hookFor(job), hookOn) })

  /** What Claude reads of a video's captions: the phrases the edit screen
   *  will put in front of him, worked out as it does (`review` above), and
   *  what the video is for. None for a video with no talking, or nothing to
   *  caption. */
  const checkInputFor = (job: Job, hookOn: boolean): CheckInput | null => {
    const plan = planFor(job)
    if (!plan || !talkingIn(job)) return null
    const words = wordsToCheck(captionWordsFor(job, plan), plan.keep, hookFor(job), hookOn)
    const phrases = phraseTexts(words.shown.map((i) => words.all[i]))
    if (phrases.length === 0) return null
    return { ...checkShapeOf(job, hookOn), phrases, vocabulary: vocabularyFor(job), context: recheckContextFor(job) }
  }

  /** Claude starts reading these videos' captions, each as it is set now -
   *  unless it already is (captionCheck.start: one check per thing asked). */
  const startChecks = (ids: readonly string[], hookOn: (job: Job) => boolean) => {
    if (!posting) return
    for (const id of ids) {
      const job = jobsRef.current.find((j) => j.id === id && j.status === 'sorted')
      const input = job ? checkInputFor(job, hookOn(job)) : null
      if (input) captionChecks.start(input, wasChecked(input.job))
      // Nothing to read as it is set now: one set another way and still
      // waiting its turn is never sent.
      else captionChecks.drop(id)
    }
  }

  // Claude starts reading the captions the moment the questions page opens
  // (his ask, 2026-12-15) - each video on it with talking - not once the edit
  // screen opens after Next, where he waited for it. What changes what Claude
  // reads (where it goes, the headline emptied or written, the hook) starts
  // it again a moment after he stops; Next starts at once anything still to
  // start (answerQuestions). Only the videos on the page.
  const askedShapes =
    asking && posting
      ? asking
          .flatMap((id) => {
            const job = jobs.find((j) => j.id === id && j.status === 'sorted')
            return job && talkingIn(job) ? [JSON.stringify(checkShapeOf(job, askHook))] : []
          })
          .join('\n')
      : ''
  const checksOpened = useRef(false)
  useEffect(() => {
    if (!asking) checksOpened.current = false
    if (!askedShapes || !asking) return
    const ids = asking
    if (!checksOpened.current) {
      checksOpened.current = true
      startChecks(ids, () => askHook)
      return
    }
    const timer = window.setTimeout(() => startChecks(ids, () => askHook), START_AGAIN_MS)
    return () => window.clearTimeout(timer)
  }, [askedShapes]) // eslint-disable-line react-hooks/exhaustive-deps

  // The video on the edit screen: its check, if still waiting its turn
  // behind the others of an Edit N, goes now.
  useEffect(() => {
    if (reviewJob) captionChecks.hurry(reviewJob.id)
  }, [reviewJob?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Back on the list (the questions page's Back, the round over): the
  // checks of an Edit N still waiting their turn are never sent - they were
  // sent after he had left, for videos on no page.
  useEffect(() => {
    if (!asking && !reviewing) captionChecks.drop()
  }, [asking, reviewing, captionChecks])

  /** Checks these videos' captions - first asking where each goes, its
   *  headline and music, and whether the hook gets captions (CheckQuestions). */
  const startCheck = (ids: string[]) => {
    // The timeline editor, raw: no questions - straight to the timeline.
    const raw = jobs.filter((j) => ids.includes(j.id) && j.raw)
    if (raw.length === ids.length && ids.length > 0) {
      setOpenFull((all) => new Set([...all, ...ids]))
      setFromQuestions(false)
      setReviewing(ids)
      return
    }
    setAskHook(lastHookChoice())
    setAsking(ids)
  }

  /** The summary's Check: every video waiting is put in front of him -
   *  those with talking first, then those heard as having none. Nothing is
   *  approved without him seeing it (his report, 2026-11-16: a video heard
   *  as having no talking was put in a reaction campaign and approved by
   *  this button alone, and made). */
  const checkAll = () => {
    const talking = sorted.filter(talkingIn)
    const quiet = sorted.filter((j) => !talkingIn(j))
    startCheck([...talking, ...quiet].map((j) => j.id))
  }

  /** Keeps the hook answer on each video, when it was asked, then goes on to
   *  check them. */
  const answerQuestions = (ids: string[], hookCaptions?: boolean) => {
    // Claude's check of each, as set here: anything not started yet (Next
    // right after a change) starts now.
    startChecks(ids, (job) => hookCaptions ?? Boolean(job.day?.hookCaptions))
    if (hookCaptions !== undefined) {
      for (const job of jobs) {
        if (!ids.includes(job.id) || !job.day) continue
        const day = { ...job.day, hookCaptions }
        void recordDay(job.id, day, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
      }
      setJobs((js) => js.map((j) => (ids.includes(j.id) && j.day ? { ...j, day: { ...j.day, hookCaptions } } : j)))
    }
    setAsking(null)
    setFromQuestions(true)
    setReviewing(ids)
  }

  // What he recorded, cut and ready: straight into the timeline editor - once
  // nothing else is open, and only on Videos. One that failed is let go.
  useEffect(() => {
    if (!editorWanted) return
    const job = jobs.find((j) => j.name === editorWanted)
    if (!job) return
    if (job.status === 'failed') {
      setEditorWanted(null)
      return
    }
    if (job.status !== 'sorted' || !job.day?.plan || inFlowRef.current || tab !== 'videos') return
    setEditorWanted(null)
    // A reaction (no talking) has no captions to check: its headline and the
    // words on its clips are on its row.
    if (job.day.noSpeech && !job.ownEdit) return
    setOpenFull((all) => new Set(all).add(job.id))
    startCheck([job.id])
  }, [jobs, editorWanted, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  /** On to the next video still waiting to be checked, or back to the list. */
  const nextReview = () =>
    setReviewing((queue) => {
      const rest = (queue ?? []).slice(1).filter((id) => jobs.some((j) => j.id === id && j.status === 'sorted'))
      return rest.length > 0 ? rest : null
    })

  const screen =
    supported === false ? (
      <div className="error">This browser can't make video yet - it needs iOS 26 / Safari 26 or newer, or Chrome.</div>
    ) : askWide ? (
      <WideAsk
        names={askWide.names}
        total={askWide.order.length}
        onCut={() => {
          commitRef.current(askWide.order, true)
          setAskWide(null)
        }}
        onOnly916={() => {
          commitRef.current(askWide.order, false)
          setAskWide(null)
        }}
        onCancel={() => {
          // The wide ones are dropped; any 9:16 ones in the same drop are still added and cut.
          const rest = askWide.order.filter((o) => o.filming.vertical !== false)
          setAskWide(null)
          if (rest.length > 0) commitRef.current(rest, true)
        }}
      />
    ) : batchEditing ? (
      <BatchEdit
        key={batchEditing.id}
        name={batchEditing.name}
        headline={batchEditing.headline}
        music={batchEditing.music}
        options={batchEditing.options}
        posted={batchEditing.posted}
        onMake={(fields) => void makeBatchAgain(batchEditing, fields)}
        onCancel={() => {
          // Back to Posts, where Edit again was tapped.
          setBatchEditing(null)
          setShowPosts(true)
        }}
      />
    ) : editing?.kind === 'campaign' ? (
      <CampaignEditor
        key={editing.campaign.id}
        initial={editing.campaign}
        isNew={editing.isNew}
        onSave={(edited) => saveCampaignEdit(edited, editing.isNew)}
        onCancel={() => setEditing(null)}
        onDelete={() => void removeCampaign(editing.campaign.id)}
      />
    ) : editing?.kind === 'posting' ? (
      <PostingEditor
        key={editing.campaign.id}
        campaign={editing.campaign}
        local={posting}
        onSave={(rules, place, catchUp, redo, seen) => savePosting(editing.campaign, rules, place, catchUp, redo, seen)}
        onCancel={() => setEditing(null)}
        onSetUp={() => {
          setEditing(null)
          setSettingUpPosting(true)
        }}
      />
    ) : settingUpPosting ? (
      <PostingSetup
        again={posting !== null}
        onDone={() => {
          setPosting(postingHere())
          setSettingUpPosting(false)
          setTab('settings')
        }}
        onCancel={() => setSettingUpPosting(false)}
      />
    ) : editing?.kind === 'angle' ? (
      <AngleEditor
        key={editing.angle.id}
        campaign={editing.campaign}
        initial={editing.angle}
        isNew={editing.isNew}
        copiedFrom={editing.copiedFrom}
        clips={angleClips[angleKey(editing.campaign.id, editing.angle.id)]}
        clipList={clipList}
        onAddClip={isReaction(editing.campaign) ? undefined : newClip}
        onSave={(edited, clips) => saveAngleEdit(editing.campaign, edited, isReaction(editing.campaign) ? undefined : clips)}
        onCancel={() => setEditing(null)}
        onDelete={
          !editing.isNew && !editing.angle.general && editing.campaign.angles.length > 1
            ? () => void removeAngle(editing.campaign, editing.angle.id)
            : undefined
        }
      />
    ) : cutsJob && cutting ? (
      <CutsEditor
        key={cutsJob.id}
        name={cutsJob.name}
        file={reviewFile?.id === cutsJob.id ? reviewFile.file : null}
        missing={reviewFile?.id === cutsJob.id && reviewFile.missing}
        duration={cutsJob.day!.plan!.duration}
        initial={planFor(cutsJob)!.keep}
        checks={cutsJob.day!.plan!.checks}
        peaks={cutsJob.day!.plan!.peaks}
        noiseNote={cutsJob.day!.plan!.noiseNote}
        words={cutsWords}
        overlays={editorOverlays(cutsJob)}
        bank={editorBank(cutsJob.campaignId)}
        onPhonePicture={(image) => keepPhonePicture(cutsJob.campaignId, image)}
        onNamePicture={namePicture}
        onPhoneVideo={(video) => keepPhoneVideo(cutsJob.campaignId, video)}
        onNameVideo={nameVideo}
        defaults={angleBankDefaults(cutsJob)}
        loadImage={(m) => autoImage(cutsJob, m) ?? ownOverlay(cutsJob.id, m)}
        loadSound={(m) => soundFileOf(cutsJob.id, m)}
        videoBank={editorVideos(cutsJob.campaignId)}
        loadVideo={bankVideoFile}
        headline={headlineEditFor(cutsJob)}
        onDone={(keep, overlays, files) => {
          keepCuts(cutsJob.id, keep, overlays, files)
          setCutting(null)
        }}
        onCaptions={
          captionsOn
            ? (keep, overlays, files) => {
                keepCuts(cutsJob.id, keep, overlays, files)
                setCutting(null)
                // Opened from its captions: back to them. From the list: on
                // to them the way the list's Check captions goes.
                if (reviewing?.[0] !== cutsJob.id) startCheck([cutsJob.id])
              }
            : undefined
        }
        onCancel={() => setCutting(null)}
      />
    ) : asking ? (
      <CheckQuestions
        videos={asking.flatMap((id) => jobs.filter((j) => j.id === id && j.status === 'sorted'))}
        campaigns={campaigns ?? []}
        hasHook={(job) => hookFor(job) > 0}
        onChoose={chooseFor}
        onHeadline={setHeadline}
        onHeadlineDone={saveHeadline}
        onHeadlineStyle={setHeadlineStyle}
        onMusic={setMusic}
        pictures={questionPictures}
        skipped={questionSkipped}
        onSkipPicture={setSkipPicture}
        clips={(job) => clipsField(job, true)}
        hookOn={askHook}
        onHookOn={setAskHook}
        onNext={(hookCaptions) => answerQuestions(asking, hookCaptions)}
        onCancel={() => {
          setAsking(null)
          setFromQuestions(false)
        }}
      />
    ) : reviewJob && reviewing && review ? (
      <EditScreen
        key={reviewJob.id}
        id={reviewJob.id}
        startFull={openFull.has(reviewJob.id)}
        muteOwn={reviewJob.day?.noSpeech === true}
        name={reviewJob.name}
        file={reviewFile?.id === reviewJob.id ? reviewFile.file : null}
        missing={reviewFile?.id === reviewJob.id && reviewFile.missing}
        cuts={{
          duration: reviewJob.day!.plan!.duration,
          initial: planFor(reviewJob)!.keep,
          checks: reviewJob.day!.plan!.checks,
          peaks: reviewJob.day!.plan!.peaks,
          noiseNote: reviewJob.day!.plan!.noiseNote,
          words: captionWords(allHeard(reviewJob.day!.plan!), [{ start: 0, end: reviewJob.day!.plan!.duration }]),
          overlays: editorOverlays(reviewJob),
          bank: editorBank(reviewJob.campaignId),
          onPhonePicture: (image) => keepPhonePicture(reviewJob.campaignId, image),
          onNamePicture: namePicture,
          onPhoneVideo: (video) => keepPhoneVideo(reviewJob.campaignId, video),
          onNameVideo: nameVideo,
          defaults: angleBankDefaults(reviewJob),
          loadImage: (m) => autoImage(reviewJob, m) ?? ownOverlay(reviewJob.id, m),
          loadSound: (m) => soundFileOf(reviewJob.id, m),
          videoBank: editorVideos(reviewJob.campaignId),
          loadVideo: bankVideoFile,
          headline: headlineEditFor(reviewJob),
          // The video before and after him at the timeline's two ends, the
          // white + to add one from the phone (his ask, 2026-12-15) - the
          // questions page's own clips; a reaction has its own two parts.
          ends:
            reviewJob.reaction || !reviewJob.day
              ? undefined
              : {
                  start: endStateOf(reviewJob.day.clips, (place) => clipMuted(reviewJob.day?.clips?.mute?.[place], reviewJob.campaignId, reviewJob.angleId, place)),
                  angle: angleClips[angleKey(reviewJob.campaignId, reviewJob.angleId)] ?? {},
                  all: clipList,
                  load: clipFile,
                  add: newClip,
                  onChange: (state) => setEndClips(reviewJob.id, state),
                },
          // Pictures popping in, or shown as they are, for this one video.
          pops: {
            on: !reviewJob.day?.noPop,
            onChange: (on) => {
              const day = reviewJob.day ? { ...reviewJob.day, noPop: on ? undefined : true } : undefined
              if (!day) return
              setJobs((js) => js.map((j) => (j.id === reviewJob.id ? { ...j, day } : j)))
              void recordDay(reviewJob.id, day, { campaignId: reviewJob.campaignId, angleId: reviewJob.angleId, headlineText: reviewJob.headlineText })
            },
          },
          // Zooms on or off for this one video; made again with Done.
          zooms: {
            on: !reviewJob.day?.noZooms,
            onChange: (on) => {
              const day = reviewJob.day ? { ...reviewJob.day, noZooms: on ? undefined : true } : undefined
              if (!day) return
              setJobs((js) => js.map((j) => (j.id === reviewJob.id ? { ...j, day } : j)))
              void recordDay(reviewJob.id, day, { campaignId: reviewJob.campaignId, angleId: reviewJob.angleId, headlineText: reviewJob.headlineText })
            },
          },
        }}
        shown={review.shown.map((i) => review.all[i])}
        // Captions on the hook, as on the questions page - when the video
        // has a headline and words said to caption.
        hook={
          hookFor(reviewJob) > 0 && talkingIn(reviewJob) && review.all.length > 0
            ? { on: Boolean(reviewJob.day?.hookCaptions), onChange: (on) => setHookCaptions(reviewJob.id, on) }
            : undefined
        }
        onKeep={(keep, before) => followCuts(reviewJob.id, keep, before)}
        onChange={(words) => {
          const all = review.merge(words)
          // Claude's fixes now in front of him are his: one he takes back
          // stays taken back (captionCheck.seen).
          captionChecks.seen(reviewJob.id, phraseText(words))
          setJobs((js) => js.map((j) => (j.id === reviewJob.id && j.day ? { ...j, day: { ...j.day, captions: all } } : j)))
          // Written to disk a moment later, not only on Done: checking
          // captions with the player up is when the phone is most likely to
          // discard the page, and every fix was lost with it.
          window.clearTimeout(captionSaveTimer.current)
          captionSaveTimer.current = window.setTimeout(() => {
            const job = jobsRef.current.find((j) => j.id === reviewJob.id)
            if (job?.day) void recordDay(job.id, { ...job.day, captions: all }, { campaignId: job.campaignId, angleId: job.angleId, headlineText: job.headlineText })
          }, 1000)
        }}
        onFinish={(how, cuts, words) => {
          // Done writes the whole edit itself: a save still pending from the
          // last change must not land after it with older words.
          window.clearTimeout(captionSaveTimer.current)
          const plan = planFor(reviewJob)!
          let captions = review.merge(words)
          // Cuts changed in the last moment, before the captions followed them.
          if (JSON.stringify(cuts.keep) !== JSON.stringify(plan.keep)) {
            captions = withRestored(captions, allHeard(plan), plan.keep, cuts.keep)
          }
          if (how === 'with') reportTypedBack(reviewJob, review.shown.map((i) => review.all[i]), words)
          keepEdit(reviewJob.id, cuts, captions, how)
          if (how) {
            nextReview()
            return
          }
          // Back: to the questions page it came from - this video and the
          // rest of its round, all he did kept (his ask, 2026-12-15) - or,
          // any other way in, to the list (editRoundTrip.backFromEdit).
          const questions = backFromEdit(reviewing, fromQuestions, (id) => jobs.some((j) => j.id === id && j.status === 'sorted'))
          if (questions) {
            setAskHook(reviewJob.day?.hookCaptions ?? lastHookChoice())
            setAsking(questions)
          }
          setReviewing(null)
        }}
        review={{
          bare: bareCaptions,
          approveLabel: reviewing.length > 1 ? 'Approve & next' : 'Approve',
          // Nothing under the timeline (his ask, 2026-12-15): the video
          // before / after is added with the white + at each end of the
          // timeline (`cuts.ends` above), the headline typed on the video
          // itself (CutsEditor, Edit).
          vocabulary: vocabularyFor(reviewJob),
          riskSpans: (reviewJob.day?.plan?.checks ?? []).filter((c) => c.kind !== 'noise' && c.kind !== 'um').map((c) => ({ start: c.start, end: c.end })),
          // The "um"s cut by their sound, to listen to and put back (umFind.ts).
          ums: (reviewJob.day?.plan?.checks ?? []).filter((c) => c.kind === 'um').map((c) => ({ start: c.start, end: c.end })),
          // Claude's check: the one the questions page started, answered or
          // on its way - asked here only when there is none, or he asks
          // again (captionCheck.ts).
          onRecheck: posting
            ? (phrases) =>
                captionChecks.ask({ ...checkShapeOf(reviewJob, Boolean(reviewJob.day?.hookCaptions)), phrases, vocabulary: vocabularyFor(reviewJob), context: recheckContextFor(reviewJob) })
            : undefined,
          recheckKey: reviewJob.id,
          asked: posting
            ? captionChecks.asked(checkShapeOf(reviewJob, Boolean(reviewJob.day?.hookCaptions)), phraseTexts(review.shown.map((i) => review.all[i])), wasChecked(reviewJob.id))
            : undefined,
          position: reviewJob.day?.captionPosition ?? defaultCaptionPosition(),
          onPosition: (position) => setCaptionPosition(reviewJob.id, position),
          size: reviewJob.day?.captionSize ?? defaultCaptionSize(),
          onSize: (size) => setCaptionSize(reviewJob.id, size),
          captionStyle: reviewJob.day?.captionStyle ?? defaultCaptionStyle(),
          onCaptionStyle: (style) => setCaptionStyle(reviewJob.id, style),
          // On the edit screen's timeline as his own (editorOverlays).
          pops: undefined,
          pictures: pictureReviewFor(reviewJob),
        }}
      />
    ) : voiceOpen ? (
      <VoiceSetup onClose={() => setVoiceOpen(false)} />
    ) : recordingOpen ? (
      <Recorder
        onCancel={() => setRecordingOpen(false)}
        onDone={(files, starts) => {
          setRecordingOpen(false)
          // Where each clip starts (flips and pauses): for a reaction's words per clip.
          if (starts.length > 0) recordedClips.current.set(files.length === 1 ? files[0].name : files.map((f) => f.name).join(' + '), starts)
          // One part is a video, sorted like a picked one; several are joined first.
          setEditorWanted(files.length === 1 ? files[0].name : files.map((f) => f.name).join(' + '))
          if (files.length === 1) addFiles(files, true, true)
          else addJoined(files)
        }}
      />
    ) : showSignIn ? (
      <SignIn
        onSignedIn={(next) => {
          setSession(next)
          setShowSignIn(false)
          runSync()
        }}
        onCancel={() => setShowSignIn(false)}
      />
    ) : campaigns === null ? null : tab === 'posts' ? (
      posting ? (
        <PostsView campaigns={campaigns} editable={editable} onEditAgain={(key) => void editAgain(key)} onFixSync={(key) => void fixSync(key)} syncing={syncing} remaking={remaking} />
      ) : (
        <section className="screen">
          <div className="screen-head">
            <h1>Posts</h1>
          </div>
          <p className="lede">Connect Buffer or Postiz once and every finished video can post to your accounts from here.</p>
          <button type="button" className="btn primary" onClick={() => setSettingUpPosting(true)}>
            Set up posting
          </button>
        </section>
      )
    ) : tab === 'more' ? (
      <MoreView unnamedPictures={bank.filter((p) => p.words.length === 0).length} campaigns={ownCampaigns.length} onOpen={setTab} workToLose={workToLose} trialReels={posting?.profile.trialReels === true} />
    ) : tab === 'motion' ? (
      <MotionView onBack={() => setTab('more')} />
    ) : tab === 'warmups' ? (
      <WarmupView onBack={() => setTab('more')} />
    ) : tab === 'trial' ? (
      <TrialView
        campaigns={campaigns}
        posting={posting}
        jobs={batchJobs}
        onBack={() => setTab('more')}
        onCreate={createTrialCampaign}
        onRun={() => runBatchesRef.current()}
        removeJob={removeJob}
        onRetry={startHeld}
      />
    ) : tab === 'campaigns' ? (
      <CampaignsView
        pictures={{
          of: (campaignId) => picturesOf(bank, campaignId),
          onAdd: async (campaignId, files) => {
            const added = await addToCampaignBank(campaignId, files, bankRef.current)
            setBank((b) => [...b, ...added])
          },
          onRemove: (id) => {
            void deleteBankPicture(id)
            setBank((b) => b.filter((p) => p.id !== id))
          },
          onChange: (id, fields) => setBank((b) => b.map((p) => (p.id === id ? { ...p, ...fields } : p))),
        }}
        onBackToMore={() => setTab('more')}
        campaigns={campaigns}
        openId={openCampaignId}
        onOpen={setOpenCampaignId}
        onNewCampaign={startNewCampaign}
        onEditCampaign={(c) => setEditing({ kind: 'campaign', campaign: c, isNew: false })}
        onEditAngle={(c, a) => setEditing({ kind: 'angle', campaign: c, angle: a, isNew: false })}
        onNewAngle={(c) => newAngle(c, c.angles.find((a) => a.id === angleId) ?? c.angles[0])}
        onDeleteCampaign={(c) => {
          // Deleting it here does not stop what was already sent up, so ask:
          // a finished campaign usually has posts left that should not go out.
          const stop =
            posting !== null &&
            window.confirm(`Also stop every ${c.name} post that hasn't gone out yet? Cancel keeps them scheduled.`)
          void (stop ? stopPosts(c).catch(() => '') : Promise.resolve('')).then(() => removeCampaign(c.id))
          setOpenCampaignId(null)
        }}
        onPosting={(c) => setEditing({ kind: 'posting', campaign: c })}
        onStopPosts={posting ? stopPosts : undefined}
        postingLine={postingLine}
        shared={session !== null}
        ending={
          posting
            ? { profile: posting.profile, names: Object.fromEntries(campaigns.map((c) => [c.id, c.name])), onChanged: postingChanged }
            : undefined
        }
      />
    ) : tab === 'pictures' ? (
      <>
        <BackToMore onBack={() => setTab('more')} />
        <div className="screen-head">
          <h1>Bank</h1>
        </div>
        <BankView bank={bank} onChange={setBank} campaigns={(campaigns ?? []).filter((c) => !c.general && !c.trial)} />
        <VideoBankView />
        <MusicBankView />
      </>
    ) : tab === 'formats' ? (
      <FormatsView
        onBackToMore={() => setTab('more')}
        campaigns={campaigns}
        profile={posting?.profile ?? null}
        jobs={formatJobs}
        heldVersion={heldVersion}
        clipsOf={formatClips}
        onNewFormat={newFormat}
        onEditFormat={(c, a) => setEditing({ kind: 'angle', campaign: c, angle: a, isNew: false })}
        onMake={makeFormat}
        onLetGo={(ids) => void retireBankFiles(ids).then(sweepBank)}
        onSchedule={scheduleFormat}
        onRemove={removeFormatVideo}
        onRetry={startHeld}
      />
    ) : tab === 'analytics' ? (
      <AnalyticsView
        rows={analyticsRows}
        profile={posting?.profile ?? null}
        loading={viewsLoading}
        insights={insights}
        onAnswer={answerRate}
        onTarget={setViewTarget}
        onUseBest={setUseBest}
        onBestHoursOff={setBestHoursOff}
        onIdeas={(campaign, have) => headlineIdeas(campaign.id, campaign.name, have)}
        onAddHeadline={(campaignId, headline) => addHeadline(campaignId, headline).then(() => setBankVersion((v) => v + 1))}
        onDropWorst={(campaignId, drop) => dropWorst(campaignId, drop).then(() => setBankVersion((v) => v + 1))}
        onPauseAccount={(accountId, paused) => pauseAccount(accountId, paused).then(() => setPosting(postingHere()))}
        postingCampaigns={posting?.profile && campaigns ? campaigns.filter((c) => placeFor(posting.profile, c.id).accounts.length > 0) : []}
        onFormatAlarm={(campaignId, on) => setFormatAlarm(campaignId, on).then(() => setPosting(postingHere()))}
        onFormatChanged={(accountIds) => formatChanged(accountIds).then((formatAlarms) => setInsights((i) => ({ ...i, formatAlarms })))}
      />
    ) : tab === 'tribe' && tribe ? (
      <TribeView
        version={heldVersion}
        editing={jobs.filter((j) => j.status !== 'done' && campaigns?.find((c) => c.id === j.campaignId)?.tribe).length}
        onEditAgain={(id) => void editTribe(id)}
        onEditCaptions={(campaignId, combo) => {
          setTwinFix({ campaignId, combo })
          setTab('batch')
        }}
        campaignName={(id) => {
          const c = campaigns?.find((x) => x.id === id)
          return c && !c.tribe ? c.name : ''
        }}
      />
    ) : tab === 'variations' ? (
      <>
        <BackToMore onBack={() => setTab('more')} />
        <BatchView
          campaigns={campaigns}
          posting={posting}
          jobs={variationJobs}
          busyWith={busyWith ? { name: busyWith.name, phase: busyWith.phase } : null}
          onMake={addBatch}
          onRetry={startHeld}
          onRemove={removeJob}
          variations={{
            make: (at) => <VariationsPanel {...at} heldVersion={heldVersion} onMake={(c, a, videos) => addBatch(c, a, videos)} />,
          }}
        />
      </>
    ) : tab === 'batch' ? (
      <BatchView
        campaigns={campaigns}
        posting={posting}
        jobs={batchJobs}
        busyWith={busyWith ? { name: busyWith.name, phase: busyWith.phase } : null}
        onMake={addBatch}
        onRetry={startHeld}
        onRemove={removeJob}
        onRush={(id) => setRush((all) => [...all.filter((r) => r.id !== id), { id, at: Date.now(), seen: false }])}
        onPostingChanged={() => setPosting(postingHere())}
        openCaptions={twinFix}
        onOpenedCaptions={() => setTwinFix(null)}
        openCopy={openCopy}
        onOpenedCopy={() => setOpenCopy(null)}
        onPrompter={(script, side) =>
          void workToLose()
            .catch(() => null)
            .then((warning) => {
              if (!warning || window.confirm(warning)) openPrompter(script, side)
            })
        }
      />
    ) : tab === 'settings' ? (
      <SettingsView
        onOpenCopy={(campaignId, formatId) => {
          setOpenCopy({ campaignId, formatId })
          setTab('batch')
        }}
        tribe={tribe}
        onTribe={(on) => {
          setTribeOn(on)
          setTribe(on)
        }}
        onBackToMore={() => setTab('more')}
        session={session}
        syncState={syncState}
        preset={preset}
        cleanSpeech={cleanSpeech}
        onSignIn={() => setShowSignIn(true)}
        onSignOut={() => {
          if (!window.confirm('Sign out? Your setups stay on this phone; they just stop being shared until you sign in again.')) return
          signOut()
          setSession(null)
          setSyncState({ kind: 'signed-out' })
        }}
        onPreset={setPreset}
        onCleanSpeech={setCleanSpeech}
        captions={captionsOn}
        onCaptions={setCaptionsOn}
        bareCaptions={bareCaptions}
        onBareCaptions={setBareCaptions}
        voice={voiceOn}
        onVoice={setVoiceOn}
        posting={posting}
        push={push}
        onSetUpPosting={() => setSettingUpPosting(true)}
        onSendHere={(on) => {
          setSendHere(on)
          setPosting(postingHere())
        }}
        onPush={() => {
          const key = posting?.profile.vapidPublic
          if (!key) return
          void turnOnPush(key)
            .then(setPush)
            .catch((error: unknown) => setNotice(`Notifications could not be turned on (${error instanceof Error ? error.message : String(error)}).`))
        }}
        onDisconnectPosting={() => {
          // And no more notifications for a profile this phone no longer posts.
          void turnOffPush().then(() => pushState().then(setPush))
          disconnectPosting()
          setPosting(null)
        }}
        onLimitsChanged={() => setPosting(postingHere())}
        campaigns={campaigns ?? []}
        onPlacesChanged={() => setPosting(postingHere())}
      />
    ) : (
      videos
    )
  // Another screen in its place, even for a moment: back, the edit screen
  // starts its phrases again from the video's words as they are then.
  if (!isValidElement(screen) || screen.type !== EditScreen) toCheck.current = null

  const inFlow =
    recordingOpen ||
    editing !== null ||
    batchEditing !== null ||
    showSignIn ||
    settingUpPosting ||
    asking !== null || Boolean(cutsJob && cutting) || Boolean(reviewJob && reviewing)
  inFlowRef.current = inFlow

  // A login for Trial reels and nothing else (People, "Only Trial reels"):
  // Trial reels, the keys it posts with, and signing out - no other screen.
  // The server refuses everything else from it anyway (postiz trialOnly).
  if (session?.only === 'trial' || posting?.profile.trialOnly === true) {
    return (
      <main className="tabbed trial-only">
        <UpdateBanner safeToReload={false} handled />
        {settingUpPosting || !posting ? (
          <PostingSetup
            again={posting !== null}
            trialOnly
            onDone={() => {
              setPosting(postingHere())
              setSettingUpPosting(false)
            }}
            onCancel={() => setSettingUpPosting(false)}
          />
        ) : campaigns === null ? null : (
          <>
            {/* Its own posts too - what is scheduled, to approve, posted (2026-11-08:
                "he can't even approve or see the posts that are being scheduled"). */}
            <div className="seg full trial-only-tabs" role="tablist" aria-label="Trial reels or Posts">
              <button type="button" role="tab" aria-selected={tab !== 'posts'} className={tab !== 'posts' ? 'active' : ''} onClick={() => setTab('trial')}>
                Trial reels
              </button>
              <button type="button" role="tab" aria-selected={tab === 'posts'} className={tab === 'posts' ? 'active' : ''} onClick={() => setTab('posts')}>
                Posts{toApprove > 0 ? ` · ${toApprove} to approve` : ''}
              </button>
            </div>
            {tab === 'posts' ? (
              <PostsView campaigns={campaigns} editable={editable} onEditAgain={(key) => void editAgain(key)} onFixSync={(key) => void fixSync(key)} syncing={syncing} remaking={remaking} newPost={false} />
            ) : (
              <TrialView
                campaigns={campaigns}
                posting={posting}
                jobs={batchJobs}
                onCreate={createTrialCampaign}
                onRun={() => runBatchesRef.current()}
                removeJob={removeJob}
                onRetry={startHeld}
              />
            )}
          </>
        )}
        <p className="footnote">
          {posting && !settingUpPosting ? (
            <button type="button" className="linkbtn" onClick={() => setSettingUpPosting(true)}>
              Posting keys (Buffer or Postiz) and Claude
            </button>
          ) : null}{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => {
              if (!window.confirm('Sign out?')) return
              signOut()
              setSession(null)
              setSyncState({ kind: 'signed-out' })
            }}
          >
            Sign out{session ? ` (${session.name})` : ''}
          </button>
        </p>
      </main>
    )
  }

  return (
    <>
      <main className={inFlow ? 'flow' : 'tabbed'}>
        <UpdateBanner safeToReload={false} handled />
        {updateWaiting ? <p className="notice">Updating the Cutter to its new version{jobs.some((j) => j.status === 'working') ? ' after the video being made' : ''} - your videos carry on where they were.</p> : null}
        {!inFlow && tab !== 'videos' ? notices : null}
        {screen}
      </main>
      {inFlow ? null : (
        <TabBar
          tribe={tribe}
          tab={tab}
          onTab={(next) => {
            setTab(next)
            if (next !== 'posts' && window.location.hash.startsWith('#posts')) history.replaceState(null, '', window.location.pathname)
          }}
          dots={{ analytics: analyticsRows.some((r) => r.suggestion) || (insights.formatAlarms ?? []).length > 0, more: bank.some((p) => p.words.length === 0) }}
          counts={{ posts: posting ? toApprove : 0 }}
        />
      )}
    </>
  )
}
