import { Season, completionDay, daysBetween, localDay } from './dates';

const MAX_SEASON_PHOTOS = 3;
const MAX_REEL_PHOTOS = 8;
const MIN_SEASON_DREAMS = 2;
const MIN_LIST_DREAMS = 2;
const MIN_LONG_WAIT_DAYS = 30;
const MIN_SPARK_DAYS = 1;
const MAX_CREW = 4;
const MIN_TYPE_DREAMS = 2;
const SLOW_WAIT_DAYS = 180;
const PLANTER_RATIO = 3;

export interface StoryMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  joinedAt: Date;
}

export interface CompletedItem {
  id: string;
  text: string;
  createdAt: Date;
  completedAt: Date;
  completedById: string | null;
  imageKey: string | null;
  list: { id: string; name: string };
  members: StoryMember[];
}

export interface StoryInput {
  userId: string;
  completed: CompletedItem[];
  /** Dreams added to the user's lists; personal means nobody else is on the list */
  added: { createdAt: Date; personal: boolean }[];
  /** Oldest unfinished dreams first */
  waiting: { id: string; text: string }[];
}

export interface StoryPhoto {
  itemId: string;
  text: string;
  day: string;
  imageKey: string;
}

export interface StoryWait {
  text: string;
  days: number;
}

export interface CrewMember {
  id: string;
  name: string;
  avatarUrl: string | null;
  count: number;
}

export type DreamerType = 'captain' | 'slow' | 'planter' | 'leaper';

export interface Story {
  year: number;
  phase: Season['phase'];
  quiet: boolean;
  stars: { id: string; day: string }[];
  total: number;
  includesGroup: boolean;
  longestWait: StoryWait | null;
  spark: StoryWait | null;
  /** Who shared the most completed dreams with the user, first is the closest */
  crew: CrewMember[];
  topList: { name: string; count: number; starIds: string[] } | null;
  dreamerType: DreamerType | null;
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

type Dream = CompletedItem & { day: string };

function findWaits(dreams: Dream[], tz: string) {
  // Negative waits are dreams logged after they happened, so they say nothing about waiting
  const waits = dreams
    .map(({ id, text, createdAt, day }) => ({ id, text, days: daysBetween(localDay(createdAt, tz), day) }))
    .filter((wait) => wait.days >= 0)
    .sort((a, b) => a.days - b.days);

  const longest = waits.at(-1);
  const longestWait = longest && longest.days >= MIN_LONG_WAIT_DAYS ? longest : null;
  const spark = waits.find((w) => w.days >= MIN_SPARK_DAYS && w.id !== longestWait?.id) ?? null;

  const middle = waits.length / 2;
  const medianDays =
    waits.length === 0
      ? 0
      : (waits[Math.ceil(middle) - 1].days + waits[Math.floor(middle + 1) - 1].days) / 2;

  const toWait = (wait: StoryWait | null) => wait && { text: wait.text, days: wait.days };
  return { longestWait: toWait(longestWait), spark: toWait(spark), medianDays };
}

/** Other current members, by how many dreams count for both of them and the user */
function findCrew(userId: string, dreams: Dream[], tz: string): CrewMember[] {
  const crew = new Map<string, CrewMember>();
  for (const dream of dreams) {
    for (const { userId: id, name, avatarUrl } of dream.members) {
      if (id === userId || !countsFor(id, dream, dream.day, tz)) continue;
      const member = crew.get(id) ?? { id, name, avatarUrl, count: 0 };
      member.count++;
      crew.set(id, member);
    }
  }
  return [...crew.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, MAX_CREW);
}

/** List with the most completed dreams; ties go to the one completed most recently */
function findTopList(dreams: Dream[]): Story['topList'] {
  const lists = new Map<string, { name: string; starIds: string[]; lastIndex: number }>();
  dreams.forEach((dream, index) => {
    const list = lists.get(dream.list.id) ?? { name: dream.list.name, starIds: [], lastIndex: 0 };
    list.starIds.push(dream.id);
    list.lastIndex = index;
    lists.set(dream.list.id, list);
  });
  const [top] = [...lists.values()].sort(
    (a, b) => b.starIds.length - a.starIds.length || b.lastIndex - a.lastIndex
  );
  return top && top.starIds.length >= MIN_LIST_DREAMS
    ? { name: top.name, count: top.starIds.length, starIds: top.starIds }
    : null;
}

function findDreamerType(dreams: Dream[], medianDays: number, personalAdded: number): DreamerType | null {
  if (dreams.length < MIN_TYPE_DREAMS) return null;

  const shared = dreams.filter((d) => d.members.length > 1).length;
  if (shared * 2 >= dreams.length) return 'captain';
  if (medianDays > SLOW_WAIT_DAYS) return 'slow';
  if (personalAdded >= PLANTER_RATIO * (dreams.length - shared)) return 'planter';
  return 'leaper';
}

export function buildStory(input: StoryInput, { year, phase }: Season, tz: string): Story {
  const inYear = (day: string) => day.startsWith(`${year}-`);

  const dreams: Dream[] = input.completed
    .map((item) => ({ ...item, day: completionDay(item.completedAt, tz) }))
    .filter((item) => inYear(item.day) && countsFor(input.userId, item, item.day, tz))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        a.completedAt.getTime() - b.completedAt.getTime() ||
        a.id.localeCompare(b.id)
    );

  const photosOf = (items: Dream[]): StoryPhoto[] =>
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

  const added = input.added.filter(({ createdAt }) => inYear(localDay(createdAt, tz)));
  const { longestWait, spark, medianDays } = findWaits(dreams, tz);

  return {
    year,
    phase,
    quiet: dreams.length === 0,
    stars: dreams.map(({ id, day }) => ({ id, day })),
    total: dreams.length,
    includesGroup: dreams.some((d) => d.members.length > 1),
    longestWait,
    spark,
    crew: findCrew(input.userId, dreams, tz),
    topList: findTopList(dreams),
    dreamerType: findDreamerType(dreams, medianDays, added.filter((a) => a.personal).length),
    season,
    reel,
    planted: added.length,
    waiting: input.waiting,
  };
}
