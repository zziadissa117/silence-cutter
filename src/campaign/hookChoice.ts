// Captions on the hook - the start of a video, while its headline is up - or
// not. Asked on the questions page (CheckQuestions) and switched on the edit
// screen too (his ask, 2026-12-15: "Captions on the hook: this option should
// also be in the edit screen, not only on the questions page"). Whichever he
// used last, the answer is the one the next questions page offers first, so
// one tap on Next keeps it.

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
