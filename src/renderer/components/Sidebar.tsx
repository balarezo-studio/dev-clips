import darkLogo from '../assets/logo-oscuro-placa-roja.webp';
import lightLogo from '../assets/logo-claro-placa-roja.webp';
import { useStore } from '../lib/store';
import type { App } from '../state/app';
import { Icon } from './ui';

const PLACES = [{ view: 'home', icon: 'rec', text: 'Record' }, { view: 'clips', icon: 'lib', text: 'My clips' }, { view: 'settings', icon: 'set', text: 'Settings' }] as const;

export function Sidebar({ app }: { app: App }) {
  const { view, clips } = useStore(app);
  return (
    <nav className="sidebar panel">
      {PLACES.map((p) => <button key={p.view} type="button" className="place" aria-current={view.name === p.view ? 'page' : undefined} onClick={() => app.go(p.view)}><Icon name={p.icon} className="glyph" /><span>{p.text}</span></button>)}
      {clips.length > 0 && <><small className="sidebar-title">Recent</small>
        {clips.slice(0, 3).map((c) => <button key={c.id} type="button" className="place recent" title={c.name} onClick={() => void app.open(c.id)}><span>{c.name}</span></button>)}</>}
      <span className="grow" />
      <img className="logo for-dark" src={darkLogo} alt="Balarezo Studio" /><img className="logo for-light" src={lightLogo} alt="Balarezo Studio" />
    </nav>
  );
}
