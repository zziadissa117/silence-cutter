# AGENTS.md

Instructions for coding agents (Codex, Claude Code). Full map:
`ARCHITECTURE.md`. Keep both updated when structure changes.

## What it is

Phone-first PWA: cuts silences/"um"s out of talking-head video on-device, brands
it per campaign, posts it to social platforms via Postiz. Vite + React + TS,
Dexie, `mediabunny` (WebCodecs), Supabase (Postgres + 2 Edge Functions), Netlify.
**No ffmpeg/ffprobe** in the app: inspect media with `mediabunny` track metadata (only `engine/`, on a server, uses ffmpeg).

## The rule behind every feature: least input, most output

He makes thousands of videos a month (25 posts a day). Every tap, number or
choice the app asks of him is paid again every day; the program's time is free.

- The app works things out itself: from the footage, what was made and posted
  before, the accounts, the clock. Never ask him to type a value the program
  could measure or decide (seconds, sizes, levels, times, counts).
- A setting is the last resort: a default that is right without being touched,
  shown only when there is truly no way to decide it.
- Two more hours of building to save him one second a day is worth it. Take the
  automatic version even when it is much more work.
- Anything he still sets by hand is a candidate to automate; say so when you see one.

## Commands

```
npm ci --ignore-scripts
npm run dev | npm test | npx tsc -b | npm run lint | npm run build
git checkout tsconfig.tsbuildinfo   # after builds (tracked file)
```

Shipping is done from the owner's Mac: `./deploy.sh` ships the app (Netlify login
only, no Supabase); `./deploy-server.sh` ships the `postiz` and `cutter` functions
(`--no-verify-jwt`), and `deploy.sh` says when it is needed. When a change touches
`supabase/functions`, say "Needs deploying: run ./deploy-server.sh" in the CHANGELOG.

## Rule zero: the Cutter's cut is frozen

This file (with `CLAUDE.md`) is the single source of truth: when anything else -
an old commit, a comment, a plan - disagrees with it, this file wins.

The way the Cutter cuts and captions his talking videos works as he wants it.
**Never change it unless he asks for that exact change in his own words.** A
request about batches, drop-ins, the server or any other feature is never
permission to touch it. (2026-11-15: a "small" change to the silence line made
for his voice setup made every video cut and caption worse; he had to ask for
it back.)

- Frozen: `campaign/plan.ts` (`planCampaignCut`), `campaign/pipeline.ts`
  (`listen`), `cuts.ts`, `noiseCuts.ts`, `umFind.ts`, `voiceProfile.withProfile`,
  `timedWords.ts`, `heardLoops.ts`, `captions.ts` word timing, `media/audio.ts`,
  `media/silenceMath.ts`, `media/fillerWords.ts`, `media/transcribe*.ts`,
  `media/speechLanguage.ts`, and the plain cutter (`media/silenceCut.ts`,
  `App.tsx`). Their settings and numbers too: thresholds, gaps, padding,
  models, prompts.
- Batches (and any other feature) that need to cut differently get **their own
  version** in their own file - e.g. `voiceSpan.ts`, `montageRender.ts`,
  `prepareDrop.ts`, `talkCaptions.ts` - which may call the Cutter's code but
  never edits it or passes it a new option that changes what it does.
- A real bug in the frozen code (a crash, a hang): fix only that, the smallest
  change, and say in the CHANGELOG exactly what could cut or caption
  differently. Anything bigger: ask him first.
- When he says cutting or captions got worse, look in `git log` on the files
  above first and put back what changed.

## Hard rules

1. **Security first.** The login gate (`campaign/LoginGate.tsx`) is the front
   door; the server is the lock. Never add a route, table grant or function
   action that exposes data without a valid cutter login token (the two
   server-to-server exceptions: `tick`, by its `cutter_config` secret, and
   `channels`, by the project's service key - see ARCHITECTURE.md; and the
   CUTTER bot's function `bot`, by the owner's own revocable bot link, his OK
   2026-12-13). Never add
   another way to make a login: the only one is the owner's one-time sign-in link
   (cutter `invite` / `accept-invite`, his OK 2026-10-29) - no sign-up, no `create`. All `cutter_*` tables: RLS on, **no policies, no anon/authenticated
   privileges**. Secrets (Postiz/Anthropic keys, admin password) never go in code,
   the client, or git.
2. `supabase/functions/cutter/index.ts` in the repo is the deployed source of
   record. Deploying anything older reopens signup.
3. Show any SQL migration to the owner and wait for OK before applying it. The
   Supabase MCP `apply_migration`/`execute_sql` tool hangs on statements containing
   `delete`/`drop`; those are run by hand in the SQL editor.
