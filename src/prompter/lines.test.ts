import { describe, expect, it } from 'vitest'

import { splitScript, timeLines } from './lines'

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
})
