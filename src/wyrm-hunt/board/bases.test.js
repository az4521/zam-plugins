// All bases are drawn at once, so each has to go where its own figure goes, and only one that fades may be see-through.

import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";
import { hexCentre } from "./geometry.js";

/** The bases that are drawn: where each stands, how large it is and how much of it shows. */
function drawn({ bases: { stones, places, looks } }) {
    return Array.from({ length: stones.count }, (_, n) => {
        const [x, y, z] = places.array.slice(n * 16 + 12);
        return { x, y, z, radius: places.array[n * 16], shows: looks.array[n * 4 + 3] };
    });
}

/** The drawn base of the figure at `position`, if there is one. */
const under = (board, position) => drawn(board).find(({ x, z }) => Math.hypot(x - position.x, z - position.z) < 1e-4);

describe("the bases", () => {
    it("stand under the dragon and the dwarves, and go with one who runs", async () => {
        const game = await openBoard();
        const { board } = game;
        expect(drawn(board)).toHaveLength(4);
        expect(under(board, board.dragon.figure.position)).toMatchObject({ y: 0, shows: 1, radius: expect.closeTo(0.8) });

        game.make([{ t: "dwarves" }], (st) => (st.dwarves[0].pos = [-2, 1]));
        game.step(0.4, () => expect(under(board, board.dwarves[0].figure.position)).toMatchObject({ y: 0, shows: 1, radius: expect.closeTo(0.4) }));
        game.step(2);
        expect(under(board, hexCentre(-2, 1))).toBeDefined();
    });

    it("sink and fade under a dragon in the air, and are whole and solid again when it has landed", async () => {
        const game = await openBoard();
        const { board } = game;
        const solid = () => !board.bases.stones.material.transparent;
        expect(solid()).toBe(true);
        let least = 1;
        game.make([{ t: "dragon", to: [1, 0], fly: true }]);
        game.step(4, () => {
            const base = under(board, board.dragon.figure.position);
            least = Math.min(least, base.shows);
            expect(base.y).toBeCloseTo(-0.12 * (1 - base.shows));
            expect(solid()).toBe(base.shows === 1);
        });

        expect(least).toBe(0);
        expect(under(board, hexCentre(1, 0))).toMatchObject({ y: 0, shows: 1 });
    });

    it("wait with a figure that rests, so that it never stands beside its base", async () => {
        const { board } = await openBoard();
        const { figure } = board.dwarves[0];
        const stood = figure.position.clone();
        figure.position.x -= 1.5;
        figure.resting = true;
        board.scene.updateMatrixWorld();
        expect(under(board, stood)).toBeDefined();
        figure.resting = false;
        board.scene.updateMatrixWorld();
        expect(under(board, stood)).toBeUndefined();
        expect(under(board, figure.position)).toBeDefined();
    });

    it("leave a dead dwarf, and come back for the next game", async () => {
        const game = await openBoard({ health: [5, 1, 4] });
        game.make([{ t: "attack", k: "bite", by: [], targets: [1] }, { t: "hit", target: 1, dmg: 1 }, { t: "dead", target: 1 }]);
        game.step(5);
        expect(drawn(game.board)).toHaveLength(3);
        game.takeBack();
        game.step(0.1);
        expect(drawn(game.board)).toHaveLength(4);
    });
});
