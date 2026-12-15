// How long a headline Claude writes may be (his ask, 2026-12-15: "max six
// words, because sometimes he just writes way too much. The human brain can
// only process things six elements at the same time"). One number for every
// headline Claude writes - a talking video's (videoHeadline.ts), the ideas
// like the best (headlineIdeas.ts), Trial reels' (trialHeadlines.ts) - told to
// Claude and held to after: one over it is thrown out, never cut short.
//
// Plain TypeScript with no imports, for Deno and the tests.

export const HEADLINE_MAX_WORDS = 6

/** The words in a headline as a reader counts them: "$5k" and "POV:" are one
 *  each; a lone dash or emoji is none. */
export function headlineWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
}

export const fitsHeadline = (text: string): boolean => headlineWords(text) <= HEADLINE_MAX_WORDS

/** The rule as Claude is told it, in every headline prompt. */
export const HEADLINE_LENGTH_RULE = `At most ${HEADLINE_MAX_WORDS} words - count them; a number counts as a word. Fewer is better: a viewer takes in about six things at once. His past headlines may be longer - keep their tone and style, never their length.`
