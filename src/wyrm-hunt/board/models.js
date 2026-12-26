// Model loading and preparation: the dwarves' figures,
// dragon posing and the small mesh helpers (nets, textures).

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { dwarfClips, loadModel } from "wyrm-assets";
import recorded from "../anim/clips.json";
import { withGrip } from "../anim/grip.js";
import { readClip } from "../anim/recording.js";
import { CROWN, DWARF_MODELS, dressDwarf, dressToBeHurt } from "./dwarf-model.js";
import { modelScene } from "./model-scene.js";
import { rotateWorld, smooth, AXIS_Y, AXIS_Z, AXIS_X } from "./geometry.js";
import { NET_SWINGS, NET_TOP, netSwing } from "./sway.js";
import { dragonWoundShader, noWounds } from "./wounds.js";

/**
 * Loads every model: the dragon, the dwarves by dwarf index, the clips all three of them play, and
 * the valley. `onModel(loaded, total)` is called after each one.
 */
export async function loadModels(onModel) {
    const names = ["dragon", "valley", ...DWARF_MODELS];
    let loaded = 0;
    const load = async (name) => {
        const model = modelScene(await loadModel(name));
        loaded++;
        onModel?.(loaded, names.length);
        return [name, model];
    };
    const { dragon, valley, ...dwarves } = Object.fromEntries(await Promise.all(names.map(load)));
    // the build keeps the clips apart from the model they came in, because they take less room that way
    const clips = Object.entries(await dwarfClips()).map(([name, recording]) => readClip(name, recording));
    for (const clip of clips) if (recorded.grip[clip.name]) withGrip(clip, recorded.grip[clip.name]);
    return { dragon, dwarves: DWARF_MODELS.map((name) => prepareDwarf(dwarves[name])), clips, valley };
}

/** Makes a dwarf's loaded model ready to be copied: the shared materials, his skin in his own units, and a bone that moves him as a whole. */
function prepareDwarf(root) {
    dressDwarf(root);
    unpackSkin(root);
    // the clips lift and turn him by the bone under his hips, which his model leaves out
    const ground = new THREE.Bone();
    ground.name = "root";
    ground.add(root.getObjectByName("hips"));
    return root.add(ground);
}

/**
 * Gives a dwarf's skin the units he is modelled in, in place of the compressed model's own ones:
 * the ragdoll and the reload read from it where his body and his bones are.
 */
function unpackSkin(root) {
    // the bones stand in the pose he is modelled in
    root.updateMatrixWorld(true);
    const skin = root.getObjectByProperty("isSkinnedMesh", true);
    const skeleton = new THREE.Skeleton(skin.skeleton.bones);
    const units = skeleton.boneInverses[0].clone().invert().multiply(skin.skeleton.boneInverses[0]).multiply(skin.bindMatrix);
    const { skinIndex, skinWeight } = skin.geometry.attributes;
    skin.geometry = floatGeometry(skin.geometry).applyMatrix4(units);
    skin.geometry.setAttribute("skinIndex", plainAttribute(skinIndex, Uint16Array));
    skin.geometry.setAttribute("skinWeight", plainAttribute(skinWeight, Float32Array));
    skin.bind(skeleton, new THREE.Matrix4());
}

/**
 * Builds dwarf `i` for the board and for the card pictures: a copy of his model, the net on the
 * Netter's back, the string of the Archer's crossbow, scaled to DWARF_HEIGHT. His soles are at
 * the origin of `root` and he faces +Z.
 */
export function buildDwarf(m, i) {
    const root = cloneSkinned(m.dwarves[i]);
    const bones = {};
    root.traverse((o) => {
        if (o.isBone) bones[o.name] = o;
    });
    if (i === 2) addWornNet(bones);
    if (i === 0) addBowstring(root.getObjectByName("2H_Crossbow"));
    root.scale.setScalar(DWARF_HEIGHT / CROWN);
    return { root, bones };
}

