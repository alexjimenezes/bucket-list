import { useState } from 'react';
import { Action, Hint, Title } from './parts';

/** Last year's letter, sealed until the reader chooses to open it */
export function PastLetterCard({ year, body }: { year: number; body: string }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <>
        <div
          aria-hidden="true"
          className="relative w-48 h-32 rounded-lg bg-primary-100 shadow-soft-xl animate-scale-in overflow-hidden"
        >
          <div className="absolute inset-x-0 top-0 h-16 bg-primary-200 [clip-path:polygon(0_0,100%_0,50%_100%)]" />
          <div className="absolute left-1/2 top-12 -translate-x-1/2 w-10 h-10 rounded-full bg-accent-300 text-primary-900 flex items-center justify-center text-lg">
            ★
          </div>
        </div>
        <Hint>In December {year}, you wrote to yourself</Hint>
        <Title>Your letter is ready</Title>
        <Action onClick={() => setIsOpen(true)}>Open my letter</Action>
      </>
    );
  }

  return (
    <>
      <Hint>From you, December {year}</Hint>
      <div
        tabIndex={0}
        aria-label={`Your letter from December ${year}`}
        className="pointer-events-auto select-text w-full min-h-0 overflow-y-auto rounded-2xl bg-white text-gray-800 text-left p-5 shadow-soft-xl animate-fade-in focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-300"
      >
        <p className="whitespace-pre-wrap break-words leading-relaxed">{body}</p>
      </div>
      <Hint>Tap outside the letter to continue.</Hint>
    </>
  );
}
