// The edit screen's Play, drawn by the Cutter itself (his ask, 2026-12-07:
// "like TikTok's editor ... the picture plays without stopping at cuts").
// His recording is read straight from the file: each clip's frames are
// decoded ahead and drawn on a canvas over the video, the same way the
// finished video draws them (render.ts `sample.draw`: rotation, colour), and
// his sound is laid clip after clip on one audio clock - each piece placed to
// the sample, a cut faded over 4 ms so it never clicks, nothing of what was
// cut heard. The next clip is decoded while this one plays, so a cut costs
// nothing: the phone's player, asked to jump, stood still about a second at
// every cut on his 4K recordings (his reports, 2026-12-06).
//
// The clock is the audio's: the picture, the timeline, the captions and what
// he put on all follow it - the picture on the screen's own time locked to
// it (playClock.FrameClock), so every frame stays up as long. When a clip
// isn't decoded in time (a very short clip on a slow phone) the clock is
// held - the picture waits on its frame, never runs ahead of the sound. A
// clip whose decoder gives up is decoded once more; anything this phone still
// can't do is said (onFail), and the edit screen opens Play again or goes
// back to the phone's own player (CutsEditor).
//
// The videos joined on before and after him (clips.ts - his ask, 2026-12-15:
// the added video "plays in the preview") play on the same clock, each read
// from its own file (join): whole, filling the frame as the finished video
// fills it (reaction.cover), heard unless muted.

import { ALL_FORMATS, AudioBufferSink, BlobSource, Input, VideoSampleSink, type InputAudioTrack, type InputVideoTrack, type VideoSample } from 'mediabunny'

import { openClip } from './clipParts'
import type { ClipPlace } from './clips'
import { CLOCK_STOPPED, ClockWatch, FrameClock, momentAt, playLength, soundPieces, type PlaySegment, type SoundPiece } from './playClock'
import { cover } from './reaction'
import type { StretchReply, StretchRequest } from './stretch.worker'
import { stretch } from './timeStretch'

/** How far ahead of the clock clips are decoded and sound is laid. */
const AHEAD_SEC = 2.5
/** Clips decoded at once, at most: the one playing and those coming. */
const MOST_FEEDS = 3
/** Frames decoded ahead in each clip. */
const FRAMES_AHEAD = 3
/** A cut's fade, so it never clicks. */
const FADE_SEC = 0.004
/** How long Stop takes to fade his sound out: short enough to feel instant,
 *  long enough that the speaker never clicks. */
const SILENCE_SEC = 0.03
/** The clock waits when a piece's sound isn't read this long before it plays. */
const LAY_BEFORE_SEC = 0.12
/** How many frames' drawing times are kept for the report. */
const MOST_TIMES = 3000
/** A piece's stretch not back from the worker in this long is done on the
 *  page, and so is every one after it: a worker that stopped answering never
 *  holds Play. */
const STRETCH_WAIT_MS = 2500

/** His voice at a clip's speed (timeStretch.stretch, as the finished video
 *  has it), worked out in a worker of its own (stretch.worker.ts): on the
 *  page each piece took 35-260 ms, a moment the picture stood still: at 1.5x
 *  up to 0.7 s at once, and the clock held up to 1 s, in 7 s of Play
 *  (2026-12-15). Where no worker starts, or it fails or stops answering, on
 *  the page as before. */
export class Stretcher {
  private worker: Worker | null = null
  private off = false
  private closed = false
  private count = 0
  private readonly waiting = new Map<number, (planes: Float32Array[] | null) => void>()
  private readonly make: () => Worker

  constructor(make: () => Worker = () => new Worker(new URL('./stretch.worker.ts', import.meta.url), { type: 'module' })) {
    this.make = make
  }

