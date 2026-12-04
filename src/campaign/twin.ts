// "Two of you" (batch format kind `twin`, his ask 2026-12-04): he films one
// take standing on the left and one on the right from a tripod that never
// moves, pausing and reacting while "the other him" talks. The Cutter puts
// the left half of the one beside the right half of the other and makes them
// talk to each other: left, right, left... - the left always first.
//
// This file is the thinking, no media: his turns in each take, the
// conversation built from them, where the two halves join, and which left
// take goes with which right one.

import type { CaptionWord } from './captions'

export type TwinSide = 'left' | 'right'

/** One of his turns in a take: what he says between two of his long
 *  pauses, on the take's own clock. */
export interface Turn {
  start: number
  end: number
  words: CaptionWord[]
}

/** A stretch of a take, played over `length` seconds of the video - slower
 *  than filmed when `to - from` is shorter (a side listening a bit longer
 *  than it did when filmed). */
export interface Span {
  from: number
  to: number
}

/** A stretch of the finished video: both sides' footage and who talks. */
export interface Shot {
  at: number
  length: number
  speaker: TwinSide
  left: Span
  right: Span
}

export interface Conversation {
  shots: Shot[]
  /** His words on the finished video's clock. */
  words: CaptionWord[]
  /** Which turn each word is in, in order - captions never run one phrase
   *  across the two of him. */
  turnOfWord: number[]
  length: number
}

/** Kept before his first word and after his last in each piece. */
export const LEAD = 0.12
export const TAIL = 0.22
/** A pause inside a turn longer than this is cut on the side talking. */
export const INNER = 0.6
/** A gap between turns shorter than this can't be one where the other side
 *  talked. */
const TURN_GAP_MIN = 0.45
/** A pause inside a turn at least this long is a turn of the other side's. */
const LONG_PAUSE = 1.0
/** Listening footage is never played slower than this; below it, held. */
const SLOWEST = 0.35

/** His words in a take cut into `count` turns at the `count - 1` longest
 *  pauses. */
export function splitTurns(words: readonly CaptionWord[], count: number): Turn[] {
  const sorted = [...words].filter((w) => w.text.trim() !== '').sort((a, b) => a.start - b.start)
  if (sorted.length === 0 || count < 1) return []
  const gaps = sorted.slice(1).map((w, i) => ({ at: i + 1, gap: w.start - sorted[i].end }))
  const cuts = new Set(
    [...gaps]
      .sort((a, b) => b.gap - a.gap)
      .slice(0, Math.min(count - 1, gaps.length))
      .map((g) => g.at),
  )
  const turns: Turn[] = []
  let current: CaptionWord[] = []
  sorted.forEach((w, i) => {
    if (cuts.has(i) && current.length > 0) {
      turns.push(turnOf(current))
      current = []
    }
    current.push(w)
  })
  if (current.length > 0) turns.push(turnOf(current))
  return turns
}

const turnOf = (words: CaptionWord[]): Turn => ({ start: words[0].start, end: Math.max(...words.map((w) => w.end)), words })

/** The turns of both takes: as many on the left as on the right, or one more
 *  (the left talks first). Picked so each pause on one side is about as long
 *  as what the other side says in it - he paused while "the other him"
 *  talked. */
export function pairTurns(left: readonly CaptionWord[], right: readonly CaptionWord[]): { left: Turn[]; right: Turn[] } {
  const most = Math.min(30, left.length, right.length + 1)
  let best: { left: Turn[]; right: Turn[]; score: number } | null = null
  for (let k = 1; k <= most; k++) {
    const l = splitTurns(left, k)
    if (l.length !== k) continue
    for (const r of [k, k - 1]) {
      if (r < 1) continue
      const rt = splitTurns(right, r)
      if (rt.length !== r) continue
      const score = fitOf(l, rt)
      if (!best || score < best.score - 1e-9) best = { left: l, right: rt, score }
    }
  }
  if (!best) return { left: splitTurns(left, 1), right: splitTurns(right, 1) }
  return { left: best.left, right: best.right }
}

/** How badly the pauses fit what the other side says in them (lower is
 *  better): every pause measured against the other side's turn, short
 *  pauses (just a breath) counted as very bad. */
function fitOf(left: Turn[], right: Turn[]): number {
  let miss = 0
  let n = 0
  for (let i = 0; i < left.length - 1; i++) {
    const pause = left[i + 1].start - left[i].end
    const other = right[i] ? right[i].end - right[i].start : 0
    miss += pause < TURN_GAP_MIN ? 3 : Math.abs(Math.log((pause + 0.3) / (other + 0.3)))
    n++
  }
  for (let i = 0; i < right.length - 1; i++) {
    const pause = right[i + 1].start - right[i].end
    const other = left[i + 1] ? left[i + 1].end - left[i + 1].start : 0
    miss += pause < TURN_GAP_MIN ? 3 : Math.abs(Math.log((pause + 0.3) / (other + 0.3)))
    n++
  }
  // A pause this long left inside a turn is almost surely where the other
  // side talked: counted against keeping those turns together.
  for (const turn of [...left, ...right]) {
    for (let i = 1; i < turn.words.length; i++) {
      if (turn.words[i].start - turn.words[i - 1].end >= LONG_PAUSE) {
        miss += 2
        n++
      }
    }
  }
  // One turn each and nothing to compare: fine, but any real fit beats it.
  return n === 0 ? 1.5 : miss / n
}

