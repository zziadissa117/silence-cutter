// The retakes' pause the sound found (his answer, 2026-12-15: "Yes count it")
// tried hard on planCampaignCut itself: the plan with the sound's pauses
// handed to cutRetakes against the plan without them - the rule as it was -
// on takes made up to break it: nothing said twice, his own lines said on
// purpose with a breath between, pauses in odd places, the speech model's and
// the letter model's times off in the ways they really are.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const take = vi.hoisted(() => ({
  duration: 0,
  levels: [] as { time: number; db: number }[],
  heard: [] as { text: string; start: number; end: number }[],
  said: [] as { text: string; start: number; end: number; timedEnd?: number }[],
  lang: 'en' as 'en' | 'fr',
  letterFails: false,
  /** 'without': cutRetakes as before this change (no pauses from the sound); 'none': no retakes step. */
  retakes: 'now' as 'now' | 'without' | 'none',
}))

vi.mock('mediabunny', async (real) => {
  const actual = await real<typeof import('mediabunny')>()
  class Input {
    async computeDuration() {
      return take.duration
    }
    async getPrimaryAudioTrack() {
      return { canDecode: async () => true }
    }
    dispose() {}
  }
  return { ...actual, Input }
})
vi.mock('../media/audio', async (real) => ({
  ...(await real<typeof import('../media/audio')>()),
  decodeAudio: async () => ({ levels: take.levels, mono16k: new Float32Array(Math.ceil(take.duration * 16000)), audioStart: 0 }),
}))
vi.mock('../media/transcribe', async (real) => ({
  ...(await real<typeof import('../media/transcribe')>()),
  transcribeOnDevice: async () => take.heard.map((w) => ({ ...w })),
  detectLanguage: async () => ({ language: take.lang, en: take.lang === 'en' ? 0.9 : 0.05, fr: take.lang === 'fr' ? 0.9 : 0.05 }),
}))
vi.mock('../media/fillerWords', async (real) => ({
  ...(await real<typeof import('../media/fillerWords')>()),
  isFillerWordDetectionSupported: () => true,
}))
vi.mock('../report', async (real) => ({ ...(await real<typeof import('../report')>()), report: () => {} }))
vi.mock('./retakes', async (real) => {
  const actual = await real<typeof import('./retakes')>()
  return {
    ...actual,
    cutRetakes: (...args: Parameters<typeof actual.cutRetakes>) =>
      take.retakes === 'none'
        ? { keep: args[1].map((k) => ({ ...k })), cut: [], removed: [], gone: new Set<number>() }
        : take.retakes === 'without'
          ? actual.cutRetakes(args[0], args[1], args[2])
          : actual.cutRetakes(...args),
  }
})

import type { WordChunk } from '../media/fillerWords'
import { PRESETS, type Range } from '../media/silenceMath'
import { ALIGNED_LATE_SEC, HEARD_LATE_SEC, captionWords, heardTime } from './captions'
import { cutOut } from './noiseCuts'
import { planCampaignCut } from './plan'
import { findRepeats } from './repeats'
import { cutRetakes, heardCut, heardIn, pausedBetween, wholeParts } from './retakes'
import { firstLineHeadline } from './sort'

type Preset = keyof typeof PRESETS
type Options = Parameters<typeof planCampaignCut>[2]
type Plan = Awaited<ReturnType<typeof planCampaignCut>>
/** What fills a pause: the room, a breath (under the silence line, over the
 *  room - "sounded"), or sound over the line (no pause found). */
type Fill = 'room' | 'breath' | 'noise'
/** How the speech model times a word next to a pause: as said, its end
 *  stretched over the pause after it, or its start pulled back over the pause
 *  before it (IMG_2935's second "And", 1.74 s long). */