  /** `planes` played `speed` times as fast, their pitch kept. */
  async stretch(planes: Float32Array[], rate: number, speed: number): Promise<Float32Array[]> {
    const worker = this.ready()
    if (worker) {
      const id = ++this.count
      const done = await new Promise<Float32Array[] | null>((resolve) => {
        const late = setTimeout(() => this.giveUp(), STRETCH_WAIT_MS)
        this.waiting.set(id, (out) => {
          clearTimeout(late)
          resolve(out)
        })
        try {
          // Copied, not handed over: the page still has them if the worker fails.
          worker.postMessage({ id, planes, rate, speed } satisfies StretchRequest)
        } catch {
          this.answer(id, null)
        }
      })
      if (done) return done
    }
    // Let go of meanwhile (the screen closed): no longer heard.
    if (this.closed) return planes
    return stretch(planes, rate, speed)
  }

  /** Started ahead of the first piece that needs it (Play with a clip at
   *  another speed), so loading it isn't waited for. */
  warm(): void {
    this.ready()
  }

  private ready(): Worker | null {
    if (this.off) return null
    if (this.worker) return this.worker
    if (typeof Worker === 'undefined') {
      this.off = true
      return null
    }
    try {
      const worker = this.make()
      worker.onmessage = (event: MessageEvent<StretchReply>) => {
        const reply = event.data
        this.answer(reply.id, 'planes' in reply ? reply.planes : null)
      }
      worker.onerror = () => this.giveUp()
      worker.onmessageerror = () => this.giveUp()
      this.worker = worker
      return worker
    } catch {
      this.off = true
      return null
    }
  }

  private answer(id: number, planes: Float32Array[] | null): void {
    const done = this.waiting.get(id)
    if (!done) return
    this.waiting.delete(id)
    done(planes)
  }

  /** No more worker: what it had is done on the page, and all after it. */
  private giveUp(): void {
    this.off = true
    this.worker?.terminate()
    this.worker = null
    for (const id of this.waiting.keys()) this.answer(id, null)
  }

  close(): void {
    this.closed = true
    this.giveUp()
  }
}

/** How a Play went, for the reports of a page's first Plays (report.ts) - so
 *  his phone says what still stutters, and where. */
export interface PlayNumbers {
  /** From the tap to the first frame drawn. */
  firstMs: number
  /** Times the clock was held for a clip not decoded yet, and how long in all. */
  holds: number
  heldMs: number
  /** Frames drawn, and the longest time between two - the start counted:
   *  the clock moves only 20 ms and the sound's latency after the first. */
  drawn: number
  longestGapMs: number
  /** Pieces of his sound read too late to be heard (should stay 0). */
  soundLate: number
  /** From the clock's first move to the stop, by the screen's clock (ms). */
  movingMs: number
  /** Once it moved: frames drawn, and frames of the clips let go unseen
   *  (the clock past them before they were drawn). */
  movingDrawn: number
  skipped: number
  /** Once it moved: times a frame stayed up over 50 ms and over 100 ms, and
   *  the longest - by the screen's own timestamps, to the ms (a frame up 3
   *  refreshes at 60 Hz, 50 ms, is not one). */
  over50: number
  over100: number
  longestMovingMs: number
  /** How long drawing each frame on the canvas took (ms). */
  drawMs: number[]
  /** How far the sound's clock moved between two refreshes, in whole ms, and
   *  how often: the phone's own steps. */
  clockSteps: Record<number, number>
  /** The sound's latency the phone says (ms). */
  outputLatencyMs: number
  baseLatencyMs: number
  /** Clips played, and how many at another speed than 1x. */
  clips: number
  clipsNot1x: number
  /** Clips decoded again after their decoder gave up. */
  retries: number
  /** The recording's picture and the canvas it is drawn on (px). */
  source: string
  canvas: string
}

