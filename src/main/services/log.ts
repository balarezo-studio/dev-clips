import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 2_000_000;
let file = '';

export function openLog(folder: string): void {
  mkdirSync(folder, { recursive: true });
  file = join(folder, 'app.log');
  try { if (statSync(file).size > MAX_BYTES) renameSync(file, join(folder, 'app.previous.log')); } catch { /* first run */ }
}

export function log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void {
  const extra = detail === undefined ? '' : ` ${detail instanceof Error ? detail.stack : typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
  const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}${extra}\n`;
  if (process.env['CLIP_TEST']) process.stderr.write(line);
  try { appendFileSync(file, line); } catch { /* logging must never stop the app */ }
}