/** A turn's pieces: its words with a little air around them, long pauses
 *  inside it cut out. */
export function piecesOf(turn: Turn, takeLength: number): Span[] {
  const pieces: Span[] = []
  let lastEnd = -Infinity
  for (const w of turn.words) {
    const from = Math.max(0, w.start - LEAD)
    const to = Math.min(takeLength, w.end + TAIL)
    const last = pieces[pieces.length - 1]
    if (last && (w.start - lastEnd <= INNER || from <= last.to)) last.to = Math.max(last.to, to)
    else pieces.push({ from, to })
    lastEnd = Math.max(lastEnd, w.end)
  }
  return pieces
}

/** The finished conversation: L1, R1, L2, R2... Each side plays its own take
 *  and only jumps where it skips its own dead air - while the left talks,
 *  the right shows the stretch leading into its own next turn (so it starts
 *  talking with no cut on its side); while the right talks, the left plays
 *  on from where it stopped talking. */
export function conversation(
  left: { turns: Turn[]; length: number },
  right: { turns: Turn[]; length: number },
): Conversation {
  const shots: Shot[] = []
  const words: CaptionWord[] = []
  const turnOfWord: number[] = []
  let at = 0
  const order: { side: TwinSide; index: number }[] = []
  for (let i = 0; i < Math.max(left.turns.length, right.turns.length); i++) {
    if (left.turns[i]) order.push({ side: 'left', index: i })
    if (right.turns[i]) order.push({ side: 'right', index: i })
  }
  for (const [turnNo, { side, index }] of order.entries()) {
    const take = side === 'left' ? left : right
    const other = side === 'left' ? right : left
    const turn = take.turns[index]
    const pieces = piecesOf(turn, take.length)
    const total = pieces.reduce((n, p) => n + (p.to - p.from), 0)
    if (total <= 0) continue
    const listen = listening(other, side === 'left' ? index : index + 1, side === 'left', total)
    let done = 0
    for (const piece of pieces) {
      const length = piece.to - piece.from
      const span = {
        from: listen.from + ((listen.to - listen.from) * done) / total,
        to: listen.from + ((listen.to - listen.from) * (done + length)) / total,
      }
      shots.push({ at, length, speaker: side, left: side === 'left' ? piece : span, right: side === 'right' ? piece : span })
      for (const w of turn.words) {
        if (w.start < piece.from - 1e-6 || w.start >= piece.to) continue
        const shift = at - piece.from
        words.push({ ...w, start: w.start + shift, end: Math.min(at + length, w.end + shift) })
        turnOfWord.push(turnNo)
      }
      at += length
      done += length
    }
  }
  return { shots, words, turnOfWord, length: at }
}

/** What the other side shows while this one talks for `seconds`: the quiet
 *  stretch before its own turn `next` (ending right where that turn starts),
 *  or - with no turn of its own to come, or when it has just talked - the
 *  stretch after its last turn. Played slower when it is short, never below
 *  SLOWEST: then it starts earlier, into the end of what it said. */
function listening(other: { turns: Turn[]; length: number }, next: number, leadsIn: boolean, seconds: number): Span {
  const coming = other.turns[next]
  const before = other.turns[next - 1]
  if (leadsIn && coming) {
    // Leading into its own next turn.
    const end = Math.max(0, coming.start - LEAD)
    const quietFrom = Math.min(end, before ? before.end + TAIL : 0)
    const room = end - quietFrom
    if (room >= seconds) return { from: end - seconds, to: end }
    if (room >= seconds * SLOWEST) return { from: quietFrom, to: end }
    return { from: Math.max(0, end - seconds * SLOWEST), to: end }
  }
  // Playing on from where it stopped talking.
  const last = other.turns[next - 1] ?? other.turns[other.turns.length - 1]
  const start = last ? Math.min(other.length, last.end + TAIL) : 0
  const until = coming ? Math.max(start, coming.start - LEAD) : other.length
  const room = until - start
  if (room >= seconds) return { from: start, to: start + seconds }
  if (room >= seconds * SLOWEST) return { from: start, to: until }
  return { from: start, to: Math.min(other.length, start + seconds * SLOWEST) }
}

/** Where the two halves meet: the column between the two of him where both
 *  takes show the same background (they differ least), smoothed, in the
 *  middle 30-70 % of the frame. Lumas are `width * height`, row by row. */
