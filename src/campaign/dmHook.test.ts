import { describe, expect, it } from 'vitest'

import { chatBox, findParts, partTakes } from './dmHook'

/** A words band that holds `word` (a grey level) at each look. */
const bands = (words: number[]) => words.map((w) => new Float32Array(64).fill(w))

describe("his recording's parts (dmHook.findParts)", () => {
  it('where its step words change - as in his example: 1.9, 6.6, 11.2, 16.3 s', () => {
    const at = [1.9, 6.6, 11.2, 16.3]
    const looks = Array.from({ length: 207 }, (_, i) => 40 + 30 * at.filter((t) => i * 0.1 >= t - 1e-9).length)
    expect(findParts(bands(looks), 0.1, 20.7).map((t) => Math.round(t * 10) / 10)).toEqual(at)
  })

  it('a small flicker is no change, and one change spread over two looks is one', () => {
    const looks = Array.from({ length: 100 }, (_, i) => (i === 30 ? 50 : 40) + (i >= 60 ? 30 : 0) + (i === 61 ? 30 : 0) + (i >= 80 ? 30 : 0))
    expect(findParts(bands(looks), 0.1, 10)).toEqual([6, 8])
  })

  it('no words along its bottom: split evenly into the five parts', () => {
    expect(findParts(bands(Array(100).fill(40)), 0.1, 10)).toEqual([2, 4, 6, 8])
  })
})

describe('the take of him under each part (dmHook.partTakes)', () => {
  const takes = { work: ['w1', 'w2'], type: ['t1'], chill: ['c1', 'c2'] }

  it('four cuts of him: working, typing, chilling on through the edited video, working again - the picked ones first (his ask, 2026-12-17)', () => {
    const parts = partTakes([2, 6, 11, 16], 20, takes, { work: 'w2', chill: 'c2' })
    expect(parts.map((p) => [p.id, p.start, p.end])).toEqual([
      ['w2', 0, 2],
      ['t1', 2, 6],
      ['c2', 6, 16],
      ['w1', 16, 20],
    ])
  })

  it('four cuts when the recording is split evenly too (no words along its bottom)', () => {
    expect(partTakes([2, 4, 6, 8], 10, takes, {}).map((p) => p.kind)).toEqual(['work', 'type', 'chill', 'work'])
  })

  it('one chilling take: on through the edited video, one part', () => {
    const parts = partTakes([2, 6, 11, 16], 20, { ...takes, chill: ['c1'] }, {})
    expect(parts.map((p) => [p.id, p.start, p.end])).toEqual([
      ['w1', 0, 2],
      ['t1', 2, 6],
      ['c1', 6, 16],
      ['w2', 16, 20],
    ])
  })

  it('no typing or chilling takes yet: working takes stand in', () => {
    const parts = partTakes([2, 6, 11, 16], 20, { work: ['w1'], type: [], chill: [] }, {})
    expect(parts).toEqual([{ id: 'w1', kind: 'work', start: 0, end: 20 }])
  })
})

describe('where the chat goes (dmHook.chatBox)', () => {
  it('where his reel has it: centred, 70% wide, its middle 72% down, its own shape kept', () => {
    const box = chatBox(1080, 1920, 1504, 792)
    expect(box.x).toBeCloseTo(160, 0)
    expect(box.width).toBeCloseTo(760, 0)
    expect(box.width / box.height).toBeCloseTo(1504 / 792)
    expect(box.y + box.height / 2).toBeCloseTo(1388, 0)
  })
})
