// The dragon is ahead: the trees and thorns at the edges of the valley burn (see weather.js). Which of them
// burns from when, the map of their light that the valley's materials read, the flames, and the smoke.
// The thorns catch first, and the tall trees last.

import * as THREE from "three";
import { THORNS, TREES, chance, cliffAt, offBoard } from "../models/valley-land.mjs";
import { FIRE } from "./palette.js";
import { IN_PLACE, NOISE, PARS, SET_PLACE, SHORT_NUMBERS, copies, drawOver, groundMap, weatherMesh } from "./weather-parts.js";

/** How high the trees are that burn (see SHAPES in valley-remains.mjs). The fallen ones lie too wet. */
const HEIGHTS = { crooked: 2.8, swept: 2.9, young: 2.0, burnt: 2.2, snapped: 1.6 };

/** Every fire: where it burns, how high the tree is, 0 for thorns, how large the fire is, and how far the world must burn before it catches (0 to 0.7). */
export const FIRES = [
    ...TREES.filter(([shape]) => HEIGHTS[shape]).map(([shape, [x, z], { size = 1 }]) => ({ x, z, tall: HEIGHTS[shape] * size, size: 1, from: 0.32, to: 0.7 })),
    ...THORNS.map(([x, z, size]) => ({ x, z, tall: 0, size: 0.8 * size, from: 0, to: 0.55 })),
    // each next one far from the last
].map(({ from, to, ...fire }, i) => ({ ...fire, catches: THREE.MathUtils.lerp(from, to, (i * 0.618 + 0.76) % 1) }));

const smooth = (from, to, value) => THREE.MathUtils.smoothstep(value, from, to);

/** The fires as a map of the ground for `firesAt` (see weather-parts.js): their light, from when on, how far the ground is burnt, and what is in flames. */
export const fireMap = () =>
    groundMap((x, z) => {
        let [light, catches, flames] = [0, 0, 0];
        for (const fire of FIRES) {
            const far = Math.hypot(x - fire.x, z - fire.z) / fire.size;
            const share = 1 / (1 + (far / 0.75) ** 2) ** 2;
            light += share;
            catches += share * fire.catches;
            flames = Math.max(flames, 1 - smooth(0.6, 1.2, far));
        }
        const off = offBoard(x, z);
        // the heaps under the cliffs are earth and stones: less of them burns
        const burnt = Math.min(0.9, 0.45 + 0.9 * light) * smooth(0.1, 0.7, off) * (1 - 0.45 * smooth(-1.1, -0.1, cliffAt(x, z).behind));
        return [Math.min(1.2, light) * smooth(0, 0.7, off), catches / light, burnt, flames];
    });

/** The point of `wood`, the corners of a mesh, that is nearest to (x, y, z); how high it lies counts double. */
function nearestOn(wood, x, y, z) {
    let [least, nearest] = [Infinity, 0];
    for (let i = 0; i < wood.count; i++) {
        const far = (wood.getX(i) - x) ** 2 + 4 * (wood.getY(i) - y) ** 2 + (wood.getZ(i) - z) ** 2;
        if (far < least) [least, nearest] = [far, i];
    }
    return [wood.getX(nearest), wood.getY(nearest), wood.getZ(nearest)];
}

/** Where the flames stand, as [x, y, z, catches]: one in each thorn bush, and three up each tree, on its trunk and branches. `heightAt(x, z)` is how high the land lies, and `wood` the corners of the trees. */
function flamePlaces(heightAt, wood) {
    return FIRES.flatMap(({ x, z, tall, catches }, n) => {
        const foot = heightAt(x, z);
        if (!tall) return [[x, foot, z, catches]];
        return [0.02, 0.36, 0.66].map((t, k) => {
            // the wind has bent the trees
            const bent = 0.3 * tall * t * t;
            const aside = 0.5 * t * (chance(n, k, 811) - 0.5);
            return [...nearestOn(wood, x + bent + aside, foot + t * tall, z + 0.36 * bent - aside), Math.min(0.7, catches + 0.08 * k)];
        });
    });
}

