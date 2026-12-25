/** Connects the update window that every app of the studio shares. */
import legal from '@legal';
import { createUpdates } from '@updater/updates.js';
import type { AppInfo, UpdateCommand } from '@shared/api';
import type { App } from '../state/app';
import { call, on } from './bridge';

export function connectUpdates(app: App, info: AppInfo) {
  const updates = createUpdates({
    app: info.name, version: info.version,
    run: (command, args, onEvent) => {
      const off = on('updates:progress', onEvent);
      return { done: call('updates:run', command as UpdateCommand, args.includes('--restart')).then(onEvent).finally(off), stop: () => void call('updates:stop') };
    },
    quit: () => void app.quit(),
    onAccept: (version) => void app.change({ acceptedTerms: version }),
    openDownloadPage: () => void call('app:downloads'),
  });
  return {
    check: updates.check,
    openLegal: () => updates.openLegal(legal),
    /** The installer shows the terms. The portable asks the first time it opens. */
    async start(): Promise<void> {
      if (!info.canUpdate) return;
      if (info.portable && app.get().settings.acceptedTerms !== legal.version && !(await updates.askConsent(legal))) return;
      await updates.start();
    },
  };
}
