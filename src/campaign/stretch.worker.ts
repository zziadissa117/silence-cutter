// His voice at a clip's speed for the edit screen's Play (previewPlayer.ts
// Stretcher), worked out here, off the page: one piece of his sound took 35 to
// 260 ms to stretch, and on the page each of those was a moment the picture
// stood still and the next frames ran out (2026-12-15). The same code as the
// finished video's (timeStretch.ts, render.ts), so it sounds the same.

import { stretch } from './timeStretch'

export interface StretchRequest {
  id: number
  planes: Float32Array[]
  rate: number
  speed: number
}

export type StretchReply = { id: number; planes: Float32Array[] } | { id: number; error: string }

self.onmessage = (event: MessageEvent<StretchRequest>) => {
  const { id, planes, rate, speed } = event.data
  try {
    const out = stretch(planes, rate, speed)
    // Handed back, not copied.
    self.postMessage({ id, planes: out } satisfies StretchReply, { transfer: out.map((p) => p.buffer as ArrayBuffer) })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) } satisfies StretchReply)
  }
}
