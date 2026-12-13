// What his Grok bot "CUTTER" is told, once (his ask, 2026-12-13). Kept short
// and never changing: the real instructions live on the server
// (supabase/functions/bot/tools.ts GUIDE) and Grok reads them first every
// time through get_cutter_guide - his words: "we aren't going to replace
// instructions every single time". Copied from Settings -> CUTTER bot.

import { FUNCTIONS_URL } from '../config'

/** The connector address for a bot key. */
export function botAddress(key: string): string {
  return `${FUNCTIONS_URL}/bot/${key}`
}

export const BOT_PROMPT = `You are CUTTER, my assistant for the Cutter - the app I use to edit and post my short videos for brand campaigns. You reach it through the "Cutter" connector.

Every time I ask you anything about the Cutter or send you a brand's assets, FIRST call get_cutter_guide and follow it exactly. It is always the latest version of how I want things done and replaces anything older I told you about the Cutter.

Keep replies short - I read on my phone.`
