# OVERDUB (prototype)

A throwaway browser prototype of the contraption-puzzle idea picked in [BRAINSTORM.md](BRAINSTORM.md). You build a machine in **takes**, the way a loop pedal builds a song in layers. When you keep a take, it replays as a **ghost** in later takes. The code calls ghosts *echoes*.

This is a hobby project for the browser only, with no build step and no dependencies.

**Play it: https://jonocodes.github.io/overdub/** (desktop or phone; GitHub Pages serves `main` as it is). On a phone, *Add to Home Screen* installs it as an app with its own icon, and after one visit it plays offline.

<p align="center"><img src="docs/demo.gif" width="480" alt="Quartet's final take: four ghosts replay their takes and the live marble reaches the goal"></p>

| | |
|---|---|
| ![Quartet in the default Space theme, four takes mid-run](docs/screenshots/space-quartet-desktop.jpg) | ![Chord in the Steampunk theme](docs/screenshots/steampunk-chord-desktop.jpg) |
| ![Echo of an Echo in the Studio theme](docs/screenshots/studio-echo-of-an-echo-desktop.jpg) | ![Bellows in the Chalkboard theme](docs/screenshots/chalk-bellows-desktop.jpg) |

<p>
  <img src="docs/screenshots/space-relay-race-phone.jpg" width="240" alt="Relay Race on a phone, Space theme">
  <img src="docs/screenshots/chalk-quartet-phone.jpg" width="240" alt="Quartet on a phone, Chalkboard theme">
</p>

The screenshots are regenerated with `just readme-shots` and the animation with `just demo-gif` (both need `just serve`).

## Run it

```sh
just serve   # http://127.0.0.1:8123
just test    # node --test
just check   # tests, golden solutions in Chromium, cross-browser recording hashes and the sound kits (needs `just serve`)
```

