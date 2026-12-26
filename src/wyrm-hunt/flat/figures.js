// The figures of the flat board: where they stand and move to, their poses, and which way they
// look. The methods are copied onto the board (see board2d.js).
import { glideTime, hexCentre, smooth, SQRT3 } from "../board/geometry.js";
import { lessMotion } from "../motion.js";
import { nearness } from "./camera.js";
import { glidePath } from "./path.js";

// all in seconds
const STEP_TIME = 0.6; // per hex a dwarf walks
export const FLIGHT_TIME = 1.2;
const WING_BEAT = 0.5;
const WALK_CYCLE = 0.6;
const LUNGE_TIME = 0.45;
export const HURT_TIME = 0.45;

const FLIGHT_HEIGHT = 1.7;

/** How each falls, and how long after the blow. */
const DRAGON_FALLS = { poses: [["fall0", 0.22], ["fall1", 0.22]], after: 0.6 };
const DWARF_FALLS = { poses: [["fall0", 0.2]], after: 0.3 };

/** A figure's state at the start of a game: nowhere, doing nothing. */
export function newState() {
    return { at: null, hex: null, move: null, act: null, lunge: null, hurtAt: -Infinity, cheerAt: 0, down: false };
}

/** The seconds a list of poses takes. */
export function lengthOf(poses) {
    return poses.reduce((sum, [, length]) => sum + length, 0);
}

/** The direction from one point of the ground to another, as an angle from straight towards the viewer. */
function angleTo(from, to) {
    return Math.atan2(to.x - from.x, to.z - from.z);
}

const distanceBetween = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

