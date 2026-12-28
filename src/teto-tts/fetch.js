// Teto's voicebanks may not be handed out with a plugin, so each device gets
// them from her official site at first use, squeezes the recordings to Opus and
// keeps the result. Where the plugin cannot reach the site itself (a browser
// may not read another site's files) the person downloads the zip and picks it.
import { TF_FILES } from "./official.js";
import { pxConnect, pxRoutes } from "./proxy.js";
import { tlConnect, tlRange } from "./tls.js";
import { tetoText } from "./strings.js";
const TF_HOST = "kasaneteto.jp";
const TF_PATH = "/assets/download/utau/";
const TF_PIECE = 4 << 20;
const TF_NAMES = { en: "voiceEn", ja: "voiceJa", "ja-std": "voiceJaStd", colors: "voiceColors" }; // message keys
const TF_IDS = { colors: "song-colors" }; // where kept, if not by its own name
class TfCancelled extends Error {}

// --- Reading a zip in parts -------------------------------------------------

// The official file over the network. Pieces are fetched a little ahead by
// three connections, checked, and forgotten once read past.
function tfRemote(connect, info, state) {
  const pieces = new Map(), waiting = [];
  let lines = 0;
  const line = async () => {
    let l = null;
    try {
      while (waiting.length && !state.over) {
        const { k, res, rej } = waiting.shift();
        for (let turn = 1; ; turn++) {
          try {
            l ??= state.hold(await tlConnect(connect, TF_HOST));
            const from = k * TF_PIECE, to = Math.min(info.size, from + TF_PIECE);
            const x = await tlRange(l, TF_HOST, TF_PATH + info.file, from, to, state.got);
            const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", x));
            if (btoa(String.fromCharCode(...sum)) !== info.hashes[k]) throw new Error(tetoText("officialMismatch"));
            res(x);
            break;
          } catch (e) {
            l?.close();
            l = null;
            if (state.over || e.final || turn >= 4) { rej(e); break; }
            await new Promise((r) => setTimeout(r, 600 * turn * turn));
          }
        }
      }
    } finally {
      l?.close();
      lines--;
    }
  };
  const get = (k) => {
    if (!pieces.has(k)) {
      const p = new Promise((res, rej) => waiting.push({ k, res, rej }));
      p.catch(() => pieces.delete(k));
      pieces.set(k, p);
      if (lines < 3) { lines++; line(); }
    }
    return pieces.get(k);
  };
  return {
    size: info.size,
    async read(from, to) {
      const out = new Uint8Array(to - from);
      const a = Math.floor(from / TF_PIECE), b = Math.floor((to - 1) / TF_PIECE);
      for (let k = a; k <= b; k++) get(k);
      for (let k = a; k <= b; k++) {
        const x = await get(k), at = k * TF_PIECE;
        out.set(x.subarray(Math.max(0, from - at), Math.min(x.length, to - at)), Math.max(0, at - from));
      }
      return out;
    },
    // Everything before this byte was read; `next` is wanted soon.
    past(at, next) {
      for (const k of pieces.keys()) if ((k + 1) * TF_PIECE <= at) pieces.delete(k);
      for (const n of next) get(n);
    },
  };
}
const tfLocal = (blob) => ({
  size: blob.size,
  read: async (from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer()),
  past() {},
});

function tfText(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, ""); } catch { return new TextDecoder("shift_jis").decode(bytes); }
}

// The files of a zip: [{ path, at, packed, size, method }].
export async function tfList(source) {
  const bad = () => new Error(tetoText("notZip"));
  const from = Math.max(0, source.size - 65557);
  if (source.size < 22) throw bad();
  const tail = await source.read(from, source.size);
  const v = new DataView(tail.buffer);
  let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  const count = v.getUint16(e + 10, true), size = v.getUint32(e + 12, true), start = v.getUint32(e + 16, true);
  if (start + size > source.size || size > 64 << 20) throw bad();
  const dir = await source.read(start, start + size), d = new DataView(dir.buffer), files = [];
  for (let i = 0, at = 0; i < count; i++) {
    if (at + 46 > dir.length || d.getUint32(at, true) !== 0x02014b50) throw bad();
    const n = d.getUint16(at + 28, true), raw = dir.subarray(at + 46, at + 46 + n);
    const path = (d.getUint16(at + 8, true) & 0x800 ? new TextDecoder().decode(raw) : tfText(raw)).replace(/\\/g, "/");
    if (!path.endsWith("/") && !path.startsWith("__MACOSX/"))
      files.push({ path, method: d.getUint16(at + 10, true), packed: d.getUint32(at + 20, true), size: d.getUint32(at + 24, true), at: d.getUint32(at + 42, true) });
    at += 46 + n + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
  }
  return files;
}
async function tfRead(source, f) {
  if (f.size > 64 << 20 || f.packed > 64 << 20) throw new Error(tetoText("partLarge"));
  // The name and the extra field sit before the data, a little over it is read.
  const x = await source.read(f.at, Math.min(source.size, f.at + 30 + 2048 + f.packed));
  const v = new DataView(x.buffer);
  if (v.getUint32(0, true) !== 0x04034b50) throw new Error(tetoText("zipDamaged"));
  const at = 30 + v.getUint16(26, true) + v.getUint16(28, true);
  const data = x.slice(at, at + f.packed);
  if (f.method === 0) return data;
  if (f.method !== 8) throw new Error(tetoText("zipPacked"));
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
}

