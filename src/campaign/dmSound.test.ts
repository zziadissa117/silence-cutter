import { describe, expect, it } from 'vitest'

import { dmSoundOn } from './dmHook'

describe("a DM recording's own sound (his ask, 2026-12-17: mute or unmute each at will)", () => {
  it('is the kind\'s usual until he picks: the hook, the chat and the screen recording heard', () => {
    expect(dmSoundOn({}, 'reactions')).toBe(true) // him typing at the laptop
    expect(dmSoundOn({ role: 'chat' }, 'products')).toBe(true)
    expect(dmSoundOn({}, 'products')).toBe(true) // the screen recording
  })
  it('and his takes under the recording and the end clip muted', () => {
    for (const role of ['face', 'type', 'chill', 'end']) expect(dmSoundOn({ role }, 'reactions')).toBe(false)
  })
  it('follows his pick either way', () => {
    expect(dmSoundOn({ sound: false }, 'reactions')).toBe(false)
    expect(dmSoundOn({ role: 'chat', sound: false }, 'products')).toBe(false)
    expect(dmSoundOn({ role: 'chill', sound: true }, 'reactions')).toBe(true)
    expect(dmSoundOn({ role: 'end', sound: true }, 'reactions')).toBe(true)
  })
})
