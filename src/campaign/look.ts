// A campaign, its angles, and what goes on top of every video made for them.
//
// A campaign is the brand: its name, its logo, and the name as he says it.
// An angle is one proven kind of video for that brand - for Vertus, one about
// Sydney Sweeney and one about a guy at school who said something weird - and
// each has its own format: the headline, where the logo sits, the sounds. A
// video is always made for one angle of one campaign.
//
// No captions and no music: he adds both in TikTok when he posts.
//
// Effects (zooms, the logo springing in) belong to the angle too, and are
// all off until he turns them on - see effects.ts.
//
// Nothing here is guessed. Everything is what he typed or picked; a headline
// left empty means no headline, and a logo with no brand name to listen for
// is refused rather than shown at some made-up moment.

import { NO_EFFECTS, type AngleEffects } from './effects'
import { effectsFor } from './defaultEffects'
import { nameWords } from './keywords'
import { without } from './skipPictures'
import type { MusicLevel } from './music'

export type HeadlinePosition = 'top' | 'middle' | 'bottom'
/** TikTok's white boxes, TikTok's outlined letters, or Snapchat's caption:
 *  white words on a see-through black band across the whole frame. */
export type HeadlineStyle = 'box' | 'outline' | 'snap'

/** The headline looks he picks from, wherever he writes a headline. */
export const HEADLINE_STYLES: { value: HeadlineStyle; label: string }[] = [
  { value: 'box', label: 'White box' },
  { value: 'outline', label: 'Outline' },
  { value: 'snap', label: 'Snapchat' },
]

/** The angle with the headline look picked for one video or one batch in
 *  place of its own; the angle as it is when none was picked. */
export function withHeadlineStyle(angle: Angle, style: HeadlineStyle | undefined): Angle {
  return style && style !== angle.headline.style ? { ...angle, headline: { ...angle.headline, style } } : angle
}

/** Where he dragged a headline (or a text of his own) in the edit screen:
 *  its middle, as fractions of the frame, and how much bigger or smaller
 *  than its size it is. */
export interface HeadlinePlace {
  x: number
  y: number
  scale: number
}

/** How far a headline can be pinched smaller or bigger. */
export const HEADLINE_SCALE = { min: 0.4, max: 2.5 } as const

/** The angle with its headline where he put it on one video; the angle as
 *  it is when he left it in its spot. */
export function withHeadlinePlace(angle: Angle, place: HeadlinePlace | null | undefined): Angle {
  return place ? { ...angle, headline: { ...angle.headline, place } } : angle
}
export type HeadlineSize = 'small' | 'medium' | 'large'
/** Where a logo or picture goes. Middle left / right: his ask, 2026-11-16. */
export type LogoPosition = 'top' | 'top-left' | 'top-right' | 'middle' | 'middle-left' | 'middle-right' | 'bottom-left' | 'bottom-right'

/** Sounds made on the device, so an angle works before he has found any
 *  sound files. See sounds.ts. */
/** 'click' is the one offered (his ask 2026-12-17: a mouse click when a
 *  picture pops up); the others stay only for what already uses them - the
 *  reaction's switch (`switchSound`) - and are taken off every angle
 *  (`withClickSounds`). */
export type BuiltInSound = 'whoosh' | 'ding' | 'pop' | 'click'

export type SoundSource = { kind: 'built-in'; name: BuiltInSound } | { kind: 'file'; name: string; audio: Blob }

/** When a sound plays: as the video opens, whenever the brand is said, on
 *  words of his own, or whenever a picture comes up. */
export type SoundTrigger = { kind: 'start' } | { kind: 'brand' } | { kind: 'words'; words: string[] } | { kind: 'picture' }

/** Background music he uploaded, played under his voice - see music.ts. */
export interface AngleMusic {
  name: string
  audio: Blob
  level: MusicLevel
}

export interface AngleSound {
  id: string
  source: SoundSource
  trigger: SoundTrigger
  /** Relative to the sound as recorded. 0 plays it as it is. */
  volumeDb: number
}

