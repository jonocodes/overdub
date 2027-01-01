import { LEVELS } from './levels.js';
import { sparks, confetti, ring, puff, kick, clearFx, stepFx, shakeOffset, drawFx, fxState, calm } from './fx.js';
import { struck, strike, stringLength, bendFor, strokeBent, tintUnder, tintOver, clearRings, ringState } from './ring.js';
import { PART_TYPES, R, W, H, DT, MAX_TICKS, partSegment, runTake, runAll, validPlacement, placementProblem, segDistance, wallSegment, seesawArms, beltSegment, PLANK_H, WALL_H, JUMP, PORTAL_R } from './sim.js';
import { encodeTakes, decodeTakes, delayText } from './custom.js';
import { createEditor } from './editor.js';
import { GALLERY } from './gallery.js';
import { echoSend } from './mix.js';
import { drawBackdrop, drawWalls, drawAtmosphere, goalNear } from './atmosphere.js';

const TAKE_COLORS = ['#4fd1ff', '#ff7ad9', '#ffd166', '#7dff9a'];
const LIVE = '#ffffff';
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
  cancelClip();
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
/** The golden solution's goal tick: the time to beat. */
function makerTime(lv) {
  if (!lv.solution?.length) return null;
  if (!makerTicks.has(lv.id)) makerTicks.set(lv.id, runAll(lv, lv.solution).at(-1).successTick);
  return makerTicks.get(lv.id);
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
      let best = 0;
      let run = 0;
      let from = 0;
      let bestFrom = 0;
      for (let t = 0; t < end; t++) {
        const [x, y] = recPos(take.rec, t);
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
    return facts.length ? `<li style="--c:${TAKE_COLORS[i]}"><b>ghost ${i + 1}</b> ${facts.slice(0, 3).map((f) => f[1]).join(', then ')}</li>` : '';
  });
  const broke = rec.tallyBrokenAt?.find((t) => t >= 0);
  if (broke != null) lines.push(`<li style="--c:#9be8ff">the glass broke at ${secs(broke)}</li>`);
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
  if (state.clip && clipNext()) return;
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
      clipSupported() ? ['🎞 Clip', recordClip] : null,
      ['🖼 Poster', savePoster],
      stars < 3 ? ['↺ Retry', redoTake] : null,
      !state.custom && GALLERY[lv.id] ? ['🔍 Other ways', () => showGallery(0)] : null,
      ...(state.custom ? state.custom.buttons() : [last ? ['▦ All boards', openSelect, true] : ['Next ▶', () => loadLevel(state.levelIndex + 1), true]]),
    ]);
  } else if (takesLeft() > 0) {
    const k = takeIndex() + 1;
    const down = state.rec.platesDown;
    const held = down[state.rec.ticks - 1];
    const first = down.findIndex(Boolean);
    const plates = state.level.plates || [];
    const ended = held
      ? ` It ended holding plate ${held.split('').join(' + ')}.`
      : first >= 0 ? ` It pressed plate ${[...new Set(down.join(''))].sort().join(' + ')} at ${(first * DT).toFixed(1)} s, then let go.`
      : plates.length ? ` It never touched plate ${plates.map((p) => p.id).join(' or ')}${untouched(state.level)}.` : '';
    showCard(
      `<b>Take ${k} recorded.</b>${ended}<br>Keep it and it replays as ghost ${k} next take, or redo it.`,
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
    if (!state.committed[k] || rec.mutedAt[k] >= 0) return false;
    const [gx, gy] = recPos(state.committed[k].rec, rec.ticks);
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
  if (gate) return `It hit the shut gate: nothing was holding plate ${gate.opensWhen.join(' + ')} down.`;
  const glass = (lv.tallies || []).findIndex((g, i) => rec.tallyBrokenAt[i] < 0 && segDistance(x, y, wallSegment(g.wall)) < 4 * R);
  if (glass >= 0) return `The glass needs ${lv.tallies[glass].need} different marbles to touch it; it got ${rec.tallyTouches[glass].length}.`;
  if (rec.ticks >= MAX_TICKS) return 'Time ran out before it reached the goal.';
  return 'It came to rest short of the goal.';
}

function keepTake() {
  if (state.mode !== 'result' || state.rec.success || takesLeft() <= 0) return;
  state.committed.push({ parts: state.current, rec: state.rec });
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
  const color = TAKE_COLORS[h.take];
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
      demo.caption = `Kept as ghost ${i + 1}. It will replay exactly this in the next take.`;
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
  const ghosts = k === 1 ? 'Ghost 1 will replay take 1' : `Ghosts 1–${k} will replay takes 1–${k}`;
  return `${of}${ghosts} exactly. Add new parts and run.${again}`;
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
    d.style.setProperty('--c', TAKE_COLORS[i]);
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
      b.releasePointerCapture?.(e.pointerId);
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
  if (!iconCache[type]) {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 48;
    const g = c.getContext('2d');
    g.translate(80, 18);
    g.scale(1, 1);
    const len = PART_TYPES[type].len;
    g.scale(Math.min(1, 140 / len), Math.min(1, 140 / len));
    drawPart(g, { type, id: 'icon', x: PART_TYPES[type].seesaw ? (PART_TYPES[type].left - PART_TYPES[type].right) / 2 : 0, y: 0, angle: 0 }, TAKE_COLORS[0], null);
    iconCache[type] = c.toDataURL();
  }
  return `<img class="icon" src="${iconCache[type]}" alt="" draggable="false">`;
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

function line(c, ax, ay, bx, by, width, color) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
}

const SHADOW = 'rgba(0,0,0,0.38)';

function beam(c, ax, ay, bx, by, width, color, { shadow = true, grain = false, shine = 0.35, bend = null } = {}) {
  const seg = { ax, ay, bx, by };
  const stroke = (f0, f1, ox, oy, w, col) =>
    bend ? strokeBent(c, seg, bend, { f0, f1, ox, oy, width: w, color: col }) : line(c, ax + (bx - ax) * f0 + ox, ay + (by - ay) * f0 + oy, ax + (bx - ax) * f1 + ox, ay + (by - ay) * f1 + oy, w, col);
  if (shadow) stroke(0, 1, 3, 5, width, SHADOW);
  stroke(0, 1, 0, 0, width, color);
  const L = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / L;
  let ny = (bx - ax) / L;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const o = width * 0.22;
  if (grain) {
    c.save();
    c.globalAlpha = 0.28;
    for (const [k, a, b] of [[0.18, 0.08, 0.6], [-0.2, 0.35, 0.95], [0.02, 0.55, 0.85]]) stroke(a, b, -nx * width * k, -ny * width * k, 1, '#000');
    c.restore();
  }
  if (shine) stroke(0, 1, nx * o, ny * o, Math.max(1, width * 0.28), `rgba(255,255,255,${shine})`);
}

function recAt(t) {
  return Math.min(t, state.rec.ticks - 1);
}

function seesawAngle(id, restDeg, t) {
  if (t == null) return (restDeg * Math.PI) / 180;
  const s = state.rec.seesaws.find((x) => x.id === id);
  return s.angles[recAt(t)];
}

function drawSeesaw(c, p, a, color, { glow = false } = {}) {
  const [left, right] = seesawArms(p);
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  const fg = c.createLinearGradient(p.x - 10, 0, p.x + 10, 0);
  fg.addColorStop(0, '#8e97c4');
  fg.addColorStop(1, '#4b5280');
  c.fillStyle = SHADOW;
  c.beginPath();
  c.moveTo(p.x + 3, p.y + 5);
  c.lineTo(p.x - 7, p.y + 23);
  c.lineTo(p.x + 13, p.y + 23);
  c.fill();
  c.fillStyle = fg;
  c.beginPath();
  c.moveTo(p.x, p.y);
  c.lineTo(p.x - 10, p.y + 18);
  c.lineTo(p.x + 10, p.y + 18);
  c.closePath();
  c.fill();
  c.fillStyle = '#3a4068';
  c.fillRect(p.x - 13, p.y + 17, 26, 3);
  if (glow) line(c, p.x - cs * left, p.y - sn * left, p.x + cs * right, p.y + sn * right, PLANK_H * 2 + 8, color + '44');
  const seg = { ax: p.x - cs * left, ay: p.y - sn * left, bx: p.x + cs * right, by: p.y + sn * right };
  strung(c, p, seg, PLANK_H * 2 + 1, (bend) => {
    beam(c, seg.ax, seg.ay, seg.bx, seg.by, PLANK_H * 2 + 1, color, { grain: true, bend });
    if (left === right) return;
    const k = (left > right ? right : -left) * 0.7;
    c.save();
    c.translate(p.x + cs * k, p.y + sn * k);
    c.rotate(a);
    c.fillStyle = color;
    c.fillRect(-8, PLANK_H + (bend ? bend((left + k) / (left + right)) : 0), 16, 7);
    c.restore();
  });
  c.fillStyle = '#d8ddf5';
  c.beginPath();
  c.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#2a2f50';
  c.beginPath();
  c.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
  c.fill();
}

function drawBase(c, t, thumb = false) {
  const lv = state.level;
  const labels = [];
  drawBackdrop(c, lv, thumb);
  for (const z of lv.noBuild || []) {
    c.save();
    c.fillStyle = '#ff44660d';
    c.fillRect(z.x, z.y, z.w, z.h);
    c.beginPath();
    c.rect(z.x, z.y, z.w, z.h);
    c.clip();
    c.strokeStyle = '#ff446622';
    c.lineWidth = 2;
    c.beginPath();
    for (let d = -z.h; d < z.w; d += 14) {
      c.moveTo(z.x + d, z.y + z.h);
      c.lineTo(z.x + d + z.h, z.y);
    }
    c.stroke();
    c.restore();
    c.strokeStyle = '#ff446655';
    c.setLineDash([5, 5]);
    c.strokeRect(z.x + 0.5, z.y + 0.5, z.w - 1, z.h - 1);
    c.setLineDash([]);
    labels.push({ text: 'NO PARTS HERE', x: z.x + z.w - 6, y: z.y + z.h - 6, color: '#ff7a95cc', font: '600 10px system-ui', align: 'right' });
  }
  const g = lv.goal;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
  const reached = t != null && state.rec.success && t >= state.rec.successTick;
  c.fillStyle = thumb ? 'rgba(125,255,154,0.55)' : reached ? `rgba(125,255,154,${0.35 + 0.15 * pulse})` : `rgba(125,255,154,${0.1 + 0.08 * pulse})`;
  c.fillRect(g.x, g.y, g.w, g.h);
  if (!thumb) {
    c.save();
    c.beginPath();
    c.rect(g.x, g.y, g.w, g.h);
    c.clip();
    c.strokeStyle = reached ? '#7dff9a55' : '#7dff9a1c';
    c.lineWidth = 6;
    const off = (performance.now() / 60) % 24;
    for (let x = g.x - g.h - 24 + off; x < g.x + g.w; x += 24) {
      c.beginPath();
      c.moveTo(x, g.y + g.h);
      c.lineTo(x + g.h, g.y);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = '#7dff9a88';
    c.lineWidth = 1.5;
    c.setLineDash([6, 4]);
    c.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
    c.setLineDash([]);
  }
  labels.push({ text: 'GOAL', x: g.x + 4, y: g.y + 13, color: '#7dff9a', font: '600 11px system-ui' });
  (lv.portals || []).forEach((pp, i) => {
    drawPortal(c, pp.a, PORTAL_COLORS[i % PORTAL_COLORS.length], 'in', thumb);
    drawPortal(c, pp.b, PORTAL_COLORS[i % PORTAL_COLORS.length], 'out', thumb);
  });
  if (lv.star) drawStar(c, lv.star, t, thumb);

  const down = t == null ? '' : state.rec.platesDown[recAt(t)];
  for (const p of lv.plates || []) {
    const on = down.includes(p.id);
    c.fillStyle = on ? '#ffd16666' : '#ffd16618';
    c.fillRect(p.x, p.y, p.w, p.h);
    c.fillStyle = on ? '#ffd166' : '#ffd16699';
    c.fillRect(p.x, p.y + p.h - 5, p.w, 5);
    labels.push({ text: p.id, x: p.x + p.w / 2 - 4, y: p.y - 4, color: on ? '#ffd166' : '#ffd16699', font: '700 13px system-ui' });
  }
  for (const m of lv.mutes || []) drawMute(c, m, t, thumb, labels);
  (lv.gates || []).forEach((gt, i) => {
    const open = t == null ? gt.opensWhen.every((id) => down.includes(id)) : state.rec.gateOpen[recAt(t)] & (1 << i);
    const [ax, ay, bx, by] = gt.wall;
    if (open) {
      c.setLineDash([4, 6]);
      line(c, ax, ay, bx, by, 2, '#ff9f4355');
      c.setLineDash([]);
    } else beam(c, ax, ay, bx, by, WALL_H * 2 + 2, '#ff9f43');
    if (gt.delay && !thumb) drawDelay(c, lv, gt, t);
  });
  (lv.fans || []).forEach((f, i) => drawFan(c, f, t == null ? !(f.when || []).length || f.when.every((id) => down.includes(id)) : state.rec.fanOn[recAt(t)] & (1 << i), thumb, labels));
  for (const b of lv.belts || []) drawConveyor(c, beltSegment(b), '#9aa5d6');
  drawWalls(c, lv.walls, thumb);
  const take = thumb ? 0 : takeIndex();
  drawPhased(c, lv.scaffold, take === 0, TAKE_COLORS[0], 'take 1 only', thumb);
  (lv.tallies || []).forEach((ta, i) => drawGlass(c, ta, i, t, thumb));
  if (!thumb) {
    for (const gt of lv.gates || []) labels.push({ text: gateLabel(gt), ...gateLabelAt(lv, gt.wall), color: '#ff9f43', font: '600 10px system-ui' });
  }
  (lv.seesaws || []).forEach((p, i) => drawSeesaw(c, p, seesawAngle(`L${i}`, p.angle, t), '#c9cfee'));

  const s = lv.spout;
  c.fillStyle = thumb ? '#ffffff' : '#c9cfee44';
  c.beginPath();
  c.arc(s.x, s.y, thumb ? R * 1.6 : R + 2, 0, Math.PI * 2);
  c.fill();
  drawLabels(c, labels);
}

function drawLabels(c, labels) {
  c.save();
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = '#04050dcc';
  for (const l of labels) {
    c.font = l.font;
    c.textAlign = l.align || 'left';
    c.strokeText(l.text, l.x, l.y);
    c.fillStyle = l.color;
    c.fillText(l.text, l.x, l.y);
  }
  c.restore();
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

/**
 * A delayed gate as a delay line: the last `delay` ticks of its plates' state run along it from
 * the plate end, so a press enters there and the gate flips when it reaches the far end.
 */
function drawDelay(c, lv, gt, t) {
  const [ax, ay, bx, by] = delayEnds(lv, gt);
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const at = (f) => [ax + ux * L * f, ay + uy * L * f];
  c.save();
  c.lineCap = 'round';
  line(c, ax, ay, bx, by, 3, '#2a160899');
  c.lineCap = 'butt';
  c.strokeStyle = '#2a1608cc';
  c.lineWidth = 1.5;
  const steps = gt.delay / 30;
  for (let k = 0; k <= steps; k++) {
    const [x, y] = at(k / steps);
    c.beginPath();
    c.moveTo(x - uy * 6, y + ux * 6);
    c.lineTo(x + uy * 6, y - ux * 6);
    c.stroke();
  }
  if (t != null) {
    const now = recAt(t);
    const held = (k) => k >= 0 && gt.opensWhen.every((id) => state.rec.platesDown[k].includes(id));
    c.lineCap = 'round';
    c.shadowColor = '#ffd166';
    c.shadowBlur = 14;
    let run = -1;
    for (let j = 0; j <= gt.delay; j++) {
      const on = j < gt.delay && held(now - j);
      if (on && run < 0) run = j;
      if (on || run < 0) continue;
      const [sx, sy] = at(run / gt.delay);
      const [hx, hy] = at(j / gt.delay);
      line(c, sx, sy, hx, hy, 7, '#ffd16688');
      line(c, sx, sy, hx, hy, 3, '#fff3c4');
      c.fillStyle = '#fffbe8';
      c.beginPath();
      c.arc(hx, hy, 5.5, 0, Math.PI * 2);
      c.fill();
      run = -1;
    }
  }
  c.restore();
}

/**
 * Horizontal gates are labelled above their middle, vertical ones beside their top end: on the left,
 * unless a wall meets that end from the left.
 */
function gateLabelAt(lv, [ax, ay, bx, by]) {
  if (Math.abs(bx - ax) >= Math.abs(by - ay)) return { x: (ax + bx) / 2, y: Math.min(ay, by) - 8, align: 'center' };
  const [tx, ty] = ay < by ? [ax, ay] : [bx, by];
  const fromLeft = lv.walls.some((w) => [[w[0], w[1], w[2]], [w[2], w[3], w[0]]].some(([x, y, other]) => Math.abs(x - tx) < 5 && Math.abs(y - ty) < 5 && other < tx - 10));
  return fromLeft ? { x: tx + 8, y: ty + 12, align: 'left' } : { x: tx - 6, y: ty + 12, align: 'right' };
}

/** Walls that exist only in some takes: solid when present, a faint dashed outline otherwise. */
function drawPhased(c, walls = [], present, color, text, thumb) {
  for (const [ax, ay, bx, by] of walls) {
    if (present) {
      line(c, ax + 3, ay + 5, bx + 3, by + 5, WALL_H * (thumb ? 5 : 2) + 2, SHADOW);
      beam(c, ax, ay, bx, by, WALL_H * (thumb ? 5 : 2) + 2, color, { shadow: false, shine: 0.5 });
      if (!thumb) {
        c.save();
        c.setLineDash([6, 8]);
        c.lineDashOffset = calm.matches ? 0 : -performance.now() / 80;
        line(c, ax, ay, bx, by, 2, '#ffffffaa');
        c.restore();
      }
    } else {
      c.setLineDash([3, 7]);
      line(c, ax, ay, bx, by, 2, `${color}77`);
      c.setLineDash([]);
    }
    if (thumb) continue;
    const len = Math.hypot(bx - ax, by - ay);
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    let a = Math.atan2(by - ay, bx - ax);
    if (a > Math.PI / 2 || a < -Math.PI / 2) a += Math.PI;
    c.rotate(a);
    c.fillStyle = present ? color : `${color}88`;
    c.font = '600 10px system-ui';
    c.textAlign = 'center';
    if (len > 80) c.fillText(present ? text.toUpperCase() : `${text} (not now)`, 0, -10);
    c.restore();
  }
}

/** The tick ghost `k` was muted in the run on screen, or -1. */
function mutedAt(k) {
  return state.rec?.mutedAt?.[k] ?? -1;
}

function drawMute(c, m, t, thumb, labels) {
  const col = TAKE_COLORS[m.take % TAKE_COLORS.length];
  const at = t == null ? -1 : mutedAt(m.take);
  const done = at >= 0 && t >= at;
  const flash = done ? Math.max(0, 1 - (t - at) / 40) : 0;
  c.save();
  c.fillStyle = '#04050dd0';
  c.beginPath();
  c.roundRect(m.x, m.y, m.w, m.h, 6);
  c.fill();
  if (flash) {
    c.fillStyle = col;
    c.globalAlpha = flash * 0.35;
    c.fill();
    c.globalAlpha = 1;
  }
  c.strokeStyle = done ? col : `${col}99`;
  c.lineWidth = thumb ? 4 : 1.5;
  c.setLineDash(done || thumb ? [] : [5, 4]);
  c.stroke();
  c.setLineDash([]);
  const s = thumb ? Math.min(m.w, m.h) / 44 : Math.min(1.2, Math.min(m.w, m.h) / 40);
  c.translate(m.x + m.w / 2, thumb ? m.y + m.h / 2 : m.y + 16 * s);
  c.scale(s, s);
  c.fillStyle = col;
  c.strokeStyle = col;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-14, -4);
  c.lineTo(-9, -4);
  c.lineTo(-2, -10);
  c.lineTo(-2, 10);
  c.lineTo(-9, 4);
  c.lineTo(-14, 4);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(4, -6);
  c.lineTo(14, 6);
  c.moveTo(14, -6);
  c.lineTo(4, 6);
  c.stroke();
  c.restore();
  if (!thumb) labels.push({ text: `MUTE ${m.take + 1}`, x: m.x + m.w / 2, y: m.y + 42, color: col, font: '700 11px system-ui', align: 'center' });
}

const AIR = '#8ff0ff';
function drawFan(c, f, on, thumb, labels) {
  const len = Math.hypot(f.push[0], f.push[1]);
  const ux = f.push[0] / len;
  const uy = f.push[1] / len;
  c.save();
  c.fillStyle = on ? '#8ff0ff14' : '#8ff0ff06';
  c.fillRect(f.x, f.y, f.w, f.h);
  c.beginPath();
  c.rect(f.x, f.y, f.w, f.h);
  c.clip();
  const span = Math.abs(ux) * f.w + Math.abs(uy) * f.h;
  const across = Math.abs(uy) * f.w + Math.abs(ux) * f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const now = thumb ? 0 : performance.now() / 1000;
  c.lineCap = 'round';
  for (let k = 0; k < Math.max(3, across / 14); k++) {
    const off = (k + 0.5) * 14 - across / 2;
    const speed = on ? 120 + ((k * 37) % 60) : 0;
    const along = ((((k * 53) % 97) / 97) * span + now * speed) % span - span / 2;
    const x = cx + ux * along - uy * off;
    const y = cy + uy * along + ux * off;
    const tail = on ? 26 : 10;
    c.strokeStyle = on ? `${AIR}${k % 2 ? '66' : '40'}` : `${AIR}22`;
    c.lineWidth = on ? 2 : 1.5;
    c.beginPath();
    c.moveTo(x - ux * tail, y - uy * tail);
    c.lineTo(x, y);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = on ? `${AIR}88` : `${AIR}33`;
  c.setLineDash([4, 6]);
  c.lineWidth = 1.5;
  c.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  c.setLineDash([]);
  if (!thumb) labels.push({ text: f.when?.length ? `fan: ${f.when.join('+')}${on ? '' : ' (off)'}` : 'fan', x: f.x + 4, y: f.y + f.h - 5, color: on ? AIR : `${AIR}88`, font: '600 10px system-ui' });
}

const PORTAL_COLORS = ['#b48cff', '#5ef2c8'];
function drawPortal(c, [x, y], col, end, thumb) {
  const now = performance.now() / 1000;
  const r = PORTAL_R + (thumb ? 4 : 0);
  c.save();
  const g = c.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, '#05060f');
  g.addColorStop(0.7, '#0b0a1f');
  g.addColorStop(1, col + '88');
  c.fillStyle = g;
  c.shadowColor = col;
  c.shadowBlur = 16;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  c.strokeStyle = col;
  c.lineWidth = 2.5;
  for (let k = 0; k < 3; k++) {
    const a = (end === 'in' ? 1 : -1) * now * 2.2 + (k * Math.PI * 2) / 3;
    c.beginPath();
    c.arc(x, y, r - 1, a, a + 1.2);
    c.stroke();
  }
  c.restore();
}

const GOLD = '#ffd166';
function starPath(c, x, y, r, rot) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}

function drawStar(c, st, t, thumb) {
  const got = t != null && state.rec.starAt >= 0 && t >= state.rec.starAt;
  const now = performance.now() / 1000;
  if (got) {
    c.strokeStyle = GOLD + '44';
    c.lineWidth = 1;
    starPath(c, st.x, st.y, 9, 0);
    c.stroke();
    return;
  }
  const r = thumb ? 16 : 10 + Math.sin(now * 3) * 1;
  c.save();
  c.shadowColor = GOLD;
  c.shadowBlur = 14;
  c.fillStyle = GOLD;
  starPath(c, st.x, st.y, r, thumb ? 0 : Math.sin(now * 1.5) * 0.25);
  c.fill();
  c.restore();
  c.fillStyle = '#fff8e0';
  starPath(c, st.x - 1.5, st.y - 1.5, r * 0.35, 0);
  c.fill();
}

const GLASS = '#9be8ff';
function drawGlass(c, ta, i, t, thumb) {
  const [ax, ay, bx, by] = ta.wall;
  const touches = t == null ? 0 : state.rec.tallyTouches[i].filter((k) => k <= t).length;
  const broken = t != null && state.rec.tallyBrokenAt[i] >= 0 && t >= state.rec.tallyBrokenAt[i];
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  if (broken) {
    line(c, ax, ay, ax + ux * 6, ay + uy * 6, WALL_H * 2, GLASS + '88');
    line(c, bx, by, bx - ux * 6, by - uy * 6, WALL_H * 2, GLASS + '88');
    c.setLineDash([2, 7]);
    line(c, ax, ay, bx, by, 1, GLASS + '44');
    c.setLineDash([]);
    return;
  }
  const hw = thumb ? 10 : 6;
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(uy, ux));
  c.fillStyle = GLASS + '40';
  c.strokeStyle = GLASS;
  c.lineWidth = 1.5;
  c.shadowColor = GLASS;
  c.shadowBlur = 8;
  c.fillRect(0, -hw, L, hw * 2);
  c.strokeRect(0, -hw, L, hw * 2);
  c.shadowBlur = 0;
  c.strokeStyle = '#ffffffaa';
  for (const f of [0.2, 0.3, 0.75]) {
    c.beginPath();
    c.moveTo(L * f, hw - 1);
    c.lineTo(L * f + hw * 1.6, -hw + 1);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = '#ffffff';
  c.lineWidth = 1.2;
  for (let k = 0; k < touches; k++) {
    const f = 0.3 + 0.4 * ((k * 0.618) % 1);
    const cx = ax + ux * L * f;
    const cy = ay + uy * L * f;
    c.beginPath();
    for (let j = 0; j < 5; j++) {
      const a = j * 1.3 + k;
      const r = 6 + ((j * 7 + k * 3) % 9);
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    c.stroke();
  }
  if (!thumb) {
    c.fillStyle = GLASS;
    c.font = '600 10px system-ui';
    c.fillText(`glass ${touches}/${ta.need}`, Math.min(ax, bx) - 20, Math.min(ay, by) - 6);
  }
}

function drawConveyor(c, s, col) {
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const ux = (s.bx - s.ax) / L;
  const uy = (s.by - s.ay) / L;
  beam(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 6, col, { shine: 0.3 });
  line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 - 1, '#15182c');
  const gap = 12;
  const off = ((performance.now() / 1000) * Math.abs(s.belt) * 0.25) % gap;
  const dir = Math.sign(s.belt);
  c.strokeStyle = col;
  c.lineWidth = 1.5;
  c.beginPath();
  for (let d = 8 + (dir > 0 ? off : gap - off); d < L - 8; d += gap) {
    const x = s.ax + ux * d;
    const y = s.ay + uy * d;
    c.moveTo(x - ux * 2.5 * dir - uy * 3, y - uy * 2.5 * dir + ux * 3);
    c.lineTo(x + ux * 2.5 * dir, y + uy * 2.5 * dir);
    c.lineTo(x - ux * 2.5 * dir + uy * 3, y - uy * 2.5 * dir - ux * 3);
  }
  c.stroke();
  for (const [x, y] of [[s.ax, s.ay], [s.bx, s.by]]) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#15182c';
    c.beginPath();
    c.arc(x, y, 1.8, 0, Math.PI * 2);
    c.fill();
  }
}

