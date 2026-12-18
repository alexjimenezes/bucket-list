import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bucketLists, items, wrapped } from '../../lib/api';
import { cn } from '../../lib/utils';
import type { NorthStarCandidate, WrappedStory } from '../../types';
import { Action, Hint, Title } from './parts';

const MAX_STARS = 3;
const FIELD =
  'w-full rounded-xl bg-white/10 border border-white/25 px-3 py-2 text-base text-white placeholder:text-primary-200/70 focus:outline-none focus:border-accent-300';

interface NorthStarsCardProps {
  year: number;
  northStars: WrappedStory['northStars'];
  candidates: NorthStarCandidate[];
  /** Dreams ticked but not saved; null when not choosing */
  selection: string[] | null;
  onSelect: (selection: string[] | null) => void;
  onSaved: (itemIds: string[]) => void;
  onAdded: (candidate: NorthStarCandidate) => void;
  isLast: boolean;
  onClose: () => void;
}

function NewDreamForm({
  onAdded,
  onCancel,
  onClose,
}: {
  onAdded: (candidate: NorthStarCandidate) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [listId, setListId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data, isError } = useQuery({ queryKey: ['bucket-lists'], queryFn: bucketLists.list });

  const lists = data?.bucketLists;
  const list = lists?.find((l) => l.id === listId) ?? lists?.[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!list || !text.trim() || isSaving) return;

    setIsSaving(true);
    setFailed(false);
    try {
      const { item } = await items.create(list.id, text.trim());
      queryClient.invalidateQueries({ queryKey: ['bucket-lists'] });
      queryClient.invalidateQueries({ queryKey: ['bucket-list', list.id] });
      onAdded({
        id: item.id,
        text: item.text,
        done: false,
        listName: list.name,
        shared: list.members.length > 1,
      });
    } catch {
      setFailed(true);
      setIsSaving(false);
    }
  };

  if (lists?.length === 0) {
    return (
      <>
        <Hint>Dreams live in a bucket list. Create your first one, then come back to choose.</Hint>
        <Action onClick={onClose}>Create a list</Action>
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="pointer-events-auto w-full space-y-3 text-left">
      <label className="block text-sm text-primary-200">
        New dream
        <input
          id="north-star-text"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          className={`${FIELD} mt-1`}
        />
      </label>
      <label className="block text-sm text-primary-200">
        Add it to
        <select
          id="north-star-list"
          value={list?.id ?? ''}
          onChange={(e) => setListId(e.target.value)}
          className={`${FIELD} mt-1 [&>option]:text-gray-900`}
        >
          {lists?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.members.length > 1 ? ' (shared)' : ''}
            </option>
          ))}
        </select>
      </label>
      {list && list.members.length > 1 && (
        <p className="text-sm text-primary-200">Everyone on this list will see it.</p>
      )}
      {(failed || isError) && (
        <p role="alert" className="text-sm text-accent-200">
          {failed ? 'Your dream wasn’t added. Please try again.' : 'Your lists didn’t load. Please try again later.'}
        </p>
      )}
      <div className="flex justify-center gap-2">
        <Action type="submit" disabled={!list || !text.trim() || isSaving}>
          {isSaving ? 'Adding…' : 'Add dream'}
        </Action>
        <Action quiet onClick={onCancel} disabled={isSaving}>
          Cancel
        </Action>
      </div>
    </form>
  );
}

/** Choose up to three dreams to steer the new year by */
export function NorthStarsCard({
  year,
  northStars,
  candidates,
  selection,
  onSelect,
  onSaved,
  onAdded,
  isLast,
  onClose,
}: NorthStarsCardProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const saved = northStars.flatMap((star) => star.itemId ?? []);

  if (northStars.length > 0 && selection === null) {
    return (
      <>
        <Hint>Your North Stars for {year}</Hint>
        <ul className="w-full space-y-3">
          {northStars.map((star, i) => (
            <li
              key={star.itemId ?? i}
              className="flex items-center gap-3 rounded-2xl border border-accent-300/60 bg-accent-300/10 px-4 py-4 text-left"
            >
              <span aria-hidden="true" className="text-2xl text-accent-300">★</span>
              <span className="min-w-0">
                <span className="font-bold line-clamp-2 break-words">{star.text}</span>
                {star.done && <span className="block text-sm text-accent-200">Already came true</span>}
              </span>
            </li>
          ))}
        </ul>
        <Title>Keep them in sight</Title>
        <div className="flex items-center gap-2">
          {isLast && <Action onClick={onClose}>Back to my lists</Action>}
          <Action quiet onClick={() => onSelect(saved)}>
            Change
          </Action>
        </div>
      </>
    );
  }

  const chosen = selection ?? [];
  const isFull = chosen.length >= MAX_STARS;

  const handleSave = async () => {
    setIsSaving(true);
    setFailed(false);
    try {
      await wrapped.saveNorthStars(chosen);
      onSaved(chosen);
    } catch {
      setFailed(true);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Title>Choose your North Stars</Title>
      <Hint>Up to three dreams to steer {year} by.</Hint>
      {isAdding ? (
        <NewDreamForm
          onAdded={(candidate) => {
            onAdded(candidate);
            if (!isFull) onSelect([...chosen, candidate.id]);
            setIsAdding(false);
          }}
          onCancel={() => setIsAdding(false)}
          onClose={onClose}
        />
      ) : (
        <>
          {candidates.length > 0 && (
            <ul className="pointer-events-auto w-full min-h-0 overflow-y-auto space-y-2 p-1">
              {candidates.map((dream) => {
                const isChosen = chosen.includes(dream.id);
                return (
                  <li key={dream.id}>
                    <button
                      type="button"
                      aria-pressed={isChosen}
                      disabled={isSaving || (isFull && !isChosen)}
                      onClick={() =>
                        onSelect(
                          isChosen ? chosen.filter((id) => id !== dream.id) : [...chosen, dream.id]
                        )
                      }
                      className={cn(
                        'flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white',
                        isChosen ? 'border-accent-300 bg-accent-300/15' : 'border-white/15 bg-white/10'
                      )}
                    >
                      <span aria-hidden="true" className={isChosen ? 'text-accent-300' : 'text-white/40'}>
                        {isChosen ? '★' : '☆'}
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-2 break-words">{dream.text}</span>
                        <span className="block text-xs text-primary-200 truncate">{dream.listName}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {failed && (
            <p role="alert" className="text-sm text-accent-200">
              Your stars weren’t saved. Please try again.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-2">
            {candidates.length > 0 && (
              <Action
                onClick={handleSave}
                disabled={isSaving || (chosen.length === 0 && northStars.length === 0)}
              >
                {isSaving ? 'Saving…' : 'Save my stars'}
              </Action>
            )}
            <Action quiet={candidates.length > 0} onClick={() => setIsAdding(true)} disabled={isSaving}>
              New dream
            </Action>
          </div>
        </>
      )}
    </>
  );
}
