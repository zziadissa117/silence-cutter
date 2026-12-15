// A batch that keeps going: he picks how many videos a day and taps Start
// once ("remove the days, just keep videos a day and it will keep going until
// there aren't any more"). The next AHEAD_DAYS days are made straight away;
// every time the Cutter is opened after that, the days still missing are made
// - each day filled up to his number, one already holding some topped up -
// until every different video his footage can make has been made, or he
// stops it. Changing the number works at once, both ways: raising it tops up
// the days already made, lowering it takes the extra videos back out of them
// (never one already posted), and 0 pauses it.
//
// Each day counts what this batch has put on it (BatchBank.filled), kept on
// this phone with the bank: a top-up never waits on the server, and a day is
// never made twice. Batch banks stay on the phone that has the footage, so
// his friend's phone never tops up the same campaign.

import {
  DEFAULT_FORMULA,
  LEAD_MINUTES,
  addDays,
  dayLabel,
  combos,
  formulaLine,
  formulaText,
  headlinesToMix,
  hookOf,
  mixFrom,
  pickBatch,
  formatBank,
  spend,
  talksIn,
  turnsFor,
  withFormats,
  looksToMix,
  formulaAmounts,
  hasFormula,
  mixPrefixes,
  todayHere,
  unmake,
  usesSteps,
  recastPicks,
  recipeOf,
  stylesOf,
  weekdayOf,
  weekOn,
  weekShare,
  weekCount,
  type BankFile,
  type BatchBank,
  type BatchFormat,
  type CopySource,
  type BatchLook,
  type BatchPick,
  type BatchSlot,
  type RecastFrom,
} from './batch'
import { engineJob, makeOnEngine, saveEngineSeries, sendFootage, stopEngineJob } from './engine'
import { DEFAULT_CORNER } from './greenScreenRender'
import { moneyLine, type SplitLook } from './splitScreen'
import type { CountdownLook } from './countdown'
import type { Job } from './jobs'
import { NO_POSTING, type Campaign, type HeadlineStyle } from './look'
import { batchTimesOn, listPosts, stackTimesOn, stoppable, stopPostsNow, takenTimes, type CampaignPlace, type ServerPost } from './posting'
import { loadBankFile, type JobBatch } from './store'
import { SERVER_MODE, serverConnected } from './serverFlag'
import { planTrial, trialBatch, trialMissing, type TrialLook } from './trialLoop'

/** How many days are kept made ahead, today with them. Was a week, for a
 *  phone opened now and then; the Cutter server makes them day and night, and
 *  a week ahead was only more to hold (2026-10-27: "you don't need to create
 *  the videos for next month"). A batch video goes into Postiz only half a
 *  day before its time (postiz/index.ts BATCH_LEAD_MS), however early made. */
export const AHEAD_DAYS = 3

/** One batch video, as BatchView and the top-ups hand it to be made. */
export interface BatchVideo {
  reaction: BankFile
  product: BankFile
  music: BankFile | null
  headline: string
  /** The "Claude + X" hook, when the bank uses it: the headline above is then
   *  what it says in words, for the caption. */
  formula?: { left: BankFile | null; right: BankFile | null; line: string; plain?: boolean }
  /** Green screen: the product behind him, him cut out in this corner. */
  greenScreen?: { side: 'left' | 'right'; sizePct: number }
  /** Split screen (splitScreen.ts): `steps` are the match, the computer clip
   *  and the product; these are its lines and its amount. */
  split?: SplitLook
  /** 3-2-1 (countdown.ts): `steps` are the face take and the screen
   *  recording; the steps' words and the call to action. */
  countdown?: CountdownLook
  /** DM (dmHook.ts): `steps` are the chat, the screen recording, a take of
   *  him watching and maybe the end; the call to action. */
  dm?: { cta: string }
  /** Two of you: the right take that goes with this left one. */
  twin?: { right: BankFile; screen?: BankFile }
  /** The product showcase in steps: one clip each, in order, with the
   *  step's name (its words over the clip, batch.stepTitle). */
  steps?: { file: BankFile; name?: string }[]
  /** The headline look it was mixed with, when the batch takes turns
   *  between several (batch.styleFor has the last word when it is made). */
  headlineStyle?: HeadlineStyle
  /** A talking batch: the reaction keeps his voice (BatchBank.voice). */
  voice?: boolean
  /** A Trial loop's video (trialLoop.ts): the words' look and place, and the
   *  brightness. `reaction` is the clean clip (and `product` too), `music`
   *  the viral reel's sound. */
  trial?: TrialLook
  /** One video, new songs: `reaction` (and `product`) is the video, `music`
   *  the song it gets (songSwap.ts). */
  copy?: { sourceId: string; talks: boolean }
  batch: JobBatch
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Whole days from `from` to `to` (dates, YYYY-MM-DD). */
function daysFrom(from: string, to: string): number {
  const day = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000
  return Math.round(day(to) - day(from))
}

/** The most videos a day a batch makes. Instagram takes at most 50 posts an
 *  account in any 24 hours from an app (Postiz) and refuses the rest, and
 *  every video goes to every account of its campaign; 48 keeps a day's even
 *  times under it. His words (2026-10-26): "50 on both accounts ... and that's
 *  it". Growth used to have no most ("it's just +1, +1, +1 - there's no
 *  limit") - past 50 a day the posts were only refused. */
export const MOST_A_DAY = 48

/** How many videos a day the batch makes on `date`: his number, or - while it
 *  grows - his number for `growthFrom` and `growth` more on each day after,
 *  up to MOST_A_DAY. */
export function perDayOn(bank: Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom' | 'most' | 'week'>, date: string): number {
  // A Trial loop's accounts' daily trial limit, as Instagram showed it.
  const most = Math.min(MOST_A_DAY, bank.most && bank.most > 0 ? bank.most : MOST_A_DAY)
  // A number a week: its share on this day of the week, nothing on the others.
  const week = weekOn(bank)
  if (week) return Math.min(most, weekShare(week, weekdayOf(date)))
  // 0 is paused, growing or not.
  if (!bank.growth || !bank.growthFrom || bank.perDay === 0) return Math.min(most, bank.perDay)
  return Math.min(most, Math.max(0, bank.perDay + bank.growth * Math.max(0, daysFrom(bank.growthFrom, date))))
}

/** The bank with `n` a day from `today` on - his number now, the growth (if
 *  any) going on from it. */
export function withPerDay<T extends Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom'>>(bank: T, n: number, today: string): T {
  return { ...bank, perDay: n, ...(bank.growth ? { growthFrom: today } : {}) }
}

/** The bank growing by `growth` a day from today's number (0: the same every day). */
export function withGrowth<T extends Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom'>>(bank: T, growth: number, today: string): T {
  const now = perDayOn(bank, today)
  return growth > 0 ? { ...bank, perDay: now, growth, growthFrom: today } : { ...bank, perDay: now, growth: undefined, growthFrom: undefined }
}

/** How many days `left` videos last from `today` at the batch's numbers. */
export function daysToMake(bank: Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom' | 'week'>, left: number, today: string): number {
  let still = left
  let days = 0
  const week = weekOn(bank)
  while (still > 0) {
    const n = perDayOn(bank, addDays(today, days))
    // A day of the week it doesn't post on is passed by.
    if (n <= 0 && week && weekCount(week) > 0 && days <= 3650) {
      days++
      continue
    }
    if (n <= 0 || days > 3650) return Infinity
    still -= n
    days++
  }
  return days
}

/** While a batch grows each day, in words: today, tomorrow and a week on,
 *  and the first day (in the next two months) the posting window (`fits`:
 *  how many a day it holds) is too small for it. */
