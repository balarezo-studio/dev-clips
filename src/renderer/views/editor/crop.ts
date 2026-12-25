import type { CSSProperties } from 'react';
import { framingRect, type Framing } from '@core/model';
import type { EditorSession } from '../../state/editor';

/** Shows a framing on a small picture without cutting the file. */
export function cropStyle(framing: Framing): CSSProperties {
  const r = framingRect(framing);
  if (r.w > 0.999) return { backgroundSize: 'cover', backgroundPosition: 'center' };
  const at = (start: number, size: number) => `${((start / (1 - size)) * 100).toFixed(2)}%`;
  return { backgroundSize: `${100 / r.w}%`, backgroundPosition: `${at(r.x, r.w)} ${at(r.y, r.h)}` };
}

export function stripAt(session: EditorSession, source: number): string {
  const { strip } = session.media;
  const index = Math.floor((source / session.project.source.duration) * strip.length);
  return strip[Math.min(strip.length - 1, Math.max(0, index))] ?? '';
}
