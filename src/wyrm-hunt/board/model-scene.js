// Makes three.js objects of a model (see models/packed-model.js): its parts and bones as a tree, as its .glb file has them.

import * as THREE from "three";

/** Four numbers for each vertex, of which the first `size` say something. */
const fourfold = (numbers, size) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(numbers, 4), size, 0, true);

function geometryOf({ corners, position, normal, colour, joints, weights, uv }) {
    const geometry = new THREE.BufferGeometry();
    if (corners.length) geometry.setIndex(new THREE.BufferAttribute(corners, 1));
    geometry.setAttribute("position", fourfold(position, 3));
    if (normal) geometry.setAttribute("normal", fourfold(normal, 3));
    if (colour) geometry.setAttribute("color", new THREE.BufferAttribute(colour, 4, true));
    if (uv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2, true));
    if (joints) {
        geometry.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));
        geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4, true));
    }
    return geometry;
}

/** The model's tree, in a group. */
export function modelScene({ nodes, roots, meshes, materials, units }) {
    const madeOf = materials.map(
        ({ name, roughness, metalness, isTwoSided }) =>
            new THREE.MeshStandardMaterial({ name, roughness, metalness, vertexColors: true, side: isTwoSided ? THREE.DoubleSide : THREE.FrontSide }),
    );
    // for what the board gives a material of its own, like the valley
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true });
    // a mesh may stand in several places
    const shapes = meshes.map((parts) => parts.map((part) => ({ geometry: geometryOf(part), material: madeOf[part.material] ?? plain })));
    const bones = new Set(nodes.flatMap(({ joints = [] }) => joints));

    const objects = nodes.map(({ name, position, rotation, scale, mesh, joints }, i) => {
        const Kind = joints ? THREE.SkinnedMesh : THREE.Mesh;
        const parts = (shapes[mesh] ?? []).map(({ geometry, material }) => new Kind(geometry, material));
        const object = parts.length === 1 ? parts[0] : bones.has(i) ? new THREE.Bone() : new THREE.Group();
        if (parts.length > 1) object.add(...parts);
        // clips find a bone by its name, which must not hold their separators
        object.name = THREE.PropertyBinding.sanitizeNodeName(name);
        if (position) object.position.fromArray(position);
        if (rotation) object.quaternion.fromArray(rotation);
        if (scale) object.scale.fromArray(scale);
        return object;
    });
    nodes.forEach(({ children = [] }, i) => children.forEach((child) => objects[i].add(objects[child])));
    const scene = new THREE.Group();
    scene.add(...roots.map((i) => objects[i]));

    // the bones stand in the pose that the mesh was made in
    scene.updateMatrixWorld(true);
    nodes.forEach(({ joints }, i) => {
        if (!joints) return;
        const own = joints.map((bone) => objects[bone]);
        const toUnits = new THREE.Matrix4().fromArray(units);
        const skeleton = new THREE.Skeleton(own, own.map((bone) => bone.matrixWorld.clone().invert().multiply(toUnits)));
        objects[i].traverse((part) => part.isSkinnedMesh && part.bind(skeleton, new THREE.Matrix4()));
    });
    return scene;
}
