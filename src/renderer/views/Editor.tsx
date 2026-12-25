import { useEffect, useState, type DragEvent } from 'react';
import { clock, plural, preciseClock } from '@core/format';
import { clipLength, frameOf, holdLength, sourceLength, visibleGraphics, visibleNotes } from '@core/timeline';
import { InfoDialog } from '../components/InfoDialog';
import { StatusBar } from '../components/Shell';
import { Button, Key, Segmented } from '../components/ui';
import { useStore } from '../lib/store';
import { pathOf } from '../lib/bridge';
import type { App } from '../state/app';
import type { EditorSession, Mode } from '../state/editor';
import { CutPanel, FramePanel, GraphicPanel, MusicPanel, NotePanel } from './editor/Panels';
import { Stage } from './editor/Stage';
import { Timeline } from './editor/Timeline';
import { TransitionPanel } from './editor/Transitions';

const MODES: { value: Mode; icon: Mode; text: string; shortcut: string; hint: string }[] = [
  { value: 'cut', icon: 'cut', text: 'Cut', shortcut: 'C', hint: 'Split the video and delete the parts you do not want' }, { value: 'frame', icon: 'frame', text: 'Zoom', shortcut: 'Z', hint: 'Choose which part of the picture is seen' },
  { value: 'graphic', icon: 'graphic', text: 'Graphics', shortcut: 'G', hint: 'Arrows, circles, drawings and texts over the video while it plays' }, { value: 'note', icon: 'note', text: 'Note', shortcut: 'N', hint: 'Stop the video on one frame and point something out' },
  { value: 'transition', icon: 'transition', text: 'Transitions', shortcut: 'T', hint: 'Change softly from one piece to the next' },
  { value: 'music', icon: 'music', text: 'Music', shortcut: 'M', hint: 'Add a song' },
];

const isVideo = (file: File) => file.type.startsWith('video/') || /\.(mkv|avi|wmv|mov|m4v)$/i.test(file.name);

export function Editor({ app, session }: { app: App; session: EditorSession }) {
  const { history, mode, pieceId, countFrom } = useStore(session);
  const player = useStore(session.player);
  const project = history.present;
  const extra = holdLength(project), notes = visibleNotes(project).length;
  const deleted = project.source.duration - project.pieces.reduce((sum, p) => sum + sourceLength(p), 0);
  const selected = project.pieces.findIndex((p) => p.id === pieceId) + 1;
  const [showInfo, setShowInfo] = useState(false);
  const frame = frameOf(project, player.time);
  const counted = countFrom === null ? 0 : frame - frameOf(project, countFrom);
  const [dropping, setDropping] = useState(false);
  const hasFile = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  useShortcuts(session);

  const facts = [plural(project.pieces.length, 'piece')];
  if (mode === 'cut' && selected) facts.push(`piece ${selected} selected`);
  else if (deleted > 0.5) facts.push(`${clock(deleted)} deleted`);
  const graphics = visibleGraphics(project).length;
  if (graphics) facts.push(plural(graphics, 'graphic'));
  if (notes) facts.push(plural(notes, 'note'));

  return (
    <div className="editor" onDragOver={(e) => { if (hasFile(e)) { e.preventDefault(); setDropping(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}
      onDrop={(e) => { e.preventDefault(); setDropping(false); const file = e.dataTransfer.files[0]; if (file) void (isVideo(file) ? app.addVideo(pathOf(file)) : app.addMusic(pathOf(file))); }}>
      {dropping && <div className="drop"><span>Drop a video to add it at the end, or a song to use it as music</span></div>}
      <div className="toolbar">
        <div className="row side"><Button icon="back" className="back" title="My clips" onClick={() => app.go('clips')}>My clips</Button><Button icon="undo" className="undo" title="Undo (Ctrl+Z)" disabled={!history.past.length} onClick={session.undo}>Undo</Button></div>
        <Segmented className="modes" label="Tool" value={mode} options={MODES} onChange={(m) => session.setMode(m)} />
        <div className="row side end"><Button icon="info" className="info" title="Clip info" onClick={() => { session.player.pause(); setShowInfo(true); }}>Clip info</Button><Button primary className="export" onClick={() => { session.player.pause(); app.go('export'); }}>Export</Button></div>
      </div>
      {showInfo && <InfoDialog app={app} session={session} onClose={() => setShowInfo(false)} />}
      <div className="workspace">
        <Stage session={session} />
        <aside className="panel side-panel">{mode === 'cut' ? <CutPanel session={session} app={app} /> : mode === 'frame' ? <FramePanel session={session} /> : mode === 'graphic' ? <GraphicPanel session={session} /> : mode === 'transition' ? <TransitionPanel session={session} /> : mode === 'music' ? <MusicPanel session={session} app={app} /> : <NotePanel session={session} app={app} />}</aside>
      </div>
      <div className="row playback">
        <Button icon="previous" aria-label="Previous frame" onClick={() => session.player.step(-1)} />
        <Button icon={player.playing ? 'pause' : 'play'} aria-label={player.playing ? 'Pause' : 'Play'} title="Space" onClick={() => session.player.toggle()} />
        <Button icon="next" aria-label="Next frame" onClick={() => session.player.step(1)} />
        <span className="mono time">{preciseClock(player.time)}</span><span className="mono muted">/ {clock(clipLength(project))}</span>
        <span className="mono muted frames">Frame {frame}</span>
        <Button className="count" title="Counts frames from this moment, to measure an attack or a jump" onClick={() => session.set({ countFrom: countFrom === null ? player.time : null })}>{countFrom === null ? 'Count frames from here' : `${counted > 0 ? '+' : ''}${counted} frames · ${(counted / project.source.fps).toFixed(2)} s`}</Button>
        <span className="grow" /><span className="row keys"><small>One frame</small><Key>←</Key><Key>→</Key></span>
      </div>
      <Timeline session={session} />
      <StatusBar left={facts.join(' · ')} right={extra ? `${clock(clipLength(project))} + ${extra} s for ${plural(notes, 'the note', 'the notes').replace(/^\d+ /, '')}` : clock(clipLength(project))} />
    </div>
  );
}

function useShortcuts(session: EditorSession): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (event.target instanceof HTMLElement && event.target.matches('input:not([type=range]), textarea, select')) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey && key === 'z') { if (event.shiftKey) session.redo(); else session.undo(); }
      else if (event.ctrlKey && key === 'y') session.redo();
      else if (event.ctrlKey || event.altKey) return;
      else if (key === 'c') { if (session.get().mode === 'cut') session.cut(session.player.get().time); else session.setMode('cut'); }
      else if (key === 'z') session.setMode('frame');
      else if (key === 'g') session.setMode('graphic');
      else if (key === 't') session.setMode('transition');
      else if (key === 'm') session.setMode('music');
      else if (key === 'n') session.setMode('note');
      else if (key === 'delete' || key === 'backspace') session.deleteSelected();
      else if (key === 'arrowleft' && !isRange(event)) session.player.step(event.shiftKey ? -10 : -1);
      else if (key === 'arrowright' && !isRange(event)) session.player.step(event.shiftKey ? 10 : 1);
      else if (key === ' ') session.player.toggle();
      else return;
      event.preventDefault();
    };
    // Capture: Space must play even when a button has the focus.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [session]);
}

const isRange = (event: KeyboardEvent) => event.target instanceof HTMLInputElement;