type Whisper = 'none' | 'endStretch' | 'startStretch'
interface Part {
  say: string
  pauseBefore?: number
  fill?: Fill
  tag?: string
  /** The letter model times the part's last word this much longer - over the pause after it. */
  runOn?: number
  /** A click (or a breath over the line) 0.1 s long this far into the pause before the part: two pauses. */
  click?: number
}
const FILL_DB: Record<Fill, number> = { room: -62, breath: -46, noise: -30 }
const talk: Options = { cleanSpeech: false, listen: true, prompt: '' }
const letter: Options = { ...talk, align: true }
const french: Options = { ...talk, detectLanguage: true }
const PACINGS: Preset[] = ['natural', 'balanced', 'tight']

function rng(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

/** A take: his words (loud) at these times, the room quiet between them; the
 *  speech model's times late as it hears them, `scatter` off either way. */
function record(parts: Part[], { scatter = 0, seed = 1, whisper = 'none' as Whisper, step = 0.38, length = 0.32 } = {}) {
  const said: { text: string; start: number; end: number; tag: string; timedEnd?: number }[] = []
  const fills: { start: number; end: number; db: number }[] = []
  let t = 0.6
  for (const p of parts) {
    if (p.pauseBefore) {
      const from = said.length ? said[said.length - 1].end : 0
      t += p.pauseBefore
      if (p.fill && p.fill !== 'room') fills.push({ start: from, end: t, db: FILL_DB[p.fill] })
      if (p.click !== undefined) fills.unshift({ start: from + (t - from) * p.click, end: from + (t - from) * p.click + 0.1, db: FILL_DB.noise })
    }
    for (const word of p.say.split(' ')) {
      said.push({ text: ` ${word}`, start: +t.toFixed(3), end: +(t + length).toFixed(3), tag: p.tag ?? '' })
      t += step
    }
    if (p.runOn) said[said.length - 1].timedEnd = +(said[said.length - 1].end + p.runOn).toFixed(3)
  }
  take.duration = +(t + 0.8).toFixed(2)
  take.levels = Array.from({ length: Math.round(take.duration / 0.02) }, (_, i) => {
    const time = +(i * 0.02).toFixed(2)
    if (said.some((w) => time >= w.start && time < w.end)) return { time, db: -20 }
    return { time, db: fills.find((f) => time >= f.start && time < f.end)?.db ?? -62 }
  })
  take.said = said
  const random = rng(seed)
  let last = 0
  const heard = said.map((w) => {
    const off = scatter * (random() * 2 - 1)
    const start = Math.max(last, +(w.start + HEARD_LATE_SEC + off).toFixed(3))
    last = start
    return { text: w.text, start, end: Math.max(start + 0.02, +(w.end + HEARD_LATE_SEC + off).toFixed(3)) }
  })
  if (whisper === 'endStretch') for (let k = 0; k + 1 < heard.length; k++) if (heard[k + 1].start - heard[k].end < 2) heard[k].end = Math.max(heard[k].end, +(heard[k + 1].start - 0.02).toFixed(3))
  if (whisper === 'startStretch') for (let k = 1; k < heard.length; k++) if (heard[k].start - heard[k - 1].end > 0.1) heard[k].start = +(heard[k - 1].end + 0.04).toFixed(3)
  take.heard = heard
  return said
}

/** The letter model: every word timed where it was said, as late as it marks
 *  them - or, `letterFails`, stopping (the captions keep the speech model's times). */
class LetterModel {
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  postMessage(request: { windows: { words: { text: string; start: number; end: number }[] }[] }) {
    if (take.letterFails) {
      setTimeout(() => this.onmessage?.({ data: { type: 'error', message: 'the letter model stopped' } }), 0)
      return
    }
    const words = request.windows.flatMap((w) => w.words).map((w) => {
      const near = take.said.filter((s) => s.text === w.text).sort((a, b) => Math.abs(a.start - w.start) - Math.abs(b.start - w.start))[0]
      return near ? { text: w.text, start: +(near.start + ALIGNED_LATE_SEC).toFixed(3), end: +((near.timedEnd ?? near.end) + ALIGNED_LATE_SEC).toFixed(3) } : { ...w, aligned: false }
    })
    setTimeout(() => this.onmessage?.({ data: { type: 'done', words, fillers: [] } }), 0)
  }
  terminate() {}
}
const wait = globalThis.setTimeout
beforeAll(() => {
  vi.stubGlobal('Worker', LetterModel)
  vi.stubGlobal('setTimeout', ((fn: () => void, ms?: number) => wait(fn, ms === 1500 || ms === 8000 ? 0 : ms)) as typeof setTimeout)
})
afterAll(() => {
  vi.unstubAllGlobals()
  take.lang = 'en'
  take.letterFails = false
  take.retakes = 'now'
})

const plan = (options: Options, preset: Preset) => planCampaignCut(new Blob(['take']), PRESETS[preset], options)
/** The plan without the sound's pauses (the rule before this change), and now. */
async function both(options: Options, preset: Preset) {
  take.retakes = 'without'
  const before = await plan(options, preset)
  take.retakes = 'now'
  const after = await plan(options, preset)
  return { before, after }
}
const cutAny = (p: Plan) => (p.retaken?.length ?? 0) > 0
const text = (words: { text: string }[]) => words.map((w) => w.text.trim()).join(' ')
const inVideo = (keep: Range[], w: { start: number; end: number }) => keep.reduce((n, r) => n + Math.max(0, Math.min(r.end, w.end) - Math.max(r.start, w.start)), 0)
const captions = (p: Plan) => text(captionWords(p.spoken ?? p.words, p.keep, { rough: !p.aligned }))

describe('rule zero: nothing said twice - the plan exactly as before, to the byte', () => {
  const VOCAB = ('apple brave cloud dance eager fable giant honey island jolly kitten lemon mango noble ocean piano quiet river sunny tiger ' +
    'umbrella velvet wagon yellow zebra anchor bottle candle desert engine forest garden harbor jungle kettle ladder marble needle orange pepper').split(' ')
  it('random takes: every pacing, "um"s cut or not, noise cutting, the letter model on, off or stopping, French, pauses everywhere', async () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = rng(seed * 7919)
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]
      const words = [...VOCAB].sort(() => random() - 0.5).slice(0, 4 + Math.floor(random() * 26))
      const parts: Part[] = []
      for (let k = 0; k < words.length; ) {
        const n = 1 + Math.floor(random() * 6)
        let say = words.slice(k, k + n).join(' ')
        if (random() < 0.2) say = `um ${say}`
        if (random() < 0.3) say += '.'
        parts.push({
          say,
          pauseBefore: random() < 0.5 ? pick([0.05, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 1.5, 2.5]) : 0,
          fill: pick(['room', 'room', 'breath', 'noise'] as const),
          ...(random() < 0.25 ? { runOn: +(random() * 1.2).toFixed(2) } : {}),
        })
        k += n
      }
      record(parts, { whisper: pick(['none', 'endStretch', 'startStretch'] as const), scatter: pick([0, 0.1, 0.2]), seed, step: pick([0.33, 0.38, 0.45]) })
      take.lang = random() < 0.2 ? 'fr' : 'en'
      take.letterFails = random() < 0.1
      const options: Options = { ...talk, cleanSpeech: random() < 0.5, align: random() < 0.7, cutNoise: random() < 0.3, noUms: random() < 0.3, detectLanguage: take.lang === 'fr' || random() < 0.2 }
      const preset = pick(PACINGS)
      const { before, after } = await both(options, preset)
      take.retakes = 'none'
      const without = await plan(options, preset)
      take.retakes = 'now'
      expect(JSON.stringify(after), `seed ${seed}`).toBe(JSON.stringify(before))
      expect(JSON.stringify(after), `seed ${seed}`).toBe(JSON.stringify(without))
    }
    take.lang = 'en'
    take.letterFails = false
  }, 120_000)
})

