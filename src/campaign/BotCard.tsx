// Settings -> CUTTER bot (his ask, 2026-12-13): the link his Grok bot connects
// to (supabase/functions/bot), made here, copied in one tap, turned off in one
// tap. Only the main login sees it - the server answers bot-status for it
// alone. The link's key is shown once, when made; the server keeps only its
// hash, so a lost link is replaced by a new one (the old one stops).

import { type ReactNode, useEffect, useState } from 'react'

import { BOT_PROMPT, botAddress } from './botPrompt'
import { CloudError, askShared } from './cloud'

interface Status {
  on: boolean
  made?: string
  used?: string
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function BotCard({ head }: { head: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<'link' | 'prompt' | null>(null)

  useEffect(() => {
    askShared<Status>('bot-status')
      .then((s) => setStatus(s))
      .catch(() => setStatus(null))
  }, [])

  // Not the main login, or no connection: nothing to show.
  if (!status) return null

  const run = async (action: 'bot-link' | 'bot-off', ask?: string) => {
    if (ask && !window.confirm(ask)) return
    setBusy(true)
    setError(null)
    setCopied(null)
    try {
      if (action === 'bot-link') {
        const made = await askShared<{ key: string; made: string }>('bot-link')
        if (made) {
          setLink(botAddress(made.key))
          setStatus({ on: true, made: made.made })
        }
      } else {
        await askShared('bot-off')
        setLink(null)
        setStatus({ on: false })
      }
    } catch (err) {
      setError(err instanceof CloudError ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const copy = (what: 'link' | 'prompt', text: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => setCopied(what))
      .catch(() => setError('Copy did not work - press and hold the text to copy it.'))
  }

  return (
    <>
      {head}
      <div className="card-group">
        <div className="setting">
          <div className="setting-text">
            <span className="row-name">{status.on ? 'On' : 'Off'}</span>
            <span className="row-line wrap">
              {status.on
                ? `Link made ${status.made ? when(status.made) : ''}${status.used ? ` · last used ${when(status.used)}` : ' · not used yet'}. It can make campaigns, add their logo and pictures and name them - never delete, post or see a video.`
                : 'Your Grok bot puts each campaign’s pictures in the Cutter and names them. Make its link, then paste it in Grok as a custom connector.'}
            </span>
          </div>
          {status.on ? (
            <button type="button" className="btn small" disabled={busy} onClick={() => void run('bot-off', 'Turn the CUTTER bot off? Its link stops working at once.')}>
              Turn off
            </button>
          ) : null}
        </div>

        {link ? (
          <div className="setting">
            <div className="setting-text">
              <span className="row-name">Your bot&apos;s link - shown only now</span>
              <span className="row-line wrap" style={{ userSelect: 'all', wordBreak: 'break-all' }}>
                {link}
              </span>
              <span className="row-line wrap">
                In Grok: Connectors {'→'} New connector {'→'} Custom. Name it Cutter, paste this link. Keep it private - anyone with it can add pictures.
              </span>
            </div>
            <button type="button" className="btn small primary" onClick={() => copy('link', link)}>
              {copied === 'link' ? 'Copied' : 'Copy link'}
            </button>
          </div>
        ) : (
          <div className="setting">
            <div className="setting-text">
              <span className="row-line wrap">
                {status.on ? 'Lost the link? Make a new one - the old one stops working.' : 'One link, for your login only.'}
              </span>
            </div>
            <button
              type="button"
              className={`btn small${status.on ? '' : ' primary'}`}
              disabled={busy}
              onClick={() => void run('bot-link', status.on ? 'Make a new link? The one in Grok now stops working - paste the new one there.' : undefined)}
            >
              {status.on ? 'New link' : 'Make link'}
            </button>
          </div>
        )}

        <div className="setting">
          <div className="setting-text">
            <span className="row-name">Grok&apos;s instructions</span>
            <span className="row-line wrap">Paste them in your CUTTER bot&apos;s instructions once. Then send it a campaign&apos;s assets.</span>
          </div>
          <button type="button" className="btn small" onClick={() => copy('prompt', BOT_PROMPT)}>
            {copied === 'prompt' ? 'Copied' : 'Copy'}
          </button>
        </div>
        {error ? <p className="hint warn-text">{error}</p> : null}
      </div>
    </>
  )
}
