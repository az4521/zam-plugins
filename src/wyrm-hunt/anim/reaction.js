// How a body gives way to a blow: a short push away from it that runs through hips, back, neck
// and head and springs back, posed on top of whatever clip plays. What the body is made of comes
// in a table (DRAGON_BODY, DWARF_BODY), so every figure can have one.
import * as THREE from "three";
import { setWorldQuaternion, turn } from "./rig.js";
import { AT_EASE } from "./stance.js";

/** How strongly the spring is damped: at 0.5 it swings back past rest by a sixth of the push, once. */
const DAMPING = 0.5;
const DECAY = (Math.PI * 2 * DAMPING) / Math.sqrt(1 - DAMPING * DAMPING);
/** When the push is at its height, as a share of the spring's time, and how high the bare formula gets then. */
const PEAK_AT = Math.acos(DAMPING) / (Math.PI * 2);
const PEAK = Math.exp(-DECAY * PEAK_AT) * Math.sin(Math.PI * 2 * PEAK_AT);
/** How long the lightest and the heaviest blow (size 0 and 1) take to spring back, in seconds. */
const SPRING_TIME = [0.32, 0.58];
/** At most this many blows show at once; another takes the place of the oldest. */
const MOST_BLOWS = 4;

/**
 * How far a body is pushed `t` seconds after a blow that takes `length` seconds to spring back:
 * 0 before the blow, 1 at the height of the push, once a little below 0, and 0 again from
 * `length` on.
 */
export function recoil(t, length) {
    const u = t / length;
    if (u <= 0 || u >= 1) return 0;
    return (Math.exp(-DECAY * u) * Math.sin(Math.PI * 2 * u)) / PEAK;
}

/** How long a blow of `size` (0..1) takes to spring back, in seconds. */
export const recoilTime = (size) => SPRING_TIME[0] + (SPRING_TIME[1] - SPRING_TIME[0]) * size;

/**
 * The blows that make the dragon reel:
 *
 *   size    how heavy it is, 0..1: more with every wound a weapon or a bolt deals
 *   height  where it lands, 0 at the hips .. 1 at the head
 *   late    how many seconds it takes to come through the closed wings
 *   time    how long the body takes to spring back, if not as long as a blow of its size does
 *   spin    how much it also turns the body aside, to the dragon's left (negative: right), 0..1
 *   guard   how much of it the closed wings catch, 0..1
 *
 * An axe drives the whole body back and turns it. A bolt is over at once: it snaps the head up and to
 * the other side, and hardly moves the body. A blow on the guard jolts the wings, and pushes the body behind them less than an
 * open one. A bite that meets a guard jars the dragon through its teeth.
 */
export const DRAGON_BLOWS = {
    weapon: (wounds) => ({ size: Math.min(1, 0.8 + 0.1 * wounds), height: 0.6, spin: -0.4 }),
    bolt: (wounds) => ({ size: Math.min(1, 0.7 + 0.15 * wounds), height: 1, time: 0.28, spin: 0.6 }),
    guarded: { size: 0.55, height: 0, late: 0.03, time: 0.34, guard: 1 },
    parried: { size: 0.3, height: 0.3 },
};

/** The dragon's neck from the shoulders up, and its head. */
export const DRAGON_NECK = ["Spine005", "Spine006", "Spine007", "Spine008", "Spine009", "SkullControl"];

/**
 * The dragon's body, for Reaction:
 *
 *   shift   the bone that carries the whole body, and how far a blow slides it over the feet
 *   chain   the parts from the hips to the head. Together the bones of a part lean `lean` radians
 *           away from a blow and twist `twist` radians to the side it drives them to; `lag` is how
 *           many seconds a part trails the blow. The head turns by what its parts add up to:
 *           at most 34.8 degrees with a spin, within the limit of 35
 *   limbs   what stands on the ground: the end of each limb stays where the clip puts it. One
 *           with a `ground` stands only while it is that close to the ground; lifted above it, it
 *           goes with the body. `skin` is the bone that spreads a wing's skin from its elbow
 *           to the flank: it keeps its direction too, so the skin does not fold through itself
 *
 * `low` and `high` say how much of a blow to the hips and of one to the head a part takes, and
 * `guard` how much of what the closed wings catch. The wings swing back about the shoulders, and their
 * fingers, which hang down in front, are knocked in a moment later.
 */
