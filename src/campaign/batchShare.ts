// A format he shares with everyone (his ask, 2026-11-29: "make it so
// whenever I share a [format], they can go consult [it] in the settings at
// all times. They don't have to always automatically accept them ... I don't
// want it to be campaigns. I actually want it to be a format"). One format at
// a time, from its card on the Batch tab: its name and kind, its product
// steps with their words, pictures and caption scripts, its headlines and
// rules, the batch's headline looks and Claude + X, its songs by name - none
// of his videos (since 2026-12-07 not his product clips either: `stepsOnly`). It stays in everyone's Settings, Shared formats,
// until he stops sharing it; each person adds it to a campaign of theirs when
// they want it, once.
//
// The files go through the Cutter's storage (his OK, 2026-11-28), named by
// their file ids under the share (supabase/functions/cutter/shares.ts).

import { emptyBank, formatsOf, songsOf, withFormats, type BankFile, type BatchBank, type BatchFormat, type BatchStep } from './batch'
import { askShared, CloudError } from './cloud'
import { PUBLISHABLE_KEY } from '../config'
import type { Campaign } from './look'
import { copySong, loadMusicBank, syncSongs } from './musicBank'
import { loadBankFile, loadBatchBank, saveBankFile, saveBatchBank } from './store'

/** A key a file is kept under in a share. */
const KEY = /^[A-Za-z0-9_-]{1,80}$/

/** A clip he filmed or dropped in - never shared: one he talks in, cut or
 *  kept raw from a drop-in, captioned or checked by him, kept with its
 *  recording, or one only talking heads use. */
export function isHis(file: BankFile, talking: ReadonlySet<string>): boolean {
  if (file.talks || file.edited || file.ownCut || file.checked || file.source || (file.captions?.length ?? 0) > 0) return true
  return Boolean(file.formats?.length) && file.formats!.every((id) => talking.has(id))
}

/** A song of the format, by what it is - taken from the person's own music
 *  bank (they have all of his), not as a file. */
export interface SharedSong {
  name: string
  fp?: string
  /** Its beat drop, if marked. */
  drop?: number
}

/** One format as everyone gets it. */
export interface FormatPack {
  /** The campaign it came from, for context only. */
  campaignName: string
  format: BatchFormat
  steps: BatchStep[]
  products: BankFile[]
  songs: SharedSong[]
  /** The batch's headline looks and Claude + X, taken when the campaign it
   *  goes into has no batch of its own yet. */
  look: Pick<BatchBank, 'looks' | 'headlineStyles' | 'headlineStyle' | 'hook' | 'formula'>
}

/** A format on the shared list. */
export interface SharedFormat {
  id: string
  from: string
  at: string
  pack: FormatPack
}

const inFormat = (id: string) => (item: { formats?: string[] }) => Boolean(item.formats?.includes(id))

const isVideoFile = (f: BankFile) => (f.type ? f.type.startsWith('video/') : /\.(mov|mp4|m4v)$/i.test(f.name))

/** The product steps alone (his ask, 2026-12-07: "When a student imports my
 *  product steps ... it should not take the videos too. It should only
 *  import the product steps. They're not going to use my videos."): every
 *  step with its name, words, pictures and caption script, the rules and
 *  headlines - no product clip, no video on a step. Also used on a format
 *  shared before, which still holds his clips. */
export function stepsOnly(pack: FormatPack): FormatPack {
  return {
    ...pack,
    products: [],
    steps: pack.steps.map((s) => ({
      ...s,
      files: s.files.filter((f) => !isVideoFile(f)),
      ...(s.overlays ? { overlays: s.overlays.filter((o) => !isVideoFile(o.file)) } : {}),
    })),
  }
}

/** `format` of `bank` as everyone gets it: its steps and rules - none of his
 *  videos (`stepsOnly`), nothing of what was made, not paused. */
export function packFormat(bank: BatchBank, format: BatchFormat, campaignName: string): FormatPack {
  return stepsOnly(fullPack(bank, format, campaignName))
}