/** A picture that comes up when he says certain words - a photo of Sydney
 *  Sweeney when he says her name. */
export interface PictureCue {
  id: string
  image: Blob
  /** What brings it up, e.g. "Sydney Sweeney". */
  words: string[]
  seconds: number
  position: LogoPosition
  /** Width, as a percentage of the video's width. */
  widthPct: number
  /** Dragged to a spot of his own (a picture put on by hand): its middle, as
   *  fractions of the frame. In place of `position`. */
  center?: { x: number; y: number }
}

/** A video from the bank as a look needs it: what brings it up, and its
 *  length and shape (the file is read only when it is said). */
export interface PopCue {
  id: string
  words: string[]
  seconds: number
  width: number
  height: number
}

/** A picture kept in the cutter's bank - a Claude, ChatGPT or Google logo -
 *  shared by every campaign, that comes up in any angle using the bank when
 *  he says its words. */
/** The spots a picture can take, as he picks them. */
export const PICTURE_SPOTS: { value: LogoPosition; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'middle', label: 'Middle' },
  { value: 'middle-left', label: 'Middle left' },
  { value: 'middle-right', label: 'Middle right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
]

export interface BankPicture {
  id: string
  image: Blob
  words: string[]
  addedAt: number
  /** Its own spot on the video (his ask, 2026-11-16: "the user can just
   *  modify where he would want his images to be placed"); unset, the
   *  campaign's picture bank spot. */
  position?: LogoPosition
  /** In one campaign's own picture bank (campaignBank.ts): shown first when
   *  he puts a picture on that campaign's video, and kept out of the shared
   *  bank. Absent: the shared picture bank, for every campaign. */
  campaignId?: string
  /** Put there by the CUTTER bot (supabase/functions/bot) at its full size:
   *  shrunk to video size by the first phone that takes it
   *  (campaignBank.shrinkBotPictures), and the mark goes. */
  fromBot?: boolean
}

export interface Headline {
  /** Empty means no headline. Each batch can change it before adding
   *  videos - this is only what the box starts with. */
  text: string
  /** Make each video's headline from the first thing he says in it, instead
   *  of this text. It is shown to him, to change, before the video is made. */
  fromFirstLine?: boolean
  seconds: number
  position: HeadlinePosition
  style: HeadlineStyle
  size: HeadlineSize
  /** The outline's colour, for the outline style: a #rrggbb. Default black. */
  outlineColor?: string
  /** The outline's thickness: thin, normal or thick. Default normal. */
  outlineWidth?: OutlineWidth
  /** Moved by hand on one video (withHeadlinePlace) - never saved on an
   *  angle. */
  place?: HeadlinePlace
  /** Instagram's look instead of TikTok's: a Trial reel copy only
   *  (trialLoop.trialAngle) - never saved on an angle. */
  font?: 'instagram'
}

export type OutlineWidth = 'thin' | 'normal' | 'thick'

export interface Angle {
  id: string
  name: string
  headline: Headline
  logo: {
    /** Whether this angle puts the campaign's logo up at all. */
    show: boolean
    seconds: number
    position: LogoPosition
    /** Width, as a percentage of the video's width. */
    widthPct: number
  }
  sounds: AngleSound[]
  pictures: PictureCue[]
  /** Pictures from the bank, and where they sit. One at a time: a newer one
   *  replaces the last. */
  bank: { use: boolean; position: LogoPosition; widthPct: number; seconds: number }
  /** Words that say a video is this angle, for sorting a day's videos. */
  recognize: string[]
  /** The logo, pictures and word-triggered sounds fire on the first mention
   *  only, or on every one. */
  mentions: 'first' | 'every'
  effects: AngleEffects
  /** The track this angle plays under his voice, if any. Each video can
   *  pick another, or none, before it is made. */
  music?: AngleMusic | null
  /** The campaign's own General angle, for its videos that fit none of its
   *  other angles - see generalAngle. Every campaign has one; it can be
   *  changed but not deleted. */
  general?: boolean
  /** A format (the Formats tab): takes he drops in for it are made with this
   *  look and joined with its clips. Never picked when sorting a day's
   *  videos - his takes go to it by hand. */
  isFormat?: boolean
}

