import { describe, expect, it } from 'vitest'

import { SLOW_ZOOM, slowZoom, slowZoomFor } from './effects'

describe("a reaction format's slow zoom-in", () => {
  it('zooms in slowly over the whole reaction', () => {
    expect(slowZoom(0, 4)).toBe(1)
    expect(slowZoom(2, 4)).toBeGreaterThan(1)
    expect(slowZoom(4, 4)).toBeCloseTo(1 + SLOW_ZOOM)
  })
  it('every video, none, or about every other one - the same answer for the same video', () => {
    expect(slowZoomFor(undefined, 'a')).toBeUndefined()
    expect(slowZoomFor('off', 'a')).toBe(false)
    expect(slowZoomFor('always', 'a')).toBe(true)
    const ids = Array.from({ length: 200 }, (_, i) => `job-${i}`)
    const zoomed = ids.filter((id) => slowZoomFor('some', id)).length
    expect(zoomed).toBeGreaterThan(70)
    expect(zoomed).toBeLessThan(130)
    expect(slowZoomFor('some', 'job-7')).toBe(slowZoomFor('some', 'job-7'))
  })
})
