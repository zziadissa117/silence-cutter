// A campaign's posting: where its videos go and when (his own accounts and
// times, in his own Postiz), and the brand's rules (shared with his
// friend): who approves a post, the reminder to submit it, and how the
// caption is written.

import { zoneLabel } from './TimeZoneCard'
import { useEffect, useRef, useState } from 'react'

import { EditorFrame, useSaver } from './Editors'
import { NO_POSTING, type Campaign, type CampaignPosting } from './look'
import { DEFAULT_WINDOW, MAX_PER_DAY, cleanWindow, lengthOf, pastMidnight, type PostingWindow } from '../../supabase/functions/postiz/window.ts'
import { PlaceField } from './InstagramPlace'
import {
  PostingError,
  accountLabel,
  accountsBehind,
  placeFor,
  refreshAccounts,
  refreshProfile,
  notOutYet,
  timeLabel,
  windowLabel,
  type CampaignPlace,
  type LocalPosting,
  type RedoMode,
} from './posting'

const APPROVALS: { value: CampaignPosting['approval']; label: string; hint: string }[] = [
  { value: 'me', label: 'I approve', hint: 'Each post waits on the Posts screen for you to approve it. If its time goes by, it moves an hour later, and to 9 the next morning after midnight.' },
  { value: 'direct', label: 'Straight away', hint: "Scheduled as soon as it's ready - nothing to approve." },
  {
    value: 'brand',
    label: 'Brand approves',
    hint: 'Waits until you tap Brand approved. If its time goes by, it moves an hour later, and to 9 the next morning after midnight.',
  },
]

const CAPTIONS: { value: CampaignPosting['caption']; label: string }[] = [
  { value: 'claude', label: 'Claude writes it' },
  { value: 'paste', label: 'I paste it' },
]

