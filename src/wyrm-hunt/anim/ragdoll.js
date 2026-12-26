// A ragdoll for the dwarves' deaths. It runs only while the falls are made (run.mjs falls); the
// game plays the recorded result (see fallClip in dwarf-clips.js).
//
// Each limb is a rigid body, shaped by the mesh vertices its bones move. Joints hold the
// bodies together at the bones' pivots and keep to a person's range: elbows and knees bend one
// way, shoulders, hips and neck swing within a cone. "Muscles" pull the joints towards a clip's
// pose and go slack as he dies. What he carries is a body too, and leaves his hands.
//
// The solver is extended position-based dynamics (Müller et al. 2020, "Detailed Rigid Body
// Simulation with Extended Position Based Dynamics"): many small steps, each moving the bodies
// first and then correcting their positions until joints and ground hold.
import * as THREE from "three";
import { strongestBone } from "../board/geometry.js";
import { WORN_NET } from "../board/models.js";

const STEP = 1 / 60;
const SUBSTEPS = 24;
const GRAVITY = 6.8;
const FRICTION = 0.75;
/** How far above the ground the bodies rest, so that rounding never sinks a vertex. */
const SKIN = 0.014;
/** How fast (units a second) a body that starts a step under the ground is lifted out of it. */
const RISE = 0.8;

const Y = new THREE.Vector3(0, 1, 0);
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/**
 * The bodies: the bone each follows, the bones whose skin it carries, and its mass. An upper arm
 * and a thigh reach on to the joint `to`: most of their skin is under shoulder plates and coat.
 */
const BODIES = {
    hips: { bones: ["hips"], mass: 3 },
    chest: { bones: ["chest", "spine"], mass: 4 },
    head: { bones: ["head"], mass: 1.3 },
    upperarml: { bones: ["upperarml"], to: "lowerarml", mass: 0.6 },
    upperarmr: { bones: ["upperarmr"], to: "lowerarmr", mass: 0.6 },
    lowerarml: { bones: ["lowerarml", "wristl", "handl"], mass: 0.6 },
    lowerarmr: { bones: ["lowerarmr", "wristr", "handr"], mass: 0.6 },
    upperlegl: { bones: ["upperlegl"], to: "lowerlegl", mass: 0.9 },
    upperlegr: { bones: ["upperlegr"], to: "lowerlegr", mass: 0.9 },
    lowerlegl: { bones: ["lowerlegl", "footl", "toesl"], mass: 0.8 },
    lowerlegr: { bones: ["lowerlegr", "footr", "toesr"], mass: 0.8 },
};

/** How soon, per second, the flesh round a joint has its two bodies turning together. */
const STIFF = 9;

/**
 * The joints. A `cone` joint swings its bone (its own +Y) up to `cone` radians away from
 * `middle` (in the parent bone's frame; by default the way it points in the rest pose) and
 * twists up to `twist` either way. A `hinge` turns about the axis its bone turns about in the
 * character's own clips, as far as it does there. Arms are less `stiff` than the rest (see STIFF):
 * they flop down.
 */
const JOINTS = [
    { parent: "hips", child: "chest", cone: 0.55, twist: 0.45 },
    { parent: "chest", child: "head", cone: 0.5, twist: 0.7 },
    { parent: "chest", child: "upperarml", stiff: 3, cone: 1.35, twist: 1, middle: vec(0.75, -0.35, 0.55) },
    { parent: "chest", child: "upperarmr", stiff: 3, cone: 1.35, twist: 1, middle: vec(-0.75, -0.35, 0.55) },
    { parent: "upperarml", child: "lowerarml", stiff: 3, hinge: true },
    { parent: "upperarmr", child: "lowerarmr", stiff: 3, hinge: true },
    { parent: "hips", child: "upperlegl", cone: 0.95, twist: 0.4, middle: vec(0.22, -1, 0.45) },
    { parent: "hips", child: "upperlegr", cone: 0.95, twist: 0.4, middle: vec(-0.22, -1, 0.45) },
    { parent: "upperlegl", child: "lowerlegl", hinge: true },
    { parent: "upperlegr", child: "lowerlegr", hinge: true },
];

/** The bodies whose landing makes the thud. */
const TRUNK = ["hips", "chest", "head"];

