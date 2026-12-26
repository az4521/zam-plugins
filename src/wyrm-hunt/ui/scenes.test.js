// When a board plays what: on a board without a picture that takes its time over everything it is told.
import { describe, expect, it } from "vitest";
import { applyAct, initialState, legalActions, rng, sha256, wireAct } from "../rules.js";
import { ANSWER_AFTER, DRAGON, LONGEST_WAIT, castAfter, createScenes, figuresOf } from "./scenes.js";

const FRAME = 1 / 60;
const EVERYONE = [DRAGON, 0, 1, 2];
const partOf = (cast, who) => (who === DRAGON ? cast.dragon : cast.dwarves[who]);
const copy = (value) => JSON.parse(JSON.stringify(value));

/**
 * A board that keeps account of what the director has it do, and fails when something can't be. `lengthOf(scene,
 * who)` is how long a scene needs a figure, and `late()` how much longer than that he is on his way.
 */
function accountant(lengthOf = () => 1, late = () => 0) {
    const board = {
        time: 0,
        shown: new Map(), // what each figure shows
        busyUntil: new Map(),
        movingUntil: new Map(),
        scenes: [], // every scene that has started, as { scene, at }
        blows: [], // every blow a scene has, as { state }: "due", "landed" or "dropped"
        jumps: 0,
        breakFreeTime: 1.5,
        marked: null,
        held: null,
        results: 0,
        reset() {
            board.jumps++;
            board.busyUntil.clear();
            board.movingUntil.clear();
            board.held = null;
            for (const blow of board.blows) if (blow.state === "due") blow.state = "dropped";
        },
        stand: (who, cast) => void board.shown.set(who, copy(partOf(cast, who))),
        hold: (attack) => void (board.held = attack),
        mark: (view) => void (board.marked = view),
        isMoving: (who) => board.time < (board.movingUntil.get(who) ?? 0),
        perform(scene) {
            const needed = new Map();
            const isAnswer = scene.fx.some(({ t }) => t === "hit" || t === "block" || t === "wound") && !scene.fx.some(({ t }) => t === "attack");
            if (isAnswer && JSON.stringify(scene.attack) !== JSON.stringify(board.held)) throw new Error("an answer to an attack that is not held");
            for (const who of scene.figures) {
                if (board.time < (board.busyUntil.get(who) ?? 0) || board.isMoving(who)) throw new Error(`two scenes on figure ${who}`);
                if (JSON.stringify(board.shown.get(who)) !== JSON.stringify(partOf(scene.before, who))) throw new Error(`figure ${who} missed a scene`);
                const length = lengthOf(scene, who);
                needed.set(who, length);
                board.busyUntil.set(who, board.time + length);
                board.movingUntil.set(who, board.time + length + late());
                board.shown.set(who, copy(partOf(scene.after, who)));
            }
            if (scene.after.attack !== scene.before.attack) board.held = scene.after.attack;
            for (const f of scene.fx) {
                if (f.t !== "hit" && f.t !== "wound") continue;
                const blow = { state: "due" };
                board.blows.push(blow);
                scenes.later(0.5 * lengthOf(scene, DRAGON), () => {
                    if (blow.state !== "due") throw new Error(`a blow that was ${blow.state} lands`);
                    blow.state = "landed";
                });
            }
            board.scenes.push({ scene, at: board.time });
            return needed;
        },
    };
    const scenes = createScenes(board, () => board.results++);
    board.director = scenes;
    /** Lets `seconds` of real time pass, frame by frame. */
    board.wait = (seconds, onFrame) => {
        for (let t = 0; t < seconds - 1e-9; t += FRAME) {
            scenes.advance(FRAME, (step) => {
                board.time += step;
                scenes.run();
            });
            onFrame?.();
        }
    };
    return board;
}

const START = { dragon: { pos: [0, 0], netted: false, wounds: [0, 0, 0, 0], left: 11 }, dwarves: [[-1, 0], [0, 1], [2, -2]].map((pos) => ({ pos, hp: 4, alive: true })), attack: null, over: false };
const bite = (target) => ({ t: "attack", k: "bite", by: [], targets: [target] });
const strike = (by) => ({ t: "attack", k: "strike", by: [by], targets: [DRAGON] });

