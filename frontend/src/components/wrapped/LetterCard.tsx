import { useState } from 'react';
import { ApiError, wrapped } from '../../lib/api';
import { letterDrafts } from '../../lib/letterDrafts';
import { Constellation } from './Constellation';
import { Action, Hint, Title } from './parts';

const MAX_LENGTH = 5000;

interface LetterCardProps {
  year: number;
  draftKey: string;
  sealed: boolean;
  onSealed: () => void;
  onClose: () => void;
}

/** A letter to open next December. Sealing is final, so it asks first. */
export function LetterCard({ year, draftKey, sealed, onSealed, onClose }: LetterCardProps) {
  const [text, setText] = useState(() => letterDrafts.get(draftKey));
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSeal = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await wrapped.sealLetter(text.trim());
    } catch (err) {
      // 409: an earlier attempt got through even though its answer was lost
      if (!(err instanceof ApiError && err.status === 409)) {
        setError('Your letter wasn’t sealed, but your draft is safe here. Please try again.');
        setIsSaving(false);
        return;
      }
    }
    letterDrafts.clear(draftKey);
    onSealed();
  };

  if (sealed) {
    return (
      <>
        <Constellation stars={[]} />
        <Title>Your letter is sealed</Title>
        <Hint>It will be waiting for you in December {year + 1}.</Hint>
        <Action onClick={onClose}>Back to my lists</Action>
      </>
    );
  }

  return (
    <>
      <Title>Dear me, next December…</Title>
      <Hint>What do you hope will have come true?</Hint>
      <textarea
        id="wrapped-letter"
        aria-label={`Letter to yourself in December ${year + 1}`}
        value={text}
        maxLength={MAX_LENGTH}
        rows={7}
        disabled={isSaving}
        onChange={(e) => {
          setText(e.target.value);
          setIsConfirming(false);
          letterDrafts.set(draftKey, e.target.value);
        }}
        placeholder="I hope you finally…"
        className="pointer-events-auto select-text w-full resize-none rounded-2xl bg-white/10 border border-white/25 p-4 text-base text-left text-white placeholder:text-primary-200/70 focus:outline-none focus:border-accent-300"
      />
      {error && (
        <p role="alert" className="text-sm text-accent-200">
          {error}
        </p>
      )}
      {isConfirming ? (
        <>
          <Hint>Once sealed, you can’t read or change it until next December.</Hint>
          <div className="flex items-center gap-2">
            <Action onClick={handleSeal} disabled={isSaving}>
              {isSaving ? 'Sealing…' : 'Seal it'}
            </Action>
            <Action quiet onClick={() => setIsConfirming(false)} disabled={isSaving}>
              Keep writing
            </Action>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <Action onClick={() => setIsConfirming(true)} disabled={!text.trim()}>
            Seal my letter
          </Action>
          <Action quiet onClick={onClose}>
            Not now
          </Action>
        </div>
      )}
    </>
  );
}
