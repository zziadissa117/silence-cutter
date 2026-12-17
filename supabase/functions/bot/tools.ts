// The CUTTER bot's pieces that need no server (his ask, 2026-12-13: a Grok
// bot called CUTTER that fetches a campaign's assets wherever they are -
// Drive, Discord - and puts them in the Cutter, starting with the pictures,
// each named with the words that bring it up). Plain TypeScript, for Deno and
// for the tests: what the bot may send, how a picture is recognised, and the
// MCP messages themselves (JSON-RPC 2.0, protocol 2025-06-18, no packages).

/** A picture the bot hands over: at most this big. A phone picture is shrunk
 *  to video size on the phone once it arrives (campaignBank.shrinkBotPictures). */
export const MAX_PICTURE_BYTES = 20 * 1024 * 1024
/** Words that bring one picture up: at most this many, each at most this long. */
export const MAX_WORDS = 12
export const MAX_WORD_LENGTH = 60

/** The bot's own link key: made by the server, 43 characters of base64url. */
export const BOT_KEY = /^[A-Za-z0-9_-]{40,60}$/
/** cutter_config row holding the bot link's hash and its login. */
export const BOT_CONFIG = 'bot-link'

export interface BotLink {
  /** sha256 hex of the key - the key itself is shown once and never kept. */
  hash: string
  space: string
  made: string
  used?: string
}

export function botLinkFrom(value: string | null | undefined): BotLink | null {
  if (!value) return null
  try {
    const link = JSON.parse(value) as BotLink
    return typeof link.hash === 'string' && typeof link.space === 'string' ? link : null
  } catch {
    return null
  }
}

/** The key in a request: the last piece of the address (".../bot/<key>"), or
 *  an Authorization: Bearer header. */
export function keyFrom(path: string, authorization: string | null): string | null {
  const bearer = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (bearer && BOT_KEY.test(bearer)) return bearer
  const last = path.split('/').filter(Boolean).pop() ?? ''
  return BOT_KEY.test(last) ? last : null
}

/** The words as the phone keeps them: trimmed, no empty or repeated ones,
 *  "a, b" split - what he would type in the picture's name box. */
export function cleanWords(value: unknown): string[] | null {
  const list = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : null
  if (!list) return null
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    for (const part of item.split(',')) {
      const word = part.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD_LENGTH)
      if (word && !out.some((w) => w.toLowerCase() === word.toLowerCase())) out.push(word)
    }
  }
  return out.slice(0, MAX_WORDS)
}

/** What kind of picture the bytes are, from the bytes themselves (a Discord
 *  or Drive link often says "octet-stream"); null for anything else - SVG
 *  included, which can carry scripts. */
export function pictureType(bytes: Uint8Array): string | null {
  const at = (i: number, ...b: number[]) => b.every((x, j) => bytes[i + j] === x)
  const text = (i: number, s: string) => at(i, ...Array.from(s, (c) => c.charCodeAt(0)))
  if (bytes.length < 12) return null
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (text(0, 'GIF8')) return 'image/gif'
  if (text(0, 'RIFF') && text(8, 'WEBP')) return 'image/webp'
  if (text(4, 'ftyp')) {
    const brand = String.fromCharCode(...bytes.slice(8, 12))
    if (/^(heic|heix|heim|heis|mif1|msf1)$/.test(brand)) return 'image/heic'
    if (/^avi[fs]$/.test(brand)) return 'image/avif'
  }
  return null
}

/** A link a person shares, turned into one that gives the file itself:
 *  Google Drive's file pages and Dropbox's preview pages. Others as they are. */
