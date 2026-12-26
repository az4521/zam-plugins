import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { IMPACTS, effectMethods } from "./effects.js";
import { MOST_PARTICLES, PARTICLES, Particles } from "./effects-particles.js";

const motion = vi.hoisted(() => ({ isLess: false }));
vi.mock("../motion.js", () => ({ lessMotion: () => motion.isLess }));

/** A pool with `impact` as the board has it. */
function board() {
    return { particles: new Particles(), impact: effectMethods.impact };
}
const AT = new THREE.Vector3(1, 0.6, -2);
const TOWARD = new THREE.Vector3(0, 0, 1);
const { blood, dust, stone } = PARTICLES;

/** The place of every particle in the pool, as [x, y, z]. */
const places = ({ count, data }) => Array.from({ length: count }, (_, i) => [...data.subarray(i * 16, i * 16 + 3)]);

describe("Particles", () => {
    it("never holds more than its most, and lets the new ones in", () => {
        const { particles } = board();
        for (let i = 0; i < MOST_PARTICLES; i++) particles.add(dust, 1, 1, 0, 0, 0, 0, 0, 0);
        particles.step(0.3);

        for (let i = 0; i < 50; i++) particles.add(dust, 1, 1, 9, 0, 0, 0, 0, 0);

        expect(particles.count).toBe(MOST_PARTICLES);
        expect(places(particles).filter(([x]) => x === 9)).toHaveLength(50);
    });

    it("lets go of each when its life is over, and of nothing else", () => {
        const { particles } = board();
        for (let i = 0; i < 20; i++) particles.add({ ...dust, life: i % 2 ? [1, 1] : [2, 2] }, 1, 1, i, 0, 0, 0, 0, 0);

        particles.step(1.5);

        const left = places(particles).map(([x]) => x);
        expect(left.sort((a, b) => a - b)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
    });

    it("stops drawing once nothing flies", () => {
        const { particles } = board();
        particles.add(stone, 1, 1, 0, 1, 0, 0, 0, 0);
        particles.step(0.1);
        const drawn = particles.mesh.visible;

        particles.step(10);

        expect(drawn).toBe(true);
        expect(particles.mesh.visible).toBe(false);
    });

    it("keeps stones above the ground, and brings them to rest on it", () => {
        const { particles } = board();
        for (let i = 0; i < 20; i++) particles.add({ ...stone, life: [5, 5] }, 1, 1, 0, 0.5, 0, 1.5, 1, -0.5);
        let lowest = Infinity;

        for (let i = 0; i < 180; i++) {
            particles.step(1 / 60);
            lowest = Math.min(lowest, ...places(particles).map(([, y]) => y));
        }
        const before = places(particles);
        particles.step(1 / 60);

        expect(lowest).toBeGreaterThan(0);
        places(particles).forEach((place, i) => place.forEach((x, axis) => expect(x).toBeCloseTo(before[i][axis], 3)));
    });
});

describe("the camera's shake", () => {
    it("stops as soon as it is turned off", () => {
        let canShake = true;
        const here = { ...effectMethods, options: { canShake: () => canShake } };
        here.shakeCamera(0.05, 1);
        const before = here.stepShake(0.02).length();

        canShake = false;
        const after = here.stepShake(0.02);
        canShake = true;

        expect(before).toBeGreaterThan(0);
        expect(after).toBe(null);
        expect(here.stepShake(0.02)).toBe(null);
    });
});

describe("IMPACTS", () => {
    it.each(Object.keys(IMPACTS))("%s: its parts are gone within 3 seconds, wherever it lands", (name) => {
        const here = board();
        here.impact(name, AT, TOWARD);
        here.particles.step(1 / 60);
        expect(here.particles.count).toBeGreaterThan(0);

        for (let i = 0; i < 180; i++) here.particles.step(1 / 60);

        expect(here.particles.count).toBe(0);
    });

    describe("for less motion", () => {
        afterEach(() => (motion.isLess = false));

        it.each(Object.keys(IMPACTS))("%s: less than half as much flies, but something, and nothing flashes", (name) => {
            const flying = (share) => {
                const here = board();
                here.impact(name, AT, TOWARD, share);
                const { count, data } = here.particles;
                return { count, largest: Math.max(...Array.from({ length: count }, (_, i) => data[i * 16 + 3])) };
            };
            const all = flying();
            motion.isLess = true;
            const fewer = flying();

            // also where only a part of it flies
            expect(flying(0.4).count).toBeGreaterThan(0);
            expect(fewer.count).toBeLessThan(all.count / 2);
            // the flash is by far the largest thing that a guard sends off
            if (IMPACTS[name].some(({ kind }) => kind === PARTICLES.flash)) expect(fewer.largest).toBeLessThan(PARTICLES.flash.size[0]);
        });
    });

    it("hide: the scales fly out past a dwarf who strikes from between the dragon and the camera, to either side of him", () => {
        /** Half as wide as the broadest of them is, in metres. */
        const HALF_WIDTH = 0.4;
        const { scale } = PARTICLES;
        for (let blow = 0; blow < 20; blow++) {
            const here = board();
            for (let n = 0; n < blow; n++) here.particles.between([0, 1]);
            here.impact("hide", AT, TOWARD);
            const shape = (i) => here.particles.data[i * 16 + 12];

            for (let f = 0; f < 9; f++) here.particles.step(1 / 60);

            const aside = places(here.particles).filter((_, i) => shape(i) === scale.shape).map(([x]) => x - AT.x);
            expect(aside.length).toBeGreaterThan(10);
            expect(aside.filter((x) => Math.abs(x) > HALF_WIDTH).length / aside.length).toBeGreaterThan(1 / 3);
            for (const side of [-1, 1]) expect(Math.max(...aside.map((x) => side * x))).toBeGreaterThan(HALF_WIDTH);
        }
    });

    it("lets blood stay a few small drops", () => {
        for (const [name, parts] of Object.entries(IMPACTS))
            for (const { kind, count, larger = 1 } of parts)
                if (kind === blood) {
                    expect(count, name).toBeLessThan(20);
                    expect(kind.size[1] * kind.grows * larger, name).toBeLessThan(0.04);
                }
    });

    it("has room for the most that happens at once: all three dwarves strike and hop back from a landing dragon", () => {
        const sum = (name) => IMPACTS[name].reduce((all, { count }) => all + count, 0);

        expect(3 * (sum("hide") + sum("hops")) + sum("touchdown")).toBeLessThanOrEqual(MOST_PARTICLES);
    });
});
