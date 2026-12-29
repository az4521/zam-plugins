// Apoplectic Avians: screens, input, sound, progress and room scores.
// ZamWidget and Sfx are the shared top-level blocks that build.mjs puts in front of this bundle.
/* global ZamWidget, Sfx */
import { SLING, MAX_PULL, DT, createSim } from "./sim.js";
import { LEVELS } from "./levels.js";
import { createRenderer, birdIcon, WORLD_NAMES } from "./render.js";
import { CARD_W, CARD_H, levelCard, totalCard, inviteCard, cardFile } from "./share-card.js";

const EV = "moe.crafty.apoplecticavians";
const CAP_SEND = "org.matrix.msc2762.send.event:" + EV;
const CAP_MSG = "org.matrix.msc2762.send.event:m.room.message#m.text";
const CAP_IMAGE = "org.matrix.msc2762.send.event:m.room.message#m.image";
const CAP_UPLOAD = "org.matrix.msc4039.upload_file";
const LAUNCH_KEY = "moe.crafty.widget_launch"; // Zam opens this widget from a message that carries it
const INVITE_KEY = "apoplecticavians.invite.1"; // the uploaded invite picture; new number when it changes
const BUNDLE = "com.zam.apoplectic-avians";
const STORE_KEY = "apoplecticavians.v1";
const N = LEVELS.length;
const WORLD_COLORS = ["#7bbf4a", "#c66b4b", "#3e4d74"];
const ABILITY_HINT = { tit: "Tap: split", swift: "Tap: dash", puffin: "Tap: explode", goose: "Tap: drop an egg" };
const MATERIAL_SOUND = { straw: "thud", wood: "wood", ice: "ice", stone: "stone", tnt: "wood" };

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const starsText = (n) => "\u2605".repeat(n) + "\u2606".repeat(3 - n);
// Three star glyphs: earned ones solid, the rest hollow outlines.
function starSpans(parent, n) {
    parent.replaceChildren();
    for (let k = 0; k < 3; k++) {
        const sp = document.createElement("span");
        sp.className = k < n ? "on" : "off";
        sp.textContent = k < n ? "\u2605" : "\u2606";
        parent.appendChild(sp);
    }
}

// ---------------------------------------------------------------- sound
Sfx.define({
    stretch(o) {
        Sfx.tone({ f: 170, f2: 240 + 200 * o.v, type: "sine", d: 0.12, v: 0.05 * o.v });
    },
    launch(o) {
        Sfx.noise({ f: 300, f2: 2400, ft: "bandpass", q: 0.8, d: 0.25, a: 0.08, v: 0.18 * o.v });
    },
    thud(o) {
        Sfx.tone({ f: 130, f2: 62, type: "sine", d: 0.22, v: 0.32 * o.v });
        Sfx.noise({ f: 500, q: 1, d: 0.08, v: 0.1 * o.v });
    },
    wood(o) {
        Sfx.noise({ f: 1100, q: 3, d: 0.1, v: 0.22 * o.v });
        Sfx.tone({ f: 260, f2: 180, type: "triangle", d: 0.12, v: 0.12 * o.v });
    },
    ice(o) {
        Sfx.noise({ f: 3200, q: 4, d: 0.12, v: 0.2 * o.v });
        Sfx.tone({ f: 1800, f2: 1200, type: "sine", d: 0.14, v: 0.1 * o.v });
    },
    stone(o) {
        Sfx.noise({ f: 700, q: 1.5, d: 0.16, v: 0.28 * o.v });
        Sfx.tone({ f: 150, f2: 90, type: "triangle", d: 0.14, v: 0.16 * o.v });
    },
    break(o) {
        Sfx.noise({ f: 2000, f2: 800, q: 1, d: 0.25, v: 0.25 * o.v });
    },
    meow(o) {
        Sfx.tone({ f: 620, f2: 1100, type: "sine", d: 0.22, v: 0.2 * o.v });
        Sfx.tone({ f: 1100, f2: 720, type: "sine", d: 0.22, at: 0.22, v: 0.18 * o.v });
    },
    boom(o) {
        Sfx.noise({ f: 180, ft: "lowpass", q: 0.7, d: 0.7, a: 0.005, v: 0.5 * o.v });
        Sfx.tone({ f: 90, f2: 36, type: "sine", d: 0.5, v: 0.4 * o.v });
    },
    star(o) {
        Sfx.notes(
            [
                [880, 0, 0.1],
                [1320, 0.08, 0.2],
            ],
            { type: "triangle", v: 0.18 * o.v },
        );
    },
    whoosh(o) {
        Sfx.noise({ f: 300, f2: 2400, ft: "bandpass", q: 0.8, d: 0.25, a: 0.08, v: 0.18 * o.v });
    },
    ...Object.fromEntries(
        Object.entries({ robin: 640, tit: 1100, swift: 900, puffin: 470, goose: 300 }).map(([type, base]) => [
            "squawk-" + type,
            (o) => {
                Sfx.tone({ f: base, f2: base * 0.7, type: "sawtooth", d: 0.22, v: 0.1 * o.v });
                Sfx.tone({ f: base * 1.5, f2: base * 1.1, type: "triangle", d: 0.12, at: 0.05, v: 0.06 * o.v });
            },
        ]),
    ),
});

