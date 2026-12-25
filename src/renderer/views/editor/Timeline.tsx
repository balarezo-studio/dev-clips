import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { preciseClock } from '@core/format';
import { clipLength, clipTimeOf, pieceLength } from '@core/timeline';
import type { Project } from '@core/model';
import { Button, Icon, Key, Pin } from '../../components/ui';
import { drag, useSize } from '../../lib/hooks';
import { useStore } from '../../lib/store';
import type { EditorSession } from '../../state/editor';
import { cropStyle, stripAt } from './crop';

const GAP = 6, MIN_WIDTH = 30, THUMB = 140;

interface Slot { left: number; width: number; start: number; seconds: number }

/** Every piece stays wide enough to click, however short it is. */
export function layout(project: Project, available: number): Slot[] {
  const total = clipLength(project);
  const room = available - GAP * (project.pieces.length - 1);
  const natural = project.pieces.map((p) => Math.max(MIN_WIDTH, (pieceLength(p) / total) * room));
  const spare = Math.max(0, natural.reduce((a, b) => a + b, 0) - room);
  const wide = natural.reduce((sum, w) => sum + (w - MIN_WIDTH), 0) || 1;
  let left = 0, start = 0;
  return project.pieces.map((p, i) => {
    const width = natural[i]! - Math.min(1, spare / wide) * (natural[i]! - MIN_WIDTH);
    const slot = { left, width, start, seconds: pieceLength(p) };
    left += width + GAP; start += slot.seconds;
    return slot;
  });
}

const xOf = (slots: Slot[], time: number) => { const s = slots.findLast((slot) => time >= slot.start - 1e-6) ?? slots[0]!; return s.left + Math.min(1, (time - s.start) / s.seconds) * s.width; };
const timeAt = (slots: Slot[], x: number) => { const s = slots.findLast((slot) => x >= slot.left) ?? slots[0]!; return s.start + Math.min(1, Math.max(0, (x - s.left) / s.width)) * s.seconds; };

export function Timeline({ session }: { session: EditorSession }) {
  const { mode, pieceId } = useStore(session);
  const { time } = useStore(session.player);
  const [box, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const { project } = session;
  const slots = layout(project, width || 1000);
  const x = (event: { clientX: number }) => event.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft;

  const scrub = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    session.player.pause();
    const seek = (e: { clientX: number }) => { const t = timeAt(slots, x(e)); session.player.seek(t); if (mode !== 'cut') session.selectAt(t); };
    seek(event);
    drag(seek);
  };
  const press = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    if (mode === 'cut') { setHover(null); session.cut(timeAt(slots, x(event))); } else scrub(event);
  };
  const selected = slots[project.pieces.findIndex((p) => p.id === pieceId)];

  return (
    <div className={`timeline ${mode}`}>
      <div className="timeline-inner" ref={box}>
        <div className="ruler" data-testid="ruler" title="Drag to move through the video" onPointerDown={scrub} />
        <div className="strip" data-testid="strip" onPointerDown={press} onPointerMove={(e) => mode === 'cut' && setHover(x(e))} onPointerLeave={() => setHover(null)}>
          {project.pieces.map((piece, index) => {
            const slot = slots[index]!;
            const count = Math.max(1, Math.round(slot.width / THUMB));
            return (
              <div key={piece.id} className={`piece ${piece.id === pieceId ? 'selected' : ''}`} style={{ left: slot.left, width: slot.width }}>
                {Array.from({ length: count }, (_, i) => <i key={i} style={{ backgroundImage: `url("${stripAt(session, piece.start + ((i + 0.5) / count) * slot.seconds)}")`, ...cropStyle(piece.framing) }} />)}
                <button type="button" className="tag" title="Select this piece" aria-pressed={piece.id === pieceId} onPointerDown={(e) => e.stopPropagation()} onClick={() => session.selectPiece(piece.id)}>
                  {index + 1}{mode !== 'cut' && slot.width > 120 && ` · ${piece.framing.zoom > 1 ? `${piece.framing.zoom.toFixed(1)}×` : 'Full picture'}`}
                </button>
              </div>);
          })}
          {project.marks.map((mark, i) => <Marker key={`m${i}`} session={session} slots={slots} source={mark} number={i + 1} hollow />)}
          {project.notes.map((note, i) => <Marker key={note.id} session={session} slots={slots} source={note.time} number={i + 1} />)}
          {hover !== null && <div className="cut-line" style={{ left: hover }}><Icon name="cut" size={16} /></div>}
        </div>
        <div className="playhead" style={{ left: xOf(slots, time) }}><span className="playhead-grip" /></div>
        {mode === 'cut' && selected && project.pieces.length > 1 && (
          <div className="bubble" style={{ left: Math.min(Math.max(94, selected.left + selected.width / 2), Math.max(94, width - 94)) }}><Button icon="trash" onClick={() => session.deleteSelected()}>Delete piece</Button><Key>Del</Key></div>)}
      </div>
    </div>
  );
}

function Marker({ session, slots, source, number, hollow }: { session: EditorSession; slots: Slot[]; source: number; number: number; hollow?: boolean }) {
  const index = session.project.pieces.findIndex((p) => source >= p.start && source < p.end);
  if (index < 0) return null;
  const time = clipTimeOf(session.project, { index, source });
  return (
    <button type="button" className="marker" style={{ left: xOf(slots, time) }} aria-label={`${hollow ? 'Mark' : 'Note'} ${number} at ${preciseClock(time)}`} title={hollow ? 'Marked while recording' : 'Note'}
      onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (!hollow) session.setMode('note'); session.goToSource(source); }}><Pin number={number} hollow={hollow} /></button>
  );
}
