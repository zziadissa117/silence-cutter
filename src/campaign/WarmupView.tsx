// More -> Warm-ups (his ask, 2026-12-15): "I just drop in all the videos I
// want. The music and the headlines are already set. They're in a closed
// section that I can open again ... then it gives me the results of each video
// depending on the niche. I can just save it and go post it myself, or
// directly post to an account that's already connected to Postiz."
//
// Drop videos in: each gets its niche (Claude reads one frame; one tap
// changes it), the least used headline and song of that niche, and is made.
// The bank - headlines and songs per niche - is folded away under the drop
// zone: he and his CUTTER bot fill it; everyone else reads it. See warmups.ts.

import { useEffect, useMemo, useRef, useState } from 'react'

import { VideoPicker } from '../VideoPicker'
import { canShareFiles, shareFiles } from '../share'
import { LinesInput } from './LinesInput'
import { UploadIcon } from './icons'
import { BackToMore } from './MoreView'
import { isEffect, useMusicBank, type Song } from './musicBank'
import { accountLabel, postingHere } from './posting'
import { PlayButton } from './TrackPlayer'
import { makeWarmup, postWarmup } from './warmupMake'
import {
  NICHES,
  changeResults,
  dropResult,
  fileOf,
  keepSource,
  newWarmId,
  postsOf,
  useResults,
  useWarmBank,
  warmSongFile,
  type NicheId,
  type WarmBank,
  type WarmNiche,
  type WarmResult,
  type WarmSong,
} from './warmups'

const BANK_OPEN = 'warmups:bankOpen'

function remembered(): boolean {
  try {
    return localStorage.getItem(BANK_OPEN) === '1'
  } catch {
    return false
  }
}

const nicheName = (id: NicheId | null) => NICHES.find((n) => n.id === id)?.name ?? 'No niche'

