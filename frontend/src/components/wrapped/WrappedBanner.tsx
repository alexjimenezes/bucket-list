import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { wrapped } from '../../lib/api';

/** Way into the wrap up. Renders nothing while loading, out of season or on error. */
export function WrappedBanner() {
  const { data } = useQuery({
    queryKey: ['wrapped-status'],
    queryFn: wrapped.status,
  });

  if (!data?.season) return null;

  const { year, phase } = data.season;

  return (
    <Link
      to="/wrapped"
      className="flex items-center justify-between gap-4 mb-6 px-6 py-5 rounded-[--radius-xl] bg-night text-white shadow-soft-lg hover:-translate-y-0.5 transition-transform animate-fade-in focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-300"
    >
      <span>
        <span className="block text-lg font-bold">
          {phase === 'up' ? `Look up, ${year + 1} is waiting` : `Your ${year} is written in the stars`}
        </span>
        <span className="block text-sm text-primary-200 mt-0.5">{phase === 'up' ? 'Choose the dreams to steer by' : 'See the year you lived'}</span>
      </span>
      <span className="shrink-0 rounded-full bg-accent-300 text-primary-900 text-sm font-bold px-4 py-2">
        Open
      </span>
    </Link>
  );
}
