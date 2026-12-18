export type Phase = 'back' | 'up';

export interface Season {
  /** The year being looked back on */
  year: number;
  /** 'back' until 31 December, 'up' from 1 January */
  phase: Phase;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Calendar day (YYYY-MM-DD) of an instant in a time zone */
export function localDay(date: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Day a dream was completed. Dates chosen in the date picker are stored as
 * midnight UTC and mean that calendar day everywhere; real ticks are instants.
 */
export function completionDay(completedAt: Date, tz: string): string {
  const iso = completedAt.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : localDay(completedAt, tz);
}

/** The wrap up is open from 18 December to 14 January, in the user's time zone */
export function getSeason(now: Date, tz: string): Season | null {
  const day = localDay(now, tz);
  const year = Number(day.slice(0, 4));
  const monthDay = day.slice(5);

  if (monthDay >= '12-18') return { year, phase: 'back' };
  if (monthDay <= '01-14') return { year: year - 1, phase: 'up' };
  return null;
}

/** UTC range covering a calendar year in every time zone; filter by day afterwards */
export function yearQueryRange(year: number): { gte: Date; lt: Date } {
  return {
    gte: new Date(Date.UTC(year - 1, 11, 31)),
    lt: new Date(Date.UTC(year + 1, 0, 2)),
  };
}