describe('his lines said again on purpose, a breath between the tries', () => {
  const lines = [
    { before: 'okay so listen.', say: 'you can be good at making study type videos,', again: 'you can be good at making reaction videos.' },
    { before: 'she did two ads,', say: 'one with the jeans,', again: 'one with the sports betting.' },
    { before: 'go away, this is', say: 'not for you,', again: 'not for you.' },
    { before: 'take a risk and lose', say: 'a little bit of time or', again: 'a little bit of money.' },
  ]
  // The pause between them, as the levels have it (the words' own 0.06 s gap
  // and the breath), against the shortest pause each pacing cuts.
  const SHORTEST = { natural: 0.5, balanced: 0.35, tight: 0.2 }
  const parts = (line: (typeof lines)[number], pause: number, runOn = 0): Part[] => [
    { say: line.before },
    { say: line.say, pauseBefore: 0.05, tag: 'cut', ...(runOn ? { runOn } : {}) },
    { say: line.again, pauseBefore: pause - 0.06 },
    { say: 'that is it.', pauseBefore: 0.9 },
  ]

  it('the letter model\'s own times: exactly as before this change - both stay under his pacing\'s shortest pause, the first goes from it', async () => {
    for (const line of lines) {
      for (const preset of PACINGS) {
        for (const pause of [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]) {
          const where = `"${line.say}" ${preset} ${pause}`
          record(parts(line, pause))
          const { before, after } = await both(letter, preset)
          expect(JSON.stringify(after), where).toBe(JSON.stringify(before))
          if (pause < SHORTEST[preset] - 0.02) expect(cutAny(after), where).toBe(false)
          if (pause > SHORTEST[preset] + 0.04) expect(cutAny(after), where).toBe(true)
        }
      }
    }
  }, 120_000)

  it('the letter model timing the first try\'s last word over the breath (the cut keeps it): now cut from his pacing\'s shortest pause, as when the cut took it out', async () => {
    for (const line of lines) {
      for (const preset of PACINGS) {
        for (const pause of [0.15, 0.25, 0.3, 0.4, 0.45, 0.55]) {
          const where = `"${line.say}" ${preset} ${pause}`
          const said = record(parts(line, pause, pause - 0.02))
          const { before, after } = await both(letter, preset)
          expect(cutAny(before), where).toBe(false)
          expect(cutAny(after), where).toBe(pause > SHORTEST[preset] + 0.04)
          if (!cutAny(after)) expect(JSON.stringify(after), where).toBe(JSON.stringify(before))
          else {
            expect(captions(after), where).toBe(text(said.filter((w) => w.tag !== 'cut')))
            for (const w of said) expect(inVideo(after.keep, w), `${where}: "${w.text}"`).toBeCloseTo(w.tag === 'cut' ? 0 : inVideo(before.keep, w), 5)
          }
        }
      }
    }
  }, 120_000)

  it('French (the speech model\'s word ends keep the pause): now cut from his pacing\'s shortest pause too', async () => {
    take.lang = 'fr'
    for (const line of lines) {
      for (const preset of PACINGS) {
        for (const whisper of ['none', 'endStretch'] as const) {
          for (const pause of [0.15, 0.45, 0.55]) {
            const where = `"${line.say}" ${preset} ${pause} ${whisper}`
            record(parts(line, pause), { whisper })
            const { after } = await both(french, preset)
            expect(cutAny(after), where).toBe(pause > SHORTEST[preset] + 0.04)
          }
        }
      }
    }
    take.lang = 'en'
  }, 120_000)
})

