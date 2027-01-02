// Project Board UI. Board data comes from sync.js; this file only draws it and sends changes.
// Rendering is keyed: columns and cards keep their DOM nodes, so a live change does not wipe focus,
// scroll positions, an open menu or half-typed text. Renders wait while a drag is in progress.
import { OP_TYPE, PING_TYPE, TYPES, PRIOS, rankBetween, defaultRank } from "./core.js";
import { createBoardSync } from "./sync.js";

const CAP_SEND = "org.matrix.msc2762.send.event:" + OP_TYPE;
const CAP_MEMBERS = "org.matrix.msc2762.receive.state_event:m.room.member";
const CAP_DOWNLOAD = "org.matrix.msc4039.download_file";
const NS = "http://www.w3.org/2000/svg";
const TYPE_LABEL = { task: "Task", bug: "Bug", feature: "Feature" };
const PRIO_LABEL = { low: "Low", high: "High" };
const FIELDS = ["title", "desc", "col", "type", "prio", "assignee", "labels"];

const $ = (id) => document.getElementById(id);

function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
        for (const k of Object.keys(attrs)) {
            if (k === "className") node.className = attrs[k];
            else node.setAttribute(k, attrs[k]);
        }
    }
    if (text !== undefined) node.textContent = text;
    return node;
}

const ICONS = {
    dots: ["M8 3.2v.01", "M8 8v.01", "M8 12.8v.01"],
    close: ["M4 4l8 8", "M12 4l-8 8"],
    left: ["M10 4L6 8l4 4"],
    right: ["M6 4l4 4-4 4"],
};
function icon(name) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "icon");
    for (const d of ICONS[name]) {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        svg.appendChild(p);
    }
    return svg;
}