export function growthSummary(
  bank: Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom'>,
  today: string,
  fits: (date: string, wanted: number) => number,
): { text: string; tight: boolean } {
  const on = (d: number) => perDayOn(bank, addDays(today, d))
  let tight: { day: number; holds: number } | null = null
  for (let d = 0; d <= 60 && tight === null; d++) {
    const holds = fits(addDays(today, d), on(d))
    if (holds < on(d)) tight = { day: d, holds }
  }
  const text = [
    `Today ${on(0)}, tomorrow ${on(1)}, in a week ${on(7)}.`,
    tight ? ` From ${tight.day === 0 ? 'today' : dayLabel(addDays(today, tight.day))} the day only fits ${tight.holds} a day.` : '',
  ].join('')
  return { text, tight: tight !== null }
}

/** How many videos the batch has put on `date`. A day made before days were
 *  counted holds what the batch that made it made a day. */
export function filledOn(bank: Pick<BatchBank, 'filled' | 'madeThrough' | 'lastPerDay' | 'perDay'>, date: string): number {
  const counted = bank.filled?.[date]
  if (counted !== undefined) return counted
  return bank.madeThrough && date <= bank.madeThrough ? (bank.lastPerDay ?? bank.perDay) : 0
}

/** Where the batch's next videos go: every day from today through
 *  AHEAD_DAYS, up to his number a day - today only at times an hour or more
 *  away. An empty day takes the campaign's own batch times; one already
 *  holding some - or today, its first times gone by - takes more, clear of
 *  the times it has (`taken`). */
export function runSlots({
  bank,
  place,
  campaignId,
  taken = () => [],
  disliked = () => 0,
  now = new Date(),
}: {
  bank: Pick<BatchBank, 'perDay' | 'filled' | 'madeThrough' | 'lastPerDay' | 'growth' | 'growthFrom' | 'most'>
  place: CampaignPlace
  campaignId: string
  taken?: (date: string) => readonly string[]
  /** Videos of the day he turned down in To approve: made again (dislikedBy). */
  disliked?: (date: string) => number
  now?: Date
}): BatchSlot[] {
  const today = todayHere(now)
  const soonest = now.getHours() * 60 + now.getMinutes() + LEAD_MINUTES
  const slots: BatchSlot[] = []
  for (let d = 0; d < AHEAD_DAYS; d++) {
    const date = addDays(today, d)
    // The day's count holds every video made for it; the ones he turned
    // down are made again, a different mix each (his ask, 2026-11-01).
    const have = Math.max(0, filledOn(bank, date) - disliked(date))
    const wanted = perDayOn(bank, date)
    const need = wanted - have
    if (need <= 0) continue
    const ahead = (t: string) => date !== today || minutes(t) >= soonest
    const times = have === 0 ? batchTimesOn(place, campaignId, date, wanted).filter(ahead).slice(0, need) : []
    // The rest clear of the times the day holds, spread over what is left of it.
    if (times.length < need) times.push(...stackTimesOn(place, campaignId, date, need - times.length, [...taken(date), ...times], ahead))
    for (const time of times.sort()) slots.push({ date, time })
  }
  return slots
}

/** What the batch's videos are still missing to be made: a reaction, a
 *  product clip (or one for every step), or both logos. A headline is not
 *  needed: without one the videos have no words on them. */
export function missingFor(bank: BatchBank): string[] {
  if (bank.layout === 'trial') return trialMissing(bank)
  // Two of you: a pair is all a video needs.
  if (bank.twin) return bank.twin.pairs.length > 0 ? [] : ['a left take and a right take']
  // Formats: missing only when not one of them can make a video - then what
  // the first one waiting is missing, by its name.
  const formats = liveFormats(bank)
  if (formats.length > 0) {
    const each = formats.map((f) => ({ f, missing: missingFor(formatBank(withFormats(bank), f)).map((m) => (m === 'a reaction' ? 'a clip of you' : m)) }))
    if (each.some((e) => e.missing.length === 0)) return []
    return each[0].missing.map((m) => (formats.length > 1 ? `${m} in ${each[0].f.name}` : m))
  }
  const all = withFormats(bank).formats ?? []
  if (all.length > 0) return [all.every((f) => f.paused) ? 'a format that is not paused' : 'a clip of you in one of the formats']
  const green = bank.layout === 'greenscreen'
  const onEngine = bank.layout === 'engine'
  const formula = !green && !onEngine && hasFormula(bank)
  return [
    bank.reactions.length === 0 ? 'a reaction' : '',
    ...(usesSteps(bank)
      ? bank.steps!.filter((s) => s.files.length === 0).map((s) => `a clip for ${s.name}`)
      : [bank.products.length === 0 ? (green ? 'a background video' : 'a product showcase') : '']),
    formula && (!bank.formula?.left || !bank.formula?.right) ? 'both logos' : '',
  ].filter(Boolean)
}

/** How many different videos are left to make, and of how many - Infinity
 *  when there are too many to count. */
export function leftToMake(bank: BatchBank): { total: number; left: number } {
  // A Trial loop never runs out: every way made, it starts over.
  if (bank.layout === 'trial') return { total: Infinity, left: Infinity }
  if (withFormats(bank).formats?.length) {
    let total = 0
    let left = 0
    const b = withFormats(bank)
    for (const sub of liveFormats(b).map((f) => formatBank(b, f))) {
      const c = combos({ ...mixFrom(sub, headlinesToMix(sub)), made: madeOf(sub, bank.made) })
      total += c.total
      left += c.left
    }
    return { total, left }
  }
  return combos(mixFrom(bank, headlinesToMix(bank)))
}

/** What the bank's different videos multiply out of, the way leftToMake
 *  counts them: "3 reactions × 4 product showcases × 5 headlines × 3
 *  headline looks". Songs and looks only when there is more than one. */