export function PostingEditor({
  campaign,
  local,
  onSave,
  onCancel,
  onSetUp,
}: {
  campaign: Campaign
  local: LocalPosting | null
  /** Saves the shared rules with the campaign, and this person's accounts
   *  and times with their profile. `catchUp` names newly picked accounts the
   *  videos already made should also go to - empty when he declined, or
   *  there is none. */
  /** `redo`: what to do to the captions of posts already made, if anything. */
  onSave: (posting: CampaignPosting, place: CampaignPlace | null, catchUp: string[], redo: RedoMode | null, seen?: string[]) => Promise<void>
  onCancel: () => void
  onSetUp: () => void
}) {
  const [posting, setPosting] = useState<CampaignPosting>({ ...NO_POSTING, ...campaign.posting })
  const [hashtagText, setHashtagText] = useState((campaign.posting?.hashtags ?? []).join(' '))
  const [place, setPlace] = useState<CampaignPlace>(() => placeFor(local?.profile, campaign.id))
  const [accounts, setAccounts] = useState(local?.profile.accounts ?? [])
  // The accounts it started from: saving changes only what he ticked or
  // unticked since (the server's accountsMerge) - a copy on this phone older
  // than the server's never takes off an account added elsewhere.
  const [seen, setSeen] = useState(() => placeFor(local?.profile, campaign.id).accounts)
  const touched = useRef(false)
  // Read again from the server on opening: what it shows is what is saved.
  useEffect(() => {
    if (!local) return
    let alive = true
    void refreshProfile(true)
      .then((profile) => {
        if (!alive) return
        setAccounts(profile.accounts)
        const now = placeFor(profile, campaign.id)
        setSeen(now.accounts)
        setPlace((p) => (touched.current ? p : { ...p, accounts: now.accounts }))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // The videos already made were fixed to the accounts the campaign had when
  // they were prepared, so an account picked later misses them. When any
  // picked account is one that waiting or scheduled videos do not go to, he is
  // asked whether they should. On by default: leaving them out is the bug this
  // answers, and it can be unticked. Worked out from the last posts the phone
  // saw, so it also offers again after a save that could not reach the server.
  const [catchUpOn, setCatchUpOn] = useState(true)
  // Posts already made can get the hashtags they are missing - captions kept
  // word for word - or, when the rules text changed, be rewritten. Ticked by
  // itself when he changes the hashtags (a missing hashtag is why he would),
  // and his to tick when he changed them earlier.
  const [redoChoice, setRedoChoice] = useState<boolean | null>(null)
  const [rewrite, setRewrite] = useState(false)
  const tags = parseTags(hashtagText)
  const before = { ...NO_POSTING, ...campaign.posting }
  const rulesChanged = posting.caption !== before.caption || posting.rules.trim() !== before.rules.trim()
  const kindChanged = (posting.byKind?.talking ?? '').trim() !== (before.byKind?.talking ?? '').trim() || (posting.byKind?.reaction ?? '').trim() !== (before.byKind?.reaction ?? '').trim()
  const captionChanged = rulesChanged || kindChanged || tags.join(' ') !== before.hashtags.join(' ')
  const made = notOutYet(campaign.id)
  const redoOn = redoChoice ?? captionChanged
  const behind = accountsBehind(campaign.id, place.accounts)
  const [newTime, setNewTime] = useState('')
  // His own times, or random ones inside a window. A campaign that has a
  // window and none of its own times opens on Random.
  const [timing, setTiming] = useState<'own' | 'random'>(place.times.length === 0 ? 'random' : 'own')
  // What the window boxes show until he changes them - only a starting
  // point, nothing is saved unless he picks Random times and saves.
  const [windowDraft, setWindowDraft] = useState<PostingWindow>(cleanWindow(place.window) ?? DEFAULT_WINDOW)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshProblem, setRefreshProblem] = useState<string | null>(null)
  const [saving, problems, run] = useSaver()

  const change = (fields: Partial<CampaignPosting>) => setPosting((p) => ({ ...p, ...fields }))
  const toggleAccount = (id: string) => {
    touched.current = true
    setPlace((p) => ({ ...p, accounts: p.accounts.includes(id) ? p.accounts.filter((a) => a !== id) : [...p.accounts, id] }))
  }
  const addTime = () => {
    if (!/^\d{2}:\d{2}$/.test(newTime)) return
    setPlace((p) => ({ ...p, times: [...new Set([...p.times, newTime])].sort() }))
    setNewTime('')
  }

  const approval = APPROVALS.find((a) => a.value === posting.approval) ?? APPROVALS[0]

  return (
    <EditorFrame
      title={`Posting · ${campaign.name}`}
      onCancel={onCancel}
      problems={problems}
      saving={saving}
      saveLabel="Save posting"
      onSave={() =>
        void run(timing === 'random' && !cleanWindow(windowDraft) ? ['Random times need a window at least 10 minutes long.'] : [], async () => {
          const hashtags = tags
          // Own times and a window never both: whichever he picked is saved.
          // Its own Instagram place goes with either.
          const own = { ...(place.instagramPlace ? { instagramPlace: place.instagramPlace } : {}), ...(place.mostPerDay ? { mostPerDay: place.mostPerDay } : {}) }
          let saved: CampaignPlace = { accounts: place.accounts, times: place.times, ...own }
          const window = timing === 'random' ? cleanWindow(windowDraft) : null
          if (window) saved = { accounts: place.accounts, times: [], window, ...own }
          try {
            await onSave({ ...withoutByKind(posting), rules: posting.rules.trim(), hashtags, ...byKindOf(posting) }, local ? saved : null, catchUpOn ? behind.accounts : [], made > 0 && redoOn ? (rewrite && rulesChanged ? 'rewrite' : 'hashtags') : null, seen)
          } catch (error) {
            throw new Error(error instanceof PostingError ? error.message : String(error))
          }
        })
      }
    >
      <div className="hint tip">Your accounts and times are yours. How it's approved and captioned is shared with your friend.</div>

      <div className="group">
        <div className="group-title">Your accounts</div>
        {local ? (
          <>
            {accounts.length === 0 ? <div className="hint">No accounts in your Postiz yet.</div> : null}
            {accounts.map((account) => (
              <label key={account.id} className="toggle">
                <input type="checkbox" checked={place.accounts.includes(account.id)} onChange={() => toggleAccount(account.id)} />
                <span>
                  <span className="label">{accountLabel(account)}</span>
                  {account.disabled ? (
                    <span className="hint warn-text" style={{ display: 'block' }}>
                      Disconnected in Postiz
                    </span>
                  ) : null}
                </span>
              </label>
            ))}
            <div>
              <button
                type="button"
                className="linkbtn"
                disabled={refreshing}
                onClick={() => {
                  setRefreshing(true)
                  setRefreshProblem(null)
                  refreshAccounts()
                    .then((profile) => setAccounts(profile.accounts))
                    .catch((error: unknown) => setRefreshProblem(error instanceof Error ? error.message : String(error)))
                    .finally(() => setRefreshing(false))
                }}
              >
                {refreshing ? 'Looking…' : 'Added an account in Postiz? Look again'}
              </button>
            </div>
            {refreshProblem ? <div className="error">{refreshProblem}</div> : null}
            <label className="field">
              <span className="label">Most posts a day</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                placeholder="No limit"
                value={place.mostPerDay ?? ''}
                aria-label="Most posts a day"
                onChange={(e) => {
                  const n = Number(e.target.value)
                  setPlace((p) => ({ ...p, mostPerDay: Number.isInteger(n) && n >= 1 && n <= 50 ? n : undefined }))
                }}
              />
              <span className="hint">The brand's limit, if it has one. A day that has that many sends the next video to the first day with room.</span>
            </label>
            {behind.videos > 0 ? (
              <label className="toggle">
                <input type="checkbox" checked={catchUpOn} onChange={() => setCatchUpOn((on) => !on)} />
                <span>
                  <span className="label">Add to videos already made</span>
                  <span className="hint" style={{ display: 'block' }}>
                    {behind.videos} video{behind.videos === 1 ? '' : 's'} already made for {campaign.name}{' '}
                    {behind.videos === 1 ? "doesn't" : "don't"} go to{' '}
                    {behind.accounts.map((id) => accounts.find((a) => a.id === id)).filter((a) => a !== undefined).map(accountLabel).join(', ')}. Tick to add{' '}
                    {behind.accounts.length === 1 ? 'it' : 'them'}: the accounts they already go to are not touched, so nothing posts twice. Ones that
                    have gone out stay as they were.
                  </span>
                </span>
              </label>
            ) : null}
          </>
        ) : (
          <>
            <div className="hint">Connect your Postiz first to pick the accounts this campaign posts to.</div>
            <div>
              <button type="button" className="btn" onClick={onSetUp}>
                Set up posting
              </button>
            </div>
          </>
        )}
      </div>

      {local && accounts.some((a) => place.accounts.includes(a.id) && a.platform.startsWith('instagram')) ? (
        <div className="group">
          <PlaceField
            label="Instagram location"
            tagged="this campaign's Instagram posts - save to keep it"
            place={place.instagramPlace ?? null}
            emptyLine={
              local.profile.settings.instagramPlace
                ? `Same as every campaign: ${local.profile.settings.instagramPlace.name}. Set one here for this campaign only.`
                : 'None. Set it here for this campaign, or once for all of them in Settings, Posting.'
            }
            onSave={async (next) => setPlace((p) => ({ ...p, instagramPlace: next ?? undefined }))}
          />
        </div>
      ) : null}

      {local ? (
        <div className="group">
          <div className="group-title">
            Your times{local?.profile.timezone ? <span className="hint"> · {zoneLabel(local.profile.timezone)} time</span> : null}
          </div>
          <div className="seg" role="radiogroup" aria-label="When it posts">
            <button type="button" role="radio" aria-checked={timing === 'own'} className={timing === 'own' ? 'active' : ''} onClick={() => setTiming('own')}>
              My own times
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={timing === 'random'}
              className={timing === 'random' ? 'active' : ''}
              onClick={() => setTiming('random')}
            >
              Random times
            </button>
          </div>
          {timing === 'own' ? (
            <>
              {place.times.length > 0 ? (
                <div className="seg chips">
                  {place.times.map((time) => (
                    <button
                      key={time}
                      type="button"
                      className="active"
                      aria-label={`Remove ${timeLabel(time)}`}
                      onClick={() => setPlace((p) => ({ ...p, times: p.times.filter((t) => t !== time) }))}
                    >
                      {timeLabel(time)} ✕
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="time-add">
                <input type="time" value={newTime} aria-label="A time to post at" onChange={(e) => setNewTime(e.target.value)} />
                <button type="button" className="btn small" disabled={!newTime} onClick={addTime}>
                  Add time
                </button>
              </div>
              {place.times.length === 0 ? (
                <div className="hint">No times of its own yet - until you add one, it posts at random ({windowLabel(DEFAULT_WINDOW)}).</div>
              ) : (
                <div className="hint tip">Each video takes the next free time, a few minutes after it.</div>
              )}
            </>
          ) : (
            <>
              <div className="time-add">
                <span className="label">Between</span>
                <input
                  type="time"
                  value={windowDraft.from}
                  aria-label="Earliest random time"
                  onChange={(e) => setWindowDraft((w) => ({ ...w, from: e.target.value }))}
                />
                <span className="label">and</span>
                <input
                  type="time"
                  value={windowDraft.to}
                  aria-label="Latest random time"
                  onChange={(e) => setWindowDraft((w) => ({ ...w, to: e.target.value }))}
                />
              </div>
              <label className="time-add">
                <select
                  value={windowDraft.perDay}
                  aria-label="Random times a day"
                  onChange={(e) => setWindowDraft((w) => ({ ...w, perDay: Number(e.target.value) }))}
                >
                  {Array.from({ length: MAX_PER_DAY }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span className="label">a day</span>
              </label>
              {cleanWindow(windowDraft) ? (
                <div className="hint">
                  A different random time each day, 30 minutes apart or more - closer only when you want more a day than that fits.
                  {pastMidnight(windowDraft)
                    ? lengthOf(windowDraft) === 24 * 60
                      ? ' All day long.'
                      : ` It runs past midnight, to ${timeLabel(windowDraft.to)}.`
                    : ''}{' '}
                  Videos that come in late go out over the next few hours, never past midnight.
                </div>
              ) : (
                <div className="hint warn-text">The window has to be at least 10 minutes long.</div>
              )}
            </>
          )}
        </div>
      ) : null}

      <div className="group">
        <div className="group-title">Before it posts</div>
        <div className="seg full" role="radiogroup" aria-label="Before it posts">
          {APPROVALS.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={posting.approval === a.value}
              className={posting.approval === a.value ? 'active' : ''}
              onClick={() => change({ approval: a.value })}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="hint">{approval.hint}</div>
        <label className="toggle">
          <input type="checkbox" checked={posting.remind} onChange={(e) => change({ remind: e.target.checked })} />
          <span>
            <span className="label">Remind me to submit it when it goes live</span>
            <span className="hint tip" style={{ display: 'block' }}>
              A notification the moment it's posted - for a brand that pays only if you submit within 2 hours.
            </span>
          </span>
        </label>
      </div>

      <div className="group">
        <div className="group-title">Repost</div>
        <label className="toggle">
          <input
            type="checkbox"
            checked={posting.repost?.on === true}
            onChange={(e) => change({ repost: { on: e.target.checked, afterDays: posting.repost?.afterDays ?? 7 } })}
          />
          <span>
            <span className="label">Remind me to repost it</span>
            <span className="hint tip" style={{ display: 'block' }}>
              A notification with the post's link, so you can tap the platform's own Repost button. Off unless you turn it on.
            </span>
          </span>
        </label>
        {posting.repost?.on ? (
          <label className="field">
            <span className="label">Remind me after</span>
            <select
              value={posting.repost.afterDays}
              onChange={(e) => change({ repost: { on: true, afterDays: Number(e.target.value) } })}
            >
              {[3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="group">
        <div className="group-title">Caption</div>
        <div className="seg full" role="radiogroup" aria-label="Caption">
          {CAPTIONS.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={posting.caption === c.value}
              className={posting.caption === c.value ? 'active' : ''}
              onClick={() => change({ caption: c.value })}
            >
              {c.label}
            </button>
          ))}
        </div>
        {posting.caption === 'claude' ? (
          <>
            <label className="field">
              <span className="label">The brand's caption rules</span>
              <textarea
                rows={4}
                value={posting.rules}
                placeholder={'e.g. Always end with a variation of: Comment "CLIP" and I\'ll send it over to you'}
                onChange={(e) => change({ rules: e.target.value })}
              />
              <span className="hint tip">
                Claude writes each caption from what you say in the video, with hashtags for the niche. Never "ad" or
                "paid partnership".
              </span>
            </label>
            <label className="field">
              <span className="label">Hashtags every post carries</span>
              <input
                type="text"
                value={hashtagText}
                placeholder="e.g. #pumpfunpartner"
                autoCapitalize="off"
                autoCorrect="off"
                onChange={(e) => setHashtagText(e.target.value)}
              />
            </label>
          </>
        ) : null}
        {/* Per kind of video (his ask, 2026-11-15: MediaMaxing pays more for
            an advanced post - talking heads - than a basic one - reactions -
            and tracks them by the caption). Added to every caption of that
            kind, Claude's or pasted. */}
        <div className="field">
          <span className="label">Added to the caption, by kind of video</span>
          <label className="field">
            <span className="hint">Talking head videos (advanced)</span>
            <input
              type="text"
              value={posting.byKind?.talking ?? ''}
              placeholder="e.g. #advancedpost"
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Added to talking head captions"
              onChange={(e) => change({ byKind: { ...posting.byKind, talking: e.target.value } })}
            />
          </label>
          <label className="field">
            <span className="hint">Reaction videos (basic)</span>
            <input
              type="text"
              value={posting.byKind?.reaction ?? ''}
              placeholder="e.g. #basicpost"
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Added to reaction captions"
              onChange={(e) => change({ byKind: { ...posting.byKind, reaction: e.target.value } })}
            />
          </label>
          <span className="hint tip">Hashtags, a line, or both - added to every post of that kind, never twice. Empty: nothing added.</span>
        </div>
        {made > 0 && local ? (
          <label className="toggle">
            <input type="checkbox" checked={redoOn} onChange={() => setRedoChoice(!redoOn)} />
            <span>
              <span className="label">Add the hashtags to posts already made</span>
              <span className="hint" style={{ display: 'block' }}>
                {made} {campaign.name} post{made === 1 ? '' : 's'} waiting or scheduled get{made === 1 ? 's' : ''}{' '}
                {tags.length > 0 ? tags.join(' ') : 'the hashtags'} where missing. Captions stay word for word; scheduled ones keep their
                times. Ones going out in the next 15 minutes are left as they are.
                {posting.caption === 'paste' ? ' Pasted tracking captions never get hashtags.' : ''}
              </span>
            </span>
          </label>
        ) : null}
        {made > 0 && local && redoOn && rulesChanged && posting.caption === 'claude' ? (
          <label className="toggle">
            <input type="checkbox" checked={rewrite} onChange={() => setRewrite((on) => !on)} />
            <span>
              <span className="label">Rewrite them with the new rules instead</span>
              <span className="hint tip" style={{ display: 'block' }}>Claude writes each caption again from the video, with these rules.</span>
            </span>
          </label>
        ) : null}
        {posting.caption === 'claude' ? null : (
          <div className="hint tip">The Posts screen asks you to paste it - a brand's tracking caption - before the post can go.</div>
        )}
      </div>
    </EditorFrame>
  )
}

/** "#a b, #c" -> ["#a", "#b", "#c"]. */
function parseTags(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, ''))
    .filter(Boolean)
    .map((t) => `#${t}`)
}

/** The posting without its per-kind text (put back cleaned by byKindOf). */
function withoutByKind(posting: CampaignPosting): CampaignPosting {
  const { byKind: _byKind, ...rest } = posting
  return rest
}

/** The per-kind text as kept: trimmed, empty ones left out. */
function byKindOf(posting: CampaignPosting): Pick<CampaignPosting, 'byKind'> {
  const talking = posting.byKind?.talking?.trim()
  const reaction = posting.byKind?.reaction?.trim()
  return talking || reaction ? { byKind: { ...(talking ? { talking } : {}), ...(reaction ? { reaction } : {}) } } : {}
}
