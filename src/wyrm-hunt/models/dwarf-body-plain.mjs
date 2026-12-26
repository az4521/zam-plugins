// A plain dwarf: the shared body in the simplest clothes that use every tool once. No part of the
// game; it shows how a dwarf's file looks (see README.md) and proves a change to the body:
//
//   node src/wyrm-hunt/models/dwarf-body-sculpt.mjs body-plain _artifacts/look/dwarf-body/plain.glb
//   WYRM_DWARF=_artifacts/look/dwarf-body/plain.glb node src/wyrm-hunt/build.mjs   (and look.mjs, anim/run.mjs)
import { DwarfBody, allRound, beardWeights, joint, mottled, rgb, rigid, smoothstep, spread, surfaceFrom, wrap } from "./dwarf-body.mjs";

const SKIN = { kind: "skin", colour: mottled(rgb("#a8755a"), 0.12, 0.05) };
const HAIR = { kind: "hair", colour: rgb("#4c3423") };
const HAIR_LIGHT = { kind: "hair", colour: rgb("#634732") };
const TUNIC = { kind: "cloth", colour: mottled(rgb("#5b5f55"), 0.12) };
const MAIL = { kind: "mail", colour: rgb("#8b8d90") };
const LEATHER = { kind: "leather", colour: mottled(rgb("#5a3a24")) };
const SOLE = { kind: "leather", colour: rgb("#241a13") };
const STEEL = { kind: "steel", colour: mottled(rgb("#70757c"), 0.15) };
const WORN = rgb("#b9bdc2");
const BRASS = { kind: "steel", colour: rgb("#a07a3a") };
const WOOD = { kind: "wood", colour: rgb("#4e3724") };
const FUR = { kind: "hair", colour: rgb("#6f665a") };

/** Above 0 on the part of the arms that lies more than `from` from his middle, below 0 on the rest of him. */
const armFrom = (from) => (p) => Math.abs(p[0]) - from;
const sleeve = armFrom(0.33);
const glove = armFrom(0.46);

export default function plain() {
    const dwarf = new DwarfBody();
    dwarf.addTorso({
        paint: (p) => (glove(p) > 0 ? LEATHER : sleeve(p) > 0 ? MAIL : TUNIC),
        cuts: [sleeve, glove],
        // drawn in under the bracers
        press: (p) => 0.014 * smoothstep(0.47, 0.52, Math.abs(p[0])) * smoothstep(0.71, 0.67, Math.abs(p[0])),
    });
    dwarf.addLegs({ paint: () => LEATHER, top: 0.35 });
    dwarf.addBoots({ paint: LEATHER, sole: SOLE });
    dwarf.addHands({ paint: SKIN });
    dwarf.addHead({ paint: SKIN });
    dwarf.addBeard({ paint: HAIR, tones: [HAIR, HAIR_LIGHT], end: 0.66, lift: 0.035 });

    // cloth: a gathered skirt with a torn hem
    dwarf.addSkirt({ paint: TUNIC });
    // plates: a belt with its buckle, shoulders, bracers
    const [low, high] = [[0, 0.5, 0], [0, 0.7, 0]];
    dwarf.plate(wrap(dwarf.torso, high, low, { rows: [0.3, 0.72], angles: allRound(22), lift: 0.036 }), LEATHER, { closed: true, both: false, thickness: 0.036 });
    const front = surfaceFrom(dwarf.torso, [0, 0.598, 0], [0, 0, 1], 0.048);
    dwarf.block(front, [0.055, 0.05, 0.012], BRASS, { both: false });
    dwarf.rivets([0.6, 1.0, 1.4].map((a) => surfaceFrom(dwarf.torso, [0, 0.602, 0], [Math.sin(a), 0, Math.cos(a)], 0.036)), 0.011, BRASS, { field: (p) => dwarf.torso(p) - 0.032 });
    dwarf.addPauldrons({ paint: STEEL, rim: WORN });
    dwarf.plate(wrap(dwarf.torso, joint["lowerarm.l"], joint["wrist.l"], { rows: [0.2, 0.55, 0.85], angles: spread(-1.9, 1.9, 7), zero: [0, 1, 0], lift: 0.014 }), STEEL, { rim: WORN });
    dwarf.plate(wrap(dwarf.head, [0, 1.5, -0.01], [0, 1.6, -0.01], { rows: [0.62, 0.3], angles: allRound(14), lift: 0.012 }), LEATHER, { closed: true, both: false, weights: rigid("head") });
    // hair: two braids beside the beard
    const beside = [[0.12, 1.2], [0.13, 1.08], [0.115, 0.94]].map(([x, y]) => surfaceFrom(dwarf.beard, [x * 0.8, y, 0.15], [0.25, 0, 1], 0.014));
    dwarf.braid(beside, 0.026, HAIR_LIGHT, { tie: BRASS, weights: beardWeights });
    // fur round the tops of the boots
    const cuff = allRound(9).concat(0).map((a) => ({ p: surfaceFrom(dwarf.boot, [0.171, 0.272, 0.004], [Math.sin(a), 0, Math.cos(a)], -0.004), out: [Math.sin(a), 0, Math.cos(a)] }));
    dwarf.fur(cuff, { length: 0.06, width: 0.035, droop: 1.2, paint: FUR, weights: rigid("lowerleg.l") });
    dwarf.addDirt();

    dwarf.addWeapon("1H_Axe", (axe) => {
        const single = { both: false };
        axe.tube([[0, -0.2, 0], [0, 0.1, 0], [0, 0.4, 0], [0, 0.62, 0]], () => 0.024, WOOD, { ...single, blunt: true, up: [0, 0, 1] });
        axe.tube([[0, -0.03, 0], [0, 0.09, 0]], () => 0.029, LEATHER, { ...single, blunt: true, up: [0, 0, 1] });
        // the head, seen from the side it faces: a bearded blade with a thin edge, and a hammer behind
        const head = [[0.05, 0.47], [0.05, 0.57], [-0.06, 0.575], [-0.2, 0.66, 0], [-0.25, 0.53, 0], [-0.24, 0.38, 0], [-0.17, 0.29, 0], [-0.12, 0.42], [-0.05, 0.465]];
        axe.slab(head, 0.034, STEEL, { ...single, rim: WORN, bevel: 0.022 });
    });
    return dwarf;
}