export function seamColumn(a: ArrayLike<number>, b: ArrayLike<number>, width: number, height: number): number {
  const from = Math.floor(width * 0.3)
  const to = Math.ceil(width * 0.7)
  const diff: number[] = []
  for (let x = from; x < to; x++) {
    let sum = 0
    for (let y = 0; y < height; y++) sum += Math.abs(a[y * width + x] - b[y * width + x])
    diff.push(sum / height)
  }
  const smooth = diff.map((_, i) => {
    let s = 0
    let n = 0
    for (let j = Math.max(0, i - 4); j <= Math.min(diff.length - 1, i + 4); j++) {
      s += diff[j]
      n++
    }
    return s / n
  })
  let best = 0
  smooth.forEach((v, i) => {
    if (v < smooth[best]) best = i
  })
  return (from + best) / width
}

/** The right take's colour brought to the left's along the seam: a gain per
 *  channel, kept gentle. Means are [r, g, b]. */
export function colourMatch(left: readonly number[], right: readonly number[]): [number, number, number] {
  const gain = (i: number) => (right[i] > 1 ? Math.min(1.25, Math.max(0.8, left[i] / right[i])) : 1)
  return [gain(0), gain(1), gain(2)]
}

/** Which side he stands on, from where his face is across the frame (0-1). */
export const sideOf = (faceX: number): TwinSide => (faceX < 0.5 ? 'left' : 'right')

/** The script a take follows: the one most of its words are in. Null when
 *  none has at least half of them. */
export function scriptOf(words: readonly CaptionWord[], scripts: readonly string[]): number | null {
  const said = words.map((w) => norm(w.text)).filter(Boolean)
  if (said.length === 0) return null
  let best: { index: number; share: number } | null = null
  scripts.forEach((script, index) => {
    const known = new Set(script.split(/\s+/).map(norm).filter(Boolean))
    if (known.size === 0) return
    const share = said.filter((w) => known.has(w)).length / said.length
    if (!best || share > best.share) best = { index, share }
  })
  const found = best as { index: number; share: number } | null
  return found && found.share >= 0.5 ? found.index : null
}

const norm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')

export interface Take {
  id: string
  side: TwinSide
  /** When it was filmed (ms), else when it was dropped in. */
  at: number
  script?: number | null
  /** A tiny picture of the frame (grey 0-255) to tell rooms apart. */
  look?: readonly number[]
}

export interface Pairing {
  pairs: { left: string; right: string }[]
  /** Takes with no partner, and why. */
  alone: { id: string; why: string }[]
}

/** How different two tiny pictures are, 0-255. */
const lookApart = (a?: readonly number[], b?: readonly number[]) => {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0
  let s = 0
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i])
  return s / a.length
}

/** Rooms further apart than this are not one tripod set-up - only a really
 *  different place: his own body is in the picture, on one side or the other. */
const OTHER_PLACE = 80

/** Each left take with the right take filmed closest to it in time - before
 *  or after (his report, 2026-12-04: one left and one right said "no right
 *  take filmed after it"; he can film either side first) - the same script
 *  when both are known, the same place. The closest pairs are made first;
 *  each take is in one pair at most. */
export function pairTakes(takes: readonly Take[]): Pairing {
  const lefts = takes.filter((t) => t.side === 'left')
  const rights = takes.filter((t) => t.side === 'right')
  const fits = (l: Take, r: Take) => (l.script == null || r.script == null || l.script === r.script) && lookApart(l.look, r.look) <= OTHER_PLACE
  const candidates = lefts
    .flatMap((l) => rights.filter((r) => fits(l, r)).map((r) => ({ l, r, gap: Math.abs(r.at - l.at) })))
    .sort((a, b) => a.gap - b.gap || a.l.at - b.l.at)
  const used = new Set<string>()
  const pairs: { left: string; right: string }[] = []
  for (const { l, r } of candidates) {
    if (used.has(l.id) || used.has(r.id)) continue
    used.add(l.id)
    used.add(r.id)
    pairs.push({ left: l.id, right: r.id })
  }
  pairs.sort((a, b) => (takes.find((t) => t.id === a.left)?.at ?? 0) - (takes.find((t) => t.id === b.left)?.at ?? 0))
  const alone: { id: string; why: string }[] = []
  for (const t of [...takes].sort((a, b) => a.at - b.at)) {
    if (used.has(t.id)) continue
    const all = t.side === 'left' ? rights : lefts
    const others = all.filter((o) => !used.has(o.id))
    const otherName = t.side === 'left' ? 'right' : 'left'
    const why =
      all.length === 0
        ? `no ${otherName} take yet`
        : others.length === 0
          ? `every ${otherName} take already has its partner - drop in one more ${otherName} take`
          : others.some((o) => lookApart(t.look, o.look) <= OTHER_PLACE)
            ? `no ${otherName} take of the same script`
            : `no ${otherName} take filmed in the same place`
    alone.push({ id: t.id, why })
  }
  return { pairs, alone }
}