// ---------------------------------------------------------------- progress (local, per user)
function emptyProgress() {
    return { best: new Array(N).fill(0), stars: new Array(N).fill(0) };
}
function cleanArr(a, max) {
    const out = new Array(N).fill(0);
    if (!Array.isArray(a)) return out;
    for (let i = 0; i < N; i++) {
        const v = Number(a[i]);
        out[i] = Number.isInteger(v) ? Math.max(0, Math.min(max, v)) : 0;
    }
    return out;
}
function storeAll() {
    try {
        return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {};
    } catch (e) {
        return {};
    }
}
function storeSave(all) {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) {
        /* storage may be blocked: play on */
    }
}
function storedText(key) {
    try {
        return localStorage.getItem(key) || "";
    } catch (e) {
        return "";
    }
}
function storeText(key, v) {
    try {
        localStorage.setItem(key, v);
    } catch (e) {
        /* storage may be blocked: it is uploaded again next time */
    }
}
const userKey = () => ZamWidget.userId || "solo";
let progress = emptyProgress();
// Bests and stars only go up, so any two copies merge to the higher of each. Returns true when into changed.
function raise(into, from) {
    let changed = false;
    for (let i = 0; i < N; i++) {
        if (from.best[i] > into.best[i]) {
            into.best[i] = from.best[i];
            changed = true;
        }
        if (from.stars[i] > into.stars[i]) {
            into.stars[i] = from.stars[i];
            changed = true;
        }
    }
    return changed;
}
function raiseFromStore(all) {
    const mine = all[userKey()] || {};
    return raise(progress, { best: cleanArr(mine.best, 400000), stars: cleanArr(mine.stars, 3) });
}
function loadProgress() {
    return raiseFromStore(storeAll());
}
function saveProgress() {
    const all = storeAll();
    raiseFromStore(all); // never write over something better
    all[userKey()] = progress;
    storeSave(all);
}
function unlocked(i) {
    return i === 0 || progress.stars[i - 1] >= 1 || progress.stars[i] >= 1;
}
function clearedCount(p) {
    return p.stars.filter((s) => s >= 1).length;
}
function totalOf(p) {
    return p.best.reduce((a, b) => a + b, 0);
}
function starSum(p) {
    return p.stars.reduce((a, b) => a + b, 0);
}

// ---------------------------------------------------------------- room scores
const roomPlayers = new Map(); // sender -> { best, stars, total, ts }
let syncPending = false;

