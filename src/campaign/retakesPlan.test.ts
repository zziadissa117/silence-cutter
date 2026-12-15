// planCampaignCut itself on a made-up take - the sound and what the speech
// model heard given, everything else the Cutter's own code - to see the
// retakes cut at its end (retakes.ts; his ask, 2026-12-15) and what the plan
// keeps for a try he brings back.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const take = vi.hoisted(() => ({
  duration: 0,
  levels: [] as { time: number; db: number }[],
  heard: [] as { text: string; start: number; end: number }[],
  /** When each word was really said - what the letter model times. */
  said: [] as { text: string; start: number; end: number; timedEnd?: number }[],
  reports: [] as { phase?: string; message?: string }[],
  /** The plan as it was before this step: cutRetakes finds nothing. */
  noRetakes: false,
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
}))
vi.mock('../media/fillerWords', async (real) => ({
  ...(await real<typeof import('../media/fillerWords')>()),
  isFillerWordDetectionSupported: () => true,
}))
vi.mock('./retakes', async (real) => {
  const actual = await real<typeof import('./retakes')>()
  return {
    ...actual,
    cutRetakes: (...args: Parameters<typeof actual.cutRetakes>) =>
      take.noRetakes ? { keep: args[1].map((k) => ({ ...k })), cut: [], removed: [], gone: new Set<number>() } : actual.cutRetakes(...args),
  }
})
vi.mock('../report', async (real) => ({
  ...(await real<typeof import('../report')>()),
  report: (r: { phase?: string; message?: string }) => take.reports.push(r),
}))

import { isFillerWord } from '../media/fillerWords'
import { PRESETS, type Range } from '../media/silenceMath'
import { ALIGNED_LATE_SEC, HEARD_LATE_SEC, captionWords, withRestored } from './captions'
import radio from './fixtures/ums-radio.json'
import call from './fixtures/ums-call.json'
import { joinParts } from './cuts'
import { planCampaignCut } from './plan'
import { allHeard, heardIn } from './retakes'
import { firstLineHeadline } from './sort'

/** A take: his words at these times (the sound loud while each is said,
 *  the room quiet between), heard by the speech model as late as it hears. */
function record(parts: { say: string; pauseBefore?: number; tag?: string; runOn?: number }[], { scatter = 0, seed = 1 } = {}) {
  const said: { text: string; start: number; end: number; tag: string; timedEnd?: number }[] = []
  let t = 0.6
  for (const p of parts) {
    t += p.pauseBefore ?? 0
    for (const word of p.say.split(' ')) {
      said.push({ text: ` ${word}`, start: +t.toFixed(3), end: +(t + 0.32).toFixed(3), tag: p.tag ?? '' })
      t += 0.38
    }
    // The letter model times the part's last word running on into the pause
    // after it - stretched over it, as on his IMG_2935.
    if (p.runOn) said[said.length - 1].timedEnd = +(said[said.length - 1].end + p.runOn).toFixed(3)
  }
  take.duration = +(t + 0.8).toFixed(2)
  take.levels = Array.from({ length: Math.round(take.duration / 0.02) }, (_, i) => {
    const time = +(i * 0.02).toFixed(2)
    return { time, db: said.some((w) => time >= w.start && time < w.end) ? -20 : -62 }
  })
  take.said = said
  // The speech model's own times: late, and a word here and there off by up
  // to `scatter` either way (always in order, as it writes them).
  let s = seed
  const random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  let last = 0
  take.heard = said.map((w) => {
    const off = scatter * (random() * 2 - 1)
    const start = Math.max(last, +(w.start + HEARD_LATE_SEC + off).toFixed(3))
    last = start
    return { text: w.text, start, end: +(w.end + HEARD_LATE_SEC + off).toFixed(3) }
  })
  return said
}

/** The letter model (align.worker.ts): every word it is given timed where it
 *  was said, as late as it marks them. */
