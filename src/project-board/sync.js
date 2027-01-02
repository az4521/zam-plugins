// Loading, sending and catching up on board events. The host is the ZamWidget client (or a fake
// in tests): it needs sendEvent, request, readEvents, readRelations, hasCapability and userId.
// Why reads go through m.relates_to, and why pings exist, is in src/project-board/README.md.
import { OP_TYPE, PING_TYPE, validateOp, fold } from "./core.js";

const CAP_CREATE = "org.matrix.msc2762.receive.state_event:m.room.create";
const PAGE = 100;
const MAX_PAGES = 200;
const PING_DELAY_MS = 700;
const LOAD_ALL_LIMIT = 5000;
const CATCH_UP_LIMIT = 1000;

export function createBoardSync(opts) {
    const host = opts.host;
    const onChange = opts.onChange || function () {};
    const now = opts.now || function () { return Date.now(); };

    const ops = new Map(); // event id -> clean op; an echo or a reread replaces the provisional copy
    // Events seen by a relations walk that finished: everything older than them is in `ops` too. Our
    // own sends and live events are not, since changes by others just before them may be missing.
    const settled = new Set();
    const pending = []; // unsent ops, overlaid last
    let seq = 0;
    let status = "loading";
    let root = null; // the room's m.room.create event id, when it could be found
    let useRelations = false; // whether the last relations read worked and relations have given events
    let loadingNow = false;
    let catchingUp = false;
    let catchAgain = false;
    let pingTimer = null;
    let queue = Promise.resolve();

    function newest() {
        let m = 0;
        for (const op of ops.values()) if (op.ts > m) m = op.ts;
        return m;
    }

    function board() {
        const all = Array.from(ops.values());
        const base = Math.max(now(), newest() + 1);
        pending.forEach(function (p, i) {
            all.push({ eventId: "pending:" + p.localId, sender: host.userId || "", ts: base + i, kind: p.kind, id: p.id, set: p.set });
        });
        const b = fold(all);
        return { columns: b.columns, cards: b.cards, unreadable: b.unreadable, status: status, pending: pending.length, useRelations: useRelations };
    }

    function emit() {
        onChange(board());
    }

    function ingest(events) {
        let n = 0;
        (Array.isArray(events) ? events : []).forEach(function (ev) {
            const op = validateOp(ev);
            if (!op) return;
            ops.set(op.eventId, op);
            n++;
        });
        return n;
    }

    async function findRoot() {
        if (host.hasCapability && !host.hasCapability(CAP_CREATE)) return null;
        // A failed read throws, so the load fails: carrying on without the root would send ops with no
        // relation, which a busy room loses later.
        const r = await host.request("org.matrix.msc2876.read_events", { type: "m.room.create", state_key: "" });
        const list = r && Array.isArray(r.events) ? r.events : [];
        for (const ev of list) {
            if (ev && ev.type === "m.room.create" && typeof ev.event_id === "string") return ev.event_id;
        }
        return null;
    }

    // Reads relation pages newest first, up to the first page holding a settled event. With none
    // settled (the first load, or after a walk that failed) that is every page, up to MAX_PAGES.
    // Resolves to false when relations have never given an event here. The board may be new, but
    // Tuwunel also answers with an empty list, not an error, when the room's create event was
    // backfilled, so the caller must read plain history too.
    async function walkRelations() {
        let from = null;
        const seen = [];
        for (let page = 0; page < MAX_PAGES; page++) {
            const r = await host.readRelations(root, OP_TYPE, from, PAGE);
            const chunk = r && Array.isArray(r.chunk) ? r.chunk : [];
            const hit = chunk.some(function (ev) {
                return ev && settled.has(ev.event_id);
            });
            ingest(chunk);
            for (const ev of chunk) if (ev && ev.event_id) seen.push(ev.event_id);
            emit();
            if (!r || !r.next || hit) break;
            from = r.next;
        }
        for (const id of seen) settled.add(id);
        return settled.size > 0;
    }

    async function loadAll() {
        try {
            root = await findRoot();
        } catch (_) {
            status = "error";
            emit();
            return false;
        }
        let relOk = false;
        if (root) {
            try {
                relOk = await walkRelations();
            } catch (_) {
                relOk = false;
            }
        }
        let loaded = relOk;
        try {
            ingest(await host.readEvents(OP_TYPE, relOk ? 200 : LOAD_ALL_LIMIT));
            loaded = true;
        } catch (_) {
            /* checked below */
        }
        useRelations = relOk;
        if (!loaded) {
            status = "error";
            emit();
            return false;
        }
        status = "ready";
        emit();
        return true;
    }

    /** Loads the board. Resolves to false when both reads failed, so the UI can offer Retry. */
    async function load() {
        loadingNow = true;
        status = "loading";
        emit();
        let ok = false;
        try {
            ok = await loadAll();
        } finally {
            loadingNow = false;
        }
        if (catchAgain) catchUp();
        return ok;
    }

    async function readNewest() {
        if (status === "error") {
            await load();
            return;
        }
        if (root) {
            try {
                useRelations = await walkRelations();
                if (useRelations) return;
            } catch (_) {
                useRelations = false; // plain history below; the next read tries relations again
            }
        }
        ingest(await host.readEvents(OP_TYPE, CATCH_UP_LIMIT));
        emit();
    }

    /** Rereads the newest board events. A call during a read schedules one more read. */
    async function catchUp() {
        if (catchingUp || loadingNow) {
            catchAgain = true;
            return;
        }
        catchingUp = true;
        try {
            do {
                catchAgain = false;
                try {
                    await readNewest();
                } catch (_) {
                    /* the next trigger tries again */
                }
            } while (catchAgain);
        } finally {
            catchingUp = false;
        }
    }

    /** Events pushed to the widget live: board ops that arrive are ingested, a ping triggers a catch-up. */
    function handleLive(ev) {
        if (!ev || typeof ev !== "object") return;
        if (ev.type === OP_TYPE) {
            if (ingest([ev])) emit();
        } else if (ev.type === PING_TYPE) {
            catchUp();
        }
    }

    function removePending(entry) {
        const i = pending.indexOf(entry);
        if (i !== -1) pending.splice(i, 1);
    }

    function schedulePing() {
        if (pingTimer) clearTimeout(pingTimer);
        pingTimer = setTimeout(function () {
            pingTimer = null;
            Promise.resolve()
                .then(function () {
                    return host.sendEvent(PING_TYPE, { v: 1 });
                })
                .catch(function () {});
        }, PING_DELAY_MS);
    }

    async function send(entry) {
        const content = { v: 1, kind: entry.kind, id: entry.id, set: entry.set };
        // Related even when relations could not be read just now, so the op stays findable.
        if (root) content["m.relates_to"] = { rel_type: OP_TYPE, event_id: root };
        let eventId = null;
        try {
            const r = await host.sendEvent(OP_TYPE, content);
            eventId = r && typeof r.event_id === "string" ? r.event_id : null;
            if (!eventId) throw new Error("no event id");
        } catch (_) {
            removePending(entry);
            emit();
            throw new Error("Could not save the change");
        }
        removePending(entry);
        ops.set(eventId, {
            eventId: eventId,
            sender: host.userId || "",
            ts: Math.max(now(), newest() + 1),
            kind: entry.kind,
            id: entry.id,
            set: entry.set,
        });
        emit();
        schedulePing();
        return { event_id: eventId };
    }

    /**
     * Sends one op (one at a time, in order). It shows at once as pending. Resolves to { event_id }
     * or rejects; on rejection the change is dropped from the board, so the caller can offer Retry.
     */
    function enqueue(kind, id, set) {
        const clean = validateOp({ type: OP_TYPE, sender: "", event_id: "local", origin_server_ts: 0, content: { v: 1, kind: kind, id: id, set: set } });
        if (!clean) return Promise.reject(new Error("Invalid change"));
        const entry = { localId: "l" + ++seq, kind: clean.kind, id: clean.id, set: clean.set };
        pending.push(entry);
        emit();
        const job = queue.then(function () {
            return send(entry);
        });
        queue = job.catch(function () {});
        return job;
    }

    return {
        load: load,
        catchUp: catchUp,
        enqueue: enqueue,
        handleLive: handleLive,
        board: board,
        rootId: function () {
            return root;
        },
        usesRelations: function () {
            return useRelations;
        },
    };
}
