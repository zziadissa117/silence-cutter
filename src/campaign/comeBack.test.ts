import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { findMyPosting, postingHere } from './posting'
import { backUpSetup, restoreSetup } from './setupBackup'

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('what a phone lost comes back from the login (his report, 2026-12-04)', () => {
  beforeEach(() => localStorage.setItem('cutter.session', JSON.stringify({ name: 'ziad', token: 'a.b' })))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('posting: taken back from the server with no keys typed', async () => {
    const profile = { id: 'p1', accounts: [], settings: {} }
    const fetch = vi.fn().mockResolvedValue(answer({ profile }))
    vi.stubGlobal('fetch', fetch)
    expect(postingHere()).toBeNull()
    await findMyPosting()
    expect(postingHere()?.profile.id).toBe('p1')
    expect(JSON.parse(fetch.mock.calls[0][1].body).action).toBe('my-posting')
  })

  it('voices and server address: put back only where the phone has nothing', async () => {
    localStorage.setItem('cutter.engine', 'https://mine-now')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer({ setup: { 'voice.profiles': '[{"id":"v0"}]', 'cutter.server': 'https://srv', 'cutter.engine': 'https://old' } })))
    expect(await restoreSetup()).toBe(true)
    expect(localStorage.getItem('voice.profiles')).toBe('[{"id":"v0"}]')
    expect(localStorage.getItem('cutter.server')).toBe('https://srv')
    expect(localStorage.getItem('cutter.engine')).toBe('https://mine-now')
  })

  it('kept with the login as it is on the phone', async () => {
    localStorage.setItem('voice.profiles', '[{"id":"v1"}]')
    const fetch = vi.fn().mockResolvedValue(answer({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    await backUpSetup()
    const sent = JSON.parse(fetch.mock.calls[0][1].body)
    expect(sent.action).toBe('setup-save')
    expect(sent.setup['voice.profiles']).toBe('[{"id":"v1"}]')
  })
})
