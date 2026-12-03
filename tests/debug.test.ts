import { it } from 'vitest';
import { defaultSimParams } from '../src/sim/constants';
import { buildLevel } from '../src/sim/geometry';
import { createWorld, step } from '../src/sim/world';
import { testLevel } from '../src/levels/test';
import { botPolicy } from './bot';

// DEBUG_BOT="début-fin[:point]" : trace image par image du bot (optionnellement depuis un point de passage)
it.skipIf(!process.env.DEBUG_BOT)('trace détaillée', () => {
  const level = buildLevel(testLevel());
  const w = createWorld(level, defaultSimParams());
  const [range, cp] = (process.env.DEBUG_BOT ?? '0-0').split(':');
  const [a, b] = range.split('-').map(Number);
  if (cp !== undefined) {
    const c = Number(cp);
    w.checkpoint = c; w.p.x = level.checkpoints[c].sx; w.p.y = level.checkpoints[c].sy;
  }
  for (let i = 0; i <= b; i++) {
    const bt = botPolicy(w);
    step(w, bt);
    if (i >= a) console.log(`${i} b=${bt} x=${w.p.x.toFixed(1)} y=${w.p.y.toFixed(1)} vx=${w.p.vx.toFixed(0)} vy=${w.p.vy.toFixed(0)} m=${w.p.mode}${w.p.crouch ? ' c' : ''} ${w.events.map((e) => e.type).join(',')}`);
  }
});