class LetterModel {
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  postMessage(request: { windows: { words: { text: string; start: number; end: number }[] }[] }) {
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
  // plan.ts waits 1.5 s (8 s on a retry) for the phone to take memory back
  // before the letter model: not here.
  vi.stubGlobal('setTimeout', ((fn: () => void, ms?: number) => wait(fn, ms === 1500 || ms === 8000 ? 0 : ms)) as typeof setTimeout)
})
afterAll(() => {
  vi.unstubAllGlobals()
})

const listen = () => planCampaignCut(new Blob(['take']), PRESETS.balanced, { cleanSpeech: false, listen: true, prompt: '' })
const text = (words: { text: string }[]) => words.map((w) => w.text.trim()).join(' ')
/** The timeline's red + between clip `i - 1` and clip `i` (CutsEditor bringBack). */
function redPlus(keep: Range[], i: number): Range[] {
  const next = keep.map((r) => ({ ...r }))
  next[i - 1].end = keep[i].start
  return joinParts(next)
}

describe('planCampaignCut: a phrase said three times keeps only the last try', () => {
  beforeEach(() => {
    take.reports.length = 0
  })

  it('cuts the first two tries, their words out of the captions and kept aside', async () => {
    record([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'so the best way to make', pauseBefore: 0.9 },
      { say: 'so the best way', pauseBefore: 0.8 },
      { say: 'so the best way to make money is to start small.', pauseBefore: 1.0 },
      { say: 'that is it.', pauseBefore: 0.7 },
    ])
    const plan = await listen()
    expect(text(captionWords(plan.spoken!, plan.keep, { rough: !plan.aligned }))).toBe(
      'okay so the thing nobody tells you. so the best way to make money is to start small. that is it.',
    )
    expect(text(plan.retaken!)).toBe('so the best way to make so the best way')
    expect(text(plan.words)).toBe(text(plan.spoken!))
    // Nothing of the tries is left in the video: no sound of them either.
    const seconds = (ranges: Range[]) => ranges.reduce((n, r) => n + r.end - r.start, 0)
    const tries = { start: 3.3, end: 9.4 }
    expect(seconds(plan.keep.map((k) => ({ start: Math.max(k.start, tries.start), end: Math.min(k.end, tries.end) })).filter((k) => k.end > k.start))).toBeLessThan(0.05)
    expect(take.reports.find((r) => r.phase === 'retakes')?.message).toMatch(/^2 earlier tries cut \(\d+\.\d s\): "so the best way/)
  })

  it('brought back with the red +, the tries are captioned again - his fixed captions or not', async () => {
    record([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'so the best way to make', pauseBefore: 0.9 },
      { say: 'so the best way', pauseBefore: 0.8 },
      { say: 'so the best way to make money is to start small.', pauseBefore: 1.0 },
    ])
    const plan = await listen()
    const rough = { rough: !plan.aligned }
    const i = plan.keep.findIndex((k) => k.start > 3)
    const back = redPlus(plan.keep, i)
    const all = 'okay so the thing nobody tells you. so the best way to make so the best way so the best way to make money is to start small.'
    // Never fixed: made from what was heard (CampaignApp.captionWordsFor).
    expect(text(captionWords(heardIn(plan, plan.keep, back), back, rough))).toBe(all)
    // Fixed on the caption check first (CampaignApp.followCuts).
    const checked = captionWords(plan.spoken!, plan.keep, rough)
    expect(text(captionWords(withRestored(checked, allHeard(plan), plan.keep, back), back, rough))).toBe(all)
  })

  it('nothing said twice: no word set aside, nothing reported, every word still in the captions', async () => {
    record([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'the best way to make money is to start small.', pauseBefore: 0.9 },
      { say: 'that is it.', pauseBefore: 0.7 },
    ])
    const plan = await listen()
    expect(plan.retaken).toBeUndefined()
    expect(take.reports.some((r) => r.phase === 'retakes')).toBe(false)
    expect(text(captionWords(plan.spoken!, plan.keep, { rough: !plan.aligned }))).toBe(text(take.heard))
  })

  it('kept as filmed: nothing cut, every word kept', async () => {
    record([
      { say: 'so the best way to make', pauseBefore: 0 },
      { say: 'so the best way to make money is to start small.', pauseBefore: 0.9 },
    ])
    const plan = await planCampaignCut(new Blob(['take']), PRESETS.balanced, { cleanSpeech: false, listen: true, prompt: '', keepWhole: true })
    expect(plan.keep).toEqual([{ start: 0, end: take.duration }])
    expect(plan.retaken).toBeUndefined()
    expect(text(plan.spoken!)).toBe(text(take.heard))
  })
})