/** The flames: each a tongue that stands upright and leans with the wind, on the ground or on the corners `wood` of the trees. */
export function makeFlames(uniforms, heightAt, wood) {
    const material = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, fire: { value: new THREE.Color(FIRE) } },
        vertexShader: `${PARS}
uniform float burning;
attribute vec4 place;
varying vec2 vOn;
varying vec2 vSeed;
varying float vHeat;
varying vec3 vPlace;
void main() {
	float caught = smoothstep( place.w, place.w + 0.3, burning );
	vHeat = caught;
	vOn = vec2( position.x, 0.5 + 0.5 * position.y );
	vSeed = lot.xw * 47.0;
	vec4 seen = viewMatrix * vec4( place.xyz, 1.0 );
	// it leans with the wind, and more in a gust
	float gust = gustAt( place.xz );
	float lean = 0.45 * windStrength * windStrength + 0.8 * gust;
	vec3 rises = vec3( downwind.x * lean, 1.0, downwind.y * lean );
	vec2 up = ( viewMatrix * vec4( rises, 0.0 ) ).xy;
	// seen from above it is shorter, but it never lies flat
	float tall = mix( 1.25, 1.95, lot.z ) * ( 0.45 + 0.55 * min( 1.0, length( up ) ) ) * ( 0.25 + 0.75 * caught ) * ( 0.94 + 0.06 * sin( windTime * 5.1 + lot.x * 40.0 ) );
	// right before the camera it does not fill the picture
	tall = min( tall, - 0.14 * seen.z );
	up = normalize( up + vec2( 0.0, 0.001 ) );
	float wide = mix( 0.5, 0.75, lot.x ) * ( 0.5 + 0.5 * caught ) * step( 0.001, vHeat );
	wide = min( wide, 0.5 * tall );
	seen.xy += up * tall * ( vOn.y - 0.12 ) + vec2( up.y, - up.x ) * wide * position.x;
	${SET_PLACE}
	${drawOver(0.5)}
}`,
        fragmentShader: `
uniform float windTime;
uniform vec3 fire;
varying vec2 vOn;
varying vec2 vSeed;
varying float vHeat;
${IN_PLACE}${NOISE}${SHORT_NUMBERS}
void main() {
	float y = vOn.y;
	highp vec2 at = vec2( vOn.x * 2.1, y * 2.6 - windTime * 1.9 ) + vSeed;
	float licks = 0.6 * noise( at * 1.4 ) + 0.4 * noise( at * vec2( 3.3, 2.7 ) + 5.0 );
	// the tongues sway more the higher they reach
	float x = vOn.x + ( noise( vec2( y * 1.6 - windTime * 1.3, vSeed.x ) ) - 0.5 ) * 1.1 * y;
	float body = 1.0 - abs( x ) / ( 0.12 + 0.72 * pow( 1.0 - y, 0.7 ) * smoothstep( - 0.25, 0.2, y ) );
	float heat = body * 0.78 + ( licks - 0.6 ) * ( 1.0 + 2.0 * y ) - 0.25 * y;
	// most of the square is empty: nothing more is worked out there
	if ( heat <= 0.0 ) discard;
	heat = smoothstep( 0.0, 0.5, heat ) * smoothstep( 0.0, 0.26, y ) * smoothstep( 1.0, 0.8, y ) * smoothstep( 1.0, 0.85, abs( vOn.x ) ) * vHeat * clearOfHexes( vPlace );
	// dark red at the edges and in the smoke of its tongues, pale only at its heart
	float hot = heat * smoothstep( 0.1, 0.62, body * 0.55 + 0.75 * ( licks - 0.3 ) - 0.1 * y );
	vec3 colour = mix( fire * vec3( 0.5, 0.12, 0.04 ), fire * vec3( 1.0, 0.55, 0.16 ), smoothstep( 0.15, 0.75, hot ) );
	colour = mix( colour, fire * vec3( 1.3, 1.35, 0.9 ), smoothstep( 0.75, 1.0, hot ) );
	float streaks = noise( at * vec2( 3.1, 1.5 ) + 11.0 );
	gl_FragColor = vec4( colour * heat * mix( 0.35, 1.35, streaks ), 0.7 * heat );
}`,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
    });
    const places = flamePlaces(heightAt, wood);
    return weatherMesh(copies(places.length, 1, 1, 701, places), material, 2.8);
}

