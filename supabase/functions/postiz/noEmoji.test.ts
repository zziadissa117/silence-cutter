import { describe, expect, it } from 'vitest'

import { cleanIdeas } from './headlineIdeas'
import { cleanTrialHeadlines } from './trialHeadlines'
import { cleanVideoHeadline } from './videoHeadline'

describe('headlines Claude writes have no emoji (his ask, 2026-12-05)', () => {
  it('takes the skull and every other emoji out', () => {
    expect(cleanVideoHeadline({ headline: 'POV: you quit your job 💀' })).toBe('POV: you quit your job')
    expect(cleanVideoHeadline({ headline: '💀💀 this app pays 👍🏽 you 🇺🇸' })).toBe('this app pays you')
    expect(cleanIdeas({ headlines: ['I tried it 😭🔥'] }, [])).toEqual(['I tried it'])
    expect(cleanTrialHeadlines({ headlines: ['why did nobody tell me ❤️'] }, [])).toEqual(['why did nobody tell me'])
  })

  it('keeps numbers, letters and punctuation', () => {
    expect(cleanVideoHeadline({ headline: '3 apps that pay you $100 a day!' })).toBe('3 apps that pay you $100 a day!')
  })
})
