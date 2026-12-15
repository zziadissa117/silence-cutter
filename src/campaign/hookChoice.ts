// Captions on the hook - the start of a video, while its headline is up - or
// not. Asked on the questions page (CheckQuestions) and switched on the edit
// screen too (his ask, 2026-12-15: "Captions on the hook: this option should
// also be in the edit screen, not only on the questions page"), there for
// every video checked together ("All of them", hookRound). Whichever he used
// last, the answer is the one the next questions page offers first, so one tap
// on Next keeps it.

import type { Range } from '../media/silenceMath'
import { captionedIndices, type CaptionWord } from './captions'

const LAST_KEY = 'campaign.hookCaptions'

/** What was chosen last on this phone; false (no hook captions) until then. */
export function lastHookChoice(): boolean {
  try {
    return localStorage.getItem(LAST_KEY) === 'true'
  } catch {
    return false
  }
}

/** Kept as the answer offered first next time. */
export function rememberHookChoice(on: boolean): void {
  try {
    localStorage.setItem(LAST_KEY, String(on))
  } catch {
    // Just offered the other way round next time.
  }
}

/** A video's day with captions on its hook or not, switched on the edit
 *  screen: kept on the video, and remembered for the next questions page. */
export function switchHookCaptions<D extends object>(day: D, on: boolean): D & { hookCaptions: boolean } {
  rememberHookChoice(on)
  return { ...day, hookCaptions: on }
}

/** The videos a switch on the edit screen goes to. Editing several at once,
 *  his answer (2026-12-15): "All of them" - as the questions page asks once
 *  for all. The one on screen, then every other one of its round (CampaignApp
 *  `reviewing`) still to check; one already approved has left the round. */
export function hookRound(current: string, round: readonly string[] | null, stillToCheck: (id: string) => boolean): string[] {
  return [current, ...(round ?? []).filter((id) => id !== current && stillToCheck(id))]
}

/** The rest of the round, switched: Claude reads them again as they are set
 *  now (`start`: CampaignApp.startChecks - one check per thing asked, never
 *  sent twice) `wait` ms after he stops switching, as when the hook changes on
 *  the questions page - switched and back meanwhile, nothing is asked for the
 *  way he took back. */
export function recheckRound(timer: { current: number }, others: readonly string[], start: (ids: readonly string[]) => void, wait: number): void {
  window.clearTimeout(timer.current)
  if (others.length > 0) timer.current = window.setTimeout(() => start(others), wait)
}

/** The words the edit screen puts in front of him: every one with captions on
 *  the hook, else only those said after the headline (captionedIndices).
 *  Every word of the video is kept, fixed or not; what he edits goes back
 *  after the ones left out (`merge`) - those are the first of them, so what
 *  he typed simply follows, however many words it now has. */
export function wordsToCheck(
  all: CaptionWord[],
  keep: Range[],
  hookSec: number,
  hookOn: boolean,
): { all: CaptionWord[]; shown: number[]; merge: (edited: CaptionWord[]) => CaptionWord[] } {
  const shown = hookOn ? all.map((_, i) => i) : captionedIndices(all, keep, hookSec)
  const hidden = all.filter((_, i) => !shown.includes(i))
  const merge = (edited: CaptionWord[]) => [...hidden, ...edited]
  return { all, shown, merge }
}

export type WordsToCheck = ReturnType<typeof wordsToCheck>

/** wordsToCheck as worked out for the phrases in front of him now. */
export interface Checking {
  /** The open edit screen (CampaignApp `reviewing`): a video opened again
   *  starts from its words as they are then. */
  visit: unknown
  /** The video, its cuts, the hook switch: a change to any of them puts new
   *  phrases in front of him (EditScreen starts the captions again). */
  key: string
  words: WordsToCheck
}

/** wordsToCheck, worked out once for each set of phrases the edit screen puts
 *  in front of him - a video opened, its cuts changed, the hook switched - and
 *  kept while he fixes them. Worked out again on every change, a fix (his, or
 *  Claude's) could regroup the phrase where the headline ends and move words
 *  to the other side of `merge` under the phrases he was fixing: they came out
 *  twice ("coffee app coffee app" burned in) or not at all, and an emptied
 *  headline left out every word said under it. */
export function checkingFor(last: Checking | null, visit: unknown, id: string, keep: Range[], hookOn: boolean, work: () => WordsToCheck): Checking {
  const key = JSON.stringify([id, keep, hookOn])
  return last && last.visit === visit && last.key === key ? last : { visit, key, words: work() }
}
