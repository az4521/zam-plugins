// The scene director: when a board plays what, as a state machine (robot3). Both boards have one.
//
// The rules, cards and marks react to a move at once. What the figures do takes seconds, and the next
// move may be there before they are done. So the director makes a scene of every move, and a scene starts
// when the figures it needs are free:
//
//   still    everyone stands where the game has them
//   playing  scenes play, or wait for their figures
//   held     an attack waits for its answer: the attackers have drawn back, and everyone else is still
//   closing  the game is won, and its last scene plays; a netted dragon that wins breaks free in it first
//   result   the game is over, and nothing is left to wait for
//
//   move     a move was made: its scene waits or starts
//   start    a scene starts; an attack without an outcome is held after it, and a won game closes
//   rest     all scenes have played out
//   over     the game ended without a scene (somebody resigned)
//   closed   the last scene is over
//   jump     the board shows a position at once: another game, a move taken back, or moves it has
//            not seen. Whatever still played or waited is dropped, blows on their way included
//
// A scene that waits never waits longer than LONGEST_WAIT: until it can start, the board's clock runs as
// much faster as that takes (see advance). So nobody is cut off or skips a step on the board.
//
// The board (`stage`) shows what the director says:
//
//   time               its clock, in seconds (see advance)
//   reset()            drops everything that moves, flies or shows for a moment, and stands everyone up
//   stand(who, cast)   shows figure `who` as it is in `cast`, at once
//   hold(attack)       has the attackers draw back until the answer comes
//   mark(view)         shows the hexes, rings and tags of `view`
//   perform(scene)     starts a scene; returns a map of how many seconds it needs each figure
//   isMoving(who)      whether a figure is still on its way to where it belongs
//   breakFreeTime      how many seconds a netted dragon takes to break free, before it celebrates its victory
import { createMachine, guard, interpret, reduce, state, transition } from "robot3";
import { DIRS, SIDE_DRAGON, WOUNDS, totalWounds } from "../rules.js";

/** The dragon's number among the figures; the dwarves are 0 to 2. */
export const DRAGON = -1;
const WARDEN = 1;
const NETTER = 2;
const EVERYONE = [DRAGON, 0, 1, 2];

/** At most how long a move waits for its figures, in real seconds. */
export const LONGEST_WAIT = 1.2;
/** How long an attack shows before its answer plays, in seconds: an answer can come at once. */
export const ANSWER_AFTER = 0.6;
/** How long the last scene takes from its start until the result shows, by the side that has won: the dragon takes its time to fall. */
const CLOSING_TIME = [5, 6.5];
/** About how long a scene needs its figures, for one that waits behind another that has not started. */
const USUAL_TIME = 1.5;
/** How much longer than a scene says it needs a figure, in seconds: whatever is due in it runs up to a frame late. */
const A_LITTLE_LATE = 0.04;
/** The board moves on by at most so many seconds at once. */
const LONGEST_STEP = 0.1;
/** In a frame in which a scene has waited too long the board moves on in steps of this length, and by so many at most. */
const SHORT_STEP = 1 / 60;
const MOST_STEPS = 600;

const jumps = [
    transition("jump", "result", guard((ctx, { over }) => over), reduce(() => ({ attack: null, over: true }))),
    transition("jump", "held", guard((ctx, { attack }) => !!attack), reduce((ctx, { attack }) => ({ attack, over: false }))),
    transition("jump", "still", reduce(() => ({ attack: null, over: false }))),
];
const move = transition("move", "playing");
const isOver = reduce(() => ({ attack: null, over: true }));

const machine = createMachine(
    "still",
    {
        still: state(move, transition("over", "result", isOver), ...jumps),
        playing: state(
            move,
            transition("start", "closing", guard((ctx, { over }) => over), isOver),
            transition("start", "playing", reduce((ctx, { attack }) => (attack === undefined ? ctx : { ...ctx, attack }))),
            transition("over", "playing", isOver),
            transition("rest", "result", guard((ctx) => ctx.over)),
            transition("rest", "held", guard((ctx) => !!ctx.attack)),
            transition("rest", "still"),
            ...jumps,
        ),
        held: state(move, transition("over", "result", isOver), ...jumps),
        closing: state(transition("closed", "result"), ...jumps),
        result: state(...jumps),
    },
    // the attack that waits for its answer, and whether the game is over
    () => ({ attack: null, over: false }),
);

