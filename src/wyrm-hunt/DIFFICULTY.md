# Computer player difficulty

This file describes how each strength of the computer player should feel, and how to check it. Tune `ai.js` against this file. When the intended difficulty changes, change this file first.

## The three strengths

| Strength | Who it is for | How it should feel |
| --- | --- | --- |
| Easy | Beginners, and trying the game out | You win as long as you take part. |
| Medium | Players who know the rules | Playing without a plan loses a little more often than it wins. Planning wins clearly. |
| Hard | Players who use every trick | A real challenge. Good play wins about half of the time. |

The targets apply to both sides: a player should meet the same difficulty as the dragon and as the dwarves. The game itself favours the dragon between two skilled players and the dwarves between two beginners, so each strength may need different settings per side.

## Target win rates

The **player** is the person. Each row describes how they play.

| How the player plays | Against Easy | Against Medium | Against Hard |
| --- | --- | --- | --- |
| **Aimless**: moves back and forth, never tries to attack | loses | loses | loses |
| **Beginner**: approaches, attacks when possible, blocks 80-100% of the time | 95-100% | 40-50% | below the skilled rate |
| **Skilled**: plans one or two turns ahead and uses the tactics below | 95-100% | 80-90% | 40-60% |

"Always wins" is measured as at least 95%, because an unlucky deal can decide a game.

## The players

### Aimless

Steps or flies between a few hexes and draws cards. It ignores chances to attack. The computer must be able to beat this player at every strength, so Easy still has to attack and finish a game.

### Beginner

- Moves towards the other side when it cannot attack.
- Uses Bite, Fire, Strike, Rally or Crossbow when one is possible.
- Blocks 80-100% of the attacks it holds a block for.
- Looks only at the current action. It does not save cards, count cards or line up a later attack.

### Skilled

Plays like the beginner, and also:

- **Plans one or two turns ahead.** Moves so that the next action or turn has a good attack.
- **Lines up fire.** As the dragon, moves to a hex from which Fire hits two or three dwarves.
- **Spends what is about to be lost.** With one of two Flight wounds taken, uses Flight cards while the dragon can still fly, even where a Move card would do.
- **Tests for blocks.** Opens with a weak attack (Bite 1) to draw out a block, then follows with a strong one (Bite 3).
- **Saves blocks.** Takes a small hit to keep a block for a bigger one, especially after a weak opening attack.
- **Chooses wounds.** As the dwarves, fills the row that takes away what the dragon needs most.
- **Watches the clock.** As the dragon, knows that the dwarves lose when their cards run out. As the dwarves, avoids wasting cards.

## How the computer plays

### Easy

- Moves, attacks and blocks sensibly enough to look like an opponent.
- Often picks a second-best action, and regularly leaves an opening.
- Does not plan ahead, set up combinations or save blocks.
- Never makes a move that looks broken, such as standing still for a whole game.

### Medium

- Plans its own current turn and takes the good attacks it can see.
- Blocks most attacks.
- Leaves gaps a planning player can use: it does not expect a stronger second attack, and it may line up its dwarves.

### Hard

- Uses the skilled tactics above, including testing for blocks and saving them.
- Considers what the player could plausibly do next turn, from public information.
- Mixes its choices when two are about equally good, so it cannot be read perfectly. For example, it sometimes blocks the weak opening attack and sometimes takes it.
- Can still misjudge: it does not know the player's hand, and it can be unlucky.

## Fair play

These rules hold at every strength:

- The computer never uses hidden information: the player's hand, or the order of either deck. It may use what a person at the table could work out, such as how many cards a hand holds and which cards have been played.
- It gets the same deal and the same rules as the player. Difficulty comes from its choices.
- It looks ahead about as far as a person would: its own current turn, plus a rough idea of the player's next one. It does not search trees of possible games.
- It decides quickly and does not make the page stutter.

## Measuring

A simulation plays scripted versions of the players above against each strength, on both sides, with fixed seeds. The scripted players follow the same fair-play rules as the computer.

Win rates vary by chance. Over 400 games, a measured 50% is accurate to about five percentage points either way. Tune with one set of seeds and confirm with another.

A scripted player only approximates a person. When real games disagree with the simulation, trust the real games and adjust the scripted player.

## Running the simulation

    node src/wyrm-hunt/difficulty.mjs --games 400 --seed final --habits
    node src/wyrm-hunt/difficulty.mjs --log skilled:hard:dragon:0
    node src/wyrm-hunt/difficulty.mjs --levels medium --set noise=5,shield=0.8

