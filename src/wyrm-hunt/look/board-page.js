// The part of look.mjs that runs in the built widget's page, on the board that `?perf` exposes as
// window.wyrmBoard. It has no three.js of its own: what it needs, it makes with the constructors
// of the board's own objects.

const DWARVES = ["Archer", "Warden", "Netter"];

/** A moment long after anything the game has started, in seconds of the board's clock: every picture shows the wind and the glow of the hexes at it. */
const MOMENT = 1000;

/**
 * Stops the board at the same moment every time: whatever is still going on is over, the figures
 * have turned to each other, and they breathe in step with a clock of their own. It then stands
 * still at its full resolution, until something draws it again. Whatever moves on the board by
 * another clock than board.time or a figure's mixer has to be set here too, or no two pictures of it agree.
 */
function settle(board) {
    const { renderer, composer, resolution, dragon, dwarves } = board;
    renderer.setAnimationLoop(null);
    // a slow frame must not lower the resolution of a picture
    board.adjustResolution = () => {};
    renderer.setPixelRatio(resolution.max);
    board.resize();
    board.useFxaa();

    // builds up to 1.24 keep what is still to come here; later ones end it with the scenes that play out below
    if (board.timers) board.timers.length = 0;
    board.time = board.pulseTime = MOMENT;
    // games from before the weather have none; lightning would strike in some pictures and not in others
    if (board.weather) Object.assign(board.weather, { time: MOMENT, flash: board.weather.flash ?? 0 });
    for (const { mixer } of [dragon, ...dwarves]) mixer.setTime(0);
    let now = 1e7;
    board.lastFrame = board.lastTick = board.lastIdle = now;
    const draw = composer.render;
    composer.render = () => {};
    const step = () => {
        now += 1000 / 60;
        board.cameraChanged = true;
        board.loop(now);
    };
    for (let i = 0; i < 180; i++) step();
    // the wind's clock runs faster in a storm
    if (board.weather) board.weather.time = MOMENT;
    composer.render = draw;
    step();
}

/** Where the point `height` above the middle of `figure`'s base shows on the canvas, in its pixels. */
function onCanvas({ camera, canvas }, figure, height) {
    const at = figure.position.clone();
    at.y += height;
    at.project(camera);
    return [((at.x + 1) / 2) * canvas.width, ((1 - at.y) / 2) * canvas.height];
}

/** Shows the world of a game that stands at `tide` and `progress` (see board/tide.js), at the same moment as settle(), with lightning as bright as `flash` (0 to 1). */
function world(board, tide, progress, flash = 0) {
    board.setWorld?.(tide, progress, flash);
    settle(board);
}

const newCanvas = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

/**
 * Each dwarf from his front, side and back, through the game's own camera, light and effects.
 * `real` has the nine in a row as the screen shows them, `large` a row per dwarf, enlarged.
 */
function turns(board) {
    const { canvas, camera, dwarves, composer } = board;
    const [, foot] = onCanvas(board, dwarves[1].figure, 0);
    const [, crown] = onCanvas(board, dwarves[1].figure, 1);
    const size = Math.round((foot - crown) * 3.4);
    const real = newCanvas(size * 9, size);
    [0, Math.PI / 2, Math.PI].forEach((turn, k) => {
        for (const { figure, root } of dwarves) {
            // "front" looks at the camera
            const { x, z } = figure.position;
            root.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z) - turn;
            figure.resting = false;
            root.updateMatrixWorld(true);
        }
        composer.render(0);
        dwarves.forEach(({ figure }, i) => {
            const [x, y] = onCanvas(board, figure, 0.55);
            real.getContext("2d").drawImage(canvas, x - size / 2, y - size / 2, size, size, (i * 3 + k) * size, 0, size, size);
        });
    });
    const zoom = 3;
    const large = newCanvas(size * 3 * zoom, size * 3 * zoom);
    const g = large.getContext("2d");
    g.imageSmoothingEnabled = false;
    for (let n = 0; n < 9; n++) g.drawImage(real, n * size, 0, size, size, (n % 3) * size * zoom, Math.floor(n / 3) * size * zoom, size * zoom, size * zoom);
    return { real: real.toDataURL("image/png"), large: large.toDataURL("image/png") };
}

