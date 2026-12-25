// Neutralino: starts the engine through the native API of the app.
// native: { spawn(command) -> Promise<{ id }>, kill(id), onSpawned(listener) -> () => void }, where the listener
// gets the detail of each "spawnedProcess" event: { id, action: 'stdOut' | 'stdErr' | 'exit', data }.
export function createEngine({ native, program, state, pid, portableFile }) {
  const quote = (value) => (/^(--[\w-]+|\d+)$/.test(value) ? value : `"${value}"`);
  return {
    portable: !!portableFile,
    run(command, args, onEvent) {
      const words = ['--state', state, '--pid', String(pid), ...(portableFile ? ['--file', portableFile] : []), ...args];
      let id = null, rest = '', off = () => {}, stopped = false;
      const early = [];
      const done = new Promise((resolve, reject) => {
        const read = (e) => {
          if (e.id !== id) return;
          if (e.action === 'exit') { off(); return resolve(e.data); }
          if (e.action !== 'stdOut') return;
          const lines = (rest + e.data).split(/\r?\n/);
          rest = lines.pop();
          for (const line of lines) if (line) onEvent(JSON.parse(line));
        };
        // The first lines can arrive before the answer that says which process it is.
        off = native.onSpawned((e) => (id === null ? early.push(e) : read(e)));
        native.spawn(`"${program}" ${command} ${words.map(quote).join(' ')}`).then((p) => {
          id = p.id;
          early.splice(0).forEach(read);
          if (stopped) native.kill(id);
        }, (error) => { off(); reject(error); });
      });
      return { done, stop: () => { stopped = true; if (id !== null) native.kill(id); } };
    },
  };
}
