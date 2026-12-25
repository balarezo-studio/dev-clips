/** Maths between clip time (what the viewer sees) and source time (the recorded file). */
import type { Note, Piece, Project } from './model';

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
