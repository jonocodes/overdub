# BRAINSTORM: an original contraption puzzle game

> Status: greenfield brainstorm, 2026-12-31. Inputs: six idea lenses (mechanics, spatial, goals, social, feel, market/tech), three concept pitches (OVERDUB, PANEWORK, CAUSEWAY) and two critics (fun/novelty, scope/feasibility). All names below are working titles. Check trademarks before using any of them publicly.

---

## 1. TL;DR

- **Recommendation: build OVERDUB.** It is a 2D contraption puzzler where you build a machine in *takes*, the way a loop pedal builds a song in layers. Each earlier take replays as a solid, glowing echo that your next take can ride, bump and trigger. One marble can do the work of three. Both critics ranked it first (8/10 from each).
- **Graft on two wins from the runners-up.** From CAUSEWAY, take the board format: every board has an inbound port and an outbound contract, so World 1's 20 boards chain into one long Rube Goldberg machine that plays as a finale. From PANEWORK, take the idea that 3D is for watching. You edit flat; on success the takes pull apart into a glass-plate diorama, and that view is the share image.
- **Fix the critics' fatal flaws before writing code.** Three things need fixing. The game must not drift into plate-timing puzzles, so add long-chain boards and an "echoes required" solver check. The echo rules must be readable, so echoes look hollow until they become solid and only free bodies leave solid echoes. Reliability must not punish the core mechanic, so it earns a star but never blocks a solve.
- **Build determinism first.** Use a fixed-step headless simulation, quantized placement, a per-tick state hash, golden-solution tests and invariant property tests from the first commit. The game's rules *are* the test suite, and the same replay format gives share URLs, Stage Fright, Reconstruct and Tamper at almost no extra cost.
- **Four small prototypes come before any art.** (0) A determinism harness. (1) Can players predict Take 2 and enjoy building on it? (2) Is there enough puzzle space, and can a solver detect cheese? (3) Does the chained finale plus the glass diorama deliver the big-machine payoff? Solid shadows wait as the single new system for World 2.

---

## 2. Recommended concept: OVERDUB

*Fallback titles: "Three Takes", "Exposure". Original name, characters, art and levels. Genre ancestry stays at the level of mechanics: parts, chains, histograms.*

### Logline
Build a chain-reaction machine in layers with your past selves. Every take replays as a solid glass echo that your next take can use. When the machine works, the layers pull apart into a glass diorama and hand the ball on to the next board of one world-sized machine.

### Core fantasy
*"I built this together with my past selves, and it's one link in something huge."* On Take 3 you watch two earlier takes, which have now become scenery, open a gate at exactly the right moment for the live marble, and you realise you planned every layer. At the end of the world, all 20 of your boards fire as one unbroken cascade.

### Core loop

**Moment to moment (seconds)**
1. **Build.** Drag parts from the tray onto a quantized grid: positions snap to 1/8 of a unit and angles to 15°. Nothing is ever pixel-perfect.
2. **Record (Space).** The take plays and is recorded.
3. **Overdub.** The board resets. The last take replays as a tinted echo. You may only **add** parts. Nothing placed in an earlier take can move, just as a loop pedal only adds layers.
4. **Scrub.** The timeline has one lane per take. A **divergence marker** shows the first tick where this take stopped matching the one before it. Fast-forward skips the unchanged prefix at 4x.
5. **Branch.** To change an earlier take you press *Branch from Take 1*. This discards the later takes, and undo brings them back. Parts left orphaned return to the tray automatically. There is no silent re-recording.

**Per board (3 to 10 minutes)**
Read the board: the inbound port (what arrives, where and when), the outbound contract, the tray and the take cap (2 to 3 in World 1). Build Take 1, then overdub. The goal is checked on the final take. On success you get a stat card, histograms, the Stage Fright strip, the glass-plate pull-back and the Print. You can then re-solve for a different score axis.

