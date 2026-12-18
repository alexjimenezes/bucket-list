import { completionDay, getSeason, isValidTimeZone } from '../lib/wrapped/dates';
import { buildStory, CompletedItem, StoryInput } from '../lib/wrapped/story';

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

it('recognises valid time zones', () => {
  expect(isValidTimeZone(MADRID)).toBe(true);
  expect(isValidTimeZone('Mars/Olympus')).toBe(false);
});

describe('buildStory', () => {
  const owner = { userId: 'me', role: 'owner', joinedAt: new Date('2026-11-01T12:00:00Z') };
  let n = 0;
  const dream = (completedAt: string, overrides: Partial<CompletedItem> = {}): CompletedItem => ({
    id: `item-${String(++n).padStart(3, '0')}`,
    text: 'A dream',
    completedAt: new Date(completedAt),
    completedById: 'me',
    imageKey: null,
    members: [owner],
    ...overrides,
  });
  const build = (completed: CompletedItem[], rest: Partial<StoryInput> = {}) =>
    buildStory(
      { userId: 'me', completed, addedAt: [], waiting: [], ...rest },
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
    const me = { userId: 'me', role: 'member', joinedAt: new Date('2026-06-10T18:00:00Z') };
    const other = { userId: 'other', role: 'owner', joinedAt: new Date('2026-01-01T12:00:00Z') };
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
      addedAt: [new Date('2026-04-01T12:00:00Z'), new Date('2025-04-01T12:00:00Z')],
      waiting: [{ id: 'w', text: 'Learn to sail' }],
    });
    expect(story).toMatchObject({ quiet: true, total: 0, season: null, reel: [], planted: 1 });
    expect(story.waiting).toHaveLength(1);
  });
});
