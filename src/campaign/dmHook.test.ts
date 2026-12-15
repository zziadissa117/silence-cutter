import { describe, expect, it } from 'vitest'

import { chatBox, faceTurns } from './dmHook'

describe('his takes watching (dmHook.faceTurns)', () => {
  it('one every 7 seconds or so, the picked one first, the others after it, never one twice', () => {
    const turns = faceTurns(20.7, ['a', 'b', 'c', 'd'], 'c')
    expect(turns.map((t) => t.id)).toEqual(['c', 'd', 'a'])
    expect(turns[0].start).toBe(0)
    expect(turns.at(-1)!.end).toBe(20.7)
    for (let i = 1; i < turns.length; i++) expect(turns[i].start).toBeCloseTo(turns[i - 1].end)
  })

  it('with fewer takes than turns, each take once, longer', () => {
    expect(faceTurns(30, ['a', 'b'], 'a').map((t) => [t.id, t.end])).toEqual([
      ['a', 15],
      ['b', 30],
    ])
  })

  it('a short recording: the picked take alone', () => {
    expect(faceTurns(3, ['a', 'b'], 'b')).toEqual([{ id: 'b', start: 0, end: 3 }])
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
