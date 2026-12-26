// The dwarves' models (models/dwarf-*.mjs) on the board: their names, and the
// material all of them share. The colours and soft shadows come with the vertices; the grain of
// steel, leather, mail and cloth are small tiling pictures made here, laid on without texture
// coordinates.

import * as THREE from "three";
import { DWARF_HURT, DWARF_PARS } from "./wounds.js";

/** The names of the dwarves' models, by dwarf index. */
export const DWARF_MODELS = ["dwarfArcher", "dwarfWarden", "dwarfNetter"];

/** How high the crown of a dwarf's bare head is in his model's units; helmets, crests and horns rise above it. */
export const CROWN = 1.65;

/**
 * What a dwarf can be made of. The vertices carry the place in this list. `repeat` is how often the
 * detail picture repeats along one unit of the model's height on the board, `bump` how far its light
 * and dark stand apart as relief, `shade` how strongly it darkens and lightens the colour, and
 * `rough` and `metal` how it reflects.
 */
export const DETAILS = {
    skin: { repeat: 5, bump: 0.3, shade: 0.25, rough: 0.62, metal: 0 },
    steel: { repeat: 3.6, bump: 0.25, shade: 0.55, rough: 0.48, metal: 0.65 },
    leather: { repeat: 4.5, bump: 0.4, shade: 0.5, rough: 0.68, metal: 0 },
    mail: { repeat: 8, bump: 0.7, shade: 0.8, rough: 0.5, metal: 0.55 },
    cloth: { repeat: 11, bump: 0.2, shade: 0.4, rough: 0.95, metal: 0 },
    hair: { repeat: 7, bump: 0.7, shade: 0.75, rough: 0.8, metal: 0 },
    wood: { repeat: 3, bump: 0.6, shade: 0.6, rough: 0.75, metal: 0 },
};

/* ---- the detail pictures ------------------------------------------------------------------------- */

const SIZE = 256;

/** Smooth noise that repeats after `across` bumps sideways and `down` bumps downwards; x and y run from 0 to 1. */
function tilingNoise(across, down, seed) {
    const values = new Float32Array(across * down);
    let s = seed * 7919 + 1;
    for (let i = 0; i < values.length; i++) values[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    const ease = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
        const [fx, fy] = [x * across, y * down];
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
        const [tx, ty] = [ease(fx - ix), ease(fy - iy)];
        const at = (a, b) => values[(b % down) * across + (a % across)];
        const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
        const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
        return top + (bottom - top) * ty;
    };
}

const wave = (x) => 0.5 + 0.5 * Math.sin(x * Math.PI * 2);

