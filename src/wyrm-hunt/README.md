# Wyrm Hunt

A two-player hex card game for Zam: one player is a dragon trapped in a valley, the other leads three dwarf hunters. Players in a room play each other, or anyone can practise against the computer.

Zam runs a widget as one self-contained HTML file. This folder is the game's source; the build bundles it into `widgets/com.zam.wyrm-hunt/widget.html`.

## Development

| Command | What it does |
| --- | --- |
| `npm run build:wyrm-hunt` | Builds `widgets/com.zam.wyrm-hunt/widget.html` from this folder. |
| `NOMINIFY=1 npm run build:wyrm-hunt` | Builds with a readable script, for debugging. |
| `npm run build:wyrm-hunt -- --watch` | Rebuilds on every change to the scripts. Changes to `style.css` or `index.html` need a plain rebuild. |
| `npm run build:widgets` | Updates `index.json` with the widget's hash and size. Run it before committing. |
| `npm test` | Runs the repo's tests. |
| `npm run anim:wyrm-hunt -- sheet <clip> [views]` | Renders a contact sheet of a dragon clip to `_artifacts/anim/` (views: `side`, `front`, `head`, `top`; `FRAMES=n SIZE=px` set the grid). |
| `npm run anim:wyrm-hunt -- check <clip>` | Lists the clip's faults, worst first: clipping, sinking below the base, sliding feet and jerky joints. |

To try the widget outside Zam, serve the repo (for example `python3 -m http.server` in the repo root) and open `widgets/com.zam.wyrm-hunt/widget.html?theme=dark`. Room games need Zam, but **Practice** works anywhere.

```
python3 -m http.server 8765 --bind 127.0.0.1 --directory ~/sand/wyrm-assets
```

The first build downloads the models into `node_modules/.cache/zam-plugin-build/wyrm-hunt` and compresses them (meshopt, then gzip, which the browser unpacks with `DecompressionStream`). Later builds reuse that cache until `build.mjs` changes.

## Files

| File | Contents |
| --- | --- |
| `index.html` | The page: launch screen, game HUD and rules. |
| `style.css` | All styles. `url("font:<path>")` loads a font file from `node_modules` as a data URL. |
| `game.js` | Entry point: wires the buttons, room sync and start-up. |
| `ui/` | The widget's screens, one module per part: `state.js` (shared state), `room.js` (room events), `lobby.js`, `hud.js`, `hand.js` and `wheel.js` (the hand, and the phone's card wheel), `panel.js` (the controls above the hand, such as the hit tokens of an incoming attack), `turn.js` (the player's turn as a state machine: what they may do now and what they have picked), `choices.js` (taps on cards, hexes and dwarves), `reasons.js` (why a card can't be played), `moves.js`, `practice.js`, `ending.js`, `board-view.js`, `invite.js` and smaller helpers. |
| `rules.js` | The game rules as pure functions. Every device replays the same moves with them. |
| `anim/` | The dragon's animations: `rig.js` (posing moves: body, neck reach, leg and wing-leg IK, wings, tail), `dragon-clips.js` (the clips as pose functions over time), `bake.js` (turns them into three.js clips when the board loads), and the harness that renders and checks them (`harness.js`, `check.js`, `run.mjs`). |
| `ai.js` | The computer player for practice games, at three strengths. |
| `board3d.js` | The 3D board: scene, camera, update and play. Its parts live in `board/`: `geometry.js`, `models.js`, `dragon.js`, `dwarves.js`, `effects.js`, `fire.js` and `card-art.js` (the card pictures). |
| `icons.js`, `icons/` | Icons used in the HUD and on cards. |
| `sfx.js`, `widget-api.js` | Sound effects and the Matrix widget API client shared by Zam's widgets. |
| `build.mjs` | Downloads, trims and compresses the models, then bundles everything into the widget. |

## Credits

| Asset | Author | Licence |
| --- | --- | --- |
| Dwarves (Adventurers Character Pack), valley tiles and scenery (Medieval Hexagon Pack) | Kay Lousberg, [kaylousberg.com](https://kaylousberg.com) | CC0 |
| Dragon ("Dragon Rigged", recoloured and reposed) | na3ee1, [poly.pizza/m/WIOTISRjeX](https://poly.pizza/m/WIOTISRjeX) | CC BY 3.0 |
| Icons | Lorc, Delapouite, Skoll, Carl Olsen, faithtoken ([game-icons.net](https://game-icons.net)) | CC BY 3.0 |
| UI sounds (Casino, RPG, Interface and UI audio packs, converted to MP3 in `sounds/`) | Kenney, [kenney.nl](https://kenney.nl) | CC0 |
| Music: "The Bard's Tale" (lobby), "Medieval: Battle" (game) | RandomMind, [opengameart.org/users/randommind](https://opengameart.org/users/randommind) | CC0 |
| Almendra font | Ana Sanfelippo | SIL Open Font License 1.1 |
| three.js, postprocessing, three-mesh-bvh | their authors | MIT |
| robot3 | Matthew Phillips | BSD 2-Clause |

The rules follow a published board game about a dragon and three dwarves. The widget uses none of that game's art or names.
