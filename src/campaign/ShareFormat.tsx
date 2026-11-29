// Formats he shares with everyone (batchShare.ts). On a format's card, his
// "Share with everyone"; in everyone's Settings, "Shared formats": every
// format he shared, kept there, each added to a campaign of theirs with a tap
// when they want it - never by itself.

import { useEffect, useState } from 'react'

import { FORMAT_KINDS, type BatchBank, type BatchFormat } from './batch'
import { addSharedFormat, addedTo, packFormat, shareFormat, sharedFormats, shareSize, unshareFormat, type SharedFormat } from './batchShare'
import { listPeople } from './cloud'
import type { Campaign } from './look'

let owner: Promise<boolean> | null = null
/** The main login - the one that shares. */
function useIsOwner(): boolean {
  const [is, setIs] = useState(false)
  useEffect(() => {
    let alive = true
    owner ??= listPeople().then((people) => people !== null)
    void owner.then((yes) => alive && setIs(yes))
    return () => {
      alive = false
    }
  }, [])
  return is
}

const sizeOf = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`)
const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** His "Share with everyone" at the foot of a format's card. */
export function ShareFormatButton({ campaign, bank, format, onShared }: { campaign: Campaign; bank: BatchBank; format: BatchFormat; onShared: (sharedAs: string | undefined) => void }) {
  const isOwner = useIsOwner()
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null)
  if (!isOwner || format.sharedFrom) return null

  const share = async () => {
    const pack = packFormat(bank, format, campaign.name)
    const { clips, bytes } = shareSize(pack)
    const what = clips === 0 ? 'no clips' : `its ${clips} product clip${clips === 1 ? '' : 's'} (${sizeOf(bytes)})`
    const again = Boolean(format.sharedAs)
    if (
      !window.confirm(
        `${again ? 'Share it again, with your changes' : 'Share'} "${format.name}" with everyone? It goes on every login's Settings, Shared formats, with its steps, words, headlines and rules and ${what} - none of your own clips. Each person adds it when they want it.`,
      )
    )
      return
    setSaid(null)
    setBusy('Getting it ready…')
    try {
      const id = await shareFormat(pack, format.sharedAs, setBusy)
      onShared(id)
      setSaid({ text: 'Shared. Everyone finds it in Settings, Shared formats.' })
    } catch (error) {
      setSaid({ text: message(error), bad: true })
    } finally {
      setBusy(null)
    }
  }
  const stop = async () => {
    if (!format.sharedAs || !window.confirm(`Stop sharing "${format.name}"? It leaves everyone's list; those who added it keep it.`)) return
    setBusy('Taking it off the list…')
    try {
      await unshareFormat(format.sharedAs)
      onShared(undefined)
      setSaid(null)
    } catch (error) {
      setSaid({ text: message(error), bad: true })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="share-format">
      {format.sharedAs ? <span className="hint">Shared with everyone.</span> : null}
      <div className="format-actions">
        <button type="button" className="btn small" disabled={busy !== null} onClick={() => void share()}>
          {format.sharedAs ? 'Share again with changes' : 'Share with everyone'}
        </button>
        {format.sharedAs ? (
          <button type="button" className="linkbtn" disabled={busy !== null} onClick={() => void stop()}>
            Stop sharing
          </button>
        ) : null}
      </div>
      {busy ? <p className="hint">{busy}</p> : null}
      {said ? <p className={`hint${said.bad ? ' warn-text' : ''}`}>{said.text}</p> : null}
    </div>
  )
}

