import { describe, expect, it, vi } from 'vitest'

import { PreviewPlayer } from './previewPlayer'

/** A pretend AudioContext: what the player asks of the phone's sound. */
function fakeSound() {
  const calls: string[] = []
  const gain = {
    value: 1,
    cancelScheduledValues: (t: number) => calls.push(`cancel ${t}`),
    setValueAtTime: (v: number, t: number) => calls.push(`set ${v} at ${t}`),
    linearRampToValueAtTime: (v: number, t: number) => calls.push(`ramp to ${v} by ${t}`),
  }
  const ctx = {
    currentTime: 10,
    state: 'running',
    suspend: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
  }
  const out = { gain, disconnect: vi.fn() }
  const Made = PreviewPlayer as unknown as new (...args: unknown[]) => PreviewPlayer
  const player = new Made({ dispose: vi.fn() }, {}, null, ctx, out)
  return { player, ctx, calls }
}

describe("Play's sound never clicks (his report, 2026-12-15: a noise on every Play and Pause)", () => {
  it('fades his sound in and out over a few hundredths of a second, from where it is', () => {
    const { player, calls } = fakeSound()
    player.fade(0)
    expect(calls).toEqual(['cancel 10', 'set 1 at 10', 'ramp to 0 by 10.03'])
  })

  it('never switches the phone\'s sound off on Stop', () => {
    const { player, ctx } = fakeSound()
    player.stop()
    player.close()
    expect(ctx.suspend).not.toHaveBeenCalled()
  })
})
