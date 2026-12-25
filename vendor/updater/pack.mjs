#!/usr/bin/env node
// Prepares what an app needs to update itself. No dependencies. How it is used: README.md
//   pack.mjs legal   --config update.config.json --out <folder>
//   pack.mjs state   --config update.config.json --version 1.2.0 --folder <the app, unpacked>
//   pack.mjs release --config update.config.json --folder <the same> --portable <file.exe> --notes <notes.md> --out <folder>
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const STATE = 'updater.json', PROGRAM = 'studio-updater.exe';
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** The terms and the privacy policy of one app, in each language it has. */
export function legalOf(id) {
  const own = readJson(join(HERE, 'legal', 'apps', `${id}.json`));
  const legal = { version: own.version };
  for (const lang of ['en', 'es'].filter((l) => own[l])) {
    const date = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(own.version));
    const fill = (name) => readFileSync(join(HERE, 'legal', `${name}.${lang}.md`), 'utf8')
      .replaceAll('{{app}}', own.app).replace('{{date}}', date).replace('{{license}}', () => own[lang].license).replace('{{own}}', () => own[lang][name]).trim();
    legal[lang] = { terms: fill('terms'), privacy: fill('privacy') };
  }
  return legal;
}

/** The bullets of the release notes: what the person reads before accepting. */
export const notesOf = (markdown) => markdown.split(/\r?\n/).filter((l) => /^\s*[-*] /.test(l))
  .map((l) => l.replace(/^\s*[-*] /, '').replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()).slice(0, 8);

/** Every file goes to the first part that names its folder. The part without folders takes the rest. */
export function partsOf(config, folder) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => relative(folder, join(e.parentPath, e.name)).replaceAll('\\', '/')).filter((p) => p !== STATE).sort();
  const taken = new Set();
  const parts = [...config.parts].sort((a, b) => Number(!a.match) - Number(!b.match)).map((part) => {
    const mine = files.filter((f) => !taken.has(f) && (!part.match || part.match.some((m) => (m.endsWith('/') ? f.startsWith(m) : f === m))));
    if (!mine.length) throw new Error(`The part "${part.id}" has no files`);
    mine.forEach((f) => taken.add(f));
    const list = mine.map((path) => ({ path, sha256: sha256(readFileSync(join(folder, path))) }));
    return { id: part.id, hash: sha256(list.map((f) => `${f.path} ${f.sha256}\n`).join('')), files: list };
  });
  const left = files.filter((f) => !taken.has(f));
  if (left.length) throw new Error(`No part has these files: ${left.slice(0, 5).join(', ')}`);
  return parts;
}

/** The same files give the same zip, byte by byte. */
export function zip(entries) {
  const body = [], index = [];
  let offset = 0;
  for (const { path, data } of entries) {
    const name = Buffer.from(path), packed = deflateRawSync(data, { level: 9 });
    const small = packed.length < data.length ? packed : data;
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(small === packed ? 8 : 0, 4);
    head.writeUInt16LE(0, 6); head.writeUInt16LE(0x21, 8); // 1 January 1980
    head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(name.length, 22);
    body.push(Buffer.from('PK\x03\x04', 'latin1'), head, name, small);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail.subarray(0, 14), name);
    offset += 30 + name.length + small.length;
  }
  const directory = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, directory, end]);
}

function main([command, ...rest]) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) o[rest[i].replace(/^--/, '')] = rest[i + 1];
  const config = readJson(o.config), legal = legalOf(config.id);
  const base = { format: 1, id: config.id, app: config.app };

  if (command === 'legal') {
    mkdirSync(o.out, { recursive: true });
    writeFileSync(join(o.out, 'legal.json'), JSON.stringify(legal, null, 1));
    // For the installer. NSIS reads UTF-8 with a mark, and Windows line ends.
    for (const lang of ['en', 'es'].filter((l) => legal[l])) {
      const plain = `${legal[lang].terms}\n\n\n${legal[lang].privacy}\n`.replace(/^#+ /gm, '');
      writeFileSync(join(o.out, `terms-${lang}.txt`), `\ufeff${plain.replace(/\n/g, '\r\n')}`);
    }
    return;
  }
  if (command === 'state') {
    if (!/^\d+\.\d+\.\d+$/.test(o.version)) throw new Error(`Bad version: ${o.version}`);
    copyFileSync(join(HERE, PROGRAM), join(o.folder, PROGRAM));
    writeFileSync(join(o.folder, STATE), JSON.stringify({ ...base, repo: config.repo, version: o.version, exe: config.exe, uninstallKey: config.uninstallKey ?? '', legal: legal.version, parts: partsOf(config, o.folder) }));
    return;
  }
  if (command === 'release') {
    const state = readJson(join(o.folder, STATE));
    // What is published has to be what people installed, or every update downloads a part that did not change.
    const listed = (parts) => new Map(parts.flatMap((p) => p.files.map((f) => [f.path, f.sha256])));
    const then = listed(state.parts), now = listed(partsOf(config, o.folder));
    const moved = [...new Set([...then.keys(), ...now.keys()])].filter((f) => then.get(f) !== now.get(f));
    if (moved.length) throw new Error(`The folder changed after "state": ${moved.slice(0, 5).join(', ')}`);
    mkdirSync(o.out, { recursive: true });
    const parts = state.parts.map((part) => {
      const data = zip(part.files.map((f) => ({ path: f.path, data: readFileSync(join(o.folder, f.path)) })));
      const asset = `part-${part.id}.zip`;
      writeFileSync(join(o.out, asset), data);
      return { ...part, asset, size: data.length, sha256: sha256(data) };
    });
    const portable = o.portable && readFileSync(o.portable);
    writeFileSync(join(o.out, 'update.json'), JSON.stringify({
      ...base, version: state.version, notes: notesOf(readFileSync(o.notes, 'utf8')), legal, parts,
      ...(portable && { portable: { asset: basename(o.portable), size: portable.length, sha256: sha256(portable) } }),
    }));
    for (const p of parts) console.log(`${p.asset}  ${(p.size / 1e6).toFixed(1)} MB  ${p.files.length} files`);
    return;
  }
  throw new Error('Use: legal, state or release');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
