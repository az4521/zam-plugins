// The invite card posted into the room when a game is created.
import { ZamWidget } from "../widget-api.js";
import { storeGet, storeSet } from "./dom.js";
import { hostRequest } from "./host.js";
import { nameOf, userPill } from "./members.js";
import { cardKey } from "./redact.js";
import {
    CAP_CARD_READ,
    CAP_CARD_SEND,
    CAP_CREATE,
    CAP_FETCH,
    CAP_IMAGE,
    CAP_READ_IMAGES,
    CAP_TEXT,
    CAP_UPLOAD,
    CARD_EVENT,
    CARD_REL,
    LAUNCH_KEY,
    me,
    ui,
    WIDGET_BUNDLE_ID,
} from "./state.js";

const CARD_W = 800;
const CARD_H = 420;

/** Loads a data URL as an image, or resolves null without one. */
function loadImage(url) {
    if (!url) return Promise.resolve(null);
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

/** Where the line between the two sides meets the card's upper and lower edge. */
const SPLIT = { top: 416, bottom: 386 };

/**
 * One side of the card: its picture `img`, `scale` times its size with its upper left corner at (x, y), cut off at
 * the line between the sides, and light of `colour` that falls on its figures from (lightX, lightY).
 */
function drawSide(c, img, { edge, x, y, scale, colour, lightX, lightY }) {
    c.save();
    c.beginPath();
    c.moveTo(edge, 0);
    c.lineTo(SPLIT.top, 0);
    c.lineTo(SPLIT.bottom, CARD_H);
    c.lineTo(edge, CARD_H);
    c.clip();
    if (img) c.drawImage(img, x, y, img.width * scale, img.height * scale);

    // brightens what the picture shows and leaves the dark dark, so the figures stand out in a small preview
    const light = c.createRadialGradient(lightX, lightY, 20, lightX, lightY, 330);
    light.addColorStop(0, colour);
    light.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.globalCompositeOperation = "color-dodge";
    c.fillStyle = light;
    c.fillRect(0, 0, CARD_W, CARD_H);
    c.restore();
}

/** Embers that drift up from the dragon's side. */
function drawEmbers(c) {
    for (let i = 0; i < 46; i++) {
        const x = (i * 97) % 430;
        const y = CARD_H - ((i * 151) % 400);
        const r = 0.7 + ((i * 7) % 3) * 0.5;
        c.fillStyle = `rgba(255, ${140 + ((i * 13) % 80)}, 60, ${0.3 + ((i * 17) % 50) / 100})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
    }
}

/** The title at the foot of the card, on the dark that the ground fades into. */
function drawTitle(c) {
    const dark = c.createLinearGradient(0, 225, 0, CARD_H);
    dark.addColorStop(0, "rgba(14, 10, 8, 0)");
    dark.addColorStop(0.42, "rgba(14, 10, 8, 0.86)");
    dark.addColorStop(1, "rgba(14, 10, 8, 0.97)");
    c.fillStyle = dark;
    c.fillRect(0, 225, CARD_W, CARD_H - 225);

    c.textAlign = "center";
    c.shadowColor = "rgba(0, 0, 0, 0.9)";
    c.shadowBlur = 12;
    c.shadowOffsetY = 3;
    const gold = c.createLinearGradient(0, 310, 0, 370);
    gold.addColorStop(0, "#fff1c4");
    gold.addColorStop(1, "#e2b452");
    c.fillStyle = gold;
    c.font = '400 78px "Almendra SC", Georgia, serif';
    c.fillText("Wyrm Hunt", CARD_W / 2, 364);
    c.fillStyle = "#e9dcc0";
    c.font = '400 23px "Almendra", Georgia, serif';
    c.fillText("One dragon against three dwarves: a card game for two", CARD_W / 2, 399);
    c.shadowColor = "transparent";
}

/**
 * The card as a PNG, `scale` times its size of CARD_W by CARD_H, from the board's own rendered pictures: the dragon on
 * the left, the three dwarves on the right, the title below. A card already posted in this room is reused when its
 * bytes match; otherwise one is uploaded and pointed at, as Four in a Row does.
 */
async function drawInviteCard(scale = 1) {
    const cv = document.createElement("canvas");
    cv.width = CARD_W * scale;
    cv.height = CARD_H * scale;
    const c = cv.getContext("2d");
    c.scale(scale, scale);
    c.imageSmoothingQuality = "high";
    const art = (kind) => (ui.board3d && ui.board3d.cardArt ? ui.board3d.cardArt(kind) : null);
    const [dragon, dwarves] = await Promise.all([loadImage(art("side0")), loadImage(art("side1"))]);
    await Promise.all(['400 78px "Almendra SC"', '400 23px "Almendra"'].map((font) => document.fonts.load(font))).catch(() => {});

    c.fillStyle = "#120d0a";
    c.fillRect(0, 0, CARD_W, CARD_H);
    // the lobby may show the pictures at another size than the bake's 720 pixels
    const across = (img, width) => (img ? width / img.width : 1);
    // the dragon in the light of his own fire, the dwarves in cold daylight
    drawSide(c, dragon, { edge: 0, x: -14, y: -52, scale: across(dragon, 432), colour: "rgba(150, 105, 75, 0.5)", lightX: 200, lightY: 170 });
    drawSide(c, dwarves, { edge: CARD_W, x: 386, y: -49, scale: across(dwarves, 420), colour: "rgba(135, 150, 165, 0.5)", lightX: 600, lightY: 170 });

    // a gilt line between the sides
    const gilt = c.createLinearGradient(0, 0, 0, 300);
    gilt.addColorStop(0, "#e2b452");
    gilt.addColorStop(1, "rgba(226, 180, 82, 0)");
    c.strokeStyle = gilt;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(SPLIT.top, 0);
    c.lineTo(SPLIT.bottom, CARD_H);
    c.stroke();

    drawEmbers(c);
    drawTitle(c);
    return new Promise((resolve) => cv.toBlob(resolve, "image/png"));
}
// ?perf exposes the card drawing, to look at the card from the console
if (new URLSearchParams(location.search).has("perf")) window.wyrmInviteCard = drawInviteCard;

async function inviteFile() {
    const blob = await drawInviteCard();
    if (!blob) throw new Error("no image");
    return new File([await blob.arrayBuffer()], "wyrm-hunt.png", {
        type: "image/png",
    });
}
let createId = null;
async function roomCreateId() {
    if (createId || !ZamWidget.hasCapability(CAP_CREATE)) return createId;
    try {
        const r = await hostRequest("org.matrix.msc2876.read_events", {
            type: "m.room.create",
            state_key: "",
        });
        const ev =
            r && Array.isArray(r.events)
                ? r.events.find((e) => e && e.type === "m.room.create")
                : null;
        if (ev && typeof ev.event_id === "string") createId = ev.event_id;
    } catch (_) {}
    return createId;
}
async function pointToCard(url, size) {
    if (!ZamWidget.hasCapability(CAP_CARD_SEND)) return;
    const root = await roomCreateId();
    if (!root) return;
    try {
        await ZamWidget.sendEvent(CARD_EVENT, {
            bundle: WIDGET_BUNDLE_ID,
            url,
            size,
            "m.relates_to": { rel_type: CARD_REL, event_id: root },
        });
    } catch (_) {}
}
async function* cardCandidates() {
    const root = ZamWidget.hasCapability(CAP_CARD_READ)
        ? await roomCreateId()
        : null;
    if (root) {
        let from;
        for (let page = 0; page < 4; page++) {
            let r;
            try {
                const q = {
                    event_id: root,
                    rel_type: CARD_REL,
                    event_type: CARD_EVENT,
                    limit: 50,
                    direction: "b",
                };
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
        yield {
            url: c.url,
            size: c.info && c.info.size,
            bundle: launch && launch.bundle,
        };
    }
}
async function postedCard(file) {
    if (!ZamWidget.hasCapability(CAP_FETCH)) return null;
    const mine = new Uint8Array(await file.arrayBuffer());
    const tried = new Set();
    for await (const k of cardCandidates()) {
        if (k.bundle !== WIDGET_BUNDLE_ID || k.size !== file.size) continue;
        if (
            typeof k.url !== "string" ||
            !k.url.startsWith("mxc://") ||
            tried.has(k.url)
        )
            continue;
        if (tried.size >= 3) break;
        tried.add(k.url);
        try {
            const r = await hostRequest(CAP_FETCH, { content_uri: k.url });
            const f = r && r.file;
            if (!f) continue;
            const got = new Uint8Array(
                await (f instanceof Blob ? f : new Blob([f])).arrayBuffer(),
            );
            if (
                got.length === mine.length &&
                got.every((v, i) => v === mine[i])
            )
                return k.url;
        } catch (_) {}
    }
    return null;
}
async function inviteCardUrl(file) {
    const key = "wyrmhunt.card." + file.size;
    const kept = storeGet(key);
    if (kept && kept.startsWith("mxc://")) return kept;
    let url = await postedCard(file);
    if (!url) {
        const up = await hostRequest(CAP_UPLOAD, { file });
        if (!up || typeof up.content_uri !== "string")
            throw new Error("upload");
        url = up.content_uri;
        await pointToCard(url, file.size);
    }
    storeSet(key, url);
    return url;
}
function rememberCard(gid, r) {
    if (r && typeof r.event_id === "string") storeSet(cardKey(gid), r.event_id);
}
export async function postInvite(gid, opponent, side) {
    const who = nameOf(me);
    const role = side === 1 ? "the dwarves" : "the dragon";
    const body = opponent
        ? who +
          " wants a rematch at Wyrm Hunt. Open the Wyrm Hunt widget to play."
        : who +
          " started a game of Wyrm Hunt as " +
          role +
          ". Open the Wyrm Hunt widget to join.";
    const html = opponent
        ? userPill(me) +
          " wants a rematch with " +
          userPill(opponent) +
          " at Wyrm Hunt. Open the Wyrm Hunt widget to play."
        : userPill(me) +
          " started a game of Wyrm Hunt as " +
          role +
          ". Open the Wyrm Hunt widget to join.";
    const launch = {
        v: 1,
        widget_id: ZamWidget.widgetId,
        bundle: WIDGET_BUNDLE_ID,
        data: { game: gid },
    };
    if (
        ZamWidget.hasCapability(CAP_UPLOAD) &&
        ZamWidget.hasCapability(CAP_IMAGE)
    ) {
        try {
            const file = await inviteFile();
            const url = await inviteCardUrl(file);
            const content = {
                msgtype: "m.image",
                body,
                format: "org.matrix.custom.html",
                formatted_body: html,
                filename: "wyrm-hunt.png",
                url,
                info: {
                    mimetype: "image/png",
                    w: CARD_W,
                    h: CARD_H,
                    size: file.size,
                },
            };
            content[LAUNCH_KEY] = launch;
            content["m.mentions"] = opponent ? { user_ids: [opponent] } : {};
            rememberCard(
                gid,
                await ZamWidget.sendEvent("m.room.message", content),
            );
            return;
        } catch (e) {
            /* fall back to text */
        }
    }
    if (ZamWidget.hasCapability(CAP_TEXT)) {
        const content = {
            msgtype: "m.text",
            body,
            format: "org.matrix.custom.html",
            formatted_body: html,
        };
        content[LAUNCH_KEY] = launch;
        content["m.mentions"] = opponent ? { user_ids: [opponent] } : {};
        rememberCard(gid, await ZamWidget.sendEvent("m.room.message", content));
    }
}
