// Jahresabschluss: where closed years sit in newest-first lists. Pure logic,
// kept free of browser/config imports so it can be unit-tested.
import type { DataArchive } from '../services/dataArchiveService';

const viennaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' });

/** Calendar day (YYYY-MM-DD) of a date or timestamp, in Vienna time like the archive periods. */
export const archiveDayOf = (value: string | null | undefined): string | null => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : viennaDay.format(date);
};

export type ArchiveTimelineSegment<T> =
  | { kind: 'items'; items: T[] }
  | { kind: 'archive'; archive: DataArchive };

/**
 * Places each closed year where it belongs in time: entries newer than a
 * closed year stay above its row, older ones (for example last year's, which
 * stay active) go below it. The order inside each part is kept as given.
 * Entries without a usable date stay at the top.
 */
export function splitByArchives<T>(
  items: T[],
  dayOf: (item: T) => string | null | undefined,
  archives: DataArchive[],
): ArchiveTimelineSegment<T>[] {
  const ordered = [...archives].sort((a, b) => b.period_start.localeCompare(a.period_start));
  const buckets: T[][] = Array.from({ length: ordered.length + 1 }, () => []);
  for (const item of items) {
    const day = archiveDayOf(dayOf(item));
    const newerYears = day === null ? 0 : ordered.filter(a => a.period_start > day).length;
    buckets[newerYears].push(item);
  }
  const segments: ArchiveTimelineSegment<T>[] = [];
  buckets.forEach((bucket, index) => {
    if (bucket.length > 0) segments.push({ kind: 'items', items: bucket });
    if (index < ordered.length) segments.push({ kind: 'archive', archive: ordered[index] });
  });
  return segments;
}
