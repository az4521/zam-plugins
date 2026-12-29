// The pictures posted to the room by the Share buttons: 1200 x 640, drawn with the game's own art.
import { createRenderer, drawBird, BIRD_RADIUS } from "./render.js";

export const CARD_W = 1200;
export const CARD_H = 640;
const INK = "#2b1a10";
const CREAM = "#fffaf0";
const GOLD = "#f2b233";
const DISPLAY = '"Arial Black", "Trebuchet MS", system-ui, sans-serif';
const BODY = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
const WORLD_COLORS = ["#7bbf4a", "#c66b4b", "#3e4d74"];
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

function newCard() {
    const cv = document.createElement("canvas");
    cv.width = CARD_W;
    cv.height = CARD_H;
    return cv;
}

// The level's world with the sim's fort in it.
function paintScene(cv, level, index, sim) {
    const r = createRenderer(cv);
    r.resize(CARD_W, CARD_H, 1);
    r.setTheme(false);
    r.setLevel(index, level);
    r.render({ sim, prev: new Map(), alpha: 1, pull: null, path: [], phase: sim.phase, follow: null, sling: true }, 0);
    const c = cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    return c;
}

function panel(c, x, y, w, h, r, fill = CREAM) {
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(x, y + 8, w, h, r);
    c.fill();
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.stroke();
}

function star(c, x, y, r, on, tilt = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.beginPath();
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const d = i % 2 ? r * 0.48 : r;
        c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    c.closePath();
    c.lineJoin = "round";
    c.fillStyle = on ? GOLD : "#d9ccb4";
    c.strokeStyle = INK;
    c.lineWidth = Math.max(2, r * 0.14);
    c.fill();
    c.stroke();
    c.restore();
}

// Text no wider than max: the size drops until it fits, then the end is cut with "...".
function text(c, str, x, y, size, font, color, max, align = "left") {
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    c.fillStyle = color;
    let s = size;
    do c.font = `900 ${s}px ${font}`;
    while (c.measureText(str).width > max && (s -= 2) > 14);
    let out = str;
    if (c.measureText(out).width > max) {
        while (out.length > 1 && c.measureText(out + "...").width > max) out = out.slice(0, -1);
        out = out + "...";
    }
    c.fillText(out, x, y);
}

function bird(c, type, x, y, px, tilt = 0) {
    const r = BIRD_RADIUS[type];
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(px / r, -px / r);
    c.lineJoin = "round";
    c.lineCap = "round";
    drawBird(c, type, r);
    c.restore();
}

// A dark label with light text, right edge at x.
function pill(c, str, x, y, size) {
    c.font = `900 ${size}px ${DISPLAY}`;
    const w = c.measureText(str).width + size * 1.4;
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(x - w, y, w, size * 1.9, size * 0.95);
    c.fill();
    text(c, str, x - w / 2, y + size * 1.32, size, DISPLAY, GOLD, w, "center");
}

// A cleared level as a challenge: the fort standing again, with the stars and score to beat.
// sim is a fresh one, with no birds.
export function levelCard({ level, index, worldName, sim, stars, score, label }) {
    const cv = newCard();
    const c = paintScene(cv, level, index, sim);
    panel(c, 36, 34, 440, 318, 34);
    text(c, `${worldName.toUpperCase()}  -  ${label || "LEVEL " + (index + 1)}`, 68, 84, 23, BODY, "#7a5f4b", 380);
    text(c, level.name, 66, 136, 44, DISPLAY, INK, 382);
    for (let i = 0; i < 3; i++) star(c, 112 + i * 92, 200, 41, i < stars, (i - 1) * 0.1);
    text(c, fmt(score), 66, 318, 66, DISPLAY, "#d9531e", 272);
    text(c, "POINTS", 446, 316, 24, BODY, "#7a5f4b", 100, "right");
    // the newest kind of bird in the level is its star
    const type = ["goose", "puffin", "swift", "tit", "robin"].find((t) => level.birds.includes(t)) || "robin";
    bird(c, type, type === "swift" ? 236 : 176, 492, 102, -0.12);
    pill(c, "CAN YOU BEAT IT?", CARD_W - 32, 32, 30);
    text(c, "APOPLECTIC AVIANS", CARD_W - 34, CARD_H - 28, 30, DISPLAY, CREAM, 600, "right");
    return cv;
}

// A plain invitation: no scores, the first fort and three birds on their way to it.
export function inviteCard({ level, sim }) {
    const cv = newCard();
    const c = paintScene(cv, level, 0, sim);
    text(c, "APOPLECTIC", 48, 118, 92, DISPLAY, INK, 760);
    text(c, "AVIANS", 48, 210, 92, DISPLAY, "#d9531e", 760);
    text(c, "The cats stole the eggs. Come fling some birds.", 52, 262, 31, BODY, INK, 760);
    bird(c, "tit", 104, 470, 66, 0);
    bird(c, "goose", 292, 440, 108, -0.12);
    bird(c, "robin", 566, 372, 72, -0.3);
    pill(c, "PLAY", CARD_W - 32, 32, 40);
    return cv;
}

