// Boucle principale : simulation à pas fixe 60 Hz (déterministe) + rendu interpolé à la fréquence de l'écran.
import './style.css';
import { Audio } from './audio/audio';
import { Autoplay } from './debug/autoplay';
import { Panel, loadSimParams, loadViewParams, toast } from './debug/panel';
import { formatTime, loadBest, saveBest, type Recording } from './debug/recorder';
import { Input } from './input/input';
import { testLevel } from './levels/test';
import { Renderer, type GhostView } from './render/renderer';
import { DT } from './sim/constants';
import { buildLevel } from './sim/level';
import { hashWorld } from './sim/hash';
import { MODE, collideAt, findAnchor } from './sim/player';
import { createWorld, speedOf, step, type World } from './sim/world';

const level = buildLevel(testLevel());
const sim = loadSimParams();
const view = loadViewParams();

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas, view);
renderer.setLevel(level);
const audio = new Audio(view);
const input = new Input(canvas, view);

const $ = (id: string) => document.getElementById(id)!;
const elTimer = $('timer'), elDeaths = $('deaths'), elRoom = $('room'), elSplit = $('split'), elBest = $('best'), elMsg = $('msg');

type Rec = Recording & { splits?: number[] };
let world: World = createWorld(level, sim);
let rec: Rec = newRecording();
let recording = true;
let lastRec: Rec | null = null;
let mode: 'play' | 'replay' = 'play';
let replayIdx = 0;
let replayRec: Rec | null = null;
let ghost: { w: World; rec: Rec; i: number; px: number; py: number } | null = null;
let ghostOn = true;
let timeScale = 1;
// position affichée = pixel entier + reste sous-pixel (mouvement fluide, collisions inchangées)
// (sauf si le reste pousse dans un mur : on resterait à trembler d'un demi-pixel contre lui)
const ex = (q: World['p']) => q.rx !== 0 && collideAt(world, q.x + Math.sign(q.rx), q.y, q.duck) ? q.x : q.x + q.rx;
const ey = (q: World['p']) => q.y + q.ry;
let prevX = ex(world.p), prevY = ey(world.p);
let started = false;
let halted = false; // monde figé après la fin d'un replay
let policy: ((w: World) => number) | null = null; // pilote automatique (tests)

function newRecording(): Rec {
  return { params: { ...sim }, inputs: [], device: input.device, finished: false, time: 0, hash: '', tampered: false };
}
const bestFor = () => loadBest(input.device) as Rec | null;

function showMsg(html: string, ms = 0) {
  elMsg.innerHTML = html;
  elMsg.classList.add('show');
  clearTimeout((elMsg as any)._t);
  if (ms) (elMsg as any)._t = setTimeout(() => elMsg.classList.remove('show'), ms);
}
const hideMsg = () => elMsg.classList.remove('show');

function closeAttempt() {
  if (mode === 'play' && rec.inputs.length > 0) {
    if (!rec.finished) { rec.hash = hashWorld(world); rec.time = world.time; }
    lastRec = rec;
  }
}

function restart() {
  closeAttempt();
  mode = 'play';
  halted = false;
  world = createWorld(level, sim);
  rec = newRecording();
  recording = true;
  input.autoDir = 1;
  const best = bestFor();
  ghost = ghostOn && best ? { w: createWorld(level, best.params), rec: best, i: 0, px: level.rooms[0].spawns[0].x, py: level.rooms[0].spawns[0].y } : null;
  prevX = ex(world.p); prevY = ey(world.p);
  renderer.snapTo(world);
  elSplit.textContent = '';
  hideMsg();
  updateHud(true);
}

function startReplay() {
  closeAttempt();
  if (!lastRec) { toast('Aucune tentative à revoir'); return; }
  mode = 'replay';
  halted = false;
  replayRec = lastRec;
  replayIdx = 0;
  world = createWorld(level, lastRec.params);
  rec = newRecording();
  recording = false;
  ghost = null;
  prevX = ex(world.p); prevY = ey(world.p);
  renderer.snapTo(world);
  showMsg('▶ REVOIR', 1200);
}

function endReplay() {
  const ok = hashWorld(world) === replayRec!.hash;
  showMsg(ok ? `Replay identique au bit près ✓\n<small>empreinte ${replayRec!.hash}</small>\nR pour rejouer`
    : `Replay différent ✗ (bug de déterminisme)\nR pour rejouer`);
  mode = 'play';
  recording = false;
  halted = true;
  replayRec = null;
}

