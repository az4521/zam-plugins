// What a recording of phoneperf.mjs says (see speed-recorder.js), as numbers and lines of text.

/** A frame fits a refresh when the next one comes within this many refresh intervals. */
const FITS = 1.5;
/** A frame that takes longer than this many has held up the picture for more than two refreshes. */
const HELD_UP = 2.5;

const mean = (list) => (list.length ? list.reduce((sum, x) => sum + x, 0) / list.length : NaN);

/** The gaps between `times`. */
export const gapsOf = (times) => times.slice(1).map((t, i) => t - times[i]);

/** A function for the percentiles (0 to 1) of `list`. */
export function percentiles(list) {
    const sorted = list.toSorted((a, b) => a - b);
    return (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? NaN;
}

/**
 * The page's refresh interval, from `gaps` between refreshes while the page does nothing. A tenth from
 * the fastest, so neither a page that is still busy nor one early callback counts.
 */
export const refreshInterval = (gaps) => percentiles(gaps)(0.1);

/**
 * How the drawn frames of a recording kept up with the refreshes that the browser offers: one every
 * `intervals.moving` ms while a finger moves, and every `intervals.resting` ms otherwise. A frame is as long as
 * the page's next refresh takes to come after it, so idle motion that the board draws at every other
 * refresh on purpose does not count as late. Returns both kinds of frames apart.
 */
export function pace({ frames, moved, drawn }, intervals) {
    const of = (moving) => {
        const interval = moving ? intervals.moving : intervals.resting;
        // the refresh after the finger's last move is slow again, whatever the frame before it cost
        const lengths = drawn.filter((at) => (moved[at] && moved[at + 1]) === moving).map((at) => frames[at + 1] - frames[at]);
        const upTo = (limit) => lengths.filter((ms) => ms <= limit * interval).length;
        return { count: lengths.length, mean: mean(lengths), within: upTo(FITS) / lengths.length, heldUp: lengths.length - upTo(HELD_UP) };
    };
    return { moving: of(true), resting: of(false) };
}

/** The resolutions of a recording in turn, with the seconds each lasted: [{ ratio, seconds }]. */
export function resolutions({ frames, ratios }) {
    const end = frames.at(-1);
    return ratios.map(([from, ratio], i) => ({ ratio, seconds: ((ratios[i + 1]?.[0] ?? end) - from) / 1000 }));
}

/** What the start of a page says (see window.speed.start), as lines of text. */
export function startLines({ board, art, loaded, marks }) {
    const steps = [["page loaded", loaded], ...marks].toSorted((a, b) => a[1] - b[1]);
    const line = steps.map(([name, at], i) => `${name} ${at.toFixed(0)}${i ? ` (+${(at - steps[i - 1][1]).toFixed(0)})` : ""}`);
    return [`start: the board stands ${board.toFixed(0)} ms after the page was asked for, its pictures are done after ${art.toFixed(0)} ms`, marks.length ? `  ms at each step: ${line.join(", ")}` : `  this build has no marks; page loaded ${loaded.toFixed(0)}`];
}

/** What the part of a build costs in each of `measures`: the mean of the untouched runs around it, less the run without it. */
export function costs(before, without, after) {
    return Object.fromEntries(Object.keys(without).map((name) => [name, (before[name] + after[name]) / 2 - without[name]]));
}
