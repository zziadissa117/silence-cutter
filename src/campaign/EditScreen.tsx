// A video's cuts and its captions on one page, the way a phone editor shows
// them: the video at the top with the captions drawn on it as they will be
// burned in, the cuts' timeline under it, and the phrases to fix under that.
// Switching between two screens to fix one video was the annoying part - each
// one opened the video again and lost the place.
//
// The cuts editor (CutsEditor) owns the one video and its timeline; the
// captions (CaptionReview, embedded) move and play that video instead of one
// of their own, so only one player ever runs. Play plays the kept parts
// only, with the captions popping in: exactly the video that will be made.
// A change to the cuts puts the captions through the new cut a moment later,
// keeping what he has typed; a part brought back brings its words back.

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'

import type { Range } from '../media/silenceMath'
import { CaptionReview, paintPictures, paintPopBox, usePictureStills, usePopStills, type EmbeddedVideo } from './CaptionReview'
import { CAPTION_LEAD, captionAt, captionRanges, captionScale, captionY, drawStyledCaption, type CaptionWord, PHRASE_HOLD_SEC } from './captions'
import { CutsEditor, type CutsControl } from './CutsEditor'
import { useSheetPref } from './CaptionSheet'
import type { ManualPicture } from './manualPictures'

/** How long the cuts are left to settle before the captions follow them:
 *  dragging an edge changes them every frame. */
const SETTLE_MS = 400

export interface EditedCuts {
  keep: Range[]
  overlays: ManualPicture[]
  files: Map<string, Blob>
}

type CutsProps = ComponentProps<typeof CutsEditor>
type ReviewProps = ComponentProps<typeof CaptionReview>

