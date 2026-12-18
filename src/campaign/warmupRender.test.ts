import { describe, expect, it } from 'vitest'

import { endWithoutClick } from './warmupRender'

describe("a warm-up's sound at the end", () => {
  it('is cut, not faded: only the last 12 ms come down', () => {
    const rate = 1000
    const plane = new Float32Array(1000).fill(1)
    endWithoutClick([plane], 1000, rate)
    expect(plane[0]).toBe(1)
    expect(plane[987]).toBe(1)
    expect(plane[999]).toBe(0)
    expect(plane[994]).toBeGreaterThan(0)
    expect(plane[994]).toBeLessThan(1)
  })
})
