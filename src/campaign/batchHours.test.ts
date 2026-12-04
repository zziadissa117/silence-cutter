import { describe, expect, it } from 'vitest'

import { planRespread, type RespreadRow } from '../../supabase/functions/postiz/respread'
import { batchSpan, evenTimesIn } from '../../supabase/functions/postiz/window'
import { batchTimesOn, stackTimesOn } from './posting'

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

describe("a batch keeps to the campaign's hours", () => {
  it('only hours he set - the starting 11-6 keeps the batch around the clock', () => {
    expect(batchSpan({ from: '11:00', to: '12:00', perDay: 3 })).toEqual({ from: 660, to: 720 })
    expect(batchSpan({ from: '11:00', to: '18:00', perDay: 3 })).toBeNull()
    expect(batchSpan(undefined)).toBeNull()
    expect(batchSpan({ from: '22:00', to: '02:00', perDay: 3 })).toEqual({ from: 1320, to: 1560 })
  })

  it('puts a day of batch videos inside 11-12, evenly', () => {
    const place = { accounts: ['a'], times: [], window: { from: '11:00', to: '12:00', perDay: 3 } }
    const times = batchTimesOn(place, 'c', '2026-12-05', 5)
    expect(times).toHaveLength(5)
    for (const t of times) expect(min(t) >= 660 && min(t) < 720).toBe(true)
    // More stacked on the same day: still inside.
    const more = stackTimesOn(place, 'c', '2026-12-05', 3, times)
    for (const t of more) expect(min(t) >= 660 && min(t) < 720).toBe(true)
  })

  it('around the clock without hours of his own', () => {
    const place = { accounts: ['a'], times: [], window: { from: '11:00', to: '18:00', perDay: 3 } }
    const times = batchTimesOn(place, 'c', '2026-12-05', 6)
    expect(times.some((t) => min(t) < 660 || min(t) >= 18 * 60)).toBe(true)
  })

  it('across midnight: the late ones and the early ones of the date', () => {
    const times = evenTimesIn(4, 'c', '2026-12-05', { from: 1320, to: 1560 })
    for (const t of times) expect(min(t) >= 1320 || min(t) < 120).toBe(true)
  })

  it("the server's even spreading moves them into his hours, and leaves them there", () => {
    const rows: RespreadRow[] = ['03:10', '09:40', '15:20', '21:50'].map((time, i) => ({
      id: `p${i}`,
      campaign_id: 'c',
      status: 'waiting',
      post_at: null,
      created_at: `2026-12-04T00:0${i}:00Z`,
      creating_at: null,
      slot: `2026-12-06 ${time}`,
      batch: { date: '2026-12-06', time },
    }))
    const span = { from: 660, to: 720 }
    const now = Date.parse('2026-12-04T12:00:00Z')
    const { moves } = planRespread(rows, { now, tz: 'UTC', spanOf: () => span })
    expect(moves).toHaveLength(4)
    for (const m of moves) expect(min(m.time) >= 660 && min(m.time) < 720).toBe(true)
    // Once inside and even, nothing moves again.
    const after = rows.map((r) => ({ ...r, batch: { ...r.batch!, time: moves.find((m) => m.id === r.id)!.time } }))
    expect(planRespread(after, { now, tz: 'UTC', spanOf: () => span }).moves).toHaveLength(0)
  })
})