function validRoom(c) {
    if (!c || typeof c !== "object") return null;
    const best = c.best;
    const stars = c.stars;
    if (!Array.isArray(best) || best.length !== N || !Array.isArray(stars) || stars.length !== N) return null;
    for (let i = 0; i < N; i++) {
        if (!Number.isInteger(best[i]) || best[i] < 0 || best[i] > 400000) return null;
        if (!Number.isInteger(stars[i]) || stars[i] < 0 || stars[i] > 3) return null;
    }
    return { best: best.slice(), stars: stars.slice(), total: best.reduce((a, b) => a + b, 0) };
}
function ingest(ev) {
    if (!ev || ev.type !== EV || typeof ev.sender !== "string") return;
    const v = validRoom(ev.content);
    if (!v) return;
    const ts = Number(ev.origin_server_ts) || 0;
    // a player whose saved progress was missing can send a lower set later: keep the best of all of them
    const prev = roomPlayers.get(ev.sender);
    if (prev) raise(v, prev);
    v.total = totalOf(v);
    roomPlayers.set(ev.sender, Object.assign(v, { ts: Math.max(ts, prev ? prev.ts : 0) }));
}
function localpart(uid) {
    const s = String(uid || "").replace(/^@/, "").split(":")[0];
    return s || "Player";
}
function roomEntries() {
    const rows = [];
    roomPlayers.forEach((v, sender) => {
        if (sender === ZamWidget.userId) return;
        rows.push({ who: localpart(sender), best: v.best, stars: starSum(v), total: v.total, cleared: clearedCount({ stars: v.stars }), me: false });
    });
    if (totalOf(progress) > 0 || starSum(progress) > 0) {
        rows.push({ who: "You", best: progress.best, stars: starSum(progress), total: totalOf(progress), cleared: clearedCount(progress), me: true });
    }
    rows.sort((a, b) => b.total - a.total || a.who.localeCompare(b.who));
    return rows;
}
function textSpan(text, cls) {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    return s;
}
function textLi(text, cls) {
    const li = document.createElement("li");
    li.className = cls;
    li.textContent = text;
    return li;
}
function renderRoom() {
    const rows = roomEntries();
    $("room-summary").textContent = `You: ${fmt(totalOf(progress))} points, ${starSum(progress)}/${N * 3} stars, ${clearedCount(progress)}/${N} levels cleared.`;
    const rank = $("room-rank");
    rank.replaceChildren();
    if (!rows.length) rank.appendChild(textLi("Nobody in this room has played yet.", "empty"));
    rows.forEach((r, i) => {
        const li = document.createElement("li");
        if (r.me) li.className = "me";
        li.append(textSpan(String(i + 1) + ".", "num"), textSpan(r.who, "who"), textSpan(fmt(r.total) + " pts", "pts"));
        const meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = `${r.stars}/${N * 3} stars, ${r.cleared}/${N} levels cleared`;
        li.appendChild(meta);
        rank.appendChild(li);
    });
    const per = $("room-levels");
    per.replaceChildren();
    const unscored = [];
    for (let i = 0; i < N; i++) {
        let top = null;
        for (const r of rows) if (r.best[i] > 0 && (!top || r.best[i] > top.best[i])) top = r;
        if (!top) {
            unscored.push(LEVELS[i].name);
            continue;
        }
        const li = document.createElement("li");
        li.append(textSpan(`${i + 1}. ${LEVELS[i].name}`, "who"), textSpan(fmt(top.best[i]), "pts"));
        const meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = top.me ? "Top: you" : `Top: ${top.who}`;
        li.appendChild(meta);
        per.appendChild(li);
    }
    if (unscored.length) per.appendChild(textLi(unscored.length + " levels with no scores yet", "empty"));
    $("btn-sync").hidden = !syncPending;
    const shareBtn = $("btn-share-total");
    shareBtn.disabled = !canSendMessage() || totalOf(progress) === 0;
    shareBtn.title = canSendMessage() ? "" : "Sharing to the room is turned off for this widget.";
}
const canSendEvent = () => !!ZamWidget.hasCapability && ZamWidget.hasCapability(CAP_SEND);
const canSendCard = () => !!ZamWidget.hasCapability && ZamWidget.hasCapability(CAP_IMAGE) && ZamWidget.hasCapability(CAP_UPLOAD);
const canSendMessage = () => canSendCard() || (!!ZamWidget.hasCapability && ZamWidget.hasCapability(CAP_MSG));

// Post a picture card with the text as its caption. When the picture cannot be made or uploaded, post the
// text alone. A failed send is not retried as text: it may still have reached the room.
// launch is handed back to the widget when somebody opens it from the card (integers only).
async function postShare(text, draw, launch, keepKey) {
    let content = null;
    if (canSendCard()) {
        try {
            const file = await cardFile(draw());
            let url = keepKey ? storedText(keepKey) : "";
            if (!url.startsWith("mxc://")) {
                const up = await ZamWidget.request(CAP_UPLOAD, { file });
                if (!up || typeof up.content_uri !== "string") throw new Error("upload");
                url = up.content_uri;
                if (keepKey) storeText(keepKey, url);
            }
            content = {
                msgtype: "m.image",
                body: text,
                filename: file.name,
                url,
                info: { mimetype: file.type, w: CARD_W, h: CARD_H, size: file.size },
            };
        } catch (e) {
            if (!ZamWidget.hasCapability(CAP_MSG)) throw e;
        }
    }
    content = content || { msgtype: "m.text", body: text };
    content["m.mentions"] = {};
    content[LAUNCH_KEY] = { v: 1, widget_id: ZamWidget.widgetId, bundle: BUNDLE, data: launch };
    await ZamWidget.sendEvent("m.room.message", content);
}

async function syncToRoom() {
    if (!canSendEvent()) return true;
    const content = { v: 1, best: progress.best.slice(), stars: progress.stars.slice(), total: totalOf(progress) };
    try {
        await ZamWidget.sendEvent(EV, content);
        syncPending = false;
        return true;
    } catch (e) {
        syncPending = true;
        showNote("Could not share your best to the room.", { label: "Retry", run: () => syncToRoom().then(renderRoom) });
        return false;
    }
}

// ---------------------------------------------------------------- notes
let noteTimer = 0;
function showNote(text, action) {
    const n = $("note");
    n.replaceChildren(textSpan(text, ""));
    if (action) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn small";
        b.textContent = action.label;
        b.addEventListener("click", () => {
            n.hidden = true;
            action.run();
        });
        n.appendChild(b);
    }
    n.hidden = false;
    clearTimeout(noteTimer);
    if (!action) noteTimer = setTimeout(() => (n.hidden = true), 3800);
}

