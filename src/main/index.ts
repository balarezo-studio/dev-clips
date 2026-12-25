import { join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, nativeTheme, session, shell } from 'electron';
import { APP_ID, APP_NAME, APP_VERSION } from '@shared/app';
import type { Events } from '@shared/api';
import { onSignal, registerRequests } from './ipc';
import { copyImageToClipboard } from './services/clipboard';
import { describeComputer } from './services/computer';
import { EncoderList } from './services/encoders';
import { Exporter } from './services/exporter';
import { Ffmpeg } from './services/ffmpeg';
import { Library } from './services/library';
import { log, openLog } from './services/log';
import { registerScheme, serveMedia } from './services/media';
import { exportNoteList } from './services/noteList';
import { Recorder } from './services/recorder';
import { SettingsStore } from './services/settings';
import { Updates } from './services/updates';
import { applyTheme, createBarWindow, createMainWindow, refreshCaptionButtons } from './windows';

const testFolder = process.env['CLIP_TEST'];
if (testFolder) app.setPath('userData', join(testFolder, 'user'));
else app.setPath('userData', join(app.getPath('appData'), APP_ID));

registerScheme();
// Looking for updates is the work of another program, and only when the person asks. With no names to resolve, no part of Chromium can go online either.
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.setAppUserModelId(APP_ID);

const ffmpegPath = () => {
  const file = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return app.isPackaged ? join(process.resourcesPath, 'ffmpeg', file) : join(app.getAppPath(), 'vendor', process.platform, file);
};

const songsFolder = () => join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'music');