export function variationParts(bank: BatchBank): string[] {
  // Formats: each its own line - "Reaction: 3 reactions × 4 product showcases".
  if (withFormats(bank).formats?.length) {
    const b = withFormats(bank)
    const each = liveFormats(b).map((format) => ({ format, sub: formatBank(b, format) }))
    if (each.length === 1) return variationParts(each[0].sub)
    return each.map(({ format, sub }) => `${format.name}: ${variationParts(sub).join(' × ')}`)
  }
  if (bank.layout === 'trial') {
    const sources = bank.trial?.sources.filter((s) => !s.stopped) ?? []
    const talking = sources.filter((s) => s.talk).length
    return [
      ...(sources.length > talking ? [`${sources.length - talking} viral reel${sources.length - talking === 1 ? '' : 's'}`, 'their words moved or reworded'] : []),
      ...(talking > 0 ? [`${talking} talking clip${talking === 1 ? '' : 's'}`, 'a new headline and song each'] : []),
      'a touch brighter or darker',
    ]
  }
  const green = bank.layout === 'greenscreen'
  const headlines = green || hookOf(bank) !== 'formula' ? bank.headlines : []
  const looks = looksToMix(mixFrom(bank, headlines))
  const styles = looks.filter((l) => l.look !== 'formula').length
  const amounts = looks.some((l) => l.look === 'formula') ? formulaAmounts(bank.formula ?? DEFAULT_FORMULA).length : 0
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`
  // Claude + X taking turns: its amounts are hooks next to the headlines.
  const hooks = amounts
    ? [
        `${n(styles * headlines.length + amounts, 'hook')} (${[
          styles ? `${n(headlines.length, 'headline')}${styles > 1 ? ` in ${styles} looks` : ''}` : '',
          `${n(amounts, 'Claude + X amount')}`,
        ]
          .filter(Boolean)
          .join(' + ')})`,
      ]
    : [...(headlines.length > 0 ? [n(headlines.length, 'headline')] : []), ...(styles > 1 ? [n(styles, 'headline look')] : [])]
  // A list whose clips each go in one video only says so.
  const once = (on: boolean | undefined) => (on ? ' (each once)' : '')
  return [
    n(bank.reactions.length, 'reaction') + once(bank.reactionsOnce),
    ...(usesSteps(bank)
      ? bank.steps!.map((step) => `${n(step.files.length, 'clip')} for ${step.name}${once(step.once)}`)
      : [n(bank.products.length, green ? 'background video' : 'product showcase') + once(bank.productsOnce)]),
    ...(!green && bank.music.length > 1 ? [n(bank.music.length, 'song')] : []),
    ...hooks,
  ]
}

/** Counts `slots` into the bank's days, forgetting days gone by. Days made
 *  before days were counted keep their count from `lastPerDay`, left as it
 *  was. */
function fill(bank: BatchBank, slots: readonly BatchSlot[], now: Date): BatchBank {
  const today = todayHere(now)
  const filled: Record<string, number> = {}
  for (const [date, n] of Object.entries(bank.filled ?? {})) if (date >= today) filled[date] = n
  for (const slot of slots) filled[slot.date] = filledOn({ ...bank, filled }, slot.date) + 1
  const last = slots.reduce((max, s) => (s.date > max ? s.date : max), bank.madeThrough ?? '')
  return { ...bank, filled, madeThrough: last || undefined }
}

/** The batch's next videos, for `slots` (runSlots), mixed from the bank, and
 *  the bank after them. Never more than the different videos left; when that
 *  was the last of them, the footage goes (batch.spend) and the batch stops.
 *  On the engine it only counts the days - the engine does its own mixing. */
/** One batch video from a pick, for its day and time. */
export function videoOf(
  bank: BatchBank,
  pick: BatchPick,
  slot: BatchSlot,
  { id, seed, size, ending, format }: { id: string; seed: string; size: number; ending: boolean; format?: string },
): BatchVideo {
  const green = bank.layout === 'greenscreen'
  const formulaOnly = !green && hookOf(bank) === 'formula'
  const formula = !green && hasFormula(bank) ? (bank.formula ?? DEFAULT_FORMULA) : undefined
  const byId = (list: BankFile[], fileId: string | null) => list.find((f) => f.id === fileId) ?? null
  const steps = pick.steps && bank.steps ? pick.steps.map((fileId, s) => ({ file: byId(bank.steps![s].files, fileId)!, name: bank.steps![s].name })) : undefined
  // Claude + X: every video, or those it takes turns on - at their amount.
  const onFormula = formula && (formulaOnly || pick.look === 'formula') ? formula : undefined
  // Under the logos: the amount, one of his headlines, or nothing.
  const says = onFormula?.says ?? 'amount'
  const line = !onFormula ? '' : says === 'headlines' ? pick.headline : says === 'none' ? '' : formulaLine(onFormula, seed, pick.amount)
  // Its look, always - the one it was mixed with, or the bank's one look -
  // so how each look does can be told, and its videos changed later.
  const style = pick.look && pick.look !== 'formula' ? pick.look : onFormula ? undefined : stylesOf(bank)[0]
  return {
    reaction: byId(bank.reactions, pick.reaction)!,
    product: steps ? steps[0].file : byId(bank.products, pick.product)!,
    ...(steps ? { steps } : {}),
    music: green ? null : byId(bank.music, pick.music),
    ...(green ? { greenScreen: bank.corner ?? DEFAULT_CORNER } : {}),
    ...(bank.split ? { split: { lines: bank.split.lines, amount: moneyLine(seed, bank.split.money) } } : {}),
    ...(bank.countdown ? { countdown: bank.countdown } : {}),
    ...(bank.dm ? { dm: bank.dm } : {}),
    ...((): { twin?: { right: BankFile; screen?: BankFile } } => {
      // Two of you: the right take this video pairs with its left one, and
      // one of the screen recordings, spread over the pairs.
      const right = bank.twin?.rights.find((r) => r.id === pick.product)
      const screens = bank.twin?.screens ?? []
      const spread = [...`${pick.reaction}+${pick.product}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
      const screen = screens.length > 0 ? screens[spread % screens.length] : undefined
      return right ? { twin: { right, ...(screen ? { screen } : {}) } } : {}
    })(),
    ...(onFormula
      ? { headline: formulaText(onFormula, line), formula: { left: onFormula.left, right: onFormula.right, line, ...(says === 'headlines' ? { plain: true } : {}) } }
      : { headline: pick.headline }),
    ...(style ? { headlineStyle: style } : {}),
    ...(talksIn(bank, byId(bank.reactions, pick.reaction)!) ? { voice: true } : {}),
    // How many a day the batch makes then: from 10 a day it goes out without
    // his approval (postiz batch.approvalFor).
    batch: {
      id,
      date: slot.date,
      time: slot.time,
      size,
      perDay: perDayOn(bank, slot.date),
      ...(ending ? { last: true as const } : {}),
      ...(format ? { format } : {}),
      ...eachOn(bank, slot.date),
    },
  }
}

/** The formats making videos now: not paused, with a clip of him. */
export function liveFormats(bank: BatchBank): BatchFormat[] {
  const b = withFormats(bank)
  // Two of you is made at once from its card and never posted (twinMake.ts):
  // never part of the batch's run.
  return (b.formats ?? []).filter((f) => !f.paused && f.kind !== 'twin' && b.reactions.some((r) => r.formats?.includes(f.id)))
}

/** Each live format that has everything it needs, as a bank of its own. */
function mixableFormats(bank: BatchBank): { format: BatchFormat; sub: BatchBank }[] {
  const b = withFormats(bank)
  return liveFormats(b)
    .map((format) => ({ format, sub: formatBank(b, format) }))
    .filter(({ sub }) => missingFor(sub).length === 0)
}

/** The made combinations of a format's own clips of him: keys start with
 *  the clip's id. */
function madeOf(sub: Pick<BatchBank, 'reactions'>, made: readonly string[] | undefined): string[] {
  const mine = new Set(sub.reactions.map((r) => r.id))
  return (made ?? []).filter((key) => mine.has(key.split('|')[0]))
}

/** The next `count` videos of a batch with formats: the formats take turns
 *  (turnsFor), each mixed from its own clips with the batch's headlines,
 *  looks and music - never the same video twice - and the bank after them. */
function planFormats(bank: BatchBank, slots: BatchSlot[], { id, now, rand }: { id: string; now: Date; rand: () => number }) {
  const formats = mixableFormats(bank)
  const room = (n: number) => (Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER)
  const lefts = formats.map(({ sub }) => combos({ ...mixFrom(sub, headlinesToMix(sub)), made: madeOf(sub, bank.made) }).left)
  const left = lefts.reduce((n, l) => n + l, 0)
  const taking = Number.isFinite(left) ? slots.slice(0, left) : slots
  if (taking.length === 0) return { videos: [], slots: [], bank, retire: [] }
  const prior = recentDone(bank.formatDone, formats.map(({ format }) => format.id))
  const order = turnsFor(
    taking.length,
    formats.map(({ format }, i) => ({ id: format.id, weight: formatShare(bank, format.id), done: prior[format.id], room: room(lefts[i]) })),
  )
  let state = { used: bank.used, lastPair: bank.lastPair, made: bank.made ?? [], dayUse: bank.dayUse }
  const picksOf = new Map<string, BatchPick[]>()
  for (const { format, sub } of formats) {
    const n = order.filter((f) => f === format.id).length
    if (n === 0) continue
    // Each format sees only its own videos made - pickBatch forgets the made
    // ones whose clips it isn't given - and the others' stay. The day of
    // each of its videos, so a day takes every hook once before any again;
    // the headlines are shared, so the days are too.
    const mine = madeOf(sub, state.made)
    const days = taking.filter((_, i) => order[i] === format.id).map((slot) => slot.date)
    const out = pickBatch({ ...mixFrom(sub, headlinesToMix(sub)), used: state.used, lastPair: state.lastPair, made: mine, dayUse: state.dayUse }, n, rand, days)
    picksOf.set(format.id, out.picks)
    const kept = new Set(mine)
    state = { used: out.used, lastPair: out.lastPair, made: [...state.made.filter((key) => !kept.has(key)), ...out.made], dayUse: out.dayUse }
  }
  const ending = Number.isFinite(left) && taking.length >= left
  const videos: BatchVideo[] = []
  const done = { ...prior }
  order.forEach((formatId, i) => {
    const pick = picksOf.get(formatId)?.shift()
    const sub = formats.find((f) => f.format.id === formatId)!.sub
    if (!pick) return
    videos.push(videoOf(sub, pick, taking[i], { id, seed: `${id}-${i}`, size: taking.length, ending, format: formatId }))
    done[formatId] = (done[formatId] ?? 0) + 1
  })
  const used = taking.slice(0, videos.length)
  let next = fill({ ...withFormats(bank), used: state.used, lastPair: state.lastPair, made: state.made, formatDone: done, ...(state.dayUse ? { dayUse: state.dayUse } : {}) }, used, now)
  let retire: string[] = []
  if (ending) {
    ;({ bank: next, retired: retire } = spend(next, next.madeThrough ?? todayHere(now)))
    next = { ...next, running: false }
  }
  return { videos, slots: used, bank: next, retire }
}

