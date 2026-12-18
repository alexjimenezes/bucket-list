import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { buildCards } from '../components/wrapped/cards';
import { StoryPlayer } from '../components/wrapped/StoryPlayer';
import { useAuth } from '../hooks/useAuth';
import { ApiError, wrapped } from '../lib/api';
import type { WrappedPhoto, WrappedStory } from '../types';

const QUERY_KEY = ['wrapped'];
const LINK_LIFETIME_MS = 55 * 60 * 1000;

/** Keep the story being watched and take only fresh photo links, which expire after an hour */
function withFreshLinks(current: WrappedStory, latest: WrappedStory): WrappedStory {
  const urls = new Map(
    [...(latest.season?.photos ?? []), ...latest.reel].map((p) => [p.itemId, p.url])
  );
  const refresh = (photos: WrappedPhoto[]) =>
    photos.map((p) => ({ ...p, url: urls.get(p.itemId) ?? p.url }));

  return {
    ...current,
    season: current.season && { ...current.season, photos: refresh(current.season.photos) },
    reel: refresh(current.reel),
  };
}

export default function Wrapped() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data: story, dataUpdatedAt, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { story: latest } = await wrapped.get();
      const current = queryClient.getQueryData<WrappedStory>(QUERY_KEY);
      return current ? withFreshLinks(current, latest) : latest;
    },
    // One story per visit: never refresh while watching, always start fresh next time
    staleTime: Infinity,
    gcTime: 0,
  });

  const handleClose = useCallback(() => navigate('/'), [navigate]);

  const handlePhotoError = useCallback(() => {
    // A photo that fails while its link is still valid won't be fixed by a new one
    if (Date.now() - dataUpdatedAt > LINK_LIFETIME_MS) refetch();
  }, [dataUpdatedAt, refetch]);

  const handleSealed = useCallback(() => {
    queryClient.setQueryData<WrappedStory>(QUERY_KEY, (s) => s && { ...s, letterSealed: true });
  }, [queryClient]);

  const cards = useMemo(
    () =>
      story
        ? buildCards(story, {
            draftKey: `${user?.id}:${story.year}`,
            onSealed: handleSealed,
            onClose: handleClose,
            onPhotoError: handlePhotoError,
          })
        : [],
    [story, user?.id, handleSealed, handleClose, handlePhotoError]
  );

  if (story) {
    return <StoryPlayer cards={cards} onClose={handleClose} />;
  }

  if (error instanceof ApiError && error.status === 404) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="fixed inset-0 z-50 bg-night text-white flex flex-col items-center justify-center gap-5 px-6 text-center">
      {error && !isFetching ? (
        <>
          <p className="text-xl font-bold">The sky is cloudy right now</p>
          <p className="text-primary-200">We couldn’t load your year.</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-full bg-accent-300 text-primary-900 font-bold px-6 py-3"
            >
              Try again
            </button>
            <button type="button" onClick={handleClose} className="px-4 py-3 text-primary-200">
              Back to my lists
            </button>
          </div>
        </>
      ) : (
        <p role="status" className="text-xl font-bold animate-pulse">
          Finding your stars…
        </p>
      )}
    </div>
  );
}
