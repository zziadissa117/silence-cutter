// The silence cutter's shared login and sync.
//
// One login - a name and a password - that he and his friend both use, so
// their campaigns, angles and picture bank are the same on both phones and
// backed up. Videos never come here; only the setups and their pictures and
// sounds do.
//
// Deliberately not Supabase Auth: that is the planner's, needs an email, and
// sharing it would hand the friend the planner too - pay rates, account
// passwords. This is a separate, smaller thing, and the only way into the
// cutter_* tables and the cutter-files bucket (which have no policies at
// all). Deployed with verify_jwt off: the login is checked here instead.
//
// CLOSED: this backend does not create logins from a sign-in. There is the
// owner's login (the oldest space), the admin backup (below), and the logins
// the owner makes with a one-time link (invite.ts, his ask on 2026-10-29):
// only a signed-in owner can make one, the link works once within 48 hours,
// and the person who opens it gets their own space and picks the password.
// `create` is ignored. Anyone else who calls login gets the same answer a
// wrong password gets, so nothing says which names exist.
//
// The admin backup is a second way into the SAME space - not a second space,
// which would be empty and useless as a backup. Its name is `admin` and its
// password is the project secret CUTTER_ADMIN_PASSWORD, set in the Supabase
// dashboard: it is never stored in the database, never in this code, and with
// no secret set there is no admin at all. It has its own failure counter
// (cutter_config admin_failed / admin_locked_until), so locking the main login
// out never locks the admin out too.
//
// Actions, all POST with a JSON body:
//   login          { name, password }           -> { token, name }
//   invite         { token, name, only? }       -> { code, until }  owner only: a one-time link's code;
//                  only: 'trial' makes a login for Trial reels and nothing else (cutter_config `trial-only`)
//   accept-invite  { code, password }           -> { token, name }  the link opened: once, within 48 h
//   people         { token }                    -> { people }       owner only: the logins he made, with their phones
//   pause          { token, name, paused }      -> { people }       owner only: a login stopped, or let go again
//   remove-device  { token, name, device }      -> { people }       owner only: a phone signed out of a login
//   trial          { token, name, on }          -> { people }       owner only: Trial reels on or off for a login
//                  (cutter_config `trial-reels`, the space ids the posting function lets post them - postiz/trial.ts)
//   server-ping    { token, profile, ... }      -> { ok }           the Cutter server's "still here", every 10 min
// A login made with a link is tied to its phones (cutter_devices): every
// sign-in names the phone, its token carries it, at most MAX_DEVICES at once,
// and the owner is told of each new one. The owner's own login is not limited.
//   pull           { token, since? }            -> { items, until }
//   push           { token, items }             -> { accepted }
//   upload-urls    { token, files: [{ sha }] }  -> { uploads: [{ sha, url }] }
//   download-urls  { token, shas }              -> { urls: { [sha]: url } }
//   songs          { token }                    -> { songs }        the shared music bank (songs.ts)
//   song-upload    { token, sha }               -> { url | null }   null: the file is there already
//   add-song       { token, song }              -> { song }         the one kept: an earlier copy of it, if any
//   rename-song    { token, id, name }          -> { song }
//   remove-song    { token, id }                -> { removed }
//   song-urls      { token, shas }              -> { urls: { [sha]: url } }
//   report         { reports: [...], token? }    -> { stored }
//   share-start    { token, keys }              -> { shareId, uploads } the owner shares a format (shares.ts)
//   format-publish { token, shareId, pack, replaces? } -> { ok }   on everyone's list (owner)
//   format-unshare { token, shareId }           -> { ok }           off it, files gone (owner)
//   formats-shared { token }                    -> { formats }      every shared format (any login)
//   share-urls     { token, shareId, keys }     -> { urls }         a shared format's files (any login)
//   bot-status     { token }                    -> { on, made?, used? } owner only: the CUTTER bot's link (../bot)
//   bot-link       { token }                    -> { key, made }    owner only: a new bot link, the old one stops
//   bot-off        { token }                    -> { on: false }    owner only: the bot link stops at once
//
// "report" is how a phone says a video failed - and a phone that is not
// signed in fails too, so it takes a login's reports as they come and a
// signed-out phone's a few a minute from one address (UNSIGNED_REPORTS_PER_MINUTE):
// enough for a sign-in page falling over, not enough to fill the table from
// outside. It only ever inserts, into a table nothing can read back through
// this function, and every field is capped; the posting function's tick
// deletes reports older than two months (postiz sweepErrors).

import { SHARE_ID, cleanKeys, formatRow, formatsFrom, sharePath } from './shares.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { BOT_CONFIG, botLinkFrom } from '../bot/tools.ts'

import { MUSIC_DIR, cleanSong, sameSong, shareRows, songsBySpace, songsFrom, type SharedSong } from './songs.ts'
import { INVITE_MS, MAX_DEVICES, cleanLoginName, deviceFrom, isActive, roomForDevice, songPrefix, type Device } from './invite.ts'
import webpush from 'npm:web-push@3.6.7'
import {
  CATEGORY_KEY,
  IDEA_KEY,
  PARTNERS_CONFIG,
  WARMUP_DIR,
  categoriesFor,
  categoryId,
  cleanCategoryName,
  cleanIdea,
  filesOf,
  ideasFor,
  rowsOf,
  type WarmupCategory,
  type WarmupIdea,
} from './warmups.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
/** What login tokens are signed with - here, and checked with in the posting
 *  function, so both read the same secret. Its own secret when one is set
 *  (`supabase secrets set CUTTER_TOKEN_SECRET=<long random string>` for both
 *  functions); until then the service key, as it always was, so nothing
 *  signs out when this ships. Setting it later signs every phone out once. */
const TOKEN_SECRET = Deno.env.get('CUTTER_TOKEN_SECRET') || SERVICE_KEY
const BUCKET = 'cutter-files'

const MIN_PASSWORD = 6
// Five wrong passwords lock that login for half an hour. It was ten and
// fifteen minutes: with a short password and a guessable name, that was still
// close to a thousand guesses a day.
const MAX_FAILS = 5
const LOCK_MINUTES = 30
const ITERATIONS = 100_000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
const encoder = new TextEncoder()

function hex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: ITERATIONS },
    key,
    256,
  )
  return hex(bits)
}

/** Equal without saying where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function signingKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(TOKEN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
}

/** A token that keeps a phone signed in until it signs out. It names the
 *  space and a piece of its password hash, so changing the password signs
 *  every phone out. */
async function makeToken(spaceId: string, passHash: string, deviceId?: string): Promise<string> {
  const payload = b64url(encoder.encode(JSON.stringify({ s: spaceId, p: passHash.slice(0, 12), ...(deviceId ? { d: deviceId } : {}) })))
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), encoder.encode(payload)))
  return `${payload}.${b64url(signature)}`
}

/** The server couldn't check a login just now (the database didn't answer):
 *  never "signed out" - a phone hearing that signs itself out (his report,
 *  2026-12-04: signed out at 04:01, in a minute the server was struggling). */
class LoginCheckFailed extends Error {}

/** The login a token is for; null only when the token itself is no good
 *  (not ours, password changed, login paused, phone taken off). Throws
 *  LoginCheckFailed when it couldn't be checked. */
