/**
 * Windows only. The real updater, the real app and a server that plays the part of GitHub.
 * Usage: node tests/e2e/update.mjs <folder of the installed app> <the unpacked app> <portable.exe> <folder for pictures> <setup.exe>
 */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { _electron, chromium } = createRequire(import.meta.url)('playwright-core');
const root = resolve(import.meta.dirname, '../..');
const [chosen, unpacked, portable, shots, setup] = process.argv.slice(2).map((p) => resolve(p));
const config = join(root, 'update.config.json'), { uninstallKey, repo } = JSON.parse(readFileSync(config, 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dev clips update '));
mkdirSync(shots, { recursive: true });

let installed = chosen, hive = 'HKCU';
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`); };
const until = async (test, ms = 60_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) { try { if (await test()) return true; } catch { /* not yet */ } } return false; };
const pack = (...args) => execFileSync(process.execPath, [join(root, 'vendor/updater/pack.mjs'), ...args], { stdio: 'inherit' });

/** A version with one changed file: only its part should be downloaded. */
function makeFeed(version) {
  const app = join(work, `app ${version}`), feed = join(work, `feed ${version}`), exe = join(work, 'DevClips-Portable.exe'), notes = join(work, 'notes.md');
  cpSync(unpacked, app, { recursive: true });
  appendFileSync(join(app, 'resources', 'music', 'README.md'), `\n${version}\n`);
  copyFileSync(portable, exe); appendFileSync(exe, `\n${version}`);
  writeFileSync(notes, '- **Slow motion** for one piece of the video\n- Add another video at the end of the clip\n');
  pack('state', '--config', config, '--version', version, '--folder', app);
  pack('release', '--config', config, '--folder', app, '--portable', exe, '--notes', notes, '--out', feed);
  copyFileSync(exe, join(feed, 'DevClips-Portable.exe'));
  return feed;
}
let feed = '';
const asked = [];
const server = createServer((request, response) => {
  asked.push(request.url);
  const file = join(feed, request.url.split('/').at(-1));
  if (!existsSync(file)) return response.writeHead(404).end();
  response.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const env = { ...process.env, CLIP_TEST: join(work, 'clips'), STUDIO_UPDATER_TEST_PORT: String(server.address().port) };

const running = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', "(Get-Process 'Dev Clips' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Measure-Object).Count"], { encoding: 'utf8' }).trim() !== '0';
const closeAll = async () => { execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-Process 'Dev Clips' -ErrorAction SilentlyContinue | Stop-Process -Force"]); await until(() => !running(), 15_000); };
const version = () => JSON.parse(readFileSync(join(installed, 'updater.json'), 'utf8')).version;
const windowsVersion = () => /DisplayVersion\s+REG_SZ\s+(\S+)/.exec(execFileSync('reg', ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${uninstallKey}`, '/v', 'DisplayVersion'], { encoding: 'utf8' }))?.[1];
const openInstalled = async () => { const app = await _electron.launch({ executablePath: join(installed, 'Dev Clips.exe'), args: ['--mute-audio'], env, colorScheme: null }); return { app, page: await app.firstWindow() }; };

/** Settings, Check for updates, Install. */
async function install(page, wanted, name) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(`Version ${wanted} is available`).waitFor({ timeout: 30_000 });
  await page.screenshot({ path: join(shots, `${name}-available.png`) });
  await page.getByRole('button', { name: 'Install', exact: true }).click();
  await page.getByText('Restart to finish').waitFor({ timeout: 120_000 });
  await page.screenshot({ path: join(shots, `${name}-ready.png`) });
}

