// This section's own storage: the campaign looks, and its own queue.
//
// A separate database from the plain cutter's queue on purpose - nothing here
// can upgrade, clear or collide with it. The queue works the same way as that
// one, for the same hard-learned reasons (see media/jobStore.ts): the video is
// kept so it survives the tab being killed, it is only read back when its
// turn comes, and every attempt is counted before it starts so a video heavy
// enough to kill the tab cannot do it in a loop.

import type { PopPosition } from './popVideo'
import Dexie, { type EntityTable } from 'dexie'

import type { Range, SilenceSettings } from '../media/silenceMath'
import { orTimeout, within } from '../media/within'
import { NO_EFFECTS } from './effects'
import {
  NO_BANK,
  firstAngleId,
  upgradeV1,
  withClickSounds,
  withGeneralAngle,
  type AngleSound,
  type BankPicture,
  type Campaign,
  type CampaignPosting,
  type CampaignV1,
  type HeadlinePlace,
  type HeadlineStyle,
  type PictureCue,
  type PostKind,
} from './look'
import { filesOf, type BankFile, type BatchBank } from './batch'
import type { SplitLook } from './splitScreen'
import type { CountdownLook } from './countdown'
import { emptyScript, type FormatScript } from './formats'
import type { ManualPicture } from './manualPictures'
import type { MusicLevel } from './music'
import type { TrialLook } from './trialLoop'
import type { CaptionSpot, CaptionSize, CaptionStyle, CaptionWord } from './captions'
import type { CampaignPlan } from './plan'
import type { Guess } from './sort'
import { SERVER_MODE } from './serverFlag'

export type JobPhase = 'reading' | 'model' | 'listening' | 'syncing' | 'cutting' | 'joining' | 'cutout' | 'sending'

export interface StoredJob {
  id: string
  fileName: string
  fileType: string
  campaignId: string
  angleId: string
  headlineText: string
  headlineMine?: boolean
  videoHeadline?: string
  /** Done on the Cutter server (talkLink.ts): being listened to there,
   *  listened to there (its recording is there), or being made there. */
  onServer?: 'listen' | 'listened' | 'make'
  ownEdit?: 'post' | 'keep'
  /** Timeline editor, raw: opened as filmed - not listened to, no cuts,
   *  captions or checks - and kept, not posted (rawEdit.ts). */
  raw?: true
  settings: SilenceSettings
  cleanSpeech: boolean
  attempts: number
  lastPhase?: JobPhase
  addedAt: number
  /** Why it failed, when it did. A failed video is kept - the video too -
   *  so he can try it again, even after the page restarts, instead of
   *  having to find it and add it again. */
  failed?: string
  /** A video from a dropped day, sorted before it is made. Absent for one
   *  added to a campaign and angle he picked himself. */
  day?: {
    /** What was heard, once it has been listened to - kept so approving it
     *  later does not mean listening again. */
    plan?: CampaignPlan
    guess?: Guess
    /** He said yes to the campaign, angle and headline. */
    approved: boolean
    /** Added for a campaign and angle he picked himself: listened to for
     *  its captions, not sorted. */
    chosen?: boolean
    /** The captions as he checked them - the words heard, with any he
     *  corrected. Absent until he opens them. */
    captions?: CaptionWord[]
    /** He went through the captions. */
    checked?: boolean
    /** He found them no good: made without captions. */
    noCaptions?: boolean
    /** Captions start with the first word, hook and all, instead of after
     *  the headline. Asked each time the captions are checked. */
    hookCaptions?: boolean
    /** The kept parts as he fixed them by hand (see cuts.ts), in place of
     *  the plan's. Absent when he left the cut as it was found. */
    keep?: Range[]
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
    /** Pictures he put on this video himself, in the cuts editor. */
    overlays?: ManualPicture[]
    /** This video's headline look - White box, Outline or Snapchat; absent =
     *  its angle's. */
    headlineStyle?: HeadlineStyle
    /** Where he moved this video's headline in the edit screen; null = its
     *  angle's spot; absent = where he last moved one of its angle's
     *  (headlinePlace.ts). */
    headlinePlace?: HeadlinePlace | null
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
    /** The videos joined on before and after this one: a clip's id, or
     *  "none". Absent means the angle's own - see clips.ts. */
    clips?: JobClips
    /** A video filmed as separate recordings, joined: the recordings, in
     *  order. They are kept, hidden, so it can be split apart again. */
    parts?: string[]
  }
  /** A reaction video: this job's own video is the reaction clip, and the
   *  product clip - often the same one for a whole batch - is kept once,
   *  under its own id. */
  reaction?: ReactionParts
  /** A video of clips and music, no talking: this job's own video is the
   *  first clip, the rest are kept under it. */
  montage?: MontageParts
  /** Made from the Batch tab, for this day and time. */
  batch?: JobBatch
  /** Recordings he joined before anything else: this job's own video is the
   *  first until they are put together, the rest are kept under it. */
  prejoin?: { clips: { name: string; type: string }[] }
  /** Made for the next days: posted on its campaign's times from tomorrow,
   *  never squeezed into today. */
  later?: boolean
  /** When it was filmed and how long it is, from the file: two recordings
   *  filmed moments apart are offered to be joined. */
  filmedAt?: number
  seconds?: number
  /** A recording that is now part of a joined video, hidden until that is
   *  split apart or made. */
  joinedInto?: string
  /** Wide clip he asked to only make 9:16, not cut. */
  noCut?: boolean
  /** When it was made. Its recording, listening and edits are kept for
   *  EDIT_WINDOW_MS after, so he can fix a caption, a cut or the music and
   *  make it again - then they go. A made job is never picked up as one
   *  still to make. */
  madeAt?: number
  /** How many times it has been made again. The post's key carries it, so
   *  each go is its own post on the server. */
  version?: number
  /** The post key this go replaces, retired when the new one is sent. */
  replaces?: string
  /** Made, but sent nowhere - no campaign in it (General), or its campaign
   *  posts nowhere yet. Kept UNSENT_KEEP_MS so it can still be given a
   *  campaign and sent. */
  unsent?: boolean
  /** A take for a format (the Formats tab): the format's angle id. It is cut
   *  and captioned with that angle's look and joined with its clips, then
   *  kept on the phone - not sent - until he schedules it. (Not the
   *  campaign's `format`, which says talking or reaction.) */
  forFormat?: string
  /** A format video mixed from its script (formats.mixesOf): the takes, line
   *  by line, read from the format's keeping - this job keeps no copy. Joined
   *  first when there are several (`prejoin`). */
  formatMix?: BankFile[]
  /** A format video made and waiting to be scheduled: what its post needs
   *  (the words heard, for the caption; the headline; how long it is). Its
   *  finished MP4 is kept under heldKey(id) until it is scheduled or he
   *  takes it out - never expired. */
  held?: HeldVideo
  /** A Tribe video (tribe.ts): kept, recording and all, until he marks it
   *  approved; `approvedAt` once he has. `submitted`: the go of it he
   *  sent to Trybe (Submitted, his ask 2026-12-15) - a newer go made
   *  since (Edit again) is to submit again. */
  tribe?: { approvedAt?: number; backedUp?: number; submitted?: number; submittedAt?: number }
}

export interface HeldVideo {
  transcript: string
  headline: string
  duration: number
  size: number
  /** A plain cut, kept because the look failed on it. */
  plain?: boolean
}

/** How long a made video can still be edited and made again. */
export const EDIT_WINDOW_MS = 2 * 60 * 60 * 1000
/** The same for one that was sent nowhere, so it isn't lost before he gets
 *  to give it a campaign. */
export const UNSENT_KEEP_MS = 7 * 24 * 60 * 60 * 1000

/** How long a made job stays editable. On the Cutter server, not at all:
 *  Edit again is the phone's, and its disk is small. */
export function keptFor(row: { unsent?: boolean }): number {
  if (SERVER_MODE) return 0
  return row.unsent ? UNSENT_KEEP_MS : EDIT_WINDOW_MS
}

/** The most a made video is kept for while its post still hasn't gone out
 *  (waiting for approval, approved, scheduled ahead): Edit again stays
 *  until it goes out (his ask, 2026-11-13: "I need to have the option for
 *  that at all times"), but not for ever on a phone's disk. */
export const GOING_OUT_KEEP_MS = 14 * 24 * 60 * 60 * 1000

