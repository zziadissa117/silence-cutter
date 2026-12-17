// @vitest-environment node
// His Cutter server makes a talking video with the picture shift the phone
// decided - Fix sync's answer or its own check, 0 included - and checks the
// sync itself only for one never decided; the shift it used goes back to the
// phone, kept on the video.
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { LipSync } from './lipSync'
import type { MakeOrder } from './talkOrder'

const seen = vi.hoisted(() => ({
  read: null as LipSync | null,
  measured: 0,
  made: [] as { pictureLag?: number }[],
  told: [] as Record<string, unknown>[],
}))

vi.mock('./lipSync', async (original) => ({
  ...(await original<typeof import('./lipSync')>()),
  measureLipSync: vi.fn(async () => {
    seen.measured++
    return seen.read!
  }),
}))
vi.mock('../report', () => ({ report: vi.fn() }))
vi.mock('./pipeline', () => ({
  listen: vi.fn(),
  make: vi.fn(async (_file: Blob, plan: { pictureLag?: number }) => {
    seen.made.push(plan)
    return { blob: new Blob(['made']), headline: 'The headline', newDurationSec: 31 }
  }),
}))
vi.mock('./store', () => ({
  loadBank: async () => [],
  loadCampaigns: async () => [{ id: 'c1', name: 'Campaign', angles: [{ id: 'a1', headline: { style: 'box' } }] }],
}))
vi.mock('./outbox', () => ({ queueSend: vi.fn(async () => {}) }))
vi.mock('./musicBank', () => ({ findSong: vi.fn(), songFile: vi.fn() }))
vi.mock('./serverMode', () => ({ serverLog: vi.fn() }))
vi.mock('./prepareDrop', () => ({ cutDropped: vi.fn(), videoType: vi.fn() }))
vi.mock('./fingerprint', () => ({ fingerprint: vi.fn() }))
vi.mock('./filming', () => ({ filmingOf: vi.fn() }))

const { runMake } = await import('./serverTalk')
const { judge } = await import('./lipSync')

function read(lag: number, score: number, atZero: number, pieceLags = [lag, lag, lag]): LipSync {
  const m = { lag, score, atZero, seen: 1, pieces: pieceLags.map((l) => ({ lag: l, score, atZero })) }
  return { ...m, ...judge(m) }
}

/** An order as the phone sends it (CampaignApp.makeOrderFor), its plan
 *  carrying day.pictureLag when decided (planFor). */
function order(pictureLag?: number): MakeOrder {
  return {
    id: 'job-1',
    fileId: 't-job-1',
    plan: { keep: [], ...(pictureLag === undefined ? {} : { pictureLag }) },
    campaignId: 'c1',
    angleId: 'a1',
    headlinePlace: null,
    headlineText: 'The headline',
    captions: [],
    voice: true,
    clips: {},
    defaults: null,
    skipPictures: [],
    captionPosition: 'bottom',
    noCut: false,
    manual: [],
    captionSize: 'medium',
    captionStyle: 'phrase',
    pops: { videos: [], files: {}, sizePct: 30, position: 'top' },
    byHand: { texts: [], videos: [], sounds: [] },
    send: { key: 'job-1', profileId: 'p1', campaign: { id: 'c1', name: 'Campaign', posting: {} }, transcript: '', fileName: 'a028.mov' },
  } as unknown as MakeOrder
}

beforeEach(() => {
  seen.read = null
  seen.measured = 0
  seen.made = []
  seen.told = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (url.startsWith('/local/files/')) return new Response(new Blob(['a recording with no Camera-app tags']))
      if (url.startsWith('/local/talk/') && init?.body) seen.told.push(JSON.parse(init.body) as Record<string, unknown>)
      return new Response('{}')
    }),
  )
})

const madeWith = () => (seen.told.find((t) => t.state === 'made')?.made as { pictureLag?: number } | undefined)?.pictureLag

describe("his Cutter server keeps the phone's decision on the sync", () => {
  it('a video Fix sync made as filmed (0): never checked again, made as filmed', async () => {
    seen.read = read(-0.32, 0.6, 0.3)
    await runMake(order(0))
    expect(seen.measured).toBe(0)
    expect(seen.made[0].pictureLag ?? 0).toBe(0)
    expect(madeWith()).toBe(0)
  })

  it("a video Fix sync moved: made with Fix sync's shift, never checked again", async () => {
    seen.read = read(0.5, 0.6, 0.3)
    await runMake(order(-0.32))
    expect(seen.measured).toBe(0)
    expect(seen.made[0].pictureLag).toBe(-0.32)
    expect(madeWith()).toBe(-0.32)
  })

  it('a video never decided: checked here, moved only when sure, and the shift told back', async () => {
    seen.read = read(-0.33, 0.25, 0.21, [-0.33, 0.1, -0.7])
    await runMake(order())
    expect(seen.measured).toBe(1)
    expect(seen.made[0].pictureLag ?? 0).toBe(0)
    expect(madeWith()).toBe(0)

    seen.read = read(0.32, 0.6, 0.3)
    seen.told = []
    await runMake(order())
    expect(seen.made[1].pictureLag).toBe(0.32)
    expect(madeWith()).toBe(0.32)
  })
})
