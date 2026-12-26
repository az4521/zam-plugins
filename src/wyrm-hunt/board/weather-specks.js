// The small things that the wind carries over the valley: wisps of dust, and embers from burnt ground (see weather.js).

import * as THREE from "three";
import { SCORCHED, chance } from "../models/valley-land.mjs";
import { FIRE, VALLEY } from "./palette.js";
import { FIRES } from "./weather-fires.js";
import { NOISE, PARS, SHORT_NUMBERS, copies, weatherMesh } from "./weather-parts.js";

const WISPS = 30;
/** Embers that always rise, few and only from the ground that the dragon burnt long ago, and those that join them as the world burns. */
const LONE_EMBERS = 10;
const MORE_EMBERS = 42;
const EMBERS = LONE_EMBERS + MORE_EMBERS;

/* ---- dust --------------------------------------------------------------------------------------- */

/**
 * Long, soft strips that lie on the land and drift with the wind, ragged like smoke, and darker and drawn out
 * in the storm. They part around the `figures`, whose ground must stay darker than they are (see look.mjs measure).
 * Where the board is small on the screen (phones, small laptops, zoomed out) they lie thicker on the hexes and have less fine a grain, or nobody would see them.
 */
export function makeDust(uniforms, mistColour, figures) {
    const material = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, earth: { value: new THREE.Color(VALLEY.mudLight) }, mistColour: { value: mistColour }, figures: { value: figures.map(({ position }) => position) } },
        vertexShader: `${PARS}
uniform vec3 figures[ ${figures.length} ];
uniform float gloom;
uniform float screenHeight;
varying vec2 vOn;
varying vec2 vRagged;
varying float vThick;
varying float vHead;
varying float vSmall;
void main() {
	float life = mix( 6.0, 10.0, lot.z );
	float turn = windTime / life + lot.y;
	float age = fract( turn );
	vec3 own = chanceOf( floor( turn ) );
	vec2 size = vec2( mix( 1.3, 2.4, own.z ), mix( 0.28, 0.6, lot.w ) ) * vec2( 1.0 + 0.7 * gloom, 1.0 - 0.35 * gloom );
	// it crosses the valley somewhere, and moves on while it lives
	vec2 middle = downwind * ( mix( - 6.5, 4.5, own.x ) + 1.5 * life * age ) + crosswind * mix( - 6.0, 6.0, own.y );
	float along = position.x * size.x;
	vec2 at = middle + downwind * along + crosswind * ( position.y * size.y + 0.22 * sin( along * 1.7 - windTime * 0.7 + lot.x * 40.0 ) );
	vec3 ground = landAt( at );
	// how many CSS pixels a unit of the board takes up there
	float unit = 0.5 * screenHeight * projectionMatrix[ 1 ][ 1 ] / distance( cameraPosition, vec3( at.x, 0.0, at.y ) );
	vSmall = smoothstep( 72.0, 46.0, unit );
	float arch = pow( 1.0 - position.y * position.y, 2.0 );
	vOn = position.xy;
	vHead = lot.x;
	// the raggedness drifts back through it: the wisp rolls over the ground
	vRagged = vec2( along * 1.3 - windTime * 0.5, position.y * size.y * mix( 4.5, 3.2, vSmall ) + 0.6 * along ) + lot.xw * 60.0;
	vThick = smoothstep( 0.0, 0.25, age ) * smoothstep( 1.0, 0.6, age )
		* mix( 0.35 + 0.65 * gustAt( middle ), 1.0, 0.4 * vSmall )
		* mix( mix( 0.24, 0.9, vSmall ), 1.0, smoothstep( - 0.3, 0.9, ground.g ) ) * smoothstep( 0.4, - 0.6, ground.b );
	for ( int i = 0; i < ${figures.length}; i ++ ) vThick *= smoothstep( 1.0, 2.0, distance( at, figures[ i ].xz ) );
	// over the pool it stays as high as the bank, which would cut it off
	vec3 place = vec3( at.x, max( ground.r, 0.0 ) + 0.06 + 0.1 * arch, at.y );
	// seen along the ground, a strip would be a hard line
	vThick *= smoothstep( 0.05, 0.65, normalize( cameraPosition - place ).y );
	gl_Position = projectionMatrix * viewMatrix * vec4( place, 1.0 );
}`,
        fragmentShader: `
uniform vec3 earth;
uniform vec3 mistColour;
uniform float gloom;
varying vec2 vOn;
varying vec2 vRagged;
varying float vThick;
/** Which end of the wisp is the longer one, from 0 to 1. */
varying float vHead;
varying float vSmall;
${NOISE}${SHORT_NUMBERS}
void main() {
	float ends = smoothstep( - 1.0, mix( - 0.7, 0.5, vHead ), vOn.x ) * smoothstep( 1.0, mix( - 0.5, 0.7, vHead ), vOn.x );
	float edge = ends * ( 1.0 - vOn.y * vOn.y );
	float ragged = 0.55 * noise( vRagged ) + 0.3 * noise( vRagged * vec2( 2.3, 2.7 ) + 7.0 ) + 0.15 * noise( vRagged * vec2( 5.1, 6.3 ) + 3.0 );
	// its edges fray first
	float dust = smoothstep( 0.0, 0.5, ragged - 0.64 + 0.4 * edge ) * smoothstep( 0.0, 0.7, edge ) * vThick;
	// and it has gaps along its length
	dust *= smoothstep( 0.2, 0.7, noise( vRagged * vec2( 0.8, 0.35 ) + 31.0 ) );
	// where it is thickest it must not come near the lines of the hexes in brightness
	dust /= 1.0 + 2.4 * vSmall * dust;
	gl_FragColor = vec4( mix( earth, mistColour, 0.3 ) * ( 1.0 - mix( 0.35, 0.1, vSmall ) * gloom ) * ( 1.0 + 0.25 * vSmall ), mix( 0.7, 0.9, vSmall ) * dust );
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
    });
    // under the hexes' lines (see hexes.js) and the figures' shadows: it never covers them
    return weatherMesh(copies(WISPS, 14, 4, 501), material, -2);
}

/* ---- embers ------------------------------------------------------------------------------------- */

/** Where each ember rises, as [x, z, how far around it, from when on it burns there]; -1 for those that always rise. */
const EMBER_PLACES = Array.from({ length: EMBERS }, (_, n) => {
    if (n < LONE_EMBERS) return [...SCORCHED[n % SCORCHED.length], -1];
    const { x, z, size, catches } = FIRES[Math.floor(chance(n, 1, 602) * FIRES.length)];
    return [x, z, 0.8 * size, catches];
});

/** Sparks that rise from the scorched ground, and from every fire. They blow away with the wind, and go out: white-hot, orange, then a dull red. */
export function makeEmbers(uniforms) {
    const material = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, fire: { value: new THREE.Color(FIRE) } },
        vertexShader: `${PARS}
