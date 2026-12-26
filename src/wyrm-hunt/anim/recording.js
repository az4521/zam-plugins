// Clips as recordings: every bone's keys, thinned out and rounded. The dragon's clips, the
// Archer's reload and his grip are posed with inverse kinematics, which would freeze a phone for
// seconds while the board loads, so `run.mjs record` poses them once and saves them in clips.json,
// with where the dwarves' blows land (strikes.js). The dwarves' deaths (dwarf-falls.json) and the clips
// that the build downloads for them are recordings too. The game only reads them back.
//
// A recording is { duration, loop, tracks }, and each track { name, type, range, frames, values }: `frames`
// has the frames on which its keys lie, unless it has one key only, and `values` the numbers of all keys in a
// row, between -range and range as whole numbers of 16 bits. The two lists are base64 text in JSON, and arrays
// when they come from unpackRecording.
import * as THREE from "three";

/** The frames a second that a recording's keys lie on. */
export const FPS = 30;
/** The whole number that stands for a track's range. */
export const LARGEST = 32767;

/** How far a thinned-out track may stray from the one it came from: a rotation in radians, anything else in its own unit. */
export const SLACK = { rotation: 0.004, value: 0.0004 };
/** The same for the dwarves' clips and deaths: they hold long weapons, whose tips show it. */
export const DWARF_SLACK = { rotation: 0.0015, value: 0.0004 };

/**
 * The ranges are wider than the values, so that no key is finer than anyone can see and packs small (see
 * pack-recording.js): a rotation's numbers are rounded to 1/4096, others to about 1/8192 of the largest.
 */
const ROTATION_RANGE = 8;
const VALUE_ROOM = 4;

const TRACKS = { quaternion: THREE.QuaternionKeyframeTrack, vector: THREE.VectorKeyframeTrack, number: THREE.NumberKeyframeTrack };

function toBase64(array) {
    let text = "";
    for (const byte of new Uint8Array(array.buffer)) text += String.fromCharCode(byte);
    return btoa(text);
}

/** A recording's list as an array of the kind `Numbers`, whether it is one already or base64 text. */
export function numbersOf(list, Numbers) {
    if (typeof list !== "string") return list;
    const text = atob(list);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
    return new Numbers(bytes.buffer);
}

/** How far value `b` is from the one `u` of the way from `a` to `c`. */
function strayed(a, b, c, u) {
    if (a.length !== 4) return Math.max(...b.map((x, k) => Math.abs(x - (a[k] + (c[k] - a[k]) * u))));
    const between = new THREE.Quaternion().fromArray(a).slerp(new THREE.Quaternion().fromArray(c), u);
    return between.angleTo(new THREE.Quaternion().fromArray(b));
}

/** Which of a track's keys to keep, so that the others lie within `slack` of the way between them. */
function thin(times, values, slack) {
    const kept = [0];
    for (let from = 0; from < values.length - 1; ) {
        const reaches = (to) => {
            for (let k = from + 1; k < to; k++) if (strayed(values[from], values[k], values[to], (times[k] - times[from]) / (times[to] - times[from])) > slack) return false;
            return true;
        };
        let to = from + 1;
        while (to + 1 < values.length && reaches(to + 1)) to++;
        kept.push(to);
        from = to;
    }
    const isStill = kept.length === 2 && strayed(values[0], values[kept[1]], values[0], 0) < slack;
    return isStill ? [0] : kept;
}

/**
 * The rotations `keys` in whole numbers, `unit` to 1. A rotation and its negative are the same, so each has the sign that
 * brings it closer to the one before. The largest number of each is what the rounded others leave for it, which a packed
 * recording need not store.
 */
function roundRotations(keys, unit) {
    let before = [0, 0, 0, 1];
    return keys.flatMap((key) => {
        const sign = key.reduce((sum, x, c) => sum + x * before[c], 0) < 0 ? -1 : 1;
        before = key.map((x) => x * sign);
        const rounded = before.map((x) => Math.round(x * unit));
        const largest = before.reduce((most, x, c) => (Math.abs(x) > Math.abs(before[most]) ? c : most), 0);
        const left = rounded.reduce((sum, x, c) => (c === largest ? sum : sum - x * x), unit * unit);
        rounded[largest] = Math.sign(before[largest]) * Math.round(Math.sqrt(left));
        return rounded;
    });
}

/** Records `clip`, whose keys lie on frames, as plain JSON (see the top of this file). `slack` is how far it may stray. */
export function recordClip(clip, slack = SLACK) {
    const tracks = clip.tracks.map((track) => {
        const size = track.getValueSize();
        const all = Array.from(track.times, (_, k) => Array.from(track.values.slice(k * size, (k + 1) * size)));
        const kept = thin(track.times, all, size === 4 ? slack.rotation : slack.value);
        const keys = kept.map((k) => all[k]);
        const range = size === 4 ? ROTATION_RANGE : VALUE_ROOM * 2 ** Math.ceil(Math.log2(Math.max(1e-3, ...keys.flat().map(Math.abs))));
        const unit = LARGEST / range;
        const values = size === 4 ? roundRotations(keys, unit) : keys.flat().map((x) => Math.round(x * unit));
        const frames = Uint16Array.from(kept, (k) => Math.round(track.times[k] * FPS));
        return { name: track.name, type: track.ValueTypeName, range, ...(kept.length > 1 && { frames: toBase64(frames) }), values: toBase64(Int16Array.from(values)) };
    });
    return { duration: clip.duration, loop: !!clip.userData.loop, tracks };
}

/** The clip that recordClip recorded, under `name`. */
export function readClip(name, { duration, tracks }) {
    return new THREE.AnimationClip(
        name,
        duration,
        tracks.map(({ name: target, type, range, frames, values }) => {
            const on = frames ? numbersOf(frames, Uint16Array) : [0];
            const times = new Float32Array(on.length);
            for (let k = 0; k < on.length; k++) times[k] = on[k] / FPS;
            const whole = numbersOf(values, Int16Array);
            const numbers = new Float32Array(whole.length);
            for (let i = 0; i < whole.length; i++) numbers[i] = (whole[i] / LARGEST) * range;
            // rounding leaves a rotation a little longer or shorter than 1, which three.js takes for a part of the turn
            if (type === "quaternion")
                for (let i = 0; i < numbers.length; i += 4) {
                    const length = Math.sqrt(numbers[i] ** 2 + numbers[i + 1] ** 2 + numbers[i + 2] ** 2 + numbers[i + 3] ** 2);
                    for (let c = 0; c < 4; c++) numbers[i + c] /= length;
                }
            return new TRACKS[type](target, times, numbers);
        }),
    );
}
