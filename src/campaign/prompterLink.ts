// A script handed to the teleprompter page (prompter.html, a page of its own):
// kept where that page reads its script, then the page is opened on the side
// he is about to film - no copy and paste (his rule: least input).

/** Where the teleprompter page keeps its script (src/prompter/main.ts). */
export const PROMPTER_SCRIPT = 'prompter.script'

/** The teleprompter's address for one side of a LEFT:/RIGHT: script. */
export const prompterPage = (side?: 'left' | 'right') => (side ? `/prompter.html?side=${side}` : '/prompter.html')

/** Opens the teleprompter on `script`. `go` is the leaving itself (tests). */
export function openPrompter(script: string, side?: 'left' | 'right', go: (to: string) => void = (to) => (window.location.href = to)) {
  try {
    localStorage.setItem(PROMPTER_SCRIPT, script.trim())
  } catch {
    // The page opens on its last script; he can paste it there.
  }
  go(prompterPage(side))
}
