import { beforeEach, describe, expect, it, vi } from 'vitest'

const planned = vi.hoisted(() => [] as Array<Record<string, unknown>>)
vi.mock('./plan', async (real) => ({
  ...(await real<typeof import('./plan')>()),
  planCampaignCut: vi.fn(async (_file: Blob, _settings: unknown, options: Record<string, unknown>) => {
    planned.push(options)
    return { keep: [], duration: 1, words: [], silences: 0, fillerWords: 0, stutters: 0, cleanSpeech: false }
  }),
}))
vi.mock('../media/fillerWords', async (real) => ({
  ...(await real<typeof import('../media/fillerWords')>()),
  isFillerWordDetectionSupported: () => true,
}))

import { PRESETS } from '../media/silenceMath'
import { listen } from './pipeline'
import { setUms, umsOn } from './umSetting'

describe('the "um" finder switch', () => {
  beforeEach(() => {
    localStorage.clear()
    planned.length = 0
  })

  it('is on until turned off, and remembered', () => {
    expect(umsOn()).toBe(true)
    setUms(false)
    expect(umsOn()).toBe(false)
    setUms(true)
    expect(umsOn()).toBe(true)
  })

  it('on: the cut is asked exactly as before (no new option)', async () => {
    await listen(new Blob(), PRESETS.balanced, { cleanSpeech: false, hear: true, names: [] })
    expect(planned[0]).not.toHaveProperty('noUms')
  })

  it('off in Settings: the cut is told not to look for them', async () => {
    setUms(false)
    await listen(new Blob(), PRESETS.balanced, { cleanSpeech: false, hear: true, names: [] })
    expect(planned[0]?.noUms).toBe(true)
  })

  it('a phone\'s "off" sent with the work wins over the server page\'s own setting', async () => {
    await listen(new Blob(), PRESETS.balanced, { cleanSpeech: false, hear: true, names: [], ums: false })
    expect(planned[0]?.noUms).toBe(true)
  })
})
