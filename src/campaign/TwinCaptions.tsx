// Two of you: his captions fixed by hand (his ask, 2026-12-04: "we can't
// even change the captions at all"). The captions are a take's: fixed once
// on a take, they are right in every video that take is in. Opened from a
// take's Captions button, or from a made video (its left take, then its
// right one). The Cutter's own caption check (CaptionReview), with no
// Claude - these videos are never posted. What he saves is kept on the take
// (`captions`, `checked`: never respelled by the script again).

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { batchCaptionLook, type BankFile, type BatchBank, type BatchFormat } from './batch'
import { CaptionReview } from './CaptionReview'
import { fitToScript, scriptWords } from './captionScript'
import { defaultCaptionPosition, defaultCaptionSize, defaultCaptionStyle, type CaptionWord } from './captions'
import { loadBankFile } from './store'
import { keptWords } from './talkCaptions'
import { parseTwinScript, sideByScript } from './twinScript'

/** A take's captions as its videos show them: his own when he fixed them,
 *  else as heard with the script's spelling. */
export function shownWords(take: BankFile, format: BatchFormat): CaptionWord[] | null {
  const heard = keptWords(take)
  if (!heard || take.checked) return heard
  const lines = (format.scripts ?? []).map(parseTwinScript).find((l) => l !== null) ?? null
  if (!lines) return heard
  const side = sideByScript(heard, lines)
  return side ? fitToScript(heard, lines.filter((l) => l.side === side).map((l) => l.text).join(' ')).words : heard
}

/** Words only, no box behind them - his choice in the Cutter's check. */
function bareCaptions(): boolean {
  try {
    return localStorage.getItem('campaign.bareCaptions') === 'true'
  } catch {
    return false
  }
}

export function TwinCaptions({
  takes,
  format,
  bank = null,
  brandWords = [],
  onFormat = () => {},
  onSave,
  onClose,
}: {
  /** The batch: the caption look the videos are made with. */
  bank?: Pick<BatchBank, 'cutterCaptions'> | null
  /** The campaign's own names, spelled right. */
  brandWords?: string[]
  /** Caption size, look or height changed here: kept on the format, so the
   *  videos look exactly like this check. */
  onFormat?: (patch: Partial<Pick<BatchFormat, 'captionSize' | 'captionStyle' | 'captionY'>>) => void
  /** The takes to fix, one after another. */
  takes: BankFile[]
  format: BatchFormat
  /** One take's captions as he left them. */
  onSave: (take: BankFile, words: CaptionWord[]) => void
  /** All done (`finished`), or closed part way: the takes whose captions he
   *  changed (their videos are made again), and the ones he went through. */
  onClose: (saved: string[], finished: boolean, seen: string[]) => void
}) {
  const [at, setAt] = useState(0)
  const [saved, setSaved] = useState<string[]>([])
  // The size, look or height changed here: every take's videos look different.
  const [lookChanged, setLookChanged] = useState(false)
  const changeLook: typeof onFormat = (patch) => {
    setLookChanged(true)
    onFormat(patch)
  }
  const [file, setFile] = useState<Blob | null>(null)
  const [missing, setMissing] = useState(false)
  const take = takes[at]

  // The Batch tab behind doesn't scroll under his finger while it is open.
  useEffect(() => {
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = was
    }
  }, [])

  useEffect(() => {
    let alive = true
    setFile(null)
    setMissing(false)
    if (!take) return
    void loadBankFile(take)
      .then((blob) => {
        if (!alive) return
        if (blob) setFile(blob)
        else setMissing(true)
      })
      .catch(() => alive && setMissing(true))
    return () => {
      alive = false
    }
  }, [take])

  if (!take) return null
  // A new look is every take's videos made again, not only the saved ones.
  const remade = (done: string[]) => (lookChanged ? takes.map((t) => t.id) : done)
  const words = shownWords(take, format)
  const next = (done: string[]) => {
    if (at + 1 < takes.length) setAt(at + 1)
    else onClose(remade(done), true, takes.map((t) => t.id))
  }
  const seen = takes.slice(0, at).map((t) => t.id)
  if (!words) {
    // Not heard yet (it is, in the background, from the card): nothing to fix.
    return null
  }
  const look = batchCaptionLook(format, bank, { style: defaultCaptionStyle(), size: defaultCaptionSize() })
  const side = take.role === 'left' ? 'Left take' : take.role === 'right' ? 'Right take' : 'Take'
  // On the page's body, not inside the format's card (his report,
  // 2026-12-06: "does not show correctly, I can't change them"): the card
  // clips what spills out of it, and on the iPhone that caught this whole
  // screen too. Over the whole screen like the Cutter's own check
  // (DropCheck), under the phrases' sheet, which a full page would hide.
  return createPortal(
    <div className="drop-check-screen twin-captions-screen">
    <CaptionReview
      key={take.id}
      name={`${side}${takes.length > 1 ? ` (${at + 1} of ${takes.length})` : ''} · ${take.name}`}
      file={file}
      missing={missing}
      initial={words}
      backLabel="Batch"
      approveLabel={at + 1 < takes.length ? 'Save · next take' : 'Save'}
      bare={bareCaptions()}
      // The look the videos are made with (CampaignApp's twin make).
      position={format.captionY ?? defaultCaptionPosition()}
      onPosition={(spot) => {
        if (typeof spot === 'number') changeLook({ captionY: spot })
      }}
      size={look.size}
      onSize={(captionSize) => changeLook({ captionSize })}
      captionStyle={look.style}
      onCaptionStyle={(captionStyle) => changeLook({ captionStyle })}
      vocabulary={[...brandWords, ...(format.scripts ?? []).flatMap((s) => scriptWords(s))]}
      onChange={() => {}}
      onApprove={(fixed) => {
        onSave(take, fixed)
        // Saved exactly as the take already has them: nothing to make again.
        // Every Save used to make all of the take's videos again - ten of
        // them, a minute or two each, for a look at one video's captions.
        const same = JSON.stringify(words) === JSON.stringify(fixed)
        const done = same ? saved : [...saved, take.id]
        setSaved(done)
        next(done)
      }}
      skipLabel={at + 1 < takes.length ? 'Keep it as it is · next take' : 'Keep it as it is'}
      onSkip={() => next(saved)}
      onClose={() => onClose(remade(saved), false, seen)}
    />
    </div>,
    document.body,
  )
}
