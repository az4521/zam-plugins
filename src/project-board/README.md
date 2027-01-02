# Project Board

A shared kanban board for a Matrix room. The widget is `widgets/com.zam.project-board/`,
built from this folder with `node src/project-board/build.mjs` (or `pnpm build:project-board`).
The chat commands live in `plugins/com.zam.project-board/`.

Chat commands (the plugin, no board window needed):

- `/issue <title>`, `/bug <title>` and `/feature <title>` add a card to the backlog. Put a
  description on the lines below the title. `#word` makes a label (up to 8) and `!high` or
  `!low` sets the priority. Both are removed from the title. A `#123` stays in the title.
- The "Add to project board" action on a message makes a task from its first line, with the full
  text and a link to the message as the description.

## Event format

The board is a log of small operations. One event type holds them all:

    {
        "v": 1,
        "kind": "card" | "column",
        "id": "<random hex id>",
        "set": { ...only the fields that changed },
        "m.relates_to": { "rel_type": "moe.crafty.project_board", "event_id": "<the room's m.room.create event id>" }
    }

Each op sets some fields of one card or column. The board folds the ops with last-writer-wins
per field, ordered by (origin_server_ts, event id). So two people editing different fields of the
same card both keep their edits, and the order in which ops arrive does not matter.

A card may leave out `rank`. The chat plugin cannot see ranks, so such a card sorts last in its
column, oldest first, from a rank made out of its creation time (`core.js` `defaultRank`).

Cards can have these fields: `title` (200), `desc` (4000), `col`, `rank`, `type` (`task`, `bug`,
`feature`), `prio` (`low`, `normal`, `high`), `assignee` (a user id or empty), `labels` (up to 8,
each up to 24 characters) and `deleted`. Columns have `name` (40), `rank` and `deleted`. Ranks are
base-36 fractional-index strings (`rankBetween`), so an insert between two cards never renumbers
the others.

The default columns (backlog, to do, in progress, review, done) are built in, with fixed ids and
ranks and no events, so two people opening an empty board at once create no duplicates.

Every number in an event is an integer. Unencrypted rooms reject a float (`M_BAD_JSON`).

## Why it is shaped like this

- **Append-only ops, not whole-card writes.** Two people can edit one card at once. Each write
  touches only the fields it changed, so neither loses the other's work.
- **Relations to the create event.** Zam's history search stops after about 12,500 events, so in a
  busy room old cards would vanish from a plain history read. The server lists an event's relations
  however old they are, so the board reads its ops as relations of the room's create event.
- **Pings.** Zam up to 1.70.13 (matrix-js-sdk) can drop an event that relates to an event it has not
  loaded, so a board could miss new ops. After sending, the widget sends one small
  `moe.crafty.project_board.ping` event (debounced, so a burst gives one ping). On a ping, and when
  the page becomes visible, every 60 seconds while visible, and from Refresh, a widget rereads the
  newest relation pages until it meets an event from an earlier finished read.
- **Fallback.** With relations refused, or empty (Tuwunel lists none when the room's create event was
  backfilled from another server), the widget reads board events with plain history (up to 5000)
  but still sends related ops, and tries relations again on the next read. Only a room whose create
  event the host does not give gets ops without the relation.

## Files

- `core.js`: op validation, rank strings and the fold. No DOM, no network.
- `sync.js`: loading, sending one op at a time, pings and catch-up. The host is injected.
- `main.js`, `style.css`, `body.html`: the widget UI.
- `preview.html`: a fake Zam host, served by `node scripts/preview-server.mjs widgets/com.zam.project-board 55919`
  (also the `board-preview` entry in `.claude/launch.json`).
  Query flags: `?empty`, `?failsend`, `?failread`, `?norelations`, `?readonly`, `?bare`.
- `*.test.js`: vitest suites. `plugin.test.js` feeds the plugin's ops through `core.js` so the two
  formats cannot drift apart.
