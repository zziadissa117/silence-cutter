// A picture of the "Claude + X" hook as it will sit on the videos - drawn
// with the same layout the render uses (formulaOverlay.ts), on a dark frame
// the shape of the video. Given `onFit`, he moves it (his ask, 2026-11-29:
// "place them wherever I want, make them higher or lower, change the height
// of things, change the size of things"): drag it anywhere on the frame -
// near the middle it snaps there - and slide its size, the logos', the
// line's and the room between them.

import { useEffect, useRef, useState } from 'react'

import type { BankFile } from './batch'
import { drawFormula, layoutFormula, type FormulaFit } from './formulaOverlay'
import { headlineFontReady } from './headlineFont'
import type { Headline } from './look'
import { snapToMiddle } from './StepTexts'

const WIDTH = 540
const HEIGHT = 960
/** Where it starts when he first moves it: about where it always was. */
const START = { x: 0.5, y: 0.2, scale: 1 }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function FormulaPreview({
  left,
  right,
  line,
  plain = false,
  look,
  load,
  fit = {},
  onFit,
}: {
  left: BankFile | null
  right: BankFile | null
  line: string
  /** A headline under the logos, at the headline's size. */
  plain?: boolean
  look: Headline
  load: (file: BankFile) => Promise<Blob | null>
  fit?: FormulaFit
  /** Moved or resized: what it is now (saved when he lets go). */
  onFit?: (fit: FormulaFit) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // While he drags or slides: drawn at once, saved when he lets go.
  const [live, setLive] = useState<FormulaFit | null>(null)
  const shown = live ?? fit
  const grab = useRef<{ dx: number; dy: number } | null>(null)
  const [guides, setGuides] = useState({ across: false, down: false })

  useEffect(() => {
    let cancelled = false
    const opened: ImageBitmap[] = []
    const image = async (file: BankFile | null) => {
      if (!file) return null
      const blob = await load(file).catch(() => null)
      if (!blob) return null
      const bitmap = await createImageBitmap(blob).catch(() => null)
      if (bitmap) opened.push(bitmap)
      return bitmap
    }
    void (async () => {
      const [l, r] = await Promise.all([image(left), image(right)])
      await headlineFontReady().catch(() => {})
      const ctx = canvas.current?.getContext('2d')
      if (cancelled || !ctx) return
      ctx.fillStyle = '#1b1b1f'
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
      const layout = layoutFormula(ctx, WIDTH, HEIGHT, { left: l, right: r }, line, look, plain, shown)
      drawFormula(ctx, layout, { left: l, right: r })
    })()
    return () => {
      cancelled = true
      for (const bitmap of opened) bitmap.close()
    }
  }, [left, right, line, plain, look, load, shown])

  const picture = (
    <canvas ref={canvas} className="formula-preview" width={WIDTH} height={HEIGHT} aria-label="How the hook looks on the videos" role="img" />
  )
  if (!onFit) return picture

  const place = shown.place ?? START
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const slider = (label: string, value: number, min: number, max: number, set: (n: number) => FormulaFit) => (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={0.05}
        value={value}
        aria-label={label}
        onChange={(e) => setLive(set(Number(e.target.value)))}
        onPointerUp={() => live && onFit(live)}
        onKeyUp={() => live && onFit(live)}
        onBlur={() => {
          if (live) onFit(live)
          setLive(null)
        }}
      />
      <output>{Math.round(value * 100)}%</output>
    </label>
  )

  return (
    <div className="formula-fit">
      <div
        className="formula-fit-screen"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const p = point(e)
          grab.current = { dx: p.x - place.x, dy: p.y - place.y }
        }}
        onPointerMove={(e) => {
          if (!grab.current) return
          const p = point(e)
          const snapped = snapToMiddle(clamp(p.x - grab.current.dx, 0.1, 0.9), clamp(p.y - grab.current.dy, 0.05, 0.95))
          setGuides({ across: snapped.across, down: snapped.down })
          setLive({ ...shown, place: { ...place, x: snapped.x, y: snapped.y } })
        }}
        onPointerUp={() => {
          grab.current = null
          setGuides({ across: false, down: false })
          if (live) onFit(live)
          setLive(null)
        }}
        onPointerCancel={() => {
          grab.current = null
          setLive(null)
        }}
      >
        {picture}
        {guides.across ? <span className="hook-place-guide across" /> : null}
        {guides.down ? <span className="hook-place-guide down" /> : null}
      </div>
      <p className="hint">Drag it anywhere on the screen - it snaps to the middle.</p>
      {slider('Size', place.scale, 0.4, 2, (n) => ({ ...shown, place: { ...place, scale: n } }))}
      {slider('Logos', shown.logoScale ?? 1, 0.4, 2, (n) => ({ ...shown, logoScale: n }))}
      {slider('Text', shown.textScale ?? 1, 0.4, 2, (n) => ({ ...shown, textScale: n }))}
      {slider('Space between', shown.gap ?? 1, 0, 3, (n) => ({ ...shown, gap: n }))}
      {shown.place || shown.logoScale || shown.textScale || shown.gap !== undefined ? (
        <button type="button" className="linkbtn" onClick={() => onFit({})}>
          Back to the usual spot and size
        </button>
      ) : null}
    </div>
  )
}