async function spaceFor(token: unknown): Promise<string | null> {
  if (typeof token !== 'string' || !token.includes('.')) return null
  const [payload, signature] = token.split('.')
  let claims: { s: string; p: string; d?: string }
  const key = await signingKey().catch(() => {
    throw new LoginCheckFailed()
  })
  try {
    const valid = await crypto.subtle.verify('HMAC', key, fromB64url(signature), encoder.encode(payload))
    if (!valid) return null
    claims = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { s: string; p: string; d?: string }
  } catch {
    // Not a token of ours at all.
    return null
  }
  const { s, p, d } = claims
  const { data, error } = await db.from('cutter_spaces').select('*').eq('id', s).maybeSingle()
  if (error) throw new LoginCheckFailed()
  if (!data || !isActive(data) || !data.pass_hash.startsWith(p)) return null
  if (data.id === (await ownerSpace())) return data.id
  // Any other login: only on a phone it signed in on, not taken off.
  if (typeof d !== 'string') return null
  const { data: device, error: deviceError } = await db.from('cutter_devices').select('last_seen, removed_at').eq('space_id', data.id).eq('device_id', d).maybeSingle()
  if (deviceError) throw new LoginCheckFailed()
  if (!device || device.removed_at) return null
  if (Date.now() - Date.parse(device.last_seen) > 10 * 60_000) {
    await db.from('cutter_devices').update({ last_seen: new Date().toISOString() }).eq('space_id', data.id).eq('device_id', d)
  }
  return data.id
}

/** The one answer for "that did not work", whatever the reason: no such
 *  login, wrong password, or an admin name with the wrong password. */
const WRONG = { error: 'Wrong login or password.' }

async function configValues(keys: string[]): Promise<Record<string, string>> {
  const { data } = await db.from('cutter_config').select('key, value').in('key', keys)
  return Object.fromEntries((data ?? []).map((row: { key: string; value: string }) => [row.key, row.value]))
}

async function setConfig(key: string, value: string): Promise<void> {
  await db.from('cutter_config').upsert({ key, value }, { onConflict: 'key' })
}

const ADMIN_NAME = 'admin'

/** Trial reels: the logins he turned them on for, as space ids - read by the
 *  posting function too (postiz/trial.ts, same key and shape). */
const TRIAL_CONFIG = 'trial-reels'
/** Logins for Trial reels and nothing else - postiz/trial.ts TRIAL_ONLY_CONFIG. */
const TRIAL_ONLY_CONFIG = 'trial-only'

/** Whether a space is a Trial-reels-only login. */
async function onlyTrial(spaceId: string): Promise<boolean> {
  if (spaceId === (await ownerSpace())) return false
  return trialSpaces((await configValues([TRIAL_ONLY_CONFIG]))[TRIAL_ONLY_CONFIG]).includes(spaceId)
}

/** A login made for Trial reels only: Trial reels on, and marked so. */
async function makeTrialOnly(spaceId: string): Promise<void> {
  const values = await configValues([TRIAL_CONFIG, TRIAL_ONLY_CONFIG])
  const add = (key: string) => JSON.stringify([...trialSpaces(values[key]).filter((id) => id !== spaceId), spaceId])
  await setConfig(TRIAL_CONFIG, add(TRIAL_CONFIG))
  await setConfig(TRIAL_ONLY_CONFIG, add(TRIAL_ONLY_CONFIG))
}

function trialSpaces(value: string | null | undefined): string[] {
  if (!value) return []
  try {
    const list = JSON.parse(value)
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)))
}

/** The admin backup: the same space, a different way in. Null for anything
 *  that is not the admin name with the admin password. */
async function adminLogin(name: string, password: string): Promise<{ id: string; pass_hash: string } | 'locked' | null> {
  const secret = Deno.env.get('CUTTER_ADMIN_PASSWORD') ?? ''
  // No secret set, or too short to be one: there is no admin.
  if (secret.length < 12 || name !== ADMIN_NAME) return null

  const c = await configValues(['admin_failed', 'admin_locked_until'])
  if (c.admin_locked_until && new Date(c.admin_locked_until) > new Date()) return 'locked'

  // Compared as hashes, so it does not matter where the two differ or how
  // long they are.
  if (!same(await sha256Hex(password), await sha256Hex(secret))) {
    const failed = (Number(c.admin_failed) || 0) + 1
    await setConfig('admin_failed', String(failed >= MAX_FAILS ? 0 : failed))
    if (failed >= MAX_FAILS) {
      await setConfig('admin_locked_until', new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString())
    }
    return null
  }

  if ((Number(c.admin_failed) || 0) > 0) await setConfig('admin_failed', '0')
  // Logins can no longer be created, so there is exactly one space: his.
  const { data } = await db.from('cutter_spaces').select('id, pass_hash').order('created_at').limit(1).maybeSingle()
  return data ?? null
}

/** One password guess at a login, counted before it is checked: true when
 *  it may be tried. The count goes up with a compare-and-set on the row, so
 *  guesses sent all at once are each counted (it was read, then written:
 *  hundreds sent together were counted as one). The MAX_FAILS-th locks the
 *  login for LOCK_MINUTES; a right password clears the count. */
async function takeAttempt(space: { id: string; failed_count: number; locked_until: string | null }): Promise<boolean> {
  let row = space
  for (let tries = 0; tries < 25; tries++) {
    if (row.locked_until && new Date(row.locked_until) > new Date()) return false
    const next = row.failed_count + 1
    const lock = next >= MAX_FAILS
    const { data } = await db
      .from('cutter_spaces')
      .update({ failed_count: lock ? 0 : next, locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null })
      .eq('id', row.id)
      .eq('failed_count', row.failed_count)
      .select('id')
    if (data && data.length > 0) return true
    // Another guess got there first: read it again and count this one after it.
    const { data: fresh } = await db.from('cutter_spaces').select('id, failed_count, locked_until').eq('id', row.id).maybeSingle()
    if (!fresh) return false
    row = fresh
  }
  return false
}

async function login(body: Record<string, unknown>): Promise<Response> {
  const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!name) return reply({ error: 'Type the login name.' }, 400)
  if (password.length < MIN_PASSWORD) {
    return reply({ error: `The password needs at least ${MIN_PASSWORD} characters.` }, 400)
  }

  const { data: space, error } = await db.from('cutter_spaces').select('*').eq('name', name).maybeSingle()
  if (error) return reply({ error: 'The server could not check the login. Try again.' }, 500)

  // A link not opened yet, or a paused login: as if there were no such name.
  if (space && !isActive(space)) {
    await hashPassword(password, 'no-such-login')
    return reply(WRONG, 401)
  }
  if (space) {
    // The guess counts before the password is even looked at, so a burst of
    // guesses sent at the same moment can't all slip past the lock.
    if (!(await takeAttempt(space))) {
      return reply({ error: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.` }, 429)
    }
    const hash = await hashPassword(password, space.pass_salt)
    if (!same(hash, space.pass_hash)) return reply(WRONG, 401)
    // Right: the attempts it counted are forgiven.
    await db.from('cutter_spaces').update({ failed_count: 0, locked_until: null }).eq('id', space.id)
    if (space.id === (await ownerSpace())) return reply({ token: await makeToken(space.id, space.pass_hash), name })
    const device = deviceFrom(body.device)
    if (!device) return reply({ error: 'Close the Cutter and open it again to update it, then sign in.' }, 400)
    const refused = await onDevice(space, device)
    if (refused) return reply({ error: refused }, 403)
    return reply({ token: await makeToken(space.id, space.pass_hash, device.id), name, ...((await onlyTrial(space.id)) ? { only: 'trial' } : {}) })
  }

  const admin = await adminLogin(name, password)
  if (admin === 'locked') {
    return reply({ error: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.` }, 429)
  }
  if (admin) return reply({ token: await makeToken(admin.id, admin.pass_hash), name })

  // No such login. Spend the time a real check would have, so how long the
  // answer takes does not say whether the name exists.
  await hashPassword(password, 'no-such-login')
  return reply(WRONG, 401)
}

