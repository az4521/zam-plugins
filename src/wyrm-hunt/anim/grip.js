// The Archer's left hand on his crossbow. The clips he carries, aims and swings it in were made for a
// thinner dwarf with another weapon, so his left hand hangs in the air a hand's breadth beside it.
// `run.mjs record` lays it under the stock in every frame (`grip` in clips.json).
import * as THREE from "three";
import { FPS, readClip, recordClip } from "./recording.js";
import { limb, setWorldQuaternion, solveLimb } from "./rig.js";

/** The clips in which he has both hands on it; nobody else plays them. */
export const GRIP_CLIPS = ["2H_Melee_Idle", "2H_Ranged_Aiming", "2H_Ranged_Shoot", "2H_Melee_Attack_Slice"];
/** Where the middle of his fist is, in the crossbow's own units: under the stock, behind the bow and clear of the bolt on the deck. */
const UNDER_STOCK = new THREE.Vector3(0, 0.03, 0.2);
/** Which way his elbow points, in his own frame: out and down. */
const ELBOW = new THREE.Vector3(0.7, -0.6, -0.3);
const ARM = ["upperarml", "lowerarml", "handl"];

/** Records how the left arm of the Archer ({ root, bones, mixer }) holds the crossbow in `clip`. */
export function recordGrip({ root, bones, mixer }, clip) {
    const crossbow = root.getObjectByName("2H_Crossbow");
    const arm = limb(bones.upperarml, bones.lowerarml, bones.wristl);
    const slot = bones.handslotl;
    const at = (o) => o.getWorldPosition(new THREE.Vector3());
    const times = Array.from({ length: Math.round(clip.duration * FPS) + 1 }, (_, f) => f / FPS);
    const values = ARM.map(() => []);
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    for (const t of times) {
        mixer.setTime(t);
        root.updateMatrixWorld(true);
        const goal = crossbow.localToWorld(UNDER_STOCK.clone());
        const pole = ELBOW.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
        const stock = new THREE.Vector3(0, 0, 1).transformDirection(crossbow.matrixWorld);
        // the palm lies beyond the wrist and turns with the hand, so both are found in a few steps
        for (let pass = 0; pass < 6; pass++) {
            solveLimb(arm, at(bones.wristl).add(goal).sub(at(slot)), pole);
            // his fist closes round the stock, whichever way is nearer
            const fist = new THREE.Vector3(0, 1, 0).transformDirection(slot.matrixWorld);
            const along = stock.clone().multiplyScalar(Math.sign(fist.dot(stock)) || 1);
            setWorldQuaternion(bones.handl, new THREE.Quaternion().setFromUnitVectors(fist, along).multiply(bones.handl.getWorldQuaternion(new THREE.Quaternion())));
        }
        ARM.forEach((name, i) => values[i].push(...bones[name].quaternion.toArray()));
    }
    mixer.stopAllAction();
    return recordClip(new THREE.AnimationClip(clip.name, clip.duration, ARM.map((name, i) => new THREE.QuaternionKeyframeTrack(name + ".quaternion", times, values[i]))));
}

/** `clip` with the left arm as `recording` (see recordGrip) has it. */
export function withGrip(clip, recording) {
    const { tracks } = readClip(clip.name, recording);
    clip.tracks = [...clip.tracks.filter((track) => !tracks.some((mine) => mine.name === track.name)), ...tracks];
    return clip;
}