// --- Squeezing a recording --------------------------------------------------

let tfCrcs = null;
export function tfOgg(packets, head, samples) {
  tfCrcs ??= Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0; });
  const skip = head[10] + head[11] * 256, pages = [];
  const page = (list, granule, flags) => {
    const laces = list.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
    const out = new Uint8Array(27 + laces.length + list.reduce((n, p) => n + p.length, 0)), v = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
    v.setUint32(6, granule, true);
    v.setUint32(14, 1, true);
    v.setUint32(18, pages.length, true);
    out[26] = laces.length;
    out.set(laces, 27);
    let at = 27 + laces.length;
    for (const p of list) { out.set(p, at); at += p.length; }
    let crc = 0;
    for (const b of out) crc = ((crc << 8) ^ tfCrcs[((crc >>> 24) ^ b) & 255]) >>> 0;
    v.setUint32(22, crc, true);
    pages.push(out);
  };
  page([head], 0, 2);
  const tags = new Uint8Array(24);
  tags.set(new TextEncoder().encode("OpusTags"));
  tags[8] = 8;
  tags.set(new TextEncoder().encode("teto-tts"), 12);
  page([tags], 0, 0);
  for (let i = 0; i < packets.length; i += 50) {
    const last = i + 50 >= packets.length;
    page(packets.slice(i, i + 50), last ? skip + samples : (i + 50) * 960, last ? 4 : 0);
  }
  return new Blob(pages).arrayBuffer().then((b) => new Uint8Array(b));
}

const TF_VOICE = { codec: "opus", sampleRate: 48000, numberOfChannels: 1, bitrate: 32000 };
async function tfCanSqueeze() {
  try { return (await AudioEncoder.isConfigSupported(TF_VOICE)).supported === true; } catch { return false; }
}
async function tfSqueeze(bytes) {
  const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.slice().buffer);
  const n = audio.length;
  // One silent frame more: the codec is late by a few milliseconds.
  const x = new Float32Array((Math.ceil(n / 960) + 1) * 960);
  for (let c = 0; c < audio.numberOfChannels; c++) { const y = audio.getChannelData(c); for (let i = 0; i < n; i++) x[i] += y[i] / audio.numberOfChannels; }
  const packets = [];
  let head = null, failed = null;
  const enc = new AudioEncoder({
    output(chunk, meta) {
      if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; head = (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d)).slice(); }
      const p = new Uint8Array(chunk.byteLength);
      chunk.copyTo(p);
      packets.push(p);
    },
    error(e) { failed = e; },
  });
  enc.configure(TF_VOICE);
  const data = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: x.length, numberOfChannels: 1, timestamp: 0, data: x });
  enc.encode(data);
  data.close();
  await enc.flush();
  if (enc.state !== "closed") enc.close();
  if (failed) throw failed;
  // RFC 7845; 312 samples of delay is what libopus has.
  head ??= new Uint8Array([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 56, 1, 0x80, 0xbb, 0, 0, 0, 0, 0]);
  if (packets.length * 960 < n) throw new Error("The recording came out too short.");
  return tfOgg(packets, head, n);
}