function drawBumper(c, p, col, t, glow) {
  const r = PART_TYPES.bumper.r;
  const lit = t != null && state.rec?.events.some((e) => e.kind === 'bump' && e.x === p.x && e.y === p.y && e.t <= t && t - e.t < 10);
  c.fillStyle = SHADOW;
  c.beginPath();
  c.arc(p.x + 3, p.y + 5, r, 0, Math.PI * 2);
  c.fill();
  if (glow || lit) {
    c.fillStyle = col + (lit ? '88' : '44');
    c.beginPath();
    c.arc(p.x, p.y, r + (lit ? 9 : 6), 0, Math.PI * 2);
    c.fill();
  }
  const g = c.createRadialGradient(p.x - 4, p.y - 4, 1, p.x, p.y, r);
  g.addColorStop(0, lit ? '#ffffff' : '#e8ecff');
  g.addColorStop(0.45, col);
  g.addColorStop(1, '#15182c');
  c.fillStyle = g;
  c.beginPath();
  c.arc(p.x, p.y, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = lit ? '#ffffff' : col;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(p.x, p.y, r - 4, 0, Math.PI * 2);
  c.stroke();
}

/** Draws a part a marble can strike through `body(bend)`, shivering and glowing while a strike rings on it. */
function strung(c, key, seg, width, body) {
  if (c !== ctx) return body(null);
  const bend = bendFor(key);
  tintUnder(c, seg, width, key, bend);
  body(bend);
  tintOver(c, seg, width, key, bend);
}

function drawTrampoline(c, s, col, key) {
  strung(c, key, s, PLANK_H * 2, (bend) => trampoline(c, s, col, bend));
}

function trampoline(c, s, col, bend) {
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const flip = s.bx - s.ax < 0 ? -1 : 1;
  const nx = (-(s.by - s.ay) / L) * flip;
  const ny = ((s.bx - s.ax) / L) * flip;
  const fx = (f, k) => [s.ax + (s.bx - s.ax) * f + nx * k, s.ay + (s.by - s.ay) * f + ny * k];
  const give = (f, k) => (bend ? bend(f) * flip * (1 - k / 11) : 0);
  line(c, ...fx(0.1, 11).map((v, i) => v + (i ? 5 : 3)), ...fx(0.9, 11).map((v, i) => v + (i ? 5 : 3)), 4, SHADOW);
  for (const f of [0.12, 0.88]) line(c, ...fx(f, give(f, 0)), ...fx(f, 11), 3, '#6b7299');
  line(c, ...fx(0.08, 11), ...fx(0.92, 11), 3, '#555c8a');
  c.strokeStyle = col;
  c.lineWidth = 1.5;
  c.beginPath();
  for (let i = 0; i <= 8; i++) {
    const f = 0.15 + (0.7 * i) / 8;
    const k = i % 2 ? 7 : 3;
    c.lineTo(...fx(f, k + give(f, k)));
  }
  c.stroke();
  if (bend) {
    strokeBent(c, s, bend, { width: PLANK_H * 2, color: col });
    strokeBent(c, s, bend, { width: 2, color: '#ffffffaa' });
  } else {
    line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2, col);
    line(c, s.ax, s.ay, s.bx, s.by, 2, '#ffffffaa');
  }
}

