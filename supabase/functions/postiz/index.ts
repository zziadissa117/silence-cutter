// Posting the silence cutter's finished campaign videos to Postiz.
//
// A finished video comes up from the phone in parts, gets a caption Claude
// writes from what he says in it (held to the campaign's rules - never an
// ad, the brand's hashtags always in), goes to Postiz, and waits for him on
// the cutter's Posts screen - or, for a campaign that posts straight away,
// is scheduled there and then. The time is the campaign's next free time of
// day in his timezone - or, on a day he uploads late or has more videos than
// times, a place in that evening's even spread until midnight (slots.ts).
//
// Everything that talks to Postiz or Claude happens here, not on the phone:
// Postiz refuses calls from a web page, and the keys stay on the server.
// Each person posts to their own Postiz, so the keys, accounts and times
// belong to a posting profile (found again by pasting the same Postiz key),
// inside the shared login that holds the campaigns.
//
// Nothing a network hiccup can break is left to chance: every step records
// what it did, a post is only ever moved along by one run at a time, and a
// scheduler (pg_cron, every few minutes) picks up whatever is due - a retry
// after Postiz said "too many requests", a post that should have gone out,
// a Pump.fun reminder.
//
// Actions, all POST with a JSON body and the shared login's token:
//   connect        { postizKey, anthropicKey?, timezone? } -> profile
//   save-timezone  { timezone } -> profile (the zone his posting times are in)
//   profile        { profile }                  -> profile
//   accounts       { profile }                  -> profile (accounts listed again)
//   save-campaign  { profile, campaignId, accounts, times, window? } -> profile
//                  window { from, to, perDay }: random times each day for a campaign with no times of its own (window.ts)
//   save-limits    { profile, limits }          -> profile   (pause / posts-a-day, per platform and per account: limits.ts)
//   attach-accounts { profile, campaignId, accounts } -> { added, scheduled, left }
//                  videos already made for the campaign get an account linked later
//   push           { profile, subscription }    -> { ok }
//   unpush         { endpoint }                 -> { ok }
//   start          { profile, key, campaign, meta, size } -> { id, partBytes, uploads }
//                  meta.batch { id, date, time, size }: its day and time; with meta.scheduled (Formats), no approval
//   sent           { profile, key }             -> { id, status } or { missing }
//   posts          { profile }                  -> { posts }
//   edit / approve / ready { profile, id, caption?, title?, at? } -> { post }   ready: approved, held until he taps Post (approve)
//   reject / unschedule / retry { profile, id } -> { post }
//   self / later   { profile, id } -> { post }   a post that didn't go out: he posts it himself (the Cutter stops), or the Cutter posts it at the next free time
//   recaption      { profile, campaignId, posting, ids?, mode? } -> { rewriting, tooSoon }  missing hashtags added (mode 'hashtags', the default) or captions rewritten ('rewrite'), in the background;
//   stop-campaign  { profile, campaignId }   -> { stopped, unposting }  every post of one campaign not out yet, rejected at once;
//                  the ones Postiz holds are taken out of it in the background (and on each tick)
//   stop-posts     { profile, ids }          -> { stopped, unposting }  the same, for the posts he ticked
//   end-campaign   { profile, campaignId, names, confirm? }  without confirm -> { plan, stopping, connected }: what
//                  would come out of Postiz; with confirm (the account ids he saw) -> { stopped, removing, profile }:
//                  its posts stopped, those accounts unticked, then deleted from Postiz in the background (and on
//                  each tick) once its posts are out of Postiz - the result lands in settings.ended
//   backup         { profile, bufferKey?, removeKeys?, active? } -> profile   Buffer as a backup for Postiz
//                  (buffer.ts): a key pasted, the keys taken out, or "Postiz is down" switched on or off
//   views          { profile }                  -> { accounts: { [accountId]: AccountViews }, month: MonthDay[] }  how each account's
//                  videos are doing (views.ts), read from Postiz one account per tick, about once a day each
//   week           { profile, weeks? }          -> { days, today, campaigns }   the campaign tracker: a week from
//                  Monday (`weeks` on from this one), each campaign's posts by day and where they stand (tracker.ts)
//   insights       { profile }                  -> { campaigns, bestHours }   what works in each batch campaign's
//                  videos (hookInsights.ts) and when they do best (bestHours.ts)
//   best-hours     { profile, off }             -> profile    posting more at the best hours, on or off
//   headline-ideas { profile, campaignId, have } -> { headlines, costCents }   new headlines like the best
//   video-headline { profile, campaignName, words } -> { headline }   a talking video's headline from all it says,
//                  like his past headlines (videoHeadline.ts); "" when it can't - the phone uses his first line
//   read-note      { profile, note, count }     -> { plan, caption }   New post's note: when, and the captions (handNote.ts)
//   trial-reword   { profile, text, rewordings } -> { rewordings, checked, costCents }   Trial reels: a running reel's
//                  rewordings checked again, the ones that don't sound right replaced.
//   warmup-niche { profile, still }             -> { niche }      a warm-up video's niche from one frame (warmupNiche.ts)
//   warmup-read  { profile, stills }            -> { niche, headline } a dropped warm-up: its niche, and the headline over a post already done
//   trial-headlines { profile, words, have? }   -> { headlines, costCents }   Trial reels: a talking clip's
//                                                headlines, one per copy, from what he says (trialHeadlines.ts)
//   trial-read     { profile, still, hook? }    -> { read, costCents }   Trial reels: Claude reads the viral reel's
//                  words, their look and place from one still, and rewords them a word or two (trial.ts); only a
//                  login allowed Trial reels (the owner's, or one he turned it on for in People)
//                  (headlineIdeas.ts); insights also carries `trouble`, accounts whose views fell away (deadAccounts.ts)
//   motion-plan    { profile, job, words, times?, ask?, format?, storyboard?, chat? } -> { job, status: 'working' }
//                  Motion graphics: Claude's storyboard for a talking video from its words, or the storyboard
//                  changed as he asks in the chat (motion.ts), written in the background (longer than a request
//                  may last). Only the words go, never the video.
//   motion-result  { profile, job } -> { status: working | done (storyboard, reply, costCents) | failed (error) }
//   tick           { secret }                   (the scheduler; no token)
//   channels       { cutterCampaignId }         (the planner's server; no token - see bridgeAllowed)
//                  -> { profiles: [{ id, inUse, accounts }] }  which Postiz channels a campaign holds
// and GET /postiz/video/<id>.mp4?e=&s= - the video, for Postiz to fetch.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@0.128.0'
import webpush from 'npm:web-push@3.6.7'

import {
  CAPTION_SCHEMA,
  CAPTION_SYSTEM,
  captionRequest,
  finishCaption,
  finishTitle,
  normalTag,
  ACCOUNT_VOICE,
  kindText,
  type AccountVoice,
  type PostingRules,
  type PostKind,
} from './caption.ts'
import { RECHECK_SCHEMA, RECHECK_SYSTEM, acceptFix, cleanContext, cleanUnsure, costCents, recheckMessage } from './recheck.ts'
import { byteRange } from './range.ts'
import { SUMMARY_HOUR, summaryText, type DayPost } from './summary.ts'
import { GONE_MS, serverTrouble, troubleNote, type ServerPing } from './serverWatch.ts'
import { AUTO_AGAIN, accountName, againAt, baseNote, clearOfTaken, failedRefs, goodHoursEnd, missingAccounts, namesIn, notPostedNote, reconnectedAs, youtubeRetryTime, youtubeTime } from './failed.ts'
import { carryOver, cleanCaptions, cleanRepost, repostDueAt, textFor, variationNote, type AccountText } from './repost.ts'
import { FAKE_CLAUDE, FakeError, fakeCaption, fakePostiz, isFakePostiz } from './fake.ts'
import { withCover } from './cover.ts'
import { TRIAL_HEADLINES, TRIAL_HEADLINES_SCHEMA, TRIAL_HEADLINES_SYSTEM, cleanTrialHeadlines, trialHeadlinesMessage } from './trialHeadlines.ts'
import { NO_APPROVAL_FROM, approvalFor, batchChoices, batchTakers, batchInfo, batchReady, batchTrusted, freeBatchTimes, isWarmupKey, trustKey, warmupOf, warmupReady, type BatchInfo } from './batch.ts'
import { handFields } from './hand.ts'
import { laterWhileWaiting, lastTimeToday, nextSlot, normalTimes, pickTime, sessionOf, spreadDay, spreadEnd, spreadUntil, timesFor, type OtherPost, type Spread, addDays, localDate, localTime, zoned } from './slots.ts'
import { batchSpan, cleanWindow, type PostingWindow } from './window.ts'
import { planRespread, type RespreadRow } from './respread.ts'
import { MIN_AGE_DAYS as HOURS_MIN_AGE_DAYS, LOOK_BACK_DAYS as HOURS_LOOK_BACK_DAYS, hoursOn, learnHours, parseHours, type BestHours } from './bestHours.ts'
import { LOOK_BACK_DAYS as HOOKS_LOOK_BACK_DAYS, hookInsights } from './hookInsights.ts'
import { TELL_AGAIN_DAYS, USUAL_TO, deadAccounts, deadNote, userName, type DeadAccount } from './deadAccounts.ts'
import { LOOK_BACK_DAYS as ALARM_LOOK_BACK_DAYS, alarmNote, changedFormat, nextAlarms, type AlarmState, type WatchedPost } from './lowViews.ts'
import { IDEAS_SCHEMA, IDEAS_SYSTEM, cleanIdeas, ideasMessage } from './headlineIdeas.ts'
import { HEADLINE_MAX_WORDS } from './headlineWords.ts'
import { NICHE_SCHEMA, NICHE_SYSTEM, READ_SCHEMA, READ_SYSTEM, nicheFrom, readFrom } from './warmupNiche.ts'
import { NOTE_SCHEMA, NOTE_SYSTEM, cleanNote, noteMessage } from './handNote.ts'
import { MOTION_ANSWER, MOTION_SYSTEM, cleanReply, parseMotionAnswer, cleanStoryboard, fakeStoryboard, motionMessage, numberedWords, type ChatTurn, type FormatAsk, type Storyboard } from './motion.ts'
import { HEADLINE_CHOICES, VIDEO_HEADLINE_SCHEMA, VIDEO_HEADLINE_SYSTEM, cleanVideoHeadline, headlineChoices, headlineExamples, headlineProblem, pastHeadlines, videoHeadlineMessage, type PastVideo } from './videoHeadline.ts'
import { countBefore, type DayRow } from './dayRoom.ts'
import { cleanPlace, instagramPlace, type Place } from './place.ts'
import {
  TRIAL_CONFIG,
  TRIAL_ONLY_CONFIG,
  trialOnly,
  TRIAL_READ_SCHEMA,
  TRIAL_READ_SYSTEM,
  REWORD_CHECK,
  REWORD_CHECK_SCHEMA,
  REWORD_CHECK_SYSTEM,
  checkedRewordings,
  rewordCheckRequest,
  cleanRead,
  learnedLimit,
  readFromHook,
  trialAllowed,
  trialProblem,
  trialSpaces,
  withAllowed,
  withLimit,
  withNotAllowed,
  type TrialAccounts,
} from './trial.ts'
import { attachMove, summarise, type AttachMove } from './attach.ts'
import { mergeAccounts } from './accountsMerge.ts'
import { rangeStream } from './rangeStream.ts'
import { createdAround, isCreatedAround, releaseTime, sentDate } from './created.ts'
import { cleanMode, pickRecaption, recaptionMode } from './recaption.ts'
import { batchLeftNote, batchRoom, cleanLimits, firstDayWithRoom, heldNote, releasable, split, usedOn, type Limits, type PostAccount } from './limits.ts'
import { PENDING_STATUSES, channelReport, endPlan, isPending, splitStop, type EndPost, type Integration, type PendingPost } from './channels.ts'
import { VIEWS_WINDOW_DAYS, dueAt, fillPerVideo, notRead, parseCache, readViews, remember, type ViewsCache } from './views.ts'
import { POST_VIEW_AGES_H, POST_VIEW_MAX_DAYS, accountNameFor, postViewCount, postViewsDue } from './postViews.ts'
import { MONTH_DAYS, monthDays, type MonthDay, type MonthRow } from './month.ts'
import { TRACKED_STATUSES, mondayOf, trackerWeek, type TrackerRow } from './tracker.ts'
import {
  BUFFER_QUEUE,
  channelAccount,
  HAND_AHEAD_MS,
  MISSED_MS,
  createPost as createBufferPost,
  deletePost as deleteBufferPost,
  handOverPlan,
  isFull,
  listChannels,
  matchChannels,
  readPost as readBufferPost,
  roomLeft,
  type BufferChannel,
  type BufferRef,
} from './buffer.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
/** What login tokens (signed by the cutter function) and video links are
 *  checked and signed with, and what the Postiz and Anthropic keys in
 *  cutter_profile_secrets are sealed with. Each its own secret when set
 *  (`supabase secrets set CUTTER_TOKEN_SECRET=... CUTTER_SEAL_SECRET=...`;
 *  the token one on both functions), until then the service key as it always
 *  was - so this ships without signing anyone out or losing a sealed key.
 *  Setting the seal secret later means entering the Postiz and Anthropic
 *  keys again in Settings; setting the token one signs every phone out once. */
const TOKEN_SECRET = Deno.env.get('CUTTER_TOKEN_SECRET') || SERVICE_KEY
const SEAL_SECRET = Deno.env.get('CUTTER_SEAL_SECRET') || SERVICE_KEY
/** Where Postiz fetches the video from - the public address, whatever the
 *  runtime calls itself inside. */
const PUBLIC_URL = 'https://uykuoibqdxmpbbrsmyad.supabase.co/functions/v1/postiz'
const APP_URL = 'https://silence-cutter.netlify.app'
const BUCKET = 'postiz-outbox'
const POSTIZ = 'https://api.postiz.com/public/v1'
/** The current Opus (2026-11-10): the same tier as claude-opus-5, newer and
 *  cheaper - $4 and $20 a million tokens in and out, from $5 and $25
 *  (recheck.ts PRICE_PER_MTOK). Every request here sets its effort (this
 *  model's own default is medium) and none sends a thinking switch or a
 *  forced tool choice, which it turns down. */
const MODEL = 'claude-opus-5-5'

/** Small enough that a dropped connection costs one part, not the video. */
const PART_BYTES = 8 * 1024 * 1024
const MAX_BYTES = 2 * 1024 * 1024 * 1024
/** Tries before a post that keeps failing on its own is left for him. */
const MAX_ATTEMPTS = 6
/** On a post while its video is being put into Postiz (schedule). Written as
 *  the try is counted, replaced by whatever the run ends with - so a post
 *  still saying it was stopped mid-upload: the platform ended the run before
 *  the video was in. */
const UPLOADING = 'Putting the video into Postiz.'
/** After MAX_ATTEMPTS quick tries, how many half-hourly ones an approved post
 *  gets for a passing problem before it comes back to him: about a day. */
const LATER_GIVE_UP = MAX_ATTEMPTS + 48
const MINUTE = 60_000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, HEAD, OPTIONS',
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** A failure worth saying in plain words; `later` means try again by itself. */
class Problem extends Error {
  later: boolean
  status: number
  constructor(message: string, later = false, status = 400) {
    super(message)
    this.later = later
    this.status = status
  }
}

/** Postiz itself failing - down, refusing, unreachable: where a Buffer
 *  backup takes over (buffer.ts). */
class PostizProblem extends Problem {}

/** Not asked of Postiz at all: this hour's share of its requests is used, or
 *  it said "too many" a moment ago (postizAllowance). Waiting it out is no
 *  failed try - it never counts towards giving up on a post. */
class PostizWait extends PostizProblem {
  /** When Postiz can be asked again. */
  until: number
  /** Only batch videos' share used up: his own posts can still go. */
  batchOnly: boolean
  constructor(until: number, batchOnly = false) {
    super('Postiz says too many requests right now.', true, 429)
    this.until = until
    this.batchOnly = batchOnly
  }
}

// --- The shared login ---------------------------------------------------------
//
// The same token the cutter function hands out (supabase/functions/cutter),
// checked the same way: signed with the service key, naming the login and a
// piece of its password hash.

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

function hex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(TOKEN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

/** The oldest space: the owner's, the one login there was before links. */
let ownerSpaceId: string | null = null

/** The server couldn't check a login just now: never "signed out" for it
 *  (the cutter function's LoginCheckFailed, his report 2026-12-04). */
class LoginCheckFailed extends Error {}

/** The login a token is for; null only when the token itself is no good.
 *  Throws LoginCheckFailed when it couldn't be checked. */
async function spaceFor(token: unknown): Promise<string | null> {
  if (typeof token !== 'string' || !token.includes('.')) return null
  const [payload, signature] = token.split('.')
  let claims: { s: string; p: string; d?: string }
  const key = await hmacKey().catch(() => {
    throw new LoginCheckFailed()
  })
  try {
    const valid = await crypto.subtle.verify('HMAC', key, fromB64url(signature), encoder.encode(payload))
    if (!valid) return null
    claims = JSON.parse(decoder.decode(fromB64url(payload))) as { s: string; p: string; d?: string }
  } catch {
    return null
  }
  const { s, p, d } = claims
  const { data, error } = await db.from('cutter_spaces').select('*').eq('id', s).maybeSingle()
  if (error) throw new LoginCheckFailed()
  // A paused login can't post either (rows from before the status column are active).
  if (!data || (data.status ?? 'active') !== 'active' || !data.pass_hash.startsWith(p)) return null
  // A login made with a link: only on a phone it signed in on and still has
  // (cutter function, cutter_devices). The owner's own login isn't tied.
  if (!ownerSpaceId) {
    const owner = await db.from('cutter_spaces').select('id').order('created_at').limit(1).maybeSingle()
    if (owner.error) throw new LoginCheckFailed()
    ownerSpaceId = owner.data?.id ?? null
  }
  if (data.id === ownerSpaceId) return data.id
  if (typeof d !== 'string') return null
  const { data: device, error: deviceError } = await db.from('cutter_devices').select('removed_at').eq('space_id', data.id).eq('device_id', d).maybeSingle()
  if (deviceError) throw new LoginCheckFailed()
  return device && !device.removed_at ? data.id : null
}

/** Whether a login may use Trial reels and nothing else (trial.ts). */
async function trialOnlyFor(spaceId: string): Promise<boolean> {
  ownerSpaceId ??= (await db.from('cutter_spaces').select('id').order('created_at').limit(1).maybeSingle()).data?.id ?? null
  const { data } = await db.from('cutter_config').select('value').eq('key', TRIAL_ONLY_CONFIG).maybeSingle()
  return trialOnly(spaceId, ownerSpaceId, trialSpaces(data?.value))
}

/** Whether a login may post Trial reels (trial.ts): the owner's, or one he
 *  turned it on for in People (cutter function `trial`). */
async function trialAllowedFor(spaceId: string): Promise<boolean> {
  ownerSpaceId ??= (await db.from('cutter_spaces').select('id').order('created_at').limit(1).maybeSingle()).data?.id ?? null
  if (spaceId === ownerSpaceId) return true
  const { data } = await db.from('cutter_config').select('value').eq('key', TRIAL_CONFIG).maybeSingle()
  return trialAllowed(spaceId, ownerSpaceId, trialSpaces(data?.value))
}

// --- Keys ---------------------------------------------------------------------

async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)))
}

let sealingKey: Promise<CryptoKey> | null = null
function sealKey(): Promise<CryptoKey> {
  sealingKey ??= crypto.subtle
    .digest('SHA-256', encoder.encode(`${SEAL_SECRET}:cutter-profile-secrets`))
    .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']))
  return sealingKey
}

/** Encrypted, so the keys are unreadable in the table itself. */
async function seal(text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(), encoder.encode(text)))
  const out = new Uint8Array(iv.length + sealed.length)
  out.set(iv)
  out.set(sealed, iv.length)
  return b64url(out)
}

async function unseal(text: string): Promise<string> {
  const bytes = fromB64url(text)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await sealKey(), bytes.slice(12))
  return decoder.decode(plain)
}

async function keysFor(profileId: string): Promise<{ postiz: string; anthropic: string | null }> {
  const { data } = await db.from('cutter_profile_secrets').select('*').eq('profile_id', profileId).maybeSingle()
  if (!data) throw new Problem('Your Postiz key is missing - paste it again in Settings, Posting.')
  return { postiz: await unseal(data.postiz_key), anthropic: data.anthropic_key ? await unseal(data.anthropic_key) : null }
}

// --- Postiz -------------------------------------------------------------------

interface Account {
  id: string
  name: string
  platform: string
  profile: string
  picture: string
  disabled: boolean
  /** Postiz says it must be reconnected before it can post again. */
  refreshNeeded?: boolean
}

interface Media {
  id: string
  path: string
}

// --- Postiz's hourly allowance ---------------------------------------------------
//
// Postiz lets an account make 30 requests an hour (its docs), and counts the
// ones it turns away too. On 2026-10-26 the scheduler's reads (what went out,
// views) and its own retries, every 5 minutes, kept two accounts at "too many
// requests" for hours, while hundreds of videos waited to be put back in.
// So every request is counted here, per Postiz key, by the hour: reads may use
// only part of it, the rest is kept for putting videos in and taking them out;
// and after Postiz says "too many", nothing is asked of it until the hour is
// out - a refused question would only push that further away.

const POSTIZ_PER_HOUR = 30
/** What reads may use of the hour: the rest is for posting. */
const POSTIZ_READS = 12
/** What batch videos may use of the hour: the rest is kept for his own posts
 *  - "now I can't even post anything anymore" (2026-10-27), with a night's
 *  batch videos going in. */
const POSTIZ_BATCH = 20
type PostizNeed = 'post' | 'read' | 'batch'

/** What a post's Postiz requests count as. */
const needOf = (post: Pick<Post, 'batch'>): PostizNeed => (post.batch ? 'batch' : 'post')
interface PostizUse {
  since: number
  used: number
  busyUntil: number
}

async function keyIdOf(key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))
  return `postiz-use:${Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')}`
}

async function readUse(id: string, now: number): Promise<PostizUse> {
  const { data } = await db.from('cutter_config').select('value').eq('key', id).maybeSingle()
  let use: PostizUse = { since: now, used: 0, busyUntil: 0 }
  try {
    const saved = JSON.parse((data as { value: string } | null)?.value ?? 'null') as Partial<PostizUse> | null
    if (saved) use = { since: Number(saved.since) || now, used: Number(saved.used) || 0, busyUntil: Number(saved.busyUntil) || 0 }
  } catch {
    // Counted afresh.
  }
  return now - use.since >= 60 * MINUTE ? { since: now, used: 0, busyUntil: use.busyUntil } : use
}

async function saveUse(id: string, use: PostizUse): Promise<void> {
  await db.from('cutter_config').upsert({ key: id, value: JSON.stringify(use) }, { onConflict: 'key' })
}

/** Takes one of the hour's requests for `need`, or throws PostizWait. Should
 *  the counting itself fail, Postiz is asked anyway: posting never waits on it. */
async function postizAllowance(key: string, need: PostizNeed): Promise<{ id: string; use: PostizUse } | null> {
  try {
    const id = await keyIdOf(key)
    const now = Date.now()
    const use = await readUse(id, now)
    const busy = now < use.busyUntil
    const most = need === 'read' ? POSTIZ_READS : need === 'batch' ? POSTIZ_BATCH : POSTIZ_PER_HOUR - 2
    if (busy || use.used >= most) {
      // The tick stops asking for this login (failed sets postizBusy). Reads
      // or batch videos running out leaves his own posts their share.
      throw new PostizWait(busy ? use.busyUntil : use.since + 60 * MINUTE, !busy && need === 'batch' && use.used < POSTIZ_PER_HOUR - 2)
    }
    const spent = { ...use, used: use.used + 1 }
    await saveUse(id, spent)
    return { id, use: spent }
  } catch (error) {
    if (error instanceof PostizWait) throw error
    return null
  }
}

async function postiz<T>(key: string, method: string, path: string, body?: unknown, need: PostizNeed = 'post'): Promise<T> {
  // A login that posts through Buffer has no Postiz key: never asked.
  if (!key) throw new PostizProblem('This login posts through Buffer - Postiz is not connected.', false, 400)
  if (isFakePostiz(key)) {
    try {
      return (await fakePostiz(db, key, method, path, body)) as T
    } catch (error) {
      if (error instanceof FakeError) postizFailure(error.status, error.message)
      throw error
    }
  }
  const allowance = await postizAllowance(key, need)
  let response: Response
  try {
    response = await fetch(`${POSTIZ}${path}`, {
      method,
      headers: { Authorization: key, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5 * MINUTE),
    })
  } catch (error) {
    throw new PostizProblem(`Postiz could not be reached (${error instanceof Error ? error.message : String(error)}).`, true)
  }
  const text = await response.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (response.ok) return json as T
  if (response.status === 429 && allowance) {
    // Nothing more this hour - at least a quarter of an hour.
    const until = Math.max(Date.now() + 15 * MINUTE, allowance.use.since + 60 * MINUTE)
    await saveUse(allowance.id, { ...allowance.use, used: POSTIZ_PER_HOUR, busyUntil: until }).catch(() => {})
  }
  postizFailure(response.status, postizMessage(json) ?? text.slice(0, 300))
}

/** Until when each login's Postiz has said "too many requests" (it counts by
 *  the hour): nothing more of that login's is tried before then in this run -
 *  every try would only be turned away (tick, respreadBatches). By login: one
 *  whose hour is used up held up every other's posts too (2026-10-26). */
const postizBusy = new Map<string, number>()

/** Whether this login's Postiz is busy for this post: its batch videos wait
 *  while their share is used up, his own posts only once all of it is. */
function postizBusyFor(profileId: string, batch = true): boolean {
  const until = Math.max(postizBusy.get(profileId) ?? 0, batch ? (postizBusy.get(`${profileId}|batch`) ?? 0) : 0)
  return Date.now() < until
}

function postizFailure(status: number, said: string): never {
  if (/unsupported file type/i.test(said)) {
    throw new PostizProblem('Postiz only takes MP4 videos and this one is another format. Remove it and post it again - the app now turns it into an MP4 first.')
  }
  if (status === 401 || status === 403) {
    throw new PostizProblem("Postiz didn't accept your key - paste it again in Settings, Posting.", false, 401)
  }
  if (status === 429) throw new PostizProblem('Postiz says too many requests right now.', true, 429)
  if (status >= 500) throw new PostizProblem(`Postiz had a problem (${status}${said ? `: ${said}` : ''}).`, true, 502)
  throw new PostizProblem(`Postiz said: ${said || status}`, false, 400)
}

function postizMessage(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null
  const message = (json as { message?: unknown }).message
  if (Array.isArray(message)) return message.map(String).join('; ')
  return typeof message === 'string' ? message : null
}

async function listAccounts(key: string): Promise<Account[]> {
  const list = await postiz<Record<string, unknown>[]>(key, 'GET', '/integrations')
  return (Array.isArray(list) ? list : []).map((i) => ({
    id: String(i.id),
    name: String(i.name ?? ''),
    platform: String(i.identifier ?? ''),
    profile: String(i.profile ?? ''),
    picture: String(i.picture ?? ''),
    disabled: Boolean(i.disabled),
    ...(i.refreshNeeded === true ? { refreshNeeded: true } : {}),
  }))
}

/** Each platform's settings. Nothing is ever marked as branded or paid -
 *  his rule, whatever the campaign. */
/** What Postiz is told for one account. `place`: the Instagram place its
 *  posts are tagged with (place.ts) - kept by Postiz, which doesn't hand it
 *  to Instagram yet. */
function settingsFor(platform: string, title: string, place: Place | null = null, trial = false): Record<string, unknown> {
  switch (platform) {
    // A TikTok Business account takes TikTok's own settings, under its name.
    case 'tiktok':
    case 'tiktok-business':
      return {
        __type: platform,
        privacy_level: 'PUBLIC_TO_EVERYONE',
        duet: true,
        stitch: true,
        comment: true,
        autoAddMusic: 'no',
        brand_content_toggle: false,
        brand_organic_toggle: false,
        video_made_with_ai: false,
        content_posting_method: 'DIRECT_POST',
      }
    case 'youtube':
      return { __type: 'youtube', title, type: 'public', selfDeclaredMadeForKids: 'no', tags: [] }
    case 'instagram':
    case 'instagram-standalone':
      // A Trial loop's video: a Trial Reel, shown to non-followers only and
      // never shared to his followers ("never", his pick 2026-11-04) -
      // MANUAL leaves it a trial unless he shares it himself in Instagram.
      return {
        __type: platform,
        post_type: 'post',
        is_trial_reel: trial,
        ...(trial ? { graduation_strategy: 'MANUAL' } : {}),
        collaborators: [],
        ...(place ? { location_id: place.id } : {}),
      }
    case 'facebook':
      return { __type: 'facebook', post_type: 'post' }
    default:
      return { __type: platform }
  }
}

// --- Rows ---------------------------------------------------------------------

interface Profile {
  id: string
  space_id: string
  accounts: Account[]
  accounts_at: string | null
  settings: {
    campaigns?: Record<string, { accounts?: string[]; times?: string[]; window?: PostingWindow; instagramPlace?: Place; mostPerDay?: number }>
    /** The place every Instagram post is tagged with, unless its campaign has its own (place.ts). */
    instagramPlace?: Place
    limits?: Limits
    /** Campaigns being ended: the accounts still to delete from Postiz. */
    ending?: Record<string, EndingJob>
    /** What ending each campaign did, for its page. */
    ended?: Record<string, EndedResult>
    /** Buffer as a backup (buffer.ts): its channels as last read - never the
     *  keys, which are sealed with the Postiz key. */
    backup?: BackupSettings
    /** 'buffer': this login posts through Buffer only, no Postiz (his ask,
     *  2026-11-08: a login set up with a Buffer key instead). Its accounts are
     *  its Buffer channels (`backup.channels`, same ids); every post goes
     *  through Buffer at its time (scheduleViaBuffer). */
    via?: 'buffer'
    /** Trial reels (trial.ts): each Instagram account's daily trial limit
     *  as Instagram showed it, and the accounts it won't take trials on. */
    trial?: TrialAccounts
    /** "Change the format now" (lowViews.ts): the campaigns he watches, each
     *  with when he turned it on - only videos posted since count. */
    formatAlarm?: Record<string, string>
  }
  timezone: string
}

interface BackupSettings {
  keys: number
  channels: BufferChannel[]
  /** "Postiz is down": what Postiz holds on backed-up accounts goes through Buffer (handOver). */
  active: boolean
  checkedAt: string
  problem: string | null
}

interface EndingJob {
  accounts: string[]
  names: Record<string, string>
  at: string
  attempts?: number
}

interface EndedAccount {
  name: string
  platform: string
  profile: string
}

interface EndedResult {
  at: string
  removed: EndedAccount[]
  kept: (EndedAccount & { why: string })[]
  failed: (EndedAccount & { error: string })[]
}

interface Post {
  id: string
  profile_id: string
  client_key: string
  campaign_id: string
  campaign_name: string
  rules: PostingRules
  status: string
  parts: number
  size: number
  file_name: string | null
  transcript: string | null
  headline: string | null
  duration: number | null
  caption: string | null
  title: string | null
  slot: string | null
  post_at: string | null
  /** Its time is a place in the day's spread, not one of the campaign's own. */
  spread: Spread | null
  /** Made for the next days: never spread into today. */
  later: boolean
  /** Made by hand from New post: a finished video sent as it is, at the time
   *  he picked or straight away, never approved again and never on one of
   *  the campaign's times. */
  by_hand: boolean
  /** Approved with "post later": waits for him to tap Post. */
  ready_at: string | null
  /** What he said it is about, for its caption. */
  about: string | null
  /** Made in a batch from the Batch tab, for a day and one of its times. */
  batch: BatchInfo | null
  /** He has had the one notification for its batch. */
  batch_told: boolean
  accounts: PostAccount[]
  /** Per-account caption/title overrides, by account id. */
  captions: Record<string, AccountText> | null
  repost_of: string | null
  repost_at: string | null
  reposted_at: string | null
  media: Media | null
  postiz_ids: { postId: string; integration: string; at?: string }[] | null
  /** The accounts it went to through Buffer instead of Postiz, by account id. */
  buffer_ids: Record<string, BufferRef> | null
  release_urls: Record<string, string> | null
  /** Views by account name, read a few times after it went out (postViews.ts). */
  views: Record<string, number> | null
  views_at: string | null
  creating_at: string | null
  error: string | null
  attempts: number
  retry_at: string | null
  checked_at: string | null
  checks: number
  reminded_at: string | null
  working_at: string | null
  created_at: string
  updated_at: string
}

