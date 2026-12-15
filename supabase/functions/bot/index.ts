// The CUTTER bot's door: an MCP server (his ask, 2026-12-13, his OK to build
// it the same day) that his Grok bot connects to as a custom connector. It can
// list the campaigns, make a campaign and set its brand name and logo, list a
// campaign's pictures, add a picture to a campaign's picture bank and change a
// picture's words - nothing else: no deleting, no posting, no batches, never a
// video or recording.
//
// The way in is the bot link the owner makes in Settings -> CUTTER bot
// (cutter `bot-link`): `.../functions/v1/bot/<key>`. Only the key's hash is
// kept (cutter_config `bot-link`, with the login it works for); Turn off
// removes it and the link stops at once; a new link replaces the old one.
// Deployed with verify_jwt off: the key is checked here.
//
// A picture is written exactly as a phone would write it - its file at
// <space>/<sha256> in cutter-files, its row kind 'bank' in cutter_items - so
// every phone of the login takes it on its next sync, and shrinks it to video
// size there (campaignBank.shrinkBotPictures; `fromBot` marks it).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import {
  BOT_CONFIG,
  MAX_PICTURE_BYTES,
  answerPlain,
  botCampaign,
  botLinkFrom,
  cleanName,
  cleanWords,
  directUrl,
  fetchable,
  findCampaign,
  fingerprint,
  keyFrom,
  pictureId,
  pictureType,
  rpcError,
  rpcResult,
  sha256Hex,
  toolText,
  type CampaignRow,
  type RpcRequest,
} from './tools.ts'
import { WARM_BANK_KEY, bankFrom, isNiche, withHeadlines } from '../cutter/warmbank.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BUCKET = 'cutter-files'
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-session-id, mcp-protocol-version, accept',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

/** The login the key is for, or null. Notes when it was last used. */
async function spaceForKey(key: string | null): Promise<string | null> {
  if (!key) return null
  const { data, error } = await db.from('cutter_config').select('value').eq('key', BOT_CONFIG).maybeSingle()
  if (error) throw new Error('busy')
  const link = botLinkFrom(data?.value as string | undefined)
  if (!link) return null
  const hash = await sha256Hex(new TextEncoder().encode(key))
  if (hash.length !== link.hash.length) return null
  let diff = 0
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ link.hash.charCodeAt(i)
  if (diff !== 0) return null
  if (!link.used || Date.now() - Date.parse(link.used) > 10 * 60_000) {
    await db.from('cutter_config').update({ value: JSON.stringify({ ...link, used: new Date().toISOString() }) }).eq('key', BOT_CONFIG)
  }
  return link.space
}

interface ItemRow {
  id: string
  data: Record<string, unknown> | null
  deleted: boolean
}

async function campaignsOf(space: string): Promise<CampaignRow[]> {
  const { data, error } = await db.from('cutter_items').select('id, data, deleted').eq('space_id', space).eq('kind', 'campaign').eq('deleted', false).limit(2000)
  if (error) throw new Error('The Cutter could not read the campaigns just now. Try again.')
  return ((data ?? []) as ItemRow[])
    .filter((row) => row.data && !row.data.general)
    .map((row) => ({ id: row.id, name: typeof row.data!.name === 'string' ? (row.data!.name as string) : row.id }))
}

async function picturesOf(space: string, campaignId?: string): Promise<ItemRow[]> {
  let query = db.from('cutter_items').select('id, data, deleted').eq('space_id', space).eq('kind', 'bank').eq('deleted', false).limit(5000)
  if (campaignId) query = query.like('id', `cb-${campaignId}-%`)
  const { data, error } = await query
  if (error) throw new Error('The Cutter could not read the picture bank just now. Try again.')
  return ((data ?? []) as ItemRow[]).filter((row) => row.data && (!campaignId || row.data.campaignId === campaignId))
}

async function campaignFor(space: string, asked: unknown): Promise<CampaignRow> {
  const campaigns = await campaignsOf(space)
  const found = findCampaign(campaigns, asked)
  if (found === 'unclear') throw new Error(`Two campaigns are called "${asked}" - use its id from list_campaigns.`)
  if (!found) throw new Error(`No campaign "${asked}". The campaigns are: ${campaigns.map((c) => c.name).join(', ') || 'none yet - he makes them in the Cutter'}.`)
  return found
}

/** The picture at a link: followed through at most 5 redirects, each to a
 *  public https address, at most MAX_PICTURE_BYTES. */
