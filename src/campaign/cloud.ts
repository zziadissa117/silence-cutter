// The shared login: one name and password that he and his friend both sign
// in with, so their campaigns, angles and picture bank are the same on both
// phones, and backed up.
//
// Local first, like everything else here: every change lands on the phone
// and is usable at once, then goes to the shared login in the background -
// and waits in a queue when there is no signal. Coming the other way, a
// change is taken when it is newer than what the phone has. Two edits to the
// same campaign: the later one wins.
//
// Videos never go anywhere. Only the setups, and the logos, pictures and
// sounds in them - which travel as files named by the hash of their contents,
// so the same picture is only ever uploaded once.
//
// Signed in stays signed in: the token is kept on the phone until he signs
// out, however often the app is closed.

import {
  applyRemote,
  cacheFile,
  cachedFile,
  enqueueEverything,
  forgetUploads,
  getMeta,
  markSent,
  markUploaded,
  outboxEntries,
  setMeta,
  storedRow,
  type OutboxEntry,
  type StoredFile,
  type StoredRow,
} from './store'
import { SERVER_MODE } from './serverFlag'
import { FUNCTIONS_URL, PUBLISHABLE_KEY } from '../config'
import { report } from '../report'

const FUNCTION_URL = `${FUNCTIONS_URL}/cutter`

const SESSION_KEY = 'cutter.session'
/** Fired on window whenever the signed-in state changes, so the login gate
 *  puts the sign-in page back the moment a session ends - whether he signed
 *  out or the server stopped accepting the token. */
export const SESSION_EVENT = 'cutter:session'
const LAST_PULL = 'lastPull'

export interface Session {
  name: string
  token: string
  /** A login for Trial reels and nothing else (made that way in People):
   *  the app shows only them. The server refuses the rest anyway. */
  only?: 'trial'
}

export function currentSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

function keepSession(session: Session | null): void {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // Storage blocked: signed in for this visit only.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EVENT))
}

export class CloudError extends Error {}

/** fetch, with a lost connection said plainly. */
async function reach(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    throw new CloudError('No connection. Your changes are kept and go when there is signal.')
  }
}

async function call<T>(action: string, body: Record<string, unknown>): Promise<T> {
  let response: Response
  try {
    response = await fetch(FUNCTION_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: PUBLISHABLE_KEY },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new CloudError('No connection. Your changes are kept and go when there is signal.')
  }
  const json = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) {
    if (json.error === 'signed-out') {
      // Asked once more before he is put back on the sign-in page: a
      // server that stumbled once must never sign him out (his report,
      // 2026-12-04).
      if (await stillSignedOut(body.token)) {
        keepSession(null)
        throw new CloudError('signed-out')
      }
      throw new CloudError('The server is busy for a moment. Your changes are kept and go shortly.')
    }
    throw new CloudError(json.error ?? `The server said ${response.status}.`)
  }
  return json
}

/** Whether the server says this token is no good a second time, a little
 *  later - anything else (an answer, no connection) keeps him signed in. */
async function stillSignedOut(token: unknown): Promise<boolean> {
  if (typeof token !== 'string') return true
  await new Promise((r) => setTimeout(r, 2000))
  try {
    const again = await fetch(FUNCTION_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: PUBLISHABLE_KEY },
      body: JSON.stringify({ action: 'whoami', token }),
    })
    if (again.ok) return false
    const json = (await again.json().catch(() => ({}))) as { error?: string }
    return json.error === 'signed-out'
  } catch {
    return false
  }
}

/** One of the shared login's other questions (the music bank's), asked with
 *  this phone's login; null when it is not signed in. */
export async function askShared<T>(action: string, body: Record<string, unknown> = {}): Promise<T | null> {
  const session = currentSession()
  if (!session) return null
  return call<T>(action, { token: session.token, ...body })
}

/** Signs in. Logins cannot be created from here: the server has the one login
 *  and an admin backup, and says "Wrong login or password" to anything else.
 *  The first sign-in on a phone also sends everything already on it, so
 *  nothing set up before signing in is left behind. */
export async function signIn(name: string, password: string): Promise<Session> {
  const { token, name: signedAs, only } = await call<{ token: string; name: string; only?: string }>('login', { name, password, device: thisDevice() })
  const session: Session = { name: signedAs, token, ...(only === 'trial' ? { only: 'trial' as const } : {}) }
  keepSession(session)
  await setMeta(LAST_PULL, null)
  // A login has its own storage: nothing is there yet, whatever was sent
  // under another.
  await forgetUploads()
  await enqueueEverything()
  return session
}

