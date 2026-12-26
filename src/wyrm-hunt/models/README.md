# Models

Everything here is made by scripts. Do not edit `dragon.glb` or the `dwarf-*.glb` files by hand. `field.mjs` has the sculpting tools the scripts share: soft shapes that melt into each other, and the mesher that turns them into triangles.

## Dragon

Change `sculpt.mjs` and run `pnpm sculpt:wyrm-hunt`, then `pnpm build:wyrm-hunt`, `pnpm anim:wyrm-hunt record`, `pnpm flat:wyrm-hunt` and the build again.

| File | Contents |
| --- | --- |
| `sculpt.mjs` | The dragon: its body, head, spikes, plates, scars and torn wings, their colours, and which bones move them. |
| `skeleton.json` | The bones in the pose the dragon is sculpted in. The clips in `../anim/` pose these bones, so their names and places must stay. |

The skeleton comes from [Dragon Rigged](https://poly.pizza/m/WIOTISRjeX) by na3ee1, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The model on it is our own. Its scaled hide, back plates and belly scutes were inspired by [dragon low poly](https://sketchfab.com/3d-models/dragon-low-poly-61fc5aab46ab48d49c466343d672cfd9) by PeterB3d; nothing of that model is used.

## Valley

`valley.mjs` makes the ground with its pool, the cliffs, the fallen rock and the places where dry grass grows. `valley-remains.mjs` makes what stands and lies on it: dead trees, thorns, bulrushes, bones, shields, stakes and a broken cart. `valley-land.mjs` has the shape of the land, which both share. The valley has no file here: the build runs these scripts (a few seconds) and caches the result until one of them, `field.mjs` or `build.mjs` changes. So after a change, run `pnpm build:wyrm-hunt` and look with `pnpm look:wyrm-hunt game cards lobby measure`. The build fails when the playable ground does not lie just below y 0, where the bases stand.

- **Shape.** In `valley-land.mjs`, `groundHeight(x, z)` is the ground, and `CLIFFS` says where the foot of the cliffs stands and how high they are, by direction. They are low towards the player and leave every playable hex in sight from the usual height of the camera, whichever way it is turned.
- **Paint.** The ground and the rock have no colours and no normals. Each corner says what lies there (openness to the sky, grass, stones, water or loose earth), and `../board/valley-material.js` paints that with fine detail. The colours are `VALLEY` in `../board/palette.js`.
- **Trees and remains.** `SHAPES` in `valley-remains.mjs` lists the shapes, each made once with colours of its own, and `PLACES` (with `TREES` and `THORNS` of `valley-land.mjs`, which burn in the game) where each of them stands, how it is turned and how large it is. The board joins them all into one mesh, so another place costs nearly no bytes and no draw. The build fails when anything comes within 1.1 of the middle of a playable hex. It does not check that nothing hides a hex: a tree 2.8 high needs its foot about 1.5 outside the board, so turn the camera once round after moving one.
- **More pieces.** `offBoard`, `cliffAt`, `poolward` and `groundHeight` tell whether and where something can stand. Something that stands many times over, like the grass, only needs its places in the model (`placeTufts`): the board draws it as instances (`makeGrass` in `../board/valley.js`), and `BEND` in `../board/valley-material.js` has the wind bend it. A mesh that the camera must keep clear of goes into the board's `obstacles`, in world units and with a `boundsTree`.

## Dwarves

All three dwarves are one body in different clothes. A dwarf is a file `dwarf-<name>.mjs` (`archer`, `warden` or `netter`) that dresses the body, and the `dwarf-<name>.glb` made from it, which the build puts in the game, the card pictures and the tools. For the body, the axes and the shield no other file has to change.

Two things belong to one dwarf but lie in `../board/models.js`:

- **The crossbow's string and bolt** (Archer) are added by the board: `addBowstring`, `STRING_TIP`, `STRING_MIDDLE` and `STRING_DRAW`. They are `STRING` in `dwarf-archer.mjs`, but not in the units you model in: compressing the model centres a weapon on its bounding box and scales it so that half its longest side is 1. Work them out again after every change of the crossbow's outline, or the string floats beside the bow. `../anim/reload.js` counts on the same frame (`BOW_NOSE`, `STIRRUP`, `GRIP_APART`), and on where his quiver is (`QUIVER`, `BOLT_UP`). Change those too when you move the stirrup or the quiver, record again, and look at the pictures of `look.mjs contacts` with `KINDS=reload`: it measures against these numbers.
- **The worn net** (Netter) is added by `addWornNet`, in units of the chest bone, as one mesh of about 1,000 triangles. Its morph targets swing it, and `../board/sway.js` counts on where its shoulders and its hem are. It hangs clear of the cowl and the furs on his shoulders, so look at it again when you change those. It is not part of his model because the board hides it while the net lies on the dragon.

| File | Contents |
| --- | --- |
| `dwarf-body.mjs` | The body (`DwarfBody`): torso, head, beard, hands, legs, boots, skirt, shoulder armour and weapons, with their bone weights, and the export. |
| `dwarf-body-tools.mjs` | The tools it is made with (`Sculpture`): skin, plates, cloth, tubes, hair, braids, fur, rivets, and the baked shadows. |
| `dwarf-skirt.mjs` | How the skirts of the Warden and the Netter follow their legs. |
| `dwarf-body-sculpt.mjs` | The command `pnpm sculpt-dwarf:wyrm-hunt <name>`. |
| `dwarf-archer.mjs` | The Archer: open bronze helmet in an iron frame with a low ridge, mail down to his shoulders, bronze scales over leather and mail, a quiver at his left hip, and his crossbow. Only the front of his head is there, and no body under the coat. |
| `dwarf-warden.mjs` | The Warden: closed helmet with two horns, plate over mail, plated skirt, and his axe and shield. No head under the helmet and no chest under the plate, so nothing can come through them. |
| `dwarf-netter.mjs` | The Netter: pointed hood, furs and rags, a long grey beard in braids, a red sash, and his two axes. Only the front of his head is there, and no body under the coat. |
| `dwarf-body-plain.mjs` | A dwarf in plain clothes that uses every tool once: the example to start from. It is not in the game. |
| `dwarf-body-skeleton.json` | The bones in the pose he is sculpted in, and where each weapon sits in his hands. From KayKit's Adventurers (CC0), whose clips the dwarves play. |
| `../board/dwarf-model.js` | The material all dwarves share. `DETAILS` lists what a dwarf can be made of. |

### A dwarf's file

It exports a function that returns the finished body:

```js
import { DwarfBody, rgb } from "./dwarf-body.mjs";

const STEEL = { kind: "steel", colour: rgb("#3a3d42") };
const HAIR = { kind: "hair", colour: rgb("#2a1c14") };

export default function warden() {
    const dwarf = new DwarfBody({ bulk: 1.15 });
    dwarf.addTorso({ paint: (p) => STEEL });
    dwarf.addBeard({ paint: HAIR });
    dwarf.addWeapon("1H_Axe", (axe) => { /* axe.tube(...), axe.slab(...) */ });
    return dwarf;
}
```

- **Where things are.** He stands in a T-pose, faces +Z with his left hand on +X, his soles at 0 and the crown of his bare head at 1.65. `joint` has the bones: shoulders at (0.21, 1.11), elbows at x 0.45, wrists at 0.71, hips at y 0.52, knees at 0.29. On the board he is 1 high, so 0.1 here is 6 cm of the 1 m he would have there.
- **Left and right.** Pieces are made on his left and mirrored. Give `both: false` for one that is in the middle or only on one side.
- **Paint** is `{ kind, colour }`. `kind` is one of `DETAILS`: `skin`, `steel` (every metal, bronze and brass too), `leather`, `mail`, `cloth`, `hair` (fur too) or `wood`. `colour` comes from `rgb("#hex")`, or is a function of the point and its normal. Shadows, dirt in the gaps and worn edges are added to it, so choose it a little lighter than it should look.
- **Laying armour on him.** `wrap(dwarf.torso, a, b, { rows, angles, lift })` gives rows of points on his surface round the line from `a` to `b`, for `plate` (thick, with worn edges) or `sheet` (cloth). `surfaceFrom` and `onto` find single points. The skin under a tight plate can come through where he bends: give the plate more `lift`, or draw the skin in with `press`.
- **Two materials on one skin.** `paint` is asked for each triangle, so also give the line between the two as one of `cuts`, as the plain dwarf does for his sleeves. Without it the seam is ragged.
- **Leaving out.** Every part of the body is a call of its own. A closed helmet needs no `addHead`, and a skirt hides the legs above its hem (`top` in `addLegs`).
- **Weights.** A piece moves with the skin under it unless it says otherwise in `weights`, a list `[["chest", 1]]` or a function of a point. Use `rigid("head")` for helmets and hoods, `beardWeights` for beards and `skirtWeights(top, hem)` for whatever hangs from the belt. The ragdoll takes the size of a body part from the vertices whose strongest bone it is, so nothing long may hang mainly from the head, an arm or a leg.
- **What swings.** `beardWeights` and `skirtWeights` give a share to two bones that no clip moves, `beard` and `skirt`: on the board, `../board/sway.js` swings them as he moves. It keeps the beard behind his arms and weapons, and the net clear of his base, by numbers in that file (`BEARD_FRONT`, `HEM`): look at them again when you change how far a beard stands out. For the ragdoll and the checks, what hangs from these bones belongs to the chest and the hips.
- **Weapons** are named and placed as the board knows them: an axe (`1H_Axe` in the right hand, `1H_Axe_Offhand` in the left) has its haft along +Y, the hand at the origin and its blade towards -X; the `2H_Crossbow` is longest along +Z, where it points, with its deck up (+Y); the `Barbarian_Round_Shield` faces +Z. The hand leaves room for a haft of radius 0.028. The game's contacts were made for an axe 0.82 long (0.18 of it behind the hand), a crossbow 1.09 long and a shield of radius 0.3.

### Rules

The command fails when his soles are not at 0, his top is above 1.9, he has more than 6,700 triangles with his weapons, or a limb is missing that the ragdoll needs (no vertex moves mainly with an upper leg, say). It does not know what the board adds: the base (240 triangles), the crossbow's string and bolt, and the Netter's net, which count towards the 7,000 triangles and 10 draws a dwarf may have. `pnpm look:wyrm-hunt measure` counts everything. The body without clothes takes about 3,700: torso 850, beard with its locks 820, head 770, hands 520, boots 460, legs 260. Ask for fewer (`triangles`) where armour hides them. A pair of three-layered shoulders takes 530, a skirt 240, a pair of braids about as long as the plain dwarf's 470.

### Trying it out

```sh
pnpm sculpt-dwarf:wyrm-hunt warden && pnpm build:wyrm-hunt
pnpm look:wyrm-hunt dwarves measure
pnpm anim:wyrm-hunt dwarf Running_A,1H_Melee_Attack_Chop,Hit_B 1
pnpm anim:wyrm-hunt record && pnpm anim:wyrm-hunt falls && pnpm build:wyrm-hunt
pnpm look:wyrm-hunt contacts
```

The last two lines fit the fights to him again: how far he leaps in follows his weapon by itself, and `contacts` says what else no longer meets. His death (`falls`) is a throw chosen for the body he had: look at its contact sheet, and try other numbers in `../anim/falls.js` when he no longer lies well.

To try a change of the body itself, sculpt `body-plain` into a file and set `WYRM_DWARF=<that file>` for the build and for the tools: it dresses all three dwarves in it. Changing the body changes every dwarf, so sculpt all of them again afterwards.
