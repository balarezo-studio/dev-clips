/**
 * Every edit is a pure function Project -> Project. An edit that does not apply returns the same object,
 * so the history can tell that nothing changed. A new feature is a new command here.
 */
import { clampFraming, FULL_PICTURE, type ClipInfo, type Framing, type Note, type Piece, type Point, type Project, type Shape } from './model';
import { locate, snapToFrame } from './timeline';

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
  const right: Piece = { ...piece, id: nextId('p', project.pieces), start: source };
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

export const showFullPicture = (id: string): Command => setFraming(id, FULL_PICTURE);

export const framingToAll = (id: string): Command => (project) => {
  const framing = project.pieces.find((p) => p.id === id)?.framing;
  return framing ? { ...project, pieces: project.pieces.map((p) => ({ ...p, framing })) } : project;
};

export const addNote = (id: string, time: number): Command => (project) => {
  if (project.notes.some((n) => n.id === id)) return project;
  const note: Note = { id, time, hold: 2, shapes: [], label: { text: '', at: null, size: 1 }, tag: null, severity: 'medium' };
  return { ...project, notes: [...project.notes, note].sort((a, b) => a.time - b.time) };
};

const mapNote = (project: Project, id: string, change: (n: Note) => Note): Project =>
  project.notes.some((n) => n.id === id)
    ? { ...project, notes: project.notes.map((n) => (n.id === id ? change(n) : n)) }
    : project;

export const addShape = (id: string, shape: Shape): Command => (project) =>
  mapNote(project, id, (n) => ({ ...n, shapes: [...n.shapes, shape] }));

/** `size` is 1/zoom of the framing in use, so the text looks the same size wherever it is written. */
export const setNoteText = (id: string, text: string, size: number): Command => (project) =>
  mapNote(project, id, (n) => ({ ...n, label: { ...n.label, text, size: n.label.text ? n.label.size : size } }));

export const moveLabel = (id: string, at: Point): Command => (project) =>
  mapNote(project, id, (n) => ({ ...n, label: { ...n.label, at } }));

export const setHold = (id: string, hold: Note['hold']): Command => (project) => mapNote(project, id, (n) => ({ ...n, hold }));

/** Choosing the same tag again removes it. */
export const setTag = (id: string, tag: Note['tag']): Command => (project) => mapNote(project, id, (n) => ({ ...n, tag: n.tag === tag ? null : tag }));

export const setSeverity = (id: string, severity: Note['severity']): Command => (project) => mapNote(project, id, (n) => ({ ...n, severity }));

export const setInfo = (change: Partial<ClipInfo>): Command => (project) => ({ ...project, info: { ...project.info, ...change } });

export const deleteNote = (id: string): Command => (project) =>
  project.notes.some((n) => n.id === id) ? { ...project, notes: project.notes.filter((n) => n.id !== id) } : project;

export const rename = (name: string): Command => (project) => {
  const clean = name.trim();
  return clean && clean !== project.name ? { ...project, name: clean } : project;
};

/** Runs several commands as one undo step. */
export const sequence = (...commands: Command[]): Command => (project) => commands.reduce((p, run) => run(p), project);
