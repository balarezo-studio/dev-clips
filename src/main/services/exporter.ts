import { copyFileSync, existsSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGraph, COVER_SECONDS } from '@core/exportPlan';
import { safeFileName, uniqueName } from '@core/format';
import { lowerBitrate, planEncoding } from '@core/quality';
import { clipLength, holdLength } from '@core/timeline';
import type { ExportRequest, ExportResult, Progress } from '@shared/api';
import { UserError } from '../errors';
import { copyFileToClipboard } from './clipboard';
import type { EncoderList } from './encoders';
import type { Ffmpeg } from './ffmpeg';
import type { Library } from './library';
import { log } from './log';

const MAX_TRIES = 4;

export class Exporter {
  private running: AbortController | null = null;

  constructor(private readonly ffmpeg: Ffmpeg, private readonly encoders: EncoderList, private readonly library: Library, private readonly report: (p: Progress) => void) {}

  cancel(): void { this.running?.abort(); }

  /** Resolves to null when the person cancels. */
  async run(request: ExportRequest): Promise<ExportResult | null> {
    if (this.running) throw new UserError('Another export is still running.');
    const abort = (this.running = new AbortController());
    const work = mkdtempSync(join(tmpdir(), 'clip-export-'));
    try {
      return await this.export(request, work, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) return null;
      if ((error as NodeJS.ErrnoException).code === 'ENOSPC') throw new UserError('There is not enough free disk space.');
      throw error;
    } finally {
      this.running = null;
      rmSync(work, { recursive: true, force: true });
    }
  }

  private async export(request: ExportRequest, work: string, signal: AbortSignal): Promise<ExportResult> {
    const project = this.library.read(request.id);
    const dir = this.library.dir(request.id);
    const seconds = clipLength(project) + (request.notes ? holdLength(project) : 0) + (request.cover ? COVER_SECONDS : 0);
    const encoding = planEncoding(request.level, project.source, seconds);
    if (!encoding) throw new UserError('This clip is too long for that size. Choose a larger one or cut the clip.');
    const { width, height, fps } = encoding;
    const graph = buildGraph({ project, width, height, fps, sound: request.sound, withNotes: request.notes, withCover: request.cover });
    if (graph.overlays.length !== request.overlays.length) throw new Error('The pictures do not match the project');

    writeFileSync(join(work, 'graph.txt'), graph.filter);
    request.overlays.forEach((png, i) => writeFileSync(join(work, `note-${i}.png`), Buffer.from(png)));
    const music = request.sound.music ? this.library.musicPath(project) : null;
    const inputs = [
      '-i', join(dir, project.source.video),
      ...(request.sound.voice && project.source.mic ? ['-i', join(dir, project.source.mic)] : []),
      ...(music ? ['-stream_loop', '-1', '-i', music] : []),
      ...request.overlays.flatMap((_, i) => ['-i', join(work, `note-${i}.png`)]),
    ];
    const output = join(work, 'clip.mp4');

    let videoKbps = encoding.videoKbps;
    let encoders = await this.encoders.available();
    for (let attempt = 1; attempt <= MAX_TRIES; ) {
      const encoder = encoders[0];
      if (!encoder) throw new UserError('This computer could not create the video. Details are in the log.');
      const step = attempt === 1 ? 'Exporting' : 'Adjusting the size';
      this.report({ task: 'export', ratio: 0, secondsLeft: null, step });
      try {
        await this.ffmpeg.run([
          ...inputs,
          '-/filter_complex', join(work, 'graph.txt'), '-map', '[v]', ...(graph.hasSound ? ['-map', '[a]', '-c:a', 'aac', '-b:a', `${encoding.audioKbps}k`] : []),
          ...encoder.args(videoKbps, fps), '-g', String(fps * 2), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
          '-t', graph.seconds.toFixed(3), '-movflags', '+faststart', output,
        ], {
          signal,
          onSeconds: (done, speed) => this.report({ task: 'export', step, ratio: Math.min(1, done / graph.seconds), secondsLeft: speed > 0 ? Math.max(0, (graph.seconds - done) / speed) : null }),
        });
      } catch (error) {
        if (signal.aborted) throw error;
        log('warn', `${encoder.name} failed, trying the next encoder`);
        encoders = encoders.slice(1);
        continue;
      }
      const bytes = statSync(output).size;
      log('info', `Export ${request.level} ${encoder.name} ${width}x${height}@${fps} ${videoKbps}k -> ${bytes} bytes, try ${attempt}`);
      if (encoding.maxBytes === null || bytes < encoding.maxBytes) return this.deliver(project.name, output, bytes, graph.seconds, request, encoding);
      videoKbps = lowerBitrate(videoKbps, bytes, encoding.maxBytes);
      attempt += 1;
    }
    throw new UserError('This clip did not fit in that size. Choose a larger one or cut the clip.');
  }

  private async deliver(title: string, output: string, bytes: number, seconds: number, request: ExportRequest, encoding: NonNullable<ReturnType<typeof planEncoding>>): Promise<ExportResult> {
    const folder = this.library.folder;
    const name = `${uniqueName(safeFileName(title), (n) => existsSync(join(folder, `${n}.mp4`)))}.mp4`;
    const path = join(folder, name);
    moveFile(output, path);
    const copied = await copyFileToClipboard(path).then(() => true, (error) => { log('warn', 'The file could not be copied', error); return false; });
    return { path, name, bytes, seconds, level: request.level, encoding, copied };
  }
}

/** The temporary folder can be on another drive, where a rename is not possible. */
function moveFile(from: string, to: string): void {
  try { renameSync(from, to); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    copyFileSync(from, to);
  }
}
