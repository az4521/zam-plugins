// Packs recorded clips (clips.json, dwarf-falls.json and the dwarves' own clips) into less than half
// of what they take compressed. The build packs them, and the widget unpacks them as it starts.
//
// Every number is guessed from what came before it, and only how far off the guess was is written, in as
// few bits as such misses usually need (see number-coder.js). A bone mostly goes on as it moved between its
// last keys, and a joint that bends like a hinge moves its numbers together. Clips that begin alike, or
// come back to where they began, say so. The rest of the recording, names and tables, is small.
//
// One function packs and unpacks (see RecordingCoder), so the two cannot disagree. All its guesses are made with
// whole numbers, + - * / and square roots, which every browser rounds alike.
import { NumberReader, PLACES } from "../number-coder.js";
import { NumberWriter } from "../number-writer.mjs";
import { LARGEST, numbersOf } from "./recording.js";

/** What a value of the JSON is. */
const WHOLE = 0;
const TEXT = 1;
const LIST = 2;
const OBJECT = 3;
const TRACK = 4;
/** Whole numbers from here on are written as text. */
const MOST = 2 ** 20;

/** The kinds of numbers there are (see NumberCoder): a number is written by what is known about its guess. */
let kinds = 0;
const kindsFor = (count) => (kinds += count) - count;
const SHAPE = kindsFor(5);
const COUNT = kindsFor(1);
const TABLE = kindsFor(3);
const NAME = kindsFor(1);
/** Letters: one of 128, by the letter before, which makes 128 questions for each of those. */
const LETTER = kindsFor((128 * 128) / PLACES);
const LAST_FRAME = kindsFor(1);
/** Yes or no, by the size of a key: is the track still, and are its keys the ones it had in the clip before, or its first one? */
const SAME = kindsFor(1);
/** Whether there is a key on a frame, by how many frames the last one is back and how far that was from its own last. */
const FRAME = kindsFor(1);
const FIRST_KEY = kindsFor(2);
const LARGEST_LEFT = kindsFor(1);
/** How many sizes of misses are told apart. */
const SIZES = 20;
const MISS = kindsFor(2 * 3 * 3 * SIZES);

/** How many numbers make a key. */
const KEY_SIZES = { quaternion: 4, vector: 3, number: 1 };

const shapeOf = (value) => (Number.isInteger(value) && Math.abs(value) < MOST ? WHOLE : value === null || typeof value !== "object" ? TEXT : Array.isArray(value) ? LIST : value.values && KEY_SIZES[value.type] ? TRACK : OBJECT);

/** Whether a gap between keys is short, middling or long. */
const gapSize = (gap) => (gap > 3 ? 2 : gap > 1 ? 1 : 0);

/**
 * Goes through a recording and hands each part to `coder`, a NumberWriter or a NumberReader. A writer needs
 * the recording as `given`; a reader leaves it out. Both return the recording, with its lists as arrays.
 */
class RecordingCoder {
    constructor(coder) {
        this.coder = coder;
        /** The names and other texts so far. */
        this.texts = [];
        /** Each track as it was in the last clip that had it, by name, with how far off its guesses are of late. */
        this.tracks = new Map();
        this.lastFrame = 0;
    }

    /** Any value. `like` is one that it may resemble. */
    value(given, like) {
        const shape = this.coder.number(SHAPE + (like === undefined ? TEXT : shapeOf(like)), shapeOf(given));
        if (shape === WHOLE) return this.whole(TABLE, given, like);
        if (shape === TEXT) return JSON.parse(this.text(JSON.stringify(given), JSON.stringify(like)));
        if (shape === LIST) return this.list(given, like);
        if (shape === TRACK) return this.track(given, like);
        const keys = JSON.parse(this.text(given && JSON.stringify(Object.keys(given)), like && JSON.stringify(Object.keys(like))));
        const out = {};
        let before;
        for (const key of keys) before = out[key] = this.value(given?.[key], like?.[key] ?? before);
        return out;
    }

    whole(kind, given, like) {
        const guess = Number.isInteger(like) ? like : 0;
        return guess + this.coder.signed(kind, given - guess);
    }

