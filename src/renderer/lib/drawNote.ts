/** Draws a graphic or a note. The preview, the exported video and the copied image all use this one function. */
import { tagLabel, type Markup, type Note, type Point, type Project, type Rect, type Shape } from '@core/model';
import { infoLines } from '@core/report';

export const NOTE_COLOR = '#FF9F0A';
const INK = '#1c1c1e';
/** Sizes are for a picture 554 px tall, the size in the approved design. */
const REFERENCE = 554;

export type Drawing = Markup & Partial<Pick<Note, 'tag' | 'severity'>>;

export function drawNote(ctx: CanvasRenderingContext2D, note: Drawing, view: Rect, width: number, height: number): void {
  const at = (p: Point) => ({ x: ((p.x - view.x) / view.w) * width, y: ((p.y - view.y) / view.h) * height });
  const unit = (size: number) => ((height / view.h) * size) / REFERENCE;
  ctx.save();
  for (const shape of note.shapes) {
    const u = unit(shape.size);
    ctx.lineWidth = 5.4 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = NOTE_COLOR;
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 3 * u;
    ctx.beginPath();
    if (shape.kind === 'arrow') {
      const from = at(shape.from), to = at(shape.to);
      const angle = Math.atan2(to.y - from.y, to.x - from.x), head = Math.min(38 * u, Math.hypot(to.x - from.x, to.y - from.y) * 0.5);
      ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      for (const side of [-0.48, 0.48]) { ctx.moveTo(to.x - head * Math.cos(angle + side), to.y - head * Math.sin(angle + side)); ctx.lineTo(to.x, to.y); }
    } else if (shape.kind === 'ellipse') {
      const c = at(shape.center);
      ctx.ellipse(c.x, c.y, (shape.rx / view.w) * width, (shape.ry / view.h) * height, 0, 0, Math.PI * 2);
    } else {
      shape.points.forEach((p, i) => { const q = at(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    }
    ctx.stroke();
  }
  const tag = tagLabel({ tag: note.tag ?? null, severity: note.severity ?? 'medium' });
  const text = note.label.text.trim();
  if (text || tag) {
    const u = unit(note.label.size);
    ctx.font = `700 ${17 * u}px Inter, "Segoe UI", sans-serif`;
    const lines = wrap(ctx, tag ? (text ? `${tag}: ${text}` : tag) : text, 340 * u);
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 28 * u, h = lines.length * 22 * u + 14 * u;
    const corner = note.label.at ? at(note.label.at) : defaultCorner(note.shapes, at, w, h, u);
    // The label never leaves the picture on its own.
    const x = note.label.at ? corner.x : Math.min(Math.max(8 * u, corner.x), width - w - 8 * u);
    const y = note.label.at ? corner.y : Math.min(Math.max(8 * u, corner.y), height - h - 8 * u);
    ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 8 * u;
    ctx.fillStyle = NOTE_COLOR; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10 * u); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = INK; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x + 14 * u, y + (7 + 11 + i * 22) * u));
  }
  ctx.restore();
}

/** At the tail of the first arrow, on the side away from its head. */
function defaultCorner(shapes: Shape[], at: (p: Point) => Point, w: number, h: number, u: number): Point {
  const arrow = shapes.find((s) => s.kind === 'arrow');
  if (arrow) {
    const from = at(arrow.from), to = at(arrow.to);
    return { x: from.x - w / 2, y: to.y >= from.y ? from.y - h - 6 * u : from.y + 6 * u };
  }
  const ellipse = shapes.find((s) => s.kind === 'ellipse');
  if (ellipse) {
    const top = at({ x: ellipse.center.x, y: ellipse.center.y - ellipse.ry });
    return { x: top.x - w / 2, y: top.y - h - 10 * u };
  }
  return { x: 24 * u, y: 24 * u };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** Title card with the clip info. */
export async function coverPicture(project: Project, appName: string, width: number, height: number): Promise<ArrayBuffer> {
  await Promise.all([document.fonts.load('700 20px Inter'), document.fonts.load('500 20px Inter')]);
  return toPicture(width, height, (ctx) => {
    const u = Math.min(height / REFERENCE, width / 984);
    const back = ctx.createLinearGradient(0, 0, width, height);
    back.addColorStop(0, '#2b2030'); back.addColorStop(1, '#5a1618');
    ctx.fillStyle = back; ctx.fillRect(0, 0, width, height);
    const lines = infoLines(project), left = 70 * u;
    let y = height / 2 - (lines.length * 30 * u) / 2 - 20 * u;
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#d23a3a'; ctx.fillRect(left, y - 74 * u, 54 * u, 6 * u);
    ctx.fillStyle = '#f5f5f7'; ctx.font = `700 ${44 * u}px Inter, "Segoe UI", sans-serif`; ctx.fillText(project.name, left, y, width - 2 * left);
    y += 46 * u;
    for (const [name, value] of lines) {
      ctx.font = `500 ${18 * u}px Inter, "Segoe UI", sans-serif`;
      ctx.fillStyle = '#b4b2ba'; ctx.fillText(name, left, y); ctx.fillStyle = '#f5f5f7'; ctx.fillText(value, left + 130 * u, y, width - 2 * left - 130 * u);
      y += 30 * u;
    }
    ctx.fillStyle = '#b4b2ba'; ctx.font = `500 ${13 * u}px Inter, "Segoe UI", sans-serif`; ctx.fillText(`${appName} by Balarezo Studio`, left, height - 34 * u);
  });
}

export async function notePicture(drawings: Drawing[], view: Rect, width: number, height: number, video?: HTMLVideoElement, type?: 'image/png' | 'image/jpeg'): Promise<ArrayBuffer> {
  await document.fonts.load('700 20px Inter');
  return toPicture(width, height, (ctx) => {
    if (video) ctx.drawImage(video, view.x * video.videoWidth, view.y * video.videoHeight, view.w * video.videoWidth, view.h * video.videoHeight, 0, 0, width, height);
    for (const drawing of drawings) drawNote(ctx, drawing, view, width, height);
  }, type);
}

async function toPicture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, type: 'image/png' | 'image/jpeg' = 'image/png'): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
  if (!blob) throw new Error('The image could not be created.');
  return blob.arrayBuffer();
}
