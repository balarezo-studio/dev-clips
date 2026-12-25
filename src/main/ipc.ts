import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import type { Requests, Result, Signals } from '@shared/api';
import { UserError } from './errors';
import { log } from './services/log';

type Handlers = { [K in keyof Requests]: (...args: Parameters<Requests[K]>) => ReturnType<Requests[K]> | Promise<ReturnType<Requests[K]>> };

/** One typed table for every request. Forgetting a channel is a compile error. */
export function registerRequests(handlers: Handlers, trusted: () => BrowserWindow[]): void {
  const allowed = (event: IpcMainInvokeEvent) => trusted().some((w) => w.webContents === event.sender) && event.senderFrame === event.sender.mainFrame;
  for (const channel of Object.keys(handlers) as (keyof Requests)[]) {
    ipcMain.handle(channel, async (event, ...args): Promise<Result<unknown>> => {
      try {
        if (!allowed(event)) throw new Error(`Refused ${channel} from an unknown page`);
        return { ok: true, value: await (handlers[channel] as (...a: unknown[]) => unknown)(...args) };
      } catch (error) {
        if (error instanceof UserError) return { ok: false, message: error.message };
        log('error', channel, error);
        return { ok: false, message: 'Something went wrong. Details are in the log (Settings, Open log).' };
      }
    });
  }
}

export function onSignal<K extends keyof Signals>(channel: K, listener: (value: Signals[K]) => void): void {
  ipcMain.on(channel, (_, value) => listener(value));
}
