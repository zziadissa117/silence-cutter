import { describe, expect, it } from 'vitest'

import { unusedAccounts } from './BatchAccounts'
import { placeFor, type Profile } from './posting'

const profile = {
  id: 'p',
  accounts: [
    { id: 'ig1', name: 'One', platform: 'instagram-standalone' },
    { id: 'ig2', name: 'Two', platform: 'instagram-standalone' },
    { id: 'old', name: 'Old', platform: 'tiktok', disabled: true },
  ],
  settings: { campaigns: { c1: { accounts: ['ig1'], times: [], mostPerDay: 2 } } },
} as unknown as Profile

describe("a batch's accounts", () => {
  it('a new account is one no campaign posts to (not a disconnected one)', () => {
    expect(unusedAccounts(profile)).toEqual(['ig2'])
  })
  it("keeps the brand's most a day when a campaign's place is read", () => {
    expect(placeFor(profile, 'c1').mostPerDay).toBe(2)
  })
})
