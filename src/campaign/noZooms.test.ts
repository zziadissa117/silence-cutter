import { describe, expect, it } from 'vitest'

import { effectsFor } from './defaultEffects'
import { withoutZooms, type AngleEffects } from './effects'

describe("a video's Zooms switch off", () => {
  it('takes off every zoom - from its angle and from the defaults - and keeps the logo pop', () => {
    const angle: AngleEffects = { cutPunch: 'strong', hookPush: 'subtle', brandHit: 'strong', logoPop: true }
    expect(withoutZooms(angle)).toEqual({ cutPunch: 'off', hookPush: 'off', brandHit: 'off', logoPop: true })
    const plain: AngleEffects = { cutPunch: 'off', hookPush: 'off', brandHit: 'off', logoPop: false }
    const defaults: AngleEffects = { cutPunch: 'subtle', hookPush: 'subtle', brandHit: 'off', logoPop: false }
    const got = effectsFor(withoutZooms(plain), withoutZooms(defaults))
    expect([got.cutPunch, got.hookPush, got.brandHit]).toEqual(['off', 'off', 'off'])
  })
})
