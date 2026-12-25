import { useEffect, useState } from 'react';
import { clock } from '@core/format';
import { Button } from '../components/ui';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import type { App } from '../state/app';

/** Shown when the person comes back to the app instead of using the bar. */
export function Recording({ app }: { app: App }) {
  const { recording } = useStore(app);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(timer); }, []);
  const saving = !recording || recording.stopping;
  return (
    <main className="center"><div className="panel card recording">
      {saving ? <><div className="spinner" /><h1>Saving the clip</h1><p className="muted">It opens in the editor when it is ready.</p></>
        : <><div className="row"><i className="live" /><h1 className="mono">{clock((now - recording.startedAt) / 1000)}</h1></div><p className="muted">This window is not needed. Go back to your game.</p><Button primary className="big" onClick={() => void call('recording:stop')}>Stop</Button></>}
    </div></main>
  );
}