export const DRAGON_BODY = {
    shift: { bone: "Root", reach: 0.14, low: 1, high: 0.4 },
    chain: [
        { bones: ["Spine002", "Spine003", "Spine004"], lean: 0.29, twist: 0.14, lag: 0, low: 0.7, high: 0.8 },
        { bones: DRAGON_NECK.slice(0, -1), lean: 0.16, twist: 0.1, lag: 0.02, low: 0.3, high: 1 },
        { bones: DRAGON_NECK.slice(-1), lean: 0.05, twist: 0.06, lag: 0.045, low: 0.25, high: 1 },
        ...["L", "R"].flatMap((side) => [
            { bones: ["Arm" + side], lean: 0.24, twist: 0, lag: 0, guard: 1 },
            ...[1, 2, 3, 4].map((finger) => ({ bones: [`Finger${finger}${side}001`], lean: -0.4, twist: 0, lag: 0.03, guard: 1 })),
        ]),
    ],
    limbs: [
        { bones: ["ThighL", "ShinL", "FootL"] },
        { bones: ["ThighR", "ShinR", "FootR"] },
        // the wings' wrists are its front feet
        ...["L", "R"].map((side) => ({
            bones: ["Arm" + side, "Forearm" + side, "Claw" + side],
            ground: 0.2,
            skin: "Elbow" + side + "001",
        })),
    ],
};

/**
 * The blows that make a dwarf reel (see DRAGON_BLOWS), and the jars that go through him as he comes down
 * on his feet. `drop` is how far he sinks into his knees, in metres.
 */
export const DWARF_BLOWS = {
    /** The dragon's jaws close on him. */
    bitten: (wounds) => ({ size: Math.min(1, 0.5 + 0.15 * wounds), height: 0.9, spin: 0.3 }),
    /** A blow that throws him off his feet. */
    thrown: (wounds) => ({ size: Math.min(1, 0.65 + 0.15 * wounds), height: 0.5, spin: -0.3 }),
    /** The jaws meet the shield or the weapon he holds against them. */
    guarded: { size: 0.5, height: 0, guard: 1, drop: 0.015 },
    /** His weapon bounces off the dragon's wings. */
    repelled: { size: 0.8, height: 0.5, guard: 1, spin: -0.4 },
    /** His crossbow kicks as he looses the bolt. */
    loosed: { size: 0.35, height: 0.7, time: 0.3 },
    /** He lands after he was thrown, or after a hop, or stops after a run: his feet stand, and his body bows over them. */
    lands: { size: 0.6, height: 0.6, drop: 0.02, time: 0.45 },
    hops: { size: 0.55, height: 0.6, drop: 0.02, time: 0.4 },
    stops: { size: 0.65, height: 0.6, drop: 0.018, time: 0.45 },
};

/**
 * A dwarf's body, for Reaction (see DRAGON_BODY). `carry` is the share a part has in how he leans and
 * twists of his own accord (see stance.js): he bends in the back, and his head stays rather upright.
 * Thrown back, his arms trail behind his chest; on a guard they give way with it. The Archer has both
 * hands on his crossbow, so arms swing about one line only, forward and back (`side` 0). His knees
 * point forward.
 */
export const DWARF_BODY = {
    shift: { bone: "hips", reach: 0.05, low: 1, high: 0.5 },
    chain: [
        { bones: ["spine", "chest"], lean: 0.32, twist: 0.2, lag: 0, low: 0.6, high: 1, carry: 1 },
        { bones: ["head"], lean: 0.1, twist: 0.12, lag: 0.035, low: 0.3, high: 1, carry: -0.5 },
        ...["l", "r"].flatMap((side) => [
            { bones: ["upperarm" + side], lean: -0.3, twist: 0, side: 0, lag: 0.02, low: 0, high: 1 },
            { bones: ["upperarm" + side], lean: 0.42, twist: 0, side: 0, lag: 0, guard: 1 },
        ]),
    ],
    limbs: ["l", "r"].map((side) => ({ bones: ["upperleg" + side, "lowerleg" + side, "foot" + side], points: new THREE.Vector3(0, 0, 1) })),
};
/** How far his hips go back for each radian he leans forward, in metres: his weight stays over his feet. */
const COUNTERS = 0.06;

/** How much of its length a standing limb stretches to at most: a leg pulled straight would snap. */
const STRETCH = 0.995;
/** Over how much height a lifted limb is let go. */
const LETS_GO = 0.25;

const push = new THREE.Vector3();
const axis = new THREE.Vector3();
const facing = new THREE.Quaternion();
const root = new THREE.Vector3();
const joint = new THREE.Vector3();
const tip = new THREE.Vector3();
const goal = new THREE.Vector3();
const toRoot = new THREE.Vector3();
const toTip = new THREE.Vector3();
const hand = new THREE.Quaternion();

