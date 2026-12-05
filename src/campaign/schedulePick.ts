// "Schedule" on a waiting post (his ask, 2026-12-05): a date, and a time if
// he wants one - only a date, and it goes out at a time picked for him in
// the morning.

/** The morning a date with no time goes out in: 8:00 to 11:30. */
const MORNING_FROM_MIN = 8 * 60
const MORNING_TO_MIN = 11 * 60 + 30

/** The last minute of a day a time is picked in, and how far ahead of now a
 *  picked time is at least. */
const DAY_TO_MIN = 22 * 60
const AHEAD_MS = 10 * 60_000

/** When a post he scheduled goes out: `date` ("2026-12-06") at `time`
 *  ("14:30"), or at a random minute of the morning when no time is given -
 *  his phone's time. A picked time is always ahead of `now` (a time behind
 *  is sent straight away by the server, and can't be taken back): with the
 *  morning partly gone, in what is left of it; with it gone, later that day.
 *  Null for a date that isn't one. */
export function scheduledAt(date: string, time: string, rand: () => number = Math.random, now: number = Date.now()): Date | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  if (!day) return null
  const [y, m, d] = [Number(day[1]), Number(day[2]) - 1, Number(day[3])]
  const on = (minutes: number) => new Date(y, m, d, Math.floor(minutes / 60), minutes % 60, 0, 0)
  const clock = /^(\d{1,2}):(\d{2})/.exec(time.trim())
  if (clock) {
    const at = on(Number(clock[1]) * 60 + Number(clock[2]))
    return Number.isNaN(at.getTime()) ? null : at
  }
  if (Number.isNaN(on(0).getTime())) return null
  // Never behind, whatever the clocks did that day (an hour skipped in spring).
  const between = (from: number, to: number) => new Date(Math.max(on(from + Math.floor(rand() * (to - from + 1))).getTime(), now + AHEAD_MS))
  // The first minute of that day still far enough ahead.
  const first = Math.max(0, Math.ceil((now + AHEAD_MS - on(0).getTime()) / 60_000))
  if (first <= MORNING_FROM_MIN) return between(MORNING_FROM_MIN, MORNING_TO_MIN)
  if (first <= MORNING_TO_MIN) return between(first, MORNING_TO_MIN)
  if (first <= DAY_TO_MIN) return between(first, DAY_TO_MIN)
  // Too late that day (or a day gone by): as soon as it can, never behind.
  return new Date(now + AHEAD_MS)
}

/** A day and time he typed that is already behind: it would go out at once. */
export function timeGone(date: string, time: string, now: number = Date.now()): boolean {
  if (!time.trim()) return false
  const at = scheduledAt(date, time, () => 0, now)
  return at !== null && at.getTime() <= now
}

/** "2026-12-06" for the day of `at` (or today), in his phone's time. */
export function dateInput(at: Date = new Date()): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
}
