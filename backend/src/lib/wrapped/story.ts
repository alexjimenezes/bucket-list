import { Season, completionDay, localDay } from './dates';

const MAX_SEASON_PHOTOS = 3;
const MAX_REEL_PHOTOS = 8;
const MIN_SEASON_DREAMS = 2;

export interface StoryMember {
  userId: string;
  role: string;
  joinedAt: Date;
}

export interface CompletedItem {
  id: string;
  text: string;
  completedAt: Date;
  completedById: string | null;
  imageKey: string | null;
  members: StoryMember[];
}

export interface StoryInput {
  userId: string;
  completed: CompletedItem[];
  /** When each dream on the user's lists was added */
  addedAt: Date[];
  /** Oldest unfinished dreams first */
  waiting: { id: string; text: string }[];
}

export interface StoryPhoto {
  itemId: string;
  text: string;
  day: string;
  imageKey: string;
}

export interface Story {
  year: number;
  phase: Season['phase'];
  quiet: boolean;
  stars: { id: string; day: string }[];
  total: number;
  includesGroup: boolean;
  season: { month: number; count: number; photos: StoryPhoto[] } | null;
  reel: StoryPhoto[];
  planted: number;
  waiting: { id: string; text: string }[];
}

/**
 * Whether a completed dream belongs in this user's year. Someone who joined a
 * list later does not inherit what the group did before, unless they ticked it.
 */
function countsFor(userId: string, item: CompletedItem, day: string, tz: string): boolean {
  const member = item.members.find((m) => m.userId === userId);
  if (!member) return false;
  return (
    member.role === 'owner' ||
    item.completedById === userId ||
    day >= localDay(member.joinedAt, tz)
  );
}

/** Up to `max` entries spread evenly across the list, first and last included */
function spread<T>(list: T[], max: number): T[] {
  if (list.length <= max) return list;
  return Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))]);
}

export function buildStory(input: StoryInput, { year, phase }: Season, tz: string): Story {
  const inYear = (day: string) => day.startsWith(`${year}-`);

  const dreams = input.completed
    .map((item) => ({ ...item, day: completionDay(item.completedAt, tz) }))
    .filter((item) => inYear(item.day) && countsFor(input.userId, item, item.day, tz))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        a.completedAt.getTime() - b.completedAt.getTime() ||
        a.id.localeCompare(b.id)
    );

  const photosOf = (items: typeof dreams): StoryPhoto[] =>
    items.flatMap(({ id, text, day, imageKey }) =>
      imageKey ? [{ itemId: id, text, day, imageKey }] : []
    );

  const months = Array.from({ length: 12 }, (_, i) => {
    const items = dreams.filter((d) => Number(d.day.slice(5, 7)) === i + 1);
    return { month: i + 1, count: items.length, photos: photosOf(items) };
  });
  // Most dreams, then most photos, then the later month
  const best = months.reduce((a, b) =>
    b.count > a.count || (b.count === a.count && b.photos.length >= a.photos.length) ? b : a
  );
  const season =
    best.count >= MIN_SEASON_DREAMS
      ? { ...best, photos: spread(best.photos, MAX_SEASON_PHOTOS) }
      : null;

  // The reel never repeats a photo already shown with the season
  const shown = new Set(season?.photos.map((p) => p.itemId));
  const reel = spread(
    photosOf(dreams).filter((p) => !shown.has(p.itemId)),
    MAX_REEL_PHOTOS
  );

  return {
    year,
    phase,
    quiet: dreams.length === 0,
    stars: dreams.map(({ id, day }) => ({ id, day })),
    total: dreams.length,
    includesGroup: dreams.some((d) => d.members.length > 1),
    season,
    reel,
    planted: input.addedAt.filter((date) => inYear(localDay(date, tz))).length,
    waiting: input.waiting,
  };
}
