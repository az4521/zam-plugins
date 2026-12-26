// Everything in the widget that someone else made, with its licence. The build reads this file:
// it fails when the widget contains a file that no entry here covers, and generates the
// in-game credits (Rules > Credits) and CREDITS.md from it. An entry whose files the widget no
// longer uses is left out of both, with a warning.
//
// `files` are glob patterns (`*` within a folder, `**` across folders, `{a,b}` either). They
// match repo paths ("icons/lorc--drop.svg"), paths inside a package ("three/build/three.module.js")
// and the URLs build.mjs downloads models from.

/**
 * Licences by SPDX id. Assets under a licence with `attribution: true` get a full credit
 * (title, author, source, licence and changes) at the top of the in-game credits.
 *
 * @type {Record<string, { name: string, url: string, attribution: boolean }>}
 */
export const LICENSES = {
    "CC0-1.0": { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: false },
    "CC-BY-3.0": { name: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/", attribution: true },
    "CC-BY-4.0": { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", attribution: true },
    MIT: { name: "MIT", url: "https://opensource.org/license/mit", attribution: true },
};

/**
 * Art, models, sounds and music.
 *
 * `use` says what the asset is in the game, `changes` what we changed (CC BY asks for it).
 * `authors` instead of `author` maps the prefix of each file name ("lorc--drop.svg") to an
 * author, so the credit names only the authors whose files the widget uses.
 * `licenseFile` is the licence text to ship with the asset, for licences that ask for it (MIT).
 *
 * @type {Record<string, { use: string, title: string, author?: string, authors?: Record<string, string>, url: string, license: keyof typeof LICENSES, licenseFile?: string, changes?: string, files: string[] }>}
 */
export const ASSETS = {
    dragon: {
        use: "Dragon's skeleton",
        title: "Dragon Rigged",
        author: "na3ee1",
        url: "https://poly.pizza/m/WIOTISRjeX",
        license: "CC-BY-3.0",
        changes: "a new model on its bones, reposed",
        files: ["models/dragon.glb", "flat/{dragon,flight,card-*}.avif"],
    },
    icons: {
        use: "Icons",
        title: "game-icons.net",
        authors: { lorc: "Lorc", delapouite: "Delapouite", skoll: "Skoll", "carl-olsen": "Carl Olsen", faithtoken: "faithtoken" },
        url: "https://game-icons.net",
        license: "CC-BY-3.0",
        changes: "recoloured",
        files: ["icons/*.svg"],
    },
    uixIcons: {
        use: "Dragon move icon",
        title: "UIX Icons",
        author: "Rakib Shekh",
        url: "https://github.com/mdrakibshekh/uix-icons",
        license: "MIT",
        licenseFile: "licenses/uix-icons.txt",
        changes: "recoloured",
        files: ["icons/uix/*.svg"],
    },
    adventurers: {
        use: "Dwarves' skeleton and movements",
        title: "KayKit Adventurers Character Pack",
        author: "Kay Lousberg",
        url: "https://kaylousberg.com",
        license: "CC0-1.0",
        // the models are ours, on this pack's skeleton
        files: ["https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/**", "models/dwarf-*.glb", "flat/{dwarf*,card-*}.avif"],
    },
    kenney: {
        use: "UI sounds",
        title: "Casino Audio, RPG Audio, UI Audio and Interface Sounds",
        author: "Kenney",
        url: "https://kenney.nl",
        license: "CC0-1.0",
        files: ["sounds/{card-*,lock,click,tick,stamp,book-open,book-close,page}.mp3"],
    },
    thunder: {
        use: "Thunder",
        title: "Freesound",
        // the pages of the recordings are in sounds/sources.mjs
        authors: { fission9: "Fission9", sarson: "sarson", martineerok: "Martineerok", "roisin-gleeson": "roisin.gleeson", bansemer: "Bansemer" },
        url: "https://freesound.org",
        license: "CC0-1.0",
        files: ["sounds/*--thunder-*.webm"],
    },
    "music-menu": {
        use: "Lobby music",
        title: "The Bard's Tale",
        author: "RandomMind",
        url: "https://opengameart.org/users/randommind",
        license: "CC0-1.0",
        files: ["sounds/music-menu.webm"],
    },
    "music-game": {
        use: "Game music",
        title: "Medieval: Battle",
        author: "RandomMind",
        url: "https://opengameart.org/users/randommind",
        license: "CC0-1.0",
        files: ["sounds/music-game.webm"],
    },
};

/** Files of the widget that show nobody else's work, in the same patterns: the scripts in models/ make the valley. */
export const OWN = ["flat/valley.avif"];

/**
 * Code and fonts from npm packages. Name, author, licence and link come from the package's
 * package.json, the licence text from its LICENSE file; the fields here override them.
 * `files` defaults to every file of the package.
 *
 * @type {Record<string, { use: string, name?: string, author?: string, license?: string, url?: string, licenseFile?: string, files?: string[] }>}
 */
export const SOFTWARE = {
    three: { use: "3D rendering", name: "three.js", author: "three.js authors" },
    postprocessing: { use: "Screen effects" },
    "three-mesh-bvh": { use: "Fast ray casting" },
    robot3: { use: "Turn state machine", licenseFile: "licenses/robot3.txt" },
    "solid-js": { use: "Interface", name: "SolidJS", author: "Ryan Carniato" },
    "@fontsource/almendra": { use: "Font", name: "Almendra", author: "Ana Sanfelippo" },
    "@fontsource/almendra-sc": { use: "Font", name: "Almendra SC", author: "Ana Sanfelippo" },
};
