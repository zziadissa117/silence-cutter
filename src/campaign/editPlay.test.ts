import { describe, expect, it } from 'vitest'

import { afterClip, clockLeft, playingAt } from './editPlay'

const keep = [
  { start: 0, end: 2 },
  { start: 3, end: 4.5 },
  { start: 4.5, end: 6, speed: 2 },
  { start: 8, end: 9 },
]

describe("the edit screen's Play at the cuts (his ask, 2026-12-06)", () => {
  it('knows where the player is between the times it says so', () => {
    expect(playingAt(1.9, 1000, 1000, 1)).toBe(1.9)
    expect(playingAt(1.9, 1000, 1050, 1)).toBeCloseTo(1.95)
    expect(playingAt(1.9, 1000, 1050, 2)).toBeCloseTo(2.0)
    // A player that stopped saying: never run far ahead of it.
    expect(playingAt(1.9, 1000, 9000, 1)).toBeCloseTo(2.15)
  })
  it('jumps to the next clip at a cut, plays on where nothing was cut, stops after the last', () => {
    expect(afterClip(keep, 0)).toBe(3)
    expect(afterClip(keep, 1)).toBe('on')
    expect(afterClip(keep, 2)).toBe(8)
    expect(afterClip(keep, 3)).toBeNull()
  })
  it('counts the time left in a clip on the clock, at its speed', () => {
    expect(clockLeft(keep, 0, 1.95, 1)).toBeCloseTo(0.05)
    expect(clockLeft(keep, 2, 5, 2)).toBeCloseTo(0.5)
    expect(clockLeft(keep, 0, 2.01, 1)).toBeLessThan(0)
  })
})
