// What the valley is made of: mud, dry grass, small stones, layered rock and dark water. The models
// (models/valley.mjs) say what lies at each corner; the materials here paint it, with fine detail from
// two tiling textures that the graphics card draws while the board loads and keeps to itself. Only the trees and the remains
// bring colours of their own.
//
// They are Lambert materials, which do not take the light that is meant for the figures (see lightFigures
// in light.js). They count on the meshes standing in the scene unmoved, in the board's own units, except
// that a card picture may lower them.

import * as THREE from "three";
import { FIRE, LIGHTNING, MORNING_SKY, SUNBEAM, SUNRISE, VALLEY } from "./palette.js";
import { LAND, SHORT_NUMBERS, TIDE, WIND, worldUniforms } from "./weather-parts.js";
import { STORM } from "./weather-storm.js";

/** How far from the middle of the board the shadow of the cliffs ends: all of the board has the same light. */
export const SHADOW_END = 4.7;

/** World units covered by one repeat of the detail texture, and its pixels across. */
const TILE = 6;
/** The same on the faces of the rock. */
const FACE_TILE = 4.2;
const DETAIL_SIZE = 1024;
/** The plates of baked earth: how many there are to one repeat of their texture and to a world unit, and the pixels of the texture. */
const PLATES = 16;
const PLATES_PER_UNIT = 3.7;
const CRUST_SIZE = 512;

/**
 * Draws the detail texture. Every channel is a height from 0 to 1 that also says how light the place is:
 * red the trampled mud, green small stones (0 between them), blue matted dry grass, and alpha a rock face
 * with its layers and cracks.
 */
