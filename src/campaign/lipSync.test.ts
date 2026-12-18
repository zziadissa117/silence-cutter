import { describe, expect, it } from 'vitest'

import { bestLag, inSync, judge, loudness, mouthOpenness, stretchesOf, summary, valueAt, type LagFit, type Series } from './lipSync'

/** A made-up talk: bursts of loudness, the mouth following `late` seconds after. */
function talk(late: number, seconds = 8): { mouth: Series; voice: Series } {
  const level = (t: number) => {
    const syllable = Math.max(0, Math.sin(t * 2 * Math.PI * 3.1)) * (Math.sin(t * 1.7) > -0.3 ? 1 : 0)
    return syllable + 0.15 * Math.sin(t * 17.3)
  }
  const voice: Series = { t: [], v: [] }
  for (let t = 0.005; t < seconds; t += 0.01) {
    voice.t.push(t)
    voice.v.push(Math.max(0, level(t)))
  }
  const mouth: Series = { t: [], v: [] }
  // Frames at an uneven ~29 a second, like TikTok's.
  for (let t = 0, i = 0; t < seconds; i++, t += i % 3 === 0 ? 0.035 : 0.0333) {
    mouth.t.push(t)
    mouth.v.push(0.02 + 0.05 * Math.max(0, level(t - late)))
  }
  return { mouth, voice }
}

/** Seeded, so every run reads the same made-up recordings. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r())
const hann = (x: number) => (x <= 0 || x >= 1 ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * x))

interface Filming {
  seed: number
  seconds: number
  /** The picture this late (s): a real delay. */
  late: number
  /** Landmark jitter, against the mouth's syllable swing: 0.3 clear .. 2.5 barely read. */
  noise: number
  /** Big moments in both - a laugh, a lean in with a louder voice - per
   *  second, the mouth's a random time (up to 0.7 s) off the voice's. */
  events?: number
  /** The lips' natural lead (s): their opening's middle before the sound's. */
  lead?: number
  /** The mouth has nothing to do with this voice. */
  unrelated?: boolean
  /** Everything in it this much bigger (one stretch drowning the others). */
  scale?: number
  /** A room's echo: the voice's loudness trails off this long (s) after
   *  each sound - a phone at arm's length in an ordinary room, 0.05-0.1. */
  echo?: number
}

type Read = { mouth: Series; voice: Series }

/** A made-up recording, as measureLipSync reads it: a speech-like loudness
 *  (syllables in phrases, pauses between), a mouth that follows it with the
 *  lips' natural lead and its own size per vowel, slow head drift, landmark
 *  jitter, big moments, and the picture `late`. */
