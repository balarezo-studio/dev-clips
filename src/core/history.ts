/** Undo and redo. Immutable, so any state library can hold it. */
export interface History<T> { past: T[]; present: T; future: T[]; gesture: string | null }

const LIMIT = 200;

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], gesture: null });

/** Changes that share a `gesture` (one drag, one stretch of typing) become a single undo step. */
export function commit<T>(history: History<T>, next: T, gesture: string | null = null): History<T> {
  if (next === history.present) return history;
  if (gesture !== null && gesture === history.gesture) return { ...history, present: next, future: [] };
  return { past: [...history.past, history.present].slice(-LIMIT), present: next, future: [], gesture };
}

/** Changes every step at once, for what undo must not take back. */
export const mapHistory = <T>({ past, present, future, gesture }: History<T>, change: (value: T) => T): History<T> => ({ past: past.map(change), present: change(present), future: future.map(change), gesture });

export const endGesture = <T>(history: History<T>): History<T> => (history.gesture === null ? history : { ...history, gesture: null });

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future], gesture: null };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future, gesture: null };
}
