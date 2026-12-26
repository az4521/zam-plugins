// What the parts of the weather share (see weather.js): the wind, the lie of the land, and what the shaders
// of the valley and the weather need to know of the fires and the sunlight that show who is winning.

import * as THREE from "three";
import { LEEWARD, chance, cliffAt, groundHeight, offBoard, scorched } from "../models/valley-land.mjs";

/** Which way the wind blows along the ground, as [x, z]. */
const DOWNWIND = new THREE.Vector2(LEEWARD[0], LEEWARD[2]).normalize();
const vec2 = ({ x, y }) => `vec2( ${x.toFixed(4)}, ${y.toFixed(4)} )`;

/**
 * For shaders: `gustAt(at)` is how hard the wind blows at the place `at` (x, z) now, from 0 to 1. Gusts are
 * broad, uneven fronts that run over the valley with the wind. It needs `windTime` and `windStrength` of the weather's uniforms.
 */
export const WIND = /* glsl */ `
uniform float windTime;
uniform float windStrength;
const vec2 downwind = ${vec2(DOWNWIND)};
const vec2 crosswind = vec2( - downwind.y, downwind.x );
float gustAt( vec2 at ) {
	float along = dot( at, downwind ) - 2.1 * windTime;
	float across = dot( at, crosswind );
	float front = 0.5 + 0.5 * sin( 0.62 * along + 0.8 * sin( 0.55 * across + 0.23 * windTime ) );
	float body = 0.5 + 0.5 * sin( 0.23 * along - 0.71 * across + 1.7 );
	return windStrength * ( 0.12 + 0.88 * front * front * ( 0.35 + 0.65 * body ) );
}
`;

/* ---- maps of the ground ------------------------------------------------------------------------- */

/** The square around the board that the maps cover reaches this far from its middle, with this many points along each side. */
const LAND_REACH = 9.5;
const LAND_POINTS = 48;

