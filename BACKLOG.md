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
- For now, focus on the core mechanics and the UI, in small iterations, with **few levels**. Don't add boards unless asked.
- 3D isn't doing much for us. The diorama was removed, and the game stays flat 2D.
- He has a limited weekly Claude budget, so prefer focused inline work over large multi-agent runs.
- Committing and branching are fine without asking.

## Implemented

- A deterministic fixed-step sim with marble vs. walls, planks, trampolines and seesaws. It includes ghost replay with the arming rule, and ghosts only touch parts from their own take.
- The take flow: run, then keep as ghost or redo, plus undo ghost. Your last try shows as a faint line after redo.
- Parts: plank, long plank, trampoline (restitution 0.8), and seesaw (lopsided 90/45 in the tray; level seesaws can have any arm lengths).
- Placement rules: on screen, clear of the spout, and seesaws can't swing into walls or parts.
- Boards: First Take, Hold the Door, Catapult, Billiards With Yesterday, Playground. Each has a golden solution and demo captions.
- UI:
  - A status line with the next step, and a result card with action buttons.
  - A how-it-works panel and legend. The live marble is always white; ghosts use their take's colour.
  - Drag or click-click from the tray, with canvas-rendered part icons.
  - Select, then edit: clicking one of this take's parts shows ⟲ ⟳ ⇄ ✕ buttons above it (⇄ appears only for seesaws). Rotation skips angles where the part may not go.
  - The short arm of a lopsided seesaw has a weight drawn under it.
  - The goal flashes bright once it's reached, so touching it and bouncing back out reads as a win; that's the rule for now. A "takes" caption sits by the take dots, and hovering a locked part shows "🔒 locked (take N)".
  - Demo mode: captions, input blocked, Esc stops, restore your attempt.
- Tooling:
  - `tools/solve.mjs`: a brute-force single-part solver, used for solvability, cheese and difficulty.
  - `just audit`: solution counts for each board's key step. Physics constants live in `TUNING` in `src/sim.js`, and the audit can override them.
  - `tools/shots.mjs`: a Chromium run of every board.
  - 26 node tests, including the ghost-rule invariants and regression tests for the seesaw bugs.

## In progress

- Nothing. Pick from **Next**.

## Next (in priority order)

1. **Jono's playtest feedback.** He hasn't played since the clarity pass, so ask him, then act on it before anything below.
2. **Playground seesaw purpose.** No solution uses a seesaw launch there. Either call the seesaw optional or add a ledge that only a launch can reach.

## Later

- Ghost labels can overlap plate labels, for example "ghost 1" next to "A" on Hold the Door.

- **Mobile support.** The board and tray already use pointer events, and `touch-action: none` is set. Still to do:
  - Select-then-edit handles exist (DOM buttons over the canvas), but they need bigger touch sizes.
  - A portrait layout with the board on top and the tray and controls as a bottom bar.
  - Bigger touch targets.
  - A check on real phones through `http://lute:8123`.
- **Art pass.** Proper part icons and materials. The current icons are drawn by the board renderer.
- **Cross-browser determinism.** Golden solutions are only checked in Chromium. Seesaw trig could differ in Firefox or WebKit. Either add Firefox to `tools/shots.mjs` or use lookup-table trig.
- More parts from BRAINSTORM.md: the Tally glass pane (breaks after touches from N different takes), and Sustain / Mute pads that freeze or erase a ghost.
- A timeline scrubber with divergence markers, and shareable solution URLs.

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
  | Hold the Door | take 1 to plate A | 181 |
  | Hold the Door | take 2 | 3441 |
  | Catapult | take 2 | 136 |
  | Billiards | take 2 | 102, after lowering its lip (was 60) |
  | Playground | take 1 to plate A | 336 |
  | Playground | take 2 | 977 |

  One-take cheese is 0 for both Catapult and Billiards.

## Session log

- **2026-12-31:**
  - Brainstorm, then the first prototype.
  - Added seesaws and the Catapult board, removed the diorama, and did a clarity pass.
  - A 3-reviewer review (new player, physics, levels) led to a batch of fixes. Dropped Two Hands because it repeated Hold the Door.
  - Added the trampoline, serving over Tailscale, and the first commit.
  - Tuning pass: added `TUNING` and `just audit`, learned that lower bounce hurts (see Findings), and widened Billiards' goal mouth.
  - Select-then-edit handles, and the seesaw short-arm marker.
  - Goal flash on reach, a takes caption, and the locked-part hover hint.
