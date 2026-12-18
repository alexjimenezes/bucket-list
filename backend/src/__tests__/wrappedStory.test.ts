import { completionDay, daysBetween, getSavingSeason, getSeason, isValidTimeZone } from '../lib/wrapped/dates';
import { buildStory, CompletedItem, StoryInput, StoryMember } from '../lib/wrapped/story';

const MADRID = 'Europe/Madrid';
const LA = 'America/Los_Angeles';
const AUCKLAND = 'Pacific/Auckland';

describe('getSeason', () => {
  it.each([
    // Madrid is UTC+1, Los Angeles UTC-8, Auckland UTC+13 in this period
    ['2026-12-17T22:59:59Z', MADRID, null],
    ['2026-12-17T23:00:00Z', MADRID, { year: 2026, phase: 'back' }],
    ['2026-12-31T22:59:59Z', MADRID, { year: 2026, phase: 'back' }],
    ['2026-12-31T23:00:00Z', MADRID, { year: 2026, phase: 'up' }],
    ['2027-01-14T22:59:59Z', MADRID, { year: 2026, phase: 'up' }],
    ['2027-01-14T23:00:00Z', MADRID, null],
    ['2026-12-18T07:59:59Z', LA, null],
    ['2026-12-18T08:00:00Z', LA, { year: 2026, phase: 'back' }],
    ['2027-01-01T07:59:59Z', LA, { year: 2026, phase: 'back' }],
    ['2027-01-15T07:59:59Z', LA, { year: 2026, phase: 'up' }],
    ['2026-12-17T11:00:00Z', AUCKLAND, { year: 2026, phase: 'back' }],
    ['2026-12-31T11:00:00Z', AUCKLAND, { year: 2026, phase: 'up' }],
    ['2027-01-14T11:00:00Z', AUCKLAND, null],
    ['2026-07-01T12:00:00Z', MADRID, null],
  ])('%s in %s', (now, tz, expected) => {
    expect(getSeason(new Date(now), tz)).toEqual(expected);
  });
});

describe('completionDay', () => {
  it('keeps picked dates on their calendar day everywhere', () => {
    const picked = new Date('2027-01-01T00:00:00.000Z');
    expect(completionDay(picked, LA)).toBe('2027-01-01');
    expect(completionDay(picked, AUCKLAND)).toBe('2027-01-01');
  });

  it('uses the local day for real ticks', () => {
    const tick = new Date('2026-12-31T23:30:00.000Z');
    expect(completionDay(tick, MADRID)).toBe('2027-01-01');
    expect(completionDay(tick, LA)).toBe('2026-12-31');
  });
});

it('accepts saves for one day after closing', () => {
  const season = { year: 2026, phase: 'up' };
  expect(getSavingSeason(new Date('2027-01-15T12:00:00Z'), MADRID)).toEqual(season);
  expect(getSavingSeason(new Date('2027-01-16T12:00:00Z'), MADRID)).toBeNull();
  expect(getSavingSeason(new Date('2026-12-17T12:00:00Z'), MADRID)).toBeNull();
});

it('counts calendar days across a clock change', () => {
  expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
});

it('recognises valid time zones', () => {
  expect(isValidTimeZone(MADRID)).toBe(true);
  expect(isValidTimeZone('Mars/Olympus')).toBe(false);
});