/** Dwarf `i` as the board shows him, standing on his miniature base, which `bases` draws. `hurt.value` says how battered he looks (see hurtOf in wounds.js). */
export function buildDwarfFigure(m, i, colour, bases) {
    const { root, bones } = buildDwarf(m, i);
    const hurt = dressToBeHurt(root, i);
    // a tip forward or back (rotation.x) is about the dwarf's own sideways axis
    root.rotation.order = "YXZ";
    root.position.y = 0.09;
    const figure = new THREE.Group();
    const base = bases.stand(0.4, colour);
    figure.add(base);
    figure.add(root);
    return { figure, root, bones, base, hurt };
}

/** The names of the crossbow's string and of the bolt that lies on it, which the Archer's clips move (see anim/reload.js). */
export const BOWSTRING = "bowstring";
export const LOADED_BOLT = "loaded-bolt";
/**
 * The string in the crossbow's own frame (it points along +Z, its deck faces +Y): where it is
 * tied to the tips of the bow, where its middle crosses the deck, and how far back the catch
 * holds it when it is drawn. They are STRING in models/dwarf-archer.mjs, in the units of the
 * finished model.
 */
export const STRING_TIP = new THREE.Vector3(0.743, 0.236, 0.229);
export const STRING_MIDDLE = new THREE.Vector3(0, 0.289, 0.229);
export const STRING_DRAW = 0.44;

/** A string for the crossbow, whose model has none, and a bolt on its deck. The string's one morph target draws it (0 at rest, 1 on the catch). */
function addBowstring(crossbow) {
    const thickness = 0.012;
    const positions = [];
    const drawn = [];
    const index = [];
    for (const side of [-1, 1]) {
        const first = positions.length / 3;
        for (const [end, back] of [
            [STRING_TIP.clone().setX(side * STRING_TIP.x), 0],
            [STRING_MIDDLE, -STRING_DRAW],
        ])
            for (const [y, z] of [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ]) {
                positions.push(end.x, end.y + y * thickness, end.z + z * thickness);
                drawn.push(0, 0, back);
            }
        for (let k = 0; k < 4; k++) {
            const [a, b] = [first + k, first + ((k + 1) % 4)];
            index.push(a, b, b + 4, a, b + 4, a + 4);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(drawn, 3)];
    geometry.morphTargetsRelative = true;
    const string = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#a08e6c", roughness: 0.8, side: THREE.DoubleSide }));
    string.name = BOWSTRING;
    string.morphTargetInfluences[0] = 1;

    const bolt = boltMesh();
    const holder = new THREE.Group();
    holder.name = LOADED_BOLT;
    holder.add(bolt);
    // a unit of the crossbow's is a third of a metre, so the bolt is as long here as in flight.
    // It lies on the deck with its end against the drawn string
    holder.scale.setScalar(3);
    holder.position.set(0, STRING_MIDDLE.y + 0.006, STRING_MIDDLE.z - STRING_DRAW + thickness + (BOLT_LENGTH / 2) * 3);
    crossbow.add(string, holder);
}

export const BOLT_LENGTH = 0.36;
let boltParts = null;

/** A crossbow bolt with its head and feathers, lying along its holder's forward axis. */
export function boltMesh() {
    boltParts ||= { geometry: boltGeometry(), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }) };
    return new THREE.Mesh(boltParts.geometry, boltParts.material);
}

function boltGeometry() {
    const HEAD = 0.075;
    const FEATHERS = 0.11;
    const end = -BOLT_LENGTH / 2;
    const coloured = (geometry, colour) => {
        const { r, g, b } = new THREE.Color(colour);
        geometry.deleteAttribute("uv");
        return geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count }, () => [r, g, b]).flat(), 3));
    };
    const shaft = new THREE.CylinderGeometry(0.012, 0.012, BOLT_LENGTH - HEAD, 6).rotateX(Math.PI / 2).translate(0, 0, -HEAD / 2);
    const head = new THREE.ConeGeometry(0.022, HEAD, 4).rotateX(Math.PI / 2).translate(0, 0, BOLT_LENGTH / 2 - HEAD / 2);
    // the third feather is left out: it would lie in the groove
    const feathers = [-1, 1].map((side) => {
        const feather = new THREE.PlaneGeometry(0.024, FEATHERS);
        // narrow in front
        feather.attributes.position.setX(1, -0.006);
        return feather.rotateX(Math.PI / 2).translate(0.024, 0, end + FEATHERS / 2 + 0.015).rotateZ(Math.PI / 2 - side * 1.15);
    });
    return mergeGeometries([coloured(shaft, "#6f5a42"), coloured(head, "#9a9ca0"), ...feathers.map((feather) => coloured(feather, "#857865"))]);
}

