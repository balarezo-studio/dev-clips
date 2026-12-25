/** The note list as a page. It becomes a PDF, so every text is escaped and nothing loads from outside. */
import { preciseClock } from './format';
import { tagLabel, type Note, type Project } from './model';

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function infoLines(project: Project): [string, string][] {
  const { info, source, createdAt } = project;
  const lines: [string, string][] = [
    ['Project', info.project], ['Build', info.build], ['Recorded by', info.author], ['Date', new Date(createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })],
    ['Computer', info.computer], ['Resolution', `${source.width} × ${source.height}, ${source.fps} fps`],
  ];
  return lines.filter(([, value]) => value);
}

export interface ReportItem { note: Note; seconds: number; image: string }

export function reportHtml(project: Project, items: ReportItem[], footer: string): string {
  const rows = items.map(({ note, seconds, image }, i) => `<section><img src="${escape(image)}" alt=""><div><h2>${i + 1}. ${escape(tagLabel(note) ?? 'Note')}</h2><small>${preciseClock(seconds)}</small><p>${escape(note.label.text) || '<i>No text</i>'}</p></div></section>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escape(project.name)}</title><style>
body{font:13px/1.45 Inter,"Segoe UI",sans-serif;color:#1d1d1f;margin:0}h1{font-size:26px;margin:0 0 10px}h2{font-size:15px;margin:0}small,dt{color:#5f5d64}
header{border-bottom:3px solid #a82020;padding-bottom:14px;margin-bottom:18px}dl{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:3px 14px;margin:0}dd{margin:0}
section{display:grid;grid-template-columns:60% 1fr;gap:18px;margin-bottom:18px;break-inside:avoid}img{width:100%;border-radius:6px}p{margin:8px 0 0;font-size:15px}footer{color:#5f5d64;font-size:11px}</style>
<header><h1>${escape(project.name)}</h1><dl>${infoLines(project).map(([k, v]) => `<dt>${k}</dt><dd>${escape(v)}</dd>`).join('')}</dl></header>${rows}<footer>${escape(footer)}</footer></html>`;
}
