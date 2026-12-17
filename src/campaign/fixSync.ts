// Fix sync (Posts, beside Edit again - only when he taps it): his lips read
// against his voice harder than the automatic check (autoSync.ts) - twice as
// much of the recording, all of one up to 50 s - with the same strict rule
// (lipSync.judge), and decided against the shift the video has now
// (day.pictureLag).
//
// Why (Emile's report, 2026-12-17: "the fix sync button doesn't rly do
// much"): it measured the same recording the same way as the automatic
// check, got the same number and made the same video again; and when it
// wasn't sure it kept whatever the automatic check had done, so it could
// never undo a wrong guess.
//
// - Sure, and SAME_SHIFT or more from the shift it has: made again with the
//   new shift.
// - Sure, and the same: it says the video is already in sync as far as it
//   can read; nothing is made again.
// - Not sure, or in sync, while the video has a shift (the automatic
//   check's guess): the shift is taken off and it is made again as filmed -
//   he tapped it because the video looks off, and the guess is the likely
//   cause.
// - Not sure and no shift: it stays as it is.
// Whatever it decides is kept on the video (day.pictureLag, 0 included) and
// never checked again on top of it (autoSync.syncCheckDue, pictureLagFor).

import { measureLipSync, summary, type LipSync } from './lipSync'

/** Two shifts closer than this make the same video: nobody sees it. */
export const SAME_SHIFT = 0.04

export interface FixSyncAnswer {
  /** Made again with this shift (0: as filmed), or null: left as it is. */
  remake: number | null
  /** The shift the video has once this is done - kept on it, decided. */
  keep: number
  /** What he is told, in plain words. */
  notice: string
  /** The 'lip sync' report: the read, each stretch, and what was done. */
  report: string
}

const msOf = (seconds: number) => Math.round(Math.abs(seconds) * 1000)
const REPLACES = 'it replaces this post in Posts.'

/** What Fix sync does with a read `m` of the recording, for a video made
 *  with the picture shifted `now` (undefined: never decided - as filmed). */
export function fixSyncAnswer(m: LipSync, now: number | undefined): FixSyncAnswer {
  const had = Math.round((now ?? 0) * 100) / 100
  const shifted = had !== 0
  const read = `fix sync (made ${shifted ? `with the picture moved ${Math.round(had * 1000)} ms` : 'as filmed'}): ${summary(m)}`
  const why = m.held.join('; ')
  if (m.verdict === 'off') {
    const lag = Math.round(m.lag * 100) / 100
    if (Math.abs(lag - had) < SAME_SHIFT - 1e-6) {
      return {
        remake: null,
        keep: had,
        notice: `This video is already in sync as far as the Cutter can read your lips (its picture was moved ${msOf(had)} ms when it was made), so it isn't made again.`,
        report: `${read} · left as it is - already moved ${Math.round(had * 1000)} ms`,
      }
    }
    const voice = lag >= 0 ? 'ahead of' : 'behind'
    return {
      remake: lag,
      keep: lag,
      notice: `Your voice is ${msOf(lag)} ms ${voice} your lips in the recording. Making it again in sync - ${REPLACES}`,
      report: `${read} · made again moved ${Math.round(lag * 1000)} ms`,
    }
  }
  if (shifted) {
    const notice =
      m.verdict === 'in-sync'
        ? `Your recording is in sync as filmed - the ${msOf(had)} ms the Cutter had moved its picture by was a wrong guess. Making it again as filmed - ${REPLACES}`
        : `The Cutter can't read your lips clearly enough to be sure, so it takes off the ${msOf(had)} ms it had moved the picture by (a guess) and makes the video again as filmed - ${REPLACES}`
    return { remake: 0, keep: 0, notice, report: `${read} · made again as filmed, the ${Math.round(had * 1000)} ms shift taken off - ${why}` }
  }
  return {
    remake: null,
    keep: 0,
    notice:
      m.verdict === 'in-sync'
        ? 'Your lips and voice are already together in this video as far as the Cutter can read them, so it stays as it is.'
        : "Couldn't read your lips clearly enough to tell, so the video stays as it is.",
    report: `${read} · left as filmed - ${why}`,
  }
}

/** Reads `recording` harder than the automatic check and decides, for a
 *  video made with the picture shifted `now`. Throws when it can't read. */
export async function fixSyncFor(recording: Blob, now: number | undefined, onProgress?: (fraction: number) => void): Promise<FixSyncAnswer> {
  return fixSyncAnswer(await measureLipSync(recording, { harder: true, onProgress }), now)
}
