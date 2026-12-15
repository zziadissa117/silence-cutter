// planCampaignCut itself on a made-up take - the sound and what the speech
// model heard given, everything else the Cutter's own code - to see the
// retakes cut at its end (retakes.ts; his ask, 2026-12-15) and what the plan
// keeps for a try he brings back.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const take = vi.hoisted(() => ({
  duration: 0,
  levels: [] as { time: number; db: number }[],
  heard: [] as { text: string; start: number; end: number }[],
  reports: [] as { phase?: string; message?: string }[],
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
vi.mock('../report', async (real) => ({
  ...(await real<typeof import('../report')>()),
  report: (r: { phase?: string; message?: string }) => take.reports.push(r),
}))

import { PRESETS, type Range } from '../media/silenceMath'
import { HEARD_LATE_SEC, captionWords, withRestored } from './captions'
import { joinParts } from './cuts'
import { planCampaignCut } from './plan'
import { allHeard, heardIn } from './retakes'

/** A take: his words at these times (the sound loud while each is said,
 *  the room quiet between), heard by the speech model as late as it hears. */
function record(parts: { say: string; pauseBefore?: number }[]) {
  const said: { text: string; start: number; end: number }[] = []
  let t = 0.6
  for (const p of parts) {
    t += p.pauseBefore ?? 0
    for (const word of p.say.split(' ')) {
      said.push({ text: ` ${word}`, start: +t.toFixed(3), end: +(t + 0.32).toFixed(3) })
      t += 0.38
    }
  }
  take.duration = +(t + 0.8).toFixed(2)
  take.levels = Array.from({ length: Math.round(take.duration / 0.02) }, (_, i) => {
    const time = +(i * 0.02).toFixed(2)
    return { time, db: said.some((w) => time >= w.start && time < w.end) ? -20 : -62 }
  })
  take.heard = said.map((w) => ({ ...w, start: w.start + HEARD_LATE_SEC, end: w.end + HEARD_LATE_SEC }))
}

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
