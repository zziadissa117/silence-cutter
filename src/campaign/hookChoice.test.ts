// Captions on the hook: the answer remembered on the phone, kept on the video
// when switched on the edit screen, and the words it puts in front of him.

import { beforeEach, describe, expect, it } from 'vitest'

import { captionWords } from './captions'
import { lastHookChoice, rememberHookChoice, switchHookCaptions, wordsToCheck } from './hookChoice'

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
