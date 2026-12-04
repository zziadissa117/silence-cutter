import { describe, expect, it } from 'vitest'

import type { CaptionWord } from './captions'
import { conversation } from './twin'
import { byScript, parseTwinScript, sideByScript, turnsByScript } from './twinScript'

// His script, pasted as he wrote it (2026-12-04).
const SCRIPT = `**LEFT:** 2027 was the worst.

**RIGHT:** 2027 was the best.

**LEFT:** I gained ten pounds.

**RIGHT:** I lost ten pounds.

**LEFT:** My screen time was like nine hours a day.

**RIGHT:** Got mine down to three.

**LEFT:** I quit the gym in February.

**RIGHT:** Haven't missed a week since January.

**LEFT:** I got passed up for the promotion.

**RIGHT:** I got the promotion.

**LEFT:** My girl cheated on me.

**RIGHT:** I proposed to my girl.

**LEFT:** *(long pause, stares at him)* Dude… you're me. How did you have a better 2027?

**RIGHT:** *(shrugs)* I downloaded Lockin for New Year's.

**[CUT TO SCREEN RECORDING]**

**RIGHT (voiceover):** It locks the apps that eat your day and turns your life into a video game. I'm climbing the leaderboard right now, beating other players.

**[BACK TO CAMERA]**

**LEFT:** …send me the link.

**RIGHT:** *(turns to the camera)* Dude, download it today before it's too late.`

/** A take saying `lines` one after another, `gap` seconds between lines,
 *  words 0.3 s each with a 0.05 s breath. */
function take(lines: string[], gap: number | number[], inner: Record<number, [number, number]> = {}): CaptionWord[] {
  const out: CaptionWord[] = []
  let at = 1
  lines.forEach((line, k) => {
    line.split(' ').forEach((text, i) => {
      if (inner[k]?.[0] === i) at += inner[k][1]
      out.push({ text, start: at, end: at + 0.3 })
      at += 0.35
    })
    at += Array.isArray(gap) ? (gap[k] ?? 2) : gap
  })
  return out
}

describe('two of you by the script', () => {
  const lines = parseTwinScript(SCRIPT)!

  it('reads his script: who says what, in order, directions left out', () => {
    expect(lines).toHaveLength(17)
    expect(lines[0]).toEqual({ side: 'left', text: '2027 was the worst.' })
    expect(lines.map((l) => l.side).slice(0, 4)).toEqual(['left', 'right', 'left', 'right'])
    expect(lines[12]).toEqual({ side: 'left', text: 'Dude… you\'re me. How did you have a better 2027?', beat: true })
    expect(lines[13].text).toBe("I downloaded Lockin for New Year's.")
    expect(lines[14]).toMatchObject({ side: 'right', screen: true })
    expect(lines[15]).toMatchObject({ side: 'left', text: '…send me the link.', beat: true })
    expect(lines[16]).toMatchObject({ side: 'right', text: "Dude, download it today before it's too late." })
    expect(lines[16].screen).toBeUndefined()
  })

  it('is no two-of-you script without LEFT: and RIGHT: lines', () => {
    expect(parseTwinScript('2027 was the worst year was the best year')).toBeNull()
  })

  const leftLines = lines.filter((l) => l.side === 'left').map((l) => l.text.replace(/[.,?…]/g, ''))
  const rightLines = lines.filter((l) => l.side === 'right').map((l) => l.text.replace(/[.,?…]/g, ''))

  it('cuts a take into its lines by the words - a long pause inside a line kept in it, a short one between lines still a cut', () => {
    // A 2.5 s pause inside "My screen time | was like nine hours a day", and
    // only 0.5 s before "I quit the gym".
    const heard = take(leftLines, [2, 2, 0.5, 2, 2, 2, 2, 2], { 2: [3, 2.5] })
    const turns = turnsByScript(heard, lines, 'left')
    expect(turns).toHaveLength(8)
    expect(turns.map((t) => t?.words.map((w) => w.text).join(' '))).toEqual(leftLines)
  })

  it('keeps going when a word is misheard or one is added', () => {
    const said = [...leftLines]
    said[1] = 'I gain ten pound'
    said[3] = 'um I quit the gym in February'
    const turns = turnsByScript(take(said, 2), lines, 'left')
    expect(turns[1]?.words.map((w) => w.text).join(' ')).toBe('I gain ten pound')
    expect(turns[3]?.words[0].text).toBe('um')
    expect(turns[4]?.words[0].text).toBe('I')
  })

  it('tells which side a take speaks from its words', () => {
    expect(sideByScript(take(leftLines, 2), lines)).toBe('left')
    expect(sideByScript(take(rightLines, 2), lines)).toBe('right')
  })

  it('makes the conversation in the script order: the left first, the pause kept, the screen recording part', () => {
    const left = take(leftLines, 3)
    const right = take(rightLines, 3)
    const lt = turnsByScript(left, lines, 'left')
    const rt = turnsByScript(right, lines, 'right')
    const order = lines.map((l, i) => ({
      side: l.side,
      index: lines.slice(0, i).filter((x) => x.side === l.side).length,
      ...(l.beat ? { beat: true } : {}),
      ...(l.screen ? { screen: true } : {}),
    }))
    const made = conversation({ turns: lt, length: 80 }, { turns: rt, length: 80 }, order)
    const speakers = made.shots.map((s) => s.speaker).filter((s, i, all) => s !== all[i - 1])
    expect(speakers[0]).toBe('left')
    // Right twice in a row (its line, then the voiceover) is one run.
    expect(speakers).toEqual(['left', 'right', 'left', 'right', 'left', 'right', 'left', 'right', 'left', 'right', 'left', 'right', 'left', 'right', 'left', 'right'])
    expect(made.shots.some((s) => s.screen && s.speaker === 'right')).toBe(true)
    // "Dude... you're me" keeps his pause: it starts well before its first word.
    const dude = made.words.find((w) => w.text === 'Dude…' || w.text === 'Dude')!
    const shot = made.shots.find((s) => s.at <= dude.start && dude.start < s.at + s.length)!
    expect(dude.start - shot.at).toBeGreaterThan(1)
    expect(made.words.map((w) => w.text).join(' ')).toContain('send me the link Dude download it today')
  })
})

describe('two of you by the script: which take says what', () => {
  const lines = parseTwinScript(SCRIPT)!
  const leftLines = lines.filter((l) => l.side === 'left').map((l) => l.text)
  const rightLines = lines.filter((l) => l.side === 'right').map((l) => l.text)

  it('starts with whoever the script starts with, even when that take is on the right of the picture', () => {
    // His report: it always had the right talk first. Here the take on the
    // picture's right says the LEFT lines.
    const made = byScript(take(rightLines, 3), take(leftLines, 3), lines)
    expect(made.order[0]).toMatchObject({ side: 'right', index: 0 })
    expect(made.right[0]?.words.map((w) => w.text).join(' ')).toBe('2027 was the worst.')
    expect(made.left[0]?.words.map((w) => w.text).join(' ')).toBe('2027 was the best.')
  })

  it('always follows the script - takes it can hardly tell apart keep the picture sides', () => {
    const made = byScript(take(['hello there'], 3), take(['hi'], 3), lines)
    expect(made.leftSays).toBe('left')
    expect(made.order[0].side).toBe('left')
  })
})
