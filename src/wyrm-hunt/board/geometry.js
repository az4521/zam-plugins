// Hex-grid maths and the vector/bone rotation helpers shared by the board modules.

import * as THREE from "three";

export const SQRT3 = Math.sqrt(3);

/** Radius of the hexes the game is played on. */
export const BOARD_RADIUS = 2;

export const DRAGON_SIDE = 0;

export const DWARVES_SIDE = 1;

/** World position of a hex centre. Hexes are flat-topped with radius 1, on the XZ plane. */
export function hexCentre(q, r) {
    return new THREE.Vector3(1.5 * q, 0, SQRT3 * (r + q / 2));
}

export function hexDistance(q, r) {
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

export function hexRound(qf, rf) {
    const sf = -qf - rf;
    let q = Math.round(qf);
    let r = Math.round(rf);
    const s = Math.round(sf);
    const dq = Math.abs(q - qf);
    const dr = Math.abs(r - rf);
    const ds = Math.abs(s - sf);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    return [q, r];
}

export function smooth(t) {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
}

/**
 * How something on its feet covers its way: it gathers speed over the first `ease` (0..0.5) of
 * the time and slows down over the last. At `u` (0..1) of the time, returns the share of the way
 * behind it and its speed, as a multiple of the average.
 */
export function strideAt(u, ease) {
    const top = 1 / (1 - ease);
    const left = 1 - u;
    const speed = top * Math.min(1, u / ease, left / ease);
    if (u < ease) return { travelled: (top * u * u) / (2 * ease), speed };
    if (left < ease) return { travelled: 1 - (top * left * left) / (2 * ease), speed };
    return { travelled: top * (u - ease / 2), speed };
}

/** How many seconds the flat board's dragon takes to glide `distance` on its base, like a miniature pushed across the board. */
export function glideTime(distance) {
    return 0.55 * Math.max(1, distance / 1.7);
}

/** Turns `obj` about Y so its +Z axis points from `from` towards `to`. */
export function yawTowards(from, to) {
    return Math.atan2(to.x - from.x, to.z - from.z);
}

/** The shortest turn from one angle to another: between -PI and PI, whole turns left out. */
export function angleBetween(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Turns an angle smoothly towards `target`, the short way round, and returns it: it gathers
 * speed, and slows down to arrive without swinging past, in about `time` seconds. `turning`
 * keeps the speed from frame to frame, as its `turnSpeed`.
 */
export function steer(turning, current, target, time, dt) {
    // a critically damped spring, stable at any frame length
    const stiffness = 2 / time;
    const x = stiffness * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const off = angleBetween(target, current);
    const pull = (turning.turnSpeed + stiffness * off) * dt;
    turning.turnSpeed = (turning.turnSpeed - stiffness * pull) * decay;
    return current + (off + pull) * decay - off;
}

/** The bones that a dwarf's beard and the skirts of his coat swing from (see sway.js). */
const SWINGING = new Set(["beard", "skirt"]);

/** The bone with the most weight on vertex `v` of a skinned mesh. What swings from a bone of its own belongs to the one that carries it. */
export function strongestBone(mesh, v) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const shares = new Map();
    let best = null;
    for (let c = 0; c < 4; c++) {
        const own = mesh.skeleton.bones[skinIndex.getComponent(v, c)];
        const bone = SWINGING.has(own.name) ? own.parent : own;
        shares.set(bone, (shares.get(bone) || 0) + skinWeight.getComponent(v, c));
    }
    for (const [bone, share] of shares) if (!best || share > shares.get(best)) best = bone;
    return best;
}

// these run for several bones in every frame: they allocate nothing
const TURN = new THREE.Quaternion();
const PARENT = new THREE.Quaternion();
const WORLD = new THREE.Quaternion();
const FROM = new THREE.Vector3();
const JOINT = new THREE.Vector3();

/** Applies the world-space rotation TURN to `bone`. */
function applyTurn(bone) {
    bone.parent.getWorldQuaternion(PARENT);
    bone.getWorldQuaternion(WORLD);
    bone.quaternion.copy(PARENT.invert().multiply(TURN).multiply(WORLD));
    bone.updateWorldMatrix(false, true);
}

/** Rotates a bone about a world axis. */
export function rotateWorld(bone, axis, angle) {
    bone.updateWorldMatrix(true, false);
    TURN.setFromAxisAngle(axis, angle);
    applyTurn(bone);
}

/**
 * Turns a bone about a world axis as rotateWorld does, but goes by its parent's world matrix as it is and
 * leaves all other world matrices alone: for many turns in one frame.
 */
export function turnAbout(bone, axis, angle) {
    // a bone only turns, moves and scales evenly, so its transposed matrix leads back into its frame
    const m = bone.parent.matrixWorld.elements;
    const { x, y, z } = axis;
    JOINT.set(m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z).normalize();
    bone.quaternion.premultiply(TURN.setFromAxisAngle(JOINT, angle));
}

/**
 * Turns `bone` so the direction from it to `child` points along `dirWorld` (a unit vector
 * in world space). `weight` blends between the current pose (0) and the aimed one (1).
 */
export function aimBone(bone, child, dirWorld, weight) {
    child.getWorldPosition(FROM).sub(bone.getWorldPosition(JOINT)).normalize();
    TURN.identity().slerp(WORLD.setFromUnitVectors(FROM, dirWorld), weight);
    applyTurn(bone);
}

export function rotateLocal(bone, axis, angle) {
    if (!bone || !angle) return;
    bone.quaternion.multiply(
        new THREE.Quaternion().setFromAxisAngle(axis, angle),
    );
}

export const AXIS_X = new THREE.Vector3(1, 0, 0);

export const AXIS_Y = new THREE.Vector3(0, 1, 0);

export const AXIS_Z = new THREE.Vector3(0, 0, 1);
