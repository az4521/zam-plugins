// Matches the widget's third-party files to their entries in credits.mjs and writes the
// credits from them: HTML for the in-game Rules > Credits card and Markdown for CREDITS.md.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ASSETS, LICENSES, OWN, SOFTWARE } from "./credits.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

/** Our own code and markup. Other local files the widget contains are assets. */
const CODE = /\.(?:m?js|jsx|css|html|json)$/;

/** Turns a glob from credits.mjs into a RegExp: `*` within a folder, `**` across folders, `{a,b}` either. */
function globToRegExp(glob) {
    let source = "";
    let braces = 0;
    for (let i = 0; i < glob.length; i++) {
        const c = glob[i];
        if (c === "*" && glob[i + 1] === "*") {
            source += ".*";
            i++;
        } else if (c === "*") source += "[^/]*";
        else if (c === "{") {
            source += "(?:";
            braces++;
        } else if (c === "}" && braces) {
            source += ")";
            braces--;
        } else if (c === "," && braces) source += "|";
        else source += c.replace(/[.+?^$()|[\]\\]/g, "\\$&");
    }
    return new RegExp(`^${source}$`);
}

/**
 * Where a node_modules file sits inside its package, for example "three/build/three.module.js".
 * Returns null for files outside node_modules. pnpm keeps packages in
 * node_modules/.pnpm/<name>@<version>/node_modules/<name>, so the last node_modules counts.
 */
export function packagePath(path) {
    const normalized = path.replaceAll("\\", "/");
    const at = normalized.lastIndexOf("node_modules/");
    return at < 0 ? null : normalized.slice(at + "node_modules/".length);
}

function matcher(files) {
    const patterns = files.map(globToRegExp);
    return (path) => patterns.some((p) => p.test(path));
}

/** A software entry with its package's metadata and licence text filled in. */
function describeSoftware(id, entry) {
    const dir = join(root, "node_modules", id);
    const pkg = existsSync(join(dir, "package.json")) ? JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) : {};
    const author = typeof pkg.author === "string" ? pkg.author.replace(/\s*[<(].*$/, "") : pkg.author?.name;
    const repository = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    const url = pkg.homepage || repository?.replace(/^git\+/, "").replace(/\.git$/, "");

    let licenseFile = entry.licenseFile && join(here, entry.licenseFile);
    if (!licenseFile && existsSync(dir)) {
        const name = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
        licenseFile = name && join(dir, name);
    }
    if (!licenseFile) throw new Error(`credits.mjs: no licence text for ${id}; set licenseFile`);

    const described = { name: pkg.name, author, license: pkg.license, url, ...entry, licenseText: readFileSync(licenseFile, "utf8").trim() };
    for (const field of ["name", "author", "license", "url"]) {
        if (!described[field]) throw new Error(`credits.mjs: ${id} needs a ${field}`);
    }
    return described;
}

/**
 * The credits for the files the widget contains. Throws when a file has no entry in
 * credits.mjs, and warns about entries that match none of the files.
 *
 * @param {{ local: string[], packages: string[], downloads: string[] }} files
 *   repo paths, paths inside packages (see packagePath) and the URLs of downloaded models
 */
export function collectCredits({ local, packages, downloads }) {
    const assetMatchers = Object.entries(ASSETS).map(([id, entry]) => [id, matcher(entry.files)]);
    const softwareMatchers = Object.entries(SOFTWARE).map(([id, entry]) => [id, matcher(entry.files || [`${id}/**`])]);

    /** @type {Map<string, string[]>} files each entry covers, by entry id */
    const covered = new Map();
    const uncovered = [];
    const cover = (matchers, path) => {
        const ids = matchers.filter(([, matches]) => matches(path)).map(([id]) => id);
        for (const id of ids) covered.set(id, [...(covered.get(id) || []), path]);
        return ids.length > 0;
    };

    const isOwn = matcher(OWN);
    for (const path of local) {
        if (cover(softwareMatchers, path) || CODE.test(path) || isOwn(path)) continue;
        if (!cover(assetMatchers, path)) uncovered.push(path);
    }
    for (const path of packages) if (!cover(softwareMatchers, path)) uncovered.push(`node_modules/${path}`);
    for (const url of downloads) if (!cover(assetMatchers, url)) uncovered.push(url);
    if (uncovered.length) throw new Error(`credits.mjs has no entry for:\n  ${uncovered.join("\n  ")}`);

    const assets = [];
    for (const [id, entry] of Object.entries(ASSETS)) {
        const files = covered.get(id);
        if (!files) {
            console.warn(`credits.mjs: asset ${id} is not in the widget, so it is left out of the credits`);
            continue;
        }
        if (!LICENSES[entry.license]) throw new Error(`credits.mjs: ${id} has licence ${entry.license}, which LICENSES lacks`);
        const licenseText = entry.licenseFile && readFileSync(join(here, entry.licenseFile), "utf8").trim();
        assets.push({ id, ...entry, author: entry.author || authorsOf(id, entry, files), licenseText });
    }
    // assets that require attribution come first
    assets.sort((a, b) => LICENSES[b.license].attribution - LICENSES[a.license].attribution);

    const software = [];
    for (const [id, entry] of Object.entries(SOFTWARE)) {
        if (!covered.has(id)) {
            console.warn(`credits.mjs: software ${id} is not in the widget, so it is left out of the credits`);
            continue;
        }
        software.push(describeSoftware(id, entry));
    }

    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const self = { license: pkg.license, source: pkg.repository.url, licenseText: readFileSync(join(root, "LICENSE"), "utf8").trim() };
    return { assets, software, self };
}

