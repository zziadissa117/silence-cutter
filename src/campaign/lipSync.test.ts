import { describe, expect, it } from 'vitest'

import { bestLag, isSure, loudness, mouthOpenness, stretchesOf, valueAt, type Series } from './lipSync'

/** A made-up talk: bursts of loudness, the mouth following `late` seconds after. */
function talk(late: number, seconds = 8): { mouth: Series; voice: Series } {
  const level = (t: number) => {
    const syllable = Math.max(0, Math.sin(t * 2 * Math.PI * 3.1)) * (Math.sin(t * 1.7) > -0.3 ? 1 : 0)
    return syllable + 0.15 * Math.sin(t * 17.3)
  }
  const voice: Series = { t: [], v: [] }
  for (let t = 0.005; t < seconds; t += 0.01) {
    voice.t.push(t)
    voice.v.push(Math.max(0, level(t)))
  }
  const mouth: Series = { t: [], v: [] }
  // Frames at an uneven ~29 a second, like TikTok's.
  for (let t = 0, i = 0; t < seconds; i++, t += i % 3 === 0 ? 0.035 : 0.0333) {
    mouth.t.push(t)
    mouth.v.push(0.02 + 0.05 * Math.max(0, level(t - late)))
  }
  return { mouth, voice }
}

describe('lip sync', () => {
  it('finds a picture running late, early, or on time', () => {
    for (const late of [0.32, -0.2, 0]) {
      const found = bestLag([talk(late)])!
      expect(Math.abs(found.lag - late)).toBeLessThan(0.025)
    }
  })

  it('is only sure with his face seen, a good fit and a real gain over no shift', () => {
    expect(isSure({ score: 0.47, atZero: 0.36 }, 0.99)).toBe(true)
    expect(isSure({ score: 0.44, atZero: 0.44 }, 0.99)).toBe(false)
    expect(isSure({ score: 0.47, atZero: 0.36 }, 0.4)).toBe(false)
    expect(isSure({ score: 0.1, atZero: 0.0 }, 0.99)).toBe(false)
  })

  it('measures the mouth by the face', () => {
    const points = Array.from({ length: 200 }, () => ({ x: 0, y: 0 }))
    points[10] = { x: 0.5, y: 0.2 }
    points[152] = { x: 0.5, y: 0.6 }
    points[13] = { x: 0.5, y: 0.5 }
    points[14] = { x: 0.5, y: 0.54 }
    expect(mouthOpenness(points)).toBeCloseTo(0.1)
    expect(mouthOpenness([])).toBeNull()
  })

  it('reads between frames, never across a gap with no face', () => {
    const s: Series = { t: [0, 0.033, 0.5], v: [0, 1, 0] }
    expect(valueAt(s, 0.0165)).toBeCloseTo(0.5)
    expect(valueAt(s, 0.2)).toBeNull()
    expect(valueAt(s, -1)).toBeNull()
  })

  it('reads a few stretches of a long recording, all of a short one', () => {
    expect(stretchesOf(20)).toEqual([[0, 20]])
    const long = stretchesOf(63)
    expect(long).toHaveLength(3)
    for (const [a, b] of long) expect(b - a).toBe(8)
  })

  it('gives the voice on a 10 ms grid', () => {
    const rate = 1000
    const mono = new Float32Array(1000).map((_, i) => (i < 500 ? 0 : 0.5))
    const s = loudness(mono, rate, 2)
    expect(s.t[0]).toBeCloseTo(2.005)
    expect(s.v[10]).toBeCloseTo(0)
    expect(s.v[80]).toBeCloseTo(0.5)
  })
})
