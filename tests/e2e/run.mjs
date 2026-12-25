/**
 * Drives the real app. Scenarios: edit (open, cut, frame, annotate, export), record (screen, voice, marks), replay (last 30 s), mix (transitions, silent piece), join (speed, two videos), size (every view at every window size).
 * Usage: xvfb-run -a -s "-screen 0 1920x1080x24" node tests/e2e/run.mjs <edit|mix|join|size|record|replay> <video.mp4> [screenshots folder]
 * Needs Playwright and vendor/<platform>/ffmpeg. Sound output is muted.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('playwright-core'); }
const { _electron } = playwright;
/** An installed copy of the app, or the one built in out/. */
const installed = process.env.DEV_CLIPS_EXE;
const root = resolve(import.meta.dirname, '../..');
const scenario = process.argv[2];
const video = resolve(process.argv[3] ?? '');
const shots = resolve(process.argv[4] ?? join(tmpdir(), 'dev-clips-shots'));
const ffmpeg = join(root, 'vendor', process.platform, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const work = mkdtempSync(join(tmpdir(), 'dev-clips-e2e-'));
mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`); };
const info = (file) => { const t = spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr; const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t); return { seconds: d ? d[1] * 3600 + d[2] * 60 + Number(d[3]) : 0, text: t }; };
const pixel = (file, time, x, y, w = 8, h = 8) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])];
const loud = (file, from, seconds) => Number(/max_volume: (-?[\d.]+)/.exec(spawnSync(ffmpeg, ['-hide_banner', '-ss', String(from), '-t', String(seconds), '-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1] ?? -99);

const app = await _electron.launch({
  colorScheme: null,
  cwd: root,
  executablePath: installed ?? require('electron'),
  args: [...(installed ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--mute-audio', '--use-fake-device-for-media-stream', '--force-device-scale-factor=1'],
  env: { ...process.env, CLIP_TEST: work, CLIP_TEST_IMPORT: video },
});
app.process().stderr.on('data', (d) => { if (/ ERROR | WARN /.test(String(d))) console.log(String(d).trim()); });
const page = await app.firstWindow();
page.on('pageerror', (e) => check('no page errors', false, e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }); };
const button = (name) => page.getByRole('button', { name, exact: true });
const at = async (testId, x, y) => { const b = await page.getByTestId(testId).boundingBox(); return [b.x + b.width * x, b.y + b.height * y]; };
const dragOn = async (testId, a, b) => { const [x1, y1] = await at(testId, ...a), [x2, y2] = await at(testId, ...b); await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 }); await page.mouse.move(x2, y2, { steps: 4 }); await page.mouse.up(); };
/** Presses a key for the whole system, as a player does with the game in front. Only Windows is worth testing here. */
const press = (key) => execFileSync('powershell.exe', ['-NoProfile', '-Sta', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{${key}}')`]);
const clipSeconds = async () => { const [m, s] = /(\d+):(\d+)$/.exec((await page.locator('.playback .muted').first().innerText()).trim()).slice(1).map(Number); return m * 60 + s; };
const exported = () => readdirSync(join(work, 'Dev Clips')).filter((f) => f.endsWith('.mp4')).map((f) => join(work, 'Dev Clips', f));
const exportNow = async () => { const before = new Set(exported()); await button('Export and copy').click(); await page.locator('.done').waitFor({ timeout: 170_000 }); return exported().find((f) => !before.has(f)); };

const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(100)) if (await test()) return true; return false; };
/** A moving picture in a window of its own, with a clock to see which seconds were recorded. */
const showGame = async () => {
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => {
    const game = new BrowserWindow({ width: 1280, height: 720, title: 'MyGame', backgroundColor: '#112233', webPreferences: { backgroundThrottling: false, spellcheck: false } });
    globalThis.game = game;
    game.setMenuBarVisibility(false);
    void game.loadURL(`data:text/html,${encodeURIComponent('<title>MyGame</title><body style="margin:0;overflow:hidden;background:linear-gradient(120deg,%23234,%23925);font:700 200px sans-serif;color:white"><div id=t style="position:absolute;top:200px;left:60px"></div><div id=b style="position:absolute;width:120px;height:120px;background:orange"></div><script>const s=Date.now();(function f(){const e=(Date.now()-s)/1000;t.textContent=e.toFixed(2);b.style.transform=`translate(${(e*300)%1100}px,60px)`;requestAnimationFrame(f)})()</script>'.replaceAll('%23', '#'))}`);
  });
  await opened;
};
const closeGame = () => app.evaluate(() => globalThis.game.destroy());
const startRecording = async (what) => {
  await page.getByRole('radio', { name: what }).click({ timeout: 15_000 });
  const [bar] = await Promise.all([app.waitForEvent('window'), page.locator('.record .primary').click()]);
  await bar.locator('.glass-pill').first().waitFor();
  return bar;
};

