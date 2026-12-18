# ARCHITECTURE

Map of the repo. Keep it current: any change that adds, moves or removes a
file, table, secret, route or pipeline stage updates this file and `AGENTS.md`.

## What it is

A phone-first PWA that cuts the silences and "um"s out of raw talking-head
video, brands it for a campaign (headline, logo, sounds, captions, effects),
and posts the finished videos to TikTok / Instagram / YouTube / Facebook
through **Postiz**, on each campaign's own posting times. **All video work
happens in the browser, on the phone** (WebCodecs via `mediabunny`); videos
never go to a server except as the finished file on its way to Postiz. There is
no ffmpeg and no ffprobe anywhere in the app. The one exception, OK'd by the
owner: **the engine** (`engine/`, Python + ffmpeg on Railway) - Ilyan's Le
plateau making big batches on a server. The phone sends it the campaign's bank
for that (Batch, layout On the engine); see "The engine" below. And **the Cutter
server** (`server/`, his own Railway): this same app, headless in Chrome, making
every batch day and night once it is connected - the phone sends it the banks;
see "The Cutter server" below.

## Stack

Vite 8 + React 19 + TypeScript 6, `vite-plugin-pwa` (prompt-to-update, not
auto-update: a reload mid-render loses video), Dexie 4 (IndexedDB), `mediabunny`
(demux/decode/encode/mux), `@huggingface/transformers` (whisper-tiny.en speech
model, in a worker), `@mediapipe/tasks-vision` (green screen cut-outs; model in `public/models`,
engine from jsdelivr), Vitest + jsdom, oxlint. Netlify hosts the static build
(`netlify.toml`: `npm run build` -> `dist`). Backend: two **Supabase Edge
Functions** (Deno) plus Postgres tables, in project `uykuoibqdxmpbbrsmyad`,
which is **shared with the planner app** (`ugc-planner` repo: its `public.*`
tables use Supabase Auth; this app's `cutter_*` tables do not).

## Two pages (separate on purpose, only one runs at a time)

| Page | Entry | What |
|---|---|---|
| `/campaign.html` | `src/campaign/main.tsx` -> `LoginGate` -> `CampaignApp` | the real app: Videos, Posts, Batch, Campaigns, Pictures, Settings |
| `/` | `src/main.tsx` -> `App.tsx` | the plain "Cut only" tool; redirects to campaign.html unless signed in (`opening.ts`); its code is only loaded once the page is staying |

`ModeNav.tsx` switches between them; leaving a page stops its work, so it asks
first when something would be lost.

## Security model (read before touching login or the functions)

- **Login-first.** `src/campaign/LoginGate.tsx` renders only `SignIn` until
  there is a session (`cloud.ts` `currentSession()`); it returns the moment the
  session ends (`SESSION_EVENT`). Offline use is unaffected once signed in.
  The gate is the front door, **the lock is the server**.
- **The owner's login** (name + password, the oldest `cutter_spaces` row) and
  the logins he makes with a **one-time sign-in link** (2026-10-29): Settings,
  People (`People.tsx`, shown to the owner only) -> cutter `invite` { name }
  makes a space `status = invited` with an unknown password and the SHA-256 of a
  random 256-bit code, good 48 h (`invite.ts`); the link `?invite=<code>` opens
  `AcceptInvite.tsx` (LoginGate, signed-out phones only) -> `accept-invite`
  { code, password } turns it `active` with that password and clears the code in
  the same update (one use). Nothing else creates a login; `create` is ignored.
  An invited or paused space can't sign in or use a token (`isActive`, in both
  functions). Such a login is tied to its phones (`cutter_devices`, 2026-10-30):
  every sign-in sends the phone's id (`cloud.thisDevice`), the token carries it
  (`d`), both functions refuse a token whose phone is unknown or removed, at most
  `MAX_DEVICES` (3: a phone's Safari and its Home Screen app count apart) at once,
  and the owner gets a push for each new phone and each one refused
  (`notifyOwner`). People shows the phones with Remove (`remove-device`) and the
  login with Pause (`pause`). The owner's own login is not tied. Each login is its own space: campaigns, bank, posting profiles,
  posts - and its own music bank (`song@<space>:` rows; the owner's stay
  `song:`). Unknown name, wrong password and wrong admin password all answer
  `Wrong login or password.`; 5 wrong passwords lock 30 min.
- **The CUTTER bot** (his ask and OK, 2026-12-13): a third function, `bot`
  (`supabase/functions/bot`), an MCP server his Grok bot connects to as a custom
  connector at `.../functions/v1/bot/<key>`. The key is 256 random bits made by
  cutter `bot-link` for the **owner's login only** (Settings, CUTTER bot,
  `BotCard.tsx`), shown once; `cutter_config` `bot-link` keeps only its SHA-256
  and the space. A new link replaces the old; `bot-off` deletes the row and the
  link stops at once. Its tools only list campaigns and pictures, make a campaign
  (as the phone makes one) or change its brand words and logo, and add or
  rename campaign pictures (written as a phone would: `cutter_items` kind `bank`,
  file `<space>/<sha256>`); it cannot delete, post, touch batches or read a video.
  It fetches only public https addresses (`tools.fetchable`) and only picture
  bytes (`pictureType`, no SVG), at most 20 MB. A wrong key answers 404.
- **Admin backup:** name `admin`, password = Edge Function secret
  `CUTTER_ADMIN_PASSWORD` (>= 12 chars; unset = no admin). Opens the same space
  (the oldest `cutter_spaces` row). Own failure counter in `cutter_config`.
- All `cutter_*` tables have RLS on with **no policies**, and (since 2026-10-02)
  `anon`/`authenticated` have **no table privileges** on them. Only the service
  role (the Edge Functions) can read or write. The `cutter-files` and
  `postiz-outbox` storage buckets are private with no policies.