/** A board that shows START, and moves on it: `make(fx, places)` makes one, after which the dwarves of `places` stand there. */
function standing(...lengths) {
    const board = accountant(...lengths);
    let cast = START;
    board.director.show(cast);
    board.make = (fx, places = {}, winner) => {
        cast = copy(castAfter(cast, fx));
        for (const [i, pos] of Object.entries(places)) cast.dwarves[i].pos = pos;
        cast.over = winner !== undefined;
        board.director.play({ fx, winner });
        board.director.show(cast);
    };
    board.setCast = (change) => board.director.show((cast = change(copy(cast))));
    return board;
}

describe("a move on the board", () => {
    it("starts at once when its figures are free, whatever the others do", () => {
        const board = standing(() => 3);
        board.make([{ t: "fury" }]);
        board.make([{ t: "dwarves" }], { 0: [-2, 0] });
        expect(board.scenes.length).toBe(2);
    });

    it("waits for its figures, no longer than it may", () => {
        const board = standing(() => 4);
        board.make([{ t: "dragon", to: [1, 0] }]);
        board.make([{ t: "fury" }]);
        board.wait(LONGEST_WAIT - 2 * FRAME);
        expect(board.scenes.length).toBe(1);
        board.wait(3 * FRAME);
        expect(board.scenes.length).toBe(2);
        // the clock ran faster, and nothing of the first scene was cut
        expect(board.scenes[1].at).toBeGreaterThanOrEqual(4);
    });

    it("has the clock run as always when there is time enough", () => {
        const board = standing(() => 1);
        board.make([{ t: "dragon", to: [1, 0] }]);
        board.make([{ t: "fury" }]);
        board.wait(1.1);
        expect(board.time).toBeCloseTo(1.1, 1);
        expect(board.scenes.length).toBe(2);
    });

    it("shows its marks while its figures still wait", () => {
        const board = standing(() => 1);
        board.make([{ t: "dragon", to: [1, 0] }]);
        board.make([{ t: "dragon", to: [2, 0] }]);
        expect(board.marked.dragon.pos).toEqual([2, 0]);
        expect(board.shown.get(DRAGON).pos).toEqual([1, 0]);
    });

    it("waits for whoever is still to leave the hex it goes to", () => {
        const board = standing(() => 1);
        board.make([bite(1), { t: "hit", target: 1, dmg: 2 }]);
        board.make([{ t: "dwarves" }], { 1: [0, 2] });
        board.make([{ t: "dwarves" }], { 0: [0, 1] });
        expect(board.scenes.length).toBe(1);
        board.wait(3);
        expect(board.scenes.map(({ scene }) => [...scene.figures].sort())).toEqual([[-1, 1], [1], [0, 1]]);
    });

    it("starts from its effects alone when a tool sends no view", () => {
        const board = standing();
        board.director.play({ fx: [bite(1), { t: "hit", target: 1, dmg: 2 }] });
        board.wait(FRAME);
        expect(board.scenes.length).toBe(1);
        expect(board.shown.get(1).hp).toBe(2);
    });
});

describe("an attack that waits for its answer", () => {
    it("is held once it shows, and its answer plays after a moment", () => {
        const board = standing(({ after }) => (after.attack ? ANSWER_AFTER : 1));
        board.make([bite(1)]);
        expect(board.director.state).toBe("playing");
        board.make([{ t: "block", target: 1 }]);
        expect(board.scenes.length).toBe(1);
        board.wait(ANSWER_AFTER + 0.1);
        expect(board.scenes[1].scene.attack.k).toBe("bite");
        board.wait(2);
        expect(board.director.state).toBe("still");
        board.make([strike(1)]);
        board.wait(ANSWER_AFTER + 0.1);
        expect([board.director.state, board.director.hasPlayedOut]).toEqual(["held", true]);
    });

    it("is there again when the game opens again (B8)", () => {
        const board = accountant();
        board.director.show({ ...START, attack: { k: "bite", by: [], targets: [1] } });
        expect([board.director.state, board.held]).toEqual(["held", { k: "bite", by: [], targets: [1] }]);
    });

    it("knows the way of a fire from where its targets stand", () => {
        const st = initialState("0".repeat(64));
        st.phase = "play";
        st.dragon.pos = [1, -2];
        [[-1, 0], [0, -1], [2, 0]].forEach((pos, i) => (st.dwarves[i].pos = pos));
        st.pending = { attacker: 0, defender: 1, k: "fire", by: [], hits: [{ target: 0, dmg: 1 }, { target: 1, dmg: 1 }], alloc: [] };
        // the fourth of DIRS is [-1, 0], the fifth [-1, 1]
        expect(figuresOf(st).attack).toEqual({ k: "fire", by: [], targets: [0, 1], dir: 4 });
    });
});

