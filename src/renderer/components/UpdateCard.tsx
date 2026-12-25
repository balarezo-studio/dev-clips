import type { UpdateState } from '@shared/api';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import type { App } from '../state/app';
import { Button } from './ui';

/** The step in words, the same in the card and in Settings. */
export function updateText(update: UpdateState): string {
  switch (update.step) {
    case 'checking': return 'Checking…';
    case 'latest': return 'You have the latest version.';
    case 'unreachable': return 'Could not check for updates. Check your connection and try again.';
    case 'available': return `Version ${update.version} is available`;
    case 'downloading': return `Downloading… ${Math.round(update.ratio * 100)} %`;
    case 'verifying': return 'Checking the file…';
    case 'restarting': return 'Restarting…';
    case 'failed': return 'Could not update. Your version still works.';
    default: return '';
  }
}

const openPage = () => void call('update:page');

export function UpdateActions({ update }: { update: UpdateState }) {
  if (update.step === 'available') return <>{update.manual ? <Button onClick={openPage}>Open the download page</Button> : <><Button onClick={() => void call('update:install')}>Update and restart</Button><Button className="ghost" onClick={openPage}>What's new</Button></>}</>;
  if (update.step === 'failed') return <Button onClick={openPage}>Open the download page</Button>;
  return null;
}

/** On Record and My clips only: nothing covers the editor or a recording. */
export function UpdateCard({ app }: { app: App }) {
  const { update, updateClosed } = useStore(app);
  if (updateClosed || !['available', 'downloading', 'verifying', 'restarting', 'failed'].includes(update.step)) return null;
  const canClose = update.step === 'available' || update.step === 'failed';
  return (
    <aside className="update-card panel" role="status" aria-label="Update">
      <div className="row"><b className="grow">{updateText(update)}</b>{canClose && <Button className="ghost" icon="close" aria-label="Close until the app opens again" title="Close until the app opens again" onClick={() => app.set({ updateClosed: true })} />}</div>
      {update.step === 'downloading' && <progress max={1} value={update.ratio} />}
      {canClose && <div className="row"><UpdateActions update={update} /></div>}
    </aside>
  );
}
