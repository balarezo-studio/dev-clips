import * as edit from '@core/commands';
import { clock } from '@core/format';
import { framingRect, MAX_ZOOM, TAGS, type HoldSeconds, type Severity } from '@core/model';
import { clipTimeOf, pieceLength, visibleNotes } from '@core/timeline';
import { Button, Segmented, Thumb } from '../../components/ui';
import { call } from '../../lib/bridge';
import { notePicture } from '../../lib/drawNote';
import { useStore } from '../../lib/store';
import type { App } from '../../state/app';
import type { EditorSession, Tool } from '../../state/editor';
import { cropStyle, stripAt } from './crop';

const seconds = (n: number) => `${n < 9.95 && n % 1 > 0.05 && n % 1 < 0.95 ? n.toFixed(1) : Math.round(n)} s`;

export function CutPanel({ session }: { session: EditorSession }) {
  const { pieceId } = useStore(session);
  const { project } = session;
  const selected = project.pieces.findIndex((p) => p.id === pieceId) + 1;
  return (
    <>
      <h2>Pieces</h2>
      <div className="pieces">{project.pieces.map((p, index) => {
        const start = clipTimeOf(project, { index, source: p.start });
        return <button key={p.id} type="button" className="piece-row" aria-pressed={p.id === pieceId} onClick={() => session.selectPiece(p.id)}><b>{index + 1}</b><span className="grow">{clock(start)} – {clock(start + pieceLength(p))}</span><span className="mono">{seconds(pieceLength(p))}</span></button>;
      })}</div>
      {project.pieces.length > 1 && <Button icon="trash" danger className="tall" disabled={!selected} onClick={() => session.deleteSelected()}>{selected ? `Delete piece ${selected}` : 'Select a piece to delete'}</Button>}
      <span className="grow" />
      <small>Click the video strip to cut, or press C to cut at the white line. Delete a piece and the rest closes up by itself.</small>
    </>
  );
}

export function FramePanel({ session }: { session: EditorSession }) {
  const { index, piece, source } = session.here();
  const { source: media, pieces } = session.project;
  const { zoom } = piece.framing;
  return (
    <>
      <h2>Piece {index + 1}</h2>
      <Thumb url={stripAt(session, source)} className="look" style={{ aspectRatio: `${media.width} / ${media.height}`, ...cropStyle(piece.framing) }} />
      <small className="tight">How this piece will look</small>
      <div className="row"><b className="grow">Zoom</b><span className="mono">{zoom.toFixed(1)}×</span></div>
      <input type="range" aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.1} value={zoom} style={{ '--fill': `${((zoom - 1) / (MAX_ZOOM - 1)) * 100}%` } as React.CSSProperties}
        onChange={(e) => session.apply(edit.setFraming(piece.id, { ...piece.framing, zoom: Number(e.target.value) }), `frame:${piece.id}`)} onPointerUp={session.endGesture} onBlur={session.endGesture} />
      <Button disabled={zoom === 1} onClick={() => session.apply(edit.showFullPicture(piece.id))}>Show full picture</Button>
      <Button disabled={pieces.length < 2} onClick={() => session.apply(edit.framingToAll(piece.id))}>Use on all pieces</Button>
      <span className="grow" /><small>Each piece keeps its own frame.</small>
    </>
  );
}

const TOOLS: { value: Tool; icon: Tool; name: string }[] = [{ value: 'arrow', icon: 'arrow', name: 'Arrow' }, { value: 'ellipse', icon: 'ellipse', name: 'Circle' }, { value: 'pencil', icon: 'pencil', name: 'Pencil' }, { value: 'text', icon: 'text', name: 'Place the text' }];

export function NotePanel({ session, app }: { session: EditorSession; app: App }) {
  const { tool } = useStore(session);
  const { progress } = useStore(app);
  const { project } = session;
  const note = session.noteHere();
  const number = note ? project.notes.findIndex((n) => n.id === note.id) + 1 : 0;
  const copy = () => app.attempt(async () => {
    const video = document.querySelector('video')!;
    const view = framingRect(session.here().piece.framing);
    await call('image:copy', await notePicture(note!, view, Math.round(view.w * project.source.width / 2) * 2, Math.round(view.h * project.source.height / 2) * 2, video));
  });
  return (
    <>
      <div className="row"><h2 className="grow">{note ? `Note ${number}` : 'New note'}</h2>{note && <Button icon="trash" danger aria-label="Delete note" title="Delete note (Del)" className="ghost" onClick={() => session.deleteSelected()} />}</div>
      <Segmented className="tools" label="Drawing tool" value={tool} options={TOOLS} onChange={(value) => session.set({ tool: value })} />
      <textarea id="note-text" placeholder="Write what you see here" aria-label="Note text" maxLength={200} value={note?.label.text ?? ''}
        onChange={(e) => session.editNote((id, size) => edit.setNoteText(id, e.target.value, size), 'text')} onBlur={session.endGesture} />
      <div className="tags" role="group" aria-label="Tag">{TAGS.map((t) => <button key={t.id} type="button" aria-pressed={note?.tag === t.id} onClick={() => session.editNote((id) => edit.setTag(id, t.id))}>{t.name}</button>)}</div>
      {note?.tag === 'bug' && <Segmented<Severity> className="severity" label="How serious is it" value={note.severity} options={[{ value: 'high', text: 'High' }, { value: 'medium', text: 'Medium' }, { value: 'low', text: 'Low' }]} onChange={(severity) => session.editNote((id) => edit.setSeverity(id, severity))} />}
      <b>Hold the picture for</b>
      <Segmented<HoldSeconds> className="holds" label="Hold the picture for" value={note?.hold ?? 2} options={[{ value: 1, text: '1 s' }, { value: 2, text: '2 s' }, { value: 4, text: '4 s' }]} onChange={(hold) => session.editNote((id) => edit.setHold(id, hold))} />
      <div className="row pair">
        <Button disabled={!note} onClick={() => void copy()}>Copy as image</Button>
        <Button title="A PDF with every note and its picture" disabled={!visibleNotes(project).length || progress !== null} onClick={() => void app.noteList()}>{progress ? 'Saving…' : 'Save note list'}</Button>
      </div>
      <span className="grow" />
      <small>{note ? 'The note is attached to the picture. If you change the frame of this piece, the note moves and scales with it.' : 'Draw on the picture or write a text. The video stops here for a moment so people can read it.'}</small>
    </>
  );
}