export function EditScreen({
  id,
  name,
  file,
  missing = false,
  cuts,
  shown,
  review,
  onKeep,
  onChange,
  onFinish,
  startFull = false,
  muteOwn = false,
  hook,
}: {
  /** Opens on the timeline editor, not the quick check (a video he just
   *  recorded and finished with ✓). */
  startFull?: boolean
  /** Captions on the hook (the start, while the headline is up), switched
   *  here as on the questions page (his ask, 2026-12-15) - absent when the
   *  video has no headline or no talking. Switched, `shown` follows it. */
  hook?: { on: boolean; onChange: (on: boolean) => void }
  /** A reaction: its own sound isn't heard in the finished video. */
  muteOwn?: boolean
  id: string
  name: string
  file: Blob | null
  missing?: boolean
  /** The timeline: everything the cuts editor shows. */
  cuts: Pick<
    CutsProps,
    'duration' | 'initial' | 'words' | 'checks' | 'peaks' | 'noiseNote' | 'overlays' | 'bank' | 'onPhonePicture' | 'onNamePicture' | 'onPhoneVideo' | 'onNameVideo' | 'defaults' | 'loadImage' | 'videoBank' | 'loadVideo' | 'loadSound' | 'headline' | 'zooms' | 'pops' | 'ends'
  >
  /** The captions he checks, through the cut as it is now. */
  shown: CaptionWord[]
  /** How the captions look, the headline and the rest under the phrases. */
  review: Omit<ReviewProps, 'name' | 'file' | 'missing' | 'initial' | 'onChange' | 'onApprove' | 'onSkip' | 'onClose' | 'onCuts' | 'embedded' | 'hook' | 'lookInSheet' | 'fitScreen'>
  /** The cuts changed (settled): the captions are to follow them. */
  onKeep: (keep: Range[], before: Range[]) => void
  /** He changed a caption. */
  onChange: (words: CaptionWord[]) => void
  /** Leaving: approved with captions, without them, or just closed. */
  onFinish: (how: 'with' | 'without' | false, cuts: EditedCuts, words: CaptionWord[]) => void
}) {
  // What the timeline starts from is fixed for this visit: the cuts editor
  // holds the cuts as he changes them.
  const [start] = useState(() => ({ keep: cuts.initial, words: cuts.words }))
  const latest = useRef<EditedCuts>({ keep: cuts.initial, overlays: cuts.overlays ?? [], files: new Map() })
  const [applied, setApplied] = useState(cuts.initial)
  const appliedRef = useRef(applied)
  appliedRef.current = applied
  const settle = useRef(0)
  const [typing, setTyping] = useState(false)
  // Opens on the quick check: the video and the captions to look at, one at a
  // time. The timeline and its tools only when he asks (2026-11-02).
  const [quick, setQuick] = useState(!startFull)
  // Where the caption card up on the quick check had the video when he asked
  // for the timeline editor: it opens there, on that phrase, even with a
  // video before him (his answer, 2026-12-16, "On that phrase"). Null: no
  // card up - at the very start, on the video before.
  const [phraseAt, setPhraseAt] = useState<number | null>(null)
  // The captions' sheet over the editor (his ask, 2026-11-13): closed to
  // start, so the screen is his for the cuts; the up arrow over the toolbar
  // opens it (no Captions tool since 2026-12-15), and it stays as he leaves it.
  const [sheetOpen, setSheetOpen] = useSheetPref('captions.sheetEdit', false)
  const control = useRef<CutsControl | null>(null)
  // Each time captions on the hook are switched here: the phrases he checks
  // change with it, so the captions start again from the new ones - what he
  // typed is kept, it is in the video's captions already. Counted, not read
  // off `hook.on`: a headline emptied takes the switch away, and must not
  // start the captions again under his finger.
  const [switched, setSwitched] = useState(0)

  // The captions drawn on the video: his, as he types them.
  const words = useRef(shown)
  const shownFor = useRef({ applied, switched })
  if (shownFor.current.applied !== applied || shownFor.current.switched !== switched) {
    shownFor.current = { applied, switched }
    words.current = shown
  }
  const look = useRef(review)
  look.current = review
  const pops = usePopStills(review.pops)
  const stills = useRef(pops.stills)
  stills.current = pops.stills
  // The pictures and logo, popping in when their words are said - the check
  // looks like the finished video.
  const pictures = usePictureStills(review.pictures)
  const pictureImages = useRef(pictures.images)
  pictureImages.current = pictures.images

  /** The captions' height while their grip is dragged (CutsEditor captionGrip). */
  const dragY = useRef<number | null>(null)
  /** The words' starts and phrases, worked out again only when the words or
   *  the style change - not on each of Play's frames. */
  const laid = useRef<{ words: CaptionWord[]; style: string; starts: number[]; ranges: [number, number][] } | null>(null)
  const paintOver = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number, playing: boolean) => {
    const r = look.current
    paintPictures(ctx, w, h, t, r.pictures, pictureImages.current)
    paintPopBox(ctx, w, h, t, r.pops, stills.current, false)
    const all = words.current
    const style = r.captionStyle ?? 'word'
    let ready = laid.current
    if (!ready || ready.words !== all || ready.style !== style) {
      ready = { words: all, style, starts: all.map((x) => x.start), ranges: captionRanges(all, style) }
      laid.current = ready
    }
    const { starts, ranges } = ready
    const at = captionAt(starts, all, t, style === 'word' ? undefined : PHRASE_HOLD_SEC)
    if (at < 0) return
    drawStyledCaption(ctx, w, h, all, ranges, at, playing ? t + CAPTION_LEAD - starts[at] : 1, r.bare ?? false, dragY.current ?? r.position ?? 'usual', r.size ?? 'normal', style)
  }, [])

  // A new look, the hook switched, or the stills arriving: drawn again.
  useEffect(() => {
    control.current?.repaint()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review.captionStyle, review.position, review.size, review.bare, review.pops?.size, review.pops?.position, review.pops?.skipped?.join('|'), pops.ready, pictures.ready, review.pictures?.items.length, switched])

  useEffect(() => () => window.clearTimeout(settle.current), [])

  const onState = useCallback(
    (keep: Range[], overlays: ManualPicture[], files: Map<string, Blob>) => {
      latest.current = { keep, overlays, files }
      window.clearTimeout(settle.current)
      if (JSON.stringify(keep) === JSON.stringify(appliedRef.current)) return
      settle.current = window.setTimeout(() => {
        const before = appliedRef.current
        onKeep(keep, before)
        setApplied(keep)
      }, SETTLE_MS)
    },
    [onKeep],
  )

  const embedded = useMemo<EmbeddedVideo>(
    () => ({
      seek: (t) => control.current?.seek(t),
      playFrom: (t) => control.current?.playFrom(t),
      subscribe: (listener) => control.current?.subscribe(listener) ?? (() => {}),
      onTyping: setTyping,
      putBack: (range) => control.current?.putBack(range),
    }),
    [],
  )

  const finish = (how: 'with' | 'without' | false, said: CaptionWord[]) => {
    window.clearTimeout(settle.current)
    onFinish(how, latest.current, said)
  }

  return (
    <CutsEditor
      key={id}
      muteOwn={muteOwn}
      name={name}
      file={file}
      missing={missing}
      duration={cuts.duration}
      initial={start.keep}
      words={start.words}
      checks={cuts.checks}
      peaks={cuts.peaks}
      noiseNote={cuts.noiseNote}
      overlays={cuts.overlays}
      bank={cuts.bank}
      onPhonePicture={cuts.onPhonePicture}
      onNamePicture={cuts.onNamePicture}
      onPhoneVideo={cuts.onPhoneVideo}
      onNameVideo={cuts.onNameVideo}
      defaults={cuts.defaults}
      loadImage={cuts.loadImage}
      videoBank={cuts.videoBank}
      loadVideo={cuts.loadVideo}
      loadSound={cuts.loadSound}
      headline={cuts.headline}
      zooms={cuts.zooms}
      pops={cuts.pops}
      // The video before and after him, added with the white + at each end
      // of the timeline (his ask, 2026-12-15).
      ends={cuts.ends}
      phraseAt={phraseAt}
      onDone={() => finish(false, words.current)}
      onCancel={() => finish(false, words.current)}
      paintOver={paintOver}
      captionGrip={
        review.onPosition
          ? {
              y: captionY(review.position ?? 'usual'),
              onMove: (y) => {
                dragY.current = y
                control.current?.repaint()
              },
              onDone: (y) => {
                dragY.current = null
                review.onPosition?.(y)
              },
              // The caption up at this moment, to drag by itself.
              at: (t) => {
                const all = words.current
                const r = look.current
                const style = r.captionStyle ?? 'word'
                const starts = all.map((x) => x.start)
                if (captionAt(starts, all, t, style === 'word' ? undefined : PHRASE_HOLD_SEC) < 0) return null
                return { y: captionY(r.position ?? 'usual'), lines: style === 'word' ? 1 : 2, scale: captionScale(r.size ?? 'normal') }
              },
            }
          : undefined
      }
      onState={onState}
      control={control}
      headActions={null}
      typing={typing}
      quick={quick}
      // One screen, nothing to scroll; Approve in the toolbar (his ask,
      // 2026-12-15) - the words as they are now, as Back takes them.
      fitScreen
      approve={{ label: review.approveLabel, onApprove: () => finish('with', words.current) }}
      below={
        <CaptionReview
          key={`${id}:${JSON.stringify(applied)}:${switched}`}
          {...review}
          name={name}
          file={null}
          initial={shown}
          embedded={embedded}
          quick={quick}
          lookInSheet
          fitScreen
          hook={
            hook
              ? {
                  on: hook.on,
                  onChange: (on) => {
                    setSwitched((n) => n + 1)
                    hook.onChange(on)
                  },
                }
              : undefined
          }
          sheet={{ open: sheetOpen, onOpen: setSheetOpen }}
          onTimeline={(at) => {
            setPhraseAt(at ?? null)
            setQuick(false)
          }}
          onChange={(next) => {
            words.current = next
            control.current?.repaint()
            onChange(next)
          }}
          onApprove={(said) => finish('with', said)}
          onSkip={(said) => finish('without', said)}
          onClose={(said) => finish(false, said)}
        />
      }
    />
  )
}
