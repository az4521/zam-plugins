// The part of phoneperf.mjs that runs in the widget's page. Each function is handed to the page as its own
// source, so it uses nothing from outside its body.

/**
 * Runs before the page's own scripts. Seeds the random numbers, notes when the board stands, and puts
 * the recorder in the page as window.speed. With `framed` the page also has a host around the widget,
 * which is left alone.
 *
 * While it records it asks WebGL nothing: every question (getParameter, readPixels) makes the page wait
 * for the graphics card, which cut a phone from 60 to 20 frames a second.
 */
export function installRecorder({ framed }) {
    if (framed && window === window.top) return;

    let x = 0x2f6b1d;
    const next = () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return x / 4294967296;
    };
    Math.random = next;
    crypto.getRandomValues = (a) => {
        for (let i = 0; i < a.length; i++) a[i] = Math.floor(next() * 256);
        return a;
    };

    /* ---- when the board stands ---- */

    /** Calls `noted` with the first value that is set at `object[key]`, which is then a plain property again. */
    const whenSet = (object, key, noted) =>
        Object.defineProperty(object, key, {
            configurable: true,
            get: () => undefined,
            set(value) {
                Object.defineProperty(object, key, { configurable: true, enumerable: true, writable: true, value });
                noted(value);
            },
        });
    const start = { board: null, art: null };
    whenSet(window, "wyrmBoard", (board) => {
        start.board = performance.now();
        const artDone = () => (start.art = performance.now());
        if (board.artDone) artDone();
        else whenSet(board, "artDone", artDone);
    });

    /* ---- what WebGL draws ---- */

    // the recording that is running, or null
    let run = null;
    const gl = WebGL2RenderingContext.prototype;
    let freshTarget = true;
    const { bindFramebuffer, viewport } = gl;
    gl.bindFramebuffer = function (target, buffer) {
        freshTarget = true;
        bindFramebuffer.call(this, target, buffer);
    };
    gl.viewport = function (x, y, width, height) {
        this.speedPixels = width * height;
        viewport.call(this, x, y, width, height);
    };
    for (const [name, vertices, instances] of [["drawArrays", 2], ["drawElements", 1], ["drawArraysInstanced", 2, 3], ["drawElementsInstanced", 1, 4]]) {
        const draw = gl[name];
        gl[name] = function (...args) {
            if (run) {
                run.draws++;
                if (args[0] === this.TRIANGLES) run.triangles += (args[vertices] / 3) * (instances ? args[instances] : 1);
                // a pass: the first draw into a framebuffer since it was bound; its pixels are the viewport's
                if (freshTarget) {
                    freshTarget = false;
                    run.passes++;
                    run.pixels += this.speedPixels ?? this.drawingBufferWidth * this.drawingBufferHeight;
                }
            }
            return draw.apply(this, args);
        };
    }

    // what makes every number of this page worthless
    const faults = new Set();
    // the pictures of the cards have a context of their own, outside the page, which is thrown away
    addEventListener("webglcontextlost", () => faults.add("the WebGL context was lost"), true);

    /* ---- the frames ---- */

    let drawsSeen = 0;
    let waiting = [];
    // the browser hands over a finger's moves right before the refresh that shows them
    let moved = false;
    addEventListener("pointermove", () => (moved = true), { capture: true, passive: true });
    // the fingers that Chrome on Android moves have no type, and the board takes them for a mouse
    const { get: typeOf } = Object.getOwnPropertyDescriptor(PointerEvent.prototype, "pointerType");
    Object.defineProperty(PointerEvent.prototype, "pointerType", {
        configurable: true,
        get() {
            return typeOf.call(this) || "touch";
        },
    });
    let viewSeen = 0;
    // asked for before the board's loop at every refresh, so it comes first: what was drawn since the last tick is that refresh's frame
    const tick = (t) => {
        requestAnimationFrame(tick);
        if (run) {
            if (run.draws !== drawsSeen) run.drawn.push(run.frames.length - 1);
            drawsSeen = run.draws;
            run.frames.push(t);
            run.moved.push(moved);
            const { x = 0, y = 0, z = 0 } = window.wyrmBoard.camera?.position ?? {};
            if (x + y + z !== viewSeen) run.turned++;
            viewSeen = x + y + z;
            const { canvas, widths } = run;
            if (canvas.width !== widths.at(-1)[1]) widths.push([t, canvas.width]);
        }
        moved = false;
        if (waiting.length) for (const done of waiting.splice(0)) done(t);
    };
    requestAnimationFrame(tick);
    /** Waits for the next refresh. A page that nobody sees has none. */
    const nextRefresh = () =>
        new Promise((done, fail) => {
            const late = setTimeout(() => fail(new Error("the page does not refresh: is it hidden?")), 5000);
            waiting.push((t) => {
                clearTimeout(late);
                done(t);
            });
        });

    /** Readies a timer of the graphics card for each frame of the board, where the browser has one. Returns how to start it, which returns how to stop it, which returns how to get the times (ms). */
    const timeGraphics = ({ composer, renderer }) => {
        const gl = renderer.getContext();
        const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        if (!timer) return null;
        // whatever broke the timers before this does not count
        gl.getParameter(timer.GPU_DISJOINT_EXT);
        const queries = [];
        const read = async () => {
            const times = [];
            const until = performance.now() + 5000;
            for (const query of queries) {
                while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
                    if (performance.now() > until) throw new Error("the graphics card's times did not come");
                    await new Promise((done) => setTimeout(done, 5));
                }
                times.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
                gl.deleteQuery(query);
            }
            if (gl.getParameter(timer.GPU_DISJOINT_EXT)) faults.add("the graphics card's timers were disturbed");
            return times;
        };
        return () => {
            const { render } = composer;
            composer.render = function (dt) {
                const query = gl.createQuery();
                queries.push(query);
                gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
                render.call(this, dt);
                gl.endQuery(timer.TIME_ELAPSED_EXT);
            };
            return () => {
                delete composer.render;
                return read;
            };
        };
    };

    let stopTimer = null;
    let readTimer = null;
    // the frames that held the page up for 50 ms or more; a browser without this observer reports none
    const noteLong = (entries) => {
        for (const e of entries) {
            if (!run || e.startTime < run.frames[0]) continue;
            const end = e.startTime + e.duration;
            const styled = e.styleAndLayoutStart || end;
            run.long.push({ duration: e.duration, blocking: e.blockingDuration, script: e.scripts.reduce((sum, s) => sum + s.duration, 0), style: end - styled, render: styled - (e.renderStart || styled) });
        }
    };
    const longFrames = new PerformanceObserver((list) => noteLong(list.getEntries()));
    longFrames.observe({ type: "long-animation-frame" });

    window.speed = {
        /** The gaps between `count` refreshes (ms). */
        async refreshes(count) {
            const times = [];
            while (times.length <= count) times.push(await nextRefresh());
            return times.slice(1).map((t, i) => t - times[i]);
        },
        /** When the board stood and had its pictures, and the marks of its start (see board/start-marks.js), in ms since the page was asked for. */
        start() {
            const marks = performance.getEntriesByType("mark").filter(({ name }) => name.startsWith("board:"));
            const [page] = performance.getEntriesByType("navigation");
            return { ...start, loaded: page?.responseEnd ?? 0, bytes: page?.decodedBodySize ?? 0, marks: marks.map(({ name, startTime }) => [name.slice("board:".length), startTime]) };
        },
        /** What draws the page, and how large it is. */
        screen() {
            const gl = window.wyrmBoard.renderer?.getContext();
            const info = gl?.getExtension("WEBGL_debug_renderer_info");
            const renderer = gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : "no WebGL (flat board)";
            return { renderer, width: innerWidth, height: innerHeight, ratio: devicePixelRatio };
        },
        /** Starts to record at the next refresh; with `graphics`, the graphics card's time too. */
        async record(graphics) {
            const canvas = document.querySelector(".board3d");
            const cssWidth = canvas.clientWidth;
            const startTimer = graphics ? timeGraphics(window.wyrmBoard) : null;
            const t = await nextRefresh();
            // the board's loop comes next in this very refresh
            stopTimer = startTimer?.();
            drawsSeen = 0;
            run = { canvas, cssWidth, frames: [t], moved: [false], turned: 0, drawn: [], widths: [[t, canvas.width]], long: [], draws: 0, triangles: 0, passes: 0, pixels: 0 };
        },
        /**
         * Stops at the next refresh. Returns the times of the refreshes (`frames`), whether a finger had `moved`
         * before each, at how many the view had `turned`, at which of them the board drew (`drawn`, as places in `frames`), the canvas's `ratios` [time, canvas pixels per CSS pixel], the long frames
         * and the totals of what WebGL drew.
         */
        async stop() {
            await nextRefresh();
            noteLong(longFrames.takeRecords());
            const { canvas, cssWidth, widths, ...rest } = run;
            run = null;
            readTimer = stopTimer?.();
            return { ...rest, ratios: widths.map(([t, width]) => [t, width / cssWidth]) };
        },
        /** The graphics card's time for each frame of the recording that has just stopped, or null. It asks WebGL many questions, so it comes after everything else is measured. */
        graphics: async () => (readTimer ? readTimer() : null),
        /** What makes the numbers of this page worthless. */
        faults: () => [...faults],
    };
    document.addEventListener("visibilitychange", () => document.hidden && run && faults.add("the page was hidden"));
}

/** Holds the board at `ratio` pixels per CSS pixel, and has it draw at every refresh, idle motion too. */
export function pinBoard(ratio) {
    const board = window.wyrmBoard;
    if (!board.resolution) throw new Error("the flat board has no resolution to pin");
    board.nextRatio = null;
    board.resolution.sample = () => null;
    board.resolution.ratio = ratio;
    board.renderer.setPixelRatio(ratio);
    board.resize();
    board.useFxaa();
    board.pacer.sample = () => {};
    board.pacer.divisor = 1;
    board.pacer.interval = 0;
}
