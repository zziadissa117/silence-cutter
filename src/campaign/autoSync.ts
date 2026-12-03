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

import { ALL_FORMATS, BlobSource, Input, type MetadataTags } from 'mediabunny'

import { report } from '../report'
import { IN_SYNC, measureLipSync } from './lipSync'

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
 *  saved from an app, 0 for anything else, or when not clearly off. Never
 *  throws - a check that fails leaves the video as filmed. */
export async function autoPictureLag(file: Blob, name: string): Promise<number> {
  if (!(await needsSyncCheck(file, name).catch(() => false))) return 0
  try {
    const m = await measureLipSync(file)
    const ms = Math.round(m.lag * 1000)
    const used = m.sure && Math.abs(m.lag) >= IN_SYNC ? Math.round(m.lag * 100) / 100 : 0
    report({
      kind: 'check',
      phase: 'lip sync',
      message: `${name} (saved from an app): picture ${ms >= 0 ? 'behind' : 'ahead of'} the voice by ${Math.abs(ms)} ms · fit ${m.score.toFixed(2)} (${m.atZero.toFixed(2)} as filmed) · face seen ${Math.round(m.seen * 100)}% · ${used ? `moved ${Math.round(used * 1000)} ms` : 'left as filmed'}`,
    })
    return used
  } catch (error) {
    report({ kind: 'fallback', phase: 'lip sync', message: `${name}: couldn't check by itself - ${error instanceof Error ? error.message : String(error)}` })
    return 0
  }
}
