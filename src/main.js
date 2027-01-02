import { LEVELS } from './levels.js';
import { sparks, confetti, ring, puff, kick, buzz, gateHaptics, clearFx, stepFx, shakeOffset, drawFx, fxState, calm } from './fx.js';
import { struck, strike, stringLength, clearRings, ringState } from './ring.js';
import { PART_TYPES, R, W, H, DT, MAX_TICKS, partSegment, runTake, runAll, playback, speedOf, validPlacement, placementProblem, segDistance, wallSegment, seesawArms, beltSegment, PLANK_H, WALL_H, jumped, inRect } from './sim.js';
import { encodeTakes, decodeTakes, delayText } from './custom.js';
import { createEditor } from './editor.js';
import { GALLERY } from './gallery.js';
import { createAudio } from './audio.js';
import { goalNear } from './atmosphere.js';
import { theme, themeList, setTheme, onThemeChange } from './themes/index.js';
import { line, rgba, latchAt } from './themes/space.js';

const GRID = 10;
const TICKS_PER_FRAME = 2;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);
canvas.width = W * DPR;
canvas.height = H * DPR;
const $ = (id) => document.getElementById(id);

function load(key, fallback, valid) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return valid(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const state = {
  levelIndex: 0,
  level: null,
  committed: [],
  current: [],
  mode: 'build',
  rec: null,
  tick: 0,
  held: null,
  hover: null,
  selected: null,
  mouse: { x: 0, y: 0 },
  fast: false,
  paused: false,
  solved: new Set(),
  tipsSeen: [],
  best: {},
  nextId: 1,
  lastRec: null,
  trayDrag: false,
  demo: null,
  custom: null,
};

function betterBest(a, b) {
  if (!a || !b) return a || b;
  const [win, lose] = b.parts < a.parts || (b.parts === a.parts && b.takes < a.takes) ? [b, a] : [a, b];
  const out = { ...win, stars: Math.max(a.stars || 0, b.stars || 0) };
  const time = Math.min(a.time ?? Infinity, b.time ?? Infinity);
  if (Number.isFinite(time)) out.time = time;
  return out;
}

function syncProgress() {
  for (const id of load('overdub.solved', [], Array.isArray)) state.solved.add(id);
  for (const k of load('overdub.tips', [], Array.isArray)) if (!state.tipsSeen.includes(k)) state.tipsSeen.push(k);
  const stored = load('overdub.best', {}, (v) => v && typeof v === 'object' && !Array.isArray(v));
  for (const [id, b] of Object.entries(stored)) state.best[id] = betterBest(state.best[id], b);
}
syncProgress();
window.addEventListener('storage', (e) => {
  if (!e.key?.startsWith('overdub.')) return;
  syncProgress();
  if (!$('select').hidden) renderStats();
});

// ---------- level + take flow ----------

function loadLevel(i, attract = false) {
  startLevel(LEVELS[i], i, null, attract);
}

/** Plays a board that isn't in LEVELS; `custom` supplies its labels, buttons and solve hook. */
function playCustom(level, custom) {
  startLevel(level, -1, custom);
}

function restartLevel() {
  startLevel(state.level, state.levelIndex, state.custom);
}

function startLevel(level, i, custom, attract = false) {
  editor.close();
  if (!attract && linkedId() !== level.id) forgetLink();
  state.encore = null;
  canvas.classList.remove('enter');
  void canvas.offsetWidth;
  canvas.classList.add('enter');
  if (!attract) closeSelect();
  if (!attract && !custom && !seen.has(level.id)) {
    seen.add(level.id);
    save('overdub.seen', [...seen]);
  }
  clearFx();
  state.demo = null;
  state.selected = null;
  state.levelIndex = i;
  state.level = level;
  state.custom = custom;
  state.committed = [];
  state.current = [];
  state.held = null;
  state.lastRec = null;
  state.misses = 0;
  state.hint = null;
  state.notice = null;
  state.keepFx = null;
  state.rewindFx = null;
  state.tip = attract ? null : pickTip(level);
  Object.assign(partsHistory, { key: null, last: null, undo: [], redo: [] });
  toBuild();
}

function takeIndex() {
  return state.committed.length;
}

function allParts() {
  return state.committed
    .flatMap((t, take) => t.parts.map((p) => ({ ...p, take })))
    .concat(state.current.map((p) => ({ ...p, take: takeIndex() })));
}

function used(type) {
  return allParts().filter((p) => p.type === type).length;
}

function takesLeft() {
  return state.level.takes - takeIndex() - 1;
}

function toBuild() {
  audio.bedStop();
  state.encore = null;
  state.mode = 'build';
  state.rec = null;
  state.tick = 0;
  state.peek = null;
  state.peekPlaying = false;
  state.hover = state.lockedHover = null;
  hideCard();
  if (planning()) buildPlanTimeline();
  renderChrome();
}

function runCurrent({ scripted = !!state.demo } = {}) {
  if (state.mode === 'run') return;
  if (state.encore) state.encore = null;
  if (!scripted) dismissTip();
  state.peek = null;
  state.peekPlaying = false;
  dropHeld();
  state.rec = runTake(state.level, allParts(), state.committed.map((t) => t.rec));
  state.rec.scripted = scripted;
  state.tick = 0;
  state.mode = 'run';
  state.paused = false;
  buildTimeline();
  hideCard();
  renderChrome();
}

function score() {
  const n = allParts().length;
  const takes = takeIndex() + 1;
  const atPar = n <= state.level.par;
  const gotStar = !!state.level.star && state.rec.starAt >= 0;
  return { n, takes, atPar, gotStar, stars: 1 + atPar + gotStar };
}

const makerTicks = new Map();
let storedTicks = null;
/** A short fingerprint of a board and its golden solution, so a stored maker time is dropped when either changes. */
const boardSig = (lv) => {
  let h = 2166136261;
  for (const ch of JSON.stringify(lv)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
};
/** The golden solution's goal tick: the time to beat. Kept in localStorage, since replaying every solved board's golden run held up the picker. */
function makerTime(lv, { cachedOnly = false } = {}) {
  if (!lv.solution?.length) return null;
  if (makerTicks.has(lv.id)) return makerTicks.get(lv.id);
  storedTicks ??= load('overdub.maker', {}, (v) => v && typeof v === 'object' && !Array.isArray(v));
  const sig = boardSig(lv);
  const kept = storedTicks[lv.id];
  if (Array.isArray(kept) && kept[0] === sig && Number.isInteger(kept[1])) {
    makerTicks.set(lv.id, kept[1]);
    return kept[1];
  }
  if (cachedOnly) return undefined;
  const tick = runAll(lv, lv.solution).at(-1).successTick;
  makerTicks.set(lv.id, tick);
  storedTicks[lv.id] = [sig, tick];
  save('overdub.maker', storedTicks);
  return tick;
}

/** What each ghost did in the winning run, in time order: the machine told as a story. */
function machineStory() {
  const rec = state.rec;
  if (!state.committed.length) return '';
  const secs = (t) => `${(t * DT).toFixed(1)} s`;
  const lines = state.committed.map((take, i) => {
    const facts = [];
    const end = Math.min(rec.successTick >= 0 ? rec.successTick : rec.ticks, rec.mutedAt?.[i] >= 0 ? rec.mutedAt[i] : Infinity);
    for (const p of state.level.plates || []) {
      if (p.toggle) {
        const flips = rec.events.filter((e) => e.kind === 'flip' && e.echo === i && e.plate === p.id && e.t < end);
        if (flips.length) facts.push([flips[0].t, flips.length > 1 ? `flipped plate ${p.id} ${flips.length} times from ${secs(flips[0].t)}` : `flipped plate ${p.id} ${flips[0].on ? 'on' : 'off'} at ${secs(flips[0].t)}`]);
        continue;
      }
      let best = 0;
      let run = 0;
      let from = 0;
      let bestFrom = 0;
      for (let t = 0; t < end; t++) {
        const [x, y] = recPos(take.view, t);
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
          if (!run) from = t;
          if (++run > best) [best, bestFrom] = [run, from];
        } else run = 0;
      }
      if (best * DT >= 0.3) facts.push([bestFrom, `held plate ${p.id} for ${secs(best)}`]);
    }
    const first = (kind, text) => {
      const ev = rec.events.find((e) => e.kind === kind && e.echo === i);
      if (ev) facts.push([ev.t, `${text} at ${secs(ev.t)}`]);
    };
    first('ghost-seesaw', 'slammed the seesaw');
    first('echo-hit', 'knocked you');
    first('tally-touch', 'touched the glass');
    first('mute', 'was muted');
    facts.sort((a, b) => a[0] - b[0]);
    const pace = PACE[paceOf(i)];
    return facts.length ? `<li style="--c:${theme.colors.takes[i]}"><b>ghost ${i + 1}</b>${pace ? `, ${pace},` : ''} ${facts.slice(0, 3).map((f) => f[1]).join(', then ')}</li>` : '';
  });
  const broke = rec.tallyBrokenAt?.find((t) => t >= 0);
  if (broke != null) lines.push(`<li style="--c:${theme.colors.glass}">the glass broke at ${secs(broke)}</li>`);
  return lines.some(Boolean) ? `<ul class="story">${lines.join('')}</ul>` : '';
}

function timeLine() {
  const secs = (t) => `${(t * DT).toFixed(2)}s`;
  const t = state.rec.successTick;
  const maker = state.custom ? null : makerTime(state.level);
  const prev = state.rec.prevTime;
  const parts = [`⏱ ${secs(t)}`];
  if (prev != null && t < prev) parts.push('<span class="gold">new best</span>');
  else if (prev != null) parts.push(`best ${secs(prev)}`);
  if (maker != null) parts.push(t <= maker ? `<span class="gold">${t < maker ? 'beat' : 'matched'} the maker's ${secs(maker)}</span>` : `maker ${secs(maker)}`);
  return `<div class="meta times">${parts.join(' · ')}</div>`;
}

function recordSolve() {
  const rec = state.rec;
  if (!rec.success || rec.scripted || rec.recorded || state.attract) return;
  rec.recorded = true;
  const machine = playedTakes().map((ps) => ps.map(({ type, x, y, angle }) => ({ type, x, y, angle })));
  if (state.custom) return state.custom.onSolve?.(machine);
  const lv = state.level;
  const { n, takes, stars } = score();
  syncProgress();
  state.solved.add(lv.id);
  save('overdub.solved', [...state.solved]);
  const prev = state.best[lv.id] || { parts: Infinity, takes: Infinity, stars: 0 };
  const better = n < prev.parts || (n === prev.parts && takes < prev.takes);
  rec.prevTime = prev.time;
  const time = Math.min(rec.successTick, prev.time ?? Infinity);
  state.best[lv.id] = { parts: better ? n : prev.parts, takes: better ? takes : prev.takes, stars: Math.max(stars, prev.stars || 0), time, machine };
  save('overdub.best', state.best);
}

function finishRun(allowEncore = true) {
  state.mode = 'result';
  audio.bedStop(state.rec.success ? 2.5 : 0.8);
  recordSolve();
  if (state.rec.success && allowEncore && !state.rec.scripted && !state.rec.encored && startEncore()) return;
  if (state.rec.success) {
    const lv = state.level;
    const { n, takes, atPar, gotStar, stars } = score();
    const last = state.levelIndex >= LEVELS.length - 1;
    const check = (ok, text) => `<li class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '·'} ${text}</li>`;
    showCard(
      `<div class="stars">${starString(stars)}</div><b>Solved!</b> ${takes} take${takes > 1 ? 's' : ''}, ${n} part${n === 1 ? '' : 's'}<ul class="checks">${check(true, 'reach the goal')}${check(atPar, `par: ${lv.par} part${lv.par === 1 ? '' : 's'} or fewer`)}${lv.star ? check(gotStar, 'a marble grabs the ★ (ghosts count)') : ''}</ul>${machineStory()}${timeLine()}`,
      [
      ['↺ Replay', replay],
      decisiveMoment(state.rec) ? ['🎬 Encore', () => { hideCard(); startEncore(); }] : null,
      stars < 3 ? ['↺ Retry', redoTake] : null,
      state.custom ? null : ['🔗 Share', () => showShare()],
      !state.custom && GALLERY[lv.id] ? ['🔍 Other ways', () => showGallery(0)] : null,
      ...(state.custom ? state.custom.buttons() : [last ? ['▦ All boards', openSelect, true] : ['Next ▶', () => loadLevel(state.levelIndex + 1), true]]),
    ]);
  } else if (takesLeft() > 0) {
    const k = takeIndex() + 1;
    const plates = (state.level.plates || []).filter((p) => !p.toggle);
    const f = state.rec.frames;
    const down = Array.from({ length: state.rec.ticks }, (_, t) => plates.filter((p) => inRect(f[2 * t], f[2 * t + 1], p)).map((p) => p.id).join(''));
    const held = down[state.rec.ticks - 1];
    const first = down.findIndex(Boolean);
    const ended = (held
      ? ` It ended holding plate ${held.split('').join(' + ')}.`
      : first >= 0 ? ` It pressed plate ${[...new Set(down.join(''))].sort().join(' + ')} at ${(first * DT).toFixed(1)} s, then let go.`
      : plates.length ? ` It never touched plate ${plates.map((p) => p.id).join(' or ')}${untouched(state.level)}.` : '') + flipSummary(state.rec);
    showCard(
      `<b>Take ${k} recorded.</b>${ended}<br>${reversedTake(k - 1) ? `Keep it and it replays backwards${paced(k - 1)} as ghost ${k} next take, from where it ended to the spout, or redo it.` : `Keep it and it replays${paced(k - 1)} as ghost ${k} next take, or redo it.`}`,
      [['⟳ Keep as ghost', keepTake, true], ['↺ Redo take', redoTake], hintOffer()],
    );
  } else {
    if (!state.rec.scripted && !state.rec.counted) {
      state.rec.counted = true;
      state.misses++;
    }
    showCard(
      `<b>${state.level.takes > 1 ? 'Out of takes.' : 'Missed.'}</b> ${missReason()}<br>${state.level.takes > 1 ? 'Redo this take, or undo a ghost to change an earlier take.' : 'Move your parts and try again.'}`,
      [['↺ Redo take', redoTake, true], state.committed.length ? ['⤺ Undo last ghost', undoEcho] : null, hintOffer()],
    );
  }
  renderChrome();
}

/** A one-line guess at why the live marble missed, from where it ended. */
function missReason() {
  const lv = state.level;
  const rec = state.rec;
  const f = rec.frames;
  const x = f[f.length - 2];
  const y = f[f.length - 1];
  if (!allParts().length && lv.solution.flat().length) return 'Drag a part from the tray onto the board first.';
  if (y > H || x < 0 || x > W) return 'The marble left the board.';
  const inTheWay = (k) => {
    if (!state.committed[k] || rec.mutedAt[k] >= 0 || homeFor(state.committed[k], rec.ticks) >= 0) return false;
    const [gx, gy] = recPos(state.committed[k].view, rec.ticks);
    return Math.hypot(gx - x, gy - y) < 3 * R;
  };
  const blocker = (lv.mutes || []).find((m) => inTheWay(m.take));
  if (blocker) return `Ghost ${blocker.take + 1} was in your way. Touch MUTE ${blocker.take + 1} and it's gone for the rest of the run.`;
  const hitShut = (g, i) => rec.gateOpen.findIndex((mask, t) => !(mask & (1 << i)) && segDistance(f[2 * t], f[2 * t + 1], wallSegment(g.wall)) < R + WALL_H + 2);
  const shut = (lv.gates || []).map(hitShut);
  const gate = (lv.gates || []).find((g, i) => shut[i] >= 0);
  if (gate?.delay) {
    const t = shut[lv.gates.indexOf(gate)];
    const held = (down) => gate.opensWhen.every((id) => down.includes(id));
    const plate = `plate ${gate.opensWhen.join(' + ')}`;
    const d = delayText(gate.delay);
    if (rec.platesDown.slice(Math.max(0, t - gate.delay), t + 1).some(held)) return `It reached the gate early: ${plate}'s press was still on its way (${d} delay).`;
    if (rec.platesDown.slice(0, t + 1).some(held)) return `It reached the gate late: it shut ${d} after ${plate} was let go.`;
    return `It hit the shut gate: nothing pressed ${plate}, and the gate hears a press ${d} late.`;
  }
  if (gate) {
    const t = shut[lv.gates.indexOf(gate)];
    const toggle = (lv.plates || []).find((p) => p.toggle && gate.opensWhen.includes(p.id) && !rec.platesDown[t].includes(p.id));
    if (toggle) {
      const n = rec.events.filter((e) => e.kind === 'flip' && e.plate === toggle.id && e.t <= t).length;
      return n
        ? `It hit the shut gate: plate ${toggle.id} was flipped off. Every marble arriving on it flips it, and it had ${n} arrivals, an even count.`
        : `It hit the shut gate: nothing had flipped plate ${toggle.id} on. Every marble arriving on it flips it.`;
    }
    const missing = gate.opensWhen.filter((id) => !rec.platesDown[t].includes(id));
    const on = (lv.plates || []).filter((p) => p.toggle && gate.opensWhen.includes(p.id) && rec.platesDown[t].includes(p.id)).map((p) => p.id);
    return `It hit the shut gate: nothing was holding plate ${missing.join(' + ')} down${on.length ? ` (switch ${on.join(' + ')} was on)` : ''}.`;
  }
  const glass = (lv.tallies || []).findIndex((g, i) => rec.tallyBrokenAt[i] < 0 && segDistance(x, y, wallSegment(g.wall)) < 4 * R);
  if (glass >= 0) return `The glass needs ${lv.tallies[glass].need} different marbles to touch it; it got ${rec.tallyTouches[glass].length}.`;
  if (rec.ticks >= MAX_TICKS) return 'Time ran out before it reached the goal.';
  return 'It came to rest short of the goal.';
}

/** What the live marble did to the board's toggle plates this take, for the take card. */
function flipSummary(rec) {
  return (state.level.plates || [])
    .filter((p) => p.toggle)
    .map((p) => {
      const n = rec.events.filter((e) => e.kind === 'flip' && e.echo === -1 && e.plate === p.id).length;
      const on = rec.platesDown[rec.ticks - 1].includes(p.id);
      return n ? ` It flipped plate ${p.id} ${n === 1 ? 'once' : `${n} times`}, leaving it ${on ? 'on' : 'off'}.` : ` It never flipped plate ${p.id}, so it's ${on ? 'on' : 'off'}.`;
    })
    .join('');
}

function keepTake() {
  if (state.mode !== 'result' || state.rec.success || takesLeft() <= 0) return;
  state.committed.push({ parts: state.current, rec: state.rec, view: playback(state.level, state.rec, takeIndex()) });
  if (!state.demo) {
    state.keepFx = { i: state.committed.length - 1, start: performance.now() };
    audio.keep(state.committed.length - 1);
  }
  state.current = [];
  state.selected = null;
  state.lastRec = null;
  toBuild();
}

function redoTake() {
  if (state.mode === 'build') return;
  state.lastRec = state.rec;
  toBuild();
}

function undoEcho() {
  if (!state.committed.length) return;
  const last = state.committed.pop();
  state.current = last.parts.concat(state.current);
  state.lastRec = last.rec;
  state.keepFx = null;
  if (!state.demo) {
    state.rewindFx = { i: state.committed.length, rec: last.rec, start: performance.now() };
    audio.keep(state.committed.length, true);
  }
  toBuild();
}

// ---------- parts ----------

function snap(v) {
  return Math.round(v / GRID) * GRID;
}

function lockedPartAt(x, y) {
  for (const [take, t] of state.committed.entries()) {
    for (const p of t.parts) {
      const s = partSegment(p);
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const f = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(x - (s.ax + f * dx), y - (s.ay + f * dy)) < 12) return { part: p, take };
    }
  }
  return null;
}

