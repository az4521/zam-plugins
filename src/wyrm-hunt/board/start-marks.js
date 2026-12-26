// Where the time goes until the board stands: a performance mark named "board:<step>" as each step of
// its start ends. Only a page with `?perf` sets them. phoneperf.mjs and `look.mjs counts start` print them.

const marks = new URLSearchParams(globalThis.location?.search).has("perf");

/** Notes that the board's start has come as far as `step`. */
export const markStart = marks ? (step) => performance.mark("board:" + step) : () => {};

// the page is unpacked, and its script runs
markStart("script unpacked");
