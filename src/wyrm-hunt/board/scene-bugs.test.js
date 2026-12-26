// What a player sees when a move or a correction comes while the last one still plays, and whether everyone in a
// line of fire is down or behind his guard in time. The real board plays it all (see headless-board.js).

import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";
import { FLAT_REACH } from "./fire.js";
import { angleBetween, hexCentre, yawTowards } from "./geometry.js";

/** Bodies lean by up to about 0.3 as they run and brake: anything past this is a dwarf who lies, or is not up yet (radians). */
const UPRIGHT = 0.5;
/** A figure that covers less than this in a frame stands still. */
const STILL = 0.002;
const FRAME = 1 / 60;

const strike = (by, area) => [{ t: "attack", k: "strike", by: [by], targets: [-1] }, { t: "wound", area }];
const bite = (target, dmg) => [{ t: "attack", k: "bite", by: [], targets: [target] }, { t: "hit", target, dmg }];
const does = (dwarf, what) => dwarf.states.current === what;
/** The move that sends dwarf i to `hex`. */
const run = (game, i, hex) => game.make([{ t: "dwarves" }], (st) => (st.dwarves[i].pos = hex));

/** Calls `see(how far, game)` in every frame of the next `seconds` in which the base of `figure` slides over the board. */
function whileMoving(game, figure, seconds, see) {
    const before = figure.position.clone();
    game.step(seconds, () => {
        const moved = figure.position.distanceTo(before);
        before.copy(figure.position);
        if (moved > STILL) see(moved);
    });
}