/** Settings, Shared formats: every format he shared, to add when wanted. */
export function SharedFormats({ campaigns, onAdded }: { campaigns: readonly Campaign[]; onAdded?: (campaign: Campaign) => void }) {
  const isOwner = useIsOwner()
  const [list, setList] = useState<SharedFormat[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [added, setAdded] = useState<Record<string, string[]>>({})
  const [pick, setPick] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<{ id: string; said: string } | null>(null)
  const [said, setSaid] = useState<{ id: string; text: string; bad?: boolean } | null>(null)
  const mine = campaigns.filter((c) => !c.general && !c.trial && !c.tribe)

  useEffect(() => {
    let alive = true
    sharedFormats()
      .then(async (formats) => {
        if (!alive) return
        setList(formats)
        const found: Record<string, string[]> = {}
        for (const f of formats) found[f.id] = await addedTo(f.id, campaigns)
        if (alive) setAdded(found)
      })
      .catch((error: unknown) => alive && setProblem(message(error)))
    return () => {
      alive = false
    }
  }, [campaigns])

  const line = (text: string, bad = false) => (
    <div className="setting">
      <span className={`row-line wrap${bad ? ' warn-text' : ''}`}>{text}</span>
    </div>
  )
  if (problem) return line(problem, true)
  if (!list) return line('Looking…')
  if (list.length === 0) return line(isOwner ? 'None yet. Share one from its card on the Batch tab: Share with everyone.' : 'None yet. Formats shared with you show up here and stay.')

  const add = async (shared: SharedFormat) => {
    const campaign = mine.find((c) => c.id === (pick[shared.id] ?? mine[0]?.id))
    if (!campaign) return
    setSaid(null)
    setBusy({ id: shared.id, said: 'Adding…' })
    try {
      await addSharedFormat(shared, campaign, (text) => setBusy({ id: shared.id, said: text }))
      setAdded((a) => ({ ...a, [shared.id]: [...(a[shared.id] ?? []), campaign.id] }))
      setSaid({ id: shared.id, text: `Added to your ${campaign.name} batch. Open Batch, pick ${campaign.name}, tap Drop in all videos with your clips, then Start.` })
      onAdded?.(campaign)
    } catch (error) {
      setSaid({ id: shared.id, text: message(error), bad: true })
    } finally {
      setBusy(null)
    }
  }
  const stop = async (shared: SharedFormat) => {
    if (!window.confirm(`Stop sharing "${shared.pack.format.name}"? It leaves everyone's list; those who added it keep it.`)) return
    setBusy({ id: shared.id, said: 'Taking it off the list…' })
    try {
      await unshareFormat(shared.id)
      setList((l) => (l ?? []).filter((f) => f.id !== shared.id))
    } catch (error) {
      setSaid({ id: shared.id, text: message(error), bad: true })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="set-row">
      {isOwner ? null : (
        <p className="hint shared-formats-intro">
          Formats {list[0].from} made and shared with you, ready to use: every product step is set up, with its words, headlines and rules, and his product
          clips. Add one to a campaign of yours, film your clips following its product steps, then on the Batch tab tap Drop in all videos - each clip is
          sorted into its step by itself.
        </p>
      )}
      <ul className="shared-formats">
        {list.map((shared) => {
          const { format, steps, products, campaignName } = shared.pack
          const kind = FORMAT_KINDS.find((k) => k.kind === format.kind)?.label ?? format.kind
          const inCampaigns = (added[shared.id] ?? []).map((id) => mine.find((c) => c.id === id)?.name).filter(Boolean)
          const working = busy?.id === shared.id
          const clips = products.length + steps.reduce((n, s) => n + s.files.length, 0)
          return (
            <li key={shared.id} className="shared-format">
              <div className="shared-format-head">
                <span className={`format-badge ${format.kind}`}>{kind}</span>
                <span className="row-name">{format.name}</span>
              </div>
              <span className="row-line wrap">
                {isOwner ? 'You shared this format' : `${shared.from} shared this format with you`} ·{' '}
                {new Date(shared.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · from {campaignName}
              </span>
              {steps.length > 0 ? (
                <ol className="shared-format-steps">
                  {steps.map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
                </ol>
              ) : null}
              <span className="row-line wrap">
                {clips === 0 ? 'No clips of his - you film them all.' : `${clips} product clip${clips === 1 ? '' : 's'} of his come with it.`}
                {format.headlines?.length ? ` ${format.headlines.length} headline${format.headlines.length === 1 ? '' : 's'}.` : ''}
              </span>
              {inCampaigns.length > 0 ? <span className="row-line ok-text">In your {inCampaigns.join(', ')} batch ✓</span> : null}
              {mine.length === 0 ? (
                <p className="hint">Make a campaign first (More, Campaigns), then add it here.</p>
              ) : (
                <div className="format-actions">
                  {mine.length > 1 ? (
                    <select
                      aria-label="Campaign to add it to"
                      value={pick[shared.id] ?? mine[0].id}
                      disabled={busy !== null}
                      onChange={(e) => setPick((p) => ({ ...p, [shared.id]: e.target.value }))}
                    >
                      {mine.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button type="button" className={`btn small${inCampaigns.length > 0 ? '' : ' primary'}`} disabled={busy !== null} onClick={() => void add(shared)}>
                    {inCampaigns.length > 0 ? 'Add again' : mine.length > 1 ? 'Add' : `Add to ${mine[0].name}`}
                  </button>
                  {isOwner ? (
                    <button type="button" className="linkbtn" disabled={busy !== null} onClick={() => void stop(shared)}>
                      Stop sharing
                    </button>
                  ) : null}
                </div>
              )}
              {working ? <p className="hint">{busy.said}</p> : null}
              {said?.id === shared.id ? <p className={`hint${said.bad ? ' warn-text' : ''}`}>{said.text}</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