async function profileFor(spaceId: string, profileId: unknown): Promise<Profile> {
  if (typeof profileId !== 'string' || !/^[0-9a-f-]{36}$/.test(profileId)) throw new Problem('no-profile', false, 404)
  const { data, error } = await db.from('cutter_profiles').select('*').eq('id', profileId).eq('space_id', spaceId).maybeSingle()
  // Couldn't look: never "no profile" - the phone forgets its posting on
  // that (his report, 2026-12-04).
  if (error) throw new Problem('The server is busy for a moment. Trying again by itself.', true, 503)
  if (!data) throw new Problem('no-profile', false, 404)
  return data as Profile
}

async function profileView(profile: Profile) {
  const [{ data: secret }, { data: vapid }, bestHours] = await Promise.all([
    db.from('cutter_profile_secrets').select('anthropic_key').eq('profile_id', profile.id).maybeSingle(),
    db.from('cutter_config').select('value').eq('key', 'vapid_public').maybeSingle(),
    bestHoursFor(profile.id),
  ])
  return {
    // When its videos do best, by day and hour (bestHours.ts): the batch's
    // times come closer together then.
    bestHours,
    id: profile.id,
    accounts: profile.accounts,
    settings: profile.settings,
    timezone: profile.timezone,
    hasAnthropic: Boolean(secret?.anthropic_key),
    vapidPublic: vapid?.value ?? null,
    // Trial reels: on for the owner's login and the ones he turned it on for.
    trialReels: await trialAllowedFor(profile.space_id),
    // Trial reels and nothing else (invited that way in People).
    trialOnly: await trialOnlyFor(profile.space_id),
    // Buffer, the backup: its channels and the accounts it backs up - never the keys.
    backup: profile.settings.backup
      ? {
          keys: profile.settings.backup.keys,
          active: profile.settings.backup.active,
          problem: profile.settings.backup.problem,
          checkedAt: profile.settings.backup.checkedAt,
          channels: profile.settings.backup.channels.map((c) => ({ name: c.name || c.displayName, service: c.service })),
          matched: Object.fromEntries(Object.entries(backupFor(profile)).map(([id, c]) => [id, c.name || c.displayName])),
        }
      : null,
  }
}

/** The profile's best hours as last worked out (learnBestHours), or null. */
async function bestHoursFor(profileId: string): Promise<BestHours | null> {
  const { data } = await db.from('cutter_config').select('value').eq('key', `hours:${profileId}`).maybeSingle()
  return parseHours((data as { value: string } | null)?.value)
}

/** Once a day for each profile: when its videos do best, by day and hour,
 *  from their views (bestHours.ts). What he turned off stays off. */
async function learnBestHours(now: number): Promise<void> {
  const { data: profiles } = await db.from('cutter_profiles').select('id, timezone')
  for (const profile of (profiles ?? []) as Pick<Profile, 'id' | 'timezone'>[]) {
    const before = await bestHoursFor(profile.id)
    if (before?.at && localDate(new Date(before.at), profile.timezone) === localDate(new Date(now), profile.timezone)) continue
    const { data } = await db
      .from('cutter_posts')
      .select('campaign_id, post_at, views')
      .eq('profile_id', profile.id)
      .in('status', ['posted', 'error'])
      .not('views', 'is', null)
      .gte('post_at', new Date(now - HOURS_LOOK_BACK_DAYS * 86_400_000).toISOString())
      .lte('post_at', new Date(now - HOURS_MIN_AGE_DAYS * 86_400_000).toISOString())
      .limit(5000)
    const videos = ((data ?? []) as Pick<Post, 'campaign_id' | 'post_at' | 'views'>[]).flatMap((r) => {
      const counts = Object.values(r.views ?? {})
      return r.post_at && counts.length > 0 ? [{ campaign: r.campaign_id, at: r.post_at, views: counts.reduce((a, b) => a + b, 0) }] : []
    })
    const learnt = learnHours(videos, { now, tz: profile.timezone })
    // Too few yet: a note of today's try, so it is tried again tomorrow.
    const value: BestHours = learnt ?? { weights: before?.weights ?? [], videos: videos.length, at: new Date(now).toISOString() }
    await db.from('cutter_config').upsert({ key: `hours:${profile.id}`, value: JSON.stringify({ ...value, ...(before?.off ? { off: true } : {}) }) }, { onConflict: 'key' })
  }
}

/** Turns posting more at the best hours on or off. */
async function saveBestHours(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const before = (await bestHoursFor(profile.id)) ?? { weights: [], videos: 0, at: '' }
  const next: BestHours = { ...before, off: body.off === true }
  if (!next.off) delete next.off
  await db.from('cutter_config').upsert({ key: `hours:${profile.id}`, value: JSON.stringify(next) }, { onConflict: 'key' })
  return reply(await profileView(profile))
}

interface AccountTrouble {
  /** The day it was last worked out, his clock. */
  date: string
  accounts: DeadAccount[]
  /** When he was last told about each, by account id. */
  told: Record<string, string>
}

async function troubleFor(profileId: string): Promise<AccountTrouble | null> {
  const { data } = await db.from('cutter_config').select('value').eq('key', `dead:${profileId}`).maybeSingle()
  try {
    const v = JSON.parse((data as { value: string } | null)?.value ?? '') as AccountTrouble
    return v && Array.isArray(v.accounts) ? { ...v, told: v.told ?? {} } : null
  } catch {
    return null
  }
}

/** Once a day for each profile: accounts whose videos suddenly stopped
 *  getting views (deadAccounts.ts) - he is told about each, at most once a
 *  week, and Analytics shows them with a Pause. */
async function watchAccounts(now: number): Promise<void> {
  const { data: profiles } = await db.from('cutter_profiles').select('id, timezone')
  for (const profile of (profiles ?? []) as Pick<Profile, 'id' | 'timezone'>[]) {
    const today = localDate(new Date(now), profile.timezone)
    const before = await troubleFor(profile.id)
    if (before?.date === today) continue
    const { data } = await db
      .from('cutter_posts')
      .select('post_at, accounts, views')
      .eq('profile_id', profile.id)
      .in('status', ['posted', 'error'])
      .not('views', 'is', null)
      .gte('post_at', new Date(now - (USUAL_TO + 1) * 86_400_000).toISOString())
      .limit(10000)
    const accounts = deadAccounts((data ?? []) as Parameters<typeof deadAccounts>[0], now)
    const told = { ...(before?.told ?? {}) }
    const fresh = accounts.filter((a) => !told[a.id] || now - Date.parse(told[a.id]) > TELL_AGAIN_DAYS * 86_400_000)
    for (const a of fresh) told[a.id] = new Date(now).toISOString()
    await db.from('cutter_config').upsert({ key: `dead:${profile.id}`, value: JSON.stringify({ date: today, accounts, told }) }, { onConflict: 'key' })
    for (const a of fresh) await notify(profile.id, { ...deadNote(a), tag: `dead-${a.id}` })
  }
}

/** The accounts told to change their format (lowViews.ts), as last worked out. */
async function alarmsFor(profileId: string): Promise<AlarmState> {
  const { data } = await db.from('cutter_config').select('value').eq('key', `lowviews:${profileId}`).maybeSingle()
  try {
    const v = JSON.parse((data as { value: string } | null)?.value ?? '') as AlarmState
    return { alarms: Array.isArray(v?.alarms) ? v.alarms : [], judged: v?.judged && typeof v.judged === 'object' ? v.judged : {} }
  } catch {
    return { alarms: [], judged: {} }
  }
}

const saveAlarms = (profileId: string, state: AlarmState) =>
  db.from('cutter_config').upsert({ key: `lowviews:${profileId}`, value: JSON.stringify(state) }, { onConflict: 'key' })

/** Each tick: videos of the campaigns he watches whose views have been read
 *  since - one under 1k a day in tells him to change the format, at once
 *  (lowViews.ts). Only profiles watching a campaign are read. */
async function watchFormats(now: number): Promise<void> {
  const { data: profiles } = await db.from('cutter_profiles').select('id, settings')
  for (const profile of (profiles ?? []) as Pick<Profile, 'id' | 'settings'>[]) {
    const watched = profile.settings?.formatAlarm ?? {}
    const ids = Object.keys(watched)
    if (ids.length === 0) continue
    const { data } = await db
      .from('cutter_posts')
      .select('id, campaign_id, campaign_name, headline, post_at, views_at, accounts, views')
      .eq('profile_id', profile.id)
      .in('campaign_id', ids)
      .in('status', ['posted', 'error'])
      .not('views', 'is', null)
      .gte('post_at', new Date(now - ALARM_LOOK_BACK_DAYS * 86_400_000).toISOString())
      .limit(5000)
    const before = await alarmsFor(profile.id)
    const { state, fresh } = nextAlarms(before, (data ?? []) as WatchedPost[], watched, now)
    if (JSON.stringify(state) !== JSON.stringify(before)) await saveAlarms(profile.id, state)
    if (fresh.length > 0) await notify(profile.id, { ...alarmNote(fresh), tag: `format-${now}`, url: '/campaign.html#analytics' })
  }
}

/** A campaign watched for "Change the format now", or not any more. */
async function setFormatAlarm(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const formatAlarm = { ...(profile.settings.formatAlarm ?? {}) }
  if (body.on === true) formatAlarm[campaignId] ??= new Date().toISOString()
  else delete formatAlarm[campaignId]
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ settings: { ...profile.settings, formatAlarm }, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return reply(await profileView(data as Profile))
}

/** He changed the format on these accounts: their alarms go. */
async function formatChanged(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const known = new Set(profile.accounts.map((a) => a.id))
  const ids = (Array.isArray(body.accountIds) ? body.accountIds : []).filter((a): a is string => typeof a === 'string' && known.has(a))
  const state = changedFormat(await alarmsFor(profile.id), ids)
  await saveAlarms(profile.id, state)
  return reply({ formatAlarms: state.alarms })
}

/** New headlines in the style of the campaign's best, for him to pick from
 *  (headlineIdeas.ts). `have`: the batch's headlines now. */
async function headlineIdeas(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId.slice(0, 200) : ''
  if (!campaignId) throw new Problem('Which campaign?')
  const have = (Array.isArray(body.have) ? body.have : [])
    .filter((h): h is string => typeof h === 'string' && h.trim() !== '')
    .slice(0, 200)
    .map((h) => h.trim().slice(0, 200))
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  const now = Date.now()
  const { data } = await db
    .from('cutter_posts')
    .select('campaign_id, campaign_name, headline, file_name, batch, views, post_at')
    .eq('profile_id', profile.id)
    .eq('campaign_id', campaignId)
    .in('status', ['posted', 'error'])
    .not('batch', 'is', null)
    .not('views', 'is', null)
    .gte('post_at', new Date(now - HOOKS_LOOK_BACK_DAYS * 86_400_000).toISOString())
    .limit(5000)
  const hooks = hookInsights((data ?? []) as Parameters<typeof hookInsights>[0], now)[0]
  const scored = (hooks?.rows.headline ?? []).filter((r) => r.key !== 'formula').map((r) => ({ text: r.label, views: r.views, videos: r.videos }))
  if (scored.length === 0 && have.length === 0) throw new Problem('Write a headline or two first - new ones are written in their style.')
  if (keys.anthropic === FAKE_CLAUDE) return reply({ headlines: cleanIdeas({ headlines: ['A fake idea', 'Another fake idea'] }, have), costCents: 0 })
  const name = typeof body.campaignName === 'string' ? body.campaignName : (hooks?.name ?? '')
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: 2 * MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 4000,
    system: IDEAS_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: IDEAS_SCHEMA } },
    messages: [{ role: 'user', content: ideasMessage(name, scored, have) }],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const message = response as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = null
  }
  const headlines = cleanIdeas(parsed, have)
  const cost = costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0)
  if (headlines.length === 0) return reply({ headlines, costCents: cost, error: "Claude's ideas were all ones you have already. Try again." })
  return reply({ headlines, costCents: cost })
}

/** Trial reels: the viral reel's words read from one still - their look,
 *  their place and a dozen rewordings of a word or two (trial.ts). The still
 *  is the only thing of the video that leaves the phone (his OK, 2026-11-04).
 *  `hook`: the words he typed, when he typed them - then only reworded. */
/** A warm-up video's niche from one frame of it (warmupNiche.ts): null when
 *  there is no key or Claude couldn't tell - he picks it with a tap. */
async function warmupNiche(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const still = typeof body.still === 'string' && /^[A-Za-z0-9+/=]+$/.test(body.still) && body.still.length < 2_000_000 ? body.still : ''
  if (!still) throw new Problem('No frame of the video came.')
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) return reply({ niche: null })
  if (keys.anthropic === FAKE_CLAUDE) return reply({ niche: 'ai' })
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 1, timeout: MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 1000,
    system: NICHE_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: NICHE_SCHEMA } },
    messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: still } }, { type: 'text', text: 'Which niche is this video?' }] }],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const said = (response as { content: { type: string; text?: string }[] }).content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = null
  }
  return reply({ niche: nicheFrom(parsed) })
}

/** A dropped warm-up video read from its stills (warmupNiche.readFrom): its
 *  niche, and the headline over it when it is a post already done. Nulls
 *  without a key - he picks the niche and says what it is with a tap. */
async function warmupRead(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const stills = (Array.isArray(body.stills) ? body.stills : [])
    .filter((s): s is string => typeof s === 'string' && /^[A-Za-z0-9+/=]+$/.test(s) && s.length < 2_000_000)
    .slice(0, 3)
  if (stills.length === 0) throw new Problem('No frame of the video came.')
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) return reply({ niche: null, headline: null })
  if (keys.anthropic === FAKE_CLAUDE) return reply({ niche: 'ai', headline: null })
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 1, timeout: MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 1500,
    system: READ_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: READ_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          ...stills.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
          { type: 'text', text: 'Which niche is this video, and what headline was added over it?' },
        ],
      },
    ],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const said = (response as { content: { type: string; text?: string }[] }).content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = null
  }
  return reply(readFrom(parsed))
}

async function trialRead(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  if (!(await trialAllowedFor(profile.space_id))) throw new Problem('Trial reels are not turned on for this login.', false, 403)
  const still = typeof body.still === 'string' && /^[A-Za-z0-9+/=]+$/.test(body.still) && body.still.length < 4_000_000 ? body.still : ''
  const hook = typeof body.hook === 'string' ? body.hook.trim().slice(0, 300) : ''
  if (!still && !hook) throw new Problem('Pick the viral reel first.')
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) {
    // No key: his own words, as they are - no rewordings.
    if (hook) return reply({ read: readFromHook(hook), costCents: 0 })
    throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting, or type the hook.')
  }
  if (keys.anthropic === FAKE_CLAUDE) {
    return reply({ read: cleanRead({ text: hook || 'A fake hook', style: 'outline', outlineColor: '#000000', size: 'medium', x: 0.5, y: 0.3, rewordings: ['A fake one', 'Another fake one'] }), costCents: 0 })
  }
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: 2 * MINUTE })
  const ask = hook
    ? `The words on this video are, exactly: "${hook}". Use them as the text; describe their look and place from the still, and reword them.`
    : 'Read the words on this video.'
  const request = {
    model: MODEL,
    max_tokens: 4000,
    system: TRIAL_READ_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: TRIAL_READ_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          ...(still ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: still } }] : []),
          { type: 'text', text: ask },
        ],
      },
    ],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const message = response as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = null
  }
  const read = cleanRead(parsed)
  let cost = costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0)
  if (!read || !read.text) {
    if (hook) return reply({ read: readFromHook(hook), costCents: cost })
    return reply({ read: null, costCents: cost, error: "Claude couldn't find words on the reel. Type the hook instead." })
  }
  const text = hook || read.text
  // Every rewording read again, and the ones that don't sound right replaced.
  const checked = await checkRewordings(client, text, read.rewordings).catch(() => null)
  if (checked) cost += checked.cost
  return reply({ read: { ...read, text, rewordings: checked?.rewordings ?? read.rewordings, ...(checked ? { checked: REWORD_CHECK } : {}) }, costCents: cost })
}

/** Claude reads each rewording of a trial hook again and keeps only those a
 *  native speaker would say, writing new ones for the rest (his ask,
 *  2026-11-06: "I promise you this is the most starving I've ever been ...
 *  literally makes no sense"). */
async function checkRewordings(client: Anthropic, text: string, rewordings: string[]): Promise<{ rewordings: string[]; cost: number }> {
  if (rewordings.length === 0) return { rewordings, cost: 0 }
  const request = {
    model: MODEL,
    max_tokens: 3000,
    system: REWORD_CHECK_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: REWORD_CHECK_SCHEMA } },
    messages: [{ role: 'user', content: rewordCheckRequest(text, rewordings) }],
  }
  const response = await client.beta.messages.create(request as never).catch(anthropicProblem)
  const message = response as unknown as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    throw new Problem("Claude's check of the rewordings couldn't be read.", true)
  }
  return { rewordings: checkedRewordings(text, rewordings, parsed), cost: costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0) }
}

/** A running reel's rewordings checked again (REWORD_CHECK), for a reel
 *  started before the check existed: the good ones and their replacements. */
async function trialReword(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  if (!(await trialAllowedFor(profile.space_id))) throw new Problem('Trial reels are not turned on for this login.', false, 403)
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 300) : ''
  const rewordings = (Array.isArray(body.rewordings) ? body.rewordings : [])
    .filter((r): r is string => typeof r === 'string')
    .map((r) => r.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 30)
  if (!text) throw new Problem('Which hook?')
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  if (keys.anthropic === FAKE_CLAUDE) return reply({ rewordings, checked: REWORD_CHECK, costCents: 0 })
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: 2 * MINUTE })
  const checked = await checkRewordings(client, text, rewordings)
  return reply({ rewordings: checked.rewordings, checked: REWORD_CHECK, costCents: checked.cost })
}

/** A talking Trial reel's headlines: Claude writes them from what he says,
 *  in the style of his best past ones (trialHeadlines.ts). */
async function trialHeadlines(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  if (!(await trialAllowedFor(profile.space_id))) throw new Problem('Trial reels are not turned on for this login.', false, 403)
  const words = typeof body.words === 'string' ? body.words.trim().slice(0, 6000) : ''
  const have = (Array.isArray(body.have) ? body.have : [])
    .filter((h): h is string => typeof h === 'string')
    .map((h) => h.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 60)
  if (words.split(/\s+/).length < 3) throw new Problem('Not enough words were heard in this clip to write headlines from.')
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  if (keys.anthropic === FAKE_CLAUDE) return reply({ headlines: Array.from({ length: TRIAL_HEADLINES }, (_, i) => `Fake headline ${i + 1 + have.length}`), costCents: 0 })
  const { data } = await db
    .from('cutter_posts')
    .select('headline, views')
    .eq('profile_id', profile.id)
    .not('headline', 'is', null)
    .neq('headline', '')
    .order('created_at', { ascending: false })
    .limit(400)
  const past = pastHeadlines(
    ((data ?? []) as Pick<Post, 'headline' | 'views'>[]).map((r) => {
      const counts = Object.values(r.views ?? {}).filter((n) => typeof n === 'number')
      return { headline: r.headline, views: counts.length > 0 ? counts.reduce((x, y) => x + y, 0) : null }
    }),
  )
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: 2 * MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 4000,
    system: TRIAL_HEADLINES_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: TRIAL_HEADLINES_SCHEMA } },
    messages: [{ role: 'user', content: trialHeadlinesMessage(words, TRIAL_HEADLINES, past, have) }],
  }
  const response = await client.beta.messages.create(request as never).catch(anthropicProblem)
  const message = response as unknown as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    throw new Problem("Claude's headlines couldn't be read. Try again.", true)
  }
  return reply({ headlines: cleanTrialHeadlines(parsed, have), costCents: costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0) })
}

/** What a trial reel's refusal teaches (trial.ts trialProblem): Instagram's
 *  daily trial limit on that account - the trials that went out there in the
 *  24 hours before - or that the account can't post trials. Kept on the
 *  profile for the phone's Trial loop; he hears of each once. A trial that
 *  went out clears "can't post trials". Returns the note for the post, or
 *  null when the refusal was something else. */
async function learnFromTrial(profileId: string, post: Post, errored: (PostizPost & { error?: string | null })[], published: PostizPost[]): Promise<string | null> {
  if (!post.batch?.trial) return null
  let note: string | null = null
  const nowIso = new Date().toISOString()
  for (const p of published) {
    const id = p.integration?.id
    if (!id) continue
    const { data } = await db.from('cutter_profiles').select('settings').eq('id', profileId).single()
    if ((data as Pick<Profile, 'settings'> | null)?.settings?.trial?.notAllowed?.[id]) {
      await patchSettings(profileId, (s) => ({ ...s, trial: withAllowed(s.trial, id) }))
    }
  }
  for (const p of errored) {
    const id = p.integration?.id
    const problem = trialProblem(p.error)
    if (!id || !problem) continue
    const account = post.accounts.find((a) => a.id === id)
    const name = account?.name ?? p.integration?.name ?? 'this account'
    if (problem === 'limit') {
      const { count } = await db
        .from('cutter_posts')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId)
        .eq('status', 'posted')
        .eq('batch->>trial', 'true')
        .gte('post_at', new Date(Date.parse(post.post_at ?? nowIso) - 24 * 60 * MINUTE).toISOString())
        .contains('accounts', JSON.stringify([{ id }]))
      const perDay = learnedLimit(count ?? 0)
      const before = (await db.from('cutter_profiles').select('settings').eq('id', profileId).single()).data as Pick<Profile, 'settings'> | null
      const had = before?.settings?.trial?.limits?.[id]?.perDay
      const saved = await patchSettings(profileId, (s) => ({ ...s, trial: withLimit(s.trial, id, perDay, nowIso) }))
      const now = saved.settings.trial?.limits?.[id]?.perDay ?? perDay
      note = `Instagram takes ${now} trial reel${now === 1 ? '' : 's'} a day on ${name} - this one was over it, so it didn't go out. The Trial loop now makes at most ${now} a day.`
      if (had !== now) await notify(profileId, { title: `Trial reels: ${now} a day on ${name}`, body: note, tag: `trial-limit-${id}` })
    } else {
      const before = (await db.from('cutter_profiles').select('settings').eq('id', profileId).single()).data as Pick<Profile, 'settings'> | null
      await patchSettings(profileId, (s) => ({ ...s, trial: withNotAllowed(s.trial, id, nowIso) }))
      note = `Instagram doesn't let ${name} post trial reels yet (a public professional account with enough followers, allowed in recommendations - check Settings, Account status in Instagram). The Trial loop is paused for it.`
      if (!before?.settings?.trial?.notAllowed?.[id]) await notify(profileId, { title: `Trial reels: ${name} can't post them`, body: note, tag: `trial-no-${id}` })
    }
  }
  return note
}

/** New post's note read for when the videos go out and what the captions
 *  say (handNote.ts). */
async function readNote(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 2000) : ''
  const count = Math.max(1, Math.min(200, Math.round(Number(body.count) || 1)))
  const today = localDate(new Date(), profile.timezone)
  if (!note) return reply({ plan: null, caption: '' })
  const keys = await keysFor(profile.id)
  if (!keys.anthropic || keys.anthropic === FAKE_CLAUDE) return reply({ plan: null, caption: note })
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: profile.timezone, weekday: 'long' }).format(new Date())
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 1500,
    system: NOTE_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: NOTE_SCHEMA } },
    messages: [{ role: 'user', content: noteMessage(note, today, weekday, count) }],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const said = (response as { content: { type: string; text?: string }[] }).content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: unknown = null
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = null
  }
  return reply(cleanNote(parsed, note, today))
}

/** Motion graphics: the storyboard for a talking video, written by Claude
 *  from its words - or, with `storyboard` and `chat`, changed as he asks in
 *  his last message (motion.ts). Only his words come here, never the video.
 *
 *  Answered at once with a job: Claude takes longer than the 150 s Supabase
 *  gives one request (a 504 on his first try, 2026-11-07), so it works in the
 *  background and the phone asks `motion-result` every few seconds. The
 *  phone names the job, so asking twice starts one. */
async function motionPlan(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const words = (Array.isArray(body.words) ? body.words : [])
    .slice(0, 3000)
    .map((w) => (typeof w === 'string' ? w.slice(0, 40) : ''))
  if (words.filter((w) => w.trim()).length < 3) throw new Problem('There are too few words in this video to put graphics on.')
  const times = (Array.isArray(body.times) ? body.times : []).slice(0, 3000).map((t) => (typeof t === 'number' && Number.isFinite(t) ? t : NaN))
  const ask = typeof body.ask === 'string' ? body.ask.slice(0, 600) : ''
  // The old Format 2 ("words") is gone; a phone that still asks for it gets glass.
  const format: FormatAsk = body.format === 'board' || body.format === 'glass' ? body.format : body.format === 'words' ? 'glass' : 'auto'
  const current = body.storyboard ? cleanStoryboard(body.storyboard, words.length) : null
  const chat: ChatTurn[] = (Array.isArray(body.chat) ? body.chat : [])
    .filter((t): t is { from: string; text: string } => Boolean(t) && typeof t === 'object' && typeof (t as { text?: unknown }).text === 'string')
    .slice(-12)
    .map((t): ChatTurn => ({ from: t.from === 'claude' ? 'claude' : 'him', text: t.text.slice(0, 600) }))
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  const job = typeof body.job === 'string' && /^[\w-]{6,80}$/.test(body.job) ? body.job : crypto.randomUUID()
  const key = motionKey(profile, job)
  const had = await readMotionJob(key)
  if (had) return reply(motionView(job, had))
  if (keys.anthropic === FAKE_CLAUDE) {
    await writeMotionJob(key, { status: 'done', at: Date.now(), storyboard: fakeStoryboard(words.length, format), reply: current ? 'A fake change.' : '', costCents: 0 })
    return reply({ job, status: 'working' })
  }
  await writeMotionJob(key, { status: 'working', at: Date.now() })
  later(
    planWithClaude(keys.anthropic, words, times, ask, current, chat, format)
      .then((done) => writeMotionJob(key, { status: 'done', at: Date.now(), ...done }))
      .catch((error) =>
        writeMotionJob(key, {
          status: 'failed',
          at: Date.now(),
          error: error instanceof Problem ? error.message : `Claude could not plan it (${error instanceof Error ? error.message : String(error)}).`,
        }),
      ),
  )
  return reply({ job, status: 'working' })
}

/** Where a motion graphics job keeps its answer until the phone reads it. */
const motionKey = (profile: Profile, job: string) => `motion:${profile.id}:${job}`

/** Past this, a job still "working" was stopped by the server's own time
 *  limit: said so rather than waited on for ever. */
const MOTION_GIVE_UP_MS = 7 * MINUTE

interface MotionJob {
  status: 'working' | 'done' | 'failed'
  at: number
  storyboard?: Storyboard
  reply?: string
  costCents?: number
  error?: string
}

async function readMotionJob(key: string): Promise<MotionJob | null> {
  const { data } = await db.from('cutter_config').select('value').eq('key', key).maybeSingle()
  try {
    return data ? (JSON.parse((data as { value: string }).value) as MotionJob) : null
  } catch {
    return null
  }
}

async function writeMotionJob(key: string, job: MotionJob): Promise<void> {
  await db.from('cutter_config').upsert({ key, value: JSON.stringify(job) }, { onConflict: 'key' })
}

function motionView(job: string, row: MotionJob): Record<string, unknown> {
  if (row.status === 'working' && Date.now() - row.at > MOTION_GIVE_UP_MS) {
    return { job, status: 'failed', error: 'Claude took too long and the server stopped it. Try again - a shorter line of what you want can help.' }
  }
  return { job, ...row }
}

/** How a motion graphics job is getting on: working, or its storyboard, or
 *  why it failed. Read once done: the row is let go. */
async function motionResult(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const job = typeof body.job === 'string' && /^[\w-]{6,80}$/.test(body.job) ? body.job : ''
  if (!job) throw new Problem('Which plan? Try again.')
  const key = motionKey(profile, job)
  const row = await readMotionJob(key)
  if (!row) return reply({ job, status: 'failed', error: 'That plan is gone from the server. Try again.' })
  const view = motionView(job, row)
  if (view.status !== 'working') await db.from('cutter_config').delete().eq('key', key)
  return reply(view)
}

/** Claude writes (or changes) the storyboard. Low effort: picking and
 *  filling parts from the words is quick work, and it has to fit well inside
 *  the server's time limit. */
async function planWithClaude(
  apiKey: string,
  words: string[],
  times: number[],
  ask: string,
  current: Storyboard | null,
  chat: ChatTurn[],
  format: FormatAsk,
): Promise<{ storyboard: Storyboard; reply: string; costCents: number }> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 4 * MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 12000,
    system: [{ type: 'text', text: `${MOTION_SYSTEM}\n\n${MOTION_ANSWER}`, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: motionMessage(numberedWords(words, times), ask, current, chat, format) }],
  }
  let response
  try {
    response = await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const message = response as { content: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  const parsed = parseMotionAnswer(said)
  const storyboard = cleanStoryboard(parsed, words.length)
  const cost = costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0)
  if (storyboard.scenes.length === 0 && !storyboard.hook && (storyboard.emphasis ?? []).length === 0) {
    throw new Problem(current ? "Claude's change didn't come back usable - try saying it another way." : "Claude couldn't plan graphics for this video - try again.")
  }
  return { storyboard, reply: cleanReply(parsed), costCents: cost }
}

/** A talking video's headline from all he says in it, the way he turned his
 *  past talking videos into headlines (videoHeadline.ts). */
async function videoHeadline(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const words = typeof body.words === 'string' ? body.words.trim().slice(0, 6000) : ''
  const campaign = typeof body.campaignName === 'string' ? body.campaignName.slice(0, 120) : ''
  if (words.split(/\s+/).length < 3) return reply({ headline: '' })
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) return reply({ headline: '' })
  if (keys.anthropic === FAKE_CLAUDE) return reply({ headline: 'A fake headline about this video' })
  // His own talking videos that went out (or will), with what he said in
  // each: never a batch's formula hook, never a rejected try (his report
  // 2026-12-15, "too long or too corny").
  const { data } = await db
    .from('cutter_posts')
    .select('headline, transcript, campaign_name, views')
    .eq('profile_id', profile.id)
    .is('batch', null)
    .in('status', ['posted', 'scheduled'])
    .not('headline', 'is', null)
    .neq('headline', '')
    .not('transcript', 'is', null)
    .order('created_at', { ascending: false })
    .limit(300)
  const past = headlineExamples((data ?? []) as PastVideo[], campaign)
  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 1, timeout: MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 1500,
    system: VIDEO_HEADLINE_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: VIDEO_HEADLINE_SCHEMA } },
    messages: [{ role: 'user', content: videoHeadlineMessage(words, campaign, past) }],
  }
  const ask = async (messages: { role: 'user' | 'assistant'; content: string }[]): Promise<{ said: string; parsed: unknown }> => {
    const asked = { ...request, messages }
    let response
    try {
      response = await client.beta.messages.create({ ...asked, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never)
    } catch (error) {
      if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
        response = await client.beta.messages.create(asked as never).catch(anthropicProblem)
      } else anthropicProblem(error)
    }
    const said = (response as { content: { type: string; text?: string }[] }).content
      .filter((b) => b.type === 'text')
      .map((b) => b.text ?? '')
      .join('')
    try {
      return { said, parsed: JSON.parse(said) }
    } catch {
      return { said, parsed: null }
    }
  }
  const first = await ask(request.messages as { role: 'user'; content: string }[])
  const headline = cleanVideoHeadline(first.parsed)
  if (headline) return reply({ headline })
  // None usable - each too long (more than six words, his rule 2026-12-15) or
  // corny (headlineStyle.ts): asked once more, never cut short or edited - the
  // phone would fall back to his first line.
  const wrote = headlineChoices(first.parsed).filter((h) => h.trim())
  if (wrote.length === 0) return reply({ headline: '' })
  const again = await ask([
    ...(request.messages as { role: 'user'; content: string }[]),
    { role: 'assistant', content: first.said },
    {
      role: 'user',
      content: `None of those can be used: ${wrote.map((h) => headlineProblem(h) ?? `"${h}"`).join('; ')}. Write ${HEADLINE_CHOICES} again, each at most ${HEADLINE_MAX_WORDS} words and none of the words to avoid, same JSON.`,
    },
  ]).catch(() => ({ said: '', parsed: null }))
  return reply({ headline: cleanVideoHeadline(again.parsed) })
}

