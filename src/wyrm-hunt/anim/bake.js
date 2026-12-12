// Bakes a clip definition (see dragon-clips.js) into a three.js AnimationClip: it poses the
// rig frame by frame with the definition's pose function and records every bone.
import * as THREE from "three";
import { DragonRig } from "./rig.js";

export const FPS = 30;

/** Smooth ease in and out between 0 and 1. */
export function ease(t) {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
}

/**
 * A value that moves through keys `[[time, value], ...]`, easing in and out between each
 * pair. Before the first key it holds the first value, after the last the last. Values may
 * be numbers or arrays of numbers.
 */
export function keys(t, list) {
    if (t <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) {
        const [t1, v1] = list[i];
        if (t > t1) continue;
        const [t0, v0] = list[i - 1];
        const k = ease((t - t0) / (t1 - t0));
        return Array.isArray(v0) ? v0.map((x, j) => x + (v1[j] - x) * k) : v0 + (v1 - v0) * k;
    }
    return list[list.length - 1][1];
}

/**
 * Bakes clip definition `def` ({ name, duration, loop, airborne, speed, pose(t, rig) }) on `dragon`
 * (from buildDragon, standing at the origin). A looping clip runs once unrecorded first, so
 * its springs have settled and the end meets the start. Leaves the dragon in its rest pose.
 */
export function bakeClip(dragon, def) {
    const rig = new DragonRig(dragon);
    const frames = Math.round(def.duration * FPS);
    const times = [];
    const values = rig.bones.map(() => []);
    const rootPos = [];
    const pass = (record) => {
        for (let f = 0; f <= frames; f++) {
            // a loop's last frame is its first one again, so it plays back without a seam
            const t = def.loop && f === frames ? 0 : f / FPS;
            rig.reset();
            def.pose(t, rig);
            rig.settle();
            if (!record) continue;
            times.push(f / FPS);
            rig.bones.forEach((bone, i) => values[i].push(...bone.quaternion.toArray()));
            rootPos.push(...rig.B.Root.position.toArray());
        }
    };
    if (def.loop) pass(false);
    pass(true);
    rig.reset();
    const tracks = rig.bones.map((bone, i) => new THREE.QuaternionKeyframeTrack(bone.name + ".quaternion", times, values[i]));
    tracks.push(new THREE.VectorKeyframeTrack("Root.position", times, rootPos));
    const clip = new THREE.AnimationClip(def.name, def.duration, tracks);
    clip.userData = { airborne: !!def.airborne, speed: def.speed || 0, loop: !!def.loop };
    return clip;
}
