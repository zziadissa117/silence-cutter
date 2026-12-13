import { describe, expect, it } from 'vitest'

import { BOT_PROMPT } from './botPrompt'

describe("Grok's own instructions", () => {
  it('only send it to the guide on the server, so they never need pasting again', () => {
    expect(BOT_PROMPT).toContain('get_cutter_guide')
    expect(BOT_PROMPT.length).toBeLessThan(700)
  })
})
