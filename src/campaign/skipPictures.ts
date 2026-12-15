// Which pictures a video is going to show, so one he doesn't want (a photo
// that came up on a word he said in passing) can be left out of that video
// alone, without remaking the rest. A picture appears when its words are
// clearly said (keywords.findNamed); this lists exactly those, with the same
// matching the render uses (moments.wordMoments).

import { nameWords, namedIn, ownOverShared } from './keywords'
import type { Angle, BankPicture } from './look'
import type { WordChunk } from '../media/fillerWords'

export interface PictureChoice {
  id: string
  /** What brought it up, for the label. */
  words: string
  image: Blob
}

/** The pictures this video will show: its angle's and the bank's, those
 *  whose names are said (keywords.findNamed), found exactly as the video finds
 *  them (moments.wordMoments: the exact words, then the rough ones; one
 *  picture for one name, the campaign's over a shared one; the same `taken`
 *  words, from the whole bank). `skipped` ids are still listed - they are the
 *  ones he can put back. */
export function picturesHeard(
  angle: Angle,
  bank: BankPicture[],
  plan: { words: WordChunk[]; spoken?: WordChunk[] },
  campaignId?: string,
  videos: readonly { words: string[] }[] = [],
): PictureChoice[] {
  const out: PictureChoice[] = []
  const taken = nameWords([...angle.pictures, ...bank, ...videos].map((p) => p.words))
  const said = namedIn(plan, angle.mentions, taken)
  for (const picture of angle.pictures) {
    if (said(picture.words).length > 0) out.push({ id: picture.id, words: picture.words.join(', '), image: picture.image })
  }
  // The campaign's own pictures always; the shared bank when the angle uses
  // it; never another campaign's (look.videoLook).
  const inScope = bank.filter((p) => (p.campaignId ? p.campaignId === campaignId : angle.bank.use))
  for (const picture of ownOverShared(inScope)) {
    if (said(picture.words).length > 0) out.push({ id: picture.id, words: picture.words.join(', '), image: picture.image })
  }
  return out
}

/** The list without the ids he skipped. */
export function without<T extends { id: string }>(items: T[], skipped: readonly string[] | undefined): T[] {
  if (!skipped || skipped.length === 0) return items
  return items.filter((item) => !skipped.includes(item.id))
}
