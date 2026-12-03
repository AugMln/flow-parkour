// État du monde + pas de simulation à 60 Hz. Pur et déterministe : ni DOM, ni horloge, ni Math.random.
import { DT, RADIUS, type SimParams } from './constants';
import type { Level } from './geometry';
import { BTN } from './input';
import { airStep, groundStep, checkHazards, MODE } from './player';

export type SimEventType =
  | 'jump' | 'land' | 'launch' | 'slide' | 'bump' | 'death' | 'respawn' | 'checkpoint' | 'finish' | 'bonk' | 'corner';

export interface SimEvent { type: SimEventType; x: number; y: number; v: number }

export interface Player {
  x: number; y: number; // centre du cercle du bas
  vx: number; vy: number;
  mode: number;
  edge: number; s: number; gsp: number; // au sol : arête, abscisse du point de contact, vitesse le long du sol
  sliding: boolean; crouch: boolean;
  facing: number;
  coyote: number; jumpBuffer: number; jumpRise: boolean;
  lastNx: number; lastNy: number;
  airFrames: number; groundFrames: number;
  slideCooldown: number; deathTimer: number; skid: boolean;
  prevButtons: number;
}

export interface World {
  level: Level;
  params: SimParams;
  p: Player;
  frame: number;
  time: number; // images chronométrées
  timerRunning: boolean;
  finished: boolean;
  checkpoint: number; // -1 = départ
  splits: number[];
  deaths: number;
  freeze: number; // arrêt sur image restant
  events: SimEvent[];
}

export function createWorld(level: Level, params: SimParams): World {
  const w: World = {
    level, params: { ...params },
    p: {
      x: level.spawn.x, y: level.spawn.y, vx: 0, vy: 0, mode: MODE.AIR,
      edge: 0, s: 0, gsp: 0, sliding: false, crouch: false, facing: 1,
      coyote: 0, jumpBuffer: 0, jumpRise: false, lastNx: 0, lastNy: -1,
      airFrames: 0, groundFrames: 0, slideCooldown: 0, deathTimer: 0, skid: false, prevButtons: 0,
    },
    frame: 0, time: 0, timerRunning: false, finished: false, checkpoint: -1, splits: [], deaths: 0, freeze: 0,
    events: [],
  };
  return w;
}

export function emit(w: World, type: SimEventType, v = 0) {
  w.events.push({ type, x: w.p.x, y: w.p.y, v });
}

export function step(w: World, buttons: number): void {
  w.events.length = 0;
  const p = w.p, P = w.params;
  const pressed = buttons & ~p.prevButtons;
  p.prevButtons = buttons;
  w.frame++;
  if (!w.timerRunning && !w.finished && buttons !== 0) w.timerRunning = true;
  if (pressed & BTN.JUMP) p.jumpBuffer = P.bufferFrames + 1;

  if (w.freeze > 0) { w.freeze--; return; } // arrêt sur image : le chrono s'arrête aussi (équitable)
  if (w.timerRunning && !w.finished) w.time++;

  if (p.mode === MODE.DEAD) {
    if (--p.deathTimer <= 0) respawn(w);
    return;
  }

  const dir = (buttons & BTN.RIGHT ? 1 : 0) - (buttons & BTN.LEFT ? 1 : 0);
  const slideHeld = (buttons & (BTN.DOWN | BTN.SLIDE)) !== 0;
  const jumpHeld = (buttons & BTN.JUMP) !== 0;
  if (p.slideCooldown > 0) p.slideCooldown--;

  if (p.mode === MODE.GROUND) {
    if (groundStep(w, dir, slideHeld)) airStep(w, dir, slideHeld, jumpHeld, true); // saut : on bouge dès cette image
  } else {
    airStep(w, dir, slideHeld, jumpHeld, false);
  }
  if (p.jumpBuffer > 0) p.jumpBuffer--;

  if (p.mode === MODE.GROUND) { p.groundFrames++; p.airFrames = 0; } else { p.airFrames++; p.groundFrames = 0; }

  if (checkHazards(w) || p.y > w.level.killY) { die(w); return; }

  // points de passage et arrivée
  const cps = w.level.checkpoints;
  while (w.checkpoint + 1 < cps.length && p.x >= cps[w.checkpoint + 1].x) {
    w.checkpoint++;
    w.splits.push(w.time);
    emit(w, 'checkpoint', w.checkpoint);
  }
  if (!w.finished && p.x >= w.level.finishX) {
    w.finished = true;
    w.timerRunning = false;
    emit(w, 'finish', w.time);
  }
}

function die(w: World) {
  const p = w.p;
  p.mode = MODE.DEAD;
  p.deathTimer = w.params.deathFrames;
  w.deaths++;
  emit(w, 'death', Math.sqrt(p.vx * p.vx + p.vy * p.vy));
}

function respawn(w: World) {
  const p = w.p;
  const cp = w.checkpoint >= 0 ? w.level.checkpoints[w.checkpoint] : null;
  p.x = cp ? cp.sx : w.level.spawn.x;
  p.y = cp ? cp.sy : w.level.spawn.y;
  p.vx = 0; p.vy = 0; p.gsp = 0;
  p.mode = MODE.AIR; p.sliding = false; p.crouch = false;
  p.coyote = 0; p.jumpBuffer = 0; p.jumpRise = false;
  emit(w, 'respawn');
}

export function speedOf(p: Player) {
  return Math.sqrt(p.vx * p.vx + p.vy * p.vy);
}

export { RADIUS, DT };
