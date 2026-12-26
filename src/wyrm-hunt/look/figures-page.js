// The page look.mjs opens for the figures by themselves: it builds them as the board does, in one
// fixed light on plain grey, so pictures of today's figures compare with those of any later ones.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import recorded from "../anim/clips.json";
import { readClip } from "../anim/recording.js";
import { Bases } from "../board/bases.js";
import { strongestBone } from "../board/geometry.js";
import { DWARF_HEIGHT, DWARF_IDLE, WORN_NET, buildDragon, buildDwarfFigure, loadModels } from "../board/models.js";
import { hurtOf } from "../board/wounds.js";

const NAMES = ["Archer", "Warden", "Netter"];
/** As in the game (ui/state.js). */
const BASE_COLOURS = ["#3f8f5a", "#c9a227", "#3d6fb0"];
/** The moment of the idle stance every picture and measurement shows, in seconds. */
const IDLE_AT = 0.2;
/** How steeply the game's camera looks down on a wide screen (see board/camera.js). */
const GAME_TILT = THREE.MathUtils.degToRad(58);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const studio = new THREE.Scene();
studio.background = new THREE.Color("#8a8a86");
studio.add(new THREE.HemisphereLight("#fff3e0", "#4a4030", 1.6));
const sun = new THREE.DirectionalLight("#ffffff", 2.4);
sun.position.set(3, 6, 4);
studio.add(sun);
// something for metal to mirror
const generator = new THREE.PMREMGenerator(renderer);
studio.environment = generator.fromScene(new RoomEnvironment()).texture;
studio.environmentIntensity = 0.3;
const bases = new Bases();
studio.add(bases);

const models = await loadModels();
const dwarfClip = (name) => models.clips.find((clip) => clip.name === name);

/** Dwarf i as the board shows him, in his idle stance or, with `bind`, as he was modelled. */
function dwarf(i, bind = false) {
    const { figure, root, hurt } = buildDwarfFigure(models, i, BASE_COLOURS[i], bases);
    if (!bind) pose(root, dwarfClip(DWARF_IDLE[i]), IDLE_AT);
    return { ...ready(figure, root), hurt };
}

/** The dragon as the board shows it, at `seconds` into its clip `name`. */
function dragon(name, seconds) {
    const { model, root, wounds } = buildDragon(models);
    pose(root, readClip(name, recorded.dragon[name]), seconds);
    const figure = new THREE.Group();
    figure.add(bases.stand(0.8, "#7a1d14"), model);
    return { ...ready(figure, root), wounds };
}

function pose(root, clip, seconds) {
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.setTime(seconds);
}

function ready(figure, root) {
    figure.traverse((o) => (o.frustumCulled = false));
    figure.updateMatrixWorld(true);
    return { figure, root };
}

/* ---- close-ups ---------------------------------------------------------------------------------- */

/** Where the camera stands, seen from the figure, which looks along +Z. */
const VIEWS = { front: [0, 0.06, 1], side: [1, 0.06, 0], back: [0, 0.06, -1], quarter: [0.75, 0.35, 1], right: [-1, 0.06, 0], above: [0.6, 1.5, 0.75], "above, behind": [-0.6, 1.5, -0.75] };
/** The first four of them. */
const ROUND = ["front", "side", "back", "quarter"];

/** Draws the studio from `view`, showing `span` units round `at`. */
function shoot(view, size, at, span) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setSize(size, size);
    const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 80);
    const target = new THREE.Vector3(...at);
    const distance = span / 2 / Math.tan(THREE.MathUtils.degToRad(10));
    camera.position.copy(target).addScaledVector(new THREE.Vector3(...VIEWS[view]).normalize(), distance);
    camera.lookAt(target);
    renderer.render(studio, camera);
    return renderer.domElement;
}