/** The middle of `xs`, or 0. */
function middle(xs: readonly number[]): number {
  if (xs.length === 0) return 0
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

/** One Play's numbers as the report's line - `play` is which Play of the
 *  page it was. Its start reads as the older reports did. */
export function playLine(n: PlayNumbers, play: number): string {
  const round = (x: number) => Math.round(x)
  const tenth = (x: number) => Math.round(x * 10) / 10
  const steps = Object.entries(n.clockSteps)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([ms, count]) => `${ms}ms:${count}`)
    .join(' ')
  return [
    `drawn ${play}`,
    `first frame ${round(n.firstMs)}ms`,
    `held ${n.holds}x ${round(n.heldMs)}ms`,
    `${n.drawn} frames, longest gap ${round(n.longestGapMs)}ms`,
    `sound late ${n.soundLate}`,
    `moving ${round(n.movingMs)}ms: ${n.movingDrawn} of ${n.movingDrawn + n.skipped} frames, over 50ms ${n.over50}, over 100ms ${n.over100}, longest ${round(n.longestMovingMs)}ms`,
    `draw ${tenth(middle(n.drawMs))}/${tenth(n.drawMs.length ? Math.max(...n.drawMs) : 0)}ms`,
    `clock steps ${steps || 'none'}`,
    `latency ${round(n.outputLatencyMs)}+${round(n.baseLatencyMs)}ms`,
    `${n.clips} clips, ${n.clipsNot1x} not 1x`,
    `${n.source || '?'} on ${n.canvas}`,
    `retries ${n.retries}`,
  ].join(' · ')
}

export interface PlayHandlers {
  /** The first frame is on the canvas: show it in place of the video. */
  onStarted: () => void
  /** The moment of the recording showing now - each frame drawn - and the
   *  clip it is in: a video joined on (`seg.clip`, `raw` on its own file's
   *  clock) or his recording. */
  onTime: (raw: number, seg: PlaySegment) => void
  /** Played to the end. */
  onEnd: () => void
  /** Something this phone couldn't do: back to its own player. */
  onFail: (why: string) => void
  /** The clock waits for a clip not decoded yet (true), or goes on again
   *  (false): what plays along with it - the videos he put on - waits too. */
  onHold?: (held: boolean) => void
}

/** One clip's frames, decoded a few ahead. */
class Feed {
  readonly queue: VideoSample[] = []
  done = false
  failed: string | null = null
  private pulling = false
  private closed = false
  private readonly frames: AsyncGenerator<VideoSample, void, unknown>

  constructor(sink: VideoSampleSink, segment: PlaySegment) {
    this.frames = sink.samples(segment.start, segment.end)
    this.fill()
  }

  fill(): void {
    if (this.pulling || this.done || this.closed || this.failed || this.queue.length >= FRAMES_AHEAD) return
    this.pulling = true
    this.frames.next().then(
      (r) => {
        this.pulling = false
        if (r.done) this.done = true
        else if (this.closed) r.value.close()
        else this.queue.push(r.value)
        this.fill()
      },
      (error: unknown) => {
        this.pulling = false
        this.failed = error instanceof Error ? error.message : String(error)
      },
    )
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    for (const f of this.queue.splice(0)) f.close()
    void this.frames.return(undefined).catch(() => {})
  }
}

/** One go of Play: started on a tap, stopped by the next or by the end. */
class Run {
  private readonly feeds = new Map<number, Feed>()
  private readonly pieces: SoundPiece[]
  private readonly sounds = new Map<number, AudioBuffer | null | 'reading'>()
  private readonly sources: AudioBufferSourceNode[] = []
  private laid = 0
  private reading = Promise.resolve()
  private t0: number | null = null
  private frame = 0
  /** The clip whose frame is on the canvas. */
  private shownIn = -1
  private stopped = false
  private lastRaw: number
  /** The clip `lastRaw` is in. */
  private lastIndex = 0
  private holdSince: number | null = null
  private lastDrawn = 0
  readonly numbers: PlayNumbers = {
    firstMs: 0,
    holds: 0,
    heldMs: 0,
    drawn: 0,
    longestGapMs: 0,
    soundLate: 0,
    movingMs: 0,
    movingDrawn: 0,
    skipped: 0,
    over50: 0,
    over100: 0,
    longestMovingMs: 0,
    drawMs: [],
    clockSteps: {},
    outputLatencyMs: 0,
    baseLatencyMs: 0,
    clips: 0,
    clipsNot1x: 0,
    retries: 0,
    source: '',
    canvas: '',
  }
  private readonly tapped = performance.now()
  /** The picture's clock: the screen's, locked to the sound's (playClock). */
  private readonly pictureClock = new FrameClock()
  /** This refresh's timestamp, and the first one the clock moved on. */
  private frameTime = 0
  private movingSince: number | null = null
  /** When the last frame was drawn once moving, by the screen's clock. */
  private lastShown: number | null = null
  /** The sound's clock at the last refresh, for its steps. */
  private lastSound: number | null = null
  /** Clips whose decoder was started again (once each). */
  private readonly retried = new Set<number>()
  /** The sound's clock, looked at each refresh: standing still under Play,
   *  Play stops (CLOCK_STOPPED) - never a Play that shows nothing moving. */
  private readonly watch = new ClockWatch()

