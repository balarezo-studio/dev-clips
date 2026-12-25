/**
 * Looks for a new version on GitHub and, when asked, replaces this copy of the app.
 * This is the only file that goes online. It uses Node, not Chromium, so the windows stay without internet.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { UpdateState } from '@shared/api';
import { assetFor, isNewer, readRelease, type InstallKind, type Release } from '@core/update';
import { log } from './log';

/** Where to ask. A test uses its own. */
export interface Feed { latest: string; site: string }
export const GITHUB: Feed = { latest: 'https://api.github.com/repos/balarezo-studio/dev-clips/releases/latest', site: 'https://github.com/balarezo-studio/dev-clips' };

const ANSWER_MS = 15_000;
const SILENCE_MS = 60_000;

export interface UpdaterOptions {
  version: string;
  kind: InstallKind;
  /** The portable file that is running. */
  portable: string | undefined;
  /** For the installer. It is emptied on the next start. */
  folder: string;
  feed: Feed;
  changed: (state: UpdateState) => void;
  /** Lets the new copy open: the app closes right after it. */
  close: () => void;
}

/** This copy of the app: from the installer, the portable file, or another way (a folder that was copied, development). */
export function installKind(packaged: boolean, exe: string, portable: string | undefined): InstallKind {
  if (portable) return 'portable';
  return packaged && process.platform === 'win32' && existsSync(join(dirname(exe), 'Uninstall Dev Clips.exe')) ? 'installed' : 'manual';
}

export class Updater {
  state: UpdateState = { step: 'idle' };
  private release: Release | null = null;

  constructor(private readonly options: UpdaterOptions) {}

  get page(): string { return this.release?.page ?? `${this.options.feed.site}/releases/latest`; }

  private set(state: UpdateState): void { this.state = state; this.options.changed(state); }

  /** An automatic check that fails is only written in the log. */
  async check(automatic: boolean): Promise<void> {
    if (['checking', 'downloading', 'verifying', 'restarting'].includes(this.state.step)) return;
    const { feed, kind, version } = this.options;
    this.set({ step: 'checking', automatic });
    try {
      const response = await fetch(feed.latest, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'DevClips' }, signal: AbortSignal.timeout(ANSWER_MS) });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const release = readRelease(await response.json(), assetFor(kind), feed.site);
      this.release = isNewer(release.version, version) ? release : null;
      log('info', `Latest version: ${release.version}`);
      this.set(this.release ? { step: 'available', version: release.version, manual: kind === 'manual' } : { step: 'latest' });
    } catch (error) {
      log('info', 'Could not check for updates', error);
      this.set(automatic ? { step: 'idle' } : { step: 'unreachable' });
    }
  }

  async install(): Promise<void> {
    const { release, options } = this;
    if (!release || options.kind === 'manual' || !['available', 'failed'].includes(this.state.step)) return;
    // The portable is written beside itself: a rename within one disk cannot leave half a file.
    const target = options.kind === 'portable' ? `${options.portable!}.new` : join(options.folder, assetFor(options.kind));
    try {
      this.set({ step: 'downloading', version: release.version, ratio: 0 });
      await this.download(release, target);
      this.set({ step: 'restarting', version: release.version });
      if (options.kind === 'portable') await this.swap(target, options.portable!);
      else await launch(target, ['/S', '--updated', '--force-run']);
      log('info', `Updating to ${release.version}`);
      options.close();
    } catch (error) {
      log('error', 'Update', error);
      await rm(target, { force: true }).catch(() => undefined);
      this.set({ step: 'failed', version: release.version });
    }
  }

  private async download({ version, file }: Release, target: string): Promise<void> {
    await mkdir(dirname(target), { recursive: true });
    const output = await open(target, 'w');
    try {
      const stop = new AbortController();
      let silence = setTimeout(() => stop.abort(), SILENCE_MS);
      try {
        const response = await fetch(file.url, { headers: { 'user-agent': 'DevClips' }, signal: stop.signal });
        if (!response.ok || !response.body) throw new Error(`The download answered ${response.status}`);
        const hash = createHash('sha256');
        let bytes = 0, shown = 0;
        for await (const part of response.body) {
          clearTimeout(silence);
          silence = setTimeout(() => stop.abort(), SILENCE_MS);
          bytes += part.length;
          if (bytes > file.bytes) throw new Error('The file is bigger than expected');
          hash.update(part);
          await output.writeFile(part);
          const ratio = Math.floor((bytes / file.bytes) * 100) / 100;
          if (ratio > shown) { shown = ratio; this.set({ step: 'downloading', version, ratio }); }
        }
        this.set({ step: 'verifying', version });
        if (bytes !== file.bytes || hash.digest('hex') !== file.sha256) throw new Error('The file is not the one GitHub describes');
      } finally { clearTimeout(silence); }
      await output.sync();
    } finally { await output.close(); }
  }

  /** Windows lets a program that is running be renamed, not replaced. */
  private async swap(fresh: string, current: string): Promise<void> {
    const old = `${current}.old`;
    await rm(old, { force: true });
    await patiently(() => rename(current, old));
    try {
      await patiently(() => rename(fresh, current));
      await launch(current, []);
    } catch (error) {
      await rename(old, current).catch(() => undefined);
      throw error;
    }
  }

  /** Files of the last update. The old portable takes a moment to close. */
  async clean(): Promise<void> {
    const { folder, portable } = this.options;
    const left = [folder, ...(portable ? [`${portable}.old`, `${portable}.new`] : [])];
    for (let i = 0; i < 10; i += 1) {
      if (['downloading', 'verifying', 'restarting'].includes(this.state.step)) return;
      const done = await Promise.all(left.map((path) => rm(path, { recursive: true, force: true }).then(() => true, () => false)));
      if (done.every(Boolean)) return;
      await wait(3000);
    }
  }
}

/** An antivirus often holds a new file for a second. */
async function patiently(work: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i += 1) {
    try { return await work(); } catch (error) { if (i === 9) throw error; await wait(500); }
  }
}

function launch(file: string, args: string[]): Promise<void> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PORTABLE_')));
  return new Promise((done, failed) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', cwd: dirname(file), env });
    child.once('error', failed);
    child.once('spawn', () => { child.unref(); done(); });
  });
}
