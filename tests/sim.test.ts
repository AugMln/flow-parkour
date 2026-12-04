import { describe, expect, it } from 'vitest';
import { defaultSimParams, type SimParams } from '../src/sim/constants';
import { hashWorld } from '../src/sim/hash';
import { BTN } from '../src/sim/input';
import { buildLevel } from '../src/sim/level';
import { MODE } from '../src/sim/player';
import { makeRng, nextU32 } from '../src/sim/rng';
import { createWorld, step, type World } from '../src/sim/world';
import { testLevel } from '../src/levels/test';

/** Salle de test 60 × 12 à partir de lignes intérieures (sol ajouté dessous). */
function world(inner: string[], params: Partial<SimParams> = {}): World {
  const w = 60;
  const rows = ['#'.repeat(w)];
  for (const r of inner) rows.push(('#' + r).padEnd(w - 1, '.') + '#');
  rows.push('#'.repeat(w), '#'.repeat(w));
  return createWorld(buildLevel([{ name: 'test', x: 0, y: 0, rows }]), { ...defaultSimParams(), ...params });
}
const open = (n: number) => Array<string>(n).fill('');
function run(w: World, b: number, n: number) { for (let i = 0; i < n; i++) step(w, b); }

describe('course', () => {
  it('atteint la vitesse de course en quelques images et s\'arrête net', () => {
    const w = world([...open(8), '..S']);
    run(w, BTN.RIGHT, 6);
    expect(w.p.vx).toBe(w.params.maxRun);
    run(w, 0, 6);
    expect(w.p.vx).toBe(0);
  });
  it('demi-tour en moins de 12 images', () => {
    const w = world([...open(8), '..........S']);
    run(w, BTN.RIGHT, 20);
    run(w, BTN.LEFT, 12);
    expect(w.p.vx).toBe(-w.params.maxRun);
  });
  it('positions toujours entières (pas de flou sous-pixel)', () => {
    const w = world([...open(8), '..S']);
    for (let i = 0; i < 100; i++) { step(w, i % 30 < 20 ? BTN.RIGHT | (i % 40 === 0 ? BTN.JUMP : 0) : 0); expect(Number.isInteger(w.p.x) && Number.isInteger(w.p.y)).toBe(true); }
  });
});

describe('saut', () => {
  function apex(holdFrames: number) {
    const w = world([...open(8), '..S']);
    const y0 = w.p.y;
    let top = 0;
    for (let i = 0; i < 60; i++) { step(w, i < holdFrames ? BTN.JUMP : 0); top = Math.max(top, y0 - w.p.y); }
    return top;
  }
  it('hauteur variable : appui court ≈ 1 tuile, appui long ≈ 3 tuiles', () => {
    expect(apex(1)).toBeLessThanOrEqual(10);
    expect(apex(30)).toBeGreaterThanOrEqual(22);
    expect(apex(30)).toBeLessThanOrEqual(32);
    expect(apex(6)).toBeGreaterThan(apex(1));
    expect(apex(6)).toBeLessThan(apex(30));
  });

  function coyote(late: number) {
    // rebord à x = 3 tuiles ; on court vers la droite et on saute `late` images après l'avoir quitté
    const w = createWorld(buildLevel([{ name: 't', x: 0, y: 0, rows: [
      '#'.repeat(30), ...Array(8).fill('#' + '.'.repeat(28) + '#'), '#.S' + '.'.repeat(26) + '#', '####' + '.'.repeat(25) + '#', '####' + '^'.repeat(25) + '#', '#'.repeat(30),
    ] }]), defaultSimParams());
    let left = -1;
    for (let i = 0; i < 60 && left < 0; i++) { step(w, BTN.RIGHT); if (w.p.mode === MODE.AIR) left = i; }
    run(w, BTN.RIGHT, late - 1);
    step(w, BTN.RIGHT | BTN.JUMP);
    return w.p.vy < 0;
  }
  it('coyote time : saut accordé juste après le rebord, pas après', () => {
    const c = defaultSimParams().coyoteFrames;
    expect(coyote(1)).toBe(true);
    expect(coyote(c - 1)).toBe(true);
    expect(coyote(c + 2)).toBe(false);
  });

  function buffered(early: number) {
    const probe = world([...open(2), '..S', ...open(6)]);
    let landAt = 0;
    while (probe.p.mode !== MODE.GROUND || landAt === 0) { step(probe, 0); landAt++; if (landAt > 200) break; }
    const w = world([...open(2), '..S', ...open(6)]);
    run(w, 0, landAt - early - 1);
    step(w, BTN.JUMP);
    run(w, 0, early + 2);
    return w.p.vy < 0;
  }
  it('saut mémorisé : appuyé un peu avant l\'atterrissage, il part quand même', () => {
    const b = defaultSimParams().bufferFrames;
    expect(buffered(1)).toBe(true);
    expect(buffered(b - 1)).toBe(true);
    expect(buffered(b + 4)).toBe(false);
  });

  it('correction de coin : la tête frôle un bloc et passe quand même', () => {
    // bloc au-dessus, dont le bord est à 2 px de la boîte du personnage
    const w = world(['', '', '', '', '###', ...open(3), '.S']);
    // personnage centré en x = 1,5 tuile = 12 → boîte 8..16 ; bloc colonnes 1-3 = 8..32 → décalons
    w.p.x = 34 - 2; // boîte 28..36 : chevauche le bloc (8..32) de 4 px
    const y0 = w.p.y;
    let top = 0;
    for (let i = 0; i < 40; i++) { step(w, BTN.JUMP); top = Math.max(top, y0 - w.p.y); }
    expect(top).toBeGreaterThan(20);
  });
});

