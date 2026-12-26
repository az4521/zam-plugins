// Draws a frame of the flat board: the lit hexes, the figures and the effects. The methods are
// copied onto the board (see board2d.js).
import { lessMotion } from "../motion.js";
import { DIRS } from "../rules.js";
import { hexCentre, smooth, SQRT3 } from "../board/geometry.js";
import { pickedPlaces } from "../board/labels.js";
import { cellSize, DRAGON_SHEET, DWARF_SHEET, FACINGS, FLIGHT_SHEET, nearness, project } from "./camera.js";
import { HURT_TIME, newState } from "./figures.js";

/** What the hexes glow in, as red, green and blue: within reach, a target, a target under the pointer, any other hex there, a picked dwarf's, and one where a tap does nothing. */
const REACH = "58, 134, 186";
const TARGET = "108, 184, 212";
const AIMED = "172, 233, 248";
const HOVER = "214, 207, 192";
const PICKED = "232, 180, 84";
const WRONG = "226, 48, 34";

/** The glows that lightHex has shown so far: few, since a pulse passes through few depths. */
const glowPictures = new Map();
const GLOW_SIZE = 160;

/** A picture of a hex's glow, seen from straight above and 2 units across (see lightHex). */
function glowPicture(colour, edge, depth) {
    const rounded = Math.round(depth * 50) / 50;
    const key = `${colour} ${edge} ${rounded}`;
    let picture = glowPictures.get(key);
    if (picture) return picture;
    picture = Object.assign(document.createElement("canvas"), { width: GLOW_SIZE, height: GLOW_SIZE });
    const c = picture.getContext("2d");
    const pixels = c.createImageData(GLOW_SIZE, GLOW_SIZE);
    const [red, green, blue] = colour.split(", ").map(Number);
    for (let i = 0; i < GLOW_SIZE * GLOW_SIZE; i++) {
        const x = Math.abs((2 * ((i % GLOW_SIZE) + 0.5)) / GLOW_SIZE - 1);
        const z = Math.abs((2 * (Math.floor(i / GLOW_SIZE) + 0.5)) / GLOW_SIZE - 1);
        const fromEdge = SQRT3 / 2 - Math.max(z, (z + x * SQRT3) / 2);
        const strength = edge * Math.min(1, Math.max(0, 1 - fromEdge / rounded));
        pixels.data.set([red, green, blue, 255 * strength], i * 4);
    }
    c.putImageData(pixels, 0, 0);
    glowPictures.set(key, picture);
    return picture;
}

/** How solid a dwarf still is on the hex he is about to leave. */
const LEAVING = 0.3;

