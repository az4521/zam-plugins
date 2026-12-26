// What the flat board plays when a move is made: attacks, blocks, wounds and the closing scene.
// The methods are copied onto the board (see board2d.js).
import { DIRS } from "../rules.js";
import { DRAGON_SIDE, DWARVES_SIDE, hexCentre } from "../board/geometry.js";
import { addPop, removePop, woundWords } from "../board/labels.js";
import { ANSWER_AFTER, DRAGON, isSameHex } from "../ui/scenes.js";
import { HURT_TIME, lengthOf } from "./figures.js";

const NETTER = 2;

// all in seconds
export const FIRE_TIME = 1.0;
const BOLT_TIME = 0.28;
const NET_TIME = 0.5;
const POP_TIME = 1.4;
// how soon it is looked again whether the dragon has arrived
const A_MOMENT = 0.05;

// The actions, as poses of the figures' sheets and how long each shows. FOREVER holds a pose
// until the next action.
const FOREVER = Infinity;
const BITE = [["rear", 0.18], ["bite", 0.4]];
const BITE_LANDS = 0.3;
const BREATHE = [["inhale", 0.35], ["breathe", FIRE_TIME]];
const FIRE_STARTS = 0.35;
const FIRE_LANDS = 0.7;
const ROAR = [["inhale", 0.2], ["roar", 0.9]];
const STRIKE = [["raise", 0.18], ["strike", 0.4]];
const STRIKE_LANDS = 0.28;
const GUARD = [["guard", 0.9]];
const HURT = [["hurt", HURT_TIME]];