function filmed(f: Filming): (from: number, to: number) => Read {
  const r = random(f.seed)
  const lead = f.lead ?? 0.04
  const scale = f.scale ?? 1
  const syllables = (): { at: number; dur: number; amp: number; open: number }[] => {
    const out: { at: number; dur: number; amp: number; open: number }[] = []
    for (let t = 0.2 + r() * 0.5; t < f.seconds + 2; t += 0.15 + r() * 0.75) {
      const end = t + 1 + r() * 3.5
      while (t < end) {
        const dur = 0.1 + r() * 0.2
        out.push({ at: t, dur, amp: 0.3 + r() * 0.7, open: r() })
        t += dur + (r() < 0.2 ? 0.03 + r() * 0.09 : 0)
      }
    }
    return out
  }
  const said = syllables()
  const moved = f.unrelated ? syllables() : said
  const near = <T extends { at: number }>(list: T[], t: number, before: number, after: number) => list.filter((s) => s.at > t - before && s.at < t + after)
  const drift = Array.from({ length: 6 }, () => ({ f: 0.05 + r() * 0.75, ph: r() * 2 * Math.PI, a: 0.5 + r() }))
  const moments: { at: number; dur: number; v: number; m: number; off: number }[] = []
  for (let t = 0; f.events && t < f.seconds + 2; ) {
    t += -Math.log(Math.max(1e-9, r())) / f.events
    moments.push({ at: t, dur: 0.5 + r() * 1.5, v: Math.abs(normal(r)) * 1.5, m: Math.abs(normal(r)) * 2.5, off: (r() * 2 - 1) * 0.7 })
  }
  const voiceAt = (t: number) =>
    near(said, t, 0.6, 0.05).reduce((n, s) => n + s.amp * hann((t - s.at) / s.dur), 0) +
    moments.reduce((n, e) => n + e.v * hann((t - e.at) / e.dur), 0) +
    0.02 * Math.abs(normal(r))
  const width = 0.2
  const mouthAt = (t: number) => {
    const s = t - f.late
    const swing = near(moved, s, 0.8, 0.4).reduce((n, y) => n + (0.5 * y.amp + 0.5 * y.open) * hann((s - (y.at - lead - width / 2)) / (y.dur + width)), 0)
    const head = drift.reduce((n, w) => n + w.a * Math.sin(2 * Math.PI * w.f * s + w.ph), 0) / 6
    const event = moments.reduce((n, e) => n + e.m * hann((s - e.at - e.off) / e.dur), 0)
    return 0.03 + 0.04 * (swing + 0.3 * head + event + 0.35 * f.noise * normal(r))
  }
  const frames: number[] = []
  for (let t = 0, i = 0; t < f.seconds; i++, t += i % 3 === 0 ? 0.035 : 0.0333) frames.push(t)
  return (from, to) => {
    const mouth: Series = { t: [], v: [] }
    for (const t of frames.filter((t) => t >= from && t < to)) {
      mouth.t.push(t)
      mouth.v.push(scale * mouthAt(t))
    }
    // The voice as loudness() gives it: a 10 ms grid, smoothed a touch.
    const raw: number[] = []
    for (let t = from; t + 0.01 <= to + 1e-9; t += 0.01) raw.push(scale * Math.max(0, voiceAt(t + 0.005)))
    if (f.echo) {
      // The room answering: each moment's loudness trailing on after it.
      const k = Math.exp(-0.01 / f.echo)
      for (let i = 1, tail = 0; i < raw.length; i++) {
        tail = tail * k + raw[i - 1] * (1 - k)
        raw[i] += 0.8 * tail
      }
    }
    const v = raw.map((_, i) => {
      const around = raw.slice(Math.max(0, i - 2), i + 3)
      return around.reduce((n, x) => n + x, 0) / around.length
    })
    return { mouth, voice: { t: v.map((_, i) => from + (i + 0.5) * 0.01), v } }
  }
}

/** Read as the automatic check (or Fix sync, `harder`) would, and judged. */
function check(f: Filming, harder = false) {
  const read = filmed(f)
  const m = bestLag(stretchesOf(f.seconds, harder).map(([a, b]) => read(a, b)))!
  return { ...m, seen: 1, ...judge({ ...m, seen: 1 }) }
}

const LENGTHS = [12, 20, 26, 45, 75]

describe('lip sync', () => {
  it('finds a picture running late, early, or on time', () => {
    for (const late of [0.32, -0.2, 0]) {
      const found = bestLag([talk(late)])!
      expect(Math.abs(found.lag - late)).toBeLessThan(0.025)
    }
  })

  it('measures the mouth by the face', () => {
    const points = Array.from({ length: 200 }, () => ({ x: 0, y: 0 }))
    points[10] = { x: 0.5, y: 0.2 }
    points[152] = { x: 0.5, y: 0.6 }
    points[13] = { x: 0.5, y: 0.5 }
    points[14] = { x: 0.5, y: 0.54 }
    expect(mouthOpenness(points)).toBeCloseTo(0.1)
    expect(mouthOpenness([])).toBeNull()
  })

  it('reads between frames, never across a gap with no face', () => {
    const s: Series = { t: [0, 0.033, 0.5], v: [0, 1, 0] }
    expect(valueAt(s, 0.0165)).toBeCloseTo(0.5)
    expect(valueAt(s, 0.2)).toBeNull()
    expect(valueAt(s, -1)).toBeNull()
  })

  it('reads a few stretches of a long recording, all of a short one; Fix sync twice as much', () => {
    expect(stretchesOf(20)).toEqual([[0, 20]])
    const long = stretchesOf(63)
    expect(long).toHaveLength(3)
    for (const [a, b] of long) expect(b - a).toBe(8)
    expect(stretchesOf(45, true)).toEqual([[0, 45]])
    const harder = stretchesOf(90, true)
    expect(harder).toHaveLength(6)
    for (const [a, b] of harder) expect(b - a).toBe(8)
  })

  it('gives the voice on a 10 ms grid', () => {
    const rate = 1000
    const mono = new Float32Array(1000).map((_, i) => (i < 500 ? 0 : 0.5))
    const s = loudness(mono, rate, 2)
    expect(s.t[0]).toBeCloseTo(2.005)
    expect(s.v[10]).toBeCloseTo(0)
    expect(s.v[80]).toBeCloseTo(0.5)
  })

  it('reads each stretch on its own too, a recording read whole in three pieces at least', () => {
    const long = bestLag([talk(0.3), talk(0.3), talk(0.3)])!
    expect(long.pieces).toHaveLength(3)
    for (const p of long.pieces) expect(Math.abs(p.lag - 0.3)).toBeLessThan(0.025)
    const whole = (seconds: number) => bestLag([filmed({ seed: 1, seconds, late: 0.3, noise: 0.3 })(0, seconds)])!
    expect(whole(12).pieces).toHaveLength(3)
    expect(whole(26).pieces).toHaveLength(4)
    expect(whole(45).pieces).toHaveLength(7)
  })
})

