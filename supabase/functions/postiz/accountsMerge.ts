// A campaign's accounts as a phone saves them, put together with what the
// server has now (his report, 2026-11-29: an account he added to GoDaddy
// traderzi2 was taken off again eleven minutes later - a phone holding the
// campaign's accounts from before saved them back). The phone says what it
// started from (`seen`) and what he left ticked (`sent`): only what he ticked
// is added and only what he unticked is taken off; anything else changed on
// the server since stays. Plain TypeScript, for Deno and the tests.

export function mergeAccounts(now: readonly string[], seen: readonly string[] | null, sent: readonly string[]): string[] {
  // An older phone that doesn't say what it saw: what it sent, as before.
  if (!seen) return [...new Set(sent)]
  const added = sent.filter((id) => !seen.includes(id))
  const removed = new Set(seen.filter((id) => !sent.includes(id)))
  return [...new Set([...now.filter((id) => !removed.has(id)), ...added])]
}
