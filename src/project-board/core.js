// Pure board logic for the Project Board widget: op validation, fractional rank strings and the
// fold that turns the op log into the board. No DOM and no network, so it runs under vitest.
// The event format and why it is shaped this way are in src/project-board/README.md.

export const OP_TYPE = "moe.crafty.project_board";
export const PING_TYPE = "moe.crafty.project_board.ping";

export const ID_RE = /^[a-z0-9_-]{1,40}$/i;
const RANK_RE = /^[0-9a-z]{1,200}$/;
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

export const LIMITS = { title: 200, desc: 4000, name: 40, label: 24, labels: 8, user: 255, eventId: 255 };
export const TYPES = ["task", "bug", "feature"];
export const PRIOS = ["low", "normal", "high"];

// Built in: present with no events, so two people opening an empty board at once create no duplicates.
export const DEFAULT_COLUMNS = [
    { id: "backlog", name: "Backlog", rank: "1" },
    { id: "todo", name: "To do", rank: "2" },
    { id: "doing", name: "In progress", rank: "3" },
    { id: "review", name: "Review", rank: "4" },
    { id: "done", name: "Done", rank: "5" },
];

export function isRank(s) {
    return typeof s === "string" && RANK_RE.test(s) && s.charAt(s.length - 1) !== "0";
}

/**
 * The rank of a card whose ops never set one (the chat plugin cannot see ranks). It comes from the
 * card's creation time, so such cards sort after the ranked ones in their column, oldest first.
 */
export function defaultRank(createdAt) {
    const ms = Number.isSafeInteger(createdAt) && createdAt >= 0 ? createdAt : 0;
    return "z" + ms.toString(36).padStart(9, "0") + "i";
}

// Fraction strings over base 36: "" is 0 and a null upper bound is unbounded above.
// Precondition: a < b (plain string order), or b is null. Each step either takes a digit strictly
// between the two bounds (the midpoint, so repeated inserts at one spot grow the string by about
// one character per five inserts) or follows a's digit and drops the upper bound.
function between(a, b) {
    let out = "";
    let upper = b;
    for (let i = 0; i < 10000; i++) {
        const da = i < a.length ? DIGITS.indexOf(a.charAt(i)) : 0;
        const db = upper === null ? BASE : i < upper.length ? DIGITS.indexOf(upper.charAt(i)) : 0;
        if (db - da >= 2) return out + DIGITS.charAt(Math.floor((da + db) / 2));
        if (db - da === 1) {
            out += DIGITS.charAt(da);
            upper = null;
        } else {
            out += DIGITS.charAt(da);
        }
    }
    // Not reached while the precondition holds; keep the result valid anyway.
    return out + "1";
}

/** A rank strictly between a and b. Either may be null. Invalid or out-of-order neighbours are tolerated. */
export function rankBetween(a, b) {
    let lo = isRank(a) ? a : null;
    let hi = isRank(b) ? b : null;
    if (lo !== null && hi !== null) {
        if (lo > hi) {
            const t = lo;
            lo = hi;
            hi = t;
        } else if (lo === hi) {
            return between(lo, null);
        }
    }
    return between(lo === null ? "" : lo, hi);
}

function plainText(v, max) {
    return typeof v === "string" ? v.slice(0, max) : undefined;
}

function cleanSet(kind, s) {
    const out = {};
    if (!s || typeof s !== "object" || Array.isArray(s)) return out;
    if (kind === "card") {
        if (typeof s.title === "string") {
            const t = s.title.trim().slice(0, LIMITS.title);
            if (t) out.title = t;
        }
        const desc = plainText(s.desc, LIMITS.desc);
        if (desc !== undefined) out.desc = desc;
        if (typeof s.col === "string" && ID_RE.test(s.col)) out.col = s.col;
        if (isRank(s.rank)) out.rank = s.rank;
        if (TYPES.indexOf(s.type) !== -1) out.type = s.type;
        if (PRIOS.indexOf(s.prio) !== -1) out.prio = s.prio;
        const assignee = plainText(s.assignee, LIMITS.user);
        if (assignee !== undefined) out.assignee = assignee;
        if (Array.isArray(s.labels)) {
            const labels = [];
            for (const raw of s.labels) {
                if (labels.length >= LIMITS.labels) break;
                if (typeof raw !== "string") continue;
                const l = raw.trim().slice(0, LIMITS.label);
                if (l && labels.indexOf(l) === -1) labels.push(l);
            }
            out.labels = labels;
        }
        if (typeof s.deleted === "boolean") out.deleted = s.deleted;
    } else {
        if (typeof s.name === "string") {
            const n = s.name.trim().slice(0, LIMITS.name);
            if (n) out.name = n;
        }
        if (isRank(s.rank)) out.rank = s.rank;
        if (typeof s.deleted === "boolean") out.deleted = s.deleted;
    }
    return out;
}

