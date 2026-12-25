declare module '@updater/adapters/electron-main.mjs' {
  export interface Engine {
    portable: boolean;
    run(command: string, args: string[], onEvent: (event: { event: string; [key: string]: unknown }) => void): { done: Promise<unknown>; stop: () => void };
  }
  export function createEngine(app: { execPath: string; portableFile?: string }): Engine;
}
