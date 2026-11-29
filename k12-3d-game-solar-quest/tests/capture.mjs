// =============================================================================
// 行星外观截图脚本（视觉验收用）
// 依次飞到八颗行星附近并拍特写，输出到 test-results/planets/
// 运行：node tests/capture.mjs
// =============================================================================
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(here, '..', 'test-results', 'planets');
await mkdir(outputDir, { recursive: true });

const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5188/';
const RADII = {
  mercury: 2.5,
  venus: 3.5,
  earth: 3.7,
  mars: 2.9,
  jupiter: 10.2,
  saturn: 8.8,
  uranus: 5.8,
  neptune: 5.6,
};
const IDS = Object.keys(RADII);

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await page.goto(GAME_URL, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__solarQuest), null, { timeout: 30000 });
await page.click('#start-button');
await page.waitForTimeout(600);
// 截图时隐藏 HUD，专注看星球细节
await page.evaluate(() => {
  const hud = document.getElementById('hud');
  if (hud) hud.style.visibility = 'hidden';
  const toast = document.getElementById('toast-layer');
  if (toast) toast.style.display = 'none';
  const tip = document.querySelector('.mini-tip');
  if (tip) tip.style.display = 'none';
});

for (const id of IDS) {
  const radius = RADII[id];
  await page.evaluate(
    ({ planetId, planetRadius }) => {
      const api = window.__solarQuest;
      const distance = planetRadius * 3.2 + 10;
      api.teleportNearPlanet(planetId, distance);
      api.setCamera({ distance: distance * 1.05, pitch: 0.14 });
    },
    { planetId: id, planetRadius: radius },
  );
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(outputDir, `${id}.png`) });
  console.log(`captured ${id}`);
}

// 太阳系全景（从外向内看）
await page.evaluate(() => {
  const api = window.__solarQuest;
  api.teleportNearPlanet('neptune', 60);
  api.setCamera({ distance: 120, pitch: 0.5, yaw: api.cameraYaw + Math.PI * 0.9 });
});
await page.waitForTimeout(320);
await page.screenshot({ path: path.join(outputDir, 'overview.png') });
console.log('captured overview');

await browser.close();