/** The name of the net on the Netter's back, which the board hides while the net lies on the dragon. */
export const WORN_NET = "worn-net";

/**
 * The Netter's throwing net, worn like a cloak so it is clear who throws it: it spreads behind him
 * from his shoulders down to stone weights at his knees, in larger meshes than the net that lands
 * on the dragon (see buildNet), which still show at the board's distance. One mesh, in units of the
 * chest bone. His elbows swing back to z -0.37 between the heights -0.35 and 0.2 when he walks, runs
 * and throws, out to 0.65 on each side, so there it hangs behind that. Its morph targets swing it (see
 * sway.js).
 */
function addWornNet(bones) {
    const ROWS = 5; // rows of half meshes from the shoulders down to the hem
    const MESHES = 5; // meshes across
    const ROPE = 0.014;
    const random = seededRandom(11);

    // a knot `across` (-1 his right .. 1 his left) and `down` (0 the shoulders .. 1 the hem), round his back
    const knotAt = (across, down) => {
        // it is wider than he is, so that its open meshes show from the front too. Gathered behind his
        // neck, it falls straight back clear of his elbows, and its sides come round him only below them
        const fold = 0.05 * down * Math.cos(across * 10 + 0.6);
        const wide = 0.2 + 0.75 * down ** 0.75 + fold;
        const deep = 0.325 + 0.24 * down ** 0.3 + fold;
        const forward = 0.4 * smooth(Math.max(0, (down - 0.7) / 0.3));
        const y = 0.225 - 0.85 * down + 0.13 * down ** 2 * across ** 4;
        const loose = () => (random() - 0.5) * 0.035 * smooth(Math.min(1, down * 2));
        return new THREE.Vector3(Math.sign(across) * Math.abs(across) ** 0.8 * wide + loose(), y + loose(), forward * Math.abs(across) ** 3 - deep);
    };
    // odd rows sit half a mesh over, and reach the edges with a knot more
    const rows = Array.from({ length: ROWS + 1 }, (_, row) => {
        const count = MESHES + 1 - (row % 2);
        return Array.from({ length: count }, (_, k) => knotAt(((k + (row % 2) * 0.5) / MESHES) * 2 - 1, row / ROWS));
    });

    // no rope of it is tight
    const sagging = (a, b) => a.clone().lerp(b, 0.5).add(new THREE.Vector3((random() - 0.5) * 0.02, -0.022, 0));

    const net = netGeometry();
    for (let row = 0; row < ROWS; row++) {
        const shift = row % 2 ? 0 : -1;
        rows[row].forEach((knot, k) => {
            for (const next of [rows[row + 1][k + shift], rows[row + 1][k + shift + 1]]) if (next) net.rope([knot, sagging(knot, next), next], ROPE);
        });
    }
    // the edges: a cord along the shoulders, down both sides and round the hem
    const sides = [0, -1].map((at) => rows.filter((_, row) => row % 2 === 0 || row === ROWS).map((knots) => knots.at(at)));
    // between two knots a cord also draws in, towards his back but not towards his elbows
    const slack = (knots) => knots.flatMap((knot, k) => (k ? [sagging(knots[k - 1], knot).multiply(new THREE.Vector3(0.95, 1, 1)), knot] : [knot]));
    for (const knots of [rows[0], rows[ROWS], ...sides]) net.rope(slack(knots), ROPE * 1.15);
    // a rope over each shoulder and under his beard holds it
    for (const side of [-1, 1]) {
        const corner = rows[0].at(side < 0 ? 0 : -1);
        net.rope([corner, ...[[0.25, 0.3, 0], [0.24, 0.225, 0.15], [0.19, 0.075, 0.262], [0.09, -0.02, 0.25]].map(([x, y, z]) => new THREE.Vector3(side * x, y, z))], ROPE * 1.15);
    }
    rows[ROWS].forEach((knot) => net.stone(knot, 0.055 + 0.015 * random()));

    const geometry = net.build();
    const swings = Object.values(NET_SWINGS).map(() => new Float32Array(net.middles.length * 3));
    // a rope goes along in one piece all round, or it would get thin
    net.middles.forEach(({ y, z }, v) => {
        // the ropes over his shoulders stay where they are
        const loose = netSwing(Math.max(0, NET_TOP.y - y) * smooth(-z / 0.12));
        swings[NET_SWINGS.aside][v * 3] = loose;
        swings[NET_SWINGS.back][v * 3 + 2] = -loose;
        swings[NET_SWINGS.up][v * 3 + 1] = loose;
    });
    geometry.morphAttributes.position = swings.map((ways) => new THREE.BufferAttribute(ways, 3));
    geometry.morphTargetsRelative = true;
    const worn = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    worn.name = WORN_NET;
    bones.chest.add(worn);
}

