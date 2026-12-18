// Fixing a video before it is made, the way TikTok's editor works (his ask,
// 2026-11-10: "make it pretty similar to the TikTok one"): dark, the video big
// at the top, the time and play under it, then the timeline of what plays -
// the kept parts back to back as clips of small frames (filmstrip.ts), the
// cut bits hidden (no words under them since 2026-12-07) - and a row of bars
// for the headline and each thing put on. A playhead fixed in the middle:
// slide the timeline to move through the video, pinch it to zoom.
//
// Tap a clip: a white frame with an arrow at each end. Drag an arrow inward
// to trim, outward to bring back what was cut there (never past the next
// clip's footage); the clip tools come up along the bottom (Split at the
// playhead, Delete). Tap a bar: its middle moves it along the video, its
// ends change when it comes up and how long it stays. Nothing tapped, the
// toolbar puts things on: Overlay, Sound, Extra edits (Pop-in and Zooms) and
// the checks below - one panel open at a time (his ask, 2026-12-15).
// Edges snap to the gaps between words only within a few pixels. Play runs
// only the kept parts, exactly as the video will be. Nothing is made until he
// is done, and the recording itself is never changed - see cuts.ts.
//
// A video before him and one after (clips.ts - his ask, 2026-12-15: "A +
// button on a white square at the very start of the first clip on the
// timeline, and the same + button at the very end of the whole timeline"):
// a white + at each end opens the phone's videos at once; the one picked is
// a clip of its own at that end (EndTile), played in Play and in the finished
// video, tapped for Done / Muted / Delete. Everything of his sits after the
// clip before, as in the finished video (endClips.ts).
//
// Over the video, as in TikTok's editor: the headline is where it will be -
// drag it to move it, pinch it to size it - and Overlay puts his own words,
// a picture or a video (from his phone or the banks) on at the playhead,
// each dragged and pinched the same way. Words and the headline are drawn
// by the render's own code (overlay.ts).
//
// Smooth on a phone because little moves while he scrolls: the timeline is
// laid out only around what is on screen and only again when the cuts, the
// zoom or that stretch change; the timer and buttons follow at most once a
// frame; and the video is asked for one frame at a time - always the latest
// place - instead of a new jump on every scroll event.

import { pickArrived, pickSaved } from '../pickWatch'
import { report } from '../report'
import { VideoPicker } from '../VideoPicker'
import type { ClipInfo, ClipPlace } from './clips'
import { afterClip, clockLeft, playingAt } from './editPlay'
import { beforeMove, endClipId, nearestRaw, offPick, openSpotFor, placeAt, rawPos, spotPos, type EndLengths, type EndPicks, type EndSpot, type EndState } from './endClips'
import { CLOCK_STOPPED, joinedSegments, momentsPassed, redrawMoments, type JoinedRange, type PlaySegment } from './playClock'
import { PreviewPlayer, playLine } from './previewPlayer'
import { DeadZone } from './DeadZone'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

import type { Range } from '../media/silenceMath'
import { cutOut, putBack, type CutCheck } from './noiseCuts'
import { captionY, type CaptionWord } from './captions'
import {
  formatPrecise,
  markLabel,
  outputTime,
  joinParts,
  partAt,
  playableFrom,
  rulerSteps,
  snapTo,
  clipsOf,
  keptLength,
  sourceAt,
  speedOf,
  splitAt,
  SPEEDS,
  trimPart,
  withSpeed,
} from './cuts'
import { frameAt, THUMB, useFilmstrip, type Filmstrip } from './filmstrip'
import { HEADLINE_FAMILY, headlineFontReady } from './headlineFont'
import { ChevronLeft, FullIcon, PauseIcon, PlayIcon, RedoIcon, UndoIcon } from './icons'
import { HEADLINE_SCALE, HEADLINE_STYLES, LIMITS, parseWordList, type BankPicture, type Headline, type HeadlinePlace, type HeadlineStyle } from './look'
import {
  PICTURE_SECONDS,
  PICTURE_WIDTH,
  TEXT_BASE_PCT,
  TEXT_START,
  centerOf,
  isSound,
  isText,
  isVideo,
  longestFor,
  SOUND_DB,
  newPictureId,
  previewBoxes,
  textHeadline,
  type ManualPicture,
} from './manualPictures'
import { drawHeadline, layoutHeadline, type HeadlineLayout } from './overlay'
import { followOverlay, newRun, overlayLine, rest, unlock, type OverlayRun } from './overlayPlay'
import { effectFile, SoundPicker, type PickedSound } from './SoundPicker'
import { useKeyboard } from './CaptionSheet'
import type { MotionSound } from './motion/sfx'

/** How much timeline a second takes at first: room enough to read the words. */
const START_PX = 110
/** The zoom steps of - and +; pinching goes anywhere between the ends. */
const ZOOMS = [40, 110, 300, 800, 2000]
const MIN_PX = ZOOMS[0]
const MAX_PX = ZOOMS[ZOOMS.length - 1]
/** How near a word's edge a trim has to come to land on it: right on it -
 *  at 10 px (a fingertip) a trim jumped to the next word when he meant
 *  between them (2026-11-02). */
const SNAP_PX = 4
/** The timeline from the top, as in TikTok: the time marks, the clips (its
 *  frames), then a row for each thing put on. */
const CLIP_TOP = 24
const CLIP_H = THUMB.height
// No words under the clips (his ask, 2026-12-07: they took too much room;
// the captions are in their sheet, the arrow over the toolbar).
const ROWS_TOP = CLIP_TOP + CLIP_H + 8
const ROW_H = 34
/** A bar in its row, at full height (campaign.css: `.cuts.tiktok .tl-bar`). */
const BAR_H = 28
/** On one screen (fitScreen), the timeline keeps room for this many rows of
 *  things put on at full height. */
const ROWS_SHOWN = 3
/** The thinnest a row gets while the screen has room for more timeline: a
 *  bar of 20 px - still a fingertip's tap to pick, its ends to drag. */
export const ROW_MIN = 24
/** Thinner than this a row never gets, whatever the count (a bar of 2 px):
 *  past it the rows would rather spill than vanish. */
const ROW_LEAST = 4

/** How the rows of things put on are laid out under the clips. */
export interface RowLayout {
  /** Each row's height, px. */
  rowH: number
  /** A bar's height in its row. */
  barH: number
  /** All the rows together: the ruler holds this much under the clips. */
  rowsH: number
  /** Thinner than full height. */
  thin: boolean
}

/** The rows of things put on, on one screen: never slid up or down inside
 *  the timeline (his report, 2026-12-16: "It should never be scrollable. It
 *  should be maybe zoomed out a little"). Three rows or fewer at full
 *  height, as before. More, and every row gets thinner together to fit the
 *  room the timeline keeps for three; at ROW_MIN they stop thinning and the
 *  timeline takes more of the screen (the video above it smaller) - but
 *  never more than half of what the video and the rows share (`shared`,
 *  measured: sharedRoom): past that they get thinner still. A screen with
 *  no room even for three keeps the room for three, as before (2026-12-16,
 *  tried: it set no limit at all, the toolbar pushed off the screen). Every
 *  row shows. */
export function rowLayout(rows: number, shared: number | null = null): RowLayout {
  const n = Math.max(1, Math.ceil(rows))
  if (n <= ROWS_SHOWN) return { rowH: ROW_H, barH: BAR_H, rowsH: n * ROW_H, thin: false }
  const room = ROWS_SHOWN * ROW_H
  let rowH = Math.max(ROW_MIN, Math.floor(room / n))
  const most = Math.max(room, shared === null ? Infinity : Math.floor(Math.max(0, shared) / 2))
  if (n * rowH > most) rowH = Math.max(ROW_LEAST, Math.floor(most / n))
  // The gap between two rows shrinks with them: 6 px of 34, at least 2.
  const gap = Math.min(ROW_H - BAR_H, Math.max(2, Math.round((rowH * (ROW_H - BAR_H)) / ROW_H)))
  return { rowH, barH: rowH - gap, rowsH: Math.max(room, n * rowH), thin: true }
}

/** What the video and the rows of things put on share on one screen, from
 *  the screen as laid out: the video takes what the rest leaves, so its room
 *  (`videoRoom`: from its top to the bottom of the part it sits in) and the
 *  rows' (`rowsH`) together - less what spills past the screen's bottom
 *  (the toolbar pushed under it: the video squeezed to nothing, its room
 *  then less than nothing - the part it sits in no taller than its head).
 *  Null while nothing is laid out (every box at 0) - not for a video
 *  squeezed to nothing with the toolbar still on the screen, its room less
 *  than nothing too (2026-12-16, tried: taken for "not laid out", a window
 *  made short at once left the rows squeezing the video out). */
export function sharedRoom(videoRoom: number, rowsH: number, spill: number): number | null {
  if (videoRoom === 0 && spill === 0) return null
  return Math.round(videoRoom + rowsH - Math.max(0, spill))
}

const clampPx = (px: number) => Math.min(MAX_PX, Math.max(MIN_PX, px))

/** How things stood before a change, for Undo and Redo: the cuts, what is
 *  over the video and the videos joined on at the ends (taken as they are
 *  when a change leaves them be). */
interface Snapshot {
  keep: Range[]
  overlays: ManualPicture[]
  ends?: EndState
}

/** The white + at each end of the timeline (his ask, 2026-12-15): a thumb's
 *  square, in the clips' row, this far from the clip beside it - further
 *  while that clip is tapped, so its trim arrow (22 px, and a finger's
 *  12 px around it) stays free. */
const END_ADD = 44
const END_GAP = 10
const END_GAP_PICKED = 38
/** A clip joined on narrower than this shows no "Before" / "After" on it. */
const END_TAG_ROOM = 76
/** How long Play waits at most for a video joined on to be ready for it. */
const END_WAIT_MS = 4000
/** Nothing can be put over the videos joined on: the render draws nothing
 *  over them (render.ts writeClip). */
const ON_END_CLIP = 'Move the playhead onto your own video - the videos before and after play as they are, with nothing over them.'

/** The videos joined on before and after him (clips.ts) on the timeline -
 *  EditScreen's timeline editor only (his ask, 2026-12-15): the questions
 *  page's own clips (job.day.clips), added here with the white + at each end. */
export interface EndClips {
  /** This video's own picks and their sound as the screen opens
   *  (job.day.clips, clips.clipMuted). */
  start: EndState
  /** Its angle's clip at each end. */
  angle: EndPicks
  /** Every clip on this phone. */
  all: readonly ClipInfo[]
  /** A clip's file, from the phone's storage. */
  load: (id: string) => Promise<Blob | null>
  /** A video from the phone kept as a clip (clips.addClip): what it is, or
   *  an error in plain words when it can't be used. */
  add: (file: File) => Promise<ClipInfo>
  /** The clips at the ends as they are now - after each change, Undo and
   *  Redo too: kept for the video at once. */
  onChange: (state: EndState) => void
}

/** How near the middle (a share of the frame) a thing has to come to snap
 *  onto it, its guide line showing - as in TikTok (2026-11-02). */
const CENTER_SNAP = 0.025
const NO_GUIDES = { x: false, y: false }

/** While a finger drags something on the timeline, holding it near the
 *  timeline's left or right edge scrolls the timeline on by itself, faster
 *  the closer it is, and the thing keeps moving with it (his ask,
 *  2026-11-16: "make it so it actually slides and moves (so you don't have
 *  to dezoom, then slide, then swipe, and slide again)"). `extra` is how far
 *  it has scrolled since the drag began, to add to the finger's distance. */
/** How long after Play starts or lands on a clip the player's word on where
 *  it is isn't taken against it, and how close before a clip counts as in it. */
const LANDING_MS = 450
const BEFORE_CLIP = 0.08

/** The first cuts' numbers were sent (once a page). */
let playReported = false

/** This phone refused to start the player again after a cut (editPlay.ts):
 *  Play jumps while playing, as it used to, until the page is opened again. */
let jumpWhilePlaying = false

/** How the first drawn Plays went: sent for this many a page. */
const PLAY_REPORTS = 3
let drawnReports = 0
/** The sound's clock found as he came back to the app with the timeline open
 *  was said (once a page): what iOS leaves it as. */
let backReported = false
/** The Cutter's own Play failing this many times in a row on one video: the
 *  phone's player plays it, until another video is opened. Once, it is opened
 *  again: one decoder error used to send every Play of the visit back to the
 *  phone's player, standing still at each cut (his reports, 2026-12-10/14). */
const PLAY_FAILS = 2
/** While playing, React draws the screen again at least this often (ms); in
 *  between, only when something it draws comes up or goes. */
const PLAY_REDRAW_MS = 1000
/** The videos and sounds put on in Play (overlayPlay.ts): how they went, a
 *  refusal by the phone, a video it can't play - each said once a page. */
let overlaysReported = false
let overlayRefusedReported = false
let overlayFailedReported = false

export function edgeScroll(strip: HTMLElement | null, onScrolled: () => void) {
  const scroll0 = strip?.scrollLeft ?? 0
  let x = Number.NaN
  let frame = 0
  let stopped = false
  const tick = () => {
    frame = 0
    if (!strip || stopped || Number.isNaN(x)) return
    const box = strip.getBoundingClientRect()
    const zone = Math.min(64, box.width * 0.15)
    // Only in the last few pixels of the screen, and slow near them: it
    // raced 16 px a frame as soon as his thumb came near the side, and the
    // end he was setting jumped past where he wanted (2026-11-30).
    const zoneOf = Math.min(36, box.width * 0.08)
    const speed = x < box.left + zoneOf ? -(box.left + zoneOf - x) / zoneOf : x > box.right - zoneOf ? (x - (box.right - zoneOf)) / zoneOf : 0
    void zone
    if (speed === 0) return
    const before = strip.scrollLeft
    const eased = Math.sign(speed) * Math.min(1, speed * speed)
    strip.scrollLeft = before + eased * 9
    if (strip.scrollLeft === before) return
    onScrolled()
    frame = requestAnimationFrame(tick)
  }
  return {
    at(clientX: number) {
      x = clientX
      if (!frame) frame = requestAnimationFrame(tick)
    },
    extra: () => (strip ? strip.scrollLeft - scroll0 : 0),
    stop() {
      stopped = true
      cancelAnimationFrame(frame)
    },
  }
}

/** The same empty banks every time, so effects that follow them don't run
 *  again on every render. */
const NO_PICTURES: BankPicture[] = []
const NO_VIDEOS: { id: string; name: string; seconds: number; loadStill: () => Promise<Blob | null> }[] = []
/** No checks, the same every time: a new empty list on each render drew the
 *  clips (Track) again each time. */
const NO_CHECKS: CutCheck[] = []

/** The headline's id among the things on the video he can move. */
const HEADLINE = 'headline'
/** What can be open under the video, one at a time (his ask, 2026-12-15:
 *  "Only one panel open at a time: opening Sound closes Overlay, and the
 *  other way round"): the Overlay picker (his words, a picture or a video),
 *  the Sound picker, a tapped clip's speeds, and Extra edits - Pop-in and
 *  Zooms in the toolbar's row, behind a Back - and, on the edit screen that
 *  never scrolls, Check N's list. What he picked on the video has no panel
 *  (his report, 2026-12-15: "it doesn't block the preview at all"): his
 *  words' Style and a sound's Volume are the toolbar's own row, behind a
 *  Back, like Extra edits - going with what is picked, as a clip's speeds go
 *  with the clip. */
type Panel = 'overlay' | 'sound' | 'speed' | 'extra' | 'checks' | 'style' | 'volume' | null
/** The panels that go with what is tapped, closed when it is let go. */
const goesWithTapped = (panel: Panel) => panel === 'speed' || panel === 'style' || panel === 'volume'
/** How small and big words can be pinched: a headline's range. */
const TEXT_WIDTH = { min: TEXT_BASE_PCT * HEADLINE_SCALE.min, max: TEXT_BASE_PCT * HEADLINE_SCALE.max } as const

/** Where a thing put on at the playhead starts: the playhead's moment to the
 *  hundredth, never after it. Rounded to the nearest, it often started a few
 *  thousandths after the playhead - and the moment he tapped Done it was gone
 *  from the video (2026-12-15: 6 of 8 tries), until he moved on a little. */
function putOnAt(t: number): number {
  return Math.floor(t * 100 + 1e-6) / 100
}

/** The box a headline (or words of his) covers, as fractions of the frame -
 *  where a finger can take hold of it. */
function boxOfText(layout: HeadlineLayout, width: number, height: number): { left: number; top: number; width: number; height: number } {
  const pad = layout.style === 'box' ? layout.fontPx * 0.3 : layout.fontPx * 0.1
  const half = Math.max(...layout.lines.map((l) => l.width)) / 2 + pad
  const tall = layout.lines.length * layout.lineHeight
  const band = layout.style === 'snap'
  return {
    left: band ? 0 : (layout.centerX - half) / width,
    top: (layout.top - (band ? layout.fontPx * 0.42 : 0)) / height,
    width: band ? 1 : (half * 2) / width,
    height: (tall + (band ? layout.fontPx * 0.84 : 0)) / height,
  }
}

/** Where the box the headline's words are typed in sits on the video (its
 *  top, as a share of the frame's height), in the headline's own type. */
interface HeadlineBox {
  top: number
  weight: string
  family: string
  fontPx: number
}

/** The type a headline is laid out in ("800 14px <family>"), to type it in. */
function typeOf(layout: HeadlineLayout): Pick<HeadlineBox, 'weight' | 'family' | 'fontPx'> {
  const parts = /^(\S+)\s+[\d.]+px\s+(.+)$/.exec(layout.font)
  return { weight: parts?.[1] ?? '700', family: parts?.[2] ?? HEADLINE_FAMILY, fontPx: layout.fontPx }
}

/** The headline's words typed right on the video (his ask, 2026-12-15: "Tap
 *  the headline on the preview -> Edit -> type it right there"), and his own
 *  words the same way: a box over where they are, in their type, as tall as
 *  the words - or, when the iPhone's keyboard would cover it there, just
 *  above the keyboard, as the captions' sheet sits on it. Enter starts a new
 *  line; 80 characters at most, as wherever the headline is typed. Never
 *  under 16 px: the iPhone zooms the page into a smaller box. */
function HeadlineTyping({
  inputRef,
  value,
  box,
  frame,
  onChange,
  onDone,
  placeholder = 'Your headline',
  label = "The headline's words",
}: {
  inputRef: MutableRefObject<HTMLTextAreaElement | null>
  value: string
  box: HeadlineBox
  frame: MutableRefObject<HTMLDivElement | null>
  onChange: (text: string) => void
  onDone: () => void
  placeholder?: string
  label?: string
}) {
  /** How tall the keyboard is when it would cover the box over the video. */
  const [docked, setDocked] = useState<number | null>(null)
  useEffect(() => {
    const vv = typeof window === 'undefined' ? null : window.visualViewport
    if (!vv) return
    const check = () => {
      const keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
      const f = frame.current?.getBoundingClientRect()
      const tall = inputRef.current?.offsetHeight ?? 48
      const covered = keyboard > 40 && f !== undefined && f.top + box.top * f.height + tall > window.innerHeight - keyboard - 8
      setDocked(covered ? keyboard : null)
    }
    vv.addEventListener('resize', check)
    vv.addEventListener('scroll', check)
    return () => {
      vv.removeEventListener('resize', check)
      vv.removeEventListener('scroll', check)
    }
  }, [box.top, frame, inputRef])
  // As tall as the words in it.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value, docked, inputRef])
  const size = Math.max(16, Math.round(box.fontPx))
  const font = `${box.weight} ${size}px/${Math.round(size * 1.2)}px ${box.family}`
  const stay = (e: { stopPropagation: () => void }) => e.stopPropagation()
  return (
    <textarea
      ref={inputRef}
      className={`headline-typing${docked !== null ? ' docked' : ''}`}
      style={docked !== null ? { bottom: docked + 8, font } : { top: `${box.top * 100}%`, font }}
      rows={1}
      value={value}
      maxLength={LIMITS.headlineChars}
      placeholder={placeholder}
      aria-label={label}
      enterKeyHint="enter"
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      // Its taps are for the caret: not a tap on the video (Play) or a drag.
      onClick={stay}
      onPointerDown={stay}
      onPointerMove={stay}
      onPointerUp={stay}
    />
  )
}

/** A panel over the timeline, just above the toolbar (the edit screen on one
 *  screen, his ask 2026-12-15: "The edit screen must never scroll"): the
 *  Overlay or Sound picker, a clip's speeds, Check N's list - with its own
 *  scroll, the page never moving. `inRow`: in the toolbar's own row instead,
 *  over nothing - a new picture's name (his report, 2026-12-15: nothing over
 *  the preview or the bars). While the keyboard is up (a picture's name),
 *  just above the keyboard, as the captions' sheet sits on it - low enough
 *  that the video shows above it. */
function FloatPanel({ children, inRow = false }: { children: ReactNode; inRow?: boolean }) {
  const { inset, room } = useKeyboard()
  const typing = inset > 40
  return (
    <div
      className={`tl-float${inRow ? ' in-row' : ''}${typing ? ' over-keyboard' : ''}`}
      style={typing ? { bottom: inset, maxHeight: Math.max(140, Math.min(room * 0.45, room - 72)) } : undefined}
    >
      {children}
    </div>
  )
}

/** A box at least a fingertip big (44 x 88 px on a frame `width` x
 *  `height`), grown about its middle. */
function fingerSized(box: { left: number; top: number; width: number; height: number }, width: number, height: number) {
  const w = Math.max(box.width, 88 / width)
  const h = Math.max(box.height, 44 / height)
  return { left: box.left - (w - box.width) / 2, top: box.top - (h - box.height) / 2, width: w, height: h }
}

/** Which row of the timeline each thing put on goes in: the first row free
 *  by the time it comes up, so things up together don't cover each other. */
export function overlayRows(items: readonly Pick<ManualPicture, 'id' | 'at' | 'seconds'>[]): { row: Map<string, number>; rows: number } {
  const ends: number[] = []
  const row = new Map<string, number>()
  for (const o of [...items].sort((a, b) => a.at - b.at)) {
    let r = ends.findIndex((end) => end <= o.at + 1e-6)
    if (r < 0) r = ends.push(0) - 1
    ends[r] = o.at + o.seconds
    row.set(o.id, r)
  }
  return { row, rows: Math.max(1, ends.length) }
}

/** How long a video file plays, from the phone's own player; null when it
 *  can't tell within a few seconds. */
function lengthOf(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    const done = (seconds: number | null) => {
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
      v.removeAttribute('src')
      resolve(seconds !== null && Number.isFinite(seconds) && seconds > 0 ? seconds : null)
    }
    const timer = window.setTimeout(() => done(null), 5000)
    v.preload = 'metadata'
    v.muted = true
    v.onloadedmetadata = () => done(v.duration)
    v.onerror = () => done(null)
    v.src = url
  })
}

/** What the page around the editor can do to it, when the captions are on
 *  the same page (EditScreen). */
export interface CutsControl {
  /** Puts the playhead on this moment of the recording. */
  seek(t: number): void
  /** Plays the kept parts from this moment. */
  playFrom(t: number): void
  /** Draws what is over the video again (the captions changed). */
  repaint(): void
  /** Listens to where the playhead is, and whether it plays. */
  subscribe(listener: (t: number, playing: boolean) => void): () => void
  /** Puts this stretch of the recording back in (an "um" that was a word). */
  putBack(range: Range): void
}

/** A trim of a clip's start being dragged: that clip and the ones after it
 *  stay where the finger has them until it lets go, so the arrow stays
 *  under the finger - then they close up, as in TikTok. */
export interface ClipShift {
  from: number
  px: number
}

/** The clips as TikTok shows them - what plays, back to back, the cut bits
 *  hidden - each a row of small frames; the one
 *  he tapped framed in white with an arrow at each end to drag. Only the
 *  frames around what is on screen are laid out. */
