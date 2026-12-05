// Two of you: his captions fixed by hand (his ask, 2026-12-04: "we can't
// even change the captions at all"). The captions are a take's: fixed once
// on a take, they are right in every video that take is in. Opened from a
// take's Captions button, or from a made video (its left take, then its
// right one). The Cutter's own caption check (CaptionReview), with no
// Claude - these videos are never posted. What he saves is kept on the take
// (`captions`, `checked`: never respelled by the script again).

import { useEffect, useState } from 'react'

import type { BankFile, BatchFormat } from './batch'
import { CaptionReview } from './CaptionReview'
import { FullPage } from './FullPage'
import { fitToScript } from './captionScript'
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

export function TwinCaptions({
  takes,
  format,
  onSave,
  onClose,
}: {
  /** The takes to fix, one after another. */
  takes: BankFile[]
  format: BatchFormat
  /** One take's captions as he left them. */
  onSave: (take: BankFile, words: CaptionWord[]) => void
  /** All done (`finished`), or closed part way: the takes he saved. */
  onClose: (saved: string[], finished: boolean) => void
}) {
  const [at, setAt] = useState(0)
  const [saved, setSaved] = useState<string[]>([])
  const [file, setFile] = useState<Blob | null>(null)
  const [missing, setMissing] = useState(false)
  const take = takes[at]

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
  const words = shownWords(take, format)
  const next = (done: string[]) => {
    if (at + 1 < takes.length) setAt(at + 1)
    else onClose(done, true)
  }
  if (!words) {
    // Not heard yet (it is, in the background, from the card): nothing to fix.
    return null
  }
  const side = take.role === 'left' ? 'Left take' : take.role === 'right' ? 'Right take' : 'Take'
  return (
    <FullPage>
    <CaptionReview
      key={take.id}
      name={`${side}${takes.length > 1 ? ` (${at + 1} of ${takes.length})` : ''} · ${take.name}`}
      file={file}
      missing={missing}
      initial={words}
      backLabel="Batch"
      approveLabel={at + 1 < takes.length ? 'Save · next take' : 'Save'}
      position={format.captionY ?? defaultCaptionPosition()}
      size={defaultCaptionSize()}
      captionStyle={defaultCaptionStyle()}
      onChange={() => {}}
      onApprove={(fixed) => {
        onSave(take, fixed)
        const done = [...saved, take.id]
        setSaved(done)
        next(done)
      }}
      skipLabel={at + 1 < takes.length ? 'Keep it as it is · next take' : 'Keep it as it is'}
      onSkip={() => next(saved)}
      onClose={() => onClose(saved, false)}
    />
    </FullPage>
  )
}