/** Tarred and muddy, darker than the ropes of the net in the air. */
const WORN_ROPE = new THREE.Color("#64533b");
/** Its weights. */
const STONE = new THREE.Color("#4f4c47");

/** Collects ropes and stones, each in a colour of its own, for one geometry. `middles` has the middle of the rope or the stone at each vertex. */
function netGeometry() {
    const [positions, normals, colours, index, middles] = [[], [], [], [], []];
    const random = seededRandom(5);
    const up = new THREE.Vector3(0, 1, 0);
    const vertex = (middle, p, n, { r, g, b }) => {
        middles.push(middle);
        positions.push(p.x, p.y, p.z);
        normals.push(n.x, n.y, n.z);
        colours.push(r, g, b);
    };
    return {
        middles,
        /** A twisted rope with three sides through `points`, thicker and darker at its ends, where it is knotted. */
        rope(points, radius) {
            const sides = 3;
            const tone = 0.75 + 0.5 * random();
            const first = positions.length / 3;
            const last = points.length - 1;
            points.forEach((p, i) => {
                const ahead = points[Math.min(last, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
                const turn = new THREE.Quaternion().setFromUnitVectors(up, ahead);
                const isKnot = i === 0 || i === last;
                const colour = WORN_ROPE.clone().multiplyScalar(isKnot ? 0.5 * tone : tone);
                for (let k = 0; k < sides; k++) {
                    const angle = ((k + i * 0.5) / sides) * Math.PI * 2;
                    const n = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).applyQuaternion(turn);
                    vertex(p, p.clone().addScaledVector(n, isKnot ? radius * 1.5 : radius), n, colour);
                }
            });
            for (let i = 0; i < last; i++)
                for (let k = 0; k < sides; k++) {
                    const [a, b] = [first + i * sides + k, first + i * sides + ((k + 1) % sides)];
                    index.push(a, b, a + sides, b, b + sides, a + sides);
                }
            const end = first + last * sides;
            index.push(first, first + 2, first + 1, end, end + 1, end + 2);
        },
        /** A rough stone about `radius` large at `centre`. */
        stone(centre, radius) {
            const colour = STONE.clone().multiplyScalar(0.8 + 0.4 * random());
            const { position, normal } = new THREE.IcosahedronGeometry(radius).attributes;
            const squash = new THREE.Vector3(1, 0.8 + 0.4 * random(), 0.75 + 0.2 * random());
            for (let i = 0; i < position.count; i++) {
                index.push(positions.length / 3);
                vertex(centre, new THREE.Vector3().fromBufferAttribute(position, i).multiply(squash).add(centre), new THREE.Vector3().fromBufferAttribute(normal, i), colour);
            }
        },
        build() {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
            geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
            geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
            return geometry.setIndex(index);
        },
    };
}

/** The idle stance per dwarf: the Archer holds his crossbow in both hands, like a rifle. */
export const DWARF_IDLE = ["2H_Melee_Idle", "Idle", "Idle"];

/** Only the Warden carries a shield; the others block with their weapon. */
export const DWARF_SHIELD = [false, true, false];

/** How high the crown of a dwarf's bare head is on the board; helmets, crests and horns rise above it. */
export const DWARF_HEIGHT = 1.0;

/**
 * Poses the dragon like the boxed miniature: wings raised in a V behind its back, neck up
 * and tail curled, so it fits on about one hex. The model faces +Z; its left wing is on +X.
 */
export function poseDragon(root, bones) {
    root.updateWorldMatrix(true, true);
    for (const [side, s] of [
        ["L", 1],
        ["R", -1],
    ]) {
        // off the ground the hand folds back along the wing's edge (the rig plants it)
        rotateWorld(bones["Claw" + side], AXIS_X, 0.35);
        rotateWorld(bones["Claw" + side], AXIS_Y, s * 1.0);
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

/** How many scales wide the tiling picture of the hide is, and how often it repeats along half the model's length. */
const HIDE_SCALES = 9;
const HIDE_REPEATS = 9;
/** How high the scales stand out, in the board's units. */
const HIDE_RELIEF = 0.004;

/**
 * Covers the dragon's hide in scales: a tiling picture, projected along the three axes of the
 * bind pose so the model needs no texture coordinates and the scales stay put when it moves.
 * The alpha of the vertex colours says how strongly the scales show (see models/sculpt.mjs).
 * The same picture, many times larger, spreads old grime over the hide; the scales stand out in
 * relief where they are large enough on the screen, and only their worn tops have a dull shine.
 * `wounds` are painted over it, where `units` turns a point of the model into the units it is sculpted in (see wounds.js).
 */
function scaleHide(shader, wounds, units) {
    hideTexture ||= scalesTexture();
    shader.uniforms.hideTex = { value: hideTexture };
    shader.uniforms.wounds = wounds;
    shader.uniforms.woundUnits = { value: units };
    shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 woundUnits;\nvarying vec3 vHidePos;\nvarying vec3 vHideNormal;\nvarying vec3 vWoundPos;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHidePos = position;\nvHideNormal = normal;\nvWoundPos = (woundUnits * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", dragonWoundShader.pars)
        .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
float hScaly = vColor.a;
vec3 hAt = vHidePos * ${HIDE_REPEATS}.0;
vec3 hAxis = pow(abs(vHideNormal), vec3(4.0));
hAxis /= hAxis.x + hAxis.y + hAxis.z;
float hScale = dot(hAxis, vec3(texture2D(hideTex, hAt.zy).r, texture2D(hideTex, hAt.xz).r, texture2D(hideTex, hAt.xy).r));
float hGrime = smoothstep(0.35, 0.75, texture2D(hideTex, hAt.zy * 0.07 + hAt.x * 0.05).r);
diffuseColor.rgb *= mix(1.0, mix(0.5, 1.4, hScale), vColor.a);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(0.8, 0.68, 0.55), 0.25 * (1.0 - hGrime));
${dragonWoundShader.paint}`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(1.0, roughnessFactor, mix(1.0, hScale, hScaly) * hGrime);")
        // the hide shines less than horn, or its red turns to salmon in the light; the thin skin of the
        // wings (alpha 0.18) hardly shines, or it turns grey where the sky grazes it
        .replace(
            "#include <lights_physical_fragment>",
            `#include <lights_physical_fragment>
float hShine = mix(1.0, mix(0.25, 0.5, smoothstep(0.2, 0.3, hScaly)), smoothstep(0.1, 0.15, hScaly));
material.specularColor *= hShine;
material.specularColorBlended *= hShine;
material.specularF90 *= hShine;`,
        )
        .replace(
            "#include <normal_fragment_maps>",
            `#include <normal_fragment_maps>
vec3 hRight = dFdx(vViewPosition);
vec3 hUp = dFdy(vViewPosition);
vec3 hAcross = cross(hUp, normal);
vec3 hAlong = cross(normal, hRight);
float hSize = dot(hRight, hAcross);
vec3 hSlope = sign(hSize) * (dFdx(hScale) * hAcross + dFdy(hScale) * hAlong);
float hClear = (1.0 - smoothstep(0.03, 0.06, length(fwidth(hAt)))) * smoothstep(0.4, 0.8, hScaly);
normal = normalize(max(abs(hSize), 1e-12) * normal + ${HIDE_RELIEF} * hClear * hSlope);`,
        )
        // on the board the figures have a strong light of their own (see lightFigures in light.js). On the dragon it is
        // evened out: red has no room to get brighter, so its lit side would turn to salmon. That leaves its colours
        // alone, so the scales stay as clear, and the light of sun and fire, which adds to it as on the others
        .replace(
            "#include <opaque_fragment>",
            `#ifdef USE_ENVMAP
vec3 hOwn = reflectedLight.indirectDiffuse;
float hLight = max(hOwn.r, max(hOwn.g, hOwn.b)) / max(1e-3, envMapIntensity * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
outgoingLight += (hOwn + reflectedLight.indirectSpecular) * (2.3 / (1.0 + 1.9 * hLight) - 1.0);
#endif
#include <opaque_fragment>`,
        );
}

let hideTexture = null;

/** A tiling picture of pebbly scales: bright bumps of uneven brightness with dark grooves between them. */
function scalesTexture() {
    const size = 256;
    // where the middle of each scale lies in its place, and its tone. Worked out once each, and in plain steps
    // below: this holds up the start of the board
    const chance = (n) =>
        Float64Array.from({ length: HIDE_SCALES ** 2 }, (_, place) => {
            const v = Math.sin((place % HIDE_SCALES) * 127.1 + Math.floor(place / HIDE_SCALES) * 311.7 + n * 74.7) * 43758.5453;
            return v - Math.floor(v);
        });
    const [across, down, tones] = [chance(1), chance(2), chance(3)];
    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
            const x = (i / size) * HIDE_SCALES;
            const y = (j / size) * HIDE_SCALES;
            // the nearest scale and the next one: they meet where both are equally far
            let near = 9;
            let next = 9;
            let tone = 0;
            for (let b = Math.floor(y) - 1; b <= Math.floor(y) + 1; b++)
                for (let a = Math.floor(x) - 1; a <= Math.floor(x) + 1; a++) {
                    const place = ((b + HIDE_SCALES) % HIDE_SCALES) * HIDE_SCALES + ((a + HIDE_SCALES) % HIDE_SCALES);
                    const dx = x - a - 0.5 - 0.7 * (across[place] - 0.5);
                    const dy = y - b - 0.5 - 0.7 * (down[place] - 0.5);
                    const d = dx * dx + dy * dy;
                    if (d < near) {
                        next = near;
                        near = d;
                        tone = tones[place];
                    } else if (d < next) next = d;
                }
            near = Math.sqrt(near);
            const bump = THREE.MathUtils.smoothstep(Math.sqrt(next) - near, 0, 0.35);
            const at = (j * size + i) * 4;
            data[at] = data[at + 1] = data[at + 2] = 255 * bump * (0.5 + 0.3 * tone + 0.2 * (1 - near));
            data[at + 3] = 255;
        }
    const texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 2;
    texture.needsUpdate = true;
    return texture;
}

/** How brightly the dragon's eyes glow while it lives: a little, so their colours still show. */
export const EYE_GLOW = 0.3;

/** Gives the dragon materials of its own: its scaly hide, and eyes that glow. Returns the wounds that its hide shows. */
function dressDragon(root) {
    const wounds = noWounds();
    // the bones still stand in the pose it is sculpted in: from the compressed model's units to those
    root.updateMatrixWorld(true);
    const { skeleton, bindMatrix } = root.getObjectByProperty("isSkinnedMesh", true);
    const units = root.matrixWorld.clone().invert().multiply(skeleton.bones[0].matrixWorld).multiply(skeleton.boneInverses[0]).multiply(bindMatrix);
    root.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        if (o.material.name === "Eyes") {
            o.material.emissive.set("#ff9a1f");
            o.material.emissiveIntensity = EYE_GLOW;
        } else o.material.onBeforeCompile = (shader) => scaleHide(shader, wounds, units);
    });
    return wounds;
}

