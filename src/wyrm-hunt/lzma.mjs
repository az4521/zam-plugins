// LZMA, for the widget's script, models and animations: its stream is about a sixth smaller than
// gzip's. Browsers cannot unpack it by themselves, so the widget's loader carries decodeLzma,
// which takes less room than it saves many times over.

import { compressSync } from "@napi-rs/lzma/lzma";

/** A .lzma file starts with its settings, the dictionary's size and the data's length. */
const HEADER_LENGTH = 13;
/** The settings byte for lc = 3, lp = 0, pb = 2, the ones decodeLzma is written for. */
const SETTINGS = 0x5d;

/**
 * Compresses bytes to a raw LZMA stream for decodeLzma.
 *
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
export function encodeLzma(bytes) {
    const file = compressSync(bytes, { preset: 9 });
    if (file[0] !== SETTINGS) throw new Error(`the LZMA encoder used other settings (${file[0]}) than decodeLzma reads`);
    return file.subarray(HEADER_LENGTH);
}

/**
 * Decodes a stream from encodeLzma back into `length` bytes. `input` may go on after the stream.
 * Throws if the stream is damaged in a way that shows; the loader's checksum finds the rest.
 *
 * The widget's loader embeds this function's source, so it uses nothing from outside its body.
 *
 * The page runs this once, over a million bytes, while the player waits, so it is written for
 * speed on a phone:
 * - Reading a bit is written out in each of the four places that do it. As a function it would
 *   have to share `range` and `code` with its callers, and the engine allocates memory for each
 *   32-bit number that functions share.
 * - Only what is read most often has a place of its own. One loop reads all parts of a match, so
 *   the engine has soon seen every kind of number there. Code that runs rarely would surprise it
 *   later, and it would throw its optimised code away.
 * - decodeBlock decodes a few kilobytes per call, because the engine switches to faster code best
 *   between calls. Inside one long loop it would keep treating the numbers as values of any type.
 *
 * @param {Uint8Array} input
 * @param {number} length
 * @returns {Uint8Array}
 */
