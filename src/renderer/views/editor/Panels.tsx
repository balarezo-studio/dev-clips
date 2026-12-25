import { useEffect, useRef, useState } from 'react';
import * as edit from '@core/commands';
import { clock, preciseClock } from '@core/format';
import { framingRect, MAX_HOLD, MAX_ZOOM, MIN_GRAPHIC, MIN_HOLD, TAGS, type Severity } from '@core/model';
import { musicOf, SONGS, songFile } from '@core/music';
import { clipLength, clipTimeOf, graphicsAt, pieceLength, spanOf, visibleNotes } from '@core/timeline';
import { Button, Icon, Seconds, Segmented, Thumb } from '../../components/ui';
import { call } from '../../lib/bridge';
import { notePicture } from '../../lib/drawNote';
import { useStore } from '../../lib/store';
import type { App } from '../../state/app';
import type { EditorSession, Tool } from '../../state/editor';
import { cropStyle, stripAt } from './crop';
import { PieceActions } from './PieceActions';

const seconds = (n: number) => `${n < 9.95 && n % 1 > 0.05 && n % 1 < 0.95 ? n.toFixed(1) : Math.round(n)} s`;

/** The chosen piece is never left out of a long list. */
const showPiece = (row: HTMLElement | null) => row?.scrollIntoView({ block: 'nearest' });

export function CutPanel({ session, app }: { session: EditorSession; app: App }) {
  const { progress } = useStore(app);
  const { pieceId } = useStore(session);
  const { project } = session;
  // With a single piece there is nothing to choose.
  const piece = project.pieces.length === 1 ? project.pieces[0] : project.pieces.find((p) => p.id === pieceId);
  return (
    <>
      <h2>Pieces</h2>
      <small className="tight">Click the video strip to cut, or press C to cut at the white line. Delete a piece and the rest closes up by itself.</small>
      <div className="pieces">{project.pieces.map((p, index) => {
        const start = clipTimeOf(project, { index, source: p.start });
        return <button key={p.id} type="button" className="piece-row" aria-pressed={p.id === pieceId} ref={p.id === pieceId ? showPiece : null} onClick={() => session.selectPiece(p.id)}><b>{index + 1}</b><span className="grow">{clock(start)} – {clock(start + pieceLength(p))}</span>{p.speed !== 1 && <span className="mono muted">{p.speed}×</span>}{p.muted && <Icon name="silent" size={16} />}<span className="mono">{seconds(pieceLength(p))}</span></button>;
      })}</div>
      {piece ? <PieceActions session={session} piece={piece} /> : <small className="tight">Click a number above to change its speed or its sound, or to delete it.</small>}
      <Button icon="plus" title="It goes after the last piece" disabled={progress !== null} onClick={() => void app.addVideo(null)}>{progress ? `Adding… ${Math.round(progress.ratio * 100)}%` : 'Add another video'}</Button>
    </>
  );
}

export function FramePanel({ session }: { session: EditorSession }) {
  const { index, piece, source } = session.here();
  const { source: media, pieces } = session.project;
  const { zoom } = piece.framing;
  return (
    <>
      <h2>Zoom of piece {index + 1}</h2>
      <small className="tight">Drag the white box on the picture. Each piece keeps its own zoom.</small>
      <Thumb url={stripAt(session, source)} className="look" style={{ aspectRatio: `${media.width} / ${media.height}`, ...cropStyle(piece.framing) }} />
      <small className="tight">How this piece will look</small>
      <div className="row"><b className="grow">Zoom</b><span className="mono">{zoom.toFixed(1)}×</span></div>
      <input type="range" aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.1} value={zoom} style={{ '--fill': `${((zoom - 1) / (MAX_ZOOM - 1)) * 100}%` } as React.CSSProperties}
        onChange={(e) => session.apply(edit.setFraming(piece.id, { ...piece.framing, zoom: Number(e.target.value) }), `frame:${piece.id}`)} onPointerUp={session.endGesture} onBlur={session.endGesture} />
      <Button disabled={zoom === 1} onClick={() => session.apply(edit.showFullPicture(piece.id))}>Show full picture</Button>
      <Button disabled={pieces.length < 2} onClick={() => session.apply(edit.framingToAll(piece.id))}>Use this zoom on all pieces</Button>
    </>
  );
}

