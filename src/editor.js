// The board editor: a draft board drawn with the game's own renderer, a tool palette
// in the sidebar, Test (plays the draft in the normal UI) and verified #custom/ links.
import { W, H, R, PART_TYPES, PORTAL_R, segDistance, wallSegment, seesawSweep } from './sim.js';
import { estimateBoard } from './estimate.js';
import { theme, onThemeChange } from './themes/index.js';
import { LIMITS, TYPE_ORDER, FAN_PUSH, BELT_SPEEDS, ARM, GATE_DELAYS, delayText, ALL, NONE, plateId, starterDraft, sanitizeDraft, toLevel, encodeBoard, decodeBoard, verifySolution, autoPar, cleanName, seesawProblem, seesawClips, seesawRest, reachableMutes } from './custom.js';

const KEY = 'overdub.boards';
const OLD_KEY = 'overdub.draft';
const MAX_BOARDS = 20;
const MAX_DELETED = 100;
const GRID = 10;
const HISTORY = 60;
const snap = (v) => Math.round(v / GRID) * GRID;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clone = (v) => JSON.parse(JSON.stringify(v));
const $ = (id) => document.getElementById(id);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const withId = (id, d) => ({ id, ...d });

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const TOOLS = [
  { id: 'select', label: 'Move', key: 'v', help: 'Drag anything to move it. Drag a wall end to stretch it, or a box corner to resize it.', icon: (C) => svg(`<path d="M6 3l12 9.5-5.6 1.1 3.4 6.6-2.6 1.3-3.3-6.7L6 18.6z" fill="${C.live}"/>`) },
  { id: 'erase', label: 'Erase', key: 'x', help: 'Click something to remove it. Right-click erases with any tool.', icon: (C) => svg(`<g transform="rotate(-35 12 12)"><rect x="3" y="8" width="18" height="8" rx="2" fill="${C.invalid}"/><rect x="3" y="8" width="7" height="8" rx="2" fill="${C.live}" fill-opacity=".75"/></g>`) },
  { id: 'wall', label: 'Wall', key: 'w', help: 'Drag to draw a wall. Ends snap to the grid.', icon: (C) => svg(`<line x1="4" y1="18" x2="20" y2="6" stroke="${C.wall[1]}" stroke-width="5" stroke-linecap="round"/><line x1="5" y1="16.5" x2="19" y2="6" stroke="${C.live}" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round"/>`) },
  { id: 'scaffold', label: 'Scaffold', key: 'a', help: 'Drag to draw scaffolding: a wall that stands in take 1 only. Later takes fall through it, but ghost 1 still rolls along it.', icon: (C) => svg(`<line x1="4" y1="18" x2="20" y2="6" stroke="${C.takes[0]}" stroke-width="5" stroke-linecap="round"/><line x1="5.5" y1="16.9" x2="18.5" y2="7.1" stroke="${C.scaffoldDash}" stroke-opacity=".85" stroke-width="1.3" stroke-dasharray="2.6 2.4"/>`) },
  { id: 'goal', label: 'Goal', key: 'g', help: 'Drag a box for the goal. There is one goal, so drawing a new one moves it.', icon: (C) => svg(`<rect x="3.5" y="7.5" width="17" height="11" fill="${C.goal}" fill-opacity=".19" stroke="${C.goal}" stroke-dasharray="3 2"/>`) },
  { id: 'spout', label: 'Spout', key: 's', help: 'Click where the marble starts.', icon: (C) => svg(`<circle cx="12" cy="12" r="6.5" fill="${C.live}"/><path d="M8.6 11.2a3.6 3.6 0 0 1 4.6-2.6" stroke="${C.spout}" stroke-width="1.6" fill="none"/>`) },
  { id: 'star', label: 'Star', key: 't', help: 'Click to place the bonus ★ that a marble (or ghost) can grab.', icon: (C) => svg(`<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4l-5.3 3 1.2-6-4.5-4.1 6-.7z" fill="${C.star}"/>`) },
  { id: 'plate', label: 'Plate', key: 'p', help: 'Drag a box for a pressure plate (A, B, …). A marble resting in it, or a ghost, holds it down; select it to make it a toggle.', icon: (C) => svg(`<rect x="3" y="9" width="18" height="9" fill="${C.plate}" fill-opacity=".2"/><rect x="3" y="15" width="18" height="3" fill="${C.plate}"/>`) },
  { id: 'gate', label: 'Gate', key: 'd', help: 'Drag a line for a gate. It opens while every plate is pressed; select it to tie it to one plate or add a delay.', icon: (C) => svg(`<rect x="10" y="3" width="4.5" height="18" rx="2" fill="${C.gate}"/>`) },
  { id: 'glass', label: 'Glass', key: 'l', help: 'Drag a line for a glass pane. It shatters once enough different marbles touch it.', icon: (C) => svg(`<rect x="9" y="3" width="6" height="18" fill="${C.glass}" fill-opacity=".25" stroke="${C.glass}" stroke-width="1.2"/><path d="M10 10l4-3M10 16l4-3" stroke="${C.glassShine}" stroke-width=".9"/>`) },
  { id: 'fan', label: 'Fan', key: 'f', help: 'Drag a box of moving air. Select it to set which way it blows and which plate switches it on.', icon: (C) => svg(`<rect x="4.5" y="3.5" width="15" height="17" fill="${C.fan}" fill-opacity=".08" stroke="${C.fan}" stroke-opacity=".53" stroke-dasharray="2.5 2"/><path d="M9 18V7.5M15 18V7.5M6.6 10L9 7.5l2.4 2.5M12.6 10L15 7.5l2.4 2.5" stroke="${C.fan}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`) },
  { id: 'belt', label: 'Belt', key: 'c', help: 'Drag a fixed conveyor belt. It carries marbles from where you start dragging towards where you stop.', icon: (C) => svg(`<rect x="2.5" y="9" width="19" height="7" rx="3.5" fill="${C.beltTrack}" stroke="${C.belt}" stroke-width="2"/><path d="M7.5 11l2 1.5-2 1.5M11.5 11l2 1.5-2 1.5M15.5 11l2 1.5-2 1.5" stroke="${C.belt}" stroke-width="1.2" fill="none"/>`) },
  { id: 'seesaw', label: 'Seesaw', key: 'e', help: 'Click to place a fixed seesaw pivot. Select it to set its arms and angle; R rotates it.', icon: (C) => svg(`<path d="M12 12.5l-4.5 7.5h9z" fill="${C.seesawStand[0]}"/><rect x="6" y="19.5" width="12" height="1.6" fill="${C.seesawBase}"/><line x1="2.5" y1="15.2" x2="21.5" y2="9.2" stroke="${C.boardSeesaw}" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="12.2" r="1.5" fill="${C.pivotHole}"/>`) },
  { id: 'portal', label: 'Portal', key: 'o', help: 'Click for one ring, then again for its partner. Up to 2 pairs.', icon: (C) => svg(`<circle cx="12" cy="12" r="7" fill="${C.portalCore[1]}" stroke="${C.portals[0]}" stroke-width="2.2"/><path d="M12 5a7 7 0 0 1 7 7" stroke="${C.portalSpark}" stroke-width="2.2" fill="none"/>`) },
  { id: 'mute', label: 'Mute', key: 'u', help: 'Drag a box for a mute pad. A marble from a later take rolling over it silences a ghost for the rest of the run; select it to pick which.', icon: (C) => svg(`<rect x="3" y="4.5" width="18" height="15" rx="3" fill="${C.mutePad}" stroke="${C.takes[0]}" stroke-dasharray="2.5 2"/><path d="M6.5 10h2.2l3-2.6v9.2l-3-2.6H6.5z" fill="${C.takes[0]}"/><path d="M14.2 9.6l4 4.8M18.2 9.6l-4 4.8" stroke="${C.takes[0]}" stroke-width="1.5" stroke-linecap="round"/>`) },
  { id: 'noBuild', label: 'No parts', key: 'n', help: 'Drag a box where players may not put parts.', icon: (C) => svg(`<rect x="3.5" y="5.5" width="17" height="13" fill="${C.noBuild}" fill-opacity=".1" stroke="${C.noBuild}" stroke-opacity=".67" stroke-dasharray="3 2"/><path d="M6 18l8-12M11 18l8-12" stroke="${C.noBuild}" stroke-opacity=".4" stroke-width="1.5"/>`) },
];
const SINGLE = new Set(['spout', 'star', 'goal']);
const LISTS = { wall: 'walls', scaffold: 'scaffold', gate: 'gates', glass: 'glass', belt: 'belts', plate: 'plates', noBuild: 'noBuild', fan: 'fans', portal: 'portals', seesaw: 'seesaws', mute: 'mutes' };
const SEGS = { gate: 'gates', glass: 'glass', belt: 'belts', scaffold: 'scaffold', wall: 'walls' };
const WRAPPED = new Set(['gate', 'glass', 'belt']);
const CAPS = {
  wall: [LIMITS.walls, 'walls'],
  scaffold: [LIMITS.scaffold, 'scaffold pieces'],
  gate: [LIMITS.gates, 'gates'],
  glass: [LIMITS.glass, 'glass panes'],
  plate: [LIMITS.plates, 'plates'],
  noBuild: [LIMITS.noBuild, 'no-parts zones'],
  portal: [LIMITS.portals, 'portal pairs'],
  fan: [LIMITS.fans, 'fans'],
  belt: [LIMITS.belts, 'belts'],
  seesaw: [LIMITS.seesaws, 'seesaws'],
  mute: [LIMITS.mutes, 'mute pads'],
};
const DEFAULT_SIZE = { goal: [120, 60], plate: [100, 30], noBuild: [120, 100], fan: [80, 200], mute: [90, 80] };
const NAMES = { spout: 'Spout', goal: 'Goal', star: 'Star', wall: 'Wall', scaffold: 'Scaffolding', plate: 'Plate', gate: 'Gate', glass: 'Glass pane', portal: 'Portal pair', noBuild: 'No-parts zone', fan: 'Fan', belt: 'Belt', seesaw: 'Seesaw', mute: 'Mute pad' };
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const FAN_DIRS = [['↑', 'up', 0, -1], ['↓', 'down', 0, 1], ['←', 'left', -1, 0], ['→', 'right', 1, 0]];
const FAN_NAMES = ['Light', 'Strong', 'Gale'];
const BELT_NAMES = ['Slow', 'Medium', 'Fast'];
const SOLVED_HINT = 'Testing your draft. It is solved, so 🔗 Share is unlocked.';
const WARN = () => theme.colors.plate;
const HI = () => theme.colors.select;
const DANGER = () => theme.colors.invalid;