function updateHud(force = false) {
  elTimer.textContent = formatTime(world.time);
  const d = String(world.deaths);
  if (force || elDeaths.textContent !== d) elDeaths.textContent = d;
  const b = bestFor();
  if (force) elBest.textContent = b ? `record ${input.device === 'tactile' ? 'tactile' : 'clavier/manette'} : ${formatTime(b.time)}` : '';
}

function showRoomName(i: number) {
  elRoom.textContent = level.rooms[i].name;
  elRoom.classList.add('show');
  clearTimeout((elRoom as any)._t);
  (elRoom as any)._t = setTimeout(() => elRoom.classList.remove('show'), 1800);
}

function onRoom(i: number) {
  showRoomName(i);
  const best = bestFor();
  const k = world.splits.length - 1;
  const t = world.splits[k];
  if (best?.splits && best.splits[k] !== undefined) {
    const d = (t - best.splits[k]) / 60;
    elSplit.textContent = `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
    elSplit.className = d <= 0 ? 'ahead' : 'behind';
  } else {
    elSplit.textContent = formatTime(t);
    elSplit.className = '';
  }
  clearTimeout((elSplit as any)._t);
  (elSplit as any)._t = setTimeout(() => { elSplit.textContent = ''; }, 2500);
}

function onFinish() {
  rec.finished = true;
  rec.time = world.time;
  rec.hash = hashWorld(world);
  rec.splits = [...world.splits];
  recording = false;
  const best = bestFor();
  const t = formatTime(world.time);
  const morts = `${world.deaths} mort${world.deaths > 1 ? 's' : ''}`;
  if (rec.tampered || policy) {
    showMsg(`<span class="big">${t}</span>${morts}\n${policy ? 'pilote automatique' : 'constantes modifiées pendant la course'} : non enregistré\nR pour recommencer`);
  } else if (!best || world.time < best.time) {
    saveBest(rec);
    const d = best ? ` (−${((best.time - world.time) / 60).toFixed(2)} s)` : '';
    showMsg(`<span class="big">${t}</span>${morts} · NOUVEAU RECORD${d}\nR pour recommencer · T pour revoir`);
  } else {
    showMsg(`<span class="big">${t}</span>${morts} · record ${formatTime(best.time)} (+${((world.time - best.time) / 60).toFixed(2)} s)\nR pour recommencer · T pour revoir`);
  }
  updateHud(true);
}

// --- panneau
const panel = new Panel(sim, view, {
  restart,
  replay: startReplay,
  toggleGhost: () => { ghostOn = !ghostOn; if (!ghostOn) ghost = null; return ghostOn; },
  setSlowmo: (on) => { timeScale = on ? 0.25 : 1; },
  simChanged: () => {
    if (mode === 'play') { Object.assign(world.params, sim); rec.tampered = true; }
    renderer.resize();
  },
});

input.onAction = (a) => {
  if (a === 'restart') restart();
  else if (a === 'panel') panel.toggle();
  else if (a === 'replay') startReplay();
  else if (a === 'ghost') { ghostOn = !ghostOn; panel.setGhost(ghostOn); if (!ghostOn) ghost = null; toast(ghostOn ? 'Fantôme activé (au prochain départ)' : 'Fantôme désactivé'); }
  else if (a === 'slowmo') { timeScale = timeScale === 1 ? 0.25 : 1; panel.setSlowmo(timeScale !== 1); toast(timeScale === 1 ? 'Vitesse normale' : 'Ralenti ×0,25'); }
};

function begin() {
  if (started) return;
  started = true;
  $('start').classList.add('hidden');
  audio.start();
  showRoomName(world.room);
}
input.onFirstInput = () => {
  begin();
  if (input.device === 'tactile') document.body.classList.add('touch');
  rec.device = input.device;
  updateHud(true);
};
$('start').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (e.pointerType !== 'mouse') {
    document.body.classList.add('touch');
    const el = document.documentElement as any;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.then?.(() => (screen.orientation as any)?.lock?.('landscape').catch(() => {})).catch?.(() => {});
  }
  begin();
});
addEventListener('keydown', () => audio.start());
$('btnRestart').addEventListener('pointerdown', (e) => { e.stopPropagation(); restart(); });
$('btnPanel').addEventListener('pointerdown', (e) => { e.stopPropagation(); panel.toggle(); });

addEventListener('resize', () => renderer.resize());
renderer.resize();
renderer.snapTo(world);
updateHud(true);

// --- boucle
let acc = 0;
let last = performance.now();
const frameTimes: number[] = [];

function frame(now: number) {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frameTimes.push(realDt);
  if (frameTimes.length > 120) frameTimes.shift();
  input.canGrapple = world.p.mode === MODE.AIR && !world.p.hook && findAnchor(world) >= 0;
  input.poll();

  if (started || policy) acc += realDt * timeScale;
  let steps = 0;
  const p = world.p;
  while (acc >= DT && steps < 6) {
    prevX = ex(p); prevY = ey(p);
    let b: number;
    if (mode === 'replay') {
      if (replayIdx >= replayRec!.inputs.length) { endReplay(); acc = 0; break; }
      b = replayRec!.inputs[replayIdx++];
    } else {
      b = policy ? policy(world) : input.sample();
      if (!recording && world.finished) b = 0;
    }
    if (!halted) step(world, b);
    if (mode === 'play' && recording) {
      rec.inputs.push(b);
      if (rec.inputs.length === 1) rec.device = input.device;
    }
    for (const ev of world.events) {
      if (ev.type === 'respawn') { prevX = ex(p); prevY = ey(p); input.autoDir = 1; }
      if (ev.type === 'walljump') input.autoDir = ev.v;
      if (ev.type === 'finish' && mode === 'play' && recording) onFinish();
      if (ev.type === 'room') onRoom(ev.v);
      if (view.vibration && navigator.vibrate && input.device === 'tactile') {
        if (ev.type === 'land' && ev.v > 200) navigator.vibrate(12);
        else if (ev.type === 'death') navigator.vibrate(50);
      }
    }
    renderer.onEvents(world.events, world);
    audio.onEvents(world.events);
    if (ghost) {
      ghost.px = ex(ghost.w.p); ghost.py = ey(ghost.w.p);
      if (ghost.i < ghost.rec.inputs.length) step(ghost.w, ghost.rec.inputs[ghost.i++]);
    }
    acc -= DT;
    steps++;
  }
  if (steps === 6) acc = 0;

  const alpha = Math.min(1, acc / DT);
  const ix = prevX + (ex(p) - prevX) * alpha, iy = prevY + (ey(p) - prevY) * alpha;
  let gv: GhostView | null = null;
  if (ghost) {
    const g = ghost.w.p;
    gv = { x: ghost.px + (ex(g) - ghost.px) * alpha, y: ghost.py + (ey(g) - ghost.py) * alpha, duck: g.duck, facing: g.facing, visible: g.mode !== MODE.DEAD };
  }
  renderer.draw(world, ix, iy, realDt, gv, input.device === 'tactile' ? input.touchUi() : null);

  const sp = speedOf(p);
  audio.update(sp, p.mode === MODE.GROUND || p.wallSlide !== 0, (p.duck && Math.abs(p.vx) > world.params.slideMinSpeed) || p.wallSlide !== 0, p.mode !== MODE.DEAD, Math.abs(p.vx) * realDt, realDt);
  updateHud();
  if (panel.visible && (world.frame & 7) === 0) {
    const st = p.mode === MODE.DEAD ? 'mort' : p.hook ? 'grappin' : p.dashTimer > 0 || p.dashPending ? 'dash' : p.wallSlide ? 'mur' : p.mode === MODE.AIR ? 'air' : p.duck ? (Math.abs(p.vx) > world.params.slideMinSpeed ? 'glissade' : 'accroupi') : 'sol';
    const fps = Math.round(frameTimes.length / frameTimes.reduce((a, b) => a + b, 0));
    panel.setInfo(`${st} · vx ${Math.round(p.vx)} vy ${Math.round(p.vy)} · ${fps} fps`);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- accès pour les tests automatiques (Playwright)
(window as any).__game = {
  get world() { return world; },
  input,
  level,
  sim,
  view,
  restart,
  begin,
  replay: startReplay,
  setPolicy(f: ((w: World) => number) | null) { policy = f; },
  autoplay(on: boolean) { const bot = new Autoplay(); policy = on ? (w) => bot.next(w) : null; },
  hash: () => hashWorld(world),
  simulate(inputs: number[]) {
    const w = createWorld(level, sim);
    for (const b of inputs) step(w, b);
    return { hash: hashWorld(w), x: w.p.x, y: w.p.y, time: w.time };
  },
  fps: () => Math.round(frameTimes.length / frameTimes.reduce((a, b) => a + b, 0)),
};
