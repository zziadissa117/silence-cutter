// Claude's check of a video's captions, asked for the moment the questions
// page opens - his words (2026-12-15): "Start Claude's caption check the
// moment the questions page opens". It used to start only when the edit
// screen opened after Next, so he waited on the quick check for an answer
// that could have been on its way while he set the campaign and the music.
//
// One check per thing Claude is asked - the video, its campaign and angle,
// the phrases. Asked again, the same one is handed back: never a second
// request, never a second bill. The edit screen takes its answer: already
// here, Claude's fixes go in and its marks show from the start; still on its
// way, the captions wait for it as they always did. A check that failed is
// forgotten, so the next ask (Next, or the edit screen) sends it again.
// Kept for the session only: after a reload the phone's own "checked once"
// list (CaptionReview wasChecked) still keeps a video from being paid for
// twice.

import { phrasesOf, type CaptionWord } from './captions'
import type { RecheckContext, RecheckResult } from './posting'

/** How long after a change on the questions page Claude starts again: he is
 *  often still changing it (a headline emptied to be written again). */
export const START_AGAIN_MS = 1000

/** A phrase as one line: exactly what the captions show and send (CaptionReview's textOf). */
export const phraseText = (phrase: CaptionWord[]): string =>
  phrase
    .map((w) => w.text.trim())
    .filter(Boolean)
    .join(' ')

/** The phrases Claude reads of these words, grouped as the captions group them. */
export const phraseTexts = (words: CaptionWord[]): string[] => phrasesOf(words).map(phraseText)

/** Which of a video's words are captioned: all of them, or those said after
 *  its headline (captions off on the hook) - hookChoice.wordsToCheck. */
export const shownOf = (hookSec: number, hookOn: boolean): string => (hookOn || hookSec <= 0 ? 'all' : `after ${hookSec}`)

/** A video as Claude is asked about it: where it goes and which of its
 *  words. Changed, it is another check (the questions page's Goes to, the
 *  headline emptied or written, Captions on the hook). */
export interface CheckShape {
  job: string
  campaign: string
  angle: string
  /** shownOf. */
  shown: string
}

/** Everything Claude is sent. */
export interface CheckInput extends CheckShape {
  phrases: string[]
  vocabulary: string[]
  context: RecheckContext
}

/** Claude's answer put on the phrases as they are now, for the captions to
 *  start from: `texts` with its fixes in, which it changed (and what they
 *  said `before`) and which it wasn't sure of. */
export interface CheckMarks {
  texts: string[]
  changed: number[]
  /** Absent: the answer said nothing about it. */
  unsure?: number[]
  before: string[]
  cents: number
  error?: string
}

/** What the edit screen's captions get of a check asked before they opened. */
export type AskedCheck = { answered: CheckMarks } | { waiting: Promise<RecheckResult> }

const NOTHING: RecheckResult = { phrases: [], changed: [], costCents: 0 }

interface Check {
  input: CheckInput
  promise: Promise<RecheckResult>
  result?: RecheckResult
  /** Waiting its turn (not sent yet): sends it now. */
  go?: () => void
  /** Waiting its turn: drops it, never sent. */
  drop?: () => void
  /** Its answer as seen from the phrases shown now (`view`). */
  views: Map<string, Promise<RecheckResult>>
}

const sameShape = (a: CheckShape, b: CheckShape) => a.job === b.job && a.campaign === b.campaign && a.angle === b.angle && a.shown === b.shown
/** The same video going to the same place, whatever its words captioned. */
const samePlace = (a: CheckShape, b: CheckShape) => a.job === b.job && a.campaign === b.campaign && a.angle === b.angle
/** Every one of these phrases was read by Claude in this check: asked as it
 *  is, or written so by Claude (its fix, put in since). */