  private readonly player: PreviewPlayer
  private readonly segs: readonly PlaySegment[]
  private readonly canvas: HTMLCanvasElement
  private readonly on: PlayHandlers

  constructor(player: PreviewPlayer, segs: readonly PlaySegment[], canvas: HTMLCanvasElement, withSound: boolean, on: PlayHandlers) {
    this.player = player
    this.segs = segs
    this.canvas = canvas
    this.on = on
    // His sound unless his own isn't heard (a reaction), a video joined on's
    // unless it is muted - each where this phone can read it.
    this.pieces = soundPieces(segs).filter((p) => {
      const clip = segs[p.segment].clip
      return clip ? !clip.muted && player.audioFor(clip.place) !== null : withSound && player.audio !== null
    })
    this.lastRaw = segs[0]?.start ?? 0
    this.numbers.clips = segs.length
    this.numbers.clipsNot1x = segs.filter((s) => s.speed !== 1).length
    this.numbers.source = player.size
    this.numbers.canvas = `${canvas.width}x${canvas.height}`
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Seconds into Play, on the sound's clock - as heard, not as sent. */
  private clock(): number {
    const ctx = this.player.ctx
    if (this.t0 === null) return 0
    const latency = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0
    return Math.max(0, ctx.currentTime - this.t0 - latency)
  }

  /** The clips coming up are being decoded; the ones gone are let go. */
  private feedAhead(index: number, clock: number): void {
    for (const [i, feed] of this.feeds) {
      if (i < index) {
        if (this.movingSince !== null) this.numbers.skipped += feed.queue.length
        feed.close()
        this.feeds.delete(i)
      }
    }
    for (let i = index; i < this.segs.length && this.feeds.size < MOST_FEEDS; i++) {
      if (i > index && this.segs[i].at > clock + AHEAD_SEC) break
      if (!this.feeds.has(i)) this.feeds.set(i, new Feed(this.player.videoFor(this.segs[i]), this.segs[i]))
    }
    for (const feed of this.feeds.values()) feed.fill()
  }

  /** His sound for the pieces coming up: read one after another, each laid
   *  on the clock once read. */
  private soundAhead(clock: number): void {
    for (let k = 0; k < this.pieces.length; k++) {
      const p = this.pieces[k]
      if (p.at > clock + AHEAD_SEC) break
      if (this.sounds.has(k)) continue
      this.sounds.set(k, 'reading')
      this.reading = this.reading.then(async () => {
        if (this.stopped) return
        const buffer = await this.player.soundOf(p).catch(() => null)
        this.sounds.set(k, buffer)
        // Laid the moment it is read, not on the next frame drawn.
        this.layReady()
      })
    }
    this.layReady()
  }

  /** Every piece read, in order, laid on the clock. One read a moment late
   *  plays from where the clock is - never skipped, never out of step. */
  private layReady(): void {
    if (this.t0 === null || this.stopped) return
    const ctx = this.player.ctx
    while (this.laid < this.pieces.length) {
      const sound = this.sounds.get(this.laid)
      if (sound === undefined || sound === 'reading') break
      const p = this.pieces[this.laid]
      const when = this.t0 + p.at
      if (sound) {
        const source = ctx.createBufferSource()
        source.buffer = sound
        source.connect(this.player.out)
        const now = ctx.currentTime + 0.005
        if (when >= now) source.start(when)
        else {
          this.numbers.soundLate++
          const into = now - when
          if (into < sound.duration) source.start(now, into)
        }
        this.sources.push(source)
      }
      this.laid++
    }
  }

  /** The sound of the next piece isn't read, or its clip's first frame isn't
   *  decoded, by the time it plays: the clock waits for it. */
  private waiting(clock: number, index: number): boolean {
    const feed = this.feeds.get(index)
    if (!feed || (feed.queue.length === 0 && !feed.done)) return true
    const next = this.pieces[this.laid]
    if (next && next.at <= clock + LAY_BEFORE_SEC) {
      const sound = this.sounds.get(this.laid)
      if (sound === undefined || sound === 'reading') return true
    }
    return false
  }

  private hold(on: boolean): void {
    const ctx = this.player.ctx
    if (on && this.holdSince === null) {
      this.holdSince = performance.now()
      this.numbers.holds++
      void ctx.suspend().catch(() => {})
      this.on.onHold?.(true)
    } else if (!on && this.holdSince !== null) {
      this.numbers.heldMs += performance.now() - this.holdSince
      this.holdSince = null
      void ctx.resume().catch(() => {})
      this.on.onHold?.(false)
    }
  }

  private draw(sample: VideoSample, seg: PlaySegment | undefined): void {
    const c = this.canvas
    const ctx = c.getContext('2d')
    if (!ctx) return
    const before = performance.now()
    if (seg?.clip) {
      // A video joined on fills the frame, its middle kept, as the finished
      // video draws it (render.ts writeClip).
      const place = cover(sample.displayWidth || c.width, sample.displayHeight || c.height, c.width, c.height)
      sample.draw(ctx, place.x, place.y, place.width, place.height)
    } else sample.draw(ctx, 0, 0, c.width, c.height)
    const now = performance.now()
    const n = this.numbers
    if (n.drawMs.length < MOST_TIMES) n.drawMs.push(now - before)
    if (n.drawn > 0) n.longestGapMs = Math.max(n.longestGapMs, now - this.lastDrawn)
    this.lastDrawn = now
    n.drawn++
    if (this.movingSince === null) return
    if (this.lastShown !== null) {
      const gap = Math.round(this.frameTime - this.lastShown)
      if (gap > 50) n.over50++
      if (gap > 100) n.over100++
      n.longestMovingMs = Math.max(n.longestMovingMs, gap)
    }
    this.lastShown = this.frameTime
    n.movingDrawn++
  }

  private readonly tick = (frameTime: number) => {
    if (this.stopped) return
    try {
      this.step(frameTime)
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error))
      return
    }
    if (!this.stopped) this.frame = requestAnimationFrame(this.tick)
  }

  /** The sound's clock's steps, as the page sees them (the report). */
  private countStep(): void {
    const now = this.player.ctx.currentTime
    if (this.lastSound !== null) {
      const ms = Math.round((now - this.lastSound) * 1000)
      this.numbers.clockSteps[ms] = (this.numbers.clockSteps[ms] ?? 0) + 1
    }
    this.lastSound = now
  }

  /** A clip whose decoder gave up is decoded once more from where it was,
   *  with a decoder of its own (the clock waits for it); a second time, Play
   *  stops. */
  private retryFailed(): string | null {
    for (const [i, feed] of this.feeds) {
      if (!feed.failed) continue
      if (this.retried.has(i)) return feed.failed
      this.retried.add(i)
      this.numbers.retries++
      feed.close()
      const seg = this.segs[i]
      const from = i === this.shownIn ? Math.min(seg.end, Math.max(seg.start, this.lastRaw)) : seg.start
      this.feeds.set(i, new Feed(this.player.videoFor(seg), { ...seg, start: from }))
    }
    return null
  }

  private step(frameTime: number): void {
    this.frameTime = frameTime
    // The phone stopped the sound's clock under it (iOS, the app away and
    // back - his report, 2026-12-18): stopped and said, so the edit screen
    // makes the clock fresh, never a Play that stands still for good.
    if (this.watch.stopped(this.player.ctx.currentTime, this.holdSince !== null, performance.now())) return this.fail(CLOCK_STOPPED)
    const sound = this.clock()
    // The picture on the screen's clock once the sound's moves (playClock
    // FrameClock); held or not started, the sound's as it is.
    const moving = this.t0 !== null && sound > 0 && this.holdSince === null
    if (moving) {
      if (this.movingSince === null) this.movingSince = frameTime
      this.countStep()
    } else {
      this.pictureClock.reset()
      this.lastSound = null
    }
    const clock = moving ? this.pictureClock.at(frameTime, sound) : sound
    const at = momentAt(this.segs, clock)
    if (!at) {
      this.lastRaw = this.segs[this.segs.length - 1]?.end ?? this.lastRaw
      this.lastIndex = Math.max(0, this.segs.length - 1)
      this.stop()
      this.on.onEnd()
      return
    }
    this.feedAhead(at.index, clock)
    this.soundAhead(clock)
    const failed = this.retryFailed()
    if (failed) return this.fail(failed)

    if (this.t0 === null) {
      // Started once the first frame and the first sound are ready - the
      // picture stays on the frame under the playhead until then.
      if (this.waiting(0, 0)) return
      const ctx = this.player.ctx
      this.t0 = ctx.currentTime + 0.02
      // Up from silence as his sound starts (a Stop just before faded it out).
      this.player.fade(1)
      this.soundAhead(0)
      this.showFrom(this.feeds.get(0)!, this.segs[0].start, 0)
      this.numbers.firstMs = performance.now() - this.tapped
      this.on.onStarted()
      return
    }

    const held = this.waiting(clock, at.index)
    this.hold(held)
    if (held) return
    const feed = this.feeds.get(at.index)!
    this.showFrom(feed, at.raw, at.index)
    this.lastRaw = at.raw
    this.lastIndex = at.index
    this.on.onTime(at.raw, this.segs[at.index])
  }

  /** The clip Play is in, or stopped in. */
  segment(): PlaySegment | null {
    return this.segs[this.lastIndex] ?? null
  }

  /** The last decoded frame starting at or before `raw` - the ones after it
   *  stay queued, the ones gone by are let go. A clip's first frame shows as
   *  soon as the clip does. */
  private showFrom(feed: Feed, raw: number, index: number): void {
    while (feed.queue.length >= 2 && feed.queue[1].timestamp <= raw + 1e-4) {
      feed.queue.shift()!.close()
      if (this.movingSince !== null) this.numbers.skipped++
    }
    const next = feed.queue[0]
    if (!next || (index === this.shownIn && next.timestamp > raw + 1e-4)) return
    feed.queue.shift()
    this.draw(next, this.segs[index])
    next.close()
    this.shownIn = index
    feed.fill()
  }

  private fail(why: string): void {
    this.stop()
    this.on.onFail(why)
  }

  /** Stops it: where the recording was when it stopped - or null when it
   *  had stopped already (a second stop - Edit on the headline or his words
   *  stops Play first - sent the timer back to where that Play had stopped,
   *  and reported it again: seen on a real iPhone, 2026-12-15). */
  stop(): number | null {
    if (this.stopped) return null
    this.stopped = true
    cancelAnimationFrame(this.frame)
    if (this.holdSince !== null) this.numbers.heldMs += performance.now() - this.holdSince
    if (this.movingSince !== null) this.numbers.movingMs = this.frameTime - this.movingSince
    const latency = this.player.ctx as AudioContext & { outputLatency?: number }
    this.numbers.outputLatencyMs = (latency.outputLatency || 0) * 1000
    this.numbers.baseLatencyMs = (latency.baseLatency || 0) * 1000
    // Faded out, never cut dead mid-wave, and the sound left on: a sound
    // stopped mid-wave clicks, and switching the phone's sound off (suspend)
    // and on again pops its speaker - his report, 2026-12-15: "Why does it
    // make a noise whenever I press play or pause".
    const ctx = this.player.ctx
    const end = ctx.currentTime + SILENCE_SEC
    this.player.fade(0)
    for (const s of this.sources) {
      try {
        s.stop(end)
      } catch {
        // Never started.
      }
      s.onended = () => s.disconnect()
    }
    for (const feed of this.feeds.values()) feed.close()
    this.feeds.clear()
    // A hold had stopped the sound's clock: it runs again, silent.
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return this.lastRaw
  }
}