function drawPart(c, p, color, t, { locked = false, held = false, hover = false, invalid = false } = {}) {
  const col = invalid ? '#ff4466' : locked ? color + 'aa' : color;
  if (PART_TYPES[p.type].seesaw) return drawSeesaw(c, p, seesawAngle(p.id, p.angle, t), col, { glow: held || hover });
  const s = partSegment(p);
  if (held || hover) line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 8, invalid ? '#ff446655' : color + '44');
  if (p.type === 'trampoline') return drawTrampoline(c, s, col, p);
  if (s.kick) return drawBumper(c, p, col, t, held || hover);
  if (s.belt) return drawConveyor(c, s, col);
  strung(c, p, s, PLANK_H * 2 + 1, (bend) => {
    beam(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 1, col, { grain: true, shadow: !held, bend });
    const d = bend ? bend(0.5) / PART_TYPES[p.type].len : 0;
    c.fillStyle = '#0a0d1c';
    c.beginPath();
    c.arc(p.x - (s.by - s.ay) * d, p.y + (s.bx - s.ax) * d, 2.5, 0, Math.PI * 2);
    c.fill();
  });
}

/** An undone ghost rewinds: it runs back along its path as the trail retracts, over half a second. */
function drawRewind(c) {
  const fx = state.rewindFx;
  if (!fx || calm.matches) return;
  const p = (performance.now() - fx.start) / 500;
  if (p >= 1) return (state.rewindFx = null);
  const t = Math.round((1 - p * p) * (fx.rec.ticks - 1));
  const color = TAKE_COLORS[fx.i];
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 12;
  drawTrail(c, fx.rec, t + 1, color, 1 - p * 0.5, false, 3);
  c.restore();
  const [x, y] = recPos(fx.rec, t);
  c.globalAlpha = 1 - p;
  drawMarble(c, x, y, color, 'armed', spinAt(fx.rec, t), fx.i + 1);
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

function drawTrail(c, rec, upto, color, alpha = 1, dashed = false, width = 2) {
  const n = Math.min(upto, rec.ticks);
  if (n < 2) return;
  c.strokeStyle = color;
  c.globalAlpha = alpha;
  c.lineWidth = width;
  if (dashed) c.setLineDash([3, 5]);
  c.beginPath();
  c.moveTo(rec.frames[0], rec.frames[1]);
  for (let i = 1; i < n; i++) {
    const x = rec.frames[i * 2];
    const y = rec.frames[i * 2 + 1];
    if (Math.hypot(x - rec.frames[i * 2 - 2], y - rec.frames[i * 2 - 1]) > JUMP) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
}

function drawAfterimages(c, rec, t, color) {
  const [x0, y0] = recPos(rec, t);
  for (let k = 4; k >= 1; k--) {
    const tt = t - k * 5;
    if (tt < 0) continue;
    const [x, y] = recPos(rec, tt);
    if (Math.hypot(x - x0, y - y0) < 4 || Math.hypot(x - x0, y - y0) > JUMP * k * 5) continue;
    c.globalAlpha = 0.28 * (1 - k / 5);
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, y, R * (1 - k * 0.06), 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = 1;
}

function drawComet(c, rec, t) {
  const n = Math.min(t, rec.ticks - 1);
  const len = 36;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let i = Math.max(1, n - len); i <= n; i++) {
    if (Math.hypot(rec.frames[i * 2] - rec.frames[i * 2 - 2], rec.frames[i * 2 + 1] - rec.frames[i * 2 - 1]) > JUMP) continue;
    const k = 1 - (n - i) / len;
    c.strokeStyle = `rgba(190,205,255,${0.55 * k})`;
    c.lineWidth = 2 + k * (R * 1.2);
    c.beginPath();
    c.moveTo(rec.frames[(i - 1) * 2], rec.frames[(i - 1) * 2 + 1]);
    c.lineTo(rec.frames[i * 2], rec.frames[i * 2 + 1]);
    c.stroke();
  }
  c.restore();
}

function spinAt(rec, t) {
  if (!rec.spin) {
    rec.spin = new Float32Array(rec.ticks);
    for (let i = 1; i < rec.ticks; i++) {
      const dx = rec.frames[i * 2] - rec.frames[i * 2 - 2];
      rec.spin[i] = rec.spin[i - 1] + (Math.abs(dx) > JUMP ? 0 : dx / R);
    }
  }
  return rec.spin[Math.min(t, rec.ticks - 1)];
}

function drawMarble(c, x, y, color, kind, spin = 0, notches = 1) {
  if (kind !== 'unarmed') {
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    c.ellipse(x + 3, y + 6, R * 0.9, R * 0.6, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  if (kind === 'live') {
    const g = c.createRadialGradient(x - 3, y - 3, 1, x, y, R);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#b8c4ff');
    c.shadowColor = '#ffffff';
    c.shadowBlur = 10;
    c.fillStyle = g;
    c.fill();
    c.shadowBlur = 0;
    c.save();
    c.translate(x, y);
    c.rotate(spin);
    c.strokeStyle = '#7f8fe0aa';
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, R * 0.55, -0.4, 1.4);
    c.stroke();
    c.strokeStyle = '#ff9fe088';
    c.beginPath();
    c.arc(0, 0, R * 0.55, 2.7, 4.5);
    c.stroke();
    c.restore();
  } else if (kind === 'armed') {
    c.fillStyle = color + '66';
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#ffffffaa';
    c.beginPath();
    c.arc(x - 3.5, y - 3.5, 2.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath();
    for (let n = 0; n < notches; n++) {
      const a = spin + (n * Math.PI * 2) / notches;
      c.moveTo(x + Math.cos(a) * R * 0.2, y + Math.sin(a) * R * 0.2);
      c.lineTo(x + Math.cos(a) * R * 0.75, y + Math.sin(a) * R * 0.75);
    }
    c.stroke();
  } else {
    c.strokeStyle = color + 'aa';
    c.lineWidth = 1.5;
    c.setLineDash([3, 3]);
    c.stroke();
    c.setLineDash([]);
  }
}

function takeBadge(c, x, y, k) {
  c.fillStyle = '#0a0d1c';
  c.beginPath();
  c.arc(x, y, 5.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = TAKE_COLORS[k];
  c.font = '700 8px system-ui';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(k + 1), x, y + 0.5);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function takeMark(c, x, y, r, k) {
  c.beginPath();
  if (k % 4 === 0) c.arc(x, y, r, 0, Math.PI * 2);
  else if (k % 4 === 1) c.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else if (k % 4 === 2) {
    c.moveTo(x, y - r * 1.1);
    c.lineTo(x + r, y + r * 0.75);
    c.lineTo(x - r, y + r * 0.75);
  } else {
    c.moveTo(x, y - r * 1.15);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r * 1.15);
    c.lineTo(x - r, y);
  }
  c.fill();
}

function recPos(rec, t) {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
}

const placedLabels = [];
function label(c, x, y, text, color) {
  c.font = '600 11px system-ui';
  const w = c.measureText(text).width;
  const lx = x + 13 + w > W - 4 ? x - 13 - w : x + 13;
  let ly = y - 10;
  const step = ly < 60 ? 12 : -12;
  while (placedLabels.some((r) => lx < r.x + r.w && lx + w > r.x && Math.abs(ly - r.y) < 12)) ly += step;
  placedLabels.push({ x: lx, y: ly, w });
  c.fillStyle = color;
  c.fillText(text, lx, ly);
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
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, 34 * bar);
    ctx.fillRect(0, H - 34 * bar, W, 34 * bar);
    ctx.globalAlpha = bar;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px system-ui';
    ctx.fillText(state.clip ? `OVERDUB  ·  ${state.level.name}  ·  ¼ speed` : '🎬 ENCORE  ·  ¼ speed  ·  click to skip', 16, 22);
    ctx.globalAlpha = 1;
  }
}

/** Marks where the board's own labels sit, so ghost labels step around them. */
function reserveLabels(lv) {
  placedLabels.length = 0;
  const add = (x, y, w) => placedLabels.push({ x, y, w });
  for (const p of lv.plates || []) add(p.x + p.w / 2 - 6, p.y - 4, 14);
  for (const m of lv.mutes || []) add(m.x + m.w / 2 - 24, m.y + 42, 48);
  for (const gt of lv.gates || []) {
    const { x, y, align } = gateLabelAt(lv, gt.wall);
    const w = gateLabel(gt).length * 5.5;
    add({ center: x - w / 2, right: x - w, left: x }[align], y, w);
  }
  for (const { wall: [ax, ay, bx, by] } of lv.tallies || []) add(Math.min(ax, bx) - 20, Math.min(ay, by) - 6, 52);
  for (const z of lv.noBuild || []) add(z.x + z.w - 86, z.y + z.h - 6, 80);
  for (const f of lv.fans || []) add(f.x + 4, f.y + f.h - 5, 70);
  add(lv.goal.x + 4, lv.goal.y + 13, 34);
  for (const [ax, ay, bx, by] of lv.scaffold || []) if (Math.abs(by - ay) < Math.abs(bx - ax)) add((ax + bx) / 2 - 45, (ay + by) / 2 - 10, 90);
}

const LIVE_LIGHT = '#c4d0ff';

/** Lights the board: a pool round each marble in its take colour, and the goal beacon by how near the live marble is. */
function lightScene(c, t) {
  const lights = [];
  const add = (x, y, color, a, r) => lights.push({ x, y, color, a, r });
  const lv = state.level;
  if (t == null) {
    state.committed.forEach((take, i) => add(...recPos(take.rec, state.peek ?? take.rec.ticks), TAKE_COLORS[i], 0.12, 90));
    add(lv.spout.x, lv.spout.y, LIVE_LIGHT, 0.14, 110);
    drawAtmosphere(c, lv, lights, 0);
    return;
  }
  state.committed.forEach((take, i) => {
    const mt = mutedAt(i);
    if (mt >= 0 && t >= mt) return;
    const armed = state.rec.armedAt[i] >= 0 && t >= state.rec.armedAt[i];
    add(...recPos(take.rec, t), TAKE_COLORS[i], armed ? 0.26 : 0.08, 100);
  });
  const [x, y] = recPos(state.rec, t);
  add(x, y, LIVE_LIGHT, 0.3, 130);
  const reached = state.rec.success && t >= state.rec.successTick;
  drawAtmosphere(c, lv, lights, reached ? 1 : goalNear(lv.goal, x, y));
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
      drawPart(ctx, p, TAKE_COLORS[i], t, { locked: true });
      takeBadge(ctx, p.x, p.y, i);
    }
  });

  if (state.mode === 'build') {
    const peek = state.peek;
    const sweep = keepSweep();
    state.committed.forEach((take, i) => {
      drawTrail(ctx, take.rec, take.rec.ticks, TAKE_COLORS[i], 0.6, true);
      let at = peek ?? take.rec.ticks;
      if (sweep?.i === i && peek == null) {
        at = Math.round(sweep.p * (take.rec.ticks - 1));
        ctx.save();
        ctx.shadowColor = TAKE_COLORS[i];
        ctx.shadowBlur = 14;
        drawTrail(ctx, take.rec, at + 1, TAKE_COLORS[i], sweep.fade, false, 4);
        ctx.restore();
      }
      const [x, y] = recPos(take.rec, at);
      if (peek != null) drawAfterimages(ctx, take.rec, peek, TAKE_COLORS[i]);
      drawMarble(ctx, x, y, TAKE_COLORS[i], 'armed', peek == null ? 0 : spinAt(take.rec, peek), i + 1);
      label(ctx, x, y, `ghost ${i + 1}`, TAKE_COLORS[i]);
    });
    drawRewind(ctx);
    if (peek != null && state.lastRec) {
      const [x, y] = recPos(state.lastRec, peek);
      drawMarble(ctx, x, y, LIVE, 'unarmed');
      label(ctx, x, y, 'last run', '#aab3e0');
    }
  }

  for (const p of state.current) {
    const held = state.held?.part === p;
    drawPart(ctx, p, TAKE_COLORS[k], t, { held, hover: state.hover === p || state.selected === p, invalid: held && !placeable(p) });
  }

  if (state.mode === 'build' && state.hint?.take === takeIndex()) drawHint(ctx);

  if (coachStep() === 'place' && !state.held) {
    const p = state.level.solution[0][0];
    const sg = partSegment(p);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 250);
    ctx.setLineDash([6, 6]);
    line(ctx, sg.ax, sg.ay, sg.bx, sg.by, PLANK_H * 2 + 2, `rgba(79,209,255,${0.25 + 0.35 * pulse})`);
    ctx.setLineDash([]);
    ctx.font = '600 13px system-ui';
    ctx.fillStyle = '#4fd1ff';
    ctx.fillText('drag a plank here ↓', sg.ax - 10, Math.min(sg.ay, sg.by) - 14);
  }

  if (state.mode === 'build' && state.lockedHover) {
    const { part, take } = state.lockedHover;
    ctx.font = '600 12px system-ui';
    ctx.fillStyle = TAKE_COLORS[take];
    ctx.fillText(`🔒 locked (take ${take + 1})`, part.x + 10, part.y - 14);
  }

  if (state.mode === 'build') {
    if (state.lastRec) drawTrail(ctx, state.lastRec, state.lastRec.ticks, LIVE, 0.3, true);
    drawMarble(ctx, lv.spout.x, lv.spout.y, LIVE, 'live');
    return;
  }

  const rec = state.rec;
  state.committed.forEach((take, i) => {
    const mt = mutedAt(i);
    const muted = mt >= 0 && t >= mt;
    drawTrail(ctx, take.rec, muted ? mt : t, TAKE_COLORS[i], 0.35);
    const [x, y] = recPos(take.rec, t);
    const armed = rec.armedAt[i] >= 0 && t >= rec.armedAt[i];
    if (muted) {
      drawMutedGhost(ctx, x, y, i, t - mt, spinAt(take.rec, t));
      return;
    }
    if (armed) drawAfterimages(ctx, take.rec, t, TAKE_COLORS[i]);
    drawMarble(ctx, x, y, TAKE_COLORS[i], armed ? 'armed' : 'unarmed', spinAt(take.rec, t), i + 1);
    if (armed) label(ctx, x, y, `ghost ${i + 1}`, TAKE_COLORS[i]);
  });
  drawTrail(ctx, rec, t, LIVE, 0.35);
  drawComet(ctx, rec, t);
  const [x, y] = recPos(rec, t);
  drawMarble(ctx, x, y, LIVE, 'live', spinAt(rec, t));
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
  ['plates', (lv) => [lv.plates[0].x + lv.plates[0].w / 2, lv.plates[0].y, plateTip(lv, lv.plates[0].id)]],
];

