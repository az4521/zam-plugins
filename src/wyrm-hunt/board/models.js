// Model loading and preparation: glTF parsing, material weathering, dwarf assembly,
// dragon posing and the small mesh helpers (shadows, miniature bases, textures).

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import * as models from "wyrm-assets";
import { rotateWorld, AXIS_Y, AXIS_Z, AXIS_X } from "./geometry.js";

export async function loadModels() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const parse = async (name) => loader.parseAsync(await gunzip(base64Bytes(models[name])), "");
    const [dragon, barbarian, knight, rogue, scenery] = await Promise.all(
        ["dragon", "barbarian", "knight", "rogue", "scenery"].map(parse),
    );
    const pieces = {};
    for (const node of scenery.scene.children) pieces[node.name] = node;
    mossify(scenery.scene);
    simplifyMaterials(scenery.scene);
    weather(scenery.scene);
    return { dragon, barbarian, knight, rogue, pieces };
}

/** The build gzips each model; the browser's own DecompressionStream unpacks it. */
function gunzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
}

function base64Bytes(text) {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
}

/**
 * Breaks up the flat colours of the hexagon pack: noise darkens and lightens every surface
 * in patches, and upward-facing ground gets blotches of dry earth and stone. The noise is
 * baked once into a small tiling texture; computing it per pixel cost several ms a frame
 * on integrated graphics.
 */
function weather(scene) {
    const noise = weatherTexture();
    const done = new Set();
    scene.traverse((o) => {
        if (!o.isMesh || done.has(o.material)) return;
        done.add(o.material);
        o.material.onBeforeCompile = (shader) => {
            shader.uniforms.wTex = { value: noise };
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vWeatherPos;\nvarying vec3 vWeatherNormal;")
                .replace(
                    "#include <worldpos_vertex>",
                    "#include <worldpos_vertex>\nvWeatherPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWeatherNormal = normalize(mat3(modelMatrix) * objectNormal);",
                );
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    "#include <common>",
                    `#include <common>
uniform sampler2D wTex;
varying vec3 vWeatherPos;
varying vec3 vWeatherNormal;`,
                )
                .replace(
                    "#include <map_fragment>",
                    `#include <map_fragment>
// height shifts the lookup, so cliff faces do not repeat the ground above them
vec3 wN = texture2D(wTex, (vWeatherPos.xz + vWeatherPos.y * vec2(0.31, 0.17)) / ${WEATHER_TILE}.0).rgb;
float wGrain = wN.r;
diffuseColor.rgb *= mix(0.72, 1.12, wGrain);
float wUp = smoothstep(0.75, 0.95, vWeatherNormal.y) * step(-0.1, vWeatherPos.y); // the pond surface sits lower and stays clear
float wPatch = smoothstep(0.58, 0.72, wN.g);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.3, 0.22) * mix(0.8, 1.1, wGrain), wUp * wPatch * 0.75);
float wSpeck = step(0.86, wN.b);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.38), wUp * wSpeck * 0.3);`,
                );
        };
    });
}

/**
 * Gives the scenery Lambert materials. The pack's materials are fully rough and not
 * metallic, so they look the same, and the cheaper lighting matters: the valley covers
 * most of the screen.
 */
function simplifyMaterials(scene) {
    const swapped = new Map();
    scene.traverse((o) => {
        if (!o.isMesh) return;
        let lambert = swapped.get(o.material);
        if (!lambert) {
            const m = o.material;
            lambert = new THREE.MeshLambertMaterial({ map: m.map, color: m.color, transparent: m.transparent, opacity: m.opacity, side: m.side, name: m.name });
            swapped.set(m, lambert);
        }
        o.material = lambert;
    });
}

/** World units covered by one repeat of the weathering texture. */
const WEATHER_TILE = 8;

/**
 * Tiling value noise for weather(): red is fine grain, green large patches of earth,
 * blue small specks of stone. Each octave's lattice period divides the texture evenly,
 * so the texture repeats without seams.
 */
function weatherTexture() {
    const size = 256;
    const lattice = (period, seed) => {
        const values = new Float32Array(period * period);
        let s = seed;
        for (let i = 0; i < values.length; i++) {
            s = (s * 16807) % 2147483647;
            values[i] = s / 2147483647;
        }
        return (x, y) => {
            const fx = (x / size) * period;
            const fy = (y / size) * period;
            const ix = Math.floor(fx);
            const iy = Math.floor(fy);
            let tx = fx - ix;
            let ty = fy - iy;
            tx = tx * tx * (3 - 2 * tx);
            ty = ty * ty * (3 - 2 * ty);
            const at = (a, b) => values[(b % period) * period + (a % period)];
            const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
            const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
            return top + (bottom - top) * ty;
        };
    };
    // periods: about 2.2, 0.9 and 9 cycles per world unit, as the per-pixel noise had
    const grain = [lattice(18, 11), lattice(48, 12), lattice(130, 13)];
    const patch = [lattice(7, 21), lattice(19, 22), lattice(52, 23)];
    const speck = lattice(72, 31);
    const fbm = (octaves, x, y) => 0.55 * octaves[0](x, y) + 0.3 * octaves[1](x, y) + 0.15 * octaves[2](x, y);
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            data[i] = fbm(grain, x, y) * 255;
            data[i + 1] = fbm(patch, x, y) * 255;
            data[i + 2] = speck(x, y) * 255;
            data[i + 3] = 255;
        }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

