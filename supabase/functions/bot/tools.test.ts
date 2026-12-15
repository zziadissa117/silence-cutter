// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { fingerprint as phoneFingerprint } from '../../../src/campaign/fingerprint'
import { blankCampaign, withGeneralAngle } from '../../../src/campaign/look'
import {
  BOT_KEY,
  GUIDE,
  TOOLS,
  answerPlain,
  botCampaign,
  cleanName,
  cleanWords,
  directUrl,
  fetchable,
  findCampaign,
  fingerprint,
  keyFrom,
  pictureId,
  pictureType,
} from './tools'

const key = 'A'.repeat(43)

describe('the bot link key', () => {
  it('is read from the end of the address or a Bearer header', () => {
    expect(keyFrom(`/bot/${key}`, null)).toBe(key)
    expect(keyFrom(`/functions/v1/bot/${key}/`, null)).toBe(key)
    expect(keyFrom('/bot', `Bearer ${key}`)).toBe(key)
    expect(keyFrom('/bot', null)).toBeNull()
    expect(keyFrom('/bot/short', null)).toBeNull()
    expect(BOT_KEY.test('../../etc')).toBe(false)
  })
})

describe('words that bring a picture up', () => {
  it('are kept as he would type them: trimmed, once each, commas split', () => {
    expect(cleanWords(['  Dashboard ', 'dashboard', 'payout,  home   screen'])).toEqual(['Dashboard', 'payout', 'home screen'])
    expect(cleanWords('a, b')).toEqual(['a', 'b'])
    expect(cleanWords([1, '', ' '])).toEqual([])
    expect(cleanWords(42)).toBeNull()
    expect(cleanWords(Array.from({ length: 30 }, (_, i) => `w${i}`))).toHaveLength(12)
  })
})

describe('a picture, told from its bytes', () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)])
  const text = (s: string, at = 0) => {
    const out = new Uint8Array(32)
    out.set(Array.from(s, (c) => c.charCodeAt(0)), at)
    return out
  }
  it('takes JPEG, PNG, GIF, WebP and HEIC', () => {
    expect(pictureType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
    expect(pictureType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png')
    expect(pictureType(text('GIF89a'))).toBe('image/gif')
    const webp = text('RIFF')
    webp.set(Array.from('WEBP', (c) => c.charCodeAt(0)), 8)
    expect(pictureType(webp)).toBe('image/webp')
    expect(pictureType(text('ftypheic', 4))).toBe('image/heic')
  })
  it('turns away a web page, an SVG and a video', () => {
    expect(pictureType(text('<!DOCTYPE html>'))).toBeNull()
    expect(pictureType(text('<svg xmlns='))).toBeNull()
    expect(pictureType(text('ftypisom', 4))).toBeNull()
  })
})

describe('links', () => {
  it('turns a Drive file page into the file itself', () => {
    expect(directUrl('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing')).toBe('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK')
    expect(directUrl('https://drive.google.com/open?id=1AbCdEfGhIjK')).toBe('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK')
    expect(directUrl('https://www.dropbox.com/s/x/a.png?dl=0')).toBe('https://www.dropbox.com/s/x/a.png?raw=1')
    expect(directUrl('https://cdn.discordapp.com/attachments/1/2/a.png?ex=1')).toBe('https://cdn.discordapp.com/attachments/1/2/a.png?ex=1')
  })
  it('fetches only public https addresses', () => {
    expect(fetchable('https://cdn.discordapp.com/a.png')).toBe(true)
    expect(fetchable('http://example.com/a.png')).toBe(false)
    expect(fetchable('https://localhost/a.png')).toBe(false)
    expect(fetchable('https://127.0.0.1/a.png')).toBe(false)
    expect(fetchable('https://[::1]/a.png')).toBe(false)
    expect(fetchable('https://db.internal/a')).toBe(false)
    expect(fetchable('https://user:pw@example.com/a')).toBe(false)
    expect(fetchable('not a link')).toBe(false)
  })
})