/** A video joined on before or after him, opened for Play (PreviewPlayer.join). */
interface JoinedClip {
  input: Input
  video: VideoSampleSink
  audio: AudioBufferSink | null
  /** Its stretch of its own file: from its first frame shown to its end. */
  first: number
  end: number
}

/** For tests: a run made without a recording (`Object.create`). */
export { Run as PlayRunForTests }

/** One recording, ready to be played from any moment over any clips. */
export class PreviewPlayer {
  private run: Run | null = null
  /** His voice at a clip's speed, off the page. */
  private readonly stretcher = new Stretcher()
  /** The videos joined on before and after him, each opened once per file. */
  private readonly joined = new Map<ClipPlace, { file: Blob; clip: JoinedClip | null; ready: Promise<JoinedClip | null> }>()
  private closed = false

  private readonly input: Input
  readonly video: VideoSampleSink
  readonly audio: AudioBufferSink | null
  readonly ctx: AudioContext
  readonly out: GainNode
  /** The recording's picture, "2160x3840" (the report). */
  readonly size: string

  private constructor(input: Input, video: VideoSampleSink, audio: AudioBufferSink | null, ctx: AudioContext, out: GainNode, size = '') {
    this.input = input
    this.video = video
    this.audio = audio
    this.ctx = ctx
    this.out = out
    this.size = size
  }

