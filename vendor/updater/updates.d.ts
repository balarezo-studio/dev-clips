export interface LegalText { terms: string; privacy: string }
export interface Legal { version: string; en: LegalText; es?: LegalText }
export type UpdateEvent = { event: string; [key: string]: unknown };
export interface UpdatesHost {
  /** Name and version of the app, as the person reads them. */
  app: string;
  version: string;
  /** 'en' or 'es'. English when missing. */
  lang?: () => string;
  /** 'dark' or 'light'. The one of Windows when missing. */
  theme?: () => string;
  /** Starts studio-updater.exe and gives each line of its output. The adapters do it. */
  run: (command: string, args: string[], onEvent: (event: UpdateEvent) => void) => { done: Promise<unknown>; stop: () => void };
  /** Closes the whole app, saving first what it has to save. */
  quit: () => void;
  /** Keeps the version of the terms that the person accepted. */
  onAccept?: (legalVersion: string) => void;
  openDownloadPage?: () => void;
}
export interface Updates {
  check: () => Promise<void>;
  start: () => Promise<void>;
  openLegal: (legal: Legal, tab?: 'terms' | 'privacy') => void;
  askConsent: (legal: Legal) => Promise<boolean>;
}
export function createUpdates(host: UpdatesHost): Updates;
