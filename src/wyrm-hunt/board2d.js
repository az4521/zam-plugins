// The flat board: what the game shows when the browser has no working WebGL for the 3D board.
// It draws pictures of the 3D board's own valley and figures (baked by flat/bake.mjs) on plain
// 2D canvases, from one fixed camera, so it needs no graphics card.
//
// It answers the same calls as the 3D board (board3d.js), so the rest of the game does not
// know which of the two it has.
//
// The parts live in flat/: camera.js (the camera and the pictures' layout), pictures.js, morning.js and blaze.js (the valley once the dwarves or the
// dragon have won), and the board's methods by topic in figures.js, play.js and draw.js. When the figures play what is up to the
// scene director (ui/scenes.js), as on the 3D board.

import { BOARD_RADIUS, hexCentre, hexDistance, hexRound, SQRT3 } from "./board/geometry.js";
import { fillLabel, makeLabel, noteNeighbours, setHidden, tagHeightOn, tagTransform } from "./board/labels.js";
import { areasNow } from "./board/areas-page.js";
import { fitBoard } from "./board/layout.js";
import { OVER_HEX, TapAnswer } from "./board/tap-answer.js";
import { tappedHex } from "./board/tapped-hex.js";
import { paintBlaze } from "./flat/blaze.js";
import { project, unproject, VALLEY } from "./flat/camera.js";
import { drawMethods, isMirrored } from "./flat/draw.js";
import { figureMethods, HURT_TIME, newState } from "./flat/figures.js";
import { paintMorning } from "./flat/morning.js";
import { CARD_PICTURES, PICTURES } from "./flat/pictures.js";
import { playMethods } from "./flat/play.js";
import { isBlaze, isDawn } from "./board/tide.js";
import { createScenes, DRAGON } from "./ui/scenes.js";

const DRAGON_TAG_HEIGHT = 1.9;
const DRAGON_TAG_SHIFT = 0.75;
/** How much higher the tag is over the net that lies on the dragon. */
const NET_HEIGHT = 0.3;
const DWARF_TAG_HEIGHT = 1.5;

/** The pixels of its canvases together cost the processor time, so very fine screens get at most this many each. */
const MOST_PIXELS = 3_500_000;
/** ms between frames while nothing moves but breathing figures and pulsing hexes. */
const IDLE_FRAME = 50;

/**
 * Creates the board inside `stage` and resolves once its pictures are loaded.
 *
 * @param {HTMLElement} stage element to fill; the board adds its canvases and a label layer to it
 * @param {{dwarves: {name: string, letter: string, colour: string}[], onModel?: (loaded: number, total: number) => void, onResult?: () => void}} options
 *   as for the 3D board
 */
export async function create(stage, options) {
    const names = Object.keys(PICTURES);
    let loaded = 0;
    const load = async (name) => {
        const image = new Image();
        image.src = PICTURES[name];
        await image.decode();
        loaded++;
        options.onModel?.(loaded, names.length);
        return [name, image];
    };
    const images = Object.fromEntries(await Promise.all(names.map(load)));
    return new FlatBoard(stage, options, images);
}

