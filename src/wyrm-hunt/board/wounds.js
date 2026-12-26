// What wounds do to the look of the figures. The dragon shows each area it has lost: missing scales,
// shredded wings, a burnt throat and torn legs. A dwarf with little health left is dented, sooty
// and a little bloody. All of it is done by the figures' own shaders, which paint over the models as they
// are and leave out what is torn off (scales, skin, the tip of the Warden's horn, strips of his coat), from
// uniforms that say how badly each is hurt.
//
// Noise is by far the dearest part of it, and most of a figure lies far from its wounds. So each part first asks how near
// its wound is, and works out noise only where that could still make a difference. A limit such as "wBare > - 0.61" is what
// the noise after it can add at most: whoever changes one has to change the other.

import * as THREE from "three";

/** Smooth noise between 0 and 1 with one bump about every unit, for the shaders. */
const NOISE = /* glsl */ `
float wHash( vec3 p ) {
	p = 17.0 * fract( p * 0.3183099 + 0.1 );
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float wNoise( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( mix( wHash( i ), wHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( wHash( i + vec3( 0, 1, 0 ) ), wHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( wHash( i + vec3( 0, 0, 1 ) ), wHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( wHash( i + vec3( 0, 1, 1 ) ), wHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`;

/** The same noise along a line on which y and z are whole numbers, for a quarter of the work. */
const LINE_NOISE = /* glsl */ `
float wLine( float x, vec2 at ) {
	float i = floor( x );
	float f = x - i;
	return mix( wHash( vec3( i, at ) ), wHash( vec3( i + 1.0, at ) ), f * f * ( 3.0 - 2.0 * f ) );
}`;

const vec = (list) => `vec${list.length}(${list.map((x) => x.toFixed(3)).join(", ")})`;
const colour = (hex) => vec3Of(new THREE.Color(hex));
const vec3Of = ({ r, g, b }) => `vec3(${[r, g, b].map((x) => x.toFixed(4)).join(", ")})`;

/* ---- the dragon ---------------------------------------------------------------------------------- */

/**
 * Where each wound to the armour strips the scales: the middle of each patch and how large it is, in the
 * units the dragon is sculpted in (see ../models/sculpt.mjs; its left is on +X). The patches of one
 * wound lie on different sides, so that one shows from wherever the player looks. They keep clear of the GASHES as far as there is room.
 */
const STRIPPED = [
    [[5.5, 4, 23, 5.5], [-7, 0, 12, 5], [-33, 7, 24, 5.5], [1, 1, -17, 4]],
    [[-6, 3.5, 30, 5], [6.5, 1, 8, 4.5], [54, 5, 31, 4], [-2, 0.5, -30, 3.5]],
    [[-3.5, 4, 4, 5], [9, -5, 28, 5], [-54, 5, 31, 4], [4.5, 6, 41, 4.5]],
    [[17, 5, 23, 5.5], [-15, 5, 23, 5], [3, 3, -8, 5], [-4, 9, 45, 4.5]],
];
const PATCHES = STRIPPED.flat();
const PATCHES_EACH = STRIPPED[0].length;

/**
 * Where axes have cut the legs open, in the same units on the left side: each gash runs `from` one end `to` the
 * other, `across` is square to that along the skin. `wound` is the one to the legs that it comes from, and `side` the side
 * it is on (1 is the left; the dragon walks on its arms too).
 */