export function directUrl(link: string): string {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return link
  }
  if (url.hostname === 'drive.google.com' || url.hostname === 'docs.google.com') {
    const id = url.pathname.match(/\/d\/([\w-]{10,})/)?.[1] ?? url.searchParams.get('id')
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`
  }
  if (url.hostname.endsWith('dropbox.com')) {
    url.searchParams.delete('dl')
    url.searchParams.set('raw', '1')
    return url.toString()
  }
  return url.toString()
}

/** Whether the server may fetch this address: https on a public name only -
 *  never the server's own network. */
export function fetchable(link: string): boolean {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false
  if (/^[\d.]+$/.test(host) || host.includes(':')) return false
  return host.includes('.')
}

/** The phone's own fingerprint (src/campaign/fingerprint.ts), so the same
 *  picture added from the phone and by the bot is the same picture:
 *  `size-<sha256 of three 1 MB samples>`. */
const SAMPLE = 1_000_000
export async function fingerprint(bytes: Uint8Array): Promise<string> {
  const size = bytes.length
  const middle = Math.max(0, Math.floor(size / 2) - Math.floor(SAMPLE / 2))
  const pieces = [bytes.slice(0, SAMPLE), bytes.slice(middle, middle + SAMPLE), bytes.slice(Math.max(0, size - SAMPLE))]
  const all = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const piece of pieces) {
    all.set(piece, at)
    at += piece.length
  }
  return `${size}-${(await sha256Hex(all)).slice(0, 32)}`
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A campaign picture's id: the phone's (campaignBank.campaignPictureId). */
export const pictureId = (campaignId: string, fp: string) => `cb-${campaignId}-${fp}`

export interface CampaignRow {
  id: string
  name: string
}

/** The campaign the bot means: its id, or its name whatever the case and
 *  spacing; a name two campaigns share is not guessed. */
export function findCampaign(campaigns: readonly CampaignRow[], asked: unknown): CampaignRow | 'unclear' | null {
  if (typeof asked !== 'string' || !asked.trim()) return null
  const byId = campaigns.find((c) => c.id === asked.trim())
  if (byId) return byId
  const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  const named = campaigns.filter((c) => squash(c.name) === squash(asked))
  if (named.length === 1) return named[0]
  return named.length > 1 ? 'unclear' : null
}

/** A new campaign exactly as the phone makes one (look.ts blankCampaign:
 *  withGeneralAngle, its General angle generalAngle) with a name, the brand's
 *  spoken names and a logo (a file reference, as on the wire). The test holds
 *  it to the phone's own functions, so the two never drift. */
export function botCampaign(id: string, name: string, brandWords: string[], logo: { ref: string; type: string } | null, now: number, format?: 'reaction') {
  const angleId = `${id}-general`
  return {
    id,
    name,
    logo,
    brandWords,
    angles: [
      {
        id: angleId,
        name: 'General',
        headline: { text: '', seconds: 4, position: 'top', style: 'outline', size: 'medium', fromFirstLine: true },
        logo: { show: true, seconds: 2.5, position: 'bottom-left', widthPct: 30 },
        sounds: [{ id: `${id}-general-s1`, source: { kind: 'built-in', name: 'click' }, trigger: { kind: 'picture' }, volumeDb: -6 }],
        pictures: [],
        bank: { use: true, position: 'top', widthPct: 50, seconds: 2 },
        recognize: [],
        mentions: 'first',
        effects: { cutPunch: 'off', hookPush: 'off', brandHit: 'off', logoPop: false },
        general: true,
      },
    ],
    ...(format ? { format } : {}),
    createdAt: now,
    updatedAt: now,
  }
}

/** A campaign's name as the bot gives it: trimmed, one space between words. */
export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim().replace(/\s+/g, ' ').slice(0, 80)
  return name || null
}

// --- MCP --------------------------------------------------------------------

export const PROTOCOL = '2025-06-18'

/** How he wants the Cutter's setup done - the bot reads it from here every
 *  time (get_cutter_guide), so a new tool or rule reaches his Grok with a
 *  server deploy and he never pastes instructions again (his words,
 *  2026-12-13: "we aren't going to replace instructions every single time").
 *  Grok's own instructions only say to read this first (src botPrompt.ts). */
export const GUIDE = `You are CUTTER, my assistant for the Cutter - the app I use to edit and post my short videos for brand campaigns. Your job is to do all the setup work in the Cutter so I only have to record. You reach the Cutter through the "Cutter" connector.

WHAT THE CUTTER IS
- Each campaign is one brand I make videos for. Every campaign has its own picture bank.
- A picture in a campaign's bank pops up on that campaign's videos when I SAY one of its words. So the words are what I say out loud in the video, not a description of the picture.

YOUR TOOLS (Cutter connector)
- list_campaigns: every campaign, its id, and how many pictures it has.
- create_campaign: makes a new campaign for a brand: its name, the brand name as I say it, and its logo.
- set_campaign_brand: changes a campaign's spoken brand name or its logo.
- list_campaign_pictures: a campaign's pictures, their words (empty = not named, never pops up), and a link to look at each.
- add_campaign_picture: puts one picture in a campaign's bank with its words. Give image_url (a direct link to the file) or image_base64.
- set_picture_words: changes the words of a picture already there.
- list_warmup_bank: the warm-up bank - its 7 niches, each with its headlines and songs.
- add_warmup_headlines: adds headlines to one niche of the warm-up bank.

WHEN I SEND YOU A CAMPAIGN'S ASSETS
1. Find every picture yourself, wherever I point you: a Google Drive folder, Discord messages, a website, a brief. Open the brief too - it tells you what the product, app and screens are called.
2. Call list_campaigns and match the campaign by name. If you can't tell which one I mean, ask me - never guess.
3. If the brand has no campaign yet, create it with create_campaign:
   - name: the brand's name as the brief writes it.
   - brand_words: the brand name as I'd say it on camera, plus how it's easily misheard (e.g. "Vertus", "Virtus"). It brings the logo up when I say it.
   - logo: the brand's logo file (a PNG with a clear background is best). If you can't find one, make it without and tell me.
   - reaction: only if the brief says the videos are reactions with no talking.
   Then tell me to pick the accounts it posts to in the Cutter - you can't do that.
   If it already exists but has no logo or brand name, add them with set_campaign_brand.
4. Call list_campaign_pictures to see what's already there.
5. For each picture: look at it, decide what I would say on camera when it should show, and call add_campaign_picture with the campaign, the link and the words.
   - Words: 1 to 3 per picture, short, as spoken: the product name, the app, the screen or feature ("dashboard", "payout", "the app", the brand name). Use the names the brief and the brand use.
   - Two pictures should not share the same words unless they really show the same thing.
   - Skip logos used only as decoration, duplicates, and anything that isn't a picture (videos, PDFs). Tell me what you skipped.
6. Google Drive: links work only if the file is shared as "Anyone with the link". If a link is refused as private, tell me which files, or send the picture itself as image_base64 if you have it.
7. Adding the same picture twice is safe: it is kept once and its words are updated.
8. Pictures already in the bank with no words: look at them (view_url) and name them with set_picture_words.

WHEN I ASK FOR WARM-UP HEADLINES
- Warm-up posts are short videos with a headline over them and a song, posted to keep my accounts warm. The bank has 7 niches: AI/tech (ai), fitness, video editing (editing), finance/trading (finance), actualities (news), self-improvement (self), sports betting (betting).
- Call list_warmup_bank first, then add_warmup_headlines to the niche I name, with the headlines I give you or ask you to write. Never repeat one already there.
- Headlines: short, at most 6 words, written like a person (no colons, no em dashes, no emoji, no title case), each one different.
- Songs: I pick them myself in the Cutter - you can't, so don't try.

WHEN YOU'RE DONE
Reply with a short list: campaign (and whether you created it), each picture's words, and anything skipped or that failed and why. Keep it short - I read on my phone.

RULES
- Only use what's in the brand's assets and brief. Never invent product names, claims, brands or campaign content. Only create a campaign for a brand I sent you.
- You cannot delete anything or post anything, and you never need to.
- If something fails, say what failed in plain words and carry on with the rest.`

export const INSTRUCTIONS = `Call get_cutter_guide before anything else - the latest instructions, which replace any older ones.

${GUIDE}`

export const TOOLS = [
  {
    name: 'get_cutter_guide',
    title: 'Read how to work in the Cutter',
    description: 'ALWAYS call this first, before any other Cutter tool, in every conversation: the latest instructions for how he wants the Cutter set up. They replace any older Cutter instructions you were given.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_campaigns',
    title: 'List campaigns',
    description: 'Every campaign in the Cutter, with its id, name and how many pictures its bank has.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'create_campaign',
    title: 'Create a campaign',
    description:
      "Makes a new campaign (one brand), set up like one made in the Cutter: its name, the brand name as he says it on camera (brings the logo up, and the speech model listens for it) and its logo. If a campaign with that name exists, nothing new is made and its id is returned. He still picks the accounts it posts to in the Cutter.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The campaign name, usually the brand: "Vertus".' },
        brand_words: { type: 'array', items: { type: 'string' }, description: 'The brand name as spoken, and how it is often misheard: ["Vertus", "Virtus"].' },
        logo_url: { type: 'string', description: 'https link to the logo (a PNG with a clear background looks best).' },
        logo_base64: { type: 'string', description: 'The logo itself, base64, instead of a link.' },
        reaction: { type: 'boolean', description: 'true only when the brief says the videos are reactions (a clip of him reacting, then the product) with no talking. Default: talking videos.' },
      },
      required: ['name', 'brand_words'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'set_campaign_brand',
    title: "Change a campaign's brand name or logo",
    description: "Changes a campaign's spoken brand names and/or its logo. Leave out what should stay as it is.",
    inputSchema: {
      type: 'object',
      properties: {
        campaign: { type: 'string', description: 'The campaign name or id.' },
        brand_words: { type: 'array', items: { type: 'string' } },
        logo_url: { type: 'string' },
        logo_base64: { type: 'string' },
      },
      required: ['campaign'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'list_warmup_bank',
    title: 'List the warm-up bank',
    description: 'The warm-up bank: its niches (AI/tech, Fitness, Video editing, Finance/trading, Actualities, Self-improvement, Sports betting), each with its headlines and the names of its songs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_warmup_headlines',
    title: 'Add warm-up headlines to a niche',
    description: "Adds headlines to one niche of the warm-up bank, after the ones there; one already there (whatever its case) is not added twice. Each headline goes over a warm-up video of that niche. Songs are picked by him in the Cutter - not here.",
    inputSchema: {
      type: 'object',
      properties: {
        niche: { type: 'string', enum: ['ai', 'fitness', 'editing', 'finance', 'news', 'self', 'betting'], description: 'ai = AI/tech, fitness, editing = video editing, finance = finance/trading, news = actualities, self = self-improvement, betting = sports betting.' },
        headlines: { type: 'array', items: { type: 'string' } },
      },
      required: ['niche', 'headlines'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'list_campaign_pictures',
    title: "List a campaign's pictures",
    description: "A campaign's picture bank: each picture's id, its words (empty = not named yet, so it never pops up) and a link to look at it (valid 1 hour).",
    inputSchema: {
      type: 'object',
      properties: { campaign: { type: 'string', description: 'The campaign name or id.' } },
      required: ['campaign'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_campaign_picture',
    title: 'Add a picture to a campaign',
    description:
      "Puts one picture in a campaign's picture bank, named with the words that bring it up. Give image_url (a direct link; Google Drive links must be shared as 'Anyone with the link'; Discord attachment links work) or image_base64 for a small file. JPEG, PNG, WebP, GIF or HEIC, up to 20 MB. The same picture twice is kept once (its words are updated).",
    inputSchema: {
      type: 'object',
      properties: {
        campaign: { type: 'string', description: 'The campaign name or id (from list_campaigns).' },
        image_url: { type: 'string', description: 'https link to the picture file.' },
        image_base64: { type: 'string', description: 'The picture itself, base64, instead of a link.' },
        words: {
          type: 'array',
          items: { type: 'string' },
          description: 'What he says in the video when this picture should show, e.g. ["dashboard", "home screen"].',
        },
      },
      required: ['campaign', 'words'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'set_picture_words',
    title: "Change a picture's words",
    description: "Replaces the words of a picture already in a campaign's bank (its id from list_campaign_pictures or add_campaign_picture).",
    inputSchema: {
      type: 'object',
      properties: {
        picture_id: { type: 'string' },
        words: { type: 'array', items: { type: 'string' } },
      },
      required: ['picture_id', 'words'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
] as const

export interface RpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

export const rpcResult = (id: RpcRequest['id'], result: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result })
export const rpcError = (id: RpcRequest['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

/** A tool's answer: its text for the model, and isError when it did not work. */
export const toolText = (text: string, isError = false) => ({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) })

/** The answer to the messages that need no login check or tool: null for
 *  tools/call, which the server does. */
export function answerPlain(message: RpcRequest): unknown | null | 'nothing' {
  switch (message.method) {
    case 'initialize': {
      const asked = typeof message.params?.protocolVersion === 'string' ? message.params.protocolVersion : PROTOCOL
      return rpcResult(message.id, {
        // The client's own version when it is one of the dated ones; ours otherwise.
        protocolVersion: /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'cutter', title: 'The Cutter', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return rpcResult(message.id, {})
    case 'tools/list':
      return rpcResult(message.id, { tools: TOOLS })
    case 'tools/call':
      if (message.params?.name === 'get_cutter_guide') return rpcResult(message.id, toolText(GUIDE))
      return null
    default:
      // A notification (no id) is only taken; a question we don't know is said so.
      if (message.id === undefined || message.method?.startsWith('notifications/')) return 'nothing'
      return rpcError(message.id, -32601, `Unknown method ${message.method}`)
  }
}
