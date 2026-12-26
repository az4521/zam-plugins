// The colours that the board and the card pictures share, so that they look like one place: a cold,
// overcast late day, with fire as the only warm light.
//
// The players' own colours and the glows of the hexes are not here: they mark things for the player
// and do not belong to the valley.

/** The low sun behind the clouds: pale and nearly white. */
export const SUN = "#e9e4da";
/** Where the sun stands from the middle of the board: low behind the valley, to the left. */
export const SUN_AT = [-8, 7, -10];
/** Cold light from the open sky: it fills the shadows and draws the outline of the figures. */
export const SKYLIGHT = "#a9c3e6";
/** The only strong warm light. */
export const FIRE = "#ff7029";
/** The sun where the clouds break. */
export const SUNBEAM = "#f8f0dc";
/** The low sun of the morning after the dwarves' victory. */
export const SUNRISE = "#ffdcaa";
/** The clear sky of that morning, as it lies on the water. */
export const MORNING_SKY = "#9cc4ea";
/** Lightning behind the clouds. */
export const LIGHTNING = "#c6dcff";
/** What is left of the red, green and blue light under the darkest clouds of the storm. */
export const SUNLESS = [0.24, 0.34, 0.5];

/** What the valley is made of (see valley-material.js). Muted, so that the figures and their bases have the strongest colours. */
export const VALLEY = {
    mudDark: "#494034",
    mudLight: "#877965",
    grassDark: "#46422f",
    grassLight: "#a0946f",
    stoneColour: "#99938a",
    rockDark: "#48464a",
    rockLight: "#a8a39c",
    waterColour: "#14140f",
};

/**
 * The valley's light in both themes: the same weather, brighter in the light one.
 *
 *   zenith, horizon    the sky overhead and at its edge
 *   mist               what the valley fades into
 *   sky, ground        the light from above and what the ground gives back of it, `ambient` how much
 *   sun, fill          the strength of the sun, and of the soft light from the player's side
 *   dwarves, dragon    the strength of the light on the figures alone
 *   gloom              how dark the storm gets (see weather-storm.js), of 1
 *
 * `burning` and `clearing` say what becomes of some of them when the dragon or the dwarves are far ahead (see weather.js), and
 * `dawn` on the morning after the dwarves have won.
 */
export const MOODS = {
    dark: {
        zenith: "#1d262f", horizon: "#5d6a75", mist: "#626f7a", sky: "#b9c9de", ground: "#3a3733", ambient: 0.6, sun: 1.1, fill: 0.1, dwarves: 0.9, dragon: 1.08, gloom: 0.9,
        burning: { zenith: "#26160f", horizon: "#8f4c26", mist: "#7d4526", sky: "#cdb8a6", sun: 1.0 },
        clearing: { zenith: "#46617c", horizon: "#c4bda8", mist: "#a09c8e", sky: "#cad2d6", sun: 1.3 },
        dawn: { zenith: "#7fa5cc", horizon: "#f3dcb2", mist: "#bdb092", sky: "#c3d4ea", sun: 1.4 },
    },
    light: {
        zenith: "#4d5b69", horizon: "#a3adb4", mist: "#5d666e", sky: "#c6d3e4", ground: "#4a4640", ambient: 0.85, sun: 1.45, fill: 0.15, dwarves: 1.09, dragon: 1.13, gloom: 1,
        burning: { zenith: "#4a3022", horizon: "#c07a48", mist: "#855637", sky: "#d8c6b4", sun: 1.35 },
        clearing: { zenith: "#7fa0bd", horizon: "#e0d8c0", mist: "#a5a396", sky: "#d2dade", sun: 1.7 },
        dawn: { zenith: "#a3c6e8", horizon: "#fbe6c2", mist: "#c9bc9f", sky: "#cfdff2", sun: 1.8 },
    },
};

/** The skies behind the card pictures, from top to bottom: smoke behind the dragon, storm clouds behind the dwarves. */
export const CARD_SKIES = {
    dragon: ["#110b0a", "#33201b", "#75564a"],
    dwarves: ["#0d1217", "#2c3843", "#87929a"],
};
