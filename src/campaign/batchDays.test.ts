import { describe, expect, it } from 'vitest'

import { emptyBank, keptDays, pickBatch, type BankFile, type BatchBank } from './batch'

// His ask, 2026-12-08: each hook (a clip of him, a headline) once a day per
// account - and when there are more videos than hooks, repeat, never hold one back.

const files = (prefix: string, n: number): BankFile[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, name: `${prefix}${i + 1}.mp4`, type: 'video/mp4', size: 1 }))

function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const bank = (hooks: number, headlines: number): BatchBank => ({
  ...emptyBank('c', 'a'),
  reactions: files('r', hooks),
  products: files('p', 6),
  headlines: Array.from({ length: headlines }, (_, i) => `Headline ${i + 1}`),
})

const most = (values: string[]) => Math.max(...Object.values(values.reduce<Record<string, number>>((n, v) => ({ ...n, [v]: (n[v] ?? 0) + 1 }), {})))

describe("a batch's hooks, day by day", () => {
  it('every hook once in a day before any comes again', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const days = Array.from({ length: 4 }, () => '2026-12-08')
      const { picks } = pickBatch(bank(5, 6), 4, seeded(seed), days)
      expect(new Set(picks.map((p) => p.reaction)).size).toBe(4)
      expect(new Set(picks.map((p) => p.headline)).size).toBe(4)
    }
  })

  it('more videos than hooks: repeats as evenly as it can, none held back', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const days = Array.from({ length: 13 }, () => '2026-12-08')
      const { picks } = pickBatch(bank(5, 4), 13, seeded(seed), days)
      expect(picks).toHaveLength(13)
      expect(most(picks.map((p) => p.reaction))).toBe(3)
      expect(most(picks.map((p) => p.headline))).toBe(4)
    }
  })

  it("a second top-up the same day goes on from what the day already has", () => {
    const first = pickBatch(bank(6, 6), 3, seeded(3), ['2026-12-08', '2026-12-08', '2026-12-08'])
    const b = { ...bank(6, 6), used: first.used, made: first.made, lastPair: first.lastPair, dayUse: first.dayUse }
    const second = pickBatch(b, 3, seeded(4), ['2026-12-08', '2026-12-08', '2026-12-08'])
    const all = [...first.picks, ...second.picks]
    expect(new Set(all.map((p) => p.reaction)).size).toBe(6)
    expect(new Set(all.map((p) => p.headline)).size).toBe(6)
  })

  it('a new day starts fresh, and only the last days are kept', () => {
    const days = ['2026-12-08', '2026-12-08', '2026-12-09', '2026-12-09']
    const { picks, dayUse } = pickBatch(bank(2, 2), 4, seeded(5), days)
    expect(new Set(picks.slice(0, 2).map((p) => p.reaction)).size).toBe(2)
    expect(new Set(picks.slice(2).map((p) => p.reaction)).size).toBe(2)
    expect(Object.keys(dayUse ?? {})).toEqual(['2026-12-08', '2026-12-09'])
    const many = Object.fromEntries(['01', '02', '03', '04', '05', '06'].map((d) => [`2026-12-${d}`, { r1: 1 }]))
    expect(Object.keys(keptDays(many) ?? {})).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
  })
})