/** Bodies that must not pass through each other; the joints keep neighbours apart. */
const COLLISIONS = [
    ["lowerarml", "head"], ["lowerarmr", "head"], ["lowerarml", "chest"], ["lowerarmr", "chest"], ["lowerarml", "hips"], ["lowerarmr", "hips"],
    ["lowerarml", "lowerarmr"], ["upperarml", "head"], ["upperarmr", "head"],
    ["lowerarml", "upperlegl"], ["lowerarmr", "upperlegr"], ["lowerarml", "upperlegr"], ["lowerarmr", "upperlegl"],
    ["lowerlegl", "lowerlegr"], ["upperlegl", "upperlegr"], ["lowerlegl", "upperlegr"], ["lowerlegr", "upperlegl"],
];

class Body {
    /** A rigid body at bone pose (`at`, `q`), made of `points` (world space) and reaching from its bone to the joint `end`, if given. */
    constructor(name, at, q, points, mass, end) {
        this.name = name;
        this.q = q.clone();
        const inverse = q.clone().invert();
        const local = points.map((p) => p.clone().sub(at).applyQuaternion(inverse));
        const box = new THREE.Box3().setFromPoints(local);
        if (end) box.expandByPoint(vec()).expandByPoint(end.clone().sub(at).applyQuaternion(inverse));
        this.centre = box.getCenter(vec());
        this.half = box.getSize(vec()).multiplyScalar(0.5);
        // from here on, points and pivots are relative to the centre of mass
        this.points = supportPoints(local.map((p) => p.sub(this.centre)));
        this.skin = local;
        this.x = this.centre.clone().applyQuaternion(q).add(at);
        this.v = vec();
        this.w = vec();
        this.prevX = this.x.clone();
        this.prevQ = this.q.clone();
        this.invMass = 1 / mass;
        const { x, y, z } = this.half;
        // a thin blade would spin up without end: no axis is lighter than a sixth of the heaviest
        const inertia = [y * y + z * z, x * x + z * z, x * x + y * y].map((i) => (mass * i) / 3);
        const least = Math.max(...inertia) / 6;
        this.invInertia = vec(...inertia.map((i) => 1 / Math.max(i, least)));
        this.radius = Math.max(0.02, [x, y, z].sort((a, b) => a - b)[1] * 0.92);
        // the capsule for collisions between bodies: along the body's longest side
        const long = x > y && x > z ? vec(1, 0, 0) : y > z ? vec(0, 1, 0) : vec(0, 0, 1);
        const length = Math.max(0, Math.max(x, y, z) - this.radius);
        this.ends = [long.clone().multiplyScalar(length), long.clone().multiplyScalar(-length)];
    }

    /** World position of a point given relative to the centre of mass. */
    world(p, out = vec()) {
        return out.copy(p).applyQuaternion(this.q).add(this.x);
    }

    /** Where the body's bone is now. */
    bonePosition() {
        return this.world(this.centre.clone().negate());
    }

    /** The inverse inertia times `t`, both in world space. */
    applyInverseInertia(t) {
        const inverse = this.q.clone().invert();
        return t.clone().applyQuaternion(inverse).multiply(this.invInertia).applyQuaternion(this.q);
    }

    turn(dq) {
        const spin = new THREE.Quaternion(dq.x * 0.5, dq.y * 0.5, dq.z * 0.5, 0).multiply(this.q);
        this.q.set(this.q.x + spin.x, this.q.y + spin.y, this.q.z + spin.z, this.q.w + spin.w).normalize();
    }

    /** Pushes the body by impulse `p` at `r` from its centre, as a change of position. */
    push(p, r) {
        this.x.addScaledVector(p, this.invMass);
        this.turn(this.applyInverseInertia(r.clone().cross(p)));
    }

    weightAt(r, n) {
        const rn = r.clone().cross(n);
        return this.invMass + rn.dot(this.applyInverseInertia(rn));
    }
}

