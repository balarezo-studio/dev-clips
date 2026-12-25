/** The contract between the app and its windows. Main, preload and renderer all compile against this file. */
import type { ExportSound } from '@core/exportPlan';
import type { ClipInfo, Music, Project, Source } from '@core/model';
import type { Encoding, LevelId } from '@core/quality';

export type Theme = 'light' | 'dark' | 'auto';
export type Shortcuts = Record<'mark' | 'mic' | 'stop', string>;

export interface Settings {
  theme: Theme;
  shortcuts: Shortcuts;
  fps: 30 | 60;
  /** 0 records everything. 30 or 60 keeps only the last seconds, saved when a key is pressed. */
  replay: 0 | 30 | 60;
  computerSound: boolean;
  microphone: boolean;
  micDeviceId: string | null;
  level: LevelId;
  /** Which text of the terms the person accepted. The installer asks by itself. */
  acceptedTerms: string | null;
  /** The last clip info typed, offered in the next clip. */
  info: Pick<ClipInfo, 'project' | 'build' | 'author'>;
}

export interface CaptureSource { id: string; name: string; kind: 'window' | 'screen'; detail: string; thumbnail: string }
export interface ClipSummary { id: string; name: string; createdAt: string; seconds: number; thumbnail: string }
export interface OpenedClip { project: Project; media: { video: string; mic: string | null; strip: string[] } }
/** The clip has a new video file with one more video at the end, from `start`. */
export interface AddedVideo { source: Source; media: OpenedClip['media']; start: number }
export type Track = 'video' | 'mic';
export interface RecordingInfo { width: number; height: number; fps: number; micOffset: number; hasSound: boolean }
export interface BarState { startedAt: number; mic: 'none' | 'on' | 'muted'; level: number; marks: number; lastMark: { number: number; seconds: number } | null; shortcuts: Partial<Shortcuts>; stopping: boolean; replay: Settings['replay']; saved: number }
export interface ExportRequest { id: string; level: LevelId; sound: ExportSound; /** Graphics and notes. */ notes: boolean; cover: boolean; overlays: ArrayBuffer[] }
export interface ExportResult { path: string; name: string; bytes: number; seconds: number; level: LevelId; encoding: Encoding; copied: boolean }
export interface Progress { task: 'export' | 'import'; ratio: number; secondsLeft: number | null; step: string }
export interface AppInfo { name: string; version: string; platform: string; clipsFolder: string; portable: boolean; canUpdate: boolean }
export type UpdateCommand = 'check' | 'install' | 'apply' | 'resume';
export type UpdateEvent = { event: string; [key: string]: unknown };

/** Channel name -> function signature. */
export interface Requests {
  'app:info': () => AppInfo;
  'app:quit': () => void;
  'app:downloads': () => void;
  'updates:run': (command: UpdateCommand, restart: boolean) => UpdateEvent;
  'updates:stop': () => void;
  'settings:get': () => Settings;
  'settings:set': (change: Partial<Settings>) => Settings;
  'capture:sources': () => CaptureSource[];
  'recording:prepare': (options: { sourceId: string; computerSound: boolean; replay: Settings['replay'] }) => void;
  'recording:started': (options: { mic: boolean }) => void;
  /** A recording has one part. A replay starts a new part after every save. */
  'recording:chunk': (part: number, track: Track, data: ArrayBuffer) => void;
  'recording:save': (part: number, info: RecordingInfo) => string;
  /** Removes the bar and the shortcuts. Parts that were not saved are deleted after their last chunk. */
  'recording:end': () => void;
  'recording:stop': () => void;
  'bar:state': () => BarState | null;
  'bar:mark': () => void;
  'bar:save': () => void;
  'bar:mic': () => void;
  'bar:hover': (over: boolean) => void;
  'clips:list': () => ClipSummary[];
  'clips:open': (id: string) => OpenedClip;
  'clips:save': (project: Project) => void;
  'clips:rename': (id: string, name: string) => void;
  'clips:delete': (id: string) => void;
  'clips:import': () => string | null;
  /** Asks for a file, or takes the one that was dropped. Null when the person cancels. */
  'clips:append': (id: string, dropped: string | null) => AddedVideo | null;
  /** Asks for a file, or takes the one that was dropped. Null when the person cancels. */
  'music:import': (id: string, dropped: string | null) => Music | null;
  'export:start': (request: ExportRequest) => ExportResult | null;
  'export:cancel': () => void;
  'export:reveal': (path: string) => void;
  'image:copy': (png: ArrayBuffer) => void;
  'notes:export': (id: string, images: ArrayBuffer[]) => string;
  'open:clips': () => void;
  'open:logs': () => void;
}

/** Main -> renderer. */
export interface Events {
  'recording:command': 'stop' | 'save' | 'mute' | 'unmute';
  'bar:state': BarState;
  'progress': Progress;
  'clips:changed': null;
  'updates:progress': UpdateEvent;
}

/** Renderer -> main, no answer needed. */
export interface Signals { 'recording:level': number }

export type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export interface Bridge {
  call<K extends keyof Requests>(channel: K, ...args: Parameters<Requests[K]>): Promise<ReturnType<Requests[K]>>;
  on<K extends keyof Events>(channel: K, listener: (value: Events[K]) => void): () => void;
  signal<K extends keyof Signals>(channel: K, value: Signals[K]): void;
  /** Where a file dropped on the window is. Empty for anything that is not a file on disk. */
  pathOf(file: File): string;
}
