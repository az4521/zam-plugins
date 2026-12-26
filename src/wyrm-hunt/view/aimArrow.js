// The arrow from a dragged card to the pointer: one outline that leaves the card upwards, bends
// over to the pointer and grows towards its head, like a stroke of a brush.

const STEPS = 18; // points along each side of the stroke
const HEAD = { length: 25, half: 15, notch: 6 }; // px, for a card SIZED_FOR wide
const STROKE = { tail: 2.4, neck: 4.8 }; // half its width
const SIZED_FOR = 150;
const SMALLEST = 0.85; // on a phone a finger hides the head, so the stroke must show the colour
const SHORTEST = 1.4; // heads: a shorter arrow would be nothing but its head

/** The outline of an arrow from `from` to `to`, each [x, y], for a card `cardWidth` px wide; as path data, empty when it is too short to show. */
export function arrowOutline(from, to, cardWidth) {
    const scale = Math.min(1.1, Math.max(SMALLEST, cardWidth / SIZED_FOR));
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = HEAD.length * scale;
    if (Math.hypot(dx, dy) < length * SHORTEST) return "";
    // the point it bends towards: straight above the card, and two heads or more from the tip if
    // it can, or the head of a short arrow would turn away from its stroke
    const straight = Math.sqrt(Math.max(0, (2 * length) ** 2 - dx * dx));
    const below = Math.min(Math.abs(dy), Math.max(Math.abs(dy) * 0.25, straight));
    const bend = [from[0], to[1] - Math.sign(dy) * below - Math.abs(dx) * 0.12];
    const along = direction(bend, to);
    const across = [-along[1], along[0]];
    const back = (by, aside) => [to[0] - along[0] * by + across[0] * aside, to[1] - along[1] * by + across[1] * aside];
    const neck = back(length - HEAD.notch * scale, 0);

    const left = [];
    const right = [];
    for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const p = [0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * bend[k] + t * t * neck[k]);
        // which way the stroke runs here
        const run = direction([0, 0], [0, 1].map((k) => (1 - t) * (bend[k] - from[k]) + t * (neck[k] - bend[k])));
        const half = (STROKE.tail + (STROKE.neck - STROKE.tail) * t) * scale;
        left.push([p[0] + run[1] * half, p[1] - run[0] * half]);
        right.unshift([p[0] - run[1] * half, p[1] + run[0] * half]);
    }
    const outline = [...left, back(length, -HEAD.half * scale), to, back(length, HEAD.half * scale), ...right];
    return "M" + outline.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z";
}

/** The way from a to b, one long. */
function direction(a, b) {
    const x = b[0] - a[0];
    const y = b[1] - a[1];
    const far = Math.hypot(x, y) || 1;
    return [x / far, y / far];
}
