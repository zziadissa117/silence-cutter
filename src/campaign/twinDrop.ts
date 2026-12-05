// Two of you (twin.ts): each take he drops in is read quickly - which side
// he stands on (his face across the frame), when it was filmed, a tiny
// picture of the room and a small picture to show on the card. His words,
// the script's spelling and the sync are worked out when the video is made
// (CampaignApp twin branch): reading them at the drop took minutes a take on
// the phone with nothing to see (his report, 2026-12-04: "I dropped in all my
// takes, and it just doesn't do anything").

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny'

import type { BankFile, BatchFormat } from './batch'
import { filmingOf } from './filming'
import { openLandmarker } from './lipSync'
import { pairTakes, sideOf, type Pairing, type TwinSide } from './twin'

/** The tiny picture's size, to tell rooms apart. */
const LOOK_W = 8
const LOOK_H = 14
/** The picture on the card. */
const THUMB_W = 90
const THUMB_H = 160

/** Where his face is across the frame (0-1) on a few frames, a tiny grey
 *  picture of the room and a small picture for the card. */
export async function faceAndLook(file: Blob): Promise<{ x: number | null; look: number[]; thumb?: string }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  let landmarker: Awaited<ReturnType<typeof openLandmarker>> | null = null
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) return { x: null, look: [] }
    const length = await input.computeDuration()
    const sink = new CanvasSink(video, { width: 360, poolSize: 1 })
    landmarker = await openLandmarker().catch(() => null)
    const xs: number[] = []
    let look: number[] = []
    let thumb: string | undefined
    for (const [i, share] of [0.15, 0.35, 0.5, 0.65, 0.85].entries()) {
      const frame = await sink.getCanvas(length * share)
      if (!frame) continue
      const canvas = frame.canvas as OffscreenCanvas | HTMLCanvasElement
      if (landmarker) {
        try {
          const face = landmarker.detectForVideo(canvas as TexImageSource, Math.round(length * share * 1000) + i).faceLandmarks[0]
          if (face?.length) xs.push(face.reduce((s, p) => s + p.x, 0) / face.length)
        } catch {
          // This frame unread: the others still tell.
        }
      }
      if (i === 2) {
        const small = new OffscreenCanvas(LOOK_W, LOOK_H)
        const sctx = small.getContext('2d', { willReadFrequently: true })!
        sctx.drawImage(canvas as CanvasImageSource, 0, 0, LOOK_W, LOOK_H)
        const data = sctx.getImageData(0, 0, LOOK_W, LOOK_H).data
        look = []
        for (let k = 0; k < data.length; k += 4) look.push(Math.round(0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2]))
        if (typeof document !== 'undefined') {
          const card = document.createElement('canvas')
          card.width = THUMB_W
          card.height = THUMB_H
          card.getContext('2d')?.drawImage(canvas as CanvasImageSource, 0, 0, THUMB_W, THUMB_H)
          thumb = card.toDataURL('image/jpeg', 0.7)
        }
      }
    }
    // The middle of where his face was: most frames agree.
    const sorted = xs.sort((a, b) => a - b)
    return { x: sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : null, look, ...(thumb ? { thumb } : {}) }
  } finally {
    landmarker?.close()
    input.dispose()
  }
}

/** What a dropped take is, kept on its BankFile - quick: no listening. */
export async function readTake(file: Blob): Promise<Partial<BankFile>> {
  const filming = await filmingOf(file).catch(() => null)
  const { x, look, thumb } = await faceAndLook(file).catch(() => ({ x: null, look: [] as number[], thumb: undefined }))
  return {
    ...(x !== null ? { role: sideOf(x) } : {}),
    filmedAt: filming?.filmedAt ?? (file instanceof File ? file.lastModified : Date.now()),
    look,
    ...(thumb ? { thumb } : {}),
  }
}

/** A side for every take: his face's where it was seen (or his own pick);
 *  else from the order they were filmed - he films a script on the left,
 *  then on the right - the other side from the take before it. */
export function withSides(clips: readonly BankFile[]): BankFile[] {
  // A screen recording is never a take (his report, 2026-12-05: one dropped
  // in Screen recordings turned up in the left or right takes). One that was
  // given a side before goes back: it was added with no filming time and no
  // pictures read, which every take has (readTake).
  const fixed = clips.map((c) => (lostScreen(c) ? { ...c, role: 'screen' as const, sideGuessed: undefined } : c))
  const takes = fixed.filter((c) => c.role !== 'screen')
  const sorted = [...takes].sort((a, b) => (a.filmedAt ?? 0) - (b.filmedAt ?? 0))
  const out = new Map<string, BankFile>()
  let before: TwinSide | null = null
  for (const t of sorted) {
    if (t.role === 'left' || t.role === 'right') {
      out.set(t.id, t)
      before = t.role
      continue
    }
    const side: TwinSide = before === 'left' ? 'right' : 'left'
    out.set(t.id, { ...t, role: side, sideGuessed: true })
    before = side
  }
  return fixed.map((t) => out.get(t.id) ?? t)
}

/** A screen recording an older version put in the takes. */
function lostScreen(c: BankFile): boolean {
  return (c.role === 'left' || c.role === 'right') && c.sideGuessed === true && c.filmedAt === undefined && c.look === undefined
}

/** A format's takes paired again, from its clips as they are now. */
export function pairsOf(format: BatchFormat, clips: readonly BankFile[]): Pairing {
  const takes = clips
    .filter((c) => c.formats?.includes(format.id) && (c.role === 'left' || c.role === 'right'))
    .map((c, i) => ({ id: c.id, side: c.role as TwinSide, at: c.filmedAt ?? i, script: c.script ?? null, ...(c.look?.length ? { look: c.look } : {}) }))
  return pairTakes(takes)
}