/** A one-time sign-in link opened (his ask, 2026-10-29): the password the
 *  new person chose, and their own login is theirs. Nothing on this phone is
 *  sent up: a link opened on a phone that already holds someone's setups
 *  must not hand them to the new login. */
export async function acceptInvite(code: string, password: string): Promise<Session> {
  const { token, name, only } = await call<{ token: string; name: string; only?: string }>('accept-invite', { code, password, device: thisDevice() })
  const session: Session = { name, token, ...(only === 'trial' ? { only: 'trial' as const } : {}) }
  keepSession(session)
  await setMeta(LAST_PULL, null)
  return session
}

const DEVICE_KEY = 'cutter.device'

/** This phone's own id, made once and kept: a login made with a link is tied
 *  to the phones it signs in on (cutter function, cutter_devices). */
export function thisDevice(): { id: string; name: string } {
  let id: string | null = null
  try {
    id = localStorage.getItem(DEVICE_KEY)
  } catch {
    // Private window: a new id this time.
  }
  if (!id || !/^[\w-]{16,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    try {
      localStorage.setItem(DEVICE_KEY, id)
    } catch {
      // Kept for this page only.
    }
  }
  return { id, name: deviceName(navigator.userAgent, window.matchMedia?.('(display-mode: standalone)').matches === true) }
}

/** "iPhone · Home Screen app", "Mac · Chrome" - what the owner reads. */
export function deviceName(agent: string, standalone: boolean): string {
  const kind = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Macintosh/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : 'Computer'
  const how = standalone ? 'Home Screen app' : /CriOS|Chrome/.test(agent) ? 'Chrome' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Safari/.test(agent) ? 'Safari' : 'browser'
  return `${kind} · ${how}`
}

/** A login he made with a link: its name, whether the link was opened, until
 *  when an unopened one works, and the phones it is on. */
export interface Person {
  name: string
  status: 'active' | 'invited' | 'paused'
  until: string | null
  since: string
  devices?: { id: string; name: string; firstSeen: string; lastSeen: string }[]
  /** Trial reels are on for this login (his own always has them). */
  trial?: boolean
  /** Made for Trial reels and nothing else. */
  only?: 'trial'
  /** A partner: their warm-up ideas first, up without waiting. */
  partner?: boolean
}

/** Trial reels on or off for a login he made (the main login only). */
export async function setTrialReels(name: string, on: boolean): Promise<Person[]> {
  return (await askShared<{ people: Person[] }>('trial', { name, on }))?.people ?? []
}

/** A partner (Ilyan): their warm-up ideas come first, after his own, and go
 *  up without waiting for his OK. */
export async function setPartner(name: string, on: boolean): Promise<Person[]> {
  return (await askShared<{ people: Person[] }>('partner', { name, on }))?.people ?? []
}

/** Pauses a login he made (every call refused, its data kept), or lets it go. */
export async function pauseLogin(name: string, paused: boolean): Promise<Person[]> {
  return (await askShared<{ people: Person[] }>('pause', { name, paused }))?.people ?? []
}

/** Signs one phone out of a login he made, at once. */
export async function removeDevice(name: string, device: string): Promise<Person[]> {
  return (await askShared<{ people: Person[] }>('remove-device', { name, device }))?.people ?? []
}

/** Makes a one-time sign-in link for a new login (the main login only). */
export async function makeInvite(name: string, only?: 'trial'): Promise<{ code: string; until: string }> {
  const out = await askShared<{ code: string; until: string }>('invite', { name, ...(only ? { only } : {}) })
  if (!out) throw new CloudError('Sign in first.')
  return out
}

/** The logins he made; null when this isn't the main login. */
export async function listPeople(): Promise<Person[] | null> {
  try {
    return (await askShared<{ people: Person[] }>('people'))?.people ?? null
  } catch {
    return null
  }
}

/** The address a link's code is opened at: this app, with ?invite=. */
export function inviteLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}?invite=${encodeURIComponent(code)}`
}

/** The code of a sign-in link this page was opened with, if any. */
export function inviteInAddress(): string | null {
  return new URLSearchParams(window.location.search).get('invite')
}

export function signOut(): void {
  keepSession(null)
  void setMeta(LAST_PULL, null)
}

// --- Files -------------------------------------------------------------------

type FileRef = { ref: string; type: string }

function isStoredFile(value: unknown): value is StoredFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as StoredFile).bytes instanceof ArrayBuffer &&
    typeof (value as StoredFile).type === 'string'
  )
}

function isFileRef(value: unknown): value is FileRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as FileRef).ref === 'string' &&
    /^[0-9a-f]{64}$/.test((value as FileRef).ref) &&
    typeof (value as FileRef).type === 'string'
  )
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A copy of `value` with every file swapped for a reference to it, and the
 *  files it referred to. */
async function toWire(value: unknown, files: Map<string, StoredFile>): Promise<unknown> {
  if (isStoredFile(value)) {
    const sha = await sha256(value.bytes)
    files.set(sha, value)
    return { ref: sha, type: value.type }
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => toWire(v, files)))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = await toWire(v, files)
    return out
  }
  return value
}

function refsIn(value: unknown, into = new Set<string>()): Set<string> {
  if (isFileRef(value)) into.add(value.ref)
  else if (Array.isArray(value)) value.forEach((v) => refsIn(v, into))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => refsIn(v, into))
  return into
}

function fromWire(value: unknown, files: Map<string, StoredFile>): unknown {
  if (isFileRef(value)) {
    const file = files.get(value.ref)
    if (!file) throw new CloudError('A shared picture or sound could not be fetched.')
    return file
  }
  if (Array.isArray(value)) return value.map((v) => fromWire(v, files))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = fromWire(v, files)
    return out
  }
  return value
}

async function upload(token: string, files: Map<string, StoredFile>): Promise<void> {
  const waiting: { sha: string; file: StoredFile }[] = []
  for (const [sha, file] of files) {
    const cached = await cachedFile(sha)
    if (cached?.uploaded) continue
    if (!cached) await cacheFile({ sha, bytes: file.bytes, type: file.type, uploaded: false })
    waiting.push({ sha, file })
  }
  if (waiting.length === 0) return
  const { uploads } = await call<{ uploads: { sha: string; url: string }[] }>('upload-urls', {
    token,
    files: waiting.map((w) => ({ sha: w.sha })),
  })
  const urls = new Map(uploads.map((u) => [u.sha, u.url]))
  for (const { sha, file } of waiting) {
    const url = urls.get(sha)
    if (url) {
      const form = new FormData()
      form.append('cacheControl', '31536000')
      form.append('', new Blob([file.bytes], { type: file.type }))
      const response = await reach(url, { method: 'PUT', body: form, headers: { apikey: PUBLISHABLE_KEY, 'x-upsert': 'false' } })
      if (!response.ok) {
        // A file already there answers "Duplicate" / "already exists" - and,
        // named by its contents, it is the same file. Anything else is a
        // real failure, and the picture is tried again next time.
        const said = await response.text().catch(() => '')
        if (!/duplicate|already exists/i.test(said)) {
          throw new CloudError(`A picture could not be sent (${response.status}).`)
        }
      }
    }
    await markUploaded(sha)
  }
}

async function download(token: string, shas: Set<string>): Promise<Map<string, StoredFile>> {
  const files = new Map<string, StoredFile>()
  const missing: string[] = []
  for (const sha of shas) {
    const cached = await cachedFile(sha)
    if (cached) files.set(sha, { bytes: cached.bytes, type: cached.type })
    else missing.push(sha)
  }
  if (missing.length === 0) return files
  const { urls } = await call<{ urls: Record<string, string> }>('download-urls', { token, shas: missing })
  for (const sha of missing) {
    const url = urls[sha]
    if (!url) continue
    const response = await reach(url)
    if (!response.ok) continue
    const blob = await response.blob()
    const bytes = await blob.arrayBuffer()
    if ((await sha256(bytes)) !== sha) continue
    const file = { bytes, type: blob.type }
    await cacheFile({ sha, ...file, uploaded: true })
    files.set(sha, file)
  }
  return files
}

// --- Sync --------------------------------------------------------------------

interface WireItem {
  kind: 'campaign' | 'bank'
  id: string
  data: unknown
  updated_at: number
  deleted: boolean
}

async function pushAll(token: string): Promise<void> {
  const entries = await outboxEntries()
  for (let i = 0; i < entries.length; i += 20) {
    const batch = entries.slice(i, i + 20)
    const files = new Map<string, StoredFile>()
    const items: WireItem[] = []
    const sent: OutboxEntry[] = []
    for (const entry of batch) {
      if (entry.deleted) {
        items.push({ kind: entry.kind, id: entry.id, data: null, updated_at: entry.updatedAt, deleted: true })
        sent.push(entry)
        continue
      }
      const row: StoredRow | undefined = await storedRow(entry.kind, entry.id)
      if (!row) {
        // Deleted since it was queued; the deletion has its own entry.
        await markSent(entry)
        continue
      }
      items.push({ kind: entry.kind, id: entry.id, data: await toWire(row, files), updated_at: entry.updatedAt, deleted: false })
      sent.push(entry)
    }
    // Files first, so a campaign never arrives before its pictures.
    await upload(token, files)
    if (items.length > 0) await call('push', { token, items })
    for (const entry of sent) await markSent(entry)
  }
}

/** How far back each sync looks again. A change is stamped with the time the
 *  server handled it, not the time it was saved, so one saved while the other
 *  phone was reading could land just behind where that phone had read to -
 *  and never reach it. Taking anything twice is harmless: a change is only
 *  ever kept when it is newer than what is here (applyRemote). */
export const PULL_OVERLAP_MS = 120_000

/** Where to ask from: a little before where the last sync read to. */
export function pullFrom(since: string | null): string | null {
  const at = since ? Date.parse(since) : NaN
  return Number.isFinite(at) ? new Date(at - PULL_OVERLAP_MS).toISOString() : since
}

/** Read to the later of the two - so looking back never moves it back. */
export function readTo(since: string | null, until: string | null): string | null {
  if (!until) return since
  if (!since) return until
  return Date.parse(until) > Date.parse(since) ? until : since
}

async function pullAll(token: string): Promise<boolean> {
  let since = await getMeta(LAST_PULL)
  let changed = false
  // Where the next pull picks up when an item could not be taken: see below.
  let stuckAt: string | null = null
  // Only the first page looks back; the pages after it carry straight on.
  let ask = pullFrom(since)
  for (;;) {
    const { items, until } = await call<{
      items: (WireItem & { server_at: string })[]
      until: string | null
    }>('pull', { token, since: ask })
    for (const item of items) {
      try {
        const updatedAt = Number(item.updated_at)
        if (item.deleted || item.data === null) {
          changed = (await applyRemote(item.kind, item.id, updatedAt, null)) || changed
          continue
        }
        const files = await download(token, refsIn(item.data))
        const row = fromWire(item.data, files) as StoredRow
        changed = (await applyRemote(item.kind, item.id, updatedAt, row)) || changed
      } catch (error) {
        // An item whose picture or sound could not be fetched is left for
        // next time: the pull picks up just before it, while everything
        // after it still arrives now. One such item used to stop every item
        // behind it, for ever - "Not synced" on the screen and the friend's
        // changes never coming.
        if (!(error instanceof CloudError)) throw error
        const at = Date.parse(item.server_at)
        stuckAt ??= Number.isFinite(at) ? new Date(at - 1).toISOString() : since
        report({ page: 'campaign', kind: 'failed', phase: 'sync', message: `A shared ${item.kind} was left for next time: ${error.message}` })
      }
    }
    const next = readTo(since, stuckAt ?? until)
    if (next && next !== since) await setMeta(LAST_PULL, next)
    since = next
    if (items.length < 1000) break
    ask = until
  }
  return changed
}

export type SyncState =
  | { kind: 'signed-out' }
  | { kind: 'syncing' }
  | { kind: 'synced'; at: number }
  | { kind: 'waiting'; reason: string }

let running: Promise<boolean> | null = null
let again = false

/** Sends what is waiting and takes what is new. Says whether anything on
 *  this phone changed. One at a time; a call while one runs makes it go
 *  round once more. */
export function syncNow(): Promise<boolean> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    let changed = false
    try {
      do {
        again = false
        const session = currentSession()
        if (!session) return changed
        // The Cutter server only reads the campaigns: what is set is the phones'.
        if (!SERVER_MODE) await pushAll(session.token)
        changed = (await pullAll(session.token)) || changed
      } while (again)
      return changed
    } finally {
      running = null
    }
  })()
  return running
}
