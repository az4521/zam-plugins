import { describe, it, expect } from "vitest";
import { OP_TYPE, DEFAULT_COLUMNS, isRank, rankBetween, defaultRank, validateOp, fold } from "./core.js";

// Small deterministic PRNG so failures reproduce.
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

const ev = (eventId, ts, sender, content) => ({ type: OP_TYPE, event_id: eventId, sender, origin_server_ts: ts, content });
const op = (eventId, ts, sender, kind, id, set) => validateOp(ev(eventId, ts, sender, { v: 1, kind, id, set }));

describe("rankBetween", () => {
    it("returns a valid rank strictly between two ranks", () => {
        const r = rankBetween("1", "2");
        expect(isRank(r)).toBe(true);
        expect(r > "1" && r < "2").toBe(true);
    });

    it("handles open ends", () => {
        const first = rankBetween(null, null);
        expect(isRank(first)).toBe(true);
        expect(rankBetween(null, "1") < "1").toBe(true);
        expect(rankBetween("5", null) > "5").toBe(true);
    });

    it("never ends in 0 and is always valid", () => {
        const rand = rng(7);
        for (let i = 0; i < 2000; i++) {
            const a = rand() < 0.2 ? null : Math.floor(rand() * 1e9).toString(36);
            const b = rand() < 0.2 ? null : Math.floor(rand() * 1e9).toString(36);
            const r = rankBetween(a, b);
            expect(isRank(r)).toBe(true);
        }
    });

    it("keeps order for random pairs", () => {
        const rand = rng(11);
        for (let i = 0; i < 2000; i++) {
            const x = Math.floor(rand() * 1e9).toString(36) + "1";
            const y = Math.floor(rand() * 1e9).toString(36) + "1";
            if (x === y) continue;
            const lo = x < y ? x : y;
            const hi = x < y ? y : x;
            const r = rankBetween(lo, hi);
            expect(r > lo && r < hi).toBe(true);
        }
    });

    // Repeated inserts at one spot: the list stays sorted and ranks stay short enough to be valid.
    function stress(makeNext) {
        const list = ["1", "2"];
        let maxLen = 0;
        for (let i = 0; i < 600; i++) {
            const at = makeNext(list.length);
            const r = rankBetween(list[at.lo] ?? null, list[at.hi] ?? null);
            list.splice(at.hi, 0, r);
            maxLen = Math.max(maxLen, r.length);
        }
        for (let i = 1; i < list.length; i++) expect(list[i - 1] < list[i]).toBe(true);
        expect(maxLen).toBeLessThanOrEqual(200);
    }
    it("survives hundreds of inserts at the start", () => {
        stress(() => ({ lo: -1, hi: 0 }));
    });
    it("survives hundreds of inserts at the end", () => {
        stress((n) => ({ lo: n - 1, hi: n }));
    });
    it("survives hundreds of inserts in the middle", () => {
        stress((n) => ({ lo: 0, hi: 1 }));
    });

    it("tolerates equal and out-of-order neighbours", () => {
        const eq = rankBetween("4", "4");
        expect(isRank(eq) && eq > "4").toBe(true);
        const swapped = rankBetween("5", "3");
        expect(swapped > "3" && swapped < "5").toBe(true);
        expect(isRank(rankBetween("bad!", "3"))).toBe(true);
    });

    it("sorts after default-ranked cards and moves between them", () => {
        const a = defaultRank(1700000000000);
        const b = defaultRank(1700000005000);
        expect(isRank(a) && isRank(b) && a < b).toBe(true);
        const after = rankBetween(b, null);
        expect(after > b).toBe(true);
        const between = rankBetween(a, b);
        expect(between > a && between < b).toBe(true);
        expect(isRank(between)).toBe(true);
    });
});

describe("validateOp", () => {
    it("accepts a clean card op", () => {
        const o = op("$1", 5, "@a:x", "card", "k1", { title: "  Hello ", col: "todo", rank: "1a" });
        expect(o.set).toEqual({ title: "Hello", col: "todo", rank: "1a" });
        expect(o.ts).toBe(5);
    });

    it("rejects wrong version, kind and ids", () => {
        expect(validateOp(ev("$1", 1, "@a", { v: 2, kind: "card", id: "k", set: {} }))).toBeNull();
        expect(validateOp(ev("$1", 1, "@a", { v: 1, kind: "other", id: "k", set: {} }))).toBeNull();
        expect(validateOp(ev("$1", 1, "@a", { v: 1, kind: "card", id: "a b", set: {} }))).toBeNull();
        expect(validateOp({ type: "m.room.message", event_id: "$1", content: { v: 1 } })).toBeNull();
    });

    it("drops wrong-typed and unknown fields and clamps lengths", () => {
        const long = "x".repeat(500);
        const o = op("$2", 1, "@a", "card", "k2", {
            title: long,
            desc: 7,
            type: "epic",
            prio: "urgent",
            rank: "0",
            col: "bad id!",
            labels: ["ok", 3, "y".repeat(40), "ok", "a", "b", "c", "d", "e", "f", "g"],
            extra: "ignored",
            deleted: "yes",
        });
        expect(o.set.title.length).toBe(200);
        expect(o.set.desc).toBeUndefined();
        expect(o.set.type).toBeUndefined();
        expect(o.set.prio).toBeUndefined();
        expect(o.set.rank).toBeUndefined();
        expect(o.set.col).toBeUndefined();
        expect(o.set.extra).toBeUndefined();
        expect(o.set.deleted).toBeUndefined();
        expect(o.set.labels.length).toBeLessThanOrEqual(8);
        expect(o.set.labels.every((l) => typeof l === "string" && l.length <= 24)).toBe(true);
    });

    it("keeps __proto__ and constructor harmless", () => {
        const raw = JSON.parse('{"v":1,"kind":"card","id":"__proto__","set":{"__proto__":{"title":"evil"},"constructor":"x","title":"Fine"}}');
        const o = validateOp(ev("$3", 2, "@a", raw));
        expect(o.id).toBe("__proto__");
        expect(Object.keys(o.set)).toEqual(["title"]);
        const board = fold([o]);
        expect(board.cards.map((c) => c.title)).toEqual(["Fine"]);
        expect(Object.getPrototypeOf(board.cards[0])).toBe(Object.prototype);
        const other = fold([op("$4", 3, "@b", "card", "constructor", { title: "Ctor" })]);
        expect(other.cards.map((c) => c.id)).toEqual(["constructor"]);
    });

    it("treats a float timestamp as 0 and never passes floats through", () => {
        const o = validateOp(ev("$5", 12.5, "@a", { v: 1, kind: "card", id: "k5", set: { title: "T" } }));
        expect(o.ts).toBe(0);
    });
});

