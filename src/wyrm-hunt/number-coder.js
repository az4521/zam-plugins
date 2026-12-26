// Writes numbers in as few bits as their neighbours let them take, for the models and the recorded
// clips (see models/pack-model.mjs and anim/pack-recording.js): better than LZMA, which knows only bytes.
//
// It is an adaptive binary range coder. Every number becomes a row of yes-or-no questions, and each
// question has a place in two lists of chances that learn how often the answer was yes, one fast and one slowly. A likely answer takes
// a small part of a bit.
//
// Packing and unpacking run the same code: `coder.signed(place, x)` writes x and returns it when
// `coder` is a NumberWriter (number-writer.mjs), and when it is a NumberReader it ignores x and returns
// the number that was written there. So a file's format is one function that both sides call.

/** The places that number() and signed() need for the numbers of one kind. */
export const PLACES = 128;
/** Within them: how many bits a number has, then its first bits after the leading one, by that count; the last place is its sign's. */
const LEADING = 24;
const SIGN = PLACES - 1;
/** A number has fewer bits than this. */
export const MOST_BITS = 24;

/** What packing and unpacking share: how numbers become questions. */
export class NumberCoder {
    /** @param {number} kinds how many kinds of numbers are told apart; kind k has the places from k * PLACES */
    constructor(kinds) {
        // each chance is the mean of one that learns fast and one that learns slowly, of 65536. At a new place both
        // learn faster still: below the slow one, in the last 16 bits, is how many answers the place has had, up to 63
        this.fast = new Uint16Array(kinds * PLACES).fill(32768);
        this.slow = new Int32Array(kinds * PLACES).fill(32768 << 16);
    }

    /** A whole number from 0 on, of fewer than MOST_BITS bits. */
    number(kind, value) {
        const start = kind * PLACES;
        // 0 has 0 bits, 1 has 1, 2 and 3 have 2
        const length = 32 - Math.clz32(value);
        let bits = 0;
        while (bits < MOST_BITS - 1 && this.bit(start + bits, bits < length ? 1 : 0)) bits++;
        if (bits < 2) return bits;
        let read = 1;
        let left = bits - 1;
        // only the first two bits after the leading one are worth learning
        while (left > 0 && read < 4) {
            left--;
            read = (read << 1) | this.bit(start + LEADING + 4 * bits + read, (value >> left) & 1);
        }
        for (let count; left > 0; read = (read << count) | this.evenBits(count, (value >> left) & ((1 << count) - 1))) {
            count = Math.min(left, 8);
            left -= count;
        }
        return read;
    }

    /** A whole number that may be negative. */
    signed(kind, value) {
        const size = this.number(kind, value < 0 ? -value : value);
        return size && this.bit(kind * PLACES + SIGN, value < 0 ? 1 : 0) ? -size : size;
    }
}

/** Reads what a NumberWriter wrote. */
export class NumberReader extends NumberCoder {
    /**
     * @param {Uint8Array} bytes
     * @param {number} kinds as the writer had
     */
    constructor(bytes, kinds) {
        super(kinds);
        this.bytes = bytes;
        // [the next byte, the range, where in the range the data points]: a typed array holds 32-bit numbers without allocating
        this.state = new Int32Array([5, -1, (bytes[1] << 24) | (bytes[2] << 16) | (bytes[3] << 8) | bytes[4]]);
    }

    /**
     * The same as in NumberCoder, written out: it reads nearly everything, while the player waits. The engine keeps
     * numbers in its registers as long as nothing is called.
     */
    number(kind) {
        const { fast, slow, state, bytes } = this;
        const start = kind * PLACES;
        let position = state[0];
        let range = state[1];
        let code = state[2];
        let bits = 0;
        // 1 while the leading bits are counted, then the bits themselves
        let read = 1;
        let left = -1;
        let place = start;
        for (;;) {
            const quick = fast[place];
            const steady = slow[place] >>> 16;
            const seen = slow[place] & 63;
            const next = seen < 63 ? seen + 1 : 63;
            // 1, 2, 2, 3, 3, 3, 3, 4 and so on
            const rate = 32 - Math.clz32(seen + 1);
            const bound = Math.imul(range >>> 12, ((quick + steady) >>> 5) | 1);
            let bit = 0;
            if (code >>> 0 < bound >>> 0) {
                fast[place] = quick + ((65535 - quick) >> (rate < 4 ? rate : 4));
                slow[place] = ((steady + ((65535 - steady) >> rate)) << 16) | next;
                range = bound;
                bit = 1;
            } else {
                fast[place] = quick - (quick >> (rate < 4 ? rate : 4));
                slow[place] = ((steady - (steady >> rate)) << 16) | next;
                code = (code - bound) | 0;
                range = (range - bound) | 0;
            }
            while (range >>> 24 === 0) {
                range <<= 8;
                code = (code << 8) | bytes[position++];
            }
            if (left < 0) {
                bits += bit;
                if (bit && bits < MOST_BITS - 1) {
                    place++;
                    continue;
                }
                if (bits < 2) {
                    read = bits;
                    break;
                }
                left = bits - 1;
            } else {
                read = (read << 1) | bit;
                left--;
            }
            if (left === 0 || read > 3) break;
            place = start + LEADING + 4 * bits + read;
        }
        state[0] = position;
        state[1] = range;
        state[2] = code;
        while (left > 0) {
            const count = left < 8 ? left : 8;
            read = (read << count) | this.evenBits(count);
            left -= count;
        }
        return read;
    }

    bit(place) {
        const { fast, slow, state } = this;
        const quick = fast[place];
        const steady = slow[place] >>> 16;
        const seen = slow[place] & 63;
        const next = seen < 63 ? seen + 1 : 63;
        const rate = 32 - Math.clz32(seen + 1);
        const range = state[1];
        // the chance of a 1, of 4096
        const bound = Math.imul(range >>> 12, ((quick + steady) >>> 5) | 1);
        if (state[2] >>> 0 < bound >>> 0) {
            fast[place] = quick + ((65535 - quick) >> (rate < 4 ? rate : 4));
            slow[place] = ((steady + ((65535 - steady) >> rate)) << 16) | next;
            this.narrow(bound);
            return 1;
        }
        fast[place] = quick - (quick >> (rate < 4 ? rate : 4));
        slow[place] = ((steady - (steady >> rate)) << 16) | next;
        state[2] -= bound;
        this.narrow(range - bound);
        return 0;
    }

    /** A number of `count` bits, at most 8, that are 0 or 1 equally often. */
    evenBits(count) {
        const { state } = this;
        const part = state[1] >>> count;
        // whatever is left of the range after the last part belongs to nobody
        const value = Math.min((1 << count) - 1, Math.floor((state[2] >>> 0) / part));
        state[2] -= Math.imul(value, part);
        this.narrow(part);
        return value;
    }

    narrow(range) {
        const { state, bytes } = this;
        state[1] = range;
        while (state[1] >>> 24 === 0) {
            state[1] <<= 8;
            state[2] = (state[2] << 8) | bytes[state[0]++];
        }
    }
}