/** `shots` ({ label, view, at, span }) of one figure side by side, as a PNG data URL. */
function sheet(figure, name, size, shots) {
    studio.add(figure);
    const canvas = Object.assign(document.createElement("canvas"), { width: size * shots.length, height: size });
    const g = canvas.getContext("2d");
    g.font = "bold 22px sans-serif";
    g.fillStyle = "#fff";
    shots.forEach(({ label, view, at, span }, k) => {
        g.drawImage(shoot(view, size, at, span), k * size, 0);
        g.fillText(`${name} ${label}`, k * size + 14, 30);
    });
    studio.remove(figure);
    return canvas.toDataURL("image/png");
}

/** Dwarf i from all sides and his face; with `bind`, in the pose he was modelled in. */
window.dwarfSheet = (i, bind) => {
    const { figure } = dwarf(i, bind);
    const all = ROUND.map((view) => ({ label: view, view, at: [0, 0.6, 0], span: 1.75 }));
    return sheet(figure, NAMES[i], 700, [...all, { label: "face", view: "front", at: [0, 0.8, 0], span: 0.85 }]);
};

/** The dragon from all sides: on watch, or in the air with its wings open. */
window.dragonSheet = (flying) => {
    const { figure } = flying ? dragon("fly", 0.1) : dragon("idle", 0.5);
    const [at, span] = flying ? [[0, 1.4, -0.2], 4.4] : [[0, 0.75, 0], 2.7];
    return sheet(figure, "Dragon", 900, ROUND.map((view) => ({ label: view, view, at, span })));
};

/** The dragon with these numbers of wounds to its armour, flight, fire and legs, from six sides; the last two are about where the game's camera is. With `flying` it is in the air. */
window.woundedDragonSheet = (wounds, flying) => {
    const { figure, wounds: shown } = flying ? dragon("fly", 0.1) : dragon("idle", 0.5);
    const [at, span] = flying ? [[0, 1.4, -0.2], 4.4] : [[0, 0.75, 0], 2.7];
    shown.value.fromArray(wounds);
    const views = ["front", "side", "right", "quarter", "above", "above, behind"];
    return sheet(figure, wounds.join(" "), 700, views.map((view) => ({ label: view, view, at, span })));
};

/** Dwarf i with `hp` health left, from all sides and as about from the game's camera. */
window.hurtDwarfSheet = (i, hp) => {
    const { figure, hurt } = dwarf(i);
    hurt.value = hurtOf(hp);
    return sheet(figure, `${NAMES[i]}, ${hp} left,`, 600, [...ROUND, "above"].map((view) => ({ label: view, view, at: [0, 0.6, 0], span: 1.75 })));
};

/* ---- outlines ----------------------------------------------------------------------------------- */

const TURNS = [["front", 0], ["side", Math.PI / 2], ["back", Math.PI]];

/** A camera at the game's angle, `turn` radians round the figure, showing `halfSize` units round its middle. */
function gameCamera(turn, halfSize) {
    const camera = new THREE.OrthographicCamera(-halfSize, halfSize, halfSize, -halfSize, 0.1, 50);
    const middle = new THREE.Vector3(0, 0.09 + DWARF_HEIGHT / 2, 0);
    const level = Math.cos(GAME_TILT);
    camera.position.set(Math.sin(turn) * level, Math.sin(GAME_TILT), Math.cos(turn) * level).multiplyScalar(10).add(middle);
    camera.lookAt(middle);
    return camera;
}

/** Shows only `root` and the things in it, each mesh in the material `materialFor(mesh)`, on `background`. */
function flatScene(root, materialFor, background) {
    root.traverse((o) => o.isMesh && (o.material = materialFor(o)));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(background);
    // on its own, without its base; the board stands it on top of that
    const holder = new THREE.Group();
    holder.add(root);
    scene.add(holder);
    scene.updateMatrixWorld(true);
    return scene;
}

/**
 * The dwarves as black outlines from the game's angle, `height` pixels tall, from the front, the
 * side and the back. The nine stand in a shuffled order under their numbers, for someone to name
 * them; `key` says who is who. `real` has them at their size, `large` enlarged pixel by pixel.
 */