export interface Campaign {
  id: string
  /** As he typed it. */
  name: string
  /** When it was made (ms), for listing campaigns newest first. Absent on
   *  campaigns made before 2026-11-24: their first video's date stands in. */
  createdAt?: number
  /** Null means no logo. */
  logo: Blob | null
  /** The brand's name as he says it, e.g. "Vertus". Brings the logo up, and
   *  is what the speech model is told to listen for. */
  brandWords: string[]
  angles: Angle[]
  /** The one built-in campaign for videos that belong to none: no brand, the
   *  picture bank, a headline from the first line. It cannot be deleted. */
  general?: boolean
  /** How its finished videos are posted - the brand's rules, shared by
   *  everyone signed in. Which accounts and at what times belong to each
   *  person's own Postiz, not here: see posting.ts. Absent until set. */
  posting?: CampaignPosting
  /** What its videos are: him talking to camera (cut, sorted by what he
   *  says), or a reaction - a clip of him reacting with the headline over
   *  it, then a clip of the product. Absent means talking head. */
  format?: CampaignFormat
  /** For a reaction campaign: the sound as it switches from the reaction to
   *  the product. Absent means a whoosh. */
  switchSound?: BuiltInSound | 'none'
  /** The Trial reels campaign (trialLoop.ts): made by the Trial reels
   *  screen, its batch a Trial loop - not shown in the Batch tab. */
  trial?: boolean
  /** The Tribe campaign (tribe.ts, his ask 2026-11-26): its videos are made,
   *  never posted, and kept - with their recording - until Tribe approves
   *  them. Shown purple. */
  tribe?: boolean
  /** Warm-up posts between its videos (2026-11-11 to 2026-12-15): no longer
   *  read - warm-ups are posted by hand now (WarmupView.tsx). Kept so old
   *  campaigns still read as they were saved. */
  warmups?: { categories: string[]; perWeek: number }
  updatedAt: number
}

export type CampaignFormat = 'talking' | 'reaction'

export const isReaction = (campaign: Campaign | undefined | null): boolean => campaign?.format === 'reaction'

/** The reaction campaigns he picks from (Videos, Reaction video) and a video
 *  with no talking is sorted into: never the Trial reels one, which is a
 *  reaction campaign only so its loop's videos are made like reactions
 *  (2026-11-15: it was offered first in Reaction video). */
export const reactionChoices = (campaigns: readonly Campaign[]): Campaign[] => campaigns.filter((c) => isReaction(c) && !c.trial)

/** A campaign's posting rules, the same for everyone who posts it. */
export interface CampaignPosting {
  /** Claude writes each caption from what he says in the video, or he
   *  pastes one per post (a brand's tracking caption). */
  caption: 'claude' | 'paste'
  /** The brand's own rules for captions, as he wrote them. */
  rules: string
  /** Hashtags every post carries, e.g. "#pumpfunpartner". */
  hashtags: string[]
  /** Who says a post can go: him, on the Posts screen; nobody - straight to
   *  Postiz; or the brand, after he sends it to them. */
  approval: 'me' | 'direct' | 'brand'
  /** A reminder the moment it goes live, to submit it to the brand. */
  remind: boolean
  /** Opt-in: after `afterDays` days he is reminded, with the post's link, to
   *  tap the platform's own Repost button. Absent or off means never. */
  repost?: { on: boolean; afterDays: number }
  /** Added to the caption of each kind of video - talking heads (an
   *  advanced post on MediaMaxing) and reactions (a basic one): hashtags, a
   *  line, or both (his ask, 2026-11-15). Absent or empty: nothing. */
  byKind?: { talking?: string; reaction?: string }
}

