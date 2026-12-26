// Random games by the rules on the two real boards, with moves at any pace, taken back and missed: whatever comes,
// everyone ends where the game has them, and nobody slides over the board lying down or jumps on the way.
import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";
import { applyAct, initialState, legalActions, rng, sha256, wireAct } from "../rules.js";
import { DRAGON, LONGEST_WAIT, figuresOf } from "../ui/scenes.js";
import { BOARDS } from "./standing.js";

const FRAME = 1 / 60;
const EVERYONE = [DRAGON, 0, 1, 2];

/** The flat board without its pictures. A stage without a size has nothing drawn on it. */
async function openFlat() {
    globalThis.Image ??= class {
        async decode() {}
    };
    globalThis.cancelAnimationFrame ??= () => {};
    const { create } = await import("../board2d.js");
    const stage = { ...document.createElement("div"), clientWidth: 0, clientHeight: 0 };
    return create(stage, { dwarves: ["Archer", "Warden", "Netter"].map((name) => ({ name, letter: name[0], colour: "#fff" })) });
}

const OPEN = { "3d": async () => (await openBoard()).board, flat: openFlat };

describe("the flat board's dragon, whose own way ends the game", () => {
    it("roars once it stands, and then leaves the valley", async () => {
        const board = await openFlat();
        const look = BOARDS.flat.watch(board);
        const view = { dragon: { pos: [2, 0], netted: false, left: 11, wounds: [0, 0, 0, 0] }, dwarves: [[-2, 0], [-2, 1], [-2, 2]].map((pos) => ({ pos, hp: 1, alive: true })), attack: null, targetHexes: [], targetDwarves: [], hover: null };
        board.update({ ...view, snap: true });
        board.play([{ t: "dragon", to: [-1, 0], fly: false }], 0, "time");
        board.update({ ...view, dragon: { ...view.dragon, pos: [-1, 0] }, over: true });
        const poses = new Set();
        let clock = board.lastTick;
        for (let t = 0; t < 7; t += FRAME) {
            const before = board.time;
            board.loop((clock += 1000 * FRAME));
            look((what) => expect.unreachable(what), board.time - before, false);
            poses.add(board.poseOf(board.dragon));
        }
        expect(poses).toContain("roar");
        expect(board.dragon.visible).toBe(false);
    });
});

describe("a netted dragon on the flat board", () => {
    const view = { dragon: { pos: [0, 0], netted: true, left: 1, wounds: [4, 2, 2, 0] }, dwarves: [[-1, 0], [0, 1], [2, -2]].map((pos, i) => ({ pos, hp: i === 1 ? 2 : 0, alive: i === 1 })), attack: null, targetHexes: [], targetDwarves: [], hover: null };

    /** Plays the move that wins the game for `winner` and leads to `after`, and returns what the dragon shows from then on, each change once, and the second at which the result comes. */
    async function end(fx, winner, after) {
        const board = await openFlat();
        board.update({ ...view, snap: true });
        board.play(fx, winner);
        board.update({ ...after, over: true });
        const shown = [];
        let resultAt = null;
        let clock = board.lastTick;
        for (let t = 0; t < 9; t += FRAME) {
            board.loop((clock += 1000 * FRAME));
            const now = board.poseOf(board.dragon) + (board.netted ? " in the net" : "");
            if (now !== shown.at(-1)) shown.push(now);
            if (board.scenes.state === "result") resultAt ??= t;
        }
        return { shown, resultAt };
    }

    const bite = [{ t: "attack", k: "bite", by: [], targets: [1] }, { t: "hit", target: 1, dmg: 2 }, { t: "dead", target: 1 }];

    it("tears itself free once its last bite has played, then celebrates, and the result waits for both", async () => {
        const netted = await end(bite, 0, { ...view, dragon: { ...view.dragon, netted: false }, dwarves: view.dwarves.map((d) => ({ ...d, hp: 0, alive: false })) });
        const roars = netted.shown.filter((pose) => pose.startsWith("roar"));

        expect(roars).toEqual(["roar", "roar"]);
        expect(netted.shown.indexOf("bite in the net")).toBeGreaterThan(-1);
        expect(netted.shown.indexOf("bite in the net")).toBeLessThan(netted.shown.indexOf("roar"));
        expect(netted.shown.at(-1)).toBe("idle");
        // the roar that breaks the net: its inhale and its cry
        expect(netted.resultAt).toBeCloseTo(5 + 1.1, 1);
    });

    it("stays in its net when the dwarves win", async () => {
        const { shown } = await end([{ t: "attack", k: "strike", by: [1], targets: [-1] }, { t: "wound", area: 3 }], 1, { ...view, dragon: { ...view.dragon, left: 0, wounds: [4, 2, 2, 1] } });

        expect(shown.filter((pose) => pose.startsWith("roar") || pose === "idle")).toEqual([]);
        expect(shown.at(-1)).toBe("fallen in the net");
    });
});

