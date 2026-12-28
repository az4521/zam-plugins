import { tetoText } from "./strings.js";
// Zam's raw sockets go around the proxy the person has set, so this asks Zam
// how it would reach a site and goes the same way: straight there, or through
// an HTTP (CONNECT) or SOCKS proxy. A way it cannot follow is never replaced by
// a direct one, which would show the site an address the person meant to hide.
const PX_KINDS = { DIRECT: "direct", PROXY: "http", HTTP: "http", SOCKS: "socks4", SOCKS4: "socks4", SOCKS5: "socks5" };
const PX_WAIT = 20000;

// "PROXY a:80; DIRECT" -> the ways in order, up to the first unknown one.
export function pxRoutes(list) {
  const out = [];
  for (const part of String(list ?? "").split(";").map((s) => s.trim()).filter(Boolean)) {
    const [word, at = ""] = part.split(/\s+/), kind = Object.hasOwn(PX_KINDS, word.toUpperCase()) ? PX_KINDS[word.toUpperCase()] : null;
    if (kind === "direct") { out.push({ kind }); continue; }
    const m = /^(\[[0-9a-f:.]+\]|[^:]+):(\d+)$/i.exec(at);
    if (!kind || !m) break;
    out.push({ kind, host: m[1].replace(/^\[|\]$/g, ""), port: Number(m[2]) });
  }
  return out;
}

// Speaks to the proxy, then hands on a socket that looks like a direct one.
async function pxTunnel(socket, kind, host, port) {
  let held = new Uint8Array(0), sink = null, ended = false, reason = null, onEnd = null, wake = null, late = false;
  const join = (a, b) => { const x = new Uint8Array(a.length + b.length); x.set(a); x.set(b, a.length); return x; };
  const stir = () => { const w = wake; wake = null; w?.(); };
  socket.onData((d) => { if (sink) sink(d); else { held = join(held, d); stir(); } });
  socket.onClose((e) => { ended = true; reason = e; onEnd?.(e); stir(); });
  const timer = setTimeout(() => { late = true; stir(); }, PX_WAIT);
  const more = async (enough) => {
    while (!enough()) {
      if (late) throw new Error(tetoText("tlStopped"));
      if (ended) throw new Error(reason || tetoText("tlClosed"));
      await new Promise((res) => { wake = res; });
    }
  };
  const take = async (n) => { await more(() => held.length >= n); const x = held.slice(0, n); held = held.slice(n); return x; };
  // `final`: asking again would get the same answer.
  const refused = (code) => Object.assign(new Error(tetoText("proxyRefused", { code })), { final: true });
  const name = new TextEncoder().encode(host), to = [port >> 8, port & 255];
  try {
    if (kind === "http") {
      await socket.write(new TextEncoder().encode(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n\r\n`));
      let end = -1;
      await more(() => {
        end = new TextDecoder("latin1").decode(held).indexOf("\r\n\r\n");
        if (end < 0 && held.length > 65536) throw new Error(tetoText("tlLong"));
        return end >= 0;
      });
      const status = /^HTTP\/1\.\d (\d{3})/.exec(new TextDecoder("latin1").decode(await take(end + 4)))?.[1];
      if (status?.[0] !== "2") throw refused(status ?? "?");
    } else if (kind === "socks5") {
      await socket.write(new Uint8Array([5, 1, 0])); // no password
      const [v, how] = await take(2);
      if (v !== 5 || how !== 0) throw refused(how);
      // The name goes along unresolved: the proxy looks it up.
      await socket.write(new Uint8Array([5, 1, 0, 3, name.length, ...name, ...to]));
      const [, code, , type] = await take(4);
      if (code !== 0) throw refused(code);
      await take((type === 1 ? 4 : type === 4 ? 16 : (await take(1))[0]) + 2);
    } else {
      // SOCKS 4a: the address 0.0.0.1 says that a name follows.
      await socket.write(new Uint8Array([4, 1, ...to, 0, 0, 0, 1, 0, ...name, 0]));
      const code = (await take(8))[1];
      if (code !== 90) throw refused(code);
    }
  } catch (e) {
    socket.close();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return {
    write: (x) => socket.write(x),
    close: () => socket.close(),
    onData(cb) { sink = cb; if (held.length) { const x = held; held = new Uint8Array(0); cb(x); } },
    onClose(cb) { onEnd = cb; if (ended) cb(reason); },
  };
}

// connect(host, port) over the first of `routes` that can be reached.
export function pxConnect(tcp, routes) {
  return async (host, port) => {
    let failed = null;
    for (const r of routes) {
      let socket;
      try { socket = await (r.kind === "direct" ? tcp(host, port) : tcp(r.host, r.port)); } catch (e) { failed = e; continue; }
      return r.kind === "direct" ? socket : pxTunnel(socket, r.kind, host, port);
    }
    throw failed ?? new Error(tetoText("tlClosed"));
  };
}
