import { describe, expect, it } from 'vitest'

import { blankAngle } from './look'
import { bankInScope, picturesHeard, without } from './skipPictures'

describe('without', () => {
  const items = [{ id: 'a' }, { id: 'b' }]
  it('drops the skipped ids', () => {
    expect(without(items, ['a'])).toEqual([{ id: 'b' }])
  })
  it('keeps everything when none are skipped', () => {
    expect(without(items, undefined)).toBe(items)
    expect(without(items, [])).toBe(items)
  })
})

describe('which bank pictures a video can show (bankInScope)', () => {
  const image = new Blob(['x'])
  const pic = (id: string, words: string[], campaignId?: string) => ({ id, image, words, addedAt: 0, ...(campaignId ? { campaignId } : {}) })
  const bank = [pic('shared-siri', ['siri']), pic('mp-apple', ['apple', 'siri'], 'mp'), pic('shared-toyota', ['toyota']), pic('vaza-connor', ['connor'], 'vaza')]

  it("shows the campaign's own picture, not a shared one with the same name (his report 2026-12-15)", () => {
    expect(bankInScope(bank, 'mp', true).map((p) => p.id)).toEqual(['mp-apple', 'shared-toyota'])
    // In the bank's order.
    expect(bankInScope([bank[2], bank[1]], 'mp', true).map((p) => p.id)).toEqual(['shared-toyota', 'mp-apple'])
  })

  it("never another campaign's, and the shared bank only when the angle uses it", () => {
    expect(bankInScope(bank, 'other', true).map((p) => p.id)).toEqual(['shared-siri', 'shared-toyota'])
    expect(bankInScope(bank, 'vaza', false).map((p) => p.id)).toEqual(['vaza-connor'])
    expect(bankInScope(bank, undefined, true).map((p) => p.id)).toEqual(['shared-siri', 'shared-toyota'])
  })
})

describe('the pictures listed on the questions page (picturesHeard)', () => {
  const image = new Blob(['x'])
  const angle = { ...blankAngle('a', 'Angle'), bank: { ...blankAngle('a', 'Angle').bank, use: true } }
  const bank = [
    { id: 'toyota', image, words: ['toyota'], addedAt: 0 },
    { id: 'siri', image, words: ['siri'], addedAt: 0 },
    { id: 'quiet', image, words: ['quiet'], addedAt: 0 },
  ]
  const said = (text: string) => text.split(' ').map((w, i) => ({ text: ` ${w}`, start: i * 0.3, end: i * 0.3 + 0.25 }))

  it('lists no picture for everyday words that only sound like their names', () => {
    // Real lines from his videos: "today", "data", "dude" were Toyota; "sure",
    // "share" were Siri; "quit" was quiet.
    expect(picturesHeard(angle, bank, said('Today I want to make sure you share this data dude, then quit'), 'c')).toEqual([])
  })

  it('lists the picture when its name is said', () => {
    expect(picturesHeard(angle, bank, said('my Toyota is quiet'), 'c').map((p) => p.id)).toEqual(['toyota', 'quiet'])
  })
})