/** The authors of an entry with `authors`, from the prefixes of its files' names ("lorc--drop.svg"). */
function authorsOf(id, entry, files) {
    const names = new Set();
    for (const file of files) {
        const prefix = file.split("/").pop().split("--")[0];
        const name = entry.authors?.[prefix];
        if (!name) throw new Error(`credits.mjs: ${id} has no author for ${file}; add "${prefix}" to its authors`);
        names.add(name);
    }
    return [...names].join(", ");
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const link = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

/** The in-game credits: assets in full, code and fonts with their licence texts one tap further. */
export function creditsHtml({ assets, software, self }) {
    const assetItems = assets.map((a) => {
        const license = LICENSES[a.license];
        const changes = a.changes ? `, ${escapeHtml(a.changes)}` : "";
        return `<li>${escapeHtml(a.use)}: ${link(a.url, a.title)} by ${escapeHtml(a.author)}${changes}. ${link(license.url, license.name)}.</li>`;
    });
    const softwareItems = software.map((s) => `<li>${escapeHtml(s.use)}: ${link(s.url, s.name)} by ${escapeHtml(s.author)}, ${escapeHtml(s.license)}.</li>`);
    const assetTexts = assets.filter((a) => a.licenseText).map((a) => [a.title, a.licenseText]);
    const texts = [...assetTexts, ...software.map((s) => [s.name, s.licenseText]), ["Wyrm Hunt", self.licenseText]]
        .map(([name, text]) => `== ${name} ==\n\n${text}`)
        .join("\n\n\n");
    return (
        `<ul>${assetItems.join("")}</ul>` +
        `<details><summary>Code and fonts</summary>` +
        `<ul>${softwareItems.join("")}</ul>` +
        `<p>Wyrm Hunt is free software under ${escapeHtml(self.license)}. Source: ${link(self.source, self.source)}</p>` +
        `<details><summary>Licence texts</summary><pre>${escapeHtml(texts)}</pre></details>` +
        `</details>`
    );
}

/** CREDITS.md, for the assets and packages in the repo. */
export function creditsMarkdown({ assets, software, self }) {
    const cell = (text) => text.replaceAll("|", "\\|");
    const lines = [
        "# Credits",
        "",
        "Generated by `pnpm build:wyrm-hunt` from `credits.mjs`. Edit that file, not this one.",
        "",
        "## Art, sounds and music",
        "",
        "| Use | Asset | Author | Licence | Changes |",
        "| --- | --- | --- | --- | --- |",
        ...assets.map((a) => {
            const license = LICENSES[a.license];
            return `| ${cell(a.use)} | [${cell(a.title)}](${a.url}) | ${cell(a.author)} | [${license.name}](${license.url}) | ${cell(a.changes || "")} |`;
        }),
        "",
        "## Code and fonts",
        "",
        "Their licence texts are in the widget, under Rules > Credits > Code and fonts.",
        "",
        "| Use | Package | Author | Licence |",
        "| --- | --- | --- | --- |",
        ...software.map((s) => `| ${cell(s.use)} | [${cell(s.name)}](${s.url}) | ${cell(s.author)} | ${s.license} |`),
        "",
        "## Wyrm Hunt",
        "",
        `Wyrm Hunt itself is free software under ${self.license} (see [LICENSE](../../LICENSE)).`,
        "",
    ];
    return lines.join("\n");
}
