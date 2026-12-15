// Captions on the hook: the answer remembered on the phone, kept on the video
// when switched on the edit screen, and the words it puts in front of him.

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { captionWords, phrasesOf, retimePhrase, type CaptionWord } from './captions'
import { checkingFor, lastHookChoice, rememberHookChoice, switchHookCaptions, wordsToCheck, type Checking } from './hookChoice'

beforeEach(() => localStorage.clear())

/** "This app rocks." under a 3 s headline, "Link in bio." after it. */
const keep = [
  { start: 0, end: 4 },
  { start: 5, end: 10 },
]
const all = captionWords(
  [
    { text: 'This', start: 0.5, end: 0.8 },
    { text: 'app', start: 0.9, end: 1.2 },
    { text: 'rocks.', start: 1.3, end: 1.7 },
    { text: 'Link', start: 6, end: 6.3 },
    { text: 'in', start: 6.4, end: 6.5 },
    { text: 'bio.', start: 6.6, end: 7 },
  ],
  keep,
)
const texts = (words: { text: string }[]) => words.map((w) => w.text).join(' ')

describe('the hook answer kept on the phone', () => {
  it('is off until he chooses, then what he chose last', () => {
    expect(lastHookChoice()).toBe(false)
    rememberHookChoice(true)
    expect(lastHookChoice()).toBe(true)
    rememberHookChoice(false)
    expect(lastHookChoice()).toBe(false)
  })

  it('switched on the edit screen: kept on the video, and offered first next time', () => {
    const day = { captions: all, noZooms: true }
    const on = switchHookCaptions(day, true)
    expect(on).toEqual({ captions: all, noZooms: true, hookCaptions: true })
    expect(day).not.toHaveProperty('hookCaptions')
    expect(lastHookChoice()).toBe(true)
    expect(switchHookCaptions(on, false).hookCaptions).toBe(false)
    expect(lastHookChoice()).toBe(false)
  })
})

describe('the words put in front of him', () => {
  it('with the hook off, only those said after the headline; on, every one', () => {
    const off = wordsToCheck(all, keep, 3, false)
    expect(texts(off.shown.map((i) => all[i]))).toBe('Link in bio.')
    const on = wordsToCheck(all, keep, 3, true)
    expect(texts(on.shown.map((i) => all[i]))).toBe('This app rocks. Link in bio.')
  })

  it('every word when there is no headline, whatever the switch says', () => {
    expect(wordsToCheck(all, keep, 0, false).shown).toEqual(all.map((_, i) => i))
  })

  it('what he typed goes back after the hook words, so switching keeps it', () => {
    const off = wordsToCheck(all, keep, 3, false)
    const edited = off.shown.map((i) => all[i]).map((w) => (w.text === 'bio.' ? { ...w, text: 'bio!' } : w))
    const captions = off.merge(edited)
    expect(texts(captions)).toBe('This app rocks. Link in bio!')
    // Switched on: the video's captions now give every word, his fix in it.
    const again = captionWords(captions, keep)
    const on = wordsToCheck(again, keep, 3, true)
    expect(texts(on.shown.map((i) => again[i]))).toBe('This app rocks. Link in bio!')
    expect(texts(on.merge(on.shown.map((i) => again[i])))).toBe('This app rocks. Link in bio!')
  })
})

