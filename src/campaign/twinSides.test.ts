import { describe, expect, it } from 'vitest'

import type { BankFile } from './batch'
import { withSides } from './twinDrop'

const take = (id: string, at: number, role?: 'left' | 'right'): BankFile => ({ id, name: id, type: 'video/mp4', size: 1, filmedAt: at, ...(role ? { role } : {}) })

describe('two of you: every take gets a side', () => {
  it('his face where it was read; else the other side from the take filmed before', () => {
    const out = withSides([take('a', 1), take('b', 2), take('c', 3, 'left'), take('d', 4), take('e', 5)])
    expect(out.map((t) => t.role)).toEqual(['left', 'right', 'left', 'right', 'left'])
    expect(out.find((t) => t.id === 'c')?.sideGuessed).toBeUndefined()
    expect(out.find((t) => t.id === 'b')?.sideGuessed).toBe(true)
  })

  it('never gives a screen recording a side, and puts back one an older version did', () => {
    const screen: BankFile = { id: 's', name: 's', type: 'video/mp4', size: 1, role: 'screen' }
    const lost: BankFile = { id: 'l', name: 'l', type: 'video/mp4', size: 1, role: 'right', sideGuessed: true }
    const out = withSides([take('a', 1, 'left'), screen, lost, take('b', 2)])
    expect(out.map((t) => t.role)).toEqual(['left', 'screen', 'screen', 'right'])
    expect(out.find((t) => t.id === 'l')?.sideGuessed).toBeUndefined()
  })
})
