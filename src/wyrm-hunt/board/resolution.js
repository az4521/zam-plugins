// How sharp the board renders. Its cost grows with the number of pixels drawn, and a phone
// screen has two to three device pixels per CSS pixel: the board goes down from what the
// screen has (up to 2 device pixels per CSS pixel) while frames miss the screen's refreshes.
//
// It starts where it held the last time, or a step above that if no step was too much then: otherwise short
// games would never get past one that something else had slowed down. A phone that has no last time starts lower than its
// screen (see firstRatio): most cannot hold it, and would show that in the first turns of the camera. From
// such a start it soon rises, until a step was too much.
//
// A 120 Hz screen leaves a frame 8.3 ms, a 60 Hz one 16.7 ms. Which of them this is cannot be told from
// slow frames: a phone that needs 14 ms for each shows it at every second refresh, just as a 60 Hz screen would.
// So the board leaves a few refreshes without a picture when it does not know the pace, or most frames seem late (see peek):
// their pace is the screen's. A browser on a phone refreshes that often only while a finger moves; without one it
// offers 60 frames a second, and more are not asked of the board then on any screen.
//
// Every change of the resolution holds up a frame, so there are few. When the board is far too slow the first change goes
// straight to about where it should hold. It rises again only after a long time without trouble, and waits
// three times as long after each time that was too much. If even the lowest resolution does not help, the time
// goes elsewhere (the page's own work, the browser's): then the board stays sharp.

/** Frames per measurement. A phone that draws half of its screen's pace shows it sooner: after so many. */
const BATCH = 40;
const HALF_BATCH = 20;
/** Frames before the first look at the screen's pace. */
const FIRST_PEEK = 10;
/** A frame longer than this many refresh intervals missed a refresh. */
const MISSED = 1.5;
/** A frame longer than this many refresh intervals waited for something besides the board, such as the page's scripts, unless most of them do. */
const STALLED = 3.5;
/** A batch is slow when this share of its frames missed a refresh. */
const SLOW = 0.1;
/** Slow batches in a row that lower the resolution: a short burst of work, such as the start of a camera turn, does not. */
const SLOW_BATCHES = 2;
/** The same while the player leaves the camera alone: the page deals cards and opens games then, and holds up most frames of a phone for up to two seconds, whatever the board costs. */
const SLOW_AT_REST = 4;
/** A batch with at most this many counts towards raising it again. */
const SMOOTH_FRAMES = 1;
/** Smooth batches before the resolution rises: while no level was too much yet, after one was, and at most. */
const EAGER = 10;
const PATIENCE = 30;
const MOST_PATIENCE = 800;
/** Where a phone starts. */
const PHONE = 1.3;
/** Batches at the lowest resolution before it looks at the screen's pace again: the board may have moved to a slower screen, which it would hold with ease. */
const LOOKS_AGAIN = 30;
/** Batches before it tries again, after a lower resolution has not helped. Twice as many the next time. */
const GIVES_UP_FOR = 240;
/** A rise is on trial for this many batches: if one of them is slow, it was too much. */
const TRIAL_BATCHES = 6;
/** How much sharper each rise makes it, and how much less sharp a small step down, and the next one if that has not helped. */
const RISE = 1.15;
const STEP_DOWN = 0.85;
const NEXT_STEP_DOWN = 0.7;
/** How much of a refresh interval a frame should take, and how much of it does not depend on the resolution (measured on a phone). */
const GOAL = 0.9;
const FIXED = 0.4;
/** A lower resolution has helped when at most this share of the frames' delay is left. */
const HELPED = 0.75;
/** The refresh interval that is assumed without a moving finger or mouse, in ms, and the longest there is. */
const SIXTY = 1000 / 60;
/** Refreshes in a row without a picture that show the screen's pace, after one that still waits for the last picture. */
const PEEKS = 3;
/** When a finger starts to move, a phone's browser needs a moment to get up to its pace. */
const GETS_GOING = 2;
/** The first frames after a change pay for it. */
const SETTLES = 4;
/** Frames longer than this are pauses (a hidden tab, card pictures baking), not the board's own cost. */
const PAUSE_MS = 120;

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
/** `ratio` to the next twentieth. */
const rounded = (ratio) => Math.round(ratio * 20) / 20;

/** The resolution to start at: what the last time on this device left as `next` (see Resolution; 0: nobody knows), or else what most phones hold, or the screen's own. */
export const firstRatio = (next, isPhone) => next || (isPhone ? PHONE : Infinity);