- Both functions are `verify_jwt = false`: the cutter login token (HMAC-signed
  with the service key, bound to the space + a piece of its password hash) is
  checked inside. Open routes: `login`, `accept-invite` (a one-time code), `report` (insert-only, capped; a signed-out phone gets ten a minute per address, a login's go in on sight), signed
  video GETs, `tick` (secret-gated cron), and `channels` (the planner's
  `planner-postiz` function, same project, gated by the project's service key
  in `x-planner-bridge`; read-only toward Postiz, returns which channels a
  cutter campaign holds - `postiz/channels.ts`).
- Per-person **Postiz and Anthropic keys** are AES-GCM sealed by the postiz
  function and stored in `cutter_profile_secrets`; never on the phone.
- **Deploy hazard:** `supabase/functions/cutter/index.ts` in the repo must be
  the deployed one. Deploying an older copy reopens signup.
- **The Cutter server** (`server/`) checks every public call's token with `whoami`, makes videos for one space and
  one posting profile only, and keeps the token on its own volume (it posts while the phone is closed). Its app
  page and `/local/*` routes listen on 127.0.0.1 only.
- **The engine** (`engine/`) checks every call's cutter login token with the
  `cutter` function's `whoami` (a valid token gets its space id, nothing else),
  keeps each space's batches apart, and answers browsers only from
  `ALLOWED_ORIGIN` (the Netlify app). It holds a phone's token in memory only,
  while that phone's batch is made, and posts through the `postiz` function with
  it - never to Postiz directly, never with a key of its own.

## Render pipeline (all on-device)

```
raw video file(s)
  -> (join) joinRender.ts          two recordings -> one file
  -> listen  pipeline.ts / plan.ts silence curve (media/silenceMath.ts) + speech model
             media/transcribe.worker.ts  words - the one speech worker, shared with the plain
                                    cutter (+ align.ts re-times them to the voice)
             media/fillerWords.ts   which "um"/stumbles to cut
  -> ask     CheckQuestions.tsx (what Captions opens first): where it goes, headline + its look,
             music (JobRow.VideoFields), the pictures it shows (JobRow.PictureToggles), captions on
             the hook - in the row only without Captions; Claude's caption check starts as it opens
             (captionCheck.ts CaptionChecks: one per video + campaign + angle + phrases)
  -> review  EditScreen.tsx: CutsEditor.tsx/cuts.ts (the cut, by hand) with CaptionReview.tsx
             (the words) under it, on one page; captions off: CutsEditor alone; captions on the
             hook switched here too (EditScreen `hook`: above Approve on the quick check, top of
             the captions' sheet) for every video of the round still to check (hookRound; Claude
             reads the rest again, recheckRound), the words shown worked out by
             hookChoice.wordsToCheck, once per set of phrases shown (checkingFor)
  -> make    render.ts             ONE pass: decode -> canvas (headline overlay.ts,
                                   logo, effects.ts, captions.ts) -> encode -> mux,
                                   audio mixed here: voice.ts (EQ/compress/loudness),
                                   music.ts (his track under the voice),
                                   sounds.ts (whoosh/ding/switch)
  middle:   cueClips.ts places an angle's "video in the middle" after its phrase, splitting
            the cut there; render.ts writes the clip between the two kept parts (`inserts`)
  green:    cutout.ts cuts him out of a reaction once (MediaPipe selfie segmenter; his frame
            over its mask in one MP4, kept by store.saveCutout); greenScreenRender.ts puts it
            in a corner over a Batch background video, its sound only
  siblings: reactionRender.ts (reaction clip + product clip), montageRender.ts
            (clips only, music only - the Batch tab's videos: reaction first, slowly
            zooming in, then the product whole or, with steps, one clip per step
            playing the moment something happens in it - stepPiece.ts finds it from
            the clip's frame sizes, all moments together at most showcaseMax; a step
            with a single clip plays whole, outside that cap (playsWhole) - batch.ts
            BatchStep, StepOrder.tsx), media/silenceCut.ts
            (the plain cutter)
  -> outbox.ts                     copy the finished MP4 to private storage, send in
                                   parts, resume after a dropped connection
```

Queues: `media/jobStore.ts` (plain cutter) and `campaign/store.ts` (campaign
side; separate DB so nothing can collide). Both keep the video in IndexedDB so a
killed tab loses nothing, read it only when its turn comes, and count every
attempt before it starts (a video that kills the tab cannot loop).

**Music, captions, headlines — where they live**
- Music: `campaign/music.ts` (mix: -14/-20 LU under voice, ducks while he talks,
  fades, loops), tracks in the bank (`BankView.tsx`, `MusicRow.tsx`, `SoundRow.tsx`);
  **baked into the render today** (not a separate layer).
- Captions: burned-in word-pop captions `campaign/captions.ts` +
  `CaptionReview.tsx`; the **post caption** (text sent to the platform) is written
  by Claude server-side from stills (`postiz/caption.ts`), edited in `PostsView`.
- Headlines: `campaign/overlay.ts` (position/draw, same function for preview and
  every frame), `headlineFont.ts` (TikTok Sans, bundled), set per angle in `look.ts`.
- Wide clips (Meta glasses): `campaign/framing916.ts` - detects non-9:16 from the
  display size (rotation applied), Fill (crop, default) / Fit (blurred backdrop) / Off,
  stored in localStorage `cutter-landscape-mode`, set in Settings, used by render.ts.
  Clips already 9:16 are never touched. Join/montage/reaction already cover-fill.
  On adding, only clips that are not phone-upright (`isUpright`: landscape, square,
  3:4) get `WideAsk` ("cut" or "only make 9:16" -> job `noCut`, plan `keepWhole`);
  a portrait phone clip (9:16, 9:19.5) is never asked and always cut. A `noCut` row
  says "not cut, only made 9:16".
- Picture/logo/sound timing: `campaign/moments.ts` `wordMoments` - from `plan.spoken` (the captions' words,
  letter-model timed when it ran), falling back per cue to `plan.words`; pictures and the logo lead the word by
  `PICTURE_LEAD_SEC` (0.1 s), sounds and the brand-hit zoom land on it; hand-placed pictures keep their time.
- Caption timing: `campaign/align.ts` + `align.worker.ts` (wav2vec2 letter model, forced alignment). Each
  speech-model window is heard in pieces of at most `ALIGN_PIECE_SEC` (8 s) cut mid-pause (`pieceCuts`), the
  letter scores joined (`joinPieces`) and the words aligned over the whole window. If it fails or goes quiet
  for 60 s, captions fall back to the speech model's own times (`HEARD_LATE_SEC`), reported as `fallback/aligning`.
  The campaign speech worker hears each window with 0.5 s of digital quiet either side (`timedWords.padWithQuiet`).
  With a headline, captions start at the first phrase mostly said after it (`captions.captionedIndices`). A word he
  types back at the start or end on Approve is reported (`captionFixes.typedBack`, kind `check`, phase `captions`).
- Cut decisions: `campaign/plan.ts` `planCampaignCut` decodes and listens, then runs
  the pure steps `fromHeard` (word times, "um"s, caption words), `plainKeep` (the cut;
  the whole cut when noise cutting is off, the default) and, with noise cutting on,
  `noiseCandidates` + `noiseCuts.cutNoise`. `plan.test.ts` runs them on a synthetic
  talking-head take (stretched word ends, a cough): pauses cut, words whole.
  Last of all (since 2026-12-15, his ask), a phrase said again: `retakes.cutRetakes` finds
  the tries with `repeats.findRepeats` on the captions through the cut (`captionWords`) and
  cuts every earlier one followed by a pause - only when the cut already has a gap (a pause or
  an "um" taken out) between the end of that try and the start of the next, by heard times
  (`pausedBetween`; his answer, "Only cut after a pause": said straight through, both stay), or
  the sound found a pause there that the cut kept - a word timed over it: the plan's `silences`
  (findSilentRanges, before any word puts one back), at least his pacing's `minSilenceSec`,
  looked for up to the end of the next try's first word (his answer, "Yes count it"), or -
  in a second pass, once every try is cut that way, on what is left - one the sound found
  inside the earlier try, once he has started it: from its first word's start by the letter
  model's times, once that word has ended by the speech model's own (`rough`: it times a first
  word starting over the pause before it), never in a "try" with a word of one already cut
  between its words (`pausedBetween` `inside`; his answer, "Yes, cut those too") -
  from when its first word was heard (`heardCut`: never where its
  caption is shown, which can sit in the stretch before) or the start of its kept part, when
  only a breath is before it (`wholeParts`, a word counted by its caption or its heard sound),
  to when the next try's was heard - then looks again on what is left, up to 4 rounds a pass:
  what was cut before is cut the same, the second pass only cuts more. Two
  words heard at the same moment where a cut would go leave that try in. The tries' words
  leave `plan.spoken` (else the captions' late-word rescue pulls them back in) and
  `plan.words` - each of its words with the `spoken` word it is (said the same way, starting
  within a second - or ending within one, for a word the speech model pulled back over the
  pause before it), never by its own rougher time (`wordsLeft`: the headline from his first
  line is read from it); `spoken`'s are kept in
  `plan.retaken`: a try brought back on the timeline gets its captions from there
  (`retakes.allHeard` / `heardIn`). Reported as `check`/`retakes`. Not for a clip kept as
  filmed (`keepWhole` returns first).
  `retakes.test.ts`, `retakesPlan.test.ts` (planCampaignCut on a made-up take),
  `retakesSound.test.ts` (with and without the sound's pauses: nothing said twice to the byte,
  his lines said on purpose with a breath between, odd places, a pause before the try by the
  speech model's own times, random takes never cut less than the rule before).
- "Um"s and stumbles (Settings, `cleanSpeech`): whisper leaves fillers out unless told they were just said, so the
  listening prompt gets `keywords.FILLER_PROMPT` after the names (`listeningPrompt(names, { fillers })`); a window
  the model loops on - a phrase (`timedWords.stuckOn`) or a piece inside one word, "chagitititi..." for ChatGPT
  (`loopsInWord`; both `looped`) - is heard again with the names alone (`fallbackPrompt`), then with no prompt at
  all, else folded (`unstuck`, `foldWord`). The letter model also reports "um"s between the words it placed (`align.fillersBetween`, letters
  only of a filler) and what it heard over each heard filler (`TimedWord.letters`; a real word's letters keep it,
  `plan.soundsLikeFiller`). Once the words are timed exactly, `plan.speechCuts(..., exact)` cuts each filler between
  its neighbours at the quietest moment near each (`fillerWords.CutOptions.exact`, `edgeNear`), no pause needed;
  with rough times the old pause-at-both-edges rule holds. Captions never show a filler (`captionWords`). Every
  listen with the switch on reports `check`/`ums` (`fillersLine`). Real-recording check: `umsFixture.test.ts`.
- Effects: `campaign/effects.ts`, `EffectsSection.tsx` (opt-in, with examples).

**Duplicates (Phase 1.1).** `campaign/fingerprint.ts` = size + SHA-256 of three
1 MB samples. The Batch bank (`BatchView.add`, `BankFile.fp`) and New post
(`NewPost.add`) skip a recording already there and say so; a hand post's send key
is `post-<fingerprint>-<campaign>-<day>` (`handPostKey`), so a re-pick/re-tap lands
on the same key (the server keeps one post per profile + key). `queueSend` returns
`'duplicate'`.

**Account linked after videos were made (Phase 1.2).** A post's `accounts` are fixed
when it is prepared. `PostingEditor` shows "Add to videos already made" (default on)
when picked accounts are missing from waiting/approved/scheduled posts
(`accountsBehind`); saving calls the server action `attach-accounts`
(`postiz/index.ts attachAccounts`, decisions in `postiz/attach.ts`): waiting/approved
posts just gain the account; a scheduled post gets a Postiz post for ONLY the new
account at its existing time (existing accounts untouched, no double posting);
posted/too-close/busy posts are left and reported. `unschedule`/`reject` now delete
every Postiz group (`deleteScheduled`), since late accounts are their own group.

**Pause and daily limits (Phase 2.1).** `settings.limits` on the posting profile
(`{platforms:{tiktok:{paused,perDay}}, accounts:{<id>:{...}}}`, no table): set in
Settings (`PostingLimits.tsx`, action `save-limits`). `postiz/limits.ts`: at
schedule time `split()` removes paused/full accounts from the group and marks them
`held` on the post (`accounts` jsonb); the others go as planned; if every account
is held the post stays `approved`, untouched, retried every 30 min. `releaseHeld()`
(run by every 5-min `tick`) gives a freed account its own Postiz post from the same
video+caption, at the video's time of day on the first day with room. Paused ones
resume without loss; caps are counted per account per local day.

**An account a post missed** (mostly YouTube): "Post again to the missing ones" (action
`retry-accounts`, `retryAccounts`) posts at once to the accounts Postiz failed on, or whose Postiz post is gone
and the note names (`failed.ts` `missingAccounts`, `namesIn`). One he disconnected and reconnected in Postiz
has a new id: `reconnectedAs` finds it by platform + username (name if none kept), and `useReconnected` swaps
it into every campaign, the cached accounts and the posts not in Postiz yet. Any missed account not connected
(or Postiz's `refreshNeeded`): nothing posts, and he is told to reconnect it. "Reconnect in Postiz" beside the
button opens Postiz.
**Didn't go out, posted again by itself** (2026-11-13): every post that misses an account (`checkPosted`, a
post Postiz lost) is set to go again at the next free time - `failed.ts` `againAt`: YouTube's next good hours
when only YouTube missed, else the campaign's next free time within the day (`nextTryAt`, `nextSlot`), else in
30 min - `AUTO_AGAIN` (2) times, then it is his; never a trial reel or one through Buffer (`missedFields`). Each
one sends a push (`notifyMissed`) that opens `campaign.html#posts/missed/<id>`: the service worker passes the
hash to an open app (`CampaignApp` -> `hashchange`), and `PostsView` shows that post on top (`MissedSheet`) with
"Post it myself" (action `self`: no more tries, status `posted`, note "You posted it yourself ...", the video and
caption to save/copy - `watchLink` keeps the server's copy for these) or "Let the Cutter post it" (action
`later`: `retry_at` at the next free time, or `retry` for a `failed` one).
A tap while Postiz's hour is used up is queued, not refused (`postAgainSoon`: `retry_at` on a `posted`/`error`
row, note "Posting again as soon as Postiz has room."); `retryMissing` (tick) posts them. A YouTube account missed
is posted to again by itself once, at 00:10 Pacific (`failed.ts` `youtubeDayStarts`: YouTube's daily upload limit
starts over then; `missedFields` in `checkPosted`, `attempts` counts the tries made by itself). Every missed account
sends a push (`checkPosted`, `checkBuffer`, `giveUpUnconfirmed`, `retryMissing`). A refused tap shows under its post.

**The Posts screen, 2026-11-13** (`postsList.postsOrder`): To approve on top (every `waiting`, soonest first,
"Approve all" in its head); then one block per day of what is set to go - approved, scheduled, and missed posts
going again at their `retryAt` (`goingAgain`, `goesAt`) - Today and Tomorrow open, later days a line he opens;
Just posted; and what didn't go out and won't go again, folded at the bottom. Accounts are the platforms' marks
(`PlatformIcons.tsx`), usernames once a post is opened.

**The Posts screen** (older notes) (`PostsView.tsx`, `postsList.ts`): To approve, Ready, Scheduled fold each campaign into one
row (`foldCampaigns`; in To approve and Ready only batch videos - his own posts are read one by one), opened day by
day (`byDay`). A campaign waiting for him shows its first 3 open with their video (`PREVIEW`) and "Approve all N". His 3rd yes in one batch approves the rest of it on the server (`batch.batchTrusted`, `postiz` `approveRestOfBatch`; later arrivals in `prepare`).
The list's `videoUrl` is Postiz's copy, or before Postiz has one the server's own, signed for a 6-hour window
(`watchLink`); `serveVideo` answers byte ranges (`range.ts`) for Safari's player. A scheduled post none of whose
Postiz posts exist any more an hour past its time is marked not posted (`checkPosted`).

**Waiting past its time.** A post still `waiting` for his OK (or the brand's) whose
`post_at` has gone is moved on by every tick (`moveOnWaiting`, `slots.ts`
`laterWhileWaiting`): an hour later, again each hour the same day, and the step that
would cross midnight goes to 09:MM the next morning (its own minute kept). A batch
video's `batch.date`/`batch.time`/`slot` follow it (a minute on when the slot is
taken); others drop `spread` so `schedule` keeps the time. Approved, it goes at the
time it shows.

## Posting pipeline

```
phone (outbox.ts, posting.ts)          Edge Function postiz            Postiz
 finished MP4 in parts  ----------->  join parts, check MP4
 client_key per video (idempotent)    Claude writes caption (caption.ts)
                                      pick the time (slots.ts: campaign's own
                                        times, or window.ts random ones in its
                                        window; none -> at once; late days -> even spread;
                                        hand.ts: New post; batch.ts: Batch tab)
 PostsView: approve/edit/reject <---  status: uploading->writing->waiting->
                                        approved->scheduled->posted | error|failed
                                      pg_cron every 5 min POSTs {action:'tick'}
                                        -> retries, due posts, reminders, push
                                      Postiz API (per-profile key)  ------> TikTok/IG/YT/FB
 push.ts + public/push-sw.js  <-----  web push notifications
```
**The Posts screen** (`PostsView`) is To approve -> Ready to post -> On the way -> Failed -> Scheduled ->
Posted. Approved posts are listed with Scheduled (they go at their time; Take back works on both). On
the way is one line (`OnTheWay`): the phone's queue - one video at a time (`outbox.sending().now`),
the rest "waiting their turn" whatever their last error - plus the server's `uploading`/`writing`;
only a video that can't go by itself (`SendEntry.stuck`: a `PostingError` that isn't `later`) gets
a row with Try again / Stop sending. The phone asks for posts, views and the profile through
`posting.shared`: askers at the same moment share one question, an answer from the last few seconds
is reused (`listPosts(true)` after a change of his), so a batch going up never sends Supabase a burst
it turns away (its 429 has no CORS header - Safari reads it as no connection). `call` tries a failed
fetch once more after 1.5 s before saying there is no connection.
**Ending a campaign** (`EndCampaign.tsx` -> `end-campaign`): its posts are stopped, its accounts that nothing else
needs (`channels.ts` `endPlan`) are unticked and then deleted from Postiz in the background and on each tick
(`finishEnding`; the job in `cutter_profiles.settings.ending`, the result in `settings.ended`). Postiz's public API
can only delete a channel, never switch it off; deleting also deletes every post Postiz holds on it, so an account
with anything else on it is kept, with the reason shown.
`fake.ts` is a pretend Postiz + Claude for end-to-end tests (profile key starting
`test-fake-postiz:`). Each person has a **posting profile** (their own Postiz key,
accounts, times) inside the shared login that holds campaigns.

## Batches that keep going (`batchRun.ts`)

He sets Videos a day and taps Start once (`BatchBank.running`). `runSlots` fills every day
from today through `AHEAD_DAYS` (7) up to his number - an empty day takes `batchTimesOn`, one
already holding some takes `stackTimesOn` clear of its times - counting what it put on each
day in `BatchBank.filled` (days made before that count as `lastPerDay`). `planVideos` mixes
them (`pickBatch`), never past the different videos left; the last of them spends the bank
and stops the run (those videos carry `batch.last`, so the server's one notification for them says they
are the last - `postiz/batch.batchReady`). `topUp` saves the bank, then queues the videos (`CampaignApp.addBatch`) or
hands the days to the engine; a failure is kept in `runProblem` and tried again. Who tops up:
the Batch tab for its own campaign while open (`WhenDue`, a moment after the last change),
otherwise `CampaignApp` for every running campaign when the app opens, comes back on screen,
and every 30 min. `oneAtATime`/`settled` keep the two from making the same days at once.
Batch banks are on the phone with the footage, never synced, so a second phone never tops up.
Stop holds everywhere: a top-up's save never undoes a Stop made while it planned (`keepStopped`), the
server takes the phone's bank in only after a top-up of it (`serverMode.takeInbox`, `nextInLine`) and drops
a stopped batch's queued videos (`SERVER_STOP_EVENT`), and the phone sends the bank again while the
server disagrees on `running` (`serverLink.linkBank` `apart`).
One video, new songs (`BatchBank.copies`, `CopySource`, Batch tab `CopiesCard.tsx`): a video he puts in
and a number of copies; `planVideos` puts them first on the next free slots (`planCopies`), each with a
song of the batch's music it hasn't had (`copiesMade`, a progress field), whether the batch runs or
not - Stop stops them (`stopCopies`), Start lets them go on. Made by `songSwap.ts`: the picture's
packets copied as they are (redrawn only for a clip with hidden lead-in frames), only the sound new -
his voice with the song low under it when he talks in it (`copyTalk.hearsTalking`, once, when added;
one tap on the card turns it round), else the song alone.
Lowering the number (or 0, a pause) works at once too: `overfull` finds the days over it,
`dayVideos` lists the batch's videos on them (server posts + jobs here, one per key), and
`trimPlan` picks the extra to take out, leaving the rest spread through the day - jobs not
started are dropped, posts not out are stopped (`stopPostsNow`), posted or being-made ones stay.
On the engine, a batch still being made is stopped first and the days recounted (`countedDays`).
Start over (`batchRun.startOver`): every batch video not out yet comes out (jobs dropped, posts
stopped), their combinations leave `made` - read back from each video's file name and headline
(`batch.mixPrefixes`), never one matching a posted or still-going-out video (`unmake`) - the days
are recounted from what is left, and the batch stops for Start.
No video twice: `made` holds this round's combinations (pruned to what is still in the bank);
a clip that leaves the bank after going into videos (taken out, a step removed, or `spend`) is
kept in `usedClips` by `clipKey` (fingerprint, else name|size), and adding it again is refused.
Overrides, his to take: Add anyway (after that refusal) takes the clip in again with `again`
(a timestamp) - `batch.usedKey` is then `clipKey~again`, so `fromPhone` keeps it though the
server's `usedClips` has its plain key, and its own use is remembered apart (`rememberUsed`
adds both). Start anyway (red, beside Start, only while mixes made before hold Start back)
starts with `made: []` and `anyway = startedAt`; `fromPhone` takes the phone's `made` for that
Start only. New post's Add anyway gives a video already sent its own send key
(`handPostKey…~again-<ms>`); Formats' Add anyway takes an opening already made back in, its job
id suffixed with the same stamp.
Words on a batch video other than the hook - step titles and the Claude + X amount - are always
`ONLY_HOOK_ELSE` (outline). `clipParts.writeWhole` fills each clip's sound up to its last frame's
end, so clips joined one after another leave no hole in the soundtrack. A batch video's sound
is the music alone, `montageRender.musicTrack`: one unbroken track from one running position,
written up to each frame as the picture goes (never after it - the file is streamed, and held
to the end it would keep every frame in memory); its clips' own sound is never read.
Times: the campaign's own, all of them, or its window as he set it (`window.ts`; one ending at
or before its start runs past midnight, `lengthOf`); without either, `DEFAULT_WINDOW` (11 AM -
6 PM, 3 a day). Times are 30 minutes apart while that many fit, closer when he wants more
(`gapFor`, never under `LEAST_GAP_MINUTES`, 1: 125 a day in a whole day are 11 minutes apart).
A full day keeps a quarter of it free (`posting.batchGap`) so its times move from day to day; times added to his own, or to a day
already holding some (`stackTimesOn`, given only the number still needed and today's `usable`
ones, so it keeps 20 minutes clear when there is room), are one from each stretch of the free
candidates (`batch.spreadPick`, seeded by campaign and day) - never the first free minutes.

