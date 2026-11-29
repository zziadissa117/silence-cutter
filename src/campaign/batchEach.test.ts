import { describe, expect, it } from 'vitest'

import { emptyBank, type BatchFormat } from './batch'
import { eachOn, formatShare, withAccountsPerDay, withPercent } from './batchRun'

const formats = (): BatchFormat[] => [
  { id: 'a', kind: 'reaction', name: 'A' },
  { id: 'b', kind: 'talking', name: 'B' },
  { id: 'c', kind: 'talking', name: 'C' },
]
const sum = (fs: BatchFormat[]) => fs.reduce((n, f) => n + (f.percent ?? 0), 0)

describe('how often each format comes up, set by him', () => {
  it('one set, the others share the rest - always 100', () => {
    const fs = withPercent(formats(), 'a', 25)
    expect(fs.map((f) => f.percent)).toEqual([25, 38, 37])
    expect(sum(fs)).toBe(100)
    const again = withPercent(fs, 'b', 50)
    expect(again.find((f) => f.id === 'b')?.percent).toBe(50)
    expect(sum(again)).toBe(100)
    // A and C keep their proportion of what is left.
    expect(again.find((f) => f.id === 'a')!.percent! < again.find((f) => f.id === 'c')!.percent!).toBe(true)
  })

  it('weights the turns by them, and back to automatic', () => {
    const fs = withPercent(formats(), 'a', 25)
    expect(formatShare({ formats: fs }, 'a')).toBe(25)
    expect(formatShare({ formats: fs, formatShares: { a: 2 } }, 'a')).toBe(25)
    const auto = withPercent(fs, 'a', null)
    expect(auto.every((f) => f.percent === undefined)).toBe(true)
    expect(formatShare({ formats: auto, formatShares: { a: 2 } }, 'a')).toBe(2)
  })
})

describe('each account its own number a day', () => {
  it('makes the most of them, and names the accounts that take fewer', () => {
    const bank = withAccountsPerDay({ ...emptyBank('c', 'a'), perDay: 3 }, { ig1: 10, ig2: 1 }, '2026-11-29')
    expect(bank.perDay).toBe(10)
    expect(eachOn(bank, '2026-11-29')).toEqual({ each: { ig2: 1 } })
    const same = withAccountsPerDay(bank, null, '2026-11-29')
    expect(same.accountsPerDay).toBeUndefined()
    expect(eachOn(same, '2026-11-29')).toEqual({})
  })
})