export class Resolution {
    /** It starts at `first` (see firstRatio), without it as sharp as the screen. */
    constructor(devicePixelRatio, first = Infinity) {
        this.max = Math.min(devicePixelRatio || 1, 2);
        this.min = Math.min(1, this.max);
        this.ratio = Math.max(this.min, Math.min(this.max, first));
        /**
         * Where to start the next time on this device: Infinity is as sharp as whatever screen that is, 0 says that this
         * time was no guide. Null until something has shown.
         */
        this.next = null;
        /** Whether the board draws at half the screen's pace or less, so that a change is worth holding up a turn of the camera. */
        this.isUrgent = false;
        // the screen's refresh interval in ms while the player moves the camera, 0 until it is known
        this.interval = 0;
        // the refreshes of a peek so far, or null; the batch that waits for it, or null; and whether there was a peek since the last verdict
        this.gaps = null;
        this.waiting = null;
        this.hasPeeked = false;
        // slow batches at the lowest resolution since the last peek
        this.unsure = 0;
        // how many refreshes the player has moved the camera for
        this.moving = 0;
        this.settling = 0;
        // the lengths in ms of the frames of the batch that runs, with the player moving the camera and without
        this.moved = [];
        this.rested = [];
        this.slow = 0;
        this.slowAtRest = 0;
        this.smooth = 0;
        this.patience = EAGER;
        // how many batches it leaves things as they are, once a lower resolution has not helped, and how many the next time
        this.givenUp = 0;
        this.givesUpFor = GIVES_UP_FOR;
        // the last change, while it is not known whether it was good: { from, delay, isAtRest, isSecond }, or for a rise { from, isRise, batches }
        this.trial = null;
    }

    /**
     * Records the refresh that came `ms` after the last one, for which the board drew. `isMoved` says whether the player's finger or
     * mouse moves the camera, and `isCapped` whether idle motion let refreshes pass, which says nothing about what
     * the board can hold. Returns the new pixel ratio when it should change, otherwise null.
     */
    sample(ms, isMoved, isCapped = false) {
        if (this.min === this.max) return null;
        this.moving = isMoved ? this.moving + 1 : 0;
        // without a finger the peek goes on with the next move, and these frames count by themselves
        if (isMoved && this.gaps) return null;
        if (isMoved && this.waiting) {
            const batch = this.waiting;
            this.waiting = null;
            return this.judge(batch, this.interval);
        }
        if (isCapped || ms > PAUSE_MS || (isMoved && this.moving <= GETS_GOING)) return null;
        if (this.settling > 0) {
            this.settling--;
            return null;
        }
        const frames = isMoved ? this.moved : this.rested;
        frames.push(ms);
        if (isMoved && !this.interval && frames.length === FIRST_PEEK) this.gaps = [];
        const isOver = frames.length === BATCH || (frames.length === HALF_BATCH && isMoved && this.interval > 0 && delayOf(frames, this.interval).isHalfRate);
        if (!isOver) return null;
        if (!isMoved) {
            this.rested = [];
            const interval = Math.max(this.interval, SIXTY);
            this.slowAtRest = delayOf(frames, interval).isSlow ? this.slowAtRest + 1 : 0;
            // what was lowered at rest holds there
            if (!this.slowAtRest && this.trial?.isAtRest) this.trial = null;
            if (this.slowAtRest) return this.slowAtRest < SLOW_AT_REST ? null : this.judge(frames, interval, true);
            // frames at 60 a second do not show whether the board holds a faster screen's pace, only whether it is slower than that
            return this.interval > SIXTY * 0.8 ? this.judge(frames, interval) : null;
        }
        this.moved = [];
        // a batch quicker than the screen was thought to be: the board has moved to another one
        const pace = [...frames].sort((a, b) => a - b)[frames.length / 10];
        if (pace < this.interval * 0.8) this.interval = pace;
        // before it goes down, it looks whether the board has moved to a slower one: then most frames seem late
        const isSure = this.interval && (this.hasPeeked || this.givenUp || !delayOf(frames, this.interval).isHalfRate || (this.ratio === this.min && ++this.unsure < LOOKS_AGAIN));
        if (isSure) return this.judge(frames, this.interval);
        this.waiting = frames;
        this.gaps = [];
        return null;
    }

    /** Whether the refresh `ms` after the last one passes without a picture, to see how quickly the next one comes. The camera still moves with the player. */
    peek(ms, isMoved) {
        if (!this.gaps) return false;
        if (!isMoved || this.moving <= GETS_GOING || ms > PAUSE_MS) {
            // it waits for the next move, when the browser has got going
            this.gaps = [];
            return false;
        }
        this.gaps.push(ms);
        if (this.gaps.length <= PEEKS) return true;
        this.interval = Math.min(SIXTY, middle(this.gaps.slice(1)));
        this.gaps = null;
        this.hasPeeked = true;
        this.unsure = 0;
        return false;
    }

