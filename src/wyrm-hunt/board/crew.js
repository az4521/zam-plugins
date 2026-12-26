// Draws all dwarves in one draw. A dwarf's model is a body and, on his bones, whatever he carries: weapons, a
// string and its bolt, a net. Each of those as a mesh of its own cost as much script in every frame as a whole
// body, and each body sent its bones to the graphics card by itself.

import * as THREE from "three";
import { CREW_BONES, crewMaterials, plainKind } from "./dwarf-model.js";
import { isTorn } from "./wounds.js";

/**
 * Hides a figure's bones from three.js's search for things to draw, which would otherwise visit each of them
 * in every frame. They still move whatever skin they carry, but nothing that hangs on them is drawn.
 */
export function hideBones(root) {
    root.traverse((o) => {
        if (o.isBone && !o.parent.isBone) o.visible = false;
    });
}

/** The meshes that the dwarf `root` is made of: his body, and the parts he carries. */
function meshesOf(root) {
    const body = root.getObjectByProperty("isSkinnedMesh", true);
    const parts = [];
    root.traverse((o) => o.isMesh && o !== body && parts.push(o));
    return { body, parts };
}

const SIZE = new THREE.Vector3();
const sizeOf = (mesh) => SIZE.setFromMatrixScale(mesh.matrixWorld).x;
const scaled = (size) => new THREE.Matrix4().makeScale(size, size, size);

/**
 * The joined shape of the dressed dwarves `roots`. It is as large as they are on the board, because the grain
 * of their materials goes by that. Each has CREW_BONES bones to himself: first those of his body, then one for each
 * part, or two for a part that has a morph (see movesOf).
 */
export class CrewShape {
    constructor(roots) {
        const joined = { position: [], normal: [], color: [], skinIndex: [], skinWeight: [] };
        const index = [];
        let first = 0;
        /** For each dwarf the parts in their order: how much larger they are here than in their own frame, and what their morphs do. */
        this.parts = roots.map((root, i) => {
            root.updateWorldMatrix(true, true);
            const { body, parts } = meshesOf(root);
            this.worn = body.skeleton.bones.length;
            const add = (mesh, size, skinIndex, skinWeight) => {
                const { attributes, index: triangles } = mesh.geometry;
                const { count } = attributes.position;
                const [position, normal] = [new Float32Array(count * 3), new Float32Array(count * 3)];
                for (let v = 0; v < count; v++)
                    for (let c = 0; c < 3; c++) {
                        position[v * 3 + c] = size * attributes.position.getComponent(v, c);
                        normal[v * 3 + c] = attributes.normal.getComponent(v, c);
                    }
                for (const [name, values] of Object.entries({ position, normal, color: coloursOf(mesh, count), skinIndex, skinWeight })) joined[name].push(values);
                for (let k = 0; k < (triangles ? triangles.count : count); k++) index.push(first + (triangles ? triangles.getX(k) : k));
                first += count;
            };
            const { skinIndex, skinWeight } = body.geometry.attributes;
            add(body, sizeOf(body), skinIndex.array.map((bone) => i * CREW_BONES + bone), skinWeight.array);

            let bone = i * CREW_BONES + this.worn;
            return parts.map((part) => {
                const size = sizeOf(part);
                const { count } = part.geometry.attributes.position;
                const targets = part.geometry.morphAttributes.position;
                const { moves, shares } = targets ? movesOf(targets, size) : { moves: null };
                add(
                    part,
                    size,
                    Uint16Array.from({ length: count * 4 }, (_, n) => (n % 4 === 1 && moves ? bone + 1 : bone)),
                    Float32Array.from({ length: count * 4 }, (_, n) => (n % 4 === 0 ? 1 - (shares?.[n >> 2] ?? 0) : n % 4 === 1 ? (shares?.[n >> 2] ?? 0) : 0)),
                );
                bone += moves ? 2 : 1;
                if (bone > (i + 1) * CREW_BONES) throw new Error("a dwarf carries too much: raise CREW_BONES");
                return { size, moves };
            });
        });
        this.geometry = new THREE.BufferGeometry();
        for (const [name, lists] of Object.entries(joined)) this.geometry.setAttribute(name, new THREE.BufferAttribute(joinLists(lists), name === "position" || name === "normal" ? 3 : 4));
        this.geometry.setIndex(index);
    }
}

/** Joins typed arrays of one kind. */
function joinLists(lists) {
    const out = new lists[0].constructor(lists.reduce((sum, list) => sum + list.length, 0));
    let at = 0;
    for (const list of lists) {
        out.set(list, at);
        at += list.length;
    }
    return out;
}

/**
 * Says with two bones what the morph `targets` of a part do. Each target moves all its points the same way, some
 * farther than others, and all targets share who goes how far. So a second bone goes the whole way (`moves`, one
 * for each target, `size` times as far as in the part), and `shares` says how much each point goes along with it.
 */
function movesOf(targets, size) {
    const [first] = targets;
    const far = (v) => Math.hypot(first.getX(v), first.getY(v), first.getZ(v));
    let farthest = 0;
    for (let v = 1; v < first.count; v++) if (far(v) > far(farthest)) farthest = v;
    return {
        moves: targets.map((target) => new THREE.Vector3().fromBufferAttribute(target, farthest).multiplyScalar(size)),
        shares: Array.from({ length: first.count }, (_, v) => far(v) / far(farthest)),
    };
}

