import { Bone, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HANGING, Pendulum, Sway } from "./sway.js";

const motion = vi.hoisted(() => ({ isLess: false }));
vi.mock("../motion.js", () => ({ lessMotion: () => motion.isLess }));

const NAMES = Object.keys(HANGING);

/** Hangs one of HANGING from a bone and swings it for `seconds`, `fps` frames a second, while `move(bone, t)` moves the bone. Calls `see(pendulum, t)` after each frame. */
function play(name, seconds, move, { fps = 60, see = () => {} } = {}) {
    const bone = new Bone();
    const pendulum = new Pendulum(bone, new Vector3(), HANGING[name]);
    for (let f = 0; f <= Math.round(seconds * fps); f++) {
        move(bone, f / fps);
        bone.updateWorldMatrix(true, false);
        pendulum.swing(1 / fps);
        see(pendulum, f / fps);
    }
    return pendulum;
}

/** Runs along `axis` from 0.2 s on, for a second, 2 units a second, `way` 1 or -1. */
const run = (axis, way = 1) => (bone, t) => (bone.position[axis] = 2 * way * Math.min(1, Math.max(0, t - 0.2)));

describe("Pendulum", () => {
    it("trails behind a sideways start, swings on past a stop, and hangs still again", () => {
        const swung = [];
        const skirt = play("skirt", 4, run("x"), { see: ({ aside }, t) => swung.push([t, aside]) });
        const during = (from, to) => swung.filter(([t]) => t > from && t < to).map(([, aside]) => aside);

        expect(Math.min(...during(0.2, 0.5))).toBeLessThan(-0.1);
        expect(Math.max(...during(1.2, 1.5))).toBeGreaterThan(0.1);
        expect(skirt.aside).toBeCloseTo(0, 2);
        expect(skirt.isSwinging).toBe(false);
    });

    it("swings the beard ahead and the net behind him, never into him, however he is thrown about", () => {
        const shaken = (bone, t) => {
            bone.position.set(0.3 * Math.sin(t * 19), 0.1 * Math.sin(t * 31), 0.4 * Math.sin(t * 13));
            bone.rotation.set(0.5 * Math.sin(t * 11), t * 3, 0.3 * Math.sin(t * 17));
        };
        const reached = { beard: 0, net: 0 };
        for (const name of ["beard", "net"])
            play(name, 6, shaken, {
                see: ({ forward }) => {
                    const away = name === "beard" ? forward : -forward;
                    expect(away).toBeGreaterThanOrEqual(-1e-9);
                    reached[name] = Math.max(reached[name], away);
                },
            });

        expect(reached.beard).toBeGreaterThan(0.2);
        expect(reached.net).toBeGreaterThan(0.2);
    });

    it.each(NAMES)("does not swing the %s of one who was put on another hex", (name) => {
        const put = (bone, t) => bone.position.set(t < 0.5 ? 0 : 1.7, 0, 0);

        play(name, 1, put, {
            see: ({ aside, isSwinging }) => {
                expect(aside).toBeCloseTo(0, 9);
                expect(isSwinging).toBe(false);
            },
        });
    });

    it.each(NAMES)("counts the %s of one who only breathes as still, so he can skip his updates", (name) => {
        const breathe = (bone, t) => bone.rotation.set(0.05 * Math.sin(t * 2), 0, 0);

        play(name, 6, breathe, { see: ({ isSwinging }) => expect(isSwinging).toBe(false) });
    });

    it.each(NAMES)("lets the %s of one who lies on the ground lie", (name) => {
        const lying = (bone, t) => {
            bone.rotation.x = -Math.PI / 2;
            bone.position.x = 0.3 * Math.sin(t * 9);
        };

        const { forward, aside } = play(name, 1, lying);

        expect(forward).toBeCloseTo(0, 9);
        expect(aside).toBeCloseTo(0, 9);
    });

    it("swings alike at 30, 60 and 144 frames a second", () => {
        const at = (fps) => {
            const swung = [];
            play("skirt", 2, run("x"), { fps, see: ({ aside }, t) => swung.push([t, aside]) });
            return [0.4, 0.8, 1.4].map((when) => swung.reduce((best, now) => (Math.abs(now[0] - when) < Math.abs(best[0] - when) ? now : best))[1]);
        };
        const [slow, usual, fast] = [30, 60, 144].map(at);

        usual.forEach((aside, k) => {
            expect(Math.abs(slow[k] - aside)).toBeLessThan(0.06);
            expect(Math.abs(fast[k] - aside)).toBeLessThan(0.06);
        });
    });

    it("meets what is in its way and stays behind it", () => {
        const bone = new Bone();
        const beard = new Pendulum(bone, new Vector3(), HANGING.beard);
        let furthest = 0;
        for (let f = 0; f < 120; f++) {
            // he stops short, and his beard swings ahead against his arm
            bone.position.z = 2 * Math.min(0.5, f / 60);
            bone.updateWorldMatrix(true, false);
            beard.swing(1 / 60, 1, 0.1);
            furthest = Math.max(furthest, beard.forward);
        }

        expect(furthest).toBeCloseTo(0.1, 9);
    });

    it("keeps a beard still that an arm holds against his chest", () => {
        const bone = new Bone();
        const beard = new Pendulum(bone, new Vector3(), HANGING.beard);
        for (let f = 0; f < 60; f++) {
            bone.position.x = 0.2 * Math.sin(f / 3);
            bone.updateWorldMatrix(true, false);
            beard.swing(1 / 60, 1, 0);

            expect(beard.aside).toBeCloseTo(0, 9);
        }
    });

    it("keeps the net's stones below his shoulders as he leans into a run", () => {
        const lean = 0.6;
        let highest = 0;
        play("net", 1.5, (bone, t) => {
            run("z")(bone, t);
            bone.rotation.x = lean * Math.min(1, Math.max(0, t - 0.1) / 0.2);
        }, { see: ({ forward, bone }) => (highest = Math.max(highest, bone.rotation.x - forward)) });

        expect(highest).toBeGreaterThan(lean);
        expect(highest).toBeLessThan(1);
    });
});

