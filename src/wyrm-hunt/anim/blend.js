// Blends a figure from one clip to the next. three.js's own crossfade starts every fade from full
// weight, so a clip that takes over in the middle of another fade makes the figure jump. This
// one goes on from the weights as they are, and eases in and out.
import { Quaternion } from "three";
import { smooth } from "../board/geometry.js";

/**
 * Lets some bones of a figure go over to a new clip later than the rest of its body: they start
 * from how they stand and ease into the clip, however quickly the Blender fades it in.
 */
export class LateBones {
    constructor(bones) {
        this.bones = bones.map((bone) => ({ bone, kept: new Quaternion(), was: new Quaternion() }));
        this.end = -Infinity;
        this.length = 1;
        this.isPosed = false;
    }

    /** Starts from the bones as they are now, at `time`, and reaches the clip `seconds` later. */
    keep(time, seconds) {
        for (const { bone, kept } of this.bones) kept.copy(bone.quaternion);
        this.end = time + seconds;
        this.length = seconds;
    }

    /** Puts the bones back as the clip left them. Call it before the mixer's update. */
    release() {
        if (this.isPosed) for (const { bone, was } of this.bones) bone.quaternion.copy(was);
        this.isPosed = false;
    }

    /** Lets the bones go to the clip at once. */
    clear() {
        this.release();
        this.end = -Infinity;
    }

    /** Poses the bones at `time`. Call it after the mixer's update. */
    pose(time) {
        if (time >= this.end) return;
        this.isPosed = true;
        const left = smooth((this.end - time) / this.length);
        for (const { bone, kept, was } of this.bones) {
            was.copy(bone.quaternion);
            bone.quaternion.slerp(kept, left);
        }
    }
}

export class Blender {
    /** @param {import("three").AnimationAction} action the clip that is playing */
    constructor(action) {
        this.start(action);
    }

    /** Shows `action` alone, at once. */
    start(action) {
        this.next = action;
        // every clip that still shows, with its weight when the running fade began
        this.from = new Map([[action, 1]]);
        this.passed = this.length = 0;
        action.setEffectiveWeight(1);
    }

    /** How much of `action` shows now, 0..1. */
    weightOf(action) {
        return this.from.has(action) ? action.getEffectiveWeight() : 0;
    }

    /** Fades to `action`, which must be playing, over `seconds`. */
    fadeTo(action, seconds) {
        for (const shown of this.from.keys()) this.from.set(shown, shown.getEffectiveWeight());
        if (!this.from.has(action)) this.from.set(action, 0);
        this.next = action;
        this.passed = 0;
        this.length = seconds;
        this.update(0);
    }

    /** Moves the fade on by `dt` seconds; call it before the mixer's update. */
    update(dt) {
        if (this.from.size === 1 && this.passed >= this.length) return;
        this.passed += dt;
        const share = this.passed >= this.length ? 1 : smooth(this.passed / this.length);
        for (const [action, weight] of this.from) {
            const goal = action === this.next ? 1 : 0;
            action.setEffectiveWeight(weight + (goal - weight) * share);
            if (share < 1 || action === this.next) continue;
            action.stop();
            this.from.delete(action);
        }
    }
}
