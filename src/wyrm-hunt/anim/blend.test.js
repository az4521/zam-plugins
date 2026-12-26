import { AnimationClip, AnimationMixer, LoopOnce, NumberKeyframeTrack, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { Blender, LateBones } from "./blend.js";

/** An object whose position.x is 0, 1 and 2 in clips a, b and c, blended by a Blender that starts on a. */
function figure() {
    const object = new Object3D();
    const mixer = new AnimationMixer(object);
    const clipAt = (name, x) => mixer.clipAction(new AnimationClip(name, 1, [new NumberKeyframeTrack(".position[x]", [0, 1], [x, x])]));
    const [a, b, c] = [clipAt("a", 0), clipAt("b", 1), clipAt("c", 2)];
    a.play();
    const blender = new Blender(a);
    /** Plays `seconds` at 60 frames a second and returns x after each frame. */
    const play = (seconds) =>
        Array.from({ length: Math.round(seconds * 60) }, () => {
            blender.update(1 / 60);
            mixer.update(1 / 60);
            return object.position.x;
        });
    return { a, b, c, blender, play };
}

const largestStep = (values) => Math.max(...values.slice(1).map((x, i) => Math.abs(x - values[i])));

describe("LateBones", () => {
    it("start from how they stand, ease into the clip and leave it as it was", () => {
        const bone = new Object3D();
        const late = new LateBones([bone]);
        bone.rotation.y = 1;
        late.keep(5, 0.4);
        // the clip has the bone at rest at once, and a mixer does not write it again as it does not change
        bone.rotation.y = 0;
        const shown = Array.from({ length: 31 }, (_, frame) => {
            late.release();
            late.pose(5 + frame / 60);
            return bone.quaternion.angleTo(new Object3D().quaternion);
        });

        expect(shown[0]).toBeCloseTo(1, 5);
        expect(shown[12]).toBeCloseTo(0.5, 1);
        expect(shown.at(-1)).toBe(0);
        expect(largestStep(shown)).toBeLessThan(0.07);
    });
});

describe("Blender", () => {
    it("reaches the new clip and drops the old one", () => {
        const { a, b, blender, play } = figure();
        blender.fadeTo(b.play(), 0.2);

        expect(play(0.25).at(-1)).toBeCloseTo(1, 5);
        expect(a.isRunning()).toBe(false);
    });

    it("goes on from where it is when another clip takes over in the middle of a fade", () => {
        const { b, c, blender, play } = figure();
        blender.fadeTo(b.play(), 0.4);
        const before = play(0.2);
        blender.fadeTo(c.play(), 0.4);
        const all = [...before, ...play(0.5)];

        expect(all.at(-1)).toBeCloseTo(2, 5);
        // from 0 to 2 in 0.6 seconds, with no jump on the way
        expect(largestStep(all)).toBeLessThan(0.11);
    });

    it("turns back to a clip that is still fading out", () => {
        const { a, b, blender, play } = figure();
        blender.fadeTo(b.play(), 0.4);
        const there = play(0.2);
        blender.fadeTo(a, 0.4);
        const all = [...there, ...play(0.5)];

        expect(all.at(-1)).toBeCloseTo(0, 5);
        expect(largestStep(all)).toBeLessThan(0.08);
    });

    it("changes at once without a fade, and keeps a clip that has played out on its last frame", () => {
        const { b, blender, play } = figure();
        b.setLoop(LoopOnce, 1).clampWhenFinished = true;
        blender.fadeTo(b.play(), 0);

        expect(play(1.5)).toEqual(Array(90).fill(1));
    });
});
