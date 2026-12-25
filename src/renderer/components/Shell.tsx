import { useEffect, useState, type ReactNode } from 'react';
import type { Theme } from '@shared/api';
import type { App } from '../state/app';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import { AppIcon, Button, Icon, Segmented } from './ui';

const THEMES: { value: Theme; icon: 'light' | 'dark' | 'auto'; name: string }[] = [
  { value: 'light', icon: 'light', name: 'Light theme' }, { value: 'dark', icon: 'dark', name: 'Dark theme' }, { value: 'auto', icon: 'auto', name: 'Same theme as Windows' },
];

/** Title bar, problem message and the current view. Windows draws the caption buttons on the right. */
export function Shell({ app, title, onRename, children }: { app: App; title?: string; onRename?: (name: string) => void; children: ReactNode }) {
  const { settings, info, problem, notice } = useStore(app);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { document.title = title ? `${info.name} — ${title}` : info.name; }, [title, info.name]);
  const finish = (save: boolean) => { if (save && draft?.trim()) onRename?.(draft); setDraft(null); };
  return (
    <div className="window">
      <header className="title-bar">
        <AppIcon /><span>{info.name}{title && ' — '}</span>
        {title && (draft === null || !onRename
          ? <button type="button" className="title-name" disabled={!onRename} title={onRename && 'Rename'} onClick={() => setDraft(title)}>{title}</button>
          : <input className="title-name" autoFocus aria-label="Clip name" maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => finish(true)} onKeyDown={(e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); }} />)}
        <span className="grow" />
        <Segmented className="small" label="Theme" value={settings.theme} options={THEMES} onChange={(theme) => void app.change({ theme })} />
        <span className="caption-space" />
      </header>
      {problem && <div className="problem" role="alert"><span>{problem}</span><button type="button" aria-label="Close message" onClick={() => app.set({ problem: null })}><Icon name="close" /></button></div>}
      {notice && <div className="problem notice" role="status"><span>{notice.text}</span><Button onClick={() => { void call('export:reveal', notice.path); app.set({ notice: null }); }}>Show in folder</Button><button type="button" aria-label="Close message" onClick={() => app.set({ notice: null })}><Icon name="close" /></button></div>}
      {children}
    </div>
  );
}

export const StatusBar = ({ left, right }: { left: ReactNode; right: ReactNode }) => <footer className="status-bar"><span>{left}</span><span className="grow" /><span>{right}</span></footer>;