// ---------------------------------------------------------------- screens
let activeTab = "play";
function showTab(name) {
    activeTab = name;
    for (const b of document.querySelectorAll(".tab")) {
        const on = b.getAttribute("data-tab") === name;
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = on ? 0 : -1;
    }
    $("app").classList.toggle("playing", name === "play" && activeTab === "play" && !$("screen-play").hidden);
    $("panel-play").hidden = name !== "play";
    $("panel-room").hidden = name !== "room";
    if (name === "room") renderRoom();
}
function showScreen(name) {
    $("app").classList.toggle("playing", name === "play");
    $("screen-levels").hidden = name !== "levels";
    $("screen-play").hidden = name !== "play";
    if (name === "levels") renderLevels();
    if (name === "play") showTab("play");
}

function iconCanvas(type, px) {
    const cv = document.createElement("canvas");
    cv.width = 96;
    cv.height = 96;
    cv.style.width = px + "px";
    cv.style.height = px + "px";
    cv.getContext("2d").drawImage(birdIcon(type), 0, 0);
    return cv;
}

function renderLevels() {
    const wrap = $("worlds");
    wrap.replaceChildren();
    for (let w = 0; w < 3; w++) {
        const sec = document.createElement("section");
        sec.className = "world";
        const h = document.createElement("h2");
        const sw = document.createElement("span");
        sw.className = "world-swatch";
        sw.style.background = WORLD_COLORS[w];
        sw.setAttribute("aria-hidden", "true");
        h.append(sw, document.createTextNode(WORLD_NAMES[w]));
        sec.appendChild(h);
        const grid = document.createElement("div");
        grid.className = "grid";
        for (let k = 0; k < 5; k++) {
            const i = w * 5 + k;
            const L = LEVELS[i];
            const open = unlocked(i);
            const stars = progress.stars[i];
            const b = document.createElement("button");
            b.type = "button";
            b.className = "card-level";
            b.disabled = !open;
            b.classList.toggle("locked", !open);
            b.style.setProperty("--world", WORLD_COLORS[w]);
            b.setAttribute(
                "aria-label",
                open ? `Level ${i + 1}, ${L.name}, ${stars} of 3 stars, best ${fmt(progress.best[i])}` : `Level ${i + 1}, ${L.name}, locked. Clear the level before it to unlock.`,
            );
            const top = document.createElement("span");
            top.className = "card-top";
            const num = document.createElement("span");
            num.className = "card-num";
            num.textContent = String(i + 1);
            top.appendChild(num);
            b.appendChild(top);
            if (!open) {
                const lock = document.createElement("span");
                lock.className = "lock";
                lock.setAttribute("aria-hidden", "true");
                lock.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor"/></svg>';
                b.appendChild(lock);
            }
            const name = document.createElement("span");
            name.className = "card-name";
            name.textContent = L.name;
            b.appendChild(name);
            if (open) {
                const st = document.createElement("span");
                st.className = "card-stars";
                st.setAttribute("aria-hidden", "true");
                starSpans(st, stars);
                b.appendChild(st);
                const best = document.createElement("span");
                best.className = "card-best";
                best.textContent = progress.best[i] ? "Best " + fmt(progress.best[i]) : "Not played";
                b.appendChild(best);
                const birds = document.createElement("span");
                birds.className = "card-birds";
                birds.setAttribute("aria-hidden", "true");
                for (const t of [...new Set(L.birds)]) birds.appendChild(iconCanvas(t, 26));
                b.appendChild(birds);
                b.addEventListener("click", () => {
                    Sfx.play("click");
                    startLevel(i);
                });
            }
            grid.appendChild(b);
        }
        sec.appendChild(grid);
        wrap.appendChild(sec);
    }
}

// ---------------------------------------------------------------- game
const canvas = $("game");
const stage = $("stage");
const renderer = createRenderer(canvas);
const game = {
    idx: 0,
    sim: null,
    prev: new Map(),
    acc: 0,
    last: 0,
    pull: null,
    dragging: false,
    dragFrom: null, // where a phone drag began, in CSS pixels
    aimAng: 40,
    aimPow: 0.75,
    path: [],
    pathKey: "",
    lastStretch: 0,
    resultAt: 0,
    outcome: null,
    challenge: null, // { idx, score } when opened from a score card
    frozen: false,
    shownScore: -1,
    hudKey: "",
};

function resizeCanvas() {
    const r = stage.getBoundingClientRect();
    renderer.resize(Math.max(1, r.width - 6), Math.max(1, r.height - 6), Math.min(2, window.devicePixelRatio || 1));
}

function startLevel(i, challenge) {
    // a retry of the challenged level keeps the challenge
    if (!challenge && game.challenge && game.challenge.idx === i) challenge = game.challenge;
    if (!challenge && !unlocked(i)) {
        showNote("That level is still locked. Clear the one before it.");
        return;
    }
    game.idx = i;
    game.challenge = challenge || null;
    game.sim = createSim(LEVELS[i]);
    game.prev.clear();
    game.acc = 0;
    game.pull = null;
    game.dragging = false;
    game.dragFrom = null;
    game.path = [];
    game.pathKey = "";
    game.resultAt = 0;
    game.outcome = null;
    game.frozen = false;
    game.hudKey = "";
    game.shownScore = -1;
    $("result").hidden = true;
    $("note").hidden = true;
    renderer.setLevel(i, LEVELS[i]);
    showScreen("play");
    resizeCanvas();
    $("hud-level").textContent = `Level ${i + 1} of ${N}`;
    $("hud-name").textContent = LEVELS[i].name;
    canvas.focus({ preventScroll: true });
    updateHud(true);
}