describe('the words kept while he fixes them (checkingFor)', () => {
  it('worked out once for the phrases in front of him', () => {
    const work = vi.fn(() => wordsToCheck(all, keep, 3, false))
    const visit = {}
    const first = checkingFor(null, visit, 'job1', keep, false, work)
    expect(checkingFor(first, visit, 'job1', [...keep], false, work)).toBe(first)
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('again for other cuts, the hook switched, another video, or the screen opened again', () => {
    const work = vi.fn(() => wordsToCheck(all, keep, 3, false))
    const visit = {}
    const first = checkingFor(null, visit, 'job1', keep, false, work)
    expect(checkingFor(first, visit, 'job1', [{ start: 5, end: 10 }], false, work)).not.toBe(first)
    expect(checkingFor(first, visit, 'job1', keep, true, work)).not.toBe(first)
    expect(checkingFor(first, visit, 'job2', keep, false, work)).not.toBe(first)
    expect(checkingFor(first, {}, 'job1', keep, false, work)).not.toBe(first)
    expect(work).toHaveBeenCalledTimes(5)
  })

  it('a fix that regroups the phrase where the headline ends keeps every word once', () => {
    // "so I found this coffee" said under the headline, "app called" after,
    // in one run: "coffee app called" is the first phrase he checks.
    const run = [
      { text: 'so', start: 1, end: 1.3 },
      { text: 'I', start: 1.4, end: 1.6 },
      { text: 'found', start: 1.7, end: 2 },
      { text: 'this', start: 2.1, end: 2.4 },
      { text: 'coffee', start: 2.5, end: 2.9 },
      { text: 'app', start: 3, end: 3.3 },
      { text: 'called', start: 3.4, end: 3.8 },
      { text: 'Link', start: 6, end: 6.3 },
      { text: 'in', start: 6.4, end: 6.5 },
      { text: 'bio.', start: 6.6, end: 7 },
    ]
    const whole = [{ start: 0, end: 10 }]
    const visit = {}
    let captions: CaptionWord[] | undefined
    let slot: Checking | null = null
    const draw = () => (slot = checkingFor(slot, visit, 'job1', whole, false, () => wordsToCheck(captionWords(captions ?? run, whole), whole, 3, false))).words
    const first = draw()
    const phrases = phrasesOf(first.shown.map((i) => first.all[i]))
    expect(phrases.map(texts)).toEqual(['coffee app called', 'Link in bio.'])
    const edited = [...retimePhrase(phrases[0], 'coffee app'), ...phrases[1]]
    captions = first.merge(edited)
    // Drawn again with his fix in the captions, then Approve: "this coffee
    // app" now reads as under the headline, but what he checks stays his.
    const again = draw()
    expect(texts(again.merge(edited))).toBe('so I found this coffee app Link in bio.')
  })

  it('... and a full stop typed there keeps the word said just before it', () => {
    // "so I found this coffee" under the headline, "app called Moonbrew and
    // it" after: a full stop after Moonbrew made "coffee" count as after.
    const run = [
      { text: 'so', start: 1, end: 1.2 },
      { text: 'I', start: 1.3, end: 1.5 },
      { text: 'found', start: 1.6, end: 1.8 },
      { text: 'this', start: 1.9, end: 2.1 },
      { text: 'coffee', start: 2.2, end: 2.6 },
      { text: 'app', start: 3.1, end: 3.3 },
      { text: 'called', start: 3.4, end: 3.6 },
      { text: 'Moonbrew', start: 3.7, end: 4.1 },
      { text: 'and', start: 4.2, end: 4.3 },
      { text: 'it', start: 4.4, end: 4.6 },
      { text: 'Link', start: 6, end: 6.3 },
      { text: 'in', start: 6.4, end: 6.5 },
      { text: 'bio.', start: 6.6, end: 7 },
    ]
    const whole = [{ start: 0, end: 10 }]
    const visit = {}
    let captions: CaptionWord[] | undefined
    let slot: Checking | null = null
    const draw = () => (slot = checkingFor(slot, visit, 'job1', whole, false, () => wordsToCheck(captionWords(captions ?? run, whole), whole, 3, false))).words
    const first = draw()
    const phrases = phrasesOf(first.shown.map((i) => first.all[i]))
    expect(phrases.map(texts)).toEqual(['app called Moonbrew and it', 'Link in bio.'])
    const edited = [...retimePhrase(phrases[0], 'app called Moonbrew. And it'), ...phrases[1]]
    captions = first.merge(edited)
    expect(texts(draw().merge(edited))).toBe('so I found this coffee app called Moonbrew. And it Link in bio.')
  })
})
