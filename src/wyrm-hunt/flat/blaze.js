// The burning valley after the dragon's victory on the flat board: what the 3D board shows then (see
// board/weather-fires.js), painted once over the picture of the valley. The same trees and thorns stand in flames, their
// light lies red on the ground and the rocks around the board, and embers fly; the board itself keeps its light.
import { LEEWARD, THORNS, TREES, chance, groundHeight, noise, offBoard } from "../models/valley-land.mjs";
import { project, unproject } from "./camera.js";
import { fading, lightAround } from "./morning.js";

/** Every flame, from the farthest to the nearest: x, how high above the ground its foot is, z, and how tall it is. A thorn bush has one, a tree three up its trunk; the fallen ones lie too wet. */
const FLAMES = [
    ...THORNS.map(([x, z, size]) => [x, 0, z, 1.5 * size]),
    ...TREES.filter(([shape]) => shape !== "fallen").flatMap(([, [x, z]]) => [0, 0.7, 1.4].map((y) => [x > 0 ? x + 0.2 * y : x, y, z, 1.7 - 0.4 * y])),
].sort((a, b) => a[2] - b[2]);
/** The pictures of flames that all of them are drawn from, by their chance: these are full flames that stand on their foot, others fall into scraps. */
const SHAPES = [7, 8, 9, 10, 1, 12, 13];
/** The pixels of such a picture. */
const WIDE = 64;
const TALL = 128;
const EMBERS = 360;

const smooth = (from, to, value) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

/** Where the point `y` above the ground at (x, z) shows. */
const placeOver = (x, y, z) => project(x, groundHeight(x, z) + y, z);

/** Paints it on `c`, which counts in units from the middle hex, x to the right and y down. */
export function paintBlaze(c) {
    const flatness = project(0, 0, 1).y;
    const feet = FLAMES.filter(([, y]) => !y);
    c.save();
    // the cold colours go, then the fires light what is around them
    c.globalCompositeOperation = "color";
    lightAround(c, "rgba(100, 48, 30, 0.9)", "rgba(100, 48, 30, 0)");
    c.globalCompositeOperation = "multiply";
    lightAround(c, "rgb(190, 160, 150)", "rgba(190, 160, 150, 0)");
    c.globalCompositeOperation = "color-dodge";
    for (const [x, y, z] of feet) spot(c, placeOver(x, y, z), 2, flatness, "190, 104, 48", 0.28);

    c.globalCompositeOperation = "source-over";
    const shapes = SHAPES.map(flame);
    for (const [i, [x, y, z, tall]] of FLAMES.entries()) {
        const at = placeOver(x, y, z);
        const high = tall * at.scale * (0.95 + 0.4 * chance(i, 1));
        const wide = high * (0.66 + 0.24 * chance(i, 2));
        c.save();
        c.translate(at.x, at.y);
        // it leans with the wind
        c.transform(1, 0, -0.22, 1, 0, 0);
        // the other way round, the same picture looks like another one
        if (chance(i, 8) < 0.5) c.scale(-1, 1);
        c.drawImage(shapes[i % shapes.length], -wide / 2, -0.82 * high, wide, high);
        c.restore();
    }

    c.globalCompositeOperation = "lighter";
    for (const [i, [x, , z]] of feet.entries()) spot(c, placeOver(x, 0.4, z), 1.3, 1, "255, 90, 20", 0.12 + 0.1 * chance(i, 3));
    for (let i = 0; i < EMBERS; i++) {
        const [x, , z] = FLAMES[i % FLAMES.length];
        const away = 2.4 * chance(i, 4);
        const turn = 2 * Math.PI * chance(i, 5);
        const high = 2.6 * chance(i, 6) ** 2;
        // the higher, the further the wind has carried it
        const at = project(x + away * Math.cos(turn) + high * LEEWARD[0], high, z + away * Math.sin(turn) + high * LEEWARD[2]);
        const ground = unproject(at.x, at.y);
        if (offBoard(ground.x, ground.z) < 0.25) continue;
        const size = 0.012 + 0.03 * chance(i, 7) ** 3;
        spot(c, at, 3 * size, 1, "255, 96, 24", 0.5);
        spot(c, at, size, 1, "255, 214, 150", 1);
    }
    c.restore();
}

/** One flame, pale at its heart and dark red at the tips of its tongues, as the shader of the 3D board shapes it. */
function flame(n) {
    const canvas = document.createElement("canvas");
    canvas.width = WIDE;
    canvas.height = TALL;
    const c = canvas.getContext("2d");
    const picture = c.createImageData(WIDE, TALL);
    for (let i = 0; i < WIDE * TALL; i++) {
        const y = 1 - (Math.floor(i / WIDE) + 0.5) / TALL;
        const side = (((i % WIDE) + 0.5) / WIDE) * 2 - 1;
        const lick = (frequency, seed) => 0.5 + 0.5 * noise(side * 2.1, y * 2.6, frequency, 10 * n + seed);
        // the tongues sway more the higher they reach
        const x = side + 0.55 * noise(0, y, 1.6, 10 * n + 3) * y;
        const body = 1 - Math.abs(x) / (0.12 + 0.72 * (1 - y) ** 0.7 * smooth(0, 0.4, y));
        // no tongue licks as far as here
        if (body * 0.78 + 0.4 + 0.55 * y < 0) continue;
        const licks = 0.6 * lick(1.4, 1) + 0.4 * lick(3, 2);
        const heat = smooth(0, 0.5, body * 0.78 + (licks - 0.6) * (1 + 2 * y) - 0.25 * y) * smooth(0, 0.26, y) * smooth(1, 0.8, y) * smooth(1, 0.85, Math.abs(side));
        const hot = heat * smooth(0.1, 0.62, body * 0.55 + 0.75 * (licks - 0.3) - 0.1 * y) * (1 - 0.3 * lick(4, 5));
        picture.data.set([120 + 200 * hot, 10 + 60 * hot + 115 * hot ** 4, 2 + 90 * hot ** 6, 245 * heat], 4 * i);
    }
    c.putImageData(picture, 0, 0);
    return canvas;
}

/** A round spot of the colour `rgb` that fades towards its edge, on what lies as flat as `flatness` says. */
function spot(c, { x, y, scale }, reach, flatness, rgb, strength) {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale * flatness);
    c.fillStyle = fading(c, reach, `rgba(${rgb}, ${strength})`, `rgba(${rgb}, 0)`);
    c.fillRect(-reach, -reach, 2 * reach, 2 * reach);
    c.restore();
}
