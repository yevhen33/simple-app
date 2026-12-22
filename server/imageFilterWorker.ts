import { parentPort, workerData } from 'node:worker_threads';
import { createJimp } from '@jimp/core';
import webp from '@jimp/wasm-webp';
import { defaultFormats, defaultPlugins } from 'jimp';
import { imageFilters, type ImageFilterName } from './imageFilters.ts';

export interface FilterJob {
  filePath: string;
  /** Where to write the result; the extension selects the format. */
  outputPath: string;
  filter: ImageFilterName;
}

/** What the worker answers; "unreadable" is about the file, anything thrown is our fault. */
export type FilterResult = { status: 'done' } | { status: 'unreadable'; reason: string };

// The ready-made Jimp has no WebP, which uploads allow
const Jimp = createJimp({ formats: [...defaultFormats, webp], plugins: defaultPlugins });

const report = (result: FilterResult): void => parentPort?.postMessage(result);

// Runs off the main thread: Jimp is pure JS and would block every other request
const { filePath, outputPath, filter } = workerData as FilterJob;
const image = await Jimp.read(filePath).catch((err: unknown) => {
  report({ status: 'unreadable', reason: String(err) });
  return null;
});
if (image) {
  imageFilters[filter](image);
  await image.write(outputPath as `${string}.${string}`);
  report({ status: 'done' });
}