/** A clean op from a raw room event, or null. Content is from untrusted users: unknown or wrong-typed fields are dropped. */
export function validateOp(ev) {
    if (!ev || typeof ev !== "object" || ev.type !== OP_TYPE) return null;
    const c = ev.content;
    if (!c || typeof c !== "object" || c.v !== 1) return null;
    if (c.kind !== "card" && c.kind !== "column") return null;
    if (typeof c.id !== "string" || !ID_RE.test(c.id)) return null;
    if (typeof ev.event_id !== "string" || !ev.event_id || ev.event_id.length > LIMITS.eventId) return null;
    const sender = typeof ev.sender === "string" ? ev.sender.slice(0, LIMITS.user) : "";
    const ts = Number.isSafeInteger(ev.origin_server_ts) && ev.origin_server_ts >= 0 ? ev.origin_server_ts : 0;
    return { eventId: ev.event_id, sender: sender, ts: ts, kind: c.kind, id: c.id, set: cleanSet(c.kind, c.set) };
}

function later(a, b) {
    return a.ts > b.ts || (a.ts === b.ts && a.eventId > b.eventId);
}
function earlier(a, b) {
    return a.ts < b.ts || (a.ts === b.ts && a.eventId < b.eventId);
}
function byRankThenId(a, b) {
    if (a.rank !== b.rank) return a.rank < b.rank ? -1 : 1;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
}

/**
 * Folds clean ops (from validateOp, any order) into the board. Each field takes the op with the
 * greatest (ts, eventId), so the result does not depend on arrival order.
 * Returns { columns, cards, unreadable }: cards with no known title are counted in unreadable.
 */
export function fold(ops) {
    const cols = new Map();
    const cards = new Map();
    for (const d of DEFAULT_COLUMNS) {
        cols.set(d.id, {
            id: d.id,
            first: null,
            last: null,
            fields: new Map([
                ["name", { value: d.name, ts: -1, eventId: "" }],
                ["rank", { value: d.rank, ts: -1, eventId: "" }],
            ]),
        });
    }
    for (const op of ops) {
        if (!op || !op.set) continue;
        const map = op.kind === "card" ? cards : cols;
        let e = map.get(op.id);
        if (!e) {
            e = { id: op.id, first: null, last: null, fields: new Map() };
            map.set(op.id, e);
        }
        for (const key of Object.keys(op.set)) {
            const cur = e.fields.get(key);
            const cand = { value: op.set[key], ts: op.ts, eventId: op.eventId };
            if (!cur || later(cand, cur)) e.fields.set(key, cand);
        }
        const mark = { sender: op.sender, ts: op.ts, eventId: op.eventId };
        if (!e.first || earlier(mark, e.first)) e.first = mark;
        if (!e.last || later(mark, e.last)) e.last = mark;
    }
    const val = (e, key) => {
        const f = e.fields.get(key);
        return f ? f.value : undefined;
    };

    const columns = [];
    for (const e of cols.values()) {
        const name = val(e, "name");
        const rank = val(e, "rank");
        if (typeof name !== "string" || !name || !isRank(rank)) continue;
        if (val(e, "deleted") === true) continue;
        columns.push({ id: e.id, name: name, rank: rank });
    }
    columns.sort(byRankThenId);
    const colIds = new Set(columns.map((c) => c.id));
    const firstCol = columns.length ? columns[0].id : null;

    const list = [];
    let unreadable = 0;
    for (const e of cards.values()) {
        if (val(e, "deleted") === true) continue;
        const title = val(e, "title");
        if (typeof title !== "string" || !title) {
            unreadable++;
            continue;
        }
        const col = val(e, "col");
        const rank = val(e, "rank");
        const type = val(e, "type");
        const prio = val(e, "prio");
        const assignee = val(e, "assignee");
        const labels = val(e, "labels");
        const createdAt = e.first ? e.first.ts : 0;
        list.push({
            id: e.id,
            title: title,
            desc: typeof val(e, "desc") === "string" ? val(e, "desc") : "",
            col: colIds.has(col) ? col : firstCol,
            rank: isRank(rank) ? rank : defaultRank(createdAt),
            type: TYPES.indexOf(type) !== -1 ? type : "task",
            prio: PRIOS.indexOf(prio) !== -1 ? prio : "normal",
            assignee: typeof assignee === "string" ? assignee : "",
            labels: Array.isArray(labels) ? labels.slice(0, LIMITS.labels) : [],
            createdBy: e.first ? e.first.sender : "",
            createdAt: createdAt,
            updatedBy: e.last ? e.last.sender : "",
            updatedAt: e.last ? e.last.ts : 0,
        });
    }
    list.sort(byRankThenId);
    return { columns: columns, cards: list, unreadable: unreadable };
}