export function WarmupView({ onBack }: { onBack?: () => void }) {
  const { bank, save, problem } = useWarmBank()
  const results = useResults()
  const [open, setOpen] = useState(remembered)
  const bankRef = useRef(bank)
  useEffect(() => {
    bankRef.current = bank
  }, [bank])

  // Every video kept first, then all queued at once: each raw clip is made
  // only after all of this drop is read, so a done post among them is used.
  const drop = async (files: File[]) => {
    const ids: string[] = []
    for (const file of files) {
      const id = newWarmId()
      const source = await keepSource(id, file)
      await changeResults((all) => [{ id, source, niche: null, headline: '', song: null, state: 'reading', addedAt: Date.now() }, ...all])
      ids.push(id)
    }
    for (const id of ids) void makeWarmup(id, bankRef.current)
  }

  // One left half-made when the app closed: made again.
  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current || results.length === 0) return
    resumed.current = true
    for (const r of results) if (r.state === 'reading' || r.state === 'making') void makeWarmup(r.id, bankRef.current)
  }, [results])

  // A niche that had nothing to make from gets a done post or headlines: its
  // raw clips are made now.
  const ready = NICHES.map((n) => `${n.id}:${postsOf(results, n.id).length}:${bank.niches.find((b) => b.id === n.id)?.headlines.length ?? 0}`).join('|')
  useEffect(() => {
    for (const r of results) {
      if (r.state !== 'empty-niche') continue
      if (postsOf(results, r.niche).length > 0 || bank.niches.find((n) => n.id === r.niche)?.headlines.length) void makeWarmup(r.id, bank)
    }
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const posts = results.filter((r) => r.kind === 'post')
  const raws = results.filter((r) => r.kind !== 'post')
  const [postsOpen, setPostsOpen] = useState(false)

  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(BANK_OPEN, next ? '1' : '0')
    } catch {
      // Closed again next time.
    }
  }

  const filled = bank.niches.filter((n) => n.headlines.length > 0).length

  return (
    <section className="screen warmups">
      {onBack ? <BackToMore onBack={onBack} /> : null}
      <div className="screen-head">
        <h1>Warm-ups</h1>
      </div>
      <p className="lede">Drop in warm-up posts you already made and raw clips, together. Each raw clip gets the headline and sound of a done post of its niche - then save it or post it.</p>

      <VideoPicker className="drop" label="Drop in videos" onFiles={(f) => void drop(f)} tip>
        <span className="icon">
          <UploadIcon />
        </span>
        <span className="big">Drop in videos</span>
        <span className="hint">Done posts and raw clips - the Cutter tells them apart</span>
      </VideoPicker>

      <div className="card-group warm-bank">
        <button type="button" className="setting warm-bank-head" onClick={toggle} aria-expanded={open}>
          <span className="setting-text">
            <span className="row-name">Headlines & songs</span>
            <span className="row-line">
              {filled} of {NICHES.length} niches have headlines{bank.owner ? '' : ' · read-only'}
            </span>
          </span>
          <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
        {open ? bank.niches.map((n) => <NicheBank key={n.id} niche={n} owner={bank.owner} onSave={(change) => save(n.id, change)} />) : null}
        {problem ? <p className="hint warn-text">{problem}</p> : null}
      </div>

      {posts.length > 0 ? (
        <div className="card-group warm-bank">
          <button type="button" className="setting warm-bank-head" onClick={() => setPostsOpen(!postsOpen)} aria-expanded={postsOpen}>
            <span className="setting-text">
              <span className="row-name">Your done posts · {posts.length}</span>
              <span className="row-line wrap">
                {NICHES.filter((n) => postsOf(results, n.id).length > 0)
                  .map((n) => `${n.name} ${postsOf(results, n.id).length}`)
                  .join(' · ') || 'Being read…'}
              </span>
            </span>
            <span aria-hidden="true">{postsOpen ? '▴' : '▾'}</span>
          </button>
          {postsOpen ? (
            <div className="warm-results warm-posts">
              {posts.map((r) => (
                <ResultCard key={r.id} result={r} bank={bank} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {raws.length > 0 ? <div className="list-title">Your warm-ups</div> : null}
      <div className="warm-results">
        {raws.map((r) => (
          <ResultCard key={r.id} result={r} bank={bank} />
        ))}
      </div>
    </section>
  )
}

function NicheBank({ niche, owner, onSave }: { niche: WarmNiche; owner: boolean; onSave: (change: { headlines?: string[]; songs?: WarmSong[] }) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState('')
  const [picking, setPicking] = useState(false)
  const add = () => {
    const lines = adding
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return
    const known = new Set(niche.headlines.map((h) => h.toLowerCase()))
    void onSave({ headlines: [...niche.headlines, ...lines.filter((l) => !known.has(l.toLowerCase()))] })
    setAdding('')
  }
  return (
    <div className="warm-niche">
      <button type="button" className="setting" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="setting-text">
          <span className="row-name">{niche.name}</span>
          <span className="row-line">
            {niche.headlines.length} headline{niche.headlines.length === 1 ? '' : 's'} · {niche.songs.length} song{niche.songs.length === 1 ? '' : 's'}
          </span>
        </span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div className="warm-niche-body">
          {niche.headlines.length === 0 ? <p className="hint">No headlines yet{owner ? ' - add them here, or ask your CUTTER bot.' : '.'}</p> : null}
          <ul className="warm-list">
            {niche.headlines.map((h) => (
              <li key={h}>
                <span>{h}</span>
                {owner ? (
                  <button type="button" className="linkbtn" aria-label={`Remove ${h}`} onClick={() => void onSave({ headlines: niche.headlines.filter((x) => x !== h) })}>
                    ✕
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {owner ? (
            <div className="warm-add">
              <LinesInput value={adding} onChange={setAdding} placeholder="New headlines, one per line" aria-label={`New ${niche.name} headlines`} />
              <button type="button" className="btn small primary" disabled={!adding.trim()} onClick={add}>
                Add
              </button>
            </div>
          ) : null}

          <div className="warm-songs-head">
            <span className="row-name">Songs</span>
            {owner ? (
              <button type="button" className="btn small" onClick={() => setPicking(!picking)}>
                {picking ? 'Done' : 'Choose songs'}
              </button>
            ) : null}
          </div>
          {picking ? (
            <SongChooser chosen={niche.songs} onChange={(songs) => void onSave({ songs })} />
          ) : niche.songs.length === 0 ? (
            <p className="hint">No songs yet{owner ? ' - choose them from your music bank.' : '.'}</p>
          ) : (
            <ul className="warm-list">
              {niche.songs.map((s) => (
                <li key={s.sha}>
                  <PlayButton name={s.name} load={() => warmSongFile(s)} />
                  <span>{s.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}

/** His music bank's songs, ticked for this niche. Only songs already on the
 *  server (shared, with their file) can be in the bank: a new one is a moment
 *  away from it. */
function SongChooser({ chosen, onChange }: { chosen: WarmSong[]; onChange: (songs: WarmSong[]) => void }) {
  const music = useMusicBank('songs').filter((s: Song) => !isEffect(s))
  const has = new Set(chosen.map((c) => c.sha))
  if (music.length === 0) return <p className="hint">Your music bank is empty - add songs in More, Bank, Music.</p>
  return (
    <ul className="warm-list">
      {music.map((s: Song) => (
        <li key={s.id}>
          <label className="toggle">
            <input
              type="checkbox"
              disabled={!s.sha}
              checked={Boolean(s.sha && has.has(s.sha))}
              onChange={(e) => {
                if (!s.sha) return
                const ref: WarmSong = { id: s.id, name: s.name, sha: s.sha, type: s.type, size: s.size }
                onChange(e.target.checked ? [...chosen.filter((c) => c.sha !== s.sha), ref] : chosen.filter((c) => c.sha !== s.sha))
              }}
            />
            <span className="label">{s.name}</span>
            {!s.sha ? <span className="hint"> · still uploading</span> : null}
          </label>
        </li>
      ))}
    </ul>
  )
}

const STATE_LINE: Record<WarmResult['state'], string> = {
  reading: 'Finding its niche…',
  making: 'Making…',
  done: '',
  failed: "Couldn't be made",
  'no-niche': 'Which niche is it?',
  'empty-niche': 'Nothing to make it from yet',
  post: '',
}

function ResultCard({ result, bank }: { result: WarmResult; bank: WarmBank }) {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // The finished video, read once it is there: ready for the share sheet,
  // which opens only straight from the tap.
  useEffect(() => {
    let alive = true
    let made: string | null = null
    if (result.state === 'done' && result.file) {
      void fileOf(result.file).then((f) => {
        if (!alive || !f) return
        setFile(f)
        made = URL.createObjectURL(f)
        setUrl(made)
      })
    } else {
      setFile(null)
      setUrl(null)
    }
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [result.state, result.file])

  const setNiche = (niche: NicheId) => {
    void changeResults((all) => all.map((r) => (r.id === result.id ? { ...r, niche, guessed: false, state: 'making' } : r))).then(() => makeWarmup(result.id, bank))
  }

  const save = async () => {
    if (!file) return
    setNote(null)
    if (canShareFiles([file])) {
      const outcome = await shareFiles([file])
      if (outcome === 'shared') void changeResults((all) => all.map((r) => (r.id === result.id ? { ...r, saved: true } : r)))
      else if (outcome === 'retry') setNote('Tap Save again.')
      else if (outcome === 'unsupported') download(file)
    } else download(file)
  }

  const busy = result.state === 'reading' || result.state === 'making'
  return (
    <div className="card warm-result">
      {url ? <video className="warm-video" src={url} controls playsInline preload="metadata" /> : <div className="warm-video warm-wait">{STATE_LINE[result.state] || ' '}</div>}
      <div className="warm-info">
        <label className="warm-niche-pick">
          <span className="hint">{result.guessed ? 'Niche (guessed)' : 'Niche'}</span>
          <select value={result.niche ?? ''} disabled={busy} onChange={(e) => setNiche(e.target.value as NicheId)}>
            {result.niche ? null : <option value="">Pick one</option>}
            {NICHES.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        {result.headline ? <p className="warm-headline">{result.headline}</p> : null}
        {result.song ? <p className="hint">♪ {result.song.name}</p> : null}
        {result.state === 'empty-niche' ? <p className="hint">No {nicheName(result.niche)} done post yet - drop one in (or add {nicheName(result.niche)} headlines in Headlines & songs). It is made the moment there is one.</p> : null}
        {result.kind === 'post' && result.state === 'post' ? <p className="hint">Done post · its headline and sound go on your {nicheName(result.niche)} raw clips</p> : null}
        {result.state === 'failed' || result.problem ? <p className="hint warn-text">{result.problem}</p> : null}
        {result.posted ? <p className="hint">Posted to {result.posted.accounts.length} account{result.posted.accounts.length === 1 ? '' : 's'}</p> : result.saved ? <p className="hint">Saved</p> : null}
        {note ? <p className="hint warn-text">{note}</p> : null}

        <div className="warm-actions">
          {result.state === 'done' ? (
            <>
              <button type="button" className="btn small primary" disabled={!file} onClick={() => void save()}>
                Save
              </button>
              <button type="button" className="btn small primary" onClick={() => setPosting(!posting)}>
                Post
              </button>
              <button type="button" className="btn small" onClick={() => void makeWarmup(result.id, bank, true)}>
                Another headline
              </button>
            </>
          ) : result.state === 'failed' ? (
            <button type="button" className="btn small" onClick={() => void makeWarmup(result.id, bank)}>
              Try again
            </button>
          ) : null}
          {result.kind && !busy ? (
            <button
              type="button"
              className="linkbtn"
              onClick={() =>
                void changeResults((all) =>
                  all.map((r) => (r.id === result.id ? { ...r, kind: result.kind === 'post' ? 'raw' : 'post', state: 'making', file: undefined, from: undefined, ...(result.kind === 'post' ? {} : { look: undefined }) } : r)),
                ).then(() => makeWarmup(result.id, bank))
              }
            >
              {result.kind === 'post' ? "It's a raw clip" : "It's a done post"}
            </button>
          ) : null}
          <button type="button" className="linkbtn" disabled={busy} onClick={() => void dropResult(result.id)}>
            Remove
          </button>
        </div>
      </div>
      {posting && result.state === 'done' ? <PostTo result={result} onDone={() => setPosting(false)} /> : null}
    </div>
  )
}

function download(file: File) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

/** The Postiz accounts, ticked, then Post now. */
function PostTo({ result, onDone }: { result: WarmResult; onDone: () => void }) {
  const local = postingHere()
  const accounts = useMemo(() => (local?.profile.accounts ?? []).filter((a) => !a.disabled), [local])
  const [picked, setPicked] = useState<string[]>(result.posted?.accounts ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!local) return <p className="hint">Set up posting in Settings to post from here.</p>
  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      const sent = await postWarmup(result, picked)
      if (sent === 'duplicate') setError('Already sent to these accounts.')
      else onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="warm-post">
      <ul className="warm-list">
        {accounts.map((a) => (
          <li key={a.id}>
            <label className="toggle">
              <input type="checkbox" checked={picked.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, a.id] : picked.filter((x) => x !== a.id))} />
              <span className="label">{accountLabel(a)}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn small primary" disabled={busy || picked.length === 0} onClick={() => void send()}>
        {busy ? 'Sending…' : `Post now to ${picked.length || ''} account${picked.length === 1 ? '' : 's'}`.replace('to  ', 'to ')}
      </button>
      {error ? <p className="hint warn-text">{error}</p> : null}
    </div>
  )
}
