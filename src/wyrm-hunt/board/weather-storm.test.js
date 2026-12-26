import { describe, expect, it, vi } from "vitest";
import { Lightning } from "./weather-storm.js";
import { weatherMethods } from "./weather.js";

/** Whether the player asks for less motion. */
const motion = vi.hoisted(() => ({ isLess: false }));
vi.mock("../motion.js", () => ({ lessMotion: () => motion.isLess }));

const MINUTES = 10;

/** How long each frame takes, in seconds: a steady screen, a slow one, and one that stutters. */
const FRAMES = {
    "at 60 frames a second": () => 1 / 60,
    "at 144 frames a second": () => 1 / 144,
    "at 10 frames a second": () => 0.1,
    "with stutters": (n) => [1 / 60, 1 / 60, 1 / 30, 0.1][(n * 7 + (n >> 3)) % 4],
};

/** Every frame of `minutes` in a storm as strong as `stormAt(share of the time)`: when, how bright, and how loud a thunder begins. */
function watch({ frame = FRAMES["at 60 frames a second"], stormAt = () => 1, minutes = MINUTES, lightning = new Lightning() } = {}) {
    const frames = [];
    for (let n = 0, at = 0; at < minutes * 60; n++) {
        const dt = frame(n);
        at += dt;
        const thunder = lightning.step(dt, stormAt(at / (minutes * 60)));
        frames.push({ at, light: lightning.light, thunder });
    }
    return frames;
}

/** The flashes among `frames`: when each begins and ends, how bright it gets, and how often it starts to rise. */
function flashesOf(frames) {
    const flashes = [];
    let before = 0;
    let rising = false;
    for (const { at, light } of frames) {
        if (light > 0 && before === 0) flashes.push({ from: at, to: at, most: 0, rises: 0 });
        const flash = flashes.at(-1);
        if (light > 0) Object.assign(flash, { to: at, most: Math.max(flash.most, light) });
        if (light > before && !rising) flash.rises++;
        rising = light > before || (rising && light === before);
        before = light;
    }
    return flashes;
}

describe("Lightning", () => {
    it.each(Object.entries(FRAMES))("flashes at most once in 6 seconds and never twice at once, %s", (_, frame) => {
        const flashes = flashesOf(watch({ frame }));
        // it does strike: in 10 minutes at least once every 13 seconds
        expect(flashes.length).toBeGreaterThan((MINUTES * 60) / 13);
        flashes.forEach(({ from, to, most, rises }, i) => {
            expect(rises).toBe(1);
            expect(most).toBeLessThanOrEqual(1);
            expect(to - from).toBeLessThan(2);
            if (i) expect(from - flashes[i - 1].from).toBeGreaterThanOrEqual(6);
        });
    });

    it("keeps its distance while the storm comes and goes, and from one game to the next", () => {
        const flashes = flashesOf(watch({ stormAt: (share) => (Math.floor(share * 97) % 3 ? 1 : 0.02) }));
        expect(flashes.length).toBeGreaterThan(10);
        for (const [i, { from, rises }] of flashes.entries()) {
            expect(rises).toBe(1);
            if (i) expect(from - flashes[i - 1].from).toBeGreaterThanOrEqual(6);
        }
    });

    it("comes up over several frames: none at 60 a second brightens it by more than a third", () => {
        const frames = watch();
        for (let i = 1; i < frames.length; i++) expect(frames[i].light - frames[i - 1].light).toBeLessThan(0.34);
    });

    it("is brighter at the height of the storm than at its beginning", () => {
        const brightest = (storm) => Math.max(...watch({ stormAt: () => storm }).map(({ light }) => light));
        expect(brightest(0.2)).toBeLessThan(0.6);
        expect(brightest(1)).toBeGreaterThan(0.85);
    });

    it("leaves a new game in peace", () => {
        expect(flashesOf(watch({ stormAt: () => 0.05 }))).toEqual([]);
    });

    it("comes from somewhere else each time, and always from behind the cliffs", () => {
        const lightning = new Lightning();
        const from = [];
        let strikes = 0;
        for (let i = 0; i < 36000; i++) {
            lightning.step(1 / 60, 1);
            if (lightning.strikes > strikes) from.push([...lightning.from]);
            strikes = lightning.strikes;
        }
        for (const [i, [x, z]] of from.entries()) {
            expect(z).toBeLessThan(-0.4);
            if (i) expect(x * from[i - 1][0] + z * from[i - 1][1]).toBeLessThan(0.9);
        }
    });

    it("thunders after some flashes, once and before the next, and only late in the game", () => {
        const frames = watch();
        const flashes = flashesOf(frames);
        const thunder = frames.filter((frame) => frame.thunder);
        expect(thunder.length).toBeGreaterThan(flashes.length / 4);
        expect(thunder.length).toBeLessThan(flashes.length / 1.5);
        flashes.slice(0, -1).forEach(({ from }, i) => {
            const heard = thunder.filter(({ at }) => at >= from && at < flashes[i + 1].from);
            expect(heard.length).toBeLessThanOrEqual(1);
            for (const { at, thunder } of heard) {
                expect(at - from).toBeGreaterThan(1);
                expect(thunder).toBeLessThanOrEqual(1);
            }
        });
        const early = watch({ stormAt: () => 0.4 });
        expect(flashesOf(early).length).toBeGreaterThan(20);
        expect(early.some((frame) => frame.thunder)).toBe(false);
    });

    it("drops the flash and the thunder of a game that is over", () => {
        const lightning = new Lightning();
        while (!lightning.thunder.volume) lightning.step(0.1, 1);
        lightning.hush();
        expect(watch({ lightning, minutes: 5 / 60 }).some((frame) => frame.thunder || frame.light)).toBe(false);
    });
});

