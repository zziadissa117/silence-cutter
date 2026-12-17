// A format's music level, set by hand (his ask, 2026-12-17: "you can do it
// automatically first. If I don't like it, I can maybe do it manually ...
// only this specific format"). Auto until he moves it: a song as it is, a
// steady background sound lower (backgroundSound.ts). Saved when he lets go.

import { useState } from 'react'

import { BACKGROUND_DB } from './backgroundSound'

const LOWEST = -30
const HIGHEST = 6

export function MusicVolume({ value, onSave }: { value: number | undefined; onSave: (db: number | undefined) => void }) {
  const [db, setDb] = useState<number | undefined>(value)
  const shown = db ?? 0
  const save = () => {
    if (db !== value) onSave(db)
  }
  return (
    <div className="setting music-volume">
      <div className="setting-text">
        <span className="row-name">Music volume{db === undefined ? ' · Auto' : ` · ${db > 0 ? '+' : ''}${db} dB`}</span>
        <span className="row-line wrap">
          {db === undefined
            ? `Set by itself: a song as it is, a steady background sound (AC, rain) ${-BACKGROUND_DB} dB lower. Slide to set it for this format only.`
            : 'Your level, for this format only.'}
        </span>
        <input
          type="range"
          min={LOWEST}
          max={HIGHEST}
          step={1}
          value={shown}
          aria-label="Music volume for this format"
          onChange={(e) => setDb(Number(e.target.value))}
          onPointerUp={save}
          onKeyUp={save}
          onBlur={save}
        />
      </div>
      {db !== undefined ? (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setDb(undefined)
            onSave(undefined)
          }}
        >
          Auto
        </button>
      ) : null}
    </div>
  )
}
