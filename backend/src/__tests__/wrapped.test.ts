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
});
