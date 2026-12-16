import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { FilterJob } from '../imageFilterWorker.ts';

const WORKER_URL = new URL('../imageFilterWorker.ts', import.meta.url);

/** Heap cap for one filter run: a 4000×4000 RGBA image is ~64 MB, Jimp keeps a few copies. */
const WORKER_HEAP_MB = 512;

/** Leaves a core for the main thread and keeps total filter memory bounded. */
const MAX_CONCURRENT_FILTERS = Math.max(1, Math.min(4, availableParallelism() - 1));

let running = 0;
const waiting: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (running < MAX_CONCURRENT_FILTERS) {
    running++;
    return;
  }
  // The slot is handed over directly by releaseSlot, so `running` stays unchanged
  await new Promise<void>(resolve => waiting.push(resolve));
}

function releaseSlot(): void {
  const next = waiting.shift();
  if (next) next();
  else running--;
}

function runWorker(job: FilterJob): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_URL, {
      workerData: job,
      resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB }
    });
    let finished = false;
    worker.once('message', () => {
      finished = true;
      resolve();
    });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (!finished) reject(new Error(`Image filter worker exited with code ${code}`));
    });
  });
}

/** Applies a filter to the file in place on a worker thread; rejects if the worker fails. */
export async function applyFilterInWorker(job: FilterJob): Promise<void> {
  await acquireSlot();
  try {
    await runWorker(job);
  } finally {
    releaseSlot();
  }
}