const DETAIL_SHADER = /* glsl */ `
precision highp float;
varying vec2 vUv;

/** Three random numbers for a lattice point, the same on opposite edges of a texture with \`period\` cells across. */
vec3 chance( vec2 cell, vec2 period, float seed ) {
	uvec3 v = uvec3( ivec3( mod( cell, period ), seed ) ) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return vec3( v ) / 4294967295.0;
}
float noise( vec2 uv, vec2 period, float seed ) {
	vec2 p = uv * period;
	vec2 i = floor( p );
	vec2 f = p - i;
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( chance( i, period, seed ).x, chance( i + vec2( 1, 0 ), period, seed ).x, f.x ),
		mix( chance( i + vec2( 0, 1 ), period, seed ).x, chance( i + vec2( 1, 1 ), period, seed ).x, f.x ), f.y );
}
/** Noise with finer noise on it. */
float rough( vec2 uv, vec2 period, float seed ) {
	return 0.5 * noise( uv, period, seed ) + 0.26 * noise( uv, period * 2.0, seed + 1.0 ) + 0.15 * noise( uv, period * 4.0, seed + 2.0 ) + 0.09 * noise( uv, period * 8.0, seed + 3.0 );
}

/** Stones of different sizes, one in most cells: how high the stone at uv stands. */
float stones( vec2 uv, float period, float seed ) {
	vec2 p = uv * period;
	vec2 i = floor( p );
	float best = 0.0;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
		vec2 cell = i + vec2( x, y );
		vec3 a = chance( cell, vec2( period ), seed );
		vec3 b = chance( cell, vec2( period ), seed + 1.0 );
		vec2 to = p - cell - 0.2 - 0.6 * a.xy;
		float turn = b.x * 6.2832;
		to = mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) ) * to;
		// broken stones: five flat sides
		float side = 0.0;
		for ( int k = 0; k < 5; k ++ ) {
			float at = float( k ) * 1.2566 + 0.7 * fract( b.y * float( 3 + 7 * k ) );
			side = max( side, dot( to * vec2( 1.0, 1.0 + 0.7 * b.z ), vec2( cos( at ), sin( at ) ) ) );
		}
		float size = 0.12 + 0.36 * a.z * a.z;
		float top = 0.35 + 0.65 * fract( a.z * 17.0 );
		// it leans: one side is higher
		float stone = smoothstep( size, size * 0.55, side ) * top * ( 0.86 + 0.5 * dot( to, vec2( cos( turn * 3.0 ), sin( turn * 3.0 ) ) ) );
		best = max( best, stone );
	}
	return best;
}

/** Blades of grass lying over each other, in every patch more or less one way: the lightness of the one on top. */
float straw( vec2 uv, float period, float seed ) {
	float lie = 9.0 * noise( uv, vec2( 7 ), seed + 2.0 );
	vec2 p = uv * period;
	vec2 i = floor( p );
	float light = 0.0;
	float over = 0.0;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) for ( int n = 0; n < 2; n ++ ) {
		vec2 cell = i + vec2( x, y );
		vec3 a = chance( cell, vec2( period ), seed + float( n ) );
		vec3 b = chance( cell, vec2( period ), seed + 5.0 + float( n ) );
		float turn = lie + 1.3 * ( b.x - 0.5 );
		vec2 along = vec2( cos( turn ), sin( turn ) );
		vec2 to = p - cell - a.xy;
		float t = clamp( dot( to, along ) / ( 0.7 + 0.25 * b.y ), - 1.0, 1.0 );
		to -= along * t * ( 0.7 + 0.25 * b.y ) + vec2( - along.y, along.x ) * 0.07 * t * t;
		float blade = 1.0 - smoothstep( 0.2, 1.0, length( to ) / ( 0.085 * ( 1.15 - abs( t ) ) ) );
		if ( blade > 0.05 && b.z >= over ) {
			over = b.z;
			light = mix( light, 0.35 + 0.5 * b.z, blade );
		}
	}
	return light;
}

/** How far uv lies from the cracks between stretched blocks of rock, from 0 in a crack. */
float cracks( vec2 uv, vec2 period, float seed ) {
	vec2 p = uv * period;
	vec2 i = floor( p );
	float first = 9.0;
	float second = 9.0;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
		vec2 cell = i + vec2( x, y );
		vec2 to = abs( p - cell - 0.15 - 0.7 * chance( cell, period, seed ).xy );
		// blocks, not cells of foam
		float d = max( to.x, to.y ) + 0.3 * min( to.x, to.y );
		if ( d < first ) { second = first; first = d; } else second = min( second, d );
	}
	return second - first;
}

/** Beds of rock over each other, each broken across in a few places of its own. */
float layers( vec2 uv ) {
	const float count = 11.0;
	// they swell and thin out, and are ragged at the edge
	float v = uv.y * count + 3.2 * noise( uv, vec2( 2, 5 ), 71.0 ) + 1.1 * noise( uv, vec2( 7, 13 ), 72.0 ) + 0.3 * noise( uv, vec2( 47, 37 ), 73.0 );
	float bed = floor( v );
	float in_bed = v - bed;
	vec3 own = chance( vec2( bed, 0.0 ), vec2( count ), 74.0 );
	// a bed stands out at its top and hangs back at its foot
	float seam = smoothstep( 0.0, 0.1 + 0.1 * own.z, in_bed ) * ( 1.0 - 0.6 * smoothstep( 0.93, 1.0, in_bed ) );
	seam = mix( 1.0, seam, 0.25 + 0.75 * smoothstep( 0.35, 0.65, noise( uv, vec2( 7, 9 ), 79.0 ) ) );
	float ragged = abs( noise( uv + vec2( 0.0, own.x ), vec2( 13, 5 ), 80.0 ) - 0.5 );
	float broken = mix( 1.0, smoothstep( 0.0, 0.03, ragged ), 0.45 * step( 0.55, own.y ) );
	float fine = mix( 1.0, smoothstep( 0.0, 0.05, abs( noise( uv + vec2( 0.0, own.z ), vec2( 41, 17 ), 81.0 ) - 0.5 ) ), 0.12 );
	return ( 0.35 + 0.5 * own.x + 0.15 * in_bed ) * ( 0.25 + 0.75 * seam ) * ( 0.45 + 0.55 * broken ) * fine;
}

void main() {
	vec2 bent = vUv + 0.012 * vec2( noise( vUv, vec2( 9 ), 91.0 ), noise( vUv, vec2( 9 ), 92.0 ) );

	float clods = rough( vUv, vec2( 11 ), 1.0 );
	float tread = smoothstep( 0.0, 0.5, cracks( bent + 0.02 * noise( vUv, vec2( 31 ), 93.0 ), vec2( 13 ), 11.0 ) ) * smoothstep( 0.3, 0.75, noise( vUv, vec2( 5 ), 94.0 ) );
	float grit = noise( vUv, vec2( 260 ), 21.0 );
	// crumbs of earth, kicked loose and trodden flat again
	float crumbs = max( stones( bent + 0.31, 19.0, 101.0 ), 0.7 * stones( bent + 0.17, 47.0, 111.0 ) );
	float furrows = abs( noise( bent, vec2( 15, 9 ), 121.0 ) - 0.5 ) * 2.0;
	float mud = 0.1 + 0.52 * clods + 0.2 * crumbs + 0.16 * sqrt( furrows ) + 0.06 * tread + 0.14 * ( grit - 0.5 );

	float pebbles = max( stones( bent, 26.0, 31.0 ), 0.85 * stones( bent, 61.0, 41.0 ) );

	float grass = max( straw( vUv, 44.0, 51.0 ), 0.8 * straw( vUv, 57.0, 61.0 ) );
	grass = mix( 0.22, 1.0, grass ) * ( 0.75 + 0.5 * noise( vUv, vec2( 17 ), 65.0 ) );

	float face = 0.2 + 0.55 * layers( vUv ) + 0.3 * ( rough( vUv, vec2( 13, 23 ), 75.0 ) - 0.3 ) + 0.08 * ( grit - 0.5 );

	gl_FragColor = vec4( mud, pebbles, grass, face );
}`;

