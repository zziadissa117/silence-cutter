import { describe, expect, it } from 'vitest'

import type { BankFile, BatchFormat } from './batch'
import { shownWords } from './TwinCaptions'

const words = (text: string) => text.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.5 }))
const format: BatchFormat = { id: 'two', kind: 'twin', name: 'Two of me', scripts: ['LEFT: I downloaded Lockin today.\nRIGHT: Send me the link.'] }
const take = (extra: Partial<BankFile>): BankFile => ({ id: 'L', name: 'L.mov', type: 'video/quicktime', size: 1, role: 'left', ...extra })

describe('two of you: the captions he fixes', () => {
  it('shows a take as its videos do: heard, with the script spelling', () => {
    const shown = shownWords(take({ captions: words('I downloaded lock in today') }), format)
    expect(shown?.map((w) => w.text).join(' ')).toContain('Lockin')
  })

  it('keeps his own fix exactly as he typed it - never respelled by the script', () => {
    const shown = shownWords(take({ captions: words('I downloaded LOCK IN today'), checked: true }), format)
    expect(shown?.map((w) => w.text).join(' ')).toBe('I downloaded LOCK IN today')
  })

  it('has nothing to fix before the take is heard', () => {
    expect(shownWords(take({}), format)).toBeNull()
  })
})