describe("Sway, for less motion", () => {
    afterEach(() => (motion.isLess = false));

    /** The bones that Sway asks for, and a net on his back. */
    function dwarf() {
        const bones = Object.fromEntries(["hips", "chest", "beard", "skirt", "lowerarml", "lowerarmr", "handslotl", "handslotr"].map((name) => [name, new Bone()]));
        bones.hips.add(bones.chest, bones.skirt);
        bones.chest.add(bones.beard, bones.lowerarml, bones.lowerarmr);
        bones.lowerarml.add(bones.handslotl);
        bones.lowerarmr.add(bones.handslotr);
        bones.hips.position.y = 0.5;
        bones.chest.position.y = 0.3;
        bones.lowerarml.position.x = 0.4;
        bones.lowerarmr.position.x = -0.4;
        return { bones, net: { visible: true, morphTargetInfluences: [0, 0, 0] } };
    }

    /** Runs him sideways and stops him, and returns how far his beard, skirt and net swing at most; `isLess(t)` says whether he asks for less motion then. */
    function run(isLess, from = 0) {
        const { bones, net } = dwarf();
        const sway = new Sway(bones, net);
        let most = 0;
        for (let f = 0; f < 90; f++) {
            const t = f / 60;
            motion.isLess = isLess(t);
            bones.hips.position.x = 2 * Math.min(0.6, Math.max(0, t - 0.2));
            bones.hips.updateMatrixWorld(true);
            sway.swing(1 / 60);
            if (t >= from) for (const { forward, aside } of sway.all) most = Math.max(most, Math.abs(forward), Math.abs(aside));
        }
        return { most, net, isSwinging: sway.isSwinging };
    }

    it("nothing swings, however he moves", () => {
        expect(run(() => false).most).toBeGreaterThan(0.1);
        expect(run(() => true)).toMatchObject({ most: 0, isSwinging: false });
    });

    it("what swings hangs still as soon as he asks for it", () => expect(run((t) => t >= 0.4, 0.4).most).toBe(0));

    it("the net still stays off his base when he crouches", () => {
        const { bones, net } = dwarf();
        const sway = new Sway(bones, net);
        motion.isLess = true;
        bones.hips.position.y = 0.2;
        bones.hips.updateMatrixWorld(true);

        sway.swing(1 / 60);

        expect(net.morphTargetInfluences[2]).toBeGreaterThan(0.05);
    });
});
