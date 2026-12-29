// Builds the documents preview plugin into this repo, ready to commit and push:
//
//   plugins/es.victorewik.docspreview/manifest.json
//   plugins/es.victorewik.docspreview/main.js
//
// and the plugin's entry in index.json. usage, from the repo root:
//   pnpm build:docspreview

import { build } from "esbuild";
import {
    copyFileSync,
    mkdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

const PLUGIN = {
    id: "es.victorewik.docspreview",
    name: "Documents preview",
    version: "1.0.0",
    description:
        "Cards and preview for PDF, Office, LibreOffice, and text files.",
    author: "victorewik",
};
/** The --zam-* theme variables; the APIs used are older. */
const MIN_APP_VERSION = "1.65.1";
const out = join(root, "plugins", PLUGIN.id);

const writeJson = (path, value, indent) =>
    writeFileSync(path, JSON.stringify(value, null, indent) + "\n");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
    entryPoints: [join(here, "src/main.js")],
    outfile: join(out, "main.js"),
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    legalComments: "inline",
    logLevel: "warning",
});
for (const file of ["README.md", "LICENSES.md"])
    copyFileSync(join(here, file), join(out, file));

writeJson(
    join(out, "manifest.json"),
    {
        ...PLUGIN,
        entry: "main.js",
        minAppVersion: MIN_APP_VERSION,
        capabilities: ["ui", "messages:read", "messages:send", "rooms:read"],
        settings: [
            {
                key: "webEditor",
                type: "text",
                label: "Web editor address",
                description:
                    "Whoever runs this server can see the documents you open in the editor unencrypted, even from encrypted rooms. Only use one you trust. There is no default: leave empty for no editor, unless your Zam sets one (write off to hide it).",
                placeholder: "https://editor.example.org",
            },
        ],
    },
    2,
);

// this plugin's entry in the repo's index, the others left as they are
const indexPath = join(root, "index.json");
const index = JSON.parse(readFileSync(indexPath, "utf8"));
const entry = { ...PLUGIN, path: `plugins/${PLUGIN.id}` };
const position = index.plugins.findIndex((plugin) => plugin.id === PLUGIN.id);
if (position >= 0) index.plugins[position] = entry;
else index.plugins.push(entry);
writeJson(indexPath, index, 4);

console.log(`Built ${PLUGIN.id} ${PLUGIN.version} (min app ${MIN_APP_VERSION})`);
