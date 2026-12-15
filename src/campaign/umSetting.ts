// Whether the cutter looks for the "um"s by their sound (umFind.ts). On unless
// it is turned off in Settings -> Cutting (a student's ask, 2026-12-15: it cut
// his voice when it was on). Off, nothing else about the cut changes.

const KEY = 'cutter-find-ums'

export function umsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setUms(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Not saved.
  }
}
