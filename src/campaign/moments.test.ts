import { describe, expect, it } from 'vitest'

import { blankAngle, blankCampaign, videoLook, type Angle, type BankPicture } from './look'
import { PICTURE_LEAD_SEC, wordMoments } from './moments'

const image = new Blob(['x'], { type: 'image/png' })
const w = (text: string, start: number, end = start + 0.4) => ({ text: ` ${text}`, start, end })

/** "My favourite is Hershey's, honestly" - the speech model put "Hershey's"
 *  0.45 s late; the letter model put it on the voice, at 2.10 s. */
const rough = [w('My', 1.0), w('favourite', 1.25), w('is', 1.75), w("Hershey's", 2.55), w('honestly', 3.1)]
const exact = [w('My', 0.98), w('favourite', 1.2), w('is', 1.62), w("Hershey's", 2.1), w('honestly', 2.7)]

function lookWith(angleFields: Partial<Angle> = {}, bank: BankPicture[] = [], brandWords: string[] = []) {
  const campaign = { ...blankCampaign('c'), name: 'Candy', logo: image, brandWords }
  const angle = { ...blankAngle('a', 'Angle'), ...angleFields }
  return videoLook(campaign, angle, bank)
}

const picture = { id: 'p', image, words: ["Hershey's"], seconds: 3, position: 'top-right' as const, widthPct: 40 }

describe('when pictures come up', () => {
  it("comes up on the word's exact moment, a touch early - not the speech model's late one", () => {
    const look = lookWith({ pictures: [picture] })
    const { pictures } = wordMoments({ words: rough, spoken: exact }, look)
    expect(pictures[0][0]).toBeCloseTo(2.1 - PICTURE_LEAD_SEC, 5)
  })
  it('does the same for a picture from the bank', () => {
    const bank = [{ id: 'b', image, words: ["Hershey's"], addedAt: 0 }]
    const look = lookWith({ bank: { ...blankAngle('a', 'Angle').bank, use: true } }, bank)
    const { bank: cues } = wordMoments({ words: rough, spoken: exact }, look)
    expect(cues).toHaveLength(1)
    expect(cues[0].moments[0]).toBeCloseTo(2.1 - PICTURE_LEAD_SEC, 5)
  })
  it('brings the logo up a touch early too', () => {
    const look = lookWith({}, [], ["Hershey's"])
    const { logo } = wordMoments({ words: rough, spoken: exact }, look)
    expect(logo[0]).toBeCloseTo(2.1 - PICTURE_LEAD_SEC, 5)
  })
  it('lands a sound on the word itself, with no lead', () => {
    const look = lookWith({
      sounds: [{ id: 's', source: { kind: 'built-in', name: 'whoosh' }, trigger: { kind: 'words', words: ["Hershey's"] }, volumeDb: 0 }],
    })
    const { sounds } = wordMoments({ words: rough, spoken: exact }, look)
    expect(sounds[0][0]).toBeCloseTo(2.1, 5)
  })
  it('keeps a picture put on by hand exactly where it was put', () => {
    const look = lookWith({ pictures: [picture] })
    const { pictures } = wordMoments({ words: rough, spoken: exact }, look, new Map([['p', 1.5]]))
    expect(pictures[0]).toEqual([1.5])
  })
  it('uses the rough words when a video was heard before the exact ones existed', () => {
    const look = lookWith({ pictures: [picture] })
    const { pictures } = wordMoments({ words: rough }, look)
    expect(pictures[0][0]).toBeCloseTo(2.55 - PICTURE_LEAD_SEC, 5)
  })
  it('still finds a name only the rough words make out', () => {
    // The captions joined "Coca" and "-Cola" into one word, which a picture
    // keyed on "Coca" no longer matches; the rough words still have it.
    const look = lookWith({ pictures: [{ ...picture, words: ['Coca'] }] })
    const roughPieces = [w('a', 1), w('Coca', 2), { text: '-Cola', start: 2.3, end: 2.6 }]
    const joined = [w('a', 0.9), { text: ' Coca-Cola', start: 1.9, end: 2.5 }]
    const { pictures, notHeard } = wordMoments({ words: roughPieces, spoken: joined }, look)
    expect(pictures[0][0]).toBeCloseTo(2 - PICTURE_LEAD_SEC, 5)
    expect(notHeard).toEqual([])
  })
  it('says which words were never heard', () => {
    const look = lookWith({ pictures: [{ ...picture, words: ['Kit Kat'] }] })
    const { pictures, notHeard } = wordMoments({ words: rough, spoken: exact }, look)
    expect(pictures[0]).toEqual([])
    expect(notHeard).toEqual(['Kit Kat'])
  })
})

