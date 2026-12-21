import request from 'supertest';
import app from '../app';
import { prisma } from '../config/database';
import { createTestUser, createTestBucketList, createTestItem, authHeader } from './helpers';

const get = (path: string, token: string) => request(app).get(path).set(authHeader(token));

async function completeItem(bucketListId: string, text: string, userId: string, completedAt: string) {
  const item = await createTestItem(bucketListId, { text, done: true });
  return prisma.bucketListItem.update({
    where: { id: item.id },
    data: { completedAt: new Date(completedAt), completedById: userId },
  });
}

describe('Wrapped Routes', () => {
  beforeEach(() => {
    process.env.WRAPPED_NOW = '2026-12-20T12:00:00Z';
    process.env.WRAPPED_DISABLED = '';
  });

  afterAll(() => {
    process.env.WRAPPED_NOW = '';
    process.env.WRAPPED_DISABLED = '';
  });

  it('should return 401 when not authenticated', async () => {
    expect((await request(app).get('/wrapped')).status).toBe(401);
    expect((await request(app).get('/wrapped/status')).status).toBe(401);
  });

  it('should reject an invalid time zone', async () => {
    const user = await createTestUser();
    expect((await get('/wrapped?tz=Nowhere/Land', user.token)).status).toBe(400);
    expect((await get('/wrapped/status?tz=UTC&tz=UTC', user.token)).status).toBe(400);
  });

  it('should be closed out of season', async () => {
    process.env.WRAPPED_NOW = '2026-07-01T12:00:00Z';
    const user = await createTestUser();
    const status = await get('/wrapped/status?tz=Europe/Madrid', user.token);
    expect(status.status).toBe(200);
    expect(status.body.season).toBeNull();
    expect((await get('/wrapped?tz=Europe/Madrid', user.token)).status).toBe(404);
  });

  it('should be closed when switched off', async () => {
    process.env.WRAPPED_DISABLED = 'true';
    const user = await createTestUser();
    expect((await get('/wrapped/status', user.token)).body.season).toBeNull();
    expect((await get('/wrapped', user.token)).status).toBe(404);
  });

  it('should ignore the fake date in production', async () => {
    process.env.WRAPPED_NOW = '1999-12-20T12:00:00Z';
    const user = await createTestUser();
    expect((await get('/wrapped/status', user.token)).body.season?.year).toBe(1999);

    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const response = await get('/wrapped/status', user.token);
      expect(response.status).toBe(200);
      expect(response.body.season?.year).not.toBe(1999);
    } finally {
      process.env.NODE_ENV = original;
    }
  });

  it('should recognise people who joined in January', async () => {
    process.env.WRAPPED_NOW = '2027-01-05T12:00:00Z';
    const user = await createTestUser();
    const setJoined = (date: string) =>
      prisma.user.update({ where: { id: user.id }, data: { createdAt: new Date(date) } });

    await setJoined('2027-01-02T12:00:00Z');
    const status = await get('/wrapped/status', user.token);
    expect(status.body.season).toEqual({ year: 2026, phase: 'up' });
    expect((await get('/wrapped', user.token)).body.story.newcomer).toBe(true);

    await setJoined('2026-12-02T12:00:00Z');
    expect((await get('/wrapped', user.token)).body.story.newcomer).toBe(false);
  });

  it('should return only the dreams on lists the user belongs to', async () => {
    const user = await createTestUser();
    const stranger = await createTestUser();
    const mine = await createTestBucketList(user.id, { name: 'Test Wrapped Mine' });
    const theirs = await createTestBucketList(stranger.id, { name: 'Test Wrapped Theirs' });

    const first = await completeItem(mine.id, 'First', user.id, '2026-02-01T12:00:00Z');
    const second = await completeItem(mine.id, 'Second', user.id, '2026-09-01T12:00:00Z');
    await completeItem(mine.id, 'Last year', user.id, '2025-09-01T12:00:00Z');
    await completeItem(theirs.id, 'Secret', stranger.id, '2026-05-01T12:00:00Z');
    await createTestItem(mine.id, { text: 'Still waiting' });
    await createTestItem(theirs.id, { text: 'Secret wish' });

    const response = await get('/wrapped?tz=Europe/Madrid', user.token);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body.story).toMatchObject({ year: 2026, phase: 'back', quiet: false, total: 2 });
    expect(response.body.story.stars.map((s: { id: string }) => s.id)).toEqual([first.id, second.id]);
    expect(response.body.story.waiting.map((w: { text: string }) => w.text)).toEqual(['Still waiting']);
    expect(JSON.stringify(response.body)).not.toContain('Secret');
  });

  it('should return a quiet year for a user with no lists', async () => {
    const user = await createTestUser();
    const response = await get('/wrapped', user.token);
    expect(response.status).toBe(200);
    expect(response.body.story).toMatchObject({ quiet: true, stars: [], waiting: [], planted: 0 });
  });

  it('should name the crew and the top list without leaking emails', async () => {
    const user = await createTestUser();
    const friend = await createTestUser({ name: 'Sam' });
    const list = await createTestBucketList(user.id, { name: 'Test Wrapped Group', type: 'group' });
    await prisma.bucketListMember.create({
      data: { userId: friend.id, bucketListId: list.id, joinedAt: new Date('2026-01-01T12:00:00Z') },
    });
    await completeItem(list.id, 'One', friend.id, '2026-03-01T12:00:00Z');
    await completeItem(list.id, 'Two', user.id, '2026-04-01T12:00:00Z');

    const { body } = await get('/wrapped', user.token);
    expect(body.story.crew).toEqual([{ id: friend.id, name: 'Sam', avatarUrl: null, count: 2 }]);
    expect(body.story.topList).toMatchObject({ name: 'Test Wrapped Group', count: 2 });
    expect(body.story.dreamerType).toBe('captain');
    expect(JSON.stringify(body)).not.toContain('@test.com');
  });

  describe('PUT /wrapped/letter', () => {
    const seal = (token: string, body: unknown) =>
      request(app).put('/wrapped/letter?tz=Europe/Madrid').set(authHeader(token)).send({ body });

    it('should return 401 when not authenticated', async () => {
      expect((await request(app).put('/wrapped/letter').send({ body: 'Hi' })).status).toBe(401);
    });

    it('should seal a letter once and never return its text', async () => {
      const user = await createTestUser();
      expect((await get('/wrapped', user.token)).body.story.letterSealed).toBe(false);

      expect((await seal(user.token, '  Dear me  ')).status).toBe(201);
      expect((await seal(user.token, 'Changed my mind')).status).toBe(409);

      const saved = await prisma.wrapLetter.findMany({ where: { userId: user.id } });
      expect(saved).toMatchObject([{ year: 2026, body: 'Dear me' }]);

      const { body } = await get('/wrapped', user.token);
      expect(body.story.letterSealed).toBe(true);
      expect(JSON.stringify(body)).not.toContain('Dear me');
    });

    it('should reject empty, oversized and non-text letters', async () => {
      const user = await createTestUser();
      for (const body of ['   ', 'x'.repeat(5001), 42, undefined]) {
        expect((await seal(user.token, body)).status).toBe(400);
      }
      expect((await seal(user.token, 'x'.repeat(5000))).status).toBe(201);
    });

    it('should accept a letter for one day after closing', async () => {
      const user = await createTestUser();
      process.env.WRAPPED_NOW = '2027-01-16T12:00:00Z';
      expect((await seal(user.token, 'Too late')).status).toBe(404);
      process.env.WRAPPED_NOW = '2027-01-15T12:00:00Z';
      expect((await seal(user.token, 'Just in time')).status).toBe(201);
      const saved = await prisma.wrapLetter.findFirst({ where: { userId: user.id } });
      expect(saved?.year).toBe(2026);
    });
  });

  describe('PUT /wrapped/north-stars', () => {
    const choose = (token: string, itemIds: unknown) =>
      request(app)
        .put('/wrapped/north-stars?tz=Europe/Madrid')
        .set(authHeader(token))
        .send({ itemIds });
    const story = async (token: string) => (await get('/wrapped', token)).body.story;

    async function setup(count = 4) {
      const user = await createTestUser();
      const list = await createTestBucketList(user.id, { name: 'Test North Stars' });
      const items = [];
      for (let i = 0; i < count; i++) items.push(await createTestItem(list.id, { text: `Star ${i}` }));
      return { user, list, items, ids: items.map((item) => item.id) };
    }

    beforeEach(() => {
      process.env.WRAPPED_NOW = '2027-01-05T12:00:00Z';
    });

    it('should return 401 when not authenticated', async () => {
      const response = await request(app).put('/wrapped/north-stars').send({ itemIds: [] });
      expect(response.status).toBe(401);
    });

    it('should save, replace and clear the choice', async () => {
      const { user, ids } = await setup();
      expect((await story(user.token)).candidates).toHaveLength(4);

      expect((await choose(user.token, [ids[2], ids[0], ids[1]])).status).toBe(200);
      expect((await story(user.token)).northStars.map((s: { itemId: string }) => s.itemId)).toEqual([
        ids[2],
        ids[0],
        ids[1],
      ]);
      const saved = await prisma.northStar.findMany({ where: { userId: user.id } });
      expect(saved.map((s) => s.year)).toEqual([2027, 2027, 2027]);

      expect((await choose(user.token, [ids[3]])).status).toBe(200);
      expect((await story(user.token)).northStars).toEqual([
        { itemId: ids[3], text: 'Star 3', done: false },
      ]);

      expect((await choose(user.token, [])).status).toBe(200);
      expect((await story(user.token)).northStars).toEqual([]);
    });

    it('should reject too many, repeated and malformed choices', async () => {
      const { user, ids } = await setup();
      for (const choice of [ids, [ids[0], ids[0]], 'x', [1], undefined, ['missing']]) {
        expect((await choose(user.token, choice)).status).toBe(400);
      }
    });

    it("should reject a stranger's dream and a finished one, keeping the old choice", async () => {
      const { user, list, ids } = await setup(1);
      const other = await setup(1);
      const finished = await completeItem(list.id, 'Done', user.id, '2026-05-01T12:00:00Z');
      await choose(user.token, ids);

      expect((await choose(user.token, [other.ids[0]])).status).toBe(400);
      expect((await choose(user.token, [ids[0], finished.id])).status).toBe(400);
      expect((await story(user.token)).northStars).toHaveLength(1);
    });

    it('should keep a chosen dream that has come true', async () => {
      const { user, ids } = await setup(2);
      await choose(user.token, [ids[0]]);
      await prisma.bucketListItem.update({ where: { id: ids[0] }, data: { done: true } });

      expect((await story(user.token)).northStars).toEqual([
        { itemId: ids[0], text: 'Star 0', done: true },
      ]);
      expect((await choose(user.token, ids)).status).toBe(200);
    });

    it('should remember the text of a deleted dream', async () => {
      const { user, ids } = await setup(1);
      await choose(user.token, ids);
      await prisma.bucketListItem.delete({ where: { id: ids[0] } });
      expect((await story(user.token)).northStars).toEqual([
        { itemId: null, text: 'Star 0', done: false },
      ]);
    });

    it('should stay out of the December story and close with the season', async () => {
      const { user, ids } = await setup(1);
      process.env.WRAPPED_NOW = '2026-12-20T12:00:00Z';
      expect(await story(user.token)).toMatchObject({ northStars: [], candidates: [] });
      process.env.WRAPPED_NOW = '2027-01-16T12:00:00Z';
      expect((await choose(user.token, ids)).status).toBe(404);
    });
  });

  describe('opening last year', () => {
    const story = async (token: string) => (await get('/wrapped?tz=Europe/Madrid', token)).body.story;

    it('should open the letter a year later, only for its writer', async () => {
      const user = await createTestUser();
      const stranger = await createTestUser();
      await prisma.wrapLetter.create({ data: { userId: user.id, year: 2026, body: 'Dear me' } });

      for (const now of ['2026-12-20T12:00:00Z', '2027-01-05T12:00:00Z']) {
        process.env.WRAPPED_NOW = now;
        expect((await story(user.token)).pastLetter).toBeNull();
      }

      for (const now of ['2027-12-20T12:00:00Z', '2028-01-05T12:00:00Z']) {
        process.env.WRAPPED_NOW = now;
        expect((await story(user.token)).pastLetter).toEqual({ year: 2026, body: 'Dear me' });
        expect(JSON.stringify(await story(stranger.token))).not.toContain('Dear me');
      }
    });

    it("should show how this year's North Stars turned out", async () => {
      const user = await createTestUser();
      const list = await createTestBucketList(user.id, { name: 'Test Past Stars' });
      const other = await createTestBucketList((await createTestUser()).id, { name: 'Test Left List' });
      const lit = await createTestItem(list.id, { text: 'Lit' });
      const waiting = await createTestItem(list.id, { text: 'Waiting' });
      const deleted = await createTestItem(list.id, { text: 'Deleted' });
      const left = await createTestItem(other.id, { text: 'Left behind' });

      await prisma.northStar.createMany({
        data: [lit, waiting, deleted, left].map((item, i) => ({
          userId: user.id,
          year: 2027,
          position: i + 1,
          itemId: item.id,
          textSnapshot: `${item.text} (saved)`,
        })),
      });
      await prisma.bucketListItem.update({
        where: { id: lit.id },
        data: { done: true, completedAt: new Date('2027-03-31T23:30:00Z') },
      });
      await prisma.bucketListItem.delete({ where: { id: deleted.id } });

      process.env.WRAPPED_NOW = '2026-12-20T12:00:00Z';
      expect((await story(user.token)).pastNorthStars).toEqual([]);

      process.env.WRAPPED_NOW = '2027-12-20T12:00:00Z';
      expect((await story(user.token)).pastNorthStars).toEqual([
        { text: 'Lit', done: true, day: '2027-04-01', gone: false },
        { text: 'Waiting', done: false, day: null, gone: false },
        { text: 'Deleted (saved)', done: false, day: null, gone: true },
        { text: 'Left behind (saved)', done: false, day: null, gone: true },
      ]);
    });
  });
});
