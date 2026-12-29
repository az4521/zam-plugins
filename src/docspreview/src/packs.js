/**
 * Which of the plugin's asset files holds each of the editor's own files.
 * Used by editor/pack.mjs, which writes them, and by the plugin.
 */
const APPS = {
    documenteditor: "word",
    spreadsheeteditor: "cell",
    presentationeditor: "slide",
    pdfeditor: "pdf",
};

/** Very large fonts that are not shipped, and the one that stands in for each. */
const STAND_INS = {
    103: "267", // AR PL UKai
    266: "267", // WenQuanYi Zen Hei
    130: "267", // Droid Sans Fallback
    247: "249", // Takao Gothic
    248: "249",
    181: "231", // Nanum
    183: "231",
    185: "231",
    182: "228",
    184: "228",
    229: "231", // Noto Sans KR, other weights
    230: "231",
    232: "231",
    227: "228",
};
export const isShippedFont = (id) => !(id in STAND_INS);

/** Theme pictures for very dense screens, 7 MB of them, use a smaller size. */
export const standIn = (path) =>
    path.replace(/(\/themes_thumbnail)@[345](\.5)?x\.png$/, "$1@2.5x.png");

/** The asset for a path in the editor's tree. Fonts are one file each. */
export function assetOf(path) {
    const font = /^fonts\/(\w+)$/.exec(path)?.[1];
    if (font) return `editor/fonts/${STAND_INS[font] ?? font}.gz`;
    const app = /^web-apps\/apps\/(\w+editor)\//.exec(path)?.[1];
    if (app) return `editor/${APPS[app]}.gz`;
    const sdk = /^sdkjs\/(word|cell|slide|pdf)\//.exec(path)?.[1];
    if (sdk) return `editor/${sdk}.gz`;
    // Previews of the fonts for the font list, one per screen density.
    const strip = /^sdkjs\/common\/Images\/(fonts_thumbnail[^/]*?)\.png/.exec(
        path,
    )?.[1];
    if (strip) return `editor/${strip.replaceAll("@", "-")}.gz`;
    if (path.startsWith("sdkjs/common/SmartArts/")) return "editor/smartart.gz";
    return "editor/common.gz";
}

/** What opening a file of this kind always needs. */
export const appOf = (type) =>
    /^(docx?|odt|rtf)$/.test(type)
        ? "documenteditor"
        : /^(xlsx?|ods)$/.test(type)
          ? "spreadsheeteditor"
          : type === "pdf"
            ? "pdfeditor"
            : "presentationeditor";
export const packsFor = (type) => [
    "editor/common.gz",
    `editor/${APPS[appOf(type)]}.gz`,
];