function partAt(x, y) {
  let best = null;
  let bestD = 14;
  for (const p of state.current) {
    const s = partSegment(p);
    const dx = s.bx - s.ax;
    const dy = s.by - s.ay;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - (s.ax + t * dx), y - (s.ay + t * dy));
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function pickFromTray(type) {
  if (state.mode !== 'build') redoTake();
  if (used(type) >= (state.level.tray[type] || 0)) return;
  dropHeld();
  const part = { id: state.nextId++, type, x: snap(state.mouse.x || W / 2), y: snap(state.mouse.y || H / 2), angle: 0 };
  state.current.push(part);
  state.held = { part, isNew: true, from: null, dx: 0, dy: 0 };
  renderChrome();
}

/** Keyboard placement: the nearest free spot to the middle of the board, selected so arrows and Q/E work on it. */
function placeFromKeyboard(type) {
  pickFromTray(type);
  const part = state.held?.part;
  if (!part) return;
  const spots = [];
  for (let x = 40; x < W; x += 20) for (let y = 40; y < H; y += 20) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - H / 2) - Math.hypot(b[0] - W / 2, b[1] - H / 2));
  const others = allParts().filter((p) => p !== part).map(partSegment);
  const clear = () => {
    const s = partSegment(part);
    const pts = (a) => [[a.ax, a.ay], [a.bx, a.by], [(a.ax + a.bx) / 2, (a.ay + a.by) / 2]];
    return others.every((o) => pts(s).every(([x, y]) => segDistance(x, y, o) > 24) && pts(o).every(([x, y]) => segDistance(x, y, s) > 24));
  };
  const spot = spots.find(([x, y]) => Object.assign(part, { x, y }) && placeable(part) && clear()) || spots.find(([x, y]) => Object.assign(part, { x, y }) && placeable(part));
  if (!spot) return dropHeld(true);
  dropHeld();
}

/** Arrow keys nudge the selected part one grid step, if it may go there. */
function nudge(part, dx, dy) {
  const from = { x: part.x, y: part.y };
  Object.assign(part, { x: part.x + dx, y: part.y + dy });
  if (!placeable(part)) Object.assign(part, from);
}

function dropHeld(cancel = false) {
  const h = state.held;
  if (!h) return;
  state.held = null;
  const problem = problemFor(h.part);
  const ok = !problem;
  if (!ok && !cancel) notify(`Can't put it there: ${problem}.`);
  if (h.isNew && (!ok || cancel)) removePart(h.part);
  else {
    if (!ok && h.from) Object.assign(h.part, h.from);
    state.selected = h.part;
  }
  state.hover = partAt(state.mouse.x, state.mouse.y);
  renderChrome();
}

function notify(text, ms = 2500) {
  state.notice = { text, until: performance.now() + ms };
  renderChrome();
  setTimeout(renderChrome, ms + 100);
}

const HINT_AFTER = 3;

function sameTake(parts, golden) {
  return parts.length === golden.length && golden.every((g) => parts.some((p) => p.type === g.type && Math.hypot(p.x - g.x, p.y - g.y) < 40));
}

/** The first take where the player's route leaves the golden one. */
function hintTake() {
  const sol = state.level.solution;
  const j = state.committed.slice(0, sol.length).findIndex((t, i) => !sameTake(t.parts, sol[i]));
  return j < 0 ? Math.min(takeIndex(), sol.length - 1) : j;
}

function hintOffer() {
  const sol = state.level.solution;
  if (state.misses < HINT_AFTER || !sol?.length || state.demo) return null;
  const level = state.hint?.take === hintTake() ? state.hint.level : 0;
  if (level === 2) return null;
  return [level ? '💡 Show the part' : '💡 Nudge', giveHint];
}

/** Points at the maker's part for the take where the player's route leaves the golden one. */
function giveHint() {
  const sol = state.level.solution;
  const j = hintTake();
  const n = sol[j].length;
  const level = state.hint?.take === j || !n ? 2 : 1;
  state.hint = { take: j, level };
  redoTake();
  const away = j < takeIndex() ? ` Your ghost ${j + 1} went another way, so ⤺ undo back to take ${j + 1} to follow it.` : '';
  if (!n) notify(`💡 The maker's take ${j + 1} uses no parts at all: run it empty and keep it as ghost ${j + 1}.${away}`, 9000);
  else if (level === 1) notify(`💡 The maker's take ${j + 1} ${n > 1 ? 'parts go' : `${PART_TYPES[sol[j][0].type].label.toLowerCase()} goes`} somewhere in the glow.${away}`, 9000);
  else notify(`💡 The dashed outline is exactly where the maker put ${n > 1 ? 'them' : 'it'}.${away}`, 9000);
}

function drawHint(c) {
  const h = state.hint;
  const golden = state.level.solution?.[h.take] || [];
  const color = theme.colors.takes[h.take];
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 400);
  for (const p of golden) {
    if (h.level === 1) {
      const x = p.x + (((p.x * 7 + p.y * 13) % 61) - 30);
      const y = p.y + (((p.x * 11 + p.y * 5) % 41) - 20);
      const g = c.createRadialGradient(x, y, 0, x, y, 85);
      g.addColorStop(0, `${color}${Math.round(70 + 40 * pulse).toString(16)}`);
      g.addColorStop(1, `${color}00`);
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, 85, 0, Math.PI * 2);
      c.fill();
    } else {
      const sg = partSegment(p);
      const a = Math.atan2(sg.by - sg.ay, sg.bx - sg.ax);
      const r = PLANK_H + 4;
      c.save();
      c.strokeStyle = color;
      c.globalAlpha = 0.55 + 0.45 * pulse;
      c.lineWidth = 2;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.arc(sg.ax, sg.ay, r, a + Math.PI / 2, a + (3 * Math.PI) / 2);
      c.arc(sg.bx, sg.by, r, a - Math.PI / 2, a + Math.PI / 2);
      c.closePath();
      c.stroke();
      c.restore();
    }
  }
}

function problemFor(part) {
  return placementProblem(state.level, part, allParts().filter((p) => p.id !== part.id));
}

function placeable(part) {
  return !problemFor(part);
}

const editable = (p) => (p && state.current.includes(p) ? p : null);

function removePart(part) {
  state.current = state.current.filter((p) => p !== part);
  if (state.selected === part) state.selected = null;
  renderChrome();
}

/** Undo history for the take being built, recorded by noticing settled changes to its parts. */
const partsHistory = { key: null, last: null, undo: [], redo: [] };

function trackParts() {
  if (state.mode !== 'build' || state.held || state.demo || state.attract) return;
  const key = `${state.level.id}:${state.custom ? 'custom' : state.levelIndex}:${takeIndex()}`;
  const now = JSON.stringify(state.current);
  const h = partsHistory;
  if (h.key !== key) Object.assign(h, { key, last: now, undo: [], redo: [] });
  else if (now !== h.last) {
    h.undo.push(h.last);
    if (h.undo.length > 100) h.undo.shift();
    h.redo.length = 0;
    h.last = now;
  }
}

function restoreParts(from, to) {
  if (state.mode !== 'build' || state.demo) return;
  dropHeld(true);
  trackParts();
  const h = partsHistory;
  if (!from.length) return;
  const parts = JSON.parse(from.at(-1));
  const kept = state.committed.flatMap((t) => t.parts);
  const fits = parts.every((p, i) => {
    const others = kept.concat(parts.filter((_, k) => k !== i));
    return validPlacement(state.level, p, others) && [...kept, ...parts].filter((q) => q.type === p.type).length <= (state.level.tray[p.type] || 0);
  });
  if (!fits) return notify("Can't undo that far: those parts no longer fit this board.");
  to.push(h.last);
  h.last = from.pop();
  state.current = parts;
  state.selected = null;
  state.hover = null;
  renderChrome();
}

const undoParts = () => restoreParts(partsHistory.undo, partsHistory.redo);
const redoParts = () => restoreParts(partsHistory.redo, partsHistory.undo);

/** Turns a part by `dir` steps of 15°, skipping angles where it may not be placed. */
function rotate(part, dir) {
  const start = part.angle;
  for (let i = 1; i <= 24; i++) {
    part.angle = (((start + dir * 15 * i) % 360) + 360) % 360;
    if (state.held?.part === part || placeable(part)) return;
  }
  part.angle = start;
}

// ---------- input ----------

function mousePos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}

const FINGER_LIFT = 70;

function moveHeld() {
  const lift = state.trayDrag && state.touch ? FINGER_LIFT : 0;
  state.held.part.x = snap(state.mouse.x - state.held.dx);
  state.held.part.y = snap(state.mouse.y - state.held.dy - lift);
}

window.addEventListener('pointermove', (e) => {
  if (editor.active) return;
  state.mouse = mousePos(e);
  state.touch = e.pointerType === 'touch';
  if (!state.held && e.target !== canvas) return;
  if (state.held) moveHeld();
  else if (state.mode === 'build') {
    state.hover = partAt(state.mouse.x, state.mouse.y);
  }
  state.lockedHover = !state.held && !state.hover && state.mode === 'build' ? lockedPartAt(state.mouse.x, state.mouse.y) : null;
  canvas.style.cursor = state.held ? 'grabbing' : state.hover ? 'grab' : state.lockedHover ? 'not-allowed' : 'default';
});

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (editor.active) return;
  if (state.encore) return endEncore();
  if (e.button !== 0 || state.demo) return;
  state.mouse = mousePos(e);
  if (state.held) {
    moveHeld();
    const problem = problemFor(state.held.part);
    if (problem) notify(`Can't put it there: ${problem}.`);
    else dropHeld();
    return;
  }
  if (state.mode !== 'build') redoTake();
  const p = partAt(state.mouse.x, state.mouse.y);
  state.selected = p;
  if (p) state.held = { part: p, isNew: false, from: { x: p.x, y: p.y, angle: p.angle }, dx: state.mouse.x - p.x, dy: state.mouse.y - p.y };
});

window.addEventListener('pointerup', (e) => {
  if (editor.active) return;
  const overBoard = e.target === canvas || document.elementFromPoint(e.clientX, e.clientY) === canvas;
  if (state.held && !state.held.isNew) dropHeld();
  else if (state.held && state.trayDrag && overBoard) dropHeld();
  state.trayDrag = false;
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (state.demo || editor.active) return;
  if (state.held) return dropHeld(true);
  const p = partAt(state.mouse.x, state.mouse.y);
  if (p && state.mode === 'build') removePart(p);
});

canvas.addEventListener(
  'wheel',
  (e) => {
    const p = editable(state.held?.part || state.hover);
    if (!p || state.mode !== 'build' || state.demo || editor.active) return;
    e.preventDefault();
    rotate(p, e.deltaY > 0 ? 1 : -1);
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.target instanceof HTMLInputElement && (e.target.type !== 'range' || /^(Arrow|Home|End|Page)/.test(e.key))) return;
  if (e.target.closest?.('button, summary, a, select, textarea') && (e.key === 'Enter' || e.key === ' ')) return;
  if ($('keys').open) {
    if (e.key === '?') $('keys').close();
    return;
  }
  if (!$('select').hidden) {
    if (e.key === 'Escape' || e.key === 'b' || e.key === 'B') closeSelect();
    return;
  }
  if (editor.active) return e.key === 'm' || e.key === 'M' ? audio.setMuted(!audio.muted) : editor.onKey(e);
  if (state.encore) {
    e.preventDefault();
    endEncore();
    if (e.key !== 'b' && e.key !== 'B') return;
  }
  if ((e.key === 'b' || e.key === 'B') && !state.demo) return openSelect();
  if (e.key === '?') return $('keys').showModal();
  if (state.demo && e.key !== 'f' && e.key !== 'F' && e.key !== 'Escape') return;
  if (e.key === 'Escape' && state.demo) return stopDemo();
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) {
    e.preventDefault();
    return e.shiftKey || e.key === 'y' ? redoParts() : undoParts();
  }
  const target = editable(state.held?.part || state.selected || state.hover);
  switch (e.key) {
    case ' ':
      e.preventDefault();
      if (state.mode === 'build') runCurrent();
      else if (state.mode === 'result') redoTake();
      break;
    case 'Enter':
      keepTake();
      break;
    case 'q':
    case 'Q':
      if (target && state.mode === 'build') rotate(target, -1);
      break;
    case 'e':
    case 'E':
    case 'r':
    case 'R':
      if (target && state.mode === 'build') rotate(target, 1);
      break;
    case 'f':
    case 'F':
      state.fast = true;
      break;
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'ArrowUp':
    case 'ArrowDown':
      if (target && state.mode === 'build' && !state.held) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : 10;
        nudge(target, { ArrowLeft: -step, ArrowRight: step }[e.key] || 0, { ArrowUp: -step, ArrowDown: step }[e.key] || 0);
      }
      break;
    case '[':
    case ']':
      if (state.mode === 'build' && state.current.length && !state.held) {
        const i = state.current.indexOf(state.selected);
        const n = state.current.length;
        state.selected = state.current[(i < 0 ? (e.key === ']' ? 0 : n - 1) : i + (e.key === ']' ? 1 : -1) + n) % n];
        notify(`Selected: ${PART_TYPES[state.selected.type].label.toLowerCase()} ${state.current.indexOf(state.selected) + 1} of ${n}. Arrows move it, Q/E turn it, Delete removes it.`);
      }
      break;
    case 'p':
    case 'P':
      togglePlay();
      break;
    case ',':
      scrubTo(state.tick - (e.shiftKey ? 30 : 4));
      break;
    case '.':
      scrubTo(state.tick + (e.shiftKey ? 30 : 4));
      break;
    case 'm':
    case 'M':
      audio.setMuted(!audio.muted);
      break;
    case 'Escape':
      dropHeld(true);
      break;
    case 'Delete':
    case 'Backspace':
      if (target && state.mode === 'build') {
        state.held = null;
        removePart(target);
      }
      break;
  }
});
document.addEventListener('click', (e) => e.detail > 0 && e.target.closest?.('button')?.blur());
window.addEventListener('keyup', (e) => {
  if (e.key === 'f' || e.key === 'F') state.fast = false;
});
window.addEventListener('blur', () => (state.fast = false));
window.addEventListener('resize', () => $('card').hidden || placeCard());

