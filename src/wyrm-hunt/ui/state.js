// Shared state of the Wyrm Hunt widget: protocol constants, the games and events seen so far, and the few bindings other modules reassign (`ui`). What belongs to the open game is in its record (open-game.js).
import { ZamWidget } from "../widget-api.js";

export const EVENT_TYPE = "moe.crafty.wyrmhunt";
export const CAP_SEND = "org.matrix.msc2762.send.event:" + EVENT_TYPE;
export const CAP_IMAGE = "org.matrix.msc2762.send.event:m.room.message#m.image";
// moves sent from device to device (see direct.js)
export const DIRECT_TYPE = "moe.crafty.wyrmhunt.move";
export const CAP_DIRECT_SEND = "org.matrix.msc3819.send.to_device:" + DIRECT_TYPE;
export const CAP_READ_IMAGES =
    "org.matrix.msc2762.receive.event:m.room.message#m.image";
export const CAP_TEXT = "org.matrix.msc2762.send.event:m.room.message#m.text";
export const CAP_UPLOAD = "org.matrix.msc4039.upload_file";
export const CAP_REDACT = "org.matrix.msc2762.send.event:m.room.redaction";
export const CAP_MEMBERS = "org.matrix.msc2762.receive.state_event:m.room.member";
export const CAP_DOWNLOAD = "org.matrix.msc4039.download_file";
export const CAP_CREATE = "org.matrix.msc2762.receive.state_event:m.room.create";
export const CARD_EVENT = "moe.crafty.invite_card";
export const CARD_REL = "moe.crafty.invite_card";
export const CAP_CARD_SEND = "org.matrix.msc2762.send.event:" + CARD_EVENT;
export const CAP_CARD_READ = "org.matrix.msc2762.receive.event:" + CARD_EVENT;
export const CAP_FETCH = "org.matrix.msc4039.download_file";
export const LAUNCH_KEY = "moe.crafty.widget_launch";
export const WIDGET_BUNDLE_ID = "com.zam.wyrm-hunt";
export const HEX32 = /^[0-9a-f]{32}$/;
export const HEX64 = /^[0-9a-f]{64}$/;
export const SIDE_NAME = ["Dragon", "Dwarves"];
export const DWARF_COLOUR = ["#3f8f5a", "#c9a227", "#3d6fb0"];
export const DWARF_LETTER = ["A", "W", "N"];
export const DWARF_SEAL = ["archer", "warden", "netter"]; // their wax seals in style/base.css
export const FX_SOUND = {
    dragon: "whoosh",
    dwarves: "whoosh",
    fire: "fire",
    net: "net",
    hit: "strike",
    wound: "strike",
    dead: "strike",
    block: "select",
    fury: "notify",
};

export const displayNames = new Map();
export const avatarMxc = new Map();
export const avatarImg = new Map();
// outside Zam (the HTML file opened on its own) there is no user id: practice games still
// need one for the player's seat
export const me = ZamWidget.userId || "@you:local";
// inside Zam, where there is a room to play in
export const HOSTED = window.parent !== window && !!ZamWidget.userId;

// gid -> { gid, creator, players: [dragon user|null, dwarves user|null], seedHash, sealed,
//          creatorSeed, joins (every join seen, oldest first), join (the seated one), acceptedJoin
//          (the id the start names), joinSeed, invited (the opponent was named), state (rules state or null), n, last, cancelled, log,
//          buffer (move number -> events claiming it), resigns, dealTs, resignedBy, rematchOf, merged, ts,
//          early (moves shown before the room has them, see early.js), outbox (the player's moves still
//          to be sent, see outbox.js), unsent (those of an earlier visit, see unsent.js; null until
//          read), errands (the player's other messages about the game, see room-errand.js), direct
//          (move number -> act that arrived from the other player's device), wasCorrected (the room had another move than an early one), takeBackNews (takes back the line
//          about the player's last move that could not be sent, see outbox.js) }
export const games = new Map();
export const seenEvents = new Set();
export const gameEvents = new Map();
export const newEventGame = new Map();
export const deleted = new Set();
export const mySeeds = new Map(); // gid -> my seed, for games I created

/**
 * Bindings that more than one module reassigns. Imported bindings are read-only,
 * so they are properties of this object instead.
 */
export const ui = {
    // The board (board3d.js, or board2d.js without WebGL) is ready once its models or pictures are loaded; until then draw() does nothing.
    board3d: null,
    // The lobby and the game screen elements: where the loading bar and the leaderboard go.
    lobbyEl: null,
    gameEl: null,
    // Online matches, in the online build only (see online/install.js): sending moves and
    // resigning, and the screens the interface shows for them. null in every other build.
    online: null,
};