const encoders = () => /Video encoders: (.*)/.exec(readFileSync(join(work, 'user', 'logs', 'app.log'), 'utf8'))?.[1];

async function editing() {
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await shot('home-empty');
  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  const total = info(video).seconds;
  check('opens a video', (await page.locator('.piece').count()) === 1);

  // Cut twice: the middle piece is selected by itself.
  await page.mouse.click(...await at('strip', 0.375, 0.6));
  await page.mouse.click(...await at('strip', 0.5625, 0.6));
  check('two cuts make three pieces', (await page.locator('.piece').count()) === 3);
  check('the middle piece is selected', (await page.locator('.piece.selected .tag').innerText()).startsWith('2'));
  await shot('cut');
  await page.keyboard.press('Delete');
  check('Del removes the piece', (await page.locator('.piece').count()) === 2);
  await page.keyboard.press('Control+z');
  check('Ctrl+Z brings it back', (await page.locator('.piece').count()) === 3);
  await page.locator('.piece-row').nth(1).click();
  await button('Delete piece 2').click();

  // Frame only the second piece.
  await page.keyboard.press('z');
  await page.mouse.click(...await at('strip', 0.7, 0.6));
  await dragOn('stage', [0.99, 0.99], [0.6, 0.6]);
  await dragOn('frame-box', [0.5, 0.5], [0.75, 0.75]);
  const zoom = await page.locator('.side-panel .mono').innerText();
  check('dragging a corner zooms in', parseFloat(zoom) > 1.5, zoom);
  check('only that piece changed', (await page.locator('.tag').first().innerText()).includes('Full picture'));
  await shot('frame');

  // Two graphics over the video: an arrow with a text, stretched, and a circle at the same moment.
  await page.keyboard.press('g');
  await page.getByTestId('ruler').click({ position: { x: 90, y: 15 } });
  await dragOn('draw', [0.2, 0.2], [0.4, 0.4]);
  await page.getByLabel('Graphic text').fill('Foot slides here');
  const onScreen = async () => Number(await page.getByLabel('On screen for').inputValue());
  check('a graphic stays 3 s', Math.abs(await onScreen() - 3) < 0.05, `${await onScreen()} s`);
  const edge = await page.getByTestId('edge-to').boundingBox();
  await page.mouse.move(edge.x + 5, edge.y + 10); await page.mouse.down(); await page.mouse.move(edge.x + 105, edge.y + 10, { steps: 5 }); await page.mouse.up();
  const stretched = await onScreen();
  check('dragging its end stretches it', stretched > 3.8, `${stretched} s`);
  await page.getByRole('radio', { name: 'Circle' }).click();
  await dragOn('draw', [0.6, 0.3], [0.75, 0.6]);
  check('each drawing is its own block', (await page.getByTestId('block').count()) === 2);
  await shot('graphics');
  const [fullWidth, fullHeight] = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0], size = w.getSize(); w.setSize(960, 600); return size; });
  await shot('small-graphics');
  const cut = [];
  for (const key of 'czgntm') {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
    if (await page.evaluate(() => [...document.querySelectorAll('.side-panel, .toolbar')].some((e) => e.scrollWidth > e.clientWidth + 1) || document.documentElement.scrollWidth > innerWidth)) cut.push(key);
  }
  check('every tool fits in the smallest window', !cut.length, cut.join(' '));
  await page.keyboard.press('g');
  await page.getByTestId('block').last().click();
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [fullWidth, fullHeight]);
  await page.waitForTimeout(300);
  const graphicAt = (await page.locator('.side-panel .mono').innerText()).split(' – ')[0].split(':').reduce((m, s) => m * 60 + Number(s), 0);
  await page.keyboard.press('Delete');
  check('Del removes the graphic', (await page.getByTestId('block').count()) === 1);
  await page.keyboard.press('Control+z');
  await page.mouse.click(...await at('strip', 0.7, 0.6));
  await page.getByRole('radio', { name: 'Arrow' }).click();

  // Note with an arrow, a circle and a text.
  await page.keyboard.press('n');
  await dragOn('draw', [0.75, 0.38], [0.62, 0.62]);
  await page.getByRole('radio', { name: 'Circle' }).click();
  await dragOn('draw', [0.5, 0.62], [0.62, 0.84]);
  await page.getByLabel('Note text').fill('Hand is too stiff');
  await button('Bug').click();
  check('one note', (await page.locator('.marker').count()) === 1);
  await page.getByRole('radio', { name: 'High', exact: true }).click();
  await shot('note');
  await button('Count frames from here').click();
  await page.keyboard.press('Shift+ArrowRight');
  check('counts frames', (await page.locator('.count').innerText()).startsWith('+10 frames'));
  await page.keyboard.press('Shift+ArrowLeft');
  await page.locator('.count').click();
  await button('Copy as image').click();
  check('copies the note as an image', await until(() => app.evaluate(({ clipboard }) => clipboard.has('image/png'))));
  await button('Save note list').click();
  await page.getByText('The note list was saved as a PDF.').waitFor({ timeout: 20_000 });
  const pdf = join(work, 'Dev Clips', readdirSync(join(work, 'Dev Clips')).find((f) => f.endsWith('.pdf')));
  check('saves the note list', statSync(pdf).size > 20_000, `${statSync(pdf).size} bytes`);
  copyFileSync(pdf, join(shots, 'note-list.pdf'));
  await button('Close message').click();
  await button('Clip info').click();
  await page.getByLabel('Project').fill('MyGame'); await page.getByLabel('Build').fill('0.4.2'); await page.getByLabel('Recorded by').fill('Alex');
  await shot('clip-info');
  await button('Done').click();
  await page.locator('h2').first().click();

  // Play over the note: it must stop there and go on.
  const noteTime = await page.locator('.time').innerText();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  // The page itself writes down when the time changes: a busy machine can keep the test from looking for seconds.
  await page.evaluate(() => {
    const time = document.querySelector('.time');
    globalThis.seen = [];
    new MutationObserver(() => { if (seen.at(-1)?.text !== time.innerText) seen.push({ text: time.innerText, at: performance.now() }); }).observe(time, { childList: true, characterData: true, subtree: true });
  });
  await page.keyboard.press(' ');
  check('playback goes on after the note', await until(() => page.evaluate((note) => seen.at(-1)?.text > note, noteTime), 30_000));
  // The longest time on it: on a busy machine the first change seen can still be from the steps back.
  const held = await page.evaluate((note) => Math.max(0, ...seen.map((s, i) => s.text === note && seen[i + 1] ? (seen[i + 1].at - s.at) / 1000 : 0)), noteTime);
  check('and holds the picture 2 s on it', held > 1.8, `${held.toFixed(2)} s at ${noteTime}`);
  if (held <= 1.8) console.log(await page.evaluate(() => { const longest = seen.map((s, i) => [s.text, seen[i + 1] ? Math.round(seen[i + 1].at - s.at) : 0]); return JSON.stringify(longest.filter((l, i) => l[1] > 100 || i < 20)); }));
  await page.keyboard.press(' ');

  // Export.
  await button('Export').click();
  await shot('export');
  const kept = total * (1 - 0.1875) + 2;
  await page.getByRole('radio', { name: /^Extra light/ }).click();
  const light = await exportNow();
  await shot('done');
  console.log(`Encoders: ${encoders()}`);
  check('the file is on the clipboard', await page.getByText('Copied. Paste it anywhere.').isVisible());
  if (process.platform === 'win32') {
    // Both as long names: the temporary folder can come as RUNNER~1.
    const pasted = execFileSync('powershell.exe', ['-NoProfile', '-Sta', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-Clipboard -Format FileDropList).FullName'], { encoding: 'utf8' }).trim();
    check('Windows can paste it', pasted !== '' && realpathSync.native(pasted) === realpathSync.native(light), pasted || 'the clipboard has no file');
  }
  check('Extra light stays under 10 MB', statSync(light).size < 10e6, `${(statSync(light).size / 1e6).toFixed(1)} MB`);
  const media = info(light);
  check('length = pieces + note', Math.abs(media.seconds - kept) < 0.5, `${media.seconds} s, expected ${kept.toFixed(2)}`);
  const noteAt = noteTime.split(':').reduce((m, s) => m * 60 + Number(s), 0);
  const size = /(\d{3,4})x(\d{3,4})/.exec(media.text);
  const [w, h] = [Number(size[1]), Number(size[2])];
  const colour = pixel(light, noteAt + 1, Math.round(w * 0.685) - 3, Math.round(h * 0.5) - 3, 6, 6);
  check('the arrow is in the video while it holds', colour[0] > 150 && colour[2] < 110, colour.join(','));
  const whole = [0.1, 0.5, 1.5, 1.9].map((t) => pixel(light, noteAt + t, Math.round(w * 0.685) - 3, Math.round(h * 0.5) - 3, 6, 6));
  check('from the start to the end of the 2 s', whole.every((c) => c.every((v, i) => Math.abs(v - colour[i]) < 25)), whole.map((c) => c.join(',')).join(' | '));
  const line = [-0.3, 0.3, 2, stretched - 0.3, stretched + 0.3].map((t) => pixel(light, graphicAt + t, Math.round(w * 0.25) - 2, Math.round(h * 0.25) - 2, 4, 4)).map((c) => c[0] > 150 && c[2] < 110);
  check('the graphic is there for its whole stretch, and only then', line.join() === 'false,true,true,true,false', line.join());
  const picture = (time) => execFileSync(ffmpeg, ['-v', 'error', '-ss', String(time), '-i', light, '-frames:v', '1', '-vf', 'scale=160:-2', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  check('the video plays under it', !picture(graphicAt + 0.5).equals(picture(graphicAt + 1.5)));
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-ss', String(graphicAt + 1), '-i', light, '-frames:v', '1', join(shots, 'exported-graphic.png')]);
  const after = pixel(light, noteAt + 2.3, Math.round(w * 0.685) - 3, Math.round(h * 0.5) - 3, 6, 6);
  check('and gone after', Math.abs(after[0] - colour[0]) + Math.abs(after[1] - colour[1]) > 40, after.join(','));
  if (/Audio:/.test(media.text)) check('silence while the picture holds', loud(light, noteAt + 0.3, 1.4) < -60);
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-ss', String(noteAt + 1), '-i', light, '-frames:v', '1', join(shots, 'exported-note.png')]);

  // Music: a song of the app, then an audio file dropped on the window. It repeats, goes on during the note and fades out.
  await button('Keep editing').click();
  const visible = () => page.evaluate(() => { const video = document.querySelector('.picture video'), c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d'); x.drawImage(video, 0, 0, 8, 8); return `${video.readyState} ${video.currentTime.toFixed(2)} ${Math.max(...x.getImageData(0, 0, 8, 8).data.filter((_, i) => i % 4 !== 3))}`; });
  check('the picture is back after an export', await until(async () => { const [ready, time, light] = (await visible()).split(' ').map(Number); return ready >= 2 && time > 1 && light > 30; }, 5000), await visible());
  await page.keyboard.press('m');
  check('nine songs', (await page.locator('.song').count()) === 9);
  await page.getByRole('button', { name: /^Epic/ }).click();
  check('a chosen song is under the video strip', (await page.locator('.music-row').innerText()).trim() === 'Generic Trailer Music');
  await button('Listen to Brute Force').click();
  check('a song can be heard before choosing it', await until(() => page.evaluate(() => document.querySelector('.side-panel audio').currentTime > 0.3)));
  await button('Stop Brute Force').click();
  await shot('music');
  const tone = join(work, 'My tone.wav');
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-af', 'volume=6dB', tone]);
  const cdp = await page.context().newCDPSession(page);
  const [dropX, dropY] = await at('stage', 0.5, 0.5);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: dropX, y: dropY, data: { items: [], files: [tone], dragOperationsMask: 1 } });
  check('an audio file can be dropped on the window', await until(async () => (await page.locator('.music-row').innerText()).trim() === 'My tone', 15_000));
  await page.getByLabel('Music volume').fill('100');
  await button('Export').click();
  await page.getByRole('switch', { name: /Computer sound/ }).click().catch(() => {});
  await shot('export-music');
  const song = await exportNow();
  const end = info(song).seconds;
  check('the music plays, also during the note', loud(song, 1, 1) > -25 && loud(song, noteAt + 0.3, 1.4) > -25, `${loud(song, noteAt + 0.3, 1.4)} dB`);
  check('and fades out at the end', loud(song, end - 0.3, 0.3) < loud(song, 1, 1) - 10, `${loud(song, end - 0.3, 0.3)} dB`);
  await button('Keep editing').click();
  await button('Export').click();
  await page.getByRole('switch', { name: /No sound/ }).click();
  check('No sound leaves no sound', !/Audio:/.test(info(await exportNow()).text));
}

async function recording() {
  // Record the screen with a voice, mark a moment, mute, stop.
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await page.getByRole('switch', { name: /Microphone/ }).click();
  await page.getByText(/Good level|Quiet|Too loud|Say something/).waitFor();
  await page.waitForTimeout(1500);
  await shot('home-mic');
  await showGame();
  const bar = await startRecording(/^MyGame/);
  const began = Date.now();
  await bar.waitForTimeout(2500);
  if (process.platform === 'win32') press('F9'); else await bar.getByRole('button', { name: 'Mark' }).click();
  await bar.waitForTimeout(500);
  await bar.screenshot({ path: join(shots, 'bar.png'), omitBackground: true });
  await bar.waitForTimeout(3000);
  if (process.platform === 'win32') press('F10'); else await bar.getByRole('button', { name: /Stop/ }).click();
  const lasted = (Date.now() - began) / 1000;
  await page.getByTestId('strip').waitFor({ timeout: 30_000 });
  await closeGame();
  check('the recording opens in the editor', (await page.locator('.piece').count()) === 1);
  check('the mark is on the video strip', (await page.locator('.marker').count()) === 1);
  await page.waitForTimeout(500);
  await shot('recorded');
  const folder = readdirSync(join(work, 'Dev Clips', 'Library')).sort().at(-1);
  const raw = readdirSync(join(work, 'Dev Clips', 'Library', folder)).find((f) => f.startsWith('video.'));
  const rec = info(join(work, 'Dev Clips', 'Library', folder, raw));
  check('the recording has the right length', Math.abs(rec.seconds - lasted) < 1.5, `${rec.seconds} s of ${lasted.toFixed(1)}, ${/Video: (\w+)/.exec(rec.text)?.[1]}, ${/([\d.]+) fps/.exec(rec.text)?.[1] ?? '?'} fps`);
  await button('Export').click();
  await page.getByRole('radio', { name: /^Light Always/ }).click();
  await page.getByRole('switch', { name: /Cover/ }).click();
  const voice = await exportNow();
  check('the voice is in the export', loud(voice, 2, 5) > -40, `${loud(voice, 2, 5)} dB`);
  check('the cover adds 2 s', Math.abs(info(voice).seconds - rec.seconds - 2) < 0.3, `${info(voice).seconds} s`);
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-ss', '1', '-i', voice, '-frames:v', '1', join(shots, 'exported-cover.png')]);
  check('Light stays under 20 MB', statSync(voice).size < 20e6, `${(statSync(voice).size / 1e6).toFixed(1)} MB`);
  await button('Record another').click();
  await button('My clips').click();
  await shot('my-clips');
  await button('Settings').click();
  await shot('settings');
  await page.getByRole('radio', { name: 'Light theme' }).click();
  await button('Record').first().click();
  await page.locator('.source[role=radio]').first().waitFor();
  await shot('home-light');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(960, 600));
  await shot('small-home');
  await button('Recent clip').or(page.locator('.recent-clips .clip')).first().click();
  await page.getByTestId('strip').waitFor();
  await shot('small-editor');
  await button('Export').click();
  await shot('small-export');
}

/** Transitions dragged onto the cut, a silent piece, and both in the exported video. */
async function mixing() {
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  await page.getByRole('radio', { name: 'Transitions' }).click();
  check('a video in one piece says what to do', (await button('Cut the video first').count()) === 1);
  await button('Cut the video first').click();
  await page.mouse.click(...await at('strip', 0.25, 0.6));
  await page.mouse.click(...await at('strip', 0.5, 0.6));
  await page.keyboard.press('Delete');
  await page.locator('.piece-row').first().click();
  await button('Turn sound off in piece 1').click();
  check('the strip says which piece is muted', (await page.locator('.piece').first().locator('.muted-badge').count()) === 1);
  await shot('muted');

  await page.keyboard.press('t');
  const spot = page.locator('.cut-spot');
  check('there is one place for a transition', (await spot.count()) === 1);
  await shot('transitions-empty');
  const from = await page.locator('.transition-card').first().boundingBox(), to = await spot.boundingBox();
  await page.mouse.move(from.x + 40, from.y + 30); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 6 });
  await shot('transition-drag');
  await page.mouse.up();
  check('dropping it on the cut puts it there', (await page.locator('.cut-spot.used').count()) === 1);
  const cover = page.getByTestId('cover');
  const opacity = () => cover.evaluate((e) => (getComputedStyle(e).visibility === 'visible' ? Number(getComputedStyle(e).opacity) : 0));
  let middle = 0;
  check('and plays it', await until(async () => { const o = await opacity(); if (o > 0.1 && o < 0.9) middle = o; return middle > 0; }, 15_000), middle.toFixed(2));
  await until(() => button('Play').count(), 15_000);
  check('then stops by itself', (await button('Play').count()) === 1);
  await page.getByRole('radio', { name: 'Long' }).click();
  await until(() => button('Play').count(), 15_000);
  const box = await page.getByTestId('strip').boundingBox();
  await page.getByTestId('ruler').click({ position: { x: (to.x + 20) - box.x + 14, y: 15 } });
  await until(async () => (await opacity()) > 0.2, 5000);
  await shot('transition-fade');

  await button('Export').click();
  const file = await exportNow();
  const cut = info(video).seconds * 0.25;
  check('the length does not change', Math.abs(info(file).seconds - info(video).seconds * 0.75) < 0.3, `${info(file).seconds} s`);
  check('the muted piece is silent', loud(file, 1, cut - 2) < -60, `${loud(file, 1, cut - 2)} dB`);
  check('the other one is not', loud(file, cut + 1, 3) > -40, `${loud(file, cut + 1, 3)} dB`);
  const small = (time) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', time.toFixed(3), '-i', file, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])];
  const far = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  const before = small(cut - 0.1), begun = small(cut + 0.1), over = small(cut + 1.7);
  check('the fade begins with the old picture', far(before, begun) < far(over, begun), `${far(before, begun).toFixed(1)} against ${far(over, begun).toFixed(1)}`);
}