describe("a state that does not follow from the last one", () => {
    it("makes the board jump there, without what was under way (B1, B2)", () => {
        const board = standing(() => 2);
        board.make([bite(1), { t: "hit", target: 1, dmg: 4 }, { t: "dead", target: 1 }]);
        board.make([{ t: "dragon", to: [1, 0] }]);
        board.wait(0.3);
        const before = board.jumps;
        board.setCast(() => copy(START));
        expect(board.jumps).toBe(before + 1);
        expect(board.shown.get(1)).toEqual(START.dwarves[1]);
        board.wait(5);
        expect([board.blows[0].state, board.scenes.length, board.director.state]).toEqual(["dropped", 1, "still"]);
    });

    it.each([[{ t: "dragon", to: [0, 0] }, { t: "wound", area: 0 }], [{ t: "net" }], [{ t: "free" }]].map((fx) => [fx]))("is one that comes with the deal and the first moves at once: %j", (fx) => {
        const board = accountant();
        const nobody = { dragon: null, dwarves: START.dwarves.map(() => ({ pos: null, hp: 0, alive: false })) };
        board.director.show(nobody);
        board.director.play({ fx });
        board.director.show(START);
        expect([board.jumps, board.shown.get(DRAGON)]).toEqual([2, START.dragon]);
    });

    it("is one with an answer to an attack that the board has not seen", () => {
        const board = standing();
        // the room's events came in the wrong order, and both moves are played at once
        board.make([{ t: "block", target: 1 }]);
        expect([board.jumps, board.scenes.length, board.marked.dragon.pos]).toEqual([2, 0, [0, 0]]);
    });

    it("is one where a dead dwarf is killed again: the killing bite was corrected to another", () => {
        const board = standing();
        const killed = [bite(1), { t: "hit", target: 1, dmg: 4 }, { t: "dead", target: 1 }];
        board.make(killed);
        board.wait(2);
        board.make(killed);
        expect([board.jumps, board.scenes.length]).toEqual([2, 1]);
    });

    it("is one with another attack in the place of the one that waits", () => {
        const board = standing(() => ANSWER_AFTER);
        board.make([strike(1)]);
        board.wait(1);
        board.setCast(() => copy({ ...START, attack: { k: "strike", by: [0], targets: [DRAGON] } }));
        expect([board.jumps, board.held.by]).toEqual([2, [0]]);
        // a corrected move comes with its effects
        board.director.play({ fx: [strike(2)] });
        board.setCast(() => copy({ ...START, attack: { k: "strike", by: [2], targets: [DRAGON] } }));
        expect([board.jumps, board.held.by, board.director.state]).toEqual([3, [2], "held"]);
    });

    it("is one where the same move went elsewhere", () => {
        const board = standing();
        board.director.play({ fx: [{ t: "dragon", to: [1, 0] }] });
        board.setCast((cast) => ({ ...cast, dragon: { ...cast.dragon, pos: [0, -1] } }));
        expect([board.jumps, board.shown.get(DRAGON).pos]).toEqual([2, [0, -1]]);
    });
});

