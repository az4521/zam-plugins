// Wyrm Hunt UI redesign mockup: builds the components from small functions, so every screen uses
// the same pieces, and wires the demo interactions and sounds. Plain script: works over file://.

(() => {
    "use strict";

    /* ---- helpers ------------------------------------------------------------------------------ */

    const ICONS = window.ICONS;
    ICONS.music =
        '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>';
    ICONS.sound =
        '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.47 4.47 0 0 0 2.5-4zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';

    /** Creates an element: h("div.a.b", {attr}, ...children). */
    function h(tag, attrs, ...kids) {
        const [name, ...classes] = tag.split(".");
        const el = document.createElement(name || "div");
        if (classes.length) el.className = classes.join(" ");
        if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) {
            kids.unshift(attrs);
            attrs = null;
        }
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k === "style" && typeof v === "object") Object.assign(el.style, v);
            else if (k.startsWith("--")) el.style.setProperty(k, v);
            else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
            else if (k === "html") el.innerHTML = v;
            else el.setAttribute(k, v === true ? "" : v);
        }
        for (const kid of kids.flat()) {
            if (kid == null || kid === false) continue;
            el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
        }
        return el;
    }

    function icon(name) {
        return h("span.icon", { "aria-hidden": "true", html: ICONS[name] || "" });
    }

    /** A small seeded random generator, so torn edges look the same on every load. */
    function seeded(seed) {
        let s = seed >>> 0 || 1;
        return () => {
            s ^= s << 13;
            s ^= s >>> 17;
            s ^= s << 5;
            return (s >>> 0) / 4294967296;
        };
    }

    /**
     * A clip-path polygon for paper: the listed edges ("t", "r", "b", "l") are torn with a jagged
     * line `amp` px deep; the others stay straight.
     */
    function tornPath(seed, edges, amp = 4, step = 2.2) {
        const rand = seeded(seed);
        const pts = [];
        const jag = (on) => (on ? (rand() * amp).toFixed(1) : 0);
        for (let p = 0; p < 100; p += step * (0.6 + rand() * 0.8)) pts.push(`${p.toFixed(1)}% ${jag(edges.includes("t"))}px`);
        for (let p = 0; p < 100; p += step * (0.6 + rand() * 0.8)) pts.push(`calc(100% - ${jag(edges.includes("r"))}px) ${p.toFixed(1)}%`);
        for (let p = 100; p > 0; p -= step * (0.6 + rand() * 0.8)) pts.push(`${p.toFixed(1)}% calc(100% - ${jag(edges.includes("b"))}px)`);
        for (let p = 100; p > 0; p -= step * (0.6 + rand() * 0.8)) pts.push(`${jag(edges.includes("l"))}px ${p.toFixed(1)}%`);
        return `polygon(${pts.join(",")})`;
    }

    /**
     * A clip-path for card stock: rounded corners and two or three small tears (V-shaped nicks)
     * along the edges, the way a well-handled card looks.
     */
    function cardPath(seed, radiusEm = 0.8) {
        const rand = seeded(seed);
        const r = radiusEm;
        const corner = (cx, cy, a0) => {
            const out = [];
            for (let i = 0; i <= 4; i++) {
                const a = ((a0 + i * 22.5) * Math.PI) / 180;
                out.push(`calc(${cx} + ${(Math.cos(a) * r).toFixed(3)}em) calc(${cy} + ${(Math.sin(a) * r).toFixed(3)}em)`);
            }
            return out;
        };
        // nicks: [edge, position %, depth em, half width %]
        const nicks = [];
        const count = 2 + Math.floor(rand() * 2);
        for (let i = 0; i < count; i++) nicks.push(["trbl"[Math.floor(rand() * 4)], 18 + rand() * 64, 0.25 + rand() * 0.35, 1.5 + rand() * 2]);
        const edge = (side) => {
            const out = [];
            const list = nicks.filter((n) => n[0] === side).sort((a, b) => a[1] - b[1]);
            for (const [, p, d, w] of list) {
                const at = (q, depth) => {
                    if (side === "t") return `${q.toFixed(1)}% ${depth}em`;
                    if (side === "r") return `calc(100% - ${depth}em) ${q.toFixed(1)}%`;
                    if (side === "b") return `${(100 - q).toFixed(1)}% calc(100% - ${depth}em)`;
                    return `${depth}em ${(100 - q).toFixed(1)}%`;
                };
                out.push(at(p - w, 0), at(p - w * 0.2, d.toFixed(2)), at(p + w * 0.3, (d * 0.4).toFixed(2)), at(p + w, 0));
            }
            return out;
        };
        const R = `${r}em`;
        const pts = [
            ...corner(R, R, 180),
            ...edge("t"),
            ...corner(`100% - ${R}`, R, 270),
            ...edge("r"),
            ...corner(`100% - ${R}`, `100% - ${R}`, 0),
            ...edge("b"),
            ...corner(R, `100% - ${R}`, 90),
            ...edge("l"),
        ];
        return `polygon(${pts.join(",")})`;
    }

    let seedCounter = 11;
    /** Gives an element a torn edge: data-torn="tb" tears top and bottom; "card" makes card stock. */
    function tear(el) {
        const spec = el.dataset.torn;
        const seed = Number(el.dataset.seed) || (seedCounter += 7);
        const path = spec === "card" ? cardPath(seed) : tornPath(seed, spec, Number(el.dataset.amp) || 4);
        el.style.setProperty("--torn", path);
    }
    function tearAll(root) {
        for (const el of root.querySelectorAll("[data-torn]")) tear(el);
    }

    /* ---- sound ---------------------------------------------------------------------------------- */

    // Cards, seals, pages and the book use the game's own recordings in ../sounds. The banner, the
    // fuse and the warning are synthesised from filtered noise.
    const Sound = {
        on: false,
        ctx: null,
        noise: null,
        files: {},
        last: {},
        start() {
            if (this.ctx) return;
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            const len = this.ctx.sampleRate;
            this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = this.noise.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        },
        file(name, volume = 0.5) {
            if (!this.on) return;
            const a = new Audio(`../sounds/${name}.mp3`);
            a.volume = volume;
            a.play().catch(() => {});
        },
        /** Plays a burst of noise through a band-pass filter that sweeps from f0 to f1. */
        sweep({ dur, f0, f1, q = 1, gain = 0.1, attack = 0.02, hp = 300 }) {
            const c = this.ctx;
            const t = c.currentTime;
            const src = c.createBufferSource();
            src.buffer = this.noise;
            src.playbackRate.value = 0.9 + Math.random() * 0.2;
            const bp = c.createBiquadFilter();
            bp.type = "bandpass";
            bp.Q.value = q;
            bp.frequency.setValueAtTime(f0, t);
            bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
            const hpf = c.createBiquadFilter();
            hpf.type = "highpass";
            hpf.frequency.value = hp;
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(gain, t + attack);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            src.connect(bp).connect(hpf).connect(g).connect(c.destination);
            src.start(t, Math.random() * 0.5, dur + 0.05);
        },
        /** One of the `takes` recordings of a card that does `step`, never the same one twice in a row (see ../audio.js). */
        card(step, takes, volume) {
            let take;
            do take = 1 + Math.floor(Math.random() * takes);
            while (take === this.last[step]);
            this.last[step] = take;
            this.file(`card-${step}-${take}`, volume);
        },
        play(name) {
            if (!this.on || !this.ctx) return;
            const fn = this.kinds[name];
            if (fn) fn.call(this);
        },
        kinds: {
            // the pointer brushing over a card
            hover() {
                this.card("hover", 3, 0.2);
            },
            // a card taken up
            pick() {
                this.card("pick", 4, 0.6);
            },
            // laid back into the hand
            putBack() {
                this.card("back", 3, 0.6);
            },
            // slid off the deck
            draw() {
                this.card("draw", 4, 0.45);
            },
            // pushed out towards the board
            play() {
                this.card("play", 3, 0.6);
            },
            // thrown off the table
            discard() {
                this.card("discard", 3, 0.4);
            },
            // a longer swipe: turn banner, panels sliding in
            swipe() {
                this.sweep({ dur: 0.45, f0: 600, f1: 2600, q: 0.8, gain: 0.13, attack: 0.12 });
            },
            // a warning: a quick tear
            tear() {
                for (let i = 0; i < 6; i++)
                    setTimeout(() => this.sweep({ dur: 0.03 + Math.random() * 0.03, f0: 2200 + Math.random() * 1800, f1: 1800, q: 2, gain: 0.07, attack: 0.003, hp: 900 }), i * 28 + Math.random() * 18);
            },
            // a wax seal pressed down
            seal() {
                Sound.file("stamp", 0.55);
            },
            page() {
                Sound.file("page", 0.5);
            },
            bookOpen() {
                Sound.file("book-open", 0.5);
            },
            bookClose() {
                Sound.file("book-close", 0.5);
            },
            click() {
                Sound.file("click", 0.45);
            },
            tick() {
                Sound.file("tick", 0.4);
            },
            // the fuse: a short crackle
            crackle() {
                for (let i = 0; i < 4; i++)
                    setTimeout(() => this.sweep({ dur: 0.02, f0: 5000, f1: 3000, q: 3, gain: 0.05, attack: 0.002, hp: 2000 }), i * 45 + Math.random() * 30);
            },
        },
    };

    /* ---- game data ------------------------------------------------------------------------------ */

    const KIND = {
        move: { name: "Move", type: "Maneuver", rule: (n) => `Move up to <b>${n}</b> hexes, or stay put.` },
        flight: { name: "Flight", type: "Maneuver", rule: () => "Fly to any empty hex." },
        bite: { name: "Bite", type: "Attack", rule: (n) => `Hit an adjacent dwarf for <b>${n}</b>.` },
        fire: { name: "Fire", type: "Attack", rule: (n) => `Hit every dwarf in one straight line for <b>${n}</b>.` },
        guard: { name: "Guard", type: "Block", rule: () => "<b>Free.</b> Block one hit." },
        step: { name: "Step", type: "Maneuver", rule: (n) => `Move one dwarf up to <b>${n}</b> hex.` },
        march: { name: "March", type: "Maneuver", rule: () => "Move up to two dwarves <b>1</b> hex each." },
        strike: { name: "Strike", type: "Attack", rule: (n) => `A dwarf beside the dragon hits it for <b>${n}</b>.` },
        rally: { name: "Rally", type: "Attack", rule: () => "Up to two dwarves beside the dragon strike <b>1</b> each." },
        crossbow: { name: "Crossbow", type: "Attack", rule: () => "The Archer shoots along a straight line for <b>1</b>." },
        net: { name: "Net", type: "Trap", rule: () => "The Netter pins the dragon. <b>Breaking free</b> takes its whole turn." },
        shield: { name: "Shield", type: "Block", rule: () => "<b>Free.</b> Block one hit." },
    };
    const BLOCKS = ["guard", "shield"];

    /**
     * A card. `opts` is a list of [kind, value]; `side` is "dragon" or "dwarves".
     * Options: size ("lg", "sm", "xs"), state ("sel", "dim", "discard", "spend"), lost (option indexes).
     */
    function card(side, opts, { size, state, lost = [], seed, title } = {}) {
        const free = opts.every(([k]) => BLOCKS.includes(k));
        const types = [...new Set(opts.map(([k]) => KIND[k].type))].join(" · ");
        const name = opts.map(([k]) => KIND[k].name).join(" or ");
        const text = h("span.text" + (opts.length === 1 ? ".single" : ""), h("span.type", types));
        opts.forEach(([k, n], i) => {
            if (i) text.append(h("span.or", "or"));
            text.append(
                h(
                    "span.opt" + (lost.includes(i) ? ".lost" : ""),
                    h("span.wax" + (side === "dwarves" ? ".woad" : ""), icon(k)),
                    h("span.name", KIND[k].name),
                    n ? h("span.val.num", n) : null,
                    h("span.rule", { html: KIND[k].rule(n) }),
                ),
            );
        });
        const el = h(
            "button.card." + side + (size ? "." + size : "") + (state ? "." + state : ""),
            { type: "button", title: title || name, "aria-label": name },
            h("span.stock", { "data-torn": "card", "data-seed": seed || (seedCounter += 13) }),
            h("span.face", h("span.art", h("img", { src: `art/${opts[0][0]}.jpg`, alt: "" })), text),
            h("span.orb.cost" + (free ? ".free" : ""), { title: free ? "Free: costs no action" : "Costs one action" }),
        );
        el.addEventListener("mouseenter", () => Sound.play("hover"));
        return el;
    }

    function cardBack(side, seed) {
        return h(
            "span.card-back",
            { "--side": side === "dragon" ? "var(--crimson)" : "var(--woad)" },
            h("span.stock", { "data-torn": "card", "data-seed": seed }),
            h("span.wax" + (side === "dwarves" ? ".woad" : ""), icon(side === "dragon" ? "dragon" : "dwarf")),
        );
    }

    function deck(side, count) {
        const el = h(
            "button.deck",
            { type: "button", title: "Draw two cards (one action)" },
            cardBack(side, 3),
            cardBack(side, 5),
            cardBack(side, 9),
            h("span.paper.flat.count-tag", { "data-torn": "lr", "data-amp": 2 }, h("span.num", count)),
            h("span.paper.flat.gain", h("span.orb"), "Draw 2"),
        );
        el.addEventListener("mouseenter", () => Sound.play("hover"));
        return el;
    }

    /** Lays cards on an arc: each gets an x offset, a drop and a tilt. */
    function fan(handEl, { spread = 112, tilt = 5, sag = 9 } = {}) {
        const cards = [...handEl.querySelectorAll(":scope > .card")];
        const mid = (cards.length - 1) / 2;
        cards.forEach((c, i) => {
            const d = i - mid;
            c.style.setProperty("--x", `${d * spread}px`);
            c.style.setProperty("--y", `${Math.abs(d) * Math.abs(d) * sag}px`);
            c.style.setProperty("--r", `${d * tilt}deg`);
            c.style.setProperty("--z", String(i + 1));
        });
    }

    function hand(cards, opts) {
        const el = h("div.hand", cards);
        fan(el, opts);
        return el;
    }

    /**
     * The actions left this turn: one ember orb per action, spent ones dark. Two sit side by side;
     * a third (from Fury) sits on top of them.
     */
    function actionOrbs(left, of, { theirs } = {}) {
        const orbs = [];
        for (let i = 0; i < of; i++) orbs.push(h("span.orb" + (i < of - left ? ".spent" : theirs ? "" : ".pulse")));
        return h("div.paper.flat.actions" + (of === 3 ? ".three" : "") + (theirs ? ".theirs" : ""), { title: theirs ? "The other side's actions this turn" : "Your actions left this turn" }, orbs);
    }

    function playerTag(side, who, cards, active) {
        return h(
            "div.paper.player-tag" + (active ? ".active" : ".idle"),
            { "data-torn": "b", "data-amp": 3 },
            h("span.wax" + (side === "dwarves" ? ".woad" : ""), icon(side === "dragon" ? "dragon" : "dwarf")),
            h("span", h("span.who", who), h("small", h("span.num", cards), " cards")),
        );
    }

    function ribbon(status, hint, kind) {
        return h("div.ribbon", h("div.status" + (kind ? "." + kind : ""), status), hint ? h("div.hint", hint) : null);
    }

    const DWARF_DECK = 38;

    /**
     * The hunt timer: the dwarves' cards seen edge-on, lying in a groove. One stripe is one card;
     * the stack shrinks towards the dragon's seal, and when it is gone the dragon wins.
     */
    function fuse(count, total = DWARF_DECK) {
        const el = h(
            "div.fuse",
            { title: "Dwarf cards left in deck and hand. When they run out, the dragon wins.", "--step": `${(100 / total).toFixed(4)}%` },
            h("span.wax.end", icon("dragon")),
            h("span.groove", h("span.cards")),
            h("span.paper.flat.count", { "data-torn": "lr", "data-amp": 2 }, h("span.num"), icon("deck")),
        );
        setFuse(el, count, total);
        return el;
    }

    function setFuse(el, count, total = DWARF_DECK) {
        el.style.setProperty("--left", String(count / total));
        el.classList.toggle("low", count <= 8);
        el.classList.toggle("out", count === 0);
        el.querySelector(".count .num").textContent = count;
    }

    const WOUND_ROWS = [
        ["armor", "Armor", 4],
        ["flight", "Flight", 2],
        ["fire", "Fire", 2],
        ["move", "Move", 3],
    ];

    /** The dragon's wound ledger. `wounds` per row; `ghost` adds pulsing would-be wounds; `pick` makes rows tappable. */
    function woundLedger({ wounds = [0, 0, 0, 0], ghost = [0, 0, 0, 0], pick = false, netted = false, losing = -1 } = {}) {
        const left = 11 - wounds.reduce((a, b) => a + b, 0);
        const rows = WOUND_ROWS.map(([k, name, cap], i) => {
            const slots = h("span.slots");
            for (let s = 0; s < cap; s++) {
                const cls = s < wounds[i] ? ".wound" : s < wounds[i] + ghost[i] ? ".ghost" : "";
                slots.append(h("span.slot" + cls));
            }
            const full = wounds[i] >= cap;
            const canPick = pick && i > 0 && !full;
            const row = h(
                (canPick ? "button" : "div") + ".lrow" + (full && i > 0 ? ".lost" : "") + (canPick ? ".pick" : "") + (losing === i ? ".losing" : ""),
                { type: canPick ? "button" : null },
                icon(k === "armor" ? "armor" : k),
                h("span.name", name),
                slots,
            );
            if (canPick) row.addEventListener("click", () => stampWound(row));
            return row;
        });
        const el = h(
            "aside.paper.ledger",
            { "data-torn": "b", "data-amp": 4 },
            h(
                "div.ledger-head",
                h("span.wax", icon("dragon")),
                h("h3.ledger-title", "Dragon"),
                h("span.tally", { title: "Wounds left to slay the dragon" }, h("span.num", left), icon("drop")),
            ),
            h("div.ruled"),
            rows,
            netted ? h("div.lrow.netted", { title: "Netted: the dragon can't move or fly" }, icon("net"), h("span.name", "Netted"), h("span.slots", icon("move"), icon("flight"))) : null,
        );
        return el;
    }

    function stampWound(row) {
        const free = row.querySelector(".slot:not(.wound)");
        if (!free) return;
        free.classList.remove("ghost");
        free.classList.add("wound", "new");
        Sound.play("seal");
        if (!row.querySelector(".slot:not(.wound)")) {
            row.classList.remove("pick");
            row.classList.add("lost");
        }
    }

    const DWARVES = [
        ["archer", "Archer", "A", 5, "var(--archer)"],
        ["warden", "Warden", "W", 6, "var(--warden)"],
        ["netter", "Netter", "N", 4, "var(--netter)"],
    ];

    /** The dwarves' roll: each dwarf has one drop space per health; wounds fill them with blood. */
    function dwarfRoll({ hp = [5, 6, 4], ghost = [0, 0, 0], fury = "ready" } = {}) {
        const rows = DWARVES.map(([k, name, letter, max], i) => {
            const wounds = max - hp[i];
            const slots = h("span.slots");
            for (let s = 0; s < max; s++) slots.append(h("span.slot" + (s < wounds ? ".wound" : s < wounds + ghost[i] ? ".ghost" : "")));
            return h(
                "div.lrow" + (hp[i] === 0 ? ".down" : ""),
                h("span.wax." + k, h("b", letter)),
                h("span.name", name, i === 1 && fury ? h("span", " ", h("span.fury-chip" + (fury === "used" ? ".used" : ""), icon("fury"), "Fury")) : null),
                slots,
            );
        });
        return h(
            "aside.paper.ledger",
            { "data-torn": "b", "data-amp": 4 },
            h("div.ledger-head", h("span.wax.woad", icon("dwarf")), h("h3.ledger-title", "Dwarves"), h("span.tally.woad", { title: "Health left" }, h("span.num", hp.reduce((a, b) => a + b, 0)), icon("drop"))),
            h("div.ruled"),
            rows,
        );
    }

    function log(lines) {
        return h(
            "ol.paper.flat.log",
            { "data-torn": "tb", "data-amp": 2 },
            lines.map((l) => h("li", l)),
        );
    }

    function tokenBtn(name, title, extra = "") {
        const b = h("button.token-btn" + extra, { type: "button", title, "aria-label": title }, icon(name));
        b.addEventListener("click", () => Sound.play("click"));
        return b;
    }

    /** A button; `cost` is how many action orbs it spends, or "gain" for one it adds (Fury). */
    function btn(label, cls = "", iconName, cost) {
        const orbs = [];
        if (cost === "gain") orbs.push(h("span.orb.plus"));
        else for (let i = 0; i < (cost || 0); i++) orbs.push(h("span.orb"));
        const b = h("button.btn" + cls, { type: "button" }, orbs, iconName ? icon(iconName) : null, label);
        b.addEventListener("click", () => Sound.play("click"));
        return b;
    }

    function optSlip(side, [k, n], lost) {
        const el = h(
            "button.paper.opt-slip" + (lost ? ".lost" : ""),
            { type: "button", "data-torn": "tb", "data-amp": 3 },
            h("span.wax" + (side === "dwarves" ? ".woad" : ""), icon(k)),
            h("span.name", KIND[k].name, n ? h("span.num", " " + n) : ""),
            h("span.rule", { html: lost ? "The Archer is dead" : KIND[k].rule(n) }),
        );
        el.addEventListener("click", () => Sound.play("click"));
        return el;
    }

    /** One hit of an incoming attack, on dark stock: who is hit, by what, for how much. */
    function hit({ face, faceCls, name, by, byLetter, dmg, blocked, blockIcon = "shield" }) {
        const el = h(
            "button.paper.dark.hit" + (blocked ? ".blocked" : ""),
            { type: "button", "data-torn": "tb", "data-amp": 3 },
            h("span.name", name),
            h("span.portrait", h("span.wax.face" + (faceCls ? "." + faceCls : ""), face.length === 1 ? h("b", face) : icon(face)), h("span.wax.blood.dmg", h("b", "−" + dmg))),
            h("span.by", icon(by), KIND[by].name, byLetter ? h("b", " · " + byLetter) : null),
            h("span.stamp", icon(blockIcon), "Blocked"),
        );
        el.addEventListener("click", () => {
            el.classList.toggle("blocked");
            Sound.play(el.classList.contains("blocked") ? "seal" : "click");
        });
        return el;
    }

    function boardTag(text, waxCls, waxContent) {
        return h("span.paper.flat.board-tag", h("span.wax." + waxCls, waxContent), text);
    }

    /* ---- mounting ------------------------------------------------------------------------------- */

    const DRAGON_HAND = () => [
        card("dragon", [["bite", 2], ["move", 2]]),
        card("dragon", [["fire", 2]]),
        card("dragon", [["flight", 0]]),
        card("dragon", [["guard", 0]]),
        card("dragon", [["move", 1], ["guard", 0]]),
    ];
    const DWARF_HAND = () => [
        card("dwarves", [["strike", 1], ["step", 1]]),
        card("dwarves", [["crossbow", 1], ["march", 1]]),
        card("dwarves", [["net", 0]]),
        card("dwarves", [["rally", 1]]),
        card("dwarves", [["step", 1], ["shield", 0]]),
    ];

    const mounts = {
        // ---- controls
        "buttons": () => [
            spec(btn("Play", ".primary"), "Primary: gold leaf. One per screen."),
            spec(btn("Cancel"), "Default: a tab of card stock."),
            spec(btn("Resign", ".danger", "resign"), "Danger: red wax. Resign, delete."),
            spec(btn("Break free", ".primary", "breakfree", 2), "With a cost: one ember orb per action."),
            spec(btn("Block", ".block", "shield"), "Block: blue, like the Blocked stamp."),
            spec(h("span", btn("Play again", ".big.primary")), "Big: ending and lobby."),
            spec(btn("Join this game", ".small"), "Small: lists and secondary rows."),
            spec(Object.assign(btn("Play", ".primary"), { disabled: true }), "Disabled: greyed, flat."),
        ],
        "tokens": () => [
            spec(tokenBtn("back", "Back to the games"), "Back"),
            spec(tokenBtn("rules", "Rules"), "Rules"),
            spec(tokenBtn("music", "Music"), "Music on"),
            spec(tokenBtn("sound", "Sound", ".off"), "Sound off: struck in red"),
            spec(armable(), "Resign: tap once to arm, again to confirm"),
            spec(tokenBtn("delete", "Delete this game"), "Delete"),
        ],
        "deck-demo": () => [spec(deck("dragon", 34), "Deck: hover lifts the top card and shows the cost"), spec(deck("dwarves", 38), "The dwarves' deck"), spec(h("span.paper.flat.hand-count", "Hand ", h("span.num", "4/6")), "Hand count"), spec(h("span.paper.flat.hand-count.full", "Hand ", h("span.num", "7/6")), "Over the limit")],
        "cards-sides": () => [
            spec(card("dragon", [["bite", 2], ["move", 2]], { size: "lg" }), "Dragon, two options"),
            spec(card("dragon", [["fire", 2]], { size: "lg" }), "Dragon, one option"),
            spec(card("dwarves", [["crossbow", 1], ["march", 1]], { size: "lg" }), "Dwarves, two options"),
            spec(card("dwarves", [["shield", 0]], { size: "lg" }), "Block: free, pale orb"),
        ],
        "cards-hand-size": () =>
            [
                ["dragon", [["move", 2]]],
                ["dragon", [["flight", 0]]],
                ["dragon", [["bite", 3]]],
                ["dragon", [["move", 1], ["guard", 0]]],
                ["dwarves", [["strike", 2]]],
                ["dwarves", [["rally", 1]]],
                ["dwarves", [["march", 1], ["net", 0]]],
                ["dwarves", [["march", 1], ["shield", 0]]],
            ].map(([s, o]) => card(s, o)),
        "cards-states": () => [
            spec(card("dragon", [["bite", 2], ["move", 2]], { state: "static" }), "Resting"),
            spec(card("dragon", [["bite", 2], ["move", 2]], { state: "sel" }), "Selected: lifted, gilt glow"),
            spec(
                h(
                    "div",
                    { style: { position: "relative" } },
                    card("dwarves", [["crossbow", 1]], { state: "dim" }),
                    h("div.paper.slip.pointer-down", { "data-torn": "tb", "data-amp": 2, style: { position: "absolute", bottom: "calc(100% + 12px)", left: "50%", translate: "-50% 0", width: "220px" } }, h("b.kw", "Can't play"), "The Archer is not in a straight line with the dragon."),
                ),
                "Can't play: greyed, the reason on a slip",
            ),
            spec(card("dwarves", [["crossbow", 1], ["strike", 1]], { lost: [0] }), "An option lost: the Archer is dead"),
            spec(card("dragon", [["flight", 0]], { state: "discard" }), "Picked to discard: red ink cross"),
            spec(card("dwarves", [["shield", 0]], { state: "spend" }), "Spent on a block: blue glow"),
        ],
        "cards-sizes": () => [
            spec(card("dwarves", [["strike", 1], ["step", 1]], { size: "lg" }), "Inspect (250px): rule text"),
            spec(card("dwarves", [["strike", 1], ["step", 1]]), "Hand (172px)"),
            spec(card("dwarves", [["strike", 1], ["step", 1]], { size: "sm" }), "Small (124px)"),
            spec(card("dwarves", [["strike", 1], ["step", 1]], { size: "xs" }), "Phone (100px): icon and value"),
        ],
        "hand-demo": () => {
            const el = hand(DRAGON_HAND());
            el.style.height = "330px";
            wireHand(el);
            return el;
        },
        // ---- hud
        "hud-top": () => [
            h(
                "div",
                { style: { display: "flex", gap: "14px", alignItems: "flex-start" } },
                playerTag("dragon", "You", 4, true),
                playerTag("dwarves", "Computer", 5, false),
            ),
        ],
        "hud-ribbons": () => [
            spec(ribbon("Your move.", "Tap a card, then a glowing hex or dwarf.", "mine"), "Your turn"),
            spec(ribbon("Mara to move.", "Hands are only shown to their players."), "Their turn"),
            spec(flashable(), "A warning shakes the ribbon (tap it)"),
        ],
        "hud-fuse": () => [spec(fuseDemo(), "Drag the slider: cards leave the stack; under 9 its edge turns red"), spec(fuse(6), "Low: red edge, the seal throbs")],
        "hud-mats": () => [
            spec(woundLedger({ wounds: [4, 1, 0, 2] }), "Dragon: armour full, Flight and Move wounded"),
            spec(woundLedger({ wounds: [4, 1, 0, 2], ghost: [0, 1, 0, 0], losing: 1, netted: true }), "An attack would cost Flight; netted"),
            spec(woundLedger({ wounds: [4, 1, 0, 2], pick: true }), "Placing a wound: tap Flight, Fire or Move"),
            spec(dwarfRoll({ hp: [3, 6, 4], ghost: [2, 0, 0] }), "Dwarves: the Archer would lose 2"),
            spec(dwarfRoll({ hp: [0, 4, 2], fury: "used" }), "The Archer is down; Fury used"),
        ],
        "hud-orbs": () => [
            spec(actionOrbs(2, 2), "Your two actions"),
            spec(actionOrbs(1, 2), "One spent"),
            spec(actionOrbs(2, 3), "Fury: a third orb on top"),
            spec(actionOrbs(2, 2, { theirs: true }), "The other side's"),
            spec(h("div.row.center", { style: { gap: "8px" } }, h("span.orb"), h("span.orb.next"), h("span.orb.spent"), h("span.orb.free"), h("span.orb.plus")), "Small orbs: one action, about to be spent, spent, free, gained"),
        ],
        "hud-log": () => [spec(log(["The dragon moved 2.", "Mara played Crossbow 1.", "The dragon blocked with Guard."]), "The last three moves")],
        // ---- prompts
        "prompt-opt": () => [
            spec(
                h("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "60px" } }, h("div.opt-pick", optSlip("dragon", ["bite", 2]), optSlip("dragon", ["move", 2])), card("dragon", [["bite", 2], ["move", 2]], { state: "sel static" })),
                "A two-option card splits into two slips; tap one",
            ),
            spec(h("div.opt-pick", optSlip("dwarves", ["crossbow", 1], true), optSlip("dwarves", ["march", 1])), "A lost option stays visible, struck through"),
        ],
        "prompt-attack": () => [
            h(
                "div",
                { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "14px" } },
                ribbon("Incoming attack!", "Tap a hit to block it with a Shield, or take the hits.", "warn"),
                h(
                    "div.hits",
                    hit({ face: "A", faceCls: "archer", name: "Archer", by: "fire", dmg: 2 }),
                    hit({ face: "W", faceCls: "warden", name: "Warden", by: "fire", dmg: 2, blocked: true }),
                    hit({ face: "N", faceCls: "netter", name: "Netter", by: "fire", dmg: 2 }),
                ),
                h("div.row.center", { style: { gap: "10px" } }, btn("Cancel"), btn("Block", ".block", "shield"), btn("Take the hits", ".danger")),
            ),
        ],
        "prompt-board": () => [
            spec(boardTag("11", "crimson", icon("dragon")), "Health over a figure"),
            spec(boardTag("Archer", "archer", h("b", "A")), "A dwarf's name"),
            spec(h("span.wax.blood.threat", h("b", "−2")), "Incoming damage"),
            spec(h("span.wax.woad.threat", icon("shield")), "Blocked"),
            spec(h("div", { style: { height: "60px", display: "grid", placeItems: "end center" } }, h("span.pop", "−2")), "Damage call-out"),
            spec(h("div", { style: { height: "60px", display: "grid", placeItems: "end center" } }, h("span.pop.blocked", "Blocked")), "Block call-out"),
            spec(h("span.hex-hint", "Pick up"), "A hint over a hex"),
        ],
        "prompt-splash": () => {
            const band = turnBand();
            const lane = h("div.splash-lane", band.el);
            const buttons = h("div.row.center", { style: { justifyContent: "center", gap: "10px", marginTop: "10px" } }, withClick(btn("Play: your turn", ".small"), () => band.show(true)), withClick(btn("Play: their turn", ".small"), () => band.show(false)));
            return [h("div", { style: { width: "100%" } }, lane, buttons)];
        },
        "prompt-discard": () => {
            const cards = DWARF_HAND().concat([card("dwarves", [["shield", 0]])]);
            cards[2].classList.add("discard");
            const el = hand(cards, { spread: 100 });
            el.style.height = "300px";
            el.style.marginBottom = "60px";
            for (const c of cards)
                c.addEventListener("click", () => {
                    c.classList.toggle("discard");
                    Sound.play(c.classList.contains("discard") ? "pick" : "putBack");
                });
            return [h("div", { style: { width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" } }, ribbon("Your hand is over six: discard down to six.", "Tap 1 card to throw away.", "warn"), btn("Discard 1/1", ".primary"), el)];
        },
    };

    /**
     * Whose turn it is: a dark band across the whole board with the words in the middle. It opens
     * from a thin line, holds, and fades; only opacity and transform animate.
     */
    function turnBand() {
        const text = h("span.text");
        const el = h("div.turn-band", h("span.bar"), text);
        const show = (mine) => {
            text.textContent = mine ? "Your turn" : "The dwarves' turn";
            el.classList.toggle("mine", mine);
            el.classList.remove("go");
            void el.offsetWidth;
            el.classList.add("go");
            Sound.play("swipe");
        };
        return { el, show };
    }

    function withClick(el, fn) {
        el.addEventListener("click", fn);
        return el;
    }

    function spec(node, caption) {
        return h("div.specimen", node, caption ? h("div.cap", caption) : null);
    }

    function armable() {
        const b = tokenBtn("resign", "Resign");
        b.addEventListener("click", () => {
            b.classList.toggle("armed");
            b.title = b.classList.contains("armed") ? "Tap again to resign" : "Resign";
        });
        return b;
    }

    function flashable() {
        const r = ribbon("Keep your hand or draw a new one first.", "Keep your hand, or swap it for four new cards once.", "warn");
        r.style.cursor = "pointer";
        r.addEventListener("click", () => {
            r.classList.remove("flash");
            void r.offsetWidth;
            r.classList.add("flash");
            Sound.play("tear");
        });
        return r;
    }

    function fuseDemo() {
        const wrap = h("div", { style: { display: "flex", flexDirection: "column", gap: "14px", alignItems: "center" } });
        const f = fuse(24);
        const slider = h("input", { type: "range", min: 0, max: DWARF_DECK, value: 24, style: { width: "300px", accentColor: "var(--gilt)" } });
        slider.addEventListener("input", () => {
            setFuse(f, Number(slider.value));
            Sound.play("tick");
        });
        wrap.append(f, slider);
        return wrap;
    }

    /** Hover sounds, tap to pick, tap again to put down, as in the game. */
    function wireHand(handEl) {
        for (const c of handEl.querySelectorAll(".card")) {
            c.addEventListener("click", () => {
                if (c.classList.contains("dim")) return;
                const was = c.classList.contains("sel");
                for (const o of handEl.querySelectorAll(".card.sel")) o.classList.remove("sel");
                if (!was) c.classList.add("sel");
                Sound.play(was ? "putBack" : "pick");
            });
        }
    }

    /* ---- full screens ------------------------------------------------------------------------------ */

    function at(node, style) {
        Object.assign(node.style, style);
        return node;
    }

    const screens = {
        lobby() {
            const dragonCard = sideCard("dragon", "The Dragon", "Trapped in the valley. Burn, bite and fly until the hunters break.", true);
            const dwarfCard = sideCard("dwarves", "The Dwarves", "Archer, Warden and Netter. Pin the beast down and bleed it dry.", false);
            for (const [me, other] of [
                [dragonCard, dwarfCard],
                [dwarfCard, dragonCard],
            ])
                me.addEventListener("click", () => {
                    me.classList.add("chosen");
                    other.classList.remove("chosen");
                    Sound.play("seal");
                });
            const level = h(
                "span.seg",
                ["Easy", "Medium", "Hard"].map((l, i) => h("label", h("input", { type: "radio", name: "lv", checked: i === 0 }), h("span", l))),
            );
            return h(
                "div.stage.lobby",
                h("div.vignette"),
                h("div.paper.burnt.title-banner", { "data-torn": "tblr", "data-amp": 6 }, h("h2", "Wyrm Hunt"), h("p", "A dragon against three dwarves, for two players")),
                h("div.side-pick", dragonCard, h("span.wax.gilt.versus", "vs"), dwarfCard),
                h(
                    "div.paper.lobby-ledger",
                    { "data-torn": "t", "data-amp": 5 },
                    h(
                        "div.bar",
                        btn("Practice", ".primary.big"),
                        level,
                        btn("Challenge the room", ".big"),
                        h("label.check", h("input", { type: "checkbox", checked: true }), "Post an invite"),
                        h("span.spacer"),
                        btn("Rules", "", "rules"),
                        tokenBtn("music", "Music"),
                        tokenBtn("sound", "Sound"),
                    ),
                    h(
                        "div.lists",
                        h("section", h("h4", "Your games"), entry("crimson", "M", "Dragon, vs Mara", "Your move", true), entry("woad", "J", "Dwarves, vs Jonas", "Jonas to move")),
                        h("section", h("h4", "Open challenges"), entry("woad", "E", "Elin plays the dwarves", "Needs a dragon", true)),
                        h("section", h("h4", "Finished"), entry("ink", "M", "Dragon, vs Mara", "Won"), entry("ink", "T", "Dwarves, vs Tove", "Lost")),
                    ),
                ),
            );
        },
        game() {
            const handEl = hand(DRAGON_HAND(), { spread: 146, tilt: 4, sag: 7 });
            handEl.querySelectorAll(".card")[0].classList.add("sel");
            wireHand(handEl);
            return h(
                "div.stage",
                h("div.vignette"),
                h("div.g-top", tokenBtn("back", "Back to the games"), h("div.players", playerTag("dragon", "You", 5, true), playerTag("dwarves", "Computer", 5, false)), h("div.tools", tokenBtn("rules", "Rules"), tokenBtn("music", "Music"), tokenBtn("sound", "Sound"), armable())),
                h("div.g-ribbon", ribbon("Your move.", "Pick one of the card's options.", "mine")),
                h("div.g-fuse", fuse(29)),
                h("div.g-mat", woundLedger({ wounds: [4, 0, 1, 1] })),
                h("div.g-roll", dwarfRoll({ hp: [4, 6, 3] })),
                h("div.g-log", log(["The dwarves moved the Warden.", "The Archer shot for 1. Blocked.", "Your move."])),
                h("div.g-orb", actionOrbs(2, 2)),
                h("div.g-tray", h("div.opt-pick", optSlip("dragon", ["bite", 2]), optSlip("dragon", ["move", 2]))),
                at(h("div", h("span.hex-hint", "Bite")), { left: "802px", top: "330px" }),
                h("div.g-hand", handEl),
                h("div.g-handcount", h("span.paper.flat.hand-count", "Hand ", h("span.num", "5/6"))),
                h("div.g-deck", deck("dragon", 24)),
            );
        },
        attack() {
            const cards = DWARF_HAND();
            cards[4].classList.add("spend");
            return h(
                "div.stage",
                h("div.vignette"),
                h("div.g-top", tokenBtn("back", "Back to the games"), h("div.players", playerTag("dragon", "Computer", 4, true), playerTag("dwarves", "You", 5, false)), h("div.tools", tokenBtn("rules", "Rules"), tokenBtn("music", "Music"), tokenBtn("sound", "Sound"), armable())),
                h("div.g-fuse", fuse(7)),
                h("div.g-mat", woundLedger({ wounds: [4, 2, 1, 2], netted: true })),
                h("div.g-roll", dwarfRoll({ hp: [3, 6, 2], ghost: [2, 0, 2] })),
                h("div.g-orb", actionOrbs(2, 2, { theirs: true })),
                h(
                    "div.g-tray",
                    { style: { bottom: "290px" } },
                    ribbon("Incoming attack!", "Tap a hit to block it with a Shield.", "warn"),
                    h("div.hits", hit({ face: "A", faceCls: "archer", name: "Archer", by: "fire", dmg: 2 }), hit({ face: "N", faceCls: "netter", name: "Netter", by: "fire", dmg: 2, blocked: true })),
                    h("div.buttons", btn("Cancel"), btn("Block", ".block", "shield"), btn("Take the hits", ".danger")),
                ),
                h("div.g-hand", hand(cards, { spread: 146, tilt: 4, sag: 7 })),
                h("div.g-deck", deck("dwarves", 3)),
                h("div.g-fury", btn("Fury", "", "fury", "gain")),
            );
        },
        rules() {
            const kw = (name, text, cls) => h("span.kw" + (cls ? "." + cls : ""), icon(name), text);
            const page = (title, iconName, items, cls = "", i = 0) =>
                h(
                    "article.paper.burnt.rule-page" + cls,
                    { "data-torn": "tblr", "data-amp": 5, style: { animationDelay: `${i * 0.05}s` } },
                    h("h3", icon(iconName), title),
                    h("div.ruled"),
                    h("ul", items.map((it) => h("li", it))),
                );
            const pages = [
                ["Goal", "dragon", [["Dwarves: fill all ", h("b", "11"), " wounds on the dragon."], ["Dragon: survive until the dwarves have spent all their cards, or slay all three."]]],
                ["Your turn", "wait", [["Two actions (the ember orb). The dragon's very first turn has one."], ["An action: draw two cards, or play one card."], ["Hold at most six cards."], ["Each side may swap its whole starting hand once."]]],
                ["Dragon cards", "dragon", [[kw("move", "Move"), ": up to N hexes. ", kw("flight", "Flight"), ": to any empty hex."], [kw("bite", "Bite"), ": hit an adjacent dwarf."], [kw("fire", "Fire"), ": hit every dwarf in one straight line."]]],
                ["Dwarf cards", "dwarf", [[kw("step", "Step"), ": move one dwarf. ", kw("march", "March"), ": move one or two."], [kw("strike", "Strike"), ": hit the dragon from next to it. ", kw("rally", "Rally"), ": two strike."], [kw("crossbow", "Crossbow"), ": the Archer shoots along a line."], [kw("net", "Net"), ": the Netter pins the dragon."]], ".dwarves"],
                ["Blocking", "shield", [[kw("guard", "Guard"), " and ", kw("shield", "Shield"), " block one hit each."], ["Blocking is free: it costs no action."]]],
                ["Wounds", "drop", [["The dragon's first 4 wounds go to armour."], ["Then the dwarves pick Flight, Fire or Move. A full row loses that power."], ["Archer 5, Warden 6, Netter 4 health."], [kw("fury", "Fury"), ": once a game the Warden takes a wound for a third action."]]],
                ["Controls", "rules", [["Tap a card, then a glowing hex or dwarf."], ["Right-drag or one finger turns the view; scroll or pinch zooms."]]],
                ["Credits", "rules", [["Dragon, icons, dwarves, tiles, sounds and music: see the full list."]]],
            ];
            return h(
                "div.stage",
                h("div.scrim"),
                h("div.rules-head", h("h2", "How to play"), tokenBtn("close", "Close")),
                h("div.rules-grid", pages.map(([t, i, items, cls], n) => page(t, i, items, cls, n))),
            );
        },
        ending(won = true) {
            return h(
                "div.stage.ended",
                h(
                    "div.ending" + (won ? ".won" : ".lost"),
                    h("div.band", h("h2", won ? "Victory" : "Defeat"), h("div.sub", won ? "The dwarves spent every card; the dragon gets away." : "The dwarves brought the dragon down.")),
                    h("div.buttons", btn("Play again", ".primary.big"), btn("View board", ".big"), btn("Exit", ".big")),
                ),
            );
        },
        phone() {
            const cards = DRAGON_HAND().map((c) => {
                c.classList.add("xs");
                return c;
            });
            const handEl = hand(cards, { spread: 62, tilt: 5, sag: 4 });
            handEl.style.height = "200px";
            wireHand(handEl);
            return h(
                "div.stage.phone",
                h("div.vignette"),
                h("div.p-top", tokenBtn("back", "Back"), h("div.p-players", playerTag("dragon", "You", 5, true), playerTag("dwarves", "Mara", 5, false)), tokenBtn("rules", "Rules"), armable()),
                h("div.p-ribbon", ribbon("Your move.", "Tap a card, then a glowing hex.", "mine")),
                h("div.p-fuse", fuse(29)),
                h("div.p-mats", woundLedger({ wounds: [4, 0, 1, 1] }), dwarfRoll({ hp: [4, 6, 3] })),
                h("div.p-orb", actionOrbs(2, 2)),
                h("div.p-deck", deck("dragon", 24)),
                h("div.p-hand", handEl),
            );
        },
    };

    function sideCard(side, name, blurb, chosen) {
        const roster =
            side === "dragon"
                ? [h("span.wax", icon("bite")), h("span.wax", icon("fire")), h("span.wax", icon("flight")), h("span.wax", icon("guard"))]
                : [h("span.wax.archer", h("b", "A")), h("span.wax.warden", h("b", "W")), h("span.wax.netter", h("b", "N"))];
        const el = h(
            "button.side-card." + side + (chosen ? ".chosen" : ""),
            { type: "button", role: "radio", "aria-checked": String(chosen) },
            h("img", { src: `art/${side === "dragon" ? "side0" : "side1"}.jpg`, alt: "" }),
            h("span.text", h("span.name", name), h("span.blurb", blurb), h("span.roster", roster)),
        );
        el.addEventListener("mouseenter", () => Sound.play("hover"));
        return el;
    }

    function entry(wax, letter, what, tag, go) {
        return h("button.entry", { type: "button" }, h("span.wax." + wax, h("b", letter)), h("span.what", what), h("span.tag" + (go ? ".go" : ""), tag));
    }

    /**
     * Fits a 1440×900 (or phone) stage into its viewport with CSS zoom: unlike a scale transform,
     * zoom lays the page out again at the new size, so text and borders stay sharp.
     */
    function fit(viewport) {
        const stage = viewport.firstElementChild;
        if (!stage) return;
        stage.style.zoom = String(viewport.clientWidth / stage.offsetWidth);
    }

    function showScreen(name) {
        const vp = document.getElementById("viewport");
        const isPhone = name === "phone";
        vp.classList.toggle("phone", isPhone);
        vp.replaceChildren(name === "defeat" ? screens.ending(false) : name === "victory" ? screens.ending(true) : screens[name]());
        tearAll(vp);
        fit(vp);
        for (const b of document.querySelectorAll("[data-screen]")) b.setAttribute("aria-pressed", String(b.dataset.screen === name));
        Sound.play(name === "rules" ? "bookOpen" : "page");
    }

    /* ---- motion demos ----------------------------------------------------------------------------- */

    const motion = {
        draw(box) {
            const handEl = hand([card("dragon", [["move", 2]], { size: "sm" }), card("dragon", [["fire", 1]], { size: "sm" })], { spread: 70 });
            Object.assign(handEl.style, { position: "absolute", left: "34%", bottom: "-70px", height: "200px", width: "1px" });
            const d = deck("dragon", 30);
            Object.assign(d.style, { position: "absolute", right: "18px", bottom: "12px", transform: "scale(.55)", transformOrigin: "100% 100%" });
            box.append(handEl, d);
            return () => {
                const c = card("dragon", [["bite", 3]], { size: "sm" });
                tear(c.querySelector(".stock"));
                handEl.append(c);
                fan(handEl, { spread: 60 });
                const from = d.getBoundingClientRect();
                const to = c.getBoundingClientRect();
                const dx = from.left - to.left - 20;
                const dy = from.top - to.top - 20;
                // one smooth arc from the deck into the hand, slowing as it lands; no overshoot
                c.animate(
                    [
                        { transform: `translate(${dx}px, ${dy}px) rotate(12deg) scale(.5)`, opacity: 0.6 },
                        { transform: getComputedStyle(c).transform, opacity: 1 },
                    ],
                    { duration: 460, easing: "cubic-bezier(.25,.75,.3,1)" },
                );
                Sound.play("draw");
                if (handEl.children.length > 4) setTimeout(() => (handEl.firstElementChild.remove(), fan(handEl, { spread: 60 })), 600);
            };
        },
        play(box) {
            const c = card("dragon", [["fire", 2]], { size: "sm", state: "sel" });
            box.append(c);
            return () => {
                tear(c.querySelector(".stock"));
                Sound.play("play");
                c.animate(
                    [
                        { transform: "translateY(-18%) scale(1.08)" },
                        { transform: "translateY(-60%) scale(1.15) rotate(-3deg)", offset: 0.3 },
                        { transform: "translateY(-40%) scale(.5) rotate(4deg)", opacity: 0, filter: "blur(2px)" },
                    ],
                    { duration: 600, easing: "cubic-bezier(.5,0,.6,1)" },
                ).onfinish = () => {
                    c.animate([{ opacity: 0, transform: "translateY(30px)" }, { opacity: 1, transform: "translateY(-18%) scale(1.08)" }], { duration: 400, easing: "cubic-bezier(.34,1.4,.5,1)", delay: 300, fill: "backwards" });
                };
            };
        },
        seal(box) {
            const ledger = woundLedger({ wounds: [4, 0, 1, 1], pick: true });
            ledger.style.transform = "scale(.8)";
            box.append(ledger);
            return () => {
                const row = ledger.querySelector("button.lrow.pick");
                if (row) row.click();
                else box.replaceChildren(), motion.seal(box);
            };
        },
        panel(box) {
            const p = h("div.paper.sheet", { "data-torn": "tb" }, h("h3", "Keep this hand?"), h("div", { style: { display: "flex", gap: "8px" } }, btn("Keep", ".primary.small"), btn("New hand", ".small")));
            box.append(p);
            return () => {
                tear(p);
                Sound.play("swipe");
                // a short, slow rise from just below its place, fading in over the whole move
                p.animate(
                    [
                        { transform: "translateY(28px)", opacity: 0 },
                        { transform: "translateY(0)", opacity: 1 },
                    ],
                    { duration: 520, easing: "cubic-bezier(.25,.7,.3,1)" },
                );
            };
        },
    };

    /* ---- start ------------------------------------------------------------------------------------- */

    function mountAll() {
        for (const el of document.querySelectorAll("[data-mount]")) {
            const made = mounts[el.dataset.mount]();
            el.replaceChildren(...[].concat(made));
        }
        for (const el of document.querySelectorAll("[data-motion]")) {
            const box = el.querySelector(".stagebox");
            const run = motion[el.dataset.motion](box);
            el.querySelector("button.run").addEventListener("click", run);
        }
        for (const el of document.querySelectorAll("[data-sound]"))
            el.addEventListener("click", () => {
                Sound.play(el.dataset.sound);
            });
        tearAll(document);
    }

    function setupTabs() {
        const tabs = [...document.querySelectorAll(".tabs button")];
        const select = (id) => {
            for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.tab === id));
            for (const p of document.querySelectorAll(".tab-panel")) p.hidden = p.id !== id;
            history.replaceState(null, "", "#" + id);
            if (id === "screens") fit(document.getElementById("viewport"));
        };
        for (const t of tabs)
            t.addEventListener("click", () => {
                select(t.dataset.tab);
                Sound.play("page");
            });
        select(location.hash.slice(1) && document.getElementById(location.hash.slice(1)) ? location.hash.slice(1) : tabs[0].dataset.tab);
    }

    function setupSound() {
        const box = document.getElementById("sound-on");
        const sync = () => {
            Sound.on = box.checked;
            if (Sound.on) Sound.start();
        };
        box.addEventListener("change", sync);
        // browsers start audio only after a gesture: the first tap anywhere turns sound on
        window.addEventListener(
            "pointerdown",
            () => {
                if (!box.dataset.touched) {
                    box.dataset.touched = "1";
                    sync();
                }
            },
            { once: true },
        );
    }

    mountAll();
    setupTabs();
    setupSound();
    for (const b of document.querySelectorAll("[data-screen]")) b.addEventListener("click", () => showScreen(b.dataset.screen));
    showScreen(new URLSearchParams(location.search).get("screen") || "game");
    window.addEventListener("resize", () => fit(document.getElementById("viewport")));
    document.fonts.ready.then(() => fit(document.getElementById("viewport")));
    window.mockup = { showScreen, Sound };
})();