  /** The player for `file`, or null when this phone can't decode it. */
  static async open(file: Blob, ctx: AudioContext): Promise<PreviewPlayer | null> {
    if (typeof VideoDecoder === 'undefined') return null
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
    try {
      const videoTrack: InputVideoTrack | null = await input.getPrimaryVideoTrack()
      if (!videoTrack || !(await videoTrack.canDecode())) {
        input.dispose()
        return null
      }
      const audioTrack: InputAudioTrack | null = await input.getPrimaryAudioTrack().catch(() => null)
      const audio = audioTrack && typeof AudioDecoder !== 'undefined' && (await audioTrack.canDecode().catch(() => false)) ? new AudioBufferSink(audioTrack) : null
      const out = ctx.createGain()
      out.connect(ctx.destination)
      return new PreviewPlayer(input, new VideoSampleSink(videoTrack), audio, ctx, out, `${videoTrack.displayWidth}x${videoTrack.displayHeight}`)
    } catch {
      input.dispose()
      return null
    }
  }

  /** The video joined on at `place` (clips.ts), opened for Play from `file`
   *  - or none, for null. The same file again is the one already open.
   *  Resolves once it is ready: false when this phone can't play it (Play
   *  then leaves it out, as the render leaves out a clip it can't read). */
  async join(place: ClipPlace, file: Blob | null): Promise<boolean> {
    const had = this.joined.get(place)
    if (had && had.file === file) return (await had.ready) !== null
    this.joined.delete(place)
    if (had) void had.ready.then((clip) => clip?.input.dispose())
    if (!file || this.closed) return false
    const entry: { file: Blob; clip: JoinedClip | null; ready: Promise<JoinedClip | null> } = { file, clip: null, ready: Promise.resolve(null) }
    entry.ready = (async (): Promise<JoinedClip | null> => {
      if (typeof VideoDecoder === 'undefined') return null
      try {
        // Opened as the finished video opens it: the same first frame and end.
        const clip = await openClip(file, `video ${place}`)
        const audio = clip.audio && typeof AudioDecoder !== 'undefined' ? new AudioBufferSink(clip.audio) : null
        const joined: JoinedClip = { input: clip.input, video: new VideoSampleSink(clip.video), audio, first: clip.first, end: clip.duration }
        if (this.closed || this.joined.get(place) !== entry) {
          clip.input.dispose()
          return null
        }
        entry.clip = joined
        return joined
      } catch {
        return null
      }
    })()
    this.joined.set(place, entry)
    return (await entry.ready) !== null
  }