const guard = (fn) => () => state.demo || fn();
$('run').onclick = guard(runCurrent);
$('keep').onclick = guard(keepTake);
$('redo').onclick = guard(redoTake);
$('undo').onclick = guard(undoEcho);
$('reset').onclick = restartLevel;
$('edit-board').onclick = () => {
  if (state.demo) stopDemo();
  state.custom?.edit();
};
$('watch').onclick = () => (state.demo ? stopDemo() : watchSolution());

function stopDemo() {
  const saved = state.demo?.saved;
  state.demo = null;
  if (saved) restore(saved);
}

function snapshot() {
  return { committed: state.committed.slice(), current: state.current.map((p) => ({ ...p })), misses: state.misses, hint: state.hint, history: { ...partsHistory, undo: [...partsHistory.undo], redo: [...partsHistory.redo] } };
}

function restore(saved) {
  state.committed = saved.committed;
  state.current = saved.current;
  state.misses = saved.misses;
  state.hint = saved.hint;
  state.lastRec = null;
  toBuild();
  Object.assign(partsHistory, saved.history);
}

/** Plays a whole machine take by take with captions: the board's golden solution, or one someone shared. */
async function watchSolution({ takes = state.level.solution, notes = state.level.notes || [], whose = '', outro = null } = {}) {
  const saved = snapshot();
  restartLevel();
  const demo = { saved };
  state.demo = demo;
  const alive = () => state.demo === demo;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = (cond) => new Promise((res) => (function poll() { cond() || !alive() ? res() : requestAnimationFrame(poll); })());
  const solution = takes;
  renderChrome();
  for (const [i, take] of solution.entries()) {
    if (!alive()) return;
    state.current = take.map((p) => ({ id: state.nextId++, ...p }));
    demo.caption = `${whose}Take ${i + 1}: ${notes[i] || (take.length ? `place ${take.length > 1 ? 'these parts' : 'this part'} and run.` : 'no parts, just run it.')}`;
    renderChrome();
    await wait(1600);
    if (!alive()) return;
    runCurrent();
    await until(() => state.mode !== 'run');
    if (!alive()) return;
    if (i < solution.length - 1) {
      demo.caption = reversedTake(i)
        ? `Kept as ghost ${i + 1}. It will replay this backwards${paced(i)} in the next take, starting where it ended.`
        : paceOf(i) !== 1 ? `Kept as ghost ${i + 1}. It will replay this${paced(i)} in the next take.` : `Kept as ghost ${i + 1}. It will replay exactly this in the next take.`;
      hideCard();
      renderChrome();
      await wait(1600);
      if (!alive()) return;
      state.mode = 'result';
      keepTake();
    }
  }
  if (!alive()) return;
  demo.done = true;
  demo.caption = 'That was the whole machine.';
  if (outro) outro(saved);
  else
    showCard('<b>That\'s one solution.</b><br>Your turn.', [
      ['Back to my attempt', stopDemo, true],
      ['Start fresh', restartLevel],
    ]);
  renderChrome();
}

/** Plays one of the solver-found finishes for this board, then offers the next or a way back. */
function showGallery(k) {
  const list = GALLERY[state.level.id];
  const n = list.length;
  const way = `Another way${n > 1 ? ` (${k + 1} of ${n})` : ''}`;
  watchSolution({
    takes: list[k],
    notes: [],
    whose: `${way}. `,
    outro: () =>
      showCard(`<b>${way}.</b><br>Same board, a different finish, found by the solver.`, [
        n > 1 ? ['Next way ▶', () => {
          stopDemo();
          showGallery((k + 1) % n);
        }, true] : null,
        ['Back to mine', stopDemo, n === 1],
      ]),
  });
}

function buildOwn() {
  const id = linkedId();
  if (id) history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
  restartLevel();
}

/** A link's machine that reaches the goal is offered as something to watch before you try it. */
function offerShared(takes) {
  const n = takes.flat().length;
  const watch = () =>
    watchSolution({
      takes,
      notes: [],
      whose: 'Their ',
      outro: (saved) =>
        showCard('<b>That\'s their machine.</b><br>Now build your own, or start from theirs.', [
          ['✎ Build my own', buildOwn, true],
          ['Start from theirs', stopDemo],
          ['↺ Watch again', () => {
            stopDemo();
            watch();
          }],
        ]),
    });
  showCard(`<b>Someone sent you a machine.</b><br>${takes.length} take${takes.length > 1 ? 's' : ''}, ${n} part${n === 1 ? '' : 's'}, and it reaches the goal.`, [
    ['▶ Watch it run', watch, true],
    ['✎ Build my own', buildOwn],
    ['Start from theirs', hideCard],
  ]);
}

// ---------- chrome ----------

const touchOnly = matchMedia('(hover: none) and (pointer: coarse)');

function statusText() {
  if (state.demo) return `▶ ${state.demo.caption || 'Watching a solution…'}${touchOnly.matches ? '' : ` (Esc ${state.demo.done ? 'to go back' : 'to stop'})`}`;
  if (state.notice && performance.now() < state.notice.until) return state.notice.text;
  const lv = state.level;
  const k = takeIndex();
  const of = lv.takes > 1 ? `Take ${k + 1} of ${lv.takes}. ` : '';
  if (state.mode === 'run' && state.paused) return `${of}Paused. Drag the timeline${touchOnly.matches ? ' or tap ▶' : ', or press P'} to play.`;
  if (state.mode === 'run') return `${of}Running…${touchOnly.matches ? ' tap ❚❚ to pause.' : ' hold F to fast-forward, P to pause.'}`;
  if (state.mode === 'result') return state.rec.success ? 'Solved!' : lv.takes > 1 && takesLeft() > 0 ? `${of}Take recorded.` : 'Missed.';
  const again = state.lastRec ? ' The faint line is your last try.' : '';
  if (k === 0) return `${of}${touchOnly.matches ? 'Drag parts from the tray onto the board, then tap ▶ Run.' : 'Place parts from the tray, then press ▶ Run (Space).'}${again}`;
  const hows = Array.from({ length: k }, (_, i) => [reversedTake(i) && 'backwards', PACE[paceOf(i)]].filter(Boolean).join(' '));
  const groups = [...new Set(hows.filter(Boolean))].map((h) => `ghost ${hows.flatMap((o, i) => (o === h ? [i + 1] : [])).join(' and ')} ${h}`);
  const ghosts = k === 1 ? 'Ghost 1 will replay take 1' : `Ghosts 1–${k} will replay takes 1–${k}`;
  const how = !groups.length ? ' exactly' : hows.every((h) => h === hows[0]) ? ` ${hows[0]}` : `, ${groups.join(', ')}`;
  return `${of}${ghosts}${how}. Add new parts and run.${again}`;
}

function coachStep() {
  if (state.demo || state.mode !== 'build') return null;
  if (state.level.id === 'first-take' && !state.solved.has('first-take')) return state.current.length ? 'run' : 'place';
  return null;
}

const statusLine = $('status');
new MutationObserver(() => { statusLine.title = statusLine.textContent; }).observe(statusLine, { childList: true, characterData: true, subtree: true });

function renderChrome() {
  if (editor.active) return editor.render();
  const lv = state.level;
  const custom = state.custom;
  $('board-num').textContent = custom ? custom.label : `${state.levelIndex + 1} / ${LEVELS.length}`;
  $('prev-btn').disabled = !!custom || state.levelIndex === 0;
  $('next-btn').disabled = !!custom || state.levelIndex === LEVELS.length - 1;
  $('title').textContent = lv.name;
  $('status').textContent = statusText();
  document.body.classList.toggle('watching', !!state.demo);
  $('hint').textContent = lv.hint;
  $('par').textContent = lv.star ? `par ${lv.par} · grab the ★ for a bonus` : `par ${lv.par}`;
  $('takes').innerHTML = lv.takes > 1 ? '<span class="takes-label">takes</span>' : '';
  for (let i = 0; i < lv.takes; i++) {
    const d = document.createElement('div');
    d.className = 'take-dot' + (i < takeIndex() ? ' done' : i === takeIndex() ? ' now' : '');
    d.style.setProperty('--c', theme.colors.takes[i]);
    d.textContent = i + 1;
    d.title = i < takeIndex() ? `Take ${i + 1}: kept as a ghost` : i === takeIndex() ? `Take ${i + 1}: now` : `Take ${i + 1}`;
    $('takes').append(d);
  }
  const focused = document.activeElement?.closest?.('#tray button')?.dataset.type;
  $('tray').innerHTML = '';
  for (const [type, n] of Object.entries(lv.tray)) {
    const b = document.createElement('button');
    b.dataset.type = type;
    const left = n - used(type);
    b.innerHTML = `<span class="part">${partIcon(type)}${PART_TYPES[type].label}</span><span>${left} left</span>`;
    b.disabled = left <= 0;
    b.onpointerdown = (e) => {
      if (state.demo || e.button !== 0) return;
      if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
      pickFromTray(type);
      state.trayDrag = true;
    };
    b.onclick = (e) => !e.detail && !state.demo && placeFromKeyboard(type);
    $('tray').append(b);
    if (type === focused) b.focus({ preventScroll: true });
  }
  const canKeep = state.mode === 'result' && !state.rec.success && takesLeft() > 0;
  $('watch').textContent = state.demo ? '■ Stop watching' : '👀 Watch a solution';
  $('watch').hidden = !lv.solution.length;
  $('edit-board').hidden = !custom;
  $('edit-board').textContent = custom?.editLabel ?? '';
  $('share').textContent = custom ? '🔗 Share board' : '🔗 Share takes';
  $('share').title = !custom ? 'A link that rebuilds your takes' : custom.shareUrl() ? 'A link to this board and a solution' : 'Solve this board first to share it';
  $('share').disabled = !!custom && !custom.shareUrl();
  $('run').disabled = state.mode === 'run';
  $('keep').disabled = !canKeep;
  $('keep').hidden = lv.takes === 1;
  $('undo').hidden = lv.takes === 1;
  $('redo').disabled = state.mode === 'build';
  $('undo').disabled = !state.committed.length;
  const step = coachStep();
  $('tray').firstElementChild?.classList.toggle('coach-pulse', step === 'place');
  $('run').classList.toggle('coach-pulse', step === 'run');
}

const iconCache = {};
function partIcon(type) {
  const key = `${theme.id}:${type}`;
  if (!iconCache[key]) {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 48;
    theme.draw.partIcon(c.getContext('2d'), type, theme.colors.takes[0]);
    iconCache[key] = c.toDataURL();
  }
  return `<img class="icon" src="${iconCache[key]}" alt="" draggable="false">`;
}

function starString(n, total = 3) {
  return '★'.repeat(n) + '<span class="dim">' + '★'.repeat(total - n) + '</span>';
}

function showCard(html, buttons) {
  if (state.demo && !state.demo.done) return;
  $('card-text').innerHTML = html;
  $('card-buttons').innerHTML = '';
  for (const btn of buttons.filter(Boolean)) {
    const [label, fn, primary] = btn;
    const b = document.createElement('button');
    b.textContent = label;
    if (primary) b.className = 'primary';
    if (primary && label.startsWith('⟳ Keep') && !state.solved.has('hold-the-door')) b.classList.add('coach-pulse');
    b.onclick = fn;
    $('card-buttons').append(b);
  }
  $('card').hidden = false;
  placeCard();
}

/** Puts the card in the canvas corner farthest from where the live marble ended. */
function placeCard() {
  const card = $('card');
  const f = state.rec?.frames;
  const fx = f ? f[f.length - 2] : W / 2;
  const fy = f ? f[f.length - 1] : H / 2;
  const margin = 12;
  card.style.maxWidth = `${Math.min(420, canvas.offsetWidth - 2 * margin)}px`;
  card.style.maxHeight = `${canvas.offsetHeight - 2 * margin}px`;
  const maxLeft = canvas.offsetWidth - card.offsetWidth - margin;
  const left = fx < W / 2 ? maxLeft : margin;
  const top = fy > H / 2 ? margin : canvas.offsetHeight - card.offsetHeight - margin;
  card.style.left = `${canvas.offsetLeft + Math.max(margin, Math.min(maxLeft, left))}px`;
  card.style.top = `${canvas.offsetTop + Math.max(margin, top)}px`;
}

function hideCard() {
  $('card').hidden = true;
}

// ---------- drawing ----------
// Each visual primitive is a hook on the active theme (src/themes/); this section decides what to draw and when.

function recAt(t) {
  return Math.min(t, state.rec.ticks - 1);
}

function seesawAngle(id, restDeg, t) {
  if (t == null) return (restDeg * Math.PI) / 180;
  const s = state.rec.seesaws.find((x) => x.id === id);
  return s.angles[recAt(t)];
}

/** The board's seesaws as last drawn, so ghost tags can keep off their beams. */
const seesawWalls = [];

function drawBase(c, t, thumb = false) {
  const lv = state.level;
  const C = theme.colors;
  const D = theme.draw;
  const labels = [];
  D.backdrop(c, lv, thumb);
  for (const z of lv.noBuild || []) tagged(labels, () => D.noBuild(c, z, labels), zoneFit(z));
  const reached = t != null && state.rec.success && t >= state.rec.successTick;
  D.goal(c, lv.goal, { reached, thumb }, labels);
  (lv.portals || []).forEach((pp, i) => {
    D.portal(c, pp.a, C.portals[i % C.portals.length], 'in', thumb);
    D.portal(c, pp.b, C.portals[i % C.portals.length], 'out', thumb);
  });
  if (lv.star) D.star(c, lv.star, { got: t != null && state.rec.starAt >= 0 && t >= state.rec.starAt, thumb });

  const down = t == null ? '' : state.rec.platesDown[recAt(t)];
  for (const p of lv.plates || []) {
    const from = labels.length;
    D.plate(c, p, { on: down.includes(p.id) }, labels);
    if (p.toggle) D.latch(c, p, { on: down.includes(p.id), thumb, scale: thumb ? 1 : latchScale() }, labels);
    if ((lv.gates || []).some((g) => segDistance(p.x + p.w / 2, p.y - 8, wallSegment(g.wall)) < 14)) for (const l of labels.slice(from)) l.y += p.h / 2 + 10;
  }
  for (const m of lv.mutes || []) D.mute(c, m, { t, at: t == null ? -1 : mutedAt(m.take), thumb }, labels);
  (lv.gates || []).forEach((gt, i) => {
    const open = t == null ? gt.opensWhen.every((id) => down.includes(id)) : state.rec.gateOpen[recAt(t)] & (1 << i);
    D.gate(c, gt.wall, { open });
    if (gt.delay && !thumb) D.gateDelay(c, delayEnds(lv, gt), gt.delay, t == null ? null : delayHeld(gt, recAt(t)));
  });
  (lv.fans || []).forEach((f, i) => tagged(labels, () => D.fan(c, f, { on: t == null ? !(f.when || []).length || f.when.every((id) => down.includes(id)) : state.rec.fanOn[recAt(t)] & (1 << i), thumb }, labels), fanFit(f)));
  for (const b of lv.belts || []) D.belt(c, beltSegment(b));
  D.walls(c, lv.walls, thumb);
  const take = thumb ? 0 : takeIndex();
  D.scaffold(c, lv.scaffold, { present: take === 0, color: C.takes[0], text: 'take 1 only', thumb });
  (lv.tallies || []).forEach((ta, i) =>
    D.glass(c, ta, {
      touches: t == null ? 0 : state.rec.tallyTouches[i].filter((k) => k <= t).length,
      broken: t != null && state.rec.tallyBrokenAt[i] >= 0 && t >= state.rec.tallyBrokenAt[i],
      thumb,
    }),
  );
  if (!thumb) {
    for (const gt of lv.gates || []) labels.push({ text: gateLabel(gt), ...gateLabelAt(lv, gt), gate: true, color: C.gate, font: '600 10px system-ui' });
  }
  if (!thumb) seesawWalls.length = 0;
  (lv.seesaws || []).forEach((p, i) => {
    const a = seesawAngle(`L${i}`, p.angle, t);
    D.boardSeesaw(c, p, a);
    if (thumb) return;
    const [left, right] = seesawArms(p);
    seesawWalls.push([p.x - Math.cos(a) * left, p.y - Math.sin(a) * left, p.x + Math.cos(a) * right, p.y + Math.sin(a) * right]);
  });
  D.spout(c, lv.spout, thumb);
  for (const l of labels) if (l.room) moveClear(c, lv, l);
  D.labels(c, labels);
}

