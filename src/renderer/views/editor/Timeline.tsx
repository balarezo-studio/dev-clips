import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { preciseClock } from '@core/format';
import { clipLength, clipTimeOf, lanes, pieceLength, sourceLength, visibleGraphics, type Span } from '@core/timeline';
import { setGraphicSpan } from '@core/commands';
import { MIN_GRAPHIC, type Graphic, type Project } from '@core/model';
import { Button, Icon, Key, Pin } from '../../components/ui';
import { drag, useSize } from '../../lib/hooks';
import { useStore } from '../../lib/store';
import type { EditorSession } from '../../state/editor';
import { cropStyle, stripAt } from './crop';
import { PieceMenu, speedName } from './PieceActions';

const GAP = 6, MIN_WIDTH = 30, THUMB = 140, ROW = 28, SNAP = 7;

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
  const { mode, pieceId, cutId, dropId } = useStore(session);
  const { time } = useStore(session.player);
  const [box, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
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
  const graphics = visibleGraphics(project), rows = lanes(graphics);
  const showGraphics = graphics.length > 0 || mode === 'graphic';
  const { music } = project;
  const selected = slots[project.pieces.findIndex((p) => p.id === pieceId)];

  return (
    <div className={`timeline ${mode}`} style={{ '--graphics': showGraphics ? '58px' : '0px', '--music': music ? '32px' : '0px' } as CSSProperties}>
      <div className="timeline-inner" ref={box}>
        <div className="ruler" data-testid="ruler" title="Drag to move through the video" onPointerDown={scrub} />
        <div className="strip" data-testid="strip" onPointerDown={press} onPointerMove={(e) => mode === 'cut' && setHover(x(e))} onPointerLeave={() => setHover(null)}>
          {project.pieces.map((piece, index) => {
            const slot = slots[index]!;
            const count = Math.max(1, Math.round(slot.width / THUMB));
            return (
              <div key={piece.id} className={`piece ${piece.id === pieceId ? 'selected' : ''}`} style={{ left: slot.left, width: slot.width }} onContextMenu={(e) => { e.preventDefault(); session.player.pause(); session.set({ pieceId: piece.id }); setMenu({ id: piece.id, x: e.clientX, y: e.clientY }); }}>
                <span className="badges">{piece.speed !== 1 && <span className="speed-badge" title={speedName(piece.speed)}>{piece.speed}×</span>}{piece.muted && <span className="muted-badge" title="This piece has no sound"><Icon name="silent" size={14} />{slot.width > 150 && 'Muted'}</span>}</span>
                {Array.from({ length: count }, (_, i) => <i key={i} style={{ backgroundImage: `url("${stripAt(session, piece.start + ((i + 0.5) / count) * sourceLength(piece))}")`, ...cropStyle(piece.framing) }} />)}
                <button type="button" className="tag" title="Select this piece" aria-pressed={piece.id === pieceId} onPointerDown={(e) => e.stopPropagation()} onClick={() => session.selectPiece(piece.id)}>
                  {index + 1}{mode === 'frame' && slot.width > 120 && ` · ${piece.framing.zoom > 1 ? `${piece.framing.zoom.toFixed(1)}×` : 'Full picture'}`}
                </button>
              </div>);
          })}
          {mode !== 'cut' && mode !== 'transition' && project.pieces.map((p, i) => i > 0 && p.into && <button key={`t${p.id}`} type="button" className="cut-mark" style={{ left: slots[i]!.left - GAP / 2 }} title="Change the transition" aria-label={`Transition between ${i} and ${i + 1}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => { session.setMode('transition'); session.selectCut(p.id); }}><Icon name="transition" size={14} /></button>)}
          {mode === 'transition' && project.pieces.map((p, i) => i > 0 && <button key={`t${p.id}`} type="button" data-cut={p.id} className={`cut-spot ${p.into ? 'used' : ''} ${dropId === p.id ? 'over' : ''} ${dropId !== null ? 'waiting' : ''}`} style={{ left: slots[i]!.left - GAP / 2 }} aria-pressed={cutId === p.id} aria-label={`Cut between ${i} and ${i + 1}`} title={p.into ? 'Change this transition' : 'Put a transition here'} onPointerDown={(e) => e.stopPropagation()} onClick={() => session.selectCut(p.id)}><Icon name={p.into ? 'transition' : 'plus'} size={20} /></button>)}
          {project.marks.map((mark, i) => <Marker key={`m${i}`} session={session} slots={slots} source={mark} number={i + 1} hollow />)}
          {project.notes.map((note, i) => <Marker key={note.id} session={session} slots={slots} source={note.time} number={i + 1} hold={note.hold} />)}
          {hover !== null && <div className="cut-line" style={{ left: hover }}><Icon name="cut" size={16} /></div>}
        </div>
        {showGraphics && (
          <div className="graphics" data-testid="graphics" onPointerDown={(e) => { session.selectGraphic(null); scrub(e); }}>
            {!graphics.length && <small className="graphics-hint">Draw on the picture. Each graphic is a block here: drag it to move it, or an end to stretch it.</small>}
            {graphics.map((g, i) => <Block key={g.graphic.id} session={session} slots={slots} span={g} graphic={g.graphic} row={rows[i]!} timeOf={(e) => timeAt(slots, x(e))} />)}
            <i className="graphics-end" style={{ top: Math.max(0, ...rows.map((r) => r + 1)) * ROW }} />
          </div>)}
        {music && <button type="button" className="music-row" title="Change the music" onClick={() => session.setMode('music')}><Icon name="music" size={14} /><span>{music.title}</span></button>}
        <div className="playhead" style={{ left: xOf(slots, time) }}><span className="playhead-grip" /></div>
        {mode === 'cut' && !menu && selected && project.pieces.length > 1 && (
          <div className="bubble" style={{ left: Math.min(Math.max(94, selected.left + selected.width / 2), Math.max(94, width - 94)) }}><Button icon="trash" onClick={() => session.deleteSelected()}>Delete piece</Button><Key>Del</Key></div>)}
      </div>
      {menu && <PieceMenu session={session} {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

function Marker({ session, slots, source, number, hollow, hold }: { session: EditorSession; slots: Slot[]; source: number; number: number; hollow?: boolean; hold?: number }) {
  const index = session.project.pieces.findIndex((p) => source >= p.start && source < p.end);
  if (index < 0) return null;
  const time = clipTimeOf(session.project, { index, source });
  return (
    <button type="button" className="marker" style={{ left: xOf(slots, time) }} aria-label={`${hollow ? 'Mark' : 'Note'} ${number} at ${preciseClock(time)}`} title={hollow ? 'Marked while recording' : `Note: stops the video for ${hold} s`}
      onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (!hollow) session.setMode('note'); session.goToSource(source); }}><Pin number={number} hollow={hollow} />{hold !== undefined && <span className="hold">{hold} s</span>}</button>
  );
}

/** A graphic over the video: drag it to move it, or an end to stretch it. Ends stick to the playhead. */
function Block({ session, slots, span, graphic, row, timeOf }: { session: EditorSession; slots: Slot[]; span: Span; graphic: Graphic; row: number; timeOf: (event: { clientX: number }) => number }) {
  const { graphicId } = useStore(session);
  const { from, to } = span;
  const left = xOf(slots, from), right = xOf(slots, to - 1e-3);
  const kind = graphic.shapes[0]?.kind ?? 'text';
  const text = graphic.label.text.trim() || { arrow: 'Arrow', ellipse: 'Circle', pencil: 'Drawing', text: 'Text' }[kind];

  const grab = (part: 'all' | 'from' | 'to') => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    session.player.pause();
    session.set({ mode: 'graphic' });
    session.selectGraphic(graphic.id);
    const grabbed = timeOf(event), startX = event.clientX, length = clipLength(session.project);
    const playhead = session.player.get().time;
    const stick = (time: number) => Math.abs(xOf(slots, time) - xOf(slots, playhead)) < SNAP ? playhead : time;
    let moved = false;
    drag((e) => {
      moved ||= Math.abs(e.clientX - startX) > 2;
      if (!moved) return;
      const by = timeOf(e) - grabbed;
      const shift = Math.min(length - to, Math.max(-from, by));
      const next = part === 'all' ? { from: from + shift, to: to + shift } : part === 'from' ? { from: Math.min(to - MIN_GRAPHIC, stick(from + by)), to } : { from, to: Math.max(from + MIN_GRAPHIC, stick(to + by)) };
      session.apply(setGraphicSpan(graphic.id, next), `span:${graphic.id}`);
    }, session.endGesture);
  };

  return (
    <div className={`block ${graphic.id === graphicId ? 'selected' : ''}`} data-testid="block" style={{ left, width: Math.max(18, right - left), top: row * ROW }} title={`${text}: ${preciseClock(from)} to ${preciseClock(to)}`} onPointerDown={grab('all')}>
      <i className="edge" data-testid="edge-from" onPointerDown={grab('from')} /><Icon name={kind} size={14} /><span>{text}</span><i className="edge" data-testid="edge-to" onPointerDown={grab('to')} />
    </div>
  );
}