describe('buildStory', () => {
  const member = (userId: string, overrides: Partial<StoryMember> = {}): StoryMember => ({
    userId,
    name: userId,
    avatarUrl: null,
    role: 'member',
    joinedAt: new Date('2026-01-01T12:00:00Z'),
    ...overrides,
  });
  const owner = member('me', { role: 'owner', joinedAt: new Date('2026-11-01T12:00:00Z') });
  let n = 0;
  const dream = (completedAt: string, overrides: Partial<CompletedItem> = {}): CompletedItem => ({
    id: `item-${String(++n).padStart(3, '0')}`,
    text: 'A dream',
    createdAt: new Date(completedAt),
    completedAt: new Date(completedAt),
    completedById: 'me',
    imageKey: null,
    list: { id: 'list', name: 'My list' },
    members: [owner],
    ...overrides,
  });
  const build = (completed: CompletedItem[], rest: Partial<StoryInput> = {}) =>
    buildStory(
      { userId: 'me', completed, added: [], waiting: [], ...rest },
      { year: 2026, phase: 'back' },
      MADRID
    );

  it('only counts dreams completed in the local year, oldest first', () => {
    const late = dream('2026-12-31T22:30:00Z');
    const early = dream('2025-12-31T23:30:00Z'); // 1 January 2026 in Madrid
    const story = build([
      late,
      early,
      dream('2026-12-31T23:30:00Z'), // already 2027
      dream('2025-12-31T22:30:00Z'), // still 2025
    ]);
    expect(story.stars).toEqual([
      { id: early.id, day: '2026-01-01' },
      { id: late.id, day: '2026-12-31' },
    ]);
    expect(story.total).toBe(2);
    expect(story.quiet).toBe(false);
  });

  it('does not credit late joiners with what the group did before', () => {
    const me = member('me', { joinedAt: new Date('2026-06-10T18:00:00Z') });
    const other = member('other', { role: 'owner' });
    const group = { members: [me, other], completedById: 'other' };
    const sameDay = dream('2026-06-10T09:00:00Z', group);
    const tickedByMe = dream('2026-03-01T12:00:00Z', { ...group, completedById: 'me' });
    const story = build([dream('2026-06-09T12:00:00Z', group), sameDay, tickedByMe]);
    expect(story.stars.map((s) => s.id)).toEqual([tickedByMe.id, sameDay.id]);
    expect(story.includesGroup).toBe(true);
  });

  it('counts backdated dreams on lists the user owns', () => {
    const story = build([dream('2026-02-01T00:00:00Z')]);
    expect(story.total).toBe(1);
    expect(story.includesGroup).toBe(false);
  });

  it('needs two dreams for a season', () => {
    expect(build([dream('2026-05-01T12:00:00Z')]).season).toBeNull();
  });

  it('breaks season ties by photos, then by the later month', () => {
    const march = [dream('2026-03-01T12:00:00Z'), dream('2026-03-02T12:00:00Z')];
    const june = [dream('2026-06-01T12:00:00Z'), dream('2026-06-02T12:00:00Z')];
    expect(build([...march, ...june]).season).toMatchObject({ month: 6, count: 2 });

    march[0].imageKey = 'photo';
    expect(build([...march, ...june]).season).toMatchObject({ month: 3 });
  });

  it('limits photos and never repeats one', () => {
    const june = [1, 2, 3, 4, 5].map((d) => dream(`2026-06-0${d}T12:00:00Z`, { imageKey: 'k' }));
    const rest = [1, 2, 3, 4, 5, 7, 8, 9].map((m) =>
      dream(`2026-0${m}-10T12:00:00Z`, { imageKey: 'k' })
    );
    const story = build([...june, ...rest]);
    const seasonIds = story.season!.photos.map((p) => p.itemId);
    const reelIds = story.reel.map((p) => p.itemId);
    expect(seasonIds).toHaveLength(3);
    expect(reelIds).toHaveLength(8);
    expect(new Set([...seasonIds, ...reelIds]).size).toBe(11);
  });

  it('describes a quiet year', () => {
    const story = build([], {
      added: ['2026-04-01T12:00:00Z', '2025-04-01T12:00:00Z'].map((date) => ({
        createdAt: new Date(date),
        personal: true,
      })),
      waiting: [{ id: 'w', text: 'Learn to sail' }],
    });
    expect(story).toMatchObject({ quiet: true, total: 0, season: null, reel: [], planted: 1 });
    expect(story.waiting).toHaveLength(1);
  });
  const waited = (added: string, completed: string, text = 'A dream') =>
    dream(`${completed}T12:00:00Z`, { createdAt: new Date(`${added}T12:00:00Z`), text });

  it('finds the longest wait and the spark', () => {
    const story = build([
      waited('2025-03-01', '2026-03-01', 'Slow'),
      waited('2026-04-01', '2026-04-04', 'Quick'),
      waited('2026-05-01', '2026-05-01', 'Same day'),
      waited('2026-08-01', '2026-02-01', 'Backdated'),
    ]);
    expect(story.longestWait).toEqual({ text: 'Slow', days: 365 });
    expect(story.spark).toEqual({ text: 'Quick', days: 3 });
  });

  it('never uses one dream as both longest wait and spark', () => {
    const story = build([waited('2026-01-01', '2026-03-01')]);
    expect(story.longestWait?.days).toBe(59);
    expect(story.spark).toBeNull();
  });

  it('does not call a short wait long', () => {
    const story = build([waited('2026-01-01', '2026-01-30')]);
    expect(story.longestWait).toBeNull();
    expect(story.spark?.days).toBe(29);
  });

  it('ranks the crew by dreams that count for both', () => {
    const late = member('Late', { joinedAt: new Date('2026-12-01T12:00:00Z') });
    const members = [owner, member('Sam'), late];
    const story = build([
      dream('2026-02-01T12:00:00Z', { members }),
      dream('2026-03-01T12:00:00Z', { members: [...members, member('Alba')] }),
      dream('2026-12-05T12:00:00Z', { members }),
    ]);
    expect(story.crew.map((c) => [c.name, c.count])).toEqual([
      ['Sam', 3],
      ['Alba', 1],
      ['Late', 1],
    ]);
  });

  it('finds the list with the most completed dreams, then the most recent', () => {
    const on = (id: string, date: string) => dream(`${date}T12:00:00Z`, { list: { id, name: id } });
    const [a1, b1, b2, a2] = [
      on('a', '2026-01-05'),
      on('b', '2026-02-05'),
      on('b', '2026-03-05'),
      on('a', '2026-04-05'),
    ];
    expect(build([a1, b1, b2]).topList).toEqual({ name: 'b', count: 2, starIds: [b1.id, b2.id] });
    expect(build([a1, b1, b2, a2]).topList?.name).toBe('a');
    expect(build([a1, b1]).topList).toBeNull();
  });

  describe('dreamer type', () => {
    const quick = () => waited('2026-04-01', '2026-04-04');
    const slow = () => waited('2025-01-01', '2026-04-04');
    const shared = () => ({ ...slow(), members: [owner, member('Sam')] });
    const added = (count: number, personal = true) =>
      Array.from({ length: count }, () => ({ createdAt: new Date('2026-02-01T12:00:00Z'), personal }));

    it.each([
      ['needs two dreams', [slow()], 0, null],
      ['captain when half are shared', [shared(), slow()], 0, 'captain'],
      ['slow when the median wait is long', [slow(), slow(), quick()], 9, 'slow'],
      ['planter at three times as many added', [quick(), quick()], 6, 'planter'],
      ['leaper otherwise', [quick(), quick()], 5, 'leaper'],
    ])('%s', (_name, completed, count, expected) => {
      expect(build(completed, { added: added(count) }).dreamerType).toBe(expected);
    });

    it('averages the middle two waits', () => {
      const pair = [waited('2026-01-01', '2026-01-01'), waited('2025-04-01', '2026-04-01')];
      expect(build(pair).dreamerType).toBe('slow'); // (0 + 365) / 2 = 182.5
    });

    it('ignores dreams added to shared lists when looking for planters', () => {
      expect(build([quick(), quick()], { added: added(9, false) }).dreamerType).toBe('leaper');
    });
  });
});
