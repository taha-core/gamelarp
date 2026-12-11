/**
 * Who gets the GSAP animations: desktop-sized screens with a mouse, unless the visitor asked
 * their system for reduced motion. Kept apart from director.ts so checking it doesn't load GSAP.
 */
export const MOTION_QUERY =
  "(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