/** Slow motion from the right-click menu, a second video of another shape, and pieces joined again. */
async function joining() {
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  const whole = info(video).seconds;
  await page.mouse.click(...await at('strip', 0.25, 0.6));
  await page.mouse.click(...await at('strip', 0.5, 0.6));
  check('two pieces that touch can be joined', (await button('Join pieces 2 and 3').count()) === 1);
  await page.locator('.piece-row').nth(2).click();
  await button('Delete piece 3').click();
  await page.mouse.click(...await at('strip', 0.75, 0.6), { button: 'right' });
  const menu = page.getByTestId('piece-menu');
  check('a right click opens the menu of the piece', (await menu.count()) === 1);
  await shot('piece-menu');
  await menu.getByRole('radio', { name: '0.5×' }).click();
  await page.keyboard.press('Escape');
  check('and Esc closes it', (await menu.count()) === 0);
  check('slow motion makes the clip longer', Math.abs((await clipSeconds()) - whole * 0.75) <= 1, `${await clipSeconds()} s`);
  const slowed = await page.locator('.piece').nth(1).boundingBox();
  await page.mouse.click(slowed.x + 30, slowed.y - 15);
  await button('Play').click();
  await page.waitForTimeout(500);
  check('the preview goes at that speed', (await page.locator('.stage video').first().evaluate((v) => (v.paused ? 0 : v.playbackRate))) === 0.5);
  await button('Pause').click();

  // Another shape, another rate and no sound.
  const second = join(work, 'second.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=480x640:r=25:d=3', '-c:v', 'libopenh264', '-pix_fmt', 'yuv420p', second]);
  await app.evaluate((_, file) => { process.env.CLIP_TEST_IMPORT = file; }, second);
  await button('Add another video').click();
  await page.locator('.piece-row').nth(2).waitFor({ timeout: 120_000 });
  check('the other video is the last piece', (await page.locator('.piece-row').count()) === 3);
  const middle = () => page.locator('.stage video').first().evaluate(async (v) => { if (v.seeking || v.readyState < 2) return null; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const x = c.getContext('2d'); x.drawImage(v, 0, 0); return [...x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data].slice(0, 3); });
  let colour = null;
  check('and it is on the picture', await until(async () => { colour = await middle(); return colour && colour[0] > 180 && colour[1] < 60; }), String(colour));
  await shot('joined');
  const size = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; const was = w.getSize(); w.setSize(960, 600); return was; });
  await shot('small-pieces');
  check('the small window can still reach every button', await page.evaluate(() => { const p = document.querySelector('.side-panel'); p.scrollTop = 9999; const a = p.lastElementChild.getBoundingClientRect(), b = p.getBoundingClientRect(); return a.bottom <= b.bottom + 1 && document.querySelector('.pieces').clientHeight >= 46 && document.documentElement.scrollWidth <= innerWidth; }));
  await shot('small-pieces-end');
  await app.evaluate(({ BrowserWindow }, was) => BrowserWindow.getAllWindows()[0].setSize(...was), size);
  await button('Undo').click();
  check('undo takes it out', (await page.locator('.piece-row').count()) === 2);
  await page.keyboard.press('Control+Shift+z');
  check('and redo puts it back', (await page.locator('.piece-row').count()) === 3);

  await button('Export').click();
  const file = await exportNow();
  const cut = whole * 0.25, slow = whole * 0.5, end = cut + slow;
  check('the export has the slow piece and both videos', Math.abs(info(file).seconds - end - 3) < 0.4, `${info(file).seconds} s of ${(end + 3).toFixed(2)}`);
  const [w, h] = /(\d{3,4})x(\d{3,4})/.exec(/Video:.*/.exec(info(file).text)[0]).slice(1).map(Number);
  const inside = pixel(file, end + 1.5, w / 2, h / 2), beside = pixel(file, end + 1.5, 20, h / 2);
  check('the tall video is whole, with black beside it', inside[0] > 180 && inside[1] < 60 && beside.every((v) => v < 30), `${inside} / ${beside}`);
  check('the slow piece keeps its sound', loud(file, cut + 1, slow - 2) > -40, `${loud(file, cut + 1, slow - 2)} dB`);
  check('the video without sound is silent', loud(file, end + 0.3, 2.4) < -60, `${loud(file, end + 0.3, 2.4)} dB`);
  const small = (path, time) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', time.toFixed(3), '-i', path, '-frames:v', '1', '-vf', 'format=yuv420p,extractplanes=y,scale=64:36', '-f', 'rawvideo', '-'])];
  const far = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  const seen = small(file, cut + slow * 0.6), [right, early, late] = [0, -0.5, 0.5].map((off) => far(seen, small(video, cut + slow * 0.3 + off)));
  check('half way through, slow motion shows the right moment', right < early && right < late, [right, early, late].map((v) => v.toFixed(2)).join(', '));
}

