import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";
import { modelScene } from "../board/model-scene.js";
import { packModel, readGlb } from "./pack-model.mjs";
import { unpackModel } from "./packed-model.js";
import { valleyModel } from "./valley.mjs";

// packing takes a busy computer more than the usual 5 s
vi.setConfig({ testTimeout: 60_000 });

const NAMES = ["dragon", "dwarf-archer", "dwarf-netter", "dwarf-warden"];
const bytesOf = (name) => Uint8Array.from(readFileSync(new URL(name + ".glb", import.meta.url)));
/** The model as the board gets it. */
const packedScene = async (name) => modelScene(unpackModel(packModel(await readGlb(bytesOf(name)))));
/** The model as three.js reads its file. */
const fileScene = async (name) => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytesOf(name).buffer, "")).scene;

/** Everything that a mesh's corner says. A vertex may name its bones in any order when they pull equally. */
function cornerOf({ attributes }, v) {
    const says = ["position", "normal", "color"].flatMap((name) => Array.from({ length: attributes[name].itemSize }, (_, c) => attributes[name].getComponent(v, c)));
    if (!attributes.skinIndex) return says.join();
    const pulls = [0, 1, 2, 3].filter((c) => attributes.skinWeight.getComponent(v, c)).map((c) => `${attributes.skinIndex.getComponent(v, c)}:${attributes.skinWeight.getComponent(v, c)}`);
    return [...says, ...pulls.sort()].join();
}

/** The triangles in their order, each from the corner that comes first in the alphabet: which corner leads says nothing. */
function trianglesOf({ geometry }) {
    const { index } = geometry;
    return Array.from({ length: index.count / 3 }, (_, t) => {
        const corners = [0, 1, 2].map((k) => cornerOf(geometry, index.getX(t * 3 + k)));
        const first = corners.indexOf(corners.toSorted()[0]);
        return [0, 1, 2].map((k) => corners[(first + k) % 3]).join(" / ");
    });
}

const partsOf = (scene, kind) => scene.getObjectsByProperty(kind, true);

describe.each(NAMES)("the packed %s", (name) => {
    it("has the triangles of its file, in the same order, with the same material", async () => {
        const [packed, file] = [await packedScene(name), await fileScene(name)].map((scene) => partsOf(scene, "isMesh"));

        expect(packed.length).toBe(file.length);
        packed.forEach((mesh, i) => {
            const [own, wanted] = [mesh, file[i]].map(trianglesOf);
            // toEqual would take minutes over so many
            expect(own.filter((triangle, t) => triangle !== wanted[t])).toEqual([]);
            expect(own.length).toBe(wanted.length);
            for (const key of ["name", "roughness", "metalness", "side", "vertexColors", "flatShading"]) expect(mesh.material[key], key).toBe(file[i].material[key]);
        });
    });

    it("has the bones and parts of its file in the same places, and they move its skin alike", async () => {
        const scenes = [await packedScene(name), await fileScene(name)];
        for (const scene of scenes) scene.updateMatrixWorld(true);
        const [packed, file] = scenes.map((scene) => partsOf(scene, "isObject3D").filter((o) => o.isBone || o.name === "2H_Crossbow" || o.name.startsWith("1H_Axe") || o.name.endsWith("Shield")));

        expect(packed.map((o) => o.name).sort()).toEqual(file.map((o) => o.name).sort());
        const size = Math.max(...file.map((o) => new Vector3().setFromMatrixPosition(o.matrixWorld).length()));
        for (const o of file) {
            const own = packed.find((other) => other.name === o.name);
            expect(o.matrixWorld.elements.every((x, i) => Math.abs(x - own.matrixWorld.elements[i]) < 1e-5 * size), o.name).toBe(true);
        }

        const [packedSkin, fileSkin] = scenes.map((scene) => partsOf(scene, "isSkinnedMesh")[0]);
        // a pose in which no bone stands where it was
        for (const skin of [packedSkin, fileSkin]) {
            for (const [i, bone] of skin.skeleton.bones.entries()) bone.rotateX(0.2 * Math.sin(i));
            skin.updateWorldMatrix(true, false);
            skin.skeleton.bones[0].updateWorldMatrix(true, true);
            skin.skeleton.update();
        }
        const placesOf = (skin) =>
            Array.from({ length: 200 }, (_, k) => {
                const v = skin.geometry.index.getX(k * 30);
                return { corner: cornerOf(skin.geometry, v), at: skin.applyBoneTransform(v, new Vector3().fromBufferAttribute(skin.geometry.attributes.position, v)) };
            });
        const wanted = new Map(placesOf(fileSkin).map(({ corner, at }) => [corner, at]));
        const both = placesOf(packedSkin).filter(({ corner }) => wanted.has(corner));
        expect(both.length).toBeGreaterThan(50);
        for (const { corner, at } of both) expect(at.distanceTo(wanted.get(corner))).toBeLessThan(1e-4 * size);
    });
});

describe("the packed valley", () => {
    it("has the shapes, points and places of its file", async () => {
        const model = await readGlb(await valleyModel());

        const unpacked = unpackModel(packModel(model));

        expect({ ...unpacked, meshes: [] }).toEqual({ ...model, meshes: [] });
        unpacked.meshes.forEach(([part], i) => {
            const [wanted] = model.meshes[i];
            const saysAt = ({ position, colour, uv }, v) => [...position.subarray(v * 4, v * 4 + 3), ...colour.subarray(v * 4, v * 4 + 4), ...(uv?.subarray(v * 2, v * 2 + 2) ?? [])].join();
            const cornersOf = (from) => (from.corners.length ? [...from.corners] : Array.from({ length: from.position.length / 4 }, (_, v) => v)).map((v) => saysAt(from, v));
            // a triangle may begin with another of its corners
            const inTriples = (corners) => corners.map((_, c) => corners.slice(c - (c % 3), c - (c % 3) + 3).sort().join("/"));
            const [own, others] = [part, wanted].map(cornersOf).map(wanted.corners.length ? inTriples : (corners) => corners);
            expect(own.length).toBe(others.length);
            expect(own.filter((corner, c) => corner !== others[c])).toEqual([]);
        });
    });
});

describe("packModel", () => {
    const part = (changes) => ({ corners: Uint16Array.of(0, 1, 2), material: -1, position: Int16Array.of(0, 0, 0, 0, 9, 0, 0, 0, 0, 9, 0, 0), ...changes });
    const pack = (changes) => () => packModel({ nodes: [], roots: [], materials: [], meshes: [[part(changes)]] });

    it("refuses a mesh that would come back as another one", () => {
        expect(pack({})).not.toThrow();
        expect(pack({ position: new Int16Array(65536 * 4) })).toThrow(/65535/);
        expect(pack({ joints: new Uint8Array(12), weights: new Uint8Array(12).fill(1) })).toThrow(/255 together/);
        expect(pack({ joints: new Uint8Array(12), weights: Uint8Array.of(200, 55, 0, 0, 200, 55, 0, 0, 200, 55, 0, 0) })).toThrow(/twice/);
        expect(pack({ position: new Int16Array(12).fill(-32768) })).toThrow(/-32768/);
    });
});