function delayTip(g) {
  const d = delayText(g.delay);
  const plate = g.opensWhen.length ? `plate ${g.opensWhen.join(' + ')}` : 'its plate';
  return [...mid(g.wall), `This gate hears ${plate} ${d} late: it opens and shuts ${d} after the plate does. Watch each press travel along it.`];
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
const PIECE_NAMES = { scaffold: 'scaffolding', fans: 'fan', portals: 'portals', tallies: 'glass', belts: 'belt', seesaws: 'fixed seesaw', mutes: 'mute pad', delay: 'delay gate', plates: 'plate + gate' };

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
  const fade = Math.min(1, since / 24);
  if (fade < 1) {
    c.globalAlpha = 1 - fade;
    drawMarble(c, x, y, TAKE_COLORS[i], 'armed', spin, i + 1);
  }
  c.globalAlpha = 0.35 * fade;
  drawMarble(c, x, y, TAKE_COLORS[i], 'unarmed');
  c.globalAlpha = 1;
  if (since < 90) label(c, x, y, `ghost ${i + 1} muted`, TAKE_COLORS[i]);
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
  const n = state.level.takes;
  const k = takeIndex();
  const plan = planning();
  const rec = plan ? null : state.rec;
  const span = plan ? planSpan() : rec?.ticks || 0;
  const t = plan ? state.peek ?? 0 : rec ? state.tick : 0;
  const f = span > 1 ? Math.min(1, t / (span - 1)) : 0;
  const a0 = -Math.PI / 2;
  const at = (v) => a0 + (Math.PI * 2 * v) / Math.max(1, span - 1);
  const radius = (i) => (n === 1 ? 40 : 18 + (i * 34) / (n - 1));
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const r = radius(i);
    const color = i === k ? LIVE : TAKE_COLORS[i];
    c.lineWidth = 5;
    c.setLineDash(i > k ? [2, 6] : []);
    c.strokeStyle = i > k ? '#ffffff22' : `${TAKE_COLORS[i]}40`;
    c.beginPath();
    c.arc(S / 2, S / 2, r, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    if (i > k || !span || (i === k && !rec)) continue;
    let from = 0;
    let to = t;
    if (i < k) {
      const armed = rec ? rec.armedAt[i] : 0;
      const muted = rec ? mutedAt(i) : -1;
      if (armed < 0 || t < armed) continue;
      from = armed;
      to = muted >= 0 ? Math.min(t, muted) : t;
      const since = t - armed;
      if (rec && state.mode === 'run' && since < 30) {
        c.shadowColor = color;
        c.shadowBlur = 12 * (1 - since / 30);
      }
    }
    if (to <= from) continue;
    c.strokeStyle = color;
    c.beginPath();
    c.arc(S / 2, S / 2, r, at(from), at(to));
    c.stroke();
    c.shadowBlur = 0;
  }
  if (!span) return;
  const a = a0 + Math.PI * 2 * f;
  c.strokeStyle = '#ffffffcc';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(S / 2 + Math.cos(a) * 8, S / 2 + Math.sin(a) * 8);
  c.lineTo(S / 2 + Math.cos(a) * (radius(n - 1) + 5), S / 2 + Math.sin(a) * (radius(n - 1) + 5));
  c.stroke();
}