function fullPack(bank: BatchBank, format: BatchFormat, campaignName: string): FormatPack {
  const formats = formatsOf(bank)
  const talking = new Set(formats.filter((f) => f.kind === 'talking').map((f) => f.id))
  const product = (file: BankFile) => !isHis(file, talking)
  // A talking head's steps hold clips of him talking: their words, pictures
  // and script go, their clips don't.
  const clipsGo = format.kind !== 'talking'
  const steps = (bank.steps ?? []).filter(inFormat(format.id)).map((step) => ({
    ...step,
    files: clipsGo ? step.files.filter(product) : [],
    heard: undefined,
  }))
  // Two of you: his scripts and texts go; which of his takes go together,
  // and his pictures over it, don't.
  const { paused: _paused, dropCut: _c, dropCaptions: _p, dropZoom: _z, dropMirror: _m, pairs: _pairs, overlays: _overlays, ...rest } = format
  return {
    campaignName,
    format: { ...rest, ...(!format.headlines?.length && bank.headlines.length > 0 ? { headlines: [...bank.headlines] } : {}) },
    steps,
    products: bank.products.filter((p) => inFormat(format.id)(p) && product(p)),
    songs: songsOf(bank.music, format.id).map((m) => ({ name: m.name, ...(m.fp ? { fp: m.fp } : {}), ...(bank.beatDrops?.[m.id] ? { drop: bank.beatDrops[m.id] } : {}) })),
    look: {
      ...(bank.looks ? { looks: bank.looks } : {}),
      ...(bank.headlineStyles ? { headlineStyles: bank.headlineStyles } : {}),
      ...(bank.headlineStyle ? { headlineStyle: bank.headlineStyle } : {}),
      ...(bank.hook ? { hook: bank.hook } : {}),
      ...(bank.formula ? { formula: bank.formula } : {}),
    },
  }
}

/** Every file a packed format needs. */
export function filesOfPack(pack: FormatPack): BankFile[] {
  const all = [
    ...pack.products,
    ...pack.steps.flatMap((s) => [...s.files, ...(s.overlays ?? []).map((o) => o.file)]),
    ...(pack.look.formula?.left ? [pack.look.formula.left] : []),
    ...(pack.look.formula?.right ? [pack.look.formula.right] : []),
  ]
  return [...new Map(all.filter((f) => f && KEY.test(f.id)).map((f) => [f.id, f])).values()]
}

/** What sharing a format sends: its videos (none since 2026-12-07) and their size. */
export function shareSize(pack: FormatPack): { clips: number; bytes: number } {
  const files = filesOfPack(pack).filter(isVideoFile)
  return { clips: files.length, bytes: files.reduce((n, f) => n + (f.size || 0), 0) }
}

async function put(url: string, blob: Blob): Promise<void> {
  const form = new FormData()
  form.append('cacheControl', '3600')
  form.append('', blob)
  const res = await fetch(url, { method: 'PUT', body: form, headers: { apikey: PUBLISHABLE_KEY, 'x-upsert': 'true' } }).catch(() => null)
  if (!res) throw new CloudError('No connection. Try again when there is signal.')
  if (!res.ok) throw new CloudError(`A file could not be sent (${res.status}).`)
}

/** He shares a format with everyone - in place of `replaces`, its earlier
 *  share, when he shares it again. Gives the new share's id. */
export async function shareFormat(pack: FormatPack, replaces: string | undefined, onProgress: (said: string) => void = () => {}): Promise<string> {
  const files = filesOfPack(pack)
  const started = await askShared<{ shareId: string; uploads: { key: string; url: string }[] }>('share-start', { keys: files.map((f) => f.id) })
  if (!started) throw new CloudError('Sign in first.')
  const urls = new Map(started.uploads.map((u) => [u.key, u.url]))
  let done = 0
  for (const file of files) {
    onProgress(`Sending the step pictures: ${++done} of ${files.length}…`)
    const blob = await loadBankFile(file)
    const url = urls.get(file.id)
    if (!blob || !url) throw new CloudError(`${file.name} isn't on this phone any more - take it out of the format, then share again.`)
    await put(url, blob)
  }
  onProgress('Putting it on the list…')
  await askShared('format-publish', { shareId: started.shareId, pack, ...(replaces ? { replaces } : {}) })
  return started.shareId
}

/** He stops sharing a format: off everyone's list. Who added it keeps it. */
export async function unshareFormat(id: string): Promise<void> {
  await askShared('format-unshare', { shareId: id })
}

/** Every format shared, newest first. */
export async function sharedFormats(): Promise<SharedFormat[]> {
  return (await askShared<{ formats: SharedFormat[] }>('formats-shared'))?.formats ?? []
}

/** The shares a copy of `shared` may have been made from: this one, and the
 *  ones it replaced when he shared it again with changes. */
export function versionsOf(shared: Pick<SharedFormat, 'id' | 'pack'>): { current: string; older: Set<string> } {
  const f = shared.pack.format
  return { current: shared.id, older: new Set([...(f.sharedBefore ?? []), ...(f.sharedAs ? [f.sharedAs] : [])].filter((id) => id !== shared.id)) }
}

