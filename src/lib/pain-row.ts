/** Where a panel starts in the row and how much of it shows, as parts of the row's width. */
export interface Place {
  from: number;
  share: number;
}

/** How long a pointer rests on a panel or a slab to open it. One on its way across opens nothing. */
export const INTENT = 70;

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

/** The G in five slabs (PainMark), in the units of its drawing: how tall one is, and the air under it. */
export const SLAB = 8.3;
const AIR = 6;
const CLOSED = [0, 1, 2, 3, 4].map((i) => AIR + i * (SLAB + AIR));
/** How much more air there is where the stack opens. `apart` is how far it is pulled, from 0 to 1. */
const opening = (apart: number) => 12 + 18 * apart;

/** How high the slabs stand: the stack opens over the one that is `picked`, or under the top one. */
export const stackUp = (picked: number, apart: number): number[] =>
  CLOSED.map((foot, i) => (i > Math.min(picked, 3) ? foot + opening(apart) : foot));

/**
 * The slab at `height`: its side, or its top, which shows in the air over it. The upper ones are
 * looked for where they hang, so each stays there until the pointer gets to it and it comes down.
 */
export const slabAt = (height: number, picked: number, apart: number): number =>
  Math.max(
    1,
    CLOSED.filter((foot, i) => (i > picked ? foot + opening(apart) : foot) <= height).length,
  ) - 1;
