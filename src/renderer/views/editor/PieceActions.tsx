import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as edit from '@core/commands';
import { SPEEDS, type Piece } from '@core/model';
import { Button, Segmented } from '../../components/ui';
import type { EditorSession } from '../../state/editor';

const NAMES: Record<number, string> = { 0.25: 'Very slow motion', 0.5: 'Slow motion', 1: 'Normal speed', 2: 'Twice as fast', 4: 'Four times as fast' };
export const speedName = (speed: number) => NAMES[speed] ?? `${speed}×`;

/** Everything that can be done with one piece. The panel and the menu show the same. */
export function PieceActions({ session, piece, onDone }: { session: EditorSession; piece: Piece; onDone?: () => void }) {
  const { project } = session;
  const number = project.pieces.indexOf(piece) + 1, only = project.pieces.length === 1;
  const where = only ? 'in the video' : `in piece ${number}`;
  const hasSound = project.source.hasSound || project.source.mic !== null;
  const act = (what: () => void) => () => { what(); onDone?.(); };
  return (
    <>
      <div className="speeds">
        <div className="row"><b>{only ? 'Speed' : `Speed of piece ${number}`}</b><small>{speedName(piece.speed)}</small></div>
        <Segmented className="speed" label="Speed" value={piece.speed} options={SPEEDS.map((value) => ({ value, text: `${value}×`, hint: speedName(value) }))} onChange={(speed) => session.setSpeed(piece.id, speed)} />
      </div>
      {hasSound && <Button icon={piece.muted ? 'sound' : 'silent'} className="tall" onClick={act(() => session.apply(edit.setMuted(piece.id, !piece.muted)))}>{piece.muted ? `Turn sound on ${where}` : `Turn sound off ${where}`}</Button>}
      {edit.canJoin(project, piece.id) && <Button icon="join" className="tall" title="Takes the cut between them away" onClick={act(() => session.apply(edit.joinNext(piece.id)))}>{`Join pieces ${number} and ${number + 1}`}</Button>}
      {!only && <Button icon="trash" danger className="tall" onClick={act(() => session.apply(edit.deletePiece(piece.id)))}>{`Delete piece ${number}`}</Button>}
    </>
  );
}

/** Opens with a right click on a piece. */
export function PieceMenu({ session, id, x, y, onClose }: { session: EditorSession; id: string; x: number; y: number; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  const piece = session.project.pieces.find((p) => p.id === id);
  const missing = !piece;
  // Inside the window, also near the bottom, where the strip is.
  useLayoutEffect(() => {
    const { width, height } = box.current?.getBoundingClientRect() ?? { width: 0, height: 0 };
    setPlace({ left: Math.max(8, Math.min(x, innerWidth - width - 8)), top: Math.max(8, Math.min(y, innerHeight - height - 8)) });
    box.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ focusVisible: false } as FocusOptions);
  }, [x, y]);
  useEffect(() => {
    if (missing) return onClose();
    const press = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', press, true); window.addEventListener('keydown', key); window.addEventListener('blur', onClose);
    return () => { window.removeEventListener('pointerdown', press, true); window.removeEventListener('keydown', key); window.removeEventListener('blur', onClose); };
  }, [missing, onClose]);
  if (!piece) return null;
  return <div ref={box} className="piece-menu" role="dialog" aria-label="Piece" data-testid="piece-menu" style={place}><PieceActions session={session} piece={piece} onDone={onClose} /></div>;
}
