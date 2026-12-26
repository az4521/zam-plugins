// The dragon's rig as an animator sees it: named bone chains and the moves that act on them.
//
// A clip's pose function (see dragon-clips.js) calls these moves once per frame, starting
// from the rest pose. Angles are radians. Axes are in the dragon model's frame: +X is the
// dragon's left, +Y up, +Z forward. The model must stand at the world origin, unrotated,
// while it is posed (bake.js does this), so world space and model space are the same.
import * as THREE from "three";

export const X = new THREE.Vector3(1, 0, 0);
export const Y = new THREE.Vector3(0, 1, 0);
export const Z = new THREE.Vector3(0, 0, 1);

const parentWorld = new THREE.Quaternion();
const world = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const d = new THREE.Vector3();

/** Turns `bone` by `angle` about `axis` (model frame), carrying its children along. */
export function turn(bone, axis, angle) {
    if (!angle) return;
    spin.setFromAxisAngle(axis, angle);
    turnBy(bone, spin);
}
/** Applies world-space rotation `q` to `bone`. */
function turnBy(bone, q) {
    bone.parent.getWorldQuaternion(parentWorld);
    bone.getWorldQuaternion(world);
    bone.quaternion.copy(parentWorld.invert().multiply(q).multiply(world));
    bone.updateMatrixWorld(true);
}
/** Turns `bone` so the direction from it to point `from` now points at `to` (shortest arc), scaled by `weight`. */
function aim(bone, from, to, weight = 1) {
    bone.getWorldPosition(a);
    b.subVectors(from, a).normalize();
    c.subVectors(to, a).normalize();
    spin.setFromUnitVectors(b, c);
    if (weight !== 1) spin.slerp(new THREE.Quaternion(), 1 - weight);
    turnBy(bone, spin);
}
/** Sets a bone's world rotation. */
export function setWorldQuaternion(bone, q) {
    bone.parent.getWorldQuaternion(parentWorld);
    bone.quaternion.copy(parentWorld.invert().multiply(q));
    bone.updateMatrixWorld(true);
}
const pos = (bone, out = new THREE.Vector3()) => bone.getWorldPosition(out);

/** `count` points along the cubic Bézier curve from p0 to p3 with control points p1 and p2, without p0. */
function bezier(p0, p1, p2, p3, count) {
    const out = [];
    for (let k = 1; k <= count; k++) {
        const t = k / count;
        const u = 1 - t;
        out.push(
            new THREE.Vector3()
                .addScaledVector(p0, u * u * u)
                .addScaledVector(p1, 3 * u * u * t)
                .addScaledVector(p2, 3 * u * t * t)
                .addScaledVector(p3, t * t * t),
        );
    }
    return out;
}

/**
 * A damped spring towards a moving goal, for follow-through: a tail or wing tip that lags
 * behind the body and overshoots a little when it stops. `stiffness` is its natural
 * frequency (per second); `damping` 1 settles without overshoot, less overshoots.
 */
export class Spring {
    constructor(stiffness = 8, damping = 0.5) {
        this.k = stiffness;
        this.z = damping;
        this.x = null;
        this.v = 0;
    }
    step(goal, dt) {
        if (this.x === null) this.x = goal;
        const w = this.k;
        this.v += (w * w * (goal - this.x) - 2 * this.z * w * this.v) * dt;
        this.x += this.v * dt;
        return this.x;
    }
}

const TAIL = ["Tail001", "Tail002", "Tail003", "Tail004", "Tail005", "Tail006", "Tail007"];
const NECK = ["Spine005", "Spine006", "Spine007", "Spine008", "Spine009", "SkullControl"];
const BACK = ["Spine002", "Spine003", "Spine004"];
const FINGERS = ["Finger1", "Finger2", "Finger3", "Finger4"];
/** The steepest a folded hand lies along its forearm (rise over run): about as in the stance. */
const FOLD_STEEPEST = 0.8;

/**
 * Posing controls for one dragon model. `reset` returns it to the rest pose; the moves pose
 * it from there; `settle` plants the feet and runs the springs at the end of each frame.
 */
