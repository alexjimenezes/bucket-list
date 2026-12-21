import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { getSignedImageUrl, isR2Configured } from '../config/r2';
import { AuthRequest, authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { AppError } from '../middleware/errorHandler';
import {
  completionDay,
  getSavingSeason,
  getSeason,
  isValidTimeZone,
  localDay,
  Season,
  yearQueryRange,
} from '../lib/wrapped/dates';
import { buildStory, StoryPhoto } from '../lib/wrapped/story';

const router = Router();

router.use(authMiddleware);

const letterSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

const northStarsSchema = z.object({
  itemIds: z
    .array(z.string().min(1))
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
});

/**
 * Dreams a user can choose as North Stars for a year: unfinished ones on their
 * lists, plus those already chosen, which may have come true since.
 */
function northStarCandidates(userId: string, year: number): Prisma.BucketListItemWhereInput {
  return {
    bucketList: { members: { some: { userId } } },
    OR: [{ done: false }, { northStars: { some: { userId, year } } }],
  };
}

/** What the January story needs to choose and show North Stars */
async function getNorthStars(userId: string, year: number) {
  const [chosen, items] = await Promise.all([
    prisma.northStar.findMany({ where: { userId, year }, orderBy: { position: 'asc' } }),
    prisma.bucketListItem.findMany({
      where: northStarCandidates(userId, year),
      select: {
        id: true,
        text: true,
        done: true,
        bucketList: { select: { name: true, _count: { select: { members: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const candidates = items.map(({ bucketList, ...item }) => ({
    ...item,
    listName: bucketList.name,
    shared: bucketList._count.members > 1,
  }));

  // Fall back to the saved text if the dream was deleted or the user left its list
  const northStars = chosen.map(({ itemId, textSnapshot }) => {
    const item = candidates.find((candidate) => candidate.id === itemId);
    return { itemId: item?.id ?? null, text: item?.text ?? textSnapshot, done: item?.done ?? false };
  });

  return { northStars, candidates };
}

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

function getOpenSeason(tz: string, find = getSeason): Season | null {
  return process.env.WRAPPED_DISABLED === 'true' ? null : find(getNow(), tz);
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

/**
 * What was promised a year ago: the letter sealed last season, and how the
 * North Stars chosen for this year turned out
 */
async function getPastPromises(userId: string, year: number, tz: string) {
  const [letter, stars] = await Promise.all([
    prisma.wrapLetter.findUnique({
      where: { userId_year: { userId, year: year - 1 } },
      select: { body: true },
    }),
    prisma.northStar.findMany({
      where: { userId, year },
      orderBy: { position: 'asc' },
      select: {
        textSnapshot: true,
        item: {
          select: {
            text: true,
            done: true,
            completedAt: true,
            bucketList: { select: { members: { where: { userId }, select: { id: true } } } },
          },
        },
      },
    }),
  ]);

  return {
    pastLetter: letter && { year: year - 1, body: letter.body },
    pastNorthStars: stars.map(({ textSnapshot, item }) => {
      // Deleted, or on a list the user has left: only the saved text is known
      if (!item || item.bucketList.members.length === 0) {
        return { text: textSnapshot, done: false, day: null, gone: true };
      }
      const day = item.done && item.completedAt ? completionDay(item.completedAt, tz) : null;
      return { text: item.text, done: item.done, day, gone: false };
    }),
  };
}

// Whether the wrap up is open for the current user
router.get(
  '/status',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const tz = getTimeZone(req);
    const season = getOpenSeason(tz);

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

    const [completed, added, waiting, letter, user, stars, past] = await Promise.all([
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, done: true, completedAt: range },
        select: {
          id: true,
          text: true,
          createdAt: true,
          completedAt: true,
          completedById: true,
          imageKey: true,
          bucketList: {
            select: {
              id: true,
              name: true,
              members: {
                select: {
                  userId: true,
                  role: true,
                  joinedAt: true,
                  user: { select: { name: true, avatarUrl: true } },
                },
              },
            },
          },
        },
      }),
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, createdAt: range },
        select: {
          createdAt: true,
          bucketList: { select: { _count: { select: { members: true } } } },
        },
      }),
      prisma.bucketListItem.findMany({
        where: { ...onMyLists, done: false },
        select: { id: true, text: true },
        orderBy: { createdAt: 'asc' },
        take: 3,
      }),
      prisma.wrapLetter.findUnique({
        where: { userId_year: { userId, year: season.year } },
        select: { id: true },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true } }),
      season.phase === 'up'
        ? getNorthStars(userId, season.year + 1)
        : { northStars: [], candidates: [] },
      getPastPromises(userId, season.year, tz),
    ]);

    const story = buildStory(
      {
        userId,
        completed: completed.map(({ bucketList, completedAt, ...item }) => ({
          ...item,
          completedAt: completedAt!,
          list: { id: bucketList.id, name: bucketList.name },
          members: bucketList.members.map(({ user, ...member }) => ({ ...member, ...user })),
        })),
        added: added.map(({ createdAt, bucketList }) => ({
          createdAt,
          personal: bucketList._count.members === 1,
        })),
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
        letterSealed: letter !== null,
        // Signed up in January, so there is no previous year to look back on
        newcomer: story.quiet && localDay(user.createdAt, tz) > `${season.year}-12-31`,
        ...stars,
        ...past,
      },
    });
  })
);

// Seal the letter to your future self. It can't be changed afterwards.
router.put(
  '/letter',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const tz = getTimeZone(req);
    const parsed = letterSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('A letter needs between 1 and 5000 characters', 400);
    }

    const season = getOpenSeason(tz, getSavingSeason);
    if (!season) {
      throw new AppError('The wrap up is not open right now', 404);
    }

    try {
      await prisma.wrapLetter.create({
        data: { userId: req.user!.id, year: season.year, body: parsed.data.body },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('Your letter is already sealed', 409);
      }
      throw error;
    }

    res.status(201).json({ message: 'Letter sealed' });
  })
);

// Choose up to three dreams to aim for. Replaces any previous choice.
router.put(
  '/north-stars',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const userId = req.user!.id;
    const tz = getTimeZone(req);
    const parsed = northStarsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Choose up to three different dreams', 400);
    }

    const season = getOpenSeason(tz, getSavingSeason);
    if (!season) {
      throw new AppError('The wrap up is not open right now', 404);
    }

    const { itemIds } = parsed.data;
    const year = season.year + 1;
    const items = await prisma.bucketListItem.findMany({
      where: { id: { in: itemIds }, ...northStarCandidates(userId, year) },
      select: { id: true, text: true },
    });
    const texts = new Map(items.map((item) => [item.id, item.text]));
    if (texts.size !== itemIds.length) {
      throw new AppError('Choose unfinished dreams from your own lists', 400);
    }

    try {
      await prisma.$transaction([
        prisma.northStar.deleteMany({ where: { userId, year } }),
        prisma.northStar.createMany({
          data: itemIds.map((itemId, index) => ({
            userId,
            year,
            position: index + 1,
            itemId,
            textSnapshot: texts.get(itemId)!,
          })),
        }),
      ]);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('Your North Stars were just changed somewhere else', 409);
      }
      throw error;
    }

    res.json({ message: 'North Stars saved' });
  })
);

export default router;