function updateHud(force) {
    const sim = game.sim;
    if (!sim) return;
    const score = sim.score;
    if (score !== game.shownScore) {
        game.shownScore = score;
        $("hud-score").textContent = fmt(score);
    }
    const flying = sim.bodies.filter((b) => b.kind === "bird" && b.launched);
    const key = [sim.phase, sim.queue.join(","), flying.map((b) => b.type).join(",")].join("|");
    if (force || key !== game.hudKey) {
        game.hudKey = key;
        const row = $("hud-birds");
        row.replaceChildren();
        for (const t of sim.queue.slice(0, 8)) row.appendChild(iconCanvas(t, 34));
        if (!sim.queue.length) row.appendChild(textSpan("none left", ""));
        let hint = "";
        if (sim.phase === "aim") hint = "Drag the bird back and let go. Arrow keys aim.";
        else if ((sim.phase === "flying" || sim.phase === "settling") && flying.length) hint = ABILITY_HINT[flying[0].type] || "";
        $("hint").textContent = hint;
    }
}

function snapshot() {
    game.prev.clear();
    for (const b of game.sim.bodies) game.prev.set(b.id, { x: b.x, y: b.y, angle: b.angle });
}

// Save a finished level. Returns true when the score is a new personal best.
function record(i, score, stars) {
    const newBest = score > progress.best[i];
    if (newBest) progress.best[i] = Math.floor(score);
    if (stars > progress.stars[i]) progress.stars[i] = stars;
    saveProgress();
    return newBest;
}

function onWon(ev, now) {
    const score = Math.floor(ev.score || game.sim.score);
    const stars = Math.max(1, Math.min(3, ev.stars || 1));
    const bestBefore = progress.best[game.idx];
    const newBest = record(game.idx, score, stars);
    game.outcome = { won: true, score, stars, newBest, bestBefore };
    game.resultAt = now + 900;
    if (newBest) syncToRoom();
    Sfx.play("win");
}
function onLost(now) {
    const score = Math.floor(game.sim.score);
    const bestBefore = progress.best[game.idx];
    // only a cleared level counts for the best score and the room
    game.outcome = { won: false, score, stars: 0, newBest: false, bestBefore };
    game.resultAt = now + 900;
    Sfx.play("lose");
}

function showResult() {
    const o = game.outcome;
    const i = game.idx;
    $("result-title").textContent = o.won ? `Level ${i + 1} cleared!` : "The cats got away";
    starSpans($("result-stars"), o.stars);
    $("result-score").textContent = fmt(o.score);
    $("result-best").textContent = o.newBest ? "New personal best!" : o.bestBefore ? `Best ${fmt(o.bestBefore)}` : "Out of birds. Try again.";
    const target = game.challenge ? game.challenge.score : 0;
    if (o.won && target) $("result-best").textContent = o.score > target ? `Challenge beaten! You passed ${fmt(target)}.` : `Challenge: ${fmt(target)} still stands.`;
    $("btn-next").hidden = !(o.won && i < N - 1);
    $("btn-share").hidden = !o.won;
    $("btn-share").disabled = !o.won || !canSendMessage();
    $("btn-share").textContent = "Share";
    // the summary line is for screen readers only; the overlay shows it visually
    $("result-status").classList.add("sr-only");
    $("result-status").textContent = o.won ? `${starsText(o.stars)}, ${fmt(o.score)} points` : "Out of birds. Try again.";
    $("result").hidden = false;
    for (let s = 0; s < (o.won ? o.stars : 0); s++) Sfx.later(260 * s, "star", { v: 1 });
    ($("btn-next").hidden ? $("btn-retry") : $("btn-next")).focus({ preventScroll: true });
}

async function shareLevel() {
    const o = game.outcome;
    if (!o || !o.won) return;
    const L = LEVELS[game.idx];
    const world = WORLD_NAMES[Math.floor(game.idx / 5)];
    const text = `Apoplectic Avians: ${world} ${game.idx + 1} "${L.name}" ${starsText(o.stars)} ${fmt(o.score)} points. Can you beat it?`;
    const btn = $("btn-share");
    const index = game.idx;
    btn.disabled = true;
    btn.textContent = "Sharing...";
    try {
        await postShare(text, () => levelCard({ level: L, index, worldName: world, sim: createSim({ ...L, birds: [] }), stars: o.stars, score: o.score }), {
            level: index + 1,
            score: o.score,
        });
        if (game.outcome !== o) return; // the player has moved on
        btn.textContent = "Shared";
        $("result-status").classList.remove("sr-only");
        $("result-status").textContent = "Shared to the room.";
    } catch (e) {
        if (game.outcome !== o) return;
        btn.textContent = "Share";
        btn.disabled = false;
        $("result-status").classList.remove("sr-only");
        $("result-status").textContent = "Could not share. Try again.";
    }
}

