/**
 * Every edit is a pure function Project -> Project. An edit that does not apply returns the same object,
 * so the history can tell that nothing changed. A new feature is a new command here.
 */
import { clampFraming, FULL_PICTURE, MAX_HOLD, MIN_GRAPHIC, MIN_HOLD, type ClipInfo, type Framing, type Graphic, type Markup, type Music, type Note, type Piece, type Point, type Project, type Shape, type Transition } from './model';
import { clipLength, locate, snapToFrame, sourceSpan, type Span } from './timeline';

export type Command = (project: Project) => Project;

/** Two frames: shorter pieces cannot be selected or seen. */
export const minPieceLength = (project: Project) => 2 / project.source.fps;

export const nextId = (prefix: string, items: { id: string }[]) =>
  `${prefix}${Math.max(0, ...items.map((i) => Number(i.id.slice(prefix.length)) || 0)) + 1}`;

export const cutAt = (clipTime: number): Command => (project) => {
  const { index, source: exact } = locate(project, clipTime);
  const source = snapToFrame(project, exact);
  const piece = project.pieces[index];
  const min = minPieceLength(project);
  if (!piece || source - piece.start < min - 1e-6 || piece.end - source < min - 1e-6) return project;
  const right: Piece = { ...piece, id: nextId('p', project.pieces), start: source, into: null };
  return { ...project, pieces: project.pieces.toSpliced(index, 1, { ...piece, end: source }, right) };
};

/** The rest closes up by itself. The last piece cannot be deleted. */
export const deletePiece = (id: string): Command => (project) =>
  project.pieces.length < 2 || !project.pieces.some((p) => p.id === id)
    ? project
    : { ...project, pieces: project.pieces.filter((p) => p.id !== id) };

const mapPiece = (project: Project, id: string, change: (p: Piece) => Piece): Project =>
  project.pieces.some((p) => p.id === id)
    ? { ...project, pieces: project.pieces.map((p) => (p.id === id ? change(p) : p)) }
    : project;

export const setFraming = (id: string, framing: Framing): Command => (project) =>
  mapPiece(project, id, (p) => ({ ...p, framing: clampFraming(framing) }));

export const setMuted = (id: string, muted: boolean): Command => (project) => mapPiece(project, id, (p) => ({ ...p, muted }));

/** The rest of the clip moves: slow motion makes it longer. */
export const setSpeed = (id: string, speed: number): Command => (project) => mapPiece(project, id, (p) => (p.speed === speed ? p : { ...p, speed }));

/** Two pieces can be one again when nothing between them was deleted. */
export const canJoin = ({ pieces, source }: Project, id: string): boolean => {
  const index = pieces.findIndex((p) => p.id === id), piece = pieces[index], next = pieces[index + 1];
  return !!piece && !!next && Math.abs(next.start - piece.end) < 0.5 / source.fps;
};

/** Undoes the cut after a piece. Its zoom, sound and speed are used for both. */
export const joinNext = (id: string): Command => (project) => {
  if (!canJoin(project, id)) return project;
  const index = project.pieces.findIndex((p) => p.id === id);
  return { ...project, pieces: project.pieces.toSpliced(index, 2, { ...project.pieces[index]!, end: project.pieces[index + 1]!.end }) };
};

/** A stretch of the source that is not in the clip yet, such as a video that was just added. */
export const addPiece = (start: number, end: number): Command => (project) =>
  ({ ...project, pieces: [...project.pieces, { id: nextId('p', project.pieces), start, end, framing: FULL_PICTURE, muted: false, speed: 1, into: null }] });

/** Between a piece and the one before it. Null leaves a plain cut. */
export const setTransition = (id: string, into: Transition | null): Command => (project) =>
  project.pieces[0]?.id === id ? project : mapPiece(project, id, (p) => ({ ...p, into }));

export const transitionToAll = (into: Transition): Command => (project) => ({ ...project, pieces: project.pieces.map((p, i) => (i ? { ...p, into } : p)) });

export const showFullPicture = (id: string): Command => setFraming(id, FULL_PICTURE);

export const framingToAll = (id: string): Command => (project) => {
  const framing = project.pieces.find((p) => p.id === id)?.framing;
  return framing ? { ...project, pieces: project.pieces.map((p) => ({ ...p, framing })) } : project;
};

