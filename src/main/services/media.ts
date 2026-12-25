/** clip://<id>/<file>: the only way a window can read a video or a song (clip://music/<file>). Answers ranges, which seeking needs. */
import { createReadStream, statSync } from 'node:fs';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import type { Library } from './library';

const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg' };

/** Must run before the app is ready. */
export const registerScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: 'clip', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);

export function serveMedia(library: Library): void {
  protocol.handle('clip', (request) => {
    const url = new URL(request.url);
    const path = library.mediaPath(url.hostname, url.pathname.slice(1));
    let size: number;
    try { if (!path) throw new Error(); size = statSync(path).size; } catch { return new Response(null, { status: 404 }); }
    const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') ?? '');
    const start = range?.[1] ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, {
      status: range ? 206 : 200,
      headers: {
        'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
      },
    });
  });
}