describe('only a name clearly said brings a picture up (his report 2026-12-15: "always Toyota")', () => {
  const today = [w('Today', 0.2), w('I', 0.6), w('show', 0.8), w('you', 1.1), w('the', 1.4), w('data', 1.6)]
  it("never brings up the angle's picture on a word that only sounds like its name", () => {
    const look = lookWith({ pictures: [{ ...picture, words: ['Toyota'] }] })
    const { pictures, notHeard } = wordMoments({ words: today, spoken: today }, look)
    expect(pictures[0]).toEqual([])
    expect(notHeard).toEqual(['Toyota'])
  })
  it("never brings up the bank's picture or video on one either", () => {
    const bank = [{ id: 'b', image, words: ['Toyota'], addedAt: 0 }]
    const look = lookWith({ bank: { ...blankAngle('a', 'Angle').bank, use: true } }, bank)
    expect(wordMoments({ words: today, spoken: today }, look).bank).toEqual([])
  })
  it('still brings the picture up when the name is said', () => {
    const said = [...today, w('Toyota', 2.2)]
    const look = lookWith({ pictures: [{ ...picture, words: ['Toyota'] }] })
    const { pictures } = wordMoments({ words: said, spoken: said }, look)
    expect(pictures[0][0]).toBeCloseTo(2.2 - PICTURE_LEAD_SEC, 5)
  })
  it('keeps finding the brand by its sound for the logo', () => {
    // The brand's own name is still found as the model misspells it.
    const misheard = [w('about', 1), w('Virtues', 1.5)]
    const look = lookWith({}, [], ['Vertus'])
    expect(wordMoments({ words: misheard, spoken: misheard }, look).logo).toHaveLength(1)
  })
})

describe('when a bank video pops up', () => {
  const clip = { id: 'v', words: ["Hershey's"], seconds: 4, width: 1080, height: 1920 }
  const usesBank = { bank: { ...blankAngle('a', 'Angle').bank, use: true } }
  const campaign = { ...blankCampaign('c'), name: 'Candy', logo: image, brandWords: [] }

  it('comes up on the word, a touch early, with its length and shape', () => {
    const look = videoLook(campaign, { ...blankAngle('a', 'Angle'), ...usesBank }, [], null, [], [clip])
    const { videos } = wordMoments({ words: rough, spoken: exact }, look)
    expect(videos).toHaveLength(1)
    expect(videos[0]).toMatchObject({ id: 'v', seconds: 4, width: 1080, height: 1920 })
    expect(videos[0].moments[0]).toBeCloseTo(2.1 - PICTURE_LEAD_SEC, 5)
  })

  it('stays away when its words are not said, or it has none yet', () => {
    const unsaid = { ...clip, id: 'u', words: ['Snickers'] }
    const wordless = { ...clip, id: 'w', words: [] }
    const look = videoLook(campaign, { ...blankAngle('a', 'Angle'), ...usesBank }, [], null, [], [unsaid, wordless])
    expect(wordMoments({ words: rough, spoken: exact }, look).videos).toEqual([])
  })

  it('only in an angle that uses the bank', () => {
    const look = videoLook(campaign, { ...blankAngle('a', 'Angle'), bank: { ...blankAngle('a', 'Angle').bank, use: false } }, [], null, [], [clip])
    expect(wordMoments({ words: rough, spoken: exact }, look).videos).toEqual([])
  })

  it('primes the speech model with its words', async () => {
    const { wordsToHear } = await import('./look')
    const look = videoLook(campaign, { ...blankAngle('a', 'Angle'), ...usesBank }, [], null, [], [{ ...clip, words: ['Claude Code'] }])
    expect(wordsToHear(look)).toContain('Claude Code')
  })
})
