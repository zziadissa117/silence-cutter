import { describe, expect, it } from 'vitest'

import { FILLER_PROMPT, findMentions, findNamed, firing, listeningPrompt, nameWords, soundKey, squash } from './keywords'

const heard = (...words: [string, number][]) => words.map(([text, start]) => ({ text, start, end: start + 0.3 }))

describe('squash', () => {
  it('keeps only letters and digits, and drops a possessive', () => {
    expect(squash(' Inflow.')).toBe('inflow')
    expect(squash("Inflow's")).toBe('inflow')
    expect(squash('In-flow,')).toBe('inflow')
    expect(squash('Pump.Fun')).toBe('pumpfun')
  })
})

describe('soundKey', () => {
  it('gives the same key to the ways the model wrote the same name', () => {
    // Real spellings from whisper-tiny.en, across voices.
    expect(new Set(['Inflow', 'inflow', 'Enflow', 'influ'].map(soundKey)).size).toBe(1)
    expect(new Set(['Vertus', 'Virtus', 'Virtues', 'Verdes'].map(soundKey)).size).toBe(1)
  })

  it('keeps different words apart', () => {
    expect(soundKey('info')).not.toBe(soundKey('inflow'))
    expect(soundKey('various')).not.toBe(soundKey('vertus'))
    expect(soundKey('voters')).not.toBe(soundKey('vertus'))
  })
})

describe('findMentions', () => {
  it('finds the name as said, whatever its case and punctuation', () => {
    expect(findMentions(heard([' So', 0], [' Inflow', 0.5], [' pays.', 1]), ['inflow'])).toEqual([0.5])
  })

  it('finds the model’s own spellings of the name from the one spelling he typed', () => {
    expect(findMentions(heard([' about', 0], [' Virtues', 0.4]), ['Vertus'])).toEqual([0.4])
    expect(findMentions(heard([' about', 0], [" Virtu's", 0.4]), ['Vertus'])).toEqual([0.4])
    expect(findMentions(heard([' called', 0], [' Enflow', 0.4]), ['Inflow'])).toEqual([0.4])
    expect(findMentions(heard([' called', 0], [" Inflow's", 0.4]), ['Inflow'])).toEqual([0.4])
  })

  it('matches a name the model split in two, and one it joined', () => {
    expect(findMentions(heard([' I', 0], [' use', 0.3], [' in', 0.7], [' flow', 0.9]), ['inflow'])).toEqual([0.7])
    expect(findMentions(heard([' Inflow', 2]), ['in flow'])).toEqual([2])
  })

  it('never finds the name by sound across several words', () => {
    // "for this" sounds like "Vertus" - an everyday phrase must not bring the
    // logo up.
    expect(findMentions(heard([' for', 1], [' this', 1.2]), ['Vertus'])).toEqual([])
  })

  it('does not match ordinary words that only look a little like it', () => {
    expect(findMentions(heard([' info', 1], [' various', 3], [' voters', 5]), ['Inflow', 'Vertus'])).toEqual([])
  })

  it('finds a name of two words however the model spelled each one', () => {
    expect(findMentions(heard([' like', 0], [' Sidney', 0.5], [' Sweeny.', 0.9]), ['Sydney Sweeney'])).toEqual([0.5])
    expect(findMentions(heard([' Sydney', 2], [' Sweeney', 2.4]), ['Sydney Sweeney'])).toEqual([2])
  })

  it('does not find a two-word name from one of its words, or from words that only share sounds', () => {
    expect(findMentions(heard([' Sydney', 2], [' said', 2.4]), ['Sydney Sweeney'])).toEqual([])
    expect(findMentions(heard([' sadly', 2], [' swan', 2.4]), ['Sydney Sweeney'])).toEqual([])
  })

  it('counts the same moment once when two spellings both match it', () => {
    expect(findMentions(heard([' in', 1], [' flow', 1.2]), ['inflow', 'in flow', 'flow'])).toEqual([1])
  })

  it('returns every mention, in order', () => {
    expect(findMentions(heard([' Inflow', 1], [' is', 1.5], [' great', 2], [' Enflow', 9]), ['inflow'])).toEqual([1, 9])
  })

  it('finds nothing when there is nothing to listen for', () => {
    expect(findMentions(heard([' Inflow', 1]), [])).toEqual([])
    expect(findMentions(heard([' Inflow', 1]), ['  ', ','])).toEqual([])
  })
})

