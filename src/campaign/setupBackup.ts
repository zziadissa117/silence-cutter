// What only lived on the phone - his voices (each mic measured, Settings ->
// Your voice), which one is in use, his Cutter server's and engine's
// addresses - kept with his login on the server too, so signing in again, or
// a phone whose storage went, has it back by itself (his report, 2026-12-04:
// "I have to set up my voice again"). Never a key: the posting keys are
// sealed in the posting function, and taken back from there (posting.
// findMyPosting).

import { askShared } from './cloud'

/** The phone's own keys this backs up, as they are stored. */
const KEYS = ['voice.profiles', 'voice.use', 'cutter.server', 'cutter.engine'] as const

type Setup = Partial<Record<(typeof KEYS)[number], string>>

function here(): Setup {
  const out: Setup = {}
  for (const key of KEYS) {
    try {
      const value = localStorage.getItem(key)
      if (value) out[key] = value
    } catch {
      // Storage blocked.
    }
  }
  return out
}

let last = ''

/** Keeps the phone's set-up with the login, when it changed. */
export async function backUpSetup(): Promise<void> {
  const setup = here()
  const text = JSON.stringify(setup)
  if (text === last || Object.keys(setup).length === 0) return
  await askShared('setup-save', { setup })
  last = text
}

/** What the phone lost and the login still has, put back: only keys the
 *  phone has nothing for, never over what it has. True when any came back. */
export async function restoreSetup(): Promise<boolean> {
  const answer = await askShared<{ setup: Setup | null }>('setup-load')
  const kept = answer?.setup
  if (!kept) return false
  let back = false
  for (const key of KEYS) {
    const value = kept[key]
    if (typeof value !== 'string') continue
    try {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, value)
        back = true
      }
    } catch {
      // Storage blocked.
    }
  }
  return back
}