**Meta (hours)**
World 1, "Contact Sheet", has 20 boards shown as thumbnails on a photographer's contact sheet. Each solved thumbnail becomes *your* Print. Board N's outbound contract is board N+1's inbound port, so the finished sheet is one machine. Stars unlock 5 Encore boards.

### The echo rules: one page, all testable
These fold in both critics' rule fixes. The guiding sentence, which the game teaches on board 2, is: **"Echoes are the past. The past doesn't know about anything you added since."**

1. An echo replays the recorded poses and velocities of **free bodies** (marbles, dominoes, buckets, loose planks). It cannot be pushed and acts with infinite mass.
2. **Jointed parts** (seesaw, pendulum, gate) replay *visually only* in World 1. This avoids an infinite-mass echo fighting a live seesaw on the same pivot.
3. Echoes **pass through** static parts and other echoes, because the past didn't contain your new plank. Where an echo crosses a static part it fades, so the pass-through reads as intended.
4. Echoes are **solid to live moving bodies** and **trigger sensors** (plates, bells, Tally Glass).
5. **Arming.** An echo is *unarmed* against any live body with the same body ID while the two overlap. Only once they have separated does it become armed. Unarmed echoes are drawn as a hollow outline and armed ones as frosted, edge-lit glass, so this hidden state is always visible.
6. **An unarmed echo is not a separate event.** While past and present coincide, the echo doesn't count toward sensors or Tally Glass. This closes a gap none of the pitches caught: without this rule, a take with no new parts would break Tally Glass earlier than the take before it.
7. Parts cost 1 each, however many takes they stay on the board.

Resulting **invariants**, which are tests in CI:
- **Take invariance.** A take with no new parts is bit-identical to the previous take.
- **Prefix invariance.** Take k+1 matches take k up to the first tick a live body touches a part added in take k+1 or an armed echo. The divergence marker and fast-forward read this same value.
- **Echo fidelity.** An echo's pose at tick t equals the recorded pose, unless an echo-edit event (Sustain or Mute) appears in the log.
- **Self-echo safety.** No contact impulse occurs between a body and any unarmed echo of itself.
- **Tally correctness.** A Tally N pane can never break before take N.

### Signature mechanics, with example puzzles

**1. Overdub Takes: "Two Hands".** A gate opens only while plates A and B are both pressed. You have one marble, three takes and 3 parts.
- Take 1: the fixed ramp rolls the marble onto plate A.
- Take 2: add a plank deflector so the live marble rests on B instead. The Take 1 echo still rolls onto A, so both plates are pressed and the gate opens, but the marble is stuck on B.
- Take 3: add a seesaw that holds the live marble for 1 second, then tips it through the open gate to the bell.

One marble does three jobs. Par is 3 parts.

**2. Meet Yourself: "Billiards With Yesterday".** The bell sits on a ledge too high for any spring in the tray.
- Take 1: the marble flies off a steep chute and misses.
- Take 2: a plank cradle stops the live marble at the bottom of Take 1's arc. The armed echo arrives at t=3.1s, hits the live marble and drives it up a curved ramp onto the ledge.

Your failed take becomes the cue ball. This was the best single moment in any pitch.

**3. Tally Glass, counting distinct takes: "Third Time Lucky".** A Tally 3 pane breaks only once it has been touched by 3 *different* takes, live included. It is a door that physically cannot open before the final take. The puzzle is ordering: all three paths must reach the glass, and the live marble has to arrive *last*. If it arrives first, it bounces off a pane that the echoes will only break afterwards.

**4. Sustain Pad and Mute Strip (sensors only echoes can see; live bodies ignore them).**
- *"Bridge of Yesterday"*: in Take 1 a loose plank tumbles into a 6-cell gap and is lost. In Take 2 its echo hits the Sustain Pad at the gap's lip and freezes across it as a bridge. The live marble, rerouted by one new plank, rolls across.
- *"Crowded Cup"*: by Take 3 the earlier echoes are sitting in the goal cup. A Mute Strip across the mouth of the cup erases them as they arrive.

