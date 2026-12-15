// Which pictures a video is going to show, so one he doesn't want (a photo
// that came up on a word he said in passing) can be left out of that video
// alone, without remaking the rest. A picture appears when its words are
// clearly said (keywords.findNamed); this lists exactly those, with the same
// matching the render uses (moments.wordMoments).

import { findNamed, firing, nameWords, squash } from './keywords'
import type { Angle, BankPicture } from './look'
import type { WordChunk } from '../media/fillerWords'

export interface PictureChoice {
  id: string
  /** What brought it up, for the label. */
  words: string
  image: Blob
}

/** The pictures this video will show: its angle's and the bank's, those whose
 *  words are in what was heard. `skipped` ids are still listed - they are the
 *  ones he can put back. */
export function picturesHeard(angle: Angle, bank: BankPicture[], heard: WordChunk[], campaignId?: string): PictureChoice[] {
  const out: PictureChoice[] = []
  const inScope = bankInScope(bank, campaignId, angle.bank.use)
  const taken = nameWords([...angle.pictures, ...inScope].map((p) => p.words))
  const heardIn = (words: string[]) => firing(findNamed(heard, words, taken), angle.mentions).length > 0
  for (const picture of angle.pictures) {
    if (heardIn(picture.words)) out.push({ id: picture.id, words: picture.words.join(', '), image: picture.image })
  }
  for (const picture of inScope) {
    if (heardIn(picture.words)) out.push({ id: picture.id, words: picture.words.join(', '), image: picture.image })
  }
  return out
}

/** The bank pictures a campaign's video can show: the campaign's own always
 *  (his ask, 2026-11-27: a name on them and "it pops up whenever I say the
 *  word"); the shared bank when the angle uses it, less a shared picture
 *  named like one of the campaign's - one picture for a name, the campaign's
 *  (his report 2026-12-15: Siri came up twice on Money pilot's videos);
 *  never another campaign's. */
export function bankInScope(bank: readonly BankPicture[], campaignId: string | undefined, useShared: boolean): BankPicture[] {
  const own = bank.filter((p) => p.campaignId !== undefined && p.campaignId === campaignId)
  const ownNames = new Set(own.flatMap((p) => p.words.map(squash)).filter((w) => w.length > 0))
  // In the bank's own order, as before.
  return bank.filter((p) => (p.campaignId ? p.campaignId === campaignId : useShared && !p.words.some((w) => ownNames.has(squash(w)))))
}

/** The list without the ids he skipped. */
export function without<T extends { id: string }>(items: T[], skipped: readonly string[] | undefined): T[] {
  if (!skipped || skipped.length === 0) return items
  return items.filter((item) => !skipped.includes(item.id))
}
