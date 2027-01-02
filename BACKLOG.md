# Backlog and progress

This is the handoff doc. Read it first when picking this work up, and update it at the end of every iteration. [README.md](README.md) explains how the game works and how to run it. This file tracks where the work stands.

## How to resume

1. `git log --oneline` shows what landed. Work happens on short `iter/<topic>` branches that merge into `main` when `just check` passes.
2. Serve the game:
   - `just serve` (localhost) for the Playwright tools.
   - `just serve-tailnet` so Jono can play at **http://lute:8123** over Tailscale. He is usually not on localhost.
3. `just check` runs the unit tests, then plays every board's golden solution in Chromium. It must print `no page errors`.
4. Pick the top item under **Next** and keep the iteration small. Jono tests by playing, so show him the result before stacking more changes.

## Working agreements with Jono

- This is a hobby project, browser only, and not for sale. Boards should be "not too hard, not too easy".
- 3D isn't doing much for us. The diorama was removed, and the game stays flat 2D.
- Committing and branching are fine without asking.
- **From 2027-01-01 evening (supersedes the next line): new levels are welcome again when the look/mobile ideas run dry.** Jono: "If you're running out of ideas, you can make new levels." New boards still go through the solver checks (golden solution, zero one-take cheese, key-step counts via `just audit`). The repo is licensed GPL-3.0-or-later.
- **From 2027-01-01 afternoon (superseded above): no new levels.** Focus on making it look awesome and on mobile UI (stack the sidebar differently if needed). Queue items that add boards are cancelled, and new mechanics that need a board wait.
- **From 2026-12-31 night: keep building until tokens run out.** Jono wants it to *look cool*. New levels (after the first 5), new mechanics and UI work are all welcome. When the queue runs dry, generate new ideas, score them, and build the best one. Mobile stays in **Later** until he asks.

## Implemented