describe("the board's lightning", () => {
    /** Ten minutes of the weather as the board runs it, with `each(board, seconds)` before every frame: the flashes that show, and how often it thunders. */
    function play(each = () => {}) {
        motion.isLess = false;
        const board = { ...weatherMethods, thunders: 0, cue: () => board.thunders++ };
        board.addWind();
        for (const part of ["dust", "embers", "flames", "smoke", "shafts"]) board.weather[part] = {};
        board.followGame(0, 0.95, true);
        const frames = [];
        for (let at = 0; at < MINUTES * 60; at += 1 / 60) {
            each(board, at);
            board.animateWeather(1 / 60);
            frames.push({ at, light: board.weather.uniforms.lightning.value.z });
        }
        return { flashes: flashesOf(frames), thunders: board.thunders };
    }
    /** Whether something that changes every `seconds` is on now. */
    const isOn = (at, seconds) => Math.floor(at / seconds) % 2 === 0;
    /** Opens a game that has come as far as `progress`, unless it is open. */
    const open = (board, progress) => board.weather.game.progress === progress || board.followGame(0, progress, true);

    it.each([
        ["in one long game", undefined],
        ["when the player goes from game to game", (board, at) => open(board, isOn(at, 0.2) ? 0.95 : 0)],
        ["when a game has just begun after a long one", (board, at) => open(board, isOn(at, 3.1) ? 0.95 : 0.05)],
        ["when less motion is asked for and not any more", (board, at) => (motion.isLess = isOn(at, 0.2))],
        ["when its switch goes on and off", (board, at) => (board.weather.effects = { ...board.weather.effects, lightning: isOn(at, 0.2) })],
    ])("flashes at most once in 6 seconds %s", (_, each) => {
        const { flashes } = play(each);
        expect(flashes.length).toBeGreaterThan(5);
        flashes.forEach(({ from, rises }, i) => {
            expect(rises).toBe(1);
            if (i) expect(from - flashes[i - 1].from).toBeGreaterThanOrEqual(6);
        });
    });

    it("does not show to whoever asks for less motion, who still hears it", () => {
        const { flashes, thunders } = play(() => (motion.isLess = true));
        expect(flashes).toEqual([]);
        expect(thunders).toBeGreaterThan(5);
    });

    it("is silent once the game is over", () => {
        const { flashes, thunders } = play((board) => board.followGame(0, 1));
        expect(flashes.length).toBeGreaterThan(5);
        expect(thunders).toBe(0);
    });
});

describe("the morning after the dwarves' victory", () => {
    /** The board's weather `seconds` after the game `before` has come to stand at `now`. */
    function after(before, now, seconds) {
        motion.isLess = false;
        const board = { ...weatherMethods, cue: () => {} };
        board.addWind();
        for (const part of ["dust", "embers", "flames", "smoke", "shafts"]) board.weather[part] = {};
        board.followGame(...before, true);
        board.followGame(...now);
        for (let i = 0; i < seconds * 60; i++) board.animateWeather(1 / 60);
        const { dawn, gloom, lightning } = board.weather.uniforms;
        return { dawn: dawn.value, gloom: gloom.value, flash: lightning.value.z };
    }

    it("comes only once they have won, and clears the storm", () => {
        const { dawn, gloom, flash } = after([-0.7, 0.95], [-1, 1], 10);
        expect(dawn).toBeGreaterThan(0.99);
        expect(gloom).toBeLessThan(0.2);
        expect(flash).toBeLessThan(0.01);
    });

    it.each([
        ["however far ahead they are during the game", [0, 0], [-1, 0.95]],
        ["when the dragon wins", [-0.7, 0.95], [1, 1]],
        ["over the next game", [-1, 1], [0, 0]],
    ])("does not come, or goes, %s", (_, before, now) => {
        expect(after(before, now, 10).dawn).toBeLessThan(0.01);
    });
});