/** Runs a hook that pushes labels, marking the ones it adds as free to move round their box. */
function tagged(labels, hook, fit) {
  const n = labels.length;
  hook();
  for (const l of labels.slice(n)) l.room = fit;
}

const zoneFit = (z) => ({ box: z, drawn: 'br', corner: z.corner || 'br', longest: (text) => text });
const fanFit = (f) => ({ box: f, drawn: 'bl', corner: 'bl', longest: (text) => (f.when?.length && !text.endsWith(' (off)') ? `${text} (off)` : text) });
const labelSize = (l) => l.size ?? +(/(\d+(?:\.\d+)?)px/.exec(l.font || '')?.[1] ?? 10);

/** Shifts a theme's label from the corner the theme drew it in to its clear spot in the board's chosen corner. */
function moveClear(c, lv, l) {
  const w = theme.draw.labelWidth(c, { ...l, text: l.room.longest(l.text) });
  const left = (s, corner) => (corner[1] === 'r' ? s.x - w : s.x);
  const home = clearSpot(lv, { ...l.room, corner: l.room.drawn }, w, labelSize(l), true);
  const to = clearSpot(lv, l.room, w, labelSize(l));
  l.x += left(to, l.room.corner) - left(home, l.room.drawn);
  l.y += to.y - home.y;
}

/** Walls, gates, panes and scaffolding: what a board label should not sit on. */
const obstacles = (lv) => [...lv.walls, ...(lv.gates || []).map((g) => g.wall), ...(lv.tallies || []).map((t) => t.wall), ...(lv.scaffold || []), ...(lv.belts || []).map((b) => b.wall)];

function crosses([ax, ay, bx, by], r, pad = 3) {
  if (Math.max(ax, bx) < r.x - pad || Math.min(ax, bx) > r.x + r.w + pad || Math.max(ay, by) < r.y - pad || Math.min(ay, by) > r.y + r.h + pad) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const y = ay + ((by - ay) * i) / n;
    if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return true;
  }
  return false;
}

const spots = new WeakMap();
/** Where a label sits in its box: its corner (`br`, `bl`, `tr` or `tl`), or the nearest spot along that corner's row, then the opposite row, then rows up from the bottom, that no wall or plate letter crosses. */
function clearSpot(lv, { box: b, corner }, w, h, usual = false) {
  const key = `${Math.round(w)}|${h}|${b.x},${b.y},${b.w},${b.h}|${corner}|${usual}`;
  let cache = spots.get(lv);
  if (!cache) spots.set(lv, (cache = new Map()));
  if (cache.has(key)) return cache.get(key);
  const right = corner[1] === 'r';
  const bottom = b.y + b.h - 5;
  const top = b.y + h + 4;
  const home = { x: right ? b.x + b.w - 6 : b.x + 4, y: corner[0] === 't' ? top : bottom };
  let pick = home;
  if (!usual) {
    const rows = corner[0] === 't' ? [top, bottom] : [bottom, top];
    for (let y = bottom - 2 * h; y > b.y + 2 * h; y -= h) rows.push(y);
    const walls = obstacles(lv);
    const letters = (lv.plates || []).map((p) => ({ x: p.x + p.w / 2 - 12, y: p.y - 24, w: 24, h: 24 }));
    const meets = (a, r) => a.x < r.x + r.w && a.x + a.w > r.x && a.y < r.y + r.h && a.y + a.h > r.y;
    const places = rows.flatMap((y) => Array.from({ length: Math.max(0, Math.floor((b.w - w - 10) / 10) + 1) }, (_, i) => ({ x: right ? home.x - 10 * i : home.x + 10 * i, y })));
    const box = ({ x, y }) => ({ x: right ? x - w : x, y: y - h, w, h: h + 2 });
    const wallFree = (s) => !walls.some((wl) => crosses(wl, box(s)));
    pick = places.find((s) => wallFree(s) && !letters.some((a) => meets(a, box(s)))) ?? places.find(wallFree) ?? home;
  }
  cache.set(key, pick);
  return pick;
}

const gateLabel = (gt) => (gt.opensWhen.length ? `gate: ${gt.opensWhen.join('+')}` : 'gate: open') + (gt.delay ? ` · ${delayText(gt.delay)} delay` : '');

/** The gate's ends ordered from the one nearest its plate, where a press enters the delay line. */
function delayEnds(lv, gt) {
  const [ax, ay, bx, by] = gt.wall;
  const p = (lv.plates || []).find((pl) => gt.opensWhen.includes(pl.id));
  if (!p) return [ax, ay, bx, by];
  const d = (x, y) => Math.hypot(x - p.x - p.w / 2, y - p.y - p.h / 2);
  return d(ax, ay) <= d(bx, by) ? [ax, ay, bx, by] : [bx, by, ax, ay];
}

/** Whether all the gate's plates were down j ticks before tick `now`. */
function delayHeld(gt, now) {
  return (j) => now - j >= 0 && gt.opensWhen.every((id) => state.rec.platesDown[now - j].includes(id));
}

/**
 * Horizontal gates are labelled above their middle, vertical ones beside their top end: on the left,
 * unless a wall meets that end from the left.
 */
/** Where a gate's label goes: its usual spot beside the gate, or the first of a few others round it that no wall crosses. */
function gateLabelAt(lv, gt) {
  const [ax, ay, bx, by] = gt.wall;
  const w = gateLabel(gt).length * 5.5;
  const across = Math.abs(bx - ax) >= Math.abs(by - ay);
  const [tx, ty] = ay < by ? [ax, ay] : [bx, by];
  const [lox, hix, loy, hiy] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
  const fromLeft = !across && lv.walls.some((wl) => [[wl[0], wl[1], wl[2]], [wl[2], wl[3], wl[0]]].some(([x, y, other]) => Math.abs(x - tx) < 5 && Math.abs(y - ty) < 5 && other < tx - 10));
  const above = { x: (ax + bx) / 2, y: loy - 8, align: 'center' };
  const below = { x: (ax + bx) / 2, y: hiy + 16, align: 'center' };
  const right = { x: hix + 8, y: (ay + by) / 2 + 4, align: 'left' };
  const left = { x: lox - 8, y: (ay + by) / 2 + 4, align: 'right' };
  const inside = fromLeft ? { x: tx + 8, y: ty + 12, align: 'left' } : { x: tx - 6, y: ty + 12, align: 'right' };
  const outside = fromLeft ? { x: tx - 6, y: ty + 12, align: 'right' } : { x: tx + 8, y: ty + 12, align: 'left' };
  const tries = across ? [above, below, right, left] : [inside, outside, above, below];
  const walls = obstacles(lv).filter((wl) => wl !== gt.wall);
  const box = (s) => ({ x: { center: s.x - w / 2, right: s.x - w, left: s.x }[s.align], y: s.y - 10, w, h: 12 });
  const fits = (s) => { const r = box(s); return r.x > 2 && r.x + r.w < W - 2 && r.y > 2 && r.y + r.h < H - 2 && !walls.some((wl) => crosses(wl, r, 1)); };
  return tries.find(fits) || tries[0];
}

/** The tick ghost `k` was muted in the run on screen, or -1. */
function mutedAt(k) {
  return state.rec?.mutedAt?.[k] ?? -1;
}

/** A part as it stands at tick t (null while building): a seesaw's tilt, and whether a bumper just kicked. */
function drawPart(c, p, color, t, look = {}) {
  const type = PART_TYPES[p.type];
  const angle = type.seesaw ? seesawAngle(p.id, p.angle, t) : null;
  const lit = !!type.kick && t != null && !!state.rec?.events.some((e) => e.kind === 'bump' && e.x === p.x && e.y === p.y && e.t <= t && t - e.t < 10);
  theme.draw[p.type](c, p, color, { ...look, angle, lit });
}

/** An undone ghost rewinds: it runs back along its path as the trail retracts, over half a second. */
function drawRewind(c) {
  const fx = state.rewindFx;
  if (!fx || calm.matches) return;
  const p = (performance.now() - fx.start) / 500;
  if (p >= 1) return (state.rewindFx = null);
  const t = Math.round((1 - p * p) * (fx.rec.ticks - 1));
  const color = theme.colors.takes[fx.i];
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 12;
  theme.draw.trail(c, fx.rec, t + 1, color, 1 - p * 0.5, false, 3);
  c.restore();
  const [x, y] = recPos(fx.rec, t);
  c.globalAlpha = 1 - p;
  theme.draw.marble(c, x, y, color, 'armed', spinAt(fx.rec, t), fx.i + 1);
  c.globalAlpha = 1;
}

/** A kept take is "printed": its path sweeps in its colour, then fades, over about a second. */
function keepSweep() {
  const fx = state.keepFx;
  if (!fx || calm.matches) return null;
  const ms = performance.now() - fx.start;
  if (ms > 1100) return (state.keepFx = null);
  return { i: fx.i, p: Math.min(1, ms / 650), fade: ms < 650 ? 1 : 1 - (ms - 650) / 450 };
}

function spinAt(rec, t) {
  if (!rec.spin) {
    rec.spin = new Float32Array(rec.ticks);
    for (let i = 1; i < rec.ticks; i++) {
      const dx = rec.frames[i * 2] - rec.frames[i * 2 - 2];
      rec.spin[i] = rec.spin[i - 1] + (jumped(rec, i) ? 0 : dx / R);
    }
  }
  return rec.spin[Math.min(t, rec.ticks - 1)];
}

function recPos(rec, t) {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
}

const ARROW_GAP = 70;
const arrowSpots = new WeakMap();

/** Points every ARROW_GAP px along a trail, with the heading there, skipping portal jumps and the first and last stretch where the marble sits. */
function trailArrowSpots(v) {
  let spots = arrowSpots.get(v);
  if (spots) return spots;
  spots = [];
  let run = ARROW_GAP / 2;
  const n = v.ticks;
  for (let i = 1; i < n; i++) {
    if (jumped(v, i)) continue;
    const [x0, y0] = recPos(v, i - 1);
    const [x1, y1] = recPos(v, i);
    run += Math.hypot(x1 - x0, y1 - y0);
    if (run < ARROW_GAP) continue;
    const [ax, ay] = recPos(v, Math.max(0, i - 3));
    const [bx, by] = recPos(v, Math.min(n - 1, i + 3));
    if (Math.hypot(bx - ax, by - ay) < 2) continue;
    run = 0;
    spots.push({ x: x1, y: y1, angle: Math.atan2(by - ay, bx - ax) });
  }
  const [sx, sy] = recPos(v, 0);
  const [ex, ey] = recPos(v, n - 1);
  spots = spots.filter((p) => Math.hypot(p.x - sx, p.y - sy) > 24 && Math.hypot(p.x - ex, p.y - ey) > 24);
  arrowSpots.set(v, spots);
  return spots;
}

function trailArrows(c, v, color, alpha) {
  for (const p of trailArrowSpots(v)) {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.angle);
    theme.draw.trailArrow(c, color, alpha);
    c.restore();
  }
}

/** Where a kept ghost is shown between runs: where its take ended, which is where a reversed ghost starts. */
const restTick = (take) => (take.view.reversed ? 0 : take.view.ticks);
const reversedTake = (k) => !!state.level.reverse?.includes(k);
const paceOf = (k) => speedOf(state.level, k);
const PACE = { 2: 'at double time', 0.5: 'at half time' };
const paced = (k) => (PACE[paceOf(k)] ? ` ${PACE[paceOf(k)]}` : '');
/** How many ticks a reversed ghost has been home in the spout at tick t, or -1 while it is still out. */
const homeFor = (take, t) => (take.view.reversed && t >= take.view.ticks ? t - take.view.ticks : -1);
const HOME_FADE = 24;

/** The ◀◀ beside a reversed ghost and the 2× or ½× beside a retimed one, kept at least ~11 CSS px tall however small the board is shown. */
/** Returns the box the badges cover, so the ghost's tag can keep off them. */
function ghostMarks(c, x, y, view, color, alpha = 1) {
  if (!view.reversed && !view.speed) return null;
  const k = Math.max(1, 11 / (9 * ((canvas.clientWidth || W) / W)));
  const top = y - R + 1 + 3 * (k - 1);
  let by = top;
  let left = x;
  c.globalAlpha = alpha;
  if (view.reversed) {
    theme.draw.reverseBadge(c, x - R - 3 - 6 * k, by, color, k);
    left = Math.min(left, x - R - 3 - 11.8 * k);
    by += 10 * k;
  }
  if (view.speed) {
    theme.draw.speedBadge(c, x - R - 3 - 7.6 * k, by, color, k, view.speed);
    left = Math.min(left, x - R - 3 - 15.2 * k);
  } else by -= 10 * k;
  c.globalAlpha = 1;
  return { x: left, y: top - 4.5 * k, w: x - R - left, h: by - top + 9 * k };
}

const placedLabels = [];
const lastSpot = new Map();
/** A ghost's name tag: beside it, or the first of a few spots round it that's clear of walls and other labels, keeping last frame's spot while that stays clear. */
function label(c, x, y, text, color, avoid = null) {
  theme.draw.ghostLabel(c, x, y, text, color, (w) => {
    const walls = [...obstacles(state.level), ...seesawWalls];
    const onBadges = (lx, ly) => avoid && lx < avoid.x + avoid.w && lx + w > avoid.x && ly - 10 < avoid.y + avoid.h && ly + 2 > avoid.y;
    const taken = (lx, ly) => onBadges(lx, ly) || placedLabels.some((r) => lx < r.x + r.w && lx + w > r.x && Math.abs(ly - r.y) < 12);
    const spotOf = ([dx, dy]) => [dx < 0 ? x + dx - w : x + dx, y + dy];
    const onBoard = ([lx, ly]) => lx > 2 && lx + w < W - 2 && ly > 12 && ly < H - 2;
    const hits = ([lx, ly]) => walls.filter((wl) => crosses(wl, { x: lx, y: ly - 10, w, h: 12 }, 1)).length + (taken(lx, ly) ? 2 : 0);
    const tries = [[13, -10], [-13, -10], [13, -30], [-13, -30], [13, 22], [-13, 22], [13, 38], [-13, 38], [13, -46], [-13, -46], [26, -10], [-26, -10], [40, -10], [-40, -10], [26, 22], [-26, 22], [40, 22], [-40, 22]];
    const kept = lastSpot.get(text);
    const clear = (d) => onBoard(spotOf(d)) && !hits(spotOf(d));
    let spot = [kept, ...tries].find((d) => d && clear(d));
    if (!spot) {
      const ranked = tries.filter((d) => onBoard(spotOf(d))).map((d, i) => ({ d, cost: hits(spotOf(d)) * 100 + i }));
      spot = ranked.sort((a, b) => a.cost - b.cost)[0]?.d;
    }
    const at = spot ? spotOf(spot) : [x + 13, y - 10];
    if (spot) lastSpot.set(text, spot);
    placedLabels.push({ x: at[0], y: at[1], w });
    return at;
  });
}

function draw() {
  const [sx, sy] = shakeOffset();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(sx, sy);
  const k = state.encore ? state.encore.zoom : 0;
  if (k) {
    const e = state.encore;
    const [lx, ly] = recPos(state.rec, state.tick);
    const cx = (e.x + lx) / 2;
    const cy = (e.y + ly) / 2;
    const fit = Math.min(1.8, W / (Math.abs(e.x - lx) + 260), H / (Math.abs(e.y - ly) + 220));
    e.z = e.z ? e.z + (Math.max(1, fit) - e.z) * 0.08 : Math.max(1, fit);
    const z = 1 + (e.z - 1) * k;
    const fx = Math.max(W / 2 / z, Math.min(W - W / 2 / z, cx));
    const fy = Math.max(H / 2 / z, Math.min(H - H / 2 / z, cy));
    if (e.fx == null) {
      e.fx = fx;
      e.fy = fy;
    }
    e.fx += (fx - e.fx) * 0.1;
    e.fy += (fy - e.fy) * 0.1;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-(W / 2 + (e.fx - W / 2) * k), -(H / 2 + (e.fy - H / 2) * k));
  }
  drawScene();
  drawFx(ctx, W, H);
  ctx.restore();
  const bar = state.encore && calm.matches ? 1 : k;
  if (bar) {
    ctx.fillStyle = theme.colors.encoreBar;
    ctx.fillRect(0, 0, W, 34 * bar);
    ctx.fillRect(0, H - 34 * bar, W, 34 * bar);
    ctx.globalAlpha = bar;
    theme.draw.labels(ctx, [{ text: '🎬 ENCORE  ·  ¼ speed  ·  click to skip', x: 16, y: 22, color: theme.colors.encoreText, font: '700 13px system-ui' }]);
    ctx.globalAlpha = 1;
  }
}

