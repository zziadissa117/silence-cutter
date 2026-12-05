import { describe, expect, it } from 'vitest'

import type { CaptionWord } from './captions'
import { colourMatch, conversation, pairTakes, pairTurns, piecesOf, scriptOf, seamColumn, sideOf, splitTurns, voiceEnds, type Turn } from './twin'

/** Words said one after another from `at`, `each` seconds apiece, with a
 *  short breath inside a line. */
function line(at: number, text: string, each = 0.3): CaptionWord[] {
  return text.split(' ').map((t, i) => ({ text: t, start: at + i * (each + 0.05), end: at + i * (each + 0.05) + each }))
}

// The script, as filmed: the left take talks and leaves room for the right,
// the right take waits through the left's lines (his own pauses differ a bit).
const left = [
  ...line(0.8, '2027 was the worst year'),
  ...line(4.9, 'I gained ten pounds'),
  ...line(8.6, 'how do you have time'),
  ...line(8.6 + 2.3, 'for all that'), // a short breath inside the line
]
const right = [
  ...line(2.9, 'was the best year'),
  ...line(6.6, 'I lost ten'),
  ...line(12.7, 'one app download it today'),
]

describe('two of you: his turns', () => {
  it('cuts a take at its longest pauses', () => {
    expect(splitTurns(left, 3).map((t) => t.words.length)).toEqual([5, 4, 8])
  })

  it('finds the turns of both takes by how the pauses fit the other side - left first', () => {
    const turns = pairTurns(left, right)
    expect(turns.left).toHaveLength(3)
    expect(turns.right).toHaveLength(3)
    expect(turns.left[0].words[0].text).toBe('2027')
    expect(turns.right[2].words[0].text).toBe('one')
  })

  it('keeps a breath inside a turn, cuts a long pause', () => {
    const turn = { start: 0, end: 4, words: [...line(0, 'a b'), ...line(0.9, 'c'), ...line(3, 'd')] }
    const pieces = piecesOf(turn, 10)
    expect(pieces).toHaveLength(2)
    expect(pieces[0].from).toBe(0)
  })
})

describe('two of you: the conversation', () => {
  const turns = pairTurns(left, right)
  const made = conversation({ turns: turns.left, length: 16 }, { turns: turns.right, length: 16 })

  it('goes left, right, left... with no dead air and no gaps', () => {
    const speakers = made.shots.map((s) => s.speaker).filter((s, i, all) => s !== all[i - 1])
    expect(speakers).toEqual(['left', 'right', 'left', 'right', 'left', 'right'])
    let at = 0
    for (const shot of made.shots) {
      expect(shot.at).toBeCloseTo(at)
      at += shot.length
    }
    expect(made.length).toBeCloseTo(at)
    // Shorter than either take: the waiting is gone.
    expect(made.length).toBeLessThan(13)
  })

  it('shows the side that talks next leading straight into its own turn', () => {
    const firstLeft = made.shots.filter((s) => s.speaker === 'left' && s.at < 3)
    const lastOfIt = firstLeft[firstLeft.length - 1]
    const rightStarts = made.shots.find((s) => s.speaker === 'right')!
    // The right side's listening ends where its own talking starts.
    expect(lastOfIt.right.to).toBeCloseTo(rightStarts.right.from, 5)
  })

  it('lets the side that just talked play on from where it stopped', () => {
    const lastLeftPiece = made.shots.filter((s) => s.speaker === 'left' && s.at < 3).pop()!
    const rightTalks = made.shots.find((s) => s.speaker === 'right')!
    expect(rightTalks.left.from).toBeCloseTo(lastLeftPiece.left.to, 5)
  })

  it('puts every word on the finished clock, in order, inside its shot', () => {
    expect(made.words.map((w) => w.text).join(' ')).toBe([...left, ...right].sort((a, b) => order(a) - order(b)).map((w) => w.text).join(' '))
    for (let i = 1; i < made.words.length; i++) expect(made.words[i].start).toBeGreaterThanOrEqual(made.words[i - 1].start)
  })

  it('freezes the side listening on one frame - only one of him moves (his ask, 2026-12-04)', () => {
    for (const shot of made.shots) {
      const listener = shot.speaker === 'left' ? shot.right : shot.left
      const talker = shot.speaker === 'left' ? shot.left : shot.right
      expect(listener.to).toBe(listener.from)
      expect(talker.to - talker.from).toBeCloseTo(shot.length, 6)
    }
  })

  it('holds the listener still however long the other side talks, never on him talking', () => {
    // The right says a long line while the left only paused 0.5 s.
    const l = [...line(0.5, 'one two'), ...line(1.9, 'again')]
    const r = [...line(1, 'yes'), ...line(4, 'this is a very long line he says with many words in it')]
    const turns = { left: splitTurns(l, 2), right: splitTurns(r, 2) }
    const talk = conversation({ turns: turns.left, length: 12 }, { turns: turns.right, length: 12 }, [
      { side: 'left', index: 0 },
      { side: 'right', index: 1 },
      { side: 'left', index: 1 },
    ])
    const long = talk.shots.filter((s) => s.speaker === 'right')
    const frozenAt = new Set(long.map((s) => s.left.from))
    expect(frozenAt.size).toBe(1)
    const at = [...frozenAt][0]
    for (const w of l) expect(at <= w.start || at >= w.end).toBe(true)
  })
})

/** Where a word falls in the conversation: left lines and right lines in turn. */
function order(w: CaptionWord): number {
  const turnsL = splitTurns(left, 3)
  const turnsR = splitTurns(right, 3)
  const l = turnsL.findIndex((t) => t.words.includes(w))
  if (l >= 0) return l * 2 * 100 + turnsL[l].words.indexOf(w)
  const r = turnsR.findIndex((t) => t.words.includes(w))
  return (r * 2 + 1) * 100 + turnsR[r].words.indexOf(w)
}