/**
 * Baked earth, cracked into plates: red is how far a place lies from the nearest crack, 0 in it, green and blue are two chances of the plate,
 * and alpha is which side of the plate it is on.
 */
const CRUST_SHADER = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
	vec2 p = vUv * ${PLATES}.0;
	vec2 i = floor( p );
	float first = 9.0;
	float second = 9.0;
	vec2 own = vec2( 0.0 );
	float side = 0.0;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
		vec2 cell = i + vec2( x, y );
		vec2 same = mod( cell, ${PLATES}.0 );
		vec2 lot = fract( sin( vec2( dot( same, vec2( 127.1, 311.7 ) ), dot( same, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
		vec2 to = p - cell - 0.1 - 0.8 * lot;
		float d = length( to );
		if ( d < first ) { second = first; first = d; own = lot; side = to.x / max( d, 0.001 ); } else second = min( second, d );
	}
	gl_FragColor = vec4( second - first, own, 0.5 + 0.5 * side );
}`;

/**
 * A tiling texture of `size` pixels with four values, which `shader` paints on the graphics card of `renderer`, the only one that
 * can use it. The shader is asked for at once; the texture is empty until paint(), which waits for it.
 */
function paintedTexture(renderer, shader, size) {
    const target = new THREE.WebGLRenderTarget(size, size, {
        depthBuffer: false,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true,
        anisotropy: 2,
    });
    const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
            vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
            fragmentShader: shader,
            blending: THREE.NoBlending,
            depthTest: false,
        }),
    );
    plane.frustumCulled = false;
    const camera = new THREE.Camera();
    const onTarget = (act) => {
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        act();
        renderer.setRenderTarget(before);
    };
    onTarget(() => renderer.compile(plane, camera));
    const paint = () => {
        onTarget(() => renderer.render(plane, camera));
        plane.geometry.dispose();
        plane.material.dispose();
    };
    return { texture: target.texture, paint };
}

/** What the painting of all but the grass starts with. */
const PARS = /* glsl */ `
uniform mediump sampler2D detailMap;
uniform mediump sampler2D crustMap;
/** Tilts the normal \`n\` of the surface at \`at\` by the slope of \`height\`, which lies on it in world units (after Mikkelsen). */
vec3 roughen( vec3 at, vec3 n, float height ) {
	vec3 across = dFdx( at );
	vec3 down = dFdy( at );
	vec3 r1 = cross( down, n );
	vec3 r2 = cross( n, across );
	float det = dot( across, r1 );
	return normalize( abs( det ) * n - sign( det ) * ( dFdx( height ) * r1 + dFdy( height ) * r2 ) );
}
/** Paint that has burnt that much, on ground as uneven as fine says: charcoal takes its place. */
vec3 charcoal( vec3 paint, float burnt, float fine ) { return mix( paint, vec3( 0.034, 0.031, 0.029 ) * ( 0.3 + 1.7 * fine ), 0.86 * smoothstep( 0.1, 0.6, burnt ) ); }
/** The cinders that still glow deep in it; each gust fans them. */
vec3 glowIn( float burnt, float fine ) {
	float bed = smoothstep( 0.4, 1.1, burnt ) * smoothstep( 0.42, 0.75, 0.6 * fine + 0.4 * texture2D( detailMap, vAt.xz * ${(2.7 / TILE).toFixed(4)} + 0.13 ).r );
	bed *= 0.55 + 0.3 * vGust;
	return cinders * bed * mix( vec3( 0.6, 0.07, 0.01 ), vec3( 1.5, 0.34, 0.04 ), bed );
}
/** The crust of baked earth at a place (see CRUST_SHADER), its side from -1 to 1. A little sharper than the card would take it, or its cracks fill up from afar. It lies so that cinders glow in all of the SCORCHED places. */
vec4 crust( vec2 at ) { return texture2D( crustMap, at * ${(PLATES_PER_UNIT / PLATES).toFixed(5)} + 0.5, - 1.0 ) * vec4( 1.0, 1.0, 1.0, 2.0 ) - vec4( 0.0, 0.0, 0.0, 1.0 ); }
/**
 * Ground that the dragon burnt long ago, by how far (burnt): singed earth at the edge, then charcoal, and grey ash in the
 * middle. The earth under it has baked and cracked. The ash is dull, and more so under dark clouds, or it would be
 * the brightest thing around the board. Returns how much of a cinder still lies in the cracks there.
 */
float scorch( inout vec3 paint, inout float high, inout float sunlit, float burnt, vec4 fine ) {
	// the same texture out of focus: broad, soft unevenness
	vec4 drift = textureLod( detailMap, vAt.zx * 0.31 + 0.61, 4.0 ) - 0.45;
	vec4 plate = crust( vAt.xz + 0.55 * drift.rb + 0.03 * fine.rb );
	float lumps = textureLod( detailMap, vAt.xz * 0.83, 2.5 ).r;
	float black = smoothstep( 0.08, 0.5, burnt + 0.9 * drift.r + 0.45 * ( fine.r - 0.5 ) ) * smoothstep( 0.0, 0.2, burnt );
	paint *= mix( vec3( 1.0 ), vec3( 0.55, 0.44, 0.36 ), smoothstep( 0.0, 0.3, burnt ) );
	float ashen = smoothstep( 0.45, 0.95, burnt + 1.8 * drift.r + 1.5 * ( lumps - 0.45 ) + 0.4 * ( fine.r - 0.5 ) + 0.25 * ( plate.y - 0.5 ) );
	// ash has drifted into the cracks, and lies over them in soft heaps
	float crack = 1.0 - smoothstep( 0.02, ( 0.05 + 0.13 * plate.z ) * ( 1.0 - 0.45 * ashen ), plate.x );
	vec3 left = mix( vec3( 0.03, 0.029, 0.03 ) * ( 0.3 + 1.7 * fine.r ), vec3( 0.36, 0.33, 0.295 ) * ( 0.1 + 0.55 * fine.r + 1.1 * lumps ) * ( 0.62 - 0.17 * gloom ), ashen );
	paint = mix( paint, left * ( 1.0 - mix( 0.9, 0.6, ashen ) * crack ), black );
	sunlit *= 1.0 - 0.66 * ashen * black;
	high += ( 0.02 * smoothstep( 0.0, 0.2, plate.x ) * ( 1.0 - ashen ) + 0.05 * lumps * ashen ) * black;
	// on one side of a plate only, or it would be a ring, which looks like a mark
	return crack * smoothstep( - 0.3, 0.3, plate.w ) * smoothstep( 0.3, 0.55, burnt ) * smoothstep( 0.5, 0.65, plate.y + drift.b ) * smoothstep( 0.46, 0.58, lumps ) * smoothstep( - 0.03, 0.05, drift.r );
}
/** The light of such a cinder. The fires of a burning valley wake it a little. */
vec3 cinderLight( float ember ) { return min( cinders, 0.8 ) * ember * ( 0.7 + 0.5 * vGust ) * vec3( 3.8, 0.74, 0.08 ); }
`;

/** Mud with grass and stones, and the pool. */
const PAINT_GROUND = /* glsl */ `
highp vec2 uvGround = vAt.xz / ${TILE.toFixed(1)};
vec4 fine = texture2D( detailMap, uvGround );
// the same texture, large and turned: no two repeats look alike
vec4 wide = texture2D( detailMap, vec2( uvGround.y, - uvGround.x ) * 0.23 + 0.37 );
float open = vColor.r / 0.8;

vec3 paint = mix( mudDark, mudLight, smoothstep( 0.15, 0.85, fine.r + 0.3 * ( wide.r - 0.5 ) ) );
highp float high = 0.045 * fine.r;

float grown = smoothstep( 0.0, 0.22, vColor.g + 0.75 * ( wide.r - 0.5 ) + 0.4 * ( fine.b - 0.5 ) - 0.42 );
paint = mix( paint, mix( grassDark, grassLight, fine.b ) * ( 0.8 + 0.45 * wide.b ), grown );
high = mix( high, 0.025 + 0.018 * fine.b, grown );

float stone = smoothstep( 0.0, 0.09, fine.g - 1.0 + vColor.b * ( 1.0 - 0.7 * grown ) );
paint = mix( paint, stoneColour * ( 0.45 + 0.75 * fine.g ) * ( 0.8 + 0.4 * wide.g ), stone );
high += 0.05 * stone * fine.g;

// fire has left charcoal, with pale ash round it in flakes
float charred = 0.0;
float burnt = 0.0;
if ( blaze.y > 0.0 ) {
	// from corner to corner a little of it reaches onto the outer hexes, where nothing chars
	charred = smoothstep( 0.1, 0.22, blaze.y );
	burnt = blaze.y + 0.8 * ( fine.r - 0.5 ) + 0.7 * ( wide.r - 0.5 );
	paint = mix( paint, charcoal( paint, burnt, fine.r ), charred );
	float ash = smoothstep( 0.05, 0.35, burnt ) * smoothstep( 0.42, 0.75, fine.b * 0.5 + 0.5 * wide.b + 0.35 * ( fine.r - 0.5 ) ) * charred;
	paint = mix( paint, vec3( 0.2, 0.19, 0.18 ) * ( 0.4 + fine.r ), 0.75 * ash );
}
// where it burnt long ago
float ember = 0.0;
if ( vBurnt > 0.0 ) ember = scorch( paint, high, sunlit, vBurnt, fine );

// mud darkens towards the water, and the water shows the sky
float damp = smoothstep( 0.05, 0.5, vColor.a );
float water = smoothstep( 0.62, 0.7, vColor.a + 0.12 * ( fine.r - 0.5 ) - 0.1 * stone );
paint *= 1.0 - 0.6 * damp;
paint = mix( paint, waterColour, water );
high *= 1.0 - water;
diffuseColor.rgb = paint * open;
`;

const SHINE_GROUND = /* glsl */ `
if ( charred > 0.0 && cinders > 0.0 ) totalEmissiveRadiance += ( 1.0 - water ) * charred * glowIn( burnt, fine.r );
if ( ember > 0.0 ) totalEmissiveRadiance += ( 1.0 - water ) * cinderLight( ember );
float streak = 0.0;
float glance = 0.0;
#ifdef USE_FOG
	if ( damp > 0.0 ) {
		vec3 toEye = normalize( cameraPosition - vAt );
		float ripple = sin( vAt.x * 5.0 + 2.0 * sin( vAt.z * 3.1 + mist.time * 0.35 ) + mist.time * 0.6 ) * sin( vAt.z * 6.3 - mist.time * 0.45 );
		glance = pow( 1.0 - clamp( toEye.y + 0.05 * ripple, 0.0, 1.0 ), 3.0 );
		// the sky lies on it in broken streaks, and gleams in the wet mud
		streak = smoothstep( 0.4, 0.62, wide.r + 0.16 * ripple + 0.12 * ( fine.r - 0.5 ) );
		totalEmissiveRadiance += mix( fogColor, CLEAR_SKY, dawn * water ) * open * ( water * ( 0.03 + 0.13 * streak + 0.6 * glance ) + ( 1.0 - water ) * damp * 0.12 * smoothstep( 0.5, 0.75, fine.r ) );
	}
#endif
`;

/** The mist is thinner over the pool, or it would be as pale as the mist itself. The storm's clouds still show on the water, and flash there too. */
const FOG_GROUND = /* glsl */ `
vec3 clear = gl_FragColor.rgb;
#include <fog_fragment>
gl_FragColor.rgb = mix( gl_FragColor.rgb, clear, 0.65 * water );
#ifdef USE_FOG
	if ( water > 0.0 ) gl_FragColor.rgb += water * ( gloom * outside * fogColor * ( 0.03 + 0.14 * streak ) + flash * FLASHLIGHT * ( 0.008 + 0.05 * streak + 0.2 * glance ) );
#endif
`;

/** The mist lies thinner on pale grass, or it would stand white as frost before the dark pool. */
const FOG_GRASS = /* glsl */ `
vec3 clear = gl_FragColor.rgb;
#include <fog_fragment>
gl_FragColor.rgb = mix( gl_FragColor.rgb, clear, 0.45 );
`;

/** Rock with layers on its faces, and earth, dry grass and stones where it lies flat or in heaps. */
const PAINT_ROCK = /* glsl */ `
highp vec3 upright = cross( dFdx( vAt ), dFdy( vAt ) );
vec3 facing = normalize( upright );
// a face is painted from the side that it looks to, and from both where it looks between them
float sideways = smoothstep( 0.4, 0.6, abs( facing.x ) / ( abs( facing.x ) + abs( facing.z ) + 0.001 ) );
// the beds of the rock dip, all the same way
highp vec3 onFace = ( vAt - vec3( 0.0, 0.2 * vAt.x + 0.14 * vAt.z, 0.0 ) ) / ${FACE_TILE.toFixed(1)};
// Each triangle looks one way, so all of it goes through the same of these questions: a flat top shows no face (see \`level\`), and an
// upright face nothing of what lies on the ground
float face = 0.0;
float bed = 0.0;
if ( facing.y < 0.98 ) {
	if ( sideways < 1.0 ) face = ( 1.0 - sideways ) * texture2D( detailMap, onFace.xy + 0.31 ).a;
	if ( sideways > 0.0 ) face += sideways * texture2D( detailMap, onFace.zy ).a;
	// the layers have their own tones
	highp float height = ${FACE_TILE.toFixed(1)} * onFace.y;
	bed = 0.5 + 0.3 * sin( height * 3.7 + 2.0 * sin( height * 1.3 ) ) + 0.12 * sin( height * 9.1 );
}
vec4 fine = vec4( 0.5 );
if ( facing.y > 0.15 ) fine = texture2D( detailMap, vAt.xz / ${TILE.toFixed(1)} );
float level = smoothstep( 0.55, 0.85, facing.y + 0.25 * ( fine.r - 0.5 ) );
float open = vColor.r / 0.8;

vec3 paint = mix( rockDark, rockLight, smoothstep( 0.25, 0.8, face ) ) * ( 0.5 + 0.7 * bed );
highp float high = 0.07 * face;
// ledges are paler than the faces between them: weather and dust
vec3 top = mix( rockDark, rockLight, 0.2 + 0.8 * fine.r );
paint = mix( paint, top, level );
high = mix( high, 0.05 * fine.r, level );
// what has come down from the cliffs lies in heaps of earth and stones, which are steep but never upright
float loose = smoothstep( 0.35, 0.65, vColor.a + 0.35 * ( fine.r - 0.5 ) ) * smoothstep( 0.15, 0.4, facing.y );
paint = mix( paint, mix( mudDark, mudLight, smoothstep( 0.15, 0.85, fine.r ) ), loose );
high = mix( high, 0.045 * fine.r, loose );
level = max( level, loose );
// worn edges are lighter than the faces beside them
paint *= 1.0 + 1.3 * max( 0.0, open - 1.0 );

float grown = level * smoothstep( 0.0, 0.25, vColor.g + 0.5 * ( fine.b - 0.5 ) + 0.5 * ( fine.r - 0.5 ) - 0.4 );
paint = mix( paint, mix( grassDark, grassLight, fine.b ), grown );
float stone = level * smoothstep( 0.0, 0.09, fine.g - 1.0 + vColor.b );
paint = mix( paint, stoneColour * ( 0.45 + 0.75 * fine.g ), stone );
high += 0.05 * stone * fine.g;
float burnt = 0.0;
if ( blaze.y > 0.0 ) {
	// the heaps burn like the ground beside them, the bare rock does not
	burnt = blaze.y + 0.8 * ( fine.r - 0.5 ) + 0.7 * ( texture2D( detailMap, vec2( vAt.z, - vAt.x ) * ${(0.23 / TILE).toFixed(5)} + 0.37 ).r - 0.5 );
	paint = mix( paint, charcoal( paint, burnt, fine.r ), loose * smoothstep( 0.0, 0.1, blaze.y ) );
}
// the heaps burnt long ago with the ground at their foot
float ember = 0.0;
float old = loose * vBurnt;
if ( old > 0.0 ) ember = scorch( paint, high, sunlit, old, fine );
diffuseColor.rgb = paint * min( open, 1.0 );
// pale rock in full sun would be the brightest thing on the screen
sunlit *= mix( mix( 0.4, 0.55, dawn ), 1.0, loose );
`;

const SHINE_ROCK = /* glsl */ `
if ( blaze.y > 0.0 && cinders > 0.0 ) totalEmissiveRadiance += loose * smoothstep( 0.0, 0.1, blaze.y ) * glowIn( burnt, fine.r );
if ( ember > 0.0 ) totalEmissiveRadiance += cinderLight( ember );
`;

/** Trees, bones, wood and iron: the model has their colours; the detail is a grain along whatever stands upright. */
const PAINT_REMAINS = /* glsl */ `
float grain = texture2D( detailMap, vec2( ( vAt.x + vAt.z ) * 0.9, vAt.y * 0.2 + 0.1 * vAt.x ) ).a;
diffuseColor.rgb = vColor.rgb * vColor.rgb * ( 0.6 + 0.9 * grain );
highp float high = 0.03 * grain;
// what burns is black, and glows where the bark breaks
diffuseColor.rgb *= 1.0 - 0.88 * blaze.z;
sunlit *= 0.75;
`;

const SHINE_REMAINS = /* glsl */ `
if ( blaze.z > 0.0 ) {
	vec4 bark = texture2D( detailMap, vec2( vAt.x + vAt.z, vAt.y - 0.3 * vAt.x ) * 0.55 );
	float crack = smoothstep( 0.56, 0.86, bark.r + 0.2 * sin( vAt.y * 5.0 - windTime * 1.3 + vAt.x * 3.0 + vAt.z * 2.0 ) );
	totalEmissiveRadiance += blaze.z * ( 0.04 + crack ) * mix( vec3( 0.3, 0.022, 0.001 ), vec3( 0.8, 0.12, 0.01 ), crack );
}
`;

/** What the world does to the place where a mesh stands, worked out at its corners: the fires (see firesAt), how much sun would fall there without clouds, the storm (see stormOver) and the gusts of the wind. All of it changes slowly from place to place, but for the edges of the sunlight, and of the storm's clouds on the COARSE corners of the cliffs. */
const WORLD_VARYINGS = /* glsl */ `
#define SHADOWED ( dot( vAt.xz, vAt.xz ) > ${((SHADOW_END - 0.1) ** 2).toFixed(2)} )
varying vec3 vAt;
varying vec4 vWorld;
varying vec3 vStorm;
varying float vGust;
`;
const worldOver = (at) => /* glsl */ `
vWorld = vec4( firesAt( ${at} ), openAt( ${at} ) );
vStorm = stormOver( ${at} );
vGust = gustAt( ${at} );
`;

/** Before the paint of everything but the grass: what fire and sun do here. */
const LOOK_UP = /* glsl */ `
vec3 blaze = vWorld.xyz;
float sunlit = vWorld.w > 0.0 ? vWorld.w * gapAt( vAt.xz ) : 0.0;
`;

/** After the paint: when the clouds break, the colours return a little. */
const REVIVE = /* glsl */ `
diffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, 1.0 + 0.35 * clearing + 0.2 * dawn ) );
`;

/** The light of the fires and of the sun through the gaps in the clouds: `lit` holds how strong the two are. It falls from above. */
const LIGHT_UP = /* glsl */ `
totalEmissiveRadiance += diffuseColor.rgb * ( 0.3 + 0.7 * max( 0.0, dot( normal, viewMatrix[ 1 ].xyz ) ) ) * ( lit.x * FIRELIGHT + lit.y * mix( SUNLIGHT, MORNING, dawn ) );
`;

/** After the lamps: on the morning after the dwarves' victory the sun itself falls low over the edges of the valley, with long shadows. */
const SUN_UP = /* glsl */ `
reflectedLight.directDiffuse *= 1.0 + 4.6 * dawn * lit.y;
`;

/** The storm darkens whatever lies outside the board, and its lightning falls on it from behind the cliffs and from the clouds. */
const STORM_LIGHT = /* glsl */ `
#ifdef USE_FOG
	float outside = vStorm.x;
	float flash = vStorm.z;
	if ( outside > 0.0 ) {
		#ifdef COARSE
			gl_FragColor.rgb *= gloomIn( outside * shadeAt( vFogAt.xz ) );
		#else
			gl_FragColor.rgb *= gloomIn( vStorm.y );
		#endif
		if ( flash > 0.0 ) {
			vec3 facing = normal * mat3( viewMatrix );
			gl_FragColor.rgb += diffuseColor.rgb * flash * FLASHLIGHT * ( 0.3 * max( 0.0, facing.y ) + max( 0.0, dot( facing, vec3( lightning.x, 0.6, lightning.y ) * 0.857 ) ) );
		}
	}