/** The owner's space: the oldest - the one login there was before links. */
let ownerId: string | null = null
async function ownerSpace(): Promise<string | null> {
  if (ownerId) return ownerId
  const { data, error } = await db.from('cutter_spaces').select('id').order('created_at').limit(1).maybeSingle()
  if (error) throw new LoginCheckFailed()
  ownerId = data?.id ?? null
  return ownerId
}

const NOT_OWNER = { error: 'Only the main login can do that.' }

/** A one-time sign-in link for a new login, `name`: its code (only the
 *  hash is kept). A name with a link not opened yet gets a new one - the old
 *  one stops working. */
async function invite(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const name = cleanLoginName(body.name)
  if (!name) return reply({ error: 'Pick a login name: 3 to 30 letters or digits, no spaces.' }, 400)
  const code = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const until = new Date(Date.now() + INVITE_MS).toISOString()
  const link = { invite_hash: await sha256Hex(code), invite_until: until }
  const { data: taken } = await db.from('cutter_spaces').select('*').eq('name', name).maybeSingle()
  if (taken) {
    if (taken.status !== 'invited') return reply({ error: 'That login name is taken - pick another.' }, 409)
    const { error } = await db.from('cutter_spaces').update(link).eq('id', taken.id).eq('status', 'invited')
    if (error) return reply({ error: 'The server could not make the link. Try again.' }, 500)
    if (body.only === 'trial') await makeTrialOnly(taken.id)
    return reply({ code, until })
  }
  // No password yet: an unguessable one that nobody knows, until the link.
  const salt = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const { data: made, error } = await db
    .from('cutter_spaces')
    .insert({
      name,
      pass_salt: salt,
      pass_hash: await hashPassword(b64url(crypto.getRandomValues(new Uint8Array(32))), salt),
      status: 'invited',
      ...link,
    })
    .select('id')
    .single()
  if (error || !made) return reply({ error: 'The server could not make the link. Try again.' }, 500)
  // For Trial reels and nothing else: marked before the link can be opened.
  if (body.only === 'trial') await makeTrialOnly(made.id)
  return reply({ code, until })
}