export function decodeLzma(input, length) {
    const BLOCK = 4096;
    const output = new Uint8Array(length);

    // The chance of being 0, of 2048, for each kind of bit; it adapts with every bit read. A number
    // of several bits has a tree of chances, where each bit's chance depends on those before it:
    // `node` starts at 1 and takes in the bits, and the tree's first entry is unused. The tables:
    //      0  is it a match? by state and position modulo 4
    //     48  has the match a new distance (0) or a repeated one? by state
    //     60  is it not the last distance? then not the 2nd last? not the 3rd last? each by state
    //     96  is a match at the last distance longer than one byte? by state and position modulo 4
    //    144  lengths of matches with a new distance: two bits choose the range, then come the
    //         ranges' trees, of 3 and 3 bits (by position modulo 4) and of 8 bits
    //    466  the same for repeated distances
    //    788  the distance's slot, a tree of 6 bits, by length
    //   1044  the low bits of near distances, by slot
    //   1172  the lowest 4 bits of far distances
    //   1188  literal bytes: 3 trees of 8 bits, by the top 3 bits of the byte before
    const chances = new Uint16Array(1188 + 8 * 0x300).fill(1024);

    // what decodeBlock keeps between calls; numbers from a typed array need no checks of their type
    const saved = new Int32Array(10);
    saved[0] = 5;
    saved[1] = -1;
    saved[2] = (input[1] << 24) | (input[2] << 16) | (input[3] << 8) | input[4];

    const decodeBlock = () => {
        let position = saved[0];
        // the range decoder's numbers are unsigned, but the engine is fastest with signed ones, so
        // they are stored as signed and `>>>` reads them
        let range = saved[1];
        let code = saved[2];
        let written = saved[3];
        // sums up the last few steps (literal, match, repeat)
        let state = saved[4];
        // the last four distances, each less 1
        let d0 = saved[5];
        let d1 = saved[6];
        let d2 = saved[7];
        let d3 = saved[8];
        let previous = saved[9];

        let at = 0;
        let chance = 0;
        let bound = 0;
        let node = 1;
        const stop = Math.min(length, written + BLOCK);
        while (written < stop) {
            const place = written & 3;
            let isLiteral = false;
            at = 4 * state + place;
            chance = chances[at];
            bound = Math.imul(range >>> 11, chance);
            if (code >>> 0 < bound >>> 0) {
                range = bound;
                chances[at] = chance + ((2048 - chance) >> 5);
                isLiteral = true;
            } else {
                range = (range - bound) | 0;
                code = (code - bound) | 0;
                chances[at] = chance - (chance >> 5);
            }
            if (range >>> 24 === 0) {
                range <<= 8;
                code = (code << 8) | input[position++];
            }
            if (isLiteral) {
                const table = 1188 + 0x300 * (previous >> 5);
                node = 1;
                // after a match, the byte that would have continued it predicts this one, until a bit differs
                if (state >= 7) {
                    let expected = output[written - d0 - 1];
                    let expectedBit = 0;
                    do {
                        expectedBit = (expected >> 7) & 1;
                        expected <<= 1;
                        at = table + ((1 + expectedBit) << 8) + node;
                        chance = chances[at];
                        bound = Math.imul(range >>> 11, chance);
                        if (code >>> 0 < bound >>> 0) {
                            range = bound;
                            chances[at] = chance + ((2048 - chance) >> 5);
                            node <<= 1;
                        } else {
                            range = (range - bound) | 0;
                            code = (code - bound) | 0;
                            chances[at] = chance - (chance >> 5);
                            node = (node << 1) | 1;
                        }
                        if (range >>> 24 === 0) {
                            range <<= 8;
                            code = (code << 8) | input[position++];
                        }
                    } while (node < 0x100 && expectedBit === (node & 1));
                }
                while (node < 0x100) {
                    at = table + node;
                    chance = chances[at];
                    bound = Math.imul(range >>> 11, chance);
                    if (code >>> 0 < bound >>> 0) {
                        range = bound;
                        chances[at] = chance + ((2048 - chance) >> 5);
                        node <<= 1;
                    } else {
                        range = (range - bound) | 0;
                        code = (code - bound) | 0;
                        chances[at] = chance - (chance >> 5);
                        node = (node << 1) | 1;
                    }
                    if (range >>> 24 === 0) {
                        range <<= 8;
                        code = (code << 8) | input[position++];
                    }
                }
                previous = node & 0xff;
                output[written++] = previous;
                state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
                continue;
            }

            // A match: each turn reads one tree, and `step` says which. A single bit is a tree too.
            let step = 0;
            let tree = 47 + state;
            let limit = 2;
            let lengths = 144;
            let which = 0;
            let count = 0;
            while (step >= 0) {
                node = 1;
                do {
                    at = tree + node;
                    chance = chances[at];
                    bound = Math.imul(range >>> 11, chance);
                    if (code >>> 0 < bound >>> 0) {
                        range = bound;
                        chances[at] = chance + ((2048 - chance) >> 5);
                        node <<= 1;
                    } else {
                        range = (range - bound) | 0;
                        code = (code - bound) | 0;
                        chances[at] = chance - (chance >> 5);
                        node = (node << 1) | 1;
                    }
                    if (range >>> 24 === 0) {
                        range <<= 8;
                        code = (code << 8) | input[position++];
                    }
                } while (node < limit);

                if (step === 0) {
                    // new distance or repeated one
                    if (node === 2) {
                        step = 3;
                        tree = 143;
                    } else {
                        step = 1;
                        lengths = 466;
                        tree = 59 + state;
                    }
                } else if (step === 1) {
                    // which of the last four distances
                    if (node === 3) which++;
                    if (node === 3 && which < 3) tree += 12;
                    else if (which === 0) {
                        step = 2;
                        tree = 95 + 4 * state + place;
                    } else {
                        const distance = which === 1 ? d1 : which === 2 ? d2 : d3;
                        if (which === 3) d3 = d2;
                        if (which >= 2) d2 = d1;
                        d1 = d0;
                        d0 = distance;
                        which = 0;
                        step = 3;
                        tree = 465;
                    }
                } else if (step === 2) {
                    // one byte at the last distance, or a length follows
                    if (node === 2) {
                        count = 1;
                        step = -1;
                    } else {
                        step = 3;
                        tree = 465;
                    }
                } else if (step === 3) {
                    // the length's range
                    if (node === 3) which++;
                    if (node === 3 && which < 2) tree++;
                    else {
                        step = 4;
                        tree = lengths + 2 + (which === 2 ? 64 : 32 * which + 8 * place);
                        limit = which === 2 ? 256 : 8;
                    }
                } else if (step === 4) {
                    // the length in its range
                    count = node - limit + 2 + 8 * which;
                    if (lengths === 466) step = -1;
                    else {
                        step = 5;
                        d3 = d2;
                        d2 = d1;
                        d1 = d0;
                        tree = 788 + 64 * (count < 6 ? count - 2 : 3);
                        limit = 64;
                    }
                } else if (step === 5) {
                    // the distance's slot: its top two bits and how many follow
                    const slot = node - 64;
                    if (slot < 4) {
                        d0 = slot;
                        step = -1;
                    } else {
                        let bits = (slot >> 1) - 1;
                        d0 = (2 | (slot & 1)) << bits;
                        tree = 1044 + d0 - slot;
                        if (slot >= 14) {
                            // the middle bits are 0 or 1 equally often and have no chances
                            let value = 0;
                            do {
                                range >>>= 1;
                                code = (code - range) | 0;
                                // -1 for a 0 bit, which takes the subtraction back
                                const mask = code >> 31;
                                code = (code + (range & mask)) | 0;
                                value = (value << 1) + 1 + mask;
                                if (range >>> 24 === 0) {
                                    range <<= 8;
                                    code = (code << 8) | input[position++];
                                }
                            } while (--bits > 4);
                            d0 += value << 4;
                            tree = 1172;
                        }
                        limit = 1 << bits;
                        step = 6;
                    }
                } else {
                    // the distance's low bits, which come lowest first
                    let low = 0;
                    do {
                        low = (low << 1) | (node & 1);
                        node >>= 1;
                    } while (node > 1);
                    d0 += low;
                    step = -1;
                }
            }
            state = lengths === 144 ? (state < 7 ? 7 : 10) : state < 7 ? (count === 1 ? 9 : 8) : 11;

            if (d0 >>> 0 >= written || count > length - written) throw new Error("the packed data is damaged");
            const end = written + count;
            let from = written - d0 - 1;
            do output[written++] = output[from++];
            while (written < end);
            previous = output[written - 1];
        }

        saved[0] = position;
        saved[1] = range;
        saved[2] = code;
        saved[3] = written;
        saved[4] = state;
        saved[5] = d0;
        saved[6] = d1;
        saved[7] = d2;
        saved[8] = d3;
        saved[9] = previous;
    };
    while (saved[3] < length) decodeBlock();

    // past the input's end the decoder reads zeros
    if (saved[0] > input.length) throw new Error("the packed data is damaged");
    return output;
}
