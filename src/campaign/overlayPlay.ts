// The videos and sounds he put on over his video, played along with the edit
// screen's Play (his report, 2026-12-15: "Overlay video sometimes doesn't play
// when I press Play"). Each follows Play's own clock frame by frame
// (CutsEditor.followOverlays), not the screen's redraws:
// - it waits, on the frame under the playhead, until Play's first frame is up:
//   started at the tap, it ran ahead of a clock that hadn't moved yet;
// - it is on the page all along, on its first frame, so at its moment it
//   starts at once - made and loaded only then, it stood still up to a second;
// - it keeps with the clock by playing a touch faster or slower, and is sent
//   to the clock's moment only when far off - once, then not again for a
//   while, never over a seek still going (sent again on every frame, a slow
//   seek on a 4K video never finished and the video stood still);
// - one that has ended is never started again (it replayed its last moments);
// - one the phone refuses to play is said once (onRefused) and left until
//   the next tap - not asked again on every frame.
// The tap on Play itself lets each of them play later (unlock): an iPhone
// lets a video play without a tap once a tap has played it.

/** What an overlay needs of its <video> or <audio>. */
export interface OverlayMedia {
  currentTime: number
  playbackRate: number
  muted: boolean
  readonly paused: boolean
  readonly ended: boolean
  readonly seeking: boolean
  readonly readyState: number
  readonly duration: number
  play(): Promise<void> | undefined
  pause(): void
}

/** One overlay through one Play. */
export interface OverlayRun {
  /** play() asked, its answer not back yet. */
  asking: boolean
  /** Its play() answered: it started. */
  started: boolean
  /** Ended, or stopped by the phone too often: not started again this Play. */
  done: boolean
  ended: boolean
  /** The phone refused it: not asked again until the next tap. */
  refused: boolean
  /** Asked again muted, its sound refused. */
  mutedRetry: boolean
  /** Stopped by us (Play's clock waiting, a start broken off): started again
   *  at once when it goes on - not counted as stopped by the phone. */
  restart: boolean
  /** How often play() was asked this Play, and when last (ms). */
  asks: number
  lastAsk: number
  /** Seeks to the clock while it played; when the last was made, whether it
   *  is still going, and how long the last one took (ms). */
  fixes: number
  lastFix: number
  seekFrom: number | null
  seekTook: number
  /** Times its speed was nudged. */
  nudged: number
  /** When its moment came with the clock moving, and when its picture first
   *  moved (ms, the screen's clock). */
  upAt: number | null
  movingAt: number | null
  /** Its time when it was started. */
  from: number
  /** The furthest from the clock it was, once moving a while (seconds). */
  maxDrift: number
}

export function newRun(): OverlayRun {
  return {
    asking: false,
    started: false,
    done: false,
    ended: false,
    refused: false,
    mutedRetry: false,
    restart: false,
    asks: 0,
    lastAsk: 0,
    fixes: 0,
    lastFix: Number.NEGATIVE_INFINITY,
    seekFrom: null,
    seekTook: 0,
    nudged: 0,
    upAt: null,
    movingAt: null,
    from: 0,
    maxDrift: 0,
  }
}

/** Still, it sits on its frame only when this far from it (seconds). */
const REST_NEAR = 0.04
/** Starting, it is sent to the clock's moment only when this far off. */
const START_NEAR = 0.1
/** Playing, it is sent to the clock's moment only when this far off... */
const FAR = 0.5
/** ...not again within this long (ms), and at most this often a Play. */
const FIX_GAP_MS = 1500
const MOST_FIXES = 3
/** Closer than FAR it plays this much faster or slower (6%) from this far
 *  off, and at its own speed again within NUDGE_TO: a video over him, not
 *  his lips - a few hundredths of a second never show. */
const NUDGE = 0.06
const NUDGE_FROM = 0.08
const NUDGE_TO = 0.03
/** How far off it is counted once it has moved this long (ms). */
const SETTLE_MS = 300
/** Stopped by the phone after it started: asked again at most once a second,
 *  four times in all. */
const ASK_GAP_MS = 1000
const MOST_ASKS = 4

export interface FollowArgs {
  /** Seconds into it at Play's clock (negative: not up yet). */
  local: number
  /** How long it is up (seconds). */
  seconds: number
  /** Play's clock is moving: its first frame is up. */
  clockOn: boolean
  /** Now, on the screen's clock (ms). */
  now: number
  /** Heard: a video with its Sound on, or a sound. */
  sound: boolean
  /** A video: refused with its sound, it still shows muted. */
  picture: boolean
  /** The phone refused to play it (once a Play). */
  onRefused?: (why: string) => void
}

/** Still: paused, at its own speed. */
export function rest(el: OverlayMedia): void {
  if (!el.paused) el.pause()
  if (el.playbackRate !== 1) el.playbackRate = 1
}

/** Played and paused within the tap, muted, once per element: the iPhone
 *  then lets it play (with its sound) without a tap. */
export function unlock(el: OverlayMedia, done: WeakSet<object>): void {
  if (done.has(el)) return
  done.add(el)
  const muted = el.muted
  el.muted = true
  try {
    const asked = el.play()
    el.pause()
    asked?.catch(() => {})
  } catch {
    // One that can't play at all is left as it is.
  }
  el.muted = muted
}