describe("the end of a game", () => {
    it("closes with the winning move's scene, and has its result after it", () => {
        const board = standing(() => 2);
        board.make([{ t: "dragon", to: [1, 0] }]);
        board.make([strike(1), { t: "wound", area: 0 }], {}, 1);
        expect(board.director.state).toBe("playing");
        board.wait(LONGEST_WAIT + FRAME);
        expect(board.director.state).toBe("closing");
        board.wait(6);
        expect(board.results).toBe(0);
        board.wait(1);
        expect([board.director.state, board.results]).toEqual(["result", 1]);
    });

    it("has a netted dragon that wins break free first, and its result that much later", () => {
        const board = standing(() => 2);
        board.breakFreeTime = 3;
        board.make([{ t: "net" }]);
        board.wait(3);
        // the dwarves' last card moves one of them; the view of the won game has the net off
        board.director.play({ fx: [{ t: "dwarves" }], winner: 0 });
        board.setCast((cast) => ({ ...cast, dragon: { ...cast.dragon, netted: false }, dwarves: cast.dwarves.map((d, i) => (i === 1 ? { ...d, pos: [0, 2] } : d)), over: true }));

        const { scene } = board.scenes.at(-1);
        expect([board.jumps, scene.breaksFree, scene.before.dragon.netted, scene.after.dragon.netted]).toEqual([1, true, true, false]);
        board.wait(5 + 3 - 0.1);
        expect(board.results).toBe(0);
        board.wait(0.2);
        expect(board.results).toBe(1);
    });

    it("shows the net off a dragon that has won on the board, and on one that was given the game", () => {
        const st = initialState("0".repeat(64));
        st.dwarves.forEach((d, i) => Object.assign(d, { pos: [i, 1] }));
        st.dragon.netted = true;
        const netted = (change) => figuresOf({ ...st, ...change }).dragon.netted;
        const dead = st.dwarves.map((d) => ({ ...d, alive: false }));

        expect([netted({ winner: 0, dwarves: dead }), netted({ winner: 0, reason: "time" })]).toEqual([false, false]);
        // resigned, claimed, and won by the dwarves
        expect([netted({ winner: 0 }), netted({ winner: 0, reason: "claim" }), netted({ winner: 1 })]).toEqual([true, true, true]);
    });

    it("comes at once when a player resigns, or once what plays is over", () => {
        const board = standing();
        board.setCast((cast) => ({ ...cast, over: true }));
        expect([board.director.state, board.results, board.jumps]).toEqual(["result", 1, 1]);

        const busy = standing();
        busy.make([{ t: "fury" }]);
        busy.setCast((cast) => ({ ...cast, over: true }));
        expect(busy.director.state).toBe("playing");
        busy.wait(1.1);
        expect([busy.director.state, busy.results, busy.jumps]).toEqual(["result", 1, 1]);
    });

    it("is taken back with the move that won, and comes again with the next", () => {
        const board = standing();
        board.make([strike(1), { t: "wound", area: 0 }], {}, 1);
        board.wait(8);
        board.setCast(() => copy(START));
        expect(board.director.state).toBe("still");
        board.make([strike(1), { t: "wound", area: 0 }], {}, 1);
        board.wait(8);
        expect(board.results).toBe(2);
    });
});