describe("a move that comes while the last one plays", () => {
    it("stands a dead dragon up at once when the blow that killed it is taken back, and it can bite", async () => {
        const game = await openBoard({ wounds: [4, 2, 2, 2] });
        const { dragon, dwarves } = game.board;
        const headHigh = () => dragon.bones.Head001.getWorldPosition(new Vector3()).y;
        const stood = headHigh();
        game.make(strike(1, 3));
        expect(game.state.winner).toBe(1);
        game.step(7);
        expect(dragon.clip).toBe("fall");
        expect(headHigh()).toBeLessThan(0.5 * stood);

        game.takeBack();
        game.step(0.05);
        expect(dragon.clip).not.toBe("fall");
        expect(headHigh()).toBeGreaterThan(0.7 * stood);
        // nor do the dwarves go on with their feast
        dwarves.forEach(({ figure }, i) => expect(figure.position.distanceTo(hexCentre(...game.state.dwarves[i].pos)), "dwarf " + i).toBeLessThan(0.01));

        game.make(bite(1, 2));
        game.step(0.5);
        expect(dragon.clip).toBe("bite");
        game.until(() => does(dwarves[1], "thrown"), 3);
    });

    it("lets a dwarf stand whose death is taken back before the jaws reach him", async () => {
        const game = await openBoard({ health: [5, 2, 4] });
        game.make([...bite(1, 2), { t: "dead", target: 1 }]);
        game.step(0.4);
        game.takeBack();
        let most = 0;
        game.step(5, () => (most = Math.max(most, game.tilt(1))));

        const { states, base } = game.board.dwarves[1];
        expect(most, "how far he leaned").toBeLessThan(UPRIGHT);
        expect({ does: states.current, hasBase: base.visible, clip: game.clip(1) }).toEqual({ does: "idle", hasBase: true, clip: "Idle" });
    });

    it("does not slide a dwarf over the board who lies flat under the fire when he is to run", async () => {
        const game = await openBoard({ dragon: [-2, 0], dwarves: [[-1, 0], [0, 0], [2, -2]] });
        const archer = game.board.dwarves[0];
        game.make([{ t: "fire", dir: 0 }, { t: "attack", k: "fire", by: [], targets: [0, 1] }]);
        game.step(1.5);
        game.make([{ t: "block", target: 0 }, { t: "block", target: 1 }]);
        game.until(() => does(archer, "duck"), 3);
        game.step(0.9);
        expect(game.tilt(0)).toBeGreaterThan(1.4);

        run(game, 0, [-1, 1]);
        let most = 0;
        whileMoving(game, archer.figure, 5, () => (most = Math.max(most, game.tilt(0))));
        expect(most, "how far he leaned while he moved").toBeLessThan(UPRIGHT);
        expect(archer.figure.position.distanceTo(hexCentre(-1, 1))).toBeLessThan(0.01);
        expect(game.tilt(0)).toBeLessThan(UPRIGHT);
    });

    it("lets a dwarf land who is thrown by a bite before he runs, and run all the way", async () => {
        const game = await openBoard();
        const warden = game.board.dwarves[1];
        game.make(bite(1, 2));
        game.until(() => does(warden, "thrown"), 5);
        game.step(0.3);

        run(game, 1, [0, 2]);
        const goal = hexCentre(0, 2);
        const clips = new Set();
        let thrown = 0;
        whileMoving(game, warden.figure, 5, () => {
            // he comes to a stand over the last of the way
            if (warden.figure.position.distanceTo(goal) > 0.2) clips.add(game.clip(1));
            if (does(warden, "thrown")) thrown++;
        });
        expect([...clips], "what he plays on his way").toEqual(["Running_A"]);
        expect(thrown, "frames in which he runs and is thrown").toBe(0);
        expect(warden.figure.position.distanceTo(goal)).toBeLessThan(0.01);
    });

    it("keeps a dwarf in the jaws that close on him when he is to run already", async () => {
        const game = await openBoard();
        const warden = game.board.dwarves[1];
        game.make(bite(1, 2));
        game.step(0.2);
        run(game, 1, [0, 2]);
        const seen = new Set();
        let runs = 0;
        whileMoving(game, warden.figure, 6, () => {
            runs++;
            for (const what of ["bitten", "thrown"]) if (does(warden, what)) seen.add(what);
        });
        expect([...seen], "what still happens to him while he runs").toEqual([]);
        expect(runs).toBeGreaterThan(20);
        expect(game.cues.filter(({ name }) => name === "strike")).toHaveLength(2);
    });

    it("does not let the dragon stomp as at the end of its roar once a wound has cut the roar short", async () => {
        const game = await openBoard();
        const { dragon } = game.board;
        game.make([{ t: "fury" }]);
        game.step(1.2);
        expect(dragon.clip).toBe("roar");

        game.make(strike(1, 0));
        const clips = new Set();
        game.step(5, () => clips.add(dragon.clip));
        expect(clips).toContain("hurt");
        expect(game.cues.filter(({ name, clip }) => name === "thud" && clip !== "roar").map(({ clip }) => "a stomp during " + clip)).toEqual([]);
    });

    it("does not slide the dragon to another hex while it reels from a wound", async () => {
        const game = await openBoard();
        const { dragon } = game.board;
        game.make(strike(1, 0));
        game.until(() => dragon.clip === "hurt", 5);

        game.make([{ t: "dragon", to: [0, -1], fly: false }]);
        let slid = 0;
        whileMoving(game, dragon.figure, 8, (moved) => (slid += dragon.clip === "hurt" ? moved : 0));
        expect(slid, "how far it went while hurt").toBeLessThan(0.02);
        expect(dragon.figure.position.distanceTo(hexCentre(0, -1))).toBeLessThan(0.01);
    });

    it("roars and leaves only once it stands on its last hex, when its own move ends the game", async () => {
        const game = await openBoard({ dragon: [2, 0], dwarves: [[-2, 0], [-2, 1], [-2, 2]] });
        const { dragon } = game.board;
        game.make([{ t: "dragon", to: [0, 0], fly: false }], undefined, { winner: 0, reason: "time" });
        whileMoving(game, dragon.figure, 7, () => expect(dragon.clip, "as it moves").not.toBe("roar"));
        expect(game.cues.map(({ name }) => name)).toContain("roar");
        expect(dragon.figure.position.y, "it flies away").toBeGreaterThan(1);
    });

    it("bites the second dwarf too when it bites twice", async () => {
        const game = await openBoard();
        const { dragon, dwarves } = game.board;
        game.make(bite(1, 1));
        game.make(bite(0, 1));
        game.until(() => does(dwarves[1], "thrown"), 5);
        const strikes = () => game.cues.filter(({ name }) => name === "strike");
        const head = () => dragon.bones.Head001.getWorldPosition(new Vector3());
        // the frame in which the second bite takes over from the first
        const first = dragon.states.act;
        let before = head();
        game.until(() => {
            if (dragon.states.act !== first) return true;
            before = head();
            return false;
        });
        expect(head().distanceTo(before), "how far its head jumps").toBeLessThan(0.05);
        game.until(() => strikes().length === 3);
        expect(Math.abs(angleBetween(dragon.yaw, yawTowards(dragon.figure.position, dwarves[0].figure.position))), "how far it bites past him").toBeLessThan(0.06);
        // the jaws close on each of them, and let him go
        game.step(3);
        expect(strikes().map(({ clip }) => clip)).toEqual(["bite", "bite", "bite", "bite"]);
    });

    it("stomps its wrists down for the second fire too when it breathes twice", async () => {
        const game = await openBoard({ dragon: [-2, 0], dwarves: [[-1, 0], [0, 0], [2, -2]] });
        const { dragon } = game.board;
        const breathe = [{ t: "fire", dir: 0 }, { t: "attack", k: "fire", by: [], targets: [0, 1] }];
        game.make([...breathe, { t: "hit", target: 0, dmg: 1 }, { t: "hit", target: 1, dmg: 1 }]);
        game.step(1);
        game.make(breathe);
        game.step(8);
        const stomps = game.cues.filter(({ name }) => name === "thud");
        expect(stomps.map(({ clip }) => clip)).toEqual(["breathe", "breathe", "breathe", "breathe"]);
        expect(dragon.clip).toBe("inhale");
    });

    it("goes on from its brace when the answer comes at once, in a game that is opened again", async () => {
        const game = await openBoard({ dragon: [-2, 0], dwarves: [[-1, 0], [0, 0], [2, -2]] });
        const { dragon } = game.board;
        game.make([{ t: "fire", dir: 0 }, { t: "attack", k: "fire", by: [], targets: [0, 1] }]);
        game.step(2);
        game.refresh({ snap: true });
        game.cues.length = 0;
        game.step(0.3);
        game.make([{ t: "block", target: 0 }, { t: "block", target: 1 }]);
        game.step(0.05);
        expect(dragon.states.current).toBe("breathe");
        expect(dragon.states.act.t).toBeCloseTo(0.35, 1);
        expect(dragon.actions.breathe.time).toBeCloseTo(dragon.states.act.t, 6);
        game.step(1);
        expect(game.cues.filter(({ name }) => name === "thud").map(({ clip }) => clip)).toEqual(["breathe", "breathe"]);
    });

    it("lies as it fell in a game that is opened again, whatever it turned to before", async () => {
        const game = await openBoard({ wounds: [4, 2, 2, 2] });
        const { dragon, dwarves } = game.board;
        game.make(strike(1, 3));
        game.step(7);
        // as if it were still on its way round to somebody
        dragon.targetYaw = dragon.yaw + 2;
        game.refresh({ snap: true });
        game.step(FRAME);
        const { yaw } = dragon;
        const nearest = dwarves.map(({ figure }) => figure.position).sort((a, b) => a.distanceTo(dragon.pos) - b.distanceTo(dragon.pos))[0];
        expect(Math.abs(angleBetween(yaw, yawTowards(dragon.pos, nearest)))).toBeLessThan(0.01);
        game.step(3);
        expect(Math.abs(dragon.yaw - yaw), "how far the dead dragon turned").toBeLessThan(0.01);
    });

    it("lies still once it is dead, however the dwarves run around it", async () => {
        const game = await openBoard({ wounds: [4, 2, 2, 2] });
        const { dragon } = game.board;
        game.make(strike(1, 3));
        game.until(() => dragon.clip === "fall", 5);
        game.step(3);
        const { yaw } = dragon;
        let turned = 0;
        game.step(10, () => (turned = Math.max(turned, Math.abs(dragon.yaw - yaw))));
        expect(turned, "how far the dead dragon turned").toBeLessThan(0.02);
    });

    it("lets a dwarf who strikes twice finish his first leap, and lands both blows", async () => {
        const game = await openBoard();
        game.make(strike(1, 0));
        let before = game.body(1);
        let farthest = 0;
        const watch = () => {
            const at = game.body(1);
            farthest = Math.max(farthest, at.distanceTo(before));
            before = at;
        };
        game.step(0.6, watch);
        game.make(strike(1, 0));
        game.step(5, watch);
        expect(farthest, "how far his body went from one frame to the next").toBeLessThan(0.15);
        expect(game.cues.filter(({ name }) => name === "strike")).toHaveLength(2);
        expect(game.board.dragon.wounds.value.x).toBe(2);
    });
});

