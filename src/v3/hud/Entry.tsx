// What the entry form carries in V3 on top of what every look has: the card it
// is printed on, boxes for the letters, and a tick for the level.
import { useEffect, useState, type RefObject } from 'react';
import { Cross } from './marks';

const PLACES = 3;

/** The card's shadow and its paper. */
export const EntryCard = () => (
  <>
    <span aria-hidden="true" className="v3-shade" />
    <span aria-hidden="true" className="v3-paper v3-entry-paper" />
  </>
);

/** A box on the form, crossed when it is the one. */
export const Tick = ({ on }: { on: boolean }) => <span aria-hidden="true" className="v3-tick">{on && <Cross />}</span>;

/**
 * The initials as they are typed, one letter to a box, laid under the real
 * input. That keeps the focus, the keyboard and the screen reader; this only
 * shows what is in it. `missed` counts how often someone tried to start
 * without any: the boxes shake their heads.
 */
export function Plates({ value, input, missed }: { value: string; input: RefObject<HTMLInputElement | null>; missed: number }) {
  const [caret, setCaret] = useState<number | null>(null);
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const follow = () => setCaret(document.activeElement === field ? field.selectionStart : null);
    follow();
    document.addEventListener('selectionchange', follow);
    field.addEventListener('focus', follow);
    field.addEventListener('blur', follow);
    return () => {
      document.removeEventListener('selectionchange', follow);
      field.removeEventListener('focus', follow);
      field.removeEventListener('blur', follow);
    };
  }, [input, value]);
  return (
    <div aria-hidden="true" className="v3-plates" data-missed={missed > 0 || undefined} key={missed}>
      {Array.from({ length: PLACES }, (_, i) => (
        <span data-caret={(caret !== null && Math.min(caret, PLACES - 1) === i) || undefined} data-empty={!value[i] || undefined} key={i}>
          {value[i] ?? 'ABC'[i]}
        </span>
      ))}
    </div>
  );
}