describe('pauses in odd places', () => {
  it('a pause inside the part both tries share is a pause inside the first try: it goes (his answer, 2026-12-15: "Yes, cut those too")', async () => {
    for (const preset of PACINGS) {
      record([
        { say: 'okay so listen.' },
        { say: 'you can be good', pauseBefore: 0.05, runOn: 0.53 },
        { say: 'at making study type videos,', pauseBefore: 0.55 },
        { say: 'you can be good at making reaction videos.', pauseBefore: 0.05 },
      ])
      const { before, after } = await both(letter, preset)
      expect(cutAny(before), preset).toBe(false)
      expect(captions(after), preset).toBe('okay so listen. you can be good at making reaction videos.')
    }
  })

  it('a pause in the first try\'s own words after the part both share counts, as it did when the cut took it out', async () => {
    for (const preset of PACINGS) {
      for (const runOn of [0, 0.53]) {
        record([
          { say: 'okay so listen.' },
          { say: 'you can be good at making', pauseBefore: 0.05, ...(runOn ? { runOn } : {}) },
          { say: 'study type videos,', pauseBefore: 0.55 },
          { say: 'you can be good at making reaction videos.', pauseBefore: 0.05 },
        ])
        const after = await plan(letter, preset)
        expect(captions(after), `${preset} ${runOn}`).toBe('okay so listen. you can be good at making reaction videos.')
      }
    }
  })

  it('a pause after the next try\'s first word: both stay - unless that word is timed over it', async () => {
    for (const preset of PACINGS) {
      const parts = (runOn: number): Part[] => [
        { say: 'go away, this is' },
        { say: 'not for you,', pauseBefore: 0.05 },
        { say: 'not', pauseBefore: 0.05, ...(runOn ? { runOn } : {}) },
        { say: 'for you.', pauseBefore: 0.55 },
      ]
      record(parts(0))
      const exact = await both(letter, preset)
      expect(JSON.stringify(exact.after), preset).toBe(JSON.stringify(exact.before))
      expect(cutAny(exact.after), preset).toBe(false)
      // The letter model timing "not" over the pause after it: that pause counts.
      record(parts(0.53))
      expect(captions(await plan(letter, preset)), preset).toBe('go away, this is not for you.')
    }
  })

  it('at the very start and the very end of the video, five tries in a row, an "um" between: only the last try stays, whole', async () => {
    const takes: Part[][] = [
      [{ say: 'so the best way', tag: 'cut', runOn: 0.53 }, { say: 'so the best way to win.', pauseBefore: 0.55 }],
      [{ say: 'okay.' }, { say: 'so the best way', pauseBefore: 0.8, tag: 'cut', runOn: 0.53 }, { say: 'so the best way.', pauseBefore: 0.55 }],
      [
        { say: 'here is the', tag: 'cut', runOn: 0.58 },
        { say: 'here is the trick', pauseBefore: 0.6, tag: 'cut', runOn: 0.58 },
        { say: 'here is the', pauseBefore: 0.6, tag: 'cut', runOn: 0.58 },
        { say: 'here is the trick nobody', pauseBefore: 0.6, tag: 'cut', runOn: 0.58 },
        { say: 'here is the trick nobody uses.', pauseBefore: 0.6 },
      ],
      [{ say: 'okay.' }, { say: 'so the best way', pauseBefore: 0.8, tag: 'cut', runOn: 0.53 }, { say: 'um', pauseBefore: 0.55, tag: 'cut' }, { say: 'so the best way to win.', pauseBefore: 0.05 }],
    ]
    for (const parts of takes) {
      for (const preset of PACINGS) {
        const said = record(parts)
        const { before, after } = await both(letter, preset)
        const where = `${parts[parts.length - 1].say} ${preset}`
        expect(captions(after), where).toBe(text(said.filter((w) => w.tag !== 'cut' && w.text.trim() !== 'um')))
        for (const w of said) expect(inVideo(after.keep, w), `${where}: "${w.text}"`).toBeCloseTo(w.tag === 'cut' ? 0 : inVideo(before.keep, w), 5)
      }
    }
  })
})

