const DAY_MS = 24 * 60 * 60 * 1000;

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function parts(date: Date, timezone: string): DateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const values = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** Offset between the wall-clock value in `timezone` and UTC at `date`. */
function offsetMs(date: Date, timezone: string): number {
  const local = parts(date, timezone);
  const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, 0);
  const utcMinute = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    0,
  );
  return asUtc - utcMinute;
}

export function localDateKey(date: Date, timezone: string): string {
  const local = parts(date, timezone);
  return `${local.year.toString().padStart(4, '0')}-${local.month
    .toString()
    .padStart(2, '0')}-${local.day.toString().padStart(2, '0')}`;
}

export function startOfLocalDay(date: Date, timezone: string): Date {
  const offset = offsetMs(date, timezone);
  const shifted = new Date(date.getTime() + offset);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset,
  );
}

export function startOfLocalWeek(date: Date, timezone: string): Date {
  const start = startOfLocalDay(date, timezone);
  const local = parts(start, timezone);
  const weekday = new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  return new Date(start.getTime() - daysSinceMonday * DAY_MS);
}

export function trendDateKeys(now: Date, timezone: string, days = 14): string[] {
  const start = startOfLocalDay(now, timezone);
  const local = parts(start, timezone);
  const today = Date.UTC(local.year, local.month - 1, local.day);
  const base = today - (days - 1) * DAY_MS;
  return Array.from({ length: days }, (_, index) =>
    localDateKey(new Date(base + index * DAY_MS), 'UTC'),
  );
}

export function startOfTrend(now: Date, timezone: string, days = 14): Date {
  return new Date(startOfLocalDay(now, timezone).getTime() - (days - 1) * DAY_MS);
}
