// How often the board draws while nothing but idle motion shows (breathing, wind, pulsing
// hexes): every nth screen refresh, with n as large as keeps 60 frames a second, so a 120 Hz
// screen draws 60 and a 144 Hz one 72. Screens below 120 Hz draw every refresh: 60 frames
// a second on a 90 Hz screen would be uneven.

/** Refreshes per measurement. */
const BATCH = 30;
/** The refresh interval is the fastest pace of this many recent batches, so a busy stretch does not look like a slower screen. */
const PACES = 16;
/** Gaps longer than this are pauses (a hidden tab, a stall), not the screen's pace. */
const PAUSE_MS = 100;

/** How many screen refreshes each frame of idle motion covers, for a screen that refreshes every `interval` ms. */
export function frameDivisor(interval) {
    // the tolerance keeps a 119.9 Hz screen at every second refresh
    return Math.max(1, Math.floor(1000 / interval / 60 + 0.05));
}

/** Resolves when the page has nothing else to do, or soon anyway. */
export const idle = () => new Promise((resolve) => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 200 }) : setTimeout(resolve, 50)));

export class Pacer {
    constructor() {
        this.gaps = new Float64Array(BATCH);
        this.count = 0;
        this.paces = [];
        // unknown until the first batch: every refresh draws
        this.interval = 0;
        this.divisor = 1;
    }

    /** Records the time between two refreshes (every one, drawn or not). */
    sample(gap) {
        if (gap <= 0 || gap > PAUSE_MS) return;
        this.gaps[this.count++] = gap;
        if (this.count < BATCH) return;
        this.count = 0;
        // a tenth from the fastest, so one early callback does not count
        this.paces.push(this.gaps.sort()[BATCH / 10]);
        if (this.paces.length > PACES) this.paces.shift();
        this.interval = Math.min(...this.paces);
        this.divisor = frameDivisor(this.interval);
    }

    /** Whether idle motion waits at this refresh, `since` ms after the last frame drawn. */
    waits(since) {
        return since < (this.divisor - 0.5) * this.interval;
    }
}

/**
 * Lets `figure` stand still in frames that draw everything else: while its `resting` is true, or nobody
 * sees it, its bones and their positions are left as they are.
 */
export function makeRestable(figure) {
    figure.resting = false;
    const updateMatrixWorld = figure.updateMatrixWorld;
    figure.updateMatrixWorld = function (force) {
        if (!this.resting && this.visible) updateMatrixWorld.call(this, force);
    };
    figure.traverse((o) => {
        if (!o.isSkinnedMesh) return;
        const update = o.skeleton.update;
        o.skeleton.update = function () {
            if (!figure.resting) update.call(this);
        };
    });
}

/**
 * Lets whoever poses `root` work out where all of it is by itself, and say so with `root.isPlaced = true`: the
 * next picture takes that as it is and does not work it out again.
 */
export function makePlaceable(root) {
    root.isPlaced = false;
    const updateMatrixWorld = root.updateMatrixWorld;
    root.updateMatrixWorld = function (force) {
        if (!this.isPlaced) updateMatrixWorld.call(this, force);
        this.isPlaced = false;
    };
}

/**
 * The seconds to animate a dragon or dwarf by in this frame, 0 while it rests. One that only
 * breathes moves in `idleDue` frames alone, so its breathing looks the same whether or not the
 * camera moves around it; one that `acts` moves in every frame.
 */
export function figureStep(being, acts, idleDue, dt) {
    being.owed = (being.owed || 0) + dt;
    being.figure.resting = !acts && !idleDue;
    if (being.figure.resting) return 0;
    const step = being.owed;
    being.owed = 0;
    return step;
}