export const figureMethods = {
    /** The figures on the board, the farthest from the viewer first. */
    figures() {
        return [this.dragon, ...this.dwarves]
            .filter((figure) => figure.visible && figure.at)
            .sort((a, b) => nearness(this.shownAt(a)) - nearness(this.shownAt(b)));
    },

    /** Stands a figure on hex `pos` ([q, r]) at once; `down` lays it there. Null takes it off the board. */
    placeFigure(figure, pos, down) {
        figure.visible = !!pos;
        figure.hex = pos;
        figure.at = pos && { ...hexCentre(...pos), y: 0 };
        figure.move = null;
        figure.down = down;
    },

    /**
     * Sends a figure to hex `pos`. The dragon glides on its base and a dwarf walks, around the figures on
     * the `taken` hexes; a flight goes straight over them. Returns the seconds until it is there.
     */
    moveTo(figure, pos, { fly = false, taken = [] } = {}) {
        const { x, z } = hexCentre(...pos);
        const stops = fly ? [{ x, z }] : glidePath(figure.hex, pos, taken);
        const points = [{ x: figure.at.x, z: figure.at.z }, ...stops];
        figure.hex = pos;

        const distance = points.slice(1).reduce((sum, point, i) => sum + distanceBetween(points[i], point), 0);
        const walkTime = STEP_TIME * Math.max(1, distance / SQRT3);
        const length = fly ? FLIGHT_TIME : figure === this.dragon ? glideTime(distance) : walkTime;
        figure.move = { points, distance, fly, start: this.time, length, height: fly ? FLIGHT_HEIGHT : 0 };
        figure.act = null;
        return length;
    },

    /** Takes a figure one frame further along its way. */
    moveFigure(figure) {
        const { move, lunge, act } = figure;
        if (lunge && this.time > lunge.start + LUNGE_TIME) figure.lunge = null;
        if (act && this.time > act.start + lengthOf(act.poses)) figure.act = null;
        if (!move) return;

        const t = Math.min(1, (this.time - move.start) / move.length);
        const isDragon = figure === this.dragon;
        const progress = isDragon ? smooth(t) : t;
        const { x, z, angle } = pointAlong(move.points, progress * move.distance);
        const y = move.isLeaving ? move.height * progress : move.height * Math.sin(Math.PI * t);
        figure.at = { x, y, z };
        move.angle = angle;
        if (t < 1) return;

        figure.move = null;
        if (move.isLeaving) figure.visible = false;
        else if (move.fly) this.addEffect("dust", 0.6, { at: { ...figure.at } });
    },

    /** Has a figure fall dead of the blow that lands in `delay` seconds. */
    fell(figure, delay) {
        const { poses, after } = figure === this.dragon ? DRAGON_FALLS : DWARF_FALLS;
        this.later(delay + after, () => this.act(figure, poses));
        this.later(delay + after + lengthOf(poses), () => {
            figure.down = true;
            this.addEffect("dust", 0.7, { at: { ...figure.at } });
        });
    },

    /** Plays `poses` on a figure, turned `towards` a point, or else the way it already looks. */
    act(figure, poses, towards = null) {
        if (!figure.at || figure.down) return;
        const angle = towards ? angleTo(figure.at, towards) : this.angleOf(figure);
        figure.act = { poses, start: this.time, angle };
    },

    /** Throws a figure towards `to` and back; it is nearest `lands` seconds from now. */
    lunge(figure, to, lands) {
        if (figure.at && to) figure.lunge = { x: to.x - figure.at.x, z: to.z - figure.at.z, start: this.time + lands - LUNGE_TIME / 2 };
    },

    /** The dragon flies away over the far edge. */
    leave() {
        const { x, z } = this.dragon.at;
        const exit = { x: x * 2 + 3, z: z - 16 };
        this.dragon.act = null;
        this.dragon.move = { points: [{ x, z }, exit], distance: distanceBetween({ x, z }, exit), fly: true, start: this.time, length: 2.6, height: 5, isLeaving: true };
        this.dragon.label.hidden = true;
    },

    /** Where a figure shows now: where it stands, shifted by a lunge, a blow that shakes it (not for less motion), or a hop of joy. */
    shownAt(figure) {
        let { x, y, z } = figure.at;

        const lungeTime = figure.lunge ? (this.time - figure.lunge.start) / LUNGE_TIME : -1;
        if (lungeTime > 0) {
            const reach = 0.35 * Math.sin(Math.PI * Math.min(1, lungeTime));
            x += figure.lunge.x * reach;
            z += figure.lunge.z * reach;
        }

        const sinceHurt = (this.time - figure.hurtAt) / HURT_TIME;
        if (sinceHurt < 1 && !lessMotion()) x += 0.12 * Math.sin(sinceHurt * 6 * Math.PI) * (1 - sinceHurt);

        const sinceCheer = figure.cheerAt ? this.time - figure.cheerAt : -1;
        if (sinceCheer > 0 && !figure.down) y += 0.35 * Math.abs(Math.sin(sinceCheer * 6)) * Math.max(0, 1 - sinceCheer / 3);

        return { x, y, z };
    },

    /** The pose a figure shows now: the name of a row in its sheet. */
    poseOf(figure) {
        if (figure.down) return "fallen";
        const { move } = figure;
        if (move && move.fly) return this.cyclePose("fly", WING_BEAT, move.start);
        if (move && figure !== this.dragon) return this.cyclePose("walk", WALK_CYCLE, move.start);
        if (figure.act) {
            let t = this.time - figure.act.start;
            for (const [pose, length] of figure.act.poses) {
                if (t < length) return pose;
                t -= length;
            }
        }
        return figure === this.dragon && this.netted ? "netted" : "idle";
    },

    /** The pose of a movement that repeats: one of four, `name`0 to `name`3. */
    cyclePose(name, length, start) {
        return name + (Math.floor(((this.time - start) / length) * 4) % 4);
    },

    /** Where a figure looks, as an angle from straight towards the viewer: where it goes, what it does something to, or its nearest enemy. */
    angleOf(figure) {
        if (figure.move) return figure.move.angle ?? angleTo(figure.move.points[0], figure.move.points[1]);
        if (figure.act) return figure.act.angle;

        const enemies = (figure === this.dragon ? this.dwarves.filter((d) => d.visible && !d.down) : [this.dragon]).filter((enemy) => enemy.at);
        if (!enemies.length) return figure === this.dragon ? 0 : Math.PI;
        const nearest = enemies.reduce((a, b) => (distanceBetween(figure.at, b.at) < distanceBetween(figure.at, a.at) ? b : a));
        return angleTo(figure.at, nearest.at);
    },
};

/** The point `distance` along the line through `points`, and the direction it goes there. */
function pointAlong(points, distance) {
    let left = distance;
    for (let i = 1; i < points.length; i++) {
        const [from, to] = [points[i - 1], points[i]];
        const length = distanceBetween(from, to);
        const isLast = i === points.length - 1;
        if (left > length && !isLast) {
            left -= length;
            continue;
        }
        const share = length ? Math.min(1, left / length) : 1;
        return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share, angle: angleTo(from, to) };
    }
}
