import { describe, expect, it } from 'vitest'

import { drawOverlay, type ReadyOverlay } from './stepOverlays'

/** A canvas stand-in that records how the picture is drawn. */
function ctx() {
  const drawn: { w: number; alpha: number }[] = []
  const c = {
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    save() {},
    restore() {},
    drawImage(_i: unknown, _x: number, _y: number, w: number) {
      drawn.push({ w, alpha: c.globalAlpha })
    },
  }
  return { c, drawn }
}

const overlay = (still?: boolean): ReadyOverlay => ({
  box: { x: 0, y: 0, width: 100, height: 100 },
  seconds: Infinity,
  frameAt: async () => ({}) as CanvasImageSource,
  close: async () => {},
  ...(still ? { still: true } : {}),
})

describe('pictures with no animation (his switch)', () => {
  it('pop in by default: smaller and see-through in their first moments', async () => {
    const { c, drawn } = ctx()
    await drawOverlay(c as never, overlay(), 0.05, 5)
    expect(drawn[0].w).toBeLessThan(100)
    expect(drawn[0].alpha).toBeLessThan(1)
  })

  it('with the animation off: full size and solid from the first frame', async () => {
    const { c, drawn } = ctx()
    await drawOverlay(c as never, overlay(true), 0, 5)
    expect(drawn[0]).toEqual({ w: 100, alpha: 1 })
  })
})
