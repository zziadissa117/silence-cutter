// The accounts a batch posts to, on the Batch tab itself (his ask,
// 2026-11-29: "whenever I have a new account, make it so that before any
// batches get completed, I can go in the batch posting and see which account
// needs which"). Its accounts ticked; an account of his Postiz that no
// campaign posts to yet is shown first, as new, with Add. Saving is the
// campaign's Posting (the same accounts there) and the videos already made
// get the new account too (attach-accounts), so nothing is left behind.

import { useEffect, useState } from 'react'

import { accountLabel, attachAccounts, attachSummary, placeFor, refreshAccounts, refreshProfile, saveCampaignPlace, type Profile } from './posting'

/** Accounts of his Postiz that no campaign posts to. */
export function unusedAccounts(profile: Profile): string[] {
  const used = new Set(Object.values(profile.settings.campaigns ?? {}).flatMap((p) => p.accounts ?? []))
  return profile.accounts.filter((a) => !a.disabled && !used.has(a.id)).map((a) => a.id)
}

export function BatchAccounts({ profile, campaignId, campaignName, onChanged }: { profile: Profile; campaignId: string; campaignName: string; onChanged: () => void }) {
  const place = placeFor(profile, campaignId)
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(place.accounts))
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null)
  // Read again from the server on opening: what it shows is what is saved.
  useEffect(() => {
    void refreshProfile(true)
      .then(() => onChanged())
      .catch(() => {})
    // Once per campaign shown (the card is keyed by it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const fresh = unusedAccounts(profile)
  const byId = new Map(profile.accounts.map((a) => [a.id, a]))
  const mine = place.accounts.map((id) => byId.get(id)).filter((a) => a !== undefined)

  const save = async (accounts: readonly string[]) => {
    const added = accounts.filter((id) => !place.accounts.includes(id))
    setBusy('Saving…')
    setSaid(null)
    try {
      await saveCampaignPlace(campaignId, { ...place, accounts: [...accounts] }, place.accounts)
      onChanged()
      let text = `Saved: ${campaignName} posts to ${accounts.map((id) => (byId.get(id) ? accountLabel(byId.get(id)!) : id)).join(', ') || 'no account'}.`
      if (added.length > 0) {
        setBusy('Adding it to the videos already made…')
        const result = await attachAccounts(campaignId, added).catch((error: unknown) => {
          text += ` The videos already made could not be updated (${error instanceof Error ? error.message : String(error)}) - Save again to retry.`
          return null
        })
        if (result) text += ` ${attachSummary(result)}`
      }
      setSaid({ text })
      setOpen(false)
    } catch (error) {
      setSaid({ text: error instanceof Error ? error.message : String(error), bad: true })
    } finally {
      setBusy(null)
    }
  }

  const lookAgain = () => {
    setBusy('Looking in Postiz…')
    refreshAccounts()
      .then(() => onChanged())
      .catch((error: unknown) => setSaid({ text: error instanceof Error ? error.message : String(error), bad: true }))
      .finally(() => setBusy(null))
  }

  // His accounts, the new ones first, then the campaign's, then the rest.
  const order = [...profile.accounts].sort((a, b) => {
    const rank = (id: string) => (fresh.includes(id) ? 0 : place.accounts.includes(id) ? 1 : 2)
    return rank(a.id) - rank(b.id)
  })

  return (
    <div className="field batch-accounts">
      <span className="label">Accounts</span>
      {mine.length > 0 ? (
        <ul className="batch-account-list">
          {mine.map((a) => (
            <li key={a.id}>✓ {accountLabel(a)}</li>
          ))}
        </ul>
      ) : (
        <span className="hint warn-text">No account picked - its videos are not sent.</span>
      )}
      {!open && fresh.length > 0 ? (
        <div className="batch-accounts-new">
          <span className="hint">
            New in your Postiz, on no campaign yet: {fresh.map((id) => accountLabel(byId.get(id)!)).join(', ')}.
          </span>
          {fresh.map((id) => (
            <button key={id} type="button" className="btn small" disabled={busy !== null} onClick={() => void save([...place.accounts, id])}>
              Add {accountLabel(byId.get(id)!)} to this batch
            </button>
          ))}
        </div>
      ) : null}
      {open ? (
        <>
          <ul className="batch-account-pick">
            {order.map((a) => (
              <li key={a.id}>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={picked.has(a.id)}
                    disabled={busy !== null}
                    onChange={(e) =>
                      setPicked((now) => {
                        const next = new Set(now)
                        if (e.target.checked) next.add(a.id)
                        else next.delete(a.id)
                        return next
                      })
                    }
                  />
                  <span className="label">
                    {accountLabel(a)}
                    {fresh.includes(a.id) ? <span className="hint"> · new</span> : null}
                    {a.disabled ? <span className="hint warn-text"> · disconnected in Postiz</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="actions-row">
            <button type="button" className="btn small" disabled={busy !== null} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn small primary"
              disabled={busy !== null || picked.size === 0}
              onClick={() => void save(profile.accounts.filter((a) => picked.has(a.id)).map((a) => a.id))}
            >
              Save accounts
            </button>
          </div>
        </>
      ) : (
        <div className="actions-row">
          <button
            type="button"
            className="btn small"
            disabled={busy !== null}
            onClick={() => {
              setPicked(new Set(place.accounts))
              setOpen(true)
            }}
          >
            Change accounts
          </button>
          <button type="button" className="linkbtn" disabled={busy !== null} onClick={lookAgain}>
            Added one in Postiz? Look again
          </button>
        </div>
      )}
      {busy ? <span className="hint">{busy}</span> : null}
      {said ? <span className={`hint${said.bad ? ' warn-text' : ''}`}>{said.text}</span> : null}
    </div>
  )
}