/** How far one format may be behind the others and still catch up. */
export const CATCH_UP = 2

/** What each format made before, counted only from the one furthest
 *  behind and never more than CATCH_UP ahead of it: a format added to a
 *  batch that had made 150 reactions got every turn for a month (his report,
 *  2026-11-15: "It's only making talking head. It's not making the
 *  reaction"). Formats share each day from the start. */
export function recentDone(done: Record<string, number> | undefined, ids: readonly string[]): Record<string, number> {
  const counts = ids.map((id) => Math.max(0, done?.[id] ?? 0))
  const least = counts.length > 0 ? Math.min(...counts) : 0
  return Object.fromEntries(ids.map((id, i) => [id, Math.min(CATCH_UP, counts[i] - least)]))
}

/** How much of the day a format gets: his percent when he set them
 *  (BatchFormat.percent), else by results (BatchBank.formatShares), else the
 *  same for each. */
export function formatShare(bank: Pick<BatchBank, 'formatShares' | 'formats'>, formatId: string): number {
  const formats = bank.formats ?? []
  if (formats.some((f) => f.percent !== undefined)) {
    const percent = formats.find((f) => f.id === formatId)?.percent
    return percent === undefined ? 100 / Math.max(1, formats.length) : Math.max(0, percent)
  }
  const share = bank.formatShares?.[formatId]
  return typeof share === 'number' && share > 0 ? share : 1
}

/** The formats' percents with `formatId` set to `percent`: the others share
 *  what is left as they shared it before (evenly when they had none), so
 *  they always add up to 100. `null`: back to by results. */
export function withPercent(formats: readonly BatchFormat[], formatId: string, percent: number | null): BatchFormat[] {
  if (percent === null) return formats.map(({ percent: _p, ...f }) => f)
  const live = formats.filter((f) => !f.paused || f.id === formatId)
  const p = Math.min(100, Math.max(0, Math.round(percent)))
  const others = live.filter((f) => f.id !== formatId)
  const was = others.map((f) => f.percent ?? 100 / Math.max(1, live.length))
  const total = was.reduce((n, v) => n + v, 0)
  const shares = others.map((_, i) => (total > 0 ? (was[i] / total) * (100 - p) : (100 - p) / others.length))
  // Rounded so they add up to exactly 100.
  const rounded = shares.map(Math.floor)
  let rest = 100 - p - rounded.reduce((n, v) => n + v, 0)
  const order = shares.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) if (rest-- > 0) rounded[i] += 1
  const next = new Map<string, number>([[formatId, others.length === 0 ? 100 : p], ...others.map((f, i) => [f.id, rounded[i]] as const)])
  return formats.map((f) => (next.has(f.id) ? { ...f, percent: next.get(f.id) } : f))
}

/** The accounts that take fewer of the batch's videos on `date` than it
 *  makes (BatchBank.accountsPerDay), for the server. */
export function eachOn(bank: Pick<BatchBank, 'accountsPerDay' | 'perDay' | 'growth' | 'growthFrom' | 'most' | 'week'>, date: string): { each?: Record<string, number> } {
  if (!bank.accountsPerDay) return {}
  const day = perDayOn(bank, date)
  const each = Object.fromEntries(Object.entries(bank.accountsPerDay).filter(([, n]) => n < day))
  return Object.keys(each).length > 0 ? { each } : {}
}

/** The batch with each account's own number a day (null: the same for
 *  every account again, at the most of them): it makes the most of them. */
export function withAccountsPerDay<T extends Pick<BatchBank, 'perDay' | 'growth' | 'growthFrom' | 'accountsPerDay'>>(bank: T, each: Record<string, number> | null, today: string): T {
  if (!each) {
    const { accountsPerDay: _a, ...rest } = bank
    return rest as T
  }
  const most = Math.max(0, ...Object.values(each))
  return { ...withPerDay(bank, most, today), accountsPerDay: each }
}

type Plan = { videos: BatchVideo[]; slots: BatchSlot[]; bank: BatchBank; retire: string[] }

/** The copies still to make of each video (CopySource): as many as he asked
 *  for, never more than the batch has songs it hasn't had - and none while
 *  it is stopped, on the engine or in a Trial loop. */
export function copiesLeft(bank: Pick<BatchBank, 'copies' | 'copiesMade' | 'music' | 'layout'>): { source: CopySource; left: number; songs: BankFile[] }[] {
  if (bank.layout === 'engine' || bank.layout === 'trial') return []
  return (bank.copies ?? []).flatMap((source) => {
    if (source.stopped) return []
    const had = new Set(bank.copiesMade?.[source.id] ?? [])
    const songs = bank.music.filter((m) => !had.has(m.id))
    const left = Math.min(source.count - had.size, songs.length)
    return left > 0 ? [{ source, left, songs }] : []
  })
}

/** Stop: no more copies of any video until Start (or his Go on). */
export function stopCopies(copies: CopySource[]): CopySource[] {
  return copies.map((c) => (c.stopped ? c : { ...c, stopped: true }))
}

/** Start: the copies go on too. */
export function goCopies(copies: CopySource[]): CopySource[] {
  return copies.map((c) => (c.stopped ? { ...c, stopped: undefined } : c))
}

/** How many copies are still to be made, all videos together. */
export function copiesToMake(bank: Pick<BatchBank, 'copies' | 'copiesMade' | 'music' | 'layout'>): number {
  return copiesLeft(bank).reduce((n, c) => n + c.left, 0)
}

/** The copies' videos for the earliest of `slots`, oldest video first, each
 *  with a song it hasn't had, picked at random. */
function planCopies(bank: BatchBank, slots: BatchSlot[], { id, now, rand }: { id: string; now: Date; rand: () => number }): Plan {
  const videos: BatchVideo[] = []
  const made = { ...(bank.copiesMade ?? {}) }
  const queue = copiesLeft(bank).sort((a, b) => a.source.addedAt - b.source.addedAt)
  for (const { source, left, songs } of queue) {
    const pool = [...songs]
    for (let n = 0; n < left && videos.length < slots.length; n++) {
      const song = pool.splice(Math.floor(rand() * pool.length), 1)[0]
      made[source.id] = [...(made[source.id] ?? []), song.id]
      videos.push({
        reaction: source.clip,
        product: source.clip,
        music: song,
        headline: '',
        copy: { sourceId: source.id, talks: source.talks },
        batch: { id, date: slots[videos.length].date, time: slots[videos.length].time, size: 0 },
      })
    }
  }
  const used = slots.slice(0, videos.length)
  for (const v of videos) v.batch.size = videos.length
  return { videos, slots: used, bank: videos.length > 0 ? fill({ ...bank, copiesMade: made }, used, now) : bank, retire: [] }
}