/** How high each material stands at (x, y), both from 0 to 1, from 0 to 1: high is light, low is dark. */
const HEIGHTS = {
    skin() {
        const [large, fine] = [tilingNoise(6, 6, 1), tilingNoise(31, 31, 2)];
        return (x, y) => 0.35 + 0.35 * large(x, y) + 0.3 * fine(x, y);
    },
    steel() {
        // hammered and spotted, with bright scratches at every angle
        const [dents, spots, fine] = [tilingNoise(7, 7, 3), tilingNoise(23, 23, 4), tilingNoise(90, 90, 5)];
        const scratches = new Float32Array(SIZE * SIZE);
        const random = tilingNoise(199, 5, 6);
        for (let k = 0; k < 90; k++) {
            const [x, y, turn, long, deep] = [0, 1, 2, 3, 4].map((n) => random(k / 199, n / 5));
            const [dx, dy] = [Math.cos(turn * 7), Math.sin(turn * 7)];
            for (let s = 0; s < 14 + 60 * long * long; s += 0.5) {
                // a round brush in half steps, or the line shows as a row of dots
                const [px, py] = [x * SIZE + dx * s, y * SIZE + dy * s];
                for (let j = -1; j <= 2; j++)
                    for (let i = -1; i <= 2; i++) {
                        const [u, v] = [Math.floor(px) + i, Math.floor(py) + j];
                        const at = ((v + SIZE * 2) % SIZE) * SIZE + ((u + SIZE * 2) % SIZE);
                        scratches[at] = Math.max(scratches[at], (0.06 + 0.18 * deep) * Math.min(1, Math.max(0, 1.5 - Math.hypot(px - u, py - v))));
                    }
            }
        }
        return (x, y) => 0.2 + 0.35 * dents(x, y) + 0.2 * spots(x, y) + 0.12 * fine(x, y) - 0.9 * Math.max(0, spots(x, y) - 0.8) + scratches[y * SIZE * SIZE + x * SIZE];
    },
    leather() {
        // pebbled, rubbed in patches, with a few cracks
        const [grain, fine, worn, cracks] = [tilingNoise(26, 26, 7), tilingNoise(61, 61, 8), tilingNoise(6, 6, 9), tilingNoise(8, 8, 17)];
        return (x, y) => 0.2 + 0.25 * grain(x, y) + 0.12 * fine(x, y) + 0.45 * worn(x, y) - 7 * Math.max(0, 0.03 - Math.abs(cracks(x, y) - 0.5)) * worn(y, x);
    },
    mail() {
        // rows of rings half a ring apart; each ring lies over the next row at its lower edge and
        // under the last at its upper one, so it shows as a loop that hangs through its neighbours
        const RINGS = 6;
        const ROWS = 12;
        const [wear] = [tilingNoise(7, 7, 18)];
        return (x, y) => {
            let height = 0.12;
            const first = Math.floor(y * ROWS);
            for (let row = first - 1; row <= first + 2; row++) {
                const u = x * RINGS + (((row % 2) + 2) % 2) * 0.5;
                const [a, b] = [(u - Math.floor(u) - 0.5) / RINGS, y - (row + 0.5) / ROWS];
                const round = Math.max(0, 1 - ((Math.hypot(a, b * 1.15) * RINGS - 0.46) / 0.13) ** 2);
                height = Math.max(height, Math.sqrt(round) * (0.72 - b * RINGS * 0.55));
            }
            return height * (0.75 + 0.4 * wear(x, y));
        };
    },
    cloth() {
        const THREADS = 20;
        const [slub, worn] = [tilingNoise(9, 33, 10), tilingNoise(5, 5, 11)];
        return (x, y) => {
            const over = (Math.floor(x * THREADS) + Math.floor(y * THREADS)) % 2;
            const thread = over ? wave(x * THREADS - 0.25) : wave(y * THREADS - 0.25);
            return 0.1 + 0.3 * thread + 0.25 * slub(x, y) + 0.4 * worn(x, y);
        };
    },
    hair() {
        const [strands, fine, clumps] = [tilingNoise(22, 2, 12), tilingNoise(58, 3, 13), tilingNoise(6, 2, 14)];
        return (x, y) => 0.45 * strands(x, y) + 0.3 * fine(x, y) + 0.3 * clumps(x, y);
    },
    wood() {
        const [grain, fine] = [tilingNoise(14, 2, 15), tilingNoise(48, 4, 16)];
        return (x, y) => 0.15 + 0.5 * grain(x, y) + 0.35 * fine(x, y);
    },
};

let details = null;

/** The detail pictures as one layered texture, a layer per entry of DETAILS, made the first time a dwarf needs them. */
function detailTexture() {
    if (details) return details;
    const names = Object.keys(DETAILS);
    const data = new Uint8Array(SIZE * SIZE * names.length);
    names.forEach((name, layer) => {
        const height = HEIGHTS[name]();
        for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) data[(layer * SIZE + j) * SIZE + i] = 255 * Math.min(1, Math.max(0, height(i / SIZE, j / SIZE)));
    });
    details = new THREE.DataArrayTexture(data, SIZE, SIZE, names.length);
    details.format = THREE.RedFormat;
    details.wrapS = details.wrapT = THREE.RepeatWrapping;
    details.magFilter = THREE.LinearFilter;
    details.minFilter = THREE.LinearMipmapLinearFilter;
    details.generateMipmaps = true;
    details.anisotropy = 2;
    details.needsUpdate = true;
    return details;
}

/* ---- the material -------------------------------------------------------------------------------- */

