// Warm-up posts on the phone (his ask, 2026-12-15, replacing the warm-up
// ideas): a bank of headlines and songs per niche, filled by him and his
// CUTTER bot (server cutter/warmbank.ts), and the videos he drops in - each
// given its niche (Claude reads one frame), a headline and a song of that
// niche, made, then saved or posted by him. Nothing posts by itself.

import { useCallback, useEffect, useState } from 'react'

import type { NicheId, WarmNiche, WarmSong } from '../../supabase/functions/cutter/warmbank.ts'
import { NICHES } from '../../supabase/functions/cutter/warmbank.ts'
import { CloudError, askShared } from './cloud'
import { deleteBankFile, getMeta, loadBankFile, saveBankFile, setMeta } from './store'
import type { WarmupLook } from './warmupRender'

export type { NicheId, WarmNiche, WarmSong }
export { NICHES }

export interface WarmBank {
  niches: WarmNiche[]
  /** This login is the owner: he changes the bank; everyone else reads it. */
  owner: boolean
}

const BANK_KEY = 'warmbank:list'
const EMPTY: WarmBank = { niches: NICHES.map((n) => ({ id: n.id, name: n.name, headlines: [], songs: [] })), owner: false }

async function keptBank(): Promise<WarmBank> {
  try {
    const raw = await getMeta(BANK_KEY)
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as WarmBank) } : EMPTY
  } catch {
    return EMPTY
  }
}

/** The bank, from the phone at once and then from the server. */
export function useWarmBank(): { bank: WarmBank; refresh: () => Promise<void>; save: (niche: NicheId, change: { headlines?: string[]; songs?: WarmSong[] }) => Promise<void>; problem: string | null } {
  const [bank, setBank] = useState<WarmBank>(EMPTY)
  const [problem, setProblem] = useState<string | null>(null)
  const keep = useCallback((next: WarmBank) => {
    setBank(next)
    void setMeta(BANK_KEY, JSON.stringify(next)).catch(() => {})
  }, [])
  const refresh = useCallback(async () => {
    try {
      const got = await askShared<WarmBank>('warmbank')
      if (got) keep(got)
      setProblem(null)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }, [keep])
  const save = useCallback(
    async (niche: NicheId, change: { headlines?: string[]; songs?: WarmSong[] }) => {
      // On the phone at once; the server's answer is the list from then on.
      setBank((b) => ({ ...b, niches: b.niches.map((n) => (n.id === niche ? { ...n, ...change } : n)) }))
      try {
        const got = await askShared<{ niches: WarmNiche[] }>('warmbank-save', { niche, ...change })
        if (got) keep({ niches: got.niches, owner: true })
        setProblem(null)
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error))
        void refresh()
      }
    },
    [keep, refresh],
  )
  useEffect(() => {
    let alive = true
    void keptBank().then((k) => alive && setBank((now) => (now === EMPTY ? k : now)))
    void refresh()
    return () => {
      alive = false
    }
  }, [refresh])
  return { bank, refresh, save, problem }
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A bank song's file: kept on this phone after the first time. Null when it
 *  can't be had (no signal, or taken out of the bank). */
export async function warmSongFile(song: WarmSong): Promise<File | null> {
  const id = `warmsong-${song.sha}`
  const here = await loadBankFile({ id, name: song.name, type: song.type, size: song.size }).catch(() => null)
  if (here) return new File([here], song.name, { type: song.type })
  const answer = await askShared<{ urls: Record<string, string> }>('warmbank-urls', { shas: [song.sha] }).catch(() => null)
  const url = answer?.urls[song.sha]
  if (!url) return null
  const response = await fetch(url).catch(() => null)
  if (!response?.ok) return null
  const bytes = await response.arrayBuffer()
  if ((await sha256(bytes)) !== song.sha) return null
  const file = new File([bytes], song.name, { type: song.type })
  await saveBankFile(id, file).catch(() => {})
  return file
}

// --- Choosing --------------------------------------------------------------

/** How often each headline and song was given, so each comes round in turn. */
export type Used = Record<string, number>

/** The one of `items` used least so far - ties to the first, after `skip`
 *  (the one he just asked another for). */
export function leastUsed<T>(items: readonly T[], keyOf: (item: T) => string, used: Used, skip?: string): T | null {
  const pool = items.length > 1 && skip !== undefined ? items.filter((i) => keyOf(i) !== skip) : items
  let best: T | null = null
  for (const item of pool) {
    if (best === null || (used[keyOf(item)] ?? 0) < (used[keyOf(best)] ?? 0)) best = item
  }
  return best
}

const USED_KEY = 'warmups:used'