try {
  const first = version();
  check('Windows shows the installed version', windowsVersion() === first, `${windowsVersion()} and ${first}`);
  const [major, minor, patch] = first.split('.').map(Number), next = (n) => `${major}.${minor}.${patch + n}`;

  feed = makeFeed(first);
  let { app, page } = await openInstalled();
  await page.waitForTimeout(2500);
  check('opening the app asks the internet nothing', asked.length === 0, asked.join(' '));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  check('with nothing new it says so', await page.getByText('You have the latest version').waitFor({ timeout: 30_000 }).then(() => true, () => false));
  await page.screenshot({ path: join(shots, 'latest.png') });
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  feed = makeFeed(next(1)); asked.length = 0;
  await install(page, next(1), 'later');
  check('it downloads only the part that changed', asked.filter((u) => u.endsWith('.zip')).join() .endsWith('part-music.zip') && asked.filter((u) => u.endsWith('.zip')).length === 1, asked.join(' '));
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  await page.waitForTimeout(1500);
  check('Later keeps the app open and unchanged', running() && version() === first);
  await app.close();
  check('it changes when the app closes', await until(() => version() === next(1)), version());
  await new Promise((r) => setTimeout(r, 2000));
  check('and does not open it again', !running());
  check('Windows shows the new version', await until(() => windowsVersion() === next(1), 10_000), windowsVersion());

  ({ app, page } = await openInstalled());
  check('the app says it was updated', await page.getByText(`is now version ${next(1)}`).waitFor({ timeout: 20_000 }).then(() => true, () => false));
  feed = makeFeed(next(2));
  await install(page, next(2), 'now');
  await page.getByRole('button', { name: 'Restart now' }).click();
  check('Restart now changes it', await until(() => version() === next(2)), version());
  check('and opens it again', await until(running));
  check('the changed file is in its place', readFileSync(join(installed, 'resources', 'music', 'README.md'), 'utf8').includes(next(2)));
  await closeAll();
} catch (error) { check('the installed app: the run finishes', false, error.message); await closeAll(); }

try {
  const usb = join(work, 'usb drive'), mine = join(usb, 'My Dev Clips.exe'), PORT = 9333;
  mkdirSync(usb); copyFileSync(portable, mine);
  feed = makeFeed(`${version().split('.').slice(0, 2).join('.')}.9`);
  spawn(mine, [`--remote-debugging-port=${PORT}`, '--mute-audio'], { env: { ...env, CLIP_TEST: join(work, 'portable clips') }, stdio: 'ignore', detached: true }).unref();
  let browser;
  check('the portable opens', await until(async () => { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); return browser.contexts()[0].pages().length > 0; }, 120_000));
  const page = browser.contexts()[0].pages()[0];
  await page.getByText('Before you start').waitFor({ timeout: 20_000 });
  check('it asks for the terms the first time', await page.getByRole('button', { name: 'Accept', exact: true }).isDisabled());
  await page.screenshot({ path: join(shots, 'portable-terms.png') });
  await page.locator('#agree').check();
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await install(page, '0.3.9', 'portable');
  const before = readFileSync(mine).length;
  await page.getByRole('button', { name: 'Restart now' }).click();
  check('the portable file is replaced, with its name', await until(() => readFileSync(mine).subarray(-5).toString() === '0.3.9', 90_000), `${before} to ${readFileSync(mine).length} bytes`);
  check('and opens again', await until(running, 120_000));
  await closeAll();
} catch (error) { check('the portable: the run finishes', false, error.message); await closeAll(); }

try {
  // For every user of the computer: another folder and another place in the registry.
  installed = join(process.env.ProgramFiles, 'Dev Clips everyone'); hive = 'HKLM';
  execFileSync(setup, ['/S', '/allusers', `/D=${installed}`], { windowsVerbatimArguments: true });
  const old = version(), wanted = old.replace(/\d+$/, '7');
  check('installed for everyone, Windows shows it', windowsVersion() === old, windowsVersion());
  feed = makeFeed(wanted);
  const { page } = await openInstalled();
  await install(page, wanted, 'everyone');
  await page.getByRole('button', { name: 'Restart now' }).click();
  check('and it updates too', await until(() => version() === wanted), version());
  check('Windows shows the new version', await until(() => windowsVersion() === wanted, 10_000), windowsVersion());
  await closeAll();
} catch (error) { check('for everyone: the run finishes', false, error.message); await closeAll(); }

const log = join(process.env.LOCALAPPDATA ?? '', 'Balarezo Studio', 'Updates', 'dev-clips', 'updates.log');
if (failed && existsSync(log)) console.log(readFileSync(log, 'utf8').slice(-4000));
server.close();
console.log(failed ? `${failed} checks failed` : `All checks passed, against ${repo}`);
process.exit(failed ? 1 : 0);