/** How many kinds of DETAILS there are. After them come the plain ones. */
const KINDS = Object.keys(DETAILS).length;
/**
 * How rough each plain kind is: the bowstring, the bolt on it and the net on the Netter's back, once they are
 * joined to a dwarf (see crew.js). They have no grain, and nothing marks them when he is hurt.
 */
const PLAIN = [0.8, 0.75, 1];

/** The alpha of the vertices of something plain and this rough. */
export function plainKind(roughness) {
    const kind = PLAIN.indexOf(roughness);
    if (kind < 0) throw new Error(`nothing plain on a dwarf is ${roughness} rough: add it to PLAIN`);
    return (KINDS + kind) / 15;
}

const perDetail = (key) => `float[](${[...Object.values(DETAILS).map((d) => d[key]), ...PLAIN.map((rough) => (key === "rough" ? rough : 0))].map((x) => x.toFixed(3)).join(", ")})`;

/** How many bones each dwarf has to himself in the mesh that draws them all (see crew.js): those of his body, and those of what he carries. */
export const CREW_BONES = 32;

/** The dwarves' material. `hurt.value` says how battered he looks (see wounds.js) and `who.value` which dwarf he is. */
class DwarfMaterial extends THREE.MeshStandardMaterial {
    constructor() {
        super({ vertexColors: true, side: THREE.DoubleSide });
        this.name = "Dwarf";
        this.hurt = { value: 0 };
        this.who = { value: 0 };
    }

    customProgramCacheKey() {
        return "dwarf";
    }

    /** Whether parts of the Warden can be torn off, or the shader is spared the question (see DWARF_HURT). */
    set isTattered(isTattered) {
        if (isTattered) delete this.defines.WHOLE;
        else this.defines.WHOLE = "";
    }