describe('only sure moves the picture (judge)', () => {
  const agreeing = (lag: number, n = 3): LagFit[] => Array.from({ length: n }, (_, i) => ({ lag: lag + (i - 1) * 0.02, score: 0.5, atZero: 0.3 }))
  const sure = (lag: number, more: Partial<{ score: number; atZero: number; inLead: number; seen: number; pieces: LagFit[] }> = {}) =>
    judge({ lag, score: 0.6, atZero: 0.3, seen: 1, pieces: agreeing(lag), ...more })
  const pieces = (lags: number[]) => lags.map((lag) => ({ lag, score: 0.5, atZero: 0.3 }))

  it('moves a clear, steady shift', () => {
    expect(sure(0.32)).toEqual({ verdict: 'off', held: [] })
    expect(sure(-0.33).verdict).toBe('off')
  })

  it("leaves the lips' natural lead alone, echo and all: -180..+70 ms is in sync", () => {
    for (const lag of [-0.18, -0.15, -0.13, -0.1, -0.07, -0.04, 0, 0.03, 0.07]) {
      expect(inSync(lag)).toBe(true)
      expect(sure(lag).verdict).toBe('in-sync')
    }
    for (const lag of [-0.19, 0.08]) {
      expect(inSync(lag)).toBe(false)
      expect(sure(lag).verdict).toBe('off')
    }
    // In sync but barely read: not sure either way.
    expect(sure(-0.05, { score: 0.3 }).verdict).toBe('unsure')
  })

  it('needs a clearly good fit, clearly better than in sync, and his face seen', () => {
    expect(sure(0.32, { score: 0.39 }).held).toEqual(['fit 0.39 (needs 0.40)'])
    expect(sure(0.32, { score: 0.45, atZero: 0.38 }).held).toEqual(['only 0.07 better than in sync (needs 0.08)'])
    expect(sure(0.32, { seen: 0.5 }).held).toEqual(['face seen on 50% of frames (needs 60%)'])
    expect(sure(0.32, { score: 0.4, atZero: 0.32 }).verdict).toBe('off')
    // In sync is the best within the lips' natural lead, not only no shift:
    // a side peak that beats "as filmed" but not "in sync" is held.
    expect(sure(-0.32, { score: 0.53, atZero: 0.33, inLead: 0.49 }).held).toEqual(['only 0.04 better than in sync (needs 0.08)'])
    expect(sure(-0.32, { score: 0.6, atZero: 0.33, inLead: 0.49 }).verdict).toBe('off')
  })

  it('never shows a number that fell short as the bar it missed', () => {
    expect(sure(0.32, { score: 0.3996 }).held).toEqual(['fit 0.39 (needs 0.40)'])
    expect(sure(0.32, { score: 0.4796, atZero: 0.4 }).held).toEqual(['only 0.07 better than in sync (needs 0.08)'])
    expect(sure(0.32, { seen: 0.596 }).held).toEqual(['face seen on 59% of frames (needs 60%)'])
  })

  it('refuses a shift at or next to the end of the search', () => {
    for (const lag of [-0.8, -0.78, 0.7, 0.66]) {
      const { verdict, held } = sure(lag)
      expect(verdict).toBe('unsure')
      expect(held.join()).toContain('at the end of the search')
    }
    expect(sure(-0.65).verdict).toBe('off')
  })

  it('needs every stretch to agree (all but one of four or more), within 60 ms', () => {
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.12, 0.3]) }).held).toEqual(['1 of 3 stretches agree (needs 3)'])
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.4, -0.5]) }).held).toEqual(['2 of 3 stretches agree (needs 3)'])
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.4, -0.49]) }).verdict).toBe('off')
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.4, -0.48, 0.2]) }).verdict).toBe('off')
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.4, 0.1, 0.2]) }).held).toEqual(['2 of 4 stretches agree (needs 3)'])
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.4, -0.42, -0.44, -0.41, 0.2, 0.3]) }).held).toEqual(['5 of 7 stretches agree (needs 6)'])
    // Two agree by chance too easily: never moved on fewer than three.
    expect(sure(-0.43, { pieces: pieces([-0.43, -0.42]) }).held).toEqual(['2 stretches read - too few to check against each other (needs 3)'])
  })

  it('says every rule that held it back, and each stretch, in the report line', () => {
    const m = { lag: -0.8, score: 0.25, atZero: 0.18, seen: 1, pieces: [{ lag: -0.8, score: 0.3, atZero: 0.2 }, { lag: 0.1, score: 0.2, atZero: 0.1 }, { lag: -0.3, score: 0.22, atZero: 0.2 }] }
    expect(judge(m).held).toEqual([
      'fit 0.25 (needs 0.40)',
      'at the end of the search (-800 ms, looked for up to 800 ms)',
      'only 0.07 better than in sync (needs 0.08)',
      '1 of 3 stretches agree (needs 3)',
    ])
    expect(summary(m)).toBe('picture ahead of the voice by 800 ms · fit 0.25 (0.18 as filmed, 0.18 in sync) · face seen 100% · each stretch: -800 ms 0.30, +100 ms 0.20, -300 ms 0.22')
    expect(summary({ ...m, inLead: 0.22 })).toContain('fit 0.25 (0.18 as filmed, 0.22 in sync)')
  })
})

