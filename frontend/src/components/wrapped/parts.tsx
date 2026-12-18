import type { ReactNode } from 'react';
import type { WrappedPhoto } from '../../types';

const TILTS = ['-rotate-3', 'rotate-2', 'rotate-3', '-rotate-2'];

export function Title({ children }: { children: ReactNode }) {
  return <h2 className="text-3xl font-bold leading-tight text-balance">{children}</h2>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-primary-200">{children}</p>;
}

export function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pointer-events-auto rounded-full bg-accent-300 text-primary-900 font-bold px-6 py-3 hover:bg-accent-200 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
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
