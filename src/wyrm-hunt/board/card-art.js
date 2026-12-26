// Board methods for the pictures on the cards and in the lobby (mixed into Board.prototype by board3d.js).
// They come ready-made with the widget, as the flat board's: drawing them held up the start of a phone by
// more than a second. flat/bake.mjs has them drawn here, from the game's own models. Where one shows larger
// than it was made, a sharper one is drawn: for the lobby on a large, fine screen, once nothing else goes on, and
// for a card when it is opened. Not on a phone: there it holds the page up for 0.2 s and more, and the first time one
// shader alone (the dragon's hide, a dwarf) does so for 0.2 to 0.4 s, which no smaller steps would help.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { DWARF_IDLE, boundsOf, buildDwarf, mouthTip } from "./models.js";
import { FireJet } from "./fire.js";
import { idle } from "./pacing.js";
import { CARD_SKIES, FIRE, MOODS, SKYLIGHT, SUN } from "./palette.js";
import { noWounds } from "./wounds.js";
import { CARD_PICTURES } from "../flat/pictures.js";

/** How bright the light on the figures is: dark steel and deep red have to stand out on a card the size of a thumb. */
const DWARF_LIGHT = 1.4;
const DRAGON_LIGHT = 1.65;
/** How bright the light on the place behind them is. */
const BACKDROP_LIGHT = 0.28;

/** How much ground a side's picture shows below its figures, next to their height. */
const SIDE_FOOT = 0.3;

/** How high the pictures are for their width. */
const CARD_SHAPE = 0.8;
const SIDE_SHAPE = 1.25;
/** Shown this many times as large as it is, a ready-made picture looks soft; and the most pixels across for a sharper one. */
const LOOKS_SOFT = 1.2;
const WIDEST = 1200;
/** How wide a card's picture is drawn in a browser that cannot read the ready-made ones, which are as wide. */
const CARD_WIDTH = 480;

const SIDES = ["side0", "side1"];

/** Drawing holds the page up for a moment: a card's picture waits until nothing has moved for so many looks, so many ms apart. */
const STILL_LOOKS = 3;
const LOOKS_EVERY = 100;

/** How many pixels of the screen the lobby has for the width of a side's picture, which fills its place and is cut to that, and how many times its own that is. Null while no lobby shows. */
async function sizeInLobby() {
    const picture = document.querySelector(".side-card img");
    if (!picture?.clientWidth) return null;
    await picture.decode();
    const width = Math.ceil(Math.max(picture.clientWidth, picture.clientHeight / SIDE_SHAPE) * window.devicePixelRatio);
    return { width, times: width / picture.naturalWidth };
}

/** Whether this browser can read the picture at `url`: old ones know no AVIF. */
const canRead = (url) => Object.assign(new Image(), { src: url }).decode().then(
    () => true,
    () => false,
);

