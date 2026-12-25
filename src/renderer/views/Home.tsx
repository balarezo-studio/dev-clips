import { useEffect, useRef, useState } from 'react';
import { clock, day, plural } from '@core/format';
import type { CaptureSource } from '@shared/api';
import { StatusBar } from '../components/Shell';
import { Sidebar } from '../components/Sidebar';
import { Button, Meter, Segmented, Thumb, Toggle } from '../components/ui';
import { call, messageOf } from '../lib/bridge';
import { openMicrophone } from '../lib/capture';
import { watchLevel } from '../lib/level';
import { useStore } from '../lib/store';
import type { App } from '../state/app';

const REFRESH = 3000;

export function Home({ app }: { app: App }) {
  const { settings, clips, progress } = useStore(app);
  const [sources, setSources] = useState<CaptureSource[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const mic = useMicrophone(settings.microphone, settings.micDeviceId);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // One at a time: two captures at once can both come back empty.
    const load = async () => {
      if (document.visibilityState === 'visible') await call('capture:sources').then((list) => { if (live) setSources(list); }, (e) => app.set({ problem: messageOf(e) }));
      if (live) timer = setTimeout(() => void load(), REFRESH);
    };
    void load();
    return () => { live = false; clearTimeout(timer); };
  }, [app]);

  const source = sources?.find((s) => s.id === picked) ?? sources?.[0];
  const today = clips.filter((c) => day(c.createdAt) === 'today').length;
  const start = async () => { if (!source) return; setStarting(true); await app.start(source); setStarting(false); };
  const scroll = (way: number) => row.current?.scrollBy({ left: way * row.current.clientWidth, behavior: 'smooth' });

  return (
    <>
      <div className="with-sidebar">
        <Sidebar app={app} />
        <main className="home">
          <div className="row"><h1>What do you want to record?</h1><span className="grow" />
            {(sources?.length ?? 0) > 3 && <><Button icon="back" aria-label="Previous windows" onClick={() => scroll(-1)} /><Button icon="forward" aria-label="More windows" onClick={() => scroll(1)} /></>}
            <Button icon="folder" disabled={progress !== null} onClick={() => void app.importVideo()}>{progress?.task === 'import' ? `Opening… ${Math.round(progress.ratio * 100)}%` : 'Open a video'}</Button></div>
          <div className="sources" ref={row} role="radiogroup" aria-label="What to record">
            {sources === null && [0, 1, 2].map((i) => <div key={i} className="source"><Thumb url="" className="loading" /></div>)}
            {sources?.length === 0 && <p className="muted empty">Looking for windows. Open your game or program and it will appear here.</p>}
            {sources?.map((s) => (
              <button key={s.id} type="button" className="source" role="radio" aria-checked={s.id === source?.id} onClick={() => setPicked(s.id)} onDoubleClick={() => void start()}>
                <Thumb url={s.thumbnail} /><b title={s.name}>{s.name}</b><small>{s.detail}</small>
              </button>))}
          </div>
          <div className="panel sound">
            <div className="grow column">
              <div className="toggles">
                <Toggle icon="sound" title="Computer sound" detail="What you hear while you record" on={settings.computerSound} onChange={(computerSound) => void app.change({ computerSound })} />
                <Toggle icon="mic" title="Microphone" detail={settings.microphone ? 'Your voice, on its own track' : 'Off'} on={settings.microphone} onChange={(microphone) => void app.change({ microphone })} />
              </div>
              {settings.microphone && (mic.problem ? <p className="error">{mic.problem}</p> : (
                <div className="row mic-row">
                  <select aria-label="Microphone" value={mic.active ?? ''} onChange={(e) => void app.change({ micDeviceId: e.target.value })}>{mic.devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}</select>
                  <Meter level={mic.level} /><small className="verdict">{mic.verdict}</small>
                </div>))}
            </div>
            <div className="column record">
              <small>Keep in the clip</small>
              <Segmented className="small lengths" label="What to keep" value={settings.replay} options={[{ value: 0, text: 'All', name: 'Everything' }, { value: 30, text: 'Last 30 s' }, { value: 60, text: '60 s', name: 'Last 60 s' }]} onChange={(replay) => void app.change({ replay })} />
              <Button primary className="big" disabled={!source || starting} onClick={() => void start()}>{starting ? 'Starting…' : settings.replay ? 'Start' : 'Record'}</Button>
            </div>
          </div>
          <section>
            <h2>Recent clips</h2>
            {clips.length ? <div className="recent-clips">{clips.slice(0, 4).map((c) => (
              <button key={c.id} type="button" className="clip" onClick={() => void app.open(c.id)}><Thumb url={c.thumbnail} /><b>{c.name}</b><small>{clock(c.seconds)} · {day(c.createdAt)}</small></button>))}</div>
              : <p className="muted empty">Your clips will appear here. Press Record to make the first one, or open a video you already have.</p>}
          </section>
        </main>
      </div>
      <StatusBar left={starting ? 'Starting…' : settings.replay ? `Keeps the last ${settings.replay} seconds. Press ${settings.shortcuts.mark} to save them as a clip` : 'Ready to record'} right={today ? `${plural(today, 'clip')} today` : ''} />
    </>
  );
}

function useMicrophone(on: boolean, deviceId: string | null) {
  const [state, setState] = useState<{ devices: MediaDeviceInfo[]; active: string | null; problem: string | null }>({ devices: [], active: null, problem: null });
  const [level, setLevel] = useState(0);
  const peak = useRef(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let stop = () => {};
    void (async () => {
      try {
        const stream = await openMicrophone(deviceId);
        const unwatch = watchLevel(stream, (value) => { peak.current = Math.max(value, peak.current * 0.985); setLevel(value); });
        stop = () => { unwatch(); stream.getTracks().forEach((t) => t.stop()); };
        if (!live) return stop();
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications');
        if (live) setState({ devices, active: stream.getAudioTracks()[0]?.getSettings().deviceId ?? null, problem: null });
      } catch (error) { if (live) setState({ devices: [], active: null, problem: messageOf(error) }); }
    })();
    return () => { live = false; stop(); peak.current = 0; };
  }, [on, deviceId]);
  const verdict = peak.current > 0.95 ? 'Too loud' : peak.current > 0.4 ? 'Good level' : peak.current > 0.12 ? 'Quiet' : 'Say something';
  return { ...state, level, verdict };
}