async function shareInvite() {
    const btn = $("btn-invite");
    btn.disabled = true;
    btn.textContent = "Sending...";
    try {
        const first = LEVELS[0];
        await postShare(
            "Come play Apoplectic Avians! The cats stole the eggs, so fling some furious birds at them.",
            () => inviteCard({ level: first, sim: createSim({ ...first, birds: [] }) }),
            {},
            INVITE_KEY,
        );
        btn.textContent = "Invite sent";
    } catch (e) {
        btn.textContent = "Invite the room";
        btn.disabled = false;
        showNote("Could not send the invite. Try again.");
    }
}

// Opened from a card in the room: {level, score} is a challenge, anything else just opens the game.
// The data comes from a room message, so it is checked. A challenge opens even while its level is locked.
function parseLaunch(raw) {
    let o = raw;
    if (typeof raw === "string") {
        try {
            o = JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }
    if (!o || !Number.isInteger(o.level) || o.level < 1 || o.level > N) return null;
    return { idx: o.level - 1, score: Number.isInteger(o.score) && o.score > 0 && o.score <= 400000 ? o.score : 0 };
}
function openChallenge(ch) {
    if (!ch) return;
    startLevel(ch.idx, ch);
    if (ch.score) showNote(`Challenge: beat ${fmt(ch.score)} points!`);
}

async function shareTotal() {
    const text = `Apoplectic Avians: ${fmt(totalOf(progress))} points, ${starSum(progress)}/${N * 3} stars, ${clearedCount(progress)}/${N} levels cleared`;
    const btn = $("btn-share-total");
    btn.disabled = true;
    btn.textContent = "Sharing...";
    try {
        await postShare(text, () =>
            totalCard({
                levels: LEVELS,
                sim: createSim({ birds: [], blocks: [], cats: [] }),
                total: totalOf(progress),
                stars: progress.stars,
                starTotal: starSum(progress),
                cleared: clearedCount(progress),
            }),
            {},
        );
        btn.textContent = "Shared";
    } catch (e) {
        btn.textContent = "Share my total";
        btn.disabled = false;
        showNote("Could not share your total.", { label: "Retry", run: shareTotal });
    }
}

function processEvents(now) {
    const sim = game.sim;
    for (const ev of sim.takeEvents()) {
        renderer.handle(ev);
        switch (ev.name) {
            case "launch":
                Sfx.play("launch", { v: 1 });
                Sfx.later(60, "squawk-" + ev.type, { v: 1 });
                break;
            case "hit": {
                const snd = ev.kind === "cat" ? "thud" : MATERIAL_SOUND[ev.type] || "thud";
                Sfx.play(snd, { v: 0.35 + 0.65 * (ev.power || 0), gap: 60 });
                break;
            }
            case "crack":
                Sfx.play("thud", { v: 0.2, gap: 90 });
                break;
            case "break":
                Sfx.play("break", { v: 0.6, gap: 60 });
                break;
            case "catdown":
                Sfx.play("meow", { v: 1 });
                break;
            case "ability":
                if (ev.type === "swift") Sfx.play("whoosh", { v: 0.8 });
                else Sfx.play("squawk-" + ev.type, { v: 0.8 });
                break;
            case "explode":
                Sfx.play("boom", { v: 1 });
                break;
            case "poof":
                Sfx.play("whoosh", { v: 0.3 });
                break;
            case "next":
                Sfx.play("select", { v: 0.6 });
                break;
            case "won":
                if (!game.outcome) onWon(ev, now);
                break;
            case "lost":
                if (!game.outcome) onLost(now);
                break;
            default:
                break;
        }
    }
    updateHud(false);
}

// Keyboard aim: the bird is pulled back along the aim direction.
function keyAim() {
    const a = (game.aimAng * Math.PI) / 180;
    const len = game.aimPow * MAX_PULL;
    game.pull = { x: -Math.cos(a) * len, y: -Math.sin(a) * len };
    updatePath();
}
function updatePath() {
    if (!game.pull || !game.sim || game.sim.phase !== "aim") {
        game.path = [];
        game.pathKey = "";
        return;
    }
    const key = game.pull.x.toFixed(3) + "," + game.pull.y.toFixed(3);
    if (key === game.pathKey) return;
    game.pathKey = key;
    game.path = game.sim.predict(game.pull.x, game.pull.y, 10);
}
function setPull(wx, wy, now) {
    let dx = wx - SLING.x;
    let dy = wy - SLING.y;
    const len = Math.hypot(dx, dy);
    if (len > MAX_PULL) {
        dx = (dx * MAX_PULL) / len;
        dy = (dy * MAX_PULL) / len;
    }
    game.pull = { x: dx, y: dy };
    if (now - game.lastStretch > 180) {
        game.lastStretch = now;
        Sfx.play("stretch", { v: Math.min(1, Math.hypot(dx, dy) / MAX_PULL), gap: 150 });
    }
    updatePath();
}
// Fire the pulled bird. A pull under 0.3 m cancels.
function fire() {
    const sim = game.sim;
    if (!sim || sim.phase !== "aim") return false;
    if (!game.pull || Math.hypot(game.pull.x, game.pull.y) < 0.3) {
        game.pull = null;
        game.path = [];
        game.pathKey = "";
        return false;
    }
    const ok = sim.launch(game.pull.x, game.pull.y);
    game.pull = null;
    game.path = [];
    game.pathKey = "";
    if (ok) processEvents(performance.now());
    return ok;
}
function ability() {
    const sim = game.sim;
    if (!sim || sim.phase !== "flying") return false;
    const ok = sim.ability();
    if (ok) processEvents(performance.now());
    return ok;
}

// Pointer input on the canvas
const FULL_PULL_PX = 110; // phone drag length for a full pull
canvas.addEventListener("pointerdown", (e) => {
    if (!game.sim || game.outcome) return;
    const sim = game.sim;
    if (sim.phase !== "aim") {
        if (sim.phase === "flying") ability();
        return;
    }
    if (renderer.portrait) {
        // The whole level is on screen, so the bird is small: a drag anywhere aims, at a comfortable size.
        game.dragging = true;
        game.dragFrom = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
    }
    const r = canvas.getBoundingClientRect();
    const w = renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
    const cur = game.pull || { x: 0, y: 0 };
    const anchor = { x: SLING.x + cur.x, y: SLING.y + cur.y };
    if (Math.hypot(w.x - anchor.x, w.y - anchor.y) < 1.1) {
        game.dragging = true;
        canvas.setPointerCapture(e.pointerId);
        setPull(w.x, w.y, performance.now());
    }
    e.preventDefault();
});
canvas.addEventListener("pointermove", (e) => {
    if (game.dragging && game.dragFrom) {
        const k = MAX_PULL / FULL_PULL_PX;
        setPull(SLING.x + (e.clientX - game.dragFrom.x) * k, SLING.y - (e.clientY - game.dragFrom.y) * k, performance.now());
    } else if (game.dragging) {
        const r = canvas.getBoundingClientRect();
        const w = renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
        setPull(w.x, w.y, performance.now());
    }
});
function endPointer() {
    if (game.dragging) {
        game.dragging = false;
        game.dragFrom = null;
        fire();
    }
}
canvas.addEventListener("pointerup", endPointer);
// an interrupted touch puts the bird back instead of firing it
canvas.addEventListener("pointercancel", () => {
    game.dragging = false;
    game.dragFrom = null;
    game.pull = null;
    updatePath();
});

// Keyboard: arrows aim, Space or Enter fires, Space while flying uses the ability, R restarts, Esc goes back.
window.addEventListener("keydown", (e) => {
    if (!game.sim || $("screen-play").hidden || activeTab !== "play") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === " " || e.key === "Enter") && e.target && e.target.tagName === "BUTTON") return;
    if (e.key === "Escape") {
        e.preventDefault();
        $("result").hidden = true;
        showScreen("levels");
        return;
    }
    if (!$("result").hidden) return;
    const sim = game.sim;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        if (sim.phase !== "aim") return;
        e.preventDefault();
        if (e.key === "ArrowUp") game.aimAng = Math.min(85, game.aimAng + 2);
        if (e.key === "ArrowDown") game.aimAng = Math.max(5, game.aimAng - 2);
        if (e.key === "ArrowRight") game.aimPow = Math.min(1, game.aimPow + 0.05);
        if (e.key === "ArrowLeft") game.aimPow = Math.max(0.2, game.aimPow - 0.05);
        keyAim();
    } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (sim.phase === "flying") {
            if (e.key === " ") ability();
        } else if (sim.phase === "aim") {
            if (!game.pull) keyAim();
            fire();
        }
    } else if (e.key === "r" || e.key === "R") {
        startLevel(game.idx);
    }
});

