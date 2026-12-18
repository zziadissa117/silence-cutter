// A warm-up video made (his idea, 2026-12-18): he drops warm-up posts already
// done and raw clips together. Each is read first - its niche, and the
// headline over it when it is a done post (postiz warmup-read). A raw clip
// then takes a done post of its niche - each in turn - and gets its headline
// (words, look, place) and its own sound, as they are, with no fade at the end
// (warmupRender.ts). No done post of that niche yet: the bank's least used
// headline and song, the same way. Sent, when he says so, to the accounts he
// picks: by hand, at once, nothing to approve.

import { fingerprint } from './fingerprint'
import { queueSend } from './outbox'
import { postingHere, warmupRead } from './posting'
import { stillsOf } from './stills'
import { renderWarmup } from './warmupRender'
import {
  NICHES,
  changeResults,
  fileOf,
  headlineKey,
  keepResultVideo,
  leastUsed,
  loadUsed,
  markUsed,
  postKey,
  postsOf,
  songKey,
  warmSongFile,
  type NicheId,
  type WarmBank,
  type WarmResult,
} from './warmups'

const isNiche = (v: string | null | undefined): v is NicheId => typeof v === 'string' && NICHES.some((n) => n.id === v)

/** Reading goes in its own line, ahead of the making: a raw clip is made
 *  only once every video dropped with it is read, so a done post dropped
 *  beside it is there to be used (not the bank). */
let reads: Promise<unknown> = Promise.resolve()
/** One at a time: a phone makes one video well, two badly. */
let makes: Promise<unknown> = Promise.resolve()

/** Reads (when not read yet) and makes, or makes again, one dropped video.
 *  `another` asks a raw clip for a different headline than the one it has. */
export function makeWarmup(id: string, bank: WarmBank, another = false): Promise<void> {
  const read = reads.then(() => readNow(id))
  reads = read.catch(() => undefined)
  const allRead = reads
  const run = Promise.all([makes, allRead]).then(() => read).then((ok) => (ok ? makeNow(id, bank, another) : undefined))
  makes = run.catch(() => undefined)
  return run
}

const set = (id: string, change: Partial<WarmResult>) => changeResults((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)))

/** Read once: its niche, and whether it is a done post (a headline over it).
 *  False when there is nothing to make. */
async function readNow(id: string): Promise<boolean> {
  const all = await changeResults((list) => list)
  const result = all.find((r) => r.id === id)
  if (!result) return false
  const source = await fileOf(result.source)
  if (!source) {
    await set(id, { state: 'failed', problem: 'The video is no longer on this phone - drop it in again.' })
    return false
  }
  if (!result.kind || !result.niche || (result.kind === 'post' && !result.look)) {
    await set(id, { state: 'reading', problem: undefined })
    const stills = await stillsOf(source).catch(() => [])
    const read = stills.length > 0 ? await warmupRead(stills.slice(0, 3)) : null
    const kind: WarmResult['kind'] = result.kind ?? (read?.headline ? 'post' : 'raw')
    const niche = result.niche ?? (isNiche(read?.niche) ? read!.niche : null)
    const change: Partial<WarmResult> = {
      kind,
      niche,
      guessed: result.niche ? result.guessed : Boolean(niche),
      ...(kind === 'post' && read?.headline && !result.look ? { look: read.headline } : {}),
    }
    // A raw clip waits its turn as "Making…", not "Finding its niche…".
    await set(id, kind === 'raw' && niche ? { ...change, state: 'making' } : change)
    if (!niche) {
      await set(id, { state: 'no-niche' })
      return false
    }
  }
  return true
}