async function fetchPicture(link: string): Promise<Uint8Array> {
  let url = directUrl(link)
  for (let hop = 0; hop < 6; hop++) {
    if (!fetchable(url)) throw new Error('That link is not a public https link to a file.')
    const response = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'Cutter/1.0' } })
    const next = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel()
      url = new URL(next, url).toString()
      continue
    }
    if (!response.ok) throw new Error(`The link answered ${response.status}${response.status === 403 || response.status === 401 ? ' - it is private. Share it as "Anyone with the link" or send the picture itself.' : '.'}`)
    const length = Number(response.headers.get('content-length'))
    if (length > MAX_PICTURE_BYTES) throw new Error('That picture is bigger than 20 MB.')
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length > MAX_PICTURE_BYTES) throw new Error('That picture is bigger than 20 MB.')
    return bytes
  }
  throw new Error('That link sends on too many times.')
}

function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (clean.length * 0.75 > MAX_PICTURE_BYTES) throw new Error('That picture is bigger than 20 MB.')
  return Uint8Array.from(atob(clean), (c) => c.charCodeAt(0))
}

/** The picture a tool was given - its link or its base64 - checked to be
 *  one; null when it was given neither. */
async function pictureFrom(url: unknown, base64: unknown): Promise<{ bytes: Uint8Array; type: string } | null> {
  let bytes: Uint8Array
  if (typeof url === 'string' && url.trim()) bytes = await fetchPicture(url)
  else if (typeof base64 === 'string' && base64.trim()) bytes = fromBase64(base64)
  else return null
  const type = pictureType(bytes)
  if (!type) {
    const looksLikePage = /^\s*</.test(new TextDecoder().decode(bytes.slice(0, 64)))
    throw new Error(looksLikePage
      ? 'That link gave a web page, not a picture. For Google Drive, share the file as "Anyone with the link"; otherwise send a direct link to the image file.'
      : 'That is not a picture the Cutter takes (JPEG, PNG, WebP, GIF or HEIC).')
  }
  return { bytes, type }
}

/** The file kept where the phones fetch it: <space>/<sha256>. Its reference. */
async function keepFile(space: string, bytes: Uint8Array, type: string): Promise<{ ref: string; type: string }> {
  const sha = await sha256Hex(bytes)
  const { error } = await db.storage.from(BUCKET).upload(`${space}/${sha}`, bytes, { contentType: type, upsert: false, cacheControl: '31536000' })
  if (error && !/duplicate|already exists/i.test(error.message)) throw new Error('The Cutter could not keep the picture just now. Try again.')
  return { ref: sha, type }
}

async function addPicture(space: string, args: Record<string, unknown>): Promise<string> {
  const campaign = await campaignFor(space, args.campaign)
  const words = cleanWords(args.words)
  if (!words || words.length === 0) throw new Error('Give the words he says when this picture should show, e.g. ["dashboard"].')
  const picture = await pictureFrom(args.image_url, args.image_base64)
  if (!picture) throw new Error('Give image_url (a link to the picture) or image_base64.')
  const { bytes, type } = picture
  const id = pictureId(campaign.id, await fingerprint(bytes))
  const now = Date.now()
  const { data: there } = await db.from('cutter_items').select('data, deleted').eq('space_id', space).eq('kind', 'bank').eq('id', id).maybeSingle()
  const before = there && !there.deleted ? (there.data as Record<string, unknown> | null) : null
  if (before) {
    await db.from('cutter_items').update({ data: { ...before, words, updatedAt: now }, updated_at: now, server_at: new Date(now).toISOString() }).eq('space_id', space).eq('kind', 'bank').eq('id', id)
    return JSON.stringify({ ok: true, picture_id: id, campaign: campaign.name, words, note: 'Already in this campaign - kept once, words updated.' })
  }
  const image = await keepFile(space, bytes, type)
  const row = {
    id,
    image,
    words,
    addedAt: now,
    campaignId: campaign.id,
    updatedAt: now,
    fromBot: true,
  }
  const { error } = await db
    .from('cutter_items')
    .upsert({ space_id: space, kind: 'bank', id, data: row, updated_at: now, deleted: false, server_at: new Date(now).toISOString() }, { onConflict: 'space_id,kind,id' })
  if (error) throw new Error('The Cutter could not save the picture just now. Try again.')
  return JSON.stringify({ ok: true, picture_id: id, campaign: campaign.name, words })
}