/** The blows a figure is reeling from, and the pose they give its body on top of its clip. */
export class Reaction {
    /** `model` stands on the ground, facing +Z; `bones` maps names to its bones; `body` is a table like DRAGON_BODY. */
    constructor(model, bones, body) {
        this.model = model;
        this.shift = { ...body.shift, bone: bones[body.shift.bone] };
        this.chain = body.chain.map((part) => ({ ...part, bones: part.bones.map((name) => bones[name]) }));
        this.limbs = body.limbs.map((limb) => {
            const [upper, lower, end] = limb.bones.map((name) => bones[name]);
            const keeps = [end, bones[limb.skin]].filter(Boolean).map((bone) => ({ bone, q: new THREE.Quaternion() }));
            return { upper, lower, end, keeps, ground: limb.ground ?? Infinity, at: new THREE.Vector3(), bent: new THREE.Vector3(), holds: 1, points: limb.points };
        });
        this.lag = Math.max(...body.chain.map((part) => part.lag));
        this.blows = [];
        // the bones it turns, with how the clip left them
        this.turned = [...this.chain.flatMap((part) => part.bones), ...this.limbs.flatMap((limb) => [limb.upper, limb.lower, ...limb.keeps.map(({ bone }) => bone)])].map((bone) => ({ bone, was: new THREE.Quaternion() }));
        this.stood = new THREE.Vector3();
        this.isPosed = false;
    }

    /**
     * A blow from the point `from` (in the world) lands at `time`, as one of DRAGON_BLOWS or DWARF_BLOWS describes it.
     */
    hit(time, from, { size, height, time: length = recoilTime(size), spin = 0, guard = 0, drop = 0 }) {
        this.model.updateWorldMatrix(true, false);
        const away = this.model.getWorldPosition(new THREE.Vector3()).sub(from).setY(0);
        away.applyQuaternion(this.model.getWorldQuaternion(facing).invert()).normalize();
        this.blows.push({ time, length, x: away.x * size, y: spin * size, z: away.z * size, height, guard, drop });
        if (this.blows.length > MOST_BLOWS) this.blows.shift();
    }

    /** Whether the body is still springing back at `time`. */
    isActive(time) {
        return this.blows.some((blow) => time - blow.time < blow.length + this.lag);
    }

    /** Forgets every blow. */
    clear() {
        this.release();
        this.blows.length = 0;
    }

    /** How far the blows push a part of the body (a shift or a part of the chain) at `time`, in the model's frame and at most 1 long; its height is how far they spin it to its left. */
    pushOn({ low = 0, high = 0, guard = 0, lag = 0 }, time) {
        push.set(0, 0, 0);
        for (const blow of this.blows) {
            const share = (low + (high - low) * blow.height + guard * blow.guard) * recoil(time - lag - blow.time, blow.length);
            push.x += share * blow.x;
            push.y += share * blow.y;
            push.z += share * blow.z;
        }
        return push.clampLength(0, 1);
    }

    /** Puts the bones back as the clip left them. Call it before the clip poses them again: a mixer writes only what has changed in the clip. */
    release() {
        if (!this.isPosed) return;
        this.isPosed = false;
        for (const { bone, was } of this.turned) bone.quaternion.copy(was);
        this.shift.bone.position.copy(this.stood);
    }

    /** How far the blows push the body down at `time`, in metres. */
    dropAt(time) {
        return this.blows.reduce((sum, blow) => sum + blow.drop * recoil(time - blow.time, blow.length), 0);
    }

