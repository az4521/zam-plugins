import { describe, it, expect } from "vitest";
import {
    DAY_MS,
    GRACE_MS,
    FIRST_DAY,
    dayOf,
    dayStart,
    msToReset,
    dailyNumber,
    dayLabel,
    worldOf,
    counts,
    graceOpen,
    formatCountdown,
    starsFor,
    validDaily,
    parseDailyLaunch,
    createStore,
    topPerLevel,
    dailyCaption,
    localpart, practiceDays } from "./daily.js";

const D = FIRST_DAY; // 28 December 2026
const T = [
    [1, 50, 100],
    [1, 40, 90],
    [1, 30, 80],
];
const ev = (sender, ts, best, day = D) => ({ type: "moe.crafty.apoplecticavians.daily", sender, origin_server_ts: ts, content: { v: 1, day, best } });
const mid = (day) => dayStart(day) + DAY_MS / 2;

describe("practice days", () => {
    it("lists past days only, newest first, and never today's levels in disguise", () => {
        expect(practiceDays(FIRST_DAY, 366)).toEqual([]);
        expect(practiceDays(FIRST_DAY + 2, 366)).toEqual([FIRST_DAY + 1, FIRST_DAY]);
        const today = FIRST_DAY + 800;
        const days = practiceDays(today, 366);
        expect(days.length).toBe(365);
        expect(days.some((x) => (today - x) % 366 === 0)).toBe(false);
    });
});

describe("final results", () => {
    it("can leave out scores that never reached the room", () => {
        const s = createStore();
        const T = [[1, 2, 3], [1, 2, 3], [1, 2, 3]];
        const ts = dayStart(FIRST_DAY) + 1000;
        s.ingest({ sender: "@a:x", origin_server_ts: ts, content: { v: 1, day: FIRST_DAY, best: [5, 0, 0] } });
        s.ingest({ sender: "@a:x", origin_server_ts: ts + 1, content: { v: 1, day: FIRST_DAY, best: [9, 0, 0] } }, true);
        s.ingest({ sender: "@b:x", origin_server_ts: ts, content: { v: 1, day: FIRST_DAY, best: [7, 0, 0] } }, true);
        expect(s.standings(FIRST_DAY, T).map((r) => r.total)).toEqual([9, 7]);
        expect(s.standings(FIRST_DAY, T, false).map((r) => [r.sender, r.total])).toEqual([["@a:x", 5]]);
    });
});

describe("day clock", () => {
    it("starts on 28 December 2026 UTC", () => {
        expect(dayLabel(FIRST_DAY)).toBe("28 December");
        expect(dailyNumber(FIRST_DAY)).toBe(1);
        expect(dailyNumber(FIRST_DAY + 4)).toBe(5);
        expect(dayStart(FIRST_DAY)).toBe(Date.UTC(2026, 11, 28));
    });
    it("splits time at UTC midnight", () => {
        expect(dayOf(Date.UTC(2026, 11, 28, 23, 59, 59, 999))).toBe(D);
        expect(dayOf(Date.UTC(2026, 11, 29, 0, 0, 0, 0))).toBe(D + 1);
    });
    it("counts down to the next UTC midnight", () => {
        expect(msToReset(Date.UTC(2026, 11, 28, 0, 0, 0))).toBe(DAY_MS);
        expect(msToReset(Date.UTC(2026, 11, 28, 23, 59, 59, 500))).toBe(500);
        expect(msToReset(Date.UTC(2026, 11, 28, 19, 0, 0))).toBe(5 * 3600000);
    });
    it("labels days in UTC", () => {
        expect(dayLabel(D + 3)).toBe("31 December");
        expect(dayLabel(D + 4)).toBe("1 January");
    });
    it("uses all three worlds each day", () => {
        for (let day = D; day < D + 10; day++) {
            const seen = new Set([0, 1, 2].map((s) => worldOf(day, s)));
            expect(seen.size).toBe(3);
        }
        expect(worldOf(D, 0)).toBe(worldOf(D, 0));
        for (let day = D - 4; day < D; day++) {
            for (let s = 0; s < 3; s++) expect([0, 1, 2]).toContain(worldOf(day, s));
        }
    });
});

