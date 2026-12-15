// The timeline with a video joined on before him and one after (his ask,
// 2026-12-15: the white + at each end of the edit screen's timeline): where
// things sit on it, and the choices kept for the video - the questions
// page's own (job.day.clips).

import { describe, expect, it } from 'vitest'

import { clipFor } from './clips'
import type { Part } from './cuts'
import { endClipId, endStateOf, nearestRaw, offPick, placeAt, rawPos, spotPos, timelineLength, withEnds } from './endClips'

const keep: Part[] = [
  { start: 1, end: 4 },
  { start: 6, end: 8, speed: 2 },
]
// His kept parts run 3 + 1 = 4 s; a 2.5 s clip before, a 3 s clip after.
const ends = { lead: 2.5, tail: 3 }

describe('the timeline with videos joined on at its ends', () => {
  it('runs from the start of the clip before to the end of the clip after', () => {
    expect(timelineLength(keep, ends)).toBe(9.5)
    expect(timelineLength(keep, { lead: 0, tail: 0 })).toBe(4)
  })

  it('puts his video after the clip before, as the finished video plays it', () => {
    expect(rawPos(keep, ends, 1)).toBe(2.5)
    expect(rawPos(keep, ends, 3)).toBe(4.5)
    // Twice as fast in his second part.
    expect(rawPos(keep, ends, 7)).toBe(6)
    expect(spotPos(keep, ends, { place: 'before', local: 1 })).toBe(1)
    expect(spotPos(keep, ends, { place: 'after', local: 1 })).toBe(7.5)
  })

  it('tells what is under the playhead: the clip before, his moment, the clip after', () => {
    expect(placeAt(keep, ends, 0)).toEqual({ end: { place: 'before', local: 0 } })
    expect(placeAt(keep, ends, 2.4)).toEqual({ end: { place: 'before', local: 2.4 } })
    expect(placeAt(keep, ends, 2.5)).toEqual({ raw: 1 })
    expect(placeAt(keep, ends, 5.5)).toEqual({ raw: 6 })
    expect(placeAt(keep, ends, 6.5)).toEqual({ end: { place: 'after', local: 0 } })
    expect(placeAt(keep, ends, 8)).toEqual({ end: { place: 'after', local: 1.5 } })
    // Past the end: on the clip's last frame.
    expect(placeAt(keep, ends, 20)).toEqual({ end: { place: 'after', local: 2.999 } })
  })

  it('without clips, is his own timeline as before - past his last frame, on it', () => {
    const none = { lead: 0, tail: 0 }
    expect(placeAt(keep, none, 0)).toEqual({ raw: 1 })
    expect(placeAt(keep, none, 3.5)).toEqual({ raw: 7 })
    expect(placeAt(keep, none, 9)).toEqual({ raw: 7.999 })
  })

  it("keeps his recording on his nearest moment under a clip", () => {
    expect(nearestRaw(keep, 'before')).toBe(1)
    expect(nearestRaw(keep, 'after')).toBe(7.999)
  })
})

describe("the clips at a video's ends, as the questions page keeps them", () => {
  it("takes the video's own pick over its angle's, and none for 'none' - as clips.clipFor", () => {
    const angle = { before: 'angle-hook' }
    expect(endClipId({ picks: {}, mute: {} }, angle, 'before')).toBe('angle-hook')
    expect(endClipId({ picks: { before: 'mine' }, mute: {} }, angle, 'before')).toBe('mine')
    expect(endClipId({ picks: { before: 'none' }, mute: {} }, angle, 'before')).toBeNull()
    expect(endClipId({ picks: {}, mute: {} }, angle, 'after')).toBeNull()
    for (const pick of [undefined, 'none', 'mine'])
      for (const own of [undefined, 'angle-hook']) expect(endClipId({ picks: { before: pick }, mute: {} }, { before: own }, 'before')).toBe(clipFor(pick, own))
  })

  it("takes one off with 'none' over its angle's, with no pick at all otherwise", () => {
    expect(offPick({ before: 'angle-hook' }, 'before')).toBe('none')
    expect(offPick({}, 'before')).toBeUndefined()
    expect(offPick({ before: 'angle-hook' }, 'after')).toBeUndefined()
  })

  it('starts from its own picks and the sound each end plays with', () => {
    const muted = (place: string) => place === 'after'
    expect(endStateOf({ before: 'b1', cues: 'none', mute: { after: true } }, muted)).toEqual({ picks: { before: 'b1' }, mute: { before: false, after: true } })
    expect(endStateOf(undefined, () => false)).toEqual({ picks: {}, mute: { before: false, after: false } })
  })

  it("writes its picks, and a sound only where he changed it - the angle's videos in the middle kept", () => {
    const was = { before: 'b1', cues: 'none' as const }
    const muted = () => false
    expect(withEnds(was, { picks: { before: 'b1', after: 'a1' }, mute: { before: false, after: false } }, muted)).toEqual({
      clips: { before: 'b1', after: 'a1', cues: 'none' },
      sound: [],
    })
    expect(withEnds(was, { picks: { before: 'b1' }, mute: { before: true, after: false } }, muted)).toEqual({
      clips: { before: 'b1', cues: 'none', mute: { before: true } },
      sound: ['before'],
    })
    // Taken off, nothing else set: nothing kept.
    expect(withEnds({ before: 'b1' }, { picks: {}, mute: {} }, muted)).toEqual({ clips: undefined, sound: [] })
    // "none" over the angle's is kept.
    expect(withEnds(undefined, { picks: { before: 'none' }, mute: {} }, muted)).toEqual({ clips: { before: 'none' }, sound: [] })
    // Its sound set back as it was for the angle: kept as his own for this video.
    expect(withEnds({ mute: { after: true } }, { picks: { after: 'a1' }, mute: { after: false } }, (place) => place === 'after')).toEqual({
      clips: { after: 'a1', mute: { after: false } },
      sound: ['after'],
    })
  })
})
