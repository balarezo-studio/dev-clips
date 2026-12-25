import { clock, megabytes } from '@core/format';
import { LEVELS } from '@core/quality';
import { visibleNotes } from '@core/timeline';
import type { ExportResult } from '@shared/api';
import { Button, Icon, Key, Thumb } from '../components/ui';
import { call } from '../lib/bridge';
import type { App } from '../state/app';
import type { EditorSession } from '../state/editor';
import { cropStyle, stripAt } from './editor/crop';

export function Done({ app, session, result }: { app: App; session: EditorSession; result: ExportResult }) {
  const { project } = session;
  const moment = visibleNotes(project)[0]?.time ?? project.pieces[0]!.start;
  const piece = project.pieces.find((p) => moment >= p.start && moment < p.end) ?? project.pieces[0]!;
  const { encoding } = result;
  return (
    <main className="center"><div className="panel card done">
      <Thumb url={stripAt(session, moment)} style={{ aspectRatio: `${encoding.width} / ${encoding.height}`, ...cropStyle(piece.framing) }} />
      <div className="row"><span className="check"><Icon name="ok" size={26} /></span><div>
        <h1>{result.copied ? 'Copied. Paste it anywhere.' : 'Saved.'}</h1>
        {result.copied ? <div className="row paste"><span className="muted">In a chat, an email or a folder:</span><Key>Ctrl</Key><Key>V</Key></div> : <span className="muted">The video could not be copied. Open its folder and drag it from there.</span>}
      </div></div>
      <div className="row file"><div className="grow"><b>{result.name}</b><small>{clock(result.seconds)} · {LEVELS.find((l) => l.id === result.level)!.title} · {encoding.height}p · {encoding.fps} fps</small></div><b className="mono">{megabytes(result.bytes, 1)}</b></div>
      <div className="row three"><Button className="tall" onClick={() => void call('export:reveal', result.path)}>Show in folder</Button><Button className="tall" onClick={() => app.go('editor')}>Keep editing</Button><Button primary className="tall" onClick={() => app.go('home')}>Record another</Button></div>
    </div></main>
  );
}
