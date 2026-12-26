// Tries the dwarves' strikes and the Archer's bolts against the dragon and finds where they land, for
// `run.mjs record`; the game reads the result (see strikes.js).
import * as THREE from "three";
import { gapBetween, isHeld, meshesIn, retreat, surface, travelTo } from "./contact.js";
import { BOLT_LANES, DWARF_STRIKES, LONGEST_REACH, SHORTEST_REACH, STRUCK, stepDown } from "./strikes.js";

/** How far his body may be in the hide when his weapon meets it. */
const CLEAR = 0.03;
/** How much a strike's reach may change over the moments it is tried at for it to count as steady. */
const STEADY = 0.025;
/** How far off a weapon may be at those moments, and how far the dragon has given way when the blow is first drawn: rather a little too far in than short. */
const CLOSE = 0.03;
const GIVES_WAY = 0.015;
/** This far off, a blow looks like a miss: then he rather goes deeper into the hide himself. */
const TOO_FAR = 0.04;
/** Further off than this is all the same. */
const FAR_OFF = 0.2;
/** Which ways a weapon that has gone too far may come out again: the way it came, or up as well. */
const WAYS_OUT = [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 1).normalize()];

/** Runs `fn` with the dragon turned so that what comes from straight ahead comes from `side` degrees to its left. */
function turned(dragon, side, fn) {
    dragon.model.rotation.y = -THREE.MathUtils.degToRad(side);
    const result = fn();
    dragon.model.rotation.y = 0;
    return result;
}

/**
 * What lands each dwarf's strike, by the dragon's clip, the dwarf, the side he strikes from and the
 * moment (see strikes.js): how far he leaps in, in hundredths, and which of his turns he takes. `pose`
 * shows a clip of the dragon at a time, and `dwarves` are the three figures; `clipNamed` finds a clip of theirs.
 */