    list(given, like) {
        const out = [];
        const count = this.coder.number(COUNT, given?.length);
        for (let i = 0; i < count; i++) {
            const before = out[i - 1];
            // the numbers of a short list differ in what they mean, and a table's rows are like the row before
            const goesOn = Array.isArray(before) || (Number.isInteger(before) && count > 3);
            const near = goesOn ? before : (like?.[i] ?? before);
            out.push(this.value(given?.[i], near));
        }
        return out;
    }

    /** A text without line breaks: the same as `like`, or one that there was, or a new one. */
    text(given, like) {
        const { coder, texts } = this;
        const known = coder.number(NAME, given === like ? 0 : texts.indexOf(given) + 2);
        if (known === 0) return like;
        if (known > 1) return texts[known - 2];
        let text = "";
        for (let i = 0, letter = 0; ; i++) {
            const places = LETTER * PLACES + letter * 128;
            const next = given && i < given.length ? given.charCodeAt(i) : 0;
            let read = 1;
            for (let bit = 6; bit >= 0; bit--) read = (read << 1) | coder.bit(places + read, (next >> bit) & 1);
            letter = read & 127;
            if (!letter) break;
            text += String.fromCharCode(letter);
        }
        texts.push(text);
        return text;
    }

    track(given, like) {
        // the bone, and which part of it
        const [bone, part] = [0, 1].map((k) => this.text(given?.name.split(".")[k], like?.name.split(".")[k]));
        const name = `${bone}.${part}`;
        const type = this.text(given?.type, like?.type);
        const range = this.value(given?.range, like?.range);
        const size = KEY_SIZES[type];
        const keys = given && { frames: given.frames ? numbersOf(given.frames, Uint16Array) : [0], values: numbersOf(given.values, Int16Array) };
        if (keys && (keys.frames[0] !== 0 || keys.frames.some((frame, k) => k && frame <= keys.frames[k - 1]))) throw new Error(`${name} does not start on frame 0 and go on from there`);
        const isStill = this.coder.bit(SAME * PLACES + size, keys && keys.frames.length === 1 ? 1 : 0);
        const lastFrame = isStill ? 0 : (this.lastFrame += this.coder.signed(LAST_FRAME, keys ? keys.frames[keys.frames.length - 1] - this.lastFrame : 0));
        const { frames, values } = this.keys(keys, size, LARGEST / range, lastFrame, name);
        return { name, type, range, ...(!isStill && { frames }), values };
    }