/** A toggle plate's latch grows on a small board so it stays legible. */
const latchScale = () => Math.min(1.6, Math.max(1, (0.75 * W) / (canvas.clientWidth || W)));

/** Marks where the board's own labels sit, so ghost labels step around them. */
function reserveLabels(lv) {
  placedLabels.length = 0;
  const add = (x, y, w) => placedLabels.push({ x, y, w });
  for (const p of lv.plates || []) {
    add(p.x + p.w / 2 - 6, p.y - 4, p.toggle ? 28 : 14);
    if (!p.toggle) continue;
    const [cx, cy] = latchAt(p);
    const w = 30 * latchScale();
    add(cx - w / 2, cy, w);
  }
  for (const m of lv.mutes || []) {
    add(m.x + m.w / 2 - 24, m.y + 42, 48);
    add(m.x + m.w / 2 - 20, m.y + 16 * Math.min(1.2, Math.min(m.w, m.h) / 40) + 8, 40);
  }
  for (const gt of lv.gates || []) {
    const { x, y, align } = gateLabelAt(lv, gt);
    const w = gateLabel(gt).length * 5.5;
    add({ center: x - w / 2, right: x - w, left: x }[align], y, w);
  }
  for (const { wall: [ax, ay, bx, by] } of lv.tallies || []) {
    const from = Math.min(Math.min(ax, bx) - 20, (ax + bx) / 2 - 48);
    add(from, Math.min(ay, by) - 6, Math.max(Math.min(ax, bx) + 64, (ax + bx) / 2 + 48) - from);
  }
  const fitted = (fit, text) => {
    const w = theme.draw.labelWidth(ctx, { text: fit.longest(text), font: '600 10px system-ui' });
    const s = clearSpot(lv, fit, w, 10);
    add(fit.corner[1] === 'r' ? s.x - w : s.x, s.y, w);
  };
  for (const z of lv.noBuild || []) fitted(zoneFit(z), 'NO PARTS HERE');
  for (const f of lv.fans || []) fitted(fanFit(f), f.when?.length ? `fan: ${f.when.join('+')}` : 'fan');
  add(lv.goal.x + 4, lv.goal.y + 13, 34);
  for (const [ax, ay, bx, by] of lv.scaffold || []) if (Math.abs(by - ay) < Math.abs(bx - ax)) add((ax + bx) / 2 - 45, (ay + by) / 2 - 10, 90);
}

/** Lights the board: a pool round each marble in its take colour, and the goal beacon by how near the live marble is. */
function lightScene(c, t) {
  const lights = [];
  const add = (x, y, color, a, r) => lights.push({ x, y, color, a, r });
  const lv = state.level;
  if (t == null) {
    state.committed.forEach((take, i) => {
      if (state.peek == null || homeFor(take, state.peek) < 0) add(...recPos(take.view, state.peek ?? restTick(take)), theme.colors.takes[i], 0.12, 90);
    });
    add(lv.spout.x, lv.spout.y, theme.colors.liveLight, 0.14, 110);
    theme.draw.atmosphere(c, lv, lights, 0);
    return;
  }
  state.committed.forEach((take, i) => {
    const mt = mutedAt(i);
    if ((mt >= 0 && t >= mt) || homeFor(take, t) >= 0) return;
    const armed = state.rec.armedAt[i] >= 0 && t >= state.rec.armedAt[i];
    add(...recPos(take.view, t), theme.colors.takes[i], armed ? 0.26 : 0.08, 100);
  });
  const [x, y] = recPos(state.rec, t);
  add(x, y, theme.colors.liveLight, 0.3, 130);
  const reached = state.rec.success && t >= state.rec.successTick;
  theme.draw.atmosphere(c, lv, lights, reached ? 1 : goalNear(lv.goal, x, y));
}

function drawScene() {
  reserveLabels(state.level);
  const lv = state.level;
  const t = state.mode === 'build' ? null : state.tick;
  drawBase(ctx, t);
  lightScene(ctx, t);
  const k = takeIndex();

  state.committed.forEach((take, i) => {
    for (const p of take.parts) {
      drawPart(ctx, p, theme.colors.takes[i], t, { locked: true });
      theme.draw.takeBadge(ctx, p.x, p.y, i);
    }
  });

  if (state.mode === 'build') {
    const peek = state.peek;
    const sweep = keepSweep();
    state.committed.forEach((take, i) => {
      const v = take.view;
      theme.draw.trail(ctx, v, v.ticks, theme.colors.takes[i], 0.6, true);
      if (v.reversed) trailArrows(ctx, v, theme.colors.takes[i], 0.6);
      let at = peek ?? restTick(take);
      let src = v;
      if (sweep?.i === i && peek == null) {
        src = take.rec;
        at = Math.round(sweep.p * (src.ticks - 1));
        ctx.save();
        ctx.shadowColor = theme.colors.takes[i];
        ctx.shadowBlur = 14;
        theme.draw.trail(ctx, src, at + 1, theme.colors.takes[i], sweep.fade, false, 4);
        ctx.restore();
      }
      const home = peek == null ? -1 : homeFor(take, peek);
      if (home >= HOME_FADE) return;
      const [x, y] = recPos(src, at);
      const fade = home < 0 ? 1 : 1 - home / HOME_FADE;
      if (peek != null && home < 0) theme.draw.afterimages(ctx, v, peek, theme.colors.takes[i]);
      ctx.globalAlpha = fade;
      theme.draw.marble(ctx, x, y, theme.colors.takes[i], 'armed', peek == null ? 0 : spinAt(v, peek), i + 1);
      ctx.globalAlpha = 1;
      const badges = ghostMarks(ctx, x, y, v, theme.colors.takes[i], fade);
      if (home < 0) label(ctx, x, y, `ghost ${i + 1}`, theme.colors.takes[i], badges);
    });
    drawRewind(ctx);
    if (peek != null && state.lastRec) {
      const [x, y] = recPos(state.lastRec, peek);
      theme.draw.marble(ctx, x, y, theme.colors.live, 'unarmed');
      label(ctx, x, y, 'last run', theme.colors.lastRun);
    }
  }

  for (const p of state.current) {
    const held = state.held?.part === p;
    drawPart(ctx, p, theme.colors.takes[k], t, { held, hover: state.hover === p || state.selected === p, invalid: held && !placeable(p) });
  }

  if (state.mode === 'build' && state.hint?.take === takeIndex()) drawHint(ctx);

  if (coachStep() === 'place' && !state.held) {
    const p = state.level.solution[0][0];
    const sg = partSegment(p);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 250);
    ctx.setLineDash([6, 6]);
    line(ctx, sg.ax, sg.ay, sg.bx, sg.by, PLANK_H * 2 + 2, rgba(theme.colors.takes[0], 0.25 + 0.35 * pulse));
    ctx.setLineDash([]);
    theme.draw.labels(ctx, [{ text: 'drag a plank here ↓', x: sg.ax - 10, y: Math.min(sg.ay, sg.by) - 14, color: theme.colors.takes[0], font: '600 13px system-ui' }]);
  }

  if (state.mode === 'build' && state.lockedHover) {
    const { part, take } = state.lockedHover;
    theme.draw.labels(ctx, [{ text: `🔒 locked (take ${take + 1})`, x: part.x + 10, y: part.y - 14, color: theme.colors.takes[take], font: '600 12px system-ui' }]);
  }

  if (state.mode === 'build') {
    if (state.lastRec) theme.draw.trail(ctx, state.lastRec, state.lastRec.ticks, theme.colors.live, 0.3, true);
    theme.draw.marble(ctx, lv.spout.x, lv.spout.y, theme.colors.live, 'live');
    return;
  }

  const rec = state.rec;
  state.committed.forEach((take, i) => {
    const mt = mutedAt(i);
    const muted = mt >= 0 && t >= mt;
    const v = take.view;
    theme.draw.trail(ctx, v, muted ? mt : t, theme.colors.takes[i], 0.35);
    const [x, y] = recPos(v, t);
    const armed = rec.armedAt[i] >= 0 && t >= rec.armedAt[i];
    if (muted) {
      drawMutedGhost(ctx, x, y, i, t - mt, spinAt(v, t));
      return;
    }
    const home = homeFor(take, t);
    if (home >= HOME_FADE) return;
    if (home >= 0) {
      ctx.globalAlpha = 1 - home / HOME_FADE;
      theme.draw.marble(ctx, x, y, theme.colors.takes[i], 'unarmed', spinAt(v, t), i + 1);
      ctx.globalAlpha = 1;
      return;
    }
    if (armed) theme.draw.afterimages(ctx, v, t, theme.colors.takes[i]);
    theme.draw.marble(ctx, x, y, theme.colors.takes[i], armed ? 'armed' : 'unarmed', spinAt(v, t), i + 1);
    const badges = ghostMarks(ctx, x, y, v, theme.colors.takes[i]);
    if (armed) label(ctx, x, y, `ghost ${i + 1}`, theme.colors.takes[i], badges);
  });
  theme.draw.trail(ctx, rec, t, theme.colors.live, 0.35);
  theme.draw.comet(ctx, rec, t, { avoid: [state.level.goal, ...placedLabels.map((r) => ({ x: r.x, y: r.y - 10, w: r.w, h: 12 }))] });
  const [x, y] = recPos(rec, t);
  theme.draw.marble(ctx, x, y, theme.colors.live, 'live', spinAt(rec, t));
}

const mid = ([ax, ay, bx, by]) => [(ax + bx) / 2, (ay + by) / 2];
const TIPS = [
  ['scaffold', (lv) => [...mid(lv.scaffold[0]), 'Scaffolding stands in take 1 only. Later takes fall through it, but ghost 1 still rolls along it.']],
  ['fans', (lv) => [lv.fans[0].x + lv.fans[0].w / 2, lv.fans[0].y + lv.fans[0].h / 2, lv.fans[0].when?.length ? `Moving air pushes marbles. This fan only blows while plate ${lv.fans[0].when.join(' + ')} is pressed.` : 'Moving air pushes marbles along.']],
  ['portals', (lv) => [lv.portals[0].a[0], lv.portals[0].a[1], 'Roll into a ring and you come out of its partner at the same speed. Ghosts use them too.']],
  ['tallies', (lv) => [...mid(lv.tallies[0].wall), `Glass breaks once ${lv.tallies[0].need} different marbles have touched it. Each ghost counts as one.`]],
  ['belts', (lv) => [...mid(lv.belts[0].wall), 'A belt carries whatever lands on it along its chevrons. Ghosts ride it too.']],
  ['seesaws', (lv) => [lv.seesaws[0].x, lv.seesaws[0].y, 'Land on one end of a seesaw and the other end flings up. A ghost landing on it slams it just as hard.']],
  ['mutes', (lv) => [lv.mutes[0].x + lv.mutes[0].w / 2, lv.mutes[0].y, `MUTE ${lv.mutes[0].take + 1}: when you or a later ghost roll over it, ghost ${lv.mutes[0].take + 1} vanishes for the rest of the run.`]],
  ['delay', (lv) => delayTip(lv.gates.find((g) => g.delay)), (lv) => (lv.gates || []).some((g) => g.delay)],
  ['reverse', (lv) => [lv.spout.x, lv.spout.y, reverseTip(lv.reverse[0])]],
  ['speed', (lv) => [lv.spout.x, lv.spout.y, speedTip(lv)], (lv) => Object.keys(lv.speed || {}).some((k) => speedOf(lv, Number(k)) !== 1)],
  ['toggle', (lv) => toggleTip(lv, lv.plates.find((p) => p.toggle)), (lv) => (lv.plates || []).some((p) => p.toggle)],
  ['plates', (lv) => { const p = lv.plates.find((q) => !q.toggle); return [p.x + p.w / 2, p.y, plateTip(lv, p.id)]; }, (lv) => (lv.plates || []).some((p) => !p.toggle)],
];

function toggleTip(lv, p) {
  const drives = [(lv.gates || []).some((g) => g.opensWhen.includes(p.id)) && 'its gate', (lv.fans || []).some((f) => f.when?.includes(p.id)) && 'its fan'].filter(Boolean);
  return [p.x + p.w / 2, p.y, `⇄ Plate ${p.id} is a switch: every marble that arrives on it flips it on or off, ghosts too, and ${drives.length ? drives.join(' and ') : 'anything it drives'} follows. Count the arrivals: a second one shuts it again.`];
}

function delayTip(g) {
  const d = delayText(g.delay);
  const plate = g.opensWhen.length ? `plate ${g.opensWhen.join(' + ')}` : 'its plate';
  return [...mid(g.wall), `This gate hears ${plate} ${d} late: it opens and shuts ${d} after the plate does. Watch each press travel along it.`];
}

function reverseTip(k) {
  const g = `ghost ${k + 1}`;
  return `◀◀ On this board ${g} plays backwards. It starts where take ${k + 1} ended and rolls home to the spout, so a take that ends on a plate holds it from the very start of the next.`;
}

function speedTip(lv) {
  const k = Object.keys(lv.speed).map(Number).find((i) => speedOf(lv, i) !== 1);
  return speedOf(lv, k) === 2
    ? `2× On this board ghost ${k + 1} plays at double time: it replays take ${k + 1} twice as fast, so it gets everywhere in half the time and hits twice as hard.`
    : `½× On this board ghost ${k + 1} plays at half time: it replays take ${k + 1} at half speed, so it gets everywhere twice as late, hits half as hard and holds a plate twice as long.`;
}

function untouched(lv) {
  const misses = [(lv.gates || []).some((g) => g.opensWhen.length) && 'open a gate', (lv.fans || []).some((f) => f.when?.length) && 'run a fan'].filter(Boolean);
  return misses.length ? `, so as a ghost it won't ${misses.join(' or ')}` : '';
}

function plateTip(lv, id) {
  const drives = [(lv.gates || []).some((g) => g.opensWhen.includes(id)) && 'a gate stays open', (lv.fans || []).some((f) => f.when?.includes(id)) && 'a fan blows'].filter(Boolean);
  return `Plate ${id}: while a marble or a ghost sits on it, ${drives.length ? drives.join(' and ') : 'it counts as pressed'}.`;
}

const hasPiece = (lv, [key, , has]) => (has ? has(lv) : lv[key]?.length);
const PIECE_NAMES = { scaffold: 'scaffolding', fans: 'fan', portals: 'portals', tallies: 'glass', belts: 'belt', seesaws: 'fixed seesaw', mutes: 'mute pad', delay: 'delay gate', reverse: 'reverse take', speed: 'varispeed take', toggle: 'toggle plate', plates: 'plate + gate' };

/** The pieces each built-in board is the first to use, for the picker's "new" badges. */
const NEW_PIECES = LEVELS.map((lv, i) => {
  if (!i) return [];
  const before = LEVELS.slice(0, i);
  const pieces = TIPS.filter((t) => hasPiece(lv, t) && !before.some((o) => hasPiece(o, t))).map(([key]) => PIECE_NAMES[key]);
  const parts = Object.keys(lv.tray).filter((type) => !before.some((o) => o.tray[type])).map((type) => PART_TYPES[type].label.toLowerCase());
  return [...pieces, ...parts];
});

function pickTip(lv) {
  const entry = TIPS.find((t) => hasPiece(lv, t) && !state.tipsSeen.includes(t[0]));
  if (!entry) return null;
  const [x, y, text] = entry[1](lv);
  return { key: entry[0], x, y, text };
}

function dismissTip() {
  if (!state.tip) return;
  syncProgress();
  state.tipsSeen.push(state.tip.key);
  save('overdub.tips', state.tipsSeen);
  state.tip = null;
  $('tip').hidden = true;
}

function placeTip() {
  const el = $('tip');
  const t = state.tip;
  const show = !!t && state.mode === 'build' && !state.demo && !state.attract && !state.held && !editor.active && $('card').hidden;
  el.hidden = !show;
  if (!show) return;
  if (el.dataset.text !== t.text) {
    el.dataset.text = t.text;
    $('tip-text').textContent = t.text;
  }
  const r = canvas.getBoundingClientRect();
  const stage = $('stage').getBoundingClientRect();
  const below = t.y < 150;
  el.classList.toggle('below', below);
  const half = Math.min(el.offsetWidth / 2, r.width / 2);
  const px = (t.x / W) * r.width;
  const cx = Math.max(half, Math.min(r.width - half, px));
  el.style.left = `${r.left - stage.left + cx}px`;
  el.style.top = `${r.top - stage.top + ((t.y + (below ? 16 : -16)) / H) * r.height}px`;
  el.style.setProperty('--arrow', `${px - cx}px`);
}
$('tip-ok').onclick = dismissTip;

/** A muted ghost fades to a faint dashed outline that keeps replaying but touches nothing. */
function drawMutedGhost(c, x, y, i, since, spin = 0) {
  theme.draw.mutedMarble(c, x, y, theme.colors.takes[i], Math.min(1, since / 24), spin, i + 1);
  if (since < 90) label(c, x, y, `ghost ${i + 1} muted`, theme.colors.takes[i]);
}