function randomHex(bytes) {
    const a = new Uint8Array(bytes);
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < bytes; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
function newId(prefix) {
    return prefix + randomHex(8);
}

function localpart(userId) {
    return (
        String(userId || "")
            .replace(/^@/, "")
            .split(":")[0] || "someone"
    );
}
function sameValue(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}
function parseLabels(text) {
    const out = [];
    for (const raw of String(text || "").split(",")) {
        const l = raw.trim().slice(0, 24);
        if (l && out.indexOf(l) === -1 && out.length < 8) out.push(l);
    }
    return out;
}
function fmtTime(ts) {
    return ts ? new Date(ts).toLocaleString() : "an unknown time";
}
function snapshot(c) {
    return { title: c.title, desc: c.desc, col: c.col, type: c.type, prio: c.prio, assignee: c.assignee, labels: c.labels.slice() };
}

// ---- state ----
const me = ZamWidget.userId || "";
let canWrite = false;
let lastBoard = null;
const names = new Map(); // user -> display name (anyone seen in member state)
const joined = new Set(); // users who are in the room now
const avatarMxc = new Map(); // user -> mxc:// avatar
const avatarUrl = new Map(); // mxc -> blob: URL, or null while loading or after a failure
const filters = { q: "", type: "", who: "all" };
const colNodes = new Map();
const cardNodes = new Map();
let openMenu = null;
let dlg = null; // { id, isNew, base } while the card dialog is open

const board = $("board");
const addCol = { root: null, input: null };

function nameOf(userId) {
    return names.get(userId) || localpart(userId);
}

// ---- host requests ----
function takeMember(ev) {
    if (!ev || ev.type !== "m.room.member" || typeof ev.state_key !== "string") return false;
    const c = ev.content || {};
    const u = ev.state_key;
    const dn = typeof c.displayname === "string" ? c.displayname.trim().slice(0, 64) : "";
    if (dn) names.set(u, dn);
    else names.delete(u);
    if (c.membership === "join") joined.add(u);
    else joined.delete(u);
    const av = typeof c.avatar_url === "string" && c.avatar_url.indexOf("mxc://") === 0 ? c.avatar_url : "";
    if (av) avatarMxc.set(u, av);
    else avatarMxc.delete(u);
    return true;
}

function loadMembers() {
    if (!ZamWidget.hasCapability(CAP_MEMBERS)) return;
    ZamWidget.request("org.matrix.msc2876.read_events", { type: "m.room.member", state_key: true })
        .then(function (r) {
            (r && Array.isArray(r.events) ? r.events : []).forEach(takeMember);
            refreshNames();
        })
        .catch(function () {
            /* names fall back to the username */
        });
}

function loadAvatar(mxc) {
    if (avatarUrl.has(mxc) || !ZamWidget.hasCapability(CAP_DOWNLOAD)) return;
    avatarUrl.set(mxc, null);
    ZamWidget.request("org.matrix.msc4039.download_file", { content_uri: mxc })
        .then(function (r) {
            const f = r && r.file;
            if (!f) return;
            const blob = f instanceof Blob ? f : new Blob([f]);
            if (blob.size > 2 * 1024 * 1024) return;
            avatarUrl.set(mxc, URL.createObjectURL(blob));
            refreshNames();
        })
        .catch(function () {
            /* the initial stays */
        });
}

// ---- data sync ----
const sync = createBoardSync({
    host: ZamWidget,
    onChange: function (b) {
        lastBoard = b;
        renderAll();
    },
});

// ---- rendering ----
function setOptions(select, pairs, value) {
    const key = JSON.stringify(pairs);
    if (select.dataset.key !== key) {
        select.dataset.key = key;
        select.textContent = "";
        for (const p of pairs) select.appendChild(el("option", { value: p[0] }, p[1]));
    }
    select.value = value;
}

function sortedMembers() {
    return Array.from(joined).sort(function (a, b) {
        const x = nameOf(a).toLowerCase();
        const y = nameOf(b).toLowerCase();
        return x < y ? -1 : x > y ? 1 : 0;
    });
}

function renderFilters() {
    const pairs = [
        ["all", "Everyone"],
        ["mine", "Mine"],
        ["none", "Unassigned"],
    ];
    const listed = new Set();
    for (const u of sortedMembers()) {
        pairs.push([u, nameOf(u)]);
        listed.add(u);
    }
    if (filters.who.charAt(0) === "@" && !listed.has(filters.who)) pairs.push([filters.who, nameOf(filters.who)]);
    setOptions($("fWho"), pairs, filters.who);
}

function matches(card) {
    if (filters.type && card.type !== filters.type) return false;
    if (filters.who === "mine" && (!me || card.assignee !== me)) return false;
    if (filters.who === "none" && card.assignee) return false;
    if (filters.who.charAt(0) === "@" && card.assignee !== filters.who) return false;
    if (filters.q) {
        const hay = (card.title + "\n" + card.desc + "\n" + card.labels.join("\n")).toLowerCase();
        if (hay.indexOf(filters.q) === -1) return false;
    }
    return true;
}

function paintAvatar(span, userId) {
    const mxc = userId ? avatarMxc.get(userId) : null;
    if (mxc) loadAvatar(mxc);
    const src = mxc ? avatarUrl.get(mxc) : null;
    const key = userId + "|" + (src || "");
    if (span.dataset.key === key) return;
    span.dataset.key = key;
    span.textContent = "";
    span.classList.toggle("empty", !userId);
    if (!userId) return;
    let h = 0;
    for (const ch of String(userId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    span.style.background = "hsl(" + (h % 360) + " 40% 40%)";
    if (src) {
        const img = el("img", { src: src, alt: "" });
        img.addEventListener("error", function () {
            img.remove();
        });
        span.appendChild(img);
    } else {
        span.textContent = Array.from(nameOf(userId))[0].toUpperCase();
    }
}

function makeCard(id) {
    const node = el("article", { className: "card", tabindex: "0" });
    node.dataset.cardId = id;
    node.dataset.key = "card:" + id;
    const top = el("div", { className: "card-top" });
    top.appendChild(el("span", { className: "badge" }));
    top.appendChild(el("span", { className: "prio" }));
    node.appendChild(top);
    node.appendChild(el("h3", { className: "card-title" }));
    node.appendChild(el("div", { className: "labels" }));
    const foot = el("div", { className: "card-foot" });
    foot.appendChild(el("span", { className: "avatar" }));
    foot.appendChild(el("span", { className: "assignee" }));
    node.appendChild(foot);
    node.addEventListener("pointerdown", onCardDown);
    node.addEventListener("click", function () {
        if (Date.now() - drag.endedAt < 400) return;
        openCard(id, null);
    });
    node.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && e.target === node) openCard(id, null);
    });
    return node;
}

