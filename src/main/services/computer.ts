import { cpus, totalmem } from 'node:os';
import { app } from 'electron';
import { log } from './log';

/** Processor, graphics card and memory, for the clip info. Read once. */
let computer: Promise<string> | null = null;

export const describeComputer = (): Promise<string> => (computer ??= read());

async function read(): Promise<string> {
  const parts = [cpus()[0]?.model.replace(/\(R\)|\(TM\)|CPU|@.*$/g, '').replace(/\s+/g, ' ').trim()];
  try {
    const gpu = (await app.getGPUInfo('complete')) as { gpuDevice?: { active?: boolean; deviceString?: string }[] };
    parts.push(gpu.gpuDevice?.find((d) => d.active && d.deviceString)?.deviceString ?? gpu.gpuDevice?.find((d) => d.deviceString)?.deviceString);
  } catch (error) { log('warn', 'The graphics card could not be read', error); }
  parts.push(`${Math.round(totalmem() / 2 ** 30)} GB RAM`);
  return parts.filter(Boolean).join(', ');
}
