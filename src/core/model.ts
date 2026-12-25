/** The project model. Pure data: no Electron, no DOM, no file system. */

/** Which part of the picture a piece shows. Centre is 0..1 of the source picture; zoom 1 is the full picture. */
export interface Framing { zoom: number; cx: number; cy: number }

export interface Point { x: number; y: number }

/** Shapes live in source-picture coordinates (0..1), so a note follows the picture when the framing changes. */
export type Shape =
  | { kind: 'arrow'; from: Point; to: Point; size: number }
  | { kind: 'ellipse'; center: Point; rx: number; ry: number; size: number }
  | { kind: 'pencil'; points: Point[]; size: number };

/** A shorter pause goes by before anyone can read it. */
export const MIN_HOLD = 2, MAX_HOLD = 60;
/** Shorter graphics are only a flash. */
export const MIN_GRAPHIC = 0.5;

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

/** What is drawn on the picture: shapes and, if wanted, a text. */
export interface Markup { shapes: Shape[]; label: Label }

/** Drawn over the video while it plays. The end is not included. Both are moments in the source video. */
export interface Graphic extends Markup { id: string; start: number; end: number }

/** Stops the picture so people can read it. */
export interface Note extends Markup {
  id: string;
  /** Moment in the source video, in seconds. */
  time: number;
  /** Seconds the picture stays still, MIN_HOLD or more. */
  hold: number;
  tag: TagId | null;
  /** Shown for bugs only. */
  severity: Severity;
}

export type TransitionKind = 'fade' | 'black' | 'slide';
export interface Transition { kind: TransitionKind; seconds: number }

export const SPEEDS = [0.25, 0.5, 1, 2, 4];

/** A stretch of the source video that stays in the clip. Pieces are always in source order. */
export interface Piece {
  id: string; start: number; end: number; framing: Framing;
  /** Without the sound and the voice of the recording. The music goes on. */
  muted: boolean;
  /** 1 is as recorded, 0.5 is slow motion at half the speed. */
  speed: number;
  /** How the picture changes from the piece before. Not used by the first piece. */
  into: Transition | null;
}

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

/** One song for the whole clip. It starts with the clip, repeats if it is short, and goes on while a note holds the picture. */
export interface Music {
  /** In the folder of the clip when it is the person's own, or in the songs of the app. */
  file: string;
  own: boolean;
  title: string;
  seconds: number;
  /** 0..1 */
  volume: number;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  info: ClipInfo;
  source: Source;
  pieces: Piece[];
  graphics: Graphic[];
  notes: Note[];
  music: Music | null;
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
    pieces: [{ id: 'p1', start: 0, end: init.source.duration, framing: FULL_PICTURE, muted: false, speed: 1, into: null }],
    graphics: [],
    notes: [],
    music: null,
    marks: (init.marks ?? []).filter((t) => t >= 0 && t <= init.source.duration),
  };
}

/** Files saved before a field existed get its default. Pauses of 1 s, possible in 0.1, become the shortest one allowed now. */
export const upgrade = (saved: Project): Project => ({
  ...saved,
  info: { ...EMPTY_INFO, ...saved.info },
  pieces: saved.pieces.map((p) => ({ ...p, muted: p.muted ?? false, speed: p.speed ?? 1, into: p.into ?? null })),
  graphics: saved.graphics ?? [],
  music: saved.music ?? null,
  notes: saved.notes.map((n) => ({ ...n, hold: Math.max(MIN_HOLD, n.hold), tag: n.tag ?? null, severity: n.severity ?? 'medium' })),
});
