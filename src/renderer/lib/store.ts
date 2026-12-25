import { useSyncExternalStore } from 'react';

/** The smallest store that works outside and inside React. */
export class Store<S extends object> {
  private listeners = new Set<() => void>();
  constructor(private state: S) {}
  get = (): S => this.state;
  set(change: Partial<S>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((run) => run());
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
}

export const useStore = <S extends object>(store: Store<S>): S => useSyncExternalStore(store.subscribe, store.get);
