// A video in the campaign page's list, and the small helpers its rows and
// the page share.

import type { PopPosition } from './popVideo'
import type { Range, SilenceSettings } from '../media/silenceMath'
import type { Angle, Campaign, HeadlinePlace, HeadlineStyle } from './look'
import type { CampaignResult } from './pipeline'
import type { BankFile } from './batch'
import type { CaptionSpot, CaptionSize, CaptionStyle, CaptionWord } from './captions'
import type { CampaignPlan } from './plan'
import type { ManualPicture } from './manualPictures'
import type { Guess } from './sort'
import type { JobBatch, JobClips, JobPhase, MontageParts } from './store'

export type Job = {
  id: string
  name: string
  file: File | null
  campaignId: string
  angleId: string
  /** "Vertus · Sydney Sweeney", for the file name and the list. */
  label: string
  headlineText: string
  /** He typed the headline himself: moving the video to another campaign
   *  keeps it (2026-11-04). */
  headlineMine?: boolean
  /** The headline Claude wrote from this video (postiz/videoHeadline.ts),
   *  kept for when it moves to another campaign whose angle writes its own. */
  videoHeadline?: string
  /** Done on the Cutter server (talkLink.ts): being listened to there,
   *  listened to there (its recording is there), or being made there. */
  onServer?: 'listen' | 'listened' | 'make'
  /** Made on the Cutter server and sent to Postiz from there. */
  madeOnServer?: boolean
  /** Opened in the timeline editor to edit by hand (TimelinePicker): nothing
   *  cut by itself; then posted as usual ('post') or kept to look at ('keep'). */
  ownEdit?: 'post' | 'keep'
  /** Timeline editor, raw: opened as filmed, nothing listened to (rawEdit.ts). */
  raw?: true
  settings: SilenceSettings
  cleanSpeech: boolean
  /** A day's video goes queued → working (listening) → sorted → approved →
   *  working (making) → done. One added for a chosen angle skips sorting. */
  status: 'queued' | 'held' | 'working' | 'sorted' | 'approved' | 'done' | 'failed' | 'joined'
  phase: JobPhase
  progress: number
  result?: CampaignResult
  url?: string
  error?: string
  lastPhase?: JobPhase
  /** Present for a video dropped in with the day, to be sorted. */
  day?: {
    plan?: CampaignPlan
    guess?: Guess
    approved: boolean
    chosen?: boolean
    captions?: CaptionWord[]
    checked?: boolean
    noCaptions?: boolean
    hookCaptions?: boolean
    keep?: Range[]
    /** Where each new clip starts (s): flips and pauses while recording in
     *  the Cutter (Recorder.clipStarts). */
    marks?: number[]
    /** No talking heard: a reaction - kept whole, no captions (noTalk.ts). */
    noSpeech?: boolean
    /** A reaction's headline: the whole video (true) or the first clip only. */
    headlineWhole?: boolean
    /** Words on clips 2, 3 and on, by clip. */
    clipTexts?: string[]
    /** The track under this video: an angle's, as "campaignId:angleId", or
     *  "none". Absent means the video's own angle's. */
    music?: string
    /** No default effects on this video (its angle's own still apply). */
    noEffects?: boolean
    /** No zooms on this video at all - the edit screen's Zooms switch (his ask,
     *  2026-12-04: "sometimes we don't want any zooms"). */
    noZooms?: boolean
    /** Fix sync (lipSync.ts): seconds his picture runs behind his voice in
     *  the recording; made with the picture taken that much later. */
    pictureLag?: number
    /** Pop-in off for this video: pictures shown as they are (edit screen). */
    noPop?: boolean
    /** Picture ids left out of this video alone. */
    skipPictures?: string[]
    /** Its automatic pictures (the campaign's on their words, the picture
     *  bank's, the bank videos) were put on its edit screen's timeline as
     *  pictures of his own, to move or take off there: none come up by
     *  themselves any more - the video shows only what is on the timeline
     *  (his report, 2026-11-16: pictures he never put in showed up). */
    picturesByHand?: boolean
    overlays?: ManualPicture[]
    /** This video's headline look; absent = its angle's. */
    headlineStyle?: HeadlineStyle
    /** Where he moved this video's headline in the edit screen; null = its
     *  angle's spot; absent = where he last moved one of its angle's
     *  (headlinePlace.ts). */
    headlinePlace?: HeadlinePlace | null
    /** How long this video's headline stays up, dragged on its timeline (his
     *  ask, 2026-11-16); absent = its angle's. */
    headlineSeconds?: number
    /** Where this video's captions sit; absent = the Settings default. */
    captionPosition?: CaptionSpot
    /** How big this video's captions are; absent = the Settings default. */
    captionSize?: CaptionSize
    /** One word at a time or Highlight; absent = the last one he picked. */
    captionStyle?: CaptionStyle
    /** How wide its pop-up videos are, % of the width; absent = 65. */
    popSize?: number
    /** Where its pop-up videos sit; absent = middle. */
    popPosition?: PopPosition
    /** Bank video ids left out of this video alone. */
    skipPops?: string[]
    /** The videos joined on before and after it: a clip's id, or "none".
     *  Absent means the angle's own - see clips.ts. */
    clips?: JobClips
    /** Filmed as separate recordings, joined: the recordings' jobs, in
     *  order, kept hidden so it can be split apart. */
    parts?: string[]
  }
  /** A reaction video: this job's own file is the reaction clip; the
   *  product clip is kept once for all the videos that use it. */
  reaction?: { productId: string; productName: string; productType: string; productFile?: File }
  /** A video of clips and music, no talking: this job's own file is the
   *  first clip; the others, and a song picked for it, are kept under it -
   *  and held here too while the page that added them is open. */
  montage?: MontageParts & { files?: File[]; songFile?: File }
  /** Made from the Batch tab, for this day and time. Shown there, not in
   *  the Videos list, and gone from the phone once it is on its way. */
  batch?: JobBatch
  /** A take for a format (the Formats tab): the format's angle id. Shown
   *  there, not in the Videos list; when made it is kept, not sent, until he
   *  schedules it. */
  forFormat?: string
  /** A format video mixed from its script: its takes, line by line, read
   *  from the format's keeping (joined first when there are several). */
  formatMix?: BankFile[]
  /** Recordings he joined before anything else, put together first: this
   *  job's own file is the first until then. */
  prejoin?: { clips: { name: string; type: string }[]; files?: File[] }
  /** Already had its one automatic second go after the phone's video
   *  decoder or encoder gave up. */
  retried?: boolean
  /** How often it went back in line after the page was hidden mid-way. */
  interruptions?: number
  /** Made for the next days: posted from tomorrow, not today. */
  later?: boolean
  /** When it was filmed (from the file) and how long it is. */
  filmedAt?: number
  seconds?: number
  /** A wide clip he asked to only make 9:16: nothing is cut. */
  noCut?: boolean
  /** Made again after an edit: which go this is, and the post it replaces. */
  version?: number
  replaces?: string
  /** Part of a joined video: hidden until that is split apart or made. */
  joinedInto?: string
  /** A joined video's file in the phone's private storage, to delete. */
  joinedAs?: string | null
}

