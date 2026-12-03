import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank, type BatchSlot } from './batch'
import { leftToMake, missingFor, planVideos } from './batchRun'

const take = (id: string, side: 'left' | 'right'): BankFile => ({ id, name: `${id}.mov`, type: 'video/quicktime', size: 1, formats: ['two'], role: side })
const slots = (n: number): BatchSlot[] => Array.from({ length: n }, (_, i) => ({ date: '2026-12-05', time: `${String(i).padStart(2, '0')}:00` }))

const bank = (pairs = 3): BatchBank => ({
  ...emptyBank('c', 'a'),
  formats: [
    {
      id: 'two',
      kind: 'twin',
      name: 'Two of me',
      pairs: Array.from({ length: pairs }, (_, i) => ({ left: `L${i}`, right: `R${i}` })),
    },
  ],
  reactions: Array.from({ length: pairs }, (_, i) => [take(`L${i}`, 'left'), take(`R${i}`, 'right')]).flat(),
  headlines: ['How is HIS life better', 'Me vs me'],
  music: [{ id: 's1', name: 's1.mp3', type: 'audio/mpeg', size: 1 }],
})

describe('two of you in a batch', () => {
  it('makes one video per pair - each left take with its own right take - then stops', () => {
    const plan = planVideos(bank(3), slots(6), { id: 'b', rand: () => 0.3 })
    expect(plan.videos).toHaveLength(3)
    const lefts = plan.videos.map((v) => v.reaction.id).sort()
    expect(lefts).toEqual(['L0', 'L1', 'L2'])
    for (const v of plan.videos) {
      expect(v.twin?.right.id).toBe(v.reaction.id.replace('L', 'R'))
      expect(v.voice).toBe(true)
    }
    expect(planVideos(plan.bank, slots(2), { id: 'c' }).videos).toHaveLength(0)
  })

  it('says how many are left, and what is missing with no pair', () => {
    expect(leftToMake(bank(4)).left).toBe(4)
    const none = { ...bank(0), reactions: [take('L9', 'left')] }
    expect(missingFor(none)).toEqual(['a left take and the right take filmed after it'])
  })
})