$("btn-back").addEventListener("click", () => {
    Sfx.play("click");
    showScreen("levels");
});
$("btn-restart").addEventListener("click", () => {
    Sfx.play("click");
    startLevel(game.idx);
});
$("btn-next").addEventListener("click", () => {
    Sfx.play("click");
    startLevel(game.idx + 1);
});
$("btn-retry").addEventListener("click", () => {
    Sfx.play("click");
    startLevel(game.idx);
});
$("btn-levels").addEventListener("click", () => {
    Sfx.play("click");
    $("result").hidden = true;
    showScreen("levels");
});
$("btn-share").addEventListener("click", () => shareLevel());
$("btn-invite").addEventListener("click", () => shareInvite());
$("btn-share-total").addEventListener("click", () => shareTotal());
$("btn-sync").addEventListener("click", async () => {
    if (await syncToRoom()) {
        showNote("Your progress is in the room.");
        renderRoom();
    }
});
for (const b of document.querySelectorAll(".tab")) {
    b.addEventListener("click", () => showTab(b.getAttribute("data-tab")));
}

// The loop: fixed steps with an accumulator, render interpolation, at most 5 steps a frame.
function frame(now) {
    const dt = game.last ? Math.min(0.1, (now - game.last) / 1000) : 0;
    game.last = now;
    if (game.sim && !$("screen-play").hidden) {
        if (!game.frozen) {
            game.acc += dt;
            let steps = 0;
            while (game.acc >= DT && steps < 5) {
                snapshot();
                game.sim.step();
                game.acc -= DT;
                steps++;
                processEvents(now);
            }
            if (steps === 5) game.acc = 0;
        }
        if (game.outcome && !game.frozen && now >= game.resultAt) {
            game.frozen = true;
            showResult();
        }
        // the camera only follows a bird during its turn
        const flying = game.sim.phase === "aim" ? null : game.sim.bodies.find((b) => b.kind === "bird" && b.launched);
        renderer.render(
            {
                sim: game.sim,
                prev: game.prev,
                alpha: game.frozen ? 1 : game.acc / DT,
                pull: game.pull,
                path: game.path,
                phase: game.sim.phase,
                follow: flying ? { x: flying.x, y: flying.y } : null,
                sling: game.sim.phase === "aim" || game.sim.phase === "flying" || game.sim.phase === "settling",
            },
            dt,
        );
    }
    requestAnimationFrame(frame);
}
document.addEventListener("visibilitychange", () => {
    game.last = 0;
});

