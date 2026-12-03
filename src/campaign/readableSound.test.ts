import { describe, expect, it } from 'vitest'

import { readableSound } from './clipParts'

const track = (codec: string, decodes: boolean) => ({ codec, canDecode: async () => decodes, getCodecParameterString: async () => codec })
const input = (tracks: unknown[]) => ({ getAudioTracks: async () => tracks }) as never

describe("a clip's sound track", () => {
  it('takes the first one this phone can decode - not a Spatial Audio track first in line (2026-12-03)', async () => {
    const stereo = track('mp4a.40.2', true)
    const got = await readableSound(input([track('apac', false), stereo]))
    expect(got.track).toBe(stereo)
    expect(got.any).toBe(true)
  })
  it('none decodable: says it has sound, and which kinds', async () => {
    const got = await readableSound(input([track('apac', false)]))
    expect(got).toEqual({ track: null, any: true, codecs: ['apac'] })
  })
  it('no sound track at all', async () => {
    expect(await readableSound(input([]))).toEqual({ track: null, any: false, codecs: [] })
  })
})
