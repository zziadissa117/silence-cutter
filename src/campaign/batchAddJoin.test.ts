import { describe, expect, it } from 'vitest'

import { addToFormat } from './batch'

describe('a clip added to a format that the bank already has (his report, 2026-12-17)', () => {
  it('in another format as the chat: put in this one too', () => {
    expect(addToFormat([{ id: 'a', formats: ['dm1'], role: 'chat' }], 'dm2', 'chat')).toEqual({ join: 'a' })
  })
  it('already the chat here: a duplicate, skipped', () => {
    expect(addToFormat([{ id: 'a', formats: ['dm1'], role: 'chat' }], 'dm1', 'chat')).toBe('skip')
  })
  it('kept as a screen recording, added as the chat: a new clip for that part', () => {
    expect(addToFormat([{ id: 'a', formats: ['dm1'] }], 'dm1', 'chat')).toBe('new')
  })
  it('in no format at all (taken out of them all): put back in this one', () => {
    expect(addToFormat([{ id: 'a', formats: [], role: 'chat' }], 'dm1', 'chat')).toEqual({ join: 'a' })
  })
  it('not in the bank: new', () => {
    expect(addToFormat([], 'dm1', 'chat')).toBe('new')
  })
})
