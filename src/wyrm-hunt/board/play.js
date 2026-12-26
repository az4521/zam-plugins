// Board methods that play a move: attacks and their answers, wounds, the net and the closing scene
// (mixed into Board.prototype by board3d.js). When each starts is up to ui/scenes.js.

import * as THREE from "three";
import { ANSWER_AFTER, DRAGON, isSameHex } from "../ui/scenes.js";
import { FALL_IMPACT } from "../anim/dragon-clips.js";
import { GUARD_COVERED, strikeReach } from "../anim/strikes.js";
import { DRAGON_BLOWS, DWARF_BLOWS } from "../anim/reaction.js";
import { CROSSFADE, NET_LANDS, ROAR_OVER } from "./dragon.js";
import { BOLT_FLIGHT } from "./dwarves.js";
import { DRAGON_SIDE, DWARVES_SIDE, angleBetween, yawTowards } from "./geometry.js";
import { woundWords } from "./labels.js";

// seconds from the start of the Netter's throw until the net leaves his hand
const NET_RELEASE = 0.7;
// seconds from the start of a dwarf's strike until his weapon lands
const STRIKE_LANDS = 0.5;
// seconds until the Archer looses his bolt, sooner when he has taken aim already; he can do something
// else as soon as he has lowered the crossbow, reloaded or not
const CROSSBOW_LOOSE = 0.55;
const CROSSBOW_LOOSE_AIMED = 0.1;
const CROSSBOW_LOWERED = 0.6;
// seconds between the pushes of dwarves who strike together: at the same moment, pushes from opposite sides would cancel out
const RALLY_PUSHES = 0.07;
// seconds between the wounds of one hit, which rise one after another
const WOUNDS_APART = 0.18;
// how soon it is looked again whether the dragon has arrived, in seconds
const A_MOMENT = 0.05;
const WARDEN = 1;
const NETTER = 2;