/** The picture on `canvas` as a JPEG's data: URL. The browser packs it beside the page's work. */
async function jpegOf(canvas) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    const reader = new FileReader();
    await new Promise((resolve, reject) => {
        reader.onload = resolve;
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
    return reader.result;
}

/** Draws the scene with its lights `strength` times as bright, except the glow of fire. */
function renderLit(r, scene, cam, strength) {
    const lights = scene.children.filter((o) => o.isLight && !o.isPointLight);
    for (const light of lights) light.intensity *= strength;
    r.render(scene, cam);
    for (const light of lights) light.intensity /= strength;
}

export const cardArtMethods = {
    /** Shows the ready-made pictures. `m` are the loaded models (see loadModels), for sharper ones. */
    addCardArt(m) {
        this.models = m;
        this.art = { ...CARD_PICTURES };
        // whether the lobby has the pictures it needs
        this.artDone = false;
        this.isDrawingArt = false;
    },

    /** The picture for a card option or a side ("side0", "side1"), as a data URL. */
    cardArt(kind) {
        return this.art[kind] || null;
    },

    /**
     * Draws the lobby's pictures anew where it shows them larger than the ready-made ones are, unless a game opens meanwhile: then the next
     * time. In a browser that cannot read those, it draws the cards' too, whatever goes on.
     */
    async sharpenLobby() {
        if (this.artDone) return;
        await this.compiled;
        await idle();
        await this.whileDrawing(async () => {
            if (this.artDone) return;
            if (!(await canRead(CARD_PICTURES.side0))) {
                // the cards have their icons until then
                this.showArt({});
                this.artDone = await this.redraw(Object.keys(CARD_PICTURES), { side: WIDEST, card: CARD_WIDTH });
                return;
            }
            if (this.isPhone) {
                this.artDone = true;
                return;
            }
            const size = this.active ? null : await sizeInLobby();
            if (!size) return;
            this.artDone = size.times <= LOOKS_SOFT || (await this.redraw(SIDES, { side: Math.min(WIDEST, size.width) }, () => this.active));
        });
    },

    /** Draws the picture of a card anew, for a place `width` pixels of the screen wide, if the one it has would look soft there. A phone keeps the one it has. */
    async sharpenCard(kind, width) {
        const shown = this.art[kind];
        if (!shown || this.isPhone) return;
        const picture = Object.assign(new Image(), { src: shown });
        await picture.decode();
        if (width <= picture.naturalWidth * LOOKS_SOFT) return;
        this.wantedCard = kind;
        await this.stillness();
        // another card has been opened meanwhile, or this one again
        if (this.wantedCard !== kind || this.art[kind] !== shown) return;
        this.wantedCard = null;
        await this.whileDrawing(() => this.redraw([kind], { card: Math.min(WIDEST, width) }));
    },

    /** Resolves once neither the figures nor the camera have moved for a moment and no picture is being drawn. A dragon that only holds its attack counts as still: that is when a player reads his cards. */
    async stillness() {
        const isMoving = () => this.cameraMoving || this.zoomGoal !== null || (this.isAnimating() && !this.isDragonWaiting());
        for (let looks = 0; looks < STILL_LOOKS; looks++) {
            await new Promise((resolve) => setTimeout(resolve, LOOKS_EVERY));
            if (this.isDrawingArt || (this.active && isMoving())) looks = -1;
        }
    },

    /** Runs `draw` unless pictures are being drawn already: a renderer is a lot for a phone, so there is one at a time. */
    async whileDrawing(draw) {
        if (this.isDrawingArt) return;
        this.isDrawingArt = true;
        try {
            await draw();
        } finally {
            this.isDrawingArt = false;
        }
    },

    /** Draws `kinds` (see drawArt) and shows them all at once, since the lobby's two stand side by side. Returns whether it came to that. */
    async redraw(kinds, widths, isStopped) {
        const drawn = {};
        for await (const [kind, url] of this.drawArt(kinds, widths, isStopped)) drawn[kind] = url;
        if (!kinds.every((kind) => drawn[kind])) return false;
        this.showArt({ ...this.art, ...drawn });
        return true;
    },

    showArt(art) {
        this.art = art;
        this.options.onArt?.();
    },

    /**
     * Draws the pictures `kinds` from the game's own models, posed mid-action, a `card` and a `side` as wide as
     * `widths` says. Yields [kind, data URL] for each, and lets the page go on between its steps. It ends early
     * once `isStopped()`.
     */
    async *drawArt(kinds, widths, isStopped = () => false) {
        const m = this.models;
        const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        r.debug.checkShaderErrors = this.renderer.debug.checkShaderErrors;
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.setClearColor(0x000000, 0);
        const scene = new THREE.Scene();
        scene.add(new THREE.HemisphereLight(MOODS.light.sky, MOODS.light.ground, 1.5));
        const key = new THREE.DirectionalLight(SUN, 2.8);
        key.position.set(-3, 5, 5);
        const rim = new THREE.DirectionalLight(SKYLIGHT, 2.4);
        rim.position.set(4, 3, -5);
        // the glow of the dragon's fire: dark in every picture without flames
        const glow = new THREE.PointLight(FIRE, 0, 4);
        scene.add(key, rim, glow);
        const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 100);
        const clips = {};
        for (const c of m.clips) clips[c.name] = c;

        const dwarf = (i, clip, t, x = 0, yaw = 0) => {
            const { root } = buildDwarf(m, i);
            const mixer = new THREE.AnimationMixer(root);
            mixer.clipAction(clips[clip]).play();
            mixer.setTime(t * clips[clip].duration);
            root.position.x = x;
            root.rotation.y = yaw;
            return root;
        };
        /** The dragon at `t` seconds into its baked clip `clip`, so the cards show the stance and poses of the game. */
        const dragon = (clip, t) => {
            const o = cloneSkinned(this.dragon.model);
            o.position.set(0, 0, 0);
            o.rotation.set(0, 0, 0);
            const mixer = new THREE.AnimationMixer(o);
            mixer.clipAction(this.dragon.actions[clip].getClip()).play();
            mixer.setTime(t);
            return o;
        };
        /** The game's jet of fire from the mouth at `from`, forward (+Z) and down towards the ground, short enough for the dragon to stay large in the picture. */
        const flames = (from) => {
            const jet = new FireJet();
            jet.start({ mouth: (out) => out.copy(from), end: new THREE.Vector3(from.x, 0, from.z + 2.1), speed: 3.9, life: 0.42, smoke: false });
            for (let frame = 0; frame < 40; frame++) jet.tick(1 / 60);
            // the flames light the ground under them and the dragon behind them
            glow.position.set(from.x, from.y * 0.5 + 0.35, from.z + 1.1);
            glow.intensity = 26;
            return jet.mesh;
        };
        const breathing = () => {
            const d = dragon("breathe", 1.0);
            d.updateMatrixWorld(true);
            const bones = { Head001: d.getObjectByName("Head001"), Jaw002: d.getObjectByName("Jaw002") };
            return [d, flames(mouthTip(bones))];
        };
        const net = () => {
            const n = this.makeNet();
            n.visible = true;
            // flying open beside the Netter, its mesh turned towards the viewer
            n.scale.setScalar(0.21);
            n.position.set(0.55, 0.42, 0.08);
            n.rotation.set(1.15, 0, -0.35);
            return n;
        };

        // each shot: what to show, where the camera looks from, and { air: true } for a figure
        // high above the ground or { close: true } for a close-up of the jaws. A card shows the
        // picture of its first option, so each picture must also suit the options it shares
        // cards with. The dwarves' poses follow the original cards: an axe raised overhead, a
        // crossbow aimed, a dwarf crouched behind his shield.
        const shots = {
            side0: [() => [dragon("roar", 1.5)], [0.55, 0.25, 1]],
            side1: [() => [dwarf(0, DWARF_IDLE[0], 0.2, -0.57, 0.25), dwarf(1, "Idle", 0.5, 0, 0), dwarf(2, "Idle", 0.7, 0.57, -0.25)], [0.15, 0.15, 1]],
            move: [() => [dragon("land", 0.3)], [1, 0.3, 0.6]],
            flight: [() => [dragon("fly", 0.1)], [0.45, -0.05, 1], { air: true }],
            // seen from above the head, so its eye shows open
            bite: [() => [dragon("bite", 0.55)], [1, 0.45, 0.6], { close: true }],
            fire: [breathing, [1, 0.25, 0.7]],
            guard: [() => [dragon("guard", 0.6)], [0.35, 0.2, 1]],
            // Step shares its cards with Shield and Strike: the Warden, with shield and axe, steps forward
            step: [() => [dwarf(1, "Walking_A", 0.3)], [0.6, 0.25, 1]],
            march: [() => [dwarf(1, "Walking_A", 0.1, -0.6), dwarf(0, "Walking_A", 0.5, 0), dwarf(2, "Walking_A", 0.8, 0.6)], [0.5, 0.2, 1]],
            strike: [() => [dwarf(1, "1H_Melee_Attack_Chop", 0.28)], [0.6, -0.05, 1]],
            rally: [() => [dwarf(1, "1H_Melee_Attack_Chop", 0.4, -0.4, 0.3), dwarf(2, "Dualwield_Melee_Attack_Slice", 0.38, 0.4, -0.3)], [0.3, 0.2, 1]],
            crossbow: [() => [dwarf(0, "2H_Ranged_Aiming", 0.5)], [0.45, 0.1, 1]],
            net: [() => [dwarf(2, "Throw", 0.45), net()], [0.6, 0.25, 1]],
            shield: [() => [dwarf(1, "Block", 0.5)], [0.2, 0.05, 1]],
        };
        try {
            // painted by this renderer: a texture that another one has drawn shows nothing here
            const valley = this.copyValley(r);
            for (const kind of kinds) {
                const [build, dir, extra] = shots[kind];
                glow.intensity = 0;
                const group = new THREE.Group().add(...build());
                // the shaders first, which the graphics card makes meanwhile
                await Promise.all([group, valley].map((what) => r.compileAsync(what, cam, scene)));
                await idle();
                if (isStopped()) return;
                const width = kind.startsWith("side") ? widths.side : widths.card;
                yield [kind, await jpegOf(this.drawShot(r, scene, cam, kind, { group, valley, dir, ...extra }, width))];
            }
        } finally {
            r.dispose();
            r.forceContextLoss();
        }
    },

    /**
     * Renders one picture: the figures alone for their outline, then over a backdrop.
     * Card pictures are framed on that outline, so wings, heads and weapons stay in the
     * picture; `air` keeps the ground far below.
     */
    drawShot(r, scene, cam, kind, { group, valley, dir, air = false, close = false }, w) {
        this.calmWorld();
        // the last game may have left the dragon wounded: the pictures show it unhurt all the same
        const { wounds } = this.dragon;
        const shown = wounds.value;
        wounds.value = noWounds().value;
        const side = kind.startsWith("side");
        // cards show the picture a little wider than tall (from about 1.1:1 in the hand to 1.35:1 enlarged)
        const h = Math.round(w * (side ? SIDE_SHAPE : CARD_SHAPE));
        // how wide the outline is
        const px = side ? w / 480 : w / 320;
        r.setSize(w, h, false);
        cam.aspect = w / h;
        scene.add(group);
        group.updateMatrixWorld(true);
        const dragonSide = kind === "side0" || ["move", "flight", "bite", "fire", "guard"].includes(kind);
        // the dragon's bones reach all through it, a dwarf's stop at his neck and know nothing of his helmet
        const box = dragonSide ? boundsOf(group) : new THREE.Box3().setFromObject(group, true);
        // in the lobby the text covers the foot of a side's picture: its figures stand higher in it
        const ground = box.min.y;
        if (side) box.min.y -= (box.max.y - box.min.y) * SIDE_FOOT;
        else if (dragonSide) box.max.y += (box.max.y - box.min.y) * 0.06;
        const centre = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const span = Math.max(size.y, size.x / cam.aspect, size.z * 0.6);
        // a card starts well back so nothing is cut off, then closes in on the outline
        const dist = (span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) * (side ? 1.12 : 1.8);
        cam.position.copy(centre).addScaledVector(new THREE.Vector3(...dir).normalize(), dist);
        cam.lookAt(centre);
        cam.updateProjectionMatrix();
        if (close) closeOnMouth(group, cam);
        else if (!side) fitToOutline(r, scene, cam, centre, w, h);
        // first the figures alone, to outline them; then the backdrop behind them
        renderLit(r, scene, cam, dragonSide ? DRAGON_LIGHT : DWARF_LIGHT);
        const figures = document.createElement("canvas");
        figures.width = w;
        figures.height = h;
        figures.getContext("2d").drawImage(r.domElement, 0, 0);
        scene.remove(group);
        const backdrop = this.artBackdrop(valley, box, ground, cam, dragonSide, air);
        scene.add(backdrop);
        // the camera may stand behind the cliffs or a rock on its own side of the valley: look past them
        const { near } = cam;
        cam.near = cam.position.distanceTo(centre) * 0.45;
        cam.updateProjectionMatrix();
        scene.background = backdrop.userData.sky;
        // the figures already have their picture: only what stands behind them gets darker
        renderLit(r, scene, cam, BACKDROP_LIGHT);
        cam.near = near;
        wounds.value = shown;
        scene.remove(backdrop);
        scene.background = null;
        const out2d = document.createElement("canvas");
        out2d.width = w;
        out2d.height = h;
        const g = out2d.getContext("2d");
        g.drawImage(r.domElement, 0, 0);
        g.filter = `drop-shadow(0 0 ${1.5 * px}px #140b06) drop-shadow(0 0 ${px}px #140b06)`;
        g.drawImage(figures, 0, 0);
        return out2d;
    },

    /** A copy of the board's own valley (`group`), with its floor at the height `ground`, and a coloured sky behind a card's figures, which fill `box`. */
    artBackdrop(group, box, ground, cam, dragonSide, air) {
        const size = box.getSize(new THREE.Vector3());
        // a flying figure soars well above the valley floor
        group.position.set(0, 0, 0);
        group.position.y = air ? ground - Math.max(size.x, size.z) * 1.4 : ground;
        // whichever way the camera looks, the highest cliffs stand behind the figures, and it stands in the
        // valley itself: for a wide picture the figures step back towards the cliffs
        const away = box.getCenter(new THREE.Vector3()).sub(cam.position).setY(0);
        const back = air ? 0 : THREE.MathUtils.clamp(away.length() - 5, 0, 2.2);
        group.position.addScaledVector(away.normalize(), -back);
        group.rotation.y = Math.atan2(-away.x, -away.z);
        const c = document.createElement("canvas");
        c.width = 4;
        c.height = 128;
        const g = c.getContext("2d");
        const grad = g.createLinearGradient(0, 0, 0, 128);
        CARD_SKIES[dragonSide ? "dragon" : "dwarves"].forEach((colour, i) => grad.addColorStop([0, 0.55, 1][i], colour));
        g.fillStyle = grad;
        g.fillRect(0, 0, 4, 128);
        const sky = new THREE.CanvasTexture(c);
        sky.colorSpace = THREE.SRGBColorSpace;
        group.userData.sky = sky;
        return group;
    },
};