/** Whether a made job is still kept, to be edited again: inside its window,
 *  or its post (`goingOut`: the jobs whose post hasn't gone out) still to go. */
export function stillKept(row: { id: string; madeAt?: number; unsent?: boolean; tribe?: { approvedAt?: number } }, goingOut: ReadonlySet<string>, window = keptFor(row), now = Date.now()): boolean {
  if (row.madeAt === undefined) return false
  // A Tribe video waiting on Tribe: for as long as it takes (tribe.ts).
  if (row.tribe && !row.tribe.approvedAt) return true
  const age = now - row.madeAt
  return age < window || (!SERVER_MODE && goingOut.has(row.id) && age < GOING_OUT_KEEP_MS)
}

const NONE: ReadonlySet<string> = new Set()

/** The key a job's post goes under: the job's id for the first go,
 *  `id~2`, `id~3` for each go after. */
export function postKeyOf(id: string, version = 1): string {
  return version > 1 ? `${id}~${version}` : id
}

/** The job a post key was made from. */
export function jobOfPostKey(key: string): string {
  return key.split('~')[0]
}

/** A video's own pick of the clips joined on before and after it. */
export interface JobClips {
  before?: string
  after?: string
  /** "none": the angle's videos in the middle are left off this video. */
  cues?: 'none'
  /** The video before or after with its sound off (true) or on (false) for
   *  this video; absent: as last set for the angle (clips.clipMuted). */
  mute?: Partial<Record<'before' | 'after', boolean>>
}

export interface ReactionParts {
  productId: string
  productName: string
  productType: string
}

/** A video from the Batch tab: the making it came from, the day and time
 *  it posts at, and how many that making made. */
export interface JobBatch {
  id: string
  date: string
  time: string
  size: number
  /** How many a day its batch makes on its day: from 10 a day (NO_APPROVAL_FROM
   *  on the server) it goes out without his approval. */
  perDay?: number
  /** The last different videos the bank could make (batchRun.planVideos):
   *  the server's notification tells him to film new clips. */
  last?: true
  /** The hook's look it was made with (batch.BatchLook), so how each hook
   *  does can be counted (batchHooks.ts). Absent on videos from before. */
  look?: 'box' | 'outline' | 'snap' | 'formula'
  /** The song under it, by name without its ending, so how each song does
   *  can be counted (postiz/hookInsights.ts). Absent on videos from before
   *  2026-11-01 and on ones without music. */
  song?: string
  /** A Trial loop's video (trialLoop.ts): an Instagram Trial Reel. It waits
   *  for his yes like any batch video, until he has approved 3 copies of its
   *  viral reel (`source`) - then the rest go by themselves (postiz trustKey). */
  trial?: true
  source?: string
  /** The batch format it was made in (batch.BatchFormat id), for how each
   *  format does. */
  format?: string
  /** One of the variations of a video (More -> Variations): made from the
   *  variations bank, kept on the phone, never sent; `combo` names which
   *  clips it is made of (variations.comboKey). Its date and time are only
   *  when it was asked for. */
  variation?: { combo: string }
  /** Two of you made at once ("Make them now", twinMake.ts): kept on the
   *  phone in its format's grid, never sent, left out of every batch count;
   *  `combo` names its pair (twinMake.pairCombo). */
  kept?: { combo: string }
  /** Accounts that take fewer of the batch's videos a day (BatchBank.
   *  accountsPerDay): how many each takes - the server sends each its share. */
  each?: Record<string, number>
}

/** A clips-and-music video's other files, by name and type: the clips after
 *  the first, in order, and a song he picked from his phone for it. */
export interface MontageParts {
  /** From a batch: the reaction, product and track are the bank's own,
   *  read from it when the video is made - nothing is kept twice. */
  bank?: {
    reaction: BankFile
    product: BankFile
    music: BankFile | null
    /** A talking batch: the reaction keeps his voice, the music under it. */
    voice?: boolean
    /** The "Claude + X" hook instead of a headline: the two logos from the
     *  bank, and this video's own money line. */
    formula?: { left: BankFile | null; right: BankFile | null; line: string; plain?: boolean }
    /** Green screen: the product is the background video, and he is cut out
     *  in this corner over it (greenScreenRender.ts). */
    greenScreen?: { side: 'left' | 'right'; sizePct: number }
    /** Split screen (splitScreen.ts, splitRender.ts): `steps` are the match
     *  clip, him at the computer and the product; its lines and amount. */
    split?: SplitLook
    /** 3-2-1 (countdown.ts): `steps` are the face take and the screen
     *  recording; the steps' words and the call to action. */
    countdown?: CountdownLook
    /** DM (dmHook.ts): `steps` are the chat, the screen recording, a take
     *  of him watching and maybe the end; the call to action. */
    dm?: { cta: string }
    /** Two of you: the right take that goes with this left one. */
    twin?: { right: BankFile; screen?: BankFile }
    /** The campaign's product showcase in steps (batch.ts BatchStep): one
     *  clip per step, in order, each playing the moment something happens in
     *  it (stepPiece.ts). `product` is then the first step's clip. Videos
     *  planned before may carry the old typed minSec/maxSec; nothing reads
     *  them. */
    steps?: { file: BankFile; name?: string }[]
    /** The headline look it was mixed with, when the batch takes turns. */
    headlineStyle?: HeadlineStyle
    /** A Trial loop's video: the viral reel's words in its look, at this
     *  place, the frame this much brighter or darker (trialLoop.ts). */
    trial?: TrialLook
    /** One video, new songs (batch.CopySource): the video as it is, only
     *  its sound new - the song (`music`) and his voice if he talks in it. */
    copy?: { sourceId: string; talks: boolean }
  }
  clips: { name: string; type: string }[]
  /** The track under it: "" for its angle's, "none", another angle's as
   *  "campaignId:angleId", or "song" for the song kept with it. */
  music: string
  song?: { name: string; type: string }
}

export type PendingJob = Omit<StoredJob, 'addedAt'>

/** A queued video, kept under its job's id and apart from the job's row: on
 *  an iPhone, storing a video read back out of the database fails, so a row
 *  holding one could never be changed again - not its attempt count, not
 *  what the listen found. See media/jobStore.ts. */
interface StoredVideo {
  id: string
  blob: Blob
}

export const MAX_ATTEMPTS = 2

/** A campaign's logo and sound files, kept as bytes rather than as Blobs.
 *  WebKit refuses to put a Blob in the database in some modes ("Error
 *  preparing Blob/File data to be stored"), and these files are small - a
 *  logo, a second of sound - so bytes cost nothing. The videos themselves stay
 *  Blobs: reading one into bytes would hold the whole thing in memory. */
interface StoredFile {
  bytes: ArrayBuffer
  type: string
}

type StoredSound = Omit<AngleSound, 'source'> & {
  source: { kind: 'built-in'; name: string } | { kind: 'file'; name: string; audio: StoredFile }
}

type StoredPicture = Omit<PictureCue, 'image'> & { image: StoredFile }

type StoredCampaign = Omit<Campaign, 'logo' | 'angles'> & {
  logo: StoredFile | null
  angles: (Omit<Campaign['angles'][number], 'sounds' | 'pictures' | 'music'> & {
    sounds: StoredSound[]
    music?: { name: string; audio: StoredFile; level: MusicLevel } | null
    /** Missing on angles saved before pictures existed. */
    pictures?: StoredPicture[]
  })[]
}

type StoredBankPicture = Omit<BankPicture, 'image'> & {
  image: StoredFile
  /** When it was last changed, for sharing: the newer change wins. Missing
   *  on pictures added before sharing existed. */
  updatedAt?: number
}

/** A change still to be sent to the shared login. */
export interface OutboxEntry {
  key: string
  kind: 'campaign' | 'bank'
  id: string
  updatedAt: number
  deleted: boolean
}

