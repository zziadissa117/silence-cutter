import { describe, expect, it } from 'vitest'

import { rangeStream, type OpenPart } from './rangeStream'

const video = Uint8Array.from({ length: 50 }, (_, i) => i)
const PART = 16
/** Parts served in small chunks, honouring the range (206) or not (200). */
const store = (honour: boolean, asked: string[] = []): OpenPart => async (part, a, b) => {
  asked.push(`${part}:${a}-${b}`)
  const whole = video.subarray(part * PART, Math.min(video.length, (part + 1) * PART))
  const bytes = honour ? whole.subarray(a, b + 1) : whole
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += 5) c.enqueue(bytes.subarray(i, i + 5))
      c.close()
    },
  })
  return new Response(body, { status: honour ? 206 : 200 })
}
const read = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s).arrayBuffer())

describe('a video range passed through from its parts', () => {
  it('gives exactly the bytes asked for, across parts', async () => {
    const asked: string[] = []
    expect([...(await read(rangeStream(10, 40, PART, store(true, asked))))]).toEqual([...video.subarray(10, 41)])
    expect(asked).toEqual(['0:10-15', '1:0-15', '2:0-8'])
  })
  it('even when the store sends whole parts', async () => {
    expect([...(await read(rangeStream(3, 20, PART, store(false))))]).toEqual([...video.subarray(3, 21)])
    expect([...(await read(rangeStream(0, 49, PART, store(false))))]).toEqual([...video])
  })
  it('a missing part ends it with an error', async () => {
    await expect(read(rangeStream(0, 49, PART, async () => null))).rejects.toThrow()
  })
})
