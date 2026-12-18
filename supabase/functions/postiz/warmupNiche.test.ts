import { describe, expect, it } from 'vitest'

import { readFrom } from './warmupNiche.ts'

describe("a dropped warm-up's read", () => {
  it('keeps a done post’s headline, made safe', () => {
    const read = readFrom({ niche: 'ai', headline: { text: ' POV: AI did my homework ', style: 'box', outlineColor: '#FF0000', size: 'large', x: 2, y: -1 } })
    expect(read).toEqual({ niche: 'ai', headline: { text: 'POV: AI did my homework', style: 'box', outlineColor: '#ff0000', size: 'large', x: 0.95, y: 0.05 } })
  })
  it('a raw clip has no headline, and a made-up niche is none', () => {
    expect(readFrom({ niche: 'ai', headline: { text: '', style: 'outline', outlineColor: '#000000', size: 'medium', x: 0.5, y: 0.3 } })).toEqual({ niche: 'ai', headline: null })
    expect(readFrom({ niche: 'cooking', headline: null })).toEqual({ niche: null, headline: null })
    expect(readFrom(null)).toEqual({ niche: null, headline: null })
  })
  it('falls back to a plain outline in the upper third when unsure', () => {
    const read = readFrom({ niche: 'self', headline: { text: 'Do it', style: 'weird', outlineColor: 'black', size: '?', x: 'a' } })
    expect(read.headline).toEqual({ text: 'Do it', style: 'outline', outlineColor: '#000000', size: 'medium', x: 0.5, y: 0.3 })
  })
})