function start(): void {
  openLog(join(app.getPath('userData'), 'logs'));
  log('info', `${APP_NAME} ${APP_VERSION}, ${process.platform} ${process.getSystemVersion()}`);
  process.on('uncaughtException', (error) => log('error', 'Uncaught', error));
  process.on('unhandledRejection', (error) => log('error', 'Unhandled', error));
  Menu.setApplicationMenu(null);

  const settings = new SettingsStore(join(app.getPath('userData'), 'settings.json'));
  const ffmpeg = new Ffmpeg(ffmpegPath());
  const encoders = new EncoderList(ffmpeg, process.platform);
  const library = new Library(join(testFolder ?? app.getPath('videos'), APP_NAME), ffmpeg, encoders, songsFolder(), async () => ({ ...settings.get().info, computer: await describeComputer() }));

  let main: BrowserWindow | null = null;
  let bar: BrowserWindow | null = null;
  /** Tests cannot answer a file dialog. */
  const askVideo = async (title: string) => (testFolder && process.env['CLIP_TEST_IMPORT'])
    || (await dialog.showOpenDialog(main!, { title, properties: ['openFile'], filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'wmv'] }] })).filePaths[0];
  const send = <K extends keyof Events>(window: BrowserWindow | null, channel: K, value: Events[K]) => {
    if (window && !window.isDestroyed()) window.webContents.send(channel, value);
  };

  const updates = new Updates((event) => send(main, 'updates:progress', event));
  const exporter = new Exporter(ffmpeg, encoders, library, (p) => {
    send(main, 'progress', p);
    main?.setProgressBar(p.ratio);
  });
  const recorder = new Recorder(library, ffmpeg, {
    settings: settings.get,
    ownWindows: () => [main, bar].filter((w) => w !== null).map((w) => w.getMediaSourceId()),
    command: (command) => send(main, 'recording:command', command),
    // Minimized, not hidden: the taskbar button stays as a second way back when a game covers the bar.
    hideMain: () => main?.minimize(),
    showBar: (display) => { bar = createBarWindow(display); },
    hideBar: () => { bar?.destroy(); bar = null; main?.restore(); main?.show(); main?.focus(); },
    barState: (state) => { send(bar, 'bar:state', state); send(main, 'bar:state', state); },
  });

  applyTheme(settings.get().theme, null);
  nativeTheme.on('updated', () => refreshCaptionButtons(main));
  serveMedia(library);

  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_, permission, allow) => allow(permission === 'media' || permission === 'display-capture'));
  session.defaultSession.setPermissionCheckHandler((_, permission) => permission === 'media');
  session.defaultSession.setDisplayMediaRequestHandler((request, answer) => {
    const wanted = recorder.capture();
    if (!wanted) return answer({});
    // "loopback" is what the speakers play. Electron offers it on Windows.
    answer({ video: wanted.source, ...(request.audioRequested && wanted.computerSound && process.platform === 'win32' ? { audio: 'loopback' as const } : {}) });
  });

  registerRequests({
    'app:info': () => ({ name: APP_NAME, version: APP_VERSION, platform: process.platform, clipsFolder: library.folder, portable: updates.portable, canUpdate: updates.available }),
    'app:quit': () => { main?.close(); },
    'app:downloads': () => { void shell.openExternal('https://github.com/balarezo-studio/dev-clips/releases/latest'); },
    'updates:run': (command, restart) => updates.run(command, restart),
    'updates:stop': () => updates.stop(),
    'settings:get': () => settings.get(),
    'settings:set': (change) => {
      const value = settings.set(change);
      if (change.theme) applyTheme(change.theme, main);
      return value;
    },
    'capture:sources': () => recorder.sources(),
    'recording:prepare': ({ sourceId, computerSound, replay }) => recorder.prepare(sourceId, computerSound, replay),
    'recording:started': ({ mic }) => recorder.started(mic),
    'recording:chunk': (part, track, data) => recorder.chunk(part, track, data),
    'recording:save': (part, info) => recorder.savePart(part, info),
    'recording:end': () => recorder.end(),
    'recording:stop': () => recorder.stop(),
    'bar:state': () => recorder.state,
    'bar:mark': () => recorder.mark(),
    'bar:save': () => recorder.save(),
    'bar:mic': () => recorder.toggleMic(),
    'bar:hover': (over) => { bar?.setIgnoreMouseEvents(!over, { forward: true }); },
    'clips:list': () => library.list(),
    'clips:open': (id) => library.open(id),
    'clips:save': (project) => library.save(project),
    'clips:rename': (id, name) => library.rename(id, name),
    'clips:delete': (id) => shell.trashItem(library.dir(id)),
    'clips:import': async () => {
      const file = await askVideo('Open a video');
      if (!file) return null;
      return library.import(file, (ratio, secondsLeft) => send(main, 'progress', { task: 'import', ratio, secondsLeft, step: 'Opening the video' }));
    },
    'clips:append': async (id, dropped) => {
      const file = dropped ?? (await askVideo('Add another video'));
      return file ? library.append(id, file, (ratio, secondsLeft) => send(main, 'progress', { task: 'import', ratio, secondsLeft, step: 'Adding the video' })) : null;
    },
    'music:import': async (id, dropped) => {
      const testFile = testFolder && process.env['CLIP_TEST_MUSIC'];
      const file = dropped ?? (testFile || (await dialog.showOpenDialog(main!, { title: 'Import audio', properties: ['openFile'], filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'wma'] }, { name: 'Sound of a video', extensions: ['mp4', 'mov', 'mkv', 'webm'] }] })).filePaths[0]);
      return file ? library.importMusic(id, file) : null;
    },
    'export:start': async (request) => { try { return await exporter.run(request); } finally { main?.setProgressBar(-1); } },
    'export:cancel': () => exporter.cancel(),
    'export:reveal': (path) => { if (path.startsWith(library.folder)) shell.showItemInFolder(path); },
    'image:copy': (png) => copyImageToClipboard(png),
    'notes:export': (id, images) => exportNoteList(library, id, images),
    'open:clips': () => { void shell.openPath(library.folder); },
    'open:logs': () => { void shell.openPath(join(app.getPath('userData'), 'logs')); },
  }, () => [main, bar].filter((w) => w !== null && !w.isDestroyed()) as BrowserWindow[]);
  onSignal('recording:level', (value) => recorder.level(value));

  main = createMainWindow(join(app.getPath('userData'), 'window.json'));
  main.on('close', (event) => {
    // Closing while recording saves the recording first.
    if (recorder.active) { event.preventDefault(); recorder.stop(); }
  });
  main.on('closed', () => { exporter.cancel(); app.quit(); });
  app.on('second-instance', () => { if (main?.isMinimized()) main.restore(); main?.focus(); });

  void library.recover().then((count) => { if (count) { log('info', `Recovered ${count} recordings`); send(main, 'clips:changed', null); } });
}

if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(start);
