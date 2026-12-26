import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { packRecording, unpackRecording } from "./pack-recording.js";
import { numbersOf, readClip, recordClip } from "./recording.js";

const readJson = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const roundTrip = (recording) => unpackRecording(packRecording(recording));
const toBase64 = (array) => Buffer.from(array.buffer).toString("base64");

/** `value` as unpackRecording gives it back: its tracks' lists are arrays. */
function withArrays(value) {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(withArrays);
    const { frames, values } = value;
    if (values) return { ...value, ...(frames && { frames: numbersOf(frames, Uint16Array) }), values: numbersOf(values, Int16Array) };
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, withArrays(inner)]));
}

/** A track with `values` on every second frame, or a single key. */
const trackOf = (name, type, size, values) => ({
    name,
    type,
    range: 1,
    ...(values.length > size && { frames: toBase64(Uint16Array.from({ length: values.length / size }, (_, k) => 2 * k)) }),
    values: toBase64(Int16Array.from(values)),
});

describe("packRecording and unpackRecording", () => {
    it.each(["./clips.json", "./dwarf-falls.json"])("give %s back exactly", (name) => {
        const recording = readJson(name);

        expect(roundTrip(recording)).toEqual(withArrays(recording));
    });

    it("keep the largest steps a 16-bit number can take, and rotations that are none", () => {
        const wild = [32767, -32768, 32767, 0, -32768, 32767, 0, 0, 32767, 32767, 32767, 32767, -32768, -32768, -32768, -32768];
        const tracks = [trackOf("hips.quaternion", "quaternion", 4, wild), trackOf("hips.position", "vector", 3, wild.slice(0, 15)), trackOf("string.pull", "number", 1, wild)];
        const recording = [{ duration: 1, tracks }, { duration: 1, tracks: tracks.toReversed() }];

        expect(roundTrip(recording)).toEqual(withArrays(recording));
    });

    it("keep names, numbers and tables as they are", () => {
        const recording = { name: "Spine001", empty: "", lists: [[], [1, -2, 300000, 4], [0.5, 1], [[7, 0], [9, 1]]], far: 1e9, times: [0, 0.033], loop: true, range: null };

        expect(roundTrip(recording)).toEqual(recording);
    });

    it("refuse what they could not give back", () => {
        const late = { ...trackOf("hips.position", "vector", 3, [1, 2, 3, 4, 5, 6]), frames: toBase64(Uint16Array.of(1, 2)) };

        expect(() => packRecording({ name: "Zwölf" })).toThrow(/plain letters/);
        expect(() => packRecording({ tracks: [late] })).toThrow(/frame 0/);
    });

    it("read a packed recording that lies inside a larger buffer", () => {
        const recording = readJson("./dwarf-falls.json");
        const packed = packRecording(recording);
        const larger = new Uint8Array(packed.length + 13);
        larger.set(packed, 13);

        expect(unpackRecording(larger.subarray(13))).toEqual(withArrays(recording));
    });

    it("play the same as the recording that was packed", () => {
        const { reload } = readJson("./clips.json");

        expect(readClip("Reload", roundTrip(reload)).tracks).toEqual(readClip("Reload", reload).tracks);
    });
});

describe("recordClip", () => {
    it("keeps a turning bone within its slack, whichever sign its rotations have", () => {
        const times = Array.from({ length: 31 }, (_, f) => f / 30);
        const turns = times.map((t) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5 * Math.sin(4 * t), t, 0)));
        const values = turns.flatMap((q, k) => q.toArray().map((x) => (k % 3 ? x : -x)));
        const slack = 0.004;
        const clip = new THREE.AnimationClip("turn", 1, [new THREE.QuaternionKeyframeTrack("hips.quaternion", times, values)]);
        const recording = recordClip(clip, { rotation: slack, value: 0 });

        const track = readClip("turn", recording).tracks[0];
        for (let k = 0; k < track.times.length; k++) expect(Math.hypot(...track.values.slice(4 * k, 4 * k + 4))).toBeCloseTo(1, 6);
        const at = track.createInterpolant();
        const strayed = times.map((t, k) => new THREE.Quaternion().fromArray(at.evaluate(t)).normalize().angleTo(turns[k]));
        expect(track.times.length).toBeLessThan(times.length);
        // rounding adds a little
        expect(Math.max(...strayed)).toBeLessThan(slack + 0.001);
    });
});