// ---------- audio ----------

const SCALES = [
  [0, 2, 4, 7, 9],
  [0, 3, 5, 7, 10],
  [0, 2, 5, 7, 9],
  [0, 2, 4, 7, 11],
];
const ROOTS = [196, 220, 174.6, 233.1, 207.7, 246.9];
const BED_GAIN = 0.022;

/** One instrument per take, so kept takes layer up like a loop pedal. */
const VOICES = [
  { partials: [['sine', 1, 1], ['triangle', 2, 0.25]], decay: 0.5, octave: 0, lp: 2200 },
  { partials: [['sine', 1, 1], ['sine', 4, 0.35], ['sine', 9.9, 0.08]], decay: 0.35, octave: -1, lp: 3000 },
  { partials: [['sine', 1, 0.8], ['sine', 2.76, 0.4], ['sine', 5.4, 0.18]], decay: 1.5, octave: 1, lp: 6000 },
  { partials: [['sawtooth', 1, 0.5], ['sine', 1, 0.6]], decay: 0.4, octave: -1, lp: 1100 },
];

const audio = {
  ctx: null,
  out: null,
  muted: load('overdub.muted', 0, (v) => v === 0 || v === 1) === 1,
  unlock() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const c = this.ctx;
    this.out = c.createGain();
    this.out.gain.value = 0.8;
    const verb = c.createConvolver();
    const len = c.sampleRate * 1.6;
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    verb.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.22;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.connect(c.destination);
    this.tap = c.createMediaStreamDestination();
    limiter.connect(this.tap);
    this.out.connect(limiter);
    this.out.connect(verb).connect(wet).connect(limiter);
  },
  setMuted(m) {
    this.muted = m;
    save('overdub.muted', m ? 1 : 0);
    $('mute').textContent = m ? '🔇' : '🔊';
    if (m) this.bedStop(0.2);
    else if (state.mode === 'run' && !state.paused) this.bedSync(state.tick);
  },
  /** A low drone in the board's key under a run; each ghost that arms adds a tone and opens it up. */
  bedStart() {
    if (!this.ctx || this.muted || state.attract || this.bed) return;
    const c = this.ctx;
    const now = c.currentTime;
    const k = Math.max(0, state.levelIndex);
    const root = ROOTS[k % ROOTS.length] / 2;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(BED_GAIN, now + 1.2);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    lp.connect(gain).connect(this.out);
    this.bed = { gain, lp, oscs: [], root, scale: SCALES[k % SCALES.length], armed: new Set() };
    this.bedTone(root, 'sine', 1);
    this.bedTone(root * 1.003, 'triangle', 0.4);
    this.bedTone(root * 1.5, 'sine', 0.35);
  },
  bedTone(f, type, amp, attack = 0) {
    const c = this.ctx;
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    if (attack) {
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(amp, now + attack);
    } else g.gain.value = amp;
    o.connect(g).connect(this.bed.lp);
    o.start(now);
    this.bed.oscs.push(o);
  },
  bedArm(i) {
    const b = this.bed;
    if (!b || b.armed.has(i)) return;
    const now = this.ctx.currentTime;
    b.armed.add(i);
    this.bedTone(b.root * Math.pow(2, (b.scale[(2 + 2 * i) % 5] + 12) / 12), 'sine', 0.5, 0.8);
    b.lp.frequency.setTargetAtTime(380 + 320 * b.armed.size, now, 0.4);
    b.gain.gain.setTargetAtTime(BED_GAIN * (1 + 0.3 * b.armed.size), now, 0.5);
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
  bedStop(fade = 0.8) {
    const b = this.bed;
    if (!b) return;
    this.bed = null;
    const now = this.ctx.currentTime;
    b.gain.gain.cancelScheduledValues(now);
    b.gain.gain.setTargetAtTime(0.0001, now, fade / 4);
    for (const o of b.oscs) o.stop(now + fade + 0.2);
  },
  /** Keeping a take: three quick rising notes in that take's voice. */
  keep(i, down = false) {
    const xs = down ? [0.3, 0.55, 0.75] : [0.75, 0.55, 0.3];
    xs.forEach((x, k) => setTimeout(() => this.note(W * x, 0.5, { voice: i, gain: 0.6 }), 80 * k));
  },
  /** A note in the take's voice, pitched by x; a struck part (`len`, its ringing length in px) plucks it like a string instead, shorter ringing higher. */
  note(x, velocity, { bright = false, gain = 1, octave = 0, voice = takeIndex(), len = 0 } = {}) {
    if (!this.ctx || this.muted || state.attract) return;
    const c = this.ctx;
    const vc = VOICES[voice % VOICES.length];
    const k = Math.max(0, state.levelIndex);
    const scale = SCALES[k % SCALES.length];
    const root = ROOTS[k % ROOTS.length];
    const step = len ? Math.max(0, Math.min(9, 2 + Math.round(5 * Math.log2(150 / len)))) : Math.floor((1 - x / W) * 10);
    const semis = scale[step % 5] + 12 * (Math.floor(step / 5) + octave + vc.octave);
    const f = root * Math.pow(2, semis / 12) * (bright ? 2 : 1);
    const now = c.currentTime;
    const v = Math.min(0.2, velocity / 2500) * gain;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(v + 0.0001, now + (len ? 0.003 : 0.006));
    const decay = (bright ? Math.max(1.1, vc.decay) : vc.decay) * (len ? Math.max(0.8, Math.min(1.3, Math.sqrt(len / 90))) : 1);
    env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    const cutoff = bright ? vc.lp * 1.9 : vc.lp;
    lp.frequency.value = cutoff;
    if (len) {
      lp.frequency.setValueAtTime(Math.min(14000, cutoff * 3.5), now);
      lp.frequency.setTargetAtTime(cutoff, now + 0.004, 0.06);
    }
    const pan = c.createStereoPanner();
    pan.pan.value = Math.max(-0.8, Math.min(0.8, (x / W) * 1.6 - 0.8));
    for (const [type, mult, amp] of vc.partials) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      if (len) {
        o.frequency.setValueAtTime(f * mult * 1.02, now);
        o.frequency.exponentialRampToValueAtTime(f * mult, now + 0.045);
      }
      g.gain.value = amp;
      o.connect(g).connect(lp);
      o.start(now);
      o.stop(now + decay + 0.1);
    }
    if (len) {
      if (!this.pick) {
        const n = Math.floor(c.sampleRate * 0.015);
        this.pick = c.createBuffer(1, n, c.sampleRate);
        const d = this.pick.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      }
      const src = c.createBufferSource();
      src.buffer = this.pick;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(9000, f * 3);
      bp.Q.value = 3;
      const pg = c.createGain();
      pg.gain.value = 0.6;
      src.connect(bp).connect(pg).connect(lp);
      src.start(now);
    }
    lp.connect(env).connect(pan).connect(this.bus(voice));
  },
  /** One gain per voice between its notes and the mix, so a muted ghost's voice can be cut. */
  bus(voice) {
    this.buses ||= [];
    if (!this.buses[voice]) {
      const c = this.ctx;
      const bus = c.createGain();
      bus.connect(this.out);
      const send = c.createGain();
      send.gain.value = 0;
      const delay = c.createDelay(1);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      const fb = c.createGain();
      fb.gain.value = 0;
      bus.connect(send).connect(delay).connect(lp).connect(this.out);
      lp.connect(fb).connect(delay);
      const wow = c.createOscillator();
      const depth = c.createGain();
      wow.frequency.value = 0.3;
      depth.gain.value = 0.0015;
      wow.connect(depth).connect(delay.delayTime);
      wow.start();
      bus.echo = { send, delay, lp, fb };
      this.buses[voice] = bus;
    }
    return this.buses[voice];
  },
  /** Sets each take's tape-echo send for a run: older ghosts sit further back, the live take is dry. */
  mixFor(live) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (let v = 0; v <= live; v++) {
      const { send, delay, lp, fb } = this.bus(v).echo;
      const e = echoSend(live - v);
      send.gain.setTargetAtTime(e.wet, now, 0.05);
      delay.delayTime.setTargetAtTime(e.time, now, 0.05);
      lp.frequency.setTargetAtTime(e.lp, now, 0.05);
      fb.gain.setTargetAtTime(e.feedback, now, 0.05);
    }
  },
  /** Cuts a voice mid-note with a soft thump and a falling blip, then lets it back in for later runs. */
  cut(x, voice) {
    if (!this.ctx || this.muted || state.attract) return;
    const c = this.ctx;
    const now = c.currentTime;
    const g = this.bus(voice).gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + 0.05);
    g.setValueAtTime(0, now + 0.6);
    g.linearRampToValueAtTime(1, now + 0.7);
    const pan = c.createStereoPanner();
    pan.pan.value = Math.max(-0.8, Math.min(0.8, (x / W) * 1.6 - 0.8));
    pan.connect(this.out);
    const o = c.createOscillator();
    const env = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420, now);
    o.frequency.exponentialRampToValueAtTime(70, now + 0.18);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.12, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    o.connect(env).connect(pan);
    o.start(now);
    o.stop(now + 0.25);
    const noise = c.createBufferSource();
    const len = Math.floor(c.sampleRate * 0.12);
    noise.buffer = c.createBuffer(1, len, c.sampleRate);
    const d = noise.buffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const ng = c.createGain();
    ng.gain.value = 0.1;
    noise.connect(lp).connect(ng).connect(pan);
    noise.start(now);
  },
};
$('mute').onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
};
audio.setMuted(audio.muted);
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

