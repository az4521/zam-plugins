// The parts of the board that phoneperf.mjs can switch off one by one (PARTS), to see what each costs.
// They run in the widget's page, on the board that `?perf` exposes. A part that the build does not have
// throws, and is left out.

/** In the page: how to switch on again what a part has switched off. */
let undo;

/** Sets `object[key]` to `value` until the undoing. An object without `key` throws: otherwise a part that a build does not have would look like one that costs nothing. */
function swap(object, key, value) {
    if (!(key in object)) throw new Error("this build has no " + key);
    const was = object[key];
    const inherited = !Object.hasOwn(object, key);
    object[key] = value;
    undo.push(() => {
        // a method goes back to its class's; a setter of the class has to be called again
        if (inherited) delete object[key];
        if (object[key] !== was) object[key] = was;
    });
}

/** Hides whole figures from the camera. The board shows and hides them itself in every frame, but leaves their layers alone. */
function unseen(...figures) {
    for (const figure of figures)
        figure.traverse((o) => {
            const { mask } = o.layers;
            undo.push(() => (o.layers.mask = mask));
            o.layers.set(5);
        });
}

const nothing = () => {};

/** Takes every `discard` out of the shaders of `materials`. A phone's graphics card may give up its early depth test for one, even where it never happens. */
function neverDiscard(materials) {
    if (!materials.length) throw new Error("this build has no such materials");
    for (const material of materials) {
        const compile = material.onBeforeCompile;
        const key = material.customProgramCacheKey();
        undo.push(() => (material.needsUpdate = true));
        swap(material, "onBeforeCompile", (shader, renderer) => {
            compile.call(material, shader, renderer);
            shader.fragmentShader = shader.fragmentShader.replaceAll("discard;", ";");
        });
        swap(material, "customProgramCacheKey", () => "whole " + key);
        material.needsUpdate = true;
    }
}

