import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank } from './batch'
import { filesOfPack, packFormat, shareSize, stepsOnly, versionsOf, type FormatPack } from './batchShare'
import { formatsFrom } from '../../supabase/functions/cutter/shares'

const file = (id: string, extra: Partial<BankFile> = {}): BankFile => ({ id, name: `${id}.mp4`, type: 'video/mp4', size: 1, ...extra })

const bank = (): BatchBank => ({
  ...emptyBank('fairside', 'a1'),
  formats: [
    { id: 'r', kind: 'reaction', name: 'Reaction', paused: true },
    { id: 't', kind: 'talking', name: 'Talking', headlines: ['Mine'] },
  ],
  reactions: [file('me1', { formats: ['r'] }), file('me2', { formats: ['t'], talks: true })],
  products: [file('prod1', { formats: ['r'] }), file('prodT', { formats: ['t'] }), file('kept', { formats: ['r'], source: { recording: 'x' } as never }), file('checkedClip', { formats: ['r'], checked: true })],
  steps: [
    { id: 's1', name: 'Open the app', files: [file('step1', { formats: ['r'] }), file('mydrop', { formats: ['r'], edited: true })], formats: ['r'], overlays: [{ id: 'o', file: file('pic', { type: 'image/png' }), place: { x: 0.5, y: 0.5, width: 0.4 } } as never] },
    { id: 's2', name: 'Say why', files: [file('mytalk', { formats: ['t'] })], formats: ['t'], script: 'Here is why', heard: ['here is why'] },
  ],
  music: [file('song', { type: 'audio/mpeg', fp: 'fp-song', formats: ['r'] }), file('all', { type: 'audio/mpeg' })],
  beatDrops: { song: 12.5 },
  headlines: ['POV: rent paid'],
  used: { me1: 3 },
  running: true,
})

describe('a format shared with everyone', () => {
  it('goes with its steps and rules - none of his videos', () => {
    const b = bank()
    const pack = packFormat(b, b.formats![0], 'Fairside')
    expect(pack.campaignName).toBe('Fairside')
    expect(pack.format.paused).toBeUndefined()
    // The batch's headlines when it has none of its own.
    expect(pack.format.headlines).toEqual(['POV: rent paid'])
    expect(pack.steps.map((s) => s.name)).toEqual(['Open the app'])
    // His ask, 2026-12-07: the product steps only, not his videos.
    expect(pack.products).toEqual([])
    expect(pack.steps[0].files).toEqual([])
    expect(filesOfPack(pack).map((f) => f.id)).toEqual(['pic'])
    expect(shareSize(pack)).toEqual({ clips: 0, bytes: 0 })
    expect(pack.songs).toEqual([{ name: 'song.mp4', fp: 'fp-song', drop: 12.5 }, { name: 'all.mp4' }])
  })

  it("a talking head's steps keep their words and script, not his clips", () => {
    const b = bank()
    const pack = packFormat(b, b.formats![1], 'Fairside')
    expect(pack.format.headlines).toEqual(['Mine'])
    expect(pack.steps).toHaveLength(1)
    expect(pack.steps[0]).toMatchObject({ name: 'Say why', files: [], script: 'Here is why' })
    expect(pack.steps[0].heard).toBeUndefined()
    // A product clip only talking heads use is one of his.
    expect(pack.products).toEqual([])
  })

  it('a format shared before, with his clips, comes in as its steps only', () => {
    const old: FormatPack = {
      campaignName: 'Fairside',
      format: { id: 'r', kind: 'reaction', name: 'Reaction' },
      products: [file('prod1')],
      steps: [{ id: 's1', name: 'Open the app', files: [file('step1'), file('shot', { name: 'shot.png', type: 'image/png' })], overlays: [{ id: 'v', file: file('clipOver'), place: { x: 0.5, y: 0.5, width: 0.4 } } as never, { id: 'p', file: file('pic', { type: 'image/png' }), place: { x: 0.5, y: 0.5, width: 0.4 } } as never] }],
      songs: [],
      look: {},
    }
    const steps = stepsOnly(old)
    expect(steps.products).toEqual([])
    expect(steps.steps[0].name).toBe('Open the app')
    expect(steps.steps[0].files.map((f) => f.id)).toEqual(['shot'])
    expect(steps.steps[0].overlays?.map((o) => o.id)).toEqual(['p'])
  })

  it('knows a copy made before he shared it again with changes', () => {
    const pack = { format: { id: 'r', kind: 'reaction', name: 'R', sharedAs: 'share-2', sharedBefore: ['share-1'] } } as unknown as FormatPack
    const v = versionsOf({ id: 'share-3', pack })
    expect(v.current).toBe('share-3')
    expect([...v.older].sort()).toEqual(['share-1', 'share-2'])
    // His share as first made: no older one.
    expect([...versionsOf({ id: 'share-1', pack: { format: { id: 'r', kind: 'reaction', name: 'R' } } as unknown as FormatPack }).older]).toEqual([])
  })

  it('the server lists them newest first, a broken row left out', () => {
    const rows = [
      { key: 'sharedformat:aaaaaaaa', value: JSON.stringify({ from: 'ziad', at: '2026-11-01T00:00:00Z', pack: { a: 1 } }) },
      { key: 'sharedformat:bbbbbbbb', value: JSON.stringify({ from: 'ziad', at: '2026-11-20T00:00:00Z', pack: { b: 1 } }) },
      { key: 'sharedformat:cccccccc', value: 'not json' },
    ]
    expect(formatsFrom(rows).map((f) => f.id)).toEqual(['bbbbbbbb', 'aaaaaaaa'])
  })
})
