// Where two figures touch: their surfaces as they are posed at a moment, and how far one is from the
// other or in it. For the tools that fit blows and guards to the figures' bodies (look.mjs contacts and
// run.mjs record); the game itself measures nothing.
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { strongestBone } from "../board/geometry.js";

const UP = new THREE.Vector3(0, 1, 0);

/**
 * The triangles of `meshes` as they are posed now, in the world, as a geometry with a tree to search
 * it by. Their bones must be in place (updateMatrixWorld). With `ofBone`, only those triangles whose
 * first corner moves mostly with a bone of such a name.
 */
export function surface(meshes, ofBone = null) {
    const points = [];
    const p = new THREE.Vector3();
    for (const mesh of meshes) {
        const { index, attributes } = mesh.geometry;
        const count = index ? index.count : attributes.position.count;
        const at = (k) => (index ? index.getX(k) : k);
        for (let k = 0; k < count; k += 3) {
            if (ofBone && !ofBone.test(strongestBone(mesh, at(k)).name)) continue;
            for (let c = 0; c < 3; c++) points.push(...mesh.getVertexPosition(at(k + c), p).applyMatrix4(mesh.matrixWorld).toArray());
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.boundsTree = new MeshBVH(geometry);
    return geometry;
}

/** The meshes under `root` that `keep` says yes to. */
export function meshesIn(root, keep = () => true) {
    const found = [];
    root.traverse((o) => o.isMesh && keep(o) && found.push(o));
    return found;
}

/** Whether a mesh hangs from one of a dwarf's hands. */
export function isHeld(mesh) {
    for (let o = mesh; o; o = o.parent) if (/^handslot/.test(o.name)) return true;
    return false;
}

const HERE = new THREE.Vector3();

/** The least distance between `a` and `b` moved `by` so much, 0 when they cross and at most `most`. */
export function gapBetween(a, b, by = HERE, most = Infinity) {
    const moved = new THREE.Matrix4().setPosition(by);
    if (a.boundsTree.intersectsGeometry(b, moved)) return 0;
    return a.boundsTree.closestPointToGeometry(b, moved, {}, {}, 0, most)?.distance ?? most;
}

/** How far `a` would have to be drawn back along `back` until it no longer crosses `b` moved `by` so much, at most `most`. */
export function retreat(a, b, back, by = HERE, most = 1) {
    const STEP = 0.005;
    const moved = new THREE.Matrix4();
    for (let far = 0; far < most; far += STEP) {
        // b moved forward by as much is the same, and needs no new tree
        moved.setPosition(by.x - back.x * far, by.y - back.y * far, by.z - back.z * far);
        if (!a.boundsTree.intersectsGeometry(b, moved)) return far;
    }
    return most;
}

const RAYS = [new THREE.Vector3(0.21, 0.93, 0.31), new THREE.Vector3(-0.83, 0.17, 0.53), new THREE.Vector3(0.37, -0.41, -0.83)].map((v) => v.normalize());

/** How deep the deepest corner of `a` lies inside the closed surface `b`. */
export function depthIn(a, b) {
    const corner = new THREE.Vector3();
    const ray = new THREE.Ray();
    const near = {};
    let deepest = 0;
    const { position } = a.attributes;
    b.computeBoundingBox();
    for (let k = 0; k < position.count; k++) {
        corner.fromBufferAttribute(position, k);
        if (!b.boundingBox.containsPoint(corner)) continue;
        const inside = RAYS.filter((way) => {
            const hit = b.boundsTree.raycastFirst(ray.set(corner, way), THREE.DoubleSide);
            return hit && hit.face.normal.dot(way) > 0;
        }).length;
        if (inside === RAYS.length) deepest = Math.max(deepest, b.boundsTree.closestPointToPoint(corner, near).distance);
    }
    return deepest;
}

/** `gap` between two surfaces, how `deep` one stands in the other, and how far the first has to go `back` to come free of it: straight back, or up as well, as a blow comes down. */
export function measure(a, b, back) {
    const gap = gapBetween(a, b);
    if (gap) return { gap, deep: 0, back: 0 };
    return { gap, deep: Math.max(depthIn(a, b), depthIn(b, a)), back: Math.min(retreat(a, b, back), retreat(a, b, back.clone().add(UP).normalize())) };
}

/**
 * How far `a` travels along `way` until it touches `b`, or null if it does not within `most`. `sink`
 * says how much lower it is after so far.
 */
export function travelTo(a, b, way, most, sink = () => 0) {
    const STEP = 0.01;
    const moved = new THREE.Matrix4();
    for (let far = 0; far <= most; far += STEP) {
        // b moved the other way is the same, and needs no new tree
        moved.makeTranslation(-way.x * far, sink(far) - way.y * far, -way.z * far);
        if (a.boundsTree.intersectsGeometry(b, moved)) return far;
    }
    return null;
}