    onBeforeCompile(shader) {
        shader.uniforms.detailTex = { value: detailTexture() };
        Object.assign(shader.uniforms, this.hurts ? { hurts: this.hurts, opacities: this.opacities } : { hurt: this.hurt, who: this.who });
        shader.vertexShader = shader.vertexShader
            .replace(
                "#include <skinnormal_vertex>",
                // a part that he carries can be flattened (the net under a dead Netter): its normals follow the other way round
                `#ifdef CREW
if (mod(skinIndex.x, ${CREW_BONES.toFixed(1)}) >= float(WORN_BONES)) {
	mat3 part = mat3(skinWeight.x * boneMatX + skinWeight.y * boneMatY);
	objectNormal = part * (objectNormal / max(vec3(dot(part[0], part[0]), dot(part[1], part[1]), dot(part[2], part[2])), vec3(1e-9)));
} else {
#include <skinnormal_vertex>
}
#else
#include <skinnormal_vertex>
#endif`,
            )
            .replace("#include <common>", "#include <common>\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\nvarying float vWorn;\n#ifdef CREW\nvarying float vWho;\n#endif")
            .replace(
                "#include <begin_vertex>",
                // the pose he was modelled in, in the size he has on the board, so the grain stays
                // put when he moves and is as fine on his weapons as on him
                `#include <begin_vertex>
vDetailPos = position * length(modelMatrix[0].xyz);
vDetailNormal = normal;
#ifdef CREW
vWho = floor(skinIndex.x / ${CREW_BONES.toFixed(1)});
vWorn = skinIndex.x - vWho * ${CREW_BONES.toFixed(1)} < float(WORN_BONES) ? 1.0 : 0.0;
#elif defined(USE_SKINNING)
vWorn = 1.0;
#else
vWorn = 0.0;
#endif`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
precision mediump sampler2DArray;
uniform sampler2DArray detailTex;
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
${["repeat", "bump", "shade", "rough", "metal"].map((key) => `const float DETAIL_${key.toUpperCase()}[${KINDS + PLAIN.length}] = ${perDetail(key)};`).join("\n")}
${DWARF_PARS}`,
            )
            .replace(
                "#include <color_fragment>",
                // the colours are stored as square roots (but for the plain kinds), and the alpha is the material's place in DETAILS
                `int dKind = int(vColor.a * 15.0 + 0.5);
bool dPlain = dKind >= ${KINDS};
vec3 dAt = vDetailPos * DETAIL_REPEAT[dKind];
vec3 dAxis = pow(abs(vDetailNormal), vec3(4.0));
dAxis /= dAxis.x + dAxis.y + dAxis.z;
float dLayer = float(dKind);
float dHeight = dot(dAxis, vec3(texture(detailTex, vec3(dAt.zy, dLayer)).r, texture(detailTex, vec3(dAt.xz, dLayer)).r, texture(detailTex, vec3(dAt.xy, dLayer)).r));
if (dPlain) dHeight = 0.5;
diffuseColor.rgb *= vColor.rgb * (dPlain ? vec3(1.0) : vColor.rgb) * max(0.0, 1.0 + (dHeight - 0.5) * 2.0 * DETAIL_SHADE[dKind]);
#ifdef CREW
float who = floor(vWho + 0.5);
float hurt = hurts[int(who)];
diffuseColor.a = opacities[int(who)];
#endif
${DWARF_HURT}`,
            )
            .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(clamp(DETAIL_ROUGH[dKind] + (0.5 - dHeight) * 0.2, 0.05, 1.0), 0.45, dBlood);")
            .replace("#include <metalnessmap_fragment>", "float metalnessFactor = DETAIL_METAL[dKind] * (1.0 - dBlood);")
            .replace(
                "#include <normal_fragment_maps>",
                // the relief: the surface tilts by how fast the height changes across the screen (as three.js's bump maps)
                `vec3 dRight = dFdx(-vViewPosition);
vec3 dUp = dFdy(-vViewPosition);
vec3 dAcross = cross(dUp, normal);
vec3 dAlong = cross(normal, dRight);
float dSize = dot(dRight, dAcross) * faceDirection;
vec3 dTilt = sign(dSize) * (DETAIL_BUMP[dKind] * 0.012 * (dFdx(dHeight) * dAcross + dFdy(dHeight) * dAlong) - 0.03 * (dFdx(dDent) * dAcross + dFdy(dDent) * dAlong));
// never by more than a half: in a fold seen nearly edge on, the rates are only noise
dTilt *= min(1.0, 0.5 * abs(dSize) / max(length(dTilt), 1e-12));
normal = normalize(abs(dSize) * normal - dTilt);`,
            );
    }
}

let materials = null;

/** Gives a loaded dwarf the materials that all dwarves share: one for skins and one for weapons, since three.js looks a shared one's shader up again at every change between the two. */
export function dressDwarf(root) {
    materials ||= { skin: new DwarfMaterial(), weapons: new DwarfMaterial() };
    root.traverse((o) => o.isMesh && (o.material = o.isSkinnedMesh ? materials.skin : materials.weapons));
}

/**
 * The materials for a mesh that draws `count` dwarves, each with `worn` bones of his own: how battered they are and how much of
 * them shows are in the `hurts.value` and `opacities.value` that the two share. `whole` is for as long as nobody `isTorn`.
 */
export function crewMaterials(count, worn) {
    const hurts = { value: Array(count).fill(0) };
    const opacities = { value: Array(count).fill(1) };
    const [whole, tattered] = [false, true].map((isTattered) => {
        const material = Object.assign(new DwarfMaterial(), { hurts, opacities, isTattered });
        Object.assign(material.defines, { CREW: count, WORN_BONES: worn });
        return material;
    });
    return { whole, tattered };
}

/** Gives dwarf `i`, dressed already, materials that no other dwarf shares, so that he can look hurt by himself. Returns their `hurt` (see DwarfMaterial). */
export function dressToBeHurt(root, i) {
    const own = { skin: new DwarfMaterial(), weapons: new DwarfMaterial() };
    own.skin.who.value = i;
    Object.assign(own.weapons, { hurt: own.skin.hurt, who: own.skin.who });
    root.traverse((o) => o.material instanceof DwarfMaterial && (o.material = o.isSkinnedMesh ? own.skin : own.weapons));
    return own.skin.hurt;
}
