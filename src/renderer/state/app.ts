/** What the whole app knows: the current view, settings, clips, progress and the last problem. */
import type { ExportSound } from '@core/exportPlan';
import type { LevelId } from '@core/quality';
import type { AppInfo, BarState, CaptureSource, ClipSummary, ExportResult, Progress, Settings } from '@shared/api';
import { call, messageOf, on } from '../lib/bridge';
import { record } from '../lib/capture';
import { Store } from '../lib/store';
import { connectUpdates } from '../lib/updates';
import { EditorSession } from './editor';

export type View = { name: 'home' } | { name: 'clips' } | { name: 'settings' } | { name: 'recording' } | { name: 'saving' } | { name: 'editor' } | { name: 'export' } | { name: 'done'; result: ExportResult };

interface AppState {
  view: View;
  info: AppInfo;
  settings: Settings;
  clips: ClipSummary[];
  editor: EditorSession | null;
  progress: Progress | null;
  recording: BarState | null;
  problem: string | null;
  notice: { text: string; path: string } | null;
}

export class App extends Store<AppState> {
  readonly updates = connectUpdates(this, this.get().info);

  static async load(): Promise<App> {
    const [info, settings, clips] = await Promise.all([call('app:info'), call('settings:get'), call('clips:list')]);
    const app = new App({ view: { name: 'home' }, info, settings, clips, editor: null, progress: null, recording: null, problem: null, notice: null });
    on('progress', (progress) => app.set({ progress }));
    on('bar:state', (recording) => app.set({ recording }));
    on('clips:changed', () => void app.refreshClips());
    return app;
  }

  /** Runs something that can fail and shows the reason. */
  async attempt(work: () => Promise<void>): Promise<void> {
    this.set({ problem: null, notice: null });
    try { await work(); } catch (error) { this.set({ problem: messageOf(error) }); }
  }

  go(name: 'home' | 'clips' | 'settings' | 'editor' | 'export'): void {
    if (name !== 'editor' && name !== 'export') this.leaveEditor();
    this.set({ view: { name }, problem: null, notice: null });
    void this.refreshClips();
  }

  private leaveEditor(): void {
    const { editor } = this.get();
    if (!editor) return;
    editor.player.pause();
    void this.attempt(() => editor.flush().then(() => this.refreshClips()));
    this.set({ editor: null });
  }

  /** Closes the app with everything saved. */
  quit = () => this.attempt(async () => { await this.get().editor?.flush(); await call('app:quit'); });

  refreshClips = async () => this.set({ clips: await call('clips:list') });

  change = (settings: Partial<Settings>) => this.attempt(async () => this.set({ settings: await call('settings:set', settings) }));

  start = (source: CaptureSource) => this.attempt(async () => {
    try {
      const id = await record(source, this.get().settings, () => this.set({ view: { name: 'recording' } }));
      if (id) await this.openClip(id); else this.set({ view: { name: 'home' } });
    } catch (error) { this.set({ view: { name: 'home' } }); throw error; } finally { this.set({ recording: null }); void this.refreshClips(); }
  });

  open = (id: string) => this.attempt(() => this.openClip(id));

  private async openClip(id: string): Promise<void> {
    this.leaveEditor();
    this.set({ editor: new EditorSession(await call('clips:open', id), (message) => this.set({ problem: message })), view: { name: 'editor' } });
  }

  importVideo = () => this.attempt(async () => {
    try {
      const id = await call('clips:import');
      if (id) await this.openClip(id);
    } finally { this.set({ progress: null }); }
  });

  remove = (id: string) => this.attempt(async () => { await call('clips:delete', id); await this.refreshClips(); });
  rename = (id: string, name: string) => this.attempt(async () => { await call('clips:rename', id, name); await this.refreshClips(); });

  /** Null asks for a file. */
  addMusic = (dropped: string | null) => this.attempt(async () => {
    this.set({ progress: { task: 'import', ratio: 0, secondsLeft: null, step: 'Opening the audio' } });
    try { await this.get().editor?.importMusic(dropped); } finally { this.set({ progress: null }); }
  });

  /** Null asks for a file. */
  addVideo = (dropped: string | null) => this.attempt(async () => {
    this.set({ progress: { task: 'import', ratio: 0, secondsLeft: null, step: 'Adding the video' } });
    try { await this.get().editor?.addVideo(dropped); } finally { this.set({ progress: null }); }
  });

  noteList = () => this.attempt(async () => {
    const { editor } = this.get();
    if (!editor) return;
    editor.player.pause();
    this.set({ progress: { task: 'export', ratio: 0, secondsLeft: null, step: 'Saving the note list' } });
    try {
      await editor.flush();
      const path = await call('notes:export', editor.project.id, await editor.noteImages());
      this.set({ notice: { text: 'The note list was saved as a PDF.', path } });
    } finally { this.set({ progress: null }); }
  });

  export = (level: LevelId, sound: ExportSound, notes: boolean, cover: boolean) => this.attempt(async () => {
    const { editor } = this.get();
    if (!editor) return;
    this.set({ progress: { task: 'export', ratio: 0, secondsLeft: null, step: 'Preparing' } });
    try {
      await editor.flush();
      const overlays = await editor.overlays(level, sound, notes, cover, this.get().info.name);
      const result = await call('export:start', { id: editor.project.id, level, sound, notes, cover, overlays });
      void this.change({ level });
      if (result) this.set({ view: { name: 'done', result } });
    } finally { this.set({ progress: null }); }
  });
}