// The voicebank in `source` as a small zip the loader can read.
async function tfBuild(source, state) {
  const files = await tfList(source), name = (p) => p.split("/").pop().toLowerCase(), dir = (p) => p.slice(0, p.lastIndexOf("/") + 1);
  const zip = new qH.default(), small = { compression: "DEFLATE" };
  // Already squeezed (made by this plugin or by hand): kept as it is.
  if (files.some((f) => /\.opus$/i.test(f.path)) && files.some((f) => name(f.path) === "oto.ini")) return source.read(0, source.size);
  const texts = files.filter((f) => /\.(ini|txt|map|yaml)$/i.test(f.path) && f.size < 8 << 20);
  const waves = new Map(files.filter((f) => /\.wav$/i.test(f.path)).map((f) => [f.path.toLowerCase(), f]));
  const taken = new Set(), wanted = new Map();
  if (!texts.some((f) => name(f.path) === "oto.ini") || !waves.size) throw new Error(tetoText("noUtau"));
  for (const f of texts) {
    if (state.over) throw state.over;
    const text = tfText(await tfRead(source, f));
    if (name(f.path) !== "oto.ini") { zip.file(f.path, text, small); continue; }
    // Recordings are looked up by bare name, so two of one name need a new one.
    const lines = [];
    for (const l of text.split(/\r?\n/)) {
      const cut = l.indexOf("="), file = l.slice(0, cut).trim(), wave = cut > 0 && waves.get((dir(f.path) + file).toLowerCase());
      if (!wave) continue;
      if (!wanted.has(wave)) {
        const base = file.split("/").pop().replace(/\.wav$/i, "");
        let as = base;
        for (let i = 2; taken.has(as.toLowerCase()); i++) as = `${base}~${i}`;
        taken.add(as.toLowerCase());
        wanted.set(wave, as);
      }
      const rest = l.slice(cut + 1);
      lines.push(`${wanted.get(wave)}.wav=${rest.startsWith(",") ? file.replace(/\.wav$/i, "") : ""}${rest}`);
    }
    zip.file(f.path, lines.join("\n"), small);
  }
  const list = [...wanted.keys()].sort((a, b) => a.at - b.at), squeeze = await tfCanSqueeze();
  const total = list.reduce((n, f) => n + f.packed, 0);
  // The pieces the recordings lie in, in order.
  const need = [...new Set(list.flatMap((f) => { const o = []; for (let k = Math.floor(f.at / TF_PIECE); k * TF_PIECE < Math.min(source.size, f.at + f.packed + 2078); k++) o.push(k); return o; }))];
  const busy = new Set();
  let next = 0, done = 0, count = 0;
  const work = async () => {
    while (next < list.length) {
      if (state.over) throw state.over;
      const f = list[next++];
      busy.add(f.at);
      const first = Math.min(...busy), k = Math.floor(first / TF_PIECE), i = need.findIndex((p) => p >= k);
      source.past(first, need.slice(i, i + 6));
      const bytes = await tfRead(source, f);
      busy.delete(f.at);
      let small = null;
      if (squeeze) {
        // One the codec will not take is kept as it is.
        try { small = await tfSqueeze(bytes); } catch (e) { if (state.over) throw state.over; console.warn("[teto-tts] not compressed:", f.path, e); }
      }
      const path = dir(f.path) + wanted.get(f);
      if (small) zip.file(`${path}.opus`, small); else zip.file(`${path}.wav`, bytes, { compression: "DEFLATE" });
      done += f.packed;
      state.at(done / total, ++count, list.length);
    }
  };
  try {
    await Promise.all(Array.from({ length: 4 }, work));
  } catch (e) {
    state.stop(e);
    throw e;
  }
  return zip.generateAsync({ type: "uint8array" });
}

// --- Asking and showing -----------------------------------------------------

// connect(host, port) if this device can read the site by itself, else null.
// Zam's sockets go around a proxy the person has set: on the desktop proxy.js
// goes through it, on a phone the browser does the download.
async function tfReach(api) {
  const tcp = (h, p) => api.network.connectTcp(h, p);
  try {
    if (!api.network.available()) return null;
    const desk = window.desktop?.proxy, phone = window.Capacitor?.Plugins?.Proxy;
    if (desk?.route) {
      const routes = pxRoutes(await desk.route(`https://${TF_HOST}/`));
      return routes.length ? pxConnect(tcp, routes) : null;
    }
    if (phone?.info && window.Capacitor.isNativePlatform?.()) return ["system", "direct"].includes((await phone.info()).mode) ? tcp : null;
    return tcp;
  } catch { return null; }
}

function tfCard(title) {
  const make = (tag, css, props = {}) => { const e = Object.assign(document.createElement(tag), props); e.style.cssText = css; return e; };
  const box = make("div", "position:fixed;left:50%;bottom:calc(88px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;width:min(360px,calc(100vw - 24px));box-sizing:border-box;padding:12px 14px;border-radius:10px;font-size:14px;line-height:1.4;box-shadow:0 6px 24px rgba(0,0,0,.4)");
  box.className = "bg-zam-backgroundSecondary text-zam-textPrimary";
  box.setAttribute("role", "status");
  const head = make("div", "font-weight:600", { textContent: title });
  const text = make("div", "margin-top:2px;overflow-wrap:anywhere", { className: "text-zam-textMuted" });
  const bar = make("progress", "width:100%;height:8px;margin-top:8px;display:block", { max: 1, value: 0 });
  const row = make("div", "display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;align-items:center");
  box.append(head, text, bar, row);
  document.body.append(box);
  const button = (label, onclick) => { const b = make("button", "font-weight:500;text-decoration:underline;background:none;border:0;padding:4px 0;cursor:pointer", { type: "button", textContent: label, onclick }); b.className = "text-zam-textPrimary"; return b; };
  return { box, text, bar, row, button, make, close: () => box.remove() };
}