function placeHandles() {
  const el = $('handles');
  const p = state.selected;
  const show = p && state.mode === 'build' && !state.held && !state.demo && state.current.includes(p);
  el.hidden = !show;
  if (!show) return;
  $('h-flip').hidden = !PART_TYPES[p.type].seesaw && !PART_TYPES[p.type].belt;
  $('h-left').hidden = $('h-right').hidden = !!PART_TYPES[p.type].kick;
  const r = canvas.getBoundingClientRect();
  const stage = $('stage').getBoundingClientRect();
  const s = partSegment(p);
  const top = Math.min(s.ay, s.by, p.y) - 26;
  const half = el.offsetWidth / 2;
  const x = r.left - stage.left + Math.max(half, Math.min(r.width - half, (p.x / W) * r.width));
  const y = r.top - stage.top + (Math.max(top, 30) / H) * r.height;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

function editSelected(fn) {
  return (e) => {
    e.stopPropagation();
    if (state.selected && state.mode === 'build' && !state.demo) fn(state.selected);
  };
}
/** Touch acts on lift-off: a tap straight after a drag can lose its click. */
function onHandle(id, fn) {
  const el = $(id);
  const act = editSelected(fn);
  let tapped = 0;
  el.onpointerup = (e) => {
    if (e.pointerType === 'mouse') return;
    tapped = e.timeStamp;
    act(e);
  };
  el.onclick = (e) => (e.timeStamp - tapped < 800 ? e.stopPropagation() : act(e));
}
onHandle('h-left', (p) => rotate(p, -1));
onHandle('h-right', (p) => rotate(p, 1));
onHandle('h-flip', (p) => {
  const before = p.angle;
  p.angle = (p.angle + 180) % 360;
  if (!placeable(p)) p.angle = before;
});
onHandle('h-delete', (p) => removePart(p));

let lastFrame = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  stepFx(Math.min(0.05, (now - lastFrame) / 1000));
  lastFrame = now;
  if (editor.active) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    editor.draw(ctx);
    return;
  }
  if (state.attract) stepAttract(now);
  if (state.encore) stepEncore(now);
  else if (state.mode === 'run' && !state.paused) {
    const steps = state.fast ? TICKS_PER_FRAME * 4 : TICKS_PER_FRAME;
    for (let s = 0; s < steps && state.tick < state.rec.ticks; s++) {
      playEvents(state.tick);
      state.tick++;
    }
    if (state.tick >= state.rec.ticks) finishRun();
  } else if (state.peekPlaying) {
    state.peek = Math.min(planSpan() - 1, state.peek + TICKS_PER_FRAME);
    if (state.peek >= planSpan() - 1) state.peekPlaying = false;
  }
  trackParts();
  draw();
  placeHandles();
  placeTip();
  syncTimeline();
  drawLooper();
}

/** The loop pedal: a ring per take around a sweeping playhead; a ghost's ring lights while it's solid. */
function drawLooper() {
  const c = $('looper').getContext('2d');
  const S = 120;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, S, S);
  if (!state.level) return;
  const plan = planning();
  const rec = plan ? null : state.rec;
  theme.draw.looper(c, S, {
    n: state.level.takes,
    k: takeIndex(),
    rec,
    span: plan ? planSpan() : rec?.ticks || 0,
    t: plan ? state.peek ?? 0 : rec ? state.tick : 0,
    running: state.mode === 'run',
    mutedAt,
    reversed: reversedTake,
    speed: paceOf,
  });
}

// ---------- audio ----------

const audio = Object.assign(
  createAudio({
    kit: () => theme.sound,
    level: () => state.levelIndex,
    live: () => takeIndex(),
    silent: () => audio.muted || state.attract,
  }),
  {
    muted: load('overdub.muted', 0, (v) => v === 0 || v === 1) === 1,
    setMuted(m) {
      this.muted = m;
      save('overdub.muted', m ? 1 : 0);
      $('mute').textContent = m ? '🔇' : '🔊';
      if (m) this.bedStop(0.2);
      else if (state.mode === 'run' && !state.paused) this.bedSync(state.tick);
    },
    /** Rebuilds the bed for a run resumed at tick t: the drone plus every ghost armed and unmuted by then. */
    bedSync(t) {
      if (state.encore || !state.rec) return;
      this.bedStart();
      state.committed.forEach((_, i) => {
        const at = state.rec.armedAt[i];
        if (at >= 0 && at <= t && !(mutedAt(i) >= 0 && t > mutedAt(i))) this.bedArm(i);
      });
    },
  },
);
$('mute').onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
};
audio.setMuted(audio.muted);
gateHaptics(() => !audio.muted && !state.attract && !state.encore && !state.paused && document.visibilityState === 'visible');
window.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => (document.hidden ? audio.ctx?.suspend() : audio.ctx?.resume()));

const fxCooldown = new Map();
function fxReady(key, t, gap = 12) {
  const last = fxCooldown.get(key);
  if (last != null && t >= last && t - last < gap) return false;
  fxCooldown.set(key, t);
  return true;
}

let fxLastT = -1;
const STRUNG = new Set(['plank', 'long', 'seesaw', 'trampoline']);

/** The parts a marble from take `who` can strike at tick t, placed as they stood in `rec`. */
function strings(who, rec, t) {
  const out = [];
  const add = (p, id) => {
    const type = p.type || 'seesaw';
    if (!STRUNG.has(type)) return;
    if (type !== 'seesaw') return out.push({ key: p, type, seg: partSegment(p) });
    const [left, right] = seesawArms(p);
    const s = rec.seesaws.find((x) => x.id === id);
    const a = s ? s.angles[Math.min(t, s.angles.length - 1)] : (p.angle * Math.PI) / 180;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    out.push({ key: p, type, pivot: left / (left + right), seg: { ax: p.x - cs * left, ay: p.y - sn * left, bx: p.x + cs * right, by: p.y + sn * right } });
  };
  state.committed.forEach((take, i) => i <= who && take.parts.forEach((p) => add(p, p.id)));
  if (who >= state.committed.length) state.current.forEach((p) => add(p, p.id));
  (state.level.seesaws || []).forEach((p, i) => add(p, `L${i}`));
  return out;
}

/** The x of a gate that opened or shut, or a plate that went down, at tick t. */
function movedAt(t) {
  const { gateOpen, platesDown } = state.rec;
  if (t < 1 || t >= gateOpen.length) return null;
  const gates = state.level.gates || [];
  const flipped = gates.findIndex((_, i) => (gateOpen[t] ^ gateOpen[t - 1]) & (1 << i));
  if (flipped >= 0) {
    const [ax, , bx] = gates[flipped].wall;
    return (ax + bx) / 2;
  }
  const plate = (state.level.plates || []).find((p) => platesDown[t].includes(p.id) && !platesDown[t - 1].includes(p.id));
  return plate ? plate.x + plate.w / 2 : null;
}

function playEvents(t) {
  if (t < fxLastT) {
    fxCooldown.clear();
    clearRings();
  }
  fxLastT = t;
  const emit = (ev, gain, color = theme.colors.live, src = 'live') => {
    if (!fxReady(`${src}:${ev.kind}:${ev.echo ?? ""}`, t)) return;
    if (state.attract) pulseTitle(ev.x, src === 'live' ? theme.colors.takes[takeIndex()] : color);
    const voice = src === 'live' ? takeIndex() : src;
    const pluck = (who, rec, types) => {
      const cand = struck(ev.x, ev.y, strings(who, rec, ev.t).filter((s) => types.includes(s.type)));
      if (!cand) return 0;
      strike(cand, ev.x, ev.y, ev.v, theme.colors.takes[who]);
      return stringLength(cand, ev.x, ev.y);
    };
    const ownRec = src === 'live' ? state.rec : state.committed[src].view;
    const swell = !!ownRec.reversed;
    const speed = ownRec.speed || 1;
    const echoSpeed = ev.echo >= 0 ? state.committed[ev.echo]?.view.speed || 1 : 1;
    if (ev.kind === 'hit') {
      audio.note(ev.x, ev.v, { gain, voice, swell, speed, len: pluck(voice, ownRec, ['plank', 'long', 'seesaw']) });
      sparks(ev.x, ev.y, color, Math.min(14, 3 + ev.v / 60), Math.min(260, 60 + ev.v * 0.25));
    } else if (ev.kind === 'echo-hit') {
      audio.note(ev.x, 900, { bright: true, gain, voice: ev.echo, speed: echoSpeed });
      const c = theme.colors.takes[ev.echo];
      sparks(ev.x, ev.y, c, 18, 300);
      ring(ev.x, ev.y, c, 50);
      kick(Math.min(9, 3 + ev.v / 150), c, 0.5);
    } else if (ev.kind === 'ghost-seesaw') {
      audio.note(ev.x, 1200, { octave: -1, gain, voice: ev.echo, speed: echoSpeed, len: pluck(ev.echo, state.rec, ['seesaw']) });
      const c = theme.colors.takes[ev.echo];
      sparks(ev.x, ev.y, c, 20, 320);
      ring(ev.x, ev.y, c, 60);
      kick(Math.min(10, 4 + ev.v / 120), c, 0.45);
    } else if (ev.kind === 'bounce') {
      const len = pluck(voice, ownRec, ['trampoline']);
      audio.note(ev.x, ev.v * 1.5, { bright: true, octave: len ? 0 : 1, gain, voice, len, swell, speed });
      sparks(ev.x, ev.y, theme.colors.bounce, 10, 220);
      ring(ev.x, ev.y, theme.colors.bounce, 30);
    } else if (ev.kind === 'portal') {
      audio.note(ev.x, 800, { octave: -1, gain: gain * 0.8, voice, swell, speed });
      audio.note(ev.tx, 800, { bright: true, gain: gain * 0.6, voice, swell, speed });
      ring(ev.x, ev.y, theme.colors.portals[ev.pair % theme.colors.portals.length], 30);
      ring(ev.tx, ev.ty, theme.colors.portals[ev.pair % theme.colors.portals.length], 36);
      sparks(ev.tx, ev.ty, color === theme.colors.live ? theme.colors.portalSpark : color, 10, 200);
    } else if (ev.kind === 'bump') {
      audio.note(ev.x, 1100, { bright: true, gain, voice, swell, speed });
      sparks(ev.x, ev.y, theme.colors.flash, 10, 260);
      ring(ev.x, ev.y, theme.colors.flash, 34);
      kick(2);
    } else if (ev.kind === 'star') {
      audio.accent(ev.x);
      [7, 12].forEach((s, i) => setTimeout(() => audio.note(W * (0.3 + 0.2 * i), 900, { bright: true, octave: 1 }), i * 70));
      sparks(ev.x, ev.y, theme.colors.star, 16, 240);
      ring(ev.x, ev.y, theme.colors.star, 40);
    } else if (ev.kind === 'tally-touch') {
      audio.note(ev.x, 700, { bright: true, octave: 1, gain: 0.6 });
      sparks(ev.x, ev.y, theme.colors.glass, 8, 180);
    } else if (ev.kind === 'break') {
      [0, 3, 7, 10, 14].forEach((s, i) => setTimeout(() => audio.note(W * (0.2 + 0.12 * i), 1000, { bright: true, octave: 1 }), i * 35));
      const [ax, ay, bx, by] = state.level.tallies[ev.tally].wall;
      for (let k = 0; k <= 6; k++) sparks(ax + ((bx - ax) * k) / 6, ay + ((by - ay) * k) / 6, k % 2 ? theme.colors.flash : theme.colors.glass, 7, 260);
      ring(ev.x, ev.y, theme.colors.glass, 70);
      kick(7, theme.colors.glass, 0.5);
    } else if (ev.kind === 'mute') {
      const c = theme.colors.takes[ev.echo];
      audio.cut(ev.x, ev.echo);
      puff(ev.x, ev.y, c);
      ring(ev.x, ev.y, c, 34);
      sparks(ev.x, ev.y, c, 8, 90);
      const m = (state.level.mutes || []).find((p) => p.take === ev.echo);
      if (m) ring(m.x + m.w / 2, m.y + m.h / 2, c, Math.max(m.w, m.h) / 2 + 10);
    } else if (ev.kind === 'flip') {
      const p = state.level.plates.find((q) => q.id === ev.plate);
      audio.note(p.x + p.w / 2, ev.on ? 700 : 450, { bright: ev.on, octave: ev.on ? 1 : 0, gain: gain * 0.7, voice: ev.echo >= 0 ? ev.echo : voice, speed: ev.echo >= 0 ? echoSpeed : speed });
      ring(p.x + p.w / 2, p.y + p.h / 2, theme.colors.plate, Math.min(60, Math.max(p.w, p.h) / 2 + 6));
      buzz(ev.on ? [14, 50, 14] : [14]);
    } else if (ev.kind === 'goal') {
      audio.accent(ev.x);
      [0, 4, 7, 12].forEach((s, i) => setTimeout(() => audio.note(W - (s / 12) * W * 0.5, 600, { bright: true }), i * 90));
      const g = state.level.goal;
      ring(g.x + g.w / 2, g.y + g.h / 2, theme.colors.goal, 90);
      if (!state.attract && !state.rec.cheered) {
        state.rec.cheered = true;
        confetti(g.x + g.w / 2, g.y + g.h / 2, [theme.colors.goal, theme.colors.flash, ...theme.colors.takes]);
        kick(6, theme.colors.goal, 0.6);
      }
      buzz([30, 60, 30, 60, 60]);
    }
  };
  if (t === 0 && !state.encore) {
    audio.bedStart();
    audio.mixFor(takeIndex());
  }
  for (const ev of state.rec.events) if (ev.t === t) emit(ev, 1);
  const moved = movedAt(t);
  if (moved != null && fxReady('valve', t)) audio.valve(moved);
  state.committed.forEach((take, i) => {
    const armedAt = state.rec.armedAt[i];
    if (armedAt < 0 || t < armedAt) return;
    if (mutedAt(i) >= 0 && t > mutedAt(i)) return;
    if (t === armedAt) {
      const [x, y] = recPos(take.view, t);
      ring(x, y, theme.colors.takes[i], 28);
      audio.bedArm(i);
      buzz(18);
    }
    for (const ev of take.view.events) if (ev.t === t && (ev.kind === 'hit' || ev.kind === 'portal' || ev.kind === 'bounce' || ev.kind === 'bump')) emit(ev, 0.7, theme.colors.takes[i], i);
  });
}

// ---------- encore ----------

function decisiveMoment(rec) {
  return rec.events.find((e) => (e.kind === 'echo-hit' || e.kind === 'ghost-seesaw' || e.kind === 'break' || e.kind === 'mute') && e.t <= rec.successTick);
}

function startEncore() {
  const ev = decisiveMoment(state.rec);
  if (!ev) return false;
  state.rec.encored = true;
  state.encore = { from: Math.max(0, ev.t - 45), to: Math.min(state.rec.ticks - 1, ev.t + 75), x: ev.x, y: ev.y, start: performance.now(), zoom: 0, last: -1 };
  state.mode = 'result';
  state.tick = state.encore.from;
  renderChrome();
  return true;
}

function stepEncore(now) {
  const e = state.encore;
  const secs = (now - e.start) / 1000;
  const tick = Math.min(e.to, Math.floor(e.from + secs * 30));
  for (let t = Math.max(e.last + 1, e.from); t <= tick; t++) playEvents(t);
  e.last = tick;
  state.tick = tick;
  const ease = (v) => v * v * (3 - 2 * v);
  e.zoom = calm.matches ? 0 : ease(Math.min(1, secs / 0.6)) * ease(Math.max(0, Math.min(1, (e.to - tick) / 18)));
  if (tick >= e.to) endEncore();
}

function endEncore() {
  if (!state.encore) return;
  state.encore = null;
  state.tick = state.rec.ticks - 1;
  finishRun(false);
}

// ---------- timeline ----------

function replay() {
  state.tick = 0;
  state.mode = 'run';
  state.paused = false;
  hideCard();
  renderChrome();
}

const LANE_KINDS = new Set(['hit', 'bounce', 'bump', 'echo-hit', 'ghost-seesaw', 'tally-touch', 'portal']);

/** One lane per take under the scrubber, a dot per collision: the takes' layers, like a loop pedal's. */
function drawLanes() {
  const plan = !state.rec;
  const rec = state.rec;
  const recs = state.committed.map((t) => t.view).concat(plan ? (state.lastRec ? [state.lastRec] : []) : [rec]);
  drawLaneGutter(recs.length);
  const lanes = $('tl-lanes');
  const w = lanes.clientWidth;
  const h = lanes.clientHeight;
  lanes.width = w * DPR;
  lanes.height = h * DPR;
  const c = lanes.getContext('2d');
  c.scale(DPR, DPR);
  const span = Math.max(1, (plan ? planSpan() : rec.ticks) - 1);
  theme.draw.lanes(c, w, h, { recs, plan, rec, span, mutedAt, kinds: LANE_KINDS });
}

