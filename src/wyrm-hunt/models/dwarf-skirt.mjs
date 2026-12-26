// How the skirts of the Warden and the Netter hang and swing: plates, mail, cloth and hide over the thighs.
import { blendWeights, bodyWeights, skirtWeights, smoothstep, lerp } from "./dwarf-body.mjs";

/** The bones that move what lies on his trunk: stiff at the arms, which the skin under it is not. */
export const trunkWeights = (p) => bodyWeights([0, Math.max(0.57, p[1]), p[2]]);

/**
 * The bones that move a point of a skirt that reaches far ahead of the hips, from the belt (`top`) to
 * its `hem`. In front (and with `behind`, at the back too) both legs hold it, the more so the nearer
 * `narrow` is to 0, or it would split up to the belt as he walks. What hangs that far ahead of the hip
 * would also fold up over a raised thigh, so there the thigh moves it less, and the shin, which stays
 * upright, pushes it ahead of the knee.
 */
export function longSkirtWeights(top, hem, narrow, behind = false) {
    const legs = skirtWeights(top, hem);
    const far = (z) => smoothstep(0, 0.22, z);
    return (p) => {
        const byThighs = legs([p[0] * lerp(1, narrow, far(behind ? Math.abs(p[2]) : p[2])), p[1], p[2]]);
        const byShins = byThighs.map(([bone, w]) => [bone.replace("upperleg", "lowerleg"), w]);
        return blendWeights(byThighs, blendWeights(trunkWeights(p), byShins, 0.5), 0.4 * far(p[2]));
    };
}