// ---------------------------------------------------------------- start
function applyTheme(name) {
    const dark = name === "dark";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    renderer.setTheme(dark);
}
applyTheme(ZamWidget.theme);
ZamWidget.onTheme((name) => applyTheme(name));
loadProgress();
renderLevels();
showTab("play");
showScreen("levels");
new ResizeObserver(() => resizeCanvas()).observe(stage);
resizeCanvas();

let sawOwn = false; // one of the player's own score events has been read from the room
function mergeOwn(ev) {
    if (ev.type !== EV) return false;
    const v = validRoom(ev.content);
    if (!v) return false;
    sawOwn = true;
    if (!raise(progress, v)) return false;
    saveProgress();
    return true;
}
// Take in room events, and redraw what they change. The level menu is only rebuilt when it has to be.
function takeRoomEvents(events) {
    let changed = false;
    for (const ev of events) {
        if (!ev) continue;
        if (ev.sender === ZamWidget.userId) changed = mergeOwn(ev) || changed;
        else ingest(ev);
    }
    if (changed) renderLevels();
    if (!$("panel-room").hidden) renderRoom();
}
ZamWidget.onEvent((ev) => takeRoomEvents([ev]));
async function readRoom() {
    takeRoomEvents(await ZamWidget.readEvents(EV, 200));
}
// Just after an update the saved copy can be gone and the first read can come back empty or refused.
// Look again a few times, until one of the player's own events turns up.
const RETRY_MS = [1500, 5000, 15000];
function retryRead(n) {
    if (sawOwn || n >= RETRY_MS.length) return;
    setTimeout(async () => {
        if (sawOwn) return;
        if (loadProgress()) renderLevels();
        try {
            await readRoom();
        } catch (e) {
            /* the next try may work */
        }
        retryRead(n + 1);
    }, RETRY_MS[n]);
}
let started = false;
// a card opened while the widget is already running
window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window.parent || !m || m.api !== "toWidget" || m.widgetId !== ZamWidget.widgetId) return;
    if (m.action === "notify_capabilities" && started) {
        // permissions changed while running (new ones are asked for after an update)
        $("btn-invite").disabled = !canSendMessage();
        readRoom().catch(() => {});
        return;
    }
    if (m.action !== LAUNCH_KEY) return;
    const d = m.data || {};
    openChallenge(parseLaunch(d.data || d));
});
ZamWidget.ready
    .then(async () => {
        started = true;
        if (!canSendEvent()) showNote("Room sharing is off, so you are playing solo.");
        try {
            await readRoom();
        } catch (e) {
            showNote("Could not read this room's scores.");
        }
        $("btn-invite").disabled = !canSendMessage();
        renderLevels();
        renderRoom();
        retryRead(0);
        openChallenge(parseLaunch(new URLSearchParams(location.search).get("launch")));
    })
    .catch(() => {});

if (location.hash.includes("debug")) {
    window.__avians = {
        get sim() {
            return game.sim;
        },
        get game() {
            return game;
        },
        startLevel,
        showScreen,
        showTab,
        renderer,
    };
}

requestAnimationFrame(frame);
