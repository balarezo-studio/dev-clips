import { memo, useEffect, useRef } from 'react';
import type { framingRect } from '@core/model';
import { drawNote, type Drawing } from '../../lib/drawNote';

interface DrawingsProps { drawings: Drawing[]; view: ReturnType<typeof framingRect>; width: number; height: number }

const sameDrawings = (a: DrawingsProps, b: DrawingsProps) => a.width === b.width && a.height === b.height && a.view.x === b.view.x && a.view.y === b.view.y && a.view.w === b.view.w
  && a.drawings.length === b.drawings.length && a.drawings.every((d, i) => d === b.drawings[i]);

/** The stage renders on every frame while it plays; this only when the drawings change. */
export const Drawings = memo(function Drawings({ drawings, view, width, height }: DrawingsProps) {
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