/**
 * Darkens the hexagon pack's bright lime grass towards the mossy green of the original
 * game's board. The pack colours everything from one atlas of colour swatches, so this
 * repaints the two grass swatches in place.
 */
function mossify(scene) {
    let texture = null;
    scene.traverse((o) =>
        o.isMesh && o.material.map ? (texture = o.material.map) : null,
    );
    if (!texture) return;
    const img = texture.image;
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    // swatches are 1/8 of the width and 1/4 of the height: [column, row]
    const grass = [
        [4, 1],
        [0, 2],
    ];
    const sw = img.width / 8;
    const sh = img.height / 4;
    for (const [col, row] of grass) {
        const data = g.getImageData(col * sw, row * sh, sw, sh);
        const px = data.data;
        for (let i = 0; i < px.length; i += 4) {
            const lum = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
            px[i] = lum * 0.56;
            px[i + 1] = lum * 0.7;
            px[i + 2] = lum * 0.4;
        }
        g.putImageData(data, col * sw, row * sh);
    }
    texture.image = canvas;
    texture.needsUpdate = true;
}

/**
 * Builds a dwarf on the Barbarian's skeleton from parts of the three KayKit characters.
 * Skinned parts are bound to the Barbarian's bones; rigid parts hang off the bone they came from.
 */
export function assembleDwarf(m, parts) {
    const root = cloneSkinned(m.barbarian.scene);
    const bones = {};
    root.traverse((o) => {
        if (o.isBone) bones[o.name] = o;
    });
    const strip = [];
    root.traverse((o) => {
        if (o.isMesh) strip.push(o);
    });
    strip.forEach((o) => o.removeFromParent());
    const sources = [m.barbarian, m.knight, m.rogue];
    let skinParent = null;
    m.barbarian.scene.traverse((o) => {
        if (o.isSkinnedMesh && !skinParent) skinParent = o.parent.name;
    });
    for (const name of parts) {
        let src = null;
        for (const s of sources)
            s.scene.traverse((o) =>
                o.name === name && o.isMesh ? (src = o) : null,
            );
        if (!src) throw new Error("missing model part " + name);
        if (src.isSkinnedMesh) {
            const mesh = new THREE.SkinnedMesh(src.geometry, src.material);
            mesh.name = name;
            const skeleton = new THREE.Skeleton(
                src.skeleton.bones.map((b) => bones[b.name]),
                src.skeleton.boneInverses,
            );
            mesh.bind(skeleton, src.bindMatrix);
            let parent = root;
            root.traverse((o) => (o.name === skinParent ? (parent = o) : null));
            parent.add(mesh);
        } else {
            const mesh = src.clone();
            bones[src.parent.name].add(mesh);
        }
    }
    return { root, bones };
}

/** Horns for the Warden's helmet, like the horned helmets of the original game's dwarves. */
export function addHorns(bones) {
    const head = bones.head;
    if (!head) return;
    const mat = new THREE.MeshStandardMaterial({
        color: "#efe3c8",
        roughness: 0.6,
    });
    for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(
            new THREE.ConeGeometry(0.12, 0.62, 10),
            mat,
        );
        horn.position.set(side * 0.62, 0.95, 0);
        horn.rotation.z = -side * 1.05;
        head.add(horn);
    }
}

/**
 * Keeps the tip of a head's beard inside a closed helmet's chin guard. The beard keeps its
 * shape; only its lower front is drawn back a little, the more the lower and further forward
 * it is, so the goatee does not poke through the guard. The head's geometry is copied first,
 * since the other dwarves share it.
 */
