// Drawing for Apoplectic Avians. Every picture is vector code on canvas.
// World units are metres with y up. The canvas is y down, so the world transform flips y;
// drawing code works in body-local metres (y up, birds face +x, towards the cats).
// Blocks are painted once into offscreen canvases and blitted each frame.
import { SLING, VIEW_W } from "./sim.js";

const INK = "#2b1a10";
const TAU = Math.PI * 2;
const WORLD_W = VIEW_W;
const CAM_Y = 6;
const MAX_PARTS = 320;

const WORLDS = [
    { name: "The Garden", sky: ["#8fd3ff", "#eaf8cf"], skyDark: ["#1d2b4a", "#3b4a3e"], ground: "#7bbf4a", groundDark: "#3f6b34", soil: "#8a5a34", soilDark: "#4a3a2c", far: "#8fc76b", farDark: "#2c4a3a" },
    { name: "The Alley", sky: ["#f9a86a", "#ffe6b8"], skyDark: ["#3a2440", "#6a3a46"], ground: "#9d9a94", groundDark: "#5a5854", soil: "#5b4b43", soilDark: "#33292a", far: "#c66b4b", farDark: "#3d2433" },
    { name: "The Rooftops", sky: ["#2c3f78", "#f4a06c"], skyDark: ["#0c1230", "#3b2440"], ground: "#4f5d78", groundDark: "#303a50", soil: "#2b3346", soilDark: "#171b28", far: "#3e4d74", farDark: "#171c33" },
];
export const WORLD_NAMES = WORLDS.map((w) => w.name);

const PAL = {
    straw: { fill: "#f2d15a", line: "#c99a2e" },
    wood: { fill: "#c58b56", line: "#7d4d26" },
    ice: { fill: "#bfe8f7", line: "#4f9fc4" },
    stone: { fill: "#a2a9b0", line: "#5d656d" },
    tnt: { fill: "#d9483b", line: "#6d1a14" },
};
const CHIP = { straw: "#f2d15a", wood: "#b07440", ice: "#dff6ff", stone: "#8a9299", tnt: "#e8685a" };
export const BIRD_RADIUS = { robin: 0.42, tit: 0.32, swift: 0.38, puffin: 0.5, goose: 0.62 };

function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
}
function ell(c, x, y, rx, ry, rot = 0) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function brow(c, x0, y0, x1, y1, lw) {
    c.strokeStyle = INK;
    c.lineWidth = lw;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
}
function colorRgb(hex) {
    const h = hex.replace("#", "");
    const n = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
    const v = parseInt(n, 16);
    return `${(v >> 16) & 255},${(v >> 8) & 255},${v & 255}`;
}

// ---------------------------------------------------------------- birds (local, facing +x)

function ink(c, lw) {
    c.strokeStyle = INK;
    c.lineWidth = lw;
    c.lineJoin = "round";
    c.lineCap = "round";
}
function poly(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
}
// A bird eye: white ring, dark pupil, small glint. dx moves the pupil.
function eye(c, x, y, rad, lw, dx = 0.12) {
    circle(c, x, y, rad);
    c.fillStyle = "#fffdf5";
    c.fill();
    ink(c, lw);
    c.stroke();
    circle(c, x + dx * rad, y, rad * 0.52);
    c.fillStyle = INK;
    c.fill();
    circle(c, x + dx * rad + rad * 0.22, y + rad * 0.24, rad * 0.17);
    c.fillStyle = "#fffdf5";
    c.fill();
}
// A brow that slopes down toward the beak: the angry look.
function angryBrow(c, x0, y0, x1, y1, lw) {
    ink(c, lw);
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
}
function fillPoly(c, pts, col, lw) {
    poly(c, pts);
    c.fillStyle = col;
    c.fill();
    ink(c, lw);
    c.stroke();
}

function drawRobin(c, r) {
    const lw = r * 0.12;
    circle(c, 0, 0, r);
    c.fillStyle = "#8a5a3c";
    c.fill();
    c.save();
    circle(c, 0, 0, r);
    c.clip();
    ell(c, 0.32 * r, -0.36 * r, 0.9 * r, 0.82 * r);
    c.fillStyle = "#e5622c";
    c.fill();
    ell(c, 0.5 * r, -0.85 * r, 0.7 * r, 0.4 * r);
    c.fillStyle = "#f3a04a";
    c.fill();
    c.restore();
    circle(c, 0, 0, r);
    ink(c, lw);
    c.stroke();
    ell(c, -0.32 * r, -0.05 * r, 0.6 * r, 0.3 * r, 0.35);
    c.fillStyle = "#5b3a26";
    c.fill();
    ink(c, lw * 0.8);
    c.stroke();
    circle(c, 0.24 * r, 0.3 * r, 0.27 * r);
    c.fillStyle = "#fffdf5";
    c.fill();
    ink(c, lw * 0.7);
    c.stroke();
    circle(c, 0.33 * r, 0.27 * r, 0.14 * r);
    c.fillStyle = INK;
    c.fill();
    angryBrow(c, -0.1 * r, 0.7 * r, 0.6 * r, 0.36 * r, lw * 1.4);
    fillPoly(c, [[0.74 * r, 0.16 * r], [1.16 * r, -0.02 * r], [0.74 * r, -0.2 * r]], "#f2b233", lw * 0.8);
}

function drawTit(c, r) {
    const lw = r * 0.14;
    fillPoly(c, [[-0.55 * r, 0.7 * r], [-0.95 * r, 1.12 * r], [-0.38 * r, 0.9 * r]], "#3c7ddc", lw * 0.8);
    circle(c, 0, 0, r);
    c.fillStyle = "#f4d23c";
    c.fill();
    c.save();
    circle(c, 0, 0, r);
    c.clip();
    c.fillStyle = "#3c7ddc";
    c.fillRect(-r, 0.22 * r, 2 * r, r);
    ell(c, 0.28 * r, -0.02 * r, 0.42 * r, 0.3 * r);
    c.fillStyle = "#fbfbf2";
    c.fill();
    c.restore();
    circle(c, 0, 0, r);
    ink(c, lw);
    c.stroke();
    circle(c, 0.2 * r, 0.22 * r, 0.22 * r);
    c.fillStyle = "#fffdf5";
    c.fill();
    circle(c, 0.27 * r, 0.2 * r, 0.12 * r);
    c.fillStyle = INK;
    c.fill();
    angryBrow(c, -0.08 * r, 0.5 * r, 0.5 * r, 0.3 * r, lw * 1.3);
    fillPoly(c, [[0.88 * r, 0.1 * r], [1.2 * r, -0.04 * r], [0.88 * r, -0.12 * r]], "#5a5f66", lw * 0.6);
}

// Swift: a chunky slate body, pale throat, big eye under a thick brow, one swept crescent wing, forked tail.
function drawSwift(c, r) {
    const lw = r * 0.12;
    // the swept wing sits behind and above the body, poking out past it
    c.beginPath();
    c.moveTo(0.2 * r, 0.5 * r);
    c.quadraticCurveTo(-0.6 * r, 1.25 * r, -1.75 * r, 0.9 * r);
    c.quadraticCurveTo(-0.9 * r, 0.7 * r, -0.2 * r, -0.1 * r);
    c.closePath();
    c.fillStyle = "#1b2029";
    c.fill();
    ink(c, lw * 0.8);
    c.stroke();
    // short clean forked tail
    fillPoly(c, [[-0.6 * r, -0.25 * r], [-1.3 * r, -0.62 * r], [-1.02 * r, -0.2 * r], [-1.3 * r, 0.08 * r], [-0.6 * r, 0.05 * r]], "#2e3642", lw * 0.8);
    // chunky round body, clipped flat areas
    circle(c, 0, 0, r);
    c.fillStyle = "#3a4454";
    c.fill();
    c.save();
    circle(c, 0, 0, r);
    c.clip();
    circle(c, 0.5 * r, -0.55 * r, 0.6 * r);
    c.fillStyle = "#eef0f2";
    c.fill();
    c.restore();
    circle(c, 0, 0, r);
    ink(c, lw);
    c.stroke();
    eye(c, 0.36 * r, 0.22 * r, 0.3 * r, lw * 0.8, 0.15);
    angryBrow(c, -0.05 * r, 0.66 * r, 0.62 * r, 0.46 * r, lw * 1.4);
    fillPoly(c, [[0.9 * r, 0.0 * r], [1.22 * r, -0.07 * r], [0.9 * r, -0.14 * r]], INK, lw * 0.5);
}

