import { describe, it, expect } from "vitest";
import { OP_TYPE, PING_TYPE, validateOp, fold, defaultRank, isRank } from "./core.js";
import * as plugin from "../../plugins/com.zam.project-board/main.js";

const { parseCardText, stripReplyFallback, messageCard, buildCardContent, onload, MESSAGES } = plugin;
const ROOM = "!room:x";
const CREATE = "$create";

describe("parseCardText", () => {
    it("takes the first line as the title and the rest as the description", () => {
        expect(parseCardText("Fix the login page\nSteps:\n1. open it")).toEqual({
            title: "Fix the login page",
            desc: "Steps:\n1. open it",
            labels: [],
            prio: "normal",
        });
    });

    it("turns #words into labels and !high or !low into priority, removing both from the title", () => {
        const c = parseCardText("  Crash #ui  on #android !high ");
        expect(c.title).toBe("Crash on");
        expect(c.labels).toEqual(["ui", "android"]);
        expect(c.prio).toBe("high");
        expect(parseCardText("Slow !low").prio).toBe("low");
    });

    it("keeps a number-only token like #123 in the title", () => {
        const c = parseCardText("Fix #123 now");
        expect(c.title).toBe("Fix #123 now");
        expect(c.labels).toEqual([]);
    });

    it("caps labels at 8 and keeps over-long labels in the title", () => {
        const many = "T " + Array.from({ length: 10 }, (_, i) => "#l" + i).join(" ");
        const c = parseCardText(many);
        expect(c.labels.length).toBe(8);
        expect(c.title).toBe("T #l8 #l9");
        const long = "#" + "x".repeat(25) + " title";
        expect(parseCardText(long).labels).toEqual([]);
        expect(parseCardText(long).title).toBe(long);
    });

    it("drops duplicate labels", () => {
        expect(parseCardText("T #ui #ui").labels).toEqual(["ui"]);
    });

    it("returns null when nothing is left for a title", () => {
        expect(parseCardText("")).toBeNull();
        expect(parseCardText("   \n  ")).toBeNull();
        expect(parseCardText("#ui !high")).toBeNull();
    });

    it("skips blank leading lines and caps the title and description", () => {
        const c = parseCardText("\n\nReal title\n" + "d".repeat(5000));
        expect(c.title).toBe("Real title");
        expect(c.desc.length).toBe(4000);
        expect(parseCardText("a".repeat(300)).title.length).toBe(200);
    });
});

describe("message helpers", () => {
    it("strips the reply fallback only for a reply", () => {
        const body = "> <@ada:x> old text\n\nThe new text";
        expect(stripReplyFallback(body, { "m.relates_to": { "m.in_reply_to": { event_id: "$o" } } })).toBe("The new text");
        expect(stripReplyFallback(body, {})).toBe(body);
    });

    it("makes a title from the first line and a description from the full text plus the source", () => {
        const suffix = "From @grace:x: https://matrix.to/#/!room:x/$e";
        const card = messageCard("\nFirst line\nsecond line", suffix, "Message");
        expect(card.title).toBe("First line");
        expect(card.desc).toBe("First line\nsecond line\n\n" + suffix);
    });

    it("keeps the source line even when the message is huge", () => {
        const suffix = "From @a:x: https://matrix.to/#/!room:x/$e";
        const card = messageCard("x".repeat(9000), suffix, "Message");
        expect(card.desc.endsWith(suffix)).toBe(true);
        expect(card.desc.length).toBeLessThanOrEqual(4000);
    });

    it("uses the fallback title for an empty message", () => {
        expect(messageCard("   ", "From a", "Message from a").title).toBe("Message from a");
    });
});