export const addNote = (id: string, time: number): Command => (project) => {
  if (project.notes.some((n) => n.id === id)) return project;
  const note: Note = { id, time, hold: MIN_HOLD, shapes: [], label: { text: '', at: null, size: 1 }, tag: null, severity: 'medium' };
  return { ...project, notes: [...project.notes, note].sort((a, b) => a.time - b.time) };
};

const mapNote = (project: Project, id: string, change: (n: Note) => Note): Project =>
  project.notes.some((n) => n.id === id)
    ? { ...project, notes: project.notes.map((n) => (n.id === id ? change(n) : n)) }
    : project;

const GRAPHIC_SECONDS = 3;

/** Clip times inside the clip, never shorter than a graphic can be. */
function fitSpan(project: Project, { from, to }: Span): Span {
  const length = clipLength(project), min = Math.min(MIN_GRAPHIC, length);
  const start = Math.min(Math.max(0, from), length - min);
  return { from: start, to: Math.min(length, Math.max(start + min, to)) };
}

/** Starts at a clip time and stays for a few seconds, or until the clip ends. */
export const addGraphic = (id: string, clipTime: number): Command => (project) => {
  if (project.graphics.some((g) => g.id === id)) return project;
  const graphic: Graphic = { id, ...sourceSpan(project, fitSpan(project, { from: clipTime, to: clipTime + GRAPHIC_SECONDS })), shapes: [], label: { text: '', at: null, size: 1 } };
  return { ...project, graphics: [...project.graphics, graphic] };
};

const mapGraphic = (project: Project, id: string, change: (g: Graphic) => Graphic): Project =>
  project.graphics.some((g) => g.id === id) ? { ...project, graphics: project.graphics.map((g) => (g.id === id ? change(g) : g)) } : project;

/** Moves or stretches a graphic, in clip times. */
export const setGraphicSpan = (id: string, span: Span): Command => (project) => {
  const next = sourceSpan(project, fitSpan(project, span));
  return project.graphics.some((g) => g.id === id && g.start === next.start && g.end === next.end) ? project : mapGraphic(project, id, (g) => ({ ...g, ...next }));
};

export const deleteGraphic = (id: string): Command => (project) =>
  project.graphics.some((g) => g.id === id) ? { ...project, graphics: project.graphics.filter((g) => g.id !== id) } : project;

/** Shapes and text work the same in a note and in a graphic. */
const mapMarkup = (project: Project, id: string, change: <T extends Markup>(m: T) => T): Project => mapGraphic(mapNote(project, id, change), id, change);

export const addShape = (id: string, shape: Shape): Command => (project) =>
  mapMarkup(project, id, (n) => ({ ...n, shapes: [...n.shapes, shape] }));

/** `size` is 1/zoom of the framing in use, so the text looks the same size wherever it is written. */
export const setText = (id: string, text: string, size: number): Command => (project) =>
  mapMarkup(project, id, (n) => ({ ...n, label: { ...n.label, text, size: n.label.text ? n.label.size : size } }));

export const moveLabel = (id: string, at: Point): Command => (project) =>
  mapMarkup(project, id, (n) => ({ ...n, label: { ...n.label, at } }));

export const setHold = (id: string, hold: number): Command => (project) =>
  mapNote(project, id, (n) => ({ ...n, hold: Math.min(MAX_HOLD, Math.max(MIN_HOLD, hold)) }));

/** Choosing the same tag again removes it. */
export const setTag = (id: string, tag: Note['tag']): Command => (project) => mapNote(project, id, (n) => ({ ...n, tag: n.tag === tag ? null : tag }));

export const setSeverity = (id: string, severity: Note['severity']): Command => (project) => mapNote(project, id, (n) => ({ ...n, severity }));

export const setInfo = (change: Partial<ClipInfo>): Command => (project) => ({ ...project, info: { ...project.info, ...change } });

export const setMusic = (music: Music | null): Command => (project) => ({ ...project, music });

export const setMusicVolume = (volume: number): Command => (project) =>
  project.music ? { ...project, music: { ...project.music, volume: Math.min(1, Math.max(0, volume)) } } : project;

export const deleteNote = (id: string): Command => (project) =>
  project.notes.some((n) => n.id === id) ? { ...project, notes: project.notes.filter((n) => n.id !== id) } : project;

export const rename = (name: string): Command => (project) => {
  const clean = name.trim();
  return clean && clean !== project.name ? { ...project, name: clean } : project;
};

/** Runs several commands as one undo step. */
export const sequence = (...commands: Command[]): Command => (project) => commands.reduce((p, run) => run(p), project);
