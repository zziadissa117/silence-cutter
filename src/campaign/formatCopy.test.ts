import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank } from './batch'
import { copySteps, separate, sharedWith, type CopyFile } from './formatCopy'

const file = (id: string, formats: string[]): BankFile => ({ id, name: `${id}.mp4`, type: 'video/mp4', size: 1, formats })
const copy: CopyFile = async (f) => ({ ...f, id: `${f.id}-copy` })
const bank = (): BatchBank => ({
  ...emptyBank('c', 'a'),
  formats: [
    { id: 'main', kind: 'talking', name: 'Main' },
    { id: 'new', kind: 'talking', name: 'New' },
  ],
  steps: [
    {
      id: 's1',
      name: 'Open the app',
      formats: ['main'],
      files: [file('clip1', ['main']), file('clip2', ['main'])],
      script: 'Open it',
      overlays: [{ id: 'o1', file: { id: 'pic', name: 'p.png', type: 'image/png', size: 1 }, place: { x: 0.5, y: 0.5, width: 0.4 } }],
    },
  ],
})

describe("a format's steps copied for another format", () => {
  it('copies the steps only - their words, script and pictures - never the videos', async () => {
    const out = await copySteps(bank(), 'main', 'new', copy)
    const mine = out.steps!.filter((s) => s.formats?.includes('new'))
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ name: 'Open the app', script: 'Open it', files: [], formats: ['new'] })
    expect(mine[0].id).not.toBe('s1')
    expect(mine[0].overlays![0].file.id).toBe('pic-copy')
    // The main format keeps its step and both videos, untouched.
    expect(out.steps!.find((s) => s.id === 's1')).toEqual(bank().steps![0])
    expect(sharedWith(out, 'new').steps).toBe(0)
  })

  it('a format still on the same steps as another gets its own, the other keeps its videos', async () => {
    const linked: BatchBank = { ...bank(), steps: bank().steps!.map((s) => ({ ...s, formats: ['main', 'new'] })), products: [file('p', ['main', 'new'])] }
    expect(sharedWith(linked, 'new')).toEqual({ steps: 1, products: 1, others: ['main'] })
    const out = await separate(linked, 'new', copy)
    expect(sharedWith(out, 'new').steps + sharedWith(out, 'new').products).toBe(0)
    expect(out.steps!.find((s) => s.id === 's1')).toMatchObject({ formats: ['main'], files: linked.steps![0].files })
    expect(out.steps!.find((s) => s.formats?.includes('new'))?.files).toEqual([])
    expect(out.products[0].formats).toEqual(['main'])
  })
})