**5. Ports and long chains, the fix for plate-timing drift: "Domino Memory".** Every fifth board is a long board where echoes are one link in a 6 to 8 link cascade, not the whole trick.
- The inbound port fires a steel ball. It topples a row of 5 dominoes, which fall flat in Take 1.
- In Take 2 the domino echoes lie flat as a solid walkway from t=3s. Meanwhile you add one block, so the *live* dominoes stay standing and form a wall that funnels the live ball into a bucket on a seesaw.
- The seesaw lifts a gate, the ball rings the bell, and the bell's trapdoor drops a wood marble out of the outbound port inside the contract window.

Authoring rule: every golden solution must show at least one echo interaction **and** a causal chain of at least N links, checked by queries over the event log.

**6. Stage Fright: reliability as a star, not a gate.** Press **Stress** and the whole multi-take recording re-runs under 32 fixed seeds per board. The seeds jitter the **inbound packet** (timing ±2 ticks, position ±1/16 unit, speed ±3%) plus bounciness ±3%. You see a fan of 32 faint trails and a strip of green and red cells. Click a red cell to replay that exact failure, identically every time.

The star threshold is set per board from the solver's best measured steadiness. This keeps 3-take solutions, whose fragility compounds from take to take, from losing to 2-take solutions by default.

*Example, "Egg on a Knife":* the cheapest solution lands 14/32. Adding a funnel on Take 2 reaches 31/32 for one more part. Which you prefer is up to you.

### World 1 part list ("Contact Sheet", 13 tray parts)

| # | Part | Echo behaviour | Role |
|---|---|---|---|
| 1 | Marble (steel / wood, 3:1 mass) | Solid echo | Level-provided via ports or spawns |
| 2 | Plank (1 to 4 units) | Static | Basic overdub tool |
| 3 | Curved Chute | Static | Forgiving path, raises steadiness |
| 4 | Loose Plank | Solid echo | Sustain target, becomes a bridge |
| 5 | Domino (x3) | Solid echo | Falling echoes become walls and walkways |
| 6 | Bucket | Solid echo | Catcher, counterweight, cradle |
| 7 | Seesaw | Visual echo | Delay and redirect |
| 8 | Pendulum | Visual echo | Periodic hammer |
| 9 | Spring Pad (strength 1/2/3) | Static | Launcher |
| 10 | Pressure Plate | Sensor | Counts armed echoes |
| 11 | Gate / Trapdoor | Visual echo | Fixed wiring to plates in World 1 |
| 12 | Tally Glass (N) | Sensor + breakable | Opens only on take N or later |
| 13 | Sustain Pad / Mute Strip | Echo-only sensor | Echo editing |

The bell, inbound port and outbound port are fixed level furniture. They never appear in the tray.

### Goals and scoring
- **Goal predicates** are queries over the final take's event log: bell rung, ball in cup, outbound packet inside the contract window, plate held at tick t, and "bell rings exactly once, on the last take".
- **Histograms and a Pareto scatter, in the Opus Magnum style.** Axes: **Parts**, **Takes**, **Ticks** and **Steadiness** (out of 32). In the slice they compare against shipped dev, agent and playtester solutions. They go global only once a server re-simulates submissions.
- **Stars:** solved; parts at or under par; steadiness at or above the board's calibrated threshold.
- **Cut from the slice:** the Echo Links / Goldberg number. It is a vanity metric until the core is proven, and it returns post-slice with a CI corpus of degenerate machines that must score low.

