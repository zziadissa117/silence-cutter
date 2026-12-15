// Finds the moments he says the brand's name, from the words the speech model
// heard.
//
// The model on the phone is the small one, and it has never heard of most
// brands: left to itself it wrote "Inflow" as inflow, in flow, info, Enlow,
// and "Vertus" as Virtus, Virtues, Vatuz, Vetis, Verdes - a different guess
// most times. Two things fix that between them:
//
//   - the model is told the brand's name before it listens (see
//     transcribe.worker.ts), so it mostly writes it correctly. Measured on
//     14 sentences across 7 voices: Vertus 14/14, Inflow 12/14 - the other
//     two came back "Enflow".
//   - a single heard word is accepted when it SOUNDS like the name - same
//     consonants in the same order, vowels allowed to differ - which catches
//     Enflow, Virtues and Virtu's.
//
// The sound-alike match is made one heard word against one word of the name.
// Across several heard words it would find a one-word name inside ordinary
// phrases ("for this" sounds like "Vertus"), so there only the exact spelling
// counts - which still finds "in flow" for "Inflow". A name that is itself
// several words ("Sydney Sweeney") is matched word for word: each heard word
// must sound like its word of the name, so "Sidney Sweeny" counts and two
// unrelated words cannot.

import type { WordChunk } from '../media/fillerWords'

/** Lowercase letters and digits only. "Inflow's" → "inflow", "In-flow." →
 *  "inflow". */
export function squash(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

const VOWEL = /[aeiouy]/

/** How a word sounds, roughly: its consonants in order, with the pairs a
 *  speech model mixes up (t/d, s/z, f/v, k/g, p/b) folded together, and
 *  every run of vowels reduced to one mark. "Vertus", "Virtues" and "Verdes"
 *  all come out "fartas"; "Inflow" and "Enflow" both "anfla". */
export function soundKey(word: string): string {
  let s = squash(word).replace(/[0-9]/g, '')
  s = s
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/x/g, 'ks')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/gh/g, 'g')
    .replace(/b/g, 'p')
    .replace(/d/g, 't')
    .replace(/g/g, 'k')
    .replace(/v/g, 'f')
    .replace(/z/g, 's')
  let key = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    // "w" and "h" only count before a vowel: the w in "flow" and the h in
    // "oh" are not heard as consonants.
    if ((c === 'w' || c === 'h') && !VOWEL.test(s[i + 1] ?? '')) continue
    const mark = VOWEL.test(c) ? 'a' : c
    if (key[key.length - 1] !== mark) key += mark
  }
  return key
}

/** Too short to tell apart from ordinary words by sound alone. */
const MIN_KEY = 4
/** The same, for one word of a name of several words - which is already
 *  specific, since every word has to match in order. */
const MIN_WORD_KEY = 3

const MAX_JOINED = 3

/** Words further apart than this are not one name said in pieces: "I'm
 *  in. ... Flow state is real" is not Inflow. The seam spokenWords uses. */
const JOIN_GAP_SEC = 0.6

/** Two mentions closer together than this are one mention - the same name
 *  matched twice, as "in flow" and "inflow". */
const SAME_MENTION_SEC = 1

/** Each heard word squashed and keyed once, however many names are looked
 *  for in the same list - a video is searched once per picture, sound and
 *  campaign, and a ten-minute take is well over a thousand words. A heard
 *  word ending in 's is keyed both ways: "Inflow's" is Inflow, but "Virtu's"
 *  is the model's way of writing Virtus. */