describe("a dwarf does one thing at a time", () => {
    it("stops loading his crossbow when he throws himself down under the fire", async () => {
        const game = await openBoard({ dragon: [-2, 0], dwarves: [[0, 0], [1, 0], [2, -2]] });
        const { Reload } = game.board.dwarves[0].actions;
        game.make([{ t: "attack", k: "crossbow", by: [0], targets: [-1] }, { t: "wound", area: 0 }]);
        game.until(() => Reload.isRunning(), 5);
        game.make([{ t: "fire", dir: 0 }, { t: "attack", k: "fire", by: [], targets: [0, 1] }]);
        game.step(0.7);
        game.make([{ t: "block", target: 0 }, { t: "hit", target: 1, dmg: 1 }]);
        game.until(() => game.tilt(0) > 1.4, 5);
        game.step(0.3);
        expect(Reload.isRunning(), "his hands still load it").toBe(false);
    });

    it("flies out of the dragon's jaws from where he hung in them", async () => {
        const game = await openBoard();
        game.make(bite(1, 2));
        game.until(() => does(game.board.dwarves[1], "bitten"), 5);
        game.step(0.3);
        let before = game.body(1).y;
        let drop = 0;
        game.step(2, () => {
            const { y } = game.body(1);
            drop = Math.max(drop, before - y);
            before = y;
        });
        expect(drop, "how far he drops in a frame").toBeLessThan(0.05);
    });

    it("stands still again after the feast, with nothing left to draw at the full rate", async () => {
        const game = await openBoard({ wounds: [4, 2, 2, 2] });
        game.make(strike(1, 3));
        game.step(20);
        const [a, b, c] = game.board.dwarves.map(({ figure }) => figure.position);
        expect(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), "how far apart they stand").toBeLessThan(1);
        expect(game.board.isAnimating()).toBe(false);
    });
});

