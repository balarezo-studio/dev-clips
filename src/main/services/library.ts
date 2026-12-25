/** Clips on disk: one folder per clip with project.json, the video, the voice and the small pictures. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { createProject, upgrade, type ClipInfo, type Music, type Project, type Source } from '@core/model';
import { rename } from '@core/commands';
import { DEFAULT_VOLUME, isSongFile } from '@core/music';
import { clipLength } from '@core/timeline';
import type { AddedVideo, ClipSummary, OpenedClip, RecordingInfo } from '@shared/api';
import { UserError } from '../errors';
import type { EncoderList } from './encoders';
import type { Ffmpeg, MediaInfo } from './ffmpeg';
import { log } from './log';
import { writeJson } from './settings';

const ID = /^[a-z0-9-]{8,40}$/;
const MEDIA = /^(video(-\d{1,4})?\.(mp4|webm)|mic(-\d{1,4})?\.webm|music-\d{1,4}\.ogg|strip(-\d{1,4})?-\d{3}\.jpg)$/;
const PLAYABLE = { video: ['h264', 'vp8', 'vp9', 'av1'], audio: ['aac', 'mp3', 'opus', 'vorbis', 'flac'], pixels: ['yuv420p', 'yuvj420p'] };

/** A clip gets a new file every time a video is added: 1 for "video.mp4", 2 for "video-2.mp4". */
const roundOf = (file: string) => Number(/-(\d+)\./.exec(file)?.[1] ?? 1);
const named = (name: string, round: number) => (round > 1 ? `${name}-${round}` : name);

interface PendingRecording { name: string; createdAt: string; marks: number[]; info: RecordingInfo }

export class Library {
  private readonly root: string;

  constructor(readonly folder: string, private readonly ffmpeg: Ffmpeg, private readonly encoders: EncoderList, private readonly songs: string, private readonly info: () => Promise<Partial<ClipInfo>>) {
    this.root = join(folder, 'Library');
    mkdirSync(this.root, { recursive: true });
  }

  /** Every path starts here, so an id from a window can never point outside the library. */
  dir(id: string): string {
    if (!ID.test(id)) throw new Error(`Bad clip id: ${id}`);
    return join(this.root, id);
  }

  mediaPath(id: string, name: string): string | null {
    if (id === 'music') return isSongFile(name) ? join(this.songs, name) : null;
    return ID.test(id) && MEDIA.test(name) ? join(this.root, id, name) : null;
  }

  /** The name comes from a window, so it is checked like any other. */
  musicPath({ id, music }: Project): string | null {
    if (!music) return null;
    const path = this.mediaPath(music.own ? id : 'music', music.file);
    if (!path || !existsSync(path)) throw new UserError('The music of this clip could not be found. Choose it again.');
    return path;
  }