uniform float burning;
uniform float clearing;
attribute vec4 place;
varying vec2 vOn;
varying float vHeat;
void main() {
	float life = mix( 2.6, 5.0, lot.z );
	// most of the time it is only waiting for its next life
	float turn = windTime / ( life * 1.7 ) + lot.y;
	float age = fract( turn ) * 1.7;
	vec3 own = chanceOf( floor( turn ) );
	// in the sunlight the last of the old embers go out
	float burns = place.w < 0.0 ? 1.0 - clearing : smoothstep( place.w, place.w + 0.3, burning );
	vec2 start = place.xy + place.z * 0.75 * sqrt( own.x ) * vec2( cos( own.y * 6.2832 ), sin( own.y * 6.2832 ) );
	float seconds = age * life;
	float drift = mix( 0.35, 0.8, own.z ) * seconds + 0.09 * seconds * seconds;
	vec2 sway = 0.16 * age * vec2( sin( windTime * 2.3 + lot.w * 50.0 ), cos( windTime * 1.9 + lot.z * 50.0 ) );
	vec2 at = start + downwind * drift + sway;
	float up = mix( 0.9, 2.3, lot.w ) * ( 1.0 - exp( - 1.9 * age ) );
	vec3 flies = vec3( at.x, landAt( start ).r + 0.04 + up, at.y );

	float flicker = 0.75 + 0.25 * sin( windTime * ( 9.0 + 6.0 * lot.w ) + lot.x * 90.0 );
	vHeat = step( age, 1.0 ) * smoothstep( 0.0, 0.08, age ) * ( 1.0 - age ) * flicker * burns * clearOfHexes( flies );
	vOn = position.xy;

	// a little longer the way it flies
	vec4 seen = viewMatrix * vec4( flies, 1.0 );
	vec2 flight = ( viewMatrix * vec4( downwind.x, 0.9 * exp( - 1.9 * age ), downwind.y, 0.0 ) ).xy;
	flight = normalize( flight + 0.0001 );
	float size = mix( 0.028, 0.072, own.y * own.y ) * ( 1.0 - 0.45 * age ) * step( 0.001, vHeat );
	// close to the camera they stay sparks
	size = min( size, - 0.0045 * seen.z );
	seen.xy += size * ( mix( 1.3, 2.4, lot.w ) * position.x * flight + position.y * vec2( - flight.y, flight.x ) );
	gl_Position = projectionMatrix * seen;
}`,
        fragmentShader: `
uniform vec3 fire;
varying vec2 vOn;
varying float vHeat;
void main() {
	float from = dot( vOn, vOn );
	float core = exp( - 9.0 * from ) * smoothstep( 1.0, 0.6, from );
	vec3 colour = mix( fire * vec3( 1.0, 0.45, 0.3 ), fire * vec3( 1.0, 1.9, 3.0 ), smoothstep( 0.25, 0.95, vHeat ) );
	gl_FragColor = vec4( colour * core * 9.0 * vHeat, 1.0 );
}`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    return weatherMesh(copies(EMBERS, 1, 1, 601, EMBER_PLACES), material, 3);
}
