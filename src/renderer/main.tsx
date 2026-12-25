import { createRoot } from 'react-dom/client';
import { rename } from '@core/commands';
import { Shell } from './components/Shell';
import { UpdateCard } from './components/UpdateCard';
import { useStore } from './lib/store';
import { App } from './state/app';
import type { EditorSession } from './state/editor';
import { Clips } from './views/Clips';
import { Done } from './views/Done';
import { Editor } from './views/Editor';
import { Export } from './views/Export';
import { Home } from './views/Home';
import { Recording } from './views/Recording';
import { SettingsView } from './views/Settings';
import './styles.css';

function Root({ app }: { app: App }) {
  const { view, editor } = useStore(app);
  if (editor && (view.name === 'editor' || view.name === 'export' || view.name === 'done')) return <WithClip app={app} session={editor} />;
  return (
    <Shell app={app}>
      {view.name === 'clips' ? <Clips app={app} /> : view.name === 'settings' ? <SettingsView app={app} /> : view.name === 'recording' ? <Recording app={app} /> : <Home app={app} />}
      {(view.name === 'home' || view.name === 'clips') && <UpdateCard app={app} />}
    </Shell>
  );
}

function WithClip({ app, session }: { app: App; session: EditorSession }) {
  const { view, progress } = useStore(app);
  const { history } = useStore(session);
  return (
    <Shell app={app} title={history.present.name} onRename={progress ? undefined : (name) => session.apply(rename(name))}>
      {view.name === 'export' ? <Export app={app} session={session} /> : view.name === 'done' ? <Done app={app} session={session} result={view.result} /> : <Editor app={app} session={session} />}
    </Shell>
  );
}

void App.load().then((app) => createRoot(document.getElementById('root')!).render(<Root app={app} />));
