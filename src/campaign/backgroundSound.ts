// A background sound under a batch video - an AC hum, rain, room tone -
// kept low (his report, 2026-12-17: "I put in a background, like AC-type
// sound, and it's just way too loud ... you can do it automatically first.
// If I don't like it, I can maybe do it manually ... only this specific
// format").
//
// Every song is brought to the same loudness (montageRender.soloMusicGain):
// right for a song, but a quiet steady hum is lifted to a song's level and
// fills every gap. A sound that barely changes - no beat, no sections - is
// told apart by how little its loudness moves, and set BACKGROUND_DB lower.
// His own level for a format (BatchFormat.musicDb) always wins.

/** How much lower a steady background sound sits than a song would. */
export const BACKGROUND_DB = -12

/** Loudness looked at in windows this short: a song's every drum hit and
 *  gap shows - even a loud, squashed master swings - a hum's doesn't. */
const WINDOW_SEC = 0.05
/** A song moves more than this (dB, between its quiet and loud windows); a hum less. */
const STEADY_SPREAD_DB = 6

/** Whether a track barely changes in loudness: a background sound, not a song. */
export function isSteadySound(channels: readonly Float32Array[], rate: number): boolean {
  const plane = channels[0]
  if (!plane || plane.length < rate * 2) return false
  const step = Math.max(1, Math.round(rate * WINDOW_SEC))
  const levels: number[] = []
  for (let at = 0; at + step <= plane.length; at += step) {
    let sum = 0
    for (let k = at; k < at + step; k++) sum += plane[k] * plane[k]
    const rms = Math.sqrt(sum / step)
    if (rms > 1e-5) levels.push(20 * Math.log10(rms))
  }
  if (levels.length < 4) return false
  levels.sort((a, b) => a - b)
  const at = (q: number) => levels[Math.min(levels.length - 1, Math.floor(q * levels.length))]
  return at(0.9) - at(0.1) < STEADY_SPREAD_DB
}

/** The music's gain on top of its usual one: his level for the format when
 *  he set one (dB), else lower for a steady background sound, else as is. */
export function musicVolume(channels: readonly Float32Array[], rate: number, setDb?: number | null): number {
  if (typeof setDb === 'number' && Number.isFinite(setDb)) return 10 ** (setDb / 20)
  return isSteadySound(channels, rate) ? 10 ** (BACKGROUND_DB / 20) : 1
}
