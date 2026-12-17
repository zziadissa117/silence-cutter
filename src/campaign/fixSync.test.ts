import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { LagFit, LipSync } from './lipSync'

const measured = vi.hoisted(() => ({ next: null as LipSync | null, calls: [] as unknown[] }))
vi.mock('./lipSync', async (original) => ({
  ...(await original<typeof import('./lipSync')>()),
  measureLipSync: vi.fn(async (_file: Blob, options: unknown) => {
    measured.calls.push(options)
    if (!measured.next) throw new Error("this phone can't read the recording's picture")
    return measured.next
  }),
}))

const { fixSyncFor, SAME_SHIFT } = await import('./fixSync')
const { judge } = await import('./lipSync')

/** A read of the recording, judged by the real rule. */
function read(lag: number, score: number, atZero: number, pieceLags: number[] = [lag, lag, lag], inLead = atZero): LipSync {
  const pieces: LagFit[] = pieceLags.map((l) => ({ lag: l, score, atZero }))
  const m = { lag, score, atZero, inLead, seen: 1, pieces }
  return { ...m, ...judge(m) }
}
const recording = new Blob(['not looked at: measureLipSync is mocked'])

beforeEach(() => {
  measured.next = null
  measured.calls = []
})

describe('Fix sync decides against the shift the video has now', () => {
  it('reads harder than the automatic check', async () => {
    measured.next = read(-0.33, 0.6, 0.3)
    await fixSyncFor(recording, undefined)
    expect(measured.calls).toEqual([{ harder: true, onProgress: undefined }])
  })

  it('sure, and a different shift: made again with the new one', async () => {
    measured.next = read(-0.33, 0.6, 0.3)
    const first = await fixSyncFor(recording, undefined)
    expect(first.remake).toBe(-0.33)
    expect(first.keep).toBe(-0.33)
    expect(first.notice).toBe('Your voice is 330 ms behind your lips in the recording. Making it again in sync - it replaces this post in Posts.')
    expect(first.report).toMatch(/^fix sync \(made as filmed\): picture ahead of the voice by 330 ms .* made again moved -330 ms$/)
    // A video moved by another amount before (by 40 ms or more): moved again.
    measured.next = read(0.32, 0.6, 0.3)
    expect((await fixSyncFor(recording, 0.25)).remake).toBe(0.32)
    expect((await fixSyncFor(recording, -0.33)).remake).toBe(0.32)
  })

  it('sure, and the same shift: says so and makes nothing again', async () => {
    measured.next = read(-0.33, 0.6, 0.3)
    for (const now of [-0.33, -0.3, -0.36]) {
      const answer = await fixSyncFor(recording, now)
      expect(answer.remake).toBeNull()
      expect(answer.keep).toBe(now)
      expect(answer.notice).toContain('already in sync as far as the Cutter can read your lips')
    }
    expect((await fixSyncFor(recording, -0.33 + SAME_SHIFT)).remake).toBe(-0.33)
    // In sync as filmed and never moved: the same - nothing made again.
    measured.next = read(-0.04, 0.6, 0.58)
    for (const now of [undefined, 0]) {
      const answer = await fixSyncFor(recording, now)
      expect(answer.remake).toBeNull()
      expect(answer.keep).toBe(0)
      expect(answer.notice).toBe('Your lips and voice are already together in this video as far as the Cutter can read them, so it stays as it is.')
    }
  })

  it('not sure, while the video has a shift: the guess is taken off, made again as filmed', async () => {
    // Emile's efb059 (2026-12-17): moved -320 ms on a weak read; Fix sync read
    // the same -320 ms twice and made the same video again.
    measured.next = read(-0.32, 0.31, 0.19)
    const answer = await fixSyncFor(recording, -0.32)
    expect(answer.remake).toBe(0)
    expect(answer.keep).toBe(0)
    expect(answer.notice).toBe(
      "The Cutter can't read your lips clearly enough to be sure, so it takes off the 320 ms it had moved the picture by (a guess) and makes the video again as filmed - it replaces this post in Posts.",
    )
    expect(answer.report).toMatch(/^fix sync \(made with the picture moved -320 ms\): .* made again as filmed, the -320 ms shift taken off - fit 0\.31 \(needs 0\.40\)$/)
    // Stretches that don't agree: not sure either.
    measured.next = read(-0.43, 0.6, 0.3, [-0.43, -0.1, 0.25])
    expect((await fixSyncFor(recording, -0.43)).remake).toBe(0)
  })

  it('in sync as filmed, while the video has a shift: taken off, made again as filmed', async () => {
    measured.next = read(-0.05, 0.55, 0.53)
    const answer = await fixSyncFor(recording, -0.09)
    expect(answer.remake).toBe(0)
    expect(answer.notice).toBe('Your recording is in sync as filmed - the 90 ms the Cutter had moved its picture by was a wrong guess. Making it again as filmed - it replaces this post in Posts.')
  })

  it('not sure and no shift: stays as it is', async () => {
    measured.next = read(-0.5, 0.25, 0.05)
    for (const now of [undefined, 0]) {
      const answer = await fixSyncFor(recording, now)
      expect(answer.remake).toBeNull()
      expect(answer.keep).toBe(0)
      expect(answer.notice).toBe("Couldn't read your lips clearly enough to tell, so the video stays as it is.")
      expect(answer.report).toContain('left as filmed - fit 0.25 (needs 0.40)')
    }
  })

  it('an old guess an echo made - beating as filmed, not in sync - is taken off', async () => {
    // Every stretch agreeing on -320 ms, a fit of 0.6 - but 0.55 in sync, within
    // the lips' natural lead: the echo's side peak (lipSync.test.ts), held now.
    measured.next = read(-0.32, 0.6, 0.38, [-0.32, -0.31, -0.33], 0.55)
    expect(measured.next.verdict).toBe('unsure')
    const answer = await fixSyncFor(recording, -0.32)
    expect(answer.remake).toBe(0)
    expect(answer.report).toContain('only 0.05 better than in sync (needs 0.08)')
  })

  it('tapped again, it settles: the second tap reads the shift the first one made, and makes nothing', async () => {
    const twice = async (m: LipSync, now: number | undefined) => {
      measured.next = m
      const first = await fixSyncFor(recording, now)
      // What the first tap left on the video (day.pictureLag): its new shift, or what it kept.
      const second = await fixSyncFor(recording, first.remake ?? first.keep)
      return { first, second }
    }
    // Sure: moved once, then "already in sync".
    let { first, second } = await twice(read(-0.33, 0.6, 0.3), undefined)
    expect([first.remake, second.remake, second.keep]).toEqual([-0.33, null, -0.33])
    expect(second.notice).toContain('already in sync')
    // A guess taken off, then left as filmed.
    ;({ first, second } = await twice(read(-0.32, 0.31, 0.19), -0.32))
    expect([first.remake, second.remake, second.keep]).toEqual([0, null, 0])
    // In sync, never moved: nothing either time.
    ;({ first, second } = await twice(read(-0.05, 0.55, 0.53), undefined))
    expect([first.remake, first.keep, second.remake]).toEqual([null, 0, null])
  })

  it("can't read the recording: throws, nothing decided", async () => {
    await expect(fixSyncFor(recording, -0.32)).rejects.toThrow("can't read the recording's picture")
  })
})
