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

  it('should hide the January status from people who joined in January', async () => {
    process.env.WRAPPED_NOW = '2027-01-05T12:00:00Z';
    const user = await createTestUser();
    const setJoined = (date: string) =>
      prisma.user.update({ where: { id: user.id }, data: { createdAt: new Date(date) } });

    await setJoined('2027-01-02T12:00:00Z');
    expect((await get('/wrapped/status', user.token)).body.season).toBeNull();

    await setJoined('2026-12-02T12:00:00Z');
    expect((await get('/wrapped/status', user.token)).body.season).toEqual({
      year: 2026,
      phase: 'up',
    });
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
});
