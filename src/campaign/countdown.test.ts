import { describe, expect, it } from 'vitest'

import { bandAt, findMarks, marksNeeded, numbered, stopwatch, timerAt } from './countdown'

const look = { steps: ['Find a local business', 'Go to Foundable', 'Name it'], cta: 'Comment "TED" for the website I use' }

describe('3-2-1', () => {
  it('numbers the steps and counts the marks a recording needs', () => {
    expect(numbered(look.steps)).toEqual(['1. Find a local business', '2. Go to Foundable', '3. Name it'])
    expect(numbered(['1. Mine', '  ', 'Next'])).toEqual(['1. Mine', '2. Next'])
    expect(marksNeeded(look)).toBe(3)
    expect(marksNeeded({ ...look, cta: ' ' })).toBe(2)
  })

  it('finds each step on the sound effects in the recording', () => {
    // 10 s at 0.05 s windows: quiet typing, with hits at 2.5, 5 and 8 s.
    const levels = Array.from({ length: 200 }, (_, i) => ([50, 100, 160].includes(i) ? 0.5 : 0.02))
    expect(findMarks(levels, 3, 10)).toEqual([2.5, 5, 8])
  })

  it('splits the longest stretches evenly when too few sound effects are heard', () => {
    const levels = Array.from({ length: 200 }, (_, i) => (i === 100 ? 0.5 : 0.02))
    expect(findMarks(levels, 3, 10)).toEqual([2.5, 5, 7.5])
    expect(findMarks(Array(200).fill(0.02), 1, 10)).toEqual([5])
  })

  it('shows each step until the next, then the call to action, the stopwatch stopped there', () => {
    const marks = [2, 4, 7]
    expect(bandAt(look, marks, 0)).toEqual({ text: '1. Find a local business', cta: false })
    expect(bandAt(look, marks, 3.9)?.text).toBe('2. Go to Foundable')
    expect(bandAt(look, marks, 5)?.text).toBe('3. Name it')
    expect(bandAt(look, marks, 9)).toEqual({ text: 'Comment "TED" for the website I use', cta: true })
    expect(timerAt(look, marks, 3.25)).toBe(3.25)
    expect(timerAt(look, marks, 9)).toBe(7)
    expect(timerAt({ ...look, cta: '' }, [2, 4], 9)).toBe(9)
  })

  it('reads like the iPhone stopwatch', () => {
    expect(stopwatch(0)).toBe('00:00.00')
    expect(stopwatch(9.62)).toBe('00:09.62')
    expect(stopwatch(65.5)).toBe('01:05.50')
  })
})
