import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow } from 'electron';
import { safeFileName, uniqueName } from '@core/format';
import { reportHtml } from '@core/report';
import { clipTimeOfSource, visibleNotes } from '@core/timeline';
import { APP_NAME } from '@shared/app';
import { UserError } from '../errors';
import type { Library } from './library';

/** Writes "<clip> notes.pdf" beside the exported videos and returns its path. */
export async function exportNoteList(library: Library, id: string, images: ArrayBuffer[]): Promise<string> {
  const project = library.read(id);
  const notes = visibleNotes(project);
  if (!notes.length || notes.length !== images.length) throw new UserError('This clip has no notes to save.');
  const items = notes.map((note, i) => ({ note, seconds: clipTimeOfSource(project, note.time) ?? 0, image: `data:image/jpeg;base64,${Buffer.from(images[i]!).toString('base64')}` }));
  const work = mkdtempSync(join(tmpdir(), 'clip-notes-'));
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, spellcheck: false } });
  try {
    writeFileSync(join(work, 'notes.html'), reportHtml(project, items, `Made with ${APP_NAME} by Balarezo Studio`));
    await page.loadFile(join(work, 'notes.html'));
    const pdf = await page.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 } });
    const name = uniqueName(`${safeFileName(project.name)} notes`, (n) => existsSync(join(library.folder, `${n}.pdf`)));
    const path = join(library.folder, `${name}.pdf`);
    writeFileSync(path, pdf);
    return path;
  } finally {
    page.destroy();
    rmSync(work, { recursive: true, force: true });
  }
}
