import { describe, expect, it } from 'vitest'

import { BACKGROUND_DB, isSteadySound, musicVolume } from './backgroundSound'

const RATE = 8000
const seconds = 8
/** A hum with a little noise in it: the AC. */
const hum = () => [Float32Array.from({ length: RATE * seconds }, (_, i) => 0.05 * Math.sin(i / 7) + 0.01 * (((i * 7919) % 97) / 97 - 0.5))]
/** A beat: loud for a quarter of each half second, quiet the rest - a song. */
const beat = () => [Float32Array.from({ length: RATE * seconds }, (_, i) => ((i % (RATE / 2)) < RATE / 8 ? 0.5 : 0.02) * Math.sin(i / 5))]
/** A song with a quiet verse and a loud chorus, each a couple of seconds. */
const sections = () => [Float32Array.from({ length: RATE * seconds }, (_, i) => (Math.floor(i / (RATE * 2)) % 2 ? 0.4 : 0.04) * Math.sin(i / 5))]

describe('a steady background sound under a batch video (his report, 2026-12-17: an AC sound way too loud)', () => {
  it('is told apart from a song', () => {
    expect(isSteadySound(hum(), RATE)).toBe(true)
    expect(isSteadySound(beat(), RATE)).toBe(false)
    expect(isSteadySound(sections(), RATE)).toBe(false)
  })
  it('is put lower by itself; a song stays as it is', () => {
    expect(musicVolume(hum(), RATE)).toBeCloseTo(10 ** (BACKGROUND_DB / 20))
    expect(musicVolume(beat(), RATE)).toBe(1)
  })
  it('his own level for the format always wins, either way', () => {
    expect(musicVolume(hum(), RATE, 0)).toBe(1)
    expect(musicVolume(beat(), RATE, -20)).toBeCloseTo(0.1)
  })
  it('too short to tell, or silent: left as it is', () => {
    expect(isSteadySound([new Float32Array(RATE)], RATE)).toBe(false)
    expect(isSteadySound([new Float32Array(RATE * 5)], RATE)).toBe(false)
  })
})

describe('a loud, squashed song is still a song', () => {
  it('its drum hits swing in 0.05 s slices even when its loudness hardly moves over seconds', () => {
    // A kick every 0.25 s over a loud steady bed, mastered flat.
    const song = [Float32Array.from({ length: RATE * seconds }, (_, i) => 0.25 * Math.sin(i / 9) + (i % (RATE / 4) < RATE / 40 ? 0.7 : 0) * Math.sin(i / 3))]
    expect(isSteadySound(song, RATE)).toBe(false)
  })
})
