import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, nativeTheme, screen, type Display, type Rectangle } from 'electron';
import { APP_NAME } from '@shared/app';
import type { Theme } from '@shared/api';
import { writeJson } from './services/settings';

const TITLE_BAR = 46;
const BAR = { width: 640, height: 150 };

const webPreferences = { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
  // The spell checker downloads dictionaries. This app never goes online by itself.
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

const SMALLEST = { width: 640, height: 480 };

/** The last size and place, moved inside a screen that is still there. */
function placeOf(file: string): { bounds: Partial<Rectangle>; maximized: boolean } {
  let saved: Rectangle & { maximized: boolean };
  try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    return { bounds: { width: Math.min(1480, width), height: Math.min(908, height) }, maximized: false };
  }
  const area = screen.getDisplayMatching(saved).workArea;
  const inside = (at: number, size: number, from: number, room: number) => Math.round(Math.max(from, Math.min(at, from + room - size)));
  const width = Math.min(Math.max(SMALLEST.width, saved.width), area.width), height = Math.min(Math.max(SMALLEST.height, saved.height), area.height);
  return { bounds: { width, height, x: inside(saved.x, width, area.x, area.width), y: inside(saved.y, height, area.y, area.height) }, maximized: saved.maximized };
}

/** `memory` is the file that keeps its size and place. */
export function createMainWindow(memory: string): BrowserWindow {
  const { bounds, maximized } = placeOf(memory);
  const window = new BrowserWindow({
    title: APP_NAME,
    ...bounds, minWidth: SMALLEST.width, minHeight: SMALLEST.height, useContentSize: false, show: false,
    // Native minimize, maximize and close: Snap Layouts and screen readers keep working.
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: symbols(), height: TITLE_BAR },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a2229' : '#f3e3df',
    ...(process.platform === 'win32' ? {} : { icon: join(import.meta.dirname, '../../build/icon.png') }),
    webPreferences,
  });
  window.once('ready-to-show', () => { if (maximized) window.maximize(); window.show(); });
  window.on('close', () => writeJson(memory, { ...window.getNormalBounds(), maximized: window.isMaximized() }));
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