/* ---- the end of a game --------------------------------------------------------------------------- */

describe("a netted dragon", () => {
    const lastBite = [...bite(1, 2), { t: "dead", target: 1 }];
    const roars = (game) => game.cues.filter(({ name }) => name === "roar").length;

    /** Has the dragon bite the last dwarf dead, and returns the seconds until the result comes. */
    async function win(netted) {
        const game = await openBoard({ netted, health: [0, 2, 0] });
        const { dragon, scenes } = game.board;
        const from = game.time;
        game.make(lastBite);
        game.until(() => roars(game) === 1, 5);
        if (netted) {
            // it breaks the net with a roar, and celebrates with another once the net is gone
            expect(dragon.netted).toBe(false);
            game.until(() => roars(game) === 2, 5);
            expect(dragon.net.visible).toBe(false);
        }
        game.until(() => scenes.state === "result", 9);
        expect(roars(game)).toBe(netted ? 2 : 1);
        return game.time - from;
    }

    it("that wins tears itself free before it celebrates, and the result waits for both", async () => {
        // a whole roar longer: 2.9 s
        expect((await win(true)) - (await win(false))).toBeCloseTo(2.9, 1);
    });

    it("that dies stays in its net", async () => {
        const game = await openBoard({ netted: true, wounds: [4, 2, 2, 2] });
        game.make(strike(1, 3));
        game.step(8);
        expect(roars(game)).toBe(0);
        expect(game.board.dragon.net.visible).toBe(true);
    });
});

/* ---- fire ---------------------------------------------------------------------------------------- */

/** Which way the dragon breathes here, and hexes off that line for whoever does not stand in it. */
const ALONG = hexCentre(1, 0).normalize();
const ACROSS = new Vector3(-ALONG.z, 0, ALONG.x);
const DRAGON_AT = [-2, 0];
const ASIDE = [[-2, 2], [0, -2], [0, 2]];
/** How far to either side of a guard's middle a flame still strikes it (see GUARD_WIDE in fire.js). */
const GUARD_WIDE = 0.36;

/**
 * Lines of fire: how many hexes away each dwarf stands, and whether he blocks (B) or is hit (-). Whoever blocks ducks,
 * but the last one guards. The dragon has its breath ready when they answer after 1.5 s: they have the least time then.
 */