/** The draws and triangles of one frame of the board as it stands, the passes of its effects included. */
function frameCost({ renderer, composer }) {
    const { info } = renderer;
    info.autoReset = false;
    info.reset();
    composer.render(0);
    const { calls, triangles } = info.render;
    info.autoReset = true;
    return { triangles, draws: calls };
}

/* ---- how the figures stand out from the ground ---------------------------------------------------- */

/** The marks of figureMask: a figure's number from 1 (the dwarves, then the dragon), its base, or neither. */
const [GROUND, BASE] = [0, 5];
/** How far from a figure the ground around it counts, in units of the board. */
const AROUND = 0.35;

/** The canvas's pixels now, as RGBA bytes. */
function readPixels(canvas) {
    const copy = newCanvas(canvas.width, canvas.height).getContext("2d", { willReadFrequently: true });
    copy.drawImage(canvas, 0, 0);
    return copy.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Which figure shows at each pixel of the canvas (see GROUND and BASE). Leaves the board's picture replaced. */
function figureMask(board) {
    const { scene, renderer, camera, canvas, dragon, dwarves, bases } = board;
    const Material = dragon.figure.getObjectByName("pick").material.constructor;
    const undo = [];
    const set = (object, key, value) => {
        const before = object[key];
        undo.push(() => (object[key] = before));
        object[key] = value;
    };
    // pure red, green and blue come through every step of the drawing unchanged
    const paint = ([r, g, b]) => {
        // three.js's DoubleSide: the hide and the cloth show their backs too
        const material = new Material({ fog: false, toneMapped: false, side: 2 });
        material.color.setRGB(r, g, b);
        return material;
    };
    const figures = [...dwarves, dragon];
    const colours = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0]].map(paint);
    const baseColour = paint([1, 1, 1]);
    const shown = new Set([bases, ...figures.map(({ figure }) => figure)]);
    for (const object of scene.children) if (!shown.has(object)) set(object, "visible", false);
    figures.forEach(({ figure, root, model }, i) => {
        const body = new Set();
        (root || model).traverse((o) => body.add(o));
        figure.traverse((o) => {
            // each dwarf's own meshes, which the board leaves to one that draws them all (see crew.js)
            if (body.has(o) && o !== board.dwarves[2].wornNet) set(o, "visible", true);
            if (!o.isMesh) return;
            // the marks round its base lie on the ground
            if (body.has(o)) set(o, "material", colours[i]);
            else if (o.name === "pick" || o.material.transparent) set(o, "visible", false);
            else set(o, "material", baseColour);
        });
    });
    // an older build has them in the figures
    if (bases) {
        // not the mesh, which the bases show and hide themselves
        set(bases.shadows.material, "visible", false);
        set(bases.stones, "material", baseColour);
    }
    set(scene, "background", null);
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = readPixels(canvas);
    for (const restore of undo.reverse()) restore();

    const marks = new Uint8Array(canvas.width * canvas.height);
    const markOf = { 0b100: 1, 0b010: 2, 0b001: 3, 0b110: 4, 0b111: BASE };
    for (let p = 0; p < marks.length; p++) {
        const [r, g, b] = [pixels[p * 4] > 127, pixels[p * 4 + 1] > 127, pixels[p * 4 + 2] > 127];
        marks[p] = markOf[(r << 2) | (g << 1) | b] ?? GROUND;
    }
    return marks;
}

/**
 * How bright each figure is on the screen next to the ground around it: the average luma of both,
 * from 0 to 100, and the difference. The bases count to neither.
 */