const LINK_DEAD = { error: 'This link has already been used or has expired. Ask for a new one.' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** A login that starts as a copy of another (his ask, 2026-11-28: Ilyan, who
 *  shared his login, gets his own - "exactly duplicated as mine so that nothing
 *  changes on our end"). Set up only by hand on the server, in cutter_config
 *  `newlogin:<name>`: { from: space id, profiles?: posting profile ids to hand
 *  over, trial?: true, partner?: true }. Done once, when the login's sign-in
 *  link is opened: every campaign and bank picture (same ids, so batches,
 *  posts and posting settings still match them), their files, the posting
 *  profiles named (with their posts, accounts and times), Trial reels and
 *  warm-up partner turned on. Nothing is taken from the login copied, but the
 *  profiles handed over. */
async function startAsCopy(space: { id: string; name: string }): Promise<void> {
  const key = `newlogin:${space.name}`
  const { data: row } = await db.from('cutter_config').select('value').eq('key', key).maybeSingle()
  if (!row) return
  let wanted: { from?: unknown; profiles?: unknown; trial?: unknown; partner?: unknown }
  try {
    wanted = JSON.parse(row.value)
  } catch {
    return
  }
  const from = typeof wanted.from === 'string' && UUID.test(wanted.from) && wanted.from !== space.id ? wanted.from : null
  if (!from) return
  // Every campaign and picture, as they are now.
  const { data: items, error } = await db.from('cutter_items').select('kind, id, data, updated_at').eq('space_id', from).eq('deleted', false).limit(5000)
  if (error) throw new Error(`reading the items: ${error.message}`)
  const now = new Date().toISOString()
  const rows = (items ?? []).map((i: { kind: string; id: string; data: unknown; updated_at: number }) => ({ space_id: space.id, kind: i.kind, id: i.id, data: i.data, updated_at: i.updated_at, deleted: false, server_at: now }))
  for (let at = 0; at < rows.length; at += 200) {
    const { error: put } = await db.from('cutter_items').upsert(rows.slice(at, at + 200), { onConflict: 'space_id,kind,id' })
    if (put) throw new Error(`copying the items: ${put.message}`)
  }
  // Their files (logos, pictures), copied on the storage itself.
  for (let offset = 0; ; ) {
    const { data: files } = await db.storage.from(BUCKET).list(from, { limit: 100, offset })
    if (!files || files.length === 0) break
    for (const file of files) await db.storage.from(BUCKET).copy(`${from}/${file.name}`, `${space.id}/${file.name}`).catch(() => undefined)
    offset += files.length
    if (files.length < 100) break
  }
  // His own posting profiles: theirs now, with everything on them.
  const profiles = Array.isArray(wanted.profiles) ? wanted.profiles.filter((p): p is string => typeof p === 'string' && UUID.test(p)) : []
  for (const profile of profiles) {
    await db.from('cutter_profiles').update({ space_id: space.id }).eq('id', profile).eq('space_id', from)
    // The Cutter server's "still here" under the old login goes quiet: not a problem to tell.
    await db.from('cutter_config').delete().in('key', [`server:${from}:${profile}`, `server-said:${from}:${profile}`])
  }
  const add = async (configKey: string) => {
    const now = trialSpaces((await configValues([configKey]))[configKey])
    if (!now.includes(space.id)) await setConfig(configKey, JSON.stringify([...now, space.id]))
  }
  if (wanted.trial === true) await add(TRIAL_CONFIG)
  if (wanted.partner === true) await add(PARTNERS_CONFIG)
  await db.from('cutter_config').delete().eq('key', key)
}

/** The link opened: the password he chose, and his login is his. In one
 *  update that only an invited space with this code, in time, matches - so
 *  the link works once. */
async function acceptInvite(body: Record<string, unknown>): Promise<Response> {
  const code = typeof body.code === 'string' && /^[\w-]{20,100}$/.test(body.code) ? body.code : null
  const password = typeof body.password === 'string' ? body.password : ''
  const device = deviceFrom(body.device)
  if (!code) return reply(LINK_DEAD, 410)
  if (!device) return reply({ error: 'Close the page and open the link again.' }, 400)
  if (password.length < MIN_PASSWORD) return reply({ error: `The password needs at least ${MIN_PASSWORD} characters.` }, 400)
  const salt = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const passHash = await hashPassword(password, salt)
  const { data, error } = await db
    .from('cutter_spaces')
    .update({ status: 'active', pass_salt: salt, pass_hash: passHash, invite_hash: null, invite_until: null, failed_count: 0, locked_until: null })
    .eq('invite_hash', await sha256Hex(code))
    .eq('status', 'invited')
    .gt('invite_until', new Date().toISOString())
    .select('id, name, pass_hash')
    .maybeSingle()
  if (error) return reply({ error: 'The server could not check the link. Try again.' }, 500)
  if (!data) return reply(LINK_DEAD, 410)
  await onDevice({ id: data.id, name: data.name }, device, 'opened their sign-in link')
  // A login made as a copy of another: everything copied before it is used.
  await startAsCopy({ id: data.id, name: data.name }).catch((e) => console.error('copying the login failed', e))
  // A new student starts with every one of the owner's songs.
  await shareWithStudents(await allSongs((await ownerSpace()) ?? ''), data.id).catch((e) => console.error('sharing the songs failed', e))
  return reply({ token: await makeToken(data.id, data.pass_hash, device.id), name: data.name, ...((await onlyTrial(data.id)) ? { only: 'trial' } : {}) })
}

/** A phone signing in to a login made with a link: let in if it is one of
 *  its phones or there is room - the owner told of every new one - or the
 *  reason it isn't. */
async function onDevice(space: { id: string; name: string }, device: Device, did = 'signed in on a new phone'): Promise<string | null> {
  const { data } = await db.from('cutter_devices').select('device_id').eq('space_id', space.id).is('removed_at', null)
  const room = roomForDevice((data ?? []) as { device_id: string }[], device)
  if (room === 'full') {
    await notifyOwner(`${space.name} tried a ${MAX_DEVICES + 1}th phone`, `Refused: ${device.name}. ${space.name} is on ${MAX_DEVICES} phones already - Settings, People to see them.`)
    return `This login is on ${MAX_DEVICES} phones already. Ask Ziad to take one off.`
  }
  const now = new Date().toISOString()
  // A phone taken off and signing in again is a new phone again.
  await db.from('cutter_devices').upsert({ space_id: space.id, device_id: device.id, name: device.name, last_seen: now, removed_at: null, ...(room === 'new' ? { first_seen: now } : {}) })
  if (room === 'new') await notifyOwner(`${space.name} ${did}`, `${device.name}. Settings, People shows every phone ${space.name} uses.`)
  return null
}

let vapidReady: Promise<boolean> | null = null
function vapid(): Promise<boolean> {
  vapidReady ??= (async () => {
    const c = await configValues(['vapid_public', 'vapid_private'])
    if (!c.vapid_public || !c.vapid_private) return false
    webpush.setVapidDetails('https://silence-cutter.netlify.app', c.vapid_public, c.vapid_private)
    return true
  })()
  return vapidReady
}

/** A notification to the owner's phones - every posting profile of his login. */
async function notifyOwner(title: string, body: string): Promise<void> {
  try {
    if (!(await vapid())) return
    const owner = await ownerSpace()
    const { data: profiles } = await db.from('cutter_profiles').select('id').eq('space_id', owner)
    const ids = ((profiles ?? []) as { id: string }[]).map((p) => p.id)
    if (ids.length === 0) return
    const { data } = await db.from('cutter_push').select('endpoint, keys').in('profile_id', ids)
    for (const row of data ?? []) {
      await webpush
        .sendNotification(
          { endpoint: row.endpoint, keys: row.keys as { p256dh: string; auth: string } },
          JSON.stringify({ title, body, tag: `people-${Date.now()}`, url: '/campaign.html#settings' }),
          { TTL: 24 * 60 * 60, urgency: 'high' },
        )
        .catch(() => {})
    }
  } catch (error) {
    console.error('telling the owner failed', error)
  }
}

/** The logins he made: name, whether the link was opened, until when it
 *  works, paused or not, and the phones each is on. */
async function people(spaceId: string): Promise<Response> {
  const owner = await ownerSpace()
  if (spaceId !== owner) return reply(NOT_OWNER, 403)
  const { data, error } = await db.from('cutter_spaces').select('*').neq('id', owner).order('created_at')
  if (error) return reply({ error: 'The server could not read the logins.' }, 500)
  const rows = data ?? []
  const { data: devices } = rows.length > 0
    ? await db.from('cutter_devices').select('*').in('space_id', rows.map((r) => r.id)).is('removed_at', null).order('first_seen')
    : { data: [] }
  const values = await configValues([TRIAL_CONFIG, TRIAL_ONLY_CONFIG, PARTNERS_CONFIG])
  const trial = trialSpaces(values[TRIAL_CONFIG])
  const only = trialSpaces(values[TRIAL_ONLY_CONFIG])
  const partners = trialSpaces(values[PARTNERS_CONFIG])
  return reply({
    people: rows.map((row) => ({
      name: row.name,
      status: row.status ?? 'active',
      trial: trial.includes(row.id),
      partner: partners.includes(row.id),
      ...(only.includes(row.id) ? { only: 'trial' } : {}),
      until: row.status === 'invited' ? row.invite_until : null,
      since: row.created_at,
      devices: ((devices ?? []) as { space_id: string; device_id: string; name: string; first_seen: string; last_seen: string }[])
        .filter((d) => d.space_id === row.id)
        .map((d) => ({ id: d.device_id, name: d.name, firstSeen: d.first_seen, lastSeen: d.last_seen })),
    })),
  })
}

/** The Cutter server's "still here" (server/main.mjs, every 10 minutes),
 *  kept for the posting function to watch: `server:<space>:<profile>`. */
async function serverPing(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const profile = typeof body.profile === 'string' && /^[0-9a-f-]{36}$/.test(body.profile) ? body.profile : null
  if (!profile) return reply({ error: 'Which posting profile?' }, 400)
  const { data: owned } = await db.from('cutter_profiles').select('id').eq('id', profile).eq('space_id', spaceId).maybeSingle()
  if (!owned) return reply({ error: 'Which posting profile?' }, 400)
  const at = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
  const value = {
    at: new Date().toISOString(),
    version: typeof body.version === 'string' ? body.version.slice(0, 40) : null,
    chrome: body.chrome === 'running' ? 'running' : 'off',
    freeGB: typeof body.freeGB === 'number' && Number.isFinite(body.freeGB) ? body.freeGB : null,
    pageAt: at(body.pageAt),
    signedIn: typeof body.signedIn === 'boolean' ? body.signedIn : null,
    posting: typeof body.posting === 'boolean' ? body.posting : null,
  }
  await setConfig(`server:${spaceId}:${profile}`, JSON.stringify(value))
  return reply({ ok: true })
}

/** The owner's own lever on a login he made: pause it (every call refused,
 *  its data kept) or let it go again. */
async function pause(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const owner = await ownerSpace()
  if (spaceId !== owner) return reply(NOT_OWNER, 403)
  const name = cleanLoginName(body.name)
  if (!name) return reply({ error: 'Which login?' }, 400)
  const { error } = await db
    .from('cutter_spaces')
    .update({ status: body.paused === true ? 'paused' : 'active' })
    .eq('name', name)
    .neq('id', owner)
    .in('status', ['active', 'paused'])
  if (error) return reply({ error: 'The server could not change the login.' }, 500)
  return people(spaceId)
}

/** Trial reels for a login he made, on or off (his ask, 2026-11-04: his
 *  friend gets it, not everyone). His own login always has it. */
async function trialFor(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const owner = await ownerSpace()
  if (spaceId !== owner) return reply(NOT_OWNER, 403)
  const name = cleanLoginName(body.name)
  if (!name) return reply({ error: 'Which login?' }, 400)
  const { data: space } = await db.from('cutter_spaces').select('id').eq('name', name).neq('id', owner).maybeSingle()
  if (!space) return reply({ error: 'Which login?' }, 400)
  const now = trialSpaces((await configValues([TRIAL_CONFIG]))[TRIAL_CONFIG]).filter((id) => id !== space.id)
  await setConfig(TRIAL_CONFIG, JSON.stringify(body.on === true ? [...now, space.id] : now))
  return people(spaceId)
}

/** A phone taken off a login he made: signed out at once, a place free. */
async function removeDevice(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const owner = await ownerSpace()
  if (spaceId !== owner) return reply(NOT_OWNER, 403)
  const name = cleanLoginName(body.name)
  const device = typeof body.device === 'string' ? body.device : ''
  if (!name || !device) return reply({ error: 'Which phone?' }, 400)
  const { data: space } = await db.from('cutter_spaces').select('id').eq('name', name).neq('id', owner).maybeSingle()
  if (!space) return reply({ error: 'Which login?' }, 400)
  const { error } = await db.from('cutter_devices').update({ removed_at: new Date().toISOString() }).eq('space_id', space.id).eq('device_id', device)
  if (error) return reply({ error: 'The server could not take the phone off.' }, 500)
  return people(spaceId)
}

async function pull(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  let query = db
    .from('cutter_items')
    .select('kind, id, data, updated_at, deleted, server_at')
    .eq('space_id', spaceId)
    .order('server_at', { ascending: true })
    .limit(1000)
  if (typeof body.since === 'string' && body.since) query = query.gt('server_at', body.since)
  const { data, error } = await query
  if (error) return reply({ error: 'The server could not read the shared setups.' }, 500)
  return reply({ items: data, until: data.length > 0 ? data[data.length - 1].server_at : (body.since ?? null) })
}

interface IncomingItem {
  kind: 'campaign' | 'bank'
  id: string
  data: unknown
  updated_at: number
  deleted: boolean
}

async function push(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const items = (Array.isArray(body.items) ? body.items : []) as IncomingItem[]
  const valid = items.filter(
    (i) =>
      (i.kind === 'campaign' || i.kind === 'bank') &&
      typeof i.id === 'string' &&
      i.id.length > 0 &&
      i.id.length < 200 &&
      Number.isFinite(i.updated_at),
  )
  if (valid.length === 0) return reply({ accepted: [] })
  const { data: existing, error } = await db
    .from('cutter_items')
    .select('kind, id, updated_at')
    .eq('space_id', spaceId)
    .in('id', valid.map((i) => i.id))
  if (error) return reply({ error: 'The server could not read the shared setups.' }, 500)
  const known = new Map((existing ?? []).map((e) => [`${e.kind}:${e.id}`, Number(e.updated_at)]))
  // The newer edit wins; an older one arriving late is ignored.
  const newer = valid.filter((i) => (known.get(`${i.kind}:${i.id}`) ?? -Infinity) < i.updated_at)
  if (newer.length > 0) {
    const { error: writeError } = await db.from('cutter_items').upsert(
      newer.map((i) => ({
        space_id: spaceId,
        kind: i.kind,
        id: i.id,
        data: i.deleted ? null : i.data,
        updated_at: Math.round(i.updated_at),
        deleted: Boolean(i.deleted),
        server_at: new Date().toISOString(),
      })),
    )
    if (writeError) return reply({ error: 'The server could not save the shared setups.' }, 500)
  }
  return reply({ accepted: valid.map((i) => `${i.kind}:${i.id}`) })
}

const SHA = /^[0-9a-f]{64}$/

async function uploadUrls(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const files = (Array.isArray(body.files) ? body.files : []) as { sha: string }[]
  const uploads: { sha: string; url: string }[] = []
  for (const { sha } of files.slice(0, 50)) {
    if (!SHA.test(sha)) continue
    const { data } = await db.storage.from(BUCKET).createSignedUploadUrl(`${spaceId}/${sha}`)
    // No URL means the file is already there - files are named by their
    // contents, so there is nothing to replace.
    if (data?.signedUrl) uploads.push({ sha, url: data.signedUrl })
  }
  return reply({ uploads })
}

async function downloadUrls(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const shas = (Array.isArray(body.shas) ? body.shas : []).filter((s): s is string => typeof s === 'string' && SHA.test(s))
  if (shas.length === 0) return reply({ urls: {} })
  const { data, error } = await db.storage
    .from(BUCKET)
    .createSignedUrls(
      shas.slice(0, 200).map((sha) => `${spaceId}/${sha}`),
      3600,
    )
  if (error) return reply({ error: 'The server could not find the shared pictures.' }, 500)
  const urls: Record<string, string> = {}
  for (const entry of data ?? []) {
    if (entry.signedUrl && entry.path) urls[entry.path.split('/').pop()!] = entry.signedUrl
  }
  return reply({ urls })
}

// --- The shared music bank (songs.ts) ------------------------------------------
//
// Every login's phones see the same songs: rows `song:<id>` in cutter_config,
// files at music/<sha> in the bucket. Only reached after a valid login.

/** A space's songs: the owner's bank as it always was; any other login has
 *  its own (invite.ts songPrefix). */
async function allSongs(spaceId: string): Promise<SharedSong[]> {
  const prefix = songPrefix(spaceId, await ownerSpace())
  const { data, error } = await db.from('cutter_config').select('value').like('key', `${prefix}%`)
  if (error) throw new Error('The server could not read the music bank.')
  return songsFrom((data ?? []) as { value: string }[])
}

async function songFileThere(sha: string): Promise<boolean> {
  const { data } = await db.storage.from(BUCKET).list(MUSIC_DIR, { search: sha, limit: 1 })
  return (data ?? []).some((f: { name: string }) => f.name === sha)
}

async function songs(spaceId: string): Promise<Response> {
  return reply({ songs: await allSongs(spaceId) })
}

async function songUpload(body: Record<string, unknown>): Promise<Response> {
  const sha = typeof body.sha === 'string' && SHA.test(body.sha) ? body.sha : null
  if (!sha) return reply({ error: 'Which song?' }, 400)
  const { data } = await db.storage.from(BUCKET).createSignedUploadUrl(`${MUSIC_DIR}/${sha}`)
  // No URL: it is there already - named by what is in it, nothing to replace.
  return reply({ url: data?.signedUrl ?? null })
}

async function addSong(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const song = cleanSong(body.song)
  if (!song) return reply({ error: 'That song could not be added.' }, 400)
  const same = sameSong(await allSongs(spaceId), song)
  if (same) return reply({ song: same })
  // Only once its file is up, so no phone ever sees a song it can't play.
  if (!(await songFileThere(song.sha))) return reply({ error: "The song's file hasn't arrived yet.", later: true }, 409)
  const key = `${songPrefix(spaceId, await ownerSpace())}${song.id}`
  const { error } = await db.from('cutter_config').upsert({ key, value: JSON.stringify(song) }, { onConflict: 'key' })
  if (error) return reply({ error: 'The server could not keep the song.' }, 500)
  // The owner's new song goes to every student's music bank too.
  if (spaceId === (await ownerSpace())) await shareWithStudents([song]).catch((e) => console.error('sharing the song failed', e))
  return reply({ song })
}

/** The owner's songs into every other login's music bank, added to theirs
 *  (songs.shareRows) - `only`: one login (a student who just signed in). */
async function shareWithStudents(songs: readonly SharedSong[], only?: string): Promise<void> {
  const owner = await ownerSpace()
  let spaces = db.from('cutter_spaces').select('id').neq('id', owner ?? '')
  if (only) spaces = spaces.eq('id', only)
  const [{ data: logins }, { data: rows }] = await Promise.all([spaces, db.from('cutter_config').select('key, value').like('key', 'song@%')])
  const by = songsBySpace((rows ?? []) as { key: string; value: string }[])
  const others = ((logins ?? []) as { id: string }[]).map((l) => ({ id: l.id, songs: by.get(l.id) ?? [] }))
  const add: { key: string; value: string }[] = []
  for (const song of songs) {
    for (const row of shareRows(song, others)) {
      add.push(row)
      // Counted as theirs now, so the same song twice in `songs` goes once.
      const o = others.find((x) => row.key.startsWith(`song@${x.id}:`))
      if (o) o.songs = [...o.songs, song]
    }
  }
  if (add.length > 0) await db.from('cutter_config').upsert(add, { onConflict: 'key', ignoreDuplicates: true })
}

async function renameSong(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const id = typeof body.id === 'string' ? body.id : ''
  const song = (await allSongs(spaceId)).find((s) => s.id === id)
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  if (!song || !name) return reply({ song: song ?? null })
  const renamed = { ...song, name }
  const { error } = await db.from('cutter_config').update({ value: JSON.stringify(renamed) }).eq('key', `${songPrefix(spaceId, await ownerSpace())}${song.id}`)
  if (error) return reply({ error: 'The server could not rename the song.' }, 500)
  return reply({ song: renamed })
}

async function removeSong(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const id = typeof body.id === 'string' ? body.id : ''
  const song = (await allSongs(spaceId)).find((s) => s.id === id)
  if (!song) return reply({ removed: false })
  const { error } = await db.from('cutter_config').delete().eq('key', `${songPrefix(spaceId, await ownerSpace())}${song.id}`)
  if (error) return reply({ error: 'The server could not take the song out.' }, 500)
  // Its file too, unless another song - any login's - is the same file.
  const { data: rows } = await db.from('cutter_config').select('value').like('key', 'song%')
  const everyone = songsFrom((rows ?? []) as { value: string }[])
  if (!everyone.some((s) => s.sha === song.sha)) await db.storage.from(BUCKET).remove([`${MUSIC_DIR}/${song.sha}`])
  return reply({ removed: true })
}

async function songUrls(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  // Only this login's own songs.
  const mine = new Set((await allSongs(spaceId)).map((s) => s.sha))
  const shas = (Array.isArray(body.shas) ? body.shas : []).filter((s): s is string => typeof s === 'string' && SHA.test(s) && mine.has(s))
  if (shas.length === 0) return reply({ urls: {} })
  const { data, error } = await db.storage.from(BUCKET).createSignedUrls(
    shas.slice(0, 100).map((sha) => `${MUSIC_DIR}/${sha}`),
    3600,
  )
  if (error) return reply({ error: 'The server could not find the songs.' }, 500)
  const urls: Record<string, string> = {}
  for (const entry of data ?? []) {
    if (entry.signedUrl && entry.path) urls[entry.path.split('/').pop()!] = entry.signedUrl
  }
  return reply({ urls })
}

// --- Warm-up posts (warmups.ts) ----------------------------------------------
//   warmups          { token }                 -> { ideas, categories, owner, partner }
//   warmup-upload    { token, sha }            -> { url }        a signed upload for an idea's sound or example
//   warmup-save      { token, idea }           -> { idea }       new or changed: his own, or any as the owner
//   warmup-approve   { token, id, approve }    -> { ideas }      owner only: up for everyone, or refused (gone)
//   warmup-remove    { token, id }             -> { removed }    the owner, or whoever added it
//   warmup-urls      { token, shas }           -> { urls }       the files of the ideas this login sees
//   warmcat-add      { token, name }           -> { category }   a new category (the owner's and partners' at once)
//   warmcat-approve  { token, id, approve }    -> { categories } owner only
//   partner          { token, name, on }       -> { people }     owner only: a partner's ideas come first, up at once

async function warmupRows<T>(prefix: string, ok: (v: T) => boolean): Promise<T[]> {
  const { data, error } = await db.from('cutter_config').select('value').like('key', `${prefix}%`)
  if (error) throw new Error('The server could not read the warm-ups.')
  return rowsOf<T>((data ?? []) as { value: string }[], ok)
}

const allIdeas = () => warmupRows<WarmupIdea>(IDEA_KEY, (i) => typeof i.id === 'string' && typeof i.title === 'string')
const allCategories = () => warmupRows<WarmupCategory>(CATEGORY_KEY, (c) => typeof c.id === 'string' && typeof c.name === 'string')

async function warmupFileThere(sha: string): Promise<boolean> {
  const { data } = await db.storage.from(BUCKET).list(WARMUP_DIR, { search: sha, limit: 1 })
  return (data ?? []).some((f: { name: string }) => f.name === sha)
}

async function warmupAction(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const owner = await ownerSpace()
  const isOwner = spaceId === owner
  const partners = trialSpaces((await configValues([PARTNERS_CONFIG]))[PARTNERS_CONFIG])
  const trusted = isOwner || partners.includes(spaceId)
  const id = typeof body.id === 'string' ? body.id : ''
  const save = (key: string, value: unknown) => db.from('cutter_config').upsert({ key, value: JSON.stringify(value) }, { onConflict: 'key' })
  const listed = async () => ({
    ideas: ideasFor(await allIdeas(), spaceId, owner, partners),
    categories: categoriesFor(await allCategories(), spaceId, owner),
    owner: isOwner,
    partner: partners.includes(spaceId),
  })

  switch (body.action) {
    case 'warmups':
      return reply(await listed())
    case 'warmup-upload': {
      const sha = typeof body.sha === 'string' && SHA.test(body.sha) ? body.sha : null
      if (!sha) return reply({ error: 'Which file?' }, 400)
      const { data } = await db.storage.from(BUCKET).createSignedUploadUrl(`${WARMUP_DIR}/${sha}`)
      return reply({ url: data?.signedUrl ?? null })
    }
    case 'warmup-save': {
      const sent = body.idea && typeof body.idea === 'object' ? (body.idea as Record<string, unknown>) : null
      const before = sent && typeof sent.id === 'string' ? (await allIdeas()).find((i) => i.id === sent.id) : undefined
      // Someone else's: only the owner changes it; his own only while it waits.
      if (before && !isOwner && !(before.by === spaceId && before.status === 'waiting')) return reply({ error: 'Only the owner can change this idea.' }, 403)
      const { data: me } = await db.from('cutter_spaces').select('name').eq('id', spaceId).maybeSingle()
      const by = before ? { space: before.by, name: before.byName } : { space: spaceId, name: (me?.name as string | undefined) ?? '' }
      const idea = cleanIdea(sent, by, before?.status ?? (trusted ? 'approved' : 'waiting'))
      if (!idea) return reply({ error: 'That idea needs a title and a category.' }, 400)
      for (const file of [idea.sound, idea.example && 'video' in idea.example ? idea.example.video : null]) {
        if (file && !(await warmupFileThere(file.sha))) return reply({ error: "A file hasn't arrived yet.", later: true }, 409)
      }
      const { error } = await save(`${IDEA_KEY}${idea.id}`, idea)
      if (error) return reply({ error: 'The server could not keep the idea.' }, 500)
      return reply({ idea })
    }
    case 'warmup-approve': {
      if (!isOwner) return reply(NOT_OWNER, 403)
      const idea = (await allIdeas()).find((i) => i.id === id)
      if (!idea) return reply(await listed())
      if (body.approve === true) await save(`${IDEA_KEY}${idea.id}`, { ...idea, status: 'approved' })
      else await db.from('cutter_config').delete().eq('key', `${IDEA_KEY}${idea.id}`)
      return reply(await listed())
    }
    case 'warmup-remove': {
      const idea = (await allIdeas()).find((i) => i.id === id)
      if (!idea) return reply({ removed: false })
      if (!isOwner && idea.by !== spaceId) return reply({ error: 'Only the owner, or whoever added it, can take it out.' }, 403)
      const { error } = await db.from('cutter_config').delete().eq('key', `${IDEA_KEY}${idea.id}`)
      if (error) return reply({ error: 'The server could not take the idea out.' }, 500)
      return reply({ removed: true })
    }
    case 'warmup-urls': {
      const mine = filesOf(ideasFor(await allIdeas(), spaceId, owner, partners))
      const shas = (Array.isArray(body.shas) ? body.shas : []).filter((s): s is string => typeof s === 'string' && SHA.test(s) && mine.has(s))
      if (shas.length === 0) return reply({ urls: {} })
      const { data, error } = await db.storage.from(BUCKET).createSignedUrls(shas.slice(0, 100).map((sha) => `${WARMUP_DIR}/${sha}`), 3600)
      if (error) return reply({ error: 'The server could not find the files.' }, 500)
      const urls: Record<string, string> = {}
      for (const entry of data ?? []) if (entry.signedUrl && entry.path) urls[entry.path.split('/').pop()!] = entry.signedUrl
      return reply({ urls })
    }
    case 'warmcat-add': {
      const name = cleanCategoryName(body.name)
      if (!name) return reply({ error: 'What is the category called?' }, 400)
      const known = categoriesFor(await allCategories(), spaceId, owner).find((c) => c.name.toLowerCase() === name.toLowerCase())
      if (known) return reply({ category: known })
      const category: WarmupCategory = { id: `${categoryId(name)}-${Date.now().toString(36)}`, name, status: trusted ? 'approved' : 'waiting', by: spaceId, addedAt: Date.now() }
      const { error } = await save(`${CATEGORY_KEY}${category.id}`, category)
      if (error) return reply({ error: 'The server could not keep the category.' }, 500)
      return reply({ category })
    }
    case 'warmcat-approve': {
      if (!isOwner) return reply(NOT_OWNER, 403)
      const category = (await allCategories()).find((c) => c.id === id)
      if (category) {
        if (body.approve === true) await save(`${CATEGORY_KEY}${category.id}`, { ...category, status: 'approved' })
        else await db.from('cutter_config').delete().eq('key', `${CATEGORY_KEY}${category.id}`)
      }
      return reply({ categories: categoriesFor(await allCategories(), spaceId, owner) })
    }
    case 'partner': {
      if (!isOwner) return reply(NOT_OWNER, 403)
      const name = cleanLoginName(body.name)
      const { data: space } = name ? await db.from('cutter_spaces').select('id').eq('name', name).neq('id', owner).maybeSingle() : { data: null }
      if (!space) return reply({ error: 'Which login?' }, 400)
      const now = partners.filter((p) => p !== space.id)
      await setConfig(PARTNERS_CONFIG, JSON.stringify(body.on === true ? [...now, space.id] : now))
      return people(spaceId)
    }
  }
  return reply({ error: 'Unknown action.' }, 400)
}

const KINDS = new Set(['failed', 'retried', 'fallback', 'interrupted', 'lost-pick', 'empty-pick', 'check', 'crash'])
const MAX_REPORTS = 20
/** Reports from a phone that is not signed in: this many a minute from one
 *  address, counted in this instance alone - instances are short-lived, and
 *  that is as much memory as it needs. A login's reports are not counted. */
const UNSIGNED_REPORTS_PER_MINUTE = 10
/** ...and this many a minute from all of them together: the address comes
 *  from a header the sender can write himself, so one sender making up a new
 *  address each time could otherwise fill the error log. */
const UNSIGNED_REPORTS_ALL_PER_MINUTE = 60
const unsignedReports = new Map<string, { minute: number; count: number }>()
let unsignedAll = { minute: 0, count: 0 }

/** Takes `wanted` reports from a signed-out phone's address this minute, or
 *  none of them: all or nothing, so the phone keeps what it has for a later
 *  try - signed in by then, with luck. */
function unsignedRoom(req: Request, wanted: number): boolean {
  const address = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const minute = Math.floor(Date.now() / 60_000)
  const seen = unsignedReports.get(address)
  const used = seen?.minute === minute ? seen.count : 0
  if (used + wanted > UNSIGNED_REPORTS_PER_MINUTE) return false
  const allUsed = unsignedAll.minute === minute ? unsignedAll.count : 0
  if (allUsed + wanted > UNSIGNED_REPORTS_ALL_PER_MINUTE) return false
  unsignedAll = { minute, count: allUsed + wanted }
  // Earlier minutes go, so this never holds more than a minute's addresses.
  if (unsignedReports.size >= 1000) for (const [key, entry] of unsignedReports) if (entry.minute !== minute) unsignedReports.delete(key)
  unsignedReports.set(address, { minute, count: used + wanted })
  return true
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() ? value.slice(0, max) : null
}

/** A small plain object, or null - never anything big enough to matter. */
function smallObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const json = JSON.stringify(value)
  return json.length <= 2000 ? (value as Record<string, unknown>) : null
}

async function report(body: Record<string, unknown>, req: Request): Promise<Response> {
  const incoming = Array.isArray(body.reports) ? body.reports.slice(0, MAX_REPORTS) : []
  const rows = incoming
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r) => ({
      page: r.page === 'cut' ? 'cut' : 'campaign',
      kind: typeof r.kind === 'string' && KINDS.has(r.kind) ? r.kind : 'failed',
      phase: text(r.phase, 40),
      message: text(r.message, 2000) ?? '(no message)',
      version: text(r.version, 40),
      login: text(r.login, 80),
      happened_at: typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? r.at : null,
      device: smallObject(r.device),
      video: smallObject(r.video),
    }))
  if (rows.length === 0) return reply({ stored: 0 })
  // A login's reports go in as they come; a signed-out phone's, a few a minute.
  if (!(await spaceFor(body.token)) && !unsignedRoom(req, rows.length)) {
    return reply({ error: 'Too many reports from a phone that is not signed in - try again in a minute.' }, 429)
  }
  const { error } = await db.from('cutter_errors').insert(rows)
  if (error) return reply({ error: 'Could not store the report.' }, 500)
  return reply({ stored: rows.length })
}