/** The batch's next videos: copies of a video first (planCopies), on the
 *  earliest of the slots, then - while it runs - its own mixes on the rest. */
export function planVideos(
  bank: BatchBank,
  slots: BatchSlot[],
  { id = `b-${Date.now().toString(36)}`, now = new Date(), rand = Math.random }: { id?: string; now?: Date; rand?: () => number } = {},
): Plan {
  const copies = planCopies(bank, slots, { id, now, rand })
  if (copies.videos.length === 0) return planMain(bank, slots, { id, now, rand })
  const rest = slots.slice(copies.videos.length)
  if (!bank.running || rest.length === 0 || missingFor(bank).length > 0) return copies
  const main = planMain(copies.bank, rest, { id: `${id}-m`, now, rand })
  return { videos: [...copies.videos, ...main.videos], slots: [...copies.slots, ...main.slots], bank: main.slots.length > 0 ? main.bank : copies.bank, retire: main.retire }
}

function planMain(
  bank: BatchBank,
  slots: BatchSlot[],
  { id = `b-${Date.now().toString(36)}`, now = new Date(), rand = Math.random }: { id?: string; now?: Date; rand?: () => number } = {},
): Plan {
  if (bank.layout === 'engine') return { videos: [], slots, bank: fill(bank, slots, now), retire: [] }
  if (bank.layout === 'trial') return planTrialVideos(bank, slots, { id, now, rand })
  if (withFormats(bank).formats?.length) return planFormats(bank, slots, { id, now, rand })
  const mixable = mixFrom(bank, headlinesToMix(bank))
  const { left } = combos(mixable)
  const taking = Number.isFinite(left) ? slots.slice(0, left) : slots
  if (taking.length === 0) return { videos: [], slots: [], bank, retire: [] }

  const { picks, used, lastPair, made, dayUse } = pickBatch(mixable, taking.length, rand, taking.map((slot) => slot.date))
  // That is every different video left: the footage goes after these.
  const ending = Number.isFinite(left) && taking.length >= left
  const videos = picks.map((pick, i) => videoOf(bank, pick, taking[i], { id, seed: `${id}-${i}`, size: taking.length, ending }))
  let next = fill({ ...bank, used, lastPair, made, ...(dayUse ? { dayUse } : {}) }, taking, now)
  let retire: string[] = []
  if (ending) {
    // That was every different video: the footage goes, for new filming.
    ;({ bank: next, retired: retire } = spend(next, next.madeThrough ?? todayHere(now)))
    next = { ...next, running: false }
  }
  return { videos, slots: taking, bank: next, retire }
}

/** A Trial loop's next videos (trialLoop.ts): the viral reels taking turns,
 *  each its words moved or reworded - it never runs out. */
function planTrialVideos(
  bank: BatchBank,
  slots: BatchSlot[],
  { id, now, rand }: { id: string; now: Date; rand: () => number },
): { videos: BatchVideo[]; slots: BatchSlot[]; bank: BatchBank; retire: string[] } {
  const { plans, made, used, lastPair } = planTrial(bank, slots.length, { rand })
  const taking = slots.slice(0, plans.length)
  if (taking.length === 0) return { videos: [], slots: [], bank, retire: [] }
  const videos = plans.map((plan, i): BatchVideo => ({
    reaction: plan.clip,
    product: plan.clip,
    music: plan.sound,
    headline: plan.text,
    headlineStyle: plan.look.style,
    trial: plan.look,
    // A talking clip keeps his voice, the song under it.
    ...(plan.source.talk ? { voice: true } : {}),
    batch: trialBatch({ id, date: taking[i].date, time: taking[i].time, size: taking.length }, plan.source.id),
  }))
  return { videos, slots: taking, bank: fill({ ...bank, made, used, lastPair }, taking, now), retire: [] }
}

/** Top-ups running now, by campaign: the Batch tab and the app's own
 *  top-up never make the same days at once - with when each began. */
const busy = new Map<string, Promise<unknown>>()
const busySince = new Map<string, number>()

/** Holds the campaign's lock while `work` runs; let go only by this work
 *  itself, never a newer one's (letGo may have handed it on). */
function hold<T>(campaignId: string, work: () => Promise<T>): Promise<T> {
  const running: Promise<T> = work().finally(() => {
    if (busy.get(campaignId) !== running) return
    busy.delete(campaignId)
    busySince.delete(campaignId)
  })
  busy.set(campaignId, running)
  busySince.set(campaignId, Date.now())
  return running
}

/** Runs `work` for the campaign unless a top-up for it is running already;
 *  resolves once it is done. */
export function oneAtATime<T>(campaignId: string, work: () => Promise<T>): Promise<T | null> {
  if (busy.has(campaignId)) return Promise.resolve(null)
  return hold(campaignId, work)
}

/** Runs `work` for the campaign after any top-up of it that is running -
 *  never instead of it, never dropped: a change he taps while the batch is
 *  making waits its turn (a top-up only plans, so the wait is short). */
export async function nextInLine<T>(campaignId: string, work: () => Promise<T>): Promise<T> {
  while (busy.has(campaignId)) await settled(campaignId)
  return hold(campaignId, work)
}

/** Waits for a top-up of the campaign that is running, if any. */
export async function settled(campaignId: string): Promise<void> {
  await busy.get(campaignId)?.catch(() => {})
}

/** A top-up only plans: one holding the campaign this long is stuck (a
 *  request that never came back), and Make now lets it go. */
export const STUCK_TOP_UP_MS = 90_000

/** Lets go of a top-up of the campaign that has held it for `after` or
 *  more (Make now, his ask 2026-11-15: "I press Start again, and nothing
 *  happens"). Returns whether one was let go. */
export function letGo(campaignId: string, after = STUCK_TOP_UP_MS, now = Date.now()): boolean {
  const since = busySince.get(campaignId)
  if (since === undefined || now - since < after) return false
  busy.delete(campaignId)
  busySince.delete(campaignId)
  return true
}

export function isToppingUp(campaignId: string): boolean {
  return busy.has(campaignId)
}

/** The times a campaign's days already hold: its posts on the server, and
 *  its batch videos still being made on this phone. */
/** How many of a campaign's batch videos for each day he turned down in To
 *  approve - each made again in its place (runSlots). */
export function dislikedBy(posts: readonly ServerPost[], campaignId: string): (date: string) => number {
  const count = new Map<string, number>()
  for (const post of posts) {
    if (post.campaignId !== campaignId || post.status !== 'rejected' || !post.batch?.disliked) continue
    count.set(post.batch.date, (count.get(post.batch.date) ?? 0) + 1)
  }
  return (date) => count.get(date) ?? 0
}

export function takenBy(posts: readonly ServerPost[], jobs: readonly Job[], campaignId: string): (date: string) => string[] {
  const taken = takenTimes(posts, campaignId)
  for (const job of jobs) {
    if (job.campaignId !== campaignId || !job.batch || job.batch.variation || job.batch.kept) continue
    const day = taken.get(job.batch.date) ?? []
    if (!day.includes(job.batch.time)) taken.set(job.batch.date, [...day, job.batch.time])
  }
  return (date) => taken.get(date) ?? []
}

/** Why a top-up made nothing: the batch is the Cutter server's, it is
 *  stopped or missing a clip, the next days hold all their videos already,
 *  or no mix is left that wasn't made before. */
export type NothingToMake = 'server' | 'stopped' | 'missing' | 'full' | 'used'

/** Makes the days the batch is missing, if it is running and has what its
 *  videos need: on this phone (`make` queues them) or handed to the engine.
 *  The bank is saved before the videos are queued, so a day is never made
 *  twice; a top-up that fails says why in the bank (runProblem) and is tried
 *  again next time. Returns the bank after, or null when nothing was due.
 *  `latest` gives the bank as it is now, for an engine hand-over he may have
 *  edited the bank during. */