describe("random games", () => {
    /** Plays a game by the rules with everything that can come between: moves at any pace, moves taken back or missed, resignations, other games. */
    function play(seed, steps, seen) {
        const random = rng(sha256(seed).slice(0, 32));
        const chance = () => (random() % 1000) / 1000;
        const pick = (list) => list[random() % list.length];
        const lengths = new Map();
        const board = accountant(
            ({ fx, after }, who) => {
                const key = JSON.stringify([fx, after, who]);
                if (!lengths.has(key)) lengths.set(key, after.attack ? ANSWER_AFTER : 3.5 * chance());
                return lengths.get(key);
            },
            () => (random() % 4 ? 0 : 0.1),
        );
        const { director } = board;

        let game;
        let past; // the states before
        let made; // moves the board has been told of, as { fx, started, waited }
        let wonAt;
        const fail = (what) => {
            throw new Error(`${seed}: ${what}`);
        };
        const show = (snap) => director.show({ ...figuresOf(game), over: game.winner !== -1, snap });
        const forget = () => {
            for (const move of made || []) move.isDropped = true;
            made = [];
        };
        const open = () => {
            forget();
            game = initialState(sha256(seed + random()));
            game = applyAct(game, { t: "keep" });
            game = applyAct(game, wireActOf(pick(legalActions(game))));
            past = [];
            wonAt = null;
            show(true);
        };
        const wireActOf = (act) => (act.t === "play" ? wireAct(act) : act);
        const advance = () => {
            const acts = legalActions(game);
            // more blows than a player who draws cards all day
            const blows = acts.filter((act) => ["play", "respond", "fury"].includes(act.t));
            past.push(game);
            game = applyAct(game, wireActOf(pick(blows.length && random() % 5 ? blows : acts)));
        };
        const tell = () => {
            const move = { fx: game.fx, started: 0, waited: 0 };
            made.push(move);
            director.play({ fx: game.fx, winner: game.winner === -1 ? undefined : game.winner, reason: game.reason, onStart: (isSeen) => (isSeen ? move.started++ : (move.isDropped = true)) });
        };
        const isStuck = () => game.winner !== -1;
        const looks = () => JSON.stringify([figuresOf(game), isStuck()]);

        const steppers = {
            move() {
                if (isStuck()) return;
                const jumps = board.jumps;
                advance();
                tell();
                show();
                if (game.winner !== -1) wonAt = { waited: 0, results: board.results };
                if (board.jumps !== jumps) fail(`jumped at a move that follows: ${JSON.stringify(game.fx)}`);
                seen.moves++;
            },
            hover: () => show(),
            takeBack() {
                if (!past.length) return;
                const before = looks();
                game = past.pop();
                wonAt = null;
                if (looks() !== before) forget();
                show();
                seen.back++;
            },
            corrected() {
                if (!past.length) return;
                game = past.pop();
                advance();
                forget();
                wonAt = null;
                tell();
                show();
                if (game.winner !== -1 && made.at(-1).started) wonAt = { waited: 0, results: board.results };
            },
            missed() {
                if (isStuck()) return;
                advance();
                if (isStuck()) return void (game = past.pop());
                advance();
                forget();
                show();
            },
            resigned() {
                if (isStuck() || random() % 3) return;
                past.push(game);
                game = { ...game, winner: random() % 2 };
                show();
            },
            anotherGame: open,
            reopened() {
                forget();
                wonAt = null;
                director.reset();
                show(true);
            },
        };

        const check = (name) => {
            const say = (what) => fail(`after ${name}: ${what}`);
            for (const move of made) {
                if (move.started > 1) say("a scene started twice");
                if (move.waited > LONGEST_WAIT + 1.5 * FRAME) say(`a move waited ${move.waited} s: ${JSON.stringify(move.fx)}`);
            }
            const { state } = director;
            const dueBlows = board.blows.filter((blow) => blow.state === "due").length;
            if (["still", "held"].includes(state) && dueBlows) say("a blow is still on its way");
            if (state === "held" && JSON.stringify(board.held) !== JSON.stringify(figuresOf(game).attack)) say("the board holds another attack");
            if (state === "still" && game.pending) say("the board has forgotten the attack");
            if (["closing", "result"].includes(state) && game.winner === -1) say("the game goes on");
            if (state !== "playing" && state !== "closing" && game.winner !== -1 && state !== "result") say("the game is over");
            if (JSON.stringify(board.marked.dragon) !== JSON.stringify(figuresOf(game).dragon)) say("the marks wait");
        };
        const settle = () => {
            board.wait(12);
            if (!director.hasPlayedOut) fail(`never comes to rest: ${director.state}`);
            for (const who of EVERYONE) expect(board.shown.get(who), `${seed}: figure ${who}`).toEqual(partOf(figuresOf(game), who));
            for (const move of made) if (!move.isDropped && !move.started) fail("a move was never played");
            if (board.blows.some((blow) => blow.state === "due")) fail("a blow never landed");
            if (wonAt && board.results !== wonAt.results + 1) fail(`${board.results - wonAt.results} results`);
        };

        open();
        const names = Object.keys(steppers);
        for (let i = 0; i < steps; i++) {
            // mostly moves, or the games would never get anywhere
            const name = random() % 10 < 8 ? pick(["move", "move", "hover"]) : pick(names);
            steppers[name]();
            check(name);
            board.wait(pick([0, 0, 0.1, 0.5, 1, 2.5]), () => {
                for (const move of made) if (!move.started && !move.isDropped) move.waited += FRAME;
                check(`time after ${name}`);
            });
            if (random() % 12 === 0) settle();
        }
        settle();
        seen.waited += board.scenes.length;
        for (const { state } of board.blows) seen[state]++;
        seen.results += board.results;
    }

    it("never has two scenes on one figure, lands each blow once or drops it in a jump, and ends as the game stands", { timeout: 60_000 }, () => {
        const seen = { moves: 0, back: 0, waited: 0, landed: 0, dropped: 0, due: 0, results: 0 };
        for (let i = 0; i < 150; i++) play("scenes" + i, 150, seen);
        expect(seen.due).toBe(0);
        for (const key of ["moves", "back", "waited", "landed", "dropped", "results"]) expect(seen[key], key).toBeGreaterThan(50);
    });
});
