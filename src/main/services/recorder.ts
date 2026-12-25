/** Owns one recording: files, shortcuts, marks and the recording bar. The main window captures, this class decides. */
import { open, type FileHandle } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { desktopCapturer, globalShortcut, screen, type DesktopCapturerSource, type Display } from 'electron';
import { clock, uniqueName } from '@core/format';
import type { BarState, CaptureSource, RecordingInfo, Settings, Shortcuts, Track } from '@shared/api';
import { UserError } from '../errors';
import type { Library } from './library';
import type { Ffmpeg } from './ffmpeg';
import { log } from './log';
import { ReplayBuffer } from './replay';

interface Hooks {
  settings: () => Settings;
  ownWindows: () => string[];
  command: (command: 'stop' | 'save' | 'mute' | 'unmute') => void;
  hideMain: () => void;
  showBar: (display: Display) => void;
  /** Also brings the main window back. */
  hideBar: () => void;
  barState: (state: BarState) => void;
}

/** One clip being written. `video` is a file, or the last seconds when this is a replay. */
interface Part { id: string; video: FileHandle | ReplayBuffer | null; mic: FileHandle | null; writing: Promise<void> }

interface Session { name: string; source: DesktopCapturerSource; computerSound: boolean; replay: Settings['replay']; parts: Map<number, Part>; marks: number[]; state: BarState | null }

/** Windows needs a moment to finish its minimize animation. */
const MINIMIZE_MS = 350;

export class Recorder {
  private session: Session | null = null;
  /** From the last list. Asking again while the list refreshes can come back empty. */
  private known = new Map<string, DesktopCapturerSource>();

  constructor(private readonly library: Library, private readonly ffmpeg: Ffmpeg, private readonly hooks: Hooks) {}

  get active(): boolean { return this.session?.state != null; }
  get state(): BarState | null { return this.session?.state ?? null; }

