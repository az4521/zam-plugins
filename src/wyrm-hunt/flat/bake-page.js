// The part of the bake that runs in the page (see bake.mjs): it takes the flat board's pictures
// from the 3D board of the built widget, which `?perf` exposes as window.wyrmBoard.
import { cellSize, DISTANCE, DRAGON_SHEET, DWARF_SHEET, FACINGS, FLIGHT_SHEET, TILT, VALLEY } from "./camera.js";

/** The figures are drawn this many times too large and then shrunk, which smooths their edges. */
const OVERSAMPLING = 4;
/** The colour the valley fades into, so its picture has no hard edge on a tall or wide screen. */
const HAZE = "#212c37";
/** Where it starts to, as a part of the way from the middle hex to the picture's edge. */
const HAZE_FROM = 0.5;

/** What each name on the command line bakes: a map of file name to canvas or data URL. */
const GROUPS = {
    valley: bakeValley,
    dragon: bakeDragon,
    dwarves: bakeDwarves,
    cards: bakeCards,
};


/**
 * Takes the pictures of the named groups. Returns each as a PNG data URL, by file name; each
 * figure's sheet on mud with its poses labelled, to look over; and the poses that are cut off
 * by their cell's edge.
 */
window.bakePictures = async (groups) => {
    const board = window.wyrmBoard;
    board.setActive(false);
    // the flat board shows no weather, and its valley stands still; an older build (WIDGET_FILE) has none
    if (board.weather) {
        for (const effect of Object.keys(board.weather.effects)) board.weather.effects[effect] = false;
        board.animateWeather(0);
    }
    showBoard(board);

    const result = { pictures: {}, previews: {}, cutOff: [] };
    for (const group of groups) await GROUPS[group](board, result);
    return result;
};

/** Stands the figures on the board, the dragon in the middle. */
function showBoard(board, { netted = false } = {}) {
    const corners = [[-2, 0], [2, 0], [0, 2]];
    board.update({
        snap: true,
        dragon: { pos: [0, 0], netted, left: 11, wounds: [0, 0, 0, 0] },
        dwarves: corners.map((pos) => ({ pos, hp: 3, alive: true })),
        targetHexes: [],
        targetDwarves: [],
        hover: null,
    });
}

/** The flat board's camera, showing this many units to each side of a point `lift` above the middle hex on the screen. */
function makeCamera(board, halfWidth, halfHeight, lift = 0) {
    const PerspectiveCamera = board.camera.constructor;
    const fieldOfView = (2 * Math.atan(halfHeight / DISTANCE) * 180) / Math.PI;
    const camera = new PerspectiveCamera(fieldOfView, halfWidth / halfHeight, 1, 120);
    camera.setViewOffset(halfWidth, halfHeight, 0, -lift / 2, halfWidth, halfHeight);
    camera.position.set(0, Math.sin(TILT) * DISTANCE, Math.cos(TILT) * DISTANCE);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
}

function newCanvas(width, height) {
    return Object.assign(document.createElement("canvas"), { width, height });
}

/** Shrinks a picture to width by height. It halves the picture as long as it can, so every pixel of it counts. */
function shrink(source, width, height) {
    let current = source;
    while (current.width >= 2 * width) {
        const isLastStep = current.width < 4 * width;
        const next = isLastStep ? newCanvas(width, height) : newCanvas(Math.ceil(current.width / 2), Math.ceil(current.height / 2));
        drawSmooth(current, next);
        current = next;
    }
    if (current.width === width) return current;
    const canvas = newCanvas(width, height);
    drawSmooth(current, canvas);
    return canvas;
}

function drawSmooth(source, target) {
    const context = target.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, target.width, target.height);
}

/* ---- the valley ------------------------------------------------------------------------------- */