type Options = Parameters<typeof planCampaignCut>[2]
const talk: Options = { cleanSpeech: false, listen: true, prompt: '' }

/** The plan as it was before this step (cutRetakes finding nothing) and as it is now. */
async function both(options: Options, preset: keyof typeof PRESETS = 'balanced') {
  take.noRetakes = true
  const before = await planCampaignCut(new Blob(['take']), PRESETS[preset], options)
  take.noRetakes = false
  take.reports.length = 0
  const after = await planCampaignCut(new Blob(['take']), PRESETS[preset], options)
  return { before, after }
}

/** Seconds of a word still in the video. */
const inVideo = (keep: Range[], w: { start: number; end: number }) => keep.reduce((n, r) => n + Math.max(0, Math.min(r.end, w.end) - Math.max(r.start, w.start)), 0)
/** Everything a plan holds but the cut and the words that go with it. */
const rest = (plan: Awaited<ReturnType<typeof planCampaignCut>>) => ({ ...plan, keep: [], words: [], spoken: [], checks: [], retaken: undefined })

describe('rule zero: nothing said twice, the plan is exactly what it was', () => {
  const takes = [
    [{ say: 'okay so the thing nobody tells you.' }, { say: 'the best way to make money is to start small.', pauseBefore: 0.9 }, { say: 'that is it.', pauseBefore: 0.7 }],
    [{ say: 'so um the app does it for you.' }, { say: 'uh you just film and I I post.', pauseBefore: 0.6 }, { say: 'like that.', pauseBefore: 1.2 }],
    [{ say: 'you know you know what I mean.' }, { say: 'the best way to grow is simple.', pauseBefore: 0.4 }, { say: 'the best way to grow is patience.', pauseBefore: 9 }],
  ]
  const ways: Options[] = [
    talk,
    { ...talk, cleanSpeech: true },
    { ...talk, align: true },
    { ...talk, cleanSpeech: true, align: true },
    { ...talk, cutNoise: true },
  ]
  for (const [k, parts] of takes.entries()) {
    it(`take ${k + 1}: every way of cutting, every pacing, the speech model's times exact or off`, async () => {
      for (const options of ways) {
        for (const preset of ['natural', 'balanced', 'tight'] as const) {
          for (const scatter of [0, 0.15]) {
            record(parts, { scatter, seed: 7 })
            const { before, after } = await both(options, preset)
            expect(JSON.stringify(after)).toBe(JSON.stringify(before))
            expect(take.reports.some((r) => r.phase === 'retakes')).toBe(false)
          }
        }
      }
    })
  }

  it.each([
    ['radio talk', radio],
    ['a phone call', call],
  ])('real recordings (%s): only the tries go, the rest of the plan the same', async (_, fixture) => {
    const f = fixture as unknown as { duration: number; levelStep: number; levels: number[]; words: { text: string; start: number; end: number }[] }
    take.duration = f.duration
    take.levels = f.levels.map((db, i) => ({ time: +(i * f.levelStep).toFixed(3), db }))
    take.heard = f.words.map((w) => ({ ...w, start: w.start + HEARD_LATE_SEC, end: w.end + HEARD_LATE_SEC }))
    take.said = f.words
    for (const options of [talk, { ...talk, cleanSpeech: true }, { ...talk, align: true }]) {
      const { before, after } = await both(options)
      expect(rest(after)).toEqual(rest(before))
      for (const k of after.keep) expect(before.keep.some((b) => k.start >= b.start && k.end <= b.end)).toBe(true)
    }
  })
})