// --- Formats shared with everyone (shares.ts) --------------------------------

const shareIdOf = (value: unknown) => (typeof value === 'string' && SHARE_ID.test(value) ? value : null)

/** He starts sharing a format: a new share, and where its files go. */
async function shareStart(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const keys = cleanKeys(body.keys)
  const shareId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
  const uploads: { key: string; url: string }[] = []
  for (const key of keys) {
    const { data } = await db.storage.from(BUCKET).createSignedUploadUrl(sharePath(shareId, key))
    if (data?.signedUrl) uploads.push({ key, url: data.signedUrl })
  }
  return reply({ shareId, uploads })
}

/** A share's row and files gone. */
async function dropShare(shareId: string): Promise<void> {
  await db.from('cutter_config').delete().eq('key', formatRow(shareId))
  const { data: files } = await db.storage.from(BUCKET).list(`share/${shareId}`, { limit: 1000 })
  const paths = (files ?? []).map((f: { name: string }) => sharePath(shareId, f.name))
  if (paths.length > 0) await db.storage.from(BUCKET).remove(paths)
}

/** Its files are up: on everyone's list - in place of the one it replaces. */
async function formatPublish(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const shareId = shareIdOf(body.shareId)
  const pack = body.pack && typeof body.pack === 'object' ? JSON.stringify(body.pack) : null
  if (!shareId || !pack) return reply({ error: 'Which format?' }, 400)
  if (pack.length > 2_000_000) return reply({ error: 'This format is too big to share.' }, 400)
  const { data: owner } = await db.from('cutter_spaces').select('name').eq('id', spaceId).maybeSingle()
  await setConfig(formatRow(shareId), JSON.stringify({ from: owner?.name ?? 'Ziad', at: new Date().toISOString(), pack: JSON.parse(pack) }))
  const replaces = shareIdOf(body.replaces)
  if (replaces && replaces !== shareId) await dropShare(replaces)
  return reply({ ok: true })
}