/** The empty valley, through the board's own post-processing. The flat board adds the vignette for its screen. */
function bakeValley(board, { pictures }) {
    const { scene, dragon, dwarves, renderer, composer, sky } = board;
    for (const { figure } of [dragon, ...dwarves]) figure.visible = false;
    const vignette = composer.passes.flatMap((pass) => pass.effects || []).find((effect) => "darkness" in effect);
    vignette.darkness = -vignette.offset;

    const { background, fog } = scene;
    sky.visible = false;
    scene.fog = fog.clone();
    scene.background = scene.fog.color.clone().set(HAZE);
    scene.fog.color.set(HAZE);
    scene.fog.near = DISTANCE;
    scene.fog.far = DISTANCE + 13;

    const width = 2 * VALLEY.halfWidth * VALLEY.detail;
    const height = 2 * VALLEY.halfHeight * VALLEY.detail;
    const oversampling = 1.5;
    composer.setMainCamera(makeCamera(board, VALLEY.halfWidth, VALLEY.halfHeight));
    renderer.setPixelRatio(1);
    composer.setSize(width * oversampling, height * oversampling, false);
    if (renderer.getContext().drawingBufferWidth !== width * oversampling) throw new Error("the browser cannot draw a valley this large");
    renderer.shadowMap.needsUpdate = true;
    composer.render(0.016);

    const picture = shrink(renderer.domElement, width, height);
    fadeOut(picture);
    pictures.valley = picture.toDataURL("image/png");

    // the figures' pictures need a clear ground and no haze
    Object.assign(scene, { background, fog });
}

/** Hides the edges of a picture in the haze. */
function fadeOut(canvas) {
    const context = canvas.getContext("2d");
    context.setTransform(canvas.width / 2, 0, 0, canvas.height / 2, canvas.width / 2, canvas.height / 2);
    const haze = context.createRadialGradient(0, 0, HAZE_FROM, 0, 0, 1);
    haze.addColorStop(0, HAZE + "00");
    haze.addColorStop(0.5, HAZE + "80");
    haze.addColorStop(1, HAZE);
    context.fillStyle = haze;
    context.fillRect(-1, -1, 2, 2);
}

/* ---- the figures ------------------------------------------------------------------------------ */

function bakeDragon(board, result) {
    const { figure, model, base, net, mixer, actions } = board.dragon;
    const setPose = (name, clip, seconds) => {
        showBoard(board, { netted: name === "netted" });
        net.visible = name === "netted";
        setClip(mixer, actions, clip, seconds);
    };

    drawSheet(board, result, "dragon", DRAGON_SHEET, { figure, turning: model, setPose });
    drawSheet(board, result, "flight", FLIGHT_SHEET, {
        figure,
        turning: model,
        setPose: (name, clip, seconds) => {
            setPose(name, clip, seconds);
            base.visible = false;
        },
    });
    base.visible = true;
}

function bakeDwarves(board, result) {
    board.dwarves.forEach(({ figure, root, bones, base, mixer, actions, sway }, i) => {
        sway.clear();
        drawSheet(board, result, "dwarf" + i, DWARF_SHEET, {
            figure,
            turning: root,
            setPose: (name, clip, seconds, angle) => {
                showBoard(board);
                setClip(mixer, actions, Array.isArray(clip) ? clip[i] : clip, seconds);
                base.visible = name !== "fallen";
                figure.position.set(0, 0, 0);
                if (name !== "fallen") return;
                // he lies beside where he stood: move his body's middle onto the hex
                root.rotation.y = angle;
                figure.updateMatrixWorld(true);
                const body = bones.spine.getWorldPosition(figure.position.clone());
                figure.position.set(-body.x, 0, -body.z);
            },
        });
        figure.position.set(0, 0, 0);
    });
}

/** Stands a figure in one moment of a clip. */
function setClip(mixer, actions, clip, seconds) {
    mixer.stopAllAction();
    const action = actions[clip];
    action.reset();
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.play();
    mixer.setTime(Math.min(seconds, action.getClip().duration - 0.001));
}

/**
 * Draws a figure's sheet (see camera.js) on a transparent ground, without the shadow on the
 * ground: the flat board draws that itself, under all the figures.
 *
 * @param {{ figure: object, turning: object, setPose: (name: string, clip: string | string[], seconds: number, angle: number) => void }} subject
 *   `turning` is the part of the figure that turns
 */