describe('the speech model\'s times a word or two off (up to 0.2 s): where a pause is cut, only the tries go', () => {
  const shapes: [string, (pause: number) => { say: string; pauseBefore?: number; tag?: string }[]][] = [
    ['a retake right after words with no full stop', (p) => [
      { say: 'okay listen' },
      { say: 'the trick is to post', pauseBefore: p, tag: 'cut' },
      { say: 'the trick is to post every single day.', pauseBefore: p },
    ]],
    ['two retakes, a word between them', (p) => [
      { say: 'first' },
      { say: 'you have to film', pauseBefore: p, tag: 'cut' },
      { say: 'you have to film every day.', pauseBefore: p },
      { say: 'then.', pauseBefore: 0.8 },
      { say: 'post it at night', pauseBefore: p, tag: 'cut' },
      { say: 'post it at', pauseBefore: p, tag: 'cut' },
      { say: 'post it at noon.', pauseBefore: p },
    ]],
  ]
  for (const [name, parts] of shapes) {
    for (const align of [false, true]) {
      it(`${name} - ${align ? 'letter model' : 'speech model only'}`, async () => {
        for (const pause of [0.45, 0.9]) {
          for (const seed of [1, 2, 3, 4, 5, 6]) {
            const said = record(parts(pause), { scatter: 0.2, seed })
            const { before, after } = await both({ ...talk, align })
            const where = `pause ${pause}, seed ${seed}`
            for (const w of said) {
              if (w.tag === 'cut') expect(inVideo(after.keep, w), `${where}: "${w.text}" ${w.start}`).toBeLessThan(0.01)
              else expect(inVideo(after.keep, w), `${where}: "${w.text}" ${w.start}`).toBeCloseTo(inVideo(before.keep, w), 5)
            }
            const kept = said.filter((w) => w.tag !== 'cut' && !isFillerWord(w.text))
            expect(text(captionWords(after.spoken!, after.keep, { rough: !after.aligned })), where).toBe(text(kept))
          }
        }
      })
    }
  }
})

describe('what is cut, and what is not', () => {
  it('a phrase said again on purpose, with a pause before it, is cut too - the detection cannot tell it from a retake', async () => {
    record([{ say: 'you need to do this,' }, { say: 'you need to do that,', pauseBefore: 0.5 }, { say: 'and then you post.', pauseBefore: 0.5 }])
    const plan = await listen()
    expect(text(captionWords(plan.spoken!, plan.keep, { rough: !plan.aligned }))).toBe('you need to do that, and then you post.')
  })

  it('the same said straight through: nothing cut, the plan exactly as before (his answer: "Only cut after a pause")', async () => {
    record([{ say: 'you need to do this,' }, { say: 'you need to do that,' }, { say: 'and then you post.', pauseBefore: 0.5 }])
    const { before, after } = await both(talk)
    expect(JSON.stringify(after)).toBe(JSON.stringify(before))
    expect(take.reports.some((r) => r.phase === 'retakes')).toBe(false)
  })

  it('the same words said word for word three times: not cut - heardLoops drops the copies first, as before', async () => {
    record([{ say: 'okay.' }, { say: 'so the best way to', pauseBefore: 0.8 }, { say: 'so the best way to', pauseBefore: 0.8 }, { say: 'so the best way to', pauseBefore: 0.8 }, { say: 'make money.', pauseBefore: 0.3 }])
    const { before, after } = await both(talk)
    expect(after).toEqual(before)
    expect(take.reports.some((r) => r.phase === 'made up')).toBe(true)
  })

  it('the plan the Cutter server sends back (as JSON) brings a try back with the same captions', async () => {
    record([
      { say: 'okay so the thing nobody tells you.' },
      { say: 'so the best way to make', pauseBefore: 0.9 },
      { say: 'so the best way', pauseBefore: 0.8 },
      { say: 'so the best way to make money is to start small.', pauseBefore: 1.0 },
    ])
    const plan = await listen()
    const sent = JSON.parse(JSON.stringify(plan)) as typeof plan
    expect(sent.retaken).toEqual(plan.retaken)
    const back = redPlus(plan.keep, plan.keep.findIndex((k) => k.start > 3))
    expect(captionWords(heardIn(sent, sent.keep, back), back)).toEqual(captionWords(heardIn(plan, plan.keep, back), back))
    expect(withRestored(captionWords(sent.spoken!, sent.keep), allHeard(sent), sent.keep, back)).toEqual(withRestored(captionWords(plan.spoken!, plan.keep), allHeard(plan), plan.keep, back))
  })
})