export function createEditor(api) {
  const { canvas } = api;
  const shelf = loadShelf();
  let draft = shelf.list[shelf.current];
  api.save(KEY, shelf);
  let active = false;
  let tool = 'select';
  let selected = null;
  let hover = null;
  let drag = null;
  let pendingPortal = null;
  let mouse = { x: -100, y: -100 };
  let cached = null;
  const undoStack = [];
  const redoStack = [];

  /** Boards saved before ids existed get one from their place in the list, so tabs migrating together agree. */
  function cleanDraft(raw, fallbackId) {
    const d = sanitizeDraft(raw);
    if (!d) return null;
    if (d.solution && !verifySolution(toLevel(d), d.solution)) d.solution = null;
    return withId(typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : fallbackId, d);
  }

  /**
   * The saved shelf, reusing `known` boards that are unchanged in storage (or `trustId`'s) so they aren't re-verified.
   * `deleted` lists the ids of deleted boards, so a tab that still has one open can't save it back.
   */
  function readShelf(known = [], trustId = null) {
    const saved = api.load(KEY, null, (v) => Array.isArray(v?.list));
    if (!saved) return null;
    const deleted = Array.isArray(saved.deleted) ? saved.deleted.filter((id) => typeof id === 'string').slice(-MAX_DELETED) : [];
    const byId = new Map(known.map((d) => [d.id, d]));
    const list = saved.list.slice(0, MAX_BOARDS).map((raw, i) => {
      const mine = byId.get(raw?.id);
      return mine && (raw.id === trustId || JSON.stringify(mine) === JSON.stringify(raw)) ? mine : cleanDraft(raw, `legacy-${i}`);
    }).filter((d) => d && !deleted.includes(d.id));
    return { current: clamp(Math.trunc(saved.current) || 0, 0, Math.max(0, list.length - 1)), list, deleted };
  }

  /** Every saved board, and which one is open. Older saves kept a single board under OLD_KEY. */
  function loadShelf() {
    const saved = readShelf();
    if (saved?.list.length) return saved;
    const old = api.load(OLD_KEY, null, (v) => !!sanitizeDraft(v));
    return { current: 0, list: [(old && cleanDraft(old, 'legacy-0')) || withId(newId(), starterDraft())], deleted: [] };
  }

  /**
   * Makes `saved` the shelf with the open board in it by id (back in at its old place if it's missing).
   * If another tab deleted the open board, opens one of the boards left instead.
   */
  function adopt({ list, deleted }) {
    shelf.deleted = deleted;
    if (deleted.includes(draft.id)) {
      if (!list.length) list.push(withId(newId(), starterDraft()));
      shelf.list = list;
      shelf.current = clamp(shelf.current, 0, list.length - 1);
      replaceDraft(list[shelf.current]);
      if (active) api.hideCard();
      api.notify('That board was deleted in another tab.');
      return;
    }
    const i = list.findIndex((d) => d.id === draft.id);
    if (i >= 0) list[i] = draft;
    else list.splice(Math.min(shelf.current, list.length), 0, draft);
    shelf.list = list;
    shelf.current = list.indexOf(draft);
  }

  /** Opens `d` in place of the draft without a drag, selection or history that belonged to the old one. */
  function replaceDraft(d) {
    draft = d;
    drag = null;
    pendingPortal = null;
    selected = null;
    hover = null;
    cached = null;
    undoStack.length = 0;
    redoStack.length = 0;
    if (nameBefore) nameBefore = JSON.stringify(draft);
  }

  /** Saves the open board into what's in storage now, so boards added or deleted in another tab survive. */
  function store(dropId = null) {
    const saved = readShelf([...shelf.list, draft], draft.id) ?? { list: shelf.list, deleted: shelf.deleted };
    const deleted = dropId ? [...saved.deleted.filter((id) => id !== dropId), dropId].slice(-MAX_DELETED) : saved.deleted;
    adopt({ list: saved.list.filter((d) => d.id !== dropId), deleted });
    api.save(KEY, shelf);
  }

  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const saved = readShelf([...shelf.list, draft]);
    if (!saved?.list.length) return;
    const theirs = saved.list.find((d) => d.id === draft.id);
    if (theirs && theirs !== draft && !drag) replaceDraft(theirs);
    adopt(saved);
    labelEntry();
    render();
  });

  const level = () => (cached ??= toLevel(draft));

  function persist() {
    cached = null;
    api.hideCard();
    store();
    labelEntry();
    render();
  }

  function labelEntry() {
    shelf.list[shelf.current] = draft;
    const n = shelf.list.filter((d) => !isBlank(d)).length;
    $('make-board').textContent = n === 0 ? '✎ Make a board' : n === 1 ? '✎ Your board' : `✎ Your boards (${n})`;
  }

  function switchTo(i) {
    cancelDrag();
    shelf.list[shelf.current] = draft;
    shelf.current = i;
    draft = shelf.list[i];
    undoStack.length = 0;
    redoStack.length = 0;
    selected = null;
    pendingPortal = null;
    persist();
  }

  function newBoard(d = starterDraft()) {
    if (shelf.list.length >= MAX_BOARDS && !shelf.list.some(isBlank)) {
      api.notify(`You have ${MAX_BOARDS} boards. Delete one to make room.`);
      return false;
    }
    shelf.list[shelf.current] = draft;
    const blank = shelf.list.findIndex(isBlank);
    if (blank >= 0) shelf.list[blank] = withId(shelf.list[blank].id, d);
    else shelf.list.push(withId(newId(), d));
    switchTo(blank >= 0 ? blank : shelf.list.length - 1);
    return true;
  }

  function deleteBoard() {
    const drop = () => {
      api.hideCard();
      cancelDrag();
      const gone = draft.id;
      shelf.list.splice(shelf.current, 1);
      if (!shelf.list.length) shelf.list.push(withId(newId(), starterDraft()));
      shelf.current = Math.min(shelf.current, shelf.list.length - 1);
      draft = shelf.list[shelf.current];
      store(gone);
      switchTo(shelf.current);
    };
    if (untouched()) return drop();
    api.showCard(`<b>Delete “${escapeHtml(draft.name || 'Untitled board')}”?</b><br>This can't be undone.`, [
      ['🗑 Delete', drop, true],
      ['Cancel', api.hideCard],
    ]);
  }

  function change(fn, { keepSolution = false } = {}) {
    const before = JSON.stringify(draft);
    fn();
    if (JSON.stringify(draft) === before) return;
    remember(before);
    if (!keepSolution) draft.solution = null;
    persist();
  }

  function remember(snapshot) {
    undoStack.push(snapshot);
    if (undoStack.length > HISTORY) undoStack.shift();
    redoStack.length = 0;
  }

  /** Swaps the draft for the last snapshot in `from`, keeping the current draft in `to`. */
  function step(from, to) {
    cancelDrag();
    if (!from.length) return;
    to.push(JSON.stringify(draft));
    draft = withId(draft.id, sanitizeDraft(JSON.parse(from.pop())) ?? starterDraft());
    selected = null;
    pendingPortal = null;
    persist();
  }
  const undo = () => step(undoStack, redoStack);
  const redo = () => step(redoStack, undoStack);

  /** Ends a drag where it is, as if the mouse were let go, but drops a shape being drawn. */
  function settleDrag() {
    const d = drag;
    drag = null;
    if (d?.type !== 'move' || JSON.stringify(draft) === d.before) return false;
    remember(d.before);
    draft.solution = null;
    persist();
    return true;
  }

  /** Drops a drag in progress; a move drag edits the draft live, so it goes back to how it was. */
  function cancelDrag() {
    if (drag?.type === 'move') {
      draft = JSON.parse(drag.before);
      cached = null;
    }
    drag = null;
  }

  // ---------- items ----------

  function get(ref) {
    if (SINGLE.has(ref.kind)) return draft[ref.kind];
    const item = draft[LISTS[ref.kind]][ref.i];
    return WRAPPED.has(ref.kind) ? item?.wall : item;
  }

  function set(ref, v) {
    if (SINGLE.has(ref.kind)) draft[ref.kind] = v;
    else if (WRAPPED.has(ref.kind)) draft[LISTS[ref.kind]][ref.i].wall = v;
    else draft[LISTS[ref.kind]][ref.i] = v;
  }

  function segments() {
    return Object.keys(SEGS).flatMap((kind) => draft[SEGS[kind]].map((item, i) => ({ kind, i, s: WRAPPED.has(kind) ? item.wall : item })));
  }

  function rects() {
    return [...draft.plates.map((r, i) => ({ kind: 'plate', i, r })), { kind: 'goal', r: draft.goal }, ...draft.noBuild.map((r, i) => ({ kind: 'noBuild', i, r })), ...draft.fans.map((r, i) => ({ kind: 'fan', i, r })), ...draft.mutes.map((r, i) => ({ kind: 'mute', i, r }))];
  }

  /** Each board seesaw's hard problem, or whether its swing clips a wall. */
  function seesawChecks() {
    const lv = level();
    return draft.seesaws.map((p, i) => ({ problem: seesawProblem(lv, p, draft.seesaws.filter((_, j) => j !== i)), clips: seesawClips(lv, p) }));
  }

  /** The thing under (x, y), with which end or corner was grabbed. */
  function itemAt({ x, y }) {
    const near = (px, py, d) => Math.hypot(x - px, y - py) < d;
    if (near(draft.spout.x, draft.spout.y, R + 5)) return { kind: 'spout' };
    if (draft.star && near(draft.star.x, draft.star.y, 15)) return { kind: 'star' };
    for (const [i, p] of draft.portals.entries()) {
      if (near(p.a[0], p.a[1], PORTAL_R + 2)) return { kind: 'portal', i, handle: 'a' };
      if (near(p.b[0], p.b[1], PORTAL_R + 2)) return { kind: 'portal', i, handle: 'b' };
    }
    for (const [i, p] of draft.seesaws.entries()) if (near(p.x, p.y + 8, 13)) return { kind: 'seesaw', i };
    const segs = segments();
    for (const { kind, i, s } of segs) {
      if (near(s[0], s[1], 9)) return { kind, i, handle: 'a' };
      if (near(s[2], s[3], 9)) return { kind, i, handle: 'b' };
    }
    let best = null;
    for (const { kind, i, s } of segs) {
      const d = segDistance(x, y, wallSegment(s));
      if (d < 9 && (!best || d < best.d)) best = { kind, i, d };
    }
    for (const [i, p] of draft.seesaws.entries()) {
      const d = segDistance(x, y, seesawRest(p));
      if (d < 9 && (!best || d < best.d)) best = { kind: 'seesaw', i, d };
    }
    if (best) return { kind: best.kind, i: best.i };
    const bySize = rects().sort((a, b) => a.r.w * a.r.h - b.r.w * b.r.h);
    for (const { kind, i, r } of bySize) if (near(r.x + r.w, r.y + r.h, 10)) return { kind, i, handle: 'corner' };
    for (const { kind, i, r } of bySize) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind, i };
    return null;
  }

  /** A grabbed segment end plus every other segment end on the same point, so joined walls stay joined. */
  function joined(hit) {
    if (!SEGS[hit.kind] || !hit.handle) return [hit];
    const s = get(hit);
    const [x, y] = hit.handle === 'a' ? [s[0], s[1]] : [s[2], s[3]];
    return segments().flatMap(({ kind, i, s: o }) => [
      ...(o[0] === x && o[1] === y ? [{ kind, i, handle: 'a' }] : []),
      ...(o[2] === x && o[3] === y ? [{ kind, i, handle: 'b' }] : []),
    ]);
  }

  const same = (a, b) => !!a && !!b && a.kind === b.kind && a.i === b.i;

  function moved(ref, orig, dx, dy) {
    const shift = (xs, d, lo, hi) => clamp(d, lo - Math.min(...xs), hi - Math.max(...xs));
    if (ref.kind === 'spout' || ref.kind === 'star') return { x: clamp(orig.x + dx, R, W - R), y: clamp(orig.y + dy, R, H - R) };
    if (ref.kind === 'seesaw') return { ...orig, x: clamp(orig.x + dx, 0, W), y: clamp(orig.y + dy, 0, H) };
    if (ref.kind === 'portal') {
      const p = clone(orig);
      p[ref.handle] = [clamp(orig[ref.handle][0] + dx, R, W - R), clamp(orig[ref.handle][1] + dy, R, H - R)];
      return p;
    }
    if (SEGS[ref.kind]) {
      const s = [...orig];
      if (ref.handle !== 'b') [s[0], s[1]] = [clamp(orig[0] + dx, 0, W), clamp(orig[1] + dy, 0, H)];
      if (ref.handle !== 'a') [s[2], s[3]] = [clamp(orig[2] + dx, 0, W), clamp(orig[3] + dy, 0, H)];
      if (!ref.handle) {
        const sx = shift([orig[0], orig[2]], dx, 0, W);
        const sy = shift([orig[1], orig[3]], dy, 0, H);
        return [orig[0] + sx, orig[1] + sy, orig[2] + sx, orig[3] + sy];
      }
      return s[0] === s[2] && s[1] === s[3] ? orig : s;
    }
    if (ref.handle === 'corner') return { ...orig, w: clamp(orig.w + dx, GRID, W - orig.x), h: clamp(orig.h + dy, GRID, H - orig.y) };
    return { ...orig, x: clamp(orig.x + dx, 0, W - orig.w), y: clamp(orig.y + dy, 0, H - orig.h) };
  }

  function erase(ref) {
    if (ref.kind === 'spout' || ref.kind === 'goal') return api.notify(`A board needs its ${ref.kind}. Drag it somewhere else instead.`);
    settleDrag();
    change(() => {
      if (ref.kind === 'star') draft.star = null;
      else if (ref.kind === 'plate') {
        const last = draft.plates.length === 1;
        const hears = (p) => p === ref.i || (last && p === ALL);
        const gates = draft.gates.filter((g) => hears(g.plate)).length;
        const fans = draft.fans.filter((f) => hears(f.plate)).length;
        const now = (n, thing, does) => `${n} ${thing}${n > 1 ? 's' : ''} now ${does}${n > 1 ? '' : 's'}`;
        const rewired = [gates && (last ? `${now(gates, 'gate', 'stay')} open` : `${now(gates, 'gate', 'open')} only when every plate is pressed`), fans && now(fans, 'fan', 'always blow')].filter(Boolean);
        if (rewired.length) api.notify(`Plate erased: ${rewired.join(', and ')}.`);
        draft.plates.splice(ref.i, 1);
        for (const g of draft.gates) {
          g.plate = g.plate === ref.i ? ALL : g.plate > ref.i ? g.plate - 1 : g.plate;
          if (!draft.plates.length) g.delay = 0;
        }
        for (const f of draft.fans) f.plate = f.plate === ref.i ? NONE : f.plate > ref.i ? f.plate - 1 : f.plate;
      } else draft[LISTS[ref.kind]].splice(ref.i, 1);
    });
    selected = null;
    hover = null;
    render();
  }

  function full(t) {
    const cap = CAPS[t];
    if (!cap || draft[LISTS[t]].length < cap[0]) return false;
    api.notify(`A board can have up to ${cap[0]} ${cap[1]}.`);
    return true;
  }

  /** The item a draw drag would make, or null if it's too small to keep. */
  function drawn(d) {
    const { a, b } = d;
    if (SEGS[d.tool]) {
      if (a.x === b.x && a.y === b.y) return null;
      const s = [a.x, a.y, b.x, b.y];
      return { wall: s, scaffold: s, gate: { wall: s, plate: ALL, delay: 0 }, glass: { wall: s, need: 2 }, belt: { wall: s, speed: BELT_SPEEDS[1] } }[d.tool];
    }
    let r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    if (r.w < GRID || r.h < GRID) {
      const [w, h] = DEFAULT_SIZE[d.tool];
      r = { x: clamp(a.x - w / 2, 0, W - w), y: clamp(a.y - h / 2, 0, H - h), w, h };
    }
    if (d.tool === 'mute') return { ...r, take: 0 };
    return d.tool === 'fan' ? { ...r, push: [0, -FAN_PUSH[1]], plate: NONE } : r;
  }

  function add(t, item, d = draft) {
    if (t === 'goal') d.goal = item;
    else d[LISTS[t]].push(item);
  }

  // ---------- input ----------

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const snapped = () => ({ x: clamp(snap(mouse.x), 0, W), y: clamp(snap(mouse.y), 0, H) });

  canvas.addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0) return;
    mouse = pos(e);
    const p = snapped();
    if (tool === 'select') {
      const hit = itemAt(mouse);
      selected = hit && { kind: hit.kind, i: hit.i };
      if (hit) drag = { type: 'move', refs: joined(hit).map((ref) => ({ ref, orig: clone(get(ref)) })), start: p, before: JSON.stringify(draft) };
    } else if (tool === 'erase') {
      const hit = itemAt(mouse);
      if (hit) erase(hit);
    } else if (tool === 'spout' || tool === 'star') {
      const before = JSON.stringify(draft);
      const at = { x: clamp(p.x, R, W - R), y: clamp(p.y, R, H - R) };
      draft[tool] = at;
      cached = null;
      drag = { type: 'move', refs: [{ ref: { kind: tool }, orig: at }], start: p, before };
    } else if (tool === 'seesaw') {
      if (!full('seesaw')) {
        const before = JSON.stringify(draft);
        const { left, right } = PART_TYPES.seesaw;
        const at = { x: p.x, y: p.y, angle: 0, left, right };
        draft.seesaws.push(at);
        cached = null;
        selected = { kind: 'seesaw', i: draft.seesaws.length - 1 };
        drag = { type: 'move', refs: [{ ref: selected, orig: at }], start: p, before };
      }
    } else if (tool === 'portal') {
      const at = [clamp(p.x, R, W - R), clamp(p.y, R, H - R)];
      if (!pendingPortal) {
        if (!full('portal')) pendingPortal = at;
      } else if (at[0] !== pendingPortal[0] || at[1] !== pendingPortal[1]) {
        const a = pendingPortal;
        pendingPortal = null;
        change(() => draft.portals.push({ a, b: at }));
      }
    } else if (!full(tool)) drag = { type: 'draw', tool, a: p, b: p };
    render();
  });

  window.addEventListener('pointermove', (e) => {
    if (!active) return;
    mouse = pos(e);
    const p = snapped();
    if (drag?.type === 'move') {
      for (const { ref, orig } of drag.refs) set(ref, moved(ref, orig, p.x - drag.start.x, p.y - drag.start.y));
      cached = null;
    } else if (drag?.type === 'draw') drag.b = p;
    else hover = e.target === canvas && (tool === 'select' || tool === 'erase') ? itemAt(mouse) : null;
    canvas.style.cursor = cursor();
  });

  window.addEventListener('pointerup', () => {
    if (!active || !drag) return;
    const d = drag;
    if (d.type === 'move') {
      if (!settleDrag()) render();
      return;
    }
    drag = null;
    const item = drawn(d);
    if (item) change(() => add(d.tool, item));
    if (item && d.tool !== 'goal') selected = { kind: d.tool, i: draft[LISTS[d.tool]].length - 1 };
    render();
  });

  const abandon = () => {
    if (!active || !drag) return;
    cancelDrag();
    render();
  };
  window.addEventListener('pointercancel', abandon);
  window.addEventListener('blur', abandon);

  canvas.addEventListener('contextmenu', (e) => {
    if (!active) return;
    e.preventDefault();
    if (drag || pendingPortal) {
      cancelDrag();
      pendingPortal = null;
      return render();
    }
    const hit = itemAt(pos(e));
    if (hit) erase(hit);
  });

  function cursor() {
    if (drag?.type === 'move') return 'grabbing';
    if (tool === 'erase') return hover ? 'pointer' : 'default';
    if (tool !== 'select') return 'crosshair';
    if (!hover) return 'default';
    return hover.handle === 'corner' ? 'nwse-resize' : hover.handle ? 'move' : 'grab';
  }

  function onKey(e) {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      return k === 'y' || e.shiftKey ? redo() : undo();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'escape') {
      cancelDrag();
      pendingPortal = null;
      selected = null;
      api.hideCard();
      return render();
    }
    if ((k === 'delete' || k === 'backspace') && selected) {
      e.preventDefault();
      return erase(selected);
    }
    if (k === 'b') return api.openSelect();
    const arrow = ARROWS[e.key];
    if (arrow && selected && !e.target.closest?.('select')) {
      e.preventDefault();
      settleDrag();
      return nudge(selected, arrow[0] * GRID, arrow[1] * GRID);
    }
    if (k === 'r' && selected?.kind === 'seesaw') {
      settleDrag();
      return change(() => rotate(draft.seesaws[selected.i], e.shiftKey ? -15 : 15));
    }
    const t = TOOLS.find((x) => x.key === k);
    if (t) pick(t.id);
  }

  function nudge(ref, dx, dy) {
    const handles = ref.kind === 'portal' ? ['a', 'b'] : [undefined];
    change(() => {
      for (const handle of handles) {
        const r = { ...ref, handle };
        set(r, moved(r, clone(get(r)), dx, dy));
      }
    });
  }

  function pick(id) {
    cancelDrag();
    tool = id;
    pendingPortal = null;
    hover = null;
    if (id !== 'select') selected = null;
    render();
  }

  const rotate = (p, by) => (p.angle = (((p.angle + by) % 360) + 360) % 360);

  // ---------- drawing ----------

  /** The level to draw: the draft plus any shape being drawn, with mute pads no take can reach yet. */
  function preview() {
    const item = drag?.type === 'draw' && drawn(drag);
    if (!item) return { ...level(), mutes: draft.mutes };
    const d = clone(draft);
    add(drag.tool, item, d);
    return { ...toLevel(d), mutes: d.mutes };
  }

  function outline(c, ref, color, handles) {
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = 2;
    if (ref.kind === 'spout' || ref.kind === 'star' || ref.kind === 'portal') {
      const pts = ref.kind === 'portal' ? [draft.portals[ref.i].a, draft.portals[ref.i].b] : [[get(ref).x, get(ref).y]];
      c.setLineDash([4, 4]);
      for (const [x, y] of pts) {
        c.beginPath();
        c.arc(x, y, ref.kind === 'portal' ? PORTAL_R + 6 : 18, 0, Math.PI * 2);
        c.stroke();
      }
      if (pts.length === 2) {
        c.globalAlpha = 0.5;
        c.beginPath();
        c.moveTo(...pts[0]);
        c.lineTo(...pts[1]);
        c.stroke();
      }
    } else if (ref.kind === 'seesaw') {
      const p = get(ref);
      const { problem, clips } = seesawChecks()[ref.i];
      sweep(c, p, problem ? DANGER() : clips ? WARN() : color);
      c.setLineDash([4, 4]);
      c.beginPath();
      c.arc(p.x, p.y + 8, 17, 0, Math.PI * 2);
      c.stroke();
    } else if (SEGS[ref.kind]) {
      const s = get(ref);
      c.globalAlpha = 0.35;
      c.lineCap = 'round';
      c.lineWidth = 18;
      c.beginPath();
      c.moveTo(s[0], s[1]);
      c.lineTo(s[2], s[3]);
      c.stroke();
      c.globalAlpha = 1;
      if (handles) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) dot(c, x, y);
    } else {
      const r = get(ref);
      c.setLineDash([6, 4]);
      c.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
      c.setLineDash([]);
      if (handles) {
        c.fillStyle = theme.colors.live;
        c.fillRect(r.x + r.w - 5, r.y + r.h - 5, 10, 10);
        c.strokeRect(r.x + r.w - 5, r.y + r.h - 5, 10, 10);
      }
    }
    c.restore();
  }

  /** The area a seesaw's arms swing through. */
  function sweep(c, p, color) {
    const poses = seesawSweep(p, 5);
    const arm = new Path2D();
    for (const end of ['a', 'b']) {
      arm.moveTo(p.x, p.y);
      for (const s of poses) arm.lineTo(s[end + 'x'], s[end + 'y']);
      arm.closePath();
    }
    c.save();
    c.setLineDash([]);
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = 1;
    c.globalAlpha = 0.14;
    c.fill(arm);
    c.globalAlpha = 0.6;
    c.stroke(arm);
    c.restore();
  }

  function dot(c, x, y) {
    c.save();
    c.setLineDash([]);
    c.fillStyle = theme.colors.live;
    c.strokeStyle = HI();
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, 6.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
  }

  function draw(c) {
    const lv = preview();
    api.drawLevel(c, lv);
    api.drawMarble(c, lv.spout.x, lv.spout.y, theme.colors.live, 'live');
    if (pendingPortal) {
      c.save();
      c.strokeStyle = theme.colors.portals[0];
      c.lineWidth = 2.5;
      c.setLineDash([5, 4]);
      c.beginPath();
      c.arc(pendingPortal[0], pendingPortal[1], PORTAL_R, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(...pendingPortal);
      c.lineTo(mouse.x, mouse.y);
      c.globalAlpha = 0.4;
      c.stroke();
      c.restore();
    }
    seesawChecks().forEach(({ problem, clips }, i) => (problem || clips) && !same(selected, { kind: 'seesaw', i }) && sweep(c, draft.seesaws[i], problem ? DANGER() : WARN()));
    const live = (ref) => ref && (ref.kind === 'spout' || ref.kind === 'goal' || get(ref));
    if (hover && live(hover) && !same(hover, selected)) outline(c, hover, tool === 'erase' ? DANGER() : HI() + 'aa', false);
    if (selected && live(selected)) outline(c, selected, HI(), true);
    if (tool !== 'select' && tool !== 'erase' && mouse.x >= 0 && mouse.x <= W && mouse.y >= 0 && mouse.y <= H) {
      const p = drag?.type === 'draw' ? drag.b : snapped();
      c.save();
      c.strokeStyle = HI();
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(p.x - 7, p.y);
      c.lineTo(p.x + 7, p.y);
      c.moveTo(p.x, p.y - 7);
      c.lineTo(p.x, p.y + 7);
      c.stroke();
      c.restore();
    }
  }

  // ---------- sidebar ----------

  const panel = document.createElement('div');
  panel.id = 'editor';
  panel.innerHTML = `
    <div id="ed-boards">
      <select id="ed-board" aria-label="Your boards" title="Switch between your boards"></select>
      <button id="ed-new" title="Start another board (your others are kept)">＋ New</button>
      <button id="ed-delete" title="Delete this board">🗑</button>
    </div>
    <input id="ed-name" maxlength="${LIMITS.name}" placeholder="Name your board" aria-label="Board name" autocomplete="off" spellcheck="false">
    <div id="ed-actions">
      <button id="ed-test" class="primary" title="Play your board">▶ Test</button>
      <button id="ed-share">🔗 Share</button>
    </div>
    <p id="ed-verify"></p>
    <div class="ed-head"><h2>Tools</h2><span><button id="ed-undo" title="Undo (Ctrl+Z)">⤺ Undo</button><button id="ed-redo" title="Redo (Ctrl+Shift+Z or Ctrl+Y)">⤻ Redo</button><button id="ed-clear" title="Start again from the empty box">⌫ Clear</button></span></div>
    <div id="ed-tools"></div>
    <div id="ed-inspect" hidden></div>
    <h2>Rules</h2>
    <div class="ed-row ed-rules">
      <span class="ed-pair">Takes <span class="stepper" data-step="takes"></span></span>
      <span class="ed-pair"><span>Par <small id="ed-par-auto"></small></span><span class="stepper" data-step="par"></span></span>
    </div>
    <div class="ed-chips" id="ed-reverse" hidden></div>
    <div class="ed-chips" id="ed-speed" hidden></div>
    <div id="ed-estimate"><button id="ed-est">📊 Estimate difficulty</button><p id="ed-est-out" aria-live="polite"></p></div>
    <h2>Parts tray</h2>
    <div id="ed-tray"></div>`;
  document.querySelector('aside').append(panel);

  const name = $('ed-name');
  let nameBefore = null;
  name.addEventListener('focus', () => (nameBefore = JSON.stringify(draft)));
  name.addEventListener('input', () => {
    draft.name = name.value.slice(0, LIMITS.name);
    persist();
  });
  name.addEventListener('blur', () => {
    if (nameBefore && nameBefore !== JSON.stringify(draft)) remember(nameBefore);
    nameBefore = null;
    render();
  });
  name.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === 'Escape') && name.blur());

  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.dataset.tool = t.id;
    b.title = `${t.help} (${t.key.toUpperCase()})`;
    b.innerHTML = `${t.icon(theme.colors)}<span>${t.label}</span>`;
    b.onclick = () => pick(t.id);
    $('ed-tools').append(b);
  }
  onThemeChange(() => {
    for (const t of TOOLS) $('ed-tools').querySelector(`[data-tool="${t.id}"] svg`).outerHTML = t.icon(theme.colors);
  });

  function stepper(el, onStep, what) {
    const minus = document.createElement('button');
    const out = document.createElement('output');
    const plus = document.createElement('button');
    minus.textContent = '−';
    plus.textContent = '+';
    minus.setAttribute('aria-label', `Decrease ${what}`);
    plus.setAttribute('aria-label', `Increase ${what}`);
    minus.onclick = () => onStep(-1);
    plus.onclick = () => onStep(1);
    el.append(minus, out, plus);
    return { out, minus, plus };
  }

  const takes = stepper(panel.querySelector('[data-step="takes"]'), (d) => change(() => (draft.takes = clamp(draft.takes + d, 1, LIMITS.takes))), 'takes');
  const par = stepper(panel.querySelector('[data-step="par"]'), (d) => change(() => (draft.par = clamp((draft.par ?? autoPar(draft)) + d, 0, LIMITS.par)), { keepSolution: true }), 'par');
  const trays = {};
  for (const type of TYPE_ORDER) {
    const row = document.createElement('div');
    row.className = 'ed-row ed-part';
    row.innerHTML = `<span class="part">${api.partIcon(type)}${PART_TYPES[type].label}</span><span class="stepper"></span>`;
    trays[type] = stepper(row.querySelector('.stepper'), (d) => change(() => (draft.tray[type] = clamp((draft.tray[type] || 0) + d, 0, LIMITS.tray))), `${PART_TYPES[type].label.toLowerCase()} count`);
    $('ed-tray').append(row);
  }

  $('ed-test').onclick = test;
  $('ed-share').onclick = share;
  $('ed-undo').onclick = undo;
  $('ed-redo').onclick = redo;
  $('ed-clear').onclick = () => confirmThen('Clear the board and start again?', '⌫ Clear', () => {
    change(() => (draft = withId(draft.id, starterDraft())));
    selected = null;
    render();
  });
  $('make-board').onclick = open;
  $('ed-board').onchange = (e) => switchTo(Number(e.target.value));
  $('ed-new').onclick = () => {
    if (untouched()) return api.notify('This board is still empty. Build on it, or pick another from the list.');
    newBoard();
  };
  $('ed-delete').onclick = deleteBoard;

  const isBlank = ({ id, ...d }) => JSON.stringify(d) === JSON.stringify(starterDraft());
  const untouched = () => isBlank(draft);
  const escapeHtml = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  let boardsShown = '';
  function renderBoards() {
    const rows = shelf.list.map((d, i) => `${i + 1}. ${(i === shelf.current ? draft : d).name || 'Untitled board'}${(i === shelf.current ? draft : d).solution ? ' ✓' : ''}`);
    const sig = JSON.stringify([shelf.current, rows]);
    if (sig === boardsShown) return;
    boardsShown = sig;
    const sel = $('ed-board');
    sel.replaceChildren(...rows.map((text, i) => Object.assign(document.createElement('option'), { value: i, textContent: text, selected: i === shelf.current })));
    $('ed-new').disabled = shelf.list.length >= MAX_BOARDS;
  }
  labelEntry();

  function confirmThen(question, yes, fn) {
    if (untouched()) return fn();
    api.showCard(`<b>${question}</b><br>${draft.solution ? 'Your board is solved and ready to share. ' : ''}Undo lasts until you reload.`, [
      [yes, () => (api.hideCard(), fn()), true],
      ['Cancel', api.hideCard],
    ]);
  }

  const span = (text, className = '') => Object.assign(document.createElement('span'), { textContent: text, className });

  /** A row of toggle chips, each `[text, title, active, onPick]` or a plain string. */
  function chips(label, options, after) {
    const row = document.createElement('div');
    row.className = 'ed-chips';
    if (label) row.append(span(label, 'ed-label'));
    for (const opt of options) {
      if (typeof opt === 'string') {
        row.append(span(opt));
        continue;
      }
      const [text, title, on, fn] = opt;
      const b = document.createElement('button');
      b.textContent = text;
      b.title = title;
      b.classList.toggle('active', on);
      b.onclick = fn;
      row.append(b);
    }
    if (after) row.append(span(after));
    return row;
  }

  function stepRow(label, value, onStep, lo, hi, unit = '', text = value + unit) {
    const row = document.createElement('div');
    row.className = 'ed-row';
    const s = span('', 'stepper');
    row.append(span(label), s);
    const st = stepper(s, onStep, label.toLowerCase());
    st.out.textContent = text;
    st.minus.disabled = value <= lo;
    st.plus.disabled = value >= hi;
    return row;
  }

  /** Chips for which plate powers a gate or fan; fans also get "always". */
  function plateChips(item, label, after, always) {
    const n = draft.plates.length;
    const pickPlate = (i) => () => change(() => (item.plate = i));
    const opts = [];
    if (always) opts.push(['always', 'Always on, no plate needed', item.plate === NONE || !n, pickPlate(NONE)], ...(n ? ['or while'] : []));
    if (n > 1) opts.push(['all', 'Every plate is pressed', item.plate === ALL, pickPlate(ALL)]);
    for (let i = 0; i < n; i++) opts.push([plateId(i), `Plate ${plateId(i)} is pressed`, item.plate === i || (n === 1 && item.plate === ALL), pickPlate(i)]);
    return chips(label, opts, n && after);
  }

  function inspector() {
    const el = $('ed-inspect');
    const ref = selected && (selected.kind === 'spout' || selected.kind === 'goal' || get(selected)) ? selected : null;
    el.hidden = !ref;
    el.replaceChildren();
    if (!ref) return;
    const head = document.createElement('div');
    head.className = 'ed-row';
    const title = document.createElement('b');
    title.textContent = ref.kind === 'plate' ? `Plate ${plateId(ref.i)}` : ref.kind === 'portal' ? `Portal pair ${ref.i + 1}` : NAMES[ref.kind];
    head.append(title);
    if (ref.kind !== 'spout' && ref.kind !== 'goal') {
      const del = document.createElement('button');
      del.textContent = '✕ Delete';
      del.title = 'Delete';
      del.onclick = () => erase(ref);
      head.append(del);
    }
    el.append(head);
    if (ref.kind === 'gate') {
      const gate = draft.gates[ref.i];
      if (draft.plates.length < 2) el.append(chips('Opens while', [], draft.plates.length ? 'plate A is pressed.' : 'a plate is pressed. Add one, or it stays open.'));
      else el.append(plateChips(gate, 'Opens while', 'pressed'));
      if (draft.plates.length) {
        const at = GATE_DELAYS.indexOf(gate.delay);
        const last = GATE_DELAYS.length - 1;
        el.append(stepRow('Delay', at, (d) => change(() => (gate.delay = GATE_DELAYS[clamp(at + d, 0, last)])), 0, last, '', gate.delay ? delayText(gate.delay) : 'none'));
      }
      if (gate.delay && draft.plates.length) el.append(span(`Opens ${delayText(gate.delay)} after its plates are pressed, and shuts ${delayText(gate.delay)} after they're let go.`, 'ed-note'));
    } else if (ref.kind === 'plate') {
      const p = draft.plates[ref.i];
      const row = chips('', []);
      const b = document.createElement('button');
      b.textContent = '⇄ Toggle';
      b.className = 'ed-toggle';
      b.classList.toggle('active', !!p.toggle);
      b.setAttribute('aria-pressed', !!p.toggle);
      b.title = 'Each arrival flips the plate on or off, instead of holding it only while a marble sits on it';
      b.onclick = () => change(() => (p.toggle ? delete p.toggle : (p.toggle = true)));
      row.append(b);
      el.append(row);
      el.append(span(p.toggle ? 'A switch: every marble or solid ghost that arrives flips it, so a second arrival shuts it again.' : 'Held down while a marble or a ghost sits on it.', 'ed-note'));
    } else if (ref.kind === 'glass') {
      const pane = draft.glass[ref.i];
      el.append(stepRow('Marbles to break it', pane.need, (d) => change(() => (pane.need = clamp(pane.need + d, 2, LIMITS.need))), 2, LIMITS.need));
    } else if (ref.kind === 'scaffold') {
      el.append(span('Solid in take 1 only. Ghost 1 still rolls along it in later takes.', 'ed-note'));
    } else if (ref.kind === 'fan') {
      const f = draft.fans[ref.i];
      const mag = Math.hypot(...f.push);
      const strength = FAN_PUSH.reduce((best, v, i) => (Math.abs(v - mag) < Math.abs(FAN_PUSH[best] - mag) ? i : best), 0);
      const dir = FAN_DIRS.findIndex(([, , x, y]) => x * f.push[0] + y * f.push[1] > mag * 0.7);
      const setPush = (d, m) => () => change(() => (f.push = [FAN_DIRS[d][2] * FAN_PUSH[m], FAN_DIRS[d][3] * FAN_PUSH[m]]));
      el.append(chips('Blows', FAN_DIRS.map(([arrow, word], i) => [arrow, `Blows ${word}`, i === dir, setPush(i, strength)])));
      el.append(chips('Strength', FAN_NAMES.map((name, i) => [name, `${FAN_PUSH[i]} px/s² (gravity is 900)`, i === strength, setPush(Math.max(dir, 0), i)])));
      el.append(plateChips(f, 'Runs', 'pressed', true));
      if (!draft.plates.length) el.append(span('Add a plate to switch it on and off.', 'ed-note'));
    } else if (ref.kind === 'mute') {
      const m = draft.mutes[ref.i];
      const ghosts = Math.max(1, draft.takes - 1);
      el.append(chips('Mutes', Array.from({ length: ghosts }, (_, k) => [`ghost ${k + 1}`, `A marble from take ${k + 2} or later silences ghost ${k + 1}`, m.take === k, () => change(() => (m.take = k))])));
      if (draft.takes < 2) el.append(span('Needs 2 or more takes: only a later take can mute a ghost.', 'ed-note warn'));
      else if (m.take >= draft.takes - 1) el.append(span(`There's no take after ghost ${m.take + 1} to touch it, so it never fires.`, 'ed-note warn'));
    } else if (ref.kind === 'belt') {
      const belt = draft.belts[ref.i];
      el.append(chips('Speed', BELT_NAMES.map((name, i) => [name, `${BELT_SPEEDS[i]} px/s`, belt.speed === BELT_SPEEDS[i], () => change(() => (belt.speed = BELT_SPEEDS[i]))])));
      el.append(chips('', [['⇄ Reverse', 'Run the belt the other way', false, () => change(() => (belt.wall = [...belt.wall.slice(2), ...belt.wall.slice(0, 2)]))]]));
    } else if (ref.kind === 'seesaw') {
      const p = draft.seesaws[ref.i];
      const arm = (side) => (d) => change(() => (p[side] = clamp(Math.round((p[side] + d * 10) / 10) * 10, ARM.min, ARM.max)));
      el.append(stepRow('Left arm', p.left, arm('left'), ARM.min, ARM.max, ' px'));
      el.append(stepRow('Right arm', p.right, arm('right'), ARM.min, ARM.max, ' px'));
      el.append(stepRow('Angle', p.angle > 180 ? p.angle - 360 : p.angle, (d) => change(() => rotate(p, d * 15)), -Infinity, Infinity, '°'));
      const { problem, clips } = seesawChecks()[ref.i];
      if (problem) el.append(span(`⚠ It can't stand here: ${problem}. ▶ Test won't start until it has room.`, 'ed-note bad'));
      else if (clips) el.append(span('⚠ Its swing passes through a wall. A marble on that arm can be carried through.', 'ed-note warn'));
    }
  }

  function statusText() {
    const notice = api.notice();
    if (notice) return notice;
    if (pendingPortal) return 'Now click where its partner ring goes. Esc cancels.';
    return TOOLS.find((t) => t.id === tool).help;
  }

  /** A toggle per ghost that plays backwards; mute pads rule it out. */
  function renderReverse() {
    const el = $('ed-reverse');
    el.hidden = draft.takes < 2;
    if (el.hidden) return;
    const blocked = reachableMutes(draft).length > 0;
    el.replaceChildren(span('Backwards', 'ed-label'));
    for (let k = 0; k < draft.takes - 1; k++) {
      const b = document.createElement('button');
      const on = !blocked && draft.reverse.includes(k);
      b.textContent = `◀◀ ghost ${k + 1}`;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
      b.disabled = blocked;
      b.title = `Ghost ${k + 1} replays its take backwards, from where it ended to the spout`;
      b.onclick = () => change(() => (draft.reverse = on ? draft.reverse.filter((r) => r !== k) : [...draft.reverse, k].sort((a, c) => a - c)));
      el.append(b);
    }
    if (blocked) el.append(span('Not with mute pads: a backwards ghost would replay its mutings at the wrong time.', 'ed-note'));
  }

  /** ½× / 1× / 2× per ghost: the speed it replays its take at. Mute pads rule it out, as they do reverse. */
  function renderSpeed() {
    const el = $('ed-speed');
    el.hidden = draft.takes < 2;
    if (el.hidden) return;
    const blocked = reachableMutes(draft).length > 0;
    el.replaceChildren(span('Speed', 'ed-label'));
    for (let k = 0; k < draft.takes - 1; k++) {
      const group = document.createElement('span');
      group.className = 'ed-speed';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', `Ghost ${k + 1} speed`);
      group.append(span(`ghost ${k + 1}`, 'ed-sub'));
      const now = blocked ? 1 : draft.speed?.[k] ?? 1;
      for (const [v, text, what] of [[0.5, '½×', 'at half time: half as fast, twice as long'], [1, '1×', 'at the speed it was played'], [2, '2×', 'at double time: twice as fast, hitting twice as hard']]) {
        const b = document.createElement('button');
        b.textContent = text;
        b.dataset.speed = v;
        b.classList.toggle('active', now === v);
        b.setAttribute('aria-pressed', now === v);
        b.disabled = blocked;
        b.title = `Ghost ${k + 1} replays its take ${what}`;
        b.onclick = () =>
          change(() => {
            const next = { ...draft.speed };
            if (v === 1) delete next[k];
            else next[k] = v;
            draft.speed = next;
          });
        group.append(b);
      }
      el.append(group);
    }
    if (blocked) el.append(span('Not with mute pads: a retimed ghost would replay its mutings at the wrong time.', 'ed-note'));
  }

  function render() {
    if (!active) return;
    $('board-num').textContent = 'Editor';
    $('title').textContent = `✎ ${cleanName(draft.name) || 'Untitled board'}`;
    $('status').textContent = statusText();
    $('takes').replaceChildren();
    if (document.activeElement !== name) name.value = draft.name;
    renderBoards();
    for (const b of panel.querySelectorAll('.tool')) {
      b.classList.toggle('active', b.dataset.tool === tool);
      b.setAttribute('aria-pressed', b.dataset.tool === tool);
    }
    inspector();
    takes.out.textContent = draft.takes;
    takes.minus.disabled = draft.takes <= 1;
    takes.plus.disabled = draft.takes >= LIMITS.takes;
    const p = draft.par ?? autoPar(draft);
    par.out.textContent = p;
    par.minus.disabled = p <= 0;
    par.plus.disabled = p >= LIMITS.par;
    $('ed-par-auto').textContent = draft.par == null ? '(auto)' : '';
    renderReverse();
    renderSpeed();
    for (const type of TYPE_ORDER) {
      const n = draft.tray[type] || 0;
      trays[type].out.textContent = n;
      trays[type].minus.disabled = n <= 0;
      trays[type].plus.disabled = n >= LIMITS.tray;
      trays[type].out.parentElement.parentElement.classList.toggle('none', !n);
    }
    renderEstimate();
    $('ed-undo').disabled = !undoStack.length;
    $('ed-redo').disabled = !redoStack.length;
    $('ed-share').disabled = !draft.solution;
    $('ed-share').title = draft.solution ? 'Copy a link to this board and your solution' : 'Solve your board in Test first. Any change to the board needs a fresh solve.';
    const v = $('ed-verify');
    const n = draft.solution?.flat().length;
    v.className = !draft.solution ? '' : n ? 'ok' : 'warn';
    const bad = seesawChecks().find((c) => c.problem);
    if (bad) {
      v.className = 'warn';
      v.textContent = `⚠ A seesaw can't stand where it is: ${bad.problem}. Fix it to test.`;
    } else if (!draft.solution) v.textContent = '🔒 Solve it in ▶ Test to unlock sharing.';
    else if (!n) v.textContent = '⚠ Solved with no parts at all. Players can just press Run. Share anyway, or make it harder.';
    else v.textContent = `✓ Solved in ${draft.solution.length} take${draft.solution.length > 1 ? 's' : ''} with ${n} part${n === 1 ? '' : 's'}. Ready to share.`;
  }

  // ---------- test, share, links ----------

  const boardKey = () => JSON.stringify({ ...draft, name: '', par: null, solution: null });

  /** The solver estimate for the open board: running (with an abort), done (with a result) or failed (with an error), for this exact board and solution. */
  let est = null;
  const estKey = () => JSON.stringify({ ...draft, name: '', par: null });
  $('ed-est').onclick = () => {
    if (est?.abort) {
      est.abort.abort();
      est = null;
      return render();
    }
    const abort = new AbortController();
    const key = estKey();
    est = { key, abort, progress: 0 };
    const mine = () => est?.abort === abort;
    const run = new Promise((resolve) => resolve(estimateBoard(toLevel(draft), draft.solution, { signal: abort.signal, onProgress: (p) => mine() && ((est.progress = p), renderEstimate()) })));
    run.then(
      (result) => mine() && ((est = { key, result }), renderEstimate()),
      (err) => {
        if (!mine() || err?.name === 'AbortError') return;
        est = { key, error: `⚠ The estimate failed (${err?.message || err}). Try again.` };
        render();
      },
    );
    renderEstimate();
  };

  function renderEstimate() {
    if (est && est.key !== estKey()) {
      est.abort?.abort();
      est = null;
    }
    const last = draft.solution?.at(-1);
    const btn = $('ed-est');
    btn.disabled = !est?.abort && last?.length !== 1;
    btn.title = !draft.solution ? 'Solve your board in Test first' : last.length !== 1 ? 'Works when your last take uses exactly one part' : 'Count the ways to finish your last take with its part, and check it one take early';
    btn.textContent = est?.abort ? `■ Stop (${Math.round(est.progress * 100)}%)` : '📊 Estimate difficulty';
    const out = $('ed-est-out');
    const r = est?.result;
    out.className = est?.error ? 'warn' : r ? (r.cheese ? 'warn' : 'ok') : '';
    if (!r) return (out.textContent = est?.error ?? '');
    const k = draft.solution.length;
    const part = PART_TYPES[r.type].label.toLowerCase();
    const cheese = r.cheese == null ? '' : r.cheese ? ` ⚠ About ${r.cheese} finish it a take early.` : ' No single-part finish a take early.';
    out.textContent = `About ${r.key} ways to finish take ${k} with one ${part}: difficulty ${r.difficulty} of 5.${cheese}`;
  }
  const linkFor = (d) => `${location.origin}${location.pathname}#custom/${encodeBoard(d)}`;
  const shareUrl = () => (draft.solution ? linkFor(draft) : null);

  function share() {
    const url = shareUrl();
    if (url) api.showShare(url, 'Share this board');
  }

  function test() {
    const bad = seesawChecks().findIndex((c) => c.problem);
    if (bad >= 0) {
      selected = { kind: 'seesaw', i: bad };
      api.notify(`That seesaw can't stand there: ${seesawChecks()[bad].problem}. Give it room to swing first.`);
      return render();
    }
    const key = boardKey();
    const lv = toLevel(draft, { hint: draft.solution ? SOLVED_HINT : 'Testing your draft. Solve it to unlock sharing.' });
    close();
    api.playCustom(lv, {
      label: 'Test',
      editLabel: '✎ Edit board',
      edit: open,
      shareUrl,
      onSolve(solution) {
        if (boardKey() !== key || !verifySolution(toLevel(draft), solution)) return;
        const kept = draft.solution?.flat().length;
        if (kept < solution.flat().length) return api.notify?.(`Your stored solution uses only ${kept} part${kept === 1 ? '' : 's'}, so it stays.`);
        draft.solution = solution;
        store();
        cached = null;
        const now = toLevel(draft);
        lv.par = now.par;
        lv.solution = now.solution;
        lv.hint = SOLVED_HINT;
      },
      buttons: () => [shareUrl() && ['🔗 Share board', share, true], ['✎ Edit board', open, !shareUrl()]],
    });
  }

  function openLink(code) {
    const d = decodeBoard(code);
    if (!d) {
      toast("That board link is broken, so here's the board list instead.");
      return false;
    }
    if (d.solution && !verifySolution(toLevel(d), d.solution)) d.solution = null;
    const remix = () => {
      const copy = { ...clone(d), solution: null };
      if (untouched()) change(() => (draft = withId(draft.id, copy)));
      else if (!newBoard(copy)) return;
      open();
      api.notify(shelf.list.length > 1 ? 'Copied into a new board. Your other boards are in the list at the top.' : 'Copied into your editor.');
    };
    api.playCustom(toLevel(d, { hint: 'A player-made board. ✎ Remix copies it into your editor.' }), {
      label: 'Custom',
      editLabel: '✎ Remix',
      edit: remix,
      shareUrl: () => (d.solution ? linkFor(d) : null),
      onSolve: null,
      buttons: () => [['✎ Remix', remix], ['▦ All boards', api.openSelect, true]],
    });
    return true;
  }

  let toastTimer = 0;
  function toast(text) {
    let el = $('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      document.body.append(el);
    }
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 5000);
  }

  function open() {
    api.closeSelect();
    api.halt();
    history.replaceState(null, '', '#edit');
    active = true;
    cancelDrag();
    hover = null;
    pendingPortal = null;
    document.body.classList.add('editing');
    canvas.style.cursor = cursor();
    render();
  }

  function close() {
    if (!active) return;
    est?.abort?.abort();
    est = null;
    cancelDrag();
    active = false;
    pendingPortal = null;
    document.body.classList.remove('editing');
    canvas.style.cursor = 'default';
  }

  return {
    get active() {
      return active;
    },
    get draft() {
      return draft;
    },
    open,
    close,
    draw,
    render,
    onKey,
    openLink,
    boards() {
      shelf.list[shelf.current] = draft;
      return shelf.list.map((d, i) => ({ i, name: cleanName(d.name) || 'Untitled board', solved: !!d.solution, blank: isBlank(d), level: toLevel(d) }));
    },
    openBoard(i) {
      if (i !== shelf.current) switchTo(i);
      open();
    },
    openNew() {
      if (untouched() || newBoard()) open();
    },
    test,
    shareUrl,
  };
}
