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
/** From this length a name may be two letters off, not one. */
const NEAR_TWO_FROM = 8

/** Letters to change, add, drop or swap to turn one word into the other
 *  (Damerau-Levenshtein, the restricted kind). */
function editsBetween(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** Written as a name: a capital letter in the middle of a sentence - how the
 *  speech model writes a name it doesn't know ("Conor"), never "Today" at a
 *  sentence's start. */
function writtenAsName(heard: WordChunk[], i: number): boolean {
  if (i === 0 || /[.!?]["'”’)]*$/.test(heard[i - 1].text.trim())) return false
  return /^\p{Lu}/u.test(heard[i].text.trim().replace(/^[^\p{L}\p{N}]+/u, ''))
}

/** Every moment one of a picture's names is CLEARLY said - for what comes up
 *  on a word: the angle's pictures, the bank's pictures and its videos (his
 *  report 2026-12-15: "always Toyota"). Stricter than findMentions, which is
 *  for the brand's own name: only the name's spelling counts, never a heard
 *  word that merely sounds like it. To soundKey, "today", "data", "dude" and
 *  "todo" are all "Toyota", "sure" and "share" are "Siri", "apply" is
 *  "Apple" - on his 330 posted videos Toyota was listed 78 times, 77 of them
 *  wrongly.
 *  - one word: that word ("Toyota's" squashes to it). Split in two by the
 *    model ("chat GPT" for ChatGPT) only for a name of five letters or more,
 *    each piece two letters or more. No plurals: "characters" is not the
 *    picture "character".
 *  - several words ("Kit Kat"): each word in order, said together - or all of
 *    them written as one ("KitKat").
 *  - a one-word name of five letters or more, no digits, the model misspelled
 *    ("Conor" for connor): one letter off (two from eight letters), the same
 *    first letter, written as a name (a capital mid-sentence) - and not itself
 *    a word of another picture's name (`taken`), so "Tyron" stays Tyron
 *    Woodley's, not Tyson's.
 *  Mentions closer than a second are one, as in findMentions. */
export function findNamed(heard: WordChunk[], words: string[], taken: ReadonlySet<string> = new Set()): number[] {
  const names = words
    .map((w) => w.trim().split(/\s+/).map(squash).filter((part) => part.length > 0))
    .filter((parts) => parts.length > 0 && parts.length <= MAX_JOINED)
  if (names.length === 0) return []
  const { squashed } = indexOf(heard)
  const follows = (j: number) => heard[j].start - heard[j - 1].end <= JOIN_GAP_SEC

  /** The heard word is a misspelling of this one-word name. */
  const near = (i: number, name: string) => {
    const h = squashed[i]
    if (name.length < MIN_NEAR_NAME || /\d/.test(name) || /\d/.test(h) || h[0] !== name[0] || taken.has(h)) return false
    if (Math.abs(h.length - name.length) > 2 || !writtenAsName(heard, i)) return false
    return editsBetween(h, name) <= (name.length >= NEAR_TWO_FROM ? 2 : 1)
  }

  const hits: number[] = []
  for (let i = 0; i < heard.length; i++) {
    if (!squashed[i]) continue
    const found = names.some((parts) => {
      const whole = parts.join('')
      // Said as one word: "Toyota", "KitKat".
      if (squashed[i] === whole) return true
      // A name of several words, each said in order.
      if (parts.length > 1) {
        if (i + parts.length > heard.length) return false
        return parts.every((part, k) => squashed[i + k] === part && (k === 0 || follows(i + k)))
      }
      if (near(i, whole)) return true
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