/** A video as the brand counts it: him talking, or a reaction. */
export type PostKind = 'talking' | 'reaction'

export const NO_POSTING: CampaignPosting = { caption: 'claude', rules: '', hashtags: [], approval: 'me', remind: false }

/** Everything one video gets, with the campaign and the angle resolved into
 *  one: what the render and the preview actually draw and play. */
export interface VideoLook {
  headline: Headline
  logo: {
    image: Blob | null
    words: string[]
    seconds: number
    position: LogoPosition
    widthPct: number
  }
  sounds: {
    id: string
    source: SoundSource
    trigger: { kind: 'start' } | { kind: 'words'; words: string[] } | { kind: 'picture' }
    volumeDb: number
  }[]
  pictures: PictureCue[]
  /** The bank's pictures this angle may use - none when it does not use the
   *  bank - and where they sit. */
  bankPictures: BankPicture[]
  bankPlacement: Omit<Angle['bank'], 'use'>
  /** The bank's videos this angle may use, to pop up when their words are
   *  said - none when it does not use the bank. */
  bankVideos: PopCue[]
  mentions: 'first' | 'every'
  effects: AngleEffects
  /** The brand's name, for effects that fire on it even when the logo is
   *  off. */
  brandWords: string[]
  /** Every word the pictures and bank videos are named by, whole bank, left
   *  out or not - findNamed's `taken` (moments.wordMoments). */
  nameWords?: string[]
}

export const LIMITS = {
  headlineSeconds: { min: 0.5, max: 15 },
  logoSeconds: { min: 0.5, max: 10 },
  logoWidthPct: { min: 5, max: 60 },
  volumeDb: { min: -30, max: 6 },
  headlineChars: 80,
  sounds: 6,
  pictures: 6,
  pictureSeconds: { min: 0.5, max: 10 },
  pictureWidthPct: { min: 10, max: 90 },
} as const

export const BUILT_IN_SOUNDS: { name: BuiltInSound; label: string }[] = [{ name: 'click', label: 'Click' }]

/** An angle's made-up sounds as they are now (his ask, 2026-12-17: "Completely
 *  remove the current sound effects ... replace the main one with a click,
 *  like a sort of mouse click, whenever an image pops up"): the pop becomes
 *  the click, the whoosh and the ding go. His own sound files stay. The same
 *  campaign back when nothing changed. */
export function withClickSounds(campaign: Campaign): Campaign {
  let changed = false
  const angles = campaign.angles.map((angle) => {
    let clicks = 0
    const sounds = angle.sounds.flatMap((sound): AngleSound[] => {
      if (sound.source.kind !== 'built-in') return [sound]
      if (sound.source.name !== 'click') changed = true
      if (sound.source.name !== 'click' && sound.source.name !== 'pop') return []
      // One click on the pictures, never two at once (his ask, 2026-12-17).
      if (sound.trigger.kind === 'picture' && ++clicks > 1) {
        changed = true
        return []
      }
      return sound.source.name === 'pop' ? [{ ...sound, source: { kind: 'built-in', name: 'click' } }] : [sound]
    })
    return sounds.length === angle.sounds.length && sounds.every((s, i) => s === angle.sounds[i]) ? angle : { ...angle, sounds }
  })
  return changed ? { ...campaign, angles } : campaign
}

/** An angle's format with every style knob at a sensible setting and no
 *  campaign content in it. */
export function blankAngle(id: string, name: string): Angle {
  return {
    id,
    name,
    // Outlined text, no box behind it: the look he asked for by default.
    headline: { text: '', seconds: 4, position: 'top', style: 'outline', size: 'medium' },
    logo: { show: true, seconds: 2.5, position: 'bottom-left', widthPct: 30 },
    sounds: [],
    pictures: [],
    bank: { ...NO_BANK },
    recognize: [],
    mentions: 'first',
    effects: { ...NO_EFFECTS },
  }
}

export const NO_BANK: Angle['bank'] = { use: false, position: 'top', widthPct: 50, seconds: 2 }

