# Cutter patch notes

Newest first. Every change says what it does, how to use it, and how it works
underneath. Kept up to date with each commit.

## The timeline plays again after you leave the app and come back
- Your report (2026-12-18): leave the app for a moment with the timeline editor open (still running in the
  background), come back, and Play did nothing - until you went Back to the captions and into the timeline again.
- Why: the Cutter's own Play runs on the phone's sound clock, made once as the timeline opens. iOS stops that clock
  while the app is away and doesn't start it again; going Back and in made a new one.
- Now the timeline does that by itself: Play stops as you leave (iOS stops its sound anyway), and the clock and the
  player are made fresh the moment you come back. A tap on Play in the split second that takes waits for it, never
  the phone's own player.
- And if the clock still stands still under Play (something else taking the phone's sound - a call, Siri), Play
  stops after 2 s instead of showing nothing moving, and your next tap plays on a fresh clock. That never counts
  against the video (it is never handed to the phone's own player for it).
- Not tried on an iPhone: nothing here can send Safari to the background. One real test, please: open a video's
  timeline, tap Play, go to another app, come back, tap Play.
- Underneath: `CutsEditor` (`clockTry` makes the `AudioContext` and the `PreviewPlayer` again; a
  `visibilitychange`/`pageshow` effect; `opening` and the Play wait; `onFail` for `CLOCK_STOPPED`),
  `playClock.ClockWatch` (`CLOCK_DEAD_MS` 2 s, never while the Cutter holds the clock, never across a page asleep),
  `previewPlayer` `Run.step`. A `check`/`play` report says once a page what iOS left the clock as ("back in the app
  with the timeline open: its sound clock was ..."). Tests: `playAway.test.tsx`, `previewPlayerClock.test.ts`,
  `playClock.test.ts`.

## Sync tried on a real iPhone with your own videos: no wrong moves, and Fix sync takes them off
- Tried 2026-12-18 on a real iPhone 17 with your 3 raw videos from Drive (IMG_2827, IMG_2931, IMG_2935 - filmed
  with the Camera app, so in sync). The Cutter's real sync code read each one twice: the way the automatic check
  does and the way Fix sync does.
- The old version would have moved 2 of the 3: IMG_2931's picture 280 ms early, IMG_2935's 270 ms late - the same
  kind of wrong move Emile got (320-330 ms). The new one moved none.
- Fix sync on a video carrying a wrong move (those two, or one Emile's size): made again as filmed, 5 of 5. On a
  video never moved: left as it is.
- The price, now measured on your real face: lips read fuzzily from a phone video, so a video that really is out of
  sync is mostly left as filmed (never made worse). The picture moved on purpose by 0.15-0.5 s, early or late:
  fixed once in 21 (Fix sync, 0.5 s late), never moved wrong. So a TikTok-effect video with its picture 0.3 s late
  will most likely stay as filmed - the entry below says it is still fixed; on made-up talk it is, on your face it
  isn't.
- Time on the phone for 4K: the automatic check about 70 s a video, Fix sync about 2.5 min. Fix sync now says "up
  to 3 minutes" (was "a minute or two").
- Looser rules were tried on these reads and on about 12,000 made-up ones; none caught more without risking wrong
  moves, so the rule stays. A real out-of-sync video in the reports will be measured against them.
- Underneath: only the Fix sync notice (`CampaignApp.fixSyncNow`), and the three slowest made-up-talk tests in
  `lipSync.test.ts` given 60 s (one ran 5.05 s, past the 5 s default, in a full run). The test page and its runs
  live outside the app; ARCHITECTURE.md "Lip sync" has the numbers.

## Warm-ups from your own done posts: drop a done post and raw clips, every clip gets its headline and sound
- Drop in, together, a warm-up post you already made (headline and sound on it) and raw clips. The Cutter tells
  them apart by itself - a hook typed over the video = a done post - and guesses the niche of each, the done post
  and the raw clips alike.
- Every raw clip of that niche then gets the done post's headline - same words, same look (white box, outline or
  dark band), same size and place - and the done post's own sound, as it is, from its start. Nothing to pick:
  it's ready to Save or Post (to the accounts you tick).
- No fade at the end any more: the sound is cut where the clip ends (only 12 ms so it never clicks). A clip
  longer than the done post's sound just goes quiet after it.
- Several done posts in one niche: each is used in turn; "Another headline" takes another done post.
- Done posts are folded under "Your done posts"; your made videos stay under "Your warm-ups". Got one wrong?
  "It's a done post" / "It's a raw clip" flips it; the niche box changes the niche.
- No done post of a niche yet: as before, that niche's headlines and songs from Headlines & songs (now with no
  fade either). Nothing in either: the clip waits and is made the moment a done post of its niche is dropped.
- Checked: a real render (Chrome for Testing) - a raw clip with a done post's boxed headline drawn at its place
  and its sound at full level to the last frame; a 9 s clip under a 6 s sound goes quiet at 6 s. Not tried on an
  iPhone, and Claude's reading of real posts not tried here (no key) - one real test, please.
- Underneath: postiz `warmup-read` (`warmupNiche.READ_SYSTEM`/`READ_SCHEMA`/`readFrom`, up to 3 stills);
  `warmupRender.ts` (new, the warm-up's own render: `renderWarmup`, `endWithoutClick`); `warmups.ts`
  `kind`/`look`/`from`, state `post`, `postsOf`/`postKey`; `warmupMake.ts` reads ahead of makes; `posting.warmupRead`;
  `WarmupView.tsx`; demo server `warmup-read`.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it for you).

## Sync, tested hard: an echoing room or lips well ahead never move a video; your server leaves Camera videos alone
- The sure-only sync below was attacked before it ships, on thousands of made-up recordings. Three holes, closed:
  - A video filmed in sync, by someone whose lips open well before the sound (up to 0.12 s - still normal), or in
    a room with some echo, read as "picture 0.14-0.2 s early" and was moved - his voice then came before his
    lips. On made-up talk like that: 579 of 5,400 videos filmed in sync were moved. Now 1.
  - In an echoing room the best match can be one syllable early: "picture 0.3-0.45 s early", the same in every
    stretch, read clearly - so the stretch check let it through. That is the size of Emile's bad moves (-320,
    -330, -360, -430, -470 ms). Now a move has to fit clearly better than the video in sync, not only better
    than no move at all.
  - Your Cutter server makes an iPhone's HEVC or HDR recording readable for its Chrome, and that copy loses the
    Camera app's tags - so on the server every Camera-app video looked "saved from an app" and had its sync
    checked (and, with the old rule, could be moved by a guess). The phone now tells the server: never checked,
    as on the phone.
- For Emile and everyone with recordings saved from an app: fewer videos are touched at all - only a delay that
  is clearly there. TikTok's late picture (0.25-0.35 s) is still fixed, and anything from about 0.25 s early or
  late. The price: a voice running only 0.15 s behind the lips is now left as filmed - in the reads it looks
  just like lips that are naturally ahead in an echoing room.
- Checked for real, not only on made-up numbers: a real render (Chrome for Testing) of a made-up video whose
  every frame shows its own number, moved +0.33 s and -0.25 s, cut in two: every frame of the finished video is
  the right one, within a frame, on both sides of the cut, and the sound is the same bit for bit.
- Not tried on an iPhone: no real face video can be read here. One real test, please: Fix sync on one of Emile's
  off videos (it should say it takes the guess off and make it again as filmed).
- Underneath: `lipSync.ts` - in sync is now -180..+70 ms (`IN_SYNC`, was -130); a move needs a fit 0.08 better
  than the best within the lips' natural lead, -180..0 ms (`NATURAL_LEAD`; `bestLag` gives it as `inLead`;
  `judge`'s gain was against no shift); a number that fell short is shown rounded down in the report ("fit
  0.39 (needs 0.40)", never "0.40 (needs 0.40)"), and the report line gives the fit in sync too. `autoSync.ts`
  `orderPictureLag`, used by `CampaignApp.makeOrderFor`: a Camera-app recording (or the Cutter's own) goes to
  the server with the shift decided, 0. `CampaignApp.fixSync`: a second tap while the first is still starting
  (before the button greys out) is let go - it read his lips twice at once and remade twice. Tests:
  `lipSync.test.ts` (the builder's made-up talk with a room's echo; leads up to 120 ms never moved; five echo
  side peaks the old rule moved, now held; delays in an echoing room moved the right way), `autoSync.test.ts`
  (the server's ffmpeg copy loses the Camera tags; what the order carries), `fixSync.test.ts` (an echo's old
  guess taken off; a second tap settles). The attack's simulations
  (an 8 kHz sound wave through `loudness`, room echo, music, another talker, a face lost, 24/30/60 fps, drift,
  delays beyond the search) found no move on anything filmed in sync but two made-up oddities: a head bobbing to
  music louder than the voice, and one in 200 of a mouth opening wide long before every phrase. Nothing beyond the
  search is moved; a drifting delay is never moved outside what it drifts through.

## Sync: a video saved from an app is moved only when the Cutter is sure; Fix sync can take a wrong move off
- Emile's report (2026-12-17, through you): "Maybe it's on my end but some of my talking head vids in the cutter
  have been off sync lately, and the fix sync button doesn't rly do much".
- Found: a video saved from an app (not straight from the Camera app) has its lips read against its voice before
  it is made. On Emile's videos that read jumped from one video to the next - -800, -660, -500, -430, -330,
  +330, +630 ms - on weak reads. One phone filming one way would be off by about the same every time, so these
  were guesses, and each video moved by one came out off sync. Fix sync read the same recording the same way,
  got the same number (his taps: -330 then -330; -320 three times) and made the same video again; when it wasn't
  sure, it kept the guess.
- Now, for Emile and everyone whose recordings come from another app: a video is moved only when the Cutter is
  sure - the same shift found all through the recording, read clearly. Otherwise it is made as filmed. Lips open
  a little before the sound, so anything from 130 ms early to 70 ms late is in sync and never moved. A steady,
  real delay - TikTok's late picture on a video filmed with an effect - is still fixed.
- **Fix sync** now reads twice as much of the recording (all of it up to 50 s), with the same strict rule, and
  decides against what the video has now:
  - sure, and a different shift: made again with it;
  - sure, and the same: it says the video is already in sync as far as it can read - nothing made again;
  - not sure, or in sync, on a video the Cutter moved by itself: the move is taken off and it is made again as
    filmed - the message says so;
  - not sure, never moved: it stays as it is.
  Whatever it decides stays with the video: it is never checked again on top.
- The 27 videos moved so far, every login: 19 would now be made as filmed by their own numbers - all six of
  Emile's since 12-15 among them; the other 8 (6 of them Emile's from 12-05) would move only if every stretch
  agreed, which the old reports didn't record. Videos already made stay as they are; Fix sync on one moved by a
  guess now takes the move off.
- Not tried on an iPhone: no real face video can be read here. Checked on made-up talk and the phones' reports
  only - one real test, please: Fix sync on one of Emile's off videos.
- Underneath: `lipSync.bestLag` also reads each piece of the read on its own (a stretch; a recording read whole
  in pieces of about 6.4 s, three at least). `lipSync.judge` moves the picture only with his face seen on 60%+
  of frames, a fit of 0.40+ and 0.08+ better than as filmed, the shift not within 150 ms of the ±800 ms search's
  end, and every piece's own shift within 60 ms of the whole's (all of three, all but one of four or more; never
  on fewer than three); -130..+70 ms is in sync (`inSync`). Calibrated on made-up talk (speech-like loudness, a
  mouth with its natural lead, jitter, head drift, laughs, music): of 880 made-up recordings with nothing to fix,
  none moved (96 with the old rule); steady 150-500 ms delays read clearly still caught - every one 20 s or
  longer, 42 of 48 at 12 s. The `check`/`lip sync` report now says
  each stretch's shift and fit and every rule that held it back (`summary`, `autoSync.autoPictureLag`).
  `fixSync.ts` (`fixSyncAnswer`, `fixSyncFor` - `measureLipSync({ harder })`, `stretchesOf(…, true)`),
  `CampaignApp.fixSync` (`store.madePictureLag`, `keepPictureLag`). A decided shift, 0 included, is never checked
  again: `autoSync.syncCheckDue` (the phone's make step), `pictureLagFor` (`serverTalk.runMake`, the Two of you
  takes); his Cutter server tells the phone the shift it made a video with (`TalkSummary.made.pictureLag`), kept
  on the video. Tests: `lipSync.test.ts`, `fixSync.test.ts`, `autoSync.test.ts`, `serverTalk.test.ts`.

## Batch: a background sound (AC, rain) kept low by itself; each format's music volume by hand
- His report (2026-12-17): "I put in a background, like AC-type sound, and it's just way too loud ... you can do
  it automatically first. If I don't like it, I can maybe do it manually ... only this specific format."
- Why it was loud: every song is brought to the same loudness under a batch video (`soloMusicGain`) - a quiet
  steady hum was lifted to a song's level.
- By itself now: a track whose loudness barely moves in 0.05 s slices - no drum hits, no gaps, an AC hum, rain,
  room tone - is set 12 dB lower (`backgroundSound.isSteadySound`, `musicVolume`); a song is as before (a loud,
  squashed master still swings on every hit).
- By hand: under "Music under it" on the DM and 3-2-1 cards, and under the song line on the split screen card,
  "Music volume · Auto" with a slider (-30 to +6 dB) for that format only; Auto puts it back
  (`BatchFormat.musicDb`, `MusicVolume.tsx`, the renderers' `music.volumeDb`). His level always wins.
- The talking-head, reaction and green-screen formats mix music their own way (under his voice) and are
  unchanged. Videos already made stay as they are.
- Tests: `backgroundSound.test.ts`. Not heard on an iPhone, and not tried on his AC file.

## Batch: a clip already in the batch goes into the format you add it to; what happened is said under its + Add
- His report (2026-12-17): "I'm doing an add for the chat overview. It doesn't add the video ... whenever I put in
  the other images, there are no worries" - and screen-recording the clip again and adding that worked.
- Found: + Add on a format's list skipped any video the batch already had - in another format, or kept earlier -
  as a duplicate, and said so only at the top of the Batch tab, out of sight of the card he was on. A screen
  recording of it is a new file, so it went in.
- Now a video the batch has for another format, as the same kind of clip (the chat, a take, the screen
  recording), is put in this format too - one clip, shared; the same video added as another kind (a screen
  recording added as the chat) comes in as a new clip for that part; only one already in this very list is a
  duplicate (`batch.addToFormat`). And whatever came of the + Add - a duplicate skipped, a clip used in videos
  before with its Add anyway - is said right under the list he tapped it on (`BatchView` `noticeAt`, `addNotes`);
  a problem still shows at the top too.
- Tests: `batchAddJoin.test.ts`. Not tried on an iPhone.

## DM format: four cuts of you under the screen recording - working, typing, chilling, working
- His report (2026-12-17): "it's me working, then me typing, me chilling, and then it's me working again ...
  there are four different cuts in that whole screen recording."
- Found: with two chilling takes, the Cutter switched to the second one where the fully edited video starts -
  five cuts of him, not four. Now chilling goes on with the same take through the edited video, so it is always
  four: working, typing, chilling, working (the two working cuts still two different takes when he has two)
  (`dmHook.partTakes`). Also when the recording has no words along its bottom and is split evenly. Him under
  the recording, as he asked on 2026-12-16, is unchanged.
- Tests: `dmHook.test.ts`. Videos already made stay as they are.

## DM format: each recording's sound on or off, at will
- His ask (2026-12-17): "For the DM format batch, make it so we can choose to mute some recordings and unmute
  others. At will."
- On the DM format's card every recording now has its own 🔊 Sound / 🔇 Muted button: him typing at the laptop,
  the chat, the screen recording, his working / typing / chilling takes and his end clip. Until he taps it, each
  is as before - the typing, the chat and the screen recording heard, the takes and the end clip muted
  (`dmHook.dmSoundOn`, `BankFile.sound`). The videos made after the tap follow it - the made ones stay as they are.
- A take with its sound on is heard under the recording for each of its turns, from its start as its picture
  plays (again when it loops); the end clip with its sound on is heard over the call to action (`dmRender`
  `sound`, `takes[].sound`). Each at its own level, the music (when on) under it all, then the limiter as before.
- Checked: `dmSound.test.ts`; real DM videos rendered here in Chrome for Testing with the demo's clips and their
  sound measured second by second - the usual (hook + chat heard), everything muted (silent), a take and the end
  turned on (heard exactly in their parts). Not tried on an iPhone.

## Posts: Change time on a post not out yet
Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).
- RC's ask (2026-12-17): "l'option change de time of posting", beside Edit again, for everyone.
- Posts screen: every scheduled post not out yet (more than 5 minutes ahead) has **Change time** beside Edit again,
  opening a day and a time (its own to start with) and **Save the time**. Posted ones can't be changed.
- Not in Postiz yet (a batch video until 12 h before its time): only its time changes, nothing asked of Postiz. Already
  in Postiz: taken out and put back at the new time - two of Postiz's 30 requests an hour.
- A batch video moved by hand stays where he put it: the even spread of a batch's day (respread) leaves it alone
  (`BatchInfo.byHand`). A minute already taken by another of the campaign's videos: the next free minute.
- Why the gaps looked like 1h30: a batch spreads its videos evenly over the campaign's posting hours (or the whole
  day) - 16 a day around the clock is one every 1h30. Fewer a day, or narrower hours, gives bigger gaps.
- How: postiz action `move` (`index.ts act`), `respread.ts` `stays`, phone `PostsView` `canMove`/`MoveTime`,
  `posting.PostAction`, demo server `move`. Tried in the running app (demo): a 3:15 AM post moved to 11:41 PM.

## Music: a clear dip while you talk, back up in the gaps (like CapCut)
- RC's ask (2026-12-17, his voice-overs made in CapCut): "que la musique lower pendant que je parle"; the owner
  picked the automatic way ("Clear auto dip") over a volume to set by hand.
- Before: the music sat 9 LU under the voice and dipped only 3 dB more while he talked - too little to hear, so it
  seemed never to go down or come back up.
- Now: under his voice it is exactly where it was (12 LU under, 17 with Quieter); in the gaps it comes up 8 dB
  (4 LU under, 9 with Quieter). It dips within a tenth of a second of a word, stays down between words (300 ms
  hold), and starts back up 0.4 s after he stops, all the way in about a second.
- Every video with a voice and music: talking videos, talking head batches (and their talked-over steps), Add
  music in Posts, new songs. Reaction / music-only videos are unchanged (nothing dips them).
- Checked by a real render in Chrome (Add music on a clip talking 2 s, quiet 2 s): music 7.7 dB louder in the gaps.
- How: `music.ts` `MUSIC` (`underVoiceLu` 4/9, `duckDb` 8, `talkHoldMs` 300, `voiceReleaseMs` 60, `duckReleaseMs`
  400), `MusicBed` hold (`sinceTalk`). Only ./deploy.sh is needed.

## The picture click is a real computer mouse, once per pop-up
- His pick (2026-12-17), after "none of these sound even remotely close to a computer mouse click": number 3
  of nine real mouse recordings from Freesound - "mouse clicks" by chestnutjam (freesound.org/s/399443),
  CC0 1.0, free for any use. One click, the button down and back up (`clickSound.ts`).
- "It only has to do the click once": pictures coming up together or within 0.3 s click once
  (`moments.ONE_CLICK_SEC`), and an angle keeps one click on its pictures, never two (`look.withClickSounds`).

## Pictures pop up with a real mouse click; the old whoosh / ding / pop are gone
- His ask (2026-12-17): "Completely remove the current sound effects that are inside the card right now ...
  replace the main one with a click, like a sort of mouse click, whenever an image pops up."
- The click is a real recording, "click-mouse-medium" from SFX Kit by Wyzowl (CC0 1.0 - free for any use,
  no credit needed; 320 sounds, found on npm as @fastmotion/sfx), kept inside the app as 16-bit samples so it
  plays offline, on the phone and on the Cutter server alike (`clickSound.ts`, `sounds.synthesize('click')`).
- An angle's sounds offer only Click now (or his own file); a new sound is a click on each picture. Every
  angle's pop becomes the click and its whoosh and ding are taken off, on every phone, as campaigns load
  (`look.withClickSounds`, `store.loadCampaigns`); General and the CUTTER bot's new campaigns start with
  the click. His own sound files, a reaction's switch sound and motion graphics' sounds are unchanged.
- Needs deploying: run ./deploy-server.sh (the CUTTER bot's new campaigns).

## Edit screen, the timeline that never scrolls, tried hard: a screen made short all at once keeps the rows thin too
- His report (2026-12-16): "When three pics are stacked against each other, it should not be scrollable at all.
  It should never be scrollable. It should be maybe zoomed out a little." Tried hard in demo mode at 390 x 844,
  390 x 664 and 430 x 932: a finger or a wheel on the rows, on a bar picked, on the headline's bar, the sounds,
  the clips, the video and the toolbar; his words and the headline being typed; the captions' sheet open and
  typed in; Extra edits; the Overlay picker; full screen and back; a video before and after; Undo / Redo; things
  put on and taken off as fast as the taps go; 1 to 12 rows; Play. Nothing slid up or down anywhere. Thin bars
  (down to 11 px) were tapped in the middle and at their edges, their ends and the whole bar dragged, Whole video
  and Delete used - all worked. Three rows or fewer, the quick check and a batch clip's timeline are the same
  pixels as before.
- Broke, now fixed: the screen made much shorter all at once (the phone turned on its side, a window resized)
  with many things stacked. On a screen about 480-520 px tall the video was squeezed out to nothing while the
  rows stayed full size; on one too short even for three rows (320 px) the rows pushed the toolbar off the
  bottom. Now the rows get thinner there too, the video keeps what is left, and the toolbar sits where three
  rows always put it. On a phone held upright nothing changes.
- Seen, not changed (it was there before): his words or the headline dragged to the very bottom of the video,
  then typed - the phone slides the picture up a few pixels inside its box to show the box typed in, and it
  stays slid after Done.
- Not tried on an iPhone.
- Underneath: `CutsEditor` `sharedRoom` is null only while nothing is laid out (every box at 0); a video
  squeezed to nothing with the toolbar still on the screen (its room less than nothing, nothing spilled) is
  measured now - it was taken for "not laid out" and the old, bigger value kept. `rowLayout` takes a measured
  `shared` of 0 or less as no room past the three rows' - it set no limit at all. Tests
  (`timelineRows.test.tsx`): the measure of a squeezed video, a screen with no room, the editor on 480 px and
  320 px screens (all four fail before), every count of rows from 1 to 12 (each inside the timeline, none on
  another, thinner past three), and nothing given a scroll up or down (`scrollTop`, `scrollIntoView` watched)
  while bars are picked, deleted, undone and redone, and while Check N's list is used.
- Ships with ./deploy.sh.

## Edit screen: the timeline never scrolls up and down - with many things stacked, the rows get thinner
- His report (2026-12-16): "Whenever we have, let's say, three overlays that are stacked on each other, I can
  kind of scroll down in the timeline editor, which is not what we would want. ... It should never be
  scrollable. It should be maybe zoomed out a little."
- Now the timeline editor never slides up or down, however many things are put on at the same moment: every row
  is always in sight. Up to three rows (the sound row, the headline, one more) nothing changes - the same to the
  pixel. A fourth row: all the rows get a little thinner and fit in the same space, the video the same size.
  Five or more: they stop at about a fingertip (bars 20 px tall instead of 28) and the timeline takes a little
  more of the screen, the video above it a little smaller (18 px for five rows, 90 px for eight, on a 390 x 844
  screen). It never takes more than half of what the video and the rows share: past that the rows get thinner
  still (eight rows on a short 390 x 664 screen: bars 16 px, the video 58 px smaller). Fewer things again, and
  it is back to the normal size.
- A bar you tap is never slid into sight any more - it is always in sight. A thin bar is tapped and its arrows
  dragged as before. Sliding through time (left and right) is as it was. The quick check, a batch clip's
  timeline and the editor without captions are as they were.
- Seen while trying it (not changed here): a sound's bar shows its name in its middle, not at its start (the
  settings page's `.sound` look reaches the timeline's `tl-bar sound`), so a sound that runs to the end of the
  video shows no name on the screen.
- **Not tried on an iPhone.** One test: in the timeline editor, put three things on at the same moment under the
  headline (Overlay -> Words, type, Done; Overlay -> a picture; Overlay -> another picture): all five rows show,
  thinner, nothing below them; slide your finger up and down on the timeline - nothing moves; tap the bottom bar
  and drag its arrow; delete two of them - back to the normal size.
- Underneath: `CutsEditor` `rowLayout(rowCount, shared)` - three rows or fewer `ROW_H` 34 (bars 28) as before;
  more, `floor(102 / rows)` down to `ROW_MIN` 24, the ruler (`rowsH`) then taller than the 3-row room, never
  more than half of `shared` (thinner past it, `ROW_LEAST` 4); the gap between rows 6 of 34, at least 2.
  `shared` is measured in a layout effect (`sharedRoom`: the frame's room from its top to the bottom of
  `.review-top`, plus `rowsH`, less what the dock spills past the screen's bottom; skipped while typing, full
  screen or with the captions' sheet up; again on each change of `rowsH` and each resize of the frame). The
  bars' tops use `rowH` (`Bars` `rowH`); the ruler is `ROWS_TOP + rowsH + 8`; `--strip-max` the ruler's height
  when thin (the 3-row room otherwise); `.rows-thin` and `--bar-h` size the bars, their words, pictures, ends and
  "Add sound" (campaign.css); `.cuts.tiktok.fits .cuts-strip` is `overflow-y: hidden`. The effect that slid the
  picked bar into sight (`scrollTop`) is gone. Only on one screen (`fits`): elsewhere the rows are as they were.
  Tests: `timelineRows.test.tsx` (the row heights, the measure, the editor with 3, 4, 6 and 8 rows, a short
  phone, picking a bar never sets `scrollTop` - fails with the old effect, Delete and Undo, the quick check and
  the editor whose page scrolls). Demo mode at 390 x 844, 390 x 664 and 430 x 932 with 0, 3, 5 and 8 rows: 0 and
  3 rows the same pixels as the deploy branch; a wheel and a finger swipe on the rows move nothing.
- Ships with ./deploy.sh.

## DM format: your recording on top again, and you working, typing or chilling under each part of it
- His words (2026-12-16): "I want to be at the bottom, and I want the screen recording to be on top", and
  "Me watching is not enough" - three kinds of takes of him: working, typing, chilling.
- The DM card's "You watching" is now three lists: You working (takes already added there stay here), You
  typing, You chilling. Under the recording each part gets its own: working while he uploads, typing while
  he tells the AI how, chilling while the AI edits and through the fully edited video (a second chilling
  take there when he has two), working again while he downloads and sends it. Then the end clip.
- Nothing to set: the parts are found where the recording's step words change along its bottom (his
  example: 1.9, 6.6, 11.2, 16.3 s - all four found). With no words found, the recording is split evenly
  into the five parts. No typing or chilling takes yet: working takes stand in.
- How: `dmHook.findParts` (the words band looked at every 0.1 s, `dmRender.wordBands`), `PART_KINDS`,
  `partTakes`; `BankFile.role` 'type' / 'chill' (working stays 'face'); `CampaignApp` knows each clip by its
  part, not its place in the list. Checked by a real render from his files in Chrome.

## Edit screen: the quick check always has Timeline editor, also when there is nothing to check
- Found while trying his answers hard (2026-12-16): a video with every word said while the headline is up (or
  none heard), "Captions on the hook" left off, had only Approve on the quick check - no Timeline editor, so it
  could not be opened on the timeline from there (no video before or after, nothing put on, no cut changed).
  Now Approve and Timeline editor sit side by side there, as on the cards' quick check; the timeline editor opens
  as with no card up (on the video before when there is one). Nothing else on the quick check changes, and the
  page without the quick check (a batch clip's check) is as it was.
- Not tried on an iPhone.
- Underneath: `CaptionReview`'s no-words branch, embedded and `quick` with `onTimeline`, renders the cards' own
  foot (`editor-foot sticky quick-foot`: the hook switch, Approve, Timeline editor). Test: `editScreen.test.tsx`
  "every word said under the headline, the switch left off: Timeline editor is still a tap away" (fails before).
- Ships with ./deploy.sh.

## Edit screen, "Jump and open" and "On that phrase" tried hard: what is put on there stays on you, a fix being typed in a card ends
- His answers (2026-12-16): "Jump and open" - "Tapping Overlay or Sound while on the video before moves to your
  first word and opens it. No slide." - and "On that phrase" - "With a caption card showing, it opens on that
  phrase. With no card showing, it opens at 0:00 on the video before." Tried hard on top of them, in demo mode at
  390x844 (Chrome for Testing) and in tests: Overlay, Sound and Extra edits in the video before at 0, in its
  middle, on its last frame, while Play plays it, on the angle's, a muted one, right after the +, after Undo and
  Redo of it, two quick taps, Sound closed with Cancel; what is put on there next to the same thing put on after
  sliding there by hand; the video after and your own video next to the deploy branch; the quick check's first
  card, a later one, one being fixed, its phrase playing, Claude reading, every caption right, past the last,
  Go through them again, captions on the hook switched, Back and Next; a video with no video before next to the
  deploy branch (the same). All held but four, now fixed:
- After Overlay or Sound took you onto your first word, with a video before not a whole number of the timeline's
  dots long (most real ones - a 3.367 s clip in the tests), anything that slid the timeline's rows up or down
  took the playhead back into the video before: Words put on with three rows already there (the rows slide up
  to show the new one) vanished as you started typing - nothing put on, the video before's last frame on the
  screen; your finger sliding the rows did the same. Now the playhead stays on you.
- Tapping a bar at your first word (what Overlay or Sound just put there) or the headline's bar while in the
  video before took the playhead onto you and straight back into the video before's last frame: what you tapped
  picked but not shown. It was so before; it is more likely now that things go on there. Now it lands on you.
- A caption card showing, but the video before no longer on the phone (its file gone): the timeline editor
  opened on your first word, not on the phrase. Now on the phrase (the video before is left out, as always).
- A fix being typed in a caption card (no Done) when you tap Timeline editor: the editor stayed in the
  keyboard's layout - the video small, the captions' up arrow gone - for the rest of that visit. It was so
  before. Now it opens as usual.
- Still as it was (for you to decide): with Overlay's or Sound's panel already open, sliding back into the video
  before and then picking something says "Move the playhead onto your own video" (the panel even reads "Put on
  at 0:01.000" there). And a video with no captions at all (no words heard, or every word under the headline)
  has no Timeline editor button on the quick check - only Approve.
- **Not tried on an iPhone.** One test: a video with a video before, Timeline editor, Overlay (onto your first
  word), Words, type, Done - three more times, so the rows have to slide: every one stays, the playhead on you.
  Then slide back into the video before and tap one of their bars: you land on it, its words showing.
- Underneath:
  - `CutsEditor` `onScroll`: on his own video (`!spot`), a scroll within 1.5 px of where the playhead is that
    `placeAt` puts in a clip joined on is left alone - the mirror of the guard for a playhead put in a clip.
    The jump (`offBefore`), a bar tapped from the clip before (`pickPicture`) and the headline's bar
    (`goToHeadline`) put the playhead on his first moment exactly (`rawPos` = `lead`, 370.33 px for 3.367 s);
    the timeline lands on a whole pixel (370), and `scrollHereOwn`'s `ownScroll` only covered the first scroll
    event. A row slid up or down fires `scroll` with `scrollLeft` unchanged (the picked bar slid into sight:
    `scrollTop` 26, then 34, in demo mode at both 1x and 3x), and `onScroll` took 370 for his finger:
    `followEnd('before', 3.364)`, `.at-end`, the words being typed thrown away.
  - `laidEnds`: `beforeMove` says `his` because the clip before's file came back empty (`endFiles[id] ===
    null`, read only as the timeline editor first shows it) while the playhead is on his own video - a caption
    card's phrase: no move, `scrollHere` keeps his moment. In the clip before (no card), `toHisFirst` as ever.
  - `QuickCheck`'s Timeline editor calls `onTyping(false)` first: the card's input unmounts without a blur, so
    `CaptionReview`'s `typing` stayed on, and with it `EditScreen` `typing` -> `.cuts.typing` (`.review-frame`
    22svh, `.caption-sheet-open` hidden) - the same on the deploy branch.
  - Tests: `endClipsEditor.test.tsx` "tried hard (2026-12-16)" (the rows slid after Overlay's jump with Words
    being typed, after Sound's, a picture's and the headline's bar from the clip before, what Overlay puts on
    after its jump the same as by hand, a card with the clip before's file gone); `clipOpenStart.test.tsx` a fix
    being typed in the card, with and without a video before. Five fail on the code before. Demo mode: the four
    Words put on one after another at 1x and 3x (two of the four lost before), the bars tapped, a song from the
    music bank put on after Sound's jump and played from 0, the deploy branch's quick check, Overlay, Sound and
    the video after's note step for step the same with no video before.

## Edit screen: Overlay and Sound jump off the video before; Timeline editor opens on the caption card's phrase (his answers)
- Asked "With a video before, the timeline editor now opens on that video. Tapping Overlay or Sound there says
  "Move the playhead onto your own video", so you have to slide first. Should Overlay and Sound jump to your first
  word and open by themselves?", his answer (2026-12-16): "Jump and open" - "Tapping Overlay or Sound while on the
  video before moves to your first word and opens it. No slide."
- Asked "On the quick check, Claude's caption cards move the video to the phrase being checked. If you tap
  Timeline editor while a card is showing, and the video has a video before, it now opens at 0:00 on that video
  instead of on the phrase. Which do you want?", his answer (2026-12-16): "On that phrase" - "With a caption card
  showing, it opens on that phrase. With no card showing, it opens at 0:00 on the video before."
- What you see now:
  - In the timeline editor, with the playhead anywhere in the video before (yours or the angle's), tap Overlay or
    Sound: the playhead goes to your first moment - where your own video starts, right after the video before -
    and its panel opens right there ("Put on at 0:02.500" after a 2.5 s video before). No note, no slide. If Play
    is playing the video before, it stops first.
  - The video after still says "Move the playhead onto your own video" (your answer was about the video before).
    Extra edits never showed that note and is unchanged. On your own video nothing changes.
  - On the quick check, with a caption card showing, Timeline editor opens on that card's phrase - the timer on
    it, your video with that caption up - even with a video before. If the card's phrase is playing (Play it),
    Play stops and it opens on the phrase. With no card showing (Claude still reading, "Every caption looks
    right", "All 1 checked") it opens at 0:00 on the video before, as now. No video before: nothing changes.
  - Back to the questions page, then Next: the same again.
- Found while trying it: after Back and Next, the quick check's caption card moved the timer to its phrase but
  the picture could stay on the video's first frame. Now the picture is on the phrase too.
- **Not tried on an iPhone.** Two tests: (1) a video with a video before: Next, Timeline editor (0:00 on the video
  before), tap Overlay - the panel opens and the playhead is on your first word; put Words on and they start
  right there. Same with Sound. (2) A video with a video before and a caption card on the quick check: tap
  Timeline editor - it opens on that phrase; Back, Next, Good on the last card, then Timeline editor - 0:00 on the
  video before.
- Underneath:
  - `CutsEditor` `offBefore` (Overlay's `togglePicker` and Sound's `openSounds`, when opening): with
    `endSpotRef` in the clip before - `dropPlay` (Play stopped, its canvas taken down; now shared with
    `laidEnds`), `toHisFirst` (`nearestRaw(keep, 'before')`, `headTo`, `seek`; `laidEnds` `his` uses it too),
    `scrollHereOwn`, the timer - then the tool opens as before. The clip after and every pick (`addOverlay`,
    `addText`, `addSound`) keep `ON_END_CLIP`. `scrollHereOwn` marks that scroll as not his finger
    (`ownScroll`): a video before not a whole number of pixels long (3.367 s = 370.33 px) came back from Chrome
    at 370 - inside it - and `onScroll` put the playhead back in the clip with the panel open over it (seen in
    demo mode with the guard taken out).
  - `phraseAt`: `QuickCheck`'s Timeline editor passes the card up (`onTimeline(card)`; none while `checking`,
    on the done card or past the last), `CaptionReview` turns it into where the card put the video (`cardSpot`:
    the phrase's first word + 0.02 s, as `onShow` seeks), `EditScreen` keeps it as it sets `quick` off and
    hands it to `CutsEditor`; `laidEnds`, on the quick check's way out with the clip before coming
    (`beforeMove` `start`), goes there instead of `followEnd('before', 0)`: `dropPlay`, `headTo(phraseAt)`,
    `seek`, `scrollHereOwn`. MotionView's quick check ignores it.
  - His video's `onLoadedMetadata` clears `seeking.busy`: a seek sent to the copy before (`CampaignApp`
    `reviewFile` reads the recording again as the edit screen opens after Back) never answers, and `pumpSeek`
    waited on it - in demo mode the picture stayed at 0.000 s under a timer at 0:06.088; now 8.306 s, the phrase.
  - Tests: `endClipsEditor.test.tsx` "Overlay and Sound tapped on the video before" (at 0, anywhere in it, the
    angle's, playing - its canvas down -, Words put on at his first moment, tapped again closes, a 2.537 s clip's
    whole-pixel scroll, the clip after's note, nothing changes on his video or without a video before, Extra
    edits, opened again) and "the timeline editor shown from the quick check with a caption card up" (a card,
    none, its phrase playing, the angle's, no video before - on the phrase, still playing -, the recording read
    again, then Overlay from 0); the old "nothing is put over a video joined on" test is now the clip after's.
    `clipOpenStart.test.tsx`: the whole flow - Claude's card, Claude still reading, all checked and none to
    check, Play it, Back and Next twice, the angle's, no video before. 17 fail on the code before. Demo mode at
    390x844 (Chrome for Testing): no card -> 0:00, Overlay and Sound from it, Overlay while Play plays the video
    before, a card (a phrase made to say "moon brew") -> on the phrase, with Play it running, all checked -> 0:00.

## Edit screen, opening at the very start, tried hard: a video before picked just before Next shows, sliding back lands on 0:00
- His answer (2026-12-15): "Open at the very start". Tried hard on top of it, in demo mode at 390x844 and in
  tests: his own video before and the angle's, a 0.4 s one and a 25 s one, added, deleted, Undo and Redo, Play
  and full screen the moment it opens, a finger sliding the timeline at once, Back and Next, an "Edit 2" round,
  the questions page's Add..., and a video with no video before next to the deploy branch (the same). All held
  but two, now fixed:
- A video before picked on the questions page with Add... (a big one takes a few seconds to keep) and Next
  tapped while it still said "Adding...": the edit screen never showed it, so it didn't open on it - and the +,
  Delete or Muted at either end there took it off the video. Now it shows as soon as it is kept, and the
  timeline editor opens on it.
- Sliding the timeline right back to the start sometimes left the playhead a pixel in: the timer said 0:00.009
  and Play started there. Now it is 0:00.000, on the video before's first frame.
- Still as it was (his call): at the very start, Overlay and Sound say "Move the playhead onto your own video" -
  slide to your first word first.
- **Not tried on an iPhone.** One test: on the questions page, Add... -> Video before -> a long video from the
  phone, tap Next straight away, then Timeline editor - the video before is there and the timer says 0:00.
- Underneath:
  - `CutsEditor`: `endsChanged` (set by `applyEnds` - the +, Delete, Muted, Undo, Redo) and an effect on
    `startKey` (`ends.start` as text): until the ends are changed on this screen, the video's own clips
    (`job.day.clips`) are taken in as they change. A pick landing after the screen opened (`CampaignApp`
    `clipsField` `onNew`: `setClip` once `newClip` has kept it) comes as one put back by Undo does (`laidEnds`
    `start`); Undo's snapshots holding the ends it replaced get it too (an Undo of a cut changed before it came
    took it off again). Seen in demo mode with the CPU slowed 30x: on the deploy branch the timeline editor opened
    without it and the + after left the video `{"after":...}` only; now `{"before":...,"after":...}`.
  - `onScroll`: the "still where it was put" guard (a scroll to a spot lands on whole pixels, 1.5 px) is skipped
    at `scrollLeft` 0.
  - Tests: `endClipsEditor.test.tsx` "the very start, tried hard" (0.4 s and 30 s clips, slid back a pixel at a
    time, Play tapped while the clips are still being opened, the angle's clip known late, `cutsOnly`, full
    screen at once, from the quick check while the clip is still read, one screen after another, its sound /
    the clip after's Delete / the + after at the start, a phrase's seek and playFrom, the headline's bar) and
    the late pick (on the quick check, in the timeline editor while playing, Undo of a cut changed before it
    came, an old copy not taken back after a change here); its harness keeps one recording per screen (a new one
    each draw opened Play again) and draws the screen again with the clips changed (`rerender`).
    `clipOpenStart.test.tsx`: the questions page's Add... still being kept when Next is tapped. Five of them fail
    on the code before.

## Edit screen: a video with a video before it opens at the very start (his answer)
- Asked "When a video already has a video before it, the edit screen opens at your first word, so Play starts
  after that clip (you slide back to see it). Open at the very start instead, so Play shows the clip first?",
  his answer (2026-12-15): "Open at the very start".
- What you see now: open the timeline editor on a video that has a video before it (yours, or the angle's) and
  the playhead is at the very start - the timer says 0:00, the video before's first frame is in the preview with
  nothing of yours over it (no headline, captions, words or pictures - as in the finished video). Press Play: the
  video before, then you, then the video after.
- A video without one opens exactly as before.
- Add a video before with the white +: the playhead goes to the very start, wherever it was, so you see what you
  added. Delete it: the playhead goes to your first moment - the start of the video now. Undo / Redo do the same:
  the video before back - at the very start; gone again - on your first moment. Its Muted / Sound on, or anything
  else undone, leaves the playhead where it is.
- Back to the questions page and Next again: it opens at the very start again.
- The quick check is unchanged (it never shows the video before / after). Tapping Timeline editor while the quick
  check plays a video with a video before it: Play stops and the timeline editor opens at the very start.
- Overlay or Sound tapped right away, at the very start, says to move onto your own video first (as anywhere in
  the video before) - slide to your first word, then put things on.
- **Not tried on an iPhone.** One test: open a video that has a video before it, Next, Timeline editor - the
  timer says 0:00 and the video before's first frame shows; press Play: it plays, then you.
- Underneath:
  - `endClips.openSpotFor(lead)`: the playhead's spot as the editor opens (the clip before's local 0, or none);
    `endClips.beforeMove(was, now)`: `start` when the clip before comes (the timeline editor shown from the
    quick check, the +, Undo / Redo, another in its place), `his` when it goes (Delete, Undo / Redo, its file
    not on the phone any more), else nothing.
  - `CutsEditor`: `endSpot`/`endSpotRef` start at `openSpotFor(lead)` (a screen opened straight on the timeline
    editor - a video just recorded, Edit again); the first scroll goes to it; `laidEnds` (now also keyed on the
    clip before's id) asks `beforeMove`: `start` - `followEnd('before', 0)`, `his` - `headTo` (followTime with
    the state set at once: the timer was drawn from the old moment for a frame); Play stopped first
    (`stopRef`), and the canvas it drew last taken down (it was seen up over the clip as the timeline editor
    opened from the quick check's Play).
  - The clip's view, just loaded, is sent to its frame even when it says it is there already (`fresh`): at 0
    no seek happened, so no `seeked` took Play's canvas down - a precaution for the iPhone too, where his own
    video showed nothing until asked for (not tried there).
  - `.cuts.at-end` also hides his own video: black, not his face under 0:00, while the clip's view is read off
    the phone. The phone's own player (after two failed Plays) leaves the clip at once (`leaveEnd`) and plays
    his video from his first moment, as before.
  - Tests: `endClips.test.ts` (`openSpotFor`, `beforeMove`), `endClipsEditor.test.tsx` (opens at 0 with his
    own pick or the angle's, Play from there, nothing of his shown or drawn over it with campaign.css on the
    page, no change without one, the quick check, from the quick check - its playhead moved, its Play
    running, its canvas -, the +, Delete, Undo / Redo - while playing too -, Muted, a clip not on the phone,
    the phone's player, opened again), `clipOpenStart.test.tsx` (the flow: Edit, Next, Timeline editor, Back,
    Next again; the angle's clip; a clip added with the +; captions and headline not drawn over it; a video
    just recorded). Demo mode (Chrome for Testing, 390x844): opened without and with a video before, the +,
    Back and Next, Play through the clip into him, Delete / Undo / Redo, the quick check's Play into the
    timeline editor (30 ms in: black, then the clip's first frame), Play tapped at once, Overlay at the start,
    full screen; the page never scrolls, no page errors.

## The Cutter's retakes, a pause inside the earlier try: tried hard (found by testing, before it shipped)
- The entry below (his answer "Yes, cut those too") was tried hard before it shipped. Three things broke; each is
  fixed, and the entry below now says exactly what the Cutter does (`retakes.pausedBetween`, `retakes.cutRetakes`):
  1. **A line said straight through lost its first half when a pause came before it** - by the speech model's
     own word times (French, captions off, the letter model stopping on the phone). The speech model times a
     try's first word starting over the pause before it (IMG_2935's second "And": 1.75 s early), so the sound's
     pause - or its second half, after a click or a breath - began after that start and counted as a pause
     inside the try: "okay so listen. [pause] you can be good at making study type videos, you can be good at
     making reaction videos" lost "you can be good at making study type videos,". Tested with the speech model
     timing that word over the pause, as it does: about 2 in 5 of his lines said on purpose lost it. Now, by
     the speech model's own times, a pause counts inside the earlier try only once its first word has ended;
     by the letter model's exact times, from its start, as before. None lost now, French or English.
  2. **The try kept could lose its first words** - his line said four times, pauses inside two tries ("one with
     the jeans, one with the sports betting"), came out "one with the sports betting.": on a later look
     `findRepeats` paired a "try" made of pieces on both sides of tries already cut (the first try's "with the
     jeans" and the try kept's "one"), and the pauses of the tries cut between them counted as inside it. Now
     no pause counts inside an earlier try with a word of a try already cut between its words. 17 of 4,000
     random chains of 3-5 tries lost words of the try kept; now none.
  3. **A try cut before could be left in** - cutting a try for the pause inside it on the same look as the others
     could take away the try an earlier one was paired with next, leaving that one more than 8 s from the next
     try left (`findRepeats` pairs no further): never found again, it stayed. Four tries of "the best way to
     make money online is to start a small page", the third with a pause inside it, kept the first try. Now
     every try is first cut exactly as before (by a pause between it and the next), then, on what is left, those
     with a pause inside. 50 of 4,000 random chains kept something cut before (14 a whole try), 146 of 20,000
     random takes full of repeats; now none - what was cut before is cut, in the same place.
- What that costs against the entry as first written: by the speech model's own times, a pause right after the
  earlier try's first word counts only when its time for that word ends before the pause (about a third of the
  time in these tests - its ends run late); from the second word on, always. With the letter model, nothing.
  And in about 4 in 100 random chains of 3-5 tries, a try with a pause inside it stays where the tries cut first
  leave it more than 8 s from the next try - it stayed before this change too.
- Tried and held:
  - nothing said twice - 3,000 random takes of his own sentences (every pacing, "um"s, noise cutting, the letter
    model on, off or stopping, French, pauses of room, breath or noise, a click splitting one, the speech
    model's times stretched either way): the plan to the byte as before. Every take whose cut came out the same
    as before: the same plan, to the byte. None cut less than before;
  - the "what is this guy" loops, word for word, with pauses inside them: `heardLoops` drops the copies first -
    nothing cut, as before; two groups of repeats in one video: each by its own pauses;
  - where the cuts go: with the letter model no word outside the tries loses any sound and nothing of a cut try
    is left; by the speech model's own times a cut's ends are as rough as its times (up to about 0.15 s either
    way here) - the same as for a try cut by a pause between, before this change;
  - the plan the Cutter server sends back (JSON): the same cut, captions, a try brought back the same; IMG_2935's
    real run: the first try goes, by either model's times.
- Found and left as it is: the words said between the two tries (up to 3) go with the earlier one, as they did with
  a pause between - "you need to [pause] post daily. trust me. you need to post daily and you will grow" -> "you
  need to post daily and you will grow".
- Tests: `retakes.test.ts` (his four lines said straight through with a pause before them, the speech model's
  first word pulled back over it, the pause in one piece or split by a breath - both stay, every pacing; a
  pause after the first try's second word - it goes; one right after its first word by the speech model's time
  and the letter model's; his line said four times - the try kept whole; four tries with a pause inside the
  third - only the last stays) and `retakesSound.test.ts` (`planCampaignCut`: his lines with a pause before them
  in French, the letter model stopping or off, a click in the pause or not - the plan exactly as without the
  retakes; a pause after the second word - the first half goes; random takes full of repeats - never less cut
  than the rule before his answer).

## The Cutter's retakes: a pause inside the earlier try counts too (his answer)
- His IMG_2935 on his iPhone, with a pause the sound found counting (the entries below): "And you probably already
  tried to fix it." said twice in a row, and both tries still stayed. The sound found a pause of about a second,
  38.46-39.42 s - inside the first try by the letter model's times ("...tried [pause] to fix it.") - and the next
  try began 0.30 s after the first ended, under his pacing's shortest pause (0.35 s).
- Asked "Retakes: in IMG_2935 you paused about 1 s in the middle of the first try ('...tried [pause] to fix it.')
  and restarted 0.3 s later, so both tries stayed. Should the Cutter also cut an earlier try that had a long pause
  inside it?", his answer (2026-12-15): "Yes, cut those too".
- Now a pause the sound found inside the earlier try counts too (`retakes.pausedBetween`): at least as long as
  the pause his pacing cuts (0.5 s Natural, 0.35 s Balanced, 0.2 s Tight - the same pauses and the same
  shortest as the entry below), whether the cut took it out or kept it, starting once he has started the try -
  from its first word's start by the letter model's exact times; by the speech model's own times (French,
  captions off, the letter model stopping) only once that first word has ended, as it times a first word
  starting over the pause before it - up to the end of the next try's first word. It is looked for after every
  try is cut exactly as before (a pause between it and the next), on what is left (`retakes.cutRetakes`), and
  never in a "try" `findRepeats` only finds once a try said between its words is cut (the entry above).
- What can now cut differently, exactly: every try cut before is still cut, in the same place. Then, found again
  on what is left (up to 4 looks), a phrase said again whose earlier try holds such a pause, with none between
  the tries - the earlier try now goes, with the words said between the tries (up to 3), as with a pause
  between; before, both stayed. Then a try before it goes too, found again with the next try left, when the
  pause inside the try just cut lies between them.
  - IMG_2935: the first try goes - "And you probably already tried to fix it." once.
  - **The risk he took:** a line said again on purpose with a pause inside its first half now loses that half,
    on every pacing from its shortest pause - "you can be good [pause] at making study type videos, you can be
    good at making reaction videos" -> "you can be good at making reaction videos"; the same for "one with
    [pause] the jeans, one with the sports betting", "not [pause] for you, not for you", "a little [pause] bit of
    time or a little bit of money". A 0.3 s pause there: cut on Tight, kept on Balanced and Natural. By the
    speech model's own times a pause right after the first word ("not [pause] for you") counts only when its
    time for that word ends before the pause - its ends run late, so mostly not; from the second word on, always.
  - Three tries said straight on: a pause inside the first - it goes, the last two stay; a pause inside the
    middle one - it goes, and then the first too (paired with the last, the middle one's pause between them).
  - Words said between the tries go with the earlier one: "you need to [pause] post daily. trust me. you need to
    post daily and you will grow" -> "you need to post daily and you will grow".
  - In a chain of tries, an earlier try with a pause inside it stays where the tries cut first, as before, leave
    it more than 8 s from the next try left (`findRepeats` pairs no further) - as it stayed before.
- Unchanged: a line said straight through, no pause in the earlier try or between the tries - both stay; a
  pause before the earlier try - never counted, though the speech model times its first word starting over it
  (IMG_2935's second "And", 1.75 s early) or a breath splits it in two; a pause in the next try after its first
  word ends; a pause shorter than his pacing cuts; a video with nothing said twice - exactly as before, to the
  byte; every try cut before - cut the same, in the same place; how repeats are found (`findRepeats`), where
  each cut starts and ends (`heardCut`, `wholeParts`) and the words taken out (`wordsLeft`).
- Tested: `retakes.test.ts` (IMG_2935's real run - its pauses, the letter model's times and the speech model's:
  the first try goes, its words once; his four lines said straight through with a pause before them, a first
  word heard early into it, a pause after them and a breath inside under his pacing's shortest - both stay; a
  pause inside the earlier try after its first word, in its middle, before its last word - it goes; one in the
  next try after its first word - both stay; three tries) and `retakesPlan.test.ts` (`planCampaignCut` on every
  pacing, the letter model or not: his four lines with a 0.3 s and a 0.65 s pause inside the first half; IMG_2935's
  shape - the first try goes). The tests that said a pause inside the first try keeps both now say it goes. 70
  setups with nothing said twice compared, to the byte, against the plan before this change.
- Ships with ./deploy.sh; the Cutter server rebuilds itself from the push.

## Edit screen, the video before / after: tried hard - Play waits for it, Approve waits for it, the + never under a clip
- His ask (2026-12-15): "A + button on a white square at the very start of the first clip on the timeline, and the
  same + button at the very end of the whole timeline ... The added video shows on the timeline as its own clip at
  the start or end, plays in the preview, and is in the finished video ... not hiding the clip's trim arrows."
  Everything was tried in demo mode to break it; what broke is fixed:
- Play pressed right after you add a video (a big one), or right as the edit screen opens, now waits a moment for
  that video and plays it. Before, Play could start without it: it played you and skipped the video before, or
  stopped at your end without the video after.
- Approve is dimmed while a video you just picked is still being saved. Before, tapping it then made the video
  without the clip you had just added.
- Dragging the start arrow of your last clip: the + at the end (or the video after) now moves with your clips. It
  slid under the clip and its arrows while your finger was down.
- Full screen: the video before / after shows in the same frame as you, as in the finished video. It filled the
  whole phone - a video the shape of yours lost about a fifth of its width at the sides.
- Overlay's "Put on at" (and Sound's time) say the same time as the timer: they were off by the length of the video
  before.
- A very short video before / after (or the timeline zoomed out) no longer has "Before" / "After" sticking out over
  your first clip.
- Tried and fine: both + at 390x844 and 375x667, clear of the trim arrows after trims, a deleted first part, a
  split, zoomed in and out, the page never scrolls; the picker cancelled (nothing left), a non-video, a picture and
  a format this phone can't read (said in plain words, nothing added), 4K, a portrait clip with no sound, a 0.4 s
  and a 30 s clip, the same clip at both ends; Play from the start through both clips (picture, timer and
  playhead together, each sound heard once, Muted silent), Pause / Play inside a clip, scrubbed into one; the
  angle's own clip taken off one video only ("None" on the questions page, the next video still has it), Undo /
  Redo; "Edit 2": each video keeps its own; what you put on keeps its moment; a real render with the angle's clip
  taken off and a muted clip after: no clip before, the clip after silent, 17.28 s as the timer said.
- **Not tried on an iPhone.**
- Underneath:
  - `CutsEditor.play`: `endsReady` (each clip on the timeline read off the phone - `endFilesRef` - and opened -
    `PreviewPlayer.joinedRange` - or known not to open, `joinFailed`); not ready, the sound context is resumed in
    the tap and `playDrawn` waits for it, up to `END_WAIT_MS` (cancelled by a Stop or another tap, `playRun`).
  - `.tl-approve` `disabled` while `endAdding`, dimmed (`.tl-approve:disabled`).
  - The clip after and the + after add `shift.px` (his clips' slide while a start is trimmed).
  - `.cuts.full .review-frame video.end-view`: in the box his picture takes (`--ar`), not the whole frame.
  - `SoundPicker` / the Overlay picker's time: `posNow` (the timer's); the check flags' label too.
  - `EndTile`: "Before" / "After" only from `END_TAG_ROOM` px wide.
  - Tests: `endClipsEditor.test.tsx` (the slide, Approve waiting, Play waiting, the picker's time, the short clip).

## Edit screen: a video before and after, added with a white + at each end of the timeline
- His ask (2026-12-15): "Put back 'add a video before / after' in the edit screen ... A + button on a white square
  at the very start of the first clip on the timeline, and the same + button at the very end of the whole
  timeline. Tapping the start + adds a video from my phone before the video; the end + adds one after. Instantly,
  right from the timeline, no extra page, no scrolling. The added video shows on the timeline as its own clip at
  the start or end, plays in the preview, and is in the finished video. It can be removed like anything else on
  the timeline."
- What you see now, in the timeline editor (not the quick check): a white square with a + just left of your first
  clip, and the same at the very end of the timeline. Tap one: your phone's videos open straight away. Pick one: it
  is on the timeline at once as its own clip at that end (its frames, a thin purple edge, "Before" / "After"), and
  the video shows its first frame. Everything of yours - the headline, captions, what you put on - starts after
  the video before, as in the finished video; the timer counts the whole video.
- Play plays the video before, you, then the video after, without stopping; slide the timeline into one to see its
  frames. Nothing goes over them (as in the finished video): Overlay or Sound there says to move onto your video.
- Tap the added clip: Done / Sound on (Muted) / Delete. Undo and Redo work on it like the rest. An end that already
  has a video (yours, or the angle's) has no + - delete it first. It is the same video before / after as the
  questions page's "Add…": added here, it is there too, and the other way round.
- The + moves a little further out while your first (or last) clip is tapped, so it never covers the clip's arrow.
- The finished video: unchanged - it joins them as it always has. Made for real in demo mode with a clip added
  here and the same one added on the questions page: the same video (to the frame).
- Not in Play with the phone's own player (only used after the Cutter's Play failed twice on a video): it plays
  just your recording.
- **Not tried on an iPhone.** One test: open a video's Timeline editor, tap the white + left of your first clip,
  pick a video - it shows at once; press Play (it plays, then you), then tap it and Delete, then Undo.
- Underneath:
  - `endClips.ts`: the timeline with a clip at each end - `lead` + his kept parts + `tail` (`rawPos`, `spotPos`,
    `placeAt`, `nearestRaw`), the picks (`endClipId` = `clips.clipFor`, `offPick`: "none" over the angle's) and
    what is kept (`endStateOf`, `withEnds`: the picks, and a sound only where it changed).
  - `CutsEditor`: `ends` prop (`EndClips`); `EndAdd` (the 44 px white square, `VideoPicker`'s input laid over it,
    `pickArrived`/`pickSaved`), `EndTile` (its `useFilmstrip`); `endState` with Undo/Redo (`Snapshot.ends`);
    `followEnd`/`leaveEnd`/`endSpotRef` for the playhead in a clip (`.at-end` on the section, `video.end-view`
    showing its frame, `scrubEnd`/`seekEnd`); `Track` `lead`, bars, headline bar, ruler, timer (`timerText`)
    on the whole timeline; Overlay / Sound / words / a sound refused there (`ON_END_CLIP`).
  - `playClock.joinedSegments`, `PlaySegment.clip`, `SoundPiece.clip`; `PreviewPlayer.join` (each file opened
    once with `clipParts.openClip`, the render's own first frame and end), `videoFor`/`audioFor`, cover-drawn
    like `render.writeClip`, `onTime(raw, seg)`, `lastSegment()`.
  - `CampaignApp`: `cuts.ends` for every video but a two-part reaction (as the questions page's Add),
    `setEndClips` (one write of `job.day.clips`, `keepClipMuted` for a changed sound); `EditScreen` passes `ends`.
  - Undo/Redo now take how things stand before putting a snapshot back: read in the list's updater, Redo of a
    deleted clip brought it back instead of taking it off again.
- Tested: `endClips.test.ts`, `endClipsEditor.test.tsx` (the + shown and hidden, the input under the tap, add /
  error / Undo / Redo, Delete with and without the angle's, Muted, his video after the clip, Play's segments, the
  note), `playClock.test.ts` (`joinedSegments`), `previewPlayerJoin.test.ts`. In demo mode (Chrome for Testing,
  390x844 and 375x667): both +, each added, tapped, Play through the video before and after to the very end, Stop
  inside one, scrubbed into one, Overlay and Sound there, Muted / Delete / Undo / Redo, a wide clip (fills the
  frame), Back to the questions page (same clips); the page never scrolls. Real renders, ffprobe: 3 s red clip +
  13.263 s of him + 4 s blue clip = 20.288 s, 440 Hz then 880 Hz where the clips are, the headline only from 3 s.

## The Cutter's retakes: the headline keeps the try kept's first word; the pause the sound found, tried hard
- Fixed: when the speech model timed the try kept's first word starting a second or more before it is said -
  pulled back over the pause before it, as it timed IMG_2935's second "And" (39.26 s, the letter model 41.01 s)
  - that word was not known as the captions' same word and went with the cut try out of the speech model's own
  words (`plan.words`): "Stop scrolling right now" made the headline "Scrolling right now" again, and a name said
  there brought no picture. It happened with a pause the pacing cut of a second or more (the letter model on),
  and the pause the sound found (the entry below) makes it happen with one the cut kept too. A word is now also
  known by its end, within a second (`retakes.wordsLeft`). Measured on 1,332 retakes cut (pauses 0.4-1.8 s, the
  speech model's times as it really writes them): 44 lost that word, now none.
- What can now cut or caption differently, exactly: nothing in the cut or the captions. Only `plan.words` - the
  headline written from his first line, the campaign it is sorted into, the pictures its names bring - keeps
  the try kept's first word in that case. A word matched by its start goes exactly as before; one matched by
  neither its start nor its end goes by its middle, as before.
- Tried hard (`retakesSound.test.ts`, `planCampaignCut` with and without the sound's pauses):
  - nothing said twice: 2,000 random takes (every pacing, "um"s cut or not, noise cutting, the letter model on,
    off or stopping, French, pauses of room, breath or noise everywhere, the speech model's times stretched
    either way) - the plan exactly as before, to the byte (300 of them kept as a test);
  - his lines said on purpose ("you can be good at making study type videos, you can be good at making reaction
    videos", "one with the jeans, one with the sports betting", "not for you, not for you", "a little bit of
    time or a little bit of money") with a breath between the tries: with the letter model's own times, exactly
    as before on every pacing - kept while the breath is under his pacing's shortest pause, the first try cut
    from it (about 0.2-0.3 s Tight, 0.35-0.45 s Balanced, 0.5 s Natural, as the word ends fade) - so a natural
    breath at the comma already cut them on Tight, and on Balanced from about 0.4 s. Now cut from the same
    lengths where they were kept: in French, and where the letter model times the first try's last word over
    the breath.
  - random talk full of repeats with random pauses (1,500 takes): never a throw, only taken away, never a word
    outside a try cut; a try at the very start or end of the video, five tries in a row, an "um" between - only
    the last try, whole; the plan sent back by the Cutter server (JSON) the same.
- Found and left as it is (the entry below says each exactly): with no pause cut between the tries, the cut ends
  where the next try's first word is timed to start, so a start timed a little late takes that much of the word
  with the cut try - a few hundredths of a second with the letter model, up to about 0.2 s in French. Ending the
  cut at the pause's end instead was tried and dropped: where the speech model times the first try's last word
  back over a pause inside it, it left that whole word in the video.

## The Cutter's retakes: a pause the sound heard counts too, though the cut kept it (his answer)
- On his iPhone (IMG_2935, 2026-12-15) "And you probably already tried to fix it." was said twice in a row and
  both tries stayed: one kept part covered both (36.84-42.77 s), no pause cut between the tries; the speech
  model had the second "And" 1.74 s long (39.26-41.0 s). Asked "For retakes, also count a pause heard in the
  sound when the cut kept it?", his answer (2026-12-15): "Yes count it".
- Now an earlier try also goes when the sound itself found a pause between the tries that the cut kept: the
  Cutter's own silence finding (`findSilentRanges`, before any word puts a pause back - the plan's `silences`,
  handed to `retakes.cutRetakes`), at least as long as the pause his pacing cuts (0.5 s Natural, 0.35 s Balanced,
  0.2 s Tight). It is looked for from the middle of the last word both tries share to the END of the next
  try's first word, since that word can be the one stretched over the pause (`retakes.pausedBetween`).
- What can now cut differently, exactly: a phrase said again where the cut kept the pause between the tries - a
  word timed over it - when the sound found that pause at least as long as his pacing's shortest, from the
  middle of the last word both tries share (findRepeats' match - "making" in "you can be good at making study
  type videos, you can be good at making reaction videos") to the end of the next try's first word as timed:
  the earlier try now goes, as one with a pause the cut took out already did. The cut keeps such a pause only
  where a word's time holds it in: the letter model timing a word over it, the speech model's own word ends in
  French (no letter model there), noise cutting bringing back the start of a word in a breath. So:
  - English with the letter model's own times: nothing changes (his lines said on purpose, every pacing - the
    plan as before, to the byte);
  - French, or the letter model timing the first try's last word over the pause: his lines said on purpose with
    a breath between the tries are now cut from his pacing's shortest pause (before: kept - in French up to
    about 0.5 s, the speech model's late word ends holding the pause in);
  - a pause in the first try's own words after the part both share counts ("making... study type videos,"), as
    it did when the cut took it out;
  - a pause after the next try's first word counts when that word is timed over it (the letter model, or in
    French the speech model, stretching it);
  - in French, or with noise cutting when the letter model didn't time the words (captions off, or it
    stopped), a pause inside the part both share can count when the speech model times the first try's last
    shared word back over it ("not for... you, not for you") - as it did when the cut took that pause out.
  Everything else stays as it was:
  - no pause in the sound between the tries (said straight through: "not for you, not for you", "you can be
    good at making study type videos, you can be good at making reaction videos") - both stay;
  - a pause the sound found only inside the part both tries share, or only after the next try's first word as
    timed - both stay;
  - a pause shorter than his pacing cuts - no pause;
  - a video with nothing said twice - exactly as before, to the byte; how repeats are found (`findRepeats`) and
    where each cut starts and ends (`heardCut`, `wholeParts`) - unchanged; the words taken out (`wordsLeft`) - see
    the entry above.
- IMG_2935 itself, on his iPhone with this change (BrowserStack, 2026-12-15): both tries still stay - the same
  cut, no `retakes` report. The letter model, whose times the captions and this rule read, puts only 0.30 s
  between the tries (40.71-41.01 s, under Balanced's 0.35 s) and the extra time inside the first try ("tried"
  37.94-39.46 s, "to fix it." 39.52-40.71 s). A pause the sound found where the speech model heard one
  (39.2-40.9 s) would have been cut - the letter model's "fix" and "it." start inside it and hold nothing in -
  and his cut has none there; a pause after "tried", inside the first try by the letter model's times, leaves
  the cut as his phone made it and doesn't count. Counting a pause by the speech model's times too would cut
  this clip if its pause is that one, and also his lines said on purpose with a pause inside the first try
  wherever the speech model times a word over it - his call.
- Where the word timed over the pause is the next try's first word, stretched back into it, the cut ends where
  that word is timed to start: the part of the pause it covers stays at the start of the try kept - it was in
  the video before too. (On IMG_2935 the letter model times that "And" at 41.01 s, past the pause.) Timed a
  little late, that much of its start goes with the cut try (a few hundredths of a second with the letter
  model, up to about 0.2 s in French): with no pause cut between the tries, there is no gap for the cut to end
  in.
- Tested: `retakes.test.ts` (IMG_2935 with the speech model's times and with the letter model's - the first
  try goes; a pause by the letter model's times inside the first try - both stay; a pause shorter than his
  pacing cuts; his lines said straight through with pauses before and after them - both stay; a pause after the
  next try's first word - both stay; three tries in one kept part, each by the pause after it) and
  `retakesPlan.test.ts` (`planCampaignCut` on every pacing with the letter model timing a word over the pause:
  the cut kept it, the first try now goes; a pause the cut kept inside the first try - the plan as before, to
  the byte; the rule-zero comparison). 70 setups with nothing said twice compared, to the byte, against the
  plan before this change.
- Ships with ./deploy.sh; the Cutter server rebuilds itself from the push.

## Edit screen on the iPhone: the video shows the moment it opens; Edit on the headline keeps the time where it is
- Found testing on a real iPhone (iPhone 17, iOS 26, Safari, through BrowserStack - the demo and his three raw
  clips), 2026-12-15:
  - The edit screen's video never loaded on the iPhone: black when it opened, an old frame after Play, and
    scrubbing showed nothing (Play itself drew its own frames, so it looked fine while playing). It now loads at
    once - the first frame shows when the screen opens, and scrubbing shows each moment.
  - Tapping the headline (or your words) and Edit sent the timer back to where the last Play had stopped, and
    counted that Play twice in the phone's reports. The time now stays where you scrolled.
- Not changed: Play itself (smooth on the real iPhone: no holds, first frame 87-170 ms on the demo, 260-710 ms on
  his 4K clips), and how anything is cut or made.
- Underneath: `CutsEditor` asks its `<video>` to `load()` once its blob source is set (iOS Safari left it at
  readyState 1 with a seek that never ended; on the real iPhone `load()` made it ready at once). `Run.stop()` in
  `previewPlayer.ts` returns null once it has stopped (it returned the old moment again), and `CutsEditor.stop()`
  leaves the drawn frame for the video's own 'seeked' when nothing was playing. Tests:
  `editorVideoLoad.test.tsx`, `previewPlayerSound.test.ts` (each fails without its fix). Re-checked on the real
  iPhone after this change: see the next entry.

## Warm-ups: drop videos in, each gets its niche's headline and song - save or post
- His ask (2026-12-15): "keep it simple ... remove the 'accounts gone cold' section ... a bank of different
  headlines for the warmup posts, with a bank of different musics ... classified by category ... I just drop in
  all the videos I want. The music and the headlines are already set. They're in a closed section that I can
  open again ... it gives me the results of each video depending on the niche. I can just save it ... or
  directly post to an account that's already connected to Postiz." His picks: the Cutter guesses each video's
  niche; replace the old warm-ups entirely; everyone reads the bank, only he changes it.
- More -> Warm-ups is now: a drop zone; "Headlines & songs" folded under it (stays as he leaves it) with the 7
  niches - AI/tech, Fitness, Video editing, Finance/trading, Actualities, Self-improvement, Sports betting - each
  with its headlines (he adds several at once, one per line, or ✕ one) and songs (ticked from his music bank,
  played with ▶); then each video he dropped: its niche (Claude read one frame - "guessed"; a tap changes it and
  makes it again), its headline and song (the least used of the niche, so each comes round), Save (share
  sheet), Post (tick accounts -> Post now, sent at once to exactly those, the headline as caption), Another
  headline, Remove. A niche with no headlines yet says so, and its videos are made the moment it has some.
- His CUTTER bot fills the headlines: `list_warmup_bank`, `add_warmup_headlines` (never twice); the guide it
  reads tells it how (6 words at most). Songs he picks himself in the Cutter.
- Gone: the shared warm-up ideas and their approving, filming warm-ups in the Cutter, warm-ups posted by
  themselves between batch videos, "accounts gone cold" (in Warm-ups and in Analytics), People's Partner switch.
  Warm-ups already sent to the server before this still go out as they were.
- Server: `cutter/warmbank.ts` (+ `warmbank`, `warmbank-save`, `warmbank-urls`), the old warm-up actions
  removed; postiz `warmup-niche` (`warmupNiche.ts`); a post by hand can name its accounts (`byHand.only` ->
  `rules.only` + `anyAccount`).
- Seen in the demo at 390x844 (as him and as a student): drop a video -> niche guessed -> made with a niche
  headline -> Post to one account -> "Posted to 1 account"; the bank folded and open, read-only for a student.
  The niche guess and the posting were the demo's pretend server; **not tried on an iPhone or with real Postiz**.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).

## Trybe: Submitted, and a Revisions section; the server lines gone
- His ask (2026-12-15): a SUBMITTED button, asked for when he saves a video so he doesn't forget, the
  submitted ones in a revisions section folded away; and no "On your server, not on this phone" section.
- Trybe tab now: "To send to Trybe" on top (watch, Save, Edit again, Approved, Submitted). Right after
  Save, a purple "Saved. Sent it to Trybe? [Submitted]" shows on that video. Submitted moves it to
  "Show revisions (n)", folded: Save, Edit again, Approved, "Not submitted" to undo. A video edited again
  after it was submitted comes back up to send again ("edit 2 · edit 1 was submitted").
- Removed from the tab: the "On your server, not on this phone" list (Bring back to this phone), the
  "on your server ✓ / going to your server" words and the server notes. The backup to his server still
  runs, quietly (`tribeBackup.ts` unchanged; `bringBack` is no longer offered on screen).
- How: `StoredJob.tribe.submitted` (the go sent) / `submittedAt`, `store.submitTribe`/`unsubmitTribe`,
  `tribe.tribePlace` ('send' | 'revisions' | 'approved'), `TribeView`.

## Edit screen: what broke when we tried hard to break smooth Play, the videos put on and the no-box tools, fixed
- Tried in demo mode (Chrome, at 390x844 and 375x667), against the three changes before this one:
  - Play: Play/Pause 20 times fast, Play at the very end and just before a cut, a finger on the timeline while
    playing and Play again, clips at 0.5x / 2x / 3x side by side, Undo and Redo while playing, the captions,
    Overlay and Extra edits opened while playing, the headline tapped while playing, the screen turned while
    playing, the page hidden and frozen while playing, decoders failing, 12 Plays in a row.
  - Videos put on: two at once, one over a cut, one longer than the rest of the video, one deleted while
    playing, Whole video and Muted / Sound on tapped while playing, a 4K one, five at once, Play inside one
    after a finger scrub, Play right at its end, a 6x slower phone, a phone that only plays after a tap
    (pretended), a sound put on.
  - The no-box tools: a picture, a video, words, a sound and the headline tapped, every tool of each, Undo
    after each, a new picture named.
- Held: the timer and the timeline agreed with the picture on every frame of Play (but for the cut changed
  while playing, below); nothing left slid or out of place after Stop; never stuck playing; no sound after
  Pause; nothing kept growing over 12 Plays; videos put on moved within 50 ms of their moment and stayed within
  0.1 s of your video (0.15 s on the 6x slower phone), jumped at most once (when Whole video moved one), never
  replayed after their end, never heard while muted or after Pause or Delete; nothing tapped covers the video
  or the picked bar's ends; the toolbar never slides sideways at 375 wide; the page never scrolls.
- Fixed:
  - A picture, video, words or sound put on, then Done: in 6 of 8 tries it was gone from the video (it started
    a few thousandths after the playhead) until you moved on. It now starts on the playhead, and stays.
  - Undo right after putting something on: the toolbar kept Done and a Delete of nothing, and the captions'
    arrow stayed away. Now nothing stays picked.
  - Undo after changing the look of your words took the words away, with all you had typed. The look is now a
    step of its own: Undo puts the look back.
  - A picture (or video) from your phone deleted, then brought back with Undo: back on the edit screen, but left
    out of the finished video (its file was let go at Delete). Its file is now kept until you are done.
  - Undo, Redo, a clip's speed or a cut brought back while Play played: the picture and your voice went on with
    the old cut while the timeline and the timer showed the new one, and Play ended where the old cut did. Play
    now stops, as it does when your finger touches the timeline; Play again plays the new cut. (Changing what
    you put on while it plays doesn't stop it.)
  - The phone's own player (only used after the Cutter's Play failed twice on a video) stands still at each cut
    while it moves to the next clip, and the videos put on played on: up to 0.25 s ahead here, more at each cut
    (up to a second a cut on 4K). They now wait with it: 0.09 s off at most.
- Seen, not changed (older than these changes): with the playhead in or after a clip, changing that clip's
  speed (or its Undo / Redo) while not playing leaves the timeline where it was while the timer shows the new
  time - Play puts it right. Turned sideways in Safari the video has no room (the app on the home screen stays
  upright). A picture put on can be picked by a tap in the quick caption check, which has no toolbar for it -
  its tools are in the Timeline editor.
- How it cuts and captions, and the finished video: unchanged.
- **Not tried on an iPhone.** One test: put a picture on in the middle of a clip and tap Done (it stays); tap
  Undo (nothing stays picked); press Play, then Undo while it plays (Play stops).
- Underneath:
  - `CutsEditor.putOnAt`: `addOverlay`, `addText` and `addSound` take `at` as the playhead's moment floored to
    the hundredth (was rounded: `upAt` then said it wasn't up yet at the playhead once unpicked). A moment in a
    cut lands at the next clip's start, as `outputTime`, `cutTime` and `MomentPlacer` all place it.
  - `restore` (Undo/Redo) unpicks a `selectedPic` the snapshot no longer has.
  - `removePicture` no longer drops the thing's file from `newFiles`: `CampaignApp.keepCuts` saves only the files
    of what is still on the video, so a deleted one's file is not kept, and one brought back by Undo has it.
  - The words' Style row `record`s before a new look.
  - `drawnKeep`: the `keep` a drawn Play started with (`playDrawn`, cleared in `stop`); a `useEffect` on `keep`
    stops a drawn Play when it changes. The element Play (`editPlay`) follows cut changes itself and is left be.
  - The element Play's `jump` sets `clockOn` false and `clockFrom` to where it goes, so `followOverlays` rests
    what is put on until its clock moves on from there (as `onHold` does for the drawn Play).
- Tested: `editPicked.test.tsx` (put on then Done with the playhead between two hundredths; Undo right after;
  Delete then Undo keeps the phone file; the words' look undone), new `playCutChange.test.tsx` (a pretend
  drawn Play stopped by a cut brought back and by Undo, not by Whole video on a picture). In demo mode
  (Chrome, 390x844 and 375x667): the cases above, each fix before and after.

## Edit screen: a video you put on plays the moment it comes up
- His report (2026-12-15): "Overlay video sometimes doesn't play when I press Play."
- What happened (a video from the phone put on a talking video, in demo mode, Chrome at iPhone size):
  - The video you put on was only made when its moment came: it had to load then (and its loading was started
    twice), so it stood still 0.3 to 1.2 s after its moment and moved only half the time it was up.
  - Play pressed with the playhead inside it started it at the tap, half a second before your video moved; it
    was then pulled back by jumps.
  - A 4K video put on, with Play started before it, never played in half the tries: it was sent back to your
    video's time again and again, each jump undoing the one before.
  - On an iPhone that only lets a video play after a tap (Low Power Mode is reported to do this; tried here by
    pretending), it never played - and nothing said so: each refusal was swallowed and tried again on every
    frame.
  - When your video's own Play waited for a clip at a cut, the video put on played on and got ahead of it.
- Now:
  - Every video you put on is on the page from the moment the edit screen opens - hidden, on its first frame -
    so it starts the moment it comes up.
  - It starts when your video starts moving, not at the tap, and waits whenever your video waits.
  - It keeps with your video by playing a touch faster or slower; only when it is half a second off is it
    moved, once, and not again for a second and a half.
  - Once it has ended it is never started again (no more end played twice).
  - The tap on Play also lets every video you put on play later: an iPhone lets a video play without a tap only
    once a tap has played it.
  - If the phone still refuses to play it, or can't play the file, the Cutter says so (a report), once - not 60
    times a second in silence.
  - The sounds you put on (Sound) do the same: they start with your video, keep with it and wait when it waits.
- Measured, before -> after (a 6 s phone video put on, demo video, Chrome at iPhone size; 4 runs before, 2
  after, each case; "moving" = its picture moving, counted on the screen's own refreshes):
  - Put on in the middle of a clip, Play from 1.5 s before it: moving 1.0 to 1.2 s after its moment -> within
    the same screen refresh (21 ms at most); off from your video by up to 186 ms -> 16 ms.
  - Put on right at a cut: 0.33 to 0.46 s late -> on time; off up to 233 ms -> 27 ms.
  - Play pressed inside it: started 0.17 to 0.52 s before your video moved, then 1-2 jumps, off up to 0.59 s ->
    on time, no jump, off up to 24 ms.
  - Play after scrubbing back and forth: 1.0 to 1.1 s late -> on time.
  - A 4K video put on, Play inside it: up to 5 jumps, off up to 1.9 s -> no jump, off up to 37 ms.
  - A 4K video put on, Play before it: never played in 2 runs of 4, 1.2 s late in the other 2 -> on time.
  - A phone that refuses a play without a tap (pretended): never played in 4 runs of 4 -> on time in both, the
    tap on Play having let it.
  - Its loading started twice on every Play -> once, when the edit screen opens.
- What you put on, where and for how long, and the finished video: unchanged.
- His phone now reports, once a visit, how the videos and sounds put on went in Play: how long after its moment
  each one moved, how far off it got, the jumps, the refusals. Numbers only.
- **Not tried on an iPhone.** One test: put a video from your phone on a talking video in the middle of a clip,
  and another one right at a cut; press Play a second before the first one, Pause inside the second, Play
  again. Then once more with Low Power Mode on. Each should move the moment it comes up and stay with you.
- Underneath:
  - New `overlayPlay.ts`: `followOverlay` (one overlay at one frame of Play: still until `clockOn`, started at
    its moment from the clock's time, ±6% `playbackRate` within half a second, a seek only beyond it - at most
    every 1.5 s, never over a seek going, 3 a Play, landing as far ahead as the last one took - never while it
    is still starting, never in its last moments; `ended` -> never again; `NotAllowedError` -> `onRefused`
    once, a video with its sound first tried again muted; `AbortError` -> again next frame), `unlock` (`play()`
    + `pause()` muted inside the tap, once per element), `rest`, `overlayLine` (the report).
  - `CutsEditor.followOverlays` runs it for every video and sound put on, on each frame of Play
    (`followTime`) and at `PlayHandlers.onHold` (new: `previewPlayer` says when its clock waits and goes on);
    `clockOn` once the clock has moved on from where it stood at `onStarted` or after a wait (`clockFrom`: the
    Cutter's sound starts a few hundredths after its first frame), or when the phone's player starts (the
    fallback Play, a Check's `listenTo`); `stop()` rests them and sends the report; `play()` unlocks them. The overlay `useEffect`s
    keep only the still positioning (no `play()` any more); `load()` is asked only when the video isn't
    loading already (it threw the load away).
  - Every video put on is rendered all along in `overlays` order (a playing `<video>` is never moved), hidden
    (`visibility: hidden; pointer-events: none`) while it isn't up or picked; `onError` reports once a page.
  - Not here: a tap on a video put on still picks it (playing from it was not wanted); the panel's ▶ goes with
    the change to what a tap opens.
- Tested: `overlayPlay.test.ts` (waiting for the first frame, the start, nudges, one seek and no loop, the
  three-seek cap, left alone while starting, never restarted once ended, stopped by the phone, waits with the
  clock, refusals of a video and of a sound, a start broken off, unlock), `overlayPlayback.test.tsx` (on the
  page all along and hidden, unlocked in the tap once, a file it can't play said once). In demo mode at
  iPhone size (Chrome): the seven cases above, base and after in turn.

## Edit screen: what broke when we tried hard to break the one-screen editor, fixed
- One panel at a time, the captions too: Extra edits hides the captions' arrow like every other panel, so the
  captions never open over it. (The tester also found a dragged bar's panel covering the bar, and a second panel
  opening under the captions - both gone with "a picture, video, words or sound tapped opens no box" below.)
- A video where every word is said while the headline is up: switching "Captions on the hook" off in the timeline
  editor made the captions and their switch vanish until you went back. The switch now stays in the captions'
  sheet, with a line saying why there are no captions.
- Check N also shows when the only sounds to check are short noises the cutter cut, and opens them unfolded: their
  list (Listen / Put it back - a short word heard as a noise comes back from there) was under the timeline before,
  and had nowhere to be on the one-screen editor.
- Back (or Approve) while the headline's box was still open on the video could, on the iPhone, write the video's
  older edits over the new ones on the phone: words or pictures put on in that visit were gone once the app was
  closed. What is saved is now always the latest.
- Unchanged: the quick check, the editor without captions, the clip timelines of a batch.
- Checked in Chrome (demo mode) at 390x844, 375x667 and 440x956, before the headline's box went (bec03fd): the
  page never scrolls in any state; every pair of panels opened one after the other leaves one open and a way to
  close it; the headline typed with 80 characters, a new line, emoji and French accents is the one saved; caption
  style and size from the sheet are drawn and saved; a tap on the video plays and pauses, a caption dragged does
  not play. Not tried on an iPhone.
- Seen, not changed: on a 375x667 screen the captions' sheet at half height shows no phrase (the style and size
  rows take the room) - its grip makes it taller, and it stays so; at 390x844 it shows two.
- Underneath: `CutsEditor` `panel-open` also with Extra edits; `listed` (Check N's count and
  header, the noises' fold open); `CaptionReview`'s no-words branch on one screen (not the quick check) is the
  arrow and the sheet with `HookSwitch` (`sheetArrow`, `sheetApprove` shared with the usual return).
  `CampaignApp.saveHeadline` reads `jobsRef`: it runs as the edit screen closes with the box open, after
  `keepEdit`, and its render's `jobs` was older. Nothing that cuts or captions changed.
- Tested: `editToolbar.test.tsx` (a bar dragged and tapped: no panel, still picked; picked under the sheet: no
  second panel; Extra edits hides the arrow; only noises), `editScreen.test.tsx` (the hook switched off in the timeline editor
  stays in the sheet) - each fails on the code before. The Playwright checks are kept in
  `/tmp/claude-0/s/041028874274/scratchpad/lcheck/` (`noscroll.cjs`, `panels.cjs`, `headline.cjs`, `race1.cjs`,
  `edge2.cjs`, `look-taps.cjs`), screenshots in `/tmp/claude-0/s/041028874274/scratchpad/shots/lcheck/`.

## Claude's caption check: nothing paid for twice, an Undo stays undone
- Found by testing the two changes below (Claude starting on the questions page, Back to the questions page) in
  demo mode, with Claude's answers slowed down and every request counted. Four ways it paid for nothing or put
  back what you had taken back - fixed:
- Edit 5, then "< Videos" right away: the videos still waiting their turn were sent to Claude after you had left
  (paid for videos on no screen). Now they are never sent; the three already on their way finish and are kept for
  when you open those videos.
- Edit 5 (or 4), "Captions on the hook" switched on, then off again a moment later: the hook's checks waiting
  their turn were all still sent afterwards - three checks paid for nothing. Switching back now cancels them.
- "Captions on the hook" on from last time and switched off (on the questions page, or on the edit screen and
  then Back): Claude was asked again for phrases it had just read with the hook on. Now its answer is used - one
  check, not two. (Phrases you typed yourself in between, or grouped differently since, are still checked.)
- A Claude fix you took back (Undo change) came back by itself when Claude was asked again (Goes to another
  campaign or angle, or the hook switched on) and its answer was still on its way when you tapped Next. It now
  stays taken back, whether the answer came before or after Next.
- Held, as built (one request each): Next at once, Next while Claude reads, Next after the answer, Back and Next
  twice with nothing changed, cuts changed then Back and Next, a failed check (no signal, server busy, server error)
  asked again once on Next or Back; Edit 4 straight through - one check per video, each its own answer. Back from
  Edit and Edit N goes to the questions page with the rest of the round in order; from a set-up row, the Timeline
  editor, Edit again (Posts) and Trybe it goes to the list. Cuts, speed, words, pictures, a bank video, a sound, the
  headline typed on the video, caption style and size, the hook and typed captions are all there after Back and
  after Next. Pictures after Back match the timeline; Goes to swaps the old campaign's for the new one's and keeps
  yours. Reactions, a video whose recording is gone, and one listened to on the Cutter server: nothing breaks.
- Not tried on an iPhone.
- Underneath: `captionCheck.ts` - `start` drops the video's checks still waiting their turn that are set another
  way before it looks for one set this way (it did after, so switching back left the other way's waiting checks to
  be sent), and starts none when a check of the same video and place has read every one of its phrases (`readsAll`:
  asked as they are, or written so by Claude); `asked` waits on such a check still on its way; a dropped check leaves
  the list at once, so switching straight back asks again; new `drop(job?)`; `view` (a check waited for) leaves out
  fixes he has had in front of him (`presented`), as `marksFrom` already did for answered ones. `CampaignApp`: every
  check still waiting is dropped when neither the questions page nor the edit screen is open, and a video's when it
  has nothing to read as set now (`startChecks`). Server unchanged. The cut and how captions are made are untouched.
- Tested: `captionCheck.test.tsx` (new: the hook on and off in an Edit N; leaving the questions page; the hook off
  after Claude read it on - one request, waited on, its marks, typed words still checked; an Undo not put back by a
  check still on its way). Demo-mode scripts and their logs in `/tmp/claude-0/s/041028874274/scratchpad/qcheck/`,
  screenshots in `/tmp/claude-0/s/041028874274/scratchpad/shots/qcheck/`.

## Edit screen: a picture, video, words or sound tapped opens no box either - the whole video stays in sight
- His report (2026-12-15): "let's say I want to drag and drop an image like an overlay. The box at the bottom that
  shows me the picture: we don't need the thing that says 'starts at certain second, ends at certain second,' just
  the whole video and the delete picture. You don't have to make the box that big. You can make it smaller so I can
  actually see the whole preview, and it doesn't block the preview at all."
- Tap something you put on (on the video or its bar): no box comes up. Its buttons are the row at the bottom,
  and the video and the timeline stay in full sight - drag its bar's ends to change when it shows, drag and pinch
  it on the video, as before.
  - A picture: Done, Whole video, Delete.
  - A video: Done, Muted / Sound on, Whole video (only when the video is long enough to last the whole edit),
    Delete.
  - Your words: Done, Edit, Style, Whole video, Delete. Edit types them right on the video where they are, like
    the headline (a second tap on them does it too). Style turns the row into Back, White box, Outline, Snapchat.
  - A sound: Done, Volume, Whole video, Delete. Volume turns the row into Back and the volume slider.
- Whole video: one tap and it shows from the start of the video to its end; the button lights up once it does.
- Gone, as you said: Starts / Ends with the exact time, with the frame-by-frame arrows and Start here / End here
  that were on those lines, and the tips that were in the box. The bar's ends set when it shows.
- Words put on (Overlay -> Words) are typed right on the video at once, the keyboard up.
- A picture or video from your phone: "Name it" is asked in the row at the bottom (Save / Later), not over the
  timeline; Save or Later brings its buttons back. While you type the name it sits just above the keyboard.
- What you tap brings its bar into sight in the timeline: with more than three rows, a bar in the rows below
  stayed out of sight until you slid the timeline up.
- Checked in Chrome (demo video, a 4 s test video, a phone picture, words, a song) at 390x844, 375x667, 393x852 and
  440x956: in every state nothing covers the video or the picked bar's end, the page never scrolls and the row
  never slides sideways; a real drag on the end of a picked picture and a picked video made each shorter by 60 px.
  Screenshots: before `/tmp/claude-0/s/041028874274/scratchpad/shots/ovl/before/390x844/` (`12` to `22`), after
  `/tmp/claude-0/s/041028874274/scratchpad/shots/ovl/after/390x844/` (`12` to `23`); the checker
  `/tmp/claude-0/s/041028874274/scratchpad/ovl/shoot-ovl.cjs` (the 4b no-scroll states and these).
- Not tried on an iPhone: the keyboard for your words and for a name, and the drags, were done in Chrome.
- Underneath: `CutsEditor` - the picked item's `.pic-edit` box and `TimingRow` are gone (with `FRAME_SECONDS`,
  `kindOf`, `Thumb` and the dead `.pic-edit`, `.timing-*`, `.words-input`, `.pic-missing` styles). The toolbar's
  picked row: Done; his words' Edit (`editWords`: `HeadlineTyping`, now with `placeholder`/`label`, in
  `typingWords`/`wordsBox`/`wordsInput`, made and focused within the tap with `flushSync`; `endWordsEdit`; a second
  tap `wordsTap`) and Style (`panel` 'style': Back + `HEADLINE_STYLES` drawn by `STYLE_ICONS`); a video's
  Muted / Sound on; a sound's Volume (`panel` 'volume': Back + `.tl-volume`); Whole video (`canWhole`, `isWhole`,
  `wholeVideo` - the old button's numbers); Delete. 'style' and 'volume' close when what is tapped changes, as
  'speed' does (`goesWithTapped`). `addText` puts the words on and starts typing them in the same tap. The naming
  card is the nav's content on one screen (`FloatPanel` `inRow`, `.tl-float.in-row`, the nav "Name it"); the
  editor without captions keeps it above the toolbar. A picked bar out of sight inside the timeline is slid into
  it with `scrollTop` only (never sideways: that is the playhead). Nothing that cuts, captions or renders changed.
- Tested: new `editPicked.test.tsx` (each kind's row, nothing over the video or the timeline, no Starts / Ends,
  a picked picture's bar end dragged, Whole video, a video's sound and Whole video only when long enough, Volume's
  row and slider, words typed on the video by Edit and by a second tap, a tap off them done and not Play, emptied
  words gone, the name asked in the row, the same rows where the screen scrolls), `cutsPictures.test.tsx`,
  `editorOverlays.test.tsx`, `editToolbar.test.tsx` (moved to the row). The headline change's bar-end test failed
  under load (5.1 to 5.7 s for 5): jsdom gives every box a width of 0, so the finger counted as at the timeline's
  edge and its slide-by-itself (`edgeScroll`) added a frame or more - now the test gives the timeline a 1000 px box
  (six runs at once: all pass). Only the test changed; a real finger is unaffected.

## Edit screen: Play is smooth - the picture, the timeline and the captions move evenly
- His ask (2026-12-15): "Smooth Play. Read the git log of CutsEditor.tsx, previewPlayer.ts, playClock.ts,
  editPlay.ts; find what still stutters; fix it without starting over."
- What still stuttered (Play timed frame by frame, at iPhone size, in demo mode):
  - The whole edit screen was drawn again on every frame while it played - about half of the phone's time -
    so now and then a frame came late.
  - The picture followed his sound's clock, which the page only sees in steps (9 to 29 ms here): a frame of
    a 30 fps video stayed on screen 1, 2 or 3 screen refreshes by chance, and the timeline moved 0 to 6 pixels
    a refresh where it should move 1.8 every time.
  - The timeline was scrolled on every frame, and a scroll moves in whole pixels.
  - A clip at another speed (Speed): its sound, made faster or slower with his pitch kept, was worked out on
    the page itself - 35 to 260 ms for each 1.5 s of sound - and the picture stood still meanwhile: up to
    0.7 s in 7 s of Play at 1.5x.
  - One decoder error (his phone 2026-12-10, another login's 2026-12-14) sent every Play of the visit back to
    the phone's own player, which stands still at every cut.
- Now:
  - While it plays, only the timer, the captions and what is drawn over the video move each frame; the rest
    of the screen is drawn again only when something on it changes - a picture, words, a video or a sound you
    put on coming up or going, the headline going, the next clip, the next half screen of timeline - and once
    a second.
  - The picture keeps time by the screen itself, locked to his sound: every frame stays up the same time. His
    sound is laid exactly as before.
  - The timeline glides under the playhead, to a fraction of a pixel; Pause leaves it exactly where it stopped.
  - The sound of a clip at another speed is worked out off the page, by the same code as the finished video,
    so it sounds the same.
  - A decoder that gives up: that clip is read again and Play goes on. If Play still stops, the next Play
    starts fresh; only after two Plays in a row stop does that video (only that one) go to the phone's player.
  - The timeline's small pictures wait while it plays.
- Measured, before -> after (demo video, Chrome at iPhone size, 7 s of Play, runs taken in turn):
  - 1x (4 and 5 runs): frames up exactly two refreshes, as a 30 fps video should be, 68-84% -> 96-99%; frames
    up three refreshes or more 16-30 -> 1-3; late screen refreshes 5-30 -> 0-6; timeline moving 1.5-2.2 px a
    refresh 45-55% -> 92-94% of the time; the screen drawn again 56-60 times a second -> 2.4, its work 2.7-3.0 s
    -> 0.1-0.2 s of every 7 s.
  - Every clip at 1.5x (3 runs each): the picture stood still up to 67-733 ms and the clock was held up to
    218 ms -> no frame up longer than 33 ms, no hold; every frame up 1 or 2 refreshes in turn, as a 45 fps
    picture is on a 60 Hz screen.
  - A 4K copy (2 runs each; this computer draws a 4K frame in about 37 ms, so it can't keep up either way):
    frames shown 106-122 -> 150-169, held 285-807 ms -> 71-109 ms, longest gap 180-706 ms -> 87-105 ms.
  - Unchanged: how soon Play starts after the tap (median 153 ms both, 36 Plays each here; about half a second
    on his 4K recordings, because the clips after the first are read at the same time so the first cut never
    stands still), what plays and what is heard, how sharp the picture is, the cut, the captions and the
    finished video.
- His phone now reports its first 3 Plays of each visit (not 1), saying where it still stutters: frames up
  over 50 and 100 ms once it moves, how long a frame takes to draw, the sound clock's steps, the sound's
  latency, clips at another speed, the recording's size. Numbers only.
- **Not tried on an iPhone.** One test: open a 4K talking video's timeline editor, Play about 10 s across a
  few cuts, Pause, Play twice more; then set one clip to 1.5x and Play over it.
- Underneath:
  - `CutsEditor.followTime` while playing writes the timer, repaints the captions' canvas and calls the
    listeners itself, in the frame the picture is drawn in, and sets `t` only when
    `playClock.momentsPassed(redrawMoments(...))`, the clip (`partAt`) or the timeline's half screen changes,
    or after `PLAY_REDRAW_MS` (1 s) - every frame while a bar is tapped or a picker is open (they read the
    playhead). `repaint` sizes the canvas from the frame's size the ResizeObserver keeps (`frameRect`), not
    `getBoundingClientRect` on each frame. `Track` keeps its props (`NO_CHECKS`, `onFlag`, `onClipTap`, the
    memoised strip); `EditScreen.paintOver` keeps the words' starts and ranges, `CaptionReview` the phrases'
    starts, until they change.
  - `playClock.FrameClock`: each refresh's rAF timestamp locked to the `AudioContext` clock, nudged towards
    it by at most 0.5 ms a refresh, re-locked on 50 ms or a hold; `Run.step` uses it once the sound's clock
    moves.
  - `scrollTo` while playing sets `translate3d` on `.cuts-track`; Stop clears it and scrolls once
    (`ownScroll`: that scroll isn't taken for his finger).
  - `previewPlayer.Stretcher` + new `stretch.worker.ts`: `timeStretch.stretch` in a module worker (copied
    in, handed back), on the page when no worker starts, it fails, or 2.5 s pass; `timeStretch.ts` untouched.
  - `Run.retryFailed` (each clip once, from where it was); `CutsEditor` `drawnFails`/`playerTry`/`ownPlayOff`
    in place of the page-wide `ownPlayFailed`; reports `retried`/`fallback`.
  - `useFilmstrip(file, duration, paused)`; `PlayNumbers` + `playLine` (the report, `PLAY_REPORTS` = 3).
  - No frozen file is touched: `cuts.ts`, `captions.ts` and `timeStretch.ts` are only called.
- Tested: `playClock.test.ts` (the picture's clock even whatever the sound clock's steps - 30 fps frames up
  exactly two refreshes 97-100% against 44-83% on the sound's clock - drift, jumps, reset; the redraw moments),
  `previewPlayerStretch.test.ts` (the worker gives exactly `stretch`'s sound; the page without a worker, on an
  error, after 2.5 s; nothing after the screen closes; the worker file; the report line),
  `filmstripPause.test.tsx`. In demo mode at iPhone size (Chrome): Play and Pause, ten quick taps, scrubbing
  paused and while playing, through the cuts, to the end, full screen - Stop leaves the timeline exactly where
  the timer says; screenshots unchanged; a decoder forced to fail - the clip read again, then Play opened
  again, then the phone's player after two in a row.

## Claude's headlines: short, concrete, in his words - never corny
- His report (2026-12-15): "The headline it writes is almost always too long or too corny, and I rewrite it every
  time." His ask: research what stops the scroll, then rewrite the rules - short, punchy, never corny, in his
  voice, in the language he speaks.
- What made them so (his data): Claude was shown 30 bare headlines from his last 400 posts - 22 of them batch
  formulas ("Claude + Roblox = $968/day"), rejected tries included - and told to copy their "casing". Accepted
  headlines became the next examples, so they grew: 6.4 words on average before Claude, 7.6 after, bracketed
  tails doubled.
- The research (his 1,816 posted videos plus published A/B tests): length within a campaign doesn't move views,
  but "you"/"your" beats the campaign's usual views 59% of the time vs 44%; questions do worse (34% vs 51%);
  readers take in about 6 words in the 1.5 s before swiping; plain, concrete headlines beat clever ones; hype
  words read as ads or AI.
- Now (`postiz/videoHeadline.ts`, `postiz/headlineStyle.ts`):
  - Claude sees his own talking videos only (posted or scheduled, never a batch's or a rejected one), the same
    campaign first: what he said, then the headline he used - so it learns how he turns his words into one.
  - The rules: the one thing the video delivers, in his words; a number, name or result he says; one small gap
    the video closes; a statement, never a question; "you" when it fits; 3 to 5 words, 6 at most; sentence case,
    one word in capitals at most; no emoji, brackets, "?!", formulas.
  - Hype and AI words are thrown out in code too (game-changer, level up, next level, mind-blowing,
    "nobody is talking about this", "stop scrolling", "wait for it"... and the French ones). His own words stay
    his: "crazy", "insane" and "leverage" are allowed.
  - Claude writes three, best first; the first that fits is used - one too long or too corny no longer means a
    second wait. If none fits it is asked once more, told why each was refused.
  - "Write more like the best" ideas get the same no-corny rule.
- Before/after on 10 of his real videos (same model, the old and the new prompt): shown to him on 2026-12-15
  before shipping.
- Tests: `videoHeadline.test.ts` (examples, choices, corny words), `headlineWords.test.ts`.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).

## Edit screen: the headline tapped opens no box - its bar's end drags again
- His report (2026-12-15): "whenever I click, let's say, headline ... it opens up the little box. Even if I
  wanted to, I can't drag the thing to make it longer or shorter. It doesn't let me because it opens the box on
  top of it."
- Tap the headline (on the video or its purple bar): nothing opens over the timeline any more. Its bar stays in
  sight with its arrow; drag the arrow to make it stay up longer or shorter. Drag the headline on the video to
  move it, pinch it to make it bigger or smaller.
- Its buttons are in the row at the bottom: Done, Edit (type its words on the video), and Put back once you have
  moved or sized it (back in its usual spot, its own size).
- The Size slider is gone with the box: pinch the headline on the video instead. The next videos of the angle
  still start with it where you left it.
- While something on the video is picked, the round captions arrow at the bottom right steps aside - it sat on
  the right end of the timeline's bars. Done brings it back.
- Checked in Chrome at 390x844 (demo video) with a real drag on the arrow at the bar's end: before, the box was
  on top of it and the drag did nothing; now the arrow is free, and an 88 px drag made the headline 0.8 s longer.
  Screenshots: before `/tmp/claude-0/s/041028874274/scratchpad/shots/ovl/before/390x844/h1-headline-picked.png`,
  after `/tmp/claude-0/s/041028874274/scratchpad/shots/ovl/after/390x844/` (`h1` to `h4`).
- Not tried on an iPhone.
- Underneath: `CutsEditor` `picEdit` is null for the headline (its `.pic-edit` - the Size slider, the hint, Put
  back - is gone); the toolbar's headline row is Done / Edit (`onText`) / Put back (`headlinePlace`,
  `headlineBack`). On one screen the section gets `picked` while `selectedPic` is set, and
  `.cuts.tiktok.fits.picked .caption-sheet-open` is hidden. Pinching (`onItemDown`, `onFrameDown`, `onItemMove`)
  is unchanged. Nothing that cuts or captions changed.
- Tested: `editorOverlays.test.tsx` (picked: no box, pinched bigger, Put back from the toolbar; its bar's end
  dragged while picked, kept with `onSeconds`), `editToolbar.test.tsx` (the headline tapped floats nothing,
  `picked` on and off).

## "Captions on the hook" on the edit screen goes for all the videos checked together
- Asked "Editing several videos at once: when you switch 'Captions on the hook' in the edit screen, should it
  switch for all of them or only the video on screen?", his answer (2026-12-15): "All of them".
- Editing several videos at once (Edit N), switching "Captions on the hook" on the edit screen now switches it
  for every video of that round still to check - as the questions page, which asks once for all. A video
  already approved keeps what it had. Each one is saved at once, and the next questions page offers your answer
  first, as before.
- The next video opens with the switch as you left it, the phrases said under its headline there to check (or
  gone, switched off). Claude reads the other videos again as they are now set, a second after you stop
  switching - as when you change it on the questions page; switched off and on again, the same phrases are never
  paid for twice. The video on screen is as before.
- Back to the questions page shows the new answer.
- Underneath: `hookChoice.hookRound` (the video on screen, then the rest of its round - CampaignApp `reviewing` -
  still `sorted`), `CampaignApp.setHookCaptions` switching each (`switchHookCaptions`, `recordDay`), and
  `hookChoice.recheckRound` running `startChecks` on the rest `START_AGAIN_MS` after the last switch (never the
  video then on screen; `captionCheck.start` keeps one check per video, campaign, angle and phrases).
- Tested: `hookRound.test.tsx` (a round wired as CampaignApp wires it: all switched and saved, the approved one
  left as it was; the next video's switch and phrases; Claude asked once for the rest, never for a way switched
  back, the next video taking that answer; Approve & next before Claude starts again; Back to the questions
  page), `hookChoice.test.ts` (`hookRound`, `recheckRound`). **Not tried on an iPhone.**

## The Cutter's retakes: only cut after a pause (his answer)
- Shown that his 330 posted videos still hold about 17 phrases said twice on purpose - "You can be good at making
  study type videos, you can be good at making reaction videos", "one with the jeans, one with the sports
  betting", "not for you, not for you", "a little bit of time or a little bit of money", "that's not how much I
  made today, that's how much I made while I was sleeping" - next to real retakes ("automatically matches me
  with campaigns. It automatically matches me with settlements", "a lot of people see, a lot of people have ai
  agencies", "If you want. If you want about vertus"), his answer (2026-12-15): "Only cut after a pause".
- Now an earlier try is cut only when his pacing already cut a pause - silence, or an "um" - between the end of
  that try and the start of the next: he stopped before saying it again (`retakes.pausedBetween`, by when the
  words were heard). Said straight through, both tries stay and nothing else changes - the plan exactly as
  without the retake step. How repeats are found (`findRepeats`) is unchanged.
- A pause is what his pacing cuts: 0.5 s or more on Natural, 0.35 s Balanced, 0.2 s Tight. A shorter breath
  between two tries is no pause: both stay.
- Three tries: each by the pause after it - a pause only after the first keeps the last two (said straight
  through); a pause only before the last cuts both earlier ones.
- His 17 on purpose: none is cut when said straight through, as in those videos; one said with a pause before
  its second half is cut - the words can't tell, the pause decides.
- A phrase the speech model hears over and over with no pause between ("what is this guy, what is this guy,
  ...") is never cut.
- What can now cut differently from the entries below: a retake said straight through, with no pause cut
  between the tries, is no longer cut - both tries stay.
- Tested: `retakes.test.ts` (his eight lines, each straight through - both stay - and with a pause - the first
  goes; three tries with a pause only after the first, and only before the last; a pause inside a false start
  counts, one before or inside the first try does not; the "what is this guy" loop) and `retakesPlan.test.ts`
  (his lines through planCampaignCut on every pacing, the letter model or not: straight through, the plan the
  same to the byte as without the step; with a pause, the first try cut; the chains; the loop).
- Ships with the entries below: ./deploy.sh.

## The Cutter's retakes: the headline from his first line keeps the try kept whole (found by testing, before it shipped)
- The speech model's own list of his words (`plan.words`) is what the headline made from his first line (Make
  now, or when Claude's headline can't be had), the campaign a video is sorted into, Claude's headline and the
  bank pictures and pop-up videos a name brings are read from. It lost the tries cut by its own, rougher times:
  with a retake in his first line the headline could lose the try kept's first word ("Stop scrolling right now.
  Stop scrolling right now." made "Scrolling right now"), keep a cut try's last word ("So so the best way...")
  or, with the first try said straight on from the sentence before, lose that sentence's last word ("...nobody
  tells so the best way").
- Now each of its words goes only when the caption word it is - the nearest said the same way, within a second -
  went with a try (`retakes.wordsLeft`); an "um" or a piece of a word ("2", ".8", "%") by where its middle is, as
  before. In the retakes block of `plan.planCampaignCut` - the one change to the cut he allowed; a video with
  nothing said twice is exactly as before (tested to the byte).
- What can show differently from the entries below: only those words. The cut, the captions and everything
  else are unchanged.
- Tested: `retakesPlan.test.ts` (all three pacings, the speech model's times off by up to 0.2 s, the letter model
  or not, tries with a pause, a false start, the first try said straight on from the sentence before: the
  headline from his first line and every word of `plan.words` exactly the words kept) and `retakes.test.ts` (`wordsLeft` itself). In testing, 2,016 made-up
  takes, "um"s cut or not: none off.
- Ships with the entries below: ./deploy.sh.

## The Cutter's retakes: never a word outside the tries (found by testing, before it shipped)
- Testing the retake cut below - which has not reached his phone yet - found three ways it could take what it
  must not. All fixed in `retakes.ts` (the retakes' own file); `plan.ts`, `findRepeats` and the rest of the
  frozen cut are untouched.
  1. The cut started where the first try's caption is shown, not where its first word was heard. The speech model
     often hears a word a moment early, and the caption of a word heard just before its stretch is shown at the
     end of the stretch before: "okay listen ... the trick is to post ... the trick is to post every single day"
     lost half of "listen". Now the cut runs from when the first try's first word was heard to when the last
     try's was (`retakes.heardCut`).
  2. A try's stretch went whole when nothing was said before it in that stretch - judged by the captions alone.
     "then." heard just before its stretch is captioned in the one before, so "every day. then. post it at night
     ... post it at noon" lost "then.". A word whose sound reaches into the stretch now counts too
     (`retakes.wholeParts`).
  3. Two words heard at the very same moment right where a cut would go (the speech model crowds words like
     that): the kept try lost the start of its first word and its caption, or the word before the first try was
     cut. That try is now left in, as before.
- What can cut differently from the entry below: exactly those three - its list is updated to match.
- Tested: `retakes.test.ts` (each of the three as found; 6 and 10 tries; two retakes with a word between; said
  again far apart or with 4 words between - left alone, as `findRepeats` says; 200 random takes full of
  repeats - only ever takes away, never a word outside a try it cut) and `retakesPlan.test.ts` (`planCampaignCut`
  with this step against without it: the same, to the byte, whenever nothing is said twice - every pacing, "um"s
  on and off, noise cutting, the letter model or not; on two real recordings only the tries go; the speech
  model's times off by up to 0.2 s with a pause cut: only the tries go, the captions exactly the words kept).
  Before shipping it was also run on 7,000 made-up takes: nothing outside the tries is touched; the only miss
  left is the one written below (no pause cut, no letter model: within 0.2 s).
- Ships with the entry below: ./deploy.sh.

## The Cutter: a phrase said 2, 3 or more times - every earlier try cut after a pause, only the last kept (frozen cut - his ask)
- His ask (2026-12-15): "When I say the same phrase 2 or 3 times in a row (retakes), the Cutter must always cut
  every earlier try and keep only the last one, automatically. No button, never ask me. Right now it only cuts the
  first try. When I say something three times, it doesn't keep only the last one. Detection works great and I
  trust it, so don't change how repeats are found (repeats.ts findRepeats). Only make it chain the tries and cut
  every earlier one. This is the only change to the cut I'm allowing. Nothing else in the frozen cut changes.
  Write in the CHANGELOG exactly what can now cut differently."
- Why three tries kept more than the last: the caption check found the tries in pairs - try 1 with try 2, then
  try 2 with try 3 - and each "Cut the first" cut one pair's first try. Nothing joined the pairs, and nothing was
  cut unless he tapped.
- Now every talking video is cut that way by itself, as the very last step of the frozen `plan.planCampaignCut`
  - the only frozen code changed: one block at its end, and a new optional `plan.retaken`. The tries are found
  exactly as the caption check found them - `repeats.findRepeats`, byte for byte unchanged, on the captions
  through the cut - and the first try of every pair is cut, so only the last stays; then they are looked for again
  on what is left, up to 4 rounds (`retakes.cutRetakes`). The "Said twice" list and its "Cut the first" button are
  gone from the caption check (quick check, timeline page, Motion graphics' check).
- What can now cut or show differently, exactly:
  1. Every talking video heard from this version on - on the phone, on the Cutter server, batch talking clips cut
     when dropped in (and Replace), Trial reels talking clips, Motion graphics recordings, Make now, and a
     reaction's product clip he talks over: when a run of 3 or more words starts again within 3 words of where it
     stopped (and within 8 s) **after a pause** - his pacing already cut a pause (silence, or an "um") between the
     end of the first try and the start of the next (`retakes.pausedBetween`; his answer, 2026-12-15: "Only cut
     after a pause"), or the sound found one there at least as long as his pacing cuts that the cut kept, a word
     timed over it (his answer, 2026-12-15: "Yes count it"), or one inside the earlier try (his answer,
     2026-12-15: "Yes, cut those too") - everything from when the first try's first word was heard to when the next try's first
     word was heard is cut, however many tries (`retakes.heardCut` - by when each word was heard, never by where
     its caption is shown). Each try goes by the pause after it: three tries with a pause only after the first
     keep the last two; with a pause only before the last, both earlier ones go. A first try that ran on further
     than the second is cut in the next round, once the second is out.
  2. Where a pause sits between the tries, each earlier try's kept part goes whole - the breath before the first
     try with it - and the last try keeps its lead-in (`retakes.wholeParts`). Where a try runs straight on from
     other words, or a word before it is heard running into its part, the cut starts at its first word and the
     breath before it stays.
  3. Up to 3 words between two tries go with them (a false start: "this app makes um wait no this app makes
     videos for me" -> "this app makes videos for me").
  4. **A phrase said again on purpose is cut only when he pauses before saying it again.** Said straight through,
     both stay - his own lines, kept in his posted videos: "you can be good at making study type videos, you can
     be good at making reaction videos", "one with the jeans, one with the sports betting", "not for you, not for
     you", "a little bit of time or a little bit of money". With a pause his pacing cuts before the second, the
     detection he trusts can't tell it from a retake and the first goes: "you need to do this, [pause] you need to
     do that, and then you post" -> "you need to do that, and then you post". When it happens, the timeline's
     red + brings the part back. A phrase the speech model hears over and over with no pause between ("what is
     this guy, what is this guy, ...") is never cut.
  5. The cut tries' words - and only theirs - leave the captions, the "um" list (an "um" inside a cut try), the
     pictures, logo and brand moments said in them, and the speech model's own word list (`plan.words`), which
     the headline made from his first line, the campaign the video is sorted into, Claude's headline and the bank
     pictures and pop-up videos a name brings are read from. Each of its words goes with the caption word it is
     (`retakes.wordsLeft`): the try kept keeps every word ("Stop scrolling right now", never "Scrolling right
     now"), no word of a cut try stays, and the word just before the tries stays. The cut tries' words are kept
     aside on the video (`plan.retaken`): a try he brings back with the timeline's red + gets its captions back -
     his fixed captions kept (`retakes.allHeard` in `CampaignApp.followCuts`' `withRestored`), or from what was
     heard when he never fixed one (`retakes.heardIn` in `captionWordsFor`).
  6. A retake in the first seconds, under the headline, is cut too - the old list never showed those.
  7. Two words heard at the very same moment right where a cut would go (the word before the first try and its
     first word, or the last word of a try and the first of the next): that try is left in, as before - nothing
     can tell those two words apart.
- Unchanged: two tries said straight through - no pause cut between them, a breath shorter than his pacing cuts
  (0.5 s Natural, 0.35 s Balanced, 0.2 s Tight): nothing cut, the plan exactly as before; anything kept as filmed
  (a clip "as filmed", Two of you takes, One video new songs, talked-over step captions); the plain cutter (Cut only); the silence, "um", stumble, noise, background and long-pause cuts (all
  before this step); `findRepeats`; videos heard before this version (their cut is stored - Edit again keeps it);
  a retake across two recordings joined with Join (each recording is cut on its own).
- Still not cut: the same words said word for word 3 or more times in a row ("so the best way to... so the best
  way to... so the best way to make money"). The frozen `heardLoops` takes those for the speech model making
  words up and drops the copies before repeats are looked for, so the video keeps all the tries, captioned once.
  Changing that means changing `heardLoops` or how repeats are found - his call.
- Also not covered: a try brought back on a batch talking clip's own Timeline (drop-in check, clip editor) or on a
  joined video comes back without its captions (those keep word lists of their own).
- With captions off (no letter model), where a try runs straight on from other words - the first try from the
  sentence before it, or the try kept from a false start ("um wait no") - the cut there lands on the speech
  model's word start (give or take 0.2 s): it can leave a bit of the try cut or clip the start of the next word.
  With a pause on both sides, or the letter model on, the tries go whole and nothing else is touched.
- A `check`/`retakes` report per video says what was cut, e.g.
  `2 earlier tries cut (5.9 s): "so the best way" 4.1->7.1 s, "so the best way" 7.1->9.7 s`.
- Ships with ./deploy.sh; the Cutter server rebuilds itself from the push - a video sent to it while it is still
  rebuilding is cut the old way.
- Tested: `retakes.test.ts` (3 tries leave the last, 4 tries, a long first try, a false start, no ghost caption
  words, untouched when nothing repeats, the cut is exactly `findRepeats(captionWords(...))` - detection
  unchanged; a try brought back gets its captions, his fixes kept) and `retakesPlan.test.ts` (`planCampaignCut`
  itself on a made-up take, its sound and heard words given: the tries cut, their words set aside, captioned again
  when brought back; nothing said twice, and kept as filmed, untouched; the plan with this step against the plan
  without it - the same, to the byte, whenever nothing is said twice; the speech model's times off by up to
  0.2 s). **Not verified on his recordings or an
  iPhone** - nothing here runs iPhone Safari or the speech model. One real 3-try take after deploying, then its
  `retakes` report, will tell.

## No "Check again with Claude" button
- His ask (2026-12-15): "The 'check again with Claude' about X cents of credits: we can completely remove that
  because Claude already checks it at the start, so we don't need to check it again. It's too much. It's useless."
- Gone from the captions sheet everywhere it showed: the edit screen, the Batch clip check, Motion graphics and
  Trial reels. Every one of them already has Claude read the captions by itself as they open (in the edit screen,
  since today, from the moment the questions page opens) - that stays.
- What Claude did still shows once it has read them ("Claude fixed 2 phrases - they are highlighted below. Undo"
  or "Claude found nothing to fix"), without the cost line.
- Underneath: `CaptionReview` `extra` keeps only the result line (`rechecked`), the button and its cost estimate
  are gone (`estimateRecheckCents`/`centsLabel` left in `captionFlags.ts`, unused here); `.recheck-btn` CSS gone.
  The automatic check at open (`recheckKey`, `asked`, `captionCheck.ts`) is unchanged.

## Edit screen: one screen, nothing to scroll - Approve in the toolbar
- His ask (2026-12-15): "The edit screen must never scroll. It shows the video, the timeline and the bottom
  toolbar, and that's it. Everything below the timeline goes: Remove 'video before / video after' completely.
  Remove the Top / Middle / Bottom caption buttons. I place captions by dragging them on the video. Remove the
  captions list under the timeline. It's already in the caption sheet. Put the Approve button in the bottom
  toolbar row with all the other buttons."
- The timeline editor is now exactly one screen: the video at the top takes whatever room the time row, the
  timeline and the toolbar leave - it is bigger than before - and nothing moves up or down. Measured in every
  state (default, Overlay, Sound, Extra edits, a clip's speeds, the headline, Check N, words, a phone picture
  and its name, six things up at once, the captions' sheet) at 390x844, 393x852, 402x874, 440x956 and a short
  375x667: the page never scrolls.
- Approve is at the right of the toolbar (it says "Approve & next" when more videos wait), whenever nothing is
  tapped. With the captions open it is at the top of their sheet, beside the arrow that closes it; "Make it
  without captions" is at the bottom of the sheet, under the caption style and size.
- Every panel - Overlay, Sound, what you tapped (a picture, words, a video, a sound, the headline's size), a
  clip's speeds, a new picture's name - opens over the timeline, just above the toolbar, with its own scroll.
  While you type in one, it sits on the keyboard with the video still showing above it.
- Check N opens its list the same way (Listen / Put it back / Cut it, the short noises folded); Check N again
  closes it.
- Captions: drag them by their words on the video, up or down - not only by the little arrow on the side (it
  stays, for moments with no caption). A tap on them still plays the video. The Top / Middle / Usual / Bottom
  row and its hint are gone.
- The "um"s cut (with Put back) are in the captions' sheet, under the phrases - and in Check N, as before.
- While the captions' sheet is up, the video gets smaller so the phrases have room under it.
- With more than three rows of things put on the timeline, the rest slide up and down inside it.
- Gone from the edit screen: video before / video after - add them on the questions page (its "Add…", Back
  goes there); the "Captions" title; the tip under the timeline (only shown with tips on).
- "Said twice" was in the list under the timeline: another change (item 2) takes it out; it no longer shows in
  the timeline editor.
- The quick check is unchanged (one screen at your phones' sizes; on a 375x667 screen it is 80 px taller than
  the screen, as it was before).
- Screenshots (Chrome, demo video): before, every state scrolled (the page 1912 to 2509 px tall at 390x844);
  after, `/tmp/claude-0/s/041028874274/scratchpad/shots/4b/after/` (each size's folder, `no-scroll.log`).
- Not tried on an iPhone: the notch and the home bar come from the phone's own safe areas, and the keyboard was
  imitated.
- Underneath: `CutsEditor` `fitScreen` (`.cuts.fits`: `position: fixed; inset: 0`; the frame `flex: 1` sized by
  `aspect-ratio: var(--ar)`; `--strip-max` = three rows) and `approve` (`.tl-approve`, sticky at the toolbar's
  right in the default mode; not with a clip, a thing tapped or Extra edits). The panels are built once before
  the return and rendered in their old places outside fits mode, inside `FloatPanel` (`.tl-float` in the new
  `.tl-dock` round the toolbar; on the keyboard via `CaptionSheet.useKeyboard`) in it; `panel` 'checks' for
  Check N there. The caption's own hold: `captionGrip.at(t)` from EditScreen (the caption up then, its lines
  and size) and `.caption-hold` (drag like the grip; a tap goes on to Play). The window-scrolling effects are off
  in fits mode (and EditScreen's `scrollTo` on Timeline editor is gone). `CaptionReview` `fitScreen` (EditScreen
  only): no title, no position row, no Approve foot, Approve in the sheet's head (`CaptionSheet` `action`), the
  skip link in its foot, the "um"s under the phrases; `CampaignApp` no longer passes `clips` to the edit screen.
  The Batch clip check, Two of you, Motion graphics, Trial reels, the editor without captions and the clip
  timelines (`cutsOnly`) keep their layout. Nothing that cuts or captions changed. The guide's screenshot script
  (`docs/guide/tools/shots.cjs`) follows the new toolbar.
- Tested: `editScreen.test.tsx` (the whole screen, Approve in the toolbar and in the sheet, "Make it without
  captions", the "um"s in the sheet, Check N floating, the quick check as it was), `editToolbar.test.tsx`
  (panels floating or in place, Approve only with nothing tapped, three rows, the caption dragged by itself or
  tapped). The no-scroll check is a Playwright script kept with the screenshots
  (`/tmp/claude-0/s/041028874274/scratchpad/4e/shoot-4b.cjs`, it fails when any state scrolls).

## Edit screen: the headline typed right on the video
- His ask (2026-12-15): "Tap the headline on the preview -> Edit -> type it right there. No scrolling down to a
  box."
- Tap the headline on the video: the toolbar shows Done and Edit. Edit opens a box right where the headline is,
  with its words in it and the keyboard up. Type - Enter starts a new line, 80 characters at most, as before.
  Done, or a tap anywhere off the box, keeps it, and it is drawn on the video again. A second tap on the headline
  (without dragging it) is Edit too, as in TikTok.
- If the keyboard would cover the headline (one you moved low on the video), the box sits just above the
  keyboard instead, like the captions' sheet does.
- Its purple bar on the timeline picks it too; with the playhead past its seconds, the playhead goes back to its
  start, so you see it where it really is.
- The Headline box under the timeline is gone. A video with no headline gets one on the questions page (Back
  goes there). Emptying the headline while typing removes it from the video, as emptying the old box did.
- Not tried on an iPhone: the keyboard opening at once on Edit, and the box sitting above it, were checked in
  Chrome with the keyboard's room imitated, not on a phone.
- Underneath: `CampaignApp.headlineEditFor` adds `onText` (`setHeadline`) and `onTextDone` (`saveHeadline`) and
  keeps giving the headline while he has emptied it, so the box stays (nothing is drawn for an empty one). In
  `CutsEditor`: `HeadlineTyping` (a textarea in the headline's own type, at least 16 px, made and focused inside
  the tap with `flushSync`; docked over the keyboard by `visualViewport`); `editingHeadline` hides the drawn
  headline and its hold box while he types; done is saved once by an effect (Done, a tap on the video - not
  Play -, the keyboard put away, another thing tapped, or the screen closed); `goToHeadline` is back for its
  bar. `CaptionReview` lost `headline`/`onHeadline`/`onHeadlineDone` (only the edit screen passed them). The
  questions page's own headline box is untouched.
- Tested: `editorOverlays.test.tsx` (Edit and Done, a tap off it, a second tap, emptied while typing, its bar past
  its seconds, no Edit without `onText`), `editScreen.test.tsx` (no box under the timeline). In demo mode
  (Chrome, 390x844): typed " (in 2 weeks)" on the video, Done, the phone's saved video had the new headline;
  a headline moved low with a 460 px keyboard: the box docked above it, still typing.

## Edit screen: the caption style and size inside the captions' sheet
- His ask (2026-12-15): "The caption style (Classic / One word / Highlight / Phrase) and size (Small / Normal /
  Large / Huge) go inside the caption sheet that opens with the up arrow, at its top or bottom. Try both,
  screenshot both, keep the cleaner one."
- In the timeline editor, the up arrow's sheet now ends with two short rows: Classic / One word / Highlight /
  Phrase, and under it Small / Normal / Large / Huge. A tap changes the captions on the video at once, as before.
  They are no longer under the timeline. While you type a caption they step aside, so the keyboard leaves room
  for the phrases.
- Tried both. Kept the bottom: at the top, the sheet opened on four rows of buttons (Captions on the hook, style,
  size, Claude's check) before the first phrase; at the bottom, the phrases stay right under Claude's check and
  the look sits at the edge, under your thumb, like TikTok's style bar. Screenshots (390x844, demo video):
  top `/tmp/claude-0/s/041028874274/scratchpad/shots/4d/A/02-sheet.png`, bottom (kept)
  `/tmp/claude-0/s/041028874274/scratchpad/shots/4d/B/02-sheet.png`.
- "Captions on the hook" stays at the top of the sheet, where it was.
- The sheet over the edit screen is now the edit screen's purple (it was TikTok's pink): the lit style and
  size, the playing phrase and the links match the Approve button.
- Unchanged: the Batch clip check, Two of you, Motion graphics and Trial reels keep their rows under the video.
- Not tried on an iPhone.
- Underneath: `CaptionReview` `lookInSheet` (passed by `EditScreen` only; not in its `review` props) renders the
  rows in the new `CaptionSheet` `foot` slot (after the scrolled phrases, hidden by `.over-keyboard`) and leaves
  them out of `.review-look`. `html.editor-dark .caption-sheet` gets the editor's `--accent` and the `--seg-track`,
  `--seg-on`, `--hairline` tokens (the sheet is a portal outside `.cuts.tiktok`); `.caption-look` makes the rows
  32 px tall. Tests: `captionSheet.test.tsx` (in the foot when asked, under the video otherwise),
  `editScreen.test.tsx` (not under the timeline, set from the sheet).

## Edit screen: a simpler toolbar
- His ask (2026-12-15): "Remove the Captions tool. The up arrow already opens the captions. Remove the Text tool
  from the toolbar. Adding my own words on the video moves into Overlay: Overlay offers Words next to pictures and
  videos. I edit the headline by tapping it on the video. Put Pop-in and Zooms under one tool called Extra edits.
  It opens a small panel with a Back button, Pop-in and Zooms. Only one panel open at a time: opening Sound closes
  Overlay, and the other way round."
- The toolbar under the timeline is now Overlay, Sound, Extra edits - and Check N when there are sounds to check.
  It all fits on the screen: nothing to slide sideways any more.
- Where things went:
  - Captions: the up arrow in the corner opens them, as before.
  - Your own words: Overlay -> Words, its first choice, beside the campaign's own pictures and videos.
  - The headline: tap it on the video, or its purple bar on the timeline - Size and Put back come up as before.
  - Pop-in and Zooms: Extra edits. The row of tools turns into Back, Pop-in, Zooms; Back brings the tools back.
- One panel at a time: Sound closes Overlay, Overlay closes Sound, Extra edits closes either. Tapping a clip, a bar
  or something on the video closes the open panel too - its own tools come up, as in TikTok. Sliding the timeline
  leaves it open, so you can still move to the moment it goes on.
- Unchanged, waiting for your answer: what a video you put on shows when it is tapped (Done / Muted / Delete and
  its panel).
- Not tried on an iPhone.
- Underneath: `CutsEditor` has one `panel` state (`'overlay' | 'sound' | 'speed' | 'extra'`) in place of
  `picking` / `soundPicking` / `speedOpen`, closed when what is tapped changes (`panelFor`); Extra edits is the
  toolbar's own row (`extraOpen`), shown only where `pops` or `zooms` are given. The Overlay picker's first grid
  starts with a Words cell (`.pic-words` -> `addText`), then the campaign's own videos and pictures (the line
  "This campaign's pictures and videos:" is gone). Gone: the Text, Captions, Pop-in, Zooms and Headline tiles,
  `onCaptionsTool` (EditScreen no longer passes it), `goToHeadline`, `belowRef`. The Batch clip check and the clip
  screen (`cutsOnly`) and the editor without captions keep working; nothing that cuts or captions changed.
- Tested: `editToolbar.test.tsx` (new: the tiles, Extra edits, Words first, one panel at a time, a tap on a clip
  or bar closing a picker, a clip's speeds), `editorOverlays.test.tsx` (words through Overlay, the headline
  through its bar), `editScreen.test.tsx` (no Captions tool, the arrow opens the sheet). In demo mode at
  390x844 (Chrome): before, 7 tiles in a row 520 px wide; after, 3 tiles in 390 px.

## Back from the edit screen goes back to the questions page
- His ask (2026-12-15): "Back from the edit screen goes back to the questions page, not to the home screen."
- Opened with Edit (or Edit 5, or a video you just recorded), the edit screen's back arrow now takes you back
  to that video's questions page - with the rest of an Edit 5 round you haven't approved yet. Everything you did
  on the edit screen stays: cuts, captions, pictures, texts, sounds. Claude is not asked again: tap Next and its
  fixes and marks are there as before. Change where it goes, empty the headline or switch the hook, and Claude
  reads it again.
- "< Videos" on the questions page still takes you to the list. Any other way into the edit screen - Edit on a
  video you set up in its row, the Timeline editor, Edit again from Posts, Edit on Trybe - Back still goes to
  the list.
- Back on the questions page, "Pictures in this video" shows the pictures as they are on the video's timeline,
  each to take off or put back (it said "No pictures come up in this video"). Put back, a picture comes up where
  it would by itself - not where you had moved it.
- Sent somewhere else there (Goes to) after the edit screen: the old campaign's pictures and pop-up videos come
  off the timeline and the new campaign's come up, as on a video never opened; your own pictures, texts and
  sounds stay, and a picture you took off stays off. Before, the old campaign's stayed and the new one's never
  came up. A picture that came up by itself and that you had moved comes up again where it would by itself.
- The questions page opens at its top. It opened part way down after you had scrolled the list, its title and
  "Goes to" above the screen.
- Decided for you (your call to change): the edit screen opens again on the quick check, not on the timeline
  editor if that is where you were.
- Not tried on an iPhone.
- Underneath: new `editRoundTrip.ts` - `backFromEdit` (the round's videos still sorted, this one first, or null
  for the list), `autoPictureOf`/`autoVideoOf`/`picturesOn` (what came up by itself, from the `auto-p-`, `auto-b-`,
  `auto-v-` ids `CampaignApp.autoOverlaysFor` gives), `forNewPlace`. `CampaignApp`: `fromQuestions`, set by
  `answerQuestions`, cleared by the set-up row's Edit, the raw Timeline editor (`startCheck`), `editAgain`,
  `editTribe` and the questions page's Back; the edit screen's `onFinish` with Back reopens the questions page
  (`setAsking`) with the video's own hook answer; `questionPictures`/`questionSkipped` for the questions page
  (`CheckQuestions` `skipped`); `setSkipPicture` on a kept edit takes the picture's items off the timeline (their
  kept files let go) or puts them back as `autoOverlaysFor` places them (files kept); `chooseFor` runs
  `forNewPlace` on a real change. `CheckQuestions` scrolls to its top as it opens. Claude: the questions page
  finds the check already asked (`captionCheck.start`), the edit screen its answer (`asked`) - nothing is sent.
  A fix of Claude's he took back (Undo) before going back is not put back, and that phrase no longer counts as
  read by Claude (`captionCheck.marksFrom`), so the quick check doesn't say "Claude read them all and found
  nothing to fix" after it. The row's pictures are unchanged (`picturesFor`).
- The cut and how captions are made are untouched.
- Tested: `editRoundTrip.test.tsx` (where Back goes; the real questions page and edit screen wired as CampaignApp
  does: from Edit, Back to the questions page, again, and its own Back to the list; the set-up way in to the list,
  a questions round before it not carried over; Goes to drops the old campaign's, keeps his own, keeps what he
  took off left out), `checkQuestions.test.tsx` (ticked as on the timeline, opened at the top). In demo mode at
  iPhone size (Chrome, a Moonbrew picture "coffee" added - a word said in the video): Edit, Next, a clip taken
  out, Back - the questions page, "coffee" on; ticked off, Next - Claude's card again, no second request, the clip
  still out (0:13.263 -> 0:09.736 kept), the picture off the timeline; Back, put back on, Goes to FitPocket - "No
  pictures come up", one new check (FitPocket's phrases), FitPocket's timeline without it; "< Videos" - the list;
  a video set up in its row, Edit, Back - the list.

## Claude starts checking the captions as soon as the questions page opens
- His ask (2026-12-15): "Start Claude's caption check the moment the questions page opens."
- Tap Edit: Claude starts reading the video's captions right away, while you set where it goes, the headline
  and the music. It used to start only after Next, so you waited on "Claude is reading the captions...". Most
  times it is done before you tap Next, and the quick check opens straight on what Claude fixed. Tap Next sooner
  and the quick check waits for that same check: it is never asked twice, never paid twice.
- Change something on the questions page that changes what Claude reads - where it goes, the headline emptied or
  written, "Captions on the hook too" - and it starts again a second after you stop. Switch back and the first
  answer is used, not paid again. With Edit 5, all five start, three at a time, in the order you will check them;
  the one on your screen always goes first.
- It costs what it did, about 1 to 5 cents a video. A video you back out of on the questions page is still paid
  for, as you asked.
- A check that failed (no signal) is sent again when you tap Next.
- Fixed on the way: an answer from Claude that came after the cuts changed under it (Cut the first, or a cut put
  back, while Claude was reading) was written onto the old cut's captions. Now the captions open take it, on the
  phrases still there.
- Not tried on an iPhone.
- Underneath: new `captionCheck.ts` - `CaptionChecks`, one per session in `CampaignApp`, one check per video +
  campaign + angle + phrases: `start` (questions page: as it opens, again `START_AGAIN_MS` after a change of
  `checkShapeOf` - Goes to, headline empty or not, the hook - and on Next in `answerQuestions`; at most 3 waiting
  their turn go at once, one set another way before its turn is never sent, `hurry` sends the one on screen),
  `ask` (CaptionReview `onRecheck`: the same request while on its way; "Check again with Claude" asks anew; no
  phrases, no request), `asked` (what the edit screen's CaptionReview starts from), `seen` (a fix he undid is never
  put back by itself); `phraseTexts` groups and joins the phrases exactly as CaptionReview does (tested against
  it); `marksFrom`/`answerOn` put an answer on the phrases there now by their text, so it survives a remount (cuts
  changed, hook switched on the edit screen). The questions page's hook answer is held by `CampaignApp`
  (`askHook`; `CheckQuestions` `hookOn`/`onHookOn`), so Claude reads exactly the phrases the edit screen will show.
  `CaptionReview` `asked` (new prop, passed by the edit screen only): answered - Claude's fixes go in and its
  marks show from the first draw, the same way as before (`phraseFor`), not by awaiting a finished promise (that
  would turn "checking" on and off in one render and the quick check's cards would never refresh); on its way -
  awaited instead of asked again, even on a video already marked checked. A late answer after the captions closed
  is dropped (`alive`): only the edit screen's onChange did anything with it - the Batch clip check, Two of you,
  Motion graphics and Trial reels pass a no-op, and pass nothing new. Server unchanged.
- The cut and how captions are made are untouched: Claude is sent the same phrases with the same context, and its
  fixes go in when the edit screen opens, as before, the same way.
- Tested: `captionCheck.test.tsx` (one request for the questions page and the edit screen, under StrictMode too; a
  changed campaign, angle or hook asks again, his own fixes don't; a failed check asked again; a few at a time;
  answers put on moved phrases; an Undo stays undone), `captionRecheck.test.tsx` (exactly the phrases sent; answered
  before it opened: fixes in, nothing asked; on its way: waited for, never asked twice; a late answer never put on
  closed captions), `editScreen.test.tsx` (the quick check's card at once), `checkQuestions.test.tsx`. In demo mode
  at iPhone size (Chrome, Claude's answer slowed to 3 s): the check went 40 to 80 ms after Edit, on the questions
  page, once; Next after 5 s opened the quick check on Claude's card at once; Next after half a second showed
  "Claude is reading the captions..." and then the card, from that same request; the hook switched on, off, on on
  the questions page: one more check (8 phrases), a second after the last switch.

## Edit screen: no caption word doubled or lost around the headline
- Found while testing the "Captions on the hook" switch on the edit screen (nothing he reported).
- A fix to the first caption after the headline - yours, or Claude's - could put words in twice: "coffee app
  called" fixed to "coffee app" was saved as "...this coffee app coffee app..." and burned into the video twice.
  Other fixes there dropped a word said just before it. Now every word is kept once, whatever you type.
- Emptying the headline on the edit screen, then Approve, dropped every word said under it from the captions -
  and with no headline those are the video's first captions, so it started with none. Now they stay.
- When the cuts changed while Claude was still reading the captions ("Cut the first", a part deleted), its
  answer came back over the phrases as they were before; with "Captions on the hook" switched on meanwhile, Back
  then kept only the words said after the headline. That late answer is now let go - its fixes are not used
  ("Check again with Claude" in the captions' sheet reads them again).
- A video whose every word is said under the headline said "No words were heard in this video" just above the
  switch. It now says "Every word is said while the headline is up, so none of them get captions."
- The report Approve sends when you had to type a first or last word back in (kind `check`, phase `captions`)
  now goes out: it compared what you approved with your own typing, so it never went.
- Still as it was (your call - it changes which words are captioned): which phrases a video captions is worked
  out from the words as they end up. A fix that makes the first phrase after the headline count as said under
  it (it was mostly there) leaves that phrase without captions with the hook off, though it was in the list.
- Underneath: `hookChoice.checkingFor` - the words to check (`wordsToCheck`) worked out once for each set of
  phrases the edit screen puts in front of him (a video opened, its cuts changed, the hook switched: the moments
  `EditScreen` starts the captions again) and kept while he fixes them; `CampaignApp` `review` goes through it
  (`toCheck`, the open `reviewing` list as the visit), and lets it go whenever another screen takes the edit
  screen's place (a wide video dropped mid-edit asks "This video isn't 9:16" there) - back, it starts from the
  video's words as they are. Worked out again on every change, a fix that regrouped the phrase where the
  headline ends (`captions.phrasesOf`) moved words to the other side of `merge`.
  `CaptionReview.recheck` lets an answer go once its phrases were replaced (`alive`). How captions are made is
  untouched: `captions.ts`, `captionsFor` and what Claude is sent are the same.
- Tested: `editScreen.test.tsx` (the edit screen wired as `CampaignApp` wires it: a fix where the headline ends,
  typed and from Claude; the headline emptied; Claude's late answer after a cut with the hook switched on, then
  Back; every word under the headline; a quick-check fix still there in the timeline editor),
  `hookChoice.test.ts` (`checkingFor`), `captionRecheck.test.tsx` (an answer after its phrases were replaced),
  `captionSheet.test.tsx` (no switch on the batch clip, Two of you, Motion graphics or Trial reels checks). In
  demo mode (Chrome, 390x844 and 375x667) with the video's saved day read back: the doubled words, the lost
  hook words and the late answer's loss all happened before this fix and not after it; a fix typed before a
  wide video was dropped mid-edit is kept. **Not tried on an iPhone.**

## "Captions on the hook" on the edit screen too
- His ask (2026-12-15): "Captions on the hook: this option should also be in the edit screen, not only on the
  questions page."
- The edit screen has the same switch, "Captions on the hook": on the quick check just above Approve, and in
  the timeline editor at the top of the captions' sheet (toolbar Captions, or the arrow in the corner). Switched,
  the phrases to check change at once - on, the hook's phrases come in; off, they go - and so do the captions
  drawn on the video. What you typed into a caption stays. It shows only on a video with a headline and words
  to caption.
- It is kept on that video, like Next on the questions page keeps it, and the next questions page offers it
  first.
- While Claude is reading the captions the switch waits: switched then, Claude's fixes would land on phrases
  that are no longer there.
- After switching, Claude's marks (what it changed, what it wasn't sure of) are no longer pointed out - its
  fixes stay in the captions. The hook's phrases switched on there were not read by Claude; "Check again with
  Claude" in the captions' sheet reads them. (Next: Claude's check starts on the questions page, marks kept.)
- With Edit on several videos, the switch changes the video on screen only; the others keep the questions
  page's answer. Your call whether it should go for the rest too.
- Underneath: new `hookChoice.ts` - `lastHookChoice`/`rememberHookChoice` (moved from `CheckQuestions`),
  `switchHookCaptions` (the video's `day.hookCaptions` + remembered), `wordsToCheck` (the words the edit screen
  shows, moved as it was out of `CampaignApp`'s `review`); `CampaignApp.setHookCaptions` (saved on the phone like
  the other edit-screen switches) and `EditScreen` `hook`. Switched, `EditScreen` starts the captions again from
  the new words (`switched` in `CaptionReview`'s key and in the words drawn) - counted per switch, so emptying the
  headline (which takes the switch away) never restarts them under his finger. `CaptionReview` `hook` is passed
  by the edit screen only: the Batch clip check, Two of you, Motion graphics and Trial reels are unchanged.
- The cut and how captions are made are untouched: the switch writes the same `day.hookCaptions` the questions
  page writes, and the finished video reads it as before (`captionsFor`).
- Tested: `hookChoice.test.ts`; `editScreen.test.tsx` (above Approve and in the sheet, waits while Claude reads,
  the phrases change both ways with a typed fix kept, Approve and Back take the words as switched). In demo mode
  at iPhone size (Chrome): the video's saved day goes from off to on, the next questions page offers it on, the
  hook is captioned when played, Claude was asked once only. **Not tried on an iPhone.**

## Pictures come up only when you say their name (no more "Toyota" on every video)
- His report (2026-12-15): "The Cutter keeps picking the wrong pictures for 'Pictures in this video', always
  'Toyota' for example, and I have to remove them by hand every time."
- Why: a picture came up when a word he said merely SOUNDED like its name. The matcher (`keywords.findMentions`)
  was built for the brand's name, which the speech model misspells ("Enflow" for Inflow), so it took any heard
  word with the same consonants in order - and it turns every vowel into the same mark, so a name with two
  consonants matched everyday words. "Toyota" = data, today, todo, dude; "Siri" = sure, share, zero, sorry;
  "Apple" = apply, able; "quiet" = quit; "hacker" = higher; "3 times" = times. On his 330 posted talking videos,
  Toyota was listed 78 times - 77 of them wrongly; Siri 65 times, 59 wrongly. More than half of his videos since
  Toyota was added listed at least one picture he never talked about.
- Now a picture (the angle's, the campaign's or the shared bank's) and a bank video that pops up come up only
  when its name is said (`keywords.findNamed`):
  - the word as he typed it ("Toyota's" counts, "cookie's" is the picture cookies); no plurals - "characters"
    is not the picture "character";
  - a name of several words said together in order, any length ("Kit Kat", "Prime GSP and prime Khabib" -
    names of four words never came up before), punctuation the model wrote as a word skipped ("Ben & Jerry's");
    or all of it written as one ("KitKat");
  - a long name the speech model wrote in pieces ("chat GPT" for ChatGPT; never a short one - "a" then "I" is
    not "AI");
  - never a piece of a number the model wrote in two: "$10" of "$10,000" is not the picture "10";
  - a misspelling of a name, only the kind the speech model makes writing a name it doesn't know: a vowel for a
    vowel ("Sidney" Sydney), letters that sound alike ("ChatGBT"), a doubled letter or a vowel dropped or added
    ("Conor" connor, "Poirer" Poirier) - on a word of five letters or more, written as a name (a capital in
    mid-sentence), the same first letter, never a word another picture is named by, never the name with more on
    its end ("YouTuber"), never a word also heard in lower case in the same take. A different consonant is
    another word: "Linda" is not Lindt, "Identity" not identify, "Clause" not Claude.
- One picture for one name: when the campaign's own bank has a picture by that name, the shared bank's is left
  out (Money pilot's Apple/Siri and the shared Siri both came up) (`keywords.ownOverShared`).
- The questions page's "Pictures in this video" (`skipPictures.picturesHeard`) and the video itself
  (`moments.wordMoments`: the edit screen's timeline, the finished video, batch talking clips) now find them the
  same way - the exact words first, then the rough ones, and the same names held back - so what is listed is
  what shows (`keywords.namedIn`; the whole bank's name words on the look, `VideoLook.nameWords`).
- Measured on the same 330 videos: pictures listed per video 2.95 -> 2.16; Toyota 78 -> 1, shared Siri 65 -> 0,
  Money pilot's Apple/Siri 60 -> 19, quiet 10 -> 0, "3 times" 7 -> 0, hacker 10 -> 2; "Conor" still found.
- Untouched: the logo, the brand-hit zoom, sounds and the sorting of a video into its campaign (they still find
  the brand's name by its sound), the names the speech model is told before it listens, cutting and captions.
- Still listed when said, as named: pictures named by everyday words ("views", "ten", "this guy", "cookies",
  "character", "history", "facetime"). His call whether those should need the word said twice.
- Checked by a second agent trying to break it (real names, 330 transcripts, 140 made-up lines); its findings
  fixed here. Tests: `keywords.test.ts`, `skipPictures.test.ts` (his real lines), `moments.test.ts`.

## Edit screen: no noise on Play or Pause
- His report (2026-12-15): "Why does it make a noise whenever I press play or pause when I'm in the timeline
  editor?"
- Found in the Cutter's own Play (`previewPlayer.ts`): Stop cut his sound dead mid-wave (a click) and then
  switched the phone's sound off (`AudioContext.suspend`); Play switched it on again (`resume`). On an
  iPhone, switching the sound off and on pops the speaker - so a noise on every tap.
- Now Stop fades his sound out over 0.03 s and stops it after, and the sound stays on (silent) while the edit
  screen is open - it is switched off only when the screen closes. Play fades it back in as his sound starts
  (`PreviewPlayer.fade`). What plays, and when, is unchanged; the cut, the captions and the finished video
  are untouched.
- Tested: `previewPlayerSound.test.ts` (the fade; Stop never switches the sound off). **Not heard on an
  iPhone** - nothing here plays his sound through an iPhone speaker.

## Claude's headlines: six words at most
- His ask (2026-12-15): "max six words, because sometimes he just writes way too much. The human brain can
  only process things six elements at the same time."
- Every headline Claude writes is now 6 words at most - a talking video's headline, "Write more like the
  best" ideas, Trial reels headlines (it was 12 to 14). One rule for all three (`postiz/headlineWords.ts`):
  Claude is told it (fewer is better; a number counts as a word; keep his past headlines' tone, never their
  length), and a headline over 6 words is thrown out, never cut short. A talking video's headline that comes
  back too long is asked for once more, so the video doesn't fall back to his first line. Motion graphics'
  title was already 2 to 6 words. Headlines he types himself, and ones already made, are untouched.
- Tests: `headlineWords.test.ts`; `noEmoji.test.ts` now uses a 6-word headline.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).

## DM format: him on top, the screen recording under him
- His answer (2026-12-15): "Put me on top". The halves swapped in `dmRender.ts`: the takes of him watching
  fill the top half, his screen recording the bottom. Nothing else changed.

## New batch format: DM (the $25 -> $250 chat hook)
- His ask (2026-12-15), from the reel he sent ("Trying to edit a video when suddenly... 😭").
- Batch tab -> + Add a format -> DM. Its card, in the order a video plays:
  - The first seconds: "You typing at your laptop" (full screen, title on top, its own sound - the typing)
    and "The chat over you" (his DM screen recording, laid over him where the reel has it: centred, 70%
    wide, its middle 72% down). The chat sets how long the hook lasts; its sound is kept.
  - Then: "Your screen recording" on top (its own sound, the steps already written in it - the video lasts
    as long as it does) and "You watching" under it, no sound, a different take every ~7 s (`faceTurns`).
  - The end: "You at the end" (optional) - up to 2.4 s of him full screen with the call to action, silent.
    With none, the call to action goes over the last 2.4 s of the recording.
  - Title (the format's or the batch's headlines, his headline look), call to action (starts on
    'Comment "EDIT" for the full process'), music off unless he turns it on.
- Layout as in the reel: screen recording on TOP, him UNDER it (the recording's burned-in step words then
  sit on the middle line, clear of TikTok's bottom buttons).
- Any hook, chat, recording, take and end mix; each whole video made once like every format.
- How: `dmHook.ts` (steps, turns, chat box), `dmRender.ts` (the video, sibling of countdownRender),
  `pipeline.makeDm`, `batch.formatBank` kind `dm` (`BankFile.role` 'chat' / 'face' / 'end'),
  `BatchView.dmBody`, `CampaignApp` make branch. Checked by a real 31.5 s render in Chrome from his files.

## Settings -> Cutting: "Find the "um"s by their sound" can be turned off
- A student's ask (2026-12-15): the "um" finder cut his voice most of the time.
- New switch in Settings -> Cutting, on by default (nothing changes for anyone who leaves it). Off: the
  "um"s are not looked for by their sound (`umFind.findUms` is skipped in `plan.planCampaignCut`,
  option `noUms`); only the pauses (and the old way's heard "um"s, if that is on) are cut.
- Rule zero: the only way the cut can differ is with this switch off - then no "um" is cut by its sound.
  With it on, `planCampaignCut` is asked exactly as before (a test checks no new option is passed).
- Kept per phone (`umSetting.ts`, like the noise switch); sent with talking videos and drop-ins made on
  the Cutter server (`ListenOrder.ums` / `DropOrder.ums`, absent = on), and used by batch drop-ins too.
- Why it cut his voice: every student's "um" report says "voice none matching this mic" - their voice is
  not set up (Settings -> Your voice), so the finder guesses their loudness. The switch's hint says so.

## CUTTER bot: Grok's instructions live on the server - pasted once, never again
- His words (2026-12-13): "we aren't going to replace instructions every single time".
- The full instructions moved to the server (`bot/tools.GUIDE`). Grok reads them first every time with a
  new tool, `get_cutter_guide`, whose description says to call it before anything else; they also go out
  when Grok connects (MCP `instructions`). A new tool or rule now reaches his Grok with a server deploy.
- What he pastes in Grok is now three lines that only say "read the guide first" (`botPrompt.BOT_PROMPT`,
  Settings -> CUTTER bot -> Copy) - pasted once more, and never again. A test keeps every tool named in
  the guide.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).

## CUTTER bot: Grok makes the campaign too - name, brand name as you say it, logo
- His ask (2026-12-13): "add what you think is best to add first". Campaigns came first: Grok could fill a
  campaign's pictures, but he still had to make each campaign by hand before it could.
- Two new tools: `create_campaign` (name, the brand name as spoken and how it's misheard, the logo from a
  link or sent directly; talking videos unless the brief says reactions) and `set_campaign_brand` (change
  the spoken brand names or the logo of one already there). A campaign made by the bot is exactly the one
  the phone makes - its General angle, the picture bank on, a pop on each picture, the headline from the
  first line (`bot/tools.botCampaign`; its test compares it with the phone's own `blankCampaign`). The same
  name twice makes nothing new. He still picks the accounts it posts to - the bot can't.
- Grok's instructions (Settings -> CUTTER bot -> Copy) now say to make a missing campaign from the brief,
  only for a brand he sent, and to say when it did. **Paste them in Grok again** - the old ones tell it to
  ask instead.
- Checked: tests; the function run in Deno against a pretend database (make, make again, change the brand
  name, a picture into the new campaign, the list). Not tried with his Grok.
- Needs deploying: run ./deploy-server.sh (deploy.sh does it by itself).

## CUTTER bot: your Grok bot puts each campaign's pictures in the Cutter and names them
- His ask (2026-12-13): a Grok bot called CUTTER that fetches a campaign's assets wherever they are (Drive,
  Discord, ...) and puts them in the Cutter, "starting with the images. Also, he will name them" - so he only
  records. His OK to build it the same day: its own private link he can turn off, only able to add pictures
  to campaigns and change their words.
- Settings -> CUTTER bot (main login only): Make link, Copy link (shown once), Turn off, and Copy for Grok's
  instructions. In Grok: Connectors -> New connector -> Custom, paste the link; paste the instructions in the
  bot once. A new link stops the old one (`BotCard.tsx`, `botPrompt.ts`; cutter `bot-status`/`bot-link`/`bot-off`).
- The bot's door is a new server function, `bot` - an MCP server (`supabase/functions/bot`, no packages) with
  four tools: list campaigns (with how many pictures each), list a campaign's pictures (words, a link to look
  at each), add a picture to a campaign with its words, change a picture's words. It cannot delete, post,
  touch batches or see a video or recording. A picture is fetched from its link (Drive file links and
  Dropbox links turned into the file; Discord links as they are; or sent as base64), checked to really be a
  JPEG/PNG/WebP/GIF/HEIC up to 20 MB, and written exactly as a phone writes one - so every phone takes it
  on its next sync. The same picture twice is kept once (the phone's own fingerprint), with its words
  updated. A private Drive file is answered with what to do ("share as Anyone with the link").
- The bot's pictures arrive full size; the first phone that takes one shrinks it to video size like any
  picture added on the phone, and sends the small one on (`campaignBank.shrinkBotPictures`, `fromBot`).
- Checked: the tools' pieces in tests (`bot/tools.test.ts`, `botPictures.test.ts`); the whole function run
  in Deno against a pretend database - connect, list, add from a link and as base64, the same picture
  again, a private Drive link, another login's campaign refused, rename, list pictures, a wrong link
  answered 404; the Settings card seen in the demo at 390x844. **Not tried with a real Grok** (nothing here
  can sign in to his Grok).
- Needs deploying: run ./deploy-server.sh (it now ships the new `bot` function too).

## Batch steps with no name play their clips whole; everything else back as it was
- His ask (2026-12-15): "Make it so it's the full clip, but apart from that, reverse to how it used to be ...
  just make it so the steps with no names are the full seconds." A step with no name (left as "Step 9", or
  empty) has no words over it - those are the clips he wants whole.
- Yesterday's change (every clip of a reaction format played whole) is undone: back exactly as before - a
  step's clip plays the moment something happens in it, the steps together kept under 12 s.
- Now a step with no words over it - no name, no words of its own - plays each of its clips whole, however
  long, and is never squeezed with the others (`stepPiece.playsWhole`, which a step with one clip already
  was). Every format that picks moments (reaction, green screen); talking heads played whole already.

## New batch format: 3-2-1 (square)
- His ask (2026-12-13), from two reels he showed ("Using Roblox to pay my rent in under 35 seconds", "Using AI
  dropshipping to pay off my debt in under 30 seconds") and his timer asset: "Square only that is the format.
  Top half is me, bottom half is my screen on laptop. One screen recording total but different top ... Sound
  ... the sound effects will take from the lower recording. OK for timer. Name is 3-2-1."
- Batch tab -> + Add a format -> **3-2-1**. Each video, 1080 x 1080:
  - **Hook**: one of his countdowns (3-2-1 on his fingers, then a snap) filling the square under a black band
    with the title (the format's headlines, else the batch's). No sound, as in the reels.
  - **Then**: one of his takes doing the work on top (a different one each video; held on its last frame if
    shorter), his screen recording under him with its own sound - the sound effects are in it. The step's words
    ("1. Find a local business") in a black band across the middle, changing on each sound effect; a stopwatch
    at the bottom of his half counting from 00:00.00 - drawn with his timer asset's own digits
    (`assets/timer-digits.png`, cut from it) - stopped when the call to action comes up.
  - **End**: the call to action ('Comment "TED" for the website I use') in the band over the end of the recording.
  - Music only if he turns on "Music under it" (its beat drop on the snap).
- On its card: his countdowns, his takes doing it, his screen recordings (more than one to change it up), the
  steps one a line (numbered for him) and the call to action - a new 3-2-1 starts with his example steps
  and CTA. For each recording the steps are found once from its sound (each sound effect a jump in loudness;
  too few heard: the longest stretches split evenly) and listed to check - tap one to watch it, ‹ › to move
  it a tenth of a second, "They're right" (`countdown.findMarks`, `BankFile.marks`/`marksChecked`,
  `CountdownCard.tsx`). Changing the number of steps finds them again.
- Mixed like every format: a countdown, a take and a recording per video, never the same video twice, each
  countdown and headline once a day before any comes again (`batch.formatBank` kind `countdown`,
  `countdown.countdownSteps`). Shared formats carry its steps and CTA, never his clips.
- Underneath: `countdown.ts` (the layout's words, marks, stopwatch), `countdownRender.ts` (a sibling of
  `splitRender.ts`, whose frame reader and sound helpers it shares), `pipeline.makeCountdown`, `CampaignApp`
  (the steps and marks as they are now, else as planned), `BatchView.countdownBody`.
- Checked in Chrome for Testing: a test video rendered 1080 x 1080, 16 s (4 s countdown + 12 s recording);
  steps found at 2.55/5.05/8.05/10.55 s for sound effects at 2.5/5/8/10.5; the frames as above; the card at
  390x844 with a recording's steps listed. **Not on an iPhone**, and not with his real clips: the first real
  video is the test. His Loom couldn't be opened here (loom.com is not allowed in this session's network).

## Shared formats: a student's copy is theirs, opened at once to change; the screen explains itself
- His report (2026-12-10): a student "cannot edit the product steps himself"; and "when I share this with the
  student, it will only be a copy, which they can do whatever ... they want with after. It is not one single
  source of truth." Then: "revise all of it for it to have logic ... fix the UI for the students".
- Found: a copy was always the student's own and editable (checked again: a step renamed, added, removed,
  moved) - but they could add it to **any** campaign, while the Batch tab only lists campaigns with accounts
  to post on. Added to one without (or before posting was set up), the copy was on no screen at all. And after
  Add nothing took them to it: the Settings list (his original, not editable) was all they saw, and on the
  Batch tab the steps were folded away.
- Now, one logic from end to end:
  - Settings -> Shared formats offers only the campaigns on the Batch tab; with none it says exactly what to
    set up first (posting, or a campaign's accounts). A copy already sitting in a campaign with no accounts is
    named, with how to make it show.
  - "Add a copy" takes them straight to it on the Batch tab, the format open on its product steps (names,
    order, + Add step), and the card says "Your own copy of <name>'s format - change anything: steps, words,
    headlines" (`CampaignApp` `openCopy`, `BatchView` `openCopy`, `BatchFormat.sharedBy`).
  - The list says where their copy is ("Your copy is in Moonbrew" + Open) instead of "Add again", which made
    the same copy twice in one campaign; another campaign can still get its own copy.
  - When he shares a format again with changes, a copy made before is still known as his format's: "<name>
    changed this format since. Add it again to get the new version as another copy - yours stays as it is"
    (`BatchFormat.sharedBefore` on his format, `batchShare.versionsOf`/`addedTo`).
  - A copy no longer carries his share marks (`sharedAs`): it is theirs.
  - Plain "How it works" on top for the people it is shared with: add it to a campaign; it becomes your own
    copy - change anything, his later changes never touch it; film a clip for each step, then Drop in clips.
- Seen in the demo at 390x844 as a student (`?demo=1&student=1`) and as him: only campaigns with accounts
  offered, Add a copy -> Batch tab on the copy's steps, the list showing the copy with Open. No server change.

## Batch: each hook once a day, repeated only when the day has more videos than hooks
- His ask (2026-12-08): "I don't want the same repeated hook to appear too many times in a day ... make it so
  it's one per day per account, but if there are more videos than hooks, then do not be scared to repeat,
  and do not hold back a repeat."
- Before: each video took the clip of him and the headline used least so far, never the same clip twice in
  a row - even over weeks, but nothing about the day: with 13 a day and 5 clips, a clip could come 3 times
  in one day while another came once. "Use the best hooks" made its winners come twice as often, the same day too.
- Now each video first takes the clip of him and the headline the day it goes out on has least - one not
  in that day's videos yet while there is one - then, among those, the least used overall as before
  (`batch.pickBatch` `days`, `BatchBank.dayUse`, kept for the last 4 days, `keptDays`). A day with more
  videos than hooks repeats them as evenly as it can (13 a day from 5 clips: 3, 3, 3, 2, 2), and every video
  is made - none held back. A second top-up the same day goes on from what that day already has. The
  formats share the day's headlines (`batchRun.planFormats`). "Use the best hooks" still favours the winners,
  but never over the day rule. Every video of a batch goes to the batch's accounts, so once a day per batch
  is once a day per account.
- Variations are unchanged: every hook once with every body, never posted.
- The Cutter server rebuilds from the push by itself (server/README.md). Tests: `batchDays.test.ts`, two
  in `batchRun.test.ts`. Videos already planned for the next days keep their hooks; days planned from now on
  follow the rule.

## Edit screen: Play like TikTok's editor - drawn by the Cutter, straight through every cut
- His ask (2026-12-07): "like TikTok's editor: the playhead stays fixed in the middle, the timeline scrolls
  under it smoothly every frame, and the picture plays without stopping at cuts" - without bringing back a
  word heard twice at a cut, keeping the red + on each cut. His OK to build it: "Yes build it."
- Why the old way couldn't: Play asked the phone's video player to jump at each cut, and on his 4K
  recordings the iPhone stood still 0.7-0.95 s at every cut while it looked for the next frame (his phone's
  reports, 2026-12-06). Two players taking turns had heard a word twice (2026-12-05).
- Now the Cutter plays it itself (`previewPlayer.ts`): it reads his recording, decodes each clip's frames
  ahead and draws them on a canvas over the video (the same way the finished video draws them - rotation,
  colour), and lays his sound clip after clip on one audio clock, each piece placed to the sample, a cut
  faded over 4 ms so it never clicks. The next clip is decoded while this one plays, so a cut costs nothing.
  Nothing of what was cut is seen or heard: the moments shown come from the kept clips only
  (`playClock.ts`: `segmentsFrom`, `momentAt`, `soundPieces`). A clip's speed plays at its speed, his
  pitch kept, as in the finished video (`timeStretch.ts`).
- The picture, the timeline, the timer, the captions and what he put on all follow that one clock, every
  frame. If a clip isn't decoded in time (a very slow phone) the clock waits - the picture never runs ahead
  of the sound. Play starts on the frame under the playhead (the video stays on it until the first drawn
  frame covers it); Stop puts the video on the very frame it stopped on, and the canvas goes once it is
  there - nothing jumps. His sound plays with the phone on silent, as the video's did (`audioSession`).
- A phone that can't do this (no decoder for the file, a decoder that gives up) is said once in a
  `fallback`/`play` report and gets the old Play until the Cutter is opened again (`CutsEditor`
  `ownPlayFailed`). The first Play of each opening sends its numbers (`check`/`play` "drawn ..."): time
  to the first frame, times the clock waited, the longest gap between frames, sound late.
- Checked in Chrome for Testing: in the edit screen at 390x844 the first frame 117 ms after the tap, the
  timeline moving every frame and never back, Stop back on the same frame; 12 clips with 11 cuts (two at 2x)
  played their 6.00 s in 6.05 s, the clock never waiting, no moment of a cut shown, no sound late; on a
  computer slowed 6x it waited instead of going out of step. **Not on an iPhone** (nothing here decodes his
  HEVC): how fast his phone decodes his 4K clips is what its first report will say.
- The cut, the captions and the finished video are untouched - this is only what Play shows.

## Shared formats: a student gets the product steps only, never his videos
- His ask (2026-12-07): "When a student imports my product steps for a certain batch, it should not take the
  videos too. It should only import the product steps. They're not going to use my videos."
- Adding a shared format now brings in its product steps - names, order, words, pictures, caption scripts -
  its rules, headlines and songs by name, and no video at all: none of his product clips, no video on a step.
  That holds for formats he shared before too (their clips are left on the server, not downloaded)
  (`batchShare.stepsOnly`, in `addSharedFormat`).
- Sharing (or sharing again) no longer sends his product clips either - only the step pictures - so it is
  quick, and the confirm and the Shared formats card say "The product steps only - you film every clip"
  (`packFormat`, `ShareFormat`). Formats a student already added keep what they have.
- Seen in the demo's Settings -> Shared formats at 390x844; adding one was checked by the tests, not tried
  on a student's phone. No server deploy needed.

## Edit screen: Play starts at once on the frame under the playhead; the timer moves while it plays
- His report and screen recording (2026-12-07): Play didn't start where the playhead was - it jumped back,
  then came back; and it was laggy. Frame by frame: after the tap the picture stood still about 1.5 s while
  the timeline crawled and the captions went on, then everything jumped forward. The timer said 0:01.382 all
  the way through.
- Why the standstill: Play sent the player to the playhead's moment again although it was already showing
  that exact frame. The iPhone then looks for it again from the key frame before it - on his 4K recordings
  that takes about 1.5 s. Now Play starts the player as it is when it already shows that frame (he stopped
  scrolling there and the exact frame was found); it is moved only when it isn't (`CutsEditor` `play`,
  `there`). Checked in Chrome for Testing: no seek at Play, and the timeline and picture move on at once.
- Why the timer stood still: while he scrolls, the timer's text is written straight onto the screen; that
  took the place of the text React draws, which from then on was updated off screen. The timer is now only
  ever written that one way (`cuts-timer`, a layout effect). Checked: 1 s of Play moves it about 1 s.
- Not checked on an iPhone. The jump back may have been the same seek (the player saying its old place
  while it looked); if it is still there after this, a 10-second recording will show it.

## Edit screen: no caption words under the timeline's clips
- His ask (2026-12-07): "right under the timeline there are words of the captions and i don't like it takes
  up too much space". The words written small under each clip's frames are gone, and the rows under them
  (Add sound, the headline, what he put on) moved up into the room they took. The captions are still all in
  their sheet (the arrow over the toolbar, or the toolbar's Captions); trims still land between words as
  before (`CutsEditor` `Track`, `ROWS_TOP`). Seen at 390x844 before (his screen recording) and after.

## Edit again: what he put on always shows on the video
- His report (2026-12-07): on Edit again, even a week later, the pictures and videos he put on were on the
  timeline but not on the video.
- **The main cause, seen in the test browser**: the edit screen reads each overlay's file in the background.
  If the screen redrew while the phone was still reading (on Edit again it reads all of them from storage),
  what was read was thrown away - and, marked as already looked for, never read again. Reproduced at
  390x844: a phone picture put on, the screen left and opened again - its bar on the timeline, nothing on
  the video, its file still on the phone. Now a file read is always used while the screen is open, and one
  whose read failed is looked for again (`CutsEditor` overlay files, `open`).
- **A bank picture or bank video deleted from its bank** (More -> Bank, a campaign's pictures, or deleted on
  another phone) took the only copy with it. Now, just before it goes, each video that still has it on its
  timeline keeps a copy under its own id (`store.keepCopiesFor`, in `deleteBankPicture`, `applyRemote`,
  `videoBank.removeVideo`); the edit screen, the phone's make and the Cutter server's order use that copy
  when the bank's is gone (`CampaignApp.ownOverlay`, `manualPicturesFor`, `byHandFor`, `makeOrderFor`).
  Copied only at that moment, so nothing takes double space otherwise. Checked in the test browser: a bank
  picture put on, every bank picture removed, the video opened again - the picture is there.
- **Trybe "Bring back to this phone"** brought the video, the recording and the edits, not the files he put
  on. Those now go up with the backup (`tribe-<video>-o<8 letters>`, kept by the server like the rest) and
  come back with it, and go when the backup is deleted (`tribeBackup.overlayBackupId`, `isOverlayOf`).
  Videos backed up before this send theirs the next time they are backed up (after an edit).
- How long Edit again lasts is unchanged: until the post goes out (14 days at most) and 2 hours after; a
  Trybe video until it is approved. Within that, a video's own files go only with the video (`forgetJob`).

## Edit screen: the captions' height handle is a small arrow
- His report (2026-12-07): the "Captions ↕" control took about half the screen. It is the handle on the
  video's right edge that moves the captions up or down (`CutsEditor` `.caption-grip`) - on a 218 px wide
  preview it was 86 px wide. Now just the arrow, 18 px; dragging it works as before (the same invisible
  touch area around it). Seen at 390x844 in the edit screen and the caption check, before and after.

## Videos put on always show on Edit again; no "Picked up ... hadn't finished"; Trybe keeps a video being edited in its list
- His report (2026-12-06, Trybe, Edit again): a video he had put on was on the timeline but not on the
  preview (pictures were). A video from his phone was kept only as the edit's own copy; when that copy was
  gone, nothing showed. Now, once it is kept in the campaign's video bank (since 2026-12-05), the video on
  the timeline is that bank video - kept with the campaign, never lost with an edit; one put on before is
  found again in the campaign's videos by name and length when its copy is gone (`CutsEditor` phone
  picker, `CampaignApp.ownOverlay` - the preview, the phone's make and the server's). The iPhone, which
  may not load a video nobody played, is asked to load it once and shown its frame at the playhead
  (`CutsEditor` overlay videos).
- His ask: "Please stop saying at the top 'picked up two videos that hadn't finished'". Gone; only videos
  that stopped (and need him) are still said.
- His report: on Trybe, a video being edited showed under "On your server, not on this phone" with Bring
  back / Delete. Its made time is cleared while it is edited, so the server check didn't see it on the
  phone. It now counts every Trybe video on the phone, edited or not; the one being edited stays under
  "Waiting on Trybe" (`tribeBackup.serverOnly` uses `store.tribeKept`).

## Two of you: the takes' caption check opens over the whole screen on the iPhone
- His report (2026-12-06): "the UI on the batch caption section for the side by side videos does not show
  correctly, I can't change them."
- The check was drawn inside the format's card, which clips what spills out of it (`overflow: hidden`,
  rounded corners); the iPhone kept the "whole screen" check caught inside the card. It is now put on the
  page's body (like the phrases' sheet and the Cutter's own check), the Batch tab behind it doesn't scroll
  under his finger, and phrases, size, look and height all change (`TwinCaptions` `createPortal`). Checked
  in Chrome for Testing at iPhone size, inside the Batch tab's own layout; not on a real iPhone.

## Edit screen: Play no longer stops and replays at a cut; the timeline moves evenly
- His report (2026-12-06), on the change just before: "at the cut the clip stops and replays many times
  weirdly at the same spot. The way the whole timeline moves looks like it's by chunks."
- Likely why (copied in a test browser, where it did exactly that; not seen on his phone): just after the
  player is moved to the next clip, it can still say the old place, or one a frame before the clip. Play
  took that as "in what was cut" and jumped again - and again.
- Now, for a moment after Play starts or lands on a clip, the player is taken to be on that clip whatever
  it says; a place a frame before a clip is that clip; an answer that isn't this move's is not waited on
  for more than a moment. One stop per cut. The timeline only ever moves forward within a clip.
- The first four cuts of the first Play send their numbers once (how long each took, what the player said)
  as a `check`/`play` report - so what his iPhone really does can be read instead of guessed.
- `CutsEditor` `play` (`landing`, `shown`, `LANDING_MS`, `BEFORE_CLIP`). Checked in Chrome for Testing three
  ways - as is, with a player that answers late, with one that only says its place 4 times a second: one
  stop per cut, about 0.1 s each, nothing of a cut played, the timeline never back. **Not on an iPhone.**

## Edit screen: Play ends each clip exactly on its end and starts the next exactly on its start
- His ask (2026-12-06): "Whenever a clip ends and we're at the cut part, it should end exactly where it
  should end and then restart exactly at the cut. Right now, it's not doing that. It's continuously playing."
- Why: Play only asked the player to jump once the clip's end had already gone by, and the phone goes on
  playing what was cut while it looks for the next clip - so a bit of every cut was seen and heard.
- Now the end of each clip is worked out ahead, to the millisecond (from where the player last said it was
  and the clock since). The player is stopped right on it, moved while stopped, and started again on the
  next clip's first frame. Nothing of a cut plays. Where two clips touch (a clip split for its speed) it
  plays straight on. One player, as he asked on 2026-12-05 - no second hidden player.
- If a phone refuses to start the player again by itself after a cut, Play stops once and from the next
  tap jumps while playing as before (until the Cutter is opened again).
- Underneath: `CutsEditor` `play` (`jump`, `playRun`), `editPlay.ts` (`playingAt`, `afterClip`,
  `clockLeft`). The cut itself, the captions and the finished video are untouched - this is only what
  Play shows.
- Checked in Chrome for Testing with a real video, 5 clips: stopped at 1.988 / 5.996 / 8.091 s for ends at
  2.0 / 6.0 / 8.1, started at 3.000 / 7.200 / 10.000, no moment of a cut played, each jump about 30 ms.
  **Not checked on an iPhone**: there each cut will show as a very short hold on the clip's last frame
  while the phone finds the next clip (how short, only his phone can say).

## Tonight's posting fixes, checked again
- A second, separate read of tonight's changes (2026-12-05) found five things in them; all fixed before he
  deploys. **Needs deploying: run ./deploy-server.sh**
- Letting held videos go: the row is read again once it is this run's (two runs at once could send one video
  twice, or send one he had just stopped); another day's time no longer pushes today's videos to that day;
  the "was it already sent?" mark is dropped when Postiz plainly said no, so the next try can't take
  another video's post for this one (`releaseHeld`).
- The double-post mark also survives a long Postiz outage (`failed`, the approved-stays-approved branch).
- Schedule with no time is never behind now on the day the clocks go forward (`schedulePick`).
- A waiting video isn't fetched twice when scrolled away and back; a top-up that waited its turn isn't
  taken for "already asked" (`PostsView`, `BatchView`).

## Batch: Two of you videos not made again for nothing, not counted in the running batch; two things that got stuck
- Review while he was away (2026-12-05).
- **Two of you: Save in the caption check made every video of that take again**, even with nothing changed
  (6 x 5 takes: 10 videos, a minute or two each, for a look at one). Now only when the words really changed,
  or the caption size, look or height did (then all of the format's checked takes). Takes he went through
  before closing the check part way are not asked again (`TwinCaptions` `remade`, `seen`; `BatchView`).
- **Two of you videos being made were counted as the batch's own**: Start was greyed ("Making 1 of 4"), the
  status card came up for a stopped batch, Stop took them out of the line, a failure showed twice. They are
  now only the format card's (`BatchView` `jobs` without `batch.kept`).
- **"How often each comes up"** listed Two of you with a percent that meant nothing (it is never part of
  the run). Left out.
- **"Making your clips... N left" could stay forever** when a step's Cut/Raw was tapped while another clip
  was being made: nothing started the next one (`TalkClips.SpeedRunner` `round`).
- **A running batch with nothing left to make asked again every second**, drawing the whole tab each time.
  It now asks once, and again when something changes - clips, the number, a new day (`BatchView` `idle`).
- Settings: the time zone's Change button no longer pokes out of its card; section titles (a campaign's
  page, Pause and daily limits) line up with the cards under them. Checked in the demo at 390 px.
- Tests and types pass; the Batch fixes are from reading the code, not tried on an iPhone.

## Posting server: held videos all go out once an account is free; a stopped video stays stopped
- Review while he was away (2026-12-05). **Needs deploying: run ./deploy-server.sh**
- **Un-pausing an account lost most of its held videos.** Each held video was first looked for in Postiz
  around the time it would go out - the same time for all of them - so the second, third... each "found" the
  first one's post, was marked as gone out, and never was. Now a video is only looked for when a run was cut
  off while sending it (its mark, `creating_at`), and an account's held videos go out 15 minutes apart, never
  in the same minute (`releaseHeld`, `created.releaseTime`).
- **Videos held for more than a day or two were never let go.** Only the 300 posts last touched were read;
  now every held one of the last two weeks is (read in pages).
- **A video stopped or rejected while its caption was being written came back and went out.** It now stays
  as he left it (`prepare` saves only while still "writing"; `failed` leaves a stopped one alone).
- **A rare double post.** When the look for "did the cut-off run already post this?" itself failed (Postiz's
  hour used up, no answer), the mark was wiped and the next try posted without looking. The mark now stays
  until the look has an answer (`schedule`, `failed` `keepMark`).
- **New post -> Add anyway works.** The server turned the video down as "already sent" although he had asked
  for it again (`start`: a key ending `~again-` skips the same-video check).
- Only reasoned from the code and unit tests (`created.test.ts`); nothing here can run against Postiz.

## Posts: Schedule never sends at once; a long approve list is lighter; "Post it myself" tells the truth
- Review while he was away (2026-12-05).
- **Schedule with no time** picked a minute between 8:00 and 11:30 even when that was already behind - and
  a time behind is sent straight away. Now it is always ahead: what is left of the morning, else later that
  day (before 10 pm), else ten minutes from now. A time he types that has gone greys the button ("That time
  has gone"). The day starts on today when the post's own day has gone by (`schedulePick.scheduledAt`,
  `timeGone`).
- **To approve with many videos**: every card fetched its video and held a copy in memory at once so Save
  is one tap - 20 cards, 20 videos in memory. Now only the cards on screen or about to be; one scrolled away
  lets go (`PostsView` `useNearScreen`). Save is still one tap on what he is looking at.
- **Post it myself** said "The Cutter won't post it again" before the server had answered. With no signal
  the Cutter would still post it - twice with his. It now says so only once the server has it, and offers
  "Tell it again" when it didn't get through.
- A video to approve whose day has gone by says "Goes when approved" instead of yesterday's time.

## Teleprompter: no Prepare button, speed changed on the spot, one side of a Two of you script
- Review while he was away (2026-12-05), to make the teleprompter test usable for filming.
- **No Prepare button.** The widget is made by itself when the page opens and whenever the script, the side
  or the shape changes; the only button is Start widget (it stays at the bottom of the screen).
- **Speed without waiting.** Moving Speed plays the same widget faster or slower at once (90-240 words a
  minute) - come back from the Camera app, move it, Start widget again. It is only made again when the
  speed is more than twice or less than half what it was made at.
- **Two of you scripts.** A LEFT:/RIGHT: script shows Left's lines / Right's lines / Both: one side's lines
  only, with "· · ·" where the other side talks, so each take is read straight through. Directions in
  brackets are never shown. Under a Two of you format's script, **Teleprompter: left** and
  **Teleprompter: right** open it on that script and side - nothing to paste.
- The line being read is a little bigger.
- Underneath: `src/prompter/lines.ts` `sideLines` (reads the script with `twinScript.parseTwinScript`),
  `main.ts` (`make` stops an older making; `video.playbackRate` for the speed), `prompterLink.ts`
  (`openPrompter`: the script kept where the page reads it), `BatchView` `onPrompter` (the app asks first
  when a video is being made). Checked in Chromium at phone width (page, frames drawn); the widget over
  the Camera app and the speed inside it could not be tried here - iPhone only.

## Edit screen: a video put on muted or with its sound; a campaign's videos beside its pictures
- His ask (2026-12-05): "make it so I can choose to either have these videos muted or unmuted ... muted by
  default". A video put on (from the phone or a bank) has a Muted / Sound on tool in the toolbar when
  tapped: muted unless he turns it on; with its sound on, the edit screen plays it with its sound and the
  finished video mixes its sound in for as long as it is up, like a sound put on by hand
  (`ManualPicture.withSound`, `CutsEditor`, `pipeline` hand sounds - on the Cutter server too).
- His report: a phone video put on was kept, but showed at the bottom in the shared video bank. A
  campaign's own videos now come first in Overlay, in "This campaign's pictures and videos", and on the
  campaign's page in one list with its pictures ("Pictures and videos").

## Captions' phrases opened by an arrow alone, on every caption check
- His ask (2026-12-05): no "Captions" row taking part of the screen - just an arrow to put the phrases up
  or down, everywhere in the Cutter.
- The row "Captions · N phrases · Open/Close" under the video is gone from every caption check (his talking
  videos, batch drop-ins, Two of you takes, the edit screen - all go through `CaptionReview`): a round arrow
  floats in the bottom corner (above the edit screen's toolbar), with a small orange number when phrases
  are worth checking; the sheet's own arrow puts them down. The sheet's head no longer says "Captions",
  only "3 / 12" and what Claude fixed or is worth checking (`CaptionReview`, `.caption-sheet-open`).

## Two of you: the takes' caption check works like the Cutter's
- His report (2026-12-05): "When I open the left takes or the right takes captions, that page is not done."
  The phrases' sheet was hidden under the page (it sat in a full page above the sheet's layer), so only the
  video and a "Captions" bar showed.
- Now it is laid out like the Cutter's own check (DropCheck's screen): the phrases list over the screen,
  each phrase played and typed into, the words worth checking marked (his brand words and the script's
  words), his no-punctuation setting, and the caption size, look and height - the ones the Two of you
  videos are made with, kept on the format when changed here (`TwinCaptions` `bank`, `brandWords`,
  `onFormat`). Checked in Chrome for Testing. No Claude read (his call: these are never posted).

## Two of you: which takes each video is made of; captions checked before making
- His question (2026-12-05): "I'm dropping in four videos, two pairs of takes, and it makes four videos ...
  is there even a difference?" Every left take goes with every right take (his ask of 2026-12-04): 2 left
  x 2 right = 4, each a different pair. The card says so, and each made video shows its pair, e.g.
  "L1 + R2" (`TwinMade` `takeLabel`).
- His ask: "make sure that I can check the captions before I make the video". Make them now first opens
  the caption check of every take in those videos he hasn't checked yet, one after another, and makes the
  videos once he is through (closing it part way makes nothing); a take gone through counts as checked
  and isn't asked again (`BatchView` `makeAfter`, `makePairs`, `markChecked`). While takes are still
  being listened to, the button waits ("Listening to your takes... N left").

## Two of you: a line never plays into the start of the next one
- His report (2026-12-05): after the right side says "I lost 10 lbs", a fraction of its next line plays,
  then the left cuts in, then the order goes on.
- Why: the speech reader often stretches a line's last word over the pause after it, up to the next line,
  so the line played on through the pause into the start of the next one.
- Now each line ends where the take's sound goes quiet after its last word (`twin.voiceEnds`, the take's
  quiet read in `twinRender.quietOf`), and a line is never played past 0.08 s before the same take's next
  line starts (`conversation`, `NEXT_LINE_GUARD`). Videos already made stay as they are until made again.

## Trybe: Edit captions on Two of you videos; the ones made before moved in, by campaign
- His ask (2026-12-05): "Make it so we can edit again the captions" on Two of you videos in the Trybe tab,
  and "Add the old already made vids in the Trybe section and categorize by campaign".
- A Two of you video in Trybe has Edit captions (instead of Edit again, which needs one recording): the
  Batch tab opens on its campaign and format with the caption check of its left take, then its right take;
  what he saves is kept on the takes and every video made with them is made again, back in Trybe
  (`TribeView` `onEditCaptions`, `CampaignApp` `twinFix`, `BatchView` `openCaptions`).
- Two of you videos made before are put in the Trybe tab once, under their campaign's name
  (`store.tribeKept`).

## Two of you: screen recordings stay screen recordings; made videos go to the Trybe tab
- His report (2026-12-05): a screen recording dropped in Screen recordings sometimes turned up in the left
  or right takes. Pairing the takes again gave every clip of the format a side, screen recordings too. Now
  they are never given one, and one an older version put in the takes goes back to Screen recordings by
  itself (`twinDrop.withSides`).
- His ask: every Two of you video made goes to the Trybe tab, under its campaign's name (still in the
  format card's grid too). Never posted; Save and Approved there as for any Trybe video (`CampaignApp`
  `holdTribeVideo` for `twin:` kept jobs, `TribeView` `campaignName`). The Trybe tab shows when Trybe is on
  in Settings.

## A video put on in the edit screen kept in the campaign's bank; Trybe videos stay listed while edited again
- His ask (2026-12-05): "whenever we put a video, it also saves under the campaign's bank at the same time."
  A video from the phone put on in the edit screen (Overlay -> A photo or video from my phone) is now kept in
  that campaign's video bank at once, like its pictures, and named right there ("Saved to this campaign's
  videos. Name it and it pops up when you say it"); the same recording twice is kept once. General's go to
  the shared Videos bank. Each campaign's page shows its Video bank (+ Add videos); a campaign's own videos
  pop up on its videos only and come first in its edit screen's Overlay; More -> Bank -> Videos shows the
  shared ones (`videoBank.keepCampaignVideo`, `videosFor`, `BankVideo.campaignId`, `CutsEditor`
  `onPhoneVideo`/`onNameVideo`, `CampaignApp.keepPhoneVideo`/`editorVideos`, `CampaignsView.CampaignVideos`).
- His report: in Trybe, after Edit again the video was gone from the Trybe tab, no preview. Edit again took
  it off the list until the new version was made. Now it stays, its last version showing, marked "being
  edited", its button "Being edited" (`store.tribeKept`, `TribeView`).

## Edit screen: Play rolled back to exactly how it was
- His ask (2026-12-05, for a student): "Just roll back to how it was. That's it."
- `CutsEditor` is again exactly as it was before 2026-12-05 (one player, as on 2026-12-04), the only thing
  added being the red + on each cut. The two-player hand-over is gone for good.

## Edit screen: smooth Play again, with no word heard twice at the cuts
- His report (2026-12-05): back on one player, "it's not as good as it once was" - it stops at each cut.
  The two-player version was smoother but played the start of the cut word before moving on.
- Why the word: the iPhone says where a video is only roughly and late, so the check that waited for a
  clip's end saw it after the next (cut) word had started.
- Now the two players take turns again (the one on screen plays a clip, the other waits at the next), and
  each hand-over is timed ahead from the exact frame playing (`requestVideoFrameCallback`): the clip is
  stopped 12 ms before its end, never after (`CutsEditor` `play`, `cross`, `watch`, `HAND_OVER_EARLY_MS`).
  A phone without it uses the old check. Everything kept from before: the + on each cut, and falling back
  to one player if the phone refuses the second.
- Checked in Chrome for Testing, also with the iPhone's play rules copied in: clips ending at 2.0, 4.5,
  7.5 s were stopped at 1.974-1.978, 4.484-4.485, 7.484-7.491 s. Not checked on a real iPhone.

## Edit screen: Play back to how it was; the + on each cut kept
- His ask (2026-12-05): "just go back to how it used to be. Obviously, keep the little pluses." With two
  players he heard a word twice at the cuts ("it starts the clip with the same word").
- Play is the one player again, exactly as before 2026-12-05 (it jumps each cut); the two-player hand-over
  and its iPhone workarounds are gone. The red + on each cut (bring back what was cut there) stays.

## Edit screen: Play works again
- His report (2026-12-05): "I press play, and it just goes back to the start. It doesn't work anymore."
- Why: the iPhone plays one video with sound at a time. The last change started the hidden player right
  after the one on screen (to let it take over at cuts later), which paused the one on screen - and with
  sound it played the hidden one's spot, the start.
- Now the hidden player is started-and-stopped first and the one on screen last; a player paused in its
  first moment is asked to play again; and if the phone keeps pausing it with two players, it goes on with
  one (jumping each cut) instead of stopping (`CutsEditor` `play`). Checked in Chrome for Testing with the
  iPhone's rules copied in - one video playing at a time, a player not started by a tap refused - in each,
  it played to the end; not on an iPhone.

## Edit screen: Play no longer stops at every cut on the iPhone
- His report (2026-12-05): since the two players, playing stopped after every cut ("it stops every 3
  seconds") - worse than before.
- Why: the iPhone lets a video play with its sound only if a tap started it. The second player was started
  by the page at the cut, not by his tap, so it was refused - and a player that didn't move was taken as
  the end of playing. Chrome (where it was checked) allows it, so it didn't show there.
- Now his Play tap starts the hidden player too and stops it at once, so it may take over later; just
  after a hand-over a player still starting is not taken for a stop; and if the phone refuses the second
  player anyway, it goes back to the one player jumping each cut - slower at a cut, never stopping
  (`CutsEditor` `play`, `twoPlayers`). Checked in Chrome for Testing with its own autoplay rules on;
  not on an iPhone.

## Posts: the caption beside the video
- His ask (2026-12-05): the caption in the room beside the video, between the buttons, not under it all.
  A waiting post is now the video on the left and, beside it, Approve, Post now, Schedule, Save video, the
  caption box (it takes the space left), then Edit again, Fix sync and Reject - all as tall as the video
  (slimmer buttons, the video a little wider).

## Posts: a waiting post is its video and seven buttons; Schedule picks the day; no emoji in headlines
- His ask (2026-12-05): the video always there (no Watch); the time changed right there, not under More
  options > Change time; only Approve, Post now, Edit again, Fix sync, Reject, a Schedule button and Save -
  "a different caption for one platform has never mattered"; the "Posts at" box running off the right.
- A waiting post (`PostsView.WaitingPost`): the video on the left, its first moment showing (`#t=0.1`),
  and beside it Approve (Post / Brand approved), Post now, Schedule, Save video, Edit again, Fix sync,
  Reject; the caption under them. More options is gone - Approve post later, Change time, Add/Change music,
  the batch's caption redo and a caption per platform are no longer on a waiting post (redo stays on a
  scheduled one).
- Schedule: a day and a time inside the card; only a day and it goes out at a random time of the morning,
  8:00-11:30 (`schedulePick.ts` `scheduledAt`); Schedule it approves it for then.
- Save video is one tap: the video is fetched as the card shows (`SaveVideo auto`), not after "Get video".
- Date and time boxes never wider than the card (campaign.css).
- Headlines Claude writes have no emoji any more (video headline, new headline ideas, trial headlines: told
  so, and any left are taken out - `cleanVideoHeadline`, `cleanIdeas`, `cleanTrialHeadlines`). Why the skull
  kept coming: Claude writes in the style of his past headlines, emoji included; once one had 💀 every new one
  copied it, and those became the past headlines. Headlines already made keep theirs.
- Needs deploying: run ./deploy-server.sh

## Edit screen: plays smoothly across every cut; a cut brought back with one tap
- His report (2026-12-05): "it goes, it stops, it goes, and stops ... I want it to be smooth the whole way",
  and "let's say it did a cut I don't want. How can I fix it? There's no way to fix it."
- Why it stopped: Play ran one player through the recording and jumped it over every cut while playing -
  each jump the phone had to find, so the picture and sound stopped at every cut.
- Now two players take turns (`CutsEditor` `players`, `showPlayer`, `play`): while one plays a clip, the
  other already waits at the start of the next one; at the cut it takes over at once and the first goes to
  wait at the clip after. Checked in Chrome for Testing: the players swap at each cut and the picture never
  stood still before the end. A cut changed while playing falls back to a jump, once.
- Each cut on the timeline has a red + where the two clips meet: one tap brings back what was cut there
  (Undo takes it out again; `Track` `onBringBack`, `bringBack`). Dragging a clip's arrow outward still
  brings back part of it.
- Not checked on an iPhone.

## The Cutter: a long pause the sound found is always cut (frozen cut - his ask)
- His report (2026-12-05) with the recording (money-pilot.mov, a TikTok green screen then him; made on his
  Cutter server): right after the switch to him, no captions and a 2.7 s silence (15.4-18.2 s, at -65 dB)
  left in; after it, cut and captioned perfectly. "This should be a repeatable algorithm that works every
  single time."
- Found on his file: the pause finder (`findSilentRanges`, every preset) does find 15.42-18.18 s and the
  cut without words removes it (keep 0-15.47, 18.13-41.13, run in Chrome for Testing). So a step after
  the words are heard put it back - a word timed into the pause keeping its "end" (`keepWordEnds` joins two
  parts when a word's end reaches the next) or brought back by its start (`protectWords`). The speech model
  could not be run here (its download is blocked in this workspace), so which word is not known.
- Change (in the frozen `plan.planCampaignCut`, asked for by him): last of all, every pause the sound found
  that is 0.8 s or longer has its middle cut again - 0.25 s kept at each side for a word's soft start or end
  (`backgroundCut.surePauses`); a word with real sound in it inside one (`soundedWords`) is kept, with 0.15 s
  before and 0.1 s after (`without`). What could cut differently: only pauses of 0.8 s+ that the words had
  put back; each now keeps at most 0.25 s at each side. A `check`/`pause back` report lists each one.
- Captions missing on his first line: that line is heard in the same stretch as the green screen (no pause
  between), and the speech model heard nothing in it; the `background` report lists such stretches. Not
  changed yet.

## The Cutter: pauses under a sound that never stops are cut (frozen cut - his ask)
- His report (2026-12-05), in his words: "There should not be a single time where there's a silence in the
  cutter." A video starting as a TikTok green screen (a video playing behind him, a woman talking) then him
  to the camera: the first part was not cut at all and had no captions; the rest was cut perfectly.
- Why: pauses are found by how quiet the sound gets (`findSilentRanges`); under a video or music playing the
  whole time it never gets quiet, so nothing there was a pause.
- Change (in the frozen `plan.planCampaignCut`, asked for by him): after the usual cut, a kept stretch of
  6 s or more with no pause found in it is cut by his words instead - each gap between heard words of 0.5 s
  or more (and the preset's shortest pause) goes, 0.15 s kept beside each word (`backgroundCut.ts`). What
  could cut differently: only stretches of 6 s+ with no pause found - in a normal take a pause is found every
  few seconds, so those cut exactly as before; a long unbroken stretch of talk (no pause at all for 6 s) has
  its 0.5 s+ gaps between words cut too. A long stretch where no word was heard is left as it is.
- A `check`/`background` report says what was cut that way, and lists long stretches with sound and no
  word heard (that is where captions go missing) - to see next time why that part had none.

## Two of you: captions can be fixed
- His ask (2026-12-04): "we can't even change the captions at all".
- A take's captions are fixed once and are right in every video that take is in. Two ways in: each take on
  the card has Captions; a made video, when watched, has Edit captions (its left take, then its right one -
  "Keep it as it is" goes on to the next). The Cutter's own caption screen (CaptionReview, `skipLabel`), no
  Claude. Saved on the take (`captions`, `checked`): never respelled by the script after (CampaignApp
  `spelled` leaves a `checked` take as he typed it).
- The videos already made with a fixed take are made again by themselves, first in line ("N videos are being
  made again with the new captions"): `BatchView.remakeWith`.
- `TwinCaptions.tsx` (`shownWords`: a take's captions as its videos show them).

## Two of you: the side listening is frozen; the script always followed
- His report (2026-12-04): a long RIGHT line was cut off by the left at a little pause, silences not cut,
  and "two clips play at the same time". His idea: whoever isn't talking is frozen until his next line.
- `twin.conversation`: only one of him moves at a time. The side talking plays its line (its own pauses over
  0.6 s cut); the other is held on one frame - the end of what it just said, or, before its first line, the
  frame just before that line - so only one voice and one face move. The filling with other quiet moments
  (last change) is gone.
- `twinScript.byScript` never gives up once a script is pasted: which take says LEFT is the way round more
  words fit (a tie keeps the picture's sides). Before, two takes it couldn't tell apart fell back to his
  pauses - which is what cut a long line in two.
- The card says when no script is pasted ("Without it the Cutter can only guess the turns from your pauses").
- Each video made sends a `check`/`twin` report: by the script or not, which take says LEFT, how many of each
  side's lines were heard.

## Two of you: made at once from its card, kept on the phone, never posted
- His ask (2026-12-04): "I want the videos to be made instantly ... treat it like an editor, but keep it in
  the Batch tab" - these are Trybe-like videos, never posted on his accounts, so no captions to check by
  Claude and no posting.
- On the Two of you card: "Make all N now" makes every pair not made yet, at once and first in the phone's
  line (no batch schedule, no days ahead); each video made goes in the card's grid - tap to watch (‹ ›),
  Save all to my phone, Delete (its pair can be made again). Failed ones: Try again / Skip. When every pair
  is made, the card says to film more and what one more take adds.
- Underneath: `twinMake.ts` (`twinVideos` - the pairs as batch videos, headlines/looks/songs in turn,
  each marked `JobBatch.kept` with its pair; `pairsToMake`), `TwinMade.tsx` (the button, progress, grid -
  the Variations grid's `Still`/`Viewer`), `CampaignApp` keeps a made `kept` job on the phone (`holdFormat`)
  and never sends it; `kept` jobs are left out of every batch count; `batchRun.liveFormats` leaves twin
  formats out, so the batch's run (phone or Cutter server) never schedules or posts them.
- Each video still takes a minute or two to draw on the phone (two takes at once); not timed on an iPhone.

## Two of you: the side listening is never slowed down
- His report (2026-12-04): one side "kind of slows down for a second before talking". While one side talks
  the other shows him listening, from the pause he left in his take; when that pause was shorter than the
  other's line it was played slower (down to 0.35x) - and when far too short, started earlier into his last
  words, his mouth moving with no sound.
- Now it always plays at the speed it was filmed (`twin.listening` gives stretches, each 1x; the conversation
  cuts a shot wherever either side jumps). A pause too short is filled with his other quiet moments of the
  same take, the nearest first (`twin.quietOf`: between his lines and long pauses inside them), never with
  him talking; leading into his own line, the real lead-in still comes last. A pause long enough is as before.

## Two of you: the script decides the whole video
- His ask (2026-12-04): the script is not only for the captions. He pastes the whole script, a line each -
  "LEFT: 2027 was the worst." / "RIGHT: 2027 was the best." ... - and it decides who talks first, the order
  (two lines of one side in a row too), and where each line starts and ends. His report too: the right
  always talked first.
- `twinScript.ts`: `parseTwinScript` reads LEFT:/RIGHT: lines (markdown stars and all), directions in
  brackets never said - "(long pause, stares at him)" or a line starting with "…" keeps his own pause before
  it (up to 1.6 s, `twin.BEAT`), "[CUT TO SCREEN RECORDING]" ... "[BACK TO CAMERA]" and "RIGHT (voiceover):"
  are over a screen recording. Each take's heard words are lined up against its side's lines (fewest
  changes, misheard and added words allowed - `turnsByScript`), so a long pause inside a line keeps it
  whole and a short one between lines still cuts. Which side a take speaks is told from its words
  (`sideByScript`), never from the order: the script's first speaker always opens.
- `twin.conversation` takes any order (`Talk[]`); with no LEFT:/RIGHT: script it is as before (turns from
  his pauses, left first).
- The format card: one "Your script" box (says how many lines and who talks first, or that LEFT:/RIGHT: are
  missing); when the script cuts to a screen recording, "Add screen recordings" - one goes in each video,
  spread over the pairs (`BankFile.role` 'screen', `batchRun.videoOf` `twin.screen`); his voice plays over it.
- Not verified on an iPhone or on his real takes: tested on his script with made-up word timings.

## Two of you: every left take with every right take, each pair once; takes heard at drop
- His ask (2026-12-04): one script per format; left take A goes with right take A, then right A with
  another left - every pairing once, never the same two again. So `twin.pairTakes` now lists every left
  take with every right take of the same script and place (the pair filmed together first), and the mixer
  makes each pairing in one video only, whatever its headline or song, and stops when all are made
  (`BatchBank.onlyPairs`, `batch.pickBatch`/`combos`; the rights are the format's "products",
  `batchRun.videoOf` takes the picked one). 6 left and 5 right takes make 30 different videos.
- The format's card: "6 left x 5 right = 30 different videos", how many are made and still to make, the
  left and right takes listed; when all are made (or nearly) it says to film more and what each new take
  adds - one more left take makes as many new videos as there are right takes - or a new script as a new
  format. The card's line says "All made - film more takes".
- Slow first video ("it takes a shit load of time"): every video listened to both full takes before
  drawing. Now each take is heard once, in the background, as soon as it is dropped in ("Listening to your
  takes once, so every video is quick to make"), its words kept with the take (`BankFile.captions`, so the
  Cutter server has them too); making a video is then only drawing it.
- Not verified on an iPhone: how long a video takes to draw there (two 4K takes decoded at once).

## Signed out after an update: the login, posting and voices kept twice on the phone
- His report (2026-12-04): signed out again right after deploying. The server refused nothing (no
  `signed-out` answer in its logs since the deploy); both times the phone had just opened a new version,
  and the first time posting and voices went with the login while every campaign and video stayed. So
  iOS emptied the page's small storage (localStorage) and kept its database (IndexedDB).
- Now `keepsake.ts` keeps a copy of those keys (login, phone id, posting, voices, server and engine
  addresses, Trybe, theme) in IndexedDB, and before anything is drawn puts back any the small storage
  lost (`main.tsx` `restoreKept`) - only missing keys, never over what is there; the copy follows each
  change (sign-in/out, page hidden, every 30 s), and is never written before it was read. When it puts
  something back, the phone sends a `check`/`storage-lost` report.
- Not needed this time; next time it happens he stays signed in with posting and voice.

## Two of you: a left and a right always pair, whichever was filmed first
- His report (2026-12-04): one left take and one right take - "Not in a video: no right take filmed after it".
  The pairing only took a right take filmed after the left one; his right take was earlier.
- Now each left take goes with the right take filmed closest to it in time, before or after, closest pairs first
  (`twin.pairTakes`); the same-place check only refuses a really different room (his own body is in the picture,
  on one side or the other, which made two takes of one tripod look further apart than they are). A take left
  alone says plainly why: no right take yet / every right take already has its partner / not the same script or
  place. Takes already in the bank pair up again by these rules as soon as the Batch tab opens.

## What a phone loses comes back from the login: posting, voices, server
- His report (2026-12-04): after being signed out and signing in again his campaigns were there, but posting, his
  keys and his voice had to be set up again. Two causes: the posting function answered "no-profile" when it
  couldn't reach its database (and the phone forgets its posting on "no-profile"), and his voices (and his Cutter
  server's and engine's addresses) lived only on the phone.
- Posting: a hiccup now answers 503 "busy", never "no-profile" (`profileFor`); new action `my-posting` (his login
  only, keys stay sealed) gives a phone its login's posting back - asked by itself whenever it is signed in with
  none (`posting.findMyPosting`, CampaignApp), and before forgetting it on "no-profile".
- Voices, the voice in use, the Cutter server's and engine's addresses: kept with the login (cutter actions
  `setup-save`/`setup-load`, cutter_config `setup:<login>`, every 5 minutes when changed) and put back on a phone
  that has none of them (`setupBackup.ts`) - never over what the phone has, never on the Cutter server itself.
  No keys are in it.
- His voice from before can't come back this time (it was only on the phone); measured once more, it is kept.
- Needs deploying: run ./deploy-server.sh

## Never signed out because the server stumbled
- His report (2026-12-04): "Why did the Cutter just sign me out?" At 04:01:37 the cutter function answered one call
  with "signed-out" (401) while it was struggling (functions booting over and over, Postiz refusing). The login
  check counted any hiccup reaching the database - or any error at all - as "this token is no good", and the phone
  obeys "signed-out" by going to the sign-in page.
- Both functions (`cutter`, `postiz`) now answer "signed-out" only when the token itself is no good (not ours,
  password changed, login paused, phone taken off); when the login couldn't be checked they answer 503 "busy for a
  moment" (`LoginCheckFailed`). And the phone, told "signed-out", asks once more two seconds later (`whoami`) and
  only signs out if told so again - no answer or a good answer keeps him signed in (`cloud.stillSignedOut`).
- Security unchanged: nothing gets through without a valid token; only the reply to a failed check changed.
- Needs deploying: run ./deploy-server.sh

## Two of you: a card that makes sense, and quick to drop takes into
- His report (2026-12-04): choosing left and right was hard to understand and ran off the screen; a "?" showed;
  dropping his takes seemed to do nothing. (His test pair did make its video - "IMG_2453 + IMG_2454", 26.5 s,
  waiting in Posts.)
- Dropping takes is quick now: each is read only for its side (his face across five frames, at twice the size
  before), when it was filmed, a tiny picture of the room and a small picture for the card; a line says
  "Reading 2 of 5 · IMG_2454" with a bar. His words, his script's spelling and the sync are worked out when the
  video is made (CampaignApp twin branch) - it was the listening at the drop that took minutes with nothing shown.
- Never "?": a take whose face wasn't read gets its side from the order he filmed (the other side from the take
  before it - he films left, then right), marked "side guessed" (`twinDrop.withSides`).
- The card: each video as "Video 1" with the left and right takes' pictures side by side; takes not in a video
  each with their picture, why, a Left | Right switch and an x; "Change a take's side" folds the paired ones.
  Everything keeps inside the screen's width. `BatchView.twinBody`/`takeRow`/`setSide`/`removeTake`.

## Pictures with no pop-in, when he wants
- His ask (2026-12-04): "make it so we can deactivate animations when having images i dont want them to pop up
  like that at all times". Two switches, where pictures are put on:
  - The edit screen's toolbar: **Pop-in on / off**, next to Zooms, for that one video - every picture, bank
    picture, logo and pop-up video then simply appears (`day.noPop` -> `PopSettings.still`: the look's
    `logoPop` off in `pipeline.make`, render.ts pop-up videos drawn still; sent to his Cutter server in the order).
  - A batch step's words and pictures screen (and Two of you's): **How they come on: Pop in / No animation**
    (`BatchStep.overlayStill`, `BatchFormat.overlayStill` -> `ReadyOverlay.still` in `stepOverlays.drawOverlay`,
    montageRender and twinRender).
- Pop in stays the default everywhere, so nothing changes until he switches it.

## Beat drop: found by itself, set on the song's wave
- His report (2026-12-04): "the set beat drop function in the batch it is unusable" - play the whole song, tap at
  the right instant (the song stopped at the tap), a clock that jumped a few times a second, no picture of the song.
- Now the drop is found by itself when the picker opens (`beatDrop.findDrop`: where the two seconds after are the
  most louder than the two before, snapped onto the hit) - Hear it, Save. The song is shown as a wave: tap or drag
  on it to put the drop there (snapped onto the nearest hit, then played around it); "The drop is here" while it
  plays no longer stops it; ± nudges stay. Clock and playhead move every frame. `BeatDropPicker.tsx`.

## A batch keeps to the campaign's posting hours
- His ask (2026-12-04): "lets say i put from 11-12 am to post for a certain campaign the batch has to respect it
  too". A campaign whose posting hours he set (Posting -> its hours) now has its batch videos only inside them,
  evenly spread there; a campaign still on the hours every campaign starts with (11:00-18:00) keeps its batch
  around the clock as before (his pick). Hours across midnight work too.
- Everywhere a batch time is chosen or moved: the phone's new days (`posting.batchTimesOn`, `stackTimesOn`), the
  posting function's even spreading (`respread.planRespread` `spanOf`, `respreadBatches`), and the phone's check
  that asks for it (`keepEven.unevenCampaigns`) - so batch videos already scheduled outside his hours, not yet in
  Postiz, are moved inside them by themselves. Shared rule: `window.batchSpan`, `evenTimesIn`.
- Needs deploying: run ./deploy-server.sh

## Two of you: a batch format of him talking to himself
- His ask (2026-12-04): his "two of me" videos - tripod locked, one take standing on the left, one on the right,
  each pausing and reacting while the other talks, overlaid by hand - made by the batch, 60 for December.
- Batch tab -> + Add a format -> **Two of you**. One button, **Drop all your takes**: each take is read once - the
  side he is on (his face across the frame, MediaPipe face landmarker), his words (heard once, kept on the clip so
  his Cutter server has them), which of his pasted scripts it is (captions take its spelling), when it was filmed,
  a tiny picture of the room, and its sync when saved from an app (autoSync). Each left take is paired with the
  right take filmed after it, same script and room; the card lists the pairs ("N pairs -> N videos") and any take
  left alone with why (and a tap to say it is the other side).
- Each video is one pair, each take used once, the left talking first. His turns in each take are found at his long
  pauses, fitted to how long the other side talks in them; the conversation goes left, right, left... with no dead
  air: each side plays its own take, the side about to talk leading straight into its turn, the side that just
  talked playing on (slower when its quiet stretch is short). The two halves join softly where the backgrounds
  match best, the right take's brightness brought to the left's; only the side talking is heard, the song under
  it; captions (phrases never across the two of him), the headline, his own words and pictures over it.
- `twin.ts` (turns, `conversation`, `seamColumn`, `pairTakes`), `twinRender.ts`, `pipeline.makeTwin`, `twinDrop.ts`,
  `batch.ts` kind `twin` (`BatchFormat.scripts/pairs/texts/overlays`, `BankFile.role` left/right, `filmedAt`,
  `script`, `look`, `pictureLag`, `formatBank` twin branch), `batchRun.videoOf` `twin.right`, `CampaignApp` render
  branch, `BatchView.twinBody`. Shared formats share its scripts and texts, never his takes.
- Rendered here in Chrome for Testing (his Cutter server's browser) on stand-in takes: 40 s from two 30 s takes,
  sides alternating, join and captions right. Not yet on a real left/right pair of his, nor on an iPhone.

## Captions no longer go French on English with a French accent
- His report (2026-12-04): Ilyan's captions sometimes came out in French. His reports showed the language check
  calling 5 English clips French while only half sure (French 0.46-0.63), then Whisper writing his English out
  in French ("vous allez probablement goutner sur GTA 6"). Every real French video has scored 0.78-0.99.
- Bug fix in frozen `media/speechLanguage.ts` (`languageFromScores`), the smallest change: French now also needs
  the model to give French at least 0.7 (`FRENCH_AT_LEAST`), besides beating English as before. What can differ:
  a video the model is under 0.7 sure is French is captioned in English - real French videos so far (0.78+)
  stay French. Nothing else about the cut or captions changes.

## Sync checked by itself for a video saved from TikTok
- His ask (2026-12-04): a recording saved from TikTok gets its lips lined up with its voice before it is made;
  one straight from the Camera app never does, so it takes no longer. Told apart by the tags the Camera app writes
  into every video (com.apple.quicktime.make / model); TikTok's saved files carry none. The Cutter's own camera
  (REC ...) is skipped too.
- On the phone the video's row says "Lining your lips up with your voice" for about a minute, then it is made with
  the picture moved when it was clearly off (Fix sync's same measure and rules); on his Cutter server the same
  happens there. Checked once: the result is kept on the video (`day.pictureLag`, 0 = fine), so Edit again doesn't
  check again; Fix sync still measures afresh.
- `autoSync.ts` (`needsSyncCheck`, `autoPictureLag`), `CampaignApp` make step (phase `syncing`), `serverTalk.runMake`,
  `planFor` passes 0 along. A `check`/`lip sync` report says what each check found.

## Fix sync: a video whose voice and lips came out apart, made again in sync
- His report (2026-12-04): two of three videos had his voice off his lips. Measured on his VAZA recording: the
  TikTok-saved original itself has his voice 0.25-0.35 s before his lips (TikTok delays the picture when filming
  with an effect); the Cutter copied it faithfully (within a frame at 19 points). Not a Cutter change.
- **Fix sync** in Posts, beside Edit again, on a post that hasn't gone out - only when he taps it, never on every
  video (his call). The Cutter reads how open his mouth is on each frame of three 8-second stretches of the
  recording (MediaPipe face landmarker, the cut-out's engine; model `public/models/face_landmarker.task`, not
  precached), lines it up with his voice's loudness, and when it is sure and over 70 ms off, makes the video
  again with the picture taken that much later - the cut, captions and sound unchanged - replacing the post.
  In sync already, or his face not seen well enough: says so and leaves the video alone.
- Measured here in Chrome for Testing on his real recording: 0.32 s found; a copy corrected by hand read 0.01 s
  (left alone); made by the Cutter as before 0.31 s, with Fix sync -0.01 s. About a minute to read on a computer.
- `lipSync.ts` (`measureLipSync`, `bestLag`, `isSure`), `render.ts` `pictureLag` (0: exactly as before),
  `pipeline.make` (`plan.pictureLag`), `CampaignApp.fixSync`/`planFor` (`day.pictureLag`, also sent to his Cutter
  server in the plan), `PostsView` `FixSyncButton`. A `check`/`lip sync` report says what each check found.

## A video's row: a quick set-up, and Edit knows if he used it
- His ask (2026-12-04): the opened row was "slop" - joining, videos before/after, the heard words, the file name.
  Now, opened, a video waiting for him shows only **Goes to**, **Headline** with White box / Outline / Snapchat,
  **Music** and **Pictures in this video** (a reaction keeps its clip words; a joined video keeps Split apart).
- Touch any of them there and **Edit** goes straight to the captions page; touch nothing and Edit opens the usual
  questions screen first (campaign, music, pictures). `CampaignApp` `setUp`/`markSetUp`, `JobRow` `SortedDetails`.
- No file names (IMG_1256.mov) on the row or the questions screen: a video is called by its first line
  (`CheckQuestions.titleOf`). Join clips (Videos -> More ways) and the "filmed right before - Join them" hint stay.

## Teleprompter test: the widget opens on the tap
- His test (2026-12-04): Start widget only played the video - "The request is not triggered by user
  activation". The page waited for the video to start before asking for the floating window, and Safari forgets
  the tap across that wait. Now the window is asked for in the same instant as the tap (iPhone's own
  `webkitSetPresentationMode` first, then the standard one), and the button only lights up once the video is
  loaded. If it still can't open, the page says to tap the video's own two-squares button or swipe home while it
  plays (`autopictureinpicture`). `src/prompter/main.ts`, `prompter.html`.

## Videos list: Edit or Auto approve, and only what needs him
- His ask (2026-12-04, option B5 of the designs): a video waiting for him has two buttons, no others. **Edit**
  opens its usual check (where it goes, music, pictures, then captions - `startCheck`, now for a video with no
  talking too). **Auto approve** asks "Are you sure you want to approve this video without editing it?" and
  then approves it as it was heard (`approve`): made, then into Posts like any other, where Edit again still
  works. With several waiting, the top has **Edit N** and **Auto approve N** (asked once for all).
- The list shows only the videos that need him (to check, failed, stopped); the ones being made or done fold
  into one line - "3 being made · 2 done in the background · See ›" - that opens the whole list.
- `JobRow.tsx` (`action`, `.vrow-action.two`), `CampaignApp.tsx` (`needsHimNow`, `background`, `seeAll`),
  `campaign.css`. Nothing about how videos are cut, made or sent changes.

## The teleprompter test, from inside the Cutter
- His ask (2026-12-04): put the teleprompter where it would live, as a demo to try - kept if he likes it, taken out
  if not. More now has **Teleprompter · test**, which opens the test page (`prompter.html`); the page has
  **‹ Back to the Cutter**.

## Zooms on or off in the edit screen
- His ask (2026-12-04): "in the timeline editor ... zooms, I can turn them on or off, because sometimes we don't want
  any zooms".
- The edit screen's toolbar has **Zooms on / Zooms off**, for that one video: off takes away every zoom - the punch
  at the cuts, the push-in at the start, the punch on the brand's name - from its campaign's look and from Settings'
  default effects; everything else (captions, headline, pictures, the logo's pop) stays. It is kept with the video
  and used when it is made (`day.noZooms`, `effects.withoutZooms`, `CampaignApp.effectDefaults`).

## A teleprompter to test: a widget over the Camera app
- His ask (2026-12-03): paste a script, "make a widget", and read it over the iPhone's own Camera app, scrolling at
  the right speed, very well divided. Step one, a test page: **/prompter.html** (no login).
- The script is cut into short lines where he would pause - sentence ends, commas, before "and"/"but"/"so" - never
  across two sentences, never a word or two left alone (`prompter/lines.ts`). Prepare makes it into a real video on
  the phone (a 3-2-1, then the line being said big and bright, the next dimmed below, a bar along the bottom), at the
  speed set; Start widget plays it in a Picture-in-Picture window. A page's own drawing stops when Safari is left -
  a video doesn't, so it keeps scrolling over the Camera app. Pause/play on the window stop and start it; its
  skip buttons, where the phone shows them, go a line back or on (`prompter/main.ts`).
- Not part of the Cutter yet: once it works on his iPhone, the script goes in the Cutter and the speed comes from
  how fast he talks in his videos.

## A variation's clips no longer go silent when their sound is the iPhone's second track
- His friend's variation (2026-12-03, the video sent): sound for 20 s, then nothing at all from 20.6 s to 57.4 s -
  whole clips in the middle silent - then sound again at the end. The clips are 4K iPhone recordings; a newer iPhone
  keeps more than one sound track in such a video (Spatial Audio, which the browser can't decode, before the ordinary
  stereo one), and only the first was ever tried. When it couldn't be decoded, the slow way (the whole 4K file read
  at once) failed too, with nothing said - and the clip played silent.
- Now each clip's sound is the first of its tracks the phone can decode (`clipParts.readableSound`, in `openClip`,
  used by every batch and variation video). A clip with sound the phone can't decode, and the slow way failing, are
  both reported now (check / fallback `clip sound`), so a silent clip is never a mystery again.
- Make the variations again after updating; the ones already made keep their silence.

## A reaction video with no song keeps its clips' own sound, not silence
- His report (2026-12-03): his friend's Trybe videos in Variations came out with no sound at all. A reaction video
  (batch or Variations) mutes its clips' own sound and plays only the format's song - and Variations keep their own
  bank, so with no song added there, every video was silent.
- Now a reaction video with no song keeps each clip's own sound instead (`CampaignApp` `ownSound` -> montageRender
  `voice`/`voiceAll`). With a song, nothing changes: the song alone, as before. Videos already made stay silent -
  make them again.

## Ilyan's "1 video going up" for Vugola, and the server falling over with it
- His report (2026-12-02): Posts said 1 video going up for Vugola, for days, and other things broke at the same
  time. From the server's logs: the posting function ran out of memory ("Memory limit exceeded", 05:43) while his
  Posts screen loaded several video previews at once - each one made the function read whole 8 MB pieces of the
  video into memory - and every crash took the requests running beside it down with it (the 500s at 05:43-05:51,
  his video's own send among them). His phone kept retrying the video and showed only "going up".
- The server now passes a preview's bytes straight through from storage, only the bytes the player asks for,
  never a whole piece in memory (`postiz/rangeStream.ts`, `serveVideo`).
- A video that has failed 3 times now shows on its own on the Posts screen with what went wrong, **Try again** and
  **Stop sending**, instead of hiding in "going up"; it is still tried again by itself. The phone reports it
  (check `send-failing`) so the reason can be seen from here.
- Needs deploying: run ./deploy-server.sh

## A slow zoom-in on him in reaction videos, his pick per format
- His ask (2026-12-02): "for reaction videos ... some slow zoom-ins ... choose to have a slow zoom-in sometimes".
- A reaction format's card, under its clips of him: **Slow zoom-in on you - Off / Sometimes / Every video**.
  Sometimes is about every other video (decided by the video itself, the same each time it is made); Every video is
  all of them. The zoom goes steadily in over the whole reaction, further than the slight push-in before (18% against
  8%), and comes whatever the campaign's effects say. Off keeps him still. Not touched yet: as before, the slight
  push-in that comes with the campaign's push-in effect (`BatchFormat.slowZoom`, `effects.slowZoom`/`slowZoomFor`,
  `montageRender` `slowZoom`).
- Videos already made keep their look; the next ones follow the pick. The Cutter server makes them the same way.

## A new format copies another's steps, never its videos
- His report (2026-12-02): a new format given "Same product as" another, then videos deleted in it - and they were
  gone from the main format too. It was put on the very same steps and clips. He wants the steps only: "the videos
  are going to be new ones I'm going to paste".
- Now **Copy the steps of…** gives the new format its own copy of the other format's product steps - their names,
  words, pictures (copied on the phone), caption scripts and rules - with no videos in them; he drops his own in.
  The main format keeps its steps and videos as they are, whatever he deletes in the new one (`formatCopy.ts`).
- A format already on another's steps (made before this) says so on its card, with **Give it its own steps**: the
  same copy, without the videos; the other format keeps them.

## The edit screen's timeline keeps up, and overlays end exactly where he wants
- His report (2026-11-30): scrolled fast, the clip bar stayed grey under the moving picture; it felt slow. The frames
  on the bar were laid out again only once he stopped for a moment, so a fast scroll ran past them. Now they follow
  his finger half a screen at a time, with a wider margin (`CutsEditor` `scrollChunk`). The bar's pictures are read
  spread over the whole recording first (every 8th, then 4th, 2nd, the rest - `filmstrip.readOrder`), and a tile
  whose picture hasn't come yet shows the nearest one that has, never a grey hole (`frameAt`).
- Split is plain to see: with a clip tapped and the playhead on it, the playhead is a yellow cut line with scissors,
  and the Split button lights up yellow.
- What he taps is outlined thicker: the clip (3 px white with a glow, wider arrows), a bar, and a picture or words
  on the video (a solid white frame instead of the thin dashed one).
- Overlays to the exact moment (his ask the same day: "I can't do these micro adjustments ... it has to be in these
  big chunks"): a bar's length is kept to the hundredth of a second (was the tenth) and can be as short as a tenth
  (was half a second); near the side of the screen the timeline now creeps along instead of racing 16 px a frame,
  so the end he drags stays under his finger. And under what he tapped: **Starts / Ends** with the exact time, a
  frame earlier or later (‹ ›), **Start here** / **End here** at the playhead, and **Whole video**.

## The account he added stays added; the page never moves sideways
- His report (2026-11-29): GoDaddy traderzi2 still showed one account on the Batch tab and in Campaigns. It had been
  saved with two (traderzi2 and mikeylikes_ai) at 16:20 - and at 16:31 a Save from a phone holding the older list
  put it back to one. Put back to both by hand the same day.
- Now a campaign's Posting and the Batch tab's Accounts read the server again when they open, and saving sends the
  accounts the screen started from: the server adds only what he ticked and takes off only what he unticked
  (`postiz/accountsMerge.ts`), so an older copy on a phone can never take an account off again. "Random times for
  every campaign" keeps each campaign's accounts and its most a day the same way.
- The Batch tab's Accounts buttons wrap instead of running off the screen, and no page can be dragged sideways any
  more (`html, body { overflow-x: clip }`).
- Needs deploying: run ./deploy-server.sh

## A batch's accounts on the Batch tab; a saved account never shown as off again
- His report (2026-11-29): he added a second Instagram account in Campaigns, Posting, tapped Save - it showed as off
  again, and the Batch tab still said one account. The server had saved it (GoDaddy traderzi2 posts to traderzi2 and
  mikeylikes_ai, and its videos got the new account at 16:20): the phone kept an older copy of his posting, from a
  read that was asked before the save and answered after it. Now a read asked before a change of his is never kept
  over it (`posting.askProfile`, `remember`).
- The Batch tab's Posting starts with **Accounts**: the accounts the batch posts to, **Change accounts** (every account
  of his, the batch's ticked) and **Added one in Postiz? Look again**. An account of his Postiz that no campaign posts
  to yet shows as new with **Add ... to this batch**. Saving is the campaign's own Posting (the same accounts there),
  and the videos already made get the new account too (`BatchAccounts.tsx`).
- Saving a campaign's Posting no longer drops the brand's Most posts a day (`placeFor` now keeps `mostPerDay`).

## Adding an account to a campaign no longer fails on "the server is busy"
- His report (2026-11-29): Save posting with a new account said "The new account is saved, but the videos already
  made could not be updated: The server is busy for a moment. Trying again by itself" - three times, and nothing
  tried again. Each video already scheduled needed its own request to Postiz, right then; Postiz takes 30 an hour,
  so a campaign with many scheduled ran out of them and the rest failed.
- Now Save posting only marks those videos ("being added" next to the account in Posts), and the server's tick puts
  each into Postiz at the video's own time as Postiz's hour allows (`releaseHeld`, held reason `added`), a batch
  video within the batch's share of the hour. Saving again never adds an account twice. Videos waiting or approved
  get it at once, as before.
- Needs deploying: run ./deploy-server.sh

## A batch's number a day per account, and how often each format comes up
- His ask (2026-11-29): with two Instagram accounts on one batch, 10 a day on one and 1 on the other; and one format
  25% of the time, the others more.
- Batch tab, under Videos a day (2+ accounts): **A different number for each account** shows a - / + per account.
  The batch makes the highest of them a day; an account with fewer gets only that many of them, spread over the day
  (1 of 10 around the middle of the day, 5 of 10 every other one). The same video still goes to every account that
  takes it. **The same number for every account** goes back.
- How: each batch video carries the accounts that take fewer (`each`); when the server puts it in, it keeps only
  the accounts whose share that time of day is (`postiz/batch.takesAt`, the day cut into as many parts as videos).
  The account-and-platform limits in Settings still apply on top.
- Batch tab, under the format cards (2+ formats): **How often each comes up**, a percent per format, 5 at a time.
  They always add up to 100: change one and the others share the rest as they did before. Each card says its
  percent. **Back to automatic** returns to even, then more of the ones that get more views.
- Needs deploying: run ./deploy-server.sh (the posting function sends each account its share).

## Share one format with everyone, picked from Settings
- His ask (2026-11-29): share a single format, not a whole campaign; everyone can look at what he shared in Settings
  at any time, and nothing is added by itself.
- On a format's card on the Batch tab (main login only): **Share with everyone**. It sends that format: its name and
  kind, product steps with their words, pictures and caption scripts, headlines (the batch's when it has none of its
  own), rules, the batch's headline looks and Claude + X, its songs by name, and his product clips - never a clip of
  him. Once shared: **Share again with changes** (replaces it) or **Stop sharing** (off the list; whoever added it
  keeps it).
- Every login: **Settings, Shared formats** lists each one, newest first - "ziad shared this format with you", the
  date, the campaign it came from, its product steps, how many clips come with it - and says what to do: add it to a
  campaign of yours, film your clips following its steps, tap Drop in all videos and each clip is sorted into its
  step. **Add** puts it into that campaign's batch (made if it has none), with its songs from their own music bank;
  "In your ... batch ✓" after.
- The old "Share with students" on a batch (a whole campaign copied onto their phone by itself) is gone; nothing was
  waiting in it.
- Needs deploying: run ./deploy-server.sh (new `format-publish`, `format-unshare`, `formats-shared` actions; the
  old `share-send`, `shares`, `share-done` are gone).
- Demo mode: `campaign.html?demo=1` lists the demo's formats as shared; `&student=1` shows it as a student sees it.

## A shared batch's note says to pick accounts first
- A batch shared with a student only shows on their Batch tab once its campaign posts to an account of theirs. The
  note on their phone now says so: "First pick your accounts for it: More, Campaigns, <name>, Posting. Then open Batch,
  pick <name>, drop in your clips and tap Start."
- Demo mode (`campaign.html?demo=1&shared=1`) hands the demo's Moonbrew batch over as a share once, to see the
  student's side (`src/demo/shares.ts`); nothing of it is in a build.

## A talking head batch's music under his voice as loud as it really is
- His report (2026-11-29): in his GoDaddy Trader Z2 batch, talking head 2's music "very, very low", talking head 1's
  fine. A talking batch video keeps his clips' own sound as it is, and set the song 14 LU under a voice taken to be
  -20 LUFS, whatever it really was. Clips the Cutter cut and cleaned come out near -14: the music sat some 20 LU under
  them and was nearly gone; clips kept as filmed are quieter, so the music under them sounded right.
- Now his voice is measured in the clips that keep their sound in each video (the parts that play), and the song set
  14 LU under that - as quiet against his voice as he asked for (2026-11-08), the same in every format
  (`montageRender.voiceLoudness`). The dip while he talks follows the real voice too. Videos already made keep their
  sound; the next ones get it.

## Every clip of a batch video watched for lag, the whole way
- His report (2026-11-29, after the fix below): "some are still a little laggy". His server and Ilyan's were both on
  the fixed version (e9a4cd0) and no video made since reported a stutter - but that check only watched the first
  1.5 seconds of the first clip. Now every clip of every batch video is watched the whole way: a clip whose frames
  repeat (beyond what its own rate explains) is reported as `check`/`frames`, with its name, which clip of the video it
  is, its size and its frame times - so the next laggy one says exactly where (`montageRender` `played`).

## Trimmed clips no longer judder in batch videos; an "=" before the Claude + X amount
- His report (2026-11-29): clips he had trimmed before putting them in a batch had a horrible frame rate in its
  videos. The clips themselves are steady (30 a second), but their frame times are whole milliseconds - 33, 67,
  100 ms. A batch video takes frames on exact 30-a-second slots (33.3, 66.7 ms...): every third frame landed a hair
  after its slot, so the frame before it showed twice and it never showed - the clip played at 20 a second. His
  phone's checks said so: "15 of its first 46 frames repeat the one before". A frame up to a tenth of a frame late
  now takes its own slot (`montageRender.framesBy`, `FRAME_SLACK`) - in every batch video (montage, green screen,
  split screen). His talking videos are made elsewhere and are not touched.
- His ask: "I need to add an equal before" the amount. Claude + X has a "Before the amount" box ("=", "Made"...) on
  every video before the $ (`BatchFormula.before`); the post's caption doesn't say "=" twice.

## Claude + X moved, resized and reworded; any amount; the exact number of variations
- His ask (2026-11-29), for the batch's Claude + X hook: place it anywhere, higher or lower, change the room between
  things and their size, change the words after the amount - and amounts "really random in between ... like 501,
  487, or 364", not $50 steps.
- On its preview in the Batch tab: drag it anywhere on the screen (it snaps to the middle with a guide line), and
  sliders for Size (all of it), Logos, Text and Space between; "Back to the usual spot and size" undoes it. Every
  video of the batch draws it exactly there (not lowered) - `formulaOverlay` `FormulaFit`/`movedTo`,
  `BatchFormula.place`/`logoScale`/`textScale`/`gap`, montageRender `formula.fit`, passed from `CampaignApp`.
- After the amount: his own words, one per line, each video taking one (`BatchFormula.endings`, `FormulaEndings.tsx`);
  empty, "a day", "/day", "per day", "daily" as before.
- Amounts: any whole dollar in his range (`formulaLine`); taking turns with headlines, 100 different amounts spread
  over the range, none of them round (`formulaAmounts`). The range boxes step by $1.
- "Over 20,000 variations" is gone: the Batch tab says the exact number. The total was always just the lists'
  lengths multiplied; counting the made ones used to list every combination, now each made video is checked on its
  own (`batch.liveCheck`) - no more work for the phone than before.

## Sharing a batch sends only its product clips
- His report (2026-11-29): sharing a batch was sending 50 videos - "I just want them to have product steps and all the
  rules with the name of the format". Two things went that shouldn't: his own clips in a step a talking head shares
  with another format (only steps used by talking heads alone were left out), and every song as a file.
- Now only product clips go: never a clip he talks in, cut or kept raw from a drop-in, captioned or checked by him,
  kept with its recording, or used only by talking heads (`batchShare.isHis`). Every format still goes by its name with
  its steps, words, headlines and rules. Songs go by name: the student's phone takes the same songs from their own
  music bank (they have all of his), beat drops and which formats each is for kept (`songsOfBank`).
- The share card says what it sends before he taps: "your 6 product clips (240 MB)" (`shareSize`).

## A batch clip watched full screen can be closed again
- His report (2026-11-28): on the Batch tab, Show a format's clips and tap one - it opened full screen and there was
  no way out but leaving the Batch tab. The viewer was drawn inside the Batch tab's page, under the tab bar, which
  covered its Close and Take it out buttons. It is now drawn over everything (`ClipViewer` in `FullPage`), with a ✕
  at the top right as well. Checked at phone size: ✕, Take it out and Close all take the tap; Close shuts it.

## Share a batch with students - they only film and drop in clips
Needs deploying: run ./deploy-server.sh (the cutter function's new share actions).

- His ask (2026-11-28): "make it so i can share batches to students, so they only have to film and drop in clips".
  His picks: the setup and his product clips; picked students; a one-time copy.
- Batch tab, at the bottom of a campaign's batch (main login only): **Share with students** -> tick who (or Everyone) ->
  Share. Each of them, the next time they open the Cutter, finds a new campaign with its batch on their Batch tab, and
  a note saying so: the campaign's look and posting rules, its picture bank's pictures, the formats, steps with their
  words, pictures and caption scripts, headlines and looks, songs and beat drops, split screen lines and money, and
  his product clips. Never a clip of him: his reactions, hooks, talking clips (a talking head step keeps its words and
  script, not his clips), copies. None of his progress, and stopped: they drop in their clips, pick their accounts and
  tap Start. His later changes don't reach them.
- The files go through the Cutter's storage (his OK; AGENTS.md rule 4 says so now) under `share/<id>/`, and are taken
  off once every student it went to has them.
- `batchShare.ts`, `ShareBatch.tsx`, `CampaignApp` (brought in on opening), server `cutter/shares.ts` and the share
  actions in `cutter/index.ts` (the owner shares; a student reads only what was shared with their login).

## Holding a finger on the screen no longer selects words
- His ask (2026-11-28): on the iPhone, holding on the app highlighted text to copy. Nothing on the page is selectable
  by holding now, and the copy menu doesn't pop up (`index.css`, both pages); boxes he types in still select, copy
  and paste as before. The Copy buttons (the sign-in link, a post's caption) still copy.

## The Batch clip check: the clip and its captions both in sight
- His friend's report (2026-11-28): checking a batch clip's captions, the captions couldn't be seen - "some things take
  too much space". The clip's box above the video (which clip, Cut/Raw, the script's differences, Sounds like, the
  steps) pushed the video down, and the captions' sheet - always 55% of the screen - covered all of it. Measured at
  iPhone size: the sheet started at 299 px, the video at 349-528 px.
- The captions' sheet now starts just under the video it is the captions of (at least 28% of the screen, at most the
  usual 55%; taller only when he pulls it up) - on every caption check and the edit screen (`CaptionSheet.sheetUnderVideo`).
- The clip's box is shorter: Cut / Raw on the clip's own line, "Not sure" only when there is no "Sounds like" step to
  show instead, the script's differences on one line (tap for all of them), the clip a little smaller (25% of the
  screen). Same size now: the video 300-466 px, the sheet from 472 px.

## The music picker no longer runs off the side of the screen
- His report (2026-11-28): after dropping a video and tapping Captions, the Music picker ran off the side of the phone.
  A field took the width of its longest choice - a long song name with its length and "(too short)" - wider than the
  screen. Fields now never grow past the screen (`.field` one column, `minmax(0, 1fr)`); the picker keeps to its row,
  a long name ends in "…", the play button beside it. (Checked at phone width: it ended 375 px past the screen's edge,
  now inside it.)

## Accounts that take only his own new videos (or a few batch videos a day)
Needs deploying: run ./deploy-server.sh (the postiz function).

- His ask (2026-11-28): "a way to limit certain accounts from posting batches and only post new original content,
  because sometimes YouTube doesn't like when posting more than 2x per day similar content."
- Settings -> Posting -> Pause and daily limits: each platform and account has a second number, **batch** - the most
  batch videos a day. 0: the account gets only his own new videos, never a batch video. 2: two batch videos a day,
  then the day's other batch videos leave it out. Empty: no limit, as before. His own videos are never stopped by it.
- A batch video leaves those accounts out (not held for later - the next batch video is as good) and goes to its
  other accounts; with none left it goes nowhere, saying why. Counted by the profile's time zone's day.
- Server: `limits.ts` `Limit.batch`, `batchCapFor`, `batchRoom`, `batchLeftNote`; `index.ts schedule` (before the
  pause/daily split), `usedForDay(..., batchOnly)`. Phone: `PostingLimits.tsx` (each account's name on its own line
  now, its numbers under it), `posting.Limit.batch`.
- Also fixed: the Pause and daily limits page could crash on opening in a development build (its scroll-to-top
  effect returned a value).

## Ilyan's own login, a copy of the shared one
Needs deploying: run ./deploy-server.sh (the cutter function), before Ilyan opens his link.

- His ask (2026-11-28): he and Ilyan shared one login ("yes") and its campaigns, and couldn't tell whose campaign was
  whose. Ilyan gets his own login, "ilyan", starting as an exact copy so nothing changes for either of them.
- How: the owner makes Ilyan's sign-in link as usual (Settings -> People, login name `ilyan`). When Ilyan opens it and
  picks his password, the cutter function (`startAsCopy`, set up by the `newlogin:ilyan` row in cutter_config) copies
  every campaign and bank picture of the shared login - same ids, so batches, posts and each campaign's posting
  settings still match - and their files; hands over Ilyan's own Postiz profile (the Jake accounts and Ilyan Hamdane:
  its 3,900 posts, accounts, times, analytics go with it); turns on Trial reels and warm-up partner for him; and he
  gets every song, as every new login does. The owner keeps everything; only Ilyan's Postiz profile leaves his login.
- After: on the owner's login, a campaign that posts to none of his own accounts any more is Ilyan's - safe to end or
  delete. Each can delete the other's campaigns from his own login without touching the other's.
- Ilyan's Cutter server (Railway) was connected with the shared login; it now takes his new login when it is the same
  Postiz profile (`server/main.mjs` /connect) - redeploys by itself on push.

## The hook's headline, anywhere he wants it
- His ask (2026-11-28): "make it so we can move the headline however we want in the hook" (instead of turning the
  hook into a product step, which would have lost the rotating headlines and looks, Claude + X, the hook numbers in
  Analytics, the mixing and the talking hooks' checks).
- Every batch format's card (reaction, talking head, green screen, split screen), under its headlines: "Where the
  headline goes" -> Move it. A phone screen with one of its hook clips behind and a headline drawn over it the way the
  videos draw it: drag it anywhere, pinch or slide its size; near the middle it snaps there with a guide line, the dead
  zone shown while dragging. Save: every video of the format puts its own headline exactly there (not lowered). Usual
  spot: back to the campaign's, a little lower, as before. Only the hook's headline moves - step names and his step
  words keep theirs; Claude + X keeps its place.
- `HookPlace.tsx`, `BatchFormat.headlinePlace`, `BatchView.hookPlaceRow`; drawn by montageRender (`headlinePlace`),
  greenScreenRender and splitRender; passed from `CampaignApp` (never for a Trial reel).

## Split screen batches (the soccer reel)
- His friend's ask (2026-11-28), from their reel: half reaction on top, half the product under it, a money sound on the
  goal. A new batch format, **Split screen** (Batch -> + Add a format):
  - **First seconds:** his reaction on top - his own voice kept and turned well up (-10 LUFS) - and a match clip under
    it, with its own sound (the cha-ching is in it). The title over him. On the goal, "+$586.68 US" pops up in tilted
    green over him - a different amount on every video, $500 to $7,000 unless changed on the card.
  - **Then:** him at the computer on top (its sound left out), the product playthrough under him with its own sound
    (typing, clicks). The step lines he types ("Step 1. Find a soccer match", ...) written on the line between the
    halves, each from its moment in the product - spread through it by themselves, set exactly with "Starts here"
    while playing the product.
  - **Music** the whole way, under everything; a song with its beat drop marked has the drop on the goal.
  - **The goal is found by itself** in each match clip: the sharpest jump in its sound (the cha-ching and the crowd).
    Nothing to mark. On his reel it found 1.85 s.
  - **Mixing:** any reaction with any match clip, any computer clip and the product - a clip comes round again in
    other videos, never the same whole video twice (the format's clips mixed as three steps, `batch.combos`).
- Underneath: `splitScreen.ts` (roles `under`/`desk` on `BankFile.role`, `SPLIT_STEPS`, `moneyLine`, `lineAt`,
  `linesFrom`, `goalIn`), `batch.formatBank` (kind `split`), `BatchFormat.lines`/`money`, `batchRun.videoOf`
  (`BatchVideo.split`), `MontageParts.bank.split`, `splitRender.ts` (sound mixed once, then frames: bottom clips drive,
  top clips read alongside), `pipeline.makeSplit`, `CampaignApp` (its branch before green screen), the card
  `BatchView.splitBody` + `SplitLines.tsx`. Made on the phone or on the Cutter server the same way (no server change).
- Checked: a real render in Chrome for Testing from clips cut out of the reel (1080x1920, 11.3 s, the goal found at
  1.85 s, the amount, title and step lines where they belong); not yet on an iPhone.

## Time zones, the music behind the captions, and editor pictures kept in the campaign
Needs deploying: run ./deploy-server.sh (the postiz function's new `save-timezone`).

- **Time zones** (his ask, 2026-11-28: "some people could be in other countries ... make it so the current posting
  hours are really specified to the time zone"). Every login's posting times are in one time zone, set from its phone
  when it first connected - and never shown. Settings -> Posting now says it ("Every posting time is Toronto time
  (UTC-5, now 3:42 PM)"), with Change (any zone) and, when the phone is on another clock, "Use <its zone> time" in one
  tap. Never changed by itself: two people on one Postiz in two countries would keep moving each other's times. A
  campaign's Posting says the zone next to "Your times". Videos already scheduled keep their moment; the next ones are
  timed in the new zone. `TimeZoneCard.tsx`, `posting.saveTimezone`/`phoneZone`, server `saveTimezone`.
- **Music spilling into the captions** (his report): the captions sheet is see-through so the video shows behind it,
  but the edit screen's timeline under it - the sound and music bars, Add sound, the headline bar - showed through as
  well. While the sheet is up the timeline is hidden (`CaptionSheet` sets `caption-sheet-up`); only the video shows.
- **A picture from the phone in the edit screen** (his ask): kept in the campaign's own picture bank the moment it is
  put on - in the Overlay list to put on again straight away - and a name box right there ("Name it and it pops up
  when you say it"; Later leaves it for More -> Bank's "Name these"). `CutsEditor` `onPhonePicture`/`onNamePicture`,
  `CampaignApp.keepPhonePicture`/`namePicture`.

## Trybe videos backed up on his server
- His ask (2026-11-27): "back up Trybe videos to the server too".
- With his Cutter server connected (Settings -> Server), every Trybe video goes up to it by itself once made, and again
  after each new edit: the finished video, its recording until he marks it approved, and its row (words heard, his
  edits) so it can be edited again from a phone that lost it. The Trybe tab says "on your server ✓" per video, or
  how many haven't gone up yet (tried again each time Trybe opens).
- Approved: the server lets go of the recording, keeps the video. Delete: gone from the phone and the server.
- A video on the server but not on this phone (phone wiped, or another phone) is listed under "On your server, not on
  this phone" with "Bring back to this phone" (video, recording and edits back, Edit again works) or Delete.
- Underneath: `tribeBackup.ts` (`backUp`, `backUpAll`, `serverOnly`, `bringBack`), `serverLink.sendBlob`/`serverFiles`,
  store `tribeRow`/`markTribeBackedUp`/`loadRecording`/`restoreTribe`, `StoredJob.tribe.backedUp`. Server: files named
  `tribe-...` are kept exactly as sent (not re-encoded), never swept, and `DELETE /files/:id` takes away these only.
- Only to his own server (rule 4). Server redeploys by itself on Railway from the push; no Supabase deploy needed.
- Recordings take room on the server's 5 GB disk until approved; when it is full the tab says so.

## His new songs go to every student by themselves
- His ask (2026-11-27): after his 21 songs were added to every student's music bank (by hand on the server, the same
  day: added to theirs, nothing replaced), "make new songs go to every student automatically".
- A song he adds to his music bank is added to every other login's too, unless they already have the same song
  (same file or same recording) - added to theirs, never replacing (`cutter/songs.shareRows`, `songsBySpace`,
  `index.ts shareWithStudents` in `addSong`). A student opening their sign-in link starts with all his songs
  (`acceptInvite`). A student taking one of his songs out keeps it out; his renaming or removing a song changes
  only his own bank. Tests in `songs.test.ts`.
- Needs deploying: run ./deploy-server.sh

## Campaign pictures have a name and pop up when said; phone pictures kept and waiting for a name
- His ask (2026-11-27): a name on each picture in a campaign's picture bank - "It pops up whenever I say the word" -
  keeping the shared bank too; and a picture added from the phone in the edit screen "also add it to the picture
  bank ... not going to ask me yet to name it, but ... tell me 'add in a name to this ... or add it to a
  campaign'".
- Campaign page, Picture bank: each picture has its name box (one or more words), its spot and Remove. Named, it
  comes up on that campaign's videos when he says it - always, whether or not the angle uses the shared bank - and
  never on another campaign's (`look.videoLook` `bankPictures`, `skipPictures.picturesHeard`).
- A picture from his phone put on a video in the edit screen is kept, unnamed, when he keeps the edit: in that
  campaign's bank (General's videos: the shared bank). Nothing is asked then.
- More -> Bank: "Name these" on top - every picture still without a name, from any bank, each with its name box and
  "Every campaign" / "<campaign>'s own" to move it. A dot on More and "N pictures need a name" on the Bank row until
  they all have one. The shared list below shows the shared bank's named pictures.
- Underneath: `BankView` (`BankRow` exported, `campaigns`), `CampaignsView.CampaignPictures`, `campaignBank.ts`
  (shared bank when no campaign), `MoreView` `unnamedPictures`; tests `campaignBank.test.ts`.

## Trybe, with a y
- His correction (2026-11-27): it is spelled Trybe. Every word he sees says Trybe - the tab, Settings, the campaign,
  its page; a campaign already made as "Tribe" is renamed by itself. The code keeps `tribe` (ids, saved data).

## Each campaign its own picture bank, first in the edit screen
- His ask (2026-11-26): "go into campaigns and click on a campaign. We're going to have a sort of picture bank for
  that campaign ... all the pictures that we've used for that campaign ... or ... for future videos ... in the
  timeline editor editing a video for that exact campaign ... that as a priority: the first thing we see".
- Campaigns -> a campaign -> Picture bank: its own pictures, + Add pictures (several at once, brought down to video
  size, each picture once), ✕ to take one out. Synced to the other phone with the shared bank.
- A picture from his phone put on one of the campaign's videos lands in its bank by itself when he keeps the edit
  (not for General). Pictures used before today aren't added back.
- Edit screen, Overlay, on that campaign's video: "This campaign's pictures" at the top, then a photo from the
  phone, then the shared picture bank. Other campaigns' pictures don't show; the shared Bank tab shows only the
  shared ones. Campaign pictures have no words, so they never come up on a video by themselves.
- Underneath: `BankPicture.campaignId`, `campaignBank.ts` (`picturesOf`, `sharedPictures`, `addToCampaignBank`),
  `CampaignsView` `CampaignPictures`, `CampaignApp` `editorBank`/`bankPhonePictures`, `CutsEditor` picker.

## Tribe: its own purple campaign and tab, videos kept until Tribe approves them
- His ask (2026-11-26): an hour of Tribe videos every day; "a section inside of the cutter as if it was a campaign
  ... Make it purple ... save that video indefinitely ... Tribe asks for revisions ... still have that original
  video file ... edit again anytime (or just save again anytime until I say that it's fine and the video has been
  approved) ... only if you turn that on in the settings ... the Tribe icon at the bottom too".
- Settings, Tribe: on, a purple Tribe campaign appears (one for the whole login, id `tribe`) and a Tribe tab beside
  Batch. Add videos as usual and pick Tribe in "Goes to": cut and captioned like any of his videos, never posted.
- Tribe tab: Waiting on Tribe - each video with its still and length; tap to watch, Save (share sheet), Edit again
  (back to Videos with the edit screen open, from the original recording; made again it comes back as "edit 2"),
  Approved ✓ (its recording leaves the phone to free space; the finished video stays, folded under "Show approved",
  with Not approved and Delete).
- Kept on the phone for good while waiting: the recording is never cleared by the 2-hour edit window
  (`store.stillKept`, `expireMade`, `holdTribe`, `approveTribe`), and turning Tribe on asks Safari to keep the
  Cutter's storage (`navigator.storage.persist`). Not yet on the Cutter server: a phone that is wiped loses them.
- Tribe stays out of Batch and Variations. Checked in the demo (Chrome for Testing): made into Tribe in 6 s, Edit
  again, edit 2 back in Tribe, Approved.
- Underneath: `tribe.ts`, `TribeView.tsx`, `Campaign.tribe`, `StoredJob.tribe`, `CampaignApp` (`holdTribeVideo`,
  `editTribe`), `TabBar` `tribe`, `SettingsView` `onTribe`, `icons.TribeIcon`.

## The same video never sent twice; captions at any height, the dead zone only a guide
- His report (2026-11-25): "sometimes my videos post twice on the same account". Read in cutter_posts: the same
  finished video (to the byte) went to the same accounts twice under two send keys - Webild (Nov 13 and 15),
  RestORTrain (two minutes apart, Nov 10), Pumpfun (Nov 21: once by hand, once as the Cutter's own). A video saved
  and picked again reads as other bytes on the phone, so the phone's duplicate check let it through. The server now
  turns down a video whose exact size matches one of the same campaign sent in the last 14 days (not turned down
  itself): it shows in Posts as "Not sent again: this exact video already went out for this campaign (date)".
  A video made again (Edit again, music added) is a new version and goes (`postiz/index.ts` `sameVideo`).
  Batch videos are different files (each its own headline or song) and are not touched; a batch making 2-4 a day
  posts 2-4 a day on its accounts, as set.
- His ask: "the dead zone ... make it a suggestion. Don't actually enforce it", and captions "under my face, not
  covering my face ever ... set the height how we want".
  - Captions go at any height on the frame (`captions.CAPTION_SPOT` 0.08-0.9, Bottom back at 0.8).
  - Edit screen and caption check: a "Captions ↕" grip on the video's right edge - drag it up or down, the captions
    follow live, the striped dead zone shows as a guide while dragging. Let go: that video's captions sit there and
    the next videos start there too (`CutsEditor captionGrip`, `EditScreen`, `defaultCaptionPosition` keeps a
    height). Top/Middle/Usual/Bottom stay as quick picks.
  - Headlines, pictures and step pictures he places by hand stay where he puts them - only kept on the frame
    (`overlay.keepOnFrame`); what the Cutter places by itself still keeps clear of the dead zone.
- Needs deploying: run ./deploy-server.sh

## To approve: "Tomorrow" or the date; Join clips and Timeline editor on their own
- His ask (2026-11-24): a video to approve today shows only its time; tomorrow's "Tomorrow · 10:27 AM"; later ones
  their date, "November 28th · 10:27 AM" (`PostsView.dayAndTime`).
- Join clips and Timeline editor open on a page of their own: only "Add the videos, in order" and Join (or Open
  in the timeline editor) - no videos to approve, tracker or campaigns around them (`CampaignApp` `picking`).

## Videos tab: Join clips and a raw Timeline editor
- His ask (2026-11-24): "You can remove reaction videos ... I just want 'Join clips together' or 'timeline editor'"
  - Join clips: "just add the videos in order ... I click join ... those clips are joined, and then they're on the
  main page ... Then it does a summary with Claude of the name of it, the headline"; Timeline editor: "it should
  just open the timeline editor without any edits, any cuts, any captions, or any verifications ... I don't need
  to post it".
- Under "More ways to make one": Join clips and Timeline editor. Reaction video is gone from Videos (reactions are
  made in batches; a video with no talking added with Add videos is still kept whole as a reaction).
- Join clips: add the videos, in order (↑ ↓ ✕), tap Join - put together, then cut, captioned and given its
  headline by Claude like any video, on the list to approve. Nothing else to choose.
- Timeline editor: add the videos in order, tap Open - put together if several, then opened in the editor as
  filmed: not listened to, nothing cut, no captions, no questions first. Made with none of the campaign's look
  (only what he puts on by hand), kept on the phone, not posted. Checked here: two clips (20 s) joined and open in
  the editor 7 s after the tap; one clip opens at once (`rawEdit.ts` `rawDay`, `Job.raw`, `startCheck`).
- The old "Then it: Post it / Cut the silences / Just keep it" choice is gone (`JoinPicker` `kind`).

## Campaigns newest first; "Still posting for it?"
- His asks (2026-11-24): "make sure that campaign names are sorted into which one was the most recently made" and,
  sharing one Postiz with Ilyan, "if none of us have posted in one campaign in a long time, alert it ... 'Hey, are
  you still posting for this campaign? You could free your Postiz account ... delete the campaign'".
- Every list of campaigns is newest made first (General last). A new campaign keeps when it was made
  (`Campaign.createdAt`); one from before stands in with its first video's date, read by the server
  (`insights.campaignDates`, `campaignDatesFor`), else when it was last changed (`campaignOrder.newestFirst`).
- Videos tab: a campaign posting to accounts with nothing out or set to go for 14 days (by anyone on the shared
  Postiz) shows "Still posting for X? Nothing has gone out for it in N days..." - "End or delete it" opens the
  campaign (Stop or end this campaign), "Still posting" hides it for 30 days (`campaignOrder.staleCampaigns`,
  `StillPosting.tsx`).
- Needs deploying: run ./deploy-server.sh

## UGC Roadmap's look, written down
- His ask (2026-11-24): remember the styling for everything related to UGC Roadmap - the look of his
  sales-call deck. `docs/UGC_ROADMAP_STYLE.md` has its colours, type and pieces; `docs/ugc-roadmap/` the
  template (the students' Railway guide) and the deck's own backgrounds and logo; `CLAUDE.md` points every
  session at it. Nothing in the app changes.

## Formats off the More screen; Variations its own screen
- His ask (2026-11-24): "You can remove the formats section. We don't really use this. You need to fix the UI for
  the variation section. It looks a little too similar to the badge section, and it's kind of complicated to use."
- More no longer lists Formats (`MoreView`); its videos already made or scheduled are untouched.
- Variations: its own teal colour, three plain steps on top, and numbered sections - 1 Hooks & bodies, 2 Headline
  look, 3 Headlines, 4 Music, 5 Make them. Each card reads "3 hooks × 2 bodies · 6 variations" instead of the
  batch's clip counts; no posting, bank size or batch wording (`BatchView` `vary`, `VariationsPanel`).

## Analytics asks to stop using what doesn't work
- His ask (2026-11-24): "after a certain amount of time, it asks me to only use certain songs or only use certain
  headlines because some really don't work".
- In each batch campaign's What works: once a headline, song or headline look has been in at least 6 videos with
  their views read and still sits under three quarters of the campaign's views a video (marked Worst), a card asks
  "Stop using what doesn't work?" with each one and its numbers. "Stop using these" takes them out of the batch -
  its headlines (and each format's own), its songs, its looks - so no new video uses them; videos already made
  still go. "Keep them" hides that list (asked again only when the list changes). Never the last of a kind.
- Underneath: `dropWorst.ts` (`worstToDrop`, `withoutWorst`; tests), `WhatWorks.DropWorst`, `AnalyticsView.dropWorst`.

## The day on videos to approve; every account linked; batches of 10+ a day go without approval
- To approve: each video says its day with its time - "Saturday, November 28 · 10:27 AM" ("Today, ..." today)
  (`PostsView.dayAndTime`). His ask, 2026-11-24.
- Links on a post that went out (or failed): an account Postiz gave no link for - YouTube most often - gets a link
  to its own page (YouTube `@handle/shorts`, TikTok, Instagram, Facebook), "(its page)" (`posting.postLinks`,
  `accountPage`). His ask: "I would still like to click on the YouTube link ... even if it didn't go out".
- Batches making 10 or more videos a day go out without his approval; under 10 a day still wait in To approve (his
  ask: "I only want to approve batches that are less than 10 videos per day"). The phone sends each batch video's
  day count (`JobBatch.perDay`, `batchRun.videoOf`), the server lets it go (`batch.NO_APPROVAL_FROM`,
  `approvalFor` `manyADay`). Trial reels keep their own rule. Videos already waiting stay waiting.
- Needs deploying: run ./deploy-server.sh

## Quiet stretches no longer held in by words that were never said; talking videos with a loop in them stay talking
- His words (2026-11-24): "please fix this, sometimes i am left with cutting a silent part myself, which defeats the
  whole point of the cutter" and "fix the heardLoops". Both change the frozen cut, at his ask.
- Silent parts: the Cutter never cuts a heard word, and puts back a stretch the pauses took a word out of. The speech
  model sometimes writes a word into a pause (a made-up "you", or a rough time landing in the quiet), and that put the
  quiet back. Now a heard word whose start rises less than 8 dB over the room's own sound (the quietest tenth of the
  video) holds nothing in - not for the word protection, not for keeping word ends (`plan.soundedWords`, used in
  `planCampaignCut` before `noiseCandidates` and `keepWordEnds`). What can cut differently: a quiet stretch that a
  word with no sound under it used to bring back is now cut. A real word, however soft, rises well over the room
  and is kept as before. Report `check` / `silent words` lists each one left out.
- heardLoops: a video where one phrase looped for most of what was heard was taken as "no talking" and kept whole
  with no captions - even with 172 real words around the loop (his report: a talking video detected as no speech and
  approved unseen). Now nothing is kept only when fewer than 15 real words are left once the repeats go
  (`heardLoops.FEW_LEFT`); otherwise only the repeats go and it is cut and captioned as a talking video.

## "Change the format now": told the moment a video gets under 1k
- His ask (2026-11-23): "whenever we post something for campaigns that we select, if we get under 1k views, notify
  us, saying, 'Hey, your account got under 1k views. Change the format now.' Try to really force the fact that we
  have to change the format".
- Analytics, "Under-1k alarm": tap the campaigns to watch. From then on, each of their videos is judged when its
  views are first read, a day after it went out (the reading already made for Analytics, nothing extra from
  Postiz's allowance). Under 1,000 on an account: a notification ("Change the format now - @account: its Lovable
  video got 640 views on TikTok - under 1k. Post a different format next."), tapping it opens Analytics.
- Until he acts, it stays in his face: a red card on top of Analytics (each account, its views, the video's
  campaign, day and headline) and a red line on top of the Videos tab, and a dot on the Analytics tab. "I changed
  it" (or "I changed all of them") takes it away. It goes by itself when a newer video on that account gets 1k, or
  the same video catches up by its 3-day reading.
- Judged per account (a video on 3 accounts can set off 1 of them), once per video, only videos posted after the
  campaign was turned on; one notification for all the accounts found at once.
- Underneath: server `postiz/lowViews.ts` (`nextAlarms`, `changedFormat`, `alarmNote`; tests), `watchFormats` on
  every tick, kept in `cutter_config` `lowviews:<profile>`, the watched campaigns in the profile's
  `settings.formatAlarm` (campaign -> when turned on); actions `format-alarm`, `format-changed`; `insights` returns
  `formatAlarms`. Phone `FormatAlarm.tsx`. No new table, no migration.
- Needs deploying: run ./deploy-server.sh

## His voice on his lips at every cut; the sound's decoder picks up again
- His report (2026-11-23): "when there are too many cuts, too many captions, and it's a pretty long video ... it
  desyncs our voice with the video".
- Measured on a real render (Chrome for Testing, 90 s, 58 cuts, a flash and a beep together every half second):
  the sound never slides further and further off - it is lined up again at every cut - but at each cut the picture
  was lined up on its first frame, which can start up to a frame before or after the cut. So at every cut his voice
  landed a different amount off his lips: -6 to +32 ms, slowed-down parts about +40 ms. Now each part's picture
  starts exactly where its sound does (`render.ts`: `videoShift = cursor - start`, a frame already up at the cut
  shows from it): every cut the same, 20-32 ms, slowed and sped-up parts too.
- That 20-32 ms left is the same on every cut and every part: the computer's AAC encoder (the Cutter server's and
  the demo's) adds its warm-up at the front with nothing telling players to skip it. Not changed - what the
  iPhone's own encoder does could not be measured here.
- The sound's decoder giving up partway (a long, heavy video on an iPhone) failed the whole video; now a fresh one
  carries on from the last sound taken, as the picture's already did - checked with the decoder made to fail
  mid-render: the same video, 0 ms different.
- New report `check` / `sound short`: a part whose picture ran more than 0.25 s past its sound (some of his voice
  never came), with where and how many decoder restarts - so a phone's video that comes out off can be found.
- What could change in a video: at each cut the picture now starts up to one frame earlier or later than before;
  the captions, pictures and zooms timed in it move with it (by the same under-a-frame). How the Cutter cuts and
  what it keeps is not touched.
- Not changed: a quiet stretch sometimes left in (see the reply) is the Cutter's cut itself - waiting for his OK.

## Batch videos switch on the song's beat drop
- His ask (2026-11-23): "when you create a batch, you can just look at the song, and you select the point where it's
  like, 'This is the beat drop.' ... the reaction video cuts exactly at the same time as the beat drop ... not make
  it automatic, but ... for some batches". His picks: a reaction is never cut short; per batch.
- Batch tab, Music: each song has "Set beat drop". The song plays; tap the big button on the drop; the tap is moved
  onto the hit in the sound (a finger is a little late - the biggest jump in loudness within 0.35 s before to 0.12 s
  after the tap); nudge ±0.02 / ±0.1 s; Hear it plays 3 s before to 2 s after; Save. The song then shows its drop.
- Each format: "Switch on the beat drop". On, every video of it starts its song early by as long as its first clip
  (the reaction, or his hook) plays, so the drop lands exactly as it switches to the product. A song with no drop
  marked starts at its beginning as before; a reaction longer than the song before its drop starts the song at its
  beginning (the drop a little after the switch). A talking hook kept as filmed (music from the first step): the song
  starts on the drop.
- Underneath: `BatchBank.beatDrops` (song file id -> seconds), `BatchFormat.syncDrop`, `beatDrop.ts` (`songStart`,
  `dropFor`, `snapToHit`, `loudness`), `BeatDropPicker.tsx`, montageRender `beatDrop`, `sounds.prepareMusic(..., from)`
  (reads the song from that point; checked in Chrome for Testing: 0 ms off). On the Cutter server too, with the bank.

## The dead zone: nothing the Cutter draws goes where TikTok or Reels cover the video
- His ask (2026-11-23): "respect the dead zone for content ... never put the caption ... way too much at the bottom
  where there is the caption. Way too high, too. Same thing for the hook text ... Even the overlays cannot go too
  much on the sides ... Do your research on the aspect ratio of it."
- The zone, from TikTok's and Instagram Reels' safe-zone guides for 1080x1920, the stricter at each edge: top 13%
  (Reels' tabs ~220-250 px), bottom 25% (TikTok's caption, name and sound ~450-480 px), the right-hand button column
  13% from 40% of the height down, a 6% strip on the left (`overlay.TIKTOK_ZONES`, `safeArea`, `keepSafe`).
- Kept out of it, in the preview and the video alike: headlines and his own words wherever dragged (`layoutHeadline`),
  pictures and videos on a spot or dragged (`layoutLogo`, side-by-side rows `rowOf` - right-hand spots clear of the
  button column, so they sit a little further in than last week's), a batch step's pictures (`stepOverlays.overlayBox`)
  and words, a batch's lowered headline (`montageRender.lowered`, now also lifted out of the bottom), Trial reel words
  (top 16%). Captions: Bottom moved up from 80% to 69% of the height; a dragged caption between 20% and 69%
  (`captions.CAPTION_SPOT`).
- Shown while moving something in the edit screen and on a batch step's screen, and always on Captions height:
  striped red where nothing can go, with what covers it (`DeadZone.tsx`).
- Videos already made are as they were; the next ones keep out of the zone.

## The voice test isn't asked for again and again
- His report (2026-11-23): "Some accounts have to re-do the mic test every time I add an update, Stef told me he has
  to re-do it".
- What it was: nothing is lost on an update - Stefan's voice is kept (his reports say "voice none matching this mic",
  not "not set up"). The Videos tab asked to "Add a voice" after 2 videos in a row that sounded unlike every voice;
  his videos never match his voice, so redoing the test changed nothing and it asked again two videos later.
- Now it never asks again within 14 days of a voice being set up (`VoiceSetup.voiceReminder`,
  `ASK_AGAIN_AFTER_MS`); Settings -> Your voice is always there to add one.
- To see why his videos don't match: a video that sounds like none of his voices sends a `check` / `voice unlike`
  report - its voice and room levels next to each voice's, and which test failed (`voiceProfile.pickProfile`
  `reportUnlike`). It only reports: which voice a video is cut with is unchanged, and so is the cut.

## Save many videos waiting for approval at once
- His ask (2026-11-22): "a way to save all videos that are up for approval at the same time ... 16 posts for one
  campaign ... Or I can just click Select ... select all the videos I want to save, and then save them all".
- Posts, To approve: a Save button beside Approve all. Every video waiting is ticked (the campaign picked at the top
  of Posts, or all of them; "All N" and each campaign tick or untick at once); untick any, then Save. The iPhone's
  share sheet only opens straight from a tap with the videos already in memory, so they come 8 at a time: a tap
  reads them in ("Getting video 3 of 8"), a tap hands them to the share sheet (Save 8 Videos), then the next 8. On a
  computer they download. Nothing is approved or changed - they stay waiting.
- Underneath: `SavePicker.tsx` (the phone's own copy, else Postiz's), shown from `PostsView`; tests in
  `savePicker.test.tsx`.

## Each batch format can have its own headlines
- His ask (2026-11-21): "The headlines are shared across these two formats, and that's not good ... headline for
  format number two and headline for format number one, so I can write my own headlines for format one and ... for
  format number two, so that it's all separated and not mixed up together."
- Batch tab, a format's card, under "Headline on top": "Its own headlines", one a line. With some there, only that
  format's videos use them, one per video in turn; empty, the format uses the batch's headlines as before (now titled
  "Headlines for every format" when there are several formats). "No headline" still means none.
- Underneath: `BatchFormat.headlines`, used by `batch.formatBank` (so the mixing, the counts of different videos, the
  Cutter server and Variations all follow it); their emoji drawn for the server too (`emojiSprites`). Tested: two
  formats with their own headlines and one with the shared ones - no headline crosses over.

## Security check: 4 holes closed
- His ask (2026-11-18): check the Cutter against 20 known ways strangers break into apps. Most don't apply (no SAML,
  GraphQL, Redis, websockets, XML, 2FA, email sending or JWT login) or were already handled (passwords hashed with
  PBKDF2; HMAC-signed tokens checked in constant time; the same answer for every wrong login; invite links random,
  single-use, atomic; every `cutter_*` table RLS on with no policies and no public grants, no views, private storage;
  sealed keys AES-GCM; the Cutter server's every route behind a login, its file ids cleaned, its app port on
  127.0.0.1 only).
- Fixed: the 5-wrong-passwords lock could be slipped past by sending many guesses at once - each read the count
  before any wrote it, so a burst counted as one. Every guess now takes its turn first with a compare-and-set on the
  login's row, before the password is looked at; a right one clears the count (`cutter/index.ts` `takeAttempt`).
- Fixed: reports from signed-out phones were limited per address, taken from a header the sender can fake; there is
  now also a cap for all of them together (60 a minute per instance).
- Fixed: the scheduler's secret is compared in constant time (`postiz/index.ts` `sameText`).
- Fixed: ids from the phone used as object keys can't be `__proto__` / `constructor` / `prototype` (postiz
  `plainKey`, server `safeId`).
- Needs deploying: run ./deploy-server.sh (the Cutter server updates by itself from the push).

## Enter makes a new line in the headline
- His ask (2026-11-18): "whenever we enter the headline ourselves ... we can press Enter on it so we can do our line
  breaks ourselves. We type what we want to type, then we press Enter. It does a line break."
- Every box where he types a headline or words on the video is now a box where Enter starts a new line, growing a line
  at a time (`LinesInput.tsx`): the video's headline on its row and in its check, the caption check's headline, Text in
  the edit screen (Enter used to close the keyboard there; Done does), a reaction's words on its later clips, the
  headline for videos added together, Clips' first-clip headline, a batch video's Edit, warm-ups' headlines and a
  Trial talking clip's own headline. The campaign's headline box already took Enter.
- The video keeps his line breaks exactly where he put them (overlay.wrapText already did); a line too wide for the
  screen still wraps by itself.

## Variations of a video (More -> Variations)
- His ask (2026-11-17): "a brand asked me for 9 different hooks and 2 different bodies ... put all the hooks with each
  body ... with the batch it instantly schedules them on Postiz ... it's probably going to mix and match ... What I
  want is just a section where it doesn't even go through Postiz. It's just local where I can make all the videos and
  review them inside the cutter, inside a grid ... save them all at once on my phone ... with non-talking posts and
  talking posts ... the same customization."
- More -> Variations: the Batch tab's screen, with every one of its settings (formats - reaction, talking head, green
  screen - their hooks, product steps, Cut/Raw, speed, captions and caption scripts, step words and pictures one after
  another, headlines, looks, music) on a set of its own per campaign, apart from the campaign's batch. No accounts,
  posting, Start, days or status there.
- "Your variations" says what it makes per format ("9 hooks × 2 bodies = 18 videos") and Make all makes each hook once
  with each body - nothing at random, never twice; a body is one clip of each product step (every combination of
  them), or one product showcase. Make again later makes only the ones not made yet (e.g. after adding a hook).
- Made videos stay on the phone in a grid (numbered, length shown); tap one to watch it full screen, ‹ › to the next,
  Save to my phone or Delete; "Save all N to my phone" opens the share sheet with all of them; Delete all. Nothing goes
  to Postiz, Posts or the tracker, and the batch's own counts never see them.
- Checked in demo mode in Chrome for Testing: FitPocket's 3 reactions × 2 products made 6 real videos, shown in the
  grid and played with the arrows. The demo has that set for the guide.

## Trial reels: no copy twice, and every copy more different
- His ask (2026-11-17): "I don't want the same copy to be done twice. If the text area was already placed at a certain
  place with the exact same sound and the exact same length, then don't post it again because Meta flags me ... Don't
  change anything about the opacities ... Maybe change the length. Maybe, per video, make one micro cut in the middle
  ... change the text height ... the font. Keep a TikTok, but maybe make an Instagram-type font."
- Never twice: every copy has a key - the source, its words, where they are, its sound, and its length (seconds off
  the end, speed, micro cut). A copy whose key was made before is picked again (up to 30 times), then made 0.1 s
  shorter until it is new. Kept with the batch (`made`), so it holds across top-ups (`trialLoop.copyKey`).
- More lengths: whole 40% of the time (was 65%), else 0.3, 0.5, 0.8, 1, 1.2 or 1.5 s shorter (`TRIMS`).
- A micro cut on about two copies in three: 0.2 to 0.45 s taken out between a third and two thirds in; never on a
  talking clip (his words would be cut) (`cutFor`, montageRender `cutOut`, clipParts `writeWhole` `skip`).
- The headline a touch higher or lower (up to 2% of the height) and 94-106% of its size on every copy, on top of the
  places it already moves between (`nudgeFor`).
- About two copies in five have the headline in an Instagram-looking font (Inter, SIL Open Font License, shipped with
  the app like TikTok Sans: `fonts/Inter-*.woff2`, `headlineFont.INSTAGRAM_FAMILY`, `Headline.font`); the rest keep
  TikTok Sans. Same look (box or outline) and colours.
- Brightness, tint, see-through-ness: unchanged.

## A product step's pictures one after another, at the split he sets
- His ask (2026-11-16): "there is one product step, and I want two images in it, but ... I don't want them to overlap
  ... the first image pops up at 0% to 50% of the video, and the last one pops up at 50%, and I can choose the ratio".
- Batch tab, a product step's words/pictures screen: with two or more pictures or videos on it, a new choice
  "Pictures and videos": All at once (as before, the default - running batches unchanged) or One after another. One
  after another splits the step evenly to start (2: 0-50% / 50-100%); a slider per hand-over moves it ("1 until 50%,
  then 2"), with a bar showing each one's share. The phone screen there shows each only in its share while the clip
  plays. Each pops in as its share starts and out as it ends; a video plays from its share's start.
- Underneath: `BatchStep.overlayTurns`, `stepOverlays.overlayWindows`/`evenTurns`, `ReadyOverlay.window`, drawn in
  `montageRender` only inside its share; `StepTexts.OverlayTurns`. Batches made on the Cutter server take it with the
  steps.

## The edit screen shows every picture the video will have; Check never approves a video unseen
- His report (2026-11-16): "I put in my own overlays, and there were also overlays from previous videos ... what I'm
  seeing when I approve the video is pictures that I've never put in myself ... The preview from the timeline editor
  is not real."
- What it was: the pictures that come up by themselves - the campaign's pictures on their words, the picture bank's,
  the bank videos - were never on the edit screen's timeline, but were still drawn into the finished video over his
  own. And the Cutter server read its own copy of the picture bank, which could still hold pictures he had taken out.
- Now the edit screen's timeline starts with them, where and when they will come up, as ordinary items: move,
  stretch, resize or delete them like his own. Once he keeps an edit (Done, Captions, approve), the video is exactly
  the timeline: nothing else comes up by itself on it (`day.picturesByHand`; `CampaignApp.autoOverlaysFor`,
  `editorOverlays`, `skipOf`, `popsFor`). The logo is unchanged. The caption check no longer draws those pictures
  separately (they are on the timeline) - only the logo.
- Server orders carry the phone's bank (`MakeOrder.bankIds`); the server uses only those pictures.
- His second report: "I did not even have time to approve a video, and it automatically made it ... detected no
  speech, automatically set it to Vaza, and automatically approved it." The Videos list's Check button approved every
  video heard as having no talking without opening it (`checkAll`). Now it opens all of them - talking first - and
  says how many ("Check 3"). Not lag: the phone's reports for the day show no slowdowns.
- Videos edited before this keep their old way until opened in the edit screen again.

## Timeline scrolls by itself while dragging near its edge
- His ask (2026-11-16): "when you slide to drag a picture or a text, make it so it actually slides and moves (so you
  don't have to dezoom, then slide, then swipe, and slide again)".
- In the edit screen's timeline, dragging a text, picture/video overlay or headline bar - its middle or either end - or
  a clip's trim arrow, and holding the finger near the timeline's left or right edge, now scrolls the timeline on by
  itself (faster the closer to the edge) and what is held keeps moving with it, all the way to the video's start or end.
- Underneath: `CutsEditor.edgeScroll` (a frame loop on the timeline strip; the scrolled distance is added to the
  finger's), used by `onGrip`, `gripHeadline` and the trim `handleDown`.

## Pictures sit near the edges; each bank picture can have its own spot
- His asks (2026-11-16): "it's too in the middle on the x-axis ... leaves more space in the middle, and there's only
  a little space in between the edge and the picture" (every spot), and "add the option to modify the position if
  wanted for the automatic photos".
- Every picture spot (campaign pictures, the picture bank, the logo, the edit screen's spots) now sits 2.5% of the
  width from the left or right edge (`overlay.PICTURE_EDGE`; it was 6% on the left and 15% on the right for the
  right-hand spots, which stopped short of TikTok's buttons - the lower right ones can now sit under them).
- Pictures that come up together: only those in the same spot share a row. A row on the left or right sits against
  that edge; a row in the middle is spread out - the first against the left edge, the last against the right, the
  middle left free. A single Middle picture stays centred. Before, pictures in different spots were pulled into one
  row in the middle (`overlay.sideBySide`, `rowOf`).
- Picture bank (More -> Bank): every picture has a "Where" - "Campaign's spot" (the campaign's Picture bank Where,
  as before) or a spot of its own (`BankPicture.position`, synced with the picture; `moments.ts` bank cues carry it to
  `render.ts` and the caption check).

## Headline, text and pictures drag to the end of the video; Middle left / Middle right spots
- His asks (2026-11-16): "Make sure text/headlines/overlays can drag to the end in the timeline editor. Look like
  mostly for headlines theres a sort of time limit we can't drag it to the end" and "put the images automatically in
  middle left and right".
- Edit screen timeline: the headline's bar now has an end grip - drag it as far as the video's end (snaps to the end
  when close). The length is kept for that video only (`day.headlineSeconds`); the campaign's headline seconds stay
  the default. Text and picture/video overlays were capped at 20 s; they now stretch to the video's end.
- Campaign pictures (and the edit screen's picture spots, and the logo's) gain Middle left and Middle right, at the
  same height as Middle (`overlay.ts`).
- Underneath: `CutsEditor` `gripHeadline` (`Bar.endOnly`), `CampaignApp.setHeadlineSeconds`, `look.HEADLINE_SECONDS_MOST`,
  `manualPictures.PICTURE_SECONDS.max` 3600, `LogoPosition` 'middle-left' / 'middle-right'. Nothing in how the Cutter
  cuts or captions changed.

## Batch clips keep his checked captions when they are made again
- His report (2026-11-15): "when I redo a batch because I see one little thing wrong, I have to redo the whole captions
  again. I edited the captions once, and they were good. Then I redid the batch, and it completely deleted the
  captions."
- What happened: a clip made again - a step switched to Cut or Raw, a clip's Cut / Raw or Length changed, or the same
  recording dropped in again - took the raw hearing as its captions, throwing away the ones he had checked.
- Now his checked captions carry over onto the new clip: words he corrected keep his text, words he took out stay out,
  words cut away go, and words the clip didn't have before (made longer) come in as heard - each on the new clip's
  times. A same recording dropped in again comes to its check with his captions already on it.
- "Start over" on a batch already kept them (videos are made from the clips' saved captions); nothing in the batch
  running now is touched.
- Underneath: `captionScript.carryCaptions` (`fitToScript` with `trust`); `clipEdit.remakeWithWords` and `cutOrRaw`;
  `DropIn.toCheck` for a replaced clip. Tests: `captionScript.test.ts`.

## Talking head steps: a caption script each, and the clips that match it approved in one tap
- His ask (2026-11-15): "the way to check captions right now on the batches ... takes too long. Is there a way to ...
  put a certain caption framework for every single product step ... When I talk in the video, Claude inspires himself
  from that caption framework so that it can never have them wrong again. I still need to verify them" - and "I want
  to make sure that I set the framework for every single product step."
- Each product step has its caption script (Batch tab, Your clips, under the step's name): what he says in it, as the
  captions should read. Tap to type it; a step without one says "No caption script yet". Or on a clip's check: "use
  these captions as its script".
- Every clip of a step is lined up against its script: a misheard word takes the script's spelling ("GPT" and "chat
  GPT" become "ChatGPT", "past" becomes "paste"), on the times it was heard. Anything he may really have said
  differently is never changed - another word, another form of one ("prompts", "these", "used"), a word that only
  looks alike ("cat" / "chat") - it is kept as heard and pointed out. Claude's caption check is given the script too.
- On the check: "✓ Matches the step's caption script", or "Differs from the script: heard "claude", script
  "ChatGPT"".
- The fast lane: "✓ N match the caption script - look & approve" above "Check N clips". It lists every waiting clip that
  matches - its step and its captions exactly as they will read - a tap plays it, Check opens one alone, "Approve all N"
  puts them all in the batch. The ones that differ stay for the one-by-one check.
- No server deploy needed.
- Underneath: `BatchStep.script`; `captionScript.ts` (`fitToScript`, `scriptFrom`); `TalkClips` script box;
  `DropCheck` (fitted words, match line, Claude's context); `ScriptCheck.tsx` (`scriptMatches`, `approveMatches`);
  `DropIn` `onScriptCheck`. Tests: `captionScript.test.ts`, `scriptCheck.test.ts`.

## Classic captions: less bold, a thin outline, no shadow look
- His report (2026-11-15): "The captions do not need to have a shadow at all, and they're a little too bold."
- Classic captions are now medium weight (600, was 800) with a thin black outline (9% of the letter size, was 16% -
  the thick one read as a shadow); no shadow is ever drawn. Checked on a real render.
- His Cutter server already made some batch videos with the bolder look: it picks up each push by itself.
- Underneath: `captions.ts` `LINE_WEIGHT`, `LINE_STROKE`, `drawLine` (shadow cleared).

## Classic captions, the new default; Trial reel copies a touch warmer or cooler
- From his call with a MediaMaxxing coach (2026-11-15): captions "3-4 words per line, one line only ... one consistent
  spot ... Remove animations and presets; use classic font with white or black outline"; to vary reposts, "adjust
  color/exposure". His picks: a Classic caption look, made the default; colour/exposure for Trial reels.
- Captions: a new look, Classic - 3 or 4 words at a time on one line (a long phrase is made smaller, never put on a
  second line), bold white with a black outline, no pop, at the same height every time. First in the list and the
  default: every new video and every talking head format starts on it. His other looks (One word, Highlight, Phrase)
  are still there; a format where he picked one keeps it.
- Trial reels: half the copies keep their colour, a quarter come out a touch warmer, a quarter a touch cooler (with
  the brightness change they already had, that is the exposure). Measured on a skin-coloured clip: warm moves red up
  and blue down about 10 levels of 255, cool the other way.
- Checked with real renders in Chrome for Testing.
- Underneath: `captions.ts` `CaptionStyle 'line'`, `LINE_WORDS`, `drawLine`, `defaultCaptionStyle` (Classic once,
  then his pick); `batch.batchCaptionLook` talking default; `montageRender` `tint`, `trialLoop.tintFor`,
  `TrialLook.tint`. Caption word timing untouched. Tests: `captions.test.ts`, `trialLoop.test.ts`,
  `batchFormats.test.ts`, `batchView.test.tsx`.

## Trial reels: copies trimmed, sped up and reframed now and then; the trim really works
- His report and ask (2026-11-15): Meta takes the copies for not original ("it looks similar to what I've shared
  before"). "Most of the time, you're going to keep the full length, but sometimes ... trim it a little bit ... 0.5,
  1 or 1.5 seconds ... Maybe speed it up a little bit, like 1.1x". His picks: Trial reels only; trim, speed, and a
  slight zoom / reframe.
- Each Trial reel copy now, at random and independently:
  - Length: whole 65% of the time; else 0.5 s (13%), 1 s (13%) or 1.5 s (9%) off the end. Talking clips are never
    shortened (it would cut his last words).
  - Speed: as it is 65% of the time; else 1.03x, 1.05x, 1.08x or 1.1x - the voice's pitch kept, 30 fps kept.
  - Framing: about one in three is 2-6% tighter, moved anywhere within that - no black edge.
  The brightness and headline changes it already had stay.
- Found while doing it: the "sometimes 1 or 2 s shorter" from 2026-11-11 never shortened the picture - only the music
  ran out early. Fixed: a copy made shorter is really shorter.
- Checked with real renders in Chrome for Testing: an 8 s clip came out 8.0 s, 7.0 s (1 s off), 7.3 s (1.1x) and
  5.9 s (1.5 s off + 1.1x + reframe), all 30 fps, the sound the same length as the picture.
- Underneath: `trialLoop` `TRIMS`, `SPEEDS`/`speedFor`, `reframeFor`, `TrialLook.speed/reframe`; `montageRender`
  `speed`/`reframe` and the trim's `window`; `clipParts.writeWhole` `speed` (sound stretched with `timeStretch`);
  `pipeline` and `CampaignApp` pass them on. Tests: `trialLoop.test.ts`.
## The guide is now a walkthrough: what to tap, numbered on the screens
- `docs/guide/cutter-guide.pdf` is rewritten as hands-on lessons for a new user: each one says what you will do,
  shows the screen with pink numbers on what to tap, and lists the steps with the same numbers. It no longer explains
  how the app works inside (rules, numbers, what it decides by itself) - only how to use it. Nothing in the app changed.
- Underneath: `docs/guide/tools/shots.cjs` saves where each thing to tap is on its screenshot (`shots/marks.json`,
  its `MARKS` list); `build_pdf.cjs` draws the numbers and stops if a step's number is missing from its screenshot.

## Batch, Claude + X: the logo buttons show their whole label
- On a phone "Left logo (e.g. …)" / "Right logo (e.g. …)" were cut at both ends inside their buttons. They now
  wrap onto a second line. Underneath: `campaign.css` `.formula-pick.btn`.

## Reaction video no longer offers the Trial reels campaign
- Found taking the guide's screenshots (2026-11-15): Videos → Reaction video listed the "Trial reels" campaign (made
  by the Trial reels screen, a reaction campaign only so its copies are made like reactions) and picked it first when
  it came first. A video with no talking could also be sorted into it, when no reaction campaign had been used yet.
- Now neither: the reaction campaigns offered and the one a silent video goes to leave the Trial reels one out.
- Underneath: `look.reactionChoices`, used by `CampaignApp` (`reactionCampaigns`, `afterListen`). Test:
  `reactionChoices.test.ts`.

## Talking head steps: Words on screen laid out for a phone
- In a talking head's Steps and rules, the Words on screen editor put its buttons in a thin column beside the phone
  ("+ Text / at / the / top", one word a line). It now has the phone on top and its buttons two by two under it, as
  the reaction steps already did. Underneath: `campaign.css` (`.talk-step-rules` with `.step-card`).

## Boxes and pickers that were the browser's plain ones, styled like the rest
- Found testing every screen at iPhone size (2026-11-15):
  - Campaign → Posting, "Most posts a day": a short box with small text (on an iPhone small text in a box zooms
    the page in when tapped). Now the full-size box with 16 px text, like the others.
  - Trial reels, "The Instagram account they go to": the browser's plain grey picker. Now styled.
  - Settings → People, the new login's name: the browser's plain box. Now styled.
  - Warm-ups and Analytics, "Post an extra warm-up on it?": "No" fell onto a line of its own; the question now has
    its line and Yes / No sit together under it.
- Underneath: `campaign.css` only (`.field > input[type=number]`, `.setting-text > select / input[type=text]`,
  `.cold-warmup .hint`). Checked in Chrome at 390×844.

## Batch clip screen: Length opens the clip on its timeline (it opened empty)
- Found testing for the guide (2026-11-15): a clip's Length opened a timeline at 0:00 with nothing on it - on the clip
  screen for every clip, on the clip check for clips added before recordings were kept. The timeline was opened before
  the clip had been read, and it only takes its parts when it opens.
- Now "Getting the clip…" shows for the moment it takes, then the timeline opens with the clip on it.
- Underneath: `ClipEditor` and `DropCheck` wait for the source before `CutsEditor`. Tests: `clipEditor.test.tsx`;
  `dropCheck.test.tsx` (its timeline stand-in now takes its parts once, like the real one).

## Batch clip screen: the video no longer covers the X and Length
- Found testing for the guide (2026-11-15), at iPhone size: the clip screen squeezed the video's box and the video
  spilled over the big X (a tap there restarted the clip instead of closing) and the Length button.
- Now the video's box keeps its size and the screen scrolls under it.
- Underneath: `campaign.css` `.clip-editor .clip-viewer-frame { flex: none }`. Checked at 390×844 in Chrome.

## Batch, Steps and rules: step names shown whole
- On a phone a step's name beside "Words on screen" had room for three letters ("Ope…"). The name is now shown whole and
  the button goes under it. Underneath: `campaign.css` `.talk-step-rules`.

## Batch: the "Change a look on the videos not out yet ↓" link is gone
- It scrolled to "How each hook is doing", which was taken out this morning: it did nothing. Underneath: `BatchView`
  (`lookRows`). Test: `batchView.test.tsx`.

## Batch, Start over: one video in the singular
- "Take out the 1 video of this batch that haven't gone out yet, to make them again" now reads "…that hasn't gone out
  yet, to make it again", and its result "Took out 1 video. Tap Start to make it again." Test: `batchView.test.tsx`.

## Caption check: its cost said once, and Claude only credited when it read them
- The Claude button read "· about about 2¢ of credits"; now "· about 2¢ of credits" (or "under 1¢").
- With posting not set up Claude never reads the captions, but the quick check still said "Claude read them all and
  found nothing to fix." It now says "Nothing in them looks misheard." then.
- Underneath: `CaptionReview` (`QuickCheck` `read`). Tests: `editScreen.test.tsx`, `captionRecheck.test.tsx`.

## Posts, Add music: the track picker looks like the others
- It was the browser's plain grey box; now styled like every other picker, in light and dark. Underneath:
  `campaign.css` `.music-after select`.

## Hints that pointed at "More → Music" point at More → Bank
- Trial reels' talking clip ("add songs in More → Music"), Motion graphics' and the Sound picker's sound effects
  ("in Music, under Sound effects") named a screen that doesn't exist: music and sound effects are in More → Bank. The
  Timeline editor's hint said "+ Overlay, + Text" for the buttons named Overlay and Text.
- Test: `morePointers.test.ts` - every "More → …" in a hint names a row More has.

## New post (and the Timeline editor's picker) on a computer's dev server
- Only on `npm run dev` (where React mounts each screen twice): videos picked in New post or the Timeline editor's
  picker were silently dropped. Nothing changes on the phone. Underneath: `NewPost`, `JoinPicker`, `ClipsMaker` set
  their "still open" flag on every mount. Test: `newPost.test.tsx`.

## Demo mode for the guide's screenshots (on a computer only, never in the app)
- His ask (2026-11-15): a guide for his students with real screenshots, "a demo mode that runs locally only ... never
  active in production ... No real brand names, account names, emails or numbers from my data."
- On a computer: `npm run dev`, then open `http://localhost:5173/campaign.html?demo=1`. The Cutter opens signed in as a
  made-up creator ("Sam") with three made-up brands (Moonbrew, FitPocket, Notely), five made-up accounts, two running
  batches, posts to approve / scheduled / posted / missed, a month and a half of views, warm-up ideas and People. The
  footage is a drawn cartoon with a robot voice. `?demo=0` ends it. Approving, rejecting and sending work in it.
- Nothing changes in the app he uses: the demo is only reached behind `import.meta.env.DEV`, which a build turns into
  `false`, so the built app has none of it (checked: no demo code, names or files in `dist/`; `demo.test.ts` fails if
  anything reaches the demo another way). On the dev server it only starts on the computer's own address.
- Security: while it runs, every call to the real server is answered by a pretend server in the page; a call to the
  real project it doesn't know is refused there, never sent. Starting or ending it wipes that browser's Cutter storage
  on that address, so made-up campaigns can't be sent to a real login from it.
- On a Linux computer's Chrome (no AAC encoder) the demo loads the same sound encoder the Cutter server does, so real
  videos can be made in it for testing.
- Underneath: `src/demo/` (`flag.ts` when, `hook.ts` the one way in, `start.ts`, `server.ts` the pretend server -
  week, month, insights and dead accounts worked out by the server's own `tracker.ts`/`month.ts`/`hookInsights.ts`/
  `deadAccounts.ts`, `world.ts` the made-up data, `seed.ts` the phone's storage, `media/` made by
  `docs/guide/tools/make_demo_media.py`). Entry: `src/campaign/main.tsx`, `src/main.tsx`. Test: `demo.test.ts`.

## Talking head steps: all of a step's clips Cut or Raw, one tap
- His ask (2026-11-15): "I can select in batches, not select one at a time, because I know exactly which ... product
  steps need to be cut and which product steps need to be raw ... inside of the product step section, add an option to
  keep it raw or keep it cut ... the second that I save it, it edits all of those ... and I don't have to drop in new
  videos."
- Batch tab, a talking head format, Your clips: under each product step's name, Cut | Raw. One tap and every clip of
  that step is made again that way from its recording, in the background while the card is open ("Making your clips
  cut or raw as their step says… 6 left", Stop). A clip approved into that step later is made to match too. Neither
  picked: each clip stays as it was dropped in. The clip list marks the raw ones.
- Clips added before recordings were kept can be made Cut but not Raw; the card says how many couldn't be changed.
- The per-clip Cut / Raw switch on the check and the clip screen stays, for one clip.
- Underneath: `BatchStep.clips`, `clipEdit.clipsToSwitch`; `TalkClips.SpeedRunner` switches clips (`cutOrRaw`) before
  their speed; `TalkClips` `cutChoice`, `BatchView` `onStepClips`. Tests: `clipEdit.test.ts`, `batchView.test.tsx`.

## Batch tab: "How each hook is doing" taken out
- His ask (2026-11-15): "remove the how each hook is doing from the batch section its useless".
- The section (each hook's views, Stop using it, Change words, Change to…, "Drop a hook that does badly by itself") is
  gone from the Batch tab. A batch that had "Drop a hook that does badly" on keeps doing it, silently.
- Underneath: `BatchView` `HookResults` and `runChangeLook` removed; `batchHooks.ts` stays (the batch still uses it).

## Batch clips: Cut or Raw per clip; the timeline opens as a page of its own
- His report and ask (2026-11-15): "The timeline editor page in the batch section does not open good. I have an idea
  instead. Make it so i can select clips i want to be edited, meaning cutted by the cutter. because some clips i want
  to keep them raw but others no."
- Every clip has a Cutter switch - Cut / Raw - on its check (under "Clip 3 of 12") and on its clip screen (above
  Speed). Cut: the Cutter takes the silences out, exactly as "Cut the clips" does at drop-in. Raw: the clip as filmed,
  never trimmed in the batch video. Made again from the clip's recording, in its place - in the batch too. The clip
  list marks the raw ones.
- A clip added before recordings were kept can be cut, but not put back raw (what was cut out of it is gone).
- The timeline (Length, Timeline editor): it was drawn inside the Batch tab's page, which on the iPhone could scroll
  under his drags and sit under the tab bar. Now it opens as a page of its own like the Cutter's edit screen, the
  Batch tab held still under it.
- Underneath: `clipEdit.cutOrRaw` (`prepareDrop.cutDropped` with `asFilmed`), `isCut`; `DropCheck` `switchCut`,
  `ClipEditor` `switchCut` (`names`); `FullPage.tsx` (portal to the body, background scroll locked). Test:
  `dropCheck.test.tsx`.

## Batch clip check: a Timeline editor on every clip
- His ask (2026-11-15): "I speak too slowly ... I kind of want to trim them so it feels like I'm continuously speaking
  ... in the check clips feature ... Keep that, but also, just at the bottom, put Timeline Editor ... just like the usual
  timeline editor that's in the cutter."
- Every clip's check now has "Timeline editor" at the bottom, above Approve (captions, Mirror, where it goes all as
  before). It opens the Cutter's timeline on the clip: drag the arrows to shorten the pauses or a part, Done makes the
  clip again in its place - in the batch too for a clip already in it.
- A clip whose recording was kept (dropped in since this morning): made longer or shorter from the recording. An older
  clip: its timeline is the clip itself - it can be trimmed shorter, not longer.
- After a trim, the captions are the words as heard (on the new clip), to look over on the same check.
- Underneath: `DropCheck` `openTimeline` (item.source, or `clipEdit.sourceOf`), `remake` via `clipEdit.remakeWithWords`
  + `swapClip`; `CaptionReview bottom`. Test: `dropCheck.test.tsx`.

## Campaigns: caption text per kind of video (talking head / reaction)
- His ask (2026-11-15): "set up different captions per post type ... on MediaMaxing you get paid like $3 for a basic
  post or $6 for an advanced post. Advanced posts are mostly talking heads, and basic posts are mostly reaction-type
  videos ... so I can get tracked correctly ... Make it inside of the campaign section."
- Campaign -> Posting: "Added to the caption, by kind of video" - one box for talking head videos (advanced), one for
  reaction videos (basic). Hashtags, a line, or both; added to every caption of that kind - Claude's or pasted - never
  twice. The line goes above the hashtags. Empty: nothing added.
- Which kind a video is, worked out by itself: a batch video by its format (talking head = talking; reaction = reaction;
  green screen = talking when he talks in it); his own videos are talking heads unless nothing in them is talking or
  the campaign is a reaction one; New post by the campaign's kind.
- Videos sent from now on carry their kind. Ones already sent don't know theirs, so they get nothing added.
- Needs deploying: run ./deploy-server.sh
- Underneath: `CampaignPosting.byKind`, `PostingEditor`; `postKind.ts`; `SendEntry.meta.kind` (CampaignApp
  `sendToPostiz`, serverTalk, NewPost); server `caption.kindText`, `finishCaption(..., add)`, `index.ts` `withKind`
  (rules `kind`/`add` per post, re-resolved when the campaign's rules change). Tests: `postKind.test.ts`,
  `caption.test.ts`.

## Batch clips with "Cut the clips" off are never cut
- His question (2026-11-15): "I feel like the cutter itself is cutting those videos, even when the cut clips is off.
  Let me know if that's true or not."
- Dropping clips in with Cut off was right (nothing taken out, on the phone or the server). Three other places did trim
  or looked like it:
  - "Edit the N clips added as filmed" always cut them, whatever Cut said. Now it follows the checklist.
  - With "Edit my hooks" off, the hook was still trimmed to just before his first word and just after his last when
    the batch video was made. Now it plays exactly as filmed.
  - The Length timeline showed an uncut clip as several pieces (where its zooms move between phrases), like cuts.
    Now it is one part; made longer or shorter, it keeps its zooms.
- Underneath: `DropIn.editOld` passes `asFilmed`; `CampaignApp` `asGiven[0]` with `rawHook`; `clipEdit.joinTouching`/
  `splitAtPieces` in `ClipEditor` and `DropCheck` timelines. Test: `clipEdit.test.ts`.

## Batch: every format gets its share of each day again
- His report (2026-11-15): "right now it's only making one batch for Godaddy. It's only making talking head. It's not
  making the reaction. Both need to be made, and both need to be made equally ... The ones that perform best are the
  ones that later on we're going to focus on."
- What happened: formats take turns by how many videos each made before. GoDaddy's reaction format had made about 150,
  the new talking head format none - so the talking head got every turn until it caught up, about a month at 5 a day.
- Now a format behind the others catches up by 2 videos at most, then they take turns evenly. Later, once each format
  has 5 posted videos with views, the one doing better gets more of the day (up to twice an even share), as before.
- Videos already made for the days ahead stay as they are; the next top-up mixes both.
- Underneath: `batchRun.recentDone` (`CATCH_UP`) feeds `turnsFor` in `planFormats`; `formatDone` is kept small from
  now on. Test: `batchRun.test.ts`.

## Clip screen: a big X and big arrows; sped-up clips keep 30 fps
- His report (2026-11-15): "when I'm looking at all the videos individually, I cannot go to the next one, and I cannot
  leave it ... I have to close the cutter completely. Make a big X button at the top right, and make it so I can see
  visually the arrows."
- The clip screen: a big round X at the top right closes it; big round arrows over the left and right of the video go
  to the previous and next clip; "Clip 3 of 12" and the step at the top; Length as a full-width button.
- While a clip is open, the format's speed-up waits: it was making clips again behind the screen and could hold the
  phone up.
- Found in his reports: clips made 1.1x came out at 16.5 frames a second (every other frame dropped; Instagram takes
  no fewer than 23). Sped-up parts now keep the source's frame rate (30 stays 30, 60 stays 60). This also applies to
  the edit screen's Speed tool, which dropped frames the same way. The GoDaddy traderzi2 hooks already sped up are made
  again by themselves from their originals the next time that format is open.
- Underneath: `render.ts` - the next sped-up frame on a steady grid (`nextOut`), 1x untouched; `clipEdit.CLIP_MADE`
  (`BankFile.made`) makes earlier sped-up clips again; `SpeedRunner paused`; `ClipEditor` head and arrows. Test:
  `clipEdit.test.ts`.

## Batch: a day emptied by Start over is filled again
- His report (2026-11-15): "Why did my Pumpfun batch not post anything today or create anything inside of the batch
  today? For today and Sunday, it did for Monday."
- What happened: the Pumpfun batch was started over 4 times on Friday evening. Each time its videos for Saturday and
  Sunday were taken out (18 in all), but the phone keeps its own copy of each video until its time (for Edit again),
  and those copies still counted as Saturday's and Sunday's videos. So the next Start saw both days as full and only
  made Monday.
- Now a video taken out never holds its day, copy or not: the next Start or top-up fills the day again.
- Underneath: `batchRun.dayVideos` - a rejected post's key marks its phone job as accounted for. Test:
  `batchRun.test.ts`.

## Talking head batches: a simpler screen, every clip one tap away, 1.1× speed
- His ask (2026-11-15): "rework the whole UI for the talking head batch ... it's very, very hard to understand ...
  make sure I can easily go to any clip and just modify it, meaning I can modify the length ... I feel like I'm
  speaking too slowly, maybe you can put in 1.1x speed." His picks: one clip list + one editor; the speed for the whole
  format, changeable per clip; keep the recordings so a clip can always be made longer.
- An open talking head format, top to bottom:
  - "+ Drop in clips", with what the Cutter does with them (Change).
  - Speed: 1× 1.1× 1.2× 1.3× 1.5× - every clip of the format. Clips not at it yet are made again one at a time while
    the card is open ("Making your clips 1.1×… 12 left", Stop); they play at their old speed until then.
  - Your clips, in the order a video plays them: Hook, then each step (+ Add on each). Each row: name, length, speed.
  - Folded away: "How the videos look" (headline, music, captions look and height, Edit my hooks, Dropped clips can be
    hooks) and "Steps and rules" (names and order, words on screen, use each clip once, the format's name).
- A tap on a clip opens it: it plays whole; ‹ › go through every clip; Length opens its timeline to make it longer or
  shorter; Speed for this clip only; In (move it to another step or the hooks); Mirror; Captions (the full caption
  check); Replace; Remove.
- Recordings: from now on each clip keeps its recording on the phone (deleted with the clip), so Length can make it
  longer and speed is made from the original - one encode. Clips from before can be made shorter or faster, not longer.
- Underneath: `clipEdit.ts` (`remakeClip` through `prepareDrop.recut` with every part at the speed, `swapClip` keeps the
  videos made with the clip counted; `BankFile.source/speed/speedSet`, `BatchFormat.speed`), `ClipEditor.tsx` (replaces
  `QuickCheck.tsx`), `TalkClips.tsx`, `BatchView.talkBody`; DropCheck keeps `source` on approve. The Cutter's own cut is
  untouched (rule zero). Tests: `clipEdit.test.ts`, `batchView.test.tsx`, `dropCheck.test.tsx`.
- Not checked on an iPhone: making a clip again (speed, length) needs Safari's video encoder - checked here only in
  tests and at phone width in Chromium.

## AGENTS.md: the Cutter's cut is frozen
- His ask (2026-11-15): make the instructions the single source of truth - "do not change the way the original cutter
  actually cuts, for batches make a new version specific to it".
- "Rule zero" at the top of AGENTS.md (pointed to from CLAUDE.md): the files that decide how talking videos are cut
  and captioned are named and frozen; batches and other features cut in files of their own; only a crash or hang is
  fixed there without asking.

## Cutting back on his preset, as before the voice setup
- His report (2026-11-15): "the cutter is not cutting as well as it used to be ... It's not making captions as well."
- Since 2026-11-11 a measured voice ("Your voice") moved the silence line down by up to 15 dB and refused to cut any
  pause shorter than his natural gap (up to 0.6 s); since 2026-11-13 the Cutter server did the same. That left pauses
  in, and the speech model heard more room noise, so the captions got worse too. The batch start/end changes never
  touched this (they are in montageRender only), and the English speech model is unchanged.
- Now silences, word timings and caption windows use his preset alone, as before 2026-11-11 - on the phone and on the
  Cutter server. His voice is still used to find "um"s by their sound.
- Underneath: `plan.planCampaignCut` no longer takes `withProfile`'s settings (only its profile, for `findUms`).

## "ChatGPT" no longer jams the Cutter; Make now on the Batch tab
- His report (2026-11-15): "the cutter is tweaking the second it hears ChatGPT" - "If you use ChatGPT" came back
  as one caption word, "chagititititi..." hundreds of letters long. And: "I press Start again, and nothing
  happens. For the past 20 minutes."
- What happened: the speech model is told the bank's words before it listens (so it spells "ChatGPT" right), and
  the small phone model went round in a loop inside that one word. Hearing it took ages, the captions came out
  broken, and the phone does one thing at a time - so the batch's videos sat waiting behind that video the whole
  time, while the Batch tab said nothing.
- Now:
  - A word that loops inside itself is caught like a looping phrase: that stretch is heard again with the names
    alone, then with nothing told at all; whatever still loops is cut back to normal length.
  - The caption check no longer crashes when a phrase is changed while it plays ("undefined is not an object
    (evaluating 't[a].end')").
  - Batch tab: Start always says what came of it - "4 videos added to make now", or why none: every mix made
    before, the next days already full, the Cutter server makes it, a clip missing.
  - Make now (in the status card, while the batch runs on the phone with nothing of it being made): lets go of a
    top-up stuck on a request that never came back, puts the batch's videos first in the phone's line, and makes
    the days missing at once.
  - "Waiting its turn" in the status card when the batch waits behind one of his own videos, naming it.
  - A caption check whose video was taken out or heard again no longer holds every batch video back.
- Underneath: `timedWords.loopsInWord`/`foldWord`/`looped`, `transcribe.worker.ts` (third hearing with no prompt);
  `captions.captionAt` never reads past the words, `CaptionReview` takes the starts afresh each frame;
  `batchRun.letGo`/`STUCK_TOP_UP_MS` (a lock is only let go by its own work), `topUp` `onNothing`
  (`NothingToMake`); `BatchView.makeNow`, `madeWords`/`nothingWords`; `CampaignApp` `rush` and the stale-check
  clean-up; `batchNow.batchState` `behind`; `BatchStatus` `makeNow`. Tests: `timedWords.test.ts`,
  `captions.test.ts`, `batchRun.test.ts`, `batchNow.test.ts`.

## Batch: a quick look at every clip
- His ask (2026-11-15): "make an option where I can check all, meaning it opens the page and automatically plays the
  full video ... not in full screen ... An arrow that goes to next and an arrow that goes to previous ... a way to
  remove that video from the batch, or a way to reedit ... or a button that replaces that video with another video
  that we have on our phone ... A button where we can mirror it or unmirror it ... no captions needed ... right now
  the checking process takes so long."
- Batch tab, a talking head format: "Watch every clip (N)" under the drop-in. Each clip plays whole from its start,
  in the page, over and over (tap it to start again); the step it is in on top; ‹ and › go through them all, the
  product steps in order then the hooks. Under it:
  - Mirror / Mirrored - saved at once.
  - Re-edit - the full check on that clip (where it goes, its captions, Mirror; Timeline when its recording is still
    kept).
  - Replace - a video from the phone, edited with the drop-in's checklist into the same step; it takes this clip's
    place once he approves it on the check.
  - Remove - takes it out of the batch (asks first).
  An iPhone may start a clip muted until it is tapped: "Tap for sound", then the next clips keep their sound.
- The regular check: a tap on the video now plays the whole clip from its very start, not from the phrase it was on
  (after a clip had played through, that was the last one - "it was just starting by the end"). Tapping a phrase
  still plays from that phrase.
- Underneath: `QuickCheck.tsx` (the old single-clip `ClipViewer.tsx` is unchanged), `dropQueue.withClip`,
  `dropInto(..., replaces)`, `DropCheck startWith`, `CaptionReview playFrom(k, whole)`. Tests: `quickCheck.test.tsx`,
  `dropCheck.test.tsx`.

## Batch: songs for some formats only
- His ask (2026-11-15): "Make it so there's music for talking heads and music for reaction-type formats ... I want
  to add a new one for talking heads, but it doesn't fit for reactions."
- Batch tab, Music: under each song, one tap per format - "✓ Talk", "✓ Shocked" - to use that song there or not. A
  song on for every format is everyone's, as before; a new song starts on for all. A format left with no song is
  pointed out ("no song on - those videos will have no music"). Green screen keeps its own sound, so it isn't listed.
- Underneath: `BankFile.formats` on a song (absent: every format), `batch.songsOf`, `withSongFormat`; `formatBank`
  gives each format its songs. Tests: `batchFormats.test.ts`, `batchView.test.tsx`.

## Captions: no more made-up ones on clips with little talking
- His report (2026-11-15): a batch clip came back with 83 captions, all in French. The Cutter server had taken the clip
  for French and the speech model heard "C'est bon, je vais vous dire que je vais vous dire que..." over and over -
  what it makes up over a clip with little or no talking in it.
- Now a phrase repeated three times in a row (a single word, four) is a loop: its repeats are left out, and when loops
  are most of what was heard, nothing is kept - the clip has no talking: no captions, kept as filmed (it then goes in
  like any clip where he doesn't talk, and he picks its step on the check). Real repeats ("no no no", "very very
  good", a phrase twice) are kept. Applies to every video and clip heard, English or French.
- Underneath: `heardLoops.withoutLoops`, in `plan.planCampaignCut` after hearing (a `made up` check report says
  when). Tests: `heardLoops.test.ts`.

## Batch drop-in: a Timeline on each clip's check
- His ask (2026-11-14): "Make it so I can still see the timeline of every clip, because sometimes it cuts it too
  short, and I could just manually extend it."
- Each clip dropped in now has "Timeline" on its check (next to Mirror). It opens the edit screen's timeline on the
  clip's own recording: the parts the Cutter kept, every word under them, the arrows to make a part longer (or
  shorter) - only the cuts, no Text/Overlay/Sound there. The arrow at the top makes the clip again from the recording
  with the parts as he set them, the same zooms, his words on its new clock; it takes its place in the check.
  (Caption changes made before opening it go back to what was heard.)
- The recording stays on the phone only until the clip is checked (approved or left out), then it goes - on the
  Cutter server too, the phone keeps its own copy before sending it up. Clips dropped before this update, and clips
  already in the batch, have no recording kept: no Timeline on those (drop them in again to get it).
- Checked in a real browser run: Timeline opened on the recording, the arrow made the clip again, the check showed
  the new one.
- Underneath: `prepareDrop.DropPlan` (`cutDropped` returns `plan`: keep, every word, duration) and `recut`;
  `DropResult.plan` from the server; `dropQueue.ClipSource` on each `ToCheck` (`source`: the kept recording's
  bank file `src-...`, size, type, plan, effects, seed); DropIn `keepSource`/`sourceOf`; DropCheck `openTimeline`,
  `remake`, `CutsEditor cutsOnly`. Tests: `prepareDrop.test.ts`, `dropInView.test.tsx`, `dropCheck.test.tsx`.

## Batch drop-in: the choices in sight
- His report (2026-11-14): "I'm trying to look for the place where I can choose to include music or not, or choose to
  cut things or not, but I don't find it".
- The checklist only showed after picking clips. Now, right under "Drop in all videos" in a talking head format,
  what the Cutter will do is always in sight - Cut the clips, Zoom, Captions, Music, Headline, Mirror them, ticked or
  crossed out - with Change to set them without dropping anything in (Save). Picking clips still asks, as before.
- Underneath: `DropIn` summary (`drop-summary`, `drop-chip`), `DropChecklist` with `count` null for Change. Test:
  `dropInView.test.tsx`.

## Batch drop-in checklist: Zoom
- His ask (2026-11-14): "add the option to have a zoom, because sometimes we want to keep the raw clip at the hook,
  but sometimes we also want editing, meaning zooming in on the clips ... how the cutter zooms in and out ... or
  there's a little zoom at the start".
- The checklist has a sixth switch, Zoom, apart from Cut the clips:
  - Cut + Zoom: as before - silences out, the campaign's zooms.
  - Cut, no Zoom: silences out, the shot stays still.
  - Zoom, no Cut (he cut it himself): nothing taken out, but the Cutter's zooms on it - the push-in at the start,
    the shot moving in and out between his phrases (split in the middle of each pause of a quarter second or more,
    the pieces end to end, so nothing is lost and the sound runs straight on), the punch on the brand.
  - Neither: kept exactly as he gave it.
- Checked in a real render: an uncut 4 s clip with Zoom stayed 4 s, punched in at the pause, and its sound stayed
  level through the join.
- A campaign with its zooms off says so on the switch ("nothing to add").
- Underneath: `DropChoices.zoom` (format `dropZoom`), `prepareDrop.hasZooms`, `phrasePieces`, `cutDropped` (`remade`:
  an MP4 made here); DropIn sends `NO_EFFECTS` when Zoom is off. Tests: `prepareDrop.test.ts`, `dropInView.test.tsx`,
  `dropQueue.test.ts`.

## Batch: drop in - you choose what the Cutter does (and Mirror)
- His asks (2026-11-14): "sometimes ... I don't need to talk. I just have to do something visually ... cut the videos
  myself, but I still want ... the music in the background, and the captions ... after you drop in all videos, it
  asks, 'What do you want to edit?' ... captions, music, and headlines, and the video being cut", and "Make an
  option to mirror all ... a paper on screen ... They have to be able to read it ... I hope that does not bring down
  the quality."
- Drop in all videos now asks first, five switches ticked as he last left them for that format, then Start:
  - Cut the clips - silences and ums out, his zooms. Off: each clip is kept exactly as he cut it - only listened to
    (for its captions and to find its step), never trimmed where it meets the next clip, never offered under "Edit
    the clips added as filmed".
  - Captions - off: the clips go in with none, and their check is just the clip and where it goes.
  - Music - a song under the format's videos, or none (his voice and the clips' own sound). Also on the format card.
  - Headline - the hook words over the start, or none (the same switch as "Headline on top").
  - Mirror them - left and right swapped, so a paper he holds up reads the right way. Each clip's check has a
    Mirror button too, to flip or unflip that one. No quality lost: nothing is made again - the clip is flipped
    as the final video is drawn, which is made once anyway. Checked in a real render: the clip's left and right
    swapped, captions and words over it not flipped.
  - Music and the headline are the whole video's, so they are the format's; cut, captions and mirror go with the
    clips dropped in. A step's + Add goes as he last left the checklist, without asking.
- A clip with no talking in it (a step he only shows) no longer fails with "no talking heard in it": it goes in as
  filmed with no captions, never as a hook, and he picks its step on its check ("No talking in it - pick the step
  it shows").
- Works the same on his Cutter server (the order says "as filmed"; the server keeps the recording itself).
- Underneath: `dropQueue.DropChoices`/`choicesOf`/`withChoices` (format `dropCut`, `dropCaptions`, `dropMirror`,
  `noMusic`, `noHeadline`); `prepareDrop.cutDropped` `asFilmed` + silent clips kept (`cut` in its answer,
  `videoType`); `BankFile.ownCut`, `BankFile.mirror`; `talkOrder.DropOrder.asFilmed/inName`, `serverTalk.runDrop`;
  `ToCheck.noCaptions`; `DropCheck` clip-only check (`ClipPlayer`) and Mirror; montageRender `asGiven` (no join
  trim) and `mirrored` (flipped as drawn); `formatBank` no songs with `noMusic`; BatchView Music switch. Tests:
  `prepareDrop.test.ts`, `dropInView.test.tsx`, `dropCheck.test.tsx`, `dropQueue.test.ts`, `batchFormats.test.ts`.

## Batch: as many product steps as he wants
- His report (2026-11-14): "Why are there only 10 steps max?"
- Set order's "+ Add step" stopped at 10. Nothing else ever limited steps - the mixing, the video and the Cutter server
  all take any number - the cap came in by the way with an unrelated change (Buffer backup, 2026-10-22). It is gone:
  add as many steps as the product shows. Each video still takes one clip from every step, in order.
- Underneath: `StepOrder.tsx`. Tests: `stepOrder.test.tsx` (25 steps saved), `batchOnce.test.ts` (a 25-step batch
  mixed: 30 videos, every step in order).

## Campaign tracker: the week, every campaign, a box a day
- His ask (2026-11-14): "I can't remember, every single day, which brands posted, which did not post, and which ones
  I need to post on ... The goal for this is to be like a dashboard where we can see, on top, the days ... On the
  left, it's the first letters or name of the campaigns ... Inside the box is a number ... how many posts are
  supposed to go out that day ... yellow for when the posts are scheduled. When they're posted ... blue".
- On the Videos tab, under Record and Add videos: "This week", Monday to Sunday, today lit. Each campaign on a line -
  its badge (logo, or letter on its own colour) and its whole name on up to two lines, so Cantina and Coverd, or the
  three Godaddy ones, never look alike. In each box, how many posts go out that day: yellow while set to go, blue once
  posted, purple waiting for his OK, red didn't go out, pale yellow what a running batch will still make (it makes
  its videos only 3 days ahead - the rest of the week isn't empty, the batch has it). A day with some of each is
  split, posted at the bottom. An empty box on a day to come: nothing set to go out - make one. A tap on a box says it
  in words under the grid. "All" under the lines: every campaign's posts each day. Arrows go to the week before and
  after. Read again every 5 minutes and when he comes back to the app.
- Which campaigns: any with a post that week; one that went quiet (posts the week before, none this week) stays on
  for a week, dimmed under the others - unless he ended it, or the last he did was reject its videos (stopped).
  Old campaigns he no longer posts for don't show.
- Underneath: server action `week` { weeks } (`postiz/tracker.ts` `trackerWeek`, `mondayOf`; his time zone; read a
  page of 1000 rows at a time, `allPages` - also used by the 30-day Analytics now); phone `posting.loadWeek` /
  `lastWeek` (kept as `cutter.week`), `trackerLines.ts` (a running batch's days to come, no more than it has videos
  left, `boxParts`, `boxWords`), `WeekTracker.tsx`. Tests: `tracker.test.ts`, `trackerLines.test.ts`,
  `weekTrackerView.test.tsx`.
- Needs deploying: run ./deploy-server.sh

## Analytics: the last 30 days, adding up
- His ask (2026-11-14): "change the analytics section for the views for the last month, last 30 days, and keep
  stacking up".
- The top of Analytics now shows the views of the last 30 days, all his accounts together, as one big number with
  a line under it that climbs day after day as the views add up - from 30 days ago on the left to today on the
  right. Above the line: what came in today and the best day of the month. Under it: the videos that went out in
  those 30 days, how many are scheduled or waiting for his OK, how many didn't go out, and the share that went out.
- Views come in a day, three days and a week after each video (the server reads each video then), so the last
  few days keep growing after the fact.
- Before, the card said "Last 7 days" but only had the posts list's last 3 days to count from. The month now
  comes from the server, read straight from every video sent in those 30 days (in pages of 1000: his login sent
  1111). The batch rows also say "3 a week" for a batch on days of the week.
- Underneath: server `postiz/month.ts` (`monthDays`: each day in his time zone - views, posted, failed) and
  `lastMonth` in `postiz/index.ts`, sent with the `views` action as `month`; phone `posting.lastMonth()` (kept
  for offline as `cutter.month`), `Overview.monthOf` and the `Climb` line. A server from before this shows the
  old week card. Tests: `month.test.ts`, `homeCounts.test.ts`.
- Needs deploying: run ./deploy-server.sh

## Batch: some days of the week, made clear
- His report (2026-11-14): "make the accessibility for the days of the week posting better because right now it's
  pretty confusing to use", and his friend: "button dont work".
- What was confusing: the days it picked by itself weren't lit; tapping one day dropped the three it had picked
  ("Tue 3"); and a number a week shared over the days gave "Tue 2 · Sat 1". Every button did work (tapped in a
  phone-size browser) - it only looked like they didn't. His friend's phone had last reported on a build from
  before the weekly days (01:51, 0957d86): it needs the app closed and opened again after a deploy.
- Now: How often - Every day / Some days. "Days it posts on": seven big buttons, the lit ones (with a tick) are
  exactly the days it posts; a tap turns one day on or off and nothing else moves. "Videos on each of those
  days": a number. Under them in a box: "3 videos a week - One on Monday, Wednesday and Thursday." It starts on
  Monday, Wednesday and Friday, one each. Each day button says its whole name to VoiceOver and whether it is on.
- A week saved the earlier way (a number a week) reads as the days it gave and the nearest number on each.
- Underneath: `BatchWeek` is `days` + `each` (`count` only read for old ones - `weekPlan`), `weekCount`, `weekShare`,
  `describeWeek` (title + line), `FIRST_WEEK`; BatchView `setWeekly/setWeek/toggleDay`, `icons.CheckMark`.
  Tests: `batchWeek.test.ts`, `batchView.test.tsx`.

## Batch: a number a week, on the days he picks
- His ask (2026-11-14): "I don't want them to be posted every single day ... every Monday, Wednesday, and Thursday.
  Make it so I can choose when those posts are posted ... make it so you can post X times per week and not per day.
  Also, make it so we can choose the days too."
- Batch tab, Posting: "How often" - Every day (Videos a day and More each day, as before) or Days of the week:
  Videos a week, and seven day buttons. Picked days share the week's videos out ("Mon, Wed and Thu - 1 each", "Mon
  2 · Wed 2 · Thu 1"); none picked, they are spread evenly by themselves (3 a week: Mon, Wed, Fri). The other days
  this batch posts nothing - his own videos go out as usual. Going back to Every day keeps the week for next time.
- The batch makes and posts only on those days, each at times spread over the day as before; videos already on a
  day it no longer posts on come out, as when Videos a day is lowered. The status card shows those days as "Off";
  the Start button and the footage line say "3 a week"; Analytics doesn't suggest more a day for it.
- Underneath: `BatchBank.week` (`count`, `days` 0-6, `off`), `batch.weekDays/weekShare/weekdayOf/weekOn/describeWeek`;
  `batchRun.perDayOn` gives each date its share (so making, topping up, trimming and the status follow), `daysToMake`
  passes the days off; BatchView "How often". Tests: `batchWeek.test.ts`, `batchView.test.tsx`.

## Talking heads: talking from the first moment, and the joins tight on edited clips too
- His ask (2026-11-14): "when I start the video, you're not cutting the silence at the very start ... We need the
  very, very start to be cut, just a little bit, to make sure that, between all cuts, it doesn't sound like I'm
  stopping talking. I need to talk the whole time".
- The video now starts 0.05 s before his first word (it kept the hook's start as filmed), faded in over 6 ms.
- A real bug under the earlier join fixes: his voice's start and end were found with his pause setting's minimum
  pause (0.35 s on Balanced). A clip the Cutter edited keeps only 0.15 s before his first word and 0.2 s after his
  last - under that - so on edited clips nothing was found and every join kept about 0.35 s of quiet; only clips
  with a second of quiet at their ends (the tests') were tightened. The edges now count any quiet from 0.06 s.
- Checked in a real render with clips shaped like his edited ones (0.15 s before, 0.2 s after) and a hook with
  0.3 s before his first word: before - first word at 0.33 s, joins 0.40 s and 0.35 s; now - first word at 0.08 s,
  joins about 0.1 s.
- Underneath: `voiceSpan` (`EDGE_QUIET_SEC`), montageRender `OPEN_LEAD_SEC` (the first clip trimmed too, its
  captions from where it starts, faded in). Tests: `voiceSpan.test.ts`.

## Batch: use each clip once (reactions, products, each product step)
- His ask (2026-11-14): "for one of my brands ... they don't want me to repurpose my reaction videos. Sometimes they
  don't want me to repurpose my product videos ... make an option for every single reaction video to be used just
  once ... the same thing for the product ... under each product step, a little checkbox ... If I have 2 videos,
  there are only going to be 2 different variations".
- On each format: a small checkbox under its clips of him ("Use each clip of you once", "Use each hook once" on a
  talking head) and under its products ("Use each product clip once", "Use each video behind you once" on a green
  screen). With product steps, each step card has its own "Use each clip once". All off unless he ticks them.
- Ticked, each of those clips goes in one video only; headlines, songs and the other lists still go round. The
  format makes as many different videos as its shortest ticked list holds (2 reactions ticked: 2 videos), the card
  says how many are left, and when they are used up the batch stops by itself the way it does when every
  combination has been made. A video taken out with Start over gives its clips back; one he Rejects keeps them used.
- Underneath: `BatchFormat.reactionsOnce/productsOnce`, `BatchStep.once`, passed to a format's bank by `formatBank`;
  `batch.pickBatch` never takes a ticked list's clip already in one of that format's videos (read off the made
  combinations - `inVideos`, `stillFree`) and `combos` counts the shortest ticked list (`onceCount`);
  `variationParts` says "(each once)"; BatchView `onceBox` and the step card's box. Tests: `batchOnce.test.ts`,
  `batchView.test.tsx`.

## Talking heads: the next clip starts right after the last word
- His report (2026-11-14, on the videos remade with the change below): "still there's too much separation between
  all clips ... too long before the second one plays ... it better to start next clip after last word".
- The remade videos had the change below (made at 02:26 on the server's 02:18 build) but his step clips were already
  edited, so each join only lost the extra breath: what was left was about 0.16 s of quiet plus the fading end of
  his last word.
- Now a clip ends 0.04 s after his last sound has faded and the next starts 0.03 s before his first - the measured
  edges already hold a word's soft start and fading end. Each join's sound is faded out and in over 6 ms so the cut
  between two takes never clicks. The hook's start and the breath after the very last word are as before.
- Checked in a real render here: the quiet between one clip's last word and the next clip's first is about 0.1 s
  (half-level points), the test video 4.9 s (9.5 s with no trimming).
- Underneath: montageRender `JOIN_TAIL_SEC`, `JOIN_LEAD_SEC`, `JOIN_FADE_SEC` (fade-out before each join in the
  voice, fade-in in `onSound`).

## Talking heads: no long pauses where one clip meets the next
- His report (2026-11-14): "in between clips, there's too much separation ... It feels like there are too many pauses".
- Why: every clip the Cutter edits keeps a breath before the first word (0.15 s) and after the last (0.2 s), so a
  video opens and closes cleanly - two clips back to back left about a third of a second of nothing, twice the pause
  of a cut inside his talking videos. A clip added as filmed (a raw hook, a step never edited) kept all the wait
  before he talked and after he stopped - a second or two at every join.
- Now, in a talking head: every clip after the hook starts just before his first word, and every clip ends just
  after his last - the hook too, so a raw hook's dead air at its end is gone (its start is still exactly as filmed).
  Each join is as tight as a cut in his talking videos (his pause setting's padding). The last clip keeps a breath
  after his last word so the video doesn't end on a clipped syllable. The captions move with each clip.
- Found from each clip's sound the way the Cutter finds pauses, once per clip; a clip whose sound can't be read, or
  with no voice in it, plays as it is.
- Checked in a real render here (Chrome for Testing): a raw hook and two steps, each with 0.8-1 s of quiet before
  and 1-1.2 s after the talking - the pause at each join went from 1.96 s and 1.76 s to 0.14 s, the end from 1.2 s
  after the last word to 0.23 s, the video from 9.5 s to 5.1 s; the hook's start untouched, each step's captions on
  its words.
- Underneath: `voiceSpan.ts` (`voiceSpanOf`, `voiceSpan`), montageRender `joinTight` (parts trimmed, `window` to
  `writeWhole`, step captions from the part's start), `CampaignApp` passes the job's settings, `pipeline.makeMontage`.
  Tests: `voiceSpan.test.ts`.

## Talking heads: the hook as filmed when "Use edits in hooks" is off, and full-phrase captions
- His report (2026-11-14): "when 'Use edits in hooks' is off, why are there still captions in the hook? Why is there
  still music in the hook? ... the raw clip should play. That's it ... once the first product step starts, then the
  music can start. Then there could be maybe some headlines, and then there could be some captions" and "Why is it
  putting one-word captions? I want full-phrase captions."
- "Use edits in hooks" off: the hook plays exactly as he filmed it, with his own sound - no captions, no headline,
  no zoom, no music. The music starts (faded in) with the first product step, the headline (when "Headline on top"
  is on) is over the first product step, and the steps have their captions as before. The format card says so.
  With the switch on, nothing changed.
- Captions on a talking head are full phrases unless he picks another look. Why they were one word: the videos are
  made on his Cutter server, which has no caption settings of its own and fell back to one word at a time. Now the
  format's look is used everywhere, a talking head's is "Phrase" unless he picks One word or Highlight - on the
  format card ("Captions", under the caption height) or on a clip's check - and the size is his Cutter's, sent from
  the phone with the batch.
- The 6 Pump Fun videos waiting in To approve were made before this: Reject them and the batch makes new ones in
  their place.
- Checked in a real render here (Chrome for Testing): with the hook raw, no music under the hook (880 Hz test song
  at 0.000 for the hook's 3 s), the song fading in from the first step; the hook's frame as filmed (no headline,
  no caption, not zoomed); the headline and the whole phrase "go to pump fun and tap create" over the first step.
  With edits on: music, headline, caption and zoom on the hook, as before.
- Underneath: `montageRender` `rawFirst` (`musicFrom`, `headlineOn`, `stepStart`), `pipeline.makeMontage`,
  `CampaignApp` (`rawHook`, the hook not heard), `batch.batchCaptionLook`, `BatchBank.cutterCaptions` (serverLink),
  the format card's Captions row (BatchView), DropCheck's look. Tests: `montage.test.ts`, `batchFormats.test.ts`,
  `batchView.test.tsx`.

## Batch: see where every clip is, and catch the ones in the wrong step
- His ask (2026-11-14): "let's say there was a video that was in the wrong product step. How do I know? If you want
  to make an option to recheck if everything is in the right place".
- On a talking head format's card, under The product: "2 clips may be in the wrong step" (orange) when what he says
  in a clip sounds like another step's name than the one it is in, or "12 clips you haven't checked" for the ones
  put in before the one-by-one check. "Check the 12" goes through them on the same check as dropped clips - the
  wrong-step ones first - each where it is now, marked "Maybe the wrong step" with "Sounds like 3. Tap create coin ·
  Move it" (one tap), any other step to tap, its captions to fix. Approve keeps it there (or where he moved it),
  Take out takes it out of the batch. Once every clip is checked: "Check where every clip is again".
- A clip never heard (never made into a video yet) is heard on the check; the next one is heard while he looks at
  the current one, so he doesn't wait on each.
- "Edit the N clips added as filmed" puts each one back where it was, now marked when its new words say another
  step.
- What it can't see: a clip it heard wrong *and* matched wrong the same way looks fine to it - only looking finds
  that one, which is what "Check the N" is for (once, for the clips from before).
- Also fixed: a clip with no words heard showed no place to pick on the check (and no video) - it shows both now.
- Underneath: `dropQueue.clipsOfFormat` / `soundsElsewhere` / `queueRecheck` / `checkedClip` / `fileIn`, `ToCheck`
  `recheck` / `hint` / `unheard`, `BankFile.checked`; `DropCheck` approves a recheck in place (`placed` keeps its
  spot, a hook moved to a step loses its hook marks); `DropIn` the line and buttons. Tests: `dropQueue.test.ts`,
  `dropCheck.test.tsx`, `dropInView.test.tsx`.

## Posts: To approve on top, days apart, platform logos, and a notification for every post that didn't go out
Needs deploying: run ./deploy-server.sh (posting again by itself, the notification's link, Post it myself / Let the
Cutter post it), then ./deploy.sh.
- His ask (2026-11-13): "The videos that have to be at the top are the videos that are up for approval ... I cannot
  be scrolling and looking for videos for approval ... Then ... today, ... Saturday and Sunday ... make the
  separation more clear"; "Why can't you just put the logos ... It's so much slop"; "I don't like that at the top,
  top, top, it says 'Didn't go out' ... send me a notification ... automatically set it to where it's going to post
  it again by the next available time frame ... do you want to post it yourself now, or do you want the cutter to
  post it back later?"
- To approve: always the first thing on the Posts screen, in its own lit card, every post waiting for him, the one
  going out soonest first, with Approve all in its heading.
- Then a card per day - "Today", "Tomorrow", then the weekday ("Sunday", "Monday") - each with its date and how
  many go out that day. Today and Tomorrow are open; later days are one line each, tapped open. Then Just posted.
- Accounts are shown as the TikTok / Instagram / YouTube / Facebook logos (a small number when there are two
  accounts on one platform; a paused one faded). The usernames are there once a post is opened.
- Didn't go out: no more banner at the top. When a post misses an account, the Cutter sets it to go again by
  itself at the next free time - YouTube's next good hours when only YouTube missed, otherwise the campaign's next
  free time today, otherwise in half an hour - up to 2 times, then it's his. It sits in its day at that time,
  marked "Posting again", showing only the logo it missed. Trial reels and posts that went through Buffer are not
  posted again by themselves.
- Every post that doesn't go out sends a notification ("VAZA didn't go out on @ziad.debates - The Cutter posts it
  again Sat 9:40 AM. Tap to post it yourself instead."). Tapping it opens that post on top of the Posts screen:
  "Post it myself" stops the Cutter posting it and gives Save video and Copy caption; "Let the Cutter post it"
  leaves it (or sets it at the next free time when it wasn't). What didn't go out and won't go again sits folded at
  the bottom, with the same two choices when opened.
- Tests: `postsList.test.ts`, `postsView.test.tsx`, `postsFlow.test.tsx`, `failed.test.ts` (`againAt`, a post
  Postiz lost, named by @username - "Post again" used to say Postiz didn't say which account).
## Edit screen: a clip's Speed
- His pick (2026-11-10, with Split and Delete for the TikTok-like editor) and his go (2026-11-13: "Do editor p3").
- Tap a clip, then Speed: 0.5×, 0.75×, 1×, 1.25×, 1.5×, 2× or 3×. The clip gets shorter or longer on the timeline
  (with a "2×" badge on it), the timer shows the new length, it plays at that speed in the editor with his voice at
  its own pitch, and Undo takes it back. Split, trims, a cut put back or cut out all keep the clip's speed.
- The finished video: that part's picture faster or slower (frames dropped when sped up, held when slowed down, so
  the video keeps its frame rate - Instagram takes 23 to 60), his voice stretched to the new length with its pitch
  kept (not a chipmunk, not a growl), and everything timed in it - captions, pictures, the logo, sounds, zooms,
  motion graphics, music length - moved with it. Made the same way on the Cutter server.
- Checked in a real render here (Chrome for Testing): a 12 s recording cut to 0-4 s as filmed, 5-9 s at 2×,
  10-11 s at 0.5× came out exactly 8.0 s, 30 fps; a frame at 5 s shows the recording's 7 s, at 6.5 s its 10.25 s;
  a 220 Hz tone stays 220 Hz in every part with an even level; the captions pop on their words.
- Underneath: `cuts.Part.speed` on the kept part itself (`speedOf`, `partLength`, `keptLength`, `withSpeed`,
  `joinParts` - parts at different speeds never merge; `frameSlots`), every raw-to-finished clock made speed-aware
  (`cuts.outputTime/sourceAt/clipsOf`, `captions.cutTime`, `timeline.MomentPlacer`, `motion/track`), `render.ts`
  (frames through `frameSlots`, a part's sound through `timeStretch.stretch` - WSOLA, no library), CutsEditor's
  Speed tool and `playbackRate` with `preservesPitch`.
- Not tried on an iPhone: Safari keeps the pitch when playing faster (`preservesPitch`), and the render's stretch is
  the app's own. Tests: `speed.test.ts`, `timeStretch.test.ts`, `editorOverlays.test.tsx`.

## Captions in a see-through sheet over the screen, everywhere
- His ask (2026-11-13): "I don't like the sort of caption scrollable feature, with a small screen it's horrible to
  use ... same scrollable but as a sort of overlay on screen. Take half or 75% of the screen, little opacity so we
  see behind it, and we can scroll thru the captions, close it, open it and when its closed i got the full screen
  for like other editing things ... do this everywhere not just in batch".
- Every caption check (Videos, the Batch clip check, Motion graphics, Trial reels) and the timeline editor: the
  phrases are in a sheet over the bottom of the screen, see-through so the video shows behind it, with its own
  scroll. Its grip (the little bar on top) makes it half or three quarters of the screen; the arrow closes it. A
  "Captions · 12 phrases · 2 to check" row opens it again, and in the timeline editor so does the toolbar's
  Captions. While he types it sits right on the keyboard.
- Open or closed and its size are kept: a caption check opens it to start with, the timeline editor starts with it
  closed (the screen is his for the cuts) - after that, as he left it.
- Claude's check of the captions and "Only show the N to check" are at the top of the sheet. Approve, the caption
  style and size stay on the page under it.
- Underneath: `CaptionSheet.tsx` (a portal on the page's body, `useSheetPref`, `visualViewport` for the keyboard),
  `CaptionReview` `sheet` prop, `CutsEditor` `onCaptionsTool`, `EditScreen` keeps it open/closed. The list follows
  the playing phrase only while the sheet is open (it replaced `captionsInView`).
- Looked at on an iPhone-sized screen here (Batch check, timeline editor). Tests: `captionSheet.test.tsx`,
  `editScreen.test.tsx`, `captionRecheck.test.tsx`, `motionView.test.tsx`.

## Talking head batches: every clip cut like the Cutter, checked by him one by one
- His report (2026-11-13), point by point:
  - "remove the leeway, just cut like the cutter is already doing and make sure to use my voice because they have
    been recorded with my mic": the extra room is gone - the cut is his own pacing exactly - and his voices (Settings
    -> Your voice) are used. On the Cutter server they never were: its page has none of his voices. They now go with
    every order, so clips cut there, and his talking videos listened to there, follow his voice on his mic.
  - "You can add some zooms ... exactly like the cutter": each clip gets the zooms his talking videos get (the
    campaign's effects, else Settings' - punch-ins at the cuts, the push-in, a hit when the brand's name is said).
  - "if I add a video in the product steps manually myself, it should get edited too": a talking head step's + Add
    edits the clip the same way. "Edit the N clips added as filmed" edits the ones already in.
  - "Make sure you point out to me every single video and add a way to check with me if that video goes in the right
    place" and "The captions must be editable. And claude must check them EXACTLY like the cutter": no edited clip
    goes in the batch by itself any more. "Check N clips" opens them one by one, full screen: on top, which clip and
    where it goes (the step it was put in lit, "Not sure - check it" when it wasn't sure, any other step a tap away,
    Leave out); under it the Cutter's own caption check - the clip with its captions, Claude reading them by itself,
    every phrase to retype, the caption style and size (kept for the whole format). Approve puts it in the batch
    with its captions; only then do videos use it. Its step learns how he says it.
  - "Make it so we can check 'Use edits in hooks' or not": a switch under Your hook (on to start). On, his hooks are
    edited and checked like the steps' clips; off, they play as filmed.
- The same recording dropped in again is edited again and takes the old clip's place (it was turned away before), so
  the clips cut with the old room can simply be dropped in again.
- Underneath: `prepareDrop` (`dropSettings`: his preset, `voicesHere`, effects; `cutDropped` with `wordMoments`),
  `plan.planCampaignCut` `voices`, `talkOrder` `ListenOrder.voices`/`DropOrder.voices|effects|brandWords`,
  `dropQueue.ts` (the clips waiting for his check, per format), `DropIn.tsx` (the engine; `dropInto` for + Add),
  `DropCheck.tsx`, `BankFile.edited`/`captions` (his checked captions travel with the bank, so the Cutter server's
  videos draw them), `BatchFormat.rawHooks`/`captionStyle`/`captionSize`, `CaptionReview` `top`/`backLabel`.
  The Cutter server rebuilds itself from this push.
- Not run here: the listening (the speech model can't be downloaded in this test setup) and his phone. The check
  screen was looked at on an iPhone-sized screen. Tests: `dropInView.test.tsx`, `dropCheck.test.tsx`,
  `dropQueue.test.ts`, `stepMatch.test.ts`, `batchView.test.tsx`.

## Batch tab: an open format has room again
- His report (2026-11-13): "when I make a talking head batch, I feel like it's so squeezed in together. There's no
  place for anything."
- What was wrong (seen on a phone-sized screen with a Pump Fun-like format): each step's name was squeezed into a thin
  column beside its count and buttons, and its "+ Add" ran off the card; every clip of every step was listed, so one
  format with 29 step clips was about ten phone screens long; the captions height text was cut off.
- Now an open format is in parts, with space and a line between them: **Your hook** (clips of you), **On screen**
  (Headline on top, Captions height - the phone drawing on the right, its text whole - and for green screen your
  voice and corner, in one soft box), **The product** (Edit steps beside its title; Drop in all videos and its hooks
  switch in their own box at the top; then each step as its own card: a number, the name on its own line, how many
  clips and how long, what is on it, then Words & overlays and + Add). Pause and Take out this format at the bottom.
- Clip lists are closed behind one line ("11 clips · 0:46 in all  Show"); Show opens them, with the full names.
- Words & overlays opened inside a step: the phone picture on top and its buttons two by two under it, instead of a
  thin column beside it.
- The card is about half as long (3677 px -> 1622 px on the test screen with every list closed). Nothing about what
  the batch makes changed.
- Checked on an iPhone-sized screen here (talking head, reaction, green screen; nothing wider than the screen).
  Tests: `batchView.test.tsx`.

## Talking heads: no step name over the clips, ever
- His report (2026-11-13, Pump Fun batch): "when I look at words & overlays, there is still text at the top saying
  'Nope, do this instead' ... On my talking heads, I don't want a headline every single time there's a new clip ...
  I only need the captions, and whenever I want, I can put a picture, a video, or text myself."
- Why it was there: the Words & overlays screen started every step with its name at the top, and saving (to add
  an overlay, say) kept that name as his own words. And a talked-over step whose words weren't heard still got its
  name written over it.
- Now, in a talking head format: the Words & overlays screen starts empty (no "Back to its name at the top"); a
  word saved before that is just the step's name is dropped, on that screen and in every video
  (`batch.withoutName`); and no step's name is ever drawn over a clip - only his captions and what he puts there
  himself. Reaction and green screen batches keep their step names as before.
- Nothing of the Pump Fun batch had been posted yet, so no made video needs redoing.
- Tests: `stepTexts.test.tsx`.

## Drop in all videos: done on your Cutter server
- His ask (2026-11-13): "Why are the clips doing on phone and not server tho?" - "yes move it to the server".
- With the Cutter server connected and up, "Drop in all videos" only sends the clips up ("Sending to your server");
  the server listens to them and cuts them, 3 at once, with exactly the same cut as the phone (his pacing plus the
  little more room). Each comes back into the step it says as it is ready, and the same quick check list fills in.
- Once they are all sent he can close the app: the phone remembers what is still on the server and sorts it in the
  next time the format's drop-in is on screen ("Your server is cutting 12 more clips").
- The cut clips stay on the server for the batches it makes, and a copy comes down to the phone too.
- No server, or the server not taking a clip: that clip and the rest are done on the phone, as before.
- Underneath: talk order kind `drop` (`talkOrder.DropOrder`/`DropResult`, `serverTalk.runDrop`, shared
  `prepareDrop.cutDropped`); server `server/main.mjs`: `PUT /talk/:id` takes `drop`, new `GET /files/:id` (his
  login, his space only) and `PUT /local/files/:id` (the page keeping a file it made, 127.0.0.1 only); step overlay
  files now count as used (not let go of after two days). The Cutter server rebuilds itself from this push.
- Checked here: the server's new routes run for real (order, keeping the cut clip, reading it back byte for byte,
  401 without his login, 404 for anything else). Not run here: the listening on the server (the speech model can't
  be downloaded in this test setup) and the phone. Tests: `dropInView.test.tsx`.

## Drop in all videos: hooks too, his pick per format
- His answer (2026-11-13): "Make it so I choose each new format, it's fine."
- A talking head format has a "Dropped clips can be hooks" switch (off as before). On: a dropped clip that says no
  step's name becomes one of the format's hooks (cut and captioned the same way); the check list has "Hook" in its
  dropdown, and a clip that says next to nothing of any step counts as a sure hook.
- A recording dropped in before is not kept again ("already in from before" on the check).
- Tests: `dropInView.test.tsx`, `stepMatch.test.ts`.

## Talking head formats: drop in all your clips at once
- His ask (2026-11-13): 45 short clips of him saying each step's phrase - "Drop in all videos ... the cutter cuts the
  videos and cuts the awkward silences ... puts captions ... assigns them to the product steps. After those get
  done, I verify really quickly." His picks: matched by the step's name; cut "exactly like the cutter is cutting
  now, but with a little bit more leeway".
- A talking head format whose product steps are set has "Drop in all videos" (under its steps). Pick them all; each
  one in turn is listened to, cut with his own pacing plus a little more room (a pause must be 0.2 s longer to be
  cut, 0.06 s more kept around each word), kept as a step clip with its captions' words (never listened to again),
  and put in the step whose name he says in it ("Step 1: Nope, do this instead" -> the clips where he says "nope,
  do this instead").
- Then one quick list: what he says in each clip and its step, the ones it isn't sure of first (marked), a dropdown
  to move one or "Leave out". "Looks good" finishes; each step remembers how he said it, so the next drop-in sorts
  his wording better. A clip it couldn't use says why. "Stop after this one" stops a long drop-in.
- Product steps only for now; sorting hooks the same way is proposed to him first.
- Not run on a phone here: the listening can't run in this test setup. Tests: `stepMatch.test.ts`,
  `dropInView.test.tsx`.

## Talking head formats: captions at any height
- His ask (2026-11-13): "let me change the captions' height ... at the top, at the bottom, or at the middle. Let me
  change it manually and not in a set space" - once per format.
- A talking head's format card has a small phone screen: drag the captions up or down (near the middle they snap to
  it and a line shows). Every video of that format puts its captions there - the talking part and the steps he
  talks over. "Back to the usual place" undoes it. Kept with the format, so the Cutter server's videos have it too.
- Tests: `captionHeight.test.ts`, `batchView.test.tsx`.

## Product steps: pictures and videos on them, and a line to centre things
- His ask (2026-11-13): "make it so I can add an overlay too, not only text ... a video or a picture from the video
  bank, from whatever. Make sure that, for the text, there's a little line to center it."
- A step's "Words & overlays" button (was "Words") opens its phone screen as before, with two more buttons:
  "+ Picture or video" (from his phone) and "+ From your banks" (the video bank and the picture bank). Each is kept
  with the batch's clips (sent to the Cutter server with them), lands in the middle, can be dragged anywhere and made
  bigger or smaller, or taken out.
- In every video of that format, each pops in as the step comes on: a picture stays for the whole step, a video plays
  muted to its end then goes. They sit under the step's words and captions (`stepOverlays.ts`, montageRender
  `stepOverlays`).
- Dragging words or a picture near the middle snaps it to the exact middle and shows a yellow line (across and/or up
  and down), so he knows it is centred.
- Checked with a real batch render in Chrome (a picture and a video on a step) and the screen in a browser.
- Tests: `stepTexts.test.tsx`.

## Product steps open where he taps them
- His report (2026-11-13): tapping "Product steps" in a format put the steps editor "on top of me" - it opened at
  the top of the Batch tab, above everything, far from the button.
- Now it opens inside that format's card, right under the button. In a talking head it also says a step he talks
  over shows his captions instead of its name.
- Tests: `batchView.test.tsx`.

## Batch formats: headline on top, or not
- His ask (2026-11-13): the clip of him can be the hook by itself (a horizontal clip with its own words) - "make it
  so I can choose if I want one or not".
- Each format card (Batch tab) has a "Headline on top" switch, on as before. Off: no words over the clip of him -
  no headline and no Claude + X - and the format's videos are mixed from his clips, products and songs alone. It
  reaches videos already planned but not made yet. A talking head keeps its captions either way. The card says
  "no headline" when it is off.
- Tests: `batchFormats.test.ts`.

## Talking head batches: one kind of words per clip
- His point (2026-11-13): "a headline on top and then always a caption in every single clip. Does not make sense."
- Now, in a talking head batch: his talking clip has the headline (the hook) and his captions, as before; a product
  step he talks over shows his captions only - its name is no longer put on top of them; a step he doesn't talk in
  shows its name, as before. Words he placed himself on a step (the step words screen) still show.

## Wide clips untouched everywhere, black not blurred, captions on product steps
- His answer (2026-11-13): "do it for talking video batches too. Black is good ... The video is going to be in 9:16,
  but it's going to have a horizontal, already premade thing. Just don't change anything about the video itself ...
  I want the black background behind me, not blurred." And: should he type a talking head's step captions as the
  step's name?
- Talking videos: a wide clip is now shown whole on black (Settings "Fit", now the default; it used to be over a
  blurred copy of itself, and the default was Fill, which cropped it). A phone that had Fill saved is moved to Fit
  once; picking Fill again in Settings still works.
- A clip already made 9:16 with black bands in it (a wide video put in 9:16 beforehand) is told from its picture and
  left exactly as it is - no push-in, no zoom at the cuts, which would crop it (`blackBands.ts`), in talking videos
  and in batches. A wide clip in a batch is no longer zoomed inside its band either.
- Talking head batches: the product steps he talks over get captions of what he says, heard once per clip like the
  talking clip (kept for every video after) - no need to type captions as the step's name; the name stays a short
  title at the top.
- Checked with a real batch render in Chrome: a ready-made 9:16 clip with bands under strong zooms (unchanged), a
  wide clip (whole), a talked-over step (its name and its captions).
- Tests: `blackBands.test.ts`, `framing916.test.ts`.

## Batches: a wide clip stays wide
- His ask (2026-11-13): some batch clips - his reaction at the start, or a clip before or after - are horizontal;
  "it keeps being horizontal, and that's it. It doesn't convert it to fill it in."
- Before: every clip in a batch video was cropped to fill the upright frame - a horizontal clip lost its sides.
  (The Fill / Fit / Off setting in Settings is for talking videos only; it never reached batches.)
- Now, by itself, clip by clip: a wide clip (landscape, square, 3:4) is shown whole across the middle on black,
  nothing cut off; a clip filmed on a phone held upright fills the screen as before. The headline sits on the black
  above it. The slow push-in and the zooms happen inside the clip's band, which stays put.
- The step words screen (where he places each step's words) shows a wide step clip whole too, as it will be made.
- Checked with a real batch render in Chrome: a 16:9 reaction then an upright product clip.
- Tests: `montage.test.ts`.

## Edit again: always there until the video goes out
- His report (2026-11-13): "why in the world did you remove the edit-again feature? ... I need to have the option
  for that at all times." It wasn't taken out, but it was gone when he needed it, for two reasons:
  - A talking video made on the Cutter server (3 or more waiting) had its recording and edits thrown off the phone
    the moment the server finished it - so it could never be edited again. His Money pilot videos of 2026-11-13
    were made there.
  - On the phone, a video's recording was only kept 2 hours after it was made; a post waiting longer for approval
    lost its Edit again.
- Now:
  - A video made on the server is kept on the phone like one made on the phone.
  - A video can be edited again for as long as its post hasn't gone out - waiting for approval, approved, scheduled
    ahead - and 2 hours after it is made, as before (at most 14 days, for the phone's space).
  - On a post waiting for approval, "Edit again" sits beside Watch and Reject, not under More options.
- The videos made on the server before this update can't be opened again: their recordings were already let go.
- Tests: `editAgain.test.ts`, `postsView.test.tsx`.

## Steadying: only when it helps, and no more long waits
- His report (2026-11-13): "the stabilization ... took me 2 whole minutes ... is it even worth it?" His reports
  showed why: his 68 s selfie take sat about 2 min 20 s in "Steadying" and was then thrown away as not steadier -
  like 16 of his last 27 takes. Every take went through three passes over all its frames (measure, make again,
  measure again), even when it was steady.
- Now:
  - Front camera takes are never steadied: talking to the camera they measured 1 to 2 px of movement a frame,
    nothing to take out. Only the back camera's takes are (what he asked it for).
  - A take with little shake (under 0.3% of the width a frame) is left as it is after the quick measuring.
  - Before making it again, the Cutter works out how steady it would come out; when that isn't clearly steadier,
    it isn't made again for nothing.
  - The "is it really steadier" check is made on the frames as they are made - no third pass.
  - Skip stops it at once (before, it finished the clip it was on first).
- Checked in Chrome on test clips: a steady 10 s clip is left alone after the measuring; a shaky one comes out with
  half the shake; Skip on a 30 s clip stops within a moment.
- Tests: `stabilize.test.ts`.

## Motion graphics: Play before making, and cleaner graphics
Needs deploying: run ./deploy-server.sh (Claude's motion prompt, the new compare card), then ./deploy.sh.
- His ask (2026-11-12): "put more effort overall with motion graphics, it's obviously v1 right now and it's lazy
  and sloppy, a lot of things are missing". Every look was drawn frame by frame here and what was wrong fixed.
- Play: on the plan screen, tap the video (or Play in its corner) and it plays as it will be made - his voice, the
  cuts skipped, the graphics moving, the captions - before anything is made. Tap again to stop; the slider stays
  where it stopped. Before, he could only slide through still pictures. (The button sits in the corner: in the
  middle it covered the caption.)
- Change a graphic yourself: tap any moment on the plan and its words open under it, each in its own box (the
  title, each card's lines, the sum and its result, each step...). What you type is on the plan at once - the
  picture and the list follow - no asking Claude and waiting for a typo. "Take this out" removes the moment, with
  "Put it back" in case. The call to action can be reworded but stays (always one). A graphic's main words can't be
  emptied by mistake. Claude sees your changes the next time you ask it something (`motion/editPlan.ts`).
- Glass look: one graphic at a time. The title, each card, the steps screen and the call to action now take turns
  (`glass.glassSlots`): a card no longer comes up while the steps screen is leaving, nor the call to action over
  the last card. Small words (labels, tags, notes, the stat's line) are bigger - some were about 8 pt on a phone;
  the stat's bars no longer cover its line; the steps rows are bigger.
- Board look: comes up with its first graphic (no empty board for a second), the graphics sit centred and slide up
  as each new one arrives, and the board keeps showing the last scene while it stays up for the next. The hook
  card and the call to action are big; the call to action is a card with its drawing and a pulse. While the board
  is up, the caption sits on the line above his face instead of over it.
- The made video uses the plan's own timing for these turns, so it matches what Play and the stills show.
- The shot moves, in both looks (`motion/camera.ts`): a slow push-in on his face as the video opens, a little closer
  or back out at some cuts, and a quick punch-in as a big moment lands - a card over his face, a number, the call to
  action (at most 6, at least 5 s apart, never while the board covers his face). The board look's picture never
  moved before; the glass look only at cuts. Play and the stills show the same moves.
- Board look: a graphic arriving no longer lands on the one above it while that one is still sliding up - it rides
  in under it - and nothing on the board ever hangs over his face.
- Glass look: a new card for a contrast - "most people: 1 video a week" crossed out, then "me: 25 a day" sliding
  in ticked on the word he says it, "vs" between. Claude uses it when he contrasts them and him, before and after.
  It has its sounds, its punch-in and its boxes on the plan screen like the others.
- "Another plan" next to the look: Claude makes a different take of the plan (other moments, other graphics, same
  look) in one tap - no need to type what's wrong when you just want something else.
- Tests: `motion.test.ts`, `motionView.test.tsx`.

Needs deploying: run ./deploy-server.sh (the caption check's French rules), then ./deploy.sh.
- His report (2026-11-12): "the french is detecting really bad". The reports show the language was told right (his
  French test: fr 0.994; another phone's English video: en 0.858, and it was English) - it was the French words that
  came out badly: they were heard by Whisper's tiny model, the weakest at French.
- French is now heard by Whisper "small" - about half tiny's mistakes in French by Whisper's own measures. About
  250 MB, downloaded once, the first time a French video is heard. English is unchanged (tiny.en), and the language
  is still told by the tiny model, which does that well.
- A phone that can't hold it steps down by itself, and remembers: out of memory while listening -> "base" at once;
  the page dying while French was being heard -> the next one down from then on (`transcribe.frenchStep`). Closing
  the app or switching away mid-listen doesn't count.
- Claude's caption check is told French needs more fixing (sound-alike words, wrong endings, split words), and to keep
  Québec French and its English words as he says them.
- Each French video reports which model heard it and its first words, to judge the next fix by.
- Tests: `french.test.ts`.

## Motion graphics: the call to action fits the video, in a place of its own
Needs deploying: run ./deploy-server.sh (Claude's motion prompt), then ./deploy.sh.
- His ask (2026-11-12): "CTA does not always have to be comment UGC at the same exact place".
- The words: his own when he says one; otherwise Claude writes one that fits the video, 2 to 5 words, in his
  language, not the same one every video ('Comment "UGC"' only when the video is about UGC; 'Save this for later',
  'Send this to a friend', 'Follow for part 2'...), never promising what the video doesn't (a link, a guide).
- The place: each video gets its own - over his head or in the middle in the glass look (still nothing below his
  face), at the top, in the middle or low in the board look. When he asks Claude to put it somewhere, it goes there.
- Its icon fits it: a speech bubble for a comment, a star for a save, a person or heart for a follow, an arrow for
  a share (was always the speech bubble).
- Tests: `motion.test.ts`.

## French videos: told by themselves, heard in French, captioned in French
Needs deploying: run ./deploy-server.sh (the caption and caption-check prompts), then ./deploy.sh.
- His ask (2026-11-12): his friend makes French videos; captions and motion graphics have to work in French, with
  nothing to choose - "it just automatically sets those".
- Before: the Cutter listened with an English-only model (whisper-tiny.en), so French came out as nonsense.
- Now each video's language is told first: up to 30 s of the talking goes to the multilingual model (whisper-tiny,
  the same size), which says which language comes next - French only when it is clearly surer of French than of
  English; anything unclear stays English, exactly as before (`media/speechLanguage.ts`, `transcribe.detectLanguage`).
  It runs in a worker of its own that is ended at once, so the phone's memory is as before.
- A French video is heard by the multilingual model, told "French, write it down" (never translate). The English
  letter model that times words exactly is skipped for French (it only knows English letters); captions use the
  speech model's own times, and word endings are protected from them.
- French captions: a "?" or "!" written after a space stays with its word, and the subtitle credits Whisper makes up
  over silence ("Sous-titres réalisés par la communauté d'Amara.org") are dropped. "Euh" is cut like "um" (not
  "bah", "ben" or "hein"). A take with only those credits is a reaction (no talking).
- Claude keeps the language: the post caption and title are written in the language of the video (unless the
  campaign's rules say otherwise), and the caption check fixes French as French. Motion graphics and headlines
  already wrote in the language he speaks.
- Settings -> Your voice: the paragraph to read is in French on a phone set to French, with "Lire en français" /
  "Read it in English" to switch.
- Each video sends a `check` report "language: fr (en 0.02, fr 0.97)" to see what was told.
- The first time, the multilingual model downloads once (about 40 MB), on every phone - it also tells English.
- Tests: `french.test.ts`.

## Edit screen: overlays dragged straight away, the playhead stays put
App only: run ./deploy.sh.
- His asks (2026-11-12): adjust an overlay by its length, not only its time; no "on screen for", no size, no
  "Start it here" or "Put back" - just slide it or pull its arrows; bigger when put on; and tapping it must not
  move the playhead ("I lose track of where I was"), nor should he have to tap it before dragging.
- A finger on any bar in the timeline (picture, video, words, sound) moves it at once - no tap first. Near either
  end it stretches it instead: longer or shorter, or starting earlier or later. The picked one shows white arrows
  at both ends, like a clip's.
- A tap on a bar only picks it: the playhead stays where he left it (it used to jump to the bar's start).
- The panel under the timeline keeps only what has no other way: the words and their look for text, the volume
  for a sound, Delete. The seconds stepper, the size slider, "Start it here" and "Put back" are gone - size is a
  pinch on the video, place a drag.
- A picture put on comes in at 60% of the width, in the middle, easy to see and grab (was 40% in a corner).
- Bars a little taller (28 px) for a thumb.
- Tests: `cutsPictures.test.tsx` (tap keeps the playhead, drag the end, drag the middle, no tap first).

## Reactions are music only; Posts by what goes out next; Settings, Batch and the edit screen redone
App only: run ./deploy.sh. (The Cutter server rebuilds by itself from this push and makes reactions music-only too.)
- Reactions (his ask: "I just film ... automatically it knows I'm doing a reaction. The music should take up 100% of
  everything. It should mute the clip and just do the music ... at a normal volume"):
  - A video with no talking was already found by itself and kept whole with no captions. Its music sat under the
    clip's own sound, set from how loud the clip was - over a quiet room the song came out barely there.
  - Now its own sound is muted and the song is the only sound: set to -14 LUFS, up or down (the level batch songs
    play at), starting again if it is shorter than the video, never dipped (`render.ts` `musicOnly`).
  - No song picked and none on its campaign: one from the music bank, the same one for the same video.
  - Its row says "Reaction, no talking · music only"; the edit screen plays it muted, as it will be.
  - On the phone and on the Cutter server alike (`MakeOrder.musicOnly`).
- Posts (his ask: "It needs to be ordered: what's the next thing that's going to post? At the bottom, things that
  have been posted, but only in the past couple hours"):
  - Up next: everything still to go out - to approve, approved, scheduled - in one list by its time, day by day, the
    next one first. Each row starts with its time and has a chip for where it stands (To approve, Scheduled, Tap
    Post). The first 15, then Show all.
  - Didn't go out: failed posts, or ones that missed an account, from the last day - at the top, with Post again.
  - Just posted: the last 3 hours, newest first. Older ones are on Analytics.
  - Batches aren't folded into one row any more: Approve all at the top approves everything waiting, the first 3 of
    a new batch open with their video, and a batch's captions are redone from any of its posts.
- Settings: a card at the top with who is signed in and whether it's shared, then groups - Posting, Your voice,
  Cutting, Captions, Effects, Server, People, Appearance, Space - each under its own coloured mark with its rows in
  one card. Space shows a bar of what the app keeps. Every setting is the same as before.
- Batch, same layout: the campaign as a card with its badge and accounts (tap it to pick another), a coloured mark
  on each part, format cards with a coloured edge by kind, Videos a day as a big number.
- Edit screen: the app's purple instead of TikTok's red, the video lit from behind with a big glass play button
  that goes away while it plays, the time as a pill and a white play button, the timeline on its own panel with a
  knob on the playhead and coloured lanes, the tools as icon tiles.
- Tests: `reactionSound.test.ts` (level, loop, song pick), `postsList.test.ts` (the order), Posts screen tests
  rewritten for the one list.

## The new look, step 2: the screens themselves
App only: run ./deploy.sh.
- His word on step 1: "that was lazy ... inspiration, not a 1:1 copy ... it does not have a premium feel, and you
  didn't change much". This time each screen was rebuilt and checked on screenshots of the real app, dark and light.
- Videos tab (`HomeTop.tsx`):
  - a header with his initial, a greeting and whether his work is shared (tap -> Settings);
  - "Today": one big number of videos going out today, then pills for out / scheduled / to approve / failed
    (tap -> Posts);
  - Record and Add videos as two big tiles side by side;
  - his campaigns as a row of brand badges (logo, or the first letter on a colour of its own) -> Campaigns.
- Analytics (`Overview.tsx`): the last 7 days' views as a big number with a bar for each day's videos out, then the
  week's videos by where they stand (posted, scheduled, to approve, failed) and the share that went out. From the
  posts list the phone already has - no new request to the server.
- Posts: the time as a pill, views of what went out as a pill on each row.
- More: each row with an icon on its own colour, one short line under each.
- Campaigns: each campaign's letter on its own colour, the same as on the Videos tab.
- Batch: the long explanations under each part are now tips (Settings -> Show tips) - the screen is a third shorter.
- Cards with a soft light from the top corner, a glow behind the top of each tab, big numbers in a light gradient.
- Tests: `homeCounts.test.ts` (today's counts, the week's counts, a name's colour).

## The new look, step 1: dark, rounded, purple, a floating tab bar
App only: run ./deploy.sh.
- His ask: make the Cutter look like the apps in his screenshots ("the cutter just looks like an old app").
- Everywhere at once (index.css tokens + the last block of campaign.css):
  - pure black behind, soft dark cards (#121214) with big rounded corners (24) and a hairline edge;
  - one purple (#8b7cf6) for what to do next - the main button glows a little;
  - pill buttons and chips, the chosen one lit purple with an outline;
  - bigger, bolder titles (38, extra bold) and section titles (21, bold);
  - the tab bar is a floating pill of icons, the tab you're on in a purple pill (names still read out to VoiceOver).
- Dark is now the look by default; Light is still in Settings -> Appearance ("Automatic" became "Dark").
- Light keeps the same shapes with a darker purple. The TikTok edit screen keeps its own black and red.
- Design guidance from the ui-ux-pro-max skill he linked (touch targets, contrast, no emoji icons, reduced motion);
  the look itself from his screenshots.
- Next: the screens themselves (Videos home with a header and the day's numbers, Analytics cards).

## Your voice: a paragraph made to cover every part of talking, and a voice per mic
App only: run ./deploy.sh.
- His ask: "a specific paragraph ... to know exactly how to hit every single area of our speech", and "sometimes I
  would have to record without a mic, but I'll just override".
- The voice setup's reading is now five short lines, shown one under the other with "pause" where to stop a second:
  soft starts and soft ends (honestly, five, thirty; fast, it, shifts), a quick list, a question, numbers, short pauses
  at the commas and long ones between lines, and a last word that trails off (`VoiceSetup.READ_LINES`).
- **Several voices, one per mic:** each setup is saved under its mic ("Phone mic", or your mic's name); setting up on
  a mic you already have replaces that one, another mic is added (up to 4). Each video is cut with the voice it
  sounds most like - automatically - or with the one you pin in Settings -> Speech -> Your voice (Automatic / each
  voice, each with "take out", "+ Voice" for another). A pinned voice is used whatever the video sounds like.
- The Videos tab reminder now says when your videos sound like none of your voices: add one, or pin one.
- Underneath: `voiceProfile` `loadProfiles`, `addProfile`, `removeProfile`, `chosenVoice`/`chooseVoice`,
  `pickProfile`; `withProfile` takes the list and the pin. Old single voices carry over. Tests: `voiceProfile.test.ts`.

## Your voice, and "um"s found by their sound
App only: run ./deploy.sh.
- His ask: teach the cutter how each person talks so it cuts silences perfectly; and "in each video, when it notices
  an 'um' ... try to fix it ... and point it out to me in the captions."
- **Your voice (Settings -> Speech -> Your voice, and a reminder on the Videos tab until it's done):** about 45
  seconds on the mic you film with - 3 s of quiet, a paragraph read the way you talk, a few "um"s, a breath. From it
  (`voiceProfile.ts`): your room on that mic, your voice, how low your word endings go, your natural gap between
  words, your "um". Every talking video is then cut with the silence line under your word endings (never above the
  one you set, never 15 dB under it) and no pause shorter than your natural gap. A video that sounds clearly
  different (another mic or phone) is cut without it, and after two in a row the Videos tab asks you to record it
  again. Kept on this phone (talking videos made on the Cutter server don't use it yet).
- **"Um"s by their sound (`umFind.ts`), every talking video:** the speech model leaves "um"s out of what it writes -
  why cutting them never worked. Now, with every word timed exactly, your voice held steadily between two words with
  no word on it is an "um"/"uh"; each one is heard a second time on its own, and if a real word is heard there it
  stays. The rest are cut, never into the words either side, and listed: in the captions ('"Um"s cut', each to
  listen to and Put back) and in the edit screen's "Check these". Needs the exact word timing; videos without it
  ("rough times") are left as they were. A report line per video says how many were found, cut and kept.
- The old Settings switch is renamed "Also cut stumbles and the "um"s it hears in words (old way)" - best left off.
- Tests: `voiceProfile.test.ts`, `umFind.test.ts`. The voice setup was run in a browser with a fake mic: it records,
  measures and saves. Not tried on an iPhone or on his real recordings.

## Green screen steps get your own words too
App only: run ./deploy.sh.
- His ask: the Words on a phone screen, for green screen product steps too. Batch tab -> a green screen format -> each
  step -> **Words**: the same editor; every video draws a step's words while that step's clip plays behind him, in
  front of him, exactly where you put them.
- A green screen step without words of its own still has none (as before - its name is not written on it).
- Underneath: `greenScreenRender` `stepTexts` (per background clip, laid out once, drawn while it plays), passed by
  CampaignApp from `BatchStep.texts`; the step's hint no longer says its name is written over it.

## Product steps: your own words, anywhere on the clip
App only: run ./deploy.sh.
- His ask: "an example of a phone screen ... click on the phone screen and put, let's say, a text on top and a text
  at the bottom ... really personalize the way text is put on those product tabs."
- Batch tab -> a format's product step -> **Words**: a phone screen with the step's own clip playing. Tap anywhere to
  put words there (or "+ Text at the top" / "+ Text at the bottom"), type them, drag them, make them bigger or
  smaller, pick Outline / White box / Snapchat - as many as you like. Save: every video's clip of that step gets
  exactly those words, there. "Back to its name at the top" undoes it.
- The preview is drawn with the videos' own text code and the campaign's headline look, so what you see is what is
  made. Videos not made yet take the step's words as they are when made.
- A step never opened in Words keeps its name at the top, as before. Green screen steps have no words (as before).
- Underneath: `BatchStep.texts` (`StepText`), `batch.stepTexts`, `StepTexts.tsx`, `montageRender` `stepTexts`
  (CampaignApp passes them per clip); Set order keeps a step's words. Tests: `stepTexts.test.tsx`.

## Fields you can see
App only: run ./deploy.sh.
- His report: on the new warm-up idea form "I don't even see any outlines ... I wouldn't know that this is a text
  area." In light mode a field was filled with the same grey as the page around it, with no border - invisible
  anywhere a form sits straight on the page (warm-up ideas, filming a warm-up, motion graphics, and others).
- Now a field straight on the page is a white box with a thin outline (dark mode: a dark box with an outline); a
  field on a white card keeps its grey fill, as before. Tapped, its outline turns blue with a soft glow. The - and +
  of a stepper (a warm-up's length) are real buttons now, not bare signs. All in `campaign.css`, so every screen.

## Warm-ups: an account forgotten for a day gets one
App only: run ./deploy.sh.
- His ask: "whenever there's a day I maybe sometimes forget to post on certain campaigns ... a warm-up video ... so it
  keeps my account warm."
- Every account of every posting campaign (not Trial reels), checked when the app opens and every half hour while
  it is open: nothing posted on it for 24 hours and nothing going out on it in the next 12 -> one of his filmed
  warm-ups goes to THAT account only (the best one that campaign hasn't had the idea of), at its next best hour,
  on top of everything else. Like every warm-up it waits for his OK in Posts, with a notification. At most one per
  account per quiet day; paused accounts are left alone; an account new to the Cutter waits a day first (so nothing
  fires in the first 24 h after this update). Works whether or not warm-ups are turned on for that campaign.
- Needs warm-ups filmed (More -> Warm-ups) and the app opened now and then - the videos are on the phone.
- Underneath: `warmupPlan.quietAccounts`, `warmupSend` (after the weekly plan; `warmups:seen`, `warmups:quiet` on the
  phone), `sendExtraWarmup` with `only`. Tests: `warmupPlan.test.ts`.

## Trial reels: copies of different lengths
App only: run ./deploy.sh.
- His ask: "mostly keep it at 8, but sometimes make it 7 or 6" - Instagram takes the copies for the same video.
- Each new copy of a viral reel is now its whole length 60% of the time, 1 second shorter 25%, 2 seconds shorter 15%
  - the end taken off, its sound fading out as usual; never more than a quarter of a short clip
  (`trialLoop.trimFor`, `TrialLook.trimSec`, `montageRender` `shorterBy`). Phone and Cutter server alike.
- A talking clip's copies are never shortened: that would cut his last words (they already differ by headline,
  song and light).
- Copies already made keep their length; use "Make again" in Trial reels to remake the ones not out yet.
- Tests: `trialLoop.test.ts` (copies of different lengths).

## Every video its own cover on the profile grid
Server: run ./deploy.sh (it runs ./deploy-server.sh).
Needs deploying: run ./deploy-server.sh
- His ask: "make it so every cover is different by making it a different timestamp per video" - MediaBoxing's CEO
  doesn't like a grid where the videos look the same. Instagram used the first frame for every cover.
- Now every video, on every account, goes to Postiz with its own cover moment (`thumbnailTimestamp`, which Postiz's
  Instagram code sends as `thumb_offset`): somewhere between 12% and 88% of the video, never the first frame or the
  very end, different for every video and every account, and the same if the same video is sent again
  (`postiz/cover.ts` `coverMs`, worked out from the post's and the account's ids). Batch, talking, by hand, Trial
  reels, accounts added later, reconnected accounts - everything that goes through Postiz.
- Videos already handed to Postiz keep the first frame; those that go via Buffer too (Buffer takes no cover moment).
- Tests: `postiz/cover.test.ts`.

## Cutting: the end of every word is kept
App only: run ./deploy.sh.
- His report: "it just cut off the end of my words." Since 2026-11-10 the loudness is measured in exact 20 ms steps
  and a pause exactly the minimum length counts - both right, but together the pauses came out a little longer and
  began a little earlier, eating the quiet last sound of a word ("s", "t", a breath out). The Cutter only ever kept
  each word's START (the speech model's ends are too rough to trust).
- Now, when the letter model has timed his words exactly (most videos - the report says "exact times"), a cut never
  starts before a word has finished: every kept part runs on to at least 80 ms past the end of the last word in it
  (`plan.keepWordEnds`, `WORD_TAIL_SEC`) - never into the next part (they join) and never into an "um" or stumble
  being cut. A word cut on purpose stays cut. Talking videos on the phone and on the Cutter server both.
- Not changed: the plain "Cut only" page; videos whose words couldn't be timed exactly ("rough times").
- Tests: `plan.test.ts` (the end of every word is kept).

## Motion graphics, Format 2: every card above your face, over your forehead
App and server: run ./deploy.sh (it runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
- His strict rule: a glass card is ALWAYS above his face, over his forehead, at the top of the middle square - never
  under his face, never beside his head, never behind him. The drawing puts every card there whatever the plan says
  (plans made before included), Claude is told so, and its answer is made to say so (`postiz/motion.ts`
  `ABOVE_FACE`); asked for a card somewhere else, Claude says it stays above his face.
- He is never cut out any more (`glass.behindAt` is always false): no card goes behind him - quicker to make too.
- The plan screen says "above your face" for each card.

## Motion graphics: Make sends the change you typed first
App only: run ./deploy.sh.
- Typed a change for Claude and tapped Make without tapping Send? The button now says **"Send my change, then make
  the video"**: it sends your change, waits for the new plan, and makes the video from that - never from the old
  plan. While a change is being sent the button says "Sending your change…" and can't be tapped twice. If Claude
  can't make the change, it says why and nothing is made.
- Underneath: the typed text lives on the plan screen (`MotionView.PlanScreen` `draft`/`send`), `make(given)` makes
  from the plan Claude just sent back. Test: `motionView.test.tsx`.

## Trial reels: talking videos - one clip, many copies, a new headline and song each
App and server: run ./deploy.sh (it runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
- More -> Trial reels -> **Talking - my own video** (next to **Not talking - a viral reel**, which works as before).
  Pick the talking video that did well, as you filmed it, and tick its songs from your music bank, then Start:
  1. it listens once (pauses and "um"s found, every word);
  2. you check the captions once - Claude reads them first, as on every talking video - and Approve;
  3. Claude writes 20 headlines from what you say, in the style of your best past ones; take out the ones you don't
     like, add your own, or Write more; Start.
- The clip is cut **once**; every copy says the same words with the same captions, its own headline (each in turn,
  every one used before any again) and one of your songs under your voice (every song once a round, a new order each
  round, never the same song twice in a row), a touch brighter or darker. Same loop as the viral reels: so many a
  day, Trial Reels to people who don't follow you, the first 3 waiting for your OK, Stop on it takes its copies out.
- Start with nothing picked now says so ("Pick the viral reel and its clean clip first." / "Pick your talking video
  first.") instead of a grey button.
- Underneath: `trialLoop.TrialTalk` (`words`, `headlines`, `songs`; `songFor`, `talkRead`), `trialTalk.ts` (hear,
  captions onto the cut, cut once), `TrialTalkStart.tsx`; the copies are batch videos with his voice kept
  (`voice`) and the captions drawn by `montageRender` (CampaignApp, `trialTalk`). Server: action `trial-headlines`
  (`postiz/trialHeadlines.ts`), for logins allowed Trial reels only. No database change.
- Not yet: 1-2 motion graphics per copy (in the backlog).
- Tests: `trialLoop.test.ts` (a talking clip), `trialView.test.tsx`, `postiz/trialHeadlines.test.ts`.

## Warm-ups, step 4: an extra warm-up when an account goes cold - your yes first
App and server: run ./deploy.sh (it runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
- When an account's videos stop getting views (the "Accounts that stopped getting views" card), it now asks
  **"Post an extra warm-up on it?" Yes / No** - on that card in Analytics, and under "Accounts gone cold" in
  Warm-ups. Nothing goes out without your Yes.
- Yes: the best of your filmed warm-ups that campaign hasn't had the idea of (its own categories first, any if none)
  goes at the account's next best hour, at least 3 hours away, on **that account only** - and still waits for your
  OK in Posts, with its notification. No: not asked again for a week; asked again then if it is still cold.
- None filmed that can go there: it says so (film a few in Warm-ups).
- Underneath: `warmupPlan.planExtra`, `warmupSend.sendExtraWarmup`, `ColdWarmup.tsx`; the server keeps such a post to
  its one account (`meta.warmup.only` -> `rules.only`, read where the scheduler picks accounts; adding an account to
  the campaign doesn't add it to that post). No database change.
- Tests: `warmupPlan.test.ts` (extra warm-up), `batch.test.ts` (only that account).

## Warm-ups, step 3: posting them per campaign
App and server: run ./deploy.sh (it runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
- Warm-ups -> **Where they go**: each campaign on or off, how many every 7 days (2 to start, 1-7), and from which
  categories (none ticked: every category).
- The Cutter plans them by itself (`warmupPlan.ts`): evenly apart (7 days / the number), at the accounts' best hour,
  **on top** of the day's batch videos; a filmed warm-up goes out once, ever; an idea never on the same campaign
  twice; the ideas whose warm-ups get the most views first (a new idea counts as 1,000 until it has views). Planned a
  week ahead at most, each sent at once (`warmupSend.ts`, when the app opens, every half hour, after filming, and when
  he changes where they go).
- Each **waits for his yes** in Posts with a notification of its own: "<campaign>: a warm-up to approve - It goes out
  Sat 7:05 PM - approve it in Posts before then." Server: `meta.warmup` (`batch.warmupOf`: its time kept, approval
  always his), the idea in the post's key `warmup:<idea>:<made>` - no database change.
- Each idea's card shows its warm-ups' average views.
- Tests: `warmupPlan.test.ts`, `batch.test.ts` (warm-up posts).

## Warm-ups, step 2: film several in one go
App only: run ./deploy.sh.
- Warm-ups -> **Film 5 in one go** (the ideas of the category shown that he has filmed least first), or **Film it** on
  one idea: each in turn shows its example, how to film it and its headline (change it if you like), then the camera
  opens with the idea's sound playing to move to, and stops by itself at the idea's length (the record ring fills over
  that length). Skip goes to the next.
- Each is made at once: what he filmed with its own sound left out, the idea's sound in its place, the headline in the
  idea's look (`warmupMake.ts`, the batch montage render). Checked here in Chrome for Testing: 6 s, the song heard, the
  clip's own sound gone, the headline drawn.
- **Ready to post** on the Warm-ups screen: the finished ones on this phone (Watch, ✕), each to go out once, ever
  (`warmups.keepMade`, meta `warmups:made`). Posting them per campaign is the next step.
- Recorder: optional `limitSec`, `sound`, `guide` (normal recording unchanged).

## Warm-ups, step 1: the shared ideas
App and server: run ./deploy.sh (it runs ./deploy-server.sh too - the ideas are kept by the cutter function).
Needs deploying: run ./deploy-server.sh
**What he said (2026-11-11):** a section for warm-up posts - "an already set text, an already set sound, an already set
amount of seconds, around 7 seconds, an already set editing" - that anyone using the Cutter can add to and use, his and
Ilyan's first, anyone else's waiting for his approval (he can change them first); categories Training and AI, new ones
approved by him. Under Trial reels in More.
- More -> **Warm-ups**: the ideas by category (All, Training, AI, and any approved), each with its example (a link that
  opens the post in Instagram or TikTok, or a video), how to film it, its headline (and look), its sound (played with
  ▶) and its length. + Idea adds one: title, category, example, how to film it, headline, sound (from the music bank or
  the phone - a video's sound is taken out of it), length (3 to 30 s, 7 to start).
- His own ideas and categories go up at once; anyone else's wait under "Waiting for your OK" at the top of his screen -
  Approve, Change it, Refuse. Ideas list his first, then his partners', then everyone else's.
- Settings -> People -> **Partner** (per login, e.g. Ilyan): their ideas come right after his and go up without waiting.
- Server: cutter actions `warmups`, `warmup-upload`, `warmup-save`, `warmup-approve`, `warmup-remove`, `warmup-urls`,
  `warmcat-add`, `warmcat-approve`, `partner` (`cutter/warmups.ts`; rows `warmup:<id>` / `warmcat:<id>` in cutter_config,
  files `warmup/<sha>` in cutter-files - an idea's sound has to play on every login, and each login's music bank is its own).
- Next: filming several in one go, then the weekly posting per campaign.
- Tests: `cutter/warmups.test.ts`, `people.test.tsx`.

## Motion graphics: everything in the middle square, more natural, his captions and his sound effects
App and server: run ./deploy.sh (it runs ./deploy-server.sh too - Claude's instructions are in the postiz function).
Needs deploying: run ./deploy-server.sh
**What he said (2026-11-11):** Format 2: "imagine a sort of square in the middle of the video ... I want all the visuals
to go inside that square", the headline too high, the visuals too large; every format "very, very, very repetitive";
cards he asked over his face went behind his head, half covered; "everyone knows that it's being edited with Claude";
the sound effects are "the basic Claude sound effects ... I honestly hate them"; captions "exactly like the cutter's
usual captions ... for any format, ever again".
- Format 2 (glass): every card, the title, the steps screen and the call to action sit inside a square in the middle of
  the frame (`glass.squareOf`); the title starts at the top of the square, not the top of the frame; cards are drawn
  15% smaller (`CARD_SCALE`).
- A new place "face": a card in front of him, over his face - what Claude uses when he asks for cards over his face.
  A card "behind" him now goes beside his head, on the side with more room at that moment (read off his cut-out,
  `behindBox`), so his head covers only its edge; with no room either side it comes in front instead.
- Less repetitive: cards come in four different ways (rise, slide from the left, from the right, pop up), and Claude is
  told never the same kind or place twice in a row, at least three kinds a video.
- Less "made by Claude": 4 to 8 cards a minute-long video at uneven gaps (was 6 to 12, every 3 to 6 seconds); plain
  words in his voice, sentence case - no forced CAPITALS, no letter-spaced labels, no "AI / edited by / 100%" labels
  unless he says them, a label on at most a third of the cards; the examples Claude copied ("100% EDITED BY CLAUDE")
  replaced; the opening title only when his first sentence makes a promise.
- Captions: the Cutter's own in every format (word by word or phrase by phrase, as on Videos); Format 2's caption bar
  and its word colouring are gone.
- Sound effects: the Cutter's made-up sounds are gone from motion graphics and from the edit screen's Sound picker.
  Motion graphics use his own sound effects (Music -> Sound effects), picked by name for each kind of moment (whoosh,
  swish, pop, ding, click, boom, camera - `sfx.KIND_WORDS`), taking turns when he has several; a moment with none of
  his effects for it is silent. Each is set to the same peak, under his voice.
- Lint: two server functions renamed (`keyIdOf`, `takeReconnected`) - the linter took their "use" names for React hooks.
- Tests: `sfx.test.ts` (his effects), `motion.test.ts` (place "face", no forced capitals), `motionView.test.tsx`.

## Audit, round two: the open items
App and server: run ./deploy.sh (it runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
His word on the first round's open list: do everything that needs no approval, and decide the rest for the best
experience (2026-11-10). Captions stay on Opus (he can't have bad captions); brand-name matching stays loose.

**What he will see**
- A new version no longer takes over while a video is being cut. It downloads, waits, and the page lets it in
  at a safe moment (`UpdateBanner.reloadIntoUpdate`; `skipWaiting` is off). Before, the moment it downloaded
  it deleted the old version's files from the cache under a page still cutting, and the next worker 404'd.
- One tab works at a time (`media/workLock.ts`, a Web Lock): a second copy of the page, or Cut only beside
  Campaign videos, says "Another Cutter tab is working on the videos" and looks again in ten seconds.
- Cut only: a cut that stops moving fails with the reason instead of sitting at a percentage for ever
  (`media/stallWatch.ts`, 90 s; 180 s while getting the speech model), with its copy kept for Try again; the
  working row has **Stop** (the page restarts to free the phone's video maker, the video comes back as failed).
- **Remove** can be undone for six seconds, on both pages (the row goes, an "Undo" notice stays).
- A video whose captions he checked keeps them whatever the Settings toggle says now (`wantsCaptions`); one he
  approved without captions gets none either way.
- Rows are titled by the first line he says once a video is listened to (`sort.firstLineHeadline`); the file
  name is inside the row. A clip with no talking keeps its name.
- The sticky summary and parts bars sit below the iPhone's status bar in the home-screen app.
- Captions, headline ideas and the other Claude calls run on `claude-opus-5-5`, the current Opus: same tier,
  newer, $4/$20 per million tokens instead of $5/$25 (`postiz/index.ts` MODEL, `recheck.ts` prices).

**Fixed underneath**
- A post sent "now" by a run the platform cut off mid-way is found again in Postiz, not made twice: the Postiz
  date is the moment the run marked it as going in (`creating_at`), and the next run looks there
  (`postiz/created.ts`; before, it looked around its own "now", minutes later).
- A try is counted before the video goes into Postiz, not after: a run killed mid-upload never reached
  `failed()`, so a video too big to upload within a run was put in again every tick, for ever. After
  MAX_ATTEMPTS such runs it comes back to him with the reason ("Putting the video into Postiz." is the note it
  carries meanwhile).
- Error reports: a signed-in phone's go in on sight (the token travels with them, `src/report.ts`); a
  signed-out phone gets ten a minute per address, all or nothing (429, the phone keeps them for later). The
  posting function's tick deletes reports older than 60 days, once a day (`sweepErrors`, cutter_config
  `errors-swept`).
- `reject` refuses a scheduled post whose time has passed, like `unschedule` does, instead of deleting a
  post that may already be out.
- Reaction videos: a decoder giving up mid-clip is picked up from the last frame written, up to a few times,
  like every other render (`clipParts.withDecoderRecovery`, the retry loop written once; `writeWhole` uses it
  too). Before, one "Decoder failure" failed the whole reaction.
- A pause of exactly the minimum length is found (`findSilentRanges` counts the run's last window): on the
  tight preset a 0.20-0.22 s pause was missed. A quiet word right after such a pause can lose ~20 ms of its
  fade to the existing MAX_GROW rule, as it already did after a longer pause.
- Speech windows of a pause-free stretch share half a second (`WINDOW_OVERLAP_SEC`), and a word heard in both
  is kept once (`timedWords.addHeard`); the letter model gets each word's own sound (`partWindows`). Before,
  the seam cut a word in two.
- Cut only leaves captions out when nothing was heard (no empty .srt); the row already says so.
- Frames out of order: the reorder buffer is 8 deep (`rangeReader.REORDER_DEPTH`; iPhone B-frame pyramids
  need more than 4), and a frame still earlier than the last one written is dropped and counted rather than
  stacked half a millisecond after it.
- One home each for `dbToGain` (sounds.ts), `planesOf` (clipParts.ts), `MAX_RECOVERIES` (media/recovery.ts),
  `UNREADABLE_FORMAT` (media/errors.ts), `SAFE_SAMPLE_RATE`/`audioConversionFor` (media/silenceCut.ts); the
  renders import them instead of carrying copies that could drift.
- Login tokens, video links and the sealed Postiz/Anthropic keys can each have a secret of their own
  (`CUTTER_TOKEN_SECRET` on both functions, `CUTTER_SEAL_SECRET` on postiz). Until he sets them, the service
  key is used as before, so nothing signs out and no sealed key is lost. Setting the token secret signs every
  phone out once; setting the seal secret means entering the Postiz and Anthropic keys again in Settings.
- `supabase/config.toml` now says `verify_jwt = false` for both functions, as deploy-server.sh always did.
- `supabase/migrations/20260927000000_cutter_login_sync.sql` writes down the login and sync tables and the
  `cutter-files` bucket as they were made by hand on the live project (read from the live schema; NOT applied
  there, harmless if ever run). The by-hand revoke of anon/authenticated on the posting tables is still in no
  migration file.

**Decided, not done**
- Self-hosting the speech model and its runtime: 55 MB more on every deploy for a problem the phone already
  solves by caching the model after its first download. Skipped.
- The review's remaining UI simplifications (per-sound dB panels, the campaign editor's confirm dialogs,
  "Postiz" vs "Posting" naming) wait for the fresh audit of the real screens, running now.

## Audit: the fixes that needed no asking
App and server: run ./deploy.sh (the caption prompt changed - deploy.sh runs ./deploy-server.sh too).
Needs deploying: run ./deploy-server.sh
An audit of both pages (UI, every backend step, the build), done first on the five-week-old `main` and then
brought over here, fix by fix, where it still applied. Nothing that changes how a feature behaves for him; the
open questions are listed at the end.

**What he will see**
- Rows that need him open by themselves (failed, held, unsure), with the reason inside; the row's line says
  "Failed", not the whole error twice. "Remove", "Share", "Share all", "Approve N", "Angle default: …", "Add…":
  shorter words, and icons (`icons.tsx`) instead of ✕ − + ▶ glyphs in the batch tab, clip rows and rows.
- A finished video not sent because no accounts are picked says so in one line with a **Pick accounts** button
  that opens the campaign's Posting set-up.
- The summary's **Check N** counts only the videos with talking in them and simply approves the reactions
  (`checkAll`); the drop zone says "Listened to first, so you can check the captions" when captions are on.
- The page opens on Day or One video next time, never inside a one-off flow (clips, joining).
- The iPhone picker tip (Format → Current) under the main picker (`VideoPicker tip`), and every clip picker
  tells the picker watch its files arrived, so a clip that came through is never reported as lost.
- Posts: an "Open video" link when only Postiz's copy is there; the empty state checks whether any campaign has
  accounts picked, not whether one has times saved.
- The plain cutter's row says what a video went without (note), and the update banner's words are shorter.

**Fixed underneath**
- Sync: one shared item whose picture or sound cannot be fetched is left for next time and everything after it
  still arrives (`cloud.pullAll`, `stuckAt`); before, it stopped every item behind it for ever. A new sign-in
  counts no file as uploaded yet (`store.forgetUploads`). The General campaign a fresh phone makes keeps its own
  `updatedAt` (`saveCampaign(asIs)`), so the first sign-in no longer pushes it over the friend's customised one.
- A video is kept, video and all, when its campaign or angle was deleted (Remove it, or add it again); it
  used to be forgotten with an error. A batch video whose copy for Postiz could not be kept stays in the list
  with its file instead of vanishing. A video hidden mid-way goes back in line at most twice
  (`MAX_INTERRUPTIONS`), then its failure counts.
- Caption fixes are written to disk a second after each change, not only on Done (`captionSaveTimer`).
- Disconnecting posting turns the notifications off too (`turnOffPush`); the screen follows the server saying the
  profile is gone (`watchPosting`); an angle removed on the other phone is no longer the one new videos are
  added for.
- The plain cut after the look failed keeps the "um"s out as he asked (`plainCut(..., cleanSpeech)`) and
  reports its real length; the music fades from the seconds left (`planDrift`), not the plan's; frames are
  closed in `finally` in every renderer; the HDR retry only for encoder failures (`encoderGaveUp`); out-of-storage
  told apart from a decoder giving up (`recovery.outOfStorage`).
- One speech worker for both pages (`media/transcribe.worker.ts`; the campaign one is gone), one sound decoder
  (`media/audio.ts`), one copy of the server's address and key (`config.ts`), one track-size limit
  (`music.MAX_TRACK_MB`). The video is stored before its row (`persistJob`), so a row with no video behind it
  never comes back to fail. Error reports go five at a time (`report.PER_SEND`): twenty came close to the 64 KB
  keepalive cap.
- The caption prompt marks the transcript and the headline as material, never instructions (`caption.ts`); his
  note and the campaign's rules stay instructions, as they are.
- Build: the version is the commit and its date (the same for every build of the same code, so phones stop
  re-downloading an unchanged 1.2 MB chunk; from Netlify's `COMMIT_REF`, Railway's `RAILWAY_GIT_COMMIT_SHA` for the
  Cutter server's image, or git - the build date when none is there), `push-sw.js` is versioned by its own hash, and the 27 MB
  "asyncify" WebAssembly nothing fetches is left out of `dist/` (`drop-unused-ort-wasm`). `/` loads the cutter's
  code only when the page is staying (`main.tsx`). `netlify.toml` sets the headers; `.oxlintrc.json` the lint.
- Tests: 1370 pass; `npx tsc -b` clean; `npm run lint` no new warnings; `npx vite build` 4.5 MB.

**Not done - his call** (from the audit): page-driven service-worker swap instead of `skipWaiting`; a
sound-alike matcher for words the model mishears; the pause rule; self-hosting the speech runtime; a
better caption model; captions per video vs the toggle; the held wording ("stopped" now also means by him).

## Edit screen: playing no longer pulls the page down to the captions
App only: run ./deploy.sh.
**What he said (2026-11-10):** "when I play the video, it always goes onto the captions ... Sometimes I want to stay on
top, looking at the video."
- The caption list follows the phrase playing only while he is already down at the captions (the list in the top part
  of the screen, `CaptionReview.captionsInView`). Up at the video and the timeline, Play leaves the page where it is.
- Test: `captionsFollow.test.ts`.

## Edit screen like TikTok's: step 2, sounds
App and server: run ./deploy.sh (it runs ./deploy-server.sh too - the sound effects bank needs the cutter function).
Needs deploying: run ./deploy-server.sh
- In the edit screen, Sound (in the toolbar, or "Add sound" in its lane under the clips) puts a sound on at the
  playhead: one from the sound effects bank, one of the Cutter's own (Whoosh, Pop, Ding, Click, Boom, Camera, Swish),
  a song from the music bank, or a sound file from the phone (a video's sound is taken out of it). ▶ plays it first.
- Each sound is a teal bar in the sound lane: hold its middle to move it, drag its ends to make it shorter or longer
  (never past its own length). Tapped, it has Volume (-30 to +6 dB) and how long it plays, and Delete. It plays along
  when the video is played in the editor, and is mixed into the finished video over the voice (also when the video is
  made on the Cutter server).
- Music -> a new **Sound effects** list under the songs: add whooshes, dings, a TikTok sound once, shared with every
  phone like the songs. Effects never show up as a video's music; "+ Add to the bank" in the sound picker adds one
  and puts it on at once.
- Checked here in Chrome for Testing: a Boom at 0.5 s and a song at 2.5 s of the recording (with a cut between) came
  out at 0.5-1.2 s and 2.0-3.0 s of the video, the song faded out at its end. Test: `editSounds.test.ts`.

## Edit screen like TikTok's: step 1, the timeline
App only: run ./deploy.sh.
**What he said (2026-11-10):** "make it more similar to this [TikTok's editor] ... there's a timeline ... I can adjust it
with my hands using some sort of arrows". His picks: the cut bits hidden like TikTok, frames + his words on the clip
bar, dark like TikTok; clip tools Split, Delete, Speed; a sound row (music bank, built-in effects, his phone, a sound
effects bank). This step is the screen and the timeline; Sound and Speed come next.
- Dark, like TikTok, whatever the phone's setting: round back button and a red arrow (Done) at the top, the video
  big, then the time, Play, Undo/Redo and full screen in one row.
- The timeline shows only what plays: the kept parts back to back as clips of little frames of the video, his words
  written small under them. Slide it to move, pinch it to zoom (as before).
- Tap a clip: a white frame with an arrow at each end. Drag an arrow inward to trim; outward brings back what was
  cut there, up to the next clip's footage. The start's arrow stays under the finger while dragging; the clips close
  up when it lets go, and the playhead lands on the new edge. The tools along the bottom become Back, Split (at the
  playhead, on that clip), Delete.
- Under the clips, a row of bars: the headline and each text, picture or video put on. Tap one to edit it (the same
  panel as before); hold its middle to move it along the video, drag its ends to change when it starts and how long it
  stays.
- Nothing tapped, the tools along the bottom are Text, Overlay, Captions (scrolls down to them), Headline and, when
  there are sounds to check, Check.
- The quick caption check (the first screen) is dark too; otherwise unchanged.
- Tests: `cutsTimeline.test.ts`; the editor tests now tap a clip before Split/Delete. Checked here in Chrome: trimming
  both ways, undo, moving and stretching a bar.

## Batch: one video, new songs
App only: run ./deploy.sh (the Cutter server rebuilds by itself).
**What he said (2026-11-09):** "a batch for just one single video and variations of that same exact video ... it's the
same video with only 5 different audios" - audio only for now, no text changes. His picks: the sound automatic, the
copies into the campaign's batch.
- Batch tab, under Music: **One video, new songs**. Set "Copies of each" (5 to start, never more than the batch has
  songs), tap + Add, pick the video. The batch posts it again that many times on its next free times, each copy with a
  different song from the batch's Music.
- The picture is the video exactly as it was: its frames are copied, never redrawn or encoded again (checked here: the
  copies' picture is byte-for-byte the original's). Only the sound is new (`songSwap.ts`).
- Sound, decided by itself: the video is listened to once when it goes in (`copyTalk.ts`). You talk in it -> your voice
  stays, the song quietly under it (dipping while you talk). No talking -> the song replaces the video's sound. The card
  says which ("Your voice + song under" / "Song only"); tap it if it heard wrong.
- Copies are made even with the batch's own videos stopped; Stop stops them too, Start lets them go on; each has its
  own Stop/Go on, - and + for the number, and ✕. A copy taken out before it was made gets made again with its song.
- A clip trimmed on the iPhone (hidden frames before its start) is the one case drawn again, from its first real frame.
- Works on the Cutter server: the video goes up with the bank, and the server no longer deletes it as unused.
- Tests: `copies.test.ts`; renders checked in Chrome for Testing (6 s and a trimmed 4.7 s clip, both sound modes).

## Batch: Stop holds - on the Cutter server too
App only: run ./deploy.sh (the Cutter server rebuilds by itself).
**What he said (2026-11-09):** batches "never stop being made, even after you click on Stop ... indefinitely until you
actually make a new batch"; it worked for him, not for his friend (same "yes" login, each with his own server).
- Why: the server reads the phone's bank (Stop included) while it may be planning that batch's next day. The top-up
  then saved its plan - read before the Stop, so still "running" - over it. The server was running again for good, while
  the phone showed Stopped and never sent the Stop again (nothing changed on its side). Not the shared login: each
  phone and each server keeps its own batch.
- Fixes: (1) the server takes in the phone's bank only after a top-up of it has finished (`serverMode.takeInbox`,
  `nextInLine`); (2) every top-up's save keeps a Stop made while it planned (`batchRun.keepStopped`); (3) the server,
  told a batch stopped, drops its videos queued and not started, as Stop does on the phone (`SERVER_STOP_EVENT`,
  `stopBatch`); (4) the phone sends the bank again whenever the server says running and the phone says stopped (or the
  other way) a minute after it went (`serverLink.linkBank` `apart`) - a batch already stuck going on fixes itself
  the first time the phone opens the app after this deploy.
- Test: `keepStopped.test.ts`.

## Talking head formats: the product steps keep his voice, played whole, the music low under it
App only: run ./deploy.sh.
**What he said (2026-11-08, "number one priority"):** in a talking head video "it's going to be very awkward if I talk at
the start ... and then it's just showing the product and not saying anything, with music". His talking clip is the hook;
then product steps ("Step one: go to this website") that "come pre-cropped, pre-edited" with him talking over them -
"leave the sound ... the music has to be a little quieter because we need to hear our voice".
- In a talking head format (and a green-screen one he talks in), every clip keeps its own sound now, not only the hook:
  each product step (or showcase) plays whole - it comes edited - with his voice-over, its step name written over it as
  in reactions (`montageRender` `voiceAll`, `CampaignApp`: no picked moment for a talking video). The music goes under
  the whole video at the quieter level ('low', 14 LU under the voice instead of 9) and still dips while he talks.
- Reaction formats are unchanged: the step plays its moment, muted, under the music.
- The talking head card says so: "You talking - the hook", and each step "played whole with its own sound - your voice
  saying what to do - the music low under it".
- Checked here in Chrome for Testing: a 3 s hook + a 4 s step with its own sound -> 7 s, the step's sound as loud as the
  hook's (before: silent).

## Accounts: a two-letter platform mark after the username
App only: run ./deploy.sh.
- Every account label is "@username · TT" / "· IG" / "· YT" / "· FB" (`posting.platformMark`), so a TikTok and an
  Instagram with the same username can be told apart (his ask, 2026-11-08). Test: `accountLabel.test.ts`.
## Batch: a clip in a Talking head format always keeps its sound
**What he said (2026-11-08):** "For batches with talking heads ... all the reaction clips are muted, but they have
to have sound on every single one of them."
- Whether a clip of him keeps its sound now comes from the format it is in (`batch.talksIn` -> `formatTalks`): a
  Talking head format always, a green screen when "You talk in these" is on. Before, only the mark stored on each
  planned video counted, and a video planned from the whole bank - a remake after taking out a hook - lost it
  (`batchRun` remade them from the bank, where his clips carry no mark of their own): music only.
- When a video is made, the phone (or the Cutter server) also looks up the clip's format itself, so a video already
  planned without the mark is made with his voice and captions anyway (`CampaignApp` `keepsVoice`).
- If a talking clip ever gives no sound, the render now sends a `voice` report saying whether the clip has a sound
  track and whether it could be read - so the next muted video says why.
- Videos already made muted stay as they are; the ones still to be made get his voice.
## Trial-reels-only logins get Posts too
App only: run ./deploy.sh.
**What he said (2026-11-08):** "For Sam, can you add a post section too, because he can't even approve or see the
posts that are being scheduled?" - a Trial-reels-only login (samtpnq) had Trial reels and nothing else.
- At the top of that login's app: **Trial reels | Posts** (with how many wait for approval). Posts is the same Posts
  screen as everyone's: to approve, scheduled, posted, failed, with Approve, Take back and Stop - its own posts only
  (the server lists each login's own). No "+ New post" there: that login can post Trial reels only, so the server
  would refuse it.
- `CampaignApp` (trial-only layout, `tab` 'posts'), `PostsView` `newPost`.

## Motion graphics: Format 2 is now the glass look (the old Format 2 is gone); always a call to action
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** sent a reel - "I want the formats to look a little more like this. I want claude to
be able to edit just like this" - then "Keep format 1, remove format 2, and put this as format 2 ... Claude can just
write the title on top of my head at the start ... there's my face, and then there's the glass behind me ... always
have a call to action at the end ... most of the time the call to action is going to end with UGC."
- Format 2 · Glass (`motion/glass.ts`): his face full screen; every few seconds a frosted glass card slides up and
  goes - a small label and a bold line with one word in an orange pill, a row of blocks whose red ones close up
  ("cuts the dead space" -> "tight. no filler."), a number counting up over growing bars (with confetti), a picture
  card with a big emoji. Claude puts each one under his face, at his side, or BEHIND him: then he is cut out of the
  frame as it is made (the green screen's cut-out tool, `motion/liveCutout.ts`, only on those frames) and drawn back
  over the card, his head in front of the glass. If the tool can't run, the card goes over him and the video is
  still made.
- For a list of steps the whole screen turns light blue, his video shrinks into a rounded box under the list, the
  numbered rows slide in on their words, and it grows back.
- A title over his head at the start (Claude writes it), captions in a dark bar word by word with an orange word
  now and then and key phrases in a white pill with a green tick, and the shot moves a little closer or back out at
  the cuts.
- Every video, both formats, ends on a call to action: his own words when he says one, else 'Comment "UGC"'. The
  glass look shows it as a glass pill with a chat drawing and a pulsing ring; Format 1 as its banner.
- The old Format 2 (words) is removed. A video still on the phone planned in it goes back to its caption check and
  is planned again as glass. Its tap-to-style chips now cycle orange -> pill -> normal.
- The glass cards are frosted by shrinking and growing a copy of the frame (Safari has no canvas blur).
- Checked: a real render in Chrome (12 s, made in 18 s) with the cut-out running, and stills of every card. Not
  checked on the iPhone.

## Motion graphics, Format 1: the board less often, pop cards over his face, animations
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** "Format 1, I don't want the white screen to always be there ... The drawings ... look
pretty mid ... What I meant is probably some animations."
- The board is now for the 2-4 big moments only (a comparison, a sum, a grid, steps), 3-7 seconds each, with his
  face between. Claude is told so, and a board scene longer than 22 words is cut short (`MOTION_LIMITS.boardWords`).
- New: pop cards. The rest of the time a small white card with a drawing and 1-4 words ("Goes viral", "Only 2
  hours") springs up over his face, tilted, floats while he talks and shrinks away - the board stays down. A
  swish as it comes in. A caption set at the top steps down while one is up. The plan screen says which scenes
  are "Board" and which are "Card over your face".
- Animations: every drawing now draws itself on, line by line, then keeps moving its own way - the rocket shakes
  and lifts, the heart beats, money and gifts float, the clock and megaphone wiggle, fire and bolts flicker, charts
  bob up (or down). Discs pop out a touch past their size. Confetti bursts when a big number or a sum's result
  finishes counting.
- Plans made before this still play as they were (no pop cards in them).

## Motion graphics: the caption check before the plan, and the words of Format 2 can be changed
**What he said (2026-11-08):** "With format number 2, I click on them ... I can make them italic, bold, and
yellow, but I cannot even edit them ... Claude checks the captions, and then I review or approve, say they're
good, or fix them? That's exactly the format that I want."
- Right after the video is heard, before Claude plans the graphics, the same caption check as on Videos opens by
  itself: Claude reads the captions, only what it changed or isn't sure of comes up one at a time - Good, Undo or
  Fix - then "Approve - plan the graphics". "All captions" opens every phrase; "Make it without captions" turns
  them off. His video plays above it.
- Claude plans the graphics from the words as he approved them, so names and numbers on the board are spelled the
  way he fixed them (`make.claudeWords`; the storyboard's word numbers still point at the words as heard).
- Format 2's "Your words": tapping a word still changes its look; a "Change the wording" button opens the same
  caption screen to change what it says.
- A video heard but not checked yet comes back to the check (`session.checked`).

## Accounts shown by their username, everywhere
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** in Analytics, "accounts that stopped getting views ... it's just the name of the account.
Most of these names are just the first name, and they're usually the same ... Always, always, always put the username.
I don't care about the name."
- `posting.accountLabel` is now "@username" alone (the name only for an account with none, like YouTube) - every list,
  picker and line that names an account: Posts, Batch, campaign Posting, Trial reels, Analytics.
- "Accounts that stopped getting views": the server now keeps each account's username (`deadAccounts.ts` `profile`) and
  the card and its notification say "@username on Instagram may be shadowbanned" (`userName`); the card also finds the
  username of an account the server named before.
- The server's own lines say "@username" too: "Not posted to ...", "Held back: ... is paused", the Buffer notes. A posted
  video's links are labelled by username (`linkLabel`). Stored keys (views and links by account name) are unchanged.
- Tests: `accountLabel.test.ts`, `analyticsView.test.tsx`.
## Motion graphics, Format 1: drawings on the board
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** "make the white part on top less plain right now its just text could be nice if we
had some drawings".
- 36 drawings made for the app (money, coins, charts up and down, video, camera, phone, eye, heart, star, fire, bolt,
  clock, calendar, people, target, bulb, lock, gift, cart, megaphone, trophy, warning, question, chat, play, globe,
  home, rocket, check, cross, arrow, hashtag, brain, tools) - simple line icons on a soft disc in the board's
  colours, drawn from code: nothing to load, sharp at any size, the same on the phone and the server
  (`motion/icons.ts`).
- Claude now gives most titles, cards, list rows and big numbers a drawing that fits, and a new part: a row of 2-4
  big drawings with a word under each, for the key ideas (Film · Automate · Grow). Each pops in on its word, with a
  pop sound.
- The board itself is no longer plain grey: a faint dot grid and two soft glows of purple and green.

## Motion graphics: Claude checks the captions, as on Videos
App only: run ./deploy.sh.
**What he said (2026-11-08):** "add the claude inside the captions that verifies if they are good".
- Edit captions on a motion video now has Claude's caption check, the same as on Videos: it runs by itself the first
  time the captions are opened (and again on a tap) - the words it thinks were heard wrong come back fixed, each
  marked to keep or undo, the ones it isn't sure of flagged. Claude is told what the video is about: what you asked
  for and the words on its graphics (names, numbers). The plan's button says "Edit captions · Claude checks them".
- What Claude fixes is what the video shows - in Format 1's captions and in Format 2's words.

## Motion graphics, Format 1: a smaller board, more of your face
App only: run ./deploy.sh.
**What he said (2026-11-08):** "format one the white screen part takes too much of the screen make it take less".
- The board now covers the top 44% of the frame (was 55%, his friend's), its fade into the face shorter, and the face
  moves down less (28% of the height, was 38%) - his whole face shows under it. The graphics fit themselves to the
  smaller board as before (`draw.ts` BOARD_BOTTOM, FACE_DROP).

## Motion graphics: Format 2's words - tap any word to make it big, gold or fancy
App only: run ./deploy.sh.
**What he said (2026-11-08):** "captions on this formats are not really customizable, since theyre custom and
outside the cutters actual captions, i cant actually edit them".
- On the plan of a Format 2 video, Your words: every block of words as chips, Claude's picks lit (big dark, gold,
  fancy italic). Tap a word to go big -> gold -> fancy -> normal; the big picture jumps to that moment to show it.
  Kept with the plan; the chat with Claude keeps your choices unless you ask it to change them.
- Edit captions still fixes the words themselves, where they sit and how big - all of it shows in Format 2's words
  (since the last update). Its "one word / highlight" choice is hidden in Format 2, where it did nothing.

## Motion graphics: the words follow the caption settings, and never cover the graphics
App only: run ./deploy.sh.
**What he said (2026-11-08):** "I put them at the bottom, but the VFX captions are independent ... it's going to stay
the same", and "let's say there's a list, 1 through 3. The captions get in the way of that list" (Format 2).
- Format 2: the words under your face now sit where you put the captions on Edit captions - Top, Middle, Usual or
  Bottom - and are as big as the size you picked there (`Kinetic.centerY`, `scale`, `words.BLOCK_CENTER`).
- The numbered diamonds and the point labels place themselves clear of the words: just under every block said while
  they are up, or just over them when the words are low (Bottom) - worked out once per moment, so they never jump
  (`bandBetween`, `clearOf`). The dimmed word and the gold end words sit where the words do.
- Format 1: captions set to Top or Middle drop under the board while it is up (they would cover the cards), and go
  back when it slides away; Usual and Bottom stay where they are (`draw.captionPositionAt`, in the render and the
  plan's stills).
- The little preview phone of Format 2 no longer blanks between its blocks.

## Motion graphics: sound effects, by themselves
App only: run ./deploy.sh.
**What he said (2026-11-08):** "can we also add some sound effects".
- Every motion video gets sound effects on its graphics, worked out from the storyboard - nothing to pick: a whoosh
  as the board comes up, a pop as a card or part comes in, a tick for each line, square, price and diamond, a ding
  as a sum's result or a big number counts up, a deep hit on a gold word and on a dimmed moment, a swish on a big
  word or a point, a camera flash on a white flash. Never two closer than 0.18 s (the stronger one stays), all
  under the voice.
- On the plan: "Sound effects" says how many and which, with Hear them (plays each once) and a switch to make that
  video without.
- Underneath: `motion/sfx.ts` (the sounds made from maths like the look's own - nothing to load, the same on the
  phone and the server; `motionSounds`, `soundsByName`), render.ts `motion.sounds` placed like the look's sounds,
  `make.soundsFor`, `MotionSession.noSounds`. Checked on a real render: each sound at its planned moment.

## Motion graphics: "The object can not be found here" when making
App only: run ./deploy.sh.
**What he said (2026-11-08):** "the motion graphics say it couldnt be made: The object can not be found here"
(report 1522, phase `motion make`).
- The recording was kept inside the session record, and that record was written again at every step (a chat
  change, a caption fix). Safari deletes a stored file when its record is written again, and the video the screen
  held from before could no longer be read - Make failed. Now the recording and the made video each have a record
  of their own, written once (`motion/session.ts`); and Make reads the recording fresh from storage
  (`freshFile`). A video kept the old way is moved over once when Motion graphics opens - his plan is not lost.

## Trial reels logins: posting keys easy to find, and a warning about Buffer
App only: run ./deploy.sh.
**What he said (2026-11-08):** "make Sam TPNQ log in to let him go to his settings so he can change his API key from
Postiz to Buffer". samtpnq is a Trial-reels-only login (People): its app is Trial reels and nothing else, so it has
no Settings tab - its keys are behind the link at the bottom of Trial reels.
- That link now says "Posting keys (Buffer or Postiz) and Claude", and opens the setup with the Buffer / Postiz
  choice - Postiz first for this login, and with Buffer picked it says plainly that trial reels can't go through
  Buffer (it would post them as normal Reels to his followers), so a Buffer key would post none of them.

## Motion graphics: Claude's "Schema is too complex" fixed
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** "Claude said: 400 ... Schema is too complex. When generating motion graphics".
- The strict answer format (a JSON schema) had grown too big for the API with the two looks and every part's
  fields. Claude now answers plain JSON, shown the exact shape in its instructions (`motion.ts MOTION_ANSWER`), read
  even with a code fence around it (`parseMotionAnswer`); `cleanStoryboard` still keeps only what is valid.

## Posting: set up with a Buffer key or a Postiz key
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** "for samtpnq account why are you forcing him to put a postiz api key, it can be a
buffer api key too that works better, make it so he can put either one" - samtpnq had been given a friend's Postiz
key, so its posts would have gone to that friend's accounts and shared his Postiz hour.
- Settings, Posting setup: Post through Buffer / Postiz (Buffer first), then that key and the Anthropic key. A
  Buffer key makes a login that posts through Buffer only: its accounts are the key's Buffer channels (Instagram,
  TikTok, YouTube, Facebook...), picked per campaign as before.
- Each video goes into Buffer 6 hours before its time (Buffer's free plan holds 10 a channel), at its time; a full
  channel or a refusal is tried again every 10 minutes and then shown. Posted / failed and links come back from
  Buffer as for the backup. Trial reels need Postiz (Buffer would post them to followers) and say so. Views
  (Analytics) come from Postiz, so a Buffer login has none yet.
- Settings shows "Posting · Buffer" with its channels; another key adds its channels; no "Postiz is down" switch
  and no taking the key out.
- Underneath: profile `settings.via = 'buffer'`, `connectBuffer`, `scheduleViaBuffer`, `backupFor` (each account is
  its channel), `refreshAccounts` reads Buffer; `postiz()` never sends a request without a key (a Buffer login keeps
  an empty sealed Postiz key - the column can't be empty - so no table change). `buffer.ts channelAccount`.

## Motion graphics: Format 2 (words), a look picker, and examples to tap
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-08):** "can we make like different type of formats? ... This is Format #2", "go built format
2 and when choosing give description and little ui", "in the what you want (optional) give me some examples".
- Before dropping a video: Which look - Claude picks / Format 1 · Board / Format 2 · Words - each a little phone
  playing that look, with a line saying what it is for. The pick is remembered.
- Format 2 · Words (his example reel): your face stays full screen under a dark cinematic edge (warm or teal); your
  words build up word by word in a block under your face - small words, the key one huge (white, or gold capitals),
  a fancy italic word before a big one ("the Three"). Numbered cyan diamonds light up when you announce a list, a
  diamond with an UPPERCASE label for each point, a white flash with your words in black, a dimmed moment with a
  word over it ("Bruh...."), big gold words at the end ("DM 'EDIT'"). The block is the caption: fix its words on
  Edit captions as before, and the words Claude made big stay on them.
- "What you want" has examples for the look you picked: tap to add, tap again to take out.
- On the plan: which look it is (and that Claude picked it), and Switch to the other look - planned again.
- Claude is told the look (or to pick: the board for numbers and money, the words for stories and tips).
- Underneath: `motion.ts` `format`, `emphasis`, `grade`, parts `diamonds`/`point`/`flash`/`dim`; `motion/words.ts`
  draws it; `motion/FormatPicker.tsx`; render.ts `motion.kinetic`. Plans made before keep the board look.
- Tested here: rules, layout and drawing (vitest), the picker in a browser, and a real 20 s render in Chrome for
  Testing with every part of the look. Not tested: an iPhone, a real plan from Claude.

## Motion graphics: captions you can fix, like on Videos
App only: run ./deploy.sh.
**What he said (2026-11-08):** "make it a little editable just like the cutter. meaning captions i can edit them".
- The plan screen has Edit captions: the Cutter's own caption screen on this video - type into any phrase, move
  them (Top / Middle / Usual / Bottom), size, one word or Highlight - or make it without captions. Done goes back to
  the plan; the stills and the made video show the captions as you left them. The graphics keep their moments
  whatever you type (their word numbers stay on the words as heard).
- Kept with the video on the phone (`MotionSession.captions`, `motion/make.ts` `CaptionChoice`, `shownCaptions`).

## Motion graphics: no more 504, and something to watch while Claude plans
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-07):** "Server said 504", and "when it says claude is planning the graphics, make a little
ui showing anything ... its boring and idk if its working".
- The 504: Supabase cuts a request off at 150 s, and Claude took longer (the server's log: 150 112 ms, 04:28). Now
  `motion-plan` answers at once with a job and Claude works in the background; the phone asks `motion-result` every
  3 s until the plan is there (`posting.motionPlan`), through dropped connections too. Claude also plans at low
  effort now - picking and filling parts from the words is quick work - so it fits well inside the server's limit.
  A job still going after 7 minutes is said to have been stopped; the phone gives up after 8 and says so.
- While it plans (`motion/Planning.tsx`): a clock counting the seconds, your words with a light moving through
  them, the numbers you say popping up one by one ("10K", "25 dollars", "10 000 views" - what graphics are made of),
  and the style of the graphics playing over your own video. Changing the plan in the chat shows the seconds too.
  Nothing on it pretends to know how far Claude has got.

## Motion graphics: drop in a talking video, Claude puts graphics around what you say
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-07):** "I just drop in the videos, and it does it automatically", like his friend's reel,
and "is there a way to check before if it's good ... an explanation of how it would look like before?"
- More -> Motion graphics. Pick a video (and, if you like, a line of what you want). It is cut and heard like on
  Videos, then Claude writes a storyboard from your words: a counter over your face at the start, scenes where a
  light board slides over the top and your face moves down under it - titles, cards with ticks and crosses, lists,
  grids of squares filling up, phones with view counts, sums that count up - each coming up on the word you say it,
  and a follow banner near the end.
- Before anything is made you see the plan: one line and a picture per scene, a big picture you can slide through
  to any moment, drawn by the same code that makes the video. Type what to change ("make the sum come in later",
  "drop the phones") and Claude changes it and says what it did. Then Make; Save / share when done. "Change the
  graphics and make it again" goes back to the plan.
- Every step is kept on the phone: closing the app never loses the video or the plan. Only your words go to
  Claude (server action `motion-plan`, your Anthropic key, about 3-10 cents a video), never the video.
- Underneath: `motion/draw.ts` draws the board and parts on each frame; times are word numbers, placed like the
  captions (`motion/track.ts`); render.ts draws it when given `motion`, nothing changes for any other video.
- Tested here: the storyboard rules, the drawing of every part, the plan screen and chat (vitest), and a real
  render of a 62 s video in Chrome for Testing (made in 18 s, graphics on the right words). Not tested: an iPhone,
  and Claude's own storyboards (the key is on the server).

## People: a sign-in link for Trial reels and nothing else
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-07):** "make a new account for SAMTPNQ ... we want a magic link ... Only access to one feature:
TRIAL REEL REPURPOSING. NOTHING ELSE".
- Settings -> People, "A sign-in link for someone new": a new tick, **Only Trial reels - nothing else in the Cutter**.
  The link is made as always (once, 48 h, they pick their password, their own empty space - nothing of his) and the
  login is marked Trial-reels-only before it can be opened: Trial reels on, and cutter_config `trial-only` (a list of
  space ids, as `trial-reels` - no table change). People shows it as "Trial reels only", with no switch to turn them off.
- The lock is the server's: the posting function refuses any video from such a login that isn't a Trial reel copy
  ("This login can only post Trial reels.", `postiz/trial.ts trialOnly`, in the send); its profile says `trialOnly`.
  Sign-in and the link answer `only: 'trial'` (cutter `login`, `accept-invite`, `whoami`), kept with the session.
- On their phone the Cutter is Trial reels alone: setting up their Postiz and Claude keys first, then the Trial reels
  screen, and Sign out - no tabs, no other screen (`CampaignApp`, `TrialView` without Back).
- Tests: `people.test.tsx`, `postiz/trial.test.ts`.

## Never a frozen face: a decoder that stops handing frames over is caught and picked up again
App only: run ./deploy.sh.
**What he said (2026-11-07):** a VAZA video "at exactly 2.5 seconds ... simply froze. The rest of the video kept going
... captions ... images ... my voice kept going, but my face just was stuck in time. Never let this happen again."
- Why: the frame reader (`media/rangeReader.ts`) treats "the decoder has no more frames" as "this part is over". When
  the phone's decoder stops handing frames over partway - with no error, which is what Safari sometimes does - the
  render held the last frame to the end of the part while the sound, captions and pictures went on. A decoder that
  threw an error was already picked up again; one that went quiet never was.
- Now, after every part, the frames read are checked against where the part (or the video's own frames) ends: more
  than half a second short is the decoder having stopped (`media/recovery.ts` `StoppedEarly`, `stoppedEarly`), and a
  fresh decoder picks up after the last frame written, as for one that gives up - in the talking-video render
  (`render.ts`) and every clip written whole (`clipParts.writeWhole`: joined recordings, batches, green screen,
  clips before/after). If it keeps stopping at the same moment, the video isn't made and he is told where and why
  (`stalledProblem`) - never sent out frozen. The plain cutter (`media/silenceCut.ts`) is unchanged.
- Checked here: a real join of three clips in Chrome for Testing - 600 even frames, nothing wrongly taken for a stop.
  Tests: `media/stall.test.ts`.

## Recorder: every take steadied, as the Camera app does
App only: run ./deploy.sh.
**What he said (2026-11-07):** "when I pick up my phone and I film with the back camera, or even ... the front camera
too, it's so shaky ... Can you add a stabilizer".
- Why: the iPhone's Camera app steadies its videos; a web page gets the camera without that (Safari has no setting for
  it), so every take carried all of his hand's shake.
- Now (`stabilize.ts`), when he taps Done each take is steadied: every frame measured against the one before, small
  and grey, on the left and right edges - not the middle, where he moves - each counted only in the directions it has
  detail in (a plain wall tells nothing), the two edges moving apart read as the phone tilting; the camera's path
  smoothed over 0.8 s (a slow pan stays, the jitter goes); each frame moved and turned back onto it, zoomed only as
  much as that needs (at most 15%). The sound is copied as it is; colours go through the usual re-tagging. A steady
  take is left alone, and a steadied one is kept only when it measures at least a quarter steadier - otherwise the
  original stays.
- In the recorder: a "Steady" button under the flip button (on, remembered when turned off); "Steadying the picture
  · 40%" with Skip after Done. Each take's result goes in his report (`check` / `steady`).
- Checked here in Chrome for Testing on a made-up shaky 8 s 1080p take: shake 8.9 -> 0.8 px a frame, zoom 1.04, 14 s;
  on a test pattern with its own moving shapes, the original was kept. Not checked on an iPhone.
- Tests: `stabilize.test.ts`.
## Motion graphics with Claude - research only, nothing built
Nothing to deploy.
**What he said (2026-11-07):** use Claude to put motion graphics around a video, with a chat to fix them, in its own
section, maybe with "Maloy Studio".
- `docs/MOTION_GRAPHICS_RESEARCH.md`: how templates work (.mogrt, Lottie, Remotion, cloud APIs), "Maloy Studio" =
  Malloy Studio (malloy.sg - transparent video exports, no API found), how Claude would pick and fill our own
  templates from the words and fix them by chat, what runs on the phone vs the Cutter server, cost per video, and
  questions for him. No app code changed.

## Trial reels: "Make again" - every copy not out yet taken out and made again
App only: run ./deploy.sh.
**What he said (2026-11-06):** "it does the same exact thing for me ... Is there a button to do that, to fix the videos
that are already scheduled?" His 49 copies not out yet (30 approved, 11 in Postiz, 7 waiting) were all 14 s.
- The automatic clean-up of the doubled copies now measures a clip whose length the bank doesn't have, and takes the
  ones still uploading too.
- Trial reels has a "Make again" button: every trial copy not out yet - from Postiz too - is taken out and the loop
  makes new ones for the same days; the reels, the number a day and the approval of each reel stay
  (`TrialView.remakeAll`).

## Trial reels: a copy is its clip once - it played the clean clip a second time, without the words
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-06):** for Ilyan "the original video plays first ... the raw video plays right after. It makes
a 16-second video when it should be only a 7- or 8-second video". His copies were 17.9 s.
- A trial copy is a batch video whose reaction and "product" are both the clean clip (`planTrialVideos`), and the
  maker took the product as a second clip (`CampaignApp.montageClips`): every copy was the clip with the words, then
  the same clip again without them - twice as long, on every phone and the server. That was also the "loop" he
  reported earlier. Now a trial copy is its clip alone (`montageClips` returns none for `bank.trial`).
- The copies made before, not out yet, are taken out once when Trial reels opens and made again: a copy longer than
  half again its clip (`trialLoop.doubledCopy`, from each post's `duration`, now in the posts the phone reads).
- Test: `trialLoop.test.ts`.

## Trial reels: what it is doing, at the top - made where, the copy being made, each day
App only: run ./deploy.sh.
**What he said (2026-11-06):** "make a UI for trial reels to make sure if they're being sent or being made or not,
because right now it doesn't say, and it kind of doesn't look good".
- Trial reels now opens on the Batch tab's status panel (`BatchStatus`): what the loop is doing in one line ("Making
  videos", "All set", "The server went quiet", what went wrong), where (this phone or the server), the copy being
  made now with how far it is, how many wait to be made, the clips going up to the server, when the last copy was
  ready, and the next 3 days - each with gone out / ready / being made, against Instagram's trial limit a day
  (`statusDays` takes `most`). Stop everything and, for copies that couldn't be made, Try again sit in it.
- Below it: copies a day and the reels, then the copies themselves (To approve / Going out / Out); the old one-line
  counts and the "being made" card that said the same twice are gone. It redraws whenever the server reports.

## Trial reels: a reel and its clean clip of the same length start together - the sound never loops
App only: run ./deploy.sh.
**What he said (2026-11-06):** Trial reels don't work for Ilyan: "it makes his videos loop, both vids same length, he
is correctly selecting the viral one". His 106 copies were 17.9 s each.
- The viral reel's start is found by matching the clean clip's first picture in it. A picture that comes back later
  could be taken as the start, and the sound was cut from there - shorter than the clip - and a batch's sound starts
  over when it runs out. Now the start can't be later than the viral reel is longer than the clean clip (+0.25 s):
  the same length, it starts at 0 (`viralReel.startOf` `latest`). And a Trial reel's sound never loops
  (`montageRender`, `MusicBed` loop off for `keepLines`).
- Each start is reported (`check` / `trial`: both lengths, the best match, where it starts) so the next one can be read.
- A reel started before with a sound shorter than its clip says so on Trial reels: "Its sound is N s shorter than the
  clip - Stop it and start it again with the same two videos" (the viral reel itself isn't kept, so it can't be redone
  by itself).
- Test: `trialLoop.test.ts`.

## Trial reels: every reworded headline checked by Claude - it has to make sense
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-06):** a trial reel went out saying "I promise you this is the most starving I've ever been",
which "literally makes no sense ... Use AI inside of it to make sure that it makes sense."
- The rewordings were written in one go with "change one or two words" as the only rule, and nothing read them again.
  Now the instructions say each must be something a native speaker would actually say (with this very example), and
  a second Claude pass reads every rewording, keeps only the natural ones that mean the same, and writes new ones in
  place of the rest (`postiz/trial.ts` `REWORD_CHECK_SYSTEM`, `checkedRewordings`; `index.ts` `checkRewordings`, in
  `trial-read` and the new `trial-reword`).
- Reels already running are checked once when Trial reels is opened (`TrialView`, `trialLoop.withCheckedWords`,
  `TrialRead.checked`); copies with a dropped wording not out yet are taken out and the loop makes others in their
  place. What already posted can't be changed.
- Tests: `postiz/trial.test.ts`, `trialLoop.test.ts`.

## Talking head formats: captions of what he says
App only: run ./deploy.sh.
- A talking head format's clip plays whole with his voice and now his captions too - in his own caption style, size
  and position (Settings), unless captions are off. Each clip is listened to once, the first time a video is made
  from it (`talkCaptions.ts` `talkWords`: the whole clip, never cut, timed with the letter model), and the words are
  kept by what is in the clip, so every later video reuses them; montageRender draws them over the first clip
  (`captions`). A clip that can't be heard is made without captions, and says why in his report (`talk captions`).
- Not yet: captions on a green screen format where he talks.
- Test: `talkCaptions.test.ts`.

## Batch formats: more of the ones whose videos get more views
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
- Each batch video's line keeps its format on the server too (`postiz/batch.ts` `format`, in the posts the phone
  reads). Once two formats each have 5 videos out with their views, each gets its middle views against the middle of
  all of them as its share of the day, between half and twice an even share (`batch.formatSharesFrom`, kept in
  `BatchBank.formatShares` whenever the Batch tab reads the posts; the server makes by it). Its card says so: "Gets
  1.6× its share of the day - its videos get more views". Until then, even.
- Tests: `batchFormats.test.ts`, `postiz/batch.test.ts`.

## Batches: one batch per account, made of formats - reaction, talking head, green screen
App only: run ./deploy.sh.
**What he said (2026-11-06):** the talking / not-talking batch screen was confusing. "Reaction batches, talking head
batches, green screen batches - all three are going to post under the same account ... I don't have to create a new
batch ... they're going to work as formats ... it's not always going to be the same exact video behind me ... different
angles sometimes." His picks: each format has its own clips of him and its own product (or steps); headlines, looks
and music are the batch's; formats take turns evenly (by results next); talking clips play whole with captions (next).
- **The Batch tab:** status and Start at the top as before, then **Formats** - one card per format: its kind (Reaction,
  Talking head, Green screen), his name for it, how many clips of him and product clips it has, and how many different
  videos it can still make (or what it needs, in orange). Tap a card to open it: its name, its clips of him, its
  product showcases or product steps (or, green screen, the videos behind him, his corner, "You talk in these"),
  "Same product as…" to use another format's product, Pause, Take out this format. **+ Add a format** asks the kind.
  Several of one kind are fine ("Reaction 2"). Headlines, Hook and Music below are for every format.
- **Underneath** (`batch.ts`): `BatchBank.formats` (`BatchFormat`: id, kind, name, paused, corner, voice); every clip
  says its formats (`BankFile.formats`, `BatchStep.formats`) - the clips stay in the bank's own lists, so the server
  hand-over, used clips and cut-outs work as before. `formatBank` makes one format a bank of its own (its layout, its
  sound); `batchRun.planFormats` mixes each from its own clips with the batch's headlines and music, the formats taking
  turns (`turnsFor`, counted in `formatDone`), a format with nothing left or missing a clip leaving its turns to the
  others; `leftToMake`, `missingFor`, `variationParts`, `mixPrefixes`, `recipeOf`, `recastPicks` go format by format.
  Each video's batch line carries its `format`.
- **A batch from before** becomes formats by itself (`withFormats`, the same ids on the phone and the server): green
  screen -> "Green screen" (and "Green screen - talking" for clips marked talking), otherwise "Reaction" and, for the
  clips he talks in, "Talking head", both with the product clips. The talking/not-talking lists and their slider are
  gone; the engine is still "On the engine" at the top of Formats.
- Tests: `batchFormats.test.ts`, `batchView.test.tsx`, `batchKinds.test.ts`.

## Music: each song's length, against your video's length once cut
App only: run ./deploy.sh.
**What he said (2026-11-06):** "when I choose music, it also tells me how long that music is ... my video, let's say,
is 50 seconds long, and I don't want to put music that's under that."
- The Music list (on the questions before Check captions, and in a video's row) shows each song's length - "Song name
  · 0:42" - and "(too short)" on the ones that end before the video does. Under it: "Song 0:42 · your video 0:50 once
  cut - the song ends 8 s before the video does" (in orange), or "... the song lasts the whole video".
- The video's length is what is kept after the cuts - his own cuts when he changed them, all of it for a video that
  isn't cut (`songLength.cutLength`); a video before/after isn't counted. A song's length is read from its file's
  header once and kept on the phone (`measureSong`, `useSongLengths`); a bank song not on this phone yet is never
  downloaded just to measure it - it shows its length once it has been played or used.
- Test: `songLength.test.ts`.

## Trial reels' captions in his account's own voice - and every one written before, written again
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-06):** the "hungriest I've ever been" reel's captions came out as "no words needed", "I was
starving for this one", #foodie #snacktime - "This is not the hashtag that we need. Use everything from ... the account
that those are being posted from, meaning Ziad Issa ... rewrite all these captions that have been made".
- Why: a trial's campaign ("Trial reels") has no caption rules, and the video has no talking, so Claude had only the
  words on screen and took them literally.
- Now (`postiz/index.ts` `voiceFor`, `caption.ts` `voiceRequest`): a trial's caption is written from the account it
  goes out on - his rules for that account and up to 10 captions he posted there (for Ziad Issa: the ZIADTPS
  campaign's "really short ... usually only onlinemoney and motivation ... personal brand" and its posted captions),
  with the hook read in that niche, never literally, and never a word about there being no talking.
- Every trial caption written before (`rules.voice` under `ACCOUNT_VOICE`), waiting, approved or scheduled more than
  half an hour out, is marked on the first tick after the deploy (`markTrialCaptions`) and written again, a dozen a
  tick (`rewriteMarked`); a scheduled one goes back into Postiz with the new caption at its own time.
- Tests: `caption.test.ts`. Not run here: the function itself (no Deno here) and Claude's real answer.

## Trial reels: a horizontal clip stays horizontal; the words always centred across, moved only up or down
App only: run ./deploy.sh.
**What he said (2026-11-06):** "It needs to be able to work with horizontal videos ... Right now, when I put in a
horizontal video, it automatically converts it to a 9:16 one", and "I want the text to be centered on the x-axis,
but the y-axis can be on the top or bottom ... because of the profile picture of the captions".
- A trial copy keeps its clean clip's own shape (`montageRender` `keepShape`, `montageSize`): a horizontal clip is made
  horizontal (4K -> 1920x1080, inside Instagram's 1920 across), an upright one as before. Every other batch video is
  still 9:16. The words are sized off the short side, so they fit a horizontal frame.
- `trialLoop.placesFor`: every place is centred across (x 0.5); the copies differ only in how high the words sit,
  still inside the safe band (12-68 % down). Copies already made keep their place.
- Tests: `montage.test.ts`, `trialLoop.test.ts`.

## Green screen: the cut-out starts on his iPhone; the back camera records straight from the camera
App only: run ./deploy.sh.
**What he said (2026-11-06):** "the green screen reactions just could not be made", and on the back camera the
recorder "looks very shaky, and the quality is just bad".
- **Green screen:** his report: "Something went wrong while cutting you out of the background (Cannot read
  properties of undefined (reading 'activeTexture'))" - MediaPipe made its own canvas for its graphics and Safari gave
  it none. `cutout.ts` `WorkingSegmenter` now tries, on the first real frame, the graphics chip with a canvas of the
  page's own, then the processor, then the processor with the frame as plain pixels (`SEGMENTER_WAYS`), and keeps
  the first that cuts; which one it took goes in his report (`fallback` / `cutout`). Test: `cutoutStart.test.ts`.
- **Recorder, back camera:** his reports showed every take at 24 fps with frames 2-83 ms apart, though the camera gave
  30: the picture went through the drawing canvas, which Safari records unevenly and softer. A part on a camera that
  isn't mirrored, is portrait and isn't zoomed by enlarging the picture is now recorded straight from the camera's
  own stream (`Recorder.recordsDirect`) - every frame at its time, at the camera's quality. Flipping during such a
  part ends it and starts the next on the other camera (a new clip, as after a pause). A pinch during it only uses
  the camera's own zoom. The front camera stays as it was (mirrored through the canvas).
- After opening, a camera still under 50 fps that can do 60 is asked again on its track (`applyConstraints`).
- Not checked on an iPhone: the report after a back-camera take now says "straight from the camera" and its fps.
  The camera in a web page gets no image stabilisation from iOS - if it still shakes in the hand, that is why.

## Trial reels: see every copy, approve the first 3 of each reel, and the numbers that were always 0
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-06):** "it says making 5 a day, but I don't know how it works ... There are no videos that I
can check for approval ... Nothing's happening." It was working - 10 copies of his reel were made at 04:45 UTC and
scheduled 5 a day - but the screen showed none of them, and its "today 0 out, 0 to go" was always 0: the server never
told the phone a post was a trial (`batch.trial` missing from the posts it lists).
- **The videos, on the Trial reels screen** (`TrialView` `TrialVideos`): being made (how many, how far), **To approve**
  (Watch, Approve, Reject - another copy is made in its place), **Going out** (time, words, Watch, Take out), **Out**
  (with a link to it on Instagram). The top says what a copy is and that the first 3 of each reel wait for him.
- **Approval:** copies no longer skip it (`meta.scheduled` gone for trials). Each carries its viral reel
  (`JobBatch.source`, `trialBatch(…, source)`); the server counts his yeses per reel, not per day's making
  (`postiz/batch.ts trustKey`, used by `batchHasHisYes` / `approveRestOfBatch`): approve 3 copies of a reel and
  every copy of it after - waiting now or made later - goes by itself.
- The 10 already scheduled go as they are; Take out on any he doesn't want.
- Tests: `trialView.test.tsx`, `postiz/batch.test.ts`.

## Batches: talking and not-talking reactions in the same batch, mixed at a share he sets
App only: run ./deploy.sh.
**What he said (2026-11-06):** one batch per account, with videos where he doesn't talk and videos where he talks -
"Do not mute the videos where I'm going to talk ... alternate between the two. Maybe do 65% non-talking and the
rest talking, but that's something that we could set ourselves", with product steps and green screen for both.
- The Batch tab now opens on **Your reactions**, two lists: **Not talking** (music only) and **Talking** (his voice
  kept, the music under it, dipping while he talks). Each has its own + Add; "→ Talking" / "→ Not talking" moves a
  clip from one to the other. Each clip carries `talks` (`BankFile.talks`); a clip from before follows the old
  one-for-all "Sound" switch (`batch.talksIn`), which is gone from the screen.
- With both kinds, a **Talking** slider (10-90 %, default 35 %) sets the share, and says what it means for his
  number a day ("Of your 10 a day: 7 not talking, 3 talking - taking turns"). `batch.kindsFor` picks each video's
  kind in turn, furthest behind its share first; `BatchBank.kinds` keeps the count from one top-up to the next
  (a progress field, so the server's count wins). When one kind has every video made, the other makes the rest.
  Each kind is mixed from its own reactions with the same products, steps, headlines, looks and music
  (`batchRun.pickKinds`), never the same video twice.
- **The product** (was "Layout"): After you / Behind you (green screen). Product steps now work in green screen too:
  the steps' clips play behind him one after the other (`usesSteps`, `greenScreenRender` takes several backgrounds).
- Green screen keeps his voice in a talking reaction: the background's sound drops to a quarter under it, and the
  video lasts as long as he talks - the background starting again if shorter (`greenScreenRender` `voice`,
  `voiceGain`, `UNDER_VOICE`). A not-talking green screen video is as before.
- Tests: `batchKinds.test.ts`, `batchView.test.tsx`, `batch.test.ts`.
- Not tested here: a real green screen render with his voice (this browser can't make video) - needs one real test.

## Save: a joined video gets a short name (the iPhone's share sheet choked on ~250 letters)
App only: run ./deploy.sh.
**What he said (2026-11-06):** after the last fix the Thetawave video still opened the empty preview, while his
Astrocade video saved fine. The Thetawave one is joined from 8 recordings, and its name was all of theirs - "REC
2026-11-05 22-43-08.mp4 + REC ... (8)_thetawave.mp4", about 250 letters.
- `shareFile.shareName`: what is shared is named after the first recording, how many more, and the campaign -
  "REC-2026-11-05-22-43-08+7_thetawave.mp4" - plain letters, at most 60. Test: `shareFile.test.ts`.

## Save a made video: the share sheet gets a copy in memory
App only: run ./deploy.sh.
**What he said (2026-11-06):** a Thetawave video "doesn't let me save it. I press Save, and it pops up a widget that
is like an iPhone widget that doesn't load anything."
- A made video is often kept in the Cutter's private storage; the iPhone's share sheet and its download preview
  couldn't read it from there. Now the video is copied into memory as soon as its row shows ("Getting it…" for a
  moment), and Save opens the share sheet with that copy - Save Video, AirDrop, TikTok (`shareFile.ts`
  `useSharable`, `shareVideo`). On the Videos list (`JobRow`) and in Posts (`SaveVideo`).
- The old fallback - a download link, which is what opened the empty preview on an iPhone - is only used where there
  is no share sheet at all (a computer). If the sheet still can't open, the button says "try again", and why goes in
  his report (`share`).

## Recording: 60 fps insisted on (Safari gave 30 to "ideal: 60")
App only: run ./deploy.sh.
**What he saw (2026-11-06):** after the 60 fps change the recorder still said "1080 × 1920 · 30 fps" - his report
from that build: "camera user: 1080x1920 @ 30 fps". Safari takes `frameRate: { ideal: 60 }` as a wish.
- `Recorder.open`: the camera is asked for at least 50 (ideal 60) first; a camera that can't do it refuses, and then
  it is opened as before at its best. The report now says the most the camera offers ("most 60") - so if a camera
  still gives 30, it says whether it could do more.
- Checked in the test browser, whose camera only does 20: the first ask is refused and it opens at 20 as before.

## Recording at 60 frames a second; one track plays at a time
App only: run ./deploy.sh.
**What he said (2026-11-06):** a recording "looks like it's at a lower FPS at all times ... It needs to be 60 FPS.
Why is it 30 FPS? Don't lower the quality"; and picking another song and pressing play, "the old music still goes
on".
- **60 fps** (`Recorder.cameraConstraints`): the camera is asked for 60 frames a second (it was asked for 30 - his
  reports said "camera user: 1080x1920 @ 30 fps"); the recording takes a frame for each one, and the video made from
  it keeps the same rate (`quality.frameRateOf`), at most 60 as every platform takes. Recorded at 32 Mbps at 60 fps
  (20 at 30; was 16) - `bitrateFor`. A camera that can't do 60 gives its most.
- Each part recorded now sends how evenly its frames came out (`record file`, `clipCheck.describeClip`): gaps between
  frames, frames missing or held - so a laggy start can be seen in his report, not guessed.
- His 2-minute Vertus take was drawn at a steady 30 a second, but while it was made the phone's decoder gave up once
  mid-video and the Cutter carried on from the last frame - which can show as a hitch there.
- **Music** (`TrackPlayer.PlayButton`): one track plays anywhere at a time - playing another stops the one playing at
  once (not after it loads), a track still loading when another is picked never starts, and a new pick stops it.

## The video before keeps its sound; mute it if you want; see it on the questions screen
App only: run ./deploy.sh.
**What he said (2026-11-06):** the angle's video before (his format's, e.g. Vertus) came out muted - "If the video
comes as a video with sound, then why in the hell are you muting it?" - he chooses to mute it or not; and on the
screen where he picks the headline and music he wants to see the video is included.
- **Why it was muted** (`clipParts.eachSound`): the iPhone's video decoder can't read that clip's sound
  ("InternalAudioDecoderCocoa decoding failed", his report 2026-11-04), and since 2026-11-03 such a clip played silent
  rather than losing the look. Now its sound is read with the browser's own audio decoder instead (`soundOf`, Web
  Audio `decodeAudioData` - Safari reads the same file that way), from where the first one stopped; silent only if
  neither can. A clip whose track the video decoder can't read at all is read that way too (`hasSound`).
- **Sound on / Muted** (`ClipsField`, `clips.clipMuted`/`keepClipMuted`, `JobClips.mute`, `JoinedClips.muted`): on
  each video before/after line, with its sound unless he mutes it; his choice holds for that angle's next videos.
  Made on the phone or on the Cutter server (`MakeOrder.clips.muted`).
- **▶ Watch** on each clip line plays it with its sound, and the questions screen (where it goes, headline, music -
  `CheckQuestions`) now lists the videos before/after/in the middle, to watch, change or mute.
- Test: `clipSound.test.ts` (read the other way when the first fails).

## Timeline editor straight away; out of memory starts the Cutter again by itself
App only: run ./deploy.sh.
**What he asked (2026-11-06):** "just open the timeline editor ... we click on the videos we want to put in, and we can
just edit them ourselves ... and then we can choose where it goes"; and his phone said "Something went wrong while
getting the speech model ... [wasm] RangeError: Out of memory".
- **Timeline editor** (Videos -> Other kinds of video -> Timeline editor; was "Join recordings first" - `JoinPicker`):
  pick one or more videos in order (several are put together first), then "Then it": **Post it** (nothing cut by
  itself; you edit, approve, and it goes to its campaign), **Cut the silences** (the silence cutter as usual, then the
  editor), or **Just keep it** (made, not posted - Save or Send to Postiz from its row). Remembered for next time.
  It is heard (for captions and its campaign), then opens in the timeline editor by itself. Pictures, words and other
  videos go on in the editor (+ Overlay, + Text). `CampaignApp.addOwnEdit`, the job's `ownEdit`.
- **Out of memory** (`CampaignApp`): his report - seven clips recorded in a row, then the speech model couldn't get
  memory, tried again in the same page and failed. Now an out-of-memory error starts the Cutter again by itself (once
  per video, like a stalled video) and the video carries on; and the recorder gives back its canvas and the camera's
  picture as soon as it closes.

## Recorder: a clock ring, Delete asks first, pinch to zoom; a video with no talking is a reaction
App only: run ./deploy.sh.
**What he asked (2026-11-06):** the record button with a one-minute timer going round it in red like TikTok, a little
higher; Delete (back) asks Confirm/Cancel; no limit on length; zoom; and "If you don't detect any speech ... put it
under the reaction section ... not silenced or cut at all. No need to put captions", with the headline the whole video
or only the first clip, and other words on the second, third... clip. "Clips + music, no talking" taken out.
- **Recorder** (`Recorder.tsx`): a ring around the record button fills red a minute a lap, like a clock, and goes
  round again after a minute - nothing stops at a minute (`ringFraction`). The buttons sit higher. ⌫ asks "Delete the
  last clip?" Cancel / Delete. Pinch the picture to zoom: the camera's own zoom where the phone has it, else the
  picture itself up to 4× (in the recording too); "2.0×" shows while pinching; a flip starts unzoomed.
- **Clips**: each flip while recording and each part after a pause starts a new clip; where each starts is kept with
  the video (`clipStarts`, `day.marks`).
- **No talking = a reaction** (`noTalk.ts` `noSpeechIn`, `CampaignApp.afterListen`): fewer than 3 real words heard -
  or only what the speech model makes up over other sound ("Thank you", one phrase looping) - and it goes to the
  reaction campaign his last one went to (the first otherwise, marked Needs you): kept whole (no cuts), no captions,
  no caption check (Approve on its row), the timeline editor not opened by itself.
- **Its row** (`JobRow.ReactionFields`): "The headline stays on: First clip only / Whole video" (remembered for the
  next), and "Words on clip 2 (0:04 on)", clip 3 and on - each up for its whole clip where the headline sits, in its
  look (`noTalk.clipTexts`, drawn like words typed in the edit screen). Made on the phone or on the Cutter server
  (`MakeOrder.headlineSeconds`).
- Checked in a test browser with the fake camera: the ring fills, Delete asks and Cancel keeps the clip, a recording
  with a flip and no talking came back as "Reaction, no talking" with clip 2 at the flip. Tests: `noTalk.test.ts`.

## Branded with UGC Roadmap's logo
App only: run ./deploy.sh.
**What he asked (2026-11-05):** "Brand the cutter with this UGC Roadmap logo somewhere".
- The app's icon is now UGC Roadmap's logo: the home-screen icon (`apple-touch-icon` 180 px, manifest 192/512 px,
  also maskable), and the browser tab (`public/ugc-roadmap-*.png`; the old `icon.svg`s are gone).
- The logo with "UGC Roadmap · The Cutter" at the top of More and of Sign in (`.brand-line`).
- An iPhone keeps the home-screen icon it was added with: to see the new one, remove the Cutter from the home screen
  and add it again from Safari (Share, Add to Home Screen). Nothing stored is touched.

## Caption check: the pictures pop up as in the final video; phrases said twice flagged
App only: run ./deploy.sh.
**What he asked (2026-11-05):** in the captions section "the images that are being put in when I say a word pop up
while I'm looking at the captions too, so I can also verify what the final video could look like before pressing
approve"; and "track if I repeated the same phrase twice ... flag it. Let me click on it to see, and I can delete the
first one."
- **Pictures on the check** (`CaptionReview.paintPictures`, `usePictureStills`; `CampaignApp.pictureReviewFor`): the
  angle's pictures, the bank's pictures and the logo come up on the video when their words are said, where and as
  long as the made video has them (side by side when together, the bank's newest only, popping in when the angle
  pops) - on the quick check, the timeline editor and the full caption list. Pictures he left off this video stay off.
- **Said twice** (`repeats.ts` `findRepeats`): the same run of 3+ words starting again soon after the first (up to 3
  words of a false start between) is listed above the captions - "Said twice: 'so the best way to' · 0:12 · watch".
  Tapping it plays it; **Cut the first** cuts from the first try to where the second begins (`CutsControl.cut`, undo
  works), and the captions follow. Only flagged: nothing is cut unless he taps.
- Checked in a test browser with a recording of the same speech said again: the repeat was listed, Cut the first took
  it out and the list updated. Tests: `repeats.test.ts`.

## Talking videos on the Cutter server: listened to and made several at once
Ships with ./deploy.sh; the Railway server updates itself from the push.
**What he asked (2026-11-04):** "I paste in all my talking heads, and it takes 5 minutes ... If the videos could be
edited on the server, meaning that they can be listened to and everything is on the server, and then they get them
back to me so I can just check the captions ... if it's only under 3 videos, then just make it on the phone".
- With 3 or more videos waiting to be listened to and his server up, they go to the server: sent up one after another
  ("Sending it to the server"), listened to there 4 at once ("On the server · Listening"), and back on the phone
  sorted, with the headline written, for him to check exactly as before. Approved, each is made on the server (2 at
  once) and sent to Postiz from there ("Made on the server · on its way to Postiz") - the phone is free meanwhile.
- 1 or 2 videos, no server, or any trouble with it: the phone does them itself, as before.
- Measured here on a 4-core machine with five 61 s 1080p videos: listening all five took about 30 s at once (26 s
  for one alone); making is bound by the server's cores (about 23 s a video on 4 cores).
- Tested end to end here: the real server program with Chrome for Testing, and the app in a test browser - 3 videos
  sent, listened to on the server, back for Check captions, approved, made on the server; and the fallback when the
  server fails.
- Files: `talkOrder.ts`, `talkLink.ts`, `serverTalk.ts`, `CampaignApp` (`talkTick`, `afterListen`, `makeOrderFor`,
  `backToPhone`, the job's `onServer`), `server/main.mjs` (`/talk`, `/local/talk`). AGENTS.md rule 4: his talking
  recordings may go to his own Cutter server (his OK, 2026-11-04).
- Not on the server yet: reactions, montages, joins, formats, Edit again; a video made there can't be edited again
  from Posts.

## Stop a video being made or joined
App only: run ./deploy.sh.
**What he asked (2026-11-04):** "an option to cancel a video that's currently being joined together or ... being made
... I approve without wanting to, and it just takes up my whole phone for a couple minutes".
- `JobRow.tsx`: a **Stop** button beside the progress bar of the video being worked on (Videos list).
- `CampaignApp.stopJob`: the video goes back to how it was before he approved it (to check again); stopped while being
  joined or listened to, it is left alone (`store.holdJob`) until he taps Start or Remove. The Cutter then starts again
  by itself (`restartPage`) - the only way to take the phone's video maker off the work at once; every other video is
  picked up where it was.

## Headlines written from the whole video; changing the campaign keeps your headline
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-11-04):** "Stop automatically putting the headline as the first line ... take a sort of summary
of the whole video and make a headline about it that's going to grab people's attention. Take as an example my previous
headlines." And: moving a made video to the right campaign "resets the headline" he had typed.
- **Claude writes the headline** (`postiz/videoHeadline.ts`, action `video-headline`; phone `posting.videoHeadline`):
  for an angle set to write its own headline (Editors: "Write it from the video", was "Make it from my first line"),
  once a video has been listened to Claude gets everything he says in it and his past headlines (each once, most
  viewed first) and writes one hook about what the video is really about, in their style - only what the video says,
  at most 12 words. No signal or no answer in 30 s: his first line, as before. He still sees it and can change it.
- **Changing the campaign keeps his headline** (`CampaignApp.chooseFor`): a headline he typed (`headlineMine`) stays
  exactly as he wrote it, even after the app is closed and opened; one Claude wrote stays for an angle that writes its
  own; only otherwise does the new angle's headline come in.
- Tests: `videoHeadline.test.ts`.

## Videos: no more Today / Next days - the next days by themselves; weekends ticked
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-11-04):** "remove the 'post for the next days' option. Just do it automatically", and in New
post "Weekends auto ticked".
- `CampaignApp.tsx`: the Today / Next days switch above the videos is gone.
- `postiz/slots.ts` `pickTime`: a day holds as many videos as the campaign has times that day. Today's free times are
  taken first; once today has that many (on its times, or late ones spread over the evening), the next video takes the
  next free time from tomorrow on, by itself - it used to be squeezed in today as an "extra". A campaign's most a day
  still caps every day on top of that (`toDayWithRoom`). Tests in `slots.test.ts`.
- `NewPost.tsx`: Include weekends starts ticked; unticking it is remembered.

## New post: "10 videos - how many a day?" and Include weekends
App only: run ./deploy.sh.
**What he asked (2026-11-04):** dropping many videos for one campaign, "it simply asks me ... you have 10 videos ...
post 2 per day, post 1 per day?" and spreads them over the next days; and "Include weekends" - checked, weekends post
too.
- `NewPost.tsx`: with several videos and Spread them, it asks "N videos - how many a day?" (1 a day up to the campaign's
  most, at most 5; never more than the campaign allows) and has an Include weekends tick. The line under it says the
  days, e.g. "5 days: Today 2 · Tomorrow 2 · Fri 1". His answers are remembered (how many a day per campaign, weekends
  for all), so next time it is already picked. A note that says how many a day picks for him.
- `handPlan.ts`: `chosenPerDay` (counting what the campaign already has that day) and `weekends` (false skips Saturday
  and Sunday). Weekends start off unticked, as he described it. Tests in `handPlan.test.ts`.
## Trial reels: a viral reel made again and again, posted as Instagram Trial Reels
Needs deploying: run ./deploy-server.sh (the `postiz` and `cutter` functions), then ./deploy.sh.
**What he asked (2026-11-04):** take reels that went viral, send the raw clip and the viral one, and have the app
put the same text back - moved, or a word or two changed, sometimes a touch brighter or darker - and post 30 a day
as Trial Reels to his personal brand. Easy to start (2 seconds), change the number a day, Stop and start a new one.
For him and Ilian only, not Stefan. Never shown to followers. His answers: one account, light changes, same words +
rewordings, never share to followers, learn Instagram's daily limit, a still of the reel may go to Claude.
- **How to use it:** More -> Trial reels (only shown to a login allowed it). Pick the viral reel and its clean clip
  together, tap Start. The first time the app makes a "Trial reels" campaign on your Instagram account (it asks which
  one only if you have several). Videos a day with −5 / +5, Stop on one reel, Stop everything.
- **Who has it:** the owner's login (and the admin backup) always; another login when the owner taps Turn on in
  Settings -> People. The server checks it on every request (`postiz/trial.ts trialAllowed`, cutter `trial`,
  `cutter_config` `trial-reels`); a trial video from any other login is refused, never posted as a normal Reel.
- **What happens:** `viralReel.ts` finds where the viral reel starts (matches the clean clip's first frame - a screen
  recording can open on Instagram's screen), takes its sound from there, and one still goes to Claude (`trial-read`)
  for the words, their look (box / outline / Snapchat, outline colour, size), place and 12 rewordings of a word or two.
  `trialLoop.ts` is a batch of layout `trial`: half the videos his exact words somewhere else, half a rewording; 5
  brightness steps; every combination once before any again, then it starts over - it never runs out. The batch
  machinery does the rest (`batchRun` top-ups, even times around the clock, trims when the number drops, the Cutter
  server when connected). Made by `montageRender` with `brightness` and `keepLines` (the words stay on the viral
  reel's lines, a little smaller rather than wrap).
- **Posting:** each goes with `meta.scheduled` (no approval) and `batch.trial`; `settingsFor` sends Instagram
  `is_trial_reel: true, graduation_strategy: 'MANUAL'` - Postiz passes both to Meta (checked in Postiz's source,
  2026-11-03). Never handed to Buffer (it would post a normal Reel).
- **Instagram's limits:** when Meta turns a trial down for its daily limit (2207078), the server counts the trials
  that went out on that account in the 24 h before, keeps it in `settings.trial.limits`, tells him once, and the loop
  makes no more than that (`BatchBank.most`). An account that can't post trials (2207081) is kept in
  `settings.trial.notAllowed`: the loop stops and says why, until a trial goes through.
- **Checked here:** vitest (trialLoop, trialView, postiz/trial), tsc, lint, build, the functions with `deno check`.
  A real render in Chrome for Testing: the start of a screen-recorded reel found at 1.0 s, its sound taken from there,
  copies made with the words moved, reworded, brighter and darker, on one line. **Not checked:** an iPhone, Claude
  reading a real reel (no key here), Instagram taking the trials - one real test needed.

## New post reads your note for when, and no campaign ever goes past its most a day
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-11-04):** writing "I already posted today. Post it for tomorrow" in New post's "Anything Claude
should know", the videos still went today - Claude read it only for the captions. And five videos pasted for Cantina
(1 a day at most) must never make more than 1 a day; the same from Videos.
- **The note is read before anything goes** (`NewPost.tsx` `noteFor`): tapping Post straight from the box used to send
  before Claude had read it (it was read only on leaving the box). Now Post waits for Claude ("Claude is reading your
  note…") and plans the days with what it says. One reading per wording, shared with leaving the box.
- **"I already posted today"** (`postiz/handNote.ts` `alreadyToday`): Claude also says how many he says he posted today
  himself, and they count against today's most a day; "post it for tomorrow" / "not today" start tomorrow.
- **The campaign's most a day holds even for videos sent together** (`postiz/dayRoom.ts`, `toDayWithRoom`): each video
  being scheduled writes its time down first, then counts the day - scheduled and posted ones, and of those being
  scheduled at the same moment only the ones that came first. Five sent at once used to each find the day empty and
  all go on it. This is the server's last word for every post - New post, Videos, batches.
- Tests: `dayRoom.test.ts`, `handNote.test.ts`.
## Research: Instagram Trial Reels and Meta's originality rules
Nothing to deploy - a document only, no code changed.
**What he asked (2026-11-04):** an admins-only feature for Trial Reels and Meta's rules on reposted videos - research first.
- `docs/TRIAL_REELS_AND_ORIGINALITY.md`: what Trial Reels are and who can use them, that Postiz already posts them
  (`is_trial_reel`, `graduation_strategy`), that no API moves a trial to followers, Meta's 2025-2026 originality rules,
  ranked ideas for the Cutter, how an owner-only switch fits the login rules, and the questions for him.

## Recording: no more laggy takes
App only: run ./deploy.sh.
**What he said (2026-11-04):** some takes in the Cutter's recorder came out "super, super, super laggy" - a perfect
take he had to throw away.
- **Why** (`Recorder.tsx`): the camera was asked for 4K and every picture shrunk onto the 1080x1920 recording - four
  times the pixels, for no sharper a video. And the picture was drawn at the screen's rate while the recording took
  frames on a 30-a-second clock of its own: the two drifted against each other, so frames came out twice or were
  missed, worse as the phone warmed up on long takes.
- **Now:** the camera opens at Full HD, exactly the recording's size, and each new camera frame is drawn once as it
  arrives (`requestVideoFrameCallback`); the recording takes one frame per drawing - one per camera frame, nothing
  doubled or dropped. Phones without frame callbacks draw as before.
- Each part over 3 s sends a `check` / `record` report: frames drawn, how many a second, how many slow, camera size -
  so a laggy take can be read from his report.
- Checked in the test browser with a fake camera: one frame drawn per camera frame, recording on through a flip.

## No more dead noise at the cuts
App only: run ./deploy.sh.
**What he said (2026-11-04):** "Every single time there's a cut, there's a little noise ... that little dead noise
... it's ruining every single video."
- **Why it happened** (`render.ts`): each kept part took whole chunks of sound (about 21 ms each) and silenced what a
  chunk held from outside the part; the part was then lined up with its picture, which usually ran a frame longer, and
  the file filled that with silence. At every cut his room went fully silent for 20-60 ms - the dead moment he hears.
- **Now** (`cutFades.ts` `VoiceJoin`): each part's sound is cut to the exact sample at its edges, the next part follows
  on with no hole, and at a cut the two overlap for 12 ms, one fading out as the other fades in at equal loudness (like
  an editor's crossfade). Where a video joined on comes next, or at the end, his sound fades out and silence fills to
  the end of the picture - never a hole for the file to fill. Each part still starts where its picture starts.
- Tests: `voiceJoin.test.ts` - read in real 1024-frame chunks across cuts, the room tone stays at the same level all
  the way through (no window of 5 ms drops), and the stream has no gaps. The plain cutter is unchanged.

## A joined clip whose sound won't decode plays silent, instead of losing the look
App only: run ./deploy.sh.
**What he saw (2026-11-03):** "Plain cut. The look couldn't be added. InternalAudioDecoderCocoa decoding failed."
- His report: the recording itself decoded fine twice (listening and the plain cut), and the look failed twice within
  two seconds of starting - where the video joined before it starts playing. The iPhone's audio decoder couldn't read
  that clip's sound, and that one clip took the whole look down to the plain cut.
- `clipParts.eachSound`: a clip whose sound the phone can't decode now plays silent (picture as usual) and the video
  is made with the headline, logo and the rest; one `fallback` / `clip sound` report says so. Test:
  `clipSound.test.ts`.

## Videos: "From tomorrow" is now "Next days"
App only: run ./deploy.sh.
**What he said (2026-11-03):** "'from tomorrow' makes no sense. You could have 'today' and 'for the next days'".
- `CampaignApp.tsx`: the switch above the videos reads Today / Next days, and its line says what it does - nothing
  goes out today, each video takes its campaign's next free time, tomorrow and the days after; back to Today by itself
  the next day. Nothing about how it works changed.

## Recording: the selfie camera's video comes out mirrored, as on screen
App only: run ./deploy.sh.
**What he asked (2026-11-03):** the recording "I want you to mirror it so it feels natural, exactly like on TikTok".
- `Recorder.tsx`: with the front camera the picture was mirrored on screen but the video came out the other way round.
  Now the recording is mirrored too (drawn flipped onto the recording canvas), so the video looks exactly as he saw
  himself while filming. The back camera is never mirrored. A flip changes it only once the other camera shows.

## Snapchat headline: a little smaller, slimmer bar
App only: run ./deploy.sh.
**What he said (2026-11-03):** the Snapchat look "feels a little uncanny, and it's just a tiny bit too big. Make it a
little bit smaller".
- `overlay.ts`: the words about 14% smaller (Medium 4.3% of the width, as Snapchat's own caption on an iPhone), lines
  a little closer and the black bar a little thinner around them. Outline and Box are unchanged.

## Recording: flipping never stops the recording; a much brighter selfie light
App only: run ./deploy.sh.
**What he said (2026-11-03):** the light "has to be more like white"; and "when I flip ... it pauses the video. The
video needs to keep going ... it kind of does mini cuts, and the video sounds less good after that."
- **Flip without a break** (`Recorder.tsx`): the microphone stays open the whole time and what is recorded is the
  camera's picture drawn frame by frame onto a 1080x1920 canvas (`captureStream`) - the size every finished video is
  made at. A flip only changes the camera behind it (the old one closed first - an iPhone runs one at a time; the
  last picture held meanwhile, never black). One part, no join, no cut in the sound. Pausing still makes parts (⌫).
- **Selfie light:** with the light on and the front camera, the picture is a small window and the rest of the screen
  pure white, the buttons light too - several times the white there was.

## Claude + X: under the logos an amount, one of the headlines, or nothing
App only: run ./deploy.sh. Nothing stored is touched: banks, clips and settings stay as they are (no storage change).
**What he asked (2026-11-03):** the Claude + X hook "can also just have some headlines. It can just be two pictures,
and it doesn't necessarily have to be an amount a day".
- Batch tab, Claude + X: **Under the logos: Amount a day / Headlines / Nothing** (`BatchFormula.says`, absent =
  amount as before). Headlines: each video takes one of the batch's headlines under the logos, at the headline's size
  (`batch.formulaHooks` - one hook per headline; `formula.plain`; `layoutFormula(..., plain)`); the Headlines box
  shows for it. Nothing: just the two logos and the plus (`layoutFormula` lays out no line for an empty one). The
  caption is told "Claude + OpenArt - <headline>" or "Claude + OpenArt" (`formulaText`). The preview shows it.

## Batches: text is optional - no headline, no words on the videos
App only: run ./deploy.sh.
**What he asked (2026-11-03):** "there always has to be some sort of text ... sometimes you have to add an empty space
box. Sometimes it just makes it weird and kills the reach" - text optional on any batch.
- A batch no longer needs a headline to start (`batchRun.missingFor`); with none, its videos are made with no words
  on them (`batch.headlinesToMix`: one blank stand-in, so the reactions, products and songs still go round evenly -
  green screen too). A blank headline draws nothing (it never did: a space was dropped as no headline, so Start
  stayed shut). The Headlines box says "Optional". Step names were already optional ("Step 1" draws nothing).

## Batches: the campaign's effects only; talking batches; New post keeps the campaign's most a day; the note to Claude schedules too
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too). The Cutter servers rebuild by themselves.
**What he asked (2026-11-03):** "if a campaign says no effects, then there's not going to be any effects ... It
should be the single source of truth"; "some talking batches and some reaction-only batches" (a friend's batch
"muted every single sound. It just put some music on"); New post dropping 14 videos "divide them from today to the
next days, depending on how many posts are allowed per day on that campaign"; and the "Anything Claude should know"
box for scheduling ("2 per day for the next 14 days") and caption rules - the campaign first.
1. **Effects:** a batch video takes its campaign's effects and nothing else - Settings' default effects no longer
   fill in (`CampaignApp` `defaults: null` for `montage.bank`), and the batch's own slow push-ins (the reaction's
   zoom, the Claude + X push) come only with the campaign's push-in on (`montageRender` `pushes`). No effects in the
   campaign: none at all. Videos already made keep what they have.
2. **Talking batches:** Batch tab, **Sound: Music only / My voice + music** (`BatchBank.voice`). With voice, the
   reaction's own sound is kept and the music goes under it, dipping while he talks (`montageRender` `voice`:
   `onSound` of the first clip into a buffer, `musicTrack(..., voice)` with a limiter, `MusicBed` under a voice at
   -20 LUFS, the sound written 1.5 s behind the picture). The product clips stay muted. Not in green screen or on
   the engine yet.
3. **New post, several videos:** with Spread or All now, each video gets its own day and time
   (`handPlan.ts` `planHandDays`): never more on a day than the campaign's most a day, counting what it already has;
   today's room first (from a quarter of an hour on), then the next days, evenly over the campaign's window; All now:
   today's room now. The plan shows above Post ("2 a day at most (Vertus): Today 1 · Tomorrow 2 · ...").
4. **The note to Claude:** read when he leaves the box (`read-note`, `handNote.ts`): how many a day, from which day,
   for how many days - that plans the days as above, under the campaign's most - and the rest of the note goes to the
   captions. The caption prompt now says the campaign's rules come first and his note second (`caption.ts`).

## Recording like TikTok: record and pause in parts, ⌫ takes off the last part, ✓ to the timeline editor
App only: run ./deploy.sh.
**What he asked (2026-11-03):** "When you press it again, the video doesn't end. It keeps going. Once you press that
check on the right, it brings you to the timeline editor"; and after a stutter, "undo the last clip, and then
re-record it, but don't delete the whole thing".
- The red button records and pauses, again and again; each part shows on a bar along the top (a minute across,
  longer as the video grows). **⌫** (left of the button) takes off only the last part; **✓** (right) finishes. Flip
  moved up beside the light. (`Recorder.tsx` `lengths`, `deleteLast`)
- After ✓ the parts are joined into one video, cut and captioned as always, and when it is ready the **timeline
  editor opens on it by itself** (`CampaignApp` `editorWanted`, `EditScreen` `startFull`) - only while he is on
  Videos with nothing else open; otherwise it waits in the list as usual.
- A recording is never asked "This video isn't 9:16" - it is always cut (`addFiles` `recorded`).

## Record in the Cutter: its own camera, tap to record, double tap to flip, a light, takes joined
App only: run ./deploy.sh.
**What he asked (2026-11-03):** iPhone's "Take Video" in the picker looks pixelated (it is iPhone's own small
camera for web pages, recording at reduced quality); build the recorder, highest quality.
- Videos -> **Record a video** opens `Recorder.tsx`: the camera full screen; the red button records and stops; a
  double tap anywhere (or ⟲) flips front/back - mid-take, that take ends and the next starts on the other camera;
  several takes, then **Done · N**. One take goes on as a picked video does (`addFiles`), several are joined first
  (`addJoined`). ✕ asks before throwing takes away. The timer shows the whole video across takes.
- **Quality:** the camera is asked for 4K at 30 fps (`cameraConstraints`) and gives the most it can; what it gave
  shows at the top ("2160×3840 · 30 fps") and is sent as a `check`/`record` report, so the real numbers from his
  iPhone can be read. Recorded as MP4 at 16 / 28 / 45 Mbps by size (`bitrateFor`), mic without the phone's own
  noise suppression (the Cutter does its own). The screen stays awake while recording (Wake Lock).
- **Light ⚡︎:** front camera - the screen around the picture turns white (TikTok's selfie light; brightness all the
  way up makes it brightest); back camera - the flashlight, where Safari allows it.
- Checked here with Chrome's fake camera: opens at 4K, records, flips mid-take, Done with 2 takes makes one joined
  video in the list. Nothing here can run the iPhone's camera.

## Timeline editor: smooth scrolling, pinch to zoom, exact trims, undo/redo arrows, centre lines, full screen
App only: run ./deploy.sh.
**What he said (2026-11-02):** "very laggy", "when I zoom in, sometimes it just zooms in on the whole screen", "I have
to press a button, and I can't actually zoom in inside of the timeline", "sometimes it trims too much or it doesn't
trim enough", "Undo should be in arrows only", text and overlays "need to be centered" with "a little line", and
full-screen preview. (`CutsEditor.tsx`)
- **Smoother:** scrolling asks the video for the nearest frame it can show at once (`fastSeek`) and the exact one
  140 ms after the finger stops (`scrub`); the timer, what is drawn over the video and the captions follow each frame
  directly, and the rest of the screen catches up when he stops (`followTime`) - no whole-screen redraw per frame.
- **Pinch the timeline to zoom:** while the fingers move the timeline is only stretched (`scaleX`, smooth), laid out
  at the new zoom when they let go; the − / + buttons are gone. A pinch anywhere else on the editor does nothing - the
  whole page used to zoom (iPhone Safari ignores the page's "no zoom").
- **Exact trims:** the edge keeps the distance from where the finger landed on it (it jumped to the finger's middle,
  ~0.25 s at the usual zoom), and snaps to a gap between words only within 4 px (was 10 px).
- **Undo ↶ and redo ↷ arrows** at the top, for the cuts and for words and pictures put on, moved, changed or taken
  off (`past`/`future` snapshots, 50 deep). The Undo button is gone.
- **Centre lines:** words, pictures, videos and the headline snap onto the middle across and down when near it, a
  yellow line showing (`CENTER_SNAP`, `guides`).
- **Full screen** (⤢ at the top, in the quick check too): the video fills the screen and plays as it will post; ✕
  closes it.
- Not yet: muting a video's own sound or a video put over it - the render leaves those silent today; next, with
  recording.

## Quick caption check: only what needs a look, one card at a time; then Approve or the timeline editor
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too).
**What he asked (2026-11-02):** "I want you to find a way to check the captions quicker, so I can just say, 'Okay,
good, good, good, next'" - no scrolling every phrase with the keyboard up; ready -> approve and send; not ready ->
"Go to timeline editor".
- Check now opens on the **quick check** (`EditScreen` `quick`, `CutsEditor` `quick`, `CaptionReview` `QuickCheck`):
  the video with its captions, Claude's read running by itself, then a card for each phrase to look at - its moment
  shown on the video, **Good** (on to the next, which plays), **Undo change** (back to what was heard) when Claude
  changed it, **Fix** (a box for that phrase only - the keyboard only then). At the bottom, **Approve & next** and
  **Timeline editor** (the same video, the cuts' timeline and everything else, no reload). Nothing to look at:
  "Every caption looks right".
- **Claude now says what it couldn't be sure of** (`recheck.ts` `unsure`, `cleanUnsure`; effort high). Once it has
  read them, the cards are only what it changed, what it is unsure of, and a campaign name heard nearly right - the
  cutter's own unsure moments no longer add cards (Claude judged those). The cards stay put while he fixes one.

## Reaction videos: pick the headline's look (White box, Outline, Snapchat)
App only: run ./deploy.sh.
**What he asked (2026-11-02):** in Videos, a reaction video's headline in Snapchat text or Outline or the box.
Under the headline box on Videos -> Reaction video, once a headline is written: White box / Outline / Snapchat
(`JobRow.HeadlineLook`). Every reaction added after takes it (`day.headlineStyle`, the per-video look the edit
screen already had, read by the render), and the pick is remembered per campaign on the phone
(`cutter.reactionLook`). Nothing picked: the angle's own look, as before.

## Simpler to find your way: five tabs, Posts its own tab, fewer buttons at once; Analytics fits the screen
App only: run ./deploy.sh.
**What he asked (2026-11-02):** "it's very confusing because there are like a million different types of things,
buttons" - look at it as someone who has never used it, keep everything it can do; and Analytics overflowed to the right.
- **Five tabs instead of seven:** Videos · Posts · Batch · Analytics · More (`TabBar.tsx`). Posts is a tab now, with a
  red count of posts to approve; More (`MoreView.tsx`) holds Campaigns, Formats, Bank and Settings - each with
  "‹ More" back - and Cut only, the plain cutter (the Cut only / Campaign videos switch that sat on top of every
  screen is gone from this page; the plain cutter keeps its own way back, unchanged). `tab === 'posts'` replaces the
  old Posts screen; everything that opened Posts (a notification, `#posts`, Edit again's Cancel) goes to the tab.
- **Videos:** the Posts card shows only when something is still going up or can't; "The videos you add now post:
  Today / From tomorrow"; the other kinds of video as buttons under "Other kinds of video".
- **Posts:** one "All campaigns · 84" box instead of a button for every campaign; + New post in the header. Each
  post: Approve (or Brand approved), Post now, Watch, Reject - and "More options" for post later, change time, music,
  save video, edit again and a different caption for one platform.
- **A campaign:** Stop all its posts, End campaign and Delete folded under "Stop or end this campaign".
- **Batch:** "Set order" is "Product steps"; "Reaction + video".
- **Overflow:** a long headline or clip name in What works widened the page (a one-line name in a grid row that could
  grow); rows can't grow past the screen now, and headers, the hook looks and trouble rows wrap. Checked at 390, 375,
  360 and 320 px on every tab and every screen under More.

## A warning when an account stops getting views; new headlines like the best
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too).
**What he picked (2026-11-01):** 2 and 4 of the ideas list.
1. **Account in trouble (most often a shadowban).** Once a day the tick compares each account's videos from the last
   3-7 days (read at three days) with its usual - videos 8-35 days old (read at a week) - by their middle number of
   views (`postiz/deadAccounts.ts` `deadAccounts`): at least 4 and 8 videos, usually 100+ views, now under a quarter
   of that. He gets a notification ("lovable.zi on TikTok may be shadowbanned", at most once a week per account) and
   Analytics shows it at the top with Pause / Resume (the existing per-account pause, `posting.pauseAccount`). Kept in
   `cutter_config` `dead:<profile>`; the `insights` reply carries `trouble`. Nothing pauses by itself. On Nov 1's
   data no account was flagged.
2. **Write more like the best** (What works, under Headlines): Claude writes 8 headlines in the style of the
   campaign's best, steering away from the worst, none it already has, no new claims (`postiz/headlineIdeas.ts`,
   action `headline-ideas`, his Anthropic key); each one goes into the batch's headlines with a tap
   (`AnalyticsView.addHeadline`). Nothing is added without his tap.

## More at the best hours, by day of the week; what works, as graphs; Use the best hooks
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too). The Cutter servers rebuild by themselves.
**What he asked (2026-11-01):** "a higher rate at certain hours, depending on the day of the week ... I still want it
to be spread evenly around the clock, but just have a higher rate concentrated around the hour that has the most
views" - not back to back, "it's going to flag it"; and "very, very tracking-oriented, with a very visible graph of
the best hooks", with a button that "makes a higher percentage of using those hooks".
1. **When to post** (top of Analytics): a week of hours, darker where more of the day's videos go, today's best hours
   in words, tap an hour for its number, Turn off/on. The server works it out once a day from every video's views
   (`postiz/bestHours.ts` `learnHours`: videos 3-35 days old, each over its campaign's usual so a strong campaign
   doesn't make its hours look good, each hour of the week leaning on the same hour of the other days and the hours
   beside it; nothing until 150 videos are in - his had 241 on Nov 1, a gentle 0.8x-1.4x so far). Kept in
   `cutter_config` `hours:<profile>`, sent with the profile (`bestHours`). A day's batch times are evenly apart in the
   hours' weight (`window.ts` `evenTimes` with `hours`, `weightScale`): up to twice the day's usual at its best hours,
   at least half at its weakest, every hour still posting, and never closer than 8 minutes while the day allows
   (`LEAST_EVEN_GAP`, `usableHours`). Used by `posting.batchTimesOn`/`stackTimesOn` (`hoursHere`), the server's
   respread (`planRespread` `hours`) and `evenAlready` (judged in the weight), so `keepEven` moves days already
   scheduled (not yet in Postiz) onto them. Actions `insights`, `best-hours {off}`.
2. **What works** (each batch campaign in Analytics): bars of views a video for its headlines, reactions, songs and
   headline looks, best first, the best (★ Best, green) and worst (red) marked, from batch videos 3-30 days old
   (`postiz/hookInsights.ts`: each thing's number leans on the campaign's average, 3 videos' worth, so one lucky video
   isn't "best"). The reaction is read from the video's name (all old videos count); the song is carried with each
   video from now on (`JobBatch.song`, `batch.song` on the server).
3. **Use the best hooks**: one tap; the ★ Best headlines, looks, reactions and songs go into twice as many of the new
   videos (`batch.ts` `favour`, `useBest`, `FAVOUR`; `pickBatch` counts each use of one as a half), and it follows
   the numbers by itself each time they are read (`batchFavour.followFavour`, in `CampaignApp`). Each different video
   is still made only once. "Back to even" turns it off.
UI: `WhatWorks.tsx` (`BestHoursCard`, `WhatWorks`), `AnalyticsView.tsx`.

## Approve 3 of a batch and the rest of it goes by itself
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too).
**What he picked (2026-11-01):** "approve the first 3, the rest go by themselves". He watches 3 videos of each
batch in To approve; his third yes approves every other video of that batch still waiting, and any made for it
later goes straight through too. Ones he turned down, held with Post later or that have no caption yet don't count
and aren't approved. Posts says "The other N of this batch are approved too." and shows them scheduled; the
campaign's row says "Approve 3 and the rest of the batch goes by itself."
Underneath: `batch.ts` `BATCH_TRUST` (3) and `batchTrusted(statuses)` (approved, scheduled, posted, error count as
his yes); `postiz/index.ts` `batchHasHisYes`, `approveRestOfBatch` after the `approve` action (reply
`alsoApproved`), and `prepare` approves a batch video on arrival when its batch already has 3 yeses. The scheduler
puts them into Postiz 12 h before their times as for any approved batch video. Phone: `postAction` passes
`alsoApproved` on; `PostsView` reloads the list then. A video remade after a rejection is a new small batch and
still waits for him.

## A rejected batch video is made again; a notification when the Cutter server stops
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too). The Cutter servers on Railway rebuild by
themselves from this push.
**What he picked (2026-11-01):** 1 and 2 of the next list.
1. **Reject in To approve makes another.** Rejecting a batch video there now marks it (`batch.disliked`, the `reject`
   action's `disliked`), and the batch counts it out of its day (`batchRun.dislikedBy` in `runSlots`), so a
   different mix is made for that day. The day's "too many" trim leaves the new one alone (`overfull` and
   `trimPlan` take the same count; the saved count stays every video made). A stop, an edit (Edit again) or a new
   version (music) rejects too but is not made again. The Reject question says so.
2. **The Cutter server is watched.** Every 10 minutes it says "still here" to the login function (`server-ping`,
   kept as `server:<space>:<profile>`), with whether its page is going, its free disk and whether it is signed in.
   The posting function's tick (`watchServers`, `serverWatch.ts`) tells him once when it goes quiet for 30 minutes,
   its page stops, its disk is under 0.5 GB, or it is signed out - and once when it is right again. Each server
   (his, his friend's) to its own posting profile.
Tests: `batchDisliked.test.ts`, `serverWatch.test.ts`.

## Most posts a day per campaign, YouTube through Buffer in the evening, a morning summary
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too).
**What he picked (2026-11-01):** from the list of what to add next - 1, 2 and 3.
1. **Most posts a day, per campaign.** Each campaign's Posting has "Most posts a day" (the brand's limit; empty = none),
   kept with his accounts and times (`settings.campaigns[id].mostPerDay`, `save-campaign`). A post whose day already
   holds that many of the campaign's posts (scheduled, out, or approved for that day) goes to the first day with
   room at the same time, and says so ("Vertus: 2 a day - moved to Sat 11:00 AM.") - over every account, a TikTok
   shared with another campaign too (`schedule` -> `toDayWithRoom`, `campaignOnDay`). **Set for Vertus: 2** (by hand,
   his ask of 2026-10-30).
2. **YouTube through Buffer.** A YouTube account with a Buffer YouTube channel of the same name is now matched
   (`buffer.ts` `matchChannels`), and a YouTube copy due from 3 PM California on goes through Buffer at its own
   time (Buffer has its own YouTube limit) with a title (`youtubeTitle`, category People & Blogs). Buffer turning
   it down, or no such channel: the next day's good hours as before. **He has to connect the YouTube channels in
   Buffer** (free plan: 3 channels). Buffer's YouTube fields (`metadata.youtube.title/categoryId`) could not be
   checked against its docs from here (developers.buffer.com blocked) - the fallback covers a refusal. The Buffer
   screen says which YouTube channels it posts.
3. **A morning summary** at 9 AM his time: "Yesterday: 61 posted, 2 missed" and each miss with what is being done,
   then each campaign with a most a day ("Vertus 2/2") (`summary.ts`, `dailySummary`, once a day per profile -
   `cutter_config` `summary:<profile>`).
Tests: `summary.test.ts`, `buffer.test.ts`.

## Batch tab: "Stop and take out the N scheduled" beside Stop
**What he chose (2026-11-01):** Stop stays as it is (nothing more made, what is scheduled keeps posting) and a second
button beside it also takes out every one of the batch's posts not out yet - of the Cutter and of Postiz, the way
Posts' Select then Stop does. It asks first, says how many, and says how many came out (`BatchView.stopEverything`,
`BatchStatus` `stopAll`; test `batchStatusStop.test.tsx`).

## Fix: a campaign's batch videos never two at the same moment
Needs deploying: run ./deploy-server.sh (server only).
**What he said (2026-11-01):** his friend's Playad "kept posting even when he stopped it", even after removing posts
in Postiz by hand.
**What the database shows:** no Playad post was ever stopped in the Cutter. On 2026-10-25 his friend's phone and his
new Cutter server (restarting on storage errors) made Playad batches four times over within two hours, and on Oct 31
four Playad videos went out at 3:51 AM and four more at 6:04 AM. With all of a campaign's own times that day taken,
the server let the next video go at its own time anyway - the same minute as the others - so removing one copy in
Postiz left three. (The Batch tab's Stop only stops making videos - "the ones in Posts keep their times" - and the
Cutter hands each batch video to Postiz 12 h before its time, so ones removed in Postiz are followed by the next.)
**Now:** with every time taken, a batch video goes at the nearest free quarter hour that day, at least 10 minutes from
any other video of its campaign (`batch.ts` `freeBatchTimes`, in `takeBatchSlot`). Nothing duplicated is scheduled
now (checked).

## Sign-in links: tied to the person's phones, you told of each one, Pause and Remove
Needs deploying: run ./deploy.sh (it runs ./deploy-server.sh too). The table `cutter_devices` is applied
(migration `20261030120000_cutter_devices.sql`, under his "do whatever you want for the database").
**What he asked (2026-10-30):** if the person shares their login secretly, "Am I going to know? ... Will he even be
able to do it?" - "Add all the protection." (The first one: Stefan.)
**Now, for every login made with a link (not his own):**
- **At most 3 phones at once.** Each sign-in names the phone (an id it keeps) and the login works only there; a
  phone's Safari and the Cutter on its Home Screen count as two, so 3 is one phone both ways and one more. A 4th is
  refused: "This login is on 3 phones already. Ask Ziad to take one off."
- **He is told:** a notification on his phone when the person opens their link, signs in on a new phone, or is
  refused a 4th.
- **Settings, People** shows each login's phones ("iPhone · Home Screen app, since Oct 30 · in use now"), **Remove**
  on a phone (signed out at once, its place free) and **Pause** on the login (every phone refused, nothing deleted;
  **Let go** to undo).
- A copied token from another phone doesn't work there either: the phone's id is in it and checked on every call
  (both functions). What no software stops: handing over the unlocked phone itself.
- `cutter/invite.ts` (`MAX_DEVICES`, `deviceFrom`, `roomForDevice`), `cutter/index.ts` (`onDevice`, `notifyOwner`,
  `pause`, `removeDevice`, token `d`), `postiz/index.ts` `spaceFor`; phone `cloud.thisDevice/deviceName/pauseLogin/
  removeDevice`, `People.tsx`. Tests: `invite.test.ts`, `cloudDevice.test.ts`.

## YouTube no longer sent when its daily limit is used up - and spread over the day
Needs deploying: run ./deploy-server.sh (server only - no Netlify needed).
**What happened (2026-10-30):** Postiz again: "Error posting on youtube for MikeyAi - YouTube's daily upload quota is
exhausted for today, please reschedule this post for a later time." Every evening, YouTube copies failed: the limit
is Postiz's, shared, used up from the afternoon in California, and starts over at midnight there. His words: "schedule
the Vaza and the Vertus videos, separate them throughout the day, but only the ones on YouTube ... this is making me
lose at least $50 per day."
**Now:**
- A post whose time is from 3 PM California (6 PM Toronto) to midnight there sends its **YouTube copy the next day,
  8 AM to 4 PM Toronto** (5 AM to 1 PM California) - the evening's 9 hours laid over those 8, so the order and
  spacing stay - and at least 45 minutes from that account's other YouTube posts. The other accounts go at the
  post's own time. The post says "YouTube goes Fri 9:39 AM - its daily limit is used up in the evening."
- A YouTube copy that fails anyway is posted again once in the next good hours (not at 3 AM any more).
- **Data, by hand (2026-10-30):** the 7 VAZA (Vazaziad) and Vertus (MikeyAi) posts that missed YouTube since
  Oct 27 are queued to go to YouTube today 8:10 AM to 1:10 PM Toronto, the two accounts taking turns, 1 h 40 apart
  each (`retry_at`; the live server's `retryMissing` posts them).
- `failed.ts` `youtubeTime`, `youtubeRetryTime`, `clearOfTaken`, `goodHoursEnd`; `index.ts` `schedule` (one Postiz
  post per group, each part's ids saved as made so a retry never makes one twice; `youtubeTaken`), `missedFields`;
  the YouTube ref keeps its time (`at`) so `checkPosted` looks for it then.

## A one-time sign-in link for someone new, with their own Cutter
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself) - after the migration
`20261029120000_cutter_invites.sql` is applied (shown to him first).
**What he asked (2026-10-29):** give a new person access - "We're going to send him a link ... automatic sign-in ...
a one-time login. After that link gets clicked once, it's not valid anymore." His answers: his own space ("I want
him to keep his data"), the link dead after 48 hours, and he sets a password so he can sign in again himself.
**How to use it:** Settings, **People** (only on the main login): type his login name, **Make link**, **Send** (the
phone's share sheet: WhatsApp, Messages). He opens it, chooses a password, and is in his own Cutter, empty -
nothing of yours. The link then stops working; one never opened stops after 48 h (make a new one with the same
name). People lists each login and whether its link was opened.
**Underneath:** cutter function `invite` (main login only) / `accept-invite` / `people`; `invite.ts`
(`cleanLoginName`, `isActive`, `songPrefix`); only the code's SHA-256 is stored, cleared on use in the one update
that signs him up. Invited or paused logins can't sign in or post (both functions). The music bank was shared by
every login: each login now has its own (his stays as it is). The phone doesn't send anything it holds to the new
login (a link opened on a phone with someone's setups). AGENTS.md hard rule 1 now names this as the only way a
login is made. Tests: `invite.test.ts`, `loginGate.test.tsx`. Not tried against the live server here.

## Music: stops with the song outside batches; change it or take it off after approving
**What he asked (2026-10-29):** "Let's say we have a song, and it completely ends. Don't loop it at all. Just stop
it right there ... for all the talking head videos, but for the batches, make sure they keep replaying"; and "I
already approved it, and then I realize, I don't want that music, or maybe I want to change the music."
**Now:**
- **A song shorter than the video stops where the song ends** (a short ease out, no click) in talking-head videos,
  reaction videos and music added from Posts to a video that isn't a batch's. **Batch videos (montage, green screen)
  still loop it**, and music added to a batch video from Posts loops too. `MusicBed`'s new `loop`.
- **Change music / Take the music off** on a post waiting, approved or scheduled for later: a talking video made
  with music now keeps its sound without the music beside the copy waiting to be posted (`musicFree.ts`, about 1 MB
  a minute, in the phone's private files, gone with the copy). The Posts screen's music button then says **Change
  music**: the new song goes under that sound instead of on top of the old one; **Take the music off** sends it with
  no music. The picture is copied, not made again - seconds. Sent as a new version, the old one taken back, as "Add
  music" always did. Videos made before this, and batch videos made by the server, still only get "Add music" (on
  top) - Edit again (2 h) changes a talking video's music as before.
- `music.ts` (`loop`), `render.ts` / `reactionRender.ts` (no loop; `voiceOnly` written), `musicFree.ts`,
  `outbox.keepVoiceOnly/voiceOnly`, `addMusic.addMusicTo(video, music | null, ..., loop, voice)`,
  `musicAfterSend` (`canChangeMusic`), `MusicAfter` (`useCanChangeMusic`). Test in `music.test.ts`. The new sound
  file and Change music were not tried on an iPhone (no AAC encoder in this container's browsers).

## Claude checks the captions by meaning, with what the video is about, by itself
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-10-29):** when he talks to Claude, it understands everything because it knows the context;
the captions should get the same - "the captions getting transcribed and then an AI looking at the actual logic of
the captions". The re-check only fixed spellings, and only when he tapped it.
**What was wrong:** Claude was told "fix spelling only" and given only the brand's words; anything more than a few
letters' change was thrown away after (`acceptFix`). It never knew what the campaign or the video was about.
**Now:**
- **It knows what the video is for:** the campaign, the brand as it is written, the brand's caption rules (what it
  is and does), the angle, the headline on screen, and how the campaign's last 5 posts were described - plus the
  whole video's captions, as before.
- **It fixes by meaning:** a word that sounds like what he said but makes no sense there is put back ("I use
  virtues" to "I use Vertus", "go by it" to "go buy it", "twenty case" to "20K"). Still never rewords what he really
  said; a change of more than a word or two is still turned down.
- **It runs by itself** the first time a video's captions open (once a video on this phone); "Check again with
  Claude" runs it again. What it changed is highlighted, with Undo. A phrase he types into while it checks stays
  his. About 1-3 cents a video (his Anthropic key).
- Server `recheck.ts` (`RECHECK_SYSTEM`, `acceptFix`, `cleanContext`, `recheckMessage`), `index.ts`
  `recheckCaptions`; phone `posting.recheckCaptions`, `CampaignApp.recheckContextFor`, `CaptionReview`
  (`recheckKey`, `wasChecked`). Tests: `recheck.test.ts`, `captionRecheck.test.tsx`. Not tried against Claude here.

## The Posts screen: one row per campaign, day by day, and every video can be watched
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-10-29):** the scheduling section is badly organized - a Loveable zi post from Tuesday with "The
caption couldn't be given the hashtags (Postiz said: Post not found)" first every time; Lovable Steve 9 videos,
Lovable Zi 23, Lovable Zi 24, Lovable Steve 11 as separate rows ("one that shows every single post that Lovable
Steve has scheduled, that I can open or close", "similar to a calendar"); watching a post says it isn't available
("what's the point of making me approve them if I can't even see the post? I only want to see 3 posts at the
start of every single batch").
**Now:**
- **One row per campaign** in To approve, Ready to post and Scheduled, whatever batches made them ("Lovable Steve ·
  20 videos · Today to Sat, Oct 31 · next 3:15 PM"). Opened: every post, **day by day** under Today / Tomorrow /
  the date. His own posts waiting for him stay one by one (each caption is read).
- **To approve shows the first 3 of each campaign open, with the video playing**, and **Approve all N** for that
  campaign; "Show the other N" for the rest.
- **Every video can be watched:** a batch video waits on the server until 12 h before its time (made by the
  Cutter server, so not on the phone) and Postiz didn't have it yet - nothing to play. The list now gives the
  server's own copy until Postiz has one, and the server answers the partial reads Safari's player needs.
- **The Tuesday post:** Postiz had lost it ("Post not found"), so it never went out and stayed Scheduled, first in
  the list, for 3 days. A scheduled post Postiz no longer has, an hour past its time, is now marked **Not posted**
  with a notification; Post again sends it now.
- `postsList.ts` `foldCampaigns`, `byDay`; `PostsView` `BatchRow` (preview, Approve all, Days); server `watchLink`,
  `range.ts` `byteRange`, `checkPosted`. Tests in `postsList.test.ts`, `postsView.test.tsx`, `range.test.ts`.

## Post now, beside Approve
A post waiting for him has **Post now** next to Approve (his choice, 2026-10-29, over making Approve itself post
at once): approved and sent to Postiz to go out straight away, whatever time it had. Underneath it is Approve with
a time of now (`at`), which the posting function already sends as Postiz's "post now". Approve still goes at its
time. Phone only - no server change.

## Missed YouTube posts go again by themselves; a notification for every missed account
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he said (2026-10-29):** YouTube misses some accounts; "Post again to the missing ones" just says "Trying" and
gives the same button back, so he posts them by hand; "notify me whenever a post does not work - I'm not always
going to know that I lose money".
**What was found:**
- **Why YouTube fails:** of 14 days' YouTube posts, almost none failed between 7 AM and 3 PM Pacific, and half to
  all failed from 4 PM to midnight Pacific. YouTube's daily upload limit starts over at midnight Pacific: it runs
  out through the evening, not his accounts. Reconnecting doesn't help that.
- **Why the button did nothing:** his two taps (2026-10-29 03:51 UTC) were refused with "Postiz says too many
  requests right now" (Postiz's hour was used up), and that message showed at the top of the Posts list, out of
  sight. The reconnect fix of the same day wasn't deployed yet either.
**Now:**
- **A YouTube account missed is posted to again by itself** at 12:10 AM Pacific (3:10 AM in Toronto), once. The
  post says "Posting again at 3:10 AM, when YouTube's daily limit starts over." If it fails again, it's his: a
  notification says so.
- **Post again never just fails on a busy Postiz:** the tap is kept and it goes by itself as soon as Postiz has room
  ("Posting again as soon as Postiz has room."). Anything else a tap comes back with shows under that post.
- **A notification for every video that misses an account** ("VAZA: missed an account - Not posted to
  Vazaziad. ..."), not only for ones that missed all of them; also through Buffer, for ones Postiz never confirmed,
  and when posting again by itself still fails.
- `failed.ts` `youtubeDayStarts`, `baseNote`; `index.ts` `missedFields`, `postAgainSoon`, `retryMissing`;
  `PostsView` per-post problem. Tests in `failed.test.ts`. Posts that already missed YouTube before this are
  left to him.

## A YouTube account that won't post: reconnect it in Postiz, tap once, it posts
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-10-29):** sometimes a video doesn't go to some YouTube accounts. He disconnects and reconnects
the account in Postiz, then taps the button on the missed accounts in the Cutter, and it should post again at once.
**What was wrong:** reconnecting gives the account a new id in Postiz (Vazaziad: `cmv6t2ks...` became `cmvq3z8h...`
on 2026-10-27), and disconnecting takes its failed posts out of Postiz. "Post again to the missing ones" still
posted to the old id, or said "Postiz no longer says which account it failed on". It also waited 3 minutes.
**Now:** on a post that missed accounts, the Posts screen has **Reconnect in Postiz** (opens Postiz) next to **Post
again to the missing ones**. After reconnecting, that tap:
- finds each missed account, under its new id if it has one (same platform and username), and posts to it **now**;
- puts the new account into every campaign that had the old one, and into the videos not in Postiz yet, so the
  next videos go to it too (videos already in Postiz stay as Postiz holds them);
- if a missed account still isn't connected (or Postiz says it needs reconnecting), posts nothing and says
  "<name> needs reconnecting in Postiz - reconnect, then tap again".
- `failed.ts` `missingAccounts`, `namesIn`, `reconnectedAs` (tests in `failed.test.ts`); `index.ts` `retryAccounts`,
  `useReconnected`. Not tried against Postiz itself (it can't be reached from here).

## A post waiting for your OK moves on when its time goes by
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-10-27):** "If the time passes, it should reschedule it. If there's time on the day before
midnight, reschedule it for an hour later, and keep rescheduling it for an hour later until we hit midnight, but then
reschedule it for the morning after."
**Now:** a post still waiting to be approved (by him or the brand) whose time has gone is moved an hour later by the
posting function's tick (every 5 minutes), and again each hour; the hour that would pass midnight goes to 9 the next
morning instead, keeping its minute (6:17 PM ... 11:17 PM, then 9:17 AM). Approved, it goes at the time it shows. A
batch video's day moves with it, so it counts on the day it really posts (a minute on if another of the campaign's
holds that time). Before, it stayed at its old time and took the next free time only when approved.
- "The morning after" is 9 AM - nothing he said fixed the hour; the Posting settings' approval hints say so.
- `slots.ts` `laterWhileWaiting` (tests in `slots.test.ts`, across the clock change too), `index.ts` `moveOnWaiting`.

## Fix: stopped videos left in Postiz when its hour was used up
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
Taking a stopped video out of Postiz counted "Postiz's hour is used up" (`PostizWait` - Postiz not even asked) as a
failed try: after six ticks it gave up with "Couldn't take it out of Postiz ... - delete it there". 143 of his
friend's stopped videos (2026-10-26, evening) stayed in Postiz and would still go out. Waiting for the hour no
longer counts (`unpostStopped`), and the rest of that run waits too.

## Batch videos wait in the Cutter until half a day before their time
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What happened (2026-10-27, midnight):** the server made the new seventh day's videos and each went straight into
Postiz (upload + post: two of its 30 requests an hour), and the even-spacing kept taking scheduled videos out of
Postiz and putting them back (two more each). His own post (Grubby Ai) got "too many requests" - his words: "only
schedule the ones that are necessary for the day", "now I can't even post anything anymore".
**Now:**
- **A batch video goes into Postiz 12 hours before its time** (`BATCH_LEAD_MS` in the posting function's
  `schedule`), not when it is made: until then it waits, approved and ready, with its video on the server. So
  Postiz gets a steady few an hour around the clock - however many days are made at once. One that may be in
  Postiz already (`creating_at`, Buffer) goes on as before.
- **Batch videos may use 20 of Postiz's ~28 requests an hour** (`POSTIZ_BATCH`, need `'batch'`): the rest is kept
  for his own posts. When only the batch's share is used, his posts still go (`postizBusy` keeps the two apart).
- **The even-spacing never takes a video out of Postiz** (`respread.ts`: `scheduled` is no longer movable, and a
  day with one in Postiz is left as it is). It moves only the videos still waiting in the Cutter - free - and
  those are worked out again for their new time. Its hourly pacing (`RESPREAD_PER_HOUR`) is gone with it.
- **The batch makes 3 days ahead, not 7** (`AHEAD_DAYS`): the server makes them day and night ("you don't need to
  create the videos for next month"). Days already made further ahead stay.
- The ~380 videos already scheduled in Postiz stay where they are - taking them out would only cost requests.

## Up to 48 a day, growing fast: a campaign's last week
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What he asked (2026-10-26):** a campaign ending in about a week with budget left - "today and tomorrow ... at least 25
... tomorrow 30 ... after tomorrow 50 on both accounts ... and that's it", "slowly up it, but up it aggressively".
**How to use it:** Batch tab, each campaign: Videos a day 30, More each day 10 - 30 today, 40 tomorrow, then 48 every
day. The server tops up every day of the week ahead at once: each day's new videos go between the ones it has.
- **48 a day is the most** (`batchRun.MOST_A_DAY`, in `perDayOn`): Instagram takes at most 50 posts an account in
  any 24 hours from an app and refuses the rest, and each video goes to every account of its campaign. Growth used
  to have no most. Videos a day stops at 48 and says why.
- **More each day** goes to 25 (was 5) and can be typed, like Videos a day.
- **A topped-up day is left as it is** (`respread.evenAlready`, now also what the phone's `keepEven` checks): every
  gap between a third and twice the average one counts as even enough. A day going from 29 to 48 has its videos 15
  to 55 minutes apart; moving them all to exact even times would take each one out of Postiz and put it back -
  some 1,300 requests for this week, two days of Postiz's hourly limit, holding up the new videos. A day badly
  lopsided (squeezed into 11 to 5, two on top of each other) is still moved.

## Fix: the soonest videos get Postiz's hour first, so none goes out late
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
One of his videos due at 22:45 UTC went past its time still out of Postiz (it takes the next free time, nothing
lost). Postiz's hour went to videos days off: the Posts screen's nudge (3 stuck posts each time it is read, every
minute on the Cutter server) took the newest made first, and a post refused many times waited a flat half hour
and came due after the hour had opened and filled. Now the nudge takes the soonest first, like the scheduler, and
skips a login whose Postiz is busy; and every "too many" post is tried again the moment its Postiz hour is out.

## Fix: his friend's videos stuck out of Postiz all day; even days no longer moved again
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What happened (2026-10-26):** his friend's 80 videos taken out by the respread sat out of Postiz all afternoon
with his Postiz hour free. Three things together:
- A video Postiz couldn't take far ahead, on an account Buffer backs up, is parked until a few hours before its
  time - and the new hourly count (`PostizWait`, "this hour's share is used") parked it the same way, for hours.
  Now `PostizWait` on a video more than an hour off goes to `failed()` and is tried again when the hour is out
  (no try spent). Parking is left for Postiz being down.
- The half-hourly "ask Postiz again" for parked videos (`probePostiz`) went by the parked videos' last change - and
  the respread changed them on every go, so it never asked. It keeps its own note now (`probe:<login>` in
  `cutter_config`).
- One login's Postiz hour running out stopped the scheduler for every login (`postizBusyUntil` was one for all).
  It is per login now (`postizBusy`); the tick looks at up to 60 due posts and tries 10 of the logins not waiting.
**The respread moved what was already even (`respread.ts` `evenAlready`):** worked out afresh each time, the rest of
today shifted a little with every go, and so did every new day the batch made (its even times differ from the
respread's own) - each one in Postiz taken out and put back for nothing. A day whose videos are already evenly
apart (every gap within 40% of their average, and today's not bunched up in what is left of it; a whole day's
last-to-first gap counts) is now left as it is. The parked 80 were put back to be tried at once by hand
(`retry_at`), with his friend's hour free.

## Postiz's 30 requests an hour, shared out: posting first
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What happened (2026-10-26, 06:00-14:00 UTC):** after the respread took videos out, only 60 of about 470 went back
into Postiz in 8 hours. The scheduler runs every 5 minutes and, each time, read Postiz (what went out, views) and
retried a refused post - and Postiz counts the questions it turns away too, so both accounts stayed at "too many
requests" all morning. Nothing was lost or went out late (posts due were put in when a request got through, or
parked until a few hours before their time).
**Now (`postizAllowance` in the posting function):** every Postiz request is counted per Postiz key, by the hour, in
`cutter_config` (`postiz-use:<hash of the key>` - never the key). Reads - checking what went out, views - may use
12 of the 30; putting videos in and taking them out the rest (28). After Postiz says "too many", nothing is asked
of it until its hour is out (at least 15 minutes), instead of a refused question every 5 minutes. A post that
waits for that (`PostizWait`) spends no try, so it never goes back to "To approve" for it. Should the counting fail,
Postiz is asked anyway.

## Fix: videos taken out of Postiz by the respread go back in soonest first
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
Before the pacing above was live, his phone's respread took 245 scheduled videos out of Postiz while Postiz,
at its 30 requests an hour, turned the putting back in away ("too many requests"). They wait as approved and are
tried again every 15 minutes (then every half hour); one still out at its time takes the next free time - none is
lost, but the soonest must get in first.
- The tick tries due posts soonest first (`post_at`, was oldest change first), and stops for the run at Postiz's
  first "too many" (`postizBusyUntil`, 5 minutes) instead of spending ten tries a minute being turned away.
- The respread takes nothing more out of Postiz while more than 3 of the login's batch videos are waiting to go
  back in, or while Postiz is busy.

## Spreading what is scheduled: paced to Postiz's 30 requests an hour
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself).
**What happened (2026-10-26):** the first run moved 20 of his videos in a minute, then Postiz answered "too many
requests" - it lets an account make 30 requests an hour (its docs), and moving a scheduled video takes two (out,
back in). Nothing was lost: the 31 taken out wait as approved and go back in by themselves as Postiz allows, hours
before their times; the rest stay at their old times until moved.
**Now:** `respreadBatches` takes at most 6 scheduled videos out an hour per login (`RESPREAD_PER_HOUR`, 12 requests,
counted in `cutter_config` `respread:<profile>`), so new videos still get into Postiz, and stops for the hour at the
first "too many requests". Videos not in Postiz yet (waiting, approved) still move at once - they cost nothing.
Soonest first, so each day is done well before it comes. The phone and the Cutter server ask again every half hour
(`keepEven`), so it finishes by itself with the app closed; the phone says how many moved and how many follow.

## Spreading what is scheduled: the Cutter server does it too
Only ./deploy.sh is needed; each Railway server rebuilds by itself.
He asked why the phone had to stay open about 10 minutes while a few hundred scheduled videos were moved to
their even times. `keepEven` now runs on the Cutter server's page as well (it was left out in `SERVER_MODE`):
the server is open day and night, so the moving carries on with the phone closed, and later uneven days are put
right there too. Both running at once is harmless: the posting function moves each video once (it claims it).

## Batches post around the clock, evenly - and what is already scheduled is moved to match
Needs deploying: run ./deploy-server.sh (./deploy.sh runs it by itself when it sees the posting function changed).
**Why (2026-10-26, his words):** "Why is it that posts only happen between 11 am and 5 pm? ... One day I'm going to
do 125 posts a day ... They have to be compressed by a 24-hour period. Always has to be posting." And: "If it's 2
posts, 10 posts, or 50, it all has to be evenly separated", "I don't want them to always be in the same minute",
"change the already scheduled posts ... I'm not doing that manually". Most campaigns' posting windows were 11 AM -
6 PM (the old default, written in by "Random times for every campaign"), and a batch drew its times from it.
**Now:**
- A batch's times ignore the window: `window.evenTimes` spreads them evenly over the whole day - one every
  24 h / n, the row moved a quarter to three quarters of a step each day (so the minutes change), each nudged up to
  a tenth of a step, never on a minute ending in 0 or 5. Across midnight the gap stays half to one and a half steps.
  `posting.batchTimesOn` uses it; his own fixed times stay, the rest placed where the day's whole number would
  sit evenly, farthest from his (`stackTimesOn`, which also places videos added to a day that has some).
- The server keeps an even time to the minute: `batch.batchJitter` gives the usual 0-9 minutes only to round
  times (his own), so 125 a day 11 minutes apart don't come out 2 minutes apart.
- What is already scheduled: the posting function's new `respread-batches` (`respread.ts` `planRespread`, tested):
  for each campaign and day from today, the videos not out yet are put at the day's even times - today, over
  what is left of it after 20 minutes; posted ones and ones due in 20 minutes stay. A video waiting for approval
  just gets its time; one scheduled comes out of Buffer, then Postiz, and goes back in at its new time with the
  video Postiz already has - no approving again, no upload. Under a minute a call, soonest first.
- The phone does it by itself (`keepEven.ts`, from `CampaignApp` when the app is open, every half hour): once for
  everything after this update, then for any campaign whose coming days came out uneven (`unevenCampaigns`), at
  most hourly. It says "Spread N scheduled videos evenly over the whole day."
- Batch tab: "Spread over the whole day, different times each day - today ..."; the campaign line says "around
  the clock". The window still sets when New post's posts go.
Checked: unit tests for the even times, the plan (a day squeezed into 11-5 comes out evenly over 24 h; the same plan
twice moves nothing; today only the rest of the day) and the uneven-day check; the posting function type-checks
with Deno as before (its one old error unchanged). Not run against Postiz from here: watch the first round's notice
and the posts' new times in Posts.

## Apple's emoji: kept that way for everyone
Only ./deploy.sh is needed; the Railway servers rebuild by themselves.
After his friend's batch videos came out with Google's emoji, three guards so it doesn't happen to anyone again:
- Any iPhone (or Mac) with a server sends the pictures of a headline's emoji before the headline itself reaches
  the server - checked by a test that has the clip upload, the emoji picture and the bank in that order
  (`serverLink.test.ts`). The server's videos wait for the pictures it has been sent (`headlineFontReady`).
- A server about to draw an emoji it has no picture for reports it, once per emoji (`emojiSprites.checkPictures`,
  a `check`/`emoji` report naming the emoji and the headline) - seen in the reports before it is seen in posts.
- A test fails if any headline line in `overlay.ts` is drawn without `drawLine` (the one way the pictures are used).

## The server's videos have Apple's emoji, not Google's ("Samsung emojis")
`./deploy.sh` for the phones; each Railway server rebuilds by itself.
**What happened (his friend's posts, 2026-10-25):** the Cutter server draws the headlines in Chrome on Linux, which
has only Google's emoji, so the batch videos it made showed them instead of the iPhone's. Apple's emoji font can't be
put on a Linux server.
**Now:** the iPhone draws each emoji of the batch's headlines and step names as a picture, with its own font, as it
always drew them in his videos (`emojiSprites.ts`: `drawEmoji` - cut to its ink, with its advance and where it sits
from the baseline, in ems). They are kept with the bank (`bank.emojis`, bank files named `emoji-<code points>`) and
go up with the clips (`serverLink.withEmojis`, `bankFiles`). The server's page loads them (`serverMode`;
`headlineFontReady` waits for them before a video is made) and `overlay.ts` draws each picture where its emoji goes
(`drawLine`, `measureLine`; an outline goes round the words only, as on the iPhone). The server keeps them like the
clips (`main.mjs` `bankFileIds`). A phone draws its own emoji as before; only an iPhone's (or a Mac's) pictures are
sent. Checked in Chrome here: a headline drawn from pictures made this way lands on the same size, height and place
as the same headline drawn normally. Not seen on a real iPhone + server yet: new emoji only reach the server the next
time the phone opens the app with signal.

## Fix: the server's Chrome started and quit every 5 seconds ("chrome stopped 21")
Nothing to deploy with ./deploy.sh: each Railway server rebuilds by itself from this push.
**What happened (2026-10-25, his server's log):** `chrome started` / `chrome stopped 21` every 5 seconds. Exit 21 is
Chrome's "profile in use". A deploy restarts the container and stops Chrome hard, and Chrome's lock file
(`SingletonLock`, naming the old container) stayed on the volume; every Chrome after it took the profile as in use
by another machine and quit at once. Reproduced here with Chrome for Testing: exit 21 with such a lock.
**Now:** `startChrome` removes `SingletonLock`, `SingletonSocket` and `SingletonCookie` before it starts Chrome -
only this server runs Chrome on that volume, and never two at once - and the same Chrome then starts and runs. A
Chrome that still quits right after starting waits longer each time (10 s, 20 s, 40 s ... up to 5 minutes), and the
log says so, instead of starting every 5 seconds.

## Fix: "The server went quiet" while the phone was only sending clips
Only ./deploy.sh is needed.
**What happened (2026-10-25):** after his server's disk was made new, the phone sent every clip up again - many
minutes - and the Batch card said "The server went quiet - nothing from it for 12 min". The server was fine: the
phone asks how the server is doing once per round of sending (`serverLink.linkOnce`), and that round was still
sending clips, so the last answer it had grew old.
**Now:** while a round is still sending, each 30 s tick asks the server's status anyway, and the status keeps when
the phone asked (`askedAt`). "Went quiet" is measured from that question - the server's page silent for 10 minutes
at the moment it was asked - never from the phone not asking.

## Batch card: "Stopped" says the made videos still go out
Only ./deploy.sh is needed.
A stopped batch's card said **Stopped**, and he read it as his 18 videos for today being stopped. It now says **Not
making new videos** - "The 18 already made still go out at their times. Tap Start below to make more."

## Fix: ./deploy.sh failed on the Mac ("differs ... only in casing")
Only ./deploy.sh is needed.
The Batch tab's new card had its logic in `batchStatus.ts` beside `BatchStatus.tsx`. A Mac's disk doesn't tell
capitals apart, so `./BatchStatus` found the logic file and the build stopped - nothing was shipped. The logic is
`batchNow.ts` now, and `caseNames.test.ts` fails the checks whenever two of the app's files (tests aside) differ
only in capitals, so it is caught here, before his Mac.

## Batch tab: one card at the top says what the batch is doing
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Why (2026-10-25, his words):** "the UI is disgusting on the batch, so we don't even know if posts are being made
or not." What the batch was doing was six grey lines under every setting, at the very bottom of the tab.
**Now:** a card right under the campaign picker (`BatchStatus.tsx`, its logic in `batchNow.ts`):
- One headline with a dot: **Making videos** (green), **Up to date** (green), **About to make more**, **Paused**,
  **Not making new videos** (grey), or what is wrong in red - the server out of reach or out of room, **The server went
  quiet** (no word from it for 10 minutes while the batch runs), or **N couldn't be made**. Where: on the server,
  this phone or the engine.
- **Now:** the video being made and how far it is (the server now reports its progress, and how many failed).
- How many more are waiting, and **Last video ready N min ago** - the newest of the batch's videos in Posts.
- **Next 7 days:** each day's count ready of its number (green when full), and a bar - gone out (green), ready
  in Posts (blue), being made (grey). On this phone a failed video no longer counts as being made.
- Server checked in N ago, and the GB free. **Stop** is in the card.
The old lines ("Next 7 days: X of Y", "On the server now", "Made through", the phone's "Making 3 of 6" bar) are
gone; the "Makes the next 7 days now" line stays under Start while the batch is stopped.

## Cutter server: says when Railway's plan is too small, and keeps its disk for what matters
Nothing to deploy with ./deploy.sh for the server (it rebuilds by itself on Railway); `./deploy.sh` brings the
phone's side (the warning in Settings and the Batch tab).
**What happened (his friend's server, 2026-10-25):** "the volume is 98% full in the first minute", then "the
deploy crashed". The server's reports: `QuotaExceededError Encountered full disk`, `FILE_ERROR_NO_SPACE`,
`Failed to write blobs` - the disk was full as soon as the clips went up, and videos couldn't be kept to send.
His Railway is most likely on the free plan: 0.5 GB of disk and 0.5 GB of memory, too small for Chrome making
1080x1920 videos.
**Now:**
- `/connect` and `/status` give the disk's size and the memory the server may use (`room` in `server/main.mjs`,
  from the volume and the container's cgroup). `serverLink.roomProblem` turns that into one line: under 1 GB of
  either is "Railway's free plan - take Hobby, then a 5 GB volume"; under 0.5 GB free is "almost full". Settings,
  Server shows it in red instead of "Connected", and the Batch tab's server line too.
- Chrome's own cache goes to the container's disk, capped at 64 MB (`--disk-cache-dir`, `--disk-cache-size`), not
  the volume, and the clips the page reads are `no-store`: Chrome no longer keeps a second copy of each one.
- Chrome that can't start (missing, out of memory) is tried again, instead of taking the whole server down with
  it; an unhandled failure is logged, never a crash.
- A tall iPhone clip is made H.264 at most 1620 across (`TALL_WIDTH` in `readable`): the videos are 1080 across,
  zoomed in up to 1.45 times, so that keeps every pixel. Kept at 4K, H.264 at that quality took 2-4 times the
  iPhone's own file - a 3 s 4K test clip: 27 MB as HEVC, 168 MB as 4K H.264, 67 MB at 1620 - and a bank of them
  filled the disk. It is twice as fast too. Wide clips keep their full size (9:16 is cut from their height).
- The page's check after each start no longer says "this phone can't read 4K iPhone video" on the server: it
  makes iPhone video H.264 with ffmpeg and writes sound with its own encoder, so those two checks are the phone's
  only.

## Cutter server: its log says which version it runs
Nothing to deploy with ./deploy.sh; each Railway server rebuilds by itself.
The server's first log line now reads `for the phone on :8080 - version <commit> (<service name>)`, the same
version `/health` gives. With two servers (his and his friend's), Deploy Logs then show at once whether one missed
an update - his friend's had auto deploy off and stayed on an old build.

## Railway: the Cutter server builds with nothing to set
Nothing to deploy with ./deploy.sh. On Railway, each server rebuilds by itself from this push.
**What happened (2026-10-25, his two servers):** both Railway addresses showed the Cutter app itself (its sign-in)
instead of the server. Railway no longer lets a new service use a config file ("Config as Code is deprecated ...
services that have never used Config as Code cannot opt in"), so the "Config file path" `/server/railway.json`
step did nothing, and Railway built the repo as a plain website.
**Now:** the server's image is the `Dockerfile` at the top of the repo (moved from `server/Dockerfile`), which
Railway uses by itself. `server/railway.json` stays, pointing at that same `Dockerfile`, for a service that took
it as its config file before Railway closed that (his friend's shows "Config as Code is deprecated"): it keeps
working until 2026-12-01 and builds the same server. The server also answers the phone on 8080 when Railway's
own `PORT` is another, so the address made with port 8080 always reaches it. A working server's `/health` is one
line of text, `{"ok":true,...}` (`server/README.md` says how to tell).

## Fix: Stop now stops the batch, and the hook buttons work while it is making
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What happened (his friend, 2026-10-24):** Stop only stopped the next days from being planned. A top-up queues up
to a week of videos at once, so after Stop the phone went on making every one already queued, video after video:
"it never wants to stop". And every button of "How each hook is doing" ("Change to...", "Stop using it", "Change
words") and Start over were greyed out while any video of the campaign was being made - with a batch running, that
is all the time, so they never worked.
**Now:** Stop takes the videos waiting to be made out of the queue at once (`batchRun.stopBatch`: as a hand-over
does it - their mixes freed, the days counted again from what is left). Videos already in Posts keep their times;
the one being made that minute is finished. A batch stopped on an older version with videos still waiting shows
"Stop the N waiting to be made". The hook card's buttons and Start over work while the batch is making: a tap
waits for a top-up that is running (`batchRun.nextInLine`, instead of `oneAtATime`, which dropped it), then reads
the jobs as of the next draw so the ones that top-up queued are included. The video being made at that moment is
finished as it was, and the message says so. "Drop a hook that does badly by itself" is no longer skipped while
the batch is making either.

## Fix: "How each hook is doing" and "Change to..." missing on a batch with no look picked
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What happened (his friend, 2026-10-24):** on a batch where no headline look was ever picked in the Batch tab, the
videos use the angle's own look but none of them recorded it, so the card had no line per look - nothing to "Change
to..." from. Those videos now count as the angle's look (`batchHooks.assumedLook(bank, angleLook)`, given
`angle.headline.style` by BatchView), so the look line shows with its "Change to..." chips as soon as one of its
videos is still to go out. The card is far down the tab: a "Change a look on the videos not out yet ↓" link under the
batch's status line jumps to it.
**Also:** the hook card's sums and the weak-hook check were React hooks placed after the tab's early returns
(no posting profile / no campaign), so a tab that went from one of those to the batch could crash with "rendered
more hooks". They are plain sums on each draw now, and the weak-hook check runs from a small `WhenChanged`
component.

## Fix: a post made with "Pick a time", then given music, vanished - and posting it again showed nothing
Only ./deploy.sh is needed; then close the Cutter and open it again. Post the video again from New post: it goes.
**What happened (Lock in, 2026-10-24):** a video posted from New post at a picked time (tomorrow 3:53 PM) was given
music three times. Each version with music lost the picked time and went to the campaign's next time (today 3:19
PM), and each took the one before it out of Postiz the moment it was queued - before it had even been uploaded. The
last one never arrived, so nothing was left anywhere. Posting the video again from New post then made the same
post key as the first one (same video, campaign and day); the server handed back that rejected post, and nothing
showed.
**Now:**
- Music on a post made by hand keeps the time he picked for it (and it still needs no approving).
- The old version (music added, or Edit again) comes out only once the new one is on the server. If the new one
  can't get there (no signal, app closed), the old one stays until it does. One due within 15 minutes still comes
  out at once, as before, so both can't go out.
- A video posted again from New post after its post of today was rejected is a new post, with a key of its own.
**How:** `SendEntry.replaces` + `outbox.retireReplaced` (after `sent`, and again on each run for any left over),
`outbox.replaceNow`, `musicAfterSend` (`byHand` with the post's own time, `replaces`), `CampaignApp.retireOld`
(returns the key to replace later), `NewPost` (`~anew-` key when today's post with its key was rejected).
Tests: `musicAfterSend.test.ts`, `outboxReplace.test.ts`, `newPost.test.tsx`.

## Updates install by themselves, even with a batch running
Only ./deploy.sh is needed. This one still arrives the old way (the "Update now" line at the top of the screen, or
closing and opening the Cutter); every update after it installs by itself.
**What was wrong:** a new version only loaded once nothing at all was waiting to be made. A batch tops itself up, so
on a phone with a batch running that moment never came: his friend's phone stayed behind, with an "Update now" line
at the top of a screen he had scrolled away from. (His friend's iPhone also has two Cutters - the home-screen one, up
to date, and one in a Safari tab that was days behind; they don't share anything on an iPhone.)
**Now:** once a new version has downloaded, the batch starts no new video; when the one being made is done, the
Cutter starts again into the new version - the same safe restart it does after a stall: never while he types, edits
or goes through a screen, only once what is being kept and sent is saved - and the batch carries on where it was.
A line at the top says so meanwhile. The plain cutter keeps its "Update now".
**How:** `UpdateBanner` (`UPDATE_READY_EVENT`, `updateDownloaded`, `handled`), `CampaignApp` (`updateWaiting` holds
the queue, then `restartPage`; `restartPage` also waits out any screen he is going through, `inFlowRef`).

## Batch: change a look's scheduled videos to another look - only those are made again
Only ./deploy.sh is needed; then close the Cutter and open it again.
**How to use it:** Batch tab, "How each hook is doing": each look has a line (Snapchat, Outline, White box, Claude +
X). Tap **Change to…** on the one that doesn't work, then the look you want - say Claude + X to Snapchat. Every
Claude + X video not out yet (scheduled in Postiz, waiting, or still to be made) comes out and is made again in
Snapchat, at its own day and time, with the same reaction and clips; one from Claude + X takes one of his
headlines. Claude + X stops being made and its share goes to Snapchat. Every other video stays exactly as it is.
**Which videos it can find:** a Claude + X video is told by its words, so all of them, old or new. A headline video
made before today doesn't record its look: when the batch has one headline look picked now, those count as that
look; with several, they show as "made before looks were counted" and can't be picked by look. From now on every
batch video records its look, one look or several, so any look can be changed later.
**How:** `batchRun.changeLook` (takeOutHook, then `batch.recastPicks` remakes each at its slot - never a combination
already made, next headline or amount instead; a slot too soon, or a clip no longer in the bank, is left to the
top-up), `batchHooks.swapLook`/`lookChoices`/`assumedLook`, `batchRun.videoOf` (shared with `planVideos`; a one-look
batch's videos now carry that look), `CampaignApp.addBatch` (`batch.look` always), `BatchView` `runChangeLook` and
the look lines in `HookResults`. Tests in `batchRun.test.ts`, `batchHooks.test.ts`, `batchView.test.tsx`.

## Captions stay on the words: fixing them by hand no longer slides them early
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What was wrong:** the captions are fitted to the cut (`captionWords`) every time they are shown - opening Captions,
every keystroke while fixing a word, the edit screen, and again when the video is made. Each pass started from the
times the last pass had fitted, and moved the last words before each cut up to 0.1 s earlier again. A video
checked quickly was fine; one where he typed fixes came out with words before each cut running well ahead of his
voice - "sometimes out of sync".
**Now:** each caption keeps when it was heard (`CaptionWord.heard`) and every pass starts from that, so going
through again changes nothing. A phrase retyped with more or fewer words is shared out over when it was heard.
Videos whose captions were already checked before this update keep the times they had.
**How:** `captions.ts` (`heard`, `heardTime`; `captionWords`, `retimePhrase`, `withRestored` use it);
test `captionSync.test.ts` (10 passes and a word typed a letter at a time land where one pass did).

## Batch: see how each hook does, stop one or change its words, and the batch remakes those videos
Needs deploying: run ./deploy-server.sh, then ./deploy.sh; then close the Cutter and open it again. No database change.
**Now, in the Batch tab, under Headlines - "How each hook is doing":**
- One line per hook: each headline (its words) and Claude + X, with how many went out, their views a video (read a
  day, three days and a week after posting; "views not read yet" until then) and how many are still to go. When the
  batch mixes looks, a line per look too (White box / Outline / Snapchat / Claude + X).
- **Stop using it** on any line: the videos with that hook not out yet come out (scheduled ones taken out of Postiz,
  queued ones dropped), their mixes are free again, and a running batch makes others in their place at once. Posted
  videos and one being made stay.
- **Change words** on a headline: type the new words; the videos with the old words not out yet come out and are
  made again with the new ones. The old words leave the list, the new ones start fresh.
- **Drop a hook that does badly by itself** (a switch, off until you turn it on): once 5 of a hook's videos have their
  views read, one averaging under half of what the other hooks get (over 5 of theirs) is stopped the same way, and
  the card says what was dropped and the numbers. Nothing to type.
- Videos made from now on carry their look, so the per-look lines count them; videos from before count by their
  words only. On a batch handed to the server, the lines show but the actions wait until the batch is back on the
  phone.
**How:** `batchHooks.ts` (`hookOfPost/Job`, `hookStats`, `groupHooks`, `weakHooks` with `WEAK_AFTER`/`WEAK_SHARE`,
`dropHook`, `dropLook`, `changeHeadline`), `batchRun.takeOutHook` (next to `startOver`: stops and unmakes only the
matching videos, recounts the days, keeps running), `BatchView` `HookResults` + `runTakeOut` + the automatic effect;
`JobBatch.look` set in `CampaignApp.addBatch`, server `batchInfo` keeps `look`, `postView` sends `batch.look` and the
post's `views`; `BatchBank.dropWeakHooks`, `droppedHooks`. Tests: `batchHooks.test.ts`, `batchRun.test.ts`.

## A video you add is listened to next, not after the whole batch
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What was wrong:** the queue made "videos for a chosen angle" before "the day's videos to listen to" - and the
batch's own videos count as the former. With a batch topping itself up (25 a day, a few minutes each), a video you
had just added sat at "Waiting to be listened to" until every batch video ahead of it was made, with nothing on the
Videos screen to say why (batch videos live on the Batch tab).
**Now:** approved videos first (as before), then the videos you added, to be listened to, then anything else you
added by hand (a reaction, clips and music), and the batch and format videos last - they make themselves whenever
the app is open anyway. The batch video already being made finishes first (one at a time); the row says so:
"Waiting to be listened to · after the batch video being made".
**How:** `CampaignApp` queue order (`approved` -> `queued && day` -> `queued && !day && !batch && !forFormat` ->
the rest), `behindLine` -> `JobRow` `behind`.

## A plan for the whole line and for students, written down (nothing built)
No deploy. `docs/PLAN_AUTOMATION_AND_STUDENTS.md`: how a campaign could go from the Reddit bot to the planner to the
Cutter to posted with as little of him as possible (A1-A7, in the order worth building), and how a few students
could get the tools privately - invite only, locked to their phones, paused or removed by him, their data and keys
apart, a first-run that walks them through, and what each would cost (B1-B8). Logins stay uncreatable until he OKs
part B.

## Captions on the word, phrases that stay up, and three taps gone from every video
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Changed for you (say if you want any of it back):**
- Captions screen: "Captions on the hook?" is no longer two buttons to choose between on every video. It is a switch,
  set the way you set it last, under the video's questions; Next keeps it. One tap instead of two, 25 times a day.
- Edit screen: the caption size and position you pick are remembered for the next videos, like the style already
  was. The same two picks in Settings are gone - they were the second place for one thing.
- Videos: an approved video waiting its turn can be opened and removed from the list (it could not be touched until
  it was made).
**Captions:**
- A word timed by the letter model stays on its word: the pass that gave a sentence's last words a quarter of a
  second to read used to move every word near a cut earlier - up to 0.9 s ahead of its sound on a fast ending. Now
  only words heard late (whose time was never known) are moved freely; a word timed exactly moves at most a tenth
  of a second.
- Highlight and Phrase styles: a breath inside a phrase no longer blanks it - the phrase stays up to the pause that
  starts the next one (half a second), as the style's own description said.
**Also:**
- A video is given three minutes, not 90 seconds, while the speech or letter model loads: a slow load on a phone
  that had just run the other model counted as the phone stuck, and restarted the page for nothing.
- The page never restarts itself over an open edit screen or editor (what you did there is written when you
  finish, and a restart would have lost it); it waits until you leave.
- A video whose "copy to send" could not be kept is said on screen; the edit screen repaints only when something
  changed; the three phone checks run together (the "restart the iPhone" advice came after up to 18 s); a request cut
  off by the page going away is no longer counted as a crash in the reports.
**How:** `CheckQuestions` (`hookOn` switch, `lastHookChoice`), `CampaignApp.setCaptionSize/Position` call the
default setters, `SettingsView` `CaptionPlace` gone; `captions.captionWords` (`pulledBack`, `MAX_EARLY_SEC`, in-order
pass), `captionAt(..., hold)` + `PHRASE_HOLD_SEC` (render, reactionRender, CaptionReview, EditScreen); `JobRow`
`expandable`; `CampaignApp` `stallLimit`, `inEditor`; `mediaProbe.mediaHealth`; `report.ts` AbortError;
`manualPictures` dead exports gone.

## Screens cleaned up at phone size: nothing runs off the edge, nothing cut short
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Now** (checked on screenshots at 440x956 and 402x874, dark and light):
- Formats: a format's page no longer scrolls sideways - each line's "2 takes · 1 made" and its + Takes ↑ ✕ buttons
  stay on the card. The tab says "No format yet" and what one is, instead of only a button.
- Posting (a campaign's times): "Between 11:00 AM and 6:00 PM" keeps both time boxes on screen; "3 a day" is a
  proper select; the Instagram place and Buffer key boxes are boxes again (they had the card's own colour, so only
  the words floated); long placeholders shortened so they aren't cut mid-word.
- Videos: the status line under a video shows up to two lines, so the reason it needs you and the headline are
  read whole; "Made, not sent" keeps its Remove on the card. Campaigns and Settings lines the same.
- Captions screen, Batch edit, a row's details: the music ▶ sits beside the pick instead of under it.
- Edit screen: "Video in the middle" on one line; the Claude re-check button keeps its cost on one line.
- Two-word choices ("Brand approves", "Straight away", "On the engine", "Reaction, then video") take two lines
  instead of being cut.
- Batch: Stop and Start over are buttons under the sentence, not links inside it; a format is no longer offered as a
  batch look.
- Posts: a failed post says "Not posted" instead of "As soon as it goes"; Watch says so when there is no copy to
  watch; the Select (stop) list has a line between posts. Edit again on a batch video: no tab bar or Cut only /
  Campaign videos switch over the editor, and Back goes to Posts.
- Bank: songs have Remove like pictures and videos; Analytics' number box looks like every other.
- Angle editor: the preview stays on every part, so the Look / Pictures / Sound / Effects / Clips tabs don't jump.
**How:** `campaign.css` (`.vrow-line`/`.row-line` two-line clamp, `.time-add`, `.bank-item .hint`, `input.find`,
`.music-pick`, `.format-takes`, `.clip-label`, `.analytics-target-row`, `.stop-picker .post`), `index.css` (`.seg button`
on phones), `BatchView` (`batchAngles`, actions row), `Editors` (preview on every part), `CampaignApp` (`inFlow`,
batch edit Back), `PostsView` (failed label, `Watch`), `FormatsView`, `MusicBankView`, `InstagramPlace`, `SettingsView`,
`CaptionReview`.

## Batch: a typed "Videos a day" applies when you leave the box; posting through midnight takes its times
Needs deploying: run ./deploy-server.sh, then ./deploy.sh; then close the Cutter and open it again. No database change.
**Now:**
- Batch: the "Videos a day" number applies when you leave the box (or press Enter), not on every keystroke. Typing
  "30" used to apply "3" first: a pause of a second over it stopped the week's posts in Postiz and made them all again.
  − and + still act at once.
- Batch: the tab's list of posts is kept fresh (every minute, and when you come back to it), so "Next 7 days: X of Y"
  and the Start over note no longer read a list from when the tab was opened.
- Posting: a campaign whose random times run past midnight (say 10 PM to 2 AM) now takes its own times for a video
  made today. Judged by the date alone, this morning's early times (last night's) always looked missed, so every such
  video was spread "late" until midnight instead; and late in the evening, with tonight's times gone, the next is
  tomorrow's early one, not a day later.
- Bank: taking a picture out asks first, like videos and songs do.
- Formats: a format's page no longer re-plans the month's schedule on every tap.
- Unused styles taken out.
**How:** `BatchView` number box (`perDayDraft` applied on blur/Enter), posts read on a timer; `slots.sessionOf` +
`pickTime({ session })` (`takeSlot` passes it), tests in `slots.test.ts`; `BankView` confirm; `FormatsView` `placeKey`;
`campaign.css` (`.sound-grid`, `.sync-row`, `.mode-row`, `.pic-list`, `.pic-row-main`, `.pic-row-controls` gone).

## Two crashes fixed, every post shown, nothing goes out after a Stop, and posts stop coming back to approve
Needs deploying: run ./deploy-server.sh, then ./deploy.sh; then close the Cutter and open it again. No database change.
**What the reports showed:**
- The two crashes of 2026-10-22 19:22 ("undefined is not an object (evaluating 'o.filter')" and "'e.map'") were one
  answer from the server cut off mid-way: the phone took an unreadable answer for "no posts" and the Posts screen fell
  over on it. The crash "The object is in an invalid state" (five times across builds) was the angle preview drawing a
  logo picture it had just let go of, when the logo was switched off or changed.
- 15 scheduled and 3 waiting posts were missing from the friend's Posts screen: the server sends the newest 300 rows,
  and a Stop or a Start over (hundreds of rejected rows at once) pushed live posts off the end.
**Now:**
- Posts: an answer cut off is tried again by itself, never shown as an empty list. The angle preview never draws a
  picture it has let go of.
- Posts: every post still to go is always in the list, whatever happened lately; the finished ones of the last three
  days after them.
- Posts: a post stopped, taken back or replaced (Add music) in the very moment the server was putting it into Postiz
  stays stopped - the server takes what it just created out of Postiz again. Before, it went out anyway, and with Add
  music both versions did.
- Posts: during a Postiz outage an approved post stays approved and is tried every half hour for a day, instead of
  coming back to To approve after an hour (25 to approve again, every hour). Take back works on it all the while.
- Posts: a post Postiz publishes late is still seen as posted - the server keeps asking (every 8 minutes, then hourly)
  for three days, and only then says "Postiz never said whether it went out", with Post again. One from 2026-10-16
  had sat in Scheduled for a week.
- Posts: a caption the server rewrites or re-tags while the screen is open shows up in the box, instead of the old
  words going back on the next tap. Take back is there on every approved post (one with no time yet had no way back).
  Approve all approves three at a time instead of one after another.
- Videos: a made video whose copy to send couldn't be kept says so on screen (it used to look sent). "Send to Postiz"
  no longer shows on a remade video already in line.
- A video that can't be sent until you act (its copy gone) is no longer retried every five minutes; Try again puts it
  back in line. The same report within ten minutes is sent once (one missing bank file sent 200 reports in 7 s).
**How:** `posting.call` (unreadable body -> retry), `askPosts` (`posts ?? throw`); `Preview.tsx` (`logoRef`, closed
bitmaps never drawn); server `listPosts` (live + recent, two reads), `updateIf` + `scheduled()` guarded on
`approved` (and `deleteScheduled` when not), `failed()` `LATER_GIVE_UP`, `creating_at: null` on every retry,
`checkPosted` (`UNCONFIRMED_MS`, hourly after six looks) + `giveUpUnconfirmed` in the tick, `unschedule` past check
only when scheduled; `PostsView` `typed` caption state, Take back, `approveAll` three workers; `CampaignApp.sendToPostiz`
notice, `postByHand` via `jobOfPostKey`; `outbox.pump` skips `stuck`, `retryStuck`; `report.ts` `SAME_REPORT_MS`.

## "Cut "um"s and stumbles" works: the model is told to write them down, and each is cut between its neighbours
Only ./deploy.sh is needed; then close the Cutter and open it again. Settings, Speech, "Also cut "um"s and stumbles"
is the same switch as before (off unless you turned it on).
**Why it never worked, with the proof:**
- The speech model never wrote the "um"s down. Whisper was trained on transcripts with them taken out, so left to
  itself it leaves them out: across the 219 videos posted from the Cutter (29,650 words) its transcript has "um"
  once. Run here with the phone's own model (whisper-tiny.en, the OpenAI weights) on 89 s of radio talk, it wrote 0
  "uh"s; a model trained on word-for-word transcripts (NeMo conformer) heard 14 in the same clip. A cut can only
  remove a word that was heard, so nothing was ever cut.
- Even when one was heard, the cut asked for a true pause on both sides of it, and an "um" is said straight on
  from the word before ("at least, um, you know"): on the recordings here not one heard "uh" passed that check.
**Now:**
- When the switch is on, the model is told "So, um, I think, uh, yeah." after the brand names before it listens,
  and writes down the fillers it hears. Measured here: 7 of the 14 "uh"s in the radio clip, the "um" in a phone
  call; none invented on read speech, laughter or French. A longer prompt got the model stuck repeating itself, so
  the prompt is short - and any stretch the model does get stuck on ("okay, okay, okay..." - it happens with the
  names alone too) is heard again with the names only, and failing that the loop is folded to two.
- The letter model that times the captions now also listens between the words it placed: a stretch that spells
  "um", "uh", "hm" and nothing else, for long enough, is an "um" the speech model left out. And an "um" the speech
  model wrote where the letters say a real word ("THE") is kept as the word it was.
- Each "um" and stumble is cut between the word before and the word after it, at the quietest moment near each,
  no pause needed - with the words timed exactly by the letter model. The sound still has the last word: a cut
  holding a second separate sound, or more sound than an "um" makes, stays in. With rough times only (the letter
  model could not run) the old careful rule stays, so a rough corridor never reaches into a word.
- Checked here on two real recordings run through the app's own cut (`umsFixture.test.ts`, fixtures in
  `fixtures/ums-*.json`): every "uh" the model heard is cut, each between its neighbours, no real word touched.
  Not checked on an iPhone: the word-level times the phone's model gives with the longer prompt, and what the
  letter model hears over an "um" there - each video with the switch on now sends a `check`/`ums` report ("4 "um"
  heard (3 by the speech model, 1 by the letters), 3 cut, 1 left in; 0 stumble cut; exact times") to see.
- Captions never show an "um" or an "uh" - cut or not - as TikTok's don't; the model's notes for sounds that aren't
  words ("[Music]", "(laughs)", "♪") are no longer words either. The caption written for the post leaves them out
  too. The edit screen shows every cut as before, so an "um" cut wrongly can be put back.
**How:** `keywords.FILLER_PROMPT` + `listeningPrompt(names, { fillers })`, `pipeline.listen` (`fallbackPrompt`),
`transcribe.worker` (second listen, `timedWords.stuckOn/unstuck`, `isNonSpeech`), `align.lettersBetween/fillersBetween`
+ `TimedWord.letters` (align.worker), `plan.speechCuts(..., exact)` after alignment, `soundsLikeFiller`,
`plan.fillersHeard` + `fillersLine` report, `fillerWords.isFillerWord`, `CutOptions.exact` (`edgeNear`),
`WordChunk.keep`; `captions.captionWords/withRestored` skip fillers (`CUT_ON_PURPOSE` gone); `sort.firstLineHeadline`
uses the shared check. The plain cutter's path is untouched (no prompt, no `exact`).

## Captions also shows the pictures that come up in the video
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Now:** the screen Captions opens lists "Pictures in this video" under each video's headline and music - every
picture that comes up when its words are said, each with a tick to keep it or leave it out of that video. A video
with none says "No pictures come up in this video." They left the row in the list like the other questions (a
video with no Captions screen still has them in its row).
**How:** `JobRow.PictureToggles`, shown by `CheckQuestions` (`pictures`, `onSkipPicture` = `CampaignApp.picturesFor`,
`setSkipPicture`) and by `SortedDetails` only without Captions.

## The edit screen works like TikTok's editor: move the headline, add text, put a picture or video over you
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Now, on the edit screen (Captions):**
- The headline is on the video where it will be. Drag it anywhere, pinch it (or its Size slider) bigger or
  smaller. Tap the Headline chip under the timeline to find it again; Put back returns it to the angle's spot.
  The next videos of the same angle start with it where you last put it (on this phone), until you move or put
  it back. A video keeps the spot it was approved with.
- **+ Text** puts your own words on at the playhead, in the middle, in the headline's look (White box /
  Outline / Snapchat to change). Type, drag, pinch, set how long it stays up, Start it here, Delete words.
  Words left empty go away by themselves.
- **+ Overlay** (was + Picture): a photo or video from your phone, a picture from the picture bank, or a video
  from the video bank. A video plays over you, muted, in its own box, for its own length (up to a minute);
  drag and pinch it like a picture. Pictures and videos are now dragged straight away, no first tap needed.
- Things that are up at the same time get their own row on the timeline, so they no longer cover each other.
- All of it is in the made video exactly as on the screen: same layout code for the preview and the render.
**Checked here:** a real render in Chrome (H.264) with a moved, enlarged headline, words from 1-3 s and a video
overlay from 2-4 s - each where it was put, gone after; the editor at 440x956 with a finger drag of the
headline. Not checked on an iPhone: Safari playing a second video in the editor, and the render on the phone.
**How:** `manualPictures.ts` (`source.kind` `text` / `video`, `isText`/`isVideo`, `textHeadline`, `longestFor`),
`render.ts` (`texts`, `overlays`, `overlaysLeftOut`), `pipeline.make` (`byHand`), `overlay.layoutHeadline`
(`place`), `look.withHeadlinePlace`, `headlinePlace.ts`, `CutsEditor.tsx` (`headline`, `videoBank`,
`loadVideo`, `overlayRows`, `.cuts-text-hold`), `CampaignApp.headlineEditFor/setHeadlinePlace/byHandFor`.

## Videos screen: one Captions button asks everything, the row is clean
Only ./deploy.sh is needed; then close the Cutter and open it again.
**Now:**
- Tapping Captions on a video (or Check N for several) opens one screen with everything about it: where it goes,
  the headline and its look (White box / Outline / Snapchat), the music, and - when it has a headline - captions
  on the hook. All start as they would be made, so with nothing to change it is one tap on to the edit screen.
  Several videos: each one's settings on the same screen, the hook asked once.
- The row in the list no longer has Goes to, Headline, its look, Music, Effects or Edit cuts: the Captions screen
  has the first four, and the edit screen has the cuts. Effects is gone for good - every video gets the default
  effects, as it always did. A video with no Captions screen (a reaction he doesn't talk in, or captions turned
  off) still has them in its row, without Effects.
**How:** `CheckQuestions.tsx` (was `HookQuestion.tsx`; `lastHookChoice` kept) is shown for `CampaignApp.asking`;
`startCheck` always asks, `answerQuestions` keeps the hook answer when it was asked. The four fields are
`JobRow.VideoFields`, shared by the questions screen and a row without Captions (`SortedDetails` `asked`).

## "Making it 0%": the Cutter checks whether it is the iPhone, and says so
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What the reports showed:** since 18:00 on 2026-10-22 every talking video on his phone stopped at "Making it 0%" -
a 191 MB one, a 673 MB one, then a 19 MB one - after closing and opening the Cutter too, and the plain cut as well,
while two videos made just before had gone through. Not the size, not the video, not his friend's batch (that is made
on the friend's phone; each phone makes its own videos). Something under the Cutter stopped answering: WebKit's
private storage (every video opens a file there before its first frame) or the iPhone's video hardware.
**Now:**
- When a video stops at 0%, the Cutter checks the three things every video needs - storage, the video encoder, the
  decoder - a few seconds each. If one isn't answering it says so ("restart the iPhone") instead of failing video
  after video, holds the videos (nothing is lost or marked failed), checks again every minute and carries on by
  itself once they answer.
- Storage that doesn't answer within 10 s no longer stops a video: it is made in memory instead, and the copy kept
  for sending falls back to the database after a minute.
- The report says where the video stopped (now including "opening where the video is written" and "the headline
  font") and the result of the three checks.
**How:** `mediaProbe.ts` (`mediaHealth`, `healthAdvice`; checked in Chrome for Testing: all "ok" there, and the
encoder's failure caught in a browser without H.264); `CampaignApp` StallError path; `media/outputSink.ts`
`createOutputSink` waits at most 10 s for storage (`openOnDisk`, else Blob pieces); `outbox.keepCopy` at most 60 s.

## A video that stays stuck at 0% is let go, and says where it stopped
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What the reports showed:** the phone was still on the build from 18:04, before the restart fix - and in that fresh
page the same 191 MB video stopped at 0% again on its first try. So a fresh start doesn't free that one video: it is
the video. Each stuck try cost 90 s, then another go and the plain cut (made the same way) waited 90 s each too, and
the approved video behind it ("Approved") waited its turn the whole time.
**Now:** a video stuck at 0% gets one fresh start of the Cutter; stuck again, it is marked failed straight away with
what the video is (its format, size, length) and the videos behind it are made. The report says exactly where it
stopped ("at 'making the frames' for 90 s, 0 frames read") and what the file is, so the next one can be fixed at the
cause. In the Videos list, an approved video now says "Approved · waiting its turn to be made".
**How:** `renderTrace.ts` (`traceStep`/`traceRead`/`traceWritten` from `render.ts`, `traceLine`, `describeVideo`);
`CampaignApp` StallError: restart once (`firstRestartFor`), then failed at once - no in-page retry or plain cut.
`JobRow` approved line. Test `renderTrace.test.ts`.

## A video stuck at 0% starts the Cutter again by itself
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What was wrong:** "it's just at making it 0%". On 2026-10-22 two videos were made, then a 191 MB one stopped
moving: tried again three times (each 90 s at 0%), then marked failed - and the next one (673 MB) sat at 0% too. Once
the phone's video maker goes quiet in a page (often after the Cutter was left for another app), it stays quiet until
the Cutter is closed and opened again; trying again in the same page only waits.
**Now:** the first time a video stops moving, the Cutter says so and starts again by itself - not while you type or
pick videos, and only once a video being kept is safe - and every unfinished video carries on where it was. Once
per video: if the same one gets stuck again after the fresh start, it is that video's problem and goes the usual
way (another go, the plain cut, Try again).
**How:** `stallRestart.ts` (`StallError`, `firstRestartFor`, remembered 6 h per video in localStorage);
`CampaignApp` `watched` throws `StallError`, the catch path resets the video's attempts and calls `restartPage`
(waits for `pickQuiet`, saves and outbox copies; nothing new starts meanwhile). Test `stallRestart.test.ts`.

## Instagram location on every Instagram post (waiting on Postiz)
Needs deploying: run ./deploy-server.sh, then ./deploy.sh. No database change.
**What it is:** Settings, Posting has **Instagram location**: paste a place's Facebook page link (or its Instagram
location page, or its ID) once, and every Instagram post the Cutter schedules is tagged with it. A campaign can have
its own, in its Posting (shown only for a campaign posting to Instagram).
**What's not there yet:** Postiz keeps the place with each post but doesn't pass it on to Instagram - its Instagram
settings have no location. The request and the change for them (about 30 lines) are in `docs/postiz-location`; the
day they add it, every post already scheduled shows the place, nothing to do here. Postiz accepts the extra setting
today without refusing the post (checked in their code).
**How:** `postiz/place.ts` (`parsePlace`, `cleanPlace`, `instagramPlace`), `settingsFor(..., place)` adds
`location_id` for Instagram, action `save-place`, `saveCampaign` keeps a campaign's `instagramPlace`;
`InstagramPlace.tsx` `PlaceField` in Settings and `PostingEditor`. Tests: `place.test.ts`, `postingEditor.test.tsx`.

## The music bank is shared by everyone who uses the Cutter; Analytics shows views again
Needs deploying: run ./deploy-server.sh (both functions), then ./deploy.sh; then close the Cutter and open it again
on each phone. No database change.
**Shared music bank.** A song added on any phone now shows on every phone that uses the Cutter - yours and your
friend's. Each phone's songs go up the first time it opens after the update (only the sound: a song taken from a
video is its sound alone). The others' songs show in the list at once; a song's file comes down the first time it
is played or used, so nothing fills the phone. Renaming or taking a song out does it on every phone. The same song
added on two phones is kept once. Videos already made keep their music.
**Analytics was empty** because the server's count of "videos posted to this account this week" always came back 0
(its query was written wrong), so no Instagram account ever got a "views a video" number and the tab stayed on
"Reading your views from Postiz". The count is fixed, and accounts already read get their number the first time
Analytics opens - Michaelangelo (@traderzi2), for one, is about 740 views a video this week. The week-on-week trend
fills in over the next days.
**How:** server `cutter/songs.ts` + actions `songs`, `song-upload`, `add-song`, `rename-song`, `remove-song`,
`song-urls` (behind the login); phone `musicBank.ts` `syncSongs`, `mergeSongs`, `ensureSong`, `findSong`;
`cloud.askShared`. Analytics: `postiz/index.ts` `postedThere` (jsonb `contains` as JSON text), `views` fills
`views.fillPerVideo`. Tests: `cutter/songs.test.ts`, `sharedMusic.test.ts`, `views.test.ts`.

## Posts screen: approved posts with Scheduled, one line for everything going up, no false "No connection"
Needs deploying: run ./deploy-server.sh, then ./deploy.sh; then close the Cutter and open it again.
**What was wrong:**
- About 17 Loveable zi posts for Wednesday sat in "On the way" saying "Going to Postiz…" since yesterday. They were
  approved during the Postiz outage; a post days ahead then waited until 6 hours before its time to ask Postiz again
  (the Buffer backup rule), so they looked stuck and weren't in Postiz. They were put back in line by hand
  (2026-10-22 17:30 UTC) and are all scheduled in Postiz now.
- Videos going up showed "No connection" at 0% for an hour while the phone had signal. The phone sends one video at a
  time; the others were only waiting their turn but showed the error from an earlier try. That error came from
  Supabase turning away a burst of 18 questions in 3 seconds (the Posts screen, the Videos count and the Batch tab
  all asking for the posts as each video finished) - its "too many" answer can't be read by Safari, which calls it
  no connection.
**Now:**
- Approved posts are listed with Scheduled, with their time and Take back - approved is scheduled, to you.
- On the way is one line: "12 videos going up - Now IMG_1 45% - 11 waiting their turn - Claude is writing 2
  captions". Tap it to see each one. Only a video you have to act on (its copy gone from the phone) gets its own row,
  with Try again / Stop sending.
- The server asks Postiz again every half hour for posts it turned down, and when one gets in the rest follow at
  once - after an outage they go into Postiz within the hour, not hours before their time.
- The phone asks the server once for everyone asking at the same moment, and tries once more before saying there is
  no connection.
**How:** `postiz/index.ts` `POSTIZ_WAIT`, `probePostiz` (in the tick), `unschedule` takes back approved posts too.
`outbox.ts` `Sending.now`, `SendEntry.stuck`; `PostsView` `OnTheWay`, approved in Scheduled; `posting.ts`
`shared` (`listPosts(fresh)`, `listViews`, `refreshProfile`), `call` retry and 429. Tests: `postsFlow.test.tsx`,
`outbox.test.ts`, `posting.test.ts`.

## Reports: Safari's own "EmptyRanges" error no longer counted as a crash
Rides the next ./deploy.sh. 39 "crash" reports in ten days were Safari's own script ("Can't find variable:
EmptyRanges"), not the app's: Safari 26 names its file "undefined" instead of none, so the filter let them through.
**How:** `report.safarisOwn` treats the file "undefined" as no file. Test in `report.test.ts`.

## Posting times follow each campaign's own schedule; no 30-minute floor past 48 a day; Add anyway and Start anyway
Needs deploying: run ./deploy-server.sh, then ./deploy.sh; then close the Cutter and open it again. Nothing in the
database changes. Posts already scheduled keep their times - only new ones follow the new rules.
**Your schedule is yours.** Every post used to be squeezed into 11 AM - 6 PM whatever the campaign said: a window
of 1 AM - 11:59 PM (Lovable 16 has one) was cut back to 11-6, and his own times outside it (01:25, 08:00, 23:00...)
were skipped. Now a campaign posts at all of its own times, or anywhere in its window as he set it. A window that
ends at or before it starts runs past midnight: 10 PM - 2 AM, or 1 AM - 1 AM for the whole day. A campaign with
neither still posts at random 11 AM - 6 PM, 3 a day, as before. Late videos spread until the end of the campaign's
own window (never past midnight).
**No 30-minute floor when you want more.** Times stay 30 minutes apart while they fit (up to 48 in a whole day),
and close up evenly past that instead of stopping at 42: 125 a day on one account in a whole-day window is one every
11 minutes. The only limit is a minute apart. Note: Instagram itself takes 50-100 posts a day per account through
its API (Meta's own pages say both), so 125 a day on one Instagram account will hit Instagram's limit, not ours.
**Add anyway.** When something is turned down for being used before, a button now lets him use it again:
- New post: a video already sent for the campaign today - "Add it anyway - post again" posts it again as a new post
  (its own send key, so tapping Post twice still makes one).
- Batch tab: a reaction or clip already in videos made - "Add it anyway" takes it back in, as a clip of its own.
- Formats: an opening that already opened a video - "Add it anyway" takes it back in, for a new video.
**Start anyway (red, next to Start).** When some of a batch's mixes were already made, Start only makes the rest
(or none). The red button makes them all again for this batch - for redoing a batch that wasn't good. The check
that stops repeats stays on for every other Start.
**How:** `window.ts` `DAY`, `inDay` and `dayWindow` are gone; `lengthOf`/`pastMidnight` handle windows past
midnight; `gapFor` floors at `LEAST_GAP_MINUTES` (1) and `windowTimes` defaults to it. `slots.timesFor` keeps every
own time, `spreadUntil` gives `spreadEnd` the window's end, `dayTimeFor` is gone (a post moved by an account's daily
cap keeps its time of day), `batch.batchChoices` keeps a batch video's own time, and `schedule` no longer moves
night slots. Phone: `posting.ownDayTimes`/`windowOf`/`batchGap`/`stackTimesOn`, `PostingEditor` hints.
`BankFile.again` + `batch.usedKey` (Batch and Formats), `NewPost` `Picked.again`, `BatchBank.anyway` read by
`fromPhone` so the Cutter server forgets its `made` too. Tests: window, slots, batch, posting, postingEditor,
batchView, serverBank, formatsView, and a new newPost test.

## Batch: a step with one clip plays whole (no more videos cut at 11 s), and no most a day
Only ./deploy.sh is needed; then close the Cutter and open it again. Videos already made stay as they are - Start over
in the Batch tab makes the ones not out yet again.
**What was wrong:** "the videos always cut at 11 seconds, so I lose the last part of the product". In Lovable 16 his
steps are draw, photograph the drawing, then one whole 16-second video of the products - the same clip in every
video. Every step played only a "moment" of its clip (at most 5 s, or 2-3.5 s when the whole clip moves, as an
edited product video does), and all steps together at most 12 s: his videos came out 7-13 s, the products cut short.
Not the music: a song shorter than the video goes round, faded at the seam.
**Fix:** a step with a single clip is a fixed part of every video, so it plays whole and doesn't count toward the
12 s. Steps with several clips still play a moment of each (Loveable zi, 9 steps of 3+ clips, is unchanged). His
Lovable 16 videos now run about 22-24 s: reaction, steps 1-2, then all 16 s of the products.
**Also: no most a day.** Videos a day and More each day (+1, +2...) no longer stop at 25 - the + button, typing a
number, the growth and the Analytics suggestions all go past it. What still caps a day is the posting window
(11 AM - 6 PM, 10 minutes apart: about 40 a campaign), and the Batch tab says when a day no longer fits.
**How:** `stepPiece.playsWhole`; `CampaignApp` sets `windows` from the campaign's steps as they are now (one file:
false). `BATCH_MAX_PER_DAY` is gone: `batchRun.perDayOn`, `growthSummary`, `analytics.stepFrom`/`suggestRate`,
`BatchView`; `posting.batchTimesOn`/`stackTimesOn` draw at least twice as many candidates as wanted. Tests updated.

## Buffer backup: never more than 10 waiting per account, for accounts posting 25 a day
Needs deploying: run ./deploy-server.sh (server only - nothing changes on the phones).
**What was wrong:** his friend's @jakelikesai (Postiz "Jake") posts 25 a day, about one every 17 minutes from 11:00
to 18:00. Buffer's free plan holds only 10 scheduled posts per account, and the backup handed Buffer everything due
in the next 6 hours - about 20. Buffer would have turned half down, and those would have gone back to "waiting" for
him to approve again.
**Fix:** at most 10 wait in a Buffer account at once, the earliest first; each one Buffer posts makes room for the
next, on the following ticks. A post waiting for room stays approved (or held in Postiz) and goes in as soon as there
is room - never back to him. A post Buffer actually turns down is tried again every 10 minutes, and comes back to him
with Buffer's reason only after 6 tries. If Buffer says it's full before we count 10 (posts added in Buffer by hand),
that counts as full too, not as a failure.
**How:** `buffer.ts` `BUFFER_QUEUE` (10), `roomLeft` (from `cutter_posts.buffer_ids` not yet sent or failed),
`isFull`, `handOverPlan` earliest first; `index.ts` `bufferRoom`, `toBuffer(..., room)` (returns `full`), `schedule`
keeps a backed-up post approved with `retry_at` +10 min, `handOver` stops at a full channel. Tests in `buffer.test.ts`.

## Buffer as a backup for Postiz: same video, caption and time, same Instagram accounts
Needs deploying: run ./deploy-server.sh, then ./deploy.sh. The database change (Buffer keys, which posts went through
Buffer) is already applied - migration `20261022120000_cutter_buffer_backup.sql`, OK'd by the owner 2026-10-22.
**Why:** Postiz went down (2026-10-21 21:28 UTC: every new call "Application not found"), and MediaMaxing's
@traderzi2 can't miss a day. "If ever Postiz fails to post anything, then we have a good backup that can post for us."
**How to use it:** Settings, Posting, **Backup · Buffer**: paste the Buffer API key (in Buffer: Settings, API,
Personal Access - pick 1 year), **Add**. It finds the accounts it backs up by itself - the same Instagram username in
Buffer and Postiz - and says "Backs up @traderzi2 on Instagram". Up to 5 keys (one per Buffer account).
- **By itself:** a video Postiz can't take (down, refusing) goes through Buffer for the backed-up accounts, at the
  same time with the same caption. One not due for over 6 hours stays with Postiz and is tried again nearer its time
  (Buffer's free plan holds only 10 posts a channel).
- **"Postiz is down: post through Buffer"** (the switch under it): the posts Postiz *already holds* for those
  accounts go through Buffer instead, a few hours before their time - and ones missed in the last 2 hours from now on,
  30 minutes apart - and are taken out of Postiz as soon as it answers, so none goes twice. Turn it off when Postiz is
  back. It's a switch, not automatic, because Postiz's own scheduler can keep posting while its API is down (it did on
  2026-10-21) - handing those over by itself could post a video twice.
- Posts show "via Buffer" in Posts; once Buffer has sent them they turn Posted, with the link. Rejecting or stopping
  one takes it out of Buffer too.
**How:** `postiz/buffer.ts` - Buffer's GraphQL API (api.buffer.com, the key as Bearer): `listChannels`,
`matchChannels` (by username), `createPost` (`customScheduled` + `dueAt`, the video as a public link, Instagram as a
Reel shown on the feed - as a post if Buffer turns that down), `readPost`, `deletePost`, `handOverPlan`. In
`index.ts`: keys sealed like the Postiz key (`cutter_profile_secrets.buffer_keys`), channels in
`settings.backup`; `PostizProblem` marks Postiz's own failures; `prepare` goes on without Postiz's copy for a
backed-up post, `schedule` hands the backed-up accounts to Buffer (`toBuffer`, saved per account in
`cutter_posts.buffer_ids` so none goes twice); tick: `handOver` (the switch), `checkBuffer` (posted/error, links),
`unpostHanded`. Buffer fetches the video from the server's signed link - a backed-up account now keeps the server's
copy until its post is out (it used to go once Postiz had it) - or else Postiz's copy. Phone: `BufferBackup.tsx`,
`posting.saveBackup`. Tests: `buffer.test.ts`, `bufferBackup.test.tsx`.
**Not checked here:** Buffer itself - this computer can't reach api.buffer.com. Built from Buffer's API docs and two
open-source clients that use it; the first real call is his key. The 85 @traderzi2 posts Postiz already holds have
no copy on our server (it went once Postiz took them): Buffer fetches them from uploads.postiz.com, which works only
if Postiz's file storage is up.

## Formats: a script you film again and again, mixed into a month of videos
Only ./deploy.sh is needed; then close the Cutter and open it again.
**What changed:** a format was one take = one video. He meant a script: "ELON MUST BE STOPPED", "NO WAY HE DID THIS",
"Oh and by the way vertus", "Link in bio" - each line said 30 different ways, and the app mixes them into 30 videos,
"so half of my work is automated for the month".
**How to use it:** Formats, open a format (or + New format). Under **Script**, type each line and **+ Add line**, in
order. Each line has **+ Takes**: pick all your takes of that line. When every line has takes, **Make 30 videos**
(the number is how many takes line 1 has). Each video opens with a different take of line 1 - never the same opening
twice - then takes one of every other line: the one in the fewest videos so far, and of those the one filmed closest
to that opening, so takes filmed together stay together. 30 takes of every line make 30 videos with every take once;
3 takes of "Link in bio" go round evenly. The takes of each video are joined, then cut, captioned and made with the
format's look and clips, and wait under Ready as before: Watch, Save for the brand, then **Over the month** (new),
the week or the next 5 days. Next month: add new takes of line 1 (and of any other line - new ones go first) and
Make again. A take you add twice is skipped and named; an opening already made can't be added again. Tap "30 takes"
to see a line's takes: watch one, or ✕ it. ↑ moves a line up, ✕ takes it out. A one-line format still makes one
video per take.
**How:** `formats.ts` `FormatScript` (lines, takes, `uses`, `opened`), `mixesOf`, `afterMixing`; the script in
meta `format:<angleId>` (`store.loadFormatScript/saveFormatScript/deleteFormatScript`), takes kept once like the
Batch tab's clips (`saveBankFile`). `CampaignApp.makeFormat` queues a job per video with `formatMix` (its takes, read
from the bank, no copies) and `prejoin`, id `format-<angle>-<opening fingerprint>` (Make twice can't make one twice);
`joinFirst` reads them from the bank. Used openings and taken-out takes go from the phone once no video still to be
made needs them (`retireBankFiles`, the sweep now also keeps `formatMix` takes); a deleted format or campaign lets
its takes go (`forgetFormats`). `daysLine` says "Thu 22 Oct to Fri 20 Nov" past a week. The old "+ Add takes" (each
take its own video) is gone - a one-line script does the same. Tests in `formats.test.ts`, `formatsView.test.tsx`.
**Checked here** in Chrome for Testing on the real app: lines, takes (kept, duplicate skipped), Make 2 videos from
3 lines x 2 takes added out of order - paired by filming time - the takes joined into one H.264 + AAC file from the
format's keeping, and the script and videos still there after a reload. **Not checked here:** the rest of making
(listening needs the speech model, which this computer can't download) - that part is the same road "Join first"
and format takes already took - and the iPhone.

## A hook that lags at the start now says so too (not only one that freezes)
Only ./deploy.sh is needed; then close the Cutter and open it again. Nothing changes in the videos themselves.
**What was wrong:** the report that a batch video's start held or skipped frames (`cutter_errors`, phase "start") only
spoke up for a first picture held 70 ms or a gap of 3 frames or more. The laggy hooks were frames coming every other
one, each shown twice - gaps of 2 frames - so a lagging start passed as fine. And the green screen layout had no
check at all. On build 22:20 the phone made 21 batch videos (from the reactions that lagged worst before), none
reported, so none froze - but whether any lagged, that report couldn't tell.
**Fix:** the start is now counted as it is watched: of the video's first 45 frames, how many show the same picture as
the one before, beyond what the clip's own rate explains (a 24 a second clip repeats one in five; a 30 one none).
Two or more extra and it reports, with the clip's own frame times. Green screen videos report the same about his
cut-out ("IMG_0021.mov (green screen): ..."). Checked on files made with ffmpeg: quiet for ordinary 30, 29.97, 24 and
60 a second clips, a trimmed clip and a clip cut between key frames; it speaks up for a clip whose every-other start
lasts past the second the Cutter skips (18 of 45 frames repeated), which the old check passed.
**How:** `montageRender.openingProblem(opening, frame)` (repeats on the steady frames, `OPENING`), the clip's own frame
length from its packets (`clipParts.usualFrame`, hidden lead-in frames not counted); `greenScreenRender` notes when
each cut-out frame first comes on screen; `makeGreenScreen` passes the reaction's name. Tests in `firstShown.test.ts`.

## Batch: more videos each day ("start with 4 and add +1 per day")
Only ./deploy.sh is needed.
**How to use it:** Batch tab, Posting: **Videos a day** is today's number; **More each day** (0 to +5) adds that
many each day after - 4 today, 5 tomorrow, 11 in a week - up to 25 a day, the most a batch makes. It says where it
goes, and from which day the posting window is too small for it. Change either any time: it carries on from today.
0 is the same number every day, as before.
**How:** `BatchBank.growth` and `growthFrom` (his number is `perDay` on that day); `batchRun.perDayOn` gives each
day's number, used by the top-ups (`runSlots`), trimming (`overfull`, `trimPlan`), the week's count and the days
left (`daysToMake`); `withPerDay`/`withGrowth` change them from today; `growthSummary` is the line under it.
Analytics shows today's number and suggests nothing for a growing batch. Same on the Cutter server (both are his
settings, sent with the bank).

## Fix: a reaction that froze at the start now just plays
Only ./deploy.sh is needed; then close the Cutter and open it again. Videos already made stay as they are - Start over
in the Batch tab makes the ones not out yet again.
**What was wrong:** some batch videos froze on the reaction's first picture for up to a second, then played; others
showed the first frames twice each (laggy). Both come from how a clip's first frames are stored: a clip cut where
there is no key frame can't show anything until the next one, and the video held its first picture until then; a
clip whose first frames come every other one played them at half speed. Reproduced here with files built both ways,
on the code that was live: 16 frames frozen, and 10 frames doubled.
**Fix:** every clip starts where its frames are steady (`clipParts.steadyFrom`/`steadyStart`, from the packets alone,
never more than a second skipped), and a batch clip whose first frame only comes later starts on that frame instead
of freezing on it (`writeWhole`). Both test files now play every frame from the first one. A video whose start still
holds or skips frames reports it (`cutter_errors`, phase "start", `montageRender.openingProblem`), and each reaction
is reported once more with where a video starts it.

## The Cutter server: every batch made on Railway, day and night, with the phone closed
./deploy.sh for the phone, then the Railway steps in `server/README.md` once (no ./deploy-server.sh: the login
function already has `whoami`). New dependency, OK'd with the server: `@mediabunny/aac-encoder` 1.58.0 (only the
server loads it - phones never download it).
**What it is:** the Cutter itself, running in Chrome on a server. Same mixing, same rendering, same sending, so the
same videos - only the phone is left out. He asked for "a one-to-one replica ... the only difference I want is for
it to be outside of my phone": the phone overheated making them, and only made them while it was open (10 a day
asked, 20 in Posts).
**How to use it:** Settings, **Server**, paste the Railway address, **Connect**. Then nothing: every batch moves
there by itself - the clips go up once while the app is open, then every change made in the Batch tab follows. The
Batch tab says "Running on the server", what it is making now and how many more, and "Next 7 days: X of Y made".
Start, Stop, the number a day, Start over and the clips all work as before. Settings, **Make batches on this phone
again** brings them back. The old **Engine** box only shows on a phone that already uses it.
**How:** `server/main.mjs` (Node, no packages) runs Chrome for Testing headless on `campaign.html?server=1`, checks
the phone's login with `whoami`, takes clips in 8 MB pieces (HEVC/HDR made H.264 by ffmpeg once), and passes the
banks to the page through an inbox. The page (`serverMode.ts`) signs in as the phone, in his time zone, writes AAC
with mediabunny's own encoder (Chrome on Linux has none), and reports what it made. The phone (`serverLink.ts`)
hands each batch over (`batchRun.handOver`: its queued videos left to the server, the days counted again) and reads
the server's progress back; `batch.fromPhone` keeps his settings the phone's and what was made the server's, so no
video is made twice. The server keeps no copy of a video once Postiz has it and lets unused clips go, for Railway's
5 GB disk. Tested here end to end with the real server program and Chrome: a batch of 4 made, H.264 1080x1920 30 fps
+ AAC, colours matching the clips, sent through a stand-in for the posting function (+ `serverBank.test.ts`,
`serverLink.test.ts`). Not tested here: Railway itself, and his own 4K clips on it.

## Fix: laggy hooks - a trimmed reaction no longer starts in its hidden lead-in
Only ./deploy.sh is needed. Videos already made stay as they are; new ones from the same reactions are fine.
**What was wrong:** his reactions are trimmed on the iPhone, and a trimmed clip keeps the frames from the key frame
before the cut - only every other one - marked never to be shown. Photos and every player skip them; the Cutter read
the clip as starting at the first of them, so a hook opened on up to 0.8 s of what he had cut away, at half the frame
rate: laggy, then normal. The reports from his Batch tab showed it: the 8 reactions rejected every time held 20-24 of
those hidden frames, the ones never rejected 0-7.
**Fix:** every clip starts where its picture is shown, never before 0 (`clipParts.firstShown`, used by `openClip` -
every batch and joined clip - and by pop-up videos). Reproduced with a trimmed file (`fixtures/trimmed.mov`, +
test). The reaction report now also says how many hidden frames a file holds.

## Laggy hooks: watch every reaction, see which ones he rejects, frames by timestamps only
Only ./deploy.sh is needed.
**What was wrong:** of 40 batch videos, every video from 8 reactions (IMG_0250-0253, 0257, 0261-0263) was laggy and
rejected, every video from 8 others was fine - same filming, and the files play smoothly in Photos. So it is something
in those files that the making trips on. The steady 30 fps drew each clip frame until "its end" as the file states it;
a file that states its frames longer than they are had frames skipped and others held.
**Fix:** each steady frame now shows the clip's frame on screen at that moment by the frames' own timestamps alone - a
frame stays until the next one starts - never by the length a file states (both batch layouts).
**New in the Batch tab:** tap any reaction, product or step clip to watch it full screen, with "Take it out" right there.
A reaction whose videos he rejected says so next to it in orange ("3 videos, 3 rejected").
**Finding the cause for sure:** opening the Batch tab now reports, once per reaction file, what it is made of - codec,
size, turn, colour, frame rate, how evenly its frames are spaced, the length it says each frame lasts, whether its frames
are stored out of order, and how many of its videos were rejected (`cutter_errors`, phase "reaction").
**How:** `montageRender.ts` / `greenScreenRender.ts` keep the frame on screen (`shown`, a clone) and draw it on every
steady frame before the next one starts; `clipCheck.ts` (`frameTiming`, `describeClip`, + tests); `batch.madeWith`;
`ClipViewer.tsx`; `BatchView` (tap a name, the orange count, the report).

## Batch videos: a steady 30 frames a second, and the words a little lower
Only ./deploy.sh is needed. Videos already made keep their old frames: only ones made after the update change.
**What was wrong:** some batch videos stuttered at the start once posted, though they played smoothly in Posts. A batch
video took its clips' frames as they came: a screen recording's uneven ones, a reaction at another frame rate, a first
frame that arrives late. The platforms re-encode every upload to a steady rate, and an uneven start is where that shows.
**Fix:** every batch video (both layouts) is now made at a steady 30 frames a second from its very first moment: each of a
clip's frames is drawn on every steady frame before its end (a 60 fps recording's every other frame, a slower clip's
twice). 30 fps is also less work for the phone than 60. The hook, the step names and Claude + X sit 4% of the height
lower than the angle's headline ("i want the text to be a little lower"), never into the caption at the bottom.
**How:** `montageRender.ts` `FPS`, `framesBy`, `BATCH_LOWER`, `lowered` (+ tests in `montage.test.ts`); the montage
and `greenScreenRender.ts` loops draw on the steady frames. Talking videos are unchanged.

## Each posted video's views, for the planner's views tracker
Needs deploying: run ./deploy-server.sh (the database field is already added).
**What:** the server now reads each posted video's views from Postiz, per account, a day, three days and a week after
it went out, and keeps them on the post (`cutter_posts.views`, by account name). The planner reads them for its new
views tracker: each campaign can have a minimum views per video, and a video counts once any one account it went to
reaches it. One video is read per tick, so posting never runs short of Postiz's hourly allowance.
**How:** `postiz/postViews.ts` (`postViewsDue`, `postViewCount`, `accountNameFor`, + tests); `refreshPostViews` in the
tick (GET `/analytics/post/:postId`; a 429 waits for a later tick; an answer it can't read keeps a sample in
`cutter_config` `postviews:unread`); fake Postiz answers it in test mode. Migration
`20261019120000_cutter_posts_views.sql` (shown to and OK'd by the owner, applied 2026-10-19).

## Fix: the tab bar sliding with the scroll (the zoom)
Only ./deploy.sh is needed.
**What was wrong:** on an iPhone, tapping a text box whose writing is smaller than 16 px zooms the whole screen in - and
while it's zoomed, a bar fixed to the bottom slides with the scroll instead of staying put, until the zoom goes. The
Claude + X "Amount a day" boxes were 13 px, so it came and went depending on what was last tapped - "sometimes".
**Fix:** the page no longer zooms in when a box is tapped (maximum-scale=1 on the campaign page), every text box is at
least 16 px, and the two amount boxes have proper 16 px writing. If the screen ever zooms anyway, the phone now sends a
short report saying which box it was (cutter_errors, phase "zoom"), so a next cause is found, not guessed.
**If it still slides after ./deploy.sh and closing/reopening:** delete the Cutter icon and add it again from Safari
(Share, Add to Home Screen) - an icon added before the Oct fix can keep the old see-through status bar that sets off
iOS 26's own bug (WebKit 301108). Nothing is lost: videos and settings live in the site, not the icon.
**How:** `campaign.html` viewport, `campaign.css` (`:where(...)` 16 px, `.formula-range input`), `zoomWatch.ts`
(+ test). Checked in a phone-sized Chromium that no text box on any tab is under 16 px; not on an iPhone.

## Claude + X captions: no more "IMG 0373 + IMG 0374"
Only ./deploy.sh is needed.
**What:** the Claude + X logos' names came from their file names, and phone photos are called IMG_0373 - so the words
given to Claude for the caption were "IMG 0373 + IMG 0374 = $800 daily", and it wrote captions like "two random
screenshots on my camera roll turned into an app". Now a file name that says nothing (IMG_…, Screenshot…, PXL_…) is never
used: the caption gets just the amount, and under the logo buttons a small "The left logo is" box (e.g. Claude) shows -
only for a logo whose file name doesn't say what it is. Type it once and the captions say "Claude + Lovable = $800 a day".
Videos already scheduled keep their captions (Start over remakes them).
**How:** `batch.logoName` ignores camera/phone names (`SAYS_NOTHING`); `formulaText` says only the amount until both
logos are named; BatchView `leftName`/`rightName` fields; `mixPrefixes` reads the amount from either form. Tests in
`batch.test.ts`, `batchView.test.tsx`.

## Batch: Start over
Only ./deploy.sh is needed.
**What:** a **Start over** link in the Batch tab (next to Stop, once a batch has videos not out yet). It asks first,
then takes out every video of the batch that hasn't gone out - videos still waiting to be made, and posts scheduled
but not posted (stopped in Postiz too, the way Posts stops them). Those mixes can be made again, with whatever you've
set now (the fixed sound, Outline steps...). A mix matching a video already posted is never made again. Your clips,
headlines, songs and settings stay; the batch stops, and Start makes the week again. Use it instead of deleting the
batch: deleting clips would block them from coming back (they made videos), and the week would still count as full.
**How:** `batchRun.startOver` (dayVideos, stopPostsNow, `countedDays` for what is left); `batch.mixPrefixes` reads a
video's mix back from its file name and headline, `batch.unmake` frees the taken-out ones but never one matching a
posted or still-going-out video. Tests in `batch.test.ts`, `batchRun.test.ts`, `batchView.test.tsx`.

## Set order: step names as long as you want
Only ./deploy.sh is needed.
**What:** a step's name (the words written over its clip) was cut off at 40 characters. Now there is no limit: type as
many words as you want. The box grows to show them all (a long name takes the whole row, with its buttons under it).
On the video, a name too long to fit gets smaller so every word stays on screen - it never covers more than about half
the screen. Enter just closes the box; a line break typed or pasted becomes a space. Normal headlines are unchanged.
**How:** `StepOrder.StepName` (a growing textarea, no maxLength); `overlay.layoutHeadline` shrinks any block taller
than `MAX_BLOCK` (45% of the frame). Tests in `stepOrder.test.tsx`, `overlay.test.ts`.

## Batch: the music is one unbroken track over the whole video
Only ./deploy.sh is needed.
**What:** the music under a batch video was still written piece by piece, following each clip - so it was tied to the
cuts. Now it is laid over the finished video as one continuous track, from the first moment to the very last frame,
with nothing to do with where the clips change: no cut, dip or pop in the music at any cut. The clips' own sound isn't
even read any more (it was never heard). It is laid down as the picture goes rather than after it, because the file is
written as it's made - holding the music to the end would keep every frame in the phone's memory first.
**How:** `montageRender.musicTrack` writes the music from one running position up to each frame's end, then to the end
of the last frame; `writeWhole` takes no `onSound` for it and skips the clip's sound. Tests in `montage.test.ts`,
`clipJoins.test.ts`.

## Batch: no pop at clip changes; Outline on the product demo and Claude + X; used clips never come back
Only ./deploy.sh is needed.
**The pop at every clip change:** each clip's sound was cut to exactly its length, but its last frame runs a little
longer (up to 1/30 of a second), and the next clip started after the frame - so the soundtrack had a tiny hole at every
change, where the music dropped out and came back: the pop. The sound now runs right up to the end of each clip's
picture, so the music plays straight through. Same fix for Join and for clips before/after a talking video.
**Text styles:** the step names (the product demo) and the Claude + X amount are always in the Outline style now.
Snapchat (and the white box) only ever goes on the hook headline, on its own. The Claude + X preview in Batch shows it
outlined too.
**No duplicates, ever:** every top-up of a campaign's batch already shares one list of what was made, so a used mix is
never made again. But a clip taken out after videos were made from it - or cleared out once everything was made - could
be added back and make the same videos again. Now those clips are remembered by what's in them, and adding one again is
refused: "old-reaction.mov was already in videos you made, so it wasn't added again - film new ones to make more."
Songs and headlines can come back (with new clips they make new videos).
**How:** `clipParts.writeWhole` fills the sound up to the picture's end (`clipJoins.test.ts`); `batch.ONLY_HOOK_ELSE`
for step titles and `layoutFormula` in `montageRender`; `BatchBank.usedClips`, `clipKey`, `rememberUsed` (on take-out,
step removal and `spend`), checked when adding. Tests in `batch.test.ts`, `batchView.test.tsx`.

## Batch: you're told when the last videos are made
Needs deploying: run ./deploy-server.sh (and ./deploy.sh).
**What:** when a batch makes the last different videos your clips can make, its usual "N videos ready to approve"
notification becomes "Lovable: the last 3 videos - film new clips", saying the days they post and that the batch stops
after them. The Batch tab still shows "Time to film new ones" once they're made.
**How:** `batchRun.planVideos` marks the videos of the plan that spends the bank `batch.last`; the server keeps it
(`batchInfo`) and `notifyBatch` words the notification with `batch.batchReady`. Tests in `postiz/batch.test.ts`,
`batchRun.test.ts`.

## Batch times: no more piling up at 11 AM, and full days that change each day
Only ./deploy.sh is needed.
**What:** 11 AM is the start of the posting day (11 AM - 6 PM, the middle of the day you asked for), but batch videos
were stuck to it more than they should have been:
- When a batch needed more times than the campaign's own (say 3 a day on a campaign set to 11:00 and 6:00), the extra
  went to the first free time - about 11:30, right after the first. It now goes somewhere in the open part of the day,
  a different time each day (2:40 PM one day, 4:10 PM the next).
- Adding videos to a day that already had some did the same; they now spread over what's free.
- A full day (24 a day) sat on the same grid every day - 11:00, 11:17, 11:34 ... 5:50. A quarter of the day now stays
  free, so the times and the gaps between them change every day (gaps of 10 to 30-odd minutes). With 24 a day it still
  starts around 11:00-11:05: 24 videos only fit in 11 to 6 if it starts at the opening.
- Adding to a day now really keeps 20 minutes clear of the posts already there when there is room (it used to squeeze
  to 10).
**How:** `batch.spreadPick` (one per stretch of the candidates, seeded by campaign and day) replaces the even pick that
always took the first candidate, in `batchTimesOn` extras, `stackTimesOn` and `runSlots`; `posting.batchGap` keeps a
quarter of the window as slack; `stackTimesOn` takes the number still needed and a `usable` filter instead of 25 then
filtering. `window.spanOf` (server behaviour unchanged). Tests in `posting.test.ts`, `batch.test.ts`.

## Batch: hooks in shares you choose, Claude + X mixed in with the headlines
Only ./deploy.sh is needed.
**What:** the Batch tab's Hook section now has four buttons: **White box / Outline / Snapchat / Claude + X**. Tap any
of them to turn them on together (one always stays on). With more than one, each gets a row with **− 25% +**: they
start even, and + gives that hook more of the videos (Snapchat at 50% and the other two at 25% means half the videos
are Snapchat). Claude + X can now be one of them: those videos show the two logos and an amount, the others a headline
in their look - same batch, same reactions and products. The Headlines list shows while a headline look is on, the
logos and amount while Claude + X is on.
A Claude + X video counts as different for each amount in its range ($500 to $1,000 is 11 amounts), the way each
headline does, so no two videos are the same. The variations box at the bottom says so: "21 hooks (5 headlines in 2
looks + 11 Claude + X amounts)". A batch that is Claude + X alone works exactly as before.
If one hook runs out of different videos before the others, it stops until you add new footage, and the others carry
on. With only 2 reactions the shares can drift a little, because the same reaction never plays twice in a row.
**How:** `BatchBank.looks` (`LookShare`: look + parts), read through `looksOf` (old `hook`/`headlineStyles` too);
`looksToMix` builds the hook dimension (headlines x headline looks + `formulaAmounts`); `pickBatch` takes the look
furthest behind its share, then the best combination in it; `BatchPick.look/amount`; `planVideos` gives Claude + X picks
`formulaLine(…, amount)`. `BatchView.HookLooks`. Tests in `batch.test.ts`, `batchRun.test.ts`, `batchView.test.tsx`.

## Batch: several headline looks at once, and the number of variations at the bottom
Only ./deploy.sh is needed.
**What:** under a batch's Headlines, White box / Outline / Snapchat can now be on together - tap one to add it, tap it
again to take it out (one always stays). With more than one, the videos take turns: the same headlines in each look,
evenly - with all three, a third of the videos in each (15 videos: 5 Outline, 5 Snapchat, 5 White box). Every headline
comes in every look, so each look counts as more different videos. Step names follow each video's look.
At the very bottom of the Batch tab: **"360 variations"** with what multiplies into it ("4 reactions × 3 product
showcases × 5 headlines × 2 songs × 3 headline looks") and how many are still to make, with the days that lasts. It
replaces the "X of Y different videos left" line, and shows even when Videos a day is 0.
**How:** `BatchBank.headlineStyles` (`stylesOf` reads the earlier single `headlineStyle`); `pickBatch`/`combos` add the
look as a dimension only with two or more (`stylesToMix`) so one-look banks keep their keys; `BatchVideo.headlineStyle`
-> `montage.bank.headlineStyle`; at render `styleFor` keeps it while still picked, else one picked now (a change reaches
videos not made yet). `batchRun.variationParts`. Tests in `batch.test.ts`, `batchRun.test.ts`, `batchView.test.tsx`.

## Headline style (Snapchat, Outline, White box) picked right where the headline is written
Only ./deploy.sh is needed.
**What:** the Snapchat look was only in Campaigns -> the angle -> Headline -> Style, so it was easy to miss. Now the
three looks (White box / Outline / Snapchat) sit right under the headline in two more places:
- **Videos tab:** open a video waiting to be approved; under its Headline box, tap the look for that one video. It
  starts on the angle's look.
- **Batch tab:** under the Headlines list, tap the look for every video of the batch. The step names (Set order) use
  the same look. It is read when each video is made, so it reaches every batch video not made yet; videos already made
  keep their look.
**How:** `look.HEADLINE_STYLES` (shared with the angle editor) and `withHeadlineStyle(angle, style)`; per video
`day.headlineStyle` (`CampaignApp.setHeadlineStyle`), per batch `BatchBank.headlineStyle`; the render loop swaps the
angle's headline style for whichever is set (the video's first) before any make. Picker: `JobRow.HeadlineLook`. Tests in
`headlineLook.test.tsx`, `batchView.test.tsx`.

## Batch: each step's name written over its clip, as a headline
Only ./deploy.sh is needed.
**What:** in a batch with steps (Set order), every video now shows each step's name over that step's clip, in the same
headline text as the reaction's (TikTok font, the angle's headline look): a step named "DRAW SOMETHING" puts "DRAW
SOMETHING" over its part of every video, exactly as typed. A step still called "Step 1", "Step 2"... shows no words -
rename it to have some. Videos already planned get it too (their step names are looked up from the campaign's steps).
The Batch tab says under each step what will be written.
**How:** `batch.stepTitle`; `BatchVideo.steps[].name` (set by `batchRun.planVideos`), `MontageParts.bank.steps[].name`;
`makeMontage`/`renderMontage` `titles` per clip, laid out with `layoutHeadline` in `look.headline` and drawn for the
whole clip. Tests in `batch.test.ts`, `batchRun.test.ts`.

## Pictures side by side; pictures fully editable in the editor; Analytics only for batches
Only ./deploy.sh is needed.
**Pictures side by side:** pictures that come up together - one word bringing up two (give two pictures the same words
in the angle's Pictures, or two bank pictures share a word), or two put on by hand at the same moment - now sit side by
side in one row, the same height, inside the frame, instead of on top of each other. Before, the bank showed only the
newest, and two angle pictures overlapped.
**Pictures in the editor (cuts/captions page):** the controls were there but at the very bottom, under every caption
phrase - so a picture put on by mistake looked impossible to remove. Now tapping a picture (on the video, the timeline,
or the new row of picture chips under the buttons) opens it right under the video:
- **Delete picture**.
- **On screen for** − / + (half a second at a time, 0.5 to 20 s).
- **Size** slider (8% to 100% of the width), or pinch it on the video.
- **Drag it on the video** anywhere you like (**Put back** returns it to its usual spot).
- **Start it here**: moves it to where the playhead is.
What the video shows while you edit is exactly where it lands in the finished video.
**Analytics:** only your batch campaigns now (Lovable, OpenArt - any campaign with a batch); your other accounts are
gone from it, and so is the account-by-account list. Each card: videos a day, views a video, the trend on last week,
and the "Ready for N a day?" suggestion right in the card.
**How:** `overlay.cameUpTogether` (within 0.35 s), `sideBySide`, `layoutLogo` `center`; `render.ts` draws angle and
bank pictures in groups. `ManualPicture.center`, `PICTURE_SECONDS`, `PICTURE_WIDTH`, `previewBoxes` (the render's own
layout, for the preview); `CutsEditor` panel `.pic-edit`, chips, pointer drag/pinch on the selected picture.
`AnalyticsView`/`useCampaignRows` keep campaigns with a batch only. Tests: `overlay.test.ts`, `cutsPictures.test.tsx`,
`analyticsView.test.tsx`.

## Captions: every sentence keeps its first and last word, and shows them long enough to read
**What:** captions were losing words at the edges of sentences. Each sentence is its own kept stretch (the pause
between is cut), and the speech model times edge words a little off:
- A word **starting in the last 0.1 s** of a stretch was dropped outright - the "a bit early" allowance shifted it
  past the end, where no other rule caught it. In a simulation of 600 sentences with the model's real timing error,
  53 lost their last word this way. Now 0.
- A sentence's last word heard up to half a second after the cut is kept when it carries the sentence on (the word
  before it didn't end one) - before, only the rougher timings got that much room.
- A sentence's first word timed just before its stretch (short ones: "And", "I", "So") is kept when it ends within a
  quarter-second of it and the sentence before has ended.
- The last words of a sentence were squeezed into its final 0.1 s, two or three frames. Each now gets at least a
  quarter-second (the earlier words move up a touch to make room); in the simulation, last words on screen for under
  0.2 s went from 30 to 2.
**How:** `captionWords` (captions.ts): in-stretch test no longer shifted at the end, `EARLY_END_SEC` for first words,
the half-second late window when the sentence hasn't ended, and a per-stretch `READ_SEC` tail fit after the in-order
pass. Tests: the old "drop a late last word" expectation now keeps it; new cases for an early first word and readable
last words.

## Formats tab: drop in your takes, get them made, send them to the brand, schedule the week
Needs deploying: run ./deploy-server.sh (scheduled videos skip approval), then ./deploy.sh.
**What:** a new **Formats** tab (next to Videos).
- **Pick the campaign, tap + New format, name it** (e.g. "Morning routine"). Its editor opens: set its look like any
  angle and, under **Clips**, the clips joined onto every take - intro before, product demo or outro after, clips in
  the middle at a phrase.
- **Open the format, tap + Add takes** and pick all the takes you filmed for it. Each one becomes its own video: cut,
  captioned, joined with the format's clips, with its headline and logo - like the Videos tab, but no sorting and no
  approving in between.
- **They wait in the format, not posted.** Tap **Watch** to check one, **Save** (or **Save all to my phone**) to put
  them in your Photos/Files and send them to the brand. They're kept on the phone until you schedule them - closing
  the app doesn't lose them.
- **Brand said yes?** Tap **Schedule for the week** or **Next 5 days**: the videos are spread as evenly as possible
  over those days (it shows which days before you tap), at the campaign's posting times, clear of what's already
  there. They post by themselves - no approving again - and show in Posts like any post.
- A take that fails shows **Try again**; ✕ takes one out. If the headline/caption look fails on one, you still get a
  plain cut (marked).
**How:** formats are angles with `isFormat` (never used to sort a day's videos; no "Recognise it by"). Takes are jobs
with `forFormat`: listened to for captions, then made straight away (`approved`), and when made `holdFormat` keeps the
finished MP4 (`store.holdMade`, `held:<id>` in the videos table) with the transcript/headline/duration, instead of
sending. Held videos never expire; their recording goes after the 2 h edit window. `scheduleFormat` spreads them
(`formats.spreadOver`, `perDayCounts`) and queues each with `meta.batch` + `meta.scheduled`; the server's
`approvalFor` makes a scheduled batch video `direct`, so it goes at its time. `FormatsView.tsx`; tab bar now 7 tabs
(10 px labels, iOS's own size). Tests: `formats.test.ts`, `formatsView.test.tsx`, `postiz/batch.test.ts`.
**Not checked here:** making real videos (this browser can't encode H.264) and the iPhone share sheet with several
videos at once - the store keeping is typechecked, not run.

## Analytics tab: views per video, the trend, and "ready for more a day?" - one tap
Needs deploying: run ./deploy-server.sh (the server reads the views), then ./deploy.sh.
**What:** a new **Analytics** tab (between Batch and Campaigns):
- **Each campaign:** its views per video (its accounts averaged) and how that moved on last week, then each account
  with its views per video, followers, trend and when it was last read.
- **Suggestions you answer with one tap:** when a running batch's videos are doing well - views per video up a fifth
  on last week, or at the number you set - a card says "Inflow: ready for 4 a day?" with **Yes, 4 a day** and
  **Not now**. Yes changes Videos a day and the week ahead follows at once (like the + on the Batch tab). If views
  fall by almost a third it suggests one fewer (unless you're still at your number). Steps are small - one a day,
  two once past five - never past 25, and after you answer it leaves that campaign alone for 3 days so the new rate
  can show. A blue dot on the tab means a suggestion is waiting.
- **Your number (optional), per campaign:** "Suggest more a day at [1000] views a video". Empty: it goes by the
  trend only. Both count: up a fifth OR at your number.
**Where the views come from:** Postiz reads them from the platforms. TikTok: the total views of your last 20 videos,
over how many (so views per recent video). Instagram, YouTube: views over the last 7 days, over the videos the Cutter
posted there. The server reads one account every few minutes, each about once a day, so it never uses up Postiz's
hourly allowance that posting needs; with ~20 accounts the first numbers fill in over the first hour or two after the
deploy. Postiz only has views from when an account was connected; brand-new accounts may show nothing for a few days.
**How:** server `postiz/views.ts` (`readViews` per platform, `remember` one reading a day for 60 days, `notRead`
retries in 6 h, `dueAt`), `index.ts` `refreshViews` in the tick (the stalest account a campaign posts to, one
`GET /analytics/:id?date=7` a tick; a 429 is left for the next tick) and the `views` action (login-checked), cache in
`cutter_config` `views:<profile>`. Phone: `analytics.ts` (`weekChange`, `campaignViews`, `suggestRate`, `stepFrom`,
answers per campaign), `AnalyticsView.tsx` (`useCampaignRows`, `answerSuggestion`, `saveTarget`), `posting.listViews`,
`BatchBank.viewTarget`, `TabBar` dots. Lowering moved to `batchRun.trimDown`, so the app's own batch runner now
lowers days too (a "fewer a day" yes applies at once, whatever tab is open). Tests: `views.test.ts`,
`analytics.test.ts`, `analyticsView.test.tsx`.

## Headline: Snapchat style
**What:** a third headline style, next to White box and Outline: **Snapchat** - white words on a see-through black
band right across the video, the way a Snapchat caption looks. Pick it in the angle's Headline -> Style; Where and
Size work as for the others, and batches made with that angle use it. On the iPhone it is drawn in Apple's own font,
as Snapchat's is. Only ./deploy.sh is needed.
**How:** `look.HeadlineStyle` 'snap'; `overlay.layoutHeadline` (system font, smaller sizes, a band's padding kept
below TikTok's tabs) and `drawHeadline` (one `fillRect` the canvas's full width at 60% black, then white text);
`Editors` STYLES. Test in `overlay.test.ts`.

## Batch: change videos a day any time - up, down, or 0 to pause - and it follows at once
**What:** while a batch runs, change **Videos a day** whenever you like and the week ahead follows straight away:
- **Up** (2 -> 10 -> 25): the extra videos are added to the days already made, as before.
- **Down** (25 -> 2): the extra videos come back out of the days ahead, leaving the rest spread through each day.
  Ones not made yet are dropped; ones waiting or scheduled are stopped, the same way Posts stops them. One already
  posted, or being made right that second, stays.
- **0**: paused. Everything not out yet comes out, nothing new is made, your clips and what's left to make are kept.
  Raise it again and it picks up from there - no need to tap Start.
- **Tap the number to type it** (2 to 25 in one go) instead of tapping + 23 times. The +/- still work; quick taps
  make one change, not one per tap.
On the engine, lowering also stops the batch it is making, then hands it the days again at the new number.
Only ./deploy.sh is needed.
**How:** `batchRun.ts` `overfull`, `dayVideos` (server posts + jobs here, one per key), `trimPlan` (keeps an even
spread; never posted, never the job being made), `countedDays` (after the engine is stopped). `BatchView.runTrim`
(`WhenDue`, before any top-up); 0 allowed (`BATCH_MAX_PER_DAY` still the top); the number is an input. Tests in
`batchRun.test.ts` and `batchView.test.tsx` (lower, pause, typing 25).

## Batch: no more Days - pick videos a day, tap Start, it keeps going
**What:** the Batch tab's Posting is now just **Videos a day**. Days and the "On top / After" choice are gone. Tap
**Start**: the next 7 days are made straight away. After that, every time you open the Cutter, the batch makes the
days it's missing by itself - no tap - so there's always a week of videos waiting. It stops on its own once every
different video your footage can make has been made (you get "Time to film new ones", as before), or when you tap
**Stop**. Raise Videos a day and the days already made get the extra ones too (clear of their times); lower it and
the days not made yet get fewer. It says how many different videos are left and how many days that lasts. Same on the
engine: each top-up is handed to it. Every video still waits in Posts for your approval. Batches you made before keep
their days; tap Start once to keep them going. Only ./deploy.sh is needed.
**Good to know:** the phone layouts still make videos only while the app is open (as before) - now it just happens
without you asking. The engine makes them with the app closed.
**How:** `batchRun.ts`: `runSlots` (every day from today through a week, up to the number; empty days take the
campaign's batch times, part-filled days `stackTimesOn` clear of their times), `planVideos` (mixing moved out of
`BatchView.make`; caps at the different videos left, spends and stops at the last), `topUp` (saves the bank, then
queues or hands to the engine; failures kept in `runProblem`). `BatchBank.running`, `filled` (count per day; old days
count as `lastPerDay`). Top-ups: the Batch tab for its campaign (`WhenDue`, 1.2 s after the last change), and
`CampaignApp` for every running campaign when the app opens, comes back on screen and every 30 min; `oneAtATime` /
`settled` keep them from overlapping. `planSlots` and the stacking UI are gone. Tests: `batchRun.test.ts`,
`batchView.test.tsx` (Start, Stop, top-ups, old batches).

## Batch: no seconds to set - each step plays the moment something happens in its clip
**What:** **Set order** is now just the step names and their order; the seconds boxes are gone. When a video is made,
the Cutter looks at each step's clip and plays the moment something happens in it - a scroll, an answer appearing,
typing - from just before it starts to just after it settles (2-5 s).
- A clip with several moments: different videos play different ones, the bigger ones more often.
- A long moment (a minute of typing): 3-5 s of it, from a different place in each video.
- A clip you trimmed to 4 s or less: plays whole.
- Nothing stands out (all still, or filmed footage moving the whole time): a random 2-3.5 s of it.
- All the steps together never run past 12 s (each shortened evenly, none under 1 s).
Steps you already set keep their names and clips; the seconds typed before are ignored, and videos already planned
use the new way when they're made. Only ./deploy.sh is needed.
**How:** `stepPiece.ts`. A still frame is stored in a few bytes and a changing one in many, so the clip's frame sizes,
read from its index (mediabunny `EncodedPacketSink`, metadata only - no picture decoded, a few ms even for a long 4K
clip), show when something happens: `activityOf` (bytes per quarter second, key frames counted as ordinary frames,
smoothed), `momentsOf` (above 25% of the way from the quiet level to the busiest, gaps under 0.75 s joined; none unless
the busiest is 2.5x the quiet), `pickPiece`, `fitShowcase`. `montageRender` `windows` is now true/false per clip;
`BatchStep` has no `minSec`/`maxSec`. Tests: `stepPiece.test.ts` (including an MP4 written and read back). Checked on
ffmpeg-made H.264 and HEVC clips: a scroll at 3-5 s found at 2.75-5.25 s; still and always-moving clips find none.
**Also:** AGENTS.md now opens with the rule behind every feature - least input from him, most output from the app.

## Fix: Edit again takes the post out of Posts until the new version is ready
**What:** tapping **Edit again** on a post now takes it off the Posts screen (and out of the "to approve" count) right
away. It stays off while you edit and while the new version is made; the new version shows up in Posts once it's made
and sent, replacing the old one. If the old one was already scheduled in Postiz, it's taken back out while you edit,
so the old version can't go out in the meantime. Remove the edited video from the list and the old post comes back.
One already posted stays, as before. Same for batch videos (new headline / track).
**How:** `posting.isBeingRemade` (+ `remade.test.ts`): a post whose key a job `replaces`, not gone out yet.
`PostsView` `remaking` (filters it out of every list), `CampaignApp` `remaking` / `remakingRef` (also the count),
`holdWhileRemade` (unschedules a scheduled one) on Edit again and on a batch remake.

## Fix: headlines with emoji centred, and never off the sides
**What:** on the iPhone an emoji is drawn wider or narrower than Safari says it is, and a headline with one could come
out off to one side - sometimes. The headline is now laid out on how it is really drawn: where lines break, how wide
each is, and where its middle is. A line that still can't fit (one long word, a row of emoji) makes the headline a
little smaller instead of running off the edges. Only ./deploy.sh is needed.
**Why "sometimes":** the centring already drew each line once to find its real middle, but (1) where lines broke still
used Safari's width, so a line could come out too wide; (2) the scratch canvas was sized from that width too, so a much
wider emoji was cut off and centred wrong; (3) the first emoji drawn could come out missing. All three are fixed.
**How:** `overlay.ts` `layoutHeadline` (wraps on drawn width for lines with emoji, shrinks to fit, up to 3 tries),
`inkOf` (room for the widest it could be, draws twice, retries wider if the ink touches the edge). Checked in Chromium
with real emoji (every line centred to the pixel, before and after - the bug is Safari's), and a test for the shrink.

## Batch: product showcase in steps (Set order), and the reaction zoom really on batches
**What:**
- **Set order** (Batch tab, next to the campaign): name the steps of the campaign's product showcase in order - e.g.
  "Claude", "The app", "The prompt" - up to 10, each with how long it plays (2-3 s to start; 1-15 s). Save order,
  and the product showcases become one list per step ("1. Claude", "2. The app"...): add as many clips to each as you
  like. Every video plays the reaction, then one clip from each step in your order - a random few seconds of it, from
  a random place - with the song over all of it (the step clips are muted).
- **Many more different videos:** each step is its own choice, so 5 reactions x 4 clips in each of 3 steps x 20
  headlines x 5 songs = 32,000 combinations before the random slices; each is made once before any comes again, and
  every clip comes round evenly. Big banks are picked in a moment (it stops listing every combination past 20,000 and
  takes the least-used of each part, still never repeating one it remembers).
- Each campaign keeps its own order. Campaigns with no order set work exactly as before (one list, each clip whole).
  Taking a step out takes its clips with it (asks first if it has any). When every combination is made, the clips go
  (film new ones) and the step names stay. Green screen and the engine don't use steps yet.
- **The reaction zoom now reaches batch videos:** the last update only zoomed reaction videos made one at a time - the
  Batch tab makes its videos another way. Now every batch reaction slowly zooms in too (8%, under the headline or the
  formula).
Only ./deploy.sh is needed.
**How:** `batch.ts`: `BatchStep`, `usesSteps`, `cleanStepSeconds`, `stepWindow`, `filesOf`; `pickBatch` / `combos`
generalised to any number of product lists (keys unchanged for banks without steps), `MAX_COMBOS` 20,000, unlisted banks
remember 5,000 made, `spend` keeps step names. `StepOrder.tsx` (the sheet); `BatchView` (Set order button, step lists,
`add` to a step, `takeOutOfStep`, `saveOrder`); `store.ts` `MontageParts.bank.steps`, cleanup via `filesOf`;
`clipParts.writeWhole` `window`; `montageRender` `windows` (seeded per video) and `reactionFirst`; `pipeline.makeMontage`,
`CampaignApp` (clips, windows, names). Tests in `batch.test.ts`.

## Batch: every reaction slowly zooms in
**What:** (Reached only reaction videos made one at a time - batch videos got it in the next update.) Every reaction now has a slow zoom-in for its whole length -
the full frame at the start, 8% closer by the end, easing in and out. Only the video moves: the headline (or the
formula) stays still on top. Always on, whatever the angle's effects say; where the angle's own "Push-in under the
hook" is on and closer, that one shows. Green screen and the engine are as they were. Only ./deploy.sh is needed.
**How:** `effects.ts` `REACTION_ZOOM` / `reactionZoom` (+ test); `reactionRender.ts` takes the larger of it and the
angle's framing for the reaction stretch.

## Fix: no more click at every cut
**What:** every cut had a little click - the sound a video makes when it ends and starts. Now the sound fades out
over the last 8 thousandths of a second before each cut and back in over the first 8 after it: far too short to hear
as a fade, and the click is gone. The same where a video before / after / in the middle meets you, and where two
recordings are joined. Your music and pops/whooshes are untouched - they're laid over the finished video and play
straight through the cuts. Videos made from now on; ones already made keep their clicks (Edit again remakes one).
Only ./deploy.sh is needed.
**Why it clicked:** the sound is read in chunks of about 20 ms and each kept part took whole chunks - the one already
playing at its start and every one starting before its end - so at each cut the sound wave jumped from wherever one
part stopped to wherever the next started, and a few ms of the cut pause came along on each side.
**How:** `cutFades.ts` (+ test, which rebuilds a click from two joined chunks and checks it is gone): `cutEdges` (which
ends of each kept part are a cut - a gap, a video in the middle, the start and end of him; two parts with nothing
between them play on as one), `edgeGain` / `fadeAtCuts` (silent outside the part, 8 ms ramps inside it), `nearCut`
(only chunks at a cut are touched). `render.ts` fades his voice before the voice chain, the music and the sounds;
clip edges in `writeClip`; `joinRender.ts` at each join. The plain cutter is unchanged (rule 7).

## Captions: "Usual" sits a little lower
**What:** the Usual caption place is a little lower - its middle is now 66% of the way down the video instead of 63%
(about 58 pixels lower on a 1080x1920 video), still well above Bottom (80%) and TikTok's own caption. Every video
made from now on, and the caption preview, use it; videos already made don't change. Top, Middle and Bottom are as
they were. Only ./deploy.sh is needed.
**How:** `captions.ts` `CAPTION_Y` 0.63 -> 0.66 (+ test).

## End a campaign: its accounts come out of Postiz
**What:** a campaign's page (Campaigns, open it) has a new button under Stop all posts: **End campaign - free its
Postiz accounts**. For when a campaign is over, so its accounts stop counting toward your 30 in Postiz.
- Tapping it changes nothing yet: it shows what would happen - how many of its posts not out yet get stopped, which
  of its accounts come out of Postiz ("3 of your 28 connected accounts") and which stay, and why each one stays:
  another campaign posts to it, your friend's login uses it, another campaign's post is still due on it, a post went
  out on it in the last few hours, or Postiz holds posts on it that the Cutter didn't make. Then **End it and take
  out 3**, or Cancel.
- Ending stops all its posts at once and unticks those accounts from it; over the next few minutes the server takes
  its scheduled posts out of Postiz, then removes the accounts from Postiz. The page says "Taking 3 accounts out of
  Postiz..." and then what it did ("Taken out of Postiz: ...", anything kept and why, anything Postiz refused).
- **Removing means deleting from Postiz**: Postiz gives apps no way to just switch an account off (checked in Postiz's
  own code today). Videos already posted stay up on TikTok/Instagram/etc. To use an account again, add it in Postiz
  again (you log in to it there) - Postiz brings it back as the same account - and tick it in a campaign's Posting.
- An account kept for a reason that passes (a post still due, one just out, posts made in Postiz) stays ticked on the
  campaign, so ending it again later takes it out. Accounts a deleted campaign had ticked no longer hold anything.
- **Stop all posts** is unchanged (it only stops posts), so stopping a wrong batch never removes accounts.
Needs deploying: run ./deploy-server.sh, then ./deploy.sh.
**How:** `postiz/channels.ts` `endPlan` (pure, tested: which accounts may go and why the rest stay); `postiz/index.ts`
action `end-campaign` (no `confirm`: the preview; with `confirm`, the ids he was shown: `stopAll`, untick, a job in
the profile's `settings.ending`), `finishEnding` (after the request and on every tick: takes its stopped posts out of
Postiz, asks again, `DELETE /public/v1/integrations/:id`, retries when Postiz is busy, writes `settings.ended`,
re-ticks what stays for a reason that passes, refreshes the account list); `fake.ts` deletes a channel's posts.
Phone: `EndCampaign.tsx`, `posting.ts` `previewEndCampaign`/`endCampaign`, `CampaignsView`, `CampaignApp`.

## Settings tidied, dark mode finished
**What:**
- **Pause and daily limits** has its own page: Settings shows one row - "Pause and daily limits", saying what is paused
  or capped (or "Nothing paused, no daily limits") - and tapping it opens the list. There, each platform is one card:
  "All of TikTok" first, then each account (its @ name), each with its most-a-day number and a pause switch (orange
  when paused). Same settings as before, nothing changes in how they work.
- **Settings is shorter:** each section's rows sit together on one card with thin lines between them, like the
  iPhone's Settings (Posting, Default effects, Captions, Speech), instead of a card for every row. Default effects'
  three choices are one line each ("Punch-in at cuts ... Off"). Row names are in regular weight, as on the iPhone.
- **Dark mode:** the parts that were still drawn by the browser are finished - the limits' number boxes, the colour
  well, the angle's Look / Pictures / Sound / Effects / Clips switcher (now on its grey track), the sounds picker
  ("Your file..." on the same line), each effect on its own card, and numbers (-6 dB, 4.0 s) in the normal font
  instead of a code font.
Only ./deploy.sh is needed.
**How:** `PostingLimits.tsx`: `PostingLimitsRow` + `limitsLine` (+ `postingLimits.test.ts`) and the page
(`SettingsView` `limitsOpen`); `campaign.css`: `.limit-card`/`.limit-row`, `.card-group` (rows on one card, hairline
by a background gradient, `.field.inline` for a choice on one line), `.seg.parts` track over `--ink`, `.effect`
card, `input[type=color]`. Checked with screenshots in Chromium, light and dark, and a scan of every visible
control on Videos, Batch, Campaigns, Bank, Settings, the angle's five parts, New campaign and Posts for any left
with the browser's own look (none left).

## Batch 8: the engine - Ilyan's Le plateau on a server
**What:** big batches made on a server (Railway) instead of the phone, with Ilyan's engine: many videos from each
take, each a little different, never a near-copy, and the phone can be closed while it works.
- **Set up once:** the steps are in `engine/README.md` (a Railway project from this repo, a volume, an address).
  Then Settings, **Engine**: paste the address, **Connect** - it says how much room is left and whether Claude is on.
- **Use:** Batch tab, Layout **On the engine** (shows once the engine is connected). Add **Hooks - your face** (takes
  of 10-12 s; it cuts several hooks out of each), **Product clips**, **Headlines** (the words over the hook - Claude
  rewords them a little for each video) and **Songs** (each video gets the one this campaign used least, from its
  chorus). Pick the days as usual and tap Make: the phone sends what the engine doesn't have yet (once - after that,
  only new files), hands it the batch and is free.
- **Approving:** the videos arrive in Posts as a batch, each with its day and time, waiting for you - watch one, and
  if it's right, **Approve all**.
- The Batch tab shows how far it got (checked every 15 s), with **Stop** while it works and **Carry on** if it stopped
  (a restart, a failure) - nothing is posted twice. A video that would be too close to one already sent (last 30 days,
  90 for other campaigns) or to one in the batch is made again, up to three times, then skipped and counted.
- Rule change, OK'd by you: the bank's footage now leaves the phone - to the engine only, and only for this layout.
Needs deploying: run ./deploy-server.sh (the login function's new `whoami`), then ./deploy.sh.
**How:** `engine/` (Python 3.12 stdlib server + ffmpeg, Dockerfile, `railway.json`): `server.py` routes, `auth.py`
(token -> space via `cutter` `whoami`, cached 5 min), `uploads.py` (8 MB pieces), `series.py` (clips + settings ->
Le plateau `serie`), `jobs.py` (one batch at a time; keys `engine-<batch>-<n>`; token in memory only; `again`),
`guard.py` (dHash fingerprints every 0.5 s), `hooks.py` (Anthropic SDK 1.10.0, `claude-opus-5-5`, low effort, JSON
schema output, server-side fallback), `poster.py` (the phone's start / signed pieces / sent protocol to `postiz`).
`plateau/`: Ilyan's `remixer.py`, `sons.py`, `captions*.py` and TikTok Sans, unchanged (commit `f3c8678`), pointed at
`/data` by `plateau_paths.py`. Phone: `campaign/engine.ts` (+ test), `BatchView` layout `engine`, `SettingsView`
`EngineSetting`, `batch.ts` (`engineJob`). Tests: `engine/tests/test_engine.py` (14, with real renders and the real
SDK against a stand-in server). Checked here: renders are 1080x1920, 30 fps, about 15 Mbps.

## Batch 7: the look of Apple's own apps, light and dark, tips hidden
**What:**
- **Light and dark:** Settings, **Appearance**: Automatic (follows the phone), Light or Dark. Colours are Apple's own -
  grey ground, white (or dark grey) cards, system blue for the thing to do next, green / orange / red for done /
  look at this / failed - in both.
- **Tidier:** each section sits on its own rounded card; the switches are the iPhone's (Cut only / Campaign videos,
  every segmented choice, and on/off switches on the right instead of tick boxes); buttons are filled blue for the
  main one and light blue for the rest; links are plain blue; the tab bar is see-through like iOS; section names are
  small grey capitals like the iPhone's Settings; the Bank tab has one big title.
- **Tips off:** the explanations under settings and buttons (41 of them) are hidden unless **Show tips** is on in
  Settings, Appearance. Anything that says what is happening - warnings, "not synced", what is missing, progress -
  always shows.
- One thing that can't follow the theme: the iPhone's own status bar at the very top of the home-screen app stays
  black (it is set when the app is added to the Home Screen; changing it means re-adding the app, which can lose
  videos not yet sent).
Only ./deploy.sh is needed.
**How:** `theme.ts` (+ test): `data-theme` and `tips-on` on the page, set before the first paint in both `main.tsx`;
`index.css` tokens for dark (`:root`) and light (`prefers-color-scheme` / `data-theme='light'`), plus `--accent`,
`--field`, `--seg-track`, `--seg-on`, `--bar-bg`; an "Apple's own apps" block at the end of `index.css`,
`campaign.css` and `modes.css`; hard-coded colours replaced with tokens (`color-mix`). Explanations carry the class
`tip`. Checked with screenshots in light and dark in Chromium.

## Batch 6: green screen reactions
**What:** the Batch tab has a new **Layout**: **Reaction, then video** (as before) or **Green screen**. In green
screen, each video is the brief's video playing full screen with its own sound, and you, cut out of your background
(no box), reacting in a bottom corner - like TikTok's green screen effect. The video lasts as long as the background
video; a reaction shorter than that starts over, so film reactions as long as the backgrounds (up to a minute).
- **Reactions** are your clips; **Background videos** are the brief's (the product list, renamed in this layout).
- **Your corner:** Bottom left or Bottom right, and Size (25-50% of the width, 38% to start).
- **Headlines** are optional - none, and there's no headline. No music: the background's sound is the sound.
- Cutting you out happens **once per reaction**, the first time a video uses it ("Cutting you out - once per
  reaction" on the batch row), and is kept on the phone; every later video with that reaction reuses it. Taking a
  reaction out of the bank deletes its cut-out too.
- The first time, the phone downloads the cut-out tool (about 12 MB, from jsdelivr like the speech model).
Only ./deploy.sh is needed (it installs the new add-on).
**How:** new dependency `@mediapipe/tasks-vision` 1.0.1 (OK'd by the owner), its selfie segmenter model in
`public/models/selfie_segmenter.tflite` (250 KB), its engine fetched from jsdelivr at that version. `cutout.ts`
(`makeCutout`): every frame (at most 30 a second) at 540x960, mask steadied frame to frame and its edge softened,
kept as one MP4 with his frame on top and the mask under it; `store.ts` `saveCutout`/`loadCutout` (pieces in
`clipParts`, under the reaction's bank id, `CUTOUT_VERSION`). `greenScreenRender.ts` (`renderGreenScreen`,
`cornerBox`): background covers the frame, the mask half made see-through (`greyToAlpha`) and him drawn through it,
background sound to -14 LUFS under a limiter. `batch.ts` (`layout`, `corner`, `mixFrom`), `BatchView.tsx`,
`pipeline.makeGreenScreen`, `CampaignApp` (phase `cutout`). Tests: `greenScreen.test.ts`. The segmenter was run in
headless Chromium here (GPU, a 540x960 mask per frame); how well it cuts out a real person is checked on the phone.

## Batch 5: a video in the middle, when you say its words
**What:** an angle can now have **videos in the middle**: in the angle's **Clips** tab, tap **+ Video in the
middle**, type the words ("I'm going to show you how") and choose the clip. In every video of that angle where you
say those words, the clip plays right after them - whole, with its own sound, filling the frame - and then you carry
on. Not over you like a pop-up: in the timeline, so the video gets longer by the clip. If there's a short pause just
after the words, it goes in the pause; otherwise straight after the last word.
- The words are matched in what is kept of the take, whatever the case or punctuation; a phrase of four words or
  more may have one word misheard (never the first or last).
- Each video's Add list (on its row and on the edit screen) shows the angle's videos in the middle and says when a
  video doesn't say the words; untick **In this video** to leave them off that one.
- The finished row says "0:12 video in the middle", or that the words weren't said.
- Captions, pictures, sounds and music after the clip all move on with it; the music keeps playing under it.
- Not in the edit screen's preview yet - it plays your take; the clip is put in when the video is made.
Only ./deploy.sh is needed.
**How:** `cueClips.ts` (+ test): `findPhrase`, `placeCues` splits the cut where a clip goes (or uses the pause
within 0.35 s); `render.ts` `inserts` writes each clip with `writeClip` after its kept part, so every
`MomentPlacer` after it gets the new shift; `pipeline.make` places them (captions, else the words heard);
`clips.ts` `AngleClips.cues` (kept on this phone, counted as used); `JobClips.cues: 'none'` per video;
`ClipRow` takes a title and the phrase box; `ClipsField` shows the lines.

## Batch 4: cuts and captions on one page
**What:** a video's cuts and its captions are now one screen: the video at the top with the captions drawn on it,
the cuts timeline right under it (Split, Delete, Undo, + Picture as before), then the caption phrases, the look
settings and **Approve**. No more going back and forth between Cuts and Captions.
- **Play** plays only the kept parts, with the captions popping in - exactly the video that will be made.
- Tapping a phrase moves the timeline to it; its play button plays from there. While it plays, the phrase being
  said is lit and the list follows.
- Change a cut and, a moment later, the captions follow: words in a part you cut go, words in a part you bring
  back come back, and what you typed stays.
- **Cuts** on a video's row and **Check** both open this screen. The headline question before checking captions
  is unchanged. With captions off in Settings, Cuts opens the cuts alone as before.
Only ./deploy.sh is needed.
**How:** `EditScreen.tsx` (+ `editScreen.test.tsx`) puts `CaptionReview` (`embedded`: no video of its own) under
`CutsEditor` (`below`), draws the captions over its video (`paintOver`) and drives it through `CutsControl`
(seek, playFrom, repaint, subscribe). Cut changes settle `SETTLE_MS` (0.4 s) before `CampaignApp.followCuts`
applies them; `captions.withRestored` (+ test) brings back the words of a part put back; `keepEdit` keeps cuts and
captions together. `usePopStills`/`paintPopBox` shared from `CaptionReview` for the pop-up box.

## Batch 3: phone storage freed, the picker waits longer, fewer false crash reports
**What:**
- **Storage:** every sent video used to keep a copy on the phone until its post went out - a 120-video batch posting
  a few a day kept all 120 for weeks (one phone had 106 GB of Cutter storage the day a video stalled). Now the
  phone's copy goes as soon as Postiz has the video (scheduled). Watch, Save video and Add music then play Postiz's
  copy. Videos still waiting for you keep theirs, so they play at once with no signal. A full phone is what stops the
  iPhone handing picked videos over and gets the page restarted mid-video, so this should help both. Copies already
  there go the next time Posts is opened.
- **The picker:** most "nothing arrived" picks were slow, not lost - the video was made a minute or a few later. At
  15 s it now says "Your iPhone is still preparing the video" (and how to skip the wait: Format → Current) and only
  says it didn't come after 2 minutes. A late video is reported with how late it was.
- **Reports:** "EmptyRanges" and "Script error." (46 in three weeks) are Safari's own - in none of the app's code or
  libraries - and are no longer reported as app crashes. Once a day the phone sends a storage report (what is kept,
  counts and sizes only) so what is left can be found.
- **Stalls:** most came from 4K videos on builds before 2026-10-15 18:58; videos are 1080p since, and the stall
  watchdog already retries a stuck video. None since - watching the reports.
Only ./deploy.sh is needed.
**How:** `outbox.ts` (`copyDone`, used by `tidySends`; `sendsHeld`), `store.ts` (`storedCounts`),
`storageReport.ts` (kind `check`, phase `storage`, once a day, a minute after opening), `pickWatch.ts`
(`ARRIVE_MS` notice, `GIVE_UP_MS` 120 s, late pick reported as `check`/`pick`), `report.ts` (`safarisOwn`).
Tests: `copyDone.test.ts`, `pickWatch.test.ts`, `report.test.ts`.

## Batch 2: captions keep their first word
**What:** the first word of the captions (and sometimes the last) no longer goes missing, so it doesn't have to be
typed back in. Three causes, all fixed:
- **The headline cut the first phrase in half.** Captions start once the headline has gone - at that exact second,
  even mid-sentence, so "This app changed my life" came out as "app changed my life". Now captions start with a
  whole phrase: one mostly said after the headline is captioned whole (its first word can show as the headline
  goes), one mostly said under it is left out whole.
- **A soft first sound** ("so", "hey", "for") sits under the line the pauses are found with, so the kept stretch
  started a moment after the word and the word was dropped. A word whose sound runs on into the stretch is now kept.
- **The speech model missed the first or last word** of a take that starts the moment you talk or stops the moment
  you finish. Each stretch is now heard with half a second of quiet either side.
And when a word still has to be typed back, Approve sends a "check" report saying whether the speech model heard it
- so a next fix goes to the right step.
Only ./deploy.sh is needed.
**How:** `captions.ts` (`captionedIndices` works on `phrasesOf`, majority after the headline; `captionWords`
keeps a word starting up to 0.6 s before a stretch when 50 ms of it is inside, never an "um" or a repeat),
`timedWords.ts` (`padWithQuiet`, `keepInWindow`) used by `campaign/transcribe.worker.ts` only (the plain cutter's
worker is unchanged), `captionFixes.ts` (`typedBack`) reported from `CampaignApp` on Approve (kind `check`, phase
`captions`). Tests for each.

## Batch 1: post one now and one later, one-tap music, Reaction video, and a retry for missed accounts
**What:**
- **New post, One by one:** with two or more videos there is now **One by one** next to Spread them / All now.
  Each video then gets its own **Now** or **At a time** - one can go now and the other at 6 PM.
- **Add music** in Posts is just the song (with a play button) and one button: **Add music & approve** on a post
  waiting for you, **Add music** on one already approved or scheduled - it stays approved, no second approval. A
  post on "Approve, post later" or waiting for a brand still waits for you or the brand. The level is always
  Normal; songs come from the Bank (the "from my phone" picker is gone).
- **"Choose the campaign myself" is gone.** Videos are always sorted into their campaign. Reaction videos have
  their own **Reaction video** button under the drop zone (only when a campaign makes reaction videos).
- **A video that missed an account** (Posted, but "Not posted to Jake") now says so in orange on its row, with
  **Post again to the missing ones**: only the accounts that failed get it, a few minutes later, with the same
  video and caption. A video that failed everywhere gets **Post again**.
- Two accounts with the same name ("Ilyan Hamdane" on YouTube and on Instagram) now keep a link each, and a
  failure names the platform: "Not posted to Ilyan Hamdane (Instagram)."
**Needs deploying: run ./deploy-server.sh** (the retry, the music approval and the account names are on the
server), then ./deploy.sh.
**How:** `NewPost.tsx` (`each`, per-video `when`/`at`, `timeOf`); `MusicAfter.tsx`, `musicAfterSend.ts`
(`carry.approve`) and `postiz/index.ts start` (a carried post with `approve` gets `approval: 'direct'`, never past
a brand); `CampaignApp.tsx` (mode `one` lists reaction campaigns only); `postiz/failed.ts` (+ test) and the new
`retry-accounts` action (`retryAccounts`: asks Postiz which of the post's Postiz posts are in error, posts again
to those accounts only, drops the failed ids so they don't count again); `PostsView.tsx` (+ test).

## Posting: made to Instagram's and TikTok's own spec, and quiet songs turned up
**What:** posted videos looked soft on Instagram and TikTok while the preview looked fine - the file sent is the
preview, unchanged, so the softening happened at the platforms. Instagram's API takes nothing wider than 1920 px or
over 25 Mbps and wants the file's index ("moov") at the front; 4K files at up to 45 Mbps, with the index at the
end, were outside all three, so they were shrunk and re-compressed hard on the way in. Now every video is made at
1080x1920 at its own frame rate, at most 20 Mbps (about 16 for 60 fps), with its index at the front - what both
platforms ask for, and they show 1080p anyway.
Batch songs: a quiet song used to be left quiet ("never turned up"), so some batch videos had music you could
barely hear and no error. Now every song is set to the same level - loud ones brought down, quiet ones up (24 dB at
most), its peaks under the limiter so it never clips.
**How:** `makeSize` (quality.ts) is 1080 on the shorter side and the bitrate capped at `MAX_BITRATE`; the 4K and
"second go in 1080p" paths are gone. `moovToFront` (media/fastStart.ts) moves the index to the front of every
finished file the way qt-faststart does - the media data is sliced, never copied into memory - and gives the file
back unchanged if anything looks wrong; mediabunny's own `fastStart: 'reserve'` was tried and fails an assertion on
B-frame video. Checked with ffmpeg on 1080p60 files with and without B-frames, sound and none, and one written by
mediabunny: every frame and sample identical, index first. `liftMusic` (montageRender.ts) uses the voice's Limiter.

## Music: every song in a big batch gets heard
**What:** in a long batch (90, then 120 videos) only a couple of songs were coming through. The batch picks songs
evenly - checked with the real picker over 90 and a stacked 120 - so the songs were being lost when each video was
made: every video decoded its *whole* song into memory (a three-minute track is about 70 MB as samples, copied
again on the way), and with 4K frames in memory too the phone could not always manage it. A song that failed went
out silent ("Made without the music"); on a talking video, with no word at all. Now only the part of the song the
video uses is decoded - about 20 seconds instead of three minutes - and any song that still fails is reported, with
its type and size, so it can be seen and fixed.
**How:** `prepareMusic` (sounds.ts) reads just the song's first seconds with mediabunny and has the browser
resample them; a song the phone can't read that way is decoded whole, as before. Used by talking, reaction, batch
and add-music videos. Checked in Chromium with a three-minute MP3 and WAV: 21 s decoded, 440 Hz kept through the
44.1 to 48 kHz resample.

## Colour: the file says what the video really is, so no app adds contrast
**What:** made videos should no longer look like a harsh-contrast filter went over them once posted. The first
colour report showed why: his take was ordinary limited-range BT.709 (what every phone records), but Safari's
encoder labels what it writes as sRGB, *full* range - and that label went into the MP4. Apps that trust the label
and apps that trust the video stream then show different black and white levels. Now the label is set from what the
H.264 stream itself says, so every player - TikTok, Instagram, Postiz, Photos - reads the same levels. Applies to
talking, reaction, batch and joined videos and the plain cutter. The colour report now also says what the stream
says and what was finally tagged.
**How:** `avcColour.ts` reads the SPS's video signal type (range, primaries, curve, matrix) from the encoder's avcC,
or from the first packet; `matchStreamColour` (colourCheck.ts) writes it onto the encoder metadata in
`onEncodedPacket`, the same object mediabunny then muxes into the `colr` box. A stream that says nothing gets
H.264's own default, limited BT.709. Checked against real x264 streams in both ranges.

## Colour check: each made video reports what happened to its colour
**What:** nothing he sees changes. Each talking video now sends one "check" report saying how the camera recorded
it (HDR or not, and its colour tags), what the decoder handed over, and how the encoder wrote it. Asked for because
posted videos looked like a harsh-contrast filter had gone over them; an iPhone films in HDR by default, and every
campaign video is drawn onto a canvas, where Safari turns HDR into ordinary colour - the likely culprit. The report
shows which step does it, so the fix goes in the right place. Never the video itself, only these tags.
**How:** `colourCheck.ts`, hooked into `render.ts` through the encoder's `onEncodedPacket`; sent once per video.

## Quality: a 4K 60 fps take comes out 4K 60 fps
**What:** videos keep their own resolution up to 4K, their own frame rate, and a bitrate close to what the phone's
camera records at - about 16 Mbps for 1080p60 and 45 Mbps for 4K60. Before, every video was brought down to 1080p
and encoded at about 6 Mbps (the reports showed "avc1.640028 … 6111000 bps"), which is where the softness came from.
Applies to talking videos, reactions, batch videos and joined recordings. 4K is four times the pixels, so making
takes longer and files are bigger. If the phone's encoder can't do 4K, or a first go fails, that video is made in
1080p - still at the higher bitrate - rather than not at all.
Only ./deploy.sh is needed.
Files: `quality.ts` (+ test), `overlay.ts` (`outputSize` cap), `framing916.ts`, `render.ts`, `reactionRender.ts`,
`montageRender.ts`, `joinRender.ts`, `pipeline.ts`, `CampaignApp.tsx`.

## A video with no campaign: edit it again, or give it one, and send it
**What:** a finished video that went nowhere - no campaign recognised in it (General), or its campaign posts nowhere
yet - now says so on its row in Videos, with **Edit again and pick its campaign** (back in the list with its cuts,
captions and headline; pick the campaign, approve, and it's made again with that campaign's look and sent) and **Or
send it as it is to [campaign]** (only campaigns that post somewhere; sent unchanged under that campaign's posting
rules - approve it in Posts). Its recording is now kept for 7 days instead of 2 hours (the newest 10 such videos), and
after the app restarts they're listed under **Made, not sent** with Edit again and Remove.
Only ./deploy.sh is needed.
Files: `store.ts` (`unsent`, `UNSENT_KEEP_MS`, `madeNotSent`, `markJobSent`), `CampaignApp.tsx`, `JobRow.tsx`
(+ `jobRowNowhere.test.tsx`).

## Batch: a new batch on top of the running one, to post more a day
**What:** while a campaign's batch is still running, a new batch for it no longer has to wait until the last one
ends. Under **Posting** on the Batch tab, pick **On top - from today** (the default) or **After {the day after the last
one}**. On top, "Videos a day" becomes **More a day**: running 3 a day and adding 2 makes 5 a day while both run,
from today (or tomorrow if today's times have gone). The line under it says so - "3 already on Wed Oct 14 + 2 = 5
that day". The new videos' times keep 20 minutes clear of the ones already scheduled (closer, never under 10, on a
crowded day), all inside 11 AM - 6 PM. Every video is still a different one, approved in Posts as before. To scale
up step by step, make another small batch on top when you're ready.
Only ./deploy.sh is needed.
Files: `batch.ts` (`stack`, `lastPerDay`), `posting.ts` (`stackTimesOn`, `takenTimes`, + test), `BatchView.tsx`
(+ test).

## Background music: heard, still under the voice
**What:** background music is louder. **Background** now sits about 12 dB under your voice while you talk (it was
about 19 - inaudible on a phone), **Quieter** about 17. Your voice is always in front. Applies to every talking video
with music: an angle's music, a bank song picked for a video, reaction videos and Add music in Posts.
**Why it was so quiet:** the music dipped 5 dB more "while you talk, back up in the pauses" - but the pauses are cut
out, so it was dipped the whole video, on top of sitting 14 LU under you. Now 9 LU under, dipping 3 dB.
Only ./deploy.sh is needed.
Files: `music.ts` (+ test).

## Headlines: centred on what is drawn, not what is measured
**What:** a headline is now centred - and its white box sized - on the letters as the phone actually draws them.
It used to be centred on the width the phone measured, and nearly every headline ends in emoji, which an iPhone can
draw at a different width than it measures; that left the words off to one side and the box longer on one side.
Each line is drawn once off-screen before the video is made and its visible edges found, so whatever the emoji do,
the words sit in the middle. Plain-text headlines move by a pixel or two at most. Batch hooks (Claude + X) too.
Only ./deploy.sh is needed.
Files: `overlay.ts` (`inkOf`, `inkColumns`, + test).

## Pop-up videos: a clip comes up when you say its words
**What:** a new **Videos** section in the Bank tab, between Pictures and Music. Add a clip (screen recording, demo,
anything), type the words that bring it up - "Claude Code" - and in every angle that uses the bank, saying those words
pops the clip up over you: muted, in a big box (65% of the width by default, at the clip's own shape, never more
than three quarters of the height), with rounded corners and the same spring as the pictures, playing to its end. A
new mention takes over from one still playing. On the caption check before a video is made, a **Pop-up videos**
group lists the clips that take says and when, with a tick to leave one out, a **Size** slider (40-90%) and
**Top / Middle / Bottom** - the frame above shows the clip's still in the box as it will sit. Each video keeps its
own setting. A clip the phone can't play mid-make is left out and the video is still made.
Only ./deploy.sh is needed.
Files: `videoBank.ts` (+ test), `VideoBankView.tsx`, `popVideo.ts` (+ test), `look.ts`, `moments.ts` (+ test),
`pipeline.ts`, `render.ts`, `CaptionReview.tsx` (+ `captionReviewPops.test.tsx`), `CampaignApp.tsx`, `jobs.ts`,
`store.ts`, `sort.ts`, `campaign.css`.
**Underneath:** each clip is read already shrunk to its box (mediabunny `CanvasSink`), one decoder at a time,
opened when it comes up and closed when it ends, so a 4K clip costs no more than a small one.

## Music bank: songs with names, heard before they are picked
**What:** the Pictures tab is now **Bank**, with a **Music** section. Add MP3s, M4As or videos - from a video only
its sound is kept. Tap a song's name to rename it ("random text" → "Sad piano") and ▶ to hear it. Every music picker
lists the bank by name with a ▶ for the one picked: a video's Music before it is made, Edit on a batch video, Add
music in Posts, an angle's Background music (whose name can now be changed too), and Batch → Music ("From the music
bank", as a copy). One track plays at a time.
Only ./deploy.sh is needed.
Files: `musicBank.ts` (+ test), `MusicBankView.tsx` (+ test), `TrackPlayer.tsx` (`PlayButton`), `JobRow.tsx`,
`BatchEdit.tsx`, `MusicAfter.tsx`, `MusicRow.tsx`, `BatchView.tsx`, `CampaignApp.tsx`, `TabBar.tsx`.

## Captions: the last word no longer goes missing
**What:** the letter model that times each word had failed on 13 videos in two weeks, and those fell back to rough
times that lost the last word of a phrase. Now it gets 2.5 minutes to load and a second go after any failure; on
rough times a word up to 0.5 s into a cut pause goes back into its phrase (the take's last words, up to 1 s); the
last words always fit inside the video; and a word the speech model gives no time is kept.
Only ./deploy.sh is needed.
Files: `captions.ts` (+ test), `plan.ts`, `timedWords.ts` (+ test), `transcribe.worker.ts`, `pipeline.ts`,
`CampaignApp.tsx`.

## Posting: in the middle of the day, not at night
**What:** posts go out between 11 AM and 6 PM. Your own times outside that are skipped (greyed in Posting); a
campaign whose times were all at night posts as many a day at random inside it; a saved window is cut to it. A video
for today that comes in late spreads to 6 PM, or three hours after it comes in when later, never past midnight. A
post held to another day goes between noon and 2 PM. A post not yet in Postiz holding a night slot is re-timed when
it is sent; Unschedule → Approve re-times one already there.
./deploy.sh (it deploys the server too).
Files: `window.ts`, `slots.ts`, `batch.ts`, `postiz/index.ts` (+ tests), `posting.ts`, `PostingEditor.tsx`,
`NewPost.tsx`, `BatchView.tsx`, `CampaignApp.tsx`.

## Posts: a blue ticking clock on scheduled posts
**What:** on the Posts screen, a post waiting in Postiz for its time now shows a blue clock whose hand ticks round,
instead of the grey dot, and its time is blue too - so what's scheduled reads at a glance. A folded batch whose
videos are all scheduled gets the clock as well. Posted, waiting-for-approval and failed posts keep their dots, and
a post whose time has just come (going out now) loses the clock. The hand stays still if the phone is set to reduce
motion.
Only ./deploy.sh is needed.
Files: `icons.tsx` (`ScheduledIcon`), `PostsView.tsx` (+ test), `campaign.css`, `index.css`.

## A third caption style: Phrase
**What:** the plainest captions, for brands that want nothing busy. In the caption check before a video is made, the
style choice now has **One word**, **Highlight** and **Phrase**. Phrase shows the whole phrase as you start saying it
and swaps to the next when you move on - white with a black outline exactly like the TikTok headline, all
lowercase, a little smaller than a headline, two lines at most. No lit word, no pop, no shadow. Phrases break where
you stop or pause, up to seven words. Your pick is remembered for the next videos, as before; the caption position
and size settings work the same.
Only ./deploy.sh is needed.
Files: `captions.ts` (+ test), `render.ts`, `reactionRender.ts`, `CaptionReview.tsx`.

## Batch: the "Claude + X = $ a day" hook
**What:** a second kind of hook for batch videos. On the Batch tab, under **Hook**, pick **Claude + X** instead of
Headlines. Pick a **left logo** (e.g. Claude) and a **right logo** (e.g. OpenArt) once, and the range of the amount
(default $500 to $1,000). Every video in the batch then shows, over the reaction:

    [left logo]   +   [right logo]

          $650 a day

- the same two logos on every video, and its own amount, in steps of $50, with the ending varied ("a day", "/day",
  "per day", "daily");
- no other headline;
- a slow, strong push into your face for the whole reaction - a fifth closer by the cut - then the product clip,
  music and scheduling as before.
A small preview under the settings shows exactly how it sits on the video. The left logo is remembered for other
campaigns' batches, so you set Claude once. The caption Claude writes is told what the hook says ("Claude + OpenArt =
$650 a day").
**How:** `batch.ts` (`formulaLine`, `formulaText`, `hookOf`), `formulaOverlay.ts` (layout, drawing, the push),
`montageRender.ts` draws it on the reaction; the logos are kept in the batch bank like the clips.
**Checked:** unit tests for the amounts, layout and push; frames drawn in Chromium with the render's own functions.
Not an encoded video - this test browser can't write H.264 - so check the first batch on the phone.
Only ./deploy.sh is needed.
Files: `batch.ts`, `formulaOverlay.ts` (+ test), `FormulaPreview.tsx`, `BatchView.tsx` (+ test), `montageRender.ts`,
`pipeline.ts`, `store.ts`, `CampaignApp.tsx`, `campaign.css`.

## Fix: the server half of a deploy failing without anyone noticing
**What was wrong:** every server change since Oct 6 - Stop, random times everywhere, Approve post later, Add missing
hashtags - never reached the server. The posting function was still the Oct 6 version, because ./deploy-server.sh
kept failing at the Supabase login after ./deploy.sh had already put the new app live. So the new buttons showed up
and then said "run ./deploy-server.sh".
**Now:** ./deploy.sh does both. When the server code changed it runs ./deploy-server.sh itself, which asks for a
Supabase token (supabase.com/dashboard/account/tokens) instead of using the Mac's keychain, and offers to keep it in
~/.supabase-token so it never asks again. If the server part fails, it ends in red with "THE SERVER WAS NOT UPDATED"
instead of "Done". A bad or expired kept token says to delete ~/.supabase-token and try again.
Files: `deploy.sh`, `deploy-server.sh`.

## Redo captions now adds the missing hashtags by default
**What:** "Redo captions" rewrote every caption with Claude. Now the main choice keeps every caption word for word and
only adds the campaign's hashtags it is missing - for a whole batch or campaign at once, never one post at a time.
- **A batch:** on Posts, each batch row has **Add missing hashtags** (one confirm, every post in it). "Rewrite
  captions" is still there as a small second link.
- **A campaign:** in its Posting, "Add the hashtags to posts already made" (ticks itself when you change the
  hashtags; tick it yourself if you changed them earlier), then Save posting. When the rules text changed too, a
  second tick lets Claude rewrite them instead.
Scheduled posts keep their times: a post whose caption changes is taken out of Postiz and put back at the same
time; one that already has every hashtag isn't touched at all. Ones going out in the next 15 minutes are left as they
are. Pasted tracking captions never get hashtags, as before.
**Needs:** ./deploy.sh and ./deploy-server.sh.
Files: `postiz/index.ts`, `postiz/recaption.ts` (+ test), `posting.ts`, `PostsView.tsx` (+ test),
`PostingEditor.tsx` (+ test), `CampaignApp.tsx`.

## Redo captions after changing a campaign's caption rules
**What:** captions already written - waiting, held for later, or scheduled in Postiz - can be written again with the
campaign's rules and hashtags as they are now. Two ways:
- **A whole campaign:** Campaigns, the campaign, Posting. Under the caption rules there is now "Redo the captions
  already made" with how many posts it reaches. It ticks itself when you change the rules or hashtags; tick it
  yourself if you changed them earlier (like the hashtag you just added), then Save posting.
- **One batch:** on the Posts screen each batch row has **Redo captions**.
Scheduled posts stay at their times: each is taken out of Postiz only after its new caption is written, then goes
back at the same time. Ones going out in the next 15 minutes keep their old caption. Pasted (tracking) captions and
captions you wrote for a New post are kept word for word - only the hashtags are added. Posts show "Rewriting the
caption…" while it happens; 100 posts take several minutes. If a caption can't be written (no Anthropic key, Claude
down) the post keeps its old one and says so.
**Needs:** ./deploy.sh and ./deploy-server.sh. No database change.
Files: `postiz/recaption.ts` (+ test), `postiz/index.ts` (`recaption`, `rewriteMarked`), `posting.ts`,
`PostingEditor.tsx` (+ test), `PostsView.tsx` (+ test), `CampaignApp.tsx`.

## Approve, post later
**What:** next to Approve on each post waiting for you there is now **Approve, post later**. It approves the caption
but sends nothing to Postiz: the post moves to a new **Ready to post** list, where Save video works as long as you
like. Tap **Post** there when you want it to go - at its time if that is still ahead, otherwise at the next free time
(or straight away). Ready posts don't count as "posts to approve" in notifications or in Approve all, and the caption
can still be changed. Taking a scheduled post back puts it under To approve again, not Ready.
**Needs:** a new column on the server (`ready_at`, migration `20261010120000_cutter_posts_ready.sql`) and both
deploys - ./deploy.sh and ./deploy-server.sh. Until the server is updated the button says so instead of failing
silently.
Files: `postiz/index.ts` (`ready` action), `posting.ts`, `PostsView.tsx` (+ test), migration.

## Posts: filter by campaign, batches folded into one row
**What:** the Posts screen got long - a batch of 25 a day for a week filled the whole page. Now:
- **Filter:** chips at the top - "All 180", "Polsia 150", "Inflow 30" - show one campaign at a time. The phone
  remembers the last one picked. It applies to every list on the screen (To approve, On the way, Failed, Scheduled,
  Posted), and "Approve all" then approves that campaign's only.
- **Batches folded:** each batch is one row - "Polsia · 25 videos", its days and when the next one goes. Tap it to
  open the posts inside, tap again to fold it. Single videos still show one by one.
- **Posted** shows the latest 10, with "Show all" for the rest. Scheduled and Posted show their count in the title.
Only ./deploy.sh is needed.
Files: `PostsView.tsx` (+ `postsView.test.tsx`), `postsList.ts` (+ test), `campaign.css`.

## Fix: Batch made twice on a double tap, and only 1 or 3 videos a day (now up to 25)
**What was wrong:** tapping "Make 6 videos" twice quickly could make the whole batch twice - the button stayed live,
and a second tap before the screen caught up planned the same days again. And "Videos a day" only offered as many as
the campaign had times: 1 for a campaign with one time of its own, 1-3 for a random one.
**Now:** the first tap locks the button at once; it reads "Making…", then "Making 3 of 6…" while that campaign's
batch is made, and can't be tapped again until it's done. Afterwards it names the days the next batch would cover
("Make 6 more videos - Wed Oct 14 to Fri Oct 16"), so a second batch is clearly a different one.
"Videos a day" is now a − / + counter from 1 to 25. A random campaign draws that many random times from its window,
different each day. A campaign on its own times keeps them and, when you want more videos than it has times, adds
random ones from the window, clear of yours. Times are half an hour apart when the window has room and closer when
you want more (25 in 10 AM - 10 PM is about 29 minutes apart), never under 10 minutes; a window too short for the
count says how many it fits, in amber. The hint under it lists today's times. Posts-a-day limits you set in Settings
still apply on top: posts over a limit are held for the next day with room.
Only ./deploy.sh is needed - the server already posts a batch video at the time it was made for.
Files: `BatchView.tsx` (+ `batchView.test.tsx`), `posting.ts` (`batchTimesOn`, + test).

## Random posting times in every campaign, and late videos at random until midnight
**What:** every campaign now posts at a different random time each day. A campaign with no times of its own used to
post each video the moment it was ready; now it posts 3 a day at random between 10 AM and 10 PM. Each campaign keeps
its own window: change it in Campaigns, the campaign, Posting (it opens on Random times). Campaigns where you set your
own times keep them until you switch them: Settings, Posting, "Random times for every campaign", Switch all. That
gives each of them random times, keeping any window it already had, and leaves its accounts alone.
A video that comes in late - say 10 PM, after the day's times have gone - now gets a random time between 20 minutes
after it arrived and midnight, at least 15 minutes from any other, instead of the evenly spaced spread. The same goes
for extra videos beyond the day's times. Batch videos are made ahead and keep taking each day's random times from
the window, as before.
**How:** `window.ts` has `DEFAULT_WINDOW` (10:00-22:00, 3 a day); the server's `timesFor` and the phone's
`placeTimesOn` fall back to it, so the phone shows the same times the server will use. `spreadDay` (`slots.ts`) now
draws each late video's time from its post id, so a video keeps its time when another late one arrives, and videos
already in Postiz never move.
**Needs deploying:** both - `./deploy.sh` for the phone and `./deploy-server.sh` for the late-video times and the
default window on the server.
Files: `window.ts`, `slots.ts` (+ tests), `index.ts`, `posting.ts` (+ test), `PostingEditor.tsx` (+ test),
`SettingsView.tsx`, `CampaignApp.tsx`, `NewPost.tsx`, `BatchView.tsx`.

## Fix: the tab bar drifting with the scroll (third try - the cause, not the symptom)
**What:** the bar - Videos, Batch, Campaigns, Pictures, Settings - still followed the scroll instead of staying on
the bottom of the phone. The earlier fixes worked around an iOS 26 bug (WebKit 301108) that only happens in a Home
Screen app whose status bar is see-through; this one removes what sets it off: the status bar (time, battery) is
now plain black instead of see-through. On this black app it looks the same. The page also no longer rubber-bands
past its top and bottom, which made the bar look like it was moving.
**If it still drifts after ./deploy.sh:** iOS can keep the old status bar setting from when the app was added to
the Home Screen - delete the Cutter icon and add it again from Safari (Share, Add to Home Screen). Nothing on the
phone is lost: videos and settings are kept by the site, not the icon.
**Checked:** builds; not on an iPhone - only your phone can show it.
Files: `campaign.html`, `index.html`, `campaign.css`.

## Fix: Stop N posts did nothing
**What was wrong:** pressing the red Stop button spun for a moment and then nothing changed - the posts stayed
scheduled. The posting function on the server is still the one from Oct 6 (./deploy-server.sh hasn't run since),
which doesn't know the new "stop these posts" request, so it refused it - and the picker showed that refusal under
the long list of posts, out of sight.
**Now:** with a server that hasn't been updated, the phone stops the posts itself, one by one, using the same Reject
the button on each post has always used (it takes a scheduled post out of Postiz). Three at a time, soonest first, so
the next one due is stopped first; the button counts "Stopping 23 of 73…". Any that won't stop stay ticked with the
reason, and pressing Stop again retries just those. Problems now show at the top of the picker. Once
./deploy-server.sh has run, the faster all-at-once stop is used instead, automatically. The campaign screen's "Stop
all posts" button falls back the same way.
Only ./deploy.sh is needed for this.
Files: `posting.ts` (`stopPostsNow`, + test), `StopPicker.tsx` (+ test), `CampaignApp.tsx`.

## New: select posts on the Posts screen and stop them in one go
**What:** the Posts screen has a **Select** button. It lists every post that can still be stopped (to approve, on
the way, scheduled), with a chip per campaign - "Inflow 64", "Vertus 12" - that ticks all of that campaign's posts in
one tap, and **All**. Tick or untick any post by hand, then **Stop N posts**. They stop at once and none of them goes
out; the ones in Postiz are taken out of it in the background over the next few minutes. Posts already out, failed,
or past their time aren't in the list.
**How it works:** a `stop-posts { ids }` action on the posting function - the same stop as "Stop all [campaign]
posts", for the ticked posts (your own only, up to 500 at a time).
**Needs deploying: run ./deploy-server.sh** (and ./deploy.sh for the screen).
Files: `StopPicker.tsx` (+ test), `PostsView.tsx`, `posting.ts`, `postiz/index.ts`, `index.css`, `campaign.css`.

## New: Highlight captions - the phrase at once, the word being said in yellow
**What:** a second caption style. Instead of one word at a time, the phrase (up to 4 words, on one or two lines)
is on screen together, white with the usual dark edge, and the word being said turns yellow with a small pop. It
keeps every timing of the one-word captions: the same lead, hold, words taken out and no captions under the hook.
**How to use it:** on a video's captions screen, under Top/Middle/Usual/Bottom: **One word / Highlight**. The
preview changes at once. Whichever you pick last is where new videos start; size and position work the same for
both. Edit again keeps the video's style.
**How it works:** `drawPhrase` in `captions.ts` lays the phrase out once (so nothing moves while it's up) and lights
the word `captionAt` picks; phrases are the review list's phrases, capped at 4 words to fit.
Files: `captions.ts` (+ test), `render.ts`, `reactionRender.ts`, `pipeline.ts`, `jobs.ts`, `store.ts`,
`CaptionReview.tsx`, `CampaignApp.tsx`. App only: `./deploy.sh`.

## New: stop all of one campaign's posts
**What:** for a finished campaign, one button stops every post of it that hasn't gone out yet - waiting for approval,
approved, or scheduled in Postiz. Scheduled ones are taken out of Postiz; all of them are marked rejected, the same
as tapping Reject on each. Only that campaign's posts: every other campaign keeps its schedule, and posts whose time
has already come are left alone.
**How to use it:** Campaigns, open the campaign, under Posting: **Stop all [campaign] posts**. It asks first, then
says how many it stopped. Deleting a campaign now also asks "Also stop every [campaign] post that hasn't gone out
yet?" - before, deleting it left its scheduled posts going out. Archiving in the planner does not stop anything;
do this first.
**How it works:** a `stop-campaign` action on the posting function, for your own posting profile only. It stops
every post in one go however many there are - a hundred is as quick as one - so nothing can go out after you press
it. Posts already in Postiz are then taken out of it in the background, 20 at a time; each shows "Stopped - taking
it out of Postiz" on the Posts screen until it's gone, and if the run is cut off the 5-minute scheduler finishes the
rest. One Postiz won't let go of says so after a few tries: "Couldn't take it out of Postiz - delete it there".
**Needs deploying: run ./deploy-server.sh** (and ./deploy.sh for the button).
Files: `supabase/functions/postiz/index.ts`, `posting.ts`, `CampaignsView.tsx`, `CampaignApp.tsx`.

## New: random posting times, so a campaign never posts the moment a video is ready
**What:** a campaign's Posting now has two choices under Your times: **My own times** (as before) or **Random times**
- "between 10 AM and 10 PM, 2 a day" (change all three). Each day gets its own random times inside that window, at
least 30 minutes apart, different every day and different from your other campaigns. A video takes the next free
one, exactly like your own times; more videos than that on a day spread out to midnight, as extra videos always
have. A campaign with neither now says so in red - on its Posting screen and on its row in Campaigns: "No times -
each video posts the moment it's ready".
**How to use it:** Campaigns, open the campaign, Posting, Postiz, Your times, tap Random times, set the window and
how many a day, Save posting. The Batch tab and New post use the same random times (Batch shows today's).
**How it works:** `supabase/functions/postiz/window.ts` turns a window into a day's times from the campaign and the
date, so the same day always gives the same times and a time is still a slot that holds one video. The server and
the phone both use that one file, so what the Batch tab shows is what the server does. Your own times always win
over a window; only one is saved.
**Needs deploying: run ./deploy-server.sh** - until then the server ignores the window and those campaigns still
post at once, so deploy before relying on it.
Files: `postiz/window.ts` (+ test), `postiz/slots.ts`, `postiz/batch.ts`, `postiz/index.ts`, `PostingEditor.tsx`
(+ test), `posting.ts`, `batch.ts`, `BatchView.tsx`, `NewPost.tsx`, `CampaignApp.tsx`, `CampaignsView.tsx`.

## New: the planner can see which Postiz channels a finished campaign still holds
**What:** when you archive a campaign in the planner, it now lists that campaign's Postiz accounts - connected or
disabled - with "Channels in use: N of 30", which other campaign still posts to the same account (keep those), and
how many posts are still due on them. You disable them in Postiz yourself (Postiz has no way for an app to switch a
channel off - the only call that touches one deletes it for good, with its scheduled posts), then press Check
again. Restoring a campaign shows the reverse, so you can switch them back on.
**How it works:** a new `channels` action on the posting function. Only the planner's own server function can call
it, proving itself with the Supabase project's service key (which already seals every Postiz key here, so it opens
nothing new); it reads Postiz's account list with your saved key and changes nothing there. No key leaves the server.
**Needs deploying: run ./deploy-server.sh** (the planner shows nothing for it until this is out).
Files: `supabase/functions/postiz/channels.ts` (+ test), `supabase/functions/postiz/index.ts`.

## Fix: adding a picture on the cuts screen, a way to the captions, and room to fix captions
**Cuts screen - adding a picture:** "+ Picture" opened its picker below the bottom edge of the phone, so pressing
it looked like nothing happened. The picker now opens right under the video, with "From my phone" and the
picture bank in view. If the playhead is on a part that is cut out, it says so straight away (move it onto a
kept part), instead of after you have chosen a photo and then dropping it.
**Cuts screen - to the captions:** a **Captions** button next to Done. It keeps your cut changes and pictures, the
same as Done, and opens that video's captions (asking first whether the hook gets captions, as the list does).
Opened from the captions screen, it goes back to them. The running time moved down next to the zoom buttons to
make room.
**Captions screen:** only the video stays held at the top now. The headline box, Top/Middle/Usual/Bottom,
Small/Normal/Large/Huge and "+ Add" moved under the list of captions, just above Approve: held at the top with the
video they filled the phone's screen, and the captions scrolled by behind them out of sight. On a phone-sized
screen 4-5 captions now show at once (none did before); changing position or size from down there still shows
on the video at the top.
**Checked:** in a phone-sized Chromium - the picker and the "move the playhead" note opening fully in view; a bank
picture and a phone photo added (on the video, on the timeline, in the list); Captions handing back the cuts and
both pictures; the captions screen with 4-5 phrases in view and the look controls working from the bottom.
Files: `CutsEditor.tsx`, `CaptionReview.tsx`, `CampaignApp.tsx`, `campaign.css`.

## Fix: black strip under the tab bar (undoes the change below)
**What:** the "frame the size of the screen" from the last update left a dead black strip at the bottom of the
iPhone, with the bar - Videos, Batch, Campaigns, Pictures, Settings - a block up from where it belongs. It is back
to how it was: fixed to the bottom of the screen, the page scrolling under it.
**Why the bar misbehaved at all:** on iOS 26 an app added to the Home Screen is told the screen is a status bar's
height shorter than it is (a WebKit bug, 301108, set off by this app's see-through status bar). A frame sized to
"the screen" stops that much short - the black strip. A short screen (Batch, Pictures, a short Videos list) ends
that much short too, and the bar sits on its end instead of the bottom of the phone and moves as you scroll - the
"stays with me, doesn't stay all the way down" from before. The one size iOS gets right there is the "large
viewport" (`lvh`), so in the Home Screen app the page is now always at least that tall, and the bar should sit
on the bottom on every screen. In a Safari tab nothing changes.
**Checked:** in a phone-sized Chromium the bar is at the very bottom on short and long screens and while
scrolled, and the new rule is read by the browser. Not on an iPhone: whether the bar now sits on the bottom of a
short screen in the Home Screen app needs your phone.
Files: `CampaignApp.tsx`, `TabBar.tsx`, `campaign.css`.

## Deploying no longer needs Supabase (no more keychain box)
**What:** `./deploy.sh` now only ships the app: it gets the latest code and puts it on Netlify. It no longer
runs the Supabase command, which is what asked for a "keychain" password on the Mac - and since the script
stopped there, nothing after it was going live either.
**Use it:** `cd /Users/ziadissa/Projects/silence-cutter && git pull && ./deploy.sh`, then reload the cutter on
the phone. Netlify may ask you to log in once in the browser.
**The server:** the two server functions (posting, and the shared login) rarely change. When an update does
change them, `./deploy.sh` ends with "Run: ./deploy-server.sh". That one still uses Supabase: if the Mac asks
for a keychain password, it is your Mac's own login password - type it and press "Always Allow". The planner
bridge setting it used to set every time is already set and stays set.
**Now:** nothing on the server has changed since the last deploy (Oct 6), so `./deploy.sh` is all that is
needed today.
Files: `deploy.sh`, `deploy-server.sh` (new), `.gitignore`, `AGENTS.md`.

## Fix: the tab bar rode up the screen when scrolling
**What:** On an iPhone, scrolling down a long screen (Settings, the Videos list) made the bar along the bottom -
Videos, Batch, Campaigns, Pictures, Settings - move with the scroll instead of staying at the very bottom.
**Why:** the bar was fixed to the bottom of a page that scrolls, and Safari moves that page's own viewport as it
scrolls (its toolbars, the bounce), taking the bar with it.
**Fix:** the screens with the bar are now a frame the size of the screen that never moves: the screen scrolls
inside it and the bar is its bottom row, so there is nothing for the bar to move with. Scrolling past the end
bounces the list, not the whole screen. The last line of every screen still clears the bar. Opening something
full-screen (checking captions, an editor, posting setup) and coming back leaves the list where it was; switching
tabs starts the new tab at its top, as before. The full-screen views scroll as they always have.
**Checked:** in a phone-sized Chromium, Settings (2,647 px tall) scrolled to the bottom with the bar staying at
exactly the bottom of the screen, and the list kept its place across posting setup. Not yet on an iPhone.
Files: `CampaignApp.tsx`, `TabBar.tsx`, `campaign.css`.

## Fix: pictures and the logo came up late after the word
**What:** Say "Hershey's" and its picture came up a good part of a second later, while the caption was already
on the word. Pictures (the angle's and the bank's) and the logo now come up the moment the word is said - a
touch before it, in fact, so they are fully on screen as it lands.
**Why:** the captions are timed by the letter model, which places each word within a frame or two of your voice,
but the pictures were still timed from the speech model's rough times - about 0.2 s late on average and wandering
0.2 s either way, worst in the middle of a sentence, where nothing pulls a word back onto your voice. On top of
that, a picture fades in over its first 0.12 s, so it was seen later still.
**Fix:** everything that comes up on a word - pictures, bank pictures, the logo, sounds and the brand-hit zoom -
is timed from the same exact words as the captions. Pictures and the logo start 0.1 s before the word; sounds and
the zoom land on the word itself. A picture you put on by hand stays exactly where you put it.
**Note:** a video already read keeps its words, and those already have the exact times if captions were on - so
making it again (or Edit again) is enough; it does not need adding fresh. If the letter model could not run, the
pictures use the same timing as the captions did.
Files: `moments.ts` (new), `moments.test.ts`, `pipeline.ts`.

## Change the headline when you edit a video again
**What:** The screen you land on after "Edit again" (the captions screen, with the Cuts button) now has a
**Headline** box under the video, beside the caption position and size. Change the words there and make the video
again; the new headline is on the new video and replaces the old post (if it hasn't gone out).
**Before:** the headline could only be changed in the video's list row, which you had to open and find. Batch
videos already had a headline box in their own Edit screen.
**How:** the box is the same headline the list row edits (`setHeadline`/`saveHeadline`), saved when you leave it.
Files: `CaptionReview.tsx`, `CampaignApp.tsx`.

## Fix: cutting "um"s could take a quietly said word out with it
**What:** With "Also cut "um"s and stumbles" on, an "um" cut checks the sound it is about to remove and
refuses when there is more in it than an "um" could make - that is what stops a mistimed "um" taking a real
word with it. But it judged "sound" by the slider's fixed number (-35 dB), while the pauses have long been
found with a line measured on each take, because quieter words sit at -35 to -39 dB. In a quiet take a
quiet word looked like silence to the "um" check, so a word the speech model ran into the "um" was cut with
it (a test reproduces it: "so um this works" lost "this").
**Fix:** the "um" and stumble checks now use the take's own line. It is never above the slider's number, so
the check can only get stricter: an "um" is left in rather than a word taken out. Nothing else changes.
**Not changed:** the plain cutter, which has the same check, is left exactly as it is (it is kept unchanged
on purpose); say if it should get this too.
Files: `plan.ts` (`fromHeard`), `plan.test.ts`.

## Fix: a setup change could miss the other phone; the word-timing step starts more reliably; a clearer message for clips with no talking
**What:**
- **Sync between the two phones.** A change to a campaign, angle or bank picture is stamped with the time the
  server handled it, not the moment it was saved. One saved while the other phone was reading could land just
  behind where that phone had read to, and never reach it (until it was edited again). Each sync now looks
  back two minutes; taking a change twice is harmless, since only a newer change is ever kept.
- **Word timing ("letter model") running out of memory as it starts.** It started the instant the speech
  model's worker ended, before the phone had taken that memory back ("no available backend found ... Out of
  memory", on both phones). It now waits a moment first, and has one more go if it still can't start for
  memory.
- **"The whole video looks silent. Try recording somewhere quieter."** shown for 33 clips in a minute on
  Oct 2 - clips with no talking in them. The advice was backwards. It now says no talking could be heard,
  that a clip with no talking goes in Batch, and to record closer to the phone if you do talk in it.
Files: `cloud.ts` (`pullFrom`, `readTo`), `cloudPull.test.ts`, `plan.ts`.

## Fix: the plain cutter no longer loses a whole batch when the phone is short of memory, and picks up after the decoder gives up
**What:** Three failures from the app's own error log:
- **Twelve videos failed in six seconds.** On the plain cutter (this morning, 08:05), the speech model
  could not get the memory it needs to start ("Out of memory"), and every video in line after it failed the
  same way within a second - and was dropped from the list. Now a video whose speech model can't start is
  still cut (pauses only) and says what it went without: "The phone had no memory left for the speech model,
  so only the pauses were cut - "um"s were left in. Close other apps, reload this page and add it again to
  try with it."
- **"Decoder failure" on long videos.** The plain cutter failed outright when the phone's video decoder gave
  up partway through a long take (90-335 MB, Oct 1 and today). It now picks up from the last frame written,
  up to four times (waiting first if the app was in the background) - what the campaign videos already do
  ("Decoder gave up 1 time(s) mid-video; carried on from the last frame and finished").
- **Joining recordings failed** on a phone whose encoder would not take the very high quality used for the
  joined file ("This specific encoder configuration ... is not supported"). It now steps down to the quality
  every other video is made at.
**Note:** Safari's "Can't find variable: EmptyRanges" error in the log comes from inside Safari's own video
code at the moment one of its encoders or decoders fails; the app only reports it.
Files: `App.tsx`, `media/silenceCut.ts`, `media/recovery.ts` (shared with `campaign/clipParts.ts`),
`campaign/joinRender.ts`.

## Fix: captions on the wrong word because the word-timing step kept failing on phones
**What:** Captions are timed by a second, small model that finds each word's exact moment (the "letter
model"). On phones it kept giving up: the app's error log has it running out of memory or going quiet for
over a minute 7 times since Sept 28, on both phones that use the cutter, 3 of them since Oct 5 (one this
morning, on the newest version). Every time it gave up, that video's captions fell back to the speech
model's rough times: words come up about 0.2 s off and the last word before a pause can be lost, so on fast
talk the word on screen is often not the word being said.
**Why:** it listened to a whole listening window at once - up to 25 s of sound. The memory it needs, and the
time before it says anything, grow with that length; 25 s was too much for an iPhone.
**Fix:** it now hears each window in pieces of at most 8 s, always cut in the middle of a pause (never in a
word), and reports in after each piece and once it has loaded. The letters it hears are joined back up and
the words are laid along the whole window at once, exactly as before - tested to give the same times as
hearing the window whole.
**Not a setting:** no setting changed the words. The caption text stored with every video posted since
Sept 28 (both posting accounts) is as accurate as on day one. The one setting that did hurt was "Also cut
sounds that aren't speech" (on by default from Oct 3 until the Oct 6 02:13 update); it is off now.
**Reaction videos:** their captions come from the product clip's sound, not the face clip. If the product
clip is a screen recording with music or quiet narration, the words heard from it can be wrong - check them
in the caption check, or make that video without captions.
**To test:** update the app (tap the update banner), then add videos fresh - a video already read keeps the
times it was read with.
Files: `align.ts` (`pieceCuts`, `joinPieces`, `placeWordsAt`), `align.worker.ts`, `plan.ts`, `align.test.ts`.

## Checked: cuts and captions match the cutter before noise cutting; a portrait clip is never left uncut by mistake
**What was checked:** the whole path from reading a video to the cut and the captions, against the
version just before noise cutting existed. With noise cutting off (the default) the pause finding, the
"um"/stumble cuts, the word timing and the caption words run the very same code as before - the only
additions are the loudness picture under the Cuts timeline and the caption size, which don't change what is
cut or heard. Nothing else in that path changed.
**New tests** (`plan.test.ts`): a made-up talking video - room hiss, words fading in and out, short breaths
inside sentences, real pauses between them - with the speech model's words timed the way it really times
them (a bit early or late, each word's end stretched over the pause after it). They check every pause is
cut, every word is kept whole (a quiet one too), the breaths inside a sentence stay, and the caption words
are exactly what was said with nothing added. Run against the noise-cutting version that made the cuts
worse, they fail exactly the way you saw it ("pause left 0.90 s"); now they pass.
**Fix (noise cutting, when you turn it on):** a cough or bump in a pause was never cut, for the same reason
the pauses came back - the speech model's stretched word ends made the cough look like part of a word. A
word now counts only where it starts, so the cough is cut (and listed).
**Fix (wide clips):** "Only make 9:16 - don't cut" leaves every pause in, so it is now only asked about
clips that really are wide: landscape, square or 3:4 (Meta glasses). A clip filmed on a phone held upright
- 9:16, or a taller phone screen like 9:19.5 - is never asked and always cut (it is still cropped to exact
9:16). A video you did choose "only make 9:16" for now says "not cut, only made 9:16" on its row.
**To test:** a video already read keeps the cuts and captions it was read with. Add videos fresh.
Files: `plan.ts` (`fromHeard`, `plainKeep`, `noiseCandidates` - the same steps, now testable),
`plan.test.ts`, `noiseCuts.ts` (`loneSounds`), `framing916.ts` (`isUpright`), `filming.ts`, `JobRow.tsx`.

## Fix: cuts and captions are back to how they were (noise cutting is now off by default)
**What:** After the noise-cutting update, talking videos cut worse than before and the caption words got
worse too. Noise cutting is now **off by default**: cuts and captions run exactly the code they ran before it
existed (nothing else in the cutting or caption-hearing code changed). You can still turn it on in Setup
("Also cut sounds that aren't speech").
**Why it hurt:** the noise step re-listened to stray sounds with the speech model, and whatever that second
listen "heard" was added to the caption words - models make words up from noise ("you", "thank you") - at
the wrong times. It also protected words by their stretched timings, which put pauses back (fixed earlier).
**Fix:** off by default; and when on, the second listen only decides whether a stretch stays - it never adds
words to the captions.
**Note:** if you had switched it on yourself before, it stays on. A video already read keeps its old cuts and
captions: add it again.
Files: `noiseSetting.ts`, `plan.ts`, `SettingsView.tsx`.

## Fix: pauses were not being cut in talking videos (the Cuts view looked uncut)
**What:** In a talking video, the Cuts view showed most pauses still in - the cuts were far shorter than the
cutter used to make, or missing.
**Why:** The noise step I added protects every word the speech model heard, by its start and end times. The model
stretches a word's end across the pause after it, often right up to the next word, so the "protected" span covered
the whole pause and the pause was put back.
**Fix:** A word is now judged by its start: it counts as cut only when most of its first half second was cut, and
only that half second is brought back. A long tail over a pause is ignored, so pauses are cut as before. A quiet word
that really was cut inside a silence is still protected.
**Note:** A video that was already read keeps the cuts it was read with. Add it again (or use Edit again) to get the
new cuts.
Files: `noiseCuts.ts` (`protectWords`), `noiseCuts.test.ts`.

## Usernames, not just names, on your Postiz accounts
**What:** Accounts are listed by their username first - "@kari.ugc · TikTok (Kari)" -
wherever you pick or see them (campaign posting setup, daily limits, Posts, late-account
catch-up), so accounts that share a name can be told apart. With no username it falls back
to "Kari · TikTok".
**How:** Postiz already sends each account's username (`profile`); the app was only showing
the name. `accountLabel` now leads with it, and new posts keep it with their accounts (older
posts show the name as before).
**Note:** The username comes from Postiz's own account list. If one account shows no
username there, it shows its name.
**Needs deploying:** the `postiz` function (so posts keep the username).
Files: `posting.ts` (`accountLabel`, `handleOf`), `postiz/index.ts`, `postiz/limits.ts`.

## Add music after the video is finished (Posts screen)
**What:** On a post waiting in Posts (waiting for approval, approved, or scheduled for later)
you can add music to the finished video.
**Use it:** Posts, the post, "Add music": pick a track (an angle's, one from the batch bank,
or "From my phone"), Normal or Quieter, "Add music". It takes seconds. The new version is
sent and the old post is taken back. The caption, title and per-platform captions you
already had come with it, and a batch video keeps its day and time.
**How:** `addMusic.ts` copies the video's encoded picture across untouched (no re-render, no
quality loss) and only redoes the sound: the video's own sound with the track mixed under
it exactly as music goes under a voice when a video is made (set under the voice, dipping
while you talk, fading in and out, looping if short, through the limiter). The video comes
from this phone's copy, or Postiz's if the phone has let go of it. The post is replaced the
same way Edit again does it (new key `id~2`, old one rejected after the new one is safely
queued).
**Limits:** Music goes on top of whatever sound the video already has; to swap a track, use
Edit again. A post that already went out can't be changed. The new version takes the next
free posting time rather than the exact time the old one had (a batch video keeps its slot).
**Needs deploying:** the `postiz` function (the new version carries the caption over).
Files: `addMusic.ts`, `musicAfter.ts`, `MusicAfter.tsx`, `PostsView.tsx`, `postiz/repost.ts`.

## Caption size
**What:** Captions can be made smaller or bigger, as well as moved.
**Use it:** In the caption check, under the Top / Middle / Usual / Bottom row: Small,
Normal, Large, Huge. The preview changes at once. Settings, Captions sets where new videos
start. Normal is what captions have always been; the others are 0.75x, 1.25x and 1.55x.
A long word still shrinks to fit the screen.
**How:** `captions.ts` `CAPTION_SIZES`, saved per video (`day.captionSize`), used by talking
and reaction videos.

## Put a picture on the video at a moment you pick
**What:** In the cuts editor you can add a picture that comes up at a time you choose, from
the picture bank or from your phone.
**Use it:** Open the video's cuts (Edit cuts, or Cuts from the caption check). Scroll the
timeline so the playhead is where the picture should come up (on a kept part), tap
"+ Picture", then "From my phone" or tap one from the bank. It appears on the timeline as a
small picture bar and on the video preview while the playhead is over it. Under "Pictures on
this video" set how long (1-8 s), where (top, corners, middle) and how big, tap one to jump
to it, or Remove. It starts with the angle's picture-bank spot, size and length.
**How:** A picture put on by hand is another picture cue for the render, shown at the
moment you picked instead of when a word is said, so it gets the same spots and spring-in
as the angle's pictures. Phone pictures are kept with that video for the 2-hour edit window
(then go with it); bank pictures are the bank's own. If a picture's image can't be found when
the video is made, it is left off and you are told. Edit again keeps your pictures.
**Limits:** Talking videos (the ones with a cuts editor). A moment that ends up in a part
you later cut out comes up at the start of the next kept part.
Files: `manualPictures.ts` (+ test), `CutsEditor.tsx`, `pipeline.ts`, `store.ts`.

## Re-check captions with Claude (optional, costs credits) + only review what's flagged
**What:** A button in the caption check: "Use Claude to re-check captions · costs credits ·
about N¢". It fixes words the phone's small speech model misheard (brand and product names
above all) using the campaign's own names, and nothing else. Off unless you tap it, so use
it when you're rushed. Needs posting set up (it uses your Anthropic key).
**Cost:** The estimate before you tap is from the length of the captions (a normal video is
a few cents). After it runs it says what it actually cost, from the tokens the API reported
(Claude Opus 5 at $5 in / $25 out per million tokens, checked 2026-09-25).
**Safe:** Claude must return the same number of phrases in order, and a fix is only taken
if it stays close to what was heard (a spelling fix, not a rewrite; at most one word more or
fewer). Anything else keeps the original phrase. Fixed phrases are highlighted green and
there is an Undo.
**Only review what's flagged:** "Only show the N to check" hides the rest. A phrase is
flagged when Claude changed it, when a word nearly matches a campaign name (like "pump fund"
for Pump.fun, or a name split in two), or when it sits next to a sound the cutter cut or was
unsure about. Flagged ones have an amber edge.
**Needs deploying:** the `postiz` function (new action `recheck-captions`).
Files: `postiz/recheck.ts` (+ test), `captionFlags.ts` (+ test), `CaptionReview.tsx`.

## Cut noises, never words (with a checker) + a brighter cuts editor
**What:** The cutter now also cuts sounds with no speech in them (cough, bump, room
noise), and tells you about anything it cut that could have been a word.
**Safety, in order:** (1) any word the speech model heard is brought back whole with a
little room either side, so a heard word is never cut (except the "um"s and stumbles you
chose to cut). (2) A sound with no word in it is listened to a second time on its own; if
a word turns up, it stays and the word joins the captions. (3) Whatever is still cut that
could have been a word is listed with its exact time, length and loudness. A long sound
with no words (over 2.5 s) is never cut, only pointed out. If almost everything looks
like noise, nothing is cut and it says so. If the second listen fails, nothing is cut.
**Use it:** Settings, Noises (on by default; every video is listened to, so it takes a
little longer). On a video row: "N sounds to check" and a "Check cuts" button. In the cuts
editor, "Check these" lists each sound with Listen / Put it back / Cut it; short clicks are
under "Short noises cut". Each is also marked on the timeline with an amber ? box.
**Cuts editor:** kept parts are green, cut-out time is red-striped, the sound's waveform
is drawn across, amber marks flag what to check, and there is a legend. Bigger parts.
**How:** `noiseCuts.ts` (pure, tested), `plan.ts`, `CutsEditor.tsx`. Videos made with
captions off also keep what was heard, so Edit again works for them.
**Limit:** "Never cuts a word" means a word the model heard; a word it missed twice and
that sits alone with silence on both sides can still be cut - that is what the list is for.

## Fix: "Cannot access 'nr' before initialization" crash
The Videos list crashed the whole page when it had a video row. Cause: the per-video
pictures list (added with "leave one picture out") was called while the page was being
drawn, but defined further down in the same component. Now declared as a function so it
exists when the list draws. Videos waiting come back on reload, as the error says.

## Wide clips: cut them, or only make them 9:16
**What:** When you drop in a video that is not 9:16, the cutter asks: "Cut them and make
9:16", or "Only make 9:16 - don't cut" (every moment stays in). Videos that are already
9:16 are never asked about and are always cut.
**Use it:** Drop videos in as usual. If any are not 9:16, a screen lists them and asks once
for the whole drop. "Don't add them" skips the wide ones (any 9:16 ones in the same drop
are still added and cut).
**How:** `filming.ts` reads the picture size (rotation applied) and sets `vertical`
(`framing916.is916`). A clip whose size can't be read is treated as 9:16: no question, cut.
"Don't cut" sets `noCut` on the video; `plan.ts` `keepWhole` keeps the whole recording
(words are still heard for captions and the logo) and the render makes it 9:16 even when
Settings, Wide clips is Off. Headline, captions and effects still go on; only the cutting is skipped.
Files: `WideAsk.tsx`, `CampaignApp.tsx` (`commitAdd`), `plan.ts`, `pipeline.ts`, `render.ts`.

## Edit again for batch videos
**What:** A batch video can be fixed after it was made: its headline and its music track.
**Use it:** Posts, the video, "Edit again · ... left", change the headline or pick another
track (or none), "Make it again". The old post is replaced if it hasn't gone out; if it
already posted, the edit goes out as a new post and says so.
**How:** The batch video's footage is the bank's and is kept while a job row names it, so the
(small) row is kept for the 2-hour window (`markMade`) instead of being forgotten, and the
bank sweep leaves the footage alone until it expires. `store.peekMadeBatch` /
`reopenBatchJob`, `BatchEdit.tsx`, `CampaignApp.makeBatchAgain`. Same replace-the-post path
as talking videos (`id~2`, `retireOld`).
**Not covered:** swapping which reaction or product clip it uses (that is a different
video).

## Reaction and montage videos get default effects and caption position
**What:** The default effects (Settings) and the caption position now apply to batch
videos too. Reaction: a slow push-in as it opens and a punch at the switch to the product.
Montage: a punch at each clip change. Captions on a reaction's product clip sit where you
chose.
**How:** `effects.ts` `zoomPlace` zooms a cover-filled clip and keeps the canvas covered;
`reactionRender.ts` / `montageRender.ts` plan one move per stretch with the same
`planMotion` the talking videos use, seeded per video. The logo/picture spring-in and
the brand punch do not apply (those renderers have no logo or brand words).
**Note:** There is no per-video "No effects" for batch videos yet (their rows are not
shown); turn the default off in Settings to stop them.

## Reminder to repost (replaces the earlier "repost it again")
**What:** Postiz cannot press the platform's own Repost button on TikTok or Instagram (its
auto-repost is for X only), so the app reminds you instead. Campaign, Posting, Repost:
"Remind me to repost it" after 3 / 7 / 14 / 30 days. When the time comes you get a
notification with the post's link, and the post shows "Time to repost" for 3 days.
**How:** `postiz/index.ts` `remindReposts` (runs on the 5-minute tick, told once per post).
The earlier re-upload repost is gone.

## Auto-repost, and a caption per platform
**Repost:** replaced - see "Reminder to repost" above. (It first re-uploaded the video as a new post; that was not what was wanted.)
**Caption per platform:** On a waiting post with more than one account, "A different
caption for one platform" lets you write one for just that account; accounts left blank
use the main caption. Saved on the post (`captions`), used when it is sent to Postiz,
including accounts linked late.
**Needs deploying:** the `postiz` function (`npx supabase functions deploy postiz
--project-ref uykuoibqdxmpbbrsmyad`). Database columns were applied 2 Oct.
Files: `postiz/repost.ts` (+ test), `postiz/index.ts`, `PostingEditor.tsx`, `PostsView.tsx`.

## Move the captions (top / middle / bottom)
**What:** Captions no longer have to sit where your face is.
**Use it:** In the caption check (the editor), under the video: Top, Middle, Usual or
Bottom. The preview moves at once and the video is made with that position. Settings,
Captions sets where new videos start (Usual = where they have always been).
**How:** `captions.ts` `CAPTION_POSITIONS` (caption centre at 20%, 50%, 63%, 80% of the
height); the choice is saved on that video (`day.captionPosition`) and passed through
`make` to the render. Files: `captions.ts`, `CaptionReview.tsx`, `render.ts`, `pipeline.ts`.
**Limit:** Talking videos. Reaction videos still use the usual place.

## Leave one picture out of one video
**What:** A photo that popped up on a word you said in passing can be dropped from
that video only.
**Use it:** Open the video's row (before approving, or after Edit again) → "Pictures in
this video" lists each picture that will appear, with a tick. Untick to leave it out,
then approve (or re-make).
**How:** `skipPictures.ts` lists the pictures whose words were heard, using the same
matching as the render. The unticked ids are saved on the video (`day.skipPictures`) and
filtered out in `videoLook`. Files: `skipPictures.ts`, `look.ts`, `JobRow.tsx`.

## Proposed: planner bridge (design only)
`docs/PLANNER_BRIDGE_PROPOSAL.md` - how a cutter "posted" post would auto-tick the
planner without exposing your cutter data to other planner users. Needs your OK.

## Music library: names and a player
**What:** Every track in the batch bank has a ▶/■ button and a name you can change;
every made talking video says which track is under it.
**Use it:** Batch tab → Music: tap ▶ to hear it, tap the name to rename (Enter
saves). Made videos list "music: <name>" in their row.
**How:** `TrackPlayer.tsx` plays the stored file through an `Audio` element (object
URL freed on leave). Rename changes only the label in the bank row, not the file.
`CampaignResult.music` carries the name. Per-video track choice already existed
(row → Music) and Edit again re-renders with a new one.
**Not yet:** a swap-music-for-the-whole-batch button; a track in the
angle editor still shows its filename as before.

## Proposed, not applied: repost + per-platform captions columns
`supabase/proposed/20261002120000_cutter_posts_repost_captions.sql` adds four
nullable columns to `cutter_posts` (`repost_of`, `repost_at`, `reposted_at`,
`captions`). Waiting for the owner's OK; nothing in the app depends on it yet.

## Default effects preset
**What:** One setting that gives every talking video punch-ins, hook push and
spring-in logo, so you don't set effects angle by angle.
**Use it:** Settings → Default effects: Off (as shipped) / Subtle / Strong, or mix
the four controls yourself. Per video: open its row (before approving) →
Effects → "No effects".
**How:** Stored on the phone (`cutter-default-effects`). `videoLook` uses the
angle's own effects if it has any on, otherwise the default, so nothing already
set up changes. Per-video off is `day.noEffects`. Files: `defaultEffects.ts`,
`look.ts`, `pipeline.ts`, `JobRow.tsx`, `SettingsView.tsx`.
**Limit:** Reaction/montage (batch) renderers have no zoom effects at all today
(their code says "effects are not used"), so the default only affects talking
videos. Adding zooms to those is a separate piece of work.

## Edit again (2-hour window)
**What:** After a talking video is made, you can reopen it from Posts and fix
captions, cuts or music without redoing everything.
**Use it:** Posts → the video → "Edit again · 1h 40m left". Fix it, Approve.
**How:** The recording, listen results and edits are kept 2 hours (`madeAt`,
`EDIT_WINDOW_MS`), then deleted. Re-making sends a new post (`id~2`) and rejects
the old one first (also pulls it from Postiz if scheduled). Already posted → the
edit goes out as a new post, and says so.
**Not yet:** reaction/montage/batch/joined videos; excluding one picture.
Files: `store.ts`, `CampaignApp.tsx`, `PostsView.tsx`.

## Wide clips become 9:16 (Meta glasses)
**What:** Landscape (or 3:4) clips are turned into 9:16 automatically.
**Use it:** Settings → Wide clips: Fill (crop, default) / Fit (whole picture over
a blurred copy) / Off. Clips already 9:16 are never touched.
**How:** Size read from the container's display size (rotation applied), 1%
tolerance. Blur is a downscale/upscale (no canvas filter, which some Safari lack).
Fill outputs the biggest 9:16 crop, no upscaling. Files: `framing916.ts`, `render.ts`.

## Outlined headlines
**What:** Headlines default to outline style; outline colour and width are settable.
**How:** `look.ts` Headline.outlineColor/outlineWidth, drawn by `overlay.ts`.

## Pause and daily limits
**What:** Pause a platform or account, or cap posts per day; nothing is lost.
**Use it:** Settings → Posting limits.
**How:** Server `limits.ts`: paused/over-cap posts are marked held (`paused`/`cap`) and
released by the 5-minute tick when free. Files: `postiz/limits.ts`, `PostingLimits.tsx`.

## Account linked later gets existing videos
**What:** Linking a new account attaches it to videos already waiting/scheduled.
**Use it:** Checkbox when saving posting setup (on by default; untick to skip).
**How:** `attach.ts` decides per post: has all / add / add to scheduled / too late /
busy / not open.

## No more duplicate uploads
**What:** The same recording is never kept or posted twice.
**How:** Content fingerprint per file (`fingerprint.ts`); hand posts use a
deterministic key `post-<fp>-<campaign>-<day>`; picking the same file again shows
a "skipped" notice.

## Locked down
**What:** Login first; only the existing login (and a backup admin) get in.
**How:** `LoginGate`, own HMAC token login in the `cutter` edge function, 5 wrong
tries → 30-minute lock, `cutter_*` tables closed to anon/authenticated.
Admin password is the `CUTTER_ADMIN_PASSWORD` secret (not set yet).
