// The Batch tab: for one campaign, a bank of reactions (they go first, with
// the headline), product showcases, headlines and music. He picks how many
// a day and taps Start once; the batch keeps going (batchRun.ts) - the next
// week made now, the days after whenever the app is open - until every
// different video is made. The videos are mixed from the bank (batch.ts),
// made one after another on this phone or on the engine, and sent up - each
// for one of the campaign's posting times - to wait for his approval.

import { BeatDropPicker } from './BeatDropPicker'
import { TrackName, TrackPlayer } from './TrackPlayer'
import { useEffect, useMemo, useRef, useState } from 'react'

import { VideoPicker } from '../VideoPicker'
import { CopiesCard } from './CopiesCard'
import { hearsTalking } from './copyTalk'
import { pickArrived, pickSaved } from '../pickWatch'
import {
  dayLabel,
  emptyBank,
  DEFAULT_FORMULA,
  formulaLine,
  headlinesFrom,
  logoName,
  madeWith,
  ONLY_HOOK_ELSE,
  rememberUsed,
  stepTitle,
  BATCH_LOOKS,
  looksOf,
  looksToMix,
  type BatchLook,
  type LookShare,
  todayHere,
  usesSteps,
  formatBank,
  formatSharesFrom,
  formatsOf,
  withFormats,
  FORMAT_KINDS,
  type BatchFormat,
  type FormatKind,
  type BankFile,
  type CopySource,
  type BatchBank,
  type BatchFormula,
  type BatchStep,
  withoutName,
  batchCaptionLook,
  describeWeek,
  FIRST_WEEK,
  weekCount,
  weekOn,
  weekPlan,
  WEEK_ORDER,
  WEEKDAY_NAMES,
  WEEKDAY_WORDS,
  songsOf,
  withSongFormat,
  addToFormat,
} from './batch'

/** "Talking head", "Reaction" - a format's kind in words. */
/** A split screen's missing clips, said plainly. */
const SPLIT_MISSING: Record<string, string> = {
  'a clip for Under your reaction': 'a match clip',
  'a clip for You at the computer': 'a clip of you at the computer',
  'a clip for The product': 'the product',
}

const formatLabel = (kind: FormatKind) => FORMAT_KINDS.find((k) => k.kind === kind)?.label ?? 'Format'
import { StepOrder } from './StepOrder'
import { CaptionHeight } from './CaptionHeight'
import { CAPTION_STYLES, defaultCaptionSize, defaultCaptionStyle, type CaptionWord } from './captions'
import { DropCheck } from './DropCheck'
import { DropIn, HOOK, dropInto } from './DropIn'
import { choicesOf, queueRecheck, withChoices } from './dropQueue'
import { ClipEditor } from './ClipEditor'
import { SpeedRow, SpeedRunner, TalkClips } from './TalkClips'
import { ScriptCheck } from './ScriptCheck'
import { filesOfClip } from './clipEdit'
import { defaultEffects, effectsFor } from './defaultEffects'
import { StepTexts } from './StepTexts'
import { BatchStatus } from './BatchStatus'
import { Mark } from './Mark'
import { BrandBadge } from './HomeTop'
import { batchState, lastReadyAt, statusDays } from './batchNow'
import { ClipViewer } from './ClipViewer'
import { describeClip } from './clipCheck'
import { report as reportProblem } from '../report'
import { filmingOf } from './filming'
import { faceAndLook, pairsOf, readTake, withSides } from './twinDrop'
import { openPrompter } from './prompterLink'
import { parseTwinScript } from './twinScript'
import { TwinMade } from './TwinMade'
import { TwinCaptions, shownWords } from './TwinCaptions'
import { twinVideos } from './twinMake'
import { shortNumber } from './analytics'
import {
  assumedLook,
  dropHook,
  groupHooks,
  hookLabel,
  hookOfJob,
  hookOfPost,
  hookStats,
  sameHook,
  sameLook,
  weakHooks,
  type HookKey,
} from './batchHooks'
import { fingerprint, skippedNotice } from './fingerprint'
import { PHASE_LABEL, formatTime, labelOf, type Job } from './jobs'
import type { Angle, Campaign } from './look'
import { CheckMark, ChevronDown, CloseIcon, MinusIcon, PlusIcon } from './icons'
import { MAX_TRACK_MB } from './music'
import { copySong, useMusicBank } from './musicBank'
import {
  accountLabel,
  batchTimesOn,
  lastPosts,
  listPosts,
  ownDayTimes,
  placeFor,
  stoppable as notOutYet,
  stopPostsNow,
  timeLabel,
  type LocalPosting,
  type ServerPost,
} from './posting'
import { dropSettings } from './prepareDrop'
import { keptWords, talkWords } from './talkCaptions'
import { deleteBankFile, forgetJob, heldVideos, loadBankFile, loadBatchBank, retireBankFiles, saveBankFile, saveBatchBank, type JobPhase } from './store'
import {
  AHEAD_DAYS,
  dayVideos,
  daysToMake,
  growthSummary,
  MOST_A_DAY,
  perDayOn,
  withAccountsPerDay,
  formatShare,
  withPercent,
  withGrowth,
  withPerDay,
  leftToMake,
  missingFor,
  nextInLine,
  oneAtATime,
  overfull,
  stopBatch,
  stopCopies,
  goCopies,
  copiesToMake,
  isToppingUp,
  letGo,
  runSlots,
  settled,
  startOver,
  takeOutHook,
  dislikedBy,
  takenBy,
  topUp,
  trimDown,
  variationParts,
  type BatchVideo,
  type NothingToMake,
} from './batchRun'
import { FormulaPreview } from './FormulaPreview'
import { FormulaEndings } from './FormulaEndings'
import { CORNER_SIZES, DEFAULT_CORNER } from './greenScreenRender'
import { MoneyRow, SplitLines } from './SplitLines'
import { HookPlace } from './HookPlace'
import { ShareFormatButton } from './ShareFormat'
import { BatchAccounts } from './BatchAccounts'
import { copySteps, separate, sharedWith } from './formatCopy'
import type { SplitRole } from './splitScreen'
import { CountdownMarks, CountdownWords, lookOf } from './CountdownCard'
import { EXAMPLE_CTA, EXAMPLE_STEPS } from './countdown'
import { EXAMPLE_DM_CTA, dmSoundOn, type DmRole } from './dmHook'
import { MusicVolume } from './MusicVolume'
import {
  carryOnEngineJob,
  engineJob,
  engineUrl,
  stopEngineJob,
  type EngineJob,
} from './engine'
import { serverConnected } from './serverFlag'
import { lastServerStatus, linkProblem, roomProblem, sendingLine, serverCommand, serverMaking, SERVER_LINK_EVENT, type LinkEvent } from './serverLink'

const LAST_KEY = 'batch.campaign'

export type { BatchVideo } from './batchRun'

/** A moment for the tab to draw once more: the videos a top-up just queued
 *  reach it (`jobs`) on its next draw, not the moment the top-up ends. */
const nextDraw = () => new Promise<void>((resolve) => setTimeout(resolve, 150))

/** What a change says of the videos it left alone because they were being made. */
function makingNote(making: number): string {
  if (making === 0) return ''
  return making === 1
    ? ' The one being made right now is finished as it was - change it too once it is in Posts, if you want.'
    : ` The ${making} being made right now are finished as they were - change them too once they are in Posts, if you want.`
}

/** Calls `run` when it first shows and whenever `signal` changes - a hook of
 *  its own, so the tab's code below its early returns can use one. */
function WhenChanged({ signal, run }: { signal: string; run: () => void }) {
  const runRef = useRef(run)
  runRef.current = run
  useEffect(() => runRef.current(), [signal])
  return null
}

/** Calls `run` a moment after `due` is true for a new `signal` - so tapping
 *  + five times makes one top-up, not five. A component of its own so its
 *  hook can sit below the Batch tab's early returns. */
function WhenDue({ due, signal, run }: { due: boolean; signal: string; run: () => void }) {
  const runRef = useRef(run)
  runRef.current = run
  useEffect(() => {
    if (!due) return
    const timer = setTimeout(() => runRef.current(), 1200)
    return () => clearTimeout(timer)
  }, [due, signal])
  return null
}

type Kind = 'reactions' | 'products' | 'music'
/** Where new clips go: one of the bank's lists, or a step of the product. */
type Target = Kind | { step: string } | { format: string; as: 'reactions' | 'products'; role?: SplitRole | 'face' | DmRole }

const LEFT_KEY = 'batch.formulaLeft'

/** The left logo he last picked, for a campaign whose batch has none yet. */
function rememberedLeft(): BankFile | null {
  try {
    const raw = localStorage.getItem(LEFT_KEY)
    return raw ? (JSON.parse(raw) as BankFile) : null
  } catch {
    return null
  }
}

function rememberLeft(file: BankFile): void {
  try {
    localStorage.setItem(LEFT_KEY, JSON.stringify(file))
  } catch {
    /* only a convenience */
  }
}

function remembered(vary = false): string | null {
  try {
    return localStorage.getItem(vary ? `${LAST_KEY}:variations` : LAST_KEY)
  } catch {
    return null
  }
}

function remember(id: string, vary = false): void {
  try {
    localStorage.setItem(vary ? `${LAST_KEY}:variations` : LAST_KEY, id)
  } catch {
    // Just won't be picked first next time.
  }
}

/** Reaction files already reported (clipCheck), by fingerprint - each again
 *  once since the report says where a video starts it. */
const CHECKED_KEY = 'batch.reactionsChecked2'

function readList(key: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function writeList(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    // Reported again next time: harmless.
  }
}