/** What works in each batch campaign's videos (hookInsights.ts). */
async function insights(profile: Profile): Promise<Response> {
  const now = Date.now()
  const { data, error } = await db
    .from('cutter_posts')
    .select('campaign_id, campaign_name, headline, file_name, batch, views, post_at')
    .eq('profile_id', profile.id)
    .in('status', ['posted', 'error'])
    .not('batch', 'is', null)
    .not('views', 'is', null)
    .gte('post_at', new Date(now - HOOKS_LOOK_BACK_DAYS * 86_400_000).toISOString())
    .limit(10000)
  if (error) throw new Problem('The numbers could not be read. Try again.', true, 500)
  const [bestHours, trouble, alarms, campaignDates] = await Promise.all([bestHoursFor(profile.id), troubleFor(profile.id), alarmsFor(profile.id), campaignDatesFor(profile)])
  return reply({
    campaigns: hookInsights((data ?? []) as Parameters<typeof hookInsights>[0], now),
    bestHours,
    trouble: trouble?.accounts ?? [],
    formatAlarms: alarms.alarms,
    campaignDates,
  })
}

/** Each campaign that posts through this profile: when its first video came
 *  in (for the phone to list campaigns newest first - one made before they
 *  carried their own date) and when its last one went out or is set to go
 *  (for "Still posting for it?"). Two one-row reads a campaign. */
async function campaignDatesFor(profile: Profile): Promise<Record<string, { first: string | null; last: string | null }>> {
  const ids = Object.keys(profile.settings.campaigns ?? {}).filter((id) => id.length <= 200)
  const one = async (id: string) => {
    const [first, last] = await Promise.all([
      db.from('cutter_posts').select('created_at').eq('profile_id', profile.id).eq('campaign_id', id).order('created_at', { ascending: true }).limit(1).maybeSingle(),
      db
        .from('cutter_posts')
        .select('post_at')
        .eq('profile_id', profile.id)
        .eq('campaign_id', id)
        .in('status', ['posted', 'scheduled', 'approved', 'waiting', 'writing', 'uploading', 'error'])
        .not('post_at', 'is', null)
        .order('post_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    return [id, { first: (first.data as { created_at: string } | null)?.created_at ?? null, last: (last.data as { post_at: string } | null)?.post_at ?? null }] as const
  }
  return Object.fromEntries(await Promise.all(ids.slice(0, 100).map(one)))
}

/** Like update, but only while the post is still in `status` - null when it
 *  moved on meanwhile (he stopped it, took it back). */
async function updateIf(id: string, status: Post['status'], fields: Partial<Post>): Promise<Post | null> {
  const { data, error } = await db
    .from('cutter_posts')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', status)
    .select('*')
    .maybeSingle()
  if (error) throw new Problem(`The post could not be saved (${error.message}).`, true)
  return (data as Post | null) ?? null
}

async function update(id: string, fields: Partial<Post>): Promise<Post> {
  const { data, error } = await db
    .from('cutter_posts')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error || !data) throw new Problem(`The post could not be saved (${error?.message ?? 'gone'}).`, true)
  return data as Post
}

/** What the phone is shown: never the keys, never the parts. */
function postView(post: Post) {
  return {
    id: post.id,
    key: post.client_key,
    campaignId: post.campaign_id,
    campaignName: post.campaign_name,
    approval: post.rules.approval,
    captionBy: post.rules.caption,
    remind: post.rules.remind,
    status: post.status,
    fileName: post.file_name,
    headline: post.headline,
    caption: post.caption,
    title: post.title,
    captions: post.captions ?? {},
    repost: post.repost_of !== null,
    // Told to repost it in the last few days: show "Time to repost".
    repostDue: Boolean(post.reposted_at && post.status === 'posted' && Date.now() - new Date(post.reposted_at).getTime() < 3 * 24 * 60 * 60 * 1000),
    postAt: post.post_at,
    accounts: post.accounts,
    videoUrl: post.media?.path ?? null,
    links: post.release_urls ?? {},
    /** The account ids it went to through Buffer instead of Postiz. */
    viaBuffer: Object.keys(post.buffer_ids ?? {}),
    error: post.error,
    retryAt: post.retry_at,
    createdAt: post.created_at,
    duration: post.duration,
    byHand: post.by_hand,
    ready: Boolean(post.ready_at),
    batch: post.batch
      ? { id: post.batch.id, date: post.batch.date, time: post.batch.time, size: post.batch.size, ...(post.batch.look ? { look: post.batch.look } : {}), ...(post.batch.disliked ? { disliked: true } : {}), ...(post.batch.trial ? { trial: true } : {}), ...(post.batch.source ? { source: post.batch.source } : {}), ...(post.batch.format ? { format: post.batch.format } : {}) }
      : null,
    ...(post.views ? { views: post.views } : {}),
  }
}

// --- Profiles -------------------------------------------------------------------

async function connect(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const postizKey = typeof body.postizKey === 'string' ? body.postizKey.trim() : ''
  const anthropicKey = typeof body.anthropicKey === 'string' ? body.anthropicKey.trim() : ''
  const timezone =
    typeof body.timezone === 'string' && body.timezone.length < 64 && isTimezone(body.timezone) ? body.timezone : 'America/Toronto'
  const bufferKey = typeof body.bufferKey === 'string' ? body.bufferKey.trim() : ''
  if (!postizKey && bufferKey) return await connectBuffer(spaceId, bufferKey, anthropicKey, timezone)
  if (!postizKey) throw new Problem('Paste your Postiz or your Buffer API key.')
  let accounts: Account[]
  try {
    accounts = await listAccounts(postizKey)
  } catch (error) {
    if (error instanceof Problem && error.status === 401) {
      throw new Problem("That Postiz key didn't work. In Postiz, open Settings, then Public API, and copy the key again.")
    }
    throw error
  }
  if (anthropicKey) await checkAnthropicKey(anthropicKey)

  const keyHash = await sha256(postizKey)
  const { data: existing } = await db.from('cutter_profiles').select('*').eq('space_id', spaceId).eq('key_hash', keyHash).maybeSingle()
  let profile = existing as Profile | null
  const now = new Date().toISOString()
  if (profile) {
    const { data } = await db
      .from('cutter_profiles')
      .update({ accounts, accounts_at: now, timezone, updated_at: now })
      .eq('id', profile.id)
      .select('*')
      .single()
    profile = data as Profile
  } else {
    if (!anthropicKey) throw new Problem('Paste your Anthropic API key too - Claude writes the captions with it.')
    const { data, error } = await db
      .from('cutter_profiles')
      .insert({ space_id: spaceId, key_hash: keyHash, accounts, accounts_at: now, timezone })
      .select('*')
      .single()
    if (error || !data) throw new Problem('Your posting could not be set up. Try again.', true, 500)
    profile = data as Profile
  }
  const { data: secret } = await db.from('cutter_profile_secrets').select('anthropic_key').eq('profile_id', profile.id).maybeSingle()
  if (!anthropicKey && !secret?.anthropic_key) {
    throw new Problem('Paste your Anthropic API key too - Claude writes the captions with it.')
  }
  const { error } = await db.from('cutter_profile_secrets').upsert({
    profile_id: profile.id,
    postiz_key: await seal(postizKey),
    anthropic_key: anthropicKey ? await seal(anthropicKey) : secret!.anthropic_key,
    updated_at: now,
  })
  if (error) throw new Problem('Your keys could not be saved. Try again.', true, 500)
  return reply(await profileView(profile))
}

/** A login posting through Buffer only: set up with a Buffer key in place of
 *  Postiz's. Its accounts are the key's channels; the key is sealed like a
 *  backup key, and no Postiz key is kept (an empty one, never sent). Pasting
 *  the same key again refreshes its channels. */
async function connectBuffer(spaceId: string, bufferKey: string, anthropicKey: string, timezone: string): Promise<Response> {
  if (bufferKey.length > 500 || /\s/.test(bufferKey)) throw new Problem("That doesn't look like a Buffer key - copy it again from Buffer: Settings, API.")
  let channels: BufferChannel[]
  try {
    channels = await listChannels(bufferKey, 0)
  } catch (error) {
    throw new Problem(error instanceof Error ? error.message : String(error))
  }
  if (channels.length === 0) throw new Problem('That Buffer key has no channels yet - connect your accounts in Buffer first, then paste it again.')
  if (anthropicKey) await checkAnthropicKey(anthropicKey)
  const accounts = channels.map(channelAccount)
  const keyHash = await sha256(`buffer:${bufferKey}`)
  const now = new Date().toISOString()
  const { data: existing } = await db.from('cutter_profiles').select('*').eq('space_id', spaceId).eq('key_hash', keyHash).maybeSingle()
  let profile = existing as Profile | null
  const backup: BackupSettings = { keys: 1, channels, active: false, checkedAt: now, problem: null }
  if (profile) {
    const { data } = await db
      .from('cutter_profiles')
      .update({ accounts, accounts_at: now, timezone, settings: { ...profile.settings, via: 'buffer', backup }, updated_at: now })
      .eq('id', profile.id)
      .select('*')
      .single()
    profile = data as Profile
  } else {
    if (!anthropicKey) throw new Problem('Paste your Anthropic API key too - Claude writes the captions with it.')
    const { data, error } = await db
      .from('cutter_profiles')
      .insert({ space_id: spaceId, key_hash: keyHash, accounts, accounts_at: now, timezone, settings: { via: 'buffer', backup } })
      .select('*')
      .single()
    if (error || !data) throw new Problem('Your posting could not be set up. Try again.', true, 500)
    profile = data as Profile
  }
  const { data: secret } = await db.from('cutter_profile_secrets').select('anthropic_key').eq('profile_id', profile.id).maybeSingle()
  if (!anthropicKey && !secret?.anthropic_key) throw new Problem('Paste your Anthropic API key too - Claude writes the captions with it.')
  const { error } = await db.from('cutter_profile_secrets').upsert({
    profile_id: profile.id,
    postiz_key: await seal(''),
    buffer_keys: await seal(JSON.stringify([bufferKey])),
    anthropic_key: anthropicKey ? await seal(anthropicKey) : secret!.anthropic_key,
    updated_at: now,
  })
  if (error) throw new Problem('Your keys could not be saved. Try again.', true, 500)
  return reply(await profileView(profile))
}

function isTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

async function checkAnthropicKey(apiKey: string): Promise<void> {
  if (apiKey === FAKE_CLAUDE) return
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 30_000 })
  try {
    await client.models.retrieve(MODEL)
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw new Problem("That Anthropic key didn't work. Copy it again from console.anthropic.com, API keys.")
    }
    if (error instanceof Anthropic.NotFoundError) {
      throw new Problem(`That Anthropic key can't use ${MODEL}.`)
    }
    throw new Problem(`Anthropic could not be reached to check the key (${error instanceof Error ? error.message : String(error)}). Try again.`, true)
  }
}

async function refreshAccounts(profile: Profile): Promise<Profile> {
  if (profile.settings.via === 'buffer') {
    // Its accounts are its Buffer channels, read again.
    const keys = await bufferKeysFor(profile.id)
    const channels: BufferChannel[] = []
    for (const [i, key] of keys.entries()) {
      try {
        channels.push(...(await listChannels(key, i)))
      } catch (error) {
        throw new Problem(error instanceof Error ? error.message : String(error))
      }
    }
    const now = new Date().toISOString()
    const backup: BackupSettings = { ...(profile.settings.backup ?? { active: false, problem: null }), keys: keys.length, channels, checkedAt: now }
    const { data } = await db
      .from('cutter_profiles')
      .update({ accounts: channels.map(channelAccount), accounts_at: now, settings: { ...profile.settings, backup } })
      .eq('id', profile.id)
      .select('*')
      .single()
    return data as Profile
  }
  const { postiz: key } = await keysFor(profile.id)
  const accounts = await listAccounts(key)
  const { data } = await db
    .from('cutter_profiles')
    .update({ accounts, accounts_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  return data as Profile
}

async function saveCampaign(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const known = new Set(profile.accounts.map((a) => a.id))
  const sent = (Array.isArray(body.accounts) ? body.accounts : []).filter((a): a is string => typeof a === 'string')
  // What the phone started from: only what he ticked or unticked changes
  // (accountsMerge.ts) - a phone holding an older list never takes off an
  // account added since.
  const seen = Array.isArray(body.seen) ? body.seen.filter((a): a is string => typeof a === 'string') : null
  const accounts = mergeAccounts(profile.settings.campaigns?.[campaignId]?.accounts ?? [], seen, sent).filter((a) => known.has(a))
  const times = normalTimes((Array.isArray(body.times) ? body.times : []).filter((t): t is string => typeof t === 'string'))
  // A window is kept only beside no times of his own: his own times win,
  // and keeping both would leave a window that silently does nothing.
  const window = times.length === 0 ? cleanWindow(body.window) : null
  // Its own Instagram place, over the default (place.ts).
  const ownPlace = cleanPlace(body.instagramPlace)
  // The brand's most posts a day (Vertus pays for 2), over every account.
  const most = Number(body.mostPerDay)
  const mostPerDay = Number.isInteger(most) && most >= 1 && most <= 50 ? most : null
  const campaigns = { ...(profile.settings.campaigns ?? {}) }
  if (accounts.length === 0 && times.length === 0 && !window && !ownPlace && !mostPerDay) delete campaigns[campaignId]
  else campaigns[campaignId] = { accounts, times, ...(window ? { window } : {}), ...(ownPlace ? { instagramPlace: ownPlace } : {}), ...(mostPerDay ? { mostPerDay } : {}) }
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ settings: { ...profile.settings, campaigns }, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return reply(await profileView(data as Profile))
}

/** The place every Instagram post is tagged with (place.ts), or none. */
async function savePlace(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const place = cleanPlace(body.place)
  const { instagramPlace: _old, ...rest } = profile.settings
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ settings: place ? { ...rest, instagramPlace: place } : rest, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return reply(await profileView(data as Profile))
}

/** Pause / posts-a-day limits, per platform and per account (limits.ts). Saved
 *  whole; a held account is let go by the scheduler on its next pass, so
 *  unpausing needs nothing else. */
async function saveLimits(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const limits = cleanLimits(body.limits)
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ settings: { ...profile.settings, limits }, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return reply(await profileView(data as Profile))
}

/** The time zone his posting times are in (each login's own: a student in
 *  another country posts at their own hours). Videos already scheduled keep
 *  their moment; the next ones are timed in the new zone. */
async function saveTimezone(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const timezone = typeof body.timezone === 'string' && body.timezone.length < 64 && isTimezone(body.timezone) ? body.timezone : null
  if (!timezone) throw new Problem("That time zone isn't one we know.", false, 400)
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ timezone, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return reply(await profileView(data as Profile))
}

/** Lets held accounts go: scheduled or posted videos with an account that was
 *  paused or full, which is now free. Each gets its own Postiz post from the
 *  same video and caption - at the video's own time of day on the first day it
 *  has room, or in a few minutes when that has passed. Nothing held is ever
 *  dropped; the others the video already went to are not touched. */
async function releaseHeld(now: number): Promise<void> {
  // Every held video of the last two weeks, a page at a time: with only the
  // 300 last touched read, one held for more than a day or two was never
  // looked at again and stayed "Held back" for good.
  type HeldRow = Pick<Post, 'id' | 'profile_id' | 'accounts' | 'media' | 'caption'>
  const rows: HeldRow[] = []
  for (let page = 0; page < 5; page++) {
    const { data } = await db
      .from('cutter_posts')
      .select('id, profile_id, accounts, media, caption')
      .in('status', ['scheduled', 'posted'])
      .gt('created_at', new Date(now - 14 * 24 * 60 * MINUTE).toISOString())
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(page * 1000, page * 1000 + 999)
    const got = (data ?? []) as HeldRow[]
    rows.push(...got.filter((p) => p.accounts.some((a) => a.held) && p.media && p.caption?.trim()))
    if (got.length < 1000) break
  }
  // When each account's last video let go in this run goes out: the next
  // one follows RELEASE_GAP_MS later, never in the same minute.
  const lastFor = new Map<string, number>()
  const profiles = new Map<string, Profile>()
  for (const row of rows) {
    try {
      let profile = profiles.get(row.profile_id)
      if (!profile) {
        const { data: found } = await db.from('cutter_profiles').select('*').eq('id', row.profile_id).single()
        profile = found as Profile
        profiles.set(row.profile_id, profile)
      }
      if (releasable(row.accounts, profile.settings.limits).length === 0) continue
      const owned = await claim(row.id)
      if (!owned) continue
      // As the row is now, not as this run read it a moment ago: another run
      // may have let it go since (it would go out twice), or he stopped it.
      const free = ['scheduled', 'posted'].includes(owned.status) ? releasable(owned.accounts, profile.settings.limits) : []
      if (free.length === 0) {
        await release(row.id)
        continue
      }
      // Whether Postiz took any of it in this run.
      let sent = false
      try {
        const tz = profile.timezone
        const keys = await keysFor(profile.id)
        const soon = Math.max(owned.post_at ? new Date(owned.post_at).getTime() : 0, now + 3 * MINUTE)
        const baseDay = localDate(new Date(soon), tz)
        const timeOfDay = localTime(new Date(owned.post_at ?? soon), tz)
        const caches = new Map<string, Record<string, number>>()
        const usedFor = async (day: string) => {
          if (!caches.has(day)) caches.set(day, await usedForDay(profile!, day, owned.id))
          return caches.get(day)!
        }
        // Each account's first day with room; accounts landing on one day go together.
        const byDay = new Map<string, PostAccount[]>()
        for (const account of free) {
          const counts = new Map<string, Record<string, number>>()
          for (let n = 0; n < 7; n++) counts.set(addDays(baseDay, n), await usedFor(addDays(baseDay, n)))
          const day = firstDayWithRoom(account, profile.settings.limits, baseDay, addDays, (d, id) => counts.get(d)?.[id] ?? 0)
          if (day) byDay.set(day, [...(byDay.get(day) ?? []), account])
        }
        if (byDay.size === 0) continue
        const title = finishTitle(owned.title ?? '', [owned.headline ?? '', owned.campaign_name])
        const ids = [...(owned.postiz_ids ?? [])]
        const gone = new Set<string>()
        let latest = owned.post_at ? new Date(owned.post_at).getTime() : 0
        // A run that stopped after creating the post in Postiz left its mark
        // (creating_at: the time that post was sent with): only then is it
        // looked for there. Looked for every time, around a time every held
        // video of the account shared, each one "found" the one let go just
        // before it and was never posted (review, 2026-12-05).
        const marked = owned.creating_at ? Date.parse(owned.creating_at) : NaN
        // Today's go a while after the account's last one let go in this run;
        // a run picking up after a stopped one keeps that one's time.
        const today = Number.isNaN(marked) ? releaseTime(soon, free.map((a) => lastFor.get(a.id))) : Math.max(marked, now + MINUTE)
        if (Number.isNaN(marked)) await update(owned.id, { creating_at: new Date(today).toISOString() })
        for (const [day, accounts] of byDay) {
          // Another day: the same time of day.
          const at = day === baseDay ? new Date(today) : zoned(day, timeOfDay, tz)
          const date = at.toISOString()
          const found = Number.isNaN(marked) ? null : await findCreated(keys.postiz, { ...owned, accounts }, day === baseDay ? marked : at.getTime())
          const made =
            found ??
            (await postiz<{ postId: string; integration: string }[]>(
              keys.postiz,
              'POST',
              '/posts',
              {
              type: 'schedule',
              date,
              shortLink: false,
              tags: [],
              posts: accounts.map((account) => {
                const text = textFor(owned, account.id)
                return {
                  integration: { id: account.id },
                  value: [{ content: text.caption, image: [withCover(owned.media!, owned.id, account.id, owned.duration)] }],
                  settings: settingsFor(account.platform, finishTitle(text.title ?? '', [owned.headline ?? '', owned.campaign_name]), instagramPlace(profile.settings, owned.campaign_id), owned.batch?.trial === true),
                }
              }),
              },
              needOf(owned),
            ))
          ids.push(...(Array.isArray(made) ? made : []))
          sent = true
          for (const a of accounts) {
            gone.add(a.id)
            // Only today's: another day's time is not one to follow today.
            if (day === baseDay) lastFor.set(a.id, Math.max(lastFor.get(a.id) ?? 0, at.getTime()))
          }
          latest = Math.max(latest, at.getTime())
        }
        const accountsNow: PostAccount[] = owned.accounts.map((a): PostAccount => {
          if (!gone.has(a.id)) return a
          const { held: _was, ...bare } = a
          void _was
          return bare
        })
        await update(owned.id, {
          accounts: accountsNow,
          postiz_ids: ids,
          status: 'scheduled',
          post_at: new Date(latest).toISOString(),
          error: heldNote(accountsNow.filter((a) => a.held)),
          checks: 0,
          checked_at: null,
          creating_at: null,
        })
      } catch (error) {
        // Postiz not asked at all (its hour is used up) or it said no: nothing
        // is there, no mark to keep - a mark left would have the next run take
        // another video's post for this one. No answer at all: the mark
        // stays, and the next run looks.
        const refused = error instanceof PostizProblem && error.status >= 400 && error.status < 500
        if (refused && !sent) await update(owned.id, { creating_at: owned.creating_at ?? null }).catch(() => {})
        throw error
      } finally {
        await release(row.id)
      }
    } catch (error) {
      console.error('release held failed', row.id, error instanceof Error ? error.message : String(error))
    }
  }
}

/** Videos already made for a campaign get an account that was linked after
 *  them (attach.ts says what each one does). The accounts must already be
 *  saved on the campaign's Posting - this only catches the videos up.
 *
 *  Each post is claimed first, like the scheduler does, so a run that is
 *  moving it along cannot race this. A scheduled post gets a Postiz post for
 *  ONLY the new accounts, at the time it already has; the accounts that are
 *  there are never touched, so nothing goes out twice. */
async function attachAccounts(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const chosen = new Set(profile.settings.campaigns?.[campaignId]?.accounts ?? [])
  const accounts = (Array.isArray(body.accounts) ? body.accounts : [])
    .filter((id): id is string => typeof id === 'string' && chosen.has(id))
    .map((id) => profile.accounts.find((a) => a.id === id))
    .filter((a): a is Account => Boolean(a))
    .map((a) => ({ id: a.id, name: a.name, platform: a.platform, profile: a.profile }))
  if (accounts.length === 0) return reply({ added: 0, scheduled: 0, left: 0 })
  const wanted = accounts.map((a) => a.id)

  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .eq('profile_id', profile.id)
    .eq('campaign_id', campaignId)
    .in('status', ['waiting', 'approved', 'scheduled'])
  const moves: AttachMove[] = []

  for (const row of (data ?? []) as Post[]) {
    // An extra warm-up for one account stays on that account.
    if (row.rules.only) continue
    const first = attachMove(row, wanted, Date.now())
    if (first.move === 'has-all' || first.move === 'not-open') continue
    const owned = await claim(row.id)
    if (!owned) {
      moves.push('busy')
      continue
    }
    try {
      // Decided again now that it is ours: it may have moved on since the read.
      const { move, missing } = attachMove(owned, wanted, Date.now())
      moves.push(move)
      const extra = accounts.filter((a) => missing.includes(a.id))
      if (move === 'add') {
        await update(owned.id, { accounts: [...owned.accounts, ...extra] })
      } else if (move === 'add-scheduled') {
        // Not put into Postiz here: one request a video ran out Postiz's hour
        // (30 requests) on a campaign with many scheduled, and the rest
        // failed (his report, 2026-11-29). Held as 'added' on the post, the
        // tick puts each in at the video's own time as the hour allows
        // (releaseHeld) - the accounts already there are never touched.
        const accountsNow = [...owned.accounts, ...extra.map((a) => ({ ...a, held: 'added' as const }))]
        await update(owned.id, { accounts: accountsNow, error: heldNote(accountsNow.filter((x) => x.held)) })
      }
    } finally {
      await release(row.id)
    }
  }
  return reply(summarise(moves))
}

// --- Notifications --------------------------------------------------------------

let vapidReady: Promise<boolean> | null = null
function vapid(): Promise<boolean> {
  vapidReady ??= (async () => {
    const { data } = await db.from('cutter_config').select('key, value').in('key', ['vapid_public', 'vapid_private'])
    const get = (k: string) => data?.find((r) => r.key === k)?.value
    if (!get('vapid_public') || !get('vapid_private')) return false
    webpush.setVapidDetails(APP_URL, get('vapid_public')!, get('vapid_private')!)
    return true
  })()
  return vapidReady
}

async function savePush(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined
  if (
    !sub ||
    typeof sub.endpoint !== 'string' ||
    !sub.endpoint.startsWith('https://') ||
    typeof sub.keys?.p256dh !== 'string' ||
    typeof sub.keys?.auth !== 'string'
  ) {
    throw new Problem('That notification subscription is not usable.')
  }
  const { error } = await db
    .from('cutter_push')
    .upsert({ endpoint: sub.endpoint, profile_id: profile.id, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } })
  if (error) throw new Problem('Notifications could not be turned on. Try again.', true, 500)
  return reply({ ok: true })
}

/** Tells every phone of this profile. A phone that has gone away is
 *  forgotten. */
async function notify(profileId: string, message: { title: string; body: string; tag: string; url?: string }): Promise<number> {
  if (!(await vapid())) return 0
  const { data } = await db.from('cutter_push').select('endpoint, keys').eq('profile_id', profileId)
  let sent = 0
  for (const row of data ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: row.endpoint, keys: row.keys as { p256dh: string; auth: string } },
        JSON.stringify({ ...message, url: message.url ?? '/campaign.html#posts' }),
        { TTL: 12 * 60 * 60, urgency: 'high' },
      )
      sent++
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) await db.from('cutter_push').delete().eq('endpoint', row.endpoint)
      else console.error('push failed', status, error instanceof Error ? error.message : String(error))
    }
  }
  return sent
}

/** How often "posts to approve" may buzz: a day's videos finish one after
 *  another, and the scheduler sends what was held back. */
const APPROVE_PUSH_EVERY = 10 * MINUTE

/** Something new is waiting for him: say so now, or - if he was told a
 *  moment ago - with the next one the scheduler sends. */
async function notifyWaiting(profileId: string): Promise<void> {
  await db.from('cutter_profiles').update({ push_pending: true }).eq('id', profileId)
  await sendWaiting(profileId)
}

async function sendWaiting(profileId: string): Promise<void> {
  const quietSince = new Date(Date.now() - APPROVE_PUSH_EVERY).toISOString()
  // Taken by one run only, so two videos finishing together buzz once.
  const { data: claimed } = await db
    .from('cutter_profiles')
    .update({ push_pending: false, pushed_at: new Date().toISOString() })
    .eq('id', profileId)
    .eq('push_pending', true)
    .or(`pushed_at.is.null,pushed_at.lt.${quietSince}`)
    .select('id')
    .maybeSingle()
  if (!claimed) return
  const { data } = await db.from('cutter_posts').select('campaign_name').eq('profile_id', profileId).eq('status', 'waiting').is('ready_at', null)
  const waiting = data ?? []
  if (waiting.length === 0) return
  const names = [...new Set(waiting.map((w) => w.campaign_name))]
  await notify(profileId, {
    title: waiting.length === 1 ? '1 post to approve' : `${waiting.length} posts to approve`,
    body: names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : ''),
    tag: 'approve',
  })
}

// --- The video, in parts ------------------------------------------------------

const partPath = (post: Pick<Post, 'profile_id' | 'id'>, i: number) => `${post.profile_id}/${post.id}/${i}`

async function partsIn(post: Post): Promise<Map<number, number>> {
  const { data, error } = await db.storage.from(BUCKET).list(`${post.profile_id}/${post.id}`, { limit: 1000 })
  if (error) throw new Problem('The uploaded parts could not be checked.', true, 500)
  const found = new Map<number, number>()
  for (const entry of data ?? []) {
    const index = Number(entry.name)
    if (Number.isInteger(index)) found.set(index, Number((entry.metadata as { size?: number } | null)?.size ?? 0))
  }
  return found
}

function expectedSize(post: Post, i: number): number {
  return i < post.parts - 1 ? PART_BYTES : post.size - PART_BYTES * (post.parts - 1)
}

async function removeParts(post: Post): Promise<void> {
  const paths = Array.from({ length: post.parts }, (_, i) => partPath(post, i))
  await db.storage.from(BUCKET).remove(paths)
}

async function signature(id: string, expires: number): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(), encoder.encode(`video:${id}:${expires}`)))
  return b64url(bytes)
}

async function videoUrl(post: Post, expires = Date.now() + 60 * MINUTE): Promise<string> {
  return `${PUBLIC_URL}/video/${post.id}.mp4?e=${expires}&s=${await signature(post.id, expires)}`
}

/** The parts joined back into the video, streamed - for Postiz to fetch. */
async function serveVideo(req: Request, url: URL): Promise<Response> {
  const match = url.pathname.match(/\/video\/([0-9a-f-]{36})\.mp4$/)
  const expires = Number(url.searchParams.get('e'))
  const given = url.searchParams.get('s') ?? ''
  if (!match || !Number.isFinite(expires) || expires < Date.now()) return new Response('Gone', { status: 410, headers: CORS })
  const id = match[1]
  const wanted = await signature(id, expires)
  if (wanted.length !== given.length || wanted !== given) return new Response('Forbidden', { status: 403, headers: CORS })
  const { data } = await db.from('cutter_posts').select('*').eq('id', id).maybeSingle()
  if (!data) return new Response('Not found', { status: 404, headers: CORS })
  const post = data as Post
  // A byte range when asked: Safari's player asks for one first and plays
  // nothing from a server that answers with the whole file.
  const range = byteRange(req.headers.get('Range'), post.size)
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...CORS, 'Content-Range': `bytes */${post.size}` } })
  const [from, to] = range ?? [0, post.size - 1]
  const headers: Record<string, string> = {
    ...CORS,
    'Content-Type': 'video/mp4',
    'Content-Length': String(to - from + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    ...(range ? { 'Content-Range': `bytes ${from}-${to}/${post.size}` } : {}),
  }
  const status = range ? 206 : 200
  if (req.method === 'HEAD') return new Response(null, { status, headers })
  // Each part's bytes passed straight through from storage (rangeStream.ts).
  const stream = rangeStream(from, to, PART_BYTES, async (part, a, b) => {
    const { data: signed } = await db.storage.from(BUCKET).createSignedUrl(partPath(post, part), 60)
    return signed?.signedUrl ? await fetch(signed.signedUrl, { headers: { Range: `bytes=${a}-${b}` } }) : null
  })
  return new Response(stream, { status, headers })
}

// --- Buffer, the backup (buffer.ts) -------------------------------------------------
//
// When Postiz can't post something, the accounts Buffer backs up get the same
// video, caption and time through Buffer. A post that never got into Postiz
// goes there by itself (schedule); posts Postiz already holds go only while
// he has switched "Postiz is down" on (handOver), since Postiz's own
// scheduler can keep posting while its API is down. An account with a backup
// keeps the server's copy of its video until the post is out, for Buffer to
// fetch.

