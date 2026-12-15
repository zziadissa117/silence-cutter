import { describe, expect, it } from 'vitest'

import { tribePlace } from './tribe'

describe('where a Trybe video is listed (Submitted, his ask 2026-12-15)', () => {
  it('made and not sent: to send', () => {
    expect(tribePlace({ version: 1 })).toBe('send')
  })
  it('this go submitted: in Revisions', () => {
    expect(tribePlace({ version: 2, submitted: 2 })).toBe('revisions')
  })
  it('edited again since it was submitted: to send again', () => {
    expect(tribePlace({ version: 3, submitted: 2 })).toBe('send')
  })
  it('being edited again: with the ones to send', () => {
    expect(tribePlace({ version: 2, submitted: 2, editing: true })).toBe('send')
  })
  it('approved: approved, submitted or not', () => {
    expect(tribePlace({ version: 2, submitted: 2, approvedAt: 5 })).toBe('approved')
    expect(tribePlace({ version: 1, approvedAt: 5 })).toBe('approved')
  })
})