function paintCard(node, c) {
    node.dataset.cardId = c.id;
    node.querySelector(".badge").textContent = TYPE_LABEL[c.type] || "Task";
    node.querySelector(".badge").dataset.type = c.type;
    const prio = node.querySelector(".prio");
    prio.textContent = PRIO_LABEL[c.prio] || "";
    prio.hidden = !PRIO_LABEL[c.prio];
    prio.dataset.prio = c.prio;
    node.querySelector(".card-title").textContent = c.title;
    const labelsKey = c.labels.join("\u0001");
    const labels = node.querySelector(".labels");
    if (node.dataset.labelsKey !== labelsKey) {
        node.dataset.labelsKey = labelsKey;
        labels.textContent = "";
        for (const l of c.labels) labels.appendChild(el("span", { className: "label" }, l));
        labels.hidden = !c.labels.length;
    }
    paintAvatar(node.querySelector(".avatar"), c.assignee);
    node.querySelector(".assignee").textContent = c.assignee ? nameOf(c.assignee) : "Unassigned";
    node.setAttribute("aria-label", c.title + ", " + (TYPE_LABEL[c.type] || "Task") + (PRIO_LABEL[c.prio] ? ", " + PRIO_LABEL[c.prio].toLowerCase() + " priority" : "") + (c.assignee ? ", " + nameOf(c.assignee) : ", unassigned"));
}

function makeColumn(colId) {
    const root = el("section", { className: "col" });
    root.dataset.colId = colId;
    const head = el("div", { className: "col-head" });
    const name = el("h2", { className: "col-name", id: "h-" + colId });
    root.setAttribute("aria-labelledby", "h-" + colId);
    const count = el("span", { className: "count" });
    const wrap = el("div", { className: "col-menu-wrap" });
    const menuBtn = el("button", { type: "button", className: "icon-btn", "aria-haspopup": "menu", "aria-expanded": "false", "data-key": "menu:" + colId });
    menuBtn.appendChild(icon("dots"));
    const menu = el("div", { className: "menu", role: "menu" });
    menu.hidden = true;
    const items = [
        ["rename", "Rename"],
        ["left", "Move left"],
        ["right", "Move right"],
        ["delete", "Delete"],
    ];
    for (const it of items) {
        const b = el("button", { type: "button", role: "menuitem", className: "menu-item", "data-key": "mi:" + colId + ":" + it[0] }, it[1]);
        b.addEventListener("click", function () {
            colAction(colId, it[0]);
        });
        menu.appendChild(b);
    }
    menuBtn.addEventListener("click", function () {
        if (openMenu === colId) closeMenus();
        else openColMenu(colId);
    });
    wrap.append(menuBtn, menu);
    head.append(name, count, wrap);

    const rename = el("form", { className: "rename" });
    rename.hidden = true;
    const renameInput = el("input", { type: "text", maxlength: "40", "aria-label": "Column name" });
    const renameSave = el("button", { type: "submit", className: "primary" }, "Save");
    const renameCancel = el("button", { type: "button" }, "Cancel");
    renameCancel.addEventListener("click", function () {
        rename.hidden = true;
        menuBtn.focus();
    });
    rename.append(renameInput, renameSave, renameCancel);
    rename.addEventListener("submit", function (e) {
        e.preventDefault();
        const next = renameInput.value.trim().slice(0, 40);
        rename.hidden = true;
        const cur = lastBoard && lastBoard.columns.find((c) => c.id === colId);
        if (next && cur && next !== cur.name) commit("column", colId, { name: next }, { fail: "The column was not renamed." });
        menuBtn.focus();
    });

    const list = el("div", { className: "list", role: "list" });
    const quick = el("form", { className: "quick" });
    const quickInput = el("input", { type: "text", maxlength: "200", placeholder: "Add a card", "data-key": "quick:" + colId });
    quick.append(quickInput, el("button", { type: "submit" }, "Add"));
    quick.addEventListener("submit", function (e) {
        e.preventDefault();
        quickAdd(colId, quickInput);
    });
    root.append(head, rename, list, quick);
    return { colId, root, name, count, menuBtn, menu, rename, renameInput, list, quickInput };
}

