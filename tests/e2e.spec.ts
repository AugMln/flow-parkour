// Tests de bout en bout dans Chromium headless : chargement, bot qui parcourt le niveau (captures),
// déterminisme navigateur = Node, replay, panneau F1, gestes tactiles.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { defaultSimParams } from '../src/sim/constants';
import { buildLevel } from '../src/sim/geometry';
import { hashWorld } from '../src/sim/hash';
import { makeRng, nextU32 } from '../src/sim/rng';
import { createWorld, step } from '../src/sim/world';
import { testLevel } from '../src/levels/test';

mkdirSync('shots', { recursive: true });

// même bot que tests/bot.ts, en JS autonome (injecté dans la page)
const BOT = `(() => {
  const X = 1300;
  const J = [[9498+X,20],[10098+X,20],[10698+X,20],[12745+X,14],[13280+X,4],[13960+X,20],[14200+X,20],[14440+X,20],[14955+X,22]];
  return (w) => {
    const p = w.p, x = p.x; let b = 2;
    if (p.mode === 1) {
      const e = w.level.edges[p.edge];
      if (e.ty > 0.08 && x < 9600) b |= 8;
      if (x > 11120 + X && x < 12360 + X) b |= 8;
      if (x > 9600 && x < 9440 + X && p.gsp > 560) b = 1;
      const win = Math.max(26, Math.abs(p.gsp) / 60 + 4);
      for (const [jx] of J) if (x > jx - win && x <= jx) { b |= 16; w._h = 0; }
      if (Math.abs(p.gsp) < 30 && p.groundFrames > 10) { b |= 16; w._h = 0; }
    } else {
      const st = w._h ?? 99;
      const f = J.find(([jx]) => x > jx - 60 && x < jx + 400);
      if (p.jumpRise && st < (f ? f[1] : 20)) b |= 16;
      w._h = st + 1;
    }
    return b;
  };
})()`;

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

const shot = (page: Page, name: string) => page.screenshot({ path: `shots/${test.info().project.name}-${name}.png` });

test('chargement, écran de départ, aucune erreur', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('#start')).toBeVisible();
  await page.waitForFunction(() => (window as any).__game);
  await shot(page, '00-depart');
  expect(errors).toEqual([]);
});

test('le bot parcourt le niveau : captures aux moments clés', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc', 'parcours complet sur PC uniquement');
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game);
  await page.keyboard.press('ArrowRight'); // démarre
  await page.evaluate(`window.__game.restart(); window.__game.setPolicy(${BOT})`);
  const moments: [number, string][] = [
    [700, '01-course'], [2300, '02-bosses-glissade'], [5600, '03-grande-descente'], [7700, '04-vol-tremplin'],
    [9200, '05-reception'], [10850, '06-trous'], [12900, '07-tunnel'], [14150, '08-pics'], [15600, '09-marches'],
    [17500, '10-descente-finale'],
  ];
  for (const [x, name] of moments) {
    await page.waitForFunction((xx) => (window as any).__game.world.p.x > xx, x, { timeout: 60_000 });
    await shot(page, name);
  }
  await page.waitForFunction(() => (window as any).__game.world.finished, null, { timeout: 60_000 });
  await page.waitForTimeout(400);
  await shot(page, '11-arrivee');
  const res = await page.evaluate(() => {
    const g = (window as any).__game;
    return { deaths: g.world.deaths, time: g.world.time, fps: g.fps() };
  });
  console.log(`parcours : ${(res.time / 60).toFixed(2)} s, morts ${res.deaths}, ${res.fps} fps`);
  expect(res.deaths).toBe(0);
  expect(errors).toEqual([]);
});

test('déterminisme : le navigateur et Node donnent la même empreinte', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game);
  const r = makeRng(42);
  const inputs: number[] = [];
  let b = 0;
  for (let i = 0; i < 6000; i++) {
    if (i % 9 === 0) b = (nextU32(r) & (1 | 2 | 8 | 16)) | (nextU32(r) & 1 ? 2 : 0);
    inputs.push(b);
  }
  const w = createWorld(buildLevel(testLevel()), defaultSimParams());
  for (const x of inputs) step(w, x);
  const nodeHash = hashWorld(w);
  const browser = await page.evaluate((inp) => (window as any).__game.simulate(inp), inputs);
  expect(browser.hash).toBe(nodeHash);
});

test('replay : la dernière tentative se rejoue au bit près', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc');
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game);
  await page.keyboard.press('ArrowRight');
  await page.evaluate(`window.__game.restart(); window.__game.setPolicy(${BOT})`);
  await page.waitForFunction(() => (window as any).__game.world.p.x > 3000, null, { timeout: 30_000 });
  await page.evaluate(() => { const g = (window as any).__game; g.setPolicy(null); g.restart(); g.replay(); });
  await expect(page.locator('#msg')).toContainText('identique', { timeout: 30_000 });
  await shot(page, '12-replay');
});

test('panneau de réglage F1', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc');
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('F1');
  await expect(page.locator('.lil-gui.lil-root')).toBeVisible();
  await page.locator('.lil-gui .lil-title', { hasText: /^Sol$/ }).click();
  await shot(page, '13-panneau');
});

test('mobile : course auto, toucher = saut, glisser vers le bas = glissade', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile');
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game);
  await page.touchscreen.tap(450, 200); // écran de départ
  await expect(page.locator('#start')).toBeHidden();
  await expect(page.locator('#btnRestart')).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: string, x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] } as any);

  // premier toucher : la course auto démarre (et un petit saut)
  await touch('touchStart', 500, 250);
  await page.waitForTimeout(150);
  await touch('touchEnd', 500, 250);
  await page.waitForTimeout(800);
  const st1 = await page.evaluate(() => { const g = (window as any).__game; return { x: g.world.p.x, dev: g.input.device }; });
  expect(st1.dev).toBe('tactile');
  expect(st1.x).toBeGreaterThan(150);

  // appui long = saut haut
  await touch('touchStart', 500, 250);
  let minY = 1e9;
  for (let i = 0; i < 10; i++) { await page.waitForTimeout(40); minY = Math.min(minY, await page.evaluate(() => (window as any).__game.world.p.y)); }
  await touch('touchEnd', 500, 250);
  expect(minY).toBeLessThan(-100);
  await shot(page, '01-saut');

  // glisser vers le bas : glissade (dans les bosses)
  await page.waitForFunction(() => (window as any).__game.world.p.x > 1250 && (window as any).__game.world.p.mode === 1, null, { timeout: 20_000 });
  await touch('touchStart', 500, 150);
  await touch('touchMove', 500, 175);
  await touch('touchMove', 500, 210);
  await page.waitForTimeout(300);
  const sliding = await page.evaluate(() => (window as any).__game.world.p.sliding);
  await shot(page, '02-glissade');
  await touch('touchEnd', 500, 210);
  expect(sliding).toBe(true);
  expect(errors).toEqual([]);
});