// Puffin: round black body, a big white face disc round the eye, white belly, tall striped beak.
function drawPuffin(c, r) {
    const lw = r * 0.12;
    circle(c, 0, 0, r);
    c.fillStyle = "#1f2328";
    c.fill();
    c.save();
    circle(c, 0, 0, r);
    c.clip();
    circle(c, 0.4 * r, 0.22 * r, 0.62 * r);
    c.fillStyle = "#fbfaf4";
    c.fill();
    circle(c, 0.25 * r, -0.75 * r, 0.6 * r);
    c.fill();
    c.restore();
    circle(c, 0, 0, r);
    ink(c, lw);
    c.stroke();
    // small dark wing on the side
    ell(c, -0.35 * r, -0.3 * r, 0.42 * r, 0.22 * r, -0.4);
    c.fillStyle = "#15181c";
    c.fill();
    ink(c, lw * 0.7);
    c.stroke();
    // tall rounded triangular beak with bands, attached to the front edge
    const beak = [[0.55 * r, 0.52 * r], [1.38 * r, 0.06 * r], [0.55 * r, -0.4 * r]];
    poly(c, beak);
    c.fillStyle = "#ff8a1f";
    c.fill();
    c.save();
    poly(c, beak);
    c.clip();
    poly(c, [[0.5 * r, 0.3 * r], [1.5 * r, 0.1 * r], [1.5 * r, 0.02 * r], [0.5 * r, 0.22 * r]]);
    c.fillStyle = "#ffd23a";
    c.fill();
    poly(c, [[0.5 * r, 0.02 * r], [1.5 * r, -0.04 * r], [1.5 * r, -0.6 * r], [0.5 * r, -0.6 * r]]);
    c.fillStyle = "#6f8aa0";
    c.fill();
    c.restore();
    poly(c, beak);
    ink(c, lw * 0.8);
    c.stroke();
    eye(c, 0.5 * r, 0.28 * r, 0.24 * r, lw * 0.75, 0.15);
    angryBrow(c, 0.12 * r, 0.66 * r, 0.8 * r, 0.44 * r, lw * 1.4);
}

// Goose: a fat round white body-head, a furious eye, a wide honking beak with teeth and tongue.
function drawGoose(c, r) {
    const lw = r * 0.12;
    circle(c, 0, 0, r);
    c.fillStyle = "#fbfbf6";
    c.fill();
    // stubby tail tuft
    fillPoly(c, [[-0.8 * r, 0.1 * r], [-1.25 * r, 0.42 * r], [-1.1 * r, -0.12 * r]], "#2b2f36", lw * 0.8);
    circle(c, 0, 0, r);
    c.fillStyle = "#fbfbf6";
    c.fill();
    ink(c, lw);
    c.stroke();
    // folded grey wing
    ell(c, -0.2 * r, -0.12 * r, 0.6 * r, 0.34 * r, 0.12);
    c.fillStyle = "#c9d0d6";
    c.fill();
    ink(c, lw * 0.8);
    c.stroke();
    // wide open honking beak: both halves hinge on the face, round a dark mouth with tongue and teeth
    const P = (pts, col, w) => {
        c.beginPath();
        c.moveTo(pts[0] * r, pts[1] * r);
        for (let i = 2; i < pts.length; i += 4) c.quadraticCurveTo(pts[i] * r, pts[i + 1] * r, pts[i + 2] * r, pts[i + 3] * r);
        c.closePath();
        c.fillStyle = col;
        c.fill();
        if (w) {
            ink(c, w);
            c.stroke();
        }
    };
    P([0.62, 0.0, 1.1, 0.22, 1.5, 0.2, 1.36, -0.25, 1.22, -0.62, 0.9, -0.5, 0.62, -0.36, 0.5, -0.18, 0.62, 0.0], "#5a1a1c", lw * 0.6);
    P([0.72, -0.3, 1.0, -0.02, 1.26, -0.36, 1.0, -0.52, 0.72, -0.3], "#ff7f92", 0);
    for (const x of [0.98, 1.16, 1.34]) fillPoly(c, [[(x - 0.08) * r, 0.14 * r], [(x + 0.08) * r, 0.17 * r], [x * r, -0.03 * r]], "#fffdf5", lw * 0.25);
    P([0.56, -0.24, 0.9, -0.42, 1.24, -0.6, 1.2, -0.86, 0.9, -0.82, 0.6, -0.76, 0.48, -0.5, 0.48, -0.32, 0.56, -0.24], "#f08a1c", lw * 0.8);
    P([0.5, 0.0, 0.62, 0.42, 1.0, 0.46, 1.52, 0.48, 1.68, 0.08, 1.62, 0.04, 1.54, 0.12, 1.1, 0.16, 0.5, 0.0], "#ff9e2c", lw * 0.8);
    // big furious eye under a heavy brow
    eye(c, 0.36 * r, 0.38 * r, 0.3 * r, lw * 0.9, 0.2);
    angryBrow(c, -0.12 * r, 0.82 * r, 0.7 * r, 0.52 * r, lw * 1.8);
}

const BIRD_DRAW = { robin: drawRobin, tit: drawTit, swift: drawSwift, puffin: drawPuffin, goose: drawGoose };

function drawEgg(c, r) {
    c.save();
    c.rotate(-0.25);
    ell(c, 0, 0, r * 0.8, r * 1.15);
    c.fillStyle = "#fff6e6";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = r * 0.12;
    c.stroke();
    c.fillStyle = "#c98b5a";
    for (const [x, y, s] of [
        [-0.25, 0.4, 0.14],
        [0.3, -0.2, 0.12],
        [0.1, 0.7, 0.09],
        [-0.3, -0.5, 0.1],
    ]) {
        circle(c, x * r, y * r, s * r);
        c.fill();
    }
    c.restore();
}

// ---------------------------------------------------------------- cats (local, face front)

const CAT_COLS = {
    kitten: { fur: "#f7e6c4", inner: "#f5b6bd", stripe: null },
    tabby: { fur: "#eb9a44", inner: "#f3a7a0", stripe: "#a85a25" },
    fatcat: { fur: "#7d8794", inner: "#f0a0a8", stripe: "#4a505a" },
};

// One smug eye: a clean half lid sloping down toward the nose, pupil under the lid.
function smugEye(c, ex, ey, rad, s, lw, fur) {
    const outerX = ex + s * 1.5 * rad;
    const innerX = ex - s * 0.15 * rad;
    const outerY = ey + 0.2 * rad;
    const innerY = ey - 0.14 * rad;
    c.save();
    ell(c, ex, ey, rad, rad * 0.78);
    c.fillStyle = "#fffdf5";
    c.fill();
    c.clip();
    circle(c, ex + 0.14 * rad, ey - 0.1 * rad, rad * 0.46);
    c.fillStyle = INK;
    c.fill();
    c.beginPath();
    c.moveTo(outerX, ey + 3 * rad);
    c.lineTo(outerX, outerY);
    c.lineTo(innerX, innerY);
    c.lineTo(innerX, ey + 3 * rad);
    c.closePath();
    c.fillStyle = fur;
    c.fill();
    c.restore();
    ell(c, ex, ey, rad, rad * 0.78);
    ink(c, lw * 0.7);
    c.stroke();
    ink(c, lw * 1.3);
    c.beginPath();
    c.moveTo(outerX, outerY);
    c.lineTo(innerX, innerY);
    c.stroke();
}

