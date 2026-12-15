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
// he put on all follow it. When a clip isn't decoded in time (a very short
// clip on a slow phone) the clock is held - the picture waits on its frame,
// never runs ahead of the sound. Anything this phone can't do (no decoder
// for the file, a decoder that gives up) is said once, and the edit screen
// goes back to the phone's own player.

import { ALL_FORMATS, AudioBufferSink, BlobSource, Input, VideoSampleSink, type InputAudioTrack, type InputVideoTrack, type VideoSample } from 'mediabunny'

import { momentAt, playLength, soundPieces, type PlaySegment, type SoundPiece } from './playClock'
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

/** How a Play went, for the one report a page sends (report.ts). */
export interface PlayNumbers {
  /** From the tap to the first frame drawn. */
  firstMs: number
  /** Times the clock was held for a clip not decoded yet, and how long in all. */
  holds: number
  heldMs: number
  /** Frames drawn, and the longest time between two. */
  drawn: number
  longestGapMs: number
  /** Pieces of his sound read too late to be heard (should stay 0). */
  soundLate: number
}

export interface PlayHandlers {
  /** The first frame is on the canvas: show it in place of the video. */
  onStarted: () => void
  /** The moment of the recording showing now - each frame drawn. */
  onTime: (raw: number) => void
  /** Played to the end. */
  onEnd: () => void
  /** Something this phone couldn't do: back to its own player. */
  onFail: (why: string) => void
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
  private holdSince: number | null = null
  private lastDrawn = 0
  readonly numbers: PlayNumbers = { firstMs: 0, holds: 0, heldMs: 0, drawn: 0, longestGapMs: 0, soundLate: 0 }
  private readonly tapped = performance.now()

  private readonly player: PreviewPlayer
  private readonly segs: readonly PlaySegment[]
  private readonly canvas: HTMLCanvasElement
  private readonly on: PlayHandlers

  constructor(player: PreviewPlayer, segs: readonly PlaySegment[], canvas: HTMLCanvasElement, withSound: boolean, on: PlayHandlers) {
    this.player = player
    this.segs = segs
    this.canvas = canvas
    this.on = on
    this.pieces = withSound && player.audio ? soundPieces(segs) : []
    this.lastRaw = segs[0]?.start ?? 0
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
        feed.close()
        this.feeds.delete(i)
      }
    }
    for (let i = index; i < this.segs.length && this.feeds.size < MOST_FEEDS; i++) {
      if (i > index && this.segs[i].at > clock + AHEAD_SEC) break
      if (!this.feeds.has(i)) this.feeds.set(i, new Feed(this.player.video, this.segs[i]))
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
    } else if (!on && this.holdSince !== null) {
      this.numbers.heldMs += performance.now() - this.holdSince
      this.holdSince = null
      void ctx.resume().catch(() => {})
    }
  }

  private draw(sample: VideoSample): void {
    const c = this.canvas
    const ctx = c.getContext('2d')
    if (!ctx) return
    sample.draw(ctx, 0, 0, c.width, c.height)
    const now = performance.now()
    if (this.numbers.drawn > 0) this.numbers.longestGapMs = Math.max(this.numbers.longestGapMs, now - this.lastDrawn)
    this.lastDrawn = now
    this.numbers.drawn++
  }

  private readonly tick = () => {
    if (this.stopped) return
    try {
      this.step()
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error))
      return
    }
    if (!this.stopped) this.frame = requestAnimationFrame(this.tick)
  }

  private step(): void {
    const clock = this.clock()
    const at = momentAt(this.segs, clock)
    if (!at) {
      this.lastRaw = this.segs[this.segs.length - 1]?.end ?? this.lastRaw
      this.stop()
      this.on.onEnd()
      return
    }
    this.feedAhead(at.index, clock)
    this.soundAhead(clock)
    for (const feed of this.feeds.values()) if (feed.failed) return this.fail(feed.failed)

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
    this.on.onTime(at.raw)
  }

  /** The last decoded frame starting at or before `raw` - the ones after it
   *  stay queued, the ones gone by are let go. A clip's first frame shows as
   *  soon as the clip does. */
  private showFrom(feed: Feed, raw: number, index: number): void {
    while (feed.queue.length >= 2 && feed.queue[1].timestamp <= raw + 1e-4) feed.queue.shift()!.close()
    const next = feed.queue[0]
    if (!next || (index === this.shownIn && next.timestamp > raw + 1e-4)) return
    feed.queue.shift()
    this.draw(next)
    next.close()
    this.shownIn = index
    feed.fill()
  }

  private fail(why: string): void {
    this.stop()
    this.on.onFail(why)
  }

  /** Stops it: where the recording was when it stopped. */
  stop(): number {
    if (this.stopped) return this.lastRaw
    this.stopped = true
    cancelAnimationFrame(this.frame)
    if (this.holdSince !== null) this.numbers.heldMs += performance.now() - this.holdSince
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

/** One recording, ready to be played from any moment over any clips. */
export class PreviewPlayer {
  private run: Run | null = null

  private readonly input: Input
  readonly video: VideoSampleSink
  readonly audio: AudioBufferSink | null
  readonly ctx: AudioContext
  readonly out: GainNode

  private constructor(input: Input, video: VideoSampleSink, audio: AudioBufferSink | null, ctx: AudioContext, out: GainNode) {
    this.input = input
    this.video = video
    this.audio = audio
    this.ctx = ctx
    this.out = out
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
      return new PreviewPlayer(input, new VideoSampleSink(videoTrack), audio, ctx, out)
    } catch {
      input.dispose()
      return null
    }
  }

  /** His sound for one piece: exactly its stretch of the recording, faded at
   *  a cut, at the clip's speed with his pitch kept (timeStretch.ts - as the
   *  finished video does it). */
  async soundOf(piece: SoundPiece): Promise<AudioBuffer | null> {
    if (!this.audio) return null
    const read: { buffer: AudioBuffer; timestamp: number }[] = []
    for await (const b of this.audio.buffers(piece.start, piece.end)) read.push({ buffer: b.buffer, timestamp: b.timestamp })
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
    if (piece.speed !== 1) planes = stretch(planes, rate, piece.speed)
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
    this.run = new Run(this, segs, canvas, withSound, on)
  }

  /** How the last Play went. */
  numbers(): PlayNumbers | null {
    return this.run?.numbers ?? null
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
    this.out.disconnect()
    this.input.dispose()
  }
}