export class DragonRig {
    constructor(dragon) {
        this.root = dragon.root;
        this.B = dragon.bones;
        // the hind legs are reverse-bent: their middle joint (the hock) points back and down
        this.hock = new THREE.Vector3(0, -0.2, -1);
        this.bones = Object.values(dragon.bones);
        this.rest = this.bones.map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
        this.root.updateMatrixWorld(true);
        // every bone's rest rotation and position in the Root bone's frame: the reference that
        // chains and limbs are posed from, so a pose never depends on how a bone was turned
        // earlier in the frame (which can flip a bone's twist when it turns far)
        const rootQ = this.B.Root.getWorldQuaternion(new THREE.Quaternion()).invert();
        const rootP = pos(this.B.Root);
        this.restInRoot = new Map(
            this.bones.map((bone) => [bone, { q: rootQ.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())), p: pos(bone).sub(rootP).applyQuaternion(rootQ) }]),
        );
        // how a hand folds back along the wing: as in the rest pose
        this.tuckedHand = { L: this.B.ClawL.quaternion.clone(), R: this.B.ClawR.quaternion.clone() };
        this.limbs = {};
        for (const s of ["L", "R"]) {
            this.limbs["wing" + s] = limb(this.B["Arm" + s], this.B["Forearm" + s], this.B["Claw" + s]);
            this.limbs["leg" + s] = limb(this.B["Thigh" + s], this.B["Shin" + s], this.B["Foot" + s]);
        }
        this.feet = ["L", "R"].map((s) => ({
            side: s,
            thigh: this.B["Thigh" + s],
            shin: this.B["Shin" + s],
            foot: this.B["Foot" + s],
            at: pos(this.B["Foot" + s]),
            q: this.B["Foot" + s].getWorldQuaternion(new THREE.Quaternion()),
            // set by a pose for the frame: where the foot is, relative to its planted spot
            offset: new THREE.Vector3(),
            // and how far its toes point down
            droop: 0,
        }));
        // the body's centre line (x)
        this.mid = pos(this.B.Spine001).x;
        // the head's rotation when it looks straight ahead, level: as in the rest pose
        this.headLevel = this.B.SkullControl.getWorldQuaternion(new THREE.Quaternion());
        this.springs = new Map();
        this.dt = 1 / 30;
        // set by a pose for the frame: 1 keeps the hind feet on their planted spots, 0 lets
        // them hang free (in the air), and values between blend while taking off or landing
        this.plant = 1;
    }

    reset() {
        for (const r of this.rest) {
            r.bone.quaternion.copy(r.q);
            r.bone.position.copy(r.p);
        }
        this.root.updateMatrixWorld(true);
        this.plant = 1;
        this.toppled = null;
        for (const f of this.feet) {
            f.offset.set(0, 0, 0);
            f.droop = 0;
        }
    }

    /**
     * Tips the whole posed dragon over onto its left side by `angle`, about a line along the
     * ground at `x` (to its left), and slides it `slide` along x, so it comes to lie on its
     * own hex. The frame's pose is built upright; settle turns it over at the end, after the
     * feet are placed.
     */
    fallOver(angle, x, slide = 0) {
        this.toppled = { angle, pivot: new THREE.Vector3(x, 0, 0), slide };
    }

    /** A spring kept from frame to frame under `key`, stepped towards `goal`. */
    spring(key, goal, stiffness, damping) {
        if (!this.springs.has(key)) this.springs.set(key, new Spring(stiffness, damping));
        return this.springs.get(key).step(goal, this.dt);
    }

    /**
     * Moves the whole body over its planted feet: `forward`, `lift` and `side` shift it (model
     * units), `pitch` rears it up (positive) about the hips, `yaw` turns it left, `roll` leans it
     * to its left. The feet stay where they are (see settle).
     */
    body({ forward = 0, lift = 0, side = 0, pitch = 0, yaw = 0, roll = 0 } = {}) {
        const R = this.B.Root;
        const hips = pos(this.B.Spine001);
        turn(R, X, -pitch);
        turn(R, Y, yaw);
        turn(R, Z, -roll);
        // turn about the hips: put them back where they were, then shift
        const moved = pos(this.B.Spine001);
        const shift = hips.sub(moved).add(d.set(side, lift, forward));
        const local = R.parent.worldToLocal(pos(R).add(shift));
        R.position.copy(local);
        R.updateMatrixWorld(true);
    }

    /** Bends `names` by `angle` about `axis` in total, shared out by `weights` (equal by default). */
    bend(names, axis, angle, weights) {
        if (!angle) return;
        const w = weights || names.map(() => 1);
        const sum = w.reduce((s, x) => s + x, 0);
        names.forEach((n, i) => turn(this.B[n], axis, (angle * w[i]) / sum));
    }

    /** Bends the back: `pitch` arches it up at the shoulders, `yaw` turns the chest left, `roll` twists it. */
    back({ pitch = 0, yaw = 0, roll = 0 } = {}) {
        this.bend(BACK, X, -pitch);
        this.bend(BACK, Y, yaw);
        this.bend(BACK, Z, -roll);
    }

    /**
     * Lays the neck in a smooth curve from its base, at the shoulders, to where the head's
     * pivot should be: `skull`, measured from the base (model frame). The neck leaves the
     * chest rising by `rise` and arrives at the head moving forward, so a head held lower
     * than the top of the neck makes an S like a goose's. `dive` (radians) makes it arrive
     * from above, heading that far down, for a head bowed under an arched neck. The neck has a
     * fixed length: the head ends where it runs out along the curve. `weight` blends from the
     * current pose (0) to the laid neck (1).
     */
    neckTo(skull, { rise = 0.3, arrive = 0.25, dive = 0 } = {}, weight = 1) {
        const base = pos(this.B[NECK[0]]);
        const end = base.clone().add(skull);
        // the head arrives heading forward, turned towards the side it has moved to
        const towards = new THREE.Vector3(skull.x, 0, 0.35).normalize();
        const c1 = base.clone().add(new THREE.Vector3(0, rise, 0)).addScaledVector(towards, rise * 0.1);
        const c2 = end.clone().addScaledVector(towards, -arrive * Math.cos(dive)).add(new THREE.Vector3(0, arrive * Math.sin(dive), 0));
        this.layChain(NECK.slice(0, -1), bezier(base, c1, c2, end, 12), weight);
    }

    /**
     * Turns the head to look along a direction in model space: `yaw` left, `pitch` up (both 0:
     * straight ahead and level), `roll` tilted to its left. The head keeps that direction
     * while the neck and body move beneath it, as an animal's does. `weight` blends from the
     * current pose (0).
     */
    head({ pitch = 0, yaw = 0, roll = 0 } = {}, weight = 1) {
        if (weight <= 0) return;
        const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, -roll, "YXZ"));
        const goal = look.multiply(this.headLevel);
        const skull = this.B.SkullControl;
        if (weight < 1) goal.slerp(skull.getWorldQuaternion(new THREE.Quaternion()), 1 - weight);
        setWorldQuaternion(skull, goal);
    }

    /**
     * Reaches the mouth (the tip of the lower jaw) towards `target` by bending the neck. Each
     * joint takes a share, so the neck curves instead of kinking, and the head keeps the
     * direction it looks in (see head). `weight` blends from the current pose (0) to the full
     * reach (1).
     */
    reach(target, weight = 1) {
        if (weight <= 0) return;
        const skull = this.B.SkullControl;
        const look = skull.getWorldQuaternion(new THREE.Quaternion());
        // with the head's direction kept, the mouth reaches the target when the skull reaches this
        const goal = target.clone().sub(this.mouth().sub(pos(skull)));
        goal.lerp(pos(skull), 1 - weight);
        const chain = NECK.slice(0, -1);
        const share = [0.25, 0.3, 0.35, 0.4, 0.45];
        for (let it = 0; it < 12; it++) {
            for (let i = chain.length - 1; i >= 0; i--) aim(this.B[chain[i]], pos(skull), goal, share[i]);
            if (pos(skull).distanceTo(goal) < 0.005) break;
        }
        setWorldQuaternion(skull, look);
    }

    /**
     * Rolls the head and upper neck by `angle` (positive: to its left) about the line from the
     * middle of the neck to the mouth, as an alligator twists what it has bitten: the mouth
     * stays about where it is.
     */
    twistHead(angle) {
        if (!angle) return;
        const axis = this.mouth().sub(pos(this.B.Spine007)).normalize();
        this.bend(["Spine008", "Spine009", "SkullControl"], axis, -angle, [1, 1.5, 2]);
    }

    /** Where the mouth is now. */
    mouth(out = new THREE.Vector3()) {
        return pos(this.B.Jaw002, out);
    }

    /** Opens the jaw by `angle`. */
    jaw(angle) {
        turn(this.B.Jaw001, this.side(this.B.Jaw001, this.B.Jaw002), angle);
    }

    /** The horizontal axis across a bone's direction, so turning about it pitches that bone down. */
    side(bone, child) {
        const along = pos(child, new THREE.Vector3()).sub(pos(bone, new THREE.Vector3()));
        return new THREE.Vector3().crossVectors(along, Y).normalize();
    }

    /**
     * Poses one wing (`side` "L" or "R"): `raise` lifts it, `sweep` swings it forward, `twist`
     * turns its leading edge down, `fold` closes the hand towards the arm, and `spread` fans the
     * fingers apart (negative closes them).
     */
    wing(side, { raise = 0, sweep = 0, twist = 0, fold = 0, spread = 0 } = {}) {
        const s = side === "L" ? 1 : -1;
        const arm = this.B["Arm" + side];
        const forearm = this.B["Forearm" + side];
        turn(arm, Z, s * raise);
        turn(arm, Y, -s * sweep);
        if (twist) turn(arm, pos(forearm, new THREE.Vector3()).sub(pos(arm, new THREE.Vector3())).normalize(), s * twist);
        // fold and spread turn in the wing's own plane, about its normal
        const normal = this.wingNormal(side);
        turn(forearm, normal, s * fold);
        FINGERS.forEach((f, i) => turn(this.B[f + side + "001"], normal, s * spread * (i - 1.5) * 0.5));
    }

    /**
     * The wyvern stance: the folded wing becomes a front leg. The wrist claw is planted at
     * `at` (model frame) with the elbow bent high like a bat's, and the fingers fold back over
     * the flank, so the membrane lies along the body like a cloak. `weight` blends from the
     * current wing pose (0, e.g. spread for flight) to the full stance (1). `elbow` points the
     * elbow another way than the stance does.
     */
    wingFoot(side, at, weight = 1, elbow = this.foldedElbow(side)) {
        this.placeWing(side, at, { fingers: (i) => this.foldedFinger(side, i), edge: this.foldedEdge(side), elbow, weight });
    }

    /**
     * Where finger i of a folded wing points: back along the forearm from the wrist towards
     * the elbow, as a bat folds its hand, and fanned out backwards and down over the flank so
     * the skin hangs low like a cloak. The fingers keep the order they have in the open wing:
     * the fourth lies next to the forearm, the first (the wing's leading edge) fans out
     * furthest. Folded in that order, the skin between two fingers lies between them and
     * never crosses another finger's. Over a steep forearm (a wrist under its shoulder) they
     * stay down along the flank, so the wing's tips never stand up over the back. Call it once
     * the arm is placed (placeWing does).
     */
    foldedFinger(side, i, spread = 1) {
        const s = side === "L" ? 1 : -1;
        const along = pos(this.B["Forearm" + side]).sub(pos(this.B["Claw" + side]));
        along.y = Math.min(along.y, FOLD_STEEPEST * Math.hypot(along.x, along.z));
        along.normalize();
        // backwards and down, square to the forearm, without flaring out to the side
        const back = new THREE.Vector3(0, -1, -0.8).normalize();
        back.addScaledVector(along, -back.dot(along)).setX(0).normalize();
        const fan = (0.2 + 0.12 * (3 - i)) * spread;
        // the fan lies along the flank, each finger a little further out than the one inside it
        return along.multiplyScalar(Math.cos(fan)).addScaledVector(back, Math.sin(fan)).setX(s * (0.15 + 0.03 * (3 - i))).normalize();
    }

    /** Where a folded wing's inner edge runs to in the stance: down the flank behind the shoulder, so the skin from the arm to the body lies flat along the side. */
    foldedEdge(side) {
        const s = side === "L" ? 1 : -1;
        return new THREE.Vector3(this.mid + s * 0.24, 0.62, -0.45);
    }

    /** Which way a folded wing's elbow points in the stance: up and back over the shoulder, so the forearm slants like a front leg. */
    foldedElbow(side) {
        const s = side === "L" ? 1 : -1;
        return new THREE.Vector3(s * 0.2, 0.8, -0.55);
    }

    /**
     * Places a wing by its wrist: the arm bends (two-joint IK) so the wrist claw reaches `at`
     * with the elbow pointing towards `elbow` (a direction), finger i points along
     * `fingers(i)`, and the membrane's inner edge runs from the elbow towards point `edge`,
     * which keeps it on its own side of the body. `weight` blends from the current pose (0)
     * to the placed one (1); on the way the wrist swings `arc` out to its own side, so the arms
     * never cross over the back. `fingerWeight` does the same for the fingers, so they can
     * fold or unfold before the arm moves. The hand stands flat with its toes forward, as on the
     * ground (`tucked` 0), or folds back along the wing (1).
     */
    placeWing(side, at, { fingers, edge, elbow = this.foldedElbow(side), weight = 1, fingerWeight = weight, tucked = 0, arc = 0.4 }) {
        if (weight <= 0 && fingerWeight <= 0) return;
        const s = side === "L" ? 1 : -1;
        const arm = this.B["Arm" + side];
        const forearm = this.B["Forearm" + side];
        const wrist = this.B["Claw" + side];
        if (weight > 0) {
            const hand = wrist.getWorldQuaternion(new THREE.Quaternion());
            const goal = pos(wrist).lerp(at, weight);
            goal.x += s * arc * 4 * weight * (1 - weight);
            const bend = pos(forearm).sub(pos(arm)).normalize().lerp(elbow.clone().normalize(), weight);
            solveLimb(this.limbs["wing" + side], goal, bend);
            // a flat hand's bone has no rotation of its own (see models/sculpt.mjs)
            const placed = new THREE.Quaternion().slerp(forearm.getWorldQuaternion(new THREE.Quaternion()).multiply(this.tuckedHand[side]), tucked);
            setWorldQuaternion(wrist, hand.slerp(placed, weight));
        }
        const base = pos(wrist);
        FINGERS.forEach((f, i) => {
            const root = this.B[f + side + "001"];
            const mid = this.B[f + side + "002"];
            const tip = this.B[f + side + "003"];
            const dir = fingers(i).normalize();
            aim(root, pos(mid), base.clone().add(dir), fingerWeight);
            aim(mid, pos(tip), pos(mid).add(dir), fingerWeight);
        });
        aim(this.B["Elbow" + side + "001"], pos(this.B["Elbow" + side + "002"]), edge, weight);
    }

    /** The wing's plane normal: across the arm and the hand, pointing the same way for both wings after mirroring. */
    wingNormal(side) {
        const s = side === "L" ? 1 : -1;
        const armDir = pos(this.B["Forearm" + side], new THREE.Vector3()).sub(pos(this.B["Arm" + side], new THREE.Vector3()));
        const handDir = pos(this.B["Finger1" + side + "002"], new THREE.Vector3()).sub(pos(this.B["Forearm" + side], new THREE.Vector3()));
        return new THREE.Vector3().crossVectors(armDir, handDir).normalize().multiplyScalar(s);
    }

    /**
     * Swings the tail: `sway` curls it left, `lift` raises it, `wave` sends a travelling S down
     * it (phase in radians, amplitude `waveSize`). The tip bends most.
     */
    tail({ sway = 0, lift = 0, wave = 0, waveSize = 0 } = {}) {
        const w = [0.6, 0.8, 1, 1.1, 1.2, 1.3, 1.4];
        // lift first and mostly at the root, so a lowered tail droops from the hips
        this.bend(TAIL, X, lift, [3, 2, 1, 0.5, 0.3, 0.2, 0.1]);
        this.bend(TAIL, Y, sway, w);
        if (waveSize) TAIL.forEach((n, i) => turn(this.B[n], Y, Math.sin(wave - i * 0.7) * waveSize * w[i] * 0.25));
    }

    /**
     * Lays the tail along a path: it starts at the tail's root and runs through `points`
     * (model frame), and each tail joint turns so the next one lands on the path, like a rope
     * laid down along a line. The tail ends where its length runs out. `weight` blends from the
     * current pose (0) to the laid tail (1).
     */
    tailAlong(points, weight = 1) {
        this.layChain(TAIL, points, weight);
    }

    /**
     * Lays the bone chain `names` along a path from its first joint through `points` (see
     * tailAlong). Each bone turns from its rest rotation the shortest way to its direction
     * on the path, so its twist stays as in the rest pose however the chain curls.
     */
    layChain(names, points, weight = 1) {
        if (weight <= 0) return;
        points = [pos(this.B[names[0]]), ...points];
        const lengths = [];
        for (let i = 1; i < points.length; i++) lengths.push(points[i].distanceTo(points[i - 1]));
        // the point `d` along the path from its start
        const along = (d) => {
            for (let i = 0; i < lengths.length; i++) {
                if (d <= lengths[i]) return points[i].clone().lerp(points[i + 1], d / lengths[i]);
                d -= lengths[i];
            }
            const last = points.length - 1;
            return points[last].clone().add(points[last].clone().sub(points[last - 1]).normalize().multiplyScalar(d));
        };
        const rootQ = this.B.Root.getWorldQuaternion(new THREE.Quaternion());
        const restDir = new THREE.Vector3();
        const toDir = new THREE.Vector3();
        let travelled = 0;
        for (let i = 0; i < names.length; i++) {
            const bone = this.B[names[i]];
            const rest = this.restInRoot.get(bone);
            // the chain's last joint reaches to its own child bone; without one (the tail's
            // tip), it points on the way the joint before it does
            const child = i + 1 < names.length ? this.B[names[i + 1]] : bone.children.find((c) => c.isBone);
            const [from, to] = child ? [rest, this.restInRoot.get(child)] : [this.restInRoot.get(this.B[names[i - 1]]), rest];
            restDir.subVectors(to.p, from.p);
            travelled += child ? restDir.length() : 0;
            restDir.normalize().applyQuaternion(rootQ);
            toDir.subVectors(along(travelled), pos(bone)).normalize();
            const goal = new THREE.Quaternion().setFromUnitVectors(restDir, toDir).multiply(rootQ.clone().multiply(rest.q));
            if (weight < 1) goal.slerp(bone.getWorldQuaternion(new THREE.Quaternion()), 1 - weight);
            setWorldQuaternion(bone, goal);
        }
    }

    /** Moves hind foot `side` ("L" or "R") this frame by `offset` (model frame) from its planted spot, e.g. to step; `droop` points its toes down (radians). */
    step(side, offset, droop = 0) {
        const foot = this.feet.find((f) => f.side === side);
        foot.offset.copy(offset);
        foot.droop = droop;
    }

    /**
     * Ends a frame: puts both hind feet on their planted spots (two-joint leg IK, feet kept
     * flat but for their droop), as far as `plant` says, then tips the dragon over if it is falling (see fallOver).
     */
    settle() {
        if (this.plant > 0) {
            for (const f of this.feet) {
                solveLimb(this.limbs["leg" + f.side], pos(f.foot).lerp(f.at.clone().add(f.offset), this.plant), this.hock);
                setWorldQuaternion(f.foot, f.q);
                turn(f.foot, X, f.droop);
            }
        }
        if (!this.toppled) return;
        const { angle, pivot, slide } = this.toppled;
        const R = this.B.Root;
        const tip = new THREE.Quaternion().setFromAxisAngle(Z, -angle);
        const at = pos(R).sub(pivot).applyQuaternion(tip).add(pivot);
        at.x += slide;
        setWorldQuaternion(R, tip.multiply(R.getWorldQuaternion(new THREE.Quaternion())));
        R.position.copy(R.parent.worldToLocal(at));
        R.updateMatrixWorld(true);
    }
}

