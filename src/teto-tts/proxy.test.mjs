import { test } from "vitest";
import assert from "node:assert/strict";
import net from "node:net";
import { pxConnect, pxRoutes } from "./proxy.js";

// zam.network.connectTcp over Node; `seen` gets every endpoint asked for.
const tcp = (seen) => (host, port) => new Promise((res, rej) => {
  seen.push(`${host}:${port}`);
  const s = net.connect({ host, port });
  s.once("error", rej);
  s.once("connect", () => res({
    write: async (x) => void s.write(x),
    close: () => s.destroy(),
    onData: (cb) => s.on("data", (d) => cb(new Uint8Array(d))),
    onClose: (cb) => s.on("close", () => cb(null)),
  }));
});
// A proxy that answers each message with the next reply, then echoes.
async function proxy(replies, run) {
  const got = [], server = net.createServer((s) => {
    let i = 0;
    s.on("error", () => {});
    s.on("data", (d) => { if (i < replies.length) { got.push(d); s.write(replies[i++]); } else s.write(d); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try { await run(server.address().port, got); } finally { server.close(); }
}
const read = (s, n) => new Promise((res) => { let t = ""; s.onData((d) => { t += Buffer.from(d).toString("latin1"); if (t.length >= n) res(t); }); });

test("routes stop at a proxy that cannot be used, never skipping to DIRECT", () => {
  assert.deepEqual(pxRoutes("DIRECT"), [{ kind: "direct" }]);
  assert.deepEqual(pxRoutes("PROXY a.b:80; SOCKS5 [::1]:9050;DIRECT"), [
    { kind: "http", host: "a.b", port: 80 }, { kind: "socks5", host: "::1", port: 9050 }, { kind: "direct" }]);
  assert.deepEqual(pxRoutes("HTTPS a:443; DIRECT"), []);
  assert.deepEqual(pxRoutes("constructor a:1; DIRECT"), []);
  assert.deepEqual(pxRoutes(null), []);
});

const KINDS = {
  PROXY: [["HTTP/1.1 200 OK\r\n\r\nhi"], /^CONNECT example\.test:443 HTTP/],
  SOCKS5: [[Buffer.from([5, 0]), Buffer.from([5, 0, 0, 1, 1, 2, 3, 4, 0, 80, 104, 105])], /example\.test/],
  SOCKS: [[Buffer.from([0, 90, 0, 0, 0, 0, 0, 0, 104, 105])], /example\.test/],
};
for (const [word, [replies, asked]] of Object.entries(KINDS))
  test(`${word} tunnels, keeps early bytes and connects only to the proxy`, () => proxy(replies, async (port, got) => {
    const seen = [], s = await pxConnect(tcp(seen), pxRoutes(`${word} 127.0.0.1:${port}; DIRECT`))("example.test", 443);
    const all = read(s, 6);
    await s.write(new TextEncoder().encode("echo"));
    assert.equal(await all, "hiecho");
    assert.match(got.at(-1).toString("latin1"), asked);
    assert.deepEqual(seen, [`127.0.0.1:${port}`]);
    s.close();
  }));

test("a proxy that wants a password is not gone around", () => proxy(["HTTP/1.1 407 Auth\r\n\r\n"], async (port) => {
  const seen = [];
  await assert.rejects(pxConnect(tcp(seen), pxRoutes(`PROXY 127.0.0.1:${port}; DIRECT`))("example.test", 443), (e) => e.final && /407/.test(e.message));
  assert.equal(seen.length, 1);
}));
