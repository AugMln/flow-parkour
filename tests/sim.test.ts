import { describe, expect, it } from 'vitest';
import { defaultSimParams, RADIUS, type SimParams } from '../src/sim/constants';
import { buildLevel, type LevelDef } from '../src/sim/geometry';
import { hashWorld } from '../src/sim/hash';
import { BTN } from '../src/sim/input';
import { MODE } from '../src/sim/player';
import { makeRng, nextU32 } from '../src/sim/rng';
import { createWorld, step, type World } from '../src/sim/world';
import { rect, Path } from '../src/levels/builder';
import { testLevel } from '../src/levels/test';

function world(def: LevelDef, params: Partial<SimParams> = {}): World {
  return createWorld(buildLevel(def), { ...defaultSimParams(), ...params });
}
function run(w: World, buttons: number, frames: number) {
  for (let i = 0; i < frames; i++) step(w, buttons);
}
const flat = (extra: Partial<LevelDef> = {}): LevelDef => ({
  solids: [rect(-2000, 0, 20000, 500)], hazards: [], spawn: { x: 0, y: -RADIUS - 1 },
  checkpoints: [], finishX: 1e9, killY: 5000, ...extra,
});

describe('sol et course', () => {
  it('atterrit au départ et atteint la vitesse de course', () => {
    const w = world(flat());
    run(w, 0, 5);
    expect(w.p.mode).toBe(MODE.GROUND);
    run(w, BTN.RIGHT, 60);
    expect(w.p.gsp).toBeCloseTo(w.params.runSpeed, 5);
    expect(w.p.y).toBeCloseTo(-RADIUS, 6);
  });

  it('garde son élan au-dessus de la vitesse de course', () => {
    const w = world(flat());
    run(w, 0, 3);
    w.p.gsp = 1500;
    run(w, BTN.RIGHT, 60);
    expect(w.p.gsp).toBeGreaterThan(1400);
  });

  it("la glissade accélère en descente plus que la course", () => {
    const slope = new Path().start(-200, 0).line(0, 0).line(2000, 1000).line(4000, 1000).ground(3000);
    const def = flat({ solids: [slope] });
    const run1 = world(def), slide = world(def);
    run(run1, 0, 3); run(slide, 0, 3);
    run(run1, BTN.RIGHT, 150);
    run(slide, BTN.RIGHT, 20); run(slide, BTN.RIGHT | BTN.DOWN, 130);
    expect(slide.p.sliding).toBe(true);
    expect(slide.p.gsp).toBeGreaterThan(run1.p.gsp + 200);
  });
});

describe('saut et assistances', () => {
  it('saut à hauteur variable : relâcher tôt saute moins haut', () => {
    const tall = world(flat()), short = world(flat());
    run(tall, 0, 3); run(short, 0, 3);
    let minTall = 0, minShort = 0;
    for (let i = 0; i < 60; i++) {
      step(tall, BTN.JUMP); step(short, i < 2 ? BTN.JUMP : 0);
      minTall = Math.min(minTall, tall.p.y); minShort = Math.min(minShort, short.p.y);
    }
    expect(-minTall).toBeGreaterThan(120);
    expect(-minShort).toBeLessThan(-minTall * 0.5);
  });

  const ledge = (): LevelDef => flat({ solids: [rect(-2000, 0, 200, 3000)], killY: 2900 });
  function leaveLedgeThenJump(lateFrames: number): boolean {
    const w = world(ledge());
    run(w, 0, 3);
    let left = -1;
    for (let i = 0; i < 200 && left < 0; i++) { step(w, BTN.RIGHT); if (w.p.mode === MODE.AIR) left = i; }
    run(w, BTN.RIGHT, lateFrames - 1);
    const vyBefore = w.p.vy;
    step(w, BTN.RIGHT | BTN.JUMP);
    return w.p.vy < vyBefore - 300;
  }
  it('coyote time : saut accordé juste après le rebord, pas après', () => {
    const c = defaultSimParams().coyoteFrames;
    expect(leaveLedgeThenJump(1)).toBe(true);
    expect(leaveLedgeThenJump(c)).toBe(true);
    expect(leaveLedgeThenJump(c + 2)).toBe(false);
  });

  function bufferedJump(early: number): boolean {
    const w = world(flat({ spawn: { x: 0, y: -400 } }));
    // trouver l'image d'atterrissage
    const probe = world(flat({ spawn: { x: 0, y: -400 } }));
    let landAt = 0;
    while (probe.p.mode !== MODE.GROUND) { step(probe, 0); landAt++; }
    run(w, 0, landAt - early - 1);
    step(w, BTN.JUMP);
    run(w, 0, early + 2);
    return w.p.mode === MODE.AIR && w.p.vy < 0;
  }
  it('saut mémorisé : appuyé un peu avant l\'atterrissage, il part quand même', () => {
    const b = defaultSimParams().bufferFrames;
    expect(bufferedJump(2)).toBe(true);
    expect(bufferedJump(b - 1)).toBe(true);
    expect(bufferedJump(b + 4)).toBe(false);
  });

  it("atterrir sur une descente convertit la chute en vitesse", () => {
    const slope = new Path().start(-1000, -500).line(1000, 500).ground(3000);
    const w = world(flat({ solids: [slope], spawn: { x: 0, y: -400 } }));
    let n = 0;
    while (w.p.mode !== MODE.GROUND && n++ < 200) step(w, 0);
    expect(w.p.mode).toBe(MODE.GROUND);
    expect(w.p.gsp).toBeGreaterThan(200);
  });

  it('correction de coin : la tête frôle un rebord et passe quand même', () => {
    // plafond dont le bord est 6 px à droite de l'axe du personnage
    const def = flat({ solids: [rect(-2000, 0, 2000, 500), rect(-500, -200, 6 - RADIUS, -150)] });
    const w = world(def);
    run(w, 0, 3);
    let top = 0;
    for (let i = 0; i < 40; i++) { step(w, BTN.JUMP); top = Math.min(top, w.p.y); }
    expect(-top).toBeGreaterThan(150);
  });
});

