// Packs the models for the widget: the .glb files that the scripts in this folder make, compressed
// again by what a mesh is (see mesh-coder.js), which takes about a third less room and changes no number of
// them. packed-model.js reads them.

import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Matrix4 } from "three";
import { NumberWriter } from "../number-writer.mjs";
import { ANY, LEFT, MESH_KINDS, NEW, RIGHT, codeMesh, flatten } from "./mesh-coder.js";
import { foldNormals, widen } from "./packed-model.js";

/** How far joints and units may be from what the file says: the file's own numbers are rounded about as much. */
const POSE_SLACK = 1e-4;
/** Seven digits are what the graphics card has. */
const short = (numbers) => numbers.map((x) => Number(x.toPrecision(7)));

const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** An attribute's numbers as they are in the file, `size` for each vertex: what it lacks is 0. */
function numbersOf(primitive, name, Numbers, size) {
    const attribute = primitive.getAttribute(name);
    if (!attribute) return undefined;
    const [array, own] = [attribute.getArray(), attribute.getElementSize()];
    if (!(array instanceof Numbers)) throw new Error(`${name} is not in ${Numbers.name}`);
    if (own === size) return array;
    const out = new Numbers(attribute.getCount() * size);
    for (let v = 0; v < attribute.getCount(); v++) for (let c = 0; c < own; c++) out[v * size + c] = array[v * own + c];
    return out;
}

/** The matrix from a skinned mesh's positions to the units of its bones: the same for each bone, as they stand in the pose it was made in. */
function unitsOf(skin) {
    const inverses = skin.getInverseBindMatrices();
    const all = skin.listJoints().map((bone, k) => new Matrix4().fromArray(bone.getWorldMatrix()).multiply(new Matrix4().fromArray(inverses.getElement(k, []))).elements);
    const size = Math.max(...all[0].map(Math.abs));
    if (all.some((matrix) => matrix.some((x, i) => Math.abs(x - all[0][i]) > POSE_SLACK * size))) throw new Error("the bones do not stand in the pose that their mesh was made in");
    return short(all[0].map((_, i) => all.reduce((sum, matrix) => sum + matrix[i], 0) / all.length));
}

/** What the game takes from a material. It gives the figures colours of their own, by vertex. */
function readMaterial(material) {
    const [colour, glow] = [material.getBaseColorFactor(), material.getEmissiveFactor()];
    if (material.getAlphaMode() !== "OPAQUE" || colour.some((x) => x !== 1) || glow.some(Boolean) || material.getBaseColorTexture()) throw new Error(`the material ${material.getName()} has more than packed-model.js knows`);
    return { name: material.getName(), roughness: material.getRoughnessFactor(), metalness: material.getMetallicFactor(), isTwoSided: material.getDoubleSided() };
}

/** The model in a .glb file, as packed-model.js describes it. */
export async function readGlb(bytes) {
    await MeshoptDecoder.ready;
    const root = (await io.readBinary(new Uint8Array(bytes))).getRoot();
    const [nodes, meshes, materials, skins] = [root.listNodes(), root.listMeshes(), root.listMaterials(), root.listSkins()];
    if (skins.length > 1) throw new Error("a model can have only one skeleton");
    return {
        nodes: nodes.map((node) => {
            const [position, rotation, scale] = [short(node.getTranslation()), short(node.getRotation()), short(node.getScale())];
            return {
                name: node.getName(),
                ...(node.listChildren().length && { children: node.listChildren().map((child) => nodes.indexOf(child)) }),
                ...(position.some(Boolean) && { position }),
                ...(rotation.slice(0, 3).some(Boolean) && { rotation }),
                ...(scale.some((x) => x !== 1) && { scale }),
                ...(node.getMesh() && { mesh: meshes.indexOf(node.getMesh()) }),
                ...(node.getSkin() && { joints: node.getSkin().listJoints().map((bone) => nodes.indexOf(bone)) }),
            };
        }),
        roots: root.listScenes()[0].listChildren().map((node) => nodes.indexOf(node)),
        ...(skins.length && { units: unitsOf(skins[0]) }),
        materials: materials.map(readMaterial),
        meshes: meshes.map((mesh) =>
            mesh.listPrimitives().map((primitive) => ({
                corners: Uint16Array.from(primitive.getIndices()?.getArray() ?? []),
                material: primitive.getMaterial() ? materials.indexOf(primitive.getMaterial()) : -1,
                position: numbersOf(primitive, "POSITION", Int16Array, 4),
                normal: numbersOf(primitive, "NORMAL", Int8Array, 4),
                colour: numbersOf(primitive, "COLOR_0", Uint8Array, 4),
                joints: numbersOf(primitive, "JOINTS_0", Uint8Array, 4),
                weights: numbersOf(primitive, "WEIGHTS_0", Uint8Array, 4),
                uv: numbersOf(primitive, "TEXCOORD_0", Uint16Array, 2),
            })),
        ),
    };
}

