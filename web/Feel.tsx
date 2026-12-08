import type { Feel } from '../shared/types.ts';
import type { ActionButton } from './bits.tsx';

// 🥪 😖 ugh / 😍 like (D-774, D-785): two taps among a card's buttons, only you set them. Tap the lit one again to clear.
// Set → a quiet chip under the card's first row (that row stays name · state · score · priority).

export function feelButtons(feel: Feel | undefined, set: (to: Feel | null) => void): ActionButton[] {
  return [
    { icon: '😖', label: feel === 'ugh' ? 'Not ugh any more' : 'Ugh', key: '', onClick: () => set(feel === 'ugh' ? null : 'ugh') },
    { icon: '😍', label: feel === 'like' ? 'Not a favourite' : 'Like', key: '', onClick: () => set(feel === 'like' ? null : 'like') },
  ];
}

export function FeelChip({ feel }: { feel?: Feel }) {
  if (!feel) return null;
  return feel === 'ugh' ? (
    <span className="feel-chip ugh" title="You dread this one: Moma puts it between two things you like">😖 ugh</span>
  ) : (
    <span className="feel-chip like" title="You like this one: Moma may put a dreaded item right after it">😍 like</span>
  );
}
