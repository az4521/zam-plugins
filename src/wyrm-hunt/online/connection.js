// The browser's WebSocket connection to one match. It says hello with the seat token, keeps the
// connection alive with small pings that Cloudflare answers without waking the match, and
// reconnects after a drop, waiting a little longer after each failed try.
//
// A connection can also die without anyone closing it, for example when a phone changes networks:
// what is sent then goes nowhere. The server answers every message, so when it stays silent, the
// connection counts as dead and a new one opens.
import { PROTOCOL } from "./match.js";

const PING_EVERY_MS = 25_000;
const RETRY_MS = [500, 1000, 2000, 4000, 8000];
const ANSWER_WITHIN_MS = 6000;

/**
 * A connection to match `code`. `onMessage(msg)` gets every message from the server, and
 * `onStatus(status)` each change of "connecting", "open" or "reconnecting".
 * `token()` gives the seat token to say hello with at each (re)connection.
 */
export function connect(code, { token, onMessage, onStatus }) {
    let ws = null;
    let tries = 0;
    let pingTimer = 0;
    let retryTimer = 0;
    let answerTimer = 0;
    let closed = false;

    /** Opens a new connection unless the server says something soon. */
    function expectAnswer() {
        answerTimer ||= setTimeout(reopen, ANSWER_WITHIN_MS);
    }
    function heard() {
        clearTimeout(answerTimer);
        answerTimer = 0;
    }
    function send(text) {
        ws.send(text);
        expectAnswer();
    }
    /** Leaves a dead connection behind and opens another. */
    function reopen() {
        heard();
        clearInterval(pingTimer);
        ws.onopen = ws.onmessage = ws.onclose = null;
        ws.close();
        onStatus("reconnecting");
        open();
    }

    function open() {
        clearTimeout(retryTimer);
        // it may never come about either
        expectAnswer();
        const url = new URL(`/api/matches/${code}/socket`, location.href);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(url);
        ws.onopen = () => {
            tries = 0;
            send(JSON.stringify({ t: "hello", v: PROTOCOL, token: token() }));
            onStatus("open");
            pingTimer = setInterval(
                () => ws.readyState === WebSocket.OPEN && send("ping"),
                PING_EVERY_MS,
            );
        };
        ws.onmessage = (ev) => {
            heard();
            if (ev.data === "pong") return;
            let msg;
            try {
                msg = JSON.parse(ev.data);
            } catch (_) {
                return;
            }
            if (msg.t === "gone" || msg.t === "reload") closed = true;
            onMessage(msg);
        };
        ws.onclose = () => {
            heard();
            clearInterval(pingTimer);
            if (closed) return;
            onStatus("reconnecting");
            retryTimer = setTimeout(
                open,
                RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)],
            );
        };
    }

    // a page coming back from the background or the network returning: try at once, and ask an
    // open connection whether it still lives
    const retryNow = () => {
        if (closed || document.hidden) return;
        if (ws.readyState === WebSocket.OPEN) return send("ping");
        if (ws.readyState === WebSocket.CONNECTING) return;
        tries = 0;
        open();
    };
    document.addEventListener("visibilitychange", retryNow);
    window.addEventListener("online", retryNow);

    onStatus("connecting");
    open();
    return {
        /** Sends a message; returns false when the connection is not open. */
        send(msg) {
            if (ws.readyState !== WebSocket.OPEN) return false;
            send(JSON.stringify(msg));
            return true;
        },
        close() {
            closed = true;
            heard();
            clearTimeout(retryTimer);
            clearInterval(pingTimer);
            document.removeEventListener("visibilitychange", retryNow);
            window.removeEventListener("online", retryNow);
            ws.close();
        },
    };
}
