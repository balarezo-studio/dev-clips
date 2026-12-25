import { useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

const ICONS = {
  rec: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>', lib: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>', set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  cut: '<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5"/><path d="M8 8.5L20 17M8 15.5L20 7"/>', frame: '<path d="M7 2v15h15M2 7h15v15"/>', note: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  silent: '<path d="M4 9.5h4L13 5v14l-5-4.5H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>', transition: '<rect x="3" y="5" width="11" height="14" rx="2"/><path d="M17 7.5h1.5a2 2 0 012 2v5a2 2 0 01-2 2H17"/><path d="M6.5 12h4M9 9.8l2.2 2.2L9 14.2"/>', join: '<path d="M4 6v12M20 6v12M7 12h3.500M17 12h-3.500M8.500 9.500L11 12l-2.500 2.500M15.500 9.500L13 12l2.500 2.500"/>', music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  graphic: '<rect x="3.5" y="10.5" width="10" height="10" rx="2"/><circle cx="15.5" cy="8.5" r="5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 19L19 5M10 5h9v9"/>', ellipse: '<circle cx="12" cy="12" r="8"/>', text: '<path d="M5 6V5h14v1M12 5v14M9 19h6"/>', play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>', pause: '<path d="M8 6v12M16 6v12" stroke-width="3.5"/>',
  previous: '<path d="M15 5l-8 7 8 7z" fill="currentColor"/>', next: '<path d="M9 5l8 7-8 7z" fill="currentColor"/>', undo: '<path d="M9 7L4 12l5 5M4 12h10a5 5 0 010 10"/>', ok: '<path d="M5 13l5 5L20 7"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  back: '<path d="M14 6l-6 6 6 6"/>', forward: '<path d="M10 6l6 6-6 6"/>', light: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', dark: '<path d="M19 14a7.5 7.5 0 01-9-9 7.5 7.5 0 109 9z"/>', auto: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', cover: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 11h10M7 15h6"/>',
  sound: '<path d="M4 9.5h4L13 5v14l-5-4.5H4z"/><path d="M16.5 9a4.5 4.5 0 010 6M19 6.5a8 8 0 010 11"/>', close: '<path d="M7 7l10 10M17 7L7 17"/>', folder: '<path d="M3 6h6l2 3h10v10H3z"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0012 0M12 17v4"/>', muted: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0012 0M12 17v4M4 4l16 16"/>', image: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 5 5 3-3 5 4"/>',
} as const;

export type IconName = keyof typeof ICONS;
type Kids = { children?: ReactNode };

export const Icon = ({ name, size = 18, className = '' }: { name: IconName; size?: number; className?: string }) => (
  <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);

export const AppIcon = () => (
  <span className="app-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="22" height="22"><path d="M6 12V8.500A2.500 2.500 0 0 1 8.500 6H12M20 6H23.500A2.500 2.500 0 0 1 26 8.500V12M26 20V23.500A2.500 2.500 0 0 1 23.500 26H20M12 26H8.500A2.500 2.500 0 0 1 6 23.500V20" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" /><circle cx="16" cy="16" r="5" fill="#fff" /></svg></span>
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: IconName; primary?: boolean; danger?: boolean };
export const Button = ({ icon, primary, danger, className = '', children, ...rest }: ButtonProps) => (
  // A button without words says what it does when the mouse is over it. In a small window some lose their words, never their name.
  <button type="button" aria-label={typeof children === 'string' ? children : undefined} title={children ? undefined : rest['aria-label']} className={`button ${primary ? 'primary' : ''} ${danger ? 'danger' : ''} ${children ? '' : 'only-icon'} ${className}`} {...rest}>{icon && <Icon name={icon} />}{children && <span>{children}</span>}</button>
);

export const Key = ({ children }: Kids) => <kbd>{children}</kbd>;

export function Segmented<T extends string | number>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: { value: T; icon?: IconName; text?: string; name?: string; shortcut?: string; hint?: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`segmented ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-label={o.name ?? o.text} title={o.hint ?? o.name} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} size={className === 'small' ? 15 : 18} />}{o.text && <span>{o.text}</span>}{o.shortcut && <Key>{o.shortcut}</Key>}
        </button>
      ))}
    </div>
  );
}

export const Toggle = ({ icon, title, detail, on, onChange, disabled }: { icon?: IconName; title: string; detail: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) => (
  <button type="button" className="toggle" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
    {icon && <Icon name={icon} size={20} className="glyph" />}<span className="grow"><b>{title}</b><small>{detail}</small></span><i className="switch" />
  </button>
);

export const Meter = ({ level }: { level: number }) => (
  <div className="meter" role="meter" aria-label="Microphone level" aria-valuenow={Math.round(level * 100)}>{Array.from({ length: 26 }, (_, i) => <i key={i} className={i < level * 26 ? (i > 23 ? 'hot' : 'on') : ''} />)}</div>
);

/** A number to type or step. What cannot be used is corrected on leaving. */
export function Seconds({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const usable = (text: string) => text.trim() !== '' && Number(text) >= min && Number(text) <= max;
  return (
    <label className="seconds"><input type="number" aria-label={label} min={min} max={max} step={0.5} value={typed ?? String(Math.round(value * 100) / 100)}
      onChange={(e) => { setTyped(e.target.value); if (usable(e.target.value)) onChange(Number(e.target.value)); }}
      onBlur={() => { if (typed?.trim() && !usable(typed)) onChange(Math.min(max, Math.max(min, Number(typed)))); setTyped(null); }} />s</label>
  );
}

export const Thumb = ({ url, className = '', style }: { url: string; className?: string; style?: CSSProperties }) => (
  <div className={`thumb ${className}`} style={{ ...(url ? { backgroundImage: `url("${url}")` } : {}), ...style }} />
);

export const Pin = ({ number, hollow }: { number: number; hollow?: boolean }) => <span className={`pin ${hollow ? 'hollow' : ''}`}>{number}</span>;