/** A person's copy of a shared format in one of their campaigns. `older`: a
 *  copy of what he shared before his latest changes. */
export interface CopyHere {
  campaignId: string
  formatId: string
  older: boolean
}

/** The copies of `shared` in the person's campaigns' batches. */
export async function addedTo(shared: Pick<SharedFormat, 'id' | 'pack'>, campaigns: readonly Campaign[]): Promise<CopyHere[]> {
  const { current, older } = versionsOf(shared)
  const found: CopyHere[] = []
  for (const c of campaigns) {
    const bank = await loadBatchBank(c.id).catch(() => null)
    for (const f of bank?.formats ?? []) {
      if (f.sharedFrom === current) found.push({ campaignId: c.id, formatId: f.id, older: false })
      else if (f.sharedFrom && older.has(f.sharedFrom)) found.push({ campaignId: c.id, formatId: f.id, older: true })
    }
  }
  return found
}

/** `shared` added to `campaign`'s batch (made if it has none): the format
 *  under a new id, its product steps (never his videos - `stepsOnly`), its
 *  songs from this person's own music bank. */
export async function addSharedFormat(shared: SharedFormat, campaign: Campaign, onProgress: (said: string) => void = () => {}): Promise<{ bank: BatchBank; formatId: string }> {
  const pack = stepsOnly(shared.pack)
  const files = filesOfPack(pack)
  const urls = files.length > 0 ? ((await askShared<{ urls: Record<string, string> }>('share-urls', { shareId: shared.id, keys: files.map((f) => f.id) }))?.urls ?? {}) : {}
  let n = 0
  for (const file of files) {
    onProgress(`Bringing in the step pictures (${++n} of ${files.length})…`)
    const url = urls[file.id]
    if (!url) throw new CloudError(`A file of this format is missing - ask ${shared.from} to share it again.`)
    const res = await fetch(url).catch(() => null)
    if (!res?.ok) throw new CloudError('No connection. Try again when there is signal.')
    await saveBankFile(file.id, await res.blob())
  }
  onProgress('Adding it to the batch…')
  const before = await loadBatchBank(campaign.id)
  const bank = withFormats(before ?? { ...emptyBank(campaign.id, campaign.angles[0]?.id ?? ''), ...pack.look })
  const formats = formatsOf(bank)
  const id = crypto.randomUUID()
  const mine = (f: BankFile): BankFile => ({ ...f, formats: [id] })
  // Their own copy: what marks his share (sharedAs, sharedBefore) stays his.
  const { sharedAs: _as, sharedBefore: _before, ...his } = pack.format
  const format: BatchFormat = { ...his, id, sharedFrom: shared.id, sharedBy: shared.from }
  const steps: BatchStep[] = pack.steps.map((s) => ({ ...s, id: crypto.randomUUID(), formats: [id], files: s.files.map(mine) }))
  // Its songs, from their own music bank: one already in the batch is also
  // this format's, a new one is brought in for it alone.
  const music = [...bank.music]
  const beatDrops = { ...bank.beatDrops }
  if (pack.songs.length > 0) {
    await syncSongs().catch(() => undefined)
    const bankSongs = await loadMusicBank().catch(() => [])
    const same = (a: { fp?: string; name: string }, b: { fp?: string; name: string }) => (a.fp && b.fp ? a.fp === b.fp : a.name === b.name)
    for (const song of pack.songs) {
      const i = music.findIndex((m) => same(m, song))
      if (i >= 0) {
        const m = music[i]
        if (m.formats && !m.formats.includes(id)) music[i] = { ...m, formats: [...m.formats, id] }
        if (song.drop && !beatDrops[m.id]) beatDrops[m.id] = song.drop
        continue
      }
      const found = bankSongs.find((m) => same(m, song))
      if (!found) continue
      const copy = await copySong(found).catch(() => null)
      if (!copy) continue
      // A new song: this format's alone, the others keep theirs.
      music.push({ ...copy, formats: [id] })
      if (song.drop) beatDrops[copy.id] = song.drop
    }
  }
  const next: BatchBank = {
    ...bank,
    formats: [...formats, format],
    products: [...bank.products, ...pack.products.map(mine)],
    steps: [...(bank.steps ?? []), ...steps],
    music,
    ...(Object.keys(beatDrops).length > 0 ? { beatDrops } : {}),
  }
  await saveBatchBank(next)
  return { bank: next, formatId: id }
}