/** Whether two hexes ([q, r], or null for none) are the same. */
export const isSameHex = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);

/** What a board's view has of the state `st` of the rules: the figures, and the attack that waits for an answer. */
export function figuresOf(st) {
    const { pos, netted, w } = st.dragon;
    // A dragon whose game has been won on the board has torn its net off to celebrate (see breakFree). One whom
    // the dwarves have given the game, by resigning or leaving, stays as it was: nothing plays for that.
    const hasCelebrated = st.winner === SIDE_DRAGON && (st.reason === "time" || st.dwarves.every(({ alive }) => !alive));
    return {
        dragon: { pos, netted: netted && !hasCelebrated, left: WOUNDS - totalWounds(st), wounds: w },
        dwarves: st.dwarves.map(({ pos, hp, alive }) => ({ pos, hp, alive })),
        attack: st.pending && waitingAttack(st),
    };
}

/** The pending attack of `st`; `dir` is the direction of a fire, as an index into DIRS. */
function waitingAttack({ pending: { k, by, hits }, dragon, dwarves }) {
    const targets = hits.map((h) => h.target);
    if (k !== "fire") return { k, by, targets };
    const [q, r] = dwarves[targets[0]].pos;
    const [dq, dr] = [q - dragon.pos[0], r - dragon.pos[1]];
    // so many steps along the line
    const steps = Math.max(Math.abs(dq), Math.abs(dr));
    return { k, by, targets, dir: DIRS.findIndex(([x, y]) => x * steps === dq && y * steps === dr) };
}

/** What the figures show of `view` (see update in board3d.js). It is copied: a view may be changed later. */
function castOf({ dragon, dwarves, attack, over, placing }) {
    return {
        dragon: dragon && { pos: dragon.pos.slice(), netted: !!dragon.netted, wounds: dragon.wounds.slice(), left: dragon.left },
        dwarves: dwarves.map(({ pos, hp, alive }) => ({ pos: pos && pos.slice(), hp, alive })),
        attack,
        over,
        placing: !!placing,
    };
}

/**
 * The figures of `cast` after a move with the effects `fx` (see rules.js). Where the dwarves have gone the
 * effects do not say: they still stand where they stood.
 */
export function castAfter(cast, fx) {
    // the cards are not dealt yet, or the board has missed that they were
    if (!cast.dragon) return cast;
    const dragon = { ...cast.dragon, wounds: cast.dragon.wounds.slice() };
    const dwarves = cast.dwarves.map((d) => ({ ...d }));
    let { attack } = cast;
    for (const f of fx) {
        if (f.t === "dragon") dragon.pos = f.to.slice();
        else if (f.t === "net") dragon.netted = true;
        else if (f.t === "free") dragon.netted = false;
        else if (f.t === "wound") {
            dragon.wounds[f.area]++;
            dragon.left--;
        } else if (f.t === "hit") dwarves[f.target].hp = Math.max(0, dwarves[f.target].hp - f.dmg);
        else if (f.t === "dead") dwarves[f.target].alive = false;
        else if (f.t === "fury") dwarves[WARDEN].hp--;

        // one that hits nobody has nothing to wait for
        if (f.t === "attack") attack = f.targets.length ? attackIn(fx) : null;
        else if (isOutcome(f)) attack = null;
    }
    return { ...cast, dragon, dwarves, attack };
}

/**
 * A netted dragon that wins the game with a move breaks free after it, and then celebrates: takes the net off
 * `cast`, the figures after the move, and returns whether there was one.
 */
function breakFree(cast, winner) {
    if (winner !== SIDE_DRAGON || !cast.dragon.netted) return false;
    cast.dragon.netted = false;
    return true;
}

