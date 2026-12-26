// How phoneperf.mjs reaches the widget: a small client for the browser's devtools protocol, without a
// dependency, since it also runs on a computer that has only node and the phone. With a desktop screen to
// emulate it starts a server and a browser of its own.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

/** The page that holds the widget in an iframe. */
const HOST_PAGE = fileURLToPath(new URL("speed-frame.html", import.meta.url));

function freePort() {
    return new Promise((resolve) => {
        const server = createServer().listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

/**
 * Serves the built widget (WIDGET_FILE picks another build) and its host page, and starts a browser on the
 * graphics card, with `ratio` device pixels per CSS pixel, which draws as fast as it can unless `vsync`.
 * Returns the devtools address, the page to open and how to close it all.
 */
export async function openDesktop({ framed, vsync, ratio }) {
    const { launchBrowser, usesGraphicsCard } = await import("../browser.mjs");
    const { widgetFile } = await import("../jig.mjs");
    if (!usesGraphicsCard) throw new Error("set WYRM_GPU=1: the software renderer's times say nothing");
    const pages = { "/widget.html": readFileSync(widgetFile), "/frame.html": readFileSync(HOST_PAGE) };
    const server = createServer((request, response) => {
        const page = pages[request.url.split("?")[0]];
        response.writeHead(page ? 200 : 404, { "content-type": "text/html" }).end(page);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = await freePort();
    // The browser's own pixel ratio: an emulated one makes an iframe with a process of its own that much too small.
    // Without vsync no frame hides behind the screen's pace that is quicker than it.
    const browser = await launchBrowser([`--remote-debugging-port=${port}`, `--force-device-scale-factor=${ratio}`, ...(vsync ? [] : ["--disable-gpu-vsync", "--disable-frame-rate-limit"])]);
    const cdp = `http://127.0.0.1:${port}`;
    const address = `http://127.0.0.1:${server.address().port}/${framed ? "frame" : "widget"}.html`;
    await fetch(`${cdp}/json/new?${address}?board=3d`, { method: "PUT" });
    const close = async () => {
        await browser.close();
        server.close();
    };
    return { cdp, address, close };
}

/** The widget in a tab of a browser. With `framed` it is in an iframe of the tab's page: scripts and measurements go to it, touches to the whole page. */
export class Page {
    /** Finds the tab whose address contains `address`, and has `script` run in the widget before its own scripts from the next load on. */
    static async open({ cdp, address, framed, script }) {
        const targets = await (await fetch(`${cdp}/json/list`)).json();
        const target = targets.find((t) => t.type === "page" && t.url.includes(address));
        if (!target) throw new Error(`no widget tab at ${address}: open it in the phone's browser first`);
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            ws.onopen = resolve;
            ws.onerror = () => reject(new Error("cannot reach " + target.webSocketDebuggerUrl));
        });
        const url = new URL(target.url);
        url.searchParams.set("theme", "dark");
        // the board and the game show themselves to scripts
        url.searchParams.set("perf", "");
        const page = new Page(ws, { framed, script });
        // not the target's id: on Android that is a number of the tab
        page.mainFrame = (await page.send("Page.getFrameTree")).frameTree.frame.id;
        await page.prepare();
        // Going to another address would keep the page that is open now, and its board, in the browser's memory.
        // A tab that has just been opened is still empty, and has no address to change,
        // and its page may come while it is asked.
        const renamed = async () => (await page.send("Runtime.evaluate", { expression: `location.origin === ${JSON.stringify(url.origin)} && !history.replaceState(null, "", ${JSON.stringify(url.href)})` }).catch(() => null))?.result.value;
        for (const start = Date.now(); !(await renamed()); await new Promise((r) => setTimeout(r, 100))) if (Date.now() - start > 20000) throw new Error("the tab does not open " + target.url);
        // a browser that isolates the iframe gives it a process, and a devtools session, of its own
        if (framed) await page.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
        return page;
    }

    constructor(ws, { framed, script }) {
        Object.assign(this, { ws, framed, script, mainFrame: null });
        this.nextId = 0;
        this.pending = new Map();
        // where the widget runs: a devtools session (none: the page's own) and a script context in it
        this.widget = null;
        ws.onmessage = (event) => this.receive(JSON.parse(event.data));
        ws.onclose = () => {
            this.widget = null;
            for (const { reject } of this.pending.values()) reject(new Error("the browser closed the tab"));
            this.pending.clear();
        };
    }

    receive({ id, method, params, sessionId, result, error }) {
        const waiting = this.pending.get(id);
        if (waiting) {
            this.pending.delete(id);
            if (error) waiting.reject(new Error(error.message));
            else waiting.resolve(result);
        } else if (method === "Runtime.executionContextCreated") {
            const { isDefault, frameId } = params.context.auxData;
            if (isDefault && (frameId !== this.mainFrame) === !!this.framed) this.widget = { sessionId, contextId: params.context.id };
        } else if (method === "Runtime.executionContextDestroyed") {
            if (this.widget?.sessionId === sessionId && this.widget?.contextId === params.executionContextId) this.widget = null;
        } else if (method === "Target.attachedToTarget") {
            // it may go away again before it answers; a widget that never comes shows in waitFor()
            this.prepare(params.sessionId, params.targetInfo.type === "iframe").catch(() => {});
        }
    }

    /** Has a session tell where the widget runs, when it holds a page, and lets it go on if it waits for that. */
    async prepare(sessionId, isPage = true) {
        const ready = [];
        if (isPage) {
            // once per session: a script added again would run twice on the next load
            ready.push(this.send("Page.enable", {}, sessionId), this.send("Page.addScriptToEvaluateOnNewDocument", { source: this.script }, sessionId), this.send("Runtime.enable", {}, sessionId));
        }
        if (sessionId) ready.push(this.send("Runtime.runIfWaitingForDebugger", {}, sessionId));
        await Promise.all(ready);
    }

    /** Sends a command to the page, or to the devtools session `sessionId`. */
    send(method, params = {}, sessionId = undefined) {
        if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error("the browser closed the tab"));
        const id = ++this.nextId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify({ id, method, params, sessionId }));
        });
    }

    /** Sends a command about the process that runs the widget. */
    sendToWidget(method, params = {}) {
        if (!this.widget) throw new Error("the widget is not there");
        return this.send(method, params, this.widget.sessionId);
    }

    /** Runs `expression` in the widget and returns its value; with `awaitPromise`, waits for its promise. */
    async eval(expression, awaitPromise = false) {
        const r = await this.sendToWidget("Runtime.evaluate", { expression, awaitPromise, returnByValue: true, contextId: this.widget?.contextId });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    }

    /** Loads the page again. The widget is there once waitFor() finds something in it. */
    async reload() {
        this.widget = null;
        await this.send("Page.reload");
    }

    /** Waits until `expression` is true in the widget. */
    async waitFor(expression, timeout) {
        for (const start = Date.now(); ; ) {
            // an iframe starts with an empty page, which goes away under the question
            if (this.widget && (await this.eval(expression).catch(() => false))) return;
            if (Date.now() - start > timeout) throw new Error(this.widget ? "timed out waiting for " + expression : "found no widget in the page");
            await new Promise((r) => setTimeout(r, 250));
        }
    }

    /** One finger goes through `places` (two or three, in CSS pixels) in straight lines at `speed` pixels a second, and lets go on the way. The browser moves it, once for each refresh. */
    async swipe(places, speed) {
        const [from, turn, end = turn] = places.map((place) => place.map(Math.round));
        const [xDistance, yDistance] = [turn[0] - from[0], turn[1] - from[1]];
        // how far it goes the other way after that
        const [xOverscroll, yOverscroll] = [turn[0] - end[0], turn[1] - end[1]];
        await this.send("Input.synthesizeScrollGesture", { x: from[0], y: from[1], xDistance, yDistance, xOverscroll, yOverscroll, speed: Math.round(speed), preventFling: false, gestureSourceType: "touch" });
    }

    /** Two fingers around `place` spread (`scale` above 1) or close, at `speed` pixels a second. */
    async pinch([x, y], scale, speed) {
        await this.send("Input.synthesizePinchGesture", { x: Math.round(x), y: Math.round(y), scaleFactor: scale, relativeSpeed: Math.round(speed), gestureSourceType: "touch" });
    }

    /** Fingers on the screen at `points`, in CSS pixels. */
    touch(type, points = []) {
        return this.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
    }

    /** Taps the button whose text starts with `text`, the way a finger would. */
    async tapText(text) {
        const point = await this.eval(`(() => {
            const el = [...document.querySelectorAll("button")].find(b => b.textContent.trim().startsWith(${JSON.stringify(text)}) && !b.disabled);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return [r.left + r.width / 2, r.top + r.height / 2];
        })()`);
        if (!point) throw new Error(`no button "${text}"`);
        await this.touch("touchStart", [point]);
        await this.touch("touchEnd");
    }

    close() {
        this.ws.close();
    }
}
