import { describe, expect, it } from 'vitest'

import { blankAngle } from './look'
import { ownOverShared } from './keywords'
import { picturesHeard, without } from './skipPictures'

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

describe('one picture for one name (ownOverShared)', () => {
  const image = new Blob(['x'])
  const pic = (id: string, words: string[], campaignId?: string) => ({ id, image, words, addedAt: 0, ...(campaignId ? { campaignId } : {}) })
  const inScope = [pic('shared-siri', ['siri']), pic('mp-apple', ['apple', 'siri'], 'mp'), pic('shared-toyota', ['toyota'])]

  it("keeps the campaign's own picture, not a shared one with the same name, in the list's order", () => {
    expect(ownOverShared(inScope).map((p) => p.id)).toEqual(['mp-apple', 'shared-toyota'])
    expect(ownOverShared([inScope[2], inScope[0]]).map((p) => p.id)).toEqual(['shared-toyota', 'shared-siri'])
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
  const said = (text: string) => ({ words: text.split(' ').map((w, i) => ({ text: ` ${w}`, start: i * 0.3, end: i * 0.3 + 0.25 })) })

  it('lists no picture for everyday words that only sound like their names', () => {
    // Real lines from his videos: "today", "data", "dude" were Toyota; "sure",
    // "share" were Siri; "quit" was quiet.
    expect(picturesHeard(angle, bank, said('Today I want to make sure you share this data dude, then quit'), 'c')).toEqual([])
  })

  it('lists the picture when its name is said', () => {
    expect(picturesHeard(angle, bank, said('my Toyota is quiet'), 'c').map((p) => p.id)).toEqual(['toyota', 'quiet'])
  })

  it('reads the exact words first, as the video does: a name the model wrote in pieces', () => {
    // The rough words have " at" and "&t"; the exact ones "AT&T" (the tester's
    // real Money pilot line).
    const att = { id: 'att', image, words: ['at&t'], addedAt: 0 }
    const rough = [{ text: ' hacked', start: 0, end: 0.3 }, { text: ' at', start: 0.35, end: 0.5 }, { text: '&t', start: 0.5, end: 0.7 }]
    const exact = [{ text: ' hacked', start: 0, end: 0.3 }, { text: ' at&t', start: 0.35, end: 0.7 }]
    expect(picturesHeard(angle, [att], { words: rough, spoken: exact }, 'c').map((p) => p.id)).toEqual(['att'])
  })

  it("never lists another picture when he takes one off: a misspelling can't move to it", () => {
    // VAZA's "tyron woodley" and the shared "tyson": "Tyron" is a word of the
    // first, so never a slip of the second.
    const vaza = { ...angle }
    const pics = [{ id: 'tw', image, words: ['tyron woodley'], addedAt: 0, campaignId: 'vaza' }, { id: 'tyson', image, words: ['tyson'], addedAt: 0 }]
    const line = said('Number three, Tyron Woodley, he was underrated.')
    expect(picturesHeard(vaza, pics, line, 'vaza').map((p) => p.id)).toEqual(['tw'])
  })
})