describe('a pause before the earlier try is never one inside it - the speech model\'s own times', () => {
  // No letter model (French, captions off, the letter model stopping): the
  // speech model times the try's first word starting over the pause before
  // it (IMG_2935's second "And", 1.75 s early), so the sound's pause - or its
  // second half, after a click or a breath - began after that start.
  // 1375233 took it for a pause inside the try: his lines said straight
  // through lost their first half.
  const lines = [
    ['okay so listen.', 'you can be good at making study type videos,', 'you can be good at making reaction videos.'],
    ['she did two ads,', 'one with the jeans,', 'one with the sports betting.'],
    ['go away, this is', 'not for you,', 'not for you.'],
    ['take a risk and lose', 'a little bit of time or', 'a little bit of money.'],
  ]
  it('his lines said straight through, a pause before them: the plan exactly as without the retakes - every pacing, French, the letter model stopping or off', async () => {
    for (const way of ['french', 'stopped', 'off'] as const) {
      take.lang = way === 'french' ? 'fr' : 'en'
      take.letterFails = way === 'stopped'
      const options = way === 'french' ? french : way === 'stopped' ? letter : talk
      for (const [before, say, again] of lines) {
        for (const preset of PACINGS) {
          for (const click of [undefined, 0.4]) {
            for (const seed of [1, 2, 3]) {
              record([{ say: before }, { say, pauseBefore: 1.2, ...(click === undefined ? {} : { click }) }, { say: again, pauseBefore: 0.05 }, { say: 'that is it.', pauseBefore: 0.9 }], { whisper: 'startStretch', scatter: 0.15, seed })
              take.retakes = 'none'
              const without = await plan(options, preset)
              take.retakes = 'now'
              expect(JSON.stringify(await plan(options, preset)), `${way} "${say}" ${preset} click ${click} seed ${seed}`).toBe(JSON.stringify(without))
            }
          }
        }
      }
    }
    take.lang = 'en'
    take.letterFails = false
  }, 120_000)

  it('the same lines with a pause inside the first half, after its second word: the first half goes, the speech model\'s times or the letter model\'s', async () => {
    for (const [before, say, again] of lines) {
      const words = say.split(' ')
      if (words.length < 3) continue
      for (const options of [talk, letter]) {
        const said = record([{ say: before }, { say: words.slice(0, 2).join(' '), pauseBefore: 1.2, tag: 'cut' }, { say: words.slice(2).join(' '), pauseBefore: 0.7, tag: 'cut' }, { say: again, pauseBefore: 0.05 }], { whisper: 'startStretch', scatter: 0.15, seed: 2 })
        expect(captions(await plan(options, 'balanced')), say).toBe(text(said.filter((w) => w.tag !== 'cut')))
      }
    }
  }, 60_000)
})