describe('the speech model\'s own words (plan.words) lose exactly the words of the tries cut', () => {
  // plan.words keeps the speech model's own times, rougher than the
  // captions' (`spoken`). Taken out by those times, the try kept lost its
  // first word ("Scrolling right now"), a cut try kept its last ("so so the
  // best way") and a word just before the tries went with them. The headline
  // made from his first line is read from them (pipeline.headlineFor), and
  // the campaign it is sorted into and the pictures its names bring.
  const takes: [string, (pause: number) => { say: string; pauseBefore?: number; tag?: string }[], number[]][] = [
    ['the try kept keeps its first word', (p) => [
      { say: 'stop scrolling right now', tag: 'cut' },
      { say: 'stop scrolling right now.', pauseBefore: p },
      { say: 'I will show you how.', pauseBefore: 0.8 },
      { say: 'link in my', pauseBefore: 0.8, tag: 'cut' },
      { say: 'link in my bio.', pauseBefore: p },
    ], [0.6, 0.9, 1.5]],
    ['a false start: all its words go, the try kept keeps its first', (p) => [{ say: 'here we go.' }, { say: 'this app makes', pauseBefore: p, tag: 'cut' }, { say: 'wait no', pauseBefore: 0.15, tag: 'cut' }, { say: 'this app makes videos for me.', pauseBefore: p }], [0.6, 0.9, 1.5]],
    ['the first try said straight on from the sentence before: that sentence keeps every word, no word of a cut try stays', (p) => [
      { say: 'okay so the thing nobody tells you.' },
      { say: 'so the best way to make', pauseBefore: p, tag: 'cut' },
      { say: 'so the best way', pauseBefore: 0.9, tag: 'cut' },
      { say: 'so the best way to make money is to start small.', pauseBefore: 0.9 },
    ], [0.05, 0.2]],
  ]
  for (const [name, parts, pauses] of takes) {
    for (const align of [false, true]) {
      it(`${name} - ${align ? 'letter model' : 'speech model only'}`, async () => {
        for (const preset of ['balanced', 'tight', 'natural'] as const) {
          for (const pause of pauses) {
            for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
              const said = record(parts(pause), { scatter: 0.2, seed })
              const kept = said.filter((w) => w.tag !== 'cut')
              const plan = await planCampaignCut(new Blob(['take']), PRESETS[preset], { ...talk, align })
              const where = `${preset}, pause ${pause}, seed ${seed}`
              expect(text(plan.spoken!), where).toBe(text(kept))
              expect(text(plan.words), where).toBe(text(kept))
              expect(firstLineHeadline(plan.words), where).toBe(firstLineHeadline(kept))
            }
          }
        }
      }, 60_000)
    }
  }
})

