import { describe, expect, it } from 'vitest'

import { mergeAccounts } from './accountsMerge'

describe("a campaign's accounts saved from a phone", () => {
  it('an older copy never takes off an account added since', () => {
    // Server: traderzi2 + mikeylikes_ai. The phone still had traderzi2 only and
    // saved without touching the accounts.
    expect(mergeAccounts(['tz', 'mk'], ['tz'], ['tz'])).toEqual(['tz', 'mk'])
  })
  it('what he ticks is added, what he unticks goes', () => {
    expect(mergeAccounts(['tz', 'mk'], ['tz', 'mk'], ['tz'])).toEqual(['tz'])
    expect(mergeAccounts(['tz'], ['tz'], ['tz', 'new'])).toEqual(['tz', 'new'])
  })
  it('a phone that does not say what it saw: what it sent', () => {
    expect(mergeAccounts(['tz', 'mk'], null, ['tz'])).toEqual(['tz'])
  })
})