const HAUNCH = { from: [9, -0.5, 9.5], to: [10.5, -14, 0], across: [0, 0.58, -0.82] };
/** For the player who sees the dragon from behind, with `coarse` lips on both sides, since little else shows there: over the top of the haunch, which goes with the HAUNCH of the other side, and along the back of the arm, near the elbow and near the shoulder. */
const RUMP = { from: [4.6, 1.8, 5.5], to: [10.8, -10, 1.5], across: [0.56, -0.03, 0.83], coarse: 1.8 };
const BY_ELBOW = { from: [17, 4.5, 21.6], to: [25.5, 5.2, 18.9], across: [0.18, 0.69, 0.7], coarse: 1.4 };
const BY_SHOULDER = { ...BY_ELBOW, from: [8, 3.8, 24.5], to: [17.5, 4.5, 21.5] };
const UPPER_ARM = { from: [11, 4.5, 29], to: [23, 8, 21.5], across: [0.53, 0, 0.85] };
const FOREARM = { from: [29.7, 7.4, 23.8], to: [43.7, 5.2, 30.6], across: [-0.4, -0.7, 0.59] };
const GASHES = [
    { ...FOREARM, wound: 0, side: 1 },
    { ...HAUNCH, wound: 0, side: 1 },
    { ...RUMP, wound: 0, side: -1 },
    { ...BY_ELBOW, wound: 0, side: 1 },
    { ...FOREARM, wound: 1, side: -1 },
    { ...HAUNCH, wound: 1, side: -1 },
    { ...RUMP, wound: 1, side: 1 },
    { ...BY_ELBOW, from: [14.5, 4.3, 22.4], wound: 1, side: -1 },
    { ...UPPER_ARM, wound: 2, side: 1 },
    { ...UPPER_ARM, wound: 2, side: -1 },
    { ...BY_SHOULDER, wound: 2, side: 1 },
    { ...BY_SHOULDER, to: [15.5, 4.4, 22.1], wound: 2, side: -1 },
    { from: [8.5, -14, 6], to: [9.5, -22, 0], across: [0, 0.6, -0.8], wound: 2, side: 1 },
];

const DRAGON_PARS = /* glsl */ `
#include <common>
uniform sampler2D hideTex;
/** How many wounds there are in each area: armour, flight, fire and legs. */
uniform vec4 wounds;
varying vec3 vHidePos;
varying vec3 vHideNormal;
varying vec3 vWoundPos;
${NOISE}${LINE_NOISE}
const vec4 PATCHES[ ${PATCHES.length} ] = vec4[]( ${PATCHES.map(vec).join(", ")} );
/** How far \`p\` is from the line from \`a\` to \`b\`. */
float toLine( vec3 p, vec3 a, vec3 b ) {
	vec3 ab = b - a;
	return length( p - a - clamp( dot( p - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) * ab );
}
/**
 * How far out from the wrist or the elbow a wing still has skin in the direction \`turn\` (radians). Nothing but the way
 * out counts, so whatever is left hangs on there: a wound tears a few wide rips, the second leaves strips of the rest.
 */
float skinReach( float turn ) {
	float jagged = wLine( turn * 26.0, vec2( 5.0, 0.0 ) );
	float ripped = mix( 13.0 + 10.0 * jagged, 75.0, smoothstep( 0.4, 0.5, 0.85 * wLine( turn * 5.5, vec2( 1.0, 0.0 ) ) + 0.15 * jagged ) );
	if ( wounds.y < 1.5 ) return ripped;
	return min( ripped, mix( 5.0 + 11.0 * jagged, 45.0 + 14.0 * jagged, smoothstep( 0.56, 0.64, wLine( turn * 11.0, vec2( 9.0, 0.0 ) ) ) ) );
}
/** How deep in a gash \`p\` is, 0 at its lips and less outside (see GASHES); in \`aside\` on which side of its middle. Two short cuts lie beside it. */
float gash( vec3 p, vec3 a, vec3 b, vec3 across, inout float aside ) {
	vec3 ab = b - a;
	float run = length( ab );
	float t = dot( p - a, ab ) / ( run * run );
	float off = dot( p - a, across ) + 0.05 * run * sin( t * 5.0 );
	if ( length( p - a - off * across - clamp( t, 0.0, 1.0 ) * ab ) > 6.0 ) return - 9.0;
	vec3 ends = abs( vec3( t, t - 0.24, t - 0.8 ) - vec3( 0.5, 0.0, 0.0 ) ) / vec3( 0.5, 0.15, 0.13 );
	vec3 wide = vec3( 0.11 * run, 0.45, 0.4 ) * pow( max( vec3( 0.0 ), 1.0 - ends ), vec3( 0.75 ) );
	vec3 deep = wide - abs( off - vec3( 0.0, 3.1, - 2.9 ) ) - run * vec3( 0.5, 0.15, 0.13 ) * max( vec3( 0.0 ), ends - 1.0 );
	// a short cut has no torn lip
	aside = deep.x > max( deep.y, deep.z ) ? off : - 9.0;
	return max( deep.x, max( deep.y, deep.z ) );
}`;

