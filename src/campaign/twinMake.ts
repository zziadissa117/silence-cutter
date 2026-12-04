// Two of you, made at once (his ask, 2026-12-04: "I want the videos to be
// made instantly ... treat it like an editor, but keep it in the Batch
// tab"): like his friend's Trybe videos, they are never posted and never
// scheduled - "Make them now" on the format's card makes every pair not
// made yet, first in the phone's line, and each is kept on the phone in the
// card's grid to watch and save (store.holdMade, as Variations are). No
// Claude anywhere: no caption check, no post text.

import { formatBank, headlinesToMix, looksToMix, todayHere, type BatchBank, type BatchFormat, type BatchPick } from './batch'
import { videoOf, type BatchVideo } from './batchRun'

/** Which pair a made video is: its format, its left take and right take. */
export const pairCombo = (formatId: string, left: string, right: string) => `twin:${formatId}:${left}+${right}`

/** The format's pairs not made yet nor being made. */
export function pairsToMake(format: BatchFormat, taken: ReadonlySet<string>): { left: string; right: string }[] {
  return (format.pairs ?? []).filter((p) => !taken.has(pairCombo(format.id, p.left, p.right)))
}

/** The videos of these pairs, made as a batch's are (batchRun.videoOf): the
 *  format's headlines, looks and songs taken in turn; nothing scheduled - the
 *  date and time only say when he asked. Each says it is kept, not sent. */
export function twinVideos(
  bank: BatchBank,
  format: BatchFormat,
  pairs: readonly { left: string; right: string }[],
  { id = `t-${Date.now().toString(36)}`, now = new Date(), from = 0 }: { id?: string; now?: Date; from?: number } = {},
): BatchVideo[] {
  const sub = formatBank(bank, format)
  const date = todayHere(now)
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const headlines = headlinesToMix(sub)
  const looks = looksToMix(sub)
  return pairs.flatMap((pair, i) => {
    if (!sub.reactions.some((r) => r.id === pair.left) || !sub.products.some((r) => r.id === pair.right)) return []
    // Taken in turn across everything made so far (`from`), not only this tap.
    const n = from + i
    const pick: BatchPick = {
      reaction: pair.left,
      product: pair.right,
      headline: headlines.length > 0 ? headlines[n % headlines.length] : '',
      music: sub.music.length > 0 ? sub.music[n % sub.music.length].id : null,
      ...(looks.length > 0 ? { look: looks[n % looks.length].look } : {}),
    }
    const video = videoOf(sub, pick, { date, time }, { id, seed: `${id}-${i}`, size: pairs.length, ending: false, format: format.id })
    return [{ ...video, batch: { ...video.batch, kept: { combo: pairCombo(format.id, pair.left, pair.right) } } }]
  })
}