    /** A track's keys, of `size` numbers each, up to the one on `lastFrame`. `unit` is the whole number that stands for 1. */
    keys(given, size, unit, lastFrame, name) {
        const { coder } = this;
        const isRotation = size === 4;
        const frames = new Uint16Array(lastFrame + 1);
        const values = new Int16Array(frames.length * size);
        const before = this.tracks.get(name);
        // by which number of a key it is: how far off its guesses were, on the whole and the last time, in sixteenths
        const usual = before ? before.usual : new Int32Array(4).fill(320);
        const last = before ? before.last : new Int32Array(4).fill(320);

        /** Whether the key at `k` is the one that starts at `from` in `list`. */
        const isSame = (kind, k, list, from) => {
            let same = 1;
            if (given) for (let c = 0; c < size; c++) if (given.values[k * size + c] !== list[from + c]) same = 0;
            if (!coder.bit(SAME * PLACES + 8 * kind + size, same)) return false;
            for (let c = 0; c < size; c++) values[k * size + c] = list[from + c];
            return true;
        };

        let k = 0;
        // as long as the keys are the ones the track had in the clip before
        if (before) {
            for (let on = 1; on && k < before.frames.length && before.frames[k] <= lastFrame; ) {
                const frame = before.frames[k];
                let same = 1;
                if (given) {
                    if (given.frames[k] !== frame) same = 0;
                    for (let c = 0; c < size; c++) if (given.values[k * size + c] !== before.values[k * size + c]) same = 0;
                }
                on = coder.bit(SAME * PLACES + 16 + 8 * Math.min(k, 3) + size, same);
                if (!on) break;
                for (let c = 0; c < size; c++) values[k * size + c] = before.values[k * size + c];
                frames[k++] = frame;
                if (frame === lastFrame) break;
            }
        }

        for (; k === 0 || frames[k - 1] < lastFrame; k++) {
            const at = k * size;
            const from = k ? frames[k - 1] : 0;
            const lastGap = k > 1 ? from - frames[k - 2] : 1;
            const gap = k ? this.gap(given && given.frames[k] - from, lastFrame - from, lastGap) : 0;
            frames[k] = from + gap;
            if (k && frames[k] === lastFrame) {
                if (isSame(6, k, values, 0)) continue;
                if (before && isSame(7, k, before.values, before.values.length - size)) continue;
            }

            // the largest number of a rotation follows from the others
            let largest = -1;
            if (isRotation) {
                const nearest = k ? values : before ? before.values : null;
                const start = k ? at - 4 : 0;
                largest = 3;
                if (nearest) for (let c = 0; c < 3; c++) if (Math.abs(nearest[start + c]) > Math.abs(nearest[start + largest])) largest = c;
            }
            const pace = k > 1 ? Math.min(3, gap / lastGap) : 0;
            const paceBefore = k > 2 ? Math.min(3, gap / (frames[k - 2] - frames[k - 3])) : 0;
            let left = unit * unit;
            // how much further than guessed the numbers so far went along the last move
            let further = 0;
            let along = 100;
            for (let c = 0, nth = 0; c < size; c++) {
                if (c === largest) continue;
                let guess;
                let kind;
                if (k) {
                    const here = values[at - size + c];
                    const move = k > 1 ? (here - values[at - 2 * size + c]) * pace : 0;
                    const moveBefore = k > 2 ? (values[at - 2 * size + c] - values[at - 3 * size + c]) * paceBefore : 0;
                    // springs swing back
                    const usualMove = 1.2 * move - 0.5 * moveBefore;
                    guess = here + Math.round(usualMove + move * Math.max(-3, Math.min(3, further / along)));
                    const expected = 2 * usual[c] + last[c];
                    kind = MISS + (((isRotation ? 0 : 3) + nth) * 3 + gapSize(gap)) * SIZES + Math.min(SIZES - 1, 32 - Math.clz32(expected));
                    const value = guess + coder.signed(kind, given ? given.values[at + c] - guess : 0);
                    values[at + c] = value;
                    further += (value - here - usualMove) * move;
                    along += move * move;
                    last[c] = 16 * Math.abs(value - guess);
                    usual[c] += (last[c] - usual[c]) >> 2;
                } else {
                    guess = before ? before.values[c] : 0;
                    values[c] = guess + coder.signed(FIRST_KEY + (before ? 1 : 0), given ? given.values[c] - guess : 0);
                }
                left -= values[at + c] * values[at + c];
                nth++;
            }
            if (isRotation) {
                const size0 = Math.round(Math.sqrt(Math.max(0, left)));
                const isNegative = k ? values[at - 4 + largest] < 0 : before ? before.values[largest] < 0 : false;
                const guess = isNegative ? -size0 : size0;
                values[at + largest] = guess + coder.signed(LARGEST_LEFT, given ? given.values[at + largest] - guess : 0);
            }
        }
        const track = { frames: frames.slice(0, k), values: values.slice(0, k * size), usual, last };
        this.tracks.set(name, track);
        return track;
    }

    /** How many frames after the last key the next one comes: at most `most`, and so many without being asked. */
    gap(given, most, lastGap) {
        const places = FRAME * PLACES + 16 * (lastGap > 4 ? 3 : lastGap > 2 ? 2 : lastGap - 1);
        let gap = 1;
        while (gap < most && !this.coder.bit(places + Math.min(gap, 15), given === gap ? 1 : 0)) gap++;
        return gap;
    }
}

/** Packs `recording`, any JSON with recorded tracks in it (see recording.js), in plain letters. */
export function packRecording(recording) {
    if (/[^\x20-\x7e]/.test(JSON.stringify(recording))) throw new Error("a recording can hold plain letters only");
    const writer = new NumberWriter(kinds);
    new RecordingCoder(writer).value(recording);
    return writer.finish();
}

/** The recording that packRecording packed, with the lists of its tracks as arrays. */
export const unpackRecording = (packed) => new RecordingCoder(new NumberReader(packed, kinds)).value();
