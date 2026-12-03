// Two of you (twin.ts): each take he drops in read once - which side he
// stands on (his face across the frame), what he says (heard once, kept on
// the clip so his Cutter server has it too), which of his scripts it is
// (its words given the script's spelling), when it was filmed, a tiny
// picture of the room, and - saved from an app - its sync (autoSync.ts).
// Then the format's pairs are worked out again (twin.pairTakes).

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny'

import { autoPictureLag } from './autoSync'
import type { BankFile, BatchFormat } from './batch'
import { fitToScript } from './captionScript'
import { filmingOf } from './filming'
import { openLandmarker } from './lipSync'
import { dropSettings } from './prepareDrop'
import { talkWords } from './talkCaptions'
import { pairTakes, scriptOf, sideOf, type Pairing, type TwinSide } from './twin'

/** The tiny picture's size. */
const LOOK_W = 8
const LOOK_H = 14

/** Where his face is across the frame (0-1) on a few frames, and a tiny grey
 *  picture of the middle one. */
export async function faceAndLook(file: Blob): Promise<{ x: number | null; look: number[] }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const landmarker = await openLandmarker()
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) return { x: null, look: [] }
    const length = await input.computeDuration()
    const sink = new CanvasSink(video, { width: 180, poolSize: 1 })
    const xs: number[] = []
    let look: number[] = []
    for (const [i, share] of [0.25, 0.5, 0.75].entries()) {
      const frame = await sink.getCanvas(length * share)
      if (!frame) continue
      const canvas = frame.canvas as OffscreenCanvas | HTMLCanvasElement
      const faces = landmarker.detectForVideo(canvas as TexImageSource, Math.round(length * share * 1000) + i).faceLandmarks
      const face = faces[0]
      if (face?.length) xs.push(face.reduce((s, p) => s + p.x, 0) / face.length)
      if (i === 1) {
        const small = new OffscreenCanvas(LOOK_W, LOOK_H)
        const sctx = small.getContext('2d', { willReadFrequently: true })!
        sctx.drawImage(canvas as CanvasImageSource, 0, 0, LOOK_W, LOOK_H)
        const data = sctx.getImageData(0, 0, LOOK_W, LOOK_H).data
        look = []
        for (let k = 0; k < data.length; k += 4) look.push(Math.round(0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2]))
      }
    }
    return { x: xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null, look }
  } finally {
    landmarker.close()
    input.dispose()
  }
}

/** What a dropped take is, kept on its BankFile. */
export async function readTake(
  clip: BankFile,
  file: Blob,
  { names, scripts, onStep }: { names: string[]; scripts: readonly string[]; onStep?: (what: string) => void },
): Promise<Partial<BankFile>> {
  onStep?.('seeing which side you are on')
  const filming = await filmingOf(file).catch(() => null)
  const { x, look } = await faceAndLook(file).catch(() => ({ x: null, look: [] as number[] }))
  onStep?.('listening')
  const heard = await talkWords(clip, file, { settings: dropSettings().settings, names })
  const script = scriptOf(heard, scripts)
  const captions = script !== null ? fitToScript(heard, scripts[script]).words : heard
  onStep?.('checking the sync')
  const pictureLag = await autoPictureLag(file, clip.name)
  return {
    ...(x !== null ? { role: sideOf(x) } : {}),
    filmedAt: filming?.filmedAt ?? (file instanceof File ? file.lastModified : Date.now()),
    look,
    script,
    captions,
    ...(pictureLag ? { pictureLag } : {}),
  }
}

/** A format's takes paired again, from its clips as they are now. */
export function pairsOf(format: BatchFormat, clips: readonly BankFile[]): Pairing {
  const takes = clips
    .filter((c) => c.formats?.includes(format.id) && (c.role === 'left' || c.role === 'right'))
    .map((c, i) => ({ id: c.id, side: c.role as TwinSide, at: c.filmedAt ?? i, script: c.script ?? null, ...(c.look?.length ? { look: c.look } : {}) }))
  return pairTakes(takes)
}