/** He stops sharing a format. Who added it keeps their copy. */
async function formatUnshare(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const shareId = shareIdOf(body.shareId)
  if (!shareId) return reply({ error: 'Which format?' }, 400)
  await dropShare(shareId)
  return reply({ ok: true })
}

/** Every shared format, newest first - for any login. */
async function formatsShared(): Promise<Response> {
  const { data, error } = await db.from('cutter_config').select('key, value').like('key', 'sharedformat:%')
  if (error) return reply({ error: 'The server could not read the shared formats.' }, 500)
  return reply({ formats: formatsFrom((data ?? []) as { key: string; value: string }[]) })
}

/** A shared format's files, to any login's phone - only one still shared. */
async function shareUrls(body: Record<string, unknown>): Promise<Response> {
  const shareId = shareIdOf(body.shareId)
  if (!shareId) return reply({ error: 'Which format?' }, 400)
  const { data: row } = await db.from('cutter_config').select('key').eq('key', formatRow(shareId)).maybeSingle()
  if (!row) return reply({ error: 'This format is no longer shared.' }, 404)
  const urls: Record<string, string> = {}
  for (const key of cleanKeys(body.keys)) {
    const { data } = await db.storage.from(BUCKET).createSignedUrl(sharePath(shareId, key), 60 * 60)
    if (data?.signedUrl) urls[key] = data.signedUrl
  }
  return reply({ urls })
}