export const playMethods = {
    breakFreeTime: ROAR_OVER,

    /**
     * Starts the scene of a move (see ui/scenes.js): its effects `fx`, with the figures as they are in the cast
     * `before` it and `after`; `attack` is the one it makes or answers. Returns how many seconds it
     * needs each figure, by its number.
     */
    perform({ fx, winner, reason, attack, before, after, breaksFree }) {
        const needed = new Map();
        const need = (who, seconds) => needed.set(who, Math.max(needed.get(who) || 0, seconds));

        for (const f of fx) {
            if (f.t === "dragon") {
                // it may have gone round and come back
                if (!isSameHex(after.dragon.pos, before.dragon.pos)) need(DRAGON, this.moveDragon(after.dragon.pos, !!f.fly));
            } else if (f.t === "dwarves")
                after.dwarves.forEach(({ pos }, i) => {
                    if (!isSameHex(pos, before.dwarves[i].pos)) need(i, this.moveDwarf(i, pos));
                });
            else if (f.t === "net") this.netDragon(need);
            else if (f.t === "free") need(DRAGON, this.breakFree().over);
            else if (f.t === "fury") {
                this.showHurt(WARDEN, after.dwarves[WARDEN].hp);
                need(DRAGON, this.dragonRoar().over);
            }
        }

        // A blow plays out once its outcome is known. When the defender may still block, that comes with
        // their answer, so the dragon rears up (or draws its breath), or the dwarves draw back, and waits.
        const outcomes = fx.filter((f) => f.t === "hit" || f.t === "block" || f.t === "wound");
        const isNew = fx.some((f) => f.t === "attack");
        let delay = 0;
        if (outcomes.length || (isNew && !attack.targets.length)) delay = this.resolveAttack(attack, outcomes, after, isNew, need);
        else if (isNew) {
            this.hold(attack);
            for (const who of [DRAGON, ...attack.by, ...attack.targets]) need(who, ANSWER_AFTER);
        }

        // the dwarves cheer once the dragon lies still
        if (winner === DWARVES_SIDE) this.later(delay + FALL_IMPACT + 0.8, () => this.celebrate());
        if (winner === DRAGON_SIDE) {
            const celebrates = () => {
                const { fades } = this.dragonRoar();
                // with every card spent, the hunt is over: the dragon leaves the valley once its roar dies away
                if (reason === "time") this.later(fades, () => this.dragonLeave());
            };
            const roars = () => {
                // its own way to another hex can be the move that ends the game
                if (this.isMoving(DRAGON)) return this.later(A_MOMENT, roars);
                if (!breaksFree) return celebrates();
                this.breakFree();
                this.later(this.breakFreeTime, celebrates);
            };
            // the dragon roars once its last attack has played out (a bite's throw, the fire's last flame); one that
            // is to break free waits too for a net that the dwarves' last card throws
            const netLands = breaksFree && fx.some((f) => f.t === "net") ? NET_RELEASE + NET_LANDS : 0;
            this.later(Math.max(1.0, delay + 0.5, netLands), roars);
        }
        return needed;
    },

    /** The dragon rears up and roars, and tears the net off as it does (see animateNet). Returns what dragonRoar does. */
    breakFree() {
        this.dragon.netted = false;
        return this.dragonRoar();
    },

    /** The attackers of `attack` get ready, and hold it while the other side decides whether to block. */
    hold(attack) {
        if (attack.k === "bite") this.dragonRear(attack.targets[0]);
        else if (attack.k === "fire") this.dragonInhale(attack.dir);
        else this.dwarvesReady(attack);
    },

    /** Plays the blow of `attack` with its `outcomes`; `atOnce` when nobody could block. Returns the seconds until it has landed. */
    resolveAttack(attack, outcomes, after, atOnce, need) {
        // what the blow does to each dwarf it finds
        const meets = outcomes
            .filter((f) => f.t !== "wound" && f.target >= 0)
            .map(({ t, target, dmg }) => ({ target, isBlocked: t === "block", dmg, hp: after.dwarves[target].hp, dies: !after.dwarves[target].alive }));
        if (attack.k === "bite") return this.resolveBite(meets[0], need);
        if (attack.k === "fire") return this.resolveFire(attack.dir, meets, need);

        // the dwarves strike or shoot once the dragon has answered: it guards, or takes wounds
        const wounds = outcomes.filter((f) => f.t === "wound");
        const isGuarded = outcomes.some((f) => f.t === "block");
        const delay = this.dwarvesStrike(attack, !atOnce, isGuarded, need);
        if (isGuarded) this.dragonBlocks(attack, delay, need);
        if (wounds.length) {
            this.later(delay, () => this.dragonStruck(attack, wounds.length));
            const words = woundWords(wounds.map(({ area }) => area));
            wounds.forEach(({ area }, n) =>
                this.later(delay + n * WOUNDS_APART, () => {
                    this.dragonWounded(area);
                    this.cue("strike");
                    if (words[n]) this.popText(this.dragon.figure, 1.7, words[n], "hurt");
                }),
            );
            // the killing blow fells it
            if (after.dragon.left <= 0) this.later(delay, () => this.fellDragon());
            need(DRAGON, delay + (wounds.length - 1) * WOUNDS_APART + this.clipLength("hurt"));
        }
        return delay;
    },

    /** The dragon guards against the blow of `attack`, which lands in `delay` seconds. */
    dragonBlocks(attack, delay, need) {
        // it turns to the blow at once, and its wings are closed (GUARD_COVERED into its guard) when it lands
        const from = this.attackerPosition(attack);
        const raised = Math.max(0, delay - GUARD_COVERED);
        this.dragon.alert = from;
        this.later(raised, () => this.dragonGuard(from));
        need(DRAGON, raised + this.clipLength("guard") - CROSSFADE);
        this.later(delay, () => {
            this.dragonReels(from, DRAGON_BLOWS.guarded);
            // and the weapons bounce off
            if (attack.k !== "crossbow")
                for (const i of attack.by) {
                    this.dwarfReels(i, DWARF_BLOWS.repelled);
                    this.weaponLands(i, "wings");
                }
            this.popText(this.dragon.figure, 1.7, "Blocked", "blocked");
            this.cue("thud", 0.5);
        });
    },

    /** The Netter throws his net over the dragon. */
    netDragon(need) {
        this.faceDragon(NETTER, true);
        this.dwarfActs(NETTER, "cast", "Throw");
        // it flies when it leaves his hand (see animateNet)
        this.later(NET_RELEASE, () => {
            this.throwNet();
            this.cue("net");
        });
        need(NETTER, this.dwarfClipLength(NETTER, "Throw"));
        need(DRAGON, NET_RELEASE + NET_LANDS);
    },

    /** The blows of `attack` land on the dragon and deal it `wounds`: it reels from every dwarf who strikes, one after another. */
    dragonStruck(attack, wounds) {
        const blow = attack.k === "crossbow" ? DRAGON_BLOWS.bolt : DRAGON_BLOWS.weapon;
        attack.by.forEach((i, n) => {
            this.dragonReels(this.dwarves[i].figure.position, { ...blow(wounds / attack.by.length), late: n * RALLY_PUSHES });
            // where a bolt strikes, animateBolts knows
            if (attack.k !== "crossbow") this.weaponLands(i, "hide");
        });
    },

    /** A blow lands on dwarf `target`, deals him `dmg` wounds, which leave him `hp`, and throws him back; the one he `dies` of fells him. */
    strikeDwarf({ target, dies, dmg, hp }) {
        this.cue("strike");
        this.showHurt(target, hp);
        if (dies) this.fellDwarf(target);
        else this.throwDwarf(target, dmg);
    },

    /** The dwarves of `attack` turn to the dragon and get ready while it decides whether to guard: they draw back their weapons, and the Archer takes aim. */
    dwarvesReady(attack) {
        for (const i of attack.by) {
            if (attack.k === "crossbow") this.aimDwarf(i);
            else this.readyDwarf(i);
        }
    },

    /**
     * The dwarves of `attack` strike, or the Archer shoots. `aimed` says they got ready while
     * the dragon decided, so the Archer shoots at once; `guarded` says the dragon guards. Returns
     * the seconds until the blow lands.
     */
    dwarvesStrike(attack, aimed, guarded, need) {
        for (const i of attack.by) {
            if (attack.k !== "crossbow") {
                // he leaps in at the dragon as he swings, so the blow reaches it
                need(i, this.swingDwarf(i, this.reachToDragon(i, attack, guarded, STRIKE_LANDS), STRIKE_LANDS, guarded));
            } else {
                // the Archer raises the crossbow to aim before the shot, and reloads after it
                const loose = aimed ? CROSSBOW_LOOSE_AIMED : CROSSBOW_LOOSE;
                if (!aimed) this.aimDwarf(i);
                this.later(loose, () => this.looseDwarf(i));
                this.shootBolt(i, loose, guarded);
                need(i, loose + CROSSBOW_LOWERED);
            }
        }
        if (attack.k !== "crossbow") return STRIKE_LANDS;
        return (aimed ? CROSSBOW_LOOSE_AIMED : CROSSBOW_LOOSE) + BOLT_FLIGHT;
    },

    /** How far dwarf i leaps in and turns ({ reach, turn }) so that his strike lands on the dragon in `lands` seconds: on its hide, or on the wings it guards with. */
    reachToDragon(i, attack, guarded, lands) {
        return strikeReach(i, ...this.dragonStruckAs(i, guarded, this.attackerPosition(attack), lands));
    },

    /** How dwarf i's blow finds the dragon in `lands` seconds: [its clip, how far into it, how far to its left he stands (radians)]. `attackers` is where it turns its guard to. */
    dragonStruckAs(i, guarded, attackers, lands) {
        const D = this.dragon;
        const at = D.figure.position;
        const facing = guarded ? yawTowards(at, attackers) : D.targetYaw;
        const side = angleBetween(facing, yawTowards(at, this.dwarves[i].pos));
        if (guarded) return ["guard", GUARD_COVERED, side];
        const clip = this.dragon.netted ? "netted" : "idle";
        return [clip, D.actions[clip].time + lands, side];
    },

    /** Where an attack on the dragon came from: the middle of the attacking dwarves, or, when they stand on opposite sides of it, the one it faces already. */
    attackerPosition(attack) {
        const { by } = attack;
        const at = new THREE.Vector3();
        for (const i of by) at.add(this.dwarves[i].pos);
        at.divideScalar(by.length);
        const D = this.dragon;
        if (at.distanceTo(D.figure.position) >= 0.1) return at;
        const off = by.map((i) => Math.abs(angleBetween(D.targetYaw, yawTowards(D.figure.position, this.dwarves[i].pos))));
        return this.dwarves[by[off.indexOf(Math.min(...off))]].pos.clone();
    },
};
