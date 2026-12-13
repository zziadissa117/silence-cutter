import { describe, expect, it } from 'vitest'

import { shrinkBotPictures } from './campaignBank'
import type { BankPicture } from './look'

const pic = (id: string, fromBot?: boolean): BankPicture => ({ id, image: new Blob(['big']), words: ['app'], addedAt: 1, campaignId: 'c1', ...(fromBot ? { fromBot } : {}) })

describe('pictures the CUTTER bot added', () => {
  it('are made video-sized once and saved without the mark; the others untouched', async () => {
    const saved: BankPicture[] = []
    const small = new Blob(['s'])
    const out = await shrinkBotPictures([pic('a'), pic('b', true)], async () => small, async (p) => void saved.push(p))
    expect(out.map((p) => p.id)).toEqual(['a', 'b'])
    expect(out[1].image).toBe(small)
    expect(out[1].fromBot).toBeUndefined()
    expect(saved.map((p) => p.id)).toEqual(['b'])
    expect(out[1].words).toEqual(['app'])
  })
  it('leave one the phone cannot read as it is', async () => {
    const out = await shrinkBotPictures([pic('b', true)], async () => { throw new Error('no') }, async () => {})
    expect(out[0].fromBot).toBe(true)
  })
})