/**
 * The dragon's wounds, on its colour `diffuseColor` and its scaliness `hScaly` (the alpha of its vertices, see
 * scaleHide in models.js: the wings' skin has 0.18, plates 0.3, shingles 0.6, the wings' bare fingers 0.7 and the hide 1).
 */
const DRAGON_WOUNDS = /* glsl */ `
// how much of the dragon a pixel covers
float wPixel = length( fwidth( vWoundPos ) );
if ( wounds.y > 0.0 && abs( hScaly - 0.18 ) < 0.02 && abs( vWoundPos.x ) > 5.0 && ( vWoundPos.z < 30.0 || abs( vWoundPos.x ) > 14.0 ) ) {
	float wOut = abs( vWoundPos.x );
	vec2 wAt = vec2( wOut, vWoundPos.z ) - ( wOut < 25.5 ? vec2( 21.0, 36.0 ) : vec2( 62.0, 34.0 ) );
	float wFar = length( wAt );
	float wTurn = atan( wAt.x, - wAt.y ) + 0.025 * sin( wFar * 0.35 ) + ( vWoundPos.x > 0.0 ? 9.0 : 5.0 );
	float wReach = skinReach( wTurn );
	float wLeft = wReach - wFar;
	if ( wLeft < 0.0 ) discard;
	// the edge has dried pale, and unevenly; the rest is darker with old blood
	float wSteep = ( skinReach( wTurn + 0.01 ) - skinReach( wTurn - 0.01 ) ) / ( 0.02 * max( 4.0, wFar ) );
	float wEdge = wLeft / sqrt( 1.0 + wSteep * wSteep );
	diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#2f0e0b")}, 0.6 * smoothstep( 3.5, 0.5, wEdge ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#a8705c")}, mix( 0.85, 0.4, smoothstep( 0.15, 0.6, wPixel ) ) * smoothstep( 0.9, 0.35, wEdge / max( 0.35 + wNoise( vWoundPos * 0.7 ), wPixel ) ) );
}
if ( wounds.y > 0.0 && hScaly > 0.65 ) {
	// on the ground the wings are folded away behind its arms. Shreds of their skin have dried there, pale and
	// ragged: from the back of each arm, where the skin hung, over its top, and along the bare fingers
	bool wGone = wounds.y > 1.5;
	float wOut = abs( vWoundPos.x );
	float wShred = - 9.0;
	if ( hScaly < 0.75 ) {
		// long streaks: the fingers spread from the wrist, and the last one from the elbow
		vec2 wFrom = vec2( wOut, vWoundPos.z ) - ( wOut < 34.0 ? vec2( 27.0, 21.4 ) : vec2( 62.4, 33.8 ) );
		float wLong = length( wFrom );
		vec3 wStreak = vec3( wLong * 0.1 + 1.5 * atan( wFrom.x, - wFrom.y ) + ( vWoundPos.x > 0.0 ? 3.0 : 12.0 ), 1.4 * vHideNormal.y, 1.4 * vHideNormal.z );
		wShred = 3.0 * ( 0.8 * wNoise( wStreak ) + 0.2 * wNoise( wStreak * 3.0 ) - ( wGone ? 0.42 : 0.66 ) );
	} else if ( wOut > 10.0 && wOut < 56.0 && vWoundPos.z > 14.0 ) {
		float wBehind = vWoundPos.z - 21.4 - 0.35 * abs( wOut - 27.0 );
		float wAlong = wOut + 0.9 * wBehind + ( vWoundPos.x > 0.0 ? 9.0 : 50.0 );
		float wPoint = 0.75 * wLine( wAlong * 0.45, vec2( 21.0, 0.0 ) ) + 0.25 * wLine( wAlong * 1.7, vec2( 27.0, 0.0 ) );
		wShred = mix( - 8.0, 3.5, wPoint ) + ( wGone ? 1.2 : - 0.4 ) - wBehind;
	}
	if ( wShred > - 1.2 ) {
		// blood has dried round each, which would only be specks from afar
		diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#24090a")}, mix( 0.75, 0.3, smoothstep( 0.15, 0.6, wPixel ) ) * smoothstep( - 1.2, - 0.2, wShred ) );
		vec3 wSkin = mix( ${colour("#483830")}, ${colour("#8c7667")}, wNoise( vWoundPos * vec3( 1.3, 1.3, 0.5 ) + 33.0 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, wSkin, smoothstep( 0.0, 0.3, wShred ) );
		hScaly = mix( hScaly, 0.25, smoothstep( 0.0, 0.3, wShred ) );
	}
}
if ( wounds.x > 0.0 && abs( hScaly - 0.18 ) > 0.02 ) {
	float wBare = - 1.0;
	for ( int i = 0; i < ${PATCHES.length}; i ++ ) {
		if ( float( i / ${PATCHES_EACH} ) >= wounds.x ) break;
		wBare = max( wBare, 1.0 - distance( vWoundPos, PATCHES[ i ].xyz ) / PATCHES[ i ].w );
	}
	bool wPlate = abs( hScaly - 0.3 ) < 0.02;
	// whole scales are gone: it follows the grooves between them
	if ( wBare > - 0.61 ) wBare += 0.6 * ( wNoise( vWoundPos * 0.55 ) - 0.5 ) + 0.3 * ( wNoise( vWoundPos * 1.4 ) - 0.5 ) + ( wPlate ? 0.0 : 0.35 * ( 0.45 - hScale ) );
	if ( wBare > 0.0 ) {
		float wRim = smoothstep( 0.2, 0.0, wBare );
		if ( wPlate ) {
			// some plates of its back are split, and their edges chipped
			float wSplit = smoothstep( 0.04, 0.015, abs( wNoise( vWoundPos * vec3( 0.5, 0.4, 0.24 ) + 7.0 ) - 0.5 ) ) * step( 0.45, wNoise( vWoundPos * 0.3 + 15.0 ) );
			float wChip = smoothstep( 0.62, 0.66, wNoise( vWoundPos * 1.9 + 3.0 ) ) * smoothstep( 0.45, 0.25, wBare );
			diffuseColor.rgb = mix( mix( diffuseColor.rgb * 0.68, ${colour("#a88a68")}, 0.35 * wChip ), ${colour("#0f0807")}, max( wSplit, 0.6 * wRim ) );
		} else {
			// shingles have come off, and the hide has lost its scales; their print stays
			if ( abs( vColor.a - 0.6 ) < 0.02 ) discard;
			vec3 wSkin = mix( ${colour("#87624f")}, ${colour("#674637")}, wNoise( vWoundPos * 0.45 + 20.0 ) ) * mix( 0.72, 1.08, smoothstep( 0.05, 0.35, hScale ) );
			diffuseColor.rgb = mix( wSkin, ${colour("#2b0b08")}, 0.85 * wRim );
			hScaly = 0.25;
		}
	}
}
// only its head and its neck
if ( wounds.z > 0.0 && abs( vWoundPos.x ) < 14.0 && vWoundPos.z > 27.0 && vWoundPos.z < 87.0 ) {
	// its own fire has burst out of its throat: from the jaw to the breast and in a strip up its nape, then all round the neck
	bool wAll = wounds.z > 1.5;
	float wThroat = min( toLine( vWoundPos, vec3( 0.0, - 7.0, 41.0 ), vec3( 0.0, 5.0, 51.0 ) ), toLine( vWoundPos, vec3( 0.0, 5.0, 51.0 ), vec3( 0.0, 11.0, 60.0 ) ) );
	float wChar = 1.0 - wThroat / ( wAll ? 10.5 : 8.5 ) - smoothstep( 15.0, 17.5, vWoundPos.y - 0.25 * max( 0.0, 52.0 - vWoundPos.z ) );
	float wNeck = 1.0 - toLine( vWoundPos, vec3( 0.0, 1.0, 40.0 ), vec3( 0.0, 14.0, 50.0 ) ) / 9.5;
	float wNape = 1.0 - toLine( vWoundPos, vec3( 0.5, 9.0, 40.0 ), vec3( 0.0, 21.0, 49.0 ) ) / 4.2;
	wChar = max( wChar, wAll ? wNeck : max( wNape, wNeck + 0.1 - 1.2 * wNoise( vec3( vWoundPos.x * 0.12, vWoundPos.z * 0.3, 4.0 ) ) ) );
	// and has blackened its nose and lips
	wChar = max( wChar, 0.75 - distance( vWoundPos, vec3( 0.0, 16.0, 73.0 ) ) / ( wAll ? 13.0 : 9.0 ) );
	if ( wChar > - 0.3 ) {
	float wBurnt = smoothstep( 0.0, 0.2, wChar + 0.4 * ( wNoise( vWoundPos * 0.5 + 7.0 ) - 0.5 ) + 0.2 * ( wNoise( vWoundPos * 1.7 ) - 0.5 ) );
	// the crust has cracked into flakes, grey with ash on top; the cracks still glow like embers, but hardly once its fire is out
	float wFlake = dot( hAxis, vec3( texture2D( hideTex, hAt.zy * 0.2 ).r, texture2D( hideTex, hAt.xz * 0.2 ).r, texture2D( hideTex, hAt.xy * 0.2 ).r ) );
	vec3 wCrust = mix( ${colour("#0e0a09")}, ${colour("#6b615a")}, smoothstep( 0.4, 0.9, wFlake ) * wNoise( vWoundPos * 0.6 ) );
	wCrust *= mix( 0.6, 1.2, hScale );
	float wCrack = smoothstep( 0.17, 0.04, wFlake );
	wCrust = mix( wCrust, mix( ${colour("#4a1008")}, wAll ? ${colour("#7a2a14")} : ${colour("#bb4820")}, smoothstep( 0.3, 0.9, wCrack ) ), smoothstep( 0.0, 0.4, wCrack ) * smoothstep( 0.1, 0.4, wChar ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, wCrust, wBurnt );
	hScaly = mix( hScaly, 0.3, wBurnt );
	}
}
if ( wounds.w > 0.0 ) {
	float wDeep = - 9.0;
	float wAside = 0.0;
	vec3 wTo;
	WOUND_GASHES
	if ( wDeep > - 2.5 ) {
	wDeep += 0.6 * ( wNoise( vWoundPos * 1.1 ) - 0.5 );
	// dried blood round it, a torn lip along its upper side, and dark inside
	diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#2b0807")}, 0.5 * smoothstep( - 2.2, - 0.3, wDeep ) );
	float wLip = smoothstep( - 0.8, - 0.45, wDeep ) * smoothstep( - 0.4, 0.4, wAside ) * smoothstep( 0.3, 0.45, wNoise( vWoundPos * 0.55 + 40.0 ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#a5705c")}, 0.9 * wLip );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( ${colour("#4a1812")}, ${colour("#2c0d0a")}, smoothstep( 0.1, 0.8, wDeep ) ), smoothstep( - 0.1, 0.15, wDeep ) );
	hScaly = mix( hScaly, 0.25, smoothstep( - 1.0, - 0.4, wDeep ) );
	}
}`;