### Presentation
- **Editing** is orthographic 2D on a single screen, a 32x18 grid with no scrolling in World 1.
- **Art: multiple exposure on a lightbox.** Parts are cut paper and brass on a glowing light table. Take 1 is cyan, Take 2 magenta and live is warm paper-white, and overlapping echoes blend additively, so busy areas stand out. Keys 1, 2 and 3 solo or mute a take.
- **Glass-plate pull-back (from PANEWORK).** During a run each take sits on its own glass pane: Take 1 at the back, live at the front, with slight parallax. On success the camera pulls back to a ±30° three-quarter orbit, and your layered takes become a glass diorama of film plates. This adds no 3D editing and no new physics, because takes are already layers.
- **The Print.** A long-exposure composite of every take's trails on paper texture. It is your contact-sheet thumbnail and your share PNG. An orbit loop exports as a GIF.
- **Audio.** Collision sounds are triggered from sim ticks, never render frames, and vary by material and impact speed. **Echoes replay their own sounds**, quieter and through a tape-delay filter, so a good 3-take solution plays as a three-voice round. Pitches snap to a per-world key so chains sound musical rather than noisy.
- **Finale.** The whole contact sheet runs as one chain, using the player's real outbound packets, with a continuous dolly across boards. If a seam fails on a real packet, the finale flags that board for hardening. That gives Stage Fright a narrative reason to exist and gives you a reason to revisit boards.

### Tech approach
- **Engine decision: settle it in Prototype 0.** The default is a TypeScript monorepo on `@dimforge/rapier2d-deterministic`. It is WASM everywhere, so Node tests, the browser and workers all run the same binary, which removes the native-versus-WASM split, and agents work in one language. Port the sim core to Rust only if profiling requires it, for example if Stage Fright at 32 seeds x 3 takes takes more than about 3 s in a worker, or solver throughput is too low. Box2D v3 is the fallback if Rapier's stacking or kinematic playback misbehaves. The market lens's engine claims (Box2D's 2026 replay recorder, Rapier's WASM determinism) are hypotheses until P0 confirms them.
- **Layout:**
  - `packages/sim`: pure, with no DOM and no clock. Holds levels, parts, the take recorder, echo playback, contact filters, event log, predicates and hashing.
  - `packages/cli`: `run`, `golden`, `bless`, `wobble`, `solve`, `trace`.
  - `apps/web`: Vite with PixiJS for editing and three.js for the pull-back only. Forecast and Stage Fright run in Web Workers.
  - Justfile targets: `just test`, `just golden`, `just bless`, `just wobble <level>`, `just solve <level>`, `just play`. Pin the toolchain with a flox environment.
- **Determinism rules:** a fixed 120 Hz tick (drop to 60 Hz if P0 says so); integer ticks; quantized inputs; deterministic insertion order; no Map/Set iteration in the sim; seeded RNG used only by Stage Fright; a state hash every tick; the sim version stamped into every level and solution.
- **Echo implementation:** record pose and velocity per free body per tick (about 400 KB per take). Play back as velocity-driven kinematic bodies. Collision groups plus a contact-filter hook handle arming. Sustain and Mute emit log events.
- **Data as code:** levels are JSON with a JSON Schema and include golden solutions plus expected hashes at key ticks. A solution code is quantized `(part, take, x, y, rot)` tuples in base64url, about 40 bytes, so it fits in a URL and re-simulates locally.
- **Solver.** The naive brute-force count is about 885k placements per part, raised to the number of parts, which is not feasible. Instead, search over **author-marked anchor slots** with random restarts. It must prove two things per board: (a) a golden solution exists at par, and (b) **no 1-take solution exists**, meaning echoes are required. It also flags any solution cheaper than par as cheese.

---

## 3. Prototype plan (in order, all throwaway except the harness)

The surviving asset from every prototype is the **harness**: sim package, CLI, golden corpus and property tests. UI and level code is disposable.