// mood: { worried, hurt, blink }
export function drawCat(c, type, r, mood = {}) {
    const lw = r * 0.1;
    const cols = CAT_COLS[type] || CAT_COLS.tabby;
    const kit = type === "kitten";
    const fat = type === "fatcat";
    const earK = kit ? 1.25 : 1;
    if (fat) {
        // jowls under the cheeks
        for (const s of [-1, 1]) {
            ell(c, s * 0.68 * r, -0.5 * r, 0.44 * r, 0.36 * r);
            c.fillStyle = cols.fur;
            c.fill();
            ink(c, lw);
            c.stroke();
        }
    }
    for (const s of [-1, 1]) {
        fillPoly(c, [[s * 0.7 * r, 0.36 * r], [s * 0.82 * earK * r, 1.0 * earK * r], [s * 0.14 * r, 0.7 * r]], cols.fur, lw);
        c.beginPath();
        c.moveTo(s * 0.6 * r, 0.5 * r);
        c.lineTo(s * 0.7 * r * earK, 0.9 * r * earK);
        c.lineTo(s * 0.28 * r, 0.7 * r);
        c.closePath();
        c.fillStyle = cols.inner;
        c.fill();
    }
    const hw = (fat ? 1.1 : 1) * r;
    ell(c, 0, 0, hw, r);
    c.fillStyle = cols.fur;
    c.fill();
    c.save();
    ell(c, 0, 0, hw, r);
    c.clip();
    if (cols.stripe) {
        c.strokeStyle = cols.stripe;
        c.lineCap = "round";
        c.lineWidth = r * 0.13;
        for (const x of [-0.25, 0, 0.25]) {
            c.beginPath();
            c.moveTo(x * r, 0.95 * r);
            c.lineTo(x * r * 1.1, 0.6 * r);
            c.stroke();
        }
        for (const s of [-1, 1]) {
            c.beginPath();
            c.moveTo(s * 0.98 * r, 0.1 * r);
            c.lineTo(s * 0.62 * r, 0.02 * r);
            c.stroke();
        }
    }
    c.restore();
    if (fat) {
        // a purple bow tie under the smirk
        c.save();
        c.beginPath();
        c.moveTo(0, -0.66 * r);
        c.lineTo(-0.32 * r, -0.5 * r);
        c.lineTo(-0.32 * r, -0.82 * r);
        c.closePath();
        c.moveTo(0, -0.66 * r);
        c.lineTo(0.32 * r, -0.5 * r);
        c.lineTo(0.32 * r, -0.82 * r);
        c.closePath();
        c.fillStyle = "#7a3fb0";
        c.fill();
        ink(c, lw * 0.6);
        c.stroke();
        c.restore();
    }
    ell(c, 0, 0, hw, r);
    ink(c, lw);
    c.stroke();

    const { hurt, worried, blink } = mood;
    const eR = (kit ? 0.3 : fat ? 0.25 : 0.27) * r;
    const eX = (kit ? 0.4 : 0.36) * r;
    const eY = 0.14 * r;
    for (const s of [-1, 1]) {
        const ex = s * eX;
        c.lineCap = "round";
        if (blink && !hurt) {
            c.beginPath();
            c.moveTo(ex - eR, eY);
            c.quadraticCurveTo(ex, eY - 0.14 * r, ex + eR, eY);
            ink(c, lw * 1.2);
            c.stroke();
        } else if (hurt) {
            ink(c, lw * 1.2);
            c.beginPath();
            c.moveTo(ex - 0.11 * r, eY + 0.11 * r);
            c.lineTo(ex + 0.11 * r, eY - 0.11 * r);
            c.moveTo(ex + 0.11 * r, eY + 0.11 * r);
            c.lineTo(ex - 0.11 * r, eY - 0.11 * r);
            c.stroke();
        } else if (worried) {
            circle(c, ex, eY, eR);
            c.fillStyle = "#fffdf5";
            c.fill();
            ink(c, lw * 0.8);
            c.stroke();
            circle(c, ex, eY - 0.02 * r, eR * 0.42);
            c.fillStyle = INK;
            c.fill();
        } else {
            smugEye(c, ex, eY, eR, s, lw, cols.fur);
        }
    }
    fillPoly(c, [[-0.09 * r, -0.04 * r], [0.09 * r, -0.04 * r], [0, -0.16 * r]], "#e88ba0", lw * 0.6);
    // mouth: a smirk with one corner lifted, a small o when worried, a frown when hurt
    ink(c, lw * 0.9);
    c.beginPath();
    if (hurt) {
        c.moveTo(-0.26 * r, -0.36 * r);
        c.quadraticCurveTo(0, -0.22 * r, 0.26 * r, -0.36 * r);
        c.stroke();
    } else if (worried) {
        circle(c, 0, -0.34 * r, 0.08 * r);
        c.stroke();
    } else {
        c.moveTo(-0.28 * r, -0.26 * r);
        c.quadraticCurveTo(-0.1 * r, -0.38 * r, 0, -0.22 * r);
        c.quadraticCurveTo(0.14 * r, -0.36 * r, 0.32 * r, -0.2 * r);
        c.stroke();
    }
    c.lineWidth = lw * 0.45;
    for (const s of [-1, 1]) {
        for (const dy of [-0.06, 0.06, 0.18]) {
            c.beginPath();
            c.moveTo(s * 0.42 * r, -0.1 * r + dy * r * 0.4);
            c.quadraticCurveTo(s * 0.9 * r, -0.02 * r + dy * r, s * 1.25 * r, -0.04 * r + dy * r * 1.8);
            c.stroke();
        }
    }
    if (hurt) fillPoly(c, [[0.52 * r, 0.02 * r], [0.6 * r, -0.2 * r], [0.5 * r, -0.28 * r], [0.42 * r, -0.2 * r]], "#6ec4ff", lw * 0.5);
}

// ---------------------------------------------------------------- blocks (painted once, blitted)

