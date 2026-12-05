// "Schedule" on a waiting post (his ask, 2026-12-05): a date, and a time if
// he wants one - only a date, and it goes out at a time picked for him in
// the morning.

/** The morning a date with no time goes out in: 8:00 to 11:30. */
const MORNING_FROM_MIN = 8 * 60
const MORNING_TO_MIN = 11 * 60 + 30

/** When a post he scheduled goes out: `date` ("2026-12-06") at `time`
 *  ("14:30"), or at a random minute of the morning when no time is given -
 *  his phone's time. Null for a date that isn't one. */
export function scheduledAt(date: string, time: string, rand: () => number = Math.random): Date | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  if (!day) return null
  const [y, m, d] = [Number(day[1]), Number(day[2]) - 1, Number(day[3])]
  const clock = /^(\d{1,2}):(\d{2})/.exec(time.trim())
  const minutes = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : MORNING_FROM_MIN + Math.floor(rand() * (MORNING_TO_MIN - MORNING_FROM_MIN + 1))
  const at = new Date(y, m, d, Math.floor(minutes / 60), minutes % 60, 0, 0)
  return Number.isNaN(at.getTime()) ? null : at
}

/** "2026-12-06" for the day of `at` (or today), in his phone's time. */
export function dateInput(at: Date = new Date()): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
}