const readsAll = (check: Check, phrases: readonly string[]) =>
  phrases.length > 0 && phrases.every((p) => check.input.phrases.includes(p) || Boolean(check.result?.phrases.includes(p)))
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Where `text` is in `list`: at `i` if it is there, else its first place. */
function placeOf(list: readonly string[], text: string, i: number, ok: (k: number) => boolean = () => true): number {
  if (list[i] === text && ok(i)) return i
  return list.findIndex((t, k) => t === text && ok(k))
}

/** An answer about the phrases `asked`, read for `texts`: each phrase still
 *  as Claude read it takes its answer; one Claude never read stays as it
 *  is. The same answer when they are the same phrases. */
export function answerOn(texts: string[], asked: string[], result: RecheckResult): RecheckResult {
  if (texts.length === asked.length && texts.every((t, i) => t === asked[i])) return result
  const phrases = [...texts]
  const changed: number[] = []
  const unsure: number[] = []
  texts.forEach((text, i) => {
    const j = placeOf(asked, text, i)
    if (j < 0) return
    if (result.changed.includes(j) && result.phrases[j] !== undefined && result.phrases[j] !== text) {
      phrases[i] = result.phrases[j]
      changed.push(i)
    }
    if (result.unsure?.includes(j)) unsure.push(i)
  })
  return { ...result, phrases, changed, ...(result.unsure ? { unsure } : {}) }
}

/** The fix of `before` into `after`, as kept in `presented`. */
const fixKey = (before: string, after: string) => `${oneLine(before)}\u0000${oneLine(after)}`

/** Claude's answers (newest first) put on the phrases as they are now: a
 *  phrase still as Claude read it gets its fix - unless he has had that fix
 *  in front of him already (`presented`: an Undo stays undone, and that
 *  phrase is his, not counted as Claude's); a phrase Claude wrote is marked
 *  as changed, from what it said before. Null when no answer covers any
 *  phrase; `covered` counts the phrases one does. */
export function marksFrom(
  texts: string[],
  answers: { asked: string[]; result: RecheckResult }[],
  presented: ReadonlySet<string> = new Set(),
): (CheckMarks & { covered: number }) | null {
  if (answers.length === 0) return null
  const newest = answers[0].result
  const marks: CheckMarks & { covered: number } = {
    texts: [...texts],
    changed: [],
    unsure: newest.unsure ? [] : undefined,
    before: [...texts],
    cents: newest.costCents,
    covered: 0,
  }
  let byNewest = false
  texts.forEach((text, i) => {
    // The newest answer that read this phrase says what it is now; an
    // older one may still have written it.
    let decided = false
    let undone = false
    for (const [n, { asked, result }] of answers.entries()) {
      const j = placeOf(asked, text, i)
      if (j >= 0) {
        if (decided) continue
        decided = true
        if (n === 0) byNewest = true
        if (result.unsure?.includes(j)) marks.unsure?.push(i)
        const fix = result.changed.includes(j) ? result.phrases[j] : undefined
        if (fix !== undefined && fix !== text) {
          if (presented.has(fixKey(text, fix))) {
            undone = true
            continue
          }
          marks.texts[i] = fix
          marks.changed.push(i)
          break
        }
        continue
      }
      const k = placeOf(result.phrases, text, i, (k) => result.changed.includes(k) && asked[k] !== undefined && asked[k] !== text)
      if (k < 0) continue
      if (!decided) {
        decided = true
        if (n === 0) byNewest = true
        if (result.unsure?.includes(k)) marks.unsure?.push(i)
      }
      marks.changed.push(i)
      marks.before[i] = asked[k]
      break
    }
    if (decided && !undone) marks.covered++
  })
  if (marks.covered === 0) return null
  if (byNewest && newest.error) marks.error = newest.error
  return marks
}

/** The checks of one session (CampaignApp keeps one). `send` asks Claude.
 *  The questions page's go `atOnce` at a time, in the order asked - the
 *  order he goes through them (Edit 25 must not send 25 at once); the edit
 *  screen's own go at once. */