### P0: Determinism harness spike (2 to 4 days)
- **Question:** Can our engine give bit-identical hash streams everywhere we need them, including kinematic echo playback and snapshot/restore?
- **Build:** a falling-stack scene, a seesaw scene and a kinematic-replay scene. `cli run --hashes`. A golden test. CI running the corpus under Node on x64 and ARM runners, plus headless Chromium and Firefox through Playwright, comparing hash streams. Property tests (fast-check): running twice gives the same hash, and snapshot plus restore gives the same result as one continuous run.
- **Success:** identical hashes on all targets for 10k ticks. 32 seeds x 3 takes x 1,200 ticks for a 20-body board in under 3 s in a worker. `just golden` is green in CI. Failure triggers the fallback: switch to Box2D v3, or drop to 60 Hz.

### P1: The echo rule (1 to 2 weeks)
- **Question:** Can players predict what Take 2 will do after watching Take 1, and does building on their past feel good?
- **Build:** coloured rectangles only. The 6 parts plus Tally Glass and Sustain Pad. Arming visuals (hollow versus frosted). A 3-lane scrubber. Six boards, including "Two Hands", "Billiards With Yesterday" and "Third Time Lucky". All five invariants as tests. No forecast line.
- **Success:** 5 testers with no explanation after board 2. At least 4 of 5 solve 4 or more of the 6 boards. Their pre-run predictions of the Take 2 outcome are right at least 70% of the time. At least 3 of 5 name an echo moment as the best part unprompted.
- **Kill or pivot:** if predictions fail, fall back to sensor-only echoes (not solid). If players brute-force each take, tighten budgets.

### P2: Puzzle depth and the solver (1 week, mostly agent work)
- **Question:** Is there enough design space for 20+ boards beyond "park an echo on a plate", and can we mechanically catch cheese?
- **Build:** 20 boards designed on paper across five families (plate-holding, cue-ball echoes, Tally ordering, Sustain bridges, long chains). The anchor-slot solver. The assertions "no 1-take solution" and "golden at par". A chain-length query.
- **Success:** at least 15 boards pass every assertion. No family holds more than 30% of the boards. The solver finds the intended solution on at least 80% of boards within 5 minutes each.

### P3: Chain and glass-plate payoff (1 week)
- **Question:** Do port-chained boards and the pull-back diorama deliver the "one giant machine" payoff that small single-screen boards lack?
- **Build:** 5 P1/P2 boards with inbound and outbound ports, the contract check, inbound-packet jitter in Stage Fright, a stitched finale run, the glass-plate pull-back and a crude Print.
- **Success:** at least 3 of 5 testers rewatch the finale unprompted or ask to share it. The finale holds 60 fps with 5 boards active. A seam failure on a real packet is understood as "my board was fragile", not as "the game broke".

*Deliberately not prototyped yet:* art, audio, histograms, share URLs, shadows, online features.

---

## 4. Idea catalogue (★ = in the recommended concept; ★W2 = World 2 candidate)

### New physical systems and parts
- ★ **Echo Runs / Overdub Takes.** Earlier runs replay as solid echoes that later runs can ride and hit.
- ★ **Parts That Remember.** Tally Glass and cracking planks count touches, so state lives in visible cracks.
- ★ **Sustain Pad / Mute Strip.** Freeze an echo into permanent structure, or erase it.
- ★W2 **Solid Shadows.** A fixed lamp projects a cut-out, or an echo, as a scaled solid platform; moving the card moves the shadow, and lamp distance sets the size.
- **Twin-Linked Parts.** Drop a weight on one seesaw and its twin behind sealed glass flings the ball.
- **Wires Have Length.** Coil a wire into a serpentine so two pulses reach a trapdoor within 0.2 s of each other.
- **Cam Drum Sequencer.** Peg a music-box drum to fire flippers; a heavier drive weight makes every flip early.
- **Thermal Field and Phase Changes.** Slide a candle closer to an ice shelf so it melts at exactly 7 s.
- **Siphons and Tipping Buckets.** Build a "release one ball per three" counter out of pouring water.
- **Mounted Optics.** Bolt a mirror to a pendulum so the beam sweeps five fuses in order.
- **Resonance and Pitch.** Retune a bell by loading its rope until it rings the note that shatters the glass wall.
- **Critters with Readable Rules.** Bait a mouse across a seesaw with cheese, then scare it into a wheel with a bell.
- **Material Baths.** Dip one ball in rubber to bounce, burn the rubber off, then tar it to stick on a pedestal.
- **Rope Tension Networks.** Rig pulleys so two 3 kg weights lift an 8 kg safe, then trade mechanical advantage for speed.