class FlatBoard {
    constructor(stage, options, images) {
        this.stage = stage;
        this.options = options;
        this.images = images;
        this.view = null;
        this.time = 0;
        // the board's clock runs faster while a move waits (see ui/scenes.js), and the pulse of the targets must not
        this.pulseTime = 0;
        this.lastTick = performance.now();
        this.lastDrawn = 0;
        this.active = false;
        this.changed = true;
        // the pictures of the cards and sides, by kind as on the 3D board, come ready-made
        this.art = CARD_PICTURES;
        this.artDone = true;
        this.scenes = createScenes(this, options.onResult);
        // the effects showing now
        this.effects = [];
        this.pops = [];
        // whether the net lies on the dragon
        this.netted = false;

        // the valley changes only once a side has won, so it has a canvas of its own under the figures', and one for what it looks like then
        this.valley = this.addCanvas();
        this.aftermath = this.addCanvas();
        this.aftermath.className = "board3d aftermath";
        // what paints that: paintMorning, paintBlaze, or null during a game
        this.paintAftermath = null;
        this.canvas = this.addCanvas();
        this.labels = document.createElement("div");
        this.labels.className = "board3d-labels";
        stage.appendChild(this.labels);
        this.tapAnswer = new TapAnswer(this.labels);

        const figure = (number, label) => ({ number, label, visible: false, ...newState() });
        this.dragon = figure(DRAGON, makeLabel(this.labels, "dragon"));
        this.dwarves = options.dwarves.map((info, i) => figure(i, makeLabel(this.labels, "dwarf", info)));
        this.hint = { el: document.createElement("div"), at: null };
        this.hint.el.className = "board-hint";
        this.hint.el.hidden = true;
        this.labels.appendChild(this.hint.el);

        this.loop = this.loop.bind(this);
        this.resize();
        this.setActive(true);
    }

    addCanvas() {
        const canvas = document.createElement("canvas");
        canvas.className = "board3d";
        this.stage.appendChild(canvas);
        return canvas;
    }

    /** Runs or stops the frames. The lobby covers the board, so it stops there. */
    setActive(active) {
        if (active === this.active) return;
        this.active = active;
        if (!active) {
            cancelAnimationFrame(this.frame);
            this.resetEnding();
            return;
        }
        this.lastTick = performance.now();
        this.changed = true;
        this.frame = requestAnimationFrame(this.loop);
    }

    /** The pictures show one light, so the theme changes nothing. */
    setTheme() {}

    /** The picture for a card option or a side ("side0", "side1"). */
    cardArt(kind) {
        return this.art[kind] || null;
    }

    /* ---- where things are on screen ------------------------------------------------------------ */

