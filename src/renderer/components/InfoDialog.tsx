import { useEffect, useRef } from 'react';
import * as edit from '@core/commands';
import { infoLines } from '@core/report';
import { useStore } from '../lib/store';
import type { App } from '../state/app';
import type { EditorSession } from '../state/editor';
import { Button } from './ui';

const FIELDS = [
  { id: 'project', title: 'Project', hint: 'Name of the game' }, { id: 'build', title: 'Build', hint: 'Version or build number' }, { id: 'author', title: 'Recorded by', hint: 'Your name' },
] as const;

/** Clip info. What is typed here is offered again in the next clip. */
export function InfoDialog({ app, session, onClose }: { app: App; session: EditorSession; onClose: () => void }) {
  useStore(session);
  const dialog = useRef<HTMLDialogElement>(null);
  const { info } = session.project;
  useEffect(() => { dialog.current?.showModal(); }, []);
  const close = () => {
    session.endGesture();
    void app.change({ info: { project: info.project, build: info.build, author: info.author } });
    onClose();
  };
  return (
    <dialog ref={dialog} className="panel card info-dialog" aria-label="Clip info" onClose={close} onKeyDown={(e) => { if (e.key === 'Enter') dialog.current?.close(); }}>
      <h1>Clip info</h1>
      {FIELDS.map((f) => <label key={f.id}><b>{f.title}</b><input placeholder={f.hint} maxLength={60} value={info[f.id]} onChange={(e) => session.apply(edit.setInfo({ [f.id]: e.target.value }), `info:${f.id}`)} onBlur={session.endGesture} /></label>)}
      <label><b>Computer</b><input maxLength={120} value={info.computer} onChange={(e) => session.apply(edit.setInfo({ computer: e.target.value }), 'info:computer')} onBlur={session.endGesture} /></label>
      <dl>{infoLines(session.project).filter(([k]) => k === 'Date' || k === 'Resolution').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <small>It goes on the cover of the video and at the top of the note list.</small>
      <Button primary className="tall" onClick={() => dialog.current?.close()}>Done</Button>
    </dialog>
  );
}
