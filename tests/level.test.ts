import { expect, it } from 'vitest';
import { defaultSimParams } from '../src/sim/constants';
import { buildLevel } from '../src/sim/geometry';
import { BTN } from '../src/sim/input';
import { MODE } from '../src/sim/player';
import { createWorld, speedOf, step, type World } from '../src/sim/world';
import { testLevel } from '../src/levels/test';
import { botPolicy, BOT_JUMPS } from './bot';

function play(w: World, policy: (w: World) => number, maxFrames: number, log = false) {
  const trace: string[] = [];
  let maxSpeed = 0;
  for (let i = 0; i < maxFrames && !w.finished; i++) {
    step(w, policy(w));
    maxSpeed = Math.max(maxSpeed, speedOf(w.p));
    for (const e of w.events) if (e.type === 'death' || e.type === 'bump') trace.push(`${i} ${e.type} x=${Math.round(e.x)} y=${Math.round(e.y)} v=${Math.round(e.v)}`);
    if (i % 60 === 0) trace.push(`${i} x=${Math.round(w.p.x)} y=${Math.round(w.p.y)} v=${Math.round(speedOf(w.p))} ${['air', 'sol', 'mort'][w.p.mode]}${w.p.sliding ? ' glisse' : ''}`);
  }
  if (log) {
    console.log(trace.join('\n'));
    console.log(`fini=${w.finished} temps=${(w.time / 60).toFixed(2)}s morts=${w.deaths} vmax=${Math.round(maxSpeed)}`);
  }
}

it('le bot termine le niveau de test sans mourir', () => {
  const w = createWorld(buildLevel(testLevel()), defaultSimParams());
  play(w, botPolicy, 60 * 120, true);
  expect(w.p.mode).not.toBe(MODE.DEAD);
  expect(w.deaths).toBe(0);
  expect(w.finished).toBe(true);
});

it('chaque point de passage permet de repartir arrêté et de finir (pas de blocage)', () => {
  const level = buildLevel(testLevel());
  for (let c = 0; c < level.checkpoints.length; c++) {
    const w = createWorld(level, defaultSimParams());
    w.checkpoint = c;
    w.p.x = level.checkpoints[c].sx; w.p.y = level.checkpoints[c].sy;
    // course simple (pas de glissade dans les descentes : vitesse de course seulement)
    play(w, (ww) => botPolicy(ww) & ~(ww.p.x < 9600 ? BTN.DOWN : 0), 60 * 90);
    expect(w.deaths, `depuis le point ${c}`).toBe(0);
    expect(w.finished, `depuis le point ${c}`).toBe(true);
  }
  void BOT_JUMPS;
});