describe("counts and grace", () => {
    it("accepts the day and the grace on both ends", () => {
        expect(counts(D, dayStart(D))).toBe(true);
        expect(counts(D, dayStart(D) - GRACE_MS)).toBe(true);
        expect(counts(D, dayStart(D + 1) + GRACE_MS)).toBe(true);
        expect(counts(D, dayStart(D) - GRACE_MS - 1)).toBe(false);
        expect(counts(D, dayStart(D + 1) + GRACE_MS + 1)).toBe(false);
    });
    it("rejects a day's event posted in a later day", () => {
        expect(counts(D, dayStart(D + 1) + 60000)).toBe(true);
        expect(counts(D, dayStart(D + 2) + 60000)).toBe(false);
    });
    it("says whether results can still change", () => {
        expect(graceOpen(D, dayStart(D + 1) + GRACE_MS - 1)).toBe(true);
        expect(graceOpen(D, dayStart(D + 1) + GRACE_MS)).toBe(false);
    });
});

describe("formatting", () => {
    it("writes the countdown", () => {
        expect(formatCountdown(5 * 3600000 + 12 * 60000 + 30000)).toBe("5h 12m");
        expect(formatCountdown(42 * 60000)).toBe("42m");
        expect(formatCountdown(30000)).toBe("under a minute");
    });
    it("counts stars from thresholds", () => {
        expect(starsFor(0, [1, 50, 100])).toBe(0);
        expect(starsFor(1, [1, 50, 100])).toBe(1);
        expect(starsFor(49, [1, 50, 100])).toBe(1);
        expect(starsFor(50, [1, 50, 100])).toBe(2);
        expect(starsFor(100, [1, 50, 100])).toBe(3);
        expect(starsFor(999, [1, 50, 100])).toBe(3);
    });
    it("reads the local part of an id", () => {
        expect(localpart("@alice:example.org")).toBe("alice");
        expect(localpart("")).toBe("Player");
    });
});

describe("validDaily", () => {
    it("returns a clean object", () => {
        expect(validDaily({ v: 1, day: D, best: [5, 0, 7], stars: [3, 3, 3], total: 999 })).toEqual({ day: D, best: [5, 0, 7] });
    });
    it("rejects bad content", () => {
        const bad = [
            null,
            "x",
            {},
            { v: 2, day: D, best: [1, 1, 1] },
            { v: 1, day: D + 0.5, best: [1, 1, 1] },
            { v: 1, day: D - 1, best: [1, 1, 1] },
            { v: 1, day: D, best: [1, 1] },
            { v: 1, day: D, best: "abc" },
            { v: 1, day: D, best: [1.5, 0, 0] },
            { v: 1, day: D, best: [-1, 0, 0] },
            { v: 1, day: D, best: [400001, 0, 0] },
            { v: 1, day: D, best: [NaN, 0, 0] },
            { v: 1, day: D, best: ["1", 0, 0] },
        ];
        for (const c of bad) expect(validDaily(c)).toBeNull();
        expect(validDaily({ v: 1, day: D, best: [400000, 0, 0] })).not.toBeNull();
    });
});

describe("parseDailyLaunch", () => {
    it("accepts whole days up to today", () => {
        expect(parseDailyLaunch({ daily: D }, D + 1)).toBe(D);
        expect(parseDailyLaunch({ daily: D + 1 }, D + 1)).toBe(D + 1);
    });
    it("rejects everything else", () => {
        expect(parseDailyLaunch({ daily: D + 2 }, D + 1)).toBe(0);
        expect(parseDailyLaunch({ daily: D - 1 }, D + 1)).toBe(0);
        expect(parseDailyLaunch({ daily: "5" }, D + 1)).toBe(0);
        expect(parseDailyLaunch({ daily: 1.5 }, D + 1)).toBe(0);
        expect(parseDailyLaunch({ level: 3 }, D + 1)).toBe(0);
        expect(parseDailyLaunch(null, D)).toBe(0);
        expect(parseDailyLaunch("daily", D)).toBe(0);
    });
});

