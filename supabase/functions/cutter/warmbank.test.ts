import { describe, expect, it } from 'vitest'

import { NICHES, bankFrom, bankShas, cleanHeadlines, cleanSongs, isNiche, withHeadlines } from './warmbank'

const sha = (c: string) => c.repeat(64)

describe('the warm-up bank (his ask, 2026-12-15)', () => {
  it('has his seven niches, in his order', () => {
    expect(NICHES.map((n) => n.name)).toEqual(['AI/tech', 'Fitness', 'Video editing', 'Finance/trading', 'Actualities', 'Self-improvement', 'Sports betting'])
    expect(isNiche('betting')).toBe(true)
    expect(isNiche('food')).toBe(false)
  })

  it('reads every niche from its rows, empty when it has none or a bad one', () => {
    const bank = bankFrom([
      { key: 'warmbank:ai', value: JSON.stringify({ headlines: ['This AI edits for me'], songs: [{ id: 's1', name: 'Calm', sha: sha('a'), type: 'audio/mp4', size: 10 }] }) },
      { key: 'warmbank:fitness', value: 'not json' },
    ])
    expect(bank).toHaveLength(7)
    expect(bank[0]).toMatchObject({ id: 'ai', headlines: ['This AI edits for me'], songs: [{ name: 'Calm' }] })
    expect(bank[1]).toMatchObject({ id: 'fitness', headlines: [], songs: [] })
    expect([...bankShas(bank)]).toEqual([sha('a')])
  })

  it('keeps each headline once, trimmed, without quotes around it', () => {
    expect(cleanHeadlines(['  "Nobody uses this"  ', 'nobody uses this', '', 4, 'x'.repeat(200), 'Gym at 5 AM'])).toEqual(['Nobody uses this', 'Gym at 5 AM'])
  })

  it('adds only new headlines after the ones there', () => {
    expect(withHeadlines(['A one'], ['a ONE', 'B two'])).toEqual({ headlines: ['A one', 'B two'], added: ['B two'] })
  })

  it('takes only sound files it can name by what is in them', () => {
    expect(cleanSongs([{ sha: sha('a'), type: 'audio/mp4', name: 'X' }, { sha: 'nope', type: 'audio/mp4' }, { sha: sha('b'), type: 'video/mp4' }, { sha: sha('a'), type: 'audio/mp4' }])).toHaveLength(1)
  })
})
