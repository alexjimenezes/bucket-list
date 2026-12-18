import type { ReactNode } from 'react';
import type { WrappedPhoto, WrappedStory } from '../../types';
import { Constellation } from './Constellation';
import { Action, Hint, Polaroids, Title } from './parts';

export interface StoryCard {
  id: string;
  content: ReactNode;
  /** Images to load before the card is shown */
  photos?: WrappedPhoto[];
}

interface CardOptions {
  onClose: () => void;
  onPhotoError: () => void;
}

function monthName(month: number): string {
  return new Date(2000, month - 1, 1).toLocaleDateString('en-US', { month: 'long' });
}

const dreams = (count: number) => `${count} ${count === 1 ? 'dream' : 'dreams'}`;

function quietCards(story: WrappedStory, { onClose }: CardOptions): StoryCard[] {
  const [oldest] = story.waiting;
  const cards: StoryCard[] = [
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
          {!oldest && <Action onClick={onClose}>Plant your first dream</Action>}
        </>
      ),
    },
  ];

  if (oldest) {
    cards.push({
      id: 'quiet-waiting',
      content: (
        <>
          <Hint>The dream you’ve held the longest</Hint>
          <div className="max-w-full">
            <p className="text-3xl font-bold leading-tight line-clamp-4 break-words">{oldest.text}</p>
          </div>
          <Hint>What’s one small step you could take this week?</Hint>
          <Action onClick={onClose}>Back to my lists</Action>
        </>
      ),
    });
  }

  return cards;
}

/** The cards for a story. Anything with nothing to show is left out. */
export function buildCards(story: WrappedStory, options: CardOptions): StoryCard[] {
  if (story.quiet) return quietCards(story, options);

  const { year, stars, total, includesGroup, season, reel } = story;
  const cards: StoryCard[] = [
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

  cards.push({
    id: 'constellation',
    content: (
      <>
        <Constellation stars={stars} linked />
        <Title>Your {year} constellation</Title>
        <Hint>No one else has a sky like this one.</Hint>
        <Action onClick={options.onClose}>Back to my lists</Action>
      </>
    ),
  });

  return cards;
}