export class CaptionChecks {
  private checks: Check[] = []
  /** Videos this session asked about. */
  private touched = new Set<string>()
  /** Per video, Claude's fixes he has had in front of him (fixKey). */
  private presented = new Map<string, Set<string>>()
  private running = 0
  private line: Check[] = []
  private readonly send: (input: CheckInput) => Promise<RecheckResult>
  private readonly atOnce: number

  constructor(send: (input: CheckInput) => Promise<RecheckResult>, atOnce = 3) {
    this.send = send
    this.atOnce = atOnce
  }

  /** The edit screen's own ask (CaptionReview onRecheck - as it opens with
   *  nothing asked yet, and "Check again with Claude"): the check of exactly
   *  these phrases still on its way, or a new one, sent at once. Nothing to
   *  read, nothing is sent. */
  ask(input: CheckInput): Promise<RecheckResult> {
    if (input.phrases.length === 0) return Promise.resolve(NOTHING)
    const same = input.phrases.join('\n')
    const live = this.checks.find((c) => !c.result && sameShape(c.input, input) && c.input.phrases.join('\n') === same)
    if (live) {
      live.go?.()
      return live.promise
    }
    return this.begin(input, true).promise
  }

  /** The questions page's: Claude starts reading this video as it is set,
   *  unless a check of it set this way is already asked for - on its way or
   *  answered (his own fixes since change nothing). `once`: Claude has
   *  checked this video before (CaptionReview wasChecked) - not again,
   *  unless this session asked about it and where it goes or what is
   *  captioned changed since. Whether it is asked. */
  start(input: CheckInput, once = false): boolean {
    if (input.phrases.length === 0) return false
    // Set another way before its turn came: that one is never sent - also
    // when the way it is set now was asked before (Edit N, the hook switched
    // on and off again: the hook's checks still waiting were all paid for).
    for (const c of this.checks.filter((c) => c.drop && c.input.job === input.job && !sameShape(c.input, input))) c.drop?.()
    if (this.checks.some((c) => sameShape(c.input, input))) return false
    // Every one of its phrases asked already, the other way (Captions on the
    // hook on, then off): that answer serves - never paid for twice.
    if (this.checks.some((c) => !c.drop && samePlace(c.input, input) && readsAll(c, input.phrases))) return false
    if (once && !this.touched.has(input.job)) return false
    this.begin(input, false)
    return true
  }

  /** He is on this video now: its check waiting its turn goes at once. */
  hurry(job: string): void {
    for (const c of this.checks.filter((c) => c.go && c.input.job === job)) c.go?.()
  }

  /** The checks still waiting their turn - this video's, or all of them (he
   *  left the questions page): never sent. Asked for again, they start again. */
  drop(job?: string): void {
    for (const c of this.checks.filter((c) => c.drop && (job === undefined || c.input.job === job))) c.drop?.()
  }

  /** What the edit screen's captions start from, for the phrases shown now:
   *  the check of this video as it is set, still on its way - or Claude's
   *  answers put on them. Undefined: nothing asked yet, or not every phrase
   *  read - the captions ask by themselves as always. `checkedBefore`
   *  (wasChecked): they won't, so the marks are kept even though phrases
   *  switched on since were never read. */
  asked(shape: CheckShape, texts: string[], checkedBefore = false): AskedCheck | undefined {
    const mine = this.checks.filter((c) => samePlace(c.input, shape))
    const live = mine.filter((c) => !c.result && c.input.shown === shape.shown).pop()
    if (live) return { waiting: this.view(live, texts) }
    const answers = mine
      .filter((c) => c.result)
      .reverse()
      .map((c) => ({ asked: c.input.phrases, result: c.result! }))
    const marks = marksFrom(texts, answers, this.presented.get(shape.job))
    // Asked the other way with every one of these phrases (the hook on, then
    // off), still on its way: waited for, not asked again.
    const covering = mine.filter((c) => !c.result && readsAll(c, texts)).pop()
    if (covering && !(marks && marks.covered === texts.length)) return { waiting: this.view(covering, texts) }
    if (!marks) return undefined
    const { covered, ...answered } = marks
    const marked = answered.changed.length > 0 || (answered.unsure?.length ?? 0) > 0
    if (covered < texts.length && !(checkedBefore && marked)) return undefined
    return { answered }
  }