/** A texture over the ground whose four values at the place (x, z) are those of `valuesAt(x, z)`. */
export function groundMap(valuesAt) {
    const data = new Uint16Array(LAND_POINTS * LAND_POINTS * 4);
    const at = (i) => ((i + 0.5) / LAND_POINTS) * 2 * LAND_REACH - LAND_REACH;
    for (let k = 0; k < LAND_POINTS; k++)
        for (let i = 0; i < LAND_POINTS; i++) data.set(valuesAt(at(i), at(k)).map(THREE.DataUtils.toHalfFloat), (k * LAND_POINTS + i) * 4);
    const texture = new THREE.DataTexture(data, LAND_POINTS, LAND_POINTS, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

/**
 * The land as the weather needs it: how high it is (red), how far a place lies outside the playable
 * hexes (green, negative on them), how far behind the foot of the cliffs (blue), and how far the dragon burnt it long ago (alpha).
 */
export const landMap = () => groundMap((x, z) => [groundHeight(x, z), offBoard(x, z), cliffAt(x, z).behind, scorched(x, z)]);

/** For shaders: `landAt(at)` reads the land map, and `mapAt(map, at)` any other map of the ground. */
export const LAND = /* glsl */ `
uniform sampler2D land;
vec4 mapAt( sampler2D map, vec2 at ) { return texture2D( map, at / ${(2 * LAND_REACH).toFixed(1)} + 0.5 ); }
vec3 landAt( vec2 at ) { return mapAt( land, at ).rgb; }
`;

/**
 * For shaders, after WIND and LAND: how the world shows who is winning at the place `at`, by the weather's
 * uniforms `burning` and `clearing`, of which one is always 0, and how bright the `cinders` glow. `firesAt` is how strongly fire lights the
 * place, how far the ground there is burnt, and how much of what stands there is in flames. `sunAt` is how
 * much sunlight falls on it through the gaps in the clouds, which drift with the wind: never any on a playable hex. It is `openAt`, how much
 * would fall there without clouds, times `gapAt`, how much they let through.
 * The storm lets less of it through (see weather-storm.js, which has the uniform `gloom`). `dawn` is how far the morning has come
 * after the dwarves' victory: then only thin clouds are left.
 */
export const TIDE = /* glsl */ `
uniform float burning;
uniform float clearing;
uniform float dawn;
uniform float cinders;
uniform sampler2D fires;
vec3 firesAt( vec2 at ) {
	if ( burning == 0.0 ) return vec3( 0.0 );
	vec4 fire = mapAt( fires, at );
	float caught = smoothstep( fire.g, fire.g + 0.3, burning );
	float flicker = 0.86 + 0.14 * sin( windTime * 7.3 + at.x * 2.1 ) * sin( windTime * 4.7 + at.y * 2.7 );
	return vec3( fire.r * flicker, fire.b, fire.a ) * caught;
}
float openAt( vec2 at ) { return clearing == 0.0 ? 0.0 : clearing * smoothstep( 0.4 - 0.05 * dawn, 1.3 - 0.4 * dawn, landAt( at ).g ); }
float gapAt( vec2 at ) {
	vec2 p = 0.88 * ( at - downwind * 0.35 * windTime );
	float gaps = sin( p.x * 1.1 + 1.3 * sin( p.y * 0.8 + 0.05 * windTime ) ) * sin( p.y * 1.25 - 0.9 * sin( p.x * 0.6 + 1.0 ) );
	return mix( 0.22, 0.45, dawn ) + mix( 0.78, 0.55, dawn ) * smoothstep( - 0.05, 0.7, gaps );
}
float sunAt( vec2 at ) {
	float open = openAt( at );
	return open > 0.0 ? open * gapAt( at ) : 0.0;
}
`;

/** Those of the board's `weather.uniforms` that WIND, LAND, TIDE and STORM (see weather-storm.js) read, and that of NOISE. */
export const worldUniforms = ({ windTime, windStrength, land, burning, clearing, dawn, cinders, fires, gloom, lightning }) => ({ windTime, windStrength, land, burning, clearing, dawn, cinders, fires, gloom, lightning, noiseMap });

/* ---- meshes that the shaders move ----------------------------------------------------------------- */

/** For shaders, after LAND: `clearOfHexes(place)` is 0 where `place` would show before a playable hex, from wherever the camera looks, and 1 well clear of them. */
const CLEAR = /* glsl */ `
float clearOfHexes( vec3 place ) {
	// where does it cover the ground?
	vec2 behind = cameraPosition.xz + ( place.xz - cameraPosition.xz ) * cameraPosition.y / max( cameraPosition.y - place.y, 0.1 );
	return smoothstep( 0.12, 0.6, landAt( behind ).g );
}
`;

/**
 * For fragment shaders, right before main(): colours and shares do with numbers of half the length, which a phone's graphics card
 * works out two at a time. Whatever is a place, goes into a texture as one, or is measured for its slope, has to be highp there.
 * So do uniforms that the vertex shader has too, or Firefox does not link the two.
 */
export const SHORT_NUMBERS = "precision mediump float;\n";

/** What the vertex shaders of the weather's own meshes share. */
export const PARS = /* glsl */ `
attribute vec4 lot;
${WIND}${LAND}${CLEAR}
/** Numbers from 0 to 1 for the \`turn\`-th life of this wisp or ember. */
vec3 chanceOf( float turn ) { return fract( sin( vec3( 12.9898, 78.233, 37.719 ) * ( lot.x * 7.13 + mod( turn, 97.0 ) * 0.317 + 1.0 ) ) * 4758.5453 ); }
`;

/**
 * For meshes too large to ask `clearOfHexes` at a few points: SET_PLACE at the end of the vertex shader, once
 * `seen` is the corner as the camera sees it, and IN_PLACE in the fragment shader, which then asks it for `vPlace`.
 */
export const SET_PLACE = "vPlace = transpose( mat3( viewMatrix ) ) * seen.xyz + cameraPosition;";
export const IN_PLACE = "varying vec3 vPlace;\n" + LAND + CLEAR;

/** Draws the corner `seen` where it is, but over what stands up to `by` before it, or ground and trees would cut fire and smoke off along straight lines. */
export const drawOver = (by) => /* glsl */ `
gl_Position = projectionMatrix * seen;
vec4 nearer = projectionMatrix * vec4( seen.xyz * ( 1.0 - ${by.toFixed(1)} / length( seen.xyz ) ), 1.0 );
gl_Position.z = nearer.z / nearer.w * gl_Position.w;`;

/** After how many bumps `noise` repeats, each way. */
const NOISE_BUMPS = 128;

/** Chance for `noise`, a number for each corner between its bumps: one look at it is much cheaper than working out four of them for every pixel. */
function noiseTexture() {
    const data = Uint8Array.from({ length: NOISE_BUMPS * NOISE_BUMPS }, (_, n) => 256 * chance(n, 0, 977));
    const texture = new THREE.DataTexture(data, NOISE_BUMPS, NOISE_BUMPS, THREE.RedFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}
/** The uniform that NOISE reads. */
export const noiseMap = { value: noiseTexture() };

/** For shaders: `noise(p)`, smooth and from 0 to 1. It needs `noiseMap` among the uniforms. */
export const NOISE = /* glsl */ `
uniform sampler2D noiseMap;
float noise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	return textureLod( noiseMap, ( i + f * f * ( 3.0 - 2.0 * f ) + 0.5 ) / ${NOISE_BUMPS}.0, 0.0 ).r;
}
`;

/**
 * `count` copies of a square with sides 2 long, in `along` by `across` pieces, each with four numbers from
 * 0 to 1 of its own (`lot`). `places`, if any, holds four numbers for each, which its shader reads as `place`.
 */
export function copies(count, along, across, seed, places) {
    const square = new THREE.PlaneGeometry(2, 2, along, across);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = square.index;
    geometry.setAttribute("position", square.attributes.position);
    const lots = Float32Array.from({ length: count * 4 }, (_, n) => chance(n, seed));
    // evenly over the years of their lives, so that there are always about as many
    for (let i = 0; i < count; i++) lots[i * 4 + 1] = (i + 0.5) / count;
    geometry.setAttribute("lot", new THREE.InstancedBufferAttribute(lots, 4));
    if (places) geometry.setAttribute("place", new THREE.InstancedBufferAttribute(new Float32Array(places.flat()), 4));
    geometry.instanceCount = count;
    return geometry;
}

/** A mesh of the weather, drawn as the `order`-th of everything see-through. */
export function weatherMesh(geometry, material, order) {
    const mesh = new THREE.Mesh(geometry, material);
    // the shaders place it
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = order;
    return mesh;
}