const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`

/** The most "more each day" there is: from 1 a day to the most a day
 *  (MOST_A_DAY) in two days. */
const MAX_GROWTH = 25

/** "2 min ago", "at 14:05": when the server last said something. */
/** The Variations screen's own part, in place of a batch's posting, Start
 *  and progress (VariationsPanel.tsx): what to make, and what was made. */
export interface VariationsMode {
  make: (at: { campaign: Campaign; angle: Angle; bank: BatchBank; missing: string[]; jobs: Job[]; onRetry: (id: string) => void; onRemove: (id: string) => void }) => React.ReactNode
}

export function BatchView({
  campaigns,
  posting,
  jobs: allJobs,
  busyWith = null,
  onMake,
  onRetry,
  onRemove,
  onRush = () => {},
  variations = null,
  onPostingChanged = () => {},
  openCaptions = null,
  openCopy = null,
  onOpenedCopy = () => {},
  onOpenedCaptions = () => {},
  onPrompter = openPrompter,
}: {
  /** A Two of you script read on the teleprompter page, one side's lines:
   *  the app asks before leaving work that would be lost. */
  onPrompter?: (script: string, side: 'left' | 'right') => void
  /** A Two of you video's captions to fix, asked for from the Trybe tab:
   *  its campaign, format and takes opened here (his ask, 2026-12-05). */
  openCaptions?: { campaignId: string; combo: string } | null
  /** A copy of a shared format just added: its campaign picked, its card
   *  opened on its product steps, to change as they like. */
  openCopy?: { campaignId: string; formatId: string } | null
  onOpenedCopy?: () => void
  onOpenedCaptions?: () => void
  /** The campaign's accounts were changed here (BatchAccounts): the app
   *  reads the phone's posting again. */
  onPostingChanged?: () => void
  campaigns: Campaign[]
  posting: LocalPosting | null
  /** The batch videos still on this phone: being made, or failed. */
  jobs: Job[]
  /** What the phone is making now that isn't a batch video: the batch's
   *  videos wait their turn behind it. */
  busyWith?: { name: string; phase: JobPhase } | null
  /** Makes the videos; `retire` is footage to let go of once they are made. */
  onMake: (campaign: Campaign, angle: Angle, videos: BatchVideo[], retire?: string[]) => void
  onRetry: (id: string) => void
  onRemove: (id: string) => void
  /** Puts the campaign's batch videos first in the phone's line (Make now). */
  onRush?: (campaignId: string) => void
  /** Variations of a video (More -> Variations, variations.ts): the same
   *  screen and every setting, on a bank of its own - every hook made once
   *  with every body, kept on the phone, never scheduled or posted. */
  variations?: VariationsMode | null
}) {
  // The batch's own videos. Two of you videos (kept on the phone, never part
  // of the run) are only the format card's: counted here, they held Start
  // back ("Making 1 of 4"), and Stop took them out of the line.
  const jobs = useMemo(() => allJobs.filter((j) => !j.batch?.kept), [allJobs])
  const profile = posting?.profile ?? null
  const vary = variations !== null
  // The Trial reels campaign has its own screen (TrialView). Variations need
  // no accounts: nothing is posted.
  const choices = vary ? campaigns.filter((c) => !c.trial && !c.tribe) : profile ? campaigns.filter((c) => !c.trial && !c.tribe && placeFor(profile, c.id).accounts.length > 0) : []
  const [campaignId, setCampaignId] = useState(
    () => {
      const wanted = openCopy?.campaignId ?? openCaptions?.campaignId
      return wanted && choices.some((c) => c.id === wanted) ? wanted : (choices.find((c) => c.id === remembered(vary))?.id ?? choices[0]?.id ?? '')
    },
  )
  const campaign = choices.find((c) => c.id === campaignId) ?? null
  const [bank, setBank] = useState<BatchBank | null>(null)
  const [headlineText, setHeadlineText] = useState('')
  const [saving, setSaving] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** Clips just turned away as already in videos made, for Add anyway. */
  const [reuse, setReuse] = useState<{ target: Target; files: File[] } | null>(null)
  /** The format list he last tapped + Add on: what came of it is said right
   *  under it, not at the top of the tab out of sight (his report, 2026-12-17). */
  const [noticeAt, setNoticeAt] = useState<string | null>(null)
  const songs = useMusicBank()
  /** The campaign's posts as the server has them, for the times a day
   *  topped up keeps clear of; the last copy seen until they come. */
  const [posts, setPosts] = useState<ServerPost[]>(() => lastPosts())
  // The clip being watched full screen, and how to take it out from there.
  const [watching, setWatching] = useState<{ file: BankFile; note: string; out: () => void } | null>(null)
  /** The song whose beat drop is being marked (BeatDropPicker). */
  const [dropFor, setDropFor] = useState<BankFile | null>(null)
  useEffect(() => {
    if (!posting) return
    let alive = true
    const read = () => {
      void listPosts()
        .then((list) => {
          if (alive) setPosts(list)
        })
        .catch(() => {})
    }
    read()
    // Kept fresh while the tab is open (the shared list costs one read a
    // minute at most): the counts ahead and the Start over note read a stale
    // list for the whole session otherwise.
    const onVisible = () => document.visibilityState === 'visible' && read()
    const timer = window.setInterval(onVisible, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [posting, campaignId])
  /** Fingerprints being kept right now, so two picks that overlap cannot both
   *  keep the same recording. */
  const adding = useRef(new Set<string>())
  const bankRef = useRef(bank)
  bankRef.current = bank
  // The jobs as of the last draw: a change that waited for a top-up reads
  // the videos that top-up queued from here, not from its tap.
  const jobsRef = useRef(jobs)
  // The last top-up by itself that made nothing, and what it was asked for.
  const [idle, setIdle] = useState<{ bank: BatchBank | null; signal: string } | null>(null)
  const dueSignal = useRef('')
  jobsRef.current = jobs
  /** A top-up of this campaign's batch is being worked out or handed over. */
  const [topping, setTopping] = useState(false)
  /** What he is typing as videos a day, until it is a number. */
  const [perDayDraft, setPerDayDraft] = useState<string | null>(null)
  const [growthDraft, setGrowthDraft] = useState<string | null>(null)
  /** The Set order sheet is open. */
  /** The format whose product steps are being set (StepOrder). */
  const [ordering, setOrdering] = useState<string | null>(null)
  /** The format whose hook headline is being moved (HookPlace.tsx). */
  const [placing, setPlacing] = useState<string | null>(null)
  // The product step whose words are being placed on its phone screen (StepTexts.tsx).
  const [wordsFor, setWordsFor] = useState<string | null>(null)
  // The clip lists opened inside a format card: closed, a format with 45
  // step clips was ten phone screens long (his report, 2026-11-13: "it's so
  // squeezed in together").
  const [shownClips, setShownClips] = useState<ReadonlySet<string>>(() => new Set())
  const toggleClips = (key: string) =>
    setShownClips((now) => {
      const next = new Set(now)
      if (!next.delete(key)) next.add(key)
      return next
    })
  /** The format open below its card; "+ Add a format" choosing a kind. */
  const [openFormat, setOpenFormat] = useState<string | null>(null)
  // The format whose edited clips he is checking one by one (DropCheck.tsx).
  const [checking, setChecking] = useState<string | null>(null)
  /** The clip the check opens on (the quick look's Re-edit). */
  const [checkFirst, setCheckFirst] = useState<string | null>(null)
  /** A format's clips open in the clip editor (ClipEditor.tsx). */
  const [viewing, setViewing] = useState<string | null>(null)
  /** The clip the editor opens on (ClipEditor.tsx). */
  const [viewFirst, setViewFirst] = useState<string | null>(null)
  /** A format's clips that match their caption script, looked over at once (ScriptCheck.tsx). */
  const [scriptChecking, setScriptChecking] = useState<string | null>(null)
  const [choosingKind, setChoosingKind] = useState(false)
  /** The batch the engine is making for this campaign, as it last said. */
  const [engineState, setEngineState] = useState<EngineJob | null>(null)
  useEffect(() => {
    const id = bank?.engineJob
    setEngineState(null)
    if (!id || !engineUrl()) return
    let alive = true
    let going = true
    const look = () => {
      if (!going) return
      void engineJob(id)
        .then((job) => {
          if (!alive) return
          setEngineState(job)
          going = job.status === 'waiting' || job.status === 'making'
        })
        .catch(() => {})
    }
    look()
    const timer = window.setInterval(look, 15_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [bank?.engineJob])

  useEffect(() => {
    if (!campaign) return
    let cancelled = false
    setBank(null)
    // After the app's own top-up of this campaign, if one is running, so the
    // bank shown is the one it saved.
    void settled(campaign.id)
      .then(() => loadBatchBank(campaign.id, vary))
      .then((stored) => {
        if (cancelled) return
        // A batch from before gets its formats (batch.withFormats).
        const start = stored ?? emptyBank(campaign.id, campaign.angles[0].id)
        const loaded = withFormats(vary ? { ...start, variations: true } : start)
        setBank(loaded)
        setHeadlineText(loaded.headlines.join('\n'))
      })
    return () => {
      cancelled = true
    }
  }, [campaign?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // The Cutter server (serverLink.ts): clips going up, and its bank read
  // back - what it has made shows here as it happens.
  const [, setLinkTick] = useState(0)
  useEffect(() => {
    const onLink = (event: Event) => {
      const { campaignId: id, changed } = (event as CustomEvent<LinkEvent>).detail
      setLinkTick((n) => n + 1)
      if (!changed || id !== campaign?.id || vary) return
      void loadBatchBank(id).then((stored) => {
        if (!stored || stored.campaignId !== bankRef.current?.campaignId) return
        const withThem = withFormats(stored)
        setBank(withThem)
        bankRef.current = withThem
      })
    }
    window.addEventListener(SERVER_LINK_EVENT, onLink)
    return () => window.removeEventListener(SERVER_LINK_EVENT, onLink)
  }, [campaign?.id])

  // What each reaction file is made of, reported once per file (clipCheck):
  // some reactions made every video from them laggy and others never, and
  // this is how to tell those files apart without asking him anything.
  const reactionIds = bank?.reactions.map((f) => f.id).join(',') ?? ''
  useEffect(() => {
    const reactions = bank?.reactions ?? []
    if (reactions.length === 0) return
    let stopped = false
    const timer = setTimeout(() => {
      void (async () => {
        const seen = new Set(readList(CHECKED_KEY))
        for (const file of reactions) {
          if (stopped) return
          const key = file.fp ?? `${file.name}|${file.size}`
          if (seen.has(key)) continue
          try {
            const blob = await loadBankFile(file)
            if (!blob || stopped) continue
            const { made, rejected } = madeWith(posts, campaign?.id ?? '', file.name, true)
            const line = await describeClip(file.name, blob)
            reportProblem({ kind: 'check', phase: 'reaction', message: `${line}${made ? ` · ${made} made, ${rejected} rejected` : ''}` })
            seen.add(key)
            writeList(CHECKED_KEY, [...seen].slice(-300))
          } catch {
            // Not readable here: the render says so when it gets to it.
          }
        }
      })()
    }, 4000)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [reactionIds, posts.length]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The two of you format whose own words and pictures are being placed. */
  const [twinTexts, setTwinTexts] = useState<string | null>(null)
  /** Its takes being read as they are dropped in. */
  /** Two of you: the takes whose captions he is fixing (TwinCaptions.tsx). */
  /** Takes whose captions are being checked; `makeAfter`: the pairs to make once
   *  he is through (his ask, 2026-12-05: "make sure that I can check the
   *  captions before I make the video"). */
  const [twinCaptions, setTwinCaptions] = useState<{ format: string; takes: string[]; makeAfter?: { pairs: { left: string; right: string }[]; from: number } } | null>(null)
  // From the Trybe tab: once this campaign's bank is here, its format opened
  // on the video's takes.
  useEffect(() => {
    if (!openCaptions || !bank || bank.campaignId !== openCaptions.campaignId) return
    const m = /^twin:([^:]+):(.+)$/.exec(openCaptions.combo)
    onOpenedCaptions()
    if (!m) return
    if (!formatsOf(bank).some((f) => f.id === m[1])) {
      setNotice("This video's Two of you format is no longer in the batch.")
      return
    }
    setOpenFormat(m[1])
    setTwinCaptions({ format: m[1], takes: m[2].split('+') })
  }, [openCaptions, bank]) // eslint-disable-line react-hooks/exhaustive-deps
  // From Settings, Shared formats: the copy just added, open on its steps.
  useEffect(() => {
    if (!openCopy) return
    if (campaignId !== openCopy.campaignId && choices.some((c) => c.id === openCopy.campaignId)) {
      setCampaignId(openCopy.campaignId)
      return
    }
    if (!bank || bank.campaignId !== openCopy.campaignId) return
    onOpenedCopy()
    if (!formatsOf(bank).some((f) => f.id === openCopy.formatId)) return
    setOpenFormat(openCopy.formatId)
    setOrdering(openCopy.formatId)
    // Straight to its steps, where they change it (the card's top when it has none).
    window.setTimeout(() => {
      const card = document.getElementById(`format-${openCopy.formatId}`)
      ;(card?.querySelector('.step-order') ?? card)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 250)
  }, [openCopy, bank, campaignId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [twinReading, setTwinReading] = useState<{ format: string; done: number; total: number; name: string } | null>(null)
  const keep = (next: BatchBank) => {
    setBank(next)
    bankRef.current = next
    void saveBatchBank(next).catch(() => setProblem("The bank couldn't be saved on this phone. Free some space and try again."))
  }
  // Two of you: each format's pairs worked out again from its takes as they
  // are - so takes already in pair up by the rules as they are now (his
  // report, 2026-12-04: a left and a right that never paired).
  useEffect(() => {
    if (!bank) return
    const stale = formatsOf(bank).filter((f) => f.kind === 'twin' && JSON.stringify(pairsOf(f, bank.reactions).pairs) !== JSON.stringify(f.pairs ?? []))
    if (stale.length === 0) return
    keep({ ...bank, formats: formatsOf(bank).map((f) => (stale.includes(f) ? { ...f, pairs: pairsOf(f, bank.reactions).pairs } : f)) })
  }, [bank]) // eslint-disable-line react-hooks/exhaustive-deps

  // Two of you: each take heard once, in the background, as soon as it is
  // in - its words kept with the take (and so on the Cutter server too) - so
  // making a video is only drawing it, never listening to two takes first
  // (his report, 2026-12-04: "it takes a shit load of time").
  const [twinHearing, setTwinHearing] = useState<{ format: string; left: number } | null>(null)
  const hearing = useRef(false)
  const triedHearing = useRef(new Set<string>())
  const unheard = (b: BatchBank, formatId: string) => b.reactions.filter((r) => r.formats?.includes(formatId) && (r.role === 'left' || r.role === 'right') && !keptWords(r))
  const hearTakes = async (formatId: string) => {
    if (hearing.current) return
    hearing.current = true
    try {
      for (;;) {
        const latest = bankRef.current
        const todo = latest ? unheard(latest, formatId).filter((r) => !triedHearing.current.has(r.id)) : []
        if (todo.length === 0) break
        const clip = todo[0]
        triedHearing.current.add(clip.id)
        setTwinHearing({ format: formatId, left: todo.length })
        const blob = await loadBankFile(clip).catch(() => null)
        if (!blob) continue
        const words = await talkWords(clip, blob, { settings: dropSettings().settings, names: campaign?.brandWords ?? [] }).catch(() => null)
        const now = bankRef.current
        if (words && now) keep({ ...now, reactions: now.reactions.map((r) => (r.id === clip.id ? { ...r, captions: words } : r)) })
      }
    } finally {
      hearing.current = false
      setTwinHearing(null)
    }
  }
  const twinUnheard = bank ? formatsOf(bank).find((f) => f.kind === 'twin' && !f.paused && unheard(bank, f.id).length > 0)?.id : undefined
  useEffect(() => {
    if (twinUnheard && !hearing.current) void hearTakes(twinUnheard)
  }, [twinUnheard]) // eslint-disable-line react-hooks/exhaustive-deps

  // The formats doing better get more of the day, once their views say so
  // (batch.formatSharesFrom) - kept in the bank, which the server follows.
  const formatKey = bank?.formats?.map((f) => f.id).join(',') ?? ''
  useEffect(() => {
    const current = bankRef.current
    if (!current?.formats?.length || vary) return
    const shares = formatSharesFrom(posts, current.campaignId, current.formats)
    if (JSON.stringify(shares ?? null) === JSON.stringify(current.formatShares ?? null)) return
    keep({ ...current, formatShares: shares })
  }, [posts, formatKey]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!profile && !vary) {
    return (
      <section className="screen batch">
        <div className="screen-head">
          <h1>Batch</h1>
        </div>
        <p className="empty">Batches post through Postiz. Set posting up in Settings first.</p>
      </section>
    )
  }
  if (!campaign) {
    return (
      <section className="screen batch">
        <div className="screen-head">
          <h1>{vary ? 'Variations' : 'Batch'}</h1>
        </div>
        <p className="empty">{vary ? 'Make a campaign first: More, then Campaigns.' : 'No campaign posts anywhere yet. Pick its accounts first: Campaigns, open the campaign, then Posting.'}</p>
      </section>
    )
  }

  const place = placeFor(profile ?? undefined, campaign.id)
  const accounts = place.accounts.map((id) => profile?.accounts.find((a) => a.id === id)).filter((a) => a !== undefined)
  // As many times a day as he picked, spread over the whole day - or his own
  // (with more spread over the rest of the day when he wants more than he has).
  const today = todayHere()
  // Today's number: his, or - while it grows each day - where it has got to.
  const perDay = bank ? perDayOn(bank, today) : 1
  const week = bank ? weekOn(bank) : null
  // What he set: a number a day, or a number a week.
  const plan = week ? weekPlan(week) : null
  const planned = week ? weekCount(week) : perDay
  const growth = week ? 0 : (bank?.growth ?? 0)
  const rate = week ? `${planned} a week` : `${perDay} ${growth > 0 ? `today, +${growth} a day` : 'a day'}`
  // The week in words: "3 videos a week", "One on Monday, Wednesday and Friday."
  const weekWords = week ? describeWeek(week) : null
  const running = Boolean(bank?.running)
  const takenOn = takenBy(posts, jobs, campaign.id)
  const times = batchTimesOn(place, campaign.id, today, perDay)
  const random = ownDayTimes(place).length === 0
  const angle = campaign.angles.find((a) => a.id === bank?.angleId) ?? campaign.angles[0]
  // A format (Formats tab) is an angle too, but not a look for a batch.
  const batchAngles = campaign.angles.filter((a) => !a.isFormat)

  /** Files into a bank. `again`: he tapped Add anyway - clips already in
   *  videos made before are taken in again, each as a clip of its own
   *  (batch.usedKey). */
  const add = async (target: Target, files: File[], again = false) => {
    const kind: Kind = typeof target === 'string' ? target : 'step' in target ? 'products' : target.as
    const stepId = typeof target === 'object' && 'step' in target ? target.step : null
    // The format the clip is for (BankFile.formats).
    const format = typeof target === 'object' && 'format' in target ? target.format : null
    // A split screen's match clip or computer clip (splitScreen.ts).
    const role = typeof target === 'object' && 'format' in target ? target.role : undefined
    const listOf = (b: BatchBank | null): BankFile[] => (stepId ? (b?.steps?.find((s) => s.id === stepId)?.files ?? []) : (b?.[kind] ?? []))
    if (kind !== 'music') {
      const problemPicking = pickArrived(files)
      if (problemPicking) {
        setProblem(problemPicking)
        return
      }
    }
    setProblem(null)
    setNotice(null)
    setReuse(null)
    const added: BankFile[] = []
    // Already in the bank for another format, as the same kind of clip: put in
    // this format too, not skipped (his report, 2026-12-17: the chat he had
    // already added elsewhere "just doesn't want to put it in").
    const joined: string[] = []
    const skipped: string[] = []
    // Clips already in videos made before, since taken out (usedClips) - kept
    // for Add anyway.
    const usedBefore: File[] = []
    const mine = new Set<string>()
    try {
      for (const [i, file] of files.entries()) {
        if (kind === 'music' && file.size > MAX_TRACK_MB * 1e6) throw new Error(`${file.name} is over ${MAX_TRACK_MB} MB - pick a shorter one or an MP3.`)
        // The same recording is never kept twice: by what is in it, and for
        // files kept before fingerprints existed, by name and size.
        const fp = await fingerprint(file)
        const inBank = listOf(bankRef.current)
        const same = (f: BankFile) => (f.fp ? f.fp === fp : f.name === file.name && f.size === file.size)
        const there = inBank.filter(same)
        // In the bank, but not in this format: this format gets it too - the
        // same clip as the same kind of clip, or a new one for a new part.
        const rule = format && !stepId ? addToFormat(there, format, role) : null
        if (rule && rule !== 'skip') {
          if (rule !== 'new') {
            joined.push(rule.join)
            continue
          }
        } else {
          const alreadyKept = adding.current.has(fp) || there.length > 0 || added.some((f) => f.fp === fp)
          if (alreadyKept) {
            skipped.push(file.name)
            continue
          }
        }
        if (adding.current.has(fp) || added.some((f) => f.fp === fp)) {
          skipped.push(file.name)
          continue
        }
        const used = new Set(bankRef.current?.usedClips ?? [])
        if (kind !== 'music' && !again && (used.has(fp) || used.has(`${file.name}|${file.size}`))) {
          usedBefore.push(file)
          continue
        }
        adding.current.add(fp)
        mine.add(fp)
        setSaving(`Keeping ${files.length > 1 ? `${i + 1} of ${files.length}` : file.name} on this phone…`)
        const id = crypto.randomUUID()
        await saveBankFile(id, file)
        const seconds = kind === 'music' ? undefined : (await filmingOf(file)).seconds
        added.push({
          id,
          name: file.name,
          type: file.type || (kind === 'music' ? 'audio/mpeg' : 'video/mp4'),
          size: file.size,
          fp,
          ...(seconds ? { seconds } : {}),
          ...(again ? { again: Date.now() + i } : {}),
          ...(format ? { formats: [format] } : {}),
          ...(role ? { role } : {}),
        })
      }
    } catch (error) {
      setProblem(`Not all of them could be kept: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(null)
      const reused =
        usedBefore.length === 0
          ? null
          : `${usedBefore.length === 1 ? usedBefore[0].name : `${usedBefore.length} of them`} ${usedBefore.length === 1 ? 'was' : 'were'} already in videos you made, so ${usedBefore.length === 1 ? "it wasn't" : "they weren't"} added again - film new ones, or tap Add anyway to use ${usedBefore.length === 1 ? 'it' : 'them'} again.`
      setNotice([skippedNotice(skipped, stepId ? 'in this step' : `in the ${kind === 'music' ? 'music' : kind} bank`), reused].filter(Boolean).join(' ') || null)
      setReuse(usedBefore.length > 0 ? { target, files: usedBefore } : null)
      if (kind !== 'music') pickSaved()
      const current = bankRef.current
      if (current && (added.length > 0 || joined.length > 0)) {
        if (stepId) keep({ ...current, steps: (current.steps ?? []).map((s) => (s.id === stepId ? { ...s, files: [...s.files, ...added] } : s)) })
        else {
          const list = current[kind].map((f) => (format && joined.includes(f.id) ? { ...f, formats: [...new Set([...(f.formats ?? []), format])] } : f))
          keep({ ...current, [kind]: [...list, ...added] })
        }
      }
      for (const fp of mine) adding.current.delete(fp)
    }
  }

  /** His copies changed; a video taken out goes from the phone once no copy
   *  still to be made needs it (retireBankFiles). */
  const changeCopies = (copies: CopySource[]) => {
    const current = bankRef.current
    if (!current) return
    const gone = (current.copies ?? []).filter((c) => !copies.some((k) => k.id === c.id)).map((c) => c.clip.id)
    keep({ ...current, copies })
    if (gone.length > 0) void retireBankFiles(gone).catch(() => {})
  }

  /** One video, new songs: each video kept like the clips, heard once for
   *  whether he talks in it, then in the batch with `count` copies. */
  const addCopies = async (files: File[], count: number) => {
    setProblem(null)
    const skipped: string[] = []
    try {
      for (const [i, file] of files.entries()) {
        const fp = await fingerprint(file)
        if ((bankRef.current?.copies ?? []).some((c) => c.clip.fp === fp)) {
          skipped.push(file.name)
          continue
        }
        const of = files.length > 1 ? ` (${i + 1} of ${files.length})` : ''
        setSaving(`Keeping ${file.name} on this phone${of}…`)
        const id = crypto.randomUUID()
        await saveBankFile(id, file)
        const seconds = (await filmingOf(file)).seconds
        setSaving(`Listening for your voice in ${file.name}${of}…`)
        const talks = await hearsTalking(file).catch(() => false)
        const clip: BankFile = { id, name: file.name, type: file.type || 'video/mp4', size: file.size, fp, ...(seconds ? { seconds } : {}) }
        const latest = bankRef.current
        if (!latest) break
        keep({ ...latest, copies: [...(latest.copies ?? []), { id: crypto.randomUUID(), clip, count, talks, addedAt: Date.now() + i }] })
      }
    } catch (error) {
      setProblem(`Not all of them could be kept: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(null)
      setNotice(skipped.length > 0 ? `${skipped.join(', ')} ${skipped.length === 1 ? 'is' : 'are'} in already.` : null)
    }
  }

  /** A logo for the formula hook, kept in the bank like the clips. The left
   *  one is remembered for other campaigns' batches too - it is usually
   *  Claude everywhere. */
  const addLogo = async (side: 'left' | 'right', file: File) => {
    const current = bankRef.current
    if (!current) return
    if (!file.type.startsWith('image/')) {
      setProblem(`${file.name} isn't a picture. Pick a PNG or JPG.`)
      return
    }
    setProblem(null)
    setSaving(`Keeping ${file.name} on this phone…`)
    try {
      const id = crypto.randomUUID()
      await saveBankFile(id, file)
      const kept: BankFile = { id, name: file.name, type: file.type, size: file.size }
      const latest = bankRef.current ?? current
      const before = latest.formula ?? DEFAULT_FORMULA
      keep({ ...latest, formula: { ...before, [side]: kept } })
      if (side === 'left') rememberLeft(kept)
    } catch (error) {
      setProblem(`${file.name} couldn't be kept: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(null)
    }
  }

  /** A song from the music bank into this campaign's Batch music - a copy,
   *  so taking it out here leaves the bank's own. */
  const addFromBank = async (song: BankFile) => {
    setProblem(null)
    setSaving(`Adding ${song.name}…`)
    try {
      const copy = await copySong(song)
      const current = bankRef.current
      if (current) keep({ ...current, music: [...current.music, copy] })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(null)
    }
  }

  // A clip taken out after videos were made from it is remembered, so it
  // can't come back in and make the same videos again (rememberUsed).
  const takeOut = (kind: Kind, file: BankFile, formatId?: string) => {
    if (!bank) return
    // Shared with another format: out of this one only, kept for the others.
    if (formatId && kind !== 'music' && (file.formats?.length ?? 0) > 1) {
      keep({ ...bank, [kind]: bank[kind].map((f) => (f.id === file.id ? { ...f, formats: f.formats!.filter((x) => x !== formatId) } : f)) })
      return
    }
    if (!window.confirm(`Take ${file.name} out of the bank?`)) return
    for (const id of filesOfClip(file)) void deleteBankFile(id).catch(() => {})
    const next = { ...bank, [kind]: bank[kind].filter((f) => f.id !== file.id) }
    keep(kind === 'music' ? next : rememberUsed(next, [file]))
  }
  const takeOutOfStep = (stepId: string, file: BankFile) => {
    if (!bank || !window.confirm(`Take ${file.name} out of the bank?`)) return
    for (const id of filesOfClip(file)) void deleteBankFile(id).catch(() => {})
    keep(rememberUsed({ ...bank, steps: (bank.steps ?? []).map((s) => (s.id === stepId ? { ...s, files: s.files.filter((f) => f.id !== file.id) } : s)) }, [file]))
  }
  /** "3 videos, 3 rejected": what the videos made with a clip came to. */
  const madeNote = (file: BankFile, first: boolean) => {
    const { made, rejected } = madeWith(posts, campaign.id, file.name, first)
    return made === 0 ? '' : `${made} video${made === 1 ? '' : 's'}${rejected > 0 ? `, ${rejected} rejected` : ''}`
  }
  /** A format's steps saved, in his order: a step taken out goes with its
   *  clips - or, shared with another format, only out of this one. */
  const saveOrderFor = (formatId: string) => (steps: BatchStep[]) => {
    if (!bank) return
    const all = bank.steps ?? []
    const mine = (st: BatchStep) => Boolean(st.formats?.includes(formatId))
    const kept = new Set(steps.map((st) => st.id))
    const gone = all.filter((st) => mine(st) && !kept.has(st.id))
    const stillShared = gone.filter((st) => (st.formats?.length ?? 0) > 1).map((st) => ({ ...st, formats: st.formats!.filter((x) => x !== formatId) }))
    const goneFiles = gone.filter((st) => (st.formats?.length ?? 0) <= 1).flatMap((st) => st.files)
    for (const id of goneFiles.flatMap(filesOfClip)) void deleteBankFile(id).catch(() => {})
    const next = [...all.filter((st) => !mine(st)), ...stillShared, ...steps.map((st) => (st.formats?.length ? st : { ...st, formats: [formatId] }))]
    keep(rememberUsed({ ...bank, steps: next.length > 0 ? next : undefined }, goneFiles))
  }

  /** A new format of `kind`, open to fill in. */
  const addFormat = (kind: FormatKind) => {
    if (!bank) return
    const label = FORMAT_KINDS.find((k) => k.kind === kind)!.label
    const same = formatsOf(bank).filter((f) => f.kind === kind).length
    const format: BatchFormat = {
      id: `f-${Date.now().toString(36)}`,
      kind,
      name: same > 0 ? `${label} ${same + 1}` : label,
      ...(kind === 'greenscreen' ? { corner: DEFAULT_CORNER } : {}),
      // 3-2-1 starts on his own example (2026-12-13), changed on its card.
      ...(kind === 'countdown' ? { countSteps: EXAMPLE_STEPS, cta: EXAMPLE_CTA } : {}),
      // DM starts on his reel's call to action (2026-12-15), changed on its card.
      ...(kind === 'dm' ? { cta: EXAMPLE_DM_CTA } : {}),
    }
    keep({ ...bank, formats: [...formatsOf(bank), format] })
    setChoosingKind(false)
    setOpenFormat(format.id)
  }
  const changeFormat = (id: string, change: Partial<BatchFormat>) => {
    if (!bank) return
    keep({ ...bank, formats: formatsOf(bank).map((f) => (f.id === id ? { ...f, ...change } : f)) })
  }
  /** How often each format comes up, in percent of the videos - his own
   *  (BatchFormat.percent, always adding up to 100) or by results. */
  const howOften = () => {
    if (!bank) return null
    // Two of you is never part of the run (batchRun.liveFormats): no share.
    const formats = formatsOf(bank).filter((f) => f.kind !== 'twin')
    const live = formats.filter((f) => !f.paused)
    if (live.length < 2) return null
    const set = live.some((f) => f.percent !== undefined)
    const weights = live.map((f) => formatShare({ ...bank, formats: live }, f.id))
    const total = weights.reduce((n, w) => n + w, 0)
    const now = live.map((f, i) => (set ? (f.percent ?? Math.round((weights[i] / total) * 100)) : Math.round((weights[i] / total) * 100)))
    const change = (id: string, percent: number | null) => {
      const shared = withPercent(formats, id, percent)
      keep({ ...bank, formats: formatsOf(bank).map((f) => shared.find((x) => x.id === f.id) ?? f) })
    }
    return (
      <div className="field how-often">
        <span className="label">How often each comes up</span>
        <ul className="each-accounts">
          {live.map((f, i) => (
            <li key={f.id}>
              <span className="each-account-name">{f.name}</span>
              <div className="stepper">
                <button type="button" className="btn small icon-btn" aria-label={`Less often: ${f.name}`} disabled={now[i] <= 0} onClick={() => change(f.id, Math.max(0, now[i] - 5))}>
                  <MinusIcon />
                </button>
                <span className="stepper-value" aria-label={`How often ${f.name} comes up`}>
                  {now[i]}%
                </span>
                <button type="button" className="btn small icon-btn" aria-label={`More often: ${f.name}`} disabled={now[i] >= 100} onClick={() => change(f.id, Math.min(100, now[i] + 5))}>
                  <PlusIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {set ? (
          <>
            <span className="hint">Of every 100 videos, this many of each. The others make up the rest when you change one.</span>
            <button type="button" className="linkbtn" onClick={() => change(live[0].id, null)}>
              Back to automatic (more of the ones that get more views)
            </button>
          </>
        ) : (
          <span className="hint">Automatic: even at first, then more of the ones whose videos get more views. Tap - or + to set your own.</span>
        )}
      </div>
    )
  }
  /** A format taken out: its own clips go (remembered as used), the ones
   *  shared with another format stay there. What was made stays. */
  const removeFormat = (format: BatchFormat) => {
    if (!bank) return
    if (!window.confirm(`Take out "${format.name}"? Its own clips go; its videos already made stay.`)) return
    const mine = (x: { formats?: string[] }) => Boolean(x.formats?.includes(format.id))
    const only = (x: { formats?: string[] }) => mine(x) && (x.formats?.length ?? 0) <= 1
    const drop = <T extends { formats?: string[] }>(list: T[]) => list.filter((x) => !only(x)).map((x) => (mine(x) ? { ...x, formats: x.formats!.filter((id) => id !== format.id) } : x))
    const goneFiles = [...bank.reactions.filter(only), ...bank.products.filter(only), ...(bank.steps ?? []).filter(only).flatMap((st) => st.files)]
    for (const id of goneFiles.flatMap(filesOfClip)) void deleteBankFile(id).catch(() => {})
    const { [format.id]: _done, ...formatDone } = bank.formatDone ?? {}
    const steps = drop(bank.steps ?? [])
    keep(
      rememberUsed(
        {
          ...bank,
          formats: formatsOf(bank).filter((f) => f.id !== format.id),
          reactions: drop(bank.reactions),
          products: drop(bank.products),
          steps: steps.length > 0 ? steps : undefined,
          formatDone,
        },
        goneFiles,
      ),
    )
    setOpenFormat(null)
  }
  /** Steps copied on the phone (formatCopy.ts), then the bank as it is now
   *  with them: a change he made while they were copied is kept. */
  const copying = async (what: string, make: (b: BatchBank) => Promise<BatchBank>) => {
    const start = bankRef.current
    if (!start) return
    setSaving(what)
    try {
      keep(await make(start))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(null)
    }
  }
  /** Another format's product steps as this format's own - the steps only,
   *  no videos: his own go in them, and a clip deleted here never leaves
   *  the other format (his ask, 2026-12-02). */
  const shareProduct = (formatId: string, fromId: string) => void copying('Copying the product steps…', (b) => copySteps(b, fromId, formatId))
  /** A format still on another's steps (from before): its own steps now. */
  const separateFormat = (formatId: string) => void copying('Giving it its own steps…', (b) => separate(b, formatId))
  /** "Shares its steps with X": the button that gives it its own. */
  const sharedRow = (f: BatchFormat) => {
    if (!bank) return null
    const shared = sharedWith(bank, f.id)
    if (shared.steps + shared.products === 0) return null
    const names = shared.others.map((id) => formatsOf(bank).find((x) => x.id === id)?.name ?? 'another format').join(', ')
    return (
      <div className="format-shared">
        <span className="hint warn-text">
          Its product {shared.steps > 0 ? 'steps and videos are' : 'videos are'} the same ones as {names}'s: a video deleted here is gone from {names} too.
        </span>
        <button type="button" className="btn small" disabled={saving !== null} onClick={() => separateFormat(f.id)}>
          Give it its own steps
        </button>
        <span className="hint">The steps are copied without the videos - {names} keeps them - and you drop in new ones here.</span>
      </div>
    )
  }

  // The days the batch is still missing, up to AHEAD_DAYS ahead.
  const dislikedOn = dislikedBy(posts, campaign.id)
  const due = bank ? runSlots({ bank, place, campaignId: campaign.id, taken: takenOn, disliked: dislikedOn }) : []
  const green = bank?.layout === 'greenscreen'
  const onEngine = bank?.layout === 'engine'
  // The kinds of video this batch makes, each with its own clips.
  const formatList = bank && !onEngine ? formatsOf(bank) : []
  const anyTalking = formatList.some((f) => !f.paused && (f.kind === 'talking' || (f.kind === 'greenscreen' && f.voice)))
  // Made on the Cutter server (serverLink.ts), or about to be: nothing is made here.
  const onServer = !onEngine && (bank?.where === 'server' || serverConnected())
  const sending = sendingLine(campaign.id)
  const linkTrouble = onServer ? linkProblem(campaign.id) : null
  const serverNow = onServer ? serverMaking(campaign.id) : null
  const serverSeen = onServer ? lastServerStatus()?.page?.at : undefined
  // Out of disk or memory, the server makes nothing: said here, where he looks.
  const serverRoom = onServer ? roomProblem(lastServerStatus()) : null
  // The hooks picked, with their shares - none picked: headlines in the
  // angle's look.
  const shownLooks: LookShare[] = !bank ? [] : looksOf(bank).length > 0 ? looksOf(bank) : [{ look: angle.headline.style, parts: 1 }]
  const formulaOn = !green && !onEngine && shownLooks.some((l) => l.look === 'formula')
  const headlinesOn =
    green || onEngine || shownLooks.some((l) => l.look !== 'formula') || (shownLooks.some((l) => l.look === 'formula') && bank?.formula?.says === 'headlines')
  const saveLooks = (looks: LookShare[]) => {
    if (!bank) return
    const formulaNow = looks.some((l) => l.look === 'formula')
    keep({
      ...bank,
      looks,
      hook: undefined,
      headlineStyles: undefined,
      headlineStyle: undefined,
      ...(formulaNow && !bank.formula ? { formula: { ...DEFAULT_FORMULA, left: rememberedLeft() } } : {}),
    })
  }
  const formula: BatchFormula = bank?.formula ?? DEFAULT_FORMULA
  // The engine makes many videos from each take, so it never runs out.
  const { total: different, left } = bank && !onEngine ? leftToMake(bank) : { total: Infinity, left: Infinity }
  const stepped = bank ? usesSteps(bank) : false
  const productCount = !bank ? 0 : stepped ? Math.min(...bank.steps!.map((s) => s.files.length)) : bank.products.length
  const spentShown = Boolean(bank?.spent) && (bank!.reactions.length === 0 || productCount === 0)
  const missing = bank ? missingFor(bank) : []
  const inProgress = jobs.filter((j) => j.status !== 'failed' && j.status !== 'held')
  const makingHere = inProgress.filter((j) => j.campaignId === campaign.id)
  // Batch videos queued here and not started: Stop takes them out, even
  // with the batch stopped already (on a version whose Stop left them).
  const waitingHere = makingHere.filter((j) => j.batch && j.status === 'queued').length
  const stoppable = waitingHere > 0 && !onServer && !onEngine
  // The batch's posts not out yet - what "Stop and take out" takes out.
  const scheduledHere = notOutYet(posts).filter((p) => p.campaignId === campaign.id && p.batch).length
  const engineBusy = onEngine && (engineState?.status === 'waiting' || engineState?.status === 'making')
  const busyMaking = topping || makingHere.length > 0 || engineBusy
  const madeHereTotal = [...new Map(jobs.filter((j) => j.campaignId === campaign.id).map((j) => [j.batch!.id, j.batch!.size])).values()].reduce(
    (a, b) => a + b,
    0,
  )
  const failed = jobs.filter((j) => j.status === 'failed' || j.status === 'held')
  const canStart = Boolean(bank) && !running && perDay > 0 && missing.length === 0 && saving === null && !topping

  /** Makes the days the batch is missing (batchRun.topUp) - on this phone or
   *  on the engine - unless a top-up of it is already going. `tell`: he
   *  tapped for it, so what came of it is said, even nothing - Start used
   *  to do nothing at all, in silence (his report, 2026-11-15). */
  const runTopUp = (from: BatchBank, tell = false) => {
    if (!profile) return
    if (tell && isToppingUp(campaign.id)) {
      setNotice('Already working out the next days - a moment. If nothing comes, tap Make now.')
      return
    }
    setTopping(true)
    let nothing: NothingToMake | null = null
    // What it is asked for, as of now: a change while it waits its turn is new.
    const askedFor = { bank: from, signal: dueSignal.current }
    void oneAtATime(campaign.id, () =>
      topUp({
        bank: from,
        campaign,
        place,
        profileId: profile.id,
        taken: takenOn,
        disliked: dislikedOn,
        save: async (next) => {
          setBank(next)
          bankRef.current = next
          await saveBatchBank(next)
        },
        make: (videos, retire) => {
          onMake(campaign, angle, videos, retire)
          if (tell && !onEngine) setNotice(madeWords(videos.length))
        },
        say: setSaving,
        latest: () => bankRef.current ?? from,
        onNothing: (why) => {
          nothing = why
        },
      }),
    )
      .then(() => {
        if (tell && nothing) setNotice(nothingWords(nothing))
        // Nothing came of it: not asked again by itself until something
        // changes (the bank, the number, a new day) - it was asked again
        // every second, for nothing, the whole tab drawn again each time.
        setIdle(nothing ? askedFor : null)
      })
      .catch(() => setProblem("The bank couldn't be saved on this phone. Free some space and try again."))
      .finally(() => setTopping(false))
  }

  /** What a tap made: the videos on their way, and what is ahead of them. */
  const madeWords = (n: number) =>
    `${n} video${n === 1 ? '' : 's'} added to make now${busyWith ? `, after the phone finishes ${busyWith.name}` : ''} - one at a time, with the app open.`

  /** Why a tap made nothing, in his words. */
  const nothingWords = (why: NothingToMake) =>
    why === 'server'
      ? 'Your Cutter server makes this batch - it starts there by itself, day and night.'
      : why === 'stopped'
        ? 'The batch is stopped. Tap Start to make videos.'
        : why === 'missing'
          ? `Nothing can be made yet: it needs ${missing.join(', ')}.`
          : why === 'used'
            ? 'Every mix of these clips was made before. Add clips, or tap Start anyway to make them again.'
            : `Nothing to make: the next ${AHEAD_DAYS} days already have all their videos. Each new day is made by itself.`

  /** Make now (his ask, 2026-11-15: "Can we make it so that we can
   *  force-start the generation?"): a top-up stuck on a request that never
   *  came back is let go, the batch's videos go first in the phone's line,
   *  and the days missing are made at once - with what came of it said. */
  const makeNow = () => {
    const current = bankRef.current
    if (!current) return
    remember(campaign.id)
    setProblem(null)
    letGo(campaign.id)
    if (!isToppingUp(campaign.id)) setTopping(false)
    onRush(campaign.id)
    const next = current.running
      ? { ...current, runProblem: undefined }
      : { ...current, running: true, runProblem: undefined, spent: undefined, startedAt: new Date().toISOString(), ...(current.copies ? { copies: goCopies(current.copies) } : {}) }
    keep(next)
    if (waitingHere > 0) setNotice(`${waitingHere} video${waitingHere === 1 ? '' : 's'} of this batch go${waitingHere === 1 ? 'es' : ''} first now${busyWith ? `, right after ${busyWith.name}` : ''}.`)
    runTopUp(next, waitingHere === 0)
  }

  /** One tap: the batch starts and keeps going. */
  const start = () => {
    const current = bankRef.current
    if (!current || current.running || !canStart) return
    remember(campaign.id)
    setProblem(null)
    const next = { ...current, running: true, runProblem: undefined, spent: undefined, startedAt: new Date().toISOString(), ...(current.copies ? { copies: goCopies(current.copies) } : {}) }
    keep(next)
    runTopUp(next, true)
  }

  /** Start anyway: the same, but the mixes already made are forgotten for
   *  this batch - the same clips make the same videos again. Start on its
   *  own still never repeats one. */
  const startAnyway = () => {
    const current = bankRef.current
    if (!current || current.running || !canStart) return
    remember(campaign.id)
    setProblem(null)
    const at = new Date().toISOString()
    const next = { ...current, running: true, runProblem: undefined, spent: undefined, made: [], startedAt: at, anyway: at, ...(current.copies ? { copies: goCopies(current.copies) } : {}) }
    keep(next)
    runTopUp(next, true)
  }

  /** Stop: at once, nothing more is made - the next days aren't planned, and
   *  the videos queued for the days already planned come out (stopBatch).
   *  What is in Posts stays scheduled; the video being made now is finished. */
  const stop = () => {
    const current = bankRef.current
    if (!current) return
    setProblem(null)
    keep({ ...current, running: false, ...(current.copies ? { copies: stopCopies(current.copies) } : {}) })
    // On the server or the engine, the bank going there says it.
    if (onServer || onEngine) return
    const before = jobsRef.current
    const waiting = before.filter((j) => j.campaignId === campaign.id && j.batch && j.status === 'queued')
    // Out of the queue now, so the phone starts none of them.
    for (const j of waiting) onRemove(j.id)
    setSaving('Stopping…')
    void nextInLine(campaign.id, async () => {
      await nextDraw()
      const latest = bankRef.current ?? current
      // Start tapped again since: that wins.
      if (latest.running && latest.startedAt !== current.startedAt) return null
      const fresh = await listPosts(true).catch(() => posts)
      // Any queued by a top-up that was running at the tap come out too.
      const all = [...new Map([...before, ...jobsRef.current].map((j) => [j.id, j])).values()]
      const late = jobsRef.current.filter((j) => j.campaignId === campaign.id && j.batch && j.status === 'queued' && !waiting.some((w) => w.id === j.id))
      const next = stopBatch({ bank: { ...latest, ...(latest.copies ? { copies: stopCopies(latest.copies) } : {}) }, campaignId: campaign.id, jobs: all, posts: fresh, removeJob: onRemove })
      setBank(next)
      bankRef.current = next
      await saveBatchBank(next)
      setPosts(fresh)
      return waiting.length + late.length
    })
      .then((n) => {
        if (n === null) return
        setNotice(
          `Stopped.${n > 0 ? ` ${n} video${n === 1 ? '' : 's'} waiting to be made ${n === 1 ? 'was' : 'were'} taken out.` : ''} The ones in Posts keep their times${makingHere.some((j) => j.status === 'working') ? '; the one being made now is finished first' : ''}. Tap Start to go on.`,
        )
      })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(null))
  }

  /** Stop, and every one of the batch's posts not out yet taken out too -
   *  of the Cutter and of Postiz, the way Posts' Select then Stop does. Stop
   *  alone leaves them posting (his ask, 2026-11-01: his friend's Playad
   *  "kept posting even when he stopped it"). */
  const stopEverything = async () => {
    const fresh = await listPosts(true).catch(() => posts)
    const going = notOutYet(fresh).filter((p) => p.campaignId === campaign.id && p.batch)
    const ask = `Stop ${campaign.name}'s batch and take out its ${going.length} video${going.length === 1 ? '' : 's'} not out yet? They won't post, here or in Postiz. Nothing already out is touched.`
    if (!window.confirm(ask)) return
    if (running || stoppable) stop()
    setProblem(null)
    setSaving('Stopping…')
    try {
      const out = await stopPostsNow(going)
      setNotice(
        `Stopped, and ${out.stopped} scheduled video${out.stopped === 1 ? '' : 's'} taken out${out.unposting > 0 ? ` (${out.unposting} coming out of Postiz now)` : ''}.${out.failed.length > 0 ? ` ${out.failed.length} couldn't be: ${out.failed[0].reason}` : ''}`,
      )
      setPosts(await listPosts(true).catch(() => fresh))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(null)
    }
  }

  /** He lowered the number: the extra videos come back out of the days
   *  ahead (batchRun.trimPlan) - jobs not started yet are dropped, posts not
   *  out yet are stopped, the same way Posts stops them. */
  const runTrim = (from: BatchBank) => {
    setTopping(true)
    setSaving('Taking the extra videos out of the days ahead…')
    void oneAtATime(campaign.id, async () => {
      const done = await trimDown({
        bank: from,
        campaignId: campaign.id,
        jobs,
        removeJob: onRemove,
        save: async (next) => {
          setBank(next)
          bankRef.current = next
          await saveBatchBank(next)
        },
        latest: () => bankRef.current ?? from,
      })
      setPosts(done.posts)
      if (done.failed > 0) setProblem(`${done.failed} couldn't be taken out: ${done.reason}`)
      void listPosts(true).then(setPosts).catch(() => {})
    })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => {
        setSaving(null)
        setTopping(false)
      })
  }

  // The batch's videos not out yet, that Start over would take out.
  const outAhead = bank ? dayVideos(posts, jobs, campaign.id).filter((v) => v.removable).length : 0
  /** Start over: every video of the batch not out yet comes out and can be
   *  made again with what he has set now (batchRun.startOver); then Start. */
  /** How each hook is doing, from the campaign's posts and the videos still
   *  to be made here (batchHooks.ts). */
  const mixedLooks = bank ? looksToMix(bank) : []
  // Still in the mix: any look he has picked, even the one look of a batch that doesn't take turns.
  // Worked out on every draw, not kept with useMemo: this is below the tab's
  // early returns, where a hook would change their number and crash the tab.
  const hookStats_ = bank ? hookStats(posts, jobs, bank, looksOf(bank), angle.headline.style) : []
  const hookRows = groupHooks(hookStats_, 'words')

  /** Takes one hook's videos not out yet out of the batch and changes the
   *  bank (the hook dropped, or its words changed); a running batch then
   *  tops the days up with the other hooks. */
  const runTakeOut = (hook: HookKey, change: (b: BatchBank) => BatchBank, said: string, look?: BatchLook) => {
    const current = bankRef.current
    if (!current || onServer) return
    setTopping(true)
    setProblem(null)
    setSaving('Taking its videos out…')
    // After a top-up that is running, while the batch goes on making.
    void nextInLine(campaign.id, async () => {
      await nextDraw()
      const now = bankRef.current ?? current
      return takeOutHook({
        bank: now,
        campaignId: campaign.id,
        jobs: jobsRef.current,
        matches: ({ post, job }) => {
          const assumed = assumedLook(now, angle.headline.style)
          const of = post ? hookOfPost(post, assumed) : job ? hookOfJob(job, assumed) : null
          return look ? sameLook(of, look) : sameHook(of, hook)
        },
        change,
        removeJob: onRemove,
        save: async (next) => {
          setBank(next)
          bankRef.current = next
          await saveBatchBank(next)
        },
        latest: () => bankRef.current ?? now,
      })
    })
      .then((done) => {
        setPosts(done.posts)
        const n = done.taken
        setNotice(
          `${said} Took out ${n} video${n === 1 ? '' : 's'} not out yet${done.bank.running ? ' - the batch makes others in their place' : ''}.` +
            makingNote(done.making),
        )
        if (done.failed > 0) setProblem(`${done.failed} couldn't be taken out: ${done.reason}`)
        void listPosts(true).then(setPosts).catch(() => {})
        if (done.bank.running) runTopUp(done.bank)
      })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => {
        setSaving(null)
        setTopping(false)
      })
  }

  // Dropping a weak hook by itself, when he asked for that: one at a time,
  // once its videos' views say so (batchHooks.weakHooks), and said here.
  const weak = bank?.dropWeakHooks && !onServer ? weakHooks(hookRows)[0] : undefined
  const weakKey = weak ? `${weak.look ?? ''}|${weak.words}` : ''
  // Run by WhenChanged in the page, not a hook here, below the early returns.
  const dropWeak = () => {
    const current = bankRef.current
    if (!weak || !current) return
    const others = groupHooks(
      hookStats_.filter((s) => !sameHook(s, weak)),
      'words',
    )
    const theirRead = others.reduce((n, o) => n + o.read, 0)
    const theirViews = theirRead > 0 ? Math.round(others.reduce((n, o) => n + (o.views ?? 0) * o.read, 0) / theirRead) : 0
    const label = hookLabel(weak, current)
    runTakeOut(
      weak,
      (b) => ({
        ...dropHook(b, weak, mixedLooks),
        droppedHooks: [{ label, views: weak.views ?? 0, others: theirViews, at: new Date().toISOString() }, ...(b.droppedHooks ?? [])].slice(0, 10),
      }),
      `Dropped ${label} by itself: ${shortNumber(weak.views)} views a video against ${shortNumber(theirViews)} for the others.`,
    )
  }

  const runStartOver = () => {
    if (!bank) return
    const one = outAhead === 1
    const confirmText = `Take out the ${outAhead} video${one ? '' : 's'} of this batch that ${one ? "hasn't" : "haven't"} gone out yet, to make ${one ? 'it' : 'them'} again with your latest settings? Your clips, headlines and songs stay - tap Start after to make ${one ? 'it' : 'them'}.`
    if (!window.confirm(confirmText)) return
    if (onServer) {
      // The server has the batch's videos still to be made: it takes them out.
      keep({ ...bank, running: false })
      setProblem(null)
      void serverCommand(campaign.id, 'start-over')
        .then(() => setNotice('The server is taking them out. Tap Start to make them again.'))
        .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      return
    }
    setTopping(true)
    setProblem(null)
    setSaving('Taking the batch\'s videos out…')
    void nextInLine(campaign.id, async () => {
      await nextDraw()
      const now = bankRef.current ?? bank
      const done = await startOver({
        bank: now,
        campaignId: campaign.id,
        jobs: jobsRef.current,
        removeJob: onRemove,
        save: async (next) => {
          setBank(next)
          bankRef.current = next
          await saveBatchBank(next)
        },
        latest: () => bankRef.current ?? now,
      })
      setPosts(done.posts)
      setNotice(`Took out ${done.taken} video${done.taken === 1 ? '' : 's'}. Tap Start to make ${done.taken === 1 ? 'it' : 'them'} again.`)
      if (done.failed > 0) setProblem(`${done.failed} couldn't be taken out: ${done.reason}`)
      void listPosts(true).then(setPosts).catch(() => {})
    })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => {
        setSaving(null)
        setTopping(false)
      })
  }

  // While the tab is open, a running batch keeps up with the number on its
  // own (WhenDue): days over it lose the extra first, then a day gone by or
  // a higher number is made.
  // On the server, the server does both.
  const over = running && bank && !onServer ? overfull(bank, new Date(), dislikedOn) : []
  const trimNow = over.length > 0 && saving === null && !topping
  // Copies of a video are made with the batch stopped too (Stop stops them).
  const copiesDue = bank ? copiesToMake(bank) : 0
  const signal = `${perDay}|${due.length}|${copiesDue}`
  dueSignal.current = signal
  const asked = idle !== null && idle.bank === bank && idle.signal === signal
  const dueNow = ((running && missing.length === 0) || copiesDue > 0) && !onServer && over.length === 0 && due.length > 0 && saving === null && !topping && !asked
  /** Some days of the week, or back to every day - the days kept for when he
   *  comes back to them. */
  const setWeekly = (on: boolean) => {
    if (!bank) return
    const now = bank.week ? weekPlan(bank.week) : FIRST_WEEK
    // A week with no day or none on them starts as the first one again.
    const start = now.days.length > 0 && now.each > 0 ? now : FIRST_WEEK
    keep({ ...bank, week: on ? { days: start.days, each: start.each } : { days: now.days, each: now.each, off: true } })
  }
  const setWeek = (patch: { days?: number[]; each?: number }) => {
    if (!bank?.week) return
    const now = weekPlan(bank.week)
    keep({ ...bank, week: { days: patch.days ?? now.days, each: Math.max(0, Math.min(MOST_A_DAY, Math.round(patch.each ?? now.each))) } })
  }
  /** A day on or off: the days lit are exactly the days it posts on. */
  const toggleDay = (d: number) => {
    if (!bank?.week) return
    const days = weekPlan(bank.week).days
    setWeek({ days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] })
  }

  const setPerDay = (n: number) => {
    if (bank && Number.isFinite(n)) keep(withPerDay(bank, Math.min(MOST_A_DAY, Math.max(0, Math.round(n))), today))
  }
  /** Each account its own number a day (BatchBank.accountsPerDay); null:
   *  the same for every account again. */
  const setEach = (each: Record<string, number> | null) => {
    if (bank) keep(withAccountsPerDay(bank, each, today))
  }
  /** Videos a day, one number per account: the batch makes the most of them,
   *  and an account with fewer gets its share, spread over the day. */
  const accountsPerDayField = () => {
    const each = bank?.accountsPerDay ?? {}
    const most = Math.max(0, ...accounts.map((acc) => each[acc.id] ?? 0))
    const set = (id: string, n: number) => setEach({ ...Object.fromEntries(accounts.map((acc) => [acc.id, each[acc.id] ?? most])), [id]: Math.min(MOST_A_DAY, Math.max(0, Math.round(n))) })
    return (
      <div className="field">
        <span className="label">Videos a day, per account</span>
        <ul className="each-accounts">
          {accounts.map((acc) => {
            const n = each[acc.id] ?? most
            return (
              <li key={acc.id}>
                <span className="each-account-name">{accountLabel(acc)}</span>
                <div className="stepper">
                  <button type="button" className="btn small icon-btn" aria-label={`Fewer a day on ${accountLabel(acc)}`} disabled={n <= 0} onClick={() => set(acc.id, n - 1)}>
                    <MinusIcon />
                  </button>
                  <span className="stepper-value" aria-label={`Videos a day on ${accountLabel(acc)}`}>
                    {n}
                  </span>
                  <button type="button" className="btn small icon-btn" aria-label={`More a day on ${accountLabel(acc)}`} disabled={n >= MOST_A_DAY} onClick={() => set(acc.id, n + 1)}>
                    <PlusIcon />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        <span className="hint">
          {most === 0
            ? 'Paused: nothing more goes out until you raise one.'
            : `It makes ${most} a day; an account with fewer gets its share of them, spread over the day${times.length > 0 ? ` - today ${times.map(timeLabel).join(', ')}` : ''}.`}
        </span>
        <button type="button" className="linkbtn" onClick={() => setEach(null)}>
          The same number for every account
        </button>
      </div>
    )
  }
  const setGrowth = (n: number) => {
    if (bank && Number.isFinite(n)) keep(withGrowth(bank, Math.min(MAX_GROWTH, Math.max(0, Math.round(n))), today))
  }

  const bankSize = bank
    ? [...bank.reactions, ...bank.products, ...bank.music, ...(bank.steps ?? []).flatMap((s) => s.files)].reduce((n, f) => n + f.size, 0)
    : 0

  /** How many clips and how long they last in all, for a closed list. */
  const clipsLine = (files: BankFile[]) => {
    const seconds = files.reduce((n, f) => n + (f.seconds ?? 0), 0)
    return `${files.length} clip${files.length === 1 ? '' : 's'}${seconds > 0 ? ` · ${formatTime(seconds)} in all` : ''}`
  }

  /** A list's clips behind one row, shown when he taps it. */
  const clipsToggle = (key: string, files: BankFile[]) =>
    files.length > 0 ? (
      <button type="button" className="clips-toggle" aria-expanded={shownClips.has(key)} onClick={() => toggleClips(key)}>
        <span>{clipsLine(files)}</span>
        <span className="clips-toggle-act">
          {shownClips.has(key) ? 'Hide' : 'Show'}
          <ChevronDown />
        </span>
      </button>
    ) : null

  /** One step of the product showcase: its clips, one of which - the moment
   *  something happens in it - goes in each video. Its name on a line of its
   *  own, what is on it under, its buttons under that, its clips closed. */
  const stepList = (step: BatchStep, index: number, talking = false, formatId?: string) => {
    const own = step.texts ? (talking ? withoutName(step, step.texts) : step.texts) : null
    const words = own && own.length > 0 ? own.map((t) => `"${t.text}"`).join(', ') : null
    const overlays = step.overlays?.length ?? 0
    const onIt = [
      words,
      overlays > 0 ? `${overlays} picture${overlays === 1 ? '' : 's'} or video${overlays === 1 ? '' : 's'}` : null,
      !talking && !step.texts && stepTitle(step.name) ? 'its name over it' : null,
    ].filter(Boolean)
    return (
      <div className="step-card" key={step.id}>
        <div className="step-card-head">
          <span className="step-num">{index + 1}</span>
          <span className="step-name">{step.name}</span>
        </div>
        {step.files.length === 0 ? <span className="hint step-meta warn-text">No clips yet</span> : clipsToggle(`step:${step.id}`, step.files)}
        {onIt.length > 0 ? <span className="hint step-meta">On it: {onIt.join(', ')}</span> : null}
        {/* Each of this step's clips in one video only (his ask, 2026-11-14). */}
        <label className="toggle once-check">
          <input
            type="checkbox"
            checked={Boolean(step.once)}
            aria-label={`Use each clip of ${step.name} once`}
            onChange={(e) => {
              const latest = bankRef.current ?? bank
              if (!latest) return
              keep({ ...latest, steps: (latest.steps ?? []).map((st) => (st.id === step.id ? { ...st, once: e.target.checked || undefined } : st)) })
            }}
          />
          <span>
            <span className="label">Use each clip once</span>
            {step.once ? (
              <span className="hint">
                {step.files.length} clip{step.files.length === 1 ? '' : 's'}: {step.files.length} different video{step.files.length === 1 ? '' : 's'} at most.
              </span>
            ) : null}
          </span>
        </label>
        <div className="step-actions">
          <button type="button" className="btn small" aria-expanded={wordsFor === step.id} onClick={() => setWordsFor(wordsFor === step.id ? null : step.id)}>
            Words & overlays
          </button>
          {/* A talking head's clip added by hand is edited and checked like a
              drop-in (his report, 2026-11-13: "it should get edited too"). */}
          <VideoPicker
            className="btn small"
            label={`Add clips for ${step.name}`}
            onFiles={(files) => (talking && formatId && dropInto(formatId, files, step.id) ? undefined : void add({ step: step.id }, files))}
          >
            + Add
          </VideoPicker>
        </div>
        {wordsFor === step.id ? (
          <StepTexts
            step={step}
            look={angle.headline}
            talking={talking}
            onSave={({ texts, overlays, overlayTurns, overlayStill }) => {
              const latest = bankRef.current ?? bank
              if (!latest) return
              keep({
                ...latest,
                steps: (latest.steps ?? []).map((st) => {
                  if (st.id !== step.id) return st
                  const { texts: _old, overlays: _was, overlayTurns: _turns, overlayStill: _still, ...rest } = st
                  return { ...rest, ...(texts ? { texts } : {}), ...(overlays.length > 0 ? { overlays } : {}), ...(overlayTurns ? { overlayTurns } : {}), ...(overlayStill ? { overlayStill } : {}) }
                }),
              })
            }}
            onClose={() => setWordsFor(null)}
          />
        ) : null}
        {step.files.length > 0 && shownClips.has(`step:${step.id}`) ? (
          <ul className="bank-list">
            {step.files.map((file) => (
              <li key={file.id} className="bank-item">
                <button type="button" className="bank-name watch" onClick={() => setWatching({ file, note: madeNote(file, false), out: () => takeOutOfStep(step.id, file) })}>
                  {file.name}
                </button>
                <span className="hint">{[file.seconds ? formatTime(file.seconds) : '', mb(file.size)].filter(Boolean).join(' · ')}</span>
                <button type="button" className="btn small icon-btn" aria-label={`Take out ${file.name}`} onClick={() => takeOutOfStep(step.id, file)}>
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    )
  }

  /** A talking head format, open (his ask, 2026-11-15: "rework the whole UI
   *  for the talking head batch ... it's very, very hard to understand"):
   *  drop clips in, the speed, every clip in the order it plays (a tap opens
   *  it), and the rest folded away - how its videos look, and the steps. */
  const talkBody = (f: BatchFormat, sub: ReturnType<typeof formatBank>, steps: BatchStep[], others: BatchFormat[]) => {
    if (!bank) return null
    const hooks = sub.reactions
    const clips = [...(f.rawHooks ? [] : hooks), ...steps.flatMap((st) => st.files)]
    const captionLook = batchCaptionLook(f, null, { style: defaultCaptionStyle(), size: defaultCaptionSize() }).style
    const open = (id: string) => {
      setViewFirst(id)
      setViewing(f.id)
    }
    const switchRow = (name: string, line: string, on: boolean, change: (on: boolean) => void) => (
      <div className="setting">
        <div className="setting-text">
          <span className="row-name">{name}</span>
          <span className="row-line">{line}</span>
        </div>
        <input type="checkbox" className="switch" checked={on} aria-label={name} onChange={(e) => change(e.target.checked)} />
      </div>
    )
    return (
      <div className="format-body talk-body">
        <div className="format-box drop-box">
          <DropIn
            formatId={f.id}
            steps={steps}
            hookFiles={hooks}
            hooks={Boolean(f.dropHooks)}
            rawHooks={Boolean(f.rawHooks)}
            names={campaign.brandWords ?? []}
            effects={angle.effects ? effectsFor(angle.effects, defaultEffects()) : defaultEffects()}
            brandWords={campaign.brandWords ?? []}
            getBank={() => bankRef.current}
            onCheck={() => setChecking(f.id)}
            onScriptCheck={() => setScriptChecking(f.id)}
            choices={choicesOf(f)}
            onChoices={(picked) => changeFormat(f.id, withChoices(picked))}
          />
        </div>

        <div className="format-box">
          <SpeedRow format={f} onSpeed={(speed) => changeFormat(f.id, { speed })} />
          <SpeedRunner format={f} clips={clips} steps={steps} names={campaign.brandWords ?? []} getBank={() => bankRef.current} keep={keep} paused={viewing !== null || checking !== null} />
        </div>

        <div className="format-section">
          <div className="format-section-title">Your clips - tap one to change it</div>
          <TalkClips
            hooks={hooks}
            steps={steps}
            rawHooks={Boolean(f.rawHooks)}
            onOpen={open}
            onAddHooks={(files) => void (!f.rawHooks && dropInto(f.id, files, HOOK) ? undefined : add({ format: f.id, as: 'reactions' }, files))}
            onAddToStep={(stepId, files) => void (dropInto(f.id, files, stepId) ? undefined : add({ step: stepId }, files))}
            onStepScript={(stepId, script) => {
              const latest = bankRef.current ?? bank
              keep({ ...latest, steps: (latest.steps ?? []).map((x) => (x.id === stepId ? { ...x, script: script || undefined } : x)) })
            }}
            onStepClips={(stepId, value) => {
              const latest = bankRef.current ?? bank
              keep({ ...latest, steps: (latest.steps ?? []).map((x) => (x.id === stepId ? { ...x, clips: value } : x)) })
            }}
          />
          {steps.length === 0 ? (
            <div className="format-actions">
              <button type="button" className="btn small primary" aria-expanded={ordering === f.id} onClick={() => setOrdering(ordering === f.id ? null : f.id)}>
                Add product steps
              </button>
            </div>
          ) : null}
          {steps.length === 0 && others.some((o) => (bank?.steps ?? []).some((st) => st.formats?.includes(o.id))) ? (
            <select className="format-share" value="" aria-label="Copy the product steps of another format" onChange={(e) => e.target.value && shareProduct(f.id, e.target.value)}>
              <option value="">Copy the steps of…</option>
              {others.filter((o) => (bank?.steps ?? []).some((st) => st.formats?.includes(o.id))).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : null}
          {ordering === f.id && steps.length === 0 ? (
            <StepOrder campaignName={campaign.name} steps={[]} talking onSave={saveOrderFor(f.id)} onClose={() => setOrdering(null)} />
          ) : null}
        </div>

        <details className="talk-fold">
          <summary>
            <span className="row-name">How the videos look</span>
            <span className="hint">
              {[f.noHeadline ? 'no headline' : 'headline', f.noMusic ? 'no music' : 'music', `${CAPTION_STYLES.find((st) => st.id === captionLook)?.label ?? ''} captions`, f.rawHooks ? 'hook as filmed' : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </summary>
          <div className="format-box">
            {switchRow('Headline on top', f.noHeadline ? 'Off: no words over the hook.' : f.rawHooks ? 'Over your first product step.' : 'Over your hook.', !f.noHeadline, (on) =>
              changeFormat(f.id, { noHeadline: on ? undefined : true }),
            )}
            {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank?.headlines.length ?? 0} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
            {hookPlaceRow(f)}
            {bank && !f.noMusic ? (
              <SyncDropRow format={f} marked={songsOf(bank.music, f.id).filter((m) => bank.beatDrops?.[m.id]).length} songs={songsOf(bank.music, f.id).length} onChange={(on) => changeFormat(f.id, { syncDrop: on || undefined })} />
            ) : null}
            {switchRow('Music', f.noMusic ? 'Off: your voice only.' : 'A song from the music bank under your voice.', !f.noMusic, (on) => changeFormat(f.id, { noMusic: on ? undefined : true }))}
            <div className="format-corner">
              <span className="row-name">Captions</span>
              <div className="seg full" role="radiogroup" aria-label="Captions look">
                {CAPTION_STYLES.map((st) => (
                  <button key={st.id} type="button" role="radio" aria-checked={captionLook === st.id} className={captionLook === st.id ? 'active' : ''} onClick={() => changeFormat(f.id, { captionStyle: st.id })}>
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
            <CaptionHeight value={f.captionY} onChange={(y) => changeFormat(f.id, { captionY: y })} />
            {switchRow('Edit my hooks', f.rawHooks ? 'Off: your hook plays exactly as filmed - nothing over it.' : 'On: cut, zoomed and captioned like your talking videos.', !f.rawHooks, (on) =>
              changeFormat(f.id, { rawHooks: on ? undefined : true }),
            )}
            {steps.length > 0
              ? switchRow('Dropped clips can be hooks', f.dropHooks ? "A clip that names no step becomes a hook." : 'Every dropped clip goes to a product step.', Boolean(f.dropHooks), (on) =>
                  changeFormat(f.id, { dropHooks: on || undefined }),
                )
              : null}
          </div>
        </details>

        <details className="talk-fold" open={ordering === f.id || wordsFor !== null ? true : undefined}>
          <summary>
            <span className="row-name">Steps and rules</span>
            <span className="hint">
              {steps.length} step{steps.length === 1 ? '' : 's'}, names and order, words on screen, use once
            </span>
          </summary>
          <div className="format-box">
            {steps.length > 0 ? (
              <div className="format-actions">
                <button type="button" className="btn small" aria-expanded={ordering === f.id} onClick={() => setOrdering(ordering === f.id ? null : f.id)}>
                  Names and order
                </button>
              </div>
            ) : null}
            {ordering === f.id && steps.length > 0 ? (
              <StepOrder
                campaignName={campaign.name}
                steps={(bank.steps ?? []).filter((st) => st.formats?.includes(f.id))}
                talking
                onSave={saveOrderFor(f.id)}
                onClose={() => setOrdering(null)}
              />
            ) : null}
            {onceBox(f.id, 'reactions')}
            {steps.map((st, i) => (
              <div key={st.id} className="talk-step-rules">
                <div className="talk-group-head">
                  <span className="step-num">{i + 1}</span>
                  <span className="talk-group-title">{st.name}</span>
                  <button type="button" className="btn small" aria-expanded={wordsFor === st.id} onClick={() => setWordsFor(wordsFor === st.id ? null : st.id)}>
                    Words on screen
                  </button>
                </div>
                <label className="toggle once-check">
                  <input
                    type="checkbox"
                    checked={Boolean(st.once)}
                    aria-label={`Use each clip of ${st.name} once`}
                    onChange={(e) => {
                      const latest = bankRef.current ?? bank
                      keep({ ...latest, steps: (latest.steps ?? []).map((x) => (x.id === st.id ? { ...x, once: e.target.checked || undefined } : x)) })
                    }}
                  />
                  <span className="label">Use each clip once</span>
                </label>
                {wordsFor === st.id ? (
                  <StepTexts
                    step={st}
                    look={angle.headline}
                    talking
                    onSave={({ texts, overlays, overlayTurns, overlayStill }) => {
                      const latest = bankRef.current ?? bank
                      keep({
                        ...latest,
                        steps: (latest.steps ?? []).map((x) => {
                          if (x.id !== st.id) return x
                          const { texts: _old, overlays: _was, overlayTurns: _turns, overlayStill: _still, ...rest } = x
                          return { ...rest, ...(texts ? { texts } : {}), ...(overlays.length > 0 ? { overlays } : {}), ...(overlayTurns ? { overlayTurns } : {}), ...(overlayStill ? { overlayStill } : {}) }
                        }),
                      })
                    }}
                    onClose={() => setWordsFor(null)}
                  />
                ) : null}
              </div>
            ))}
            <label className="field">
              <span className="label">Format name</span>
              <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
            </label>
          </div>
        </details>

        {sharedRow(f)}
        {shareRow(f)}
        <div className="format-actions format-foot">
          <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
            {f.paused ? 'Start it again' : 'Pause'}
          </button>
          <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
            Take out this format
          </button>
        </div>
      </div>
    )
  }

  /** Where the headline goes over the hook: the usual spot or his, and the
   *  phone screen to move it (HookPlace.tsx). */
  const hookPlaceRow = (f: BatchFormat) => {
    if (!bank || f.noHeadline) return null
    const sample = f.headlines?.find((h) => h.trim()) ?? bank.headlines.find((h) => h.trim()) ?? ''
    const style = looksOf(bank).find((l) => l.look !== 'formula')?.look
    const look = { ...angle.headline, ...(style && style !== 'formula' ? { style } : {}) }
    const clip = formatBank(bank, f).reactions[0] ?? null
    return (
      <>
        <div className="setting">
          <div className="setting-text">
            <span className="row-name">Where the headline goes</span>
            <span className="row-line">{f.headlinePlace ? 'Where you put it, on every video of this format.' : 'The campaign’s usual spot. Move it anywhere you like.'}</span>
          </div>
          <button type="button" className="btn small" aria-expanded={placing === f.id} onClick={() => setPlacing(placing === f.id ? null : f.id)}>
            Move it
          </button>
        </div>
        {placing === f.id ? (
          <HookPlace
            place={f.headlinePlace}
            look={look}
            text={sample}
            clip={clip}
            loadFile={loadBankFile}
            onSave={(headlinePlace) => changeFormat(f.id, { headlinePlace })}
            onClose={() => setPlacing(null)}
          />
        ) : null}
      </>
    )
  }

  /** A split screen format, open (splitScreen.ts): its four kinds of clip in
   *  the order a video plays them, the title, the step lines, the money. */
  /** 3-2-1 (countdown.ts): his countdowns, his takes doing it, his screen
   *  recordings - each recording's steps found from its sound, checked once -
   *  and the steps' words and call to action. */
  const countdownBody = (f: BatchFormat) => {
    if (!bank) return null
    const recordings = filesIn('products', f.id, 'none')
    const look = lookOf(f)
    const saveMarks = (id: string) => (marks: number[], checked: boolean) => {
      const latest = bankRef.current
      if (!latest) return
      keep({ ...latest, products: latest.products.map((p) => (p.id === id ? { ...p, marks, marksChecked: checked || undefined } : p)) })
    }
    return (
      <div className="format-body">
        <label className="field">
          <span className="label">Name</span>
          <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
        </label>
        <p className="hint tip">Square. You count 3-2-1 and snap, then you on top doing it and your screen recording under you - the steps written between, a stopwatch running. Any countdown with any take: never the same video twice.</p>
        <div className="format-section">
          <div className="format-section-title">The first seconds</div>
          {list('reactions', 'You counting 3-2-1', 'Count down on your fingers, then snap. The title over you, no sound.', f.id, undefined, 'none')}
        </div>
        <div className="format-section">
          <div className="format-section-title">Then</div>
          {list('reactions', 'You doing it', 'On top while your screen plays - the slow sip while Ted calls. A different take in each video.', f.id, undefined, 'face')}
          {list('products', 'Your screen recording', 'Under you, every step in it, its own sound kept - the sound effects. Add more to change it up.', f.id, undefined, 'none')}
          {recordings.map((r) => (
            <CountdownMarks key={r.id} look={look} recording={r} loadFile={loadBankFile} onSave={saveMarks(r.id)} />
          ))}
        </div>
        <div className="format-section">
          <div className="format-section-title">On screen</div>
          <div className="format-box">
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Title on top</span>
                <span className="row-line">{f.noHeadline ? 'Off: no words over your countdown.' : 'Over your countdown, in a black band.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={!f.noHeadline} aria-label="Title on top" onChange={(e) => changeFormat(f.id, { noHeadline: e.target.checked ? undefined : true })} />
            </div>
            {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank.headlines.length} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
            <CountdownWords format={f} onSave={(change) => changeFormat(f.id, change)} />
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Music under it</span>
                <span className="row-line">{f.noMusic === false ? 'A song from Music under the whole video, its beat drop on the snap.' : 'Off: only your recording’s own sound, as in the reels.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={f.noMusic === false} aria-label="Music under it" onChange={(e) => changeFormat(f.id, { noMusic: e.target.checked ? false : undefined })} />
            </div>
            {f.noMusic === false ? <MusicVolume key={`vol-${f.id}`} value={f.musicDb} onSave={(musicDb) => changeFormat(f.id, { musicDb })} /> : null}
          </div>
        </div>
        {sharedRow(f)}
        {shareRow(f)}
        <div className="format-actions format-foot">
          <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
            {f.paused ? 'Start it again' : 'Pause'}
          </button>
          <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
            Take out this format
          </button>
        </div>
      </div>
    )
  }

  /** DM (dmHook.ts): his hooks at the laptop, the chat videos over them, his
   *  screen recordings, his takes watching, his end clips - in the order a
   *  video plays them - and the title and call to action. */
  const dmBody = (f: BatchFormat) => {
    if (!bank) return null
    return (
      <div className="format-body">
        <label className="field">
          <span className="label">Name</span>
          <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
        </label>
        <p className="hint tip">You typing at your laptop with the chat over you, then your screen recording on top and you under it - working, typing, chilling, each where it goes in the recording. Any clip goes with any other - never the same video twice.</p>
        <div className="format-section">
          <div className="format-section-title">The first seconds</div>
          {list('reactions', 'You typing at your laptop', 'Full screen, the title on top, the chat over you. Its own sound on (the typing) - tap 🔊 on one to mute it.', f.id, undefined, 'none')}
          {list('products', 'The chat over you', 'Your DM screen recording, laid over you. It sets how long the first seconds last; its sound on unless you mute it.', f.id, undefined, 'chat')}
        </div>
        <div className="format-section">
          <div className="format-section-title">Then</div>
          {list('products', 'Your screen recording', 'On top, its own sound on unless you mute it, the steps written along its bottom - where they change, you change under it. The video lasts as long as it does.', f.id, undefined, 'none')}
          {list('reactions', 'You working', 'Under the recording while you upload, and again at the end while you download and send it. Muted - tap 🔇 on one to hear it.', f.id, undefined, 'face')}
          {list('reactions', 'You typing', 'Under the recording while you tell the AI how to edit it.', f.id, undefined, 'type')}
          {list('reactions', 'You chilling', 'Under the recording while the AI does it all, the same take on through the fully edited video.', f.id, undefined, 'chill')}
        </div>
        <div className="format-section">
          <div className="format-section-title">The end</div>
          {list('reactions', 'You at the end', 'A couple of seconds of you full screen (the thumbs up) with the call to action, muted unless you turn its sound on. None: the call to action goes over the end of your recording.', f.id, undefined, 'end')}
        </div>
        <div className="format-section">
          <div className="format-section-title">On screen</div>
          <div className="format-box">
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Title on top</span>
                <span className="row-line">{f.noHeadline ? 'Off: no words over you.' : 'Over you while you type.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={!f.noHeadline} aria-label="Title on top" onChange={(e) => changeFormat(f.id, { noHeadline: e.target.checked ? undefined : true })} />
            </div>
            {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank.headlines.length} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
            <DmCta key={f.id} value={f.cta ?? ''} onSave={(cta) => changeFormat(f.id, { cta })} />
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Music under it</span>
                <span className="row-line">{f.noMusic === false ? 'A song from Music under the whole video, its beat drop where your recording starts.' : 'Off: only the chat’s and your recording’s own sound, as in the reel.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={f.noMusic === false} aria-label="Music under it" onChange={(e) => changeFormat(f.id, { noMusic: e.target.checked ? false : undefined })} />
            </div>
            {f.noMusic === false ? <MusicVolume key={`vol-${f.id}`} value={f.musicDb} onSave={(musicDb) => changeFormat(f.id, { musicDb })} /> : null}
          </div>
        </div>
        {sharedRow(f)}
        {shareRow(f)}
        <div className="format-actions format-foot">
          <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
            {f.paused ? 'Start it again' : 'Pause'}
          </button>
          <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
            Take out this format
          </button>
        </div>
      </div>
    )
  }

  const splitBody = (f: BatchFormat) => {
    if (!bank) return null
    const products = filesIn('products', f.id, 'none')
    return (
      <div className="format-body">
        <label className="field">
          <span className="label">Name</span>
          <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
        </label>
        <p className="hint tip">You on top, the match then the product under you. Any clip goes with any other - never the same whole video twice.</p>
        <div className="format-section">
          <div className="format-section-title">The first seconds</div>
          {list('reactions', 'You reacting', 'On top. Your voice is kept and turned up - the title over you, the money popping up on the goal.', f.id, undefined, 'none')}
          {list('products', 'The match under you', 'Under you. Each with its goal at the same moment - the money and the beat drop land where its sound jumps (the cha-ching).', f.id, undefined, 'under')}
        </div>
        <div className="format-section">
          <div className="format-section-title">Then</div>
          {list('reactions', 'You at the computer', 'On top while the product plays. Its own sound is left out.', f.id, undefined, 'desk')}
          {list('products', 'The product', 'Under you, its own sound kept (typing, clicks). The video lasts as long as it does.', f.id, undefined, 'none')}
        </div>
        <div className="format-section">
          <div className="format-section-title">On screen</div>
          <div className="format-box">
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Title on top</span>
                <span className="row-line">{f.noHeadline ? 'Off: no words over you.' : 'Over you for the first seconds.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={!f.noHeadline} aria-label="Title on top" onChange={(e) => changeFormat(f.id, { noHeadline: e.target.checked ? undefined : true })} />
            </div>
            {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank.headlines.length} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
            {hookPlaceRow(f)}
            <SplitLines format={f} product={products[0] ?? null} loadFile={loadBankFile} onSave={(lines) => changeFormat(f.id, { lines })} />
            <MoneyRow format={f} onSave={(money) => changeFormat(f.id, { money })} />
            <p className="hint">The song plays the whole way. Mark its beat drop under Music and the drop lands on the goal.</p>
            <MusicVolume key={`vol-${f.id}`} value={f.musicDb} onSave={(musicDb) => changeFormat(f.id, { musicDb })} />
          </div>
        </div>
        {sharedRow(f)}
        {shareRow(f)}
        <div className="format-actions format-foot">
          <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
            {f.paused ? 'Start it again' : 'Pause'}
          </button>
          <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
            Take out this format
          </button>
        </div>
      </div>
    )
  }

  /** Two of you (twin.ts): his takes dropped in all at once - each read
   *  quickly for its side, filming time and pictures (twinDrop.readTake) -
   *  then paired again, a left take with the right one filmed after it. */
  const addTwinTakes = async (formatId: string, files: File[]) => {
    const problemPicking = pickArrived(files)
    if (problemPicking) {
      setProblem(problemPicking)
      return
    }
    setProblem(null)
    setNotice(null)
    const skipped: string[] = []
    try {
      for (const [i, file] of files.entries()) {
        setTwinReading({ format: formatId, done: i, total: files.length, name: file.name })
        const fp = await fingerprint(file)
        if ((bankRef.current?.reactions ?? []).some((r) => r.fp === fp)) {
          skipped.push(file.name)
          continue
        }
        const id = crypto.randomUUID()
        await saveBankFile(id, file)
        const seconds = (await filmingOf(file)).seconds
        const read = await readTake(file).catch(() => ({}))
        const clip: BankFile = { id, name: file.name, type: file.type || 'video/mp4', size: file.size, fp, formats: [formatId], ...(seconds ? { seconds } : {}), ...read }
        const latest = bankRef.current
        if (!latest) break
        keep({ ...latest, reactions: [...latest.reactions, clip] })
        repairTwin(formatId)
      }
    } catch (error) {
      setProblem(`Not all of them could be kept: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setTwinReading(null)
      if (skipped.length > 0) setNotice(`${skipped.join(', ')} ${skipped.length === 1 ? 'is' : 'are'} in already.`)
    }
  }

  /** The format's sides filled in and pairs worked out again, from its takes
   *  as they are now. */
  const repairTwin = (formatId: string) => {
    const latest = bankRef.current
    const format = latest ? formatsOf(latest).find((x) => x.id === formatId) : undefined
    if (!latest || !format) return
    const mine = latest.reactions.filter((r) => r.formats?.includes(formatId))
    const sided = new Map(withSides(mine).map((t) => [t.id, t]))
    const reactions = latest.reactions.map((r) => sided.get(r.id) ?? r)
    const { pairs } = pairsOf(format, reactions)
    keep({ ...latest, reactions, formats: formatsOf(latest).map((x) => (x.id === formatId ? { ...x, pairs } : x)) })
  }

  /** He says which side a take is on. */
  const setSide = (formatId: string, id: string, side: 'left' | 'right') => {
    const latest = bankRef.current
    if (!latest) return
    keep({ ...latest, reactions: latest.reactions.map((r) => (r.id === id ? { ...r, role: side, sideGuessed: undefined } : r)) })
    repairTwin(formatId)
  }

  /** A take taken out of the format (and off the phone). */
  const removeTake = (formatId: string, id: string) => {
    const latest = bankRef.current
    if (!latest) return
    keep({ ...latest, reactions: latest.reactions.filter((r) => r.id !== id) })
    void deleteBankFile(id).catch(() => {})
    repairTwin(formatId)
  }

  /** Screen recordings for a two of you format's [CUT TO SCREEN RECORDING]. */
  const addScreens = async (formatId: string, files: File[]) => {
    const problemPicking = pickArrived(files)
    if (problemPicking) {
      setProblem(problemPicking)
      return
    }
    setProblem(null)
    try {
      for (const file of files) {
        const fp = await fingerprint(file)
        if ((bankRef.current?.reactions ?? []).some((r) => r.fp === fp && r.formats?.includes(formatId))) continue
        const id = crypto.randomUUID()
        await saveBankFile(id, file)
        const seconds = (await filmingOf(file)).seconds
        const thumb = (await faceAndLook(file).catch(() => null))?.thumb
        const latest = bankRef.current
        if (!latest) break
        keep({ ...latest, reactions: [...latest.reactions, { id, name: file.name, type: file.type || 'video/mp4', size: file.size, fp, formats: [formatId], role: 'screen', ...(seconds ? { seconds } : {}), ...(thumb ? { thumb } : {}) }] })
      }
    } catch (error) {
      setProblem(`Not all of them could be kept: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /** His fixed captions kept on the take: right in every video it is in. */
  const saveTakeCaptions = (take: BankFile, words: CaptionWord[]) => {
    const latest = bankRef.current
    if (!latest) return
    keep({ ...latest, reactions: latest.reactions.map((r) => (r.id === take.id ? { ...r, captions: words, checked: true } : r)) })
  }

  /** Two of you pairs made now, first in line, from the takes as they are. */
  const makePairs = (formatId: string, pairs: { left: string; right: string }[], from: number) => {
    const latest = bankRef.current
    const format = latest ? formatsOf(latest).find((x) => x.id === formatId) : undefined
    if (!latest || !format || !campaign || pairs.length === 0) return
    onMake(campaign, angle, twinVideos(latest, format, pairs, { from }))
    onRush(campaign.id)
  }
  /** Takes he went through in the caption check: not asked again. */
  const markChecked = (format: BatchFormat, ids: string[]) => {
    const latest = bankRef.current
    if (!latest) return
    keep({
      ...latest,
      reactions: latest.reactions.map((r) => {
        if (!ids.includes(r.id) || r.checked) return r
        // As he saw them in the check: with the script's spelling.
        const words = shownWords(r, format)
        return words ? { ...r, captions: words, checked: true } : r
      }),
    })
  }

  /** The videos already made with these takes made again, with their
   *  captions as he fixed them - by themselves, first in line. */
  const remakeWith = async (formatId: string, takeIds: string[]) => {
    const latest = bankRef.current
    const format = latest ? formatsOf(latest).find((x) => x.id === formatId) : undefined
    if (!latest || !format || takeIds.length === 0) return
    const prefix = `twin:${formatId}:`
    const rows = (await heldVideos()).filter((r) => r.batch?.kept?.combo.startsWith(prefix) && r.batch.kept.combo.slice(prefix.length).split('+').some((id) => takeIds.includes(id)))
    if (rows.length === 0) return
    const pairs = rows.map((r) => {
      const [left, right] = r.batch!.kept!.combo.slice(prefix.length).split('+')
      return { left, right }
    })
    for (const r of rows) await forgetJob(r.id).catch(() => {})
    onMake(campaign, angle, twinVideos(latest, format, pairs))
    onRush(campaign.id)
    setNotice(`${rows.length} video${rows.length === 1 ? ' is' : 's are'} being made again with the new captions.`)
  }

  /** One take: its picture, its name and length, and Left / Right. */
  const takeRow = (f: BatchFormat, t: BankFile, why?: string) => (
    <li key={t.id} className="twin-take">
      {t.thumb ? <img className="twin-thumb" src={t.thumb} alt="" /> : <span className="twin-thumb" />}
      <span className="twin-take-text">
        <span className="twin-take-name">{t.name}</span>
        <span className="hint">
          {t.seconds ? formatTime(t.seconds) : ''}
          {t.sideGuessed ? ' · side guessed from the order you filmed' : ''}
        </span>
        {why ? <span className="hint warn-text">{why}</span> : null}
        <span className="seg twin-side" role="radiogroup" aria-label={`Side of ${t.name}`}>
          {(['left', 'right'] as const).map((side) => (
            <button key={side} type="button" role="radio" aria-checked={t.role === side} className={t.role === side ? 'active' : ''} onClick={() => setSide(f.id, t.id, side)}>
              {side === 'left' ? 'Left' : 'Right'}
            </button>
          ))}
        </span>
      </span>
      {keptWords(t) ? (
        <button type="button" className="btn small" onClick={() => setTwinCaptions({ format: f.id, takes: [t.id] })}>
          Captions
        </button>
      ) : null}
      <button type="button" className="btn small icon-btn" aria-label={`Take out ${t.name}`} onClick={() => removeTake(f.id, t.id)}>
        <CloseIcon />
      </button>
    </li>
  )

  /** A two of you format, open: his takes as videos (a left and a right
   *  picture side by side), the takes left over, his scripts, what goes on
   *  screen. */
  const twinBody = (f: BatchFormat) => {
    if (!bank) return null
    const takes = bank.reactions.filter((r) => r.formats?.includes(f.id))
    const byId = (id: string) => takes.find((t) => t.id === id)
    const { alone } = pairsOf(f, bank.reactions)
    const pairs = (f.pairs ?? []).filter((p) => byId(p.left) && byId(p.right))
    const whyOf = new Map(alone.map((a) => [a.id, a.why]))
    const pairedLefts = new Set(pairs.map((p) => p.left)).size
    const pairedRights = new Set(pairs.map((p) => p.right)).size
    const sides = (['left', 'right'] as const).map((side) => ({ side, list: takes.filter((t) => t.role === side) }))
    const reading = twinReading?.format === f.id ? twinReading : null
    const script = (f.scripts ?? []).join('\n\n')
    const lines = script.trim() ? parseTwinScript(script) : null
    const screenLines = lines?.filter((l) => l.screen).length ?? 0
    const screens = takes.filter((t) => t.role === 'screen')
    const step = { id: `twin-${f.id}`, name: f.name, files: takes.filter((t) => t.role === 'left').slice(0, 1), texts: f.texts, overlays: f.overlays, overlayStill: f.overlayStill } as BatchStep
    return (
      <div className="format-body">
        <label className="field">
          <span className="label">Name</span>
          <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
        </label>
        <div className="format-section">
          <div className="format-section-title">Your takes</div>
          <p className="hint">
            One script per format. Film it standing on the left, then on the right, the phone not moving. Every left take goes with every right take, each pair once: 6 left and 5 right takes make 30 different videos.
          </p>
          <VideoPicker className="btn primary twin-drop" label="Drop all your takes" onFiles={(files) => void addTwinTakes(f.id, files)}>
            Drop all your takes
          </VideoPicker>
          {reading ? (
            <div className="twin-reading">
              <span>
                Reading {reading.done + 1} of {reading.total} · {reading.name}
              </span>
              <span className="twin-reading-bar">
                <span style={{ width: `${Math.round((reading.done / Math.max(1, reading.total)) * 100)}%` }} />
              </span>
            </div>
          ) : null}
          {twinHearing?.format === f.id ? (
            <p className="hint twin-hearing">
              <span className="spin-dot" /> Listening to your takes once, so every video is quick to make · {twinHearing.left} to go
            </p>
          ) : null}
          {pairs.length > 0 ? (
            <div className="twin-sum">
              <div className="twin-count">
                {pairedLefts} left × {pairedRights} right = {pairs.length} different video{pairs.length === 1 ? '' : 's'}
              </div>
              <TwinMade
                bank={bank}
                format={f}
                jobs={allJobs.filter((j) => j.campaignId === campaign.id)}
                onMake={(pairs, from) => {
                  // The captions of every take in them he hasn't checked, first.
                  const ids = [...new Set(pairs.flatMap((p) => [p.left, p.right]))]
                  const unchecked = ids.filter((id) => {
                    const t = takes.find((x) => x.id === id)
                    return t && !t.checked && keptWords(t)
                  })
                  if (unchecked.length > 0) setTwinCaptions({ format: f.id, takes: unchecked, makeAfter: { pairs, from } })
                  else makePairs(f.id, pairs, from)
                }}
                takeLabel={(id) => {
                  const t = takes.find((x) => x.id === id)
                  if (!t || (t.role !== 'left' && t.role !== 'right')) return ''
                  const list = takes.filter((x) => x.role === t.role)
                  return `${t.role === 'left' ? 'L' : 'R'}${list.indexOf(t) + 1}`
                }}
                listening={twinHearing?.format === f.id ? twinHearing.left : 0}
                onRetry={onRetry}
                onRemove={onRemove}
                lefts={pairedLefts}
                rights={pairedRights}
                onCaptions={(combo) => setTwinCaptions({ format: f.id, takes: combo.slice(`twin:${f.id}:`.length).split('+') })}
              />
            </div>
          ) : null}
          {sides.map(({ side, list }) =>
            list.length > 0 ? (
              <div key={side}>
                <div className="twin-count">
                  {side === 'left' ? 'Left' : 'Right'} takes · {list.length}
                </div>
                <ul className="twin-takes">{list.map((t) => takeRow(f, t, whyOf.get(t.id) ? `Not in a video: ${whyOf.get(t.id)}` : undefined))}</ul>
              </div>
            ) : null,
          )}
        </div>
        <div className="format-section">
          <div className="format-section-title">Your script</div>
          <p className="hint tip">
            Paste the whole script, a line for each of you: <b>LEFT:</b> what the left says, <b>RIGHT:</b> what the right says. It decides everything - who talks first, the order, where each line starts and ends - and the captions take its spelling. Directions in brackets are never said: (pause) keeps your pause, [CUT TO SCREEN RECORDING] shows your screen recording until [BACK TO CAMERA].
          </p>
          <label className="field">
            <span className="label">Script</span>
            <textarea
              value={script}
              rows={8}
              aria-label="Script"
              placeholder={'LEFT: 2027 was the worst.\nRIGHT: 2027 was the best.\nLEFT: I gained ten pounds.\nRIGHT: I lost ten pounds.'}
              onChange={(e) => changeFormat(f.id, { scripts: e.target.value.trim() ? [e.target.value] : undefined })}
            />
          </label>
          {!script.trim() && takes.length > 0 ? (
            <p className="hint warn-text">No script yet: paste it here. Without it the Cutter can only guess the turns from your pauses, and can cut a long line in two.</p>
          ) : null}
          {script.trim() ? (
            lines ? (
              <>
                <p className="hint">
                  {lines.length} lines · {lines[0].side === 'left' ? 'the left' : 'the right'} talks first
                  {screenLines > 0 ? ` · screen recording for ${screenLines} line${screenLines === 1 ? '' : 's'}` : ''}
                </p>
                <div className="seg full" role="group" aria-label="Read it on the teleprompter">
                  <button type="button" onClick={() => onPrompter(script, 'left')}>Teleprompter: left</button>
                  <button type="button" onClick={() => onPrompter(script, 'right')}>Teleprompter: right</button>
                </div>
              </>
            ) : (
              <p className="hint warn-text">No LEFT: and RIGHT: lines in it - start each line with who says it.</p>
            )
          ) : null}
          {screenLines > 0 || screens.length > 0 ? (
            <div className="twin-screens">
              <div className="twin-count">Screen recordings · {screens.length}</div>
              {screens.length === 0 ? (
                <p className="hint warn-text">The script cuts to a screen recording: add one or more. Until then those lines show the two of you.</p>
              ) : (
                <p className="hint">One in each video, taken in turn.</p>
              )}
              <ul className="twin-takes">
                {screens.map((t) => (
                  <li key={t.id} className="twin-take">
                    {t.thumb ? <img className="twin-thumb" src={t.thumb} alt="" /> : <span className="twin-thumb" />}
                    <span className="twin-take-text">
                      <span className="twin-take-name">{t.name}</span>
                      <span className="hint">{t.seconds ? formatTime(t.seconds) : ''}</span>
                    </span>
                    <button type="button" className="btn small icon-btn" aria-label={`Take out ${t.name}`} onClick={() => removeTake(f.id, t.id)}>
                      <CloseIcon />
                    </button>
                  </li>
                ))}
              </ul>
              <VideoPicker className="btn small" label="Add screen recordings" onFiles={(files) => void addScreens(f.id, files)}>
                Add screen recordings
              </VideoPicker>
            </div>
          ) : null}
        </div>
        <div className="format-section">
          <div className="format-section-title">On screen</div>
          <div className="format-box">
            <div className="setting">
              <div className="setting-text">
                <span className="row-name">Headline</span>
                <span className="row-line">{f.noHeadline ? 'Off: no words on top.' : 'On top, the whole video.'}</span>
              </div>
              <input type="checkbox" className="switch" checked={!f.noHeadline} aria-label="Headline" onChange={(e) => changeFormat(f.id, { noHeadline: e.target.checked ? undefined : true })} />
            </div>
            {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank.headlines.length} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
            {hookPlaceRow(f)}
            <CaptionHeight value={f.captionY} onChange={(y) => changeFormat(f.id, { captionY: y })} />
            <button type="button" className="btn small" disabled={step.files.length === 0} onClick={() => setTwinTexts(f.id)}>
              {f.texts?.length || f.overlays?.length ? 'Your words and pictures on it' : 'Add your own words or pictures'}
            </button>
            <p className="hint">Your voice on whichever side talks, the song under it.</p>
          </div>
          {twinCaptions?.format === f.id ? (
            <TwinCaptions
              takes={twinCaptions.takes.map((id) => takes.find((t) => t.id === id)).filter((t): t is BankFile => Boolean(t) && Boolean(keptWords(t!)))}
              format={f}
              bank={bank}
              brandWords={campaign.brandWords ?? []}
              onFormat={(patch) => changeFormat(f.id, patch)}
              onSave={saveTakeCaptions}
              onClose={(saved, finished, seen) => {
                const after = finished ? twinCaptions.makeAfter : undefined
                setTwinCaptions(null)
                void remakeWith(f.id, saved)
                // Checked: the takes he went through count as checked even
                // when kept as they were - also when he closes part way, so
                // those aren't asked again - and the videos are made now.
                markChecked(f, seen)
                if (after) makePairs(f.id, after.pairs, after.from)
              }}
            />
          ) : null}
          {twinTexts === f.id ? (
            <StepTexts
              step={step}
              look={angle.headline}
              talking
              onSave={({ texts, overlays, overlayStill }) => {
                changeFormat(f.id, { texts: texts ?? [], overlays, overlayStill: overlayStill || undefined })
                setTwinTexts(null)
              }}
              onClose={() => setTwinTexts(null)}
            />
          ) : null}
        </div>
        {sharedRow(f)}
        {shareRow(f)}
        <div className="format-actions format-foot">
          <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
            {f.paused ? 'Start it again' : 'Pause'}
          </button>
          <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
            Take out this format
          </button>
        </div>
      </div>
    )
  }

  /** His "Share with everyone" (ShareFormat.tsx): the format on every
   *  login's Settings, Shared formats. */
  const shareRow = (f: BatchFormat) =>
    bank && !vary && !onEngine ? <ShareFormatButton
        campaign={campaign}
        bank={bank}
        format={f}
        onShared={(sharedAs) =>
          // Shared again with changes: the share it replaced is remembered, so
          // a copy made from it is still known as a copy of this format.
          changeFormat(f.id, {
            sharedAs,
            ...(sharedAs && f.sharedAs && f.sharedAs !== sharedAs ? { sharedBefore: [...new Set([...(f.sharedBefore ?? []), f.sharedAs])].slice(-20) } : {}),
          })
        }
      /> : null

  /** One format: its card - what it is, how much it has, how many videos it
   *  can still make - and, open, everything it is made of. */
  const formatCard = (f: BatchFormat) => {
    if (!bank) return null
    const sub = formatBank(bank, f)
    const open = openFormat === f.id
    const missingHere = missingFor(sub).map((m) => (m === 'a reaction' ? 'a clip of you' : (SPLIT_MISSING[m] ?? m)))
    const { left: leftHere } = leftToMake(sub)
    const kind = FORMAT_KINDS.find((k) => k.kind === f.kind)!
    const green = f.kind === 'greenscreen'
    const steps = sub.steps ?? []
    const corner = f.corner ?? DEFAULT_CORNER
    const n = sub.products.length
    const products =
      steps.length > 0
        ? `${steps.length} product step${steps.length === 1 ? '' : 's'}`
        : green
          ? `${n} video${n === 1 ? '' : 's'} behind you`
          : `${n} product clip${n === 1 ? '' : 's'}`
    const others = formatList.filter((o) => o.id !== f.id && ((bank.steps ?? []).some((st) => st.formats?.includes(o.id)) || bank.products.some((p) => p.formats?.includes(o.id))))
    const bodies = steps.length > 0 ? steps.reduce((m, st) => m * Math.max(1, st.files.length), 1) : n
    const status = f.paused
      ? 'Paused'
      : vary && missingHere.length === 0
        ? `${sub.reactions.length * bodies} variation${sub.reactions.length * bodies === 1 ? '' : 's'}`
      : missingHere.length > 0
        ? `Needs ${missingHere.join(' and ')}`
        : f.kind === 'twin'
          ? `${sub.twin?.pairs.length ?? 0} different video${sub.twin?.pairs.length === 1 ? '' : 's'} · made at once, never posted`
        : Number.isFinite(leftHere)
          ? `${leftHere} different video${leftHere === 1 ? '' : 's'} left`
          : 'Plenty of different videos'
    return (
      <li key={f.id} id={`format-${f.id}`} className={`format-card ${f.kind}${open ? ' open' : ''}${f.paused ? ' paused' : ''}`}>
        <button type="button" className="format-head" aria-expanded={open} onClick={() => setOpenFormat(open ? null : f.id)}>
          <span className={`format-badge ${f.kind}`}>{kind.label}</span>
          <span className="row-name">{f.name}</span>
          <span className="hint">
            {vary
              ? `${sub.reactions.length} hook${sub.reactions.length === 1 ? '' : 's'} × ${bodies} bod${bodies === 1 ? 'y' : 'ies'}`
              : f.kind === 'twin'
                ? `${sub.reactions.length} left × ${sub.products.length} right take${sub.products.length === 1 ? '' : 's'}`
              : f.kind === 'dm'
                ? `${sub.reactions.length} hook${sub.reactions.length === 1 ? '' : 's'} · ${steps[0]?.files.length ?? 0} chat${steps[0]?.files.length === 1 ? '' : 's'} · ${steps[1]?.files.length ?? 0} recording${steps[1]?.files.length === 1 ? '' : 's'} · ${sub.steps?.slice(2).filter((s) => s.id !== 'dm-end').reduce((n, s) => n + s.files.length, 0) ?? 0} take${(sub.steps?.slice(2).filter((s) => s.id !== 'dm-end').reduce((n, s) => n + s.files.length, 0) ?? 0) === 1 ? '' : 's'} of you`
              : f.kind === 'countdown'
                ? `${sub.reactions.length} countdown${sub.reactions.length === 1 ? '' : 's'} · ${steps[0]?.files.length ?? 0} take${steps[0]?.files.length === 1 ? '' : 's'} of you · ${sub.products.length} recording${sub.products.length === 1 ? '' : 's'}`
              : f.kind === 'split'
                ? `${sub.reactions.length} reaction${sub.reactions.length === 1 ? '' : 's'} · ${steps[0]?.files.length ?? 0} match${steps[0]?.files.length === 1 ? '' : 'es'} · ${steps[1]?.files.length ?? 0} at the computer · ${steps[2]?.files.length ?? 0} product`
                : `${sub.reactions.length} clip${sub.reactions.length === 1 ? '' : 's'} of you · ${products}`}
            {f.kind === 'greenscreen' && f.voice ? ' · your voice' : ''}
            {f.noHeadline ? ' · no headline' : ''}
          </span>
          {f.sharedFrom ? (
            <span className="hint format-copy-line">Your own copy{f.sharedBy ? ` of ${f.sharedBy}'s format` : ''} - change anything: steps, words, headlines</span>
          ) : null}
          <span className={`hint${missingHere.length > 0 && !f.paused ? ' warn-text' : ''}`}>{status}</span>
          {!f.paused && f.percent !== undefined ? <span className="hint">{f.percent}% of the videos</span> : null}
          {!f.paused && f.percent === undefined && !formatsOf(bank).some((x) => x.percent !== undefined) && bank.formatShares?.[f.id] && bank.formatShares[f.id] !== 1 ? (
            <span className="hint">
              {bank.formatShares[f.id] > 1
                ? `Gets ${bank.formatShares[f.id]}× its share of the day - its videos get more views`
                : `Gets ${bank.formatShares[f.id]}× its share of the day - its videos get fewer views`}
            </span>
          ) : null}
        </button>
        {open && f.kind === 'twin' ? (
          twinBody(f)
        ) : open && f.kind === 'split' ? (
          splitBody(f)
        ) : open && f.kind === 'countdown' ? (
          countdownBody(f)
        ) : open && f.kind === 'dm' ? (
          dmBody(f)
        ) : open && f.kind === 'talking' ? (
          talkBody(f, sub, steps, others)
        ) : open ? (
          <div className="format-body">
            <label className="field">
              <span className="label">Name</span>
              <input type="text" value={f.name} maxLength={60} aria-label="Format name" onChange={(e) => changeFormat(f.id, { name: e.target.value })} />
            </label>
            <p className="hint tip">{kind.hint}</p>

            {/* What he puts in, in the order a video plays it, each part apart
                (his report, 2026-11-13: "it's so squeezed in together. There's
                no place for anything"). */}
            <div className="format-section">
              {list(
                'reactions',
                f.kind === 'talking' ? 'Your hook' : 'You',
                f.kind === 'talking'
                  ? `Clips of you talking - each plays whole with your voice, ${f.noHeadline ? 'with captions' : 'the headline and captions'} over it.`
                  : green
                    ? 'You, cut out of your background and put in the corner. Talking: the video lasts as long as you do.'
                    : 'They go first, with the headline over them - slowly zooming in. No sound but the music.',
                f.id,
                // Edited and checked like the steps' clips, unless he keeps them raw.
                f.kind === 'talking' && !f.rawHooks ? (files) => void (dropInto(f.id, files, HOOK) || add({ format: f.id, as: 'reactions' }, files)) : undefined,
              )}
              {/* His pick per format (2026-11-13: "Make it so we can check 'Use
                  edits in hooks' or not because we might want to just keep the
                  raw hooks sometimes"). */}
              {f.kind === 'talking' ? (
                <div className="format-box">
                  <div className="setting">
                    <div className="setting-text">
                      <span className="row-name">Use edits in hooks</span>
                      <span className="row-line">
                        {f.rawHooks
                          ? 'Off: your hook plays exactly as you filmed it - no captions, music, headline or zoom. The music starts with the first product step.'
                          : 'On: your hooks are cut, zoomed and captioned like your talking videos - you check each one.'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      className="switch"
                      checked={!f.rawHooks}
                      aria-label="Use edits in hooks"
                      onChange={(e) => changeFormat(f.id, { rawHooks: e.target.checked ? undefined : true })}
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="format-section">
              <div className="format-section-title">On screen</div>
              <div className="format-box">
                {/* His pick, per format (2026-11-13): the clip of him can be the
                    hook by itself - no headline over it. */}
                <div className="setting">
                  <div className="setting-text">
                    <span className="row-name">Headline on top</span>
                    <span className="row-line">
                      {f.noHeadline
                        ? 'Off: the clip of you is the hook, no words over it.'
                        : f.kind === 'talking' && f.rawHooks
                          ? 'Over your first product step - your hook plays as you filmed it.'
                          : 'The hook, over the clip of you.'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={!f.noHeadline}
                    aria-label="Headline on top"
                    onChange={(e) => changeFormat(f.id, { noHeadline: e.target.checked ? undefined : true })}
                  />
                </div>
                {f.noHeadline ? null : <FormatHeadlines format={f} shared={bank.headlines.length} onSave={(headlines) => changeFormat(f.id, { headlines })} />}
                {hookPlaceRow(f)}
                <SyncDropRow format={f} marked={songsOf(bank.music, f.id).filter((m) => bank.beatDrops?.[m.id]).length} songs={songsOf(bank.music, f.id).length} onChange={(on) => changeFormat(f.id, { syncDrop: on || undefined })} />
                {/* A song under a talking head's videos, or none (the drop-in
                    checklist sets it too - his ask, 2026-11-14). */}
                {f.kind === 'talking' ? (
                  <div className="setting">
                    <div className="setting-text">
                      <span className="row-name">Music</span>
                      <span className="row-line">{f.noMusic ? 'Off: your voice and the clips’ own sound only.' : 'A song from the music bank under your voice.'}</span>
                    </div>
                    <input
                      type="checkbox"
                      className="switch"
                      checked={!f.noMusic}
                      aria-label="Music"
                      onChange={(e) => changeFormat(f.id, { noMusic: e.target.checked ? undefined : true })}
                    />
                  </div>
                ) : null}
                {f.kind === 'talking' ? <CaptionHeight value={f.captionY} onChange={(y) => changeFormat(f.id, { captionY: y })} /> : null}
                {/* The captions' look for every video of it - full phrases
                    unless he picks another (his ask, 2026-11-14); the same
                    pick as on its clip check. */}
                {f.kind === 'talking' ? (
                  <div className="format-corner">
                    <span className="row-name">Captions</span>
                    <div className="seg full" role="radiogroup" aria-label="Captions look">
                      {CAPTION_STYLES.map((st) => {
                        const on = batchCaptionLook(f, null, { style: defaultCaptionStyle(), size: defaultCaptionSize() }).style === st.id
                        return (
                          <button key={st.id} type="button" role="radio" aria-checked={on} className={on ? 'active' : ''} onClick={() => changeFormat(f.id, { captionStyle: st.id })}>
                            {st.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
                {green ? (
                  <div className="setting">
                    <div className="setting-text">
                      <span className="row-name">You talk in these</span>
                      <span className="row-line">Your voice is kept, the background&rsquo;s sound low under it.</span>
                    </div>
                    <input type="checkbox" className="switch" checked={Boolean(f.voice)} aria-label="You talk in these" onChange={(e) => changeFormat(f.id, { voice: e.target.checked || undefined })} />
                  </div>
                ) : null}
                {green ? (
                  <div className="format-corner">
                    <span className="row-name">Your corner</span>
                    <div className="seg full" role="radiogroup" aria-label="Corner">
                      {(['left', 'right'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          role="radio"
                          aria-checked={corner.side === side}
                          className={corner.side === side ? 'active' : ''}
                          onClick={() => changeFormat(f.id, { corner: { ...corner, side } })}
                        >
                          Bottom {side}
                        </button>
                      ))}
                    </div>
                    <label className="slider">
                      <span>Size</span>
                      <input
                        type="range"
                        min={CORNER_SIZES.min}
                        max={CORNER_SIZES.max}
                        step={1}
                        value={corner.sizePct}
                        aria-label="How big you are in the corner"
                        onChange={(e) => changeFormat(f.id, { corner: { ...corner, sizePct: Number(e.target.value) } })}
                      />
                      <output>{corner.sizePct}%</output>
                    </label>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="format-section">
              {steps.length > 0 ? (
                <div className="format-section-head">
                  <span className="group-title">
                    {green ? 'Behind you' : 'The product'}
                    <span className="bank-count">{steps.length} steps</span>
                  </span>
                  <button type="button" className="btn small" aria-expanded={ordering === f.id} onClick={() => setOrdering(ordering === f.id ? null : f.id)}>
                    Edit steps
                  </button>
                </div>
              ) : null}
              {/* Opened right here, under the button he tapped - it used to open
                  at the top of the Batch tab, above everything (his report,
                  2026-11-13: "why is it going on top?"). */}
              {ordering === f.id && steps.length > 0 ? (
                <StepOrder
                  campaignName={campaign.name}
                  steps={(bank.steps ?? []).filter((st) => st.formats?.includes(f.id))}
                  talking={f.kind === 'talking'}
                  onSave={saveOrderFor(f.id)}
                  onClose={() => setOrdering(null)}
                />
              ) : null}
              {/* His clips edited like his talking videos and checked one by
                  one before any video uses them (DropIn.tsx, DropCheck.tsx) -
                  dropped in all at once, or added to a step or his hooks. */}
              {f.kind === 'talking' ? (
                <div className="format-box drop-box">
                  <DropIn
                    formatId={f.id}
                    steps={steps}
                    hookFiles={sub.reactions}
                    hooks={Boolean(f.dropHooks)}
                    rawHooks={Boolean(f.rawHooks)}
                    names={campaign.brandWords ?? []}
                    effects={angle.effects ? effectsFor(angle.effects, defaultEffects()) : defaultEffects()}
                    brandWords={campaign.brandWords ?? []}
                    getBank={() => bankRef.current}
                    onCheck={() => setChecking(f.id)}
                    choices={choicesOf(f)}
                    onChoices={(picked) => changeFormat(f.id, withChoices(picked))}
                    onWatch={() => setViewing(f.id)}
                  />
                  {/* His pick per format (2026-11-13: "make it so I choose each
                      new format"): dropped clips can be hooks too. */}
                  {steps.length > 0 ? (
                    <div className="setting">
                      <div className="setting-text">
                        <span className="row-name">Dropped clips can be hooks</span>
                        <span className="row-line">{f.dropHooks ? "On: a clip that says no step's name becomes a hook." : 'Off: every dropped clip goes to a product step.'}</span>
                      </div>
                      <input
                        type="checkbox"
                        className="switch"
                        checked={Boolean(f.dropHooks)}
                        aria-label="Dropped clips can be hooks"
                        onChange={(e) => changeFormat(f.id, { dropHooks: e.target.checked || undefined })}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {steps.length > 0 ? (
                <>
                  <p className="hint tip">
                    {f.kind === 'talking'
                      ? 'Each video plays one clip of every step, in order - whole, with your voice and your captions, the music low under it.'
                      : green
                        ? 'Each video plays one clip of every step behind you, in order, whole.'
                        : 'Each video plays one clip of every step, in order: the moment something happens in it - or all of it when it is short, or the step has no name.'}
                  </p>
                  <div className="step-cards">{steps.map((st, i) => stepList(st, i, f.kind === 'talking', f.id))}</div>
                </>
              ) : (
                list(
                  'products',
                  green ? 'Behind you' : 'The product',
                  green
                    ? 'Each plays full screen with its own sound.'
                    : f.kind === 'talking'
                      ? 'Shown after your hook, whole, with its own sound. To show the steps in order ("Step 1: go to this website"), tap Product steps.'
                      : 'Shown after you.',
                  f.id,
                )
              )}
              {steps.length === 0 || others.length > 0 ? (
                <div className="format-actions">
                  {steps.length === 0 ? (
                    <button type="button" className="btn small" aria-expanded={ordering === f.id} onClick={() => setOrdering(ordering === f.id ? null : f.id)}>
                      Product steps
                    </button>
                  ) : null}
                  {others.some((o) => (bank?.steps ?? []).some((st) => st.formats?.includes(o.id))) ? (
                    <select className="format-share" value="" aria-label="Copy the product steps of another format" onChange={(e) => e.target.value && shareProduct(f.id, e.target.value)}>
                      <option value="">Copy the steps of…</option>
                      {others.filter((o) => (bank?.steps ?? []).some((st) => st.formats?.includes(o.id))).map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              ) : null}
              {ordering === f.id && steps.length === 0 ? (
                <StepOrder
                  campaignName={campaign.name}
                  steps={(bank.steps ?? []).filter((st) => st.formats?.includes(f.id))}
                  talking={f.kind === 'talking'}
                  onSave={saveOrderFor(f.id)}
                  onClose={() => setOrdering(null)}
                />
              ) : null}
            </div>

            {sharedRow(f)}
        {shareRow(f)}
            <div className="format-actions format-foot">
              <button type="button" className="btn small" onClick={() => changeFormat(f.id, { paused: !f.paused || undefined })}>
                {f.paused ? 'Start it again' : 'Pause'}
              </button>
              <button type="button" className="linkbtn danger" onClick={() => removeFormat(f)}>
                Take out this format
              </button>
            </div>
          </div>
        ) : null}
      </li>
    )
  }

  /** The formats a song can be for: the ones with music (green screen keeps
   *  its own sound). */
  const songFormats = formatList.filter((f) => f.kind !== 'greenscreen')
  /** Formats left with no song: their videos would have none. */
  const songless = bank && bank.music.length > 0 ? songFormats.filter((f) => !f.noMusic && songsOf(bank.music, f.id).length === 0) : []
  /** The files of a list: one format's only, when `formatId` is given. */
  const filesIn = (kind: Kind, formatId?: string, role?: SplitRole | 'face' | DmRole | 'none'): BankFile[] =>
    (!bank ? [] : formatId && kind !== 'music' ? bank[kind].filter((f) => f.formats?.includes(formatId)) : bank[kind]).filter((f) =>
      role === undefined ? true : role === 'none' ? !f.role : f.role === role,
    )
  /** "Use each one once" under a format's clips of him or its products (his
   *  ask, 2026-11-14: a brand that doesn't want them repurposed): off unless
   *  he ticks it; then each goes in one video, and the format makes as many
   *  different videos as they allow. */
  /** A reaction format's slow zoom-in on him (BatchFormat.slowZoom, his ask
   *  2026-12-02): never, about every other video, or every video. */
  const zoomBox = (formatId: string) => {
    const format = formatList.find((x) => x.id === formatId)
    if (!format) return null
    const now = format.slowZoom ?? 'off'
    const picks: { id: 'off' | 'some' | 'always'; label: string }[] = [
      { id: 'off', label: 'Off' },
      { id: 'some', label: 'Sometimes' },
      { id: 'always', label: 'Every video' },
    ]
    return (
      <div className="field zoom-pick">
        <span className="label">Slow zoom-in on you</span>
        <div className="seg full" role="radiogroup" aria-label="Slow zoom-in on you">
          {picks.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={now === p.id} className={now === p.id ? 'active' : ''} onClick={() => changeFormat(formatId, { slowZoom: p.id })}>
              {p.label}
            </button>
          ))}
        </div>
        <span className="hint">
          {now === 'some'
            ? 'About every other video slowly zooms in on you while you react.'
            : now === 'always'
              ? 'Every video slowly zooms in on you while you react.'
              : format.slowZoom === undefined
                ? 'Off - only the slight push-in that comes with the campaign\'s effects.'
                : 'Off - you stay still while you react.'}
        </span>
      </div>
    )
  }
  const onceBox = (formatId: string, kind: 'reactions' | 'products') => {
    const format = formatList.find((x) => x.id === formatId)
    if (!format) return null
    const field = kind === 'reactions' ? 'reactionsOnce' : 'productsOnce'
    const on = Boolean(format[field])
    const count = filesIn(kind, formatId).length
    const [what, whats] =
      kind === 'reactions'
        ? format.kind === 'talking'
          ? ['hook', 'hooks']
          : ['clip of you', 'clips of you']
        : format.kind === 'greenscreen'
          ? ['video behind you', 'videos behind you']
          : ['product clip', 'product clips']
    return (
      <label className="toggle once-check">
        <input type="checkbox" checked={on} aria-label={`Use each ${what} once`} onChange={(e) => changeFormat(formatId, { [field]: e.target.checked || undefined })} />
        <span>
          <span className="label">Use each {what} once</span>
          {on ? (
            <span className="hint">
              Each goes in one video only - {count} {count === 1 ? what : whats}, {count} different video{count === 1 ? '' : 's'} at most.
            </span>
          ) : null}
        </span>
      </label>
    )
  }

  /** What came of adding clips: a problem, duplicates skipped, Add anyway. */
  const addNotes = (
    <>
      {problem ? <p className="error">{problem}</p> : null}
      {notice ? <p className="notice">{notice}</p> : null}
      {reuse && saving === null ? (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            const { target, files } = reuse
            setReuse(null)
            void add(target, files, true)
          }}
        >
          Add {reuse.files.length === 1 ? 'it' : `these ${reuse.files.length}`} anyway
        </button>
      ) : null}
    </>
  )

  const list = (kind: Kind, title: string, hint: string, formatId?: string, onAdd?: (files: File[]) => void, role?: SplitRole | 'face' | DmRole | 'none') => (
    <div className="group">
      <div className="bank-head">
        <span className="group-title">
          {formatId ? null : <Mark kind={kind === 'music' ? 'music' : 'clips'} />}
          {vary && kind === 'music' && !formatId ? <span className="vary-num">4</span> : null}
          {title} {formatId ? null : <span className="bank-count">{filesIn(kind, formatId, role).length}</span>}
        </span>
        {kind === 'music' ? (
          <div className="btn small picker">
            + Add
            <input
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.aac"
              multiple
              aria-label={`Add ${title.toLowerCase()}`}
              disabled={saving !== null}
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? [])
                e.target.value = ''
                if (picked.length > 0) void add('music', picked)
              }}
            />
          </div>
        ) : (
          <VideoPicker
            className="btn small"
            label={`Add ${title.toLowerCase()}`}
            onFiles={(files) => {
              setNoticeAt(formatId ? `${formatId}:${kind}${role ? `:${role}` : ''}` : null)
              if (onAdd) onAdd(files)
              else void add(formatId ? { format: formatId, as: kind as 'reactions' | 'products', ...(role && role !== 'none' ? { role } : {}) } : kind, files)
            }}
          >
            + Add
          </VideoPicker>
        )}
      </div>
      <p className="hint tip bank-hint">{hint}</p>
      {formatId && noticeAt === `${formatId}:${kind}${role ? `:${role}` : ''}` ? addNotes : null}
      {kind === 'music' && songFormats.length > 1 && bank && bank.music.length > 0 ? (
        <p className="hint tip">Tap a format under a song to use it there or not.</p>
      ) : null}
      {kind === 'music' && songless.length > 0 ? (
        <p className="hint warn-text">{songless.map((f) => f.name || formatLabel(f.kind)).join(', ')}: no song on - those videos will have no music.</p>
      ) : null}
      {formatId && (kind === 'reactions' || kind === 'products') && (role === undefined || (role === 'none' && kind === 'reactions')) ? onceBox(formatId, kind) : null}
      {formatId && kind === 'reactions' && formatList.find((x) => x.id === formatId)?.kind === 'reaction' ? zoomBox(formatId) : null}
      {kind === 'music' && bank && songs.length > 0 ? (
        <label className="field">
          <span className="label">From the music bank</span>
          <select
            value=""
            disabled={saving !== null}
            aria-label="Add a song from the music bank"
            onChange={(e) => {
              const song = songs.find((x) => x.id === e.target.value)
              if (song) void addFromBank(song)
            }}
          >
            <option value="">Pick a song…</option>
            {songs.map((song) => (
              <option key={song.id} value={song.id} disabled={bank.music.some((m) => m.fp && m.fp === song.fp)}>
                {song.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {/* Inside a format, its clips behind one row until he opens them. */}
      {formatId ? clipsToggle(`${formatId}:${kind}${role ? `:${role}` : ''}`, filesIn(kind, formatId, role)) : null}
      {bank && filesIn(kind, formatId, role).length > 0 && (!formatId || shownClips.has(`${formatId}:${kind}${role ? `:${role}` : ''}`)) ? (
        <ul className="bank-list">
          {filesIn(kind, formatId, role).map((file) => (
            <li key={file.id} className="bank-item">
              {kind === 'music' && bank ? (
                <>
                  <TrackPlayer file={file} />
                  <TrackName
                    name={file.name}
                    onRename={(name) => keep({ ...bank, music: bank.music.map((m) => (m.id === file.id ? { ...m, name } : m)) })}
                  />
                  {/* Its beat drop in this batch, for the formats synced to it (beatDrop.ts). */}
                  <button type="button" className="btn small" onClick={() => setDropFor(file)}>
                    {bank.beatDrops?.[file.id] ? `Drop ${Math.floor(bank.beatDrops[file.id] / 60)}:${(bank.beatDrops[file.id] % 60).toFixed(1).padStart(4, '0')}` : 'Set beat drop'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="bank-name watch"
                  onClick={() => setWatching({ file, note: madeNote(file, kind === 'reactions'), out: () => takeOut(kind, file, formatId) })}
                >
                  {file.name}
                </button>
              )}
              <span className="hint">{[file.seconds ? formatTime(file.seconds) : '', mb(file.size)].filter(Boolean).join(' · ')}</span>
              {/* Which formats this song is for (his ask, 2026-11-15: a song
                  for talking heads that doesn't fit reactions). */}
              {kind === 'music' && bank && songFormats.length > 1 ? (
                <span className="song-formats" role="group" aria-label={`Formats ${file.name} is for`}>
                  {songFormats.map((f) => {
                    const on = songsOf([file], f.id).length > 0
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`song-format${on ? ' on' : ''}`}
                        aria-pressed={on}
                        onClick={() =>
                          keep({ ...bank, music: bank.music.map((m) => (m.id === file.id ? withSongFormat(m, f.id, !on, songFormats.map((x) => x.id)) : m)) })
                        }
                      >
                        {on ? '✓' : '✕'} {f.name || formatLabel(f.kind)}
                      </button>
                    )
                  })}
                </span>
              ) : null}
              {kind === 'reactions' && madeWith(posts, campaign.id, file.name, true).rejected > 0 ? (
                <span className="hint rejected">{madeNote(file, true)}</span>
              ) : null}
              {formatId && (file.formats?.length ?? 0) > 1 ? <span className="hint">shared</span> : null}
              {/* DM: each recording's own sound on or off, at will (his ask, 2026-12-17). */}
              {formatId && bank && (kind === 'reactions' || kind === 'products') && formatList.find((x) => x.id === formatId)?.kind === 'dm'
                ? (() => {
                    const on = dmSoundOn(file, kind)
                    return (
                      <button
                        type="button"
                        className={`btn small sound-toggle${on ? ' on' : ''}`}
                        aria-pressed={on}
                        aria-label={`${file.name}: sound ${on ? 'on' : 'off'}`}
                        onClick={() => keep({ ...bank, [kind]: bank[kind].map((m) => (m.id === file.id ? { ...m, sound: !on } : m)) })}
                      >
                        {on ? '🔊 Sound' : '🔇 Muted'}
                      </button>
                    )
                  })()
                : null}
              <button type="button" className="btn small icon-btn" aria-label={`Take out ${file.name}`} onClick={() => takeOut(kind, file, formatId)}>
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )

  const makeLabel =
    makingHere.length > 0
      ? `Making ${Math.max(0, madeHereTotal - makingHere.length) + 1} of ${madeHereTotal}…`
      : topping
        ? 'Making…'
        : engineBusy
          ? 'The engine is making the next days'
          : running
            ? planned === 0
              ? `Paused · 0 a ${week ? 'week' : 'day'}`
              : `Running${onServer ? ' on the server' : ''} · ${rate}`
            : `Start · ${rate}`
  // How long the footage lasts at this many a day.
  const daysLeft = Number.isFinite(left) && planned > 0 ? daysToMake(bank!, left, today) : Infinity
  // While it grows: how it goes from here, and the first day the window is too small for it.
  const growthLine = bank && growth > 0 && perDay > 0 ? growthSummary(bank, today, (date, n) => batchTimesOn(place, campaign.id, date, n).length) : null

  // The status at the top (BatchStatus): what is being made now, where, and
  // each of the next days - in one place, before every setting.
  const where = onEngine ? 'engine' : onServer ? 'server' : 'phone'
  const workingHere = makingHere.find((j) => j.status === 'working') ?? null
  const makingNow =
    where === 'server'
      ? serverNow?.now
        ? { name: serverNow.now, progress: serverNow.progress ?? null }
        : null
      : where === 'phone' && workingHere
        ? { name: workingHere.name, progress: workingHere.progress }
        : null
  const waitingNow = where === 'server' ? (serverNow?.queued ?? 0) : where === 'phone' ? waitingHere : 0
  const failedNow = where === 'server' ? (serverNow?.failed ?? 0) : failed.filter((j) => j.campaignId === campaign.id).length
  const statusProblem = linkTrouble
    ? `Couldn't reach the server: ${linkTrouble} It tries again by itself.`
    : (serverRoom ?? (running && bank?.runProblem ? `The last days couldn't be made: ${bank.runProblem} It tries again by itself.` : null))
  const days = bank ? statusDays(bank, posts, where === 'phone' ? { jobs } : {}) : []
  const status = batchState({
    running,
    perDay: planned,
    per: week ? 'week' : 'day',
    where,
    problem: statusProblem,
    making: makingNow !== null || waitingNow > 0 || engineBusy || (where === 'phone' && topping),
    behind:
      where === 'phone' && waitingHere > 0 && !workingHere && busyWith
        ? `The phone is ${PHASE_LABEL[busyWith.phase]} in ${busyWith.name} first. Make now puts this batch next.`
        : null,
    failed: failedNow,
    heardAt: serverSeen ?? null,
    askedAt: onServer ? (lastServerStatus()?.askedAt ?? null) : null,
    days,
  })
  const showStatus = Boolean(bank) && (running || makingNow !== null || waitingNow > 0 || failedNow > 0 || statusProblem !== null || days.some((d) => d.ready > 0))

  // Checking a format's edited clips: a layer over the whole screen, one clip
  // at a time - the tab stays under it, so clips the Cutter server finishes
  // meanwhile still come in (DropIn keeps reading them).
  const checkingFormat = checking && bank ? formatList.find((f) => f.id === checking) : undefined
  const checkLayer =
    checkingFormat && bank ? (
      <DropCheck
        key={checkingFormat.id}
        format={checkingFormat}
        steps={formatBank(bank, checkingFormat).steps ?? []}
        campaign={campaign}
        getBank={() => bankRef.current}
        keep={keep}
        onFormat={(patch) => changeFormat(checkingFormat.id, patch)}
        startWith={checkFirst ?? undefined}
        onClose={() => {
          setChecking(null)
          setCheckFirst(null)
        }}
      />
    ) : null
  // One clip of a format to look at and change, ‹ › through the rest (ClipEditor.tsx, his ask 2026-11-15).
  const viewingFormat = viewing && bank ? formatList.find((f) => f.id === viewing) : undefined
  const viewLayer =
    viewingFormat && bank && !checkLayer ? (
      <ClipEditor
        key={viewingFormat.id}
        format={viewingFormat}
        steps={formatBank(bank, viewingFormat).steps ?? []}
        hooks={formatBank(bank, viewingFormat).reactions}
        startWith={viewFirst ?? undefined}
        getBank={() => bankRef.current}
        keep={keep}
        onCaptions={(clip) => {
          queueRecheck(viewingFormat.id, [clip])
          setCheckFirst(clip.file.id)
          setViewFirst(clip.file.id)
          setChecking(viewingFormat.id)
        }}
        onReplace={(file, clip) => dropInto(viewingFormat.id, [file], clip.place, clip.file)}
        names={campaign.brandWords ?? []}
        onClose={() => {
          setViewing(null)
          setViewFirst(null)
        }}
      />
    ) : null

  const scriptFormat = scriptChecking && bank && !checkLayer ? formatList.find((x) => x.id === scriptChecking) : undefined
  const scriptLayer =
    scriptFormat && bank ? (
      <ScriptCheck
        key={scriptFormat.id}
        format={scriptFormat}
        steps={formatBank(bank, scriptFormat).steps ?? []}
        getBank={() => bankRef.current}
        keep={keep}
        onCheckOne={(fileId) => {
          setScriptChecking(null)
          setCheckFirst(fileId)
          setChecking(scriptFormat.id)
        }}
        onClose={() => setScriptChecking(null)}
      />
    ) : null

  return (
    <>
    {checkLayer}
    {viewLayer}
    {scriptLayer}
    <section className={`screen batch${vary ? ' vary' : ''}`}>
      <div className="screen-head">
        <h1>{vary ? 'Variations' : 'Batch'}</h1>
      </div>
      {vary ? (
        <ol className="vary-steps" aria-label="How it works">
          <li>Add your hooks and what follows them (the bodies)</li>
          <li>Pick the headline look, headlines and music</li>
          <li>Make them: every hook once with every body - 9 hooks × 2 bodies = 18 videos, kept on this phone, never posted</li>
        </ol>
      ) : null}

      <div className="chooser">
        {/* The campaign as a card with its badge; the picker is the whole card. */}
        <label className="batch-hero">
          <BrandBadge campaign={campaign} />
          <span className="batch-hero-text">
            <span className="eyebrow">{vary ? 'Variations for' : 'Batch for'}</span>
            <span className="batch-hero-name">{campaign.name}</span>
            <span className="hint new-post-to" hidden={vary}>
              To {accounts.map(accountLabel).join(', ')}
              {random
                ? ' · around the clock'
                : times.length > 0
                  ? ` · at ${times.map(timeLabel).join(', ')}`
                  : ''}
            </span>
          </span>
          {choices.length > 1 ? <ChevronDown /> : null}
        <select
          className="batch-hero-select"
          aria-label="Campaign"
          value={campaign.id}
          onChange={(e) => {
            setCampaignId(e.target.value)
            remember(e.target.value, vary)
            setProblem(null)
            setOrdering(null)
            setOpenFormat(null)
          }}
        >
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        </label>
        {batchAngles.length > 1 && bank ? (
          <div className="seg chips" role="radiogroup" aria-label="Headline look">
            {batchAngles.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={a.id === angle.id}
                className={a.id === angle.id ? 'active' : ''}
                onClick={() => keep({ ...bank, angleId: a.id })}
              >
                {a.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {bank && showStatus && !vary ? (
        <BatchStatus
          state={status}
          where={where}
          days={days}
          making={makingNow}
          waiting={waitingNow}
          failed={failedNow}
          lastReady={lastReadyAt(posts, campaign.id)}
          heardAt={serverSeen ?? null}
          freeGB={onServer ? (lastServerStatus()?.freeGB ?? null) : null}
          sending={onServer ? sending : null}
          stop={running || stoppable || copiesDue > 0 ? { label: running || copiesDue > 0 ? 'Stop' : `Stop the ${waitingHere} waiting to be made`, busy: saving === 'Stopping…', run: stop } : null}
          stopAll={
            scheduledHere > 0 ? { label: `Stop and take out the ${scheduledHere} scheduled`, busy: saving === 'Stopping…', run: () => void stopEverything() } : null
          }
          makeNow={
            // On the phone, running, with nothing of it being made right now:
            // its videos waiting, days short, or a top-up that never ended.
            where === 'phone' && running && !workingHere && missing.length === 0 && (waitingHere > 0 || topping || days.some((d) => d.target > d.planned))
              ? { run: makeNow }
              : null
          }
        />
      ) : null}

      {bank && spentShown && bank.spent && !vary ? (
        <div className="callout batch-spent">
          <div>
            <div className="label">Time to film new ones</div>
            <div className="hint">
              All {bank.spent.videos} different videos from your last reactions and product showcases are made - the last one posts{' '}
              {dayLabel(bank.spent.through)}. They've been cleared out. Add new reactions and product showcases to make more; your headlines and
              music are kept.
            </div>
          </div>
        </div>
      ) : null}

      {bank ? (
        <>
          {onEngine ? (
            <>
              <div className="group">
                <div className="group-title">
                  <Mark kind="engine" />
                  On the engine
                </div>
                <p className="hint tip">
                  Made on the server - close the app once it says the batch is handed over. Each take gives several hooks, every video a little
                  different, never a near-copy. They wait in Posts: watch one, then Approve all.
                </p>
                <button type="button" className="linkbtn" onClick={() => keep(withFormats({ ...bank, layout: 'after' }))}>
                  Make them on this phone instead, in formats
                </button>
              </div>
              {list('reactions', 'Hooks - your face', 'Takes of 10-12 s; the engine cuts several hooks out of each.')}
              {list('products', 'Product clips', 'Shown after the hook.')}
            </>
          ) : (
            <div className="group batch-formats">
              <div className="bank-head">
                <span className="group-title">
                  <Mark kind="formats" />
                  {vary ? (
                    <>
                      <span className="vary-num">1</span> Hooks &amp; bodies
                    </>
                  ) : (
                    <>
                      Formats <span className="bank-count">{formatList.length}</span>
                    </>
                  )}
                </span>
                {engineUrl() && !vary ? (
                  <button type="button" className="linkbtn" onClick={() => keep({ ...bank, layout: 'engine' })}>
                    On the engine
                  </button>
                ) : null}
              </div>
              {vary ? (
                <p className="hint tip">Open a card to add its hooks (clips of you) and bodies (the product clips that follow). Another kind of video: + Add a format.</p>
              ) : (
                <p className="hint tip">
                  Every kind of video this account posts, in this one batch. They take turns in your {planned > 0 ? rate : 'videos'}, each from its own
                  clips - evenly at first, then more of the ones whose videos get more views. The headlines and music below are for all of them.
                </p>
              )}
              <ul className="format-cards">
                {formatList.map((f) => formatCard(f))}
              </ul>
              {vary ? null : howOften()}
              {choosingKind ? (
                <div className="format-kinds" role="group" aria-label="Kind of format">
                  {FORMAT_KINDS.map((k) => (
                    <button key={k.kind} type="button" className="format-kind" onClick={() => addFormat(k.kind)}>
                      <span className="row-name">{k.label}</span>
                      <span className="hint">{k.hint}</span>
                    </button>
                  ))}
                  <button type="button" className="linkbtn" onClick={() => setChoosingKind(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="btn small" onClick={() => setChoosingKind(true)}>
                  + Add a format
                </button>
              )}
            </div>
          )}
          {green || onEngine ? null : (
          <div className="group">
            <div className="group-title">
              <Mark kind="hook" />
              {vary ? (
                <>
                  <span className="vary-num">2</span> Headline look
                </>
              ) : (
                'Hook'
              )}
            </div>
            <HookLooks looks={shownLooks} withFormula stepped={stepped} onChange={saveLooks} />
          </div>
          )}
          {formulaOn ? (
            <div className="group">
              <p className="hint bank-hint tip">
                Two logos with a plus between them over the reaction, and under them an amount a day, one of your headlines, or nothing.
              </p>
              <div className="formula-logos">
                {(['left', 'right'] as const).map((side) => (
                  <label key={side} className="btn small formula-pick">
                    {formula[side] ? `${side === 'left' ? 'Left' : 'Right'}: ${formula[side]!.name}` : side === 'left' ? 'Left logo (e.g. Claude)' : 'Right logo (e.g. OpenArt)'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label={side === 'left' ? 'Left logo' : 'Right logo'}
                      disabled={saving !== null}
                      onChange={(e) => {
                        const picked = e.target.files?.[0]
                        e.target.value = ''
                        if (picked) void addLogo(side, picked)
                      }}
                    />
                  </label>
                ))}
              </div>
              {(['left', 'right'] as const).map((side) => {
                const file = formula[side]
                const given = side === 'left' ? formula.leftName : formula.rightName
                // Asked only when the file's name doesn't say what it is.
                if (!file || (logoName(file) && !given)) return null
                return (
                  <label key={`${side}-${file.id}`} className="field">
                    <span className="label">{side === 'left' ? 'The left logo is' : 'The right logo is'}</span>
                    <input
                      type="text"
                      className="find"
                      placeholder={side === 'left' ? 'e.g. Claude' : 'e.g. Lovable'}
                      defaultValue={given ?? ''}
                      aria-label={side === 'left' ? 'Left logo name' : 'Right logo name'}
                      onBlur={(e) => {
                        const name = e.target.value.trim() || undefined
                        if (name !== given) keep({ ...bank, formula: { ...formula, [side === 'left' ? 'leftName' : 'rightName']: name } })
                      }}
                    />
                    <span className="hint">{`"${file.name}" doesn't say - the captions use this.`}</span>
                  </label>
                )
              })}
              <div className="field">
                <span className="label">Under the logos</span>
                <div className="seg full" role="radiogroup" aria-label="Under the logos">
                  {(
                    [
                      { says: 'amount', label: 'Amount a day' },
                      { says: 'headlines', label: 'Headlines' },
                      { says: 'none', label: 'Nothing' },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.says}
                      type="button"
                      role="radio"
                      aria-checked={(formula.says ?? 'amount') === o.says}
                      className={(formula.says ?? 'amount') === o.says ? 'active' : ''}
                      onClick={() => keep({ ...bank, formula: { ...formula, says: o.says === 'amount' ? undefined : o.says } })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {formula.says === 'headlines' ? (
                  <span className="hint">Each video takes one of the headlines below, under the logos.</span>
                ) : formula.says === 'none' ? (
                  <span className="hint">Just the two pictures, no words.</span>
                ) : null}
              </div>
              {(formula.says ?? 'amount') === 'amount' ? (
              <div className="field">
                <span className="label">Amount a day</span>
                <div className="formula-range">
                  ${' '}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    aria-label="Lowest amount"
                    value={formula.min}
                    onChange={(e) => keep({ ...bank, formula: { ...formula, min: Math.max(0, Number(e.target.value) || 0) } })}
                  />
                  {' '}to ${' '}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    aria-label="Highest amount"
                    value={formula.max}
                    onChange={(e) => keep({ ...bank, formula: { ...formula, max: Math.max(0, Number(e.target.value) || 0) } })}
                  />
                </div>
                <span className="hint">Each video gets its own, any amount in between - like {formulaLine(formula, 'a')}, {formulaLine(formula, 'b')}, {formulaLine(formula, 'c')}.</span>
              </div>
              ) : null}
              {(formula.says ?? 'amount') === 'amount' ? (
                <FormulaEndings
                  endings={formula.endings ?? []}
                  before={formula.before ?? ''}
                  onSave={(endings) => keep({ ...bank, formula: { ...formula, endings: endings.length > 0 ? endings : undefined } })}
                  onBefore={(before) => keep({ ...bank, formula: { ...formula, before: before || undefined } })}
                />
              ) : null}
              <FormulaPreview
                left={formula.left}
                right={formula.right}
                line={formula.says === 'none' ? '' : formula.says === 'headlines' ? (bank.headlines[0] ?? '') : formulaLine(formula, 'preview')}
                plain={formula.says === 'headlines'}
                look={{ ...angle.headline, style: ONLY_HOOK_ELSE }}
                load={loadBankFile}
                fit={{ ...(formula.place ? { place: formula.place } : {}), ...(formula.logoScale ? { logoScale: formula.logoScale } : {}), ...(formula.textScale ? { textScale: formula.textScale } : {}), ...(formula.gap !== undefined ? { gap: formula.gap } : {}) }}
                onFit={(fit) => {
                  const { place: _p, logoScale: _l, textScale: _t, gap: _g, ...rest } = formula
                  void _p
                  void _l
                  void _t
                  void _g
                  keep({ ...bank, formula: { ...rest, ...fit } })
                }}
              />
            </div>
          ) : null}
          {headlinesOn ? (
          <div className="group">
            <div className="bank-head">
              <span className="group-title">
                <Mark kind="headlines" />
                {vary ? <span className="vary-num">3</span> : null}
                {formatList.length > 1 ? 'Headlines for every format' : 'Headlines'} <span className="bank-count">{bank.headlines.length}</span>
              </span>
            </div>
            {formatList.length > 1 ? (
              <p className="hint tip bank-hint">For the formats without headlines of their own - a format's own are on its card.</p>
            ) : null}
            <p className="hint tip bank-hint">
              {green
                ? 'Optional - none and the videos have no headline. One a line.'
                : onEngine
                  ? 'The words over the hook, one a line - Claude rewords them a little for each video.'
                  : 'Optional - one a line, paste them all in. None: the videos have no words on them.'}
            </p>
            <textarea
              className="post-caption bank-headlines"
              rows={Math.min(8, Math.max(3, bank.headlines.length + 1))}
              value={headlineText}
              aria-label="Headlines, one a line"
              placeholder={'POV: you finally found it\nwait for it…'}
              onChange={(e) => setHeadlineText(e.target.value)}
              onBlur={() => {
                const headlines = headlinesFrom(headlineText)
                setHeadlineText(headlines.join('\n'))
                keep({ ...bank, headlines })
              }}
            />
            {green ? (
              <HookLooks
                looks={shownLooks.some((l) => l.look !== 'formula') ? shownLooks.filter((l) => l.look !== 'formula') : [{ look: angle.headline.style, parts: 1 }]}
                withFormula={false}
                stepped={false}
                onChange={saveLooks}
              />
            ) : null}
          </div>
          ) : null}
          {green
            ? null
            : onEngine
              ? list('music', 'Songs', 'Each video gets the song this campaign used least, starting on its chorus.')
              : (
                <>
                  {list(
                    'music',
                    'Music',
                    anyTalking
                      ? 'The only sound in reactions; under your voice in talking heads. Green screen videos keep their own sound. With more than one, each video gets one in turn.'
                      : 'The only sound - the clips are muted. Green screen videos keep their own sound. With more than one, each video gets one in turn.',
                  )}
                </>
              )}
          {green || onEngine || vary ? null : <CopiesCard bank={bank} busy={saving !== null} onAdd={(files, count) => void addCopies(files, count)} onChange={changeCopies} />}
          {saving ? <p className="hint">{saving}</p> : null}
          {bankSize > 0 && !vary ? <p className="hint">The bank keeps {mb(bankSize)} on this phone.</p> : null}

          {vary ? (
            <>
              {variations?.make({ campaign, angle, bank, missing, jobs: jobs.filter((j) => j.campaignId === campaign.id), onRetry, onRemove })}
            </>
          ) : (
            <>
          <div className="group">
            <div className="group-title">
              <Mark kind="posting" />
              Posting
            </div>
            {profile && !vary ? <BatchAccounts key={campaign.id} profile={profile} campaignId={campaign.id} campaignName={campaign.name} onChanged={onPostingChanged} /> : null}
            {/* A number a day, or a number a week on the days he picks (his ask,
                2026-11-14: "make it so you can post X times per week and not per
                day. Also, make it so we can choose the days too"). */}
            <div className="field">
              <span className="label">How often</span>
              <div className="seg full" role="radiogroup" aria-label="How often">
                <button type="button" role="radio" aria-checked={!week} className={week ? '' : 'active'} onClick={() => setWeekly(false)}>
                  Every day
                </button>
                <button type="button" role="radio" aria-checked={Boolean(week)} className={week ? 'active' : ''} onClick={() => setWeekly(true)}>
                  Some days
                </button>
              </div>
            </div>
            {week && plan && weekWords ? (
              <div className="field week-field">
                {/* The days lit are exactly the days it posts on (his report,
                    2026-11-14: "pretty confusing to use"). */}
                <span className="label">Days it posts on</span>
                <div className="week-days" role="group" aria-label="Days it posts on">
                  {WEEK_ORDER.map((d) => {
                    const on = plan.days.includes(d)
                    return (
                      <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAY_WORDS[d]} className={on ? 'active' : ''} onClick={() => toggleDay(d)}>
                        <span>{WEEKDAY_NAMES[d]}</span>
                        <span className="week-day-mark" aria-hidden>
                          {on ? <CheckMark /> : null}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <span className="label">Videos on each of those days</span>
                <div className="stepper">
                  <button type="button" className="btn small icon-btn" aria-label="Fewer on each day" disabled={plan.each <= 0} onClick={() => setWeek({ each: plan.each - 1 })}>
                    <MinusIcon />
                  </button>
                  <span className="stepper-value" aria-label="Videos on each of those days">
                    {plan.each}
                  </span>
                  <button type="button" className="btn small icon-btn" aria-label="More on each day" disabled={plan.each >= MOST_A_DAY} onClick={() => setWeek({ each: plan.each + 1 })}>
                    <PlusIcon />
                  </button>
                </div>
                <div className={`week-summary${planned === 0 ? ' warn' : ''}`} aria-live="polite">
                  <span className="row-name">{weekWords.title}</span>
                  <span className="hint">{weekWords.line}</span>
                </div>
                <span className="hint tip">On the other days nothing from this batch goes out - your own videos post as usual.</span>
              </div>
            ) : (
              <>
            {bank.accountsPerDay ? (
              accountsPerDayField()
            ) : (
              <>
            <div className="field">
                <span className="label">Videos a day</span>
                <div className="stepper">
                  <button
                    type="button"
                    className="btn small icon-btn"
                    aria-label="Fewer a day"
                    disabled={perDay <= 0}
                    onClick={() => setPerDay(perDay - 1)}
                  >
                    <MinusIcon />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    className="stepper-value"
                    aria-label="Videos a day"
                    min={0}
                    value={perDayDraft ?? String(perDay)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setPerDayDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                    onBlur={() => {
                      // Applied once he has finished typing: applied on every
                      // keystroke, the "3" of "30" trimmed the week's posts
                      // (stopped in Postiz, remade) before the "0" arrived.
                      if (perDayDraft !== null && perDayDraft.trim() !== '') setPerDay(Number(perDayDraft))
                      setPerDayDraft(null)
                    }}
                  />
                  <button
                    type="button"
                    className="btn small icon-btn"
                    aria-label="More a day"
                    disabled={perDay >= MOST_A_DAY}
                    onClick={() => setPerDay(perDay + 1)}
                  >
                    <PlusIcon />
                  </button>
                </div>
                {perDay >= MOST_A_DAY ? (
                  <span className="hint">{MOST_A_DAY} a day is the most: Instagram takes at most 50 posts an account in any 24 hours, and refuses the rest.</span>
                ) : null}
                {perDay === 0 ? (
                  <span className="hint">Paused: nothing more goes out until you raise it. Your clips and what's left to make are kept.</span>
                ) : (
                  <span className={`hint${times.length < perDay ? ' warn-text' : ''}`}>
                    {times.length < perDay
                      ? `The day only fits ${times.length} more today. `
                      : ''}
                    {random
                      ? `Spread over the whole day, different times each day - today ${times.map(timeLabel).join(', ')}.`
                      : times.length > place.times.length
                        ? `At your times and more spread over the rest of the day - today ${times.map(timeLabel).join(', ')}.`
                        : `At ${times.map(timeLabel).join(', ')}.`}
                  </span>
                )}
                {running ? <span className="hint tip">Change it any time - the days ahead follow at once, up or down.</span> : null}
              </div>
              {accounts.length >= 2 && perDay > 0 ? (
                <button type="button" className="linkbtn each-account-on" onClick={() => setEach(Object.fromEntries(accounts.map((acc) => [acc.id, perDay])))}>
                  A different number for each account
                </button>
              ) : null}
              </>
            )}
              <div className="field">
                <span className="label">More each day</span>
                <div className="stepper">
                  <button type="button" className="btn small icon-btn" aria-label="Less more each day" disabled={growth <= 0} onClick={() => setGrowth(growth - 1)}>
                    <MinusIcon />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    className="stepper-value"
                    aria-label="More each day"
                    min={0}
                    max={MAX_GROWTH}
                    value={growthDraft ?? String(growth)}
                    disabled={perDay === 0}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setGrowthDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                    onBlur={() => {
                      // Like Videos a day: applied once he has finished typing.
                      if (growthDraft !== null && growthDraft.trim() !== '') setGrowth(Number(growthDraft))
                      setGrowthDraft(null)
                    }}
                  />
                  <button
                    type="button"
                    className="btn small icon-btn"
                    aria-label="More each day"
                    disabled={growth >= MAX_GROWTH || perDay === 0}
                    onClick={() => setGrowth(growth + 1)}
                  >
                    <PlusIcon />
                  </button>
                </div>
                {growthLine ? (
                  <span className={`hint${growthLine.tight ? ' warn-text' : ''}`}>{growthLine.text}</span>
                ) : (
                  <span className="hint tip">0: the same number every day. +1: one more video each day than the day before.</span>
                )}
              </div>
              </>
            )}
          </div>

          {/* A problem always here; what came of an Add under the list it was tapped on. */}
          {noticeAt ? (problem ? <p className="error">{problem}</p> : null) : addNotes}

          <WhenChanged signal={weakKey} run={dropWeak} />
          <WhenDue due={trimNow} signal={`${perDay}|${over.join(',')}`} run={() => bankRef.current && runTrim(bankRef.current)} />
          <WhenDue due={dueNow} signal={signal} run={() => bankRef.current && runTopUp(bankRef.current)} />
          {/* Mixes already made hold Start back: Start anyway, in red, makes
              them again for this batch. */}
          {!running && Number.isFinite(left) && left < different ? (
            <>
              <div className="batch-start-row">
                <button type="button" className="btn primary batch-make" disabled={!canStart || busyMaking} onClick={start}>
                  {makeLabel}
                </button>
                <button type="button" className="btn batch-make batch-anyway" disabled={!canStart || busyMaking} onClick={startAnyway}>
                  Start anyway
                </button>
              </div>
              <p className="hint">
                {left === 0
                  ? `Every one of these ${different.toLocaleString('en-US')} mixes was made before, so Start makes none.`
                  : `${(different - left).toLocaleString('en-US')} of these ${different.toLocaleString('en-US')} mixes were made before, so Start makes only the other ${left.toLocaleString('en-US')}.`}{' '}
                Start anyway makes them again.
              </p>
            </>
          ) : (
            <button type="button" className="btn primary batch-make" disabled={!canStart || busyMaking} onClick={start}>
              {makeLabel}
            </button>
          )}
          {running ? null : (
            <p className="hint new-post-to batch-span">
              Makes the next {AHEAD_DAYS} days now, then keeps going on its own {onServer ? 'on the server, day and night' : 'whenever the app is open'}
              {onEngine ? '' : ', until every different video is made'}.
            </p>
          )}
          {outAhead > 0 ? (
            <div className="actions-row">
              <button type="button" className="btn small" disabled={engineBusy || saving !== null} onClick={runStartOver}>
                Start over
              </button>
            </div>
          ) : null}
          {onEngine && engineState ? (
            <div className="batch-progress">
              <div className={`label${engineState.status === 'failed' ? ' warn-text' : ''}`}>
                {engineState.status === 'done'
                  ? `The engine sent ${engineState.sent} of ${engineState.total} to Posts`
                  : engineState.status === 'failed' || engineState.status === 'stopped'
                    ? `The engine stopped at ${engineState.sent} of ${engineState.total}`
                    : `The engine is making ${engineState.total} · ${engineState.sent} sent`}
              </div>
              <div className="bar">
                <div style={{ width: `${Math.round((engineState.sent / Math.max(1, engineState.total)) * 100)}%` }} />
              </div>
              {engineState.error ? <p className="hint warn-text">{engineState.error}</p> : null}
              {engineState.skipped > 0 ? (
                <p className="hint">{engineState.skipped} couldn't be made different enough from what already went out - film new hooks.</p>
              ) : null}
              {engineBusy ? (
                <button
                  type="button"
                  className="linkbtn"
                  onClick={() => {
                    void stopEngineJob(engineState.id)
                      .then(() => setEngineState({ ...engineState, status: 'stopped' }))
                      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
                  }}
                >
                  Stop after the video it's on
                </button>
              ) : (engineState.status === 'failed' || engineState.status === 'stopped') && engineState.sent < engineState.total ? (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setProblem(null)
                    void carryOnEngineJob(engineState.id)
                      .then((job) => {
                        if (bank) keep({ ...bank, engineJob: job.id })
                        setEngineState(job)
                      })
                      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
                  }}
                >
                  Carry on - make the other {engineState.total - engineState.sent}
                </button>
              ) : null}
            </div>
          ) : null}
          <p className="hint new-post-to">
            {missing.length > 0
              ? `Add ${missing.join(', ')} first.`
              : !green && bank.music.length === 0
                ? 'No music yet, so the videos will be silent.'
                : onEngine
                  ? 'Keep the app open while new clips go up to the engine; after that it makes the videos with the app closed. Each waits for your approval in Posts.'
                  : onServer
                    ? 'Keep the app open while new clips go up to the server; after that it makes the videos with the app closed. Each waits for your approval in Posts.'
                    : `Keep the app open with the screen on while they're made - about half a minute each. Each waits for your approval in Posts, and you get one notification when they're all ready.`}
          </p>

          {failed.length > 0 ? (
            <div className="batch-failed">
              <div className="label warn-text">
                {failed.length} couldn't be made
              </div>
              <ul className="bank-list">
                {failed.map((job) => (
                  <li key={job.id} className="bank-item failed">
                    <span className="bank-text">
                      <span className="bank-name">{job.name}</span>
                      <span className="hint">{job.error ?? 'Failed'}</span>
                    </span>
                    <button type="button" className="btn small" onClick={() => onRetry(job.id)}>
                      Try again
                    </button>
                    <button type="button" className="linkbtn" onClick={() => onRemove(job.id)}>
                      Skip
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {!onEngine && different > 0 ? (
            <div className="batch-variations">
              <div className="label">
                {`${different.toLocaleString('en-US')} variation${different === 1 ? '' : 's'}`}
              </div>
              <div className="hint">{variationParts(bank).join(' × ')}</div>
              {Number.isFinite(left) ? (
                <div className={`hint batch-left${planned > 0 && daysLeft <= AHEAD_DAYS ? ' warn-text' : ''}`}>
                  {left === different ? 'None made yet' : `${left.toLocaleString('en-US')} still to make`}
                  {planned > 0 ? ` - ${daysLeft} day${daysLeft === 1 ? '' : 's'} at ${rate}${growth > 0 ? `, +${growth} each day` : ''}.` : '.'}
                  {planned > 0 && daysLeft <= AHEAD_DAYS ? ' After them, film new reactions and product showcases.' : ''}
                </div>
              ) : null}
            </div>
          ) : null}
            </>
          )}
          {vary ? null : <p className="hint new-post-to">For {labelOf(campaign, angle)}</p>}
        </>
      ) : null}
      {watching ? <ClipViewer file={watching.file} note={watching.note} onClose={() => setWatching(null)} onTakeOut={watching.out} /> : null}
      {dropFor && bank ? (
        <BeatDropPicker
          file={dropFor}
          drop={bank.beatDrops?.[dropFor.id] ?? null}
          onClose={() => setDropFor(null)}
          onSave={(drop) => {
            const latest = bankRef.current ?? bank
            const { [dropFor.id]: _was, ...rest } = latest.beatDrops ?? {}
            const beatDrops = drop === null ? rest : { ...rest, [dropFor.id]: drop }
            keep({ ...latest, beatDrops: Object.keys(beatDrops).length > 0 ? beatDrops : undefined })
          }}
        />
      ) : null}
    </section>
    </>
  )
}

/** A format's videos synced to their song's beat drop (beatDrop.ts): the
 *  switch from him to the product lands on the drop marked on the song. */
function SyncDropRow({ format, marked, songs, onChange }: { format: BatchFormat; marked: number; songs: number; onChange: (on: boolean) => void }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <span className="row-name">Switch on the beat drop</span>
        <span className="row-line">
          {format.syncDrop
            ? marked > 0
              ? `On: the switch to the product lands on the drop - ${marked} of ${songs} song${songs === 1 ? '' : 's'} marked. Songs without one start from the beginning.`
              : 'On - mark the drop on a song: Music, Set beat drop.'
            : 'Off: the song from its start.'}
        </span>
      </div>
      <input type="checkbox" className="switch" checked={Boolean(format.syncDrop)} aria-label="Switch on the beat drop" onChange={(e) => onChange(e.target.checked)} />
    </div>
  )
}

/** A format's own headlines, one a line (his ask, 2026-11-21: "headline for
 *  format number two and headline for format number one ... so that it's all
 *  separated"). Empty: it takes the batch's headlines, shared with every
 *  format without its own. Kept when he leaves the box. */
function FormatHeadlines({ format, shared, onSave }: { format: BatchFormat; shared: number; onSave: (headlines: string[] | undefined) => void }) {
  const [text, setText] = useState((format.headlines ?? []).join('\n'))
  const own = format.headlines?.length ?? 0
  return (
    <div className="field format-headlines">
      <span className="row-name">
        Its own headlines <span className="bank-count">{own}</span>
      </span>
      <span className="hint">
        {own > 0
          ? 'Only this format uses these - one per video, in turn.'
          : shared > 0
            ? `None yet: it uses the ${shared} headline${shared === 1 ? '' : 's'} for every format, below. Type some here and only these go on its videos.`
            : 'One a line - only this format uses them.'}
      </span>
      <textarea
        className="post-caption bank-headlines"
        rows={Math.min(8, Math.max(3, own + 1))}
        value={text}
        aria-label={`${format.name}: its own headlines, one a line`}
        placeholder={'POV: you finally found it\nwait for it…'}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const headlines = headlinesFrom(text)
          setText(headlines.join('\n'))
          onSave(headlines.length > 0 ? headlines : undefined)
        }}
      />
    </div>
  )
}

const LOOK_LABEL: Record<BatchLook, string> = { box: 'White box', outline: 'Outline', snap: 'Snapchat', formula: 'Claude + X' }

/** The hooks a batch's videos take turns between: tap to add one or take it
 *  out - one always stays. With more than one, each gets a share, even until
 *  he taps + or − on one. */
function HookLooks({
  looks,
  withFormula,
  stepped,
  onChange,
}: {
  looks: LookShare[]
  withFormula: boolean
  stepped: boolean
  onChange: (looks: LookShare[]) => void
}) {
  const choices = BATCH_LOOKS.filter((look) => withFormula || look !== 'formula')
  const partsOf = (look: BatchLook) => looks.find((l) => l.look === look)?.parts
  const all = looks.reduce((n, l) => n + l.parts, 0)
  const change = (look: BatchLook, parts: number | null) => {
    const next = choices.flatMap((c) => {
      const kept = c === look ? parts : (partsOf(c) ?? null)
      return kept === null ? [] : [{ look: c, parts: kept }]
    })
    if (next.length > 0) onChange(next)
  }
  const headlineLooks = looks.filter((l) => l.look !== 'formula').length
  return (
    <>
      <div className="seg full headline-look" role="group" aria-label="Hook looks">
        {choices.map((look) => {
          const on = partsOf(look) !== undefined
          return (
            <button key={look} type="button" role="checkbox" aria-checked={on} className={on ? 'active' : ''} onClick={() => change(look, on ? null : 1)}>
              {LOOK_LABEL[look]}
            </button>
          )
        })}
      </div>
      {looks.length > 1 ? (
        <ul className="look-shares">
          {looks.map(({ look, parts }) => (
            <li key={look} className="look-share">
              <span className="look-share-name">{LOOK_LABEL[look]}</span>
              <button type="button" className="btn small icon-btn" aria-label={`Less ${LOOK_LABEL[look]}`} disabled={parts <= 1} onClick={() => change(look, parts - 1)}>
                <MinusIcon />
              </button>
              <span className="look-share-pct">{Math.round((parts / all) * 100)}%</span>
              <button type="button" className="btn small icon-btn" aria-label={`More ${LOOK_LABEL[look]}`} disabled={parts >= 9} onClick={() => change(look, parts + 1)}>
                <PlusIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="hint tip bank-hint">
        {looks.length > 1
          ? `The videos take turns in these shares${headlineLooks > 1 ? ', the same headlines in each look' : ''}.`
          : 'Tap more than one and the videos take turns between them.'}
        {stepped || looks.some((l) => l.look === 'formula') ? ' Step names and Claude + X are always in Outline - Snapchat is only for the hook.' : ''}
      </p>
    </>
  )
}

/** A DM format's call to action, saved when he leaves the box. */
function DmCta({ value, onSave }: { value: string; onSave: (cta: string) => void }) {
  const [cta, setCta] = useState(value)
  return (
    <label className="field">
      <span className="label">Call to action at the end</span>
      <input type="text" value={cta} maxLength={120} aria-label="Call to action" onChange={(e) => setCta(e.target.value)} onBlur={() => onSave(cta.trim())} />
      <span className="hint">Over you at the end. Empty: none.</span>
    </label>
  )
}