window.outlines = (height) => {
    const black = new THREE.MeshBasicMaterial({ color: "#000000", side: THREE.DoubleSide, toneMapped: false });
    // one unit straight up shows this much shorter from above
    const perUnit = height / Math.cos(GAME_TILT);
    const cell = Math.ceil(perUnit * 2);
    const finer = 16;
    renderer.toneMapping = THREE.NoToneMapping;

    const drawn = [];
    for (let i = 0; i < 3; i++) {
        const scene = flatScene(dwarf(i).root, () => black, "#ffffff");
        for (const [view, turn] of TURNS) {
            renderer.setSize(cell * finer, cell * finer);
            renderer.render(scene, gameCamera(turn, cell / perUnit / 2));
            drawn.push({ name: NAMES[i], view, picture: shrink(renderer.domElement, cell) });
        }
    }
    // steps of 4 round the nine: the order of a fixed shuffle
    const shuffled = drawn.map((_, k) => drawn[(k * 4 + 2) % 9]);

    const real = Object.assign(document.createElement("canvas"), { width: cell * 9, height: cell });
    const g = real.getContext("2d");
    shuffled.forEach(({ picture }, k) => g.drawImage(picture, k * cell, 0));
    const zoom = 6;
    const title = 30;
    const large = Object.assign(document.createElement("canvas"), { width: cell * 3 * zoom, height: (cell * zoom + title) * 3 });
    const l = large.getContext("2d");
    l.fillStyle = "#fff";
    l.fillRect(0, 0, large.width, large.height);
    l.imageSmoothingEnabled = false;
    l.fillStyle = "#000";
    l.font = "bold 22px sans-serif";
    shuffled.forEach(({ picture }, k) => {
        const [x, y] = [(k % 3) * cell * zoom, Math.floor(k / 3) * (cell * zoom + title)];
        l.drawImage(picture, x, y + title, cell * zoom, cell * zoom);
        l.fillText(String(k + 1), x + 12, y + 24);
    });
    return { real: real.toDataURL("image/png"), large: large.toDataURL("image/png"), key: shuffled.map(({ name, view }, k) => ({ number: k + 1, name, view })) };
};

/** A copy of a square picture, `size` pixels wide, halved step by step so every pixel counts. */
function shrink(source, size) {
    let from = source;
    for (let width = source.width / 2; width >= size; width /= 2) {
        const to = Object.assign(document.createElement("canvas"), { width, height: width });
        to.getContext("2d").drawImage(from, 0, 0, width, width);
        from = to;
    }
    return from;
}

/* ---- measurements ------------------------------------------------------------------------------- */

const [HEAD, BODY, GEAR] = [0, 1, 2];

/** What a vertex that `bone` moves belongs to: the head with all that is on it, what is in the hands, or the body. */
function kindOfBone(bone) {
    for (let b = bone; b?.isBone; b = b.parent) {
        if (b.name === "head") return HEAD;
        if (b.name.startsWith("handslot")) return GEAR;
    }
    return BODY;
}

/** What a whole mesh belongs to: the net, or what the bone it hangs from does. Null when each of its vertices has bones of its own. */
function kindOfMesh(mesh) {
    for (let o = mesh; o; o = o.parent) {
        if (o.name === WORN_NET) return GEAR;
        if (o.isBone) return kindOfBone(o);
    }
    return mesh.isSkinnedMesh ? null : BODY;
}

/** Calls `visit(point, bone)` with each vertex of the skinned meshes under `root`, where it is now, and its strongest bone. */
function eachSkinnedVertex(root, visit) {
    const point = new THREE.Vector3();
    root.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        for (let v = 0; v < mesh.geometry.attributes.position.count; v++) {
            mesh.getVertexPosition(v, point).applyMatrix4(mesh.matrixWorld);
            visit(point, strongestBone(mesh, v));
        }
    });
}

/** The draws and triangles of `figure` by itself, its base and shadow included. */
function cost(figure) {
    studio.add(figure);
    shoot("front", 64, [0, 1, 0], 6);
    studio.remove(figure);
    const skeletons = new Set();
    figure.traverse((o) => o.isSkinnedMesh && skeletons.add(o.skeleton));
    // the studio's background is a colour, which takes no draw
    const { calls, triangles } = renderer.info.render;
    return { triangles, draws: calls, skeletons: skeletons.size };
}