### 3D and spatial
- ★ **Glass Stack, as a run view only.** Takes play on separate glass panes and pull apart into a diorama on success.
- **Glass Stack (full).** Build on 3 to 5 panes linked by drop holes and through-axles to route around walls in depth.
- **Shadow Play.** Turn everyday 3D objects in front of a lamp until their silhouette forms the 2D level.
- **Four Gravities.** One layout must solve four goals as the board turns through each gravity direction.
- **Tumble Drum.** Build on an unrolled strip that curls into a rotating drum, so a part's position on the rim sets its timing.
- **Papercraft Net.** Choose how six faces unfold, then fold them into a cube whose seams the ball crosses.
- **Time Loaf.** Sculpt a flip-book block whose moving cross-section is the animated level.
- **Port-Snap Lattice.** Full 3D marble runs built by snapping parts onto the ports of other parts, never dragged freely.
- **Nesting Scales / Zoom-Out Chain.** An ant-scale seesaw starts a chain that ends tipping a boulder, with one continuous zoom.
- **Ride-Cam Photo Safari.** Shape the track so a cart's camera photographs subjects in order under a g-limit.

### Goals and puzzle structures
- ★ **Stage Fright (Chaos Seeds / Wobble Test).** 32 seeded reruns; click a red one to replay that exact failure.
- ★ **Port contracts (berths).** Convert whatever arrives at the inbound port into what the outbound contract asks for.
- ★ **Pareto histograms.** Re-solve a board to land on the Parts-versus-Steadiness frontier.
- ★ **Forecast Lens (rationed).** Spend a limited number of 3-second trajectory previews on hard boards; easy mode gets them free.
- ★ (post-slice) **Reconstruct the Take.** Watch a 3-take run with its overdub parts hidden and rebuild it until the divergence meter stays green.
- ★ (post-slice) **Tamper Tokens.** Spend 2 tokens (Nudge, Unbolt, Pebble, Grease) to make a working machine fail in one *specified* way.
- **Test Suite Machines.** One machine must sort heavy balls left and light balls right across every case.
- **Repair Bench.** Place 5 probe gates on a broken 40-part machine, bisect the fault, and fix it with 3 edits.
- **Black Box Lab.** Fire probe balls into a sealed crate, log what comes out, then build around its hidden rule.
- **Perpetual Exhibit.** The machine must deliver the ball and reset itself for 100 jittered cycles.
- **Cue Sheet.** Tune ramp and pendulum lengths so the chimes land on the beat of a target phrase.
- **Eggshell.** Deliver an egg while keeping its peak g under 4, read off a force graph.
- **Goldberg Number.** The causal graph scores long chains of distinct handoff types; twenty dominoes score nothing.

### Social and UGC
- ★ **Solution URLs.** Paste a roughly 40-byte code and the run re-simulates locally.
- (post-launch) **Daily Machine.** One solver-verified board a day; the server re-simulates every code before it reaches the leaderboard.
- **Handoff relay.** Catch a stranger's recorded output packet and pass on what your contract demands.
- **Crowded Room.** Earlier players' machines run physically in your space; score "parasite points" when their parts do useful work for you.
- **Minimal Diff.** A world change breaks a beloved machine; fix it with the fewest edits.
- **Two Keys.** Split-fog co-op where each player holds half the parts and half the board.
- **The Long Machine / Great Relay.** A persistent community chain of plots that runs every night.