/** Each part switches itself off on `board`, and leaves in `undo` how to switch it on again. */
const PARTS = {
    /** All effects after the scene, and the buffer it is drawn into: the scene goes straight to the screen. */
    post: ({ composer }) => {
        swap(composer.passes[1], "enabled", false);
        swap(composer.passes[0], "renderToScreen", true);
    },
    bloom: ({ composer }) => {
        const bloom = composer.passes[1].effects.find(({ name }) => name === "BloomEffect");
        const { blendFunction } = bloom.blendMode;
        const SKIP = 9;
        // out of the shader that puts the effects together, and without its own passes
        undo.push(() => (bloom.blendMode.blendFunction = blendFunction));
        bloom.blendMode.blendFunction = SKIP;
        swap(bloom, "update", nothing);
    },
    /** The smoothing of edges, which the board does only below a resolution of 1.75. On a phone measure it at FIXED=1.7. */
    fxaa: ({ fxaa }) => {
        if ("isOn" in fxaa) {
            if (!fxaa.isOn) throw new Error("no smoothing at this resolution");
            return swap(fxaa, "isOn", false);
        }
        // an older build
        const SKIP = 9;
        if (fxaa.blendMode.blendFunction === SKIP) throw new Error("no smoothing at this resolution");
        swap(fxaa.blendMode, "blendFunction", SKIP);
    },
    /** What paints the ground: it keeps its light and shadow, in one colour. */
    ground: ({ land }) => swap(land.ground, "material", new land.ground.material.constructor({ color: "#332d26" })),
    cliffs: ({ land }) => swap(land.cliffs, "visible", false),
    remains: ({ land }) => swap(land.remains, "visible", false),
    grass: ({ land }) => swap(land.grass, "visible", false),
    sky: ({ sky }) => swap(sky, "visible", false),
    hexes: ({ hexes }) => swap(hexes, "visible", false),
    dust: ({ weather }) => swap(weather.effects, "dust", false),
    embers: ({ weather }) => swap(weather.effects, "embers", false),
    // these four show only in a game that somebody wins, or late: SETUP="wyrmBoard.setWorld(1, 1)"
    flames: ({ weather }) => swap(weather.effects, "burning", false),
    smoke: ({ weather }) => swap(weather.effects, "smoke", false),
    shafts: ({ weather }) => swap(weather.effects, "shafts", false),
    storm: ({ weather }) => swap(weather.effects, "storm", false),
    /** The mist, and with it what the weather's light adds to every material. */
    mist: (board) => {
        swap(board.scene, "fog", null);
        swap(board, "fitFog", nothing);
    },
    firelight: ({ fireLight }) => swap(fireLight, "visible", false),
    shadow: ({ sun }) => swap(sun, "castShadow", false),
    /** The holes in the dragon's hide, and those in the dwarves' coats, even while there are none. */
    discard: ({ dragon }) => neverDiscard(dragon.materials),
    dwarfdiscard: ({ crew }) => neverDiscard(crew.materials ? Object.values(crew.materials) : [crew.material]),
    /**
     * What the wounds paint. Nobody has any as a game starts, so with `camera-game` or `erratic-game` use
     * SETUP="wyrmBoard.dragon.wounds.value.set(3, 1, 2, 2); wyrmBoard.dwarves.forEach((d) => (d.hurt.value = 1))".
     * It does not last in `action`, which puts everyone back unhurt before each play.
     */
    wounds: ({ dragon, dwarves }) => {
        const none = dragon.wounds.value.clone().set(0, 0, 0, 0);
        // the board writes new wounds into it
        none.setComponent = none.fromArray = () => none;
        swap(dragon.wounds, "value", none);
        for (const { hurt } of dwarves) swap(hurt, "value", 0);
    },
    /** The flames of the dragon's fire. Their light stays, but goes out at once when the jet ends. It burns only in the case `action`. */
    fire: ({ fire }) => {
        unseen(fire.mesh);
        swap(fire, "fill", nothing);
    },
    /** The figures, drawn and moved. For cases without a fight, which they have to play. */
    dragon: (board) => {
        unseen(board.dragon.figure);
        swap(board.dragon.base, "visible", false);
        swap(board, "animateDragon", nothing);
    },
    dwarves: (board) => {
        // an older build draws them one by one
        unseen(...[board.crew, ...board.dwarves.map(({ figure }) => figure)].filter(Boolean));
        for (const { base } of board.dwarves) swap(base, "visible", false);
        swap(board, "animateDwarves", nothing);
    },
    sway: ({ dwarves }) => dwarves.forEach(({ sway }) => swap(sway, "swing", nothing)),
    weather: (board) => swap(board, "animateWeather", nothing),
    /** Keeping the camera out of rock and trees. */
    clearance: (board) => swap(board, "keepCameraClear", nothing),
    labels: (board) => {
        undo.push(() => (board.labels.style.display = ""));
        board.labels.style.display = "none";
        swap(board, "placeLabels", nothing);
    },
    hand: () => {
        const { style } = document.querySelector(".hand");
        undo.push(() => (style.display = ""));
        style.display = "none";
    },
};

/** The resolution that a part such as "sharp1.5" plays at, or undefined for any other part. */
const sharpness = (part) => part.match(/^sharp(\d+(?:\.\d+)?)$/)?.[1];

export const PART_NAMES = [...Object.keys(PARTS), "sharp1", "sharp2"];
export const isPart = (name) => Object.hasOwn(PARTS, name) || Number(sharpness(name)) > 0;

/**
 * The script that switches `part` off in the page; window.speedOn() switches it on again. A part that fails halfway
 * comes back on, and the script throws. `pinBoard` is the source of the function of that name (see
 * speed-recorder.js), `ratio` the resolution of the untouched board.
 */
export const switchOff = (part, pinBoard, ratio) => {
    const sharp = sharpness(part);
    return `(() => {
    const undo = [];
    const pinBoard = ${pinBoard};
    const swap = ${swap};
    const unseen = ${unseen};
    const nothing = ${nothing};
    const neverDiscard = ${neverDiscard};
    window.speedOn = () => undo.splice(0).forEach((on) => on());
    try {
        ${sharp ? `undo.push(() => pinBoard(${ratio}));\n        pinBoard(${sharp});` : `(${PARTS[part]})(window.wyrmBoard);`}
    } catch (e) {
        window.speedOn();
        throw e;
    }
})()`;
};