// All fifteen levels: total, stars per level and the whole flock.
export function totalCard({ levels, sim, total, stars, starTotal, cleared }) {
    const cv = newCard();
    const c = paintScene(cv, { ground: [] }, 0, sim);
    text(c, "APOPLECTIC AVIANS", 44, 78, 46, DISPLAY, INK, 700);
    panel(c, 40, 108, 500, 260, 34);
    text(c, "TOTAL SCORE", 76, 160, 25, BODY, "#7a5f4b", 420);
    text(c, fmt(total), 74, 242, 78, DISPLAY, "#d9531e", 430);
    star(c, 98, 306, 25, true);
    text(c, `${starTotal}/${levels.length * 3}`, 134, 318, 34, DISPLAY, INK, 150);
    text(c, `${cleared}/${levels.length} levels`, 504, 318, 30, DISPLAY, INK, 220, "right");
    // one tile per level, a row per world
    for (let i = 0; i < levels.length; i++) {
        const x = 578 + (i % 5) * 118;
        const y = 108 + Math.floor(i / 5) * 90;
        const on = stars[i] > 0;
        panel(c, x, y, 104, 74, 16, on ? WORLD_COLORS[Math.floor(i / 5)] : "#cfc3ad");
        text(c, String(i + 1), x + 52, y + 35, 28, DISPLAY, on ? CREAM : "#8d7c68", 90, "center");
        for (let s = 0; s < 3; s++) star(c, x + 26 + s * 26, y + 54, 12, s < stars[i]);
    }
    const flock = [["robin", 150, 78], ["tit", 340, 62], ["goose", 560, 84], ["swift", 850, 66], ["puffin", 1050, 84]];
    for (const [type, x, r] of flock) bird(c, type, x, 548 - r * 0.96, r, -0.06);
    text(c, "CAN YOU BEAT ME?", CARD_W / 2, CARD_H - 24, 32, DISPLAY, CREAM, 800, "center");
    return cv;
}

// The day's results: the top five with their scores, and the best player on each level.
// rows: [{ name, total, stars }] already ranked. tops: [{ name, score } or null] for each of the three levels.
export function dailyCard({ dayTitle, dateText, rows, tops, levelNames }) {
    const cv = newCard();
    const c = cv.getContext("2d");
    c.fillStyle = "#9ad8f5";
    c.fillRect(0, 0, CARD_W, CARD_H);
    c.fillStyle = "#7bbf4a";
    c.fillRect(0, CARD_H - 92, CARD_W, 92);
    text(c, "APOPLECTIC AVIANS", 44, 78, 46, DISPLAY, INK, 700);
    text(c, `${dayTitle}  -  ${dateText}`, 46, 118, 28, BODY, INK, 1100);
    // podium
    panel(c, 40, 148, 640, 420, 34);
    text(c, "TOP FIVE", 74, 204, 26, BODY, "#7a5f4b", 300);
    if (!rows.length) text(c, "Nobody scored yet", 74, 290, 34, BODY, INK, 560);
    rows.slice(0, 5).forEach((r, i) => {
        const y = 240 + i * 72;
        text(c, `${r.rank}.`, 74, y + 36, 32, DISPLAY, INK, 60);
        text(c, r.name, 132, y + 36, 32, DISPLAY, INK, 360);
        text(c, `${fmt(r.total)}`, 652, y + 36, 32, DISPLAY, "#d9531e", 170, "right");
        text(c, `${r.stars}/9 stars`, 132, y + 64, 20, BODY, "#7a5f4b", 300);
    });
    // best per level
    panel(c, 712, 148, 448, 420, 34);
    text(c, "BEST PER LEVEL", 746, 204, 26, BODY, "#7a5f4b", 380);
    ["EASY", "MEDIUM", "HARD"].forEach((word, i) => {
        const y = 222 + i * 112;
        text(c, `${word}: ${levelNames[i] || ""}`, 746, y + 26, 24, BODY, "#7a5f4b", 380);
        const top = tops[i];
        text(c, top ? top.name : "Nobody cleared it", 746, y + 68, 32, DISPLAY, INK, 380);
        if (top) text(c, fmt(top.score) + " points", 746, y + 98, 22, BODY, "#d9531e", 380);
    });
    text(c, "CAN YOU BEAT THEM?", CARD_W / 2, CARD_H - 30, 32, DISPLAY, CREAM, 800, "center");
    return cv;
}

// WebP where the browser can write it, else JPEG. Zam uploads only a File, not a bare Blob.
export async function cardFile(cv) {
    const make = (type) => new Promise((res) => cv.toBlob(res, type, 0.9));
    let blob = await make("image/webp");
    if (!blob || blob.type !== "image/webp") blob = await make("image/jpeg");
    if (!blob) throw new Error("no picture");
    return new File([blob], "apoplectic-avians." + (blob.type === "image/webp" ? "webp" : "jpg"), { type: blob.type });
}
