import { useEffect, useRef, useState, type RefObject } from 'react';

export function useSize<T extends HTMLElement>(): [RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

/** Largest box with this shape that fits. */
export function fit(aspect: number, { width, height }: { width: number; height: number }) {
  const w = Math.floor(Math.min(width, height * aspect));
  return { width: w, height: Math.floor(w / aspect) };
}

/** Follows a drag outside the element until the button is released. */
export function drag(move: (event: PointerEvent) => void, end?: (event: PointerEvent) => void): void {
  const up = (event: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    end?.(event);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