/** One overlay at one frame of Play (see the top of this file). */
export function followOverlay(el: OverlayMedia, run: OverlayRun, a: FollowArgs): void {
  const { local, seconds, clockOn, now } = a
  // A seek of ours is done: the next one lands as far ahead as it took.
  if (run.seekFrom !== null && !el.seeking) {
    run.seekTook = now - run.seekFrom
    run.seekFrom = null
  }
  const up = local >= 0 && local < seconds
  if (!clockOn || !up) {
    // Waiting for Play's first frame (or for Play's clock, waiting for a
    // clip), or not up: still, on the frame it starts from (gone, left where
    // it ended).
    if (up && run.asks > 0) run.restart = true
    rest(el)
    if (local < seconds) {
      const at = Math.max(0, local)
      if (!el.seeking && Math.abs(el.currentTime - at) > REST_NEAR) el.currentTime = at
    }
    return
  }
  if (run.done || run.refused) return
  if (el.ended) {
    run.done = true
    run.ended = true
    rest(el)
    return
  }
  run.upAt ??= now
  if (el.paused) {
    if (run.asking) return
    // Started, then stopped by the phone (not by us): asked again now and then.
    const byPhone = run.asks > 0 && !run.restart
    if (byPhone) {
      if (run.asks >= MOST_ASKS) {
        run.done = true
        return
      }
      if (now - run.lastAsk < ASK_GAP_MS) return
    }
    if (byPhone || run.asks === 0) run.asks++
    run.restart = false
    if (!el.seeking && Math.abs(el.currentTime - local) > START_NEAR) el.currentTime = local
    el.muted = !a.sound || run.mutedRetry
    if (el.playbackRate !== 1) el.playbackRate = 1
    run.asking = true
    run.lastAsk = now
    run.from = el.currentTime
    const asked = el.play()
    if (!asked) {
      run.asking = false
      return
    }
    asked.then(
      () => {
        run.asking = false
        run.started = true
      },
      (error: unknown) => {
        run.asking = false
        const name = (error as { name?: string } | null)?.name ?? 'Error'
        // Stopped before it began (a pause, a seek): asked again next frame.
        if (name === 'AbortError') {
          run.restart = true
          return
        }
        // A video's sound refused: asked again muted (the finished video
        // keeps it).
        if (a.sound && a.picture && !run.mutedRetry) {
          run.mutedRetry = true
          run.restart = true
          return
        }
        run.refused = true
        a.onRefused?.(name)
      },
    )
    return
  }
  // Playing.
  run.started = true
  if (run.movingAt === null && el.currentTime > run.from + 0.01) run.movingAt = now
  // Still starting: left alone - sent somewhere now, it starts again.
  if (run.movingAt === null) return
  // Its last moments: left to end, never sent back.
  if (el.duration > 0 && el.currentTime >= el.duration - 0.05) return
  const drift = el.currentTime - local
  if (run.movingAt !== null && now - run.movingAt >= SETTLE_MS) run.maxDrift = Math.max(run.maxDrift, Math.abs(drift))
  if (Math.abs(drift) > FAR) {
    if (!el.seeking && run.seekFrom === null && el.readyState >= 2 && run.fixes < MOST_FIXES && now - run.lastFix >= FIX_GAP_MS) {
      const lead = Math.min(1, Math.max(0.1, run.seekTook / 1000))
      el.currentTime = local + lead
      run.fixes++
      run.lastFix = now
      run.seekFrom = now
    }
    return
  }
  const off = Math.abs(drift)
  const rate = off > NUDGE_FROM ? (drift > 0 ? 1 - NUDGE : 1 + NUDGE) : off < NUDGE_TO ? 1 : el.playbackRate
  if (rate !== el.playbackRate) {
    el.playbackRate = rate
    if (rate !== 1) run.nudged++
  }
}

/** The middle of `xs`. */
function middle(xs: readonly number[]): number {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/** How the overlays went in one Play, for the report: null when none came up
 *  while the clock moved. `now` is when Play stopped (ms). */
export function overlayLine(runs: Iterable<OverlayRun>, now: number): string | null {
  const came = [...runs].filter((r) => r.upAt !== null)
  if (came.length === 0) return null
  const waits = came.flatMap((r) => (r.movingAt !== null && r.upAt !== null ? [r.movingAt - r.upAt] : []))
  // Up a second with its picture never moving.
  const never = came.filter((r) => r.movingAt === null && r.upAt !== null && now - r.upAt > 1000).length
  const sum = (f: (r: OverlayRun) => number) => came.reduce((n, r) => n + f(r), 0)
  return [
    `overlays · ${came.length} came up`,
    `moving after ${Math.round(middle(waits))}/${Math.round(waits.length ? Math.max(...waits) : 0)}ms`,
    `never ${never}`,
    `off up to ${Math.round(1000 * Math.max(...came.map((r) => r.maxDrift)))}ms`,
    `seeks ${sum((r) => r.fixes)}`,
    `nudged ${sum((r) => r.nudged)}`,
    `refused ${sum((r) => (r.refused ? 1 : 0))}`,
    `ended ${sum((r) => (r.ended ? 1 : 0))}`,
  ].join(' · ')
}