  /** A video joined on, ready to play: its stretch of its own file. */
  joinedRange(place: ClipPlace): { first: number; end: number } | null {
    const clip = this.joined.get(place)?.clip
    return clip ? { first: clip.first, end: clip.end } : null
  }

  /** Where a clip's frames are read: his recording, or a video joined on. */
  videoFor(seg: PlaySegment): VideoSampleSink {
    if (!seg.clip) return this.video
    const clip = this.joined.get(seg.clip.place)?.clip
    if (!clip) throw new Error(`the video ${seg.clip.place} is no longer open`)
    return clip.video
  }

  /** Where a sound is read: his recording (no place), or a video joined on. */
  audioFor(place?: ClipPlace): AudioBufferSink | null {
    return place ? (this.joined.get(place)?.clip?.audio ?? null) : this.audio
  }

  /** His sound for one piece: exactly its stretch of the recording, faded at
   *  a cut, at the clip's speed with his pitch kept (timeStretch.ts - as the
   *  finished video does it). A video joined on's the same way, from its file. */
  async soundOf(piece: SoundPiece): Promise<AudioBuffer | null> {
    const sink = this.audioFor(piece.clip)
    if (!sink) return null
    const read: { buffer: AudioBuffer; timestamp: number }[] = []
    for await (const b of sink.buffers(piece.start, piece.end)) read.push({ buffer: b.buffer, timestamp: b.timestamp })
    if (read.length === 0) return null
    const rate = read[0].buffer.sampleRate
    const channels = read[0].buffer.numberOfChannels
    const length = Math.max(1, Math.round((piece.end - piece.start) * rate))
    let planes: Float32Array[] = Array.from({ length: channels }, () => new Float32Array(length))
    for (const { buffer, timestamp } of read) {
      const offset = Math.round((timestamp - piece.start) * rate)
      for (let c = 0; c < channels; c++) {
        const from = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1))
        const plane = planes[c]
        const first = Math.max(0, -offset)
        const last = Math.min(from.length, length - offset)
        for (let j = first; j < last; j++) plane[offset + j] = from[j]
      }
    }
    if (piece.speed !== 1) planes = await this.stretcher.stretch(planes, rate, piece.speed)
    const fade = Math.min(Math.round(FADE_SEC * rate), Math.floor(planes[0].length / 2))
    for (const plane of planes) {
      for (let j = 0; j < fade; j++) {
        const k = j / fade
        if (piece.fadeIn) plane[j] *= k
        if (piece.fadeOut) plane[plane.length - 1 - j] *= k
      }
    }
    const buffer = this.ctx.createBuffer(channels, planes[0].length, rate)
    planes.forEach((plane, c) => buffer.copyToChannel(plane as Float32Array<ArrayBuffer>, c))
    return buffer
  }

  /** Plays `segs` (playClock.segmentsFrom) onto `canvas`, its sound unless
   *  `withSound` is false. Call it in the tap: the phone only lets sound
   *  start there. */
  play(segs: readonly PlaySegment[], canvas: HTMLCanvasElement, withSound: boolean, on: PlayHandlers): void {
    this.stop()
    void this.ctx.resume().catch(() => {})
    if (segs.length === 0 || playLength(segs) <= 0) {
      on.onEnd()
      return
    }
    if (withSound && this.audio && segs.some((s) => s.speed !== 1)) this.stretcher.warm()
    this.run = new Run(this, segs, canvas, withSound, on)
  }

  /** How the last Play went. */
  numbers(): PlayNumbers | null {
    return this.run?.numbers ?? null
  }

  /** The clip the last Play was in when it stopped: his recording's, or a
   *  video joined on (`clip`) - where stop()'s moment is. */
  lastSegment(): PlaySegment | null {
    return this.run?.segment() ?? null
  }

  /** Stops playing: where the recording was. */
  stop(): number | null {
    const run = this.run
    if (!run) return null
    return run.stop()
  }

  /** His sound brought to `to` (0 or 1) over SILENCE_SEC, from where it is -
   *  a jump in loudness is a click. */
  fade(to: number): void {
    const now = this.ctx.currentTime
    const gain = this.out.gain
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(to, now + SILENCE_SEC)
  }

  close(): void {
    this.stop()
    this.run = null
    this.closed = true
    for (const entry of this.joined.values()) void entry.ready.then((clip) => clip?.input.dispose())
    this.joined.clear()
    this.stretcher.close()
    this.out.disconnect()
    this.input.dispose()
  }
}