describe('two of you: the picture', () => {
  it('joins the halves where the backgrounds match', () => {
    const w = 100
    const h = 10
    const a = Array.from({ length: w * h }, () => 100)
    const b = Array.from({ length: w * h }, () => 100)
    // Him on the left in one, on the right in the other; the wall between matches.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < 45; x++) a[y * w + x] = 30
      for (let x = 58; x < w; x++) b[y * w + x] = 30
    }
    const x = seamColumn(a, b, w, h)
    expect(x).toBeGreaterThan(0.44)
    expect(x).toBeLessThan(0.59)
  })

  it('evens out the colour, gently', () => {
    expect(colourMatch([110, 100, 90], [100, 100, 100])).toEqual([1.1, 1, 0.9])
    expect(colourMatch([200, 100, 100], [100, 100, 100])[0]).toBe(1.25)
  })

  it('tells the side from his face', () => {
    expect(sideOf(0.3)).toBe('left')
    expect(sideOf(0.7)).toBe('right')
  })
})

describe('two of you: which takes go together', () => {
  const scripts = ['2027 was the worst year was the best year I gained ten pounds', 'the app that pays you to walk download it', 'my boss called me lazy so I quit']

  it('knows the script of a take', () => {
    expect(scriptOf(line(0, 'I gained ten pounds'), scripts)).toBe(0)
    expect(scriptOf(line(0, 'so I quit'), scripts)).toBe(2)
    expect(scriptOf(line(0, 'something else entirely here'), scripts)).toBeNull()
  })

  it('pairs every left take with every right take of the same script and place', () => {
    const room = [10, 10, 10, 10]
    const kitchen = [200, 200, 200, 200]
    const takes = [
      { id: 'L1', side: 'left' as const, at: 1, script: 0, look: room },
      { id: 'R1', side: 'right' as const, at: 2, script: 0, look: room },
      { id: 'L2', side: 'left' as const, at: 3, script: 0, look: room },
      { id: 'R2', side: 'right' as const, at: 4, script: 0, look: room },
      { id: 'L3', side: 'left' as const, at: 5, script: 1, look: room },
      { id: 'R3', side: 'right' as const, at: 6, script: 0, look: kitchen },
    ]
    const { pairs, alone } = pairTakes(takes)
    // The pair filmed together first; the two in the room mixed every way.
    expect(pairs[0]).toEqual({ left: 'L1', right: 'R1' })
    expect(pairs.map((p) => `${p.left}+${p.right}`).sort()).toEqual(['L1+R1', 'L1+R2', 'L2+R1', 'L2+R2'])
    expect(alone).toEqual([
      { id: 'L3', why: 'no right take of the same script' },
      { id: 'R3', why: 'no left take filmed in the same place' },
    ])
  })

  it('makes left x right videos: 6 left and 5 right takes are 30', () => {
    const takes = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `L${i}`, side: 'left' as const, at: i * 2 })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: `R${i}`, side: 'right' as const, at: i * 2 + 1 })),
    ]
    const { pairs } = pairTakes(takes)
    expect(pairs).toHaveLength(30)
    expect(new Set(pairs.map((p) => `${p.left}+${p.right}`)).size).toBe(30)
  })

  it('pairs one left and one right whichever was filmed first (his report, 2026-12-04)', () => {
    const takes = [
      { id: 'R', side: 'right' as const, at: 1, script: null },
      { id: 'L', side: 'left' as const, at: 2, script: null },
    ]
    expect(pairTakes(takes)).toEqual({ pairs: [{ left: 'L', right: 'R' }], alone: [] })
  })

  it('says plainly what a take is missing', () => {
    expect(pairTakes([{ id: 'L', side: 'left', at: 1 }]).alone[0].why).toBe('no right take yet')
  })
})

describe('a line never plays into the same take\'s next line', () => {
  // His report (2026-12-05): right says "I lost ten pounds", then a bit of
  // its next line plays before the left answers. The reader stretched
  // "pounds" over the pause, right up to "Got".
  const lost = line(2, 'I lost ten pounds')
  lost[3] = { ...lost[3], end: 4.95 }
  const got = line(5, 'Got mine down to three')
  const right: Turn[] = [
    { start: lost[0].start, end: lost[3].end, words: lost },
    { start: got[0].start, end: got[got.length - 1].end, words: got },
  ]
  const leftTurns: Turn[] = [
    { start: 1, end: 1.5, words: line(1, 'hey') },
    { start: 8, end: 8.5, words: line(8, 'what') },
  ]
  const order = [
    { side: 'right' as const, index: 0 },
    { side: 'left' as const, index: 1 },
    { side: 'right' as const, index: 1 },
  ]

  it('stops before the next line starts, even with the last word stretched', () => {
    const made = conversation({ turns: leftTurns, length: 20 }, { turns: right, length: 20 }, order)
    const first = made.shots.filter((s) => s.speaker === 'right')[0]
    expect(first.right.to).toBeLessThanOrEqual(5 - 0.08 + 1e-9)
  })

  it('ends a line where the sound goes quiet after its last word', () => {
    const [fixed] = voiceEnds(right, [{ from: 3.4, to: 4.9 }])
    expect(fixed!.end).toBeCloseTo(3.4)
    expect(fixed!.words[3].end).toBeCloseTo(3.4)
    const made = conversation({ turns: leftTurns, length: 20 }, { turns: [fixed, right[1]], length: 20 }, order)
    expect(made.shots.filter((s) => s.speaker === 'right')[0].right.to).toBeLessThan(3.7)
  })

  it('leaves a line alone when no quiet is found in it', () => {
    expect(voiceEnds(right, [])).toEqual(right)
  })
})
