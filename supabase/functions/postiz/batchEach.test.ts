import { describe, expect, it } from 'vitest'

import { batchInfo, batchTakers, takesAt } from './batch'

/** The day's times, evenly around the clock (window.evenTimes-like). */
const day = (n: number) => Array.from({ length: n }, (_, i) => {
  const m = Math.round(((i + 0.5) * 1440) / n)
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
})

describe('an account with its own number of batch videos a day', () => {
  it('takes exactly its number of the day, spread out', () => {
    for (const perDay of [1, 2, 3, 7, 10, 24]) {
      for (let take = 0; take <= perDay; take++) {
        expect(day(perDay).filter((t) => takesAt(take, perDay, t)).length).toBe(take)
      }
    }
    // 1 of 10: around the middle of the day, not the first video.
    expect(day(10).filter((t) => takesAt(1, 10, t))).toEqual(['10:48'])
    expect(day(10).filter((t) => takesAt(5, 10, t))).toHaveLength(5)
  })

  it('sends each video only to the accounts whose share it is', () => {
    const accounts = [{ id: 'big' }, { id: 'small' }]
    const each = { small: 1 }
    const kept = day(10).map((time) => batchTakers(accounts, { each, perDay: 10, time }).keep.map((a) => a.id))
    expect(kept.filter((k) => k.includes('big'))).toHaveLength(10)
    expect(kept.filter((k) => k.includes('small'))).toHaveLength(1)
    // Without numbers: every account.
    expect(batchTakers(accounts, { perDay: 10, time: '01:00' }).keep).toHaveLength(2)
  })

  it('reads the numbers from what the phone sent, cleaned', () => {
    expect(batchInfo({ id: 'b', date: '2026-11-29', time: '10:00', size: 3, perDay: 10, each: { 'acc-1': 1, 'bad id!': 2, x: -1, y: 1.5 } })?.each).toEqual({ 'acc-1': 1 })
    expect(batchInfo({ id: 'b', date: '2026-11-29', time: '10:00', size: 3, each: 'no' })).not.toHaveProperty('each')
  })
})
