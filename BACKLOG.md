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
  - Demo mode: captions, input blocked, Esc stops, restore your attempt.
- Tooling:
  - `tools/solve.mjs`: a brute-force single-part solver, used for solvability, cheese and difficulty.
  - `tools/shots.mjs`: a Chromium run of every board.
  - 26 node tests, including the ghost-rule invariants and regression tests for the seesaw bugs.

## In progress

- Physics tuning pass to make placement more forgiving (branch `iter/tune-physics`). See the 2026-12-31 entry in the session log.

## Next (in priority order)

1. **Forgiving physics.** Many solutions fail if a part is 10 px off. Measure the working region of each board's key step with the solver, then tune restitution and friction, or add catch lips to landing spots. Keep one-take cheese at 0.
2. **Select, then edit.** Tap or click a part to select it, and show rotate / flip / delete buttons on it. This replaces the hidden Q/E, scroll and right-click controls, and it's the first step towards mobile.
3. **Goal rule.** Brushing the goal and bouncing back out counts as a win. Either make that feel intended (flash and chime at the touch, which already happens) or require the marble to stay in for a moment.
4. **Readability polish.** A caption for the take dots, the seesaw's long and short arms, a lock hint when hovering a locked part, and ghost labels that don't overlap plate labels.
5. **Playground seesaw purpose.** No solution uses a seesaw launch there. Either call the seesaw optional or add a ledge that only a launch can reach.

## Later

- **Mobile support.** The board and tray already use pointer events, and `touch-action: none` is set. Still to do:
  - Select-then-edit handles (Next item 2).
  - A portrait layout with the board on top and the tray and controls as a bottom bar.
  - Bigger touch targets.
  - A check on real phones through `http://lute:8123`.
- **Art pass.** Proper part icons and materials. The current icons are drawn by the board renderer.
- **Cross-browser determinism.** Golden solutions are only checked in Chromium. Seesaw trig could differ in Firefox or WebKit. Either add Firefox to `tools/shots.mjs` or use lookup-table trig.
- More parts from BRAINSTORM.md: the Tally glass pane (breaks after touches from N different takes), and Sustain / Mute pads that freeze or erase a ghost.
- A timeline scrubber with divergence markers, and shareable solution URLs.

## Session log

- **2026-12-31:**
  - Brainstorm, then the first prototype.
  - Added seesaws and the Catapult board, removed the diorama, and did a clarity pass.
  - A 3-reviewer review (new player, physics, levels) led to a batch of fixes. Dropped Two Hands because it repeated Hold the Door.
  - Added the trampoline, serving over Tailscale, and the first commit.
  - Started the physics tuning pass.
