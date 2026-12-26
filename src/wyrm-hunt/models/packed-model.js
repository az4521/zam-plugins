// Reads the models as the widget carries them (pack-model.mjs writes them). A model is a plain object:
//   nodes      its parts and bones: { name, children, position, rotation, scale, mesh, joints }. `mesh` is a place in
//              meshes, and `joints` are the nodes that move that mesh
//   roots      the nodes that nothing holds
//   meshes     each a list of { corners, position, normal, colour, joints, weights, uv, material }, one per material.
//              Positions, normals and colours are whole numbers that stand for -1 to 1 or 0 to 1
//   materials  { name, roughness, metalness, isTwoSided }
//   units      the matrix that turns a skinned mesh's positions into the units of its bones
// board/model-scene.js makes three.js objects of it.

import { NumberReader } from "../number-coder.js";
import { MESH_KINDS, codeMesh } from "./mesh-coder.js";

/** The bits of a position's number without its sign, in the model. */
const FULL_BITS = 15;

/** A whole number of `bits` bits as one of FULL_BITS that stands for the same share of the whole. */
export function widen(x, bits) {
    const size = Math.abs(x);
    const wide = (size << (FULL_BITS - bits)) | (size >> (2 * bits - FULL_BITS));
    return x < 0 ? -wide : wide;
}

/** Folds flattened normals (see mesh-coder.js) back: three numbers from -127 to 127 each, and a fourth that says nothing. */
export function foldNormals(flat) {
    const out = new Int8Array(flat.length * 2);
    for (let i = 0, to = 0; i < flat.length; i += 2, to += 4) {
        let x = flat[i];
        let y = flat[i + 1];
        const z = 127 - Math.abs(x) - Math.abs(y);
        const over = Math.min(0, z);
        x += x < 0 ? -over : over;
        y += y < 0 ? -over : over;
        const scale = 127 / Math.sqrt(x * x + y * y + z * z);
        // halves are rounded away from 0
        out[to] = Math.trunc(x * scale + (x < 0 ? -0.5 : 0.5));
        out[to + 1] = Math.trunc(y * scale + (y < 0 ? -0.5 : 0.5));
        out[to + 2] = Math.trunc(z * scale + (z < 0 ? -0.5 : 0.5));
    }
    return out;
}

/** The mesh that codeMesh read, by vertex. Graphics cards like four numbers better than three, so positions have a fourth that says nothing, too. */
function readPart(coder, { about, material, bits }) {
    const { corners, place, position, normal, ...rest } = codeMesh(coder, about);
    const byVertex = new Int16Array(place.length * 4);
    for (let i = 0; i < position.length; i++) position[i] = widen(position[i], bits);
    for (let v = 0; v < place.length; v++) {
        const from = place[v] * 3;
        byVertex[v * 4] = position[from];
        byVertex[v * 4 + 1] = position[from + 1];
        byVertex[v * 4 + 2] = position[from + 2];
    }
    return { ...rest, corners, material, position: byVertex, ...(normal && { normal: foldNormals(normal) }) };
}

/** The model of which `about` says what it is made of and `numbers` holds the meshes. */
export function readModel({ meshes, ...about }, numbers) {
    const coder = new NumberReader(numbers, MESH_KINDS);
    return { ...about, meshes: meshes.map((parts) => parts.map((part) => readPart(coder, part))) };
}

/** A packed model's two parts: the text of its `about`, after its length in four bytes, and its numbers. */
export function splitModel(packed) {
    const textEnd = 4 + new DataView(packed.buffer, packed.byteOffset).getUint32(0);
    return { text: packed.subarray(4, textEnd), numbers: packed.subarray(textEnd) };
}

/** The model that packModel packed. */
export function unpackModel(packed) {
    const { text, numbers } = splitModel(packed);
    return readModel(JSON.parse(new TextDecoder().decode(text)), numbers);
}
