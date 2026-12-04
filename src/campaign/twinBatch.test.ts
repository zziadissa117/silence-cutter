import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank, type BatchSlot } from './batch'
import { leftToMake, missingFor, planVideos } from './batchRun'

const take = (id: string, side: 'left' | 'right'): BankFile => ({ id, name: `${id}.mov`, type: 'video/quicktime', size: 1, formats: ['two'], role: side })
const slots = (n: number): BatchSlot[] => Array.from({ length: n }, (_, i) => ({ date: '2026-12-05', time: `${String(i).padStart(2, '0')}:00` }))

/** `lefts` left takes and `rights` right takes, every one with every one. */
const bank = (lefts = 2, rights = 3): BatchBank => ({
  ...emptyBank('c', 'a'),
  formats: [
    {
      id: 'two',
      kind: 'twin',
      name: 'Two of me',
      pairs: Array.from({ length: lefts }, (_, l) => Array.from({ length: rights }, (_, r) => ({ left: `L${l}`, right: `R${r}` }))).flat(),
    },
  ],
  reactions: [...Array.from({ length: lefts }, (_, i) => take(`L${i}`, 'left')), ...Array.from({ length: rights }, (_, i) => take(`R${i}`, 'right'))],
  headlines: ['How is HIS life better', 'Me vs me'],
  music: [{ id: 's1', name: 's1.mp3', type: 'audio/mpeg', size: 1 }],
})

describe('two of you in a batch', () => {
  it('makes every left with every right once - 2 x 3 is 6 videos, never a pair twice - then stops', () => {
    const plan = planVideos(bank(2, 3), slots(10), { id: 'b', rand: () => 0.3 })
    expect(plan.videos).toHaveLength(6)
    const pairs = plan.videos.map((v) => `${v.reaction.id}+${v.twin?.right.id}`)
    expect(new Set(pairs).size).toBe(6)
    for (const v of plan.videos) {
      expect(v.twin?.right.id).toMatch(/^R/)
      expect(v.voice).toBe(true)
    }
    // Two headlines and a song don't make a pair come round again.
    expect(planVideos(plan.bank, slots(4), { id: 'c' }).videos).toHaveLength(0)
  })

  it('spreads each take over the videos: the takes used least go first', () => {
    const plan = planVideos(bank(3, 3), slots(3), { id: 'b', rand: () => 0.5 })
    expect(new Set(plan.videos.map((v) => v.reaction.id)).size).toBe(3)
    expect(new Set(plan.videos.map((v) => v.twin?.right.id)).size).toBe(3)
  })

  it('says how many are left, and what is missing with no pair', () => {
    expect(leftToMake(bank(4, 5)).left).toBe(20)
    const none = { ...bank(0, 0), reactions: [take('L9', 'left')] }
    expect(missingFor(none)).toEqual(['a left take and a right take'])
  })
})