- A deterministic fixed-step sim with marble vs. walls, planks, trampolines and seesaws. It includes ghost replay with the arming rule, and ghosts only touch parts from their own take.
- The take flow: run, then keep as ghost or redo, plus undo ghost. Your last try shows as a faint line after redo.
- Parts: plank, long plank, trampoline (restitution 0.8), and seesaw (lopsided 90/45 in the tray; level seesaws can have any arm lengths).
- Glass pane (`tallies`): shatters after N different marbles touch it; cracks per touch, `glass n/N` label, shard burst on break.
- Mute pads (`mutes`): a later take's marble entering MUTE k silences ghost k for the rest of the run (no collisions, plates, glass or ★). `mutedAt` and `mute` events in the run result; the ghost puffs and fades to a dashed outline, its voice is cut with a thump, its lane goes quiet. Board: Step Aside.
- Delay gates (`gates[].delay`, ticks): the gate follows its plates `delay` ticks late; a glowing press travels along the gate from its plate end; label "gate: A · 1.5s delay"; a marble resting at one with a press on its way keeps the run alive; editor stepper (none, 0.25–2 s), `gd` in `#custom/` links; a one-time tip and early/late miss reasons. Board: Slapback.
- A ghost push can never carry the live marble across a wall (it used to squeeze you through when a ghost settled into your corner).
- Stars: `par`, `star` token and a tested `starSolution` per board; result card checklist; picker shows stars and a total. Star spots were chosen with `tools/starfind.mjs` (4–15% of key-step solutions pass through them).
- Look: blueprint-grid background, drop shadows and a shine on walls and parts, wood grain on planks and seesaws, metal seesaw stand with a bolt, trampoline frame, animated striped goal, marble shadows. The canvas renders at devicePixelRatio (max 2).
- Conveyor part: a one-way strip running a→b, so rotation sets direction; ⇄ reverses. Level `belts` supported. Animated chevrons.
- Placement rules: on screen, clear of the spout, and seesaws can't swing into walls or parts.
- Boards: First Take, Boing (trampoline), Hold the Door, Catapult, Billiards With Yesterday, Uphill (conveyor), Pinball (bumper), Knock Twice (glass), Third Time Lucky (glass ×3), Wormhole (portal), Relay (3-take chain), Playground, and many more since (the picker lists them all; the session log has each one's design and audit). Each has a golden solution and demo captions.
- UI:
  - A status line with the next step, and a result card with action buttons.
  - A how-it-works panel and legend. The live marble is always white; ghosts use their take's colour.
  - Drag or click-click from the tray, with canvas-rendered part icons.
  - Select, then edit: clicking one of this take's parts shows ⟲ ⟳ ⇄ ✕ buttons above it (⇄ appears only for seesaws). Rotation skips angles where the part may not go.
  - The short arm of a lopsided seesaw has a weight drawn under it.
  - The goal flashes bright once it's reached, so touching it and bouncing back out reads as a win; that's the rule for now. A "takes" caption sits by the take dots, and hovering a locked part shows "🔒 locked (take N)".
  - Board picker overlay (opens on first load, ▦ Boards / B, ◀ ▶ in the header): thumbnails, solved tick, best parts and takes (`localStorage` `overdub.best`).
  - Timeline under the board during and after a run: play/pause (P), drag or , . to scrub, markers for ghost arming (rings), ghost hits, seesaw slams, glass, star, portal and goal.
  - Sound: a scale and root per board, softer sine+triangle plucks through a lowpass, a generated-impulse reverb, and a 🔊/🔇 header button (remembered). Not yet checked by ear.
  - Share links: 🔗 Share takes (and on the solved card) encodes every take's parts into the URL hash; opening the link replays the kept takes and leaves the current take ready to run. Falls back to a selected text box where the clipboard API is missing (plain http over Tailscale).
  - Level editor (`src/editor.js`, codec in `src/custom.js`): draft boards, ▶ Test in the normal play UI, verified `#custom/` share links with the maker's solution, ✎ Remix. Custom solves never touch `overdub.solved`/`overdub.best`.
  - Encore: on a solve with a decisive ghost moment (ghost hits you, slams a seesaw, or breaks glass), a ¼-speed letterboxed replay whose camera follows the midpoint of that moment and your marble; click or any key skips; 🎬 Encore on the card replays it. `game.finish()` and demo mode skip it.
  - First-run coach: on First Take (until solved) a dashed plank outline at the golden spot with "drag a plank here", a pulsing tray button, then a pulsing Run button; on multi-take boards the Keep button pulses until Hold the Door is solved.
  - Title screen: the picker has a gradient OVERDUB title and tagline, and on first load the board behind it loops golden solutions (catapult, relay, knock-twice, billiards, wormhole, uphill) silently, encores included, without touching saved progress. Closing the picker returns to the board you had.
  - Demo mode: captions, input blocked, Esc stops, restore your attempt.
  - Juice (`src/fx.js`): sparks on hits (coloured by marble), a comet tail on the live marble, a ring when a ghost arms, shake and flash when a ghost slams a seesaw or hits you, pink rings on trampoline bounces, goal confetti. Effects have a per-marble cooldown so resting contacts don't spam.
- Tooling:
  - `tools/solve.mjs`: a brute-force single-part solver, used for solvability, cheese and difficulty.
  - `just audit`: solution counts for each board's key step. Physics constants live in `TUNING` in `src/sim.js`, and the audit can override them.
  - `tools/shots.mjs`: a Chromium run of every board.
  - `tools/moment.mjs <board#> <event> [ticks after]`: screenshot just after the first event of a kind (goal, echo-hit, ghost-seesaw, bounce), for checking effects.
  - 26 node tests, including the ghost-rule invariants and regression tests for the seesaw bugs.

## Overnight loop: one iteration per wake-up

1. `cd /home/jono/src/agame && git status`. If an `iter/*` branch has uncommitted work, finish it or stash it, and note that in the log.
2. Make sure both servers are up:
   - `curl -s 127.0.0.1:8123` and `curl -s "$(tailscale ip -4)":8123`.
   - If either is down, restart it with `python3 -m http.server 8123 --bind <addr> --directory /home/jono/src/agame`, backgrounded.
3. Take the top unchecked item from the **Overnight queue**. Branch `iter/<topic>`, and keep the item small enough for about 20–40 minutes.
4. Build it. Add or extend tests for sim changes. New boards need a golden `solution` with `notes`, one-take cheese of 0 (where the board has more than one take), and key-step solutions between about 40 and 600 from `just audit` (add the board's key step to `STEPS` in `tools/audit.mjs`).
5. Run `just check` until it passes. Screenshot the change (`tools/shots.mjs`, or a small Playwright script), **look at the PNG**, and fix anything ugly or confusing.
6. Commit, then merge into `main` with `--ff-only`. Tick the item, add one line to the **Session log**, and update **Implemented**.
7. If the queue is empty, brainstorm 5 ideas under **Idea pool** and score each 1–5 for fun, fit with ghosts, looks cool, and cost. Queue the top 2.

## Overnight queue (top first)

- [x] **Juice pass 1.** Impact sparks (small particles at hits, coloured by what was hit). A brighter glowing trail behind the live marble. A short screen shake and flash when a ghost slams a seesaw or hits you. Confetti burst and chime when the goal is reached.
- [x] **Level select screen.** A grid of board cards with a mini-render thumbnail of each board, a solved tick, and the best parts count. It opens on first load and from a header button.
- [x] **Tally glass pane** (new mechanic). A glass wall that shatters once touched by N *different* marbles (live plus armed ghosts) in one run. Show N−touches as cracks. Add a board that teaches it (2–3 takes).
- [x] **Stars and par.** ★ solve, ★ at par parts, ★ a marble (ghosts count) grabs the board's star token. Shown on the result card and in the picker.
- [x] **Art pass 1.** Warm "workshop" look: wood-grain planks, a coiled trampoline spring, a metal seesaw with bolts, and a subtle blueprint-grid background. Keep the ghost colours readable.
- [x] **Conveyor belt** (new mechanic). A static segment that adds tangential speed. Add a board.
- [x] **Two new boards**: Relay (3-take ghost chain) and Boing (trampoline intro). A seesaw-counterweight board (a resting ghost pins a seesaw, since it has infinite mass) is still in the idea pool.
- [x] **Portal pair** (new mechanic): level portals, round, same velocity out, two-way. Board: Wormhole. Player-placed portals are a possible follow-up.
- [x] **Timeline scrubber.** A slider under the board during and after a run to scrub ticks, with markers where a ghost arms and where ghosts hit things.
- [x] **Sound pass.** Softer tones, a pitch-snapped scale per board, subtle reverb, a mute toggle in the UI.
- [x] **Share link.** Encode the board plus the parts of each take into the URL hash, and load from it.
- [x] **Firefox determinism check.** `tools/determinism.mjs` (part of `just check`): Firefox differed on 15 of 20 recordings until the sim stopped using `Math.hypot/sin/cos`; now bit-identical.

### Queue 2 (scored 2026-12-31 night: fun, fits ghosts, looks cool, cheapness; each 1–5)

- [x] **Ghost afterimages** (3,5,4,5 = 17). Solid ghosts leave short fading echoes of themselves, so ghosts read as "recordings".
- [x] **Encore** (4,5,5,3 = 17). On a solve, replay the winning run in slow motion around the decisive ghost moment, with all takes' trails lit up. A "the machine works" payoff.
- [x] **More boards** (5,5,3,3 = 16): Counterweight (a resting ghost pins a seesaw), a conveyor + ghost board, a glass pane that needs 3 marbles over 3 takes, a portal + ghost-hit board.
- [x] **Bumper** (4,3,4,4 = 15). A round fixture that kicks the marble away faster than it arrived. Add a board.
- [x] **First-run coach** (4,4,3,3 = 14). On First Take, a pulsing arrow from the tray to a good spot, then to Run. On Hold the Door, a callout when the first take ends: "Keep it. It becomes a ghost."
- [x] **Title attract mode** (3,3,5,3 = 14). The board picker's background plays a golden solution in a loop, dimmed.
- [x] **Level editor** (5,4,3,1 = 13). Walls, plates, gates, goal, spout and tray; share custom boards as links.

### Queue 3: fresh-eyes review fixes (2027-01-01; raw review in the workflow journal, summary here)

- [x] **9 UI bugs** (bug hunter): watching or loading a share link saved a solve; leaving mid-encore lost the solve; a share link with an early winning take mixed takes and froze the render loop; `?level=abc` and corrupt localStorage broke startup; Enter/Space hit focused buttons and the share input; Esc/B during an encore; replay left the header stale; huge share angles. All covered by `tools/uitest.mjs`.
- [x] **Result card**: it sits bottom-centre over the goal on 8 boards and its 5 buttons wrap to 2–3 lines. Move it off the action, stop wrapping, drop Share from it (the sidebar has it).
- [x] **Say why**: a miss card gives no reason (no parts placed / fell off / stopped at a shut gate / glass n of N); "Take recorded." on 1-take boards; keeping a take that ended off plate A gives no warning; rejected drops silently go back to the tray; no-build zones are unlabeled.
- [x] **Parts crossing fixed walls** are accepted (validPlacement only checks seesaws). Block it, then re-run `just audit` and the tests, since goldens and counts may move.
- [x] **Text diet**: hints of 4–5 lines; HOW IT WORKS always open and repeating the hint; Catapult/Wormhole don't say "take 1 needs no parts".
- [x] **Picker**: the attract loop is invisible under the dim and blur; the second row is cut off at 720px; unsolved boards' dim ★★★ read as earned.
- [x] **Board set**: Playground repeats Hold the Door; Third Time Lucky reuses Knock Twice's geometry; Relay reuses Billiards; Pinball's par star is free (par 2, golden uses 1). The level reviewer is proposing replacements.

### Queue 4 (scored 2027-01-01: fun, fits ghosts, looks/sounds cool, cheapness; each 1–5)

- [x] **Loop-pedal layers** (4,5,5,4 = 18). Each take gets its own instrument (live = soft piano, ghost 1 = marimba an octave down, ghost 2 = glassy bell, ghost 3 = plucked bass), panned by x. Ghost hits play at full voice once armed, quantised lightly to a per-board pulse, so a 3-take solve plays back as a layered loop. The name finally pays off.
- [x] **Scaffolding** (5,5,4,3 = 17; replaces "ghost glass", which can't work: a ghost replays its live path, so a ghost-only wall would be passed through while recording). Board walls that exist only in take 1 (`scaffold`), and walls that only arrive from take 2 (`later`). Ghost 1 keeps bouncing off scaffolding that's gone; later walls block you but not the ghosts recorded before them.
- [x] **Fan zone** (3,3,4,3 = 13). A rectangular air current that pushes marbles one way. Visible streamlines. Ghosts get pushed identically (they replay), so it's a pure board piece.
- [ ] ~~**Daily remix**~~ (demoted: shuffling a tray can make a board unsolvable; revisit as a seeded 'challenge' over solver-verified variants) (3,3,3,3 = 12). A date seed picks a board and shuffles its tray; share your parts count.
- [x] **Tick medals** (2,2,2,5 = 11). Show the solve time in ticks on the card; a per-board gold time.

### Queue 5 (scored 2027-01-01 02:00: fun, fits ghosts, looks cool, cheapness)

- [x] **Editor: new pieces** (4,4,3,3 = 14). Scaffolding, fans, fixed seesaws and belts in the editor palette (format, sanitizer, codec, tools).
- [x] **Editor: my boards** (3,3,3,3 = 12). A list of saved drafts instead of one.
- [x] **Hold the Door tightening** (3,3,2,4 = 12). Take 2 has ~2400 solutions; a roof or no-build strip so "catch it above the old plank" actually has to be learned.
- [x] **Mobile pass** (4,2,3,2 = 11). Stacked portrait layout with a take bar under the board, landscape side column, result card as a sheet, finger-size handles and scrubber, touch drag and tap-to-place from the tray; phone uitests and `tools/mobile-shots.mjs`. Still to do: a check on real phones through `http://lute:8123`, and status text that still names keys (Space, F, P) on touch.

### Queue 6 (scored 2027-01-01 02:05)

- [x] **Boards for the new pieces** (5,5,4,2 = 16): Memory Lane (ghost 1 rides vanished scaffolding and knocks you), Crosswind (a plate-powered sideways fan), Belt Relay (a conveyor and a ghost). Designed by a 3-agent workflow, solver-checked.
- [x] **Encore video export** (4,3,5,3 = 15): record the encore with `canvas.captureStream()` + MediaRecorder and offer a .webm download, so a machine can be shared as a clip.
- [x] **Take lanes** (3,5,4,3 = 15): after a solve, a strip under the board with one lane per take and its hits as notes — the loop-pedal layers made visible.
- [x] **Accessibility** (3,2,2,4 = 11): colour-blind-safe take colours (shape or pattern per take), `prefers-reduced-motion` turns off shake/flash.

### Queue 7 (scored 2027-01-01 04:30: fun, fits ghosts, looks cool, cheapness)

- [x] **Machine poster** (2,4,5,4 = 15): 🖼 Poster on the solved card saves a PNG of the board with every take's full trail in its colour, the parts, the board name, parts/time/stars: the whole machine in one still.
- [x] **Mute pad** (4,5,3,2 = 14): a board pad that erases a ghost for the rest of the run when the live marble touches it, so a ghost that helped early can be got out of the way later.
- [x] ~~**Encore zoom**~~ (already there: the encore eases in between the ghost and the live marble) (2,4,5,3 = 14): the encore eases the camera in on each ghost-hits-you moment, then back out.
- [x] **My boards in the picker** (3,1,4,4 = 12): your saved boards as cards (thumbnail, ✓ if solved) in a row at the end of the picker.
- [x] **Playground seesaw purpose** (3,2,2,4 = 11): a ledge only a seesaw launch reaches, or call the seesaw optional.

### Queue 8 (scored 2027-01-01 05:30: fun, fits ghosts, looks cool, cheapness)

- [x] **Hint ladder** (4,3,3,4 = 14): after 3 misses on a take, the miss card offers 💡 Nudge: a soft glow over the area where the golden solution puts this take's part (not the exact spot). A second ask shows the part's outline. Keeps boards from being too hard without spoiling them.
- [x] **New-piece tips** (3,3,4,4 = 14): the first board with scaffolding, fans, belts, portals, glass or plates shows a one-time tip card about that piece, pointing at it on the board.
- [x] **Ambient bed** (3,3,4,3 = 13): a quiet drone pad per board that swells in the take's key when ghosts arm, so the loop-pedal sound has a floor.
- [ ] ~~**Chapters in the picker**~~ (dropped: five header rows push 21 boards off one screen at 720px, and chapter breaks don't line up with 7-column rows) (2,2,3,4 = 11): group boards under headers (Basics, Ghosts, Plates & gates, Air & belts, Finale).

### Queue 9 (scored 2027-01-01 06:30: fun, fits ghosts, looks cool, cheapness)

- [x] **Ghost scrub in build mode** (4,5,4,3 = 16): the timeline stays up while you build a later take and previews the kept ghosts (and your last run) at any moment; ▶ plays the preview.
- [x] **Build-mode undo** (3,2,1,4 = 10): Ctrl+Z / Ctrl+Shift+Z for placing, moving, rotating and removing parts in the current take.
- [x] **Difficulty dots** (2,1,3,4 = 10): ●●○○○ on picker cards from the audit's key-step counts (fewer solutions = harder), so players can pick their level of challenge.

### Queue 10 (scored 2027-01-01 08:00: fun, fits ghosts, looks cool, cheapness)

- [x] **Editor: mute pad tool** (4,4,3,4 = 15): the draft format already carries `mutes`; add the palette tool (box, pick which ghost it mutes) so player boards can use it.
- [x] **Machine story** (3,5,3,4 = 15): the solved card tells what the ghosts did, from the run's events: "ghost 1 held plate A for 2.3 s · ghost 2 knocked you at 4.1 s · glass broke at 5.0 s".
- [x] **Harder mute board** (5,5,3,2 = 15): a second mute board where the pad is off the path or a trap, or ghost 2 replays a mute of ghost 1. Next board workflow.
- [x] **Living title** (1,3,4,4 = 12): the OVERDUB title on the picker pulses with the ambient bed / attract run's hits, like a level meter.

### Queue 11 (2027-01-01 09:00)

- [x] **Fresh-eyes review 2** (workflow wf_6253bc23-073): 4 reviewers (play UX, editor, visuals/audio/a11y, code) + adversarial verifiers over tonight's features; fix the confirmed findings, high first. Left for later: canvas label collisions (ghost labels over glass/scaffold/zone labels), card/tip scaling on short windows, warning when erasing a plate rewires gates/fans.

### Queue 12 (scored 2027-01-01 10:00: fun, fits ghosts, looks cool, cheapness)

- [x] **Your machine on solved cards** (3,5,5,4 = 17): a solved board's picker thumbnail shows your last winning machine (parts + every take's path, re-simulated).
- [x] **Watch shared runs** (3,4,4,4 = 15): a share link plays the sender's winning run from the start (then the encore) instead of jumping to the result.
- [x] **Stats strip** (2,1,3,4 = 10): total solves, stars, best times beaten, takes kept, under the picker header.
- [x] **Solution gallery** (3,3,3,1 = 10): after solving, flip through a few other solver-found solutions.

### Queue 13 (scored 2027-01-01 14:00: fun, fits ghosts, looks cool, cheapness)

- [x] **Delay gate** (4,5,4,2 = 15): a gate with `delay` ticks opens that long after its plates are pressed and shuts that long after they're released, like a delay pedal. It gets a fill meter on the gate, an editor stepper, the codec and a solver-checked board. Agent in a worktree.
- [x] **Loop-pedal HUD** (2,4,5,3 = 14): a small circular looper beside the TAKES dots. Each kept take is a coloured ring, a playhead sweeps during runs, and rings flash when their ghost arms or mutes.
- [x] **Review 2 leftovers** (1,2,3,3 = 9): canvas label collisions (ghost labels on glass/scaffold/zone labels), card/tip scaling on short windows, a notice when erasing a plate rewires gates/fans.
- [ ] ~~**Counterweight**~~ (dropped, already emergent: `collideSeesaw` with invMass 0 corrects `s.a` out of any overlap with a ghost every tick, so a ghost resting on an arm pins the seesaw at its recorded pose, and a live marble on the other arm can't lift it. A board could use that as-is) (4,5,3,2 = 14, from the pool): a ghost resting on a seesaw pins it, so the next take gets a fixed ramp. Needs sim work and a board.

### Queue 14 (2027-01-01 08:00)

- [x] **Fresh-eyes review 3** (workflow wf_4b3f6b3f-be6, script /tmp/wf-review3.js): 4 reviewers + verifiers over the morning's features; fix confirmed findings, high first. Play and visual high/medium findings are fixed. Editor mediums are on an agent branch. The lows are still open (list in /tmp/review3.json).
- [x] **Mobile pass** (Jono asked 2027-01-01; merged, with portrait and landscape phone layouts, mobile-shots in `just check` and phone uitests): layout under 900px with the sidebar stacked under the board, a sticky take bar, a scrolling tray, tap-sized handles, and phone-viewport uitests. Agent branch in progress.
- [ ] ~~**Counterweight board**~~ (cancelled 2027-01-01: no new levels) (4,5,3,3 = 15): a board built on the emergent pin, where ghost 1 rests on a fixed seesaw arm so take 2 gets a fixed ramp. Workflow wf_a9a74352-86d (script /tmp/wf-counterweight.js); add it with `just addboard`, then audit and gallery.

### Queue 15 (ideation workflow wf_1b43be6d-0bd, judged 2027-01-01 09:00: fun, fits ghosts, looks cool, cheapness; full build plans in /tmp/queue15.json)

- [ ] ~~**Hold pad: freeze an old ghost mid-flight**~~ (cancelled 2027-01-01: needs a board. The WIP sim, render and codec are kept at tag `archive/hold-pad-wip`) (5,5,4,3 = 17): This is the Sustain pad from the Later list and the starred BRAINSTORM idea, finally built. It keeps the ghost rule, and the mute pad gives an almost line-for-line template (mutedAt at sim.js:295/440/477, mutedAt(k) at main.js:1319), so it is the strongest new mechanic that fits in an hour.
- [x] **Tape-echo sends: older takes sound further away** (2,5,4,5 = 16): It's the 'echoes replay through a tape-delay filter' line from BRAINSTORM, which was never built (main.js has no createDelay). It changes audio only and makes every existing board sound like an overdub stack without touching the sim or the hashes.
- [x] **Tape-reverse takes** (4,5,5,2 = 16): It's the boldest take on the loop-pedal theme: a ghost runs backwards, starts where it ended and holds a plate at tick 0. It adds a new lever with no duplicate in the backlog. The sim seam is small because echoVel derives velocity from frame differences, though main.js plumbing and the board make it tight.
- [x] **Toggle plates: every arrival flips the door** (4,5,3,3 = 15): Parity across takes makes each added ghost matter in a new way, since a helpful ghost can shut your door. It reuses the plate, gate and fan pipeline as it is, fits the ghost rule through the unarmed-entry exclusion, and no one has tried it yet.
- [x] **Varispeed takes: double-time and half-time ghosts** (4,5,4,2 = 15): It's the loop pedal's octave switch, and a principled way past the Findings' dead end that a ghost knock can't lift you above the spout. It shares the playback seam with Tape-reverse, so it is cheap if that lands first and about an hour if it doesn't.
- [x] **Struck parts ring: planks and seesaws shiver like plucked strings** (3,3,5,3 = 14): It's render and audio only, so the hashes are untouched, and it answers Jono's 'make it look cool' directly. A 3-take machine reads as an instrument being played in each take's colour. It narrowly beats Wobble fan, which risks showing mostly red strands on fragile goldens.

### Queue 16 (scored 2027-01-01 afternoon, after going public: fun, fits the look/mobile brief, looks cool, cheapness)

- [x] **App icon, install manifest and link preview** (2,5,4,5 = 16): the repo is public and the game is on Pages, but the tab shows a blank icon, a shared link has no preview card, and phones can't add it to the home screen as an app. An SVG icon (the looper's take rings round a marble), PNG sizes and a social card rendered by a tool, a web manifest and Open Graph tags.
- [x] **Per-theme sound kits** (4,4,4,2 = 14): Steampunk clanks and hisses, Studio synth blips and tape hiss, Chalk taps and squeaks. Same events, so hashes stay put; the voices live beside each theme.
- [x] **Phone haptics** (3,4,2,5 = 14): a short buzz when a ghost arms, a double buzz on the goal, via `navigator.vibrate` (Android only; iOS ignores it).
- [x] **Full-screen play on phones** (3,4,3,4 = 14): a ⛶ button in landscape that requests fullscreen so the browser bar stops eating the board.
- [x] **Theme crossfade** (2,3,4,3 = 12): switching themes dissolves the old look into the new over 300 ms instead of snapping.

### Queue 17 (scored 2027-01-01 evening, while Tape-reverse is in review: fun, fits the brief, looks cool, cheapness)

- [x] **Animated demo in the README** (2,4,5,4 = 15): the public repo shows stills only; a short looping GIF of Quartet's final take (four ghosts and you) says "loop pedal" in three seconds. A tool records it with Playwright and encodes it with ffmpeg, so it can be re-rendered.
- [x] **Colour-blind check** (2,4,2,4 = 12): a tool that simulates deuteranopia/protanopia/tritanopia on each theme's take colours and fails if two takes become hard to tell apart (the shapes already help; this guards the colours).
- [ ] ~~**Board spotlight in the picker**~~ (dropped: the picker's stats strip already has a Next unsolved ▶ button, and replaying an unsolved board's machine would show its solution) (3,3,3,4 = 13): the picker's top card shows one unsolved board with its machine replaying, so a returning player has a next step.
- [x] **Theme-aware loading splash** (2,2,4,3 = 11): the first paint shows the theme's backdrop and the icon instead of a blank page while modules load.
- [x] **Ghost count in the share card** (2,3,2,5 = 12): the solved card's share text says how many ghosts your machine used.

### Queue 18 (scored 2027-01-01 night, with sound kits and toggle plates running as workflows: fun, fits the brief, looks cool, cheapness)

- [x] **Editor reverse control** (3,4,2,4 = 13): Rewind shipped with reverse settable only by links and code; a Backwards toggle per ghost under the editor's Rules.
- [x] **Offline play** (2,4,1,4 = 11): the manifest makes Overdub installable but nothing let an installed copy open without a network. A network-first service worker keeps the last copy of every file.
- [x] **Label leftovers** (1,3,3,4 = 11): Relay Race's fan caption is cramped, Chord's plate B tag touches "gate: A", and Studio's REC tag can overlap the goal meter.
- [x] **Keyboard-only play pass** (2,3,1,4 = 10): place, rotate and keep with the keyboard alone (tray keys, arrow-key nudging of the held part, Enter to drop), checked by a uitest that never touches the mouse.
- [x] **Stale branch tidy** (0,2,0,5 = 7): about 40 merged `iter/*` branches; delete the merged ones (they are all on main), keep tags.

### Queue 19 (scored 2027-01-01 night, three workflows running: sound kits, toggle plates, a second reverse board)

- [ ] ~~**Hint ladder**~~ (dropped: it exists. After a few misses the card offers 💡 Nudge, a glow near the maker's part, then 💡 Show the part, a dashed outline) (3,4,2,3 = 12).
- [x] **Second reverse board** (4,5,3,2 = 14): Rewind is the only board with reverse takes. A 3-take board where reversal meets another piece (a forward and a reversed ghost on one plate, or a reversed ghost climbing back up to meet you). Running as workflow wf_ba5e733a-286.
- [x] **Picker filter** (2,3,2,4 = 11): with 31+ boards, a returning player wants Unsolved or Missing ★ at a glance: a small segmented control in the picker header that dims the rest.
- [x] **Varispeed takes** (workflow wf_eac9dbb0-e50: build, review, fix; merged 2027-01-01 night).
- [x] **Ghost label vs the latch** (0,2,2,4 = 8): on Light Switch the ghost 1 label can sit on switch A's latch mid-run; ghost labels should avoid latches like they avoid the marble.

### Queue 20 (scored 2027-01-02 early, everything above is running as a workflow: fun, fits the brief, looks cool, cheapness)

- [x] **New-board ribbons** (2,4,3,4 = 13): the game is public and still growing (Rewind, toggle plates and a second reverse board this week). A returning player should see which boards are new since their last visit: a NEW ribbon on the card until they open it, a count beside the progress, and the new boards in the title screen's attract loop.
- [x] **Attract loop for new mechanics** (folded into New-board ribbons): the title loop has never shown Rewind.
- [ ] ~~**Screen-reader result announcements**~~ (dropped: `#status` and the card text are already `aria-live="polite"`) (1,3,0,5 = 9).
- [x] **Audible keep in Space** (2,4,1,5 = 12): found by the sound-kits builder. Space's three "print" notes on keep played at velocity 0.5 (about −79 dB), so the keep the README describes was silent.
- [ ] **Perf gate in check** (0,3,0,4 = 7): `just perf` reports frame times but nothing fails on a regression; a budget in `just check` would catch a slow theme hook. Later: needs stable numbers on this machine first.
- [x] **Theme-aware board-picker cards on phones** (1,2,3,3 = 9): the filter and stats strip grow chunky under coarse pointers; a compact phone layout. Later.

### Queue 21 (scored 2027-01-01 evening, two workflows running: fun, fits the brief, looks cool, cheapness)

- [x] **Landscape picker compaction** (1,4,3,4 = 12): the portrait phone picker fix didn't reach landscape phones, where the board grid started 200–250px down a 375px screen. Same one-row stats for returning players, and the picker heading hidden on small landscape phones.
- [x] **Drop the prototype label** (0,3,1,5 = 9, asked by Jono): public on Pages with 21+ boards and four themes, it's past being a throwaway.
- [x] **Toggle + reverse board** (folded into Boards batch 1) (4,4,3,2 = 13): a reversed ghost un-flips a switch it flipped going forward. After the second reverse board and varispeed land.
- [x] **README screenshot refresh** (0,3,4,4 = 11): the README grid predates toggle plates, Rewind and the new picker.
- [x] **Haptics on toggle flips** (2,3,0,5 = 10): a short `navigator.vibrate` on phones when a switch latches, behind the sound toggle.

### Queue 22 (scored 2027-01-01 night, queue empty, reverse board workflow running: fun, fits the brief, looks cool, cheapness)

- [ ] ~~**Browser bar follows the theme**~~ (dropped: `apply()` in `src/themes/index.js` already sets `meta[name=theme-color]` to the theme's page colour) (1,4,3,5 = 13).
- [x] **Machines play on touch screens** (2,4,4,3 = 13): a solved card's machine only played on hover, which phones can't do. On touch, the first solved card wholly on screen plays, one at a time.
- [x] **Themed confetti** (2,3,4,3 = 12): the goal confetti is the same squares in every theme; brass gears and steam in Steampunk, tape snippets in Studio, chalk dust in Chalkboard, via a theme hook.
- [x] **Reverse trail direction** (1,3,2,3 = 9): a reversed ghost's trail gives no sign which way it runs beyond the ◀◀ badge; small chevrons along it.
- [x] **Shortcut card on ?** (1,2,1,4 = 8): the shortcuts only live in How it works; `?` could show them in a card.

### Queue 23 (2027-01-01 night, from the Retrograde review)

- [x] **Label pass** (0,4,3,3 = 10): ghost labels only avoid other labels and the right edge, and `gateLabelAt` doesn't check walls; on Retrograde "ghost 2" crosses plate A's slot post and "gate: A" overlaps the tube wall. Try each label's candidate spots against `obstacles()` with `crosses()`, and take the first clear one. The five new boards will benefit.

### Queue 29 (scored 2027-01-02 13:05, queue empty while batch 4 runs: fun, fits the brief, looks cool, cheapness)

- [x] **Stale backlog cleanup** (0,3,0,5 = 8): Next and Later still listed done work: Playground's seesaw (its hint calls it optional), mute pads in the editor, the scrubber with collision lanes, and share links.
- [x] **Leftover label overlaps** (0,3,2,3 = 8): a golden-run sweep found tags crossing walls for a moment on 13 boards; now 6, each for a frame or two. Tags got farther fallback spots (a ghost in a tube puts its tag outside it), and no-parts and fan captions keep off plate letters (Muffle's NO PARTS HERE had plate A inside it; its zone now reaches below the pit floor so the caption fits there).
- [ ] **Difficulty curve after batch 4** (2,3,0,4 = 9): with 53 boards, list each board's difficulty and audit key steps in picker order, and move any board that spikes well above its neighbours.
- [ ] **Boards batch 5** (4,4,3,1 = 12; a workflow, once batch 4 lands): a harder mute board (the pad as a trap or target, off the only path), plus four more untried piece combinations.

### Queue 28 (scored 2027-01-02 12:40, queue empty while batch 4 runs: fun, fits the brief, looks cool, cheapness)

- [x] **Perf spot-check on the busiest new boards** (0,3,0,4 = 7): `tools/perf.mjs` now also plays Headcount, Overtake and Round Trip. Inconclusive under batch 4's load (~11): the same board swung from 14 to 31 ms p95 between runs, and whichever boards ran first looked fastest, so position in the run mattered more than the board. No evidence the new boards are slower; re-run on a quiet machine before building the perf gate.
- [ ] ~~**README demo GIF on a newer mechanic**~~ (dropped: Quartet's four layering ghosts explain the core idea better than any single newer mechanic) (0,3,4,3 = 10).

### Queue 27 (scored 2027-01-02 11:00: fun, fits the brief, looks cool, cheapness)

- [x] **Title loop shows the newer mechanics** (1,3,3,5 = 12): it had Rewind and Round Trip but no varispeed or backwards-through-a-portal run; Return Ticket and Fast Forward join it, spaced from the other reverse boards.
- [x] **Phone look pass over the new boards** (0,4,2,4 = 10): the desktop look pass covered batches 1 and 2; check all fifteen new boards at 390x844 and in landscape once batch 3 lands.
- [x] **Overtake follow-ups** (0,3,1,4 = 8): its take-2 card says "It ended holding plate A" (the ghost-press wording in main.js); in Studio the REC tag covers "GATE: A" while the marble waits in the dip.

### Queue 26 (scored 2027-01-02 10:00, queue empty while batch 3 runs: fun, fits the brief, looks cool, cheapness)

- [ ] **Boards batch 4** (4,4,3,1 = 12; workflow `/tmp/boards-batch-4.js`, started 11:25 after batch 3 landed, `iter/boards-batch-4`): scaffolding + reverse, fan + reverse, glass + portal, toggle + half time, delay gate + double time. (Mute + varispeed is out: the sanitizer drops speed on boards with a reachable mute.) Agents capped at 2 sweep threads each.
- [x] **Look pass over the fifteen new boards** (batches 1 and 2 done; batch 3's five get the same pass when it lands) (0,4,3,4 = 11): three batches of agents built them separately; contact sheets of every board in all four themes, then fix labels crossing walls, cramped goals or parts hidden under captions.
- [x] **Board data invariants test** (1,3,0,5 = 9): unique ids and names, every board has audit STEPS, a gallery line and a star inside the board. A unique-id check would have caught batch 2's second `round-trip`.
- [x] **Chalk-drawn trail arrows** (0,2,2,4 = 8): Chalk uses Space's crisp arrowhead; a smudged chalk stroke would match its dotted trails.
- [ ] ~~**Picker filter by piece**~~ (dropped: the picker header already carries the status filter, Make a board, close, the stats strip and Next unsolved; a piece dropdown adds clutter across four themes for little gain, like the dropped Chapters, and the "first:" tags already mark each piece's introduction) (1,3,1,2 = 7): with 44+ boards, a way to find the boards that use a piece (the "first:" tags only mark where each is introduced).

### Queue 25 (scored 2027-01-02 00:30: fun, fits the brief, looks cool, cheapness)

- [x] **Picker opens without freezing** (1,5,1,3 = 10): measured on a 4×-slowed phone, opening the picker was one long task of 5.3 s with nothing solved and 8.2 s with 20 solved, growing with every board.
- [ ] ~~**What's-new card for returning players**~~ (dropped: a modal interruption, against Jono's "too many flashy animations can be distracting"; NEW ribbons, the new-board count and each piece's first-time tip already cover it) (2,3,2,4 = 11).
- [ ] ~~**Keyboard focus rings**~~ (dropped: checked in all four themes, Chromium's default two-tone ring shows clearly on cards and buttons, and nothing in the CSS removes it) (0,3,1,5 = 9).
- [ ] ~~**Defer the attract loop**~~ (dropped after profiling: with lazy thumbnails, the cold load's first long task is ~230 ms unthrottled, then ~100 ms slices; little left to win) (0,2,0,4 = 6).
- [x] **README refresh after the board batches** (0,4,3,4 = 11): board count, piece list and a screenshot of a new board once batches 1 and 2 land.

### Queue 24 (2027-01-01 22:00, Jono: "make more boards", heavy CPU allowed until 08:00)

- [x] **Boards batch 1** (workflow wf_8eea3e02-1b4: five boards in parallel, each built, independently reviewed and fixed, then one integrator merges them onto main as `iter/boards-batch-1`): toggle + reverse, toggle + mute (parity), two switches, a difficulty-gap filler, a late finale for the attract loop.
- [x] **Boards batch 3** (workflow wf_764ec156-58c, `iter/boards-batch-3`, started 01:35): a half-time hold, a double-time relay that reorders two ghosts, a ghost both reversed and double-time, reverse + glass, and a gentle early-game step for new players.
- [x] **Boards batch 2** (workflow wf_906d887d-16c, same shape, `iter/boards-batch-2`): portal + reverse, Headcount (a 4-take tally lock), fan + delay-gate timing, a 2-take breather in the back half, a seesaw relay on the emergent ghost pin.

## Archive tags

- `archive/board-doorstop`: Doorstop, batch 3's gentle early plate board (empty take 1 onto plate A, its ghost holds the door). Built, reviewed and fixed, then dropped at integration because Call and Response already teaches the same thing in the same spot.
- `archive/hold-pad-wip`: an unfinished Hold pad (freeze a ghost mid-flight) with sim, render and codec but no board. Cancelled when new levels were ruled out.

## Idea pool (unscored)

- Fan or blower zone, magnet, sticky pad, bumper, one-way flap, dominoes, a bucket elevator.
- "Ghost glass": passes the live marble but blocks ghosts, or the reverse.
- A daily remix board: a deterministic seed picks the board and the parts.
- Slow-mo camera zoom on the decisive ghost collision.
- Counterweight: a ghost resting on a seesaw pins it (infinite mass), turning it into a fixed ramp for the next take.

## In progress


## Next (in priority order)

1. **Jono's playtest feedback.** When he's around, ask him, and act on it before the overnight queue.

## Later

- **Art pass.** Proper part icons and materials. The current icons are drawn by the board renderer.
- More parts from BRAINSTORM.md: Sustain pads that freeze a ghost (WIP at `archive/hold-pad-wip`). Glass and Mute pads are in.
- **A harder mute board.** On Step Aside the pad sits on the only path past the gate, so it teaches rather than tests. A follow-up could make the pad a deliberate target (off the path, or a trap before the gate), or use ghost 2 replaying a mute of ghost 1. Queued in Queue 29's batch 5.

## Findings

- **Lowering bounciness makes boards harder, not easier** (audit, 2026-12-31). With `wallBounce` cut from 0.3 to 0.15 or 0.1:
  - Billiards went from 60 solutions to 0–5, because it needs the bounces.
  - Hold the Door and Playground lost 10–30% of their solutions.
  - Catapult gained about 10%.

  So keep the current physics and get forgiveness from each board's geometry: funnels, wider goal mouths, catch lips.
- Difficulty baseline, as single-part placements out of about 10k for the key step:

  | Board | Key step | Solutions |
  |---|---|---|
  | First Take | take 1 | 554 |
  | Boing | take 1 (trampoline) | 202; plank-only 0 |
  | Hold the Door | take 1 to plate A | 181 |
  | Hold the Door | take 2 | 2647 (3441 before the ghost-push fix) |
  | Catapult | take 2 | 136 |
  | Billiards | take 2 | 137 (102 before the ghost-push fix) |
  | Uphill | take 1 (conveyor) | 64; plank-only 0 |
  | Pinball | one bumper | 7 (bumpers have no angle, so ×12 to compare with planks); with one bumper fixed, the second has 18–30 |
  | Knock Twice | take 1 touches glass | 796 |
  | Knock Twice | take 2 | 262 |
  | Third Time Lucky | take 3 | 143 (2-take solve 0) |
  | Wormhole | take 2 | 532 (take 1 alone 0) |
  | Relay | take 2 to plate A | 137 |
  | Relay | take 3 | 371 (cheese: take 1 to A 0, 2-take solve 0) |
  | Playground | take 1 to plate A | 336 |
  | Playground | take 2 | 977 |
  | Step Aside | take 1 to plate A | 218 |
  | Step Aside | take 2 | 73 (26–499 across other take-1 choices; cheese 0; 0 without the mute pad) |

  One-take cheese is 0 for both Catapult and Billiards.

- **Potholes, shelved** (2027-01-01): each take's marble drops into a one-marble hole and its ghost fills it for the next take. Problem: a plank near the spout gives the marble enough speed to skip the holes, so one take solves it (73 solutions even with building limited to a small zone by the spout). It needs holes that catch a marble whatever its speed, for example fed from above by a chute.
- Audit after the trig change: billiards take 2 137 → 99, relay take 2 137 → 99, everything else within a few solutions.

### Level design dead ends (from the 2027-01-01 level review)

- A race against a recorded ghost into a one-marble chimney can't work: a ghost whose recording ends pinned (e.g. under a glass lid) plugs the chimney for good, and arriving under an already-waiting marble it passes through and traps it (Bellows agent, 2027-01-01).

- A ghost knock can't lift the live marble above its start: rolling friction leaves the ghost at ~520 px/s after a long ramp, so knocks peak around y≈390 when a goal needs y<190. Only seesaw slams (or bumpers, fans, conveyors) add enough energy. Belt Relay gets round it: a take-1 belt feeds the ghost energy first, so its knock reaches y≈64. Memory Lane turns a horizontal knock upward with a fixed kicker. (Since varispeed: a double-time ghost hits twice as hard, and Fast Forward knocks you up a chimney above the spout that way.)
- Two-way portals on a rolling path: a marble rolling back re-enters the exit ring. Put exit rings where nothing can roll back into them.
- Counterweight (a resting ghost pins a seesaw): one-take cheese beat the intended take 2 on all 9 layouts tried. Shelved unless seesaws get heavier.
- A plate rectangle touching its gate lets one marble open the gate just by passing through the plate. Keep doors 30px+ clear of the plate.
- Plates only need a marble passing over them (Trapdoor and Echo of an Echo rely on this).

## Session log

- **2026-12-31:**
  - Brainstorm, then the first prototype.
  - Added seesaws and the Catapult board, removed the diorama, and did a clarity pass.
  - A 3-reviewer review (new player, physics, levels) led to a batch of fixes. Dropped Two Hands because it repeated Hold the Door.
  - Added the trampoline, serving over Tailscale, and the first commit.
  - Tuning pass: added `TUNING` and `just audit`, learned that lower bounce hurts (see Findings), and widened Billiards' goal mouth.
  - Select-then-edit handles, and the seesaw short-arm marker.
  - Goal flash on reach, a takes caption, and the locked-part hover hint.
- **2026-12-31 night (overnight loop):**
  - Juice pass 1: `src/fx.js` particles, shake and flash; comet tail; `tools/moment.mjs`.
  - Level select: board picker overlay with thumbnails; header nav is now ▦ Boards ◀ n/N ▶.
  - Glass pane mechanic + Knock Twice board; fixed ghosts squeezing the live marble through walls.
  - Stars and par: star tokens (ghosts can collect them), par parts, result card checklist, picker stars.
  - Art pass 1: blueprint background, beams with shadow, shine and grain, striped goal, hi-DPI canvas.
  - Conveyor mechanic + Uphill board (goal above the spout, so only a belt can get there). A two-sided belt loop doesn't reverse when rotated 180°, which would confuse; belts are one-way strips.
  - Relay board: 3-take baton (ghost 1 knocks take 2 onto A; ghost 2 holds the gate; your own take-2 plank is in the way in take 3).
  - Boing board (trampoline intro, no-build zone above the pit stops plank cheese).
  - Portals + Wormhole board. The first layout only solved by luck: the gate was open for 8 ticks while ghost 1 bounced on the plate, so the plate was made tall enough to hold a bouncing ghost. Also fixed live teleporting after the ghost-arming check (a replayed take armed its ghost at the portal).
  - Timeline scrubber with event markers; P pauses.
  - Test that every golden solution survives 10px nudges (catches lucky solutions like the first Wormhole).
  - Sound pass: per-board scales, reverb, softer tones, mute button.
  - Share links; status line reserves two lines so the board doesn't jump.
  - Cross-browser determinism: own hypot/sin/cos from IEEE-exact ops; Node, Chromium and Firefox recordings now match bit for bit. Billiards' star moved to (200,120) because its old star solution was too fragile to survive a 1e-12 trig change.
  - Encore slow-mo replay of the decisive ghost moment.
  - First-run coach on First Take and the Keep button.
  - Title screen with attract mode behind the board picker.
  - Marbles show a swirl that turns as they roll; boards fade in on load.
  - Bumper part + Pinball board.
  - Third Time Lucky (glass needs 3 over 3 takes); ghost labels stack instead of overlapping each other or plate letters.
  - Review bug pass: 9 main.js fixes plus `tools/uitest.mjs` (16 browser regression cases, in `just check`).
  - Result card sits in the canvas corner away from where the marble ended; 4 short buttons on one row.
  - Say why: miss reasons (no parts / left the board / hit the shut gate / glass n of N / time / rest), keep warning, drop reasons via `placementProblem`, hatched no-build zones. uitest now 20 cases.
  - Text diet: every hint ≤ ~110 chars; Catapult/Wormhole say take 1 needs no parts; HOW IT WORKS starts closed once Hold the Door is solved.
  - Picker: compact 6-column grid, vignette instead of blur, game chrome hidden and the attract board centred behind it; no stars on unsolved boards.
  - Loop-pedal layers: per-take voices (`VOICES` in main.js), stereo pan by x, ghosts louder and include bounces/bumps, master limiter. Not quantised (it would lag the visuals). Unverified by ear; checked by uitest (3 voices heard on Relay) and an offline render for levels.
  - Loop-pedal layers, Scaffolding + Vanishing Bridge (board 4: take 2 364 solutions, cheese 0), parts may not cut through walls (Relay's take-3 golden moved to plank 130,300,0).
  - Audit after the wall rule: first-take 555, boing 193, hold-the-door 181/2420, catapult 81, billiards 58, uphill 62, pinball 7, knock-twice 697/198, third-time 72, wormhole 531, relay 58/278, playground 337/974; every cheese line still 0.
  - Pinball par 1; star at (380,240) needs the higher bumper spot (190,390/400).
  - Fans powered by plates + Updraft board (take 1 -> A 168, take 2 177, cheese 0). `later` walls (arrive in take 2) are a cheap follow-up to scaffolding if a board wants them.
  - Board set (18 boards): new Through the Floor, Trapdoor, Chord, Echo of an Echo (finale); Third Time Lucky relaid out; Wormhole reworked so take 1 needs a part and the portal decides both takes; Playground is the closing sandbox. Order: first-take, hold-the-door, vanishing-bridge, through-the-floor, trapdoor, catapult, billiards, boing, uphill, pinball, updraft, knock-twice, third-time, wormhole, chord, relay, echo-of-an-echo, playground.
  - Audit (key steps): through-the-floor 155/93, trapdoor 214, third-time 88, wormhole 332/420, chord 120/60/436, echo-of-an-echo 371; all cheese 0. Designer's failed ideas are under Findings.
  - Sim fix: a ghost separating from you could move you out of the overlap without triggering the wall guard, squeezing you through a shut gate (Wormhole cheese found by the board agent). Guard now runs whenever a ghost moved you. Audit: relay take 3 278→232, else ±1.
  - Level editor (`iter/editor`): ✎ Make a board in the picker; tools for walls, goal, spout, plates, gates, glass, portals, star and no-parts zones; takes, par and tray; undo; draft in `localStorage`. ▶ Test plays the draft in the normal UI. Share unlocks after solving the current draft and makes a `#custom/` link with the board and the winning takes (Watch a solution works for recipients; ✎ Remix copies it). Links are sanitized in `src/custom.js`. Follow-ups: fixed seesaws and belts in the palette, a "my boards" list instead of one draft, touch sizes.
  - Editor review fixes (rebased on main): cancelling a drag restores the board (it used to leave a stale verified solution), `#edit` in the URL while editing and links dropped from the URL once you leave them, one undo step per rename, Enter/Space/M work in the editor, the share card closes on Esc or an edit, Test's par matches the link's, a link whose solution failed can't be re-shared, Clear and Remix ask before replacing a built board, a warning when a draft solves with no parts. Follow-ups: scaffolding and fans in the palette.
  - Tick medals: solved card shows ⏱ time, new best / best, and the maker's (golden) time; best time saved in `overdub.best[id].time`.
  - Hold the Door: no-parts band (y 200–470) so take 2 has to catch the marble above take 1's plank. take 1 -> A 181→106, take 2 2419→335, cheese 0.
  - 🎞 Clip: records replay + encore (with game audio via a MediaStreamDestination tap) to `overdub-<board>.webm`; checked with ffprobe (vp9+opus, 800×600, ~9.5 s on Catapult) and frame grabs.
  - Take lanes: canvas behind the timeline scrubber, one lane per take in its colour, a dot per hit/bounce/bump/portal/glass touch sized by impact, faint until that ghost arms; dots <4px apart skipped so rolling reads as a dotted line. Scrub track thinned to 2px so the middle lane shows.
  - Editor new pieces (agent, `iter/editor-pieces`): scaffolding (A), fans (F: direction, Light/Strong/Gale, always or while a plate), belts (C: speed, reverse) and fixed seesaws (E: arms, angle) in the palette, sanitizer and `#custom/` codec. All 18 built-ins now round-trip draft → link → level with bit-identical recordings. Seesaw rule split: red (blocks Test) if it leaves the board, reaches the spout, cuts a wall at rest or overlaps another swing; amber warning if only the swing passes through a wall (Catapult and Echo of an Echo do that on purpose). 121 unit, 52 uitest.
  - Accessibility: take-number badge on locked parts, ghost marbles get one spin notch per take number, lane dots are circle/square/triangle/diamond per take; `prefers-reduced-motion` skips shake/flash, quarters confetti, halves sparks, cuts CSS animations. uitest compares peak fx with and without reduced motion (`game.fx`).
  - Editor my boards: up to 20 boards in `overdub.boards` ({current, list}; migrates the old single `overdub.draft`). Switcher select + ＋ New + 🗑 Delete (asks unless untouched) at the top of the editor; undo is per board; Remix adds a new board instead of asking to replace yours; picker entry reads "✎ Your boards (N)".
  - Machine poster: 🖼 Poster on the solved card saves a 1600×1368 PNG: board at the last tick, every take's full path glowing in its colour, locked-part badges, marbles where they ended, and a footer (OVERDUB, name, take legend with lane shapes, stars, takes · parts · time). uitest checks PNG magic and size.
  - Boards for the new pieces (3-agent workflow): Memory Lane (8; ghost 1 still runs the vanished scaffold lane and knocks you up a kicker; key 57, cheese 0), Belt Relay (12; your take-1 belt flings the ghost round a loop so its knock lifts you up a chimney above the spout; shelf added so plank-first flukes are 0; key 192), Crosswind (14; plate-powered sideways fan, timing decides it; key 117). Memory Lane golden moved to y 410 (10px grid for the editor round-trip; 4/4 nudges). Picker widened to 7 columns so 21 boards fit in 3 rows at 1280×720. New boards in the attract loop. 42 recordings match.
  - My boards in the picker: "Your boards" section after the built-ins, a card per non-blank board (thumbnail via `thumbnailOf(level, key)`, takes · par, ✓ ready to share / draft) that opens it in the editor, plus a dashed ＋ New board card. Hidden until you've built something.
  - Hint ladder: after 3 unscripted misses on a board (`state.misses`, reset per board), miss and take-recorded cards offer 💡 Nudge (a jittered glow near the golden part, drawn only while building that take), then 💡 Show the part (dashed capsule outline). Targets the first take whose kept parts leave the golden route (type match within 40px) and says to undo back to it; empty golden takes say "run it empty and keep it". `notify(text, ms)` takes a duration.
  - New-piece tips: one-time DOM callout (`#tip`, arrow at the piece) for scaffolding, fans, portals, glass, belts, fixed seesaws, plates (that priority, one per board load); Got it or a run marks it seen (`overdub.tips`). Hidden while a card is up, in demos and attract. uitest: every test's contexts now close (leaked pages were starving the real-time golden tests), and the reduced-motion case counts spawned particles.
  - Ambient bed: `audio.bedStart/bedArm/bedStop`: root + detuned root + fifth an octave down through a 380 Hz lowpass at 0.022; each arming ghost adds a scale tone (attack 0.8 s), opens the filter +320 Hz and lifts the gain; stops on result (2.5 s ring-out after a solve) or build, and on mute. Starts at tick 0 of a run or replay, not in encores or attract. Relay clip: mean −32 dB, peak −11.7 dB (no clipping).
  - Ghost scrub: planning mode for the timeline in build mode with kept ghosts (`planning()`, `state.peek`, `peekPlaying`): lanes for the ghosts + last run, scrubbing shows each ghost (with afterimages and spin) and a faint "last run" marble at that tick; ▶ plays from the scrubbed point. Reset on run and on returning to build.
  - Mute pad (agent, `iter/mute-pad`): `mutes: [{x, y, w, h, take}]`; a marble from a later take entering MUTE k mutes ghost k for the run (no collisions, plates, glass, ★; a muted ghost can't mute others). Sim records `mutedAt` and `mute` events (`by` = the muting take), replay-invariant. Pad drawn dark with a crossed speaker in ghost k's colour; the ghost puffs, fades to a dashed outline, its voice bus is cut with a soft thump; timeline mark, quiet lane, encore on the mute, poster trail stops at it, miss reason "ghost k was in your way", a one-time piece tip. Draft format and `#custom/` codec carry `mutes` (no palette tool). Board 21 Step Aside (before Playground): ghost 1 drops down a tube into a pit on plate A and holds the gate, but sits in the tunnel; take 2 waits at the gate, rolls over MUTE 1 and clears the lip. Audit: take 1 -> A 218, take 2 73, cheese 0/0, no-pad 0 (audit steps can now override board keys). uitest: mute cuts ghost 1's voice. `reduced motion` uitest fails under heavy machine load on main too (particle peak ratio).
  - Build-mode undo: `trackParts()` each frame snapshots `state.current` when nothing is held (so a drag is one step) into a per-take history keyed by board + take; Ctrl/Cmd+Z undoes, Ctrl+Shift+Z / Ctrl+Y redoes; resets when the take or board changes. Shortcut listed in HOW IT WORKS.
  - Difficulty dots: `difficulty` 1–5 on every board, from the audit's new per-board `difficulty` suggestion (min key-step count: ≥400→1, ≥150→2, ≥60→3, ≥20→4, else 5; +1 for 3 takes), flagged when levels.js drifts; a unit test requires it. Picker cards show orange dots over the thumbnail. Pinball and Relay are 5s, First Take 1.
  - Editor mute tool (U): drag a box; the inspector picks which ghost it mutes (ghost 1 … takes−1) and warns if no later take can reach it. uitest covers placing, choosing ghost 2 and the link round-trip.
  - Combo boards (3-agent workflow): Brittle (16; glass + scaffolding: ghost 1 rides the vanished bridge and breaks the pane from behind while you wait in front; key 154, diff 2), Jet Stream (19; follow ghost 1 through the portal later, once it's on A and the jet blows; key 128, diff 3), Relay Race (22; 3 takes: ghost 1 powers the chimney fan, ghost 2 slams the seesaw that launches you into it; key 126, diff 4). All cheese lines 0; 25 boards, 50 recordings match. Integrate tip: integrate.py overwrites by id, so extracted files go to /tmp/bs/old after use.
  - Machine story: `machineStory()` on the solved card lists per ghost, in time order (up to 3 facts): longest plate hold ≥0.3 s (from its recording vs plate rects, cut at the mute), first seesaw slam, first knock, first glass touch, mute; plus when the glass broke. Only on boards with ghosts.
  - Living title: the picker's OVERDUB letters are spans; each attract-run hit (`pulseTitle`) flashes the letter above its x in that take's colour with a glow and small lift (no lift under reduced motion).
  - `tools/addboard.mjs` (`just addboard`) replaces the /tmp integrate script: inserts a level object after a named board and its STEPS after that board's, refusing existing ids.
  - Your machine on solved cards: `recordSolve` saves the winning takes as `best[id].machine`; the picker's `machineThumbnail` re-runs them (cached by board+takes) and draws parts plus glowing paths, falling back to the plain board if they no longer solve. Living-title letters now have their own colours (the gradient text clip leaked a cyan fragment while letters animated).
  - Watch shared runs: a takes link whose rebuilt machine reaches the goal shows "Someone sent you a machine" with ▶ Watch it run / ✎ Build my own / Start from theirs. Watch reuses `watchSolution({takes, whose:'Their ', outro})`; nothing is saved as a solve. Links that don't solve (or whose middle take wins) load as before.
  - Fresh-eyes review 2: 38 findings, 36 confirmed. Fixed: locked parts rotating via stale hover (`editable()` guard, hover cleared in toBuild); keyboard buttons (focused buttons keep Enter/Space, pointer clicks blur; tray Enter places at nearest free spot; arrows nudge the selected part; aria-live status/card); shortcuts after the scrubber; per-take hint ladder (`hintTake()`, part type named); demo end keeps `state.demo.done` so Space/clicks can't solve with the golden machine, Esc/Back restores (misses+hint in the snapshot); build undo reset per board start and refuses snapshots that no longer fit; Share card restores the card beneath; picker pauses runs/encore; miss counted once per rec; notices cleared per board; tip hidden while holding, clamped, hidden in the editor, re-texts per board, honest fan/plate text; ambient bed armed-set (no stacking), pause fades, resume/unmute rebuilds (`bedSync`), tab hidden suspends audio; mute stored via guarded load/save (boots with blocked storage); fx cooldown resets on backward playback (replay bursts again); reduced motion drops encore zoom and marching dashes; poster legend clears long names; 'gate: open' label; Your-boards thumbnails cached per slot. Editor (agent): stable board ids + storage-merge across tabs, Redo (button, Ctrl+Shift+Z/Ctrl+Y), smallest-rect picking, Test stores only verified and leaner solves, stale mute pads dropped.
  - Stats strip: once anything is solved, a row under the picker header shows boards at par or under, maker times beaten or matched, ghosts in your winning machines, and a "Next unsolved" button to the first unsolved board.
  - Muffle (26→ after Step Aside, diff 4) and Quartet (4-take finale, diff 4) from workflow wf_169168d7-ef9. Muffle: empty take 1 drops ghost 1 onto plate A in a pit; a trap MUTE 1 on the roof shuts the door if touched, the inside pad is the real one (key 43, cheese 0 incl. no pads / trap only). Quartet: cup on A, tap the glass lid, lap to the seesaw short end, ride the slam (key 89, glass step 648, all 8 cheese lines 0). `LIMITS.takes` is now 4, so editor boards and take links allow 4 takes. Quartet leads the attract loop.
  - Solution gallery: `tools/gallery.mjs` (`just gallery [id]`, ~5 min on all cores) sweeps the golden last part with golden earlier takes and keeps up to 4 far-apart finishes per board into `src/gallery.js` (23 of 27 boards; pinball/uphill/brittle/catapult have multi-part or no far finishes). The solved card's 🔍 Other ways plays them via `watchSolution`, Next way ▶ cycles, Back to mine restores. A unit test re-verifies every stored finish. Rerun the tool after editing a board.
  - Looper: `#looper` canvas (120px drawn at 60 CSS px) beside the take dots; `drawLooper()` each frame: a ring per take (take 1 inside), kept rings lit from armedAt to the tick (cut at the mute) with a glow for 30 ticks after arming, the live ring white, future takes dotted, a playhead sweeping the run (or the build-mode peek).
  - Review 2 leftovers: `reserveLabels(lv)` seeds the label-avoidance list with plate, mute, gate, glass, no-parts-zone and flat scaffold labels (used by the scene and the poster); the card caps its width/height to the canvas and scrolls, and never goes above the canvas top; erasing a plate in the editor notifies which gates/fans it rewired.
  - Keep sweep (new idea, 2,4,4,4 = 14): `keepTake` sets `state.keepFx`; `keepSweep()` draws the kept take's path growing in its colour with a glow for 650 ms then fading (skipped under reduced motion), and `audio.keep(i)` plays three rising notes in that take's voice.
  - Ghost rewind (new idea, 2,4,4,5 = 15): `undoEcho` sets `state.rewindFx`; `drawRewind()` runs the ghost back along its path (ease-in) while its glowing trail retracts over 500 ms, fading out; `audio.keep(i, true)` plays the three notes falling.
  - Card hover run (new idea, 3,4,4,3 = 14): hovering a solved picker card with a saved machine overlays a half-res canvas (`playCard`) that replays every take's marble at once with trails, looping at 3 ticks/frame; `machineRecs` caches the runs (shared with `machineThumbnail`). Off under reduced motion.
  - Editor estimate (new idea, 4,2,3,3 = 12): 📊 Estimate difficulty under Rules sweeps the solved draft's one-part last take on a 20px grid across module workers (`src/estimate.js`, `src/estimate-worker.js`), scales ×4 to the audit grid, and applies the shared `difficultyFor` (now in `src/sweep.js`, used by `tools/audit.mjs`); it also sweeps one take early for cheese. `sweep` moved from tools/solve.mjs to `src/sweep.js` (solve.mjs re-exports it).
  - Sim fix (found by the Playground agent): `placementProblem` passed the array index to `seesawSweep` via `flatMap`, so the first board seesaw's swing was unprotected. Fixed with a unit test; re-audited catapult/relay-race/echo-of-an-echo/quartet: difficulties unchanged, cheese 0.
  - Delay gates + Slapback (19, after Wormhole, diff 2): ghost 1 only taps plate A on its way into a pit, and the gate opens 1.5 s later for as long as the tap lasted; take 2 gets round to the door in that window. Audit: take 1 -> taps A 366, take 2 296, cheese 0 for take 1, take 1 ends on A, take 2 after an empty take 1, and take 2 with the delay removed. Audit goals now take `pass A` (presses A at any tick). Vertical gate labels move right when a wall meets the top end from the left (Muffle's too). Known gap: with a non-golden take 1 that taps A late, the same board *without* the delay can be solved, so "no delay" is only checked against the golden take 1.
  - Playground seesaw: agent swept ~8M runs and found no layout where the ★ is launch-only (non-launch paths, including ghost pinches in the A pit that lift the marble to y≈-31, reach every spot launches do; a roof-ledge pocket gave only 14 fragile launch starSolutions). Shipped the hint fallback: the board seesaw is called optional. A real launch-only ★ would need par 3, a higher seesaw or stronger kicks. Note: the pit pinch contradicts the old finding that ghost knocks can't lift above the start. Audit with the placement fix: take1->A 337, take2 974.
  - Conveyor Loop (21, after Slapback, diff 2: belt carries ghost 1 into a ring that drops it on plate A; key 583/193, 6 cheese lines 0 incl. no belt / no ring) and Bellows (17, after Brittle, diff 3: ghost 1 holds A to power a fan column; two fan riders break the glass lid; key 347/305/241, 7 cheese lines 0). Gallery entries added. 30 boards.
  - Board order reshuffled for a smoother difficulty ramp (2s and 3s first, 4s in the 17–27 stretch, pinball and relay as the two 5s before the Playground sandbox), keeping each piece's first board early (plates 2, scaffolding 3, belts 4, seesaw 7, fans 10, glass 11, portals 13, delay 14, mute 21). Saves are keyed by id, so progress is unaffected.
  - New-piece badges: picker cards show "new: …" (green, bottom-left of the thumbnail) for the pieces (TIPS keys) and tray part types a board is the first to use (`NEW_PIECES`).
  - Tape echo: each voice bus gets a send → DelayNode (0.3 Hz wow) → lowpass → out with a feedback loop; `audio.mixFor(takeIndex())` at tick 0 sets the sends from `echoSend(age)` in `src/mix.js` (live dry; older = wetter 0.12/age, longer, darker, feedback ≤ 0.45). Relay clip: peak −8.3 dB, RMS −30.5 dB (was −11.7/−32), no clipping. ffmpeg on this box is broken (glibc), so loudness was measured by decodeAudioData in Chromium.
  - Jono checked in (no new levels; look awesome; mobile). Counterweight board and Hold pad cancelled; the Hold pad WIP is archived at `archive/hold-pad-wip`.
  - Review 3 fixes (play/visual):
    - Backspace no longer undoes a ghost (use the button).
    - Progress merges across tabs: `syncProgress` on boot, before writes and on `storage` events; `betterBest` resolves the same board.
    - Enter/Space on a focused summary, link or select no longer trigger shortcuts.
    - The take card reports the actual plate press ("pressed plate A at 1.2 s, then let go"), or "never touched", plus what that plate drives.
    - Clicking the current board in the picker just closes it.
    - A scrub pause stops the bed.
    - The picker is modal (header/main inert, card hidden, focus moved to the current card).
    - The poster legend moves to the title row.
    - The encore caption shows under reduced motion.
    - Tray buttons keep focus across re-renders.
  - Review 3 lows (play/visual):
    - Run during an encore ends the encore.
    - Watching keeps build undo (`partsHistory` in snapshot/restore).
    - "Build my own" trims a share link to `#id`.
    - Opening the picker cancels a clip.
    - Keyboard placement avoids existing parts.
    - `[` / `]` cycle the selected part.
    - An unknown board link explains itself in the picker.
    - Ghost labels flip left at the right edge and step down near the top.
    - Fan and GOAL labels are reserved.
  - Mobile pass merged (agent):
    - Portrait: the board sits on top, then a sticky Run/Keep/Redo/Undo bar, then the tray grid, the hint and a compact row of secondary buttons. Cards become an opaque bottom sheet.
    - Landscape: the board fills the height and the controls get a side column.
    - Tablet: stacked.
    - Picker: 2 columns.
    - Taps register where you tap, handles are 44px, and double-tap zoom is off.
    - `just mobile-shots` captures the phone/landscape/tablet set and is part of `just check`.
    - On touch, the status line says "tap/drag" instead of naming keys.
  - Editor review 3 fixes merged (agent): mid-drag Delete/R, cross-tab undo reset plus deleted-board tombstones, unreachable mute pads kept in drafts, the plate-erase notice, and solved starter boards.
  - Open mobile follow-ups:
    - Check on a real phone.
    - Offset the dragged part above the finger.
    - Handles could act on pointerup: in emulation, taps lost within ~300 ms of a drag.
    - Tray drag relies on the tray re-rendering during the press (pointer capture lands on the inner span).
  - Touch follow-ups:
    - A part dragged from the tray rides 70 board px above the finger (`FINGER_LIFT`). Tap-to-place still lands where you tap.
    - The rotate/flip/delete handles act on touch pointerup (`onHandle`), which fixes the lost tap straight after a drag. The phone drag test no longer needs its 800 ms sleep.
  - Visual polish (workflow wf_e1a854b6-bbd, two worktree agents):
    - **Board atmosphere** (`src/atmosphere.js`): lit backdrop with a vignette, walls as lit tubes with shadows, a take-coloured light pool per marble, a goal beacon that brightens as the marble nears, and dust motes in the light. Static layers are cached per board.
    - **Struck parts ring** (`src/ring.js`): planks, seesaws and trampolines shiver as a standing wave in the striking take's colour, with a length-pitched pluck.
    - Both are render/audio only (60/60 recordings match), and p95 holds at 16.8 ms on quartet/pinball.
  - Jono (2027-01-01 midday): phones must work in both portrait and landscape (landscape likely the better fit). The editor doesn't need phones. He wants to explore new visual themes (wood, steampunk, a couple more) as screenshots to decide on, without implementing them in the game yet.
  - Landscape phone picker: nearly opaque backdrop (the attract run no longer clashes with the header), a compact title, and 5 columns of smaller cards.
  - Picker thumbnails are JPEG at 0.6 scale (`thumbCanvas`), one machine thumbnail per board, and `recCache` is capped at 60. That takes the picker's data URLs from 28 MB to ~1 MB, which matters on phones. Handles sit above the one-time tip, and the looper hides in the editor.
  - Theme mockups (workflow wf_731e9386-249, five agents): workshop, steampunk, studio, papercraft and chalk, under `prototypes/themes/`, compared at `/prototypes/themes/`. Each redraws the real Quartet mid-run in its own material language, with a desktop and a phone-landscape layout. Waiting for Jono to pick a direction (or a mix) before anything goes into the game.
  - Review 3 remaining lows (workflow wf_b2766fc8-b98, two agents):
    - Editor:
      - Test refreshes after a solve.
      - ＋New reuses an empty board.
      - Stepper aria-labels, aria-pressed on tools, and undoable arrow-key nudges.
      - Estimate recovers from a worker failure.
      - Plateless gates drop their delay.
    - Game:
      - The status line has a fixed height with a clamp, and its title holds the full text. On phones the extra lines are reserved only while watching (`body.watching`).
      - Board labels are drawn in one haloed pass after the walls (Muffle's MUTE labels read now).
      - uitest asserts the board id after load.
      - The picker ✓ sits outside the ellipsis, and the difficulty dots sit above the hover run.
    - Fresh-eyes review 3 is done.
  - Jono: Poster and Clip are overkill, so both are removed (the card buttons, `drawPoster`/`savePoster`, the recordClip flow, the clip encore caption, the audio MediaStreamDestination tap, their uitests and README paragraphs). The old code is in git history before this commit.
  - Jono likes Steampunk best and asked what switchable themes would cost. Estimate given (below). Started: the theme seam (current look becomes theme 'space', a 🎨 picker, `?theme=`), then a full Steampunk theme (workflow wf_711eba38-9e7).
    - Estimate:
      - The seam is one agent session. The drawing lives in ~28 draw functions in main.js plus atmosphere/ring/fx, with ~180 hardcoded colours across main.js, style.css and editor.js.
      - Each theme is then about one session. It must cover ~25 piece renderers, their states, the tray icons, the looper/lanes and a CSS skin. The mockups cover ~40% (Quartet's pieces: walls, plank, seesaw, plate, gate, glass, goal, star, spout, marbles, trails, looper, chrome). Still missing: fans, portals, belts, trampoline, bumper, long plank, scaffold, mute, noBuild, delay, the part states and the editor.
      - All five comes to ~6–8 sessions.
      - Ongoing cost: every new piece must be drawn once per theme.
  - `just contact [theme]` (`tools/contact.mjs`) puts all 30 boards mid-run on one 6×5 sheet for reviewing a look across every board at a glance. It's the review tool for the incoming themes. Tool only, so it stays clear of the seam agent's main.js/style.css refactor.
  - `just perf [theme]` (`tools/perf.mjs`): p50/p95 frame times while the final take runs on quartet, pinball, relay, chord and bellows, with the frame-rate limit off.
    - Desktop is gated at 16.7 ms. The Space baseline is p95 4.4–8.2 ms, with bellows the heaviest.
    - Emulated phone (DPR 2, CPU 4×, software raster) is advisory. Baseline p95 is 30–50 ms, and bellows is ~80–90 ms.
    - Follow-up once the theme seam lands: profile why Bellows is roughly twice as expensive as the rest (fans/wind?).
    - Use this to compare Steampunk against Space.
  - Bellows frame cost profiled. JS is under 11% of the frame; the rest is native rasterisation. A/B by removing piece types while paused: no-parts zones took ~3.8 of 7.3 ms, fans ~1.9 and glass ~1.6.
    - The no-parts hatching is now one cached `CanvasPattern` tile (`hatch`) with the tint baked in, replacing a clipped path of dozens of strokes. Bellows paused frames go from 7.3 to 6.2 ms.
    - The remaining ~2.6 ms is fill-rate for the huge translucent zones. After the seam lands, move the zones (and other static pieces) into atmosphere's cached per-board layer.
  - Theme seam (workflow wf_711eba38-9e7, worktree agent):
    - `src/themes/index.js` registers themes and holds the active one; `src/themes/space.js` is today's look as the default theme, "Space": its colours plus the draw hooks, which are the old `main.js` render functions moved over (and the `atmosphere.js` ones wrapped). A theme overrides any subset and the rest falls back to Space. Applied as `body.theme-<id>` plus `--board-*` custom properties.
    - `main.js` now only decides what to draw and calls `theme.draw.*`; every canvas colour (also in `atmosphere.js`, the ring highlight and the fx) comes from `theme.colors`. `style.css` reads all colours, fonts, radii and the button look from tokens in one `body` block.
    - 🎨 in the header opens a theme menu (in the board picker on phones under 430px, where the header has no room). `overdub.theme` remembers the choice and `?theme=<id>` overrides it. Switching flushes the thumbnails and tray icons and redraws at once; the backdrop cache is keyed by theme.
    - `test-mono` is a hidden colour-only theme for the switching tests; `shots.mjs` and `mobile-shots.mjs` take `--theme <id>`. Four new uitests.
    - Space is pixel-identical to before apart from the new button: checked with frozen-clock, seeded-random screenshots of every board (build, mid-run, end), the picker and the editor against the previous commit. Recordings unchanged (60/60).
    - Next: build one of the `prototypes/themes/` mockups as a real theme once Jono picks a direction.
  - Theme seam merged to main (a real merge of f856897, so the Steampunk branch, which is built on it, merges cleanly later). The no-parts hatch pattern moved into the Space theme's `noBuild` hook, cached per colour. `just check` is green, and desktop perf is unchanged (bellows p95 6.8 ms). The 🎨 menu lists Space only until Steampunk lands.
  - Tray touch drag: checked the mobile agent's worry that it depended on the tray rebuilding mid-press. With the rebuild stubbed out, the drag still works on the old code too: the window-level pointermove/pointerup and `elementFromPoint` handle a captured touch. The pointerdown now releases capture on the element that actually holds it (`e.target`), and a new phone uitest guards a drag with no rebuild. That follow-up is closed.
  - Steampunk theme (workflow wf_711eba38-9e7, worktree agent), on the seam:
    - `src/themes/steampunk.js` overrides every board and part hook except the atmosphere (the Space light pools, beacon and motes work in its warm colours), `afterimages`, `mutedMarble`, `lanes`, `takeMark` and `partIcon`. The chrome is one `body.theme-steampunk` block ported from the mockup's CSS, plus corner gears from `src/themes/steampunk/*.svg`.
    - New pieces beyond the mockup: hazard-striped noBuild, brass-porthole portals, a pneumatic tube on delay gates (a pressure column with a brass capsule travels from the plate end), a brass vent with a spinning turbine and steam streaks for fans, chain belts with chevron links and sprockets (conveyor part and fixed belts), a sprung brass trampoline, a brass-boss bumper, an iron girder for scaffolding (a dashed outline once it's gone), a felt damper for mute pads. Pipes get brass flanges only at corners and free ends, so curves don't bead.
    - Part states: hover/selected is a brass glow, held lifts the shadow, invalid turns the enamel grey iron with a red glow (vermilion take 2 would otherwise look invalid), locked enamel loses some gloss and keeps its take badge.
    - Perf: static layers cached through atmosphere.js's now-exported `layer()`; noBuild zones are pre-painted per size because clipping the stripes every frame cost ~5 ms on Bellows. Finding for Space: its own noBuild clip is also what makes Bellows the heaviest board (p95 8.4 ms, 6.0 ms with noBuild stubbed out), not the fans.
    - uitest: every board in steampunk (built, mid-run, solved, no blank board, no page errors), every part in every state plus picker, editor and phone, and picking it from the 🎨 menu. The theme-menu tests now expect Space and Steampunk.
    - Not yet: the editor's own overlays (selection handles, swing warnings, SVG tool icons) keep the Space colours; board hints still say "the blue bridge" (Vanishing Bridge) though take 1 is verdigris here; the timeline lanes and the encore bar use the default drawing in steampunk colours.
  - Steampunk merged to main. Pick it from the 🎨 menu, or use `?theme=steampunk`.
    - Reviewed on the all-boards contact sheet (`just contact steampunk`), the Quartet result, and phone portrait.
    - Desktop p95 is 6.8–8.9 ms (Space: 4.3–6.8). `just check` is green, and recordings are unchanged.
    - Open items:
      - Editor overlays done (selection, handles, swing warnings and the pending portal use the theme's colours). (Timeline lanes done: a parchment ticker-tape strip per take, brass-rimmed marks.)
      - Hints no longer name colours (Vanishing Bridge and Brittle fixed).
      - Fixed: the header fits 360px phones (board number hidden under 400px).
  - Pushed to GitHub at https://github.com/jonocodes/overdub (private, per Jono's request). `main` tracks `origin/main`, and the `archive/hold-pad-wip` tag is pushed. iter/* branches stay local.
  - Narrow phones: under 400px portrait the header hides the board number (the picker shows it) and tightens spacing. 360px phones no longer zoom out (the layout was 378px wide in Space and 370px in Steampunk). A uitest covers both themes.
  - Jono: "lets only add studio and chalkboard. you can keep the default as it is now." The themes will be Space (default), Steampunk, Studio and Chalkboard; Workshop and Papercraft stay as mockups only. Studio and Chalkboard are being built in parallel worktrees (workflow wf_82571cae-c78), each to Steampunk's coverage bar.
  - Bellows follow-up done: Space paints the no-parts zones into its cached backdrop layer (`drawBackdrop(c, lv, thumb, statics, staticsKey)`). Its `noBuild` hook then only adds the label, unless the active theme replaced Space's backdrop.
    - Bellows paused frame: 6.2 → 4.5 ms. Desktop p95: 8.2 → 6.0 ms.
    - Emulated phone p50: ~55 → 33 ms, now in line with the other boards.
    - Also made the status-line uitest tolerate sub-pixel layout shifts (it flaked by 0.16px under load).
  - Steampunk timeline lanes: its own `lanes` hook draws each take as a faint parchment strip, with every event a brass-rimmed stud in the take's mark shape. Loudness alpha, pre-arm dimming and mute cut-off are the same as Space. Only steampunk.js changed, to stay clear of the Studio/Chalk worktrees.
  - Studio theme (workflow wf_82571cae-c78, worktree agent): `src/themes/studio.js` overrides every board and part hook plus `afterimages`, `mutedMarble`, `lanes` and the looper; chrome is one `body.theme-studio` block where the desktop #stage becomes the screwed bezel. Three new uitests (every board built/mid-run/solved, every part state plus picker, editor and 390/844/360 phones, the 🎨 switch); the theme-menu tests now also expect Studio. Desktop p95 6.9–10.4 ms, recordings unchanged. Not yet: editor overlays and the encore bar keep the default drawing.
  - Chalkboard theme (`?theme=chalk`, or from the 🎨 menu): chalk on slate with a wooden frame and, on desktop, a chalk ledge. Stroke wobble is seeded by geometry or part id, and static layers are cached. Four chalk uitests cover every board, all part states, the picker, the editor and phones. Space is still the default.
  - Editor overlays follow the theme. The selection outline and handles use a new `select` colour (Space cyan, Steampunk brass, Studio mint, Chalk white), the handle fill uses `live`, swing warnings use `plate` and `invalid`, and the pending portal uses `portals[0]`. The editor no longer hard-codes any board colours; the palette's SVG tool icons still do. Also ticked the Mobile pass, which had merged long ago.
  - Editor tool icons follow the theme. Each palette icon is now a function of `theme.colors`, re-rendered on `onThemeChange`. Steampunk, Studio and Chalk now set `wall` and `seesawStand`/`seesawBase`, so the Wall and Seesaw icons match their boards (copper, grey rubber, chalk). A uitest checks the Wall icon recolours on a switch with all 16 icons kept. Nothing in the editor is Space-only any more.
  - Studio/Chalk review (workflow wf_7ab7aa81-9da: three reviewers, each checked by a verifier): 28 findings, 23 confirmed. Fixed in three parallel worktrees (wf_181782b4-4fe) and merged.
    - Studio: REC ring and tag go out once the take ends; no broken-glass caption; XLR caption dropped; GOAL caption clears roofed goals; gate LED stays mid-slot; fan/zone captions fit their box; LCD keeps a fixed width and clears the board on landscape phones; transparent scrub track; tray fits in phone landscape.
    - Chalk: landscape status and timeline stay inside the frame; story ghost names at body size; gate labels nudged off their bar (main.js tags gate labels `gate: true`); done take-dots have a solid centre; matching disclosures; picker names no longer lose their last letter and clear the desktop ledge; backdrop cache keyed on every obstacle.
    - Shared: phone result/miss sheets fade at the top edge instead of slicing text; "new: …" badges sit inside the thumbnail at every screen shape; the coach hint, locked tag and encore caption go through `theme.draw.labels`.
    - Six new uitests, each confirmed failing on the old code (145 total). Desktop p95: Studio 5.7–9.4 ms, Chalk 5.1–6.8 ms.
    - Left: labels crossed by walls inside Jet Stream's zones (all themes, needs wall-aware label placement); Chord's plate B tag touches 'gate: A' (board layout, all themes); Studio's REC tag can sit on the goal meter for a moment as the marble drops in.
  - Wall-aware board labels. `main.js` tags the captions that `noBuild` and `fan` push, and moves each to its usual corner or the nearest spot along the bottom row, then the top row, then rows up from the bottom, that no wall, gate, pane, belt or scaffold crosses. Themes measure their own captions through a new `labelWidth` hook (Studio counts its letter spacing, Chalk its handwriting), and ghost-label reservations use the same spot. Fixed: Brittle (both zones), Jet Stream (both), Muffle, Crosswind in Chalk. Relay Race's fan caption is wider than its 40px column, so it stays. A uitest checks every board in Space.
  - Jono asked to make the repo public, add screenshots and publish to GitHub Pages. Added `tools/readme-shots.mjs` (`just readme-shots`), six JPEGs in `docs/screenshots/` (one board per theme plus two phones), a play link and screenshot grid at the top of the README, and `.nojekyll`. Pre-publish audit: no secrets in the tree or history. Removed the tailnet IP from this file (it stays in history, reachable only inside the tailnet). Commits carry the author email from git config.
  - App icon, install manifest and link preview: `src/icons/icon.svg` (three take rings round a marble, like the looper) rendered to 192/512/maskable/apple-touch PNGs and a 1200×630 `docs/og.jpg` card by `tools/icons.mjs` (`just icons`); `manifest.webmanifest` (standalone, start `./`); favicon, Open Graph and Twitter tags in `index.html`; title is now just "Overdub". A uitest fetches every icon, the manifest's icons and the card. Queue 16 scored (five look/mobile ideas).
  - Licensed GPL-3.0-or-later at Jono's request: the canonical FSF text as `LICENSE`, `"license"` in package.json, and a License section in the README. No third-party assets to exclude. New levels allowed again when ideas run dry (working agreement updated).
  - Full-screen play on phones: a ⛶ header button on landscape touch screens (hidden where `document.fullscreenEnabled` is false, on desktop, in portrait and in an installed app) toggles `requestFullscreen`, with `aria-pressed` kept in step. Found and fixed on the way: at 667×375 (iPhone SE sideways) the page laid out ~90px too wide in every theme (Studio also at 740 and, with ⛶, 844), so the phone zoomed out. Now under 800px landscape the title and board number hide, and Boards shows as ▦ on all landscape phones. A uitest checks 667 and 844 in all four themes, toggles full screen, and that ⛶ stays hidden on desktop and portrait.
  - Phone haptics: `fx.buzz()` wraps `navigator.vibrate`, with a gate the game sets (sound on, playing, not the picker's attract loop, not the encore, not paused, page visible) and reduced motion respected. `kick()` buzzes in step with the screen shake (4 ms per unit), a ghost arming buzzes 18 ms, and the goal plays 30-60-30-60-60. A uitest stubs `navigator.vibrate` and checks arm and goal buzzes, silence when muted and behind the picker.
  - Fix-up: the crossfade commit reached main with four theme uitests red. They read the page straight after clicking a menu item, but a view transition swaps the theme a frame later. They now wait through a `themed(page, id)` helper. The slip: a `just check | grep | tail && …` chain carried on past the failure, so checks are now run with the exit code captured on its own (`just check > log; rc=$?`).
  - Animated demo: `just demo-gif` plays Quartet's earlier golden takes, records the final take (four ghosts and the live marble to the goal) through a CDP screencast, and encodes a 480px looping GIF cropped to the board (~5 s, ~1.9 MB) that now heads the README. The encore is skipped and recording starts after the keep sweep settles. Playwright's own video recorder needs a bundled ffmpeg that isn't there, so the tool finds a working ffmpeg itself (`$FFMPEG`, `PATH`, then the Nix store).
  - Colour-blind check: `tools/cvd.mjs` (`just colourblind`, a uitest, and unit tests against Sharma's CIEDE2000 pairs) simulates protanopia, deuteranopia and tritanopia (Machado 2009, full severity) on each theme's takes and live marble and requires ΔE2000 ≥ 12 for every pair. Every theme failed: Steampunk's blue and purple takes were ΔE 3.1 apart for protans, Chalk's yellow and green 4.6. A local search nudged the palettes by 0–6 ΔE (Steampunk's purple moved 10, to a mauve), with lightness kept up so ghosts stay bright on the dark boards. Also removed a sentence the README's Accessibility section had twice.
  - Share line: after a solve on a built-in board, sharing copies `Overdub #<n> <name> ★★☆ · <k> ghosts · <n> parts <link>` and shows the line above the link; the solved card gains a 🔗 Share button, and Close goes back to the card. Before a solve it is still the bare link. A uitest reads the clipboard both ways. Dropped the Board spotlight (see its entry).
  - Loading splash: an inline script as the first thing in `<body>` puts `loading theme-<stored or asked id>` on it, so the theme's CSS backdrop applies before any module loads; `#splash` shows the icon (breathing, still under reduced motion) and the OVERDUB wordmark in the theme's title colours, and everything else is `visibility: hidden` until main.js's first frame, when the splash fades out in 300 ms. Before this a stored Steampunk choice flashed the Space look first. A uitest holds main.js back and checks the splash, the theme class and the hidden header, then the handover.
  - Tape-reverse takes and **Rewind** (board 15 of 31, after Slapback, difficulty 3), built, reviewed and fixed by workflow wf_f50e064a-29d in a worktree. `level.reverse` lists takes whose ghost plays backwards. `playback()` in sim.js reverses the frames and remaps events (portal jumps swap rings), and a reversed ghost that has got home to the spout stops touching anything. main.js plays every ghost through its take's `view`. Other parts: a ◀◀ `reverseBadge` hook in all four themes, a counter-clockwise looper ring, a timeline gutter, swelled notes, a one-time tip, and the custom-board codec (`rv`). The review found a reversed ghost parked solid in the spout that launched the live marble out of the top, and 105 of 303 take 1s left take 2 unsolvable. Rewind was redesigned: 0 of 273 are dead ends now. Audit: 273 / 125 / 101 (after a high take 1), all four cheese lines 0. The 60 existing recordings are bit-identical; 62 match in Chromium and Firefox. Open: the editor has no reverse control yet (links and code only), and reverse plus mute pads are not combined.
  - Editor reverse control: **Backwards** under Rules shows a `◀◀ ghost k` toggle per ghost on boards with 2+ takes (`aria-pressed`, undoable, clears the verified solution like any rule change), and disables them with a note when a reachable mute pad exists, matching the sanitizer. A uitest covers the toggle, `toLevel`, undo and the mute case. Sound kits are running as workflow wf_cd69aeb0-389 meanwhile.
  - Offline play: `sw.js` (network first, so a deploy always wins; cache fallback, navigations match without the query) is registered from main.js where service workers exist (https or localhost, so not the plain-http tailnet URL). The page posts the files it loaded before the worker took over, and the worker precaches the few fetched on demand (estimate worker, Steampunk gear art, install icons). A uitest compares the cache against `git ls-files` for `index.html`, the manifest and `src/`, then goes offline and solves Quartet. Dropping a file from the precache list makes it fail. Queue 18 scored.
  - Label leftovers: Chord's plate B letter sat under its own lid gate in every theme; a plate whose letter a gate passes within 14px of now has the letter drawn on the plate (only Chord qualifies). Studio's REC tag tries four spots round the live marble and takes the first clear of the goal (the `comet` hook now gets `{ avoid }`), and goes out once the marble is at the goal: across every golden final take the old spot overlapped the goal on 3978 ticks, the new one on 0. Relay Race's fan caption already reads cleanly since the label-placement pass. A uitest spies on the REC text.
  - Keyboard-only pass: the controls were already there (Enter on a tray button drops a part, arrows nudge, E turns, Tab to Run and Keep, F fast-forwards); what was missing was proof. A uitest now solves Hold the Door's two takes without the mouse, reading state only to steer. One finding: a long plank can't turn to 150° at the drop spot (a wall is in the way) but can at the target, so turn after moving; the tip text already says arrows move and Q/E turn, so no UI change.
  - Branch tidy: deleted 45 local `iter/*` branches, all fully merged into main (`git branch -d`, which refuses unmerged ones); none were on the remote. Only the two workflow worktree branches remain. From now on each iteration's branch is deleted after its fast-forward merge.
  - Picker filter: an All / Unsolved n / ★ to get n segmented control (`role=radiogroup`) in the picker header, hidden until a board is solved, hides the cards that don't match and is kept as `overdub.filter`; an empty option is disabled, and opening the picker focuses the first visible card. A uitest covers each filter, the reload and the fresh profile.
  - New-board ribbons: `overdub.seen` holds the boards you've opened; a board not in it gets a NEW tag on its picker card, a count pill beside the progress, and a **New** option in the filter (shown only when there are any), until you open it (attract runs and custom boards don't count). A first visit counts every board as seen. An independent review (wf_d5e933da-97e: two lenses plus a refuting verifier, 5 of 5 confirmed) caught that players from before this change would never see Rewind as new, since the key didn't exist yet; a player with prior progress now seeds from every board but `ADDED_BEFORE_SEEN` (Rewind). It also caught a card border that only showed in Space and looked like the current-board outline (dropped), a count that didn't stand out in Studio (now a pill), a 360px wrap (segments are `nowrap`), and 'new' meaning two things on one card (the piece badge now says `first: fan`). Rewind joins the title screen's attract loop. A uitest covers first visit, a seeded return, the New filter, opening clears it, and the pre-`seen` player.
  - Per-theme sound kits (workflow wf_cd69aeb0-389: build, independent review, fix). The audio engine moved to `src/audio.js` (`createAudio({ kit, … })`, reading the theme's kit on every note), and each theme brings a data kit in `src/themes/<id>-sound.js`. Steampunk: inharmonic bar, plate and tube-bell clanks, a breathing bellows bed, a ratchet on keep, and a valve hiss when a gate moves or a plate goes down. Studio: square, pulse and saw blips through snapping resonant filters, a detuned saw bed with tape hiss, a tape-stop dive on a mute cut. Chalkboard: xylophone, wood block, kalimba and log drum with a woody click, a felt bed, and a chalk squeak only on the star and goal. `tools/soundcheck.mjs` (in `just check`) renders a fixed script per theme offline with seeded randomness and pairwise-summed mixing so renders are byte-reproducible. Each section is judged against Space's (level, >8 kHz share), and Space must be sample-identical to main's pre-refactor audio code on all 12 board keys. The review caught reversed metal swells 4 dB hot, a whole-render-only level gate, and keep notes too quiet; all fixed. Tuned by numbers only: nobody has listened yet.
  - Audible keep in Space: Space's keep now plays its three notes at velocity 600 (−31.6 dB, +2 dB on Space's voice 1). soundcheck's reference gains `INTENDED`, a list of deliberate Space changes applied to the pinned pre-kit code before it renders, each with its reason. A stale entry that no longer matches throws, and the kit without the change fails the sample comparison, both checked.
  - Phone picker: on portrait phones up to 430px, a returning player (anything solved) loses the tagline, and the stats strip becomes one row of icon-and-number chips (the words stay for screen readers, visually hidden) with **Next: 3. Vanishing Bridge ▶** filling the rest and ellipsing if long. At 390×844 the first board now starts at 262px instead of 443, in all four themes. A first visit keeps the tagline. A uitest checks 360 and 390 in every theme: one row, grid in the top third, no overflow.
  - Toggle plates and **Light Switch** (board 21, after Bellows, difficulty 3), via workflow wf_d38bf3c3-680 (build, review, fix). A plate with `toggle: true` flips on or off on each arrival; gates and fans follow the latched state, delay gates follow it late. It counts the live marble and armed, unmuted ghosts, and a ghost replays its flips at the same ticks. New `latch` theme hook: a knob switch (Space), brass lever and lamp (Steampunk), OFF/ON bat switch with LED (Studio), hatched knob (Chalk), with ⇄ beside the letter. Flip diamonds show on the timeline, the miss card explains an even count, the editor has ⇄ Toggle, and the codec carries `pt`. Audit: 418 / 147, three cheese lines 0 (including A as a hold plate); 1 of 418 take 1s is a dead end. The review found the hold-plate tip describing switch A, and a miss card naming plates that were down; both fixed. 64 recordings match; the 62 existing ones are unchanged. Also merged: Phone picker (see above).
  - Ghost label vs the latch: `reserveLabels` now keeps ghost labels off a toggle plate's latch (at `latchAt`, as wide as it is drawn at the board's scale) and off the plate letter's ⇄, so on Light Switch the ghost 1 label steps above the switch instead of over it. The latch scale is one helper shared by drawing and reserving. A uitest wraps the ghost-label hook, scrubs take 2 while ghost 1 sits by switch A in all four themes, and checks the label box against the latch; it fails on the old code.
  - Landscape picker compaction: the returning-player picker rules now also apply to landscape phones (height up to 540px): one-row icon chips, no tagline, and Next pushed right; on landscape phones up to 760px wide the "Boards" heading is visually hidden. At 667×375 and 844×390 the grid starts at about 135px instead of 196–247. The phone-picker uitest now also covers both landscape sizes in every theme.
  - Drop the prototype label: the README title and intro, and the small "prototype" after OVERDUB in the in-game header (with its per-theme styling) are gone.
  - README screenshot refresh: the desktop grid now shows Light Switch (Steampunk, toggle plates) and Rewind (Studio, a reversed ghost) in place of Chord and Echo of an Echo, plus the picker on a desktop (Studio) and a phone (Steampunk) after solving the first nine boards through the game, so the cards show real machines and the stats strip. The new shots showed Studio's desktop picker card line breaking mid-phrase ("2 takes · par / 1"); the line now wraps whole phrases ("best 2 parts" drops to its own line), with a uitest in every theme that fails on the old CSS.
  - Haptics on toggle flips: a switch plate flipping clicks a vibrating phone, a double click ([14, 50, 14]) when it latches on and a single one ([14]) when it goes off, for the live marble and ghosts alike, under the same gate as the other haptics (sound on, playing, no reduced motion). A uitest plays Light Switch's golden run with a stubbed `navigator.vibrate` and checks the clicks follow the recorded flips one for one; it fails without the change.
  - Machines play on touch screens: on a coarse, hover-less pointer an IntersectionObserver watches the solved cards, and the first one wholly on screen plays its machine (the same `playCard` as hover), handing over as you scroll. A card's animation also stops once the picker closes; before, a card hovered as you clicked into a board kept animating hidden until the picker next rendered. A uitest checks one card plays on a phone, it moves on after scrolling, it stops behind the closed picker, and nothing plays on desktop without hovering.
  - Themed confetti: a new `confetti` draw hook draws each piece of the goal burst (fx.js keeps the physics and gives each piece its index `n`). Space keeps its paper squares; Steampunk throws small brass and copper gears (its cached gear sprite) among enamel rivets, Studio curled snippets of oxide-brown tape with a sheen (every third in a take colour), Chalkboard hatched chalk stubs trailing dust, seeded by the piece's index so they don't shimmer. A uitest solves First Take in every theme, counts hook calls at the goal and checks the three themes have their own.
  - Shortcut card on ?: `?` opens a modal `<dialog id="keys">` listing every game shortcut as `<kbd>` keys (styled per theme through the page variables), closed by ?, Esc or Got it; keys don't reach the game while it's open. The sidebar's Controls panel drops its four shortcut lines for "Press ? for the keyboard shortcuts", so the list lives in one place. Taken ahead of Reverse trail direction, which waits on Jono's answer about how much visual motion he wants. A uitest opens and closes it all three ways and checks B and M don't leak through.
  - Calmer confetti (asked by Jono: "too many flashy animations can be distracting"): the goal burst is 40 pieces instead of 70, plays once per run (a `cheered` flag on the recording, so scrubbing back over the goal or an encore doesn't fire it again), and never in the title loop behind the picker, where the goal only lights the title; the goal's screen kick follows the confetti. A uitest counts the pieces, scrubs back over the goal and watches the title loop through a goal; it fails on the old code.
  - Second reverse board, **Retrograde** (after Relay Race, difficulty 3, `reverse: [0]`), via workflow wf_ba5e733a-286 (build, review, fix). The first build was rejected by the reviewer as Rewind shifted 40 px down, with timing that never mattered; the fixer redesigned it from scratch. Take 1 races down a half-pipe, over its lip into a roofed pit; take 2 drops in slowly and stops on plate A under the lip; in take 3 you wait in the dip and ghost 1, playing backwards, comes racing back up the half-pipe and knocks you up a tube, through the door A opens, into the goal. Audit: take 2 -> A 186, take 3 solve 443, every cheese line 0 including no reverse and `reverse: [1]`; dead ends 0/90 sampled take 1s and 1/186 take 2s after the golden take 1. Star 5.9%. 66 recordings match, the 64 existing ones unchanged.
  - Retrograde review (an independent playtest of the redesign): sound to ship; the hint leads to the idea and take 3 isn't fiddly (172 solves after a natural take 2, only 24 without a working neighbour). Fixed: ghost 1 rests under the pit's "NO PARTS HERE" and hid the "NO"; no-parts zones now take `corner` (`br` default, `bl`, `tr`, `tl`) and Retrograde's pit puts its caption top-right under the ledge (uitest in all four themes). Accepted and documented: an empty take 2 works after about 1 in 10 fast take 1s (the backwards ghost knocks the replay onto A), 495 take-3 solves from the reviewer's example, now an `alt:` audit line. Queued: the "ghost 2" and "gate: A" label collisions it found, as a label pass.
  - Label pass: a ghost's name tag tries beside it (right, then left), then above, then below, and takes the first spot clear of walls, gates, panes, belts, scaffolding and other labels, keeping last frame's spot while it stays clear so tags don't flicker between spots; it falls back to the old stepping when nothing is clear. A gate's label tries its usual side, then the others round the gate, against every wall but its own. `crosses()` rejects walls by bounding box first, which keeps it cheap per frame. A uitest checks every gate label on every board against the walls and Retrograde's ghost 2 tag through take 3; it fails on the old code (gate: A on the tube wall, ghost 2 on the slot post).
  - Varispeed takes and **Fast Forward** (board 20, after Billiards, difficulty 3), via workflow wf_eac9dbb0-e50 (build, review, fix). `level.speed` maps ghost index to 2 or 0.5; `playback` retimes after reversing (double time keeps every second frame plus the last, events at floor(t/2), portal events at ceil(t/2); half time adds midpoints, events at 2t, cut at MAX_TICKS). Retimed replays list their portal ticks so `jumped(rec, t)` doesn't mistake a long 2× step for a portal jump (ordinary recordings keep the old distance check and stay bit-identical). A 2×/½× `speedBadge` hook beside the ghost and its timeline lane, ghost notes an octave up or down with the filter, a tip, a picker badge, card and status wording, and an editor Speed row (½×, 1×, 2×, disabled beside mute pads). Fast Forward: an empty take 1 replays at double time and knocks you up a chimney into the goal; at normal speed the knock peaks 100 px short. Audit: take 2 solve 83, cheese 0 for take 1, no speed and half time; star 7.2%. The review found the winning marble flying out of the open chimney top (capped), the looper ring scaling the arming tick (fixed in `ringSpan`) and unused imports. Determinism now also replays reverse and varispeed boards with every ghost at 0.5× and 2×.
  - Varispeed merge follow-ups: the editor's Backwards and Speed rows put their label on its own line and each ghost's ½×/1×/2× on an aligned row (they wrapped unevenly). The Studio phone-LCD uitest passed only by measuring the board mid-entrance-animation; it now waits for fonts and finite animations, which showed the landscape LCD really sat 5.7 px from the board against a 6 px rule, so the LCD's padding drops a pixel top and bottom on landscape phones.
  - Picker opens without freezing: renderSelect now builds the cards with empty pictures and `fillThumbs` draws them in 12 ms slices between tasks, on-screen cards first and filtered-out ones last (already-cached pictures fill in the first slice, so reopening stays instant); a card becomes `has-machine` and playable once its picture is drawn, and the touch autoplay watches every card for that. The ⏱ stat re-ran every solved board's golden solution: maker ticks are now kept in `overdub.maker` keyed by an FNV fingerprint of the board, the missing ones computed one per task after opening. Profiling the cold open with 20 solved (unthrottled, host at load ~100): the blocking work left at open is the first slice and the stats strip with known ticks. Tests wait for pictures to fill (`filled`); a new one checks the maker cache and that a stale entry is ignored.
- **2027-01-02 morning:**
  - **Call and Response** (board 2, after First Take, difficulty 2, 2 takes), via workflow wf_8eea3e02-1b4 (build, review, fix). It fills the only gap of 2 or more in the picker (First Take d1 went straight to Hold the Door d3), so the start now runs 1, 2, 3, 2, 2, 3. Take 1 needs no parts to roll onto plate A, and take 2 tips the other way, round to the trapdoor its ghost holds open. It is now the first board with plates, so the plates tip shows there. Audit: take 2 solve 364, cheese 0 for one take and for no plate; dead ends 1/715; star 7.1%. The review fixes trimmed the hint so it no longer gives take 2's direction, and lowered the goal so Steampunk's plaque and Studio's MASTER OUT caption clear the trapdoor.
  - **Porch Light** (board 24, after Light Switch, difficulty 3, 2 takes, `reverse: [0]`), via wf_8eea3e02-1b4. Take 1 winds down into a well onto toggle switch A; played backwards, ghost 1 flips A on at tick 1 and climbs out. Take 2 rides a slow three-ramp zigzag and reaches the trapdoor about 3 s later, when a hold plate would long since have shut it. Audit: take 1 -> A 120, take 2 101, take 2 after a flat take 1 71, every cheese line 0 (no reverse, A as a hold plate); dead ends 0/1434. The review found the first build was mostly Rewind again, so the zigzag redesign makes the latch visibly carry the door; a sim test now guards against the old one-plank under-par solve.
  - **Left On** (board 30, after Muffle, difficulty 4, 3 takes), via wf_8eea3e02-1b4. Ghost 1 rides take-1 scaffolding into a sealed box and crosses switch A twice (on, then off), so take 2 has to put a mute pad on ghost 1 between the flips to leave A on. Audit: take 2 -> A on 93, take 3 200, every cheese line 0; a 640k-run two-plank sweep found no way round the mute. Dead ends 0/93; star 11.5%. The review fix widened the MUTE 1 pit and sloped its floor so ghost 2's tag rests clear of the walls. The reviewer found it plays nearer difficulty 3.
  - **Odd One Out** (board 34, id `two-switches`, after Retrograde, difficulty 4, 3 takes), via wf_8eea3e02-1b4. Toggle switch A spans the whole box, so every marble flips it; switch B spans only the left chute. The trapdoor needs both on, so exactly one of three marbles must go down the chute, and a bare drop after a left-tipping plank follows it down and shuts B again. Audit: take 2 -> B on 158, take 3 114, every cheese line 0; B as a hold plate gives only 12, so the toggle matters. Dead ends 1/158 in the golden order. Star 7.9%. The review caught a 2-take cheese (35 of 168 first takes); the redesign removed it. It was renamed from Head Count because batch 2 has a Headcount.
  - **Round Trip** (board 37, after Pinball, difficulty 4, 3 takes), via wf_8eea3e02-1b4. One portal ring works both ways: take 2 drops down a shaft through it onto plate A, which powers the fan, and take 3 is thrown back up the same shaft by ghost 1's seesaw slam and comes out under the fan. It joins the title loop between Chord and Belt Relay. Audit: take 2 -> A 109, take 3 95, every cheese line 0 (shaft first, no ring, no fan, no seesaw); dead ends 0/109. The review fixes mirrored the layout so it stops echoing Quartet's left half, trimmed the hint to the rules, and moved it from after Quartet to after Pinball.
  - Boards batch 1 integration (`iter/boards-batch-1`): merged the five boards above. Only the uitests and README conflicted, and every board kept its proposed spot in the picker, so nothing was reordered. `ADDED_BEFORE_SEEN` now lists every board added since `overdub.seen` shipped (the five plus Fast Forward, Light Switch and Retrograde), so a player from before it sees them all as NEW. The audit's suggested difficulty now ignores `alt:` and `compare:` lines (Odd One Out's hold-plate comparison was pulling it to 5). The long-status-line uitest waits for the board's entrance animation to finish; it failed about 1 px off under load. Check: node --test 317, uitest 186 ok, no page errors in shots or mobile-shots, all 86 recordings match in Chromium and Firefox, soundcheck passes.
  - Boards batch 1 merge (main session): batch 2 also built a board with the id `round-trip` (portal + reverse); it was renamed Return Ticket (`return-ticket`) on its branch before batch 2's integrator runs. After the rename its audit gives take 2 140, every cheese line 0. The batch scripts' integrate filter also let a board through whose review or fix had failed (it fell back to the build's own check); it now needs a review that keeps it and, if the review had findings, a finished fix that passed the check.
  - **Return Ticket** (board 17, id `return-ticket`, after Rewind, difficulty 3, 2 takes, `reverse: [0]`), via workflow wf_906d887d-16c (build, review, fix). Built as Round Trip, it was renamed because batch 1's portal finale already had that id. Take 1 drops down a tube into the entrance ring and rolls down switchbacks from the exit; played backwards, ghost 1 climbs back up, goes in at the exit ring, shoots out of the entrance straight up the tube, and knocks a marble parked there on a plank up into the goal. Audit: take 2 solve 140, after a low take 1 121, every cheese line 0 (take 1, empty take 1, no reverse, no portal). Dead ends 0/576. Star 9.3%. The review fixes shortened the stub so it no longer crosses the ghost 1 label, added a slanted roof that tips the winning marble onto a goal shelf, cut the recipe from the hint, and documented the rare routes in the README (shoving a marble back through the exit ring, and an empty take 2 after about 1 take 1 in 300).
  - **Slow Fuse** (board 20, after Crosswind, difficulty 3, 2 takes), via wf_906d887d-16c. Plate A runs a fan at once and drops a bridge 2 s later through a delay gate, so take 2 has to ride the air in the window that ghost 1's press opens and then closes. Audit: take 1 -> A 447, take 2 76 (alt lines: 103 after a slow take 1, 288 after a fast one), every cheese line 0 (one take, empty take 1, no delay, no fan). Dead ends 16/447. The review fix slowed the lift (push -1710) so press timing matters: 40% of first-try planks now solve, down from over half. It also moved ghost 1's rest spot clear of A's letter and raised the tunnel roof so the goal labels clear it.
  - **Ballast** (board 30, id `seesaw-relay`, after Echo of an Echo, difficulty 3, 3 takes), via wf_906d887d-16c. It answers the shelved Counterweight idea: a ghost resting on an arm pins the seesaw. An empty take 1 lands on the long arm and gets dumped, so take 1 has to be steered down a pipe onto the short arm. Take 2 then rolls down the pinned long arm onto A, and take 3 drops over the funnel's lip while ghost 2 holds the gate open. Audit: take 2 -> A 159, take 3 646 (a little over the target), every cheese line 0. Dead ends 1/229 take 1s and 0/159 take 2s. Star 6.8%. The review rework made take 1 a real choice, closed a squeeze where ghost 2 pushed the marble through the post, cut the hint down to the rule, and sped up the golden solution (finishes at tick 578, was 935).
  - **Hairpin** (board 35, after Chord, difficulty 2, 2 takes), via wf_906d887d-16c. A breather in the hard run and a refresher on seesaw slams before Relay Race: take 1 turns the marble back at the one bend of a hairpin road that has no floor, so ghost 1 winds all the way down and lands hard on the short arm, while take 2 drops off the road early to wait on the long arm. Audit: take 2 solve 183, every cheese line 0 (one take, empty take 1, wait first, no seesaw). Dead ends 0/305. Star 7.7%. The review fixes reworded the hint and notes from bridging the gap to turning the marble back, so the hint no longer says where each plank goes.
  - **Headcount** (board 40, after Quartet, difficulty 4, 4 takes), via wf_906d887d-16c. Plate A sits under a glass lid that needs two different marbles. The tray has 3 planks for 4 takes, so the no-parts take must come first, and its ghost goes the long way round to knock the last marble into the bin. Of the other takes, one spends itself on the glass and the next breaks through onto A, which opens the bin's door. Audit: take 2 -> glass 323, take 3 -> A 172, take 4 62, every cheese line 0 (including no knocker, and glass that never breaks). Dead ends 0/323 take 2s and 7/172 take 3s. Star 6%. The review fix made the bin mouth taller, which took the board from difficulty 5 to 4. It also changed the hint to say be waiting in the dip, and narrowed the vault slot.
  - Boards batch 2 integration (`iter/boards-batch-2`): merged the five boards above. Headcount's branch was cut from the older main, so its README, gallery and audit conflicted as well as the uitests. Hairpin and Ballast each added to the Seesaw bullet, and the two were combined. Every board kept its proposed picker spot, they don't collide, and no existing board moved. Hairpin's difficulty-2 dip at 35 is a deliberate breather. `ADDED_BEFORE_SEEN` gains the five ids, so a player from before `overdub.seen` sees them as NEW; a player with a seen list gets them as NEW automatically. The README's share example is now `Overdub #39 Quartet`. Check: node --test 347, uitest 191 ok, no page errors in shots or mobile-shots, all 98 recordings match in Chromium and Firefox (the 88 existing ones unchanged), soundcheck passes. Picker screenshots are in /tmp/boards-batch-2/.
  - Boards batch 2 merge (main session): re-ran the full check on `iter/boards-batch-2` with its own shot folders (batch 3's agents share `/tmp/overdub-shots`), looked at the five new boards mid-run, and fast-forwarded main. Slow Fuse's 16/447 dead-end take 1s and Ballast's 646 key-step count are accepted: redo and undo ghost get a player out, and 646 is only just over the ~600 guide.
  - README refresh after batches 1 and 2: the Studio and Chalk screenshots now show Fast Forward (a double-time ghost with its 2× badge) and Round Trip (one portal ring both ways) instead of Rewind and Bellows; all eight shots regenerated (the picker shows 44 boards). The piece bullets were already current from the batch integrators.
  - Reverse trail direction: between takes, a reversed ghost's dashed trail has small static arrowheads every 70px pointing the way it will replay (ends kept clear, portal jumps skipped), through a new `trailArrow` theme hook; forward and retimed ghosts get none. Static, so within Jono's no-new-motion preference. A uitest reads each arrow's heading off the canvas transform and checks it against the reversed view on Rewind and Porch Light, and that Hold the Door and Fast Forward draw none; it fails with the arrows flipped or missing.
  - Look pass over batches 1 and 2 (the ten new boards in all four themes, final take at 20–80%): three ghost-tag clashes fixed. Left On's ghost 2 tag sat on the MUTE 1 speaker icon (only the caption line was reserved; the icon row is now too). Headcount's ghost 2 tag ran into Steampunk's "glass: shattered" and Chalk's centred "glass: smashed" (the glass caption reservation now spans the widest theme's text). Ballast's ghost 1 tag crossed the seesaw beam in Steampunk (board seesaws, at their current tilt, now count as walls for tags). When no spot is clear, a tag now takes the least-crossed of ten spots instead of stepping up regardless of walls: tags on walls across every board at four moments went from 18 to 14 of 408. A uitest covers the three boards in every theme and fails on the old code.
  - Board data invariants (`test/boards.test.js`): unique ids and names; a hint, difficulty 1–5, a caption per golden take and an on-board star for every board; every board has audit STEPS (and no STEPS for missing boards); every board but catapult, uphill, brittle and pinball has a gallery line; `ATTRACT` and `ADDED_BEFORE_SEEN` in `main.js` name real boards once each. Reinstating batch 2's duplicate `round-trip` id fails three of the five.
  - Chalk-drawn trail arrows: Chalk overrides `trailArrow` with a two-stroke chalk chevron through its `stroke` helper, the wobble seeded by the arrow's board position so a paused board redraws the same. Checked on Rewind and Return Ticket.
  - Title loop: Return Ticket (5th) and Fast Forward (10th) join `ATTRACT`, so it shows a backwards ghost through a portal and a double-time ghost; both reach the goal in the loop with no page errors. The picker filter by piece was dropped (clutter).
  - **Half Time** (board 25, id `half-time`, right after Fast Forward, difficulty 3, 2 takes, `speed: { 0: 0.5 }`), via workflow wf_764ec156-58c (build, review, fix). An empty take 1 rolls over plate A early and drains away. The trapdoor A opens sits in a sloping floor, so you can't wait on it. Dropping straight down the chute gets there long before ghost 1, at half time, reaches A; the long way round, over the high shelf and back along the floor, arrives while the slow ghost holds A. At normal speed nothing reaches the trapdoor while A is held. Audit: take 2 solve 68, every cheese line 0 (one take, no speed). The review found the first version never made the player use the slowness: the whole route could be built in take 1. The fix made take 1 empty with a one-plank tray, so the route has to be built in take 2.
  - **Pre-echo** (board 21, id `pre-echo`, after Slow Fuse, difficulty 4, 2 takes, `reverse: [0]`), via wf_764ec156-58c. It combines reverse with glass: a backwards ghost's last touch comes first, so take 1 has to stop on the ledge just past the pane. Then ghost 1 touches the glass within a second of take 2 starting, and it breaks as you land. If take 1 rolls on, or ghost 1 plays forwards, the ghost reaches the glass after you've gone. Audit: take 2 solve 109, late catch 26, every cheese line 0 (one take, empty take 1, no reverse in three variants). The review found the first version shallow (the Knock Twice plan worked unchanged). The fix made when take 1 touches the glass the actual choice, and renamed the id from glass-reverse.
  - **Fast Rewind** (board 40, id `fast-rewind`, after Retrograde, difficulty 4, 2 takes, `reverse: [0]`, `speed: { 0: 2 }`), via wf_764ec156-58c. It is the first board with a ghost both reversed and at double time. An empty take 1's ghost races backwards up its long route. A plank that tips take 2 back left onto the curve has you meet it head-on on the ramp past the hump, and the double-time knock throws you above the spout into the goal. Audit: take 2 solve 47, every cheese line 0 (one take, no reverse, normal speed, half time, forwards at 1x). Nine take-1 planks under the spout also let an empty take 2 work; a sim test checks they still need reverse and 2x. Star 8.5%. The review fix changed the hint to say keep an empty first take, because spending the one plank in take 1 leaves almost every take 2 unsolvable.
  - **Overtake** (board 41, id `double-relay`, after Fast Rewind, difficulty 4, 3 takes, `speed: { 0: 2 }`), via wf_764ec156-58c. Two ghosts arrive out of order. Take 1 goes the long way to plate A on a long slow belt. Take 2 goes the long way round on a crawling belt and the ramps into the dip. Ghost 1 at double time is holding A, so the chimney door is open, before ghost 2 comes round and knocks take 3 up into the pocket. At normal speed ghost 1 would still be on the belt. Audit: take 1 -> A 84, take 3 66, all 11 cheese lines 0 (including three normal-speed pairs and half time). Dead ends: 0 in every case swept. Star about 8%. The review blocker was that it solved at normal speed; the fix slowed both laps with belts and added two no-parts zones. Open: the take-2 card says "It ended holding plate A" (ghost-press wording in main.js), and Studio's REC tag covers "GATE: A" while the marble waits in the dip.
  - Doorstop (wf_764ec156-58c, an early empty-take-1 plate board after First Take) was dropped at integration. Its branch was cut before batch 1, and Call and Response already teaches the same lesson in the same spot: an empty take 1 on A, keep it, the ghost holds the door, one plank under the spout. The two hints nearly match.
  - Boards batch 3 integration (`iter/boards-batch-3`): merged the four boards above. Fast Rewind and Half Time were cut from the older main, so levels, audit, gallery and uitests conflicted. Three boards added to the Varispeed bullet; the sentences are in picker order. Fast Rewind and Overtake both asked for the spot after Retrograde; Fast Rewind (2 takes) goes first, then Overtake (3). Pre-echo moved from after Return Ticket to after Slow Fuse, so a difficulty-4 board no longer drops straight to Conveyor Loop's 2; it now leads into Memory Lane and Billiards. No existing board moved. README sentences now say Odd One Out comes after Overtake, and the share example is `Overdub #43 Quartet`. `ADDED_BEFORE_SEEN` gains the four ids. Rebased onto main 85f84fa before the final check. Check: node --test 377, uitest 197 ok, no page errors in shots or mobile-shots, all 114 recordings match in Chromium and Firefox, soundcheck passes. Picker screenshots are in /tmp/boards-batch-3/.
  - Boards batch 3 merge (main session): merged main (the title-loop change) into `iter/boards-batch-3`, re-ran the full check with private shot folders, looked at the four boards mid-run, and fast-forwarded main. Doorstop is archived as `archive/board-doorstop`. Open from the integrator: Overtake's take-2 card says "It ended holding plate A", and in Studio the REC tag covers "GATE: A" while the marble waits in the dip.
  - Phone look pass over the fourteen new boards (390x844 portrait and 844x390 landscape, all four themes, final take at 60%): the only clash was a ghost's tag landing on its own ◀◀ or 2× badge, which grow on a phone (Fast Rewind in Steampunk; Rewind, Half Time and Fast Rewind at some ticks in every theme). `ghostMarks` now returns the box its badges cover and the tag treats it as taken. A phone uitest samples five moments on five reverse/varispeed boards in every theme and fails on the old code; tags on walls across all boards stay at 14.
  - The phone-badge merge went to main with a red check (rc=1: 'atmosphere: dust motes … hold still under reduced motion' failed once at load ~18 and passed three times alone); the merge command read pass counts instead of the rc line. The test now waits for fonts and finite animations before sampling, like the Studio LCD test, and the next full check was green. Merges are now gated on `grep -q '^rc=0$'` in the same command.
  - Overtake follow-ups: the take card's plate sentence now follows the live marble's own path (`inRect` over `rec.frames`, `inRect` now exported from the sim with no behaviour change) instead of `platesDown`, which counts ghosts, so Overtake's take 2 no longer says "It ended holding plate A" because ghost 1 rests there; a uitest checks both takes and fails on the old code. The comet hook's `avoid` is now a list (goal first, then every placed board label and ghost tag), and Studio's REC tag takes the first spot clear of all of them, falling back to clear of the goal, so it no longer covers Overtake's GATE: A.
  - Perf spot-check: added Headcount, Overtake and Round Trip to `tools/perf.mjs`. Under load ~11 the numbers were order-dependent noise (swapping the order swapped which boards went over budget), so nothing to fix yet; the perf gate still needs a quiet machine.
  - Label leftovers: a sweep of every board's golden run (a tag sampled every 12 ticks against walls, gates, panes, scaffolding and belts) found 13 boards with a tag on a wall for a moment. Ghost tags now try spots 26 and 40 px out before settling for the least-crossed one, so Half Time's and Jet Stream's tube ghosts put their tags outside the tube; 6 boards are left, each for a frame or two. `clearSpot` now also keeps captions off plate letters, falling back to wall-clear only. Muffle's no-parts zone grew 15 px down past the pit floor (no part fits or matters there) so its caption sits under the floor instead of round plate A; a uitest checks no plate letter sits inside any caption.