const Track = memo(function Track({
  keep,
  px,
  lead = 0,
  selected,
  checks,
  strip,
  shift,
  from,
  to,
  focus,
  onFlag,
  onSelect,
  onHandleDown,
  onBringBack,
}: {
  /** Brings back what was cut between clip `i - 1` and clip `i`. */
  onBringBack: (i: number) => void
  keep: Range[]
  px: number
  /** Where his first clip starts on the timeline: after the video before. */
  lead?: number
  selected: number | null
  checks: CutCheck[]
  strip: Filmstrip
  shift: ClipShift | null
  /** What is on screen, in seconds of the video. */
  from: number
  to: number
  focus: number | null
  onFlag: (i: number) => void
  onSelect: (i: number | null) => void
  onHandleDown: (i: number, edge: 'start' | 'end', down: ReactPointerEvent<HTMLSpanElement>) => void
}) {
  const clips = useMemo(() => clipsOf(keep), [keep])
  const left = (i: number) => (lead + clips[i].at) * px + (shift && i >= shift.from ? shift.px : 0)
  const tile = THUMB.width
  return (
    <>
      {keep.map((part, i) => {
        const clip = clips[i]
        const width = clip.length * px
        // The frames of this clip that are on screen.
        const first = Math.max(0, Math.floor(((from - lead - clip.at) * px) / tile))
        const last = Math.min(Math.ceil(width / tile) - 1, Math.floor(((to - lead - clip.at) * px) / tile))
        const tiles: { k: number; src: string | null }[] = []
        // A clip at another speed shows its footage squeezed or stretched.
        const speed = speedOf(part)
        for (let k = first; k <= last; k++) tiles.push({ k, src: frameAt(strip, part.start + ((k * tile + tile / 2) / px) * speed) })
        return (
          <div
            // By place, not by times: a clip being trimmed keeps its element,
            // and with it the finger on its arrow.
            key={i}
            className={`tl-clip${selected === i ? ' on' : ''}`}
            style={{ left: left(i), width, top: CLIP_TOP, height: CLIP_H }}
            onClick={(e) => {
              e.stopPropagation()
              onSelect(selected === i ? null : i)
            }}
          >
            {speed !== 1 ? <span className="tl-speed">{speedLabel(speed)}</span> : null}
            <div className="tl-frames">
              {tiles.map(({ k, src }) =>
                src ? <img key={k} alt="" src={src} draggable={false} style={{ left: k * tile }} /> : <span key={k} className="tl-frame-empty" style={{ left: k * tile }} />,
              )}
            </div>
            {selected === i ? (
              <>
                <span className="tl-handle start" role="slider" aria-label="Drag to trim the start" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => onHandleDown(i, 'start', e)}>
                  <svg viewBox="0 0 10 16" aria-hidden>
                    <path d="M7 2 2 8l5 6" />
                  </svg>
                </span>
                <span className="tl-handle end" role="slider" aria-label="Drag to trim the end" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => onHandleDown(i, 'end', e)}>
                  <svg viewBox="0 0 10 16" aria-hidden>
                    <path d="m3 2 5 6-5 6" />
                  </svg>
                </span>
              </>
            ) : null}
          </div>
        )
      })}
      {keep.map((part, i) => {
        // Each cut, where two clips meet: one tap brings back what was cut
        // there (his report, 2026-12-05: "it did a cut I don't want. How can
        // I fix it?"). Not where the clips sit too close to tap apart.
        if (i === 0 || shift) return null
        const gap = part.start - keep[i - 1].end
        if (gap < 0.05) return null
        const x = left(i)
        if (x < from * px - 40 || x > to * px + 40) return null
        if (clips[i].length * px < 26 || clips[i - 1].length * px < 26) return null
        return (
          <button
            key={`seam-${i}`}
            type="button"
            className="tl-seam"
            style={{ left: x - 11, top: CLIP_TOP + CLIP_H - 11 }}
            aria-label={`Bring back the ${gap.toFixed(1)} s cut here`}
            title={`Bring back the ${gap.toFixed(1)} s cut here`}
            onClick={(e) => {
              e.stopPropagation()
              onBringBack(i)
            }}
          >
            +
          </button>
        )
      })}
      {checks.map((c, i) => {
        // Only the ones in the video: a cut one is in the list under it.
        if (partAt(keep, (c.start + c.end) / 2) < 0 || c.kind === 'noise') return null
        return (
          <button
            key={`flag-${i}`}
            type="button"
            aria-label={`Check at ${formatPrecise(lead + outputTime(keep, c.start))}`}
            className={`tl-flag${focus === i ? ' on' : ''}`}
            style={{ left: (lead + outputTime(keep, c.start)) * px, width: Math.max(10, (outputTime(keep, c.end) - outputTime(keep, c.start)) * px), top: CLIP_TOP - 6 }}
            onClick={(e) => {
              e.stopPropagation()
              onFlag(i)
            }}
          />
        )
      })}
    </>
  )
})

/** A video joined on before or after him (clips.ts) as a clip of its own at
 *  its end of the timeline (his ask, 2026-12-15: "The added video shows on
 *  the timeline as its own clip at the start or end"): its frames, its
 *  length, a hair apart from his own clips and edged in colour, framed in
 *  white when tapped - no arrows: it plays whole, as the finished video
 *  plays it. Only the frames around what is on screen are laid out. */
const EndTile = memo(function EndTile({
  place,
  file,
  seconds,
  at,
  px,
  from,
  to,
  muted,
  selected,
  paused,
  onSelect,
}: {
  place: ClipPlace
  /** Its file, once read from the phone: its frames come with it. */
  file: Blob | null
  seconds: number
  /** Where it starts on the timeline (seconds). */
  at: number
  px: number
  /** What is on screen, in seconds of the timeline. */
  from: number
  to: number
  muted: boolean
  selected: boolean
  /** Play runs: its small pictures wait, as his own do. */
  paused: boolean
  onSelect: (place: ClipPlace | null) => void
}) {
  const strip = useFilmstrip(file, seconds, paused)
  const tile = THUMB.width
  const width = seconds * px
  const first = Math.max(0, Math.floor(((from - at) * px) / tile))
  const last = Math.min(Math.ceil(width / tile) - 1, Math.floor(((to - at) * px) / tile))
  const tiles: { k: number; src: string | null }[] = []
  for (let k = first; k <= last; k++) tiles.push({ k, src: frameAt(strip, (k * tile + tile / 2) / px) })
  const name = place === 'before' ? 'Video before' : 'Video after'
  return (
    <div
      role="button"
      aria-label={`${name}${muted ? ', muted' : ''}`}
      aria-pressed={selected}
      className={`tl-clip tl-end ${place}${selected ? ' on' : ''}`}
      style={{ left: at * px, width, top: CLIP_TOP, height: CLIP_H }}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(selected ? null : place)
      }}
    >
      <div className="tl-frames">
        {tiles.map(({ k, src }) =>
          src ? <img key={k} alt="" src={src} draggable={false} style={{ left: k * tile }} /> : <span key={k} className="tl-frame-empty" style={{ left: k * tile }} />,
        )}
      </div>
      {/* Its name only where it fits: on a short clip (or zoomed out) it
          stuck out over his first clip. */}
      {width >= END_TAG_ROOM ? (
        <span className="tl-end-tag" aria-hidden>
          {muted ? (
            <svg viewBox="0 0 24 24">
              <path d="M4 10v4h4l5 4V6L8 10H4zM16 9l6 6M22 9l-6 6" />
            </svg>
          ) : null}
          {place === 'before' ? 'Before' : 'After'}
        </span>
      ) : null}
    </div>
  )
})

/** The white + at one end of the timeline (his ask, 2026-12-15): a tap opens
 *  the phone's videos at once - the file input itself laid over the square,
 *  so the tap lands on it (VideoPicker: a hidden input opened from a
 *  button's click lost picks on an iPhone). */
function EndAdd({ place, left, busy, onFiles }: { place: ClipPlace; left: number; busy: boolean; onFiles: (files: File[]) => void }) {
  return (
    <span className={`tl-end-add-slot${busy ? ' busy' : ''}`} style={{ left, top: CLIP_TOP + (CLIP_H - END_ADD) / 2, width: END_ADD, height: END_ADD }}>
      <VideoPicker className={`tl-end-add ${place}`} label={place === 'before' ? 'Add a video before' : 'Add a video after'} onFiles={onFiles}>
        {busy ? (
          <span className="tl-end-spin" aria-hidden />
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        )}
      </VideoPicker>
    </span>
  )
}

/** One thing on the timeline's rows: words, a picture or a video he put on,
 *  or the headline - where it comes up in the video and for how long. */
export interface Bar {
  id: string
  at: number
  seconds: number
  kind: 'words' | 'picture' | 'video' | 'headline' | 'sound'
  label: string
  thumb?: string
  /** Only its end moves (the headline: it starts with the video). */
  endOnly?: boolean
}

/** What a finger on a bar does: moves it, or drags one of its ends. */
export type BarGrip = 'move' | 'start' | 'end'

/** How near a bar's end a finger has to land to stretch it, in px. */
const BAR_EDGE_PX = 16
/** How wide a picture he puts on starts, in % of the video's width. */
const NEW_PICTURE_PCT = 60

/** The rows under the clips, as in TikTok: one bar for each thing put on the
 *  video, in the first row free at its time. A finger on any bar moves it
 *  straight away - no tap first (his ask, 2026-11-12: "I don't have to click
 *  it to drag and drop the overlay") - and on its end, stretches it. The one
 *  he tapped has an arrow at each end. */
function Bars({
  bars,
  px,
  top,
  rowH = ROW_H,
  selected,
  onSelect,
  onGrip,
}: {
  bars: Bar[]
  px: number
  /** Where its first row is. */
  top: number
  /** Each row's height (rowLayout: thinner when there are many). */
  rowH?: number
  selected: string | null
  onSelect: (id: string) => void
  onGrip: (id: string, grip: BarGrip, down: ReactPointerEvent<HTMLElement>) => void
}) {
  const { row } = overlayRows(bars)
  return (
    <>
      {bars.map((b) => {
        const on = b.id === selected
        // The headline always starts with the video: only its end moves.
        const movable = b.kind !== 'headline' || b.endOnly === true
        return (
          <div
            key={b.id}
            role="button"
            aria-label={`${b.label} at ${formatPrecise(b.at)}`}
            className={`tl-bar ${b.kind}${on ? ' on' : ''}${movable ? ' movable' : ''}`}
            style={{ left: b.at * px, width: Math.max(28, b.seconds * px), top: top + (row.get(b.id) ?? 0) * rowH }}
            onClick={(e) => {
              e.stopPropagation()
              onSelect(b.id)
            }}
            onPointerDown={
              movable
                ? (e) => {
                    // Its ends stretch it, its middle moves it.
                    const box = e.currentTarget.getBoundingClientRect()
                    const edge = Math.min(BAR_EDGE_PX, box.width / 4)
                    onGrip(b.id, b.endOnly ? 'end' : e.clientX - box.left < edge ? 'start' : box.right - e.clientX < edge ? 'end' : 'move', e)
                  }
                : undefined
            }
          >
            {b.thumb ? <img alt="" src={b.thumb} draggable={false} /> : null}
            <span className="tl-bar-label">{b.label}</span>
            {movable && on ? (
              <>
                {b.endOnly ? null : <span className="tl-bar-end start" aria-label="Drag to change when it starts" onPointerDown={(e) => onGrip(b.id, 'start', e)}>
                  <svg viewBox="0 0 10 16" aria-hidden>
                    <path d="M7 2 2 8l5 6" />
                  </svg>
                </span>}
                <span className="tl-bar-end end" aria-label="Drag to change how long it stays" onPointerDown={(e) => onGrip(b.id, 'end', e)}>
                  <svg viewBox="0 0 10 16" aria-hidden>
                    <path d="M3 2l5 6-5 6" />
                  </svg>
                </span>
              </>
            ) : null}
          </div>
        )
      })}
    </>
  )
}

/** The time marks along the top, only around what is on screen: zoomed all
 *  the way in, the whole take would be tens of thousands of them. */
const Marks = memo(function Marks({ px, from, to }: { px: number; from: number; to: number }) {
  const { major, minor } = rulerSteps(px)
  const every = Math.round(major / minor)
  const marks: { n: number; major: boolean }[] = []
  for (let n = Math.max(0, Math.ceil(from / minor)); n <= Math.floor(to / minor); n++) marks.push({ n, major: n % every === 0 })
  return (
    <>
      {marks.map(({ n, major: isMajor }) => (
        <span key={n} className={`cuts-mark${isMajor ? ' major' : ''}`} style={{ left: n * minor * px }}>
          {isMajor ? <span className="cuts-mark-label">{markLabel(n * minor, major)}</span> : null}
        </span>
      ))}
    </>
  )
})

const KIND_TEXT: Record<CutCheck['kind'], string> = {
  noise: 'Short noise',
  'maybe-word': 'Might be a quiet word',
  'long-sound': 'Long sound, no words heard',
  um: 'An "um"',
}

/** One sound to check: what it is, where, how long and loud, and what to do. */
function CheckRow({
  check,
  isCut,
  focused,
  onGo,
  onListen,
  onPutBack,
  onCutIt,
}: {
  check: CutCheck
  isCut: boolean
  focused: boolean
  onGo: () => void
  onListen: () => void
  onPutBack: () => void
  onCutIt: () => void
}) {
  const length = (check.end - check.start).toFixed(1)
  return (
    <div className={`cuts-check ${check.kind}${focused ? ' on' : ''}`}>
      <button type="button" className="cuts-check-main" onClick={onGo}>
        <span className="cuts-check-title">
          {KIND_TEXT[check.kind]} · {isCut ? 'cut' : 'in the video'}
        </span>
        <span className="hint">
          at {formatPrecise(check.start)} · {length}s{check.peakDb !== undefined ? ` · ${check.peakDb} dB` : ''}
        </span>
      </button>
      <button type="button" className="btn small" onClick={onListen}>
        Listen
      </button>
      {isCut ? (
        <button type="button" className="btn small primary" onClick={onPutBack}>
          Put it back
        </button>
      ) : (
        <button type="button" className="btn small" onClick={onCutIt}>
          Cut it
        </button>
      )}
    </div>
  )
}

/** What is kept of the things put on: words with nothing typed are not. */
const withWords = (list: ManualPicture[]) => list.filter((o) => o.source.kind !== 'text' || o.source.text.trim())

/** Edit's pencil: the headline's and his words'. */
const PENCIL = <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />

/** Each look of his words, drawn small in its button: a white box, letters
 *  in an outline, Snapchat's band. */
const STYLE_ICONS: Record<HeadlineStyle, ReactNode> = {
  box: (
    <>
      <rect x="3" y="7" width="18" height="10" rx="2.5" fill="currentColor" />
      <path d="M8 12h8" stroke="#16161a" />
    </>
  ),
  outline: <path d="M6 19 12 5l6 14M8.6 14h6.8" />,
  snap: (
    <>
      <rect x="2" y="9" width="20" height="6" rx="1" fill="currentColor" stroke="none" opacity="0.4" />
      <path d="M7 12h10" />
    </>
  ),
}

/** A button of the toolbar along the bottom: an icon over its word, as in
 *  TikTok's editor. */
/** "2×", "0.5×" - a clip's speed as the Speed tool shows it. */
const speedLabel = (speed: number) => `${speed}×`

function ToolButton({ label, icon, onClick, disabled = false, active = false }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" className={`tl-tool${active ? ' on' : ''}`} aria-label={label} disabled={disabled} onClick={onClick}>
      <span className="tl-tool-icon">
        <svg viewBox="0 0 24 24" aria-hidden>
          {icon}
        </svg>
      </span>
      <span>{label}</span>
    </button>
  )
}