describe('glissade', () => {
  const tunnel = [...open(6), '..........##########', '..........##########', '.S'];
  it('debout on est bloqué par un passage bas ; en glissade on passe', () => {
    const stand = world(tunnel), slide = world(tunnel);
    run(stand, BTN.RIGHT, 120);
    run(slide, BTN.RIGHT, 20); run(slide, BTN.RIGHT | BTN.DOWN, 160);
    expect(stand.p.x).toBeLessThanOrEqual(11 * 8 - 4); // le passage commence à la colonne 11
    expect(slide.p.x).toBeGreaterThan(20 * 8);
  });
  it('la glissade conserve l\'élan, accroupi à l\'arrêt on ne bouge presque pas', () => {
    const w = world([...open(8), '.S']);
    run(w, BTN.RIGHT, 30);
    run(w, BTN.DOWN, 10);
    expect(Math.abs(w.p.vx)).toBeGreaterThan(70);
    expect(w.p.duck).toBe(true);
  });
  it('saut glissé : plus rapide, un peu moins haut', () => {
    const w = world([...open(8), '.S']);
    run(w, BTN.RIGHT, 30);
    run(w, BTN.RIGHT | BTN.DOWN, 2);
    step(w, BTN.RIGHT | BTN.DOWN | BTN.JUMP);
    expect(w.p.vx).toBeGreaterThan(w.params.maxRun + 30);
  });
});

describe('mort et salles', () => {
  it('les pics tuent, on réapparaît au point de la salle', () => {
    const w = world([...open(8), '.S...^^^']);
    let died = false;
    for (let i = 0; i < 200; i++) { step(w, BTN.RIGHT); if (w.p.mode === MODE.DEAD) died = true; }
    expect(died).toBe(true);
    expect(w.deaths).toBeGreaterThan(0);
  });
});

describe('murs', () => {
  // mur plein en colonne 11 ; le personnage apparaît en l'air, collé (S en 10) ou à distance (S en 6)
  const wallRoom = (sCol: number) => world(['..........#', '.'.repeat(sCol) + 'S' + '.'.repeat(9 - sCol) + '#', ...Array<string>(9).fill('..........#')]);

  it('pousser contre un mur en tombant freine la chute', () => {
    const a = wallRoom(9), b = wallRoom(9);
    run(a, BTN.RIGHT, 20);
    run(b, 0, 20);
    expect(a.p.wallSlide).toBe(1);
    expect(a.p.vy).toBeLessThanOrEqual(a.params.wallSlideMax);
    expect(b.p.vy).toBeGreaterThan(a.params.wallSlideMax * 2);
  });

  it('saut contre un mur : rebond vers l\'extérieur, direction imposée quelques images', () => {
    const w = wallRoom(9);
    run(w, BTN.RIGHT, 10);
    step(w, BTN.RIGHT | BTN.JUMP);
    expect(w.events.some((e) => e.type === 'walljump')).toBe(true);
    expect(w.p.vx).toBeLessThan(0);
    expect(w.p.vy).toBeLessThan(0);
    const x0 = w.p.x;
    run(w, BTN.RIGHT | BTN.JUMP, w.params.wallJumpForce - 1);
    expect(w.p.x).toBeLessThan(x0 - 10); // on s'éloigne malgré la droite tenue
  });

  it('pas de rebond loin d\'un mur', () => {
    const w = wallRoom(5);
    run(w, 0, 5);
    step(w, BTN.JUMP);
    expect(w.events.some((e) => e.type === 'walljump' || e.type === 'jump')).toBe(false);
  });

  it('une cheminée de 4 tuiles se remonte en zigzag', () => {
    const rows = Array<string>(10).fill('....#....#');
    rows.push('.....S...#');
    const w = world(rows);
    const y0 = w.p.y;
    let dir = 1, hold = 0;
    run(w, BTN.RIGHT | BTN.JUMP, 20);
    for (let i = 0; i < 160; i++) {
      const touching = w.p.mode === MODE.AIR && w.p.wallSlide === dir;
      let b = dir > 0 ? BTN.RIGHT : BTN.LEFT;
      if (touching && hold === 0) { dir = -dir; hold = 20; step(w, 0); continue; }
      if (hold > 0) { b |= BTN.JUMP; hold--; }
      step(w, b);
    }
    expect(y0 - w.p.y).toBeGreaterThan(40);
  });
});

