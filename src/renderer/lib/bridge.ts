import type { Bridge } from '@shared/api';

declare global { interface Window { bridge: Bridge } }

export const { call, on, signal, pathOf } = window.bridge;
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