Tune with `--seed tune` (the default) and confirm with a seed you have not tuned on. `--log player:level:side:game` prints one game. `--set` tries settings or weights without editing `ai.js`. `--players`, `--levels` and `--sides` pick cells.

## Where each tactic comes from

`SETTINGS` in `ai.js` holds every strength's settings for each side.

| Tactic | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Plays out its whole turn first | no | yes | yes, further |
| Weighs its own next turn / the player's | no (easy dwarves a little of the latter) | a little (medium dwarves only their own) | fully |
| Probes for a block with a weak attack first | no | no | yes |
| Saves blocks, keeps good cards, uses flight before it is lost | by card worth only | by card worth only | by card worth and what comes next |
| Lines up fire, avoids being lined up, focuses one dwarf, watches the clock | weights only | weights only | weights and threats |
| Fury only with an attack ready | never calls it | yes | yes |

## How each side is weakened

- **Easy dragon:** walks up to the dwarves and stays there, ignores the clock, chooses loosely, sometimes overlooks an attack and lets about 3 attacks in 10 through.
- **Easy dwarves:** clumsy. They crowd the dragon, raise a shield for only 3 attacks in 20 and often overlook their own attacks.
- **Medium dragon:** goes right up to a dwarf or keeps its distance, holds on to its Guard cards, and gives little thought to what the dwarves do next.
- **Medium dwarves:** reckless. They ignore their own health and what the dragon could do next, and let about 1 attack in 4 through.
- **Hard dragon:** picks fights when it pays, so that it does not simply run the clock down.
- **Hard dwarves:** choose a little loosely, and let about 1 attack in 10 through.

## Results, 2026-12-26

400 games a cell, seed "final". Win rate of the scripted player, 95% margin; turns are both sides'.

| Player | Plays | Against | Wins | Turns | Won on time |
| --- | --- | --- | --- | --- | --- |
| aimless | dragon | easy | 17.0% ± 3.7 | 40.2 | 17% |
| aimless | dwarves | easy | 0.0% ± 0.0 | 31.2 | 100% |
| aimless | dragon | medium | 0.0% ± 0.0 | 30.5 | 0% |
| aimless | dwarves | medium | 0.0% ± 0.0 | 31.2 | 100% |
| aimless | dragon | hard | 0.5% ± 0.7 | 30.6 | 1% |
| aimless | dwarves | hard | 0.0% ± 0.0 | 30.7 | 100% |
| beginner | dragon | easy | 97.3% ± 1.6 | 19.8 | 0% |
| beginner | dwarves | easy | 98.8% ± 1.1 | 24.2 | 1% |
| beginner | dragon | medium | 47.5% ± 4.9 | 24.0 | 1% |
| beginner | dwarves | medium | 46.8% ± 4.9 | 32.7 | 26% |
| beginner | dragon | hard | 3.0% ± 1.7 | 24.6 | 1% |
| beginner | dwarves | hard | 42.5% ± 4.8 | 30.7 | 15% |
| skilled | dragon | easy | 99.8% ± 0.5 | 23.6 | 1% |
| skilled | dwarves | easy | 99.8% ± 0.5 | 26.3 | 0% |
| skilled | dragon | medium | 78.5% ± 4.0 | 28.3 | 5% |
| skilled | dwarves | medium | 79.3% ± 4.0 | 37.8 | 19% |
| skilled | dragon | hard | 46.3% ± 4.9 | 35.8 | 17% |
| skilled | dwarves | hard | 51.7% ± 4.9 | 37.5 | 39% |

The computer's habits. Attacks: share of its actions. Passed up: turns with an attack possible and none made. Backs off: turns that only move away.

| Strength | Computer plays | Attacks | Passed up | Draws | Cards discarded a game | Backs off | Blocks | Ends: wounds / slain / time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| easy | dwarves | 30% | 39% | 39% | 3.6 | 1% | 10% | 29% / 65% / 6% |
| easy | dragon | 33% | 42% | 39% | 3.4 | 7% | 51% | 66% / 0% / 34% |
| medium | dwarves | 40% | 17% | 37% | 1.7 | 0% | 32% | 58% / 40% / 2% |
| medium | dragon | 29% | 47% | 49% | 12.3 | 13% | 85% | 42% / 10% / 48% |
| hard | dwarves | 39% | 26% | 37% | 1.6 | 2% | 76% | 83% / 11% / 6% |
| hard | dragon | 32% | 39% | 46% | 9.6 | 18% | 88% | 31% / 17% / 51% |