function playEvents(t) {
  if (t < fxLastT) {
    fxCooldown.clear();
    clearRings();
  }
  fxLastT = t;
  const emit = (ev, gain, color = LIVE, src = 'live') => {
    if (!fxReady(`${src}:${ev.kind}:${ev.echo ?? ""}`, t)) return;
    if (state.attract) pulseTitle(ev.x, src === 'live' ? TAKE_COLORS[takeIndex()] : color);
    const voice = src === 'live' ? takeIndex() : src;
    const pluck = (who, rec, types) => {
      const cand = struck(ev.x, ev.y, strings(who, rec, ev.t).filter((s) => types.includes(s.type)));
      if (!cand) return 0;
      strike(cand, ev.x, ev.y, ev.v, TAKE_COLORS[who]);
      return stringLength(cand, ev.x, ev.y);
    };
    const ownRec = src === 'live' ? state.rec : state.committed[src].rec;
    if (ev.kind === 'hit') {
      audio.note(ev.x, ev.v, { gain, voice, len: pluck(voice, ownRec, ['plank', 'long', 'seesaw']) });
      sparks(ev.x, ev.y, color, Math.min(14, 3 + ev.v / 60), Math.min(260, 60 + ev.v * 0.25));
    } else if (ev.kind === 'echo-hit') {
      audio.note(ev.x, 900, { bright: true, gain, voice: ev.echo });
      const c = TAKE_COLORS[ev.echo];
      sparks(ev.x, ev.y, c, 18, 300);
      ring(ev.x, ev.y, c, 50);
      kick(Math.min(9, 3 + ev.v / 150), c, 0.5);
    } else if (ev.kind === 'ghost-seesaw') {
      audio.note(ev.x, 1200, { octave: -1, gain, voice: ev.echo, len: pluck(ev.echo, state.rec, ['seesaw']) });
      const c = TAKE_COLORS[ev.echo];
      sparks(ev.x, ev.y, c, 20, 320);
      ring(ev.x, ev.y, c, 60);
      kick(Math.min(10, 4 + ev.v / 120), c, 0.45);
    } else if (ev.kind === 'bounce') {
      const len = pluck(voice, ownRec, ['trampoline']);
      audio.note(ev.x, ev.v * 1.5, { bright: true, octave: len ? 0 : 1, gain, voice, len });
      sparks(ev.x, ev.y, '#ff9fe0', 10, 220);
      ring(ev.x, ev.y, '#ff9fe0', 30);
    } else if (ev.kind === 'portal') {
      audio.note(ev.x, 800, { octave: -1, gain: gain * 0.8, voice });
      audio.note(ev.tx, 800, { bright: true, gain: gain * 0.6, voice });
      ring(ev.x, ev.y, PORTAL_COLORS[ev.pair % PORTAL_COLORS.length], 30);
      ring(ev.tx, ev.ty, PORTAL_COLORS[ev.pair % PORTAL_COLORS.length], 36);
      sparks(ev.tx, ev.ty, color === LIVE ? '#d9c8ff' : color, 10, 200);
    } else if (ev.kind === 'bump') {
      audio.note(ev.x, 1100, { bright: true, gain, voice });
      sparks(ev.x, ev.y, '#ffffff', 10, 260);
      ring(ev.x, ev.y, '#ffffff', 34);
      kick(2);
    } else if (ev.kind === 'star') {
      [7, 12].forEach((s, i) => setTimeout(() => audio.note(W * (0.3 + 0.2 * i), 900, { bright: true, octave: 1 }), i * 70));
      sparks(ev.x, ev.y, GOLD, 16, 240);
      ring(ev.x, ev.y, GOLD, 40);
    } else if (ev.kind === 'tally-touch') {
      audio.note(ev.x, 700, { bright: true, octave: 1, gain: 0.6 });
      sparks(ev.x, ev.y, GLASS, 8, 180);
    } else if (ev.kind === 'break') {
      [0, 3, 7, 10, 14].forEach((s, i) => setTimeout(() => audio.note(W * (0.2 + 0.12 * i), 1000, { bright: true, octave: 1 }), i * 35));
      const [ax, ay, bx, by] = state.level.tallies[ev.tally].wall;
      for (let k = 0; k <= 6; k++) sparks(ax + ((bx - ax) * k) / 6, ay + ((by - ay) * k) / 6, k % 2 ? '#ffffff' : GLASS, 7, 260);
      ring(ev.x, ev.y, GLASS, 70);
      kick(7, GLASS, 0.5);
    } else if (ev.kind === 'mute') {
      const c = TAKE_COLORS[ev.echo];
      audio.cut(ev.x, ev.echo);
      puff(ev.x, ev.y, c);
      ring(ev.x, ev.y, c, 34);
      sparks(ev.x, ev.y, c, 8, 90);
      const m = (state.level.mutes || []).find((p) => p.take === ev.echo);
      if (m) ring(m.x + m.w / 2, m.y + m.h / 2, c, Math.max(m.w, m.h) / 2 + 10);
    } else if (ev.kind === 'goal') {
      [0, 4, 7, 12].forEach((s, i) => setTimeout(() => audio.note(W - (s / 12) * W * 0.5, 600, { bright: true }), i * 90));
      const g = state.level.goal;
      confetti(g.x + g.w / 2, g.y + g.h / 2, ['#7dff9a', '#ffffff', ...TAKE_COLORS]);
      ring(g.x + g.w / 2, g.y + g.h / 2, '#7dff9a', 90);
      kick(6, '#7dff9a', 0.6);
    }
  };
  if (t === 0 && !state.encore) {
    audio.bedStart();
    audio.mixFor(takeIndex());
  }
  for (const ev of state.rec.events) if (ev.t === t) emit(ev, 1);
  state.committed.forEach((take, i) => {
    const armedAt = state.rec.armedAt[i];
    if (armedAt < 0 || t < armedAt) return;
    if (mutedAt(i) >= 0 && t > mutedAt(i)) return;
    if (t === armedAt) {
      const [x, y] = recPos(take.rec, t);
      ring(x, y, TAKE_COLORS[i], 28);
      audio.bedArm(i);
    }
    for (const ev of take.rec.events) if (ev.t === t && (ev.kind === 'hit' || ev.kind === 'portal' || ev.kind === 'bounce' || ev.kind === 'bump')) emit(ev, 0.7, TAKE_COLORS[i], i);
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

// ---------- clips ----------

const CLIP_TYPE = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t));

function clipSupported() {
  return !!(CLIP_TYPE && canvas.captureStream);
}

const POSTER_FOOT = 84;

/** The solved machine as one still: the board at the winning run's last tick with every take's whole path. */
function drawPoster(c) {
  const { n, takes, stars } = score();
  const rec = state.rec;
  const t = rec.ticks - 1;
  reserveLabels(state.level);
  drawBase(c, t);
  lightScene(c, t);
  state.committed.forEach((take, i) => {
    for (const p of take.parts) {
      drawPart(c, p, TAKE_COLORS[i], t, { locked: true });
      takeBadge(c, p.x, p.y, i);
    }
  });
  for (const p of state.current) drawPart(c, p, TAKE_COLORS[takeIndex()], t);
  const paths = state.committed.map((take, i) => [take.rec, TAKE_COLORS[i], mutedAt(i) >= 0 ? mutedAt(i) : take.rec.ticks]).concat([[rec, LIVE, rec.ticks]]);
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [r, color, upto] of paths) {
    c.shadowColor = color;
    c.shadowBlur = 8;
    drawTrail(c, r, upto, color, 0.85);
  }
  c.restore();
  paths.forEach(([r, color, upto], i) => {
    const [x, y] = recPos(r, upto);
    if (i === paths.length - 1) drawMarble(c, x, y, LIVE, 'live');
    else if (upto < r.ticks) drawMarble(c, x, y, color, 'unarmed');
    else drawMarble(c, x, y, color, 'armed', 0, i + 1);
  });
  c.fillStyle = '#070914';
  c.fillRect(0, H, W, POSTER_FOOT);
  c.fillStyle = '#2e3566';
  c.fillRect(0, H, W, 1);
  c.fillStyle = '#e8ebff';
  c.font = '800 15px system-ui';
  c.fillText('O V E R D U B', 24, H + 32);
  c.font = '700 22px system-ui';
  c.fillText(state.level.name, 24, H + 62);
  const seconds = (rec.successTick * DT).toFixed(2);
  const facts = `${takes} take${takes > 1 ? 's' : ''}  ·  ${n} part${n === 1 ? '' : 's'}  ·  ${seconds}s`;
  c.textAlign = 'right';
  c.font = '600 14px system-ui';
  c.fillStyle = '#aab3e0';
  c.fillText(facts, W - 24, H + 62);
  c.font = '700 20px system-ui';
  c.fillStyle = '#ffd166';
  c.fillText('★'.repeat(stars), W - 24 - 18 * (3 - stars), H + 34);
  c.fillStyle = '#ffd16633';
  c.fillText('★'.repeat(3 - stars), W - 24, H + 34);
  c.textAlign = 'left';
  c.font = '800 15px system-ui';
  let x = 56 + c.measureText('O V E R D U B').width;
  paths.forEach((_, i) => {
    const last = i === paths.length - 1;
    const color = last ? LIVE : TAKE_COLORS[i];
    c.fillStyle = color;
    takeMark(c, x, H + 27, 4.5, i);
    c.font = '600 12px system-ui';
    const text = last ? (paths.length > 1 ? `take ${i + 1} (live)` : 'the marble') : `ghost ${i + 1}`;
    c.fillText(text, x + 9, H + 31);
    x += c.measureText(text).width + 30;
  });
}

