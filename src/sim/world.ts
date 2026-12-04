// État du monde + pas de simulation à 60 Hz. Pur et déterministe : ni DOM, ni horloge, ni Math.random.
import { PH, type SimParams } from './constants';
import { BTN } from './input';
import { hazardIn, roomAt, type Level } from './level';
import { MODE, heightOf, onGround, updatePlayer } from './player';
import { PW } from './constants';

export type SimEventType =
  | 'jump' | 'slidejump' | 'walljump' | 'wallslide' | 'dash' | 'superjump' | 'superwalljump' | 'refill' | 'hook' | 'unhook' | 'land' | 'slide' | 'bump' | 'bonk' | 'corner' | 'death' | 'respawn' | 'room' | 'finish';

export interface SimEvent { type: SimEventType; x: number; y: number; v: number }

export interface Player {
  x: number; y: number; // pieds (centre bas), pixels entiers
  rx: number; ry: number; // restes sous-pixel
  vx: number; vy: number;
  mode: number; // MODE.AIR / GROUND / DEAD (pour le rendu)
  duck: boolean;
  facing: number;
  coyote: number; jumpBuffer: number;
  jumpHold: number;
  forceDir: number; forceTimer: number; // direction imposée après un rebond mural
  wallSlide: number; // -1 / 1 : glisse contre un mur à gauche / droite, 0 sinon
  dashes: number; // dashs disponibles (0 ou 1)
  dashBuffer: number;
  dashPending: number; // 1 = dash déclenché, direction lue à la fin de l'arrêt sur image
  dashTimer: number; dashCooldown: number;
  dashDX: number; dashDY: number; // direction du dash en cours (-1, 0, 1)
  hook: number; // anneau accroché (indice + 1), 0 = aucun
  ropeLen: number;
  hookLock: number; // 1 = il faut relâcher le bouton avant de se raccrocher
  maxFallCur: number;
  deathTimer: number;
  airFrames: number; groundFrames: number;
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
  room: number;
  freeze: number; // arrêt sur image (images restantes) : rien ne bouge, le chrono tourne
  spawn: { x: number; y: number };
  splits: number[]; // temps à l'entrée de chaque salle
  deaths: number;
  events: SimEvent[];
}

export function createWorld(level: Level, params: SimParams): World {
  const s = level.rooms[0].spawns[0];
  return {
    level, params: { ...params },
    p: {
      x: s.x, y: s.y, rx: 0, ry: 0, vx: 0, vy: 0, mode: MODE.GROUND, duck: false, facing: 1,
      coyote: 0, jumpBuffer: 0, jumpHold: 0, forceDir: 0, forceTimer: 0, wallSlide: 0, dashes: 1, dashBuffer: 0, dashPending: 0, dashTimer: 0, dashCooldown: 0, dashDX: 0, dashDY: 0, hook: 0, ropeLen: 0, hookLock: 0, maxFallCur: params.maxFall,
      deathTimer: 0, airFrames: 0, groundFrames: 0, prevButtons: 0,
    },
    frame: 0, time: 0, timerRunning: false, finished: false, room: 0, freeze: 0, spawn: { ...s }, splits: [], deaths: 0,
    events: [],
  };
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
  if (w.timerRunning && !w.finished) w.time++;
  if (pressed & BTN.JUMP) p.jumpBuffer = P.bufferFrames + 1;
  if (pressed & BTN.DASH) p.dashBuffer = P.bufferFrames + 1;
  if (w.freeze > 0) { w.freeze--; return; } // les appuis pendant l'arrêt sont mémorisés

  if (p.mode === MODE.DEAD) {
    if (--p.deathTimer <= 0) respawn(w);
    if (p.jumpBuffer > 0) p.jumpBuffer--;
    if (p.dashBuffer > 0) p.dashBuffer--;
    return;
  }

  const dir = (buttons & BTN.RIGHT ? 1 : 0) - (buttons & BTN.LEFT ? 1 : 0);
  const down = (buttons & (BTN.DOWN | BTN.SLIDE)) !== 0;
  const vdir = (buttons & BTN.DOWN ? 1 : 0) - (buttons & BTN.UP ? 1 : 0);
  updatePlayer(w, dir, vdir, down, (buttons & BTN.JUMP) !== 0, (buttons & BTN.GRAPPLE) !== 0);
  if (p.jumpBuffer > 0) p.jumpBuffer--;
  if (p.dashBuffer > 0) p.dashBuffer--;

  const g = onGround(w);
  p.mode = g ? MODE.GROUND : MODE.AIR;
  if (g) { p.groundFrames++; p.airFrames = 0; } else { p.airFrames++; p.groundFrames = 0; }

  // pics et arrivée
  const h = heightOf(p.duck);
  const hz = hazardIn(w.level, p.x - PW / 2, p.y - h, PW, h, p.vy);
  if (hz === 'spike') { die(w); return; }
  if (hz === 'finish' && !w.finished) {
    w.finished = true;
    w.timerRunning = false;
    emit(w, 'finish', w.time);
  }

  // salles : on change de salle en passant par une ouverture ; tomber hors du monde = mort
  const cy = p.y - PH / 2;
  const r = roomAt(w.level, p.x, cy);
  if (r !== w.room) {
    if (r >= 0) {
      w.room = r;
      w.splits.push(w.time);
      const room = w.level.rooms[r];
      let best = room.spawns[0], bd = Infinity;
      for (const s of room.spawns) {
        const d = (s.x - p.x) * (s.x - p.x) + (s.y - p.y) * (s.y - p.y);
        if (d < bd) { bd = d; best = s; }
      }
      w.spawn = { x: best.x, y: best.y };
      emit(w, 'room', r);
    } else {
      const room = w.level.rooms[w.room];
      if (cy >= room.y + room.h) { die(w); return; }
      // bord de salle sans voisine : mur invisible
      if (p.x < room.x + PW / 2) { p.x = room.x + PW / 2; p.vx = 0; p.rx = 0; }
      if (p.x > room.x + room.w - PW / 2) { p.x = room.x + room.w - PW / 2; p.vx = 0; p.rx = 0; }
      if (cy < room.y) { p.y = room.y + PH / 2; if (p.vy < 0) p.vy = 0; }
    }
  }
}

function die(w: World) {
  const p = w.p;
  p.mode = MODE.DEAD;
  p.hook = 0;
  p.deathTimer = w.params.deathFrames;
  w.deaths++;
  emit(w, 'death', Math.sqrt(p.vx * p.vx + p.vy * p.vy));
}

function respawn(w: World) {
  const p = w.p;
  p.x = w.spawn.x; p.y = w.spawn.y;
  p.rx = 0; p.ry = 0; p.vx = 0; p.vy = 0;
  p.mode = MODE.GROUND; p.duck = false;
  p.coyote = 0; p.jumpBuffer = 0; p.jumpHold = 0; p.forceTimer = 0; p.wallSlide = 0; p.dashes = 1; p.dashBuffer = 0; p.dashPending = 0; p.dashTimer = 0; p.dashCooldown = 0; w.freeze = 0; p.hook = 0; p.hookLock = 1; p.maxFallCur = w.params.maxFall;
  emit(w, 'respawn');
}

export function speedOf(p: Player) {
  return Math.sqrt(p.vx * p.vx + p.vy * p.vy);
}