/**
 * A two-joint limb (`upper`, `lower`, ending at `end`) as it is in the rest pose: the
 * lower bone's rest rotation, both bones' directions, and the hinge they bend about, in the
 * upper bone's own frame.
 */
export function limb(upper, lower, end) {
    const upperDir = lower.position.clone().normalize();
    const lowerDir = end.position.clone().normalize().applyQuaternion(lower.quaternion);
    const hinge = new THREE.Vector3().crossVectors(upperDir, lowerDir).normalize();
    return { upper, lower, end, lowerRest: lower.quaternion.clone(), upperDir, hinge, bend: upperDir.angleTo(lowerDir) };
}

/** The rotation that turns the frame (x along `along`, y along `across`) to the world axes' frame. */
function frame(along, across) {
    const y = across.clone().addScaledVector(along, -across.dot(along)).normalize();
    const m = new THREE.Matrix4().makeBasis(along, y, new THREE.Vector3().crossVectors(along, y));
    return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Two-joint IK: bends `l` (see limb) so its end reaches `target`, with the knee bending
 * towards direction `pole` (by default, the way it already bends). The lower bone turns
 * only about the limb's hinge, as a real elbow or knee does, so neither bone twists
 * however far the limb swings. A target out of reach is approached as far as the limb goes.
 */
export function solveLimb(l, target, pole = null) {
    const A = pos(l.upper, new THREE.Vector3());
    const Bp = pos(l.lower, new THREE.Vector3());
    const la = A.distanceTo(Bp);
    const lb = Bp.distanceTo(pos(l.end, new THREE.Vector3()));
    const toT = new THREE.Vector3().subVectors(target, A);
    const dist = THREE.MathUtils.clamp(toT.length(), Math.abs(la - lb) + 1e-4, la + lb - 1e-4);
    const dir = toT.normalize();
    // the knee's bend direction, square to the hip-target line
    const bend = pole ? pole.clone() : new THREE.Vector3().subVectors(Bp, A);
    bend.addScaledVector(dir, -bend.dot(dir));
    if (bend.lengthSq() < 1e-10) bend.set(0, 0, 1).addScaledVector(dir, -dir.z);
    bend.normalize();
    const cosA = THREE.MathUtils.clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1);
    const knee = A.clone().addScaledVector(dir, la * cosA).addScaledVector(bend, la * Math.sqrt(1 - cosA * cosA));
    const upperDir = knee.clone().sub(A).normalize();
    const lowerDir = A.clone().addScaledVector(dir, dist).sub(knee).normalize();
    // the hinge in the world: square to both bones (for a straight limb, to the bend direction)
    const hinge = new THREE.Vector3().crossVectors(upperDir, lowerDir);
    if (hinge.lengthSq() < 1e-8) hinge.crossVectors(upperDir, bend);
    hinge.normalize();
    setWorldQuaternion(l.upper, frame(upperDir, hinge).multiply(frame(l.upperDir, l.hinge).invert()));
    const turnAtKnee = new THREE.Quaternion().setFromAxisAngle(l.hinge, upperDir.angleTo(lowerDir) - l.bend);
    l.lower.quaternion.copy(turnAtKnee.multiply(l.lowerRest));
    l.lower.updateMatrixWorld(true);
}
