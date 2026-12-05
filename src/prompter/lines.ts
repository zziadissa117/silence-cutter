// A script cut into teleprompter lines and timed (his ask, 2026-12-03: a
// teleprompter "very, very, very well divided"): short lines of a few words,
// broken where he would pause - the end of a sentence, a comma, before "and",
// "but", "so" - never in the middle of a phrase when it can be helped; each
// line on screen for as long as it takes him to say it, a little more at the
// end of a sentence.

export interface PrompterLine {
  text: string
  /** When it comes up and goes, in seconds from the start. */
  start: number
  end: number
  /** Not his to say: the other side talks here, he waits. */
  wait?: boolean
}

/** The most words on one line, and the fewest a line is left with. */
const MOST = 7
const FEWEST = 3
const BREAK_BEFORE = new Set(['and', 'but', 'so', 'because', 'then', 'or', 'which', 'that', 'if', 'when', 'while'])

/** The line shown while the other side talks, and how long it stays. */
export const WAIT = '· · ·'
const WAIT_SECONDS = 1.2

export type Side = 'left' | 'right'

/** A "Two of you" script's lines for one side (his LEFT:/RIGHT: script, as
 *  `twinScript.parseTwinScript` reads it): that side's lines only, each cut
 *  like any script, a wait where the other side talks in between - what he
 *  reads filming that side's take. Null for a plain script, or `turns` null. */
export function sideLines(turns: readonly { side: Side; text: string }[] | null, side: Side): string[] | null {
  if (!turns) return null
  const lines: string[] = []
  let waiting = false
  for (const turn of turns) {
    if (turn.side !== side) {
      waiting = lines.length > 0
      continue
    }
    if (waiting) lines.push(WAIT)
    waiting = false
    lines.push(...splitScript(turn.text))
  }
  return lines
}

/** The script's lines, before timing. */
export function splitScript(script: string): string[] {
  const lines: string[] = []
  // Sentences first: a line never runs across two.
  const sentences = script
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .filter(Boolean)
  for (const sentence of sentences) {
    const words = sentence.split(' ')
    let line: string[] = []
    for (let i = 0; i < words.length; i++) {
      const word = words[i]
      const left = words.length - i
      // Before a joining word, once the line has enough - unless what would
      // be left is too little to stand on its own.
      if (line.length >= FEWEST && BREAK_BEFORE.has(word.toLowerCase().replace(/[^a-z]/g, '')) && left >= FEWEST) {
        lines.push(line.join(' '))
        line = []
      }
      line.push(word)
      const pause = /[,;:—–-]$/.test(word)
      if ((pause && line.length >= FEWEST && words.length - i - 1 >= FEWEST) || line.length >= MOST) {
        // Full: but never leave one or two words dangling at the end.
        if (words.length - i - 1 > 0 && words.length - i - 1 < FEWEST && line.length < MOST + 2) continue
        lines.push(line.join(' '))
        line = []
      }
    }
    if (line.length > 0) lines.push(line.join(' '))
  }
  return lines
}

/** Each line timed at `wordsPerMinute`, a breath longer after a sentence. */
export function timeLines(lines: readonly string[], wordsPerMinute: number): PrompterLine[] {
  const perWord = 60 / Math.max(60, wordsPerMinute)
  let at = 0
  return lines.map((text) => {
    if (text === WAIT) {
      const start = at
      at += WAIT_SECONDS
      return { text, start, end: at, wait: true }
    }
    const words = text.split(' ').length
    const breath = /[.!?…]$/.test(text) ? 0.45 : /[,;:]$/.test(text) ? 0.2 : 0.05
    const start = at
    at += words * perWord + breath
    return { text, start, end: at }
  })
}
