/** Maths between clip time (what the viewer sees) and source time (the recorded file). */
import type { Graphic, Note, Piece, Project } from './model';

export const EPSILON = 1e-4;

export const pieceLength = (p: Piece) => p.end - p.start;

/** Clip length without the time added by notes. */
export const clipLength = (project: Project) => project.pieces.reduce((sum, p) => sum + pieceLength(p), 0);

export const pieceIndexAtSource = (pieces: Piece[], time: number) =>
  pieces.findIndex((p) => time >= p.start - EPSILON && time < p.end - EPSILON);

export function notesInPiece(project: Project, piece: Piece): Note[] {
  return project.notes
    .filter((n) => n.time >= piece.start - EPSILON && n.time < piece.end - EPSILON)
    .sort((a, b) => a.time - b.time);
}

/** Notes whose moment is still in the clip, in clip order. */
export const visibleNotes = (project: Project) => project.pieces.flatMap((p) => notesInPiece(project, p));

export const holdLength = (project: Project) => visibleNotes(project).reduce((sum, n) => sum + n.hold, 0);

/** Time since the start of the finished video: clip time plus the notes already shown. */
export const playedTime = (project: Project, clipTime: number) =>
  visibleNotes(project).reduce((sum, n) => ((clipTimeOfSource(project, n.time) ?? Infinity) < clipTime - EPSILON ? sum + n.hold : sum), clipTime);

/** Graphics on the picture at a source moment, the first one drawn first. */
export const graphicsAt = (project: Project, source: number) => project.graphics.filter((g) => source >= g.start - EPSILON && source < g.end - EPSILON);

/** Clip times. `to` is not included. */
export interface Span { from: number; to: number }

/** Where a graphic is in the clip, or null when its whole stretch was deleted. It continues over a cut. */
export function spanOf(project: Project, { start, end }: Pick<Graphic, 'start' | 'end'>): Span | null {
  let before = 0, span = null as Span | null;
  for (const p of project.pieces) {
    const a = Math.max(p.start, start), b = Math.min(p.end, end);
    if (b - a > EPSILON) span = { from: span?.from ?? before + a - p.start, to: before + b - p.start };
    before += pieceLength(p);
  }
  return span;
}

/** The way back, on whole frames. */
export function sourceSpan(project: Project, { from, to }: Span): Pick<Graphic, 'start' | 'end'> {
  const half = 0.5 / project.source.fps;
  return { start: snapToFrame(project, locate(project, from).source), end: snapToFrame(project, locate(project, to - half).source + half) };
}

export const visibleGraphics = (project: Project) => project.graphics.flatMap((graphic) => {
  const span = spanOf(project, graphic);
  return span ? [{ graphic, ...span }] : [];
});

/** Rows for blocks that share a moment: each takes the first free one. */
export function lanes(spans: Span[]): number[] {
  const ends: number[] = [], out: number[] = [];
  for (const [i, { from, to }] of [...spans.entries()].sort(([, a], [, b]) => a.from - b.from)) {
    const free = ends.findIndex((end) => end <= from + EPSILON);
    out[i] = free < 0 ? ends.length : free;
    ends[out[i]!] = to;
  }
  return out;
}

/** Cuts, notes and the playhead sit on whole frames of the video. */
export const snapToFrame = (project: Project, source: number) => Math.round(source * project.source.fps) / project.source.fps;

export interface Position { index: number; source: number }

/** Clip time to a piece and a source time. Values outside the clip are clamped. */
export function locate(project: Project, clipTime: number): Position {
  let left = Math.max(0, clipTime);
  for (const [index, piece] of project.pieces.entries()) {
    const length = pieceLength(piece);
    if (left < length - EPSILON) return { index, source: piece.start + left };
    left -= length;
  }
  const index = project.pieces.length - 1;
  return { index, source: project.pieces[index]?.end ?? 0 };
}

export function clipTimeOf(project: Project, { index, source }: Position): number {
  const before = project.pieces.slice(0, index).reduce((sum, p) => sum + pieceLength(p), 0);
  const piece = project.pieces[index];
  return piece ? before + Math.min(pieceLength(piece), Math.max(0, source - piece.start)) : before;
}

/** Clip time of a source moment, or null when that moment was deleted. */
export function clipTimeOfSource(project: Project, source: number): number | null {
  const index = pieceIndexAtSource(project.pieces, source);
  return index < 0 ? null : clipTimeOf(project, { index, source });
}

/** Frame number in the clip, starting at 0. */
export const frameOf = (project: Project, clipTime: number) => Math.round(clipTime * project.source.fps);

/** Moves whole frames, crossing from one piece to the next. */
export function stepFrames(project: Project, clipTime: number, frames: number): number {
  const frame = 1 / project.source.fps;
  const target = (Math.round(clipTime / frame) + frames) * frame;
  return Math.min(Math.max(0, target), Math.max(0, clipLength(project) - frame));
}