/** A gash and all around it that gash() asks about lies this near to its middle, squared: half its length and a little for its bend, and the 6 units on every side. */
const reachOf = ({ from, to, coarse = 1 }) => ((0.55 * Math.hypot(...from.map((x, i) => to[i] - x))) / coarse + 6.01) ** 2 * coarse ** 2;

const gashLine = ({ from, to, across, wound, side, coarse = 1 }) =>
    `wTo = vec3( abs( vWoundPos.x ), vWoundPos.yz ) - ${vec(from.map((x, i) => (x + to[i]) / 2))};
	if ( wounds.w > ${wound}.5 && vWoundPos.x * ${side}.0 > 0.0 && dot( wTo, wTo ) < ${reachOf({ from, to, coarse }).toFixed(1)} ) {
		float off = 0.0;
		float deep = gash( vec3( ${side}.0 * vWoundPos.x, vWoundPos.yz ) / ${coarse.toFixed(1)}, ${vec(from.map((x) => x / coarse))}, ${vec(to.map((x) => x / coarse))}, ${vec(across)}, off );${coarse > 1 ? "\n\t\tif ( off > - 9.0 ) off = abs( off );" : ""}
		if ( deep > wDeep ) {
			wDeep = deep;
			wAside = off;
		}
	}`;

/** The dragon's wounds as its shader takes them: { value: Vector4 }, the number of wounds to its armour, flight, fire and legs. */
export const noWounds = () => ({ value: new THREE.Vector4(0, 0, 0, 0) });