async function bufferKeysFor(profileId: string): Promise<string[]> {
  const { data } = await db.from('cutter_profile_secrets').select('buffer_keys').eq('profile_id', profileId).maybeSingle()
  if (!data?.buffer_keys) return []
  try {
    const keys = JSON.parse(await unseal(data.buffer_keys)) as unknown
    return Array.isArray(keys) ? keys.map(String) : []
  } catch {
    return []
  }
}

/** Postiz account id -> the Buffer channel that backs it up. */
function backupFor(profile: Pick<Profile, 'accounts' | 'settings'>): Record<string, BufferChannel> {
  // Posting through Buffer only: each account is its channel, every platform.
  if (profile.settings.via === 'buffer') {
    const byId = new Map((profile.settings.backup?.channels ?? []).map((c) => [c.id, c]))
    return Object.fromEntries(profile.accounts.flatMap((a) => (byId.has(a.id) ? [[a.id, byId.get(a.id)!]] : [])))
  }
  return matchChannels(profile.accounts, profile.settings.backup?.channels ?? [])
}

/** The video for Buffer to fetch: the server's own copy while it has it -
 *  signed until a day past its time - or else Postiz's. */
async function bufferVideoUrl(post: Post): Promise<string> {
  const parts = await partsIn(post).catch(() => new Map<number, number>())
  if (post.parts > 0 && parts.size === post.parts) {
    const at = post.post_at ? new Date(post.post_at).getTime() : Date.now()
    return videoUrl(post, Math.max(at, Date.now()) + 24 * 60 * MINUTE)
  }
  if (post.media?.path?.startsWith('https://')) return post.media.path
  throw new Problem('The video is no longer on the server, and Postiz has no copy to give Buffer.')
}

/** How many more posts each of his Buffer channels can take now (roomLeft:
 *  the free plan holds BUFFER_QUEUE waiting at once). */
async function bufferRoom(profile: Profile): Promise<Map<string, number>> {
  const { data } = await db
    .from('cutter_posts')
    .select('buffer_ids')
    .eq('profile_id', profile.id)
    .eq('status', 'scheduled')
    .not('buffer_ids', 'is', null)
    .limit(1000)
  return roomLeft((data ?? []) as Pick<Post, 'buffer_ids'>[], profile.settings.backup?.channels ?? [])
}

/** Sends these accounts of a post through Buffer, at `dueAt` (null: now) -
 *  each saved on the post as it goes, so none is ever sent twice - while
 *  their channel has `room` (taken as it goes). Says which accounts wait for
 *  room (`full`) and what Buffer turned down (`problems`). */
async function toBuffer(
  profile: Profile,
  start: Post,
  accounts: PostAccount[],
  dueAt: number | null,
  room: Map<string, number>,
): Promise<{ post: Post; problems: string[]; full: string[] }> {
  const matched = backupFor(profile)
  const keys = await bufferKeysFor(profile.id)
  let post = start
  let url: string | null = null
  const problems: string[] = []
  const full: string[] = []
  for (const account of accounts) {
    const channel = matched[account.id]
    if (!channel || post.buffer_ids?.[account.id]) continue
    if ((room.get(channel.id) ?? 0) <= 0) {
      full.push(userName(account))
      continue
    }
    const key = keys[channel.key]
    if (!key) {
      problems.push(`${userName(account)}: its Buffer key is gone - paste it again in Settings, Posting.`)
      continue
    }
    try {
      url ??= await bufferVideoUrl(post)
      const text = textFor(post, account.id)
      const made = await createBufferPost(key, {
        channel,
        caption: text.caption ?? '',
        videoUrl: url,
        dueAt,
        title: finishTitle(text.title ?? '', [post.headline ?? '', post.campaign_name]),
      })
      const ref: BufferRef = { postId: made.id, channelId: channel.id, at: new Date(dueAt ?? Date.now()).toISOString(), status: made.status }
      post = await update(post.id, { buffer_ids: { ...(post.buffer_ids ?? {}), [account.id]: ref } })
      room.set(channel.id, (room.get(channel.id) ?? 0) - 1)
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error)
      if (isFull(said)) {
        // Buffer counts it full before we do (posts added in Buffer by hand).
        room.set(channel.id, 0)
        full.push(userName(account))
      } else problems.push(`${userName(account)}: ${said}`)
    }
  }
  return { post, problems, full }
}

/** Takes what Buffer still holds of a post out of it, so it doesn't go. */
async function dropFromBuffer(profile: Profile, post: Post): Promise<void> {
  const refs = Object.values(post.buffer_ids ?? {}).filter((ref) => ref.status !== 'sent')
  if (refs.length === 0) return
  const keys = await bufferKeysFor(profile.id)
  const channels = profile.settings.backup?.channels ?? []
  for (const ref of refs) {
    const key = keys[channels.find((c) => c.id === ref.channelId)?.key ?? -1]
    if (!key) throw new Problem("Its Buffer key is gone, so it couldn't be taken out of Buffer - delete it there.")
    await deleteBufferPost(key, ref.postId)
  }
}

/** Buffer as a backup: a key pasted (checked by reading its channels), every
 *  key taken out, or "Postiz is down" switched. Every key's channels are
 *  read again each time; the keys are sealed like the Postiz key. */
async function saveBackup(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  let keys = await bufferKeysFor(profile.id)
  const pasted = typeof body.bufferKey === 'string' ? body.bufferKey.trim() : ''
  if (pasted) {
    if (pasted.length > 500 || /\s/.test(pasted)) throw new Problem("That doesn't look like a Buffer key - copy it again from Buffer: Settings, API.")
    if (!keys.includes(pasted)) {
      if (keys.length >= 5) throw new Problem('Five Buffer keys at most - take the old ones out first.')
      try {
        await listChannels(pasted, keys.length)
      } catch (error) {
        throw new Problem(error instanceof Error ? error.message : String(error))
      }
      keys = [...keys, pasted]
    }
  }
  if (body.removeKeys === true) {
    // A login posting through Buffer only would have nothing to post with.
    if (profile.settings.via === 'buffer') throw new Problem('This login posts through Buffer - its key stays. Paste a new one to add it.')
    keys = []
  }
  const channels: BufferChannel[] = []
  const problems: string[] = []
  for (const [i, key] of keys.entries()) {
    try {
      channels.push(...(await listChannels(key, i)))
    } catch (error) {
      problems.push(`Key ${i + 1}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const { error } = await db
    .from('cutter_profile_secrets')
    .update({ buffer_keys: keys.length > 0 ? await seal(JSON.stringify(keys)) : null })
    .eq('profile_id', profile.id)
  if (error) throw new Problem('The Buffer key could not be saved. Try again.', true, 500)
  const saved = await patchSettings(profile.id, (settings) => ({
    ...settings,
    backup: {
      keys: keys.length,
      channels,
      active: keys.length > 0 && (typeof body.active === 'boolean' ? body.active : Boolean(settings.backup?.active)),
      checkedAt: new Date().toISOString(),
      problem: problems.join(' ') || null,
    },
  }))
  // Posting through Buffer only: a key added brings its channels in as accounts.
  return reply(await profileView(saved.settings.via === 'buffer' ? await refreshAccounts(saved) : saved))
}

// --- A video arriving -----------------------------------------------------------

function cleanRules(value: unknown): PostingRules {
  const r = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return {
    caption: r.caption === 'paste' ? 'paste' : 'claude',
    rules: typeof r.rules === 'string' ? r.rules.slice(0, 4000) : '',
    hashtags: (Array.isArray(r.hashtags) ? r.hashtags : [])
      .filter((t): t is string => typeof t === 'string')
      .map(normalTag)
      .filter(Boolean)
      .slice(0, 30),
    approval: r.approval === 'direct' || r.approval === 'brand' ? r.approval : 'me',
    remind: r.remind === true,
    repost: cleanRepost(r.repost),
    ...cleanByKind(r.byKind),
  }
}

/** A campaign's text per kind of video (PostingRules.byKind). */
function cleanByKind(value: unknown): Pick<PostingRules, 'byKind'> {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const byKind: NonNullable<PostingRules['byKind']> = {}
  for (const kind of ['talking', 'reaction'] as const) {
    const text = typeof v[kind] === 'string' ? (v[kind] as string).trim().slice(0, 500) : ''
    if (text) byKind[kind] = text
  }
  return Object.keys(byKind).length > 0 ? { byKind } : {}
}

/** The kind of video the phone said a post is. */
const postKindOf = (value: unknown): PostKind | undefined => (value === 'talking' || value === 'reaction' ? value : undefined)

/** The rules with this post's kind and its text resolved. */
function withKind(rules: PostingRules, kind: PostKind | undefined): PostingRules {
  const add = kindText(rules, kind)
  const { add: _old, ...rest } = rules
  return { ...rest, ...(kind ? { kind } : {}), ...(add ? { add } : {}) }
}

const text = (value: unknown, max: number): string | null => (typeof value === 'string' ? value.slice(0, max) : null)

async function start(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const key = typeof body.key === 'string' && body.key.length > 0 && body.key.length < 200 ? body.key : null
  const size = Number(body.size)
  const campaign = (body.campaign ?? {}) as Record<string, unknown>
  const meta = (body.meta ?? {}) as Record<string, unknown>
  if (!key) throw new Problem('Which video?')
  if (!Number.isInteger(size) || size <= 0 || size > MAX_BYTES) throw new Problem('That video is too big to send.')
  if (typeof campaign.id !== 'string' || !campaign.id) throw new Problem('Which campaign?')
  const parts = Math.ceil(size / PART_BYTES)
  // Talking head or reaction: the caption gets that kind's text (his ask, 2026-11-15).
  const rules = withKind(cleanRules(campaign.posting), postKindOf(meta.kind))
  const hand = handFields(meta.byHand, rules, text(campaign.name, 200) ?? 'Campaign')
  const batch = hand ? null : batchInfo(meta.batch)
  // A warm-up: at its own time, always his yes first.
  const warm = hand || batch ? null : warmupOf(meta.warmup, key)
  // Only some accounts: a cold account's warm-up, or a warm-up he posts by
  // hand to the accounts he picked (his ask, 2026-12-15).
  const handOnly = hand && meta.byHand ? (meta.byHand as Record<string, unknown>).only : null
  const only = (warm?.only ? [warm.only] : Array.isArray(handOnly) ? handOnly : [])
    .filter((id): id is string => typeof id === 'string' && profile.accounts.some((a) => a.id === id))
    .slice(0, 50)
  // A Trial reel only from a login allowed them: never a copy posted as a
  // normal Reel to someone's followers instead.
  if (batch?.trial && !(await trialAllowedFor(profile.space_id))) throw new Problem('Trial reels are not turned on for this login.')
  // A login for Trial reels only posts nothing else - not by hand, not a batch.
  if (!batch?.trial && (await trialOnlyFor(profile.space_id))) throw new Problem('This login can only post Trial reels.', false, 403)
  const carry = carryOver(meta.carry, (c) => finishCaption(c, rules.caption === 'paste' ? [] : rules.hashtags, rules.add))
  // Music added with "Add music & approve": the new version goes out without
  // asking again - never past a brand's own say.
  const approveNow = carry !== null && (meta.carry as Record<string, unknown>).approve === true && rules.approval !== 'brand'

  let { data: post } = await db.from('cutter_posts').select('*').eq('profile_id', profile.id).eq('client_key', key).maybeSingle()
  // The same finished video sent again for the same campaign under another
  // key - saved and picked again by hand (a re-saved copy reads as other
  // bytes on the phone), or posted by hand while the Cutter sent it too -
  // went out twice on the same accounts (his report, 2026-11-25; Webild,
  // RestORTrain, Pumpfun in November). A byte-for-byte equal size within
  // SAME_VIDEO_DAYS is that same video: it is kept, turned down, and says why.
  // A video made again (carry) is a new version and goes.
  // One he added again on purpose (New post's "Add anyway", its key ending
  // ~again-<n>) is his say: it was turned down here all the same.
  const twin = post || carry || /~again-\d+/.test(key) ? null : await sameVideo(profile.id, campaign.id, size)
  if (!post) {
    const { data, error } = await db
      .from('cutter_posts')
      .insert({
        profile_id: profile.id,
        client_key: key,
        campaign_id: campaign.id,
        campaign_name: text(campaign.name, 200) ?? 'Campaign',
        // By hand: nothing to approve. A batch: always his approval - but a
        // Formats video he scheduled himself goes at its time (approvalFor).
        rules: {
          ...rules,
          ...(only.length > 0 ? { only, ...(warm ? {} : { anyAccount: true }) } : {}),
          approval: warm ? 'me' : approvalFor(rules.approval, {
                hand: Boolean(hand),
                approveNow,
                batch: Boolean(batch),
                scheduled: meta.scheduled === true,
                manyADay: Boolean(batch && !batch.trial && (batch.perDay ?? 0) >= NO_APPROVAL_FROM),
              }),
        },
        ...(warm ? { post_at: warm.at } : {}),
        status: twin ? 'rejected' : 'uploading',
        ...(twin ? { error: sameVideoNote(twin, profile.timezone || 'UTC') } : {}),
        parts,
        size,
        file_name: text(meta.fileName, 300),
        transcript: text(meta.transcript, 20_000),
        headline: text(meta.headline, 500),
        duration: Number.isFinite(Number(meta.duration)) ? Number(meta.duration) : null,
        later: meta.later === true,
        // A video made again from an earlier post keeps what he already wrote.
        ...(carry ?? {}),
        ...(hand ?? {}),
        ...(batch ? { batch } : {}),
      })
      .select('*')
      .single()
    if (error?.code === '23505') {
      ;({ data: post } = await db.from('cutter_posts').select('*').eq('profile_id', profile.id).eq('client_key', key).maybeSingle())
    } else if (error || !data) {
      throw new Problem('The server could not take the video. Trying again.', true, 500)
    } else post = data
  }
  const row = post as Post
  if (row.status !== 'uploading') return reply({ id: row.id, partBytes: PART_BYTES, uploads: [], status: row.status })
  if (row.size !== size) throw new Problem('This video changed since it was first sent.')
  const have = await partsIn(row)
  const uploads: { part: number; url: string }[] = []
  for (let i = 0; i < row.parts; i++) {
    if (have.get(i) === expectedSize(row, i)) continue
    const { data } = await db.storage.from(BUCKET).createSignedUploadUrl(partPath(row, i), { upsert: true })
    if (!data?.signedUrl) throw new Problem('The server could not make a place for the video. Trying again.', true, 500)
    uploads.push({ part: i, url: data.signedUrl })
  }
  return reply({ id: row.id, partBytes: PART_BYTES, uploads, status: row.status })
}

/** How far back the same video for the same campaign counts as sent already. */
const SAME_VIDEO_DAYS = 14

/** A post of this campaign with exactly this many bytes, sent in the last
 *  SAME_VIDEO_DAYS and not turned down: the same finished video. */
async function sameVideo(profileId: string, campaignId: string, size: number): Promise<Pick<Post, 'id' | 'post_at' | 'created_at' | 'status'> | null> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, post_at, created_at, status')
    .eq('profile_id', profileId)
    .eq('campaign_id', campaignId)
    .eq('size', size)
    .in('status', ['uploading', 'writing', 'waiting', 'approved', 'scheduled', 'posted', 'error'])
    .gte('created_at', new Date(Date.now() - SAME_VIDEO_DAYS * 86_400_000).toISOString())
    .limit(1)
    .maybeSingle()
  return (data as Pick<Post, 'id' | 'post_at' | 'created_at' | 'status'> | null) ?? null
}

/** Why a video was not sent again, for its row. */
function sameVideoNote(twin: Pick<Post, 'post_at' | 'created_at' | 'status'>, tz: string): string {
  const when = new Date(twin.post_at ?? twin.created_at).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' })
  return `Not sent again: this exact video already ${twin.status === 'posted' ? 'went out' : 'is set to go'} for this campaign (${when}).`
}

/** The caption Claude would write for a post made by hand, for him to read
 *  and change before it goes. */
async function captionFor(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaign = (body.campaign ?? {}) as Record<string, unknown>
  if (typeof campaign.id !== 'string' || !campaign.id) throw new Problem('Which campaign?')
  const stills = (Array.isArray(body.stills) ? body.stills : [])
    .filter((s): s is string => typeof s === 'string' && s.length < 700_000 && /^[A-Za-z0-9+/]+=*$/.test(s))
    .slice(0, 4)
  const keys = await keysFor(profile.id)
  const written = await writeCaption(
    keys.anthropic,
    {
      campaign_name: text(campaign.name, 200) ?? 'Campaign',
      rules: cleanRules(campaign.posting),
      headline: null,
      transcript: null,
      about: text(body.about, 2000),
    },
    stills,
  )
  return reply({ caption: written.caption ?? '', title: written.title ?? '', error: written.error ?? null })
}

/** Claude's second look at a video's burned-in captions: fixes words the
 *  phone's speech model misheard, using the campaign's own vocabulary, and
 *  nothing more. Costs credits on his Anthropic key, so it only runs when he
 *  asks. The reply says what changed and what it cost. */
async function recheckCaptions(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const phrases = (Array.isArray(body.phrases) ? body.phrases : [])
    .filter((p): p is string => typeof p === 'string')
    .slice(0, 200)
    .map((p) => p.slice(0, 400))
  if (phrases.length === 0) throw new Problem('There are no captions to check.')
  const vocabulary = (Array.isArray(body.vocabulary) ? body.vocabulary : [])
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .slice(0, 80)
    .map((v) => v.trim().slice(0, 60))
  const keys = await keysFor(profile.id)
  if (!keys.anthropic) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  if (keys.anthropic === FAKE_CLAUDE) return reply({ phrases, changed: [], costCents: 0 })

  const context = cleanContext(body.context)
  // What the campaign's videos were about, from the captions Claude wrote
  // for its last few posts - so it knows what the brand does.
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId.slice(0, 200) : ''
  const { data: lately } = campaignId
    ? await db
        .from('cutter_posts')
        .select('caption')
        .eq('profile_id', profile.id)
        .eq('campaign_id', campaignId)
        .not('caption', 'is', null)
        .order('created_at', { ascending: false })
        .limit(5)
    : { data: [] }
  const earlier = ((lately ?? []) as Pick<Post, 'caption'>[]).map((p) => (p.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)).filter(Boolean)

  const client = new Anthropic({ apiKey: keys.anthropic, maxRetries: 2, timeout: 2 * MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 8000,
    system: RECHECK_SYSTEM,
    // High: he wants to not touch captions at all (2026-11-02); a careful read costs a cent or two more.
    output_config: { effort: 'high', format: { type: 'json_schema', schema: RECHECK_SCHEMA } },
    messages: [{ role: 'user', content: recheckMessage(context, vocabulary, earlier, phrases) }],
  }
  let response
  try {
    response = await client.beta.messages.create({
      ...request,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const message = response as {
    stop_reason: string
    content: { type: string; text?: string }[]
    usage?: { input_tokens?: number; output_tokens?: number }
  }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: { phrases?: unknown; unsure?: unknown } = {}
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = {}
  }
  const cost = costCents(message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0)
  const fixed = Array.isArray(parsed.phrases) ? parsed.phrases : null
  // Not the same number of phrases: nothing can be trusted to line up, so
  // nothing changes. What it cost is still said.
  if (message.stop_reason === 'refusal' || !fixed || fixed.length !== phrases.length) {
    return reply({ phrases, changed: [], costCents: cost, error: "Claude's answer didn't line up with the captions, so nothing was changed." })
  }
  const result = phrases.map((original, i) => acceptFix(original, fixed[i]))
  const changed = result.flatMap((text, i) => (text !== phrases[i] ? [i] : []))
  return reply({ phrases: result, changed, unsure: cleanUnsure(parsed.unsure, phrases.length), costCents: cost })
}

async function sent(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const { data } = await db.from('cutter_posts').select('*').eq('profile_id', profile.id).eq('client_key', String(body.key ?? '')).maybeSingle()
  if (!data) throw new Problem('That video never arrived - it is being sent again.', true, 404)
  const post = data as Post
  if (post.status !== 'uploading') return reply({ id: post.id, status: post.status })
  const have = await partsIn(post)
  const missing = Array.from({ length: post.parts }, (_, i) => i).filter((i) => have.get(i) !== expectedSize(post, i))
  if (missing.length > 0) return reply({ id: post.id, missing })
  const moved = await update(post.id, { status: 'writing', error: null, attempts: 0, retry_at: null })
  later(advance(moved.id))
  return reply({ id: post.id, status: moved.status })
}

// --- Moving a post along ------------------------------------------------------

/** Runs after the reply has gone, so the phone is never kept waiting. */
function later(work: Promise<unknown>): void {
  const guarded = work.catch((error) => console.error('background work failed', error))
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (runtime) runtime.waitUntil(guarded)
}

/** Takes the post for this run, or says another run has it. */
async function claim(id: string): Promise<Post | null> {
  const stale = new Date(Date.now() - 8 * MINUTE).toISOString()
  const { data } = await db
    .from('cutter_posts')
    .update({ working_at: new Date().toISOString() })
    .eq('id', id)
    .or(`working_at.is.null,working_at.lt.${stale}`)
    .select('*')
    .maybeSingle()
  return (data as Post | null) ?? null
}

async function release(id: string): Promise<void> {
  await db.from('cutter_posts').update({ working_at: null }).eq('id', id)
}

/** Gets a post as far as it can go: caption, video into Postiz, a time,
 *  then either waiting for him or scheduled. */
async function advance(id: string): Promise<void> {
  const claimed = await claim(id)
  if (!claimed) return
  let post = claimed
  try {
    if (post.status === 'writing') post = await prepare(post)
    if (post.status === 'approved') post = await schedule(post)
  } catch (error) {
    await failed(post, error)
  } finally {
    await release(id)
  }
}

async function prepare(start: Post): Promise<Post> {
  let post = start
  const { data: profileRow } = await db.from('cutter_profiles').select('*').eq('id', post.profile_id).single()
  const profile = profileRow as Profile
  const keys = await keysFor(profile.id)

  if (post.rules.caption === 'claude' && !post.caption) {
    let previous: string | null = null
    if (post.repost_of) {
      const { data: original } = await db.from('cutter_posts').select('caption').eq('id', post.repost_of).maybeSingle()
      previous = (original as { caption: string | null } | null)?.caption ?? null
    }
    const written = await writeCaption(keys.anthropic, post, [], previous, await voiceFor(post))
    post = await update(post.id, written)
  }

  const chosen = profile.settings.campaigns?.[post.campaign_id]
  const accounts = (post.rules.anyAccount && post.rules.only ? post.rules.only : (chosen?.accounts ?? []))
    .filter((accountId) => !post.rules.only || post.rules.only.includes(accountId))
    .map((accountId) => profile.accounts.find((a) => a.id === accountId))
    .filter((a): a is Account => Boolean(a))
    .map((a) => ({ id: a.id, name: a.name, platform: a.platform, profile: a.profile }))
  if (accounts.length === 0) {
    throw new Problem(`No accounts are picked for ${post.campaign_name} - pick them in the campaign's Posting, then Try again.`)
  }

  // A batch video's goes in with it, half a day before its time (schedule).
  if (!post.media && !post.batch && profile.settings.via !== 'buffer') {
    const backedUp = accounts.some((a) => backupFor(profile)[a.id])
    try {
      post = await mediaInPostiz(keys.postiz, post, backedUp)
    } catch (error) {
      // Postiz can't take it: with a Buffer backup it goes on without, and
      // schedule() hands those accounts to Buffer.
      if (!(error instanceof PostizProblem) || !backedUp) throw error
    }
  }

  if (post.batch && !post.post_at) post = await takeBatchSlot(post, profile)
  if (!post.post_at && !post.by_hand && !post.batch) post = await takeSlot(post, profile, { leadMinutes: 10 })

  const hasCaption = Boolean(post.caption?.trim())
  // A batch video arriving after he has approved 3 of its batch goes too.
  const trusted = Boolean(post.batch) && post.rules.approval === 'me' && hasCaption && (await batchHasHisYes(post))
  const ready = ((post.rules.approval === 'direct' || post.by_hand) && hasCaption) || trusted
  // Only while it is still being written: one he stopped or rejected while
  // its caption was being written (or its video put in Postiz) stays as he
  // left it - it used to come back approved and go out.
  const kept = await updateIf(post.id, 'writing', {
    accounts,
    status: ready ? 'approved' : 'waiting',
    // "Claude didn't write this one" stays until he writes it.
    error: hasCaption || post.rules.caption === 'paste' ? null : post.error,
    attempts: 0,
    retry_at: null,
  })
  if (!kept) return reload(post.id)
  post = kept
  if (post.status === 'waiting') {
    if (post.batch) await notifyBatch(post.profile_id, post.batch.id)
    else if (isWarmupKey(post.client_key) && post.post_at) await notify(post.profile_id, { ...warmupReady(post.campaign_name, post.post_at, profile.timezone || 'UTC'), tag: `warmup-${post.id}` })
    else await notifyWaiting(post.profile_id)
  }
  return post
}

/** Whether he has approved enough of this video's batch (BATCH_TRUST) for
 *  the rest of it to go by itself. */
async function batchHasHisYes(post: Post): Promise<boolean> {
  if (!post.batch) return false
  const by = trustKey(post.batch)
  const { data } = await db.from('cutter_posts').select('status').eq('profile_id', post.profile_id).eq(`batch->>${by.field}`, by.value)
  return batchTrusted(((data ?? []) as Pick<Post, 'status'>[]).map((r) => r.status))
}

/** Once he has approved 3 of a batch, the rest of it waiting for him is
 *  approved too ("approve the first 3, the rest go by themselves",
 *  2026-11-01) - not one he held with Post later, not one without a caption
 *  yet. The scheduler puts them into Postiz at their times, as for any he
 *  approves. How many went. */
async function approveRestOfBatch(post: Post): Promise<number> {
  if (!post.batch || !(await batchHasHisYes(post))) return 0
  const { data, error } = await db
    .from('cutter_posts')
    .update({ status: 'approved', error: null, attempts: 0, retry_at: null, updated_at: new Date().toISOString() })
    .eq('profile_id', post.profile_id)
    .eq(`batch->>${trustKey(post.batch).field}`, trustKey(post.batch).value)
    .eq('status', 'waiting')
    .eq('rules->>approval', 'me')
    .is('ready_at', null)
    .not('caption', 'is', null)
    .neq('caption', '')
    .select('id')
  if (error) {
    console.error('approving the rest of the batch failed', post.batch.id, error)
    return 0
  }
  return (data ?? []).length
}

/** The video into Postiz. The server's copy goes then - unless a Buffer
 *  backup may need it, in which case it stays until the post is out. */
async function mediaInPostiz(key: string, post: Post, keepCopy: boolean): Promise<Post> {
  const media = await postiz<Media>(key, 'POST', '/upload-from-url', { url: await videoUrl(post) }, needOf(post))
  if (!media?.id || !media?.path) throw new PostizProblem('Postiz took the video but gave nothing back to post it with.', true)
  const saved = await update(post.id, { media: { id: media.id, path: media.path } })
  if (!keepCopy) await removeParts(saved).catch(() => {})
  return saved
}

/** A batch video's day and time: its own, or - taken by another video of
 *  the campaign - the day's next free one, then an earlier one; with every
 *  one of them taken, the nearest free quarter hour (freeBatchTimes). */
async function takeBatchSlot(post: Post, profile: Profile): Promise<Post> {
  const batch = post.batch!
  const times = timesFor(profile.settings.campaigns?.[post.campaign_id], post.campaign_id)
  const choices = batchChoices(batch, times, profile.timezone)
  for (const choice of choices) {
    const { data, error } = await db
      .from('cutter_posts')
      .update({ slot: choice.slot, post_at: choice.at.toISOString(), spread: null, updated_at: new Date().toISOString() })
      .eq('id', post.id)
      .select('*')
      .single()
    if (!error && data) return data as Post
    if (error?.code !== '23505') throw new Problem('A time could not be saved for the post.', true, 500)
  }
  // Every one of the campaign's times that day taken: the nearest free time
  // instead, clear of the campaign's other videos - never two at once.
  const { data: others } = await db
    .from('cutter_posts')
    .select('post_at')
    .eq('profile_id', post.profile_id)
    .eq('campaign_id', post.campaign_id)
    .neq('id', post.id)
    .not('status', 'in', '(rejected,failed)')
    .gte('post_at', new Date(zoned(batch.date, '00:00', profile.timezone).getTime() - 60 * MINUTE).toISOString())
    .lte('post_at', new Date(zoned(batch.date, '23:59', profile.timezone).getTime() + 60 * MINUTE).toISOString())
  const taken = ((others ?? []) as Pick<Post, 'post_at'>[]).flatMap((o) => (o.post_at ? [Date.parse(o.post_at)] : []))
  for (const choice of freeBatchTimes(batch, profile.timezone, taken)) {
    const { data, error } = await db
      .from('cutter_posts')
      .update({ slot: choice.slot, post_at: choice.at.toISOString(), spread: null, updated_at: new Date().toISOString() })
      .eq('id', post.id)
      .select('*')
      .single()
    if (!error && data) return data as Post
    if (error?.code !== '23505') throw new Problem('A time could not be saved for the post.', true, 500)
  }
  return update(post.id, { slot: null, post_at: choices[0]?.at.toISOString() ?? null, spread: null })
}

/** A batch's one notification: once every video of it is up and waiting -
 *  or, when some never came (they failed to be made), once the rest have
 *  been sitting there a while (the scheduler's tick, with stragglers). */
async function notifyBatch(profileId: string, batchId: string, stragglers = false): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('status, batch, batch_told, campaign_name, updated_at')
    .eq('profile_id', profileId)
    .eq('batch->>id', batchId)
  const rows = (data ?? []) as Pick<Post, 'status' | 'batch' | 'batch_told' | 'campaign_name' | 'updated_at'>[]
  if (rows.length === 0 || rows.some((r) => r.batch_told)) return
  if (rows.some((r) => r.status === 'uploading' || r.status === 'writing')) return
  const size = rows[0].batch?.size ?? rows.length
  const quiet = rows.every((r) => Date.now() - Date.parse(r.updated_at) > 20 * MINUTE)
  if (rows.length < size && !(stragglers && quiet)) return
  const waiting = rows.filter((r) => r.status === 'waiting')
  await db.from('cutter_posts').update({ batch_told: true }).eq('profile_id', profileId).eq('batch->>id', batchId)
  if (waiting.length === 0) return
  const last = rows.some((r) => r.batch?.last === true)
  await notify(profileId, { ...batchReady(rows[0].campaign_name, waiting.map((r) => r.batch!.date), last), tag: `batch-${batchId}` })
}

/** The next free time of the campaign's own - or a place in today's spread
 *  when the day ran late or it is one more than the campaign's times - or
 *  "as soon as it's ready" when it has no times. A brand's late yes takes
 *  the next time today, or goes at once. */
async function takeSlot(post: Post, profile: Profile, { leadMinutes, todayOnly = false }: { leadMinutes: number; todayOnly?: boolean }): Promise<Post> {
  const times = timesFor(profile.settings.campaigns?.[post.campaign_id], post.campaign_id)
  for (let tries = 0; tries < 5; tries++) {
    const { data: rows } = await db
      .from('cutter_posts')
      .select('slot, spread')
      .eq('profile_id', post.profile_id)
      .eq('campaign_id', post.campaign_id)
      .not('slot', 'is', null)
      .not('status', 'in', '(rejected,failed)')
      .neq('id', post.id)
    const others = (rows ?? []) as OtherPost[]
    const now = new Date()
    let fields: Partial<Post>
    if (todayOnly) {
      const choice = nextSlot({ times, taken: new Set(others.map((o) => o.slot)), now, tz: profile.timezone, leadMinutes, todayOnly })
      fields = choice ? { slot: choice.slot, post_at: choice.at.toISOString(), spread: null } : { slot: null, post_at: null, spread: null }
    } else {
      const choice = pickTime({ times, others, now, tz: profile.timezone, later: post.later, leadMinutes, session: sessionOf(profile.settings.campaigns?.[post.campaign_id]) })
      fields = !choice
        ? { slot: null, post_at: null, spread: null }
        : choice.kind === 'fixed'
          ? { slot: choice.slot, post_at: choice.at.toISOString(), spread: null }
          : { slot: choice.slot, spread: choice.spread }
    }
    const { data, error } = await db
      .from('cutter_posts')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', post.id)
      .select('*')
      .single()
    if (!error && data) {
      const saved = data as Post
      if (!saved.spread) return saved
      // Its place in the day's spread - and every other one's, now there is
      // one more.
      await respread(profile, saved.campaign_id, saved.slot!.slice(0, 10))
      return await reload(saved.id)
    }
    // Another video took that time a moment ago: look again.
    if (error?.code !== '23505') throw new Problem('A time could not be saved for the post.', true, 500)
  }
  throw new Problem('A free time could not be found for the post.', true, 500)
}

async function reload(id: string): Promise<Post> {
  const { data } = await db.from('cutter_posts').select('*').eq('id', id).single()
  if (!data) throw new Problem('The post is gone.', false, 404)
  return data as Post
}

/** Sets the times of one campaign's spread videos for a day: late ones
 *  evenly from half an hour after the first came in until midnight, extra
 *  ones evenly between the campaign's last time and midnight. Ones already
 *  in Postiz keep their time; the rest move, so a batch still coming in
 *  stays evenly divided. */
async function respread(profile: Profile, campaignId: string, date: string): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, spread, post_at, status, creating_at, created_at')
    .eq('profile_id', profile.id)
    .eq('campaign_id', campaignId)
    .like('slot', `${date} +%`)
    .not('status', 'in', '(rejected,failed)')
    .order('created_at', { ascending: true })
  const rows = (data ?? []) as Pick<Post, 'id' | 'spread' | 'post_at' | 'status' | 'creating_at' | 'created_at'>[]
  const times = timesFor(profile.settings.campaigns?.[campaignId], campaignId)
  const now = Date.now()
  for (const kind of ['late', 'extra'] as const) {
    const members = rows.filter((r) => r.spread === kind)
    if (members.length === 0) continue
    const start =
      kind === 'late'
        ? Math.min(...members.map((m) => Date.parse(m.created_at))) + 20 * MINUTE
        : (lastTimeToday(times, date, profile.timezone) ?? now)
    const end = spreadEnd(start, date, profile.timezone, spreadUntil(profile.settings.campaigns?.[campaignId]))
    const placed = spreadDay(
      members.map((m) => ({
        id: m.id,
        at: m.post_at ? Date.parse(m.post_at) : null,
        locked: ['scheduled', 'posted', 'error'].includes(m.status) || Boolean(m.creating_at),
      })),
      // Random until the spread's end, at least 15 minutes apart (slots.ts spreadDay, spreadEnd).
      { start, end, now, leadMs: 5 * MINUTE, minGapMs: 15 * MINUTE },
    )
    for (const m of members) {
      const at = placed.get(m.id)
      if (at === undefined || (m.post_at && Math.abs(Date.parse(m.post_at) - at) < 30_000)) continue
      await db
        .from('cutter_posts')
        .update({ post_at: new Date(at).toISOString(), updated_at: new Date().toISOString() })
        .eq('id', m.id)
        .is('creating_at', null)
    }
  }
}

