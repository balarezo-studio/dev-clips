// Electron, main process: starts the engine. The preload passes `run` and its events to the window.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';

/** @param {{ execPath: string, portableFile?: string }} app execPath: process.execPath. portableFile: process.env.PORTABLE_EXECUTABLE_FILE */
export function createEngine({ execPath, portableFile }) {
  const folder = dirname(execPath);
  const base = ['--state', join(folder, 'updater.json'), '--pid', String(process.pid), ...(portableFile ? ['--file', portableFile] : [])];
  return {
    portable: !!portableFile,
    run(command, args, onEvent) {
      const child = spawn(join(folder, 'studio-updater.exe'), [command, ...base, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      let rest = '';
      child.stdout.setEncoding('utf8').on('data', (text) => {
        const lines = (rest + text).split(/\r?\n/);
        rest = lines.pop();
        for (const line of lines) if (line) onEvent(JSON.parse(line));
      });
      return {
        done: new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); }),
        stop: () => child.kill(),
      };
    },
  };
}
