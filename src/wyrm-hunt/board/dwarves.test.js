import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";
import { AXIS_Y, rotateWorld } from "./geometry.js";

describe("a dwarf who watches the dragon", () => {
    it("turns his chest a little and his head the rest of the way, about the axes of the world", async () => {
        const { board } = await openBoard();
        for (const d of board.dwarves) {
            const { chest, head } = d.bones;
            const turned = () => [chest, head].map((bone) => bone.getWorldQuaternion(new Quaternion()));
            const before = [chest, head].map((bone) => bone.quaternion.clone());
            d.gaze = { yaw: 0.6, up: 0.4, chest: 1 };
            board.followDragon(d, 0);
            const seen = turned();

            // the same, one turn after another
            [chest, head].forEach((bone, k) => bone.quaternion.copy(before[k]));
            const across = new Vector3(Math.cos(d.root.rotation.y), 0, -Math.sin(d.root.rotation.y));
            rotateWorld(chest, AXIS_Y, 0.25 * 0.6);
            rotateWorld(chest, across, -0.2 * 0.4);
            rotateWorld(head, AXIS_Y, 0.6 * 0.6);
            rotateWorld(head, across, -0.6 * 0.4);
            turned().forEach((q, k) => expect(q.angleTo(seen[k])).toBeLessThan(1e-3));
        }
    });
});