describe('the same picture from the phone and from the bot', () => {
  it('gets the same id', async () => {
    const big = new Uint8Array(3_500_000).map((_, i) => (i * 31) % 251)
    const small = new Uint8Array(5000).map((_, i) => i % 7)
    for (const bytes of [big, small]) {
      expect(await fingerprint(bytes)).toBe(await phoneFingerprint(new Blob([bytes])))
    }
    expect(pictureId('c1', '10-ab')).toBe('cb-c1-10-ab')
  })
})

describe('the campaign the bot names', () => {
  const campaigns = [
    { id: 'c1', name: 'Moon Brew' },
    { id: 'c2', name: 'Vertus' },
    { id: 'c3', name: 'vertus' },
  ]
  it('is found by id or by name, whatever the case and spaces', () => {
    expect(findCampaign(campaigns, 'c1')).toEqual(campaigns[0])
    expect(findCampaign(campaigns, '  moon   brew ')).toEqual(campaigns[0])
  })
  it('is never guessed', () => {
    expect(findCampaign(campaigns, 'Vertus')).toBe('unclear')
    expect(findCampaign(campaigns, 'Nope')).toBeNull()
    expect(findCampaign(campaigns, '')).toBeNull()
  })
})

describe('the MCP messages', () => {
  it('starts a session with its tools and instructions', () => {
    const init = answerPlain({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) as { result: Record<string, unknown> }
    expect(init.result.protocolVersion).toBe('2025-03-26')
    expect(init.result.capabilities).toEqual({ tools: { listChanged: false } })
    expect(typeof init.result.instructions).toBe('string')
    const list = answerPlain({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string }[] } }
    expect(list.result.tools.map((t) => t.name)).toEqual(['get_cutter_guide', 'list_campaigns', 'create_campaign', 'set_campaign_brand', 'list_warmup_bank', 'add_warmup_headlines', 'list_campaign_pictures', 'add_campaign_picture', 'set_picture_words'])
  })
  it('hands Grok the latest guide itself, first, so he never pastes instructions again', () => {
    const guide = answerPlain({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_cutter_guide', arguments: {} } }) as { result: { content: { text: string }[] } }
    expect(guide.result.content[0].text).toBe(GUIDE)
    expect(GUIDE).toContain('create_campaign')
    expect(TOOLS[0].name).toBe('get_cutter_guide')
    // Every tool the server has is in the guide.
    for (const tool of TOOLS.slice(1)) expect(GUIDE).toContain(tool.name)
  })
  it('offers nothing that deletes or posts', () => {
    expect(TOOLS.every((t) => !/delete|remove|post/i.test(t.name))).toBe(true)
  })
  it('takes notifications quietly, says so for an unknown question, and leaves tools/call to the server', () => {
    expect(answerPlain({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBe('nothing')
    expect(answerPlain({ jsonrpc: '2.0', id: 3, method: 'resources/list' })).toMatchObject({ error: { code: -32601 } })
    expect(answerPlain({ jsonrpc: '2.0', id: 4, method: 'tools/call' })).toBeNull()
  })
})

describe('a campaign the bot makes', () => {
  it('is exactly the campaign the phone makes, with its name, brand words and dates', () => {
    const phone = { ...withGeneralAngle(blankCampaign('c1')), name: 'Vertus', brandWords: ['Vertus', 'Virtus'], createdAt: 5, updatedAt: 5 }
    expect(botCampaign('c1', 'Vertus', ['Vertus', 'Virtus'], null, 5)).toEqual(phone)
  })
  it('carries its logo as a file reference, and reaction only when asked', () => {
    const logo = { ref: 'a'.repeat(64), type: 'image/png' }
    expect(botCampaign('c1', 'V', [], logo, 1).logo).toEqual(logo)
    expect(botCampaign('c1', 'V', [], null, 1, 'reaction').format).toBe('reaction')
    expect('format' in botCampaign('c1', 'V', [], null, 1)).toBe(false)
  })
  it('takes a name trimmed, never an empty one', () => {
    expect(cleanName('  Moon   Brew ')).toBe('Moon Brew')
    expect(cleanName('  ')).toBeNull()
    expect(cleanName(3)).toBeNull()
  })
})