describe("buildCardContent and the board format", () => {
    const content = buildCardContent({
        id: "abc123",
        eventId: CREATE,
        title: "Fix it",
        desc: "Details",
        labels: ["ui", "bug"],
        prio: "high",
        type: "bug",
    });

    it("has the fields the board reads, no rank, and only integers", () => {
        expect(content.v).toBe(1);
        expect(content.kind).toBe("card");
        expect(content.set).toEqual({ title: "Fix it", desc: "Details", col: "backlog", type: "bug", prio: "high", labels: ["ui", "bug"], assignee: "" });
        expect(content.set.rank).toBeUndefined();
        expect(content["m.relates_to"]).toEqual({ rel_type: OP_TYPE, event_id: CREATE });
        expect(JSON.stringify(content)).not.toMatch(/\d\.\d/);
    });

    it("is read by core.js validateOp and fold as a card in the backlog, placed last", () => {
        const op = validateOp({ type: OP_TYPE, event_id: "$card1", sender: "@ada:x", origin_server_ts: 5000, content });
        expect(op).not.toBeNull();
        const board = fold([op]);
        expect(board.unreadable).toBe(0);
        expect(board.cards.length).toBe(1);
        const card = board.cards[0];
        expect(card).toMatchObject({ id: "abc123", title: "Fix it", desc: "Details", col: "backlog", type: "bug", prio: "high", labels: ["ui", "bug"], assignee: "", createdBy: "@ada:x", createdAt: 5000 });
        expect(card.rank).toBe(defaultRank(5000));
        expect(isRank(card.rank)).toBe(true);
    });

    it("sorts a card from the plugin after a ranked card in the same column", () => {
        const ranked = validateOp({ type: OP_TYPE, event_id: "$r", sender: "@a:x", origin_server_ts: 10, content: { v: 1, kind: "card", id: "ranked", set: { title: "Ranked", col: "backlog", rank: "5" } } });
        const fromChat = validateOp({ type: OP_TYPE, event_id: "$c", sender: "@b:x", origin_server_ts: 20, content });
        const ids = fold([fromChat, ranked]).cards.map((c) => c.id);
        expect(ids).toEqual(["ranked", "abc123"]);
    });

    it("uses the same ping type as the widget", () => {
        expect(PING_TYPE).toBe("moe.crafty.project_board.ping");
    });

    it("has every message in the English catalogue", () => {
        expect(Object.keys(MESSAGES.en).length).toBeGreaterThan(5);
    });
});

// A fake zam host: just what onload uses.
function fakeZam(opts = {}) {
    const calls = { sent: [], notices: [], toasts: [], commands: {}, action: null, defined: null };
    const client = {
        getRoom: () =>
            opts.noCreate
                ? null
                : {
                      getLiveTimeline: () => ({
                          getState: () => ({
                              getStateEvents: (type, key) => (type === "m.room.create" && key === "" ? { getId: () => CREATE } : null),
                          }),
                      }),
                  },
        roomState: async () => [],
    };
    const zam = {
        settings: {
            define: (s) => {
                calls.defined = s;
            },
            get: (k, fb) => (k === "announce" ? !!opts.announce : fb),
        },
        commands: {
            register: (cmd) => {
                calls.commands[cmd.name] = cmd;
                return { dispose() {} };
            },
        },
        messages: {
            addAction: (a) => {
                calls.action = a;
                return { dispose() {} };
            },
        },
        matrix: {
            sendEvent: async (room, type, content) => {
                if (type === PING_TYPE && opts.failPing) throw new Error("ping refused");
                if (type === OP_TYPE && opts.failSend) throw new Error("refused");
                calls.sent.push({ room, type, content });
                return { eventId: "$sent" + calls.sent.length };
            },
            sendMessage: async (room, content) => {
                calls.notices.push({ room, content });
                return { eventId: "$n" };
            },
            getEvent: (room, id) =>
                id === "$msg"
                    ? {
                          eventId: id,
                          roomId: room,
                          sender: "@grace:x",
                          type: "m.room.message",
                          content: {
                              msgtype: "m.text",
                              body: "> <@ada:x> earlier\n\nThe export breaks on big rooms\nIt stops after 500 rows.",
                              "m.relates_to": { "m.in_reply_to": { event_id: "$o" } },
                          },
                      }
                    : null,
        },
        ui: {
            notify: (o) => {
                calls.toasts.push(o.body);
            },
        },
        unsafe: { getClient: () => (opts.noClient ? null : client) },
    };
    onload(zam);
    return { zam, calls };
}