/** A finished video on its way to Postiz - see outbox.ts. */
export interface SendEntry {
  /** The job's id: also the post's own id on the server, so sending it
   *  twice makes one post. A video posted by hand has one worked out from
   *  what is in it, the campaign and the day (NewPost), so picking or tapping
   *  it again lands on the same key instead of making a second post. */
  key: string
  /** Content fingerprint of the picked file (fingerprint.ts), for a video
   *  posted by hand. */
  fp?: string
  profileId: string
  campaign: { id: string; name: string; posting: CampaignPosting }
  meta: {
    transcript: string
    headline: string
    duration: number
    fileName: string
    later?: boolean
    /** Talking head or reaction: the campaign's caption text for that kind
     *  goes on it (postKind.ts, CampaignPosting.byKind). */
    kind?: PostKind
    /** Made by hand from New post: a finished video, sent as it is, at this
     *  time (none for straight away) - or spread over the campaign's times
     *  with the rest of its batch - with his caption or none for Claude to
     *  write, and what it is about. */
    byHand?: { at: string | null; caption: string; about: string; spread?: boolean; /** Only these accounts, whatever campaign holds them: a warm-up he posts (warmups.ts). */ only?: string[] }
    /** A video made again from an earlier post (music added): what he had
     *  already written for it, so it is not written again. */
    carry?: {
      caption: string | null
      title: string | null
      captions?: Record<string, { caption?: string; title?: string }>
      /** Approved with the music: it goes out without asking again. */
      approve?: boolean
    }
    /** Made from the Batch tab: waits for his approval, for this day and time. */
    batch?: JobBatch
    /** A Formats video he scheduled himself, once the brand saw it: it goes
     *  at its batch day and time without asking again. */
    scheduled?: boolean
    /** A warm-up post (warmupSend.ts): its idea and the time it goes, after
     *  his yes. */
    warmup?: { idea: string; at: string; only?: string }
  }
  /** The post this one is a new version of (Edit again, music added), by
   *  key: taken out once this one is on the server (outbox.retireReplaced) -
   *  never before, or a send that stalls leaves nothing at all. */
  replaces?: string
  size: number
  /** Where the phone's own copy is: the browser's private files, or - on a
   *  browser that cannot write those - the database. */
  where: 'opfs' | 'idb'
  /** sending: still going up. sent: the server has it all. */
  state: 'sending' | 'sent'
  postId?: string
  error?: string
  /** The last error won't pass by itself (its copy gone, signed out): he
   *  has to act. Otherwise it is only waiting to be tried again. */
  stuck?: boolean
  tries: number
  addedAt: number
}

/** A clip kept on this phone to join onto videos - a hook before, a
 *  showcase after. Its bytes are in clipParts, a few MB a piece. Never
 *  shared: it is his own footage. */
export interface StoredClip {
  id: string
  name: string
  type: string
  size: number
  seconds: number
  addedAt: number
}

/** A file known by its contents' hash, and whether the shared login has it. */
interface CachedFile {
  sha: string
  bytes: ArrayBuffer
  type: string
  uploaded: boolean
}

// The table is still called "looks": that is what it was called when each
// campaign had one look, and renaming a table means copying every row.
const db = new Dexie('silence-cutter-campaigns') as Dexie & {
  looks: EntityTable<StoredCampaign, 'id'>
  jobs: EntityTable<StoredJob, 'id'>
  videos: EntityTable<StoredVideo, 'id'>
  bank: EntityTable<StoredBankPicture, 'id'>
  outbox: EntityTable<OutboxEntry, 'key'>
  files: EntityTable<CachedFile, 'sha'>
  meta: EntityTable<{ key: string; value: string }, 'key'>
  sends: EntityTable<SendEntry, 'key'>
  sendVideos: EntityTable<{ key: string; bytes: ArrayBuffer }, 'key'>
  clips: EntityTable<StoredClip, 'id'>
  clipParts: EntityTable<{ key: string; bytes: ArrayBuffer }, 'key'>
}
db.version(1).stores({ looks: 'id, updatedAt', jobs: 'id, addedAt' })
// Angles. Every campaign set up before them becomes one with a single angle,
// "Angle 1", holding exactly the format it had; a video still in the queue
// is pointed at that angle. See upgradeV1.
db.version(2)
  .stores({ looks: 'id, updatedAt', jobs: 'id, addedAt' })
  .upgrade(async (tx) => {
    await tx
      .table('looks')
      .toCollection()
      .modify((row: Record<string, unknown>, ref: { value: unknown }) => {
        if ('headline' in row) ref.value = upgradeV1<StoredFile>(row as unknown as CampaignV1)
      })
    await tx
      .table('jobs')
      .toCollection()
      .modify((job: Record<string, unknown>) => {
        if (typeof job.lookId === 'string' && job.campaignId === undefined) {
          job.campaignId = job.lookId
          job.angleId = firstAngleId(job.lookId)
          delete job.lookId
        }
      })
  })

// The picture bank.
db.version(3).stores({ looks: 'id, updatedAt', jobs: 'id, addedAt', bank: 'id, addedAt' })
// Sharing: changes waiting to be sent, files by their hash, and how far the
// last fetch got.
db.version(4).stores({
  looks: 'id, updatedAt',
  jobs: 'id, addedAt',
  bank: 'id, addedAt',
  outbox: 'key',
  files: 'sha',
  meta: 'key',
})
// Videos out of the job rows. Rows from before are dropped rather than
// moved: moving means storing their videos again, the very thing that fails,
// and a failure inside an upgrade would stop the database opening at all.
db.version(5)
  .stores({
    looks: 'id, updatedAt',
    jobs: 'id, addedAt',
    videos: 'id',
    bank: 'id, addedAt',
    outbox: 'key',
    files: 'sha',
    meta: 'key',
  })
  .upgrade((tx) => tx.table('jobs').clear())
// Posting: finished videos on their way to Postiz. Two new tables, nothing
// else touched.
db.version(6).stores({
  looks: 'id, updatedAt',
  jobs: 'id, addedAt',
  videos: 'id',
  bank: 'id, addedAt',
  outbox: 'key',
  files: 'sha',
  meta: 'key',
  sends: 'key, addedAt',
  sendVideos: 'key',
})
// Clips joined on before and after videos. Two new tables, nothing else
// touched.
db.version(7).stores({
  looks: 'id, updatedAt',
  jobs: 'id, addedAt',
  videos: 'id',
  bank: 'id, addedAt',
  outbox: 'key',
  files: 'sha',
  meta: 'key',
  sends: 'key, addedAt',
  sendVideos: 'key',
  clips: 'id, addedAt',
  clipParts: 'key',
})

/** Told whenever something local changes that the shared login should get. */
let onLocalChange: () => void = () => {}
export function whenChangedLocally(listener: () => void): void {
  onLocalChange = listener
}

async function enqueue(kind: OutboxEntry['kind'], id: string, updatedAt: number, deleted: boolean): Promise<void> {
  await db.outbox.put({ key: `${kind}:${id}`, kind, id, updatedAt, deleted })
  onLocalChange()
}

// --- Campaigns ----------------------------------------------------------------

async function toStoredFile(blob: Blob): Promise<StoredFile> {
  return { bytes: await blob.arrayBuffer(), type: blob.type }
}

function fromStoredFile(file: StoredFile): Blob {
  return new Blob([file.bytes], { type: file.type })
}

async function toStored(campaign: Campaign): Promise<StoredCampaign> {
  return {
    ...campaign,
    logo: campaign.logo ? await toStoredFile(campaign.logo) : null,
    angles: await Promise.all(
      campaign.angles.map(async (angle) => ({
        ...angle,
        music: angle.music ? { ...angle.music, audio: await toStoredFile(angle.music.audio) } : angle.music,
        sounds: await Promise.all(
          angle.sounds.map(async (sound) => ({
            ...sound,
            source:
              sound.source.kind === 'file'
                ? { kind: 'file' as const, name: sound.source.name, audio: await toStoredFile(sound.source.audio) }
                : sound.source,
          })),
        ),
        pictures: await Promise.all(
          angle.pictures.map(async (picture) => ({ ...picture, image: await toStoredFile(picture.image) })),
        ),
      })),
    ),
  }
}

function fromStored(row: StoredCampaign): Campaign {
  return {
    ...row,
    logo: row.logo ? fromStoredFile(row.logo) : null,
    angles: row.angles.map((angle) => ({
      ...angle,
      music: angle.music ? { ...angle.music, audio: fromStoredFile(angle.music.audio) } : undefined,
      // Angles saved before effects existed have none: every effect off.
      effects: { ...NO_EFFECTS, ...angle.effects },
      pictures: (angle.pictures ?? []).map((picture) => ({ ...picture, image: fromStoredFile(picture.image) })),
      // Angles saved before the bank and sorting existed.
      bank: { ...NO_BANK, ...angle.bank },
      recognize: angle.recognize ?? [],
      sounds: angle.sounds.map((sound) => ({
        ...sound,
        source:
          sound.source.kind === 'file'
            ? { kind: 'file', name: sound.source.name, audio: fromStoredFile(sound.source.audio) }
            : (sound.source as AngleSound['source']),
      })),
    })),
  }
}