function paintColumn(n, c, cards, total) {
    n.name.textContent = c.name;
    n.count.textContent = cards.length === total ? String(total) : cards.length + " of " + total;
    n.menuBtn.setAttribute("aria-label", "Menu for " + c.name);
    n.quickInput.setAttribute("aria-label", "Add a card to " + c.name);
    n.list.dataset.empty = cards.length ? "false" : "true";
    cards.forEach(function (card, j) {
        let node = cardNodes.get(card.id);
        if (!node) {
            node = makeCard(card.id);
            cardNodes.set(card.id, node);
        }
        paintCard(node, card);
        if (n.list.children[j] !== node) n.list.insertBefore(node, n.list.children[j] || null);
    });
}

function focusedKey() {
    const a = document.activeElement;
    return a && a.dataset ? a.dataset.key || "" : "";
}

function restoreFocus(key) {
    if (!key) return;
    const target = board.querySelector('[data-key="' + key + '"]');
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
}

function renderBoard() {
    const key = focusedKey();
    const cols = lastBoard.columns;
    const shown = lastBoard.cards.filter(matches);
    const want = new Set(cols.map((c) => c.id));
    for (const [id, n] of colNodes) {
        if (!want.has(id)) {
            n.root.remove();
            colNodes.delete(id);
        }
    }
    cols.forEach(function (c, i) {
        let n = colNodes.get(c.id);
        if (!n) {
            n = makeColumn(c.id);
            colNodes.set(c.id, n);
        }
        if (board.children[i] !== n.root) board.insertBefore(n.root, board.children[i] || null);
        const mine = shown.filter((x) => x.col === c.id);
        const total = lastBoard.cards.filter((x) => x.col === c.id).length;
        paintColumn(n, c, mine, total);
    });
    if (board.lastElementChild !== addCol.root) board.appendChild(addCol.root);
    const keep = new Set(shown.map((c) => c.id));
    for (const [id, node] of cardNodes) {
        if (!keep.has(id)) {
            node.remove();
            cardNodes.delete(id);
        }
    }
    restoreFocus(key);
}

function renderStatus() {
    const st = lastBoard.status;
    $("loadPanel").hidden = st === "ready";
    $("loadText").textContent = st === "error" ? "Could not load the board." : "Loading the board...";
    $("retry").hidden = st !== "error";
    board.hidden = st !== "ready";
    const notes = [];
    if (!canWrite) notes.push("Zam did not allow this widget to change the board, so you can only view it.");
    if (lastBoard.unreadable) {
        notes.push(lastBoard.unreadable + (lastBoard.unreadable === 1 ? " card" : " cards") + " could not be read (they may be from before you joined).");
    }
    $("notice").textContent = notes.join(" ");
    $("notice").hidden = !notes.length;
}

function renderAll() {
    if (!lastBoard) return;
    if (drag.active) {
        drag.renderDeferred = true;
        return;
    }
    renderFilters();
    renderStatus();
    if (lastBoard.status === "ready") renderBoard();
    renderDialogNote();
}

function refreshNames() {
    renderAll();
    if (dlg) setAssigneeOptions($("fAssign").value); // what is picked now, not what was opened
}

// ---- menus and toasts ----
function openColMenu(colId) {
    closeMenus();
    const n = colNodes.get(colId);
    if (!n) return;
    n.menu.hidden = false;
    n.menuBtn.setAttribute("aria-expanded", "true");
    openMenu = colId;
    const first = n.menu.querySelector(".menu-item");
    if (first) first.focus();
}
function closeMenus() {
    if (!openMenu) return;
    const n = colNodes.get(openMenu);
    if (n) {
        n.menu.hidden = true;
        n.menuBtn.setAttribute("aria-expanded", "false");
    }
    openMenu = null;
}

function toast(text, action) {
    const box = $("toasts");
    const t = el("div", { className: "toast" });
    t.appendChild(el("span", null, text));
    if (action) {
        const b = el("button", { type: "button", className: "toast-action" }, action.label);
        b.addEventListener("click", function () {
            t.remove();
            action.run();
        });
        t.appendChild(b);
    }
    box.appendChild(t);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(function () {
        t.remove();
    }, action ? 8000 : 4000);
}

// ---- changes ----
/** Sends a change. A refused change shows a toast with Retry; the success toast can offer an undo. */
function commit(kind, id, set, o) {
    const job = sync.enqueue(kind, id, set);
    job.then(
        function () {
            if (o.ok) toast(o.ok, o.undo ? { label: "Undo", run: () => commit(kind, id, o.undo, { fail: o.fail }) } : null);
        },
        function () {
            toast(o.fail || "The change was not saved.", { label: "Retry", run: () => commit(kind, id, set, o) });
        }
    );
    return job;
}

