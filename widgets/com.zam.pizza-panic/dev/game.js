            /* ============================================================================
             * ZAM GAMES - identical in every game widget. Edit src/widget-shared/zam-games.js
             * and run pnpm sync:widgets; never edit a copy.
             * Game events v2 (widgets/GAMES.md): a game is named by its genesis event id,
             * every event links to the game's heads (prev_events, a DAG), and one game can
             * be read on its own. Also the room loading phases, the loading bar, the
             * live-games list and the leaderboard. Needs the ZAM WIDGET API CLIENT block
             * (the global ZamWidget) and document.
             * ========================================================================== */
            const ZamGames = (() => {
                const REL = "moe.crafty.game";
                const MARK = "moe.crafty.game";
                const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
                const MAX_GAP_FETCHES = 200;
                const MAX_RELATION_PAGES = 50;
                const GAME_CONCURRENCY = 4;

                const CSS = [
                    ".zg-loading{position:absolute;top:0;left:0;right:0;z-index:5;pointer-events:none;opacity:0;transition:opacity .2s ease;font:600 11px/16px system-ui,sans-serif;color:inherit}",
                    ".zg-loading.zg-on{opacity:1}",
                    ".zg-track{position:absolute;top:0;left:0;right:0;height:2px;overflow:hidden;background:var(--zg-track,rgba(127,127,127,.25))}",
                    ".zg-stripe{position:absolute;top:0;bottom:0;left:-40%;width:40%;background:var(--zg-accent,currentColor);opacity:.8;animation:zg-slide 1.1s linear infinite}",
                    ".zg-label{position:absolute;top:5px;left:8px;opacity:.8;white-space:nowrap}",
                    "@keyframes zg-slide{from{left:-40%}to{left:100%}}",
                    "@media (prefers-reduced-motion:reduce){.zg-loading{transition:none}.zg-track{display:none}.zg-stripe{animation:none}}",
                    ".zg-board{list-style:none;margin:0;padding:0}",
                    ".zg-row{display:flex;align-items:center;gap:8px;padding:4px 0;font-size:13px}",
                    ".zg-rank{width:1.6em;flex:none;text-align:right;opacity:.6;font-variant-numeric:tabular-nums}",
                    ".zg-avatar{flex:none;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center}",
                    ".zg-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
                    ".zg-record{flex:none;font-variant-numeric:tabular-nums;opacity:.8}",
                    ".zg-empty{font-size:13px;opacity:.7;padding:4px 0}",
                ].join("\n");

                let eventType = "";
                let bundle = "";
                // gid -> { events: Map(event_id -> event), heads: Set(event_id), named: Set(event_id) }
                // named is every id some known event lists in prev_events.
                const games = new Map();
                const readCache = new Map();
                let readSupported = true;
                let cssDone = false;
                const bars = new WeakMap();

                function configure(opts) {
                    const o = opts || {};
                    if (typeof o.eventType === "string") eventType = o.eventType;
                    if (typeof o.bundle === "string") bundle = o.bundle;
                }

                function isV2Id(gid) {
                    return typeof gid === "string" && gid.charAt(0) === "$";
                }

                function tsOf(ev) {
                    return ev && typeof ev.origin_server_ts === "number"
                        ? ev.origin_server_ts
                        : 0;
                }

                function uniq(list) {
                    const out = [];
                    (Array.isArray(list) ? list : []).forEach((x) => {
                        if (typeof x === "string" && out.indexOf(x) < 0) out.push(x);
                    });
                    return out;
                }

                function prevOf(ev) {
                    const c = (ev && ev.content) || {};
                    return Array.isArray(c.prev_events)
                        ? c.prev_events.filter((p) => typeof p === "string")
                        : [];
                }

                function gameIdOf(ev) {
                    if (!ev || typeof ev !== "object") return null;
                    const c = ev.content || {};
                    const rel = c["m.relates_to"];
                    if (rel && rel.rel_type === REL && typeof rel.event_id === "string")
                        return rel.event_id;
                    const mark = c[MARK];
                    if (
                        mark &&
                        mark.v === 2 &&
                        typeof c.game !== "string" &&
                        typeof ev.event_id === "string"
                    ) {
                        return ev.event_id;
                    }
                    if (typeof c.game === "string") return c.game;
                    return null;
                }

                function isGenesis(ev) {
                    if (!ev || typeof ev.event_id !== "string" || !ev.content) return false;
                    const c = ev.content;
                    const mark = c[MARK];
                    return (
                        !!mark &&
                        mark.v === 2 &&
                        typeof c.game !== "string" &&
                        gameIdOf(ev) === ev.event_id
                    );
                }

                function genesis(content) {
                    content[MARK] = { v: 2, bundle: bundle };
                    delete content.game;
                    return content;
                }

                function note(ev) {
                    if (!ev || typeof ev.event_id !== "string") return;
                    const gid = gameIdOf(ev);
                    if (!gid) return;
                    let g = games.get(gid);
                    if (!g) {
                        g = { events: new Map(), heads: new Set(), named: new Set() };
                        games.set(gid, g);
                    }
                    if (g.events.has(ev.event_id)) return;
                    g.events.set(ev.event_id, ev);
                    prevOf(ev).forEach((p) => {
                        g.named.add(p);
                        g.heads.delete(p);
                    });
                    if (g.named.has(ev.event_id)) return;
                    if (!isV2Id(gid)) {
                        // Version 1 games have no prev_events: the newest event is the only head.
                        let cur = null;
                        g.heads.forEach((id) => {
                            cur = g.events.get(id) || cur;
                        });
                        if (!cur || tsOf(ev) >= tsOf(cur)) {
                            g.heads.clear();
                            g.heads.add(ev.event_id);
                        }
                        return;
                    }
                    g.heads.add(ev.event_id);
                }

                function link(gid, content, end) {
                    const c = content || {};
                    c.game = gid;
                    if (!isV2Id(gid)) return c;
                    const g = games.get(gid);
                    const heads = g ? Array.from(g.heads).sort() : [];
                    c.prev_events = heads.length ? heads : [gid];
                    c["m.relates_to"] = { rel_type: REL, event_id: gid };
                    const mark = { v: 2, bundle: bundle };
                    if (end) {
                        mark.over = true;
                        const result = { winners: uniq(end.winners) };
                        if (end.scores && typeof end.scores === "object") {
                            const scores = {};
                            Object.keys(end.scores).forEach((k) => {
                                const v = end.scores[k];
                                if (
                                    typeof v === "number" &&
                                    isFinite(v) &&
                                    Math.floor(v) === v
                                )
                                    scores[k] = v;
                            });
                            result.scores = scores;
                        }
                        mark.result = result;
                    }
                    c[MARK] = mark;
                    return c;
                }

                // Kahn's algorithm over prev_events with a min-heap ordered by
                // origin_server_ts, then event_id, then input position.
                function cmpNode(a, b) {
                    if (a.ts !== b.ts) return a.ts - b.ts;
                    const x = a.id || "";
                    const y = b.id || "";
                    if (x < y) return -1;
                    if (x > y) return 1;
                    return a.i - b.i;
                }

                function heapPush(h, n) {
                    h.push(n);
                    let i = h.length - 1;
                    while (i > 0) {
                        const p = (i - 1) >> 1;
                        if (cmpNode(h[i], h[p]) >= 0) break;
                        const t = h[i];
                        h[i] = h[p];
                        h[p] = t;
                        i = p;
                    }
                }

                function heapPop(h) {
                    const top = h[0];
                    const last = h.pop();
                    if (h.length) {
                        h[0] = last;
                        let i = 0;
                        for (;;) {
                            const l = 2 * i + 1;
                            const r = l + 1;
                            let m = i;
                            if (l < h.length && cmpNode(h[l], h[m]) < 0) m = l;
                            if (r < h.length && cmpNode(h[r], h[m]) < 0) m = r;
                            if (m === i) break;
                            const t = h[i];
                            h[i] = h[m];
                            h[m] = t;
                            i = m;
                        }
                    }
                    return top;
                }

                function order(events) {
                    const nodes = [];
                    const idx = new Map();
                    (Array.isArray(events) ? events : []).forEach((ev) => {
                        if (!ev) return;
                        const id = typeof ev.event_id === "string" ? ev.event_id : null;
                        if (id !== null && idx.has(id)) return;
                        const node = {
                            ev: ev,
                            id: id,
                            ts: tsOf(ev),
                            i: nodes.length,
                            indeg: 0,
                            kids: [],
                            done: false,
                        };
                        if (id !== null) idx.set(id, node);
                        nodes.push(node);
                    });
                    nodes.forEach((n) => {
                        const seen = new Set();
                        prevOf(n.ev).forEach((p) => {
                            if (p === n.id || seen.has(p)) return;
                            seen.add(p);
                            const parent = idx.get(p);
                            if (!parent) return; // unknown prev: treated as a root
                            n.indeg += 1;
                            parent.kids.push(n);
                        });
                    });
                    const heap = [];
                    nodes.forEach((n) => {
                        if (n.indeg === 0) heapPush(heap, n);
                    });
                    const out = [];
                    while (heap.length) {
                        const n = heapPop(heap);
                        n.done = true;
                        out.push(n.ev);
                        n.kids.forEach((k) => {
                            k.indeg -= 1;
                            if (k.indeg === 0) heapPush(heap, k);
                        });
                    }
                    if (out.length < nodes.length) {
                        // Cycles: whatever is left goes in plain timestamp order.
                        nodes
                            .filter((n) => !n.done)
                            .sort(cmpNode)
                            .forEach((n) => out.push(n.ev));
                    }
                    return out;
                }

                function over(gid) {
                    const g = games.get(gid);
                    if (!g) return null;
                    let best = null;
                    let bestTs = -Infinity;
                    g.events.forEach((ev) => {
                        const m = (ev.content || {})[MARK];
                        if (!m || m.over !== true) return;
                        const t = tsOf(ev);
                        if (best === null || t >= bestTs) {
                            best = m;
                            bestTs = t;
                        }
                    });
                    return best;
                }

                function isUnsupported(err) {
                    const msg = String((err && err.message) || err || "");
                    return /unknown|unsupported|not supported|unrecogni[sz]ed|no such action/i.test(
                        msg,
                    );
                }

                function readEvent(id) {
                    if (!readSupported || typeof id !== "string" || !id)
                        return Promise.resolve(null);
                    if (typeof ZamWidget.readEvent !== "function") {
                        readSupported = false;
                        return Promise.resolve(null);
                    }
                    const cached = readCache.get(id);
                    if (cached) return cached;
                    const p = Promise.resolve()
                        .then(() => ZamWidget.readEvent(id))
                        .then(
                            (ev) => {
                                if (!ev) readCache.delete(id);
                                return ev || null;
                            },
                            (err) => {
                                readCache.delete(id);
                                if (isUnsupported(err)) readSupported = false;
                                return null;
                            },
                        );
                    readCache.set(id, p);
                    return p;
                }

                function eventsOf(gid) {
                    const g = games.get(gid);
                    if (!g) return [];
                    const list = order(Array.from(g.events.values()));
                    const i = list.findIndex((ev) => ev.event_id === gid);
                    if (i > 0) {
                        const gen = list[i];
                        list.splice(i, 1);
                        list.unshift(gen);
                    }
                    return list;
                }

                function countOf(gid) {
                    const g = games.get(gid);
                    return g ? g.events.size : 0;
                }

                function missingPrevs(gid) {
                    const g = games.get(gid);
                    if (!g) return [];
                    const out = new Set();
                    g.events.forEach((ev) => {
                        prevOf(ev).forEach((p) => {
                            if (!g.events.has(p)) out.add(p);
                        });
                    });
                    return Array.from(out);
                }

                async function fetchRelations(gid, onProgress) {
                    let from = null;
                    for (let page = 0; page < MAX_RELATION_PAGES; page += 1) {
                        const res = await ZamWidget.readRelations(gid, REL, from, 100);
                        const chunk = res && Array.isArray(res.chunk) ? res.chunk : [];
                        chunk.forEach((ev) => note(ev));
                        if (onProgress) onProgress(countOf(gid));
                        const next = res && res.next ? res.next : null;
                        if (!next || next === from) return;
                        from = next;
                    }
                }

                async function fillGaps(gid, onProgress) {
                    const tried = new Set();
                    let budget = MAX_GAP_FETCHES;
                    for (;;) {
                        const missing = missingPrevs(gid).filter((id) => !tried.has(id));
                        if (!missing.length || budget <= 0) return;
                        let progressed = false;
                        for (const id of missing) {
                            if (budget <= 0) break;
                            budget -= 1;
                            tried.add(id);
                            const ev = await readEvent(id);
                            if (ev) {
                                note(ev);
                                progressed = true;
                                if (onProgress) onProgress(countOf(gid));
                            }
                        }
                        if (!progressed) return;
                    }
                }

                function readGame(gid, opts) {
                    const o = opts || {};
                    const onProgress =
                        typeof o.onProgress === "function" ? o.onProgress : null;
                    if (!isV2Id(gid)) return Promise.resolve(eventsOf(gid));
                    return (async () => {
                        try {
                            await fetchRelations(gid, onProgress);
                        } catch (_) {
                            // Keep whatever is known; the genesis and gap reads may still work.
                        }
                        const g = games.get(gid);
                        if (!g || !g.events.has(gid)) {
                            const gen = await readEvent(gid);
                            if (gen) note(gen);
                        }
                        await fillGaps(gid, onProgress);
                        return eventsOf(gid);
                    })();
                }

                function sortByTs(list) {
                    return (Array.isArray(list) ? list : [])
                        .filter((ev) => !!ev)
                        .sort((a, b) => tsOf(a) - tsOf(b));
                }

                async function loadRoom(opts) {
                    const o = opts || {};
                    const quickLimit = o.quickLimit || 100;
                    const fullLimit = o.fullLimit || 600;
                    const onEvents = typeof o.onEvents === "function" ? o.onEvents : null;
                    const onPhase = typeof o.onPhase === "function" ? o.onPhase : null;
                    const phase = (name, err) => {
                        if (onPhase) onPhase(name, err);
                    };

                    phase("quick");
                    let quick = [];
                    try {
                        quick = sortByTs(await ZamWidget.readEvents(eventType, quickLimit));
                        quick.forEach((ev) => note(ev));
                        // A v2 game whose genesis is not in the quick read arrives whole in
                        // the games phase, in DAG order. Its later events are held back
                        // here: a widget that saw them before their game would drop them.
                        // A v1 game cut off by the quick window arrives in the history phase.
                        const quickIds = new Set(quick.map((ev) => ev.event_id));
                        const v1Started = new Set();
                        quick.forEach((ev) => {
                            const gid = gameIdOf(ev);
                            if (
                                gid &&
                                !isV2Id(gid) &&
                                ev.content &&
                                ev.content.kind === "new"
                            )
                                v1Started.add(gid);
                        });
                        const whole = quick.filter((ev) => {
                            const gid = gameIdOf(ev);
                            if (!gid) return true;
                            return isV2Id(gid) ? quickIds.has(gid) : v1Started.has(gid);
                        });
                        if (onEvents) onEvents(whole, "quick");
                    } catch (err) {
                        quick = [];
                        phase("error:quick", err);
                    }

                    phase("games");
                    try {
                        const quickIds = new Set(quick.map((ev) => ev.event_id));
                        const seen = new Set();
                        const gids = [];
                        quick.forEach((ev) => {
                            const gid = gameIdOf(ev);
                            if (!gid || !isV2Id(gid) || seen.has(gid) || quickIds.has(gid))
                                return;
                            seen.add(gid);
                            gids.push(gid);
                        });
                        let next = 0;
                        const worker = async () => {
                            while (next < gids.length) {
                                const gid = gids[next];
                                next += 1;
                                try {
                                    const evs = await readGame(gid);
                                    if (onEvents) onEvents(evs, "games");
                                } catch (err) {
                                    phase("error:games", err);
                                }
                            }
                        };
                        const workers = [];
                        for (
                            let i = 0;
                            i < Math.min(GAME_CONCURRENCY, gids.length);
                            i += 1
                        ) {
                            workers.push(worker());
                        }
                        await Promise.all(workers);
                    } catch (err) {
                        phase("error:games", err);
                    }

                    phase("history");
                    try {
                        const hist = sortByTs(
                            await ZamWidget.readEvents(eventType, fullLimit),
                        );
                        hist.forEach((ev) => note(ev));
                        if (onEvents) onEvents(hist, "history");
                    } catch (err) {
                        phase("error:history", err);
                    }
                    phase("done");
                }

                function injectCss() {
                    if (cssDone || typeof document === "undefined") return;
                    cssDone = true;
                    const style = document.createElement("style");
                    style.setAttribute("data-zg", "");
                    style.textContent = CSS;
                    (document.head || document.documentElement).appendChild(style);
                }

                function loadingBar(parent) {
                    if (bars.has(parent)) return bars.get(parent);
                    injectCss();
                    const el = document.createElement("div");
                    el.className = "zg-loading";
                    el.setAttribute("role", "status");
                    el.setAttribute("aria-live", "polite");
                    const track = document.createElement("div");
                    track.className = "zg-track";
                    const stripe = document.createElement("div");
                    stripe.className = "zg-stripe";
                    track.appendChild(stripe);
                    const label = document.createElement("div");
                    label.className = "zg-label";
                    el.appendChild(track);
                    el.appendChild(label);
                    if (getComputedStyle(parent).position === "static")
                        parent.style.position = "relative";
                    parent.insertBefore(el, parent.firstChild);
                    const api = {
                        el: el,
                        set(text) {
                            if (text === null || text === undefined) {
                                el.classList.remove("zg-on");
                                return;
                            }
                            label.textContent = String(text);
                            el.classList.add("zg-on");
                        },
                    };
                    bars.set(parent, api);
                    return api;
                }

                function liveGames(list, now) {
                    const cutoff = (typeof now === "number" ? now : Date.now()) - WEEK_MS;
                    return (Array.isArray(list) ? list : [])
                        .filter(
                            (g) =>
                                g && !g.over && typeof g.ts === "number" && g.ts >= cutoff,
                        )
                        .sort((a, b) => b.ts - a.ts);
                }

                function leaderboard(results) {
                    const rows = new Map();
                    const rowOf = (id) => {
                        let r = rows.get(id);
                        if (!r) {
                            r = { userId: id, wins: 0, losses: 0, draws: 0, played: 0 };
                            rows.set(id, r);
                        }
                        return r;
                    };
                    (Array.isArray(results) ? results : []).forEach((game) => {
                        if (!game) return;
                        const winners = uniq(game.winners);
                        const all = uniq(uniq(game.players).concat(winners));
                        all.forEach((id) => {
                            const r = rowOf(id);
                            r.played += 1;
                            if (!winners.length) r.draws += 1;
                            else if (winners.indexOf(id) >= 0) r.wins += 1;
                            else r.losses += 1;
                        });
                    });
                    const rate = (r) => (r.played ? r.wins / r.played : 0);
                    return Array.from(rows.values()).sort((a, b) => {
                        if (b.wins !== a.wins) return b.wins - a.wins;
                        const ra = rate(a);
                        const rb = rate(b);
                        if (ra !== rb) return rb - ra;
                        if (b.played !== a.played) return b.played - a.played;
                        if (a.userId < b.userId) return -1;
                        if (a.userId > b.userId) return 1;
                        return 0;
                    });
                }

                function span(cls, text) {
                    const s = document.createElement("span");
                    s.className = cls;
                    s.textContent = text === null || text === undefined ? "" : String(text);
                    return s;
                }

                function renderLeaderboard(container, rows, nameOf, avatarEl) {
                    injectCss();
                    container.textContent = "";
                    const list = Array.isArray(rows) ? rows : [];
                    if (!list.length) {
                        const empty = document.createElement("div");
                        empty.className = "zg-empty";
                        empty.textContent = "No finished games yet.";
                        container.appendChild(empty);
                        return;
                    }
                    const ol = document.createElement("ol");
                    ol.className = "zg-board";
                    list.forEach((row, i) => {
                        const li = document.createElement("li");
                        li.className = "zg-row";
                        li.appendChild(span("zg-rank", String(i + 1) + "."));
                        if (typeof avatarEl === "function") {
                            const av = avatarEl(row.userId);
                            if (av) {
                                const wrap = span("zg-avatar", "");
                                wrap.appendChild(av);
                                li.appendChild(wrap);
                            }
                        }
                        const name = typeof nameOf === "function" ? nameOf(row.userId) : "";
                        li.appendChild(span("zg-name", name || row.userId));
                        li.appendChild(
                            span(
                                "zg-record",
                                row.wins + "-" + row.losses + "-" + row.draws,
                            ),
                        );
                        ol.appendChild(li);
                    });
                    container.appendChild(ol);
                }

                return {
                    REL: REL,
                    MARK: MARK,
                    configure: configure,
                    gameIdOf: gameIdOf,
                    isGenesis: isGenesis,
                    genesis: genesis,
                    note: note,
                    link: link,
                    isV2Id: isV2Id,
                    order: order,
                    over: over,
                    readEvent: readEvent,
                    readGame: readGame,
                    loadRoom: loadRoom,
                    loadingBar: loadingBar,
                    liveGames: liveGames,
                    leaderboard: leaderboard,
                    renderLeaderboard: renderLeaderboard,
                };
            })();
            /* ============================ END ZAM GAMES ================================ */
            /* ============================================================================
             * Pizza Panic - a multiplayer take on the Club Penguin counter game.
             *
             * Up to eight chefs run their own counter at the same time. Orders ride a
             * rail and pizzas ride a conveyor belt, up to three on the belt at once,
             * just like the original. Each station is simulated locally from a seeded
             * integer PRNG, so a chef's own stream of orders is deterministic, and the
             * only thing anyone sends to anyone else is small integer state:
             *
             *  - room events of the widget's own type carry the round lifecycle
             *    (new, join, leave, start, end, result), so a round can be resumed
             *    later and deleted by its creator;
             *  - live messages (scores, presence, watch requests, station snapshots
             *    for spectators) travel on the best path to each recipient:
             *    1. a LiveKit data channel on the homeserver's SFU (MatrixRTC,
             *       MSC4515 transports + MSC4533 widget tokens), in a slot of its
             *       own so no call shows in the room;
             *    2. unencrypted to-device messages (MSC3819);
             *    3. hidden room events, slow and rate limited, the last resort.
             *
             * Two modes, from the design conversation: a Round is a fixed length and
             * goes by total pizzas made (mistakes break ties), and Survival is the
             * infinite one that keeps speeding up until three mistakes fire you, with
             * the longest survivor winning. Anyone can open a round and click a chef
             * on the board to spectate their counter through snapshots.
             *
             * Everyone starts from the start event's server timestamp plus a three
             * second countdown. Stations are independent, so no shared simulation
             * clock is needed; a chef who joins mid-shift opens a fresh station.
             * ========================================================================== */
            const EVENT_TYPE = "moe.crafty.pizzapanic";
            const LIVE_TYPE = "moe.crafty.pizzapanic.live";
            const WIDGET_BUNDLE_ID = "com.zam.pizza-panic";
            const LAUNCH_KEY = "moe.crafty.widget_launch";
            const CAP_SEND = "org.matrix.msc2762.send.event:" + EVENT_TYPE;
            const CAP_LIVE_SEND = "org.matrix.msc2762.send.event:" + LIVE_TYPE;
            const CAP_TD_SEND = "org.matrix.msc3819.send.to_device:" + LIVE_TYPE;
            const CAP_TD_RECV = "org.matrix.msc3819.receive.to_device:" + LIVE_TYPE;
            const CAP_RTC = "org.matrix.msc4515.rtc_transports";
            const CAP_LK_TOKEN = "org.matrix.msc4533.rtc_livekit_get_token";
            const CAP_IMAGE = "org.matrix.msc2762.send.event:m.room.message#m.image";
            const CAP_TEXT = "org.matrix.msc2762.send.event:m.room.message#m.text";
            const CAP_UPLOAD = "org.matrix.msc4039.upload_file";
            const CAP_REDACT = "org.matrix.msc2762.send.event:m.room.redaction";
            const CAP_MEMBERS = "org.matrix.msc2762.receive.state_event:m.room.member";
            const SLOT_PREFIX = "moe.crafty.pizzapanic#";
            const MAX_PLAYERS = 8;
            const MAX_MISTAKES = 3;
            const MAX_TICKETS = 3;
            const COUNTDOWN_MS = 3000;
            const QUERY = new URLSearchParams(location.search);
            const STANDALONE = window.parent === window;
            const me = ZamWidget.userId || (STANDALONE ? "@practice:local" : "");
            const DEBUG = QUERY.get("debug") === "1";
            ZamGames.configure({ eventType: EVENT_TYPE, bundle: WIDGET_BUNDLE_ID });
            /** A game id: a v1 random hex id, or a v2 genesis event id ("$..."). */
            function isGameId(g) {
                return typeof g === "string" && (/^[0-9a-f]{8,32}$/.test(g) || /^\$[A-Za-z0-9_\-+\/=.:]{4,255}$/.test(g));
            }

            // ---- Standalone practice mode ----------------------------------------------------------
            // With no Zam parent (the file opened by itself, say from a file card) nothing answers
            // the widget API, so every capability reads as unapproved and rounds cannot start. Wrap
            // the client into a local loopback so the counter still works solo: one player, events
            // echo back through onEvent, and live messages ride the same loop.
            if (STANDALONE) {
                const localEvents = [];
                let localSeq = 0;
                const localSubs = new Set();
                const rawOnEvent = ZamWidget.onEvent.bind(ZamWidget);
                ZamWidget.onEvent = (fn) => {
                    localSubs.add(fn);
                    return rawOnEvent(fn);
                };
                ZamWidget.sendEvent = async (type, content) => {
                    const ev = {
                        event_id: "$local-" + ++localSeq,
                        type,
                        sender: me,
                        content: JSON.parse(JSON.stringify(content || {})),
                        origin_server_ts: Date.now(),
                    };
                    localEvents.push(ev);
                    localSubs.forEach((fn) => {
                        try {
                            fn(ev);
                        } catch (_) {}
                    });
                    return { room_id: "!practice:local", event_id: ev.event_id };
                };
                ZamWidget.readEvents = async (type, limit, msgtype) => {
                    if (type === "m.room.create")
                        return [{ event_id: "$local-create", type, state_key: "", sender: me, content: { creator: me }, origin_server_ts: Date.now() }];
                    if (type === "m.room.member")
                        return [{ event_id: "$local-member", type, state_key: me, sender: me, content: { membership: "join", displayname: "You" }, origin_server_ts: Date.now() }];
                    return localEvents
                        .filter((e) => e.type === type && (!msgtype || e.content.msgtype === msgtype))
                        .slice(-(limit || 50));
                };
                ZamWidget.hasCapability = () => true;
                window.postMessage(
                    {
                        api: "toWidget",
                        widgetId: ZamWidget.widgetId,
                        requestId: "standalone-init",
                        action: "notify_capabilities",
                        data: { approved: Array.isArray(ZamWidget.manifest.capabilities) ? ZamWidget.manifest.capabilities : [] },
                    },
                    "*",
                );
            }

            // ---- Kitchen data -------------------------------------------------------------------
            const W = 720;
            const H = 440;
            const SAUCES = [
                { name: "Tomato", color: "#b23a2a", hi: "#d4553f" },
                { name: "Hot", color: "#e07a1f", hi: "#f5a054" },
            ];
            const SAUCE_DONE = 60; // coverage percent at which the sauce counts as done
            const TOPPINGS = [
                { name: "Pepperoni", color: "#c0392b" },
                { name: "Mushroom", color: "#a97c50" },
                { name: "Anchovy", color: "#7a4a26" },
                { name: "Olives", color: "#2f4d23" },
            ];
            const CHEESE_COLOR = "#e9c25f";
            const PLAYER_COLORS = ["#e05a4e", "#3d9bff", "#e8b23a", "#2fd08a", "#a172ff", "#ff6fbf", "#ff9433", "#f4f1ea"];

            // Layout, in world pixels, following the original: the order board and the
            // counters top right, sauce dispensers on the left wall, topping bins on the
            // counter, and the conveyor belt along the bottom.
            const TICKET_W = 112;
            const TICKET_H = 84;
            const TICKET_GAP = 10;
            const TICKET_X0 = 8;
            const RAIL_Y = 8;
            const BOARD_X = 366;
            const BOARD_Y = 8;
            const BOARD_W = 346;
            const BOARD_H = 122;
            const STATS_X = 608;
            const STATS_Y = 8;
            const STATS_W = 104;
            const STATS_H = 116;
            const COUNTER_Y = 238;
            const CAB_Y = 252;
            const BELT_Y = 272;
            const BELT_H = 156;
            const PIZZA_Y = BELT_Y + BELT_H / 2;
            // Pizzas enter from the left. In a round they hold three fixed slots and the line
            // steps right when the lead ships; in survival they ride a moving belt with no slots.
            const ENTER_X = -60;
            const SHIP_X = 620;
            const SLOT_X = [150, 318, 486];
            const PIZZA_R = 52;
            const MAX_BLOBS = 26; // sauce paint blobs at full coverage
            const DISP_X0 = 16;
            const DISP_W = 32;
            const DISP_GAP = 6;
            const DISP_Y = 140;
            const DISP_H = 98;
            const BIN_Y = 178;
            const BIN_H = 60;
            const BIN_W = 78;
            const BIN_GAP = 6;
            const CHEESE_BIN_X = 208;
            const TRAY_X0 = 296;
            const UNDO_X = 640;
            const UNDO_W = 56;
            const ACT_Y = 190;
            const ACT_H = 48;

            /** Seeded 32 bit PRNG: integer maths only, so every device agrees. */
            function mulberry32(a) {
                return function () {
                    a |= 0;
                    a = (a + 0x6d2b79f5) | 0;
                    let t = Math.imul(a ^ (a >>> 15), 1 | a);
                    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                };
            }
            function pickInt(rng, n) {
                const v = Math.floor(rng() * n);
                return v < 0 ? 0 : v >= n ? n - 1 : v;
            }
            /** One order: a sauce, cheese on almost every pizza, and up to two toppings. */
            function makeRecipe(rng, lvl) {
                const s = pickInt(rng, SAUCES.length);
                const cheese = rng() < 0.85 ? 1 : 0;
                const maxT = lvl < 6 ? 1 : 2;
                const roll = rng();
                let nT;
                if (maxT === 1) nT = lvl < 4 && roll < 0.35 ? 0 : 1;
                else nT = roll < 0.3 ? 1 : 2;
                const maxC = Math.min(3, 1 + Math.floor(lvl / 3));
                const a = nT >= 1 ? pickInt(rng, TOPPINGS.length) : -1;
                const an = nT >= 1 ? 1 + pickInt(rng, maxC) : 0;
                let b = -1;
                let bn = 0;
                if (nT === 2) {
                    b = (a + 1 + pickInt(rng, TOPPINGS.length - 1)) % TOPPINGS.length;
                    bn = 1 + pickInt(rng, maxC);
                }
                return { s, cheese, a, an, b, bn };
            }
            function levelOf(st, el) {
                return Math.min(12, 1 + Math.floor(st.made / 5) + Math.floor(Math.max(0, el) / 60000));
            }
            function spawnMs(lvl) {
                return Math.max(3200, Math.round(8000 * Math.pow(0.92, lvl - 1)));
            }
            function patMs(lvl) {
                return Math.max(9000, Math.round(26000 * Math.pow(0.93, lvl - 1)));
            }

            // ---- The local station ---------------------------------------------------------------
            let st = null;
            function resetStation(seed) {
                st = {
                    rng: mulberry32(seed | 0),
                    made: 0,
                    misses: 0,
                    streak: 0,
                    best: 0,
                    out: false,
                    outAt: 0,
                    ended: false,
                    sentResult: false,
                    tickets: [],
                    pizzas: [],
                    fx: [],
                    nextSpawn: 600,
                    lastEl: 0,
                    lastPizza: null,
                    holder: [0, 0], // when each sauce holder restocks, ms
                    lastBeep: -99,
                    lastWarn: -99,
                };
            }
            const drag = { active: false, kind: null, id: -1, x0: 0, y0: 0, x: 0, y: 0, moved: false, vx: 0, vy: 0, lastT: 0 };
            function touchedPizza() {
                if (!st || !st.pizzas.length) return -1;
                const i = st.lastPizza ? st.pizzas.indexOf(st.lastPizza) : -1;
                return i >= 0 ? i : st.pizzas.length - 1;
            }
            function elapsed() {
                return net ? Date.now() - net.t0 - COUNTDOWN_MS : 0;
            }
            function endMsOf(g) {
                if (!net || !g) return Infinity;
                return g.mode === "round" ? (g.endTs ? Math.max(0, g.endTs - net.t0 - COUNTDOWN_MS) : g.secs * 1000) : Infinity;
            }

            /** Advances spawns, travel, expiries and the countdown for one station. */
            function stationStep(el) {
                if (!st || st.out || st.ended) return;
                if (el < 0) {
                    const sec = Math.ceil(-el / 1000);
                    if (sec !== st.lastBeep) {
                        st.lastBeep = sec;
                        Sfx.play("beep");
                    }
                    st.lastEl = el;
                    return;
                }
                if (el < 900 && st.lastBeep <= 1) {
                    st.lastBeep = 2;
                    Sfx.play("go");
                }
                st.lastEl = el;
                const lvl = levelOf(st, el);
                const g = net && net.g;
                const survival = g && g.mode === "survival";
                if (survival) {
                    if (el >= st.nextSpawn && (st.tickets.length < MAX_TICKETS || st.pizzas.length < MAX_TICKETS)) {
                        if (st.tickets.length < MAX_TICKETS) spawnTicket(el, lvl, patMs(lvl));
                        if (st.pizzas.length < MAX_TICKETS) spawnPizza();
                        st.nextSpawn = el + spawnMs(lvl) + pickInt(st.rng, 900);
                    }
                } else {
                    // Rounds: the belt is always full and pizzas enter from the left.
                    while (st.tickets.length < MAX_TICKETS) spawnTicket(el, lvl);
                    while (st.pizzas.length < MAX_TICKETS) spawnPizza();
                }
                for (let i = st.tickets.length - 1; i >= 0; i--) {
                    const t = st.tickets[i];
                    if (!t.filled && el - t.born > t.pat) {
                        removeTicketOnly(i);
                        mistake();
                        if (st.out) return;
                    }
                }
                for (let i = 0; i < st.tickets.length; i++) {
                    const t = st.tickets[i];
                    if (t.filled) continue;
                    const left = t.pat - (el - t.born);
                    if (left > 0 && left < 5000) {
                        const sec = Math.floor(el / 1000);
                        if (sec !== st.lastWarn) {
                            st.lastWarn = sec;
                            Sfx.play("warn", { v: 0.5 });
                        }
                        break;
                    }
                }
            }
            function spawnTicket(el, lvl, pat) {
                const t = { rec: makeRecipe(st.rng, lvl), born: el, pat: pat == null ? patMs(lvl) : pat, filled: 0 };
                st.tickets.push(t);
                for (let i = st.pizzas.length - 1; i >= 0; i--) {
                    const p = st.pizzas[i];
                    if (!p.serves && matchesOrder(t.rec, p)) {
                        t.filled = 1;
                        p.serves = t;
                        p.wasReady = true;
                        Sfx.play("notify", { v: 0.6 });
                        break;
                    }
                }
            }
            /** The left and right edges of what the canvas shows, in game units. Wide
             *  stages show more belt than the 720-unit play area. */
            function screenEdges() {
                const sc = view.scale || 1;
                return { l: -view.ox / sc, r: W + view.ox / sc };
            }
            function spawnPizza() {
                const g = net && net.g;
                const survival = g && g.mode === "survival";
                // start fully off the left edge so the pizza slides in rather than popping up
                const enterX = Math.min(ENTER_X, screenEdges().l - PIZZA_R - 12);
                const p = { sauce: -1, cov: 0, cheese: 0, counts: [0, 0, 0, 0], drops: [], x: enterX, slot: 0, wasReady: false, serves: null, flashAt: 0 };
                if (survival) {
                    st.pizzas.push(p);
                } else {
                    st.pizzas.unshift(p);
                    repackRoundSlots();
                }
            }
            function repackRoundSlots() {
                if (!st || (net && net.g && net.g.mode === "survival")) return;
                const offset = MAX_TICKETS - st.pizzas.length;
                st.pizzas.forEach((p, j) => (p.slot = offset + j));
            }
            /** How long a pizza may ride the survival belt: short, and shorter each level. */
            function crossMs(lvl) {
                return Math.max(3500, Math.round(12000 * Math.pow(0.85, lvl - 1)));
            }
            function beltSpeed(lvl) {
                return (SHIP_X - ENTER_X) / crossMs(lvl);
            }
            function removeTicketOnly(j) {
                const [t] = st.tickets.splice(j, 1);
                if (!t) return;
                for (const p of st.pizzas) {
                    if (p.serves === t) {
                        p.serves = null;
                        p.wasReady = isDone(p);
                        if (p.wasReady) fillMostUrgent(p);
                    }
                }
            }
            function removePizza(i) {
                st.pizzas.splice(i, 1);
                repackRoundSlots();
            }
            /** Orders are a minimum, so one pizza can fit several orders and several pizzas
             *  can fit one. The orders are dealt out afresh each time with augmenting paths,
             *  front pizza first: the front pizza always gets an order when one fits it (a
             *  pizza behind it gives its order up if nothing else fits), and a loaded pizza
             *  moves to the order only it can fill. A pizza keeps its order when it can. */
            function rebalanceServes() {
                if (!st) return;
                const survival = !!(net && net.g && net.g.mode === "survival");
                const idx = new Map(st.pizzas.map((p, i) => [p, i]));
                const order = st.pizzas.slice().sort((a, b) => (survival ? b.x - a.x : idx.get(b) - idx.get(a)));
                const before = new Map();
                const held = new Set();
                for (const p of st.pizzas) {
                    before.set(p, p.serves);
                    if (p.serves) held.add(p.serves);
                }
                const el = elapsed();
                const left = (t) => t.pat - (el - t.born);
                const open = st.tickets.filter((t) => !t.filled || held.has(t)); // filled with no pizza here stays taken
                const holder = new Map();
                for (const p of st.pizzas) p.serves = null;
                function augment(p, seen) {
                    const old = before.get(p);
                    const cands = open.filter((t) => !seen.has(t) && matchesOrder(t.rec, p)).sort((x, y) => (x === old ? -1 : y === old ? 1 : left(x) - left(y)));
                    for (const t of cands) {
                        if (seen.has(t)) continue;
                        seen.add(t);
                        const q = holder.get(t);
                        if (!q || augment(q, seen)) {
                            p.serves = t;
                            holder.set(t, p);
                            return true;
                        }
                    }
                    return false;
                }
                for (const p of order) augment(p, new Set());
                for (const t of open) t.filled = holder.has(t) ? 1 : 0;
                for (const p of st.pizzas) {
                    if (p.serves && !before.get(p)) {
                        p.wasReady = true;
                        Sfx.play("notify", { v: 0.6 });
                    } else if (!p.serves && before.get(p)) p.wasReady = false;
                }
            }
            /** Rounds: the lead pizza ships once it is right, chaining through ready ones.
             *  Survival: the belt moves freely, so every finished pizza speeds off, wherever
             *  it rides - the oldest pizza is the rightmost, not the last index. */
            function shipChain() {
                if (!st) return;
                rebalanceServes();
                if (net && net.g && net.g.mode === "survival") {
                    for (let i = st.pizzas.length - 1; i >= 0; i--) {
                        const p = st.pizzas[i];
                        if (p && isDone(p)) shipPizza(i);
                    }
                    return;
                }
                while (st.pizzas.length) {
                    const i = st.pizzas.length - 1;
                    const p = st.pizzas[i];
                    if (!p || !isDone(p)) break;
                    shipPizza(i);
                }
            }
            function shipPizza(i) {
                const p = st.pizzas[i];
                if (!p) return;
                if (!p.serves) fillMostUrgent(p);
                const served = p.serves;
                st.made++;
                st.streak++;
                if (st.streak > st.best) st.best = st.streak;
                st.fx.push({
                    k: "fly",
                    x: p.x,
                    y: PIZZA_Y,
                    vx: 700,
                    sauce: p.sauce,
                    cov: p.cov,
                    cheese: p.cheese,
                    counts: p.counts.slice(),
                    t0: performance.now(),
                });
                Sfx.play("ding");
                removePizza(i);
                if (served) {
                    const j = st.tickets.indexOf(served);
                    if (j >= 0) st.tickets.splice(j, 1);
                }
                for (let k = st.pizzas.length - 1; k >= 0; k--) {
                    const pk = st.pizzas[k];
                    if (!pk.serves && matchesAnyOrder(pk)) {
                        pk.wasReady = true;
                        fillMostUrgent(pk);
                    }
                }
                sendScore(true);
            }
            /** Moves the survival belt and settles what reaches the end, a frame at a time. */
            function advanceBelt(dt) {
                if (!net || !st || st.out || st.ended) return;
                if (net.g.mode !== "survival") return;
                const v = beltSpeed(levelOf(st, Math.max(0, elapsed())));
                for (const p of st.pizzas) p.x += v * dt;
                beltPos += v * dt;
                for (let i = st.pizzas.length - 1; i >= 0; i--) {
                    const p = st.pizzas[i];
                    // an unfinished pizza is lost only once it has fully left the screen
                    if (p.x - PIZZA_R < Math.max(SHIP_X, screenEdges().r)) continue;
                    if (isDone(p)) shipPizza(i);
                    else {
                        st.fx.push({ k: "toss", x: p.x, y: PIZZA_Y, t0: performance.now() });
                        Sfx.play("toss", { v: 0.6 });
                        removePizza(i);
                        mistake();
                        if (st.out) return;
                    }
                }
                shipChain();
            }
            function mistake() {
                st.misses++;
                st.streak = 0;
                Sfx.play("buzz");
                if (st.misses >= MAX_MISTAKES && !st.out) {
                    st.out = true;
                    st.outAt = elapsed();
                    Sfx.later(350, "fired");
                    sendResult();
                }
                sendScore(true);
            }
            function endStation() {
                if (!st || st.ended) return;
                st.ended = true;
                Music.stop();
                sendScore(true);
                sendResult();
                Sfx.play("notify");
            }
            function canPlay() {
                const g = net && net.g;
                return !!(
                    net &&
                    st &&
                    g &&
                    g.phase === "play" &&
                    net.mySlot !== -1 &&
                    !g.left.has(me) &&
                    !st.out &&
                    !st.ended &&
                    elapsed() >= 0
                );
            }
            /** Applies one dragged ingredient to one pizza, recording it so Undo can take it back. */
            function applyIngredient(kind, id, slot) {
                if (!canPlay()) return;
                const p = st.pizzas[slot];
                if (!p) return;
                st.lastPizza = p;
                if (kind === "sauce") {
                    if (p.sauce !== id) {
                        p.sauce = id;
                        p.cov = 0;
                    }
                } else if (kind === "cheese") {
                    if (p.cheese) return;
                    p.cheese = 1;
                    p.drops.push({ kind: "cheese", id: 0 });
                    p.flashAt = performance.now();
                    Sfx.play("spread");
                } else if (kind === "tray") {
                    if (p.counts[id] >= 6) return;
                    p.counts[id]++;
                    p.drops.push({ kind: "top", id });
                    Sfx.play("pop");
                } else return;
                dropServe(p);
                const ready = isDone(p);
                if (ready && !p.wasReady) {
                    p.wasReady = true;
                    fillMostUrgent(p);
                } else if (!ready) p.wasReady = false;
                shipChain();
                sendScore(true);
            }
            /** Sweeping a held sauce bottle over a pizza paints it: coverage climbs with distance. */
            function paintSauce(slot, id, dist) {
                const p = st.pizzas[slot];
                if (!p) return;
                st.lastPizza = p;
                if (p.sauce === id && p.cov >= 100) return;
                if (p.sauce !== id) {
                    p.sauce = id;
                    p.cov = 0;
                    p.drops = p.drops.filter((d) => d.kind !== "sauce");
                    p.drops.push({ kind: "sauce", id });
                }
                const before = p.cov;
                p.cov = Math.min(100, p.cov + Math.max(1, Math.round(dist / 9)));
                if (before < SAUCE_DONE && p.cov >= SAUCE_DONE) {
                    p.flashAt = performance.now();
                    Sfx.play("spread");
                }
                dropServe(p);
                const ready = isDone(p);
                if (ready && !p.wasReady) {
                    p.wasReady = true;
                    fillMostUrgent(p);
                } else if (!ready) p.wasReady = false;
                shipChain();
                // this runs on every pointer move while painting, so let sendScore throttle it
                sendScore();
            }
            function undoDrop() {
                if (!canPlay()) return;
                const i = touchedPizza();
                if (i < 0) return;
                const p = st.pizzas[i];
                const last = p.drops.pop();
                if (last) {
                    if (last.kind === "top") p.counts[last.id] = Math.max(0, p.counts[last.id] - 1);
                    else if (last.kind === "cheese") p.cheese = 0;
                    else if (last.kind === "sauce") {
                        p.sauce = -1;
                        p.cov = 0;
                    }
                } else if (p.sauce !== -1) {
                    p.sauce = -1;
                    p.cov = 0;
                }
                dropServe(p);
                if (!isDone(p)) p.wasReady = false;
                Sfx.play("click");
                sendScore(true);
            }
            function matchesOrder(rec, p) {
                // the order is a minimum: extra cheese or toppings never spoil a pizza
                if (p.sauce !== rec.s || p.cov < SAUCE_DONE || p.cheese < rec.cheese) return false;
                const need = [0, 0, 0, 0];
                if (rec.a >= 0) need[rec.a] = rec.an;
                if (rec.b >= 0) need[rec.b] = rec.bn;
                for (let i = 0; i < 4; i++) if (p.counts[i] < need[i]) return false;
                return true;
            }
            /** A pizza counts as done when it matches any order still open on the rail. */
            function matchesAnyOrder(p) {
                return st.tickets.some((t) => !t.filled && matchesOrder(t.rec, p));
            }
            /** Once a pizza has served an order, it stays done for that order even though the
             *  order is no longer "open" on the rail. */
            function isDone(p) {
                return p.serves ? matchesOrder(p.serves.rec, p) : matchesAnyOrder(p);
            }
            /** If a served pizza stops matching its order, the order reopens. */
            function dropServe(p) {
                if (p.serves && !matchesOrder(p.serves.rec, p)) {
                    p.serves.filled = 0;
                    p.serves = null;
                    for (let k = st.pizzas.length - 1; k >= 0; k--) {
                        const pk = st.pizzas[k];
                        if (pk !== p && !pk.serves && matchesAnyOrder(pk)) {
                            pk.wasReady = true;
                            fillMostUrgent(pk);
                        }
                    }
                }
            }
            /** Finishing a pizza serves its own order when that one is still open; otherwise
             *  the matching order closest to expiring, wherever the pizza sits. */
            function fillMostUrgent(p) {
                const el = elapsed();
                let bestT = null;
                let bestLeft = Infinity;
                for (const t of st.tickets) {
                    if (t.filled || !matchesOrder(t.rec, p)) continue;
                    const left = t.pat - (el - t.born);
                    if (left < bestLeft) {
                        bestLeft = left;
                        bestT = t;
                    }
                }
                if (bestT) {
                    bestT.filled = 1;
                    p.serves = bestT;
                    Sfx.play("notify", { v: 0.6 });
                }
            }
            function sendResult() {
                if (!net || !st || st.sentResult || net.mySlot === -1) return Promise.resolve(null);
                st.sentResult = true;
                const res = {
                    made: st.made,
                    misses: st.misses,
                    best: st.best,
                    out: st.out ? 1 : 0,
                    surv: Math.max(0, Math.round(elapsed())),
                };
                const g = games.get(net.gid);
                const content = Object.assign({ v: 1, kind: "result" }, res);
                return sendGame(content, net.gid, endAfter(g, res, false)).catch(() => null);
            }
            function sendScore(force) {
                if (!net || !st || net.mySlot === -1) return;
                const now = performance.now();
                if (!force && now - net.lastScore < 400) return;
                net.lastScore = now;
                liveSend(
                    {
                        k: "score",
                        made: st.made,
                        misses: st.misses,
                        best: st.best,
                        lvl: levelOf(st, elapsed()),
                        out: st.out ? 1 : 0,
                        el: Math.max(0, Math.round(elapsed())),
                    },
                    null,
                    false,
                );
            }

            // ---- Integer guards and small helpers ----------------------------------------------
            function isInt(v) {
                return Number.isInteger(v) && Math.abs(v) < 1099511627776;
            }
            const $ = (id) => document.getElementById(id);
            function el(tag, attrs, text) {
                const node = document.createElement(tag);
                if (attrs)
                    for (const k of Object.keys(attrs)) {
                        if (k === "className") node.className = attrs[k];
                        else node.setAttribute(k, attrs[k]);
                    }
                if (text !== undefined) node.textContent = text;
                return node;
            }
            function storeGet(key) {
                try {
                    return window.localStorage.getItem(key);
                } catch (_) {
                    return null;
                }
            }
            function storeSet(key, value) {
                try {
                    window.localStorage.setItem(key, value);
                } catch (_) {}
            }
            function localpart(userId) {
                return String(userId || "").replace(/^@/, "").split(":")[0] || "someone";
            }
            /** The round's SFU, as its creator named it: { url, server } or null. */
            function sfuOf(c) {
                const u = c && c.sfu;
                if (typeof u !== "string" || !/^wss?:\/\/[^\s]{1,500}$/i.test(u)) return null;
                const sv = typeof c.sfu_server === "string" && c.sfu_server.length < 256 ? c.sfu_server : null;
                return sv ? { url: u, server: sv } : null;
            }
            function serverOf(userId) {
                const i = String(userId).indexOf(":");
                return i === -1 ? "" : String(userId).slice(i + 1);
            }
            const displayNames = new Map();
            function nameOf(userId) {
                return displayNames.get(userId) || localpart(userId);
            }
            function takeMember(ev) {
                if (!ev || ev.type !== "m.room.member" || typeof ev.state_key !== "string") return false;
                const c = ev.content || {};
                const dn = typeof c.displayname === "string" ? c.displayname.trim().slice(0, 64) : "";
                const before = displayNames.get(ev.state_key);
                if (dn) displayNames.set(ev.state_key, dn);
                else displayNames.delete(ev.state_key);
                return before !== displayNames.get(ev.state_key);
            }
            function newId() {
                const a = new Uint8Array(8);
                if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
                else for (let i = 0; i < 8; i++) a[i] = (Math.random() * 256) | 0;
                let s = "";
                for (const x of a) s += x.toString(16).padStart(2, "0");
                return s;
            }
            function dot(slot) {
                const d = el("span", { className: "dot", "aria-hidden": "true" });
                d.style.background = PLAYER_COLORS[slot % PLAYER_COLORS.length];
                return d;
            }
            function addMention(content, userIds, body) {
                const ids = (userIds || []).filter((u) => u && u !== me);
                content["m.mentions"] = ids.length ? { user_ids: ids } : {};
                if (ids.length && body) content.body = body;
                return content;
            }

            // ---- Rounds in the room (room events) ----------------------------------------------
            // gid -> { gid, creator, players, lt, phase, mode, secs, seed, startTs, endTs,
            //          results: Map user -> {made, misses, best, out, surv}, left, ts, sfu }
            const games = new Map();
            const seenEvents = new Set();
            const gameEvents = new Map(); // gid -> [{ id, sender }] for deleting
            const newEventGame = new Map();
            const deleted = new Set();
            function recordEvent(gid, id, sender, kind) {
                if (!id) return;
                let list = gameEvents.get(gid);
                if (!list) gameEvents.set(gid, (list = []));
                if (!list.some((e) => e.id === id)) list.push({ id, sender });
                if (kind === "new") newEventGame.set(id, gid);
            }
            function clampSecs(v) {
                return Math.max(30, Math.min(900, v));
            }
            function modeOf(c) {
                return c && c.mode === "survival" ? "survival" : "round";
            }
            function maybeDone(g) {
                if (g.phase !== "play") return;
                if (g.players.every((u) => g.results.has(u) || g.left.has(u))) g.phase = "done";
            }
            function ingest(ev) {
                if (!ev || ev.type !== EVENT_TYPE) return null;
                const c = ev.content || {};
                // Every event of this type feeds the game DAG (ZamGames.link needs the heads).
                if (typeof ev.event_id === "string") ZamGames.note(ev);
                const gid = ZamGames.gameIdOf(ev);
                if (c.v !== 1 || !isGameId(gid)) return null;
                const id = ev.event_id || gid + ":" + c.kind + ":" + ev.sender;
                if (seenEvents.has(id)) return null;
                seenEvents.add(id);
                recordEvent(gid, ev.event_id, ev.sender, c.kind);
                if (deleted.has(gid)) return null;
                const ts = Number(ev.origin_server_ts) || Date.now();
                const sender = ev.sender;
                let g = games.get(gid);
                const lt = isInt(c.lt) ? c.lt : 0;
                if (c.kind === "new") {
                    if (g) return null;
                    g = {
                        gid,
                        creator: sender,
                        players: [sender],
                        lt: new Map([[sender, lt]]),
                        phase: "lobby",
                        mode: modeOf(c),
                        secs: isInt(c.secs) ? clampSecs(c.secs) : 180,
                        results: new Map(),
                        left: new Set(),
                        ts,
                        sfu: sfuOf(c),
                    };
                    games.set(gid, g);
                    return g;
                }
                if (c.kind === "start" && !g && Array.isArray(c.players)) {
                    // The round's first event is out of reach: pick it up here.
                    g = {
                        gid,
                        creator: sender,
                        players: [],
                        lt: new Map(),
                        phase: "lobby",
                        mode: modeOf(c),
                        secs: isInt(c.secs) ? clampSecs(c.secs) : 180,
                        results: new Map(),
                        left: new Set(),
                        ts,
                    };
                    games.set(gid, g);
                }
                if (!g) {
                    // Not known yet (an event ahead of its genesis): a later read may bring it back.
                    seenEvents.delete(id);
                    return null;
                }
                g.ts = Math.max(g.ts, ts);
                if (c.kind === "join") {
                    if (g.phase !== "lobby") return null;
                    g.lt.set(sender, lt);
                    if (g.players.indexOf(sender) === -1 && g.players.length < MAX_PLAYERS) g.players.push(sender);
                    return g;
                }
                if (c.kind === "leave") {
                    const s = g.players.indexOf(sender);
                    if (s === -1) return null;
                    if (g.phase === "lobby") {
                        if (sender === g.creator) g.phase = "cancelled";
                        else g.players.splice(s, 1);
                    } else if (g.phase === "play") {
                        g.left.add(sender);
                        maybeDone(g);
                    }
                    return g;
                }
                if (c.kind === "start") {
                    if (g.phase !== "lobby" || sender !== g.creator) return null;
                    const list = Array.isArray(c.players) ? c.players.filter((u) => typeof u === "string").slice(0, MAX_PLAYERS) : [];
                    if (list[0] !== sender) return null;
                    g.players = list;
                    if (Array.isArray(c.lt)) list.forEach((u, i) => isInt(c.lt[i]) && g.lt.set(u, c.lt[i]));
                    g.mode = modeOf(c);
                    g.secs = isInt(c.secs) ? clampSecs(c.secs) : 180;
                    g.seed = isInt(c.seed) ? c.seed : 1;
                    if (!g.sfu) g.sfu = sfuOf(c);
                    g.startTs = ts;
                    g.phase = "play";
                    return g;
                }
                if (c.kind === "end") {
                    if (g.phase !== "play" || sender !== g.creator || g.mode !== "round") return null;
                    g.endTs = ts;
                    return g;
                }
                if (c.kind === "result") {
                    if (g.phase !== "play" && g.phase !== "done") return null;
                    if (g.players.indexOf(sender) === -1) return null;
                    if (g.results.has(sender)) return null;
                    if (![c.made, c.misses, c.best, c.out, c.surv].every(isInt)) return null;
                    if (c.made < 0 || c.made > 999 || c.misses < 0 || c.misses > 99) return null;
                    if (c.out !== 0 && c.out !== 1) return null;
                    if (c.surv < 0 || c.surv > 7200000) return null;
                    g.results.set(sender, { made: c.made, misses: c.misses, best: c.best, out: c.out, surv: c.surv });
                    maybeDone(g);
                    return g;
                }
                return null;
            }
            // A round nobody has touched for six hours is over, whatever its state.
            function stalled(g) {
                return (g.phase === "play" || g.phase === "lobby") && Date.now() - g.ts > 6 * 3600 * 1000;
            }
            function modeLabel(g) {
                if (g.mode === "survival") return "Survival";
                return g.secs % 60 === 0 ? g.secs / 60 + " min round" : g.secs + " s round";
            }
            /** Ranked rows: winners first, then the rest, then whoever never reported. */
            function standings(g) {
                return standingsOf(g, g.results);
            }
            function rankKey(g, res) {
                if (!res) return [1, 0, 0, 0];
                if (g.mode === "survival") return res.out ? [2, -res.made, res.misses, 0] : [0, -res.surv, -res.made, 0];
                return [0, -res.made, res.misses, 0];
            }
            function standingsOf(g, results) {
                const rows = g.players.map((u) => ({ u, res: results.get(u) || null }));
                return rows.sort((a, b) => {
                    const ka = rankKey(g, a.res);
                    const kb = rankKey(g, b.res);
                    for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
                    return a.u < b.u ? -1 : a.u > b.u ? 1 : 0;
                });
            }
            /**
             * The result of a round as Zam's game log records it: winners are the chefs at the top
             * of the standings (none when nobody reported, or when the top is shared: a draw), and
             * scores are integers (pizzas made; in survival, the seconds survived).
             */
            function outcomeOf(g, results) {
                const rows = standingsOf(g, results);
                const top = rows[0];
                const winners = [];
                if (top && top.res) {
                    const tk = rankKey(g, top.res).slice(0, 3).join(",");
                    rows.forEach((r) => {
                        if (r.res && rankKey(g, r.res).slice(0, 3).join(",") === tk) winners.push(r.u);
                    });
                }
                const scores = {};
                rows.forEach((r) => {
                    if (!r.res) return;
                    scores[r.u] = g.mode === "survival" ? Math.max(0, Math.round(r.res.surv / 1000)) : r.res.made;
                });
                return { winners: winners.length === 1 ? winners : [], scores };
            }
            /** The `end` field for a game event, when the game is over once that event lands; else undefined. */
            function endAfter(g, mine, leaving) {
                if (!g || g.phase !== "play") return undefined;
                const results = new Map(g.results);
                if (mine) results.set(me, mine);
                const left = new Set(g.left);
                if (leaving) left.add(me);
                if (!g.players.every((u) => results.has(u) || left.has(u))) return undefined;
                return outcomeOf(g, results);
            }
            function winnerText(g) {
                const s = standings(g);
                if (!s.length) return "Empty round";
                const top = s[0];
                if (!top.res) return "Abandoned";
                const who = top.u === me ? "You" : nameOf(top.u);
                if (g.mode === "survival") {
                    if (!top.res.out) return who + " survived " + Math.round(top.res.surv / 1000) + " s";
                    return who + " lasted longest";
                }
                return who + " made " + top.res.made + " pizzas";
            }
            function gameStatus(g) {
                const mine = g.players.indexOf(me) !== -1;
                if (g.phase === "cancelled") return { text: "Cancelled", done: true };
                if (g.phase === "done" || stalled(g)) return { text: winnerText(g), done: true };
                if (g.phase === "lobby")
                    return mine ? { text: g.players.length + " at the counter", go: false } : { text: "Join", go: true };
                return { text: modeLabel(g) + (mine ? " - play" : " - watch"), go: mine };
            }

            // ---- Lobby --------------------------------------------------------------------------
            function renderLobby() {
                const mine = [],
                    open = [],
                    done = [],
                    liveIn = [],
                    results = [];
                const list = Array.from(games.values()).sort((a, b) => b.ts - a.ts);
                for (const g of list) {
                    const st2 = gameStatus(g);
                    const isMine = g.players.indexOf(me) !== -1;
                    if (st2.done) {
                        if (isMine && g.phase !== "cancelled") done.push(g);
                        if (g.phase !== "cancelled" && g.results.size) results.push(g);
                    } else if (isMine) mine.push(g);
                    else if (g.phase === "lobby" && g.players.length < MAX_PLAYERS) open.push(g);
                    else if (g.phase === "play") liveIn.push(g);
                }
                // Rounds in progress that this device is not playing: a round waiting for chefs is not live.
                const live = ZamGames
                    .liveGames(liveIn.map((g) => ({ gid: g.gid, players: g.players.slice(), ts: g.ts, over: !!ZamGames.over(g.gid) })))
                    .map((d) => games.get(d.gid))
                    .filter((g) => !!g);
                fillList($("my-games"), $("my-empty"), mine);
                fillList($("open-games"), $("open-empty"), open);
                fillList($("live-games"), $("live-empty"), live);
                fillList($("done-games"), $("done-empty"), done.slice(0, 10));
                renderBoardSection(results);
            }
            /** The leaderboard over every finished, non-cancelled round with a result this device knows. */
            function renderBoardSection(results) {
                const rows = results.map((g) => ({ players: g.players.slice(), winners: outcomeOf(g, g.results).winners, ts: g.ts }));
                ZamGames.renderLeaderboard($("leaderboard"), ZamGames.leaderboard(rows), nameOf, avatarOf);
            }
            /** Rows show no avatar image: the widget has no avatar cache of its own. */
            function avatarOf() {
                return null;
            }
            // Until the room's games have been read, an empty list says it is searching.
            let lobbySearching = true;
            function setEmpty(empty, items) {
                if (empty.dataset.idle === undefined) empty.dataset.idle = empty.textContent.trim();
                empty.textContent = items.length === 0 && lobbySearching ? "Looking for games..." : empty.dataset.idle;
            }
            function fillList(ul, empty, items) {
                ul.textContent = "";
                empty.hidden = items.length > 0;
                setEmpty(empty, items);
                for (const g of items) {
                    const st2 = gameStatus(g);
                    const li = el("li");
                    const b = el("button", { type: "button" });
                    const dots = el("span", { className: "dots" });
                    g.players.forEach((_, s) => dots.appendChild(dot(s)));
                    b.appendChild(dots);
                    const others = g.players.filter((u) => u !== me).map(nameOf);
                    const who = g.players.indexOf(me) !== -1 ? (others.length ? "With " + others.join(", ") : "Just you") : others.join(", ");
                    b.appendChild(el("span", { className: "vs" }, who + " - " + modeLabel(g)));
                    const watch = g.phase === "play" && g.players.indexOf(me) === -1;
                    b.appendChild(el("span", { className: "tag" + (st2.go ? " go" : "") }, watch ? "Watch" : st2.text));
                    b.addEventListener("click", () => openGame(g.gid));
                    li.appendChild(b);
                    ul.appendChild(li);
                }
            }
            function showLobbyNote(text, isError) {
                const n = $("lobby-note");
                n.textContent = text || "";
                n.hidden = !text;
                n.className = "note" + (isError ? " err" : "");
            }

            // ---- Live transports ----------------------------------------------------------------
            // Raw widget API request, for actions the shared client block does not wrap.
            function hostRequest(action, data, timeoutMs) {
                return new Promise((resolve, reject) => {
                    let origin = null;
                    try {
                        origin = new URL(QUERY.get("parentUrl") || "").origin;
                    } catch (_) {}
                    if (!origin || origin === "null" || window.parent === window) {
                        reject(new Error("no host"));
                        return;
                    }
                    const requestId = "pz-" + newId();
                    const timer = setTimeout(() => {
                        window.removeEventListener("message", onMsg);
                        reject(new Error("timeout"));
                    }, timeoutMs || 30000);
                    function onMsg(ev) {
                        if (ev.source !== window.parent) return;
                        const m = ev.data;
                        if (!m || m.api !== "fromWidget" || m.requestId !== requestId || !("response" in m)) return;
                        clearTimeout(timer);
                        window.removeEventListener("message", onMsg);
                        if (m.response && m.response.error) reject(new Error(m.response.error.message || "error"));
                        else resolve(m.response || {});
                    }
                    window.addEventListener("message", onMsg);
                    window.parent.postMessage({ api: "fromWidget", widgetId: ZamWidget.widgetId, requestId, action, data }, origin);
                });
            }
            const SID = (Math.random() * 2147483647) | 0; // this page load, for de-duplicating
            let liveSeq = 0;
            const seenLive = new Set();
            const tdSeen = new Set(); // users heard from over to-device
            const slowUsers = new Set(); // users who asked for room events
            const lossyAt = new Map(); // user -> when a lossy message last went to them over to-device or the room
            const LOSSY_GAP_MS = 1000;
            const lk = { room: null, state: "off", gid: null, mid: null, users: new Map(), ids: new Map(), who: new Map() };
            function canTd() {
                return ZamWidget.hasCapability(CAP_TD_SEND);
            }
            /** The bits this device announces when it joins: 1 receives to-device, 2 can use LiveKit. */
            function myLt() {
                return (ZamWidget.hasCapability(CAP_TD_RECV) ? 1 : 0) | (lkPossible() ? 2 : 0);
            }
            function lkPossible() {
                return !!(window.LK && window.crypto && crypto.subtle && ZamWidget.hasCapability(CAP_RTC) && ZamWidget.hasCapability(CAP_LK_TOKEN));
            }
            /** How a message to `u` travels: "lk", "td" or "room". */
            function pathTo(u) {
                if (lk.room && lk.users.has(u)) return "lk";
                if (canTd() && !slowUsers.has(u)) {
                    const g = net && net.g;
                    if (tdSeen.has(u) || (g && (g.lt.get(u) || 0) & 1)) return "td";
                }
                return "room";
            }
            /**
             * Sends a live message to `to` (one user), or to every player and watcher. Each
             * recipient gets it once on its best path; duplicates over two paths are dropped
             * by the receiver (sid + q).
             */
            function liveSend(msg, to, lossy) {
                if (!net) return;
                msg.g = net.gid;
                msg.sid = SID;
                msg.q = ++liveSeq;
                msg.u = me;
                if (to) msg.to = to;
                const targets = to ? [to] : net.g.players.concat(Array.from(watchers.keys())).filter((u, i, a) => a.indexOf(u) === i);
                const td = [];
                let room = false,
                    viaLk = false;
                const now = performance.now();
                for (const u of targets) {
                    if (u === me) continue;
                    const p = pathTo(u);
                    if (p === "lk") {
                        viaLk = true;
                        continue;
                    }
                    // Lossy messages (station snapshots) have no LiveKit path here: they go over
                    // to-device or the room, at most one per second per recipient.
                    if (lossy) {
                        const last = lossyAt.get(u);
                        if (last !== undefined && now - last < LOSSY_GAP_MS) continue;
                        lossyAt.set(u, now);
                    }
                    if (p === "td") td.push(u);
                    else if (to || net.g.players.indexOf(u) !== -1) room = true; // watchers get no room events
                }
                if (viaLk && lk.room) {
                    try {
                        const opts = { reliable: !lossy, topic: "pz" };
                        const lkMsg = lk.mid ? Object.assign({ mid: lk.mid }, msg) : msg;
                        if (to && lk.ids.get(to)) opts.destinationIdentities = [lk.ids.get(to)];
                        lk.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(lkMsg)), opts).catch(() => {});
                    } catch (_) {}
                }
                if (td.length) {
                    const messages = {};
                    for (const u of td) messages[u] = { "*": msg };
                    hostRequest("send_to_device", { type: LIVE_TYPE, encrypted: false, messages }, 15000).catch(() => {
                        for (const u of td) tdSeen.delete(u);
                    });
                }
                if (room && ZamWidget.hasCapability(CAP_LIVE_SEND)) {
                    const now = performance.now();
                    const isScore = msg.k === "score";
                    if (!isScore || now - net.lastRoomScore >= 5000) {
                        if (isScore) net.lastRoomScore = now;
                        const content = Object.assign({ v: 1 }, msg);
                        content["m.mentions"] = {};
                        ZamWidget.sendEvent(LIVE_TYPE, content).catch(() => {});
                    }
                }
            }
            function receiveLive(msg, sender, via) {
                if (!msg || typeof msg !== "object" || typeof sender !== "string" || sender === me) return;
                if (!net || msg.g !== net.gid) return;
                if (msg.to && msg.to !== me) return;
                const key = msg.sid + ":" + msg.q;
                if (seenLive.has(key)) return;
                seenLive.add(key);
                if (seenLive.size > 4000) seenLive.delete(seenLive.values().next().value);
                if (via === "td") tdSeen.add(sender);
                onLive(msg, sender, via);
            }
            // to-device messages (MSC3819). The client block answers the request; this only reads it.
            window.addEventListener("message", (ev) => {
                if (ev.source !== window.parent) return;
                const m = ev.data;
                if (!m || m.api !== "toWidget" || m.action !== "send_to_device" || m.widgetId !== ZamWidget.widgetId) return;
                const d = m.data || {};
                if (d.type !== LIVE_TYPE) return;
                receiveLive(d.content, d.sender, "td");
            });

            // LiveKit (MSC4515 + MSC4533): a data-only connection to an SFU, in a MatrixRTC slot
            // of this round's own. Zam relays get_token to the homeserver's MSC4195 endpoint
            // unchanged and answers with its body, { jwt }. No m.rtc.member event is sent, so no
            // call shows in the room. Everyone in a round uses the SFU its creator named in the
            // `new` event (a token for a remote SFU comes over federation), so players on
            // different homeservers still meet in one LiveKit room; a round without one uses
            // each player's own SFU, which joins everyone who shares a homeserver.
            function lkTransports() {
                return hostRequest("org.matrix.msc4515.get_rtc_transports", {}, 10000).then((tr) => {
                    const list = (tr && Array.isArray(tr.rtc_transports) && tr.rtc_transports) || [];
                    // Only m.livekit names the SFU itself; the older "livekit" focus names a JWT
                    // service, which the homeserver endpoint does not take.
                    return list.filter((x) => x && x.type === "m.livekit" && typeof x.url === "string" && /^wss?:\/\//i.test(x.url));
                });
            }
            /** The `sfu` fields a new round carries, or none. */
            async function ownSfuFields() {
                if (!lkPossible()) return {};
                try {
                    const t = (await Promise.race([lkTransports(), new Promise((r) => setTimeout(() => r([]), 3000))]))[0];
                    return t ? { sfu: t.url, sfu_server: typeof t.server_name === "string" ? t.server_name : serverOf(me) } : {};
                } catch (_) {
                    return {};
                }
            }
            function randomMemberId() {
                const b = new Uint8Array(16);
                crypto.getRandomValues(b);
                return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
            }
            function b64(bytes) {
                let bin = "";
                for (const x of bytes) bin += String.fromCharCode(x);
                return btoa(bin).replace(/=+$/, "");
            }
            /**
             * MSC4195 identity: unpadded base64 of SHA-256 over the canonical JSON of
             * [sender, member_id]. The homeserver signs it from the authenticated user, so a
             * message's claim (u, mid) is checked against the participant that sent it.
             */
            async function lkIdentity(user, mid) {
                const json = JSON.stringify([user, mid]);
                const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json)));
                return b64(h);
            }
            function sameB64(a, b) {
                const n = (x) => x.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
                return n(a) === n(b);
            }
            /** Resolves the Matrix user behind a participant, or null when the claim fails. */
            async function lkUserOf(participant, msg) {
                const id = participant && participant.identity;
                if (typeof id !== "string") return null;
                const known = lk.who.get(id);
                if (known) return known;
                const claimed = msg && msg.u;
                if (typeof claimed !== "string") return null;
                // lk-jwt-service style identities are "@user:server:device".
                if (id.startsWith(claimed + ":")) {
                    lk.who.set(id, claimed);
                    return claimed;
                }
                if (typeof msg.mid !== "string" || msg.mid.length > 128) return null;
                if (!sameB64(await lkIdentity(claimed, msg.mid), id)) return null;
                lk.who.set(id, claimed);
                return claimed;
            }
            async function lkStart(gid) {
                if (!lkPossible() || lk.gid === gid) return;
                lkStop();
                lk.gid = gid;
                lk.state = "connecting";
                try {
                    const g = games.get(gid);
                    let target = g && g.sfu;
                    if (!target) {
                        const t = (await lkTransports())[0];
                        if (!t) throw new Error("no SFU");
                        target = { url: t.url, server: typeof t.server_name === "string" ? t.server_name : serverOf(me) };
                    }
                    const mid = randomMemberId();
                    const tok = await hostRequest(
                        "org.matrix.msc4533.rtc_livekit_get_token",
                        {
                            server_name: target.server,
                            url: target.url,
                            room_id: ZamWidget.roomId,
                            slot_id: SLOT_PREFIX + gid,
                            member_id: mid,
                        },
                        15000,
                    );
                    if (!tok || typeof tok.jwt !== "string") throw new Error("no token");
                    if (lk.gid !== gid) return;
                    const room = new LK.Room({});
                    const sendLkHi = () => {
                        if (lk.room !== room) return;
                        try {
                            const msg = { k: "hi", g: gid, sid: SID, q: ++liveSeq, u: me, mid };
                            room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable: true, topic: "pz" }).catch(() => {});
                        } catch (_) {}
                    };
                    // Messages are handled in arrival order even though checking a sender is async.
                    let chain = Promise.resolve();
                    room.on(LK.RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
                        if (topic && topic !== "pz") return;
                        let msg;
                        try {
                            msg = JSON.parse(new TextDecoder().decode(payload));
                        } catch (_) {
                            return;
                        }
                        chain = chain.then(async () => {
                            const u = await lkUserOf(participant, msg);
                            if (!u || lk.room !== room) return;
                            lk.users.set(u, performance.now());
                            lk.ids.set(u, participant.identity);
                            receiveLive(msg, u, "lk");
                        }).catch(() => {});
                    });
                    room.on(LK.RoomEvent.ParticipantConnected, () => sendLkHi());
                    room.on(LK.RoomEvent.ParticipantDisconnected, (p) => {
                        lk.who.delete(p.identity);
                        for (const [u, id] of lk.ids)
                            if (id === p.identity) {
                                lk.ids.delete(u);
                                lk.users.delete(u);
                            }
                    });
                    room.on(LK.RoomEvent.Disconnected, () => {
                        if (lk.room !== room) return;
                        lk.room = null;
                        lk.users.clear();
                        lk.state = "off";
                        renderHud();
                    });
                    await room.connect(typeof tok.url === "string" && /^wss?:\/\//i.test(tok.url) ? tok.url : target.url, tok.jwt, { autoSubscribe: false });
                    if (lk.gid !== gid) {
                        room.disconnect();
                        return;
                    }
                    lk.room = room;
                    lk.mid = mid;
                    lk.state = "on";
                    sendLkHi();
                } catch (e) {
                    if (lk.gid === gid) lk.state = "failed";
                }
                renderHud();
            }
            function lkStop() {
                lk.gid = null;
                const r = lk.room;
                lk.room = null;
                lk.users.clear();
                lk.ids.clear();
                lk.who.clear();
                lk.mid = null;
                lk.state = "off";
                if (r)
                    try {
                        r.disconnect();
                    } catch (_) {}
            }

            // ---- Netcode -------------------------------------------------------------------------
            // net: the live round on screen, or null. spect: what a spectator is watching.
            let net = null;
            const spect = { user: null, data: null, at: 0, askedAt: 0 };
            /**
             * What the spectator view says about the chef it watches: connecting until the first
             * snapshot, the result once the station has ended, waiting when snapshots stop, else live.
             */
            function watchStatus() {
                if (!spect.user) return "";
                const who = nameOf(spect.user);
                if (!spect.data) {
                    const waited = performance.now() - spect.askedAt;
                    return waited > 6000 ? "Still connecting to " + who + "'s counter (no direct link yet)..." : "Connecting to " + who + "'s counter...";
                }
                if (spect.data.end) {
                    return who + " finished: " + spect.data.made + " pizzas, " + spect.data.misses + " mistakes" + (spect.data.out ? " (fired)" : "") + ".";
                }
                if (performance.now() - spect.at > 2500) return "Waiting for " + who + "'s counter...";
                return "Watching " + who + ": " + spect.data.made + " pizzas, " + spect.data.misses + " mistakes";
            }
            function sentence(s) {
                return /[.!?]$/.test(s) ? s : s + ".";
            }
            const watchers = new Map(); // user -> last heard (liveSend targets)
            function isWatching() {
                if (!net) return false;
                if (net.mySlot === -1) return true;
                return !!(spect.user && (net.g.left.has(me) || (st && (st.out || st.ended))));
            }
            function openNet(g) {
                const t0 = isInt(g.startTs) ? g.startTs : Date.now();
                const playing = g.players.indexOf(me) !== -1 && !g.left.has(me);
                net = {
                    gid: g.gid,
                    g,
                    mySlot: g.players.indexOf(me),
                    t0,
                    scores: new Map(),
                    heard: new Map(),
                    watchersOfMe: new Map(),
                    lastSnap: 0,
                    lastWatch: 0,
                    lastBeat: 0,
                    lastScore: 0,
                    lastRoomScore: 0,
                };
                watchers.clear();
                const prevRes = g.results.get(me);
                if (playing && !prevRes) {
                    resetStation(isInt(g.seed) ? g.seed : 1);
                    const elNow = Date.now() - t0 - COUNTDOWN_MS;
                    if (elNow > 0) {
                        st.lastEl = elNow;
                        st.nextSpawn = elNow + 600;
                        st.lastBeep = 2;
                        st.lastWarn = Math.floor(elNow / 1000);
                    }
                    Music.start();
                } else if (playing && prevRes) {
                    resetStation(isInt(g.seed) ? g.seed : 1);
                    st.made = prevRes.made;
                    st.misses = prevRes.misses;
                    st.best = prevRes.best;
                    st.out = prevRes.out === 1;
                    st.ended = true;
                    st.sentResult = true;
                } else {
                    st = null;
                }
                liveSend({ k: "hi" });
                if (spect.user && spect.user !== me) liveSend({ k: "watch", target: spect.user }, spect.user);
                lkStart(g.gid);
            }
            function closeNet() {
                if (net && spect.user) liveSend({ k: "watch", target: null }, spect.user);
                net = null;
                st = null;
                watchers.clear();
                lkStop();
                Music.stop();
            }
            function validSnap(msg) {
                if (![msg.made, msg.misses, msg.lvl, msg.out, msg.el].every(isInt)) return null;
                if (msg.made < 0 || msg.made > 999 || msg.misses < 0 || msg.misses > 99 || msg.out !== 0 && msg.out !== 1 || msg.el < 0 || msg.el > 7200000) return null;
                if (msg.end !== undefined && msg.end !== 0 && msg.end !== 1) return null;
                if (!Array.isArray(msg.q) || msg.q.length % 18 !== 0 || msg.q.length / 18 > MAX_TICKETS) return null;
                if (!msg.q.every(isInt)) return null;
                for (let o = 0; o < msg.q.length; o += 18) {
                    const s = msg.q[o],
                        ch = msg.q[o + 1],
                        a = msg.q[o + 2],
                        an = msg.q[o + 3],
                        b = msg.q[o + 4],
                        bn = msg.q[o + 5],
                        sauce = msg.q[o + 8],
                        cov = msg.q[o + 9],
                        pCh = msg.q[o + 10],
                        filled = msg.q[o + 17];
                    if (s < -1 || s >= SAUCES.length) return null;
                    if (ch !== 0 && ch !== 1) return null;
                    if (a < -1 || a >= TOPPINGS.length || b < -1 || b >= TOPPINGS.length) return null;
                    if (an < 0 || an > 9 || bn < 0 || bn > 9) return null;
                    if (sauce < -2 || sauce >= SAUCES.length) return null;
                    if (cov < 0 || cov > 100 || (pCh !== 0 && pCh !== 1)) return null;
                    for (let k = 0; k < 4; k++) if (msg.q[o + 11 + k] < 0 || msg.q[o + 11 + k] > 9) return null;
                    if (filled !== 0 && filled !== 1) return null;
                }
                return { made: msg.made, misses: msg.misses, lvl: msg.lvl, out: msg.out, el: msg.el, q: msg.q, end: msg.end === 1 };
            }
            function snapMsg(to) {
                const q = [];
                const el = Math.max(0, elapsed());
                const n = Math.min(MAX_TICKETS, Math.max(st.tickets.length, st.pizzas.length));
                for (let i = 0; i < n; i++) {
                    const t = st.tickets[i];
                    const p = st.pizzas[i];
                    if (t) q.push(t.rec.s, t.rec.cheese, t.rec.a, t.rec.an, t.rec.b, t.rec.bn, Math.max(0, t.pat - (el - t.born)), t.pat);
                    else q.push(-1, 0, -1, 0, -1, 0, 0, 0);
                    if (p) q.push(p.sauce, p.cov, p.cheese, p.counts[0], p.counts[1], p.counts[2], p.counts[3], Math.round(p.x), isDone(p) ? 1 : 0);
                    else q.push(-2, 0, 0, 0, 0, 0, 0, 0, 0);
                    q.push(t && t.filled ? 1 : 0);
                }
                return { k: "snap", to, made: st.made, misses: st.misses, lvl: levelOf(st, el), out: st.out ? 1 : 0, el, q, end: st.ended ? 1 : 0 };
            }
            function onLive(msg, sender, via) {
                if (!net) return;
                const g = net.g;
                watchers.set(sender, Date.now());
                net.heard.set(sender, Date.now());
                // Any message from a spectator renews their watch lease (they also re-send `watch`).
                if (net.watchersOfMe.has(sender)) net.watchersOfMe.set(sender, Date.now());
                switch (msg.k) {
                    case "hi":
                        return;
                    case "slow":
                        slowUsers.add(sender);
                        return;
                    case "score": {
                        if (g.players.indexOf(sender) === -1) return;
                        if (![msg.made, msg.misses, msg.best, msg.lvl, msg.out, msg.el].every(isInt)) return;
                        if (msg.made < 0 || msg.made > 999 || msg.misses < 0 || msg.misses > 99) return;
                        if (msg.out !== 0 && msg.out !== 1) return;
                        if (msg.el < 0 || msg.el > 7200000) return;
                        net.scores.set(sender, { made: msg.made, misses: msg.misses, best: msg.best, lvl: msg.lvl, out: msg.out, el: msg.el });
                        renderBoard();
                        return;
                    }
                    case "watch": {
                        // Only chefs answer watch requests; the sender is a spectator.
                        if (net.mySlot === -1) return;
                        if (msg.target === me) net.watchersOfMe.set(sender, Date.now());
                        else net.watchersOfMe.delete(sender);
                        renderBoard();
                        return;
                    }
                    case "snap": {
                        if (msg.to !== me || g.players.indexOf(sender) === -1) return;
                        if (spect.user && spect.user !== sender) return;
                        const d = validSnap(msg);
                        if (!d) return;
                        spect.user = sender;
                        spect.data = d;
                        spect.at = performance.now();
                        renderBoard();
                        return;
                    }
                }
            }
            function netTick() {
                if (!net) return;
                const now = performance.now();
                const g = net.g;
                const playing = net.mySlot !== -1 && !g.left.has(me);
                if (g.phase === "play" && st && playing) {
                    const el = Date.now() - net.t0 - COUNTDOWN_MS;
                    const endMs = endMsOf(g);
                    if (!st.ended && el >= endMs) endStation();
                    else stationStep(el);
                }
                // Keep the watch request alive while this device watches a chef (the chef drops a
                // spectator that has been silent for six seconds).
                if (spect.user && spect.user !== me && now - net.lastWatch > 2000) {
                    net.lastWatch = now;
                    liveSend({ k: "watch", target: spect.user }, spect.user);
                }
                // Station snapshots for whoever is watching this chef: about 3 a second while the
                // station runs, then one every 2 s after it ends so spectators still see the result.
                if (playing && net.watchersOfMe.size && st && now - net.lastSnap > (st.ended ? 2000 : 300)) {
                    net.lastSnap = now;
                    for (const [u] of net.watchersOfMe) liveSend(snapMsg(u), u, true);
                }
                for (const [u, t] of net.watchersOfMe) if (Date.now() - t > 6000) net.watchersOfMe.delete(u);
                for (const [u, t] of watchers) if (Date.now() - t > 9000) watchers.delete(u);
                // Heartbeat so the board keeps moving even when nobody acts.
                if (playing && st && !st.ended && now - net.lastBeat > 2000) {
                    net.lastBeat = now;
                    sendScore(true);
                }
            }
            setInterval(netTick, 250);

            // ---- Sounds ---------------------------------------------------------------------------
            Sfx.define({
                spread(o) {
                    Sfx.noise({ f: 500, f2: 1600, ft: "lowpass", q: 0.8, d: 0.28, a: 0.05, v: 0.2 * o.v });
                },
                pop(o) {
                    Sfx.tone({ f: 880, f2: 1350, type: "square", d: 0.05, v: 0.12 * o.v });
                },
                ding(o) {
                    Sfx.notes([[880, 0, 0.12], [1320, 0.08, 0.2]], { type: "sine", v: 0.16 * o.v });
                },
                tip(o) {
                    Sfx.notes([[1047, 0, 0.08], [1319, 0.07, 0.08], [1568, 0.14, 0.14]], { type: "triangle", v: 0.14 * o.v });
                },
                buzz(o) {
                    Sfx.tone({ f: 170, f2: 120, type: "square", d: 0.26, v: 0.1 * o.v });
                },
                toss(o) {
                    Sfx.noise({ f: 900, f2: 250, ft: "bandpass", q: 0.9, d: 0.3, v: 0.16 * o.v });
                },
                beep(o) {
                    Sfx.tone({ f: 700, type: "sine", d: 0.08, v: 0.12 * o.v });
                },
                go(o) {
                    Sfx.notes([[523, 0, 0.1], [784, 0.1, 0.22]], { type: "triangle", v: 0.16 * o.v });
                },
                fired(o) {
                    Sfx.notes([[392, 0, 0.2], [311, 0.2, 0.2], [262, 0.4, 0.4]], { type: "triangle", v: 0.16 * o.v });
                },
                warn(o) {
                    Sfx.tone({ f: 1200, type: "sine", d: 0.05, v: 0.08 * o.v });
                },
            });

            // ---- Background music ---------------------------------------------------------------
            // The Tarantella Napoletana itself: a MIDI file parsed into note events and
            // looped, synthesised with Web Audio like the sound effects. It follows the
            // mute toggle and stops with the round.
            const Music = (() => {
                // [start ms, note, velocity, duration ms, channel], from the MIDI
                /*__TUNE__*/
                let ctx = null;
                let master = null;
                let nb = null;
                let anchor = 0;
                let idx = 0;
                let loop = 0;
                let timer = 0;
                let playing = false;
                function midi(m) {
                    return 440 * Math.pow(2, (m - 69) / 12);
                }
                function ensure() {
                    const C = window.AudioContext || window.webkitAudioContext;
                    if (!C) return null;
                    if (!ctx) {
                        ctx = new C();
                        master = ctx.createGain();
                        master.gain.value = 0.5;
                        const comp = ctx.createDynamicsCompressor();
                        master.connect(comp);
                        comp.connect(ctx.destination);
                    }
                    if (ctx.state === "suspended") ctx.resume().catch(() => {});
                    return ctx;
                }
                function noiseBuf() {
                    if (!nb) {
                        nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
                        const d = nb.getChannelData(0);
                        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
                    }
                    return nb;
                }
                function voice(t, f, v, dur, det, atk) {
                    const o = ctx.createOscillator();
                    o.type = "triangle";
                    o.frequency.value = f;
                    o.detune.value = det || 0;
                    // a lowpass keeps the triangles warm instead of brassy
                    const lp = ctx.createBiquadFilter();
                    lp.type = "lowpass";
                    lp.frequency.value = 4200;
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(v, t + (atk || 0.02));
                    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                    o.connect(lp);
                    lp.connect(g);
                    g.connect(master);
                    o.start(t);
                    o.stop(t + dur + 0.05);
                }
                function tamb(t, v) {
                    const src = ctx.createBufferSource();
                    src.buffer = noiseBuf();
                    const f = ctx.createBiquadFilter();
                    f.type = "highpass";
                    f.frequency.value = 6000;
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(v, t);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
                    src.connect(f);
                    f.connect(g);
                    g.connect(master);
                    src.start(t, Math.random() * 0.5);
                    src.stop(t + 0.08);
                }
                function fire(ev, t) {
                    if (ev[4] === 9) {
                        // percussion channel: castanet and tambourine ticks
                        tamb(t, (ev[2] / 127) * 0.1);
                        return;
                    }
                    voice(t, midi(ev[1]), (ev[2] / 127) * 0.18, Math.max(0.08, ev[3] / 1000), 0);
                }
                function schedule() {
                    if (!playing) return;
                    const c = ensure();
                    if (!c || c.state !== "running") {
                        if (c && playing) anchor = c.currentTime + 0.05;
                        return;
                    }
                    const L = TUNE.length / 1000;
                    while (anchor + loop * L + TUNE.events[idx][0] / 1000 < c.currentTime + 0.25) {
                        const t = anchor + loop * L + TUNE.events[idx][0] / 1000;
                        // muted still advances the song, so unmuting resumes on the beat
                        if (!Sfx.muted && t >= c.currentTime - 0.05) fire(TUNE.events[idx], t);
                        idx++;
                        if (idx >= TUNE.events.length) {
                            idx = 0;
                            loop++;
                        }
                    }
                }
                function unlock() {
                    if (!playing || Sfx.muted) return;
                    const c = ensure();
                    if (c && c.state === "suspended") c.resume().catch(() => {});
                }
                for (const t of ["pointerdown", "keydown", "touchstart"])
                    window.addEventListener(t, unlock, { capture: true, passive: true });
                return {
                    start() {
                        if (playing) return;
                        const c = ensure();
                        if (!c) return;
                        playing = true;
                        idx = 0;
                        loop = 0;
                        anchor = c.currentTime + 0.05;
                        timer = setInterval(schedule, 100);
                        schedule();
                    },
                    stop() {
                        playing = false;
                        if (timer) clearInterval(timer);
                        timer = 0;
                    },
                    get playing() {
                        return playing;
                    },
                };
            })();

            // ---- Drawing --------------------------------------------------------------------------
            const canvas = $("kitchen");
            const ctx = canvas.getContext("2d");
            const view = {
                gid: null,
                scale: 1,
                ox: 0,
                oy: 0,
                dpr: 1,
                cardOpen: false,
                doneSeen: -1,
                leaveArmed: false,
                deleteArmed: false,
            };
            let hits = [];
            let hudAt = 0;
            let beltPos = 0; // how far the belt surface has travelled, in world units
            let artNoLabels = false; // set by dev/render-art.js: the invite card has no ingredient names
            function resize() {
                const r = $("stage").getBoundingClientRect();
                const dpr = window.devicePixelRatio || 1;
                const cw = Math.max(1, Math.round(r.width * dpr));
                const ch = Math.max(1, Math.round(r.height * dpr));
                view.dpr = dpr;
                view.scale = Math.min(r.width / W, r.height / H);
                view.ox = (r.width - W * view.scale) / 2;
                view.oy = (r.height - H * view.scale) / 2;
                // setting the size wipes the canvas, and a ResizeObserver runs after this
                // frame's draw, so repaint at once or the screen shows blank until the next one
                if (canvas.width === cw && canvas.height === ch) return;
                canvas.width = cw;
                canvas.height = ch;
                if (view.gid) {
                    try {
                        draw(0);
                    } catch (e) {
                        console.error(e);
                    }
                }
            }
            function themeColors() {
                return document.documentElement.getAttribute("data-theme") === "dark"
                    ? {
                          wall: "#2c1a2e",
                          wallDark: "#1b1020",
                          tile: "#3b2a3d",
                          tileLine: "#2a1c2d",
                          counter: "#34233a",
                          cabPanel: "#43304a",
                          cabLine: "#22152a",
                          top: "#4d3446",
                          woodHi: "#7a5a6c",
                          woodLine: "#22151f",
                          shelf: "#5b4256",
                          belt: "#262c37",
                          beltDeep: "#171c25",
                          plate: "#4e5a6c",
                          plateEdge: "#262d39",
                          plateHi: "#8593a8",
                          rail: "#0f1218",
                          railHi: "#3d4758",
                          metal: "#5a6474",
                          metalHi: "#9aa4b4",
                          metalDark: "#343b47",
                          trayIn: "#2c323c",
                          paper: "#e4dece",
                          paperInk: "#2a2118",
                          paperMute: "#6b5d50",
                          label: "#efe6d0",
                          board: "#1d2230",
                          screenInk: "#eef1f7",
                          screenMute: "#9aa6ba",
                          screenHead: "#7fb0ff",
                          boardLine: "#334055",
                          bezel: "#0c0e14",
                          chalk: "#cfd6c8",
                          undo: "#4a3a4f",
                          undoEdge: "#21172a",
                          check: "#5fd08e",
                          glow: "#e06a4f",
                          alert: "#ff7a6a",
                          ink: "#e8e4da",
                      }
                    : {
                          wall: "#eba877",
                          wallDark: "#c57b49",
                          tile: "#f7e6cc",
                          tileLine: "#dcb68f",
                          counter: "#8a5a2c",
                          cabPanel: "#a46d37",
                          cabLine: "#6a3f1b",
                          top: "#c48b4b",
                          woodHi: "#eeca94",
                          woodLine: "#7a4a1d",
                          shelf: "#9c6a3a",
                          belt: "#5f6873",
                          beltDeep: "#424b56",
                          plate: "#c9d1db",
                          plateEdge: "#6e7987",
                          plateHi: "#f6f9fc",
                          rail: "#2b3139",
                          railHi: "#7b8796",
                          metal: "#9ca5af",
                          metalHi: "#e3e9f0",
                          metalDark: "#5f6974",
                          trayIn: "#5b6471",
                          paper: "#fffaf0",
                          paperInk: "#2a2118",
                          paperMute: "#6d6152",
                          label: "#fff5dc",
                          board: "#fbfcfe",
                          screenInk: "#2a2118",
                          screenMute: "#6d6152",
                          screenHead: "#2f6fb4",
                          boardLine: "#d3d9e2",
                          bezel: "#3a414d",
                          chalk: "#e8efe6",
                          undo: "#fff3dc",
                          undoEdge: "#b9a68a",
                          check: "#2f9d5a",
                          glow: "#c2452d",
                          alert: "#c0392b",
                          ink: "#2a2118",
                      };
            }
            function rr(x, y, w, h, r) {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.arcTo(x + w, y, x + w, y + h, r);
                ctx.arcTo(x + w, y + h, x, y + h, r);
                ctx.arcTo(x, y + h, x, y, r);
                ctx.arcTo(x, y, x + w, y, r);
                ctx.closePath();
            }
            /** Deterministic topping spots so every device places the same dots. */
            function spotFor(type, k, r) {
                const ang = (((type * 137 + k * 91) % 360) + k * 47) * (Math.PI / 180);
                const rad = r * (0.34 + ((k * 13 + type * 5) % 5) * 0.09);
                return [Math.cos(ang) * rad, Math.sin(ang) * rad];
            }
            /** Soft drop shadow for the next fills. Pair every call with clearShadow(). */
            function setShadow(blur, oy, alpha) {
                ctx.shadowColor = "rgba(30,14,4," + (alpha == null ? 0.35 : alpha) + ")";
                ctx.shadowBlur = blur;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = oy || 0;
            }
            function clearShadow() {
                ctx.shadowColor = "rgba(0,0,0,0)";
                ctx.shadowBlur = 0;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 0;
            }
            /** Cartoon text: a fat dark outline round the fill, with a small drop shadow. */
            function stickerText(text, x, y, fill, lw) {
                ctx.lineJoin = "round";
                ctx.lineWidth = lw || 5;
                ctx.strokeStyle = "rgba(30,12,4,0.92)";
                setShadow(4, 2, 0.55);
                ctx.strokeText(text, x, y);
                clearShadow();
                ctx.fillStyle = fill;
                ctx.fillText(text, x, y);
            }
            /** A small rounded paper tag with bold text, centred on cx with its top at y. */
            function paperTag(text, cx, y, T, size) {
                ctx.font = "700 " + (size || 11) + "px 'Segoe UI', system-ui, sans-serif";
                const w = Math.ceil(ctx.measureText(text).width) + 12;
                ctx.fillStyle = T.label;
                rr(cx - w / 2, y, w, 16, 5);
                ctx.fill();
                ctx.strokeStyle = "rgba(60,36,12,0.45)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = T.paperInk;
                ctx.textAlign = "center";
                ctx.fillText(text, cx, y + 12);
                ctx.textAlign = "left";
            }
            /** Blob outline with a few deterministic sine bumps, so no disc is a perfect circle. */
            function blobPath(x, y, rad, seed) {
                const N = 36;
                ctx.beginPath();
                for (let i = 0; i <= N; i++) {
                    const a = (i / N) * Math.PI * 2;
                    const k = 1 + 0.035 * Math.sin(3 * a + seed) + 0.025 * Math.sin(5 * a + seed * 1.7) + 0.015 * Math.sin(8 * a + seed * 0.6);
                    const px = x + Math.cos(a) * rad * k;
                    const py = y + Math.sin(a) * rad * k;
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
            }
            function drawTopping(x, y, type, r) {
                const t = TOPPINGS[type];
                const LINE = "rgba(40,20,10,0.55)";
                ctx.save();
                ctx.translate(x, y);
                ctx.lineJoin = "round";
                if (type === 0) {
                    // pepperoni: a red disc with fat darker specks and a glint
                    ctx.fillStyle = t.color;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = LINE;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                    ctx.fillStyle = "#8e241d";
                    for (let k = 0; k < 4; k++) {
                        const a = k * 1.57 + 0.5;
                        const d = r * (k % 2 ? 0.52 : 0.3);
                        ctx.beginPath();
                        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.17, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.fillStyle = "rgba(255,255,255,0.5)";
                    ctx.beginPath();
                    ctx.arc(-r * 0.38, -r * 0.42, r * 0.16, 0, Math.PI * 2);
                    ctx.fill();
                } else if (type === 1) {
                    // mushroom: a sliced cross section, cream flesh under a brown cap edge
                    ctx.fillStyle = "#f2e4cc";
                    ctx.strokeStyle = LINE;
                    ctx.lineWidth = 1.2;
                    rr(-r * 0.32, r * 0.05, r * 0.64, r * 0.85, r * 0.22);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = t.color;
                    ctx.beginPath();
                    ctx.arc(0, r * 0.12, r * 0.95, Math.PI, 0);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = "#f2e4cc";
                    ctx.beginPath();
                    ctx.arc(0, r * 0.12, r * 0.7, Math.PI, 0);
                    ctx.closePath();
                    ctx.fill();
                    ctx.strokeStyle = "rgba(255,255,255,0.6)";
                    ctx.lineWidth = Math.max(1, r * 0.12);
                    ctx.beginPath();
                    ctx.arc(0, r * 0.12, r * 0.84, Math.PI * 1.2, Math.PI * 1.42);
                    ctx.stroke();
                } else if (type === 2) {
                    // anchovy: a silvery brown fillet with a pale belly stripe
                    ctx.rotate(-0.6);
                    ctx.fillStyle = t.color;
                    ctx.strokeStyle = LINE;
                    ctx.lineWidth = 1.2;
                    rr(-r * 1.2, -r * 0.42, r * 2.4, r * 0.84, r * 0.42);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = "#cfc9b8";
                    rr(-r * 0.95, -r * 0.26, r * 1.9, r * 0.18, r * 0.09);
                    ctx.fill();
                    ctx.fillStyle = "rgba(255,255,255,0.55)";
                    rr(-r * 0.7, -r * 0.3, r * 0.5, r * 0.07, r * 0.03);
                    ctx.fill();
                } else {
                    // olive: a dark ring with a glossy highlight
                    ctx.strokeStyle = LINE;
                    ctx.lineWidth = r * 0.7 + 2.4;
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.strokeStyle = t.color;
                    ctx.lineWidth = r * 0.7;
                    ctx.stroke();
                    ctx.strokeStyle = "rgba(255,255,255,0.7)";
                    ctx.lineWidth = Math.max(1, r * 0.16);
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.8, Math.PI * 1.15, Math.PI * 1.4);
                    ctx.stroke();
                }
                ctx.restore();
            }
            /** One sauce bottle: body centred on (cx, cy), nozzle tip DISP_H/2 below it. The
             *  holder, the bottle in hand and the thrown bottle all draw through this. */
            function drawBottle(cx, cy, id, rot, nozzle) {
                const S = SAUCES[id];
                ctx.save();
                ctx.translate(cx, cy);
                if (rot) ctx.rotate(rot);
                ctx.lineJoin = "round";
                ctx.strokeStyle = "rgba(30,12,4,0.5)";
                ctx.lineWidth = 1.2;
                setShadow(5, 3, 0.3);
                // nozzle: a short neck and a cone whose tip sits DISP_H / 2 below the centre
                ctx.fillStyle = nozzle;
                ctx.beginPath();
                ctx.moveTo(-4, 16);
                ctx.lineTo(4, 16);
                ctx.lineTo(0, DISP_H / 2);
                ctx.closePath();
                ctx.fill();
                rr(-6, 10, 12, 10, 3);
                ctx.fill();
                // rounded body with a chunky shoulder
                ctx.fillStyle = S.color;
                rr(-18, -38, 36, 54, 13);
                ctx.fill();
                clearShadow();
                ctx.stroke();
                // highlight stripe down the left side
                ctx.fillStyle = "rgba(255,255,255,0.38)";
                rr(-13, -30, 4, 40, 2);
                ctx.fill();
                ctx.fillStyle = S.hi;
                rr(-18, -38, 36, 9, 13);
                ctx.fill();
                // cap
                ctx.fillStyle = "#3a3f48";
                rr(-8, -47, 16, 11, 3);
                ctx.fill();
                ctx.stroke();
                // paper label band with the sauce name
                if (!artNoLabels) {
                    ctx.fillStyle = "#fff5dc";
                    rr(-16, -12, 32, 20, 3);
                    ctx.fill();
                    ctx.fillStyle = S.color;
                    ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
                    ctx.textAlign = "center";
                    ctx.fillText(S.name, 0, 2, 29);
                    ctx.textAlign = "left";
                }
                ctx.restore();
            }
            function drawPizza(x, y, r, sauce, cheese, counts, T, cov) {
                const big = r >= 20;
                const done = cov == null ? 100 : cov;
                const inner = r * 0.8;
                const seed = sauce >= 0 ? sauce * 2.1 + 0.4 : 0;
                // crust: a dark outer edge, a golden puffy ring and a light arc on its inner side
                if (big) setShadow(6, 3, 0.32);
                ctx.fillStyle = "#a9652a";
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
                clearShadow();
                ctx.fillStyle = "#e8a755";
                ctx.beginPath();
                ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
                ctx.fill();
                if (big) {
                    ctx.strokeStyle = "rgba(255,238,200,0.65)";
                    ctx.lineWidth = r * 0.07;
                    ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.arc(x, y, r * 0.85, Math.PI * 1.08, Math.PI * 1.42);
                    ctx.stroke();
                    ctx.lineCap = "butt";
                }
                ctx.strokeStyle = "rgba(90,45,12,0.7)";
                ctx.lineWidth = Math.max(1, r * 0.04);
                ctx.beginPath();
                ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
                ctx.stroke();
                if (sauce >= 0) {
                    ctx.fillStyle = SAUCES[sauce].color;
                    if (done >= SAUCE_DONE) {
                        // sauced: a complete wobbly disc inside the crust
                        blobPath(x, y, inner, seed);
                        ctx.fill();
                        if (big) {
                            ctx.strokeStyle = SAUCES[sauce].hi;
                            ctx.lineWidth = r * 0.05;
                            ctx.beginPath();
                            ctx.arc(x, y, inner * 0.7, Math.PI * 1.1, Math.PI * 1.4);
                            ctx.stroke();
                        }
                    } else {
                        // still painting: patches of what has been swept so far, kept inside the disc
                        ctx.save();
                        blobPath(x, y, inner, seed);
                        ctx.clip();
                        const blobs = Math.round((done / SAUCE_DONE) * MAX_BLOBS);
                        for (let k = 0; k < blobs; k++) {
                            const [dx, dy] = spotFor(k, k * 7 + 3, r * 0.62);
                            ctx.beginPath();
                            ctx.arc(x + dx, y + dy, r * 0.3, 0, Math.PI * 2);
                            ctx.fill();
                        }
                        ctx.restore();
                    }
                }
                if (cheese) {
                    // loose shreds on a golden-angle spiral: a dense, overlapping pile
                    const n = big ? 40 : 9;
                    const reach = inner * 0.9;
                    for (let k = 0; k < n; k++) {
                        const rad = Math.sqrt((k + 0.5) / n) * reach;
                        const ang = k * 2.39996 + 0.3;
                        ctx.save();
                        ctx.translate(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
                        ctx.rotate(ang * 1.3 + k * 0.37);
                        ctx.fillStyle = k % 3 === 0 ? "#fff1b4" : k % 2 ? "#f2cf5e" : "#e4b544";
                        rr(-r * 0.16, -r * 0.05, r * 0.32, r * 0.1, r * 0.05);
                        ctx.fill();
                        ctx.restore();
                    }
                    if (big) {
                        // a few melted blobs with a glint
                        for (let k = 0; k < 4; k++) {
                            const ang = k * 1.7 + 0.4;
                            const rad = reach * (0.3 + (k % 2) * 0.4);
                            const px = x + Math.cos(ang) * rad;
                            const py = y + Math.sin(ang) * rad;
                            ctx.fillStyle = "#fbe58f";
                            ctx.beginPath();
                            ctx.ellipse(px, py, r * 0.12, r * 0.09, ang, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.fillStyle = "rgba(255,255,255,0.6)";
                            ctx.beginPath();
                            ctx.arc(px - r * 0.04, py - r * 0.035, r * 0.035, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }
                }
                for (let type = 0; type < 4; type++) {
                    const n = counts[type];
                    for (let k = 0; k < n; k++) {
                        const [dx, dy] = spotFor(type, k, r);
                        drawTopping(x + dx, y + dy, type, Math.max(4, r * 0.2));
                    }
                }
                if (sauce >= 0 && done < 100) {
                    // coverage ring with the done mark at 60%
                    ctx.strokeStyle = "rgba(0,0,0,0.25)";
                    ctx.lineWidth = 4;
                    ctx.beginPath();
                    ctx.arc(x, y, r + 5, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.strokeStyle = SAUCES[sauce].color;
                    ctx.beginPath();
                    ctx.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + (done / 100) * Math.PI * 2);
                    ctx.stroke();
                    const ma = -Math.PI / 2 + (SAUCE_DONE / 100) * Math.PI * 2;
                    ctx.strokeStyle = T.ink;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(x + Math.cos(ma) * (r + 1), y + Math.sin(ma) * (r + 1));
                    ctx.lineTo(x + Math.cos(ma) * (r + 9), y + Math.sin(ma) * (r + 9));
                    ctx.stroke();
                }
            }
            /** A ticket: paper with a zig-zag tear along the bottom. */
            function ticketPath(x, y) {
                const zig = 4;
                const teeth = 10;
                const step = TICKET_W / teeth;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + TICKET_W, y);
                ctx.lineTo(x + TICKET_W, y + TICKET_H - zig);
                for (let i = 0; i < teeth; i++) {
                    const x0 = x + TICKET_W - i * step;
                    ctx.lineTo(x0 - step / 2, y + TICKET_H);
                    ctx.lineTo(x0 - step, y + TICKET_H - zig);
                }
                ctx.closePath();
            }
            function drawTicket(x, y, rec, patLeft, patTotal, active, T, filled) {
                ticketPath(x, y);
                setShadow(6, 3, 0.28);
                ctx.fillStyle = T.paper;
                ctx.fill();
                clearShadow();
                ctx.strokeStyle = active ? T.glow : "rgba(60,40,20,0.35)";
                ctx.lineWidth = active ? 2.5 : 1;
                ctx.stroke();
                // a pin through the punched top edge
                ctx.fillStyle = "#8c929c";
                ctx.beginPath();
                ctx.arc(x + TICKET_W / 2, y + 5, 2.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#e6e9ee";
                ctx.beginPath();
                ctx.arc(x + TICKET_W / 2 - 0.9, y + 4, 0.9, 0, Math.PI * 2);
                ctx.fill();
                if (filled) {
                    // served: the order is covered by a pizza on its way out
                    ticketPath(x, y);
                    ctx.fillStyle = "rgba(47,157,90,0.16)";
                    ctx.fill();
                    ctx.strokeStyle = T.check;
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(x + TICKET_W - 24, y + 16);
                    ctx.lineTo(x + TICKET_W - 17, y + 23);
                    ctx.lineTo(x + TICKET_W - 7, y + 9);
                    ctx.stroke();
                }
                drawPizza(x + 26, y + 34, 16, rec.s, rec.cheese, neededCounts(rec), T, 100);
                // cheese and toppings on a two-by-two grid right of the pizza, each topping with
                // its count beside it, so a count never runs into the next icon
                const items = [];
                if (rec.cheese) items.push([-1, 0]);
                if (rec.a >= 0) items.push([rec.a, rec.an]);
                if (rec.b >= 0) items.push([rec.b, rec.bn]);
                ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
                items.forEach(([type, n], i) => {
                    const cx = x + 52 + (i % 2) * 30;
                    const cy = y + 18 + Math.floor(i / 2) * 20;
                    if (type < 0) {
                        ctx.fillStyle = CHEESE_COLOR;
                        rr(cx - 7, cy - 6, 14, 11, 4);
                        ctx.fill();
                        return;
                    }
                    drawTopping(cx, cy, type, 7);
                    ctx.fillStyle = T.paperInk;
                    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
                    ctx.fillText("x" + n, cx + 8, cy + 4);
                });
                ctx.fillStyle = T.paperMute;
                ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
                ctx.fillText(SAUCES[rec.s].name + (rec.cheese ? ", cheese" : ""), x + 8, y + 58);
                const frac = patTotal > 0 ? Math.max(0, Math.min(1, patLeft / patTotal)) : 0;
                ctx.fillStyle = "rgba(0,0,0,0.12)";
                rr(x + 8, y + TICKET_H - 14, TICKET_W - 16, 6, 3);
                ctx.fill();
                ctx.fillStyle = frac > 0.5 ? "#3f9d5a" : frac > 0.25 ? "#d9a021" : "#c0392b";
                if (frac > 0) {
                    rr(x + 8, y + TICKET_H - 14, Math.max(4, (TICKET_W - 16) * frac), 6, 3);
                    ctx.fill();
                }
            }
            function neededCounts(rec) {
                const c = [0, 0, 0, 0];
                if (rec.a >= 0) c[rec.a] = rec.an;
                if (rec.b >= 0) c[rec.b] = rec.bn;
                return c;
            }
            // ---- Kitchen, board and counters (the original's layout) ------------------------------
            /** One ingredient tray: a steel rim, a dark well and a heaped mound of its ingredient. */
            function drawBin(x, type, T) {
                const cx = x + BIN_W / 2;
                const cy = BIN_Y + BIN_H / 2;
                setShadow(5, 3, 0.3);
                ctx.fillStyle = T.metal;
                rr(x, BIN_Y, BIN_W, BIN_H, 8);
                ctx.fill();
                clearShadow();
                ctx.strokeStyle = "rgba(30,20,10,0.45)";
                ctx.lineWidth = 1.2;
                rr(x, BIN_Y, BIN_W, BIN_H, 8);
                ctx.stroke();
                ctx.strokeStyle = T.metalHi;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x + 9, BIN_Y + 2.5);
                ctx.lineTo(x + BIN_W - 9, BIN_Y + 2.5);
                ctx.stroke();
                // the well, with a shadow along its top edge
                ctx.fillStyle = T.trayIn;
                rr(x + 5, BIN_Y + 6, BIN_W - 10, BIN_H - 11, 5);
                ctx.fill();
                ctx.save();
                rr(x + 5, BIN_Y + 6, BIN_W - 10, BIN_H - 11, 5);
                ctx.clip();
                ctx.fillStyle = "rgba(0,0,0,0.28)";
                ctx.fillRect(x + 5, BIN_Y + 6, BIN_W - 10, 6);
                // the heap: outer pieces first, the middle last so it sits on top
                const N = type === -1 ? 46 : 16;
                for (let k = N - 1; k >= 0; k--) {
                    const u = Math.sqrt((k + 0.5) / N);
                    const a = k * 2.39996;
                    const px = cx + Math.cos(a) * u * 27;
                    const py = cy + 14 - (1 - u) * 26 + Math.sin(a) * u * 4;
                    if (type === -1) {
                        ctx.save();
                        ctx.translate(px, py);
                        ctx.rotate(a * 0.8 + 0.3);
                        ctx.fillStyle = k % 3 === 0 ? "#f7d56b" : k % 3 === 1 ? "#ffe89a" : "#e6b84e";
                        rr(-6, -2.2, 12, 4.4, 2);
                        ctx.fill();
                        ctx.restore();
                    } else {
                        drawTopping(px, py, type, 6.5);
                    }
                }
                ctx.restore();
                const label = type === -1 ? "Cheese" : TOPPINGS[type].name;
                if (!artNoLabels) paperTag(label, cx, COUNTER_Y + 3, T, 11);
                if (canPlay()) hits.push({ x, y: BIN_Y, w: BIN_W, h: BIN_H, kind: type === -1 ? "cheese" : "tray", id: type === -1 ? 0 : type });
            }
            function drawKitchen(T, ext) {
                // wall: darker toward the top, stretched past the canvas edges
                const tileTop = 150;
                ctx.fillStyle = T.wall;
                ctx.fillRect(ext.l, ext.t, ext.r - ext.l, tileTop - ext.t);
                ctx.globalAlpha = 0.55;
                ctx.fillStyle = T.wallDark;
                ctx.fillRect(ext.l, ext.t, ext.r - ext.l, 110 - ext.t);
                ctx.globalAlpha = 1;
                // a wall shelf with jars, low contrast, left of the board
                ctx.globalAlpha = 0.9;
                ctx.fillStyle = T.shelf;
                setShadow(3, 2, 0.25);
                rr(104, 116, 246, 5, 2);
                ctx.fill();
                clearShadow();
                const jars = ["#e7d9b8", "#c8553d", "#7a9a4e", "#d9a441", "#e7d9b8", "#b5503a"];
                for (let j = 0; j < jars.length; j++) {
                    const jx = 124 + j * 38;
                    ctx.fillStyle = jars[j];
                    rr(jx - 8, 98, 16, 18, 5);
                    ctx.fill();
                    ctx.fillStyle = T.metalDark;
                    rr(jx - 6, 94, 12, 5, 2);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
                // backsplash: a band of tiles behind the counter
                ctx.fillStyle = T.tile;
                ctx.fillRect(ext.l, tileTop, ext.r - ext.l, COUNTER_Y - tileTop);
                ctx.strokeStyle = T.tileLine;
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let row = 0; tileTop + row * 16 < COUNTER_Y; row++) {
                    const y = tileTop + row * 16;
                    ctx.moveTo(ext.l, y);
                    ctx.lineTo(ext.r, y);
                    const off = row % 2 ? 12 : 0;
                    for (let x = Math.floor(ext.l / 24) * 24 + off; x < ext.r; x += 24) {
                        ctx.moveTo(x, y);
                        ctx.lineTo(x, y + 16);
                    }
                }
                ctx.stroke();
                // counter top: a wooden edge with a highlight line
                ctx.fillStyle = T.top;
                ctx.fillRect(ext.l, COUNTER_Y, ext.r - ext.l, CAB_Y - COUNTER_Y);
                ctx.fillStyle = T.woodHi;
                ctx.fillRect(ext.l, COUNTER_Y, ext.r - ext.l, 2);
                ctx.fillStyle = T.woodLine;
                ctx.fillRect(ext.l, CAB_Y - 2, ext.r - ext.l, 2);
                // cabinet front with panel doors
                ctx.fillStyle = T.counter;
                ctx.fillRect(ext.l, CAB_Y, ext.r - ext.l, BELT_Y - CAB_Y);
                for (let x = Math.floor(ext.l / 92) * 92 + 6; x < ext.r; x += 92) {
                    ctx.fillStyle = T.cabPanel;
                    rr(x, CAB_Y + 3, 80, BELT_Y - CAB_Y - 6, 3);
                    ctx.fill();
                    ctx.strokeStyle = T.cabLine;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                    ctx.fillStyle = T.metalHi;
                    rr(x + 66, CAB_Y + 7, 3, 6, 1.5);
                    ctx.fill();
                }
                // sauce dispensers hang from a steel wall bracket
                for (let s = 0; s < SAUCES.length; s++) {
                    const x = DISP_X0 + s * (DISP_W + DISP_GAP);
                    ctx.fillStyle = T.metalDark;
                    rr(x - 3, DISP_Y - 8, DISP_W + 6, 5, 2);
                    ctx.fill();
                    ctx.fillStyle = T.metalHi;
                    ctx.beginPath();
                    ctx.arc(x + 1, DISP_Y - 5.5, 1.2, 0, Math.PI * 2);
                    ctx.arc(x + DISP_W - 1, DISP_Y - 5.5, 1.2, 0, Math.PI * 2);
                    ctx.fill();
                    const held = drag.active && drag.kind === "sauce" && drag.id === s;
                    const restock = st ? st.holder[s] : 0;
                    const missing = held || performance.now() < restock;
                    if (missing) {
                        ctx.strokeStyle = "rgba(0,0,0,0.3)";
                        ctx.setLineDash([5, 4]);
                        ctx.lineWidth = 2;
                        rr(x, DISP_Y, DISP_W, DISP_H - 16, 10);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        if (!held) {
                            const left = Math.max(0, Math.min(1, 1 - (restock - performance.now()) / 700));
                            ctx.fillStyle = T.metal;
                            rr(x + 4, DISP_Y + DISP_H - 12, (DISP_W - 8) * left, 6, 3);
                            ctx.fill();
                        }
                    } else {
                        drawBottle(x + DISP_W / 2, DISP_Y + DISP_H / 2, s, 0, T.metal);
                    }
                    if (!artNoLabels) paperTag(SAUCES[s].name, x + DISP_W / 2, COUNTER_Y + 3, T, 10);
                    if (canPlay() && !missing) hits.push({ x, y: DISP_Y, w: DISP_W, h: DISP_H, kind: "sauce", id: s });
                }
                // topping bins on the counter
                drawBin(CHEESE_BIN_X, -1, T);
                for (let t = 0; t < TOPPINGS.length; t++) drawBin(TRAY_X0 + t * (BIN_W + BIN_GAP), t, T);
                if (!ext.noUndo) drawUndo(T);
            }
            /** Undo: a raised key with a curved arrow and a label. */
            function drawUndo(T) {
                setShadow(3, 2, 0.25);
                ctx.fillStyle = T.undoEdge;
                rr(UNDO_X, ACT_Y + 3, UNDO_W, ACT_H - 3, 8);
                ctx.fill();
                ctx.fillStyle = T.undo;
                rr(UNDO_X, ACT_Y, UNDO_W, ACT_H - 4, 8);
                ctx.fill();
                clearShadow();
                const acx = UNDO_X + UNDO_W / 2;
                const acy = ACT_Y + 16;
                // the arrow curls back to the left, like every undo arrow
                ctx.save();
                ctx.translate(acx * 2, 0);
                ctx.scale(-1, 1);
                ctx.strokeStyle = T.ink;
                ctx.lineWidth = 2.2;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.arc(acx, acy, 6.5, Math.PI * 0.9, Math.PI * 1.95);
                ctx.stroke();
                ctx.lineCap = "butt";
                const e = Math.PI * 1.95;
                const ex = acx + Math.cos(e) * 6.5;
                const ey = acy + Math.sin(e) * 6.5;
                const tx = -Math.sin(e);
                const ty = Math.cos(e);
                const nx = Math.cos(e);
                const ny = Math.sin(e);
                ctx.fillStyle = T.ink;
                ctx.beginPath();
                ctx.moveTo(ex + tx * 4.5, ey + ty * 4.5);
                ctx.lineTo(ex + nx * 3.2, ey + ny * 3.2);
                ctx.lineTo(ex - nx * 3.2, ey - ny * 3.2);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                ctx.fillStyle = T.ink;
                ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
                ctx.textAlign = "center";
                ctx.fillText("UNDO", acx, ACT_Y + ACT_H - 10);
                ctx.textAlign = "left";
                if (canPlay()) hits.push({ x: UNDO_X, y: ACT_Y, w: UNDO_W, h: ACT_H, kind: "undo" });
            }
            /** The two lines of an order: the sauce and cheese, then the toppings. */
            function orderLines(rec) {
                const top = [SAUCES[rec.s].name.toUpperCase()];
                if (rec.cheese) top.push("CHEESE");
                const bottom = [];
                if (rec.a >= 0) bottom.push(rec.an + " " + TOPPINGS[rec.a].name.toUpperCase());
                if (rec.b >= 0) bottom.push(rec.bn + " " + TOPPINGS[rec.b].name.toUpperCase());
                return [top.join(" + "), bottom.length ? bottom.join(" + ") : "NO TOPPINGS"];
            }
            /** The order screen: one framed monitor. The orders sit on the left, the tally on the right. */
            function drawOrderScreen(T, g, el, spectating) {
                const orders = [];
                const matchables = [];
                if (spectating && spect.data) {
                    for (let i = 0; i * 18 < spect.data.q.length; i++) {
                        const o = i * 18;
                        if (spect.data.q[o] >= 0)
                            orders.push({ rec: { s: spect.data.q[o], cheese: spect.data.q[o + 1], a: spect.data.q[o + 2], an: spect.data.q[o + 3], b: spect.data.q[o + 4], bn: spect.data.q[o + 5] }, filled: spect.data.q[o + 17] === 1 });
                        if (spect.data.q[o + 8] >= -1)
                            matchables.push({ sauce: spect.data.q[o + 8], cov: spect.data.q[o + 9], cheese: spect.data.q[o + 10], counts: [spect.data.q[o + 11], spect.data.q[o + 12], spect.data.q[o + 13], spect.data.q[o + 14]] });
                    }
                } else if (st) {
                    for (const t of st.tickets) orders.push({ rec: t.rec, filled: t.filled === 1 });
                    for (const p of st.pizzas) if (!p.serves) matchables.push(p);
                }
                // bezel, then the lit glass inside it
                setShadow(8, 3, 0.35);
                ctx.fillStyle = T.bezel;
                rr(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
                ctx.fill();
                clearShadow();
                ctx.fillStyle = T.board;
                rr(BOARD_X + 6, BOARD_Y + 6, BOARD_W - 12, BOARD_H - 12, 7);
                ctx.fill();
                const div = STATS_X - 8;
                ctx.strokeStyle = T.boardLine;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(div + 0.5, BOARD_Y + 14);
                ctx.lineTo(div + 0.5, BOARD_Y + BOARD_H - 14);
                ctx.stroke();

                // left: the orders, every one listed equally
                ctx.fillStyle = T.screenHead;
                ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
                ctx.fillText("ORDERS", BOARD_X + 14, BOARD_Y + 20);
                if (!orders.length) {
                    ctx.fillStyle = T.screenMute;
                    ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
                    ctx.fillText("waiting for orders", BOARD_X + 14, BOARD_Y + 56);
                } else {
                    orders.slice(0, 3).forEach((ord, i) => {
                        const top = BOARD_Y + 30 + i * 26;
                        drawPizza(BOARD_X + 26, top + 12, 10, ord.rec.s, ord.rec.cheese, neededCounts(ord.rec), T, 100);
                        const [l1, l2] = orderLines(ord.rec);
                        const tx = BOARD_X + 44;
                        const maxW = div - 18 - tx;
                        ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
                        ctx.fillStyle = ord.filled ? T.check : T.screenInk;
                        ctx.fillText(l1, tx, top + 12, maxW);
                        ctx.fillStyle = ord.filled ? T.check : T.screenMute;
                        ctx.fillText(l2, tx, top + 24, maxW);
                        // a tick only once served; a ready pizza waiting on an open order shows
                        // an open green circle, so nothing reads finished before it is served
                        const cx = div - 12;
                        const cy = top + 12;
                        if (ord.filled) {
                            ctx.strokeStyle = T.check;
                            ctx.lineWidth = 3;
                            ctx.beginPath();
                            ctx.moveTo(cx - 5, cy);
                            ctx.lineTo(cx - 1.5, cy + 3.5);
                            ctx.lineTo(cx + 5, cy - 4);
                            ctx.stroke();
                        } else if (matchables.some((m) => matchesOrder(ord.rec, m))) {
                            ctx.strokeStyle = T.check;
                            ctx.lineWidth = 2;
                            ctx.beginPath();
                            ctx.arc(cx, cy, 5, 0, Math.PI * 2);
                            ctx.stroke();
                        } else {
                            ctx.strokeStyle = T.screenMute;
                            ctx.lineWidth = 1.5;
                            ctx.beginPath();
                            ctx.arc(cx, cy, 5, 0, Math.PI * 2);
                            ctx.stroke();
                        }
                    });
                }

                // right: the tally, label over a big number
                const made = spectating && spect.data ? spect.data.made : st ? st.made : 0;
                const misses = spectating && spect.data ? spect.data.misses : st ? st.misses : 0;
                const lvl = spectating && spect.data ? spect.data.lvl : st ? levelOf(st, el) : 1;
                const rows = [
                    ["PIZZAS MADE", String(made)],
                    ["MISTAKES", misses + "/" + MAX_MISTAKES],
                ];
                const endMs = g ? endMsOf(g) : Infinity;
                if (g && g.mode === "round" && isFinite(endMs)) {
                    const s = Math.ceil(Math.max(0, endMs - el) / 1000);
                    rows.push(["TIME", Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")]);
                } else rows.push(["SPEED", "Lv " + lvl]);
                rows.forEach(([label, value], i) => {
                    const top = BOARD_Y + 10 + i * 34;
                    ctx.textAlign = "left";
                    ctx.fillStyle = T.screenMute;
                    ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
                    ctx.fillText(label, STATS_X + 2, top + 11);
                    ctx.textAlign = "right";
                    ctx.fillStyle = label === "TIME" && el >= endMs - 20000 ? T.alert : T.screenInk;
                    ctx.font = "700 20px 'Segoe UI', system-ui, sans-serif";
                    ctx.fillText(value, STATS_X + STATS_W - 12, top + 31);
                });
                ctx.textAlign = "left";
            }
            /** The belt: a dark rail each side, chevron steel plates sliding right, and the
             *  three lighter slots a round holds. */
            function drawBelt(T, ext, el, survival) {
                const top = BELT_Y + 8;
                const bot = BELT_Y + BELT_H - 8;
                const mid = (top + bot) / 2;
                const span = ext.r - ext.l;
                ctx.fillStyle = T.belt;
                ctx.fillRect(ext.l, BELT_Y, span, ext.b - BELT_Y);
                ctx.save();
                ctx.beginPath();
                ctx.rect(ext.l, top, span, bot - top);
                ctx.clip();
                ctx.fillStyle = T.beltDeep;
                ctx.fillRect(ext.l, top, span, bot - top);
                // plates travel with the pizzas: beltPos only moves when they do
                const PITCH = 46;
                const off = ((beltPos % PITCH) + PITCH) % PITCH;
                for (let x = ext.l - PITCH + off; x < ext.r + PITCH; x += PITCH) {
                    const x0 = x + 2;
                    const x1 = x + PITCH - 3;
                    ctx.beginPath();
                    ctx.moveTo(x0, top + 1);
                    ctx.lineTo(x1, top + 1);
                    ctx.lineTo(x1 + 9, mid);
                    ctx.lineTo(x1, bot - 1);
                    ctx.lineTo(x0, bot - 1);
                    ctx.lineTo(x0 + 9, mid);
                    ctx.closePath();
                    ctx.fillStyle = T.plate;
                    ctx.fill();
                    ctx.strokeStyle = T.plateEdge;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                    ctx.strokeStyle = T.plateHi;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.moveTo(x0 + 9, top + 4);
                    ctx.lineTo(x1 - 4, top + 4);
                    ctx.stroke();
                }
                ctx.restore();
                if (!survival) {
                    // the three slots a round holds, as lighter floor plates
                    ctx.fillStyle = "rgba(255,255,255,0.12)";
                    for (let i = 0; i < MAX_TICKETS; i++) {
                        rr(SLOT_X[i] - PIZZA_R - 10, top + 6, PIZZA_R * 2 + 20, bot - top - 12, 12);
                        ctx.fill();
                    }
                }
                // rails along the top and bottom edges
                ctx.fillStyle = T.rail;
                ctx.fillRect(ext.l, BELT_Y, span, 8);
                ctx.fillRect(ext.l, BELT_Y + BELT_H - 8, span, 8);
                ctx.fillStyle = T.railHi;
                ctx.fillRect(ext.l, BELT_Y + 8, span, 1.5);
                ctx.fillRect(ext.l, BELT_Y + BELT_H - 9.5, span, 1.5);
                // the machine housing under the belt, down to the bottom of the stage
                const hy = BELT_Y + BELT_H;
                if (ext.b > hy + 1) {
                    const dark = document.documentElement.getAttribute("data-theme") === "dark";
                    ctx.fillStyle = dark ? "#2b2630" : "#7a8494";
                    ctx.fillRect(ext.l, hy, span, ext.b - hy);
                    ctx.fillStyle = "rgba(0,0,0,0.28)";
                    ctx.fillRect(ext.l, hy, span, 6);
                    ctx.fillStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.22)";
                    ctx.fillRect(ext.l, hy + 10, span, 1.5);
                    const ph = Math.min(ext.b - hy - 22, 120);
                    if (ph > 16) {
                        const startX = Math.floor((ext.l - 20) / 120) * 120 + 20;
                        for (let x = startX; x < ext.r; x += 120) {
                            ctx.strokeStyle = "rgba(0,0,0,0.25)";
                            ctx.lineWidth = 2;
                            rr(x, hy + 18, 104, ph, 6);
                            ctx.stroke();
                            ctx.fillStyle = "rgba(0,0,0,0.3)";
                            for (const [bx, by] of [[x + 8, hy + 26], [x + 96, hy + 26], [x + 8, hy + 10 + ph], [x + 96, hy + 10 + ph]]) {
                                ctx.beginPath();
                                ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
                                ctx.fill();
                            }
                        }
                    }
                }
            }
            function draw(dt) {
                const g = current();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                const T = themeColors();
                // Paint the whole canvas first, in device pixels: the wall above the belt line and
                // the belt base below it, so a stage that is not exactly 720 x 440 shows no letterbox.
                const beltPx = Math.round(view.dpr * (view.oy + BELT_Y * view.scale));
                ctx.fillStyle = T.wall;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.fillStyle = T.belt;
                ctx.fillRect(0, beltPx, canvas.width, canvas.height - beltPx);
                ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
                hits = [];
                // the logical area on screen, so the counter and the belt run edge to edge
                const sc = view.scale || 1;
                const ext = { l: -view.ox / sc, r: W + view.ox / sc, t: -view.oy / sc, b: H + view.oy / sc };
                const cover = [ext.l, ext.t, ext.r - ext.l, ext.b - ext.t];
                const el = net ? elapsed() : 0;
                const spectating = isWatching();
                const survival = net && net.g && net.g.mode === "survival";
                drawKitchen(T, ext);
                drawOrderScreen(T, g, el, spectating);

                // ---- Rail of orders ----
                if (spectating && spect.data) {
                    const specTickets = [];
                    for (let i = 0; i * 18 < spect.data.q.length; i++) {
                        if (spect.data.q[i * 18] >= 0) specTickets.push(i * 18);
                    }
                    for (let i = 0; i < MAX_TICKETS; i++) {
                        const x = TICKET_X0 + i * (TICKET_W + TICKET_GAP);
                        if (i < specTickets.length) {
                            const o = specTickets[i];
                            drawTicket(
                                x,
                                RAIL_Y,
                                { s: spect.data.q[o], cheese: spect.data.q[o + 1], a: spect.data.q[o + 2], an: spect.data.q[o + 3], b: spect.data.q[o + 4], bn: spect.data.q[o + 5] },
                                spect.data.q[o + 6],
                                spect.data.q[o + 7],
                                false,
                                T,
                                spect.data.q[o + 17] === 1,
                            );
                        } else {
                            ctx.strokeStyle = "rgba(0,0,0,0.18)";
                            ctx.setLineDash([6, 6]);
                            ctx.lineWidth = 1.5;
                            rr(x, RAIL_Y, TICKET_W, TICKET_H, 8);
                            ctx.stroke();
                            ctx.setLineDash([]);
                        }
                    }
                } else if (st) {
                    for (let i = 0; i < MAX_TICKETS; i++) {
                        const x = TICKET_X0 + i * (TICKET_W + TICKET_GAP);
                        if (i < st.tickets.length) {
                            const t = st.tickets[i];
                            const pl = Math.max(0, t.pat - (el - t.born));
                            const pt = t.pat;
                            drawTicket(x, RAIL_Y, t.rec, pl, pt, false, T, t.filled === 1);
                        } else {
                            ctx.strokeStyle = "rgba(0,0,0,0.18)";
                            ctx.setLineDash([6, 6]);
                            ctx.lineWidth = 1.5;
                            rr(x, RAIL_Y, TICKET_W, TICKET_H, 8);
                            ctx.stroke();
                            ctx.setLineDash([]);
                        }
                    }
                }

                // ---- Conveyor belt ----
                drawBelt(T, ext, el, survival);

                // ---- Pizzas on the belt ----
                const rows = spectating && spect.data ? rowsFromSnap(spect.data) : st ? st.pizzas.map((p, i) => ({ sauce: p.sauce, cov: p.cov, cheese: p.cheese, counts: p.counts, x: p.x, i })) : [];
                // one readiness per index, so the chip and the ship never disagree
                const readyAt = st ? st.pizzas.map((p) => isDone(p)) : [];
                const nowFx = performance.now();
                const smooth = 1 - Math.exp(-9 * ((dt || 16) / 1000));
                const moved = [];
                for (const row of rows) {
                    if (spectating && !survival) row.x = SLOT_X[Math.max(0, Math.min(SLOT_X.length - 1, MAX_TICKETS - rows.length + row.i))];
                    else if (!spectating && !survival && st.pizzas[row.i]) {
                        const target = SLOT_X[Math.min(st.pizzas[row.i].slot, SLOT_X.length - 1)];
                        const step = (target - row.x) * smooth;
                        if (step > 0.01) moved.push(step);
                        row.x += step;
                        st.pizzas[row.i].x = row.x;
                    }
                    drawPizza(row.x, PIZZA_Y, PIZZA_R, row.sauce, row.cheese, row.counts, T, row.cov);
                    const fl = !spectating && st.pizzas[row.i] ? st.pizzas[row.i].flashAt : 0;
                    if (fl && nowFx - fl < 500) {
                        const a = (nowFx - fl) / 500;
                        ctx.save();
                        ctx.globalAlpha = 1 - a;
                        ctx.strokeStyle = SAUCES[Math.max(0, row.sauce)].color;
                        ctx.lineWidth = 3;
                        ctx.beginPath();
                        ctx.arc(row.x, PIZZA_Y, PIZZA_R * (0.5 + a * 0.8), 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (!spectating && canPlay() && readyAt[row.i]) {
                        setShadow(4, 2, 0.4);
                        ctx.fillStyle = T.check;
                        rr(row.x - 30, PIZZA_Y - PIZZA_R - 30, 60, 18, 9);
                        ctx.fill();
                        clearShadow();
                        ctx.textAlign = "center";
                        ctx.font = "800 11px 'Segoe UI', system-ui, sans-serif";
                        stickerText("READY", row.x, PIZZA_Y - PIZZA_R - 17, "#ffffff", 3.5);
                        ctx.textAlign = "left";
                    }
                    if (!spectating && canPlay()) hits.push({ x: row.x - PIZZA_R - 8, y: PIZZA_Y - PIZZA_R - 8, w: PIZZA_R * 2 + 16, h: PIZZA_R * 2 + 16, kind: "pizza", id: row.i });
                }

                // a round's belt runs only while its pizzas slide to their slots, at their pace
                if (moved.length) {
                    moved.sort((a, b) => a - b);
                    beltPos += moved[moved.length >> 1];
                }
                // a watched survival belt runs at the watched chef's speed while they cook
                if (spectating && survival && spect.data && !spect.data.out && g && g.phase === "play") beltPos += beltSpeed(spect.data.lvl) * (dt || 16);

                // ---- Effects ----
                if (st) {
                    const now = performance.now();
                    stepBottles(now);
                    for (const f of st.fx) {
                        const age = Math.max(0, Math.min(1, (now - f.t0) / 800));
                        ctx.save();
                        if (f.k === "bottle") {
                            ctx.globalAlpha = Math.max(0, Math.min(1, 1 - (now - f.t0) / 1400));
                            drawBottle(f.x, f.y - DISP_H / 2, f.id, f.rot, T.metal);
                        } else if (f.k === "fly") {
                            drawPizza(f.x, f.y, PIZZA_R, f.sauce, f.cheese, f.counts, T, f.cov);
                        } else if (f.k === "toss") {
                            ctx.globalAlpha = 1 - age;
                            // a lost pizza dropping away
                            drawPizza(f.x, f.y + age * age * 220, PIZZA_R * (1 - age * 0.3), 0, 0, [0, 0, 0, 0], T, 100);
                        }
                        ctx.restore();
                    }
                }

                // ---- Drag ghost ----
                if (drag.active && drag.moved) {
                    const h = hitAt(drag.x, drag.y);
                    if (h && h.kind === "pizza") {
                        // the hover ring always sits on the pizza's live position
                        const px = st.pizzas[h.id] ? st.pizzas[h.id].x : SLOT_X[Math.min(h.id, SLOT_X.length - 1)];
                        ctx.strokeStyle = T.glow;
                        ctx.lineWidth = 3;
                        ctx.beginPath();
                        ctx.arc(px, PIZZA_Y, PIZZA_R + 9, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                    ctx.save();
                    ctx.globalAlpha = 0.85;
                    if (drag.kind === "sauce") {
                        // the pointer is the nozzle tip, so the bottle hangs above it
                        drawBottle(drag.x, drag.y - DISP_H / 2, drag.id, 0, T.metal);
                    } else if (drag.kind === "cheese") {
                        setShadow(4, 2, 0.35);
                        ctx.fillStyle = CHEESE_COLOR;
                        rr(drag.x - 14, drag.y - 8, 28, 16, 6);
                        ctx.fill();
                        clearShadow();
                    } else drawTopping(drag.x, drag.y, drag.id, 12);
                    ctx.restore();
                }

                // ---- Overlays ----
                ctx.textAlign = "center";
                if (net && net.mySlot !== -1 && el < 0) {
                    ctx.fillStyle = "rgba(20,8,2,0.42)";
                    ctx.fillRect(...cover);
                    ctx.font = "800 84px 'Segoe UI', system-ui, sans-serif";
                    stickerText(String(Math.ceil(-el / 1000)), W / 2, H / 2 + 26, "#ffffff", 10);
                    ctx.font = "700 16px 'Segoe UI', system-ui, sans-serif";
                    stickerText("Get ready to cook", W / 2, H / 2 + 58, "#fff8ea", 5);
                } else if (net && net.mySlot !== -1 && el >= 0 && el < 900) {
                    ctx.font = "800 64px 'Segoe UI', system-ui, sans-serif";
                    stickerText("GO!", W / 2, H / 2 + 20, "#ffe97a", 9);
                } else if (!spectating && net && st && st.out && net.g.mode === "survival") {
                    ctx.fillStyle = "rgba(20,8,2,0.55)";
                    ctx.fillRect(...cover);
                    ctx.font = "800 56px 'Segoe UI', system-ui, sans-serif";
                    stickerText("FIRED!", W / 2, H / 2 - 4, "#ffd9d2", 9);
                    ctx.font = "700 15px 'Segoe UI', system-ui, sans-serif";
                    stickerText(st.made + " pizzas. Click a chef on the board to watch them.", W / 2, H / 2 + 28, "#fff8ea", 4);
                } else if (!spectating && net && st && st.ended && !st.out) {
                    ctx.fillStyle = "rgba(20,8,2,0.45)";
                    ctx.fillRect(...cover);
                    ctx.font = "800 48px 'Segoe UI', system-ui, sans-serif";
                    stickerText(net.g.mode === "round" ? "TIME!" : "SHIFT OVER", W / 2, H / 2 + 14, "#ffffff", 8);
                }
                if (spectating && spect.user) {
                    ctx.fillStyle = "rgba(20,8,2,0.6)";
                    rr(W / 2 - 190, 134, 380, 28, 10);
                    ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
                    ctx.fillText(watchStatus(), W / 2, 153);
                }
                ctx.textAlign = "left";
                if (DEBUG && st) {
                    const ready = st.tickets.map((t, i) => (st.pizzas[i] ? matchesOrder(t.rec, st.pizzas[i]) : false));
                    const last = st.tickets.length - 1;
                    const rec = last >= 0 ? st.tickets[last].rec : null;
                    const p = last >= 0 ? st.pizzas[last] : null;
                    ctx.fillStyle = "rgba(0,0,0,0.72)";
                    rr(8, H - 48, W - 16, 40, 8);
                    ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.font = "11px monospace";
                    ctx.fillText(
                        "dbg t=" + st.tickets.length + " p=" + st.pizzas.length + " ready=[" + ready.join(",") + "]" + (rec ? "  rec s=" + rec.s + " ch=" + rec.cheese + " a=" + rec.a + " an=" + rec.an + " b=" + rec.b + " bn=" + rec.bn : ""),
                        16,
                        H - 32,
                    );
                    ctx.fillText(
                        p ? "dbg pizza sauce=" + p.sauce + " cov=" + p.cov + " ch=" + p.cheese + " counts=" + p.counts.join(",") + " slot=" + p.slot + " x=" + Math.round(p.x) : "dbg pizza none",
                        16,
                        H - 16,
                    );
                    window.__pz = { ready, st };
                }
            }
            function rowsFromSnap(d) {
                const rows = [];
                for (let i = 0; i * 18 < d.q.length; i++) {
                    const o = i * 18;
                    if (d.q[o + 8] < -1) continue;
                    rows.push({
                        i: rows.length,
                        cheese: d.q[o + 10],
                        sauce: d.q[o + 8],
                        cov: d.q[o + 9],
                        counts: [d.q[o + 11], d.q[o + 12], d.q[o + 13], d.q[o + 14]],
                        x: d.q[o + 15],
                        filled: d.q[o + 17] === 1,
                    });
                }
                return rows;
            }
            function toWorld(ev) {
                const r = canvas.getBoundingClientRect();
                return [(ev.clientX - r.left - view.ox) / view.scale, (ev.clientY - r.top - view.oy) / view.scale];
            }
            function hitAt(x, y) {
                return hits.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
            }
            let fxLast = 0;
            /** Thrown sauce bottles fly and fall: gravity until they leave the screen. */
            function stepBottles(now) {
                const dt = Math.min(0.1, Math.max(0, (now - fxLast) / 1000));
                fxLast = now;
                if (!st) return;
                st.fx = st.fx.filter((f) => {
                    if (f.k === "bottle") {
                        f.x += f.vx * dt;
                        f.vy += 1500 * dt;
                        f.y += f.vy * dt;
                        f.rot += f.spin * dt;
                        return f.y < H + 90 && f.x > -90 && f.x < W + 90 && now - f.t0 < 3000;
                    }
                    if (f.k === "fly") {
                        f.x += f.vx * dt;
                        f.vx += 1800 * dt;
                        return f.x < W + 110 && now - f.t0 < 2000;
                    }
                    return now - f.t0 < 800;
                });
            }
            // Dragging is the only way to place anything; a bare tap does nothing.
            canvas.addEventListener("pointerdown", (ev) => {
                canvas.focus();
                const [x, y] = toWorld(ev);
                const h = hitAt(x, y);
                if (h && (h.kind === "sauce" || h.kind === "cheese" || h.kind === "tray")) {
                    drag.active = true;
                    drag.kind = h.kind;
                    drag.id = h.id === undefined ? 0 : h.id;
                    drag.x0 = x;
                    drag.y0 = y;
                    drag.x = x;
                    drag.y = y;
                    drag.moved = false;
                    drag.vx = 0;
                    drag.vy = 0;
                    drag.lastT = performance.now();
                    try {
                        canvas.setPointerCapture(ev.pointerId);
                    } catch (_) {}
                    return;
                }
                if (!h) return;
                if (h.kind === "undo") undoDrop();
            });
            // Dragging a sauce bottle paints the pizza under the pointer as it moves.
            canvas.addEventListener("pointermove", (ev) => {
                if (!drag.active) return;
                const [x, y] = toWorld(ev);
                const dist = Math.hypot(x - drag.x, y - drag.y);
                if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > 6) drag.moved = true;
                if (drag.moved && canPlay() && drag.kind === "sauce") {
                    const h = hitAt(x, y);
                    if (h && h.kind === "pizza") paintSauce(h.id, drag.id, dist);
                }
                const nowM = performance.now();
                const dtm = Math.max(8, nowM - drag.lastT) / 1000;
                drag.vx = Math.max(-1400, Math.min(1400, (x - drag.x) / dtm));
                drag.vy = Math.max(-1400, Math.min(1400, (y - drag.y) / dtm));
                drag.lastT = nowM;
                drag.x = x;
                drag.y = y;
            });
            // Dropping is the only way to place anything: a bare tap does nothing. A released
            // sauce bottle keeps its momentum, flies or falls away, and the holder restocks.
            function endDrag(drop) {
                if (!drag.active) return;
                drag.active = false;
                if (drop && drag.moved && drag.kind === "sauce" && st) {
                    st.holder[drag.id] = performance.now() + 700;
                    st.fx.push({
                        k: "bottle",
                        x: drag.x,
                        y: drag.y,
                        vx: drag.vx * 0.7,
                        vy: drag.vy * 0.7 - 250,
                        rot: 0,
                        spin: drag.vx / 300,
                        id: drag.id,
                        t0: performance.now(),
                    });
                } else if (drop && drag.moved && drag.kind !== "sauce") {
                    const h = hitAt(drag.x, drag.y);
                    if (h && h.kind === "pizza") applyIngredient(drag.kind, drag.id, h.id);
                }
            }
            canvas.addEventListener("pointerup", () => endDrag(true));
            canvas.addEventListener("pointercancel", () => endDrag(false));
            canvas.addEventListener("keydown", (ev) => {
                if (!canPlay()) return;
                const k = ev.key;
                if (k === "u" || k === "U") undoDrop();
                else return;
                ev.preventDefault();
            });

            // ---- Game view ---------------------------------------------------------------------------
            function current() {
                return view.gid ? games.get(view.gid) : null;
            }
            // v2 rounds read whole (genesis, relations, gaps), once per device; in flight reads are shared.
            const roundRead = new Set();
            const roundReads = new Map();
            function readRound(gid) {
                if (roundRead.has(gid)) return Promise.resolve([]);
                if (roundReads.has(gid)) return roundReads.get(gid);
                const p = ZamGames.readGame(gid)
                    .then((evs) => {
                        evs.forEach((ev) => ingest(ev));
                        roundRead.add(gid);
                        roundReads.delete(gid);
                        return evs;
                    })
                    .catch((err) => {
                        roundReads.delete(gid);
                        throw err;
                    });
                roundReads.set(gid, p);
                return p;
            }
            function openGame(gid) {
                const g = games.get(gid);
                if (!g) return;
                if (view.gid !== gid) {
                    closeNet();
                    spect.user = null;
                    spect.data = null;
                }
                view.gid = gid;
                view.cardOpen = false;
                view.leaveArmed = false;
                view.deleteArmed = false;
                lastBoardKey = "";
                lastCardKey = "";
                $("lobby").hidden = true;
                $("game").hidden = false;
                resize();
                syncNet();
                renderAll();
                // The events of this round may be incomplete (found from a later event only): read it whole.
                if (ZamGames.isV2Id(gid) && !roundRead.has(gid)) {
                    const bar = ZamGames.loadingBar($("game"));
                    bar.set("Loading the round...");
                    readRound(gid)
                        .then(() => {
                            if (view.gid === gid) renderAll();
                            renderLobby();
                        })
                        .catch(() => showLobbyNote("Could not load every event of that round.", true))
                        .then(() => bar.set(null));
                }
            }
            function closeGame() {
                Sfx.cancel();
                closeNet();
                spect.user = null;
                spect.data = null;
                view.gid = null;
                view.leaveArmed = false;
                view.deleteArmed = false;
                lastBoardKey = "";
                lastCardKey = "";
                $("game").hidden = true;
                $("lobby").hidden = false;
                renderLobby();
            }
            /** Starts or stops the live session to match the round on screen. */
            function syncNet() {
                const g = current();
                const live = g && g.phase === "play" && !stalled(g);
                if (live && (!net || net.gid !== g.gid)) openNet(g);
                else if (!live && net) closeNet();
            }
            function renderHud() {
                const g = current();
                if (!g) return;
                hudAt = performance.now();
                const title = $("round-title");
                title.textContent = "";
                title.appendChild(document.createTextNode(modeLabel(g) + " "));
                title.appendChild(el("small", null, g.players.length + "/" + MAX_PLAYERS + " chefs"));
                const clock = $("clock");
                if (net && g.phase === "play") {
                    const el = elapsed();
                    if (g.mode === "round") {
                        const left = Math.max(0, endMsOf(g) - el);
                        const s = Math.ceil(left / 1000);
                        clock.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
                        clock.className = "clock" + (left <= 20000 ? " low" : "");
                    } else {
                        const s = Math.max(0, Math.floor(el / 1000));
                        clock.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
                        clock.className = "clock";
                    }
                } else clock.textContent = "";
                const link = $("link");
                if (net && g.phase === "play") {
                    const p = isWatching() ? "spectating" : pathTo(g.players[Math.max(0, net.mySlot)] || g.players[0]);
                    link.hidden = false;
                    link.textContent = p === "lk" ? "LiveKit" : p === "td" ? "direct" : p === "spectating" ? "watching" : "room (slow)";
                } else link.hidden = true;
                const mine = g.players.indexOf(me) !== -1;
                $("end").hidden = !(g.creator === me && g.mode === "round" && g.phase === "play" && !g.left.has(me));
                $("leave").hidden = !(mine && (g.phase === "lobby" || (g.phase === "play" && !g.left.has(me))));
                $("leave").textContent = view.leaveArmed ? "Really leave?" : "Leave";
                $("leave").className = "btn" + (view.leaveArmed ? " armed" : "");
                $("delete").hidden = !(g.creator === me && (g.phase !== "play" || stalled(g)));
                $("delete").textContent = view.deleteArmed ? "Really delete?" : "Delete";
                $("delete").className = "btn" + (view.deleteArmed ? " armed" : "");
                const status = $("status");
                let text = "",
                    cls = "status";
                if (g.phase === "lobby") text = mine ? "Waiting at the counter." : "Join to play.";
                else if (g.phase === "cancelled") text = "This round was cancelled.";
                else if (g.phase === "done") text = "Round over: " + winnerText(g) + ".";
                else if (!net) text = "Finding the others...";
                else if (isWatching() || net.mySlot === -1)
                    text = spect.user ? sentence(watchStatus()) + " Click another chef on the board to switch." : "Click a chef on the board to watch their counter.";
                else if (st && st.out) text = "Fired! " + st.made + " pizzas. Click a chef on the board to watch.";
                else if (st && st.ended) text = "Shift over. Waiting for the results.";
                else if (elapsed() < 0) text = "Get ready...";
                else if (st) {
                    const ap = st.pizzas[touchedPizza()];
                    text =
                        "Pizzas " +
                        st.made +
                        " - mistakes " +
                        st.misses +
                        "/" +
                        MAX_MISTAKES +
                        " - streak " +
                        st.streak +
                        (ap && ap.sauce >= 0 && ap.cov < SAUCE_DONE ? " - paint the sauce past the " + SAUCE_DONE + "% mark" : "");
                    cls = "status mine";
                } else text = "Getting the counter ready...";
                status.textContent = text;
                status.className = cls;
            }
            function renderLobbyPanel() {
                const g = current();
                const panel = $("lobby-panel");
                if (!g || g.phase !== "lobby") {
                    panel.hidden = true;
                    return;
                }
                panel.hidden = false;
                $("lobby-title").textContent = "The counter (" + g.players.length + "/" + MAX_PLAYERS + ")";
                const ul = $("roster");
                ul.textContent = "";
                g.players.forEach((u, s) => {
                    const li = el("li");
                    li.appendChild(dot(s));
                    li.appendChild(el("span", { className: "nm" }, nameOf(u) + (u === g.creator ? " (host)" : "") + (u === me ? " (you)" : "")));
                    ul.appendChild(li);
                });
                const mine = g.players.indexOf(me) !== -1;
                $("join").hidden = mine || g.players.length >= MAX_PLAYERS;
                $("start").hidden = g.creator !== me;
                $("lobby-hint").textContent =
                    g.creator === me
                        ? "Start the shift when everyone is here. Nobody can join after that."
                        : mine
                          ? "Waiting for " + nameOf(g.creator) + " to start the shift."
                          : "Up to " + MAX_PLAYERS + " chefs.";
            }
            function renderBoard() {
                const g = current();
                const board = $("board");
                if (!g || g.phase === "lobby" || g.phase === "cancelled") {
                    board.hidden = true;
                    return;
                }
                board.hidden = false;
                const over = g.phase === "done" || stalled(g);
                const canWatch = !!(net && !over && (net.mySlot === -1 || g.left.has(me) || (st && (st.out || st.ended))));
                const now = Date.now();
                const rows = g.players.map((u, s) => {
                    // our own live messages never come back to us, so read our row off the station
                    const sc = u === me && st && net && net.mySlot !== -1 ? { made: st.made, misses: st.misses, out: st.out ? 1 : 0 } : net && net.scores.get(u);
                    const res = g.results.get(u);
                    let txt = "...";
                    if (over && res) txt = res.made + " made";
                    else if (sc) txt = sc.made + " made, " + sc.misses + " miss";
                    const tags = [];
                    if (sc && sc.out && !over) tags.push(["fired", "warn"]);
                    if (net && net.watchersOfMe.has(u)) tags.push(["watched", ""]);
                    if (spect.user === u) tags.push(["watching", ""]);
                    const clickable = canWatch && u !== me;
                    const dim = !!(net && net.mySlot !== -1 && u !== me && sc && now - (net.heard.get(u) || 0) > 8000);
                    return { u, s, txt, tags, clickable, dim };
                });
                const key = [
                    g.gid,
                    over ? 1 : 0,
                    canWatch ? 1 : 0,
                    spect.user || "",
                    net ? net.watchersOfMe.size : 0,
                    rows.map((r) => [r.u, r.txt, r.tags.map((t) => t[0]).join(","), r.clickable ? 1 : 0, r.dim ? 1 : 0].join(":")).join("|"),
                ].join("#");
                if (key !== lastBoardKey) {
                    lastBoardKey = key;
                    const ul = $("board-list");
                    ul.textContent = "";
                    for (const r of rows) {
                        const li = el("li");
                        li.appendChild(dot(r.s));
                        li.appendChild(el("span", { className: "nm" }, nameOf(r.u) + (r.u === me ? " (you)" : g.left.has(r.u) ? " (left)" : "")));
                        li.appendChild(el("span", { className: "sc" }, r.txt));
                        for (const [t, c] of r.tags) li.appendChild(el("span", { className: "bd" + (c ? " " + c : "") }, t));
                        if (r.clickable) {
                            li.className = "clickable" + (spect.user === r.u ? " watch" : "");
                            li.addEventListener("click", () => watchUser(r.u));
                        } else if (r.dim) li.className = "dim";
                        ul.appendChild(li);
                    }
                }
                $("board-note").textContent = canWatch
                    ? "Click a chef to watch their counter."
                    : net && net.watchersOfMe.size
                      ? net.watchersOfMe.size + " chef" + (net.watchersOfMe.size > 1 ? "s are" : " is") + " watching you."
                      : "Live scores update as the chefs work.";
            }
            let lastBoardKey = "";
            let lastCardKey = "";
            function watchUser(u) {
                if (!net) return;
                if (spect.user && spect.user !== u) liveSend({ k: "watch", target: null }, spect.user);
                liveSend({ k: "watch", target: u }, u);
                spect.user = u;
                spect.data = null;
                spect.at = 0;
                spect.askedAt = performance.now();
                renderBoard();
                renderHud();
            }
            function renderCard() {
                const g = current();
                const panel = $("card-panel");
                const over = g && (g.phase === "done" || stalled(g));
                if (!g || g.phase === "lobby" || g.phase === "cancelled" || !(view.cardOpen || over)) {
                    panel.hidden = true;
                    lastCardKey = "";
                    return;
                }
                panel.hidden = false;
                $("card-title").textContent = over ? "Results" : "Standings so far";
                const rows = standings(g);
                const key = [
                    g.gid,
                    over ? 1 : 0,
                    rows.map((r) => [r.u, g.left.has(r.u) ? 1 : 0, r.res ? [r.res.made, r.res.misses, r.res.best, r.res.out, r.res.surv].join(",") : "-"].join(":")).join("|"),
                ].join("#");
                if (key === lastCardKey) return;
                lastCardKey = key;
                const tbl = el("table", { className: "card" });
                const head = el("tr");
                for (const h of ["Chef", "Pizzas", "Mistakes", "Best streak", "Status"]) head.appendChild(el("th", null, h));
                tbl.appendChild(head);
                rows.forEach((r, i) => {
                    const tr = el("tr", { className: i === 0 && over ? "top" : "" });
                    const who = el("td");
                    const w = el("div", { className: "who" });
                    w.appendChild(dot(g.players.indexOf(r.u)));
                    w.appendChild(el("span", null, nameOf(r.u) + (g.left.has(r.u) ? " (left)" : "")));
                    who.appendChild(w);
                    tr.appendChild(who);
                    const res = r.res;
                    tr.appendChild(el("td", { className: res && i === 0 && over ? "win" : "" }, res ? String(res.made) : "-"));
                    tr.appendChild(el("td", null, res ? String(res.misses) : "-"));
                    tr.appendChild(el("td", null, res ? String(res.best) : "-"));
                    let status = "-";
                    if (res) {
                        const sec = Math.round(res.surv / 1000);
                        status = g.mode === "survival" ? (res.out ? "fired at " + sec + " s" : "survived " + sec + " s") : "finished";
                    } else if (g.left.has(r.u)) status = "left";
                    tr.appendChild(el("td", { className: res ? "" : "left" }, status));
                    tbl.appendChild(tr);
                });
                $("card-table").textContent = "";
                $("card-table").appendChild(tbl);
                $("again").hidden = !over;
            }
            function endSound(g) {
                const s = g.players.indexOf(me);
                const rows = standings(g);
                if (s === -1) return Sfx.later(600, "win");
                if (rows.length && rows[0].u === me) Sfx.later(600, "win");
                else Sfx.later(600, "lose");
            }
            function renderAll() {
                renderLobby();
                const g = current();
                if (!g) return;
                if (g.phase === "done" && view.doneSeen !== g.gid) {
                    view.doneSeen = g.gid;
                    view.cardOpen = true;
                    endSound(g);
                }
                syncNet();
                renderHud();
                renderBoard();
                renderLobbyPanel();
                renderCard();
            }
            function frame() {
                // schedule first: one bad frame must not stop the kitchen for good
                requestAnimationFrame(frame);
                if (view.gid) {
                    const now = performance.now();
                    const dt = Math.min(100, Math.max(0, now - (frame.last || now)));
                    frame.last = now;
                    if (net && net.g && net.g.phase === "play" && st && !st.out && !st.ended && elapsed() >= 0 && net.mySlot !== -1 && !net.g.left.has(me)) {
                        advanceBelt(dt);
                        // a sweep every frame, so a ready lead never waits for an event
                        shipChain();
                    }
                    draw(dt);
                    if (performance.now() - hudAt > 250) {
                        renderHud();
                        renderBoard();
                        if (view.cardOpen) renderCard();
                    }
                }
            }
            requestAnimationFrame(frame);

            // ---- Actions ---------------------------------------------------------------------------
            let flashTimer = 0;
            function flash(text) {
                const status = $("status");
                status.textContent = text;
                status.className = "status warn";
                clearTimeout(flashTimer);
                flashTimer = setTimeout(() => {
                    hudAt = 0;
                }, 2600);
                hudAt = performance.now() + 2400;
            }
            /**
             * Sends one game event. `gid` null: a new round, sent as its genesis (its id is the
             * event id the send returns). Otherwise the event is linked to the round's heads,
             * with `end` when the event ends the round. Resolves to the game, or null.
             */
            async function sendGame(content, gid, end) {
                if (!content["m.mentions"]) content["m.mentions"] = {};
                const body = gid === null ? ZamGames.genesis(content) : ZamGames.link(gid, content, end);
                const r = await ZamWidget.sendEvent(EVENT_TYPE, body);
                const id = r && typeof r.event_id === "string" ? r.event_id : null;
                if (gid === null && !isGameId(id)) throw new Error("no event id for the new round");
                const ev = { type: EVENT_TYPE, sender: me, content: body, origin_server_ts: Date.now(), event_id: id || undefined };
                const g = ingest(ev);
                if (g) {
                    if (pendingLaunch === g.gid) launch(g.gid);
                    if (view.gid === g.gid) renderAll();
                    else renderLobby();
                }
                return g;
            }
            async function newGame(invitees) {
                if (!ZamWidget.hasCapability(CAP_SEND)) {
                    showLobbyNote("Zam did not allow this widget to start rounds.", true);
                    return null;
                }
                const mode = $("mode").value === "survival" ? "survival" : "round";
                const secs = mode === "round" ? clampSecs(parseInt($("secs").value, 10) || 180) : 0;
                let g = null;
                try {
                    g = await sendGame(Object.assign({ v: 1, kind: "new", lt: myLt(), mode, secs }, await ownSfuFields()), null);
                } catch (e) {
                    g = null;
                }
                if (!g) {
                    showLobbyNote("Could not start a round in this room.", true);
                    return null;
                }
                // The invite needs the round's id, so it goes out only once the genesis is sent.
                if ($("post-invite").checked) postInvite(g.gid, invitees || [], mode, secs).catch(() => {});
                return g.gid;
            }
            $("new-game").addEventListener("click", async () => {
                $("new-game").disabled = true;
                const gid = await newGame();
                $("new-game").disabled = false;
                if (gid) openGame(gid);
            });
            $("mode").addEventListener("change", () => {
                $("secs-opt").hidden = $("mode").value === "survival";
            });
            $("secs-opt").hidden = $("mode").value === "survival";
            $("post-invite").checked = storeGet("pizzapanic.invite") !== "0";
            $("post-invite").addEventListener("change", () => storeSet("pizzapanic.invite", $("post-invite").checked ? "1" : "0"));
            $("back").addEventListener("click", closeGame);
            $("join").addEventListener("click", async () => {
                const g = current();
                if (!g) return;
                $("join").disabled = true;
                try {
                    const content = { v: 1, kind: "join", lt: myLt() };
                    addMention(content, [g.creator], nameOf(me) + " joined your Pizza Panic round.");
                    await sendGame(content, g.gid);
                } catch (e) {
                    flash("Could not join this round.");
                }
                $("join").disabled = false;
                renderAll();
            });
            $("start").addEventListener("click", async () => {
                const g = current();
                if (!g || g.creator !== me || g.phase !== "lobby") return;
                $("start").disabled = true;
                try {
                    const content = {
                        v: 1,
                        kind: "start",
                        players: g.players.slice(),
                        lt: g.players.map((u) => g.lt.get(u) || 0),
                        mode: g.mode,
                        secs: g.secs,
                        seed: 1 + ((Math.random() * 2147483647) | 0),
                    };
                    if (g.sfu) Object.assign(content, { sfu: g.sfu.url, sfu_server: g.sfu.server });
                    addMention(content, g.players, "The Pizza Panic round has started. Open the widget to play.");
                    await sendGame(content, g.gid);
                    renderAll();
                } catch (e) {
                    flash("Could not start the round.");
                }
                $("start").disabled = false;
            });
            $("leave").addEventListener("click", async () => {
                const g = current();
                if (!g) return;
                if (!view.leaveArmed) {
                    view.leaveArmed = true;
                    renderHud();
                    setTimeout(() => {
                        view.leaveArmed = false;
                        renderHud();
                    }, 3000);
                    return;
                }
                view.leaveArmed = false;
                // The result goes first, so the leave event knows the standings it may end.
                if (net && net.mySlot !== -1 && net.g.phase === "play" && st && !st.sentResult) await sendResult();
                try {
                    await sendGame({ v: 1, kind: "leave" }, g.gid, endAfter(g, null, true));
                } catch (e) {
                    flash("Could not reach the room.");
                    return;
                }
                closeGame();
            });
            $("again").addEventListener("click", async () => {
                const g = current();
                if (!g) return;
                const others = g.players.filter((u) => u !== me);
                closeGame();
                const gid = await newGame(others);
                if (gid) openGame(gid);
            });
            $("card-close").addEventListener("click", () => {
                view.cardOpen = false;
                const g = current();
                if (g && (g.phase === "done" || stalled(g))) closeGame();
                else renderCard();
            });
            $("end").addEventListener("click", async () => {
                const g = current();
                if (!g || g.creator !== me || g.mode !== "round" || g.phase !== "play") return;
                $("end").disabled = true;
                try {
                    await sendGame({ v: 1, kind: "end" }, g.gid);
                    flash("Wrapping up the round early.");
                } catch (e) {
                    flash("Could not end the round.");
                }
                $("end").disabled = false;
            });

            // ---- Deleting a round -------------------------------------------------------------------
            // The round's creator redacts their own events of it (and the invite card) with a
            // reason naming the round. Every device drops a round once its creator does that.
            const DELETE_RE = /^Deleted Pizza Panic round (\$[A-Za-z0-9_\-+\/=.:]{4,255}|[0-9a-f]{8,32})$/;
            function ingestRedaction(ev) {
                if (!ev || ev.type !== "m.room.redaction") return;
                const c = ev.content || {};
                const target = typeof ev.redacts === "string" ? ev.redacts : c.redacts;
                const m = typeof c.reason === "string" ? DELETE_RE.exec(c.reason) : null;
                const gid = m ? m[1] : newEventGame.get(target);
                if (!gid || deleted.has(gid)) return;
                const g = games.get(gid);
                if (g && g.creator !== ev.sender) return;
                deleted.add(gid);
                games.delete(gid);
                if (view.gid === gid) {
                    closeGame();
                    showLobbyNote(nameOf(ev.sender) + " deleted that round.", false);
                } else if (!view.gid) renderLobby();
            }
            $("delete").addEventListener("click", async () => {
                const g = current();
                if (!g || g.creator !== me) return;
                if (!view.deleteArmed) {
                    view.deleteArmed = true;
                    renderHud();
                    setTimeout(() => {
                        view.deleteArmed = false;
                        renderHud();
                    }, 3000);
                    return;
                }
                view.deleteArmed = false;
                if (!ZamWidget.hasCapability(CAP_REDACT)) {
                    flash("Zam did not allow this widget to delete.");
                    return;
                }
                const ids = (gameEvents.get(g.gid) || []).filter((e) => e.sender === me).map((e) => e.id);
                const card = storeGet(cardKey(g.gid));
                if (card) ids.push(card);
                deleted.add(g.gid);
                games.delete(g.gid);
                closeGame();
                showLobbyNote("Deleting the round...", false);
                let failed = 0;
                for (const id of ids) {
                    try {
                        await ZamWidget.sendEvent("m.room.redaction", { redacts: id, reason: "Deleted Pizza Panic round " + g.gid });
                    } catch (e) {
                        failed++;
                    }
                }
                showLobbyNote(failed ? "Some of the round's events could not be deleted." : "Round deleted.", !!failed);
            });

            // ---- Invite card ---------------------------------------------------------------------------
            // One WebP, drawn once and shipped in this file, so everyone who posts an invite has the
            // very same bytes. A card already posted in this room, by anyone, is reused instead of
            // uploaded again: it is downloaded and compared byte for byte first.
            /*__INVITE_CARD__*/
            const CAP_READ_IMAGES = "org.matrix.msc2762.receive.event:m.room.message#m.image";
            const CAP_FETCH = "org.matrix.msc4039.download_file";
            function inviteFile() {
                const bin = atob(INVITE_CARD.data);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                // Zam uploads only a File, not a bare Blob.
                return new File([bytes], INVITE_CARD.name, { type: INVITE_CARD.mime });
            }
            const CARD_REL = "moe.crafty.invite_card";
            const CARD_EVENT = "moe.crafty.invite_card";
            const CAP_CREATE = "org.matrix.msc2762.receive.state_event:m.room.create";
            const CAP_CARD_SEND = "org.matrix.msc2762.send.event:" + CARD_EVENT;
            const CAP_CARD_READ = "org.matrix.msc2762.receive.event:" + CARD_EVENT;
            let createId = null;
            async function roomCreateId() {
                if (createId || !ZamWidget.hasCapability(CAP_CREATE)) return createId;
                try {
                    const r = await hostRequest("org.matrix.msc2876.read_events", { type: "m.room.create", state_key: "" });
                    const ev = r && Array.isArray(r.events) ? r.events.find((e) => e && e.type === "m.room.create") : null;
                    if (ev && typeof ev.event_id === "string") createId = ev.event_id;
                } catch (_) {
                    /* no pointers then */
                }
                return createId;
            }
            async function pointToCard(url, size) {
                if (!ZamWidget.hasCapability(CAP_CARD_SEND)) return;
                const root = await roomCreateId();
                if (!root) return;
                try {
                    await ZamWidget.sendEvent(CARD_EVENT, { bundle: WIDGET_BUNDLE_ID, url, size, "m.relates_to": { rel_type: CARD_REL, event_id: root } });
                } catch (_) {
                    /* the next upload tries again */
                }
            }
            async function* cardCandidates() {
                const root = ZamWidget.hasCapability(CAP_CARD_READ) ? await roomCreateId() : null;
                if (root) {
                    let from;
                    for (let page = 0; page < 4; page++) {
                        let r;
                        try {
                            const q = { event_id: root, rel_type: CARD_REL, event_type: CARD_EVENT, limit: 50, direction: "b" };
                            if (from) q.from = from;
                            r = await hostRequest("org.matrix.msc3869.read_relations", q);
                        } catch (_) {
                            break;
                        }
                        for (const ev of (r && Array.isArray(r.chunk) && r.chunk) || []) {
                            const c = (ev && ev.type === CARD_EVENT && ev.content) || {};
                            yield { url: c.url, size: c.size, bundle: c.bundle };
                        }
                        if (!r || typeof r.next_batch !== "string" || !r.next_batch) break;
                        from = r.next_batch;
                    }
                }
                if (!ZamWidget.hasCapability(CAP_READ_IMAGES)) return;
                let loaded = [];
                try {
                    loaded = await ZamWidget.readEvents("m.room.message", 200, "m.image");
                } catch (_) {}
                for (const ev of loaded.slice().reverse()) {
                    const c = (ev && ev.content) || {};
                    const launch = c[LAUNCH_KEY];
                    yield { url: c.url, size: c.info && c.info.size, bundle: launch && launch.bundle };
                }
            }
            async function postedCard(file) {
                if (!ZamWidget.hasCapability(CAP_FETCH)) return null;
                const mine = new Uint8Array(await file.arrayBuffer());
                const tried = new Set();
                for await (const k of cardCandidates()) {
                    if (k.bundle !== WIDGET_BUNDLE_ID || k.size !== file.size) continue;
                    if (typeof k.url !== "string" || !k.url.startsWith("mxc://") || tried.has(k.url)) continue;
                    if (tried.size >= 3) break;
                    tried.add(k.url);
                    try {
                        const r = await hostRequest(CAP_FETCH, { content_uri: k.url });
                        const f = r && r.file;
                        if (!f) continue;
                        const got = new Uint8Array(await (f instanceof Blob ? f : new Blob([f])).arrayBuffer());
                        if (got.length === mine.length && got.every((v, i) => v === mine[i])) return k.url;
                    } catch (_) {
                        /* try the next one */
                    }
                }
                return null;
            }
            async function inviteCardUrl(file) {
                const key = "pizzapanic.card." + INVITE_CARD.name + "." + file.size;
                const kept = storeGet(key);
                if (kept && kept.startsWith("mxc://")) return kept;
                let url = await postedCard(file);
                if (!url) {
                    const up = await hostRequest(CAP_UPLOAD, { file });
                    if (!up || typeof up.content_uri !== "string") throw new Error("upload");
                    url = up.content_uri;
                    await pointToCard(url, file.size);
                }
                storeSet(key, url);
                return url;
            }
            function cardKey(gid) {
                return "pizzapanic.card." + me + "." + gid;
            }
            function rememberCard(gid, r) {
                if (r && typeof r.event_id === "string") storeSet(cardKey(gid), r.event_id);
            }
            function escapeHtml(s) {
                return String(s).replace(/[&<>"']/g, (ch) => "&#" + ch.charCodeAt(0) + ";");
            }
            function userPill(userId) {
                return '<a href="https://matrix.to/#/' + escapeHtml(userId) + '">' + escapeHtml(nameOf(userId)) + "</a>";
            }
            async function postInvite(gid, invitees, mode, secs) {
                const label = mode === "survival" ? "a Survival round" : "a " + (secs % 60 === 0 ? secs / 60 + " minute" : secs + " second") + " round";
                const who = nameOf(me);
                const tail = ". Open the Pizza Panic widget to join.";
                const withWho = invitees.length ? " with " + invitees.map(nameOf).join(", ") : "";
                const body = who + " set up " + label + " of Pizza Panic" + withWho + tail;
                const html =
                    userPill(me) +
                    " set up " +
                    label +
                    " of Pizza Panic" +
                    (invitees.length ? " with " + invitees.map(userPill).join(", ") : "") +
                    tail;
                const launch = { v: 1, widget_id: ZamWidget.widgetId, bundle: WIDGET_BUNDLE_ID, data: { game: gid } };
                const mentions = invitees.length ? { user_ids: invitees.slice() } : {};
                if (ZamWidget.hasCapability(CAP_UPLOAD) && ZamWidget.hasCapability(CAP_IMAGE)) {
                    try {
                        const file = inviteFile();
                        const url = await inviteCardUrl(file);
                        const content = {
                            msgtype: "m.image",
                            body,
                            format: "org.matrix.custom.html",
                            formatted_body: html,
                            filename: INVITE_CARD.name,
                            url,
                            info: { mimetype: INVITE_CARD.mime, w: INVITE_CARD.w, h: INVITE_CARD.h, size: file.size },
                        };
                        content[LAUNCH_KEY] = launch;
                        content["m.mentions"] = mentions;
                        rememberCard(gid, await ZamWidget.sendEvent("m.room.message", content));
                        return;
                    } catch (e) {
                        /* fall back to text */
                    }
                }
                if (ZamWidget.hasCapability(CAP_TEXT)) {
                    const content = { msgtype: "m.text", body, format: "org.matrix.custom.html", formatted_body: html };
                    content[LAUNCH_KEY] = launch;
                    content["m.mentions"] = mentions;
                    rememberCard(gid, await ZamWidget.sendEvent("m.room.message", content));
                }
            }

            // ---- Launch from a message ------------------------------------------------------------------
            let pendingLaunch = null;
            function parseLaunch(raw) {
                if (!raw) return null;
                if (typeof raw === "object") return typeof raw.game === "string" ? raw.game : null;
                try {
                    const o = JSON.parse(raw);
                    if (o && typeof o.game === "string") return o.game;
                } catch (_) {}
                return isGameId(raw) ? raw : null;
            }
            function launch(gid) {
                if (!gid) return;
                if (games.has(gid)) {
                    pendingLaunch = null;
                    openGame(gid);
                    return;
                }
                pendingLaunch = gid;
                // A v2 round this device has not seen yet: read it whole, then open it.
                if (ZamGames.isV2Id(gid)) {
                    readRound(gid)
                        .then(() => {
                            if (pendingLaunch === gid && games.has(gid)) {
                                pendingLaunch = null;
                                openGame(gid);
                            }
                            renderLobby();
                        })
                        .catch(() => showLobbyNote("Could not open that round.", true));
                }
            }
            window.addEventListener("message", (ev) => {
                if (ev.source !== window.parent) return;
                const m = ev.data;
                if (!m || m.api !== "toWidget" || m.action !== LAUNCH_KEY || m.widgetId !== ZamWidget.widgetId) return;
                const d = m.data || {};
                launch(parseLaunch(d.data || d));
            });

            // ---- Theme and start -------------------------------------------------------------------------
            function applyTheme(name) {
                document.documentElement.setAttribute("data-theme", name === "dark" ? "dark" : "light");
            }
            applyTheme(ZamWidget.theme);
            ZamWidget.onTheme(applyTheme);
            new ResizeObserver(resize).observe($("stage"));
            window.addEventListener("resize", resize);

            ZamWidget.onEvent((ev) => {
                if (!ev) return;
                if (ev.type === "m.room.member") {
                    if (takeMember(ev)) renderAll();
                    return;
                }
                if (ev.type === "m.room.redaction") {
                    ingestRedaction(ev);
                    return;
                }
                if (ev.type === LIVE_TYPE) {
                    const ts = Number(ev.origin_server_ts) || Date.now();
                    if (Date.now() - ts > 60000) return;
                    receiveLive(ev.content, ev.sender, "room");
                    return;
                }
                const wasLeft = ev.content && ev.content.kind === "leave";
                const g = ingest(ev);
                if (!g) return;
                if (wasLeft) {
                    // Somebody left mid-shift: they are out of the standings.
                }
                if (pendingLaunch === g.gid) launch(g.gid);
                if (view.gid === g.gid) renderAll();
                else renderLobby();
            });

            renderLobby();
            const startLaunch = parseLaunch(QUERY.get("launch"));
            ZamWidget.ready.then(async () => {
                if (!ZamWidget.hasCapability(CAP_SEND)) showLobbyNote("Zam did not allow this widget to send, so you can only watch.", true);
                if (ZamWidget.hasCapability(CAP_MEMBERS)) {
                    hostRequest("org.matrix.msc2876.read_events", { type: "m.room.member", state_key: true })
                        .then((r) => {
                            if (!r || !Array.isArray(r.events)) return;
                            r.events.forEach(takeMember);
                            renderAll();
                        })
                        .catch(() => {});
                }
                // The game asked for opens from its own read, ahead of the room's history.
                if (startLaunch) launch(startLaunch);
                // The lobby bar says what is loading: quick and games first, then the older history.
                const lobbyBar = ZamGames.loadingBar($("lobby"));
                let quickOk = false;
                let historyOk = false;
                // The redactions are read at the same time and applied after the games, so a deleted
                // game never stays listed.
                const redsRead = ZamWidget.readEvents("m.room.redaction", 400).catch(() => []);
                await ZamGames.loadRoom({
                    quickLimit: 100,
                    fullLimit: 600,
                    onEvents(events, phase) {
                        if (phase === "quick") quickOk = true;
                        if (phase === "history") historyOk = true;
                        events.forEach((ev) => {
                            if (phase === "games") {
                                const gid = ZamGames.gameIdOf(ev);
                                if (gid) roundRead.add(gid);
                            }
                            ingest(ev);
                        });
                        renderLobby();
                    },
                    onPhase(p) {
                        if (p === "quick" || p === "games") lobbyBar.set("Loading games...");
                        else if (p === "history") lobbyBar.set("Loading older games...");
                        else if (p === "done") lobbyBar.set(null);
                    },
                });
                // The host answers once its search of the room is over, so only now may an empty list say there are no games.
                lobbySearching = false;
                if (!quickOk && !historyOk) showLobbyNote("Could not load the rounds in this room.", true);
                const reds = await redsRead;
                reds
                    .slice()
                    .sort((a, b) => (Number(a.origin_server_ts) || 0) - (Number(b.origin_server_ts) || 0))
                    .forEach(ingestRedaction);
                renderLobby();
                if (pendingLaunch && !view.gid) launch(pendingLaunch);
                else if (startLaunch) renderAll();
                else {
                    // Back into a round that is still being played.
                    const live = Array.from(games.values())
                        .filter((g) => g.phase === "play" && !stalled(g) && g.players.indexOf(me) !== -1 && !g.left.has(me))
                        .sort((a, b) => b.ts - a.ts)[0];
                    if (live) openGame(live.gid);
                }
            });