export function strikeReaches({ dragon, pose, dwarves, clipNamed }) {
    const AHEAD = new THREE.Vector3(0, 0, -1);
    // tried from further back than he ever strikes from
    const travel = (what, hide) => (travelTo(what, hide, AHEAD, LONGEST_REACH - SHORTEST_REACH, (far) => stepDown(far + SHORTEST_REACH)) ?? Infinity) + SHORTEST_REACH;
    const poses = DWARF_STRIKES.map(({ clip, lands, turns }, i) => {
        const d = dwarves[i];
        d.mixer.stopAllAction();
        d.mixer.clipAction(clipNamed(clip)).play();
        d.mixer.setTime(lands);
        const tried = turns.map((turn) => {
            // on the next hex, facing the dragon
            d.root.position.set(0, d.root.position.y, Math.sqrt(3) - SHORTEST_REACH);
            d.root.rotation.y = Math.PI + turn;
            d.figure.updateMatrixWorld(true);
            return { weapon: surface(meshesIn(d.root, (o) => isHeld(o) && !/Shield/.test(o.name))), body: surface(meshesIn(d.root, (o) => o.isSkinnedMesh)) };
        });
        d.mixer.stopAllAction();
        d.root.position.z = d.root.rotation.y = 0;
        return tried;
    });
    /** The leaps to try when the weapon lands now here, now there: from the shortest to the longest. */
    const tries = (least, most) => {
        const steps = THREE.MathUtils.clamp(Math.ceil((most - least) / 0.02), 1, 8);
        return Array.from({ length: steps + 1 }, (_, n) => THREE.MathUtils.lerp(least, most, n / steps));
    };

    /** How far `weapon` is off after a leap of `reach`: beside the hide or short of it, or past where it met it, whichever way is shorter out. */
    const missesBy = (weapon, hide, reach) => {
        const by = AHEAD.clone().multiplyScalar(SHORTEST_REACH - reach).setY(stepDown(reach));
        const gap = gapBetween(weapon, hide, by, FAR_OFF);
        if (gap) return gap + GIVES_WAY;
        return Math.min(...WAYS_OUT.map((way) => retreat(weapon, hide, way, by, FAR_OFF)));
    };
    /**
     * How his strike lands best on the dragon as it is at `moments`, the one it is recorded for and those
     * close by at which it may be used and drawn: [how far he leaps, which turn he takes], or null if
     * it never does. It is the first of his turns whose weapon meets the hide before his body does, and at each
     * of the moments: on the edge of something, a snout that swings by, a weapon meets it now and passes
     * it in the next moment. Where every turn has one or the other fault, he takes what lands within CLOSE at
     * all of them with the least of him in the hide.
     */
    const landing = (tried, moments) => {
        let best = null;
        for (const [turn, { weapon, body }] of tried.entries()) {
            // it misses, or is in the dragon before he sets out
            const near = moments.map((hide) => travel(weapon, hide)).filter((reach) => reach !== Infinity && reach !== SHORTEST_REACH);
            if (!near.length) continue;
            const [least, most] = [Math.min(...near), Math.max(...near)];
            const clear = travel(body, moments[0]) + CLEAR;
            const steady = near.length === moments.length && most - least < STEADY;
            for (const reach of steady ? [(least + most) / 2] : tries(least, most)) {
                const through = Math.max(0, reach - clear);
                if (best && best.cost <= through) continue;
                const off = steady ? 0 : Math.max(...moments.map((hide) => missesBy(weapon, hide, reach)));
                // a hundredth off the mark weighs as much as twenty of him in the hide
                const cost = through + 20 * Math.max(0, off - CLOSE) + 40 * Math.max(0, off - TOO_FAR);
                if (!best || cost < best.cost) best = { cost, reach, turn };
            }
            if (best?.cost === 0) break;
        }
        return best && [Math.round(best.reach * 100), best.turn];
    };
    return Object.fromEntries(
        Object.entries(STRUCK).map(([name, { sides, times, loop }]) => {
            const found = DWARF_STRIKES.map(() => sides.map(() => []));
            // the game takes the recorded moment closest to its own, and draws the blow a frame later
            const half = loop ? loop / times.length / 2 : 0;
            const around = loop ? [0, -half, half, half + 1 / 60] : [0];
            sides.forEach((side, s) =>
                turned(dragon, side, () => {
                    const hides = new Map();
                    const hideAt = (t) => {
                        const frame = Math.round((loop ? THREE.MathUtils.euclideanModulo(t, loop) : t) * 120);
                        if (!hides.has(frame)) {
                            pose(name, frame / 120);
                            hides.set(frame, surface(meshesIn(dragon.model)));
                        }
                        return hides.get(frame);
                    };
                    for (const t of times) {
                        const moments = around.map((off) => hideAt(t + off));
                        poses.forEach((tried, i) => {
                            const lands = landing(tried, moments);
                            if (!lands) throw new Error(`dwarf ${i} cannot land his strike from ${side} degrees, ${t} s into ${name}`);
                            found[i][s].push(lands);
                        });
                    }
                }),
            );
            return [name, found];
        }),
    );
}

/**
 * Where a bolt meets the dragon, in hundredths, by the dragon's clip and the side it comes from (see
 * strikes.js): the `height` over the dragon's middle it is aimed at, and how far from there it stops at
 * each moment. Of the heights it takes the one at which that changes least from moment to moment: a bolt
 * at the edge of a swaying head would now meet it and now miss.
 */
export function boltStops({ dragon, pose }) {
    const { from, heights, sides } = BOLT_LANES;
    const stopsFrom = (name, side) => {
        const hides = STRUCK[name].times.map((t) => {
            pose(name, t);
            return surface(meshesIn(dragon.model));
        });
        const tried = heights.map((height) => {
            const aim = new THREE.Vector3(0, height, 0);
            const lane = new THREE.Ray(from, aim.clone().sub(from).normalize());
            const found = hides.map((hide) => {
                const met = hide.boundsTree.raycastFirst(lane, THREE.DoubleSide);
                return met ? aim.clone().sub(met.point).dot(lane.direction) : -Infinity;
            });
            const jumps = found.map((stop, k) => Math.abs(stop - found.at(k - 1)));
            return { height, found, worst: found.includes(-Infinity) ? Infinity : Math.max(...jumps) };
        });
        const { height, found, worst } = tried.reduce((best, one) => (one.worst < best.worst ? one : best));
        if (worst === Infinity) throw new Error(`a bolt from ${side} degrees misses the dragon in ${name}`);
        return { height: Math.round(height * 100), stops: found.map((stop) => Math.round(stop * 100)) };
    };
    return Object.fromEntries(Object.keys(STRUCK).map((name) => [name, sides.map((side) => turned(dragon, side, () => stopsFrom(name, side)))]));
}