function luma(board) {
    const { canvas, composer, dragon, dwarves } = board;
    composer.render(0);
    const picture = readPixels(canvas);
    const marks = figureMask(board);
    composer.render(0);

    const { width, height } = canvas;
    const [x0] = onCanvas(board, dwarves[1].figure, 0);
    const beside = { position: dwarves[1].figure.position.clone() };
    beside.position.x += AROUND;
    const reach = Math.round(Math.abs(onCanvas(board, beside, 0)[0] - x0));
    const lumaAt = (p) => (0.2126 * picture[p * 4] + 0.7152 * picture[p * 4 + 1] + 0.0722 * picture[p * 4 + 2]) / 2.55;

    return Object.fromEntries(
        [...DWARVES, "Dragon"].map((name, i) => {
            const mine = figurePixels(marks, i + 1, width, height);
            const near = widen(mine, width, height, reach);
            const sums = { figure: [0, 0], ground: [0, 0] };
            for (let p = 0; p < marks.length; p++) {
                const sum = mine[p] ? sums.figure : near[p] && marks[p] === GROUND ? sums.ground : null;
                if (!sum) continue;
                sum[0] += lumaAt(p);
                sum[1]++;
            }
            const [figure, ground] = [sums.figure, sums.ground].map(([total, count]) => +(total / count).toFixed(1));
            return [name, { figure, ground, difference: +(figure - ground).toFixed(1) }];
        }),
    );
}

const figurePixels = (marks, mark) => marks.map((m) => (m === mark ? 1 : 0));

/** The pixels at most `reach` across and `reach` down from one that is set: first along the rows, then along the columns. */
function widen(set, width, height, reach) {
    const along = (from, count, length, step, stride) => {
        const to = new Uint8Array(from.length);
        for (let line = 0; line < count; line++) {
            let last = -Infinity;
            const at = (k) => line * stride + k * step;
            for (let k = 0; k < length + reach; k++) {
                if (k < length && from[at(k)]) last = k;
                // the pixel `reach` back has seen everything up to `reach` ahead of it
                const back = k - reach;
                if (back >= 0 && last >= back - reach) to[at(back)] = 1;
            }
        }
        return to;
    };
    const rows = along(set, height, width, 1, width);
    return along(rows, width, height, width, 1);
}

/* ---- how clearly wounds show --------------------------------------------------------------------- */

/** A pixel has changed when its luma differs by this much (of 100), or its hue by this many degrees. */
const CHANGED = { luma: 12, hue: 20 };
/** A colour this near to grey has no hue that anyone sees (the range of its red, green and blue, of 100). */
const GREYISH = 5;
/** Which side of a figure the player sees, and how far it is turned from facing the camera. */
const SIDES = { front: 0, side: Math.PI / 2, "other side": -Math.PI / 2, back: Math.PI };

/** The luma (0 to 100) and the hue (degrees, or null) of the pixel at `p` in RGBA bytes. */
function toneOf(picture, p) {
    const [r, g, b] = [picture[p] / 2.55, picture[p + 1] / 2.55, picture[p + 2] / 2.55];
    const most = Math.max(r, g, b);
    const range = most - Math.min(r, g, b);
    const sixth = most === r ? (g - b) / range : most === g ? 2 + (b - r) / range : 4 + (r - g) / range;
    return { luma: 0.2126 * r + 0.7152 * g + 0.0722 * b, hue: range < GREYISH ? null : (sixth * 60 + 360) % 360 };
}

/**
 * The figure `name` as the game's camera sees it from each of the SIDES, in each of `states`: the dragon's
 * wounds by area, or a dwarf's health; the first is unhurt. `sides` has, for every state after it, how many percent of
 * the figure's pixels differ from `unhurt`, and how many from the state `before`; `picture` has a row per side.
 */
