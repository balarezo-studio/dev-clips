/**
 * Keeps only the last seconds of a live recording. FFmpeg copies the stream into short files (no encoding),
 * and old files are deleted while new ones arrive.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Ffmpeg } from './ffmpeg';
import { log } from './log';

const SEGMENT_SECONDS = 2;
const LIST = /^(seg-\d+\.mkv),([\d.]+),([\d.]+)$/;

/** Whole files that cover the last `keep` seconds. Files start on a key frame, so the result can be a little longer. */
export function lastSegments(csv: string, keep: number): { files: string[]; start: number } {
  const all = csv.split(/\r?\n/).flatMap((line) => { const m = LIST.exec(line.trim()); return m ? [{ file: m[1]!, start: Number(m[2]), end: Number(m[3]) }] : []; });
  const end = all.at(-1)?.end ?? 0;
  const kept = all.filter((s) => s.end > end - keep + 0.01);
  return { files: kept.map((s) => s.file), start: kept[0]?.start ?? 0 };
}

export class ReplayBuffer {
  private readonly folder: string;
  private readonly child: ChildProcess;
  private readonly closed: Promise<void>;
  private readonly tidy: ReturnType<typeof setInterval>;
  private csv = '';

  constructor(private readonly ffmpeg: Ffmpeg, dir: string, private readonly keep: number) {
    this.folder = join(dir, 'replay');
    mkdirSync(this.folder, { recursive: true });
    this.child = spawn(ffmpeg.path, ['-hide_banner', '-v', 'error', '-y', '-f', 'matroska', '-i', 'pipe:0', '-map', '0', '-c', 'copy', '-f', 'segment', '-segment_time', String(SEGMENT_SECONDS),
      '-segment_format', 'matroska', '-reset_timestamps', '1', '-segment_list', 'pipe:1', '-segment_list_type', 'csv', 'seg-%06d.mkv'], { cwd: this.folder, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout!.on('data', (d) => { this.csv += d; });
    this.child.stderr!.on('data', (d) => log('warn', 'Replay', String(d)));
    this.child.stdin!.on('error', (error) => log('error', 'Replay input closed', error));
    this.closed = new Promise((resolve) => { this.child.on('close', () => resolve()); this.child.on('error', (error) => { log('error', 'Replay', error); resolve(); }); });
    this.tidy = setInterval(() => this.removeOld(), 5000);
  }

  write(data: Buffer): Promise<void> {
    return new Promise((resolve, reject) => this.child.stdin!.write(data, (error) => (error ? reject(error) : resolve())));
  }

  /** Files older than the last seconds, with one to spare. */
  private removeOld(): void {
    const { files } = lastSegments(this.csv, this.keep + SEGMENT_SECONDS * 2);
    const first = files[0];
    if (first) for (const file of readdirSync(this.folder)) if (file.startsWith('seg-') && file < first) rmSync(join(this.folder, file), { force: true });
  }

  /** Joins the last seconds into `output`. Resolves to the moment of the stream where they start. */
  async save(output: string): Promise<number> {
    await this.end();
    const { files, start } = lastSegments(this.csv, this.keep);
    if (!files.length) throw new Error('The replay is empty');
    writeFileSync(join(this.folder, 'list.txt'), files.map((f) => `file '${f}'`).join('\n'));
    await this.ffmpeg.run(['-f', 'concat', '-i', join(this.folder, 'list.txt'), '-map', '0', '-c', 'copy', '-f', 'matroska', output]);
    rmSync(this.folder, { recursive: true, force: true });
    return start;
  }

  async end(): Promise<void> {
    clearInterval(this.tidy);
    this.child.stdin!.end();
    await this.closed;
  }
}
