// The teleprompter test page (prompter.html, his ask 2026-12-03): the script
// cut into lines (lines.ts), made into a real video on the phone - so the
// iPhone plays it by itself in a Picture-in-Picture window over the Camera
// app, where a page's own drawing would stop the moment it is left - and that
// window opened with a tap.

import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'

import { parseTwinScript } from '../campaign/twinScript'
import { sideLines, splitScript, timeLines, type PrompterLine, type Side } from './lines'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const scriptBox = $<HTMLTextAreaElement>('script')
const speed = $<HTMLInputElement>('speed')
const speedSaid = $<HTMLSpanElement>('speedSaid')
const widget = $<HTMLButtonElement>('widget')
const said = $<HTMLParagraphElement>('said')
const video = $<HTMLVideoElement>('video')
const list = $<HTMLOListElement>('lines')
const sides = $<HTMLDivElement>('sides')

const SAMPLE =
  "Stop paying for prop firms that never pay you out. I tested twelve of them this year, and only one actually paid me on time. It's called Gold Funding, and the drawdown is twelve percent. Use code WELCOME50 for half off your first challenge. Link in bio."
const FPS = 30
/** The countdown before the first line. */
const LEAD = 3

const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(`prompter.${key}`, value)
  } catch {
    // Only a convenience.
  }
}
const kept = (key: string) => {
  try {
    return localStorage.getItem(`prompter.${key}`)
  } catch {
    return null
  }
}

type Reading = Side | 'both'
const asked = new URLSearchParams(location.search).get('side')
scriptBox.value = kept('script') ?? SAMPLE
speed.value = kept('speed') ?? '155'
let shape: 'wide' | 'tall' = kept('shape') === 'tall' ? 'tall' : 'wide'
/** Which side of a LEFT:/RIGHT: script he is filming. */
let reading: Reading = asked === 'left' || asked === 'right' ? asked : kept('side') === 'right' ? 'right' : kept('side') === 'both' ? 'both' : 'left'

const pick = <T extends string>(name: string, now: () => T, set: (value: T) => void) => {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(`[data-${name}]`)]
  const show = () => buttons.forEach((b) => b.classList.toggle('on', b.dataset[name] === now()))
  show()
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      set(b.dataset[name] as T)
      keep(name, now())
      show()
      void make()
    }),
  )
}
pick<'wide' | 'tall'>('shape', () => shape, (v) => (shape = v))
pick<Reading>('side', () => reading, (v) => (reading = v))

/** The speed the video was made at; the slider then only plays it faster or
 *  slower, so a change of speed never waits for it to be made again. */
let madeAt = Number(speed.value)
let seconds = 0
const rate = () => Number(speed.value) / madeAt
const showSpeed = () => {
  speedSaid.textContent = `· ${speed.value} words a minute`
  // A video is only played between half and twice its speed: past that it is made again.
  if (seconds > 0 && (rate() < 0.5 || rate() > 2)) return void make()
  video.defaultPlaybackRate = video.playbackRate = rate()
  if (seconds > 0 && !widget.disabled) said.textContent = ready()
}
const ready = () => `Ready - ${timed.length} lines, ${Math.round(seconds / rate())} s.`
speed.addEventListener('input', () => {
  keep('speed', speed.value)
  showSpeed()
})
// Made again by itself when the script changes: never a button for it.
let typing = 0
scriptBox.addEventListener('input', () => {
  clearTimeout(typing)
  typing = window.setTimeout(() => void make(), 900)
})

const ease = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))

/** Lines wrapped to the width, for a line too long for one row. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const rows: string[] = []
  let row = ''
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word
    if (ctx.measureText(next).width > width && row) {
      rows.push(row)
      row = word
    } else row = next
  }
  if (row) rows.push(row)
  return rows
}

/** One frame at `t`: the line being said big and bright in the middle, the
 *  one before above and the next ones below, dimmed, sliding up as he goes. */
