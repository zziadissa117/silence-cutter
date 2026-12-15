import { describe, expect, it } from 'vitest'

import { headlineKey, leastUsed } from './warmups'

describe("a warm-up's headline and song", () => {
  const key = (h: string) => headlineKey('ai', h)
  it('takes the one used least, so each comes round in turn', () => {
    const used = { [key('A')]: 2, [key('B')]: 0, [key('C')]: 1 }
    expect(leastUsed(['A', 'B', 'C'], key, used)).toBe('B')
    expect(leastUsed(['A', 'B', 'C'], key, {})).toBe('A')
  })
  it('gives another than the one it has when asked, unless there is only one', () => {
    expect(leastUsed(['A', 'B'], key, {}, key('A'))).toBe('B')
    expect(leastUsed(['A'], key, {}, key('A'))).toBe('A')
    expect(leastUsed([], key, {})).toBeNull()
  })
})
