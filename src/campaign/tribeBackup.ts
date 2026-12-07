// Trybe videos backed up on his own Cutter server (his ask, 2026-11-27: "back
// up Trybe videos to the server too"). The phone stays first (rule 5): a
// Trybe video is kept here as before, and once his server is connected
// (Settings -> Server) each one goes up by itself as three files - the
// finished video, its recording while Tribe hasn't approved it, and its row
// (the words heard, his edits) so it can be edited again on a phone that lost
// it. Only to his own server (AGENTS.md rule 4), kept there until he approves
// (the recording goes) or deletes it (all of it goes); the server never
// sweeps them (server/main.mjs `isBackup`).

import { downloadFile } from './talkLink'
import { call, sendBlob, serverFiles, serverUrl } from './serverLink'
import { ownFile, type ManualPicture } from './manualPictures'
import { loadHeldVideo, loadOverlayFile, loadRecording, markTribeBackedUp, restoreTribe, saveOverlayFile, tribeKept, tribeRow, type PendingJob, type StoredJob } from './store'

const PREFIX = 'tribe-'

/** A job id as the server's file names take it (letters, digits, - and _). */
function slug(jobId: string): string {
  return jobId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)
}

/** The three files a Trybe video is kept as on the server. */
export function backupIds(jobId: string): { video: string; recording: string; row: string } {
  const base = `${PREFIX}${slug(jobId)}`
  return { video: `${base}-video`, recording: `${base}-rec`, row: `${base}-meta` }
}

/** A picture, video or sound he put on a Trybe video, kept with it: its file
 *  on the server, beside the video's own (his report, 2026-12-07: brought
 *  back, what he put on was on the timeline but not on the video). Within
 *  the server's 80 characters: the overlay as 8 letters of its id's hash. */
export function overlayBackupId(jobId: string, overlayId: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < overlayId.length; i++) {
    h ^= overlayId.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `${PREFIX}${slug(jobId)}-o${h.toString(16).padStart(8, '0')}`
}

/** Whether a server file is one of this video's overlays - exactly, never a
 *  file of another video whose id starts the same. */
export function isOverlayOf(jobId: string, fileId: string): boolean {
  const base = `${PREFIX}${slug(jobId)}-o`
  return fileId.startsWith(base) && /^[0-9a-f]{8}$/.test(fileId.slice(base.length))
}

/** The type a kept overlay file is read back as: his own file's, else a bank
 *  picture's or bank video's copy (store.keepCopiesFor). */
function keptType(m: ManualPicture): string | null {
  return ownFile(m) ?? (m.source.kind === 'bank' ? 'image/png' : m.source.kind === 'video' ? 'video/mp4' : null)
}

/** The Trybe videos the server holds that this phone doesn't (a wiped phone,
 *  another phone of the same login): their row files' ids. */
export function onlyOnServer(files: Readonly<Record<string, unknown>>, here: readonly string[]): string[] {
  const mine = new Set(here.map((id) => backupIds(id).row))
  return Object.keys(files).filter((id) => id.startsWith(PREFIX) && id.endsWith('-meta') && !mine.has(id))
}

/** Whether this go of a video still needs to go up. */
export function needsBackup(row: Pick<PendingJob, 'tribe' | 'version'>): boolean {
  return Boolean(row.tribe) && row.tribe?.backedUp !== (row.version ?? 1)
}

export const backupOn = (): boolean => Boolean(serverUrl())

/** One Trybe video up to the server, what it hasn't got of it. */
export async function backUp(jobId: string, files?: Record<string, { size: number }>): Promise<void> {
  const row = await tribeRow(jobId)
  if (!row) return
  const there = files ?? (await serverFiles())
  const ids = backupIds(jobId)
  const video = await loadHeldVideo(jobId)
  if (video && there[ids.video]?.size !== video.size) await sendBlob(ids.video, `${row.fileName}.mp4`, 'video/mp4', video)
  if (!row.tribe?.approvedAt) {
    const recording = await loadRecording(jobId)
    if (recording && there[ids.recording]?.size !== recording.size) {
      await sendBlob(ids.recording, row.fileName, recording.type || 'video/quicktime', recording)
    }
  } else if (there[ids.recording]) {
    await forget(ids.recording)
  }
  for (const m of row.day?.overlays ?? []) {
    const type = keptType(m)
    const file = type ? await loadOverlayFile(jobId, m.id, type).catch(() => null) : null
    const id = overlayBackupId(jobId, m.id)
    if (file && there[id]?.size !== file.size) await sendBlob(id, `${m.id}`, type!, file)
  }
  const { addedAt: _added, ...kept } = row
  await sendBlob(ids.row, `${row.fileName}.json`, 'application/json', new Blob([JSON.stringify(kept)], { type: 'application/json' }))
  await markTribeBackedUp(jobId, row.version ?? 1)
}

/** Every Trybe video not backed up yet, one after another. Says how many
 *  couldn't go up (no signal, a full disk) - tried again next time. */
export async function backUpAll(rows: readonly PendingJob[]): Promise<number> {
  if (!backupOn()) return 0
  const waiting = rows.filter(needsBackup)
  if (waiting.length === 0) return 0
  let files: Record<string, { size: number }>
  try {
    files = await serverFiles()
  } catch {
    return waiting.length
  }
  let missed = 0
  for (const row of waiting) {
    try {
      await backUp(row.id, files)
    } catch {
      missed++
    }
  }
  return missed
}

const forget = (id: string) => call('DELETE', `/files/${encodeURIComponent(id)}`).catch(() => undefined)

/** Approved: the server lets go of its recording (the video stays). */
export async function approvedOnServer(jobId: string): Promise<void> {
  if (backupOn()) await forget(backupIds(jobId).recording)
}

/** Deleted: the server lets go of all of it. */
export async function deleteFromServer(jobId: string): Promise<void> {
  if (!backupOn()) return
  const ids = backupIds(jobId)
  const overlays = Object.keys(await serverFiles().catch(() => ({}))).filter((id) => isOverlayOf(jobId, id))
  await Promise.all([forget(ids.video), forget(ids.recording), forget(ids.row), ...overlays.map(forget)])
}

/** A Trybe video only on the server, as listed: its row read back. */
export async function serverOnly(): Promise<StoredJob[]> {
  if (!backupOn()) return []
  const files = await serverFiles()
  // Every Trybe video on this phone, those being edited again too (his
  // report, 2026-12-06: one being edited showed as "on your server, not on
  // this phone" - its made time is cleared while it is edited).
  const here = (await tribeKept()).map((r) => r.id)
  const rows: StoredJob[] = []
  for (const id of onlyOnServer(files, here)) {
    try {
      const row = JSON.parse(await (await downloadFile(id)).text()) as StoredJob
      if (row?.id && row.tribe) rows.push(row)
    } catch {
      // Read next time.
    }
  }
  return rows
}

/** A Trybe video from the server back onto this phone. */
export async function bringBack(row: StoredJob): Promise<void> {
  const ids = backupIds(row.id)
  const video = await downloadFile(ids.video)
  const recording = row.tribe?.approvedAt ? null : await downloadFile(ids.recording).catch(() => null)
  await restoreTribe({ ...row, tribe: { ...row.tribe, backedUp: row.version ?? 1 } }, video, recording)
  // What he put on it, back with it.
  for (const m of row.day?.overlays ?? []) {
    if (!keptType(m)) continue
    const file = await downloadFile(overlayBackupId(row.id, m.id)).catch(() => null)
    if (file && file.size > 0) await saveOverlayFile(row.id, m.id, file).catch(() => {})
  }
}