  /** The captions in front of him now (all their words, one line): a fix of
   *  Claude's among them is his from now on - one he takes back later is
   *  never put back by itself. */
  seen(job: string, said: string): void {
    const all = ` ${oneLine(said)} `
    for (const c of this.checks) {
      if (c.input.job !== job || !c.result) continue
      for (const j of c.result.changed) {
        const after = c.result.phrases[j]
        const before = c.input.phrases[j]
        if (after === undefined || before === undefined || !oneLine(after) || !all.includes(` ${oneLine(after)} `)) continue
        const kept = this.presented.get(job) ?? new Set<string>()
        kept.add(fixKey(before, after))
        this.presented.set(job, kept)
      }
    }
  }

  private begin(input: CheckInput, now: boolean): Check {
    let settle: { resolve: (r: RecheckResult) => void; reject: (e: unknown) => void } = { resolve: () => {}, reject: () => {} }
    const sent = new Promise<RecheckResult>((resolve, reject) => (settle = { resolve, reject }))
    const check: Check = { input, promise: sent, views: new Map() }
    const go = () => {
      check.go = check.drop = undefined
      this.line = this.line.filter((c) => c !== check)
      this.running++
      let asked: Promise<RecheckResult>
      try {
        asked = this.send(input)
      } catch (error) {
        asked = Promise.reject(error)
      }
      void asked.then(settle.resolve, settle.reject).finally(() => {
        this.running--
        this.line[0]?.go?.()
      })
    }
    check.promise = sent.then(
      (result) => {
        check.result = result
        return result
      },
      (error: unknown) => {
        // Failed (no signal, the server busy) or dropped: forgotten, so it
        // is asked again next time.
        this.checks = this.checks.filter((c) => c !== check)
        throw error
      },
    )
    // Nobody may be waiting on it: he left the page before it answered.
    check.promise.catch(() => {})
    this.checks.push(check)
    this.touched.add(input.job)
    if (now || this.running < this.atOnce) go()
    else {
      check.go = go
      check.drop = () => {
        check.go = check.drop = undefined
        this.line = this.line.filter((c) => c !== check)
        // Gone at once, not a moment later: set back the way it was right
        // after, it is asked again.
        this.checks = this.checks.filter((c) => c !== check)
        settle.reject(new Error('Set another way before it was sent.'))
      }
      this.line.push(check)
    }
    return check
  }

  /** A check's answer as seen from these phrases - one promise per set of
   *  phrases, so the edit screen drawn again waits on the same one - without
   *  the fixes he has had in front of him already: one he took back is not
   *  put back by a check asked again since (another campaign, the hook) and
   *  still on its way when the captions opened. */
  private view(check: Check, texts: string[]): Promise<RecheckResult> {
    const key = texts.join('\n')
    let seen = check.views.get(key)
    if (!seen) {
      seen = check.promise.then((result) => {
        const answer = answerOn(texts, check.input.phrases, result)
        const presented = this.presented.get(check.input.job)
        const back = answer.changed.filter((i) => presented?.has(fixKey(texts[i], answer.phrases[i])))
        if (back.length === 0) return answer
        return { ...answer, phrases: answer.phrases.map((p, i) => (back.includes(i) ? texts[i] : p)), changed: answer.changed.filter((i) => !back.includes(i)) }
      })
      seen.catch(() => {})
      check.views.set(key, seen)
    }
    return seen
  }
}