/** A login's set-up that otherwise lives only on a phone - his voices (each
 *  mic measured), his Cutter server's and engine's addresses - kept here so
 *  signing in again (or on a phone whose storage went) brings it back (his
 *  report, 2026-12-04: "I have to set up my voice again"). No keys: those
 *  are sealed in the posting function. Only the login's own. */
const SETUP_MAX = 60_000

async function setupSave(spaceId: string, body: Record<string, unknown>): Promise<Response> {
  const value = JSON.stringify(body.setup ?? null)
  if (value === 'null' || value.length > SETUP_MAX) return reply({ error: 'That set-up is too big to keep.' }, 400)
  const { error } = await db.from('cutter_config').upsert({ key: `setup:${spaceId}`, value }, { onConflict: 'key' })
  if (error) return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
  return reply({ ok: true })
}

async function setupLoad(spaceId: string): Promise<Response> {
  const { data, error } = await db.from('cutter_config').select('value').eq('key', `setup:${spaceId}`).maybeSingle()
  if (error) return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
  let setup: unknown = null
  try {
    setup = data?.value ? JSON.parse(data.value as string) : null
  } catch {
    setup = null
  }
  return reply({ setup })
}

// --- The CUTTER bot's link (../bot, his ask 2026-12-13) ------------------------
//
// One link, for the owner's login: its key is shown once, when made, and only
// its hash kept. A new one replaces the old; off removes it.

