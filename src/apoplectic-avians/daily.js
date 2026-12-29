// Daily mode rules: the day clock, the room score store and the share caption.
// Pure logic: no DOM and no clock. The caller passes every time in, in ms since the epoch.

export const DAY_MS = 86400000;
export const GRACE_MS = 10 * 60 * 1000; // a level finished this long after the reset still counts for its day
export const FIRST_DAY = Math.floor(Date.UTC(2026, 11, 28) / DAY_MS); // 28 December 2026, UTC
export const MAX_BEST = 400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SLOT_WORDS = ["Easy", "Medium", "Hard"];

export const dayOf = (ms) => Math.floor(ms / DAY_MS);
export const dayStart = (day) => day * DAY_MS;
export const msToReset = (ms) => dayStart(dayOf(ms) + 1) - ms;
export const dailyNumber = (day) => day - FIRST_DAY + 1;
export const slotWord = (slot) => SLOT_WORDS[slot] || "";
// Each day uses all three worlds, one per slot.
export const worldOf = (day, slot) => (((day + slot) % 3) + 3) % 3;

export function dayLabel(day) {
    const d = new Date(dayStart(day));
    return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
}

// True when a room event stamped ts may count for day (the window includes the grace time on both ends).
export function counts(day, ts) {
    return ts >= dayStart(day) - GRACE_MS && ts <= dayStart(day + 1) + GRACE_MS;
}

// True while the results of day can still change (the grace time after its end is not over).
export function graceOpen(day, ms) {
    return ms < dayStart(day + 1) + GRACE_MS;
}

// "5h 12m", "42m", or "under a minute".
export function formatCountdown(ms) {
    if (ms < 60000) return "under a minute";
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export const formatPoints = (n) => Number(n || 0).toLocaleString("en-US");

// Stars from the level's thresholds: thresholds[k] is the score for star k + 1, and thresholds[0] is 1.
export function starsFor(score, thresholds) {
    if (!(score > 0)) return 0;
    let n = 0;
    for (let k = 0; k < 3; k++) if (score >= thresholds[k]) n++;
    return Math.max(1, Math.min(3, n));
}

export function localpart(uid) {
    const s = String(uid || "").replace(/^@/, "").split(":")[0];
    return s || "Player";
}

// Days whose levels can be practised, newest first. Levels repeat after `cycle` days, so a day that would
// give away today's levels, or any older one, is left out.
export function practiceDays(today, cycle) {
    const out = [];
    for (let d = today - 1; d >= FIRST_DAY && d > today - cycle; d--) out.push(d);
    return out;
}

// The content of a daily room event, cleaned. Stars and totals in the event are never trusted.
export function validDaily(c) {
    if (!c || typeof c !== "object") return null;
    if (c.v !== 1 || !Number.isInteger(c.day) || c.day < FIRST_DAY) return null;
    const b = c.best;
    if (!Array.isArray(b) || b.length !== 3) return null;
    for (const v of b) if (!Number.isInteger(v) || v < 0 || v > MAX_BEST) return null;
    return { day: c.day, best: b.slice() };
}

// A launch from a share card: { daily: day } with a whole day that is not in the future.
export function parseDailyLaunch(o, today) {
    if (!o || typeof o !== "object" || !Number.isInteger(o.daily)) return 0;
    return o.daily >= FIRST_DAY && o.daily <= today ? o.daily : 0;
}

const sum3 = (a) => a[0] + a[1] + a[2];
const maxEach = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];

// Room scores for every day. Each (day, sender) keeps every accepted event, so the result does not depend
// on the order the events arrive in.
export function createStore() {
    const byDay = new Map(); // day -> Map(sender -> [{ ts, best, key }])

    // Returns true when the store changed. A local entry is this device's own best, placed in the
    // standings but not counted as a room event (see bestOf).
    function ingest(ev, local = false) {
        if (!ev || typeof ev.sender !== "string" || !ev.sender) return false;
        const v = validDaily(ev.content);
        if (!v) return false;
        const ts = Number(ev.origin_server_ts);
        if (!Number.isSafeInteger(ts) || !counts(v.day, ts)) return false;
        let senders = byDay.get(v.day);
        if (!senders) byDay.set(v.day, (senders = new Map()));
        let list = senders.get(ev.sender);
        if (!list) senders.set(ev.sender, (list = []));
        const key = (local ? "L" : "R") + ts + ":" + v.best.join(",");
        if (list.some((e) => e.key === key)) return false;
        list.push({ ts, best: v.best, key, local });
        return true;
    }

    // The per-level best one sender has in a day from room events only, zeros when none.
    function bestOf(day, sender) {
        let best = [0, 0, 0];
        const list = (byDay.get(day) || new Map()).get(sender) || [];
        for (const e of list) if (!e.local) best = maxEach(best, e.best);
        return best;
    }

    // Rows for a day, best total first. thresholds[i] is the stars list of level i.
    // withLocal false leaves out what never reached the room, so everyone sees the same final results.
    function standings(day, thresholds, withLocal = true) {
        const senders = byDay.get(day);
        if (!senders) return [];
        const rows = [];
        senders.forEach((list, sender) => {
            const ordered = list.filter((e) => withLocal || !e.local).sort((a, b) => a.ts - b.ts);
            if (!ordered.length) return;
            let cur = [0, 0, 0];
            let rise = ordered[0].ts;
            for (const e of ordered) {
                const next = maxEach(cur, e.best);
                if (sum3(next) > sum3(cur)) rise = e.ts;
                cur = next;
            }
            const stars = cur.reduce((n, s, i) => n + starsFor(s, thresholds[i]), 0);
            rows.push({ sender, best: cur, total: sum3(cur), stars, ts: rise });
        });
        rows.sort((a, b) => b.total - a.total || a.ts - b.ts || (a.sender < b.sender ? -1 : a.sender > b.sender ? 1 : 0));
        let prev = null;
        rows.forEach((r, i) => {
            r.rank = prev && prev.total === r.total ? prev.rank : i + 1;
            prev = r;
        });
        return rows;
    }

    // Senders with an event on this day, in no particular order.
    function senderIds(day) {
        return [...(byDay.get(day) || new Map()).keys()];
    }

    return { ingest, bestOf, standings, senderIds };
}

// For each level, the row with the highest best (first in rank order on a tie), or null when nobody cleared it.
export function topPerLevel(rows) {
    return [0, 1, 2].map((i) => {
        let top = null;
        for (const r of rows) if (r.best[i] > 0 && (!top || r.best[i] > top.best[i])) top = r;
        return top;
    });
}

// The share caption: the title, then up to limit ranked lines, then how many were left out.
export function dailyCaption(day, rows, limit = 5) {
    const lines = ["Apoplectic Avians daily #" + dailyNumber(day) + " (" + dayLabel(day) + ")"];
    const ranked = rows.filter((r) => r.total > 0);
    for (const r of ranked.slice(0, limit)) {
        lines.push(`${r.rank}. ${shortName(localpart(r.sender))} ${formatPoints(r.total)} (${r.stars}/9 stars)`);
    }
    if (ranked.length > limit) lines.push(`+ ${ranked.length - limit} more`);
    return lines.join("\n");
}

export function shortName(name, max = 24) {
    return name.length > max ? name.slice(0, max - 3) + "..." : name;
}