    /**
     * Poses the blows at `time` on top of the clip, and how the body carries itself: `dip` metres lower
     * in its knees, leaning `lean` radians forward and twisted `twist` radians to its left. Call it
     * after the clip has posed the bones, with the last pose released.
     */
    pose(time, { dip, lean, twist } = AT_EASE) {
        if (this.blows.length && !this.isActive(time)) this.blows.length = 0;
        if (!this.blows.length && !dip && !lean && !twist) return;
        this.isPosed = true;
        for (const { bone, was } of this.turned) was.copy(bone.quaternion);
        this.stood.copy(this.shift.bone.position);
        this.model.getWorldQuaternion(facing);
        const groundLevel = this.model.getWorldPosition(root).y;
        for (const limb of this.limbs) {
            limb.end.getWorldPosition(limb.at);
            limb.holds = 1 - THREE.MathUtils.smoothstep(limb.at.y - groundLevel, limb.ground, limb.ground + LETS_GO);
            limb.upper.getWorldPosition(root);
            limb.bent.subVectors(limb.lower.getWorldPosition(joint), root).projectOnPlane(axis.subVectors(limb.at, root).normalize());
            for (const { bone, q } of limb.keeps) bone.getWorldQuaternion(q);
        }

        const { bone: carrier, reach } = this.shift;
        moveBone(carrier, this.pushOn(this.shift, time).setY(0).multiplyScalar(reach).add(root.set(0, -dip - this.dropAt(time), -COUNTERS * lean)).applyQuaternion(facing));
        // the legs hold the body back, and down, where it would pull them off their feet
        for (const { upper, lower, end, at, ground } of this.limbs) {
            if (ground < Infinity) continue;
            upper.getWorldPosition(root);
            lower.getWorldPosition(joint);
            const length = STRETCH * (root.distanceTo(joint) + joint.distanceTo(end.getWorldPosition(tip)));
            const over = push.subVectors(at, root).length() - length;
            if (over > 0) moveBone(carrier, push.setLength(over));
        }
        for (const part of this.chain) {
            this.pushOn(part, time);
            // it leans over the way it is pushed, and turns its front to that side
            const { side = 1, carry = 0 } = part;
            axis.set(part.lean * push.z + carry * lean, part.twist * (push.x + push.y) + carry * twist, -part.lean * side * push.x).applyQuaternion(facing);
            const angle = axis.length() / part.bones.length;
            if (!angle) continue;
            axis.normalize();
            for (const bone of part.bones) turn(bone, axis, angle);
        }
        for (const limb of this.limbs) holdLimb(limb);
    }
}

/** Moves `bone` and all it carries by `offset` (in the world). */
function moveBone(bone, offset) {
    bone.getWorldPosition(goal).add(offset);
    bone.position.copy(bone.parent.worldToLocal(goal));
}

/**
 * Brings the end of a limb back to where the clip had it (`at`, and what it `keeps` turned as it
 * was), as far as it `holds` (0..1), by bending its middle joint and swinging the whole limb, the
 * joint still pointing the way it was `bent`; what it has to bend more goes the way the joint `points`
 * (in the model's frame `facing`), if that is given. A limb whose end is there already does not move.
 */
function holdLimb({ upper, lower, end, keeps, at, bent, holds, points }) {
    if (!holds) return;
    upper.getWorldPosition(root);
    lower.getWorldPosition(joint);
    goal.copy(end.getWorldPosition(tip)).lerp(at, holds);

    toRoot.subVectors(root, joint);
    toTip.subVectors(tip, joint);
    const [a, b] = [toRoot.length(), toTip.length()];
    const reach = THREE.MathUtils.clamp(goal.distanceTo(root), Math.abs(a - b), a + b);
    if (points) {
        // where the joint goes: `along` the way to the end, and `out` from it. A limb may stand straight, with
        // no way that it bends yet, so both bones only swing over: that turns none of them about itself
        const along = (a * a + reach * reach - b * b) / (2 * reach);
        const out = Math.sqrt(Math.max(0, a * a - along * along));
        axis.subVectors(goal, root).normalize();
        const more = Math.max(0, out - bent.length());
        toTip.copy(bent).addScaledVector(push.copy(points).applyQuaternion(facing), more).projectOnPlane(axis).setLength(out);
        push.copy(root).addScaledVector(axis, along).add(toTip);
        swing(upper, joint, push);
        swing(lower, end.getWorldPosition(tip), goal);
    } else {
        const bend = Math.acos(THREE.MathUtils.clamp((a * a + b * b - reach * reach) / (2 * a * b), -1, 1));
        turn(lower, axis.crossVectors(toRoot, toTip).normalize(), bend - toRoot.angleTo(toTip));

        toTip.subVectors(end.getWorldPosition(tip), root).normalize();
        goal.sub(root).normalize();
        turn(upper, axis.crossVectors(toTip, goal).normalize(), toTip.angleTo(goal));
        // the way to the end is now the hinge about which the joint swings back
        toRoot.subVectors(lower.getWorldPosition(joint), root).projectOnPlane(goal);
        toTip.copy(bent).projectOnPlane(goal);
        const side = Math.sign(axis.crossVectors(toRoot, toTip).dot(goal));
        turn(upper, goal, side * toRoot.angleTo(toTip) * holds);
    }
    for (const { bone, q } of keeps) setWorldQuaternion(bone, bone.getWorldQuaternion(hand).slerp(q, holds));
}

/** Turns `bone` the shortest way so that the point `from` on what it carries comes to lie towards `to`. */
function swing(bone, from, to) {
    bone.getWorldPosition(root);
    toRoot.subVectors(from, root);
    toTip.subVectors(to, root);
    turn(bone, axis.crossVectors(toRoot, toTip).normalize(), toRoot.angleTo(toTip));
}