/** Frames the head and jaws of the dragon in `group` from the camera's current side, for a close-up. */
function closeOnMouth(group, cam) {
    const head = group.getObjectByName("Head001");
    const jaw = group.getObjectByName("Jaw002");
    const mouth = mouthTip({ Head001: head, Jaw002: jaw });
    const neck = group.getObjectByName("Spine009").getWorldPosition(new THREE.Vector3());
    // centred a little behind the mouth, so the whole head and the top of the neck show
    const centre = mouth.clone().lerp(neck, 0.2);
    const back = cam.position.clone().sub(centre).normalize();
    const span = mouth.distanceTo(neck) * 2.5;
    cam.position.copy(centre).addScaledVector(back, span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    cam.lookAt(centre);
    cam.updateMatrixWorld(true);
}

/**
 * Frames the figures on their rendered outline: pans so the outline sits in the middle and
 * moves the camera in or out so it fills the picture inside the margins. Bone-based bounds
 * miss wings, heads and weapons; the outline does not. Two passes correct for perspective.
 * The margins leave room for the window crop on cards (about 6% at the sides in the hand,
 * 4% at top and bottom on the enlarged card).
 */
function fitToOutline(r, scene, cam, centre, w, h) {
    const margin = { side: 0.15, top: 0.09, bottom: 0.1 };
    const halfTan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const forward = new THREE.Vector3();
    for (let pass = 0; pass < 2; pass++) {
        r.render(scene, cam);
        const box = outlineBounds(r.domElement, w, h);
        if (!box) return;

        // the outline in normalised device coordinates (-1 to 1, y up)
        const left = box.x0 * 2 - 1;
        const rightEdge = box.x1 * 2 - 1;
        const bottom = 1 - box.y1 * 2;
        const top = 1 - box.y0 * 2;
        const roomX = 2 - 2 * margin.side;
        const roomY = 2 - 2 * (margin.top + margin.bottom);
        const zoom = Math.max((rightEdge - left) / roomX, (top - bottom) / roomY);

        // pan so the outline's centre lands on the middle of the room left by the margins
        const dist = cam.position.distanceTo(centre);
        const halfH = dist * halfTan;
        const halfW = halfH * cam.aspect;
        const shiftX = ((left + rightEdge) / 2) * halfW;
        const shiftY = ((bottom + top) / 2 - (margin.bottom - margin.top)) * halfH;
        cam.matrixWorld.extractBasis(right, up, forward);
        const pan = right.multiplyScalar(shiftX).addScaledVector(up, shiftY);
        centre.add(pan);

        // then move along the view so the outline fills the room
        const back = cam.position.clone().add(pan).sub(centre).normalize();
        cam.position.copy(centre).addScaledVector(back, dist * zoom);
        cam.lookAt(centre);
        cam.updateMatrixWorld(true);
    }
}

/** The box around the opaque pixels of a render, as fractions of its size; null if empty. */
function outlineBounds(canvas, w, h) {
    // a small copy is enough to find the edges
    const sw = 120;
    const sh = Math.round((sw * h) / w);
    const probe = document.createElement("canvas");
    probe.width = sw;
    probe.height = sh;
    const g = probe.getContext("2d", { willReadFrequently: true });
    g.drawImage(canvas, 0, 0, sw, sh);
    const alpha = g.getImageData(0, 0, sw, sh).data;

    let x0 = sw;
    let y0 = sh;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
            if (alpha[(y * sw + x) * 4 + 3] < 16) continue;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    if (x1 < 0) return null;
    return { x0: x0 / sw, y0: y0 / sh, x1: (x1 + 1) / sw, y1: (y1 + 1) / sh };
}
