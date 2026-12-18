import type { ReactNode } from 'react';
import type { WrappedPhoto } from '../../types';
import { cn } from '../../lib/utils';

const TILTS = ['-rotate-3', 'rotate-2', 'rotate-3', '-rotate-2'];

export function Title({ children }: { children: ReactNode }) {
  return <h2 className="text-3xl font-bold leading-tight text-balance">{children}</h2>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-primary-200">{children}</p>;
}

export function BigNumber({ children }: { children: ReactNode }) {
  return <p className="text-8xl font-bold text-accent-300 animate-scale-in">{children}</p>;
}

/** Text written by the user, up to 500 characters long */
export function DreamText({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-full">
      <p className="text-3xl font-bold leading-tight line-clamp-4 break-words">{children}</p>
    </div>
  );
}

export function Action({
  type = 'button',
  onClick,
  disabled,
  quiet = false,
  children,
}: {
  type?: 'button' | 'submit';
  onClick?: () => void;
  disabled?: boolean;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'pointer-events-auto rounded-full font-bold px-6 py-3 transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60',
        quiet ? 'text-primary-200 hover:text-white' : 'bg-accent-300 text-primary-900 hover:bg-accent-200'
      )}
    >
      {children}
    </button>
  );
}

export function Polaroids({
  photos,
  compact,
  onPhotoError,
}: {
  photos: WrappedPhoto[];
  compact: boolean;
  onPhotoError: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {photos.map((photo, i) => (
        <figure
          key={photo.itemId}
          className={`bg-white p-1.5 pb-2 shadow-soft-xl ${compact ? 'w-24' : 'w-32'} ${TILTS[i % TILTS.length]}`}
        >
          <img
            src={photo.url}
            alt=""
            onError={onPhotoError}
            className="w-full aspect-square object-cover bg-gray-200 animate-develop"
            style={{ animationDelay: `${i * 0.25}s` }}
          />
          <figcaption className="mt-1.5 text-xs text-gray-700 truncate">{photo.text}</figcaption>
        </figure>
      ))}
    </div>
  );
}