export async function loadCampaigns(): Promise<Campaign[]> {
  const rows = await db.looks.orderBy('updatedAt').reverse().toArray()
  // Every campaign has its General angle, including ones set up before it
  // existed. It is only written back when the campaign is next saved.
  // The made-up sounds as they are now: the pop a click, no whoosh or ding
  // (look.withClickSounds, his ask 2026-12-17).
  return rows.map(fromStored).map(withGeneralAngle).map(withClickSounds)
}

/** Keeps a campaign. `asIs` keeps its own updatedAt too - for the General
 *  campaign a fresh phone makes for itself, which is nobody's work yet: were
 *  it stamped with now, the first sign-in would push it over the friend's
 *  customised General, newer by the clock and emptier. */
export async function saveCampaign(campaign: Campaign, { asIs = false } = {}): Promise<Campaign> {
  const saved = asIs ? { ...campaign } : { ...campaign, updatedAt: Date.now() }
  await db.looks.put(await toStored(saved))
  await enqueue('campaign', saved.id, saved.updatedAt, false)
  return saved
}

// --- The picture bank ---------------------------------------------------------

export async function loadBank(): Promise<BankPicture[]> {
  const rows = await db.bank.orderBy('addedAt').toArray()
  return rows.map((row) => ({ ...row, image: fromStoredFile(row.image) }))
}

export async function saveBankPicture(picture: BankPicture): Promise<void> {
  const updatedAt = Date.now()
  await db.bank.put({ ...picture, image: await toStoredFile(picture.image), updatedAt })
  await enqueue('bank', picture.id, updatedAt, false)
}

export async function deleteBankPicture(id: string): Promise<void> {
  await keepBankPictureCopies(id)
  await db.bank.delete(id)
  await enqueue('bank', id, Date.now(), true)
}

export async function deleteCampaign(id: string): Promise<void> {
  await db.looks.delete(id)
  await enqueue('campaign', id, Date.now(), true)
}

// --- Sharing ------------------------------------------------------------------
//
// What cloud.ts needs to send and take changes. Nothing here enqueues: a
// change that arrived from the shared login is not sent back to it.

export type StoredRow = StoredCampaign | StoredBankPicture
export type { StoredFile }

export async function outboxEntries(): Promise<OutboxEntry[]> {
  return db.outbox.toArray()
}

/** Clears a sent change - unless it changed again while it was being sent. */
export async function markSent(entry: OutboxEntry): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    const now = await db.outbox.get(entry.key)
    if (now && now.updatedAt === entry.updatedAt) await db.outbox.delete(entry.key)
  })
}

/** Everything on this phone, queued to go - for the first sign-in, when the
 *  shared login may not have any of it yet. */
export async function enqueueEverything(): Promise<void> {
  const [campaigns, bank] = await Promise.all([db.looks.toArray(), db.bank.toArray()])
  await db.outbox.bulkPut([
    ...campaigns.map((c) => ({ key: `campaign:${c.id}`, kind: 'campaign' as const, id: c.id, updatedAt: c.updatedAt, deleted: false })),
    ...bank.map((b) => ({ key: `bank:${b.id}`, kind: 'bank' as const, id: b.id, updatedAt: b.updatedAt ?? b.addedAt, deleted: false })),
  ])
}

export async function storedRow(kind: OutboxEntry['kind'], id: string): Promise<StoredRow | undefined> {
  return kind === 'campaign' ? db.looks.get(id) : db.bank.get(id)
}

export function rowUpdatedAt(kind: OutboxEntry['kind'], row: StoredRow): number {
  return kind === 'campaign' ? (row as StoredCampaign).updatedAt : ((row as StoredBankPicture).updatedAt ?? (row as StoredBankPicture).addedAt)
}

/** Takes a change from the shared login, if it is newer than what is here
 *  and nothing newer is waiting to be sent. Says whether anything changed. */
export async function applyRemote(
  kind: OutboxEntry['kind'],
  id: string,
  updatedAt: number,
  row: StoredRow | null,
): Promise<boolean> {
  // Deleted on another phone: the videos still showing it keep a copy first.
  if (row === null && kind === 'bank') await keepBankPictureCopies(id)
  return db.transaction('rw', db.looks, db.bank, db.outbox, async () => {
    const pending = await db.outbox.get(`${kind}:${id}`)
    if (pending && pending.updatedAt >= updatedAt) return false
    const table = kind === 'campaign' ? db.looks : db.bank
    const local = (await table.get(id)) as StoredRow | undefined
    if (local && rowUpdatedAt(kind, local) >= updatedAt) return false
    if (row === null) {
      if (!local) return false
      await table.delete(id)
    } else if (kind === 'campaign') {
      await db.looks.put({ ...(row as StoredCampaign), updatedAt })
    } else {
      await db.bank.put({ ...(row as StoredBankPicture), updatedAt })
    }
    return true
  })
}

export async function cachedFile(sha: string): Promise<CachedFile | undefined> {
  return db.files.get(sha)
}

export async function cacheFile(file: CachedFile): Promise<void> {
  await db.files.put(file)
}

export async function markUploaded(sha: string): Promise<void> {
  await db.files.update(sha, { uploaded: true })
}

/** Every cached file counts as not uploaded again - for a new sign-in,
 *  whose login has its own storage and none of them yet. */
export async function forgetUploads(): Promise<void> {
  await db.files.toCollection().modify({ uploaded: false })
}

export async function getMeta(key: string): Promise<string | null> {
  return (await db.meta.get(key))?.value ?? null
}

export async function setMeta(key: string, value: string | null): Promise<void> {
  if (value === null) await db.meta.delete(key)
  else await db.meta.put({ key, value })
}

// --- Posting ----------------------------------------------------------------
//
// What outbox.ts keeps. Nothing here goes to the shared login: posting is
// each person's own.

export async function loadSends(): Promise<SendEntry[]> {
  return db.sends.orderBy('addedAt').toArray()
}

export async function saveSend(entry: SendEntry): Promise<void> {
  await db.sends.put(entry)
}

export async function updateSend(key: string, fields: Partial<SendEntry>): Promise<void> {
  await db.sends.update(key, fields).catch(() => {})
}

export async function deleteSend(key: string): Promise<void> {
  await db.transaction('rw', db.sends, db.sendVideos, async () => {
    await db.sends.delete(key)
    await db.sendVideos.where('key').startsWith(`${key}#`).delete()
  })
}

/** A video's copy, for a browser that can't write private files, kept as
 *  bytes a few MB at a time: WebKit refuses to store a Blob in some modes
 *  (see StoredFile), and bytes read a piece at a time never hold the whole
 *  video in memory. */
const PIECE_BYTES = 4 * 1024 * 1024

export async function saveSendVideo(key: string, video: Blob): Promise<void> {
  for (let at = 0, i = 0; at < video.size; at += PIECE_BYTES, i++) {
    const bytes = await video.slice(at, at + PIECE_BYTES).arrayBuffer()
    await db.sendVideos.put({ key: `${key}#${String(i).padStart(5, '0')}`, bytes })
  }
}

export async function loadSendVideo(key: string): Promise<Blob | null> {
  const pieces = await db.sendVideos.where('key').startsWith(`${key}#`).sortBy('key')
  return pieces.length > 0 ? new Blob(pieces.map((p) => p.bytes), { type: 'video/mp4' }) : null
}

// --- Clips -------------------------------------------------------------------
//
// Kept like a video's copy for posting: bytes a piece at a time, so storing
// works in every mode and reading one back never holds more than the clip.

const partKey = (id: string, i: number) => `${id}#${String(i).padStart(5, '0')}`

/** Keeps a clip. The row goes in last, so a clip that is listed always has
 *  all of its bytes. */
export async function saveClipFile(clip: StoredClip, file: Blob): Promise<void> {
  try {
    for (let at = 0, i = 0; at < file.size; at += PIECE_BYTES, i++) {
      const bytes = await file.slice(at, at + PIECE_BYTES).arrayBuffer()
      await db.clipParts.put({ key: partKey(clip.id, i), bytes })
    }
    await db.clips.put(clip)
  } catch (error) {
    await deleteClipFile(clip.id).catch(() => {})
    throw error
  }
}