describe('dash', () => {
  const ground = () => world([...open(8), '..S']);

  it('arrêt sur image, puis vitesse fixe sans gravité, puis vitesse de fin', () => {
    const w = ground();
    run(w, 0, 3);
    step(w, BTN.JUMP);
    run(w, BTN.JUMP, 10); // en l'air
    const x0 = w.p.x, y0 = w.p.y;
    step(w, BTN.RIGHT | BTN.DASH); // déclenchement
    run(w, BTN.RIGHT, w.params.dashFreeze);
    expect(w.p.x).toBe(x0); // figé pendant l'arrêt
    step(w, BTN.RIGHT);
    expect(w.events.some((e) => e.type === 'dash')).toBe(true);
    expect(w.p.vx).toBe(w.params.dashSpeed);
    expect(w.p.vy).toBe(0);
    run(w, BTN.RIGHT, w.params.dashFrames - 2);
    expect(Math.abs(w.p.y - y0)).toBeLessThanOrEqual(1); // pas de gravité pendant le dash
    step(w, BTN.RIGHT);
    expect(w.p.vx).toBe(w.params.endDashSpeed);
  });

  it('diagonale normalisée, direction lue à la fin de l\'arrêt sur image', () => {
    const w = ground();
    run(w, 0, 3);
    step(w, BTN.DASH); // aucune direction au déclenchement
    run(w, BTN.RIGHT | BTN.UP, w.params.dashFreeze + 1); // la direction choisie pendant l'arrêt compte
    expect(w.p.vx).toBeCloseTo(w.params.dashSpeed * Math.SQRT1_2, 6);
    expect(w.p.vy).toBeCloseTo(-w.params.dashSpeed * Math.SQRT1_2, 6);
  });

  it('un seul dash en l\'air, rechargé en touchant le sol', () => {
    const w = ground();
    run(w, 0, 3);
    step(w, BTN.JUMP);
    run(w, BTN.JUMP, 5);
    step(w, BTN.DASH | BTN.UP);
    run(w, BTN.UP, 15);
    expect(w.p.dashes).toBe(0);
    step(w, BTN.DASH);
    run(w, 0, 3);
    expect(w.events.some((e) => e.type === 'dash')).toBe(false);
    run(w, 0, 80); // retombe
    expect(w.p.mode).toBe(MODE.GROUND);
    expect(w.p.dashes).toBe(1);
  });

  it('super saut : dash horizontal au sol + saut = grande vitesse horizontale', () => {
    const w = ground();
    run(w, 0, 3);
    step(w, BTN.RIGHT | BTN.DASH);
    run(w, BTN.RIGHT, w.params.dashFreeze + 3);
    step(w, BTN.RIGHT | BTN.JUMP);
    expect(w.events.some((e) => e.type === 'superjump')).toBe(true);
    expect(w.p.vx).toBe(w.params.superJumpH);
    expect(w.p.vy).toBeLessThan(0);
  });

  it('super saut + dash : saut appuyé juste après le dash (pendant l\'arrêt sur image), dash encore dispo en l\'air', () => {
    const w = ground();
    run(w, 0, 3);
    step(w, BTN.RIGHT | BTN.DASH);
    step(w, BTN.RIGHT);
    step(w, BTN.RIGHT | BTN.JUMP); // enchaînement rapide, typique à la manette
    let sj = false, airDash = false;
    for (let i = 0; i < 30; i++) {
      step(w, BTN.RIGHT | BTN.JUMP | (i === 20 ? BTN.DASH : 0));
      for (const e of w.events) { if (e.type === 'superjump') sj = true; if (e.type === 'dash' && sj) airDash = true; }
    }
    expect(sj).toBe(true);
    expect(airDash).toBe(true);
  });
});

