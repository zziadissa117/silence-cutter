// How a headline Claude writes must sound (his report 2026-12-15: the
// headline is "almost always too long or too corny, and I rewrite it every
// time"): plain words he would say out loud, not an ad or an AI. One rule for
// the talking video's headline (videoHeadline.ts) and the ideas like the best
// (headlineIdeas.ts), told to Claude and held to after: a headline with one
// of the CORNY phrases is thrown out, never edited.
//
// The phrases come from research on what kills a hook (CHANGELOG, 2026-12-15):
// hype words and AI-isms readers tune out, clickbait and engagement bait the
// platforms push down. Only ones with no plain meaning are thrown out in code
// ("leverage" is a real word in a trading video, "crazy" is his own); the rest
// Claude is only told to avoid.
//
// Plain TypeScript with no imports, for Deno and the tests.

/** Thrown out wherever they appear, English and French, as whole words
 *  whatever the case. */
export const CORNY = [
  'game changer',
  'game-changer',
  'game changing',
  'game-changing',
  'level up',
  'next level',
  'secret weapon',
  'the secret to',
  'mind blowing',
  'mind-blowing',
  'jaw dropping',
  'jaw-dropping',
  'life changing',
  'life-changing',
  'changed my life',
  'hidden gem',
  'cutting-edge',
  'unleash',
  'supercharge',
  'skyrocket',
  'revolutionize',
  'revolutionary',
  'seamless',
  'seamlessly',
  'effortless',
  'effortlessly',
  'delve',
  "you won't believe",
  'you will not believe',
  'nobody is talking about',
  'no one is talking about',
  "nobody's talking about",
  'nobody talking about',
  'no one talking about',
  'stop scrolling',
  'wait for it',
  'watch till the end',
  'watch until the end',
  'hear me out',
  'let that sink in',
  'tag a friend',
  'comment below',
  'révolutionnaire',
  'ça va changer ta vie',
  'tu ne vas pas y croire',
  "personne n'en parle",
  'attends la fin',
  "regarde jusqu'à la fin",
  'arrête de scroller',
]

/** Lowercase, one kind of apostrophe, words split by single spaces:
 *  "Nobody’s  TALKING" reads "nobody's talking". */
function plain(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}'$-]+/gu, ' ')
    .trim()
  return ` ${words.replace(/\s+/g, ' ')} `
}

const PHRASES = CORNY.map(plain)

/** The corny phrase in a headline, or null when it has none. */
export function cornyIn(text: string): string | null {
  const said = plain(text)
  const found = PHRASES.find((phrase) => said.includes(phrase))
  return found ? found.trim() : null
}

/** How a headline must sound, as Claude is told it - after the length rule. */
export const HEADLINE_STYLE_RULE = `It must sound like him talking, not like an ad or an AI: plain words he would say out loud, sentence case, at most one word in capitals for stress. No emoji, hashtags, quotation marks, brackets or dashes, no colon except in "POV:", no "?!" or "!!". Never: game-changer, level up, next level, secret weapon, mind-blowing, life-changing, hidden gem, unleash, unlock, elevate, ultimate, must-have, seamless, revolutionary, cutting-edge, "you won't believe", "nobody is talking about this", "stop scrolling", "wait for it", "watch till the end", "did you know", "hear me out". In French, never: révolutionnaire, incontournable, le secret, de ouf, "personne n'en parle", "ça va changer ta vie", "attends la fin". No motivational quotes, puns, or "comment"/"tag a friend".`
