import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Bridge, Result } from '@shared/api';

const bridge: Bridge = {
  async call(channel, ...args) {
    const result = (await ipcRenderer.invoke(channel, ...args)) as Result<never>;
    if (!result.ok) throw new Error(result.message);
    return result.value;
  },
  on(channel, listener) {
    const handler = (_: unknown, value: unknown) => listener(value as never);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.off(channel, handler);
  },
  signal: (channel, value) => ipcRenderer.send(channel, value),
  pathOf: (file) => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld('bridge', bridge);
