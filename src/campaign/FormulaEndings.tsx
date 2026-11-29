// What follows the Claude + X amount (his ask, 2026-11-29: "change the text
// amount a day"): his own words, one per line - each video takes one of them
// in turn - or, left empty, "a day", "/day", "per day" and "daily".

import { useState } from 'react'

export function FormulaEndings({
  endings,
  before,
  onSave,
  onBefore,
}: {
  endings: string[]
  before: string
  onSave: (endings: string[]) => void
  onBefore: (before: string) => void
}) {
  const [text, setText] = useState(() => endings.join('\n'))
  const [lead, setLead] = useState(before)
  const save = (value: string) =>
    onSave(
      value
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 20),
    )
  return (
    <>
      <label className="field">
        <span className="label">Before the amount</span>
        <input
          type="text"
          value={lead}
          maxLength={30}
          placeholder="e.g. ="
          aria-label="What goes before the amount"
          onChange={(e) => setLead(e.target.value)}
          onBlur={() => onBefore(lead.trim())}
        />
        <span className="hint">Like = or Made - on every video, before the $.</span>
      </label>
      <label className="field">
        <span className="label">After the amount</span>
      <textarea
        rows={2}
        value={text}
        placeholder={'a day\n/day\nper day\ndaily'}
        aria-label="What follows the amount, one per line"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => save(text)}
      />
      <span className="hint">One per line - each video takes one. Empty: a day, /day, per day, daily.</span>
      </label>
    </>
  )
}