/** Where columns of smoke rise behind the cliffs, for a camera that looks along the ground. */
const FAR_SMOKE = [[-5.2, -9.6], [2.6, -10.2], [9.6, -5.4], [-10.4, -2.2]];
/** How many fires give off smoke that one sees. */
const NEAR_SMOKE = 10;
const SMOKES = FAR_SMOKE.length + NEAR_SMOKE;

/** Smoke that rolls up from the fires and blows away over the edge of the valley: brown and heavy, and lit by the fire at its foot. */
export function makeSmoke(uniforms, heightAt) {
    const material = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, fire: { value: new THREE.Color(FIRE) } },
        vertexShader: `${PARS}
uniform float burning;
attribute vec4 place;
varying vec2 vOn;
varying vec2 vSeed;
varying float vThick;
varying vec3 vPlace;
void main() {
	bool far = lot.y > ${(NEAR_SMOKE / SMOKES).toFixed(4)};
	float tall = far ? 6.5 : mix( 2.2, 3.2, lot.z );
	float wide = far ? 1.7 : mix( 0.9, 1.4, lot.x );
	float up = 0.5 + 0.5 * position.y;
	vOn = vec2( position.x, up );
	vSeed = lot.xz * 53.0;
	// the higher it is, the more the wind takes it, and all of it drifts away from the board
	vec2 drift = ( 0.15 + 0.55 * windStrength * windStrength ) * downwind + 0.35 * normalize( place.xz );
	vec3 at = place.xyz + vec3( drift.x * up * up, up, drift.y * up * up ) * tall;
	vec4 seen = viewMatrix * vec4( at, 1.0 );
	// where it rises towards the camera it would show as a thin bar: there it gets some height on the screen
	vec2 way = ( viewMatrix * vec4( drift.x, 1.0, drift.y, 0.0 ) ).xy;
	vec2 rising = normalize( way + vec2( 0.0, 0.001 ) );
	seen.xy += rising * tall * up * max( 0.0, 0.75 - length( way ) );
	vec2 across = vec2( rising.y, - rising.x );
	vThick = smoothstep( place.w, place.w + 0.35, burning );
	seen.xy += across * position.x * wide * ( 0.35 + 0.9 * up );
	${SET_PLACE}
	${drawOver(1.0)}
}`,
        fragmentShader: `
uniform float windTime;
uniform vec3 fire;
varying vec2 vOn;
varying vec2 vSeed;
varying float vThick;
${IN_PLACE}${NOISE}${SHORT_NUMBERS}
void main() {
	float y = vOn.y;
	float body = ( 1.0 - vOn.x * vOn.x ) * smoothstep( 0.0, 0.14, y ) * smoothstep( 1.0, 0.45, y );
	float shows = body * vThick;
	if ( shows > 0.0 ) shows *= clearOfHexes( vPlace );
	// no smoke yet, or a playable hex behind it: nothing more is worked out there
	if ( shows == 0.0 ) discard;
	highp vec2 at = vec2( vOn.x * ( 0.7 + 0.7 * y ), y * 2.6 - windTime * 0.42 ) + vSeed;
	float rolls = 0.55 * noise( at * 1.7 ) + 0.3 * noise( at * 3.9 + 3.0 ) + 0.15 * noise( at * 8.3 + 9.0 );
	float smoke = smoothstep( 0.05, 0.6, rolls - 0.62 + 0.75 * body ) * shows;
	vec3 colour = mix( vec3( 0.016, 0.011, 0.008 ), vec3( 0.1, 0.055, 0.03 ), smoothstep( 0.35, 0.75, rolls ) );
	colour += fire * 0.4 * exp( - 5.5 * y ) * rolls;
	gl_FragColor = vec4( colour, 0.88 * smoke );
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
    });
    const near = Array.from({ length: NEAR_SMOKE }, (_, n) => FIRES[Math.floor((n * FIRES.length) / NEAR_SMOKE)]);
    const places = [...near.map(({ x, z, tall, catches }) => [x, heightAt(x, z) + 0.3 * tall + 0.3, z, catches]), ...FAR_SMOKE.map(([x, z], n) => [x, 0.5, z, 0.15 * n])];
    return weatherMesh(copies(SMOKES, 2, 7, 751, places), material, 2.6);
}
