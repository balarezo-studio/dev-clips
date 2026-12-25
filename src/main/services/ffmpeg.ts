/** The only place that starts FFmpeg. */
import { spawn } from 'node:child_process';
import { log } from './log';

export class FfmpegError extends Error {
  constructor(readonly output: string, readonly code: number | null) { super(`FFmpeg stopped with code ${code}`); }
}

export interface RunOptions { signal?: AbortSignal; onSeconds?: (done: number, speed: number) => void; cwd?: string; /** The caller expects it may fail: one line in the log is enough. */ trial?: boolean }

export interface MediaInfo { seconds: number; width: number; height: number; fps: number; videoCodec: string; pixelFormat: string; audioCodec: string | null }

export class Ffmpeg {
  constructor(readonly path: string) {}

  run(args: string[], { signal, onSeconds, cwd, trial }: RunOptions = {}): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.path, ['-hide_banner', '-nostdin', '-y', ...(onSeconds ? ['-progress', 'pipe:1', '-nostats'] : []), ...args], { windowsHide: true, signal, cwd });
      let output = '';
      child.stderr.on('data', (d) => { output = (output + d).slice(-20_000); });
      child.stdout.on('data', (d) => {
        const text = String(d);
        const time = /out_time_us=(\d+)/.exec(text)?.[1];
        if (time) onSeconds?.(Number(time) / 1e6, Number(/speed=\s*([\d.]+)x/.exec(text)?.[1] ?? 0));
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) return resolve(output);
        if (!signal?.aborted && !trial) log('error', `ffmpeg ${args.join(' ')}`, output.slice(-3000));
        reject(new FfmpegError(output, code));
      });
    });
  }

  /** Reads the header. FFmpeg always ends with an error here because no output is given. */
  async probe(file: string): Promise<MediaInfo> {
    const text = await new Promise<string>((resolve, reject) => {
      const child = spawn(this.path, ['-hide_banner', '-nostdin', '-i', file], { windowsHide: true });
      let out = '';
      child.stderr.on('data', (d) => { out += d; });
      child.on('error', reject);
      child.on('close', () => resolve(out));
    });
    return parseProbe(text);
  }
}

export function parseProbe(text: string): MediaInfo {
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  const video = /Video: (\w+)[^\n]*/.exec(text);
  const size = /[ ,](\d{2,5})x(\d{2,5})[ ,\n]/.exec(video?.[0] ?? '');
  return {
    seconds: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : 0,
    width: Number(size?.[1] ?? 0),
    height: Number(size?.[2] ?? 0),
    fps: Number(/([\d.]+) (?:fps|tbr)/.exec(video?.[0] ?? '')?.[1] ?? 0),
    videoCodec: video?.[1] ?? '',
    pixelFormat: /\b(yuvj?4\d\dp\w*|nv12|p010\w*|gbrp\w*)\b/.exec(video?.[0] ?? '')?.[1] ?? '',
    audioCodec: /Audio: (\w+)/.exec(text)?.[1] ?? null,
  };
}