/** A "straight away" video in the day's spread goes to Postiz once the
 *  batch has stopped coming in - no other video of its campaign in the last
 *  ten minutes - so the spread is settled first. Or when its time is close. */
async function settled(post: Post): Promise<boolean> {
  if (post.post_at && Date.parse(post.post_at) - Date.now() < 15 * MINUTE) return true
  const since = new Date(Date.now() - 10 * MINUTE).toISOString()
  const { count } = await db
    .from('cutter_posts')
    .select('id', { count: 'exact', head: true })
    .eq('profile_id', post.profile_id)
    .eq('campaign_id', post.campaign_id)
    .neq('id', post.id)
    .eq('by_hand', false)
    .not('status', 'in', '(rejected,failed)')
    .or(`created_at.gt.${since},status.in.(uploading,writing)`)
  return (count ?? 0) === 0
}

/** How the account a Trial reel goes out on writes its own captions: the
 *  rules and the captions of his other posts on it, newest first - his own
 *  campaign for that account (ZIADTPS for Ziad Issa). Always one for a trial,
 *  empty when the account has nothing else posted (still written without
 *  "no words needed", and never again for it); null for any other post. */
async function voiceFor(post: Pick<Post, 'profile_id' | 'campaign_id' | 'accounts' | 'batch'>): Promise<AccountVoice | null> {
  if (!post.batch?.trial) return null
  const account = post.accounts?.[0]
  let id = account?.id
  let name = account?.name
  if (!id) {
    const { data: profileRow } = await db.from('cutter_profiles').select('settings, accounts').eq('id', post.profile_id).single()
    const profile = profileRow as Pick<Profile, 'settings' | 'accounts'> | null
    id = profile?.settings.campaigns?.[post.campaign_id]?.accounts?.[0]
    name = profile?.accounts.find((a) => a.id === id)?.name
  }
  const empty: AccountVoice = { name: name ?? 'his account', rules: '', hashtags: [], examples: [] }
  if (!id) return empty
  const { data } = await db
    .from('cutter_posts')
    .select('caption, rules, status')
    .eq('profile_id', post.profile_id)
    .neq('campaign_id', post.campaign_id)
    .contains('accounts', JSON.stringify([{ id }]))
    .not('caption', 'is', null)
    .not('status', 'in', '(rejected,failed)')
    .order('created_at', { ascending: false })
    .limit(30)
  const rows = ((data ?? []) as Pick<Post, 'caption' | 'rules' | 'status'>[]).filter((r) => !r.rules?.voice)
  if (rows.length === 0) return empty
  // The rules he wrote last for it, and what actually went out first.
  const ruled = rows.find((r) => r.rules?.rules?.trim())
  const posted = [...rows.filter((r) => r.status === 'posted'), ...rows.filter((r) => r.status !== 'posted')]
  return {
    name: name ?? 'his account',
    rules: ruled?.rules.rules ?? '',
    hashtags: ruled?.rules.hashtags ?? [],
    examples: [...new Set(posted.map((r) => (r.caption ?? '').trim()).filter(Boolean))].slice(0, 10),
  }
}

/** Trial reels' captions written before their account's voice was used (or
 *  under an older ACCOUNT_VOICE) are marked to be written again, so none
 *  goes out with the wrong one - "no words needed", food hashtags (his ask,
 *  2026-11-06: "rewrite all these captions that have been made"). Not one
 *  within half an hour of going out, nor one being written already. */
async function markTrialCaptions(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, rules, post_at, error')
    .eq('batch->>trial', 'true')
    .in('status', ['waiting', 'approved', 'scheduled'])
    .not('caption', 'is', null)
    .eq('rules->>caption', 'claude')
    .limit(200)
  const soon = now + 30 * MINUTE
  const old = ((data ?? []) as Pick<Post, 'id' | 'rules' | 'post_at' | 'error'>[]).filter(
    (r) => (r.rules.voice ?? 0) < ACCOUNT_VOICE && r.error !== REWRITING && (!r.post_at || Date.parse(r.post_at) > soon),
  )
  for (const row of old) {
    await db
      .from('cutter_posts')
      .update({ error: REWRITING, attempts: 0, updated_at: new Date(now).toISOString() })
      .eq('id', row.id)
      .is('creating_at', null)
  }
}

async function writeCaption(
  apiKey: string | null,
  post: Pick<Post, 'campaign_name' | 'rules' | 'headline' | 'transcript' | 'about'>,
  stills: string[] = [],
  /** The caption this video went out with before, when this is a repost. */
  previous: string | null = null,
  /** A Trial reel: its account's own way of writing captions (voiceFor). */
  voice: AccountVoice | null = null,
): Promise<Partial<Post>> {
  if (!apiKey) throw new Problem('Your Anthropic key is missing - paste it in Settings, Posting.')
  if (apiKey === FAKE_CLAUDE) {
    const fake = fakeCaption(post.transcript || post.about || '', post.headline ?? '')
    return {
      caption: finishCaption(fake.caption, post.rules.hashtags, post.rules.add),
      title: finishTitle(fake.title, [post.campaign_name]),
      ...(voice ? { rules: { ...post.rules, voice: ACCOUNT_VOICE } } : {}),
    }
  }
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 2 * MINUTE })
  const request = {
    model: MODEL,
    max_tokens: 4000,
    system: CAPTION_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: CAPTION_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          ...stills.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
          {
            type: 'text',
            text: captionRequest({
              campaignName: post.campaign_name,
              rules: post.rules.rules,
              hashtags: post.rules.hashtags,
              headline: post.headline ?? '',
              transcript: post.transcript ?? '',
              about: post.about ?? '',
              stills: stills.length,
              voice,
            }) + variationNote(previous),
          },
        ],
      },
    ],
  }
  let response
  try {
    // A declined request is tried again on another model by Anthropic
    // itself, rather than coming back empty.
    response = await client.beta.messages.create({
      ...request,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    } as never)
  } catch (error) {
    if (error instanceof Anthropic.BadRequestError && /fallback/i.test(error.message)) {
      response = await client.beta.messages.create(request as never).catch(anthropicProblem)
    } else anthropicProblem(error)
  }
  const message = response as { stop_reason: string; content: { type: string; text?: string }[] }
  const said = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  let parsed: { caption?: unknown; title?: unknown } = {}
  try {
    parsed = JSON.parse(said)
  } catch {
    parsed = {}
  }
  if (message.stop_reason === 'refusal' || typeof parsed.caption !== 'string' || !parsed.caption.trim()) {
    // Left for him to write rather than posted with nothing.
    return { caption: '', title: finishTitle('', [post.headline ?? '', post.campaign_name]), error: "Claude didn't write this caption - write it here." }
  }
  return {
    caption: finishCaption(parsed.caption, [...post.rules.hashtags, ...(voice?.hashtags ?? [])], post.rules.add),
    title: finishTitle(typeof parsed.title === 'string' ? parsed.title : '', [post.headline ?? '', post.campaign_name]),
    // Written in its account's voice: not written again for it.
    ...(voice ? { rules: { ...post.rules, voice: ACCOUNT_VOICE } } : {}),
  }
}

function anthropicProblem(error: unknown): never {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    throw new Problem("Your Anthropic key didn't work - paste it again in Settings, Posting.")
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError || error instanceof Anthropic.APIConnectionError) {
    throw new Problem('Claude is busy right now.', true)
  }
  if (error instanceof Anthropic.APIError) throw new Problem(`Claude said: ${error.message}`)
  throw new Problem(`Claude could not be reached (${error instanceof Error ? error.message : String(error)}).`, true)
}

/** Puts an approved post into Postiz, at its time - or, if that time has
 *  gone while it waited, the next one (a brand-approved post takes the next
 *  time today, or goes at once). */
/** How many posts each account already has on a day (limits.ts usedOn). */
async function usedForDay(profile: Profile, date: string, exceptId: string, batchOnly = false): Promise<Record<string, number>> {
  const around = new Date(zoned(date, '12:00', profile.timezone).getTime())
  let query = db
    .from('cutter_posts')
    .select('post_at, status, accounts')
    .eq('profile_id', profile.id)
    .in('status', ['scheduled', 'posted'])
    .neq('id', exceptId)
  // Batch videos only (Limit.batch).
  if (batchOnly) query = query.not('batch', 'is', null)
  const { data } = await query
    .gte('post_at', new Date(around.getTime() - 36 * 60 * MINUTE).toISOString())
    .lte('post_at', new Date(around.getTime() + 36 * 60 * MINUTE).toISOString())
  return usedOn((data ?? []) as { post_at: string | null; status: string; accounts: PostAccount[] }[], date, (iso) => localDate(new Date(iso), profile.timezone))
}

async function schedule(start: Post): Promise<Post> {
  let post = start
  const { data: profileRow } = await db.from('cutter_profiles').select('*').eq('id', post.profile_id).single()
  const profile = profileRow as Profile
  const keys = await keysFor(profile.id)
  if (!post.caption?.trim()) throw new Problem(post.rules.caption === 'paste' ? 'Paste the caption first.' : 'Write the caption first.')

  const soon = Date.now() + 2 * MINUTE
  if (post.spread && post.rules.approval !== 'brand') {
    // Settled first, then at its place in the day's spread as it is now.
    if (post.rules.approval === 'direct' && !(await settled(post))) {
      return update(post.id, { retry_at: new Date(Date.now() + 5 * MINUTE).toISOString() })
    }
    await respread(profile, post.campaign_id, post.slot!.slice(0, 10))
    post = await reload(post.id)
  } else {
    if (!post.post_at || new Date(post.post_at).getTime() < soon) {
      if (post.slot) {
        const brand = post.rules.approval === 'brand'
        post = await takeSlot(post, profile, { leadMinutes: 3, todayOnly: brand })
      } else {
        post = await update(post.id, { post_at: null })
      }
    }
  }
  const now = !post.post_at
  const date = now ? new Date().toISOString() : post.post_at!

  // The campaign's most a day (the brand's): a day already holding that many
  // of its posts sends this one to the first day with room, same time of day.
  const most = profile.settings.campaigns?.[post.campaign_id]?.mostPerDay
  if (most) {
    const moved = await toDayWithRoom(post, profile, date, most)
    if (moved) return moved
  }

  // A batch video waits here, ready, until half a day before its time - not
  // into Postiz the moment it is made: a night's videos for days ahead used
  // all of Postiz's hour, and his own posts couldn't get in (2026-10-27). One
  // that may be in Postiz already (creating_at, Buffer) goes on.
  const goesIn = new Date(date).getTime() - BATCH_LEAD_MS
  if (post.batch && !now && goesIn > Date.now() && !post.creating_at && !post.buffer_ids) {
    return update(post.id, { retry_at: new Date(goesIn).toISOString(), error: null, attempts: 0 })
  }

  // A batch video leaves out the accounts that take only his own new videos,
  // or have had their batch videos for the day (Limit.batch) - not held: the
  // next batch video is as good. None left: it goes nowhere.
  if (post.batch?.each) {
    // An account that takes fewer of this batch's videos a day than it makes
    // (BatchInfo.each) takes only its share of them, spread over the day.
    const { keep, left } = batchTakers(post.accounts, post.batch)
    if (left.length > 0) {
      if (keep.length === 0) return update(post.id, { status: 'rejected', error: 'Not one of the accounts it goes to takes this one of the day.', retry_at: null, attempts: 0 })
      post = await update(post.id, { accounts: keep })
    }
  }
  if (post.batch) {
    const day = localDate(new Date(date), profile.timezone)
    const { keep, left } = batchRoom(post.accounts, profile.settings.limits, await usedForDay(profile, day, post.id, true))
    if (left.length > 0) {
      const note = batchLeftNote(left, profile.settings.limits)
      if (keep.length === 0) return update(post.id, { status: 'rejected', error: note, retry_at: null, attempts: 0 })
      post = await update(post.id, { accounts: keep })
    }
  }

  // A paused or full account does not go in this group: it is held on the post
  // and goes out by itself once it is free (releaseHeld). The others go as
  // planned. Everything held keeps the post queued, untouched.
  const used = await usedForDay(profile, localDate(new Date(date), profile.timezone), post.id)
  const { send, held } = split(post.accounts, profile.settings.limits, used)
  if (send.length === 0) {
    return update(post.id, { accounts: held, error: heldNote(held), retry_at: new Date(Date.now() + 30 * MINUTE).toISOString(), attempts: 0 })
  }
  const scheduled = async (fields: Partial<Post>) => {
    const row = await updateIf(post.id, 'approved', {
      status: 'scheduled',
      accounts: [...send, ...held],
      post_at: date,
      creating_at: null,
      error: heldNote(held),
      attempts: 0,
      retry_at: null,
      checks: 0,
      checked_at: null,
      ...fields,
    })
    if (row) return row
    // He stopped it, took it back or replaced it (Add music) while it was
    // being put into Postiz: it stays as he left it, and what this run just
    // created in Postiz goes again - or it would have gone out anyway.
    const current = await reload(post.id)
    const made = fields.postiz_ids ?? []
    if (made.length > 0 && current.status !== 'scheduled') await deleteScheduled(keys.postiz, { ...current, postiz_ids: made }).catch(() => {})
    return current
  }
  if (profile.settings.via === 'buffer') return scheduleViaBuffer(profile, post, send, now ? null : new Date(date).getTime(), scheduled)

  // YouTube's daily limit (Postiz's) is used up from the afternoon in
  // California. A YouTube copy due then goes through Buffer at its own time
  // when Buffer has that channel (its own limit); if not, or if Buffer turns
  // it down, the next day in the good hours, as its own Postiz post
  // (youtubeTime) - the other accounts go at the time either way.
  const at = now ? Date.now() : new Date(date).getTime()
  if (youtubeTime(at) > at) {
    const viaBuffer = send.filter((a) => a.platform === 'youtube' && !post.buffer_ids?.[a.id] && backupFor(profile)[a.id])
    if (viaBuffer.length > 0) {
      const handed = await toBuffer(profile, post, viaBuffer, now ? null : at, await bufferRoom(profile)).catch((error) => {
        console.error('YouTube through Buffer failed', post.id, error instanceof Error ? error.message : String(error))
        return null
      })
      if (handed) post = handed.post
    }
  }

  // The accounts already sent through Buffer stay there.
  const toPostiz = send.filter((account) => !post.buffer_ids?.[account.id])
  if (toPostiz.length === 0) return scheduled({})

  let youtubeAt = youtubeTime(at)
  const later = youtubeAt > at ? toPostiz.filter((a) => a.platform === 'youtube') : []
  // Apart from the account's other YouTube posts that day.
  if (later.length > 0) youtubeAt = clearOfTaken(youtubeAt, await youtubeTaken(post, later.map((a) => a.id), youtubeAt), goodHoursEnd(youtubeAt))
  const onTime = toPostiz.filter((a) => !later.includes(a))
  const youtubeDate = new Date(youtubeAt).toISOString()
  const youtubeNote = later.length > 0 ? `YouTube goes ${new Intl.DateTimeFormat('en-US', { timeZone: profile.timezone, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(youtubeAt))} - its daily limit is used up in the evening.` : null
  const groups = [
    ...(onTime.length > 0 ? [{ accounts: onTime, type: now ? 'now' : 'schedule', date }] : []),
    ...(later.length > 0 ? [{ accounts: later, type: 'schedule', date: youtubeDate, at: youtubeDate }] : []),
  ]
  const withNote = (refs: { postId: string; integration: string; at?: string }[]) =>
    scheduled({ postiz_ids: refs, ...(youtubeNote ? { error: [heldNote(held), youtubeNote].filter(Boolean).join(' ') } : {}) })

  try {
    if (!post.media) {
      // The tries before that ended this way - the note still on the post -
      // were the platform stopping the run mid-upload, a video too big to go
      // in within a run's time. After MAX_ATTEMPTS of those it is not going
      // to: back to him with the reason, like any other failure.
      if (post.error === UPLOADING && post.attempts >= MAX_ATTEMPTS) {
        throw new Problem(`The video could not be put into Postiz in ${post.attempts} tries - the upload never finished. It may be too big.`)
      }
      // This try is counted before the upload, not after it: a run stopped
      // mid-upload never reached failed(), so it was never counted, and the
      // same video was put into Postiz again every tick, for ever (audit B3).
      // failed() adds one to the post as this run claimed it - this number.
      post = await update(post.id, { attempts: post.attempts + 1, error: UPLOADING })
    }
    // The server keeps its copy while Buffer may still fetch it (an account
    // handed to Buffer, or one Buffer backs up).
    if (!post.media) post = await mediaInPostiz(keys.postiz, post, Boolean(post.buffer_ids) || toPostiz.some((a) => backupFor(profile)[a.id]))
    // A part already in Postiz - saved as soon as it was made, or found there
    // after a run that stopped half-way - is never made twice.
    const made: { postId: string; integration: string; at?: string }[] = [...(post.postiz_ids ?? [])]
    const has = (group: (typeof groups)[number]) => group.accounts.every((a) => made.some((ref) => ref.integration === a.id))
    if (post.creating_at) {
      try {
        for (const group of groups.filter((g) => !has(g))) {
          const refs = await findCreated(keys.postiz, { ...post, accounts: group.accounts }, createdAround(group, post.creating_at))
          if (refs) made.push(...refs.map((ref) => (group.at ? { ...ref, at: group.at } : ref)))
        }
      } catch (error) {
        // Postiz couldn't be looked in: the mark stays for the next run
        // (failed), or that run would post without looking - twice.
        if (error && typeof error === 'object') (error as { keepMark?: boolean }).keepMark = true
        throw error
      }
    }
    if (groups.every(has)) return withNote(made)
    // The mark is also the date a post sent now goes in with (created.ts): a
    // run stopped after creating it looked for it around its own, later
    // "now", found nothing, and the same video went out twice.
    const creatingAt = new Date().toISOString()
    await update(post.id, { creating_at: creatingAt })
    const media = post.media!
    for (const group of groups.filter((g) => !has(g))) {
      const created = await postiz<{ postId: string; integration: string }[]>(keys.postiz, 'POST', '/posts', {
        type: group.type,
        date: sentDate(group, creatingAt),
        shortLink: false,
        tags: [],
        posts: group.accounts.map((account) => {
          const text = textFor(post, account.id)
          return {
            integration: { id: account.id },
            value: [{ content: text.caption, image: [withCover(media, post.id, account.id, post.duration)] }],
            settings: settingsFor(account.platform, finishTitle(text.title ?? '', [post.headline ?? '', post.campaign_name]), instagramPlace(profile.settings, post.campaign_id), post.batch?.trial === true),
          }
        }),
      }, needOf(post))
      made.push(...(Array.isArray(created) ? created : []).map((ref) => (group.at ? { ...ref, at: group.at } : ref)))
      if (groups.length > 1) await update(post.id, { postiz_ids: made })
    }
    return withNote(made)
  } catch (error) {
    if (!(error instanceof PostizProblem)) throw error
    // Postiz can't post it: the accounts Buffer backs up go through Buffer,
    // at the same time; the rest wait for Postiz as before.
    // Never a Trial reel: Buffer would post it as a normal Reel, to his followers.
    const covered = post.batch?.trial ? [] : toPostiz.filter((a) => backupFor(profile)[a.id])
    if (covered.length === 0) throw error
    const at = now ? Date.now() : new Date(date).getTime()
    // Postiz not asked - this hour's share of its requests is used: it is
    // asked again once the hour is out (failed), not left until a few hours
    // before its time (2026-10-26: 80 of his friend's sat there all day).
    if (error instanceof PostizWait && at - Date.now() > 60 * MINUTE) throw error
    if (at - Date.now() > HAND_AHEAD_MS) {
      // Not due for a while: Postiz gets another go once it answers again
      // (probePostiz, a tick's one question every half hour) or nearer its
      // time, and Buffer takes it then if Postiz still can't - Buffer's free
      // plan holds only 10 posts a channel.
      return update(post.id, {
        error: `${POSTIZ_WAIT} (${error.message})`,
        retry_at: new Date(at - HAND_AHEAD_MS).toISOString(),
        attempts: 0,
        creating_at: null,
      })
    }
    const handed = await toBuffer(profile, post, covered, now ? null : at, await bufferRoom(profile))
    post = handed.post
    if (toPostiz.every((a) => post.buffer_ids?.[a.id])) return scheduled({})
    const through = covered.filter((a) => post.buffer_ids?.[a.id]).map(userName)
    const note = [
      error.message,
      through.length > 0 ? `Sent through Buffer to ${through.join(', ')}.` : '',
      handed.full.length > 0 ? `Buffer holds ${BUFFER_QUEUE} at a time for ${handed.full.join(', ')} - it goes in as soon as one is out.` : '',
      ...handed.problems,
    ]
      .filter(Boolean)
      .join(' ')
    // A backed-up account still to go - its Buffer channel full, or Buffer
    // turned it down - stays approved and is tried again shortly (Postiz
    // first, then Buffer): never sent back to him for being full, only once
    // Buffer has turned it down MAX_ATTEMPTS times. One try a run: from the
    // post as this run found it, not the count the upload wrote above.
    const attempts = handed.problems.length > 0 ? start.attempts + 1 : start.attempts
    if (covered.some((a) => !post.buffer_ids?.[a.id]) && attempts < MAX_ATTEMPTS) {
      return update(post.id, { error: note, retry_at: new Date(Date.now() + 10 * MINUTE).toISOString(), attempts, creating_at: null })
    }
    throw new PostizProblem(note, error.later, error.status)
  }
}

/** A login posting through Buffer only: every account of the post goes
 *  through Buffer at its time (null: now). Buffer's free plan holds 10 posts
 *  a channel, so one goes in only HAND_AHEAD_MS (6 h) before its time; a
 *  channel that is full, or a refusal, is tried again in 10 minutes. */
async function scheduleViaBuffer(
  profile: Profile,
  start: Post,
  send: PostAccount[],
  dueAt: number | null,
  scheduled: (fields: Partial<Post>) => Promise<Post>,
): Promise<Post> {
  let post = start
  // A Trial reel through Buffer would go to his followers as a normal Reel.
  if (post.batch?.trial) throw new Problem("Trial reels need Postiz - Buffer would post them as normal Reels to your followers.")
  const left = send.filter((a) => !post.buffer_ids?.[a.id])
  if (left.length === 0) return scheduled({})
  if (dueAt !== null && dueAt - Date.now() > HAND_AHEAD_MS) {
    return update(post.id, { retry_at: new Date(dueAt - HAND_AHEAD_MS).toISOString(), error: null, attempts: 0, creating_at: null })
  }
  const handed = await toBuffer(profile, post, left, dueAt, await bufferRoom(profile))
  post = handed.post
  if (send.every((a) => post.buffer_ids?.[a.id])) return scheduled({})
  const missing = send.filter((a) => !backupFor(profile)[a.id]).map((a) => a.name)
  const note = [
    missing.length > 0 ? `${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not in Buffer any more - reconnect in Buffer, then Refresh accounts.` : '',
    handed.full.length > 0 ? `Buffer holds ${BUFFER_QUEUE} at a time for ${handed.full.join(', ')} - it goes in as soon as one is out.` : '',
    ...handed.problems,
  ]
    .filter(Boolean)
    .join(' ')
  const attempts = handed.problems.length > 0 || missing.length > 0 ? post.attempts + 1 : post.attempts
  if (attempts < MAX_ATTEMPTS) return update(post.id, { error: note, retry_at: new Date(Date.now() + 10 * MINUTE).toISOString(), attempts, creating_at: null })
  throw new Problem(note || "Buffer didn't take it.", true)
}

interface PostizPost {
  id: string
  content?: string
  publishDate?: string
  releaseURL?: string
  state?: string
  /** Why it failed, in the platform's words as Postiz curates them. */
  error?: string | null
  integration?: { id?: string; providerIdentifier?: string; name?: string }
}

async function postsAround(key: string, from: number, to: number, need: PostizNeed = 'post'): Promise<PostizPost[]> {
  const query = `?startDate=${encodeURIComponent(new Date(from).toISOString())}&endDate=${encodeURIComponent(new Date(to).toISOString())}`
  const result = await postiz<{ posts?: PostizPost[] }>(key, 'GET', `/posts${query}`, undefined, need)
  return result?.posts ?? []
}

/** Posts to these accounts already in Postiz around `at` (created.ts says
 *  where) - made by a run that stopped before it could record them. */
async function findCreated(key: string, post: Post, at: number): Promise<{ postId: string; integration: string }[] | null> {
  const found = await postsAround(key, at - 60 * MINUTE, at + 60 * MINUTE, needOf(post))
  const ours = new Set(post.accounts.map((a) => a.id))
  const matches = found.filter((p) => p.integration?.id && ours.has(p.integration.id) && isCreatedAround(p.publishDate, at))
  return matches.length > 0 ? matches.map((p) => ({ postId: p.id, integration: p.integration!.id! })) : null
}

async function failed(post: Post, error: unknown): Promise<void> {
  const problem = error instanceof Problem ? error : new Problem(error instanceof Error ? error.message : String(error), true)
  // Not asked at all (PostizWait): no try spent - a post never goes back to
  // him for waiting out Postiz's hour.
  const attempts = error instanceof PostizWait ? post.attempts : post.attempts + 1
  // Postiz counts requests by the hour, so "too many" waits it out - this
  // login's other posts too, for the rest of this run.
  const busy = problem.status === 429
  const free = error instanceof PostizWait ? error.until : Date.now() + 15 * MINUTE
  const busyKey = error instanceof PostizWait && error.batchOnly ? `${post.profile_id}|batch` : post.profile_id
  if (busy) postizBusy.set(busyKey, Math.max(postizBusy.get(busyKey) ?? 0, free))
  if (problem.later && attempts < (busy ? MAX_ATTEMPTS * 2 : MAX_ATTEMPTS)) {
    const wait = busy ? Math.max(5 * MINUTE, free - Date.now()) : [2, 5, 10, 20, 30][Math.min(attempts - 1, 4)] * MINUTE
    // creating_at cleared: while it is set, Take back says the post is going
    // to Postiz this moment, and it could stay set through a whole outage.
    // (Kept when it was the look for what a stopped run left in Postiz that
    // failed: cleared, the next run would post it again without looking.)
    const mark = (error as { keepMark?: boolean } | null)?.keepMark ? {} : { creating_at: null }
    await update(post.id, { error: `${problem.message} Trying again by itself.`, attempts, retry_at: new Date(Date.now() + wait).toISOString(), ...mark })
    return
  }
  if (problem.later && post.status === 'approved' && attempts < LATER_GIVE_UP) {
    // Postiz (or the network) still not answering after an hour of tries:
    // an approved post stays approved and is tried every half hour, for a
    // day. Sent back to To approve, 25 posts came back for nothing in every
    // outage, and again an hour after he approved them again.
    // "Too many": tried again the moment Postiz's hour is out, like the rest -
    // half an hour on, it came after them and its time went by.
    await update(post.id, {
      error: `${problem.message} Trying again ${busy ? 'by itself' : 'every half hour'}.`,
      attempts,
      retry_at: new Date(Date.now() + (busy ? Math.max(5 * MINUTE, free - Date.now()) : 30 * MINUTE)).toISOString(),
      ...((error as { keepMark?: boolean } | null)?.keepMark ? {} : { creating_at: null }),
    })
    return
  }
  if (post.status === 'approved') {
    // Back to him, with the reason, so he can fix it and approve again.
    // (Not one he stopped meanwhile: that stays stopped.)
    if (!(await updateIf(post.id, 'approved', { status: 'waiting', error: problem.message, attempts, retry_at: null, creating_at: null }))) return
    await notifyWaiting(post.profile_id)
    return
  }
  if (!(await updateIf(post.id, post.status, { status: 'failed', error: problem.message, attempts, retry_at: null, slot: null, post_at: null, spread: null }))) return
  await notify(post.profile_id, {
    title: `${post.campaign_name}: a post failed`,
    body: `${problem.message} Tap to post it yourself, or let the Cutter try again.`,
    tag: `failed-${post.id}`,
    url: missedLink(post),
  })
}

// --- What he does on the Posts screen -----------------------------------------

async function ownPost(profile: Profile, id: unknown): Promise<Post> {
  if (typeof id !== 'string') throw new Problem('Which post?')
  const { data } = await db.from('cutter_posts').select('*').eq('id', id).eq('profile_id', profile.id).maybeSingle()
  if (!data) throw new Problem('That post is gone.', false, 404)
  return data as Post
}

/** His edits: caption, title and time. A time he picks is his, not a slot. */
function edits(post: Post, body: Record<string, unknown>): Partial<Post> {
  const fields: Partial<Post> = {}
  if (typeof body.caption === 'string') fields.caption = finishCaption(body.caption, post.rules.caption === 'paste' ? [] : post.rules.hashtags, post.rules.add)
  if (typeof body.title === 'string') fields.title = body.title.slice(0, 100)
  if (body.captions !== undefined) {
    const hashtags = post.rules.caption === 'paste' ? [] : post.rules.hashtags
    fields.captions = cleanCaptions(body.captions, (c) => finishCaption(c, hashtags, post.rules.add))
  }
  if (typeof body.at === 'string') {
    const at = Date.parse(body.at)
    if (!Number.isFinite(at)) throw new Problem('That time is not a real time.')
    fields.post_at = new Date(at).toISOString()
    fields.slot = null
    fields.spread = null
  }
  return fields
}