#endif
`;

/** The mist glows with all of it. */
const GLOW = /* glsl */ `
#ifdef USE_FOG
	if ( flash > 0.0 ) gl_FragColor.rgb = outshone( gl_FragColor.rgb, flash );
	gl_FragColor.rgb += fogFactor * ( 0.035 * lit.x * FIRELIGHT + 0.02 * lit.y * SUNLIGHT + 0.03 * flash * FLASHLIGHT );
#endif
`;

const constant = (name, colour, strength) => `const vec3 ${name} = vec3( ${new THREE.Color(colour).multiplyScalar(strength).toArray().map((v) => v.toFixed(4)).join(", ")} );\n`;
/** What the painting of everything in the valley needs for these. */
const WORLD = WIND + LAND + TIDE + STORM + constant("FIRELIGHT", FIRE, 1.25) + constant("SUNLIGHT", SUNBEAM, 1.6) + constant("MORNING", SUNRISE, 0.95) + constant("CLEAR_SKY", MORNING_SKY, 1.6) + constant("FLASHLIGHT", LIGHTNING, 3);

/** Has the wind move what the model's alpha says: a gust bends it downwind, and it trembles there. */
const SWAY = /* glsl */ `
float gust = vGust;
float tremble = sin( windTime * 3.4 + position.x * 1.1 + position.z * 0.8 ) + 0.4 * sin( windTime * 7.9 + position.y * 3.0 );
transformed.xz += downwind * ( windStrength * 0.15 + gust * ( 1.1 + 0.33 * tremble ) ) * 0.13 * color.a;
`;

/**
 * A Lambert material that paints itself with `paint`, whose `high` roughens the surface, adds the light
 * `shine`, and fades into the mist with `fog`. With `sways`, the wind moves it. `burnt` says where to find `vBurnt` for the paint, how far fire
 * burnt the place long ago, and `isCoarse` that the mesh has long edges. `weather` has the
 * uniforms of the weather (see weather.js).
 */
function paintedMaterial(textures, weather, { paint, shine = "", fog = "#include <fog_fragment>", sways = false, burnt = null, isCoarse = false }, parameters) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...parameters });
    const colours = Object.fromEntries(Object.entries(VALLEY).map(([name, colour]) => [name, { value: new THREE.Color(colour) }]));
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, colours, textures, worldUniforms(weather));
        const varyings = WORLD + WORLD_VARYINGS + (burnt ? "varying float vBurnt;\n" : "");
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\n" + varyings)
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;" + worldOver("position.xz") + (burnt ? `vBurnt = ${burnt};` : "") + (sways ? SWAY : ""));
        shader.fragmentShader = shader.fragmentShader
            .replace("void main() {", SHORT_NUMBERS + "void main() {")
            .replace("#include <common>", "#include <common>\n" + (isCoarse ? "#define COARSE\n" : "") + varyings + PARS + Object.keys(colours).map((name) => `uniform vec3 ${name};`).join("\n"))
            .replace("#include <color_fragment>", LOOK_UP + paint + REVIVE)
            .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = roughen( - vViewPosition, normal, high );")
            .replace("#include <emissivemap_fragment>", shine + "vec2 lit = vec2( blaze.x, sunlit );" + LIGHT_UP)
            .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>" + SUN_UP)
            .replace("#include <fog_fragment>", STORM_LIGHT + fog + GLOW);
    };
    material.customProgramCacheKey = () => paint;
    return material;
}

/** Has the wind bend the tufts of grass: the more, the higher above its foot a point lies. A gust lays them down, and shows as it passes over them. */
const BEND = /* glsl */ `
#include <begin_vertex>
vUp = position.y;
vec3 stands = instanceMatrix[ 3 ].xyz;
vAt = stands;
${worldOver("stands.xz")}
vWorld.w = 0.65 * sunAt( stands.xz );
float tremble = sin( windTime * 4.1 + stands.x * 2.9 + stands.z * 2.3 ) + 0.5 * sin( windTime * 9.7 + stands.x * 5.0 );
vec2 blown = downwind * ( 0.15 * windStrength + 1.25 * vGust + 0.12 * ( 0.3 * windStrength + vGust ) * tremble );
float bend = position.y * position.y;
transformed.y *= 1.0 - 0.3 * vGust * bend;
// the instances are turned: the wind blows one way over all of them
transformed += transpose( mat3( instanceMatrix ) ) * vec3( blown.x, 0.0, blown.y ) * bend;
`;

/** Dry grass: dark at the foot, pale at the tips, and lit from both sides like the ground it stands on. */
function grassMaterial(weather) {
    const colours = { grassDark: { value: new THREE.Color(VALLEY.grassDark) }, grassLight: { value: new THREE.Color(VALLEY.grassLight) } };
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, colours, worldUniforms(weather));
        const varyings = "\nvarying float vUp;\n" + WORLD + WORLD_VARYINGS;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>" + varyings).replace("#include <begin_vertex>", BEND);
        shader.fragmentShader =
            "#undef DOUBLE_SIDED\n" +
            shader.fragmentShader
                .replace("#include <common>", "#include <common>" + varyings + "\nuniform vec3 grassDark;\nuniform vec3 grassLight;")
                .replace("void main() {", SHORT_NUMBERS + "void main() {")
                // laid down, it turns its pale sides up
                .replace("#include <color_fragment>", "diffuseColor.rgb = vColor.rgb * mix( grassDark * 0.8, grassLight * 1.1, vUp ) * ( 1.0 + 0.45 * vGust * vUp ) * ( 1.0 - 0.85 * vWorld.y );" + REVIVE)
                .replace("#include <emissivemap_fragment>", "vec2 lit = vWorld.xw;" + LIGHT_UP)
                .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>" + SUN_UP)
                .replace("#include <fog_fragment>", STORM_LIGHT + FOG_GRASS + GLOW);
    };
    material.customProgramCacheKey = () => "grass";
    return material;
}

/**
 * The materials of the valley's meshes; `weather` are the uniforms of the board's weather (see weather.js).
 * The rock and the remains are drawn with flat faces, so their models need no normals.
 */
export function valleyMaterials(renderer, weather) {
    const detail = paintedTexture(renderer, DETAIL_SHADER, DETAIL_SIZE);
    const crust = paintedTexture(renderer, CRUST_SHADER, CRUST_SIZE);
    const textures = { detailMap: { value: detail.texture }, crustMap: { value: crust.texture } };
    const materials = {
        grass: grassMaterial(weather),
        ground: paintedMaterial(textures, weather, { paint: PAINT_GROUND, shine: SHINE_GROUND, fog: FOG_GROUND, burnt: "uv.x" }),
        cliffs: paintedMaterial(textures, weather, { paint: PAINT_ROCK, shine: SHINE_ROCK, burnt: "mapAt( land, position.xz ).a", isCoarse: true }, { flatShading: true }),
        remains: paintedMaterial(textures, weather, { paint: PAINT_REMAINS, shine: SHINE_REMAINS, sways: true }, { flatShading: true }),
    };
    const paint = () => [detail, crust].forEach((texture) => texture.paint());
    return { materials, paint };
}
