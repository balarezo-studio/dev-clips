import { useState } from 'react';
import type { Shortcuts } from '@shared/api';
import { StatusBar } from '../components/Shell';
import { Sidebar } from '../components/Sidebar';
import { UpdateActions, updateText } from '../components/UpdateCard';
import { Button, Key, Segmented, Toggle } from '../components/ui';
import { call } from '../lib/bridge';
import { useStore } from '../lib/store';
import type { App } from '../state/app';

const ACTIONS: { id: keyof Shortcuts; title: string; detail: string }[] = [
  { id: 'mark', title: 'Mark a moment, or save the last seconds', detail: 'Saves a clip when you keep only the last 30 or 60 seconds' },
  { id: 'mic', title: 'Mute the microphone', detail: 'Press again to speak' },
  { id: 'stop', title: 'Stop recording', detail: 'Opens the clip in the editor' },
];
const DEFAULTS: Shortcuts = { mark: 'F9', mic: 'F8', stop: 'F10' };

/** A function key alone, or any key with Ctrl or Alt: a plain letter would break typing in the game. */
export function shortcutFrom(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey'>): string | null {
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  const isFunction = /^F([1-9]|1\d|2[0-4])$/.test(key);
  if (!isFunction && !(/^[A-Z0-9]$/.test(key) && (event.ctrlKey || event.altKey))) return null;
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

export function SettingsView({ app }: { app: App }) {
  const { settings, info, update } = useStore(app);
  const [listening, setListening] = useState<keyof Shortcuts | null>(null);
  const [hint, setHint] = useState('');
  const choose = (id: keyof Shortcuts, event: React.KeyboardEvent) => {
    event.preventDefault();
    if (event.key === 'Escape') return setListening(null);
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    const key = shortcutFrom(event);
    if (!key) return setHint('Use a function key, or Ctrl or Alt with a letter.');
    if (ACTIONS.some((a) => a.id !== id && settings.shortcuts[a.id] === key)) return setHint(`${key} is already used here.`);
    void app.change({ shortcuts: { ...settings.shortcuts, [id]: key } });
    setListening(null); setHint('');
  };
  return (
    <>
      <div className="with-sidebar"><Sidebar app={app} />
        <main className="home top">
          <h1>Settings</h1>
          <div className="panel settings">
            <h2>Keys while you record</h2>
            {ACTIONS.map((a) => <div key={a.id} className="row"><div className="grow"><b>{a.title}</b><small>{a.detail}</small></div>
              <button type="button" className={`button key-button ${listening === a.id ? 'listening' : ''}`} aria-label={`${a.title}: ${settings.shortcuts[a.id]}`} onClick={() => { setListening(a.id); setHint(''); }} onBlur={() => setListening(null)} onKeyDown={(e) => { if (listening === a.id) choose(a.id, e); }}>{listening === a.id ? 'Press a key' : <Key>{settings.shortcuts[a.id]}</Key>}</button></div>)}
            <div className="row"><small className="grow error" role="status">{hint}</small><Button onClick={() => void app.change({ shortcuts: DEFAULTS })}>Reset keys</Button></div>
          </div>
          <div className="panel settings">
            <h2>Recording</h2>
            <div className="row"><div className="grow"><b>Smoothness</b><small>60 for games, 30 for older computers</small></div><Segmented label="Frames per second" value={settings.fps} options={[{ value: 30, text: '30 fps' }, { value: 60, text: '60 fps' }]} onChange={(fps) => void app.change({ fps })} /></div>
            <div className="row"><div className="grow"><b>Folder</b><small className="path">{info.clipsFolder}</small></div><Button icon="folder" onClick={() => void call('open:clips')}>Open folder</Button></div>
          </div>
          <div className="panel settings">
            <h2>Updates</h2>
            <div className="row"><div className="grow"><b>Version {info.version}</b><small role="status">{updateText(update)}</small></div><UpdateActions update={update} />
              {!['available', 'failed'].includes(update.step) && <Button disabled={['checking', 'downloading', 'verifying', 'restarting'].includes(update.step)} onClick={() => void call('update:check')}>Check for updates</Button>}</div>
            <Toggle title="Check for updates when the app opens" detail="Only asks GitHub for the latest version. Your files and data never leave your computer." on={settings.checkUpdates} onChange={(checkUpdates) => void app.change({ checkUpdates })} />
          </div>
          <div className="panel settings">
            <h2>About</h2>
            <div className="row"><div className="grow"><b>{info.name} {info.version}</b><small>by Balarezo Studio · Made by Diego Balarezo</small></div><Button onClick={() => void call('open:logs')}>Open log</Button></div>
            <small>Video tools by the FFmpeg project (LGPL 3). H.264 fallback: OpenH264 by Cisco (BSD). The songs are CC0. Licenses and the page of each song are in the program folder.</small>
          </div>
        </main>
      </div>
      <StatusBar left="Changes are saved as you make them" right="" />
    </>
  );
}