async function setWords(space: string, args: Record<string, unknown>): Promise<string> {
  const id = typeof args.picture_id === 'string' && /^cb-[\w.-]{1,190}$/.test(args.picture_id) ? args.picture_id : null
  const words = cleanWords(args.words)
  if (!id) throw new Error('Which picture? Give its picture_id from list_campaign_pictures.')
  if (!words) throw new Error('Give the words as a list.')
  const { data } = await db.from('cutter_items').select('data, deleted').eq('space_id', space).eq('kind', 'bank').eq('id', id).maybeSingle()
  if (!data || data.deleted || !data.data) throw new Error('No picture with that id.')
  const now = Date.now()
  await db.from('cutter_items').update({ data: { ...(data.data as Record<string, unknown>), words, updatedAt: now }, updated_at: now, server_at: new Date(now).toISOString() }).eq('space_id', space).eq('kind', 'bank').eq('id', id)
  return JSON.stringify({ ok: true, picture_id: id, words })
}

async function createCampaign(space: string, args: Record<string, unknown>): Promise<string> {
  const name = cleanName(args.name)
  if (!name) throw new Error('Give the campaign a name - usually the brand.')
  const brandWords = cleanWords(args.brand_words) ?? []
  const campaigns = await campaignsOf(space)
  const there = findCampaign(campaigns, name)
  if (there && there !== 'unclear') return JSON.stringify({ ok: true, campaign_id: there.id, name: there.name, note: 'A campaign with this name is already there - nothing new made. Use set_campaign_brand to change its brand name or logo.' })
  if (there === 'unclear') throw new Error(`More than one campaign is called "${name}" already.`)
  const logoFile = await pictureFrom(args.logo_url, args.logo_base64)
  const logo = logoFile ? await keepFile(space, logoFile.bytes, logoFile.type) : null
  const now = Date.now()
  const id = crypto.randomUUID()
  const data = botCampaign(id, name, brandWords, logo, now, args.reaction === true ? 'reaction' : undefined)
  const { error } = await db
    .from('cutter_items')
    .upsert({ space_id: space, kind: 'campaign', id, data, updated_at: now, deleted: false, server_at: new Date(now).toISOString() }, { onConflict: 'space_id,kind,id' })
  if (error) throw new Error('The Cutter could not save the campaign just now. Try again.')
  return JSON.stringify({
    ok: true,
    campaign_id: id,
    name,
    brand_words: brandWords,
    logo: Boolean(logo),
    note: 'Made. He picks the accounts it posts to in the Cutter (Campaigns -> it -> Posting).',
  })
}

async function setBrand(space: string, args: Record<string, unknown>): Promise<string> {
  const campaign = await campaignFor(space, args.campaign)
  const brandWords = args.brand_words === undefined ? undefined : cleanWords(args.brand_words)
  if (brandWords === null) throw new Error('Give brand_words as a list.')
  const logoFile = await pictureFrom(args.logo_url, args.logo_base64)
  if (!brandWords && !logoFile) throw new Error('Give brand_words, a logo, or both.')
  const { data: row } = await db.from('cutter_items').select('data').eq('space_id', space).eq('kind', 'campaign').eq('id', campaign.id).maybeSingle()
  if (!row?.data) throw new Error('That campaign could not be read just now. Try again.')
  const now = Date.now()
  const data = {
    ...(row.data as Record<string, unknown>),
    ...(brandWords ? { brandWords } : {}),
    ...(logoFile ? { logo: await keepFile(space, logoFile.bytes, logoFile.type) } : {}),
    updatedAt: now,
  }
  const { error } = await db.from('cutter_items').update({ data, updated_at: now, server_at: new Date(now).toISOString() }).eq('space_id', space).eq('kind', 'campaign').eq('id', campaign.id)
  if (error) throw new Error('The Cutter could not save the campaign just now. Try again.')
  return JSON.stringify({ ok: true, campaign: campaign.name, brand_words: data.brandWords ?? [], logo: Boolean(data.logo) })
}

async function listPictures(space: string, args: Record<string, unknown>): Promise<string> {
  const campaign = await campaignFor(space, args.campaign)
  const rows = await picturesOf(space, campaign.id)
  const shas = rows.map((r) => (r.data!.image as { ref?: string } | undefined)?.ref).filter((s): s is string => typeof s === 'string')
  const urls = new Map<string, string>()
  if (shas.length > 0) {
    const { data } = await db.storage.from(BUCKET).createSignedUrls(shas.slice(0, 300).map((sha) => `${space}/${sha}`), 3600)
    for (const entry of data ?? []) if (entry.signedUrl && entry.path) urls.set(entry.path.split('/').pop()!, entry.signedUrl)
  }
  return JSON.stringify({
    campaign: campaign.name,
    pictures: rows.map((r) => {
      const sha = (r.data!.image as { ref?: string } | undefined)?.ref ?? ''
      return { picture_id: r.id, words: r.data!.words ?? [], added: new Date(Number(r.data!.addedAt) || 0).toISOString().slice(0, 10), view_url: urls.get(sha) ?? null }
    }),
  })
}

