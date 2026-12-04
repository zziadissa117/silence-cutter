// A second copy of what only lives in the phone's small storage (localStorage):
// his login, posting, voices, server and engine addresses. Twice on
// 2026-12-04 he opened a new version and iOS had emptied that small storage
// while every campaign and video (IndexedDB) was still there - signed out
// with no refusal from the server (the logs show none), posting and voice
// gone with it. So the same keys are kept in IndexedDB too, and put back
// before the app draws anything when the small storage comes up empty.
//
// Only keys the phone has nothing for are put back, never over what it has;
// the copy follows every change after that (signing out removes it too).

import { report } from '../report'

/** The keys worth a second copy - small, and painful to lose. */
export const KEPT_KEYS = [
  'cutter.session',
  'cutter.device',
  'cutter.posting',
  'voice.profiles',
  'voice.use',
  'cutter.server',
  'cutter.engine',
  'cutter.tribe',
  'cutter.theme',
] as const

const DB = 'cutter-keepsake'
const STORE = 'keys'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const ask = indexedDB.open(DB, 1)
    ask.onupgradeneeded = () => ask.result.createObjectStore(STORE)
    ask.onsuccess = () => resolve(ask.result)
    ask.onerror = () => reject(ask.error)
  })
}

async function readAll(): Promise<Record<string, string>> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const out: Record<string, string> = {}
      const tx = db.transaction(STORE, 'readonly')
      const cursor = tx.objectStore(STORE).openCursor()
      cursor.onsuccess = () => {
        const at = cursor.result
        if (!at) return
        if (typeof at.value === 'string') out[String(at.key)] = at.value
        at.continue()
      }
      tx.oncomplete = () => resolve(out)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

async function writeAll(values: Record<string, string | null>): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      for (const [key, value] of Object.entries(values)) {
        if (value === null) store.delete(key)
        else store.put(value, key)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

function local(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** What was last copied, so an unchanged key isn't written again. */
let copied: Record<string, string | null> | null = null

/** Puts back every kept key the small storage lost. Run once, before the app
 *  draws. Returns the keys put back. Never throws. */
export async function restoreKept(): Promise<string[]> {
  const back: string[] = []
  try {
    // iOS's IndexedDB has hung on opening before: never hold the app up.
    const kept = await Promise.race([readAll(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), 2000))])
    for (const key of KEPT_KEYS) {
      const value = kept[key]
      if (typeof value !== 'string' || local(key) !== null) continue
      try {
        localStorage.setItem(key, value)
        back.push(key)
      } catch {
        // Storage blocked: nothing to put it in.
      }
    }
    copied = Object.fromEntries(KEPT_KEYS.map((key) => [key, kept[key] ?? null]))
  } catch {
    // No IndexedDB here, or too slow: nothing put back, and nothing copied
    // this visit either (an unread copy is never written over).
  }
  if (back.length > 0) report({ kind: 'check', phase: 'storage-lost', message: `the phone's small storage came back empty; put back ${back.join(', ')}` })
  return back
}

/** Copies the kept keys as they are now. Only after restoreKept: before it,
 *  an emptied small storage would wipe the copy too. */
export async function copyKept(): Promise<void> {
  if (copied === null) return
  const now = Object.fromEntries(KEPT_KEYS.map((key) => [key, local(key)]))
  const changed = Object.fromEntries(Object.entries(now).filter(([key, value]) => copied![key] !== value))
  if (Object.keys(changed).length === 0) return
  try {
    await writeAll(changed)
    copied = { ...copied, ...changed }
  } catch {
    // Tried again at the next change.
  }
}

/** Keeps the copy following the small storage: on every sign-in change,
 *  when the page is hidden, and every half minute. */
export function keepCopying(sessionEvent: string): void {
  const copy = () => void copyKept()
  window.addEventListener(sessionEvent, copy)
  document.addEventListener('visibilitychange', copy)
  window.addEventListener('pagehide', copy)
  window.setInterval(copy, 30_000)
  copy()
}
