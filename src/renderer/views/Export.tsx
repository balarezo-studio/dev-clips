import { useState } from 'react';
import { clock, megabytes, plural } from '@core/format';
import { framingRect } from '@core/model';
import { planLevels, type LevelId } from '@core/quality';
import { visibleGraphics, visibleNotes } from '@core/timeline';
import { Button, Thumb, Toggle } from '../components/ui';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import type { App } from '../state/app';
import type { EditorSession } from '../state/editor';
import { cropStyle, stripAt } from './editor/crop';

export function Export({ app, session }: { app: App; session: EditorSession }) {
  const { settings, progress } = useStore(app);
  const { project } = session;
  const notesCount = visibleNotes(project).length;
  const graphicsCount = visibleGraphics(project).length;
  const drawn = [...(graphicsCount ? [plural(graphicsCount, 'graphic')] : []), ...(notesCount ? [plural(notesCount, 'note')] : [])].join(', ');
  const { source } = project;
  const [wanted, setWanted] = useState<LevelId>(settings.level);
  const [computer, setComputer] = useState(source.hasSound);
  const [music, setMusic] = useState(true);
  const [silent, setSilent] = useState(false);
  const [voice, setVoice] = useState(source.mic !== null);
  const [notes, setNotes] = useState(drawn !== '');
  const [cover, setCover] = useState(false);
  const seconds = session.seconds(notes, cover);
  const levels = planLevels(source, seconds);
  const level = levels.find((l) => l.id === wanted && l.encoding) ?? levels.find((l) => l.encoding)!;
  const moment = visibleNotes(project)[0]?.time ?? project.pieces[0]!.start;
  const piece = project.pieces.find((p) => moment >= p.start && moment < p.end) ?? project.pieces[0]!;
  const ratio = framingRect(piece.framing);
  const busy = progress?.task === 'export';

  return (
    <main className="export-view">
      <h1>Export</h1>
      <div className="panel levels" role="radiogroup" aria-label="Quality">
        {levels.map((l) => (
          <button key={l.id} type="button" className="level" role="radio" aria-checked={l.id === level.id} disabled={!l.encoding || busy} onClick={() => setWanted(l.id)}>
            <i className="dot" /><span className="grow"><b>{l.title}</b><span className="muted">{l.encoding ? l.description : 'This clip is too long for this size'}</span></span>
            {l.encoding && <><span className="muted">{l.encoding.height}p · {l.encoding.fps} fps</span><span className="mono size">{megabytes(l.encoding.estimatedBytes)}</span></>}
          </button>))}
      </div>
      <div className="panel export-options">
        <Thumb url={stripAt(session, moment)} style={{ aspectRatio: `${source.width * ratio.w} / ${source.height * ratio.h}`, ...cropStyle(piece.framing) }} />
        <Toggle icon="silent" title="No sound" detail="Exports only the picture" on={silent} disabled={busy || !(source.hasSound || source.mic || project.music)} onChange={setSilent} />
        <Toggle icon="sound" title="Computer sound" detail={source.hasSound ? 'Game and system' : 'Not recorded in this clip'} on={computer && !silent} disabled={!source.hasSound || silent || busy} onChange={setComputer} />
        <Toggle icon="mic" title="My voice" detail={source.mic ? 'Recorded with the microphone' : 'Not recorded in this clip'} on={voice && !silent} disabled={!source.mic || silent || busy} onChange={setVoice} />
        <Toggle icon="music" title="Music" detail={project.music?.title ?? 'None. Add it in the editor'} on={music && project.music !== null && !silent} disabled={!project.music || silent || busy} onChange={setMusic} />
        <Toggle icon="note" title="Graphics and notes" detail={drawn ? `${drawn} inside the video` : 'None in this clip'} on={notes} disabled={!drawn || busy} onChange={setNotes} />
        <Toggle icon="cover" title="Cover" detail="2 s at the start with the clip info" on={cover} disabled={busy} onChange={setCover} />
      </div>
      <div className="row export-actions">
        {busy ? <div className="grow progress-block" role="status"><div className="progress"><i style={{ width: `${progress.ratio * 100}%` }} /></div><span className="muted">{progress.step}… {Math.round(progress.ratio * 100)}%{progress.secondsLeft !== null && progress.secondsLeft >= 1 ? ` · about ${clock(progress.secondsLeft)} left` : ''}</span></div>
          : <span className="muted grow">Estimated sizes for this {clock(seconds)} video.</span>}
        <Button className="tall" onClick={() => (busy ? void call('export:cancel') : app.go('editor'))}>Cancel</Button>
        <Button primary className="tall wide" disabled={busy} onClick={() => void app.export(level.id, { computer: computer && !silent, voice: voice && !silent, music: music && !silent }, notes, cover)}>Export and copy</Button>
      </div>
    </main>
  );
}