### Feel, audio and presentation
- ★ **Echoes replay their own sounds.** A 3-take solution plays as a tape-delayed round.
- ★ **The Print.** A long-exposure composite of all takes as thumbnail and share image.
- ★ **Multiple-exposure lightbox art.** One colour per take, with additive hot spots showing busy areas.
- ★ **Campaign as one machine.** The contact sheet's boards fire end to end in the finale.
- ★ **Key-of-the-world pitch snapping.** Long chains sound like music, not noise.
- **Repair Shop framing.** Every tutorial starts from a working machine a customer brought in.
- **Shot List / auto-director.** The camera reads ahead in the deterministic log and cuts to near-misses in slow motion.
- **Cardboard and Tape.** Cut and fold your own parts from one sheet; its area is the budget.
- **Hush.** Finish the job without waking a sleeper; every impact sends out a sound ring.

### Tech and tooling
- ★ **Deterministic fixed-step headless core** with a per-tick state hash and quantized inputs.
- ★ **Goals as event-log predicates.** New goal types are queries, not engine code.
- ★ **Golden-solution CI across targets.** Every level ships a solution plus hashes, checked on Node x64/ARM and in browsers.
- ★ **Rules as invariant tests:** take invariance, prefix invariance, echo fidelity, self-echo safety.
- ★ **Anchor-slot solver with an "echoes required" assertion.** Every board is provably unsolvable in 1 take.
- **Creator fuzzer / Stump the Solver.** Press Fuzz before publishing and learn "solved with 3 parts".
- **Missing Parts Forge.** Generate a machine, subtract parts, solve and rate it, for dailies and endless mode.

---

## 5. Alternative directions

### PANEWORK (bold 3D): scored 6.5 and 6
Build flat on parallel glass panes inside a curio cabinet, and watch the machine run in 3D. Depth rods share rotation across panes, drop holes move balls between layers, and a lamp projects cut-outs as **solid, amplifying shadows**: a thumb-sized card on a pendulum swings a x4 bat. **Why it lost:** take away the shadows and depth is 2D with teleports and wireless links. Mid-run shadow rescaling is non-rigid motion that rigid-body kinematics cannot handle, so balls tunnel or get launched. It also has the largest scope, with a 3D renderer, a camera director and three worlds of couplers. **Pick it instead if** you want the most trailer-friendly visual hook and 3D is a personal must-have. If so, start from its own pivot: 2 panes (build plus screen), a fixed lamp and rigid shadows only. That is also exactly OVERDUB's World 2 candidate, so nothing is lost by starting with OVERDUB.

### CAUSEWAY (systemic-social): scored 5 and 4.5
Strangers each build a machine on a canal barge that catches the previous barge's output packet and meets an outbound contract. Each published machine has four more lives: chain link, reconstruct puzzle, siege target and fork base. Heat, sound and finite-speed wires couple into emergent chains. **Why it lost:** it is a live-service platform pitched to a solo developer, and with 200 players the canal is empty. Its single-player core is the least novel of the three, and heat plus sound plus signal plus critters makes a heavy readability load in World 1. The 90-97% reliability gate also pushes every berth toward the same safe funnel. **Pick it instead if** a community already exists (an existing audience, a studio partner) or if the goal is a platform more than a game. Its port contract already lives inside OVERDUB, and Reconstruct and Tamper are OVERDUB's first post-launch modes.

---

## 6. Market notes
*These come from the market/tech lens, dated late 2026. Re-check before relying on them.*

