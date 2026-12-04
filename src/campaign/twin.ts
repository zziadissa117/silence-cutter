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

/** A stretch of a take, played at the speed it was filmed (`to - from` is
 *  the shot's length). */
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
  /** The screen recording, not the two of him (the script's cut to it). */
  screen?: boolean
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

/** One line of the conversation: whose, and which of that side's turns. */
export interface Talk {
  side: TwinSide
  index: number
  /** Keep his own pause before it (the script asked for one). */
  beat?: boolean
  /** Over the screen recording, not the two of him. */
  screen?: boolean
}

/** His own pause kept before a line the script gives a pause, at most this. */
export const BEAT = 1.6

/** The order with no script: L1, R1, L2, R2... */
export function alternate(left: number, right: number): Talk[] {
  const order: Talk[] = []
  for (let i = 0; i < Math.max(left, right); i++) {
    if (i < left) order.push({ side: 'left', index: i })
    if (i < right) order.push({ side: 'right', index: i })
  }
  return order
}

type Side = { turns: readonly (Turn | null)[]; length: number }

/** The finished conversation, line by line in `order` (the script's; with
 *  none, L1, R1, L2, R2...). Each side plays its own take and only jumps
 *  where it skips its own dead air - while one side talks, the other shows
 *  the stretch leading into its own next line when it talks next (so it
 *  starts talking with no cut on its side), else plays on from where it
 *  stopped talking. */
export function conversation(left: Side, right: Side, order: readonly Talk[] = alternate(left.turns.length, right.turns.length)): Conversation {
  const shots: Shot[] = []
  const words: CaptionWord[] = []
  const turnOfWord: number[] = []
  let at = 0
  const take = (side: TwinSide) => (side === 'left' ? left : right)
  const live = order.filter((t) => take(t.side).turns[t.index])
  for (const [turnNo, talk] of live.entries()) {
    const { side, index } = talk
    const own = take(side)
    const otherSide: TwinSide = side === 'left' ? 'right' : 'left'
    const other = take(otherSide)
    const turn = own.turns[index]!
    const pieces = piecesOf(turn, own.length)
    // A pause the script asks for: his own silence before the line, kept.
    if (talk.beat && pieces.length > 0) {
      const before = own.turns.slice(0, index).filter((t): t is Turn => t !== null).pop()
      const from = Math.max(0, before ? before.end + TAIL : 0, turn.start - BEAT)
      if (from < pieces[0].from) pieces[0] = { ...pieces[0], from }
    }
    const total = pieces.reduce((n, p) => n + (p.to - p.from), 0)
    if (total <= 0) continue
    // The other side's lines just before and after this one.
    const earlier = live.slice(0, turnNo).filter((t) => t.side === otherSide).pop()
    const later = live.slice(turnNo + 1).find((t) => t.side === otherSide)
    // As it was built and checked on his takes: the side that opens leads
    // the other into its line; the other's lines let the opener play on
    // from where it stopped talking - each side jumps once a round.
    const leadsIn = live[turnNo + 1]?.side === otherSide && side === live[0].side
    const listen = listening(other, earlier ? other.turns[earlier.index]! : null, later ? other.turns[later.index]! : null, leadsIn, total)
    // The listening side's stretches, one after another, each at real
    // speed: a shot ends wherever either side jumps.
    const listenAt = (into: number): { k: number; off: number } => {
      let k = 0
      let off = into
      while (k < listen.length - 1 && off >= listen[k].to - listen[k].from - 1e-9) {
        off -= listen[k].to - listen[k].from
        k++
      }
      return { k, off }
    }
    let done = 0
    for (const piece of pieces) {
      const length = piece.to - piece.from
      for (const w of turn.words) {
        if (w.start < piece.from - 1e-6 || w.start >= piece.to) continue
        const shift = at - piece.from
        words.push({ ...w, start: w.start + shift, end: Math.min(at + length, w.end + shift) })
        turnOfWord.push(turnNo)
      }
      let used = 0
      while (used < length - 1e-9) {
        const { k, off } = listenAt(done + used)
        const part = Math.min(length - used, listen[k].to - listen[k].from - off)
        const step = part > 1e-9 ? part : length - used
        const talking = { from: piece.from + used, to: piece.from + used + step }
        const span = { from: listen[k].from + off, to: listen[k].from + off + step }
        shots.push({ at: at + used, length: step, speaker: side, left: side === 'left' ? talking : span, right: side === 'right' ? talking : span, ...(talk.screen ? { screen: true } : {}) })
        used += step
      }
      at += length
      done += length
    }
  }
  return { shots, words, turnOfWord, length: at }
}

/** Quiet stretches shorter than this aren't used to fill. */
const SHORTEST_QUIET = 0.25

/** Every stretch of a take where that side isn't talking, a little air
 *  kept around his words. */
