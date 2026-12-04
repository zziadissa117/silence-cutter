import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { askShared, currentSession } from './cloud'

const signedOut = () => new Response(JSON.stringify({ error: 'signed-out' }), { status: 401 })

describe('never signed out by one bad answer (his report, 2026-12-04)', () => {
  beforeEach(() => {
    localStorage.setItem('cutter.session', JSON.stringify({ name: 'ziad', token: 'a.b' }))
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('stays signed in when the server answers properly the second time', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(signedOut()).mockResolvedValueOnce(new Response(JSON.stringify({ space: 's' }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    const asked = askShared('songs').catch((e: Error) => e.message)
    await vi.advanceTimersByTimeAsync(2500)
    expect(await asked).toMatch(/busy/)
    expect(currentSession()).not.toBeNull()
    expect(JSON.parse(fetch.mock.calls[1][1].body).action).toBe('whoami')
  })

  it('stays signed in with no connection for the second ask', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(signedOut()).mockRejectedValueOnce(new Error('offline')))
    const asked = askShared('songs').catch(() => null)
    await vi.advanceTimersByTimeAsync(2500)
    await asked
    expect(currentSession()).not.toBeNull()
  })

  it('signs out when the server says so twice', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(signedOut()).mockResolvedValueOnce(signedOut()))
    const asked = askShared('songs').catch((e: Error) => e.message)
    await vi.advanceTimersByTimeAsync(2500)
    expect(await asked).toBe('signed-out')
    expect(currentSession()).toBeNull()
  })
})
