import { describe, it, expect, vi, afterEach } from "vitest";
import { OP_TYPE, PING_TYPE } from "./core.js";
import { createBoardSync } from "./sync.js";

const CREATE_ID = "$create";

// An in-memory stand-in for the ZamWidget client. Like Zam, it lists an event's relations however
// old they are (newest first, paged), and it does not push related board events live.
function makeHost(opts = {}) {
    let clock = 1000;
    let n = 0;
    const store = [];
    const sent = [];
    const live = [];
    const calls = { relations: 0, readEvents: [] };
    if (!opts.noCreate) store.push({ type: "m.room.create", event_id: CREATE_ID, sender: "@owner:x", origin_server_ts: 1, state_key: "", content: {} });

    function addOp(kind, id, set, relate = true) {
        const content = { v: 1, kind, id, set };
        if (relate) content["m.relates_to"] = { rel_type: OP_TYPE, event_id: CREATE_ID };
        const e = { type: OP_TYPE, event_id: "$op" + ++n, sender: "@other:x", origin_server_ts: ++clock, content };
        store.push(e);
        return e;
    }

    const host = {
        userId: "@me:x",
        hasCapability: () => true,
        request: async (action, data) => {
            if (opts.failRead) throw new Error("refused");
            if (data.type === "m.room.create") return { events: store.filter((e) => e.type === "m.room.create") };
            return { events: [] };
        },
        readEvents: async (type, limit) => {
            calls.readEvents.push({ type, limit });
            if (opts.failRead) throw new Error("refused");
            return store.filter((e) => e.type === type).slice(-limit);
        },
        readRelations: async (eventId, relType, from, limit) => {
            calls.relations++;
            if (opts.failRelations || opts.failRead) throw new Error("refused");
            if (opts.emptyRelations) return { chunk: [], next: null };
            const list = store
                .filter((e) => e.content && e.content["m.relates_to"] && e.content["m.relates_to"].event_id === eventId && e.content["m.relates_to"].rel_type === relType)
                .sort((a, b) => b.origin_server_ts - a.origin_server_ts);
            const start = from ? Number(from.slice(1)) : 0;
            const chunk = list.slice(start, start + limit);
            const next = start + limit < list.length ? "o" + (start + limit) : null;
            return { chunk, next };
        },
        sendEvent: async (type, content) => {
            sent.push({ type, content });
            if (type === PING_TYPE) {
                live.push({ type });
                return { room_id: "!r", event_id: "$ping" + sent.length };
            }
            if (opts.failSend) throw new Error("send refused by host");
            const e = { type, event_id: "$me" + ++n, sender: "@me:x", origin_server_ts: ++clock, content };
            store.push(e);
            return { room_id: "!r", event_id: e.event_id };
        },
    };
    return { host, addOp, sent, calls, store, live };
}

function seed(fake, count) {
    for (let i = 0; i < count; i++) fake.addOp("card", "k" + i, { title: "Card " + i, col: "todo", rank: "r" + String(i).padStart(5, "0") });
}

function contentHasOnlyIntegers(value) {
    if (typeof value === "number") return Number.isInteger(value);
    if (Array.isArray(value)) return value.every(contentHasOnlyIntegers);
    if (value && typeof value === "object") return Object.values(value).every(contentHasOnlyIntegers);
    return true;
}

afterEach(() => {
    vi.useRealTimers();
});

