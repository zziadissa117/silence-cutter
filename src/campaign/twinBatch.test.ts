import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank, type BatchSlot } from './batch'
import { formatBank } from './batch'
import { missingFor, planVideos } from './batchRun'
import { pairCombo, pairsToMake, twinVideos } from './twinMake'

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

describe('two of you: made at once from its card, never posted', () => {
  it('is never part of the batch run - nothing scheduled, nothing posted', () => {
    expect(planVideos(bank(2, 3), slots(10), { id: 'b', rand: () => 0.3 }).videos).toHaveLength(0)
  })

  it('makes every left with every right once - 2 x 3 is 6 videos, kept on the phone', () => {
    const b = bank(2, 3)
    const format = b.formats![0]
    const videos = twinVideos(b, format, pairsToMake(format, new Set()))
    expect(videos).toHaveLength(6)
    expect(new Set(videos.map((v) => v.batch.kept?.combo)).size).toBe(6)
    for (const v of videos) {
      expect(v.twin?.right.id).toBe(v.product.id)
      expect(v.twin?.right.id).toMatch(/^R/)
      expect(v.voice).toBe(true)
    }
    // His headlines taken in turn.
    expect(videos.slice(0, 2).map((v) => v.headline).sort()).toEqual(['How is HIS life better', 'Me vs me'])
  })

  it('leaves out the pairs already made or being made', () => {
    const b = bank(2, 3)
    const format = b.formats![0]
    const taken = new Set([pairCombo('two', 'L0', 'R0'), pairCombo('two', 'L1', 'R2')])
    const left = pairsToMake(format, taken)
    expect(left).toHaveLength(4)
    expect(left.some((p) => p.left === 'L0' && p.right === 'R0')).toBe(false)
  })

  it('says what is missing with no pair', () => {
    const none = { ...bank(0, 0), reactions: [take('L9', 'left')] }
    expect(missingFor(formatBank(none, none.formats![0]))).toEqual(['a left take and a right take'])
  })
})
