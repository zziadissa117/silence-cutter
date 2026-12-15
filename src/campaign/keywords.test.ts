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
    // "Conor" for the picture "connor": a doubled letter dropped, a capital mid-sentence.
    expect(findNamed(heard([' if', 0], [' Conor', 0.3], [' wins', 0.7]), ['connor'])).toEqual([0.3])
    // A vowel for a vowel, a letter that sounds alike.
    expect(findNamed(heard([' max', 0], [' Halloway', 0.3]), ['max holloway'])).toEqual([0])
    expect(findNamed(heard([' I', 0], [' use', 0.2], [' ChatGBT', 0.4]), ['chat gpt'])).toEqual([0.4])
    // Each word of a name of several words may be a slip.
    expect(findNamed(heard([' then', 0], [' Dustin', 0.3], [' Poirer', 0.6], [' won', 0.9]), ['dustin poirier'])).toEqual([0.3])
    expect(findNamed(heard([' like', 0], [' Sidney', 0.3], [' Sweeny', 0.6]), ['Sydney Sweeney'])).toEqual([0.3])
    // Not at a sentence's start, where every word has a capital ...
    expect(findNamed(heard([' Conor', 0], [' wins', 0.4]), ['connor'])).toEqual([])
    expect(findNamed(heard([' done.', 0], [' Conor', 0.4]), ['connor'])).toEqual([])
    // ... not lower case, not a short name, not another first letter ...
    expect(findNamed(heard([' the', 0], [' conor', 0.3]), ['connor'])).toEqual([])
    expect(findNamed(heard([' ask', 0], [' Sury', 0.3]), ['siri'])).toEqual([])
    expect(findNamed(heard([' the', 0], [' Konnor', 0.3]), ['connor'])).toEqual([])
    // ... not a word another picture is named by ...
    expect(findNamed(heard([' and', 0], [' Tyron', 0.3]), ['tyson'], new Set(['tyron', 'woodley']))).toEqual([])
    // ... never with a number in it.
    expect(findNamed(heard([' the', 0], [' Model 4', 0.3]), ['model 3'])).toEqual([])
  })

  it('never takes another everyday word written with a capital for a name (the tester\'s lines)', () => {
    const line = (...words: string[]) => heard(...words.map((w, i): [string, number] => [` ${w}`, i * 0.3]))
    // A different consonant is not a slip the speech model makes.
    expect(findNamed(line('my', 'mom', 'Linda,', 'she'), ['lindt'])).toEqual([])
    expect(findNamed(line('read', 'the', 'Clause', 'again'), ['claude'])).toEqual([])
    expect(findNamed(line('my', 'Identity', 'online'), ['identify'])).toEqual([])
    expect(findNamed(line('he', 'was', 'Streaming', 'it'), ['screaming'])).toEqual([])
    expect(findNamed(line('about', 'it,', 'Needs', 'come'), ['nerds'])).toEqual([])
    expect(findNamed(line('three,', 'Tyron', 'Woodley'), ['tyson'])).toEqual([])
    expect(findNamed(line('my', 'friend', 'Cliff', 'called'), ['klyft', 'Clift', 'clyft'])).toEqual([])
    // The name with more on its end is another word.
    expect(findNamed(line('watch', 'this', 'YouTuber,', 'he'), ['youtube'])).toEqual([])
    // A word also heard in lower case in the take is an everyday word.
    expect(findNamed(line('my', 'Conor', 'and', 'conor', 'again'), ['connor'])).toEqual([])
  })

  it('never takes a piece of a number the model wrote in two', () => {
    expect(findNamed([{ text: ' made', start: 0, end: 0.3 }, { text: ' $10', start: 0.3, end: 0.5 }, { text: ',000', start: 0.5, end: 0.7 }], ['ten', '10'])).toEqual([])
    expect(findNamed([{ text: ' up', start: 0, end: 0.3 }, { text: ' 10', start: 0.3, end: 0.5 }, { text: '.5%', start: 0.5, end: 0.7 }], ['10'])).toEqual([])
    expect(findNamed(heard([' only', 0], [' $28', 0.3], [' a', 0.6], [' year', 0.8]), ['28'])).toEqual([0.3])
  })

  it('finds names of four words or more, and skips punctuation the model wrote as a word', () => {
    expect(findNamed(heard([' Prime', 0], [' GSP', 0.3], [' and', 0.6], [' prime', 0.8], [' Khabib', 1.1]), ['prime gsp and prime khabib'])).toEqual([0])
    expect(findNamed(heard([' love', 0], [' Ben', 0.3], [' &', 0.5], [" Jerry's", 0.6]), ["Ben & Jerry's"])).toEqual([0.3])
  })

  it("reads a possessive both ways: \"cookie's\" is the picture cookies", () => {
    expect(findNamed(heard([' your', 0], [" cookie's", 0.3], [' off', 0.6]), ['cookies'])).toEqual([0.3])
    expect(findNamed(heard([' the', 0], [' Draft', 0.3], [" King's", 0.6], [' app', 0.9]), ['draft kings'])).toEqual([0.3])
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
