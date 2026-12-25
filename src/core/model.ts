/** The project model. Pure data: no Electron, no DOM, no file system. */

/** Which part of the picture a piece shows. Centre is 0..1 of the source picture; zoom 1 is the full picture. */
export interface Framing { zoom: number; cx: number; cy: number }

export interface Point { x: number; y: number }

/** Shapes live in source-picture coordinates (0..1), so a note follows the picture when the framing changes. */
export type Shape =
  | { kind: 'arrow'; from: Point; to: Point; size: number }
  | { kind: 'ellipse'; center: Point; rx: number; ry: number; size: number }
  | { kind: 'pencil'; points: Point[]; size: number };

export type HoldSeconds = 1 | 2 | 4;

export interface Label { text: string; at: Point | null; size: number }

export const TAGS = [
  { id: 'bug', name: 'Bug' }, { id: 'animation', name: 'Animation' }, { id: 'art', name: 'Art' }, { id: 'design', name: 'Design' }, { id: 'audio', name: 'Audio' },
] as const;
export type TagId = (typeof TAGS)[number]['id'];
export type Severity = 'high' | 'medium' | 'low';

/** "Bug (high)", "Animation", or null without a tag. */
export function tagLabel({ tag, severity }: Pick<Note, 'tag' | 'severity'>): string | null {
  const name = TAGS.find((t) => t.id === tag)?.name;
  return name ? (tag === 'bug' ? `${name} (${severity})` : name) : null;
}

export interface Note {
  id: string;
  /** Moment in the source video, in seconds. */
  time: number;
  hold: HoldSeconds;
  shapes: Shape[];
  label: Label;
  tag: TagId | null;
  /** Shown for bugs only. */
  severity: Severity;
}

/** A stretch of the source video that stays in the clip. Pieces are always in source order. */
export interface Piece { id: string; start: number; end: number; framing: Framing }

export interface Source {
  video: string;
  /** Voice, on its own track and already aligned with the video. */
  mic: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasSound: boolean;
}

/** What a tester needs to repeat what the clip shows. */
export interface ClipInfo { project: string; build: string; author: string; computer: string }
export const EMPTY_INFO: ClipInfo = { project: '', build: '', author: '', computer: '' };

export interface Project {
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  info: ClipInfo;
  source: Source;
  pieces: Piece[];
  notes: Note[];
  /** Moments marked while recording, in seconds. */
  marks: number[];
}

export const FULL_PICTURE: Framing = { zoom: 1, cx: 0.5, cy: 0.5 };
export const MAX_ZOOM = 4;

export interface Rect { x: number; y: number; w: number; h: number }

export function clampFraming({ zoom, cx, cy }: Framing): Framing {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const half = 0.5 / z;
  const clamp = (v: number) => Math.min(1 - half, Math.max(half, v));
  return { zoom: z, cx: clamp(cx), cy: clamp(cy) };
}

/** The visible part of the picture, 0..1. */
export function framingRect(framing: Framing): Rect {
  const { zoom, cx, cy } = clampFraming(framing);
  const size = 1 / zoom;
  return { x: cx - size / 2, y: cy - size / 2, w: size, h: size };
}

export function createProject(init: { id: string; name: string; createdAt: string; source: Source; marks?: number[]; info?: Partial<ClipInfo> }): Project {
  return {
    version: 1,
    ...init,
    info: { ...EMPTY_INFO, ...init.info },
    pieces: [{ id: 'p1', start: 0, end: init.source.duration, framing: FULL_PICTURE }],
    notes: [],
    marks: (init.marks ?? []).filter((t) => t >= 0 && t <= init.source.duration),
  };
}

/** Files saved before a field existed get its default. */
export const upgrade = (saved: Project): Project => ({
  ...saved,
  info: { ...EMPTY_INFO, ...saved.info },
  notes: saved.notes.map((n) => ({ ...n, tag: n.tag ?? null, severity: n.severity ?? 'medium' })),
});