  /** Any file with sound, also a video. It is copied, so moving the original changes nothing. */
  async importMusic(id: string, file: string): Promise<Music> {
    const dir = this.dir(id);
    const media = await this.ffmpeg.probe(file);
    if (!media.audioCodec) throw new UserError('This file has no sound that can be used. Try MP3, WAV, OGG, FLAC or M4A.');
    const used = readdirSync(dir).map((f) => Number(/^music-(\d+)\.ogg$/.exec(f)?.[1] ?? 0));
    const name = `music-${Math.max(0, ...used) + 1}.ogg`;
    try {
      await this.ffmpeg.run(['-i', file, '-map', '0:a:0', '-map_metadata', '-1', '-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '160k', join(dir, name)]);
      const { seconds } = await this.ffmpeg.probe(join(dir, name));
      if (!seconds) throw new Error('Empty sound');
      return { file: name, own: true, title: basename(file, extname(file)).slice(0, 80), seconds, volume: DEFAULT_VOLUME };
    } catch (error) {
      rmSync(join(dir, name), { force: true });
      log('error', `Music import failed: ${file}`, error);
      throw new UserError('This audio could not be opened. Try another format, such as MP3 or WAV.');
    }
  }

  newFolder(): string {
    const id = `${new Date().toISOString().slice(0, 19).toLowerCase().replace(/[t:]/g, '-')}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
    mkdirSync(this.dir(id), { recursive: true });
    return id;
  }

  read(id: string): Project {
    try {
      const project = JSON.parse(readFileSync(join(this.dir(id), 'project.json'), 'utf8')) as Project;
      if (project.version !== 1) throw new UserError('This clip was made with a newer version of the app.');
      return upgrade(project);
    } catch (error) {
      if (error instanceof UserError) throw error;
      log('error', `Cannot read clip ${id}`, error);
      throw new UserError('This clip could not be opened. Its files may have been moved or deleted.');
    }
  }

  save(project: Project): void {
    const current = this.read(project.id);
    // The source never changes after recording, so a window cannot redirect it.
    writeJson(join(this.dir(project.id), 'project.json'), { ...project, source: current.source });
  }

  rename(id: string, name: string): void { this.save(rename(name)(this.read(id))); }

  list(): ClipSummary[] {
    return readdirSync(this.root)
      .filter((id) => ID.test(id) && existsSync(join(this.root, id, 'project.json')))
      .flatMap((id) => {
        try {
          const p = this.read(id);
          return [{ id, name: p.name, createdAt: p.createdAt, seconds: clipLength(p), thumbnail: `clip://${id}/strip-002.jpg` }];
        } catch { return []; }
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  open(id: string): OpenedClip {
    const project = this.read(id);
    const { video, mic } = project.source;
    // Files from before a video was added. One that is still in use stays until the next time.
    for (const file of readdirSync(this.dir(id))) {
      if (/^(video|mic)[-.]/.test(file) && file !== video && file !== mic) try { rmSync(join(this.dir(id), file), { force: true }); } catch { /* in use */ }
    }
    return { project, media: this.media(id, project.source) };
  }

  /** What a window needs to show the clip. */
  private media(id: string, { video, mic }: Source): OpenedClip['media'] {
    const url = (name: string) => `clip://${id}/${name}`;
    const pattern = new RegExp(`^${named('strip', roundOf(video))}-\\d{3}\\.jpg$`);
    const strip = readdirSync(this.dir(id)).filter((f) => pattern.test(f)).sort().map(url);
    return { video: url(video), mic: mic && url(mic), strip };
  }

  /** Raw recording files -> a clip that opens fast and can be searched frame by frame. */
  async finishRecording(id: string, pending: PendingRecording): Promise<void> {
    const dir = this.dir(id);
    writeJson(join(dir, 'recording.json'), pending);
    const raw = join(dir, 'raw-video');
    const media = await this.ffmpeg.probe(raw);
    if (!media.width) throw new UserError('Nothing was recorded. The window may have been closed or minimized.');
    const video = media.videoCodec === 'h264' ? 'video.mp4' : 'video.webm';
    await this.ffmpeg.run(['-i', raw, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', ...(video.endsWith('mp4') ? ['-movflags', '+faststart'] : []), join(dir, video)]);
    const rawMic = join(dir, 'raw-mic');
    let mic: string | null = null;
    if (existsSync(rawMic)) {
      const ms = Math.round(pending.info.micOffset * 1000);
      const align = ms >= 0 ? `adelay=${ms}:all=1` : `atrim=start=${-ms / 1000},asetpts=PTS-STARTPTS`;
      mic = await this.ffmpeg.run(['-i', rawMic, '-af', align, '-c:a', 'libopus', '-b:a', '96k', join(dir, 'mic.webm')])
        .then(() => 'mic.webm', (error) => { log('error', 'The voice track could not be saved', error); return null; });
    }
    const ready = await this.ffmpeg.probe(join(dir, video));
    await this.create(id, pending.name, pending.createdAt, pending.marks, {
      video, mic, duration: ready.seconds, width: ready.width, height: ready.height, fps: pending.info.fps, hasSound: ready.audioCodec !== null,
    });
    for (const file of ['raw-video', 'raw-mic', 'recording.json']) rmSync(join(dir, file), { force: true });
  }

  /** Recordings that were cut short by a crash or a power loss. */
  async recover(): Promise<number> {
    let count = 0;
    // A replay that never became a clip is only temporary data.
    for (const id of readdirSync(this.root)) if (ID.test(id) && existsSync(join(this.root, id, 'replay')) && !existsSync(join(this.root, id, 'raw-video'))) rmSync(this.dir(id), { recursive: true, force: true });
    for (const id of readdirSync(this.root).filter((d) => ID.test(d) && existsSync(join(this.root, d, 'raw-video')) && !existsSync(join(this.root, d, 'project.json')))) {
      const info: RecordingInfo = { width: 0, height: 0, fps: 60, micOffset: 0, hasSound: true };
      let pending: PendingRecording = { name: 'Recovered clip', createdAt: new Date().toISOString(), marks: [], info };
      try { pending = JSON.parse(readFileSync(join(this.dir(id), 'recording.json'), 'utf8')); } catch { /* it stopped before Stop was pressed */ }
      await this.finishRecording(id, pending).then(() => { count += 1; }, (error) => log('warn', `Could not recover ${id}`, error));
    }
    return count;
  }

  async import(file: string, onProgress: (ratio: number, secondsLeft: number | null) => void): Promise<string> {
    const media = await this.ffmpeg.probe(file);
    if (!media.width || !media.seconds) throw new UserError('This file is not a video that can be opened.');
    const id = this.newFolder();
    const target = join(this.dir(id), 'video.mp4');
    try {
      const copy = canPlay(media);
      const video = copy ? ['-c', 'copy'] : [...(await this.encoders.available())[0]!.args(20_000, media.fps), '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', '-b:a', '192k'];
      await this.ffmpeg.run(['-i', file, '-map', '0:v:0', '-map', '0:a:0?', ...video, '-movflags', '+faststart', target], {
        onSeconds: (done, speed) => onProgress(Math.min(1, done / media.seconds), speed > 0 ? (media.seconds - done) / speed : null),
      });
      const ready = await this.ffmpeg.probe(target);
      const name = basename(file, extname(file)).slice(0, 80);
      await this.create(id, name, new Date().toISOString(), [], {
        video: 'video.mp4', mic: null, duration: ready.seconds, width: ready.width, height: ready.height, fps: Math.min(60, Math.round(ready.fps) || 30), hasSound: ready.audioCodec !== null,
      });
      return id;
    } catch (error) {
      rmSync(this.dir(id), { recursive: true, force: true });
      if (error instanceof UserError) throw error;
      log('error', `Import failed: ${file}`, error);
      throw new UserError('This video could not be opened. Try another format, such as MP4.');
    }
  }

  /** Puts another video after the one of the clip, at its size and speed. What was there stays at the same moment. Returns where the new one begins. */
  async append(id: string, file: string, onProgress: (ratio: number, secondsLeft: number | null) => void): Promise<AddedVideo> {
    const dir = this.dir(id);
    const project = this.read(id);
    const { source } = project;
    const media = await this.ffmpeg.probe(file);
    if (!media.width || !media.seconds) throw new UserError('This file is not a video that can be opened.');
    const { fps } = source;
    const round = roundOf(source.video) + 1;
    const video = `${named('video', round)}.mp4`, mic = source.mic && `${named('mic', round)}.webm`;
    const width = source.width - (source.width % 2), height = source.height - (source.height % 2);
    const frames = Math.round(source.duration * fps), added = Math.max(1, Math.round(media.seconds * fps));
    const hasSound = source.hasSound || media.audioCodec !== null;
    const picture = (input: number, count: number, fit: string) => `[${input}:v:0]${fit}setsar=1,fps=${fps}:start_time=0,tpad=stop_mode=clone:stop=${count},trim=end_frame=${count},format=yuv420p[v${input}]`;
    const sound = (input: number, count: number, has: boolean) => `${has ? `[${input}:a:0]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${count / fps}` : 'anullsrc=r=48000:cl=stereo,aformat=sample_fmts=fltp'},atrim=end=${count / fps}[a${input}]`;
    const graph = [
      picture(0, frames, `scale=${width}:${height},`),
      picture(1, added, `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,`),
      ...(hasSound ? [sound(0, frames, source.hasSound), sound(1, added, media.audioCodec !== null), '[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]'] : ['[v0][v1]concat=n=2:v=1:a=0[v]']),
    ].join(';');
    const total = (frames + added) / fps;
    try {
      await this.ffmpeg.run(['-i', join(dir, source.video), '-i', file, '-filter_complex', graph, '-map', '[v]', ...(hasSound ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : []),
        ...(await this.encoders.available())[0]!.args(20_000, fps), '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart', join(dir, video)], {
        onSeconds: (done, speed) => onProgress(Math.min(1, done / total), speed > 0 ? Math.max(0, (total - done) / speed) : null),
      });
      if (mic) await this.ffmpeg.run(['-i', join(dir, source.mic!), '-af', `apad=whole_dur=${total}`, '-c:a', 'libopus', '-b:a', '96k', join(dir, mic)]);
      const ready = await this.ffmpeg.probe(join(dir, video));
      const next: Source = { video, mic, duration: ready.seconds, width: ready.width, height: ready.height, fps, hasSound };
      await this.drawStrip(id, next);
      writeJson(join(dir, 'project.json'), { ...this.read(id), source: next });
      return { source: next, media: this.media(id, next), start: frames / fps };
    } catch (error) {
      for (const name of [video, mic]) if (name) rmSync(join(dir, name), { force: true });
      log('error', `Could not add: ${file}`, error);
      throw new UserError('This video could not be added. Try another format, such as MP4.');
    }
  }

  private async drawStrip(id: string, source: Source): Promise<void> {
    const count = Math.min(60, Math.max(12, Math.ceil(source.duration)));
    // Long videos only read key frames: the strip does not need more.
    await this.ffmpeg.run([...(source.duration > 120 ? ['-skip_frame', 'nokey'] : []), '-i', join(this.dir(id), source.video),
      '-vf', `fps=${count / source.duration}:start_time=0:round=down,scale=640:-2`, '-frames:v', String(count), '-q:v', '4', join(this.dir(id), `${named('strip', roundOf(source.video))}-%03d.jpg`)]);
  }

  private async create(id: string, name: string, createdAt: string, marks: number[], source: Source): Promise<void> {
    await this.drawStrip(id, source);
    writeJson(join(this.dir(id), 'project.json'), createProject({ id, name, createdAt, source, marks, info: await this.info() }));
  }
}

const canPlay = (m: MediaInfo) => PLAYABLE.video.includes(m.videoCodec) && PLAYABLE.pixels.includes(m.pixelFormat) && (m.audioCodec === null || PLAYABLE.audio.includes(m.audioCodec));