describe('the speech model\'s own words (plan.words) - the headline, the names - keep the try kept whole', () => {
  // The speech model times the try kept's first word starting right after the
  // first try, over the pause - as it timed IMG_2935's second "And", 1.75 s
  // before the letter model. More than a second off, it was not known as the
  // same word as the captions' one: its middle in the cut, it went with the
  // first try ("Stop scrolling right now" made the headline "Scrolling right
  // now") - with a pause the pacing cut too.
  it('a pause of a second or more, cut or kept: "Stop scrolling right now"', async () => {
    for (const pause of [0.7, 1.0, 1.3, 1.8]) {
      for (const runOn of [0, pause - 0.02]) {
        for (const preset of PACINGS) {
          const said = record([
            { say: 'stop scrolling right now.', tag: 'cut', ...(runOn ? { runOn } : {}) },
            { say: 'stop scrolling right now.', pauseBefore: pause },
            { say: 'I will show you how.', pauseBefore: 0.9 },
          ], { whisper: 'startStretch' })
          const after = await plan(letter, preset)
          const where = `${pause} ${runOn ? 'kept' : 'cut'} ${preset}`
          expect(cutAny(after), where).toBe(true)
          expect(text(after.words), where).toBe(text(said.filter((w) => w.tag !== 'cut')))
          expect(firstLineHeadline(after.words), where).toBe('Stop scrolling right now')
        }
      }
    }
  })
})

describe('the plan the Cutter server sends back (as JSON)', () => {
  it('a try cut by a pause the cut kept: the same cut and captions, a try brought back the same', async () => {
    record([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'and you probably already tried to fix it.', pauseBefore: 0.9, tag: 'cut', runOn: 0.58 },
      { say: 'and you probably already tried to fix it.', pauseBefore: 0.6 },
    ])
    const made = await plan(letter, 'balanced')
    expect(cutAny(made)).toBe(true)
    const sent = JSON.parse(JSON.stringify(made)) as Plan
    expect(sent).toEqual(made)
    const back = [{ start: 0, end: take.duration }]
    expect(captionWords(heardIn(sent, sent.keep, back), back)).toEqual(captionWords(heardIn(made, made.keep, back), back))
  })
})