function quickAdd(colId, input) {
    const title = input.value.trim().slice(0, 200);
    input.focus();
    if (!title || !canWrite) return;
    const rank = endOfColumn(colId, null);
    input.value = "";
    commit("card", newId("k"), { title: title, col: colId, rank: rank, type: "task" }, { fail: "The card was not added." });
}

function colAction(colId, act) {
    closeMenus();
    if (!canWrite || !lastBoard) return;
    const cols = lastBoard.columns;
    const i = cols.findIndex((c) => c.id === colId);
    if (i < 0) return;
    if (act === "rename") {
        const n = colNodes.get(colId);
        n.rename.hidden = false;
        n.renameInput.value = cols[i].name;
        n.renameInput.focus();
        n.renameInput.select();
    } else if (act === "left" && i > 0) {
        const rank = rankBetween(i >= 2 ? cols[i - 2].rank : null, cols[i - 1].rank);
        commit("column", colId, { rank: rank }, { fail: "The column was not moved." });
    } else if (act === "right" && i < cols.length - 1) {
        const rank = rankBetween(cols[i + 1].rank, i + 2 < cols.length ? cols[i + 2].rank : null);
        commit("column", colId, { rank: rank }, { fail: "The column was not moved." });
    } else if (act === "delete") {
        const n = lastBoard.cards.filter((c) => c.col === colId).length;
        if (n > 0) {
            toast("Move or delete the " + n + (n === 1 ? " card" : " cards") + " first.");
            return;
        }
        commit("column", colId, { deleted: true }, { fail: "The column was not deleted.", ok: "Column deleted.", undo: { deleted: false } });
    }
}

// ---- drag (pointer events, so it works on touch too) ----
const drag = {
    pending: null,
    active: false,
    timer: 0,
    id: "",
    node: null,
    ghost: null,
    ph: null,
    offX: 0,
    offY: 0,
    x: 0,
    y: 0,
    origCol: "",
    origPrev: null,
    origNext: null,
    target: null,
    raf: 0,
    endedAt: 0,
    renderDeferred: false,
};

function onCardDown(e) {
    if (!canWrite || drag.active || drag.pending) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const node = e.currentTarget;
    drag.pending = { node: node, id: node.dataset.cardId, pointerId: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY };
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (e.pointerType !== "mouse") {
        clearTimeout(drag.timer);
        drag.timer = setTimeout(function () {
            if (drag.pending) startDrag();
        }, 300);
    }
    try {
        node.setPointerCapture(e.pointerId);
    } catch (_) {
        /* not all pointers can be captured */
    }
}

function siblingCardId(node) {
    return node && node.classList.contains("card") && !node.classList.contains("dragging") ? node.dataset.cardId : null;
}

function startDrag() {
    const p = drag.pending;
    drag.pending = null;
    clearTimeout(drag.timer);
    if (!p || !p.node.isConnected) return;
    const node = p.node;
    const rect = node.getBoundingClientRect();
    drag.active = true;
    drag.node = node;
    drag.id = p.id;
    const card = lastBoard.cards.find((c) => c.id === p.id);
    drag.origCol = card ? card.col : "";
    drag.origPrev = siblingCardId(node.previousElementSibling);
    drag.origNext = siblingCardId(node.nextElementSibling);
    const ghost = node.cloneNode(true);
    ghost.classList.add("ghost");
    ghost.removeAttribute("tabindex");
    ghost.style.width = rect.width + "px";
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    drag.offX = p.x - rect.left;
    drag.offY = p.y - rect.top;
    const ph = el("div", { className: "placeholder", "aria-hidden": "true" });
    ph.style.height = rect.height + "px";
    node.parentNode.insertBefore(ph, node);
    drag.ph = ph;
    node.classList.add("dragging");
    document.body.classList.add("dragging-active");
    moveGhost();
    updateTarget();
    drag.raf = requestAnimationFrame(tick);
}

function moveGhost() {
    if (!drag.ghost) return;
    drag.ghost.style.left = drag.x - drag.offX + "px";
    drag.ghost.style.top = drag.y - drag.offY + "px";
}

