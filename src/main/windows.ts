import { join } from 'node:path';
import { BrowserWindow, nativeTheme, screen, type Display } from 'electron';
import { APP_NAME } from '@shared/app';
import type { Theme } from '@shared/api';

const TITLE_BAR = 46;
const BAR = { width: 640, height: 150 };

const webPreferences = { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
  // The spell checker downloads dictionaries. The windows never go online.
  spellcheck: false };

function load(window: BrowserWindow, page: 'index' | 'bar'): void {
  const dev = process.env['ELECTRON_RENDERER_URL'];
  if (dev) void window.loadURL(`${dev}/${page}.html`);
  else void window.loadFile(join(import.meta.dirname, `../renderer/${page}.html`));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
}

const symbols = () => (nativeTheme.shouldUseDarkColors ? '#B4B2BA' : '#55535A');

export function applyTheme(theme: Theme, window: BrowserWindow | null): void {
  nativeTheme.themeSource = theme === 'auto' ? 'system' : theme;
  refreshCaptionButtons(window);
}

export const refreshCaptionButtons = (window: BrowserWindow | null) => window?.setTitleBarOverlay?.({ color: '#00000000', symbolColor: symbols(), height: TITLE_BAR });

export function createMainWindow(): BrowserWindow {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const window = new BrowserWindow({
    title: APP_NAME,
    width: Math.min(1480, area.width), height: Math.min(908, area.height), minWidth: 960, minHeight: 600, useContentSize: false, show: false,
    // Native minimize, maximize and close: Snap Layouts and screen readers keep working.
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: symbols(), height: TITLE_BAR },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a2229' : '#f3e3df',
    ...(process.platform === 'win32' ? {} : { icon: join(import.meta.dirname, '../../build/icon.png') }),
    webPreferences,
  });
  window.once('ready-to-show', () => window.show());
  load(window, 'index');
  return window;
}

export function createBarWindow(display: Display): BrowserWindow {
  const { x, y, width } = display.workArea;
  const window = new BrowserWindow({
    ...BAR, x: Math.round(x + (width - BAR.width) / 2), y: y + 12, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
    // The game keeps the keyboard when a button here is pressed.
    focusable: false, title: `${APP_NAME} recording`, webPreferences,
  });
  // Leaves the bar out of the recorded video.
  window.setContentProtection(true);
  window.setAlwaysOnTop(true, 'screen-saver');
  window.setIgnoreMouseEvents(true, { forward: true });
  window.once('ready-to-show', () => window.showInactive());
  load(window, 'bar');
  return window;
}