const TOOLS: { value: Tool; icon: Tool; text: string }[] = [{ value: 'arrow', icon: 'arrow', text: 'Arrow' }, { value: 'ellipse', icon: 'ellipse', text: 'Circle' }, { value: 'pencil', icon: 'pencil', text: 'Draw' }, { value: 'text', icon: 'text', text: 'Text' }];

const ToolPicker = ({ session }: { session: EditorSession }) => <Segmented className="tools" label="Drawing tool" value={useStore(session).tool} options={TOOLS} onChange={(tool) => session.set({ tool })} />;

export function GraphicPanel({ session }: { session: EditorSession }) {
  const { project } = session;
  const graphic = session.graphic();
  const span = graphic && spanOf(project, graphic);
  return (
    <>
      <div className="row"><h2 className="grow">{graphic ? 'Graphic' : 'New graphic'}</h2>{graphic && <Button icon="trash" danger title="Del" className="ghost" onClick={() => session.deleteSelected()}>Delete</Button>}</div>
      <small className="tight">{graphic ? 'Drag its block under the video strip to move it, or an end of the block to stretch it.' : 'Drag on the picture to draw, or write a text. It stays over the video while it plays.'}</small>
      <ToolPicker session={session} />
      <textarea id="markup-text" placeholder="Write a text" aria-label="Graphic text" maxLength={200} value={graphic?.label.text ?? ''}
        onChange={(e) => session.editGraphic((id, size) => edit.setText(id, e.target.value, size), 'text')} onBlur={session.endGesture} />
      {graphic && span && <>
        <div className="row"><b className="grow">On screen for</b><Seconds label="On screen for" value={span.to - span.from} min={MIN_GRAPHIC} max={clipLength(project) - span.from} onChange={(length) => session.apply(edit.setGraphicSpan(graphic.id, { from: span.from, to: span.from + length }))} /></div>
        <small className="tight mono">{preciseClock(span.from)} – {preciseClock(span.to)}</small></>}
      {graphic && <Button icon="plus" onClick={() => session.selectGraphic(null)}>Add another</Button>}
    </>
  );
}

export function NotePanel({ session, app }: { session: EditorSession; app: App }) {
  const { progress } = useStore(app);
  const { project } = session;
  const note = session.noteHere();
  const number = note ? project.notes.findIndex((n) => n.id === note.id) + 1 : 0;
  const copy = () => app.attempt(async () => {
    const video = document.querySelector('video')!;
    const view = framingRect(session.here().piece.framing);
    await call('image:copy', await notePicture([...graphicsAt(project, note!.time), note!], view, Math.round(view.w * project.source.width / 2) * 2, Math.round(view.h * project.source.height / 2) * 2, video));
  });
  return (
    <>
      <div className="row"><h2 className="grow">{note ? `Note ${number}` : 'New note'}</h2>{note && <Button icon="trash" danger title="Del" className="ghost" onClick={() => session.deleteSelected()}>Delete</Button>}</div>
      <small className="tight">{note ? 'The video stops on this frame, then goes on.' : 'Drag on the picture to draw, or write a text. The video stops on this frame so people can read it.'}</small>
      <ToolPicker session={session} />
      <textarea id="markup-text" placeholder="Write what you see here" aria-label="Note text" maxLength={200} value={note?.label.text ?? ''}
        onChange={(e) => session.editNote((id, size) => edit.setText(id, e.target.value, size), 'text')} onBlur={session.endGesture} />
      <div className="tags" role="group" aria-label="Tag">{TAGS.map((t) => <button key={t.id} type="button" aria-pressed={note?.tag === t.id} onClick={() => session.editNote((id) => edit.setTag(id, t.id))}>{t.name}</button>)}</div>
      {note?.tag === 'bug' && <Segmented<Severity> className="severity" label="How serious is it" value={note.severity} options={[{ value: 'high', text: 'High' }, { value: 'medium', text: 'Medium' }, { value: 'low', text: 'Low' }]} onChange={(severity) => session.editNote((id) => edit.setSeverity(id, severity))} />}
      <b>Stop the video for</b>
      <div className="row"><Segmented<number> className="holds" label="Stop the video for" value={note?.hold ?? MIN_HOLD} options={[2, 3, 5].map((value) => ({ value, text: `${value} s` }))} onChange={(hold) => session.editNote((id) => edit.setHold(id, hold))} />
        <Seconds label="Seconds" value={note?.hold ?? MIN_HOLD} min={MIN_HOLD} max={MAX_HOLD} onChange={(hold) => session.editNote((id) => edit.setHold(id, hold))} /></div>
      <div className="row pair">
        <Button disabled={!note} onClick={() => void copy()}>Copy as image</Button>
        <Button title="A PDF with every note and its picture" disabled={!visibleNotes(project).length || progress !== null} onClick={() => void app.noteList()}>{progress ? 'Saving…' : 'Save note list'}</Button>
      </div>
    </>
  );
}