4. Videos never leave the phone except as the finished MP4 to Postiz, and the
   campaign bank sent to **the engine** (`engine/`, OK'd by the owner) when he
   makes a batch there, or to **the Cutter server** (`server/`, his own Railway,
   asked for by him 2026-10-20) once it is connected - and, since his OK on
   2026-11-04, his talking-video recordings to that same server of his, to be
   listened to and made there (`talkOrder.ts`) - and, since his OK on
   2026-11-28, the product clips (and step pictures) of a format he
   shares with everyone (since 2026-11-29 one format at a time, kept until
   he stops sharing it), through the cutter-files storage under
   `share/<id>/` (`batchShare.ts`; never a clip of him). Never upload a raw recording anywhere else.
5. Local-first: every change lands on the phone at once and syncs in the
   background; nothing waits on the network except first sign-in and posting.
6. One page runs at a time. Do not auto-update the service worker.
7. The plain cutter (`media/silenceCut.ts`, `App.tsx`) must keep working
   unchanged; `campaign/*` render files are siblings, not edits of it.
8. Idempotency everywhere: a video has a client key; sending twice must make one post.
9. No new dependencies without asking.

## Where things are

- Render: `src/campaign/{pipeline,plan,render,reactionRender,montageRender,joinRender}.ts`
- Pauses under a sound that never stops (a TikTok green screen video behind him): a 6 s+ kept stretch with no pause found is cut by the gaps between his words (`backgroundCut.ts`, in `plan.planCampaignCut` - his ask 2026-12-05); a pause of 0.8 s+ the sound found is always cut at the end, whatever the words put back, 0.25 s kept each side, a sounded word inside kept (`surePauses`, `without`)
- His voice measured once per person and mic (Settings -> Your voice): `VoiceSetup.tsx`, `voiceProfile.ts` (`withProfile` in `plan.planCampaignCut`); "um"s found by their sound, heard again, cut and listed (captions `UmFlags`, CutCheck kind `um`); off with Settings -> Cutting "Find the "um"s by their sound" (`umSetting.ts`, `plan` `noUms`, orders `ums`): `umFind.ts`
- Audio: `voice.ts`, `music.ts`, `sounds.ts`; captions `captions.ts`; headline `overlay.ts`, `look.ts`; effects `effects.ts`
- English or French, told from each video by itself (`media/speechLanguage.ts`, `transcribe.detectLanguage`, the multilingual `whisper-tiny` in `transcribe.worker.ts`; `plan.language`, `plan.frenchWords`); French skips the English letter aligner; Claude's captions, caption check, headline and motion graphics write in the language he speaks
- A batch's songs per format (a song marked for some formats only, `BankFile.formats`; `batch.songsOf`, `withSongFormat`; BatchView Music list's format taps); made-up hearing (one phrase looping) left out: `heardLoops.ts` (`plan.planCampaignCut`)
- Music bank, one per login (the owner's `song:<id>`, others `song@<space>:<id>` in `cutter_config`, files `music/<sha>` in `cutter-files`); the owner's new songs and a new student's start copied into every student's bank (`cutter/songs.shareRows`, `index.ts shareWithStudents`): `musicBank.ts` (`syncSongs`, `ensureSong`), `MusicBankView.tsx`, server `cutter/songs.ts`
- What comes up by itself (angle pictures, picture bank, bank videos) is on the edit screen's timeline as his own items; once an edit is kept the video is exactly the timeline (`day.picturesByHand`, `CampaignApp.autoOverlaysFor`/`editorOverlays`/`skipOf`)
- Edit screen like TikTok's (dark; timeline of what plays: clips of frames `filmstrip.ts` with arrows to trim, no words under them, bars for text/overlays, toolbar along the bottom - Overlay, Sound, Extra edits (Pop-in and Zooms in the toolbar's own row behind a Back), Check N - one panel open at a time (`CutsEditor` `panel`; his ask 2026-12-15: no Text, Captions or Headline tiles); drag/pinch the headline (tapped on the video or on its bar - its bar takes the playhead to it when past it), its words typed right on the video (Edit, or a second tap on it: `CutsEditor` `HeadlineTyping`, docked just above the keyboard when the keyboard would cover it; `CampaignApp.headlineEditFor` `onText`/`onTextDone`; no headline box under the timeline since 2026-12-15 - a video with none gets one on the questions page), his words (Overlay's first choice, Words), an Overlay picture or video (a video muted unless its Sound on, `ManualPicture.withSound`, mixed in by `pipeline` as a hand sound); a red + on each cut brings it back, `bringBack`; Play drawn by the Cutter like TikTok's editor - frames decoded ahead onto a canvas, his sound clip after clip on one audio clock, straight through every cut - `previewPlayer.ts`, `playClock.ts`; the phone's player (`editPlay.ts`) only where that fails): `CutsEditor.tsx`, `manualPictures.ts` (`day.overlays`), `headlinePlace.ts`; drawn in `render.ts` (`texts`, `overlays`); questions before it: `CheckQuestions.tsx` - Claude's caption check starts the moment it opens (his ask 2026-12-15: `captionCheck.ts` `CaptionChecks`, one check per video + campaign + angle + phrases, never asked or paid twice, started again when Goes to / the headline emptied or written / the hook change it, a few at a time; the edit screen takes its answer - `CaptionReview` `asked`; `CampaignApp.startChecks`, `askHook`); the edit screen's Back goes back to the questions page it came from - that video and the rest of its round, all he did kept, Claude not asked again; any other way in (a set-up row's Edit, the Timeline editor, Edit again, Trybe) Back is the list (his ask 2026-12-15: `editRoundTrip.ts` `backFromEdit`, `CampaignApp` `fromQuestions`); after it the questions page ticks the pictures as on the timeline (`questionPictures`/`questionSkipped`, `setSkipPicture` on a kept edit) and a new Goes to swaps the old campaign's for the new one's (`forNewPlace` in `chooseFor`); captions on the hook asked there and switched on the edit screen too - above Approve on the quick check, at the top of the captions' sheet (his ask 2026-12-15; `hookChoice.ts` `rememberHookChoice`/`switchHookCaptions`/`wordsToCheck` - kept per set of phrases shown, `checkingFor` - `CampaignApp.setHookCaptions`, `EditScreen` `hook`, `CaptionReview` `HookSwitch`)
- A clip's Speed in the edit screen (0.5x-3x, pitch kept): `cuts.Part.speed` on the kept part (`speedOf`, `keptLength`, `joinParts`, `frameSlots`); every raw-to-finished clock is speed-aware (`cuts.outputTime`, `captions.cutTime`, `timeline.MomentPlacer`); `render.ts` drops/holds frames and stretches the part's sound with `timeStretch.ts` (WSOLA)
- Captions' phrases, on every caption check and in the edit screen: a see-through sheet over the screen, half or three quarters, closed and opened (the up arrow over the toolbar), kept as he leaves it, on the keyboard while typing; in the edit screen the caption style and size are two short rows at its bottom, put away while typing (his ask 2026-12-15; `CaptionReview` `lookInSheet`, `CaptionSheet` `foot`): `CaptionSheet.tsx`, `CaptionReview` (`sheet`), `EditScreen`
- Sounds in the edit screen (Sound tool: sound effects bank, the Cutter's effects, music bank, his phone): `SoundPicker.tsx`, `manualPictures.SoundSource`, `render.ts` `sounds`; sound effects bank = music bank songs with `sfx` (`MusicBankView.tsx`, server `cutter/songs.ts`)
- Videos before/after/in the middle (at a phrase): `clips.ts`, `cueClips.ts`, `ClipRow.tsx`, `ClipsField.tsx`
- One video, new songs (Batch tab: the same video posted again with other songs, picture untouched): `CopiesCard.tsx`, `copyTalk.ts`, `songSwap.ts`; planned by `batchRun.planCopies` (`BatchBank.copies`/`copiesMade`)
- Split screen format (his friend's soccer reel: reaction on top over a match clip, then him at the computer over the product; title, "+$" on the goal found from the match clip's sound, step lines on the middle line, music with its drop on the goal): `splitScreen.ts`, `splitRender.ts`, `SplitLines.tsx`, `batch.formatBank` kind `split` (`BankFile.role` under/desk), `BatchView.splitBody`, `pipeline.makeSplit`
- 3-2-1 (batch format kind `countdown`, his ask 2026-12-13; square 1080 x 1080 only): his countdown (3-2-1 on his fingers, snap) under a black title band, silent; then a take of him doing the work on top, his screen recording under him with its own sound (its sound effects), the numbered step in a black band in the middle changing on each sound effect, a stopwatch from his timer asset's digits (`assets/timer-digits.png`) stopped on the call to action; music only when turned on - `countdown.ts` (`findMarks`, `bandAt`, `timerAt`, `stopwatch`), `countdownRender.ts`, `pipeline.makeCountdown`, `CountdownCard.tsx` (steps + CTA, each recording's step marks to check: `BankFile.marks`/`marksChecked`), `BatchView.countdownBody`, `BatchFormat.countSteps/cta`, `BankFile.role` 'face'
- DM (batch format kind `dm`, his ask 2026-12-15; 9:16): him typing at his laptop full screen, the title on top, his chat video over him (`dmHook.CHAT_PLACE`), as long as the chat, both sounds kept; then him watching on top, a take every ~7 s, and his screen recording under him (its own sound, steps burned in) (`faceTurns`); his end clip with the call to action (or the CTA over the last seconds); music only when turned on - `dmHook.ts`, `dmRender.ts`, `pipeline.makeDm`, `batch.formatBank` kind `dm` (`BankFile.role` 'chat'/'face'/'end'), `BatchView.dmBody`
- Two of you (batch format kind `twin`, one script per format: a left take and a right take from one tripod talking to each other; every left take with every right take, each pair one video, made once; never part of the batch's run, never posted, no Claude - like Trybe: "Make them now" on its card makes every pair not made yet, first in line, kept on the phone in the card's grid and in the Trybe tab under its campaign's name (`holdTribeVideo`, `TribeView` `campaignName`), Edit captions there (`TribeView` `onEditCaptions` -> `BatchView` `openCaptions`), older ones moved in once (`store.tribeKept`) to watch and save; screen recordings never given a side (`twinDrop.withSides`) (`twinMake.ts` `twinVideos`/`pairsToMake`/`pairCombo`, `JobBatch.kept`, `TwinMade.tsx`, `batchRun.liveFormats` leaves it out); captions fixed per take - a take's Captions or a made video's Edit captions, kept on the take (`captions`, `checked`), its made videos made again (`TwinCaptions.tsx`, `BatchView.remakeWith`); the card says when all are made and how many one more take adds; each take heard once in the background at drop, words kept on the take `BankFile.captions` - `BatchView.hearTakes`): `twin.ts` (turns, `conversation` in any order - the side not talking frozen on one frame, `seamColumn`, `pairTakes`), his LEFT:/RIGHT: script deciding the whole video - order, each line whole in each take, (pause) kept, [CUT TO SCREEN RECORDING] over a screen recording (`BankFile.role` 'screen', one per video) - `twinScript.ts` (`parseTwinScript`, `turnsByScript`, `byScript`), `twinRender.ts`, `pipeline.makeTwin`, `twinDrop.ts` (side by face, words, script, filmed time, sync), `BatchFormat.scripts/pairs/texts/overlays`, `BankFile.role` left/right, `batchRun.videoOf` `twin`, `BatchView.twinBody`
- Green screen (Batch "The product: Behind you"): `cutout.ts` (once per reaction), `greenScreenRender.ts` (product steps one after another; a talking reaction keeps his voice)
- Formats shared with everyone (a format's card on the Batch tab, "Share with everyone", main login only; every login's Settings -> Shared formats, kept there, each added to a campaign of theirs with a tap - never by itself - as their own copy to change as they like (his words 2026-12-10), only to a campaign on the Batch tab, opened there at once on its steps (`CampaignApp`/`BatchView` `openCopy`, `BatchFormat.sharedBy`), a copy of an older share known by `sharedBefore`/`versionsOf`): one format, its product steps and rules - never a video of his, product clips included (his ask 2026-12-07, `stepsOnly`, also on formats shared before): `batchShare.ts` (`packFormat`, `shareFormat`, `sharedFormats`, `addSharedFormat`; `BatchFormat.sharedAs`/`sharedFrom`), `ShareFormat.tsx`; server `cutter/shares.ts` + `share-start`/`format-publish`/`format-unshare`/`formats-shared`/`share-urls` in `cutter/index.ts` (cutter_config `sharedformat:<id>`, files `share/<id>/<key>`, gone when he stops sharing it)
- One batch per account, made of formats (reaction, talking head, green screen - several of each): `batch.ts` `BatchFormat`, `BankFile.formats`/`BatchStep.formats`, `withFormats` (old banks), `formatBank`, `turnsFor`; `batchRun.planFormats`; Batch tab format cards `BatchView.formatCard`
- Batch keeps going (Videos a day + Start, no days): `batchRun.ts` (`runSlots`, `planVideos`, `topUp`; Batch tab and `CampaignApp` top up); more each day: `perDayOn` (`growth`, `growthFrom`); or some days of the week, the same number on each (`BatchBank.week` days + each, `batch.weekPlan`/`weekShare`, BatchView "How often"); what it is doing, at the top of the Batch tab: `batchNow.ts` (`batchState`, `statusDays`; "Waiting its turn" behind his own video, `behind`), `BatchStatus.tsx`; Start says why it made nothing (`topUp` `onNothing`); Make now (`BatchView.makeNow`: `batchRun.letGo` a stuck top-up, `CampaignApp` `rush` puts the batch first in the phone's line); times spread evenly around the clock: `window.ts` `evenTimes` (`posting.batchTimesOn`), what is scheduled moved to even times: server `postiz/respread.ts` + `respreadBatches` in `postiz/index.ts`, phone `keepEven.ts`
- Campaign tracker (Videos tab, under Record: the week from Monday, a line per campaign, a box a day - yellow scheduled, blue posted, purple to approve, red didn't go out, pale yellow the batch makes it): `WeekTracker.tsx`, `trackerLines.ts` (a running batch's days to come), `posting.loadWeek`; server action `week`, `postiz/tracker.ts`
- Analytics tab (the last 30 days of views adding up, on top: `Overview.tsx` `monthOf`/`Climb`, server `postiz/month.ts`; views per video, trend, "ready for more a day?"): `analytics.ts`, `AnalyticsView.tsx`; server `postiz/views.ts` (one account read per tick, cache in `cutter_config` `views:<profile>`); when to post and what works: `WhatWorks.tsx`, `batchFavour.ts` (Use the best hooks), server `postiz/bestHours.ts`, `postiz/hookInsights.ts`; accounts that stopped getting views `postiz/deadAccounts.ts` (`TroubleCard`); new headlines like the best `postiz/headlineIdeas.ts`
- "Change the format now" (Analytics: Under-1k alarm, a tap per campaign, `settings.formatAlarm`): a watched campaign's video under 1k views when first read a day in buzzes him and puts its account in red on top of Analytics and on the Videos tab until "I changed it" (or a newer video gets 1k): server `postiz/lowViews.ts` (`nextAlarms`, `watchFormats` each tick, `cutter_config` `lowviews:<profile>`, actions `format-alarm`/`format-changed`, insights `formatAlarms`), phone `FormatAlarm.tsx`
- Variations (More -> Variations: every hook once with every body, kept on the phone in a grid, saved to it, never posted): `variations.ts` (`allVariations`, `variationVideos`), `VariationsPanel.tsx`, the Batch screen in its mode (`BatchView` `variations`), bank `BatchBank.variations` (`store.loadBatchBank(id, true)`), jobs `JobBatch.variation` (held, never sent, left out of every batch count)
- Formats tab (script lines -> takes of each -> Make mixes them -> made -> kept -> saved for the brand -> scheduled): `formats.ts` (`mixesOf`, `afterMixing`), `FormatsView.tsx`; formats are angles with `isFormat`, their script `store.loadFormatScript` (takes in the bank), videos are jobs with `forFormat` + `formatMix` (`CampaignApp.makeFormat/joinFirst/holdFormat/scheduleFormat`, `store.holdMade/heldVideos`); server `batch.approvalFor` (`meta.scheduled`)
- Motion graphics (More -> Motion graphics: Claude's storyboard from his words, plan screen with stills + chat, then
  made in render.ts `motion`): `MotionView.tsx`, `motion/draw.ts` (the board and parts, drawn per frame),
  `motion/track.ts` (word numbers -> the video's clock), `motion/make.ts`, `motion/session.ts`, `motion/frames.ts`;
  two looks: board (`draw.ts`; pop cards over his face between boards, confetti; drawings `motion/icons.ts` drawn on and moving) and glass (Format 2: `motion/glass.ts` - everything inside the middle square `squareOf`, frosted cards over his face / low / side / behind him beside his head via `motion/liveCutout.ts` `behindBox`, four entrances, the steps light screen, a compare card (theirs crossed out vs his ticked), title, call to action always), picked in `motion/FormatPicker.tsx`; captions are the Cutter's own in every look; sound effects are his own from the music bank's Sound effects, matched by name (`sfx.bankSounds`); caption check before the plan (`MotionView.CaptionCheck`); on the plan screen Play draws it live over his video (`MotionView.drawLive`) and a tapped moment's words are changed or it is taken out by hand (`motion/editPlan.ts`); the shot's moves (push-in, cuts, punch-ins as big moments land) `motion/camera.ts`;
  server `postiz/motion.ts` (prompt, schema, `cleanStoryboard`), action `motion-plan`
- Warm-ups (More -> Warm-ups: shared ideas to film in seconds - headline, sound, length; anyone adds, the owner approves; partners first): `WarmupView.tsx`, `warmups.ts`; server `cutter/warmups.ts` + `warmupAction` in `cutter/index.ts` (rows `warmup:` / `warmcat:`, files `warmup/<sha>`, People `partner`); filming `WarmupFilm.tsx`, `warmupMake.ts`; posting `warmupPlan.ts`, `warmupSend.ts` (server `postiz/batch.warmupOf`); cold accounts `ColdWarmup.tsx`
- Trial reels (admins: the owner's login and the ones he turns on in People): `trialLoop.ts` (a batch of layout
  `trial` - the viral reels, how each copy differs), `viralReel.ts` (where the reel starts, its sound, a still),
  `TrialView.tsx` (More -> Trial reels); never the same copy twice (`copyKey`: words, place, sound, length), micro cut `cutFor` (montageRender `cutOut`), headline nudged `nudgeFor`, Instagram-looking font `TrialLook.font` (Inter, `headlineFont.INSTAGRAM_FAMILY`); talking clips (one cut clip, same captions, a headline and song per copy): `TrialTalkStart.tsx`, `trialTalk.ts`, `trialLoop.TrialTalk`, server `postiz/trialHeadlines.ts` (`trial-headlines`); server `postiz/trial.ts` (`trialAllowed`, `trial-read`, Instagram's trial
  limit learned), `settingsFor` (`is_trial_reel`), cutter `trial`; research in `docs/TRIAL_REELS_AND_ORIGINALITY.md`;
  a login for Trial reels only: People tick -> cutter `invite only:'trial'`, cutter_config `trial-only`, postiz `trialOnly` refuses other posts, phone shell in `CampaignApp`
- A talking head batch's captions: its talking clip and each talked-over product step, heard once per clip (`talkCaptions.ts`, montageRender `captions.steps`) at the height set per format (`BatchFormat.captionY`, `CaptionHeight.tsx`, `captions.CaptionSpot`), full phrases unless he picks another look (`batch.batchCaptionLook`; the phone's look sent to the server as `BatchBank.cutterCaptions`); with "Use edits in hooks" off the hook plays as filmed - nothing over it, the music and headline from the first product step (montageRender `rawFirst`, `musicFrom`); no long pause where clips meet - each from just before his first word to just after his last (`voiceSpan.ts`, montageRender `joinTight`); its clips (dropped in all at once, a step's + Add, his hooks unless `BatchFormat.rawHooks`) cut exactly like his talking videos - his preset, his voices (`voiceProfile.voicesHere`, sent to the server), the campaign's zooms - then checked one by one before any video uses them (where it goes + the Cutter's caption check, `BankFile.captions`); the drop-in checklist first (cut / zoom / captions / music / headline / mirror, remembered per format: `dropQueue.choicesOf`; zooms on an uncut clip between its phrases `prepareDrop.phrasePieces`; as filmed `BankFile.ownCut`, flipped `BankFile.mirror` - montageRender `asGiven`/`mirrored`; a silent clip kept as filmed, never a hook; each clip's check has its Timeline - the recording kept on the phone until checked, `ToCheck.source`, re-made by `prepareDrop.recut`, `CutsEditor cutsOnly`; every clip listed on the format's card in play order, a tap opens it - plays whole, ‹ ›, Length (its timeline, from the recording kept with the clip: `BankFile.source`), Speed, Mirror, Move, Captions, Replace, Remove: `TalkClips.tsx`, `ClipEditor.tsx`, `clipEdit.ts` (`remakeClip`, `swapClip`), `dropQueue.withClip`, `dropInto(..., replaces)`, `DropCheck startWith`; the format's speed for every clip, made in the background: `BatchFormat.speed`, `TalkClips.SpeedRunner`); clips already in the batch checked again - the ones he hasn't, those that sound like another step first (`dropQueue.clipsOfFormat`, `soundsElsewhere`, `queueRecheck`, `BankFile.checked`): `DropIn.tsx` (engine, `dropInto`), `dropQueue.ts`, `DropCheck.tsx`, `prepareDrop.ts`, `stepMatch.ts` (`BatchStep.heard` learns his wording); on the Cutter server when it is up (`talkOrder.DropOrder`, `serverTalk.runDrop`, server `/files/:id` and `PUT /local/files/:id`)
- A talking head step's caption script (`BatchStep.script`, set in `TalkClips`): each clip's heard words lined up against it, misheard words respelled, real differences kept and shown (`captionScript.fitToScript`); the clips that match approved in one tap (`ScriptCheck.tsx`, from `DropIn`)
- A batch synced to a song's beat drop (per song `BatchBank.beatDrops`, marked in `BeatDropPicker.tsx`; per format `BatchFormat.syncDrop`): `beatDrop.ts` `songStart` -> montageRender `beatDrop` -> `sounds.prepareMusic(from)`
- A batch format's own headlines (`BatchFormat.headlines`, else the batch's; `formatBank`), set on its card (`BatchView.FormatHeadlines`); where the hook's headline goes, dragged on a phone screen (`HookPlace.tsx`, `BatchFormat.headlinePlace`, montageRender/greenScreenRender/splitRender `headlinePlace`)
- A format's product steps copied from another format of the batch, steps only - never its videos ("Copy the steps of…"; a format still sharing steps: "Give it its own steps"): `formatCopy.ts` (`copySteps`, `separate`, `sharedWith`), `BatchView.sharedRow`
- A batch's accounts on the Batch tab (Posting -> Accounts: change them, new Postiz accounts on no campaign offered; saved as the campaign's Posting + attach-accounts): `BatchAccounts.tsx` (`unusedAccounts`)
- A batch's videos a day per account (Batch tab, "A different number for each account"): `BatchBank.accountsPerDay`, `batchRun.withAccountsPerDay`/`eachOn` -> `JobBatch.each`; the server sends each video only to the accounts whose share it is (`postiz/batch.takesAt`/`batchTakers`, in `index.ts schedule`). How often each format comes up, his percents adding up to 100 (`BatchFormat.percent`, `batchRun.withPercent`/`formatShare`, `BatchView.howOften`), else by results (`formatShares`)
- Batch mixing: `batch.ts` (`pickBatch`, `combos`; each hook - clip of him, headline - once a day before any comes again, repeated evenly only when the day has more videos than hooks, never held back: `days`, `BatchBank.dayUse` (his ask 2026-12-08); each clip once - a format's reactions or products, a step's clips - `BatchFormat.reactionsOnce/productsOnce`, `BatchStep.once`, read off the made combinations (`onceLists`, `inVideos`, `stillFree`, `onceCount`); hooks in shares `looks`/`looksToMix` - headline looks and Claude + X; product steps `BatchStep` set in `StepOrder.tsx` - names and order; each step's own words and pictures/videos placed on a phone screen `StepTexts.tsx` (centre snap + guide line), `BatchStep.texts`/`BatchStep.overlays`, drawn by `montageRender` `stepTexts`/`stepOverlays` (`stepOverlays.ts`); all at once or one after another at his split `BatchStep.overlayTurns`, `overlayWindows`), made by `montageRender.ts` (reaction zoom; each step clip plays its moment, found by `stepPiece.ts` from frame sizes - a step with one clip, or with no name/words over it, plays whole however long (his ask 2026-12-15, `stepPiece.playsWhole`); a wide clip shown whole on black, an upright one filling: `clipPlace`)
- The dead zone (TikTok + Reels UI): `overlay.TIKTOK_ZONES` / `safeArea` / `keepSafe` keep every headline, word, caption (`captions.CAPTION_SPOT`), picture and video out of it; shown while dragging (`DeadZone.tsx`)
- Wide clips -> 9:16: `framing916.ts` (Settings: Fit - whole on black, the default - / Fill / Off); a 9:16 clip with black bands already in it is never zoomed: `blackBands.ts` (render.ts and montageRender.ts)
- Fix sync (Posts, beside Edit again; only when he taps it): his lips read against his voice in the recording, the video made again with the picture moved: `lipSync.ts` (MediaPipe face landmarker, `public/models/face_landmarker.task`), `render.ts` `pictureLag`, `day.pictureLag` via `CampaignApp.planFor`, `CampaignApp.fixSync`, `PostsView.FixSyncButton`; checked by itself before making for a recording saved from an app (no Camera-app tags: TikTok), never for a Camera-app one: `autoSync.ts` (phone make step phase `syncing`, `serverTalk.runMake`)
- What he put on always shows (a file read always used - `CutsEditor` overlay files; a bank picture/video deleted is first copied to the videos using it - `store.keepCopiesFor`, `CampaignApp.ownOverlay`; Trybe backups carry them - `tribeBackup.overlayBackupId`)
- Edit again: `store.ts` (markMade/reopenJob/expireMade, `stillKept`: until the post goes out, and 2 h after; server-made talking videos too), `PostsView.EditAgain`, `CampaignApp.editAgain/retireOld` (see ARCHITECTURE.md)
- Videos tab "More ways to make one": Join clips (in order, then cut and captioned like any video) and Timeline editor (raw: opened as filmed, not listened to, kept not posted - `rawEdit.ts`, `Job.raw`): `JoinPicker.tsx` (`kind`), `CampaignApp.addJoinClips`/`addOwnEdit`
- Trybe (spelled with a y; code says tribe - Settings switch; purple campaign id `tribe` + Trybe tab): its videos made, never posted, kept with their recording until marked approved - watch, save, Edit again: `tribe.ts`, `TribeView.tsx`, `store.holdTribe`/`approveTribe` (listed while edited again: `tribeKept`), `StoredJob.tribe` (stillKept/expireMade), `CampaignApp.holdTribeVideo`/`editTribe`; backed up on his Cutter server when connected (finished video, recording until approved, row - files `tribe-<job>-video/-rec/-meta`, never swept, `DELETE /files/:id` for these only; "Bring back to this phone"): `tribeBackup.ts`, server `isBackup`
- Each campaign's own picture bank (Campaigns -> a campaign; named pictures pop up on its videos only, and only when the name itself is said - never a word that sounds like it (`keywords.findNamed`, his report 2026-12-15 "always Toyota"; the brand's logo still found by sound, `findMentions`), the campaign's picture over a shared one of the same name (`keywords.ownOverShared`), the list and the video matched the same way (`keywords.namedIn`) - `look.videoLook`, `picturesHeard`, `moments.wordMoments`; first in the edit screen's Overlay; phone pictures put on in the edit screen kept in the campaign's bank at once and named right there - `CutsEditor` `onPhonePicture`/`onNamePicture`; phone videos put on there too, in the campaign's video bank (`BankVideo.campaignId`, `videoBank.keepCampaignVideo`/`videosFor`, `onPhoneVideo`/`onNameVideo`, `CampaignsView.CampaignVideos`), unnamed ones in More -> Bank "Name these" + More dot): `campaignBank.ts`, `BankPicture.campaignId`, `CampaignsView.CampaignPictures`, `CampaignApp.editorBank`
- Campaigns newest first (`campaignOrder.newestFirst`, `Campaign.createdAt`, server `insights.campaignDates`); "Still posting for it?" after 14 days with nothing out (`StillPosting.tsx`)
- Recording in the Cutter (camera, flip, light, takes): `Recorder.tsx` (Videos -> Record a video); the back camera's takes steadied after Done, only when it helps: `stabilize.ts`
- Tabs: `TabBar.tsx` (Videos, Posts, Batch, Analytics, More), `MoreView.tsx` (Campaigns, Formats, Bank, Settings, Cut only - each with `BackToMore`)
- What a phone loses comes back from the login: posting by itself (`posting.findMyPosting`, postiz action `my-posting`), voices and server/engine addresses (`setupBackup.ts`, cutter `setup-save`/`setup-load`, cutter_config `setup:<login>`); a login or profile check that can't reach the database answers 503, never `signed-out`/`no-profile` (`LoginCheckFailed`), and the phone asks again before signing out (`cloud.stillSignedOut`); the small storage iOS can empty on an update (login, posting, voices, addresses) kept again in IndexedDB and put back before the app draws (`keepsake.ts`, `main.tsx`)
- Queue/storage: `store.ts`, `outbox.ts`; sync + login: `cloud.ts`, `SignIn.tsx`, `LoginGate.tsx`
- Updates: a new version waits until the page lets it in (`UpdateBanner.reloadIntoUpdate`; `skipWaiting` off in vite.config.ts; the campaign page's `restartPage` and the plain page's banner both go through it). One tab works at a time: `media/workLock.ts`. A cut that stops moving: `media/stallWatch.ts` (Cut only), `CampaignApp.watched` + `stallRestart.ts` (campaign)
- Secrets the functions read: `SUPABASE_SERVICE_ROLE_KEY` (the database), `CUTTER_ADMIN_PASSWORD`, and optional `CUTTER_TOKEN_SECRET` (login tokens and video links, both functions) and `CUTTER_SEAL_SECRET` (the sealed Postiz/Anthropic keys, postiz); unset, both fall back to the service key
- Shared by both pages (edit once): `media/audio.ts` (decode to 16 kHz mono, levels, `audioExtent`), `media/transcribe.worker.ts` + `media/transcribe.ts` (the one speech worker; the campaign page asks for `padQuiet`), `media/ort.ts` (runtime from the CDN), `media/recovery.ts` (decoder vs encoder vs storage failures), `config.ts` (functions URL + publishable key - the only copy), `words.ts` (the words both pages use), `share.ts`, `UpdateBanner.safeToReloadWith`
- Most batch videos a day per platform/account, 0 = his own new videos only (Settings -> Pause and daily limits): server `postiz/limits.ts` `Limit.batch`/`batchRoom`, `index.ts schedule`; phone `PostingLimits.tsx`
- Time zone of a login's posting times (Settings -> Posting; never changed by itself): `TimeZoneCard.tsx`, `posting.saveTimezone`, server `postiz/index.ts saveTimezone`
- Posting (phone): `posting.ts`, `PostsView.tsx` (a waiting post: its video always showing and beside it Approve, Post now, Schedule - a day, and a time or a random morning one, `schedulePick.ts` - Save video in one tap, Edit again, Fix sync, Reject; `postsList.postsOrder`: To approve on top, a block per day, Just posted, Didn't go out folded at the bottom; platform marks `PlatformIcons.tsx`; a missed post's notification opens `#posts/missed/<id>` -> `MissedSheet`: post it myself / let the Cutter), `NewPost.tsx`, `BatchView.tsx`; many waiting videos saved to the phone at once, 8 a share sheet: `SavePicker.tsx`
- A video with no talking is a reaction (`noTalk.noSpeechIn`): kept whole, no captions, its own sound muted and the music the only sound at -14 LUFS (`render.ts` `musicOnly`, `MakeOrder.musicOnly`); a song from the music bank when none is picked (`noTalk.songForReaction`)
- The look: tokens and cards in the last blocks of `campaign.css`; Videos top `HomeTop.tsx`, Analytics top `Overview.tsx`, section marks `Mark.tsx` (Batch) and Settings' `Section`
- Posting (server): `supabase/functions/postiz/*` (`slots.ts` times, `caption.ts`, `batch.ts`, `hand.ts`, `attach.ts`, `failed.ts` missed accounts,
  `channels.ts` accounts a campaign holds / `endPlan` for ending one - phone side `EndCampaign.tsx`)
