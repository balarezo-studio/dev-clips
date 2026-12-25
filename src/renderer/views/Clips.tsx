import { useState } from 'react';
import { clock, day, plural } from '@core/format';
import type { ClipSummary } from '@shared/api';
import { StatusBar } from '../components/Shell';
import { Sidebar } from '../components/Sidebar';
import { Button, Thumb } from '../components/ui';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import type { App } from '../state/app';

export function Clips({ app }: { app: App }) {
  const { clips } = useStore(app);
  return (
    <>
      <div className="with-sidebar"><Sidebar app={app} />
        <main className="home top">
          <div className="row"><h1>My clips</h1><span className="grow" /><Button icon="folder" onClick={() => void call('open:clips')}>Exported videos</Button></div>
          {clips.length ? <div className="clip-grid">{clips.map((c) => <Card key={c.id} clip={c} app={app} />)}</div>
            : <div className="panel nothing"><h2>No clips yet</h2><p className="muted">Everything you record or open is kept here.</p><Button primary onClick={() => app.go('home')}>Record</Button></div>}
        </main>
      </div>
      <StatusBar left={plural(clips.length, 'clip')} right="" />
    </>
  );
}

function Card({ clip, app }: { clip: ClipSummary; app: App }) {
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const save = () => { if (name !== null && name.trim() && name !== clip.name) void app.rename(clip.id, name); setName(null); };
  return (
    <div className="clip">
      <button type="button" className="clip-open" aria-label={`Open ${clip.name}`} onClick={() => void app.open(clip.id)}><Thumb url={clip.thumbnail} /></button>
      {name === null ? <b title={clip.name}>{clip.name}</b> : <input autoFocus aria-label="Clip name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setName(null); }} />}
      <small>{clock(clip.seconds)} · {day(clip.createdAt)}</small>
      {asking ? <div className="row actions"><small className="grow">Move to the Recycle Bin?</small><Button danger onClick={() => void app.remove(clip.id)}>Delete</Button><Button onClick={() => setAsking(false)}>Keep</Button></div>
        : <div className="row actions"><Button icon="note" aria-label={`Rename ${clip.name}`} title="Rename" onClick={() => setName(clip.name)} /><Button icon="trash" aria-label={`Delete ${clip.name}`} title="Delete" onClick={() => setAsking(true)} /></div>}
    </div>
  );
}