export async function topUp({
  bank,
  campaign,
  place,
  profileId,
  taken,
  disliked,
  save,
  make,
  say = () => {},
  latest = () => bank,
  onNothing = () => {},
  now = new Date(),
}: {
  bank: BatchBank
  campaign: Pick<Campaign, 'id' | 'name' | 'posting'>
  place: CampaignPlace
  profileId: string
  taken?: (date: string) => readonly string[]
  /** Videos of the day he turned down: made again (dislikedBy). */
  disliked?: (date: string) => number
  save: (bank: BatchBank) => Promise<void>
  make: (videos: BatchVideo[], retire: string[]) => void
  say?: (line: string | null) => void
  latest?: () => BatchBank
  /** Why nothing was made, when nothing was - so Start never says nothing. */
  onNothing?: (why: NothingToMake) => void
  now?: Date
}): Promise<BatchBank | null> {
  // Moved to the Cutter server, or about to be: made there (serverLink.ts,
  // serverMode.ts), never here too.
  if (!SERVER_MODE && (bank.where === 'server' || (serverConnected() && bank.layout !== 'engine'))) {
    onNothing('server')
    return null
  }
  // Copies of a video are made whether the batch runs or not (Stop stops
  // them too: BatchView.stop).
  if (!(bank.running && missingFor(bank).length === 0) && copiesToMake(bank) === 0) {
    onNothing(bank.running ? 'missing' : 'stopped')
    return null
  }
  const slots = runSlots({ bank, place, campaignId: campaign.id, taken, disliked, now })
  if (slots.length === 0) {
    onNothing('full')
    return null
  }
  const id = `b-${now.getTime().toString(36)}`
  const plan = planVideos(bank, slots, { id, now })

  if (bank.layout !== 'engine') {
    if (plan.slots.length === 0) {
      onNothing('used')
      return null
    }
    const next = { ...plan.bank, runProblem: undefined }
    await save(next)
    make(plan.videos, plan.retire)
    return next
  }

  try {
    await saveEngineSeries(campaign.id, { name: campaign.name, hooks: bank.headlines })
    await sendFootage(campaign.id, bank, (file) => loadBankFile(file as BankFile), say)
    say('Handing the next days to the engine…')
    const job = await makeOnEngine({
      campaign: { id: campaign.id, name: campaign.name, posting: campaign.posting ?? NO_POSTING },
      profile: profileId,
      batchId: id,
      slots: plan.slots,
    })
    const next = { ...latest(), filled: plan.bank.filled, madeThrough: plan.bank.madeThrough, engineJob: job.id, runProblem: undefined }
    await save(next)
    return next
  } catch (error) {
    const next = { ...latest(), runProblem: error instanceof Error ? error.message : String(error) }
    await save(next)
    return next
  } finally {
    say(null)
  }
}

/** One of the batch's videos on a day still to come: being made on this
 *  phone (a job) or on the server (a post), and whether it can still be
 *  taken out - not once it is posted, nor while this phone is making it. */
export interface DayVideo {
  kind: 'job' | 'post'
  id: string
  date: string
  time: string
  removable: boolean
  post?: ServerPost
}

/** Jobs that can go without stopping anything: not started, or stuck. */
const UNSTARTED = new Set(['queued', 'held', 'failed'])

/** The campaign's batch videos from today on: its posts on the server, and
 *  the jobs on this phone not sent yet. */
export function dayVideos(posts: readonly ServerPost[], jobs: readonly Job[], campaignId: string, now = new Date()): DayVideo[] {
  const today = todayHere(now)
  const out: DayVideo[] = []
  const sent = new Set<string>()
  for (const post of posts) {
    if (post.campaignId !== campaignId || !post.batch || post.batch.date < today) continue
    // Taken out: neither it nor the copy the phone keeps of it (until its
    // time, to edit again) holds its day - that kept copy counted, and a
    // batch started over left Saturday and Sunday empty (his report,
    // 2026-11-15: "Why did my Pumpfun batch not post anything today").
    if (post.status === 'rejected') {
      sent.add(post.key)
      continue
    }
    if (post.status === 'failed') continue
    sent.add(post.key)
    const removable = stoppable([post], now.getTime()).length > 0
    out.push({ kind: 'post', id: post.id, date: post.batch.date, time: post.batch.time, removable, post })
  }
  for (const job of jobs) {
    if (job.campaignId !== campaignId || !job.batch || job.batch.variation || job.batch.kept || job.batch.date < today || sent.has(job.id)) continue
    out.push({ kind: 'job', id: job.id, date: job.batch.date, time: job.batch.time, removable: UNSTARTED.has(job.status) })
  }
  return out
}

/** The days holding more than his number, from today on. */
export function overfull(
  bank: Pick<BatchBank, 'perDay' | 'filled' | 'madeThrough' | 'lastPerDay' | 'growth' | 'growthFrom' | 'most'>,
  now = new Date(),
  /** Videos he turned down: made again, so not over the number (dislikedBy). */
  disliked: (date: string) => number = () => 0,
): string[] {
  const today = todayHere(now)
  const dates = new Set(Object.keys(bank.filled ?? {}).filter((d) => d >= today))
  for (let d = 0; d < AHEAD_DAYS; d++) dates.add(addDays(today, d))
  return [...dates].filter((date) => filledOn(bank, date) - disliked(date) > perDayOn(bank, date)).sort()
}

/** Which videos to take out so each day holds no more than his number: the
 *  ones that leave the rest spread evenly through the day, among those that
 *  can still go; and the days' counts after. A day that can't lose enough
 *  (posted already, or being made right now) keeps the rest. */
export function trimPlan(
  bank: Pick<BatchBank, 'perDay' | 'filled' | 'madeThrough' | 'lastPerDay' | 'growth' | 'growthFrom' | 'most'>,
  videos: readonly DayVideo[],
  now = new Date(),
  disliked: (date: string) => number = () => 0,
): { remove: DayVideo[]; filled: Record<string, number> } {
  const today = todayHere(now)
  const filled: Record<string, number> = {}
  for (const [date, n] of Object.entries(bank.filled ?? {})) if (date >= today) filled[date] = n
  const remove: DayVideo[] = []
  for (const date of overfull(bank, now, disliked)) {
    // The count kept is every video made for the day; the ones he turned
    // down are not over his number - they were made again.
    const count = filledOn(bank, date)
    const wanted = perDayOn(bank, date)
    const excess = count - disliked(date) - wanted
    const day = videos.filter((v) => v.date === date).sort((a, b) => a.time.localeCompare(b.time))
    const keep = new Set<number>()
    for (let i = 0; i < wanted; i++) keep.add(Math.min(day.length - 1, Math.round((i * day.length) / wanted)))
    const going = day.filter((v, i) => v.removable && !keep.has(i)).slice(0, excess)
    // Not enough of those: the latest of the rest that can go.
    for (const v of [...day].reverse()) if (going.length < excess && v.removable && !going.includes(v)) going.push(v)
    remove.push(...going)
    filled[date] = count - going.length
  }
  return { remove, filled }
}

/** Starting the batch over (after he changed how its videos look): every
 *  video of it not out yet comes out - jobs not started dropped, posts not
 *  out stopped, the way Posts stops them - and their mixes can be made again,
 *  with whatever he has set now. A mix that matches a video posted or still
 *  going out is never made again. The days are counted again from what is
 *  left and the batch stops, his clips, headlines and songs kept, for him to
 *  tap Start. */