/**
 * How many heads tall dwarf i is, in the pose he was modelled in. The crown of his bare head should
 * stand DWARF_HEIGHT above his soles; under a helmet or a hood nothing shows whether it does, so
 * `top` and `chin` say where the head with all that is on it ends.
 */
function headsTall(i) {
    const { figure, root } = dwarf(i, true);
    const soles = root.getWorldPosition(new THREE.Vector3()).y;
    let [chin, top] = [Infinity, -Infinity];
    eachSkinnedVertex(figure, (point, bone) => {
        if (kindOfBone(bone) !== HEAD) return;
        chin = Math.min(chin, point.y - soles);
        top = Math.max(top, point.y - soles);
    });
    return { heads: DWARF_HEIGHT / (DWARF_HEIGHT - chin), chin, top };
}

/**
 * How wide dwarf i is at the height of his shoulders in his idle stance, as a share of his height:
 * his armour and his upper arms. His elbows do not count: he holds them out nearly as high. It is
 * taken along the line through his shoulder joints, since he stands half turned.
 */
function shoulderShare(i) {
    const { root } = dwarf(i);
    const [left, right] = ["upperarml", "upperarmr"].map((name) => root.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
    const middle = left.clone().add(right).multiplyScalar(0.5);
    const across = left.clone().sub(right).normalize();
    let [least, most] = [Infinity, -Infinity];
    eachSkinnedVertex(root, (point, bone) => {
        if (kindOfBone(bone) === HEAD || /^(lowerarm|wrist|hand)/.test(bone.name) || Math.abs(point.y - middle.y) > 0.07) return;
        const along = point.sub(middle).dot(across);
        least = Math.min(least, along);
        most = Math.max(most, along);
    });
    return (most - least) / DWARF_HEIGHT;
}

/**
 * How much of dwarf i is head and headgear from the game's camera, averaged over his front, side
 * and back: with what he carries, and with that taken away. Each vertex counts to the bone that
 * moves it most.
 */
function headShare(i) {
    const { root } = dwarf(i);
    const colours = [new THREE.Color("#ff0000"), new THREE.Color("#00ff00"), new THREE.Color("#0000ff")];
    const plain = colours.map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }));
    const mixed = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const scene = flatScene(
        root,
        (mesh) => {
            const kind = kindOfMesh(mesh);
            if (kind !== null) return plain[kind];
            const count = mesh.geometry.attributes.position.count;
            const data = new Float32Array(count * 3);
            for (let v = 0; v < count; v++) colours[kindOfBone(strongestBone(mesh, v))].toArray(data, v * 3);
            mesh.geometry = mesh.geometry.clone().setAttribute("color", new THREE.BufferAttribute(data, 3));
            return mixed;
        },
        "#000000",
    );
    const size = 512;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setSize(size, size);
    const gl = renderer.getContext();
    const pixels = new Uint8Array(size * size * 4);
    const shareNow = () => {
        const seen = [0, 0, 0];
        for (const [, turn] of TURNS) {
            renderer.render(scene, gameCamera(turn, 1));
            gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            for (let k = 0; k < pixels.length; k += 4) {
                const [r, g, b] = [pixels[k], pixels[k + 1], pixels[k + 2]];
                const most = Math.max(r, g, b);
                if (most > 100) seen[most === r ? HEAD : most === g ? BODY : GEAR]++;
            }
        }
        return seen[HEAD] / (seen[HEAD] + seen[BODY] + seen[GEAR]);
    };
    const withGear = shareNow();
    root.traverse((o) => o.isMesh && kindOfMesh(o) === GEAR && (o.visible = false));
    return { withGear, withoutGear: shareNow() };
}

const round = (value) => (typeof value === "number" ? +value.toFixed(3) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])));

/** The proportions and the cost of each figure. */
window.measureFigures = () => ({
    dwarves: Object.fromEntries(NAMES.map((name, i) => [name, round({ ...headsTall(i), shoulders: shoulderShare(i), headShare: headShare(i), ...cost(dwarf(i).figure) })])),
    dragon: cost(dragon("idle", 0.5).figure),
});

window.figuresReady = true;