export async function loadClipRows(): Promise<StoredClip[]> {
  return db.clips.orderBy('addedAt').reverse().toArray()
}

export async function loadClipFile(id: string): Promise<Blob | null> {
  const row = await db.clips.get(id)
  if (!row) return null
  const pieces = await db.clipParts.where('key').startsWith(`${id}#`).sortBy('key')
  const blob = new Blob(pieces.map((p) => p.bytes), { type: row.type })
  return blob.size === row.size ? blob : null
}

export async function deleteClipFile(id: string): Promise<void> {
  await db.transaction('rw', db.clips, db.clipParts, async () => {
    await db.clips.delete(id)
    await db.clipParts.where('key').startsWith(`${id}#`).delete()
  })
}

/** Every clip a waiting video picked for itself. */
export async function clipsPickedByJobs(): Promise<string[]> {
  const rows = await db.jobs.toArray()
  return rows.flatMap((row) => [row.day?.clips?.before, row.day?.clips?.after]).filter((id): id is string => Boolean(id) && id !== 'none')
}

// --- Queue ------------------------------------------------------------------

async function freeSpace(): Promise<number | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate()
    return quota === undefined || usage === undefined ? null : quota - usage
  } catch {
    return null
  }
}

/** What this app keeps on the phone, table by table - counted, and sized
 *  where that costs nothing (no file is read). For the daily storage report. */
export async function storedCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  try {
    let videosMb = 0
    await db.videos.each((v) => {
      videosMb += (v.blob?.size ?? 0) / 1e6
    })
    counts.recordings = await db.videos.count()
    counts.recordingsMB = Math.round(videosMb)
    counts.jobs = await db.jobs.count()
    counts.bankFiles = await db.files.count()
    counts.clips = await db.clips.count()
    counts.clipsMB = Math.round((await db.clips.toArray()).reduce((sum, c) => sum + (c.size ?? 0), 0) / 1e6)
    counts.sendCopiesInDb = await db.sendVideos.count()
  } catch {
    // Partly counted is still worth sending.
  }
  return counts
}

export async function spaceOnDevice(): Promise<{ free: number | null }> {
  return { free: await freeSpace() }
}

/** Keeps the video so it survives a reload, unless keeping it would leave no
 *  room to write the result - then it is cut straight from memory. */
export async function persistJob(job: Omit<StoredJob, 'addedAt' | 'attempts'> & { fileBlob: Blob }): Promise<boolean> {
  const { fileBlob, ...meta } = job
  try {
    const free = await freeSpace()
    if (free !== null && free <= fileBlob.size * 2.5) return false
    // The video first, the row last - see media/jobStore.ts: a row with no
    // video behind it only comes back after a reload to fail.
    await db.videos.put({ id: job.id, blob: fileBlob })
    await db.jobs.put({ ...meta, attempts: 0, addedAt: Date.now() })
    return true
  } catch {
    return false
  }
}

export async function forgetFile(id: string): Promise<void> {
  await db.videos.delete(id).catch(() => {})
}

/** Both or neither: a page being torn down mid-delete must not leave a
 *  video with no row, taking up space that nothing will ever free. A
 *  reaction video's product clip goes too, once no other video uses it, and
 *  a joined video's recordings go with it. */
export async function forgetJob(id: string): Promise<void> {
  await db.transaction('rw', db.jobs, db.videos, db.clipParts, async () => {
    const gone: string[] = []
    const products = new Set<string>()
    const forget = async (jobId: string) => {
      const row = await db.jobs.get(jobId)
      gone.push(jobId)
      if (row?.reaction) products.add(row.reaction.productId)
      for (const part of row?.day?.parts ?? []) await forget(part)
    }
    await forget(id)
    await db.jobs.bulkDelete(gone)
    await db.videos.bulkDelete(gone)
    for (const jobId of gone) await db.videos.where('id').startsWith(montagePrefix(jobId)).delete()
    await db.videos.bulkDelete(gone.map(heldKey))
    for (const jobId of gone) await db.clipParts.where('key').startsWith(`overlay-${jobId}-`).delete()
    for (const productId of products) {
      if (!(await db.jobs.filter((j) => j.reaction?.productId === productId).first())) await db.videos.delete(productKey(productId))
    }
  })
}

/** A joined video, before its file is made: its row, and its recordings
 *  marked as its parts. */
export async function persistJoined(job: Omit<StoredJob, 'addedAt' | 'attempts'>): Promise<void> {
  await db.transaction('rw', db.jobs, async () => {
    await db.jobs.put({ ...job, attempts: 0, addedAt: Date.now() })
    for (const part of job.day?.parts ?? []) await db.jobs.update(part, { joinedInto: job.id })
  })
}

/** Keeps a video made on the phone - a joined one - under its job. Says
 *  whether it managed to; the video is used from memory either way. */
export async function keepJobVideo(id: string, video: Blob): Promise<boolean> {
  try {
    await db.videos.put({ id, blob: video })
    return true
  } catch {
    return false
  }
}

/** A format video made: its finished MP4 kept, with what its post needs,
 *  until he schedules it. False when the phone had no room for it - the
 *  video is still there for this session. */
export async function holdMade(id: string, video: Blob, held: HeldVideo, now = Date.now()): Promise<boolean> {
  try {
    await db.videos.put({ id: heldKey(id), blob: video })
    await db.jobs.update(id, { madeAt: now, held, attempts: 0, failed: undefined })
    return true
  } catch {
    return false
  }
}

/** Every format video made and waiting to be scheduled, oldest first. */
export async function heldVideos(): Promise<PendingJob[]> {
  const rows = await db.jobs.filter((j) => j.held !== undefined && j.madeAt !== undefined).toArray()
  return rows.sort((a, b) => (a.madeAt ?? 0) - (b.madeAt ?? 0)).map(({ addedAt: _added, ...meta }) => meta)
}

/** Every Trybe video kept, those being edited again too (his report,
 *  2026-12-05: Edit again took the video off the Trybe tab, preview and all,
 *  until the new one was made): `editing` is one being made again, shown
 *  with its last version meanwhile. `at`: when it was made (or added). */
export async function tribeKept(): Promise<(PendingJob & { editing: boolean; at: number })[]> {
  // Two of you videos made before they went to Trybe (his ask, 2026-12-05):
  // put there once, waiting on Trybe like the rest.
  await db.jobs
    .filter((j) => j.held !== undefined && j.tribe === undefined && j.batch?.kept?.combo.startsWith('twin:') === true)
    .modify((j) => {
      j.tribe = {}
    })
    .catch(() => {})
  const rows = await db.jobs.filter((j) => j.held !== undefined && j.tribe !== undefined).toArray()
  return rows.map(({ addedAt, ...meta }) => ({ ...meta, editing: meta.madeAt === undefined, at: meta.madeAt ?? addedAt ?? 0 }))
}

/** A Tribe video kept: its finished MP4 held, its recording kept with it
 *  until he marks it approved (tribe.ts). */
export async function holdTribe(id: string, video: Blob, held: HeldVideo, now = Date.now()): Promise<boolean> {
  if (!(await holdMade(id, video, held, now))) return false
  const row = await db.jobs.get(id)
  // A new go: backed up again (tribeBackup.ts).
  await db.jobs.update(id, { tribe: { ...(row?.tribe ?? {}), approvedAt: undefined, backedUp: undefined } }).catch(() => {})
  return true
}

/** Tribe approved it: its recording goes (the phone's space back), the
 *  finished video stays to look at and save. */
export async function approveTribe(id: string, now = Date.now()): Promise<void> {
  const row = await db.jobs.get(id)
  await db.jobs.update(id, { tribe: { ...(row?.tribe ?? {}), approvedAt: now } })
  await db.videos.delete(id).catch(() => {})
}

/** He sent this go of it to Trybe (Submitted): it waits in Revisions. */
export async function submitTribe(id: string, version: number, now = Date.now()): Promise<void> {
  const row = await db.jobs.get(id)
  await db.jobs.update(id, { tribe: { ...(row?.tribe ?? {}), submitted: version, submittedAt: now } })
}

