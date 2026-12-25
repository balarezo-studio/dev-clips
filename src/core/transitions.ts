/**
 * What happens between two pieces. A transition never changes the length of the clip and never shows a deleted part:
 * Fade and Slide keep the last picture of the piece before, and take it away over the start of the next one.
 */
import type { Project, TransitionKind } from './model';
import { EPSILON, notesInPiece, pieceLength } from './timeline';

export const TRANSITIONS: { kind: TransitionKind; name: string; detail: string }[] = [
  { kind: 'fade', name: 'Fade', detail: 'One picture turns into the next' },
  { kind: 'black', name: 'Fade to black', detail: 'Goes dark, then the next part begins' },
  { kind: 'slide', name: 'Slide', detail: 'The old picture moves away' },
];
export const LENGTHS = [{ seconds: 0.4, name: 'Short' }, { seconds: 0.8, name: 'Normal' }, { seconds: 1.5, name: 'Long' }];
export const DEFAULT_SECONDS = 0.8;

/** Shorter than this nobody sees it. */
const SHORTEST = 0.1;

export interface PlacedTransition {
  kind: TransitionKind;
  /** The piece it leads into. */
  index: number;
  /** Clip time of the cut. */
  cut: number;
  /** Seconds it takes from the piece before and from the next one. */
  before: number;
  after: number;
}

/** Transitions as they are seen: they stop at a note, and use at most half of each piece. */
export function placeTransitions(project: Project): PlacedTransition[] {
  const { pieces } = project;
  const frame = 1 / project.source.fps;
  let cut = 0;
  return pieces.flatMap((piece, index) => {
    const at = cut;
    cut += pieceLength(piece);
    const previous = pieces[index - 1];
    if (!piece.into || !previous) return [];
    const { kind, seconds } = piece.into;
    const first = notesInPiece(project, piece)[0], last = notesInPiece(project, previous).at(-1);
    const wanted = kind === 'black' ? seconds / 2 : seconds;
    const after = Math.min(wanted, pieceLength(piece) / 2, first ? (first.time - piece.start) / piece.speed : Infinity);
    const before = kind === 'black' ? Math.min(wanted, pieceLength(previous) / 2, last ? (previous.end - last.time - frame) / previous.speed : Infinity) : 0;
    return before + after < SHORTEST - EPSILON ? [] : [{ kind, index, cut: at, before: Math.max(0, before), after: Math.max(0, after) }];
  });
}

/** The way a picture slides: slow, fast, slow. The export writes the same formula for FFmpeg. */
export const ease = (p: number) => p * p * (3 - 2 * p);

/** What to put over the picture at a clip time: the black, or the last picture of the piece before. */
export type Cover = { kind: 'black'; opacity: number } | { kind: 'fade' | 'slide'; progress: number };

export function coverAt(placed: PlacedTransition[], time: number): { transition: PlacedTransition; cover: Cover } | null {
  const transition = placed.find((t) => time >= t.cut - t.before && time < t.cut + t.after - EPSILON);
  if (!transition) return null;
  const { kind, cut, before, after } = transition;
  if (kind !== 'black') return { transition, cover: { kind, progress: Math.max(0, (time - cut) / after) } };
  return { transition, cover: { kind, opacity: time < cut - EPSILON ? (time - cut + before) / before : 1 - (time - cut) / after } };
}