export const GENERAL_ID = 'general'

/** The built-in campaign for videos with no campaign in them. Its angle
 *  starts on the picture bank, a headline from the first line, and a pop
 *  whenever a picture comes up - all changeable, like any angle. */
export function generalCampaign(): Campaign {
  const angle = blankAngle(`${GENERAL_ID}-a1`, 'General')
  return {
    id: GENERAL_ID,
    name: 'General',
    logo: null,
    brandWords: [],
    general: true,
    updatedAt: 0,
    angles: [
      {
        ...angle,
        headline: { ...angle.headline, fromFirstLine: true },
        bank: { ...NO_BANK, use: true },
        sounds: [
          { id: `${GENERAL_ID}-s1`, source: { kind: 'built-in', name: 'click' }, trigger: { kind: 'picture' }, volumeDb: -6 },
        ],
      },
    ],
  }
}

/** A campaign's General angle: the brand's logo when its name is said, a
 *  headline from his first line, and the picture bank with a pop - the same
 *  start as the General campaign, with the brand on. Its id comes from the
 *  campaign's, so both phones on the shared login make the same one. */
export function generalAngle(campaign: Campaign): Angle {
  const angle = blankAngle(`${campaign.id}-general`, 'General')
  return {
    ...angle,
    general: true,
    headline: { ...angle.headline, fromFirstLine: true },
    bank: { ...NO_BANK, use: true },
    sounds: [
      { id: `${campaign.id}-general-s1`, source: { kind: 'built-in', name: 'click' }, trigger: { kind: 'picture' }, volumeDb: -6 },
    ],
  }
}

/** The campaign with its General angle, last, added if it has none yet.
 *  The General campaign is already general and gets no second one. */
export function withGeneralAngle(campaign: Campaign): Campaign {
  if (campaign.general || campaign.angles.some((a) => a.general)) return campaign
  return { ...campaign, angles: [...campaign.angles, generalAngle(campaign)] }
}

/** A picture cue as it starts: the picture he chose, no words yet, sat at
 *  the top, clear of his face. */
export function blankPicture(id: string, image: Blob): PictureCue {
  return { id, image, words: [], seconds: 2.5, position: 'top', widthPct: 55 }
}

/** A new campaign: blank, with one angle to start from. */
/** A new campaign has only its General angle: its videos need fit no angle,
 *  and more can be added whenever he wants. */
export function blankCampaign(id: string): Campaign {
  return withGeneralAngle({ id, name: '', logo: null, brandWords: [], angles: [], updatedAt: 0 })
}

/** A new angle that starts as a copy of another's format, so a second angle
 *  does not mean setting every knob again. */
export function copyAngle(from: Angle, id: string, name: string): Angle {
  return {
    ...from,
    id,
    name,
    // A copy of the General angle is an ordinary angle; a campaign has one
    // General.
    general: undefined,
    headline: { ...from.headline },
    logo: { ...from.logo },
    effects: { ...from.effects },
    bank: { ...from.bank },
    recognize: [...from.recognize],
    sounds: from.sounds.map((s) => ({ ...s, id: crypto.randomUUID() })),
    pictures: from.pictures.map((p) => ({ ...p, words: [...p.words], id: crypto.randomUUID() })),
  }
}

/** Splits what he typed into a words box - "Vertus, Virtus" - into the
 *  separate things to listen for. */
export function parseWordList(typed: string): string[] {
  const seen = new Set<string>()
  const words: string[] = []
  for (const part of typed.split(/[,\n]/)) {
    const word = part.trim().replace(/\s+/g, ' ')
    if (!word || seen.has(word.toLowerCase())) continue
    seen.add(word.toLowerCase())
    words.push(word)
  }
  return words
}

/** `defaults`: the effects for an angle that sets none (see defaultEffects.ts);
 *  null for none. */