interface HeardIndex {
  squashed: string[]
  keys: string[]
  plainKeys: string[]
}
const indexes = new WeakMap<WordChunk[], HeardIndex>()
function indexOf(heard: WordChunk[]): HeardIndex {
  let index = indexes.get(heard)
  if (!index) {
    index = {
      squashed: heard.map((w) => squash(w.text)),
      keys: heard.map((w) => soundKey(w.text)),
      plainKeys: heard.map((w) => soundKey(w.text.replace(/['’]/g, ''))),
    }
    indexes.set(heard, index)
  }
  return index
}

/** Every moment one of `words` is said, as the time the first heard word of
 *  the match starts, in order. */
export function findMentions(heard: WordChunk[], words: string[]): number[] {
  const spellings = new Set(words.map(squash).filter((w) => w.length > 0))
  if (spellings.size === 0) return []
  const sounds = new Set(
    words.map((w) => soundKey(w)).filter((k) => k.length >= MIN_KEY),
  )
  const { squashed, keys, plainKeys } = indexOf(heard)
  const soundsLike = (i: number) => sounds.has(keys[i]) || sounds.has(plainKeys[i])
  // Said right after the word before, not across a pause.
  const follows = (j: number) => heard[j].start - heard[j - 1].end <= JOIN_GAP_SEC

  // Names of more than one word, as the key of each word in turn.
  const phrases = words
    .map((w) => w.trim().split(/\s+/).filter((part) => squash(part)))
    .filter((parts) => parts.length > 1 && parts.length <= MAX_JOINED)
    .map((parts) => parts.map((part) => ({ key: soundKey(part), spelling: squash(part) })))
  const wordMatches = (i: number, target: { key: string; spelling: string }) =>
    squashed[i] === target.spelling ||
    (target.key.length >= MIN_WORD_KEY && (keys[i] === target.key || plainKeys[i] === target.key))

  const hits: number[] = []
  for (let i = 0; i < heard.length; i++) {
    if (!squashed[i]) continue
    if (soundsLike(i)) {
      hits.push(heard[i].start)
      continue
    }
    if (
      phrases.some(
        (parts) => i + parts.length <= heard.length && parts.every((part, k) => wordMatches(i + k, part) && (k === 0 || follows(i + k))),
      )
    ) {
      hits.push(heard[i].start)
      continue
    }
    let joined = ''
    for (let j = i; j < Math.min(heard.length, i + MAX_JOINED); j++) {
      if (j > i && !follows(j)) break
      joined += squashed[j]
      if (spellings.has(joined)) {
        hits.push(heard[i].start)
        break
      }
    }
  }

  hits.sort((a, b) => a - b)
  const distinct: number[] = []
  for (const t of hits) {
    if (distinct.length === 0 || t - distinct[distinct.length - 1] >= SAME_MENTION_SEC) distinct.push(t)
  }
  return distinct
}

/** A one-word name this short is only ever matched as its own heard word:
 *  joined across words, "a" and "I" said one after the other would be "AI". */
const MIN_JOINED_NAME = 5

/** A name the model misspelled ("Conor" for connor) is still found when it is
 *  at least this long: shorter ones are too close to everyday words. */
const MIN_NEAR_NAME = 5
/** From this length a name may be a little more off. */
const LONG_NEAR_NAME = 10

const VOWELS = new Set('aeiouy')
/** Letters a speech model swaps for each other in a name it doesn't know. */
const ALIKE = new Set(['bp', 'pb', 'dt', 'td', 'gk', 'kg', 'ck', 'kc', 'cs', 'sc', 'sz', 'zs', 'fv', 'vf', 'gj', 'jg'])

/** How far a heard word is from a name, counting only the slips a speech
 *  model makes writing a name it doesn't know as half a slip: a vowel for a
 *  vowel ("Sidney" Sydney), a letter that sounds alike ("ChatGBT"), a doubled
 *  letter or a vowel dropped or added ("Conor" connor, "Sweeny" Sweeney).
 *  Any other change - a different consonant - counts whole: "Linda" is not
 *  Lindt, "Identity" not identify, "Streaming" not screaming. */
function slipsBetween(heard: string, name: string): number {
  const sub = (a: string, b: string) => (a === b ? 0 : (VOWELS.has(a) && VOWELS.has(b)) || ALIKE.has(a + b) ? 0.5 : 1)
  /** Dropping or adding word[k]: a vowel or a doubled letter is a slip. */
  const indel = (word: string, k: number) => (VOWELS.has(word[k]) || word[k] === word[k - 1] || word[k] === word[k + 1] ? 0.5 : 1)
  const d: number[][] = Array.from({ length: heard.length + 1 }, () => Array<number>(name.length + 1).fill(0))
  for (let i = 1; i <= heard.length; i++) d[i][0] = d[i - 1][0] + indel(heard, i - 1)
  for (let j = 1; j <= name.length; j++) d[0][j] = d[0][j - 1] + indel(name, j - 1)
  for (let i = 1; i <= heard.length; i++) {
    for (let j = 1; j <= name.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + indel(heard, i - 1), d[i][j - 1] + indel(name, j - 1), d[i - 1][j - 1] + sub(heard[i - 1], name[j - 1]))
      if (i > 1 && j > 1 && heard[i - 1] === name[j - 2] && heard[i - 2] === name[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[heard.length][name.length]
}

/** Written as a name: a capital letter in the middle of a sentence - how the
 *  speech model writes a name it doesn't know ("Conor"), never "Today" at a
 *  sentence's start. */
function writtenAsName(heard: WordChunk[], i: number): boolean {
  if (i === 0 || /[.!?]["'”’)]*$/.test(heard[i - 1].text.trim())) return false
  return /^\p{Lu}/u.test(heard[i].text.trim().replace(/^[^\p{L}\p{N}]+/u, ''))
}

/** A piece of a number the speech model wrote in two: "$10" then ",000",
 *  "10" then ".5%". Neither is a word of its own. */
const NUMBER_TAIL = /^[.,]\d|^%/

/** Every moment one of a picture's names is CLEARLY said - for what comes up
 *  on a word: the angle's pictures, the bank's pictures and its videos (his
 *  report 2026-12-15: "always Toyota"). Stricter than findMentions, which is
 *  for the brand's own name: only the name's spelling counts, never a heard
 *  word that merely sounds like it. To soundKey, "today", "data", "dude" and
 *  "todo" are all "Toyota", "sure" and "share" are "Siri", "apply" is
 *  "Apple" - on his 330 posted videos Toyota was listed 78 times, 77 of them
 *  wrongly.
 *  - one word: that word ("Toyota's" squashes to it, "cookie's" is cookies).
 *    Split by the model ("chat GPT" for ChatGPT) only for a name of five
 *    letters or more, each piece two letters or more. No plurals:
 *    "characters" is not the picture "character". Never part of a number the
 *    model wrote in two: "$10" of "$10,000" is not the picture "10".
 *  - several words ("Kit Kat", "Prime GSP and prime Khabib"): each word in
 *    order, said together, punctuation between them skipped ("Ben & Jerry's")
 *    - or all of them written as one ("KitKat").
 *  - a misspelling of a name ("Conor" for connor, "Dustin Poirer"): a word of
 *    five letters or more, no digits, written as a name (a capital
 *    mid-sentence), with the same first letter, only the speech model's kind
 *    of slips (slipsBetween: half a slip at most, one from ten letters), not
 *    itself a word of another picture's name (`taken`), not the name with
 *    more on its end ("YouTuber"), and never a word also heard in lower case
 *    in the same take - that one is an everyday word.
 *  Mentions closer than a second are one, as in findMentions. */
export function findNamed(heard: WordChunk[], words: string[], taken: ReadonlySet<string> = new Set()): number[] {
  const names = words
    .map((w) => w.trim().split(/\s+/).map(squash).filter((part) => part.length > 0))
    .filter((parts) => parts.length > 0)
  if (names.length === 0) return []
  const { squashed } = indexOf(heard)
  /** Each heard word with its apostrophes kept as letters: "cookie's" ->
   *  cookies (squash drops the 's). */
  const plainWords = heard.map((w) => squash(w.text.replace(/['’]/g, '')))
  /** Words also heard in lower case somewhere in the take. */
  const lower = new Set(heard.filter((w) => /^\p{Ll}/u.test(w.text.trim())).map((w) => squash(w.text)))
  const follows = (j: number) => heard[j].start - heard[j - 1].end <= JOIN_GAP_SEC
  /** Part of a number written in two pieces: not a word of its own. */
  const numberPiece = (i: number) => NUMBER_TAIL.test(heard[i].text) || (i + 1 < heard.length && NUMBER_TAIL.test(heard[i + 1].text))
  const is = (i: number, word: string) => squashed[i] === word || plainWords[i] === word

  /** The heard word is a misspelling of this word of a name. */
  const near = (i: number, word: string) => {
    const h = squashed[i]
    if (word.length < MIN_NEAR_NAME || /\d/.test(word) || /\d/.test(h) || h[0] !== word[0]) return false
    if (taken.has(h) || lower.has(h) || h.startsWith(word) || word.startsWith(h)) return false
    if (Math.abs(h.length - word.length) > 2 || !writtenAsName(heard, i)) return false
    return slipsBetween(h, word) <= (word.length >= LONG_NEAR_NAME ? 1 : 0.5)
  }

  const hits: number[] = []
  for (let i = 0; i < heard.length; i++) {
    if (!squashed[i] || numberPiece(i)) continue
    const found = names.some((parts) => {
      const whole = parts.join('')
      // Said as one word: "Toyota", "KitKat" - or a slip of it.
      if (is(i, whole) || near(i, whole)) return true
      // A name of several words, each said in order (or a slip of it).
      if (parts.length > 1) {
        let j = i
        for (const [k, part] of parts.entries()) {
          // Punctuation the model wrote as a word of its own ("&") is skipped.
          while (k > 0 && j < heard.length && !squashed[j]) j++
          if (j >= heard.length || (k > 0 && !follows(j)) || numberPiece(j)) return false
          if (!is(j, part) && !near(j, part)) return false
          j++
        }
        return true
      }
      // A long one-word name the model wrote in pieces: "in flow", "chat GPT".
      if (whole.length < MIN_JOINED_NAME || squashed[i].length < 2) return false
      let joined = squashed[i]
      for (let j = i + 1; j < Math.min(heard.length, i + MAX_JOINED); j++) {
        if (!squashed[j] || squashed[j].length < 2 || !follows(j)) return false
        joined += squashed[j]
        if (joined === whole) return true
        if (joined.length >= whole.length) return false
      }
      return false
    })
    if (found) hits.push(heard[i].start)
  }

  const distinct: number[] = []
  for (const t of hits) {
    if (distinct.length === 0 || t - distinct[distinct.length - 1] >= SAME_MENTION_SEC) distinct.push(t)
  }
  return distinct
}

/** Every word of these names, for findNamed's `taken`: a misspelling can't
 *  be one of them. */
export function nameWords(names: readonly (readonly string[])[]): Set<string> {
  const out = new Set<string>()
  for (const list of names) for (const name of list) for (const part of name.trim().split(/\s+/)) {
    const key = squash(part)
    if (key) out.add(key)
  }
  return out
}

/** One picture for one name: a shared picture named like one of the
 *  campaign's own is left out - the campaign's comes up (his report
 *  2026-12-15: Money pilot's Apple/Siri and the shared Siri both came up). In
 *  the list's own order. */
export function ownOverShared<T extends { words: string[]; campaignId?: string }>(pictures: readonly T[]): T[] {
  const ownNames = new Set(pictures.filter((p) => p.campaignId).flatMap((p) => p.words.map(squash)).filter((w) => w.length > 0))
  return pictures.filter((p) => p.campaignId || !p.words.some((w) => ownNames.has(squash(w))))
}

/** When a picture's names are said in a video: on the exact words first,
 *  then the rough ones (a name only they make out, spelled across pieces the
 *  captions joined back into one) - the same for the questions page's list
 *  and for the video (moments.wordMoments). */
export function namedIn(
  plan: { words: WordChunk[]; spoken?: WordChunk[] },
  mentions: 'first' | 'every',
  taken: ReadonlySet<string>,
): (words: string[]) => number[] {
  const exact = plan.spoken ?? plan.words
  return (words) => {
    const found = firing(findNamed(exact, words, taken), mentions)
    return found.length > 0 ? found : firing(findNamed(plan.words, words, taken), mentions)
  }
}

/** The mentions that fire: all of them, or only the first. */
export function firing(mentions: number[], which: 'first' | 'every'): number[] {
  return which === 'first' ? mentions.slice(0, 1) : mentions
}

/** How much the speech model may be told before it listens. Whisper keeps
 *  about 220 tokens of prompt, and every token of it is one fewer token of
 *  transcript in the same window - so this stays well inside, whoever is
 *  asking: a bank of a hundred pictures is cut off, not transcribed over. */
export const PROMPT_CHARS = 480

/** What the speech model is told before it listens: the names, spelled the
 *  way he typed them, in the order given - most important first, since the
 *  list is cut off at PROMPT_CHARS (less the filler line when that goes
 *  too). Whisper takes this as text that came just before, and writes those
 *  names the same way when it hears them. */
export function listeningPrompt(words: string[], { fillers = false }: { fillers?: boolean } = {}): string {
  // The first spelling of each wins - the campaign's brand name comes first.
  const names = new Map<string, string>()
  const room = PROMPT_CHARS - (fillers ? FILLER_PROMPT.length + 1 : 0)
  let length = 0
  for (const word of words) {
    const key = squash(word)
    if (!key || names.has(key)) continue
    const name = word.trim()
    if (length + name.length + 2 > room) break
    names.set(key, name)
    length += name.length + 2
  }
  const parts = names.size > 0 ? [`${[...names.values()].join(', ')}.`] : []
  if (fillers) parts.push(FILLER_PROMPT)
  return parts.join(' ')
}

/** Told after the names when "um"s are to be cut. Whisper was trained on
 *  transcripts with the "um"s and "uh"s taken out, so left to itself it
 *  leaves them out too - on 219 of his posted videos (29,650 words) it
 *  wrote "um" once. It writes them down when the text it is told came just
 *  before has them in it. Measured here with tiny.en (the phone's model) on
 *  89 s of radio talk: 0 fillers with no prompt or the names alone, 7 of the
 *  14 that a model trained on word-for-word transcripts heard with this;
 *  and none invented on read speech, laughter or French. A longer prompt
 *  ("Umm, let me think like, hmm...") got the model stuck repeating itself
 *  on one stretch; this short, plain one did not. */
export const FILLER_PROMPT = 'So, um, I think, uh, yeah.'
