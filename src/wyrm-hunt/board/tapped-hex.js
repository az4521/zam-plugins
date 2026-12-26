// Which hex a tap on the board means, for the 3D board and the flat one.
import { DRAGON } from "../ui/scenes.js";

const isSame = (a, b) => a[0] === b[0] && a[1] === b[1];

/**
 * The hex that a tap means, or null. Under it are the `figures`, the nearest first, each { number, hex } (a dwarf's
 * number, or DRAGON), and the `ground` of a hex, or null. A tall figure hides others and the hexes behind it, so
 * what `view` (see update() in board3d.js) shows as a target wins over what stands in front of it. Of two targets the one in front
 * counts, as in a Rally the dragon before a dwarf, but not where the dwarf stands: there is enough of the dragon beside him.
 * Then come the hexes that take a tap without a glow, such as that of a dwarf who could be moved instead of the picked one.
 * Where nothing takes the tap the figure in front counts.
 */
export function tappedHex(view, figures, ground) {
    const [front] = figures;
    if (!view) return front?.hex ?? ground;
    const isHit = (number) => !!view.threats?.some((hit) => hit.target === number);
    const isLit = (hex) => view.targetHexes.some((target) => isSame(target, hex));
    const isTarget = ({ number, hex }) => isHit(number) || isLit(hex) || (number === DRAGON ? view.dragonRing === "target" : view.targetDwarves.includes(number));
    const isTargetGround = () => isLit(ground) || view.dwarves.some(({ pos, alive }, number) => alive && pos && isSame(pos, ground) && isTarget({ number, hex: pos }));
    const standsThere = ({ hex }) => !!ground && isSame(hex, ground);
    if (front && isTarget(front)) return ((front.number === DRAGON && figures.find((figure) => standsThere(figure) && isTarget(figure))) || front).hex;
    if (ground && isTargetGround()) return ground;
    const isPickable = (hex) => !!view.pickableHexes?.some((pickable) => isSame(pickable, hex));
    const behind = figures.find(isTarget) ?? figures.find(({ hex }) => isPickable(hex));
    if (behind) return behind.hex;
    return ground && isPickable(ground) ? ground : (front?.hex ?? ground);
}