export function tuckBeard(head) {
    if (!head) return;
    const geo = head.geometry.clone();
    const pos = geo.attributes.position;
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox;
    const height = max.y - min.y;
    const depth = max.z - min.z;
    const chin = min.y + BEARD_TUCK.below * height;
    const front = min.z + BEARD_TUCK.behind * depth;
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (y >= chin || z <= front) continue;
        const low = (chin - y) / (chin - min.y);
        const forward = (z - front) / (max.z - front);
        const pull = BEARD_TUCK.pull * low * forward;
        pos.setZ(i, z - (z - front) * pull);
        pos.setY(i, y + (chin - y) * pull * 0.5);
    }
    head.geometry = geo;
}
// the beard's part below `below` of the head's height and in front of `behind` of its depth
// is drawn back by up to `pull` of its distance to that line
const BEARD_TUCK = { below: 0.3, behind: 0.6, pull: 0.6 };

/**
 * A rolled-up net slung across the Netter's back, so it is clear who throws the net. It is
 * a rope mesh wound around a darker core, tied at both ends.
 */
export function addNetRoll(bones) {
    const chest = bones.chest;
    if (!chest) return;
    const roll = new THREE.Group();
    roll.name = "net-roll";
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.05, 12), new THREE.MeshStandardMaterial({ color: "#5c4526", roughness: 0.9 }));
    const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 1.15, 16, 1, true),
        new THREE.MeshStandardMaterial({ color: "#d8bd84", map: netTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }),
    );
    roll.add(core, mesh);
    for (const end of [-1, 1]) {
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 6, 16), new THREE.MeshStandardMaterial({ color: "#3e2c17", roughness: 1 }));
        tie.rotation.x = Math.PI / 2;
        tie.position.y = end * 0.42;
        roll.add(tie);
    }
    // across the back, from the left shoulder down to the right hip
    roll.position.set(0, 0.25, -0.55);
    roll.rotation.z = 1.0;
    chest.add(roll);
}

/** A diamond lattice of rope on a transparent ground, for the rolled net. */
function netTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.strokeStyle = "#fff";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(64, 64);
    g.moveTo(64, 0);
    g.lineTo(0, 64);
    g.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 6);
    return tex;
}

/** Every dwarf's parts, by dwarf index (Archer, Warden, Netter). */
export const DWARF_PARTS = [
    [
        "Knight_ArmLeft",
        "Knight_ArmRight",
        "Knight_Body",
        "Knight_LegLeft",
        "Knight_LegRight",
        "Barbarian_Head",
        "2H_Crossbow",
    ],
    [
        "Barbarian_ArmLeft",
        "Barbarian_ArmRight",
        "Barbarian_Body",
        "Barbarian_LegLeft",
        "Barbarian_LegRight",
        "Barbarian_Head",
        "Barbarian_Cape",
        "Knight_Helmet",
        "Barbarian_Round_Shield",
        "1H_Axe",
    ],
    [
        "Barbarian_ArmLeft",
        "Barbarian_ArmRight",
        "Barbarian_Body",
        "Barbarian_LegLeft",
        "Barbarian_LegRight",
        "Barbarian_Head",
        "1H_Axe",
        "1H_Axe_Offhand",
        // the bear-skin hood sets the Netter apart from the bald Archer
        "Barbarian_Hat",
    ],
];

export const DWARF_ATTACK = [
    "2H_Ranged_Shoot",
    "1H_Melee_Attack_Chop",
    "Dualwield_Melee_Attack_Chop",
];

/** The idle stance per dwarf: the Archer holds his crossbow in both hands, like a rifle. */
export const DWARF_IDLE = ["2H_Melee_Idle", "Idle", "Idle"];

/** Only the Warden carries a shield; the others block with their weapon. */
export const DWARF_SHIELD = [false, true, false];

export const DWARF_HEIGHT = 1.0;

/**
 * Poses the dragon like the boxed miniature: wings raised in a V behind its back, neck up
 * and tail curled, so it fits on about one hex. The model faces +Z; its left wing is on +X.
 */
export function poseDragon(root, bones) {
    root.traverse((o) => {
        if (o.isSkinnedMesh) o.skeleton.pose();
    });
    root.updateWorldMatrix(true, true);
    for (const [side, s] of [
        ["L", 1],
        ["R", -1],
    ]) {
        rotateWorld(bones["Arm" + side], AXIS_Z, s * 1.1);
        rotateWorld(bones["Arm" + side], AXIS_Y, s * 0.6);
    }
    for (let k = 1; k <= 7; k++) {
        const tail = bones["Tail00" + k];
        if (tail) rotateWorld(tail, AXIS_Y, 0.4);
    }
    rotateWorld(bones.Spine005, AXIS_X, -0.3);
    rotateWorld(bones.Spine008, AXIS_X, 0.21);
}

export function recolourDragon(root) {
    const colours = {
        DarkGreen: "#a3241a",
        Green: "#5c1711",
        Red: "#3b0d0a",
        Yellow: "#ffc94a",
    };
    root.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        const c = colours[o.material.name];
        if (c) o.material.color.set(c);
        if (o.material.name === "Yellow") {
            o.material.emissive = new THREE.Color("#ff9a1f");
            o.material.emissiveIntensity = 1.4;
        }
        o.material.roughness = 0.55;
    });
}