  async sources(): Promise<CaptureSource[]> {
    const own = this.hooks.ownWindows();
    const found = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 640, height: 400 } });
    if (found.length) this.known = new Map(found.map((s) => [s.id, s]));
    const displays = screen.getAllDisplays();
    const windows: CaptureSource[] = [], screens: CaptureSource[] = [];
    for (const s of found) {
      if (own.includes(s.id) || !s.name.trim()) continue;
      const thumbnail = s.thumbnail.isEmpty() ? '' : `data:image/jpeg;base64,${s.thumbnail.toJPEG(80).toString('base64')}`;
      if (s.id.startsWith('screen:')) {
        const index = Math.max(0, displays.findIndex((d) => String(d.id) === s.display_id));
        const display = displays[index]!;
        const size = `${Math.round(display.size.width * display.scaleFactor)} × ${Math.round(display.size.height * display.scaleFactor)}`;
        screens.push({ id: s.id, name: 'Full screen', kind: 'screen', detail: `Display ${index + 1}, ${size}`, thumbnail });
      } else windows.push({ id: s.id, name: s.name, kind: 'window', detail: 'Window', thumbnail });
    }
    // The first screen always shows in the first three.
    return [...windows.slice(0, 2), ...screens, ...windows.slice(2)];
  }

  async prepare(sourceId: string, computerSound: boolean, replay: Settings['replay']): Promise<void> {
    if (this.session) throw new UserError('A recording is already running.');
    const source = this.known.get(sourceId);
    if (!source) throw new UserError('That window is not open anymore. Choose another one.');
    const name = source.id.startsWith('screen:') ? 'Screen' : source.name;
    this.session = { name, source, computerSound, replay, parts: new Map(), marks: [], state: null };
    // Out of the way before the first frame.
    this.hooks.hideMain();
    await new Promise((resolve) => setTimeout(resolve, MINIMIZE_MS));
  }

  /** Answer for getDisplayMedia. */
  capture(): { source: DesktopCapturerSource; computerSound: boolean } | null { return this.session; }

  started(mic: boolean): void {
    const session = this.require();
    const display = screen.getAllDisplays().find((d) => String(d.id) === session.source.display_id) ?? screen.getPrimaryDisplay();
    session.state = { startedAt: Date.now(), mic: mic ? 'on' : 'none', level: 0, marks: 0, lastMark: null, stopping: false, replay: session.replay, saved: 0, shortcuts: this.registerShortcuts(mic) };
    this.hooks.showBar(display);
    log('info', `Recording ${session.name} started, ${session.replay ? `last ${session.replay} s` : 'everything'}, microphone ${mic ? 'on' : 'off'}`);
  }

  private registerShortcuts(mic: boolean): Partial<Shortcuts> {
    const { mark, mic: micKey, stop } = this.hooks.settings().shortcuts;
    const actions: [keyof Shortcuts, string, () => void][] = [['mark', mark, () => (this.state?.replay ? this.save() : this.mark())], ['stop', stop, () => this.stop()]];
    if (mic) actions.push(['mic', micKey, () => this.toggleMic()]);
    const working: Partial<Shortcuts> = {};
    for (const [name, key, action] of actions) {
      let ok = false;
      try { ok = globalShortcut.register(key, action); } catch (error) { log('warn', `Bad shortcut ${key}`, error); }
      if (ok) working[name] = key; else log('warn', `The shortcut ${key} is used by another program`);
    }
    return working;
  }

  private part(session: Session, number: number): Part {
    let part = session.parts.get(number);
    if (!part) session.parts.set(number, (part = { id: this.library.newFolder(), video: null, mic: null, writing: Promise.resolve() }));
    return part;
  }

  async chunk(number: number, track: Track, data: ArrayBuffer): Promise<void> {
    const session = this.require();
    const part = this.part(session, number);
    const dir = this.library.dir(part.id);
    part.writing = part.writing.then(async () => {
      if (track === 'mic') part.mic ??= await open(join(dir, 'raw-mic'), 'w');
      else part.video ??= session.replay ? new ReplayBuffer(this.ffmpeg, dir, session.replay) : await open(join(dir, 'raw-video'), 'w');
      await (track === 'mic' ? part.mic! : part.video!).write(Buffer.from(data));
    });
    try { await part.writing; } catch (error) {
      log('error', 'Cannot write the recording', error);
      this.stop();
      throw new UserError((error as NodeJS.ErrnoException).code === 'ENOSPC' ? 'Recording stopped: there is not enough free disk space.' : 'Recording stopped: the file could not be written.');
    }
  }

  level(value: number): void { this.update({ level: Math.min(1, Math.max(0, value)) }); }

  mark(): void {
    const session = this.session;
    if (!session?.state || session.state.stopping || session.replay) return;
    const seconds = (Date.now() - session.state.startedAt) / 1000;
    session.marks.push(seconds);
    log('info', `Marked at ${clock(seconds)}`);
    this.update({ marks: session.marks.length, lastMark: { number: session.marks.length, seconds } });
  }

  /** Replay only: keeps the last seconds and goes on. */
  save(): void {
    if (this.state?.replay && !this.state.stopping) this.hooks.command('save');
  }

  toggleMic(): void {
    const mic = this.state?.mic;
    if (!mic || mic === 'none') return;
    this.hooks.command(mic === 'on' ? 'mute' : 'unmute');
    this.update({ mic: mic === 'on' ? 'muted' : 'on', level: 0 });
  }

  stop(): void {
    if (!this.state || this.state.stopping) return;
    this.update({ stopping: true });
    this.hooks.command('stop');
  }

  /** Turns one part into a clip. The window calls it after sending the last chunk of that part. */
  async savePart(number: number, info: RecordingInfo): Promise<string> {
    const session = this.require();
    const part = session.parts.get(number);
    if (!part?.video) throw new UserError('Nothing was recorded yet.');
    session.parts.delete(number);
    if (session.replay) this.update({ saved: (this.state?.saved ?? 0) + 1 });
    await part.writing.catch(() => undefined);
    let { micOffset } = info;
    if (part.video instanceof ReplayBuffer) micOffset -= await part.video.save(join(this.library.dir(part.id), 'raw-video'));
    else await part.video.close();
    await part.mic?.close();
    const taken = new Set(this.library.list().map((c) => c.name));
    const name = uniqueName(session.name.slice(0, 70), (n) => taken.has(n));
    await this.library.finishRecording(part.id, { name, createdAt: new Date().toISOString(), marks: session.marks, info: { ...info, micOffset } });
    log('info', `Recording ${part.id} saved`);
    return part.id;
  }

  /** Ends the session and deletes what was not saved. */
  async end(): Promise<void> {
    const { session } = this;
    if (!session) return;
    this.session = null;
    globalShortcut.unregisterAll();
    this.hooks.hideBar();
    for (const part of session.parts.values()) {
      await part.writing.catch(() => undefined);
      if (part.video instanceof ReplayBuffer) await part.video.end(); else await part.video?.close();
      await part.mic?.close();
      rmSync(this.library.dir(part.id), { recursive: true, force: true });
    }
  }

  private update(change: Partial<BarState>): void {
    if (!this.session?.state) return;
    this.session.state = { ...this.session.state, ...change };
    this.hooks.barState(this.session.state);
  }

  private require(): Session {
    if (!this.session) throw new Error('There is no recording');
    return this.session;
  }
}