describe("fold", () => {
    it("shows the default columns with no events", () => {
        const b = fold([]);
        expect(b.columns.map((c) => c.id)).toEqual(DEFAULT_COLUMNS.map((c) => c.id));
        expect(b.cards).toEqual([]);
        expect(b.unreadable).toBe(0);
    });

    it("converges whatever order the ops arrive in", () => {
        const ops = [
            op("$a", 10, "@a", "card", "k1", { title: "One", col: "todo", rank: "1" }),
            op("$b", 11, "@b", "card", "k1", { desc: "details" }),
            op("$c", 12, "@c", "card", "k1", { col: "doing", rank: "2" }),
            op("$d", 9, "@d", "card", "k1", { title: "Old title" }),
            op("$e", 13, "@e", "card", "k2", { title: "Two", col: "todo", rank: "3" }),
            op("$f", 14, "@f", "column", "ideas", { name: "Ideas", rank: "3m" }),
            op("$g", 15, "@g", "card", "k2", { deleted: true }),
            op("$h", 16, "@h", "card", "k2", { deleted: false }),
        ];
        const reference = JSON.stringify(fold(ops));
        const rand = rng(3);
        for (let t = 0; t < 50; t++) {
            const shuffled = ops.slice();
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(rand() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            expect(JSON.stringify(fold(shuffled))).toBe(reference);
        }
        const b = fold(ops);
        expect(b.cards.find((c) => c.id === "k1").title).toBe("One");
        expect(b.cards.find((c) => c.id === "k1").col).toBe("doing");
        expect(b.cards.find((c) => c.id === "k1").createdAt).toBe(9);
        expect(b.cards.find((c) => c.id === "k1").updatedBy).toBe("@c");
    });

    it("keeps concurrent edits to different fields", () => {
        const b = fold([
            op("$1", 10, "@a", "card", "k", { title: "Base", col: "todo", rank: "1" }),
            op("$2", 20, "@a", "card", "k", { title: "Renamed" }),
            op("$3", 20, "@b", "card", "k", { desc: "Written by Bea" }),
        ]);
        const c = b.cards[0];
        expect(c.title).toBe("Renamed");
        expect(c.desc).toBe("Written by Bea");
    });

    it("lets the later write win on the same field, ties broken by event id", () => {
        const b = fold([
            op("$1", 10, "@a", "card", "k", { title: "Base", col: "todo", rank: "1" }),
            op("$2", 20, "@a", "card", "k", { title: "Early" }),
            op("$3", 20, "@b", "card", "k", { title: "Tie winner" }),
        ]);
        expect(b.cards[0].title).toBe("Tie winner");
    });

    it("counts cards without a known title as unreadable", () => {
        const b = fold([op("$1", 10, "@a", "card", "k", { desc: "no title here", col: "todo", rank: "1" })]);
        expect(b.cards).toEqual([]);
        expect(b.unreadable).toBe(1);
    });

    it("shows a card whose column is missing or deleted in the first column", () => {
        const b = fold([
            op("$1", 10, "@a", "card", "k", { title: "Lost", col: "nowhere", rank: "1" }),
            op("$2", 11, "@a", "column", "todo", { deleted: true }),
            op("$3", 12, "@a", "card", "m", { title: "Stranded", col: "todo", rank: "2" }),
        ]);
        expect(b.cards.map((c) => c.col)).toEqual(["backlog", "backlog"]);
    });

    it("gives cards with no rank a default rank from their creation time, last in the column", () => {
        const b = fold([
            op("$1", 1000, "@a", "card", "old", { title: "Old", col: "todo" }),
            op("$2", 2000, "@a", "card", "new", { title: "New", col: "todo" }),
            op("$3", 500, "@a", "card", "ranked", { title: "Ranked", col: "todo", rank: "1" }),
        ]);
        expect(b.cards.map((c) => c.id)).toEqual(["ranked", "old", "new"]);
        const old = b.cards.find((c) => c.id === "old");
        expect(old.rank).toBe(defaultRank(1000));
        expect(isRank(old.rank)).toBe(true);
    });

    it("sorts by rank then id and excludes deleted columns", () => {
        const b = fold([
            op("$1", 1, "@a", "column", "ideas", { name: "Ideas", rank: "3m" }),
            op("$2", 2, "@a", "column", "todo", { deleted: true }),
            op("$3", 3, "@a", "card", "b", { title: "B", col: "backlog", rank: "5" }),
            op("$4", 4, "@a", "card", "a", { title: "A", col: "backlog", rank: "5" }),
        ]);
        expect(b.columns.map((c) => c.id)).toEqual(["backlog", "doing", "ideas", "review", "done"]);
        expect(b.cards.map((c) => c.id)).toEqual(["a", "b"]);
    });
});
