// The fixed camera of the flat board, and how its pictures are laid out: bake-page.js takes them
// with these numbers, and the flat board uses the same ones to put them on the screen.
//
// Lengths are in world units (a hex is 2 wide), as they show at the middle hex. The camera
// stands about where the 3D board's does, so near things show a little larger than far ones.

/** How steeply the camera looks down, in radians, like the 3D board's: lower squashes the hexes, higher shows only the tops of heads. */
export const TILT = (60 * Math.PI) / 180;

/** How far the camera is from the middle hex. */
export const DISTANCE = 22;

/** The valley's picture reaches this far from the middle hex to each side; `detail` is its pixels per unit. */
export const VALLEY = { halfWidth: 17, halfHeight: 12, detail: 100 };

const degrees = (n) => (n * Math.PI) / 180;

/**
 * The directions a figure looks in, as angles from straight towards the viewer, turning to the
 * viewer's left. Mirrored pictures show the other side. The dragon's tail curls round its left
 * flank, so its right side, which looks to the viewer's left, gives the clearer picture.
 */
export const FACINGS = [0, degrees(-60), degrees(-120), degrees(-180)];

/**
 * The figures' sheets: a row of square cells per pose, one cell for each of FACINGS. A figure's
 * base stands `lift` below the middle of its cell, and `detail` is the picture's pixels per
 * unit: about what a sharp phone or desktop screen shows.
 *
 * A pose is a moment of an animation clip: `[clip, seconds]`. Both can be a list: a clip per
 * dwarf, the seconds per facing. The poses of a movement that repeats (fly0 to fly3) are played
 * round and round.
 */
export const DRAGON_SHEET = {
    halfSize: 2.9,
    lift: 1.15,
    detail: 130,
    poses: {
        // seen from the side it glances outward, which keeps its head clear of its wing
        idle: ["idle", [0, 2, 2, 0]],
        rear: ["rear", 0.6],
        bite: ["bite", 0.55],
        inhale: ["inhale", 0.8],
        breathe: ["breathe", 1.0],
        guard: ["guard", 0.6],
        hurt: ["hurt", 0.2],
        roar: ["roar", 1.5],
        netted: ["netted", 2.2],
        fall0: ["fall", 2.5],
        fall1: ["fall", 2.95],
        fallen: ["fall", 9],
    },
};

/** The dragon in the air, over a wing beat, with room for its open wings. Its base stays behind on the ground. */
export const FLIGHT_SHEET = {
    halfSize: 3.2,
    lift: 0.45,
    detail: 100,
    poses: { fly0: ["fly", 0], fly1: ["fly", 0.25], fly2: ["fly", 0.5], fly3: ["fly", 0.75] },
};

const ATTACKS = ["2H_Ranged_Shoot", "1H_Melee_Attack_Chop", "Dualwield_Melee_Attack_Slice"];
export const IDLES = ["2H_Melee_Idle", "Idle", "Idle"];
export const DWARF_SHEET = {
    halfSize: 1.35,
    lift: 0.35,
    detail: 140,
    poses: {
        idle: [IDLES, 0.2],
        walk0: ["Running_A", 0],
        walk1: ["Running_A", 0.2],
        walk2: ["Running_A", 0.4],
        walk3: ["Running_A", 0.6],
        raise: [["2H_Ranged_Aiming", ATTACKS[1], ATTACKS[2]], 0.42],
        strike: [ATTACKS, 0.62],
        guard: ["Block", 0.5],
        hurt: ["Hit_B", 0.2],
        fall0: ["Fall", 0.4],
        fallen: ["Fall", 9],
    },
};

/** The pixels a sheet's square cells are wide. */
export const cellSize = ({ halfSize, detail }) => Math.round(2 * halfSize * detail);

const SIN = Math.sin(TILT);
const COS = Math.cos(TILT);

/** How near to the camera the point { y, z } is, counted from the middle hex: what is nearer hides what is farther. */
export function nearness({ y = 0, z }) {
    return y * SIN + z * COS;
}

/** Where the point (x, y, z) shows, in units from the middle hex (x to the right, y down), and how large things look there: `scale`, 1 at the middle hex. */
export function project(x, y, z) {
    const scale = DISTANCE / (DISTANCE - nearness({ y, z }));
    return { x: x * scale, y: (z * SIN - y * COS) * scale, scale };
}

/** The point of the ground (x, z) that shows at (x, y). */
export function unproject(x, y) {
    const z = (y * DISTANCE) / (DISTANCE * SIN + y * COS);
    return { x: (x * (DISTANCE - z * COS)) / DISTANCE, z };
}