export async function startOver({
  bank,
  campaignId,
  jobs,
  removeJob,
  save,
  latest = () => bank,
}: {
  bank: BatchBank
  campaignId: string
  jobs: readonly Job[]
  removeJob: (id: string) => void
  save: (bank: BatchBank) => Promise<void>
  latest?: () => BatchBank
}): Promise<{ bank: BatchBank; taken: number; failed: number; reason?: string; posts: ServerPost[] }> {
  if (bank.layout === 'engine' && bank.engineJob) {
    const job = await engineJob(bank.engineJob).catch(() => null)
    if (job && (job.status === 'waiting' || job.status === 'making')) await stopEngineJob(bank.engineJob)
  }
  const posts = await listPosts(true)
  const videos = dayVideos(posts, jobs, campaignId)
  const going = videos.filter((v) => v.removable)
  for (const v of going) if (v.kind === 'job') removeJob(v.id)
  const outcome = await stopPostsNow(going.flatMap((v) => (v.post ? [v.post] : [])))
  const stuck = new Set(outcome.failed.map((f) => f.post.id))
  const gone = going.filter((v) => !(v.post && stuck.has(v.post.id)))
  const goneIds = new Set(gone.map((v) => v.id))
  const current = latest()
  const prefixes = (fileName: string | null, headline: string | null) => (fileName ? mixPrefixes(current, fileName, headline ?? '') : [])
  const ofVideo = (v: DayVideo) => {
    const job = v.kind === 'job' ? jobs.find((j) => j.id === v.id) : undefined
    return v.post ? prefixes(v.post.fileName, v.post.headline) : job ? prefixes(job.name, job.headlineText) : []
  }
  // Out there still: posted, going out, or couldn't be stopped.
  const kept = [
    ...posts
      .filter((p) => p.campaignId === campaignId && p.batch && p.status !== 'rejected' && p.status !== 'failed' && !goneIds.has(p.id))
      .flatMap((p) => prefixes(p.fileName, p.headline)),
    ...videos.filter((v) => !goneIds.has(v.id) && v.kind === 'job').flatMap(ofVideo),
  ]
  const next: BatchBank = {
    ...current,
    made: unmake(current.made ?? [], gone.flatMap(ofVideo), kept),
    filled: countedDays(videos.filter((v) => !goneIds.has(v.id))),
    madeThrough: undefined,
    lastPerDay: undefined,
    running: false,
    runProblem: undefined,
  }
  await save(next)
  return { bank: next, taken: gone.length, failed: outcome.failed.length, reason: outcome.failed[0]?.reason, posts }
}

/** Taking one hook's videos out - a headline that does badly, or Claude + X
 *  - while the batch keeps going: its videos not out yet come out (jobs
 *  not started dropped, posts not out stopped), their mixes can be made
 *  again, the days are counted again from what is left, and the bank is
 *  changed as asked (`change`: the hook dropped, or its words changed) so
 *  the next top-up fills those days with the other hooks. Posted videos
 *  and ones being made stay. */
export async function takeOutHook({
  bank,
  campaignId,
  jobs,
  matches,
  change,
  removeJob,
  save,
  latest = () => bank,
}: {
  bank: BatchBank
  campaignId: string
  jobs: readonly Job[]
  /** Whether a video (a post, or a job here) has the hook. */
  matches: (video: { post?: ServerPost; job?: Job }) => boolean
  /** The bank as it should be once they are out. */
  change: (bank: BatchBank) => BatchBank
  removeJob: (id: string) => void
  save: (bank: BatchBank) => Promise<void>
  latest?: () => BatchBank
}): Promise<{
  bank: BatchBank
  taken: number
  failed: number
  reason?: string
  posts: ServerPost[]
  gone: { date: string; time: string; post?: ServerPost; job?: Job }[]
  /** Videos with the hook being made right now: they are finished as they are. */
  making: number
}> {
  const posts = await listPosts(true)
  const videos = dayVideos(posts, jobs, campaignId)
  const jobOf = (v: DayVideo) => (v.kind === 'job' ? jobs.find((j) => j.id === v.id) : undefined)
  const withHook = videos.filter((v) => matches({ post: v.post, job: jobOf(v) }))
  const going = withHook.filter((v) => v.removable)
  const making = withHook.filter((v) => v.kind === 'job' && !v.removable).length
  for (const v of going) if (v.kind === 'job') removeJob(v.id)
  const outcome = await stopPostsNow(going.flatMap((v) => (v.post ? [v.post] : [])))
  const stuck = new Set(outcome.failed.map((f) => f.post.id))
  const gone = going.filter((v) => !(v.post && stuck.has(v.post.id)))
  const goneIds = new Set(gone.map((v) => v.id))
  const current = latest()
  const prefixes = (fileName: string | null, headline: string | null) => (fileName ? mixPrefixes(current, fileName, headline ?? '') : [])
  const ofVideo = (v: DayVideo) => {
    const job = jobOf(v)
    return v.post ? prefixes(v.post.fileName, v.post.headline) : job ? prefixes(job.name, job.headlineText) : []
  }
  const kept = [
    ...posts
      .filter((p) => p.campaignId === campaignId && p.batch && p.status !== 'rejected' && p.status !== 'failed' && !goneIds.has(p.id))
      .flatMap((p) => prefixes(p.fileName, p.headline)),
    ...videos.filter((v) => !goneIds.has(v.id) && v.kind === 'job').flatMap(ofVideo),
  ]
  const next = change({
    ...current,
    made: unmake(current.made ?? [], gone.flatMap(ofVideo), kept),
    filled: countedDays(videos.filter((v) => !goneIds.has(v.id))),
  })
  await save(next)
  return {
    bank: next,
    taken: gone.length,
    failed: outcome.failed.length,
    reason: outcome.failed[0]?.reason,
    posts,
    gone: gone.map((v) => ({ date: v.date, time: v.time, post: v.post, job: jobOf(v) })),
    making,
  }
}

/** What a video taken out was made of, to make it again (changeLook): a job
 *  here knows its clips and song; a post is read off its file name. */
function recipeOfGone(bank: BatchBank, video: { post?: ServerPost; job?: Job }, formula: boolean): RecastFrom | null {
  const made = video.job?.montage?.bank
  if (made) {
    return {
      reaction: made.reaction.id,
      products: made.steps ? made.steps.map((s) => s.file.id) : [made.product.id],
      music: made.music?.id ?? null,
      headline: formula ? '' : (video.job?.headlineText ?? ''),
    }
  }
  const post = video.post
  return post?.fileName ? recipeOf(bank, post.fileName, formula ? '' : (post.headline ?? '')) : null
}

/**
 * One look's videos not out yet made again in another look ("Claude + X
 * doesn't work - change those to Snapchat"): they come out the way Stop
 * using it takes them out (takeOutHook), the look leaves the mix with its
 * share going to the new one (`change`), and each is made again at once at
 * its own day and time - the same reaction and clips, in the new look
 * (batch.recastPicks). Every other video stays as it is. A time too soon to
 * make it for, or one whose clips have left the bank, is left to the
 * batch's top-up. Returns what takeOutHook does, and how many were made again.
 */