export function videoLook(
  campaign: Campaign,
  angle: Angle,
  bank: BankPicture[] = [],
  defaults: AngleEffects | null = null,
  /** Picture ids left out of this one video. */
  skipPictures: readonly string[] = [],
  /** The video bank, less any left out of this one video. */
  videos: readonly PopCue[] = [],
): VideoLook {
  const logoOn = angle.logo.show && campaign.logo !== null
  return {
    headline: angle.headline,
    logo: {
      image: logoOn ? campaign.logo : null,
      words: logoOn ? campaign.brandWords : [],
      seconds: angle.logo.seconds,
      position: angle.logo.position,
      widthPct: angle.logo.widthPct,
    },
    sounds: angle.sounds.map((sound) => ({
      ...sound,
      trigger:
        sound.trigger.kind === 'brand'
          ? { kind: 'words' as const, words: campaign.brandWords }
          : sound.trigger,
    })),
    pictures: without(angle.pictures, skipPictures),
    // The campaign's own pictures always (his ask, 2026-11-27: a name on them
    // and "it pops up whenever I say the word"); the shared bank when the
    // angle uses it; never another campaign's.
    bankPictures: without(
      bank.filter((p) => (p.campaignId ? p.campaignId === campaign.id : angle.bank.use)),
      skipPictures,
    ),
    // Every word any picture or bank video is named by, left out or not: a
    // misspelling of one name never brings up another's (keywords.findNamed).
    nameWords: [...nameWords([...angle.pictures, ...bank, ...videos].map((p) => p.words))],
    bankPlacement: { position: angle.bank.position, widthPct: angle.bank.widthPct, seconds: angle.bank.seconds },
    bankVideos: angle.bank.use ? videos.filter((v) => v.words.length > 0) : [],
    mentions: angle.mentions,
    effects: effectsFor(angle.effects, defaults),
    brandWords: campaign.brandWords,
  }
}

function within(value: number, { min, max }: { min: number; max: number }): boolean {
  return Number.isFinite(value) && value >= min && value <= max
}

/** What is wrong with the campaign itself, in words he can act on. */
export function campaignProblems(campaign: Campaign): string[] {
  const problems: string[] = []
  if (!campaign.name.trim()) problems.push('Give the campaign a name.')
  if (campaign.logo && campaign.brandWords.length === 0) {
    problems.push('Type the brand name as you say it - that is what brings the logo up.')
  }
  if (campaign.brandWords.length === 0 && campaign.angles.some((a) => a.effects.brandHit !== 'off')) {
    problems.push('An angle punches in when you say the brand - type the brand name as you say it.')
  }
  const usesBrand = campaign.angles.some((a) => a.sounds.some((s) => s.trigger.kind === 'brand'))
  if (usesBrand && campaign.brandWords.length === 0) {
    problems.push('A sound plays when you say the brand - type the brand name as you say it.')
  }
  return problems
}

/** What is wrong with one angle. A campaign with a problem in any angle is
 *  never rendered: a bad setup should stop at the form, not halfway through
 *  someone's batch. */
/** The longest a headline can stay up in one video: the whole of it. */
export const HEADLINE_SECONDS_MOST = 3600

