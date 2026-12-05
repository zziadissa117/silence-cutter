import { expect, it } from 'vitest'

import { PROMPTER_SCRIPT, openPrompter } from './prompterLink'

it('hands the script to the teleprompter page and opens it on the side asked for', () => {
  const went: string[] = []
  openPrompter('  LEFT: Hi.\nRIGHT: Hello.  ', 'right', (to) => went.push(to))
  expect(localStorage.getItem(PROMPTER_SCRIPT)).toBe('LEFT: Hi.\nRIGHT: Hello.')
  expect(went).toEqual(['/prompter.html?side=right'])
  openPrompter('A plain script.', undefined, (to) => went.push(to))
  expect(went[1]).toBe('/prompter.html')
})
