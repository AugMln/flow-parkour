// Boucle principale : simulation à pas fixe 60 Hz (déterministe) + rendu interpolé à la fréquence de l'écran.
import './style.css';
import { Audio } from './audio/audio';
import { Panel, loadSimParams, loadViewParams, toast } from './debug/panel';
import { formatTime, loadBest, saveBest, type Recording } from './debug/recorder';
import { Input } from './input/input';
import { testLevel } from './levels/test';
import { Renderer, type GhostView } from './render/renderer';
import { toKmh } from './render/presentation';
import { DT } from './sim/constants';
import { buildLevel } from './sim/geometry';
import { hashWorld } from './sim/hash';
import { MODE } from './sim/player';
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
const elTimer = $('timer'), elKmh = $('kmh'), elSplit = $('split'), elBest = $('best'), elMsg = $('msg');

let world: World = createWorld(level, sim);
let rec: Recording = newRecording();
let recording = true;
let lastRec: Recording | null = null;
let mode: 'play' | 'replay' = 'play';
let replayIdx = 0;
let replayRec: Recording | null = null;
let ghost: { w: World; rec: Recording; i: number; px: number; py: number } | null = null;
let ghostOn = true;
let timeScale = 1;
let prevX = world.p.x, prevY = world.p.y;
let started = false;
let halted = false; // monde figé après la fin d'un replay
let policy: ((w: World) => number) | null = null; // pilote automatique (tests)

function newRecording(): Recording {
  return { params: { ...sim }, inputs: [], device: input.device, finished: false, time: 0, hash: '', tampered: false };
}

function bestFor() { return loadBest(input.device); }

function showMsg(html: string, ms = 0) {
  elMsg.innerHTML = html;
  elMsg.classList.add('show');
  clearTimeout((elMsg as any)._t);
  if (ms) (elMsg as any)._t = setTimeout(() => elMsg.classList.remove('show'), ms);
}
function hideMsg() { elMsg.classList.remove('show'); }

function restart() {
  if (mode === 'play' && rec.inputs.length > 0) {
    if (!rec.finished) { rec.hash = hashWorld(world); rec.time = world.time; }
    lastRec = rec;
  }
  mode = 'play';
  halted = false;
  world = createWorld(level, sim);
  rec = newRecording();
  recording = true;
  const best = bestFor();
  ghost = ghostOn && best ? { w: createWorld(level, best.params), rec: best, i: 0, px: level.spawn.x, py: level.spawn.y } : null;
  prevX = world.p.x; prevY = world.p.y;
  renderer.snapTo(world.p.x, world.p.y);
  elSplit.textContent = '';
  hideMsg();
  updateBestLabel();
}

