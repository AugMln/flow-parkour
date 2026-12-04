import { expect, it } from 'vitest';
import { defaultSimParams } from '../src/sim/constants';
import { buildLevel } from '../src/sim/level';
import { createWorld, step } from '../src/sim/world';
import { testLevel } from '../src/levels/test';
import { Autoplay } from './bot';

it('le pilote automatique termine le niveau de test', () => {
  const w = createWorld(buildLevel(testLevel()), defaultSimParams());
  const bot = new Autoplay();
  const log: string[] = [];
  for (let i = 0; i < 60 * 180 && !w.finished; i++) {
    step(w, bot.next(w));
    for (const e of w.events) if (e.type === 'death' || e.type === 'room') log.push(`${i} ${e.type} ${e.type === 'room' ? w.level.rooms[e.v].name : `x=${e.x} y=${e.y}`}`);
  }
  console.log(log.join('\n'));
  console.log(`fini=${w.finished} temps=${(w.time / 60).toFixed(2)}s morts=${w.deaths} salle=${w.room} x=${w.p.x} y=${w.p.y}`);
  expect(w.finished).toBe(true);
  expect(w.deaths).toBe(0);
}, 60_000);

it('chaque salle se fait depuis son point d\'apparition', () => {
  const level = buildLevel(testLevel());
  level.rooms.forEach((room, r) => {
    const w = createWorld(level, defaultSimParams());
    w.room = r; w.spawn = { ...room.spawns[0] }; w.p.x = w.spawn.x; w.p.y = w.spawn.y;
    const bot = new Autoplay();
    for (let i = 0; i < 60 * 40 && w.room <= r && !w.finished; i++) step(w, bot.next(w));
    expect(w.room > r || w.finished, `salle ${room.name}` + ' (sortie par la suite du niveau)').toBe(true);
    expect(w.deaths, `salle ${room.name}`).toBe(0);
  });
}, 60_000);
