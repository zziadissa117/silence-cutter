import { describe, expect, it } from 'vitest'

import { emptyBank, type BankFile, type BatchBank } from './batch'
import { blobKeys, filesOfPack, packBank, shareSize, songsOfBank, withBlobs, withoutBlobs } from './batchShare'

const file = (id: string, extra: Partial<BankFile> = {}): BankFile => ({ id, name: `${id}.mp4`, type: 'video/mp4', size: 1, ...extra })

const bank = (): BatchBank => ({
  ...emptyBank('fairside', 'a1'),
  formats: [
    { id: 'r', kind: 'reaction', name: 'Reaction' },
    { id: 't', kind: 'talking', name: 'Talking' },
  ],
  reactions: [file('me1', { formats: ['r'] }), file('me2', { formats: ['t'], talks: true })],
  products: [file('prod1', { formats: ['r'] }), file('kept', { formats: ['r'], source: { recording: 'x' } as never }), file('checkedClip', { formats: ['r'], checked: true })],
  steps: [
    { id: 's1', name: 'Open the app', files: [file('step1', { formats: ['r'] }), file('mydrop', { formats: ['r', 't'], edited: true }), file('mine2', { formats: ['t'] })], formats: ['r', 't'], overlays: [{ id: 'o', file: file('pic', { type: 'image/png' }), place: { x: 0.5, y: 0.5, width: 0.4 } } as never] },
    { id: 's2', name: 'Say why', files: [file('mytalk', { formats: ['t'] })], formats: ['t'], script: 'Here is why', heard: ['here is why'] },
  ],
  music: [file('song', { type: 'audio/mpeg', fp: 'fp-song', formats: ['r'] })],
  beatDrops: { song: 12.5 },
  headlines: ['POV: rent paid'],
  used: { me1: 3 },
  made: ['x'],
  filled: { '2026-11-28': 4 },
  running: true,
  where: 'server',
})

describe('a batch shared with students', () => {
  it('goes without his clips, his progress, and stopped', () => {
    const packed = packBank(bank())
    expect(packed.reactions).toEqual([])
    expect(packed.products.map((p) => p.id)).toEqual(['prod1'])
    // A talking head's step: its words and script stay, his clips go.
    expect(packed.steps?.find((s) => s.id === 's2')).toMatchObject({ name: 'Say why', files: [], script: 'Here is why' })
    expect(packed.steps?.find((s) => s.id === 's1')?.files.map((f) => f.id)).toEqual(['step1'])
    expect(packed.running).toBe(false)
    expect(packed.used).toEqual({})
    expect(packed.made).toBeUndefined()
    expect(packed.filled).toBeUndefined()
    expect(packed.where).toBeUndefined()
    expect(packed.headlines).toEqual(['POV: rent paid'])
    // Only product clips: not his drop-ins, not a clip only talking heads use, no songs as files.
    expect(filesOfPack(packed).map((f) => f.id).sort()).toEqual(['pic', 'prod1', 'step1'])
    expect(packed.music).toEqual([])
    expect(songsOfBank(bank())).toEqual([{ name: 'song.mp4', fp: 'fp-song', formats: ['r'], drop: 12.5 }])
    expect(shareSize(bank())).toEqual({ clips: 2, bytes: 2 })
    // Every format goes, by its name.
    expect(packed.formats?.map((f) => f.name)).toEqual(['Reaction', 'Talking'])
  })

  it('carries the campaign\'s pictures as files and puts them back', () => {
    const logo = new Blob(['logo'], { type: 'image/png' })
    const { value, blobs } = withoutBlobs({ name: 'Fairside', logo, angles: [{ music: { audio: new Blob(['a'], { type: 'audio/mpeg' }) } }] })
    expect([...blobKeys(value)].sort()).toEqual(['c0', 'c1'])
    const back = withBlobs(JSON.parse(JSON.stringify(value)), blobs) as { name: string; logo: Blob }
    expect(back.name).toBe('Fairside')
    expect(back.logo).toBe(logo)
  })
})