async function listCampaigns(space: string): Promise<string> {
  const [campaigns, pictures] = await Promise.all([campaignsOf(space), picturesOf(space)])
  const count = new Map<string, number>()
  for (const p of pictures) if (typeof p.data!.campaignId === 'string') count.set(p.data!.campaignId, (count.get(p.data!.campaignId) ?? 0) + 1)
  return JSON.stringify({ campaigns: campaigns.map((c) => ({ id: c.id, name: c.name, pictures: count.get(c.id) ?? 0 })) })
}

async function warmBank() {
  const { data, error } = await db.from('cutter_config').select('key, value').like('key', `${WARM_BANK_KEY}%`)
  if (error) throw new Error('The Cutter could not read the warm-up bank just now. Try again.')
  return bankFrom((data ?? []) as { key: string; value: string }[])
}

async function listWarmups(): Promise<string> {
  const bank = await warmBank()
  return JSON.stringify({ niches: bank.map((n) => ({ niche: n.id, name: n.name, headlines: n.headlines, songs: n.songs.map((s) => s.name) })) })
}

async function addWarmups(space: string, args: Record<string, unknown>): Promise<string> {
  // The bank is the owner's: a bot link is only ever his (cutter bot-link).
  void space
  if (!isNiche(args.niche)) throw new Error('Which niche? One of: ai, fitness, editing, finance, news, self, betting.')
  const niche = (await warmBank()).find((n) => n.id === args.niche)!
  const { headlines, added } = withHeadlines(niche.headlines, args.headlines)
  if (added.length === 0) return JSON.stringify({ ok: true, niche: niche.name, added: 0, note: 'Nothing new - every one is there already.' })
  const { error } = await db.from('cutter_config').upsert({ key: `${WARM_BANK_KEY}${niche.id}`, value: JSON.stringify({ headlines, songs: niche.songs }) }, { onConflict: 'key' })
  if (error) throw new Error('The Cutter could not save the headlines just now. Try again.')
  return JSON.stringify({ ok: true, niche: niche.name, added: added.length, total: headlines.length })
}

async function callTool(space: string, message: RpcRequest): Promise<unknown> {
  const name = message.params?.name
  const args = (message.params?.arguments ?? {}) as Record<string, unknown>
  try {
    switch (name) {
      case 'list_campaigns':
        return rpcResult(message.id, toolText(await listCampaigns(space)))
      case 'create_campaign':
        return rpcResult(message.id, toolText(await createCampaign(space, args)))
      case 'set_campaign_brand':
        return rpcResult(message.id, toolText(await setBrand(space, args)))
      case 'list_warmup_bank':
        return rpcResult(message.id, toolText(await listWarmups()))
      case 'add_warmup_headlines':
        return rpcResult(message.id, toolText(await addWarmups(space, args)))
      case 'list_campaign_pictures':
        return rpcResult(message.id, toolText(await listPictures(space, args)))
      case 'add_campaign_picture':
        return rpcResult(message.id, toolText(await addPicture(space, args)))
      case 'set_picture_words':
        return rpcResult(message.id, toolText(await setWords(space, args)))
      default:
        return rpcError(message.id, -32602, `Unknown tool ${String(name)}`)
    }
  } catch (error) {
    return rpcResult(message.id, toolText((error as Error).message, true))
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  // No stream of our own to offer, and no session to end.
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST' } })
  let space: string | null
  try {
    space = await spaceForKey(keyFrom(new URL(req.url).pathname, req.headers.get('authorization')))
  } catch {
    return json(rpcError(null, -32000, 'The Cutter is busy for a moment. Try again.'), 503)
  }
  // A wrong or turned-off link: nothing says what is behind it.
  if (!space) return json({ error: 'Not found.' }, 404)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(rpcError(null, -32700, 'Not JSON.'), 400)
  }
  const messages = (Array.isArray(body) ? body : [body]) as RpcRequest[]
  const answers: unknown[] = []
  for (const message of messages.slice(0, 20)) {
    if (!message || typeof message !== 'object') continue
    const plain = answerPlain(message)
    if (plain === 'nothing') continue
    answers.push(plain ?? (await callTool(space, message)))
  }
  if (answers.length === 0) return new Response(null, { status: 202, headers: CORS })
  return json(Array.isArray(body) ? answers : answers[0])
})