/** Whether an effect is what becomes of an attack. */
const isOutcome = ({ t }) => t === "hit" || t === "block" || t === "wound";

/** The attack among the effects of a move, answered or not; null for none. */
function attackIn(fx) {
    const attack = fx.find((f) => f.t === "attack");
    return attack ? { k: attack.k, by: attack.by, targets: attack.targets, dir: fx.find((f) => f.t === "fire")?.dir } : null;
}

/**
 * Whether the rules could make a move with the effects `fx` from `cast`. When the board has missed a move or a
 * correction, the figures can look right after it all the same: a dead dwarf who is bitten once more stays dead.
 */
function isPossible({ dragon, dwarves, attack }, fx) {
    // the cards are not dealt yet, or the board has missed that they were
    if (!dragon) return false;
    const isDead = (who) => who !== DRAGON && !dwarves[who].alive;
    const makesAttack = fx.some((f) => f.t === "attack");
    if (makesAttack ? attack : !attack && fx.some(isOutcome)) return false;
    return !fx.some(
        (f) =>
            (f.t === "hit" && isDead(f.target)) ||
            (f.t === "attack" && [...f.by, ...f.targets].some(isDead)) ||
            (f.t === "net" && dragon.netted) ||
            (f.t === "free" && !dragon.netted),
    );
}

/** What tells two casts apart: how many wounds are left follows from the others. */
const looksOf = ({ dragon, dwarves, attack }) => JSON.stringify([dragon && [dragon.pos, dragon.netted, dragon.wounds], dwarves.map(({ pos, hp, alive }) => [pos, hp, alive]), attack && [attack.k, attack.by, attack.targets, attack.dir]]);
const looksSame = (a, b) => looksOf(a) === looksOf(b);

/** `cast` with the dwarves where `other` has them. */
const withPlacesOf = (cast, other) => ({ ...cast, dwarves: cast.dwarves.map((d, i) => ({ ...d, pos: other.dwarves[i].pos })) });

/** The figures that a scene needs. Its `attack` is the one it makes or answers. */
function figuresIn({ fx, winner, before, after, attack }) {
    const needed = new Set();
    if (attack && fx.some((f) => f.t === "attack" || isOutcome(f))) for (const who of [DRAGON, ...attack.by, ...attack.targets]) needed.add(who);
    for (const f of fx) {
        if (f.t === "hit" || f.t === "block") needed.add(f.target);
        else if (["wound", "net", "free", "fury"].includes(f.t)) needed.add(DRAGON);
        if (f.t === "net") needed.add(NETTER);
        if (f.t === "fury") needed.add(WARDEN);
    }
    // a move can end on the hex where it began
    if (after.dragon && !isSameHex(after.dragon.pos, before.dragon.pos)) needed.add(DRAGON);
    after.dwarves.forEach((d, i) => {
        if (before.dwarves[i].pos && !isSameHex(d.pos, before.dwarves[i].pos)) needed.add(i);
    });
    // the dragon has the last word in a game that it wins
    if (winner === 0) needed.add(DRAGON);
    return needed;
}

const placeOf = (cast, who) => (who === DRAGON ? cast.dragon?.pos : cast.dwarves[who].alive ? cast.dwarves[who].pos : null);

/**
 * A director for the board `stage`. `onResult` is called when a game's last scene is over, or at
 * once when the board jumps to a game that is over.
 */
