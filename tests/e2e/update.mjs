/**
 * Updates a real copy of the app from a local server that answers like GitHub, and checks that the new file is in place and open.
 * Usage: node tests/e2e/update.mjs <portable|installed> <program> <new file> [screenshots folder]
 * On Linux, without a portable: node tests/e2e/update.mjs fake [screenshots folder]. It swaps a small script instead of the .exe.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('playwright-core'); }

const mode = process.argv[2];
const fake = mode === 'fake';
const root = resolve(import.meta.dirname, '../..');
const work = mkdtempSync(join(tmpdir(), 'dev-clips-update-'));
const shots = resolve(process.argv[fake ? 3 : 5] ?? join(work, 'shots'));
mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (test, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await test()) return true; return false; };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`); };
const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const marker = join(work, 'opened.txt');
let program, fresh;
if (fake) {
  program = join(work, 'DevClips-Portable.exe'); fresh = join(work, 'new-file');
  writeFileSync(program, 'old');
  writeFileSync(fresh, `#!/bin/sh\n${'# filler\n'.repeat(400_000)}echo opened > "${marker}"\n`);
  chmodSync(fresh, 0o755);
} else {
  fresh = resolve(process.argv[4]);
  program = resolve(process.argv[3]);
  if (mode === 'portable') { program = join(work, 'My portable.exe'); copyFileSync(process.argv[3], program); }
}
const asset = mode === 'installed' ? 'DevClips-Setup.exe' : 'DevClips-Portable.exe';
const truth = hashOf(fresh);

let answer = 'down';
const server = createServer((request, response) => {
  const site = `http://127.0.0.1:${server.address().port}`;
  if (request.url === '/latest') {
    if (answer === 'down') { response.statusCode = 503; return response.end(); }
    const digest = `sha256:${answer === 'broken' ? '0'.repeat(64) : truth}`;
    return response.end(JSON.stringify({ tag_name: 'v99.0.0', assets: [{ name: asset, size: statSync(fresh).size, digest, browser_download_url: `${site}/releases/download/v99.0.0/${asset}` }] }));
  }
  if (request.url === `/releases/download/v99.0.0/${asset}`) return createReadStream(fresh, { highWaterMark: 1 << 20 }).pipe(response);
  response.statusCode = 404; response.end();
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const PORT = 9333;
const exe = fake ? require('electron') : program;
const args = [...(fake ? [root, '--no-sandbox'] : []), '--mute-audio', `--remote-debugging-port=${PORT}`];
const started = Date.now();
const child = spawn(exe, args, { cwd: dirname(program), stdio: 'ignore', env: { ...process.env, CLIP_TEST: work, CLIP_TEST_UPDATES: `http://127.0.0.1:${server.address().port}`, ...(fake ? { PORTABLE_EXECUTABLE_FILE: program } : {}) } });
let gone = false;
child.on('exit', () => { gone = true; });

let browser;
await until(async () => { try { browser = await playwright.chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); return true; } catch { return false; } }, 90_000);
const context = browser.contexts()[0];
await until(() => context.pages().length > 0, 20_000);
const page = context.pages()[0];
const button = (name) => page.getByRole('button', { name, exact: true });
const card = page.getByRole('status', { name: 'Update' });
const says = (text) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 90_000 }).then(() => true, () => false);

await button('Settings').waitFor({ timeout: 30_000 });
await sleep(1000);
check('no card when GitHub does not answer', (await card.count()) === 0);
await button('Settings').click();
await button('Check for updates').click();
check('the button says it could not check', await says('Could not check for updates. Check your connection and try again.'));

answer = 'broken';
await button('Check for updates').click();
check('Settings shows the new version', await says('Version 99.0.0 is available'));
await page.screenshot({ path: join(shots, 'update-settings.png') });
await button('Record').first().click();
check('the card shows on Record', (await card.count()) === 1);
await page.screenshot({ path: join(shots, 'update-card.png') });
const before = mode === 'installed' ? null : hashOf(program);
await button('Update and restart').click();
check('a file with another fingerprint is refused', await says('Could not update. Your version still works.'));
await page.screenshot({ path: join(shots, 'update-failed.png') });
if (before) check('and nothing changed', hashOf(program) === before && !existsSync(`${program}.new`) && !existsSync(`${program}.old`));

answer = 'good';
await button('Settings').click();
await until(async () => (await button('Open the download page').count()) === 1, 5000);
await page.reload();
await button('Settings').click();
await page.evaluate(() => window.bridge.call('update:check'));
check('it can be tried again', await says('Version 99.0.0 is available'));
// A file of the installed copy goes missing. The update brings it back.
const missing = join(dirname(program), 'resources', 'music', 'README.md');
if (mode === 'installed') rmSync(missing);
const written = existsSync(program) ? statSync(program).mtimeMs : 0;
await button('Update and restart').click().catch(() => undefined);
check('the app closes', await until(() => gone, 180_000));
if (fake) {
  check('the new file took its place', await until(() => hashOf(program) === truth, 5000));
  check('and was opened', await until(() => existsSync(marker), 10_000));
} else {
  if (mode === 'portable') check('the new file took its place', hashOf(program) === truth && statSync(program).mtimeMs > written, basename(program));
  else check('the installer put every file back', await until(() => existsSync(missing), 180_000));
  // Main window of a process that started after this one.
  const { execFileSync } = await import('node:child_process');
  const windows = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process 'Dev Clips' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -and $_.StartTime -gt [DateTimeOffset]::FromUnixTimeMilliseconds(${started + 5000}).LocalDateTime } | ForEach-Object { $_.Path }`], { encoding: 'utf8' }).trim();
  check('the new copy opens by itself', await until(() => windows() !== '', 180_000), windows());
  if (mode === 'portable') check('and deletes the old file', await until(() => !existsSync(`${program}.old`), 60_000));
  execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-Process 'Dev Clips' -ErrorAction SilentlyContinue | Stop-Process -Force"]);
}
const appLog = join(work, 'user', 'logs', 'app.log');
if (failed && existsSync(appLog)) console.log(readFileSync(appLog, 'utf8').slice(-3000));
console.log(failed ? `${failed} checks failed` : 'All checks passed');
server.close(); server.closeAllConnections();
process.exit(failed ? 1 : 0);