describe('only after a pause, through planCampaignCut (his answer, 2026-12-15)', () => {
  // His own lines from his posted videos: said straight through, nothing is
  // cut - the plan exactly as without this step; with a pause the pacing
  // cuts before he says it again, the first try goes.
  const lines: [string, { say: string; pauseBefore?: number; tag?: string }[], string][] = [
    ['one with the jeans, one with the sports betting', [{ say: 'she did two ads,' }, { say: 'one with the jeans,', tag: 'cut' }, { say: 'one with the sports betting.' }], 'she did two ads, one with the sports betting.'],
    ['not for you, not for you', [{ say: 'go away, this is' }, { say: 'not for you,', tag: 'cut' }, { say: 'not for you.' }], 'go away, this is not for you.'],
    ['automatically matches me with campaigns. It automatically matches me with settlements', [{ say: "it's called moneypilot.com, and" }, { say: 'automatically matches me with campaigns. It', tag: 'cut' }, { say: 'automatically matches me with settlements.' }], "it's called moneypilot.com, and automatically matches me with settlements."],
  ]
  for (const [name, parts, cut] of lines) {
    it(`"${name}": straight through both stay, after a pause the first goes`, async () => {
      for (const preset of ['natural', 'balanced', 'tight'] as const) {
        for (const align of [false, true]) {
          const where = `${preset}, ${align ? 'letter model' : 'speech model only'}`
          record(parts.map((p, k) => (k === parts.length - 1 ? { ...p, pauseBefore: 0.05 } : p)), { scatter: 0.15, seed: 3 })
          const straight = await both({ ...talk, align }, preset)
          expect(JSON.stringify(straight.after), where).toBe(JSON.stringify(straight.before))
          record(parts.map((p, k) => (k === parts.length - 1 ? { ...p, pauseBefore: 0.8 } : p)), { scatter: 0.15, seed: 3 })
          const paused = await both({ ...talk, align }, preset)
          expect(text(captionWords(paused.after.spoken!, paused.after.keep, { rough: !paused.after.aligned })), where).toBe(cut)
        }
      }
    }, 60_000)
  }

  it('three tries, a pause only after the first: the first goes, the last two said straight through stay', async () => {
    record([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: 0.8 }, { say: 'so the best way to make money.', pauseBefore: 0.05 }])
    const plan = await listen()
    expect(text(captionWords(plan.spoken!, plan.keep, { rough: !plan.aligned }))).toBe('so the best way so the best way to make money.')
  })

  it('three tries, a pause only before the last: both earlier ones go', async () => {
    record([{ say: 'so the best way to make' }, { say: 'so the best way', pauseBefore: 0.05 }, { say: 'so the best way to make money.', pauseBefore: 0.8 }])
    const plan = await listen()
    expect(text(captionWords(plan.spoken!, plan.keep, { rough: !plan.aligned }))).toBe('so the best way to make money.')
  })

  it('a phrase heard over and over with no pause ("what is this guy, what is this guy, ..."): nothing cut, the plan as before', async () => {
    record([{ say: "I've been doing his cars" }, { say: Array.from({ length: 12 }, () => 'what is this guy,').join(' ') }, { say: 'make 100 million.' }])
    const { before, after } = await both(talk)
    expect(JSON.stringify(after)).toBe(JSON.stringify(before))
  })
})

describe('a pause the sound found counts too, though the cut kept it (his answer, 2026-12-15: "Yes count it")', () => {
  // As on his IMG_2935: the letter model times a word over the pause, so the
  // cut keeps it whole (keepWordEnds) - no gap between the tries - though the
  // sound found the pause (0.65 s: past every pacing's shortest, short of the
  // 0.8 s the cut takes out again whatever the words say).
  const pauseAfter = (parts: { say: string; pauseBefore?: number; tag?: string; runOn?: number }[], said: { text: string; start: number; end: number; tag: string }[], k: number) => {
    const words = said.length - parts.slice(k).reduce((n, p) => n + p.say.split(' ').length, 0)
    return { start: said[words - 1].end, end: said[words].start }
  }

  it('his tries with a pause the cut kept: the first goes - every pacing, the letter model', async () => {
    const parts = [
      { say: 'even conversations start to feel slow.' },
      { say: 'and you probably already tried to fix it.', pauseBefore: 0.9, tag: 'cut', runOn: 0.6 },
      { say: 'and you probably already tried to fix it.', pauseBefore: 0.59 },
      { say: 'will power alone is not enough.', pauseBefore: 0.9 },
    ]
    for (const preset of ['natural', 'balanced', 'tight'] as const) {
      const said = record(parts)
      const pause = pauseAfter(parts, said, 2)
      const { before, after } = await both({ ...talk, align: true }, preset)
      // The cut kept the pause: no gap between the tries.
      expect(inVideo(before.keep, pause), preset).toBeCloseTo(pause.end - pause.start, 5)
      expect(text(captionWords(after.spoken!, after.keep, { rough: !after.aligned })), preset).toBe(text(said.filter((w) => w.tag !== 'cut')))
      for (const w of said.filter((w) => w.tag === 'cut')) expect(inVideo(after.keep, w), `${preset}: "${w.text}"`).toBeLessThan(0.01)
    }
  })

  it('a pause the sound found inside the first try, the cut keeping it: the first try goes too (his answer: "Yes, cut those too") - every pacing', async () => {
    const parts = [
      { say: 'even conversations start to feel slow.' },
      { say: 'and you probably already tried', pauseBefore: 0.9, runOn: 0.6, tag: 'cut' },
      { say: 'to fix it.', pauseBefore: 0.59, tag: 'cut' },
      { say: 'and you probably already tried to fix it.', pauseBefore: 0.05 },
    ]
    for (const preset of ['natural', 'balanced', 'tight'] as const) {
      const said = record(parts)
      const pause = pauseAfter(parts, said, 2)
      const { before, after } = await both({ ...talk, align: true }, preset)
      expect(inVideo(before.keep, pause), preset).toBeCloseTo(pause.end - pause.start, 5)
      expect(text(captionWords(after.spoken!, after.keep, { rough: !after.aligned })), preset).toBe(text(said.filter((w) => w.tag !== 'cut')))
      for (const w of said) expect(inVideo(after.keep, w), `${preset}: "${w.text}"`).toBeCloseTo(w.tag === 'cut' ? 0 : inVideo(before.keep, w), 5)
    }
  })
})

