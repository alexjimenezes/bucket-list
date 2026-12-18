import { Router, Request, Response } from 'express';
import { prisma } from '../config/database';
import { getSignedImageUrl, isR2Configured } from '../config/r2';
import { AuthRequest, authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { AppError } from '../middleware/errorHandler';
import { getSeason, isValidTimeZone, localDay, Season, yearQueryRange } from '../lib/wrapped/dates';
import { buildStory, StoryPhoto } from '../lib/wrapped/story';

const router = Router();

router.use(authMiddleware);

function getTimeZone(req: Request): string {
  const tz = req.query.tz ?? 'UTC';
  if (typeof tz !== 'string' || !isValidTimeZone(tz)) {
    throw new AppError('Invalid time zone', 400);
  }
  return tz;
}

/** Current time, or WRAPPED_NOW when trying the feature out of season */
function getNow(): Date {
  const override = process.env.WRAPPED_NOW;
  return override && process.env.NODE_ENV !== 'production' ? new Date(override) : new Date();
}

function getOpenSeason(tz: string): Season | null {
  return process.env.WRAPPED_DISABLED === 'true' ? null : getSeason(getNow(), tz);
}

async function signPhotos(photos: StoryPhoto[]) {
  if (!isR2Configured()) return [];

  const signed = await Promise.all(
    photos.map(async ({ imageKey, ...photo }) => {
      try {
        return { ...photo, url: await getSignedImageUrl(imageKey) };
      } catch (error) {
        console.error('Failed to generate signed URL:', error);
        return null;
      }
    })
  );
  return signed.filter((photo) => photo !== null);
}

// Whether the wrap up is open for the current user
router.get(
  '/status',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const tz = getTimeZone(req);
    let season = getOpenSeason(tz);

    // Someone who signed up in January has no previous year to look back on
    if (season?.phase === 'up') {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: req.user!.id },
        select: { createdAt: true },
      });
      if (localDay(user.createdAt, tz) > `${season.year}-12-31`) season = null;
    }

    res.set('Cache-Control', 'private, no-store');
    res.json({ season });
  })
);

// The current user's year
router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const userId = req.user!.id;
    const tz = getTimeZone(req);
    const season = getOpenSeason(tz);

    if (!season) {
      throw new AppError('The wrap up is not open right now', 404);
    }

    const onMyLists = { bucketList: { members: { some: { userId } } } };
    const range = yearQueryRange(season.year);

    const [completed, added, waiting] = await Promise.all([
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, done: true, completedAt: range },
        select: {
          id: true,
          text: true,
          completedAt: true,
          completedById: true,
          imageKey: true,
          bucketList: {
            select: { members: { select: { userId: true, role: true, joinedAt: true } } },
          },
        },
      }),
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, createdAt: range },
        select: { createdAt: true },
      }),
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, done: false },
        select: { id: true, text: true },
        orderBy: { createdAt: 'asc' },
        take: 3,
      }),
    ]);

    const story = buildStory(
      {
        userId,
        completed: completed.map(({ bucketList, completedAt, ...item }) => ({
          ...item,
          completedAt: completedAt!,
          members: bucketList.members,
        })),
        addedAt: added.map((item) => item.createdAt),
        waiting,
      },
      season,
      tz
    );

    const [seasonPhotos, reel] = await Promise.all([
      signPhotos(story.season?.photos ?? []),
      signPhotos(story.reel),
    ]);

    res.set('Cache-Control', 'private, no-store');
    res.json({
      story: {
        ...story,
        season: story.season && { ...story.season, photos: seasonPhotos },
        reel,
      },
    });
  })
);

export default router;
