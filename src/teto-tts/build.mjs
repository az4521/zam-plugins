// Splices this folder's modules into plugins/moe.crafty.teto-tts/main.js and
// refreshes its manifest and its entry in index.json. From the repo root:
//   pnpm build:teto [version]
// main.js itself is the only copy of the older code around the spliced block.
// Safe to re-run: the spliced block sits between markers and is replaced.
// The hooks below name minified identifiers of the shipped bundle, so each one
// is checked; the build stops rather than patch the wrong thing.
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url));
const root = `${here}../../`;
const plugin = `${root}plugins/moe.crafty.teto-tts/`;

// Teto's voicebanks may not be handed out: nothing but these files may be
// here, and none of them may be sound or an archive.
const ALLOWED = /^(main\.js|manifest\.json|README\.md|assets\/(cmudict|g2p\/en-us-neural|kuromoji\/readings)\.txt|engine\/(LICENSES\.txt|(mp3|w-synth|ort-wasm-simd-threaded)\.wasm|(ort-wasm-simd-threaded|ort\.wasm\.min)\.mjs|(worker|prosody-worker|psola-worker)\.js|prosody\.onnx))$/;
const SOUND = /^(RIFF|OggS|fLaC|ID3|PK\x03\x04|\xff[\xe2-\xff]|FRQ)/;
for (const f of fs.readdirSync(plugin, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const path = `${f.parentPath}/${f.name}`.replaceAll("\\", "/"), name = path.split(/\/moe\.crafty\.teto-tts\/+/)[1];
  if (!ALLOWED.test(name) || SOUND.test(fs.readFileSync(path).subarray(0, 4).toString("latin1"))) throw new Error(`Not to be published: ${name}`);
}
const BEGIN = "/*TETO-SPEECH-BEGIN*/";
const END = "/*TETO-SPEECH-END*/";
let main = fs.readFileSync(`${plugin}main.js`, "utf8");

const cut = main.indexOf(BEGIN);
if (cut >= 0) main = main.slice(0, cut) + main.slice(main.indexOf(END) + END.length);

const hook = (from, to) => {
  if (main.split(to).length === 2) return; // already applied
  if (main.split(from).length !== 2) throw new Error(`Hook not found once: ${from.slice(0, 60)}`);
  main = main.split(from).join(to);
};
// Teto's own voice: no formant shift on the vocoder path (fallback, other banks).
main = main.replace(/((?:full|reduced)Flags:)"g\d+"/g, '$1""');
// Speak through the new planner first; the old path stays as the fallback.
hook(
  "try{let{voicebank:D,engine:G}=await gA(A,Y),U=XH(E,",
  "try{let tsP=await tsTry(A,I,E,Y,S.language,R);if(tsP===!0)return;let{voicebank:D,engine:G}=await gA(A,Y),U=tsP||XH(E,",
);
// That notice was about the vocoder's slow analysis.
hook(
  'n0.has(Y.id)||(n0.add(Y.id),A.ui.notify({title:"Teto TTS",body:"First speak of this bank analyses the samples it needs \\u2014 a few seconds."}))',
  "(n0.add(Y.id),0)",
);
// Do not boot the engine and analyse a whole bank at every app start: that now
// happens after the first message is spoken.
hook("async function RE(A,N,I){try{await EE(A);for", "async function RE(A,N,I){try{for");
hook("RE(A,N.parse,N.load)", "RE(A,N.parse,null)");
main = main.replace(/function NE\(\)\{(?:tfDispose\(\),)?(?:soNow\?\.pause\(\),)?(?:\w+Dispose\(\),)*BH\?\.dispose\(\)/, "function NE(){BH?.dispose()");
main = main.replace("A.settings.define(yH),tsStart(),", "A.settings.define(yH),");
hook("function NN(A){A.settings.define(yH),", "function NN(A){A.settings.define(yH),soRegister(A),");
hook("function NE(){BH?.dispose()", "function NE(){soNow?.pause(),pbDispose(),prDispose(),BH?.dispose()");
// Builds up to 2.26.1 added entries to the bank for WebTAU's sake.
main = main.replace(".then(H=>(H.oto=bkTrims(H.oto),H))", "");
// Voice colors are described in character.yaml, which the loader ignored.
hook("samples:O,aliases:[],aliasFile:new Map}}async function AE", 'samples:O,colors:await(async()=>{let c=A.find(F=>uA(F.path).toLowerCase()==="character.yaml");return c?XA(await c.read()):null})().catch(()=>null),aliases:[],aliasFile:new Map}}async function AE');
// Teto's banks come from her official site (fetch.js), not with the plugin.
hook('aA={en:{id:"en",asset:"assets/banks/en.opus.zip"},ja:{id:"ja",asset:"assets/banks/ja.opus.zip"},"ja-std":{id:"ja-std",asset:"assets/banks/ja-std.opus.zip"}}', 'aA={en:{id:"en",official:"en"},ja:{id:"ja",official:"ja"},"ja-std":{id:"ja-std",official:"ja-std"}}');
hook("if(I)return I;let H=await fetch(N.url)", "if(I)return I;if(N.official)return tfGet(A,N.official,x=>tfCheck(N.official,x));let H=await fetch(N.url)");
hook("!e0&&!await _H(A,Y)", "!Y.official&&!e0&&!await _H(A,Y)");
// At app start only what is already here is read; nothing is downloaded.
hook("for(let H of N)await IE(A,H)", "for(let H of N)if(!H.official||await _H(A,H))await IE(A,H)");
hook("function NE(){soNow?.pause()", "function NE(){tfDispose(),soNow?.pause()");
// Voices are kept where an uninstall deletes them (store.js).
hook("async function wH(A){try{", "async function wH(A){return tsLoad(A)}async function wHold(A){try{");
hook("async function f0(A,N){try{", "async function f0(A,N){return tsSave(A,N)}async function f0old(A,N){try{");
hook("await wH(N.id)!==null}", "await tsHas(N.id)}");
hook("A.settings.define(yH),soRegister(A)", "A.settings.define(yH),tsStart(),soRegister(A)");
hook('A.messages.addAction({id:OR,label:"Play in Teto player"', 'exRegister(A),A.messages.addAction({id:OR,label:tetoText("playInPlayer")');
main = main.replace(/(?:exRegister\(A\),)+/g, "exRegister(A),");
hook('typeof speechSynthesis<"u"&&speechSynthesis.cancel()}async function KR', 'typeof speechSynthesis<"u"&&speechSynthesis.cancel();return tsStop()}async function KR');
// The older bundle's own wording (strings.js has the catalogue). Its strings sit
// inside functions, so tetoText runs only once the block is in place.
// hookAll: hook for text that occurs `n` times; each occurrence is replaced.
const hookAll = (from, to, n) => {
  if (main.includes(to)) return; // already applied
  if (main.split(from).length !== n + 1) throw new Error(`Hook not found ${n} times: ${from.slice(0, 60)}`);
  main = main.split(from).join(to);
};
hook('label:"Speak with Teto",icon:YR', 'label:tetoText("speakWithTeto"),icon:YR');
hook('body:"That message has no text to speak."', 'body:tetoText("noText")');
hook('if(S.notes.length===0){A.ui.notify({title:"Teto TTS",body:"Nothing in that message can be spoken."})', 'if(S.notes.length===0){A.ui.notify({title:"Teto TTS",body:tetoText("nothingInMessage")})');
hook('if(U.notes.length===0){A.ui.notify({title:"Teto TTS",body:"Nothing in that message can be spoken."})', 'if(U.notes.length===0){A.ui.notify({title:"Teto TTS",body:tetoText("nothingInMessage")})');
hook('body:"No voicebank is set \\u2014 pick one under Settings \\u2192 Plugins \\u2192 Teto TTS."', 'body:tetoText("noVoicebankSet")');
hook('body:"Fetching the Teto voicebank (once, then kept on the device)\\u2026"', 'body:tetoText("fetchingBank")');
hook('body:"That file is not a UST."', 'body:tetoText("notUst")');
hook('W=U.skipped.length>6?` and ${U.skipped.length-6} more`:"";', 'W=U.skipped.length>6;');
hook('body:`Spoken without: ${M}${W}`', 'body:W?tetoText("spokenWithoutMore",{words:M,count:U.skipped.length-6}):tetoText("spokenWithout",{words:M})');
hook('"Synthesis took too long."', 'tetoText("grTimeout")');
hook('`The voicebank download answered HTTP ${A.status}. Check the bank URL under Settings \\u2192 Plugins \\u2192 Teto TTS.`', 'tetoText("grHttp",{status:A.status})');
hook('`Teto TTS failed: ${A.message}`', 'tetoText("grFailed",{message:A.message})');
hook('"Teto TTS failed. Check the voicebank settings under Settings \\u2192 Plugins \\u2192 Teto TTS."', 'tetoText("grFailedPlain")');
hook('title:"Teto UST player"', 'title:tetoText("ustPanel")');
hook('textContent="UST files in this room"', 'textContent=tetoText("ustFilesHere")');
hookAll('.textContent="Play"', '.textContent=tetoText("play")', 4);
hook('.textContent="Stop"', '.textContent=tetoText("stop")');
hookAll('.textContent=FA?"Unmute":"Mute"', '.textContent=FA?tetoText("unmute"):tetoText("mute")', 2);
hook('Z.textContent="Mute"', 'Z.textContent=tetoText("mute")');
hook('i.textContent="No UST files in this room yet \\u2014 send one as a file."', 'i.textContent=tetoText("ustNone")');
// The off switch for natural prosody.
const toggle = {
  key: "naturalProsody", type: "toggle", label: "Natural English speech", default: true,
  description: "A small speech model on this device picks which English words to stress. Turn off to stress them by simple rules.",
};
const world = {
  key: "worldline", type: "toggle", label: "WORLDLINE-R for songs", default: true,
  description: "Sings .ustx projects through the same method as OpenUtau's WORLDLINE-R renderer. Turn off to join pieces of the original recordings instead.",
};
// Drop what an earlier build added first: its wording may have changed.
main = main.replace(/\{"key":"(naturalProsody|worldline)"[^{}]*\},/g, "");
hook('{key:"deviceFallback",type:"toggle"', `${JSON.stringify(toggle)},${JSON.stringify(world)},{key:"deviceFallback",type:"toggle"`);
// A stream that fails before it starts (a recording missing from the bank) was
// never reported, and whoever waited for it waited forever.
hook(
  "if(Y.delete(Z.id),!r)return;",
  "if(Y.delete(Z.id),!r){if(!Z.ok&&D&&Z.id===D.id){let q=D.finish;D=null,G=null,q(!1)}return}",
);
// The old engine kept its analysis in a database no uninstall would clear.
const old = `${plugin}engine/worker.js`, worker = fs.readFileSync(old, "utf8");
const kept = 'if(typeof indexedDB<"u"){let s=indexedDB.open("teto-tts-features",1)', loose = kept.replace('typeof indexedDB<"u"', "!1");
if (!worker.includes(kept) && !worker.includes(loose)) throw new Error("Hook not found in worker.js");
fs.writeFileSync(old, worker.replace(kept, loose));
fs.copyFileSync(`${here}prosody-worker.js`, `${plugin}engine/prosody-worker.js`);
const plain = (f) => fs.readFileSync(here + f, "utf8").replace(/^import .*$/gm, "").replace(/^export \{[^}]*\};?$/gm, "").replace(/^export /gm, "");
fs.writeFileSync(`${plugin}engine/psola-worker.js`, ["world-wasm.js", "tone.js", "worldline.js", "psola.js", "psola-worker.js"].map(plain).join("\n"));
const files = ["strings.js", "store.js", "official.js", "proxy.js", "tls.js", "fetch.js", "prosody.js", "xsampa.js", "speech-en.js", "speech-ja.js", "bank.js", "world-wasm.js", "tone.js", "worldline.js", "psola.js", "play.js", "ustx.js", "sing.js", "song.js", "export.js", "mp3.js", "speak.js"];
const code = files.map(plain).join("\n")
  // The bundle is ASCII-only.
  .replace(/[^\x00-\x7f]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const at = main.lastIndexOf("export{");
if (at < 0) throw new Error("No export list at the end of main.js");
main = `${main.slice(0, at)}${BEGIN}\n${code}\n${END}${main.slice(at)}`;
fs.writeFileSync(`${plugin}main.js`, main);

const manifest = JSON.parse(fs.readFileSync(`${plugin}manifest.json`, "utf8"));
if (process.argv[2]) manifest.version = process.argv[2];
manifest.description = "Adds a \"Speak with Teto\" action to text messages: reads them aloud on the device in Kasane Teto's voice, and sings .ustx projects posted in chat. Her official voicebank is downloaded from kasaneteto.jp at first use, compressed and kept on the device.";
manifest.minAppVersion = "1.66.0"; // zam.network
manifest.capabilities = [...new Set([...(manifest.capabilities ?? []), "sockets"])];
manifest.sockets = ["tcp:kasaneteto.jp:443", "tcp:*:*"]; // any: the proxy the person has set
manifest.assets = manifest.assets.filter((a) => !a.path.startsWith("assets/banks/"));
manifest.settings = manifest.settings.filter((s) => s.key !== toggle.key && s.key !== world.key);
manifest.settings.splice(manifest.settings.findIndex((s) => s.key === "deviceFallback"), 0, toggle, world);
for (const path of ["mp3.wasm", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm", "ort.wasm.min.mjs", "prosody-worker.js", "prosody.onnx", "psola-worker.js"].map((f) => `engine/${f}`))
  if (!manifest.assets.some((a) => a.path === path)) manifest.assets.push({ path });
for (const a of manifest.assets) {
  const b = fs.readFileSync(plugin + a.path);
  a.size = b.length;
  a.sha256 = crypto.createHash("sha256").update(b).digest("hex");
}
fs.writeFileSync(`${plugin}manifest.json`, JSON.stringify(manifest, null, 4) + "\n");
console.log(`main.js ${main.length} chars, version ${manifest.version}`);

const { id, name, version, description, author } = manifest;
const index = JSON.parse(fs.readFileSync(`${root}index.json`, "utf8"));
const entry = { id, name, version, description, author, path: `plugins/${id}` };
const place = index.plugins.findIndex((p) => p.id === id);
if (place < 0) index.plugins.push(entry); else index.plugins[place] = entry;
fs.writeFileSync(`${root}index.json`, JSON.stringify(index, null, 4) + "\n");
