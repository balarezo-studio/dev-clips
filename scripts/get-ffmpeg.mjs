/**
 * Puts the LGPL build of FFmpeg in vendor/<platform>. The app runs it as a separate program.
 * Usage: node scripts/get-ffmpeg.mjs [win32|linux]
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const platform = process.argv[2] ?? 'win32';
const RELEASE = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest';
const FILES = { win32: 'ffmpeg-n8.1-latest-win64-lgpl-8.1.zip', linux: 'ffmpeg-n8.1-latest-linux64-lgpl-8.1.tar.xz' };
const file = FILES[platform];
if (!file) throw new Error(`No FFmpeg build for ${platform}`);

const work = mkdtempSync(join(tmpdir(), 'ffmpeg-'));
const target = resolve(import.meta.dirname, '../vendor', platform);
const exe = platform === 'win32' ? '.exe' : '';
const curl = (name, to) => execFileSync('curl', ['-fsSL', '--retry', '3', '-o', to, `${RELEASE}/${name}`], { stdio: 'inherit' });
try {
  const archive = join(work, file);
  curl(file, archive);
  curl('checksums.sha256', join(work, 'sums'));
  const expected = readFileSync(join(work, 'sums'), 'utf8').split('\n').find((l) => l.endsWith(file))?.split(/\s+/)[0];
  const actual = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (expected !== actual) throw new Error(`Checksum does not match: ${actual}`);
  // bsdtar on Windows and unzip on Linux open the zip.
  if (file.endsWith('.zip') && process.platform !== 'win32') execFileSync('unzip', ['-q', archive, '-d', work]);
  else execFileSync(process.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : 'tar', ['-xf', archive, '-C', work]);
  const folder = join(work, readdirSync(work, { withFileTypes: true }).find((d) => d.isDirectory()).name);
  mkdirSync(target, { recursive: true });
  copyFileSync(join(folder, 'bin', `ffmpeg${exe}`), join(target, `ffmpeg${exe}`));
  copyFileSync(join(folder, 'LICENSE.txt'), join(target, 'FFMPEG_LICENSE.txt'));
  if (platform === 'linux') { copyFileSync(join(folder, 'bin/ffplay'), join(target, 'ffplay')); for (const f of ['ffmpeg', 'ffplay']) chmodSync(join(target, f), 0o755); }
  // The version text is inside the program, so it can be read on any system.
  const version = /n8\.1[\w.]*(?:-\d+-g[0-9a-f]+)?-\d{8}/.exec(readFileSync(join(target, `ffmpeg${exe}`), 'latin1'))?.[0] ?? 'n8.1';
  const commit = /-g([0-9a-f]+)/.exec(version)?.[1] ?? 'n8.1';
  writeFileSync(join(target, 'FFMPEG_SOURCE.txt'), `FFmpeg ${version}, LGPL build, unmodified.\nBuild: https://github.com/BtbN/FFmpeg-Builds (${file}, sha256 ${actual})\nSource of FFmpeg: https://github.com/FFmpeg/FFmpeg/tree/${commit}\nSource of the libraries inside it and build scripts: https://github.com/BtbN/FFmpeg-Builds\nYou can replace ffmpeg${exe} in this folder with your own build.\n`);
  console.log(`FFmpeg ${version} for ${platform} is ready`);
} finally { rmSync(work, { recursive: true, force: true }); }
