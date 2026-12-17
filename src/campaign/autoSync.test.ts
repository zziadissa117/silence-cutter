// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { LipSync } from './lipSync'

const measured = vi.hoisted(() => ({ next: null as LipSync | null, calls: 0, reports: [] as { kind: string; phase?: string; message: string }[] }))
vi.mock('./lipSync', async (original) => ({
  ...(await original<typeof import('./lipSync')>()),
  measureLipSync: vi.fn(async () => {
    measured.calls++
    if (!measured.next) throw new Error('the face reader couldn\'t start')
    return measured.next
  }),
}))
vi.mock('../report', () => ({ report: (r: { kind: string; phase?: string; message: string }) => void measured.reports.push(r) }))

const { autoPictureLag, filmedByCamera, needsSyncCheck, orderPictureLag, pictureLagFor, recordedInCutter, syncCheckDue } = await import('./autoSync')
const { judge } = await import('./lipSync')

beforeEach(() => {
  measured.next = null
  measured.calls = 0
  measured.reports = []
})

/** A read, judged by the real rule. */
function read(lag: number, score: number, atZero: number, pieceLags: number[] = [lag, lag, lag]): LipSync {
  const m = { lag, score, atZero, seen: 1, pieces: pieceLags.map((l) => ({ lag: l, score, atZero })) }
  return { ...m, ...judge(m) }
}
/** Not a video: its tags can't be read, so it counts as saved from an app. */
const saved = new Blob(['no Camera-app tags in here'])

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

describe('the automatic check moves the picture only when sure', () => {
  it('a steady delay every stretch agrees on: moved, and the report says so', async () => {
    measured.next = read(0.32, 0.6, 0.3)
    expect(await autoPictureLag(saved, 'a028.mov')).toBe(0.32)
    expect(measured.reports).toHaveLength(1)
    expect(measured.reports[0].phase).toBe('lip sync')
    expect(measured.reports[0].message).toBe(
      'a028.mov (saved from an app): picture behind the voice by 320 ms · fit 0.60 (0.30 as filmed, 0.30 in sync) · face seen 100% · each stretch: +320 ms 0.60, +320 ms 0.60, +320 ms 0.60 · moved 320 ms',
    )
  })

  it("a guess: left as filmed, and the report says which rule held it back", async () => {
    // Emile's 6d71a1 (2026-12-15), moved -330 ms on a fit of 0.25.
    measured.next = read(-0.33, 0.25, 0.21, [-0.33, 0.12, -0.7])
    expect(await autoPictureLag(saved, '6d71a1.mov')).toBe(0)
    expect(measured.reports[0].message).toMatch(
      /^6d71a1\.mov \(saved from an app\): picture ahead of the voice by 330 ms .* each stretch: -330 ms 0\.25, \+120 ms 0\.25, -700 ms 0\.25 · left as filmed - fit 0\.25 \(needs 0\.40\); only 0\.04 better than in sync \(needs 0\.08\); 1 of 3 stretches agree \(needs 3\)$/,
    )
  })

  it("the lips' natural lead: in sync, left as filmed", async () => {
    // Emile's 9a7c5d (2026-12-17), moved -90 ms.
    measured.next = read(-0.09, 0.5, 0.42)
    expect(await autoPictureLag(saved, '9a7c5d.mov')).toBe(0)
    expect(measured.reports[0].message).toContain("left as filmed - in sync: within the lips' natural lead (-180..+70 ms)")
  })

  it("a recording it can't read: left as filmed, never thrown", async () => {
    expect(await autoPictureLag(saved, 'x.mov')).toBe(0)
    expect(measured.reports[0]).toMatchObject({ kind: 'fallback', phase: 'lip sync' })
  })

  it("the Cutter's own camera: never read", async () => {
    measured.next = read(0.32, 0.6, 0.3)
    expect(await autoPictureLag(saved, 'REC 2026-12-04 10-11-12.mp4')).toBe(0)
    expect(measured.calls).toBe(0)
  })
})

describe('a shift once decided is never checked again on top', () => {
  it("Fix sync's answer - a new shift, or 0 as filmed - is what the video is made with", async () => {
    const check = vi.fn(async () => -0.33)
    expect(await pictureLagFor(0, saved, 'a.mov', check)).toBe(0)
    expect(await pictureLagFor(-0.12, saved, 'a.mov', check)).toBe(-0.12)
    expect(check).not.toHaveBeenCalled()
    expect(await pictureLagFor(undefined, saved, 'a.mov', check)).toBe(-0.33)
    expect(check).toHaveBeenCalledTimes(1)
  })

  it("the phone's make step checks only a video never decided", () => {
    expect(syncCheckDue({ day: {} })).toBe(true)
    expect(syncCheckDue({ day: { pictureLag: 0 } })).toBe(false)
    expect(syncCheckDue({ day: { pictureLag: -0.32 } })).toBe(false)
    expect(syncCheckDue({ day: {}, raw: true })).toBe(false)
    expect(syncCheckDue({})).toBe(false)
  })
})

describe('his Cutter server is told which recordings are never checked', () => {
  it.skipIf(!hasFfmpeg)("a Camera-app recording goes as filmed: his server's readable copy has lost the Camera tags", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-'))
    const path = join(dir, 'IMG_2256.mov')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x284:rate=30', '-t', '0.5', '-c:v', 'libx264', '-metadata', 'com.apple.quicktime.make=Apple', '-metadata', 'com.apple.quicktime.model=iPhone 16 Pro', '-movflags', 'use_metadata_tags', path])
    // The copy server/main.mjs `readable` makes of an HEVC or HDR recording for
    // its Chrome (the same output options): the Camera app's tags don't come along.
    const copy = join(dir, 'IMG_2256.mov.h264.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path, '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-fps_mode', 'passthrough', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', copy])
    const camera = new Blob([readFileSync(path)])
    expect(await needsSyncCheck(camera, 'IMG_2256.mov')).toBe(false)
    expect(await needsSyncCheck(new Blob([readFileSync(copy)]), 'IMG_2256.mov')).toBe(true)
    // So the phone, which has it as filmed, decides: 0 - never checked there.
    expect(await orderPictureLag(undefined, camera, 'IMG_2256.mov')).toBe(0)
  })

  it('a decided shift goes as decided; one saved from an app is left to the check there', async () => {
    expect(await orderPictureLag(-0.32, saved, 'a028.mov')).toBe(-0.32)
    expect(await orderPictureLag(0, saved, 'a028.mov')).toBe(0)
    expect(await orderPictureLag(undefined, saved, 'a028.mov')).toBeUndefined()
    // The Cutter's own camera: never checked, wherever it is made.
    expect(await orderPictureLag(undefined, saved, 'REC 2026-12-04 10-11-12.mp4')).toBe(0)
    // The recording not on the phone: the server decides as before.
    expect(await orderPictureLag(undefined, null, 'IMG_2256.mov')).toBeUndefined()
  })
})