function updateTarget() {
    const x = drag.x;
    const y = drag.y;
    const colEls = Array.from(board.children).filter((n) => n.classList.contains("col") && !n.classList.contains("add-col"));
    if (!colEls.length) return;
    let pick = colEls[0];
    for (const c of colEls) {
        const r = c.getBoundingClientRect();
        if (x >= r.left && x <= r.right) {
            pick = c;
            break;
        }
        if (x > r.right) pick = c;
    }
    const n = colNodes.get(pick.dataset.colId);
    if (!n) return;
    const items = Array.from(n.list.children).filter((c) => c.classList.contains("card") && !c.classList.contains("dragging"));
    let idx = 0;
    for (const it of items) {
        const r = it.getBoundingClientRect();
        if (y > r.top + r.height / 2) idx++;
        else break;
    }
    const ref = items[idx] || null;
    if (drag.ph.parentNode !== n.list || drag.ph.nextElementSibling !== ref) n.list.insertBefore(drag.ph, ref);
    drag.target = {
        colId: n.colId,
        prev: items[idx - 1] ? items[idx - 1].dataset.cardId : null,
        next: items[idx] ? items[idx].dataset.cardId : null,
    };
}

function autoScroll() {
    const b = board.getBoundingClientRect();
    if (drag.x < b.left + 40) board.scrollLeft -= 12;
    else if (drag.x > b.right - 40) board.scrollLeft += 12;
    const n = drag.target && colNodes.get(drag.target.colId);
    if (n) {
        const r = n.list.getBoundingClientRect();
        if (drag.y < r.top + 40) n.list.scrollTop -= 10;
        else if (drag.y > r.bottom - 40) n.list.scrollTop += 10;
    }
}

function tick() {
    if (!drag.active) return;
    autoScroll();
    updateTarget();
    drag.raf = requestAnimationFrame(tick);
}

// Rank for a drop, against the unfiltered neighbours: the visible card just before the slot, then
// the card after it in the full column; a drop at the top of the visible list goes before the first
// visible card's full-column predecessor.
function rankForDrop(cardId, colId, prevId, nextId) {
    const full = lastBoard.cards.filter((c) => c.col === colId && c.id !== cardId);
    if (prevId) {
        const i = full.findIndex((c) => c.id === prevId);
        if (i >= 0) return full[i + 1] ? rankBetween(full[i].rank, full[i + 1].rank) : endRank(full);
    }
    if (nextId) {
        const j = full.findIndex((c) => c.id === nextId);
        if (j >= 0) return rankBetween(j > 0 ? full[j - 1].rank : null, full[j].rank);
    }
    return endRank(full);
}

function finishDrag(drop) {
    const t = drag.target;
    const id = drag.id;
    cancelAnimationFrame(drag.raf);
    if (drag.ghost) drag.ghost.remove();
    if (drag.ph) drag.ph.remove();
    if (drag.node) drag.node.classList.remove("dragging");
    document.body.classList.remove("dragging-active");
    const origCol = drag.origCol;
    const origPrev = drag.origPrev;
    const origNext = drag.origNext;
    drag.active = false;
    drag.ghost = null;
    drag.ph = null;
    drag.node = null;
    drag.target = null;
    drag.endedAt = Date.now();
    if (drop && t && canWrite) {
        const same = t.colId === origCol && (t.prev || null) === origPrev && (t.next || null) === origNext;
        if (!same) {
            const rank = rankForDrop(id, t.colId, t.prev, t.next);
            commit("card", id, { col: t.colId, rank: rank }, { fail: "The card was not moved." });
        }
    }
    if (drag.renderDeferred) {
        drag.renderDeferred = false;
        renderAll();
    }
}

function onMove(e) {
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.active) {
        moveGhost();
        updateTarget();
        return;
    }
    const p = drag.pending;
    if (!p) return;
    const d = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (p.type === "mouse" && d > 5) startDrag();
    else if (p.type !== "mouse" && d > 10) {
        clearTimeout(drag.timer);
        drag.pending = null;
    }
}

function onUp() {
    if (drag.pending && !drag.active) {
        clearTimeout(drag.timer);
        drag.pending = null;
        return;
    }
    if (drag.active) finishDrag(true);
}

function onCancel() {
    if (drag.active) finishDrag(false);
    else {
        clearTimeout(drag.timer);
        drag.pending = null;
    }
}

// ---- card dialog ----
const dlgEl = $("cardDlg");