describe('findNamed (pictures and videos that come up on a word)', () => {
  it('never takes a word that only sounds like the name - "today" is not Toyota', () => {
    // To soundKey all of these sound like "Toyota" (his report 2026-12-15:
    // "always Toyota").
    const everyday = heard([' Today', 0], [' the', 0.5], [' data', 1], [' says', 1.5], [' dude,', 2], [' duty', 3], [' tidy', 4])
    expect(findNamed(everyday, ['Toyota'])).toEqual([])
    expect(findMentions(everyday, ['Toyota']).length).toBeGreaterThan(0)
  })

  it('finds the name said as it is spelled, and its possessive', () => {
    expect(findNamed(heard([' my', 0], [' Toyota', 0.4], [' broke', 0.9]), ['Toyota'])).toEqual([0.4])
    expect(findNamed(heard([' the', 0], [" Toyota's", 0.4]), ['Toyota'])).toEqual([0.4])
  })

  it('takes no plural of an everyday word: "characters" is not the picture "character"', () => {
    expect(findNamed(heard([' these', 0], [' characters', 0.4]), ['character'])).toEqual([])
    expect(findNamed(heard([' my', 0], [' views', 0.4]), ['view'])).toEqual([])
  })

  it('finds a name the model misspelled, written as a name, when no other picture has that word', () => {
    // "Conor" for the picture "connor": one letter off, a capital mid-sentence.
    expect(findNamed(heard([' if', 0], [' Conor', 0.3], [' wins', 0.7]), ['connor'])).toEqual([0.3])
    // Not at a sentence's start, where every word has a capital ...
    expect(findNamed(heard([' Conor', 0], [' wins', 0.4]), ['connor'])).toEqual([])
    expect(findNamed(heard([' done.', 0], [' Conor', 0.4]), ['connor'])).toEqual([])
    // ... not lower case, not a short name, not another first letter ...
    expect(findNamed(heard([' the', 0], [' conor', 0.3]), ['connor'])).toEqual([])
    expect(findNamed(heard([' ask', 0], [' Sury', 0.3]), ['siri'])).toEqual([])
    expect(findNamed(heard([' the', 0], [' Konnor', 0.3]), ['connor'])).toEqual([])
    // ... and not a word another picture is named by: Tyron is Tyron Woodley's.
    expect(findNamed(heard([' and', 0], [' Tyron', 0.3]), ['tyson'], new Set(['tyron', 'woodley']))).toEqual([])
    expect(findNamed(heard([' and', 0], [' Tyron', 0.3]), ['tyson'])).toEqual([0.3])
    // Never with a number in it.
    expect(findNamed(heard([' the', 0], [' Model 4', 0.3]), ['model 3'])).toEqual([])
  })

  it('does not take a word that only contains the name, or is contained in it', () => {
    expect(findNamed(heard([' cardboard', 1], [' scar', 2]), ['card'])).toEqual([])
    expect(findNamed(heard([' car', 1]), ['card'])).toEqual([])
  })

  it('finds a name of several words only when all are said, in order, together', () => {
    expect(findNamed(heard([' a', 0], [' Kit', 0.4], [' Kat', 0.7]), ['Kit Kat'])).toEqual([0.4])
    expect(findNamed(heard([' a', 0], [' KitKat', 0.4]), ['Kit Kat'])).toEqual([0.4])
    expect(findNamed(heard([' Kit', 0.4], [' was', 0.7]), ['Kit Kat'])).toEqual([])
    expect(findNamed(heard([' Kat', 0.4], [' Kit', 0.7]), ['Kit Kat'])).toEqual([])
    // A pause between the words: not one name.
    expect(findNamed([{ text: ' Kit', start: 0, end: 0.3 }, { text: ' Kat', start: 2, end: 2.3 }], ['Kit Kat'])).toEqual([])
  })

  it('finds a long name the model wrote in pieces, never a short one', () => {
    expect(findNamed(heard([' use', 0], [' chat', 0.4], [' GPT', 0.7]), ['ChatGPT'])).toEqual([0.4])
    expect(findNamed(heard([' I', 0], [' use', 0.3], [' in', 0.7], [' flow', 0.9]), ['Inflow'])).toEqual([0.7])
    // "a" then "I" is not AI.
    expect(findNamed(heard([' a', 0], [' I', 0.2], [' mean', 0.4]), ['AI'])).toEqual([])
    expect(findNamed(heard([' the', 0], [' AI', 0.2]), ['AI'])).toEqual([0.2])
  })

  it('returns every mention once, in order', () => {
    expect(findNamed(heard([' Toyota', 1], [' toyota', 1.3], [' is', 2], [' Toyota', 9]), ['Toyota', 'toyota'])).toEqual([1, 9])
  })

  it('lists every word of the names, for the misspelling guard', () => {
    expect([...nameWords([['Tyron Woodley'], ["Kit Kat", 'kitkat']])]).toEqual(['tyron', 'woodley', 'kit', 'kat', 'kitkat'])
  })

  it('finds nothing when there is nothing to listen for', () => {
    expect(findNamed(heard([' Toyota', 1]), [])).toEqual([])
    expect(findNamed(heard([' Toyota', 1]), ['  ', ','])).toEqual([])
  })
})

describe('firing', () => {
  it('keeps only the first mention unless asked for every one', () => {
    expect(firing([1, 5, 9], 'first')).toEqual([1])
    expect(firing([1, 5, 9], 'every')).toEqual([1, 5, 9])
    expect(firing([], 'first')).toEqual([])
  })
})

describe('listeningPrompt', () => {
  it('names each word once, as he typed it', () => {
    expect(listeningPrompt(['Vertus', 'vertus', ' Sydney '])).toBe('Vertus, Sydney.')
    expect(listeningPrompt([])).toBe('')
  })

  it('adds the fillers after the names when the "um"s are to be cut, and alone when there are no names', () => {
    expect(listeningPrompt(['Vertus'], { fillers: true })).toBe(`Vertus. ${FILLER_PROMPT}`)
    expect(listeningPrompt([], { fillers: true })).toBe(FILLER_PROMPT)
    expect(FILLER_PROMPT).toMatch(/\bum\b/)
    expect(FILLER_PROMPT).toMatch(/\buh\b/)
  })
})
