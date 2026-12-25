import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import * as edit from '@core/commands';
import { clampFraming, framingRect, MAX_ZOOM, type Framing, type Point, type Shape } from '@core/model';
import { drawNote, type Drawing } from '../../lib/drawNote';
import { drag, fit, useSize } from '../../lib/hooks';
import { useStore } from '../../lib/store';
import type { EditorSession } from '../../state/editor';

export function Stage({ session }: { session: EditorSession }) {
  const { mode } = useStore(session);
  const { holding } = useStore(session.player);
  const [box, area] = useSize<HTMLDivElement>();
  const video = useRef<HTMLVideoElement>(null);
  const mic = useRef<HTMLAudioElement>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const { source, notes } = session.project;
  const size = fit(source.width / source.height, area);
  const piece = session.here().piece;
  const framing = mode === 'frame' ? null : piece.framing;
  const view = framingRect(framing ?? { zoom: 1, cx: 0.5, cy: 0.5 });

  useEffect(() => { session.player.attach(video.current, mic.current); return () => session.player.attach(null, null); }, [session]);

  const note = mode === 'frame' ? null : holding ? notes.find((n) => n.id === holding) ?? null : session.noteHere();
  const shown: Drawing[] = mode === 'frame' ? [] : [...session.graphicsHere(), ...(note ? [note] : []), ...(draft ? [{ shapes: [draft], label: { text: '', at: null, size: 1 } }] : [])];

  const point = (event: { clientX: number; clientY: number }): Point => {
    const r = video.current!.parentElement!.parentElement!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return { x: view.x + clamp((event.clientX - r.left) / r.width) * view.w, y: view.y + clamp((event.clientY - r.top) / r.height) * view.h };
  };

  const draw = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    session.player.pause();
    const { tool } = session.get();
    const from = point(event);
    if (tool === 'text') {
      const selected = session.graphic();
      const place = (to: Point, fresh = false) => mode === 'graphic' ? session.editGraphic((id) => edit.moveLabel(id, to), 'label', fresh) : session.editNote((id) => edit.moveLabel(id, to), 'label');
      // A selected graphic that is not on the picture stays as it is.
      place(from, !selected || !session.graphicsHere().includes(selected));
      drag((e) => place(point(e)), () => { session.endGesture(); document.getElementById('markup-text')?.focus(); });
      return;
    }
    const scale = view.w;
    const points = [from];
    let shape: Shape | null = null;
    const build = (to: Point): Shape => tool === 'arrow' ? { kind: 'arrow', from, to, size: scale }
      : tool === 'ellipse' ? { kind: 'ellipse', center: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, rx: Math.abs(to.x - from.x) / 2, ry: Math.abs(to.y - from.y) / 2, size: scale }
        : { kind: 'pencil', points: [...points], size: scale };
    drag((e) => {
      const to = point(e), last = points.at(-1)!;
      if (Math.hypot(to.x - last.x, to.y - last.y) > 0.003 * scale) points.push(to);
      // A click without a drag draws nothing.
      if (shape || Math.hypot(to.x - from.x, to.y - from.y) > 0.01 * scale) setDraft((shape = build(to)));
    }, () => { setDraft(null); if (shape) session.addShape(shape); });
  };

  return (
    <div className="stage-area" ref={box}>
      <div className="stage" style={size} data-testid="stage">
        <div className="picture" style={{ transform: `scale(${1 / view.w}) translate(${-view.x * 100}%, ${-view.y * 100}%)` }}>
          <video ref={video} src={session.media.video} crossOrigin="anonymous" preload="auto" disablePictureInPicture onContextMenu={(e) => e.preventDefault()} />
        </div>
        {session.media.mic && <audio ref={mic} src={session.media.mic} preload="auto" />}
        {shown.length > 0 && size.width > 0 && <Drawings drawings={shown} view={view} {...size} />}
        {(mode === 'note' || mode === 'graphic') && !holding && <div className="draw-area" data-testid="draw" onPointerDown={draw} />}
        {mode === 'frame' && <FrameBox session={session} pieceId={piece.id} framing={piece.framing} {...size} />}
      </div>
    </div>
  );
}

interface DrawingsProps { drawings: Drawing[]; view: ReturnType<typeof framingRect>; width: number; height: number }

const sameDrawings = (a: DrawingsProps, b: DrawingsProps) => a.width === b.width && a.height === b.height && a.view.x === b.view.x && a.view.y === b.view.y && a.view.w === b.view.w
  && a.drawings.length === b.drawings.length && a.drawings.every((d, i) => d === b.drawings[i]);

/** The stage renders on every frame while it plays; this only when the drawings change. */
const Drawings = memo(function Drawings({ drawings, view, width, height }: DrawingsProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current!;
    const ratio = window.devicePixelRatio;
    let live = true;
    const paint = () => {
      if (!live) return;
      target.width = Math.round(width * ratio); target.height = Math.round(height * ratio);
      const ctx = target.getContext('2d')!;
      for (const drawing of drawings) drawNote(ctx, drawing, view, target.width, target.height);
    };
    paint();
    if (!document.fonts.check('700 20px Inter')) void document.fonts.load('700 20px Inter').then(paint);
    return () => { live = false; };
  });
  return <canvas ref={canvas} className="note-canvas" />;
}, sameDrawings);

const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;

function FrameBox({ session, pieceId, framing, width, height }: { session: EditorSession; pieceId: string; framing: Framing; width: number; height: number }) {
  const r = framingRect(framing);
  const change = (next: Framing) => session.apply(edit.setFraming(pieceId, next), `frame:${pieceId}`);
  const begin = (event: ReactPointerEvent) => { event.stopPropagation(); event.preventDefault(); session.player.pause(); };

  const move = (event: ReactPointerEvent) => {
    begin(event);
    const { clientX, clientY } = event;
    drag((e) => change({ ...framing, cx: framing.cx + (e.clientX - clientX) / width, cy: framing.cy + (e.clientY - clientY) / height }), session.endGesture);
  };
  /** The opposite corner stays where it is. */
  const resize = (cornerX: 0 | 1, cornerY: 0 | 1) => (event: ReactPointerEvent) => {
    begin(event);
    const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
    const fixed = { x: r.x + (cornerX ? 0 : r.w), y: r.y + (cornerY ? 0 : r.h) };
    drag((e) => {
      const dx = Math.abs((e.clientX - bounds.left) / width - fixed.x), dy = Math.abs((e.clientY - bounds.top) / height - fixed.y);
      const room = Math.min(cornerX ? 1 - fixed.x : fixed.x, cornerY ? 1 - fixed.y : fixed.y);
      const size = Math.max(1 / MAX_ZOOM, Math.min(room, Math.max(dx, dy)));
      change(clampFraming({ zoom: 1 / size, cx: fixed.x + (cornerX ? size : -size) / 2, cy: fixed.y + (cornerY ? size : -size) / 2 }));
    }, session.endGesture);
  };

  const px = { left: r.x * width, top: r.y * height, width: r.w * width, height: r.h * height };
  return (
    <div className="frame-layer">
      <div className="frame-box" data-testid="frame-box" style={px} onPointerDown={move}><span className="frame-hint">{framing.zoom > 1 ? 'Drag to move or resize' : 'Drag a corner to zoom in'}</span></div>
      {CORNERS.map(([x, y]) => <i key={`${x}${y}`} className="handle" data-testid={`handle-${x}${y}`} style={{ left: px.left + x * px.width, top: px.top + y * px.height, cursor: x === y ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={resize(x, y)} />)}
    </div>
  );
}
