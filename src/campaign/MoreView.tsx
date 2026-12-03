// More: what is set up once and changed now and then - campaigns,
// the bank, settings - and the plain cutter. Out of the tab bar so the five
// tabs left are the day's work, each big enough to read (2026-11-02).

import type { ReactNode } from 'react'

import { BatchIcon, CampaignsIcon, ChevronLeft, ChevronRight, MotionIcon, PicturesIcon, SettingsIcon, VideosIcon } from './icons'
import type { Tab } from './TabBar'

interface Row {
  tab: Tab
  icon: ReactNode
  /** Its icon tile's colour. */
  hue: number
  name: string
  line: string
  /** Something waiting for him there. */
  warn?: boolean
}

export function MoreView({
  campaigns,
  onOpen,
  workToLose,
  trialReels = false,
  unnamedPictures = 0,
}: {
  /** Pictures in a bank still without a name (BankView "Name these"). */
  unnamedPictures?: number
  /** How many campaigns there are, to say so. */
  campaigns: number
  /** Trial reels are on for this login (postiz profile `trialReels`). */
  trialReels?: boolean
  onOpen: (tab: Tab) => void
  /** What leaving for the plain cutter would stop, if anything. */
  workToLose: () => Promise<string | null>
}) {
  const rows: Row[] = [
    { tab: 'campaigns', icon: <CampaignsIcon />, hue: 258, name: 'Campaigns', line: `${campaigns} campaign${campaigns === 1 ? '' : 's'} · brands, accounts, times` },
    { tab: 'variations', icon: <BatchIcon />, hue: 285, name: 'Variations', line: 'Every hook with every body - kept on your phone, never posted' },
    { tab: 'motion', icon: <MotionIcon />, hue: 320, name: 'Motion graphics', line: 'Claude plans graphics around you' },
    ...(trialReels ? [{ tab: 'trial' as const, icon: <BatchIcon />, hue: 25, name: 'Trial reels', line: 'Viral reels for people who don’t follow you' }] : []),
    { tab: 'warmups', icon: <VideosIcon />, hue: 150, name: 'Warm-ups', line: 'Quick posts that keep accounts warm' },
    {
      tab: 'pictures',
      icon: <PicturesIcon />,
      hue: 45,
      name: 'Bank',
      line: unnamedPictures > 0 ? `${unnamedPictures} picture${unnamedPictures === 1 ? ' needs' : 's need'} a name - tap to add it` : 'Pictures, videos and songs',
      warn: unnamedPictures > 0,
    },
    { tab: 'settings', icon: <SettingsIcon />, hue: 230, name: 'Settings', line: 'Posting, people, server, defaults' },
  ]
  const leave = async (to = '/#cut') => {
    const warning = await workToLose().catch(() => null)
    if (warning && !window.confirm(warning)) return
    window.location.href = to
  }
  return (
    <section className="screen more">
      <div className="screen-head">
        <h1>More</h1>
      </div>
      <div className="brand-line">
        <img src="/ugc-roadmap-192.png" alt="" width={40} height={40} />
        <span>
          <span className="row-name">UGC Roadmap</span>
          <span className="row-line">The Cutter</span>
        </span>
      </div>
      <ul className="rows group more-rows">
        {rows.map((r) => (
          <li key={r.tab}>
            <button type="button" className="row-link" onClick={() => onOpen(r.tab)}>
              <span className="more-icon" style={{ ['--hue' as string]: String(r.hue) }}>
                {r.icon}
              </span>
              <span className="row-text">
                <span className="row-name">{r.name}</span>
                <span className={`row-line${r.warn ? ' warn-text' : ''}`}>{r.line}</span>
              </span>
              <ChevronRight />
            </button>
          </li>
        ))}
      </ul>
      <ul className="rows group more-rows">
        <li>
          <button type="button" className="row-link" onClick={() => void leave()}>
            <span className="more-icon" style={{ ['--hue' as string]: '0' }}>
              <VideosIcon />
            </span>
            <span className="row-text">
              <span className="row-name">Cut only</span>
              <span className="row-line">Just take the silences out</span>
            </span>
            <ChevronRight />
          </button>
        </li>
        {/* The teleprompter, a test for now (his ask, 2026-12-04: "if I
            don't like it, we can remove it"): prompter.html. */}
        <li>
          <button type="button" className="row-link" onClick={() => void leave('/prompter.html')}>
            <span className="more-icon" style={{ ['--hue' as string]: '200' }}>
              <MotionIcon />
            </span>
            <span className="row-text">
              <span className="row-name">Teleprompter · test</span>
              <span className="row-line">Your script in a small window over the Camera app</span>
            </span>
            <ChevronRight />
          </button>
        </li>
      </ul>
    </section>
  )
}

/** "‹ More" at the top of a screen reached from More. */
export function BackToMore({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className="back" onClick={onBack}>
      <ChevronLeft /> More
    </button>
  )
}

