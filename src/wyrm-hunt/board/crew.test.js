// One mesh draws all dwarves, and has to look like the bodies and the weapons that it stands for, whatever they do.

import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";
import { LOADED_BOLT, WORN_NET } from "./models.js";

const strike = (by, k = "strike") => [{ t: "attack", k, by: [by], targets: [-1] }, { t: "wound", area: 0 }];

/** The meshes that each dwarf is made of, in the order in which they were joined, with the first vertex of each in the joined one. */
function partsOf(board) {
    let first = 0;
    return board.dwarves.map(({ root }) => {
        const parts = [];
        root.traverse((mesh) => {
            if (!mesh.isMesh) return;
            const { count } = mesh.geometry.attributes.position;
            parts.push({ mesh, first, count });
            first += count;
        });
        return parts;
    });
}

/** Where vertex `v` of the drawn mesh is in the world, as the graphics card works it out. */
function drawnAt({ geometry, skeleton }, v) {
    const { position, skinIndex, skinWeight } = geometry.attributes;
    const p = new Vector3().fromBufferAttribute(position, v);
    const m = skeleton.boneMatrices;
    const out = [0, 0, 0];
    for (let c = 0; c < 4; c++) {
        const [o, weight] = [16 * skinIndex.getComponent(v, c), skinWeight.getComponent(v, c)];
        for (let k = 0; k < 3; k++) out[k] += weight * (m[o + k] * p.x + m[o + 4 + k] * p.y + m[o + 8 + k] * p.z + m[o + 12 + k]);
    }
    return new Vector3(...out);
}

/** How far the points of the drawn mesh are at most from where the dwarf's own `parts` have them: every point of what he carries, and some of his body. */
function farthestOff(crew, parts) {
    const at = new Vector3();
    // worked out anew, past isPlaced: the drawn mesh must not agree with places that are old themselves
    parts[0].mesh.parent.updateWorldMatrix(true, true);
    let most = 0;
    for (const { mesh, first, count } of parts)
        if (mesh.visible || mesh.isSkinnedMesh)
            for (let v = 0; v < count; v += mesh.isSkinnedMesh ? 41 : 1) most = Math.max(most, mesh.getVertexPosition(v, at).applyMatrix4(mesh.matrixWorld).distanceTo(drawnAt(crew, first + v)));
    return most;
}

/** Whether the triangles of `part` have all shrunk to a point, so that nothing of it shows. */
const isGone = (crew, { first, count }) => Array.from({ length: count }, (_, v) => drawnAt(crew, first + v)).every((p) => p.length() === 0);

describe("the mesh of all dwarves", () => {
    it("follows their bodies, weapons, string, bolt and net through a fight", async () => {
        const game = await openBoard({ dwarves: [[2, -2], [0, 1], [-1, 0]] });
        const { dwarves, crew } = game.board;
        const parts = partsOf(game.board);
        const last = parts[2].at(-1);
        expect(last.first + last.count).toBe(crew.geometry.attributes.position.count);
        let swung = 0;
        let bolt = 0;
        for (const fx of [strike(0, "crossbow"), strike(1), strike(2), [{ t: "attack", k: "bite", by: [], targets: [2] }, { t: "hit", target: 2, dmg: 2 }]]) {
            game.make(fx);
            for (let k = 0; k < 8; k++) {
                game.step(0.3);
                crew.skeleton.update();
                dwarves.forEach((d, i) => expect(farthestOff(crew, parts[i]), "dwarf " + i).toBeLessThan(1e-4));
                swung = Math.max(swung, ...dwarves[2].wornNet.morphTargetInfluences.map(Math.abs));
                bolt = Math.max(bolt, dwarves[0].root.getObjectByName(LOADED_BOLT).scale.x);
            }
        }
        // the net swung and the bolt lay on the string at some time, or nothing was checked there
        expect(swung).toBeGreaterThan(0.1);
        expect(bolt).toBeGreaterThan(0);
        // how battered he looks
        expect(crew.material.hurts.value).toEqual(dwarves.map(({ hurt }) => hurt.value));
        expect(crew.material.hurts.value[2]).toBeGreaterThan(0);
    });

    it("leaves out the net on the Netter's back while it lies on the dragon", async () => {
        const { board } = await openBoard({ netted: true });
        const netter = partsOf(board)[2];
        board.crew.skeleton.update();

        expect(isGone(board.crew, netter.find(({ mesh }) => mesh.name === WORN_NET))).toBe(true);
        expect(isGone(board.crew, netter[0])).toBe(false);
    });

    it("shows a planned move, and a dwarf who is being placed, see-through in a mesh of their own", async () => {
        const game = await openBoard();
        const { crew, ghosts, dwarves } = game.board;
        const [archer, warden] = partsOf(game.board);
        const see = (change) => {
            const { view } = game.board;
            game.refresh({ dwarves: view.dwarves.map((d, i) => ({ ...d, ghost: false, preview: null, leaves: false, ...change[i] })) });
            game.step(0.1);
            for (const mesh of [crew, ghosts]) mesh.skeleton.update();
        };
        see({});
        expect(ghosts.material.visible).toBe(false);

        see({ 0: { preview: [-2, 1] } });
        expect(ghosts.material.visible).toBe(true);
        expect(ghosts.material.opacities.value[0]).toBe(0.55);
        expect(drawnAt(ghosts, 0).distanceTo(drawnAt(crew, 0))).toBeGreaterThan(1);
        expect(isGone(ghosts, warden[0])).toBe(true);

        see({ 1: { ghost: true } });
        expect(isGone(ghosts, archer[0])).toBe(true);
        expect(isGone(crew, warden[0])).toBe(true);
        expect(ghosts.material.opacities.value[1]).toBe(0.8);
        expect(farthestOff(ghosts, warden)).toBeLessThan(1e-4);

        // his move is picked: he stands there and no longer here
        see({ 0: { preview: [-2, 1], leaves: true } });
        expect(isGone(crew, archer[0])).toBe(true);
        expect(isGone(ghosts, archer[0])).toBe(false);
        expect(ghosts.material.opacities.value[0]).toBe(0.8);
        expect(dwarves[0].base.fade).toBe(0.4);

        see({});
        expect(isGone(crew, archer[0])).toBe(false);
        expect(ghosts.material.visible).toBe(false);
        expect(farthestOff(crew, warden)).toBeLessThan(1e-4);
        expect(dwarves[1].base.fade).toBe(1);
    });
});
