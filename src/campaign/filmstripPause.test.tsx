import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useFilmstrip, type Filmstrip } from './filmstrip'

// The recording read by a pretend mediabunny: each small picture asked for is
// noted, in order.
const { reads, disposed } = vi.hoisted(() => ({ reads: [] as number[], disposed: { count: 0 } }))
vi.mock('mediabunny', () => {
  class Input {
    async getPrimaryVideoTrack() {
      return { canDecode: async () => true, getFirstTimestamp: async () => 0 }
    }
    dispose() {
      disposed.count++
    }
  }
  class BlobSource {}
  class CanvasSink {
    async *canvasesAtTimestamps(times: number[]) {
      for (const t of times) {
        reads.push(t)
        // Decoding takes a while: a turn of the page's work for each.
        await new Promise((go) => setTimeout(go, 0))
        yield { canvas: {} }
      }
    }
  }
  return { ALL_FORMATS: [], Input, BlobSource, CanvasSink }
})

let host: HTMLDivElement
let root: Root
let strips: Filmstrip[]

function Strip({ file, paused }: { file: Blob; paused: boolean }) {
  strips.push(useFilmstrip(file, 10, paused))
  return null
}

/** Lets the reading run as far as it goes: until no picture has been read for
 *  a few turns. */
const settle = () =>
  act(async () => {
    let last = -1
    let still = 0
    for (let i = 0; i < 500 && still < 6; i++) {
      await new Promise((go) => setTimeout(go, 0))
      if (reads.length === last) still++
      else {
        still = 0
        last = reads.length
      }
    }
  })

beforeEach(() => {
  reads.length = 0
  disposed.count = 0
  strips = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AA')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe("the timeline's small pictures wait while Play runs", () => {
  const file = new Blob(['x'])
  // 10 s: a picture every quarter second, 41 in all.
  const all = 41

  it('reads them all when nothing plays', async () => {
    act(() => root.render(<Strip file={file} paused={false} />))
    await settle()
    expect(reads).toHaveLength(all)
    expect(strips[strips.length - 1].frames.every(Boolean)).toBe(true)
  })

  it('stops after the picture in hand while playing, and goes on once Play stops', async () => {
    act(() => root.render(<Strip file={file} paused />))
    await settle()
    expect(reads).toHaveLength(1)
    await settle()
    expect(reads).toHaveLength(1)
    act(() => root.render(<Strip file={file} paused={false} />))
    await settle()
    expect(reads).toHaveLength(all)
  })

  it('pauses part way and picks up where it was', async () => {
    act(() => root.render(<Strip file={file} paused={false} />))
    // A little of it read, then Play.
    await act(async () => {
      for (let i = 0; i < 4; i++) await new Promise((go) => setTimeout(go, 0))
    })
    act(() => root.render(<Strip file={file} paused />))
    await settle()
    const read = reads.length
    expect(read).toBeLessThan(all)
    await settle()
    expect(reads).toHaveLength(read)
    act(() => root.render(<Strip file={file} paused={false} />))
    await settle()
    expect(reads).toHaveLength(all)
    // Each read once.
    expect(new Set(reads).size).toBe(all)
  })

  it('lets the reading go when the screen closes while it waits', async () => {
    act(() => root.render(<Strip file={file} paused />))
    await settle()
    act(() => root.render(<span />))
    await settle()
    expect(reads).toHaveLength(1)
    expect(disposed.count).toBe(1)
  })

  it('gives the clips the same strip until a picture comes', async () => {
    act(() => root.render(<Strip file={file} paused />))
    await settle()
    const before = strips[strips.length - 1]
    act(() => root.render(<Strip file={file} paused />))
    expect(strips[strips.length - 1]).toBe(before)
  })
})