export const PHASE_LABEL: Record<JobPhase, string> = {
  reading: 'reading the audio',
  model: 'getting the speech model',
  listening: 'listening for words',
  syncing: 'lining your lips up with your voice',
  cutting: 'cutting and adding the look',
  joining: 'putting the parts together',
  cutout: 'cutting you out of the background',
  sending: 'sending it to the server',
}

export function formatTime(seconds: number): string {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function outputName(originalName: string, label: string): string {
  const base = originalName.replace(/\.[^./]+$/, '') || 'video'
  const tag = label.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()
  return `${base}_${tag || 'campaign'}.mp4`
}

export function labelOf(campaign: Campaign, angle: Angle): string {
  return campaign.general ? angle.name : `${campaign.name} · ${angle.name}`
}

export function labelFor(campaigns: Campaign[], job: Job): string {
  const campaign = campaigns.find((c) => c.id === job.campaignId)
  const angle = campaign?.angles.find((a) => a.id === job.angleId)
  return campaign && angle ? labelOf(campaign, angle) : ''
}

export function canShareFiles(files: File[]): boolean {
  if (typeof navigator === 'undefined' || !navigator.canShare) return false
  try {
    return navigator.canShare({ files })
  } catch {
    return false
  }
}

/** Opens the share sheet. False when it could not - the caller offers a
 *  plain download instead. */
export async function share(files: File[]): Promise<boolean> {
  try {
    await navigator.share({ files })
    return true
  } catch (err) {
    return err instanceof Error && err.name === 'AbortError'
  }
}
