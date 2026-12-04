import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../report', () => ({ report: vi.fn() }))

/** Just enough of IndexedDB for keepsake.ts: one store of string values. */
function fakeIndexedDB(data: Map<string, string>) {
  const later = (fn: () => void) => setTimeout(fn, 0)
  const tx = () => {
    const t: { oncomplete?: () => void; onerror?: () => void; objectStore: () => unknown } = {
      objectStore: () => ({
        put: (value: string, key: string) => data.set(key, value),
        delete: (key: string) => data.delete(key),
        openCursor: () => {
          const entries = [...data.entries()]
          let i = 0
          const req: { result: unknown; onsuccess?: () => void } = { result: null }
          const step = () =>
            later(() => {
              const at = entries[i]
              req.result = at ? { key: at[0], value: at[1], continue: () => (i++, step()) } : null
              req.onsuccess?.()
              if (!at) later(() => t.oncomplete?.())
            })
          step()
          return req
        },
      }),
    }
    return t
  }
  return {
    open: () => {
      const req: { result: unknown; onsuccess?: () => void; onupgradeneeded?: () => void } = { result: null }
      later(() => {
        req.result = {
          transaction: (_: string, mode: string) => {
            const t = tx()
            if (mode === 'readwrite') later(() => t.oncomplete?.())
            return t
          },
          createObjectStore: () => {},
          close: () => {},
        }
        req.onsuccess?.()
      })
      return req
    },
  }
}

describe('keepsake: a second copy of the small storage', () => {
  let kept: Map<string, string>

  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    kept = new Map()
    vi.stubGlobal('indexedDB', fakeIndexedDB(kept))
  })

  it('copies the login and posting, and puts them back when iOS empties the small storage', async () => {
    const first = await import('./keepsake')
    await first.restoreKept()
    localStorage.setItem('cutter.session', '{"name":"him","token":"t"}')
    localStorage.setItem('cutter.posting', '{"profile":{"id":"p"}}')
    localStorage.setItem('cutter.week', 'not kept')
    await first.copyKept()
    expect(kept.get('cutter.session')).toBe('{"name":"him","token":"t"}')
    expect(kept.has('cutter.week')).toBe(false)

    // The update: small storage empty, the copy still there.
    localStorage.clear()
    vi.resetModules()
    const next = await import('./keepsake')
    expect(await next.restoreKept()).toEqual(['cutter.session', 'cutter.posting'])
    expect(localStorage.getItem('cutter.session')).toBe('{"name":"him","token":"t"}')
  })

  it('never puts one back over what the phone has, and follows a sign-out', async () => {
    kept.set('cutter.session', 'old')
    localStorage.setItem('cutter.session', 'new')
    const keep = await import('./keepsake')
    expect(await keep.restoreKept()).toEqual([])
    expect(localStorage.getItem('cutter.session')).toBe('new')
    localStorage.removeItem('cutter.session')
    await keep.copyKept()
    expect(kept.has('cutter.session')).toBe(false)
  })

  it('writes nothing before the copy was read (an empty start must not wipe it)', async () => {
    kept.set('cutter.session', 'his')
    const keep = await import('./keepsake')
    await keep.copyKept()
    expect(kept.get('cutter.session')).toBe('his')
  })
})