/** The parts of the dragon's shader for its wounds: what goes before main(), and what paints them. */
export const dragonWoundShader = { pars: DRAGON_PARS, paint: DRAGON_WOUNDS.replace("WOUND_GASHES", GASHES.map(gashLine).join("\n\t")) };

/* ---- the dwarves --------------------------------------------------------------------------------- */

/** How badly a dwarf with `hp` health left looks hurt, from 0 to 1: he shows nothing until he has two left. */
export const hurtOf = (hp) => (hp > 2 ? 0 : hp === 2 ? 0.6 : 1);

/** Whether parts of dwarf `i` are torn off: only of the Warden, with one health left (see DWARF_HURT). */
export const isTorn = (i, hurt) => i === 1 && hurt > 0.9;

/** The place of cloth among the DETAILS in dwarf-model.js. */
const CLOTH = 4;

/**
 * Where each dwarf bleeds with one health left, on his shoulder and on his head, and how large those patches are: in the
 * pose he was modelled in, 1 high with his left on +X. The Warden's dark steel hides soot and dents from the player
 * above, so he bleeds, and shows his CLAWED armour, with two left already.
 */
const BLEEDS = [
    [[-0.15, 0.73, 0.04, 0.085], [0.06, 0.95, 0.09, 0.06]],
    [[0.18, 0.77, 0.01, 0.085], [-0.04, 1.0, -0.03, 0.1]],
    [[-0.16, 0.74, 0.0, 0.09], [0.06, 0.91, -0.09, 0.08]],
];

