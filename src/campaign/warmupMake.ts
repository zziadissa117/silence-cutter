// A warm-up video made (his ask, 2026-12-15): the video he dropped in, its own
// sound left out, a song of its niche in its place and a headline of its
// niche over it - the same montage render as a batch video. And sent, when he
// says so, to the accounts he picks: by hand, at once, nothing to approve.

import { blankAngle, blankCampaign } from './look'
import { queueSend } from './outbox'
import { postingHere, warmupNiche } from './posting'
import { makeMontage } from './pipeline'
import { stillsOf } from './stills'
import {
  NICHES,
  changeResults,
  fileOf,
  headlineKey,
  keepResultVideo,
  leastUsed,
  loadUsed,
  markUsed,
  songKey,
  warmSongFile,
  type NicheId,
  type WarmBank,
  type WarmResult,
} from './warmups'
import { fingerprint } from './fingerprint'

const isNiche = (v: string | null): v is NicheId => v !== null && NICHES.some((n) => n.id === v)

/** One at a time: a phone makes one video well, two badly. */
let line = Promise.resolve()

/** Makes (or makes again) one dropped video: its niche found first when it
 *  has none, then a headline and song of that niche - `another` asks for a
 *  different headline from the one it has. */
export function makeWarmup(id: string, bank: WarmBank, another = false): Promise<void> {
  const run = line.then(() => makeNow(id, bank, another))
  line = run.catch(() => undefined)
  return run
}

const set = (id: string, change: Partial<WarmResult>) => changeResults((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)))

async function makeNow(id: string, bank: WarmBank, another: boolean): Promise<void> {
  let result = (await changeResults((all) => all)).find((r) => r.id === id)
  if (!result) return
  const source = await fileOf(result.source)
  if (!source) return void set(id, { state: 'failed', problem: 'The video is no longer on this phone - drop it in again.' })

  if (!result.niche) {
    await set(id, { state: 'reading', problem: undefined })
    const stills = await stillsOf(source).catch(() => [])
    const said = stills.length > 0 ? await warmupNiche(stills[Math.min(1, stills.length - 1)]) : null
    if (!isNiche(said)) return void set(id, { state: 'no-niche', problem: undefined })
    await set(id, { niche: said, guessed: true })
    result = { ...result, niche: said, guessed: true }
  }
  const niche = bank.niches.find((n) => n.id === result!.niche)
  if (!niche || niche.headlines.length === 0) return void set(id, { state: 'empty-niche', problem: undefined })

  const used = await loadUsed()
  const headline = leastUsed(niche.headlines, (h) => headlineKey(niche.id, h), used, another && result.headline ? headlineKey(niche.id, result.headline) : undefined)!
  const songRef = leastUsed(niche.songs, (s) => songKey(s.sha), used)
  await set(id, { state: 'making', headline, song: songRef ? { sha: songRef.sha, name: songRef.name } : null, problem: undefined })
  const audio = songRef ? await warmSongFile(songRef) : null
  try {
    const campaign = blankCampaign('warmup')
    const angle = blankAngle('warmup', 'Warm-up')
    const made = await makeMontage([source], campaign, angle, headline, audio ? { audio, name: songRef!.name } : null, undefined, { seed: id, defaults: null })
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
