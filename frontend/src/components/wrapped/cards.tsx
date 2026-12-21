import type { ReactNode } from 'react';
import type { NorthStarCandidate, WrappedPhoto, WrappedStory } from '../../types';
import { Constellation } from './Constellation';
import { Avatar } from '../ui';
import { cn } from '../../lib/utils';
import { LetterCard } from './LetterCard';
import { NorthStarsCard } from './NorthStarsCard';
import { PastLetterCard } from './PastLetterCard';
import { Action, BigNumber, DreamText, Hint, Polaroids, Title } from './parts';

export interface StoryCard {
  id: string;
  content: ReactNode;
  /** Images to load before the card is shown */
  photos?: WrappedPhoto[];
}

interface CardOptions {
  /** Identifies this user's letter draft in the browser */
  draftKey: string;
  onSealed: () => void;
  /** Sealed during this visit, so its card stays to confirm it */
  sealedNow: boolean;
  /** January opens with a short recap; this switches to the whole story */
  isFullStory: boolean;
  onFullStory: () => void;
  starSelection: string[] | null;
  onStarSelect: (selection: string[] | null) => void;
  onStarsSaved: (itemIds: string[]) => void;
  onDreamAdded: (candidate: NorthStarCandidate) => void;
  onClose: () => void;
  onPhotoError: () => void;
}

function monthName(month: number): string {
  return new Date(2000, month - 1, 1).toLocaleDateString('en-US', { month: 'long' });
}

const dreams = (count: number) => `${count} ${count === 1 ? 'dream' : 'dreams'}`;

const days = (count: number) => (count === 1 ? 'day' : 'days');

const DREAMER_TYPES = {
  captain: { name: 'The Crew Captain', text: 'Your best dreams come true in good company.' },
  slow: { name: 'The Slow Burner', text: 'You keep a dream warm until its moment comes.' },
  planter: { name: 'The Planter', text: 'You plant more than you pick. The harvest is coming.' },
  leaper: { name: 'The Leaper', text: 'You see it, you want it, you go.' },
};

function letterCard(story: WrappedStory, { draftKey, onSealed, onClose }: CardOptions): StoryCard {
  return {
    id: 'letter',
    content: (
      <LetterCard
        year={story.year}
        draftKey={draftKey}
        sealed={story.letterSealed}
        onSealed={onSealed}
        onClose={onClose}
      />
    ),
  };
}