const LINES = [
    { hexes: [1, 2], blocks: "B-" },
    { hexes: [2, 3], blocks: "B-" },
    { hexes: [1, 2], blocks: "BB" },
    { hexes: [1, 2, 3], blocks: "BB-" },
    { hexes: [1, 2, 3], blocks: "BBB" },
    { hexes: [1, 2, 3], blocks: "BBB", answersAfter: 0.2 },
    { hexes: [1], blocks: "B" },
    { hexes: [2], blocks: "B" },
    { hexes: [3], blocks: "B" },
];
const NAMES = ["Archer", "Warden", "Netter"];
/** The dwarves of a line, nearest first, when `first` is the nearest. */
const lineUp = ({ hexes }, first) => hexes.map((_, k) => (first + k) % 3);
const describeLine = ({ hexes, blocks, answersAfter }, who) =>
    who.map((i, k) => `the ${NAMES[i]} ${blocks[k] === "-" ? "is hit" : k < who.length - 1 ? "ducks" : "guards"} at ${hexes[k]}`).join(", ") + (answersAfter ? ", answered at once" : "");

/**
 * Breathes down a line of the dwarves `who` and watches the flames themselves. For each who ducks: the `least` he
 * leans in the frames that have a flame over him, and how many those are. For the one who guards: how far his hands
 * are, in the frame in which the first flame strikes his guard, from where they hung before (`from`), and from where
 * he holds them against the fire (`off`), in the units of his model (he is 1.65 high).
 */
async function breathe({ hexes, blocks, answersAfter = 1.5 }, who) {
    const dwarves = ASIDE.slice();
    who.forEach((i, k) => (dwarves[i] = [DRAGON_AT[0] + hexes[k], 0]));
    const game = await openBoard({ dragon: DRAGON_AT, dwarves });
    const { fire, dragon } = game.board;
    /** How far along the line `at` is, and how far to the side of it. */
    const along = (at) => at.clone().sub(dragon.figure.position).dot(ALONG);
    const aside = (at) => Math.abs(at.clone().sub(dragon.figure.position).dot(ACROSS));

    const flats = who.filter((_, k) => blocks[k] === "B" && k < who.length - 1).map((i) => ({ i, at: along(hexCentre(...dwarves[i])), least: Infinity, frames: 0 }));
    const guard = blocks.at(-1) === "B" ? { from: 0, off: Infinity } : null;
    const { chest, handslotl, handslotr } = game.board.dwarves[who.at(-1)].bones;
    // the Warden guards with his shield alone
    const hands = who.at(-1) === 1 ? [handslotl] : [handslotl, handslotr];
    // from his chest, or his leaning into the fire would count
    const holds = () => hands.map((hand) => chest.worldToLocal(hand.getWorldPosition(new Vector3())));
    const farthest = (a, b) => Math.max(...a.map((at, k) => at.distanceTo(b[k])));

    game.make([{ t: "fire", dir: 0 }, { t: "attack", k: "fire", by: [], targets: who }]);
    game.step(answersAfter);
    const hung = holds();
    game.make(who.map((target, k) => (blocks[k] === "B" ? { t: "block", target } : { t: "hit", target, dmg: 1 })));

    let struck = null;
    game.step(4, () => {
        const flames = game.flames().map((ends) => ({ head: ends[1], from: Math.min(...ends.map(along)), to: Math.max(...ends.map(along)) }));
        for (const flat of flats) {
            if (!flames.some(({ from, to }) => to > flat.at - FLAT_REACH && from < flat.at + FLAT_REACH)) continue;
            flat.frames++;
            flat.least = Math.min(flat.least, game.tilt(flat.i));
        }
        if (!guard || !flames.length) return;
        const face = along(fire.guard.strike);
        if (!struck && flames.some(({ head, to }) => to > face - 0.01 && aside(head) < GUARD_WIDE)) struck = { at: game.time, hands: holds() };
        // by now he holds them still
        if (struck && guard.off === Infinity && game.time > struck.at + 0.4) Object.assign(guard, { from: farthest(struck.hands, hung), off: farthest(struck.hands, holds()) });
    });
    return { flats, guard };
}

describe("fire down a line of dwarves finds everyone flat or behind his guard", () => {
    for (const line of LINES)
        for (const first of [0, 1, 2]) {
            const who = lineUp(line, first);
            it(describeLine(line, who), async () => {
                const { flats, guard } = await breathe(line, who);
                for (const { i, least, frames } of flats) {
                    expect(frames, `frames with a flame over the ${NAMES[i]}`).toBeGreaterThan(50);
                    expect(least, `how far down the ${NAMES[i]} is under the flames`).toBeGreaterThan(1.4);
                }
                if (!guard) return;
                expect(guard.from, "how far he has raised his guard").toBeGreaterThan(0.3);
                expect(guard.off, "how far his guard still has to go as the first flame strikes it").toBeLessThan(0.05);
            });
        }
});