export function CutsEditor({
  name,
  file,
  missing = false,
  duration,
  initial,
  words,
  checks = NO_CHECKS,
  noiseNote,
  overlays: initialOverlays = [],
  bank = NO_PICTURES,
  onPhonePicture,
  onNamePicture,
  onPhoneVideo,
  onNameVideo,
  defaults,
  loadImage,
  videoBank = NO_VIDEOS,
  loadVideo,
  loadSound,
  headline,
  onDone,
  onCaptions,
  onCancel,
  paintOver,
  captionGrip,
  below,
  zooms,
  pops,
  onState,
  control,
  headActions,
  typing = false,
  quick = false,
  muteOwn = false,
  cutsOnly = false,
  fitScreen = false,
  approve,
  ends,
  phraseAt = null,
}: {
  name: string
  /** The recording, or null while it is being fetched from storage. */
  file: Blob | null
  missing?: boolean
  /** The recording's length, in seconds. */
  duration: number
  initial: Range[]
  /** What he says, for finding the bad bit and for the edges to snap to. */
  words: CaptionWord[]
  /** Sounds that were cut (or left) that are worth a listen - see noiseCuts.ts. */
  checks?: CutCheck[]
  /** The sound's loudness over the recording (the timeline shows frames now; kept for callers). */
  peaks?: number[]
  noiseNote?: string
  /** Pictures already put on this video by hand. */
  overlays?: ManualPicture[]
  /** The picture bank, to pick from. */
  bank?: BankPicture[]
  /** A picture from his phone, put on the video: kept in the campaign's
   *  bank at once (to put on again right away); says which picture it is. */
  onPhonePicture?: (image: Blob) => Promise<BankPicture | null>
  /** The name he gives it there, so it pops up when he says it. */
  onNamePicture?: (pictureId: string, words: string[]) => void
  /** A video from his phone put on: kept in the campaign's bank at once. */
  onPhoneVideo?: (video: File) => Promise<{ id: string; words: string[] } | null>
  /** Its name, given right there. */
  onNameVideo?: (videoId: string, words: string[]) => void
  /** Where and how big a new picture starts: the angle's bank placement. */
  defaults?: { position: ManualPicture['position']; widthPct: number; seconds: number }
  /** The file of a picture or video picked from the phone, from storage. */
  loadImage?: (picture: ManualPicture) => Promise<Blob | null>
  /** The video bank, to put a video on from: each with its still. */
  videoBank?: { id: string; name: string; seconds: number; campaignId?: string; loadStill: () => Promise<Blob | null> }[]
  /** A bank video's file, to show it on the video once it is put on. */
  loadVideo?: (videoId: string) => Promise<Blob | null>
  /** A sound's file, to hear it while playing: from the music bank, or kept
   *  with the video. */
  loadSound?: (sound: ManualPicture) => Promise<Blob | null>
  /** The headline as it will be made, drawn on the video where it will be,
   *  to drag and pinch. Absent when there is none to move. */
  headline?: {
    look: Pick<Headline, 'text' | 'position' | 'style' | 'size' | 'outlineColor' | 'outlineWidth'>
    /** How long it is up, from his first kept moment. */
    seconds: number
    place: HeadlinePlace | null
    /** Moved or sized (null: back to its spot) - once a finger lets go. */
    onPlace: (place: HeadlinePlace | null) => void
    /** Made to stay up longer or shorter by dragging its bar's end - once a
     *  finger lets go. Absent: its length can't be changed here. */
    onSeconds?: (seconds: number) => void
    /** Its words typed right on the video (his ask, 2026-12-15: "Tap the
     *  headline on the preview -> Edit -> type it right there"), each change
     *  as he types. Absent: its words can't be changed here. */
    onText?: (text: string) => void
    /** He is done typing them: kept. */
    onTextDone?: () => void
  }
  onDone: (keep: Range[], overlays: ManualPicture[], newFiles: Map<string, Blob>) => void
  /** Keeps the cuts as they are, like Done, and goes on to the captions.
   *  Absent when captions are off. */
  onCaptions?: (keep: Range[], overlays: ManualPicture[], newFiles: Map<string, Blob>) => void
  onCancel: () => void
  /** Draws over the video for moment `t` of the recording - the captions,
   *  when they are on the same page. */
  paintOver?: (ctx: CanvasRenderingContext2D, width: number, height: number, t: number, playing: boolean) => void
  /** The captions' height, dragged by the grip on the video's edge (his ask,
   *  2026-11-25: "under my face ... set the height how we want"): `y` the
   *  caption's centre as a share of the height; `onMove` while dragging,
   *  `onDone` when let go. */
  captionGrip?: {
    y: number
    onMove: (y: number) => void
    onDone: (y: number) => void
    /** The caption on the video at moment `t` of the recording - its middle
     *  (a share of the height), its lines and size - or null when none is up:
     *  it is dragged up or down by itself, not only by the grip (his ask,
     *  2026-12-15: "I place captions by dragging them on the video"). */
    at?: (t: number) => { y: number; lines: number; scale: number } | null
  }
  /** Shown under the cuts' buttons: the captions, on the same page (their
   *  sheet opens from its own up arrow over the toolbar). */
  below?: ReactNode
  /** The video's zooms on or off (his ask, 2026-12-04: "sometimes we don't
   *  want any zooms"); absent where it has none to switch. Under the
   *  toolbar's Extra edits, with Pop-in. */
  zooms?: { on: boolean; onChange: (on: boolean) => void }
  /** Its pictures popping in or shown as they are (his ask, 2026-12-04:
   *  "i dont want them to pop up like that at all times"). Under Extra
   *  edits. */
  pops?: { on: boolean; onChange: (on: boolean) => void }
  /** Every change to the cuts and pictures, as it happens. */
  onState?: (keep: Range[], overlays: ManualPicture[], newFiles: Map<string, Blob>) => void
  control?: MutableRefObject<CutsControl | null>
  /** In place of Captions and Done, at the top. */
  headActions?: ReactNode
  /** He is typing below: the video is made smaller to leave room. */
  typing?: boolean
  /** The quick check (EditScreen): only the video, big - the timeline and
   *  its tools stay hidden until he asks for the timeline editor. */
  quick?: boolean
  /** Only the cuts: no Overlay or Sound to put on - a batch clip's
   *  timeline on its check (DropCheck.tsx), where the batch video draws
   *  everything over it. */
  cutsOnly?: boolean
  /** A reaction (no talking): the finished video has only its music, so
   *  its own sound isn't played here either. */
  muteOwn?: boolean
  /** One screen, nothing to scroll (EditScreen's timeline editor, his ask
   *  2026-12-15: "It shows the video, the timeline and the bottom toolbar,
   *  and that's it"): the video takes what the timeline and the toolbar
   *  leave, the panels float over the timeline, Check N's list too. */
  fitScreen?: boolean
  /** Approve, at the right of the toolbar's row (his ask, 2026-12-15: "Put
   *  the Approve button in the bottom toolbar row"). */
  approve?: { label: string; onApprove: () => void }
  /** The videos joined on before and after him, at the timeline's two ends
   *  with a white + to add one (his ask, 2026-12-15) - in the timeline
   *  editor, not the quick check or a clip's own timeline (cutsOnly).
   *  Absent: none here (a reaction). */
  ends?: EndClips
  /** Where the quick check's caption card had his video (a moment of his
   *  recording) when its Timeline editor was tapped; null when no card was
   *  up (Claude still reading, every caption looked at, none to look at).
   *  The timeline editor opens there - on his video, the timer on it - even
   *  with a video before him (his answer, 2026-12-16, "On that phrase"). */
  phraseAt?: number | null
}) {
  const [keep, setKeep] = useState(initial)
  /** On one screen (fitScreen): the timeline editor, not the quick check. */
  const fits = fitScreen && !quick
  /** The videos joined on at the ends, here: the timeline editor only - the
   *  quick check and a clip's own timeline stay as they were. */
  const endsOn = ends !== undefined && !cutsOnly && !quick
  /** This video's clips at the ends as he changes them here (each change
   *  kept at once, ends.onChange), for Undo and Redo with the rest. */
  const [endState, setEndState] = useState<EndState>(() => ends?.start ?? { picks: {}, mute: {} })
  const endStateRef = useRef(endState)
  endStateRef.current = endState
  const endsRef = useRef(ends)
  endsRef.current = ends
  // Undo and redo (the arrows at the top): the cuts and what is over the
  // video, as they were before each change.
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  /** A change is about to be made: how things were, for Undo - the clips at
   *  the ends as they are, when the change leaves them be. */
  const record = (before: Snapshot) => {
    const whole = { ...before, ends: before.ends ?? endStateRef.current }
    setPast((h) => [...h.slice(-49), whole])
    setFuture([])
  }
  /** The clips at the ends were changed here (the +, Delete, Muted, Undo,
   *  Redo): from then on, this screen's own are the video's (applyEnds). */
  const endsChanged = useRef(false)
  // Until then, the video's own as they are now: a video before or after
  // picked on the questions page, still being kept when Next was tapped,
  // lands after this screen opened - the timeline editor never showed it
  // (nor opened on it), and a change at the ends here took it off the video
  // (2026-12-15, tried). Taken in, it comes as one put back by Undo does -
  // and Undo of a change made before it came doesn't take it off again.
  const startKey = ends ? JSON.stringify(ends.start) : ''
  useEffect(() => {
    const start = endsRef.current?.start
    const was = endStateRef.current
    if (!start || endsChanged.current || JSON.stringify(start) === JSON.stringify(was)) return
    endStateRef.current = start
    setEndState(start)
    const taken = (list: Snapshot[]) => list.map((s) => (s.ends === was ? { ...s, ends: start } : s))
    setPast(taken)
    setFuture(taken)
  }, [startKey])
  const [t, setT] = useState(initial[0]?.start ?? 0)
  const [px, setPx] = useState(START_PX)
  const [selected, setSelected] = useState<number | null>(null)
  const [shift, setShift] = useState<ClipShift | null>(null)
  const [playing, setPlaying] = useState(false)
  const [aspect, setAspect] = useState(9 / 16)
  const [url, setUrl] = useState<string | null>(null)
  const [viewWidth, setViewWidth] = useState(400)
  const [focus, setFocus] = useState<number | null>(null)
  const [overlays, setOverlays] = useState<ManualPicture[]>(initialOverlays)
  /** A phone picture just kept in the campaign's bank, waiting for a name. */
  const [naming, setNaming] = useState<{ id: string; text: string; video?: boolean } | null>(null)
  const soundEls = useRef(new Map<string, HTMLAudioElement>())
  const [selectedPic, setSelectedPic] = useState<string | null>(null)
  /** The headline's words being typed right on the video (its Edit), and
   *  where the box he types in sits: where the headline was when he began. */
  const [editingHeadline, setEditingHeadline] = useState(false)
  const [editBox, setEditBox] = useState<HeadlineBox | null>(null)
  const headlineInput = useRef<HTMLTextAreaElement>(null)
  /** A finger came down on the headline when it was already picked: a tap
   *  (no drag) is its Edit, as a second tap on words is in TikTok. */
  const headlineTap = useRef(false)
  /** His own words being typed right on the video, as the headline is (their
   *  Edit, and words just put on), and where the box sits: where they were
   *  when he began. */
  const [typingWords, setTypingWords] = useState<string | null>(null)
  const [wordsBox, setWordsBox] = useState<HeadlineBox | null>(null)
  const wordsInput = useRef<HTMLTextAreaElement>(null)
  /** A finger came down on his words when they were already picked: a tap
   *  (no drag) is their Edit, as for the headline. */
  const wordsTap = useRef(false)
  /** The one panel open - opening one closes the one before (Panel). */
  const [panel, setPanel] = useState<Panel>(null)
  /** Opens a panel, or closes it when it is the one open. */
  const togglePanel = (which: Exclude<Panel, null>) => setPanel((open) => (open === which ? null : which))
  const picking = panel === 'overlay'
  // A clip or a thing on the video tapped brings up its own tools, and the
  // panel open closes - as in TikTok's editor: no picker is left open under
  // tools that aren't its own. A clip's speeds go with the clip.
  /** A video joined on at an end, tapped: Done, Muted / Sound on, Delete. */
  const [selectedEnd, setSelectedEnd] = useState<ClipPlace | null>(null)
  const tapped = selected !== null ? `clip:${selected}` : selectedPic !== null ? `pic:${selectedPic}` : selectedEnd !== null ? `end:${selectedEnd}` : null
  const [panelFor, setPanelFor] = useState(tapped)
  if (panelFor !== tapped) {
    setPanelFor(tapped)
    if (panel !== null && (tapped !== null || goesWithTapped(panel))) setPanel(null)
    // A clip of his or a thing on the video tapped: a video joined on no longer is.
    if (selectedEnd !== null && (selected !== null || selectedPic !== null)) setSelectedEnd(null)
    // Something else tapped: the headline's words are done (kept below).
    if (editingHeadline && tapped !== `pic:${HEADLINE}`) setEditingHeadline(false)
    // ...and his words being typed.
    if (typingWords !== null && tapped !== `pic:${typingWords}`) setTypingWords(null)
  }
  /** How long the headline stays up here, as its bar's end is dragged. */
  const [headlineSecs, setHeadlineSecs] = useState<number>(headline?.seconds ?? 0)
  const [picNote, setPicNote] = useState<string | null>(null)
  /** Each picture's and video's width over height, once it has loaded - for
   *  the preview to lay it out as the render will. */
  const [picAspect, setPicAspect] = useState<Record<string, number>>({})
  /** The fingers on the thing being moved or pinched (a picture, a video,
   *  words, the headline), where it was and how big when they came down. */
  const gesture = useRef<{
    id: string
    pointers: Map<number, { x: number; y: number }>
    from: { center: { x: number; y: number }; size: number; mid: { x: number; y: number }; spread: number }
    moved: boolean
    /** How things stood before it was picked up, for Undo. */
    before: Snapshot
  } | null>(null)
  /** The middle lines shown while something sits on them. */
  const [guides, setGuides] = useState(NO_GUIDES)
  const guidesRef = useRef(guides)
  guidesRef.current = guides
  /** The video filling the screen, as it will post. */
  const [full, setFull] = useState(false)
  /** When fingers last let go of something: the tap that ends a pinch
   *  doesn't play the video. */
  const lastGesture = useRef(0)
  /** Where the headline is - kept (onPlace) once a finger lets go. */
  const [headlinePlace, setHeadlinePlace] = useState<HeadlinePlace | null>(headline?.place ?? null)
  const headlinePlaceRef = useRef(headlinePlace)
  headlinePlaceRef.current = headlinePlace
  /** The frame's size on screen, the words are laid out at; and the
   *  headline's font, once it is here. */
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 })
  /** The same, to the fraction of a pixel: the canvas over the video is
   *  sized from it, not measured again on every frame drawn. */
  const frameRect = useRef({ width: 0, height: 0 })
  const [fontReady, setFontReady] = useState(false)
  /** What the overlay canvas draws of its own, under the captions: his words
   *  and the headline, laid out at the frame's size. */
  const drawn = useRef<{ layouts: HeadlineLayout[]; width: number }>({ layouts: [], width: 0 })
  const videoEls = useRef(new Map<string, HTMLVideoElement>())
  const overlaysRef = useRef(overlays)
  overlaysRef.current = overlays
  const frameBox = useRef<HTMLDivElement>(null)
  // Pictures picked from the phone in this visit, kept until he is done.
  const newFiles = useRef(new Map<string, Blob>())
  // Object URLs for showing pictures: the bank's and the video's own.
  const [urls, setUrls] = useState<Record<string, string>>({})
  const made = useRef<string[]>([])
  const video = useRef<HTMLVideoElement>(null)
  // The Cutter's own Play (previewPlayer.ts): its frames on this canvas,
  // over the video while it plays and until the video shows the same frame.
  const playCanvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<PreviewPlayer | null>(null)
  const drawnUp = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const phonePicker = useRef<HTMLInputElement>(null)
  const notePanel = useRef<HTMLParagraphElement>(null)
  const picPanel = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const keepRef = useRef(keep)
  keepRef.current = keep
  const pxRef = useRef(px)
  pxRef.current = px
  const tRef = useRef(t)
  const playingRef = useRef(false)
  const overCanvas = useRef<HTMLCanvasElement>(null)
  const paintRef = useRef(paintOver)
  paintRef.current = paintOver
  const listeners = useRef(new Set<(t: number, playing: boolean) => void>())

  /** What is over the video, for the moment under the playhead. */
  const repaint = useCallback(() => {
    const c = overCanvas.current
    const paint = paintRef.current
    if (!c) return
    // The frame's size, kept as it changes: measured here on every frame it
    // made the phone lay the page out again each frame while playing.
    const known = frameRect.current
    const rect = known.width > 0 && known.height > 0 ? known : c.getBoundingClientRect()
    const scale = window.devicePixelRatio || 1
    const w = Math.round(rect.width * scale)
    const h = Math.round(rect.height * scale)
    if (w === 0 || h === 0) return
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, w, h)
    // In a video joined on: nothing over it, as in the finished video.
    if (endSpotRef.current) return
    // His words and the headline first: the captions go over them, as in
    // the render.
    const own = drawn.current
    if (own.layouts.length > 0 && own.width > 0) {
      ctx.save()
      const k = w / own.width
      ctx.setTransform(k, 0, 0, k, 0, 0)
      for (const layout of own.layouts) drawHeadline(ctx, layout)
      ctx.restore()
    }
    paint?.(ctx, w, h, tRef.current, playingRef.current)
  }, [])

  const repaintRef = useRef(repaint)
  repaintRef.current = repaint

  // The frame's size, to lay the words out at; the headline font.
  useEffect(() => {
    const el = frameBox.current
    if (!el) return
    const measure = (exact?: { width: number; height: number }) => {
      frameRect.current = exact ?? { width: el.clientWidth, height: el.clientHeight }
      setFrameSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect
      measure(box && box.width > 0 && box.height > 0 ? { width: box.width, height: box.height } : undefined)
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    let alive = true
    void headlineFontReady().then(() => alive && setFontReady(true))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!file) return
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  // Loaded once its source is set: iOS Safari left the video unloaded
  // (readyState 1, a seek that never ends) - black until Play, an old frame
  // after it, scrubbing showing nothing - until load() was asked for (seen
  // on a real iPhone 17, iOS 26, 2026-12-15; load() made it ready at once).
  useEffect(() => {
    if (url) video.current?.load()
  }, [url])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // Dark behind it too, like TikTok's editor, whatever the phone's setting.
  useEffect(() => {
    document.documentElement.classList.add('editor-dark')
    return () => document.documentElement.classList.remove('editor-dark')
  }, [])

  // Opened from a row lower down the list, the page would still be scrolled
  // there - the top of the timeline tucked under the video. From the top.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const s = strip.current
    if (!s) return
    const measure = () => setViewWidth(s.clientWidth || 400)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  const edges = useMemo(() => words.flatMap((w) => [w.start, w.end]), [words])
  // Its small pictures wait while Play runs: decoding them, and the editor
  // drawn again for each dozen, competed with Play for the phone.
  const film = useFilmstrip(file, duration, playing)
  // Which half screen of the timeline his finger is on (onScroll).
  const scrolledChunk = useRef<number | null>(null)
  const [scrollChunk, setScrollChunk] = useState<number | null>(null)
  // Playing moves the playhead itself: from then on its place counts.
  useEffect(() => {
    if (!playing) return
    scrolledChunk.current = null
    setScrollChunk(null)
  }, [playing])
  const inPart = partAt(keep, t)
  const total = keptLength(keep)

  // The videos joined on at the ends (endClips.ts): the clip at each, its
  // length on the timeline (the render's own: clips.addClip `seconds`) and
  // its file, read from the phone once - for its frames, its picture under
  // the playhead and Play. One no longer on the phone isn't shown, as the
  // finished video leaves it out.
  const [addedClips, setAddedClips] = useState<ClipInfo[]>([])
  const [endFiles, setEndFiles] = useState<Record<string, Blob | null>>({})
  const endFilesRef = useRef(endFiles)
  endFilesRef.current = endFiles
  const endInfo = (place: ClipPlace): ClipInfo | null => {
    if (!endsOn || !ends) return null
    const id = endClipId(endState, ends.angle, place)
    if (!id || endFiles[id] === null) return null
    return addedClips.find((c) => c.id === id) ?? ends.all.find((c) => c.id === id) ?? null
  }
  const beforeEnd = endInfo('before')
  const afterEnd = endInfo('after')
  const beforeId = beforeEnd?.id ?? null
  const afterId = afterEnd?.id ?? null
  const lead = beforeEnd?.seconds ?? 0
  const tail = afterEnd?.seconds ?? 0
  /** The whole timeline: the clip before, his kept parts, the clip after. */
  const fullLength = lead + total + tail
  const endLengths = useMemo<EndLengths>(() => ({ lead, tail }), [lead, tail])
  const endLengthsRef = useRef(endLengths)
  endLengthsRef.current = endLengths
  /** The playhead in a video joined on - where in it (his recording waits
   *  under it on his nearest moment, tRef) - or null on his own. Its ref
   *  follows every frame; the state, as `t` does, when React draws. Opened
   *  on the timeline editor with a video before him: on that video's first
   *  frame, the very start of the finished video (his answer, 2026-12-15:
   *  "Open at the very start") - Play shows it first (endClips.openSpotFor). */
  const [openSpot] = useState<EndSpot | null>(() => openSpotFor(lead))
  const endSpotRef = useRef<EndSpot | null>(openSpot)
  const [endSpot, setEndSpot] = useState<EndSpot | null>(openSpot)

  // --- The video: one frame asked for at a time, always the latest place.
  // While his finger moves the timeline, the nearest frame the phone can
  // show at once (fastSeek - Safari's key-frame seek); the exact frame once it
  // stops. Asking for exact frames all the way was what made it lag.
  const seeking = useRef({ busy: false, want: null as number | null, since: 0, fast: false })
  const pumpSeek = useCallback(() => {
    const v = video.current
    const s = seeking.current
    // A seek the player never finished answering is given up on.
    if (s.busy && performance.now() - s.since > 1000) s.busy = false
    if (!v || v.readyState < 1 || s.busy || s.want === null) return
    const to = Math.min(Math.max(0, s.want), Math.max(0, (v.duration || duration) - 0.001))
    s.want = null
    if (Math.abs(v.currentTime - to) < 0.0005) return
    s.busy = true
    s.since = performance.now()
    if (s.fast && typeof v.fastSeek === 'function') v.fastSeek(to)
    else v.currentTime = to
  }, [duration])
  const seek = useCallback(
    (to: number) => {
      seeking.current.want = to
      seeking.current.fast = false
      pumpSeek()
    },
    [pumpSeek],
  )
  /** A quick frame now, the exact one when he stops. */
  const settleSeek = useRef(0)
  const scrub = useCallback(
    (to: number) => {
      seeking.current.want = to
      seeking.current.fast = true
      pumpSeek()
      window.clearTimeout(settleSeek.current)
      settleSeek.current = window.setTimeout(() => seek(tRef.current), 140)
    },
    [pumpSeek, seek],
  )
  useEffect(() => () => window.clearTimeout(settleSeek.current), [])

  // --- The timer and buttons: at most once a frame while he scrolls.
  // While he scrolls, only the timer, what is drawn over the video and the
  // captions below follow each frame; the rest of the screen catches up when
  // he stops. Playing, everything follows (videos over him start and stop).
  const showTime = useRef(0)
  const idleTime = useRef(0)
  const timer = useRef<HTMLSpanElement>(null)
  /** What React drew while playing last (redrawMoments passed, the clip, the
   *  stretch of timeline laid out) and when. */
  const lastRedraw = useRef({ at: 0, passed: -1, clip: -2, chunk: -1 })
  /** Where, while playing, React has to draw again: set as it draws. With a
   *  thing he tapped or a picker open (they show the playhead's time, "Start
   *  here" takes it), every frame, as before. */
  const playFollow = useRef<{ moments: number[]; chunk: number; everyFrame: boolean }>({ moments: [], chunk: 1, everyFrame: false })
  /** Play's clock is moving - its first frame up, or the phone's player
   *  started: the videos and sounds put on start only then (overlayPlay.ts;
   *  started at the tap, they ran ahead of a clock that hadn't moved). */
  const clockOn = useRef(false)
  /** Where Play's clock stands still - its first frame up, or after it
   *  waited for a clip: they start once it has moved on from here (the
   *  Cutter's sound, and so its clock, starts a few hundredths after its
   *  first frame - started with that frame, they were that much ahead). */
  const clockFrom = useRef<number | null>(null)
  /** Each of them through this Play. */
  const overlayRuns = useRef(new Map<string, OverlayRun>())
  /** Those a tap on Play has let play later (overlayPlay.unlock). */
  const unlocked = useRef(new WeakSet<object>())
  /** The videos and sounds he put on, at raw moment `to` of Play's clock -
   *  on each of its frames, not on React's redraws (his report, 2026-12-15:
   *  "Overlay video sometimes doesn't play when I press Play"). In a video
   *  joined on at an end, `at` is where that is on his own video's clock:
   *  before his first moment (all of them still, on their first frame) or
   *  after his last (all of them done) - nothing is over a clip joined on. */
  const followOverlays = useCallback((to: number, at?: number) => {
    if (at === undefined && !clockOn.current && clockFrom.current !== null && to > clockFrom.current + 1e-4) {
      clockOn.current = true
      clockFrom.current = null
    }
    const k = keepRef.current
    const out = at ?? outputTime(k, to)
    const now = performance.now()
    for (const o of overlaysRef.current) {
      const picture = isVideo(o)
      if (!picture && !isSound(o)) continue
      const el = picture ? videoEls.current.get(o.id) : soundEls.current.get(o.id)
      if (!el) continue
      let run = overlayRuns.current.get(o.id)
      if (!run) overlayRuns.current.set(o.id, (run = newRun()))
      followOverlay(el, run, {
        local: out - outputTime(k, o.at),
        seconds: o.seconds,
        clockOn: clockOn.current,
        now,
        sound: picture ? Boolean(o.withSound) : true,
        picture,
        onRefused: (why) => {
          if (overlayRefusedReported) return
          overlayRefusedReported = true
          report({ kind: 'fallback', phase: 'overlay play', message: `the phone refused to play ${picture ? `a video put on${o.withSound ? ' with its sound' : ''}` : 'a sound put on'}: ${why}` })
        },
      })
    }
  }, [])
  /** The section itself: a class on it hides everything over the video at
   *  once while the playhead is in a video joined on (`at-end`). */
  const screen = useRef<HTMLElement>(null)
  /** The timer: where the playhead is on the whole timeline - the video
   *  before, his, the video after - over how long it all runs. */
  const timerText = useCallback((pos: number) => {
    const ends = endLengthsRef.current
    return `${formatPrecise(pos)} / ${formatPrecise(ends.lead + keptLength(keepRef.current) + ends.tail)}`
  }, [])
  /** Where the playhead is on the whole timeline, now. */
  const hereNow = useCallback(() => {
    const spot = endSpotRef.current
    return spot ? spotPos(keepRef.current, endLengthsRef.current, spot) : rawPos(keepRef.current, endLengthsRef.current, tRef.current)
  }, [])
  /** The playhead back on his own video, out of a video joined on - and the
   *  note that nothing goes over a video joined on gone with it. */
  const leaveEnd = useCallback(() => {
    if (!endSpotRef.current) return
    endSpotRef.current = null
    screen.current?.classList.remove('at-end')
    setEndSpot(null)
    setPicNote((note) => (note === ON_END_CLIP ? null : note))
  }, [])
  /** What he put on, while the playhead is in a video joined on: nothing of
   *  it plays - still on its first frame before his video, done after it. */
  const followOverlaysHere = useCallback(() => {
    const spot = endSpotRef.current
    if (spot) followOverlays(tRef.current, spot.place === 'before' ? -1e6 : 1e6)
    else followOverlays(tRef.current)
  }, [followOverlays])
  const followTime = useCallback((to: number) => {
    leaveEnd()
    tRef.current = to
    if (playingRef.current) {
      // Playing: drawn right here, in the frame the picture is drawn in -
      // the timer, the canvas over the video, whoever follows (the captions).
      // The whole editor drawn again by React on every frame took about half
      // the phone's time while playing (2026-12-15); now only when something
      // it draws comes up or goes - a picture, words, a video or a sound he
      // put on, the headline's end, the next clip, the next stretch of
      // timeline - and once a second.
      const k = keepRef.current
      const out = outputTime(k, to)
      const pos = endLengthsRef.current.lead + out
      if (timer.current) timer.current.textContent = timerText(pos)
      repaintRef.current()
      for (const listener of listeners.current) listener(to, true)
      followOverlays(to)
      const { moments, chunk, everyFrame } = playFollow.current
      const last = lastRedraw.current
      const now = performance.now()
      const passed = momentsPassed(moments, out)
      const clip = partAt(k, to)
      const stretch = Math.floor(pos / chunk)
      if (everyFrame || passed !== last.passed || clip !== last.clip || stretch !== last.chunk || now - last.at >= PLAY_REDRAW_MS) {
        lastRedraw.current = { at: now, passed, clip, chunk: stretch }
        setT(to)
      }
      return
    }
    if (showTime.current) return
    showTime.current = requestAnimationFrame(() => {
      showTime.current = 0
      if (playingRef.current) {
        setT(tRef.current)
        return
      }
      if (timer.current) timer.current.textContent = timerText(hereNow())
      repaintRef.current()
      for (const listener of listeners.current) listener(tRef.current, false)
      window.clearTimeout(idleTime.current)
      idleTime.current = window.setTimeout(() => {
        setT(tRef.current)
        setEndSpot(endSpotRef.current)
      }, 120)
    })
  }, [followOverlays, leaveEnd, timerText, hereNow])
  /** The playhead on raw moment `to` of his own video, its state with it at
   *  once - left to followTime's moment later, the timer was first drawn
   *  from the moment it had been on. */
  const headTo = useCallback(
    (to: number) => {
      followTime(to)
      setT(to)
    },
    [followTime],
  )
  /** The playhead in a video joined on at an end (his ask, 2026-12-15: the
   *  added video "plays in the preview"): `local` seconds into it. His
   *  recording waits under it on his nearest moment; the clip's own frame
   *  shows - its view while still, Play's canvas while playing - with
   *  nothing over it, as in the finished video (render.ts writeClip). Drawn
   *  like followTime: the timer each frame, React only coming in or going
   *  out, at each stretch of timeline and once a second. */
  const followEnd = useCallback(
    (place: ClipPlace, local: number) => {
      const k = keepRef.current
      const was = endSpotRef.current
      const spot: EndSpot = { place, local }
      const into = !was || was.place !== place
      endSpotRef.current = spot
      tRef.current = nearestRaw(k, place)
      const pos = spotPos(k, endLengthsRef.current, spot)
      if (timer.current) timer.current.textContent = timerText(pos)
      if (into) {
        // Everything over the video hidden at once, not a frame later.
        screen.current?.classList.add('at-end')
        repaintRef.current()
        setEndSpot(spot)
      }
      if (playingRef.current) {
        followOverlaysHere()
        for (const listener of listeners.current) listener(tRef.current, true)
        const last = lastRedraw.current
        const now = performance.now()
        const stretch = Math.floor(pos / playFollow.current.chunk)
        if (into || stretch !== last.chunk || now - last.at >= PLAY_REDRAW_MS) {
          lastRedraw.current = { at: now, passed: -1, clip: place === 'before' ? -3 : -4, chunk: stretch }
          setEndSpot(spot)
        }
        return
      }
      for (const listener of listeners.current) listener(tRef.current, false)
      window.clearTimeout(idleTime.current)
      idleTime.current = window.setTimeout(() => {
        setT(tRef.current)
        setEndSpot(endSpotRef.current)
      }, 120)
    },
    [followOverlaysHere, timerText],
  )
  useEffect(
    () => () => {
      cancelAnimationFrame(showTime.current)
      window.clearTimeout(idleTime.current)
    },
    [],
  )

  // The captions over the video, and whoever follows the playhead - at where
  // it is now (playing, it has gone on since React was told).
  useEffect(() => {
    repaint()
    for (const listener of listeners.current) listener(tRef.current, playingRef.current)
  }, [t, playing, repaint, aspect, typing])

  useEffect(() => {
    onState?.(keep, withWords(overlays), newFiles.current)
  }, [keep, overlays]) // eslint-disable-line react-hooks/exhaustive-deps

  /** While playing, the timeline is slid by the phone's graphics (a
   *  transform, to the fraction of a pixel) from where it was scrolled: its
   *  scroll, set every frame, kept whole pixels - 0 to 6 a frame where it
   *  moves 1.8 (2026-12-15). Its scroll is set once, at Stop. */
  const slid = useRef(false)
  /** Where Stop scrolled it to, putting it back from its slide: that scroll
   *  isn't his finger. */
  const ownScroll = useRef<number | null>(null)
  /** Puts `x` px of the timeline under the playhead by scrolling it there. */
  const scrollToX = useCallback((x: number) => {
    const s = strip.current
    if (!s) return
    const slide = track.current
    if (playingRef.current && slide) {
      slide.style.transform = `translate3d(${s.scrollLeft - x}px, 0, 0)`
      slid.current = true
      return
    }
    if (slid.current && slide) {
      slide.style.transform = ''
      slid.current = false
      s.scrollLeft = x
      ownScroll.current = s.scrollLeft
      return
    }
    s.scrollLeft = x
  }, [])
  /** Puts raw moment `to` under the playhead by scrolling the timeline
   *  there - the timeline shows only what plays, so where it is in the video
   *  (after the video joined on before him, endClips.ts). */
  const scrollTo = useCallback((to: number) => scrollToX(rawPos(keepRef.current, endLengthsRef.current, to) * pxRef.current), [scrollToX])
  /** The same for a moment in a video joined on at an end. */
  const scrollToSpot = useCallback((spot: EndSpot) => scrollToX(spotPos(keepRef.current, endLengthsRef.current, spot) * pxRef.current), [scrollToX])
  /** The timeline under the playhead where the playhead is: in a video
   *  joined on, or on his own. */
  const scrollHere = useCallback(() => {
    const spot = endSpotRef.current
    if (spot) scrollToSpot(spot)
    else scrollTo(tRef.current)
  }, [scrollTo, scrollToSpot])

  // Where the timeline starts: where the playhead opens - the first kept
  // part, or the very start of the video before him (openSpot).
  useEffect(() => {
    const spot = endSpotRef.current
    if (spot) scrollToSpot(spot)
    else scrollTo(initial[0]?.start ?? 0)
  }, [scrollTo, scrollToSpot, initial])

  // Zooming keeps the moment under the playhead where it is.
  useLayoutEffect(() => {
    scrollHere()
  }, [px, scrollHere])

  /** Stops Play (`stop`, below), for what is laid out before it. */
  const stopRef = useRef<() => void>(() => {})
  /** Play stopped, and what it drew last taken down - the playhead is put
   *  somewhere else: the frame under it is the clip's own view, or his
   *  video's. Its canvas was seen still up over the video before as the
   *  timeline editor opened from the quick check's Play (2026-12-15) - his
   *  last frame, over the clip. */
  const dropPlay = useCallback(() => {
    if (playingRef.current) stopRef.current()
    drawnUp.current = false
    playCanvas.current?.classList.remove('on')
  }, [])
  /** The playhead on his first moment - the start of his own video in the
   *  finished video, right after the video before (endClips.nearestRaw). */
  const toHisFirst = useCallback(() => {
    const first = nearestRaw(keepRef.current, 'before')
    headTo(first)
    seek(first)
  }, [headTo, seek])
  /** The timeline under the playhead, and that scroll not taken for his
   *  finger when it comes: it lands on whole pixels, and where the playhead
   *  was put right after the video before, a hair inside it took the
   *  playhead back into the video before. */
  const scrollHereOwn = useCallback(() => {
    scrollHere()
    const s = strip.current
    if (s && !slid.current) ownScroll.current = s.scrollLeft
  }, [scrollHere])
  /** Where the caption card had his video as the timeline editor is shown
   *  from the quick check (phraseAt). */
  const phraseAtRef = useRef(phraseAt)
  phraseAtRef.current = phraseAt
  // A video joined on put on or taken off, and the timeline shown from the
  // quick check: laid out again around where the playhead is - in the clip
  // (the one just added: on its first frame), or on the same moment of his
  // video. In a clip taken off, on his nearest moment. The video before him
  // coming or going takes the playhead to the very start of the video (his
  // answer, 2026-12-15: "Open at the very start" - endClips.beforeMove): on
  // its first frame as it comes - the timeline editor shown on a video with
  // one, one added with the +, one put back by Undo or Redo - and on his
  // first moment as it goes, whatever moment he was on. Play stops first:
  // left on, it went on from where it was, past the start. Shown from the
  // quick check with a caption card up, though, on that card's phrase -
  // where the card had put his video - even with a video before him (his
  // answer, 2026-12-16, "On that phrase": "With a caption card showing, it
  // opens on that phrase. With no card showing, it opens at 0:00 on the
  // video before"). Without a video before, as it always was.
  const laidEnds = useRef({ lead, tail, quick, before: beforeId })
  useLayoutEffect(() => {
    const was = laidEnds.current
    if (was.lead === lead && was.tail === tail && was.quick === quick && was.before === beforeId) return
    laidEnds.current = { lead, tail, quick, before: beforeId }
    const moved = beforeMove({ id: was.before, lead: was.lead }, { id: beforeId, lead })
    // The video before not on this phone after all - its file, read as the
    // timeline first showed it, gone: it went by itself, not by him. With the
    // playhead on his own video (where a caption card put it), it stays on
    // his moment - taken to his first moment, the phrase was lost
    // (2026-12-16, tried). In the video before, on his first moment as ever.
    const move = moved === 'his' && !endSpotRef.current && was.before !== null && endFilesRef.current[was.before] === null ? null : moved
    const card = move === 'start' && was.quick && !quick ? phraseAtRef.current : null
    if (move) dropPlay()
    if (card !== null) {
      headTo(card)
      seek(card)
    } else if (move === 'start') {
      followEnd('before', 0)
      seek(tRef.current)
    } else if (move === 'his') toHisFirst()
    else {
      const spot = endSpotRef.current
      const length = spot ? (spot.place === 'before' ? lead : tail) : 0
      if (spot && length <= 0) {
        leaveEnd()
        seek(tRef.current)
      } else if (spot && spot.local > length - 0.001) endSpotRef.current = { ...spot, local: Math.max(0, length - 0.001) }
    }
    if (card !== null) scrollHereOwn()
    else scrollHere()
    if (timer.current) timer.current.textContent = timerText(hereNow())
    repaintRef.current()
  }, [lead, tail, quick, beforeId, leaveEnd, followEnd, headTo, scrollHere, scrollHereOwn, seek, timerText, hereNow, dropPlay, toHisFirst])

  // Counts each Play and each stop: what a Play left waiting (a clip's end, a
  // jump being made) knows it is no longer the one playing.
  const playRun = useRef(0)
  /** The video shows the frame again: the drawn Play's canvas goes. */
  const hideDrawn = () => {
    drawnUp.current = false
    playCanvas.current?.classList.remove('on')
  }
  /** The sound's clock of the Cutter's own Play, one for this recording. */
  const audio = useRef<AudioContext | null>(null)
  /** Its Plays that failed in a row on this recording; and the recording it
   *  failed on PLAY_FAILS times, which the phone's player plays from then on. */
  const drawnFails = useRef(0)
  const failing = useRef(false)
  const [ownPlayOff, setOwnPlayOff] = useState<Blob | null>(null)
  const ownOff = ownPlayOff !== null && ownPlayOff === file
  /** Counts the times it was opened again after failing. */
  const [playerTry, setPlayerTry] = useState(0)
  /** Counts the times the sound's clock was made fresh - he came back to the
   *  app, or it stood still under Play - and Play with it. */
  const [clockTry, setClockTry] = useState(0)
  useEffect(() => {
    if (!file || typeof AudioContext === 'undefined') return
    let ctx: AudioContext
    try {
      ctx = new AudioContext()
    } catch {
      return
    }
    audio.current = ctx
    drawnFails.current = 0
    return () => {
      preview.current?.close()
      preview.current = null
      audio.current = null
      void ctx.close().catch(() => {})
    }
  }, [file, clockTry])
  // The Cutter's own Play for this recording, when this phone can decode it -
  // and opened again, fresh, after it failed or with a fresh clock.
  /** Counts the Cutter's Plays opened: the videos joined on are opened with each. */
  const [playerOpen, setPlayerOpen] = useState(0)
  /** It is being opened (a tap meanwhile waits for it - see play). */
  const opening = useRef(false)
  useEffect(() => {
    const ctx = audio.current
    if (!file || !ctx || ownOff) return
    let gone = false
    opening.current = true
    void PreviewPlayer.open(file, ctx).then((p) => {
      if (gone) p?.close()
      else {
        opening.current = false
        preview.current = p
        setPlayerOpen((n) => n + 1)
      }
    })
    return () => {
      gone = true
      opening.current = false
      preview.current?.close()
      preview.current = null
    }
  }, [file, playerTry, ownOff, clockTry])
  // Away from the app and back - another app, the home or lock screen - with
  // the timeline open: iOS leaves the sound's clock that the Cutter's Play
  // runs on stopped, and Play never moved again until he went Back and into
  // the timeline (his report, 2026-12-18). Play stops as he leaves (iOS stops
  // its sound anyway), and the clock and the player are made fresh as he
  // comes back - what going Back and in again did. A fresh clock waits for
  // his next Play tap to start, as the first one did.
  useEffect(() => {
    if (!file) return
    let away = false
    const back = () => {
      if (!away) return
      away = false
      if (!backReported) {
        backReported = true
        report({ kind: 'check', phase: 'play', message: `back in the app with the timeline open: its sound clock was ${audio.current?.state ?? 'none'} - made fresh` })
      }
      setClockTry((n) => n + 1)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        away = true
        // Stopped - or, still waiting to start (see play), never started
        // behind his back once he is back.
        if (playingRef.current) stopRef.current()
        else playRun.current += 1
      } else back()
    }
    // Brought back whole from the browser's memory (the back-forward cache).
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      away = true
      back()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onShow)
    }
  }, [file])
  /** The clips the Cutter's own Play is playing: the cut as it was when he
   *  tapped Play (playDrawn). */
  const drawnKeep = useRef<Range[] | null>(null)
  // --- The videos joined on, still: each in a view of its own over his video
  // (EndView), on the frame under the playhead - a quick one while his finger
  // moves the timeline, the exact one when it stops, as his own video.
  const endViews = useRef(new Map<ClipPlace, HTMLVideoElement>())
  /** Each view's seek: `fresh` - just loaded, not sent to a frame yet. */
  const endSeeking = useRef(new Map<ClipPlace, { busy: boolean; want: number | null; since: number; fast: boolean; fresh?: boolean }>())
  const endSeekOf = (place: ClipPlace) => {
    let s = endSeeking.current.get(place)
    if (!s) endSeeking.current.set(place, (s = { busy: false, want: null, since: 0, fast: false }))
    return s
  }
  const pumpEnd = useCallback((place: ClipPlace) => {
    const v = endViews.current.get(place)
    const s = endSeekOf(place)
    if (s.busy && performance.now() - s.since > 1000) s.busy = false
    if (!v || v.readyState < 1 || s.busy || s.want === null) return
    // On its own clock from the first frame the finished video shows of it.
    const origin = preview.current?.joinedRange(place)?.first ?? 0
    const end = Number.isFinite(v.duration) && v.duration > 0 ? v.duration - 0.001 : Number.POSITIVE_INFINITY
    const to = Math.min(Math.max(0, origin + s.want), end)
    s.want = null
    // Just loaded, it is sent to its frame even when it says it is there
    // already - its first, as the editor opens on it: a precaution, not
    // tried on an iPhone, where his own video showed nothing until it was
    // asked for (load(), 2026-12-15).
    if (Math.abs(v.currentTime - to) < 0.0005 && !s.fresh) return
    s.fresh = false
    s.busy = true
    s.since = performance.now()
    if (s.fast && typeof v.fastSeek === 'function') v.fastSeek(to)
    else v.currentTime = to
  }, [])
  const seekEnd = useCallback(
    (place: ClipPlace, local: number) => {
      const s = endSeekOf(place)
      s.want = local
      s.fast = false
      pumpEnd(place)
    },
    [pumpEnd],
  )
  const settleEnd = useRef(0)
  const scrubEnd = useCallback(
    (place: ClipPlace, local: number) => {
      const s = endSeekOf(place)
      s.want = local
      s.fast = true
      pumpEnd(place)
      window.clearTimeout(settleEnd.current)
      settleEnd.current = window.setTimeout(() => {
        const spot = endSpotRef.current
        if (spot?.place === place) seekEnd(place, spot.local)
      }, 140)
    },
    [pumpEnd, seekEnd],
  )
  useEffect(() => () => window.clearTimeout(settleEnd.current), [])
  /** The clips at the ends a drawn Play started with: changed while it
   *  plays (Delete, Muted, Undo), it stops, as a cut changed does. */
  const drawnEnds = useRef<EndState | null>(null)

  const stop = useCallback(() => {
    playRun.current += 1
    cancelAnimationFrame(frame.current)
    video.current?.pause()
    const p = preview.current
    const numbers = p?.numbers()
    const at = p?.stop()
    const seg = p?.lastSegment?.() ?? null
    if (at != null && drawnUp.current) {
      if (seg?.clip) {
        // Stopped in a video joined on: the playhead stays in it, its frame
        // on Play's canvas until its own view shows the same one.
        const spot: EndSpot = { place: seg.clip.place, local: Math.max(0, at - seg.clip.origin) }
        endSpotRef.current = spot
        tRef.current = nearestRaw(keepRef.current, spot.place)
        screen.current?.classList.add('at-end')
        seekEnd(spot.place, spot.local)
        seek(tRef.current)
      } else {
        // Drawn by the Cutter: the video is sent to the same frame, and the
        // canvas goes once it shows it - nothing jumps.
        leaveEnd()
        tRef.current = at
        seek(at)
        const v = video.current
        if (v && !v.seeking && !seeking.current.busy && Math.abs(v.currentTime - at) < 0.0005) hideDrawn()
      }
      // Played without failing: its failures are no longer in a row.
      if (!failing.current) drawnFails.current = 0
      // How the page's first few Plays went (playLine): what still stutters
      // on his phone, and where.
      if (numbers && numbers.drawn > 30 && drawnReports < PLAY_REPORTS) {
        drawnReports += 1
        report({ kind: 'check', phase: 'play', message: playLine(numbers, drawnReports) })
      }
    } else if (at === null && drawnUp.current) {
      // Nothing was playing (its run had stopped already): what shows stays -
      // the video's own 'seeked' takes the drawn frame away.
    } else hideDrawn()
    // The videos and sounds put on stop with it; how they went, once a page.
    clockOn.current = false
    clockFrom.current = null
    for (const el of videoEls.current.values()) rest(el)
    for (const el of soundEls.current.values()) rest(el)
    const went = overlayLine(overlayRuns.current.values(), performance.now())
    overlayRuns.current = new Map()
    if (went && !overlaysReported) {
      overlaysReported = true
      report({ kind: 'check', phase: 'overlay play', message: went })
    }
    playingRef.current = false
    drawnKeep.current = null
    drawnEnds.current = null
    // The timeline back from its slide, scrolled to where it stopped.
    if (slid.current) scrollHere()
    lastRedraw.current = { at: 0, passed: -1, clip: -2, chunk: -1 }
    setPlaying(false)
    setT(tRef.current)
    setEndSpot(endSpotRef.current)
  }, [seek]) // eslint-disable-line react-hooks/exhaustive-deps
  stopRef.current = stop

  // The cut changed while it played (Undo, Redo, a clip's speed, a cut
  // brought back): its picture and his voice went on with the old clips
  // under a timeline and timer of the new ones, and it ended where the old
  // cut did. Stopped, as a finger on the timeline stops it: the next Play
  // plays the new cut.
  useEffect(() => {
    if (playingRef.current && drawnKeep.current !== null && drawnKeep.current !== keep) stop()
  }, [keep, stop])
  // ...and the videos joined on changed while it played.
  useEffect(() => {
    if (playingRef.current && drawnEnds.current !== null && drawnEnds.current !== endState) stop()
  }, [endState, stop])

  const onScroll = () => {
    // Following playback: the page moved it, not his finger.
    if (playingRef.current) return
    const s = strip.current
    if (!s) return
    // Stop putting it back from its slide: already where it stopped (taken
    // for his finger, it sent the video to a key frame near it first).
    const own = ownScroll.current
    ownScroll.current = null
    if (own !== null && Math.abs(s.scrollLeft - own) < 1) return
    // The frames and marks follow his finger at once, half a screen at a
    // time - not only once he stops: scrolled fast, the bar was left grey
    // under the moving picture (his report, 2026-11-30).
    const at = Math.floor(Math.max(0, s.scrollLeft / pxRef.current) / Math.max(viewWidth / 2 / pxRef.current, 0.01))
    if (at !== scrolledChunk.current) {
      scrolledChunk.current = at
      setScrollChunk(at)
    }
    const k = keepRef.current
    const ends = endLengthsRef.current
    const pos = Math.max(0, s.scrollLeft / pxRef.current)
    // Still where the playhead was put in a video joined on - a scroll to it
    // lands on whole pixels: left there, not taken for the next clip. Slid
    // right back to the very start, though, on it: left a pixel in, the timer
    // said 0:00.009 and Play started there, not on the video before's first
    // frame (2026-12-15, tried).
    const spot = endSpotRef.current
    if (spot && s.scrollLeft > 0 && Math.abs(spotPos(k, ends, spot) - pos) * pxRef.current < 1.5) return
    // In the video before or after him: its own frame (endClips.placeAt);
    // on his own, his moment there - past his last frame, on it.
    const place = placeAt(k, ends, pos)
    if ('end' in place) {
      // The same on his own video, a hair from a video joined on: put on his
      // first moment, right after the video before (Overlay or Sound tapped
      // in it, a bar or the headline tapped from it), the timeline lands on
      // a whole pixel a hair inside the video before - and every scroll
      // after, the rows slid up or down (by his finger, or to show what he
      // just put on), took the playhead back into it: the words just put on
      // gone, the bar just tapped out of sight (2026-12-16, tried). Left there.
      // (The rows no longer slide since that day - every one always shows -
      // but any scroll that leaves the timeline where it is is the same.)
      if (!spot && s.scrollLeft > 0 && Math.abs(rawPos(k, ends, tRef.current) - pos) * pxRef.current < 1.5) return
      followEnd(place.end.place, place.end.local)
      scrubEnd(place.end.place, place.end.local)
      return
    }
    followTime(place.raw)
    scrub(place.raw)
  }

  // What is shown on the video: bank pictures from the bank, bank videos from
  // the video bank, the video's own from storage. Each looked for once.
  // A file read is kept whenever it comes back, as long as the screen is
  // open: tied to the run that asked, a redraw while the phone was still
  // reading (each Edit again reads them all from storage) threw it away, and
  // being "looked for" it was never read again - on the timeline, not on the
  // video (his report, 2026-12-07).
  const looked = useRef(new Set<string>())
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  useEffect(() => {
    const want = overlays.filter((o) => !isText(o) && !urls[o.id] && !looked.current.has(o.id))
    if (want.length === 0) return
    for (const o of want) looked.current.add(o.id)
    void (async () => {
      const next: Record<string, string> = {}
      for (const o of want) {
        let blob: Blob | null | undefined = null
        const source = o.source
        // A bank picture or video deleted from its bank since: the copy the
        // video kept of it then, through loadImage (CampaignApp.ownOverlay).
        if (source.kind === 'bank') blob = bank.find((b) => b.id === source.pictureId)?.image ?? (await loadImage?.(o).catch(() => null))
        else if (source.kind === 'sound')
          blob = source.from === 'effect' ? effectFile(source.ref as MotionSound) : (newFiles.current.get(o.id) ?? (await loadSound?.(o).catch(() => null)))
        else if (source.kind === 'video')
          blob = newFiles.current.get(o.id) ?? (await loadVideo?.(source.videoId).catch(() => null)) ?? (await loadImage?.(o).catch(() => null))
        else blob = newFiles.current.get(o.id) ?? (await loadImage?.(o).catch(() => null))
        if (blob) {
          const url = URL.createObjectURL(blob)
          made.current.push(url)
          next[o.id] = url
        } else looked.current.delete(o.id)
      }
      if (!open.current) {
        for (const url of Object.values(next)) URL.revokeObjectURL(url)
        return
      }
      if (Object.keys(next).length > 0) setUrls((u) => ({ ...u, ...next }))
    })().catch(() => {
      // A read that failed part way: those not shown yet are looked for again.
      for (const o of want) if (!urlsRef.current[o.id]) looked.current.delete(o.id)
    })
  }, [overlays, bank, loadImage, loadVideo, loadSound, urls])
  const urlsRef = useRef(urls)
  urlsRef.current = urls
  useEffect(
    () => () => {
      for (const url of made.current) URL.revokeObjectURL(url)
    },
    [],
  )

  // The videos joined on: each read from the phone once (one added here is in
  // hand already), shown in its view and opened for the Cutter's Play.
  const endLoading = useRef(new Set<string>())
  useEffect(() => {
    for (const id of [beforeId, afterId]) {
      if (!id || id in endFilesRef.current || endLoading.current.has(id)) continue
      endLoading.current.add(id)
      const load = endsRef.current?.load
      void (load ? load(id) : Promise.resolve(null))
        .catch(() => null)
        .then((blob) => {
          endLoading.current.delete(id)
          // Not on this phone any more (null): left out, as the finished video leaves it out.
          if (open.current) setEndFiles((files) => (id in files ? files : { ...files, [id]: blob }))
        })
    }
  }, [beforeId, afterId])
  const beforeFile = beforeId ? (endFiles[beforeId] ?? null) : null
  const afterFile = afterId ? (endFiles[afterId] ?? null) : null
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null)
  const [afterUrl, setAfterUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!beforeFile) {
      setBeforeUrl(null)
      return
    }
    const next = URL.createObjectURL(beforeFile)
    setBeforeUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [beforeFile])
  useEffect(() => {
    if (!afterFile) {
      setAfterUrl(null)
      return
    }
    const next = URL.createObjectURL(afterFile)
    setAfterUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [afterFile])
  // Opened for the Cutter's Play as they come, and again with a Play opened
  // again; none at an end lets go of the one there. The file whose opening
  // failed, by end: Play waits for the others (endsReady).
  const joinFailed = useRef(new Map<ClipPlace, Blob>())
  useEffect(() => {
    const p = preview.current
    if (!p) return
    for (const [place, file] of [
      ['before', beforeFile],
      ['after', afterFile],
    ] as const) {
      joinFailed.current.delete(place)
      void p.join(place, file).then((ok) => {
        if (!ok && file && preview.current === p) joinFailed.current.set(place, file)
      })
    }
  }, [playerOpen, beforeFile, afterFile])
  /** Each video joined on that is on the timeline is ready for Play: read off
   *  the phone and opened for it - or known not to be on the phone, or not to
   *  open on it (left out, as the finished video leaves it out). */
  const endsReady = (p: PreviewPlayer) =>
    (
      [
        ['before', beforeEnd],
        ['after', afterEnd],
      ] as const
    ).every(([place, info]) => {
      if (!info) return true
      const file = endFilesRef.current[info.id]
      if (file === null) return true
      if (file === undefined) return false
      return p.joinedRange(place) !== null || joinFailed.current.get(place) === file
    })
  // Each loaded once its file is set, as his own video is: iOS Safari left a
  // blob video unloaded (a seek that never ends) until load() was asked for -
  // its frame would never show when the playhead comes into it.
  useEffect(() => {
    for (const el of endViews.current.values()) {
      if (el.dataset.loaded === el.src) continue
      el.dataset.loaded = el.src
      el.load()
    }
  }, [beforeUrl, afterUrl])

  /** The banks' pictures and videos as thumbnails, while choosing. */
  const [bankUrls, setBankUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!picking) return
    let alive = true
    const next: Record<string, string> = {}
    for (const b of bank) next[b.id] = URL.createObjectURL(b.image)
    setBankUrls({ ...next })
    void (async () => {
      for (const v of videoBank) {
        const still = await v.loadStill().catch(() => null)
        if (!alive) return
        if (still) {
          next[`video:${v.id}`] = URL.createObjectURL(still)
          setBankUrls({ ...next })
        }
      }
    })()
    return () => {
      alive = false
      for (const url of Object.values(next)) URL.revokeObjectURL(url)
    }
    // The video bank's list is read when the picker opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picking, bank])

  const onCutPart = 'Move the playhead onto a part of the video that is kept - what you put on comes up there.'

  /** Overlay or Sound tapped with the playhead in the video before (his
   *  answer, 2026-12-16, to "Should Overlay and Sound jump to your first
   *  word and open by themselves?": "Jump and open" - "Tapping Overlay or
   *  Sound while on the video before moves to your first word and opens it.
   *  No slide."): Play stopped, the playhead on his first moment, where
   *  Delete of the video before leaves it - the tool then opens there, as
   *  if he had tapped it there. In the video after: its note, as before. */
  const offBefore = () => {
    if (endSpotRef.current?.place !== 'before') return
    dropPlay()
    toHisFirst()
    scrollHereOwn()
    if (timer.current) timer.current.textContent = timerText(hereNow())
    repaintRef.current()
  }

  /** Opens the overlay picker - or, with the playhead on a part that is cut
   *  out, says so at once, not after something has been chosen. Either way
   *  the Sound picker closes. In the video before, onto his first moment
   *  first (offBefore). */
  const togglePicker = () => {
    if (picking) {
      setPanel(null)
      return
    }
    offBefore()
    if (endSpotRef.current) {
      setPanel(null)
      setPicNote(ON_END_CLIP)
      return
    }
    if (partAt(keepRef.current, tRef.current) < 0) {
      setPanel(null)
      setPicNote(onCutPart)
      return
    }
    setPicNote(null)
    setSelectedPic(null)
    setPanel('overlay')
  }

  // The picker (or the note) opens under the buttons, which on a phone is
  // below the bottom of the screen: + Overlay looked as if it did nothing.
  // Brought up to just under the video held at the top.
  useEffect(() => {
    // On one screen nothing scrolls: the panel floats over the timeline.
    if (fits) return
    const panel = notePanel.current ?? picPanel.current
    if (!panel) return
    const held = top.current?.getBoundingClientRect().bottom ?? 0
    const box = panel.getBoundingClientRect()
    if (box.top >= held && box.bottom <= window.innerHeight) return
    window.scrollBy({ top: box.top - held - 12, behavior: 'smooth' })
  }, [picking, picNote, fits])

  /** Puts a picture or a video on the video at the playhead: it comes up
   *  there, so the playhead has to be on a part of the video that is kept.
   *  A video stays up for its own length, at most a minute. */
  const addOverlay = (source: ManualPicture['source'], file?: Blob, length?: number | null): string | null => {
    if (endSpotRef.current || partAt(keepRef.current, tRef.current) < 0) {
      setPicNote(endSpotRef.current ? ON_END_CLIP : onCutPart)
      return null
    }
    const id = newPictureId()
    if (file) newFiles.current.set(id, file)
    const picture: ManualPicture = {
      id,
      source,
      at: putOnAt(tRef.current),
      seconds: defaults?.seconds ?? 3,
      // Big enough to see and to grab (his ask, 2026-11-12: "it's pretty
      // small and hard to click"), in the middle, where a finger finds it.
      position: 'middle',
      widthPct: Math.max(NEW_PICTURE_PCT, defaults?.widthPct ?? 0),
    }
    const placed = isVideo(picture)
      ? { ...picture, position: 'middle' as const, widthPct: 70, ...(length ? { length, seconds: Math.round(Math.min(length, longestFor({ ...picture, length })) * 10) / 10 } : {}) }
      : picture
    record(now())
    setOverlays((list) => [...list, placed].sort((a, b) => a.at - b.at))
    setSelectedPic(id)
    setPanel(null)
    setPicNote(null)
    return id
  }

  /** Words at the playhead, in the middle, in the headline's look, typed
   *  right there on the video at once (as the headline is: nothing opens
   *  over the timeline). Overlay's first choice, Words (his ask, 2026-12-15:
   *  "Overlay offers Words next to pictures and videos"). */
  const addText = () => {
    if (endSpotRef.current || partAt(keepRef.current, tRef.current) < 0) {
      setPicNote(endSpotRef.current ? ON_END_CLIP : onCutPart)
      return
    }
    const id = newPictureId()
    const words: ManualPicture = {
      id,
      source: { kind: 'text', text: '', style: headline?.look.style ?? 'box' },
      at: putOnAt(tRef.current),
      seconds: defaults?.seconds ?? 3,
      position: 'middle',
      widthPct: TEXT_BASE_PCT,
      center: { ...TEXT_START },
    }
    record(now())
    flushSync(() => {
      setOverlays((list) => [...list, words].sort((a, b) => a.at - b.at))
      setPanel(null)
      setPicNote(null)
    })
    editWords(words)
  }

  /** A sound at the playhead: an effect for its own length, a song or a file
   *  of his to the end of the video (or of itself). */
  const addSound = ({ source, length, file }: PickedSound) => {
    if (endSpotRef.current) {
      setPanel(null)
      setPicNote(ON_END_CLIP)
      return
    }
    const id = newPictureId()
    if (file) newFiles.current.set(id, file)
    const left = Math.max(PICTURE_SECONDS.min, keptLength(keepRef.current) - outputTime(keepRef.current, tRef.current))
    const own = length ?? 10
    const sound: ManualPicture = {
      id,
      source,
      at: putOnAt(tRef.current),
      seconds: Math.round(Math.max(PICTURE_SECONDS.min, source.from === 'effect' ? own : Math.min(own, left)) * 10) / 10,
      position: 'middle',
      widthPct: 0,
      ...(length ? { length } : {}),
    }
    record(now())
    setOverlays((list) => [...list, sound].sort((a, b) => a.at - b.at))
    setSelectedPic(id)
    setPanel(null)
  }

  const updatePicture = (id: string, patch: Partial<ManualPicture>) => {
    record(now())
    setOverlays((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)).sort((a, b) => a.at - b.at))
  }
  const setWords = (id: string, patch: { text?: string; style?: HeadlineStyle }) =>
    setOverlays((list) => list.map((o) => (o.id === id && o.source.kind === 'text' ? { ...o, source: { ...o.source, ...patch } } : o)))
  const removePicture = (id: string) => {
    record(now())
    // Its file from the phone is kept until he is done: Undo brings it back,
    // and without its file it was left out of the finished video. Only the
    // files of what is still on the video are saved (CampaignApp.keepCuts).
    setOverlays((list) => list.filter((o) => o.id !== id))
    setSelectedPic((s) => (s === id ? null : s))
  }
  // Words left with nothing typed in them go once he moves on from them.
  useEffect(() => {
    setOverlays((list) => {
      const kept = list.filter((o) => o.id === selectedPic || o.source.kind !== 'text' || o.source.text.trim())
      return kept.length === list.length ? list : kept
    })
  }, [selectedPic])
  // What he picks shows its bar in the timeline, its ends to drag (his report,
  // 2026-12-15): on one screen every row is always in sight (rowLayout) -
  // nothing is slid up or down to show it (his report, 2026-12-16: "It
  // should never be scrollable").
  /** A tap on a bar: it is picked, and the playhead stays where he left it
   *  (his ask, 2026-11-12: jumping to its start lost his place). */
  const pickPicture = (o: ManualPicture) => {
    setSelected(null)
    setSelectedPic(o.id)
    // In a video joined on, nothing is over the video: the playhead to where
    // it comes up, so it shows where it really is.
    if (!endSpotRef.current) return
    stop()
    const at = playableFrom(keepRef.current, o.at) ?? keepRef.current[0]?.start ?? 0
    scrollTo(at)
    followTime(at)
    seek(at)
  }

  // What is up at the playhead - and the one being edited, wherever the
  // playhead is - on the finished video's own clock, as the render times it.
  const outT = outputTime(keep, t)
  /** Where the playhead is on the whole timeline: in a video joined on, or
   *  on his own after the one before. */
  const posNow = endSpot ? spotPos(keep, endLengths, endSpot) : lead + outT
  /** His clip under the playhead - none while it is in a video joined on. */
  const onPart = endSpot ? -1 : inPart
  useLayoutEffect(() => {
    if (timer.current) timer.current.textContent = timerText(posNow)
  }, [posNow, fullLength, timerText])
  const upAt = (o: ManualPicture) => {
    const from = outputTime(keep, o.at)
    return outT >= from && outT < from + o.seconds
  }
  const shown = overlays.filter((o) => !isText(o) && !isSound(o) && (upAt(o) || o.id === selectedPic))
  // Pictures laid out as the render lays them out (side by side when they
  // come up together); each video in its own box.
  const boxes: Record<string, { left: number; top: number; width: number; height: number }> = {
    ...previewBoxes(
      shown.filter((o) => !isVideo(o)).map((o) => ({ ...o, aspect: picAspect[o.id] })),
      aspect,
    ),
  }
  for (const o of shown.filter(isVideo)) Object.assign(boxes, previewBoxes([{ ...o, aspect: picAspect[o.id] ?? 16 / 9 }], aspect))
  const selectedPicture = overlays.find((o) => o.id === selectedPic) ?? null
  /** His words being typed on the video, and what they say so far. */
  const beingTyped = overlays.find((o) => o.id === typingWords)
  const typedWords = beingTyped?.source.kind === 'text' ? { id: beingTyped.id, text: beingTyped.source.text } : null

  // His words and the headline, laid out by the render's own code at the
  // frame's size - only again when they or the frame change.
  const measure = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')), [])
  const lookKey = headline ? JSON.stringify(headline.look) : ''
  const headlineLayout = useMemo(
    () =>
      headline && headline.look.text.trim() && measure && frameSize.width > 0
        ? layoutHeadline(measure, frameSize.width, frameSize.height, { ...headline.look, place: headlinePlace })
        : null,
    // The look is compared by what it says.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lookKey, headlinePlace, frameSize, fontReady, measure],
  )
  const textKey = JSON.stringify(overlays.filter(isText).map((o) => [o.id, o.source, o.center, o.widthPct]))
  const textLayouts = useMemo(() => {
    const out = new Map<string, HeadlineLayout>()
    if (!measure || frameSize.width === 0) return out
    for (const o of overlays) {
      const words = textHeadline(o)
      const layout = words ? layoutHeadline(measure, frameSize.width, frameSize.height, words) : null
      if (layout) out.set(o.id, layout)
    }
    return out
    // Only the words' own fields change their layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textKey, frameSize, fontReady, measure])
  // While its words are typed, the box he types in shows them, not the canvas.
  const headlineOn = headlineLayout !== null && !editingHeadline && (outT < headlineSecs || selectedPic === HEADLINE)
  const shownTexts = overlays.filter((o) => o.id !== typingWords && textLayouts.has(o.id) && (upAt(o) || o.id === selectedPic))
  drawn.current = {
    layouts: [...shownTexts.map((o) => textLayouts.get(o.id)!), ...(headlineOn && headlineLayout ? [headlineLayout] : [])],
    width: frameSize.width,
  }
  const drawnKey = `${headlineOn}|${shownTexts.map((o) => o.id).join(',')}|${textKey}|${JSON.stringify(headlinePlace)}|${frameSize.width}x${frameSize.height}|${fontReady}|${lookKey}`
  useEffect(() => {
    repaint()
  }, [drawnKey, repaint])
  // Where a finger can take hold of the words and the headline.
  const holds = frameSize.width > 0
    ? [
        ...shownTexts.map((o) => ({ id: o.id, layout: textLayouts.get(o.id)! })),
        ...(headlineOn && headlineLayout ? [{ id: HEADLINE, layout: headlineLayout }] : []),
      ].map(({ id, layout }) => ({ id, box: fingerSized(boxOfText(layout, frameSize.width, frameSize.height), frameSize.width, frameSize.height) }))
    : []

  // The videos he put on sit on their frame while he scrolls - one not up
  // on its first, ready for its moment. Playing, Play's clock moves them
  // frame by frame (followOverlays, overlayPlay.ts).
  useEffect(() => {
    for (const o of overlays) {
      if (!isVideo(o)) continue
      const el = videoEls.current.get(o.id)
      if (!el) continue
      if (el.readyState < 1) {
        // The iPhone may not load a video nobody has played yet: asked to,
        // once, so it shows on the preview where its bar is - never while it
        // is loading already (that threw the load away and began it again).
        if (!el.dataset.asked && el.networkState !== HTMLMediaElement.NETWORK_LOADING) {
          el.dataset.asked = '1'
          el.load()
        }
        continue
      }
      if (playing) continue
      if (!el.paused) el.pause()
      const local = outT - outputTime(keep, o.at)
      if (local < 0 || local >= o.seconds) {
        const at = o.id === selectedPic ? (local < 0 ? 0 : Math.max(0, o.seconds - 0.05)) : local < 0 ? 0 : null
        if (at !== null && !el.seeking && Math.abs(el.currentTime - at) > 0.05) el.currentTime = at
        continue
      }
      if (Math.abs(el.currentTime - local) > 0.04) el.currentTime = local
    }
  }, [outT, playing, overlays, keep, selectedPic])

  // His sounds at their volume; still, they are quiet. Playing, Play's clock
  // starts them, each from its moment (followOverlays).
  useEffect(() => {
    for (const o of overlays) {
      if (!isSound(o)) continue
      const el = soundEls.current.get(o.id)
      if (!el) continue
      el.volume = Math.min(1, 10 ** (o.source.volumeDb / 20))
      if (!playing && !el.paused) el.pause()
    }
  }, [overlays, playing])

  /** Two fingers' middle and spread, in the frame's pixels. */
  const fingers = (points: Map<number, { x: number; y: number }>) => {
    const list = [...points.values()]
    const mid = { x: list.reduce((s, p) => s + p.x, 0) / list.length, y: list.reduce((s, p) => s + p.y, 0) / list.length }
    const spread = list.length > 1 ? Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) : 0
    return { mid, spread }
  }
  /** Where a thing on the video is and how big, to move it from. */
  const holdOf = (id: string): { center: { x: number; y: number }; size: number } | null => {
    if (id === HEADLINE) {
      if (!headlineLayout || frameSize.width === 0) return null
      const place = headlinePlaceRef.current
      const middle = {
        x: headlineLayout.centerX / frameSize.width,
        y: (headlineLayout.top + (headlineLayout.lines.length * headlineLayout.lineHeight) / 2) / frameSize.height,
      }
      return { center: place ? { x: place.x, y: place.y } : middle, size: place?.scale ?? 1 }
    }
    const o = overlaysRef.current.find((x) => x.id === id)
    if (!o) return null
    const box = boxes[id]
    return { center: o.center ?? (isText(o) ? TEXT_START : box ? centerOf(box) : { x: 0.5, y: 0.42 }), size: o.widthPct }
  }
  const limitsOf = (id: string): { min: number; max: number } => {
    if (id === HEADLINE) return HEADLINE_SCALE
    const o = overlaysRef.current.find((x) => x.id === id)
    return o && isText(o) ? TEXT_WIDTH : PICTURE_WIDTH
  }
  const moveTo = (id: string, center: { x: number; y: number }, size: number) => {
    if (id === HEADLINE) {
      const next = { x: center.x, y: center.y, scale: Math.round(size * 100) / 100 }
      headlinePlaceRef.current = next
      setHeadlinePlace(next)
      return
    }
    setOverlays((list) => list.map((x) => (x.id === id ? { ...x, center, widthPct: Math.round(size) } : x)))
  }
  /** The dead zone on the video while something is being moved (DeadZone). */
  const [zoneShown, setZoneShown] = useState(false)
  /** Where the captions' grip is while it is dragged. */
  const [gripY, setGripY] = useState<number | null>(null)
  /** A finger on the caption itself: where it came down, and from where the
   *  caption is being moved. */
  const captionDrag = useRef<{ startY: number; from: number; moved: boolean } | null>(null)
  const gripAt = (e: ReactPointerEvent) => {
    const r = frameBox.current!.getBoundingClientRect()
    return captionY((e.clientY - r.top) / r.height)
  }
  /** A finger down on something on the video: it is picked, one finger
   *  moves it, two pinch it bigger or smaller. */
  const onItemDown = (id: string, e: ReactPointerEvent) => {
    e.stopPropagation()
    headlineTap.current = id === HEADLINE && selectedPic === HEADLINE
    wordsTap.current = id !== HEADLINE && id === selectedPic && overlaysRef.current.some((x) => x.id === id && isText(x))
    if (id !== selectedPic) setSelectedPic(id)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    const points = gesture.current?.id === id ? gesture.current.pointers : new Map<number, { x: number; y: number }>()
    points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const hold = holdOf(id)
    if (!hold) return
    const { mid, spread } = fingers(points)
    gesture.current = {
      id,
      pointers: points,
      from: { ...hold, mid, spread },
      moved: gesture.current?.id === id ? gesture.current.moved : false,
      before: gesture.current?.id === id ? gesture.current.before : now(),
    }
  }
  /** A second finger anywhere on the video pinches what the first holds. */
  const onFrameDown = (e: ReactPointerEvent) => {
    const g = gesture.current
    if (!g || g.pointers.has(e.pointerId)) return
    onItemDown(g.id, e)
  }
  const onItemMove = (e: ReactPointerEvent) => {
    const g = gesture.current
    const frameEl = frameBox.current
    if (!g || !g.pointers.has(e.pointerId) || !frameEl) return
    e.stopPropagation()
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const rect = frameEl.getBoundingClientRect()
    const { mid, spread } = fingers(g.pointers)
    if (!g.moved && Math.hypot(mid.x - g.from.mid.x, mid.y - g.from.mid.y) < 3 && Math.abs(spread - g.from.spread) < 3) return
    if (!g.moved) setZoneShown(true)
    g.moved = true
    headlineTap.current = false
    wordsTap.current = false
    const center = {
      x: Math.min(1, Math.max(0, g.from.center.x + (mid.x - g.from.mid.x) / rect.width)),
      y: Math.min(1, Math.max(0, g.from.center.y + (mid.y - g.from.mid.y) / rect.height)),
    }
    // Near the middle, it sits exactly on it, and the line shows.
    const onX = Math.abs(center.x - 0.5) < CENTER_SNAP
    const onY = Math.abs(center.y - 0.5) < CENTER_SNAP
    if (onX) center.x = 0.5
    if (onY) center.y = 0.5
    if (onX !== guidesRef.current.x || onY !== guidesRef.current.y) setGuides({ x: onX, y: onY })
    const limits = limitsOf(g.id)
    const size = g.pointers.size > 1 && g.from.spread > 0 ? Math.min(limits.max, Math.max(limits.min, (g.from.size * spread) / g.from.spread)) : g.from.size
    moveTo(g.id, center, size)
  }
  const onItemUp = (e: ReactPointerEvent) => {
    const g = gesture.current
    if (!g || !g.pointers.has(e.pointerId)) return
    e.stopPropagation()
    g.pointers.delete(e.pointerId)
    if (g.pointers.size === 0) setZoneShown(false)
    lastGesture.current = performance.now()
    if (g.pointers.size === 0) {
      gesture.current = null
      setGuides(NO_GUIDES)
      if (g.id === HEADLINE && g.moved) headline?.onPlace(headlinePlaceRef.current)
      else if (g.moved) record(g.before)
      return
    }
    // One finger left after a pinch: it moves on from here.
    const hold = holdOf(g.id)
    const { mid, spread } = fingers(g.pointers)
    if (hold) g.from = { ...hold, mid, spread }
  }
  /** The headline's Edit: a box to type its words in, right where it is on
   *  the video, the keyboard up at once (made and focused within his tap -
   *  the iPhone opens the keyboard only then). */
  const editHeadline = () => {
    if (!headline?.onText) return
    stop()
    const layout = headlineLayout
    const box = layout && frameSize.width > 0 ? boxOfText(layout, frameSize.width, frameSize.height) : null
    flushSync(() => {
      setSelected(null)
      setSelectedPic(HEADLINE)
      // Where it is now - or, emptied a moment ago, where it was.
      setEditBox((was) => (layout && box ? { top: box.top, ...typeOf(layout) } : (was ?? { top: 0.12, weight: '700', family: HEADLINE_FAMILY, fontPx: 18 })))
      setEditingHeadline(true)
    })
    const el = headlineInput.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }
  /** Done typing (Done, or a tap anywhere else): kept, and that tap doesn't
   *  play the video. Emptied, nothing of it is left to pick. */
  const endHeadlineEdit = () => {
    lastGesture.current = performance.now()
    setEditingHeadline(false)
    if (!headline?.look.text.trim()) setSelectedPic((s) => (s === HEADLINE ? null : s))
  }
  /** Where the box to type his words in sits: over them, in their type - or,
   *  nothing typed yet, where they will be. */
  const wordsBoxOf = (o: ManualPicture): HeadlineBox => {
    const look = o.source.kind === 'text' ? textHeadline({ ...o, source: { ...o.source, text: o.source.text.trim() ? o.source.text : 'Aa' } }) : null
    const layout = look && measure && frameSize.width > 0 ? layoutHeadline(measure, frameSize.width, frameSize.height, look) : null
    if (!layout) return { top: (o.center ?? TEXT_START).y - 0.04, weight: '700', family: HEADLINE_FAMILY, fontPx: 18 }
    return { top: boxOfText(layout, frameSize.width, frameSize.height).top, ...typeOf(layout) }
  }
  /** His words' Edit, as the headline's (his report, 2026-12-15: nothing over
   *  the preview or the timeline): a box to type them in right where they are
   *  on the video, the keyboard up at once - made and focused within his tap,
   *  the only time the iPhone opens it. */
  const editWords = (o: ManualPicture) => {
    if (o.source.kind !== 'text') return
    stop()
    flushSync(() => {
      setSelected(null)
      setSelectedPic(o.id)
      setPanel(null)
      setWordsBox(wordsBoxOf(o))
      setTypingWords(o.id)
    })
    const el = wordsInput.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }
  /** Done typing his words (Done, a tap anywhere else, the keyboard put
   *  away): kept as typed, and that tap doesn't play the video. Nothing
   *  typed, they go, as words left empty always have. */
  const endWordsEdit = () => {
    lastGesture.current = performance.now()
    const id = typingWords
    setTypingWords(null)
    const o = overlaysRef.current.find((x) => x.id === id)
    if (o?.source.kind === 'text' && !o.source.text.trim()) setSelectedPic((s) => (s === id ? null : s))
  }
  // Each time he is done typing its words, they are kept (saveHeadline) -
  // after the last one has reached the page around.
  const headlineRef = useRef(headline)
  headlineRef.current = headline
  const typedHeadline = useRef(false)
  useEffect(() => {
    if (typedHeadline.current && !editingHeadline) headlineRef.current?.onTextDone?.()
    typedHeadline.current = editingHeadline
  }, [editingHeadline])
  // ...and when the screen closes while he types (Back).
  useEffect(
    () => () => {
      if (typedHeadline.current) headlineRef.current?.onTextDone?.()
    },
    [],
  )
  /** The headline picked from its bar: on the video at the playhead, or -
   *  the playhead past its seconds - the playhead taken to its start, so it
   *  shows where it really is. */
  const goToHeadline = () => {
    setSelected(null)
    setSelectedPic(HEADLINE)
    if (!endSpotRef.current && outputTime(keepRef.current, tRef.current) < headlineSecs) return
    stop()
    const from = keepRef.current[0]?.start ?? 0
    scrollTo(from)
    followTime(from)
    seek(from)
  }
  /** The headline back in its angle's spot, its own size. */
  const headlineBack = () => {
    headlinePlaceRef.current = null
    setHeadlinePlace(null)
    headline?.onPlace(null)
  }

  /** Plays just this stretch, with sound, a moment either side - the way to
   *  hear whether a cut sound was a word. */
  const listenTo = (range: Range) => {
    const v = video.current
    if (!v) return
    stop()
    seeking.current.want = null
    const from = Math.max(0, range.start - 0.4)
    const until = range.end + 0.4
    v.currentTime = from
    v.muted = muteOwn
    // A check is listened to as filmed.
    v.playbackRate = 1
    playingRef.current = true
    setPlaying(true)
    const run = playRun.current
    void v.play().then(
      () => {
        // The phone's player has started: so do the videos and sounds put
        // on - unless another Play has begun since.
        if (playingRef.current && playRun.current === run) clockOn.current = true
      },
      () => stop(),
    )
    const tick = () => {
      const now = v.currentTime
      scrollTo(now)
      followTime(now)
      if (now >= until || v.paused || v.ended) {
        v.pause()
        stop()
        return
      }
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  /** Takes the timeline to a check, so the playhead sits on it. */
  const goTo = (i: number) => {
    const c = checks[i]
    if (!c) return
    stop()
    setFocus(i)
    scrollTo(c.start)
    followTime(c.start)
    seek(c.start)
  }
  // The same every render, so the clips (Track) aren't drawn again for it.
  const goToRef = useRef(goTo)
  goToRef.current = goTo
  const onFlag = useCallback((i: number) => goToRef.current(i), [])
  const onClipTap = useCallback((i: number | null) => {
    setSelectedPic(null)
    setSelected(i)
  }, [])

  const change = (next: Range[]) => {
    record({ keep, overlays: overlaysRef.current })
    setKeep(next)
    setSelected(null)
  }
  /** What was cut between clip `i - 1` and clip `i` put back: the two play
   *  as one again (Undo takes it out again). */
  const bringBackRef = useRef<(i: number) => void>(() => {})
  bringBackRef.current = (i) => {
    const k = keepRef.current
    if (!k[i] || !k[i - 1]) return
    const next = k.map((r) => ({ ...r }))
    next[i - 1].end = k[i].start
    change(joinParts(next))
  }
  const bringBack = useCallback((i: number) => bringBackRef.current(i), [])

  const now = (): Snapshot => ({ keep: keepRef.current, overlays: overlaysRef.current, ends: endStateRef.current })
  /** The clips at the ends as they are to be now: kept for the video at once
   *  (ends.onChange - the questions page's own job.day.clips). */
  const applyEnds = (next: EndState) => {
    if (JSON.stringify(next) === JSON.stringify(endStateRef.current)) return
    endsChanged.current = true
    endStateRef.current = next
    setEndState(next)
    endsRef.current?.onChange(next)
  }
  const restore = (to: Snapshot) => {
    setKeep(to.keep)
    setOverlays(to.overlays)
    if (to.ends) applyEnds(to.ends)
    setSelected(null)
    setSelectedEnd(null)
    // What he had picked, taken away by Undo (it had just been put on): no
    // longer picked. Left picked, the toolbar kept Done and a Delete of
    // nothing, and the captions' arrow stayed away.
    setSelectedPic((s) => (s !== null && s !== HEADLINE && !to.overlays.some((o) => o.id === s) ? null : s))
  }
  // How things stand is taken before they are put back: in the list's
  // updater it was read after (the clips at the ends are put back at once),
  // and Redo brought back what Undo had just put back.
  const undo = () => {
    const previous = past[past.length - 1]
    if (!previous) return
    const current = now()
    setPast((h) => h.slice(0, -1))
    setFuture((f) => [...f, current])
    restore(previous)
  }
  const redo = () => {
    const next = future[future.length - 1]
    if (!next) return
    const current = now()
    setFuture((f) => f.slice(0, -1))
    setPast((h) => [...h, current])
    restore(next)
  }

  /** A video from his phone at one end (his ask, 2026-12-15: "Tapping the
   *  start + adds a video from my phone before the video; the end + adds one
   *  after. Instantly, right from the timeline"): kept as the questions
   *  page's Add keeps it (clips.addClip), picked for this video, and the
   *  playhead on its first frame - it shows at once. */
  const [endAdding, setEndAdding] = useState<ClipPlace | null>(null)
  const addEnd = (place: ClipPlace, files: File[]) => {
    // Told like every pick, or the picker watch takes a clip that arrived
    // fine for one the iPhone never handed over.
    const problem = pickArrived(files)
    const file = files[0]
    const add = endsRef.current?.add
    if (problem || !file || !add) {
      if (problem) setPicNote(problem)
      else pickSaved()
      return
    }
    stop()
    setPicNote(null)
    setEndAdding(place)
    void add(file)
      .then(
        (clip) => {
          if (!open.current) return
          record(now())
          setAddedClips((list) => [...list.filter((c) => c.id !== clip.id), clip])
          setEndFiles((files) => ({ ...files, [clip.id]: file }))
          applyEnds({ ...endStateRef.current, picks: { ...endStateRef.current.picks, [place]: clip.id } })
          setSelected(null)
          setSelectedPic(null)
          setSelectedEnd(null)
          // On its first frame: laid out with it (laidEnds), shown in its view.
          followEnd(place, 0)
          seekEnd(place, 0)
        },
        (error: unknown) => {
          if (open.current) setPicNote(error instanceof Error ? error.message : String(error))
        },
      )
      .finally(() => {
        if (open.current) setEndAdding(null)
        pickSaved()
      })
  }
  /** A video joined on taken off this video: none at that end - "none" over
   *  its angle's, as the questions page's None (Undo puts it back). */
  const removeEnd = (place: ClipPlace) => {
    stop()
    record(now())
    const picks = { ...endStateRef.current.picks }
    const off = offPick(endsRef.current?.angle ?? {}, place)
    if (off) picks[place] = off
    else delete picks[place]
    applyEnds({ ...endStateRef.current, picks })
    setSelectedEnd(null)
  }
  /** A video joined on heard or not, here and in the finished video. */
  const muteEnd = (place: ClipPlace, muted: boolean) => {
    stop()
    record(now())
    applyEnds({ ...endStateRef.current, mute: { ...endStateRef.current.mute, [place]: muted } })
  }
  const onEndTap = useCallback((place: ClipPlace | null) => {
    setSelected(null)
    setSelectedPic(null)
    setSelectedEnd(place)
  }, [])

  /** Plays the kept parts from the playhead, drawn by the Cutter (his ask,
   *  2026-12-07: like TikTok's editor - the picture never stops at a cut, the
   *  timeline moves under the playhead every frame). previewPlayer.ts reads
   *  the recording itself, the next clip ready before it comes; the video
   *  stays on the frame under the playhead until the first frame is drawn
   *  over it, so it starts exactly there. */
  const playDrawn = (p: PreviewPlayer, canvas: HTMLCanvasElement) => {
    const v = video.current
    const from = playableFrom(keepRef.current, tRef.current) ?? keepRef.current[0]?.start ?? 0
    window.clearTimeout(settleSeek.current)
    seeking.current.want = null
    v?.pause()
    // Drawn at the size it is seen, at most a 1080 wide picture.
    const box = canvas.getBoundingClientRect()
    const scale = Math.min(window.devicePixelRatio || 1, 1080 / Math.max(1, box.width))
    const w = Math.max(2, Math.round(box.width * scale))
    const h = Math.max(2, Math.round(box.height * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    // His sound with the phone on silent too, as the video's own did.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) {
      try {
        session.type = 'playback'
      } catch {
        // Not this phone.
      }
    }
    playingRef.current = true
    setPlaying(true)
    const run = ++playRun.current
    const mine = () => playingRef.current && playRun.current === run
    // The videos and sounds put on wait on their frame for the first one.
    clockOn.current = false
    clockFrom.current = null
    overlayRuns.current = new Map()
    drawnKeep.current = keepRef.current
    drawnEnds.current = endStateRef.current
    // The videos joined on that are ready, played with him: the one before
    // (from where the playhead is in it), his kept parts, the one after - as
    // the finished video plays them (playClock.joinedSegments).
    const joined: Partial<Record<ClipPlace, JoinedRange>> = {}
    for (const place of ['before', 'after'] as const) {
      const range = endLengthsRef.current[place === 'before' ? 'lead' : 'tail'] > 0 ? p.joinedRange(place) : null
      if (range) joined[place] = { ...range, muted: endStateRef.current.mute[place] === true }
    }
    const spot = endSpotRef.current
    if (spot) {
      scrollToSpot(spot)
      followEnd(spot.place, spot.local)
    } else {
      scrollTo(from)
      followTime(from)
    }
    p.play(joinedSegments(keepRef.current, spot ? { end: spot } : { raw: from }, joined), canvas, !muteOwn, {
      onStarted: () => {
        if (!mine()) return
        drawnUp.current = true
        canvas.classList.add('on')
        clockFrom.current = tRef.current
      },
      onTime: (raw, seg: PlaySegment) => {
        if (!mine()) return
        if (seg.clip) {
          const at = { place: seg.clip.place, local: raw - seg.clip.origin }
          scrollToSpot(at)
          followEnd(at.place, at.local)
          return
        }
        scrollTo(raw)
        followTime(raw)
      },
      onEnd: () => {
        if (mine()) stop()
      },
      onHold: (held) => {
        // Play's clock waits for a clip: the videos he put on wait with it,
        // on their frame - played on, they ran ahead of his video.
        if (!mine()) return
        clockOn.current = false
        clockFrom.current = held ? null : tRef.current
        followOverlaysHere()
      },
      onFail: (why) => {
        if (why === CLOCK_STOPPED) {
          // The phone stopped the sound's clock under it (playClock.ClockWatch):
          // not this video's fault, never counted towards the phone's player.
          // Play stops, and the clock and the player are made fresh for his
          // next tap - what going Back and into the timeline again did.
          failing.current = true
          if (mine()) stop()
          failing.current = false
          if (preview.current === p) preview.current = null
          window.setTimeout(() => p.close(), 200)
          report({ kind: 'retried', phase: 'play', message: `the Cutter's own Play stopped: ${why} (it said ${p.ctx.state}) - its clock and player made fresh` })
          setClockTry((n) => n + 1)
          return
        }
        const fails = ++drawnFails.current
        failing.current = true
        if (mine()) stop()
        failing.current = false
        // Let go of (once its sound has faded out); opened again, fresh, for
        // the next Play - the phone's player plays this video only after
        // PLAY_FAILS in a row.
        if (preview.current === p) preview.current = null
        window.setTimeout(() => p.close(), 200)
        if (fails >= PLAY_FAILS) {
          report({ kind: 'fallback', phase: 'play', message: `the Cutter's own Play stopped ${fails} times in a row: ${why} - the phone's player for this video` })
          setOwnPlayOff(file)
        } else {
          report({ kind: 'retried', phase: 'play', message: `the Cutter's own Play stopped: ${why} - opened again (${fails} of ${PLAY_FAILS})` })
          setPlayerTry((n) => n + 1)
        }
      },
    })
  }

  /** Plays the kept parts from the playhead, the timeline following along.
   *  At a cut (editPlay.ts) the clip is stopped on its last frame, the player
   *  moved while stopped, and started again on the next clip's first frame:
   *  nothing of what was cut is seen or heard. Asked to jump while playing,
   *  the phone went on playing what was cut until it had found the place. */
  const play = () => {
    const v = video.current
    if (!v) return
    if (playingRef.current) {
      stop()
      return
    }
    // Each video and sound put on played and paused within this tap: the
    // iPhone then lets it play when its moment comes (overlayPlay.unlock).
    for (const el of videoEls.current.values()) unlock(el, unlocked.current)
    for (const el of soundEls.current.values()) unlock(el, unlocked.current)
    const had = preview.current
    if ((had || opening.current) && !ownOff && playCanvas.current) {
      if (!had || !endsReady(had)) {
        // The player still being opened (made fresh as he came back to the
        // app - his report, 2026-12-18), or a video at an end still being
        // read off the phone or opened for Play (just added, or the screen
        // just opened): Play waits for it a moment - started at once, it
        // played on past the video at an end as if it weren't there
        // (2026-12-15, tried), and a tap with no player yet went to the
        // phone's own. The sound is let start in this tap.
        void audio.current?.resume().catch(() => {})
        const token = ++playRun.current
        const since = performance.now()
        const wait = () => {
          if (playRun.current !== token || !open.current || playingRef.current || !playCanvas.current) return
          const p = preview.current
          const late = performance.now() - since > END_WAIT_MS
          // Another player than the one there at the tap: not this tap's.
          if (had && p !== had) return
          if (!p) {
            if (opening.current && !late) window.setTimeout(wait, 50)
            return
          }
          if (endsReady(p) || late) playDrawn(p, playCanvas.current)
          else window.setTimeout(wait, 50)
        }
        window.setTimeout(wait, 50)
        return
      }
      playDrawn(had, playCanvas.current)
      return
    }
    const from = playableFrom(keepRef.current, tRef.current) ?? keepRef.current[0]?.start ?? 0
    // Already showing that frame (he stopped scrolling there): started as it
    // is. Sent there again, the iPhone looked for it from its key frame -
    // on his 4K recordings the picture stood still about 1.5 s, the timeline
    // crawled and then jumped (his screen recording, 2026-12-07).
    window.clearTimeout(settleSeek.current)
    const there = !v.seeking && !seeking.current.busy && !seeking.current.fast && seeking.current.want === null && Math.abs(v.currentTime - from) < 0.02
    seeking.current.want = null
    if (!there) v.currentTime = from
    v.muted = muteOwn
    v.preservesPitch = true
    ;(v as HTMLVideoElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true
    v.playbackRate = speedOf(keepRef.current[partAt(keepRef.current, from)] ?? { start: 0, end: 0 })
    // The phone's player plays only his recording: from a video joined on
    // (the editor opens on the one before), it starts on his video - shown
    // at once, not hidden under the clip's place until its first frame.
    leaveEnd()
    playingRef.current = true
    setPlaying(true)
    const run = ++playRun.current
    const mine = () => playingRef.current && playRun.current === run
    clockOn.current = false
    clockFrom.current = null
    overlayRuns.current = new Map()
    void v.play().then(
      () => {
        // The phone's player has started: so do the videos and sounds put on.
        if (!mine()) return
        clockOn.current = true
        followOverlays(tRef.current)
      },
      () => mine() && stop(),
    )
    // Where the player last said it was, and when (editPlay.playingAt).
    let said = from
    let saidAt = performance.now()
    // A jump being made: the player is stopped, on its way to the next clip.
    let jumping = false
    let atEnd = 0
    // Just started, or just landed on a clip: for a moment the phone may
    // still say the old place, or one a frame before the clip. Taken as "in
    // what was cut", it jumped again - and again: the clip stopped and
    // replayed at the same spot (his report, 2026-12-06).
    const cutNotes: string[] = []
    let holds = 0
    let landing = from
    let landedAt = performance.now()
    // What the timeline shows: only ever forward within a clip.
    let shown = from
    const jump = (to: number | null) => {
      window.clearTimeout(atEnd)
      atEnd = 0
      if (!mine() || jumping) return
      if (to === null) {
        stop()
        return
      }
      const part = partAt(keepRef.current, to)
      const rate = part >= 0 ? speedOf(keepRef.current[part]) : 1
      // The player stands still while it goes to the next clip (up to a
      // second on his 4K takes): the videos and sounds he put on wait with
      // it, on their frame, and go on once it moves again - played on, each
      // cut put them further ahead of his video, past what they correct.
      if (!jumpWhilePlaying) {
        clockOn.current = false
        clockFrom.current = to
      }
      scrollTo(to)
      followTime(to)
      if (jumpWhilePlaying) {
        // A phone that wouldn't start again by itself: as before.
        v.currentTime = to
        if (v.playbackRate !== rate) v.playbackRate = rate
        said = to
        saidAt = performance.now()
        landing = to
        landedAt = saidAt
        shown = to
        return
      }
      jumping = true
      const leftAt = performance.now()
      v.pause()
      let gone = false
      // A player that never says it has arrived is started anyway.
      let late = 0
      const go = (event?: Event) => {
        if (gone) return
        // Maybe another move's answer, or the player still saying the old
        // place: a moment more, then it is started whatever it says.
        if (event && Math.abs(v.currentTime - to) > 0.25) {
          window.clearTimeout(late)
          late = window.setTimeout(() => go(), 70)
          return
        }
        gone = true
        v.removeEventListener('seeked', go)
        window.clearTimeout(late)
        if (!mine()) return
        // How the first cuts went on this phone, once (report.ts): how long
        // each took, whether the player said it had arrived (s) or was
        // started anyway (t), how far it said it was from the clip, and how
        // often it was held on a clip while it settled. Numbers only.
        cutNotes.push(`${Math.round(performance.now() - leftAt)}ms${event ? 's' : 't'} ${(v.currentTime - to).toFixed(2)}`)
        if (cutNotes.length === 4 && !playReported) {
          playReported = true
          report({ kind: 'check', phase: 'play', message: `cuts ${cutNotes.join(', ')}; held ${holds}` })
        }
        if (v.playbackRate !== rate) v.playbackRate = rate
        said = to
        saidAt = performance.now()
        landing = to
        landedAt = saidAt
        shown = to
        jumping = false
        void v.play().catch(() => {
          // Refused: from the next Play on, it jumps while playing as before.
          jumpWhilePlaying = true
          report({ kind: 'check', phase: 'play', message: 'the player would not start again after a cut' })
          if (mine()) stop()
        })
      }
      v.addEventListener('seeked', go)
      late = window.setTimeout(() => go(), 1200)
      v.currentTime = to
    }
    const tick = () => {
      if (!mine()) return
      if (!jumping) {
        const now = v.currentTime
        const stamp = performance.now()
        if (now !== said) {
          said = now
          saidAt = stamp
        }
        const k = keepRef.current
        let part = partAt(k, now)
        const home = partAt(k, landing)
        const ahead = playableFrom(k, now)
        if (part !== home && home >= 0 && stamp - landedAt < LANDING_MS) {
          // Not settled on the clip it was sent to yet: it is there.
          part = home
          holds += 1
          said = landing
          saidAt = stamp
        } else if (part < 0 && ahead !== null && ahead - now < BEFORE_CLIP) {
          // A frame before a clip: that clip.
          part = partAt(k, ahead)
          said = ahead
          saidAt = stamp
        }
        if (part < 0) {
          // In what was cut (he cut while it played): on to the next clip.
          jump(ahead)
        } else {
          // Each clip at its own speed, his voice at its own pitch (the
          // finished video stretches it the same way - timeStretch.ts).
          const rate = speedOf(k[part])
          if (v.playbackRate !== rate) v.playbackRate = rate
          // Never backwards within a clip: the timeline moved in steps when
          // the player's own count came in behind the clock's.
          const at = Math.min(Math.max(playingAt(said, saidAt, stamp, rate), shown >= k[part].start && shown <= k[part].end ? shown : k[part].start), k[part].end)
          shown = at
          const next = afterClip(k, part)
          const end = k[part].end
          const left = clockLeft(k, part, at, rate)
          const over = () => {
            atEnd = 0
            // The clips as they are now: he may have cut meanwhile.
            const first = keepRef.current.find((r) => r.start >= end - 0.001)
            jump(first ? first.start : null)
          }
          if (next !== 'on') {
            if (left <= 0.004) over()
            // The clip's last moments: stopped on the clock, to the
            // millisecond, not on the next frame drawn.
            else if (left < 0.06 && !atEnd) atEnd = window.setTimeout(over, Math.max(0, left * 1000 - 3))
          }
          scrollTo(at)
          followTime(at)
          if (!jumping && mine() && (v.paused || v.ended)) {
            window.clearTimeout(atEnd)
            stop()
            return
          }
        }
      }
      if (mine()) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  if (control) {
    control.current = {
      seek: (to: number) => {
        stop()
        scrollTo(to)
        followTime(to)
        seek(to)
      },
      playFrom: (from: number) => {
        stop()
        // From his own video: out of a video joined on.
        leaveEnd()
        tRef.current = from
        play()
      },
      repaint,
      putBack: (range: Range) => change(putBack(keep, range)),
      subscribe: (listener) => {
        listeners.current.add(listener)
        return () => listeners.current.delete(listener)
      },
    }
  }

  // A finger on the timeline takes over from playback.
  const takeOver = () => {
    if (playingRef.current) stop()
  }
  const takeOverRef = useRef(takeOver)
  takeOverRef.current = takeOver

  /** Drags one end of the selected clip - inward trims it, outward brings
   *  back what was cut there, never past the next clip's footage. */
  const handleDown = useRef<(i: number, edge: 'start' | 'end', down: ReactPointerEvent<HTMLSpanElement>) => void>(() => {})
  handleDown.current = (i, edge, down) => {
    down.preventDefault()
    down.stopPropagation()
    takeOver()
    const handle = down.currentTarget
    handle.setPointerCapture(down.pointerId)
    const before = keepRef.current
    const beforeOverlays = overlaysRef.current
    let last = before
    let drawn = 0
    const x0 = down.clientX
    const at0 = edge === 'start' ? before[i].start : before[i].end
    let fingerX = x0
    const auto = edgeScroll(strip.current, () => slide(fingerX))
    const move = (event: PointerEvent) => {
      fingerX = event.clientX
      auto.at(fingerX)
      slide(fingerX)
    }
    const slide = (clientX: number) => {
      const scale = pxRef.current
      const to = snapTo(at0 + (clientX - x0 + auto.extra()) / scale, edges, SNAP_PX / scale)
      last = trimPart(before, i, edge, to, duration)
      if (!drawn) {
        drawn = requestAnimationFrame(() => {
          drawn = 0
          keepRef.current = last
          setKeep(last)
          // The start's arrow stays under the finger until it lets go.
          setShift(edge === 'start' ? { from: i, px: (last[i].start - before[i].start) * pxRef.current } : null)
        })
      }
      scrub(edge === 'start' ? last[i].start : last[i].end - 0.001)
    }
    const up = () => {
      auto.stop()
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      cancelAnimationFrame(drawn)
      keepRef.current = last
      setKeep(last)
      setShift(null)
      if (last !== before) record({ keep: before, overlays: beforeOverlays })
      // The playhead on the end he moved, as TikTok leaves it.
      const at = edge === 'start' ? last[i].start : Math.max(last[i].start, last[i].end - 0.001)
      requestAnimationFrame(() => {
        scrollTo(at)
        followTime(at)
        seek(at)
      })
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }
  const onHandleDown = useCallback(
    (i: number, edge: 'start' | 'end', down: ReactPointerEvent<HTMLSpanElement>) => handleDown.current(i, edge, down),
    [],
  )

  /** A finger on a bar of the rows: its middle moves it along the video, its
   *  ends change when it comes up and how long it stays. */
  /** When a bar was last let go of after a drag: that letting go isn't a tap. */
  const gripped = useRef(0)
  /** The headline bar's end dragged: it stays up longer or shorter, from the
   *  start up to the video's very end (his ask, 2026-11-16). */
  const gripHeadline = (down: ReactPointerEvent<HTMLElement>) => {
    if (!headline?.onSeconds) return
    down.preventDefault()
    down.stopPropagation()
    takeOver()
    setSelected(null)
    setSelectedPic(HEADLINE)
    const el = down.currentTarget
    el.setPointerCapture?.(down.pointerId)
    const total = keptLength(keepRef.current)
    const from = Math.min(total, headlineSecs)
    const x0 = down.clientX
    let secs = from
    let fingerX = x0
    const auto = edgeScroll(strip.current, () => slide(fingerX))
    const move = (event: PointerEvent) => {
      fingerX = event.clientX
      if (Math.abs(fingerX - x0) < 4 && secs === from) return
      auto.at(fingerX)
      slide(fingerX)
    }
    const slide = (clientX: number) => {
      secs = Math.round(Math.min(total, Math.max(0.5, from + (clientX - x0 + auto.extra()) / pxRef.current)) * 10) / 10
      // Within a tenth of the end: right to the end.
      if (total - secs < 0.15) secs = Math.round(total * 100) / 100
      setHeadlineSecs(secs)
    }
    const up = () => {
      auto.stop()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      if (secs !== from) {
        gripped.current = performance.now()
        headline.onSeconds?.(secs)
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const onGrip = (id: string, grip: BarGrip, down: ReactPointerEvent<HTMLElement>) => {
    if (id === HEADLINE) return gripHeadline(down)
    const o = overlaysRef.current.find((x) => x.id === id)
    if (!o) return
    down.preventDefault()
    down.stopPropagation()
    takeOver()
    setSelected(null)
    setSelectedPic(id)
    const el = down.currentTarget
    el.setPointerCapture?.(down.pointerId)
    const k = keepRef.current
    const total = keptLength(k)
    const before = now()
    const out0 = outputTime(k, o.at)
    const x0 = down.clientX
    let moved = false
    let fingerX = x0
    const auto = edgeScroll(strip.current, () => slide(fingerX))
    const move = (event: PointerEvent) => {
      fingerX = event.clientX
      if (!moved && Math.abs(fingerX - x0) < 4) return
      moved = true
      auto.at(fingerX)
      slide(fingerX)
    }
    const slide = (clientX: number) => {
      const dx = (clientX - x0 + auto.extra()) / pxRef.current
      // Never past the video's end (his ask, 2026-11-16: drag it to the end).
      const longest = Math.max(PICTURE_SECONDS.min, Math.min(longestFor(o), total - (grip === 'end' ? out0 : 0)))
      let out = out0
      let seconds = o.seconds
      if (grip === 'move') out = Math.min(Math.max(0, out0 + dx), Math.max(0, total - 0.1))
      else if (grip === 'end') seconds = Math.min(longest, Math.max(PICTURE_SECONDS.min, o.seconds + dx))
      else {
        out = Math.min(Math.max(0, out0 + dx), out0 + o.seconds - PICTURE_SECONDS.min)
        seconds = Math.min(longest, o.seconds - (out - out0))
      }
      const at = Math.round(sourceAt(k, out) * 100) / 100
      // To the hundredth: where his finger stops, not the nearest tenth.
      const next = { ...o, at, seconds: Math.round(seconds * 100) / 100 }
      setOverlays((list) => list.map((x) => (x.id === id ? next : x)).sort((a, b) => a.at - b.at))
    }
    const up = () => {
      auto.stop()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      if (moved) {
        record(before)
        gripped.current = performance.now()
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  // Pinching the timeline zooms it, around the playhead. Safari says how far
  // the fingers have spread. While the fingers move, the timeline is only
  // stretched (the phone's graphics do it, smooth); when they let go it is
  // laid out again at the new zoom. Laying all of it out on every move was
  // what made zooming lag (2026-11-02).
  useEffect(() => {
    const s = strip.current
    if (!s) return
    let from = pxRef.current
    let wanted = from
    let pinching = false
    const start = (e: Event) => {
      e.preventDefault()
      takeOverRef.current()
      from = pxRef.current
      wanted = from
      pinching = true
      const t = track.current
      if (t) t.style.transformOrigin = `${s.scrollLeft + s.clientWidth / 2}px 0`
    }
    const change = (e: Event) => {
      e.preventDefault()
      if (!pinching) return
      const scale = (e as Event & { scale?: number }).scale ?? 1
      wanted = clampPx(from * scale)
      const t = track.current
      if (t) t.style.transform = `scaleX(${wanted / from})`
    }
    const end = (e: Event) => {
      e.preventDefault()
      if (!pinching) return
      pinching = false
      const t = track.current
      if (t) t.style.transform = ''
      setPx(wanted)
    }
    s.addEventListener('gesturestart', start)
    s.addEventListener('gesturechange', change)
    s.addEventListener('gestureend', end)
    return () => {
      s.removeEventListener('gesturestart', start)
      s.removeEventListener('gesturechange', change)
      s.removeEventListener('gestureend', end)
    }
  }, [])

  // Anywhere else on the editor, a pinch does nothing: the whole page zoomed
  // in when one began off the timeline (iPhone Safari ignores the page's own
  // "no zooming"). Pictures and words on the video take their pinch from the
  // fingers themselves (pointer events), not from this.
  useEffect(() => {
    const block = (e: Event) => e.preventDefault()
    document.addEventListener('gesturestart', block)
    document.addEventListener('gesturechange', block)
    return () => {
      document.removeEventListener('gesturestart', block)
      document.removeEventListener('gesturechange', block)
    }
  }, [])


  // The marks and frames around what is on screen, in steps of half a
  // screen, so they are laid out again only as he moves on - not on every
  // scroll. In seconds of the video, as the timeline shows it.
  const chunk = Math.max(viewWidth / 2 / px, 0.01)
  // While playing, React draws again only where what it draws changes
  // (followTime): these moments, and each stretch of timeline.
  const redrawAt = useMemo(() => redrawMoments(keep, overlays, headline ? headlineSecs : null), [keep, overlays, headline, headlineSecs])
  playFollow.current = { moments: redrawAt, chunk, everyFrame: selectedPic !== null || picking || panel === 'sound' }
  // Playing, the playhead's place; scrolled by hand, where his finger has
  // taken it (which runs ahead of the time shown, set when he stops).
  const around = playing || scrollChunk === null ? Math.floor(posNow / chunk) : scrollChunk
  const marksFrom = Math.max(0, (around - 3) * chunk)
  const marksTo = Math.min(fullLength, (around + 4) * chunk)
  // The rows: the headline, then each thing he put on, where it comes up -
  // after the video joined on before him, as in the finished video (its
  // headline comes up as he comes on: render.ts talkStart).
  const bars: Bar[] = [
    ...(headlineLayout && headline
      ? [{ id: HEADLINE, at: lead, seconds: Math.min(total, headlineSecs), kind: 'headline' as const, label: headline.look.text.trim() || 'Headline', ...(headline.onSeconds ? { endOnly: true } : {}) }]
      : []),
    ...overlays
      .filter((o) => !isSound(o))
      .map((o): Bar => ({
        id: o.id,
        at: lead + outputTime(keep, o.at),
        seconds: o.seconds,
        kind: isText(o) ? 'words' : isVideo(o) ? 'video' : 'picture',
        label: o.source.kind === 'text' ? o.source.text.trim() || 'Aa' : isVideo(o) ? 'Video' : 'Picture',
        ...(urls[o.id] && !isText(o) && !isVideo(o) ? { thumb: urls[o.id] } : {}),
      })),
  ]
  // The sounds in their own lane right under the clips, as TikTok has its
  // "Add sound" there.
  const soundBars = overlays.filter(isSound).map((o): Bar => ({ id: o.id, at: lead + outputTime(keep, o.at), seconds: o.seconds, kind: 'sound', label: `♪ ${o.source.name}` }))
  const soundRows = overlayRows(soundBars).rows
  const rowCount = soundRows + overlayRows(bars).rows
  /** What the video and the rows share on one screen, as laid out
   *  (sharedRoom); null until measured. */
  const [shared, setShared] = useState<number | null>(null)
  /** The rows: on one screen every one always in sight, thinner when there
   *  are many (rowLayout, his report 2026-12-16); anywhere else as they
   *  always were, the page scrolling. */
  const rowsLaid: RowLayout = fits ? rowLayout(rowCount, shared) : { rowH: ROW_H, barH: BAR_H, rowsH: rowCount * ROW_H, thin: false }
  const dock = useRef<HTMLDivElement>(null)
  // Measured while the video takes what the rest of the screen leaves - not
  // while it has a size of its own (typing, the captions' sheet up, full
  // screen): each time the rows change, and each time the video's box does
  // (the phone turned, Safari's bars). The video's room is from its top to
  // the bottom of the part it sits in (it is the last thing there).
  useLayoutEffect(() => {
    if (!fits || full || typing || document.documentElement.classList.contains('caption-sheet-up')) return
    const head = top.current
    const box = frameBox.current
    const page = screen.current
    const foot = dock.current
    if (!head || !box || !page || !foot) return
    const room = sharedRoom(
      head.getBoundingClientRect().bottom - box.getBoundingClientRect().top,
      rowsLaid.rowsH,
      foot.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom,
    )
    if (room !== null) setShared((was) => (was !== null && Math.abs(was - room) <= 1 ? was : room))
  }, [fits, full, typing, rowsLaid.rowsH, frameSize.height])
  /** The Sound picker opened (the Overlay picker closing), or closed. In
   *  the video before, opened on his first moment (offBefore). */
  const openSounds = () => {
    stop()
    setSelected(null)
    setSelectedPic(null)
    if (panel !== 'sound') offBefore()
    if (endSpotRef.current && panel !== 'sound') {
      // A sound starts on his own video, never in a video joined on - the
      // video after keeps this note.
      setPanel(null)
      setPicNote(ON_END_CLIP)
      return
    }
    setPicNote(null)
    togglePanel('sound')
  }
  /** Extra edits: Pop-in and Zooms in the toolbar's row (a picker open
   *  closes). */
  const openExtra = () => {
    setPicNote(null)
    setPanel('extra')
  }
  // The toolbar along the bottom: what can be done to the clip he tapped, to
  // the thing he tapped, Extra edits' switches, or - nothing tapped - what
  // can be put on.
  const clipTapped = selected !== null && selected < keep.length ? selected : null
  /** A video joined on tapped - while it is still there and nothing else is. */
  const endTapped = selectedEnd !== null && clipTapped === null && selectedPic === null && (selectedEnd === 'before' ? beforeEnd : afterEnd) ? selectedEnd : null
  const extraOpen = panel === 'extra' && clipTapped === null && !selectedPic && Boolean(pops || zooms)
  // His words' Style and a sound's Volume: the toolbar's row, behind a Back.
  const styleOpen = panel === 'style' && clipTapped === null && selectedPicture !== null && isText(selectedPicture) && typingWords === null
  const volumeOpen = panel === 'volume' && clipTapped === null && selectedPicture !== null && isSound(selectedPicture)
  const done = () => onDone(keep, withWords(overlays), newFiles.current)
  const checksRef = useRef<HTMLDivElement>(null)
  const toView = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const asking = checks.filter((c) => c.kind !== 'noise').length
  /** What Check N counts: what is worth a look - and on one screen, where its
   *  list is nowhere else, the short noises cut when they are all there is
   *  (a short word heard as a noise is put back from there). */
  const listed = asking > 0 || !fits ? asking : checks.length

  // The panels: under the toolbar on a screen that scrolls; floating over the
  // timeline, above the toolbar, on the edit screen that never scrolls (his
  // ask, 2026-12-15) - one at a time (`panel`).
  const speedsPanel = clipTapped !== null && panel === 'speed' ? (
    <div className="tl-speeds" role="radiogroup" aria-label="This clip's speed">
      {SPEEDS.map((sp) => (
        <button
          key={sp}
          type="button"
          role="radio"
          aria-checked={speedOf(keep[clipTapped]) === sp}
          className={speedOf(keep[clipTapped]) === sp ? 'on' : ''}
          onClick={() => {
            if (speedOf(keep[clipTapped]) === sp) return
            record({ keep, overlays: overlaysRef.current })
            setKeep(withSpeed(keep, clipTapped, sp))
          }}
        >
          {speedLabel(sp)}
        </button>
      ))}
    </div>
  ) : null
  const namingCard = naming && (naming.video ? onNameVideo : onNamePicture) ? (
    <form
      className="pic-name-card"
      onSubmit={(e) => {
        e.preventDefault()
        const words = parseWordList(naming.text)
        if (words.length > 0) (naming.video ? onNameVideo : onNamePicture)?.(naming.id, words)
        setNaming(null)
      }}
    >
      <span className="hint">Saved to this campaign&rsquo;s {naming.video ? 'videos' : 'pictures'}. Name it and it pops up when you say it:</span>
      <div className="pic-name-row">
        <input
          type="text"
          value={naming.text}
          placeholder="e.g. Claude"
          aria-label={naming.video ? 'Video name' : 'Picture name'}
          autoCapitalize="off"
          enterKeyHint="done"
          onChange={(e) => setNaming({ ...naming, text: e.target.value })}
        />
        <button type="submit" className="btn small primary" disabled={!naming.text.trim()}>
          Save
        </button>
        <button type="button" className="btn small" onClick={() => setNaming(null)}>
          Later
        </button>
      </div>
    </form>
  ) : null
  // Nothing he picks on the video opens a box over it or over the timeline
  // (his report, 2026-12-15: the headline's box sat on its bar's end; "we
  // don't need the thing that says 'starts at certain second, ends at certain
  // second,' just the whole video and the delete picture ... so I can
  // actually see the whole preview"): its tools are the toolbar's row and
  // its bar's ends stay free to drag. The headline: Done, Edit, Put back,
  // sized by pinching it on the video.
  /** Up from the video's start to its end, when its own length allows. */
  const canWhole = (o: ManualPicture) => longestFor(o) >= total
  const isWhole = (o: ManualPicture) => {
    const from = outputTime(keep, o.at)
    return from < 0.01 && from + o.seconds >= total - 0.01
  }
  const wholeVideo = (o: ManualPicture) => {
    if (isWhole(o)) return
    updatePicture(o.id, { at: Math.round(sourceAt(keep, 0) * 1000) / 1000, seconds: Math.round(Math.min(longestFor(o), total) * 1000) / 1000 })
  }
  // "at" on the timer's own clock: after the video joined on before him, as
  // the timer and the timeline say it (2026-12-15, tried: they were apart by its length).
  const soundPanel = panel === 'sound' ? <SoundPicker at={formatPrecise(posNow)} onPick={addSound} onClose={() => setPanel(null)} /> : null
  const noteCard = picNote ? (
    <p className="hint warn-text" ref={notePanel}>
      {picNote}
    </p>
  ) : null
  const pickerPanel = picking ? (
    <div className="pic-picker" ref={picPanel}>
      <div className="group-title">Put on at {formatPrecise(posNow)}</div>
      {/* Words first, next to the campaign's own videos and pictures (his
          ask, 2026-12-15: "Overlay offers Words next to pictures and
          videos"); its own on top, not down in the shared bank (his ask,
          2026-12-05). */}
      <div className="pic-grid">
        <button type="button" className="pic-cell pic-words" onClick={addText}>
          <span className="pic-glyph words" aria-hidden>
            Aa
          </span>
          <span>Words</span>
        </button>
        {videoBank
          .filter((v) => v.campaignId)
          .map((v) => (
            <button key={v.id} type="button" className="pic-cell" onClick={() => addOverlay({ kind: 'video', videoId: v.id }, undefined, v.seconds)}>
              {bankUrls[`video:${v.id}`] ? <img alt="" src={bankUrls[`video:${v.id}`]} /> : <span className="pic-glyph">▶</span>}
              <span>{v.name}</span>
            </button>
          ))}
        {bank
          .filter((b) => b.campaignId)
          .map((b) => (
            <button key={b.id} type="button" className="pic-cell" onClick={() => addOverlay({ kind: 'bank', pictureId: b.id })}>
              {bankUrls[b.id] ? <img alt="" src={bankUrls[b.id]} /> : null}
            </button>
          ))}
      </div>
      <button type="button" className="btn wide pic-phone" onClick={() => phonePicker.current?.click()}>
        A photo or video from my phone
      </button>
      <input
        ref={phonePicker}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          const type = file.type || (/\.(mov|mp4|m4v)$/i.test(file.name) ? 'video/mp4' : 'image/png')
          if (type.startsWith('video/')) {
            void lengthOf(file).then((length) => {
              const id = addOverlay({ kind: 'phone', name: file.name, type }, file, length)
              // Kept in the campaign's videos straight away too (his ask,
              // 2026-12-05), then named right here like a picture - and
              // the video on the timeline is that bank video from then
              // on: its file kept with the campaign, never lost with an
              // edit (his report, 2026-12-06: on Edit again it was on the
              // timeline but not on the video).
              void onPhoneVideo?.(file)
                .then((video) => {
                  if (!video) return
                  if (id) setOverlays((list) => list.map((o) => (o.id === id ? { ...o, source: { kind: 'video', videoId: video.id } } : o)))
                  if (video.words.length === 0) setNaming({ id: video.id, text: '', video: true })
                })
                .catch(() => undefined)
            })
          } else {
            addOverlay({ kind: 'phone', name: file.name, type }, file)
            // Kept in the campaign's pictures straight away, then named
            // right here (his ask, 2026-11-28).
            void onPhonePicture?.(file)
              .then((picture) => {
                if (picture && picture.words.length === 0) setNaming({ id: picture.id, text: '' })
              })
              .catch(() => undefined)
          }
        }}
      />
      {bank.some((b) => !b.campaignId) ? (
        <>
          <span className="hint">Or from the picture bank:</span>
          <div className="pic-grid">
            {bank.filter((b) => !b.campaignId).map((b) => (
              <button key={b.id} type="button" className="pic-cell" onClick={() => addOverlay({ kind: 'bank', pictureId: b.id })}>
                {bankUrls[b.id] ? <img alt="" src={bankUrls[b.id]} /> : null}
                <span>{b.words[0] ?? ''}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {videoBank.some((v) => !v.campaignId) ? (
        <>
          <span className="hint">Or from the video bank:</span>
          <div className="pic-grid">
            {videoBank.filter((v) => !v.campaignId).map((v) => (
              <button key={v.id} type="button" className="pic-cell" onClick={() => addOverlay({ kind: 'video', videoId: v.id }, undefined, v.seconds)}>
                {bankUrls[`video:${v.id}`] ? <img alt="" src={bankUrls[`video:${v.id}`]} /> : <span className="pic-glyph">▶</span>}
                <span>{v.name}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {bank.length === 0 && videoBank.length === 0 ? (
        <p className="hint">The banks are empty. Pictures and videos kept in the Bank tab can be picked here too.</p>
      ) : null}
      <button type="button" className="linkbtn" onClick={() => setPanel(null)}>
        Cancel
      </button>
    </div>
  ) : null
  const checksPanel = checks.length > 0 ? (
    <div className="cuts-checks" ref={checksRef}>
      <div className="group-title">
        Check these <span className="bank-count">{listed}</span>
      </div>
      <p className="hint tip">
        Sounds with no words in them that the cutter took out, or left in. Tap one to go there, listen, and put it back if it was you talking.
      </p>
      {checks.map((c, i) => ({ c, i }))
        .filter(({ c }) => c.kind !== 'noise')
        .map(({ c, i }) => (
          <CheckRow
            key={i}
            check={c}
            isCut={partAt(keep, (c.start + c.end) / 2) < 0}
            focused={focus === i}
            onGo={() => goTo(i)}
            onListen={() => listenTo(c)}
            onPutBack={() => change(putBack(keep, { start: c.start, end: c.end }))}
            onCutIt={() => change(cutOut(keep, { start: c.start, end: c.end }))}
          />
        ))}
      {checks.some((c) => c.kind === 'noise') ? (
        <details className="cuts-noises" open={fits && asking === 0}>
          <summary className="linkbtn">Short noises cut ({checks.filter((c) => c.kind === 'noise').length})</summary>
          {checks.map((c, i) => ({ c, i }))
            .filter(({ c }) => c.kind === 'noise')
            .map(({ c, i }) => (
              <CheckRow
                key={i}
                check={c}
                isCut={partAt(keep, (c.start + c.end) / 2) < 0}
                focused={focus === i}
                onGo={() => goTo(i)}
                onListen={() => listenTo(c)}
                onPutBack={() => change(putBack(keep, { start: c.start, end: c.end }))}
                onCutIt={() => change(cutOut(keep, { start: c.start, end: c.end }))}
              />
            ))}
        </details>
      ) : null}
    </div>
  ) : null
  // The caption on the video while it stands still: a band over it, to drag
  // it up or down by itself (the grip stays for moments with no caption).
  const captionUp = captionGrip?.at && !playing && !full && !endSpot && frameSize.height > 0 ? captionGrip.at(t) : null
  const captionBand = captionUp
    ? (() => {
        // About as tall as the caption is drawn (captions.ts), a fingertip at least.
        const fontPx = Math.min(frameSize.width, frameSize.height * (9 / 16)) * 0.088 * captionUp.scale
        const tall = Math.max(44, (captionUp.lines * 1.3 + 0.7) * fontPx) / frameSize.height
        const y = gripY ?? captionUp.y
        return { y, top: y - tall / 2, height: tall }
      })()
    : null
  // A new picture's name is asked in the toolbar's place, not over the
  // timeline (nothing covers the bars of what was just put on).
  const floating = fits ? [noteCard, speedsPanel, soundPanel, pickerPanel, panel === 'checks' ? checksPanel : null].some((p) => p !== null) : false

  return (
    <section
      ref={screen}
      className={`screen cuts tiktok${typing ? ' typing' : ''}${quick ? ' quick' : ''}${full ? ' full' : ''}${fits ? ' fits' : ''}${floating || (fits && extraOpen) ? ' panel-open' : ''}${fits && (selectedPic !== null || endTapped !== null) ? ' picked' : ''}${endSpot ? ' at-end' : ''}${rowsLaid.thin ? ' rows-thin' : ''}`}
      // On one screen the timeline keeps room for three rows of things put
      // on; more, and they all get thinner to fit it (their bars' height,
      // --bar-h), then the timeline takes more of the screen - every row
      // always in sight, nothing sliding up or down (rowLayout).
      style={
        fits
          ? ({
              '--strip-max': `${ROWS_TOP + Math.max(ROWS_SHOWN * ROW_H, rowsLaid.rowsH) + 8}px`,
              ...(rowsLaid.thin ? { '--bar-h': `${rowsLaid.barH}px` } : {}),
            } as CSSProperties)
          : undefined
      }
      aria-label={`Cuts for ${name}`}
    >
      <div className="review-top" ref={top}>
        <div className="review-head">
          <button type="button" className="tl-round" aria-label="Back" onClick={onCancel}>
            <ChevronLeft />
          </button>
          <div className="cuts-head-actions">
            {quick ? (
              <button
                type="button"
                className="icon-btn"
                aria-label="Full screen"
                onClick={() => {
                  setFull(true)
                  if (!playingRef.current) play()
                }}
              >
                <FullIcon />
              </button>
            ) : null}
            {headActions !== undefined ? headActions : onCaptions ? (
              <button type="button" className="btn small" onClick={() => onCaptions(keep, withWords(overlays), newFiles.current)}>
                Captions
              </button>
            ) : null}
            {headActions !== undefined ? null : (
              <button type="button" className="tl-round tl-next" aria-label="Done" onClick={done}>
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M5 12h13M13 6l6 6-6 6" />
                </svg>
              </button>
            )}
          </div>
        </div>
        <div
          className="review-frame"
          ref={frameBox}
          style={{ aspectRatio: String(aspect), '--ar': String(aspect) } as CSSProperties}
          onClick={() => {
            // Typing the headline's words: a tap off them is Done, not Play.
            if (editingHeadline) return endHeadlineEdit()
            // ...and his own words'.
            if (typingWords !== null) return endWordsEdit()
            // The finger that let go of a pinch isn't a tap to play.
            if (performance.now() - lastGesture.current > 400) play()
          }}
          onPointerDown={onFrameDown}
          onPointerMove={onItemMove}
          onPointerUp={onItemUp}
          onPointerCancel={onItemUp}
        >
          {zoneShown || gripY !== null ? <DeadZone /> : null}
          {captionGrip ? (
            <span
              className={`caption-grip${gripY !== null ? ' on' : ''}`}
              role="slider"
              aria-label="Drag to move the captions up or down"
              aria-valuenow={Math.round((gripY ?? captionGrip.y) * 100)}
              style={{ top: `${(gripY ?? captionGrip.y) * 100}%` }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation()
                e.currentTarget.setPointerCapture(e.pointerId)
                setGripY(gripAt(e))
              }}
              onPointerMove={(e) => {
                if (gripY === null) return
                e.stopPropagation()
                const y = gripAt(e)
                setGripY(y)
                captionGrip.onMove(y)
              }}
              onPointerUp={(e) => {
                if (gripY === null) return
                e.stopPropagation()
                lastGesture.current = performance.now()
                captionGrip.onDone(Math.round(gripY * 1000) / 1000)
                setGripY(null)
              }}
              onPointerCancel={() => setGripY(null)}
            >
              <span className="caption-grip-label" aria-hidden="true">↕</span>
            </span>
          ) : null}
          {captionBand && captionGrip ? (
            // The caption itself dragged up or down (his ask, 2026-12-15: "I
            // place captions by dragging them on the video"), like the grip;
            // a tap on it plays, as anywhere on the video.
            <span
              className="caption-hold"
              role="slider"
              aria-label="The captions: drag them up or down"
              aria-valuenow={Math.round(captionBand.y * 100)}
              style={{ top: `${captionBand.top * 100}%`, height: `${captionBand.height * 100}%` }}
              onPointerDown={(e) => {
                e.stopPropagation()
                captionDrag.current = { startY: e.clientY, from: captionBand.y, moved: false }
              }}
              onPointerMove={(e) => {
                const d = captionDrag.current
                const box = frameBox.current
                if (!d || !box) return
                e.stopPropagation()
                if (!d.moved && Math.abs(e.clientY - d.startY) < 6) return
                if (!d.moved) e.currentTarget.setPointerCapture?.(e.pointerId)
                d.moved = true
                const y = captionY(d.from + (e.clientY - d.startY) / box.getBoundingClientRect().height)
                setGripY(y)
                captionGrip.onMove(y)
              }}
              onPointerUp={(e) => {
                const d = captionDrag.current
                captionDrag.current = null
                if (!d?.moved || gripY === null) return
                e.stopPropagation()
                lastGesture.current = performance.now()
                captionGrip.onDone(Math.round(gripY * 1000) / 1000)
                setGripY(null)
              }}
              onPointerCancel={() => {
                captionDrag.current = null
                setGripY(null)
              }}
            />
          ) : null}
          {url ? (
            <video
              ref={video}
              src={url}
              playsInline
              muted
              preload="auto"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight)
                // Freshly loaded, nothing of ours is seeking in it: a seek
                // sent to the copy before (the recording is read again as the
                // edit screen opens - Back, then Next) died with it, and
                // waited for, it left the picture on the first frame under
                // the quick check's caption card (2026-12-16, tried).
                seeking.current.busy = false
                seek(tRef.current)
              }}
              onSeeked={() => {
                seeking.current.busy = false
                pumpSeek()
                // The video is on the frame the drawn Play stopped on - in a
                // video joined on, that one's view shows it (EndView).
                if (!playingRef.current && drawnUp.current && !seeking.current.busy && !endSpotRef.current) hideDrawn()
              }}
            />
          ) : (
            <div className="review-loading hint">
              {missing ? "This video isn't on the phone any more, so there's nothing to cut." : 'Opening the video…'}
            </div>
          )}
          {/* The videos joined on, each over his video while the playhead
              is in it (EndView): its frame under the playhead, filling the
              frame as the finished video fills it - under Play's canvas,
              which draws it while playing. */}
          {(
            [
              ['before', beforeUrl],
              ['after', afterUrl],
            ] as const
          ).map(([place, src]) =>
            src ? (
              <video
                key={place}
                ref={(el) => {
                  if (el) endViews.current.set(place, el)
                  else endViews.current.delete(place)
                }}
                className={`end-view${endSpot?.place === place ? ' on' : ''}`}
                src={src}
                muted
                playsInline
                preload="auto"
                aria-hidden
                onLoadedMetadata={() => {
                  // On the frame under the playhead, or its first.
                  const spot = endSpotRef.current
                  endSeekOf(place).fresh = true
                  seekEnd(place, spot?.place === place ? spot.local : 0)
                }}
                onSeeked={() => {
                  endSeekOf(place).busy = false
                  pumpEnd(place)
                  // On the frame the drawn Play stopped on in it.
                  if (!playingRef.current && drawnUp.current && endSpotRef.current?.place === place && !endSeekOf(place).busy) hideDrawn()
                }}
              />
            ) : null,
          )}
          <canvas ref={playCanvas} className="play-canvas" aria-hidden />
          {/* What is up (or picked), and every video he put on all along -
              hidden until its moment, its first frame ready, so it starts at
              once (overlayPlay.ts): made only at its moment, it stood still
              up to a second while it loaded. Always in the same order, so a
              playing video is never moved (moving it stops it). */}
          {overlays.filter((o) => !isText(o) && !isSound(o) && (isVideo(o) || shown.includes(o))).map((o) => {
            const up = shown.includes(o)
            const box = boxes[o.id] ?? previewBoxes([{ ...o, aspect: picAspect[o.id] ?? 16 / 9 }], aspect)[o.id]
            if (!urls[o.id] || !box) return null
            const place = { left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }
            const style: CSSProperties = up ? place : { ...place, visibility: 'hidden', pointerEvents: 'none' }
            const className = `cuts-pic-preview${o.id === selectedPic ? ' editing' : ''}`
            const hold = {
              onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
              onPointerDown: (e: ReactPointerEvent) => onItemDown(o.id, e),
              onPointerMove: onItemMove,
              onPointerUp: onItemUp,
              onPointerCancel: onItemUp,
            }
            return isVideo(o) ? (
              <video
                key={o.id}
                ref={(el) => {
                  if (el) videoEls.current.set(o.id, el)
                  else videoEls.current.delete(o.id)
                }}
                className={`${className} cuts-video-preview`}
                src={urls[o.id]}
                playsInline
                muted={!o.withSound}
                preload="auto"
                style={style}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  if (v.videoWidth && v.videoHeight) {
                    const ratio = v.videoWidth / v.videoHeight
                    setPicAspect((a) => (a[o.id] === ratio ? a : { ...a, [o.id]: ratio }))
                  }
                  // Its frame for where the playhead is, at once (the iPhone
                  // shows nothing on a video it hasn't moved to yet).
                  const local = outT - outputTime(keep, o.at)
                  v.currentTime = Math.max(0, Math.min(local, o.seconds - 0.05, (v.duration || o.seconds) - 0.05))
                }}
                onError={(e) => {
                  // A video put on that this phone can't play: said once a page.
                  if (overlayFailedReported) return
                  overlayFailedReported = true
                  const error = e.currentTarget.error
                  report({ kind: 'fallback', phase: 'overlay play', message: `a video put on can't be played on this phone: ${error ? `error ${error.code}${error.message ? ` ${error.message}` : ''}` : 'no reason given'}` })
                }}
                {...hold}
              />
            ) : (
              <img
                key={o.id}
                className={className}
                alt=""
                src={urls[o.id]}
                draggable={false}
                style={style}
                onLoad={(e) => {
                  const img = e.currentTarget
                  if (img.naturalWidth && img.naturalHeight) {
                    const ratio = img.naturalWidth / img.naturalHeight
                    setPicAspect((a) => (a[o.id] === ratio ? a : { ...a, [o.id]: ratio }))
                  }
                }}
                {...hold}
              />
            )
          })}
          <canvas ref={overCanvas} aria-hidden />
          {holds.map(({ id, box }) => (
            <div
              key={id}
              role="button"
              aria-label={id === HEADLINE ? 'The headline: drag to move it' : 'Your words: drag to move them'}
              className={`cuts-text-hold${id === selectedPic ? ' editing' : ''}`}
              style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }}
              onClick={(e) => {
                e.stopPropagation()
                // The headline tapped again, not dragged: its Edit.
                if (id === HEADLINE && headlineTap.current) {
                  headlineTap.current = false
                  editHeadline()
                } else if (id !== HEADLINE && wordsTap.current) {
                  // His words the same.
                  wordsTap.current = false
                  const o = overlaysRef.current.find((x) => x.id === id)
                  if (o) editWords(o)
                }
              }}
              onPointerDown={(e) => onItemDown(id, e)}
              onPointerMove={onItemMove}
              onPointerUp={onItemUp}
              onPointerCancel={onItemUp}
            />
          ))}
          {editingHeadline && editBox && headline?.onText ? (
            <HeadlineTyping inputRef={headlineInput} value={headline.look.text} box={editBox} frame={frameBox} onChange={headline.onText} onDone={endHeadlineEdit} />
          ) : null}
          {typedWords && wordsBox ? (
            <HeadlineTyping
              inputRef={wordsInput}
              value={typedWords.text}
              box={wordsBox}
              frame={frameBox}
              onChange={(text) => setWords(typedWords.id, { text })}
              onDone={endWordsEdit}
              placeholder="Type your words"
              label="Your words"
            />
          ) : null}
          {guides.x ? <span className="cuts-guide v" aria-hidden /> : null}
          {guides.y ? <span className="cuts-guide h" aria-hidden /> : null}
          {full ? (
            <button
              type="button"
              className="cuts-full-close"
              aria-label="Close full screen"
              onClick={(e) => {
                e.stopPropagation()
                stop()
                setFull(false)
              }}
            >
              ✕
            </button>
          ) : null}
          {inPart < 0 ? <span className="cuts-out">Cut out</span> : null}
          {url ? (
            <span className={`review-playing${playing ? ' is-playing' : ''}`} aria-hidden>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </span>
          ) : null}
        </div>
      </div>

      <div className="tl-bar-row">
        {/* Its text written here only (below, and while he scrolls): text
            React drew, once replaced by a scroll's, was never updated again -
            the time stood still while it played (his recording, 2026-12-07). */}
        <span className="review-count cuts-timer" ref={timer} />
        <button type="button" className="tl-play" aria-label={playing ? 'Pause' : 'Play'} onClick={play}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <span className="tl-bar-tools">
          <button type="button" className="icon-btn" aria-label="Undo" disabled={past.length === 0} onClick={undo}>
            <UndoIcon />
          </button>
          <button type="button" className="icon-btn" aria-label="Redo" disabled={future.length === 0} onClick={redo}>
            <RedoIcon />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Full screen"
            onClick={() => {
              setFull(true)
              if (!playingRef.current) play()
            }}
          >
            <FullIcon />
          </button>
        </span>
      </div>

      <div className="cuts-strip-wrap">
        <div className="cuts-strip" ref={strip} onScroll={onScroll} onTouchStart={takeOver} onWheel={takeOver}>
          <div className="cuts-track" ref={track}>
            <div
              className="cuts-ruler"
              ref={ruler}
              style={{ width: Math.max(1, fullLength * px), height: ROWS_TOP + rowsLaid.rowsH + 8 }}
              onClick={() => {
                setSelected(null)
                setSelectedPic(null)
                setSelectedEnd(null)
              }}
            >
              <Marks px={px} from={marksFrom} to={marksTo} />
              {/* The videos joined on, each a clip of its own at its end; a
                  white + at an end with none (his ask, 2026-12-15) - clear
                  of the trim arrow of his clip beside it, tapped or not. */}
              {beforeEnd ? (
                <EndTile
                  place="before"
                  file={beforeFile}
                  seconds={lead}
                  at={0}
                  px={px}
                  from={marksFrom}
                  to={marksTo}
                  muted={endState.mute.before === true}
                  selected={endTapped === 'before'}
                  paused={playing}
                  onSelect={onEndTap}
                />
              ) : endsOn ? (
                <EndAdd place="before" left={-(clipTapped === 0 ? END_GAP_PICKED : END_GAP) - END_ADD} busy={endAdding === 'before'} onFiles={(files) => addEnd('before', files)} />
              ) : null}
              {afterEnd ? (
                <EndTile
                  place="after"
                  file={afterFile}
                  seconds={tail}
                  // His clips slide with the finger while a start is trimmed
                  // (shift): the clip after him goes with them, never under them.
                  at={lead + total + (shift ? shift.px / px : 0)}
                  px={px}
                  from={marksFrom}
                  to={marksTo}
                  muted={endState.mute.after === true}
                  selected={endTapped === 'after'}
                  paused={playing}
                  onSelect={onEndTap}
                />
              ) : endsOn ? (
                <EndAdd
                  place="after"
                  // ...and the + after with them: under his last clip and its
                  // arrows while its start was dragged (2026-12-15, tried).
                  left={(lead + total) * px + (shift ? shift.px : 0) + (clipTapped === keep.length - 1 ? END_GAP_PICKED : END_GAP)}
                  busy={endAdding === 'after'}
                  onFiles={(files) => addEnd('after', files)}
                />
              ) : null}
              <Track
                keep={keep}
                px={px}
                lead={lead}
                selected={clipTapped}
                checks={checks}
                strip={film}
                shift={shift}
                from={marksFrom}
                to={marksTo}
                focus={focus}
                onFlag={onFlag}
                onSelect={onClipTap}
                onHandleDown={onHandleDown}
                onBringBack={bringBack}
              />
              <Bars
                bars={soundBars}
                px={px}
                top={ROWS_TOP}
                rowH={rowsLaid.rowH}
                selected={selectedPic}
                onSelect={(id) => {
                  if (performance.now() - gripped.current < 400) return
                  const o = overlays.find((x) => x.id === id)
                  if (o) pickPicture(o)
                }}
                onGrip={onGrip}
              />
              {soundBars.length === 0 && !cutsOnly ? (
                <button
                  type="button"
                  className="tl-add-sound"
                  style={{ top: ROWS_TOP, left: lead * px }}
                  onClick={(e) => {
                    e.stopPropagation()
                    openSounds()
                  }}
                >
                  ♪ Add sound
                </button>
              ) : null}
              <Bars
                bars={bars}
                px={px}
                top={ROWS_TOP + soundRows * rowsLaid.rowH}
                rowH={rowsLaid.rowH}
                selected={selectedPic}
                onSelect={(id) => {
                  if (performance.now() - gripped.current < 400) return
                  const o = overlays.find((x) => x.id === id)
                  if (id === HEADLINE) goToHeadline()
                  else if (o) pickPicture(o)
                }}
                onGrip={onGrip}
              />
            </div>
          </div>
        </div>
        {/* With a clip tapped and the playhead on it, the line is where Split
            cuts: drawn as the cut, with scissors (his ask, 2026-11-30: "make
            the split more visible"). */}
        <span className={`cuts-playhead${clipTapped !== null && onPart === clipTapped ? ' split-here' : ''}`} aria-hidden>
          {clipTapped !== null && onPart === clipTapped ? (
            <span className="split-mark">
              <svg viewBox="0 0 24 24">
                <circle cx="6" cy="18" r="2.5" />
                <circle cx="6" cy="6" r="2.5" />
                <path d="M8 7.5 20 17M8 16.5 20 7" />
              </svg>
            </span>
          ) : null}
        </span>
      </div>

      {fits ? null : speedsPanel}
      {fits ? null : namingCard}
      {/* The toolbar, and on one screen the panel floating over the timeline
          just above it. */}
      <div className="tl-dock" ref={dock}>
        {floating ? (
          <FloatPanel>
            {noteCard}
            {speedsPanel}
            {soundPanel}
            {pickerPanel}
            {panel === 'checks' ? (
              <>
                {noiseNote ? <p className="hint warn-text">{noiseNote}</p> : null}
                {checksPanel}
              </>
            ) : null}
          </FloatPanel>
        ) : null}
        <nav
          className="tl-tools"
          aria-label={
            fits && namingCard
              ? 'Name it'
              : clipTapped !== null
                ? 'This clip'
                : endTapped !== null
                  ? endTapped === 'before'
                    ? 'Video before'
                    : 'Video after'
                  : styleOpen
                    ? 'Style'
                    : volumeOpen
                      ? 'Volume'
                      : selectedPic
                        ? 'What you tapped'
                        : extraOpen
                          ? 'Extra edits'
                          : 'Add to the video'
          }
        >
          {fits && namingCard ? (
            // A new picture's or video's name, asked in this row - over
            // nothing (his report, 2026-12-15); typing it, just above the
            // keyboard. Save or Later brings the tools back.
            <FloatPanel inRow>{namingCard}</FloatPanel>
          ) : clipTapped !== null ? (
            <>
              <ToolButton label="Back" onClick={() => setSelected(null)} icon={<path d="M15 5l-7 7 7 7" />} />
              <ToolButton
                label="Split"
                // At the playhead, which has to be on the clip he tapped - lit
                // up when it is, so the cut is plain to see.
                active={onPart === clipTapped}
                disabled={onPart !== clipTapped}
                onClick={() => change(splitAt(keep, tRef.current))}
                icon={
                  <>
                    <circle cx="6" cy="18" r="2.5" />
                    <circle cx="6" cy="6" r="2.5" />
                    <path d="M8 7.5 20 17M8 16.5 20 7" />
                  </>
                }
              />
              <ToolButton
                label="Delete"
                disabled={keep.length === 1}
                onClick={() => change(keep.filter((_, k) => k !== clipTapped))}
                icon={<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />}
              />
              {/* His pick with Split and Delete (2026-11-10): the clip faster or
                  slower - its picture, his voice (its pitch kept) and all that
                  is timed in it (cuts.Part). */}
              <ToolButton
                label="Speed"
                active={panel === 'speed'}
                onClick={() => togglePanel('speed')}
                icon={
                  <>
                    <path d="M4 15a8 8 0 1 1 16 0" />
                    <path d="M12 15l4-5" />
                  </>
                }
              />
            </>
          ) : endTapped !== null ? (
            // A video joined on (his ask, 2026-12-15: "It can be removed like
            // anything else on the timeline"): its sound, and Delete - Undo
            // puts it back.
            <>
              <ToolButton label="Done" onClick={() => setSelectedEnd(null)} icon={<path d="M5 12l5 5 9-10" />} />
              <ToolButton
                label={endState.mute[endTapped] ? 'Muted' : 'Sound on'}
                active={!endState.mute[endTapped]}
                onClick={() => muteEnd(endTapped, !endState.mute[endTapped])}
                icon={
                  endState.mute[endTapped] ? (
                    <path d="M4 10v4h4l5 4V6L8 10H4zM16 9l6 6M22 9l-6 6" />
                  ) : (
                    <path d="M4 10v4h4l5 4V6L8 10H4zM16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" />
                  )
                }
              />
              <ToolButton label="Delete" onClick={() => removeEnd(endTapped)} icon={<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />} />
            </>
          ) : styleOpen && selectedPicture?.source.kind === 'text' ? (
            // His words' look: the toolbar's own row behind a Back, like Extra
            // edits - nothing over the video or the timeline.
            <>
              <ToolButton label="Back" onClick={() => setPanel(null)} icon={<path d="M15 5l-7 7 7 7" />} />
              {HEADLINE_STYLES.map((look) => (
                <ToolButton
                  key={look.value}
                  label={look.label}
                  active={selectedPicture.source.style === look.value}
                  onClick={() => {
                    if (selectedPicture.source.kind !== 'text' || selectedPicture.source.style === look.value) return
                    // A step of its own: Undo puts the look back - it used to
                    // take the words away, all he had typed with them.
                    record(now())
                    setWords(selectedPicture.id, { style: look.value })
                  }}
                  icon={STYLE_ICONS[look.value]}
                />
              ))}
            </>
          ) : volumeOpen && selectedPicture?.source.kind === 'sound' ? (
            // A sound's volume: a slider in the toolbar's own row, behind a Back.
            <>
              <ToolButton label="Back" onClick={() => setPanel(null)} icon={<path d="M15 5l-7 7 7 7" />} />
              <label className="tl-volume">
                <input
                  type="range"
                  min={SOUND_DB.min}
                  max={SOUND_DB.max}
                  step={1}
                  value={selectedPicture.source.volumeDb}
                  aria-label="How loud the sound is"
                  onChange={(e) => {
                    const volumeDb = Number(e.target.value)
                    const source = selectedPicture.source
                    if (source.kind === 'sound') updatePicture(selectedPicture.id, { source: { ...source, volumeDb } })
                  }}
                />
                <output>
                  {selectedPicture.source.volumeDb > 0 ? '+' : ''}
                  {selectedPicture.source.volumeDb} dB
                </output>
              </label>
            </>
          ) : selectedPic ? (
            <>
              <ToolButton label="Done" onClick={() => setSelectedPic(null)} icon={<path d="M5 12l5 5 9-10" />} />
              {selectedPic === HEADLINE ? (
                editingHeadline ? null : (
                  <>
                    {/* Its words typed right on the video (his ask, 2026-12-15);
                        while he types, Done is the way out. */}
                    {headline?.onText ? <ToolButton label="Edit" onClick={editHeadline} icon={PENCIL} /> : null}
                    {/* Moved or sized on the video: back in its angle's spot, its
                        own size - here, so nothing opens over the timeline. */}
                    {headlinePlace ? <ToolButton label="Put back" onClick={headlineBack} icon={<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4.5V9h4.5" />} /> : null}
                  </>
                )
              ) : typingWords !== null ? null : (
                // What he put on: only what he needs, in this row (his report,
                // 2026-12-15: "just the whole video and the delete picture").
                <>
                  {selectedPicture?.source.kind === 'text' ? (
                    <>
                      <ToolButton label="Edit" onClick={() => editWords(selectedPicture)} icon={PENCIL} />
                      <ToolButton
                        label="Style"
                        onClick={() => setPanel('style')}
                        icon={
                          <>
                            <path d="M4 19 10 5l6 14M6.6 14h6.8" />
                            <circle cx="19" cy="7" r="2" />
                          </>
                        }
                      />
                    </>
                  ) : null}
                  {selectedPicture && isVideo(selectedPicture) ? (
                    // Its own sound on or off (his ask, 2026-12-05: muted unless
                    // he turns it on).
                    <ToolButton
                      label={selectedPicture.withSound ? 'Sound on' : 'Muted'}
                      active={selectedPicture.withSound === true}
                      onClick={() => updatePicture(selectedPicture.id, { withSound: selectedPicture.withSound ? undefined : true })}
                      icon={
                        selectedPicture.withSound ? (
                          <path d="M4 10v4h4l5 4V6L8 10H4zM16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" />
                        ) : (
                          <path d="M4 10v4h4l5 4V6L8 10H4zM16 9l6 6M22 9l-6 6" />
                        )
                      }
                    />
                  ) : null}
                  {selectedPicture?.source.kind === 'sound' ? (
                    <ToolButton label="Volume" onClick={() => setPanel('volume')} icon={<path d="M4 10v4h4l5 4V6L8 10H4zM16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" />} />
                  ) : null}
                  {selectedPicture && canWhole(selectedPicture) ? (
                    // Up the whole video, start to end; lit when it already is.
                    <ToolButton
                      label="Whole video"
                      active={isWhole(selectedPicture)}
                      onClick={() => wholeVideo(selectedPicture)}
                      icon={<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />}
                    />
                  ) : null}
                  <ToolButton label="Delete" onClick={() => removePicture(selectedPic)} icon={<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />} />
                </>
              )}
            </>
          ) : cutsOnly ? (
            <p className="hint tl-cuts-only">Tap a part, then drag its arrows to make it longer or shorter. The arrow at the top makes the clip again.</p>
          ) : extraOpen ? (
            // Extra edits: its switches in the toolbar's own row, behind a Back
            // (his ask, 2026-12-15) - no panel pushing the screen.
            <>
              <ToolButton label="Back" onClick={() => setPanel(null)} icon={<path d="M15 5l-7 7 7 7" />} />
              {pops ? (
                <ToolButton
                  label={pops.on ? 'Pop-in on' : 'Pop-in off'}
                  active={pops.on}
                  onClick={() => pops.onChange(!pops.on)}
                  icon={
                    <>
                      <rect x="5" y="5" width="14" height="14" rx="2" />
                      {pops.on ? <path d="M2 9V2h7M22 15v7h-7" /> : <path d="M4 4l16 16" />}
                    </>
                  }
                />
              ) : null}
              {zooms ? (
                <ToolButton
                  label={zooms.on ? 'Zooms on' : 'Zooms off'}
                  active={zooms.on}
                  onClick={() => zooms.onChange(!zooms.on)}
                  icon={
                    <>
                      <circle cx="10.5" cy="10.5" r="6" />
                      <path d="M15 15l5 5" />
                      {zooms.on ? <path d="M8 10.5h5M10.5 8v5" /> : <path d="M5 5l15 15" />}
                    </>
                  }
                />
              ) : null}
            </>
          ) : (
            <>
              {/* His words on the video are in Overlay (Words), the captions
                  behind the up arrow, the headline tapped on the video or its
                  bar (his ask, 2026-12-15: a simpler toolbar). */}
              <ToolButton
                label="Overlay"
                active={picking}
                onClick={togglePicker}
                icon={
                  <>
                    <rect x="4" y="4" width="12" height="12" rx="2" />
                    <path d="M20 9v9a2 2 0 0 1-2 2H9" />
                  </>
                }
              />
              <ToolButton
                label="Sound"
                active={panel === 'sound'}
                onClick={openSounds}
                icon={
                  <>
                    <path d="M9 18V6l10-2v12" />
                    <circle cx="6.5" cy="18" r="2.5" />
                    <circle cx="16.5" cy="16" r="2.5" />
                  </>
                }
              />
              {pops || zooms ? (
                <ToolButton
                  label="Extra edits"
                  onClick={openExtra}
                  icon={
                    <>
                      <path d="M4 20 15 9" />
                      <path d="M17 3v4M15 5h4M19.5 10v3M18 11.5h3M9 3v2M8 4h2" />
                    </>
                  }
                />
              ) : null}
              {listed > 0 ? (
                <ToolButton
                  label={`Check ${listed}`}
                  // On one screen its list floats over the timeline.
                  active={fits && panel === 'checks'}
                  onClick={fits ? () => togglePanel('checks') : () => toView(checksRef.current)}
                  icon={
                    <>
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v6M12 16.5v.5" />
                    </>
                  }
                />
              ) : null}
              {fits && approve ? (
                // Approve in the toolbar's row, at its right (his ask, 2026-12-15).
                // Not while a video from the + is still being kept: approved
                // then, the video was made without it (2026-12-15, tried).
                <button type="button" className="btn primary tl-approve" disabled={endAdding !== null} onClick={approve.onApprove}>
                  {approve.label}
                </button>
              ) : null}
            </>
          )}
        </nav>
      </div>

      {fits ? null : soundPanel}
      {overlays.filter(isSound).map((o) =>
        urls[o.id] ? (
          <audio
            key={o.id}
            ref={(el) => {
              if (el) soundEls.current.set(o.id, el)
              else soundEls.current.delete(o.id)
            }}
            src={urls[o.id]}
            preload="auto"
            hidden
          />
        ) : null,
      )}
      {fits ? null : noteCard}
      {fits ? null : pickerPanel}

      {below ? <div className={fits ? 'cuts-below' : undefined}>{below}</div> : null}

      {fits ? null : (
        <>
          <p className="hint cuts-hint tip">
            Slide the timeline to move through the video, pinch it to zoom. Tap a clip, then drag its arrows: inward to trim, outward to bring back what was cut.
          </p>
          {noiseNote ? <p className="hint warn-text">{noiseNote}</p> : null}
          {checksPanel}
        </>
      )}
    </section>
  )
}
