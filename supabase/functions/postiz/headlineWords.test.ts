import { describe, expect, it } from 'vitest'

import { cleanIdeas } from './headlineIdeas'
import { HEADLINE_MAX_WORDS, fitsHeadline, headlineWords } from './headlineWords'
import { cleanTrialHeadlines } from './trialHeadlines'
import { VIDEO_HEADLINE_SYSTEM, cleanVideoHeadline } from './videoHeadline'
import { IDEAS_SYSTEM } from './headlineIdeas'
import { TRIAL_HEADLINES_SYSTEM } from './trialHeadlines'

describe("Claude's headlines: six words at most (his ask, 2026-12-15)", () => {
  it('counts words as a reader does', () => {
    expect(headlineWords('POV: you made $5k today')).toBe(5)
    expect(headlineWords('this - is it 💀')).toBe(3)
    expect(HEADLINE_MAX_WORDS).toBe(6)
    expect(fitsHeadline('one two three four five six')).toBe(true)
    expect(fitsHeadline('one two three four five six seven')).toBe(false)
  })

  it('every headline prompt says six words', () => {
    for (const system of [VIDEO_HEADLINE_SYSTEM, IDEAS_SYSTEM, TRIAL_HEADLINES_SYSTEM]) {
      expect(system).toContain('At most 6 words')
      expect(system).not.toMatch(/their length,|wording, length/)
    }
  })

  it('throws out one longer than six words - never cuts it short', () => {
    expect(cleanVideoHeadline({ headline: 'I made rent in one week' })).toBe('I made rent in one week')
    expect(cleanVideoHeadline({ headline: 'I made my whole rent in one single week' })).toBe('')
    expect(cleanIdeas({ headlines: ['short and sweet', 'this one is far far too long to read'] }, [])).toEqual(['short and sweet'])
    expect(cleanTrialHeadlines({ headlines: ['nobody tells you this', 'this one is far far too long to read'] }, [])).toEqual(['nobody tells you this'])
  })
})
