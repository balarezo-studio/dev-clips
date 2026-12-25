/** electron-builder leaves elevate.exe in the unpacked app for the portable, which cannot be told not to. The app does not use it and
 *  no installed copy has it, so with it every update would download the whole runtime. */
import { rmSync } from 'node:fs';

rmSync(new URL('../dist/win-unpacked/resources/elevate.exe', import.meta.url), { force: true });