export const DRAGON_LENGTH = 1.95;
/** How high the dragon's miniature base stands; its feet rest on top of it. */
export const BASE_HEIGHT = 0.09;

// The tips of the upper and lower jaw, in the space of the bones that carry them (Head001 and
// Jaw002). The bones end well behind the snout, so these come from the sculpt (models/sculpt.mjs).
const UPPER_JAW_TIP = new THREE.Vector3(0, 18.83, 5.58);
const LOWER_JAW_TIP = new THREE.Vector3(0, 14.26, 0.49);

const LOWER = new THREE.Vector3();

/** The tip of the dragon's upper jaw, in world space. */
export const snoutTip = (bones, out = new THREE.Vector3()) => bones.Head001.localToWorld(out.copy(UPPER_JAW_TIP));

/** Where fire leaves the dragon: between the tips of its jaws, in world space, as the jaws are posed now. */
export function mouthTip(bones, out = new THREE.Vector3()) {
    snoutTip(bones, out);
    return out.add(bones.Jaw002.localToWorld(LOWER.copy(LOWER_JAW_TIP))).multiplyScalar(0.5);
}

/**
 * The game's dragon: with its hide and eyes, posed like the miniature and scaled to
 * DRAGON_LENGTH, standing on the ground at the origin and facing +Z. `model` is the group
 * to move and turn; `root` is the skinned scene inside it; `bones` maps bone names to bones;
 * `wounds.value` has the number of wounds it shows on its armour, wings, throat and legs.
 */