/** The dents in each dwarf's armour, on his helmet, on a shoulder and, with one health left, on his chest; the Netter has only a shoulder plate. As for BLEEDS. */
const DENTS = [
    [[0.06, 1.0, 0.06, 0.055], [-0.19, 0.75, 0.03, 0.05], [0.12, 0.62, 0.133, 0.055]],
    [[0.06, 1.01, 0.05, 0.06], [-0.2, 0.77, 0.03, 0.075], [0.12, 0.62, 0.127, 0.06]],
    [[0.16, 0.785, 0.01, 0.05], [0.17, 0.76, -0.05, 0.03], [0.17, 0.75, 0.05, 0.03]],
];

/** Where the dragon's claws have torn the Warden's armour, as the player sees him from above: the middle of three marks side by side, half the length of the longest, which way they run and which way his armour faces there. */
const CLAWED = [
    { at: [-0.05, 1.02, 0.01, 0.14], along: [0.35, 0, 1], facing: [-0.4, 1, 0] },
    { at: [0.2, 0.78, 0, 0.12], along: [0.8, 0, 0.6], facing: [0.2, 1, 0] },
    { at: [-0.02, 0.66, -0.14, 0.14], along: [0.7, -0.7, 0], facing: [0, 0.3, -1] },
].map(({ at, along, facing }) => {
    const run = new THREE.Vector3(...along).normalize();
    return { at, along: run.toArray(), across: new THREE.Vector3(...facing).cross(run).normalize().toArray() };
});