/** The colours of a mesh as the dwarves' material reads them. What has a material of another kind keeps its look: one of the plain kinds. */
function coloursOf({ geometry, material }, count) {
    const { color } = geometry.attributes;
    const tint = "hurt" in material ? [1, 1, 1, 1] : [material.color.r, material.color.g, material.color.b, plainKind(material.roughness)];
    const out = new Float32Array(count * 4);
    for (let v = 0; v < count; v++) for (let c = 0; c < 4; c++) out[v * 4 + c] = tint[c] * (color && c < color.itemSize ? color.getComponent(v, c) : 1);
    return out;
}

/**
 * One mesh for the dwarves of a CrewShape. `seat(i)` says in every frame who shows in the place of dwarf i, or null
 * for nobody: { root, figure, hurt, opacity }, on the board as buildDwarfFigure makes them. Whoever takes a seat is no longer drawn by
 * himself. His own meshes stay where they are: the board, its clips and its tools move them, hide them and ask
 * them where they are, and this one follows. With `isSeeThrough` the dwarves can have an opacity.
 */
export class Crew extends THREE.SkinnedMesh {
    constructor(shape, seat, isSeeThrough = false) {
        const { whole, tattered } = crewMaterials(shape.parts.length, shape.worn);
        super(shape.geometry, isSeeThrough ? tattered : whole);
        // see-through dwarves are few and seldom there: one shader does for all of them
        this.materials = { whole: this.material, tattered };
        this.material.transparent = isSeeThrough;
        this.bind(new CrewSkeleton(shape, seat, this), new THREE.Matrix4());
        // its bones place it in the world
        this.matrixAutoUpdate = false;
        // somebody nearly always shows; and three.js would work out where the shape ends from every vertex
        this.frustumCulled = false;
        this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5);
    }
}

const PLACE = new THREE.Matrix4();

class CrewSkeleton extends THREE.Skeleton {
    constructor(shape, seat, mesh) {
        const count = shape.parts.length * CREW_BONES;
        // whose bones they are changes: update() goes by the seats
        super(Array(count).fill(null), Array.from({ length: count }, () => new THREE.Matrix4()));
        this.boneMatrices.fill(0);
        Object.assign(this, { shape, seat, mesh, seated: shape.parts.map(() => null) });
    }

    /** Called by three.js before each picture. */
    update() {
        const { whole, tattered } = this.mesh.materials;
        const { hurts, opacities } = whole;
        let isMoved = false;
        let isAnyone = false;
        let isTattered = false;
        for (let i = 0; i < this.seated.length; i++) {
            const who = this.seat(i);
            const isNew = who !== this.seated[i];
            this.seated[i] = who;
            if (who) {
                isAnyone = true;
                hurts.value[i] = who.hurt.value;
                isTattered ||= isTorn(i, who.hurt.value);
                opacities.value[i] = who.opacity;
                if (!isNew && who.figure.resting) continue;
                this.place(i, who);
            } else if (isNew) this.boneMatrices.fill(0, 16 * i * CREW_BONES, 16 * (i + 1) * CREW_BONES);
            else continue;
            isMoved = true;
        }
        whole.visible = tattered.visible = isAnyone;
        this.mesh.material = isTattered ? tattered : whole;
        if (isMoved && this.boneTexture) this.boneTexture.needsUpdate = true;
    }

    /** Puts the bones of dwarf `i` where those of `who` are. */
    place(i, who) {
        who.joints ||= takeSeat(who.root, this.shape.parts[i]);
        const to = this.boneMatrices;
        let o = 16 * i * CREW_BONES;
        for (const { bone, inverse, moves } of who.joints) {
            PLACE.multiplyMatrices(bone.matrixWorld, inverse).toArray(to, o);
            if (!bone.visible && !bone.isBone) to.fill(0, o, o + 16);
            if (moves) {
                to.copyWithin(o + 16, o, o + 16);
                for (let m = 0; m < moves.length; m++) {
                    const share = bone.morphTargetInfluences[m];
                    const { x, y, z } = moves[m];
                    for (let c = 0; c < 3; c++) to[o + 28 + c] += share * (to[o + c] * x + to[o + 4 + c] * y + to[o + 8 + c] * z);
                }
                o += 16;
            }
            o += 16;
        }
    }
}

/** Stops the meshes of the dwarf `root` from being drawn, and returns the bones and parts that move his place in the joined shape. */
function takeSeat(root, shapes) {
    const { body, parts } = meshesOf(root);
    const { bones, boneInverses } = body.skeleton;
    return [
        ...bones.map((bone, b) => ({ bone, inverse: boneInverses[b].clone().multiply(body.bindMatrix).multiply(scaled(1 / sizeOf(body))) })),
        ...parts.map((bone, p) => ({ bone, inverse: scaled(1 / shapes[p].size), moves: shapes[p].moves })),
    ];
}

/** Leaves the meshes of the dwarf `root` out of the picture, and three.js without the need to make shaders for them. A Crew draws him. */
export function undraw(root) {
    const { body, parts } = meshesOf(root);
    for (const mesh of [body, ...parts]) mesh.material = null;
    body.visible = false;
    hideBones(root);
}