export const DRAGON_LENGTH = 1.95;
/** How high the dragon's miniature base stands; its feet rest on top of it. */
export const BASE_HEIGHT = 0.09;

/**
 * The game's dragon: recoloured, smooth-shaded, posed like the miniature and scaled to
 * DRAGON_LENGTH, standing on the ground at the origin and facing +Z. `model` is the group
 * to move and turn; `root` is the skinned scene inside it; `bones` maps bone names to bones.
 */
export function buildDragon(m) {
    const root = cloneSkinned(m.dragon.scene);
    const bones = {};
    root.traverse((o) => {
        if (o.isBone) bones[o.name] = o;
    });
    recolourDragon(root);
    // smooth shading: weld the faceted low-poly surface and recompute its normals
    root.traverse((o) => {
        if (!o.isSkinnedMesh) return;
        const geo = o.geometry.clone();
        geo.deleteAttribute("normal");
        o.geometry = mergeVertices(geo, 1e-4);
        o.geometry.computeVertexNormals();
    });
    poseDragon(root, bones);

    // scale so the body is DRAGON_LENGTH long, and stand it on its base; the bones give
    // the posed size (bounding boxes of skinned, quantized meshes do not). Sideways it is
    // centred on its spine: the curled tail would pull a box centre off to one side.
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    for (const bone of Object.values(bones)) box.expandByPoint(bone.getWorldPosition(new THREE.Vector3()));
    const size = box.getSize(new THREE.Vector3());
    const spine = bones.Spine001.getWorldPosition(new THREE.Vector3());
    const model = new THREE.Group();
    model.add(root);
    const k = DRAGON_LENGTH / size.z;
    root.scale.setScalar(k);
    root.position.set(-spine.x * k, -box.min.y * k + BASE_HEIGHT, -((box.min.z + box.max.z) / 2) * k - 0.15);
    return { model, root, bones };
}

/**
 * A copy of a geometry with plain float position, normal and uv attributes. The
 * compressed models store them as quantized integers, which cannot be merged with others.
 */
export function floatGeometry(src) {
    const geo = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) {
        const attr = src.attributes[name];
        if (!attr) continue;
        const out = new Float32Array(attr.count * attr.itemSize);
        for (let i = 0; i < attr.count; i++)
            for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
        geo.setAttribute(name, new THREE.BufferAttribute(out, attr.itemSize));
    }
    const count = src.attributes.position.count;
    geo.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i));
    return geo;
}

/**
 * The world bounds of a group of figures. Skinned meshes count by their bones, because
 * their own bounding boxes ignore the pose (and quantization scales them).
 */
export function boundsOf(group) {
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    group.traverse((o) => {
        if (o.isBone) box.expandByPoint(o.getWorldPosition(p));
        else if ((o.isMesh && !o.isSkinnedMesh) || o.isPoints || o.isLineSegments) box.expandByObject(o);
    });
    return box;
}

/** A soft dark disc that grounds a figure; it stands in for a cast shadow. */
function contactShadow(radius) {
    if (!blobTexture) {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g = c.getContext("2d");
        const grad = g.createRadialGradient(32, 32, 8, 32, 32, 32);
        grad.addColorStop(0, "rgba(0,0,0,0.6)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        blobTexture = new THREE.CanvasTexture(c);
    }
    const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(radius * 2, radius * 2),
        new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.006;
    blob.renderOrder = 1;
    return blob;
}

let blobTexture = null;

/** A round miniature base with a coloured rim. */
export function miniBase(radius, rim) {
    const group = new THREE.Group();
    const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.06, 0.09, 40),
        new THREE.MeshStandardMaterial({
            color: "#26221f",
            roughness: 0.5,
            metalness: 0.2,
        }),
    );
    stone.position.y = 0.045;
    stone.receiveShadow = true;
    group.add(contactShadow(radius * 1.7));
    const band = new THREE.Mesh(
        new THREE.CylinderGeometry(
            radius * 1.065,
            radius * 1.075,
            0.035,
            40,
            1,
            true,
        ),
        new THREE.MeshStandardMaterial({
            color: rim,
            roughness: 0.4,
            emissive: rim,
            emissiveIntensity: 0.25,
        }),
    );
    band.position.y = 0.06;
    group.add(stone, band);
    return group;
}

let puffTexture = null;

/** A soft white disc, tinted per use: a puff of dust. */
export function puffTextureOf() {
    if (puffTexture) return puffTexture;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,0.8)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    puffTexture = new THREE.CanvasTexture(c);
    return puffTexture;
}