describe("load", () => {
    it("reads every relation page and merges the reads", async () => {
        const fake = makeHost();
        seed(fake, 250);
        const snapshots = [];
        const sync = createBoardSync({ host: fake.host, onChange: (b) => snapshots.push(b) });
        expect(await sync.load()).toBe(true);
        const b = sync.board();
        expect(b.status).toBe("ready");
        expect(b.cards.length).toBe(250);
        expect(fake.calls.relations).toBe(3);
        expect(b.useRelations).toBe(true);
        expect(snapshots.length).toBeGreaterThan(3);
    });

    it("falls back to plain reads when there is no create event", async () => {
        const fake = makeHost({ noCreate: true });
        fake.addOp("card", "a", { title: "Plain", col: "todo", rank: "1" }, false);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(true);
        expect(fake.calls.relations).toBe(0);
        expect(fake.calls.readEvents).toEqual([{ type: OP_TYPE, limit: 5000 }]);
        expect(sync.board().cards.map((c) => c.title)).toEqual(["Plain"]);
    });

    it("falls back when relations are refused, still sends related ops, and recovers", async () => {
        const opts = { failRelations: true };
        const fake = makeHost(opts);
        seed(fake, 3);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(true);
        expect(sync.board().useRelations).toBe(false);
        await sync.enqueue("card", "z1", { title: "Sent plain", col: "backlog", rank: "9" });
        const sentCard = fake.sent.find((s) => s.type === OP_TYPE);
        expect(sentCard.content["m.relates_to"]).toEqual({ rel_type: OP_TYPE, event_id: CREATE_ID });
        opts.failRelations = false;
        await sync.catchUp();
        expect(sync.board().useRelations).toBe(true);
        expect(sync.board().cards.length).toBe(4);
    });

    it("reads plain history when the server lists no relations, as Tuwunel does for a backfilled create event", async () => {
        const fake = makeHost({ emptyRelations: true });
        seed(fake, 250);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(true);
        expect(sync.board().cards.length).toBe(250);
        expect(sync.board().useRelations).toBe(false);
        // Added by someone else, and no live event for it: Refresh finds it.
        fake.addOp("card", "late", { title: "Late", col: "todo", rank: "s" });
        await sync.catchUp();
        expect(sync.board().cards.some((c) => c.title === "Late")).toBe(true);
    });

    it("goes back to relations once a new board has its first card", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(true);
        expect(sync.board().useRelations).toBe(false);
        fake.addOp("card", "a", { title: "First", col: "todo", rank: "1" });
        await sync.catchUp();
        expect(sync.board().useRelations).toBe(true);
        const reads = fake.calls.readEvents.length;
        await sync.catchUp();
        expect(fake.calls.readEvents.length).toBe(reads);
    });

    it("fails the load when the create event cannot be read, rather than sending unrelated ops", async () => {
        const fake = makeHost();
        const request = fake.host.request;
        fake.host.request = async () => {
            throw new Error("offline");
        };
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(false);
        expect(sync.board().status).toBe("error");
        fake.host.request = request;
        expect(await sync.load()).toBe(true);
    });

    it("sends with m.relates_to to the create event when relations work", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        await sync.enqueue("card", "z2", { title: "Related", col: "backlog", rank: "9" });
        const sentCard = fake.sent.find((s) => s.type === OP_TYPE);
        expect(sentCard.content["m.relates_to"]).toEqual({ rel_type: OP_TYPE, event_id: CREATE_ID });
    });

    it("exposes an error state when both reads fail", async () => {
        const fake = makeHost({ failRead: true });
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        expect(await sync.load()).toBe(false);
        expect(sync.board().status).toBe("error");
        expect(sync.board().cards).toEqual([]);
    });
});