export function buildDragon(m) {
    const root = cloneSkinned(m.dragon);
    const bones = {};
    root.traverse((o) => {
        if (o.isBone) bones[o.name] = o;
    });
    const wounds = dressDragon(root);
    // both meshes, the hide and the eyes, move with one skeleton
    const [hide, eyes] = root.getObjectsByProperty("isSkinnedMesh", true);
    eyes.bind(hide.skeleton, hide.bindMatrix);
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
    return { model, root, bones, wounds };
}

/** A copy of a geometry's attribute with numbers of its own, in an array of the kind `Numbers`. */
function plainAttribute({ count, itemSize, normalized, array, data, offset = 0 }, Numbers) {
    const step = data ? data.stride : itemSize;
    const out = new Numbers(count * itemSize);
    // read here and not with getComponent(), which asks for the kind of the numbers at each of them
    const whole = normalized ? THREE.MathUtils.normalize(1, array) : 1;
    const least = normalized ? -1 : -Infinity;
    for (let i = 0; i < count; i++) for (let c = 0; c < itemSize; c++) out[i * itemSize + c] = Math.max(least, array[offset + i * step + c] / whole);
    return new THREE.BufferAttribute(out, itemSize);
}

/**
 * A copy of a geometry with plain float position, normal, uv and color attributes. The
 * compressed models store them as quantized integers, which cannot be merged with others.
 */
