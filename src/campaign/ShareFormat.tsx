// Formats he shares with everyone (batchShare.ts). On a format's card, his
// "Share with everyone"; in everyone's Settings, "Shared formats": every
// format he shared, kept there, each added to a campaign of theirs with a tap
// when they want it - never by itself.

import { useEffect, useState } from 'react'

import { FORMAT_KINDS, type BatchBank, type BatchFormat } from './batch'
import { addSharedFormat, addedTo, packFormat, shareFormat, sharedFormats, unshareFormat, type CopyHere, type SharedFormat } from './batchShare'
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

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** His "Share with everyone" at the foot of a format's card. */
export function ShareFormatButton({ campaign, bank, format, onShared }: { campaign: Campaign; bank: BatchBank; format: BatchFormat; onShared: (sharedAs: string | undefined) => void }) {
  const isOwner = useIsOwner()
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null)
  if (!isOwner || format.sharedFrom) return null

  const share = async () => {
    const pack = packFormat(bank, format, campaign.name)
    const again = Boolean(format.sharedAs)
    if (
      !window.confirm(
        `${again ? 'Share it again, with your changes' : 'Share'} "${format.name}" with everyone? It goes on every login's Settings, Shared formats, with its product steps, words, headlines and rules - none of your videos. Each person who adds it gets their own copy to change as they like.`,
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
    if (!format.sharedAs || !window.confirm(`Stop sharing "${format.name}"? It leaves everyone's list; everyone who added it keeps their copy.`)) return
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

/** Settings, Shared formats: every format he shared. Added to a campaign it
 *  becomes the person's own copy, opened at once on the Batch tab to change as
 *  they like (his ask, 2026-12-10: students didn't understand it, and thought
 *  they couldn't edit it). Only campaigns that can run a batch - posting set
 *  up, accounts picked - are offered: a copy anywhere else was on no screen. */
export function SharedFormats({
  campaigns,
  canBatch,
  postingReady,
  onOpen,
}: {
  campaigns: readonly Campaign[]
  /** Whether the campaign shows on the Batch tab (has accounts to post on). */
  canBatch: (campaignId: string) => boolean
  postingReady: boolean
  /** Opens a copy on the Batch tab. */
  onOpen?: (campaignId: string, formatId: string) => void
}) {
  const isOwner = useIsOwner()
  const [list, setList] = useState<SharedFormat[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [copies, setCopies] = useState<Record<string, CopyHere[]>>({})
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
        const found: Record<string, CopyHere[]> = {}
        for (const f of formats) found[f.id] = await addedTo(f, campaigns)
        if (alive) setCopies(found)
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
  if (list.length === 0) return line(isOwner ? 'None yet. Share one from its card on the Batch tab: Share with everyone.' : 'None yet. Formats shared with you show up here.')

  const nameOf = (campaignId: string) => mine.find((c) => c.id === campaignId)?.name ?? campaigns.find((c) => c.id === campaignId)?.name ?? 'a campaign'
  const add = async (shared: SharedFormat, campaign: Campaign) => {
    setSaid(null)
    setBusy({ id: shared.id, said: 'Adding…' })
    try {
      const { formatId } = await addSharedFormat(shared, campaign, (text) => setBusy({ id: shared.id, said: text }))
      setCopies((a) => ({ ...a, [shared.id]: [...(a[shared.id] ?? []), { campaignId: campaign.id, formatId, older: false }] }))
      setSaid({ id: shared.id, text: `Added to ${campaign.name}. Opening your copy…` })
      onOpen?.(campaign.id, formatId)
    } catch (error) {
      setSaid({ id: shared.id, text: message(error), bad: true })
    } finally {
      setBusy(null)
    }
  }
  const stop = async (shared: SharedFormat) => {
    if (!window.confirm(`Stop sharing "${shared.pack.format.name}"? It leaves everyone's list; everyone who added it keeps their copy.`)) return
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
  const from = list[0].from

  return (
    <div className="set-row">
      {isOwner ? (
        <p className="hint shared-formats-intro">Everyone you share a format with gets their own copy to change as they like. Nothing they change touches yours.</p>
      ) : (
        <div className="shared-formats-how">
          <span className="row-name">How it works</span>
          <ol>
            <li>Add a format to one of your campaigns.</li>
            <li>
              It becomes <b>your own copy</b>: change its steps, words, headlines - anything. {from}&rsquo;s changes later never touch it.
            </li>
            <li>Film a clip for each step, then on the Batch tab tap Drop in clips.</li>
          </ol>
        </div>
      )}
      <ul className="shared-formats">
        {list.map((shared) => {
          const { format, steps, campaignName } = shared.pack
          const kind = FORMAT_KINDS.find((k) => k.kind === format.kind)?.label ?? format.kind
          const here = copies[shared.id] ?? []
          const current = new Set(here.filter((c) => !c.older).map((c) => c.campaignId))
          const updated = here.length > 0 && here.every((c) => c.older)
          // Where it can still go: a campaign on the Batch tab without this version.
          const open = mine.filter((c) => canBatch(c.id) && !current.has(c.id))
          const target = open.find((c) => c.id === pick[shared.id]) ?? open[0]
          const working = busy?.id === shared.id
          const headlines = format.headlines?.length ?? 0
          return (
            <li key={shared.id} className="shared-format">
              <div className="shared-format-head">
                <span className={`format-badge ${format.kind}`}>{kind}</span>
                <span className="row-name">{format.name}</span>
              </div>
              <span className="row-line wrap">
                {isOwner ? `You shared this from ${campaignName}` : `From ${shared.from}`} · {new Date(shared.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
              {steps.length > 0 ? (
                <div className="shared-format-what">
                  <span className="hint">Product steps</span>
                  <ol className="shared-format-steps">
                    {steps.map((st) => (
                      <li key={st.id}>{st.name}</li>
                    ))}
                  </ol>
                </div>
              ) : null}
              <span className="row-line wrap">
                {headlines > 0 ? `${headlines} headline${headlines === 1 ? '' : 's'} · ` : ''}No videos - {isOwner ? 'each person films their own' : 'you film your own'}
              </span>

              {here.map((c) => (
                <div key={c.formatId} className="shared-format-copy">
                  <span className="ok-text">
                    ✓ Your copy is in {nameOf(c.campaignId)}
                    {c.older ? ' (made before the latest changes)' : ''}
                  </span>
                  {onOpen && canBatch(c.campaignId) ? (
                    <button type="button" className="btn small" disabled={busy !== null} onClick={() => onOpen(c.campaignId, c.formatId)}>
                      Open
                    </button>
                  ) : null}
                </div>
              ))}
              {here.some((c) => !canBatch(c.campaignId)) ? (
                <p className="hint">A copy in a campaign with no accounts to post on isn&rsquo;t on the Batch tab: give that campaign its accounts (More, Campaigns, open it, Posting) to see it there.</p>
              ) : null}
              {updated ? <p className="hint">{isOwner ? 'You' : shared.from} changed this format since. Add it again to get the new version as another copy - yours stays as it is.</p> : null}

              {target ? (
                <div className="format-actions">
                  {open.length > 1 ? (
                    <select aria-label="Campaign to add it to" value={target.id} disabled={busy !== null} onChange={(e) => setPick((p) => ({ ...p, [shared.id]: e.target.value }))}>
                      {open.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button type="button" className={`btn small${current.size > 0 ? '' : ' primary'}`} disabled={busy !== null} onClick={() => void add(shared, target)}>
                    {open.length > 1 ? 'Add a copy' : `Add a copy to ${target.name}`}
                  </button>
                </div>
              ) : current.size === 0 ? (
                <p className="hint">
                  {!postingReady
                    ? 'To add it, set up posting first (Posting, above).'
                    : mine.length === 0
                      ? 'To add it, make a campaign first (More, Campaigns) and pick its accounts.'
                      : 'To add it, give one of your campaigns its accounts to post on: More, Campaigns, open it, Posting.'}
                </p>
              ) : null}
              {isOwner ? (
                <div className="format-actions">
                  <button type="button" className="linkbtn" disabled={busy !== null} onClick={() => void stop(shared)}>
                    Stop sharing
                  </button>
                </div>
              ) : null}
              {working ? <p className="hint">{busy.said}</p> : null}
              {said?.id === shared.id ? <p className={`hint${said.bad ? ' warn-text' : ''}`}>{said.text}</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