function savePoster() {
  const out = document.createElement('canvas');
  out.width = W * 2;
  out.height = (H + POSTER_FOOT) * 2;
  const c = out.getContext('2d');
  c.scale(2, 2);
  drawPoster(c);
  out.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `overdub-${state.custom ? 'custom' : state.level.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    notify('Poster saved.');
  }, 'image/png');
}

/** Records the winning take replayed in full, then its encore, and downloads it as a .webm. */
function recordClip() {
  const stream = canvas.captureStream(60);
  for (const track of audio.tap?.stream.getAudioTracks() || []) stream.addTrack(track);
  const recorder = new MediaRecorder(stream, { mimeType: CLIP_TYPE, videoBitsPerSecond: 6e6 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
    a.download = `overdub-${state.custom ? 'custom' : state.level.id}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    notify('Clip saved.');
  };
  state.clip = { recorder, stage: 'run' };
  clearFx();
  recorder.start();
  replay();
  notify('Recording a clip…');
}

function cancelClip() {
  if (!state.clip) return;
  state.clip.recorder.onstop = null;
  state.clip.recorder.stop();
  state.clip = null;
}

/** Advances the clip after a run ends; true while the clip still needs the screen. */
function clipNext() {
  const clip = state.clip;
  if (clip.stage === 'run' && decisiveMoment(state.rec)) {
    clip.stage = 'encore';
    startEncore();
    return true;
  }
  state.clip = null;
  setTimeout(() => clip.recorder.state === 'recording' && clip.recorder.stop(), 700);
  return false;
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
  const lanes = $('tl-lanes');
  const w = lanes.clientWidth;
  const h = lanes.clientHeight;
  lanes.width = w * DPR;
  lanes.height = h * DPR;
  const c = lanes.getContext('2d');
  c.scale(DPR, DPR);
  const plan = !state.rec;
  const rec = state.rec;
  const recs = state.committed.map((t) => t.rec).concat(plan ? (state.lastRec ? [state.lastRec] : []) : [rec]);
  const rowH = h / recs.length;
  const span = Math.max(1, (plan ? planSpan() : rec.ticks) - 1);
  recs.forEach((r, k) => {
    const y = (k + 0.5) * rowH;
    const color = TAKE_COLORS[k % TAKE_COLORS.length];
    c.fillStyle = `${color}22`;
    c.fillRect(0, y - 0.5, w, 1);
    const from = !plan && k < recs.length - 1 && rec.armedAt[k] >= 0 ? rec.armedAt[k] : 0;
    const until = !plan && k < recs.length - 1 && mutedAt(k) >= 0 ? mutedAt(k) : span;
    let lastX = -Infinity;
    for (const ev of r.events) {
      if (!LANE_KINDS.has(ev.kind) || ev.t > until) continue;
      const x = (ev.t / span) * w;
      if (x - lastX < 4) continue;
      lastX = x;
      const loud = Math.min(1, (ev.v || 600) / 900);
      c.globalAlpha = ev.t < from ? 0.25 : 0.5 + 0.5 * loud;
      c.fillStyle = color;
      takeMark(c, x, y, 1 + Math.min(rowH / 2 - 0.5, 1.5 + 2 * loud), k);
    }
    c.globalAlpha = 1;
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
  rec.armedAt.forEach((t, i) => t >= 0 && add(t, TAKE_COLORS[i], 'arm', `ghost ${i + 1} turns solid`));
  const seen = new Set();
  for (const ev of rec.events) {
    const key = `${ev.kind}:${ev.echo ?? ''}:${Math.floor(ev.t / 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (ev.kind === 'echo-hit') add(ev.t, TAKE_COLORS[ev.echo], '', `ghost ${ev.echo + 1} hits you`);
    else if (ev.kind === 'ghost-seesaw') add(ev.t, TAKE_COLORS[ev.echo], '', `ghost ${ev.echo + 1} slams a seesaw`);
    else if (ev.kind === 'break') add(ev.t, GLASS, '', 'glass breaks');
    else if (ev.kind === 'mute') add(ev.t, TAKE_COLORS[ev.echo], '', `ghost ${ev.echo + 1} muted`);
    else if (ev.kind === 'star') add(ev.t, GOLD, '', 'star');
    else if (ev.kind === 'goal') add(ev.t, '#7dff9a', '', 'goal');
    else if (ev.kind === 'portal' && ev.echo == null) add(ev.t, PORTAL_COLORS[ev.pair % PORTAL_COLORS.length], '', 'portal');
  }
}

const planning = () => state.mode === 'build' && !state.demo && state.committed.length > 0;
const planSpan = () => Math.max(state.lastRec?.ticks || 0, ...state.committed.map((t) => t.rec.ticks));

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

function showShare(url = shareLink(), title = state.custom ? 'Share this board' : 'Share these takes') {
  if (!url) return;
  navigator.clipboard?.writeText(url).catch(() => {});
  const under = $('card').hidden ? null : { html: $('card-text').innerHTML, buttons: [...$('card-buttons').children] };
  const close = () => {
    if (!under) return hideCard();
    $('card-text').innerHTML = under.html;
    $('card-buttons').replaceChildren(...under.buttons);
    placeCard();
  };
  showCard(`<b>${title}</b><br><input id="share-url" readonly value="${url}"><div class="meta">${navigator.clipboard ? 'Copied to the clipboard.' : 'Copy the link above.'}</div>`, [['Close', close, true]]);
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
  g.fillStyle = '#0a0d1c';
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

/** Hovering a solved card plays the player's machine in its thumbnail, every take's marble at once. */
function playCard(card, level, machine) {
  const recs = machineRecs(level, machine);
  const img = card.querySelector('img');
  if (!recs || calm.matches || card.querySelector('.card-run')) return;
  const S = 0.5;
  const base = document.createElement('canvas');
  base.width = W * S;
  base.height = H * S;
  const bg = base.getContext('2d');
  bg.scale(S, S);
  bg.fillStyle = '#0a0d1c';
  bg.fillRect(0, 0, W, H);
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(bg, null, true);
  Object.assign(state, { level: saved, committed });
  machine.forEach((parts, k) => parts.forEach((p, j) => drawPart(bg, { ...p, id: `run${k}-${j}` }, TAKE_COLORS[k], null)));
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
    if (!cv.isConnected) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    g.scale(S, S);
    g.lineCap = 'round';
    recs.forEach((r, k) => {
      const color = k === recs.length - 1 ? LIVE : TAKE_COLORS[k];
      const at = Math.min(t, r.ticks - 1);
      drawTrail(g, r, at + 1, color, 0.5, false, 5);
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

/** A solved board's card shows the player's own last winning machine: its parts and every take's path. */
function machineThumbnail(i, machine) {
  const level = LEVELS[i];
  const key = `machine:${level.id}`;
  const sig = JSON.stringify(machine);
  if (thumbs.get(key)?.sig === sig) return thumbs.get(key).url;
  const recs = machineRecs(level, machine);
  if (!recs) return null;
  const [c, g] = thumbCanvas();
  const { level: saved, committed } = state;
  state.level = level;
  state.committed = [];
  drawBase(g, null, true);
  Object.assign(state, { level: saved, committed });
  machine.forEach((parts, k) => parts.forEach((p, j) => drawPart(g, { ...p, id: `thumb${k}-${j}` }, TAKE_COLORS[k], null)));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  recs.forEach((r, k) => {
    const color = k === recs.length - 1 ? LIVE : TAKE_COLORS[k];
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
      if (t && Math.hypot(x - r.frames[t * 2 - 2], y - r.frames[t * 2 - 1]) > JUMP) g.moveTo(x, y);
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
  if (state.clip) {
    cancelClip();
    notify('Clip cancelled.');
  }
  if (state.demo) stopDemo();
  if (state.encore) endEncore();
  if (state.mode === 'run' && !state.paused) {
    state.paused = true;
    audio.bedStop(0.3);
    renderChrome();
  }
  const grid = $('select-grid');
  grid.innerHTML = '';
  LEVELS.forEach((l, i) => {
    const b = document.createElement('button');
    b.className = 'board-card' + (state.solved.has(l.id) ? ' solved' : '') + (i === state.levelIndex ? ' current' : '');
    const best = state.best[l.id];
    const takes = `${l.takes} take${l.takes > 1 ? 's' : ''}`;
    const stars = best?.stars || (state.solved.has(l.id) ? 1 : 0);
    b.title = l.name;
    const diff = l.difficulty ? `<span class="diff" title="Difficulty ${l.difficulty} of 5" aria-label="Difficulty ${l.difficulty} of 5">${'●'.repeat(l.difficulty)}<span class="dim">${'●'.repeat(5 - l.difficulty)}</span></span>` : '';
    const mine = best?.machine && state.solved.has(l.id) ? machineThumbnail(i, best.machine) : null;
    if (mine) {
      b.classList.add('has-machine');
      b.addEventListener('mouseenter', () => playCard(b, l, best.machine));
    }
    const fresh = NEW_PIECES[i].length ? `<span class="new-piece" title="First board with ${NEW_PIECES[i].join(' and ')}">new: ${NEW_PIECES[i].join(', ')}</span>` : '';
    b.innerHTML = `${diff}${fresh}<img src="${mine || thumbnail(i)}" alt="" draggable="false"${mine ? ' title="Your machine"' : ''}><div class="row"><span class="name">${i + 1}. ${l.name}</span>${state.solved.has(l.id) ? SOLVED_MARK : ''}${stars ? `<span class="stars">${starString(stars)}</span>` : ''}</div><div class="row meta"><span>${takes} · par ${l.par}</span><span>${best?.parts != null && best.parts !== Infinity ? `best ${best.parts} part${best.parts === 1 ? '' : 's'}` : ''}</span></div>`;
    b.onclick = () => {
      const same = i === state.levelIndex && !state.custom && !state.attract;
      closeSelect();
      if (!same) loadLevel(i);
    };
    grid.append(b);
  });
  const total = LEVELS.reduce((n, l) => n + (state.best[l.id]?.stars || (state.solved.has(l.id) ? 1 : 0)), 0);
  $('select-progress').innerHTML = `${LEVELS.filter((l) => state.solved.has(l.id)).length} of ${LEVELS.length} solved · <span class="gold">★ ${total} / ${LEVELS.length * 3}</span>`;
  if (state.badLink) {
    $('select-progress').innerHTML = `That link is for a board this version doesn't have, so here are the boards. · ${$('select-progress').innerHTML}`;
    state.badLink = false;
  }
  renderStats();
  renderMine();
  $('select').hidden = false;
  document.body.classList.add('picking');
  for (const el of document.querySelectorAll('header, main')) el.inert = true;
  (grid.querySelector('.current') || grid.querySelector('button'))?.focus({ preventScroll: true });
}

/** A strip of lifetime numbers under the picker header, and a shortcut to the first unsolved board. */
function renderStats() {
  const el = $('select-stats');
  const done = LEVELS.filter((l) => state.solved.has(l.id));
  el.hidden = !done.length;
  if (!done.length) return;
  const best = (l) => state.best[l.id] || {};
  const atPar = done.filter((l) => best(l).parts <= l.par).length;
  const fast = done.filter((l) => best(l).time != null && l.solution?.length && best(l).time <= makerTime(l)).length;
  const ghosts = done.reduce((n, l) => n + Math.max(0, (best(l).machine?.length || 1) - 1), 0);
  const stat = (icon, n, text, title) => `<span class="stat" title="${title}">${icon} <b>${n}</b> ${text}</span>`;
  el.innerHTML = [
    stat('🎯', atPar, 'at par or under', 'Boards whose best machine uses no more parts than par'),
    stat('⏱', fast, "beat or matched the maker's time", "Boards where your fastest solve reached the goal no later than the maker's"),
    stat('👻', ghosts, ghosts === 1 ? 'ghost in your machines' : 'ghosts in your machines', 'Kept takes across your winning machines'),
  ].join('');
  const i = LEVELS.findIndex((l) => !state.solved.has(l.id));
  if (i < 0) return;
  const b = document.createElement('button');
  b.className = 'continue primary';
  b.textContent = `Next unsolved: ${i + 1}. ${LEVELS[i].name} ▶`;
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
  const letters = document.querySelectorAll('.big-title span');
  const el = letters[Math.max(0, Math.min(letters.length - 1, Math.floor((x / W) * letters.length)))];
  const lift = calm.matches ? 'none' : 'translateY(-6px) scale(1.08)';
  const glow = { color, textShadow: `0 0 22px ${color}`, transform: lift };
  el.animate([glow, { ...glow, offset: 0.3 }, { color: getComputedStyle(el).getPropertyValue('--c'), textShadow: `0 0 22px ${color}00`, transform: 'none' }], { duration: 600, easing: 'ease-out' });
}

const ATTRACT = ['quartet', 'relay-race', 'echo-of-an-echo', 'jet-stream', 'chord', 'belt-relay', 'updraft', 'catapult', 'memory-lane', 'relay', 'knock-twice', 'crosswind', 'vanishing-bridge', 'billiards', 'uphill'];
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
const editor = createEditor({ canvas, load, save, notify, notice, drawLevel, drawMarble, partIcon, playCustom, halt, openSelect, closeSelect, showShare, showCard, hideCard });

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
window.addEventListener('hashchange', () => location.hash.length > 1 && !loadShare(location.hash) && openSelect());