describe("store", () => {
    it("ranks by total, then the earlier rise, then sender", () => {
        const s = createStore();
        s.ingest(ev("@b:x", mid(D), [60, 0, 0]));
        s.ingest(ev("@a:x", mid(D) + 1000, [60, 0, 0]));
        s.ingest(ev("@c:x", mid(D) + 2000, [100, 0, 0]));
        const rows = s.standings(D, T);
        expect(rows.map((r) => r.sender)).toEqual(["@c:x", "@b:x", "@a:x"]);
        expect(rows[0].total).toBe(100);
        expect(rows[1].rank).toBe(2);
        expect(rows[2].rank).toBe(2);
    });
    it("uses sender id when totals and rises are equal", () => {
        const s = createStore();
        s.ingest(ev("@z:x", mid(D), [10, 0, 0]));
        s.ingest(ev("@m:x", mid(D), [10, 0, 0]));
        expect(s.standings(D, T).map((r) => r.sender)).toEqual(["@m:x", "@z:x"]);
    });
    it("shares a rank between equal totals", () => {
        const s = createStore();
        s.ingest(ev("@a:x", mid(D), [10, 0, 0]));
        s.ingest(ev("@b:x", mid(D) + 1, [10, 0, 0]));
        s.ingest(ev("@c:x", mid(D) + 2, [5, 0, 0]));
        expect(s.standings(D, T).map((r) => r.rank)).toEqual([1, 1, 3]);
    });
    it("keeps the per-level max and ignores the order of events", () => {
        const a = ev("@p:x", mid(D), [30, 10, 0]);
        const b = ev("@p:x", mid(D) + 5000, [5, 40, 0]);
        const c = ev("@p:x", mid(D) + 9000, [0, 0, 9]);
        const one = createStore();
        [a, b, c].forEach((e) => one.ingest(e));
        const two = createStore();
        [c, b, a].forEach((e) => two.ingest(e));
        expect(one.bestOf(D, "@p:x")).toEqual([30, 40, 9]);
        expect(two.standings(D, T)).toEqual(one.standings(D, T));
        expect(one.standings(D, T)[0].total).toBe(79);
    });
    it("takes the rise time from the event order by time, not arrival", () => {
        const early = ev("@p:x", mid(D) + 1000, [50, 0, 0]);
        const late = ev("@p:x", mid(D) + 2000, [50, 30, 0]);
        const s1 = createStore();
        s1.ingest(late);
        s1.ingest(early);
        const s2 = createStore();
        s2.ingest(early);
        s2.ingest(late);
        expect(s1.standings(D, T)[0].ts).toBe(mid(D) + 2000);
        expect(s2.standings(D, T)[0].ts).toBe(mid(D) + 2000);
    });
    it("keeps a local entry out of the room's own best", () => {
        const s = createStore();
        s.ingest(ev("@p:x", mid(D), [20, 0, 0]));
        s.ingest({ sender: "@p:x", origin_server_ts: dayStart(D + 1) - 1, content: { v: 1, day: D, best: [0, 90, 0] } }, true);
        expect(s.bestOf(D, "@p:x")).toEqual([20, 0, 0]);
        expect(s.standings(D, T)[0].total).toBe(110);
        expect(s.standings(D, T)[0].best).toEqual([20, 90, 0]);
    });
    it("ignores duplicates", () => {
        const s = createStore();
        const e = ev("@p:x", mid(D), [20, 0, 0]);
        expect(s.ingest(e)).toBe(true);
        expect(s.ingest({ ...e })).toBe(false);
        expect(s.standings(D, T)[0].total).toBe(20);
    });
    it("rejects late and early timestamps", () => {
        const s = createStore();
        expect(s.ingest(ev("@p:x", dayStart(D) - GRACE_MS - 1, [9, 0, 0]))).toBe(false);
        expect(s.ingest(ev("@p:x", dayStart(D + 1) + GRACE_MS + 1, [9, 0, 0]))).toBe(false);
        expect(s.ingest(ev("@p:x", dayStart(D + 1) + 5 * 60000, [9, 0, 0]))).toBe(true);
        expect(s.ingest(ev("@q:x", dayStart(D) - 5 * 60000, [9, 0, 0]))).toBe(true);
        expect(s.standings(D, T).length).toBe(2);
    });
    it("rejects bad content and missing senders", () => {
        const s = createStore();
        expect(s.ingest({ sender: "@p:x", origin_server_ts: mid(D), content: { v: 1, day: D, best: [1, 2] } })).toBe(false);
        expect(s.ingest({ origin_server_ts: mid(D), content: { v: 1, day: D, best: [1, 2, 3] } })).toBe(false);
        expect(s.ingest({ sender: "", origin_server_ts: mid(D), content: { v: 1, day: D, best: [1, 2, 3] } })).toBe(false);
        expect(s.ingest({ sender: "@p:x", origin_server_ts: "later", content: { v: 1, day: D, best: [1, 2, 3] } })).toBe(false);
        expect(s.ingest(null)).toBe(false);
        expect(s.standings(D, T)).toEqual([]);
    });
    it("never trusts stars or totals in the event", () => {
        const s = createStore();
        s.ingest({ sender: "@p:x", origin_server_ts: mid(D), content: { v: 1, day: D, best: [0, 0, 0], stars: [3, 3, 3], total: 999999 } });
        const rows = s.standings(D, T);
        expect(rows[0].total).toBe(0);
        expect(rows[0].stars).toBe(0);
    });
    it("counts stars from the thresholds", () => {
        const s = createStore();
        s.ingest(ev("@p:x", mid(D), [100, 45, 1]));
        const row = s.standings(D, T)[0];
        expect(row.stars).toBe(3 + 2 + 1);
    });
    it("keeps days apart and handles the day roll-over", () => {
        const s = createStore();
        s.ingest(ev("@p:x", mid(D), [70, 0, 0], D));
        s.ingest(ev("@p:x", mid(D + 1), [5, 0, 0], D + 1));
        expect(s.standings(D, T)[0].total).toBe(70);
        expect(s.standings(D + 1, T)[0].total).toBe(5);
        expect(s.standings(D + 2, T)).toEqual([]);
        expect(s.senderIds(D)).toEqual(["@p:x"]);
    });
    it("counts a late finish for the day it began", () => {
        const s = createStore();
        expect(s.ingest(ev("@p:x", dayStart(D + 1) + 60000, [70, 0, 0], D))).toBe(true);
        expect(s.standings(D, T)[0].total).toBe(70);
        expect(s.standings(D + 1, T)).toEqual([]);
    });
});

