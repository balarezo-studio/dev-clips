import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { clipboard, ClipboardItem } from 'electron';

const run = promisify(execFile);

/** Puts the file itself on the clipboard, as Explorer does with Ctrl+C. Electron cannot do this on its own. */
export async function copyFileToClipboard(path: string): Promise<void> {
  if (process.platform !== 'win32') {
    await clipboard.write([new ClipboardItem({ 'text/uri-list': pathToFileURL(path).href })]);
    return;
  }
  // The path goes in a variable, never inside the command, so no file name can change what runs.
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Sta', '-Command', '$ErrorActionPreference = "Stop"; Set-Clipboard -LiteralPath $env:CLIP_FILE'], {
    env: { ...process.env, CLIP_FILE: path }, windowsHide: true, timeout: 15_000,
  });
}

export const copyImageToClipboard = (png: ArrayBuffer) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
