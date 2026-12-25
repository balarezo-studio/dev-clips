import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Settings } from '@shared/api';
import { log } from './log';

const DEFAULTS: Settings = {
  theme: 'auto',
  shortcuts: { mark: 'F9', mic: 'F8', stop: 'F10' },
  fps: 60,
  replay: 0,
  computerSound: true,
  microphone: false,
  micDeviceId: null,
  level: 'light',
  acceptedTerms: null,
  info: { project: '', build: '', author: '' },
};

/** Writes beside the file and swaps, so a crash never leaves half a file. */
export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2));
  renameSync(`${path}.tmp`, path);
}

export class SettingsStore {
  private value: Settings;

  constructor(private readonly path: string) {
    let saved: Partial<Settings> = {};
    try { saved = JSON.parse(readFileSync(path, 'utf8')); } catch { log('info', 'No saved settings, using defaults'); }
    this.value = { ...DEFAULTS, ...saved, shortcuts: { ...DEFAULTS.shortcuts, ...saved.shortcuts } };
  }

  get = (): Settings => this.value;

  set(change: Partial<Settings>): Settings {
    this.value = { ...this.value, ...change };
    writeJson(this.path, this.value);
    return this.value;
  }
}
