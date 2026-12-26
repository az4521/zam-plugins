// The dwarves are ahead: the clouds break, and shafts of pale light fall into the valley (see weather.js).
// Each stands at a fixed place at the edge and shows while one of the bright patches that drift over the ground
// (sunAt in weather-parts.js) is there, so beam and patch belong together. The storm dims both.

import * as THREE from "three";
import { SUNBEAM, SUNRISE } from "./palette.js";
import { IN_PLACE, NOISE, PARS, SET_PLACE, TIDE, copies, weatherMesh } from "./weather-parts.js";

/** Where the shafts come down, as x, z and how wide: behind and beside the board, where they cover no playable hex. */
const SHAFTS = [
    [-6.9, -2.9, 0.8], [-5.2, -4.9, 0.9], [-3.4, -5.6, 0.7], [-1.5, -5.5, 0.95], [0.6, -5.6, 0.75], [2.7, -5.3, 0.9], [4.7, -4.7, 0.8],
    [6.4, -3.4, 0.95], [8.5, -1.7, 0.8], [7.3, 1.6, 0.9], [-6.6, 0.4, 0.85], [-6.8, 2.6, 0.9],
];

/** Which way the light comes down, from its foot up: steeper than the sun stands, so that no shaft crosses the board. */
const UPWARD = "vec3( - 0.3, 1.0, - 0.42 )";

export function makeShafts(uniforms, heightAt) {
    const material = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, sunbeam: { value: new THREE.Color(SUNBEAM) }, sunrise: { value: new THREE.Color(SUNRISE) } },
        vertexShader: `${PARS}${TIDE}
uniform float gloom;
attribute vec4 place;
varying vec2 vOn;
varying float vSeed;
varying float vBright;
varying vec3 vPlace;
void main() {
	float up = 0.5 + 0.5 * position.y;
	vOn = vec2( position.x, up );
	vSeed = lot.x * 61.0;
	vec3 along = normalize( ${UPWARD} );
	// in the morning they come down nearer to the board, where a tall screen shows them too
	vec3 at = place.xyz * vec3( 1.0 - 0.06 * dawn, 1.0, 1.0 - 0.12 * dawn ) + along * ( 6.0 * up - 0.35 );
	vBright = max( mix( 0.35, 0.9, dawn ) * clearing, smoothstep( 0.0, 0.7, sunAt( place.xz ) ) );
	// from above one looks along it through less of the lit haze
	vBright *= mix( 1.0, 0.8, abs( normalize( cameraPosition - at ).y ) ) * ( 1.0 - 0.2 * gloom ) * ( 1.0 + 0.2 * dawn );
	vec4 seen = viewMatrix * vec4( at, 1.0 );
	vec2 across = ( viewMatrix * vec4( along, 0.0 ) ).xy;
	across = normalize( vec2( across.y, - across.x ) + 0.0001 );
	// it widens on its way down
	seen.xy += across * position.x * place.w * ( 1.15 - 0.45 * up ) * ( 1.0 + 0.5 * dawn );
	${SET_PLACE}
	gl_Position = projectionMatrix * seen;
}`,
        fragmentShader: `
uniform float windTime;
uniform float dawn;
uniform vec3 sunbeam;
uniform vec3 sunrise;
varying vec2 vOn;
varying float vSeed;
varying float vBright;
${IN_PLACE}${NOISE}
void main() {
	float across = 1.0 - vOn.x * vOn.x;
	// thinner rays side by side, which come and go as the clouds move: a few broad ones, and fine ones in each of them
	float broad = noise( vec2( vOn.x * 2.9 + vSeed, windTime * 0.17 + vSeed ) );
	float fine = noise( vec2( vOn.x * 8.5 - vSeed, windTime * 0.23 + 0.08 * vOn.y ) );
	float rays = 0.24 + 1.4 * smoothstep( 0.24, 0.98, 0.5 * broad + 0.5 * fine );
	rays *= 0.7 + 0.6 * noise( vec2( vOn.x * 1.7 - vSeed, vOn.y * 3.5 - windTime * 0.12 ) );
	// each ray fades out in the haze over the ground at its own height, so that no shaft has an edge at its foot
	float foot = 0.02 + mix( 0.12 * ( 1.0 - broad ), 0.2 * broad, dawn );
	float light = across * across * across * rays * smoothstep( foot, foot + mix( 0.24, 0.3, dawn ), vOn.y ) * smoothstep( 1.0, mix( 0.2, 0.3, dawn ), vOn.y );
	gl_FragColor = vec4( mix( sunbeam * vec3( 0.7, 0.63, 0.5 ), 0.75 * sunrise, dawn ) * light * vBright * clearOfHexes( vPlace ), 1.0 );
}`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
    });
    const places = SHAFTS.map(([x, z, wide]) => [x, heightAt(x, z), z, wide]);
    return weatherMesh(copies(SHAFTS.length, 1, 6, 851, places), material, 2.7);
}