function triVerts(b) {
    // local shape: the sim's b.verts are world coordinates, and drawBody already moves and turns the context
    return [
        [-b.w / 2, -b.h / 3],
        [b.w / 2, -b.h / 3],
        [0, (2 * b.h) / 3],
    ];
}
function shapePath(c, b) {
    c.beginPath();
    if (b.shape === "circle") c.arc(0, 0, b.r, 0, TAU);
    else if (b.shape === "tri") {
        const v = triVerts(b);
        c.moveTo(v[0][0], v[0][1]);
        c.lineTo(v[1][0], v[1][1]);
        c.lineTo(v[2][0], v[2][1]);
        c.closePath();
    } else c.rect(-b.w / 2, -b.h / 2, b.w, b.h);
}
function bounds(b) {
    if (b.shape === "circle") return [-b.r, -b.r, b.r, b.r];
    if (b.shape === "tri") {
        const v = triVerts(b);
        const xs = v.map((p) => p[0]);
        const ys = v.map((p) => p[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    return [-b.w / 2, -b.h / 2, b.w / 2, b.h / 2];
}

// Paints one block in local metres. crack: 0 none, 1 some, 2 nearly broken.
export function paintMaterial(c, b, crack = 0) {
    const [x0, y0, x1, y1] = bounds(b);
    const bw = x1 - x0;
    const bh = y1 - y0;
    const R = rng(Math.round(bw * 997 + bh * 571 + (b.type || "").length * 13));
    const m = b.type;
    const pal = PAL[m] || PAL.wood;
    c.fillStyle = pal.fill;
    c.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
    if (m === "straw") {
        c.strokeStyle = pal.line;
        c.lineCap = "round";
        c.lineWidth = Math.max(0.018, bh * 0.05);
        for (let y = y0 + bh * 0.1; y < y1; y += Math.max(0.07, bh * 0.14)) {
            c.beginPath();
            for (let x = x0 - 0.1; x <= x1 + 0.1; x += 0.1) c.lineTo(x, y + Math.sin(x * 11 + y * 7) * 0.015);
            c.stroke();
        }
        for (let i = 0; i < 14; i++) {
            c.fillStyle = "#9b7424";
            circle(c, x0 + R() * bw, y0 + R() * bh, 0.012);
            c.fill();
        }
    } else if (m === "wood") {
        c.strokeStyle = pal.line;
        c.lineCap = "round";
        c.lineWidth = Math.max(0.012, bh * 0.025);
        c.globalAlpha = 0.55;
        const n = Math.max(2, Math.round(bh / 0.16));
        for (let i = 0; i < n; i++) {
            const y = y0 + ((i + 0.5) * bh) / n;
            c.beginPath();
            for (let x = x0 - 0.1; x <= x1 + 0.1; x += 0.08) c.lineTo(x, y + Math.sin(x * 6 + i * 2.1) * 0.03);
            c.stroke();
        }
        c.globalAlpha = 1;
        if (bw > bh * 1.2) {
            c.lineWidth = Math.max(0.02, bh * 0.05);
            for (let x = x0 + 0.5; x < x1; x += 0.5) {
                c.beginPath();
                c.moveTo(x, y0);
                c.lineTo(x, y1);
                c.stroke();
            }
        }
        if (b.shape === "circle") {
            c.lineWidth = b.r * 0.05;
            for (const f of [0.3, 0.55, 0.8]) {
                circle(c, 0, 0, b.r * f);
                c.stroke();
            }
        }
    } else if (m === "ice") {
        const g = c.createLinearGradient(0, y1, 0, y0);
        g.addColorStop(0, "#f2fdff");
        g.addColorStop(0.45, "#bfe8f7");
        g.addColorStop(1, "#7cc3e4");
        c.fillStyle = g;
        c.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
        c.strokeStyle = "rgba(255,255,255,0.9)";
        c.lineCap = "round";
        c.lineWidth = Math.max(0.02, bh * 0.06);
        for (const f of [0.18, 0.5]) {
            c.beginPath();
            c.moveTo(x0 + bw * f, y1);
            c.lineTo(x0 + bw * (f + 0.18), y0);
            c.stroke();
        }
    } else if (m === "stone") {
        for (let i = 0; i < Math.max(20, bw * bh * 90); i++) {
            c.fillStyle = R() < 0.6 ? "#6b737b" : "#cdd3d8";
            circle(c, x0 + R() * bw, y0 + R() * bh, 0.008 + R() * 0.024);
            c.fill();
        }
        c.strokeStyle = "#5d656d";
        c.lineWidth = Math.max(0.015, bh * 0.03);
        c.beginPath();
        c.moveTo(x0 + bw * 0.25, y1);
        c.lineTo(x0 + bw * 0.4, y0 + bh * 0.5);
        c.lineTo(x0 + bw * 0.34, y0);
        c.stroke();
    } else if (m === "tnt") {
        c.fillStyle = "#3b1310";
        c.fillRect(x0 - 1, y0 - 1, bw + 2, bh * 0.16 + 1);
        c.fillRect(x0 - 1, y1 - bh * 0.16, bw + 2, bh * 0.16 + 1);
        const lw2 = bw * 0.66;
        const lh = bh * 0.42;
        c.fillStyle = "#fff1cc";
        c.fillRect(-lw2 / 2, -lh / 2, lw2, lh);
        c.strokeStyle = INK;
        c.lineWidth = Math.max(0.015, bh * 0.03);
        c.strokeRect(-lw2 / 2, -lh / 2, lw2, lh);
        // the canvas y axis points down in local space, so flip the glyphs back upright
        c.save();
        c.scale(1, -1);
        c.fillStyle = INK;
        // size the word so it fits the label with a margin, whatever the crate size
        c.font = `bold 1px "Arial Black", Impact, sans-serif`;
        const w1 = c.measureText("TNT").width || 1;
        const fs = Math.min(lh * 0.7, (lw2 * 0.8) / w1);
        c.font = `bold ${fs.toFixed(4)}px "Arial Black", Impact, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("TNT", 0, 0);
        c.restore();
    }
    if (crack > 0) {
        // cracks branch out from one impact point, each branch splitting now and then
        c.strokeStyle = "rgba(35,18,8,0.8)";
        c.lineWidth = Math.max(0.02, Math.min(bw, bh) * 0.04);
        c.lineJoin = "round";
        c.lineCap = "round";
        const ix = x0 + bw * (0.3 + R() * 0.4);
        const iy = y0 + bh * (0.35 + R() * 0.3);
        const branch = (x, y, ang, len, depth) => {
            if (depth <= 0) return;
            const nx = x + Math.cos(ang) * len;
            const ny = y + Math.sin(ang) * len;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(nx, ny);
            c.stroke();
            const spread = 0.5 + R() * 0.5;
            branch(nx, ny, ang + spread, len * (0.6 + R() * 0.2), depth - 1);
            if (depth > 1 && R() < 0.8) branch(nx, ny, ang - spread * (0.8 + R() * 0.4), len * (0.55 + R() * 0.2), depth - 1);
        };
        const rays = crack === 1 ? 4 : 7;
        for (let i = 0; i < rays; i++) {
            branch(ix, iy, (i / rays) * TAU + R() * 0.5, bw * (0.22 + R() * 0.1), crack === 1 ? 3 : 4);
        }
    }
    const sh = c.createLinearGradient(0, y1, 0, y0);
    sh.addColorStop(0, "rgba(0,0,0,0.16)");
    sh.addColorStop(0.5, "rgba(0,0,0,0)");
    sh.addColorStop(1, "rgba(255,255,255,0.16)");
    c.fillStyle = sh;
    c.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
}

const blockCache = new Map();
function blockImage(b, crack) {
    const v = b.shape === "tri" ? JSON.stringify(triVerts(b)) : "";
    const key = [b.shape, b.type, b.w, b.h, b.r, crack, v].join("|");
    let hit = blockCache.get(key);
    if (hit) return hit;
    const [x0, y0, x1, y1] = bounds(b);
    const pad = 0.03;
    const bw = x1 - x0 + pad * 2;
    const bh = y1 - y0 + pad * 2;
    const P = Math.min(150, 1500 / Math.max(bw, bh));
    const cw = Math.max(2, Math.ceil(bw * P));
    const ch = Math.max(2, Math.ceil(bh * P));
    const cv = document.createElement("canvas");
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext("2d");
    // local (x, y) maps to pixels with the top of the shape at row 0
    c.setTransform(P, 0, 0, -P, -(x0 - pad) * P, (y1 + pad) * P);
    c.save();
    shapePath(c, b);
    c.clip();
    paintMaterial(c, b, crack);
    c.restore();
    shapePath(c, b);
    c.strokeStyle = INK;
    c.lineJoin = "round";
    c.lineWidth = Math.max(0.03, Math.min(bw, bh) * 0.05);
    c.stroke();
    hit = { cv, x: x0 - pad, y: y1 + pad, w: cw / P, h: ch / P };
    blockCache.set(key, hit);
    return hit;
}

// ---------------------------------------------------------------- small static pictures

const iconCache = new Map();
// Bounding box of each bird in body radii, so a picture can be fitted to a canvas.
export const BIRD_BOX = {
    robin: { x0: -1.25, x1: 1.2, y0: -1.0, y1: 1.12 },
    tit: { x0: -1.2, x1: 1.2, y0: -1.0, y1: 1.0 },
    swift: { x0: -2.05, x1: 1.25, y0: -0.7, y1: 1.0 },
    puffin: { x0: -1.0, x1: 1.4, y0: -1.0, y1: 1.0 },
    goose: { x0: -1.3, x1: 1.7, y0: -1.0, y1: 1.0 },
};
// Set the transform so the bird fills a w x h canvas (y up) with the given share of it.
export function birdFit(c, type, w, h, share = 0.9) {
    const r = BIRD_RADIUS[type] || 0.4;
    const bb = BIRD_BOX[type] || BIRD_BOX.robin;
    const bw = (bb.x1 - bb.x0) * r;
    const bh = (bb.y1 - bb.y0) * r;
    const k = (Math.min(w, h) * share) / Math.max(bw, bh);
    const mx = ((bb.x0 + bb.x1) / 2) * r;
    const my = ((bb.y0 + bb.y1) / 2) * r;
    c.setTransform(k, 0, 0, -k, w / 2 - mx * k, h / 2 + my * k);
    return k;
}

// A square canvas with the bird fitted to it, for the HUD and level cards.
export function birdIcon(type) {
    if (iconCache.has(type)) return iconCache.get(type);
    const size = 96;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const c = cv.getContext("2d");
    birdFit(c, type, size, size, 0.92);
    (BIRD_DRAW[type] || drawRobin)(c, BIRD_RADIUS[type] || 0.4);
    iconCache.set(type, cv);
    return cv;
}

// ---------------------------------------------------------------- renderer

export function createRenderer(canvas) {
    const ctx = canvas.getContext("2d");
    const reduceMotion = (() => {
        try {
            return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        } catch (e) {
            return false;
        }
    })();
    const R = {
        W: 320,
        H: 400,
        dpr: 1,
        s: 20,
        cx: 16,
        cy: CAM_Y,
        portrait: false,
        dark: false,
        world: 0,
        ground: [],
        far: null,
        farW: 0,
        farKey: "",
        parts: [],
        pops: [],
        rings: [],
        flashes: [],
        trail: [],
        trailTimer: 0,
        shake: 0,
        time: 0,
        blinkAt: new Map(),
    };

    R.resize = (cssW, cssH, dpr) => {
        R.W = Math.max(1, cssW);
        R.H = Math.max(1, cssH);
        R.dpr = dpr;
        canvas.width = Math.round(R.W * dpr);
        canvas.height = Math.round(R.H * dpr);
        R.portrait = R.W / R.H < 1.15;
        R.farKey = "";
    };
    R.setTheme = (dark) => {
        if (R.dark !== !!dark) R.farKey = "";
        R.dark = !!dark;
    };
    R.setLevel = (index, level) => {
        R.world = Math.min(WORLDS.length - 1, Math.floor(index / 5));
        R.ground = level && level.ground ? level.ground : [];
        R.parts.length = 0;
        R.pops.length = 0;
        R.rings.length = 0;
        R.trail.length = 0;
        R.blinkAt.clear();
        R.farKey = "";
        R.cx = WORLD_W / 2;
    };
    R.scale = () => (R.portrait ? R.W / (R.zoomW || WORLD_W) : R.W / WORLD_W);
    R.halfWorld = () => R.W / (2 * R.s);
    R.toWorld = (px, py) => ({ x: R.cx + (px - R.W / 2) / R.s, y: R.cy - (py - R.H / 2) / R.s });
    R.worldToCss = (x, y) => ({ x: R.W / 2 + (x - R.cx) * R.s, y: R.H / 2 - (y - R.cy) * R.s });

    function addPart(p) {
        if (R.parts.length >= MAX_PARTS) R.parts.shift();
        R.parts.push(p);
    }
    function chips(x, y, mat, n, power) {
        const col = CHIP[mat] || CHIP.wood;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * TAU;
            const sp = (1.5 + Math.random() * 4) * (0.4 + power);
            addPart({ kind: "chip", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, life: 0.5 + Math.random() * 0.5, max: 1, col, s: 0.04 + Math.random() * 0.06, rot: Math.random() * 3, vr: (Math.random() - 0.5) * 12 });
        }
    }
    function dust(x, y, n, col, spread = 2.4, life = 0.6, s = 0.2) {
        for (let i = 0; i < n; i++) {
            addPart({ kind: "dust", x: x + (Math.random() - 0.5) * 0.3, y: y + Math.random() * 0.2, vx: (Math.random() - 0.5) * spread, vy: Math.random() * spread * 0.7, life: life * (0.6 + Math.random() * 0.6), max: life, col, s: s * (0.5 + Math.random()), rot: 0, vr: 0 });
        }
    }
    function feathers(x, y, col, n, power = 1) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * TAU;
            const sp = (1 + Math.random() * 3.5) * power;
            addPart({ kind: "feather", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1, life: 0.9 + Math.random() * 0.6, max: 1.5, col, s: 0.1, rot: Math.random() * 3, vr: (Math.random() - 0.5) * 10 });
        }
    }
    function pop(x, y, text, col = "#fffdf5", size = 18) {
        R.pops.push({ x, y, text, col, size, life: 1.1, max: 1.1 });
    }
    function ring(x, y, r, col) {
        R.rings.push({ x, y, r0: 0.1, r1: r, life: 0.45, max: 0.45, col });
    }
    function shakeBy(amt) {
        if (!reduceMotion) R.shake = Math.max(R.shake, amt);
    }

    // Turn one sim event into pictures. Sounds are chosen by the caller.
    R.handle = (ev) => {
        const x = Number(ev.x) || 0;
        const y = Number(ev.y) || 0;
        switch (ev.name) {
            case "launch":
                R.trail.length = 0;
                dust(SLING.x, SLING.y, 10, "#c9b48c", 2.2, 0.5, 0.18);
                break;
            case "hit": {
                const p = Math.max(0, Math.min(1, Number(ev.power) || 0));
                if (ev.kind === "cat") feathers(x, y, "#f7e6c4", 4 + Math.round(p * 6), 0.6 + p);
                else {
                    chips(x, y, ev.type, 3 + Math.round(p * 10), p);
                    dust(x, y, 2 + Math.round(p * 4), "#cbbba2", 1.6, 0.5, 0.14);
                }
                if (p > 0.6) shakeBy(0.12 * p);
                break;
            }
            case "crack":
                chips(x, y, ev.type, 3, 0.4);
                break;
            case "break": {
                const n = 6;
                for (let i = 0; i < n; i++) {
                    const a = Math.random() * TAU;
                    const sp = 1 + Math.random() * 3;
                    addPart({ kind: "chip", x: x + (Math.random() - 0.5) * (ev.w || 0.4), y: y + (Math.random() - 0.5) * (ev.h || 0.4), vx: (Number(ev.vx) || 0) * 0.5 + Math.cos(a) * sp, vy: (Number(ev.vy) || 0) * 0.5 + Math.sin(a) * sp, life: 0.8 + Math.random() * 0.5, max: 1.3, col: CHIP[ev.type] || CHIP.wood, s: 0.07 + Math.random() * 0.12, rot: Math.random() * 3, vr: (Math.random() - 0.5) * 14 });
                }
                shakeBy(0.1);
                break;
            }
            case "catdown":
                feathers(x, y, "#fffdf5", 10, 1.2);
                dust(x, y, 6, "#fff8e8", 2.5, 0.6, 0.2);
                break;
            case "points":
                // a cat knocked off the side still shows its points, just inside the edge
                if (ev.points) pop(Math.max(1.5, Math.min(WORLD_W - 1.5, x)), y + 0.3, "+" + Number(ev.points).toLocaleString("en-US"), "#fff4c2", 19);
                break;
            case "ability":
                if (ev.type === "tit") {
                    feathers(x, y, "#3c7ddc", 10, 1.4);
                    pop(x, y + 0.5, "Split!", "#bfe0ff", 18);
                } else if (ev.type === "swift") {
                    dust(x, y, 8, "#ffffff", 1, 0.35, 0.12);
                    pop(x, y + 0.5, "Zoom!", "#ffe7a8", 18);
                } else if (ev.type === "goose") {
                    feathers(x, y, "#fbfbf6", 8, 1);
                    pop(x, y + 0.5, "Egg!", "#ffe7a8", 18);
                } else if (ev.type === "puffin") pop(x, y + 0.5, "Boom!", "#ffd07a", 18);
                break;
            case "explode": {
                const r = Number(ev.r) || 2;
                ring(x, y, r, "#ffd27a");
                ring(x, y, r * 0.6, "#fff3d0");
                for (let i = 0; i < 18; i++) {
                    const a = Math.random() * TAU;
                    const sp = (2 + Math.random() * 5) * (r / 3);
                    addPart({ kind: "spark", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.5, max: 1.1, col: i % 3 ? "#ff8a2a" : "#fff0a8", s: 0.08 + Math.random() * 0.1, rot: 0, vr: 0 });
                }
                dust(x, y, 10, "#8a8075", 3, 0.9, 0.35);
                shakeBy(0.45);
                R.flashes.push({ life: 0.18, max: 0.18 });
                break;
            }
            case "poof":
                feathers(x, y, ev.type === "goose" ? "#fbfbf6" : ev.type === "tit" ? "#f4d23c" : "#c9a27a", 12, 1.2);
                pop(x, y + 0.4, "Pff", "#fffdf5", 16);
                break;
            default:
                break;
        }
    };

    // ---------------------------------------------------------- backgrounds (device pixels, cached per world)
    // Pale, low-contrast scenery so the play objects stand out. Outlines are thin, or none.
    function drawCloud(c, x, y, s, dark) {
        // drawn opaque into an offscreen canvas first, so no inner circle shows through, then
        // composited with alpha. Each cloud: all circles stroked, then all filled on top.
        const W2 = Math.ceil(s * 3);
        const H2 = Math.ceil(s * 2.4);
        const ox = s * 1.5;
        const oy = s * 1.2;
        const off = document.createElement("canvas");
        off.width = W2;
        off.height = H2;
        const o = off.getContext("2d");
        const parts = [
            [ox - s * 0.5, oy, s * 0.4],
            [ox, oy - s * 0.2, s * 0.55],
            [ox + s * 0.55, oy, s * 0.42],
        ];
        o.strokeStyle = dark ? "#1c2033" : "#2b1a10";
        o.lineWidth = Math.max(1.5, s * 0.035);
        for (const [px, py, pr] of parts) {
            o.beginPath();
            o.arc(px, py, pr, 0, TAU);
            o.stroke();
        }
        o.fillStyle = dark ? "#d9dcea" : "#fffdf6";
        for (const [px, py, pr] of parts) {
            o.beginPath();
            o.arc(px, py, pr, 0, TAU);
            o.fill();
        }
        c.save();
        c.globalAlpha = dark ? 0.55 : 0.9;
        c.drawImage(off, x - ox, y - oy);
        c.restore();
    }
    // A low rolling band from the left edge to the right edge; its top sits near base - amp.
    function hillBand(c, fw, base, amp, k1, k2, col) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, base);
        for (let x = 0; x <= fw; x += 8) c.lineTo(x, base - amp * (0.55 + 0.3 * Math.sin(x / k1) + 0.15 * Math.sin(x / k2 + 1)));
        c.lineTo(fw, base + 2000);
        c.lineTo(0, base + 2000);
        c.closePath();
        c.fill();
    }
    function buildFar() {
        const W = R.W;
        const H = R.H;
        const dpr = R.dpr;
        const fw = Math.ceil(W * 1.3 * dpr);
        const fh = Math.ceil(H * dpr);
        const cv = document.createElement("canvas");
        cv.width = fw;
        cv.height = fh;
        const c = cv.getContext("2d");
        const wd = WORLDS[R.world];
        const dk = R.dark;
        const sky = dk ? wd.skyDark : wd.sky;
        const base = H * 0.66 * dpr;
        const g = c.createLinearGradient(0, 0, 0, base);
        g.addColorStop(0, sky[0]);
        g.addColorStop(1, sky[1]);
        c.fillStyle = g;
        c.fillRect(0, 0, fw, fh);
        const u = dpr * Math.max(0.7, Math.min(1.5, H / 480));
        const rnd = rng(77 + R.world * 13);
        if (R.world === 0) {
            c.fillStyle = dk ? "#d8d4c0" : "#fff6c4";
            circle(c, fw * 0.86, H * 0.16 * dpr, 20 * u);
            c.fill();
            drawCloud(c, fw * 0.18, H * 0.14 * dpr, 46 * u, dk);
            drawCloud(c, fw * 0.5, H * 0.1 * dpr, 36 * u, dk);
            drawCloud(c, fw * 0.66, H * 0.22 * dpr, 28 * u, dk);
            hillBand(c, fw, base, 90 * u, 260 * u, 110 * u, dk ? "#3f5c52" : "#d6ecc6");
            hillBand(c, fw, base, 55 * u, 170 * u, 70 * u, dk ? "#34504a" : "#c2e2b2");
            c.fillStyle = dk ? "#2c4a40" : "#b2dca0";
            for (let i = 0; i < 16; i++) {
                const x = rnd() * fw;
                circle(c, x, base - 28 * u - rnd() * 40 * u, (9 + rnd() * 7) * u);
                c.fill();
            }
        } else if (R.world === 1) {
            // a pale brick wall with lit windows
            const top = base - H * 0.45 * dpr;
            c.fillStyle = dk ? "#5a3d4f" : "#eccaa8";
            c.fillRect(0, top, fw, base - top);
            c.strokeStyle = dk ? "rgba(20,10,20,0.3)" : "rgba(170,110,80,0.3)";
            c.lineWidth = 1.5 * u;
            for (let y = top; y < base; y += 18 * u) {
                c.beginPath();
                c.moveTo(0, y);
                c.lineTo(fw, y);
                c.stroke();
                const off = (Math.round(y / (18 * u)) % 2) * 24 * u;
                for (let x = off; x < fw; x += 48 * u) {
                    c.beginPath();
                    c.moveTo(x, y);
                    c.lineTo(x, y + 18 * u);
                    c.stroke();
                }
            }
            for (let i = 0; i < 6; i++) {
                c.fillStyle = dk ? "#f0d39a" : "#fff2c8";
                c.fillRect((0.05 + i * 0.165) * fw, top + (base - top) * 0.22, 40 * u, 56 * u);
            }
        } else {
            // rooftops at dusk: a pale skyline, a moon, a few stars
            c.fillStyle = dk ? "#fff7d8" : "#fff8dc";
            circle(c, fw * 0.14, H * 0.16 * dpr, 16 * u);
            c.fill();
            for (let i = 0; i < 40; i++) {
                c.fillStyle = `rgba(255,255,240,${0.25 + rnd() * 0.4})`;
                circle(c, rnd() * fw, rnd() * H * 0.35 * dpr, (0.6 + rnd()) * u);
                c.fill();
            }
            c.fillStyle = dk ? "#3a4670" : "#a9b4d4";
            let x = 0;
            while (x < fw) {
                const bw2 = (36 + rnd() * 60) * u;
                const bh2 = (40 + rnd() * 100) * u;
                c.fillRect(x, base - bh2, bw2, bh2 + 40 * u);
                x += bw2 + 6 * u;
            }
        }
        R.far = cv;
        R.farW = fw;
        R.farKey = [R.W, R.H, dpr, R.world, dk].join("|");
    }

    // A round bush sitting on the ground line, pale and without outline.
    function bush(x, s) {
        ctx.fillStyle = R.dark ? "#2f5a43" : "#8fcb6b";
        circle(ctx, x - 0.35 * s, 0.1, 0.42 * s);
        ctx.fill();
        circle(ctx, x + 0.35 * s, 0.1, 0.42 * s);
        ctx.fill();
        circle(ctx, x, 0.32 * s, 0.5 * s);
        ctx.fill();
        ctx.fillStyle = R.dark ? "#3c6e54" : "#bfe6a4";
        circle(ctx, x - 0.12 * s, 0.4 * s, 0.14 * s);
        ctx.fill();
    }
    function drawDecor() {
        const dk = R.dark;
        const r = rng(41 + R.world * 17);
        if (R.world === 0) {
            // a shed on the left, a fence on the right, bushes and flowers on the ground line
            ctx.fillStyle = dk ? "#7b5a48" : "#e7b98a";
            ctx.fillRect(-0.6, 0, 2.6, 1.9);
            ctx.fillStyle = dk ? "#5b3a2c" : "#c97c5d";
            ctx.beginPath();
            ctx.moveTo(-0.9, 1.9);
            ctx.lineTo(0.7, 3.0);
            ctx.lineTo(2.3, 1.9);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = dk ? "#6e5a43" : "#f3e5c2";
            for (let x = 7.2; x < 11.4; x += 0.55) ctx.fillRect(x, 0, 0.12, 1.0);
            ctx.fillRect(7.2, 0.62, 4.3, 0.1);
            ctx.fillRect(7.2, 0.3, 4.3, 0.1);
            for (const x of [6.0, 12.1, 15.4, 18.2, 22.8, 28.5, 31.4]) bush(x, 1);
            for (let i = 0; i < 22; i++) {
                ctx.fillStyle = ["#f7a1b8", "#ffe06a", "#ffffff"][i % 3];
                circle(ctx, r() * WORLD_W, 0.07, 0.07);
                ctx.fill();
            }
        } else if (R.world === 1) {
            // lamp posts with a soft glow, wheelie bins by the wall
            for (const x of [1.2, 15.2, 29.5]) {
                ctx.fillStyle = dk ? "#4a4650" : "#9d958d";
                ctx.fillRect(x - 0.05, 0, 0.1, 4.2);
                ctx.fillStyle = dk ? "rgba(255,230,160,0.18)" : "rgba(255,240,190,0.55)";
                circle(ctx, x, 4.3, 0.9);
                ctx.fill();
                ctx.fillStyle = dk ? "#ffe6a0" : "#fff1b8";
                circle(ctx, x, 4.3, 0.18);
                ctx.fill();
            }
            for (const x of [6.5, 21.7]) {
                ctx.fillStyle = dk ? "#5c5f66" : "#9fa3a8";
                ctx.fillRect(x, 0, 0.8, 0.9);
                ctx.fillStyle = dk ? "#4a4d53" : "#b7bbc0";
                ctx.fillRect(x - 0.05, 0.9, 0.9, 0.1);
            }
        } else {
            // chimneys with a little smoke
            for (const x of [3.1, 19.5, 26.2]) {
                ctx.fillStyle = dk ? "#7a5a52" : "#c39a86";
                ctx.fillRect(x, 0, 0.9, 1.4);
                ctx.fillStyle = dk ? "#5a423c" : "#a57f6e";
                ctx.fillRect(x - 0.08, 1.4, 1.06, 0.14);
                ctx.fillStyle = dk ? "rgba(200,200,220,0.15)" : "rgba(255,255,255,0.5)";
                circle(ctx, x + 0.4, 2.2, 0.35);
                ctx.fill();
            }
        }
    }

    function drawGround() {
        const wd = WORLDS[R.world];
        const dk = R.dark;
        ctx.fillStyle = dk ? wd.soilDark : wd.soil;
        ctx.fillRect(-4, -60, WORLD_W + 8, 60);
        // the visible edge: grass, paving or roof tiles, 0.6 m deep
        ctx.fillStyle = dk ? wd.groundDark : wd.ground;
        ctx.fillRect(-4, -0.6, WORLD_W + 8, 0.6);
        ctx.fillStyle = "rgba(0,0,0,0.12)";
        ctx.fillRect(-4, -0.64, WORLD_W + 8, 0.05);
        const r = rng(9 + R.world * 31);
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        for (let i = 0; i < 70; i++) {
            circle(ctx, -2 + r() * (WORLD_W + 4), -1 - r() * 12, 0.05 + r() * 0.08);
            ctx.fill();
        }
        ctx.lineCap = "round";
        if (R.world === 0) {
            ctx.strokeStyle = dk ? "rgba(140,200,120,0.4)" : "rgba(70,120,50,0.45)";
            ctx.lineWidth = 0.04;
            for (let x = 0; x < WORLD_W; x += 0.35) {
                ctx.beginPath();
                ctx.moveTo(x, -0.04);
                ctx.lineTo(x + 0.04, 0.1 + r() * 0.08);
                ctx.stroke();
            }
        } else if (R.world === 1) {
            ctx.strokeStyle = "rgba(60,50,40,0.25)";
            ctx.lineWidth = 0.03;
            for (let x = 0; x < WORLD_W; x += 0.9) {
                ctx.beginPath();
                ctx.moveTo(x, -0.6);
                ctx.lineTo(x, 0);
                ctx.stroke();
            }
        } else {
            ctx.strokeStyle = "rgba(20,25,40,0.35)";
            ctx.lineWidth = 0.03;
            for (let x = 0; x < WORLD_W; x += 0.5) {
                ctx.beginPath();
                ctx.arc(x, -0.3, 0.25, Math.PI, 0);
                ctx.stroke();
            }
        }
        drawDecor();
    }

    // ---------------------------------------------------------- bodies
    function drawBody(c, b, mood) {
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.angle);
        if (b.kind === "block") {
            const f = b.maxHp > 0 ? b.hp / b.maxHp : 1;
            const img = blockImage(b, f < 0.34 ? 2 : f < 0.67 ? 1 : 0);
            // the context is y up and the picture's row 0 is the shape's top: flip it, or blocks float and roofs invert
            c.scale(1, -1);
            c.drawImage(img.cv, img.x, -img.y, img.w, img.h);
        } else if (b.kind === "cat") drawCat(c, b.type, b.r, mood);
        else if (b.kind === "egg") drawEgg(c, b.r || 0.3);
        else if (b.kind === "bird") (BIRD_DRAW[b.type] || drawRobin)(c, b.r || 0.4);
        c.restore();
    }
    function catMood(b, birds, t) {
        const f = b.maxHp > 0 ? b.hp / b.maxHp : 1;
        let worried = false;
        for (const bd of birds) {
            if (Math.hypot(bd.x - b.x, bd.y - b.y) < 3.6) {
                worried = true;
                break;
            }
        }
        let at = R.blinkAt.get(b.id);
        if (at === undefined) {
            at = t + 2 + Math.random() * 3;
            R.blinkAt.set(b.id, at);
        }
        const blink = t >= at && t < at + 0.12;
        if (t >= at + 0.12) R.blinkAt.set(b.id, t + 2.2 + Math.random() * 3.4);
        return { worried, hurt: f < 0.5, blink };
    }

    // Wooden Y fork: trunk up from the ground, two prongs meeting it. Back prong is drawn behind
    // the bird, front prong over it. Bands are tied to the prong tips.
    const FORK_JOIN = { x: SLING.x, y: SLING.y + 0.2 };
    const TIP_L = { x: SLING.x - 0.42, y: SLING.y + 0.82 };
    const TIP_R = { x: SLING.x + 0.42, y: SLING.y + 0.82 };
    function woodStroke(c, pts, w, col) {
        c.beginPath();
        c.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
        c.strokeStyle = INK;
        c.lineWidth = w + 0.08;
        c.stroke();
        c.strokeStyle = col;
        c.lineWidth = w;
        c.stroke();
    }
    function forkBack(c) {
        const wood = R.dark ? "#7a5234" : "#a8733f";
        woodStroke(c, [{ x: SLING.x, y: 0 }, FORK_JOIN], 0.3, wood);
        woodStroke(c, [FORK_JOIN, TIP_L], 0.2, wood);
        c.fillStyle = INK;
        circle(c, TIP_L.x, TIP_L.y, 0.05);
        c.fill();
    }
    function forkFront(c) {
        const wood = R.dark ? "#7a5234" : "#a8733f";
        woodStroke(c, [FORK_JOIN, TIP_R], 0.2, wood);
        c.fillStyle = INK;
        circle(c, TIP_R.x, TIP_R.y, 0.05);
        c.fill();
    }
    // Band from a prong tip to the pouch (or to the rest point when relaxed).
    function drawBand(c, mode, at, r) {
        const tip = mode === "left" ? TIP_L : TIP_R;
        c.save();
        c.lineCap = "round";
        const end = { x: at.x + (mode === "left" ? -r * 0.3 : r * 0.3), y: at.y + r * 0.15 };
        c.beginPath();
        c.moveTo(tip.x, tip.y);
        c.lineTo(end.x, end.y);
        c.strokeStyle = INK;
        c.lineWidth = 0.1;
        c.stroke();
        c.strokeStyle = "#4a2c18";
        c.lineWidth = 0.05;
        c.stroke();
        c.restore();
    }
    // Leather pouch that holds the bird; drawn between the bands and the bird.
    function drawPouch(c, at, r) {
        c.save();
        c.fillStyle = R.dark ? "#8a5a3a" : "#c58f58";
        c.strokeStyle = INK;
        c.lineWidth = 0.05;
        c.beginPath();
        c.ellipse(at.x - r * 0.45, at.y - r * 0.05, r * 0.55, r * 0.28, 0, 0, TAU);
        c.fill();
        c.stroke();
        c.restore();
    }

    // ---------------------------------------------------------- frame
    // st: { sim, prev: Map(id -> {x,y,angle}), alpha, pull: {x,y}|null, path: [{x,y}],
    //       phase, follow: {x,y}|null, sling: bool }
    R.render = (st, dt) => {
        const c = ctx;
        R.time += dt;
        const t = R.time;
        // portrait shows the whole level while aiming, and zooms in to follow a flying bird
        const zTarget = R.portrait && st.follow ? 16 : WORLD_W;
        R.zoomW = (R.zoomW || WORLD_W) + (zTarget - (R.zoomW || WORLD_W)) * Math.min(1, dt * 2.5);
        R.s = R.scale();
        if (R.farKey !== [R.W, R.H, R.dpr, R.world, R.dark].join("|")) buildFar();

        // camera: landscape shows the whole world; portrait follows the sling or a flying bird
        const half = R.halfWorld();
        let want = WORLD_W / 2;
        if (R.portrait) {
            want = st.follow ? st.follow.x + 2.5 : WORLD_W / 2;
        }
        const lo = Math.min(half, WORLD_W / 2);
        const hi = Math.max(WORLD_W - half, WORLD_W / 2);
        want = Math.max(lo, Math.min(hi, want));
        R.cx += (want - R.cx) * Math.min(1, dt * 4);
        // portrait keeps the ground line 72% down, whatever the zoom
        R.cy = R.portrait ? (0.22 * R.H) / R.s : CAM_Y;
        if (R.shake > 0.001) R.shake *= Math.max(0, 1 - dt * 9);
        else R.shake = 0;
        const sx = R.shake ? (Math.random() - 0.5) * R.shake : 0;
        const sy = R.shake ? (Math.random() - 0.5) * R.shake : 0;

        const dpr = R.dpr;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, R.W, R.H);
        const par = (0.5 - R.cx / WORLD_W) * R.W * 0.22;
        c.drawImage(R.far, -0.15 * R.W + par, 0, R.farW / dpr, R.H);

        // world space: y up, 1 unit = 1 metre
        const ox = R.W / 2 - R.cx * R.s + sx * R.s;
        const oy = R.H / 2 + R.cy * R.s + sy * R.s;
        c.setTransform(dpr * R.s, 0, 0, -dpr * R.s, dpr * ox, dpr * oy);
        c.lineJoin = "round";
        c.lineCap = "round";
        drawGround();

        // sling fork, back part (behind the bird)
        c.save();
        forkBack(c);
        c.restore();

        // interpolated bodies
        const alpha = st.alpha || 0;
        const pos = (b) => {
            const p = st.prev && st.prev.get(b.id);
            if (!p) return { x: b.x, y: b.y, angle: b.angle };
            return { x: p.x + (b.x - p.x) * alpha, y: p.y + (b.y - p.y) * alpha, angle: p.angle + (b.angle - p.angle) * alpha };
        };
        const draws = st.sim.bodies.map((b) => ({ b, p: pos(b) }));
        const rank = { block: 0, egg: 1, cat: 2, bird: 3 };
        draws.sort((a, b) => (rank[a.b.kind] ?? 4) - (rank[b.b.kind] ?? 4));
        const flying = st.sim.bodies.filter((b) => b.kind === "bird" && b.launched);
        for (const { b, p } of draws) {
            // triangle verts come in world metres: turn them into body-local ones
            let verts;
            if (b.shape === "tri" && b.verts) {
                const ca = Math.cos(-b.angle);
                const sa = Math.sin(-b.angle);
                verts = b.verts.map((q) => {
                    const dx = q.x - b.x;
                    const dy = q.y - b.y;
                    return [dx * ca - dy * sa, dx * sa + dy * ca];
                });
            }
            const v = { id: b.id, kind: b.kind, type: b.type, shape: b.shape, w: b.w, h: b.h, r: b.r, hp: b.hp, maxHp: b.maxHp, verts, x: p.x, y: p.y, angle: p.angle };
            const mood = b.kind === "cat" ? catMood(b, flying.map((f) => pos(f)), t) : null;
            drawBody(c, v, mood);
        }

        const q = st.sim.queue || [];
        if (st.sling !== false) {
            for (let i = 1; i < q.length && i < 6; i++) {
                const r = BIRD_RADIUS[q[i]] || 0.4;
                c.save();
                c.translate(SLING.x - 1.2 - (i - 1) * 0.85, r);
                (BIRD_DRAW[q[i]] || drawRobin)(c, r);
                c.restore();
            }
        }

        // front prong sits under the bird so its face stays visible; only the front band and pouch go over it
        forkFront(c);
        if (st.phase === "aim" && q.length) {
            const rr = BIRD_RADIUS[q[0]] || 0.4;
            const bob = st.pull ? 0 : Math.sin(t * 3) * 0.03;
            const at = { x: SLING.x + (st.pull ? st.pull.x : 0), y: SLING.y + (st.pull ? st.pull.y : 0) + bob };
            drawBand(c, "left", at, rr);
            drawBand(c, "right", at, rr);
            c.save();
            c.translate(at.x, at.y);
            c.rotate(st.pull ? Math.atan2(-st.pull.y, -st.pull.x) * 0.12 : 0);
            (BIRD_DRAW[q[0]] || drawRobin)(c, rr);
            c.restore();
            drawPouch(c, at, rr);
            if (st.path) {
                for (let i = 0; i < st.path.length; i++) {
                    const pt = st.path[i];
                    const a = 0.9 - (i / st.path.length) * 0.6;
                    c.fillStyle = `rgba(255,250,235,${a})`;
                    c.strokeStyle = `rgba(43,26,16,${a})`;
                    c.lineWidth = 0.03;
                    circle(c, pt.x, pt.y, 0.11 - i * 0.004);
                    c.fill();
                    c.stroke();
                }
            }
        }

        // relaxed bands once the bird has left
        if (st.phase !== "aim" || !q.length) {
            drawBand(c, "left", SLING, 0);
            drawBand(c, "right", SLING, 0);
        }

        // dots of the last shot
        R.trailTimer -= dt;
        if (flying.length && R.trailTimer <= 0) {
            R.trailTimer = 0.05;
            const p0 = pos(flying[0]);
            R.trail.push({ x: p0.x, y: p0.y, life: 1.2 });
            if (R.trail.length > 90) R.trail.shift();
        }
        for (const tr of R.trail) tr.life -= dt;
        R.trail = R.trail.filter((tr) => tr.life > 0);
        for (const tr of R.trail) {
            c.fillStyle = `rgba(255,250,235,${Math.min(0.8, tr.life) * 0.7})`;
            circle(c, tr.x, tr.y, 0.06);
            c.fill();
        }

        // particles and rings
        for (const p of R.parts) {
            p.life -= dt;
            p.vy += (p.kind === "dust" ? 0.6 : -9.8) * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vr * dt;
            if (p.y < 0 && p.kind !== "dust") {
                p.y = 0;
                p.vy = -p.vy * 0.35;
                p.vx *= 0.6;
            }
        }
        R.parts = R.parts.filter((p) => p.life > 0);
        for (const p of R.parts) {
            const a = Math.max(0, Math.min(1, p.life / p.max));
            if (p.kind === "dust") {
                c.fillStyle = `rgba(${colorRgb(p.col)},${a * 0.55})`;
                circle(c, p.x, p.y, p.s * (1 + (1 - a) * 1.5));
                c.fill();
            } else if (p.kind === "feather") {
                c.save();
                c.translate(p.x, p.y);
                c.rotate(p.rot);
                c.fillStyle = p.col;
                c.globalAlpha = a;
                ell(c, 0, 0, p.s * 1.2, p.s * 0.5);
                c.fill();
                c.strokeStyle = `rgba(43,26,16,${a})`;
                c.lineWidth = 0.02;
                c.stroke();
                c.restore();
            } else if (p.kind === "spark") {
                c.fillStyle = p.col;
                c.globalAlpha = a;
                circle(c, p.x, p.y, p.s * a + 0.02);
                c.fill();
            } else {
                c.save();
                c.translate(p.x, p.y);
                c.rotate(p.rot);
                c.fillStyle = p.col;
                c.globalAlpha = Math.min(1, a * 1.5);
                c.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2);
                c.strokeStyle = `rgba(43,26,16,${a})`;
                c.lineWidth = 0.02;
                c.strokeRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2);
                c.restore();
            }
            c.globalAlpha = 1;
        }
        for (const rg of R.rings) {
            rg.life -= dt;
            const k = 1 - Math.max(0, rg.life) / rg.max;
            c.strokeStyle = rg.col;
            c.globalAlpha = Math.max(0, 1 - k);
            c.lineWidth = 0.25 * (1 - k) + 0.05;
            circle(c, rg.x, rg.y, rg.r0 + (rg.r1 - rg.r0) * k);
            c.stroke();
            c.globalAlpha = 1;
        }
        R.rings = R.rings.filter((rg) => rg.life > 0);

        // device space: score pops and the blast flash
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const p of R.pops) p.life -= dt;
        R.pops = R.pops.filter((p) => p.life > 0);
        for (const p of R.pops) {
            const k = 1 - p.life / p.max;
            const at2 = R.worldToCss(p.x, p.y + k * 0.8);
            c.globalAlpha = Math.max(0, Math.min(1, p.life / 0.4));
            c.font = `bold ${p.size}px "Arial Black", "Trebuchet MS", sans-serif`;
            c.textAlign = "center";
            c.lineWidth = 4;
            c.strokeStyle = INK;
            c.strokeText(p.text, at2.x, at2.y);
            c.fillStyle = p.col;
            c.fillText(p.text, at2.x, at2.y);
            c.globalAlpha = 1;
        }
        for (const f of R.flashes) f.life -= dt;
        R.flashes = R.flashes.filter((f) => f.life > 0);
        const fa = R.flashes.reduce((m, f) => Math.max(m, f.life / f.max), 0);
        if (fa > 0) {
            c.fillStyle = `rgba(255,240,200,${fa * 0.5})`;
            c.fillRect(0, 0, R.W, R.H);
        }
    };

    return R;
}

// Draw one bird in local metres (the caller sets the transform and rotation).
export function drawBird(c, type, r) {
    (BIRD_DRAW[type] || drawRobin)(c, r);
}