describe("onload", () => {
    it("registers the three commands and the message action", () => {
        const { calls } = fakeZam();
        expect(Object.keys(calls.commands).sort()).toEqual(["bug", "feature", "issue"]);
        expect(calls.commands.bug.argKind).toBe("text");
        expect(calls.action.id).toBe("add-to-project-board");
        expect(calls.action.when({ msgtype: "m.text" })).toBe(true);
        expect(calls.action.when({ msgtype: "m.image" })).toBe(false);
        expect(calls.defined[0].key).toBe("announce");
    });

    it("/bug sends a bug card with its labels and priority, then pings", async () => {
        const { calls } = fakeZam();
        await calls.commands.bug.run({ roomId: ROOM, arg: "Crash #ui !high\nHappens on startup" });
        const card = calls.sent.find((s) => s.type === OP_TYPE);
        expect(card.content.set).toMatchObject({ title: "Crash", desc: "Happens on startup", type: "bug", prio: "high", labels: ["ui"], col: "backlog" });
        expect(card.content["m.relates_to"].event_id).toBe(CREATE);
        expect(calls.sent.some((s) => s.type === PING_TYPE)).toBe(true);
        expect(calls.toasts).toEqual(["Added to the board: Crash"]);
    });

    it("/issue makes a task and /feature a feature", async () => {
        const { calls } = fakeZam();
        await calls.commands.issue.run({ roomId: ROOM, arg: "Fix login" });
        await calls.commands.feature.run({ roomId: ROOM, arg: "Dark mode" });
        const types = calls.sent.filter((s) => s.type === OP_TYPE).map((s) => s.content.set.type);
        expect(types).toEqual(["task", "feature"]);
    });

    it("an empty command shows the usage and sends nothing", async () => {
        const { calls } = fakeZam();
        await calls.commands.issue.run({ roomId: ROOM, arg: "  #ui " });
        expect(calls.sent.length).toBe(0);
        expect(calls.toasts).toEqual([MESSAGES.en.usage.replace("{command}", "issue")]);
    });

    it("a missing create event is an error and sends nothing", async () => {
        const { calls } = fakeZam({ noCreate: true });
        await expect(calls.commands.bug.run({ roomId: ROOM, arg: "Crash" })).rejects.toThrow(MESSAGES.en["failed.noRoom"]);
        expect(calls.sent.length).toBe(0);
    });

    it("a missing client is the same error and sends nothing", async () => {
        const { calls } = fakeZam({ noClient: true });
        await expect(calls.commands.bug.run({ roomId: ROOM, arg: "Crash" })).rejects.toThrow(MESSAGES.en["failed.noRoom"]);
        expect(calls.sent.length).toBe(0);
    });

    it("a failed send throws the reason, so the typed command stays in the composer", async () => {
        const { calls } = fakeZam({ failSend: true });
        await expect(calls.commands.bug.run({ roomId: ROOM, arg: "Crash" })).rejects.toThrow(MESSAGES.en["failed.send"]);
        expect(calls.toasts).toEqual([]);
        expect(calls.sent.some((s) => s.type === PING_TYPE)).toBe(false);
    });

    it("a failed ping still counts the card as added", async () => {
        const { calls } = fakeZam({ failPing: true });
        await calls.commands.bug.run({ roomId: ROOM, arg: "Crash" });
        expect(calls.sent.filter((s) => s.type === OP_TYPE).length).toBe(1);
        expect(calls.toasts).toEqual(["Added to the board: Crash"]);
    });

    it("the announce setting posts a notice", async () => {
        const { calls } = fakeZam({ announce: true });
        await calls.commands.feature.run({ roomId: ROOM, arg: "Dark mode" });
        expect(calls.notices).toEqual([{ room: ROOM, content: { msgtype: "m.notice", body: "Added to the project board: Dark mode" } }]);
    });

    it("the message action adds the reply-stripped message with its source link", async () => {
        const { calls } = fakeZam();
        await calls.action.onSelect({ roomId: ROOM, eventId: "$msg", msgtype: "m.text" });
        const card = calls.sent.find((s) => s.type === OP_TYPE).content.set;
        expect(card.title).toBe("The export breaks on big rooms");
        expect(card.type).toBe("task");
        expect(card.desc).toContain("It stops after 500 rows.");
        expect(card.desc).not.toContain("<@ada:x>");
        expect(card.desc).toContain("From @grace:x: https://matrix.to/#/!room:x/$msg");
    });

    it("the message action shows a toast with the reason when the send fails", async () => {
        const { calls } = fakeZam({ failSend: true });
        await calls.action.onSelect({ roomId: ROOM, eventId: "$msg", msgtype: "m.text" });
        expect(calls.toasts).toEqual([MESSAGES.en["failed.send"]]);
    });

    it("the message action does nothing for a message that is not loaded", async () => {
        const { calls } = fakeZam();
        await calls.action.onSelect({ roomId: ROOM, eventId: "$unknown", msgtype: "m.text" });
        expect(calls.sent.length).toBe(0);
        expect(calls.toasts).toEqual([MESSAGES.en["failed.send"]]);
    });
});
