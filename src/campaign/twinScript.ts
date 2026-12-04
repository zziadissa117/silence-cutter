// Two of you, by the script (his ask, 2026-12-04): he pastes the whole
// script - "LEFT: 2027 was the worst." / "RIGHT: 2027 was the best." ... -
// and the script decides everything: who talks, in what order (two lines of
// one side in a row too), and where each line starts and ends in each take.
// Each take's heard words are lined up against its side's lines, so a long
// line stays whole however long he paused inside it, and a short one is
// never merged with the next.
//
// Directions in brackets are read, never said: "(long pause, stares at
// him)" keeps his pause before that line; "[CUT TO SCREEN RECORDING]" shows
// the format's screen recording until "[BACK TO CAMERA]", the voice of
// whoever talks over it; "RIGHT (voiceover):" is over the screen recording
// too.

import { alike, norm } from './captionScript'
import type { CaptionWord } from './captions'
import type { Talk, Turn, TwinSide } from './twin'

export interface ScriptLine {
  side: TwinSide
  /** What he says, directions taken out. */
  text: string
  /** A direction asked for a pause before it: his own pause is kept. */
  beat?: boolean
  /** Over the screen recording, not the two of him. */
  screen?: boolean
}

const SIDE = /^\s*[*_~`>#-]*\s*(left|right)\b\s*(\([^)]*\))?\s*[*_]*\s*:\s*[*_]*\s*(.*)$/i
const CUE = /^\s*[*_]*\s*\[([^\]]*)\]\s*[*_]*\s*$/

/** The script's lines, in order - null when it has no LEFT:/RIGHT: lines
 *  (a plain script, only used for the captions' spelling). */
export function parseTwinScript(script: string): ScriptLine[] | null {
  const lines: ScriptLine[] = []
  let screen = false
  for (const raw of script.split(/\r?\n/)) {
    const cue = CUE.exec(raw)
    if (cue) {
      const what = cue[1].toLowerCase()
      if (/screen|recording|demo/.test(what)) screen = true
      if (/back|camera|cam\b/.test(what)) screen = false
      continue
    }
    const said = SIDE.exec(raw)
    if (said) {
      const label = (said[2] ?? '').toLowerCase()
      const { text, directions } = spoken(said[3])
      const beat = /pause|stare|beat|silence|looks?\b/.test(directions + ' ' + label) || /^\s*(…|\.\.\.)/.test(said[3].replace(/[*_]/g, ''))
      lines.push({ side: said[1].toLowerCase() as TwinSide, text, ...(beat ? { beat: true } : {}), ...(screen || /voice ?over|vo\b/.test(label) ? { screen: true } : {}) })
      continue
    }
    // A line with no LEFT:/RIGHT: carries on the line before.
    const more = spoken(raw).text
    if (more && lines.length > 0) lines[lines.length - 1].text = `${lines[lines.length - 1].text} ${more}`.trim()
  }
  const real = lines.filter((l) => words(l.text).length > 0)
  return real.length > 0 && real.some((l) => l.side === 'left') && real.some((l) => l.side === 'right') ? real : null
}

/** A line's spoken words and its directions (brackets), apart. */
function spoken(text: string): { text: string; directions: string } {
  const directions: string[] = []
  const clean = text
    .replace(/\(([^)]*)\)|\[([^\]]*)\]/g, (_, a, b) => {
      directions.push(String(a ?? b ?? '').toLowerCase())
      return ' '
    })
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { text: clean, directions: directions.join(' ') }
}

const words = (text: string) => text.split(/\s+/).map(norm).filter(Boolean)

/** How much of a take's words are in one side's lines (0-1). */
export function shareOfSide(heard: readonly CaptionWord[], lines: readonly ScriptLine[], side: TwinSide): number {
  const said = heard.map((w) => norm(w.text)).filter(Boolean)
  if (said.length === 0) return 0
  const known = new Set(lines.filter((l) => l.side === side).flatMap((l) => words(l.text)))
  return said.filter((w) => known.has(w)).length / said.length
}

/** Which side's lines a take says: the side most of its words belong to,
 *  counting only words the other side never says. Null when it can't tell. */
export function sideByScript(heard: readonly CaptionWord[], lines: readonly ScriptLine[]): TwinSide | null {
  const left = new Set(lines.filter((l) => l.side === 'left').flatMap((l) => words(l.text)))
  const right = new Set(lines.filter((l) => l.side === 'right').flatMap((l) => words(l.text)))
  let l = 0
  let r = 0
  for (const w of heard) {
    const k = norm(w.text)
    if (left.has(k) && !right.has(k)) l++
    if (right.has(k) && !left.has(k)) r++
  }
  if (l + r < 3) return null
  if (l >= r * 1.5) return 'left'
  if (r >= l * 1.5) return 'right'
  return null
}

/** A take's turns, one per line of its side (in the script's order of that
 *  side's lines; null where that line wasn't heard): its heard words lined
 *  up against the side's words, fewest changes first, each word then in the
 *  line of the script word it lines up with. */
export function turnsByScript(heard: readonly CaptionWord[], lines: readonly ScriptLine[], side: TwinSide): (Turn | null)[] {
  const own = lines.filter((l) => l.side === side)
  const script: { word: string; line: number }[] = own.flatMap((l, line) => words(l.text).map((word) => ({ word, line })))
  const h = [...heard].filter((w) => norm(w.text)).sort((a, b) => a.start - b.start)
  const n = h.length
  const m = script.length
  if (n === 0 || m === 0) return own.map(() => null)
  const said = h.map((w) => norm(w.text))
  // cost[i][j]: fewest changes lining up the first i heard with the first j
  // script words; how each was reached, to walk back.
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity))
  const how = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1))
  cost[0][0] = 0
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const here = cost[i][j]
      if (!Number.isFinite(here)) continue
      if (i < n && j < m) {
        const a = said[i] === script[j].word ? 0 : alike(said[i], script[j].word) >= 0.6 ? 0.4 : 1.2
        if (here + a < cost[i + 1][j + 1]) {
          cost[i + 1][j + 1] = here + a
          how[i + 1][j + 1] = 1
        }
      }
      // A word only heard (an "um", a word he added), or only in the script.
      if (i < n && here + 1 < cost[i + 1][j]) {
        cost[i + 1][j] = here + 1
        how[i + 1][j] = 2
      }
      if (j < m && here + 1 < cost[i][j + 1]) {
        cost[i][j + 1] = here + 1
        how[i][j + 1] = 3
      }
    }
  }
  const lineOf: (number | null)[] = new Array(n).fill(null)
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const step = how[i][j]
    if (step === 1) {
      lineOf[i - 1] = script[j - 1].line
      i--
      j--
    } else if (step === 2) i--
    else j--
  }
  // A word only heard ("um", one he added) goes with the line nearest it in
  // time: the lined-up word just before it or just after.
  const matched = lineOf.map((l) => l !== null)
  for (let i = 0; i < n; i++) {
    if (matched[i]) continue
    let b = i - 1
    while (b >= 0 && !matched[b]) b--
    let a = i + 1
    while (a < n && !matched[a]) a++
    const gapBefore = b >= 0 ? h[i].start - h[b].end : Infinity
    const gapAfter = a < n ? h[a].start - h[i].end : Infinity
    lineOf[i] = gapAfter < gapBefore ? lineOf[a] : b >= 0 ? lineOf[b] : null
  }
  const turns: (Turn | null)[] = own.map(() => null)
  own.forEach((_, line) => {
    const mine = h.filter((_, i) => lineOf[i] === line)
    if (mine.length > 0) turns[line] = { start: mine[0].start, end: Math.max(...mine.map((w) => w.end)), words: mine }
  })
  return turns
}

/** Both takes' turns and the conversation's order, by the script. The two
 *  takes are the frame's left half and right half; which of the script's
 *  sides each one speaks is told from its words (so a take on the left of
 *  the picture may well say the RIGHT lines - the script decides who talks
 *  first, the picture where). */
export function byScript(
  leftWords: readonly CaptionWord[],
  rightWords: readonly CaptionWord[],
  lines: readonly ScriptLine[],
): { left: (Turn | null)[]; right: (Turn | null)[]; order: Talk[]; leftSays: TwinSide } {
  // Which take says which side's lines: the way round more of their words
  // fit (words only one side says); a tie keeps the picture's sides. The
  // script is always followed once he pasted it - never his pauses instead
  // (his report, 2026-12-04: a long line cut in two at a little pause).
  const only = (heard: readonly CaptionWord[], side: TwinSide) => {
    const mine = new Set(lines.filter((l) => l.side === side).flatMap((l) => words(l.text)))
    const theirs = new Set(lines.filter((l) => l.side !== side).flatMap((l) => words(l.text)))
    return heard.filter((w) => mine.has(norm(w.text)) && !theirs.has(norm(w.text))).length
  }
  const asFilmed = only(leftWords, 'left') + only(rightWords, 'right')
  const swapped = only(leftWords, 'right') + only(rightWords, 'left')
  const leftSays: TwinSide = swapped > asFilmed ? 'right' : 'left'
  const rightSays: TwinSide = leftSays === 'left' ? 'right' : 'left'
  const frameOf = (said: TwinSide): TwinSide => (said === leftSays ? 'left' : 'right')
  const order: Talk[] = lines.map((line, i) => ({
    side: frameOf(line.side),
    index: lines.slice(0, i).filter((x) => x.side === line.side).length,
    ...(line.beat ? { beat: true } : {}),
    ...(line.screen ? { screen: true } : {}),
  }))
  return { left: turnsByScript(leftWords, lines, leftSays), right: turnsByScript(rightWords, lines, rightSays), order, leftSays }
}
