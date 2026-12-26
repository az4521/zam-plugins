import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./sfx.js", () => ({ Sfx: { muted: false } }));

const SECONDS = 0.4; // how long every recording lasts
let clock; // seconds since the start
let played; // what was started: { file, rate, volume, from, to }
let cardSound;
let joinLoop;

/** An AudioContext that plays nothing and writes down what it was asked to play. */
class FakeAudio {
    state = "running";
    destination = {};
    get currentTime() {
        return clock;
    }
    createGain() {
        const gain = { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} };
        return { gain, connect() {} };
    }
    async decodeAudioData(file) {
        return { duration: SECONDS, file };
    }
    createBufferSource() {
        const source = { playbackRate: { value: 1 } };
        let entry;
        source.connect = (gain) => (source.output = gain);
        source.start = (from) => {
            const rate = source.playbackRate.value;
            entry = { file: source.buffer.file, rate, volume: source.output.gain.value, from, to: from + SECONDS / rate };
            played.push(entry);
        };
        source.stop = (at) => (entry.to = at);
        return source;
    }
}

beforeEach(async () => {
    clock = 1;
    played = [];
    const gestures = {};
    vi.stubGlobal("window", { AudioContext: FakeAudio, addEventListener: (type, listener) => (gestures[type] = listener) });
    vi.stubGlobal("document", { hidden: false, addEventListener() {} });
    vi.stubGlobal("fetch", async (url) => ({ arrayBuffer: async () => url }));
    vi.spyOn(performance, "now").mockImplementation(() => clock * 1000);
    vi.resetModules();
    ({ cardSound, joinLoop } = await import("./audio.js"));
    gestures.pointerdown();
    await new Promise((resolve) => setTimeout(resolve)); // the recordings are decoded
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("joinLoop", () => {
    it("lets the end of a loop run on into its start, although the coding shaped the two differently", () => {
        const [start, length, fade] = [100, 1000, 50];
        // a wave that fits the loop five times, louder at the loop's end than at its start
        const wave = (i) => Math.sin((i / length) * 10 * Math.PI + 1);
        const samples = Float32Array.from({ length: 1200 }, (_, i) => wave(i - start) * (i < 600 ? 1 : 1.4));
        const largestStep = (list) => Math.max(...list.slice(1).map((x, i) => Math.abs(x - list[i])));
        const played = () => [...samples.slice(start + length - 100, start + length), ...samples.slice(start, start + 100)];
        expect(largestStep(played())).toBeGreaterThan(0.2); // it would click
        const before = samples.slice();
        joinLoop(samples, start, start + length, fade);
        expect(largestStep(played())).toBeLessThan(0.06);
        expect(samples.slice(0, start + length - fade)).toEqual(before.slice(0, start + length - fade));
    });
});

const TAKES = { hover: 3, pick: 4, putBack: 3, draw: 4, play: 3, discard: 3 }; // recordings of each step
const STEPS = Object.keys(TAKES);

describe("cardSound", () => {
    it("never plays the same recording of a step twice in a row, and plays all of them", () => {
        for (const step of STEPS) {
            played = [];
            for (let i = 0; i < 200; i++, clock++) cardSound(step, 500);
            const files = played.map((p) => p.file);
            expect(files).toHaveLength(200);
            expect(files.filter((file, i) => file === files[i - 1])).toEqual([]);
            expect(new Set(files).size).toBe(TAKES[step]);
        }
    });

    it("strays at most 6% from the pitch of the recording, both ways", () => {
        for (let i = 0; i < 500; i++, clock++) cardSound("pick");
        const rates = played.map((p) => p.rate);
        expect(Math.min(...rates)).toBeGreaterThanOrEqual(0.94);
        expect(Math.min(...rates)).toBeLessThan(0.96);
        expect(Math.max(...rates)).toBeLessThanOrEqual(1.06);
        expect(Math.max(...rates)).toBeGreaterThan(1.04);
    });

    it("lets every card of a quick burst be heard, but never more than three at once", () => {
        for (let i = 0; i < 60; i++, clock += 0.03) cardSound(STEPS[i % STEPS.length], 500);
        expect(played).toHaveLength(60);
        for (const { from } of played) expect(played.filter((p) => p.from <= from && p.to > from).length).toBeLessThanOrEqual(3);
    });

    it("sounds once for cards that do the same thing together", () => {
        for (let i = 0; i < 6; i++) cardSound("draw", 500);
        cardSound("putBack", 500);
        expect(played).toHaveLength(2);
    });

    it("is louder for a faster card", () => {
        for (const speed of [0, 300, 1000, 3000]) {
            cardSound("draw", speed);
            clock++;
        }
        const volumes = played.map((p) => p.volume);
        expect(volumes).toEqual([...volumes].sort((a, b) => a - b));
        expect(volumes[3]).toBeGreaterThan(volumes[0] * 1.5);
        expect(volumes[3]).toBeLessThanOrEqual(1);
    });
});
