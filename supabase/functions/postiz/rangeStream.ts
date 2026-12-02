// A video's bytes from..to, read from its stored parts and passed straight
// through - only the bytes asked for, never a whole part held in memory (a
// Posts screen with a dozen videos loading at once ran the function out of
// memory, and the crash took the other requests with it: Ilyan, 2026-12-02).
// Plain TypeScript, for Deno and the tests.

/** `open(part, a, b)`: part `part`'s bytes a..b (inclusive), as a response -
 *  206 with just those bytes, or 200 with the whole part. */
export type OpenPart = (part: number, a: number, b: number) => Promise<Response | null>

export function rangeStream(from: number, to: number, partBytes: number, open: OpenPart): ReadableStream<Uint8Array> {
  let next = Math.floor(from / partBytes)
  const last = Math.floor(to / partBytes)
  let inner: ReadableStreamDefaultReader<Uint8Array> | null = null
  let skip = 0
  let left = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        if (!inner) {
          if (next > last) {
            controller.close()
            return
          }
          const start = next * partBytes
          const a = Math.max(0, from - start)
          const b = Math.min(partBytes - 1, to - start)
          const res = await open(next, a, b).catch(() => null)
          if (!res?.ok || !res.body) {
            controller.error(new Error(`part ${next} is missing`))
            return
          }
          // A store that sent the whole part after all: only the bytes asked for.
          skip = res.status === 206 ? 0 : a
          left = b - a + 1
          inner = res.body.getReader()
          next++
        }
        const { done, value } = left > 0 ? await inner.read() : { done: true, value: undefined }
        if (done || !value) {
          void inner.cancel().catch(() => {})
          inner = null
          continue
        }
        let chunk = value
        if (skip > 0) {
          const cut = Math.min(skip, chunk.length)
          chunk = chunk.subarray(cut)
          skip -= cut
        }
        if (chunk.length === 0) continue
        if (chunk.length > left) chunk = chunk.subarray(0, left)
        left -= chunk.length
        controller.enqueue(chunk)
        return
      }
    },
    cancel() {
      void inner?.cancel().catch(() => {})
    },
  })
}
