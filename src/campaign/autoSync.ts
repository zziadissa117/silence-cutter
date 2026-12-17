// Sync checked by itself for a recording saved from an app (his ask,
// 2026-12-04): TikTok saves a video filmed with an effect with the picture
// late (lipSync.ts), so a recording that didn't come straight from the
// Camera app has its lips read against its voice before it is made. A
// Camera-app recording is never checked - it takes no longer to make.
//
// Told apart by the tags the Camera app writes into every video it films
// (com.apple.quicktime.make / model: "Apple", "iPhone 16 Pro"); TikTok's
// saved files carry none. The Cutter's own recordings (REC ... from the
// Recorder) are its own and skipped too.
//
// The picture is moved only when the read is sure (lipSync.judge,
// 2026-12-17): a guess moved Emile's videos that were fine. Whatever is
// decided is kept on the video (day.pictureLag, 0 = as filmed) and never
// checked again on top of it - Fix sync's answer included (fixSync.ts).

import { ALL_FORMATS, BlobSource, Input, type MetadataTags } from 'mediabunny'

import { report } from '../report'
import { measureLipSync, summary } from './lipSync'

/** Whether the tags say a phone's camera filmed it. */
export function filmedByCamera(raw: MetadataTags['raw']): boolean {
  if (!raw) return false
  return ['com.apple.quicktime.make', 'com.apple.quicktime.model', 'make', 'model'].some((key) => {
    const value = raw[key]
    return typeof value === 'string' && value.trim() !== ''
  })
}

/** A recording made by the Cutter's own camera. */
export const recordedInCutter = (name: string): boolean => /^REC \d{4}-\d{2}-\d{2} /.test(name)

/** Whether a recording is checked before it is made: not from the Camera
 *  app, not from the Cutter's own camera. */
export async function needsSyncCheck(file: Blob, name: string): Promise<boolean> {
  if (recordedInCutter(name)) return false
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const tags = await input.getMetadataTags().catch(() => null)
    return !filmedByCamera(tags?.raw)
  } finally {
    input.dispose()
  }
}

/** Seconds to take the picture later for this recording: measured for one
 *  saved from an app and moved only when the read is sure (lipSync.judge);
 *  0 for anything else - in sync, not sure, or not checked. Never throws -
 *  a check that fails leaves the video as filmed. */
export async function autoPictureLag(file: Blob, name: string): Promise<number> {
  if (!(await needsSyncCheck(file, name).catch(() => false))) return 0
  try {
    const m = await measureLipSync(file)
    const used = m.verdict === 'off' ? Math.round(m.lag * 100) / 100 : 0
    report({
      kind: 'check',
      phase: 'lip sync',
      message: `${name} (saved from an app): ${summary(m)} · ${used ? `moved ${Math.round(used * 1000)} ms` : `left as filmed - ${m.held.join('; ')}`}`,
    })
    return used
  } catch (error) {
    report({ kind: 'fallback', phase: 'lip sync', message: `${name}: couldn't check by itself - ${error instanceof Error ? error.message : String(error)}` })
    return 0
  }
}

/** Whether the phone's make step checks a video's sync now: its shift was
 *  never decided (Fix sync and the check itself keep theirs on
 *  day.pictureLag, 0 included) and it isn't a raw edit. */
export function syncCheckDue(job: { day?: { pictureLag?: number }; raw?: boolean }): boolean {
  return job.day !== undefined && job.day.pictureLag === undefined && !job.raw
}

/** The picture shift a video is made with: the one already decided for it
 *  - by Fix sync or an earlier check, 0 included - or, never decided, the
 *  automatic check's now. The phone's make step, his Cutter server and the
 *  Two of you takes all go through it, so a decision is never checked
 *  again on top of. */
export async function pictureLagFor(decided: number | undefined, file: Blob, name: string, check: (file: Blob, name: string) => Promise<number> = autoPictureLag): Promise<number> {
  return decided ?? (await check(file, name))
}

/** The picture shift his Cutter server is told to make a video with
 *  (CampaignApp.makeOrderFor): the one decided; else 0 for a recording that
 *  is never checked - the Camera app's or the Cutter's own, told apart here
 *  on the phone, which has it as filmed: the copy his server makes of an
 *  HEVC or HDR recording for its Chrome (server/main.mjs `readable`) loses
 *  the Camera app's tags, so there every one looked saved from an app and
 *  was checked (adversarial test, 2026-12-17); else undefined - checked
 *  there (pictureLagFor). */
export async function orderPictureLag(decided: number | undefined, file: Blob | null, name: string): Promise<number | undefined> {
  if (decided !== undefined || !file) return decided
  return (await needsSyncCheck(file, name).catch(() => true)) ? undefined : 0
}