describe('grappin', () => {
  // anneau en (20, 3) ; départ au sol en x = 14
  const hookRoom = (extra: string[] = []) => {
    const rows = [...open(2), '...................o', ...open(5), ...extra];
    rows.push('.............S');
    return world(rows);
  };
  const G = BTN.GRAPPLE, J = BTN.JUMP;

  it('accroche automatique en tenant le bouton, la corde ne s\'allonge pas', () => {
    const w = hookRoom();
    run(w, 0, 3);
    step(w, J);
    let hooked = false, maxD = 0;
    for (let i = 0; i < 90; i++) {
      step(w, J | G);
      if (w.events.some((e) => e.type === 'hook')) hooked = true;
      if (w.p.hook) {
        const a = w.level.anchors[w.p.hook - 1];
        const d = Math.hypot(w.p.x + w.p.rx - a.x, w.p.y + w.p.ry - 5.5 - a.y);
        maxD = Math.max(maxD, d - w.p.ropeLen);
      }
    }
    expect(hooked).toBe(true);
    expect(maxD).toBeLessThan(4);
  });

  it('pendule : on passe de l\'autre côté de l\'anneau en se balançant', () => {
    // départ en l'air, à gauche et en dessous d'un anneau haut (l'arc ne touche pas le sol)
    const w = world(['...................o', ...open(2), '.............S', ...open(7)]);
    const ax = w.level.anchors[0].x;
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < 150; i++) {
      step(w, G);
      if (w.p.hook) { minX = Math.min(minX, w.p.x); maxX = Math.max(maxX, w.p.x); }
    }
    expect(minX).toBeLessThan(ax - 8);
    expect(maxX).toBeGreaterThan(ax + 8);
  });

  it('lâcher garde la vitesse ; s\'accrocher recharge le dash', () => {
    const w = hookRoom();
    run(w, 0, 3);
    step(w, J);
    run(w, J, 4);
    step(w, BTN.DASH | BTN.UP); // dash utilisé
    run(w, BTN.UP, 14);
    expect(w.p.dashes).toBe(0);
    for (let i = 0; i < 30 && !w.p.hook; i++) step(w, G);
    expect(w.p.hook).toBeGreaterThan(0);
    expect(w.p.dashes).toBe(1);
    run(w, G | BTN.RIGHT, 20);
    const vx = w.p.vx, vy = w.p.vy;
    step(w, BTN.RIGHT);
    expect(w.p.hook).toBe(0);
    expect(Math.abs(w.p.vx - vx)).toBeLessThan(15);
    expect(Math.abs(w.p.vy - vy)).toBeLessThan(20);
  });

  it('pas d\'accroche hors de portée ni à travers un mur', () => {
    const far = world([...open(2), '..................................................o', ...open(5), '..S']);
    run(far, 0, 3); step(far, J);
    for (let i = 0; i < 40; i++) step(far, J | G);
    expect(far.p.hook).toBe(0);
    // mur vertical (colonne 17) entre le joueur et l'anneau
    const wallRow = '................#';
    const walled = world([wallRow, wallRow, '................#..o', ...Array<string>(5).fill(wallRow), '.............S']);
    run(walled, 0, 3); step(walled, J);
    for (let i = 0; i < 40; i++) step(walled, J | G);
    expect(walled.p.hook).toBe(0);
  });
});

describe('déterminisme', () => {
  function randomRun(seed: number, frames: number): string {
    const w = createWorld(buildLevel(testLevel()), defaultSimParams());
    const r = makeRng(seed);
    let b = 0;
    for (let i = 0; i < frames; i++) {
      if (i % 7 === 0) b = (nextU32(r) & (BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN | BTN.JUMP | BTN.DASH | BTN.GRAPPLE));
      step(w, b);
    }
    return hashWorld(w);
  }
  it('mêmes entrées → même empreinte après 10 000 images', () => {
    expect(randomRun(1234, 10000)).toBe(randomRun(1234, 10000));
    expect(randomRun(1234, 10000)).not.toBe(randomRun(99, 10000));
  });
});
