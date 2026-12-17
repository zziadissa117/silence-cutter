import { describe, expect, it } from 'vitest'

import { mouseClick } from './clickSound'
import { blankAngle, withClickSounds, type AngleSound, type Campaign } from './look'
import { synthesize } from './sounds'

describe('the click a picture pops up with (his ask, 2026-12-17)', () => {
  it('is a short real recording, loud enough, at any sample rate', () => {
    const at48 = mouseClick(48000)
    expect(at48.length / 48000).toBeGreaterThan(0.05)
    expect(at48.length / 48000).toBeLessThan(0.3)
    expect(Math.max(...at48.map(Math.abs))).toBeGreaterThan(0.5)
    const at44 = mouseClick(44100)
    expect(at44.length).toBe(Math.round((at48.length * 44100) / 48000))
    expect(synthesize('click', 48000)).toEqual(at48)
  })

  it('takes the old made-up sounds off every angle: the pop becomes the click, the whoosh and the ding go, his files stay', () => {
    const sound = (id: string, source: AngleSound['source']): AngleSound => ({ id, source, trigger: { kind: 'picture' }, volumeDb: -6 })
    const angle = {
      ...blankAngle('a', 'A'),
      sounds: [
        sound('1', { kind: 'built-in', name: 'pop' }),
        sound('2', { kind: 'built-in', name: 'whoosh' }),
        sound('3', { kind: 'built-in', name: 'ding' }),
        sound('4', { kind: 'file', name: 'mine.mp3', audio: new Blob(['x']) }),
      ],
    }
    const campaign = { id: 'c', name: 'C', angles: [angle] } as unknown as Campaign
    const now = withClickSounds(campaign)
    expect(now.angles[0].sounds.map((s) => (s.source.kind === 'built-in' ? s.source.name : s.source.name))).toEqual(['click', 'mine.mp3'])
    // Nothing to change: the very same campaign back.
    expect(withClickSounds(now)).toBe(now)
  })

  it('keeps one click on the pictures, never two at once', () => {
    const sound = (id: string, name: 'pop' | 'click'): AngleSound => ({ id, source: { kind: 'built-in', name }, trigger: { kind: 'picture' }, volumeDb: -6 })
    const campaign = { id: 'c', name: 'C', angles: [{ ...blankAngle('a', 'A'), sounds: [sound('1', 'pop'), sound('2', 'click')] }] } as unknown as Campaign
    expect(withClickSounds(campaign).angles[0].sounds).toHaveLength(1)
  })
})