async function listPosts(profile: Profile): Promise<Response> {
  const since = new Date(Date.now() - 3 * 24 * 60 * MINUTE).toISOString()
  // Every post still to go, whatever else there is - then the recent
  // finished ones. In one list, newest first and cut at 300, a Stop or a
  // Start over (hundreds of rejected rows at once) pushed scheduled and
  // waiting posts off the end: 15 scheduled and 3 waiting were missing from
  // the friend's Posts screen on 2026-10-23.
  const [live, done] = await Promise.all([
    db
      .from('cutter_posts')
      .select('*')
      .eq('profile_id', profile.id)
      .or(`status.in.(uploading,writing,waiting,approved,failed),and(status.eq.scheduled,post_at.gt.${since})`)
      .order('created_at', { ascending: false })
      .limit(1000),
    db
      .from('cutter_posts')
      .select('*')
      .eq('profile_id', profile.id)
      .in('status', ['posted', 'rejected', 'error', 'scheduled'])
      .or(`created_at.gt.${since},post_at.gt.${since}`)
      .order('created_at', { ascending: false })
      .limit(300),
  ])
  if (live.error || done.error) throw new Problem('The posts could not be read.', true, 500)
  const seen = new Set<string>()
  const posts = [...((live.data ?? []) as Post[]), ...((done.data ?? []) as Post[])]
    .filter((p) => !seen.has(p.id) && seen.add(p.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  // Anything stuck mid-way gets a nudge, without waiting for the scheduler -
  // the soonest to go out first, as the scheduler does: newest first, the
  // nudges spent Postiz's hour on videos days off while one due that evening
  // waited, and went out late (2026-10-26).
  const stuck = posts
    .filter(
      (p) =>
        (p.status === 'writing' || p.status === 'approved') &&
        (!p.retry_at || new Date(p.retry_at).getTime() <= Date.now()) &&
        Date.now() - new Date(p.updated_at).getTime() > 2 * MINUTE,
    )
    .sort((a, b) => (a.post_at ?? '').localeCompare(b.post_at ?? ''))
  for (const p of stuck.filter((p) => !postizBusyFor(profile.id, Boolean(p.batch))).slice(0, 3)) later(advance(p.id))
  const links = await Promise.all(posts.map(watchLink))
  return reply({ posts: posts.map((p, i) => ({ ...postView(p), videoUrl: links[i] })), now: new Date().toISOString() })
}

/** Where the phone plays a post's video: Postiz's copy once it has one;
 *  before that the server's own, signed - a batch video waits here until
 *  half a day before its time and was made by the Cutter server, so it had
 *  no copy he could watch and To approve said "no copy" (2026-10-29). The
 *  link stays the same for hours, so the list read every 15 seconds doesn't
 *  start a playing video over. */
async function watchLink(post: Post): Promise<string | null> {
  if (post.media?.path) return post.media.path
  // Also one that didn't go out, or that he posts himself: he saves it from here.
  const his = missed(post) || Boolean(post.error?.startsWith(SELF_NOTE))
  if (post.parts === 0 || (!his && !['writing', 'waiting', 'approved', 'scheduled'].includes(post.status))) return null
  const window = 6 * 60 * MINUTE
  return videoUrl(post, (Math.floor(Date.now() / window) + 2) * window)
}

/** Takes a scheduled post back out of Postiz: every post it made. Accounts
 *  linked late are scheduled as their own group (attachAccounts), so deleting
 *  only the first id would leave those posts to go out. Ids after the first
 *  may already be gone with their group; only a refusal that matters stops it. */
async function deleteScheduled(key: string, post: Post): Promise<void> {
  const ids = [...new Set((post.postiz_ids ?? []).map((ref) => ref.postId))]
  for (const [n, id] of ids.entries()) {
    try {
      await postiz(key, 'DELETE', `/posts/${id}`, undefined, needOf(post))
    } catch (error) {
      if (n === 0 || !(error instanceof Problem) || error.status !== 400) throw error
    }
  }
}

/** What a post he posted himself says (the phone reads it too). */
const SELF_NOTE = 'You posted it yourself'

/** A post that didn't go out, or not to every account - as the phone's
 *  postsList.missedPost. */
function missed(post: Pick<Post, 'status' | 'error'>): boolean {
  return post.status === 'failed' || post.status === 'error' || (post.status === 'posted' && Boolean(post.error?.startsWith('Not posted to')))
}

async function act(profile: Profile, action: string, body: Record<string, unknown>): Promise<Response> {
  const post = await ownPost(profile, body.id)
  switch (action) {
    case 'edit': {
      if (!['waiting', 'failed'].includes(post.status)) throw new Problem('Take it back from Postiz first to change it.')
      return reply({ post: postView(await update(post.id, edits(post, body))) })
    }
    case 'approve': {
      if (post.status !== 'waiting') return reply({ post: postView(post) })
      const fields = edits(post, body)
      const caption = fields.caption ?? post.caption
      if (!caption?.trim()) throw new Problem(post.rules.caption === 'paste' ? 'Paste the caption first.' : 'Write the caption first.')
      const approved = await update(post.id, { ...fields, status: 'approved', ready_at: null, error: null, attempts: 0, retry_at: null })
      // Straight away when it can; if not, the scheduler keeps at it.
      await advance(approved.id)
      // His third yes in a batch: the rest of it goes too.
      const alsoApproved = await approveRestOfBatch(approved)
      return reply({ post: postView(await ownPost(profile, post.id)), alsoApproved })
    }
    case 'ready': {
      // Approved, but held here until he taps Post (approve) - so he can save
      // the video first. Nothing sends a waiting post.
      if (post.status !== 'waiting') return reply({ post: postView(post) })
      const fields = edits(post, body)
      const caption = fields.caption ?? post.caption
      if (!caption?.trim()) throw new Problem(post.rules.caption === 'paste' ? 'Paste the caption first.' : 'Write the caption first.')
      return reply({ post: postView(await update(post.id, { ...fields, ready_at: new Date().toISOString(), error: null })) })
    }
    case 'reject': {
      // One whose time has gone is out, or going this moment: taking it out
      // of Postiz now would pull a published post - the same guard as
      // unschedule. The phone checks this too before replacing a post.
      if (post.status === 'scheduled' && post.post_at && new Date(post.post_at).getTime() < Date.now()) throw new Problem('It has already gone out.')
      // Out of Buffer first: a post there goes whatever Postiz does.
      if (post.buffer_ids) await dropFromBuffer(profile, post)
      let stopping: string | null = null
      if (post.status === 'scheduled' && post.postiz_ids?.[0]) {
        const { postiz: key } = await keysFor(profile.id)
        try {
          await deleteScheduled(key, post)
        } catch (error) {
          // Gone through Buffer while Postiz is down: Postiz lets go of it later (unpostStopped).
          if (!viaBufferOnly(post) || !(error instanceof PostizProblem)) throw error
          stopping = STOPPING
        }
      }
      // Its parts, or the copy kept for a Buffer backup.
      await removeParts(post).catch(() => {})
      // He turned a batch video down in To approve: the batch makes another
      // in its place (batchRun dislikedBy) - unlike a stop, an edit or a new
      // version, which all reject too.
      const disliked = body.disliked === true && post.batch ? { batch: { ...post.batch, disliked: true } } : {}
      return reply({ post: postView(await update(post.id, { status: 'rejected', error: stopping, retry_at: null, ...disliked, ...(stopping ? { attempts: 0 } : {}) })) })
    }
    case 'unschedule': {
      // Approved is scheduled to him (the Posts screen lists them together):
      // either comes back to To approve.
      if (post.status !== 'scheduled' && post.status !== 'approved') return reply({ post: postView(post) })
      if (post.status === 'scheduled' && post.post_at && new Date(post.post_at).getTime() < Date.now()) throw new Problem('It has already gone out.')
      // Not while a run is handing it to Postiz: that run would put it there
      // anyway. Held (claimed) until it is back in To approve.
      if (post.status === 'approved' && (post.creating_at || !(await claim(post.id)))) {
        throw new Problem('It is going to Postiz this moment - try again in a minute.')
      }
      const { postiz: key } = await keysFor(profile.id)
      if (post.postiz_ids?.[0]) await deleteScheduled(key, post)
      if (post.buffer_ids) await dropFromBuffer(profile, post)
      const back = { status: 'waiting' as const, ready_at: null, postiz_ids: null, buffer_ids: null, error: null, retry_at: null, attempts: 0, working_at: null }
      return reply({ post: postView(await update(post.id, back)) })
    }
    case 'move': {
      // A new time for a post not out yet (RC's ask, 2026-12-17: "l'option
      // change de time of posting", beside Edit again). Not in Postiz yet: only
      // its time changes, nothing asked of Postiz. In Postiz: taken out and
      // put back at the new time (two of its requests an hour).
      const at = Date.parse(String(body.at ?? ''))
      if (!Number.isFinite(at)) throw new Problem('That time is not a real time.')
      if (at < Date.now() + 2 * MINUTE) throw new Problem('Pick a time a few minutes from now or later.')
      if (!['uploading', 'writing', 'waiting', 'approved', 'scheduled'].includes(post.status)) throw new Problem('It has already gone out.')
      if (post.status === 'scheduled' && post.post_at && Date.parse(post.post_at) < Date.now()) throw new Problem('It has already gone out.')
      const inPostiz = post.status === 'scheduled' || (post.status === 'approved' && Boolean(post.postiz_ids?.[0]))
      if (post.status === 'approved' && (post.creating_at || !(await claim(post.id)))) {
        throw new Problem('It is going to Postiz this moment - try again in a minute.')
      }
      if (inPostiz) {
        const { postiz: key } = await keysFor(profile.id)
        if (post.postiz_ids?.[0]) await deleteScheduled(key, post)
        if (post.buffer_ids) await dropFromBuffer(profile, post)
      }
      const tz = profile.timezone || 'UTC'
      // A batch video's day, time and slot follow it, kept by hand from now on;
      // a slot another video holds - a minute on.
      let moved: Post | null = null
      for (let tries = 0; tries < 10 && !moved; tries++) {
        const when = at + tries * MINUTE
        const date = localDate(new Date(when), tz)
        const time = localTime(new Date(when), tz)
        const { data, error } = await db
          .from('cutter_posts')
          .update({
            post_at: new Date(when).toISOString(),
            spread: null,
            slot: post.batch && post.slot ? `${date} ${time}` : null,
            ...(post.batch ? { batch: { ...post.batch, date, time, byHand: true } } : {}),
            ...(inPostiz ? { status: 'approved', postiz_ids: null, buffer_ids: null, error: null, retry_at: null, attempts: 0 } : {}),
            working_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', post.id)
          .select('*')
          .maybeSingle()
        if (!error) moved = data as Post | null
        else if (error.code !== '23505') throw new Problem("The new time couldn't be saved - try again.")
      }
      if (!moved) {
        if (post.status === 'approved') await release(post.id)
        throw new Problem('Every minute around that time is taken - pick another time.')
      }
      // Back in Postiz when its time comes near (batch) or straight away.
      if (inPostiz) await advance(moved.id)
      return reply({ post: postView(await ownPost(profile, post.id)) })
    }
    case 'retry-accounts':
      try {
        return reply({ post: postView(await retryAccounts(profile, post)) })
      } catch (error) {
        // Postiz's hour used up, or a run on it this moment: it goes by
        // itself as soon as it can (retryMissing) - his tap is never lost.
        if (!(error instanceof Problem) || !error.later) throw error
        return reply({ post: postView(await postAgainSoon(post, error)) })
      }
    case 'self': {
      // He posts it himself (his ask, 2026-11-13: "Sometimes I would want to
      // post it myself on YouTube"): the Cutter stops posting it again, and
      // it counts as out. The video stays where the phone can save it.
      if (!missed(post)) return reply({ post: postView(post) })
      const names = [...namesIn(baseNote(post.error ?? ''))]
      return reply({
        post: postView(
          await update(post.id, {
            status: 'posted',
            post_at: post.post_at ?? new Date().toISOString(),
            retry_at: null,
            error: `${SELF_NOTE}${names.length > 0 ? ` to ${names.join(', ')}` : ''}.`,
          }),
        ),
      })
    }
    case 'later': {
      // The Cutter posts it: at the next free time, unless it already will.
      if (!missed(post)) return reply({ post: postView(post) })
      if (post.status === 'failed') {
        const moved = await update(post.id, { status: 'writing', error: null, attempts: 0, retry_at: null })
        await advance(moved.id)
        return reply({ post: postView(await ownPost(profile, post.id)) })
      }
      if (post.retry_at && Date.parse(post.retry_at) > Date.now()) return reply({ post: postView(post) })
      if (viaBufferOnly(post)) throw new Problem('It went through Buffer - post it again from Buffer, or post it yourself.')
      const names = namesIn(baseNote(post.error ?? ''))
      const errored = post.accounts.filter((a) => names.has(accountName(a.name, a.platform, post.accounts)) || names.has(userName(a)))
      const at = await nextTryAt(post, errored.length > 0 ? errored : post.accounts)
      const time = new Intl.DateTimeFormat('en-US', { timeZone: profile.timezone || 'UTC', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(at))
      return reply({ post: postView(await update(post.id, { retry_at: new Date(at).toISOString(), attempts: 0, error: `${baseNote(post.error ?? '')} Posting again ${time}.` })) })
    }
    case 'retry': {
      if (post.status !== 'failed' && !(post.status === 'writing' || post.status === 'approved')) return reply({ post: postView(post) })
      const moved = await update(post.id, { status: post.status === 'approved' ? 'approved' : 'writing', error: null, attempts: 0, retry_at: null })
      await advance(moved.id)
      return reply({ post: postView(await ownPost(profile, post.id)) })
    }
  }
  throw new Problem('Unknown action.')
}

/** Posts again, straight away, to the accounts Postiz failed to post a video
 *  to - only those; the ones it reached are left alone. One he has
 *  disconnected and reconnected in Postiz (a YouTube account that won't post,
 *  2026-10-29) has a new id there: it is found by its platform and username,
 *  posted to, and takes the old one's place in his campaigns and in the
 *  videos not in Postiz yet. */
async function retryAccounts(profile: Profile, post: Post, auto = false): Promise<Post> {
  const partly = post.status === 'posted' && Boolean(post.error)
  if (!partly && post.status !== 'error') return post
  if (!post.media || !post.caption?.trim() || !post.post_at) throw new Problem('This video is no longer in Postiz - post it again from New post.')
  const owned = await claim(post.id)
  if (!owned) throw new Problem('It is busy - try again in a minute.', true)
  try {
    const { postiz: key } = await keysFor(profile.id)
    const due = new Date(owned.post_at!).getTime()
    const found = await postsAround(key, due - 60 * MINUTE, due + 60 * MINUTE)
    const ids = owned.postiz_ids ?? []
    const missing = missingAccounts(owned.accounts, ids, found, owned.error ?? '')
    if (missing.length === 0) throw new Problem("Postiz no longer says which account it failed on - post it there by hand.")
    const now = await listAccounts(key)
    // The username of one the post kept without it, from the accounts as last read.
    const known = new Map(profile.accounts.map((a) => [a.id, a]))
    const named = (a: PostAccount) => accountName(a.name, a.platform, owned.accounts)
    const targets: { was: PostAccount; to: Account }[] = []
    const notConnected: string[] = []
    for (const account of missing) {
      const to = reconnectedAs({ ...account, profile: account.profile ?? known.get(account.id)?.profile }, now)
      if (!to || to.refreshNeeded) notConnected.push(named(account))
      else targets.push({ was: account, to })
    }
    // All of them or none: one left behind would be forgotten once the
    // others are out (checkPosted looks only around the new time).
    if (notConnected.length > 0) {
      throw new Problem(`${notConnected.join(', ')} ${notConnected.length === 1 ? 'needs' : 'need'} reconnecting in Postiz - reconnect, then tap again.`)
    }
    const date = new Date().toISOString()
    const made = await postiz<{ postId: string; integration: string }[]>(key, 'POST', '/posts', {
      type: 'now',
      date,
      shortLink: false,
      tags: [],
      posts: targets.map(({ was, to }) => {
        const text = textFor(owned, was.id)
        return {
          integration: { id: to.id },
          value: [{ content: text.caption, image: [withCover(owned.media!, owned.id, to.id, owned.duration)] }],
          settings: settingsFor(to.platform, finishTitle(text.title ?? '', [owned.headline ?? '', owned.campaign_name]), instagramPlace(profile.settings, owned.campaign_id), owned.batch?.trial === true),
        }
      }),
    })
    const swaps = new Map(targets.filter((t) => t.was.id !== t.to.id).map((t) => [t.was.id, t.to]))
    if (swaps.size > 0) await takeReconnected(profile, now, swaps)
    // The failed ones are dropped, or they would count as failed again.
    const retried = new Set(targets.map((t) => t.was.id))
    const kept = ids.filter((ref) => !retried.has(ref.integration))
    return await update(owned.id, {
      accounts: owned.accounts.map((a) => {
        const to = swaps.get(a.id)
        return to ? { ...a, id: to.id, name: to.name, profile: to.profile } : a
      }),
      postiz_ids: [...kept, ...(Array.isArray(made) ? made : [])],
      status: 'scheduled',
      post_at: date,
      error: null,
      retry_at: null,
      // Tries made by itself: one, then it is his (checkPosted).
      attempts: auto ? owned.attempts + 1 : 0,
      checks: 0,
      checked_at: null,
    })
  } finally {
    await release(post.id)
  }
}

/** How many of a campaign's posts go on a day of his: scheduled, out, or
 *  approved and waiting for their time. */
async function campaignOnDay(post: Post, profile: Profile, day: string): Promise<number> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, status, created_at')
    .eq('profile_id', post.profile_id)
    .eq('campaign_id', post.campaign_id)
    .neq('id', post.id)
    .in('status', ['approved', 'scheduled', 'posted'])
    .gte('post_at', zoned(day, '00:00', profile.timezone).toISOString())
    .lt('post_at', zoned(addDays(day, 1), '00:00', profile.timezone).toISOString())
    .limit(1000)
  return countBefore((data ?? []) as DayRow[], post)
}

/** A post whose day already holds the campaign's most a day, moved to the
 *  first day with room at the same time of day - his words (2026-10-30):
 *  "make sure it's only 2 per day because he's not going to pay me if I post
 *  more". Null when its day has room. Its time is written down before each
 *  day is counted, so others being scheduled at the same moment see it. */
async function toDayWithRoom(post: Post, profile: Profile, date: string, most: number): Promise<Post | null> {
  const day = localDate(new Date(date), profile.timezone)
  if (post.post_at !== date) await db.from('cutter_posts').update({ post_at: date }).eq('id', post.id).eq('status', 'approved')
  if ((await campaignOnDay(post, profile, day)) < most) return null
  const time = localTime(new Date(date), profile.timezone)
  for (let d = 1; d <= 30; d++) {
    const next = addDays(day, d)
    const at = zoned(next, time, profile.timezone)
    await db.from('cutter_posts').update({ post_at: at.toISOString() }).eq('id', post.id).eq('status', 'approved')
    if ((await campaignOnDay(post, profile, next)) >= most) continue
    const when = new Intl.DateTimeFormat('en-US', { timeZone: profile.timezone, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(at)
    return update(post.id, {
      post_at: at.toISOString(),
      spread: null,
      slot: null,
      ...(post.batch ? { batch: { ...post.batch, date: next } } : {}),
      retry_at: null,
      error: `${post.campaign_name}: ${most} a day - moved to ${when}.`,
    })
  }
  return null
}

/** When these YouTube accounts already have posts going, within half a day
 *  of `around`: each post's time, or its YouTube copy's own when it was
 *  moved. */
async function youtubeTaken(post: Post, accountIds: string[], around: number): Promise<number[]> {
  const { data } = await db
    .from('cutter_posts')
    .select('post_at, accounts, postiz_ids')
    .eq('profile_id', post.profile_id)
    .neq('id', post.id)
    .in('status', ['approved', 'scheduled', 'posted'])
    .gte('post_at', new Date(around - 24 * 60 * MINUTE).toISOString())
    .lte('post_at', new Date(around + 12 * 60 * MINUTE).toISOString())
    .limit(1000)
  const times: number[] = []
  for (const row of (data ?? []) as Pick<Post, 'post_at' | 'accounts' | 'postiz_ids'>[]) {
    for (const id of accountIds) {
      if (!row.post_at || !row.accounts.some((a) => a.id === id)) continue
      const moved = (row.postiz_ids ?? []).find((ref) => ref.integration === id && ref.at)
      times.push(moved?.at ? Date.parse(moved.at) : Date.parse(row.post_at))
    }
  }
  return times
}

/** A post that missed accounts, to be posted to them again by itself as
 *  soon as Postiz has room: its note says so. */
async function postAgainSoon(post: Post, problem: Problem): Promise<Post> {
  const at = problem instanceof PostizWait ? Math.max(problem.until, Date.now() + 2 * MINUTE) : Date.now() + 5 * MINUTE
  return update(post.id, { retry_at: new Date(at).toISOString(), error: `${baseNote(post.error ?? '')} Posting again as soon as Postiz has room.` })
}

/** Posts that missed accounts and are due to be posted to them again: the
 *  ones he tapped while Postiz was busy, and YouTube's after its new day
 *  (checkPosted). What can't go is his, with a notification. */
async function retryMissing(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .in('status', ['posted', 'error'])
    .lte('retry_at', new Date(now).toISOString())
    .order('retry_at', { ascending: true })
    .limit(20)
  let tried = 0
  for (const post of (data ?? []) as Post[]) {
    if (tried >= 5) break
    if (postizBusyFor(post.profile_id, false)) continue
    tried++
    const { data: row } = await db.from('cutter_profiles').select('*').eq('id', post.profile_id).single()
    try {
      await retryAccounts(row as Profile, post, true)
    } catch (error) {
      if (error instanceof Problem && error.later) {
        await postAgainSoon(post, error)
        continue
      }
      const message = error instanceof Error ? error.message : String(error)
      const saved = await update(post.id, { retry_at: null, error: `${baseNote(post.error ?? '')} Still not posted: ${message}` })
      await notifyMissed(post.profile_id, saved, `${post.campaign_name}: still not posted`)
    }
  }
}

/** What a post that missed accounts says, and when it is posted to them
 *  again by itself: at the next free time (his ask, 2026-11-13: "whenever I
 *  have the notification, automatically set it to where it's going to post
 *  it again by the next available time frame") - YouTube's next good hours
 *  when only YouTube missed (its daily limit is the usual reason), or the
 *  campaign's next free time (againAt). AUTO_AGAIN times, then it is his. A
 *  trial reel is not posted again: Instagram turns those down by its own
 *  daily limit, which the Trial loop learns. */
async function missedFields(post: Post, note: string, errored: PostAccount[], tz: string): Promise<Partial<Post>> {
  if (post.attempts >= AUTO_AGAIN || post.batch?.trial || errored.length === 0 || viaBufferOnly(post)) return { error: note, retry_at: null }
  const at = await nextTryAt(post, errored)
  const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(at))
  return { error: `${note} Posting again ${time}.`, retry_at: new Date(at).toISOString() }
}

/** The next free time for a post that didn't go out (againAt): the
 *  campaign's next time no other video of it holds. */
async function nextTryAt(post: Post, errored: PostAccount[], now = Date.now()): Promise<number> {
  let campaignNext: number | null = null
  try {
    const { data: row } = await db.from('cutter_profiles').select('settings, timezone').eq('id', post.profile_id).single()
    const profile = row as Pick<Profile, 'settings' | 'timezone'> | null
    if (profile) {
      const { data: rows } = await db
        .from('cutter_posts')
        .select('slot')
        .eq('profile_id', post.profile_id)
        .eq('campaign_id', post.campaign_id)
        .not('slot', 'is', null)
        .not('status', 'in', '(rejected,failed)')
        .neq('id', post.id)
      const choice = nextSlot({
        times: timesFor(profile.settings.campaigns?.[post.campaign_id], post.campaign_id),
        taken: new Set(((rows ?? []) as { slot: string }[]).map((r) => r.slot)),
        now: new Date(now),
        tz: profile.timezone || 'UTC',
        leadMinutes: 15,
        days: 2,
      })
      campaignNext = choice ? choice.at.getTime() : null
    }
  } catch (error) {
    console.error('next free time failed', post.id, error instanceof Error ? error.message : String(error))
  }
  return againAt({ platforms: errored.map((a) => a.platform), postAt: Date.parse(post.post_at ?? new Date(now).toISOString()), now, campaignNext })
}

/** Where a notification about one post opens it: the Posts screen, on that
 *  post, with his two ways - post it himself now, or let the Cutter post it
 *  (the phone's MissedSheet). */
function missedLink(post: Pick<Post, 'id'>): string {
  return `/campaign.html#posts/missed/${post.id}`
}

/** Every post that doesn't go out is told to him, one notification each
 *  (his ask, 2026-11-13: "Make sure you always send me a notification when
 *  something does not go out"), saying when the Cutter posts it again - or
 *  that it is his now - and opening it. */
async function notifyMissed(profileId: string, saved: Post, title?: string): Promise<void> {
  const names = [...namesIn(baseNote(saved.error ?? ''))]
  const where = names.length > 0 ? ` on ${names.join(', ')}` : ''
  const again = saved.retry_at && Date.parse(saved.retry_at) > Date.now()
  const at = again ? (saved.error ?? '').match(/Posting again ([^.]+)\./)?.[1] : null
  await notify(profileId, {
    title: title ?? `${saved.campaign_name} didn't go out${where}`,
    body: at
      ? `The Cutter posts it again ${at}. Tap to post it yourself instead.`
      : `${baseNote(saved.error ?? '').slice(0, 140)} Tap to save the video and post it yourself, or let the Cutter post it.`,
    tag: `error-${saved.id}`,
    url: missedLink(saved),
  })
}

/** Accounts he reconnected in Postiz under a new id: the new one in every
 *  campaign that had the old, in the accounts as last read, and in the posts
 *  not in Postiz yet - so the next videos go to it too. Posts already in
 *  Postiz stay as they are (Postiz holds them). */
async function takeReconnected(profile: Profile, now: Account[], swaps: Map<string, Account>): Promise<void> {
  const campaigns = { ...(profile.settings.campaigns ?? {}) }
  for (const [id, place] of Object.entries(campaigns)) {
    if (!place.accounts?.some((a) => swaps.has(a))) continue
    campaigns[id] = { ...place, accounts: [...new Set((place.accounts ?? []).map((a) => swaps.get(a)?.id ?? a))] }
  }
  const { error } = await db
    .from('cutter_profiles')
    .update({ settings: { ...profile.settings, campaigns }, accounts: now, accounts_at: new Date().toISOString() })
    .eq('id', profile.id)
  if (error) console.error('saving the reconnected accounts failed', profile.id, error)
  for (const [was, to] of swaps) {
    const { data } = await db
      .from('cutter_posts')
      .select('id, accounts')
      .eq('profile_id', profile.id)
      .in('status', ['uploading', 'writing', 'waiting', 'approved'])
      .contains('accounts', [{ id: was }])
      .limit(1000)
    for (const row of (data ?? []) as Pick<Post, 'id' | 'accounts'>[]) {
      await db
        .from('cutter_posts')
        .update({ accounts: row.accounts.map((a) => (a.id === was ? { ...a, id: to.id, name: to.name, profile: to.profile } : a)) })
        .eq('id', row.id)
        .is('creating_at', null)
    }
  }
}

/** What a post says on the Posts screen while its caption is written again
 *  with the campaign's new rules - and how rewriteMarked finds them. */
const REWRITING = 'Rewriting the caption…'
/** The same for adding the campaign's missing hashtags, words kept. */
const ADDING_TAGS = 'Adding the hashtags…'
const REWRITE_BATCH = 12

/** His campaign's caption rules or hashtags changed: every post not out yet
 *  (recaption.ts pickRecaption) - or just the ones he picked, a batch - takes
 *  the new rules and is marked to get the missing hashtags (mode 'hashtags')
 *  or be written again ('rewrite'). The writing, and taking
 *  scheduled ones out of Postiz and back in with the new caption at the same
 *  time, happen after the answer (rewriteMarked), a dozen at a time. */
async function recaption(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const rules = cleanRules(body.posting)
  const mode = cleanMode(body.mode)
  const only = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) : null
  const { data, error } = await db
    .from('cutter_posts')
    .select('id, status, post_at, rules')
    .eq('profile_id', profile.id)
    .eq('campaign_id', campaignId)
    .in('status', ['waiting', 'approved', 'scheduled'])
  if (error) throw new Problem('Its posts could not be read. Try again.', true, 500)
  const rows = ((data ?? []) as Pick<Post, 'id' | 'status' | 'post_at' | 'rules'>[]).filter((r) => !only || only.includes(r.id))
  const { redo, tooSoon } = pickRecaption(rows, Date.now())
  const at = new Date().toISOString()
  for (const row of rows.filter((r) => redo.includes(r.id))) {
    // Each keeps its own approval and reminders; only the caption rules change.
    const { error: failed } = await db
      .from('cutter_posts')
      .update({
        rules: withKind({ ...row.rules, caption: rules.caption, rules: rules.rules, hashtags: rules.hashtags, byKind: rules.byKind }, row.rules.kind),
        error: mode === 'rewrite' ? REWRITING : ADDING_TAGS,
        attempts: 0,
        updated_at: at,
      })
      .eq('id', row.id)
    if (failed) throw new Problem('Not all of them could be marked. Press Redo captions again to finish.', true, 500)
  }
  later(rewriteMarked(profile.id))
  return reply({ rewriting: redo.length, tooSoon })
}

/** Writes the marked captions again. A scheduled post is taken out of
 *  Postiz only once its new caption is written, then goes back at its own
 *  time; one that has come within a quarter of an hour of it meanwhile keeps
 *  the old caption. Run after a recaption and on every tick. */
async function rewriteMarked(profileId?: string): Promise<void> {
  let query = db
    .from('cutter_posts')
    .select('id')
    .in('error', [REWRITING, ADDING_TAGS])
    .in('status', ['waiting', 'approved', 'scheduled'])
    .limit(REWRITE_BATCH)
  if (profileId) query = query.eq('profile_id', profileId)
  const { data } = await query
  const ids = ((data ?? []) as { id: string }[]).map((r) => r.id)
  const one = async (id: string) => {
    const post = await claim(id)
    if (!post) return
    let resend = false
    try {
      if (post.status === 'scheduled' && pickRecaption([post], Date.now()).tooSoon > 0) {
        await update(post.id, { error: null })
        return
      }
      const keys = await keysFor(post.profile_id)
      const marker = post.error
      const tags = post.rules.caption === 'paste' ? [] : post.rules.hashtags
      const rewrite = marker === REWRITING && recaptionMode(post) === 'rewrite'
      // No caption yet (still to be written or pasted): nothing to add to -
      // it gets the hashtags when its caption comes.
      if (!rewrite && !post.caption?.trim()) {
        await update(post.id, { error: null, attempts: 0 })
        return
      }
      const written: Partial<Post> = rewrite
        ? await writeCaption(keys.anthropic, post, [], null, await voiceFor(post))
        : { caption: finishCaption(post.caption ?? '', tags, post.rules.add) }
      const captions = Object.fromEntries(
        Object.entries(post.captions ?? {}).map(([account, own]) => [account, { ...own, ...(own.caption ? { caption: finishCaption(own.caption, tags, post.rules.add) } : {}) }]),
      )
      // Every hashtag already there: nothing to change, nothing to resend.
      if (!rewrite && written.caption === (post.caption ?? '') && JSON.stringify(captions) === JSON.stringify(post.captions ?? {})) {
        await update(post.id, { error: null, attempts: 0 })
        return
      }
      if (post.status === 'scheduled') {
        if (post.postiz_ids?.[0]) await deleteScheduled(keys.postiz, post)
        await update(post.id, { ...written, captions, postiz_ids: null, status: 'approved', error: null, attempts: 0, retry_at: null })
        resend = true
      } else {
        await update(post.id, { ...written, captions, error: null, attempts: 0 })
      }
    } catch (error) {
      const attempts = post.attempts + 1
      await update(post.id, {
        attempts,
        error:
          attempts >= MAX_ATTEMPTS
            ? `The caption couldn't be ${post.error === REWRITING ? 'written again' : 'given the hashtags'} (${error instanceof Error ? error.message : String(error)}) - it keeps the old one.`
            : post.error,
      })
    } finally {
      await release(id)
    }
    // Back into Postiz with the new caption, at its own time.
    if (resend) await advance(id)
  }
  for (let i = 0; i < ids.length; i += 3) await Promise.all(ids.slice(i, i + 3).map(one))
}

/** What a stopped post says on the Posts screen until Postiz no longer holds
 *  it - and how unpostStopped finds the ones still to take out. */
const STOPPING = 'Stopped - taking it out of Postiz'
const UNPOST_BATCH = 20

/** Every post of one campaign that has not gone out yet, stopped - at once,
 *  in two updates, however many there are. Ones Postiz holds are marked
 *  STOPPING and taken out of Postiz afterwards (unpostStopped), in the
 *  background and on every tick, so a stop of a hundred posts never waits on
 *  a hundred Postiz calls and a run that is cut off finishes by itself.
 *  Only this person's posts of that campaign; ones whose time has come are
 *  left as they are. Nothing stopped can go out: the scheduler only moves
 *  waiting, approved and scheduled posts. */
async function stopCampaign(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const { data, error } = await db
    .from('cutter_posts')
    .select('*')
    .eq('profile_id', profile.id)
    .eq('campaign_id', campaignId)
    .in('status', [...PENDING_STATUSES])
  if (error) throw new Problem('Its posts could not be read. Try again.', true, 500)
  return await stopRows(profile, (data ?? []) as Post[])
}

/** The posts he ticked on the Posts screen, stopped the same way - only his
 *  own, and only the ones that have not gone out. */
async function stopPicked(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const ids = (Array.isArray(body.ids) ? body.ids : []).filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id))
  if (ids.length === 0) throw new Problem('Tick the posts to stop first.')
  if (ids.length > 500) throw new Problem('Stop at most 500 at a time.')
  const rows: Post[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from('cutter_posts')
      .select('*')
      .eq('profile_id', profile.id)
      .in('id', ids.slice(i, i + 200))
      .in('status', [...PENDING_STATUSES])
    if (error) throw new Problem('Those posts could not be read. Try again.', true, 500)
    rows.push(...((data ?? []) as Post[]))
  }
  return await stopRows(profile, rows)
}

/** "Spread my scheduled posts evenly" (respread.ts, his ask on 2026-10-26):
 *  the batch's videos not in Postiz yet, each to its even time on its own
 *  day - only the time changes, nothing is asked of Postiz. One already in
 *  Postiz stays where it is, and so does its day: taking it out and putting
 *  it back took two of Postiz's 30 requests an hour, and his own posts
 *  couldn't get in (2026-10-27). A batch video waits outside Postiz until
 *  half a day before its time (BATCH_LEAD_MS), so all but the next hours'
 *  can still move. Under a minute a call; the phone calls again while `left`
 *  says some are. */
async function respreadBatches(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' && /^[\w-]{1,80}$/.test(body.campaignId) ? body.campaignId : null
  let query = db
    .from('cutter_posts')
    .select('*')
    .eq('profile_id', profile.id)
    .not('batch', 'is', null)
    .in('status', [...PENDING_STATUSES, 'posted', 'error'])
    .gte('batch->>date', localDate(new Date(), profile.timezone))
    .limit(3000)
  if (campaignId) query = query.eq('campaign_id', campaignId)
  const { data, error } = await query
  if (error) throw new Problem('The posts could not be read. Try again.', true, 500)
  const rows = (data ?? []) as Post[]
  const best = await bestHoursFor(profile.id)
  const { moves, pending } = planRespread(rows as unknown as RespreadRow[], {
    now: Date.now(),
    tz: profile.timezone,
    hours: (date) => hoursOn(best, date),
    // Each campaign's batch inside the hours he set for it (window.batchSpan).
    spanOf: (campaignId) => batchSpan(profile.settings.campaigns?.[campaignId]?.window),
  })
  // Their slots freed first: a time one takes may still be another's old one
  // (one video a slot - cutter_posts_one_per_slot).
  const ids = moves.map((m) => m.id)
  for (let i = 0; i < ids.length; i += 200) {
    await db.from('cutter_posts').update({ slot: null }).in('id', ids.slice(i, i + 200)).in('status', [...PENDING_STATUSES])
  }
  const byId = new Map(rows.map((r) => [r.id, r]))
  const deadline = Date.now() + 50 * 1000
  let moved = 0
  let failed = 0
  let tried = 0
  for (const move of moves) {
    if (Date.now() > deadline) break
    const row = byId.get(move.id)!
    tried++
    try {
      const done = await updateIf(row.id, row.status, {
        slot: move.slot,
        batch: { ...row.batch!, time: move.time },
        ...(row.post_at ? { post_at: move.postAt } : {}),
        // Waiting for its time to go into Postiz: worked out again from the
        // new time (schedule) - one moved earlier must not go in late.
        ...(row.status === 'approved' ? { retry_at: null } : {}),
      })
      if (done) moved++
    } catch (error) {
      failed++
      console.error('moving a post to its even time failed', row.id, error)
    }
  }
  return reply({ moved, failed, left: moves.length - tried + pending, paused: false })
}

async function stopRows(profile: Profile, rows: Post[]): Promise<Response> {
  return reply(await stopAll(profile, rows, true))
}

/** Stops these posts; with `unpostNow`, starts taking the ones Postiz holds out
 *  of it straight away (ending a campaign does that itself, before deleting). */
async function stopAll(profile: Profile, rows: Post[], unpostNow: boolean): Promise<{ stopped: number; unposting: number }> {
  const { reject, unpost } = splitStop(rows, Date.now())
  const at = new Date().toISOString()
  // In chunks: the ids go in the request's address, which has a length limit.
  const mark = async (ids: string[], fields: Partial<Post>) => {
    for (let i = 0; i < ids.length; i += 200) {
      const { error: failed } = await db
        .from('cutter_posts')
        .update({ ...fields, status: 'rejected', retry_at: null, updated_at: at })
        .in('id', ids.slice(i, i + 200))
      if (failed) throw new Problem('They could not all be stopped. Press Stop again to finish.', true, 500)
    }
  }
  await mark(reject, { error: null })
  await mark(unpost, { error: STOPPING, attempts: 0 })
  // Their uploaded parts, and Postiz, after the answer.
  const unfinished = rows.filter((p) => reject.includes(p.id) && (p.status === 'uploading' || p.status === 'writing'))
  later(
    (async () => {
      for (const post of unfinished) await removeParts(post).catch(() => {})
      // Out of Buffer too, and the copies kept for a Buffer backup.
      const matched = backupFor(profile)
      for (const post of rows.filter((p) => p.buffer_ids || p.accounts.some((a) => matched[a.id]))) {
        if (post.buffer_ids) await dropFromBuffer(profile, post).catch((error) => console.error('taking a post out of Buffer failed', post.id, error))
        await removeParts(post).catch(() => {})
      }
      // A batch at a time until none is left. A batch that takes nothing
      // out (Postiz refusing) stops the loop; the tick tries those again.
      while (unpostNow && (await unpostStopped(profile.id)) > 0) {
        /* next batch */
      }
    })(),
  )
  return { stopped: reject.length + unpost.length, unposting: unpost.length }
}

/** Takes up to one batch of stopped posts out of Postiz; how many it took out.
 *  A post Postiz will not let go of is tried again on the next ticks, then
 *  left with a plain message to delete it in Postiz - never silently. */
async function unpostStopped(profileId?: string): Promise<number> {
  let query = db.from('cutter_posts').select('*').eq('status', 'rejected').eq('error', STOPPING).limit(UNPOST_BATCH)
  if (profileId) query = query.eq('profile_id', profileId)
  const { data } = await query
  const posts = (data ?? []) as Post[]
  const keys = new Map<string, string>()
  let done = 0
  for (const post of posts) {
    try {
      if (!keys.has(post.profile_id)) keys.set(post.profile_id, (await keysFor(post.profile_id)).postiz)
      if (post.postiz_ids?.[0]) await deleteScheduled(keys.get(post.profile_id)!, post)
      await update(post.id, { postiz_ids: null, error: null })
      done++
    } catch (error) {
      // Postiz's hour used up (PostizWait): not asked at all, so no try spent.
      // Counted, six ticks of waiting gave up on 143 of his friend's stopped
      // videos and left them to go out from Postiz (2026-10-27).
      const attempts = error instanceof PostizWait ? post.attempts : post.attempts + 1
      await update(post.id, {
        attempts,
        error:
          attempts >= MAX_ATTEMPTS
            ? `Couldn't take it out of Postiz (${error instanceof Error ? error.message : String(error)}) - delete it there.`
            : STOPPING,
      })
      if (error instanceof PostizWait) break
    }
  }
  return done
}

// --- Ending a campaign ----------------------------------------------------------
//
// When a campaign ends its accounts come out of Postiz, so they stop counting
// toward the plan's channel limit (channels.ts endPlan says which may). Its
// posts are stopped first; the accounts are deleted once Postiz holds none of
// its posts half-taken-out, in the background and again on each tick, so a
// big campaign never waits on the phone and a cut-off run finishes by itself.

/** Campaign names from the phone, for the reasons it shows. */
function cleanNames(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [id, name] of Object.entries(value as Record<string, unknown>).slice(0, 300)) {
    if (typeof name === 'string' && id.length <= 200 && plainKey(id)) out[id] = name.slice(0, 120)
  }
  return out
}

async function endInputs(profile: Profile, campaignId: string, accountIds: string[], key: string, names: Record<string, string>) {
  const now = Date.now()
  const [integrations, { data: pending, error }, { data: own }, { data: others }, upcoming] = await Promise.all([
    listAccounts(key),
    db.from('cutter_posts').select('*').eq('profile_id', profile.id).in('status', [...PENDING_STATUSES]).limit(3000),
    db.from('cutter_posts').select('postiz_ids').eq('profile_id', profile.id).eq('campaign_id', campaignId).not('postiz_ids', 'is', null).limit(3000),
    db.from('cutter_profiles').select('settings').eq('space_id', profile.space_id).neq('id', profile.id),
    postsAround(key, now - 60 * MINUTE, now + 120 * 24 * 60 * MINUTE),
  ])
  if (error) throw new Problem('Its posts could not be read. Try again.', true, 500)
  const posts = (pending ?? []) as Post[]
  const plan = endPlan({
    campaignId,
    accountIds,
    campaigns: profile.settings.campaigns ?? {},
    // The phone's list of campaigns (with this one, or it isn't trusted as whole).
    known: names[campaignId] ? new Set(Object.keys(names)) : undefined,
    otherProfiles: ((others ?? []) as Pick<Profile, 'settings'>[]).map((p) => p.settings?.campaigns ?? {}),
    integrations: integrations as Integration[],
    posts: posts as unknown as EndPost[],
    ownPostiz: new Set(((own ?? []) as Pick<Post, 'postiz_ids'>[]).flatMap((p) => (p.postiz_ids ?? []).map((ref) => ref.postId))),
    upcoming: upcoming.map((u) => ({ id: u.id, integration: u.integration?.id ?? '', publishDate: u.publishDate ?? null, state: u.state ?? null })),
    names: new Map(Object.entries(names)),
    now,
  })
  return { plan, integrations, posts }
}

const endedAccount = (a: Pick<Account, 'name' | 'platform' | 'profile'>): EndedAccount => ({ name: a.name, platform: a.platform, profile: a.profile })

/** Changes only what `change` touches, on the settings as they are now. */
async function patchSettings(profileId: string, change: (settings: Profile['settings']) => Profile['settings']): Promise<Profile> {
  const { data: fresh } = await db.from('cutter_profiles').select('*').eq('id', profileId).single()
  const current = (fresh as Profile).settings ?? {}
  const { data, error } = await db
    .from('cutter_profiles')
    .update({ settings: change({ ...current }), updated_at: new Date().toISOString() })
    .eq('id', profileId)
    .select('*')
    .single()
  if (error || !data) throw new Problem('It could not be saved. Try again.', true, 500)
  return data as Profile
}

async function endCampaign(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  if (!campaignId || campaignId.length > 200 || !plainKey(campaignId)) throw new Problem('Which campaign?')
  const names = cleanNames(body.names)
  const accountIds = [...new Set(profile.settings.campaigns?.[campaignId]?.accounts ?? [])]
  const { postiz: key } = await keysFor(profile.id)
  const { plan, integrations, posts } = await endInputs(profile, campaignId, accountIds, key, names)
  const now = Date.now()
  const mine = posts.filter((p) => p.campaign_id === campaignId && isPending(p, now))

  if (!Array.isArray(body.confirm)) {
    return reply({
      plan: {
        remove: plan.remove.map((a) => ({ id: a.id, ...endedAccount(a) })),
        keep: plan.keep.map((k) => ({ id: k.account.id, ...endedAccount(k.account), why: k.why })),
        gone: plan.gone.length,
      },
      stopping: mine.length,
      connected: integrations.filter((i) => !i.disabled).length,
    })
  }

  // Only what he was shown, and only what may still come out.
  const confirmed = new Set(body.confirm.filter((id): id is string => typeof id === 'string'))
  const removing = plan.remove.filter((a) => confirmed.has(a.id)).map((a) => a.id)
  // With accounts to delete, finishEnding takes its posts out of Postiz first.
  const { stopped } = await stopAll(profile, mine, removing.length === 0)
  const leaving = new Set([...removing, ...plan.gone])
  const saved = await patchSettings(profile.id, (settings) => {
    const campaigns = { ...settings.campaigns }
    const place = campaigns[campaignId]
    // Unticked at once: nothing new of it is sent to them while they go.
    if (place) campaigns[campaignId] = { ...place, accounts: (place.accounts ?? []).filter((id) => !leaving.has(id)) }
    const ended = { ...settings.ended }
    delete ended[campaignId]
    const ending = { ...settings.ending }
    if (removing.length > 0) ending[campaignId] = { accounts: removing, names, at: new Date().toISOString() }
    return { ...settings, campaigns, ending, ended }
  })
  if (removing.length > 0) later(finishEnding(profile.id))
  return reply({ stopped, removing: removing.length, profile: await profileView(saved) })
}

/** Deletes the accounts of every campaign this login is ending, once Postiz
 *  holds none of its stopped posts; records what it did. */
async function finishEnding(profileId: string): Promise<void> {
  const { data } = await db.from('cutter_profiles').select('*').eq('id', profileId).maybeSingle()
  if (!data) return
  const profile = data as Profile
  const jobs = Object.entries(profile.settings.ending ?? {})
  if (jobs.length === 0) return
  // Its posts Postiz holds come out first, one by one, as a stop does.
  while ((await unpostStopped(profileId)) > 0) {
    /* next batch */
  }
  const { postiz: key } = await keysFor(profileId)
  for (const [campaignId, job] of jobs) {
    const { count } = await db
      .from('cutter_posts')
      .select('id', { count: 'exact', head: true })
      .eq('profile_id', profileId)
      .eq('campaign_id', campaignId)
      .eq('status', 'rejected')
      .eq('error', STOPPING)
    const attempts = (job.attempts ?? 0) + 1
    // Postiz refusing to let go of a post right now: the next tick tries again
    // (deleting the account takes it with it in the end).
    if ((count ?? 0) > 0 && attempts < MAX_ATTEMPTS) {
      await patchSettings(profileId, (s) => ({ ...s, ending: { ...s.ending, [campaignId]: { ...job, attempts } } }))
      continue
    }
    // Asked again now: something may have been scheduled on one since.
    const { plan } = await endInputs(profile, campaignId, job.accounts, key, job.names)
    const removed: Account[] = []
    const failed: { account: Account; error: unknown }[] = []
    for (const account of plan.remove) {
      try {
        await postiz(key, 'DELETE', `/integrations/${encodeURIComponent(account.id)}`)
        removed.push(account as Account)
      } catch (error) {
        failed.push({ account: account as Account, error })
      }
    }
    // Postiz busy or out of reach: those are tried again on the next ticks.
    const retry = failed.filter((f) => f.error instanceof Problem && f.error.later && attempts < MAX_ATTEMPTS)
    // Its stopped posts on those accounts went with them.
    const gone = new Set(removed.map((a) => a.id))
    const { data: left } = await db
      .from('cutter_posts')
      .select('id, accounts')
      .eq('profile_id', profileId)
      .eq('campaign_id', campaignId)
      .eq('status', 'rejected')
      .not('error', 'is', null)
      .not('postiz_ids', 'is', null)
      .limit(500)
    for (const row of (left ?? []) as Pick<Post, 'id' | 'accounts'>[]) {
      if (row.accounts.length > 0 && row.accounts.every((a) => gone.has(a.id))) await update(row.id, { error: null, postiz_ids: null })
    }
    // What stays in Postiz goes back on the campaign, so ending it again later can take it out.
    const back = [...plan.keep.filter((k) => k.later).map((k) => k.account.id), ...failed.filter((f) => !retry.includes(f)).map((f) => f.account.id)]
    await patchSettings(profileId, (s) => {
      const campaigns = { ...s.campaigns }
      const place = campaigns[campaignId]
      if (back.length > 0) {
        campaigns[campaignId] = { ...place, times: place?.times ?? [], accounts: [...new Set([...(place?.accounts ?? []), ...back])] }
      }
      const ending = { ...s.ending }
      if (retry.length > 0) ending[campaignId] = { ...job, accounts: retry.map((f) => f.account.id), attempts }
      else delete ending[campaignId]
      // A retry adds to what this ending already took out.
      const before = s.ended?.[campaignId]
      const carried = before && before.at >= job.at ? before.removed : []
      const result: EndedResult = {
        at: new Date().toISOString(),
        removed: [...carried, ...removed.map(endedAccount)],
        kept: plan.keep.map((k) => ({ ...endedAccount(k.account), why: k.why })),
        failed: failed
          .filter((f) => !retry.includes(f))
          .map((f) => ({ ...endedAccount(f.account), error: f.error instanceof Error ? f.error.message : String(f.error) })),
      }
      const limits = s.limits ? { ...s.limits, accounts: Object.fromEntries(Object.entries(s.limits.accounts ?? {}).filter(([id]) => !gone.has(id))) } : s.limits
      const next: Profile['settings'] = { ...s, campaigns, limits, ended: { ...s.ended, [campaignId]: result } }
      if (Object.keys(ending).length > 0) next.ending = ending
      else delete next.ending
      return next
    })
  }
  await refreshAccounts(profile).catch(() => {})
}

/** The tick's share: every login still ending a campaign. */
async function finishEndings(): Promise<void> {
  const { data } = await db.from('cutter_profiles').select('id').not('settings->ending', 'is', null).limit(10)
  for (const row of data ?? []) await finishEnding(row.id).catch((error) => console.error('ending a campaign failed', error))
}

// --- The scheduler ------------------------------------------------------------

/** How long before its time a batch video goes into Postiz (schedule): a
 *  steady few an hour around the clock, never a week's at once. Over the
 *  Buffer backup's few hours (HAND_AHEAD_MS), so a Postiz outage still has
 *  hours of tries before Buffer takes it. */
const BATCH_LEAD_MS = 12 * 60 * MINUTE

/** What an approved post far ahead says while Postiz won't take it: the
 *  tick asks again (probePostiz), and Buffer takes it before its time. */
const POSTIZ_WAIT = "Approved - Postiz didn't take it yet, so it tries again by itself. Buffer posts it a few hours before its time if Postiz still can't."
/** Matches POSTIZ_WAIT and what such a post said before it. */
const POSTIZ_WAIT_LIKE = "%a few hours before its time if Postiz still can't%"
/** How often a profile's posts waiting on Postiz ask it again: Postiz allows
 *  about 30 questions an hour, and posting needs them. */
const PROBE_EVERY_MS = 30 * MINUTE

/** Approved posts far ahead that Postiz turned down (POSTIZ_WAIT) used to sit
 *  until a few hours before their time - days, after an outage - looking
 *  stuck. Now one of them asks Postiz again every half hour per profile, and
 *  the moment one gets in, the rest follow. */
async function probePostiz(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, profile_id, post_at, updated_at')
    .eq('status', 'approved')
    .like('error', POSTIZ_WAIT_LIKE)
    .gt('retry_at', new Date(now).toISOString())
    .order('post_at', { ascending: true })
    .limit(500)
  const byProfile = new Map<string, Pick<Post, 'id' | 'profile_id' | 'post_at' | 'updated_at'>[]>()
  for (const row of (data ?? []) as Pick<Post, 'id' | 'profile_id' | 'post_at' | 'updated_at'>[]) {
    byProfile.set(row.profile_id, [...(byProfile.get(row.profile_id) ?? []), row])
  }
  for (const [profileId, rows] of byProfile) {
    // Asked within the last half hour: not again yet. Its own note of when:
    // the waiting posts' last change was the clock before, and a respread
    // moving them held it back all day (2026-10-26).
    const key = `probe:${profileId}`
    const { data: last } = await db.from('cutter_config').select('value').eq('key', key).maybeSingle()
    if (now - (Number((last as { value: string } | null)?.value) || 0) < PROBE_EVERY_MS) continue
    await db.from('cutter_config').upsert({ key, value: String(now) }, { onConflict: 'key' })
    if (postizBusyFor(profileId)) continue
    await advance(rows[0].id)
    const after = await reload(rows[0].id).catch(() => null)
    if (after?.status !== 'scheduled') continue
    // Postiz answers again: the rest go now, a few each tick.
    await db
      .from('cutter_posts')
      .update({ retry_at: new Date(now).toISOString() })
      .eq('profile_id', profileId)
      .eq('status', 'approved')
      .like('error', POSTIZ_WAIT_LIKE)
  }
}

async function tick(): Promise<void> {
  const now = Date.now()
  const iso = (ms: number) => new Date(ms).toISOString()

  // Whatever is due to be tried again, or was left half-way - the soonest to
  // go out first: when Postiz takes only so many an hour (2026-10-26: 245
  // waiting to go back in after a respread), those are the ones that matter.
  const { data: due } = await db
    .from('cutter_posts')
    .select('id, profile_id, batch, retry_at, updated_at')
    .in('status', ['writing', 'approved'])
    .or(`retry_at.is.null,retry_at.lte.${iso(now)}`)
    .lt('updated_at', iso(now - 2 * MINUTE))
    .order('post_at', { ascending: true, nullsFirst: true })
    .limit(60)
  let tried = 0
  for (const row of (due ?? []) as { id: string; profile_id: string; batch: Post['batch'] }[]) {
    if (tried >= 10) break
    // That login's Postiz just said "too many": its rest wait for a later
    // tick, and the other logins' go meanwhile - his own posts too, while
    // only the batch's share is used.
    if (postizBusyFor(row.profile_id, Boolean(row.batch))) continue
    tried++
    await advance(row.id)
  }
  await probePostiz(now).catch((error) => console.error('asking Postiz again failed', error))

  // Uploads that never finished, after two days: the phone gave up on them.
  const { data: abandoned } = await db
    .from('cutter_posts')
    .select('*')
    .eq('status', 'uploading')
    .lt('created_at', iso(now - 2 * 24 * 60 * MINUTE))
    .limit(20)
  for (const post of (abandoned ?? []) as Post[]) {
    await removeParts(post).catch(() => {})
    await update(post.id, { status: 'failed', error: 'The video never finished uploading.' })
  }

  // Batches whose notification is still owed - some videos never came.
  const { data: untold } = await db
    .from('cutter_posts')
    .select('profile_id, batch')
    .eq('status', 'waiting')
    .eq('batch_told', false)
    .not('batch', 'is', null)
    .lt('updated_at', iso(now - 20 * MINUTE))
    .limit(50)
  const owed = new Map<string, string>()
  for (const row of (untold ?? []) as Pick<Post, 'profile_id' | 'batch'>[]) if (row.batch) owed.set(row.batch.id, row.profile_id)
  for (const [batchId, profileId] of owed) await notifyBatch(profileId, batchId, true)

  await moveOnWaiting(now)
  await retryMissing(now).catch((error) => console.error('posting again to missed accounts failed', error))
  await dailySummary(now).catch((error) => console.error('the morning summary failed', error))
  await watchServers(now).catch((error) => console.error('watching the Cutter servers failed', error))
  await learnBestHours(now).catch((error) => console.error('working out the best hours failed', error))
  await watchAccounts(now).catch((error) => console.error('watching the accounts failed', error))
  await watchFormats(now).catch((error) => console.error('watching the formats failed', error))
  await releaseHeld(now)
  // Stopped posts Postiz still holds - a stop's own run may have been cut off.
  await unpostStopped()
  // Ended campaigns whose accounts are still to come out of Postiz.
  await finishEndings()
  // Trial reels' captions from before their account's voice was used.
  await markTrialCaptions(now).catch((error) => console.error('marking trial captions failed', error))
  // Captions marked to be written again with a campaign's new rules.
  await rewriteMarked()
  await checkPosted(now)
  await giveUpUnconfirmed(now)
  // Buffer, the backup: what Postiz holds while "Postiz is down" is on, what
  // Buffer has posted, and Postiz's copies of what went through Buffer.
  await handOver(now).catch((error) => console.error('handing over to Buffer failed', error))
  await checkBuffer(now).catch((error) => console.error('checking Buffer failed', error))
  await unpostHanded().catch((error) => console.error('taking handed-over posts out of Postiz failed', error))
  await remindReposts(now)
  await remind(now)
  await sweepErrors(now).catch((error) => console.error('deleting old error reports failed', error))
  await refreshViews(now).catch((error) => console.error('reading views failed', error))
  await refreshPostViews(now).catch((error) => console.error('reading post views failed', error))

  // "Posts to approve" held back while he was told a moment ago.
  const { data: pending } = await db.from('cutter_profiles').select('id').eq('push_pending', true).limit(20)
  for (const row of pending ?? []) await sendWaiting(row.id)
}

/** Each Cutter server's last "still here" (serverWatch.ts): he hears once when
 *  something goes wrong - quiet, its page stopped, its disk nearly full,
 *  signed out - and once when it is right again. What he was last told is
 *  kept in `server-said:<space>:<profile>`. */
async function watchServers(now: number): Promise<void> {
  const { data } = await db.from('cutter_config').select('key, value').like('key', 'server:%')
  for (const row of (data ?? []) as { key: string; value: string }[]) {
    let ping: ServerPing
    try {
      ping = JSON.parse(row.value) as ServerPing
    } catch {
      continue
    }
    if (now - Date.parse(ping.at) > GONE_MS) continue
    const profileId = row.key.split(':')[2]
    if (!profileId) continue
    const trouble = serverTrouble(ping, now)
    const saidKey = `server-said:${row.key.slice('server:'.length)}`
    const { data: said } = await db.from('cutter_config').select('value').eq('key', saidKey).maybeSingle()
    const before = said?.value ?? 'ok'
    const nowSays = trouble ?? 'ok'
    if (before === nowSays) continue
    await db.from('cutter_config').upsert({ key: saidKey, value: nowSays }, { onConflict: 'key' })
    // Back to well after nothing was said (the first ping): nothing to say.
    if (nowSays === 'ok' && !said) continue
    await notify(profileId, { ...troubleNote(trouble, ping, now), tag: `server-${profileId}` })
  }
}

/** The morning summary (summary.ts): once a day for each login's posting
 *  profile, from 9 AM its time, how yesterday went. Kept in cutter_config
 *  `summary:<profile>` (the day last told), so it goes once. */
async function dailySummary(now: number): Promise<void> {
  const { data: profiles } = await db.from('cutter_profiles').select('id, timezone, settings')
  for (const profile of (profiles ?? []) as Pick<Profile, 'id' | 'timezone' | 'settings'>[]) {
    const today = localDate(new Date(now), profile.timezone)
    if (Number(localTime(new Date(now), profile.timezone).slice(0, 2)) < SUMMARY_HOUR) continue
    const key = `summary:${profile.id}`
    const { data: told } = await db.from('cutter_config').select('value').eq('key', key).maybeSingle()
    if (told?.value === today) continue
    // Marked first: a summary is never sent twice, even if this run stops.
    await db.from('cutter_config').upsert({ key, value: today }, { onConflict: 'key' })
    const yesterday = addDays(today, -1)
    const { data: rows } = await db
      .from('cutter_posts')
      .select('campaign_id, campaign_name, status, error, retry_at')
      .eq('profile_id', profile.id)
      .gte('post_at', zoned(yesterday, '00:00', profile.timezone).toISOString())
      .lt('post_at', zoned(today, '00:00', profile.timezone).toISOString())
      .limit(2000)
    const list = (rows ?? []) as Pick<Post, 'campaign_id' | 'campaign_name' | 'status' | 'error' | 'retry_at'>[]
    const posts: DayPost[] = list.map((r) => ({ campaign: r.campaign_name, status: r.status, error: r.error, again: Boolean(r.retry_at) }))
    const most: Record<string, number> = {}
    for (const [id, place] of Object.entries(profile.settings.campaigns ?? {})) {
      const name = list.find((r) => r.campaign_id === id)?.campaign_name
      if (place.mostPerDay && name) most[name] = place.mostPerDay
    }
    const text = summaryText(posts, most)
    if (text) await notify(profile.id, { ...text, tag: `summary-${today}` })
  }
}

/** Phone error reports (cutter_errors, the cutter function's `report`) are
 *  read to fix something, not kept: older than this they go. */
const ERRORS_KEPT_DAYS = 60

/** Once a day, the reports past ERRORS_KEPT_DAYS are deleted. The day it was
 *  done is kept in cutter_config `errors-swept`, like the summary's, so a tick
 *  does it once - and marked first, so a run that stops leaves it for tomorrow. */
async function sweepErrors(now: number): Promise<void> {
  const today = new Date(now).toISOString().slice(0, 10)
  const { data: swept } = await db.from('cutter_config').select('value').eq('key', 'errors-swept').maybeSingle()
  if (swept?.value === today) return
  await db.from('cutter_config').upsert({ key: 'errors-swept', value: today }, { onConflict: 'key' })
  const { error } = await db
    .from('cutter_errors')
    .delete()
    .lt('received_at', new Date(now - ERRORS_KEPT_DAYS * 24 * 60 * MINUTE).toISOString())
  if (error) throw new Error(error.message)
}

/** Posts still waiting for his OK whose time has gone: moved on an hour, and
 *  again each hour until midnight, then to the next morning
 *  (slots.ts laterWhileWaiting) - so what he approves late goes out at the
 *  time it shows, and a batch video counts on the day it will really post. */
async function moveOnWaiting(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, profile_id, post_at, slot, batch')
    .eq('status', 'waiting')
    .not('post_at', 'is', null)
    .lte('post_at', new Date(now).toISOString())
    .order('post_at', { ascending: true })
    .limit(200)
  const rows = (data ?? []) as Pick<Post, 'id' | 'profile_id' | 'post_at' | 'slot' | 'batch'>[]
  if (rows.length === 0) return
  const { data: profiles } = await db.from('cutter_profiles').select('id, timezone').in('id', [...new Set(rows.map((r) => r.profile_id))])
  const zones = new Map(((profiles ?? []) as Pick<Profile, 'id' | 'timezone'>[]).map((p) => [p.id, p.timezone]))
  for (const row of rows) {
    const tz = zones.get(row.profile_id)
    if (!tz) continue
    let at = laterWhileWaiting(Date.parse(row.post_at!), now + 5 * MINUTE, tz)
    // A batch video's day, time and slot follow it; a time another of the
    // campaign's holds (one video a slot) - a minute on.
    for (let tries = 0; tries < 10; tries++) {
      const date = localDate(new Date(at), tz)
      const time = localTime(new Date(at), tz)
      const { error } = await db
        .from('cutter_posts')
        .update({
          post_at: new Date(at).toISOString(),
          spread: null,
          ...(row.batch ? { batch: { ...row.batch, date, time }, ...(row.slot ? { slot: `${date} ${time}` } : {}) } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id)
        .eq('status', 'waiting')
        .eq('post_at', row.post_at!)
      if (!error) break
      if (error.code !== '23505') {
        console.error('moving a waiting post on failed', row.id, error)
        break
      }
      at += MINUTE
    }
  }
}

// --- Views, for Analytics (views.ts) ---------------------------------------------

const viewsKey = (profileId: string) => `views:${profileId}`

async function loadViews(profileId: string): Promise<ViewsCache> {
  const { data } = await db.from('cutter_config').select('value').eq('key', viewsKey(profileId)).maybeSingle()
  return parseCache(data?.value)
}

async function saveViews(profileId: string, cache: ViewsCache): Promise<void> {
  await db.from('cutter_config').upsert({ key: viewsKey(profileId), value: JSON.stringify(cache) }, { onConflict: 'key' })
}

/** How many videos the Cutter posted to an account in the views window.
 *  `accounts` is jsonb: the filter wants it as JSON text - given as an array
 *  it became `cs.{[object Object]}`, an error read as 0, so no Instagram
 *  account ever had views per video and Analytics stayed empty. */
async function postedThere(profileId: string, accountId: string, now: number): Promise<number> {
  const { count, error } = await db
    .from('cutter_posts')
    .select('id', { count: 'exact', head: true })
    .eq('profile_id', profileId)
    .eq('status', 'posted')
    .gte('post_at', new Date(now - VIEWS_WINDOW_DAYS * 24 * 60 * MINUTE).toISOString())
    .contains('accounts', JSON.stringify([{ id: accountId }]))
  if (error) throw new Problem(`The videos posted there couldn't be counted: ${error.message}`, true, 500)
  return count ?? 0
}

/** The tick's share of Analytics: the one account whose views are most due,
 *  read from Postiz. One question a tick, about once a day per account, so
 *  reading views never takes what posting needs from Postiz's hourly
 *  allowance. Only accounts a campaign posts to are read. */
async function refreshViews(now: number): Promise<void> {
  const [{ data: profiles }, { data: saved }] = await Promise.all([
    db.from('cutter_profiles').select('id, accounts, settings'),
    db.from('cutter_config').select('key, value').like('key', 'views:%'),
  ])
  const caches = new Map((saved ?? []).map((row: { key: string; value: string }) => [row.key, parseCache(row.value)]))
  let pick: { profileId: string; account: Account; cache: ViewsCache; due: number } | null = null
  for (const row of (profiles ?? []) as Pick<Profile, 'id' | 'accounts' | 'settings'>[]) {
    // Views come from Postiz: a login posting through Buffer has none to read.
    if (row.settings?.via === 'buffer') continue
    const inUse = new Set(Object.values(row.settings?.campaigns ?? {}).flatMap((c) => c.accounts ?? []))
    const cache = caches.get(viewsKey(row.id)) ?? { accounts: {} }
    for (const account of row.accounts ?? []) {
      if (account.disabled || !inUse.has(account.id)) continue
      const due = dueAt(cache.accounts[account.id])
      if (due <= now && (!pick || due < pick.due)) pick = { profileId: row.id, account, cache, due }
    }
  }
  if (!pick) return
  const { profileId, account, cache } = pick
  try {
    const { postiz: key } = await keysFor(profileId)
    const metrics = await postiz<unknown>(key, 'GET', `/analytics/${encodeURIComponent(account.id)}?date=${VIEWS_WINDOW_DAYS}`, undefined, 'read')
    const posted = await postedThere(profileId, account.id, now)
    cache.accounts[account.id] = remember(cache.accounts[account.id], readViews(account.platform, metrics, posted), new Date(now))
  } catch (error) {
    // Too many questions this hour: left as it was, for a later tick.
    if (error instanceof Problem && error.status === 429) return
    cache.accounts[account.id] = notRead(cache.accounts[account.id], error instanceof Error ? error.message : String(error), new Date(now))
  }
  await saveViews(profileId, cache)
}

/** One posted video's views, per account, when it is due a reading - a day,
 *  three days and a week after it went out (postViews.ts). One video a tick,
 *  so the hourly allowance posting needs is never used up; a 429 leaves it
 *  for a later tick. An answer that can't be read keeps a short sample in
 *  cutter_config (`postviews:unread`), to see what Postiz sent. */
async function refreshPostViews(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('id, profile_id, post_at, views, views_at, accounts, postiz_ids')
    .eq('status', 'posted')
    .not('postiz_ids', 'is', null)
    .gte('post_at', new Date(now - POST_VIEW_MAX_DAYS * 24 * 60 * MINUTE).toISOString())
    .lte('post_at', new Date(now - POST_VIEW_AGES_H[0] * 60 * MINUTE).toISOString())
    .order('views_at', { ascending: true, nullsFirst: true })
    .limit(50)
  const post = ((data ?? []) as Pick<Post, 'id' | 'profile_id' | 'post_at' | 'views' | 'views_at' | 'accounts' | 'postiz_ids'>[]).find(
    (p) => p.post_at !== null && postViewsDue(p.post_at, p.views_at, now),
  )
  if (!post) return
  const { postiz: key } = await keysFor(post.profile_id)
  const views: Record<string, number> = { ...post.views }
  let unread: unknown
  for (const ref of post.postiz_ids ?? []) {
    try {
      const answer = await postiz<unknown>(key, 'GET', `/analytics/post/${encodeURIComponent(ref.postId)}?date=30`, undefined, 'read')
      const count = postViewCount(answer)
      if (count === null) unread = answer
      else views[accountNameFor(post.accounts, ref.integration)] = count
    } catch (error) {
      if (error instanceof Problem && error.status === 429) return
      // The platform gives none for it (yet): read again at the next age.
    }
  }
  if (unread !== undefined) {
    await db.from('cutter_config').upsert({ key: 'postviews:unread', value: JSON.stringify(unread ?? null).slice(0, 2000) }, { onConflict: 'key' })
  }
  await update(post.id, { views, views_at: new Date(now).toISOString() })
}

/** What the Analytics tab shows: this login's accounts' views as last read.
 *  One read before the count was fixed gets its views per video here, from
 *  what it read and the videos posted there (fillPerVideo), and keeps it. */
async function views(profile: Profile): Promise<Response> {
  const cache = await loadViews(profile.id)
  const now = Date.now()
  let filled = false
  for (const account of profile.accounts ?? []) {
    const entry = cache.accounts[account.id]
    if (!entry || entry.perVideo !== null || entry.views === null || account.platform.startsWith('tiktok')) continue
    const next = fillPerVideo(entry, account.platform, await postedThere(profile.id, account.id, Date.parse(entry.at) || now).catch(() => 0))
    if (next !== entry) {
      cache.accounts[account.id] = next
      filled = true
    }
  }
  if (filled) await saveViews(profile.id, cache)
  return reply({ accounts: cache.accounts, month: await lastMonth(profile, now).catch(() => null) })
}

/** Every row a query gives, a page at a time: the database hands back at
 *  most 1000 rows a request, and his login sends more than that in a month
 *  (1111 on 2026-11-14). `page` runs the query, ordered, on one range. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>, most = 20_000): Promise<T[]> {
  const PAGE = 1000
  const rows: T[] = []
  for (let from = 0; from < most; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as T[]))
    if ((data ?? []).length < PAGE) break
  }
  return rows
}

/** The last 30 days for the top of Analytics (month.ts): this login's videos
 *  by the day they went out, their views and how many didn't go. */
async function lastMonth(profile: Profile, now: number): Promise<MonthDay[]> {
  const rows = await allPages<MonthRow>((from, to) =>
    db
      .from('cutter_posts')
      .select('post_at, status, views')
      .eq('profile_id', profile.id)
      .in('status', ['posted', 'failed', 'error'])
      .gte('post_at', new Date(now - (MONTH_DAYS + 1) * 24 * 60 * MINUTE).toISOString())
      .lte('post_at', new Date(now).toISOString())
      .order('post_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  )
  return monthDays(rows, now, profile.timezone || 'UTC')
}

/** The campaign tracker (tracker.ts): this login's posts in a week from
 *  Monday - `weeks` on from this one, back when negative - and the week
 *  before, for the campaigns that went quiet. */
async function week(profile: Profile, body: Record<string, unknown>): Promise<Response> {
  const now = Date.now()
  const tz = profile.timezone || 'UTC'
  const weeks = Math.max(-52, Math.min(52, Math.round(Number(body.weeks) || 0)))
  const monday = mondayOf(localDate(new Date(now), tz), weeks)
  // A day more each side: the dates are his, the times UTC.
  const from = `${addDays(monday, -8)}T00:00:00Z`
  const to = `${addDays(monday, 8)}T00:00:00Z`
  const rows = await allPages<TrackerRow>((first, last) =>
    db
      .from('cutter_posts')
      .select('post_at, status, campaign_id, campaign_name, batch')
      .eq('profile_id', profile.id)
      .in('status', [...TRACKED_STATUSES])
      // One that failed before it was sent has no time: its batch day counts.
      .or(`and(post_at.gte.${from},post_at.lt.${to}),and(post_at.is.null,status.eq.failed,created_at.gte.${addDays(monday, -16)}T00:00:00Z,created_at.lt.${to})`)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(first, last),
  )
  return reply(trackerWeek(rows, monday, now, tz, new Set(Object.keys(profile.settings.ended ?? {}))))
}

/** Asks Postiz how the posts that were due went: posted (with links), or
 *  failed on the platform. One question per person, a few times at most. */
async function checkPosted(now: number): Promise<void> {
  // Every 8 minutes for the first six looks, then hourly, for three days:
  // a post Postiz publishes late used to stay "Scheduled" for ever once
  // the six looks were spent (one from 2026-10-16 still was a week on).
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .eq('status', 'scheduled')
    .lt('post_at', new Date(now - 2 * MINUTE).toISOString())
    .gt('post_at', new Date(now - UNCONFIRMED_MS).toISOString())
    .or(
      `checked_at.is.null,and(checks.lt.6,checked_at.lt.${new Date(now - 8 * MINUTE).toISOString()}),checked_at.lt.${new Date(now - 60 * MINUTE).toISOString()}`,
    )
    .limit(100)
  const byProfile = new Map<string, Post[]>()
  // Gone through Buffer on every account: checkBuffer follows those.
  for (const post of ((data ?? []) as Post[]).filter((p) => !viaBufferOnly(p))) {
    byProfile.set(post.profile_id, [...(byProfile.get(post.profile_id) ?? []), post])
  }
  for (const [profileId, posts] of byProfile) {
    try {
      const { postiz: key } = await keysFor(profileId)
      const { data: zone } = await db.from('cutter_profiles').select('timezone').eq('id', profileId).single()
      const tz = (zone as Pick<Profile, 'timezone'> | null)?.timezone ?? 'America/Toronto'
      // A YouTube copy moved to YouTube's new day is looked for at its own time.
      const times = posts.flatMap((p) => [new Date(p.post_at!).getTime(), ...(p.postiz_ids ?? []).flatMap((ref) => (ref.at ? [Date.parse(ref.at)] : []))])
      const found = await postsAround(key, Math.min(...times) - 60 * MINUTE, Math.max(...times) + 60 * MINUTE, 'read')
      const byId = new Map(found.map((p) => [p.id, p]))
      for (const post of posts) {
        const mine = (post.postiz_ids ?? []).map((ref) => byId.get(ref.postId)).filter((p): p is PostizPost => Boolean(p))
        const links: Record<string, string> = { ...(post.release_urls ?? {}) }
        for (const p of mine) {
          if (!p.releaseURL || !p.integration?.name) continue
          // Two accounts can share a name: each keeps its own link.
          const account = post.accounts.find((a) => a.id === p.integration?.id)
          links[accountName(account?.name ?? p.integration.name, account?.platform ?? p.integration.providerIdentifier, post.accounts)] = p.releaseURL
        }
        // None of its posts in Postiz any more, well past its time: it never
        // went out (2026-10-29: one of Loveable zi's sat in Scheduled for two
        // days at the top of the list, Postiz saying "Post not found").
        const lost = post.accounts.filter((a) => !a.held && (post.postiz_ids ?? []).some((ref) => ref.integration === a.id))
        if (mine.length === 0 && lost.length > 0 && post.checks >= 6 && Date.parse(post.post_at!) < Date.now() - 60 * MINUTE) {
          const names = [...new Set(lost.map((a) => (a.profile ? userName(a) : accountName(a.name, a.platform, post.accounts))))].join(', ')
          const saved = await update(post.id, {
            status: 'error',
            checked_at: new Date().toISOString(),
            checks: post.checks + 1,
            ...(await missedFields(post, `Not posted to ${names}. Postiz no longer has it.`, lost, tz)),
          })
          await notifyMissed(profileId, saved)
          continue
        }
        const errored = mine.filter((p) => p.state === 'ERROR')
        const published = mine.length > 0 && mine.every((p) => p.state === 'PUBLISHED' || p.state === 'ERROR') && errored.length < mine.length
        const fields: Partial<Post> = { checked_at: new Date().toISOString(), checks: post.checks + 1, release_urls: links }
        const missed = post.accounts.filter((a) => errored.some((p) => p.integration?.id === a.id))
        // A trial reel Instagram turned down for its daily limit, or an
        // account that can't post trials: learnt once, said once.
        const trialNote = await learnFromTrial(profileId, post, errored, mine.filter((p) => p.state === 'PUBLISHED')).catch((error) => {
          console.error('learning from a trial reel failed', post.id, error instanceof Error ? error.message : String(error))
          return null
        })
        if (errored.length > 0 && !published && trialNote) {
          fields.status = 'error'
          fields.error = trialNote
        } else if (errored.length > 0 && !published) {
          fields.status = 'error'
          Object.assign(fields, await missedFields(post, `Postiz couldn't publish it to ${notPostedNote(errored, post.accounts).replace(/^Not posted to |\.$/g, '')}. Open Postiz to see why.`, missed, tz))
        } else if (published) {
          fields.status = 'posted'
          if (!post.repost_of) {
            const due = repostDueAt(Date.now(), post.rules.repost)
            if (due !== null && !post.reposted_at) fields.repost_at = new Date(due).toISOString()
          }
          if (errored.length > 0) Object.assign(fields, await missedFields(post, notPostedNote(errored, post.accounts), missed, tz))
        }
        const saved = await update(post.id, fields)
        // A copy kept for a Buffer backup is no longer needed.
        if (saved.status !== 'scheduled') await removeParts(saved).catch(() => {})
        // Every video that misses an account is money lost: he hears of each
        // one (2026-10-29: "I'm not always going to know").
        if (errored.length > 0 && saved.status !== 'scheduled' && !trialNote) await notifyMissed(profileId, saved)
      }
    } catch (error) {
      console.error('check failed', profileId, error instanceof Error ? error.message : String(error))
    }
  }
}

/** How long a scheduled post is asked after before it is given up on. */
const UNCONFIRMED_MS = 3 * 24 * 60 * MINUTE

/** A post Postiz never confirmed in three days of asking is marked so,
 *  instead of sitting in Scheduled with nothing to do about it. */
async function giveUpUnconfirmed(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .eq('status', 'scheduled')
    .lt('post_at', new Date(now - UNCONFIRMED_MS).toISOString())
    .gte('checks', 6)
    .limit(50)
  for (const post of (data ?? []) as Post[]) {
    const saved = await update(post.id, {
      status: 'error',
      error: 'Postiz never said whether it went out. Open Postiz to see; Post again sends it again.',
      checked_at: new Date(now).toISOString(),
    })
    await removeParts(saved).catch(() => {})
    await notifyMissed(post.profile_id, saved, `${post.campaign_name}: not posted?`)
  }
}

/** Every account of the post went through Buffer instead of Postiz. */
function viaBufferOnly(post: Post): boolean {
  return post.accounts.length > 0 && post.accounts.every((a) => post.buffer_ids?.[a.id])
}

/** Posts that went through Buffer: posted once Buffer has sent them all, with
 *  their links - and then the server's copy of the video goes. */
async function checkBuffer(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .eq('status', 'scheduled')
    .not('buffer_ids', 'is', null)
    .lt('post_at', new Date(now - 2 * MINUTE).toISOString())
    .lt('checks', 12)
    .or(`checked_at.is.null,checked_at.lt.${new Date(now - 8 * MINUTE).toISOString()}`)
    .limit(30)
  const profiles = new Map<string, { profile: Profile; keys: string[] }>()
  for (const post of ((data ?? []) as Post[]).filter(viaBufferOnly)) {
    try {
      if (!profiles.has(post.profile_id)) {
        const { data: row } = await db.from('cutter_profiles').select('*').eq('id', post.profile_id).single()
        profiles.set(post.profile_id, { profile: row as Profile, keys: await bufferKeysFor(post.profile_id) })
      }
      const { profile, keys } = profiles.get(post.profile_id)!
      const channels = profile.settings.backup?.channels ?? []
      const refs = { ...post.buffer_ids! }
      const links: Record<string, string> = { ...(post.release_urls ?? {}) }
      for (const account of post.accounts) {
        const ref = refs[account.id]
        if (ref.status === 'sent' || ref.status === 'error') continue
        const key = keys[channels.find((c) => c.id === ref.channelId)?.key ?? -1]
        if (!key) continue
        const read = await readBufferPost(key, ref.postId)
        refs[account.id] = { ...ref, status: read.status, ...(read.link ? { link: read.link } : {}) }
        if (read.link) links[accountName(account.name, account.platform, post.accounts)] = read.link
      }
      const fields: Partial<Post> = { buffer_ids: refs, release_urls: links, checked_at: new Date().toISOString(), checks: post.checks + 1 }
      if (post.accounts.every((a) => refs[a.id].status === 'sent' || refs[a.id].status === 'error')) {
        const errored = post.accounts.filter((a) => refs[a.id].status === 'error')
        const names = errored.map(userName).join(', ')
        if (errored.length === post.accounts.length) {
          fields.status = 'error'
          fields.error = `Buffer couldn't post it to ${names}. Open Buffer to see why.`
        } else {
          fields.status = 'posted'
          if (!post.repost_of) {
            const due = repostDueAt(Date.now(), post.rules.repost)
            if (due !== null && !post.reposted_at) fields.repost_at = new Date(due).toISOString()
          }
          if (errored.length > 0) fields.error = `Not posted to ${names} (Buffer couldn't).`
        }
      }
      const saved = await update(post.id, fields)
      if (saved.status !== 'scheduled') await removeParts(saved).catch(() => {})
      if (saved.status === 'error' || (saved.status === 'posted' && saved.error && !post.error)) {
        await notifyMissed(post.profile_id, saved)
      }
    } catch (error) {
      console.error('buffer check failed', post.id, error instanceof Error ? error.message : String(error))
      await update(post.id, { checked_at: new Date().toISOString(), checks: post.checks + 1 }).catch(() => {})
    }
  }
}

/** "Postiz is down" switched on: the posts Postiz holds on accounts all backed
 *  up by Buffer go through Buffer instead - a few hours before their time, or,
 *  missed in the last two hours, from now on, apart (handOverPlan) - and come
 *  out of Postiz once it answers again (unpostHanded), so none goes twice. A
 *  post with an account Buffer doesn't back up stays with Postiz: Postiz can
 *  only take a post out whole. */
async function handOver(now: number): Promise<void> {
  const { data: profiles } = await db.from('cutter_profiles').select('*').eq('settings->backup->>active', 'true').limit(20)
  for (const profile of (profiles ?? []) as Profile[]) {
    const matched = backupFor(profile)
    if (Object.keys(matched).length === 0) continue
    const { data } = await db
      .from('cutter_posts')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('status', 'scheduled')
      .gte('post_at', new Date(now - MISSED_MS).toISOString())
      .lte('post_at', new Date(now + HAND_AHEAD_MS).toISOString())
      .limit(50)
    // Never one with a paused or capped account: that waits for its turn as before.
    const posts = ((data ?? []) as Post[]).filter(
      (p) =>
        p.accounts.length > 0 &&
        !p.batch?.trial &&
        p.accounts.every((a) => matched[a.id] && !a.held) &&
        p.accounts.some((a) => !p.buffer_ids?.[a.id]),
    )
    // Earliest first, while each channel has room: the rest on a later tick.
    const room = await bufferRoom(profile)
    for (const { post, dueAt } of handOverPlan(posts, now)) {
      if (post.accounts.some((a) => (room.get(matched[a.id].id) ?? 0) <= 0)) continue
      const claimed = await claim(post.id)
      if (!claimed) continue
      try {
        const { post: handed, problems } = await toBuffer(profile, claimed, claimed.accounts, dueAt, room)
        if (viaBufferOnly(handed)) await update(handed.id, { post_at: new Date(dueAt).toISOString(), error: null, checks: 0, checked_at: null })
        else if (problems.length > 0) await update(handed.id, { error: `Couldn't go through Buffer: ${problems.join(' ')}` })
      } catch (error) {
        await update(post.id, { error: `Couldn't go through Buffer: ${error instanceof Error ? error.message : String(error)}` }).catch(() => {})
      } finally {
        await release(post.id)
      }
    }
  }
}

/** Posts handed to Buffer that Postiz still holds: taken out of Postiz as
 *  soon as it answers, a few each tick. */
async function unpostHanded(): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .in('status', ['scheduled', 'posted', 'error'])
    .not('buffer_ids', 'is', null)
    .not('postiz_ids', 'is', null)
    .order('updated_at', { ascending: true })
    .limit(10)
  for (const post of ((data ?? []) as Post[]).filter(viaBufferOnly)) {
    try {
      if (post.postiz_ids?.[0]) await deleteScheduled((await keysFor(post.profile_id)).postiz, post)
      await update(post.id, { postiz_ids: null })
    } catch {
      // Postiz still down: to the back of the line, for a later tick.
      await update(post.id, {}).catch(() => {})
    }
  }
}

/** Pump.fun pays only if he submits within two hours of it going live: the
 *  moment it is live (or twenty minutes after its time, if Postiz hasn't
 *  said), he is told, with the link when there is one. */
async function remind(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .in('status', ['scheduled', 'posted'])
    .is('reminded_at', null)
    .lt('post_at', new Date(now).toISOString())
    .gt('post_at', new Date(now - 6 * 60 * MINUTE).toISOString())
    .limit(50)
  for (const post of (data ?? []) as Post[]) {
    if (!post.rules.remind) continue
    const live = post.status === 'posted'
    if (!live && new Date(post.post_at!).getTime() > now - 20 * MINUTE) continue
    const link = Object.values(post.release_urls ?? {})[0]
    await update(post.id, { reminded_at: new Date().toISOString() })
    await notify(post.profile_id, {
      title: `Submit your ${post.campaign_name} video now`,
      body: `It's ${live ? 'live' : 'going out'} - submit it within 2 hours to get paid.`,
      tag: `remind-${post.id}`,
      url: link ?? `/campaign.html#posts`,
    })
  }
}

/** Reposting is the platform's own button (TikTok, Instagram), which Postiz
 *  cannot press for him and neither can this app. So when a repost is due -
 *  the campaign's opt-in, N days after the post went live - he is told, with
 *  the post's link, and does it himself in a couple of taps. Told once per
 *  post; `reposted_at` records when, and the Posts screen shows "Time to
 *  repost" for a few days after. */
async function remindReposts(now: number): Promise<void> {
  const { data } = await db
    .from('cutter_posts')
    .select('*')
    .eq('status', 'posted')
    .is('reposted_at', null)
    .not('repost_at', 'is', null)
    .lte('repost_at', new Date(now).toISOString())
    .limit(50)
  for (const post of (data ?? []) as Post[]) {
    // Marked first: a run that stops half-way never tells him twice.
    await db.from('cutter_posts').update({ reposted_at: new Date().toISOString() }).eq('id', post.id).is('reposted_at', null)
    if (!post.rules.repost?.on) continue
    const link = Object.values(post.release_urls ?? {})[0]
    await notify(post.profile_id, {
      title: `Time to repost your ${post.campaign_name} video`,
      body: `It went live ${post.rules.repost.afterDays} days ago - open it and tap Repost.`,
      tag: `repost-${post.id}`,
      url: link ?? `/campaign.html#posts`,
    })
  }
}

// --- The planner's bridge -----------------------------------------------------
//
// The planner (ugc-planner, same Supabase project) asks which Postiz channels
// a finished campaign still holds, so he can free them on his 30-channel plan
// (its planner-postiz function, owner only). Server to server: the planner
// function proves itself with the project's service key, which this function
// already holds and which already seals every key in cutter_profile_secrets -
// so accepting it opens nothing that key did not already open, and there is
// no second secret to set or rotate. Read-only toward Postiz: it lists
// accounts and never changes one, and no Postiz key leaves this function.

async function bridgeAllowed(req: Request): Promise<boolean> {
  const sent = req.headers.get('x-planner-bridge')
  if (!sent || sent.length < 20) return false
  const [a, b] = await Promise.all([sha256(sent), sha256(SERVICE_KEY)])
  return a === b
}

async function channels(body: Record<string, unknown>): Promise<Response> {
  const campaignId = typeof body.cutterCampaignId === 'string' ? body.cutterCampaignId.trim() : ''
  if (campaignId === '') return reply({ error: 'cutterCampaignId is required.' }, 400)

  const { data: rows, error } = await db.from('cutter_profiles').select('id, settings')
  if (error) throw new Problem('Could not read the posting profiles.', true, 502)
  const linked = ((rows ?? []) as Pick<Profile, 'id' | 'settings'>[]).filter(
    (p) => (p.settings?.campaigns?.[campaignId]?.accounts ?? []).length > 0,
  )
  if (linked.length === 0) return reply({ profiles: [] })

  const ids = linked.map((p) => p.id)
  const [{ data: pending }, { data: named }] = await Promise.all([
    db
      .from('cutter_posts')
      .select('profile_id, campaign_id, status, post_at, accounts')
      .in('profile_id', ids)
      .in('status', [...PENDING_STATUSES])
      .limit(2000),
    db
      .from('cutter_posts')
      .select('campaign_id, campaign_name, created_at')
      .in('profile_id', ids)
      .order('created_at', { ascending: false })
      .limit(1000),
  ])
  const names = new Map<string, string>()
  for (const row of named ?? []) if (!names.has(row.campaign_id)) names.set(row.campaign_id, row.campaign_name)

  const now = Date.now()
  const profiles = await Promise.all(
    linked.map(async (p) => {
      try {
        const integrations = await listAccounts((await keysFor(p.id)).postiz)
        const posts = ((pending ?? []) as (PendingPost & { profile_id: string })[]).filter((r) => r.profile_id === p.id)
        return { id: p.id, ...channelReport(campaignId, p.settings?.campaigns ?? {}, integrations, posts, names, now) }
      } catch (error) {
        return { id: p.id, error: error instanceof Error ? error.message : String(error) }
      }
    }),
  )
  return reply({ profiles })
}

async function tickAllowed(secret: unknown): Promise<boolean> {
  if (typeof secret !== 'string' || secret.length < 20) return false
  const { data } = await db.from('cutter_config').select('value').eq('key', 'tick_secret').maybeSingle()
  return Boolean(data?.value) && sameText(data!.value, secret)
}

/** Two strings compared in the same time wherever they differ, so how long
 *  the answer takes says nothing about how much of a guess was right. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** An id from the phone used as a key in an object: never one of the names
 *  that reach into JavaScript's own objects. */
const plainKey = (id: string): boolean => id !== '__proto__' && id !== 'constructor' && id !== 'prototype'

// --- The door -----------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = new URL(req.url)
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.includes('/video/')) return serveVideo(req, url)
  if (req.method !== 'POST') return reply({ error: 'POST only.' }, 405)
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return reply({ error: 'Not JSON.' }, 400)
  }
  try {
    if (body.action === 'tick') {
      if (!(await tickAllowed(body.secret))) return reply({ error: 'No.' }, 403)
      later(tick())
      return reply({ ok: true })
    }
    if (body.action === 'channels') {
      if (!(await bridgeAllowed(req))) return reply({ error: 'No.' }, 403)
      return await channels(body)
    }
    let spaceId: string | null
    try {
      spaceId = await spaceFor(body.token)
    } catch {
      // Couldn't check it: try again, never signed out for it.
      return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
    }
    if (!spaceId) return reply({ error: 'signed-out' }, 401)
    const action = String(body.action ?? '')
    if (action === 'connect') return await connect(spaceId, body)
    // This login's posting as it is set up on the server (its keys stay
    // sealed here): a phone that lost its link to it - signed out, or its
    // storage gone - takes it back with no keys typed again (his report,
    // 2026-12-04: "I have to redo my API keys"). Only this login's own.
    if (action === 'my-posting') {
      const { data, error } = await db.from('cutter_profiles').select('*').eq('space_id', spaceId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      if (error) throw new Problem('The server is busy for a moment. Try again.', true, 503)
      return reply({ profile: data ? await profileView(data as Profile) : null })
    }
    if (action === 'unpush') {
      if (typeof body.endpoint === 'string') await db.from('cutter_push').delete().eq('endpoint', body.endpoint)
      return reply({ ok: true })
    }
    const profile = await profileFor(spaceId, body.profile)
    switch (action) {
      case 'profile':
        return reply(await profileView(profile))
      case 'accounts':
        return reply(await profileView(await refreshAccounts(profile)))
      case 'save-campaign':
        return await saveCampaign(profile, body)
      case 'save-place':
        return await savePlace(profile, body)
      case 'save-limits':
        return await saveLimits(profile, body)
      case 'save-timezone':
        return await saveTimezone(profile, body)
      case 'attach-accounts':
        return await attachAccounts(profile, body)
      case 'push':
        return await savePush(profile, body)
      case 'start':
        return await start(profile, body)
      case 'write-caption':
        return await captionFor(profile, body)
      case 'recheck-captions':
        return await recheckCaptions(profile, body)
      case 'sent':
        return await sent(profile, body)
      case 'posts':
        return await listPosts(profile)
      case 'edit':
      case 'approve':
      case 'ready':
      case 'reject':
      case 'unschedule':
      case 'move':
      case 'retry':
      case 'retry-accounts':
      case 'self':
      case 'later':
        return await act(profile, action, body)
      case 'stop-campaign':
        return await stopCampaign(profile, body)
      case 'recaption':
        return await recaption(profile, body)
      case 'stop-posts':
        return await stopPicked(profile, body)
      case 'respread-batches':
        return await respreadBatches(profile, body)
      case 'end-campaign':
        return await endCampaign(profile, body)
      case 'backup':
        return await saveBackup(profile, body)
      case 'views':
        return await views(profile)
      case 'week':
        return await week(profile, body)
      case 'insights':
        return await insights(profile)
      case 'format-alarm':
        return await setFormatAlarm(profile, body)
      case 'format-changed':
        return await formatChanged(profile, body)
      case 'best-hours':
        return await saveBestHours(profile, body)
      case 'headline-ideas':
        return await headlineIdeas(profile, body)
      case 'read-note':
        return await readNote(profile, body)
      case 'video-headline':
        return await videoHeadline(profile, body)
      case 'motion-plan':
        return await motionPlan(profile, body)
      case 'motion-result':
        return await motionResult(profile, body)
      case 'trial-read':
        return await trialRead(profile, body)
      case 'warmup-niche':
        return await warmupNiche(profile, body)
      case 'warmup-read':
        return await warmupRead(profile, body)
      case 'trial-reword':
        return await trialReword(profile, body)
      case 'trial-headlines':
        return await trialHeadlines(profile, body)
      default:
        return reply({ error: 'Unknown action.' }, 400)
    }
  } catch (error) {
    if (error instanceof Problem) return reply({ error: error.message, later: error.later }, error.status)
    console.error(error)
    return reply({ error: `Something went wrong on the server (${error instanceof Error ? error.message : String(error)}).`, later: true }, 500)
  }
})

