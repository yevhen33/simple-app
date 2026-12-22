/** The last queued operation per image; removed once nothing waits behind it. */
const queues = new Map<string, Promise<unknown>>();

/**
 * Runs operations that change the same image one after another. Without this a restore
 * during a running filter is overwritten by it, after the kept original is already gone.
 */
export async function withImageLock<T>(filePath: string, run: () => Promise<T>): Promise<T> {
  // File systems may ignore case
  const key = filePath.toLowerCase();
  const previous = queues.get(key) ?? Promise.resolve();
  // A failed operation must not block the next one
  const current = previous.then(run, run);
  queues.set(key, current);
  try {
    return await current;
  } finally {
    if (queues.get(key) === current) queues.delete(key);
  }
}
