// Deleting a game: redacting its events and reacting to redactions.
import { ZamWidget } from "../widget-api.js";
import { ZamGames } from "../zam-games.js";
import { storeGet, storeSet } from "./dom.js";
import { addMention } from "./host.js";
import { refreshView, say, showLobbyNote } from "../view/store.js";
import { nameOf } from "./members.js";
import { dropErrands, mergeRematches, seatOf } from "./room.js";
import { sendGameEvent } from "./room-errand.js";
import { awaited, isOpen, opened } from "./open-game.js";
import { closeDeleted } from "./screens.js";
import {
    CAP_REDACT,
    deleted,
    gameEvents,
    games,
    me,
    newEventGame,
    seenEvents,
} from "./state.js";

// the game's id: a v2 genesis event id ("$...") or a v1 random id
const DELETE_RE = /^Deleted Wyrm Hunt game (\$[A-Za-z0-9_\-+\/=.:]{4,255}|[0-9a-f]{8,32})$/;
function deleteReason(gid) {
    return "Deleted Wyrm Hunt game " + gid;
}
export function deleteGroup(gid) {
    const out = [gid];
    for (const o of games.values()) if (o.merged === gid) out.push(o.gid);
    return out;
}
export function dropGame(gid) {
    deleted.add(gid);
    const g = games.get(gid);
    games.delete(gid);
    if (!g) return;
    dropErrands(g);
    if (g.rematchOf) mergeRematches(g.rematchOf);
}
export function cardKey(gid) {
    return "wyrmhunt.card." + me + "." + gid;
}
export async function redactMine(gid, ensureOne) {
    const ids = (gameEvents.get(gid) || [])
        .filter((e) => e.sender === me)
        .map((e) => e.id);
    const card = storeGet(cardKey(gid));
    if (card) ids.push(card);
    if (!ids.length && ensureOne) {
        const content = ZamGames.link(gid, addMention({ v: 1, kind: "delete" }, null));
        const r = await sendGameEvent(content);
        if (r && r.event_id) {
            seenEvents.add(r.event_id);
            ids.push(r.event_id);
        }
    }
    let failed = 0;
    for (const id of ids) {
        try {
            await ZamWidget.sendEvent("m.room.redaction", {
                redacts: id,
                reason: deleteReason(gid),
            });
        } catch (e) {
            failed++;
        }
    }
    if (card && failed === 0) storeSet(cardKey(gid), "");
    return { sent: ids.length - failed, failed };
}
export function ingestRedaction(ev) {
    if (!ev || ev.type !== "m.room.redaction") return;
    const c = ev.content || {};
    const target = typeof ev.redacts === "string" ? ev.redacts : c.redacts;
    const m = typeof c.reason === "string" ? DELETE_RE.exec(c.reason) : null;
    const gid = m ? m[1] : newEventGame.get(target);
    if (!gid || deleted.has(gid)) return;
    const g = games.get(gid);
    if (g && seatOf(g, ev.sender) === -1) return;
    const wasMine =
        ev.sender !== me &&
        (g
            ? seatOf(g, me) !== -1
            : (gameEvents.get(gid) || []).some((e) => e.sender === me));
    const group = deleteGroup(gid);
    const wasWanted = group.some((id) => isOpen(id) || awaited()?.gid === id);
    group.forEach(dropGame);
    group.forEach(closeDeleted);
    if (wasWanted) {
        const news = nameOf(ev.sender) + " deleted that game.";
        if (opened()) say(news, { isNews: true });
        else showLobbyNote(news);
    }
    if (!opened()) refreshView();
    if (wasMine && ZamWidget.hasCapability(CAP_REDACT))
        group.forEach((id) => redactMine(id, false).catch(() => {}));
}
