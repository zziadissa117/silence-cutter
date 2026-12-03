// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { filmedByCamera, needsSyncCheck, recordedInCutter } from './autoSync'

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

describe('which recordings get their sync checked by themselves', () => {
  it('a Camera-app video by its Apple tags; TikTok saves have none', () => {
    expect(filmedByCamera({ 'com.apple.quicktime.make': 'Apple', 'com.apple.quicktime.model': 'iPhone 16 Pro' })).toBe(true)
    expect(filmedByCamera({ encoder: 'Lavf' })).toBe(false)
    expect(filmedByCamera(undefined)).toBe(false)
  })

  it("never the Cutter's own camera", () => {
    expect(recordedInCutter('REC 2026-12-04 10-11-12.mp4')).toBe(true)
    expect(recordedInCutter('a028a87f9bfb492fbb909da5da72e5ed.mov')).toBe(false)
  })

  it.skipIf(!hasFfmpeg)('reads the tags off real files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-'))
    const make = (name: string, tags: string[]) => {
      const path = join(dir, name)
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=30', '-t', '0.5', '-c:v', 'libx264', ...tags, path])
      return new Blob([readFileSync(path)])
    }
    const camera = make('cam.mov', ['-metadata', 'com.apple.quicktime.make=Apple', '-metadata', 'com.apple.quicktime.model=iPhone 16 Pro', '-movflags', 'use_metadata_tags'])
    const saved = make('tiktok.mov', ['-map_metadata', '-1'])
    expect(await needsSyncCheck(camera, 'IMG_2256.mov')).toBe(false)
    expect(await needsSyncCheck(saved, 'a028.mov')).toBe(true)
  })
})