async function botStatus(spaceId: string): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const link = botLinkFrom((await configValues([BOT_CONFIG]))[BOT_CONFIG])
  return reply(link && link.space === spaceId ? { on: true, made: link.made, ...(link.used ? { used: link.used } : {}) } : { on: false })
}

async function botLink(spaceId: string): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const key = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const made = new Date().toISOString()
  const { error } = await db.from('cutter_config').upsert({ key: BOT_CONFIG, value: JSON.stringify({ hash: await sha256Hex(key), space: spaceId, made }) }, { onConflict: 'key' })
  if (error) return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
  return reply({ key, made })
}

async function botOff(spaceId: string): Promise<Response> {
  if (spaceId !== (await ownerSpace())) return reply(NOT_OWNER, 403)
  const { error } = await db.from('cutter_config').delete().eq('key', BOT_CONFIG)
  if (error) return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
  return reply({ on: false })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply({ error: 'POST only.' }, 405)
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return reply({ error: 'Not JSON.' }, 400)
  }
  if (body.action === 'login') return login(body)
  if (body.action === 'accept-invite') return acceptInvite(body)
  if (body.action === 'report') return report(body, req)

  let spaceId: string | null
  try {
    spaceId = await spaceFor(body.token)
  } catch {
    // Couldn't check it: try again, never signed out for it.
    return reply({ error: 'The server is busy for a moment. Try again.' }, 503)
  }
  if (!spaceId) return reply({ error: 'signed-out' }, 401)
  switch (body.action) {
    case 'pull':
      return pull(spaceId, body)
    case 'push':
      return push(spaceId, body)
    case 'upload-urls':
      return uploadUrls(spaceId, body)
    case 'download-urls':
      return downloadUrls(spaceId, body)
    case 'setup-save':
      return setupSave(spaceId, body)
    case 'setup-load':
      return setupLoad(spaceId)
    case 'whoami':
      // The engine (engine/) checks a phone's login with this: a valid token
      // gets its space's id back, nothing more.
      return reply({ space: spaceId, ...((await onlyTrial(spaceId)) ? { only: 'trial' } : {}) })
    case 'invite':
      return invite(spaceId, body)
    case 'people':
      return people(spaceId)
    case 'server-ping':
      return serverPing(spaceId, body)
    case 'pause':
      return pause(spaceId, body)
    case 'remove-device':
      return removeDevice(spaceId, body)
    case 'trial':
      return trialFor(spaceId, body)
    case 'share-start':
      return shareStart(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'format-publish':
      return formatPublish(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'format-unshare':
      return formatUnshare(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'formats-shared':
      return formatsShared().catch((error) => reply({ error: (error as Error).message }, 500))
    case 'share-urls':
      return shareUrls(body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'songs':
      return songs(spaceId).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'song-upload':
      return songUpload(body)
    case 'add-song':
      return addSong(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'rename-song':
      return renameSong(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'remove-song':
      return removeSong(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'song-urls':
      return songUrls(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    case 'bot-status':
      return botStatus(spaceId)
    case 'bot-link':
      return botLink(spaceId)
    case 'bot-off':
      return botOff(spaceId)
    case 'warmups':
    case 'warmup-upload':
    case 'warmup-save':
    case 'warmup-approve':
    case 'warmup-remove':
    case 'warmup-urls':
    case 'warmcat-add':
    case 'warmcat-approve':
    case 'partner':
      return warmupAction(spaceId, body).catch((error) => reply({ error: (error as Error).message }, 500))
    default:
      return reply({ error: 'Unknown action.' }, 400)
  }
})
