// Formats the owner shares with everyone (his ask, 2026-11-29: share a
// format, "they can go consult [it] in the settings at all times" and add it
// when they want). The phone packs it (src/campaign/batchShare.ts): the
// format, its steps and rules, its product clips - never his own clips. Its
// files go to `share/<share id>/<key>` in the cutter-files bucket (his OK,
// 2026-11-28: the product clips through the Cutter's storage), what it is to
// `sharedformat:<share id>` in cutter_config. Any login reads the list and
// fetches a listed format's files; only the owner shares or stops sharing,
// which takes the row and its files away. Plain TypeScript, for Deno and tests.

/** A share's id: made by the server. */
export const SHARE_ID = /^[a-z0-9]{8,40}$/
/** A file's key inside a share: the phone's file id. */
export const SHARE_KEY = /^[A-Za-z0-9_-]{1,80}$/

export const formatRow = (shareId: string) => `sharedformat:${shareId}`
export const sharePath = (shareId: string, key: string) => `share/${shareId}/${key}`

/** The keys asked for that are fine to use: well formed, each once, at most `most`. */
export function cleanKeys(value: unknown, most = 500): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((k): k is string => typeof k === 'string' && SHARE_KEY.test(k)))].slice(0, most)
}

/** The shared formats from their rows, newest first; a broken row left out. */
export function formatsFrom(rows: readonly { key: string; value: string }[]): { id: string; from: string; at: string; pack: unknown }[] {
  return rows
    .flatMap((row) => {
      try {
        const v = JSON.parse(row.value) as { from?: string; at?: string; pack?: unknown }
        if (!v.pack || typeof v.at !== 'string') return []
        return [{ id: row.key.slice('sharedformat:'.length), from: v.from ?? 'Ziad', at: v.at, pack: v.pack }]
      } catch {
        return []
      }
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}