- Caption text per kind of video (talking head = advanced, reaction = basic - MediaMaxing tracking): `CampaignPosting.byKind` (PostingEditor), `postKind.ts` -> `meta.kind`; server `caption.kindText`, `finishCaption(..., add)`, `index.ts withKind`
- Each video's cover on the grid: its own moment per video and account (`postiz/cover.ts`, Postiz `thumbnailTimestamp`)
- Instagram location tagged on every Instagram post (default + per campaign): `postiz/place.ts`, `InstagramPlace.tsx`; Postiz doesn't pass it on yet - the request and patch for them in `docs/postiz-location`
- Buffer, the backup for Postiz (same video, caption, time, Instagram accounts matched by username): `postiz/buffer.ts`;
  in `postiz/index.ts` `PostizProblem`, `toBuffer`, `handOver` ("Postiz is down" switch), `checkBuffer`, `unpostHanded`;
  keys sealed in `cutter_profile_secrets.buffer_keys`, per-post `cutter_posts.buffer_ids`; phone `BufferBackup.tsx` (Settings, Posting)
- Duplicate protection: `campaign/fingerprint.ts` (never key a send or a bank file on a random id alone)
- Login (server): `supabase/functions/cutter/index.ts` (`whoami` is the engine's and the Cutter server's login check); a login made as a copy of another when its link is opened (`startAsCopy`, set up by hand in cutter_config `newlogin:<name>`: campaigns, pictures, files, posting profiles handed over)
- The Cutter server (Railway: this same app headless in Chrome for Testing, making every batch day and night):
  `server/main.mjs` (Node, no packages), its image the root `Dockerfile` (Railway finds it by itself; `server/railway.json` points at it for a service set up with Railway's old config files), setup in `server/README.md`; Apple's emoji in its videos as pictures the iPhone draws: `emojiSprites.ts`;
  app side `serverMode.ts` (`?server=1` on its localhost, `serverFlag.ts`), phone side `serverLink.ts` (hand-over,
  each change, progress back; `batch.fromPhone` says who owns which field, `batchRun.handOver`), Settings "Server"
- Talking videos on the Cutter server (3+ waiting and the server up; listened to 4 at once, made 2 at once, sent to
  Postiz from there): `talkOrder.ts` (orders, `toServer`), phone `talkLink.ts` + `CampaignApp` (`talkTick`,
  `afterListen`, `makeOrderFor`, `onServer` on the job), server page `serverTalk.ts`, server `/talk` in `server/main.mjs`
- The engine (Railway, Python + ffmpeg, Ilyan's Le plateau): `engine/` (setup in `engine/README.md`); phone side
  `campaign/engine.ts`, Batch layout "On the engine", Settings "Engine". Tests: `cd engine && python3 -m unittest tests.test_engine`

- The CUTTER bot (his Grok bot, connected as a custom MCP connector; owner only): Settings -> CUTTER bot makes, copies and turns off its link and copies Grok's instructions (`BotCard.tsx`, `botPrompt.ts`; cutter `bot-status`/`bot-link`/`bot-off`, cutter_config `bot-link` = the key's hash); server `supabase/functions/bot` (`index.ts` the MCP door, `tools.ts` the tools, words, link and picture checks; Grok's instructions are `tools.GUIDE`, read by the bot every time through `get_cutter_guide` - change them there, never ask him to paste again; his pasted `BOT_PROMPT` only points to it): list campaigns, make a campaign exactly as the phone does (`botCampaign`, held to `look.blankCampaign` by its test) with its spoken brand names and logo, change those (`set_campaign_brand`), list a campaign's pictures, add a picture to a campaign's bank with its words, change a picture's words - nothing else; pictures arrive full size and are shrunk by the first phone (`campaignBank.shrinkBotPictures`, `BankPicture.fromBot`)

- Teleprompter test page (`prompter.html`, no login, its own Vite entry): the script cut into lines (`src/prompter/lines.ts`), made into a video and played in Picture-in-Picture over the Camera app (`src/prompter/main.ts`); made by itself, speed by playback rate, one side of a LEFT:/RIGHT: script (`lines.sideLines`); opened on a Two of you format's script from its card (`prompterLink.ts`, `BatchView` `onPrompter`)

- Demo mode for the guide's screenshots (`npm run dev`, `campaign.html?demo=1`; `?demo=0` ends it): `src/demo/`, reached
  only behind `import.meta.env.DEV` from the two entry files (`demo.test.ts` keeps it that way), so a build has none
  of it; its pretend server answers every call to the real one and sends nothing on. The guide: `docs/guide/`.

## Workflow

Phases, verified one at a time (tests, `tsc`, lint, no console errors, existing
batches still work); commit after each. If ambiguous, take the simplest option
and note it in the commit message.