describe('random talk full of repeats, random pauses the sound found', () => {
  const at = (said: string, start: number, length: number): WordChunk => ({ text: ` ${said}`, start, end: +(start + length).toFixed(3) })
  const between = (keep: Range[], a: number, b: number) => keep.reduce((n, r) => n + Math.max(0, Math.min(r.end, b) - Math.max(r.start, a)), 0)
  /** The cut as before his answer "Yes, cut those too": a pause between the tries only. */
  function cutBefore(heard: WordChunk[], keep: Range[], rough: boolean, silences: Range[], shortest: number): Range[] {
    const pauses = silences.filter((p) => p.end - p.start >= shortest - 1e-6)
    let kept = keep.map((k) => ({ ...k }))
    const gone = new Set<number>()
    for (let round = 0; round < 4; round++) {
      const words = captionWords(heard.filter((w) => !gone.has(w.start)), kept, { rough })
      const found = findRepeats(words)
      if (found.length === 0) break
      for (const r of found) {
        if (!pausedBetween(r, words, keep, pauses)) continue
        const range = wholeParts(heardCut(r, words), kept, words)
        if (range.end <= range.start) continue
        kept = cutOut(kept, range)
        for (const w of words) if (w.start >= r.cut.start && w.start < r.cut.end) gone.add(heardTime(w).start)
      }
    }
    return kept
  }
  it('never throws, only takes away, never a word outside a try it cut, never less than before', () => {
    const vocab = ['so', 'the', 'best', 'way', 'to', 'post', 'is', 'daily', 'and', 'you', 'win', 'it', 'works']
    for (let seed = 1; seed <= 1500; seed++) {
      const random = rng(seed)
      const words: WordChunk[] = []
      let t = 0.4
      const next = (said: string) => {
        words.push(at(said, +t.toFixed(3), 0.12 + random() * 0.16))
        t += 0.3 + (random() < 0.25 ? random() * 1.2 : 0)
      }
      for (let k = 0, n = 10 + Math.floor(random() * 70); k < n; k++) {
        if (words.length > 4 && random() < 0.2) {
          const from = Math.floor(random() * (words.length - 3))
          for (const w of words.slice(from, from + 3 + Math.floor(random() * 4))) next(w.text.trim())
        } else next(vocab[Math.floor(random() * vocab.length)])
      }
      // The usual parts, or one kept part over all of it (every pause kept).
      const keep: Range[] = []
      if (random() < 0.5) keep.push({ start: Math.max(0, words[0].start - 0.12), end: words[words.length - 1].end + 0.12 })
      else {
        for (const w of words) {
          const last = keep[keep.length - 1]
          if (last && w.start - (last.end - 0.12) < 0.45) last.end = w.end + 0.12
          else keep.push({ start: w.start - 0.12, end: w.end + 0.12 })
        }
      }
      const silences: Range[] = Array.from({ length: Math.floor(random() * 12) }, () => {
        const start = +(random() * t).toFixed(3)
        return { start, end: +(start + random() * 1.5).toFixed(3) }
      }).sort((a, b) => a.start - b.start)
      const rough = random() < 0.5
      const shortest = [0.2, 0.35, 0.5][Math.floor(random() * 3)]
      const r = cutRetakes(words, keep, rough, { silences, shortest })
      for (const k of r.keep) expect(keep.some((o) => k.start >= o.start && k.end <= o.end), `seed ${seed}`).toBe(true)
      // Every try cut before his answer "Yes, cut those too" is still cut.
      const was = cutBefore(words, keep, rough, silences, shortest)
      for (const k of r.keep) expect(was.some((o) => k.start >= o.start - 1e-9 && k.end <= o.end + 1e-9), `seed ${seed}`).toBe(true)
      for (const w of words) {
        if (r.gone.has(w.start)) expect(between(r.keep, w.start, w.end), `seed ${seed}: "${w.text}" ${w.start}`).toBeLessThan(0.01)
        else expect(between(r.keep, w.start, w.end), `seed ${seed}: "${w.text}" ${w.start}`).toBeCloseTo(between(keep, w.start, w.end), 5)
      }
    }
  })
})