export function angleProblems(campaign: Campaign, angle: Angle): string[] {
  const problems: string[] = []
  if (!angle.name.trim()) problems.push('Give the angle a name.')
  const others = campaign.angles.filter((a) => a.id !== angle.id)
  if (others.some((a) => a.name.trim().toLowerCase() === angle.name.trim().toLowerCase())) {
    problems.push(`This campaign already has an angle called "${angle.name.trim()}".`)
  }

  const { headline, logo } = angle
  if (headline.text.length > LIMITS.headlineChars) {
    problems.push(`The headline is over ${LIMITS.headlineChars} characters - it won't fit on the screen.`)
  }
  // The campaign's slider goes to LIMITS.headlineSeconds.max; one video's
  // headline can be dragged to the video's end in its edit screen (his ask,
  // 2026-11-16), so a made video takes any length.
  if (!within(headline.seconds, { min: LIMITS.headlineSeconds.min, max: HEADLINE_SECONDS_MOST })) {
    problems.push(`The headline has to stay up at least ${LIMITS.headlineSeconds.min} seconds.`)
  }
  if (!within(logo.seconds, LIMITS.logoSeconds)) {
    problems.push(`The logo has to stay up between ${LIMITS.logoSeconds.min} and ${LIMITS.logoSeconds.max} seconds.`)
  }
  if (!within(logo.widthPct, LIMITS.logoWidthPct)) {
    problems.push(`The logo's width has to be between ${LIMITS.logoWidthPct.min}% and ${LIMITS.logoWidthPct.max}%.`)
  }
  if (angle.effects.brandHit !== 'off' && campaign.brandWords.length === 0) {
    problems.push('The brand punch-in needs the brand name - type it in the campaign.')
  }

  if (angle.sounds.length > LIMITS.sounds) problems.push(`At most ${LIMITS.sounds} sounds.`)
  angle.sounds.forEach((sound, i) => {
    const which = `Sound ${i + 1}`
    if (sound.trigger.kind === 'words' && sound.trigger.words.length === 0) {
      problems.push(`${which} plays on a word - say which word.`)
    }
    if (sound.trigger.kind === 'brand' && campaign.brandWords.length === 0) {
      problems.push(`${which} plays on the brand name, but the campaign has none typed in.`)
    }
    if (sound.trigger.kind === 'picture' && angle.pictures.length === 0 && !angle.bank.use) {
      problems.push(`${which} plays when a picture comes up, but this angle has no pictures and doesn't use the bank.`)
    }
    if (!within(sound.volumeDb, LIMITS.volumeDb)) {
      problems.push(`${which}'s volume has to be between ${LIMITS.volumeDb.min} and +${LIMITS.volumeDb.max} dB.`)
    }
    if (sound.source.kind === 'file' && sound.source.audio.size === 0) {
      problems.push(`${which}'s file is empty. Pick it again.`)
    }
  })

  if (angle.pictures.length > LIMITS.pictures) problems.push(`At most ${LIMITS.pictures} pictures.`)
  angle.pictures.forEach((picture, i) => {
    const which = `Picture ${i + 1}`
    if (picture.words.length === 0) problems.push(`${which} needs the words that bring it up.`)
    if (!within(picture.seconds, LIMITS.pictureSeconds)) {
      problems.push(`${which} has to stay up between ${LIMITS.pictureSeconds.min} and ${LIMITS.pictureSeconds.max} seconds.`)
    }
    if (!within(picture.widthPct, LIMITS.pictureWidthPct)) {
      problems.push(`${which}'s width has to be between ${LIMITS.pictureWidthPct.min}% and ${LIMITS.pictureWidthPct.max}%.`)
    }
    if (picture.image.size === 0) problems.push(`${which}'s image is empty. Pick it again.`)
  })
  if (angle.bank.use) {
    if (!within(angle.bank.seconds, LIMITS.pictureSeconds)) {
      problems.push(`A bank picture has to stay up between ${LIMITS.pictureSeconds.min} and ${LIMITS.pictureSeconds.max} seconds.`)
    }
    if (!within(angle.bank.widthPct, LIMITS.pictureWidthPct)) {
      problems.push(`The bank pictures' width has to be between ${LIMITS.pictureWidthPct.min}% and ${LIMITS.pictureWidthPct.max}%.`)
    }
  }
  return problems
}

/** Every word this video listens for - the brand, and any words a sound is
 *  set to. Empty means the speech model does not need to run at all, which
 *  is the lighter job on a phone. */
export function wordsToHear(look: VideoLook): string[] {
  const words = look.logo.image ? [...look.logo.words] : []
  if (look.effects.brandHit !== 'off') words.push(...look.brandWords)
  for (const sound of look.sounds) if (sound.trigger.kind === 'words') words.push(...sound.trigger.words)
  for (const picture of look.pictures) words.push(...picture.words)
  for (const picture of look.bankPictures) words.push(...picture.words)
  for (const video of look.bankVideos) words.push(...video.words)
  return [...new Map(words.map((w) => [w.toLowerCase(), w])).values()]
}