function woundRows(board, name, states) {
    const { canvas, camera, dragon, dwarves, composer } = board;
    const isDragon = name === "Dragon";
    const number = isDragon ? DWARVES.length : DWARVES.indexOf(name);
    const being = isDragon ? dragon : dwarves[number];
    const { figure } = being;
    const turning = isDragon ? being.model : being.root;
    const undo = { yaw: turning.rotation.y, view: board.view };
    // the board itself knows how a dwarf with so much health looks
    const show = (state) => {
        if (isDragon) return being.wounds.value.fromArray(state);
        board.view = { ...board.view, dwarves: board.view.dwarves.map((d, i) => (i === number ? { ...d, hp: state } : d)) };
        board.showHurt(number, state);
    };
    const [, foot] = onCanvas(board, figure, 0);
    const [, crown] = onCanvas(board, figure, 1);
    // what a figure takes up with all that sticks out of it
    const size = Math.round((foot - crown) * (isDragon ? 5.4 : 2.7));
    const zoom = Math.max(1, Math.round(420 / size));
    const picture = newCanvas(size * zoom * states.length, size * zoom * Object.keys(SIDES).length);
    const g = picture.getContext("2d");
    g.imageSmoothingEnabled = false;

    const share = (from, to, mine) => {
        let [all, changed] = [0, 0];
        for (let p = 0; p < mine.length; p++) {
            if (!mine[p]) continue;
            all++;
            const [a, b] = [toneOf(from, p * 4), toneOf(to, p * 4)];
            const turn = a.hue === null || b.hue === null ? 0 : Math.abs(a.hue - b.hue);
            if (Math.abs(a.luma - b.luma) >= CHANGED.luma || Math.min(turn, 360 - turn) >= CHANGED.hue) changed++;
        }
        return +((100 * changed) / all).toFixed(1);
    };
    const sides = {};
    Object.entries(SIDES).forEach(([side, turn], row) => {
        const { x, z } = figure.position;
        turning.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z) - turn;
        figure.resting = false;
        turning.updateMatrixWorld(true);
        const mine = figurePixels(figureMask(board), number + 1);
        const [left, top] = onCanvas(board, figure, 0.45).map((at) => Math.round(at - size / 2));
        const seen = states.map((state, k) => {
            show(state);
            composer.render(0);
            g.drawImage(canvas, left, top, size, size, k * size * zoom, row * size * zoom, size * zoom, size * zoom);
            return readPixels(canvas);
        });
        sides[side] = { unhurt: seen.slice(1).map((to) => share(seen[0], to, mine)), before: seen.slice(1).map((to, k) => share(seen[k], to, mine)) };
    });
    turning.rotation.y = undo.yaw;
    board.view = undo.view;
    if (isDragon) being.wounds.value.fromArray(board.view.dragon.wounds);
    else board.showHurt(number, board.view.dwarves[number].hp);
    figure.updateMatrixWorld(true);
    return { picture: picture.toDataURL("image/png"), sides };
}

/** How each dwarf stands out from the ground (see luma) while all of them have `hp` health left. */
function hurtLuma(board, hp) {
    const { view, dwarves } = board;
    board.view = { ...view, dwarves: view.dwarves.map((d) => ({ ...d, hp })) };
    dwarves.forEach((_, i) => board.showHurt(i, hp));
    const { Dragon, ...seen } = luma(board);
    board.view = view;
    dwarves.forEach((_, i) => board.showHurt(i, view.dwarves[i].hp));
    return seen;
}

/* ---- what the hexes show ------------------------------------------------------------------------- */

/** Everything a hex can show, as the marks of its tile (see update in board3d.js). */
const HEX_STATES = {
    "at rest": {},
    "within reach": { reach: true },
    "under the pointer": { hover: true },
    target: { target: true },
    "target under the pointer": { target: true, hover: true },
    picked: { picked: true },
    wrong: { wrong: true },
};
/** The hexes of the picture with every state at once; the others are at rest. The Archer and the Warden stand on the picked ones. */
const SHOWN_STATES = {
    "within reach": ["-1,0", "-1,1", "-2,1", "0,-2"],
    "under the pointer": ["-1,-1"],
    target: ["1,-1", "1,0", "0,2"],
    "target under the pointer": ["2,-1"],
    picked: ["-2,2", "0,1"],
    wrong: ["1,1"],
};
/** How long a target takes to pulse once, in seconds of the board's clock. */
const PULSE = (2 * Math.PI) / 4;
/** Where the glow is: this near the edge of a hex. */
const GLOW_WIDTH = 0.2;