export const playMethods = {
    breakFreeTime: lengthOf(ROAR),

    /**
     * Starts the scene of a move (see ../ui/scenes.js, and the 3D board's perform): its effects `fx`, with the
     * figures as they are in the cast `before` it and `after`; `attack` is the one it makes or answers.
     * Returns how many seconds it needs each figure, by its number.
     */
    perform({ fx, winner, reason, attack, before, after, breaksFree }) {
        const needed = new Map();
        const need = (who, seconds) => needed.set(who, Math.max(needed.get(who) || 0, seconds));

        for (const effect of fx) {
            switch (effect.t) {
                case "dragon":
                    // it may have gone round and come back
                    if (!isSameHex(after.dragon.pos, before.dragon.pos)) need(DRAGON, this.moveTo(this.dragon, after.dragon.pos, { fly: effect.fly, taken: takenHexes(after, DRAGON) }));
                    break;
                case "dwarves":
                    after.dwarves.forEach(({ pos }, i) => {
                        if (!isSameHex(pos, before.dwarves[i].pos)) need(i, this.moveTo(this.dwarves[i], pos, { taken: takenHexes(after, i) }));
                    });
                    break;
                case "net":
                    this.throwNet();
                    need(NETTER, lengthOf(STRIKE));
                    need(DRAGON, NET_TIME);
                    break;
                case "free":
                    this.breakFree();
                    need(DRAGON, this.breakFreeTime);
                    break;
                case "fury":
                    this.act(this.dragon, ROAR);
                    need(DRAGON, lengthOf(ROAR));
            }
        }

        // the blow falls once its outcome is known: when the defender may still block, that comes with their answer
        const outcomes = fx.filter(({ t }) => t === "hit" || t === "block" || t === "wound");
        const isNew = fx.some(({ t }) => t === "attack");
        let delay = 0;
        if (outcomes.length || (isNew && !attack.targets.length)) delay = this.strike(attack, outcomes, need);
        else if (isNew) {
            this.hold(attack);
            for (const who of [DRAGON, ...attack.by, ...attack.targets]) need(who, ANSWER_AFTER);
        }
        this.playOutcomes(outcomes, after, delay, need);
        this.playEnding(winner, reason, delay, breaksFree);
        return needed;
    },

    /** The dragon rears up and roars, out of its net. */
    breakFree() {
        this.netted = false;
        this.act(this.dragon, ROAR);
    },

    /** Shows what an attack did to those it was meant for, as its blow lands in `delay` seconds. */
    playOutcomes(outcomes, after, delay, need) {
        // several wounds from one hit show one after another
        const words = woundWords(outcomes.filter(({ t }) => t === "wound").map(({ area }) => area));
        let wounds = 0;
        for (const effect of outcomes) {
            const who = effect.t === "wound" ? DRAGON : effect.target;
            const figure = this.figure(who);
            if (effect.t === "block") {
                // the guard is up just before the blow lands
                const raised = Math.max(0, delay - 0.15);
                this.later(raised, () => this.act(figure, GUARD));
                this.later(delay, () => this.popText(figure, "Blocked", "blocked"));
                need(who, raised + lengthOf(GUARD));
                continue;
            }
            const text = effect.t === "wound" ? words[wounds] : "-" + effect.dmg;
            const lands = delay + (effect.t === "wound" ? wounds++ * 0.18 : 0);
            this.later(lands, () => this.hurt(figure, text));
            need(who, lands + HURT_TIME);
            if (effect.t === "hit" && !after.dwarves[who].alive) this.fell(figure, delay);
        }
        if (wounds && after.dragon.left <= 0) this.fell(this.dragon, delay);
    },

    /** The Netter throws his net over the dragon. */
    throwNet() {
        const netter = this.dwarves[NETTER];
        this.later(NET_TIME, () => (this.netted = true));
        this.act(netter, STRIKE, this.dragon.at);
        this.addEffect("net", NET_TIME, { from: { ...netter.at } });
    },

    /** The closing scene: the dwarves cheer, or the dragon roars once its last attack has landed; out of its net first, if it `breaksFree`. */
    playEnding(winner, reason, delay, breaksFree) {
        if (winner === DWARVES_SIDE) this.later(1.6, () => this.dwarves.forEach((dwarf) => (dwarf.cheerAt = this.time + dwarf.number * 0.12)));
        if (winner !== DRAGON_SIDE) return;
        const celebrates = () => {
            this.act(this.dragon, ROAR);
            // with every card spent the hunt is over: the dragon flies out of the valley
            if (reason === "time") this.later(1.1, () => this.leave());
        };
        const roars = () => {
            // its own way to another hex can be the move that ends the game
            if (this.isMoving(DRAGON)) return this.later(A_MOMENT, roars);
            if (!breaksFree) return celebrates();
            this.breakFree();
            this.later(this.breakFreeTime, celebrates);
        };
        this.later(delay + 1, roars);
    },

    /** The attackers get ready and hold it, while the defender decides whether to block. */
    hold(attack) {
        if (attack.k === "bite") this.act(this.dragon, [["rear", FOREVER]], this.dwarves[attack.targets[0]].at);
        else if (attack.k === "fire") this.act(this.dragon, [["inhale", FOREVER]], this.alongFire(attack.dir, 1));
        else for (const i of attack.by) this.act(this.dwarves[i], [["raise", FOREVER]], this.dragon.at);
    },

    /** Plays the blow of an attack that has these `outcomes`; returns the seconds until it lands. */
    strike(attack, outcomes, need) {
        if (attack.k === "fire") {
            // the last in the line turns the fire aside if he blocks: how many hexes away he stands, or none does
            const step = hexCentre(...DIRS[attack.dir]).length();
            const away = (i) => Math.hypot(this.dwarves[i].at.x - this.dragon.at.x, this.dwarves[i].at.z - this.dragon.at.z) / step;
            const last = attack.targets.reduce((a, b) => (away(b) > away(a) ? b : a), attack.targets[0]);
            const guard = outcomes.some((effect) => effect.t === "block" && effect.target === last) ? away(last) : Infinity;
            this.act(this.dragon, BREATHE, this.alongFire(attack.dir, 1));
            need(DRAGON, lengthOf(BREATHE));
            this.later(FIRE_STARTS, () => this.addEffect("fire", FIRE_TIME, { dir: attack.dir, guard }));
            return FIRE_LANDS;
        }
        if (attack.k === "bite") {
            const { at } = this.dwarves[attack.targets[0]];
            this.act(this.dragon, BITE, at);
            this.lunge(this.dragon, at, BITE_LANDS);
            need(DRAGON, lengthOf(BITE));
            return BITE_LANDS;
        }
        for (const i of attack.by) {
            const dwarf = this.dwarves[i];
            this.act(dwarf, STRIKE, this.dragon.at);
            need(i, lengthOf(STRIKE));
            if (attack.k === "crossbow") this.later(STRIKE[0][1], () => this.addEffect("bolt", BOLT_TIME, { from: { ...dwarf.at } }));
            else this.lunge(dwarf, this.dragon.at, STRIKE_LANDS);
        }
        return attack.k === "crossbow" ? STRIKE[0][1] + BOLT_TIME : STRIKE_LANDS;
    },

    /** The point `steps` hexes from the dragon in fire direction `dir`. */
    alongFire(dir, steps) {
        const step = hexCentre(...DIRS[dir]);
        const { x, z } = this.dragon.at;
        return { x: x + step.x * steps, z: z + step.z * steps };
    },

    hurt(figure, text) {
        figure.hurtAt = this.time;
        this.act(figure, HURT);
        if (text) this.popText(figure, text, "hurt");
    },

    /** A word or number that rises from a figure and fades, e.g. "-2" or "Blocked". */
    popText(figure, text, kind) {
        const pop = addPop(this.labels, this.pops, figure, text, kind);
        this.later(POP_TIME, () => removePop(this.pops, pop));
    },
};

/** The hexes that figures other than number `moving` stand on in a cast. Nobody walks around the fallen. */
function takenHexes(cast, moving) {
    const dwarves = cast.dwarves.filter((dwarf, i) => i !== moving && dwarf.alive && dwarf.pos).map((dwarf) => dwarf.pos);
    return moving === DRAGON ? dwarves : [...dwarves, cast.dragon.pos];
}