/** Not sent after all: back with the ones to send. */
export async function unsubmitTribe(id: string): Promise<void> {
  const row = await db.jobs.get(id)
  await db.jobs.update(id, { tribe: { ...(row?.tribe ?? {}), submitted: undefined, submittedAt: undefined } })
}

/** Tribe sent it back after all: kept again, recording or not. */
export async function unapproveTribe(id: string): Promise<void> {
  const row = await db.jobs.get(id)
  await db.jobs.update(id, { tribe: { ...(row?.tribe ?? {}), approvedAt: undefined } })
}

/** A Tribe video's row, as kept (tribeBackup.ts sends it to his server). */
export async function tribeRow(id: string): Promise<StoredJob | undefined> {
  const row = await db.jobs.get(id)
  return row?.tribe ? row : undefined
}

/** Which go of a Tribe video is now on his server (tribeBackup.ts). */
export async function markTribeBackedUp(id: string, version: number): Promise<void> {
  const row = await db.jobs.get(id)
  if (row?.tribe) await db.jobs.update(id, { tribe: { ...row.tribe, backedUp: version } })
}

/** A Tribe video's recording, while it is on the phone. */
export async function loadRecording(id: string): Promise<Blob | null> {
  const v = await db.videos.get(id).catch(() => undefined)
  return v && v.blob.size > 0 ? v.blob : null
}

/** A Tribe video back from his server onto this phone: its row, finished
 *  video and (if not approved yet) its recording. */
export async function restoreTribe(row: StoredJob, video: Blob, recording: Blob | null): Promise<void> {
  await db.videos.put({ id: heldKey(row.id), blob: video })
  if (recording) await db.videos.put({ id: row.id, blob: recording })
  await db.jobs.put({ ...row, attempts: 0, addedAt: row.addedAt ?? Date.now() })
}

/** Whether a Tribe video's recording is still on the phone (Edit again). */
export async function hasRecording(id: string): Promise<boolean> {
  const v = await db.videos.get(id).catch(() => undefined)
  return Boolean(v && v.blob.size > 0)
}

/** A held format video's finished MP4. */
export async function loadHeldVideo(id: string): Promise<Blob | null> {
  return (await db.videos.get(heldKey(id)))?.blob ?? null
}

/** Takes a joined video apart again: it goes, its recordings come back. */
export async function splitJoined(id: string): Promise<void> {
  await db.transaction('rw', db.jobs, db.videos, async () => {
    const row = await db.jobs.get(id)
    for (const part of row?.day?.parts ?? []) {
      await db.jobs.where('id').equals(part).modify((p) => {
        delete p.joinedInto
      })
    }
    await db.jobs.delete(id)
    await db.videos.delete(id)
  })
}

const productKey = (productId: string) => `product:${productId}`

/** A clips-and-music video's other files, kept under its job's id. */
const montagePrefix = (jobId: string) => `montage:${jobId}:`
/** Where a format video's finished MP4 is kept until it is scheduled. */
export const heldKey = (jobId: string) => `held:${jobId}`
const montageKey = (jobId: string, part: number | 'song') => `${montagePrefix(jobId)}${part}`

/** Recordings joined first, now one video: it replaces the first as the
 *  job's own, and the others go. All or nothing - if the joined video can't
 *  be kept, the recordings stay and are joined again after a restart. */
export async function finishPrejoin(id: string, joined: Blob): Promise<boolean> {
  try {
    await db.transaction('rw', db.jobs, db.videos, async () => {
      await db.videos.put({ id, blob: joined })
      await db.jobs
        .where('id')
        .equals(id)
        .modify((row) => {
          delete row.prejoin
          row.fileType = 'video/mp4'
        })
      await db.videos.where('id').startsWith(montagePrefix(id)).delete()
    })
    return true
  } catch {
    return false
  }
}

/** Keeps a clips-and-music video's clips after the first, and its song.
 *  Says whether it managed to; they are used from memory either way. */
export async function persistMontage(jobId: string, clips: Blob[], song: Blob | null): Promise<boolean> {
  try {
    for (const [i, clip] of clips.entries()) await db.videos.put({ id: montageKey(jobId, i + 1), blob: clip })
    if (song) await db.videos.put({ id: montageKey(jobId, 'song'), blob: song })
    return true
  } catch {
    return false
  }
}

/** One of those files back: clip `part` (1 is the second clip) or the song. */
export async function loadMontageFile(jobId: string, part: number | 'song', name: string, type: string): Promise<File | null> {
  const video = await orTimeout(db.videos.get(montageKey(jobId, part)), 20_000, 'Reading a saved clip')
  if (!video || video.blob.size === 0) return null
  return new File([video.blob], name, { type })
}

/** Keeps a product clip once, however many reaction videos use it. */
export async function persistProduct(productId: string, file: Blob): Promise<boolean> {
  try {
    if (await db.videos.get(productKey(productId))) return true
    await db.videos.put({ id: productKey(productId), blob: file })
    return true
  } catch {
    return false
  }
}

export async function loadProductFile(parts: ReactionParts): Promise<File | null> {
  const video = await orTimeout(db.videos.get(productKey(parts.productId)), 20_000, 'Reading the saved product clip')
  if (!video || video.blob.size === 0) return null
  return new File([video.blob], parts.productName, { type: parts.productType })
}

/** A job whose files are kept elsewhere - a batch video's are the bank's -
 *  so only its row. */
export async function persistJobRow(job: Omit<StoredJob, 'addedAt' | 'attempts'>): Promise<boolean> {
  try {
    await db.jobs.put({ ...job, attempts: 0, addedAt: Date.now() })
    return true
  } catch {
    return false
  }
}

// --- The Batch tab's banks ----------------------------------------------------
//
// A campaign's reactions, product showcases and tracks, kept like clips: as
// bytes a few MB at a time, so storing works in every mode and reading one
// back never holds more than it. The lists themselves are one row of meta
// per campaign. Never shared: his own footage.

const bankPrefix = (id: string) => `bank-${id}#`

export async function saveBankFile(id: string, file: Blob): Promise<void> {
  try {
    for (let at = 0, i = 0; at < file.size; at += PIECE_BYTES, i++) {
      const bytes = await file.slice(at, at + PIECE_BYTES).arrayBuffer()
      await db.clipParts.put({ key: `${bankPrefix(id)}${String(i).padStart(5, '0')}`, bytes })
    }
  } catch (error) {
    await deleteBankFile(id).catch(() => {})
    throw error
  }
}

/** A bank file back, or null when it is gone or not all there. */
export async function loadBankFile(file: BankFile): Promise<File | null> {
  // On the Cutter server the clips are on its disk, sent there by the phone
  // (server/main.mjs), not in this page's storage.
  if (SERVER_MODE) {
    const res = await fetch(`/local/files/${encodeURIComponent(file.id)}`).catch(() => null)
    if (!res?.ok) return null
    const blob = await res.blob()
    return blob.size > 0 ? new File([blob], file.name, { type: file.type || blob.type }) : null
  }
  const pieces = await orTimeout(db.clipParts.where('key').startsWith(bankPrefix(file.id)).sortBy('key'), 20_000, 'Reading a batch file')
  const blob = new Blob(
    pieces.map((p) => p.bytes),
    { type: file.type },
  )
  return blob.size === file.size && blob.size > 0 ? new File([blob], file.name, { type: file.type }) : null
}

export async function deleteBankFile(id: string): Promise<void> {
  await db.clipParts.where('key').startsWith(bankPrefix(id)).delete()
  // A reaction's cut-out goes with it.
  await deleteCutout(id).catch(() => {})
}

// --- A reaction cut out of its background (green screen) ---------------------
//
// Made once per reaction (cutout.ts) and kept like the bank's files, a piece at
// a time, under the reaction's own bank id: cutting a person out of every
// frame takes minutes, so every green screen video after the first reuses it.

const cutoutPrefix = (reactionId: string) => `cutout-${reactionId}#`
const cutoutMeta = (reactionId: string) => `cutout:${reactionId}`

/** Which way of cutting out made it: a cut-out from an older way is made again. */
export const CUTOUT_VERSION = 1