/** The points of a cloud that touch the ground first, whichever way it lies: its farthest in each of many directions. */
function supportPoints(points) {
    const found = new Set();
    for (let i = 0; i < 110; i++) {
        // directions spread evenly over a sphere (a Fibonacci spiral)
        const y = 1 - (2 * i + 1) / 110;
        const r = Math.sqrt(1 - y * y);
        const direction = vec(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
        found.add(points.reduce((best, p) => (p.dot(direction) > best.dot(direction) ? p : best)));
    }
    return [...found];
}

/** Moves the point `rA` of body a and `rB` of body b (offsets from their centres, world space) together by `gap` (b minus a). */
function closeGap(a, b, rA, rB, gap, share = 1) {
    const length = gap.length();
    if (length < 1e-7) return;
    const n = gap.clone().divideScalar(length);
    const p = n.multiplyScalar((length * share) / (a.weightAt(rA, n) + b.weightAt(rB, n)));
    a.push(p, rA);
    b.push(p.negate(), rB);
}

/** Turns body b by rotation vector `error` relative to body a, shared out by how easily each turns. */
function turnApart(a, b, error, share = 1) {
    const angle = error.length();
    if (angle < 1e-6) return;
    const n = error.clone().divideScalar(angle);
    const ia = a.applyInverseInertia(n);
    const ib = b.applyInverseInertia(n);
    const lambda = (angle * share) / (n.dot(ia) + n.dot(ib));
    a.turn(ia.multiplyScalar(-lambda));
    b.turn(ib.multiplyScalar(lambda));
}

/** Rotation `q` as a vector: its axis times its angle, the short way round. */
function rotationVector(q) {
    const s = q.w < 0 ? -1 : 1;
    const v = vec(q.x, q.y, q.z).multiplyScalar(s);
    const sin = v.length();
    if (sin < 1e-7) return vec();
    return v.multiplyScalar((2 * Math.atan2(sin, q.w * s)) / sin);
}

/** The angle by which `q` turns about `axis`. */
function twistAbout(q, axis) {
    const s = q.w < 0 ? -1 : 1;
    return 2 * Math.atan2(vec(q.x, q.y, q.z).dot(axis) * s, q.w * s);
}

/** The rotation nearest to `relative` (child in the parent's frame) that the joint allows. */
function allowed(joint, relative) {
    if (joint.hinge) {
        const angle = twistAbout(joint.rest.clone().invert().multiply(relative), joint.axis);
        return joint.rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(joint.axis, THREE.MathUtils.clamp(angle, joint.min, joint.max)));
    }
    const restDirection = Y.clone().applyQuaternion(joint.rest);
    const direction = Y.clone().applyQuaternion(relative);
    const untwisted = new THREE.Quaternion().setFromUnitVectors(restDirection, direction).multiply(joint.rest);
    const twist = THREE.MathUtils.clamp(twistAbout(untwisted.invert().multiply(relative), Y), -joint.twist, joint.twist);

    const off = joint.middle.angleTo(direction);
    if (off > joint.cone) {
        const axis = joint.middle.clone().cross(direction).normalize();
        direction.copy(joint.middle).applyAxisAngle(axis, joint.cone);
    }
    return new THREE.Quaternion().setFromUnitVectors(restDirection, direction).multiply(joint.rest).multiply(new THREE.Quaternion().setFromAxisAngle(Y, twist));
}

