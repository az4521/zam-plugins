// The match server: one Durable Object per match. It holds the match (see match.js), takes the
// players' and watchers' WebSocket connections, and tells everyone what changed. It uses the
// WebSocket Hibernation API, so it sleeps between moves and loses its memory: every change is
// saved before it is announced, and each connection carries what the server knows about it.
import { DurableObject } from "cloudflare:workers";
import { randomHex } from "../rules.js";
import {
    answerRematch,
    claim,
    createMatch,
    EXPIRE_AFTER_MS,
    isOver,
    join,
    offerRematch,
    personOf,
    play,
    PROTOCOL,
    resign,
    updatePresence,
    viewFor,
} from "./match.js";

const CONNECTIONS_MAX = 12;
const MESSAGE_BYTES_MAX = 4096;
const MESSAGES_PER_WINDOW = 20;
const MESSAGE_WINDOW_MS = 10_000;
/** While a game runs with someone connected, the server looks for dead connections this often. */
const CHECK_EVERY_MS = 60_000;
/** A page pings every 25 s; one silent for this long has gone without closing its connection. */
const SILENT_AFTER_MS = 80_000;

export class MatchServer extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        // answered by Cloudflare without waking the match
        ctx.setWebSocketAutoResponse(
            new WebSocketRequestResponsePair("ping", "pong"),
        );
    }

    /** Called by the worker for a new match. */
    async create({ code, side, name, token }) {
        await this.save(
            createMatch({ code, side, name, token, now: Date.now() }),
        );
    }

    async fetch(request) {
        if (request.headers.get("Upgrade") !== "websocket")
            return new Response("Expected a WebSocket", { status: 426 });
        if (this.ctx.getWebSockets().length >= CONNECTIONS_MAX)
            return new Response("This match is full", { status: 429 });
        const [client, server] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(server);
        // person -2: has not said hello yet
        server.serializeAttachment({
            person: -2,
            count: 0,
            windowAt: Date.now(),
            openedAt: Date.now(),
        });
        return new Response(null, { status: 101, webSocket: client });
    }

    async webSocketMessage(ws, data) {
        const conn = ws.deserializeAttachment();
        if (!this.withinLimits(ws, conn, data)) return;
        let msg;
        try {
            msg = JSON.parse(data);
        } catch (_) {
            return ws.close(1003, "bad message");
        }
        if (!msg || typeof msg !== "object")
            return ws.close(1003, "bad message");

        const match = await this.load();
        if (!match) {
            send(ws, { t: "gone" });
            return ws.close(1000, "gone");
        }
        if (msg.t === "hello") return this.hello(ws, conn, match, msg);
        if (conn.person === -2) return ws.close(1008, "hello first");
        const now = Date.now();
        const result = this.handle(match, conn, msg, now);
        if (result.error)
            return send(ws, {
                t: "error",
                reason: result.error,
                match: viewFor(match, conn.person, false),
            });
        if (result.token) {
            conn.person = personOf(match, result.token);
            ws.serializeAttachment(conn);
            send(ws, { t: "seat", token: result.token });
        }
        updatePresence(match, this.connectedPeople(), now);
        await this.save(match);
        this.broadcast(match, !!result.everything);
    }

    /** Applies one message from a person who has said hello; returns its result. */
    handle(match, conn, msg, now) {
        const person = conn.person;
        switch (msg.t) {
            case "join":
                if (person !== -1) return { error: "You already have a seat." };
                return join(match, {
                    name: msg.name,
                    token: randomHex(16),
                    seed: randomHex(32),
                    now,
                });
            case "act":
                return play(match, person, { n: msg.n, act: msg.act }, now);
            case "resign":
                return resign(match, person, now);
            case "claim":
                updatePresence(match, this.connectedPeople(), now);
                return claim(match, person, now);
            case "offer-rematch": {
                const game = match.game;
                const result = offerRematch(
                    match,
                    person,
                    { keepSides: !!msg.keepSides },
                    randomHex(32),
                    now,
                );
                return { ...result, everything: match.game !== game };
            }
            case "answer-rematch": {
                const game = match.game;
                const result = answerRematch(
                    match,
                    person,
                    { accept: !!msg.accept },
                    randomHex(32),
                    now,
                );
                return { ...result, everything: match.game !== game };
            }
            default:
                return { error: "Unknown message." };
        }
    }

    async hello(ws, conn, match, msg) {
        if (msg.v !== PROTOCOL) {
            send(ws, { t: "reload" });
            return ws.close(1000, "old page");
        }
        conn.person = personOf(match, msg.token);
        ws.serializeAttachment(conn);
        const now = Date.now();
        updatePresence(match, this.connectedPeople(), now);
        await this.save(match);
        send(ws, { t: "match", match: viewFor(match, conn.person, true) });
        // the others see this person arrive
        this.broadcast(match, false, ws);
    }

    async webSocketClose(ws) {
        try {
            ws.close();
        } catch (_) {
            // already closed
        }
        await this.left(ws);
    }

    async webSocketError(ws) {
        await this.left(ws);
    }

    /** Someone's connection ended: the others see whether that player is still there. */
    async left(ws) {
        const match = await this.load();
        if (!match) return;
        const before = match.present.slice();
        updatePresence(match, this.connectedPeople(ws), Date.now());
        await this.save(match);
        if (before[0] !== match.present[0] || before[1] !== match.present[1])
            this.broadcast(match, false, ws);
    }

    /**
     * Counts this connection's message against its limits, and closes it when they are broken.
     * Returns whether the message may be handled.
     */
    withinLimits(ws, conn, data) {
        if (typeof data !== "string" || data.length > MESSAGE_BYTES_MAX) {
            ws.close(1009, "message too large");
            return false;
        }
        const now = Date.now();
        if (now - conn.windowAt > MESSAGE_WINDOW_MS) {
            conn.windowAt = now;
            conn.count = 0;
        }
        conn.count++;
        ws.serializeAttachment(conn);
        if (conn.count > MESSAGES_PER_WINDOW) {
            ws.close(1008, "too many messages");
            return false;
        }
        return true;
    }

    /** The people with at least one open connection, leaving out `closing`. */
    connectedPeople(closing = null) {
        const people = new Set();
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === closing || ws.readyState !== WebSocket.OPEN) continue;
            const { person } = ws.deserializeAttachment();
            if (person >= 0) people.add(person);
        }
        return people;
    }

    /** Sends everyone who has said hello their view of the match; `everything` adds all moves. */
    broadcast(match, everything, skip = null) {
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === skip) continue;
            const { person } = ws.deserializeAttachment();
            if (person === -2) continue;
            send(ws, { t: "match", match: viewFor(match, person, everything) });
        }
    }

    async load() {
        return (await this.ctx.storage.get("match")) || null;
    }

    async save(match) {
        await this.ctx.storage.put("match", match);
        await this.ctx.storage.setAlarm(this.nextAlarm(match));
    }

    /** The deletion time, or sooner while a running game should be checked for dead connections. */
    nextAlarm(match) {
        const expiry = match.lastMoveAt + EXPIRE_AFTER_MS;
        const checking =
            !isOver(match) &&
            match.state &&
            this.ctx.getWebSockets().length > 0;
        return checking
            ? Math.min(expiry, Date.now() + CHECK_EVERY_MS)
            : expiry;
    }

    async alarm() {
        const match = await this.load();
        if (!match) return;
        const now = Date.now();
        if (now >= match.lastMoveAt + EXPIRE_AFTER_MS) {
            for (const ws of this.ctx.getWebSockets()) {
                send(ws, { t: "gone" });
                ws.close(1000, "gone");
            }
            await this.ctx.storage.deleteAll();
            return;
        }
        for (const ws of this.ctx.getWebSockets()) {
            const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws);
            const heardAt = Math.max(
                pinged ? pinged.getTime() : 0,
                ws.deserializeAttachment().openedAt,
            );
            if (now - heardAt > SILENT_AFTER_MS) ws.close(1001, "silent");
        }
        const before = match.present.slice();
        updatePresence(match, this.connectedPeople(), now);
        await this.save(match);
        if (before[0] !== match.present[0] || before[1] !== match.present[1])
            this.broadcast(match, false);
    }
}

function send(ws, msg) {
    try {
        ws.send(JSON.stringify(msg));
    } catch (_) {
        // the connection closed meanwhile; its close event follows
    }
}