export async function saveCutout(reactionId: string, file: Blob): Promise<void> {
  try {
    await deleteCutout(reactionId)
    for (let at = 0, i = 0; at < file.size; at += PIECE_BYTES, i++) {
      const bytes = await file.slice(at, at + PIECE_BYTES).arrayBuffer()
      await db.clipParts.put({ key: `${cutoutPrefix(reactionId)}${String(i).padStart(5, '0')}`, bytes })
    }
    await setMeta(cutoutMeta(reactionId), JSON.stringify({ size: file.size, version: CUTOUT_VERSION }))
  } catch (error) {
    await deleteCutout(reactionId).catch(() => {})
    throw error
  }
}

/** A reaction's cut-out, or null when there is none yet (or it is not all there). */
export async function loadCutout(reactionId: string): Promise<Blob | null> {
  const raw = await getMeta(cutoutMeta(reactionId)).catch(() => null)
  if (!raw) return null
  const meta = JSON.parse(raw) as { size: number; version: number }
  if (meta.version !== CUTOUT_VERSION) return null
  const pieces = await orTimeout(db.clipParts.where('key').startsWith(cutoutPrefix(reactionId)).sortBy('key'), 20_000, 'Reading a cut-out')
  const blob = new Blob(pieces.map((p) => p.bytes), { type: 'video/mp4' })
  return blob.size === meta.size && blob.size > 0 ? blob : null
}

export async function deleteCutout(reactionId: string): Promise<void> {
  await db.clipParts.where('key').startsWith(cutoutPrefix(reactionId)).delete()
  await setMeta(cutoutMeta(reactionId), null)
}

// --- Pictures put on a video by hand ----------------------------------------
//
// A picture picked from the phone for one video is kept under that video's id,
// as bytes a piece at a time like the bank's files, and goes when the video's
// job does. (A bank picture is the bank's own - nothing is kept twice.)

const overlayPrefix = (jobId: string, id: string) => `overlay-${jobId}-${id}#`

/** A bank picture or bank video about to be deleted: each video that has it
 *  on its timeline keeps a copy under its own id first, so Edit again and
 *  making it again still show it (his ask, 2026-12-07: what he put on must
 *  always appear). Copied only then - nothing is kept twice otherwise. */
export async function keepCopiesFor(uses: (m: ManualPicture) => boolean, file: Blob | null): Promise<void> {
  if (!file || file.size === 0) return
  const rows = await db.jobs.toArray().catch(() => [] as StoredJob[])
  for (const row of rows) {
    for (const m of row.day?.overlays ?? []) {
      if (!uses(m)) continue
      const have = await db.clipParts.where('key').startsWith(overlayPrefix(row.id, m.id)).count().catch(() => 0)
      if (have === 0) await saveOverlayFile(row.id, m.id, file).catch(() => {})
    }
  }
}

async function keepBankPictureCopies(id: string): Promise<void> {
  const row = await db.bank.get(id).catch(() => undefined)
  if (!row?.image) return
  await keepCopiesFor((m) => m.source.kind === 'bank' && m.source.pictureId === id, fromStoredFile(row.image))
}

export async function saveOverlayFile(jobId: string, id: string, file: Blob): Promise<void> {
  try {
    for (let at = 0, i = 0; at < file.size; at += PIECE_BYTES, i++) {
      const bytes = await file.slice(at, at + PIECE_BYTES).arrayBuffer()
      await db.clipParts.put({ key: `${overlayPrefix(jobId, id)}${String(i).padStart(5, '0')}`, bytes })
    }
  } catch (error) {
    await db.clipParts.where('key').startsWith(overlayPrefix(jobId, id)).delete().catch(() => {})
    throw error
  }
}

export async function loadOverlayFile(jobId: string, id: string, type: string): Promise<Blob | null> {
  const pieces = await orTimeout(db.clipParts.where('key').startsWith(overlayPrefix(jobId, id)).sortBy('key'), 20_000, 'Reading a picture')
  const blob = new Blob(
    pieces.map((p) => p.bytes),
    { type },
  )
  return blob.size > 0 ? blob : null
}

export async function deleteOverlayFile(jobId: string, id: string): Promise<void> {
  await db.clipParts.where('key').startsWith(overlayPrefix(jobId, id)).delete()
}

const RETIRED_KEY = 'batch:retired'

/** Bank files let go of - a bank that made every video it could - to be
 *  deleted once no video still to be made needs them. */
export async function retireBankFiles(ids: string[]): Promise<void> {
  const raw = await getMeta(RETIRED_KEY).catch(() => null)
  const waiting = new Set<string>(raw ? (JSON.parse(raw) as string[]) : [])
  for (const id of ids) waiting.add(id)
  await setMeta(RETIRED_KEY, JSON.stringify([...waiting]))
}

/** Deletes the let-go bank files no waiting video is made from: none in
 *  the saved queue - so it never runs ahead of a page still picking its
 *  videos back up - and none of `inUse`, the videos on the page now. */
export async function sweepRetiredBankFiles(inUse: string[] = []): Promise<void> {
  try {
    const raw = await getMeta(RETIRED_KEY)
    if (!raw) return
    const waiting = JSON.parse(raw) as string[]
    const rows = await db.jobs.toArray()
    const needed = new Set([
      ...inUse,
      ...rows.flatMap((row) => {
        const bank = row.montage?.bank
        return [...(bank ? filesOf(bank) : []), ...(row.formatMix ?? []).map((take) => take.id)]
      }),
    ])
    const keep: string[] = []
    for (const id of waiting) {
      if (needed.has(id)) keep.push(id)
      else await deleteBankFile(id)
    }
    await setMeta(RETIRED_KEY, keep.length > 0 ? JSON.stringify(keep) : null)
  } catch {
    // Tried again after the next video, and on the next start.
  }
}

const bankKey = (campaignId: string, variations = false) => `${variations ? 'variations' : 'batch'}:${campaignId}`

/** A campaign's batch - or, with `variations`, its Variations (More ->
 *  Variations), kept apart from it. */
export async function loadBatchBank(campaignId: string, variations = false): Promise<BatchBank | null> {
  try {
    const raw = await getMeta(bankKey(campaignId, variations))
    return raw ? (JSON.parse(raw) as BatchBank) : null
  } catch {
    return null
  }
}

/** Fired on window with the campaign's id whenever a batch bank is saved. */
export const BATCH_BANK_SAVED = 'cutter:batch-bank-saved'

export async function saveBatchBank(bank: BatchBank): Promise<void> {
  await setMeta(bankKey(bank.campaignId, bank.variations === true), JSON.stringify(bank))
  // Variations are nobody else's business: no tracker, no top-up, no server.
  if (bank.variations) return
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BATCH_BANK_SAVED, { detail: bank.campaignId }))
}

// --- A format's script (the Formats tab) --------------------------------------
//
// Its lines and the takes of each, one row of meta per format; the takes
// themselves are kept like the Batch tab's clips (saveBankFile). Never shared.

const scriptKey = (angleId: string) => `format:${angleId}`

export async function loadFormatScript(angleId: string): Promise<FormatScript> {
  try {
    const raw = await getMeta(scriptKey(angleId))
    return raw ? (JSON.parse(raw) as FormatScript) : emptyScript(angleId)
  } catch {
    return emptyScript(angleId)
  }
}

export async function saveFormatScript(script: FormatScript): Promise<void> {
  await setMeta(scriptKey(script.angleId), JSON.stringify(script))
}

/** A format deleted: its script goes now, and the takes it held - returned,
 *  to be let go of (retireBankFiles) once no video still to be made needs them. */
export async function deleteFormatScript(angleId: string): Promise<string[]> {
  const script = await loadFormatScript(angleId)
  await setMeta(scriptKey(angleId), null)
  return script.lines.flatMap((line) => line.takes.map((take) => take.id))
}

export async function claimAttempt(id: string): Promise<boolean> {
  return within(countAttempt(id), 10_000, true)
}

async function countAttempt(id: string): Promise<boolean> {
  try {
    const row = await db.jobs.get(id)
    if (!row) return true
    const attempts = row.attempts + 1
    await db.jobs.update(id, { attempts })
    return attempts <= MAX_ATTEMPTS
  } catch {
    // The count is a safety net, not a gate: a write that fails must never
    // be what stops a video.
    return true
  }
}

export async function resetAttempts(id: string): Promise<void> {
  await db.jobs.update(id, { attempts: 0, failed: undefined }).catch(() => {})
}

/** Stopped by him while it was being made or joined: left alone ("held")
 *  until he starts it or removes it. */