/** Every vertex of the dwarf, without the net on his back, with the bone that carries it (world space, in the current pose). */
function carriedVertices(root) {
    const byBone = new Map();
    const add = (name, point) => {
        if (!byBone.has(name)) byBone.set(name, []);
        byBone.get(name).push(point);
    };
    root.traverse((mesh) => {
        if (!mesh.isMesh || mesh.name === WORN_NET) return;
        const position = mesh.geometry.attributes.position;
        if (mesh.isSkinnedMesh) {
            for (let i = 0; i < position.count; i++) add(strongestBone(mesh, i).name, mesh.getVertexPosition(i, vec()).applyMatrix4(mesh.matrixWorld));
            return;
        }
        let bone = mesh.parent;
        while (bone && !bone.isBone) bone = bone.parent;
        if (!bone) return;
        for (let i = 0; i < position.count; i++) add(bone.name, vec().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    });
    return byBone;
}

/** The height of each bone's lowest vertex, in the current pose. */
function lowestVertices(root) {
    return new Map([...carriedVertices(root)].map(([name, points]) => [name, points.reduce((low, p) => Math.min(low, p.y), Infinity)]));
}

/** The hinge of `bone` as the clips turn it: the axis (in its rest frame) and the smallest and largest angle. */
function hingeFromClips(clips, bone, rest) {
    const turns = [];
    for (const clip of clips) {
        const track = clip.tracks.find((t) => t.name === bone + ".quaternion");
        if (!track) continue;
        for (let i = 0; i < track.values.length; i += 4) turns.push(rotationVector(rest.clone().invert().multiply(new THREE.Quaternion().fromArray(track.values, i))));
    }
    const axis = turns.reduce((sum, t) => sum.addScaledVector(t, t.dot(sum) < 0 ? -1 : 1), vec(1e-6, 0, 0)).normalize();
    const angles = turns.map((t) => t.dot(axis)).sort((x, y) => x - y);
    return { axis, min: angles[0], max: angles[angles.length - 1] };
}

/**
 * Lets a dwarf fall. `dwarf` is { root, bones, mixer, rest } standing at the origin facing +Z;
 * `rest` holds every bone's rotation and position in the rest pose, and `clips` are the
 * character's clips.
 *
 * @param {object} fall
 * @param {string} fall.clip the clip whose pose the muscles hold, from `clipFrom` seconds on
 * @param {(t: number) => number} fall.muscle how hard, per second, they pull towards it
 * @param {THREE.Vector3} fall.velocity how fast he is thrown
 * @param {THREE.Vector3} fall.spin and how fast he turns (radians a second)
 * @param {Record<string, THREE.Vector3>} [fall.kicks] more speed for single bodies
 * @param {Record<string, { at: number, velocity?: THREE.Vector3, spin?: THREE.Vector3 }>} fall.drops when the thing in each hand slot leaves it
 * @param {(t: number) => number} fall.ground how high the ground under him is
 * @param {number} fall.length seconds
 * @returns {{ frames: Record<string, { q: number[][], p?: number[][], s?: number[][] }>, times: number[], lands: number, bodies: Body[] }} each frame's rotations, positions and scales by bone (and of the worn net); `lands`: when his body hits the ground
 */
export function dropRagdoll(dwarf, clips, fall) {
    const { root, bones, mixer } = dwarf;
    const world = (bone) => bones[bone].getWorldQuaternion(new THREE.Quaternion());
    const place = (bone) => bones[bone].getWorldPosition(vec());

    // the joints' rest rotations, from the pose the model was made in
    mixer.stopAllAction();
    for (const { bone, q, p } of dwarf.rest) {
        bone.quaternion.copy(q);
        bone.position.copy(p);
    }
    root.updateMatrixWorld(true);
    const joints = JOINTS.map((j) => {
        const rest = world(j.parent).invert().multiply(world(j.child));
        const limits = j.hinge ? hingeFromClips(clips, j.child, rest) : { middle: (j.middle || Y.clone().applyQuaternion(rest)).clone().normalize() };
        return { ...j, rest, ...limits };
    });

    const reference = mixer.clipAction(clips.find((c) => c.name === fall.clip));
    reference.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    reference.reset().play();
    const sample = (t) => {
        reference.paused = false;
        reference.time = Math.min(reference.getClip().duration, fall.clipFrom + t);
        mixer.update(0);
        root.updateMatrixWorld(true);
    };
    sample(0);

    const vertices = carriedVertices(root);
    const bodies = {};
    for (const [name, { bones: from, to, mass }] of Object.entries(BODIES))
        bodies[name] = new Body(name, place(name), world(name), from.flatMap((b) => vertices.get(b) || []), mass, to && place(to));
    // what he holds hangs in his hand until it drops
    const held = [];
    for (const slot of Object.keys(fall.drops)) {
        if (!vertices.has(slot)) continue;
        const body = new Body(slot, place(slot), world(slot), vertices.get(slot), 0.7);
        const hand = bodies["lowerarm" + slot.slice(-1)];
        const inverse = hand.q.clone().invert();
        held.push({ body, hand, q: inverse.clone().multiply(body.q), offset: body.x.clone().sub(hand.x).applyQuaternion(inverse), ...fall.drops[slot] });
        bodies[slot] = body;
    }
    const all = Object.values(bodies);
    const centre = all.reduce((sum, b) => sum.addScaledVector(b.x, 1 / b.invMass), vec()).divideScalar(all.reduce((sum, b) => sum + 1 / b.invMass, 0));
    for (const b of all) {
        b.w.copy(fall.spin);
        b.v.copy(fall.velocity).add(fall.spin.clone().cross(b.x.clone().sub(centre)));
        if (fall.kicks?.[b.name]) b.v.add(fall.kicks[b.name]);
    }
    for (const j of joints) {
        j.a = bodies[j.parent];
        j.b = bodies[j.child];
        const pivot = place(j.child);
        j.atA = pivot.clone().sub(j.a.x).applyQuaternion(j.a.q.clone().invert());
        j.atB = pivot.clone().sub(j.b.x).applyQuaternion(j.b.q.clone().invert());
        j.relative = j.a.q.clone().invert().multiply(j.b.q);
    }
    // stubby as he is, some limbs overlap in the pose he starts from: they may stay that close
    const pairs = COLLISIONS.map(([a, b]) => ({ a: bodies[a], b: bodies[b], apart: Math.min(bodies[a].radius + bodies[b].radius, distanceBetween(bodies[a], bodies[b])) }));
    for (const h of held)
        for (const name of ["head", "chest", "hips", "upperlegl", "upperlegr", "lowerlegl", "lowerlegr"]) pairs.push({ a: h.body, b: bodies[name], apart: h.body.radius + bodies[name].radius, from: h.at + 0.12 });

    const recorder = new Recorder(dwarf, bodies, held, fall.ground);
    // when his body first hits the ground, once he has left his base
    let lands = null;
    const h = STEP / SUBSTEPS;
    const steps = Math.round(fall.length / STEP);
    for (let s = 0; s <= steps; s++) {
        const t = s * STEP;
        if (s % 2 === 0) recorder.record(t);
        if (s === steps) break;
        // where the muscles pull each joint to
        sample(t);
        for (const j of joints) j.target = allowed(j, world(j.parent).invert().multiply(world(j.child)));
        const pull = 1 - Math.exp(-fall.muscle(t) * h);
        // he comes to rest: from two thirds of the way what still moves is slowed more and more
        const calm = THREE.MathUtils.smoothstep(t, fall.length * 0.6, fall.length * 0.95);
        for (let k = 0; k < SUBSTEPS; k++) {
            const touching = substep(t + k * h, h, pull, calm);
            if (lands === null && t > 0.25 && [...touching].some((b) => TRUNK.includes(b.name))) lands = t;
        }
    }
    mixer.stopAllAction();
    return { ...recorder.result(), lands, bodies: all };

    function substep(t, h, pull, calm) {
        for (const b of all) {
            b.prevX.copy(b.x);
            b.prevQ.copy(b.q);
            b.v.y -= GRAVITY * h;
            b.x.addScaledVector(b.v, h);
            b.turn(b.w.clone().multiplyScalar(h));
        }
        for (const j of joints) {
            const relative = j.a.q.clone().invert().multiply(j.b.q);
            const towards = (goal, share) => {
                const error = goal.clone().multiply(relative.clone().invert());
                turnApart(j.a, j.b, rotationVector(error).applyQuaternion(j.a.q), share);
            };
            towards(j.target, pull);
            relative.copy(j.a.q).invert().multiply(j.b.q);
            towards(allowed(j, relative), 0.35);
        }
        for (const j of joints) {
            const rA = j.atA.clone().applyQuaternion(j.a.q);
            const rB = j.atB.clone().applyQuaternion(j.b.q);
            closeGap(j.a, j.b, rA, rB, rB.clone().add(j.b.x).sub(rA).sub(j.a.x));
        }
        for (const { a, b, apart, from = 0 } of pairs) if (t >= from) separate(a, b, apart, h);
        for (const item of held) {
            if (t >= item.at) continue;
            item.body.q.copy(item.hand.q).multiply(item.q);
            item.body.x.copy(item.offset).applyQuaternion(item.hand.q).add(item.hand.x);
        }
        const inHand = new Set(held.filter((item) => t < item.at).map((item) => item.body));
        const ground = fall.ground(t) + SKIN;
        const touching = new Set();
        for (const b of all) {
            if (inHand.has(b)) continue;
            for (const p of b.points) {
                const r = p.clone().applyQuaternion(b.q);
                const depth = ground - (b.x.y + r.y);
                if (depth <= 0) continue;
                // take back what it sank in this step; what was under the ground before comes up gently
                const before = p.clone().applyQuaternion(b.prevQ).y + b.prevX.y;
                const sank = Math.max(0, before - b.x.y - r.y);
                const lambda = Math.min(depth, sank + RISE * h) / b.weightAt(r, Y);
                b.push(vec(0, lambda, 0), r);
                // friction: hold the point where it was, as hard as the ground presses on it
                const slip = b.world(p).sub(p.clone().applyQuaternion(b.prevQ).add(b.prevX)).setY(0);
                const slid = slip.length();
                if (slid > 1e-8) {
                    const n = slip.divideScalar(slid);
                    const rNow = p.clone().applyQuaternion(b.q);
                    b.push(n.multiplyScalar(-Math.min(slid / b.weightAt(rNow, n), FRICTION * lambda)), rNow);
                }
                touching.add(b);
            }
        }
        for (const b of all) {
            b.v.subVectors(b.x, b.prevX).divideScalar(h);
            b.w.copy(rotationVector(b.q.clone().multiply(b.prevQ.clone().invert()))).divideScalar(h);
        }
        // a body lands with a dull thud: whatever still leaves the ground right after touching it is taken back
        for (const b of touching) if (b.v.y > 0) b.v.y *= 0.6;
        for (const j of joints) {
            const difference = j.b.w.clone().sub(j.a.w).multiplyScalar(Math.min(1, (j.stiff || STIFF) * h));
            const ease = j.b.invInertia.length() / (j.a.invInertia.length() + j.b.invInertia.length());
            j.b.w.addScaledVector(difference, -ease);
            j.a.w.addScaledVector(difference, 1 - ease);
        }
        for (const b of all) {
            b.v.multiplyScalar(Math.max(0, 1 - (0.15 + 14 * calm) * h));
            b.w.multiplyScalar(Math.max(0, 1 - (0.8 + 14 * calm) * h));
            // nothing on a dwarf turns faster than this, however light it is
            b.w.clampLength(0, 22);
        }
        for (const item of held) {
            if (t < item.at || item.loose) continue;
            item.loose = true;
            if (item.velocity) item.body.v.add(item.velocity);
            if (item.spin) item.body.w.add(item.spin);
        }
        return touching;
    }
}

/** The points of two bodies' capsules nearest to each other. */
function nearest(a, b) {
    const [a0, a1] = a.ends.map((p) => a.world(p));
    const [b0, b1] = b.ends.map((p) => b.world(p));
    return closestPoints(a0, a1, b0, b1);
}

function distanceBetween(a, b) {
    const [pa, pb] = nearest(a, b);
    return pa.distanceTo(pb);
}

/** Pushes two bodies' capsules `apart`, softly, as flesh gives: they part within a few hundredths of a second. */
function separate(a, b, apart, h) {
    const [pa, pb] = nearest(a, b);
    const gap = pb.clone().sub(pa);
    const distance = gap.length();
    const overlap = apart - distance;
    if (overlap <= 0 || distance < 1e-6) return;
    closeGap(a, b, pa.sub(a.x), pb.sub(b.x), gap.multiplyScalar(-overlap / distance), 1 - Math.exp(-40 * h));
}

/** The points of segments p0-p1 and q0-q1 nearest to each other. */
function closestPoints(p0, p1, q0, q1) {
    const d1 = p1.clone().sub(p0);
    const d2 = q1.clone().sub(q0);
    const r = p0.clone().sub(q0);
    const a = d1.lengthSq() + 1e-12;
    const e = d2.lengthSq() + 1e-12;
    const b = d1.dot(d2);
    const c = d1.dot(r);
    const f = d2.dot(r);
    const clamp = (x) => Math.min(1, Math.max(0, x));
    let s = clamp((b * f - c * e) / (a * e - b * b + 1e-9));
    const t = clamp((b * s + f) / e);
    s = clamp((b * t - c) / a);
    return [p0.clone().addScaledVector(d1, s), q0.clone().addScaledVector(d2, t)];
}

/** The middle of his back, from the chest bone (+Z is his front, in the bone's units): there the net hangs on him. */
const NET_HOLD = vec(0, -0.25, -0.36);
/** How flat the net lies on the ground, as a share of its depth. */
const NET_FLAT = 0.12;

/**
 * The net on the Netter's back. It has no body of its own. Where it meets the ground it gives way: the
 * more of it would sink in, the flatter and the more level it lies, until it is spread out under him.
 */
class WornNet {
    constructor(mesh) {
        this.mesh = mesh;
        const position = mesh.geometry.attributes.position;
        this.points = Array.from({ length: position.count }, (_, i) => vec().fromBufferAttribute(position, i));
        // how far it has given way, from 0 to 1; it never rises again
        this.spread = 0;
    }

    /** Lays the net out for the chest's present pose, `spread` of the way to flat on the ground, and returns how deep it sinks in. */
    lay(spread, ground) {
        const { mesh } = this;
        const chest = mesh.parent;
        const up = Y.clone().applyQuaternion(chest.getWorldQuaternion(new THREE.Quaternion()).invert());
        const level = new THREE.Quaternion().setFromUnitVectors(vec(0, 0, Math.sign(up.z) || 1), up);
        mesh.quaternion.identity().slerp(level, spread);
        mesh.scale.set(1, 1, 1 + (NET_FLAT - 1) * spread);
        mesh.position.copy(NET_HOLD).sub(NET_HOLD.clone().multiply(mesh.scale).applyQuaternion(mesh.quaternion));
        const lowest = () => {
            mesh.updateMatrixWorld(true);
            return this.points.reduce((low, p) => Math.min(low, vec().copy(p).applyMatrix4(mesh.matrixWorld).y), Infinity);
        };
        const above = lowest() - ground;
        if (above < 0 && spread < 1) return -above;
        // the more it is spread out, the further it also comes down from his back to the ground
        mesh.position.addScaledVector(up, (-spread * above) / chest.getWorldScale(vec()).y);
        mesh.updateMatrixWorld(true);
        return 0;
    }

    press(ground) {
        let [enough, tooLittle] = [this.spread, this.spread];
        if (this.lay(this.spread, ground) > 0) {
            enough = 1;
            for (let k = 0; k < 12; k++) {
                const between = (enough + tooLittle) / 2;
                if (this.lay(between, ground) > 0) tooLittle = between;
                else enough = between;
            }
        }
        this.spread = enough;
        this.lay(enough, ground);
    }
}

/** Turns the bodies back into bones, frame by frame. */
class Recorder {
    constructor({ root, bones }, bodies, held, ground) {
        Object.assign(this, { root, bones, bodies, held, ground });
        this.times = [];
        this.frames = {};
        // the bones a frame records, parents first
        this.order = ["hips", "spine", "chest", "head", ...["l", "r"].flatMap((s) => ["upperarm" + s, "lowerarm" + s, "upperleg" + s, "lowerleg" + s])];
        this.moved = ["hips", ...held.map((h) => h.body.name)];
        for (const name of [...this.order, ...held.map((h) => h.body.name), "wristl", "wristr", "handl", "handr", "footl", "footr", "toesl", "toesr"]) this.frames[name] = { q: [] };
        for (const name of this.moved) this.frames[name].p = [];
        const net = root.getObjectByName(WORN_NET);
        if (net) {
            this.net = new WornNet(net);
            this.frames[WORN_NET] = { q: [], p: [], s: [] };
        }
    }

    record(t) {
        const { bones, bodies, frames } = this;
        const setWorld = (name, q, at) => {
            const bone = bones[name];
            const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
            bone.quaternion.copy(parent.multiply(q));
            if (at) bone.position.copy(bone.parent.worldToLocal(at.clone()));
            bone.updateMatrixWorld(true);
        };
        for (const name of this.order) {
            // the spine has no body of its own: it bends half as far as the chest
            if (name === "spine") setWorld(name, bodies.hips.q.clone().slerp(bodies.chest.q, 0.5));
            else setWorld(name, bodies[name].q, name === "hips" ? bodies.hips.bonePosition() : null);
        }
        for (const { body } of this.held) setWorld(body.name, body.q, body.bonePosition());

        // skin stretched between two bodies can still dip into the ground: lift him, or the thing, out of it
        const lowest = lowestVertices(this.root);
        const lift = (name, q, at, points) => {
            const depth = this.ground(t) - Math.min(...points);
            if (depth > 0) setWorld(name, q, at.add(vec(0, depth, 0)));
        };
        const things = this.held.map(({ body }) => body.name);
        lift("hips", bodies.hips.q, bodies.hips.bonePosition(), [...lowest].filter(([name]) => !things.includes(name)).map(([, y]) => y));
        for (const { body } of this.held) {
            setWorld(body.name, body.q, body.bonePosition());
            // while he still holds it, it may hang over the edge of his base
            if (t > 0.4) lift(body.name, body.q, body.bonePosition(), [lowest.get(body.name)]);
        }
        this.net?.press(this.ground(t) + SKIN / 2);
        this.times.push(t);
        for (const [name, frame] of Object.entries(frames)) {
            const part = bones[name] || this.net.mesh;
            frame.q.push(part.quaternion.toArray());
            if (frame.p) frame.p.push(part.position.toArray());
            if (frame.s) frame.s.push(part.scale.toArray());
        }
    }

    result() {
        return { times: this.times, frames: this.frames };
    }
}