describe('made-up recordings: never moved on a guess, a real delay still fixed', () => {
  it('leaves a recording filmed in sync as filmed, however poorly its lips read', () => {
    let read = 0
    for (const noise of [0.3, 0.8, 1.5, 2.5]) {
      for (const events of [0, 0.05, 0.12]) {
        for (let seed = 1; seed <= 6; seed++) {
          const seconds = LENGTHS[seed % LENGTHS.length]
          for (const harder of [false, true]) {
            const m = check({ seed: seed * 131 + noise * 17 + events * 1000, seconds, late: 0, noise, events }, harder)
            expect(m.verdict, `noise ${noise} events ${events} seed ${seed} ${seconds} s: ${summary(m)}`).not.toBe('off')
            read++
          }
        }
      }
    }
    expect(read).toBe(144)
    // Heavy (1-2 s alone): a full suite running at once must not time it out.
  }, 60_000)

  it('never moves a picture that has nothing to do with the voice', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const seconds = LENGTHS[seed % LENGTHS.length]
      for (const late of [0, 0.3]) {
        const m = check({ seed: seed * 977, seconds, late, noise: 0.8, unrelated: true })
        expect(m.verdict, summary(m)).not.toBe('off')
      }
    }
  })

  it('keeps a recording whose lips lead its voice a little - the natural lead - as filmed', () => {
    for (const lead of [0.02, 0.06, 0.1, 0.12]) {
      for (let seed = 1; seed <= 4; seed++) {
        const m = check({ seed: seed * 53, seconds: 45, late: 0, noise: 0.3, lead })
        expect(m.verdict, summary(m)).toBe('in-sync')
      }
    }
  })

  it('keeps it in sync in an echoing room too: lips up to 120 ms ahead, the echo leaning the read earlier still', () => {
    // Found by the adversarial test (2026-12-17): these read -140..-200 ms, and
    // with -130 ms as the end of in sync the rule as built moved 17-53 of
    // every 60 of them (lips 80-120 ms ahead) - the picture taken later
    // than filmed, his voice coming before his lips.
    let read = 0
    for (const echo of [0, 0.05, 0.1]) {
      for (const lead of [0.06, 0.08, 0.1, 0.12]) {
        for (const noise of [0.3, 0.8]) {
          for (const seconds of [12, 20, 26, 45, 75]) {
            for (let seed = 1; seed <= 3; seed++) {
              const m = check({ seed: seed * 31 + seconds, seconds, late: 0, noise, lead, echo }, seed === 3)
              expect(m.verdict, `echo ${echo} lead ${lead} noise ${noise} ${seconds} s: ${summary(m)}`).not.toBe('off')
              read++
            }
          }
        }
      }
    }
    expect(read).toBe(360)
    // About 4 s alone - it ran 5.05 s, past the 5 s default, in a full suite (2026-12-18).
  }, 60_000)

  it("never moves a recording filmed in sync to an echo's side peak a syllable early", () => {
    // Also found by the adversarial test: in an echoing room the best fit of a
    // recording filmed in sync can be a syllable early, -290..-450 ms, every
    // stretch agreeing with a fit of 0.5-0.66 - the size of Emile's moves.
    // It beats the fit as filmed (no shift) by more than 0.08, so the rule as
    // built moved it; it doesn't beat the best in sync (within the lips'
    // natural lead) by that much, so now it is held.
    const cases = [
      { echo: 0.05, lead: 0.06, noise: 0.8, seconds: 45, seed: 1 },
      { echo: 0.05, lead: 0.08, noise: 0.8, seconds: 20, seed: 1 },
      { echo: 0.08, lead: 0.04, noise: 0.3, seconds: 26, seed: 8 },
      { echo: 0.08, lead: 0.06, noise: 0.3, seconds: 26, seed: 8 },
      { echo: 0.1, lead: 0.04, noise: 0.3, seconds: 26, seed: 1 },
    ]
    for (const take of cases) {
      const m = check({ ...take, late: 0 })
      const why = `${JSON.stringify(take)}: ${summary(m)}`
      expect(m.lag, why).toBeLessThan(-0.25)
      // Against no shift alone, it would have moved.
      expect(judge({ ...m, inLead: undefined }).verdict, why).toBe('off')
      expect(m.verdict, why).toBe('unsure')
      expect(m.held.join(), why).toContain('better than in sync')
    }
  })

  it("fixes a steady real delay - TikTok's late picture, a voice running late - read clearly", () => {
    for (const late of [0.15, 0.25, -0.25, 0.35, -0.35, 0.5, -0.5]) {
      for (const seconds of [20, 30, 45, 75]) {
        for (const harder of [false, true]) {
          const m = check({ seed: Math.round(late * 1000) + seconds, seconds, late, noise: 0.3 }, harder)
          expect(m.verdict, `${late} s late, ${seconds} s: ${summary(m)} ${m.held.join('; ')}`).toBe('off')
          // Moved by the delay less the lips' natural lead (0.04 here).
          expect(Math.abs(m.lag - (late - 0.04))).toBeLessThanOrEqual(0.03)
        }
      }
    }
  }, 60_000)

  it("leaves a voice running 150 ms late as filmed: it reads inside the lips' natural lead", () => {
    // The price of never moving a recording filmed in sync: a voice 150 ms
    // late reads -190 ms, as one filmed in sync with the lips well ahead in
    // an echoing room does. From about 250 ms late it is fixed (above).
    for (const seconds of [20, 30, 45, 75]) {
      const m = check({ seed: -150 + seconds, seconds, late: -0.15, noise: 0.3 })
      expect(m.verdict, summary(m)).not.toBe('off')
    }
  })

  it('fixes most steady delays in an echoing room, always the right way, the echo leaning the read early a little', () => {
    let moved = 0
    for (const late of [0.25, -0.25, 0.35, -0.35, 0.5, -0.5]) {
      for (const seconds of [20, 45, 75]) {
        const m = check({ seed: Math.round(late * 1000) + seconds, seconds, late, noise: 0.3, echo: 0.05 })
        if (m.verdict !== 'off') continue
        moved++
        // The delay less the natural lead (0.04), and up to 0.1 s earlier: the echo trails the voice.
        const off = m.lag - (late - 0.04)
        expect(off, summary(m)).toBeLessThanOrEqual(0.03)
        expect(off, summary(m)).toBeGreaterThanOrEqual(-0.1)
      }
    }
    expect(moved).toBeGreaterThanOrEqual(14)
  })

  it('moves a less clearly read delay only the right way, or not at all', () => {
    let moved = 0
    for (const late of [0.25, -0.3, 0.35]) {
      for (let seed = 1; seed <= 6; seed++) {
        const m = check({ seed: seed * 7 + Math.round(late * 100), seconds: LENGTHS[seed % LENGTHS.length], late, noise: 0.8, events: 0.05 })
        if (m.verdict !== 'off') continue
        moved++
        expect(Math.abs(m.lag - (late - 0.04)), summary(m)).toBeLessThanOrEqual(0.06)
      }
    }
    expect(moved).toBeGreaterThan(0)
  })

  it('needs the stretches to agree: one loud stretch off on its own moves nothing', () => {
    // Two stretches in sync, one - four times louder, so it rules the whole -
    // with its picture 0.4 s late: not one delay all through.
    const quiet = filmed({ seed: 5, seconds: 60, late: 0, noise: 0.8 })
    const loud = filmed({ seed: 6, seconds: 60, late: 0.4, noise: 0.3, scale: 4 })
    const m = bestLag([quiet(11, 19), loud(26, 34), quiet(41, 49)])!
    expect(Math.abs(m.lag - 0.36)).toBeLessThanOrEqual(0.03)
    const { verdict, held } = judge({ ...m, seen: 1 })
    expect(verdict).toBe('unsure')
    expect(held.join()).toMatch(/1 of 3 stretches agree/)
    // The same delay all through: moved.
    const all = filmed({ seed: 6, seconds: 60, late: 0.4, noise: 0.3 })
    const steady = bestLag([all(11, 19), all(26, 34), all(41, 49)])!
    expect(judge({ ...steady, seen: 1 }).verdict).toBe('off')
  })

  it('refuses a delay at the end of what it looks for', () => {
    const m = check({ seed: 3, seconds: 45, late: 0.75, noise: 0.3 })
    expect(m.verdict).toBe('unsure')
    expect(m.held.join()).toContain('at the end of the search')
  })
})