export async function holdJob(id: string): Promise<void> {
  await db.jobs.update(id, { attempts: MAX_ATTEMPTS, failed: undefined }).catch(() => {})
}

/** A job's fields, as they are now (talkLink: where it is being done). */
export async function setJobFields(id: string, fields: Partial<StoredJob>): Promise<void> {
  await db.jobs.update(id, fields).catch(() => {})
}

export async function recordFailure(id: string, message: string): Promise<void> {
  await db.jobs.update(id, { failed: message }).catch(() => {})
}

export async function recordPhase(id: string, phase: JobPhase): Promise<void> {
  await db.jobs.update(id, { lastPhase: phase }).catch(() => {})
}

export async function loadJobFile(id: string): Promise<File | null> {
  const [row, video] = await orTimeout(Promise.all([db.jobs.get(id), db.videos.get(id)]), 20_000, 'Reading the saved video')
  if (!row || !video || video.blob.size === 0) return null
  return new File([video.blob], row.fileName, { type: row.fileType })
}

/** Records what a day video's listen found, and whether he approved it. */
export async function recordDay(id: string, day: NonNullable<StoredJob['day']>, fields: Partial<StoredJob> = {}): Promise<void> {
  await db.jobs.update(id, { ...fields, day }).catch(() => {})
}

/** Marks a job as made, keeping its recording and edits for the edit window
 *  - longer when it was sent nowhere. */
export async function markMade(id: string, unsent = false): Promise<void> {
  await db.jobs.update(id, { madeAt: Date.now(), attempts: 0, failed: undefined, unsent: unsent || undefined }).catch(() => {})
}

/** It has been sent after all: the usual edit window from when it was made. */
export async function markJobSent(id: string): Promise<void> {
  await db.jobs.update(id, { unsent: undefined }).catch(() => {})
}

/** The made jobs still kept to be edited (stillKept): id -> when made. */
export async function editableJobs(now = Date.now(), goingOut: ReadonlySet<string> = NONE): Promise<Record<string, number>> {
  const rows = await db.jobs.filter((j) => stillKept(j, goingOut, keptFor(j), now)).toArray()
  return Object.fromEntries(rows.map((j) => [j.id, j.madeAt as number]))
}

/** Made videos sent nowhere, still kept: what to show after a restart. */
export async function madeNotSent(now = Date.now()): Promise<PendingJob[]> {
  const rows = await db.jobs.filter((j) => j.unsent === true && j.madeAt !== undefined && now - j.madeAt < keptFor(j)).toArray()
  return rows.sort((a, b) => (b.madeAt ?? 0) - (a.madeAt ?? 0)).map(({ addedAt: _added, ...meta }) => meta)
}

/** The most made-but-unsent recordings kept at once: each can be hundreds
 *  of MB, and a phone's space is not endless. Older ones go as usual. */
export const UNSENT_KEEP_MAX = 10

/** Lets go of made jobs past their window, recording and all - and unsent
 *  ones beyond the newest UNSENT_KEEP_MAX - but not one whose post hasn't
 *  gone out yet (`goingOut`). */
export async function expireMade(now = Date.now(), goingOut: ReadonlySet<string> = NONE): Promise<number> {
  // A held format video never goes by itself - only its recording does,
  // once it can no longer be edited, to give the phone its space back.
  // A Tribe video's recording stays until Tribe approves it (tribe.ts).
  const held = await db.jobs.filter((j) => j.held !== undefined && j.madeAt !== undefined && now - j.madeAt >= EDIT_WINDOW_MS && !(j.tribe && !j.tribe.approvedAt)).primaryKeys()
  if (held.length > 0) await db.videos.bulkDelete(held).catch(() => {})
  const unsent = (await db.jobs.filter((j) => j.unsent === true && j.madeAt !== undefined).toArray()).sort((a, b) => (b.madeAt ?? 0) - (a.madeAt ?? 0))
  const tooMany = new Set(unsent.slice(UNSENT_KEEP_MAX).map((j) => j.id))
  const old = await db.jobs
    .filter(
      (j) =>
        j.held === undefined &&
        j.madeAt !== undefined &&
        !(goingOut.has(j.id) && stillKept(j, goingOut, keptFor(j), now)) &&
        (now - j.madeAt >= keptFor(j) || (tooMany.has(j.id) && now - j.madeAt >= EDIT_WINDOW_MS)),
    )
    .primaryKeys()
  for (const id of old) await forgetJob(id)
  return old.length
}

/** A made batch video's row, still inside the edit window, without changing
 *  anything - for showing what can be edited. Null when it has expired or
 *  is not a batch video. */
export async function peekMadeBatch(id: string, goingOut: ReadonlySet<string> = NONE): Promise<PendingJob | null> {
  const row = await db.jobs.get(id)
  if (!row?.madeAt || !row.montage?.bank || !row.batch) return null
  if (!stillKept(row, goingOut, EDIT_WINDOW_MS)) return null
  const { addedAt: _added, ...meta } = row
  return meta
}

/** Takes a made batch video back to be made again with a new headline and
 *  track: back in the queue, its post a new version replacing the old. */
export async function reopenBatchJob(
  id: string,
  replaces: string,
  fields: { headlineText: string; music: BankFile | null },
  goingOut: ReadonlySet<string> = NONE,
): Promise<PendingJob | null> {
  const row = await db.jobs.get(id)
  if (!row?.madeAt || !row.montage?.bank) return null
  if (!stillKept(row, goingOut, EDIT_WINDOW_MS)) return null
  await db.jobs.update(id, {
    madeAt: undefined,
    version: (row.version ?? 1) + 1,
    replaces,
    attempts: 0,
    failed: undefined,
    headlineText: fields.headlineText,
    montage: { ...row.montage, bank: { ...row.montage.bank, music: fields.music } },
  })
  const { addedAt: _added, ...meta } = (await db.jobs.get(id))!
  return meta
}

/** The picture shift a made video was made with (day.pictureLag, Fix
 *  sync's or the automatic check's); undefined when never decided. */
export async function madePictureLag(id: string): Promise<number | undefined> {
  return (await db.jobs.get(id).catch(() => undefined))?.day?.pictureLag
}

/** Keeps a shift decided for a video that was never decided before (Fix
 *  sync left it as it is), so an Edit again doesn't check it again. */
export async function keepPictureLag(id: string, lag: number): Promise<void> {
  const row = await db.jobs.get(id).catch(() => undefined)
  if (row?.day && row.day.pictureLag === undefined) await db.jobs.update(id, { day: { ...row.day, pictureLag: lag } }).catch(() => {})
}

/** Takes a made job back to be edited: it is a job to make again, its next
 *  post a new version replacing the old. Null when it has expired. */
export async function reopenJob(id: string, replaces: string, goingOut: ReadonlySet<string> = NONE): Promise<PendingJob | null> {
  const row = await db.jobs.get(id)
  const video = await db.videos.get(id)
  if (!row?.madeAt || !row.day?.plan || !video || video.blob.size === 0) return null
  if (!stillKept(row, goingOut)) return null
  const day = { ...row.day, approved: false, checked: false }
  await db.jobs.update(id, { madeAt: undefined, day, version: (row.version ?? 1) + 1, replaces, attempts: 0, unsent: undefined })
  const { addedAt: _added, ...meta } = (await db.jobs.get(id))!
  return meta
}

export async function loadPendingJobs(): Promise<PendingJob[]> {
  const rows = await db.transaction('rw', db.jobs, db.videos, async () => {
    const rows = await db.jobs.orderBy('addedAt').toArray()
    // Kept videos whose job is gone, left by versions that could lose a row
    // and keep its video. Inside this transaction, so a job being added at
    // the same moment is never mistaken for one.
    const live = new Set(rows.flatMap((row) => (row.reaction ? [row.id, productKey(row.reaction.productId)] : [row.id])))
    const ids = new Set(rows.map((row) => row.id))
    const kept = (id: string) =>
      live.has(id) || ((id.startsWith('montage:') || id.startsWith('held:')) && ids.has(id.split(':')[1]))
    const orphans = (await db.videos.toCollection().primaryKeys()).filter((id) => !kept(id))
    if (orphans.length > 0) await db.videos.bulkDelete(orphans)
    return rows
  })
  return rows.filter((row) => row.madeAt === undefined).map(({ addedAt: _added, ...meta }) => meta)
}
