import { describe, expect, it } from 'vitest'

import { dateInput, scheduledAt } from './schedulePick'

describe('Schedule on a waiting post (his ask, 2026-12-05)', () => {
  it('goes out at the day and time he picked, his phone time', () => {
    const at = scheduledAt('2026-12-06', '14:30')!
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()]).toEqual([2026, 11, 6, 14, 30])
  })

  it('only a day: a time of the morning picked for him, 8:00 to 11:30', () => {
    for (const r of [0, 0.5, 0.999]) {
      const at = scheduledAt('2026-12-06', '', () => r)!
      const minutes = at.getHours() * 60 + at.getMinutes()
      expect(minutes).toBeGreaterThanOrEqual(8 * 60)
      expect(minutes).toBeLessThanOrEqual(11 * 60 + 30)
      expect(at.getDate()).toBe(6)
    }
  })

  it('no day, no time', () => {
    expect(scheduledAt('', '10:00')).toBeNull()
    expect(dateInput(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
