import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import type { StoryCard } from './cards';

const SWIPE_DISTANCE = 50;

const isField = (target: EventTarget) =>
  target instanceof Element && target.matches('input, textarea, select');

interface StoryPlayerProps {
  cards: StoryCard[];
  onClose: () => void;
}

/**
 * Full-screen story. Tap the left third to go back and the rest to go forward,
 * swipe, or use the arrow keys. It never advances by itself.
 * Cards let taps through unless an element sets `pointer-events-auto`.
 */
export function StoryPlayer({ cards, onClose }: StoryPlayerProps) {
  const [index, setIndex] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const isLast = index === cards.length - 1;

  const next = useCallback(
    () => setIndex((i) => Math.min(i + 1, cards.length - 1)),
    [cards.length]
  );
  const previous = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // Arrows move the cursor while writing
      if (e.target && isField(e.target)) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') previous();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [next, previous, onClose]);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // Move focus to each card so screen readers announce it
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, [index]);

  // Photos are full size, so only load the next card's ahead of time
  useEffect(() => {
    cards[index + 1]?.photos?.forEach((photo) => {
      new Image().src = photo.url;
    });
  }, [cards, index]);

  const handleTouchEnd = (e: TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) next();
    else previous();
  };

  const zone = 'absolute inset-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-300';

  return (
    <div
      className="fixed inset-0 z-50 h-dvh bg-night text-white flex justify-center select-none touch-pan-y"
      onTouchStart={(e) => {
        touchStart.current =
          e.touches.length === 1 && !isField(e.target)
            ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      }}
      onTouchEnd={handleTouchEnd}
    >
      {index > 0 && (
        <button type="button" aria-label="Previous" onClick={previous} className={`${zone} left-0 w-1/3`} />
      )}
      {!isLast && (
        <button type="button" aria-label="Next" onClick={next} className={`${zone} right-0 w-2/3`} />
      )}

      <div className="relative w-full max-w-md h-full flex flex-col pointer-events-none px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-1.5" aria-hidden="true">
          {cards.map((card, i) => (
            <div
              key={card.id}
              className={`h-1 flex-1 rounded-full transition-colors ${i <= index ? 'bg-white' : 'bg-white/25'}`}
            />
          ))}
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="pointer-events-auto w-11 h-11 -mr-3 text-xl text-white/80 hover:text-white rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-300"
          >
            ✕
          </button>
        </div>

        <div
          key={cards[index].id}
          ref={cardRef}
          tabIndex={-1}
          role="group"
          aria-label={`${index + 1} of ${cards.length}`}
          className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 text-center focus:outline-none animate-fade-in"
        >
          {cards[index].content}
        </div>
      </div>
    </div>
  );
}