    /** Fits the board between what covers the screen, and draws the valley for the new size. */
    resize() {
        const w = this.stage.clientWidth;
        const h = this.stage.clientHeight;
        this.width = w;
        this.height = h;
        this.rect = this.stage.getBoundingClientRect();
        if (!w || !h) return;

        const { areas } = areasNow(w, h);
        this.areas = areas;
        const { unit, y } = fitBoard(areas, (x, z, unit) => {
            const at = project(x, 0, z);
            return { x: at.x * unit, y: at.y * unit };
        });
        Object.assign(this, { unit, originX: w / 2, originY: y });

        this.ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (w * h)));
        for (const canvas of [this.valley, this.canvas]) this.fit(canvas);
        this.drawValley(this.valley);
        if (this.paintAftermath) this.drawAftermath();
        this.changed = true;
    }

    /** Makes a canvas as large as the stage. */
    fit(canvas) {
        const { width, height, ratio } = this;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
    }

    /** Has the valley change to what `paint` makes of it once a side has won, or back when it is null: slowly unless `atOnce`. */
    showAftermath(paint, atOnce) {
        if (paint === this.paintAftermath) return;
        this.paintAftermath = paint;
        if (paint) this.drawAftermath();
        // its pixels are not needed in the next game
        else if (atOnce) this.aftermath.width = this.aftermath.height = 0;
        this.aftermath.className = "board3d aftermath" + (paint ? " shows" : "") + (atOnce ? " at-once" : "");
    }

    drawAftermath() {
        this.fit(this.aftermath);
        this.drawValley(this.aftermath, this.paintAftermath);
    }

    drawValley(canvas, paint) {
        const { width, height, ratio, unit } = this;
        const c = canvas.getContext("2d", { alpha: false });
        c.setTransform(ratio, 0, 0, ratio, 0, 0);
        c.imageSmoothingQuality = "high";
        // past the picture's edge, the haze in its corner goes on
        c.drawImage(this.images.valley, 0, 0, 1, 1, 0, 0, width, height);
        const halfWidth = VALLEY.halfWidth * unit;
        const halfHeight = VALLEY.halfHeight * unit;
        c.drawImage(this.images.valley, this.originX - halfWidth, this.originY - halfHeight, 2 * halfWidth, 2 * halfHeight);

        if (paint) {
            c.setTransform(ratio * unit, 0, 0, ratio * unit, ratio * this.originX, ratio * this.originY);
            paint(c);
        }

        // darker towards the screen's corners, like the 3D board
        c.setTransform(ratio * width, 0, 0, ratio * height, 0, 0);
        const shade = c.createRadialGradient(0.5, 0.5, 0.3, 0.5, 0.5, 0.75);
        shade.addColorStop(0, "rgba(0, 0, 0, 0)");
        shade.addColorStop(0.5, "rgba(0, 0, 0, 0.22)");
        shade.addColorStop(1, "rgba(0, 0, 0, 0.62)");
        c.fillStyle = shade;
        c.fillRect(0, 0, 1, 1);
    }

    /** The point of the board (x, height, z) in the stage's pixels, and the pixels of one unit there. */
    toScreen(x, height, z) {
        const at = project(x, height, z);
        return { x: this.originX + at.x * this.unit, y: this.originY + at.y * this.unit, unit: at.scale * this.unit };
    }

    /** Where the centre of hex (q, r) shows on screen, in client coordinates. */
    screenOf(q, r) {
        const { x, z } = hexCentre(q, r);
        const at = this.toScreen(x, 0, z);
        return [this.rect.left + at.x, this.rect.top + at.y];
    }

    /** The board hex that a pointer means, or null (see tappedHex). */
    hexAt(clientX, clientY) {
        const x = clientX - this.rect.left;
        const y = clientY - this.rect.top;
        const ground = unproject((x - this.originX) / this.unit, (y - this.originY) / this.unit);
        const q = ground.x / 1.5;
        const groundHex = hexRound(q, ground.z / SQRT3 - q / 2);
        const onGround = hexDistance(groundHex[0], groundHex[1]) <= BOARD_RADIUS ? groundHex : null;

        const figures = this.figures()
            .filter((figure) => {
                const isDragon = figure === this.dragon;
                const foot = this.toScreen(figure.at.x, 0, figure.at.z);
                const halfWidth = (isDragon ? 0.85 : 0.45) * foot.unit;
                const head = this.toScreen(figure.at.x, isDragon ? 1.5 : 1.15, figure.at.z);
                return Math.abs(x - foot.x) <= halfWidth && y <= foot.y + halfWidth * 0.7 && y >= head.y;
            })
            .map((figure) => ({ number: figure === this.dragon ? DRAGON : figure.number, hex: figure.hex }))
            .reverse();
        return tappedHex(this.view, figures, onGround);
    }

    /* ---- what the game shows --------------------------------------------------------------------- */

    /** Shows a game state; takes what the 3D board's update() takes. */
    update(view) {
        this.scenes.show(view);
    }

    /** Plays a move (see the 3D board's play). */
    play(fx, winner, reason, onStart) {
        // no blow has a sound of its own here: they all sound as the scene starts
        this.scenes.play({ fx: fx || [], winner, reason, onStart: () => onStart?.() });
    }

    /** Whether the moves so far have played out (see the 3D board's hasPlayedOut). */
    hasPlayedOut() {
        return this.scenes.hasPlayedOut;
    }

    /** The figure with number `who`. */
    figure(who) {
        return who === DRAGON ? this.dragon : this.dwarves[who];
    }

    /** Whether figure `who` is on its way, or leaps at another. */
    isMoving(who) {
        const { move, lunge } = this.figure(who);
        return !!(move || lunge);
    }

    /** Shows figure `who` as it is in `cast` (see ui/scenes.js), at once. */
    stand(who, { dragon, dwarves }) {
        if (who !== DRAGON) return this.placeFigure(this.dwarves[who], dwarves[who].pos, !dwarves[who].alive);
        this.placeFigure(this.dragon, dragon && dragon.pos, !!dragon && dragon.left <= 0);
        this.netted = !!dragon && dragon.netted;
    }

    /** What shows at once, whatever still plays: the tags, and what draw() reads from the view. */
    mark(view) {
        const threats = view.threats || [];
        this.showAftermath(isDawn(view) ? paintMorning : isBlaze(view) ? paintBlaze : null, view.snap || !this.view?.dragon);
        this.view = view;
        this.changed = true;
        const { dragon } = view;
        if (dragon) fillLabel(this.dragon.label, { text: String(dragon.left), title: dragon.left + " wounds until the dragon falls", threats: threats.filter((t) => t.target === DRAGON) });
        setHidden(this.dragon.label, !dragon);
        this.hasLookedAround = false;
        view.dwarves.forEach((v, i) => {
            const { label } = this.dwarves[i];
            setHidden(label, !v.pos || !v.alive);
            if (!v.pos) return;
            const info = this.options.dwarves[i];
            fillLabel(label, { letter: info.letter, text: String(v.hp), title: info.name + ": " + v.hp + " health", threats: threats.filter((t) => t.target === i) });
        });
    }

    /** Shows a bobbing arrow with a word over hex `at`, or hides it when `at` is null. */
    showHint(at, text) {
        this.hint.at = at ? hexCentre(at[0], at[1]) : null;
        setHidden(this.hint.el, !at);
        if (at && this.hint.el.textContent !== text) this.hint.el.textContent = text;
        this.changed = true;
    }

    /** Rings the dwarves of `list` for a moment, for "pick one of these". */
    pulseDwarves(list) {
        for (const i of list) this.addEffect("ring", 0.7, { figure: this.dwarves[i] });
    }

    /** Answers a tap that does nothing (see the 3D board's answer). */
    answer(hex, tag, isWrong) {
        this.changed = true;
        if (!hex) return this.tapAnswer.clear();
        this.tapAnswer.show(hex, hexCentre(...hex), tag, isWrong, tagHeightOn(this.view, hex, this.dragonTagHeight(), DWARF_TAG_HEIGHT));
        this.placeAnswer();
    }

    addEffect(kind, length, details) {
        this.effects.push({ kind, length, start: this.time, ...details });
        this.changed = true;
    }

    /** Forgets the game, so the next update() shows its game as it stands. */
    resetEnding() {
        this.answer(null);
        this.view = null;
        this.scenes.reset();
    }

    /** Drops everything that moves, flies or shows for a moment. */
    reset() {
        this.effects = [];
        this.netted = false;
        for (const p of this.pops) p.el.remove();
        this.pops = [];
        for (const figure of [this.dragon, ...this.dwarves]) Object.assign(figure, newState());
    }

    /** Runs `fn` after `seconds` of the board's clock, unless the board jumps to another position before. */
    later(seconds, fn) {
        this.scenes.later(seconds, fn);
    }

    /* ---- frames ---------------------------------------------------------------------------------- */

    loop(now) {
        this.frame = requestAnimationFrame(this.loop);
        // a page that was hidden goes on from where it stopped; the figures hurry while a move waits for them
        const dt = Math.min((now - this.lastTick) / 1000, 0.1);
        this.scenes.advance(dt, (seconds) => this.playOn(seconds));
        this.pulseTime += dt;
        this.lastTick = now;
        if (!this.view || !this.width) return;

        const moving = this.effects.length > 0 || this.scenes.isBusy || this.tapAnswer.glow > 0;
        this.tapAnswer.step(dt);
        if (!this.changed && !moving && now - this.lastDrawn < IDLE_FRAME) return;
        this.changed = false;
        this.lastDrawn = now;
        this.draw();
        this.placeLabels();
    }

    /** Moves the board's clock on by `dt` seconds, and with it all that the figures do. */
    playOn(dt) {
        this.time += dt;
        this.scenes.run();
        this.effects = this.effects.filter((e) => this.time < e.start + e.length);
        for (const figure of [this.dragon, ...this.dwarves]) {
            if (!figure.visible || !figure.at) continue;
            if (figure.move || figure.lunge || figure.act || this.time < figure.hurtAt + HURT_TIME || figure.cheerAt) this.changed = true;
            this.moveFigure(figure);
        }
    }

    /** Notes who stands beside whom, for the tags, once the figures have got there. */
    lookAround() {
        const { view, dragon, dwarves } = this;
        if (this.hasLookedAround || !view || !this.scenes.hasPlayedOut) return;
        this.hasLookedAround = true;
        noteNeighbours([{ label: dragon.label, hex: view.dragon?.pos, isTall: true }, ...view.dwarves.map((v, i) => ({ label: dwarves[i].label, hex: v.alive ? v.pos : null }))]);
    }

    placeLabels() {
        this.lookAround();
        this.dwarves.forEach(({ label, at }, i) => {
            // a dwarf whose move is picked shows on the hex he goes to
            const { leaves, preview } = this.view?.dwarves[i] ?? {};
            this.placeLabel(label, leaves ? hexCentre(...preview) : at, DWARF_TAG_HEIGHT);
        });
        this.placeLabel(this.dragon.label, this.dragon.at, this.dragonTagHeight(), this.dragonTagShift());
        for (const { el, figure } of this.pops) this.placeLabel(el, figure.at, figure === this.dragon ? DRAGON_TAG_HEIGHT : DWARF_TAG_HEIGHT, 0, true);
        this.placeLabel(this.hint.el, this.hint.at, DWARF_TAG_HEIGHT + 0.5, 0, true);
        if (this.tapAnswer.el) this.placeAnswer();
    }

    /** Holds the answer to a tap at its hex. */
    placeAnswer() {
        const { at, tagHeight } = this.tapAnswer;
        const base = this.toScreen(at.x, 0, at.z);
        const rise = base.y - this.toScreen(at.x, OVER_HEX, at.z).y;
        // the figures' tags stand where they would on the middle hex (see placeLabel)
        this.tapAnswer.place({ x: base.x, foot: base.y, rise, tagRise: tagHeight && -project(0, tagHeight, 0).y * base.unit }, this.areas);
    }

    /** How high the dragon wears its tag: over the net that lies on it, if one does. */
    dragonTagHeight() {
        return DRAGON_TAG_HEIGHT + (this.netted ? NET_HEIGHT : 0);
    }

    /** Puts a label over whoever stands at the point `at`, up at `height` and `shift` to the right. */
    placeLabel(label, at, height, shift = 0, staysOver = false) {
        if (label.hidden || !at) return;
        // the figures' pictures were taken on the middle hex, so what is above one's foot is where it would be there
        const foot = this.toScreen(at.x, at.y || 0, at.z);
        const above = project(shift, height, 0);
        const transform = tagTransform(label, { x: foot.x + above.x * foot.unit, y: foot.y + above.y * foot.unit, foot: foot.y, footX: foot.x, top: this.areas.board.top, middle: this.width / 2, staysOver });
        // compared with what was set: the browser rewrites the style's text
        if (label.placedAt === transform) return;
        label.placedAt = transform;
        label.style.transform = transform;
    }

    /** How far the dragon's tag stands aside: its neck fills the tag's place when it looks up the board. */
    dragonTagShift() {
        if (!this.dragon.at) return 0;
        const angle = this.angleOf(this.dragon);
        const looksUp = Math.abs(angle) > Math.PI / 2;
        if (!looksUp) return 0;
        return isMirrored(angle) ? -DRAGON_TAG_SHIFT : DRAGON_TAG_SHIFT;
    }
}

// The board's methods are split by topic into the flat/ modules and copied onto the class.
Object.assign(FlatBoard.prototype, figureMethods, playMethods, drawMethods);