/** Left of the track, a ◀◀ for each reversed take's lane and a 2× or ½× for each retimed one, clear of the scrubber and the arming rings. */
function drawLaneGutter(rows) {
  const gutter = $('tl-gutter');
  const views = state.committed.map((t) => t.view);
  gutter.hidden = !views.some((v) => v.reversed || v.speed);
  if (gutter.hidden) return;
  const wide = views.some((v) => v.speed);
  gutter.classList.toggle('wide', wide);
  gutter.title = [views.some((v) => v.reversed) && '◀◀ this ghost replays its take backwards', wide && '2× or ½×: this ghost replays its take at double or half time'].filter(Boolean).join('; ');
  const w = gutter.clientWidth;
  const h = gutter.clientHeight;
  gutter.width = w * DPR;
  gutter.height = h * DPR;
  const c = gutter.getContext('2d');
  c.scale(DPR, DPR);
  views.forEach((v, k) => {
    const y = ((k + 0.5) * h) / rows;
    const s = Math.min(1, h / rows / 12);
    if (v.reversed) theme.draw.reverseBadge(c, wide ? 6 : w / 2, y, theme.colors.takes[k], s);
    if (v.speed) theme.draw.speedBadge(c, w - 8, y, theme.colors.takes[k], s, v.speed);
  });
}