export const DWARF_PARS = /* glsl */ `
#ifdef CREW
/** For a mesh that draws them all, and how much of each shows. */
uniform float hurts[ CREW ];
uniform float opacities[ CREW ];
varying float vWho;
#else
uniform float hurt;
/** Which dwarf he is. */
uniform float who;
#endif
const vec4 BLEEDS[ 6 ] = vec4[]( ${BLEEDS.flat().map(vec).join(", ")} );
const vec4 DENTS[ 9 ] = vec4[]( ${DENTS.flat().map(vec).join(", ")} );
const vec4 CLAWED[ ${CLAWED.length} ] = vec4[]( ${CLAWED.map(({ at }) => vec(at)).join(", ")} );
const vec3 CLAWED_ALONG[ ${CLAWED.length} ] = vec3[]( ${CLAWED.map(({ along }) => vec(along)).join(", ")} );
const vec3 CLAWED_ACROSS[ ${CLAWED.length} ] = vec3[]( ${CLAWED.map(({ across }) => vec(across)).join(", ")} );
/** 1 on the dwarf himself, 0 on what he holds. */
varying float vWorn;
${NOISE}
/** How much of \`p\` lies in the claw marks \`k\` (x), and how much on the bare metal that they have pushed up beside them (y). */
vec2 clawed( vec3 p, int k ) {
	vec3 away = ( p - CLAWED[ k ].xyz ) / CLAWED[ k ].w;
	if ( dot( away, away ) > 1.8 ) return vec2( 0.0 );
	float t = dot( away, CLAWED_ALONG[ k ] );
	float off = dot( away, CLAWED_ACROSS[ k ] ) + 0.15 * t * t + 0.16 * ( wNoise( p * 45.0 ) - 0.5 );
	// one deep, one shorter beside it, and on the other side only a scratch: where each lies, how much shorter it is, where its middle is and how wide it is
	vec4 mark = off < - 0.3 ? vec4( - 0.55 + 0.12 * t, 1.25, 0.3, 0.09 ) : off < 0.22 ? vec4( 0.0, 1.0, 0.0, 0.2 ) : vec4( 0.45 - 0.2 * t, 1.3, - 0.4, 0.06 );
	// each begins wide and runs out thin
	float along = t * mark.y + mark.z;
	float wide = mark.w * sqrt( max( 0.0, 1.0 - along * along ) ) * ( 1.0 - 0.5 * along );
	off -= mark.x;
	return wide > 0.0 ? vec2( smoothstep( wide, 0.5 * wide, abs( off ) ), 5.0 * mark.w * smoothstep( 0.08, 0.02, abs( off - wide - 0.04 ) ) ) : vec2( 0.0 );
}
/** How much of \`p\` a patch of blood round \`at\` covers that has run down from there. */
float bleeding( vec3 p, vec4 at ) {
	vec3 away = p - at.xyz;
	if ( away.y < 0.0 ) away.y *= 0.4;
	float inside = 1.0 - length( away ) / at.w;
	return inside < - 0.55 ? 0.0 : smoothstep( 0.0, 0.35, inside + 1.1 * ( wNoise( vec3( p.x * 34.0, p.y * 11.0, p.z * 34.0 ) ) - 0.5 ) );
}`;

/**
 * What it does to a dwarf's colour `diffuseColor`, in the pose he was modelled in. `dDent` is how
 * deep a dent is there, 0 to 1, for his relief, and `dBlood` how much blood. With WHOLE defined nothing is torn off him: a
 * `discard` costs time even where it never happens.
 */
