// Tests de bout en bout dans Chromium headless : chargement, pilote automatique qui parcourt les salles
// (captures), déterminisme navigateur = Node, replay, panneau F1, commandes tactiles.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { defaultSimParams } from '../src/sim/constants';
import { buildLevel } from '../src/sim/level';
import { hashWorld } from '../src/sim/hash';
import { makeRng, nextU32 } from '../src/sim/rng';
import { createWorld, step } from '../src/sim/world';
import { testLevel } from '../src/levels/test';

mkdirSync('shots', { recursive: true });

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}
const shot = (page: Page, name: string) => page.screenshot({ path: `shots/${test.info().project.name}-${name}.png` });
const ready = (page: Page) => page.waitForFunction(() => (window as any).__game);

test('chargement, écran de départ, aucune erreur', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('#start')).toBeVisible();
  await ready(page);
  await shot(page, '00-depart');
  expect(errors).toEqual([]);
});

test('le pilote automatique traverse toutes les salles : une capture par salle', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc', 'parcours complet sur PC uniquement');
  const errors = collectErrors(page);
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => { const g = (window as any).__game; g.restart(); g.autoplay(true); });
  const n = await page.evaluate(() => (window as any).__game.level.rooms.length);
  for (let r = 0; r < n; r++) {
    await page.waitForFunction((rr) => (window as any).__game.world.room >= rr, r, { timeout: 30_000 });
    await page.waitForTimeout(r === 6 ? 1600 : 1000);
    await shot(page, `salle-${r + 1}`);
  }
  await page.waitForFunction(() => (window as any).__game.world.finished, null, { timeout: 60_000 });
  await page.waitForTimeout(300);
  await shot(page, 'z-arrivee');
  const res = await page.evaluate(() => { const g = (window as any).__game; return { deaths: g.world.deaths, time: g.world.time, fps: g.fps() }; });
  console.log(`parcours : ${(res.time / 60).toFixed(2)} s, morts ${res.deaths}, ${res.fps} fps`);
  expect(res.deaths).toBe(0);
  expect(errors).toEqual([]);
});

test('déterminisme : le navigateur et Node donnent la même empreinte', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const r = makeRng(42);
  const inputs: number[] = [];
  let b = 0;
  for (let i = 0; i < 6000; i++) {
    if (i % 9 === 0) b = (nextU32(r) & (1 | 2 | 4 | 8 | 16 | 64 | 128)) | (nextU32(r) & 1 ? 2 : 0);
    inputs.push(b);
  }
  const w = createWorld(buildLevel(testLevel()), defaultSimParams());
  for (const x of inputs) step(w, x);
  const browser = await page.evaluate((inp) => (window as any).__game.simulate(inp), inputs);
  expect(browser.hash).toBe(hashWorld(w));
});

test('replay : la dernière tentative se rejoue au bit près', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc');
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => { const g = (window as any).__game; g.restart(); g.autoplay(true); });
  await page.waitForFunction(() => (window as any).__game.world.room >= 2, null, { timeout: 30_000 });
  await page.evaluate(() => { const g = (window as any).__game; g.autoplay(false); g.restart(); g.replay(); });
  await expect(page.locator('#msg')).toContainText('identique', { timeout: 30_000 });
});

test('panneau de réglage F1', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc');
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('F1');
  await expect(page.locator('.lil-gui.lil-root')).toBeVisible();
  await page.locator('.lil-gui .lil-title', { hasText: /^Saut$/ }).click();
  await shot(page, '08-panneau');
});

async function touchHelpers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const pts = new Map<number, { x: number; y: number }>();
  const send = (type: string) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts.entries()].map(([id, p]) => ({ ...p, id })) } as any);
  // touchEnd relâche tous les doigts (limite du protocole) : les tests utilisent un doigt à la fois
  return {
    down: async (id: number, x: number, y: number) => { pts.set(id, { x, y }); await send('touchStart'); },
    move: async (id: number, x: number, y: number) => { pts.set(id, { x, y }); await send('touchMove'); },
    up: async () => { pts.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } as any); },
  };
}
const state = (page: Page) => page.evaluate(() => { const g = (window as any).__game; return { x: g.world.p.x, y: g.world.p.y, vy: g.world.p.vy, duck: g.world.p.duck, dev: g.input.device }; });

test('mobile, pad à deux pouces : bouger, sauter, s\'accroupir', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile');
  const errors = collectErrors(page);
  await page.goto('/');
  await ready(page);
  await page.touchscreen.tap(450, 200);
  await expect(page.locator('#start')).toBeHidden();
  const t = await touchHelpers(page);
  const s0 = await state(page);

  await t.down(1, 150, 300);
  await t.move(1, 200, 300); // stick vers la droite
  await page.waitForTimeout(300);
  const s1 = await state(page);
  await t.up();
  expect(s1.dev).toBe('tactile');
  expect(s1.x).toBeGreaterThan(s0.x + 15);

  await page.waitForTimeout(300);
  await t.down(2, 800, 300); // saut (moitié droite), maintenu
  await page.waitForTimeout(120);
  const s2 = await state(page);
  await shot(page, '01-pad-saut');
  await t.up();
  expect(s2.y).toBeLessThan(s1.y);

  await page.waitForTimeout(700);
  await t.down(1, 150, 300);
  await t.move(1, 150, 340); // stick vers le bas
  await page.waitForTimeout(150);
  const s3 = await state(page);
  await shot(page, '02-pad-accroupi');
  await t.up();
  expect(s3.duck).toBe(true);

  await page.waitForTimeout(400);
  await t.down(3, 915 - 190, 412 - 120); // bouton DASH
  await page.waitForFunction(() => Math.abs((window as any).__game.world.p.vx) > 200, null, { timeout: 2000 });
  await shot(page, '03-pad-dash');
  await t.up();
  expect(errors).toEqual([]);
});

test('mobile, course automatique : on court seul, toucher = saut', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile');
  await page.goto('/');
  await ready(page);
  await page.evaluate(() => { (window as any).__game.view.touchScheme = 1; });
  await page.touchscreen.tap(450, 200);
  const t = await touchHelpers(page);
  const s0 = await state(page);
  await t.down(1, 500, 250);
  await page.waitForTimeout(150);
  const s1 = await state(page);
  await t.up();
  await page.waitForTimeout(400);
  const s2 = await state(page);
  expect(s1.y).toBeLessThan(s0.y);
  expect(s2.x).toBeGreaterThan(s0.x + 20);
});