/** Marks the hexes as `stateOf(key)` says and draws the board with the pulse at its lowest (0), its middle or its highest (1). */
function markHexes(board, stateOf, pulse) {
    for (const [key, tile] of board.tiles) Object.assign(tile, { reach: false, hover: false, target: false, picked: false, wrong: false }, HEX_STATES[stateOf(key)]);
    // the answer to a tap is no mark of the tile: it shows as it stands after the flash (GLOW in board/tap-answer.js). Builds up to 1.24 have none
    const wrongs = board.hexes.material.uniforms.wrongs?.value;
    for (const { number, wrong } of board.tiles.values()) if (wrongs) wrongs[number] = wrong ? 0.6 : 0;
    // builds up to 1.24 pulse by the board's own clock
    board.pulseTime = board.time = (Math.round((MOMENT * 4) / (2 * Math.PI)) * 2 * Math.PI + Math.asin(2 * pulse - 1)) / 4;
    // long enough for every glow to have come up, and a whole number of pulses
    board.animateHexes(PULSE * 8);
    board.composer.render(0);
}

/** Shows every state of a hex at once. */
function showHexStates(board) {
    const shown = Object.fromEntries(Object.entries(SHOWN_STATES).flatMap(([state, keys]) => keys.map((key) => [key, state])));
    markHexes(board, (key) => shown[key] || "at rest", 0.5);
}

/**
 * The colour of every hex in every state on the empty board, as red, green and blue from 0 to 100: the average
 * of `edge`, the part where the glow is, and of the `whole` hex. A target pulses: it comes at its darkest and at its brightest.
 */
function hexColours(board) {
    const { canvas, dragon, dwarves } = board;
    const figures = [dragon, ...dwarves].map(({ figure }) => figure);
    const visible = figures.map((figure) => figure.visible);
    for (const figure of figures) figure.visible = false;

    // evenly spread points of a hex, and how far each is from its edge
    const points = [];
    for (let x = -1; x <= 1; x += 0.02) {
        for (let z = -1; z <= 1; z += 0.02) {
            const depth = Math.sqrt(3) / 2 - Math.max(Math.abs(z), Math.abs(z / 2 + (x * Math.sqrt(3)) / 2), Math.abs(z / 2 - (x * Math.sqrt(3)) / 2));
            if (depth > 0) points.push({ x, z, depth });
        }
    }
    const colours = {};
    for (const [name, state, pulse] of [
        ["at rest", "at rest", 0],
        ["within reach", "within reach", 0],
        ["under the pointer", "under the pointer", 0],
        ["target, dark", "target", 0],
        ["target, bright", "target", 1],
        ["target under the pointer", "target under the pointer", 0],
        ["picked", "picked", 0],
        ...(board.hexes.material.uniforms.wrongs ? [["wrong", "wrong", 0]] : []),
    ]) {
        markHexes(board, () => state, pulse);
        const picture = readPixels(canvas);
        colours[name] = {};
        for (const [key, { q, r }] of board.tiles) {
            const middle = { position: dragon.figure.position.clone().set(1.5 * q, 0, Math.sqrt(3) * (r + q / 2)) };
            const at = { position: middle.position.clone() };
            const sums = { edge: [0, 0, 0, 0], whole: [0, 0, 0, 0] };
            for (const { x, z, depth } of points) {
                at.position.copy(middle.position);
                at.position.x += x;
                at.position.z += z;
                const [left, top] = onCanvas(board, at, 0).map(Math.floor);
                if (left < 0 || top < 0 || left >= canvas.width || top >= canvas.height) continue;
                const p = (top * canvas.width + left) * 4;
                for (const sum of depth < GLOW_WIDTH ? [sums.edge, sums.whole] : [sums.whole]) {
                    for (let c = 0; c < 3; c++) sum[c] += picture[p + c] / 2.55;
                    sum[3]++;
                }
            }
            colours[name][key] = Object.fromEntries(Object.entries(sums).map(([part, [r, g, b, n]]) => [part, [r / n, g / n, b / n]]));
        }
    }
    figures.forEach((figure, i) => (figure.visible = visible[i]));
    return colours;
}

window.look = { settle, world, turns, frameCost, luma, woundRows, hurtLuma, showHexStates, hexColours };