export function floatGeometry(src) {
    const geo = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv", "color"]) {
        if (src.attributes[name]) geo.setAttribute(name, plainAttribute(src.attributes[name], Float32Array));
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

/**
 * A thrown rope net, draped over a figure: a dome of diamond meshes over the body that
 * spreads into a skirt on the ground, held down by stone weights round its rim. Units are
 * the dragon's (about 1.7 long and 1.9 high to its wing tips when crouched); the group's
 * origin is on the ground.
 */
export function buildNet() {
    const RINGS = 8; // knot rings from the crown out to the rim
    const KNOTS = 18; // knots per ring
    const CROWN = 0.1; // radius of the innermost ring
    const RIM = 1.3; // radius where the net meets the ground
    const HEIGHT = 1.45; // height of the crown above the ground, over the head and folded wings
    const ROPE = 0.011;

    // where a knot lies: on a dome over the body, longer from head to tail, with a little give
    const random = seededRandom(7);
    const knotAt = (ring, k) => {
        const r = CROWN + ((RIM - CROWN) * ring) / RINGS;
        const angle = ((k + (ring % 2) * 0.5) / KNOTS) * Math.PI * 2;
        const t = r / RIM;
        // the net hugs the back, then falls off the flanks to the ground
        const sag = 0.9 + 0.1 * Math.sin(angle * 3 + 0.7);
        const y = 0.02 + HEIGHT * Math.pow(Math.cos((t * Math.PI) / 2), 0.9) * sag;
        const jitter = () => (random() - 0.5) * 0.05;
        return new THREE.Vector3(Math.cos(angle) * r * 0.85 + jitter(), y + jitter() * 0.5, Math.sin(angle) * r * 1.1 + jitter());
    };
    const knots = [];
    for (let ring = 0; ring <= RINGS; ring++) {
        knots.push([]);
        for (let k = 0; k < KNOTS; k++) knots[ring].push(knotAt(ring, k));
    }

    // diamond meshes: each knot ties to the two nearest knots of the next ring
    const ropes = [];
    for (let ring = 0; ring < RINGS; ring++) {
        for (let k = 0; k < KNOTS; k++) {
            const shift = ring % 2; // odd rings sit half a mesh round
            ropes.push([knots[ring][k], knots[ring + 1][(k - 1 + shift + KNOTS) % KNOTS]]);
            ropes.push([knots[ring][k], knots[ring + 1][(k + shift) % KNOTS]]);
        }
    }
    // the crown: the inner knots tied round in a ring
    for (let k = 0; k < KNOTS; k++) ropes.push([knots[0][k], knots[0][(k + 1) % KNOTS]]);

    // each rope sags a little between its knots: drawn as two pieces meeting below the middle
    const pieces = [];
    for (const [a, b] of ropes) {
        const mid = a.clone().lerp(b, 0.5);
        mid.y -= a.distanceTo(b) * 0.08;
        pieces.push([a, mid], [mid, b]);
    }

    const rope = new THREE.MeshStandardMaterial({ color: "#c2a46c", roughness: 1 });
    const net = new THREE.Group();
    net.add(instancedRopes(pieces, ROPE, rope));
    net.add(instancedBalls(knots.flat(), ROPE * 1.7, rope));
    // the weights on the ground round the rim
    const stone = new THREE.MeshStandardMaterial({ color: "#5d5850", roughness: 0.9 });
    const rim = knots[RINGS].filter((_, k) => k % 2 === 0).map((p) => new THREE.Vector3(p.x, 0.035, p.z));
    net.add(instancedBalls(rim, 0.045, stone));
    return net;
}

/** One cylinder per [from, to] pair, as a single instanced mesh. */
function instancedRopes(pieces, radius, material) {
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, 1, 5, 1, true), material, pieces.length);
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    pieces.forEach(([a, b], i) => {
        const dir = b.clone().sub(a);
        q.setFromUnitVectors(up, dir.clone().normalize());
        s.set(1, dir.length(), 1);
        m.compose(a.clone().lerp(b, 0.5), q, s);
        mesh.setMatrixAt(i, m);
    });
    mesh.computeBoundingSphere();
    return mesh;
}

/** One small sphere per point, as a single instanced mesh. */
function instancedBalls(points, radius, material) {
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(radius, 1), material, points.length);
    const m = new THREE.Matrix4();
    points.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    mesh.computeBoundingSphere();
    return mesh;
}

/** A small repeatable random generator, so the net looks the same every time. */
function seededRandom(seed) {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
    };
}