export async function loadUsed(): Promise<Used> {
  try {
    return JSON.parse((await getMeta(USED_KEY)) ?? '{}') as Used
  } catch {
    return {}
  }
}

export async function markUsed(keys: readonly string[]): Promise<void> {
  const used = await loadUsed()
  for (const k of keys) used[k] = (used[k] ?? 0) + 1
  await setMeta(USED_KEY, JSON.stringify(used)).catch(() => {})
}

export const headlineKey = (niche: NicheId, text: string) => `h:${niche}:${text.toLowerCase()}`
export const postKey = (id: string) => `p:${id}`

/** The done posts a raw clip of `niche` can be made from. */
export const postsOf = (all: readonly WarmResult[], niche: NicheId | null): WarmResult[] =>
  all.filter((r) => r.kind === 'post' && r.state === 'post' && r.niche === niche && r.look?.text)
export const songKey = (sha: string) => `s:${sha}`

// --- The videos he drops in ------------------------------------------------

export interface WarmResult {
  id: string
  /** What he dropped (his idea, 2026-12-18): a warm-up post already done -
   *  its headline and sound go on his raw clips of its niche - or a raw clip.
   *  Told by Claude from its stills (a headline added over it, or none); one
   *  tap changes it. Absent until read. */
  kind?: 'post' | 'raw'
  /** A done post's headline as Claude read it: its words, look and place. */
  look?: WarmupLook
  /** A raw clip made from this done post (its id). */
  from?: string
  /** What he dropped: kept until he takes the result out, to make it again. */
  source: { id: string; name: string; type: string; size: number }
  niche: NicheId | null
  /** Claude picked the niche (else he did, or it couldn't be told). */
  guessed?: boolean
  headline: string
  song: { sha: string; name: string } | null
  state: 'reading' | 'making' | 'done' | 'failed' | 'no-niche' | 'empty-niche' | 'post'
  /** What went wrong, said plainly. */
  problem?: string
  /** The finished video. */
  file?: { id: string; name: string; type: string; size: number }
  addedAt: number
  saved?: boolean
  /** Sent to Postiz: when, and to which accounts. */
  posted?: { at: number; accounts: string[] }
}

const RESULTS_KEY = 'warmups:results'
const listeners = new Set<(r: WarmResult[]) => void>()

export async function loadResults(): Promise<WarmResult[]> {
  try {
    const raw = await getMeta(RESULTS_KEY)
    return raw ? (JSON.parse(raw) as WarmResult[]) : []
  } catch {
    return []
  }
}

let writing = Promise.resolve()

/** Changes the list, one change at a time, and tells the screen. */
export function changeResults(change: (all: WarmResult[]) => WarmResult[]): Promise<WarmResult[]> {
  const done = writing.then(async () => {
    const next = change(await loadResults())
    await setMeta(RESULTS_KEY, JSON.stringify(next))
    for (const l of listeners) l(next)
    return next
  })
  writing = done.then(
    () => undefined,
    () => undefined,
  )
  return done
}

export function useResults(): WarmResult[] {
  const [results, setResults] = useState<WarmResult[]>([])
  useEffect(() => {
    let alive = true
    void loadResults().then((r) => alive && setResults(r))
    listeners.add(setResults)
    return () => {
      alive = false
      listeners.delete(setResults)
    }
  }, [])
  return results
}

export const newWarmId = () => `wr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** A dropped video, kept on this phone. */
export async function keepSource(id: string, file: File): Promise<WarmResult['source']> {
  const fileId = `warmsrc-${id}`
  await saveBankFile(fileId, file)
  return { id: fileId, name: file.name, type: file.type || 'video/mp4', size: file.size }
}

export async function keepResultVideo(id: string, blob: Blob, headline: string): Promise<NonNullable<WarmResult['file']>> {
  const fileId = `warmout-${id}`
  await saveBankFile(fileId, blob)
  const name = `Warm-up ${headline}`.replace(/[\\/:*?"<>|]/g, '').slice(0, 60).trim() + '.mp4'
  return { id: fileId, name, type: 'video/mp4', size: blob.size }
}

export async function fileOf(file: { id: string; name: string; type: string; size: number }): Promise<File | null> {
  return loadBankFile(file).catch(() => null)
}

/** One he is done with: gone, with its videos. */
export async function dropResult(id: string): Promise<void> {
  let gone: WarmResult | undefined
  await changeResults((all) => {
    gone = all.find((r) => r.id === id)
    return all.filter((r) => r.id !== id)
  })
  if (gone) {
    await deleteBankFile(gone.source.id).catch(() => {})
    if (gone.file) await deleteBankFile(gone.file.id).catch(() => {})
  }
}

export class WarmupProblem extends CloudError {}
