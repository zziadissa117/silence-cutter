import { describe, expect, it } from 'vitest'

import { canMove } from './PostsView'

describe('Change time on a post (RC, 2026-12-17)', () => {
  const now = Date.parse('2026-12-17T12:00:00Z')
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString()

  it('on a scheduled or approved post whose time is still ahead', () => {
    expect(canMove({ status: 'scheduled', postAt: at(60) }, now)).toBe(true)
    expect(canMove({ status: 'approved', postAt: at(600) }, now)).toBe(true)
  })

  it('not on one going out in the next few minutes, nor one already out', () => {
    expect(canMove({ status: 'scheduled', postAt: at(3) }, now)).toBe(false)
    expect(canMove({ status: 'posted', postAt: at(-60) }, now)).toBe(false)
    expect(canMove({ status: 'scheduled', postAt: at(-1) }, now)).toBe(false)
  })

  it('not on one to approve: that has its own Schedule', () => {
    expect(canMove({ status: 'waiting', postAt: at(60) }, now)).toBe(false)
  })
})