describe('glissade sous un plafond bas', () => {
  const tunnel = () => flat({ solids: [rect(-2000, 0, 5000, 500), rect(400, -400, 1200, -42)] });
  it('debout, on est bloqué ; en glissade, on passe', () => {
    const stand = world(tunnel()), slide = world(tunnel());
    run(stand, 0, 3); run(slide, 0, 3);
    run(stand, BTN.RIGHT, 180);
    run(slide, BTN.RIGHT, 40); run(slide, BTN.RIGHT | BTN.DOWN, 140);
    expect(stand.p.x).toBeLessThan(400);
    expect(slide.p.x).toBeGreaterThan(1200);
    expect(slide.p.mode).toBe(MODE.GROUND);
  });
});

describe('bosses', () => {
  const bump = () => flat({ solids: [new Path().start(-2000, 0).line(0, 0).smooth(300, -120).smooth(600, 0).line(4000, 0).ground(500)] });
  it('à vitesse de course on reste collé, très vite on décolle', () => {
    const slow = world(bump()), fast = world(bump());
    run(slow, 0, 3); run(fast, 0, 3);
    let slowAir = 0, fastAir = 0;
    for (let i = 0; i < 120; i++) { step(slow, BTN.RIGHT); if (slow.p.mode === MODE.AIR) slowAir++; }
    fast.p.gsp = 1400;
    for (let i = 0; i < 60; i++) { step(fast, BTN.RIGHT); if (fast.p.mode === MODE.AIR) fastAir++; }
    expect(slowAir).toBe(0);
    expect(fastAir).toBeGreaterThan(5);
  });
});

describe('déterminisme', () => {
  function randomRun(seed: number, frames: number): string {
    const w = world(testLevel());
    const r = makeRng(seed);
    let b = 0;
    for (let i = 0; i < frames; i++) {
      if (i % 7 === 0) b = nextU32(r) & (BTN.LEFT | BTN.RIGHT | BTN.DOWN | BTN.JUMP);
      if ((b & BTN.LEFT) && (nextU32(r) & 3)) b = (b & ~BTN.LEFT) | BTN.RIGHT; // surtout vers la droite
      step(w, b);
    }
    return hashWorld(w);
  }
  it('mêmes entrées → même empreinte après 10 000 images', () => {
    expect(randomRun(1234, 10000)).toBe(randomRun(1234, 10000));
    expect(randomRun(1234, 10000)).not.toBe(randomRun(99, 10000));
  });
});

describe('niveau de test', () => {
  it('ne se coince pas : en courant à droite on dépasse les bosses', () => {
    const w = world(testLevel());
    run(w, BTN.RIGHT, 60 * 12);
    expect(w.p.x).toBeGreaterThan(6000);
  });
});