/** What every story opens with: what was promised a year ago */
function openingCards({ year, pastLetter, pastNorthStars }: WrappedStory): StoryCard[] {
  const cards: StoryCard[] = [];

  if (pastLetter) {
    cards.push({
      id: 'past-letter',
      content: <PastLetterCard year={pastLetter.year} body={pastLetter.body} />,
    });
  }

  if (pastNorthStars.length > 0) {
    const lit = pastNorthStars.filter((star) => star.done).length;
    cards.push({
      id: 'past-north-stars',
      content: (
        <>
          <Hint>The North Stars you chose for {year}</Hint>
          <ul className="w-full space-y-3">
            {pastNorthStars.map((star, i) => (
              <li
                key={i}
                className={cn(
                  'flex items-center gap-3 rounded-2xl border px-4 py-4 text-left',
                  star.done ? 'border-accent-300/60 bg-accent-300/10' : 'border-white/15 bg-white/5'
                )}
              >
                <span aria-hidden="true" className={cn('text-2xl', star.done ? 'text-accent-300' : 'text-white/40')}>
                  {star.done ? '★' : '☆'}
                </span>
                <span className="min-w-0">
                  <span className="font-bold line-clamp-2 break-words">{star.text}</span>
                  <span className="block text-sm text-primary-200">
                    {star.done
                      ? star.day
                        ? `Came true in ${monthName(Number(star.day.slice(5, 7)))}`
                        : 'Came true'
                      : star.gone
                        ? 'No longer on your lists'
                        : 'Still shining ahead'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <Title>
            {lit === pastNorthStars.length
              ? 'You reached every one'
              : lit > 0
                ? `${lit} of ${pastNorthStars.length} came true`
                : 'They’re still out there'}
          </Title>
        </>
      ),
    });
  }

  return cards;
}

/** What every story ends with: North Stars in January, and the letter */
function closingCards(story: WrappedStory, options: CardOptions): StoryCard[] {
  if (story.phase === 'back') return [letterCard(story, options)];

  const showLetter = !story.letterSealed || options.sealedNow;
  const northStars: StoryCard = {
    id: 'north-stars',
    content: (
      <NorthStarsCard
        year={story.year + 1}
        northStars={story.northStars}
        candidates={story.candidates}
        selection={options.starSelection}
        onSelect={options.onStarSelect}
        onSaved={options.onStarsSaved}
        onAdded={options.onDreamAdded}
        isLast={!showLetter}
        onClose={options.onClose}
      />
    ),
  };
  return showLetter ? [northStars, letterCard(story, options)] : [northStars];
}

function quietCards(story: WrappedStory, options: CardOptions): StoryCard[] {
  const isJanuary = story.phase === 'up';
  if (story.newcomer) {
    return [
      {
        id: 'newcomer',
        content: (
          <>
            <Constellation stars={[]} />
            <Title>{story.year + 1} is a clear sky</Title>
            <Hint>Let’s choose the first stars to steer by. Tap to continue.</Hint>
          </>
        ),
      },
      ...closingCards(story, options),
    ];
  }

  const opening = openingCards(story);
  const [oldest] = story.waiting;
  const cards: StoryCard[] = [
    ...opening,
    {
      id: 'quiet',
      content: (
        <>
          <Constellation stars={[]} />
          <Title>Every sky starts dark</Title>
          <Hint>
            {story.planted > 0
              ? `${dreams(story.planted)} ${story.planted === 1 ? 'was' : 'were'} planted on your lists in ${story.year}.`
              : 'The first star is yours to light.'}
          </Hint>
          {!oldest && !isJanuary && <Action onClick={options.onClose}>Plant your first dream</Action>}
        </>
      ),
    },
  ];

  // In January, choosing North Stars takes the place of this nudge
  if (oldest && !isJanuary) {
    cards.push({
      id: 'quiet-waiting',
      content: (
        <>
          <Hint>The dream you’ve held the longest</Hint>
          <DreamText>{oldest.text}</DreamText>
          <Hint>What’s one small step you could take this week?</Hint>
        </>
      ),
    });
  }

  cards.push(...closingCards(story, options));
  return cards;
}

function lookUpCard({ year, stars, total }: WrappedStory, { onFullStory }: CardOptions): StoryCard {
  return {
    id: 'look-up',
    content: (
      <>
        <Constellation stars={stars} linked />
        <Title>
          In {year}, you lit {total} {total === 1 ? 'star' : 'stars'}
        </Title>
        <Hint>Now look up. {year + 1} is waiting.</Hint>
        <Action quiet onClick={onFullStory}>
          Watch my full {year}
        </Action>
      </>
    ),
  };
}

/** The cards for a story. Anything with nothing to show is left out. */
export function buildCards(story: WrappedStory, options: CardOptions): StoryCard[] {
  if (story.quiet) return quietCards(story, options);

  const { year, stars, total, includesGroup, season, reel } = story;
  const { longestWait, spark, crew, topList, dreamerType, waiting } = story;
  const [closest, ...restOfCrew] = crew;
  const cards: StoryCard[] = [
    ...openingCards(story),
    {
      id: 'opening',
      content: (
        <>
          <Constellation stars={stars} />
          <Title>{year}, as you lived it</Title>
          <Hint>Every star is a dream that came true. Tap to continue.</Hint>
        </>
      ),
    },
    {
      id: 'leap',
      content: (
        <>
          <Hint>{`In ${year}, ${includesGroup ? 'you and your crew' : 'you'} made`}</Hint>
          <p className="text-9xl font-bold text-accent-300 animate-scale-in">{total}</p>
          <Title>{total === 1 ? 'dream real' : 'dreams real'}</Title>
        </>
      ),
    },
  ];

  if (longestWait) {
    cards.push({
      id: 'longest-wait',
      content: (
        <>
          <Hint>The long wait</Hint>
          <DreamText>{longestWait.text}</DreamText>
          <BigNumber>{longestWait.days}</BigNumber>
          <Title>days. You didn’t give up.</Title>
        </>
      ),
    });
  }

  if (spark) {
    cards.push({
      id: 'spark',
      content: (
        <>
          <Hint>The spark</Hint>
          <DreamText>{spark.text}</DreamText>
          <BigNumber>{spark.days}</BigNumber>
          <Title>{days(spark.days)} from idea to done</Title>
        </>
      ),
    });
  }

  if (season) {
    cards.push({
      id: 'season',
      photos: season.photos,
      content: (
        <>
          <Hint>You came most alive in</Hint>
          <p className="text-6xl font-bold text-accent-300 animate-scale-in">
            {monthName(season.month)}
          </p>
          <Title>{dreams(season.count)} came true</Title>
          {season.photos.length > 0 && (
            <Polaroids photos={season.photos} compact onPhotoError={options.onPhotoError} />
          )}
        </>
      ),
    });
  }

  if (reel.length > 0) {
    cards.push({
      id: 'reel',
      photos: reel,
      content: (
        <>
          <Title>You were there</Title>
          <Polaroids photos={reel} compact={reel.length > 4} onPhotoError={options.onPhotoError} />
        </>
      ),
    });
  }

  if (closest) {
    cards.push({
      id: 'closest',
      content: (
        <>
          <Hint>The person you shared the most with</Hint>
          <Avatar
            name={closest.name}
            src={closest.avatarUrl}
            className="ring-4 ring-accent-300 animate-scale-in"
            style={{ width: 128, height: 128, fontSize: 44 }}
          />
          <DreamText>{closest.name}</DreamText>
          <Hint>{dreams(closest.count)} came true together in {year}</Hint>
        </>
      ),
    });
  }

  if (restOfCrew.length > 0) {
    cards.push({
      id: 'crew',
      content: (
        <>
          <Title>The rest of your dream crew</Title>
          <ul className="w-full space-y-3">
            {restOfCrew.map((member) => (
              <li
                key={member.id}
                className="flex items-center gap-4 rounded-2xl bg-white/10 px-4 py-3 text-left"
              >
                <Avatar name={member.name} src={member.avatarUrl} size="lg" className="shrink-0" />
                <span className="min-w-0">
                  <span className="block font-bold truncate">{member.name}</span>
                  <span className="block text-sm text-primary-200">{dreams(member.count)} together</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  if (topList) {
    cards.push({
      id: 'top-list',
      content: (
        <>
          <Hint>Your brightest bucket list</Hint>
          <Constellation stars={stars} highlight={topList.starIds} />
          <DreamText>{topList.name}</DreamText>
          <Hint>{dreams(topList.count)} came true here</Hint>
        </>
      ),
    });
  }

  if (dreamerType) {
    cards.push({
      id: 'dreamer-type',
      content: (
        <>
          <Hint>In {year}, you were</Hint>
          <p className="text-5xl font-bold leading-tight text-accent-300 text-balance animate-scale-in">
            {DREAMER_TYPES[dreamerType].name}
          </p>
          <Title>{DREAMER_TYPES[dreamerType].text}</Title>
        </>
      ),
    });
  }

  if (waiting.length > 0) {
    cards.push({
      id: 'waiting',
      content: (
        <>
          <Hint>Still waiting for you</Hint>
          <Title>Is {year + 1} the year?</Title>
          <ul className="w-full space-y-3">
            {waiting.map((dream) => (
              <li key={dream.id} className="rounded-2xl bg-white/10 px-4 py-3">
                <p className="line-clamp-2 break-words">{dream.text}</p>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  cards.push({
    id: 'constellation',
    content: (
      <>
        <Constellation stars={stars} linked />
        <Title>Your {year} constellation</Title>
        <Hint>No one else has a sky like this one.</Hint>
      </>
    ),
  });

  if (story.phase === 'up' && !options.isFullStory) {
    const recap = cards.filter((card) => ['season', 'reel', 'closest'].includes(card.id));
    return [
      ...openingCards(story),
      lookUpCard(story, options),
      ...recap,
      ...closingCards(story, options),
    ];
  }

  cards.push(...closingCards(story, options));
  return cards;
}