function startReplay() {
  if (mode === 'play' && rec.inputs.length > 0) {
    if (!rec.finished) { rec.hash = hashWorld(world); rec.time = world.time; }
    lastRec = rec;
  }
  if (!lastRec) { toast('Aucune tentative à revoir'); return; }
  mode = 'replay';
  halted = false;
  replayRec = lastRec;
  replayIdx = 0;
  world = createWorld(level, lastRec.params);
  rec = newRecording();
  recording = false;
  ghost = null;
  prevX = world.p.x; prevY = world.p.y;
  renderer.snapTo(world.p.x, world.p.y);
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

function updateBestLabel() {
  const b = bestFor();
  elBest.textContent = b ? `record ${input.device === 'tactile' ? 'tactile' : 'clavier/manette'} : ${formatTime(b.time)}` : '';
}

function onFinish() {
  rec.finished = true;
  rec.time = world.time;
  rec.hash = hashWorld(world);
  (rec as any).splits = [...world.splits];
  recording = false;
  const best = bestFor();
  const t = formatTime(world.time);
  if (rec.tampered) {
    showMsg(`<span class="big">${t}</span>constantes modifiées pendant la course : non enregistré\nR pour recommencer`);
  } else if (!best || world.time < best.time) {
    saveBest(rec);
    const d = best ? ` (−${((best.time - world.time) / 60).toFixed(2)} s)` : '';
    showMsg(`<span class="big">${t}</span>NOUVEAU RECORD${d}\nR pour recommencer · T pour revoir`);
  } else {
    showMsg(`<span class="big">${t}</span>record ${formatTime(best.time)} (+${((world.time - best.time) / 60).toFixed(2)} s)\nR pour recommencer · T pour revoir`);
  }
  updateBestLabel();
}

function onCheckpoint(i: number) {
  const best = bestFor() as (Recording & { splits?: number[] }) | null;
  const t = world.splits[i];
  if (best?.splits && best.splits[i] !== undefined) {
    const d = (t - best.splits[i]) / 60;
    elSplit.textContent = `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
    elSplit.className = d <= 0 ? 'ahead' : 'behind';
  } else {
    elSplit.textContent = formatTime(t);
    elSplit.className = '';
  }
  clearTimeout((elSplit as any)._t);
  (elSplit as any)._t = setTimeout(() => { elSplit.textContent = ''; }, 2500);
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
}
input.onFirstInput = () => { begin(); audio.start(); if (input.device === 'tactile') document.body.classList.add('touch'); rec.device = input.device; updateBestLabel(); };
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
renderer.snapTo(world.p.x, world.p.y);
updateBestLabel();

// --- boucle
let acc = 0;
let last = performance.now();
let frameTimes: number[] = [];
let lastMoved = 0;

function frame(now: number) {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frameTimes.push(realDt);
  if (frameTimes.length > 120) frameTimes.shift();
  input.poll();

  if (started || policy) acc += realDt * timeScale;
  let steps = 0;
  const p = world.p;
  while (acc >= DT && steps < 6) {
    prevX = p.x; prevY = p.y;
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
      if (ev.type === 'respawn') { prevX = p.x; prevY = p.y; }
      if (ev.type === 'finish' && mode === 'play' && recording) onFinish();
      if (ev.type === 'checkpoint') onCheckpoint(ev.v);
      if (view.vibration && navigator.vibrate) {
        if (ev.type === 'land' && ev.v > 900) navigator.vibrate(Math.min(40, ev.v / 60));
        else if (ev.type === 'death') navigator.vibrate(60);
      }
    }
    renderer.onEvents(world.events, world);
    audio.onEvents(world.events);
    if (ghost) {
      ghost.px = ghost.w.p.x; ghost.py = ghost.w.p.y;
      if (ghost.i < ghost.rec.inputs.length) step(ghost.w, ghost.rec.inputs[ghost.i++]);
    }
    acc -= DT;
    steps++;
  }
  if (steps === 6) acc = 0;

  const alpha = Math.min(1, acc / DT);
  const ix = prevX + (p.x - prevX) * alpha, iy = prevY + (p.y - prevY) * alpha;
  let gv: GhostView | null = null;
  if (ghost) {
    const g = ghost.w.p;
    gv = { x: ghost.px + (g.x - ghost.px) * alpha, y: ghost.py + (g.y - ghost.py) * alpha, crouch: g.crouch, facing: g.facing, visible: g.mode !== MODE.DEAD };
  }
  renderer.draw(world, ix, iy, realDt, world.freeze > 0, gv);

  const sp = speedOf(p);
  const moved = Math.abs(ix - lastMoved);
  lastMoved = ix;
  audio.update(sp, p.mode === MODE.GROUND, p.sliding, p.mode !== MODE.DEAD, moved, realDt);

  elTimer.textContent = formatTime(world.time);
  elKmh.textContent = String(Math.round(toKmh(p.mode === MODE.DEAD ? 0 : sp)));
  if (panel.visible && (world.frame & 7) === 0) {
    const st = p.mode === MODE.DEAD ? 'mort' : p.mode === MODE.AIR ? 'air' : p.sliding ? 'glissade' : 'sol';
    const e = level.edges[p.edge];
    const ang = p.mode === MODE.GROUND ? Math.round((Math.atan2(e.ty, e.tx) * 180) / Math.PI) : 0;
    const fps = Math.round(frameTimes.length / frameTimes.reduce((a, b) => a + b, 0));
    panel.setInfo(`${st} · ${Math.round(sp)} px/s · pente ${ang}° · ${fps} fps`);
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
  hash: () => hashWorld(world),
  /** Simule hors écran une suite d'entrées depuis le départ, renvoie l'empreinte finale. */
  simulate(inputs: number[]) {
    const w = createWorld(level, sim);
    for (const b of inputs) step(w, b);
    return { hash: hashWorld(w), x: w.p.x, y: w.p.y, time: w.time };
  },
  fps: () => Math.round(frameTimes.length / frameTimes.reduce((a, b) => a + b, 0)),
};