export function MusicPanel({ session, app }: { session: EditorSession; app: App }) {
  const { progress } = useStore(app);
  const { playing } = useStore(session.player);
  const { music } = session.project;
  const sample = useRef<HTMLAudioElement>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const choose = (next: typeof music) => session.apply(edit.setMusic(next && { ...next, volume: music?.volume ?? next.volume }));
  const listen = (file: string) => {
    const audio = sample.current!;
    if (heard === file) { audio.pause(); setHeard(null); return; }
    session.player.pause();
    audio.src = `clip://music/${file}`;
    void audio.play().then(() => setHeard(file), () => setHeard(null));
  };
  // One thing sounds at a time.
  useEffect(() => { if (playing) { sample.current?.pause(); setHeard(null); } }, [playing]);
  const percent = Math.round((music?.volume ?? 0) * 100);
  return (
    <>
      <div className="row"><h2 className="grow">Music</h2>{music && <Button icon="trash" danger className="ghost" onClick={() => choose(null)}>Remove</Button>}</div>
      <small className="tight">Choose a song or use your own audio. It starts with the clip and fades out at the end.</small>
      <Button icon="folder" disabled={progress !== null} onClick={() => void app.addMusic(null)}>{progress ? 'Opening…' : 'Import audio'}</Button>
      <small className="tight">Or drop an audio file on this window.</small>
      {music && <><div className="row"><b className="grow">Music volume</b><span className="mono">{percent}%</span></div>
        <input type="range" aria-label="Music volume" min={0} max={100} value={percent} style={{ '--fill': `${percent}%` } as React.CSSProperties} onChange={(e) => session.apply(edit.setMusicVolume(Number(e.target.value) / 100), 'volume')} onPointerUp={session.endGesture} onBlur={session.endGesture} /></>}
      <div className="songs">
        {music?.own && <div className="song chosen"><span className="grow"><b>Your audio</b><small>{music.title} · {clock(music.seconds)}</small></span></div>}
        {SONGS.map((song) => {
          const file = songFile(song.id), chosen = !music?.own && music?.file === file;
          return (
            <div key={song.id} className={`song ${chosen ? 'chosen' : ''}`}>
              <Button icon={heard === file ? 'pause' : 'play'} aria-label={heard === file ? `Stop ${song.title}` : `Listen to ${song.title}`} onClick={() => listen(file)} />
              <button type="button" className="grow" aria-pressed={chosen} title={`Use ${song.title} by ${song.author}`} onClick={() => choose(musicOf(song))}><b>{song.style}</b><small>{song.title} · {clock(song.seconds)}</small></button>
            </div>);
        })}
      </div>
      <small>The songs are free for any video, also commercial ones (CC0).</small>
      <audio ref={sample} onEnded={() => setHeard(null)} />
    </>
  );
}
