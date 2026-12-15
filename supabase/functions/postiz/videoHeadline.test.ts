import { describe, expect, it } from 'vitest'

import { cornyIn } from './headlineStyle'
import { VIDEO_HEADLINE_SYSTEM, cleanVideoHeadline, headlineExamples, headlineProblem, pastHeadlines, videoHeadlineMessage } from './videoHeadline.ts'

describe("a talking video's headline, written from the whole video", () => {
  it('keeps the Trial reels\' past headlines once each, most viewed first', () => {
    const past = pastHeadlines([
      { headline: 'POV: you found the app', views: 100 },
      { headline: 'I made $800 a day', views: 900 },
      { headline: 'POV: you found the app', views: 300 },
      { headline: '  ', views: 5 },
      { headline: 'No views yet', views: null },
    ])
    expect(past).toEqual([
      { text: 'I made $800 a day', views: 900 },
      { text: 'POV: you found the app', views: 200 },
      { text: 'No views yet', views: null },
    ])
  })

  it('keeps one clean line, or nothing', () => {
    expect(cleanVideoHeadline({ headline: ' "This app replaced my editor" #ad ' })).toBe('This app replaced my editor')
    expect(cleanVideoHeadline({ headline: '' })).toBe('')
    expect(cleanVideoHeadline(null)).toBe('')
    expect(cleanVideoHeadline({ headline: 'word '.repeat(30) })).toBe('')
  })
})

describe('the headline is short and never corny (his report 2026-12-15)', () => {
  it('takes the first of the three that fits, skipping one too long or corny', () => {
    expect(cleanVideoHeadline({ headlines: ['This app is a total game-changer', 'You will make $432 a day with AI fruit', 'Old UGC is over'] })).toBe('Old UGC is over')
    expect(cleanVideoHeadline({ headlines: ['Apple keeps charging you', 'Apple charges you for nothing'] })).toBe('Apple keeps charging you')
    expect(cleanVideoHeadline({ headlines: ['Nobody is talking about this', 'Stop scrolling right now'] })).toBe('')
    expect(cleanVideoHeadline({ headlines: [] })).toBe('')
  })

  it('says why one was refused, for the second try', () => {
    expect(headlineProblem('This is mind-blowing')).toBe('"This is mind-blowing" says "mind-blowing"')
    expect(headlineProblem('one two three four five six seven')).toBe('"one two three four five six seven" is 7 words')
    expect(headlineProblem('Old UGC is over')).toBeNull()
  })

  it('finds corny phrases whatever the case or apostrophe, and only as whole words', () => {
    expect(cornyIn('WHY IS NOBODY TALKING ABOUT THIS')).toBe('nobody talking about')
    expect(cornyIn('Nobody is talking about this')).toBe('nobody is talking about')
    expect(cornyIn('Nobody’s talking about this app')).toBe("nobody's talking about")
    expect(cornyIn('Level up your edits')).toBe('level up')
    expect(cornyIn('Personne n’en parle')).toBe("personne n'en parle")
    // His own words stay his: "crazy", "insane", "leverage" are not thrown out.
    expect(cornyIn('CONOR IS THE GOAT am I crazy')).toBeNull()
    expect(cornyIn('100x leverage on Kalshi')).toBeNull()
    // Not inside another word.
    expect(cornyIn('Seamlessness test')).toBeNull()
  })

  it('tells Claude the rules: six words, a statement, his words, the words to avoid, three choices', () => {
    expect(VIDEO_HEADLINE_SYSTEM).toContain('At most 6 words')
    expect(VIDEO_HEADLINE_SYSTEM).toContain('A statement, not a question')
    expect(VIDEO_HEADLINE_SYSTEM).toContain('game-changer')
    expect(VIDEO_HEADLINE_SYSTEM).toContain('French stays French')
    expect(VIDEO_HEADLINE_SYSTEM).toContain('{"headlines": [')
    // No longer told to copy his casing.
    expect(VIDEO_HEADLINE_SYSTEM).not.toMatch(/casing/)
  })
})

describe("the examples: his own talking videos, what he said and the headline he used", () => {
  const video = (headline: string, transcript: string, campaign_name: string, views: Record<string, number> | null = null) => ({ headline, transcript, campaign_name, views })

  it('puts the same campaign first, newest first, then the others most viewed per account', () => {
    const examples = headlineExamples(
      [
        video('Top 3 scariest UFC wrestlers', 'These are the top three scariest wrestlers of all time', 'VAZA'),
        video('Claude is DEAD', 'Oh my god there is no way I am ever using Claude again', 'Cantina', { a: 9000, b: 1000 }),
        video('Old UGC is over', 'Old UGC is over and here is why', 'Coverd', { a: 6000 }),
        video('If Conor is your favorite', 'Your favorite UFC fighter tells me a lot', 'VAZA', { a: 9470 }),
      ],
      'vaza',
    )
    expect(examples.map((e) => [e.headline, e.same, e.views])).toEqual([
      ['Top 3 scariest UFC wrestlers', true, null],
      ['If Conor is your favorite', true, 9470],
      ['Old UGC is over', false, 6000],
      ['Claude is DEAD', false, 5000],
    ])
  })

  it('shows each headline once, with the first words he said, and skips one with nothing said', () => {
    const long = Array.from({ length: 80 }, (_, i) => `w${i}`).join(' ')
    const examples = headlineExamples(
      [video('Same one', long, 'X'), video('same ONE', 'again', 'X'), video('No words', '', 'X'), { headline: null, transcript: 'x', campaign_name: 'X', views: null }],
      'X',
    )
    expect(examples).toHaveLength(1)
    expect(examples[0].said.split(' ')).toHaveLength(30)
  })

  it('tells Claude each past video as he said it and the headline he used', () => {
    const message = videoHeadlineMessage(
      'so today I want to show you this app',
      'Cantina',
      headlineExamples([video('I made $800 a day', 'I made eight hundred dollars a day with this', 'Cantina', { a: 900 })], 'Cantina'),
    )
    expect(message).toContain('This campaign:')
    expect(message).toContain('- He said: "I made eight hundred dollars a day with this…" -> Headline: I made $800 a day (900 views a video)')
    expect(message).toContain('so today I want to show you this app')
    expect(videoHeadlineMessage('words here now', 'X', [])).toContain('(none yet)')
  })
})
