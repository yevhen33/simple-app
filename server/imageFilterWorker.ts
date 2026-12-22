import { parentPort, workerData } from 'node:worker_threads';
import { Jimp } from 'jimp';
import { imageFilters, type ImageFilterName } from './imageFilters.ts';

export interface FilterJob {
  filePath: string;
  /** Where to write the result; the extension selects the format. */
  outputPath: string;
  filter: ImageFilterName;
}

// Runs off the main thread: Jimp is pure JS and would block every other request
const { filePath, outputPath, filter } = workerData as FilterJob;
const image = await Jimp.read(filePath);
imageFilters[filter](image);
await image.write(outputPath as `${string}.${string}`);
parentPort?.postMessage('done');
