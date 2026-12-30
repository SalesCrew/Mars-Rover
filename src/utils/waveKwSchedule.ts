// Selling days of a Vorbesteller wave are stored as calendar weeks without a
// year ("KW01" + ["MO", "DI"]). The wave editor creates them as ISO 8601 weeks.
// The year of each week comes from the wave's own start and end date: a week
// belongs to the ISO year in which it lies inside (or nearest to) that range.
// "Today" is the calendar day in Europe/Vienna.

export type KwDay = { kw: string | null; days: string[] | null };
export type KwSellStatus = 'before' | 'active' | 'after';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_OFFSET: Record<string, number> = { MO: 0, DI: 1, MI: 2, DO: 3, FR: 4, SA: 5, SO: 6 };

export const viennaDate = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Vienna',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

const parseDate = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(time) ? null : time;
};

const formatDate = (time: number): string => new Date(time).toISOString().slice(0, 10);

const mondayOffset = (time: number): number => (new Date(time).getUTCDay() + 6) % 7;

const isoYearOf = (time: number): number =>
  new Date(time + (3 - mondayOffset(time)) * DAY_MS).getUTCFullYear();

// Monday of ISO week `week` in ISO year `year`, or null if that year has no such week.
const isoWeekMonday = (year: number, week: number): number | null => {
  const jan4 = Date.UTC(year, 0, 4);
  const monday = jan4 - mondayOffset(jan4) * DAY_MS + (week - 1) * 7 * DAY_MS;
  return isoYearOf(monday) === year ? monday : null;
};

export const extractKwNumber = (kw: unknown): number | null => {
  if (typeof kw !== 'string') return null;
  const match = /(\d+)/.exec(kw);
  if (!match) return null;
  const week = parseInt(match[1], 10);
  return week >= 1 && week <= 53 ? week : null;
};

const resolveWeekMonday = (week: number, from: number, to: number): number | null => {
  let best: number | null = null;
  let bestGap = Infinity;
  for (let year = isoYearOf(from) - 1; year <= isoYearOf(to) + 1; year++) {
    const monday = isoWeekMonday(year, week);
    if (monday === null) continue;
    const sunday = monday + 6 * DAY_MS;
    const gap = sunday < from ? from - sunday : monday > to ? monday - to : 0;
    if (gap < bestGap) {
      best = monday;
      bestGap = gap;
    }
  }
  return best;
};

// All selling days of the wave as sorted YYYY-MM-DD strings.
export const kwSellDates = (
  kwDays: KwDay[] | null | undefined,
  startDate: unknown,
  endDate: unknown,
  now: Date = new Date(),
): string[] => {
  if (!kwDays || kwDays.length === 0) return [];
  const today = parseDate(viennaDate(now)) as number;
  const start = parseDate(startDate) ?? parseDate(endDate) ?? today;
  const end = parseDate(endDate) ?? parseDate(startDate) ?? today;
  const from = Math.min(start, end);
  const to = Math.max(start, end);

  const dates = new Set<string>();
  for (const entry of kwDays) {
    const week = extractKwNumber(entry?.kw);
    if (week === null) continue;
    const monday = resolveWeekMonday(week, from, to);
    if (monday === null) continue;
    for (const day of entry.days || []) {
      const offset = DAY_OFFSET[String(day).trim().toUpperCase()];
      if (offset !== undefined) dates.add(formatDate(monday + offset * DAY_MS));
    }
  }
  return [...dates].sort();
};

// 'active' when the wave has no usable KW days, as before: the stored status then applies.
export const kwSellStatus = (
  kwDays: KwDay[] | null | undefined,
  startDate: unknown,
  endDate: unknown,
  now: Date = new Date(),
): KwSellStatus => {
  const dates = kwSellDates(kwDays, startDate, endDate, now);
  if (dates.length === 0) return 'active';
  const today = viennaDate(now);
  if (today < dates[0]) return 'before';
  if (today > dates[dates.length - 1]) return 'after';
  return 'active';
};

export const isKwSellDay = (
  kwDays: KwDay[] | null | undefined,
  startDate: unknown,
  endDate: unknown,
  now: Date = new Date(),
): boolean => kwSellDates(kwDays, startDate, endDate, now).includes(viennaDate(now));