export function draw(ctx: CanvasRenderingContext2D, lines: PrompterLine[], t: number, w: number, h: number) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  const big = Math.round(Math.min(w, h * 1.5) * 0.1)
  const gap = big * 2.1
  if (t < LEAD) {
    ctx.fillStyle = '#fff'
    ctx.font = `800 ${big * 2.4}px -apple-system, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(Math.ceil(LEAD - t)), w / 2, h / 2)
    ctx.font = `600 ${Math.round(big * 0.7)}px -apple-system, system-ui, sans-serif`
    ctx.fillStyle = '#8e8e93'
    ctx.fillText(lines[0]?.text ?? '', w / 2, h / 2 + big * 2)
    return
  }
  const s = t - LEAD
  let i = lines.findIndex((l) => s < l.end)
  if (i < 0) i = lines.length - 1
  // Where the list is: on line i, sliding in from the one before over its first moment.
  const slide = ease((s - lines[i].start) / 0.28)
  const pos = i === 0 ? 0 : i - 1 + slide
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let k = Math.max(0, i - 2); k < Math.min(lines.length, i + 4); k++) {
    const y = h * 0.42 + (k - pos) * gap
    if (y < -gap || y > h + gap) continue
    const near = Math.max(0, 1 - Math.abs(k - pos))
    const size = Math.round(big * (0.72 + 0.28 * near))
    ctx.font = `${near > 0.5 ? 800 : 600} ${size}px -apple-system, system-ui, sans-serif`
    ctx.fillStyle = lines[k].wait
      ? `rgba(139,124,255,${0.5 + 0.5 * near})`
      : k < pos - 0.5
        ? 'rgba(255,255,255,0.28)'
        : `rgba(255,255,255,${0.38 + 0.62 * near})`
    const rows = wrap(ctx, lines[k].text, w * 0.9)
    rows.forEach((row, r) => ctx.fillText(row, w / 2, y + (r - (rows.length - 1) / 2) * size * 1.1))
  }
  // How far through, along the bottom.
  const total = lines[lines.length - 1].end
  ctx.fillStyle = '#6d5cf6'
  ctx.fillRect(0, h - 6, (w * Math.min(s, total)) / total, 6)
}

let timed: PrompterLine[] = []
let url: string | null = null
/** Counts each making: a newer one stops the one before. */
let making = 0

/** The lines he reads: one side of a LEFT:/RIGHT: script, or all of it. */
function linesOf(script: string): string[] {
  const turns = parseTwinScript(script)
  sides.hidden = !turns
  if (!turns) return splitScript(script)
  return (reading === 'both' ? null : sideLines(turns, reading)) ?? turns.flatMap((t) => splitScript(t.text))
}

async function make() {
  const mine = ++making
  clearTimeout(typing)
  const script = scriptBox.value.trim()
  widget.disabled = true
  seconds = 0
  keep('script', script)
  const lines = script ? linesOf(script) : []
  madeAt = Number(speed.value)
  timed = timeLines(lines, madeAt)
  list.replaceChildren(...timed.map((l) => Object.assign(document.createElement('li'), { textContent: l.text })))
  if (timed.length === 0) {
    said.textContent = 'Paste your script above.'
    return
  }
  if (typeof VideoEncoder === 'undefined') {
    said.textContent = "This browser can't make the widget. Open this page in Safari on your iPhone."
    return
  }
  said.textContent = 'Getting ready…'
  const [w, h] = shape === 'wide' ? [960, 540] : [540, 720]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: FPS })
  try {
    await output.start()
    const end = LEAD + timed[timed.length - 1].end + 2
    const frames = Math.ceil(end * FPS)
    for (let n = 0; n < frames; n++) {
      if (mine !== making) return void output.cancel().catch(() => {})
      draw(ctx, timed, n / FPS, w, h)
      await source.add(n / FPS, 1 / FPS)
      if (n % 30 === 0) said.textContent = `Getting ready… ${Math.round((n / frames) * 100)}%`
    }
    await output.finalize()
    if (mine !== making) return
    const buffer = (output.target as BufferTarget).buffer!
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }))
    video.src = url
    // The widget can only be asked for once the video is loaded, so the
    // button waits for that here - never after the tap.
    video.addEventListener(
      'loadedmetadata',
      () => {
        if (mine !== making) return
        seconds = end
        video.defaultPlaybackRate = video.playbackRate = rate()
        said.textContent = ready()
        widget.disabled = false
      },
      { once: true },
    )
    video.load()
  } catch (error) {
    if (mine === making) said.textContent = `It couldn't be made: ${error instanceof Error ? error.message : String(error)}`
  }
}

showSpeed()
void make()

/** Back or forward one line from where the video is. */
function jump(by: number) {
  const s = video.currentTime - LEAD
  let i = timed.findIndex((l) => s < l.end)
  if (i < 0) i = timed.length - 1
  const to = Math.max(0, Math.min(timed.length - 1, i + by))
  video.currentTime = LEAD + timed[to].start
}

if ('mediaSession' in navigator) {
  const set = (action: MediaSessionAction, handler: () => void) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler)
    } catch {
      // Not every action on every phone.
    }
  }
  set('seekbackward', () => jump(-1))
  set('seekforward', () => jump(1))
  set('previoustrack', () => jump(-1))
  set('nexttrack', () => jump(1))
}

// The widget is asked for in the same instant as the tap, before anything
// is waited on: Safari forgets the tap across an await ("The request is not
// triggered by user activation" - his test, 2026-12-04, when play() was
// awaited first).
widget.addEventListener('click', startWidget)

function startWidget() {
  const v = video as HTMLVideoElement & { webkitSetPresentationMode?: (mode: string) => void; webkitSupportsPresentationMode?: (mode: string) => boolean }
  const failed = (error: unknown) => {
    said.textContent = `The widget couldn't open (${error instanceof Error ? error.message : String(error)}). Tap the small two-squares button on the video itself, or swipe home while it plays.`
  }
  try {
    video.currentTime = 0
    video.playbackRate = rate()
    if (v.webkitSupportsPresentationMode?.('picture-in-picture') && v.webkitSetPresentationMode) {
      // iPhone Safari: its own way, which never waits.
      v.webkitSetPresentationMode('picture-in-picture')
      video.play().catch(failed)
    } else if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
      const asked = video.requestPictureInPicture()
      video.play().catch(failed)
      asked.catch(failed)
    } else {
      said.textContent = "This browser can't float the video. Open this page in Safari on your iPhone."
      return
    }
    said.textContent = 'Widget open - swipe home and open the Camera app.'
  } catch (error) {
    failed(error)
  }
}