export const drawMethods = {
    /** Draws a frame: the lit hexes and the shadows on the ground, then everything that stands on it. */
    draw() {
        const c = this.canvas.getContext("2d");
        c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
        c.clearRect(0, 0, this.width, this.height);
        c.imageSmoothingQuality = "high";

        const standing = [...this.plannedDwarves(), ...this.figures().map((figure) => ({ figure, opacity: this.opacityOf(figure) }))];
        this.drawHexes(c);
        for (const effect of this.effects) if (effect.kind === "ring") this.drawPulse(c, effect, this.progressOf(effect));
        for (const { figure, opacity } of standing) this.drawShadow(c, figure, opacity);

        // what is nearer to the viewer covers what is farther away
        const layers = standing.map(({ figure, opacity }) => ({ at: nearness(this.shownAt(figure)), paint: () => this.drawFigure(c, figure, opacity) }));
        for (const effect of this.effects) layers.push(...this.effectLayers(c, effect));
        layers.sort((a, b) => a.at - b.at);
        for (const { paint } of layers) paint();
    },

    /** How far an effect has played, from 0 to 1. */
    progressOf(effect) {
        return (this.time - effect.start) / effect.length;
    },

    /** How solid a figure is: a dwarf on the hovered hex, before the player places him there, and one whose move is picked are fainter. */
    opacityOf(figure) {
        if (figure === this.dragon) return 1;
        const { ghost, leaves } = this.view.dwarves[figure.number];
        return leaves ? LEAVING : ghost ? 0.75 : 1;
    },

    /** The plan of a move: a fainter copy of each moving dwarf where it would take him. */
    plannedDwarves() {
        return this.view.dwarves.flatMap(({ pos, preview, leaves }, i) => {
            if (!pos || !preview) return [];
            const { x, z } = hexCentre(preview[0], preview[1]);
            const figure = { ...this.dwarves[i], ...newState(), at: { x, y: 0, z }, visible: true };
            return [{ figure, opacity: leaves ? 0.8 : 0.55 }];
        });
    },

    /** What an effect draws, each part with how near to the viewer it is. */
    effectLayers(c, effect) {
        const progress = this.progressOf(effect);
        const inFront = Infinity;
        switch (effect.kind) {
            case "fire": {
                // the dragon's head hides the flames it breathes away from the viewer
                const isAway = hexCentre(...DIRS[effect.dir]).z < 0;
                const at = isAway ? nearness(this.dragon.at) - 0.01 : inFront;
                return [{ at, paint: () => this.drawFire(c, effect, progress) }];
            }
            case "bolt":
                return [{ at: inFront, paint: () => this.drawBolt(c, effect, progress) }];
            case "net":
                return [{ at: inFront, paint: () => this.drawNet(c, effect, progress) }];
            case "dust":
                // the ring of dust rolls out behind the figure and in front of it
                return [-1, 1].map((side) => ({ at: nearness(effect.at) + side * 0.01, paint: () => this.drawDust(c, effect, progress, side) }));
            default:
                return [];
        }
    },

    /** A widening ring around a dwarf, for "pick one of these"; for less motion it only fades. */
    drawPulse(c, { figure }, progress) {
        this.drawGroundRing(c, figure, 0.5 + 0.9 * (lessMotion() ? 0.5 : progress), `rgba(127, 224, 255, ${0.9 * (1 - progress)})`);
    },

    /** Lights the hexes the player can pick, points at, or could reach. */
    drawHexes(c) {
        const { view } = this;
        // for less motion a target holds still at its brightest
        const pulse = lessMotion() ? 1 : 0.5 + 0.5 * Math.sin(this.pulseTime * 4);
        const picked = view.pickedDwarves || [];
        const hovered = [view.hover, ...(view.aimedHexes || [])].filter(Boolean);
        const isHover = (h) => hovered.some((a) => h[0] === a[0] && h[1] === a[1]);
        const isTarget = (h) => view.targetHexes.some((t) => t[0] === h[0] && t[1] === h[1]);

        const places = pickedPlaces(view);
        const isPicked = (h) => places.some((p) => p[0] === h[0] && p[1] === h[1]);

        for (const h of view.reachHexes || []) if (!isTarget(h) && !isHover(h) && !isPicked(h)) this.lightHex(c, h, REACH, { line: 0.017, edge: 0.43, depth: 0.32 });
        for (const h of view.targetHexes) {
            if (isPicked(h)) continue;
            if (isHover(h)) this.lightHex(c, h, AIMED, { line: 0.05, edge: 1, depth: 0.8 });
            else this.lightHex(c, h, TARGET, { line: 0.026, edge: 0.95, depth: 0.32 + 0.14 * pulse });
        }
        if (view.hover && !isTarget(view.hover) && !isPicked(view.hover)) this.lightHex(c, view.hover, HOVER, { line: 0.024, edge: 0.45, depth: 0.34 });
        for (const hex of places) this.lightHex(c, hex, PICKED, { line: 0.042, edge: 1, depth: 0.5, inner: 0.14 });
        const { hex, glow } = this.tapAnswer;
        if (glow) {
            c.save();
            // light on the 3D board is stronger than paint here
            c.globalAlpha = Math.min(1, 1.5 * glow);
            this.lightHex(c, hex, WRONG, { line: 0.05, edge: 1, depth: 0.9 });
            c.restore();
        }

        for (const i of view.reachDwarves || []) this.drawGroundRing(c, this.dwarves[i], 0.6, "rgba(255, 211, 110, 0.45)");
        for (const i of view.targetDwarves) if (!picked.includes(i)) this.drawGroundRing(c, this.dwarves[i], 0.6 + 0.04 * pulse, `rgba(255, 211, 110, ${isHover(view.dwarves[i].pos) ? 1 : 0.55 + 0.45 * pulse})`);
        // golden rings are for the dwarves to tap; what a play is aimed at is blue, like the hexes
        const { dragonRing } = view;
        if (dragonRing) this.drawGroundRing(c, this.dragon, dragonRing === "still" ? 0.88 : 0.88 + 0.04 * pulse, `rgba(${TARGET}, ${dragonRing === "still" ? 0.65 : 0.65 + 0.35 * pulse})`);
    },

    /**
     * Has a hex glow in the `colour` (its red, green and blue) from its edge inwards, like the 3D board's
     * (see board/hexes.js): light of the strength `edge` at the edge, gone `depth` further in, and a line
     * `line` wide along it. `inner` draws a second, thin line that far inside.
     */
    lightHex(c, [q, r], colour, { line, edge, depth, inner = 0 }) {
        const centre = hexCentre(q, r);
        const trace = (radius) => {
            c.beginPath();
            for (let k = 0; k < 6; k++) {
                const angle = (Math.PI / 3) * k;
                const at = this.toScreen(centre.x + radius * Math.cos(angle), 0, centre.z + radius * Math.sin(angle));
                c.lineTo(at.x, at.y);
            }
            c.closePath();
        };
        const at = this.toScreen(centre.x, 0, centre.z);
        const onGround = (paint) => {
            c.save();
            c.translate(at.x, at.y);
            c.scale(at.unit, at.unit * project(0, 0, 1).y);
            paint();
            c.restore();
        };
        // a line as wide on the ground whichever way it runs
        const stroke = (width, alpha) =>
            onGround(() => {
                c.lineWidth = width;
                c.strokeStyle = `rgba(${colour}, ${alpha})`;
                c.stroke();
            });
        c.save();
        trace(1);
        c.clip();
        onGround(() => c.drawImage(glowPicture(colour, edge, depth), -1, -1, 2, 2));
        // the outer half of it is cut off
        stroke(2 * line, 0.55);
        if (inner) {
            trace(1 - (2 * inner) / SQRT3);
            stroke(0.02, 0.5);
        }
        c.restore();
    },

    /** A ring lying on the ground around a figure. */
    drawGroundRing(c, figure, radius, colour) {
        if (!figure.at) return;
        const at = this.toScreen(figure.at.x, 0, figure.at.z);
        const flatness = project(0, 0, 1).y;
        c.beginPath();
        c.ellipse(at.x, at.y, radius * at.unit, radius * flatness * at.unit, 0, 0, 2 * Math.PI);
        c.lineWidth = 0.09 * at.unit;
        c.strokeStyle = colour;
        c.stroke();
    },

    /** Draws a figure in its pose, from its sheet. */
    drawFigure(c, figure, opacity) {
        const pose = this.poseOf(figure);
        const { sheet, image } = this.sheetFor(figure, pose);
        const cell = cellSize(sheet);
        const angle = this.angleOf(figure);
        const column = nearestFacing(angle) * cell;
        const row = Object.keys(sheet.poses).indexOf(pose) * cell;

        const { x, y, z } = this.shownAt(figure);
        const foot = this.toScreen(x, y, z);
        const half = sheet.halfSize * foot.unit;
        const lift = sheet.lift * foot.unit;
        const paint = () => c.drawImage(image, column, row, cell, cell, -half, -lift - half, 2 * half, 2 * half);

        // a slow breath: the figure stretches a little from its base up
        const breath = pose === "idle" ? 1 + 0.012 * Math.sin(this.time * 2.2 + figure.number * 1.7) : 1;
        c.save();
        c.translate(foot.x, foot.y);
        c.scale(isMirrored(angle) ? -1 : 1, breath);
        c.globalAlpha = opacity;
        paint();

        const sinceHurt = (this.time - figure.hurtAt) / HURT_TIME;
        if (sinceHurt < 1 && !lessMotion()) {
            // a flash of light over the picture's own shape; without it he still reels (see hurt in play.js)
            c.globalCompositeOperation = "lighter";
            c.globalAlpha = 0.6 * (1 - sinceHurt);
            paint();
        }
        c.restore();
    },

    /** The sheet and picture that hold a figure's pose. */
    sheetFor(figure, pose) {
        if (figure !== this.dragon) return { sheet: DWARF_SHEET, image: this.images["dwarf" + figure.number] };
        if (pose in FLIGHT_SHEET.poses) return { sheet: FLIGHT_SHEET, image: this.images.flight };
        return { sheet: DRAGON_SHEET, image: this.images.dragon };
    },

    /** The soft shadow on the ground under a figure: smaller and fainter the higher it is. */
    drawShadow(c, figure, opacity) {
        const isDragon = figure === this.dragon;
        const { x, y, z } = this.shownAt(figure);
        const height = Math.min(y, 4);
        const at = this.toScreen(x, 0, z);
        const radius = (isDragon ? 1.36 : 0.68) - 0.12 * height;
        const strength = opacity * (0.6 - 0.09 * height);
        this.drawGlow(c, at, radius * at.unit, project(0, 0, 1).y, `rgba(8, 10, 4, ${strength})`, "rgba(8, 10, 4, 0)", 0.25);
    },

    /** A soft round spot, pressed flat by `flatness`. It starts to fade at `core`, a share of its radius. */
    drawGlow(c, at, radius, flatness, inner, outer, core = 0) {
        c.save();
        c.translate(at.x, at.y);
        c.scale(1, flatness);
        const glow = c.createRadialGradient(0, 0, 0, 0, 0, radius);
        glow.addColorStop(core, inner);
        glow.addColorStop(1, outer);
        c.fillStyle = glow;
        c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
        c.restore();
    },

    /**
     * The dragon's fire: flames that shoot along its line of hexes, white-hot at first and red as they burn out.
     * They start with a burst and thin out at the end. Off a guard, `guard` hexes away, they splash to both sides.
     */
    drawFire(c, { dir, guard }, t) {
        const from = this.dragon.at;
        const step = hexCentre(...DIRS[dir]);
        const along = this.alongFire(dir, Math.min(1.6, guard - 0.3));
        c.save();
        c.globalCompositeOperation = "lighter";
        // the light it throws on the ground
        const strength = Math.min(1, t * 5, (1 - t) * 3);
        const lit = this.toScreen(along.x, 0, along.z);
        this.drawGlow(c, lit, 2.6 * lit.unit, 0.75, `rgba(255, 120, 30, ${0.4 * strength})`, "rgba(255, 80, 0, 0)");
        const flames = 70;
        const root = this.toScreen(from.x, 0, from.z);
        const line = Math.atan2(lit.y - root.y, lit.x - root.x);
        for (let i = 0; i < flames; i++) {
            // each flame leaves the mouth at its own moment, the first few together, and lives for a third of the burst
            const share = i / flames;
            const age = (t - Math.max(0, share - 0.1) * 0.71) / 0.36;
            if (age <= 0 || age >= 1) continue;
            let spread = scatter(i) * (share < 0.1 ? 1.2 : 0.75) * age;
            let reach = 0.55 + (2.1 + 0.5 * scatter(i + 500)) * age;
            const past = Math.max(0, reach - (guard - 0.25));
            // how far the splash has carried it out, from 0 to 1, and which way this one goes
            const off = 1 - Math.exp(-1.6 * past);
            const way = scatter(i + 900) + 0.5;
            reach += 0.15 * off * way - past;
            spread += Math.sign(spread) * off * (0.12 + 0.36 * way);
            const at = this.toScreen(from.x + step.x * reach - step.z * spread, 0.85 - 0.45 * age + 0.9 * off * (1 - way), from.z + step.z * reach + step.x * spread);
            const radius = (0.13 + 0.36 * age) * (1 - 0.45 * share ** 4) * (1 - 0.3 * off) * at.unit;
            const fade = 0.85 * (1 - age * age);
            // a tongue along its flight, and across it off a guard
            c.save();
            c.translate(at.x, at.y);
            c.rotate(line);
            c.scale(1.7 - 0.9 * off, 0.8 + 0.7 * off);
            this.drawGlow(c, { x: 0, y: 0 }, radius, 1, `rgba(255, ${Math.round(225 - 135 * age)}, ${Math.round(140 - 120 * age)}, ${fade})`, "rgba(210, 40, 0, 0)");
            c.restore();
        }
        c.restore();
    },

    /** The Archer's bolt on its way to the dragon. */
    drawBolt(c, { from }, t) {
        const to = this.dragon.at;
        const point = (s) => this.toScreen(from.x + (to.x - from.x) * s, 0.6 + 0.2 * s, from.z + (to.z - from.z) * s);
        const tail = point(Math.max(0, t - 0.18));
        const head = point(t);
        c.lineCap = "round";
        for (const [width, colour] of [
            [0.1, "rgba(30, 18, 8, 0.8)"],
            [0.05, "#f0d9a8"],
        ]) {
            c.lineWidth = width * head.unit;
            c.strokeStyle = colour;
            c.beginPath();
            c.moveTo(tail.x, tail.y);
            c.lineTo(head.x, head.y);
            c.stroke();
        }
    },

    /** The Netter's net, spinning open on its way to the dragon. */
    drawNet(c, { from }, t) {
        const to = this.dragon.at;
        const at = this.toScreen(from.x + (to.x - from.x) * t, 0.8 + 1.4 * Math.sin(Math.PI * t * 0.7), from.z + (to.z - from.z) * t);
        const radius = (0.25 + 0.75 * t) * at.unit;
        c.save();
        c.translate(at.x, at.y);
        c.scale(1, 0.7);
        c.rotate(t * 3);
        c.strokeStyle = "#d2b67c";
        c.lineWidth = 0.035 * at.unit;
        c.beginPath();
        for (let k = 0; k < 8; k++) {
            const angle = (Math.PI / 4) * k;
            c.moveTo(0, 0);
            c.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
        }
        for (const ring of [0.35, 0.68, 1]) {
            c.moveTo(radius * ring, 0);
            for (let k = 1; k <= 8; k++) c.lineTo(radius * ring * Math.cos((Math.PI / 4) * k), radius * ring * Math.sin((Math.PI / 4) * k));
        }
        c.stroke();
        c.restore();
    },

    /** Dust that rolls outward from where something heavy came down: the half away from the viewer (`side` -1) or towards them (1). */
    drawDust(c, { at }, t, side) {
        for (let k = 0; k < 12; k++) {
            const angle = (Math.PI / 6) * k + 0.3 * Math.sin(k * 7);
            if (Math.sign(Math.sin(angle)) !== side) continue;
            const reach = 0.5 + 0.6 * smooth(t);
            const puff = this.toScreen(at.x + reach * Math.cos(angle), 0.1 + 0.15 * t, at.z + reach * Math.sin(angle));
            this.drawGlow(c, puff, (0.2 + 0.25 * t) * puff.unit, 0.8, `rgba(170, 148, 112, ${0.5 * (1 - t)})`, "rgba(170, 148, 112, 0)");
        }
    },
};

/** A repeatable random number from -0.5 to 0.5 for each whole number. */
function scatter(i) {
    const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return x - Math.floor(x) - 0.5;
}

/** The column of the figures' sheets that shows an angle best, itself or mirrored. */
function nearestFacing(angle) {
    const turn = Math.abs(angle);
    const distance = (facing) => Math.abs(Math.abs(facing) - turn);
    return FACINGS.reduce((best, facing, i) => (distance(facing) < distance(FACINGS[best]) ? i : best), 0);
}

/** Whether a figure looking this way shows the side the sheets hold mirrored: it looks to the viewer's right. */
export function isMirrored(angle) {
    return angle > 0.01 && angle < Math.PI - 0.01;
}