    /** Decides what a batch of frames says about the resolution; `isAtRest` for the last of some slow ones while the player left the camera alone. */
    judge(frames, interval, isAtRest = false) {
        this.hasPeeked = false;
        if (this.givenUp > 0) {
            this.givenUp--;
            return null;
        }
        const { missed, delay, isSlow, isHalfRate } = delayOf(frames, interval);
        this.isUrgent = isHalfRate;
        this.slow = isSlow ? this.slow + 1 : 0;
        if (!isSlow) this.slowAtRest = 0;
        const { trial } = this;
        if (trial?.isRise) {
            if (isSlow) {
                this.patience = Math.max(PATIENCE, Math.min(MOST_PATIENCE, this.patience * 3));
                return this.change(trial.from);
            }
            if (++trial.batches === TRIAL_BATCHES) this.trial = null;
            return null;
        }
        if (isSlow) return isAtRest || isHalfRate || this.slow >= SLOW_BATCHES ? this.goDown(delay, isAtRest) : null;
        this.trial = null;
        this.handOn(this.patience === EAGER ? rounded(this.ratio * RISE) : this.ratio);
        this.smooth = missed <= SMOOTH_FRAMES ? this.smooth + 1 : Math.max(0, this.smooth - 2);
        if (this.smooth < this.patience || this.ratio >= this.max) return null;
        const from = this.ratio;
        const next = this.change(from * RISE);
        this.trial = { from, isRise: true, batches: 0 };
        return next;
    }

    /** Has the next time start at `ratio`. */
    handOn(ratio) {
        this.next = ratio >= this.max ? Infinity : ratio;
    }

    /**
     * Lowers the resolution of a board whose frames come `delay` refreshes too late on average. If that was `isAtRest` it says
     * nothing for the next time, when nobody may move the camera either, without which the board never rises again.
     */
    goDown(delay, isAtRest) {
        const { ratio } = this;
        // how late frames come at rest does not compare with a turning camera
        const trial = this.trial?.isAtRest && !isAtRest ? null : this.trial;
        if (!isAtRest) this.patience = Math.max(PATIENCE, this.patience);
        const hasHelped = !trial || delay < trial.delay * HELPED;
        if (hasHelped && (trial || ratio > this.min)) {
            const next = this.change(ratio * Math.min(STEP_DOWN, Math.sqrt((GOAL - FIXED) / (1 + delay - FIXED))));
            if (next) {
                this.trial = { from: ratio, delay, isAtRest };
                // a short game may end before it has shown that this one holds
                if (!isAtRest) this.handOn(next);
            }
            return next;
        }
        if (ratio > this.min) {
            const next = this.change(trial.isSecond ? this.min : ratio * NEXT_STEP_DOWN);
            trial.isSecond = true;
            // still against the resolution that was the first to be too slow
            this.trial = trial;
            if (!isAtRest) this.handOn(this.ratio);
            return next;
        }
        // it has started here and nothing has held: the next time shows whether a low resolution helps at all
        if (!trial) {
            this.next ??= 0;
            return null;
        }
        // it is something else: as sharp as before, and no further try soon
        this.givenUp = this.givesUpFor;
        this.givesUpFor *= 2;
        if (!isAtRest) this.handOn(trial.from);
        return this.change(trial.from);
    }

    change(ratio) {
        const next = rounded(Math.max(this.min, Math.min(this.max, ratio)));
        this.trial = null;
        this.slow = this.slowAtRest = this.smooth = 0;
        this.moved = [];
        this.rested = [];
        // these belong to the resolution before
        this.gaps = this.waiting = null;
        this.hasPeeked = false;
        if (next === this.ratio) return null;
        this.settling = SETTLES;
        this.ratio = next;
        return next;
    }
}

/** How a batch of frames kept up with a screen that refreshes every `interval` ms: how many missed a refresh, by how many refreshes the average one came too late, and what that means. */
function delayOf(frames, interval) {
    const isOften = frames.filter((ms) => ms > interval * STALLED).length > frames.length / 4;
    // a frame or two over a stall are the page's own work, which a lower resolution would not speed up
    const own = isOften ? frames : frames.filter((ms) => ms <= interval * STALLED);
    const missed = own.filter((ms) => ms > interval * MISSED).length;
    const delay = own.reduce((sum, ms) => sum + Math.max(0, ms / interval - 1), 0) / own.length;
    return { missed, delay, isSlow: missed >= SLOW * frames.length, isHalfRate: missed > frames.length / 2 };
}
