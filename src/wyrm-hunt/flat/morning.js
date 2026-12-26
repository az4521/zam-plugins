// The morning after the dwarves' victory on the flat board: the light that the 3D board has then (see dawn in
// board/weather.js), painted once over the picture of the valley. Warm sun lies on the ground around the board and falls
// in shafts behind it; the board itself keeps its light.
import { SUNRISE } from "../board/palette.js";
import { project } from "./camera.js";

/** Where sun lies on the ground, as x, z and how far it reaches. */
const PATCHES = [
    [-7.4, -3.2, 3.4], [-7.6, 2.4, 3.2], [-5.2, 6.4, 3.4], [0.4, 7.4, 3.6], [5.8, 5.8, 3.4], [8.2, 1.2, 3.2], [7.0, -4.2, 3.4], [1.4, -7.2, 3.6], [-4.2, -6.6, 3.2],
    [-12, 0, 4.5], [12, -1, 4.5], [-11, 7, 4.5], [11, 7, 4.5],
];
/** Where the shafts come down, as x, z and how wide. */
const SHAFTS = [[-6.6, -0.6, 1.5], [-5.2, -4.4, 1.3], [-1.6, -5.4, 1.2], [2.6, -5.3, 1.3], [6.2, -3.4, 1.5], [7.6, 0.8, 1.2]];
/** How long they are, how far their light leans to the left for every unit up, and how many rays each has. */
const LENGTH = 7;
const LEAN = 0.32;
const RAYS = 4;
/** Everything up to so far from the middle hex keeps its light, and past the second radius the sun, or the fire of blaze.js, has all its strength. */
const BOARD = [4.5, 6.4];

const [red, green, blue] = [1, 3, 5].map((i) => parseInt(SUNRISE.slice(i, i + 2), 16));
/** The same light for "color-dodge", which makes what lies under it so many times brighter: no part may come near 255, or dark ground turns red. */
const warmth = (strength) => `rgba(186, 160, 124, ${strength})`;
const sun = (strength) => `rgba(${red}, ${green}, ${blue}, ${strength})`;

/** Paints it on `c`, which counts in units from the middle hex, x to the right and y down. */
export function paintMorning(c) {
    c.save();
    // ground
    const flatness = project(0, 0, 1).y;
    c.globalCompositeOperation = "color-dodge";
    lightAround(c, warmth(0.55), warmth(0));
    for (const [x, z, reach] of PATCHES) {
        const at = project(x, 0, z);
        c.save();
        c.translate(at.x, at.y);
        c.scale(at.scale, at.scale * flatness);
        c.fillStyle = fading(c, reach, warmth(0.52), warmth(0));
        c.fillRect(-reach, -reach, 2 * reach, 2 * reach);
        c.restore();
    }
    c.globalCompositeOperation = "lighter";
    for (const [i, [x, z, wide]] of SHAFTS.entries()) {
        const foot = project(x, 0, z);
        c.save();
        c.translate(foot.x, foot.y);
        c.transform(1, 0, LEAN, 1, 0, 0);
        for (let k = 0; k < RAYS; k++) {
            // uneven rays beside each other, each with a foot of its own
            const lot = (Math.sin((i * RAYS + k) * 12.9898) * 43758.5453) % 1;
            const middle = ((k + 0.5) / RAYS - 0.5) * wide;
            const half = (wide / RAYS) * (1.3 + 0.8 * lot);
            const low = 0.4 + 0.9 * Math.abs(lot);
            // soft on all sides, like a long spot of light
            c.save();
            c.translate(middle, -(LENGTH + low) / 2);
            c.scale(half, (LENGTH - low) / 2);
            c.fillStyle = fading(c, 1, sun(0.17 * (0.6 + 0.4 * lot)), sun(0));
            c.fillRect(-1, -1, 2, 2);
            c.restore();
        }
        c.restore();
    }
    c.restore();
}

/** Light of a `colour` on everything around the board; `nothing` is the same one without strength. */
export function lightAround(c, colour, nothing) {
    const far = 40;
    c.save();
    c.scale(1, project(0, 0, 1).y);
    const light = c.createRadialGradient(0, 0, BOARD[0], 0, 0, BOARD[1]);
    light.addColorStop(0, nothing);
    light.addColorStop(1, colour);
    c.fillStyle = light;
    c.fillRect(-far, -far, 2 * far, 2 * far);
    c.restore();
}

/** A round spot that fades from `colour` to `nothing`, the same one without strength. */
export function fading(c, reach, colour, nothing) {
    const light = c.createRadialGradient(0, 0, 0, 0, 0, reach);
    light.addColorStop(0, colour);
    light.addColorStop(1, nothing);
    return light;
}
