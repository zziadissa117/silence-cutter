// A batch's videos not out yet, moved so each day's are evenly apart over
// the whole day (window.ts evenTimes) - his words (2026-10-26): "If you could
// change the already scheduled posts that I have right now ... I'm not doing
// that manually", "it all has to be evenly separated and operated over a
// 24-hour period". The same videos, only their times: one waiting for him
// stays waiting. Only videos not in Postiz yet move, and a day with one in
// Postiz is left as it is: taking one out and putting it back took two of
// Postiz's 30 requests an hour, and his own posts couldn't get in
// (2026-10-27). A batch video goes into Postiz only half a day before its
// time (index.ts BATCH_LEAD_MS), so the days ahead are all still free to move.
//
// Plain TypeScript with no imports beyond the posting function's own pure
// files, for Deno and the tests.

import { batchJitter } from './batch.ts'
import { localDate, localTime, zoned } from './slots.ts'
import { evenTimes, weightScale } from './window.ts'

/** A post this close to going out stays where it is. */
export const RESPREAD_LEAD_MS = 20 * 60_000

/** The ones that can move: not out, not in Postiz, not being put in this moment. */
const MOVABLE = new Set(['uploading', 'writing', 'waiting', 'approved'])

export interface RespreadRow {
  id: string
  campaign_id: string
  status: string
  post_at: string | null
  created_at: string
  creating_at: string | null
  slot: string | null
  batch: { date: string; time: string; byHand?: boolean } | null
}

export interface RespreadMove {
  id: string
  date: string
  time: string
  slot: string
  /** When it goes: the time, kept to the minute (batchJitter: an even time is never round). */
  postAt: string
}

/** Where each of the batch's videos still to go should be: by campaign and
 *  day, from today on, the ones that can move spread evenly over the day -
 *  today, over what is left of it after RESPREAD_LEAD_MS. In the order they
 *  were made, so the plan is the same however often it is worked out, and a
 *  video already at its place isn't moved. `pending`: days left for later,
 *  one of whose videos is being put into Postiz right now. */
export function planRespread(
  rows: readonly RespreadRow[],
  {
    now,
    tz,
    hours,
    spanOf = () => null,
  }: {
    now: number
    tz: string
    hours?: (date: string) => readonly number[] | undefined
    /** The hours he set for a campaign (window.batchSpan): its batch keeps
     *  inside them. Null: the whole day. */
    spanOf?: (campaignId: string) => { from: number; to: number } | null
  },
): { moves: RespreadMove[]; pending: number } {
  const today = localDate(new Date(now), tz)
  const soon = now + RESPREAD_LEAD_MS
  const days = new Map<string, RespreadRow[]>()
  for (const row of rows) {
    if (!row.batch || row.batch.date < today) continue
    const key = `${row.campaign_id}|${row.batch.date}`
    days.set(key, [...(days.get(key) ?? []), row])
  }
  const moves: RespreadMove[] = []
  let pending = 0
  for (const [key, day] of days) {
    const [campaignId, date] = key.split('|')
    // One he set the time of by hand stays where he put it.
    const stays = (r: RespreadRow) => !MOVABLE.has(r.status) || Boolean(r.batch?.byHand) || (r.post_at !== null && Date.parse(r.post_at) < soon)
    const moving = day.filter((r) => !stays(r)).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    if (moving.length === 0) continue
    // Some of the day in Postiz already: the rest would be spread around
    // times that can't move - left as the batch made it.
    if (day.some((r) => r.status === 'scheduled')) continue
    // One being put into Postiz this moment: its day waits for the next go.
    if (moving.some((r) => r.creating_at)) {
      pending += moving.length
      continue
    }
    // His hours for the campaign: across midnight, its days are left as the
    // batch made them (they run into the next date).
    const span = spanOf(campaignId)
    if (span && span.to > DAY) continue
    const dayFrom = span?.from ?? 0
    const to = span?.to ?? DAY
    // Today: from a little after now - none left when that is already tomorrow.
    const from = Math.max(dayFrom, date !== today ? 0 : localDate(new Date(soon), tz) !== today ? 24 * 60 : minutesOf(localTime(new Date(soon), tz)) + 1)
    if (from >= to) continue
    // Evenly apart already (a respread made it, or the batch did): left as it
    // is. Worked out afresh, today's rest moved a little with every go, and
    // so did each new day, whose even times differ from these - each one in
    // Postiz taken out and put back for nothing (2026-10-26).
    const dayHours = hours?.(date)
    const at = moving.map((r) => minutesOf(r.batch!.time))
    if (at.every((m) => m >= dayFrom && m < to) && evenAlready(at, from, dayHours, to)) continue
    // Today's videos due soon or gone, and any other that stays, keep their minutes.
    const kept = new Set(day.filter(stays).map((r) => r.batch!.time))
    const times = evenTimes(moving.length, `${campaignId}|respread`, date, from, to, dayHours).map((t) => clearOf(t, kept))
    moving.forEach((row, i) => {
      const time = times[i]
      // Late at night, with more left today than minutes: the rest stay put.
      if (!time) return
      const slot = `${date} ${time}`
      const postAt = new Date(zoned(date, time, tz).getTime() + batchJitter(slot) * 60_000).toISOString()
      if (row.slot === slot && row.post_at && Math.abs(Date.parse(row.post_at) - Date.parse(postAt)) < 60_000) return
      moves.push({ id: row.id, date, time, slot, postAt })
    })
  }
  moves.sort((a, b) => a.postAt.localeCompare(b.postAt))
  return { moves, pending }
}

const DAY = 24 * 60

/** Whether these times of a day (minutes, from `from` on - 0 for a whole
 *  day) are already evenly apart enough to leave: every gap between a third
 *  and twice their average one, and, today, not bunched up in what is left
 *  of it. A whole day's last to its first is a gap too: six between 11 and 5
 *  aren't even. A respread leaves gaps within a fifth; a day the batch topped
 *  up (a higher number a day, its new videos between the ones it had) within
 *  about half and twice - and moving all of those, each one in Postiz taken
 *  out and put back, would spend days of Postiz's hourly requests
 *  (2026-10-26: 25 a day going to 48 for a campaign ending). Shared with the
 *  phone (keepEven.ts). */
export function evenAlready(times: readonly number[], from: number, hours?: readonly number[], to = DAY): boolean {
  if (times.length < 2) return true
  // With the day's best hours (bestHours.ts), even is even in their weight:
  // closer at the best hours, further at the weakest, as evenTimes made them.
  const scale = weightScale(hours, from, to, (to - from) / times.length)
  const t = times.map((m) => scale.placeOf(m)).sort((a, b) => a - b)
  const gaps = t.slice(1).map((m, i) => m - t[i])
  // A whole day goes round: its last to its first is a gap too. A part of
  // the day (his hours) doesn't.
  if (from === 0 && to === DAY) gaps.push(DAY - t[t.length - 1] + t[0])
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
  return mean >= ((to - from) / t.length) * 0.6 && gaps.every((g) => g >= mean / 3 && g <= mean * 2)
}

function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

/** A minute on from a time a video that stays already has (the slot holds one). */
function clearOf(time: string, kept: ReadonlySet<string>): string {
  let m = minutesOf(time)
  for (let n = 0; n < 5 && kept.has(hhmm(m)); n++) m = Math.min(24 * 60 - 1, m + 1)
  return hhmm(m)
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