describe('a pause the sound found inside the earlier try, through planCampaignCut (his answer, 2026-12-15: "Yes, cut those too")', () => {
  // The risk he took: a line said again on purpose, with a pause inside its
  // first half at least as long as his pacing cuts, now loses its first half.
  const lines: [string, string, string, string][] = [
    ['okay so listen.', 'you can be good', 'at making study type videos,', 'you can be good at making reaction videos.'],
    ['she did two ads,', 'one with', 'the jeans,', 'one with the sports betting.'],
    ['go away, this is', 'not', 'for you,', 'not for you.'],
    ['take a risk and lose', 'a little', 'bit of time or', 'a little bit of money.'],
  ]
  const SHORTEST = { natural: 0.5, balanced: 0.35, tight: 0.2 } as const
  for (const [before, start, rest, again] of lines) {
    it(`"${start} [pause] ${rest} ${again}" - each pacing, by how long the pause inside is`, async () => {
      for (const preset of ['natural', 'balanced', 'tight'] as const) {
        for (const pause of [0.3, 0.65]) {
          for (const align of [false, true]) {
            const where = `${preset} ${pause} ${align ? 'letter model' : 'speech model only'}`
            // The words' own 0.06 s gap and the rest, as the levels have it.
            const said = record([{ say: before }, { say: start, pauseBefore: 0.05, tag: 'cut' }, { say: rest, pauseBefore: pause - 0.06, tag: 'cut' }, { say: again, pauseBefore: 0.05 }])
            const { before: was, after } = await both({ ...talk, align }, preset)
            const kept = pause >= SHORTEST[preset] ? said.filter((w) => w.tag !== 'cut') : said
            expect(text(captionWords(after.spoken!, after.keep, { rough: !after.aligned })), where).toBe(text(kept))
            if (pause < SHORTEST[preset]) expect(JSON.stringify(after), where).toBe(JSON.stringify(was))
          }
        }
      }
    }, 60_000)
  }

  it('IMG_2935\'s shape: "...tried [a second] to fix it." and again 0.3 s later - the first try goes, every pacing', async () => {
    for (const preset of ['natural', 'balanced', 'tight'] as const) {
      for (const align of [false, true]) {
        const said = record([
          { say: 'even conversations start to feel slow.' },
          { say: 'and you probably already tried', pauseBefore: 0.9, tag: 'cut', ...(align ? { runOn: 0.9 } : {}) },
          { say: 'to fix it.', pauseBefore: 0.9, tag: 'cut' },
          { say: 'and you probably already tried to fix it.', pauseBefore: 0.24 },
        ])
        const { after } = await both({ ...talk, align }, preset)
        const where = `${preset} ${align ? 'letter model' : 'speech model only'}`
        expect(text(captionWords(after.spoken!, after.keep, { rough: !after.aligned })), where).toBe(text(said.filter((w) => w.tag !== 'cut')))
        for (const w of said.filter((w) => w.tag === 'cut')) expect(inVideo(after.keep, w), `${where}: "${w.text}"`).toBeLessThan(0.01)
      }
    }
  })
})
