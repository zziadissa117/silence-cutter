import { describe, expect, it } from 'vitest'

import { dateInput, scheduledAt, timeGone } from './schedulePick'

describe('Schedule on a waiting post (his ask, 2026-12-05)', () => {
  it('goes out at the day and time he picked, his phone time', () => {
    const at = scheduledAt('2026-12-06', '14:30')!
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()]).toEqual([2026, 11, 6, 14, 30])
  })

  it('only a day: a time of the morning picked for him, 8:00 to 11:30', () => {
    for (const r of [0, 0.5, 0.999]) {
      const at = scheduledAt('2026-12-06', '', () => r, new Date(2026, 11, 5, 15, 0).getTime())!
      const minutes = at.getHours() * 60 + at.getMinutes()
      expect(minutes).toBeGreaterThanOrEqual(8 * 60)
      expect(minutes).toBeLessThanOrEqual(11 * 60 + 30)
      expect(at.getDate()).toBe(6)
    }
  })

  it('never picks a time already behind: the rest of the morning, then later that day', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 6, h, m).getTime()
    for (const r of [0, 0.5, 0.999]) {
      // 10:00 on the day itself: between 10:10 and 11:30.
      const late = scheduledAt('2026-12-06', '', () => r, at(10, 0))!
      expect(late.getTime()).toBeGreaterThanOrEqual(at(10, 10))
      expect(late.getTime()).toBeLessThanOrEqual(at(11, 30))
      // 2 pm: the morning is gone - later that day, before 10 pm.
      const noon = scheduledAt('2026-12-06', '', () => r, at(14, 0))!
      expect(noon.getTime()).toBeGreaterThanOrEqual(at(14, 10))
      expect(noon.getTime()).toBeLessThanOrEqual(at(22, 0))
      expect(noon.getDate()).toBe(6)
      // 11 pm, or a day gone by: ten minutes from now, never behind.
      expect(scheduledAt('2026-12-06', '', () => r, at(23, 0))!.getTime()).toBe(at(23, 10))
      expect(scheduledAt('2026-12-05', '', () => r, at(9, 0))!.getTime()).toBe(at(9, 10))
    }
  })

  it('says when a typed time has gone', () => {
    const now = new Date(2026, 11, 6, 14, 0).getTime()
    expect(timeGone('2026-12-06', '13:00', now)).toBe(true)
    expect(timeGone('2026-12-06', '15:00', now)).toBe(false)
    expect(timeGone('2026-12-06', '', now)).toBe(false)
  })

  it('no day, no time', () => {
    expect(scheduledAt('', '10:00')).toBeNull()
    expect(dateInput(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