/** One line describing an angle, for the main screen. */
export function describeAngle(campaign: Campaign, angle: Angle, headlineText = angle.headline.text): string {
  const parts: string[] = []
  if (angle.headline.fromFirstLine) parts.push('Headline written from the video')
  else if (headlineText.trim()) parts.push(`Headline ${angle.headline.seconds}s`)
  if (campaign.logo && angle.logo.show && campaign.brandWords.length > 0) {
    parts.push(`Logo on "${campaign.brandWords.join('" / "')}"`)
  }
  if (angle.sounds.length > 0) parts.push(`${angle.sounds.length} sound${angle.sounds.length === 1 ? '' : 's'}`)
  if (angle.pictures.length > 0) parts.push(`${angle.pictures.length} picture${angle.pictures.length === 1 ? '' : 's'}`)
  if (angle.bank.use) parts.push('picture bank')
  const moves = [
    angle.effects.cutPunch !== 'off' && 'punch-ins',
    angle.effects.hookPush !== 'off' && 'push-in',
    angle.effects.brandHit !== 'off' && 'brand hit',
    angle.effects.logoPop && 'pop-in',
  ].filter(Boolean)
  if (moves.length > 0) parts.push(moves.join(', '))
  return parts.length > 0 ? parts.join(' · ') : 'Nothing added yet - only the pauses are cut'
}

// --- The first version --------------------------------------------------------

/** How a campaign was stored before angles: one format per campaign, with
 *  the logo's words kept on the format. */
export interface CampaignV1 {
  id: string
  name: string
  headline: Headline
  logo: { image: unknown; words: string[]; seconds: number; position: LogoPosition; widthPct: number }
  sounds: { id: string; source: unknown; trigger: { kind: 'start' } | { kind: 'words'; words: string[] }; volumeDb: number }[]
  mentions: 'first' | 'every'
  updatedAt: number
}

/** The id the one angle of an upgraded campaign gets - fixed, so a video
 *  queued before the upgrade can find it. */
export function firstAngleId(campaignId: string): string {
  return `${campaignId}-a1`
}

/** Turns a campaign set up before angles into one with a single angle, "Angle
 *  1", holding exactly the format it had. A sound that played on the logo's
 *  own words becomes a sound on the brand name, which is what it was. Works
 *  on stored rows, so the files stay in whatever form they were stored in. */
export function upgradeV1<File>(row: CampaignV1): Omit<Campaign, 'logo' | 'angles'> & {
  logo: File | null
  angles: (Omit<Angle, 'sounds' | 'pictures'> & {
    sounds: (Omit<AngleSound, 'source'> & { source: unknown })[]
    pictures: never[]
  })[]
} {
  const brand = new Set(row.logo.words.map((w) => w.toLowerCase()))
  const sameAsBrand = (words: string[]) =>
    words.length > 0 && words.length === brand.size && words.every((w) => brand.has(w.toLowerCase()))
  return {
    id: row.id,
    name: row.name,
    logo: (row.logo.image as File | null) ?? null,
    brandWords: row.logo.words,
    updatedAt: row.updatedAt,
    angles: [
      {
        id: firstAngleId(row.id),
        name: 'Angle 1',
        headline: row.headline,
        logo: { show: true, seconds: row.logo.seconds, position: row.logo.position, widthPct: row.logo.widthPct },
        sounds: row.sounds.map((s) => ({
          ...s,
          trigger: s.trigger.kind === 'words' && sameAsBrand(s.trigger.words) ? { kind: 'brand' as const } : s.trigger,
        })),
        pictures: [],
        bank: { ...NO_BANK },
        recognize: [],
        mentions: row.mentions,
        effects: { ...NO_EFFECTS },
      },
    ],
  }
}