function buildTimeline() {
  const rec = state.rec;
  const marks = $('tl-marks');
  marks.innerHTML = '';
  $('scrub').max = rec.ticks - 1;
  const add = (t, color, cls = '', title = '') => {
    const i = document.createElement('i');
    i.style.left = `${(t / Math.max(1, rec.ticks - 1)) * 100}%`;
    i.style.background = color;
    i.style.setProperty('--c', color);
    if (cls) i.className = cls;
    i.title = title;
    marks.append(i);
  };
  drawLanes();
  rec.armedAt.forEach((t, i) => t >= 0 && add(t, theme.colors.takes[i], 'arm', `ghost ${i + 1} turns solid`));
  const seen = new Set();
  for (const ev of rec.events) {
    const key = `${ev.kind}:${ev.echo ?? ''}:${Math.floor(ev.t / 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (ev.kind === 'echo-hit') add(ev.t, theme.colors.takes[ev.echo], '', `ghost ${ev.echo + 1} hits you`);
    else if (ev.kind === 'ghost-seesaw') add(ev.t, theme.colors.takes[ev.echo], '', `ghost ${ev.echo + 1} slams a seesaw`);
    else if (ev.kind === 'break') add(ev.t, theme.colors.glass, '', 'glass breaks');
    else if (ev.kind === 'mute') add(ev.t, theme.colors.takes[ev.echo], '', `ghost ${ev.echo + 1} muted`);
    else if (ev.kind === 'star') add(ev.t, theme.colors.star, '', 'star');
    else if (ev.kind === 'goal') add(ev.t, theme.colors.goal, '', 'goal');
    else if (ev.kind === 'portal' && ev.echo == null) add(ev.t, theme.colors.portals[ev.pair % theme.colors.portals.length], '', 'portal');
    else if (ev.kind === 'flip') add(ev.t, ev.echo >= 0 ? theme.colors.takes[ev.echo] : theme.colors.live, ev.on ? 'flip on' : 'flip', `${ev.echo >= 0 ? `ghost ${ev.echo + 1}` : 'you'} flipped plate ${ev.plate} ${ev.on ? 'on' : 'off'}`);
  }
}

const planning = () => state.mode === 'build' && !state.demo && state.committed.length > 0;
const planSpan = () => Math.max(state.lastRec?.ticks || 0, ...state.committed.map((t) => t.view.ticks));

/** In build mode the timeline previews the kept ghosts: where each one is at any moment. */
function buildPlanTimeline() {
  $('tl-marks').innerHTML = '';
  $('scrub').max = planSpan() - 1;
  drawLanes();
}

function syncTimeline() {
  const plan = planning();
  const show = plan || (state.mode !== 'build' && !!state.rec);
  $('timeline').hidden = !show;
  if (!show) return;
  $('timeline').classList.toggle('plan', plan);
  $('scrub').title = plan ? 'Drag to see where your ghosts will be at each moment' : '';
  $('tl-play').title = plan ? 'Preview the ghosts' : 'Play or pause (P)';
  if (plan) {
    if (document.activeElement !== $('scrub') || state.peekPlaying) $('scrub').value = state.peek ?? 0;
    $('tl-time').textContent = `${((state.peek ?? 0) / 120).toFixed(1)}s`;
    $('tl-play').textContent = state.peekPlaying ? '⏸' : '▶';
    return;
  }
  if (document.activeElement !== $('scrub') || state.mode === 'run') $('scrub').value = Math.min(state.tick, state.rec.ticks - 1);
  $('tl-time').textContent = `${(Math.min(state.tick, state.rec.ticks) / 120).toFixed(1)}s`;
  $('tl-play').textContent = state.mode === 'run' && !state.paused ? '⏸' : '▶';
}

function fastForward() {
  if (state.mode !== 'run') return;
  state.tick = state.rec.ticks;
  finishRun(false);
}

function togglePlay() {
  if (state.encore) return endEncore();
  if (planning()) {
    if (!state.peekPlaying && (state.peek == null || state.peek >= planSpan() - 1)) state.peek = 0;
    state.peekPlaying = !state.peekPlaying;
    return renderChrome();
  }
  if (state.mode === 'build' || state.demo) return;
  if (state.mode === 'result') {
    if (state.tick >= state.rec.ticks - 1) state.tick = 0;
    state.mode = 'run';
    state.paused = false;
    hideCard();
  } else state.paused = !state.paused;
  if (state.paused) audio.bedStop(0.3);
  else if (state.tick > 0) audio.bedSync(state.tick);
  renderChrome();
}

function scrubTo(t) {
  if (state.encore) endEncore();
  if (planning()) {
    state.peek = Math.max(0, Math.min(planSpan() - 1, t));
    state.peekPlaying = false;
    return renderChrome();
  }
  if (state.mode === 'build' || state.demo) return;
  state.tick = Math.max(0, Math.min(state.rec.ticks - 1, t));
  if (state.mode === 'run' && !state.paused) {
    state.paused = true;
    audio.bedStop(0.3);
    renderChrome();
  }
}

$('scrub').oninput = (e) => scrubTo(Number(e.target.value));
$('tl-play').onclick = togglePlay;

// ---------- share links ----------

const playedTakes = () => state.committed.map((t) => t.parts).concat([state.current]);

function shareLink() {
  if (state.custom) return state.custom.shareUrl();
  return `${location.origin}${location.pathname}#${state.level.id}/${encodeTakes(playedTakes())}`;
}

function linkedId() {
  return location.hash.replace(/^#/, '').split('/')[0];
}

function forgetLink() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function loadShare(hash) {
  const [id, enc = ''] = hash.replace(/^#/, '').split('/');
  if (id === 'edit') {
    editor.open();
    return true;
  }
  if (id === 'custom') return editor.openLink(enc);
  const i = LEVELS.findIndex((l) => l.id === id);
  if (i < 0) {
    state.badLink = true;
    forgetLink();
    return false;
  }
  loadLevel(i);
  const takes = decodeTakes(enc).slice(0, state.level.takes);
  for (const [k, parts] of takes.entries()) {
    for (const p of parts) {
      if (used(p.type) >= (state.level.tray[p.type] || 0)) continue;
      const part = { id: state.nextId++, ...p };
      if (validPlacement(state.level, part, allParts())) state.current.push(part);
    }
    if (k === takes.length - 1) break;
    runCurrent({ scripted: true });
    fastForward();
    if (state.rec.success) break;
    keepTake();
  }
  renderChrome();
  const machine = playedTakes().map((ps) => ps.map(({ type, x, y, angle }) => ({ type, x, y, angle })));
  if (state.mode === 'build' && machine.flat().length && runAll(state.level, machine).at(-1)?.success) offerShared(machine);
  return true;
}

/** After a solve on a built-in board, one line about the machine to paste beside the link. */
function brag() {
  if (state.custom || state.mode !== 'result' || !state.rec?.success) return '';
  const { n, takes, stars } = score();
  const ghosts = takes - 1;
  return `Overdub #${state.levelIndex + 1} ${state.level.name} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${ghosts ? `${ghosts} ghost${ghosts > 1 ? 's' : ''}` : 'no ghosts'} · ${n} part${n === 1 ? '' : 's'}`;
}

function showShare(url = shareLink(), title = state.custom ? 'Share this board' : 'Share these takes') {
  if (!url) return;
  const line = brag();
  navigator.clipboard?.writeText(line ? `${line} ${url}` : url).catch(() => {});
  const under = $('card').hidden ? null : { html: $('card-text').innerHTML, buttons: [...$('card-buttons').children] };
  const close = () => {
    if (!under) return hideCard();
    $('card-text').innerHTML = under.html;
    $('card-buttons').replaceChildren(...under.buttons);
    placeCard();
  };
  const copied = line ? 'This line and the link are on the clipboard.' : 'Copied to the clipboard.';
  showCard(`<b>${title}</b>${line ? `<div id="share-line">${line}</div>` : '<br>'}<input id="share-url" readonly value="${url}"><div class="meta">${navigator.clipboard ? copied : 'Copy the link above.'}</div>`, [['Close', close, true]]);
  const input = $('share-url');
  input.onkeydown = (e) => e.key === 'Escape' && close();
  input.focus();
  input.select();
}

$('share').onclick = () => !state.demo && showShare();

// ---------- board select ----------

const thumbs = new Map();
const THUMB_SCALE = 0.6;

function thumbCanvas() {
  const c = document.createElement('canvas');
  c.width = W * THUMB_SCALE;
  c.height = H * THUMB_SCALE;
  const g = c.getContext('2d');
  g.scale(THUMB_SCALE, THUMB_SCALE);
  g.fillStyle = theme.colors.thumbBg;
  g.fillRect(0, 0, W, H);
  return [c, g];
}

const thumbnail = (i) => thumbnailOf(LEVELS[i], i);

function thumbnailOf(level, key) {
  if (thumbs.has(key)) return thumbs.get(key);
  const [c, g] = thumbCanvas();
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(g, null, true);
  Object.assign(state, { level: saved, committed });
  const url = c.toDataURL('image/jpeg', 0.88);
  thumbs.set(key, url);
  return url;
}

const recCache = new Map();
/** The runs of a saved machine on its board, or null if it no longer solves. */
function machineRecs(level, machine) {
  const key = `${level.id}:${JSON.stringify(machine)}`;
  if (!recCache.has(key)) {
    let recs = null;
    try {
      recs = runAll(level, machine);
    } catch {}
    recCache.set(key, recs?.at(-1)?.success ? recs : null);
    if (recCache.size > 60) recCache.delete(recCache.keys().next().value);
  }
  return recCache.get(key);
}

const SOLVED_MARK = '<span class="solved-mark">✓</span>';

/** A machine's runs as they play in its last take: each kept ghost as it replays, then the live run. */
const asPlayed = (level, recs) => recs.map((r, k) => (k < recs.length - 1 ? playback(level, r, k) : r));

/** Hovering a solved card plays the player's machine in its thumbnail, every take's marble at once. */
function playCard(card, level, machine) {
  const raw = machineRecs(level, machine);
  const recs = raw && asPlayed(level, raw);
  const img = card.querySelector('img');
  if (!recs || calm.matches || card.querySelector('.card-run')) return;
  const S = 0.5;
  const base = document.createElement('canvas');
  base.width = W * S;
  base.height = H * S;
  const bg = base.getContext('2d');
  bg.scale(S, S);
  bg.fillStyle = theme.colors.thumbBg;
  bg.fillRect(0, 0, W, H);
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(bg, null, true);
  Object.assign(state, { level: saved, committed });
  machine.forEach((parts, k) => parts.forEach((p, j) => drawPart(bg, { ...p, id: `run${k}-${j}` }, theme.colors.takes[k], null)));
  const cv = document.createElement('canvas');
  cv.className = 'card-run';
  cv.width = base.width;
  cv.height = base.height;
  Object.assign(cv.style, { left: `${img.offsetLeft}px`, top: `${img.offsetTop}px`, width: `${img.offsetWidth}px`, height: `${img.offsetHeight}px` });
  card.append(cv);
  const g = cv.getContext('2d');
  const end = recs.at(-1).successTick + 60;
  let t = 0;
  (function step() {
    if (!cv.isConnected || $('select').hidden) return cv.remove();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    g.scale(S, S);
    g.lineCap = 'round';
    recs.forEach((r, k) => {
      const color = k === recs.length - 1 ? theme.colors.live : theme.colors.takes[k];
      if (r.reversed && t >= r.ticks) return;
      const at = Math.min(t, r.ticks - 1);
      theme.draw.trail(g, r, at + 1, color, 0.5, false, 5);
      const [x, y] = recPos(r, at);
      g.shadowColor = color;
      g.shadowBlur = 16;
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, R * 1.8, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
    });
    t = (t + 3) % end;
    requestAnimationFrame(step);
  })();
  card.addEventListener('mouseleave', () => cv.remove(), { once: true });
}

/** Phones can't hover, so the first solved card wholly on screen plays its machine instead, one at a time. */
let cardWatch = null;
function watchCards(grid) {
  cardWatch?.disconnect();
  if (!touchOnly.matches || !('IntersectionObserver' in window)) return;
  const shown = new Set();
  const pickOne = () => {
    const pick = [...grid.children].find((c) => shown.has(c) && c.play);
    for (const c of grid.querySelectorAll('.card-run')) if (c.parentElement !== pick) c.remove();
    pick?.play();
  };
  cardWatch = new IntersectionObserver((entries) => {
    for (const e of entries) e.intersectionRatio >= 0.99 ? shown.add(e.target) : shown.delete(e.target);
    pickOne();
  }, { threshold: [0.99] });
  grid.pickOne = pickOne;
  for (const c of grid.children) cardWatch.observe(c);
}

/** Drawing every card's picture (and re-running every solved machine) at once froze phones for seconds, so pictures fill in a few milliseconds at a time: cards on screen first, filtered-out ones last. */
let fillRun = 0;
function fillThumbs(grid) {
  const run = ++fillRun;
  const onScreen = (c) => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
  const slice = () => {
    if (run !== fillRun) return;
    const todo = [...grid.children].filter((c) => c.fill);
    if (!todo.length) return grid.pickOne?.();
    todo.sort((a, b) => (b.hidden ? -1 : onScreen(b) ? 1 : 0) - (a.hidden ? -1 : onScreen(a) ? 1 : 0));
    const end = performance.now() + 12;
    for (const c of todo) {
      c.fill();
      if (performance.now() > end) break;
    }
    setTimeout(slice, 0);
  };
  slice();
}

/** A solved board's card shows the player's own last winning machine: its parts and every take's path. */
function machineThumbnail(i, machine) {
  const level = LEVELS[i];
  const key = `machine:${level.id}`;
  const sig = JSON.stringify(machine);
  if (thumbs.get(key)?.sig === sig) return thumbs.get(key).url;
  const raw = machineRecs(level, machine);
  if (!raw) return null;
  const recs = asPlayed(level, raw);
  const [c, g] = thumbCanvas();
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(g, null, true);
  Object.assign(state, { level: saved, committed });
  machine.forEach((parts, k) => parts.forEach((p, j) => drawPart(g, { ...p, id: `thumb${k}-${j}` }, theme.colors.takes[k], null)));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  recs.forEach((r, k) => {
    const color = k === recs.length - 1 ? theme.colors.live : theme.colors.takes[k];
    g.strokeStyle = color;
    g.shadowColor = color;
    g.shadowBlur = 12;
    g.lineWidth = 6;
    g.globalAlpha = 0.85;
    g.beginPath();
    const n = k === recs.length - 1 && r.successTick >= 0 ? r.successTick + 1 : r.ticks;
    for (let t = 0; t < n; t++) {
      const x = r.frames[t * 2];
      const y = r.frames[t * 2 + 1];
      if (t && jumped(r, t)) g.moveTo(x, y);
      else if (t) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  });
  g.globalAlpha = 1;
  g.shadowBlur = 0;
  const url = c.toDataURL('image/jpeg', 0.88);
  thumbs.set(key, { sig, url });
  return url;
}

function openSelect() {
  if (state.demo) stopDemo();
  if (state.encore) endEncore();
  if (state.mode === 'run' && !state.paused) {
    state.paused = true;
    audio.bedStop(0.3);
    renderChrome();
  }
  renderSelect();
  $('select').hidden = false;
  document.body.classList.add('picking');
  for (const el of document.querySelectorAll('header, main')) el.inert = true;
  const grid = $('select-grid');
  (grid.querySelector('.current:not([hidden])') || grid.querySelector('button:not([hidden])'))?.focus({ preventScroll: true });
}

/** The picker's cards, progress, stats and your boards. */
function renderSelect() {
  const grid = $('select-grid');
  grid.innerHTML = '';
  LEVELS.forEach((l, i) => {
    const b = document.createElement('button');
    b.className = 'board-card' + (state.solved.has(l.id) ? ' solved' : '') + (i === state.levelIndex ? ' current' : '') + (fresh(l) ? ' fresh' : '');
    const best = state.best[l.id];
    const takes = `${l.takes} take${l.takes > 1 ? 's' : ''}`;
    const stars = best?.stars || (state.solved.has(l.id) ? 1 : 0);
    b.title = l.name;
    const diff = l.difficulty ? `<span class="diff" title="Difficulty ${l.difficulty} of 5" aria-label="Difficulty ${l.difficulty} of 5">${'●'.repeat(l.difficulty)}<span class="dim">${'●'.repeat(5 - l.difficulty)}</span></span>` : '';
    const machine = best?.machine && state.solved.has(l.id) ? best.machine : null;
    b.fill = () => {
      b.fill = null;
      const mine = machine && machineThumbnail(i, machine);
      const img = b.querySelector('img');
      img.src = mine || thumbnail(i);
      if (!mine) return;
      img.title = 'Your machine';
      b.classList.add('has-machine');
      b.addEventListener('mouseenter', () => playCard(b, l, machine));
      b.play = () => playCard(b, l, machine);
    };
    const firsts = NEW_PIECES[i].length ? `<span class="new-piece" title="First board with ${NEW_PIECES[i].join(' and ')}">first: ${NEW_PIECES[i].join(', ')}</span>` : '';
    b.innerHTML = `${diff}${fresh(l) ? '<span class="fresh-tag">NEW</span>' : ''}${firsts}<img alt="" draggable="false"><div class="row"><span class="name">${i + 1}. ${l.name}</span>${state.solved.has(l.id) ? SOLVED_MARK : ''}${stars ? `<span class="stars">${starString(stars)}</span>` : ''}</div><div class="row meta"><span>${takes} · par ${l.par}</span><span>${best?.parts != null && best.parts !== Infinity ? `best ${best.parts} part${best.parts === 1 ? '' : 's'}` : ''}</span></div>`;
    b.onclick = () => {
      const same = i === state.levelIndex && !state.custom && !state.attract;
      closeSelect();
      if (!same) loadLevel(i);
    };
    grid.append(b);
  });
  fillThumbs(grid);
  watchCards(grid);
  const total = LEVELS.reduce((n, l) => n + (state.best[l.id]?.stars || (state.solved.has(l.id) ? 1 : 0)), 0);
  const added = LEVELS.filter(fresh).length;
  $('select-progress').innerHTML = `${LEVELS.filter((l) => state.solved.has(l.id)).length} of ${LEVELS.length} solved · <span class="gold">★ ${total} / ${LEVELS.length * 3}</span>${added ? ` <span class="fresh-count">${added} new</span>` : ''}`;
  if (state.badLink) {
    $('select-progress').innerHTML = `That link is for a board this version doesn't have, so here are the boards. · ${$('select-progress').innerHTML}`;
    state.badLink = false;
  }
  $('select').classList.toggle('returning', state.solved.size > 0);
  renderFilter();
  renderStats();
  renderMine();
}

/** Boards added after the last release without `overdub.seen`; a returning player from then sees them as new. */
const ADDED_BEFORE_SEEN = ['call-and-response', 'rewind', 'fast-forward', 'light-switch', 'porch-light', 'left-on', 'retrograde', 'two-switches', 'round-trip', 'return-ticket', 'headcount', 'slow-fuse', 'hairpin', 'seesaw-relay', 'half-time', 'pre-echo', 'fast-rewind', 'double-relay'];
const returning = load('overdub.solved', null, Array.isArray) || load('overdub.tips', null, (v) => v != null);
/** Boards the player has opened. A first visit counts every board as seen, so only later additions get a NEW ribbon. */
const seen = new Set(load('overdub.seen', null, Array.isArray) ?? LEVELS.map((l) => l.id).filter((id) => !returning || !ADDED_BEFORE_SEEN.includes(id)));
save('overdub.seen', [...seen]);
const fresh = (l) => !seen.has(l.id);

const FILTERS = {
  all: ['All', () => true],
  new: ['New', fresh],
  unsolved: ['Unsolved', (l) => !state.solved.has(l.id)],
  stars: ['★ to get', (l) => state.solved.has(l.id) && (state.best[l.id]?.stars || 1) < 3],
};
let boardFilter = load('overdub.filter', 'all', (v) => v in FILTERS);

/** All / Unsolved / ★ to get over the picker's boards, once something is solved. */
function renderFilter() {
  const el = $('select-filter');
  el.hidden = !state.solved.size;
  if (el.hidden || !LEVELS.some(FILTERS[boardFilter][1])) boardFilter = 'all';
  el.replaceChildren();
  for (const [id, [label, keep]] of Object.entries(FILTERS)) {
    const n = LEVELS.filter(keep).length;
    if (id === 'new' && !n) continue;
    const b = document.createElement('button');
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', id === boardFilter);
    b.dataset.filter = id;
    b.textContent = id === 'all' ? label : `${label} ${n}`;
    b.disabled = !n && id !== boardFilter;
    b.onclick = () => {
      boardFilter = id;
      save('overdub.filter', id);
      renderFilter();
    };
    el.append(b);
  }
  const keep = FILTERS[boardFilter][1];
  [...$('select-grid').children].forEach((card, i) => (card.hidden = !keep(LEVELS[i])));
}

/** A strip of lifetime numbers under the picker header, and a shortcut to the first unsolved board. */
function renderStats() {
  const el = $('select-stats');
  const done = LEVELS.filter((l) => state.solved.has(l.id));
  el.hidden = !done.length;
  if (!done.length) return;
  const best = (l) => state.best[l.id] || {};
  const atPar = done.filter((l) => best(l).parts <= l.par).length;
  const timed = done.filter((l) => best(l).time != null && l.solution?.length);
  const unknown = timed.filter((l) => makerTime(l, { cachedOnly: true }) === undefined);
  if (unknown.length) setTimeout(() => (makerTime(unknown[0]), renderStats()), 0);
  const fast = timed.filter((l) => !unknown.includes(l) && best(l).time <= makerTime(l, { cachedOnly: true })).length;
  const ghosts = done.reduce((n, l) => n + Math.max(0, (best(l).machine?.length || 1) - 1), 0);
  const stat = (icon, n, text, title) => `<span class="stat" title="${title}">${icon} <b>${n}</b> <span class="stat-text">${text}</span></span>`;
  el.innerHTML = [
    stat('🎯', atPar, 'at par or under', 'Boards whose best machine uses no more parts than par'),
    stat('⏱', fast, "beat or matched the maker's time", "Boards where your fastest solve reached the goal no later than the maker's"),
    stat('👻', ghosts, ghosts === 1 ? 'ghost in your machines' : 'ghosts in your machines', 'Kept takes across your winning machines'),
  ].join('');
  const i = LEVELS.findIndex((l) => !state.solved.has(l.id));
  if (i < 0) return;
  const b = document.createElement('button');
  b.className = 'continue primary';
  b.innerHTML = `Next<span class="stat-text"> unsolved</span>: ${i + 1}. `;
  b.append(`${LEVELS[i].name} ▶`);
  b.onclick = () => {
    closeSelect();
    loadLevel(i);
  };
  el.append(b);
}

const mineThumbs = new Map();
function mineThumbnail(slot, level) {
  const sig = JSON.stringify({ ...level, name: 0, par: 0, tray: 0 });
  const hit = mineThumbs.get(slot);
  if (hit?.sig === sig) return hit.url;
  const url = thumbnailOf(level, 'mine');
  thumbs.delete('mine');
  mineThumbs.set(slot, { sig, url });
  return url;
}

function renderMine() {
  const mine = editor.boards().filter((b) => !b.blank);
  $('select-mine').hidden = !mine.length;
  const grid = $('mine-grid');
  grid.innerHTML = '';
  for (const b of mine) {
    const card = document.createElement('button');
    card.className = 'board-card mine' + (b.solved ? ' solved' : '');
    card.title = `Edit ${b.name}`;
    card.innerHTML = `<img src="${mineThumbnail(b.i, b.level)}" alt="" draggable="false"><div class="row"><span class="name"></span>${b.solved ? SOLVED_MARK : ''}</div><div class="row meta"><span>${b.level.takes} take${b.level.takes > 1 ? 's' : ''} · par ${b.level.par}</span><span>${b.solved ? '✓ ready to share' : 'draft'}</span></div>`;
    card.querySelector('.name').textContent = b.name;
    card.onclick = () => editor.openBoard(b.i);
    grid.append(card);
  }
  const add = document.createElement('button');
  add.className = 'board-card new-board';
  add.innerHTML = '<span class="plus">＋</span><span>New board</span>';
  add.onclick = () => editor.openNew();
  grid.append(add);
}

function closeSelect() {
  $('select').hidden = true;
  document.body.classList.remove('picking');
  for (const el of document.querySelectorAll('header, main')) el.inert = false;
  if (state.attract) {
    const home = state.attract.home;
    state.attract = null;
    loadLevel(home);
  }
}


/** The attract run plays the title: the letter above each hit lights up in that take's colour. */
function pulseTitle(x, color) {
  if ($('select').hidden) return;
  const letters = document.querySelectorAll('#select .big-title span');
  const el = letters[Math.max(0, Math.min(letters.length - 1, Math.floor((x / W) * letters.length)))];
  const lift = calm.matches ? 'none' : 'translateY(-6px) scale(1.08)';
  const glow = { color, textShadow: `0 0 22px ${color}`, transform: lift };
  el.animate([glow, { ...glow, offset: 0.3 }, { color: getComputedStyle(el).getPropertyValue('--c'), textShadow: `0 0 22px ${color}00`, transform: 'none' }], { duration: 600, easing: 'ease-out' });
}

const ATTRACT = ['quartet', 'rewind', 'relay-race', 'echo-of-an-echo', 'return-ticket', 'jet-stream', 'chord', 'round-trip', 'belt-relay', 'fast-forward', 'updraft', 'catapult', 'memory-lane', 'relay', 'knock-twice', 'crosswind', 'vanishing-bridge', 'billiards', 'uphill'];
function startAttract() {
  state.attract = { home: state.levelIndex, k: 0, wait: 0 };
  attractNext();
}

function attractNext() {
  const a = state.attract;
  const i = LEVELS.findIndex((l) => l.id === ATTRACT[a.k % ATTRACT.length]);
  loadLevel(i, true);
  state.attract = a;
  const sol = state.level.solution;
  sol.forEach((take, k) => {
    state.current = take.map((p) => ({ id: state.nextId++, ...p }));
    runCurrent();
    if (k < sol.length - 1) {
      game.finish();
      keepTake();
    }
  });
  a.wait = 0;
}

function stepAttract(now) {
  const a = state.attract;
  if (state.mode !== 'result' || state.encore) return;
  hideCard();
  if (!a.wait) a.wait = now + 1500;
  else if (now > a.wait) {
    a.k++;
    attractNext();
  }
}

$('boards-btn').onclick = openSelect;
$('select-close').onclick = closeSelect;
$('select').onclick = (e) => e.target === $('select') && closeSelect();
$('prev-btn').onclick = () => state.levelIndex > 0 && loadLevel(state.levelIndex - 1);
$('next-btn').onclick = () => state.levelIndex < LEVELS.length - 1 && loadLevel(state.levelIndex + 1);

// ---------- editor ----------

/** Draws `level` as it stands before the first take, so scaffolding shows solid. */
function drawLevel(c, level) {
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(c, null);
  Object.assign(state, { level: saved, committed });
}

function halt() {
  state.demo = null;
  state.encore = null;
  state.held = null;
  state.selected = null;
  clearFx();
  if (state.level) toBuild();
}

const notice = () => (state.notice && performance.now() < state.notice.until ? state.notice.text : null);
const drawMarble = (...args) => theme.draw.marble(...args);
const editor = createEditor({ canvas, load, save, notify, notice, drawLevel, drawMarble, partIcon, playCustom, halt, openSelect, closeSelect, showShare, showCard, hideCard });

// ---------- themes ----------

function renderThemeMenu() {
  const menu = $('theme-menu');
  menu.innerHTML = '';
  for (const t of themeList()) {
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(t.id === theme.id));
    b.dataset.theme = t.id;
    b.innerHTML = `<span class="swatch" aria-hidden="true">${t.colors.takes.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span></span>`;
    b.lastChild.textContent = t.name;
    b.onclick = () => {
      closeThemeMenu();
      const swap = () => setTheme(t.id);
      if (document.startViewTransition && !calm.matches && t.id !== theme.id) document.startViewTransition(swap);
      else swap();
    };
    menu.append(b);
  }
}

let themeOwner = null;

/** Opens the theme menu under `btn`: the header's 🎨, or the picker's on narrow phones where the header is full. */
function openThemeMenu(btn) {
  renderThemeMenu();
  const menu = $('theme-menu');
  menu.hidden = false;
  themeOwner = btn;
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth))}px`;
  menu.style.top = `${r.bottom + 4}px`;
  menu.querySelector('[aria-checked="true"]')?.focus();
}

function closeThemeMenu(refocus = true) {
  if ($('theme-menu').hidden) return;
  $('theme-menu').hidden = true;
  themeOwner.setAttribute('aria-expanded', 'false');
  if (refocus) themeOwner.focus();
}

if (document.fullscreenEnabled) {
  const fs = $('fs-btn');
  fs.hidden = false;
  fs.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}));
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    fs.setAttribute('aria-pressed', on);
    fs.title = fs.ariaLabel = on ? 'Leave full screen' : 'Full screen';
  });
}

for (const btn of document.querySelectorAll('.theme-btn')) {
  btn.onclick = (e) => {
    e.stopPropagation();
    $('theme-menu').hidden ? openThemeMenu(btn) : closeThemeMenu();
  };
}
$('theme-menu').addEventListener('keydown', (e) => {
  const items = [...$('theme-menu').querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') closeThemeMenu();
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  else if (e.key === 'Tab') closeThemeMenu(false);
  else return;
  if (e.key !== 'Tab') e.preventDefault();
  e.stopPropagation();
});
document.addEventListener('pointerdown', (e) => !e.target.closest('#theme-menu, .theme-btn') && closeThemeMenu(false));

/** A new theme redraws everything cached (thumbnails, tray icons, timeline lanes) straight away. */
onThemeChange(() => {
  thumbs.clear();
  mineThumbs.clear();
  renderChrome();
  if (!$('select').hidden) renderSelect();
  if (planning()) buildPlanTimeline();
  else if (state.mode !== 'build' && state.rec) buildTimeline();
  if (!$('theme-menu').hidden) renderThemeMenu();
});

// ---------- boot ----------

window.game = {
  state,
  LEVELS,
  loadLevel,
  openSelect,
  closeSelect,
  place(parts) {
    for (const p of parts) state.current.push({ id: state.nextId++, ...p });
    renderChrome();
  },
  run: runCurrent,
  keep: keepTake,
  finish: fastForward,
  audio,
  editor,
  fx: fxState,
  rings: ringState,
  setTheme,
  theme: () => theme.id,
};

$('how').open = !state.solved.has('hold-the-door') && !matchMedia('(max-width: 900px), (max-height: 540px) and (max-width: 1000px)').matches;
const params = new URLSearchParams(location.search);
const game = window.game;
if (!(location.hash.length > 1 && loadShare(location.hash))) {
  const n = parseInt(params.get('level'), 10);
  loadLevel(Number.isInteger(n) ? Math.max(0, Math.min(LEVELS.length - 1, n - 1)) : 0);
  if (!params.has('level')) {
    openSelect();
    startAttract();
  }
}
requestAnimationFrame(frame);
requestAnimationFrame(() => {
  const splash = $('splash');
  splash.classList.add('leaving');
  document.body.classList.remove('loading');
  setTimeout(() => splash.remove(), calm.matches ? 0 : 300);
});
window.addEventListener('hashchange', () => location.hash.length > 1 && !loadShare(location.hash) && openSelect());
navigator.serviceWorker
  ?.register('sw.js')
  .then(() => navigator.serviceWorker.ready)
  .then((reg) => reg.active?.postMessage({ type: 'cache', urls: [location.origin + location.pathname, ...performance.getEntriesByType('resource').map((r) => r.name)] }))
  .catch(() => {});