describe.each(Object.entries(BOARDS))("random games on the %s board", (kind, { watch, standing, expected }) => {
    async function play(seed, steps, seen) {
        const random = rng(sha256(seed).slice(0, 32));
        const pick = (list) => list[random() % list.length];
        const board = await OPEN[kind]();
        const look = watch(board);
        let clock = board.lastTick;
        let name = "";
        const say = (what) => {
            throw new Error(`${seed}, after ${name}: ${what}`);
        };

        // since the last frame
        let hasJumped = false;
        const { reset, perform } = board;
        board.reset = () => {
            hasJumped = true;
            seen.dropped += made.length;
            made = [];
            reset.call(board);
        };
        board.perform = (scene) => {
            for (const who of scene.figures) if (board.isMoving(who)) say(`figure ${who} is still on its way`);
            const [move] = made.splice(made.findIndex(({ fx }) => fx === scene.fx), 1);
            seen.deaths += scene.fx.filter(({ t }) => t === "dead").length;
            if (move.waited > LONGEST_WAIT + 1.5 * FRAME) say(`a move waited ${move.waited} s`);
            seen.scenes++;
            return perform.call(board, scene);
        };

        let game;
        let past = [];
        let made = [];
        const show = (snap) => {
            board.update({ ...figuresOf(game), snap, over: game.winner !== -1, targetHexes: [], targetDwarves: [], hover: null });
        };
        const advance = () => {
            const acts = legalActions(game);
            const blows = acts.filter(({ t }) => ["play", "respond", "fury", "breakfree"].includes(t));
            const act = pick(blows.length && random() % 6 ? blows : acts);
            past.push(game);
            game = applyAct(game, act.t === "play" ? wireAct(act) : act);
        };
        const open_ = () => {
            game = applyAct(initialState(sha256(seed + random())), { t: "keep" });
            game = applyAct(game, pick(legalActions(game).filter(({ t }) => t === "place")));
            // so weak that some of them die
            for (const d of game.dwarves) d.hp = 1 + (random() % 3);
            past = [];
            show(true);
        };
        const steppers = {
            move() {
                if (game.winner !== -1) return open_();
                advance();
                const { dropped } = seen;
                made.push({ fx: game.fx, waited: 0 });
                board.play(game.fx, game.winner === -1 ? undefined : game.winner, game.reason, () => {});
                show();
                if (seen.dropped !== dropped) say(`the board jumps at a move that follows: ${JSON.stringify(game.fx)}`);
            },
            takeBack() {
                if (!past.length) return;
                game = past.pop();
                show();
                seen.back++;
            },
            corrected() {
                if (!past.length) return;
                game = past.pop();
                advance();
                made.push({ fx: game.fx, waited: 0 });
                board.play(game.fx, game.winner === -1 ? undefined : game.winner, game.reason, () => {});
                show();
            },
            missed() {
                if (game.winner !== -1) return;
                advance();
                show();
            },
            reopened() {
                board.resetEnding();
                show(true);
            },
        };
        const wait = (seconds) => {
            for (let t = 0; t < seconds; t += FRAME) {
                const before = board.time;
                clock += 1000 * FRAME;
                for (const move of made) move.waited += FRAME;
                board.loop(clock);
                look(say, board.time - before, hasJumped, game.winner !== -1);
                hasJumped = false;
            }
        };
        const settle = () => {
            wait(9);
            // the dwarves cheer elsewhere, or the dragon has left the valley
            if (game.winner !== -1 && !board.hasPlayedOut()) say("the end never comes");
            if (game.winner !== -1) return;
            if (!board.hasPlayedOut()) say("the board never comes to rest");
            const [is, should] = [standing(board), expected(game)];
            const near = (a, b) => a.every((x, k) => Math.abs(x - b[k]) < 1e-6);
            for (const [figure, goal] of [[is.dragon, should.dragon], ...is.dwarves.map((d, i) => [d, should.dwarves[i]])]) {
                if (!near(figure.at, goal.at)) say(`someone stands at ${figure.at} and not at ${goal.at}`);
                figure.at = goal.at;
            }
            expect(is, `${seed}, after ${name}`).toEqual(should);
            for (const who of EVERYONE) if (board.isMoving(who)) say(`figure ${who} never stops`);
            seen.settled++;
        };

        open_();
        for (let i = 0; i < steps; i++) {
            name = random() % 10 < 8 ? "move" : pick(Object.keys(steppers));
            steppers[name]();
            wait(pick([0, 0.1, 0.4, 1, 2]));
            if (random() % 6 === 0) settle();
        }
        settle();
    }

    it("ends as the game stands, and nobody slides or jumps there", { timeout: 60_000 }, async () => {
        const seen = { scenes: 0, back: 0, dropped: 0, deaths: 0, settled: 0 };
        for (let i = 0; i < 6; i++) await play("board" + i, 40, seen);
        expect(seen.scenes).toBeGreaterThan(80);
        expect(seen.back + seen.dropped).toBeGreaterThan(5);
        expect(seen.deaths).toBeGreaterThan(5);
        expect(seen.settled).toBeGreaterThan(15);
    });
});
