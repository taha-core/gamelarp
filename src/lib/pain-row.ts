/** Where a panel starts in the row and how much of it shows, as parts of the row's width. */
export interface Place {
  from: number;
  share: number;
}

const OPEN = 0.45;
/** A closed panel that is pointed at while another one is locked open. */
const PEEK = 0.2;

/**
 * The five panels side by side: the open one takes 45%, the others share the rest equally. Whatever
 * is pointed at only ever grows around the pointer, so nothing slips away from under it.
 */
export function rowLayout(open: number, peek: number | null = null, count = 5): Place[] {
  const peeking = peek !== null && peek !== open;
  const rest = (1 - OPEN - (peeking ? PEEK : 0)) / (count - (peeking ? 2 : 1));
  let from = 0;
  return Array.from({ length: count }, (_, i) => {
    const share = i === open ? OPEN : peeking && i === peek ? PEEK : rest;
    const place = { from, share };
    from += share;
    return place;
  });
}

/**
 * The meter's magnets. `at` is where the finger is, from 1 to `count`; the handle holds on to a
 * level while the finger is near it and hurries across the space between two.
 */
export function pull(at: number, count = 5): number {
  const held = Math.min(count, Math.max(1, at));
  const nearest = Math.round(held);
  const off = (held - nearest) * 2; // -1 to 1, halfway to the next level on either side
  return nearest + (Math.sign(off) * Math.abs(off) ** 2.4) / 2;
}