function setAssigneeOptions(current) {
    const pairs = [["", "Unassigned"]];
    const listed = new Set([""]);
    for (const u of sortedMembers()) {
        pairs.push([u, nameOf(u)]);
        listed.add(u);
    }
    if (current && !listed.has(current)) pairs.push([current, nameOf(current)]);
    setOptions($("fAssign"), pairs, current);
}

function setColumnOptions(current) {
    const pairs = lastBoard.columns.map((c) => [c.id, c.name]);
    if (!pairs.some((p) => p[0] === current)) pairs.push([current, current]);
    setOptions($("fCol"), pairs, current);
}

function openCard(id, colId) {
    if (drag.active || !lastBoard || lastBoard.status !== "ready") return;
    const card = id ? lastBoard.cards.find((c) => c.id === id) : null;
    if (id && !card) {
        toast("That card was removed.");
        return;
    }
    const base = card
        ? snapshot(card)
        : { title: "", desc: "", col: colId || (lastBoard.columns[0] && lastBoard.columns[0].id) || "", type: "task", prio: "normal", assignee: "", labels: [] };
    dlg = { id: id, isNew: !id, base: base };
    $("dlgTitle").textContent = id ? "Edit card" : "New card";
    $("fTitle").value = base.title;
    $("fDesc").value = base.desc;
    $("fType2").value = base.type;
    $("fPrio").value = base.prio;
    $("fLabels").value = base.labels.join(", ");
    setColumnOptions(base.col);
    setAssigneeOptions(base.assignee);
    $("dlgError").hidden = true;
    $("dlgDelete").hidden = !id || !canWrite;
    $("dlgSave").hidden = !canWrite;
    for (const f of dlgEl.querySelectorAll("input, textarea, select")) f.disabled = !canWrite;
    renderDialogNote();
    dlgEl.showModal();
    $("fTitle").focus();
}

function closeDialog() {
    dlg = null;
    if (dlgEl.open) dlgEl.close();
}

function renderDialogNote() {
    if (!dlg || !lastBoard) return;
    const note = $("dlgNote");
    const meta = $("dlgMeta");
    const save = $("dlgSave");
    if (dlg.isNew) {
        note.hidden = true;
        meta.textContent = "";
        return;
    }
    const card = lastBoard.cards.find((c) => c.id === dlg.id);
    if (!card) {
        note.textContent = "Someone removed this card, so your changes cannot be saved.";
        note.hidden = false;
        save.disabled = true;
        meta.textContent = "";
        return;
    }
    save.disabled = false;
    meta.textContent = "Created by " + nameOf(card.createdBy) + " on " + fmtTime(card.createdAt) + ". Last changed by " + nameOf(card.updatedBy) + " on " + fmtTime(card.updatedAt) + ".";
    const changed = !sameValue(snapshot(card), dlg.base);
    note.textContent = "Someone changed this card while you were editing. Your unsaved text is kept, and Save sends only what you changed.";
    note.hidden = !changed;
}

function readForm() {
    return {
        title: $("fTitle").value.trim().slice(0, 200),
        desc: $("fDesc").value.slice(0, 4000),
        col: $("fCol").value,
        type: $("fType2").value,
        prio: $("fPrio").value,
        assignee: $("fAssign").value,
        labels: parseLabels($("fLabels").value),
    };
}

// The end of a column is the time-based rank that cards from chat get, so a later /issue still lands
// below a card placed here now.
function endRank(cards) {
    const last = cards.length ? cards[cards.length - 1].rank : "";
    const timed = defaultRank(Date.now());
    return last < timed ? timed : rankBetween(last, null);
}

function endOfColumn(colId, exceptId) {
    return endRank(lastBoard.cards.filter((c) => c.col === colId && c.id !== exceptId));
}

