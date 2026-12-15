// The edit screen's video, asked to load once its source is set: iOS Safari
// (a real iPhone 17, iOS 26, 2026-12-15) left it unloaded - readyState 1, a
// seek that never ended - so the preview was black until Play, an old frame
// after it, and scrubbing showed nothing.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// No frames or drawn Play here - only the video element is under test.
vi.mock('./filmstrip', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useFilmstrip: () => ({ step: 1, frames: [] }),
}))

import { CutsEditor } from './CutsEditor'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

it('asks its video to load once, as soon as its source is set', async () => {
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  const { PreviewPlayer } = await import('./previewPlayer')
  vi.spyOn(PreviewPlayer, 'open').mockReturnValue(new Promise(() => {}))
  if (!URL.createObjectURL) (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => ''
  if (!URL.revokeObjectURL) (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {}
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:take')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const file = new File(['x'], 'take.mov', { type: 'video/quicktime' })
  await act(async () =>
    root.render(<CutsEditor name="take.mov" file={file} duration={10} initial={[{ start: 0, end: 10 }]} words={[]} onDone={() => {}} onCancel={() => {}} />),
  )
  await act(async () => {})
  const video = host.querySelector('video')
  expect(video?.getAttribute('src')).toBe('blob:take')
  expect(load).toHaveBeenCalledTimes(1)
})