**Map**
- **Classic 2D Rube Goldberg games are stagnant.** Contraption Maker (2014), Rube Works (2014) and Crazy Machines are all old. The only notable newcomer is Machine Madness (2D, Early Access, planned for December 2026). https://store.steampowered.com/app/241240/ · https://store.steampowered.com/app/292090 · https://store.steampowered.com/app/5275130/
- **Bridge and structure games are healthy but iterating rather than innovating.** Poly Bridge 3 is 96% positive, yet players complain about a lack of innovation, and World of Goo 2 was called "less original" than the first. https://vaporlens.app/app/1850160/poly_bridge_3 · https://www.pcgamer.com/games/puzzle/world-of-goo-2-review
- **3D means sandbox and vehicle builders** (Besiege, Abriss, Aviassembly). Reviewers dislike levels that demand one specific machine. https://pcgamer.com/besiege-review/ · https://pcgamer.com/im-digging-abriss-a-physics-puzzle-game-like-besiege-set-in-a-brutalist-sci-fi-dimension-with-rockets-and-lasers
- **VR chain-reaction games** have seen nothing new in 2025-26. https://uploadvr.com/gadgeteer-ultimate-rube-goldberg-machine-vr-game/
- **Marble-run games** are almost all goal-less sandboxes.
- **Opus Magnum is the benchmark for replay value**, through histograms and looping GIFs. https://www.pcgamer.com/why-i-love-opus-magnums-alchemical-gifs

**Top player complaints:** nondeterminism ("works sometimes"), pixel-perfect placement, and fighting the physics. https://itch.io/post/8835524 · https://gamebrain.co/game/contraption-maker

**Whitespace OVERDUB targets**
- (a) Deterministic chain-reaction play with multi-axis scoring, where robustness is a scored axis. That is Stage Fright plus the histograms.
- (b) Web-native play with solution codes. OVERDUB has URLs in the slice, and a daily later.
- (d) Multi-case and stateful machines. The take structure is a form of stateful multi-run.

It also brings a new rule the genre lacks, time-layered echoes.

**Originality risks**
- The record-your-past-self device is well worn *outside* the genre (The Misadventures of P.B. Winterbottom, Braid, Timelie, time-clone games). Inside contraption games it appears unused, so run a focused search before committing. Originality has to come from the contraption half: echo-editing parts, Tally ordering, long chains.
- Shadow-as-platform has precedents (Contrast, Schim, Projection: First Light, Shadowmatic). The World 2 shadow system must stay tied to echoes and projection-as-lever to stay distinct.

**Research backing for the content pipeline** (solver-verified generation): https://www.gamedeveloper.com/design/the-saturday-paper-guaranteed-candy · https://users.cecs.anu.edu.au/~jrenz/papers/stephenson-renz-aiide16.pdf

**Engine references to verify in P0:** https://rapier.rs/docs/user_guides/javascript/determinism · https://box2d.org/posts/2024/08/determinism/ · https://box2d.org/posts/2026/06/replay/

---

## 7. Open questions for the developer

1. **Is "3D for watching" enough, or is 3D editing a must-have for you?** If it's a must-have, PANEWORK's 2-pane shadow board becomes the lead and OVERDUB's echoes become its World 2. **Default:** 3D for watching only in World 1, with the shadow pane as World 2.
2. **TypeScript plus Rapier WASM, or a Rust core from day one?** Rust gives native solver and CLI speed; TypeScript gives one language for you and the agents, and the same WASM binary in every test and client. **Default:** TypeScript, with a Rust port only if P0 or P2 profiling demands it.
3. **Where does it ship first: browser/itch.io or Steam desktop?** This decides whether share URLs and a future daily are central, or a nice extra. **Default:** a web-first build on itch.io for playtests, with a Steam wrapper at release.
4. **Who is the player: relaxed puzzle fan or hardcore optimiser?** The answer sets how prominent Stage Fright and the histograms are, and how strictly the forecast is rationed. **Default:** puzzle-first campaign with the optimiser layer as optional stars, plus a hard mode that rations forecasts.
5. **Is this a hobby or portfolio piece, or something to sell and grow a community around?** It decides whether any backend (daily leaderboard, Reconstruct from player uploads) is worth building. **Default:** premium single-player with no backend until after the first release; offline Reconstruct and Tamper are built from shipped solutions.
