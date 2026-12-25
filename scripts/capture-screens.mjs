/**
 * Takes the pictures used in the README and on the web page, from the real app, at 3200x2000.
 * Usage: xvfb-run -a -s "-screen 0 3200x2000x24" sh -c 'openbox & sleep 1; node scripts/capture-screens.mjs <video.mp4> <folder> [second video.mp4]'
 * Linux only. The video must be material the studio has already published.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const video = resolve(process.argv[2]);
const folder = resolve(process.argv[3]);
const second = resolve(process.argv[4] ?? process.argv[2]);
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'dev-clips-pictures-'));
mkdirSync(folder, { recursive: true });

const app = await _electron.launch({
  colorScheme: null, // the app decides, not Playwright
  cwd: root, executablePath: require('electron'),
  args: ['.', '--no-sandbox', '--mute-audio', '--use-fake-device-for-media-stream', '--force-device-scale-factor=2'],
  env: { ...process.env, CLIP_TEST: work, CLIP_TEST_IMPORT: video },
});
const page = await app.firstWindow();
const shot = async (name) => { await page.mouse.move(790, 990); await page.waitForTimeout(500); await page.screenshot({ path: join(folder, `${name}.png`), scale: 'device' }); console.log(name); };
const button = (name) => page.getByRole('button', { name, exact: true });
const at = async (testId, x, y) => { const b = await page.getByTestId(testId).boundingBox(); return [b.x + b.width * x, b.y + b.height * y]; };
const drag = async (testId, a, b) => { const [x1, y1] = await at(testId, ...a), [x2, y2] = await at(testId, ...b); await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 }); await page.mouse.move(x2, y2, { steps: 4 }); await page.mouse.up(); };

try {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1600, height: 1000 }));
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await button('Settings').click();
  await page.getByRole('radio', { name: 'Dark theme' }).click();
  await button('Record').first().click();

  // A window that plays the video stands in for the game.
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, url) => {
    const game = new BrowserWindow({ x: 0, y: 0, width: 1600, height: 1000, frame: false, title: 'MyGame', backgroundColor: '#0c1020', webPreferences: { backgroundThrottling: false, webSecurity: false, spellcheck: false } });
    globalThis.game = game;
    void game.loadFile(url.page, { query: { video: url.video } });
  }, { page: join(root, 'scripts', 'capture-game.html'), video: pathToFileURL(video).href });
  const gamePage = await opened;
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w !== globalThis.game).focus());
  const game = page.getByRole('radio', { name: /^MyGame/ });
  await game.click({ timeout: 15_000 });
  await page.getByRole('switch', { name: /Microphone/ }).click();
  await page.waitForTimeout(4000);
  await page.evaluate(() => { document.querySelector('select option:checked').textContent = 'Default microphone'; });
  await shot('1-home');

  const [bar] = await Promise.all([app.waitForEvent('window'), page.locator('.record .primary').click()]);
  await bar.locator('.glass-pill').first().waitFor();
  await bar.waitForTimeout(3000);
  await bar.getByRole('button', { name: 'Mark' }).click();
  await bar.waitForTimeout(2500);
  // Xvfb has no compositor for the transparent bar: both windows are joined here, each at its place.
  const gameFile = join(work, 'game.png'), barFile = join(work, 'bar.png');
  await gamePage.screenshot({ path: gameFile, scale: 'device' });
  await bar.screenshot({ path: barFile, scale: 'device', omitBackground: true });
  execFileSync('convert', [gameFile, barFile, '-geometry', '+960+24', '-composite', join(folder, '2-recording.png')]);
  await bar.getByRole('button', { name: /Stop/ }).click();
  await page.getByTestId('strip').waitFor({ timeout: 30_000 });
  await app.evaluate(() => globalThis.game.destroy());
  await button('My clips').click();
  await button('Record').first().click();

  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.mouse.click(...await at('strip', 0.3, 0.6));
  await page.mouse.click(...await at('strip', 0.55, 0.6));
  await shot('3-cut');
  await page.keyboard.press('Delete');

  await page.keyboard.press('z');
  await page.mouse.click(...await at('strip', 0.62, 0.6));
  await drag('stage', [0.99, 0.99], [0.62, 0.62]);
  await drag('frame-box', [0.5, 0.5], [0.84, 0.68]);
  await shot('4-frame');

  await page.keyboard.press('g');
  await page.getByTestId('ruler').click({ position: { x: 150, y: 15 } });
  await drag('draw', [0.24, 0.24], [0.4, 0.42]);
  await page.getByLabel('Graphic text').fill('New jog cycle');
  const end = await page.getByTestId('edge-to').boundingBox();
  await page.mouse.move(end.x + 5, end.y + 10); await page.mouse.down(); await page.mouse.move(end.x + 125, end.y + 10, { steps: 6 }); await page.mouse.up();
  await page.getByTestId('ruler').click({ position: { x: 290, y: 15 } });
  await page.getByRole('radio', { name: 'Circle' }).click();
  await drag('draw', [0.42, 0.62], [0.56, 0.9]);
  await page.getByLabel('Graphic text').fill('Foot contact');
  await shot('5-graphics');

  await page.mouse.click(...await at('strip', 0.75, 0.6));
  await page.getByRole('radio', { name: 'Arrow' }).click();
  await page.keyboard.press('n');
  await drag('draw', [0.8, 0.25], [0.62, 0.44]);
  await page.getByRole('radio', { name: 'Circle' }).click();
  await drag('draw', [0.47, 0.41], [0.6, 0.64]);
  await page.getByLabel('Note text').fill('Check the left hand');
  await button('Animation').click();
  await shot('6-note');

  await page.keyboard.press('m');
  await page.getByRole('button', { name: /^Epic/ }).click();
  await shot('7-music');

  await button('Clip info').click();
  await page.getByLabel('Project').fill('MyGame'); await page.getByLabel('Build').fill('0.4.2');
  await button('Done').click();
  await button('Export').click();
  await page.waitForTimeout(800);
  await shot('8-export');
  await button('Export and copy').click();
  await page.locator('.done').waitFor({ timeout: 170_000 });
  await shot('9-copied');
  const exported = join(work, 'Dev Clips');
  copyFileSync(join(exported, readdirSync(exported).find((f) => f.endsWith('.mp4'))), join(folder, 'example.mp4'));

  await button('Record another').click();
  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  await page.mouse.click(...await at('strip', 0.3, 0.6));
  await page.mouse.click(...await at('strip', 0.55, 0.6));
  await page.keyboard.press('Delete');
  await app.evaluate((_, file) => { process.env.CLIP_TEST_IMPORT = file; }, second);
  await button('Add another video').click();
  await page.locator('.piece-row').nth(2).waitFor({ timeout: 120_000 });
  await page.locator('.piece-row').first().click();
  await button('Turn sound off in piece 1').click();
  await page.locator('.piece-row').nth(2).click();
  await page.waitForTimeout(1500);
  await shot('10-join');

  await page.keyboard.press('t');
  await page.waitForTimeout(600);
  const card = await page.locator('.transition-card').last().boundingBox(), cut = await page.locator('.cut-spot').last().boundingBox();
  await page.mouse.move(card.x + 40, card.y + 30); await page.mouse.down();
  await page.mouse.move((card.x + cut.x) / 2, (card.y + cut.y) / 2, { steps: 6 });
  await page.mouse.move(cut.x + 16, cut.y + 16, { steps: 6 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(folder, '11-transitions-drag.png'), scale: 'device' });
  await page.mouse.up();
  for (let i = 0; i < 60 && !(await button('Play').count()); i += 1) await page.waitForTimeout(250);
  const strip = await page.getByTestId('ruler').boundingBox();
  await page.mouse.click(cut.x + 24, strip.y + 15);
  await shot('12-transitions');

  await page.keyboard.press('c');
  await page.mouse.click(...await at('strip', 0.45, 0.6), { button: 'right' });
  await page.getByTestId('piece-menu').getByRole('radio', { name: '0.5×' }).click();
  await shot('13-piece-menu');
  await page.keyboard.press('Escape');

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 800, height: 1000 }));
  await shot('14-half-screen');
} catch (error) {
  await page.screenshot({ path: '/tmp/capture-failure.png' });
  throw error;
} finally {
  await app.close();
  rmSync(work, { recursive: true, force: true });
}
