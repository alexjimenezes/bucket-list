import type { WrappedStory } from '../../types';

const WIDTH = 320;
const HEIGHT = 240;
const MARGIN = 20;
const MAX_LINKED_STARS = 40;
const DAY_MS = 86_400_000;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

/** Left to right through the year; height depends only on the dream, so stars never move. */
function position({ id, day }: WrappedStory['stars'][number]) {
  const yearStart = Date.UTC(Number(day.slice(0, 4)), 0, 1);
  const progress = (Date.parse(day) - yearStart) / DAY_MS / 365;
  return {
    x: MARGIN + progress * (WIDTH - 2 * MARGIN),
    y: MARGIN + hash(id) * (HEIGHT - 2 * MARGIN),
  };
}

const BACKGROUND = Array.from({ length: 45 }, (_, i) => ({
  x: hash(`x${i}`) * WIDTH,
  y: hash(`y${i}`) * HEIGHT,
  r: 0.4 + hash(`r${i}`) * 0.7,
}));

export function Constellation({
  stars,
  linked = false,
  highlight,
}: {
  stars: WrappedStory['stars'];
  linked?: boolean;
  /** Dim every star except these */
  highlight?: string[];
}) {
  const bright = highlight && new Set(highlight);
  const points = stars.map((star) => ({ ...position(star), id: star.id }));
  const radius = points.length > MAX_LINKED_STARS ? 2.5 : 4;
  // The whole sky lights up within about three seconds, however many stars there are
  const step = Math.min(0.35, 3 / Math.max(points.length, 1));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full"
      role="img"
      aria-label={
        stars.length === 0
          ? 'A dark sky, waiting for its first star'
          : `Your constellation, with ${stars.length} ${stars.length === 1 ? 'star' : 'stars'}`
      }
    >
      {BACKGROUND.map((dot, i) => (
        <circle key={i} cx={dot.x} cy={dot.y} r={dot.r} fill="#ffffff" opacity={0.45} />
      ))}
      {linked && points.length > 1 && points.length <= MAX_LINKED_STARS && (
        <polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          pathLength={1}
          fill="none"
          stroke="#fcd34d"
          strokeOpacity={0.5}
          strokeLinejoin="round"
          className="animate-draw-line"
        />
      )}
      {points.map((p, i) => (
        <g key={p.id} className="animate-star-in" style={{ animationDelay: `${i * step}s` }}>
          <g opacity={bright && !bright.has(p.id) ? 0.25 : 1}>
            <circle cx={p.x} cy={p.y} r={radius * 2.4} fill="#fcd34d" opacity={0.18} />
            <circle cx={p.x} cy={p.y} r={radius} fill="#fcd34d" />
          </g>
        </g>
      ))}
    </svg>
  );
}
