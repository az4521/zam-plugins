// The Worker in front of the matches: it checks the password and the per-address limits, creates
// matches, passes WebSocket connections to their match server, and serves match links.
// Every other file of the game comes straight from static assets, without running this code.
import { randomHex, SIDE_DRAGON, SIDE_DWARVES } from "../rules.js";
import { cleanName, CODE } from "./match.js";

export { MatchServer } from "./match-server.js";

const CODE_LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";
const SOCKET_PATH = /^\/api\/matches\/([^/]+)\/socket$/;
const LINK_PATH = /^\/m\/[^/]+\/?$/;

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === "/api/matches" && request.method === "POST")
            return createMatch(request, env);
        const socket = url.pathname.match(SOCKET_PATH);
        if (socket) return connect(request, env, socket[1]);
        if (LINK_PATH.test(url.pathname)) return matchPage(url, env);
        return env.ASSETS.fetch(request);
    },
};

/** POST /api/matches { side, name, password } → { code, token } */
async function createMatch(request, env) {
    if (!(await allowed(env.CREATE_LIMIT, request)))
        return answer(429, { error: "Too many tries. Wait a minute." });
    let body;
    try {
        body = await request.json();
    } catch (_) {
        return answer(400, { error: "Bad request." });
    }
    const password = env.CREATE_PASSWORD;
    if (!password)
        return answer(403, { error: "Online play is switched off for now." });
    if (password !== "off" && !(await samePassword(body.password, password)))
        return answer(401, { error: "Wrong password." });
    const side = body.side === SIDE_DWARVES ? SIDE_DWARVES : SIDE_DRAGON;
    const name = cleanName(body.name);
    if (!name) return answer(400, { error: "Type a name first." });

    const code = newCode();
    const token = randomHex(16);
    await env.MATCHES.get(env.MATCHES.idFromName(code)).create({
        code,
        side,
        name,
        token,
    });
    return answer(200, { code, token });
}

/** GET /api/matches/<code>/socket: the WebSocket to one match. */
async function connect(request, env, code) {
    if (request.headers.get("Upgrade") !== "websocket")
        return answer(426, { error: "Expected a WebSocket." });
    if (!(await allowed(env.CONNECT_LIMIT, request)))
        return answer(429, { error: "Too many connections. Wait a minute." });
    if (!CODE.test(code)) return answer(404, { error: "No such match." });
    return env.MATCHES.get(env.MATCHES.idFromName(code)).fetch(request);
}

/**
 * The game's page for a match link, with the link preview's addresses made absolute, as
 * Discord and WhatsApp need them. Loading the page takes no seat.
 */
async function matchPage(url, env) {
    const page = await env.ASSETS.fetch(new URL("/", url));
    const absolute = (attr) => ({
        element(el) {
            const value = el.getAttribute(attr);
            if (value) el.setAttribute(attr, new URL(value, url.origin).href);
        },
    });
    return new HTMLRewriter()
        .on('meta[property="og:image"]', absolute("content"))
        .on('meta[property="og:url"]', {
            element(el) {
                el.setAttribute("content", url.href);
            },
        })
        .transform(page);
}

function newCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join(
        "",
    );
}

/** Whether the address behind `request` is within `limiter`'s limit. Counted per Cloudflare location. */
async function allowed(limiter, request) {
    const key = request.headers.get("CF-Connecting-IP") || "local";
    const { success } = await limiter.limit({ key });
    return success;
}

/** Compares the typed password with the secret in constant time, through their SHA-256 hashes. */
async function samePassword(typed, secret) {
    if (typeof typed !== "string") return false;
    const hash = async (text) =>
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const [a, b] = await Promise.all([hash(typed), hash(secret)]);
    return crypto.subtle.timingSafeEqual(a, b);
}

function answer(status, body) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
    });
}
