import { describe, expect, it } from 'vitest'

import { backupIds, needsBackup, onlyOnServer } from './tribeBackup'

describe('Trybe backups', () => {
  it('names the three files from the job id, in the letters the server takes', () => {
    expect(backupIds('abc-1')).toEqual({ video: 'tribe-abc-1-video', recording: 'tribe-abc-1-rec', row: 'tribe-abc-1-meta' })
    const ids = backupIds('a:b/c.d')
    expect(ids.row).toBe('tribe-a_b_c_d-meta')
    for (const id of Object.values(backupIds('x'.repeat(200)))) expect(id).toMatch(/^[A-Za-z0-9_-]{1,80}$/)
  })

  it('backs up each new go once', () => {
    expect(needsBackup({ tribe: {} })).toBe(true)
    expect(needsBackup({ tribe: { backedUp: 1 } })).toBe(false)
    expect(needsBackup({ tribe: { backedUp: 1 }, version: 2 })).toBe(true)
    expect(needsBackup({ version: 2 })).toBe(false)
  })

  it('finds the videos only the server has', () => {
    const files = { 'tribe-a-meta': {}, 'tribe-a-video': {}, 'tribe-b-meta': {}, 'tribe-b-rec': {}, 'clip-1': {} }
    expect(onlyOnServer(files, ['a'])).toEqual(['tribe-b-meta'])
    expect(onlyOnServer(files, ['a', 'b'])).toEqual([])
  })
})

describe('overlay backups', () => {
  it('fit the server and belong to one video only', async () => {
    const { overlayBackupId, isOverlayOf } = await import('./tribeBackup')
    const long = 'x'.repeat(200)
    const id = overlayBackupId(long, 'mp-mxcpiutt-aixwb')
    expect(id.length).toBeLessThanOrEqual(80)
    expect(/^[A-Za-z0-9_-]+$/.test(id)).toBe(true)
    expect(overlayBackupId('a', 'p1')).not.toBe(overlayBackupId('a', 'p2'))
    expect(isOverlayOf('abc', overlayBackupId('abc', 'p1'))).toBe(true)
    expect(isOverlayOf('abc', 'tribe-abc-other-video')).toBe(false)
    expect(isOverlayOf('abc', overlayBackupId('abc-o1', 'p1'))).toBe(false)
  })
})
