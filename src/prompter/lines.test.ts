import { describe, expect, it } from 'vitest'

import { parseTwinScript } from '../campaign/twinScript'
import { WAIT, sideLines, splitScript, timeLines } from './lines'

const script =
  "Stop paying for prop firms that never pay you out. I tested twelve of them this year, and only one actually paid me on time. It's called Gold Funding, and the drawdown is twelve percent. Link in bio."

describe('the teleprompter script', () => {
  it('is cut into short lines at natural pauses, never across sentences', () => {
    const lines = splitScript(script)
    for (const line of lines) expect(line.split(' ').length).toBeLessThanOrEqual(9)
    expect(lines.every((l) => l.split(' ').length >= 2)).toBe(true)
    expect(lines).toContain('Link in bio.')
    // A new sentence always starts a new line.
    expect(lines.some((l) => /\. [A-Z]/.test(l))).toBe(false)
    expect(lines.join(' ')).toBe(script)
  })
  it('each line up for as long as it takes to say, in order', () => {
    const timed = timeLines(splitScript(script), 150)
    expect(timed[0].start).toBe(0)
    for (let i = 1; i < timed.length; i++) expect(timed[i].start).toBeCloseTo(timed[i - 1].end)
    const total = timed[timed.length - 1].end
    expect(total).toBeGreaterThan(14)
    expect(total).toBeLessThan(22)
  })
  it("gives one side of a Two of you script: its lines only, a wait where the other talks", () => {
    const twin = 'LEFT: 2027 was the worst year.\nRIGHT: 2027 was the best.\nRIGHT (laughs): I lost ten pounds.\nLEFT: (long pause) How?\n[CUT TO SCREEN RECORDING]\nRIGHT: With this app.'
    const turns = parseTwinScript(twin)
    expect(sideLines(turns, 'left')).toEqual(['2027 was the worst year.', WAIT, 'How?'])
    // Two lines in a row of one side: no wait between them, none before the first.
    expect(sideLines(turns, 'right')).toEqual(['2027 was the best.', 'I lost ten pounds.', WAIT, 'With this app.'])
    expect(sideLines(parseTwinScript(script), 'left')).toBeNull()
    const timed = timeLines(sideLines(turns, 'left')!, 150)
    expect(timed[1].wait).toBe(true)
    expect(timed[1].end - timed[1].start).toBeCloseTo(1.2)
  })
})
