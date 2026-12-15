// Back from the edit screen to the questions page - his words (2026-12-15):
// "Back from the edit screen goes back to the questions page, not to the home
// screen." Come from the questions page (Edit, Edit N, a video just
// recorded), Back reopens it for that video and the rest of its round still
// to check, with all he did on the edit screen kept (CampaignApp.keepEdit)
// and Claude's check of the captions not asked again (captionCheck.ts). Any
// other way in - a set-up row's Edit, the Timeline editor, Edit again from
// Posts, Trybe's Edit - Back is the Videos list, as before.
//
// Once an edit is kept, what came up by itself is on the video's timeline as
// his own (day.picturesByHand): the questions page lists those pictures from
// there, and a new "Goes to" takes the old campaign's off for the new one's.

import type { ManualPicture } from './manualPictures'

/** The questions page Back on the edit screen reopens: the round's videos
 *  still to check, this one first - or null, the Videos list. */
export function backFromEdit(round: readonly string[] | null, fromQuestions: boolean, stillToCheck: (id: string) => boolean): string[] | null {
  if (!fromQuestions || !round) return null
  const ids = round.filter(stillToCheck)
  return ids.length > 0 ? ids : null
}

/** The picture an item on a timeline came up for by itself - its angle's or
 *  the picture bank's (CampaignApp.autoOverlaysFor: `auto-p-`/`auto-b-`). */
export function autoPictureOf(item: ManualPicture): string | undefined {
  return /^auto-[pb]-(.+)-\d+$/.exec(item.id)?.[1]
}

/** The bank video an item on a timeline popped up for by itself (`auto-v-`). */
export function autoVideoOf(item: ManualPicture): string | undefined {
  return /^auto-v-(.+)-\d+$/.exec(item.id)?.[1]
}

/** Came up by itself: a picture on its words, or a bank video popping up. */
export const cameByItself = (item: ManualPicture): boolean => autoPictureOf(item) !== undefined || autoVideoOf(item) !== undefined

/** The pictures that came up by themselves still on a timeline. */
export function picturesOn(items: readonly ManualPicture[] | undefined): Set<string> {
  return new Set((items ?? []).flatMap((item) => autoPictureOf(item) ?? []))
}

/** A kept edit's day when the video goes to another campaign or angle: what
 *  came up by itself for the old one (`offered`, worked out as if never
 *  edited) is taken off its timeline - his own items stay - and comes up
 *  again for the new one, as on a video never edited; a picture or bank
 *  video he took off the timeline stays left out. `dropped`: the items taken
 *  off, their kept files to let go. */
export function forNewPlace<D extends { overlays?: ManualPicture[]; picturesByHand?: boolean; skipPictures?: string[]; skipPops?: string[] }>(
  day: D,
  offered: readonly ManualPicture[],
): { day: D; dropped: ManualPicture[] } {
  if (!day.picturesByHand) return { day, dropped: [] }
  const items = day.overlays ?? []
  const own = items.filter((item) => !cameByItself(item))
  const dropped = items.filter(cameByItself)
  const keptPictures = picturesOn(items)
  const keptVideos = new Set(items.flatMap((item) => autoVideoOf(item) ?? []))
  const offeredPictures = new Set(offered.flatMap((item) => autoPictureOf(item) ?? []))
  const offeredVideos = new Set(offered.flatMap((item) => autoVideoOf(item) ?? []))
  const skipPictures = [...new Set([...(day.skipPictures ?? []), ...[...offeredPictures].filter((id) => !keptPictures.has(id))])]
  const skipPops = [...new Set([...(day.skipPops ?? []), ...[...offeredVideos].filter((id) => !keptVideos.has(id))])]
  return {
    day: {
      ...day,
      overlays: own.length > 0 ? own : undefined,
      picturesByHand: undefined,
      skipPictures: skipPictures.length > 0 ? skipPictures : undefined,
      skipPops: skipPops.length > 0 ? skipPops : undefined,
    },
    dropped,
  }
}
