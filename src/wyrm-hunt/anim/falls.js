// How each dwarf dies: the settings of the ragdoll (ragdoll.js) that `run.mjs falls` records
// into dwarf-falls.json. The game loads only the recording (see dwarf-clips.js).
import * as THREE from "three";
import { fallGround } from "./dwarf-clips.js";
import { dropRagdoll } from "./ragdoll.js";

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * The killing blow, from the dragon in front of him (+Z): it lifts him off his feet and throws
 * him back, away from it. He goes limp in the air (his muscles' pull falls away over `slack`
 * seconds) and what he holds flies out of his hands. The Archer's crossbow and the Warden's axe were
 * beside the jaws that held him: they leave his hand at once and to his right, or they would fly
 * through the snout (look.mjs contacts, KINDS=death). The numbers come from trying thousands of
 * throws and keeping, for each dwarf, one that ends beside the middle of his hex, where another
 * dwarf can step, with his limbs lying as they would. By dwarf, so that they end differently: the
 * Archer crumples on his side, the Warden is spun round onto his face, his shield beside his head,
 * and the Netter ends on his back, sprawled askew over his net: lying straight, he would look like
 * a living dwarf from his feet. The least change to the clips, even to how their numbers are rounded, tips him over
 * another way: then try throws near these again.
 */
const FALLS = [
    {
        velocity: vec(0.777, 0.865, -0.04),
        spin: vec(-4.759, 3.415, -1.147),
        kicks: { head: vec(-0.145, 0.897, 1.08), lowerlegl: vec(-0.281, 0, 0.658), lowerlegr: vec(-1.113, 0.931, 0.675), upperarmr: vec(-2.058, 1.422, -1.288), lowerarmr: vec(-1.735, -0.566, -0.058) },
        slack: 0.14,
        drops: {
            handslotr: { at: 0.02, velocity: vec(-1.399, -0.651, 0.245), spin: vec(3.23, 1.343, 0.027) },
        },
    },
    {
        velocity: vec(-0.356, 1.831, -0.31),
        spin: vec(-1.219, 2.891, -2.843),
        kicks: { head: vec(0.823, -0.088, 0.934), lowerlegl: vec(0.343, 0.267, -0.696), lowerlegr: vec(0.39, 0.129, -0.788) },
        slack: 0.16,
        drops: {
            handslotr: { at: 0.02, velocity: vec(-1.719, -0.676, -0.482), spin: vec(1.457, -3.153, 3.249) },
            handslotl: { at: 0.15, velocity: vec(0.182, -0.466, 0.437), spin: vec(-3.534, 0.663, 0.61) },
        },
    },
    {
        velocity: vec(-0.022, 1.64, -0.328),
        spin: vec(-1.062, -3.004, -1.63),
        kicks: { head: vec(-0.613, 0.076, -0.39), lowerlegl: vec(0.247, 0.187, 0.169), lowerlegr: vec(0.167, 0.321, 0.266) },
        slack: 0.34,
        drops: {
            handslotr: { at: 0.12, velocity: vec(0.671, 0.143, 0.576), spin: vec(0.986, 2.895, -2.597) },
            handslotl: { at: 0.16, velocity: vec(-0.287, -0.196, 0.844), spin: vec(1.692, -0.662, -1.466) },
        },
    },
].map(({ slack, ...fall }) => ({ ...fall, clip: "Hit_B", clipFrom: 0.1, length: 2.4, muscle: (t) => 16 * Math.exp(-t / slack) + 0.1, ground: fallGround }));

/** Lets dwarf i ({ root, bones, mixer }) fall and returns the recording (see dropRagdoll). */
export function makeFall(dwarf, clips, i) {
    return dropRagdoll(dwarf, clips, FALLS[i]);
}