How each hook does (`batchHooks.ts`, the Batch tab's `HookResults`): a video's hook is its look (`JobBatch.look`,
set in `addBatch`, kept by the server's `batchInfo`, back on `ServerPost.batch.look`) and its headline's words
(Claude + X told by its headline on older videos). `hookStats` counts posted / views read (`ServerPost.views`, the
server's per-post reads) / to go per hook from the campaign's posts and the jobs here; `groupHooks` by words or by
look; `weakHooks` names one averaging under `WEAK_SHARE` of the others after `WEAK_AFTER` reads each side.
`batchRun.takeOutHook` is `startOver` for one hook: its removable videos out (`stopPostsNow`, jobs dropped), their
mixes unmade, the days recounted, the bank changed (`dropHook` / `dropLook` / `changeHeadline`), running kept so the
next top-up fills with the other hooks. `BatchBank.dropWeakHooks` does that by itself from the Batch tab, one hook
at a time, writing `droppedHooks`.

Formats (2026-11-06, replacing the talking/not-talking split below): a batch is one per campaign (account) and holds
`formats` - reaction, talking head, green screen, several of a kind. Each clip lists its formats (`BankFile.formats`,
`BatchStep.formats`; product clips may be shared). `formatBank(bank, format)` is one format as a plain bank (its
layout, `talks` on its clips, its corner; `formats: []` so it is never converted again). `planFormats` gives each slot
a format (`turnsFor` by `formatShare`, done counted in `formatDone`), runs `pickBatch` per format on its own made keys,
and `videoOf` writes `batch.format`. `withFormats` converts a bank from before with fixed ids (`OLD_FORMAT`).

Talking and not-talking reactions (2026-11-06): each reaction is one or the other (`BankFile.talks`; untagged
follows the bank's old `voice`, `batch.talksIn`). With both kinds, `batchRun.pickKinds` gives each slot a kind
(`batch.kindsFor`: furthest behind `talkShareOf` - default 35 % talking - counting `BatchBank.kinds`, a progress
field), then runs `pickBatch` once per kind on that kind's reactions, each seeing only its own `made` keys (keys
start with the reaction id) so neither forgets the other's. A talking pick is `voice: true` on its `BatchVideo`:
montageRender keeps the reaction's sound with the music under it; greenScreenRender keeps his voice with the
background at `UNDER_VOICE` and lasts as long as he talks. Green screen also takes product steps (`usesSteps`):
their clips play behind him in order.

Hooks in shares: `BatchBank.looks` - `{ look, parts }` for White box / Outline / Snapchat
headlines and Claude + X (`BatchLook`), picked in the Batch tab's Hook section (`HookLooks`,
− / + per look as a %). Older banks read through `looksOf` (`hook: 'formula'` alone, or
`headlineStyles` even). With two or more (`looksToMix`: not on the engine, no Claude + X in
green screen, headline looks only with headlines), the mix's hook dimension is every headline
in every headline look plus Claude + X at each amount of its range (`formulaAmounts`, at most
100) - each amount a different video, as each headline is; combo keys end `|<look>`, used counts
`s:<look>`. `pickBatch` first takes the look furthest behind its share this round (`behind`:
`(made + 1) / parts`), then the least-used unmade combination in it; a look with nothing left
sits out until the next round, and the same reaction is still never twice in a row. One look
(or Claude + X alone) keeps the keys and counts it always had. `planVideos` gives a Claude + X
pick the logos and `formulaLine(…, amount)`, a headline pick its `headlineStyle`
(-> `montage.bank`); at render `batch.styleFor` keeps it while still picked, else takes one
picked now, and `withHeadlineStyle` swaps it into the angle. The bottom of the Batch tab shows
the number of variations and `variationParts` (what multiplies into it).

## Motion graphics (`MotionView.tsx`, `motion/*`, server `postiz/motion.ts`)

More -> Motion graphics (his ask, 2026-11-07: drop in a talking video, Claude puts graphics around what he says,
check it before it is made, chat to fix). For a few videos a day on his own brand, apart from the campaigns.

```
pick      one recording + an optional line (MotionView)
hear      motion/make.ts hear: pipeline.listen with his Videos settings (pacing, "um"s), words aligned
plan      postiz motion-plan { job, words, times, ask } -> answers at once; Claude (MOTION_SYSTEM, MOTION_SCHEMA,
          effort low) in the background, its answer in cutter_config `motion:<profile>:<job>`; the phone asks
          motion-result every 3 s (requests are cut at 150 s); meanwhile motion/Planning.tsx
          -> cleanStoryboard: hook card, scenes (word numbers from/to, parts), end banner
see       PlanScreen: a still at any moment (motion/frames.ts FrameReader + the render's own drawing),
          a line + still per scene; chat -> motion-plan { storyboard, chat } -> the whole storyboard back + a reply
make      motion/make.ts makeMotionVideo -> render.ts renderCampaignCut with `motion` (plain look, his captions
          and voice settings); done: watch, Save / share (shareFile.ts)
```
- The storyboard's times are WORD NUMBERS into the captions' words (`storyWords`), so a graphic lands on its word
  whatever was cut: in the render `motion/track.ts MotionTrack` (a MomentPlacer over every word's start and end),
  before it, `cutTiming` (captions.cutTime). Parts: title, note, cards (badge + lines with check/cross), list,
  tiles (grid filling, locks, app window, counter), phones (view counts, "=" and prices), math (lines + a result
  counting up), number. Limits in `MOTION_LIMITS`.
- Two looks (`Storyboard.format`, picked before dropping in `motion/FormatPicker.tsx`, remembered in localStorage
  `motion.format`, or 'auto' - Claude picks): "board" (below) and "glass" (Format 2, `motion/glass.ts`, his
  example reel of 2026-11-08; it replaced the old "words" look, whose sessions `session.fromOldFormat2` sends back
  to the caption check): face full screen, one frosted card a scene - tag, blocks, stat, picture - each with a
  `place` (low / side / behind); behind ones get him cut out live in the render (`motion/liveCutout.ts`, the
  green screen's segmenter, only while `glass.behindAt`) and drawn over the card; `steps` = a light screen with his
  video in a box (`stageAt`); `title` over his head at the start; its own caption bar from his checked captions
  (`kineticPhrases`, Claude's `emphasis` accent / pill, `make.kineticFor`) in place of the captions, render.ts gets
  `motion.kinetic`; cut punch-ins on. `end` (the call to action) is always set: his, or `DEFAULT_CTA`.
- Look (`motion/draw.ts`): his friend's reel - while a scene is up a light board covers the top 55% and his face is
  drawn `FACE_DROP` (38% of the height) lower, faded into it; scenes closer than 1.2 s keep the board up. Drawn over
  the pictures, under his own texts, headline, logo and captions.
- Sound effects (`motion/sfx.ts`): from the storyboard by themselves (whoosh, pop, tick, ding, hit, swish, shutter,
  made from maths), at least `MIN_GAP` apart, passed as render.ts `motion.sounds` and placed with MomentPlacer like
  the look's sounds; off per video (`noSounds`).
- Kept on the phone at every step in its own IndexedDB database `cutter-motion` (`motion/session.ts`): the
  recording, what was heard, the storyboard, the chat, the made video. Only the words go to Claude.

## Trial reels (`trialLoop.ts`, `viralReel.ts`, `TrialView.tsx`, server `postiz/trial.ts`)

A reel of his that went viral, made again and again and posted as Instagram Trial Reels - shown to non-followers
only, never to his followers (his ask, 2026-11-04). For the owner's login (and the admin backup) and the logins he
turns it on for in People (cutter `trial` -> `cutter_config` `trial-reels`, a list of space ids; `people` says
`trial` per login). The posting function checks it (`trialAllowedFor`) on `trial-read`, on `start` for a video
marked `batch.trial` (refused, never posted as a normal Reel) and in `profileView` (`trialReels`, which shows the
More row).

```
More -> Trial reels: viral reel + clean clip picked together, Start
  viralReel.takeApart   start (clean clip's first frame matched in the reel), sound from there, one still
  postiz trial-read     Claude: words, look (box/outline/snap, outline colour, size), place, 12 rewordings
  the "Trial reels" campaign (Campaign.trial, a reaction campaign, approval direct; made once, his Instagram account)
  its BatchBank, layout 'trial': clean clips in `reactions`, sounds in `music`, `trial.sources`
  batchRun.planVideos -> planTrialVideos -> trialLoop.planTrial   sources in turn; half exact words (moved),
                         half a rewording; 5 brightness steps; each way once (`made`), then over again
  CampaignApp.addBatch -> montage job with `montage.bank.trial` (TrialLook) -> renderMontage(brightness, keepLines)
  sendToPostiz: meta.batch.trial + meta.scheduled   -> settingsFor: is_trial_reel true, graduation MANUAL
```
Everything else is the batch's: top-ups when the app is open (or on the Cutter server), even times around the clock,
the number a day changing every day ahead at once (`trimDown`), Stop on one reel (`takeOutHook`, matched by
`montage.bank.trial.sourceId` or the post's file name `trialFileName`), Stop everything (`startOver`). A trial post is
never handed to Buffer. When Meta refuses one for its daily trial limit (2207078) `checkPosted` -> `learnFromTrial`
counts the account's trials of the 24 h before into `settings.trial.limits` (he is told once), and the app's runner
sets `BatchBank.most` from it (`withAccounts`; `perDayOn` never goes over it). An account that can't post trials
(2207081) goes in `settings.trial.notAllowed`: the loop makes nothing (`NOT_ALLOWED`) until a trial goes through.

**Talking clips** (his ask, 2026-11-11; `TrialTalkStart.tsx`, `trialTalk.ts`): a source with `talk` (`TrialTalk`)
instead of a viral reel. Added once: `hearTalk` (cleanSpeech, aligned) -> his caption check (`CaptionReview`) ->
`trial-headlines` (Claude, `postiz/trialHeadlines.ts`; he takes some out) -> `cutTalk` (cutSilence once) -> the cut
clip in `reactions`, copies of his chosen music-bank songs in `music`. Each copy (`planTrial`): headline
`talk.headlines[n % len]`, song `songFor` (every song once a round, shuffled per round), place 0
(`TALK_HEADLINE_Y`), brightness varies; `voice: true` keeps his voice; CampaignApp draws `talk.words` (on the cut
clip's timeline) as the captions. The rewording check never runs on it (`talkRead`: no rewordings, checked).

## Instagram location (`postiz/place.ts`, `InstagramPlace.tsx`)

One place every Instagram post is tagged with (`settings.instagramPlace`, action `save-place`,
Settings, Posting), or a campaign's own (`settings.campaigns[id].instagramPlace`, saved with its
posting). He pastes the place's Facebook page link, its Instagram location page or its ID
(`parsePlace`); `settingsFor` puts `location_id` (the Facebook Page ID Instagram takes) in every
Instagram post's Postiz settings (`instagramPlace`). Postiz validates settings without a whitelist,
so the extra field is kept - but it doesn't pass it to Instagram yet: the change for Postiz, and
the request, are in `docs/postiz-location`. Not sent to Buffer.

## Buffer, the backup for Postiz (`postiz/buffer.ts`)

When Postiz can't post, the Instagram accounts Buffer backs up get the same video, caption and
time through Buffer's GraphQL API (api.buffer.com, a personal key as Bearer; no upload - Buffer
fetches the video from a public link). Keys: pasted in Settings, Posting (`BufferBackup.tsx`,
action `backup`), checked by listing their channels, sealed in `cutter_profile_secrets.buffer_keys`;
the channels go in `settings.backup` and are matched to Postiz accounts by username
(`matchChannels`) whenever needed. Every error from a Postiz call is a `PostizProblem`. `prepare`
goes on without Postiz's copy of the video for a post with a backed-up account; `schedule`, when
Postiz fails, hands the backed-up accounts to Buffer (`toBuffer`: one `createPost` per account,
saved at once in `cutter_posts.buffer_ids`, so a retry never sends one twice) - unless the post is
over `HAND_AHEAD_MS` (6 h) away, when it waits with a `retry_at` nearer its time (Buffer's free plan
holds 10 posts a channel) and says `POSTIZ_WAIT`; the tick's `probePostiz` asks Postiz again with one
of a profile's such posts every 30 min (Postiz allows ~30 questions an hour), and once one gets in,
the rest get `retry_at` now. The rest of its accounts stay with Postiz. "Postiz is down"
(`settings.backup.active`) also has the tick's `handOver` give Buffer the posts Postiz already holds
whose accounts are all backed up (Postiz deletes whole posts only), `handOverPlan`: due within 6 h at
their own time, missed in the last 2 h spaced 30 min apart from now; `unpostHanded` then deletes
them from Postiz once it answers. It is a switch because Postiz's scheduler can keep posting while
its API is down. `checkBuffer` reads Buffer's status for posts that went only through Buffer (posted
/ error, links); `checkPosted` leaves those alone. A backed-up account's video keeps the server's
copy (the outbox parts) until its post is posted, errored or rejected, for Buffer to fetch through
the signed `videoUrl`; without it (posts Postiz took before this), Postiz's own `media.path`. Reject,
unschedule and stop also delete it in Buffer (`dropFromBuffer`).

**A login posting through Buffer only** (2026-11-08, set up with a Buffer key in place of Postiz's: `connect`
{ bufferKey } -> `connectBuffer`): profile `settings.via = 'buffer'`, its accounts its Buffer channels
(`channelAccount`, id = channel id), the key in `buffer_keys`, an empty sealed `postiz_key` (NOT NULL column;
`postiz()` refuses an empty key with a PostizProblem, so nothing ever asks Postiz for it). `backupFor` maps every
account to its own channel; `prepare` keeps the server's copy (no Postiz media); `schedule` -> `scheduleViaBuffer`:
in Buffer `HAND_AHEAD_MS` before its time via `toBuffer`, full / refused tried again in 10 min; `checkBuffer` marks
it posted. `refreshAccounts` re-reads the channels; views are not read (`refreshViews` skips it). Trial reels refused.

## Variations of a video (`variations.ts`, `VariationsPanel.tsx`)

More -> Variations: the Batch tab's own screen (`BatchView` with `variations`), so every format, hook, step,
caption, script, picture and speed setting is the batch's - on a bank of its own (`BatchBank.variations`,
stored as `variations:<campaignId>`, never handed to the server, no `BATCH_BANK_SAVED`). Make makes every hook
once with every body (`allVariations`: per live format, its hooks × every combination of one clip per product
step, or × its products), headlines/looks/songs in turn (`variationVideos` -> `batchRun.videoOf`). Jobs carry
`JobBatch.variation.combo`; made, they are held like format videos (`holdMade`) and never sent; every batch
count leaves them out (`takenBy`, `dayVideos`, `batchNow`, `batchHooks`, rush/stop). The grid reads the held
rows (`heldVideos`), plays one full screen (‹ ›), saves all through the share sheet, deletes (`forgetJob`).

## Formats (`formats.ts`, `FormatsView.tsx`)

A format is an angle with `isFormat`: its look and the clips joined onto every video (clips.ts,
set in the angle editor's Clips), and a script (`FormatScript`, meta `format:<angleId>`,
`store.loadFormatScript/saveFormatScript`): its lines in order, each with its takes - bank files
(`store.saveBankFile`, fingerprinted, a duplicate skipped) with `filmedAt` from the file. It is
never a candidate when sorting a day's videos. Make (`CampaignApp.makeFormat`) turns the script
into videos with `mixesOf`: one per take of line 1 (an opening opens one video only, then leaves
the line; its fingerprint goes in `opened` so it can't be added again), each with the take of
every other line in the fewest videos so far (`uses`), and of those the one filmed nearest the
opening (or at the same place in the line). Each video is a job with `forFormat`, `day.chosen`,
`formatMix` (its takes, read from the bank - no copies) and, for 2+ lines, `prejoin`; its id is
`format-<angle>-<opening fp>`, so Make twice never makes one twice. The rows are saved, then
`afterMixing` saves the script, then the openings are retired (`retireBankFiles`; the sweep keeps
any a saved row's `formatMix` still needs). `joinFirst` joins the takes (`finishPrejoin` keeps the
joined file as the job's own), then the job is listened to for captions, `approved` at once, made
like any talking video, and on `done` kept instead of sent (`holdFormat` -> `store.holdMade`: the
finished MP4 under `held:<id>`, the transcript/headline/duration on the row; never expired, the
recording goes after the edit window). A one-line format's video is its take, read straight from
the bank. They are left out of the Videos tab. Taking a take or line out, or deleting the format
or its campaign (`forgetFormats`, `store.deleteFormatScript`), retires its takes. Save opens the
share sheet with the files (to send the brand). Schedule (`scheduleFormat`) spreads them over
30, 7 or 5 days (`spreadOver`: `perDayCounts`, the campaign's `batchTimesOn`, `stackTimesOn`
clear of taken times, today only with room an hour ahead) and queues each with `meta.batch` and
`meta.scheduled`; the server's `approvalFor` makes such a post `direct`, so `takeBatchSlot` puts
it at its day and time and it is scheduled without waiting in Posts.

## Pictures that come up together, and pictures put on by hand

Which pictures come up at all: a picture (the angle's or the bank's) and a bank video come up only
when one of its names is said as written - its own word or possessive (no plurals), a name of several
words said together in order (any length), a long name the model wrote in pieces ("chat GPT"), never a
piece of a number ("$10" of "$10,000"), or a speech-model slip of a name written as a name mid-sentence
("Conor" for connor; `slipsBetween` counts vowel swaps, sound-alike letters and doubled letters as half) -
`keywords.findNamed`. Both the video (`moments.wordMoments`: render, edit-screen timeline) and the questions
page's list (`skipPictures.picturesHeard`) go through `keywords.namedIn` (exact words, then rough ones) with
the same `taken` words (the whole bank's, `VideoLook.nameWords`) and `keywords.ownOverShared` (one picture
for one name, the campaign's). Never by sound: `soundKey` heard "today", "data" and "dude" as "Toyota" (his
report 2026-12-15). The logo, the brand-hit zoom, sounds and `sort.sortVideo` keep `findMentions`, which also
accepts a heard word that sounds like the brand's name.

`render.ts` groups the pictures up at a frame by when each came up (`overlay.cameUpTogether`,
within 0.35 s) and lays each group out with `sideBySide` (one row, same height, inside the safe
width); the bank's pictures do the same with the newest mention. A picture put on by hand
(`ManualPicture`) can carry `center` (dragged in the cuts editor) which `layoutLogo` uses in place
of its spot. The cuts editor previews with `previewBoxes` - the render's own layout - and edits
the picked picture from the toolbar's row (Done, Whole video, Delete) and by hand: dragged and pinched on
the video, its bar's ends on the timeline - nothing opens over either (his report 2026-12-15).

## The edit screen as TikTok's editor (headline, + Overlay: words, pictures, videos)

Play (since 2026-12-07) is the Cutter's own, not the phone's video player: `previewPlayer.ts` opens
the recording with mediabunny (`VideoSampleSink`, `AudioBufferSink`), decodes the clips coming up
(`Feed`, at most 3 at once, 3 frames ahead) and draws each frame on `canvas.play-canvas` over the
`<video>` (under what he put on and the captions' canvas); his sound is read in pieces of at most
1.5 s (`playClock.soundPieces`, stretched at a clip's speed by `timeStretch.ts` in a worker of its own -
`previewPlayer.Stretcher`, `stretch.worker.ts`, on the page where no worker runs - 4 ms fades at
cuts) and laid on one `AudioContext` clock. The picture follows that clock through
`playClock.FrameClock`: each refresh's own timestamp, locked to the sound's clock (read in steps of
the phone's sound buffer) and drawn towards it by at most 0.5 ms a refresh, re-locked on a jump of
50 ms or a hold. `playClock.momentAt` maps the clock to the moment of the recording;
`CutsEditor.playDrawn` moves the timeline, timer and overlays with it each frame: `followTime` writes
the timer, repaints the captions' canvas and calls the listeners (CaptionReview) itself, and sets
React's `t` only where what React draws changes (`playClock.redrawMoments`/`momentsPassed`: a thing
put on coming up or going, the headline going; the clip; the timeline's half screen) and once a
second - every frame while a bar or a picker is open. While playing the timeline is slid by a
transform on `.cuts-track` (`scrollTo`), its scroll set once at Stop (`ownScroll` keeps that scroll
from being taken for his finger). The filmstrip waits while Play runs (`useFilmstrip` `paused`).
The videos and sounds he put on are `<video>`/`<audio>` elements over the canvas, every video kept
on the page while the editor is open (hidden, on its first frame, until its moment) and moved on
each frame of Play by `CutsEditor.followOverlays` through `overlayPlay.followOverlay`: still on
their frame until the clock moves on from the first frame (`onStarted`, `clockFrom`) and while it
waits for a clip (`PlayHandlers.onHold`), started at their moment, kept with the clock by playing 6% faster or
slower, sent to it only when half a second off (at most every 1.5 s, never over a seek still
going, 3 a Play), never started again once ended. The tap on Play plays and pauses each of them
once, muted (`overlayPlay.unlock`), so the iPhone lets them play later without a tap. A refused
`play()` and a video the phone can't play are reported once a page (`fallback`/`overlay play`), and
how they went in a Play once a page (`check`/`overlay play`, `overlayPlay.overlayLine`).
The clock is held (`ctx.suspend`) while the next clip's first frame or sound isn't ready. Stop
seeks the `<video>` to the frame stopped on and hides the canvas once it is there. A drawn Play
plays the cut as it was at its tap (`drawnKeep`): a change to the cut while it plays (Undo, Redo, a
clip's speed, a cut brought back) stops it; a change to what is put on doesn't. In the old element
Play the videos and sounds put on wait while it jumps to the next clip (`clockFrom` at the jump). A clip whose
decoder gives up is decoded again once (`Run.retryFailed`); a Play that fails still opens the
player again for the next Play (`playerTry`); after two failed Plays in a row the old element Play
(`editPlay.ts`) plays that video (`ownPlayOff`). Away from the app and back with the timeline open
(his report, 2026-12-18): iOS leaves the `AudioContext` clock stopped, and Play never moved again until he
went Back and into the timeline - so Play stops on `visibilitychange` hidden, and on visible (or a
`pageshow` from the back-forward cache) the clock and the player are made fresh (`clockTry`: both
effects run again; the new clock starts on his next Play tap, as the first one does); a tap while the
fresh player is still opening waits for it (`opening`, the same wait as for the videos at the ends),
never the phone's own player. A clock still standing under Play `playClock.CLOCK_DEAD_MS` (2 s; not
while the Cutter holds it, not across a page asleep - `playClock.ClockWatch`, looked at each refresh in
`Run.step`) stops it with `CLOCK_STOPPED`: the clock and the player made fresh, never counted towards
`ownPlayOff`. The first 3 drawn Plays of a page are reported
(`playLine`: first frame, holds, frames up over 50/100 ms once moving, draw time, the sound
clock's steps, latency, clips at another speed, the recording's size).

Everything he puts on a talking video in the edit screen is a `ManualPicture` in `day.overlays`,
told apart by `source.kind`: `bank`/`phone` image (a picture, as above), `phone` with a `video/*`
type or `video` (the video bank) - a video over him - and `text` (his words, `{ text, style }`).
`isPicture`/`isVideo`/`isText` say which. Phone files (pictures and videos) are kept per job in
`clipParts` (`store.saveOverlayFile`). The render (`pipeline.make` -> `renderCampaignCut`):
- pictures as before (`manualCues` takes only pictures);
- words (`texts`): `manualPictures.textHeadline` makes each a headline (`overlay.layoutHeadline`
  with a `place`), drawn from `at` for `seconds`, under the headline, logo and captions;
- videos (`overlays`): muted, read already sized to their box (`CanvasSink`, laid out by
  `layoutLogo` like a picture), one decoder for all of them (`popVideo.PopFrames`), up for
  `seconds` or to their end; one that can't be read is left out (`overlaysLeftOut`, said on the row).
The headline itself can be moved: `Headline.place` (`{ x, y, scale }`, middle as fractions of the
frame) put on the angle for one video only (`look.withHeadlinePlace`); `layoutHeadline` centres the
block there, scaled, inside the frame (Snapchat's band only moves up and down). Each video keeps
its own `day.headlinePlace` (null = the angle's spot); one never moved starts where he last moved
one of its angle's (`headlinePlace.ts`, this phone's localStorage), and is fixed on approve.
The headline's words are typed on the video itself (his ask 2026-12-15): picked (a tap on it, or
its bar - which takes the playhead to its start when past it), the toolbar's Edit (or a second tap
on it) puts `HeadlineTyping` - a textarea in its type, made and focused within the tap with
`flushSync` so the iPhone opens the keyboard - over where it is; when the keyboard
(`visualViewport`) would cover it there, it docks just above the keyboard. Each change goes to
`headline.onText` (`CampaignApp.setHeadline`), and once he is done (Done, a tap off it, the
keyboard put away, or the screen closed) `onTextDone` (`saveHeadline`). `headlineEditFor` gives the
headline even while he has emptied it as he types, so the box stays; nothing is drawn for an empty
one. The edit screen has no headline box under the timeline any more (`CaptionReview` lost
`headline`/`onHeadline`/`onHeadlineDone`); a video with no headline gets one on the questions page.
In `CutsEditor` the words and the headline are laid out at the frame's size and drawn on the
overlay canvas under the captions; a clear `.cuts-text-hold` (finger-sized) over each takes the
drag and pinch, as `.cuts-pic-preview` does for pictures and `<video>` overlays (played along on
the finished video's clock, `outputTime`). Things up together get their own timeline row
(`overlayRows`).

### The videos joined on, at the timeline's ends (his ask, 2026-12-15)

"A + button on a white square at the very start of the first clip on the timeline, and the same + button at the
very end of the whole timeline." The clips are the questions page's own (`clips.ts`: `job.day.clips` - a clip's
id, "none", or none for the angle's - and `mute`); only where they are added changes. `CampaignApp` passes
`cuts.ends` (not for a two-part reaction): `start` (`endClips.endStateOf`), the angle's clips, the clip list, its
files (`clipFile`), `add` (`newClip` = `clips.addClip`) and `onChange` -> `setEndClips` (`endClips.withEnds`:
the picks, and a sound only at an end where it changed - with `keepClipMuted` for the angle's next videos, as
`setClipMute` - written in one go, `jobsRef` updated at once). `CutsEditor` shows them only in the timeline
editor (`endsOn`: not on the quick check, not `cutsOnly`):
- `EndAdd`: at an end with no clip, a 44 px white square in the clips' row, `VideoPicker`'s file input laid over
  it (a tap lands on the input itself - pick watch included); 10 px from his clip, 38 px while that clip is
  tapped (its trim arrow is 22 px plus a finger's 12). Picked: `add`, then the pick, the playhead on the new
  clip's first frame (`followEnd`), Undo-able (`record(now())` - `Snapshot.ends`). An error is the note.
  Approve waits while a pick is still being kept (`endAdding`: approved then, the video was made without it).
  The + after (and the clip after) slide with his clips while a clip's start is dragged (`shift`).
- `EndTile`: the clip at its end, `ClipInfo.seconds` long (the render's own length: `openClip` `duration -
  first`), its frames (`useFilmstrip` of its file), inset 4 px on his side and edged in purple, "Before"/"After"
  (a muted mark) where it fits (`END_TAG_ROOM`); tapped (`selectedEnd`/`endTapped`): Done / Muted (Sound on) / Delete in the toolbar's row
  (`muteEnd`, `removeEnd`: `endClips.offPick` - "none" over the angle's). Each change stops a drawn Play
  (`drawnEnds`).
- The timeline is the finished video's: `lead` (the clip before) + his kept parts + `tail`; his clips, flags,
  bars, the headline's bar and "Add sound" sit `lead` further (`Track` `lead`, `endClips.rawPos`), the ruler
  and timer cover it all (`timerText`, `fullLength`). Everything of his keeps its moment on his recording (the
  render's `MomentPlacer` shift includes the clip before; its headline starts at `talkStart`). Verified with
  real renders in demo mode: the same video with the same clips added here or on the questions page came out
  the same (611 frames, PSNR 66 dB).
- The playhead in a clip: `endSpotRef`/`endSpot` (`{ place, local }`), `tRef` on his nearest moment
  (`nearestRaw`). `onScroll` asks `endClips.placeAt`; `followEnd` writes the timer, and puts `.at-end` on the
  section at once (CSS hides everything over the video; `repaint` draws nothing; what he put on rests -
  `followOverlays(to, at)`), React told only coming in or going out (and as `t`, at idle / redraw moments).
  Still, the clip's own `<video class="end-view">` shows its frame (`scrubEnd`/`seekEnd`, `fastSeek` while
  moving, from its `first` frame; `load()` asked once its file is set, as for his own video on iOS; full
  screen, in the box his picture takes, not the whole phone). Overlay or Sound tapped in the clip before (his
  answer, 2026-12-16, to "Should Overlay and Sound jump to your first word and open by themselves?": "Jump and
  open"): `offBefore` - a Play running stopped and its canvas taken down (`dropPlay`), the playhead on his first
  moment as Delete of the clip before leaves it (`toHisFirst`: `nearestRaw`, `headTo`), the timeline scrolled
  there with that scroll not taken for his finger (`scrollHereOwn` sets `ownScroll`: on whole pixels it landed a
  hair inside a clip whose length isn't whole pixels - 370 of 370.33 px in Chrome - and `onScroll` put the
  playhead back in it, the panel open over it) - then the tool opens as if tapped there. Extra edits never had
  the note. In the clip after, Overlay and Sound - and a pick from a picker left open in either clip - say to
  move onto his video (`ON_END_CLIP`, gone with `leaveEnd`); the headline's bar and a bar tapped take the
  playhead onto his video. Every scroll after such a move too (tried hard, 2026-12-16): on his own video
  (`!spot`), a scroll within 1.5 px of where the playhead is that `placeAt` puts in a clip joined on is left
  alone - the mirror of the guard below for a playhead put in a clip. The jump, `pickPicture` and
  `goToHeadline` put it on his first moment exactly (`rawPos` = `lead`), the timeline lands on a whole pixel
  inside the clip before, and a row slid up or down fires `scroll` with `scrollLeft` unchanged (the picked bar
  slid into sight, his finger on the rows): taken for his finger, the playhead went back into the clip before -
  his words just put on thrown away as he began typing, the bar just tapped not shown. (The rows no longer
  slide since 2026-12-16 - `rowLayout` - but the guard stays for any scroll that leaves the timeline where it is.)
- Where the playhead opens (his answer, 2026-12-15, to "Open at the very start instead, so Play shows the clip
  first?": "Open at the very start"): on the clip before's first frame when there is one - `endSpot`/`endSpotRef`
  start at `endClips.openSpotFor(lead)` (a screen opened straight on the timeline editor), the first scroll goes
  there; without one, on his first moment as before. `laidEnds` (keyed on `lead`, `tail`, `quick` and the clip
  before's id) asks `endClips.beforeMove`: `start` - the clip before came (the timeline editor shown from the
  quick check, the +, Undo / Redo, another in its place): `followEnd('before', 0)`; `his` - it went (Delete,
  Undo / Redo, its file not on the phone): `headTo` his first moment (`nearestRaw`), its `t` state set at once -
  except its file found gone (`endFiles[id] === null`, read as the timeline editor first shows it) with the
  playhead on his own video (a caption card's phrase): it stays on his moment (tried hard, 2026-12-16).
  Either way a Play running is stopped first (`stopRef`) and the canvas it drew last taken down. Anything else
  (the clip after, Muted, any other Undo) leaves the playhead where it is. The quick check never shows the clips
  (`endsOn`), so it is unchanged. `.at-end` hides his own video too (black while the clip's view is read off the
  phone); a view just loaded is sent to its frame even at 0 (`fresh`), so its `seeked` takes Play's canvas down.
  Slid right back to 0, the playhead is on the very start again: `onScroll`'s "still where it was put" guard
  (a scroll to a spot lands on whole pixels) is skipped at `scrollLeft` 0 - left a pixel in, the timer said
  0:00.009 and Play started there (tried hard, 2026-12-15).
- Shown from the quick check with a caption card up (his answer, 2026-12-16, to "If you tap Timeline editor
  while a card is showing, and the video has a video before, it now opens at 0:00 on that video instead of on
  the phrase. Which do you want?": "On that phrase"): on that phrase, the clip before or not. `QuickCheck`'s
  Timeline editor says which card is up (`onTimeline(card)`: none while Claude reads, on the done card, past the
  last); `CaptionReview` turns it into where the card put the video (`cardSpot`: its first word + 0.02 s, as
  `onShow` seeks); `EditScreen` keeps it (`phraseAt`) as it sets `quick` off; `laidEnds`, on the quick check's
  way out (`was.quick`) with the clip before coming (`start`), takes it over the very start: Play stopped and
  its canvas down (`dropPlay`), `headTo(phraseAt)`, `scrollHereOwn`. No card: 0:00 on the clip before as
  before; no clip before: nothing changes (where the quick check left it, a Play going on). His video freshly
  loaded (`onLoadedMetadata`) never waits on a seek sent to the copy before (`seeking.busy` cleared): the
  recording is read again as the edit screen opens after Back (`CampaignApp` `reviewFile`), and the card's
  seek, dying with the first copy, left the quick check's picture on the first frame under the card (seen in
  demo mode, 2026-12-16). A fix being typed in the card ends as Timeline editor is tapped (`onTyping(false)`):
  the card's input goes without a blur, and `typing` left on kept the timeline editor in the keyboard's layout
  (`.cuts.typing`: the video 22svh, the captions' arrow hidden) - so on the deploy branch too (tried hard,
  2026-12-16).
- The clips at the ends as the video has them (`ends.start`, the questions page's `job.day.clips`) are read
  again while nothing at the ends has been changed on this screen (`endsChanged`, set by `applyEnds`): a video
  before or after picked on the questions page, still being kept (`clips.addClip`) when Next was tapped, is
  picked for the video (`setClip`) after the edit screen opened - the timeline editor never showed it, never
  opened on it, and a change at the ends there (`withEnds`) took it off the video (tried hard, 2026-12-15, in
  demo mode with the phone slowed). Taken in (`startKey`), it comes as one put back by Undo does (`laidEnds`);
  Undo's snapshots holding the ends it replaced (`Snapshot.ends`, the same object) get it too, so an Undo of a
  change made before it came doesn't take it off.
- Play: `playDrawn` asks `playClock.joinedSegments` (the clip before from where the playhead is in it, his
  parts, the clip after; one that can't be opened is left out); a clip still being read off the phone or
  opened is waited for, up to `END_WAIT_MS` (`endsReady`, `joinFailed`; the sound let start in the tap) -
  started at once, Play played on past one just added or on a screen just opened; `PreviewPlayer.join(place, file)` opens each file once
  with `clipParts.openClip` (the render's own first frame and end); `PlaySegment.clip` makes `Run` read that
  file (`videoFor`, `audioFor` - a muted one's sound not read), draw it filling the frame (`reaction.cover`, as
  `render.writeClip`), and say where (`onTime(raw, seg)`); `lastSegment()` says where Stop was. The phone's own
  player (`editPlay.ts`, after two failed Plays) plays only his recording: from a clip it starts on his video
  (`leaveEnd` before its `play()`: his video shown at once, not hidden by `.at-end`).
- Undo/Redo take how things stand before putting a snapshot back (`undo`/`redo` `current`): in the list's
  updater it was read after, and Redo brought back what Undo had just put back.

## Campaign tracker (`WeekTracker.tsx`, `trackerLines.ts`, server `postiz/tracker.ts`)

On the Videos tab, under the Record / Add videos tiles, when posting is set up. The `week` action ({ weeks }: 0 this
week, 1 next, -1 last) reads this login's `cutter_posts` from 8 days before that Monday to 8 after (a page of 1000
rows at a time, `allPages`), and `trackerWeek` counts each campaign's posts by day in the profile's time zone:
posted; scheduled (approved, scheduled, writing, uploading); waiting; failed (error, failed - a failed one with no
time any more counts on its batch day); and of those, the batch's. Rejected rows aren't counted, but a campaign with
nothing that week shows (from its posts the week before, `before`) only if it isn't ended (`settings.ended`) and
its newest row isn't a rejected one. The phone keeps this week's answer (`cutter.week`) and adds, for each
campaign whose batch bank is running, what the batch still makes on each day after today (`perDayOn` less the
batch posts already there, no more than `leftToMake`; days between today and a later week spoken for first). Lines
with posts first, by name; quiet ones under them. Each box is filled bottom-up in shares (`boxParts`); its number
sits on its colour, or on a shadow when it has several (`boxInk`).

## Analytics (`analytics.ts`, `AnalyticsView.tsx`, server `postiz/views.ts`)

Only campaigns with a batch bank (running or made before) are shown - his CPM campaigns.

On top (`Overview.tsx`): the last 30 days, every account together. The `views` action also sends `month` -
30 days in the profile's time zone, each with the views of the videos that went out that day (their
`cutter_posts.views`, read a day, three days and a week after), how many went out and how many didn't
(`postiz/month.ts` `monthDays`, read by `lastMonth` a page of 1000 rows at a time). The phone keeps it
(`posting.lastMonth`, localStorage `cutter.month`) and adds it up day by day (`monthOf`) into a line that
only climbs (`Climb`); scheduled and to-approve come from Posts' own list. Without `month` (an older
server) it shows the week from Posts' list (`weekOf`), which only reaches back about 3 days.

Per video (`postViews.ts`): the tick also reads one posted video's views a tick, per account
(`GET /analytics/post/:postId`), a day, three days and a week after it went out, into
`cutter_posts.views` (by account name) and `views_at`; the planner's `cutter-posted` returns them for its
views tracker (`campaigns.min_views`). The tick reads one account's views from Postiz (`GET /analytics/:id?date=7`) - the stalest of
the accounts a campaign posts to, each about once a day - so Postiz's hourly allowance stays
for posting. `readViews` brings each platform to views per video lately (TikTok: last 20
videos' views over their count; others: the week's views over the Cutter's posts there that
week - counted by `postedThere`, whose jsonb `contains` takes JSON text: given an array it
failed and counted 0 until 2026-10-22, so no Instagram account had a number; the `views` action
fills those from what was read, `fillPerVideo`); one reading a day is kept 60 days, in
`cutter_config` `views:<profile>`. The `views` action hands them to the phone (`posting.listViews`, cached for offline). The phone averages a
campaign's accounts (`campaignViews`), compares with a week before (`weekChange`), and for a
running batch suggests a small step (`suggestRate`: up a fifth or at `BatchBank.viewTarget` ->
more; down almost a third -> fewer; quiet 3 days after an answer). Yes saves the bank's
`perDay` and runs the app's batch runner (`runBatchesRef`), which trims or tops up at once.

When to post and what works (`WhatWorks.tsx`): the tick works out once a day per profile when videos do best by
day of the week and hour (`postiz/bestHours.ts` -> `cutter_config` `hours:<profile>`, `profile.bestHours`); a batch
day's times are evenly apart in those hours' weight (`window.ts` `evenTimes(..., hours)`, `weightScale`, at most 2x
and at least 0.5x, gap >= `LEAST_EVEN_GAP`) on the phone (`posting.hoursHere`) and in the respread (`planRespread`,
`evenAlready`). The `insights` action gives each batch campaign's views a video by headline, look, reaction (first
clip of the file name) and song (`batch.song`) (`postiz/hookInsights.ts`); "Use the best hooks" sets the bank's
`useBest`/`favour` (`batchFavour.ts`), which `pickBatch` brings round `FAVOUR` (2) times as often.

## The music bank, shared (`musicBank.ts`, `MusicBankView.tsx`, server `cutter/songs.ts`)

Songs for every campaign, the same on every phone signed in to a login (each login has its own bank, `invite.ts` `songPrefix`). Each
phone keeps its list in meta `music:bank` and the files as bank files (`saveBankFile`), as before.
`syncSongs` (on each sync, on opening the Music screen, after a change) sends what this phone did -
renames and takings-out queued in `music:pending`, then its songs not shared yet: the file (sound
only - a video's is taken out on adding, `soundOf`) to `cutter-files` `music/<sha256>` through
`song-upload`, then `add-song`, which keeps it as `cutter_config` `song:<id>` once the file is there
(`songFileThere`) - or answers with the song already there by sha or fingerprint, which this phone's
copy then becomes (`music:aliases` keeps the old id findable, `findSong`). Then `songs` brings the
list: `mergeSongs` keeps this phone's unshared songs, takes the server's names (unless a rename is
still going up), drops shared ones another phone took out and appends the others' new ones. Their
files come down the first time they are used (`ensureSong`: `song-urls`, checked against the sha) -
`songFile`, `copySong`, the Music screen's play and `BatchEdit` all go through it. Every song action
is behind the cutter login (`spaceFor`); the rows and the bucket have no policies.

## Warm-ups (`warmups.ts`, `warmupMake.ts`, `WarmupView.tsx`, server `cutter/warmbank.ts`)

His ask, 2026-12-15 (replacing the shared ideas, the filming, the automatic posting
between batch videos and the cold-account asks): drop videos in, each comes out with
a headline and a song of its niche, then he saves it or posts it himself. Since
2026-12-18 the headline and sound come from his own done posts of that niche.

- **The bank:** seven fixed niches (`warmbank.NICHES`: AI/tech, Fitness, Video editing,
  Finance/trading, Actualities, Self-improvement, Sports betting), each a row
  `warmbank:<niche>` in `cutter_config` - headlines, and songs taken from his music bank
  (files `music/<sha>`). Every login reads it (`warmbank`, `warmbank-urls` for the song
  files of the bank only); only the owner changes it (`warmbank-save`), and his CUTTER
  bot adds headlines (`bot` tools `list_warmup_bank`, `add_warmup_headlines`). Folded
  away under the drop zone (`warmups:bankOpen`).
- **Dropping videos in (his idea, 2026-12-18):** done warm-up posts and raw clips go in
  together, one drop zone. Each is kept on the phone (`warmsrc-<id>`) and read once by
  Claude from up to three stills (`stills.stillsOf`, postiz `warmup-read`,
  `warmupNiche.READ_*`/`readFrom`): its niche, and the hook typed over it - words,
  box/outline/snap, outline colour, size, place. A hook = a done post (`kind 'post'`,
  `look`, state `post`), none = a raw clip (`kind 'raw'`); "It's a done post / raw clip"
  flips it. Reads go in their own line ahead of the making (`warmupMake.makeWarmup`
  `reads`/`makes`), and a drop queues all its videos at once, so a raw clip is made only
  after every video dropped with it is read.
- **A raw clip:** takes the least used done post of its niche (`postsOf`, `postKey` in
  `warmups:used`; "Another headline" = another post) and is made by `warmupRender.ts`:
  the clip filling 1080x1920, the post's headline (`layoutHeadline` at its place) over
  all of it, the post's own sound from its start as it is - no fade, cut where the clip
  ends (`endWithoutClick`: 12 ms only); kept as `warmout-<id>`. No done post of the
  niche: the bank's least used headline and song, the same render (song at a song's
  loudness, `soloMusicGain`), else `empty-niche`, made the moment a post or headline
  of that niche arrives. The list is `warmups:results` meta.
- **Save / Post:** Save opens the share sheet with the file read beforehand (the sheet
  only opens straight from the tap). Post sends it at once to the accounts he ticks:
  `queueSend` under campaign `warmups` ("Warm-ups"), `meta.byHand.only` = the accounts;
  the server puts them in `rules.only` with `anyAccount`, so exactly those accounts get
  it whatever campaign holds them (`prepare`). Caption = the headline. Key
  `warmhand:<id>:<accounts>`: the same video to the same accounts goes once.
- Warm-ups queued by the old system before this still go through `postiz/batch.warmupOf`.

## The Cutter server (`server/`, on Railway)

The Cutter app itself in Chrome for Testing (headless, Linux), driven by `server/main.mjs` (Node, no packages):
the same top-ups, mixing, rendering and sending as on the phone. Setup and diagram: `server/README.md`. Its image is
the `Dockerfile` at the top of the repo, where Railway finds it with nothing set (Railway config files can't be
turned on for new services since 2026-08-28).

- Public port (`PORT`): `/health`; everything else needs the phone's Cutter token (Bearer), checked with the
  `cutter` function's `whoami`, and only that space - and the posting profile that connected first - once
  connected (`/connect`, `/files`, `/files/:id`, `/banks/:id`, `/banks/:id/start-over|back-to-phone`, `/talk`, `/talk/:id`, `/status`). Browsers only
  from `ALLOWED_ORIGIN` (the Netlify app). The token and profile are kept in `/data/session.json` on its volume:
  it makes videos while the phone is closed.
- Local port (`APP_PORT`, 127.0.0.1 only): the built app (never its service worker) and `/local/*` for the page:
  the session, the clips, the inbox, its status and log.
- The page (`serverMode.ts`, `SERVER_MODE` = `?server=1` on localhost): signs in as the phone, always "visible",
  registers `@mediabunny/aac-encoder` (a chunk phones never download - `vite.config.ts`), reads clips from the
  server's disk (`store.loadBankFile`), takes the inbox every 10 s (`batch.fromPhone`), Start over and back to the
  phone (`CampaignApp`), and reports the banks and what it is making every 30 s. It never pushes campaigns
  (`cloud.syncNow`), keeps no made video once sent (`store.keptFor`, `outbox.sent`).
- Phone (`serverLink.ts`, from `CampaignApp` while the app is open): connects once per opening, hands every
  batch over (clips first, then `batchRun.handOver`, `where: 'server'`, `movedAt`), sends each settings change
  (`settingsKey`), and reads back the server's progress. `topUp` makes nothing on a phone with a server connected.
- HEVC/HDR clips are made H.264 by ffmpeg when they arrive; unused clips are let go after two days (`sweepFiles`).
- Emoji: Chrome on Linux has only Google's. The iPhone draws each emoji of the bank's headlines and step names
  as a PNG with its own font (`emojiSprites.drawEmoji`: advance and ink box in ems), keeps them in `bank.emojis`
  (bank files, sent with the clips - `serverLink.withEmojis`), and the server's page loads them
  (`serverMode`, `loadEmojiSprites`; `headlineFontReady` waits for them) and draws each where its emoji goes
  (`overlay.ts` through `drawLine`/`measureLine`). A phone never uses them; without them it is the server's own.

### His talking videos on the server (`talkOrder.ts`, `talkLink.ts`, `serverTalk.ts`, his OK 2026-11-04)

Five pasted talking videos took about 5 minutes on the phone, one after another. With 3 or more waiting to be
listened to (`talkOrder.toServer`, `SERVER_FROM`) and a server that answers `/talk`, the phone hands them over:

- **Listening.** `CampaignApp.talkTick` (every 3 s, and at once when videos are added) marks them `onServer:
  'listen'` (kept on the job row - `store.setJobFields`), and `sendForListening` sends each recording up
  (`/files`, id `t-<job>`, made H.264 fast if it is HEVC) and a `ListenOrder` (`PUT /talk/<job>`, with his voices - `voiceProfile.voicesHere`; the server's page has none). The phone's own
  queue leaves them alone, and while 3+ wait for a server that is up it starts none of them itself. The server's
  page (`serverTalk.talkLoop`) listens to up to 4 at once (`atOnce`, from its memory), writing progress and the plan
  back (`/local/talk/<id>`). The phone reads `GET /talk`, takes the plan (`GET /talk/<id>`) and sorts it and writes
  its headline exactly as if it had listened itself (`afterListen`); the job becomes `onServer: 'listened'` - its
  recording stays on the phone for the check screens, and on the server.
- **Making.** Approved, a listened-to video this phone sends (`makesOnServer`: its campaign posts from here, not a
  remake) goes back as a `MakeOrder` (`makeOrderFor`: every choice the phone's own make takes, files it needs sent
  up - clips `clip-<id>`, pictures/videos from the phone `ov-...`, bank videos it says the words of `vb-<id>`).
  The server makes up to 2 at once and sends the video through its own send queue under the phone's key
  (`postKeyOf`), so it is one post whoever sends it. The phone shows "Made on the server", forgets its copy, and
  `DELETE /talk/<id>` lets the server's go.
- **Trouble** (server down, an upload failing, listening or making failing there, the campaign not on the server
  yet): the video goes back to the phone (`backToPhone`), which does it itself. Stop on one being done there
  stops it there (`stopJob`), with no restart.
- Measured here (Chrome for Testing, 4 cores, 61 s 1080p videos): 5 listened to in about 30 s at once; making is
  bound by cores (about 23 s a video on 4).
- Not on the server: reactions, montages, batches, formats, joins, remakes (Edit again), and videos whose
  campaign doesn't post from this phone - and a video made there can't be edited again from Posts (its recording
  left the phone).

### A number a week on his days (his ask 2026-11-14)

`BatchBank.week` = `{ days, each, off? }` (days 0 Sunday to 6 Saturday, the same `each` on every one; `off`: back to
`perDay` a day, the week kept; one saved as `{ count, days? }` before is read by `weekPlan` as the days it gave and the
nearest number on each). `batchRun.perDayOn` returns a date's `weekShare` (`each` on its days, 0 on the others), so `runSlots`, `topUp`, `overfull`/`trimDown`,
`statusDays` and the times of day all follow without knowing about weeks; `daysToMake` passes the days off; growth is
not used meanwhile. BatchView "How often" (Every day / Some days: the lit day buttons are exactly its days,
"Videos on each of those days", the `describeWeek` box; `setWeekly`, `setWeek`, `toggleDay`, starting from
`FIRST_WEEK`), BatchStatus marks a 0 day "Off", `batchState` says "0 a week".

### Each clip once (his ask 2026-11-14: brands that don't want clips repurposed)

`BatchFormat.reactionsOnce` / `productsOnce` and `BatchStep.once` (all absent by default; checkboxes on the format
card - BatchView `onceBox`, the step card). `formatBank` carries the format's two onto its bank. In `batch.ts`
(`onceLists`) a ticked list's clip already in one of that bank's videos - read off its made combination keys
(`inVideos`: `reaction|p1+p2|…`, only keys starting with its own reactions) - is left out of the choices
(`stillFree`); `pickBatch` stops when a ticked list has nothing free, and `combos` counts `min` of the ticked lists
(`onceCount`), so `leftToMake`/`planFormats` take only that many slots and the usual ending (`spend`, the batch
stopping) follows when they are used. `unmake` (Start over) gives the clips back; a rejected (disliked) video's
mix stays made, so its clips stay used.

### A talking head's hook kept as filmed, and its captions' look (his report 2026-11-14)

"Use edits in hooks" off (`BatchFormat.rawHooks`): `CampaignApp` passes `rawFirst` to `makeMontage` and never hears
the hook's words. In `montageRender` the first clip is drawn exactly as it is (no reaction push-in, no `planMotion`
punches, no captions, overlays or titles); the headline (or formula) is drawn over clip 1, the first product step,
instead (`headlineOn`); the music is decoded for the video's length after the hook and starts there, faded in
(`musicFrom` wraps the `MusicBed`, reading `stepStart` - planned from `parts[0]`, set to the step's real start when its
clip begins). A video of the hook alone has no music and no headline. With edits on, nothing changed.

Captions' look on a batch video: `batch.batchCaptionLook(format, bank, here)` - the format's own pick (the clip check or
the format card's Captions row), else full phrases on a talking head, else his Cutter's. The Cutter server has no
caption settings of its own (it fell back to one word): `serverLink` puts the phone's `defaultCaptionStyle/Size` on the
bank it sends as `BatchBank.cutterCaptions` (part of `settingsKey`, never saved on the phone).

### Where a talking head's clips meet (his report 2026-11-14: "too many pauses")

A clip the Cutter edits keeps `HEAD_LEEWAY_SEC` before the first word and `TAIL_LEEWAY_SEC` after the last, so two
back to back left ~0.35 s of nothing (twice a cut's pause), and a clip as filmed kept all its wait. `CampaignApp`
passes the job's pause settings as `joinTight` for a talking head with steps; `montageRender` finds each clip's voice
(`voiceSpan.voiceSpan`: `decodeAudio` levels, `findSilentRanges`, a click at an edge left out; measured once per clip
in the page; edge quiet counts from `EDGE_QUIET_SEC` 0.06 s, not the preset's minimum pause, which hid an edited
clip's 0.15/0.2 s leeway) and plays the first clip from `voice.start - OPEN_LEAD_SEC` (0.05 - he talks from the first
moment), every clip after it from `voice.start - JOIN_LEAD_SEC` (0.03) and every clip to
`voice.end + JOIN_TAIL_SEC` (0.04) - his ask: the next clip right after the last word - the last to
`voice.end + TAIL_LEEWAY_SEC`; the voice is faded out and in over `JOIN_FADE_SEC` (6 ms) at each join and faded in
at the video's start when it was trimmed. A trimmed clip goes to `writeWhole` as a `window` (picture and sound);
its captions (the hook's and each step's) are placed from the part's start. A clip whose sound can't be read, or with no voice found, plays as it is.

### A talking head's clips: edited, then checked one by one (`DropIn.tsx`, `dropQueue.ts`, `DropCheck.tsx`, his asks 2026-11-13)

Every clip of a talking head format the Cutter edits - "Drop in all videos", a step's + Add (`dropInto`), his hooks'
+ Add unless `BatchFormat.rawHooks`, "Edit the N clips added as filmed" - is cut exactly like his talking videos:
his preset (`prepareDrop.dropSettings`), his voices (`voiceProfile.voicesHere`; `plan.planCampaignCut` `voices` -
the Cutter server's page has none of its own), and the campaign's zooms (`effectsFor(angle.effects, defaultEffects())`,
brand hits from `moments.wordMoments`). Edited, it does not go in the batch: it waits in `dropQueue` (localStorage
`batch.toCheck:<format>`, with where it would go - `suggestPlace`: where he asked, where the clip it replaces is, else
`stepMatch`). "Check N clips" opens `DropCheck`: full screen (a fixed layer over the tab bar), one clip at a time, the
Cutter's own `CaptionReview` (Claude's automatic check once per clip, every phrase editable, style and size kept on
the format - `BatchFormat.captionStyle/captionSize`) with where it goes in its `top` (steps as chips, Hook, Leave out,
"Not sure" when unsure). Approve: `dropQueue.placed` puts it in its step or hooks with `edited` and `captions` (the
words he approved - `talkCaptions.keptWords` prefers them, so the server's videos draw them too), retires the clip it
replaces, and the step learns his wording. The same recording again replaces its earlier clip (`sameRecording`).

Where every clip already in the batch is (his ask 2026-11-14): `dropQueue.clipsOfFormat` lists the format's step clips
(and its hooks when `dropHooks` is on) with what is known of their words (`talkCaptions.keptWords`) and
`soundsElsewhere` - the step its words match (`stepMatch.matchStep`) when that is not where it is (a hook only on a
sure match). A clip he hasn't checked has neither `BankFile.checked` nor `captions` (`checkedClip`). DropIn shows
"N clips may be in the wrong step" / "N clips you haven't checked" with "Check the N" (`queueRecheck` puts
`recheck` items in the same queue: `place` where it is, `sure` false and `hint` when it sounds like another step,
`unheard` when its words were never heard), and "Check where every clip is again" once all are checked. In
`DropCheck` a recheck item stays where it is unless moved ("Sounds like N · Move it" sets the hinted step), keeps its
`edited` as it was, gets `checked: true` and its captions; Take out takes it out of the batch (`placed(..., null)`) and
retires its file; one no longer in the batch is dropped from the queue. An unheard one is heard on the check
(`talkWords`, once - `hear`), the next one in the background while he looks at the current one. `placed` keeps a
clip approved where it is in its spot, and strips a hook's `formats`/`talks` when one moves to a step. "Edit the N
clips added as filmed" sends each back where it is (`replaces` only), marked with a hint when its new words say
another step.

With his Cutter server up (`talkServerUp`), each recording goes up (`t-<id>`, so HEVC is made H.264 and it goes with its
order; a clip of the batch already there is cut from the server's copy) with a `DropOrder` (`PUT /talk/<id>`, kind
`drop`: settings, voices, effects, brand words, the bank file id and name the cut clip gets, the recording's
fingerprint). The server's page cuts up to 3 at once alongside its listening (`serverTalk.runDrop`, the same
`prepareDrop.cutDropped`), keeps the cut clip on its disk as that bank file (`PUT /local/files/<id>` - `from: null`, so
the phone never sends it again), and tells back a `DropResult`. The phone waits with the ids in localStorage
(`batch.dropping:<format>`), reads `GET /talk` every 3 s while the format is open - also after the app was closed -
puts each into the check, downloads a copy (`GET /files/<id>`) and then lets the order go (`DELETE /talk/<id>`). The
server not taking one (an upload failing): that one and the rest are done on the phone (`prepareClip`).

The drop-in checklist (his asks 2026-11-14): "Drop in all videos" first shows `DropIn.DropChecklist` - Cut the clips,
Zoom, Captions, Music, Headline, Mirror them - ticked from the format (`dropQueue.choicesOf`: `dropCut`, `dropZoom`, `dropCaptions`,
`noMusic`, `noHeadline`, `dropMirror`); Start saves his picks on the format (`withChoices`) and runs; a step's + Add
uses them without asking. Zoom off sends `NO_EFFECTS` as the order's effects. Cut off: `cutDropped(..., asFilmed)`
only listens (`keepWhole`/`quietIsFine`, words on the clip's own clock) and gives the recording back (`cut: false`) -
or, with zooms (`hasZooms`), renders it whole through `renderCampaignCut` with `phrasePieces` as its keep: pieces
split mid-pause, end to end, so the motion plan changes framing between phrases while `cutFades.cutEdges` sees no cut
and the sound runs straight on (`remade: true`, an MP4); the kept clip is `ownCut` (its own name and type,
`videoType`; on the server `DropOrder.asFilmed`/`inName`). A clip with no talking - the cut path's listening finding
none, or refusing it as quiet - is kept the same way with no words rather than failing; `suggestPlace` never makes
one a hook. Captions off: `ToCheck.noCaptions`; `DropCheck` shows such a clip, or any with no words, as the clip
(`ClipPlayer`), where it goes and Approve - in with `captions: []`. Mirror: `BankFile.mirror`, set from the
checklist on the queued clip and changed on its check (the preview's `<video>` flipped by CSS, the caption canvas
not). In the batch video (`CampaignApp`, as each clip is in the bank now): `asGiven` - an `ownCut` clip is never
trimmed at the joins (`joinTight` skips it); `mirrored` - drawn through `ctx.scale(-1, 1)` in `montageRender`'s
`frameAt`, so it is flipped in the one encode the video gets anyway. Music off: `formatBank` gives a talking format
no songs and the render drops the track for videos planned before (`jobFormat.noMusic`).

Each clip's Timeline on its check (his ask 2026-11-14): `cutDropped` also returns its `plan` (the keep, every word on
the recording's clock, the duration; on the server in `DropResult.plan`). DropIn keeps the recording on the phone as a
bank file `src-<uuid>` (`keepSource` - before the upload on the server path, since the server deletes its copy when
the order is let go) and puts a `ClipSource` on the queued `ToCheck` (that file, its size and type, the plan, and the
effects/brand words/voice/seed it was made with). On the check, Timeline opens `CutsEditor` (`cutsOnly`: no
Overlay, Sound) on the recording with the plan's keep and words; Done runs `prepareDrop.recut` (renderCampaignCut with
those parts and the same zooms, words mapped with `captionWords` + `cutTime`), saves the new clip under a new id,
puts it in the queue item in place of the old (retired), keeps the new keep. The recording is retired when the clip
leaves the check (`next`), or when its server order fails.

## The engine (`engine/`, on Railway)

```
phone, Batch "On the engine"                 engine (Python, ffmpeg, /data volume)
 Settings: its address (engine.ts)
 saveEngineSeries: hook lines  ---------->   series/<campaign>/settings.json
 sendFootage: what it lacks, 8 MB pieces ->  uploads.py -> series/<campaign>/{hook,product}, songs (sons.py)
 makeOnEngine: batch id, days+times  --->    jobs.py, one batch at a time:
   (each top-up of a running batch is one)
                                               hooks.py   Claude rewords the lines (optional key)
                                               remixer.py Le plateau's render (Ilyan's, unchanged)
                                               guard.py   near-copy check (dHash, 30/90 days, in-batch)
                                               poster.py  -> postiz function start/parts/sent, key
                                                          engine-<batch>-<n>, meta.batch day+time
 polls /jobs/<id> every 15 s; Stop; Carry on (/jobs/<id>/again: same keys, sent ones skipped)
```
Videos made there wait in Posts like any batch (approval `me`): watch one, then Approve all.
Which bank files were sent is kept on the phone (`cutter.engineSent`) and checked against the engine's list.
Setup steps: `engine/README.md`. Tests: `engine/tests/test_engine.py` (real renders).

## Data model (Postgres, all RLS-locked)

`cutter_spaces` (login: name, pass_salt, pass_hash, lockout) · `cutter_items`
(synced campaigns/angles/bank, per space) · `cutter_profiles` + `cutter_profile_secrets`
(posting profile; sealed keys) · `cutter_posts` (one row per finished video:
status machine above, `slot`, `post_at`, `accounts`, `postiz_ids`, `release_urls`,
`by_hand`, `batch`, `spread`...) · `cutter_push` (web-push subscriptions) ·
`cutter_config` (`tick_secret`, VAPID keys, `admin_failed`, `admin_locked_until`) ·
`cutter_errors` (phone error reports, insert-only) · `cutter_fake_postiz` (tests).
Migrations: `supabase/migrations/*.sql` (the first recreates tables that already
existed live; apply new ones by hand and show them first).

Client-side (IndexedDB, Dexie): campaign looks/angles/bank + queue in
`campaign/store.ts` (synced via `campaign/cloud.ts`), plain-cutter queue in
`media/jobStore.ts`. Sync pulls by `server_at`, which the function stamps before
the write commits, so each pull looks back `PULL_OVERLAP_MS` (2 min) and the read
point only moves forward (`pullFrom`/`readTo`); `applyRemote` keeps only newer rows.

## Env / secrets (names only)

Client: none (the function URL and the public publishable key are constants in
`campaign/cloud.ts`; the engine's address is typed in Settings and kept on the phone). Edge Function secrets:
`CUTTER_ADMIN_PASSWORD`; `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase. Engine (Railway
variables, `engine/engine/config.py`): `ANTHROPIC_API_KEY` (optional), `ALLOWED_ORIGIN`, `ENGINE_DATA` (`/data`),
`PORT`.

## Run, build, test

```
npm ci --ignore-scripts   # onnxruntime-node's postinstall needs a download; not needed for tests/build
npm run dev
npm test                  # vitest, jsdom (321 tests)
npx tsc -b
npm run lint              # oxlint
npm run build             # tsc -b && vite build -> dist/
cd engine && python3 -m unittest tests.test_engine   # the engine (needs ffmpeg + requirements.txt)
```
`tsconfig.tsbuildinfo` is tracked; `git checkout tsconfig.tsbuildinfo` after builds.

## Folder map

```
index.html / campaign.html     the two entry pages
src/main.tsx, App.tsx          plain cutter ("Cut only")
src/campaign/                  the campaign app (CampaignApp.tsx is the 2.4k-line shell)
  *View.tsx, *Editor*.tsx      screens: Batch, Posts, Campaigns, Bank, Settings, New post
  pipeline/plan/render/...     see render pipeline; cloud.ts = shared-login sync + sign-in
  store.ts, outbox.ts          local storage + upload queue
src/media/                     the plain cutter's engine, reused by campaign/: audio.ts (decode to 16 kHz mono,
                               levels), transcribe.worker.ts (the speech worker), ort.ts (its runtime from the CDN),
                               recovery.ts (decoder/encoder/storage failures told apart), silenceMath.ts
src/{report,leaving,opening,CrashGuard,UpdateBanner,VideoPicker,pick*}.ts(x)  shell helpers
src/{config,words,share}.ts    the server's address + key; the words both pages use; the share sheet
src/media/{workLock,stallWatch}.ts  one tab works at a time (Web Lock); a cut that stops moving fails, not hangs
                               decoder recovery for every render: clipParts.withDecoderRecovery (render.ts still
                               has its own loop); speech windows overlap 0.5 s in a pause-free stretch (silenceMath)
src/demo/                      demo mode for the guide (`?demo=1` on `npm run dev` only, never in a build): a pretend
                               server in front of fetch (server.ts), made-up data (world.ts, seed.ts, media/);
                               the guide itself in docs/guide/ (INVENTORY.md, the PDF and its source)
supabase/functions/cutter      login + shared-setup sync (Edge Function)
supabase/functions/postiz      posting, captions, scheduler, push (Edge Function);
                               slots.ts times, window.ts random times (also imported by the phone's
                               posting.ts/batch views), attach.ts late-account rules, batch.ts, hand.ts, caption.ts,
                               failed.ts (accounts a post missed: names, retry-accounts)
supabase/migrations            SQL (20260927 writes down the login/sync tables made by hand; not applied there)
supabase/config.toml           verify_jwt = false for both functions (deploy-server.sh says the same)
public/push-sw.js              service-worker push handler
engine/                        the engine on Railway (Python): engine/ its code, plateau/ Ilyan's files, tests/
```

## Gotchas

- Colours only as tokens (`index.css` top: dark in `:root`, light under `prefers-color-scheme` and
  `[data-theme='light']`); `theme.ts` sets `data-theme` and `tips-on`. An explanation (not a status) gets the class
  `tip` - hidden unless Settings, Show tips is on. A section's rows go on one card in a `.card-group` (Settings);
  a long list (Pause and daily limits) gets its own page opened from one row, not a block in Settings.

- Only one page runs at a time; never add a long-running second queue.
- Never auto-update the service worker (UpdateBanner owns reloads). The one other reload: a video that stops
  moving for 90 s (`CampaignApp` `watched` -> `StallError`) restarts the page once per video (`stallRestart.ts`
  `firstRestartFor`; `restartPage` waits while he types or picks, and for saves and outbox copies) - on an iPhone
  the video maker stays stuck for the page's life once it goes quiet, and unfinished videos are picked up on load.
- The campaign page scrolls as the document and `.tabbar` is `position: fixed` to its bottom. Never size a
  container to the screen (a fixed `inset: 0` frame, `100%`, `100svh`/`100dvh`): on iOS 26 the home-screen
  app (viewport-fit=cover + black-translucent status bar, WebKit bug 301108 - the status bar is now plain black to avoid it) reports those a status bar's
  height short, which left the bar a block up with a dead black strip under it. Only `100lvh` is the full
  screen there; the installed app's html/body are at least that tall so short screens reach the bottom.
  Changing the status-bar meta would fix it at the root, but iOS reads it only when the app is added to the
  Home Screen, and removing the app to add it again can wipe its storage (videos not yet sent with it).
- The edit screen (`EditScreen.tsx`) is CutsEditor with CaptionReview `embedded` under its buttons: one video
  (the cuts editor's), the captions drawn on it through `paintOver`, the phrases seeking and playing it through
  `CutsControl`. A cut change settles for 0.4 s, then the captions follow (`CampaignApp.followCuts`,
  `captions.withRestored`); leaving keeps cuts and captions in one write (`keepEdit`).
- Its Back (`onFinish(false)`) goes where the screen came from (`editRoundTrip.backFromEdit`): from the questions
  page (`answerQuestions` sets `fromQuestions`) back to it, for the round's videos still sorted, this one first,
  the hook answer as the video has it; from anywhere else (a set-up row's Edit, the raw Timeline editor, Edit
  again, Trybe's Edit - each clears `fromQuestions`, as does the questions page's own Back) to the list. On a
  kept edit (`day.picturesByHand`) the questions page lists the pictures as they are on the timeline
  (`questionPictures`/`questionSkipped`, from the `auto-p-`/`auto-b-` ids `autoOverlaysFor` gives): ticked off,
  their items come off the timeline; ticked on, they go back where `autoOverlaysFor` puts them. A new Goes to
  (`chooseFor`) takes what came up by itself for the old campaign off (`forNewPlace`), clears `picturesByHand`
  so the new campaign's come up, keeps his own items, and keeps left out (skipPictures/skipPops) what he had
  taken off.
- The timeline editor is laid out like TikTok's (`.cuts.tiktok`, dark whatever the phone's setting via
  `html.editor-dark`): its timeline is in seconds of the finished video - the kept parts back to back
  (`cuts.clipsOf`), the cut bits hidden; `scrollTo` and `onScroll` go between that and the recording's own clock
  with `outputTime`/`cuts.sourceAt`. Each clip is small frames (`filmstrip.useFilmstrip`, mediabunny `CanvasSink`
  once on open, JPEG data URLs) with his words under it; a tapped clip gets white arrows that call `trimPart`
  (outward brings cut footage back; a start being dragged holds the clips still - `ClipShift` - until the finger
  lets go). Bars (`Bars`) under it for the headline and each thing put on: its middle moves it, its ends change
  when it comes up and how long it stays (`onGrip`). The toolbar along the bottom (`ToolButton`) changes with what
  is tapped: clip -> Back/Split/Delete/Speed; the headline -> Done/Edit/Put back (nothing opens over the timeline -
  its bar's end stays free to drag; sized by pinching; his report 2026-12-15); a picture -> Done/Whole video/Delete;
  a video -> Done/Muted (Sound on)/Whole video (when its own length covers the video)/Delete; his words ->
  Done/Edit/Style/Whole video/Delete (Edit: `editWords`, typed on the video in `HeadlineTyping` like the
  headline's, a second tap too - `wordsTap`; Style: `panel` 'style', the row becomes Back + `HEADLINE_STYLES`);
  a sound -> Done/Volume/Whole video/Delete (Volume: `panel` 'volume', the row becomes Back + `.tl-volume`) -
  no box over the video or the timeline and no Starts/Ends (his report 2026-12-15); 'speed', 'style' and 'volume'
  go with what is tapped (`goesWithTapped`); the picked bar is always in sight - on one screen every row is
  (`rowLayout`, since 2026-12-16; it used to be slid into sight with `scrollTop`); nothing -> Overlay (its first choice Words:
  his own words), Sound, Extra edits (the row becomes Back/Pop-in/Zooms), Check N. One panel at a time: one
  `panel` state ('overlay' | 'sound' | 'speed' | 'extra'), so opening one closes the other; a clip, a bar or a
  thing on the video tapped closes it (its own tools come up), sliding the timeline doesn't (his ask 2026-12-15).
  The captions' sheet opens from its up arrow; the headline is picked on the video or by its bar.
- Sounds (the edit screen's Sound tool, `SoundPicker.tsx`): a `ManualPicture` with source `kind: 'sound'`
  (`manualPictures.SoundSource`: `from` bank - a music-bank song or sound effect by id, effect - one of
  `motion/sfx.makeSound`'s, phone - a file kept with the video like a picture of his, `ownFile`), so it is saved,
  undone and sent with the rest of `day.overlays`; `isPicture` leaves sounds out. In the editor: their own lane
  under the clips ("Add sound" when empty), heard while playing through hidden `<audio>` (`loadSound`). Made by
  `render.ts` `sounds` (placed like the motion graphics' sounds, `MomentPlacer`, cut to their seconds by
  `playedFor`), passed from `pipeline` `byHand.sounds` (`CampaignApp.byHandFor`/`soundFileOf`), and to the Cutter
  server in the talk order (`byHand.sounds`, files `snd-<song id>` / `ov-<job>-<id>`, `serverTalk`). The sound
  effects bank is the music bank's songs marked `sfx` (shared through the cutter function's `songs.ts`);
  `useMusicBank('songs' | 'effects')` keeps them out of every music picker.
- A clip's Speed (the clip tools' Speed: 0.5x-3x): the kept part itself carries it (`cuts.Part.speed`), so it goes
  everywhere the cut goes - the job's plan, the MakeOrder to the Cutter server. Every place that turns a raw moment
  into a finished one is speed-aware: `cuts.outputTime/sourceAt/clipsOf/keptLength` (the timeline and timer),
  `captions.cutTime`, `timeline.MomentPlacer.enterRange` (everything the render places), `motion/track`. Edits keep it
  (`splitAt`, `trimPart`, `noiseCuts.putBack/cutOut`); `joinParts`/`tidyParts` never merge parts at different
  speeds. The render (`render.ts`): each frame through `cuts.frameSlots` (sped up: dropped down to the source's rate;
  slowed: held over several output frames; Instagram's 23-60 fps kept), the part's sound read whole and stretched
  with its pitch kept (`timeStretch.stretch`, WSOLA), then into the joiner as usual. The editor plays a part at its
  speed with `playbackRate` and `preservesPitch`.
- CutsEditor and CaptionReview hold only their head row and the video at the top (`.review-top`, sticky);
  anything else there (the caption look, the headline, the picture picker) left no room on a phone.
- The edit screen's timeline editor is one screen that never scrolls (his ask 2026-12-15; `EditScreen` passes
  `fitScreen` and `approve` to CutsEditor, `fitScreen` to CaptionReview; the quick check, the editor without
  captions and the `cutsOnly` clip timelines keep the old page). `.cuts.fits` is `position: fixed; inset: 0`, a
  flex column: `.review-top` (head row, then the frame: `flex: 1`, its width from `aspect-ratio: var(--ar)`),
  the play row, the strip (`max-height: --strip-max`, `overflow-y: hidden`: every row of bars always in it -
  below), and
  `.tl-dock` (the toolbar, with Approve pinned at its right in the default mode). The rows never slide up or
  down (his report, 2026-12-16: "It should never be scrollable. It should be maybe zoomed out a little"):
  `rowLayout(rowCount, shared)` gives each row's height - three or fewer at full height (`ROW_H` 34, bars 28,
  the strip's room `ROWS_TOP + 3 * ROW_H + 8` as before: the same pixels); more, all thinner together to fit
  that room (four: 25 px), down to `ROW_MIN` (24 px, bars 20), then the ruler (`rowsH`) grows past the room
  and the video, which takes what the rest leaves, gets smaller - but never past half of `shared`, what the
  video and the rows share, measured as laid out (`sharedRoom`: the frame's room from its top to the bottom of
  `.review-top`, plus `rowsH`, less what the dock spills past the screen's bottom; a layout effect after each
  change of `rowsH` and each resize of the frame, skipped while typing, full screen or with the captions'
  sheet up): past it thinner still (`ROW_LEAST` 4). A screen with no room even for three rows (`shared` 0 or
  less) keeps the room for three, the toolbar no lower than three rows put it, and `sharedRoom` is null only
  while nothing is laid out (every box at 0): a video squeezed to nothing with the toolbar still on the screen
  is measured, its room less than nothing (tried hard, 2026-12-16: a window made short at once - turned, Safari's
  bars - was taken for "not laid out" and the rows kept squeezing the video out; on one too short even for
  three rows `shared` of 0 or less set no limit at all and the rows pushed the toolbar off the screen). Thin
  rows put `.rows-thin` and `--bar-h` on the section
  (bars, their words, pictures and ends, and "Add sound", sized from it); `--strip-max` is the ruler's own
  height then. The bar picked is no longer slid into sight (`scrollTop` is never set: nothing to scroll to).
  The panels (Overlay and Sound
  pickers, speeds, the note, Check N's list - built once as `speedsPanel`, `pickerPanel`, ... before the
  return) render in their old places outside fits mode and inside `FloatPanel` (`.tl-float`, `bottom: 100%`
  of the dock, its own scroll) in it; a new phone picture's name (the naming card) is the toolbar's own row
  there (`FloatPanel` `inRow`, the nav "Name it") - nothing over the timeline; `FloatPanel` sits on the keyboard while
  it is up (`CaptionSheet.useKeyboard`). Check N toggles `panel` 'checks' there (with only short noises cut it counts and
  opens them, unfolded - `listed`: the list is nowhere else on one screen); Extra edits counts as an open panel
  (`panel-open` hides the captions' arrow). Nothing under the toolbar:
  CaptionReview's part of the page sits in `.cuts-below` (no size; its up arrow is fixed, its sheet a portal; with
  every word under the headline - no phrases - the arrow and sheet still come, with the hook switch),
  with no "Captions" title, no Top/Middle/Bottom row (`fitScreen`) and no Approve foot; the edit screen no longer
  gets `clips` under the timeline - the video before/after is added at the timeline's own ends (see "The videos
  joined on, at the timeline's ends"). The sheet carries Approve in its head
  (`CaptionSheet` `action`), "Make it without captions" in its foot under the look, the "um"s cut under the
  phrases; while it is up the frame shrinks to about 45% of the screen so the sheet has room. The caption
  itself is dragged: `captionGrip.at(t)` (EditScreen: the caption up at that moment, its height and size) puts
  `.caption-hold` over it while still, moving it like the grip and keeping it on let go; a tap on it plays.
- The phrases themselves are not in the page: `CaptionSheet.tsx` puts them in a see-through sheet over the bottom of
  the screen (a portal on `document.body`, above every layer, the Batch check's too), half or three quarters of it
  (`captions.sheetTall`), closed and opened (`captions.sheet` on caption checks, open to start; `captions.sheetEdit`
  in the edit screen, closed to start, opened by its up arrow over the toolbar), on the
  keyboard while typing (`visualViewport`). Claude's check and the "to check" filter ride at its top; the list
  follows the playing phrase only while it is open. In the edit screen its foot (`CaptionSheet` `foot`, hidden
  while typing) holds the caption style and size and "Make it without captions", its head Approve (`CaptionReview` `lookInSheet`, passed by `EditScreen` only:
  the Batch clip check, Two of you, Motion graphics and Trial reels keep them under the video); over the dark
  editor the sheet takes the editor's purple and its segmented tokens (`html.editor-dark .caption-sheet`).
- Claude's caption check of a talking video (postiz `recheck-captions`) starts on the questions page, not the edit
  screen (`captionCheck.ts`, his ask 2026-12-15). `CaptionChecks` (one per session, CampaignApp) keeps one check per
  video + campaign + angle + phrases: `start` (the questions page: as it opens, again `START_AGAIN_MS` after Goes to /
  the headline emptied or written / the hook change what Claude reads, and on Next; at most 3 waiting their turn go at
  once, the one on screen first - `hurry`), `ask` (CaptionReview `onRecheck`: one on its way is the same request; no "Check
  again" button since 2026-12-15 - his ask: Claude checks as it opens), `asked` (what the edit screen's CaptionReview starts from - `asked.answered`: Claude's fixes put
  in and marked at mount, synchronously, since a settled promise awaited at mount batches `checking` off with the
  answer and QuickCheck's cards are never refreshed; `asked.waiting`: awaited instead of asked again, even on a video
  marked checked). Answers are put on the phrases there now by text (`marksFrom`, `answerOn`), so they survive a
  remount (cuts changed, hook switched) and a fix he undid stays undone (`seen`) - an answer still on its way too
  (`view`). A failed check is forgotten and asked again. CaptionReview drops an answer that lands after it unmounted
  (`alive`) - its onChange would write the old cut's words. Never paid for nothing: `start` first drops the video's
  checks still waiting their turn that are set another way (the hook on and off again in an Edit N), and starts none
  when a check of the same video and place has read every phrase already (`readsAll`: asked as they are, or written
  so by Claude - the hook switched off after it was read on; `asked` waits on that one); `drop` lets go of every check
  still waiting when neither the questions page nor the edit screen is open (CampaignApp), so an Edit N left at once
  sends no more.
- A change to a render function must keep preview and real frames on the same code.
- A finished video is copied to private storage the moment it is made; do not
  rely on the list for it. That copy is let go once Postiz has the video (`outbox.copyDone`: scheduled/error with
  a media URL, posted, rejected); Watch/Save/Add music then use Postiz's copy (`post.videoUrl`).
- Once a day the campaign page reports what it stores (`storageReport.ts`, `check`/`storage`). Safari's own
  errors ("EmptyRanges", "Script error.") are not reported as crashes (`report.safarisOwn`).
- `render.ts` is a *sibling* of `media/silenceCut.ts`; the plain cutter must
  keep working exactly as it did. Shared by both: `media/audio.ts` (the sound,
  decoded once), `media/transcribe.worker.ts` (one speech worker, `padQuiet` for
  the campaign page's quiet padding), `UpdateBanner.safeToReloadWith` (when a
  page may swap versions by itself), `media/recovery.ts` (decoder
  gave up -> fresh decoder from the last frame written, up to 4 times; waits for
  the page to be visible first). The plain cutter also cuts pauses-only when the
  speech model cannot start for memory (`App.tsx`, says so on the row).
- Postiz refuses browser calls and only takes MP4 (`toMp4.ts`).

## Edit again (Phase 5 / 4.1 / 3.2)

A finished *talking* video (plan present; not reaction, montage, batch, joined) is
not forgotten when made: `store.markMade` stamps `madeAt` and keeps its job row
(listen plan, captions, cuts, music) and raw recording for `EDIT_WINDOW_MS`
(2 h) - and for as long as its post hasn't gone out (`store.stillKept` with
`posting.goingOutJobs(lastPosts())`, at most `GOING_OUT_KEEP_MS`, 14 days; his ask
2026-11-13). `expireMade` removes older ones (on load + every 5 min). Made jobs are
never returned by `loadPendingJobs`, so they are not re-queued. A talking video made
on the Cutter server is kept the same way on the phone (`markMade` when the server
says it is made - it used to be forgotten at once, so it couldn't be edited).

Posts view shows "Edit again" beside Watch while the post hasn't gone out, and "Edit
as new post · Xh left" after, when the post's job is in `editableJobs()`.
`CampaignApp.editAgain` -> `store.reopenJob` (clears madeAt, `version`+1, `replaces` =
old post key, day.approved=false) -> caption review (with Cuts + per-video music).
Approving re-makes it; `sendToPostiz` sends under `postKeyOf(id, version)` (`id~2`)
after `retireOld` rejects the old post (unschedules in Postiz) - unless it already
posted, in which case a notice says the edit goes out as a new post. No server
change: reuses the `reject` action. Not yet covered: reaction/montage/batch videos,
and excluding a single bank picture from one video.

## Lip sync (`lipSync.ts`, `autoSync.ts`, `fixSync.ts`; Fix sync his ask 2026-12-04, sure-only after Emile's report 2026-12-17)

A recording saved from an app (no Camera-app tags: TikTok saves a video filmed with an effect with its picture
0.25-0.35 s late) has its lips read against its voice before it is made; Fix sync (Posts) reads any talking
video's recording when he taps it. The picture is moved by `render.ts` `pictureLag` (output frame at t = source
frame at t + lag; lag > 0 = picture late); cut, captions and sound are untouched.

- **Read** (`measureLipSync`): MediaPipe's face landmarker gives the mouth's opening on each frame (360 px wide),
  the voice's loudness is read on a 10 ms grid, for three 8 s stretches of a long recording or all of one up to
  26 s (`stretchesOf`; Fix sync, `harder`: six stretches, or all of one up to 50 s). `bestLag` slides the mouth
  against the voice (±0.8 s, 10 ms steps) and takes the best Pearson r over every stretch together - and in each
  piece on its own (a stretch; a recording read whole in pieces of about 6.4 s, three at least), from running
  sums per piece and shift.
- **Judge** (`judge`): `off` (moved) only with his face on 60%+ of frames, a fit of 0.40+ and 0.08+ better than
  in sync - the best fit within the lips' natural lead, -180..0 ms (`NATURAL_LEAD`, `inLead` from `bestLag`), at
  least the fit at no shift - the shift not within 150 ms of the search's end, and every piece's own shift within
  60 ms of the whole's (all of three, all but one of four or more; never on fewer than three - two agree by
  chance too easily); -180..+70 ms is `in-sync` (lips open a little before the sound - the clearly read reports
  sit at -70..+40 ms - and a room's echo, trailing the voice, leans the read earlier still); anything else
  `unsure`, with every rule that held it back in `held` (numbers that fell short rounded down, never shown as
  the bar). Why: the old rule (fit 0.25, 0.03 better, ±70 ms) moved Emile's fine videos by guesses that jumped
  -800..+630 ms from video to video; calibrated on made-up talk (no move on recordings with nothing to fix,
  steady delays of 150 ms late and 250-500 ms either way caught) and on every `lip sync` report (19 of the 27
  moves held back by their own numbers, the rest unless every stretch agreed) - `lipSync.test.ts`. The adversarial
  test (2026-12-17) widened in sync from -130 and measured the gain against in sync rather than no shift: lips
  80-120 ms ahead in an echoing room read -140..-200 ms (579 of 5,400 made-up recordings filmed in sync moved,
  now 1), and an echo can lift a side peak a syllable early, -0.3..-0.45 s, the same in every stretch - the size
  of Emile's moves. The price: a voice running 150 ms late (picture early) reads like the natural lead and is
  left as filmed; and in an echoing room a real delay is read up to 0.1 s early (moved the right way, by a
  little too much early or too little late).
- **Kept, never checked twice**: the shift decided is kept on the video, `day.pictureLag` (0 = as filmed), and
  rides in the plan (`CampaignApp.planFor`). The phone's make step checks only when it is undefined
  (`autoSync.syncCheckDue`, phase `syncing`); his Cutter server and the Two of you takes go through
  `autoSync.pictureLagFor` (the decided one, else the check now); the server tells the phone the shift it made a
  video with (`TalkSummary.made.pictureLag`), kept on the video. A Camera-app recording (or the Cutter's own)
  goes to the server as decided, 0 (`autoSync.orderPictureLag` in `CampaignApp.makeOrderFor`): the server's
  readable copy of an HEVC or HDR recording (`server/main.mjs` `readable`, ffmpeg into MP4) loses the Camera
  app's tags, so there every Camera-app video looked saved from an app and was checked.
- **Direction, proved** (2026-12-17, a real render in Chrome for Testing of a made-up recording whose frames show
  their own number, cut in two): with `pictureLag` +0.33 / -0.25 every frame of the finished video is the
  recording's frame at its moment + the shift, within a frame, on both sides of the cut; the sound is the same
  bit for bit whatever the shift.
- **Fix sync** (`fixSync.fixSyncAnswer`, `CampaignApp.fixSync`): reads harder, the same rule, and decides against
  the video's shift now (`store.madePictureLag`): sure and 40 ms+ different (`SAME_SHIFT`) - made again with it;
  sure and the same - says so, nothing made; not sure or in sync while it has a shift - the shift taken off,
  made again as filmed (0); not sure and no shift - left as it is. Its answer is kept (`day.pictureLag`, or
  `store.keepPictureLag` when it leaves a never-decided video as it is). Each check sends a `check`/`lip sync`
  report: the read, each stretch's shift and fit, what was done and why (`summary`).
- **Tried on a real iPhone** (2026-12-18: iPhone 17 on BrowserStack, Safari 26.5; his 3 raw Camera-app recordings,
  4K HEVC, 76-115 s, so in sync; a test copy's page ran the real `measureLipSync`, `judge` and `fixSyncAnswer`, the
  9af2207 rule on the same series, and each read again with the mouth moved ±0.15..0.5 s): the new rule moved none
  of the 6 reads; the old one moved 2 of the 3 automatic reads (-280 / +270 ms; IMG_2935's deeper read, face 99%,
  fit 0.48, is in sync); Fix sync took every wrong move off (5 of 5). His real face reads fuzzily - fits
  0.21-0.57, single 8 s stretches confidently wrong by 0.3-0.76 s, the 3-stretch automatic read wrong on 2 of the
  3 clips - so a real delay is mostly left as filmed: 1 of 21 needed moves made (Fix sync, 0.5 s late), none of
  0.15-0.3 s, none wrong; the old rule made all 24 on the good reads and 13 wrong ones on the bad. The made-up
  talk calibration above ("steady delays ... caught") does not carry over to his face. Looser rules scored on
  these reads and ~12,000 made-up ones: only "two thirds of 6+ pieces agree" (Fix sync's long reads) made no wrong
  move here, for one more real read, and it moved 2 of 4,320 made-up in-sync recordings - not shipped. Time on the
  phone for 4K: the automatic read 69-77 s, Fix sync's 144-164 s.

## Two of you (batch format `twin`)

Two takes from a locked tripod - him on the left, then him on the right - made into one conversation.
Dropped takes are read once (`twinDrop.readTake`: side by face position, words via `talkCaptions.talkWords`
kept on `BankFile.captions`, script match + `captionScript.fitToScript`, `filmedAt`, a tiny room picture)
and paired (`twin.pairTakes`, kept on `BatchFormat.pairs`); each take's sync is checked when a pair is made
(`autoSync.pictureLagFor`, moved only when sure - see "Lip sync"). `formatBank` gives the paired
left takes as the format's clips (once each) and `videoOf` adds `twin.right`. `twinRender` builds the
conversation (`twin.pairTurns` + `twin.conversation`: per-shot source spans for each side), composites the
halves at `seamColumn` with a soft join and brightness match, mixes only the talking side's voice under the
song, and draws captions (phrases per turn), headline, his texts and overlays. The Cutter server makes them
like any batch video (the right takes travel in `bank.reactions`).