/** Flattened normals that fold back into exactly `normal` (see foldNormals): they lie next to where plain rounding puts them. */
function flattenNormals(normal) {
    const out = new Int8Array(normal.length / 2);
    const around = [0, -1, 1, -2, 2].flatMap((u) => [0, -1, 1, -2, 2].map((v) => [u, v]));
    for (let i = 0; i < normal.length; i += 4) {
        const [x, y, z] = normal.subarray(i, i + 3);
        const [u, v] = flatten(x, y, z);
        const exact = around
            .map(([du, dv]) => Int8Array.of(u + du, v + dv))
            .find((flat) => foldNormals(flat).every((value, c) => c === 3 || value === [x, y, z][c]));
        if (!exact) throw new Error(`no flattened normal folds into ${[x, y, z]}`);
        out.set(exact, i / 2);
    }
    return out;
}

/** The fewest bits that the positions can have without changing (see widen), and the numbers with so many. */
function narrow(position) {
    for (let bits = 8; bits <= 15; bits++) {
        const small = position.map((x) => Math.sign(x) * (Math.abs(x) >> (15 - bits)));
        if (small.every((x, i) => widen(x, bits) === position[i])) return { bits, small };
    }
    throw new Error("a position is -32768, which stands for less than -1");
}

/**
 * How the triangles join one another, for codeMesh: `next` as it wants it, and in which order it meets the
 * vertices and the places, by an old vertex for each.
 */
function joinsOf(corners, position) {
    const count = position.length / 4;
    const byPosition = new Map();
    const placeOf = Array.from({ length: count }, (_, v) => {
        const key = position.subarray(v * 4, v * 4 + 3).join();
        if (!byPosition.has(key)) byPosition.set(key, byPosition.size);
        return byPosition.get(key);
    });
    const newPlaces = new Map();
    const newVertices = new Map();
    /** The new number of `old`, or -1 the first time. */
    const numberOf = (numbers, old, vertex, order) => {
        if (numbers.has(old)) return numbers.get(old);
        numbers.set(old, numbers.size);
        order.push(vertex);
        return -1;
    };
    const vertexOrder = [];
    const placeOrder = [];

    const next = (t, open) => {
        const triangle = [...corners.subarray(t * 3, t * 3 + 3)];
        const places = triangle.map((v) => newPlaces.get(placeOf[v]) ?? -1);
        // the newest open edge that one of its sides closes, with that side first
        const edges = places.map((a, k) => (a < 0 || places[(k + 1) % 3] < 0 ? -1 : open.find(a, places[(k + 1) % 3])));
        const edge = Math.max(...edges);
        const first = Math.max(0, edges.indexOf(edge));
        const turned = [0, 1, 2].map((k) => triangle[(first + k) % 3]);
        let third = NEW;
        if (edge >= 0) {
            const [a, b, c] = [0, 1, 2].map((k) => places[(first + k) % 3]);
            // the edge itself is closed by the time the third corner is looked for
            const [left, right] = [open.find(b, -1, edge), open.find(-1, a, edge)];
            if (c >= 0) third = left >= 0 && open.to[left] === c ? LEFT : right >= 0 && open.from[right] === c ? RIGHT : ANY;
        }
        return {
            edge,
            third,
            places: turned.map((v) => numberOf(newPlaces, placeOf[v], v, placeOrder)),
            vertices: turned.map((v) => numberOf(newVertices, v, v, vertexOrder)),
        };
    };
    return { next, vertexOrder, placeOrder };
}