/** Every view at the sizes people use: maximized, half of the screen, and small, also what 125 and 150 % leave. */
async function sizing() {
  const SIZES = [[640, 480], [640, 690], [768, 820], [960, 600], [960, 1040], [1280, 690], [1480, 908], [1920, 1040], [2560, 1400], [3440, 1400]];
  const problems = () => page.evaluate(() => {
    const bad = [], name = (e) => `${e.getAttribute('aria-label') || e.innerText || e.className}`.trim().slice(0, 24).replaceAll('\n', ' ');
    if (document.documentElement.scrollWidth > innerWidth) bad.push('the page is wider than the window');
    const seen = [...document.querySelectorAll('button, input, select, [role=radio], h1, h2')].filter((e) => e.checkVisibility() && !e.closest('.timeline, .sources'));
    for (const e of seen) {
      const r = e.getBoundingClientRect();
      let scroller = e.parentElement;
      while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (r.left < -1 || r.right > innerWidth + 1 || (!scroller && (r.bottom > innerHeight + 1 || r.top < -1))) bad.push(`outside: ${name(e)}`);
      if (scroller && (r.right > scroller.getBoundingClientRect().right + 1)) bad.push(`cut by its panel: ${name(e)}`);
      if (e.matches('button') && !e.matches('.title-name, .clip-open, .clip, .place, .grow') && e.scrollWidth > e.clientWidth + 1) bad.push(`its words do not fit: ${name(e)}`);
    }
    for (const bar of document.querySelectorAll('.toolbar, .title-bar, .playback, .row')) {
      const parts = [...bar.children].filter((c) => c.checkVisibility()).map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.height);
      for (let i = 1; i < parts.length; i += 1) if (parts[i].left < parts[i - 1].right - 1 && parts[i].top < parts[i - 1].bottom - 1) bad.push(`on top of each other in ${bar.className}`);
    }
    const stage = document.querySelector('.stage');
    if (stage && (stage.clientWidth < 200 || stage.clientHeight < 112)) bad.push(`the video is tiny: ${stage.clientWidth}x${stage.clientHeight}`);
    return [...new Set(bad)];
  });
  const look = async (view) => {
    for (const [w, h] of SIZES) {
      await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setSize(...s), [w, h]);
      await until(() => page.evaluate((width) => innerWidth === width, w), 2000);
      await page.waitForTimeout(120);
      const found = await problems();
      check(`${view} at ${w}x${h}`, !found.length, found.join('; '));
      await page.screenshot({ path: join(shots, `size-${view}-${w}x${h}.png`) });
    }
  };
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await look('home');
  await button('Settings').click(); await look('settings');
  await button('Terms and privacy').click(); await look('terms'); await page.keyboard.press('Escape');
  await button('Record').first().click();
  await button('Open a video').click();
  await page.getByTestId('strip').waitFor({ timeout: 60_000 });
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('c');
  await page.mouse.click(...await at('strip', 0.1, 0.6));
  await look('cut');
  for (const [key, name] of [['z', 'zoom'], ['g', 'graphics'], ['n', 'note'], ['t', 'transitions'], ['m', 'music']]) { await page.keyboard.press(key); await look(name); }
  await button('Clip info').click(); await look('info'); await page.keyboard.press('Escape');
  await button('Export').click(); await look('export');
}