const tfRunning = new Map(); // which -> promise of the bytes
const tfStops = new Set();
export function tfDispose() { for (const stop of [...tfStops]) stop(); }

// The squeezed voicebank `which` (a key of TF_FILES), from the official site or
// a picked file; `check(bytes)` throws if it is not the right one.
export function tfGet(api, which, check) {
  let run = tfRunning.get(which);
  if (!run) {
    run = tfAsk(api, which, check).finally(() => tfRunning.delete(which));
    tfRunning.set(which, run);
  }
  return run;
}
async function tfAsk(api, which, check) {
  const info = TF_FILES[which], mb = (n) => Math.round(n / 1e6);
  const card = tfCard(tetoText("cardTitle", { voice: tetoText(TF_NAMES[which]) }));
  let state = null, cancel = null;
  const cancelled = new Promise((_, rej) => { cancel = () => { const e = new TfCancelled(tetoText("cancelled")); state?.stop(e); rej(e); }; });
  cancelled.catch(() => {});
  tfStops.add(cancel);
  const run = async (source, network) => {
    const lines = new Set();
    let bytes = 0, part = 0;
    const show = () => {
      card.bar.value = part;
      card.text.textContent = part >= 1 ? tetoText("saving") : network ? tetoText("downloading", { host: TF_HOST, done: mb(Math.min(bytes, info.size)), total: mb(info.size) }) : tetoText("compressing", { percent: Math.floor(part * 100) });
    };
    state = {
      over: null,
      hold: (l) => { if (state.over) { l.close(); throw state.over; } lines.add(l); return l; },
      got: (n) => { bytes += n; show(); },
      at: (p) => { part = p; show(); },
      stop(e) { this.over ??= e; for (const l of lines) l.close(); },
    };
    const mine = state;
    card.bar.style.display = "";
    card.row.replaceChildren(card.button(tetoText("cancel"), cancel));
    show();
    try {
      const out = await tfBuild(source(mine), mine);
      await check?.(out);
      return out;
    } finally {
      mine.stop(new Error("Finished."));
    }
  };
  const pick = (why) => new Promise((res) => {
    card.bar.style.display = "none";
    card.text.textContent = tetoText("pickNote", { why, size: mb(info.size) });
    const link = card.make("a", "font-weight:500;text-decoration:underline;padding:4px 0", { href: `https://${TF_HOST}${TF_PATH}${info.file}`, target: "_blank", rel: "noopener noreferrer", textContent: tetoText("downloadStep"), className: "text-zam-textPrimary" });
    const input = card.make("input", "display:none", { type: "file", accept: ".zip,application/zip" });
    input.onchange = () => { if (input.files[0]) res(input.files[0]); };
    card.row.replaceChildren(link, card.button(tetoText("chooseStep"), () => input.click()), input, card.button(tetoText("cancel"), cancel));
  });
  try {
    let why = tetoText("whyAuto");
    const connect = await tfReach(api);
    if (connect) {
      try {
        return await tfKeep(which, await Promise.race([cancelled, run((s) => tfRemote(connect, info, s), true)]));
      } catch (e) {
        if (e instanceof TfCancelled) throw e;
        console.warn("[teto-tts] voicebank download:", e);
        why = tetoText("downloadFailed", { reason: e.message.replace(/[.。]$/, "") });
      }
    }
    for (;;) {
      const file = await Promise.race([cancelled, pick(why)]);
      try {
        if (file.size > 700 << 20) throw new Error(tetoText("fileTooLarge"));
        return await tfKeep(which, await Promise.race([cancelled, run(() => tfLocal(file), false)]));
      } catch (e) {
        if (e instanceof TfCancelled) throw e;
        console.warn("[teto-tts] voicebank file:", e);
        why = tetoText("fileFailed", { reason: e.message.replace(/[.。]$/, "") });
      }
    }
  } finally {
    tfStops.delete(cancel);
    card.close();
  }
}
async function tfKeep(which, bytes) {
  const id = TF_IDS[which] ?? which;
  await f0(id, bytes);
  if (!(await tsHas(id))) console.warn("[teto-tts] the voicebank could not be stored; it will be needed again next time");
  return bytes;
}

// The squeezed bank must be what its name says.
export async function tfCheck(which, bytes) {
  const bank = await AE(bytes, `check-${which}`), b = pbBank(bank);
  if ((b.profile?.language === "ja") !== (which !== "en") || !b.profile) throw new Error(tetoText(which === "en" ? "notEnglishBank" : "notJapaneseBank"));
  if (which === "colors" && !bank.colors) throw new Error(tetoText("noColors"));
}