export function createScenes(stage, onResult = () => {}) {
    // the figures as the last view has them, every scene that waits included; null until there is one
    let cast = null;
    // moves whose view has not come yet: it comes right after (see show)
    let made = [];
    // scenes that wait for their figures, in the order they were made
    let queue = [];
    // what the scenes that play still do, in the order it is due: { at, fn }, `at` in the board's time
    let timers = [];
    // the board's time at which each figure is free again
    let freeAt = new Map();

    const service = interpret(machine, () => {
        if (service.machine.current === "result") onResult();
    });
    const send = (type, data) => service.send({ type, ...data });

    /** How many seconds of the board's time figure `who` is still busy. */
    function busyFor(who) {
        const left = (freeAt.get(who) ?? -Infinity) - stage.time;
        // one still on his way after that is nearly there
        return Math.max(0, left, stage.isMoving(who) ? 0.001 : 0);
    }

    function drop() {
        made = [];
        queue = [];
        timers = [];
        freeAt = new Map();
    }

    function later(seconds, fn) {
        const at = stage.time + seconds;
        let i = timers.length;
        while (i && timers[i - 1].at > at) i--;
        timers.splice(i, 0, { at, fn });
    }

    /** Shows `next` at once, whatever plays. */
    function jump(next) {
        drop();
        stage.reset();
        cast = next;
        for (const who of EVERYONE) stage.stand(who, next);
        send("jump", { attack: next.attack, over: next.over });
        if (service.machine.current === "held") stage.hold(next.attack);
    }

    /**
     * The scenes of `moves`, which lead from the figures as they are to `next`; null when they don't.
     * Without a move only a resignation follows.
     */
    function scenesTo(next, moves) {
        if (cast.over) return next.over && !moves.length && looksSame(cast, next) ? [] : null;
        const scenes = [];
        let before = cast;
        for (const { fx, ...rest } of moves) {
            if (!isPossible(before, fx)) return null;
            const played = castAfter(before, fx);
            const breaksFree = breakFree(played, rest.winner);
            const after = fx.some((f) => f.t === "dwarves" || f.t === "setup") ? withPlacesOf(played, next) : played;
            const scene = { fx, ...rest, before, after, breaksFree, attack: attackIn(fx) || before.attack, waited: 0 };
            scenes.push({ ...scene, figures: figuresIn(scene) });
            before = after;
        }
        return looksSame(before, next) ? scenes : null;
    }

    /** Has a scene wait too for whoever is still to leave the hex that one of its figures goes to. */
    function waitForRoom({ figures, before, after }) {
        for (const who of [...figures]) {
            const to = placeOf(after, who);
            if (!to || isSameHex(to, placeOf(before, who))) continue;
            for (const other of queue) for (const leaving of other.figures) if (isSameHex(placeOf(other.before, leaving), to)) figures.add(leaving);
        }
    }

    /** Starts the scenes whose figures are free. No scene overtakes another that needs one of the same. */
    function startFree() {
        if (!queue.length) return;
        const taken = new Set();
        const waiting = queue;
        queue = [];
        for (const scene of waiting) {
            const figures = [...scene.figures];
            if (figures.some((who) => taken.has(who) || busyFor(who) > 0)) {
                queue.push(scene);
                for (const who of figures) taken.add(who);
            } else start(scene);
        }
    }

    function start(scene) {
        const isWon = scene.winner !== undefined;
        const { before, after } = scene;
        // one that has waited must not end an attack that began meanwhile
        send("start", { attack: after.attack === before.attack ? undefined : after.attack, over: isWon });
        scene.onStart?.(true);
        const needed = stage.perform(scene);
        for (const who of scene.figures) if (needed.has(who)) freeAt.set(who, stage.time + needed.get(who) + A_LITTLE_LATE);
        if (isWon) later(CLOSING_TIME[scene.winner] + (scene.breaksFree ? stage.breakFreeTime : 0), () => send("closed"));
    }

    /** How many seconds of the board's time pass in the next `dt` real ones: as many more as the scenes that wait need to start in time. */
    function pace(dt) {
        if (!queue.length) return dt;
        let most = dt;
        const busy = new Map(EVERYONE.map((who) => [who, busyFor(who)]));
        for (const scene of queue) {
            const figures = [...scene.figures];
            const wait = Math.max(...figures.map((who) => busy.get(who)));
            const left = Math.max(dt, LONGEST_WAIT - scene.waited);
            scene.waited += dt;
            most = Math.max(most, (wait * dt) / left);
            for (const who of figures) busy.set(who, wait + USUAL_TIME);
        }
        return most;
    }

    function restIfDone() {
        if (service.machine.current === "playing" && !queue.length && !timers.length && EVERYONE.every((who) => !busyFor(who))) send("rest");
    }

    /** Takes the figures to `next` with the moves made since the last view, or has the board jump there. */
    function follow(next, isNew) {
        const moves = made;
        made = [];
        // in a game that is still being set up the dwarves stand wherever the player tries them
        if (cast && !isNew && next.placing && looksSame(withPlacesOf(cast, next), next)) {
            for (const { onStart } of moves) onStart?.(false);
            const before = cast;
            cast = next;
            next.dwarves.forEach((d, i) => {
                if (!isSameHex(d.pos, before.dwarves[i].pos)) stage.stand(i, next);
            });
            return;
        }
        const scenes = cast && !isNew ? scenesTo(next, moves) : null;
        if (!scenes) {
            jump(next);
            // nobody sees the last move played, so it is only heard
            moves.at(-1)?.onStart?.(false);
            return;
        }
        const wasOver = cast.over;
        cast = next;
        for (const scene of scenes) {
            send("move");
            // standing up for the first time takes no time
            scene.after.dwarves.forEach((d, i) => {
                if (d.pos && !scene.before.dwarves[i].pos) stage.stand(i, scene.after);
            });
            waitForRoom(scene);
            queue.push(scene);
        }
        if (next.over && !wasOver && !scenes.some((scene) => scene.winner !== undefined)) send("over");
        startFree();
        restIfDone();
    }

    return {
        /** The machine's state name, e.g. "still". */
        get state() {
            return service.machine.current;
        },
        /** Whether anything is still to come, or waits. */
        get isBusy() {
            return timers.length > 0 || queue.length > 0 || made.length > 0;
        },
        /** Whether the moves so far have played out. An attack that waits for its answer counts as done. */
        get hasPlayedOut() {
            return !made.length && service.machine.current !== "playing" && service.machine.current !== "closing";
        },

        /**
         * Takes a move: its effects `fx`, the side that it wins the game for (`winner`), if any, and why
         * (`reason`). `onStart(true)` runs when its scene starts, `onStart(false)` when nobody will see one.
         * The view after the move comes next, with show().
         */
        play(move) {
            made.push(move);
        },
        /** Shows `view` (see update in board3d.js): its marks at once, its figures once the moves that lead there have played. */
        show(view) {
            const next = castOf(view);
            // a tool's view may leave open what follows from its moves
            next.over ??= made.some((move) => move.winner !== undefined);
            if (next.attack === undefined) next.attack = cast ? made.reduce((before, { fx }) => castAfter(before, fx), cast).attack : null;
            follow(next, view.snap);
            stage.mark(view);
        },

        /** Runs `fn` after `seconds` of the board's time, unless the board jumps before. */
        later,
        /**
         * Moves the board on by `dt` real seconds: `step(seconds)` moves its clock and all that the figures do, and
         * calls run() in between. While a scene waits the clock runs faster, so that it starts in time.
         */
        advance(dt, step) {
            const seconds = pace(dt);
            const steps = Math.ceil(seconds / LONGEST_STEP) || 1;
            for (let i = 0; i < steps; i++) step(seconds / steps);
            // one that waits behind others that waited: they play out in this frame
            for (let i = 0; i < MOST_STEPS && queue.some((scene) => scene.waited >= LONGEST_WAIT); i++) step(SHORT_STEP);
        },
        /** Runs what is due, once the board's clock has moved on. */
        run() {
            // a move without a view: a tool plays effects only
            if (made.length && cast) {
                const moved = made.reduce((before, { fx }) => castAfter(before, fx), cast);
                const winner = made.find((move) => move.winner !== undefined)?.winner;
                breakFree(moved, winner);
                follow({ ...moved, over: winner !== undefined }, false);
            }
            while (timers.length && timers[0].at <= stage.time) timers.shift().fn();
            startFree();
            restIfDone();
        },
        /** Forgets the game on the board: the next view is a new one. */
        reset() {
            drop();
            stage.reset();
            cast = null;
            send("jump", { attack: null, over: false });
        },
    };
}