async function replaying() {
  await page.locator('.source[role=radio]').first().waitFor({ timeout: 20_000 });
  await page.getByRole('switch', { name: /Microphone/ }).click();
  await page.getByRole('radio', { name: 'Last 30 s' }).click();
  await shot('home-replay');
  await showGame();
  const bar = await startRecording(/Full screen/);
  await bar.waitForTimeout(39_000);
  await bar.getByRole('button', { name: /Save last 30 s/ }).click();
  await bar.getByText('Last 30 seconds saved').waitFor({ timeout: 8000 });
  await bar.screenshot({ path: join(shots, 'bar-replay.png'), omitBackground: true });
  await bar.waitForTimeout(5000);
  await bar.getByRole('button', { name: /Save last 30 s/ }).click();
  await bar.waitForTimeout(3000);
  await bar.getByRole('button', { name: /Stop/ }).click();
  await page.getByTestId('strip').waitFor({ timeout: 30_000 });
  await closeGame();
  const library = join(work, 'Dev Clips', 'Library');
  const clips = readdirSync(library).sort();
  check('two presses, two clips, nothing left over', clips.length === 2 && clips.every((c) => existsSync(join(library, c, 'project.json')) && !existsSync(join(library, c, 'replay'))), clips.length);
  const files = clips.map((c) => join(library, c, readdirSync(join(library, c)).find((f) => f.startsWith('video.')))).map((f) => ({ f, seconds: info(f).seconds })).sort((a, b) => b.seconds - a.seconds);
  check('the first keeps the last 30 s', files[0].seconds >= 29.5 && files[0].seconds < 34, `${files[0].seconds} s`);
  check('the second keeps what came after', files[1].seconds > 3 && files[1].seconds < 9, `${files[1].seconds} s`);
  const mic = join(files[0].f, '..', 'mic.webm');
  check('the voice covers the same seconds', Math.abs(info(mic).seconds - files[0].seconds) < 1, `${info(mic).seconds} s`);
  for (const [name, time] of [['start', 0.5], ['middle', 15], ['end', files[0].seconds - 1]]) execFileSync(ffmpeg, ['-v', 'error', '-y', '-ss', String(time), '-i', files[0].f, '-frames:v', '1', join(shots, `replay-${name}.png`)]);
}

try {
  await { edit: editing, record: recording, replay: replaying, mix: mixing, join: joining, size: sizing }[scenario]();
} catch (error) {
  check('the run finishes', false, error.message);
  await page.screenshot({ path: join(shots, `failure-${scenario}.png`) }).catch(() => {});
} finally {
  await app.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
}
console.log(failed ? `${failed} checks failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