function drawSheet(board, result, sheetName, layout, { figure, turning, setPose }) {
    const { halfSize, lift, poses } = layout;
    const cell = cellSize(layout);
    const names = Object.keys(poses);
    const sheet = newCanvas(cell * FACINGS.length, cell * names.length);
    const context = sheet.getContext("2d");
    const renderer = makeFigureRenderer(board, cell * OVERSAMPLING);
    const camera = makeCamera(board, halfSize, halfSize, lift);
    const lights = board.scene.children.filter((object) => object.isLight);

    names.forEach((name, row) => {
        const [clip, seconds] = poses[name];
        FACINGS.forEach((angle, column) => {
            setPose(name, clip, Array.isArray(seconds) ? seconds[column] : seconds, angle);
            for (const object of board.scene.children) object.visible = object === figure || object === board.bases || object === board.crew || lights.includes(object);
            // by their material, since the bases show and hide their meshes themselves; an older build has the shadows in the figures
            if (board.bases) board.bases.shadows.material.visible = false;
            else figure.traverse((o) => o.name === "contact-shadow" && (o.visible = false));
            turning.rotation.y = angle;

            renderer.render(board.scene, camera);
            const picture = shrink(renderer.domElement, cell, cell);
            if (touchesEdge(picture)) result.cutOff.push(`${sheetName}: ${name}, facing ${column}`);
            context.drawImage(picture, column * cell, row * cell);
        });
    });
    renderer.dispose();

    result.pictures[sheetName] = sheet.toDataURL("image/png");
    result.previews[sheetName] = previewOf(sheet, cell, names);
}

/** A renderer with a transparent ground, for one square cell, under the 3D board's own light on the figures (lightFigures in ../board/light.js). */
function makeFigureRenderer(board, size) {
    const Renderer = board.renderer.constructor;
    const renderer = new Renderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    const ACES_FILMIC = 4; // THREE.ACESFilmicToneMapping, as in the board's own pass
    renderer.toneMapping = ACES_FILMIC;
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(size, size, false);
    // that light is a texture, which belongs to the renderer it was made with
    board.lightFigures.call({ scene: board.scene, renderer });
    return renderer;
}

/** Whether anything is drawn along the picture's edge, where the cell cuts it off. */
function touchesEdge(canvas) {
    const { width, height } = canvas;
    const context = canvas.getContext("2d");
    const edges = [[0, 0, width, 1], [0, height - 1, width, 1], [0, 0, 1, height], [width - 1, 0, 1, height]];
    return edges.some((edge) => {
        const { data } = context.getImageData(...edge);
        return data.some((value, i) => i % 4 === 3 && value > 8);
    });
}

/** The sheet on the colour of the valley's mud, with the poses' names. */
function previewOf(sheet, cell, names) {
    const canvas = newCanvas(sheet.width, sheet.height);
    const context = canvas.getContext("2d");
    context.fillStyle = "#3f382d";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(sheet, 0, 0);
    context.fillStyle = "#fff";
    context.font = "24px sans-serif";
    names.forEach((name, row) => context.fillText(name, 12, row * cell + 30));
    return canvas.toDataURL("image/png");
}

/* ---- the card pictures ------------------------------------------------------------------------ */

/** How many pixels wide the board draws the pictures, and how much of that a card's keeps: 480 pixels, since phones show an opened card with it (see sharpenCard in ../board/card-art.js). */
const ART_WIDTHS = { card: 960, side: 720 };
const CARD_SCALE = 0.5;

/** The card pictures, as the board draws them, the cards' scaled down. */
async function bakeCards(board, { pictures }) {
    // cinders glow in their valley, unlike in the flat board's
    board.weather.effects.embers = true;
    for await (const [kind, url] of board.drawArt(Object.keys(board.art), ART_WIDTHS)) {
        const image = new Image();
        image.src = url;
        await image.decode();
        const scale = kind.startsWith("side") ? 1 : CARD_SCALE;
        const canvas = newCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
        drawSmooth(image, canvas);
        pictures["card-" + kind] = canvas.toDataURL("image/png");
    }
    board.weather.effects.embers = false;
}