export const DWARF_HURT = /* glsl */ `
float dDent = 0.0;
float dBlood = 0.0;
vec2 dClaw = vec2( 0.0 );
if ( hurt > 0.0 && ! dPlain ) {
#ifndef WHOLE
	if ( who == 1.0 && hurt > 0.9 && vWorn > 0.5 ) {
		// a horn of the Warden's helmet has broken off, and his coat hangs in burnt shreds
		float dLeft = 1.0;
		if ( vDetailPos.x > 0.17 && vDetailPos.x < 0.26 && vDetailPos.y > 0.9 ) dLeft = 1.01 + 0.03 * wNoise( vDetailPos * 50.0 ) - vDetailPos.y;
		else if ( dKind == ${CLOTH} && vDetailPos.y < 0.34 ) dLeft = vDetailPos.y - 0.1 - 0.22 * smoothstep( 0.25, 0.75, wNoise( vec3( vDetailPos.x * 30.0, vDetailPos.z > 0.0 ? 8.0 : 3.0, 3.0 ) ) ) - 0.04 * wNoise( vec3( vDetailPos.x * 70.0, vDetailPos.y * 12.0, 3.0 ) );
		if ( dLeft < 0.0 ) discard;
		diffuseColor.rgb *= gl_FrontFacing ? mix( 0.25, 1.0, smoothstep( 0.0, 0.035, dLeft ) ) : 0.25;
	}
#endif
	if ( DETAIL_METAL[ dKind ] > 0.0 && vWorn > 0.5 ) {
		// dents in his armour: dark, with a bright lip above where the metal is bare
		float dLip = 0.0;
		for ( int i = 0; i < 3; i ++ ) {
			if ( i == 2 && hurt < 0.9 ) break;
			vec4 dAt = DENTS[ int( who ) * 3 + i ];
			vec3 dFrom = ( vDetailPos - dAt.xyz ) / dAt.w;
			if ( dot( dFrom, dFrom ) > 3.1 ) continue;
			dFrom += 0.5 * ( wNoise( vDetailPos * 28.0 + float( i ) ) - 0.5 );
			// longer than wide, each the other way round
			dFrom += 0.7 * dot( dFrom, vec3( 0.7, i == 1 ? - 0.7 : 0.7, 0.0 ) ) * vec3( 0.7, i == 1 ? - 0.7 : 0.7, 0.0 );
			float dWay = length( dFrom );
			dDent = max( dDent, smoothstep( 1.0, 0.3, dWay ) );
			dLip = max( dLip, smoothstep( 0.25, 0.0, abs( dWay - 1.05 ) ) * smoothstep( - 0.2, 0.5, dFrom.y ) );
		}
		diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - 0.75 * dDent ), diffuseColor.rgb * 1.8 + 0.08, dLip );
		if ( who == 1.0 ) for ( int i = 0; i < ${CLAWED.length}; i ++ ) dClaw = max( dClaw, clawed( vDetailPos, i ) );
	}
	// soot rises from his hem and hangs at the top of his head; only a little on his face and on what he holds.
	// The dusty rest is a little lighter, so that he stands out from the ground as well as before, but for grey steel, which stays dark and takes more soot
	float dWarm = smoothstep( 0.1, 0.5, 1.0 - diffuseColor.b / max( 1e-3, diffuseColor.r ) );
	float dSmoke = 0.8 * ( 0.7 * wNoise( vDetailPos * 6.0 + 11.0 + 9.0 * who ) + 0.3 * wNoise( vDetailPos * 19.0 ) ) + ( DETAIL_METAL[ dKind ] > 0.0 ? 0.06 * ( 1.0 - dWarm ) : 0.0 )
		+ vWorn * ( 0.35 * smoothstep( 0.34, 0.08, vDetailPos.y ) + 0.3 * smoothstep( 0.92, 1.12, vDetailPos.y ) );
	float dSoot = smoothstep( 0.54 - 0.1 * hurt, 0.72 - 0.1 * hurt, dSmoke ) * ( 0.5 + 0.35 * hurt ) * mix( 0.25, 1.0, vWorn ) * ( dKind == 0 ? 0.4 : 1.0 );
	float dDust = mix( 0.1, 0.48, dWarm );
	diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 + dDust * hurt ) + 0.012 * hurt, ${colour("#14110f")}, dSoot );
	// a little blood: a few smears below his head, and also from his shoulder and his head (see BLEEDS)
	if ( vDetailPos.y < 0.8 ) dBlood = smoothstep( 0.66, 0.74, wNoise( vDetailPos * 6.5 + 31.0 + 9.0 * who ) ) * mix( 0.5, 1.0, vWorn ) * smoothstep( 0.8, 0.76, vDetailPos.y );
	if ( dBlood > 0.0 ) dBlood *= smoothstep( 0.62, 0.74, 0.75 * wNoise( vec3( vDetailPos.x * 26.0, vDetailPos.y * 8.0, vDetailPos.z * 26.0 ) + 50.0 ) + 0.25 * wNoise( vDetailPos * 60.0 ) );
	if ( hurt > 0.9 || who == 1.0 ) {
		vec4 dSize = vec4( 1.0, 1.0, 1.0, hurt > 0.9 ? 1.0 : 0.7 );
		dBlood = max( dBlood, vWorn * max( bleeding( vDetailPos, dSize * BLEEDS[ int( who ) * 2 ] ), bleeding( vDetailPos, dSize * BLEEDS[ int( who ) * 2 + 1 ] ) ) );
	}
	diffuseColor.rgb = mix( diffuseColor.rgb, ${colour("#4e0f0b")} * ( 0.55 + 0.7 * dHeight ), 0.9 * dBlood );
	// the marks of the claws show through soot and blood
	diffuseColor.rgb = mix( mix( diffuseColor.rgb, ${colour("#8a857d")}, dClaw.y * ( 1.0 - dBlood ) ), ${colour("#0b0908")}, dClaw.x * ( 1.0 - 0.4 * dBlood ) );
}`;