function saveCard(e) {
    e.preventDefault();
    if (!dlg || !canWrite) return;
    const v = readForm();
    if (!v.title) {
        $("dlgError").textContent = "Add a title.";
        $("dlgError").hidden = false;
        $("fTitle").focus();
        return;
    }
    if (dlg.isNew) {
        const id = newId("k");
        const set = { title: v.title, desc: v.desc, col: v.col, rank: endOfColumn(v.col, id), type: v.type, prio: v.prio, assignee: v.assignee, labels: v.labels };
        commit("card", id, set, { fail: "The card was not added." });
        closeDialog();
        return;
    }
    const card = lastBoard.cards.find((c) => c.id === dlg.id);
    if (!card) {
        $("dlgError").textContent = "This card was removed.";
        $("dlgError").hidden = false;
        return;
    }
    const set = {};
    for (const k of FIELDS) if (!sameValue(v[k], dlg.base[k])) set[k] = v[k];
    if (set.col !== undefined) set.rank = endOfColumn(set.col, dlg.id);
    if (Object.keys(set).length) commit("card", dlg.id, set, { fail: "The card was not saved." });
    closeDialog();
}

function deleteFromDialog() {
    if (!dlg || !dlg.id || !canWrite) return;
    const id = dlg.id;
    closeDialog();
    commit("card", id, { deleted: true }, { fail: "The card was not deleted.", ok: "Card deleted.", undo: { deleted: false } });
}

// ---- boot ----
function setupStatic() {
    const addForm = el("form", { className: "add-col-form" });
    const addInput = el("input", { type: "text", maxlength: "40", placeholder: "Add column", "aria-label": "New column name" });
    addForm.append(addInput, el("button", { type: "submit" }, "Add column"));
    addCol.root = el("section", { className: "col add-col" });
    addCol.root.appendChild(addForm);
    addCol.input = addInput;
    board.appendChild(addCol.root);
    addForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const name = addInput.value.trim().slice(0, 40);
        addInput.focus();
        if (!name || !canWrite || !lastBoard) return;
        const cols = lastBoard.columns;
        const rank = rankBetween(cols.length ? cols[cols.length - 1].rank : null, null);
        addInput.value = "";
        commit("column", newId("c"), { name: name, rank: rank }, { fail: "The column was not added." });
    });

    $("search").addEventListener("input", function () {
        filters.q = $("search").value.trim().toLowerCase();
        renderAll();
    });
    $("fType").addEventListener("change", function () {
        filters.type = $("fType").value;
        renderAll();
    });
    $("fWho").addEventListener("change", function () {
        filters.who = $("fWho").value;
        renderAll();
    });
    $("refresh").addEventListener("click", function () {
        sync.catchUp();
    });
    $("retry").addEventListener("click", function () {
        sync.load();
    });
    $("newCard").addEventListener("click", function () {
        openCard(null, null);
    });
    $("dlgForm").addEventListener("submit", saveCard);
    $("dlgCancel").addEventListener("click", closeDialog);
    $("dlgDelete").addEventListener("click", deleteFromDialog);
    dlgEl.addEventListener("close", function () {
        dlg = null;
    });

    document.addEventListener("pointerdown", function (e) {
        if (openMenu && !(e.target.closest && e.target.closest(".col-menu-wrap"))) closeMenus();
    });
    window.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
            if (drag.active || drag.pending) onCancel();
            else if (openMenu) {
                const n = colNodes.get(openMenu);
                closeMenus();
                if (n) n.menuBtn.focus();
            }
        }
    });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", function (e) {
        if (drag.active && e.cancelable) e.preventDefault();
    }, { passive: false });
    window.addEventListener("contextmenu", function (e) {
        if (drag.active || drag.pending) e.preventDefault();
    });

    document.addEventListener("visibilitychange", function () {
        if (!document.hidden) sync.catchUp();
    });
    setInterval(function () {
        if (!document.hidden) sync.catchUp();
    }, 60000);
}

function applyWritable() {
    document.body.classList.toggle("readonly", !canWrite);
    $("newCard").disabled = !canWrite;
}

function boot() {
    document.documentElement.setAttribute("data-theme", ZamWidget.theme === "dark" ? "dark" : "light");
    ZamWidget.onTheme(function (t) {
        document.documentElement.setAttribute("data-theme", t === "dark" ? "dark" : "light");
    });
    ZamWidget.onEvent(function (ev) {
        if (ev && ev.type === "m.room.member") {
            if (takeMember(ev)) refreshNames();
        } else {
            sync.handleLive(ev);
        }
    });
    setupStatic();
    applyWritable();
    lastBoard = sync.board();
    renderAll();
    ZamWidget.ready.then(function () {
        canWrite = ZamWidget.hasCapability(CAP_SEND);
        applyWritable();
        renderAll();
        sync.load();
        loadMembers();
    });
}

boot();
