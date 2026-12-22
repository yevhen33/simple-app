import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { FilterJob, FilterResult } from '../imageFilterWorker.ts';
import { HttpError } from './httpError.ts';
import { logger } from './logger.ts';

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
    worker.once('message', (result: FilterResult) => {
      finished = true;
      if (result.status === 'done') {
        resolve();
        return;
      }
      logger.warn({ reason: result.reason }, 'An image could not be decoded for a filter');
      reject(new HttpError(400, 'This image cannot be edited'));
    });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (!finished) reject(new Error(`Image filter worker exited with code ${code}`));
    });
  });
}

/**
 * Applies a filter to the file on a worker thread; rejects if the worker fails.
 * The result replaces the file in one step, so nobody is served a half-written image
 * and a crash leaves the old one intact.
 */
export async function applyFilterInWorker({
  filePath,
  filter
}: Omit<FilterJob, 'outputPath'>): Promise<void> {
  // Next to the file, as rename() works only within one file system; dot files are not served
  const outputPath = path.join(
    path.dirname(filePath),
    `.filter-${randomUUID()}${path.extname(filePath)}`
  );
  await acquireSlot();
  try {
    await runWorker({ filePath, outputPath, filter });
    await rename(outputPath, filePath);
  } catch (error) {
    await rm(outputPath, { force: true });
    throw error;
  } finally {
    releaseSlot();
  }
}