describe("topPerLevel", () => {
    it("picks the best per level and skips levels nobody cleared", () => {
        const s = createStore();
        s.ingest(ev("@a:x", mid(D), [10, 0, 0]));
        s.ingest(ev("@b:x", mid(D) + 1, [20, 0, 0]));
        const top = topPerLevel(s.standings(D, T));
        expect(top[0].sender).toBe("@b:x");
        expect(top[1]).toBeNull();
        expect(top[2]).toBeNull();
    });
});

describe("dailyCaption", () => {
    it("lists five ranked lines and the rest", () => {
        const s = createStore();
        for (let i = 0; i < 7; i++) s.ingest(ev("@user" + i + ":x", mid(D) + i, [1000 * (10 - i), 0, 0]));
        const text = dailyCaption(D, s.standings(D, T));
        const lines = text.split("\n");
        expect(lines[0]).toBe("Apoplectic Avians daily #1 (28 December)");
        expect(lines[1]).toBe("1. user0 10,000 (3/9 stars)");
        expect(lines[5]).toBe("5. user4 6,000 (3/9 stars)");
        expect(lines[6]).toBe("+ 2 more");
        expect(lines.length).toBe(7);
    });
    it("leaves out players with nothing cleared and shortens long names", () => {
        const s = createStore();
        s.ingest(ev("@" + "x".repeat(40) + ":x", mid(D), [50, 0, 0]));
        s.ingest(ev("@zero:x", mid(D), [0, 0, 0]));
        const lines = dailyCaption(D, s.standings(D, T)).split("\n");
        expect(lines.length).toBe(2);
        expect(lines[1]).toBe("1. " + "x".repeat(21) + "... 50 (2/9 stars)");
    });
});