describe("catch-up after a ping", () => {
    it("reads only the newest page when it reaches known events", async () => {
        const fake = makeHost();
        seed(fake, 250);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        const before = fake.calls.relations;
        fake.addOp("card", "fresh", { title: "Fresh from a ping", col: "todo", rank: "zz" });
        sync.handleLive({ type: PING_TYPE, event_id: "$p", content: { v: 1 } });
        await sync.catchUp();
        expect(fake.calls.relations - before).toBe(1);
        expect(sync.board().cards.some((c) => c.title === "Fresh from a ping")).toBe(true);
    });

    it("does not stop at its own send when older changes were missed", async () => {
        const fake = makeHost();
        seed(fake, 5);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        for (let i = 0; i < 150; i++) fake.addOp("card", "m" + i, { title: "Missed " + i, col: "todo", rank: "s1" });
        await sync.enqueue("card", "own", { title: "Own", col: "todo", rank: "1" });
        await sync.catchUp();
        expect(sync.board().cards.length).toBe(156);
    });

    it("schedules one more read when a ping arrives during a read", async () => {
        const fake = makeHost();
        seed(fake, 5);
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        const before = fake.calls.relations;
        const first = sync.catchUp();
        fake.addOp("card", "late", { title: "Late", col: "todo", rank: "zz" });
        sync.handleLive({ type: PING_TYPE, event_id: "$p", content: { v: 1 } });
        await first;
        expect(fake.calls.relations - before).toBe(2);
        expect(sync.board().cards.some((c) => c.title === "Late")).toBe(true);
    });

    it("ingests board events that arrive live", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        sync.handleLive({ type: OP_TYPE, event_id: "$live", sender: "@x:y", origin_server_ts: 5, content: { v: 1, kind: "card", id: "lv", set: { title: "Live", col: "todo", rank: "1" } } });
        expect(sync.board().cards.map((c) => c.title)).toEqual(["Live"]);
    });
});

describe("sending", () => {
    it("shows a change at once, then keeps it when the echo and reread arrive", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        const job = sync.enqueue("card", "mine", { title: "Mine", col: "todo", rank: "1" });
        expect(sync.board().cards.map((c) => c.title)).toEqual(["Mine"]);
        expect(sync.board().pending).toBe(1);
        const { event_id } = await job;
        expect(sync.board().pending).toBe(0);
        expect(sync.board().cards.length).toBe(1);
        sync.handleLive({ type: OP_TYPE, event_id, sender: "@me:x", origin_server_ts: 9999, content: { v: 1, kind: "card", id: "mine", set: { title: "Mine" } } });
        expect(sync.board().cards.length).toBe(1);
    });

    it("rolls back a change the host refuses, and the caller can retry", async () => {
        const fake = makeHost({ failSend: true });
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        const job = sync.enqueue("card", "nope", { title: "Refused", col: "todo", rank: "1" });
        await expect(job).rejects.toThrow();
        expect(sync.board().cards).toEqual([]);
        expect(sync.board().pending).toBe(0);
    });

    it("sends one op at a time, in order", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        const jobs = ["a", "b", "c"].map((t, i) => sync.enqueue("card", "o" + i, { title: t, col: "todo", rank: "1" + i }));
        await Promise.all(jobs);
        const titles = fake.sent.filter((s) => s.type === OP_TYPE).map((s) => s.content.set.title);
        expect(titles).toEqual(["a", "b", "c"]);
    });

    it("pings once after a burst of sends", async () => {
        vi.useFakeTimers();
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        await sync.enqueue("card", "p1", { title: "One", col: "todo", rank: "1" });
        await sync.enqueue("card", "p2", { title: "Two", col: "todo", rank: "2" });
        expect(fake.live.length).toBe(0);
        await vi.advanceTimersByTimeAsync(800);
        expect(fake.live.length).toBe(1);
        const ping = fake.sent.find((s) => s.type === PING_TYPE);
        expect(ping.content).toEqual({ v: 1 });
    });

    it("sends only integers in every event it writes", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        await sync.enqueue("card", "ints", { title: "Ints", col: "todo", rank: "1", labels: ["a", "b"], deleted: false, desc: "x" });
        await sync.enqueue("column", "c1", { name: "Col", rank: "1m" });
        expect(fake.sent.length).toBeGreaterThan(0);
        for (const s of fake.sent) expect(contentHasOnlyIntegers(s.content)).toBe(true);
        expect(JSON.stringify(fake.sent.map((s) => s.content))).not.toMatch(/\d\.\d/);
    });

    it("rejects an op that validation cannot clean", async () => {
        const fake = makeHost();
        const sync = createBoardSync({ host: fake.host, onChange: () => {} });
        await sync.load();
        await expect(sync.enqueue("card", "bad id!", { title: "x" })).rejects.toThrow();
        expect(fake.sent.length).toBe(0);
    });
});
