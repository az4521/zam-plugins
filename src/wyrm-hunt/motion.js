// Whether the player's system asks for less motion.

const QUERY = "(prefers-reduced-motion: reduce)";
// there is none in the tests
const query = globalThis.matchMedia?.(QUERY);

/** Whether things should move less; it can change while the game is open. */
export const lessMotion = () => !!query?.matches;

const watched = globalThis.matchMedia?.(QUERY);
/** Runs `fn` whenever that changes. It has a query of its own: Chromium drops the event of one whose `matches` was read since the change. */
export const onMotionChange = (fn) => watched?.addEventListener("change", fn);
