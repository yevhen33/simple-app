const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Short relative time, e.g. "3d. ago", "5h. ago", "12m. ago" or "now". */
export function getTimeDiff(date: string | Date, now: number = Date.now()): string {
  const time = now - new Date(date).getTime();
  const days = Math.floor(time / DAY);
  const hours = Math.floor((time / HOUR) % 24);
  const minutes = Math.floor((time / MINUTE) % 60);

  if (days > 0) return `${days}d. ago`;
  if (hours > 0) return `${hours}h. ago`;
  if (minutes > 0) return `${minutes}m. ago`;
  return 'now';
}
