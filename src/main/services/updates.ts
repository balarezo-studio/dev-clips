/** Starts the updater the studio's apps share (vendor/updater). It is a program of its own: this app never goes online. */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createEngine } from '@updater/adapters/electron-main.mjs';
import type { UpdateCommand, UpdateEvent } from '@shared/api';

export class Updates {
  private readonly engine = createEngine({ execPath: process.execPath, ...(process.env['PORTABLE_EXECUTABLE_FILE'] ? { portableFile: process.env['PORTABLE_EXECUTABLE_FILE'] } : {}) });
  private stopRunning: (() => void) | null = null;

  readonly portable = this.engine.portable;
  /** Not in a development copy. */
  readonly available = existsSync(join(dirname(process.execPath), 'studio-updater.exe'));

  constructor(private readonly report: (event: UpdateEvent) => void) {}

  /** Resolves to the answer. A program that waits for this app to close can keep its output open, so the answer is enough. */
  run(command: UpdateCommand, restart: boolean): Promise<UpdateEvent> {
    return new Promise((resolve) => {
      if (!this.available) return resolve({ event: 'error', code: 'failed' });
      const { done, stop } = this.engine.run(command, restart ? ['--restart'] : [], (event) => (event.event === 'progress' ? this.report(event) : resolve(event)));
      this.stopRunning = stop;
      const ended = () => { this.stopRunning = null; resolve({ event: 'error', code: 'failed' }); };
      done.then(ended, ended);
    });
  }

  stop(): void { this.stopRunning?.(); this.stopRunning = null; }
}
