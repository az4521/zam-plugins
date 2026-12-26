# Wyrm Hunt

A two-player hex card game for Zam: one player is a dragon trapped in a valley, the other leads three dwarf hunters. Players in a room play each other, or anyone can practise against the computer.

Zam runs a widget as one self-contained HTML file. This folder is the game's source; the build bundles it into `widgets/com.zam.wyrm-hunt/widget.html`.

## Development

| Command | What it does |
| --- | --- |
| `pnpm build:wyrm-hunt` | Builds `widgets/com.zam.wyrm-hunt/widget.html` from this folder. |
| `NOMINIFY=1 pnpm build:wyrm-hunt` | Builds with a readable script, for debugging. |
| `pnpm build:wyrm-hunt --watch` | Rebuilds on every change to the scripts. Changes to the styles or `index.html` need a plain rebuild. |
| `pnpm build:widgets` | Updates `index.json` with the widget's hash and size. Run it before committing. |
| `pnpm test` | Runs the repo's tests. |
| `pnpm vitest run src/wyrm-hunt` | Runs only this game's tests. |
| `pnpm build:wyrm-hunt:web` | Builds the game as a website in `_artifacts/wyrm-hunt-web/`: a small `index.html` and hash-named files that a service worker caches, so returning visitors download only what changed. |
| `pnpm dev:wyrm-hunt` | Builds the online version and runs it with its match server on this computer, at `http://localhost:8787`. The password is `dragon`. |
| `pnpm build:wyrm-hunt:online` | Builds the online version into `_artifacts/wyrm-hunt-online/`. |
| `pnpm deploy:wyrm-hunt` | Runs this game's tests, builds the online version and deploys it to Cloudflare. |
| `pnpm preview:wyrm-hunt` | Bakes the picture chat apps show for a match link, `online/preview.jpg`, from the invite card the built widget posts into a Matrix room. Run it after the card or the side pictures change, then build the online version again. |
| `pnpm online:wyrm-hunt password [off]` | Asks for a new password for creating online matches, or with `off` lets anyone create them. |
| `pnpm sculpt:wyrm-hunt` | Makes the dragon's model, `models/dragon.glb`, from `models/sculpt.mjs`. What to run after it is in [models/README.md](models/README.md). |
| `pnpm sculpt-dwarf:wyrm-hunt <name>` | Makes a dwarf's model, `models/dwarf-<name>.glb`, from `models/dwarf-<name>.mjs`; build again after it. How to write one is in [models/README.md](models/README.md). |
| `pnpm anim:wyrm-hunt sheet <clip> [views]` | Renders a contact sheet of a dragon clip to `_artifacts/anim/` (views: `side`, `front`, `head`, `top`; `FRAMES=n SIZE=px` set the grid). |
| `pnpm anim:wyrm-hunt record` | Records the dragon's clips, the Archer's reload, his grip on the crossbow, and how far each dwarf leaps in for his strike to land and where the bolts do, in `anim/clips.json`, which the game plays. Run it after changing `anim/dragon-clips.js`, `anim/contact.js`, `anim/strikes.js`, `anim/landings.js`, `anim/grip.js`, `anim/reload.js`, `anim/rig.js` or the model of the dragon or a dwarf, then build again; a test fails until you do. It takes about two minutes. |
| `pnpm anim:wyrm-hunt check <clip>` | Lists the clip's faults, worst first: clipping, sinking below the base, sliding feet and jerky joints. |
| `pnpm anim:wyrm-hunt blows [clip]` | Strikes the dragon from up to eight sides in every clip a blow can land in, and lists how far its reaction turns a bone and what clipping it adds. Run it after changing `anim/reaction.js` or one of those clips. |
| `pnpm anim:wyrm-hunt dwarf <clip,clip> [0-2]` | Renders a contact sheet of a dwarf's clips (0 Archer, 1 Warden, 2 Netter); `EYE=x,y,z` moves the camera. |
| `pnpm anim:wyrm-hunt falls` | Makes the dwarves' deaths again with the ragdoll and records them in `anim/dwarf-falls.json`. Run it after changing `anim/falls.js`, `anim/ragdoll.js`, `anim/dwarf-clips.js`, `anim/grip.js`, `anim/recording.js`, `board/models.js`, `board/dwarf-model.js`, `board/geometry.js` or the dwarves' models, and after `record` when it changed the Archer's grip, then build again; a test fails until you do. After changing `anim/falls.js`, also run `KINDS=death pnpm look:wyrm-hunt contacts`. It takes a few seconds and prints how far from the middle of his hex each of them and his things come to lie: at most 1.05. |
| `pnpm film:wyrm-hunt [scene[:view] ...]` | Films the 3D board playing fixed scenes (a bite, a flight, a death) to `_artifacts/film/`, at an even frame rate however slow the machine is (needs ffmpeg). `PLAIN=1` leaves out the valley, which is much quicker. The scenes are in `anim/film-scenes.js`, the other options in the header of `anim/film.mjs`. |
| `pnpm reel:wyrm-hunt [scene ...]` | Films every scene in the valley with its title on it and joins them into one video to share, `_artifacts/film/reel.mp4`. Run it again after the animations change; naming scenes films only those again. A new scene in `anim/film-scenes.js` joins the reel by itself. |
| `pnpm shots:wyrm-hunt [scene ...]` | Screenshots the built widget in fixed situations (the hands, a card's two options, the phone layout, every card picture) to `_artifacts/shots/`. Every run gives the same game. `BOARD_KIND=flat` shows the flat board. |
| `pnpm look:wyrm-hunt <command ...>` | Pictures and measurements of the look, from fixed cameras, to compare two builds: `dwarves`, `dragon`, `outlines`, `game`, `hexes`, `world` (how the valley shows who is winning, and its storm), `wounds` (every wound that shows on the dragon and the dwarves, and how much of each figure it changes from the game's camera; it fails when a wound is too faint), `cards`, `lobby` and `measure`. `OUT=<name>` puts them in `_artifacts/look/<name>/`, and `compare <A> <B>` puts two such folders side by side. The commands are in the header of `look.mjs`. |
| `pnpm look:wyrm-hunt contacts` | Plays every strike, bite, guard, bolt, dive and high five of all three dwarves, and prints how far weapon, jaws or hands are from what they touch when they land (at most 0.04), and the Archer's hands and foot from the string, a spare bolt and the stirrup as he reloads (at most 0.03), with a picture of each in `contacts.html`. It also plays the death of each dwarf next to the dragon, and fails when a weapon he holds or drops is in the dragon for longer than 0.05 s at a time. Run it after changing a dwarf's weapons or body, or a clip in which he fights. `KINDS`, `SIDES` and `WAITS` pick some. |
| `pnpm look:wyrm-hunt screens` | Pictures of every moment in which the player looks for something or has to tap something, for both sides, on both boards, at every size the game serves. The sizes and moments are `SIZES` and `MOMENTS` in `jig.mjs`. `SIZES=600x600,360x640`, `MOMENTS=option,hits2`, `BOARD_KIND=flat` and `THEME=light` pick some, for the two checks below too. The scripts see no tips but in the moments that name one (`lesson`). |
| `pnpm look:wyrm-hunt reach` | Measures in the same moments what covers each hex, figure, button and readout, and how large they are (`reach.json`). It fails when something is covered, missing or smaller than a finger. Which controls each moment needs is in its `needs` in `jig.mjs`, and how to find each kind in `CONTROLS` there: a change that moves, renames or drops a control changes it there too. |
| `pnpm look:wyrm-hunt taps` | Makes the taps a player makes by mistake, with the mouse or, at the phones' sizes, a finger, and notes what the game says to each (`taps.json`). It fails when the game says nothing, when nobody could read it, when it stands far from the tapped hex, when something lies over what is tapped, and when the cursor was a hand there. An answer is a `.notice` or any element with the attribute `data-answer`. |
| `pnpm look:wyrm-hunt smoke` | Plays the built widget once through on both boards, and in a browser without WebGL, with real clicks: a practice game for each side and one move of every kind. It fails on any error in the page. |
| `pnpm look:wyrm-hunt play <n>` | Plays n whole practice games on each board by random taps, drags and keys, with the window changing its size and the page loaded again in between. After every move it holds the screen against the state of the game, and it fails when anything differs, when a figure slides, lies or stands wrongly, when a tap does not do what the game says, or on any error (`play.json`, and a picture of each game with a fault). `SEED=17 BOARD_KIND=flat pnpm look:wyrm-hunt play 1` plays game 17 of the flat board again, and `TRACE=1` prints its steps. Most games go the same way again, but about one in three does not, so a fault may need several tries; its last steps are in `play.json`. The game's own time runs as fast as the computer can: 100 games on each board take about 8 minutes with `WYRM_GPU=1`. |
| `pnpm look:wyrm-hunt counts [part ...]` | Measures the built widget's speed (start, frame times, memory, the hand) and lists its animations' faults in `counts.json`. Needs `WYRM_GPU=1`. |
| `pnpm flat:wyrm-hunt [picture ...]` | Bakes the flat board's pictures from the built widget's 3D board: `valley`, `dragon`, `dwarves`, `cards`, or all of them. It fails if a pose is cut off, and puts labelled previews in `_artifacts/flat/`. Run it after changing the models, the animations, the valley or the card pictures, then build again. Needs ffmpeg. |
| `pnpm handperf:wyrm-hunt [case ...]` | Plays fixed bursts of erratic swipes, hovers and taps on the built widget's hand, with the CPU slowed to about a phone's speed, and reports frame times and the main-thread tasks that took longer than a frame. Options are in the script's header. |
| `pnpm phoneperf:wyrm-hunt [case ...]` | Plays fixed bursts of input on the whole game, in the browser of a connected Android phone or on this computer, and reports how many frames kept up with the screen, what they cost, and how long the board took to start. See [Measuring speed](#measuring-speed). |
| `pnpm sounds:wyrm-hunt` | Encodes the sounds from their original recordings, listed in `sounds/sources.mjs` (needs ffmpeg). `--compare` writes `sounds/compare.html` to choose bitrates by ear. |

The commands that draw use a software renderer, which works everywhere but needs minutes. `WYRM_GPU=1` draws on the graphics card instead (on Windows). Run `handperf` without it: its budgets are the software renderer's. `reach` and `taps` compare with an earlier run in `BASE=<name>`, for example of the branch before a change: then only what is new or worse fails, and any control that is missing. Build the widget before you run `screens`, `reach` or `taps`: they refuse a committed one of 1.24 or before. `WIDGET_FILE=<path>` has the commands that open the built widget open another one; those that draw the models or clips by themselves still show this checkout.

### Measuring speed

`phoneperf.mjs` measures the built widget. On a phone it needs the setup in its header. On this computer it starts a browser by itself: `WYRM_GPU=1 EMULATE=1 pnpm phoneperf:wyrm-hunt camera`, with `WIDGET_FILE=<path>` for another build.

The cases are `idle`, `camera` (turns and pinches with short rests), `erratic` (15 s of flicks, reversals and pinches; on a phone no finger is down for half of that), `action` (a fight), `wheel` (swipes and taps on the hand) and `start` (only loads the page). `camera-dwarves`, `erratic-dwarves` and `wheel-dwarves` play the other side. All but `action` play in a game that has just begun, where the dragon stands alone on the board. `camera-game` and `erratic-game` have the dwarves on it too: take these to see what a part of the board costs.

| Setting | What it does |
| --- | --- |
| `EMULATE=1`, `EMULATE=2560x1440@1` | Runs on this computer, as a phone or as a screen of that size and pixel ratio. |
| `IFRAME=1` | Runs the widget in an iframe with the sandbox of the Zam app (`look/speed-frame.html`). In Chrome on Android its long frames are not known. |
| `FIXED=1.0` | Holds the board at that resolution, and has it draw idle motion at every refresh. |
| `PARTS=post,ground` | Switches one part of the board off after another within one page and prints what each costs. `PARTS=all` takes every part of `look/speed-parts.js`, and `sharp1.5` plays at that resolution. A phone that keeps up with its screen shows no graphics cost, so add `FIXED=2.0` there. |
| `GPUTIME=1` | Times the graphics card, in browsers that allow it. Chrome on a Mali phone does not. |
| `VSYNC=0`, `THROTTLE=4`, `ALLOC=1`, `PROFILE=1`, `SETUP='<js>'`, `BOARD=0` | See the header of `phoneperf.mjs`. |

How to read the numbers:

- **Within one refresh** is the share of drawn frames after which the page's next refresh came on time. A median at the refresh rate says nothing.
- **Under a moving finger** and **without one** are counted apart, because Chrome on Android refreshes a page 120 times a second only while a finger moves on it, and 60 times otherwise. So `idle` and `action` run at 60 there, however fast the board is. The tool measures both rates in the lobby, where the board rests.
- **Resolution over time** shows how the board lowered or raised its sharpness. Two builds compare only at the same resolution: use `FIXED`. Without it the board starts where the last play from the same address left off, or a step above (`wyrmhunt.sharpness` in the browser's storage). A phone starts at 1.3 the first time, and always in an iframe like the Zam app's, which stores nothing.
- **Script per drawn frame** compares only at the same `FIXED` and within one call: a phone's processor changes its clock with the load. On the CMF Phone 1 the same build differs by up to 4% between two calls and by 9% between two single plays. Compare builds in turn (A B, B A), and only numbers of the same version of the tool.
- **Graphics card time** depends on the card's clock, which falls when the card has little to do. So do not subtract or compare two such times, unless `VSYNC=0` and many pixels keep the card busy in both. `PARTS` prints them without a cost.
- **`start`** prints when the board stood, and when its pictures were done: after the shaders of the figures, which come behind the first frame, and on a large, fine screen after sharper pictures for the lobby. Builds with `board/start-marks.js` also print each step, because `?perf` sets a performance mark there. The first page of a new browser compiles every shader, so it takes seconds longer than the next.
- A line that starts with **`VOID`** (a lost WebGL context, a hidden page, disturbed timers) means that the run counts for nothing. The exit code is then 1.

To try the widget outside Zam, serve the repo (for example `python3 -m http.server` in the repo root) and open `widgets/com.zam.wyrm-hunt/widget.html?theme=dark`. Room games need Zam, but **Practice** works anywhere.

## Online matches

The online version lets two people play by sharing a link, in any browser. It is the web build plus online matches, served by a Cloudflare Worker (`online/worker.js`). Each match has its own small server, a Durable Object (`online/match-server.js`), which deals the cards, checks every move and sends each player only their own hand. The match logic itself is plain functions in `online/match.js`, with its tests next to it.

1. A player picks a side and presses **Play with a friend**. Creating a match needs the password, which the browser remembers.
2. The friend opens the link, types a name and presses **Join**. Anyone who opens the link later watches.
3. After a game, either player can offer a rematch on the same link.

Practice against the computer needs no password and no server. The widget and `--web` builds leave the online code out: it enters through `online/entry.js`, which hands the interface its hooks in `ui.online`.

The password is the Worker secret `CREATE_PASSWORD`. Without it, nobody can create matches, so a first deployment stays closed until you run `pnpm online:wyrm-hunt password`. `online/wrangler.jsonc` holds the Worker's settings.

Before the first deployment, log in to the Cloudflare account that should run the game. These commands, run in the repo root, keep that login separate from your other projects:

```sh
pnpm exec wrangler auth create wyrm-hunt
pnpm exec wrangler auth activate wyrm-hunt src/wyrm-hunt/online
```

The Cloudflare free plan's daily limits cover a whole account, so give the game an account of its own.

Matches are deleted 24 hours after their last move. A deployment briefly disconnects everyone; pages reconnect and matches continue.

## Models

The models of the dragon and the dwarves are in `models/`. The first build downloads the dwarves' clips and makes the valley (`models/valley.mjs`), which takes a few seconds, and caches both in `node_modules/.cache/zam-plugin-build/wyrm-hunt`. Later builds reuse that cache until `build.mjs`, a model in `models/`, a script of the valley or one that packs the models changes.

## How the widget is packed

A widget is a single HTML file, so its size is what players download. The build makes it small in four steps:

1. **Whatever the game never uses of its libraries stays out** (`trim.mjs`), most of all of three.js: kinds of materials, lights and textures it has none of, with their parts of the shaders, and methods nobody calls. The graphics card gets the same shaders. When the game begins to use such a thing, the build stops and names it, or its stand-in throws when it is called: take it off the lists in `trim.mjs` then.
2. **Each asset gets the format that suits it.** Pictures are AVIF and music is Opus. The models and the animations are guessed number by number, from the triangles or the keys next to it, and only how far off each guess was is stored (`models/mesh-coder.js` and `anim/pack-recording.js`, both with `number-coder.js`). The `.glb` files in `models/` are only what the build starts from.
3. **Everything that is not compressed yet goes into one LZMA stream:** the script, the styles and the texts that say what a model is made of (`lzma.mjs`). The rest follows it unchanged.
4. **The result becomes text that holds 7 bits in each byte**, where base64 holds 6 (`encodeText` in `pack.mjs`).

A small loader in the page undoes steps 3 and 4 while the loading screen shows, and then runs the script. The script gets the unpacked files from `packed-files.js`. Nothing is unpacked during play.

## Files

| File | Contents |
| --- | --- |
| `index.html` | The page the build fills in. |
| `loading.css`, `ui/loading.js` | The loading screen's styles, and the progress it shows. The build puts the screen in the page itself, so it shows before the script runs. |
| `style/` | All other styles, by feature: `base.css` (colours, paper, buttons, the board and its labels), `cards.css` (cards, hand and deck), `rail.css` (everything that stands around the board: top bar, timer, ledgers, prompts, moves), `decisions.css` (attacks, the wound choice, the result), `lobby.css` (lobby and rules), `online.css` (online matches, in the online build only) and `less-motion.css` (what players see who ask their system for less motion). The build joins them in this order. `url("font:<path>")` loads a font file from `node_modules` as a data URL. |
| `game.js` | Entry point: mounts the interface, connects room events and starts the board. |
| `rules.js` | The game rules as pure functions. Every device replays the same moves with them. |
| `online/` | Online matches: `worker.js` (password, limits, match links), `match-server.js` (the Durable Object), `match.js` (seats, moves, claims, rematches, what each person sees), `connection.js` and `client.js` (the browser's side), `install.js` and `entry.js` (the online build's start), `admin.mjs` (the password command) and `wrangler.jsonc`. Its screens are in `view/Online.jsx`. |
| `ui/` | The game's logic around the rules: `state.js` (shared state), `room.js` (room events), `sync.js` (loading the room's history, theme), `moves.js` (making moves), `early.js`, `outbox.js`, `unsent.js` and `direct.js` (moves on a slow connection, see below), `errand.js` (one message to the room as a state machine: sending, tries after a failure, done or failed), `room-errand.js` (its link to the room), `actions.js` (join, resign, rematch), `redact.js` (deleting games), `practice.js`, `pictures.js` (the pictures of the cards and the lobby, before the board has loaded), `turn.js` (the player's turn as a state machine: what they may do now, what they have picked, and `whyNot()`, which says for every tap and button whether it is allowed), `turn-plays.js` (what a pick means and which hexes and dwarves take the next one), `scenes.js` (the scene director of both boards, a state machine: when a move plays, what it waits for, and when the board jumps to a position instead), `choices.js` (taps on cards, hexes, dwarves and buttons, and cards let go on the board, and the answer to each that does nothing), `press.js` (what a press on a card means, as a state machine: a tap, a turn of the wheel, a drag or a hold), `drag.js` (what a dragged card picks where it is let go), `reasons.js` (why something is refused, as a short tag and a sentence), `lessons.js` (the tips of the first game: which sentence belongs to which moment, and which the player has learned on this device), `reading.js` (how long a text takes to read), `open-game.js` (which game is open or awaited, as a state machine, and the record of everything that belongs to the open one), `screens.js` (switching between the lobby and a game), `board-view.js`, `sound.js`, `ending.js`, `launch.js`, `invite.js` (invite cards), `members.js`, `host.js` (raw widget API requests) and `dom.js`. |
| `view/` | The interface in SolidJS: `App.jsx`, `Lobby.jsx`, `Hud.jsx`, `Hand.jsx` (with `handLayout.js`, where each card belongs, `handArc.js`, the arc they lie on, `handMotion.js`, which moves it there, `handPress.js`, which connects the press on a card to the page, and `aimArrow.js`, the arrow it shows), `Rail.jsx` (beside the board: what the player can do, what the game has to say, the hits of an attack and the buttons), `WoundChoice.jsx` (the sheet over the hand that asks where the dragon's wounds go), `Overlays.jsx` (rules, the turn band and the result), `parts.jsx`, `cardText.js`, `model.js` (what the screen says) and `store.js` (how the logic tells the interface to redraw). |
| `board3d.js`, `board/` | The 3D board: scene, frames and update. Its parts live in `board/`: `areas.js` (which part of the screen belongs to the board and which to each part of the interface, in four shapes; `areas-page.js` hands it to the styles as variables, and `layout.js` fits the board into it), `camera.js`, `light.js` (sun, mist, the figures' light and the glow of fire), `post.js` (the glow, smooth edges and tones over the whole picture), `resolution.js` (how sharp the board draws, so that it keeps the screen's pace), `palette.js` (the colours the board and the card pictures share), `valley.js` (with `valley-material.js`, which paints mud, grass, rock, water and what stands on them), `weather.js` (wind, dust, embers, and what shows who is winning: fires and smoke, or sunlight through the clouds; and the storm that grows with the game, with lightning and thunder; with a switch for each in `WORLD_EFFECTS`, and its parts in `weather-*.js`), `tide.js` (who is winning, as one number for the weather), `hexes.js`, `tapped-hex.js` (which hex a tap means where figures hide each other), `tap-answer.js` (the tag and the red hex where a tap does nothing), `labels.js` (the tags and words over the figures), `play.js` (what a move shows), `dragon.js`, `dwarves.js`, `sway.js` (how a dwarf's beard, coat and net swing along as he moves), `wounds.js` (how the wounds of the dragon and the dwarves show on them, painted by their shaders), `effects.js` (what flies where a blow lands or something comes down, in `IMPACTS`; one pool of at most 200 particles in `effects-particles.js`), `fire.js`, `card-art.js` (the card pictures), `models.js`, `dwarf-model.js` (what the sculpted dwarves are made of: steel, leather, mail and so on), `crew.js` (draws all dwarves and what they carry as one mesh), `bases.js` (draws all miniature bases and their shadows at once) and `geometry.js`. `layout.js` fits either board to the screen, clear of the interface. `headless-board.js` runs the real board in the tests, and `standing.js` says how its figures should stand. |
| `anim/` | The animations. The dragon's: `rig.js` (posing moves: body, neck reach, leg and wing-leg IK, wings, tail), `dragon-clips.js` (the clips as pose functions over time), `bake.js` (turns them into three.js clips), `recording.js` (saves those in `clips.json` and reads them back, since posing them takes a phone several seconds), `dragon-states.js` (what his body does: which clip may follow which, and what happens in an act such as a bite, on the clip's clock), `dwarf-states.js` (the same for a dwarf: whatever he does is one value, and he does one thing at a time), `blend.js` (the crossfade between two clips, for the dwarves too) and `reaction.js` (how the body gives way to a blow, on top of the clip; for the dwarves too). `stance.js` says how a dwarf carries his weight as he strikes, guards and runs, on top of his clip as well. The dwarves' come with their models, except the Archer's reload (`reload.js`), his left hand on the crossbow (`grip.js`) and their deaths. `strikes.js` says when their strikes land and how far they leap in for that, which `landings.js` finds out. For the deaths, `falls.js` sets up a ragdoll (`ragdoll.js`), whose recording `dwarf-clips.js` plays. The rest renders and checks them: `harness.js`, `check.js`, `contact.js` (how far two figures are apart) and `run.mjs`, and `film.mjs` with its scenes. |
| `ai.js` | The computer player for practice games, at three strengths. How each should play is in [DIFFICULTY.md](DIFFICULTY.md). |
| `audio.js`, `sounds/` | The recorded sounds and music. `sounds/loops.js` says which part of each piece of music plays round and round. There are six thunders, `*--thunder-*.webm`, and the game plays the one that `audio.js` imports as `thunderclap`: name another file there to swap it. |
| `board2d.js`, `flat/` | The flat board, for browsers without WebGL 2 or with an emulated one: it draws pictures of the 3D board from a fixed camera and answers the same calls. Its parts live in `flat/`: `figures.js` (standing, moving and posing), `play.js` (what a move shows), `draw.js`, `path.js` (the way around other figures), and `morning.js` and `blaze.js` (the valley once the dwarves or the dragon have won). `camera.js` lists the poses. `bake.mjs` makes the pictures, with `bake-page.js` running in the widget's page, and `encode.mjs` codes them. Add `?board=flat` or `?board=3d` to the page's address to choose. |
| `models/` | The dragon's and the dwarves' models, the scripts that sculpt them, and what packs them for the widget: `pack-model.mjs` in the build, `packed-model.js` and `mesh-coder.js` in the game too. `board/model-scene.js` makes three.js objects of them. |
| `icons.js`, `icons/` | Icons used in the HUD and on cards. |
| `motion.js` | Whether the player's system asks for less motion. |
| `sfx.js`, `widget-api.js`, `zam-games.js` | Sound effects, the Matrix widget API client and the room game events shared by Zam's widgets. |
| `build.mjs` | Makes the valley, downloads the dwarves' clips and bundles everything into the widget. `model-source.mjs` hands the models to the script. |
| `trim.mjs` | Leaves out of the script what the game never uses of three.js and the other libraries (see [How the widget is packed](#how-the-widget-is-packed)). |
| `pack.mjs`, `lzma.mjs`, `packed-files.js`, `number-coder.js`, `number-writer.mjs` | Pack the script and its files into the page (see [How the widget is packed](#how-the-widget-is-packed)). |
| `browser.mjs`, `jig.mjs` | What the scripts share: starting Chromium, and opening the built widget in a fixed situation. |
| `shots.mjs`, `handperf.mjs`, `phoneperf.mjs` | The scripts behind the screenshot and frame-time commands. |
| `look.mjs`, `look/` | The pictures and measurements of the look. `figures-page.js` shows the figures by themselves, `still.mjs` stops the game at a fixed moment for `board-page.js` to draw and measure, `contacts-page.js` plays and measures the fights, `screens.mjs`, `reach.mjs` and `taps.mjs` (with `reach-page.js`, `taps-page.js` and `seen-page.js` in the page) check every size and moment, `faults.mjs` compares what they find, `wound-shares.mjs` says how much each wound has to show, `smoke.mjs` plays every kind of move, `play.mjs` (with `play-page.js` in the page) plays whole random games, `counts.mjs` measures the speed, `speed-*` are the parts of `phoneperf.mjs` (the devtools client, the recorder in the page, the parts it can switch off, the statistics, the host page with the iframe), and `compare.mjs` makes the side by side sheets. |
| `design/` | Design mockups. They are not part of the widget. |
| `ART_DIRECTION.md` | How the game should look and move. |
| `credits.mjs` | Every third-party asset, library and font in the widget, with its licence. |
| `attribution.mjs` | Checks the widget's files against `credits.mjs` and generates the credits. |

## Moves on a slow connection

A room event can take seconds to reach the other player, so the game shows moves before the room has them:

1. The player's own move shows at once, and the player can go on. It waits in the outbox (`ui/outbox.js`).
2. The move also goes straight to the other player's devices as a to-device message (`ui/direct.js`), if the host supports it. Their board shows it as soon as it arrives.
3. The outbox sends the moves to the room one after another, and tries again when a send fails. When every try has failed, the move is taken back and the player is told.
4. Moves that are not sent yet are also kept in local storage (`ui/unsent.js`). When the player closes the game too early, the next visit makes them again and sends them. If the game has changed since, for example because the other player's last move never reached the room either, the player is told that their move was not sent.

Joining, dealing the cards and resigning are tried again in the same way. Each message, moves too, is an errand: a small state machine (`ui/errand.js`) that always ends as done, failed or dropped. A new game has one try only, because a second one could make a second game.

The room's events are the game's record. When the room has another move than the one shown, the board goes back and follows the room (`ui/early.js`).

To-device messages are not encrypted, because a widget cannot know the other player's devices. In an encrypted room, the players' homeservers can read the moves sent this way.

## Credits

[CREDITS.md](CREDITS.md) lists the art, sounds, music, code and fonts the widget uses, with their authors and licences.

All of it comes from `credits.mjs`. Each build checks that every file in the widget has an entry there and fails if one does not. From those entries it generates CREDITS.md and the Credits card in the game's rules:

- Assets whose licence requires attribution (CC BY) get a full credit: title, author, source, licence and changes.
- Assets that need no attribution (CC0) are still listed, with their source and licence.
- Libraries and fonts sit under "Code and fonts", together with their full licence texts. These come from each package's LICENSE file.

To add an asset, add an entry to `ASSETS` with the patterns of its files. To add a library or font, add its package name to `SOFTWARE`. Removing a file from the widget drops its credit; the build warns about the leftover entry.

The rules follow a published board game about a dragon and three dwarves. The widget uses none of that game's art or names.