describe("every move the phones reported (cutter_errors 'lip sync', 2026-12-03..17)", () => {
  // [login, file, ms, fit, as filmed, face seen %] - each one moved by the old rule.
  const moved: [string, string, number, number, number, number][] = [
    ['ilyan', '0f0a64', 80, 0.26, 0.18, 97],
    ['yes', 'ee0eaf', -330, 0.45, 0.3, 100],
    ['ilyan', '9bd531', -800, 0.59, 0.36, 100],
    ['ilyan', '8ce263', -800, 0.56, 0.21, 80],
    ['emile1', '95a4ca', 330, 0.26, 0.21, 100],
    ['emile1', '8e37ec', -270, 0.34, 0.14, 100],
    ['emile1', 'af8478', -780, 0.35, 0.21, 100],
    ['emile1', '5d2aea', -430, 0.41, 0.24, 100],
    ['emile1', '24e3cd', 80, 0.65, 0.45, 100],
    ['emile1', 'e0a6f9', -800, 0.25, 0.18, 100],
    ['emile1', '2358c8', -500, 0.25, 0.05, 100],
    ['emile1', 'd15788', -320, 0.5, 0.12, 100],
    ['emile1', 'd8495d', 630, 0.41, 0.28, 100],
    ['emile1', 'c27863', -470, 0.69, 0.56, 100],
    ['emile1', '023058', -360, 0.62, 0.39, 100],
    ['emile1', '729519', -660, 0.26, 0.18, 100],
    ['emile1', '284e71', -70, 0.48, 0.42, 100],
    ['stefan', '89f3af', -310, 0.3, 0.01, 100],
    ['ilyan', '6c1531', -690, 0.4, 0.2, 66],
    ['ilyan', 'cad6a6', -640, 0.4, 0.28, 87],
    ['emile1', 'cd05d4', -70, 0.41, 0.31, 100],
    ['emile1', '6d71a1', -330, 0.25, 0.21, 100],
    ['yes', 'a6f807', -150, 0.29, 0.05, 100],
    ['emile1', '867b13', -70, 0.52, 0.46, 100],
    ['emile1', '178acf', -90, 0.37, 0.27, 100],
    ['emile1', '9a7c5d', -90, 0.34, 0.22, 100],
    ['emile1', 'efb059', -320, 0.31, 0.19, 100],
  ]
  // The reports carry no stretch-by-stretch numbers: read here as if every
  // stretch agreed - the most any of them could have moved.
  const now = (row: (typeof moved)[number], agree = true) => {
    const [, , ms, score, atZero, seen] = row
    const lag = ms / 1000
    const each = [lag, agree ? lag : lag + 0.3, agree ? lag : lag - 0.3].map((l) => ({ lag: l, score, atZero }))
    return judge({ lag, score, atZero, seen: seen / 100, pieces: each })
  }

  it("holds back 19 of the 27 by their own numbers - every one of Emile's since 12-15", () => {
    const still = moved.filter((row) => now(row).verdict === 'off').map(([, file]) => file)
    expect(still).toEqual(['ee0eaf', '5d2aea', '24e3cd', 'd15788', 'd8495d', 'c27863', '023058', 'cad6a6'])
    for (const file of ['cd05d4', '6d71a1', '867b13', '178acf', '9a7c5d', 'efb059']) expect(still).not.toContain(file)
  })

  it('moves none of them without every stretch agreeing', () => {
    for (const row of moved) expect(now(row, false).verdict).not.toBe('off')
  })
})
