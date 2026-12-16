import { parentPort, workerData } from 'node:worker_threads';
import { Jimp } from 'jimp';
import { imageFilters, type ImageFilterName } from './imageFilters.ts';

export interface FilterJob {
  filePath: string;
  filter: ImageFilterName;
}

// Runs off the main thread: Jimp is pure JS and would block every other request
const { filePath, filter } = workerData as FilterJob;
const image = await Jimp.read(filePath);
imageFilters[filter](image);
await image.write(filePath as `${string}.${string}`);
parentPort?.postMessage('done');
