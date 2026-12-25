import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { clock } from '@core/format';
import type { BarState } from '@shared/api';
import { Button, Icon, Key, Pin } from './components/ui';
import { call, on } from './lib/bridge';
import './styles.css';

const SHAPE = [0.43, 0.78, 1, 0.64, 0.36];
const MESSAGE_MS = 2200;

function Bar() {
  const [state, setState] = useState<BarState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState<{ number: number; text: string } | null>(null);
  useEffect(() => { void call('bar:state').then(setState); return on('bar:state', setState); }, []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(timer); }, []);
  const mark = state?.lastMark?.number ?? 0, saved = state?.saved ?? 0;
  useEffect(() => {
    if (!mark && !saved) return;
    setMessage(saved ? { number: saved, text: `Last ${state!.replay} seconds saved` } : { number: mark, text: `Marked at ${clock(state!.lastMark!.seconds)}` });
    const timer = setTimeout(() => setMessage(null), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [mark, saved]);
  if (!state) return null;
  const { shortcuts, mic, level } = state;
  return (
    <div className="bar-page">
      <div className="glass-pill" onPointerEnter={() => void call('bar:hover', true)} onPointerLeave={() => void call('bar:hover', false)}>
        <i className="live" /><span className="mono bar-time">{clock((now - state.startedAt) / 1000)}</span>
        <button type="button" className="button" onClick={() => void call(state.replay ? 'bar:save' : 'bar:mark')}><span>{state.replay ? `Save last ${state.replay} s` : 'Mark'}</span>{shortcuts.mark && <Key>{shortcuts.mark}</Key>}</button>
        {mic !== 'none' && <button type="button" className="button" aria-label={mic === 'on' ? 'Mute the microphone' : 'Turn the microphone on'} onClick={() => void call('bar:mic')}>
          <Icon name={mic === 'on' ? 'mic' : 'muted'} size={16} />{mic === 'on' ? <span className="mini-meter">{SHAPE.map((s, i) => <i key={i} style={{ height: 3 + 11 * Math.min(1, level * 1.3) * s }} />)}</span> : <span>Muted</span>}{shortcuts.mic && <Key>{shortcuts.mic}</Key>}</button>}
        <Button primary disabled={state.stopping} onClick={() => void call('recording:stop')}>{state.stopping ? 'Saving…' : <>Stop{shortcuts.stop && <> <Key>{shortcuts.stop}</Key></>}</>}</Button>
      </div>
      {message && <div className="glass-pill mark-message" role="status"><Pin number={message.number} /><b>{message.text}</b></div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Bar />);
