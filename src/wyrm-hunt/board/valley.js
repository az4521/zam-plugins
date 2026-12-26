// Board methods for the valley around the board: the ground with its pool, the cliffs, the dry grass, and
// the trees and remains of old fights (mixed into Board.prototype by board3d.js). models/valley.mjs makes
// the shapes, valley-material.js what they look like.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";
import { floatGeometry } from "./models.js";
import { SHADOW_END, valleyMaterials } from "./valley-material.js";

/** How much a shadow is longer than what throws it is high, under the low sun. */
const SHADOW_LENGTH = 1.85;

export const valleyMethods = {
    /** Puts the valley in the scene. The camera keeps clear of its cliffs and trees. */
    addValley(m) {
        const { materials, paint } = valleyMaterials(this.renderer, this.weather.uniforms);
        // paints the textures of the ground and the rock. Before the first frame, and as late as can be: it waits for the graphics card
        this.paintValley = paint;
        m.valley.updateMatrixWorld(true);
        const meshOf = (name) => {
            // the trees and remains are many meshes, some of them in several places
            const parts = [];
            m.valley.getObjectByName(name).traverse((part) => part.isMesh && parts.push(floatGeometry(part.geometry).applyMatrix4(part.matrixWorld)));
            const mesh = new THREE.Mesh(mergeGeometries(parts), materials[name]);
            mesh.receiveShadow = true;
            return mesh;
        };
        const ground = meshOf("ground");
        ground.geometry.computeVertexNormals();
        // for addWeather, which asks how high the land lies in many places; it leaves the triangles in their order
        ground.geometry.boundsTree = new MeshBVH(ground.geometry, { indirect: true });
        const [cliffs, remains] = ["cliffs", "remains"].map((name) => {
            const mesh = meshOf(name);
            mesh.castShadow = true;
            mesh.customDepthMaterial = shortShadows();
            this.obstacles.push(mesh);
            return mesh;
        });
        // for addWeather too, which casts rays at it
        cliffs.geometry.boundsTree = new MeshBVH(cliffs.geometry);
        this.land = { ground, cliffs, remains, grass: makeGrass(m.valley.getObjectByName("tufts"), materials.grass) };
        // it is modelled where it lies, and never moves
        for (const part of Object.values(this.land)) part.matrixAutoUpdate = false;
        this.scene.add(...Object.values(this.land));
        // the ground fills most of the screen, so it comes last of all solid things, and the cliffs just
        // before it: no pixel is painted that something else hides
        cliffs.renderOrder = 0.25;
        ground.renderOrder = 0.5;
    },

    /** A copy of the valley for the scene of a card picture (see artBackdrop), which `renderer` draws: the shapes are shared, the materials are its own. */
    copyValley(renderer) {
        const { grass, ...rest } = this.land;
        const { materials, paint } = valleyMaterials(renderer, this.weather.uniforms);
        paint();
        const copy = new THREE.Group();
        const tufts = new THREE.InstancedMesh(grass.geometry, materials.grass, grass.count);
        tufts.instanceMatrix = grass.instanceMatrix;
        tufts.instanceColor = grass.instanceColor;
        return copy.add(...Object.entries(rest).map(([name, { geometry }]) => new THREE.Mesh(geometry, materials[name])), tufts);
    },
};

/**
 * What the sun sees of the cliffs and trees: as high as they are far from the board, and no higher, so that their
 * shadows darken the valley's edge but never reach the board. The figures must stand out alike everywhere on it.
 */
function shortShadows() {
    const material = new THREE.MeshDepthMaterial();
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
transformed.y = min(transformed.y, max(0.0, length(transformed.xz) - ${SHADOW_END.toFixed(1)}) / ${SHADOW_LENGTH.toFixed(2)});`,
        );
    };
    return material;
}

/** Blades in a tuft. */
const BLADES = 8;

/** One tuft of dry grass, 1 unit high: thin blades that lean out of one spot. */
function tuftGeometry() {
    const positions = [];
    for (let i = 0; i < BLADES; i++) {
        const turn = i * 2.4;
        const [x, z] = [Math.cos(turn), Math.sin(turn)];
        const height = 0.6 + 0.4 * ((i * 0.618) % 1);
        const lean = 0.18 + 0.5 * ((i * 0.382) % 1);
        const width = 0.05;
        positions.push(x * 0.08 - z * width, 0, z * 0.08 + x * width, x * 0.08 + z * width, 0, z * 0.08 - x * width, x * lean, height, z * lean);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    // it takes the light of the ground it stands on
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    return geometry;
}

/** Dry grass at the points of `places`, whose colours hold each tuft's height, turn and shade (see models/valley.mjs). */
function makeGrass(places, material) {
    places.updateWorldMatrix(true, false);
    const { position, color } = places.geometry.attributes;
    const grass = new THREE.InstancedMesh(tuftGeometry(), material, position.count);
    const place = new THREE.Object3D();
    const shade = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
        const height = color.getX(i);
        place.position.fromBufferAttribute(position, i).applyMatrix4(places.matrixWorld);
        place.rotation.y = color.getY(i) * Math.PI * 2;
        place.scale.set(0.34 + 0.2 * height, 0.14 + 0.3 * height, 0.34 + 0.2 * height);
        place.updateMatrix();
        grass.setMatrixAt(i, place.matrix);
        grass.setColorAt(i, shade.setScalar(color.getZ(i)));
    }
    grass.receiveShadow = true;
    grass.computeBoundingSphere();
    return grass;
}