const pick = (numbers, size, order) => numbers && numbers.constructor.from(order.flatMap((v) => [...numbers.subarray(v * size, (v + 1) * size)]));

/** What packing tries for each mesh (see codeMesh). */
const REACHES = [0.2, 0.4, 0.6, 0.8, 0.9, 1];

/** Stops the build when a mesh is not as mesh-coder.js takes it to be: it would come back as another one. */
function checkPart({ position, joints, weights }) {
    // WebGL takes the number after that for the start of another strip
    if (position.length / 4 > 65535) throw new Error("a mesh can have at most 65535 vertices");
    for (let i = 0; i < (weights?.length ?? 0); i += 4) {
        const slots = [i, i + 1, i + 2, i + 3].filter((slot) => weights[slot]);
        if (slots.reduce((sum, slot) => sum + weights[slot], 0) !== 255) throw new Error("the weights of a vertex are not 255 together");
        if (new Set(slots.map((slot) => joints[slot])).size < slots.length) throw new Error("a vertex names a bone twice");
    }
}

/** Writes one part of a mesh and returns what its reader has to know first. */
function packPart(coder, part) {
    checkPart(part);
    const { corners, material } = part;
    const vertices = part.position.length / 4;
    const { bits, small } = narrow(part.position);
    const parts = ["normal", "colour", "weights", "uv"].filter((name) => part[name]);
    const flat = part.normal && flattenNormals(part.normal);

    const about = { triangles: corners.length / 3, vertices, parts };
    const write = (to, reach, painted) => {
        // points and their places keep their order
        const all = Array.from({ length: vertices }, (_, v) => v);
        const { next, vertexOrder, placeOrder } = corners.length ? joinsOf(corners, part.position) : { vertexOrder: all, placeOrder: all };
        // the mesh gets its new order while the triangles are written, before anything asks for the rest
        const mesh = {
            get position() {
                return pick(small, 4, placeOrder).filter((_, i) => i % 4 < 3);
            },
            get normal() {
                return pick(flat, 2, vertexOrder);
            },
            get colour() {
                return pick(part.colour, 4, vertexOrder);
            },
            get joints() {
                return pick(part.joints, 4, vertexOrder);
            },
            get weights() {
                return pick(part.weights, 4, vertexOrder);
            },
            get uv() {
                return pick(part.uv, 2, vertexOrder);
            },
        };
        codeMesh(to, { ...about, reach, painted }, mesh, next);
    };
    const sizeWith = (reach, painted) => {
        const trial = new NumberWriter(MESH_KINDS);
        write(trial, reach, painted);
        return trial.finish().length;
    };
    const smallest = (options, sizeOf) => options.map((option) => [sizeOf(option), option]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
    const painted = smallest([true, false], (x) => sizeWith(1, x));
    const reach = smallest(REACHES, (x) => sizeWith(x, painted));
    write(coder, reach, painted);
    return { about: { ...about, reach, painted }, material, bits };
}

/** Packs a model from readGlb (see splitModel and unpackModel in packed-model.js). */
export function packModel({ meshes, ...about }) {
    const coder = new NumberWriter(MESH_KINDS);
    const packedMeshes = meshes.map((parts) => parts.map((part) => packPart(coder, part)));
    const text = new TextEncoder().encode(JSON.stringify({ ...about, meshes: packedMeshes }));
    const numbers = coder.finish();
    const packed = new Uint8Array(4 + text.length + numbers.length);
    new DataView(packed.buffer).setUint32(0, text.length);
    packed.set(text, 4);
    packed.set(numbers, 4 + text.length);
    return packed;
}