export async function changeLook({
  bank,
  campaignId,
  jobs,
  matches,
  from,
  to,
  change,
  removeJob,
  save,
  make,
  latest = () => bank,
  now = new Date(),
  rand = Math.random,
}: {
  bank: BatchBank
  campaignId: string
  jobs: readonly Job[]
  matches: (video: { post?: ServerPost; job?: Job }) => boolean
  from: BatchLook
  to: BatchLook
  change: (bank: BatchBank) => BatchBank
  removeJob: (id: string) => void
  save: (bank: BatchBank) => Promise<void>
  make: (videos: BatchVideo[]) => void
  latest?: () => BatchBank
  now?: Date
  rand?: () => number
}): Promise<Awaited<ReturnType<typeof takeOutHook>> & { remade: number }> {
  const out = await takeOutHook({ bank, campaignId, jobs, matches, change, removeJob, save, latest })
  const today = todayHere(now)
  const soonest = now.getHours() * 60 + now.getMinutes() + LEAD_MINUTES
  const later = out.gone
    .filter((v) => v.date > today || (v.date === today && minutes(v.time) >= soonest))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  const current = out.bank
  const recipes = later.map((v) => recipeOfGone(current, v, from === 'formula'))
  const asked = recipes.flatMap((r, i) => (r ? [{ recipe: r, slot: { date: later[i].date, time: later[i].time } }] : []))
  const { picks, used, made } = recastPicks(
    current,
    asked.map((a) => a.recipe),
    to,
    rand,
  )
  const id = `b-${now.getTime().toString(36)}`
  const ready = asked.flatMap((a, i) => (picks[i] ? [{ pick: picks[i]!, slot: a.slot }] : []))
  const videos = ready.map(({ pick, slot }, i) => videoOf(current, pick, slot, { id, seed: `${id}-${i}`, size: ready.length, ending: false }))
  if (videos.length === 0) return { ...out, remade: 0 }
  const filled = { ...current.filled }
  for (const { slot } of ready) filled[slot.date] = (filled[slot.date] ?? 0) + 1
  const next = { ...current, used, made, filled }
  await save(next)
  make(videos)
  return { ...out, bank: next, remade: videos.length }
}

/** A batch changing hands between this phone and the Cutter server
 *  (serverLink.ts, serverMode.ts): the videos this side has queued and not
 *  started are dropped - the other side makes them, their mixes freed for it
 *  - and the days are counted from what is really there: the posts, and the
 *  videos this side is still making. */
export function handOver({
  bank,
  campaignId,
  jobs,
  posts,
  removeJob,
  now = new Date(),
}: {
  bank: BatchBank
  campaignId: string
  jobs: readonly Job[]
  posts: readonly ServerPost[]
  removeJob: (id: string) => void
  now?: Date
}): BatchBank {
  const videos = dayVideos(posts, jobs, campaignId, now)
  const gone = videos.filter((v) => v.kind === 'job' && v.removable)
  for (const v of gone) removeJob(v.id)
  const goneIds = new Set(gone.map((v) => v.id))
  const prefixes = (fileName: string | null, headline: string | null) => (fileName ? mixPrefixes(bank, fileName, headline ?? '') : [])
  const ofJob = (id: string) => {
    const job = jobs.find((j) => j.id === id)
    return job ? prefixes(job.name, job.headlineText) : []
  }
  const kept = [
    ...posts
      .filter((p) => p.campaignId === campaignId && p.batch && p.status !== 'rejected' && p.status !== 'failed')
      .flatMap((p) => prefixes(p.fileName, p.headline)),
    ...videos.filter((v) => v.kind === 'job' && !goneIds.has(v.id)).flatMap((v) => ofJob(v.id)),
  ]
  // A copy dropped is made again, its song free for it once more.
  const copiesMade = { ...(bank.copiesMade ?? {}) }
  for (const v of gone) {
    const parts = jobs.find((j) => j.id === v.id)?.montage?.bank
    if (!parts?.copy || !parts.music) continue
    const had = copiesMade[parts.copy.sourceId] ?? []
    const at = had.indexOf(parts.music.id)
    if (at >= 0) copiesMade[parts.copy.sourceId] = [...had.slice(0, at), ...had.slice(at + 1)]
  }
  return {
    ...bank,
    ...(bank.copiesMade ? { copiesMade } : {}),
    made: unmake(bank.made ?? [], gone.flatMap((v) => ofJob(v.id)), kept),
    filled: countedDays(videos.filter((v) => !goneIds.has(v.id)), now),
    madeThrough: undefined,
    lastPerDay: undefined,
  }
}

/** Stop: nothing more of the batch is made on this phone - no more top-ups,
 *  and its videos waiting to be made (queued, not started) are dropped, their
 *  mixes freed and the days counted again from what is left, the way a
 *  hand-over does it. What is made stays: the posts in Posts keep their
 *  times, and a video being made right now is finished. Before this, Stop
 *  only stopped the next top-up, and the days already queued - dozens of
 *  videos - went on being made one after another. */
export function stopBatch(args: Parameters<typeof handOver>[0]): BatchBank {
  return { ...handOver(args), running: false }
}

/** A top-up's save that never undoes a Stop made while it was planning: it
 *  read the bank running, he (or the phone, on the server) stopped it
 *  meanwhile, and saving its plan as it was would start the batch again -
 *  on the server for good, the phone showing Stopped and never sending it
 *  again (his friend's batch, 2026-11-09). A Start since (a new startedAt)
 *  is his and stays. */
export function keepStopped(save: (bank: BatchBank) => Promise<void>, load: (campaignId: string) => Promise<BatchBank | null>): (bank: BatchBank) => Promise<void> {
  return async (next) => {
    const now = await load(next.campaignId).catch(() => null)
    // His copies as they are now too (a Stop stops them; a video taken out
    // stays out).
    const his = now ? { ...next, copies: now.copies } : next
    await save(stoppedSince(next, now) ? { ...his, running: false } : his)
  }
}

/** Whether the bank as it is now (`now`) was stopped after `planned` was read. */
export function stoppedSince(planned: Pick<BatchBank, 'running' | 'startedAt'>, now: Pick<BatchBank, 'running' | 'startedAt'> | null): boolean {
  return Boolean(planned.running && now && !now.running && now.startedAt === planned.startedAt)
}

/** The days from today on as they really are: how many of the batch's
 *  videos each holds now - for after the engine was stopped partway, when
 *  the days it hadn't reached hold fewer than were handed to it. */
export function countedDays(videos: readonly DayVideo[], now = new Date()): Record<string, number> {
  const today = todayHere(now)
  const filled: Record<string, number> = {}
  for (let d = 0; d < AHEAD_DAYS; d++) filled[addDays(today, d)] = 0
  for (const v of videos) if (v.date >= today) filled[v.date] = (filled[v.date] ?? 0) + 1
  return filled
}

/** Takes the extra videos back out of the days ahead after the number was
 *  lowered (trimPlan): jobs not started are dropped (`removeJob`), posts not
 *  out yet are stopped, the way Posts stops them. On the engine, a batch it
 *  is still making for those days is stopped first - it would put them back
 *  - and the days count what it has really sent. Saves the bank's days and
 *  returns it, with how many couldn't be taken out and why, and the posts as
 *  the server had them. */
export async function trimDown({
  bank,
  campaignId,
  jobs,
  removeJob,
  save,
  latest = () => bank,
}: {
  bank: BatchBank
  campaignId: string
  jobs: readonly Job[]
  removeJob: (id: string) => void
  save: (bank: BatchBank) => Promise<void>
  latest?: () => BatchBank
}): Promise<{ bank: BatchBank; failed: number; reason?: string; posts: ServerPost[] }> {
  let stoppedEngine = false
  if (bank.layout === 'engine' && bank.engineJob) {
    const job = await engineJob(bank.engineJob).catch(() => null)
    if (job && (job.status === 'waiting' || job.status === 'making')) {
      await stopEngineJob(bank.engineJob)
      stoppedEngine = true
    }
  }
  const posts = await listPosts(true)
  const videos = dayVideos(posts, jobs, campaignId)
  const plan = trimPlan(stoppedEngine ? { ...bank, filled: countedDays(videos) } : bank, videos, new Date(), stoppedEngine ? () => 0 : dislikedBy(posts, campaignId))
  for (const v of plan.remove) if (v.kind === 'job') removeJob(v.id)
  const outcome = await stopPostsNow(plan.remove.flatMap((v) => (v.post ? [v.post] : [])))
  const filled = { ...plan.filled }
  for (const { post } of outcome.failed) if (post.batch) filled[post.batch.date] = (filled[post.batch.date] ?? 0) + 1
  const next = { ...latest(), filled }
  await save(next)
  return { bank: next, failed: outcome.failed.length, reason: outcome.failed[0]?.reason, posts }
}