export function quietOf(side: Side): Span[] {
  const turns = side.turns.filter((t): t is Turn => t !== null).sort((a, b) => a.start - b.start)
  const out: Span[] = []
  let from = 0
  for (const turn of turns) {
    const to = Math.max(0, turn.start - LEAD)
    if (to - from >= SHORTEST_QUIET) out.push({ from, to })
    // Long pauses inside a line are quiet too.
    for (let i = 1; i < turn.words.length; i++) {
      const gapFrom = turn.words[i - 1].end + TAIL
      const gapTo = turn.words[i].start - LEAD
      if (gapTo - gapFrom >= SHORTEST_QUIET) out.push({ from: gapFrom, to: gapTo })
    }
    from = Math.max(from, turn.end + TAIL)
  }
  if (side.length - from >= SHORTEST_QUIET) out.push({ from, to: side.length })
  return out
}

/** What the other side shows while this one talks for `seconds`, always at
 *  the speed it was filmed (his ask, 2026-12-04: never slowed down): the
 *  stretch leading into its own line `coming` when it talks next (ending
 *  right where that line starts), else playing on from the end of its line
 *  `before`. When that pause was too short, other quiet moments of the same
 *  take - the nearest first - fill the rest, so it never shows him talking
 *  with no sound. */
function listening(other: Side, before: Turn | null, coming: Turn | null, leadsIn: boolean, seconds: number): Span[] {
  let main: Span
  if (leadsIn && coming) {
    const end = Math.max(0, coming.start - LEAD)
    const quietFrom = Math.min(end, before ? before.end + TAIL : 0)
    main = { from: Math.max(quietFrom, end - seconds), to: end }
  } else {
    const last = before ?? other.turns.filter((t): t is Turn => t !== null).pop() ?? null
    const start = last ? Math.min(other.length, last.end + TAIL) : 0
    const until = coming ? Math.max(start, coming.start - LEAD) : other.length
    main = { from: start, to: Math.min(until, start + seconds) }
  }
  const have = Math.max(0, main.to - main.from)
  if (have >= seconds - 1e-9) return [main]
  // The rest from his other quiet moments, the nearest first; round again
  // when the take has too few.
  const near = (q: Span) => Math.min(Math.abs(q.to - main.from), Math.abs(q.from - main.to))
  const others = quietOf(other)
    .filter((q) => q.to <= main.from + 1e-6 || q.from >= main.to - 1e-6)
    .sort((a, b) => near(a) - near(b))
  const pool = others.length > 0 ? others : have > SHORTEST_QUIET ? [main] : [{ from: 0, to: Math.min(other.length, Math.max(SHORTEST_QUIET, seconds)) }]
  const extra: Span[] = []
  let need = seconds - have
  for (let i = 0; need > 1e-9 && i < 1000; i++) {
    const q = pool[i % pool.length]
    const take = Math.min(need, q.to - q.from)
    if (take <= 1e-9) break
    // The end of a stretch before the main one (it leads into it), the
    // start of one after it.
    extra.push(q.to <= main.from + 1e-6 ? { from: q.to - take, to: q.to } : { from: q.from, to: q.from + take })
    need -= take
  }
  const parts = have > 1e-9 ? [main] : []
  // Leading into its line: the main stretch last, so it still flows into it.
  return leadsIn && coming ? [...extra, ...parts] : [...parts, ...extra]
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

/** Every left take with every right take of the same script and place: each
 *  pair is one video, made once (his ask, 2026-12-04: "left A with right A,
 *  then right A with another left - never A and A again"). 6 left and 5 right
 *  takes make 30 different videos. The pair filmed together (closest in time)
 *  comes first in the list. A take with no partner at all says why. */
export function pairTakes(takes: readonly Take[]): Pairing {
  const lefts = takes.filter((t) => t.side === 'left')
  const rights = takes.filter((t) => t.side === 'right')
  const sameScript = (l: Take, r: Take) => l.script == null || r.script == null || l.script === r.script
  const samePlace = (l: Take, r: Take) => lookApart(l.look, r.look) <= OTHER_PLACE
  const pairs = lefts
    .flatMap((l) => rights.filter((r) => sameScript(l, r) && samePlace(l, r)).map((r) => ({ l, r, gap: Math.abs(r.at - l.at) })))
    .sort((a, b) => a.gap - b.gap || a.l.at - b.l.at)
    .map(({ l, r }) => ({ left: l.id, right: r.id }))
  const paired = new Set(pairs.flatMap((p) => [p.left, p.right]))
  const alone: { id: string; why: string }[] = []
  for (const t of [...takes].sort((a, b) => a.at - b.at)) {
    if (paired.has(t.id)) continue
    const others = t.side === 'left' ? rights : lefts
    const otherName = t.side === 'left' ? 'right' : 'left'
    const why =
      others.length === 0
        ? `no ${otherName} take yet`
        : others.some((o) => (t.side === 'left' ? samePlace(t, o) : samePlace(o, t)))
          ? `no ${otherName} take of the same script`
          : `no ${otherName} take filmed in the same place`
    alone.push({ id: t.id, why })
  }
  return { pairs, alone }
}