The game opens on a board picker (**▦ Boards**, or press B). Behind it, golden solutions of the showpiece boards play on a loop, and each hit lights up the letter of the OVERDUB title above it in that take's colour. `?level=N` skips it and opens board N. Solved boards and your best parts count are kept in `localStorage`. Once you've solved a board, a strip under the header counts boards at par, maker times beaten and ghosts in your winning machines, with a button to the first unsolved board, and a filter beside the progress shows **All**, **Unsolved** or **★ to get** (solved boards short of three stars), remembered as `overdub.filter`. Boards added since your last visit wear a **NEW** ribbon until you open them, the progress counts them, and the filter gains **New** (`overdub.seen` holds the boards you've opened; a first visit counts every board as seen, except that a player who already had progress before it existed gets Rewind as new). A solved board's card shows your last winning machine: its parts in their take colours and every take's path, re-simulated from the takes saved in `overdub.best` (it falls back to the plain board if they no longer solve). Hover it and the machine plays in the thumbnail, every take's marble at once. A card also says which board pieces and tray parts that board is the first to use ("first: fan").

## Playing

Beside the take dots, a small **looper** draws one ring per take around a playhead that sweeps through the run, like a loop pedal. A kept take's ring lights from the moment its ghost arms until the run ends or the ghost is muted, and it flashes as the ghost arms. A reversed ghost's ring (see Reverse takes) lights counter-clockwise. Rings for takes still to come are dotted. Keeping a take "prints" it: its path sweeps across the board in its colour with three rising notes in its voice. Undoing a ghost rewinds it: the marble runs back along its path to the spout as the trail retracts, with the notes falling.

The timeline under the board has one lane per take, in that take's colour: a dot for every collision, portal and glass touch, sized by impact and faint until the ghost arms. A muted ghost's lane goes quiet from the mute. It shows where takes meet in time. While you build a later take, the same timeline previews your kept ghosts: drag it (or press ▶) to see where each ghost, and your last run, will be at that moment.

After three misses on a board, the miss card offers **💡 Nudge**: a glow near where the board's golden solution puts a part, for the first take where your ghosts leave the golden route. Asking again gives **💡 Show the part**, a dashed outline of the exact spot.

Each board has a **Watch a solution** button that plays back its golden solution with a caption per take. The captions come from the board's `notes`.

**🔍 Other ways** on a built-in board's solved card plays up to four other finishes the solver found (`src/gallery.js`), one after another, then **Back to mine** returns to your machine. Watching them doesn't touch your saved best.

**🔗 Share takes** makes a link (`#<board id>/<take>~<take>`, each part as `<type letter><x>.<y>.<angle>` joined by `_`) that rebuilds your kept takes and the parts of the current one. If the rebuilt machine reaches the goal, the board offers **▶ Watch it run**. It replays their takes with captions, doesn't count as your solve, and then lets you build your own or start from theirs. After a solve, the card's **🔗 Share** (or the sidebar's) puts a line in front of the link, like `Overdub #27 Quartet ★★☆ · 3 ghosts · 3 parts`, so a pasted link says what the machine took.

## Making boards

**✎ Make a board** in the picker opens the editor. It draws your draft with the same renderer as the real boards and swaps the sidebar for a tool palette (walls, scaffolding, goal, spout, star, plates, gates, glass, fans, belts, seesaws, portals, mute pads, no-parts zones), the rules (takes and par) and the parts tray. You can keep up to 20 boards: the list at the top of the editor switches between them, **＋ New** starts another (or goes back to an empty one you already have) and 🗑 deletes the open one. Boards you've built also appear under **Your boards** at the end of the picker. They're saved in `localStorage` (`overdub.boards`, which takes over a single board saved under the older `overdub.draft`) as you go, each with an id, so tabs open at once share one list without overwriting each other's boards. The list also keeps the ids of deleted boards, so a tab that still has one open can't save it back; that tab switches to another board instead. Ctrl+Z (⤺ Undo) undoes and Ctrl+Shift+Z or Ctrl+Y (⤻ Redo) redoes within the open board, and an edit arriving from another tab clears that history. While the editor is open the URL is `#edit`, so a reload comes back to it. Arrow keys nudge the selected piece one 10px grid step, each nudge one undo step. Selecting a mute pad picks which ghost it silences.

- **▶ Test** turns the draft into a level and plays it in the normal play UI; **✎ Edit board** goes back. Player-made boards never touch your solved boards or best scores.
- **🔗 Share** stays locked until you solve the current draft in Test, and any change to the board locks it again (renaming and par don't, since they can't make it unsolvable). Par left on auto is your solution's part count, or the tray size before you solve it. The link (`#custom/<base64url JSON>`) carries the board and your winning takes, so anyone who opens it can **Watch a solution**. **✎ Remix** copies a shared board into your editor as a new board, or into the open one if it's still the untouched starter.
- **📊 Estimate difficulty** (under Rules, once your draft is solved and its last take uses one part) runs the solver in Web Workers. It sweeps that part on a 20px grid with your earlier takes, scales the count to the audit's 10px grid, and turns it into a difficulty from 1 to 5 with the same formula as `just audit`. It also tries the part one take early and warns if that already finishes the board. Any edit clears the result.
- Selecting a piece opens its settings under the palette: which plate a gate or fan needs (a fan can also run always), a gate's delay (only once the board has a plate, since a gate with nothing to hear is simply open), a fan's direction and strength, a belt's speed and direction, a seesaw's arm lengths and angle.
- A board seesaw may rest against a wall but not cut through one. Its swing is shaded red while it can't stand where it is, and ▶ Test won't start until it has room. Amber means the swing passes through a wall, which Catapult does on purpose, so it's only a warning.
- Links are untrusted input. Every number is clamped to the board and every list is capped before the board is built. A seesaw that can't stand where it is gets dropped, and so does a solution that doesn't fit the tray or doesn't reach the goal in the sim. A link that won't decode falls back to the picker with a notice.

The first board you open with scaffolding, a fan, portals, glass, a belt, a fixed seesaw, a mute pad, a delay gate, a reverse take or plates shows a one-time tip pointing at that piece. **Got it** or running a take dismisses it, and seen tips are kept in `overdub.tips`.

## The ghost rules

- A ghost replays its take's marble exactly and acts with infinite mass. It can push you and slam seesaws, but nothing pushes it.
- A ghost is harmless while it still overlaps your live marble. It becomes solid once your paths split. This is why a take with no new parts replays identically.
- A ghost only touches things that existed in its own take. It passes through parts you added later.
- Ghosts press plates, and plates open gates.
- A ghost can't push you through a wall. If its push would carry you across one, you stay put instead.
- A muted ghost (see Mute pads) does nothing for the rest of the run: no collisions, plates, glass or ★.
- A reversed ghost (see Reverse takes) plays its take backwards. It follows the same rules, but a take with no new parts no longer replays the one before it.

## Board pieces

- **Plates and gates:** a gate is open while every plate it names is pressed, by you or a ghost.
- **Delay gates** (`gates: [{ wall, opensWhen, delay }]`, `delay` in ticks, 120 a second; labelled e.g. "gate: A · 1.5s delay"): the gate follows its plates as they were `delay` ticks ago, so it opens that long after a press and shuts that long after the release. A press glows along the gate from its plate end, and the gate flips when it reaches the far end. A marble resting against a delayed gate with a press still on its way keeps the run going. The editor offers 0.25, 0.5, 1, 1.5 and 2 s.
- **Portals** (`portals: [{ a, b }]`): touch one ring and you leave the other with the same velocity. They work both ways. A ghost replays its jump from its recording.
- **Scaffolding** (`scaffold`): walls that exist in take 1 only. Later takes fall through where they stood, but ghost 1 still replays rolling along them. So take invariance holds from take 2 on for these boards.
- **Fans** (`fans: [{ x, y, w, h, push: [ax, ay], when }]`): a rectangle of air that accelerates any live marble inside it by `push` px/s², but only while every plate in `when` is pressed.
- **Glass** (`tallies` in board data): a pane that shatters once `need` *different* marbles have touched it in one run. Solid ghosts count, but a ghost still overlapping you doesn't, so a replayed take can't break glass by itself.
- **Reverse takes** (`reverse: [k, …]`, ghost indices from 0; the last take can't be one): the loop pedal's reverse switch. Ghost k+1 replays its recording backwards, starting where its take ended and finishing at the spout, so a take that ended resting on plate A holds A from tick 0 of the next take and lets go when the ghost rolls off. It arms, collides and presses plates like any ghost, and since it usually starts far from the spout it is solid at once. When its replay ends it has rolled home into the spout and is gone for the rest of the run, like a muted ghost, so it can't plug the spout or knock you out of the top; it fades out there. It carries a ◀◀ badge on the board (kept readable on a phone) and left of its timeline lane, and its notes swell in like tape played backwards. A board can't have both reverse takes and mute pads (the sanitizer drops `reverse`), because a reversed ghost would replay its mutings at the wrong ticks. Rewind, after Slapback, teaches it: take 1 drops into a gap by the spout and winds down to plate A at the far end, and the trapdoor A opens is on the ledge just past the gap, so take 2 only has to cross the gap while a ghost playing backwards still sits on A. Take 2's plank goes past the gap, not above take 1's, so any take 1 that ends on A leaves it solvable. In the editor, **Backwards** under Rules has a ◀◀ toggle per ghost (disabled while the board has a mute pad a later take can reach), and `#custom/` links carry it (`rv`).
- **Mute pads** (`mutes: [{ x, y, w, h, take }]`, drawn as "MUTE k+1"): when a marble from a later take than `take` (you, or a later ghost) enters the box, that ghost is muted for the rest of the run. It stops colliding, pressing plates, touching glass and counting for the ★, and fades to a faint outline. Marbles from that take or earlier do nothing there. A ghost replays its muting at the same tick as when it was live, so the ghost rule holds. Parts may overlap a pad, since it isn't a wall.

## Parts

Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) undo and redo placing, moving, turning and removing parts in the take you're building. A whole drag is one step, and kept takes are out of reach. Undo never crosses a board start or Reset, and refuses a step whose parts no longer fit.

From the keyboard, Tab to a tray button and press Enter to drop that part at the nearest free spot to the middle. [ and ] step the selection through your parts, arrow keys nudge the selected part 10px (50 with Shift), and Q/E turn it. A button focused from the keyboard takes Enter and Space itself, and the shortcuts apply everywhere else, including after you touch the timeline.

- **Plank / long plank:** fixed segments. Rotate them in 15° steps. No part may cut through a board wall, though it may touch one.
- **Trampoline:** a short pad that returns 80% of the marble's impact speed.
- **Conveyor:** a belt that drags whatever touches it towards its arrow end. Rotating it 180° (or ⇄) reverses it. It's the only part that can lift a marble above where it started. Boards can also have fixed belts (`belts` in board data).
- **Bumper:** a round pad that kicks the marble straight away from it at 600 px/s or more, so like the conveyor it can lift a marble above its start.
- **Seesaw:** a plank on a pivot that tilts up to ±25°. The tray seesaw is lopsided (a long arm and a short arm), so rotating it 180° swaps the sides. Boards can also place seesaws with custom arm lengths. Dropping a ghost on the short arm launches whatever sits on the long arm.

## Phones and tablets

Under 900px wide (portrait) the sidebar stacks under the board: the board fills the width, the take buttons (Run, Keep, Redo, Undo ghost) sit in a bar right under it, then the parts tray, the board hint and the secondary buttons. "How it works" starts collapsed there. On a landscape phone (540px tall or less) the board fills the height and the header, buttons and tray share a column beside it. The result card becomes a sheet over the controls instead of covering the board. It's all CSS media queries, so the desktop layout is unchanged.

On touch, drag a part from the tray onto the board (it rides a little above your finger so you can see where it lands), or tap it in the tray and then tap the board. Tap a placed part to get its ⟲ ⟳ ⇄ ✕ handles, which grow to finger size on coarse pointers, as do the timeline scrubber's thumb and the buttons. The board has `touch-action: none`, so dragging a part never scrolls the page, and double-tap zoom is off for the controls. `tools/mobile-shots.mjs` screenshots a portrait phone, a landscape phone and a tablet with touch emulation.

Phones that can vibrate give a short buzz when a ghost arms, a tap on each hard knock (the same moments the screen shakes), and a rhythm at the goal. It's off when the sound is muted, behind the board picker and with reduced motion. Android browsers vibrate; iPhone Safari doesn't.

Held sideways on a touch screen, the header offers ⛶ to go full screen, so the browser bar stops taking height from the board (it isn't shown where the browser can't do it, as on iPhone Safari, or once the game is installed to the home screen). The Boards button shrinks to ▦, and under 800px wide the title and board number give way to the buttons.

## Stars

Each solved board earns up to three stars: one for reaching the goal, one for using `par` parts or fewer, and one if any marble (a ghost counts) passes through the board's ★ token during the solving run. The picker shows the best per board. On boards with ghosts the solved card also tells what each ghost did in the winning run (held a plate and for how long, slammed a seesaw, knocked you, touched the glass, was muted), in time order. The solved card shows how long the marble took to reach the goal in the final take, your best time, and the maker's time: how long the board's golden solution takes.

## Accessibility

Takes never rely on colour alone. Every locked part has a badge with its take number, a ghost marble has one notch for each take number, and each take's timeline lane uses its own dot shape (circle, square, triangle, diamond). The colours are chosen to hold up too: `tools/cvd.mjs` (`just colourblind`, and a uitest) simulates protanopia, deuteranopia and tritanopia on each theme's four take colours and the live marble, and requires every pair to stay at least ΔE2000 12 apart. With `prefers-reduced-motion`, screen shake and flashes are off, struck parts glow without shivering, confetti and sparks are thinned, dust motes and the goal's shimmer hold still, and CSS animations are cut short.

## Themes

The whole look can be swapped. The current one is the default theme, **Space**. 🎨 in the header opens a menu of themes (on phones under 430px wide it sits in the board picker instead, since the header is full). The choice is kept in `localStorage` as `overdub.theme`, and `?theme=<id>` overrides it for one visit without replacing it, which is how tests and `tools/shots.mjs --theme <id>` (and `mobile-shots.mjs`) pick one. Switching redraws everything at once, including the cached backdrop, the tray icons, the timeline and the picker thumbnails. While the modules load, a splash shows the icon and the wordmark on the chosen theme's backdrop: a small script at the top of `<body>` sets the theme class from `localStorage` (or `?theme`) before the first paint, so a Steampunk player never sees a flash of Space.

**Steampunk** (`src/themes/steampunk.js`, built from the approved mockup in `prototypes/themes/steampunk/`) is the first of three alternative themes: a riveted iron plate in a brass frame, copper-pipe walls, takes as enamel (verdigris, vermilion, cobalt, amethyst) on brass-capped beams, a steel ball bearing for your marble and numbered glass orbs for ghosts, a furnace-lit goal under a brass plaque, a pressure-gauge looper, and a parchment-and-brass page with indicator-lamp take dots and corner gears (`src/themes/steampunk/`). A part that can't go where it's held turns grey iron with a red glow, so it never looks like the red take. Its static layers (the iron, its lamp light and the pipes' shadows, the pipes, the no-parts hazard stripes) are cached offscreen per board and theme, and small repeated pieces (rivets, gears, steam, marbles, the gauge face) are pre-drawn sprites, so it runs within about a millisecond of Space on desktop.

**Studio** (`src/themes/studio.js`, from the mockup in `prototypes/themes/studio/`) is a four-track marble recorder: a brushed-aluminium bezel round a dark screen-printed panel with ruler ticks, an amber LCD strip for the board name and status, rubber-coated rails on hex standoffs, takes as fader caps (cyan, pink, lime, violet), trails as a tape band with a faint oscilloscope wiggle that grows with speed, a polished steel marble with a red REC ring while it records and lit track LEDs for ghosts, a MASTER OUT stereo meter for the goal, amber-lit plate pads, fader gates with a green/red LED, speaker-cabinet fans, tape-transport belts, a tape-reel looper and DAW-style timeline lanes. The page gets console keys with LED dots, a green Play and a red Record, track-arm take buttons (red for the take being recorded) and a paper scribble strip for the hint. A part that can't go where it's held turns an unlit grey cap with an orange clip warning, so it never looks like a take. Static layers and small repeated pieces are cached the same way as Steampunk's.

**Chalkboard** (`src/themes/chalk.js`, built from the mockup in `prototypes/themes/chalk/`, `?theme=chalk`) draws the board as chalk on a smudged slate in a wooden frame, with a chalk ledge under the board on desktop. Walls are bold double chalk lines, parts are hatched bars in pastel take chalks, your marble is hatched white and unarmed ghosts are dashed circles, trails are dotted with small arrowheads, and labels and ghost notes are handwritten (a system cursive font, falling back to an italic serif). A part that can't go where it's held turns grey chalk with a red-orange scribble, so it never looks like a take. The wobble of every stroke is seeded by the piece's geometry or part id, never by the frame, so a paused board redraws identically. The slate and walls are cached per board and theme, and other pieces are cached sprites.

A theme is a plain object registered in `src/themes/index.js`: `{ id, name, hidden?, colors, draw, sound }`. It's applied as a `theme-<id>` class on `<body>`, and every string or array in its `colors` is also set as a `--board-<name>` CSS custom property (`takes` becomes `--board-takes-1`…), so the page's goal green or star gold match the board's. Anything a theme leaves out falls back to Space, so it can override just some colours, hooks or sound kit fields.

To add one:

1. Create `src/themes/<id>.js` exporting the object. List only the `colors` you change: the full set, with what each is for, is in `src/themes/space.js`. Keep them `#rrggbb` (hooks append alpha digits to some, and the light pools parse them), apart from the few that are already `rgba()` or 8-digit there.
2. Add any `draw` hooks you want to redraw. The Space versions in `src/themes/space.js` (and `src/atmosphere.js` for the backdrop, walls and lighting) show the signature and what each one draws. A hook reads colours from the active theme (`theme.colors`) and can call other hooks through `theme.draw`, or reuse the exported `line`, `beam`, `strung`, `rgba`, `rewindGlyph` and `ringArc` (a looper ring's lit arc, mirrored for a reversed take, which `looper` is told about through `reversed(i)`) helpers. The hooks are: `backdrop`, `walls`, `atmosphere`, `noBuild`, `goal`, `portal`, `star`, `plate`, `mute`, `gate`, `gateDelay`, `fan`, `belt`, `scaffold`, `glass`, `boardSeesaw`, `spout`, `labels`, `labelWidth` (how wide `labels` draws a label: `main.js` uses it to slide no-parts and fan captions along their box until no wall crosses them); one per part type (`plank`, `long`, `seesaw`, `trampoline`, `conveyor`, `bumper`), each given `{ locked, held, hover, invalid, angle, lit }`; `takeBadge`, `reverseBadge` (the ◀◀ mark beside a reversed ghost and left of its timeline lane; `scale` grows it on a small board), `marble` (live, armed or unarmed ghost), `mutedMarble`, `trail`, `afterimages`, `comet` (given `{ avoid }`, the goal box, so a tag beside the live marble can keep off the goal), `ghostLabel`, `partIcon` (the tray), `looper`, `lanes` and `takeMark`. Hooks only draw: `main.js` works out the state (which plates are down, when a ghost armed) and passes it in, so a theme can't reach the sim.
3. Optionally give it a `sound` kit in `src/themes/<id>-sound.js`, listing only the fields it changes (`voices`, `pick`, `bed`, `keep`, `cut`, and the optional `valve` and `accent` that Space doesn't use; `scales` and `roots` are best left to Space). `src/audio.js` documents every field, and `just soundcheck` checks its levels against Space.
4. Import and `registerTheme()` it in `src/themes/index.js`. `hidden: true` keeps it out of the menu unless the URL asks for it, like the `test-mono` theme the tests use to exercise switching.
5. Restyle the page with one `body.theme-<id> { --bg: …; --accent: …; }` block at the end of `src/style.css`, plus any extra rules. The tokens (colours, `--font`, the `--radius-*` scale and the `--btn-*` button look) are listed in the `body` block at the top of that file.

## Sound

Collisions play notes from a per-board scale, pitched by x and panned left to right. A plank, long plank, seesaw or trampoline that a marble (live or ghost) hits is plucked like a string instead: the note is pitched by the length that rings (a seesaw's struck arm), shorter higher, and the part shivers as a decaying standing wave, tinted in the colour of the take that struck it (`src/ring.js`). Each take has its own instrument (in Space: piano, marimba, bell, plucked bass) and keeps it as a ghost, so a solved machine plays back as a layered loop. Muting a ghost cuts its instrument with a soft thump, like pulling a fader. A reversed ghost's notes swell in and stop dead, like a tape played backwards.

Under each run an ambient bed drones on the board's root and fifth. Each ghost that arms adds a scale tone and opens the filter, so a 3-take run swells as the layers join; it rings out after a solve.

Like overdubs on tape, older takes sit further back in the mix. The take you're playing is dry. Each ghost's voice is sent through a tape echo (a delay with filtered feedback and a slow wobble) that gets wetter, darker and longer the older the take is (`src/mix.js`). A muted ghost's echo tail rings out after its cut.

Each theme has its own sound kit, so the ears match the eyes. The engine (`src/audio.js`) stays one place and the musical structure stays with it (the per-board key, an instrument per take, the bed, the tape echo, reverse swells, mute cuts); a kit (`src/themes/<id>-sound.js`, the theme's `sound`) only changes the instruments. **Space** is the reference and sounds as it always has, except that keeping a take now audibly prints it with three notes. **Steampunk** strikes metal: bars, a plate, a tube bell and a boiler pipe with inharmonic partials and a clank, a puff of steam when a gate opens or shuts or a plate goes down, a breathing bellows-organ bed and a ratchet on keep. **Studio** plays square, pulse and saw blips through resonant filters that snap shut, over a saw pad with a little tape hiss, and a mute winds the tape to a stop. **Chalkboard** is a classroom: xylophone, wood block, kalimba and log drum, each with a woody click, over a soft felt bed, with a tiny chalk squeak only on the star and the goal. A theme switch is heard from the next note. `just soundcheck` renders the same event script through every kit offline and checks it (see Layout).

## Layout

| Path | What it is |
|---|---|
| `src/sim.js` | A deterministic fixed-step physics sim (marble vs. segments and seesaws, ghost replay). It has no DOM, so the browser and the tests both import it. |
| `src/levels.js` | Board data: walls, seesaws, plates, gates, goal, tray, take limit, and a golden `solution` with demo `notes` per board. |
| `src/main.js` | Input, the take workflow, what to draw each frame (through the active theme's hooks), board picker, and which sounds play when. |
| `src/audio.js` | The sound engine: notes, the ambient bed, the tape-echo buses and mute cuts, voiced by the active theme's sound kit. It has no DOM; `main.js` hands it the kit, the board, the live take and whether to stay silent. |
| `src/fx.js` | Particles, screen shake and flash. Cosmetic only, so it never touches the sim. |
| `src/atmosphere.js` | The board's lighting and depth: the blueprint backdrop with a soft light and vignette, walls drawn as lit tubes with shadows, a light pool round each marble in its take colour, a beacon over the goal that brightens as the live marble nears, and dust motes that show only in the light. These are the Space theme's backdrop, walls and atmosphere hooks. The static layers are cached offscreen per board and theme; `layer()` is exported so other themes cache their own static layers the same way. |
| `src/themes/` | The theme seam (see Themes): `index.js` is the registry and the active theme, `space.js` the default theme's colours and draw hooks, `<id>-sound.js` each theme's sound kit, `steampunk.js` the Steampunk theme (its corner-gear SVGs in `steampunk/`), `studio.js` the Studio theme, `chalk.js` the Chalkboard theme, `test-mono.js` a colour-only theme for tests. |
| `src/ring.js` | Struck parts ring: which part a hit landed on, its standing-wave shiver and take-coloured glow. Cosmetic only. |
| `src/custom.js` | Player-made boards without the DOM: the draft format, sanitizing, draft to level, solution checks and the `#custom/` link codec. |
| `src/sweep.js`, `src/estimate.js` | The one-part sweep and the difficulty formula, shared by the solver tools and the editor; `estimate.js` splits a sweep across `estimate-worker.js` workers. |
| `src/editor.js` | The board editor UI. `main.js` creates it with the few functions it needs (draw a level, play a custom level, show the share card) and routes input to it while it's open. |
| `test/` | Golden solutions, determinism, the ghost-rule invariants, the custom-board codec (round trips, hostile input), and the sound kits and engine. |
| `tools/solve.mjs` | A brute-force solver that tries every placement of one part. Use it to check a board is solvable, can't be cheesed, and isn't too easy. |
| `tools/starfind.mjs` | Suggests star-token spots from the key step's solution paths. |
| `tools/determinism.mjs` | Runs every golden and star solution in Node, Chromium and Firefox and compares recording hashes bit for bit. The sim avoids `Math.hypot`, `Math.sin` and `Math.cos` for this. |
| `tools/moment.mjs` | Screenshots a board just after its first event of a kind (goal, echo-hit, ghost-seesaw, bounce), for checking effects. |
| `tools/shots.mjs` | Plays every board's golden solution in Chromium, screenshots the editor (empty, built, the inspector for each newer piece and a delayed gate, test, share, opened link), and reports page errors. It uses the Nix-store Chromium. `--theme <id>` shoots another theme. |
| `tools/gallery.mjs` | Writes `src/gallery.js`: for boards whose golden last take is one part, it sweeps that part over the golden earlier takes and keeps up to 4 solutions far from the golden and from each other. Rerun it (`just gallery`, or `just gallery <id>`) after changing a board; a unit test fails if a stored finish stops solving. |
| `tools/addboard.mjs` | Adds a board (a level object in a file) to `src/levels.js` after a named board, and its `STEPS` to the audit. It refuses ids that already exist. `just addboard`. |
| `prototypes/themes/` | Throwaway visual-theme mockups (workshop, steampunk, studio, papercraft, chalk). Each renders the real Quartet board mid-run from `src/levels.js` and `src/sim.js` in its own style, at desktop and phone landscape (`?layout=phone`). `index.html` compares them side by side. Screenshots live in the git-ignored `shots/`. Not used by the game. |
| `src/icons/`, `manifest.webmanifest`, `docs/og.jpg` | The app icon (`icon.svg`, the looper's take rings round a marble) and its PNG sizes, the web manifest that makes the game installable, and the 1200×630 link-preview card. `just icons` re-renders the PNGs and the card with `tools/icons.mjs`. |
| `sw.js` | The service worker for offline play: network first, falling back to the last copy of each file. The page hands it the files it loaded before the worker took over, and it precaches the few the page only fetches on demand (`LATER`), which a uitest keeps in step with `git ls-files`. |
| `tools/readme-shots.mjs` | The README screenshots: one board per theme mid-run with its golden solution, plus two phones, written as JPEGs to `docs/screenshots/` by `just readme-shots`. |
| `tools/demo-gif.mjs` | The README animation: plays Quartet's golden takes, records the final take through a Chrome DevTools screencast, and encodes a looping GIF cropped to the board with ffmpeg to `docs/demo.gif`. Set `FFMPEG` if the ffmpeg on `PATH` doesn't run. |
| `tools/cvd.mjs` | The colour-vision check: Machado et al.'s simulation of the three colour blindnesses and CIEDE2000, run on every listed theme's marble colours. |
| `tools/contact.mjs` | One contact sheet of every board mid-run (golden solution, final take at 60%) in a 6-column grid, for reviewing a look across all boards at once. `just contact [theme]` writes `/tmp/overdub-contact[-theme].png`. |
| `tools/perf.mjs` | Frame times (p50/p95) while the final take of the busiest boards runs, with the frame-rate limit off: at desktop size, where it fails past 16.7 ms, and on an emulated phone at 2× density with the CPU slowed 4×. Headless Chromium draws canvas in software, so the phone rows are pessimistic; compare them between themes or commits. `just perf [theme]`. |
| `tools/mobile-shots.mjs` | Screenshots the picker, a build, a selected part, a run, the miss and result cards and the editor at phone (portrait and landscape) and tablet sizes with touch emulation, and reports page errors and horizontal overflow. `--theme <id>` shoots another theme. |
| `tools/soundcheck.mjs` | Renders a fixed event script through each theme's kit in an OfflineAudioContext in Chromium, with `Math.random` seeded. The script is a row of sections with gaps between them: hits in each take's voice at several pitches, plucked parts, bright echo hits, a reverse swell per voice, keeps, a valve, a mute cut, an accent and a bed with ghosts arming. It prints each theme's peak, RMS, spectral centroid and share above 8 kHz, then every section's RMS against Space's same section, and writes `/tmp/overdub-sound/<theme>/events.wav` to listen to. It fails on silence, NaN, a peak over 0.98, over 2% of the whole render above 8 kHz, a section more than 2 dB louder than Space's (3 dB for plucks, keeps and cuts; keeps, valves and accents, which Space barely plays or doesn't, are held to its voice 1), a tonal section more than 6 dB quieter, any 43 ms window over 20% above 8 kHz, two renders that differ, or a kit that sounds exactly like Space. Space must also match the sound before kits, which it reads from a pinned commit with `git show`, plus the deliberate changes listed in `INTENDED` (so far: keep notes made audible; they had played at about −79 dB): the same scales, roots, voices and bed gain, and a sample-identical render of the whole script and of a short one on each of the 12 board keys (4 scales and 6 roots). `just soundcheck`, and `just check` runs it. |
| `tools/uitest.mjs` | Browser regression tests for the UI: saving solves, share links, bad URLs and storage, keyboard shortcuts, the editor, share gating, malicious `#custom/` links, the board lighting, theme switching (the 🎨 menu, persistence, `?theme`, redrawn thumbnails), and touch play on a phone viewport (drag from the tray, handles, no overflow, the card fits, the picker). `just check` runs it. |

## Designing a board

1. Sketch the walls in `src/levels.js`, then run `just solve <id> <part> '<prior takes>'`. It prints how many single-part placements solve the board. Zero means the board is impossible. Thousands means it's trivial. Adding `catapult` as the goal argument counts only solutions where a ghost slams a seesaw.
2. To check for cheese, run the same command with fewer takes. For example, `billiards` and `catapult` must have no solution in a single take. For `just audit`, add the key steps and cheese lines to `STEPS` in `tools/audit.mjs`; a step's `level` overrides board keys, so `level: { mutes: [] }` checks that Step Aside can't be solved without its mute pad, and `level: { reverse: [] }` that Rewind can't be solved with ghost 1 playing forwards. A step's `goal` is `success`, `glass`, a plate the take must end on (`A`), or `pass A` for a plate it only has to press on the way (Slapback's ghost taps A and rolls on).
3. Add a `solution` and `just test` keeps it working.
4. Set `par` (usually the golden solution's part count) and place the `star`: `node tools/starfind.mjs <id> <part> <prior takes | golden:N>` lists spots that 4–30% of the key step's solutions pass through. Add a `starSolution` that collects it within par; the tests check it.
5. Set `difficulty` (1–5, shown as dots on the picker card) to what `just audit` suggests on the board's `difficulty` line. It's based on the scarcest key step (400+ solutions is 1, under 20 is 5), plus one for a third take. The audit flags boards whose value has drifted.

## License

Overdub is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See [LICENSE](LICENSE). The code, boards, icons and screenshots were all made for this project.
