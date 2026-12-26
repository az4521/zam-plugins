// What the hexes of the real 3D board show (see headless-board.js).
import { describe, expect, it } from "vitest";
import { openBoard } from "./headless-board.js";

describe("the hexes", () => {
    it("pulse at their own pace while the figures hurry", async () => {
        const game = await openBoard();
        // a flight takes longer than the next move may wait
        game.make([{ t: "dragon", to: [-1, 1], fly: true }]);
        game.make([{ t: "dragon", to: [1, 1], fly: true }]);
        const { board } = game;
        const before = [board.time, board.pulseTime];
        game.step(1);
        expect(board.time - before[0], "the figures' clock").toBeGreaterThan(1.2);
        expect(board.pulseTime - before[1]).toBeCloseTo(1, 5);
    });

    it("let the tags look around once a dwarf has got to his hex, not before", async () => {
        const game = await openBoard({ dragon: [0, -2], dwarves: [[2, 0], [2, -2], [-2, 2]] });
        const { label } = game.board.dragon;
        expect(label.neighbours).toEqual([]);
        game.make([{ t: "dwarves" }], (st) => (st.dwarves[1].pos = [1, -2]));
        game.step(0.2);
        expect(label.neighbours).toEqual([]);
        game.until(() => label.neighbours.length === 1, 3);
        expect(game.board.isMoving(1)).toBe(false);
    });

    it("turn red where a tap does nothing, one at a time, and only for a moment", async () => {
        const game = await openBoard();
        const { board } = game;
        const reds = () => {
            game.step(0.1);
            return [...board.tiles].filter(([, { number }]) => board.hexes.material.uniforms.wrongs.value[number] > 0).map(([key]) => key);
        };
        board.answer([1, -1], "Taken", true);
        expect(reds()).toEqual(["1,-1"]);
        board.answer([-1, 0], "Too far", true);
        expect(reds()).toEqual(["-1,0"]);
        game.step(3);
        expect(reds()).toEqual([]);
        // a question is no mistake
        board.answer([0, 0], "Who strikes?", false);
        expect(reds()).toEqual([]);

        // it ends with the game
        board.answer([1, 0], "Not your turn", true);
        board.resetEnding();
        expect(board.tapAnswer.el).toBe(null);
        expect(reds()).toEqual([]);
    });
});
