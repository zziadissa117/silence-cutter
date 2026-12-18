import { describe, expect, it } from 'vitest'

import { headlineKey, leastUsed, postKey, postsOf, type WarmResult } from './warmups'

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

describe('raw clips made from done posts', () => {
  const base = { source: { id: 's', name: 's.mp4', type: 'video/mp4', size: 1 }, headline: '', song: null, addedAt: 0, niche: 'ai' as const }
  const look = { text: 'Hook', style: 'outline' as const, outlineColor: '#000000', size: 'medium' as const, x: 0.5, y: 0.3 }
  it('uses only the done posts of the same niche that have a headline', () => {
    const all: WarmResult[] = [
      { ...base, id: 'a', kind: 'post', state: 'post', look },
      { ...base, id: 'b', kind: 'post', state: 'post', look, niche: 'self' },
      { ...base, id: 'c', kind: 'raw', state: 'done' },
      { ...base, id: 'd', kind: 'post', state: 'reading' },
    ]
    expect(postsOf(all, 'ai').map((r) => r.id)).toEqual(['a'])
  })
  it('takes each done post in turn, and another when asked', () => {
    const posts = ['a', 'b']
    expect(leastUsed(posts, postKey, { [postKey('a')]: 1 })).toBe('b')
    expect(leastUsed(posts, postKey, {}, postKey('a'))).toBe('b')
  })
})