async function makeNow(id: string, bank: WarmBank, another: boolean): Promise<void> {
  let all = await changeResults((list) => list)
  let result = all.find((r) => r.id === id)
  if (!result) return
  const source = await fileOf(result.source)
  if (!source) return void set(id, { state: 'failed', problem: 'The video is no longer on this phone - drop it in again.' })

  // A done post: kept as it is, for the raw clips of its niche.
  if (result.kind === 'post') {
    if (!result.look?.text) return void set(id, { state: 'failed', problem: "No headline could be read on it - tap \"It's a raw clip\" if it has none." })
    return void set(id, { state: 'post', problem: undefined })
  }

  all = await changeResults((list) => list)
  const used = await loadUsed()
  const posts = postsOf(all, result.niche)
  const niche = bank.niches.find((n) => n.id === result!.niche)
  try {
    if (posts.length > 0) {
      // A done post of its niche: its headline and sound, each post in turn.
      const post = leastUsed(posts, (p) => postKey(p.id), used, another && result.from ? postKey(result.from) : undefined)!
      const postFile = await fileOf(post.source)
      if (!postFile) return void set(id, { state: 'failed', problem: 'That done post is no longer on this phone - drop it in again.' })
      await set(id, { state: 'making', headline: post.look!.text, from: post.id, song: { sha: '', name: 'Its done post’s sound' }, problem: undefined })
      const made = await renderWarmup({ clip: source, sound: { post: postFile }, look: post.look! })
      const file = await keepResultVideo(id, made.blob, post.look!.text)
      await markUsed([postKey(post.id)])
      return void set(id, { state: 'done', file, saved: false, posted: undefined })
    }
    if (!niche || niche.headlines.length === 0) return void set(id, { state: 'empty-niche', problem: undefined })
    // No done post of its niche yet: the bank's least used headline and song.
    const headline = leastUsed(niche.headlines, (h) => headlineKey(niche.id, h), used, another && result.headline ? headlineKey(niche.id, result.headline) : undefined)!
    const songRef = leastUsed(niche.songs, (s) => songKey(s.sha), used)
    await set(id, { state: 'making', headline, from: undefined, song: songRef ? { sha: songRef.sha, name: songRef.name } : null, problem: undefined })
    const audio = songRef ? await warmSongFile(songRef) : null
    const made = await renderWarmup({
      clip: source,
      sound: audio ? { song: audio, name: songRef!.name } : null,
      look: { text: headline, style: 'outline', outlineColor: '#000000', size: 'medium', x: 0.5, y: 0.3 },
    })
    const file = await keepResultVideo(id, made.blob, headline)
    await markUsed([headlineKey(niche.id, headline), ...(songRef ? [songKey(songRef.sha)] : [])])
    await set(id, { state: 'done', file, saved: false, posted: undefined, ...(songRef && !audio ? { problem: `${songRef.name} couldn't be fetched - made without a song.` } : {}) })
  } catch (error) {
    await set(id, { state: 'failed', problem: error instanceof Error ? error.message : String(error) })
  }
}

/** Sent to Postiz now, to these accounts only, with its headline as the
 *  caption - once per video and set of accounts. */
export async function postWarmup(result: WarmResult, accounts: string[]): Promise<'queued' | 'duplicate'> {
  const local = postingHere()
  if (!local) throw new Error('Set up posting first, in Settings.')
  if (!result.file || accounts.length === 0) throw new Error('Pick an account first.')
  const file = await fileOf(result.file)
  if (!file) throw new Error('The video is no longer on this phone - make it again.')
  const sent = await queueSend(
    {
      key: `warmhand:${result.id}:${[...accounts].sort().join(',')}`,
      fp: await fingerprint(file),
      profileId: local.profile.id,
      campaign: { id: 'warmups', name: 'Warm-ups', posting: { caption: 'paste', rules: '', hashtags: [], approval: 'direct', remind: false } },
      meta: {
        transcript: '',
        headline: result.headline,
        duration: 0,
        fileName: file.name,
        kind: 'reaction',
        byHand: { at: null, caption: result.headline, about: result.headline, only: accounts },
      },
    },
    file,
  )
  await set(result.id, { posted: { at: Date.now(), accounts } })
  return sent
}
