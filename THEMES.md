# Themes

A theme is a colour palette plus optional CSS that changes how Zam looks. Zam
installs a theme as a custom preset: it applies the colours, and the CSS if the
theme has any. Themes in this repo appear under Settings, Plugins, Themes, where
a user can install one.

A theme is data, not code. There is no script and no build step on the user's
side, and a theme cannot read messages, rooms or accounts.

## Layout

    src/themes/<id>/theme.json    the source, written by you
    src/themes/<id>/theme.css     optional CSS, written by you
    themes/<id>/theme.json        the published file, written by the build
    index.json                    the themes array (sha256, size, colours)

`<id>` is reverse-DNS, like widget ids: `com.zam.midnight`. Use your own
domain or `com.zam` for this repo.

## Authoring a theme

1. Create `src/themes/<id>/theme.json`:

    ```json
    {
        "name": "Midnight",
        "version": "1.0.0",
        "description": "A deep blue night theme with indigo accents.",
        "author": "az4521",
        "base": "dark",
        "colors": {
            "accent": "#7c8cff",
            "background": "#0f1220",
            "backgroundSecondary": "#0b0e1a",
            "divider": "#262b47"
        }
    }
    ```

    - `name`: the title shown in Zam. Must not be empty.
    - `version`: `x.y.z` only. Bump it on every change, because Zam offers an update only when it increases.
    - `description`: one sentence, shown in the Themes list.
    - `author`: a display name.
    - `base`: `dark`, `light` or `amoled`. Every colour you do not set takes its value from this base.
    - `colors`: the colours to change, see the list below. Each value is `#rrggbb`. May be empty.

2. Optionally create `src/themes/<id>/theme.css` with extra rules (see CSS below).
3. Run `pnpm build:themes`. It checks the theme, writes `themes/<id>/theme.json`
   and rebuilds the `themes` array of `index.json`. It fails and changes nothing
   if any theme is invalid.
4. Run `pnpm test`, then commit the source, the published file and `index.json`
   together and push to `main`. Pushing publishes the theme.

Do not edit `themes/<id>/theme.json` or `index.json` by hand. Zam checks the
published file against the SHA-256 and size in `index.json`, so a hand edit
that does not match is refused.

## Colour tokens

Every key in `colors` is one of these. They are Zam's theme token keys, from the
Zam client (`src/lib/utils/themePalette.ts`). A key that is not in this list fails the build.

| Key                   | What it colours                      |
| --------------------- | ------------------------------------ |
| `accent`              | buttons, links to actions, selection |
| `background`          | the main chat background             |
| `backgroundSecondary` | the room and space lists             |
| `backgroundTertiary`  | the darkest panels                   |
| `backgroundHover`     | a row under the pointer              |
| `backgroundSelected`  | the selected room                    |
| `textPrimary`         | main text                            |
| `textSecondary`       | secondary text                       |
| `textMuted`           | hints and timestamps                 |
| `danger`              | destructive actions and errors       |
| `positive`            | success                              |
| `mention`             | mention highlight                    |
| `link`                | links                                |
| `warning`             | warnings                             |
| `online`              | online status                        |
| `idle`                | idle status                          |
| `dnd`                 | do not disturb status                |
| `offline`             | offline status                       |
| `divider`             | lines between parts of the layout    |
| `spoilerBackground`   | spoiler covers                       |
| `ownBubbleBackground` | your own message bubbles             |

A theme that sets `background` but not `backgroundHover` or
`backgroundSelected` gets hover and selected shades derived from its backgrounds.

## Published file

`themes/<id>/theme.json` is UTF-8 JSON, at most 65536 bytes:

    {
        "name": "Midnight",
        "base": "dark",
        "colors": { "accent": "#7c8cff", "background": "#0f1220" },
        "css": "..."
    }

`css` is present only when the theme has a `theme.css`. The build writes
the keys in this order, with four-space indentation.

`index.json` lists each theme in a `themes` array, sorted by id:

    {
        "id": "com.zam.midnight",
        "name": "Midnight",
        "version": "1.0.0",
        "description": "A deep blue night theme with indigo accents.",
        "author": "az4521",
        "path": "themes/com.zam.midnight/theme.json",
        "sha256": "<lowercase hex of the file bytes>",
        "size": 323,
        "base": "dark",
        "colors": { "accent": "#7c8cff", "background": "#0f1220" }
    }

`base` and `colors` are repeated in the index so Zam can draw the swatches
without downloading each file.

## CSS

`theme.css` is a stylesheet added after Zam's own styles, so equal-specificity
rules in it win. Colour tokens are set inline on `<html>`, so a rule in
`theme.css` that tries to override a colour needs `!important`. Prefer the
`colors` object for colours and use CSS for everything else: radius, spacing,
fonts you already have in the app, and so on.

The CSS is checked by the build and again by Zam when the theme is installed.
Zam strips what it does not allow, so a theme that depends on a stripped rule
will look wrong. These rules are enforced:

- At most 32768 bytes of CSS.
- Only `data:` URLs in `url()` and `src()`. Relative, `http(s)://` and
  protocol-relative (`//`) addresses are refused. A theme cannot load a font,
  image or any other external resource.
- No `@import`, `image-set()`, `image()`, `expression()`, `-moz-binding`,
  `behavior`, or HTML tags.
- No backslash escapes outside quoted strings.

Comments are ignored by the checks.

## How Zam installs a theme

A user adds a theme from this repo as a custom preset. Zam records the repo
commit the theme came from and keeps that copy, so a later change to the repo
does not change the user's theme on its own. When a theme's `version` in the repo
is higher than the installed one, Zam offers the update.

## Building

    pnpm build:themes   checks src/themes/*/ and rewrites themes/ and the themes array in index.json

The build fails with one line per problem: a bad id, version, base or colour,
a colour key that is not a Zam token, or CSS that breaks a rule above. Fix the
source and run it again.

## Credits

- **Paper Light, Paper Dark and Paper AMOLED** are adapted from Zami Paper, the
  theme of [Zami](https://github.com/leonsilicon/Zami) by
  [leonsilicon](https://github.com/leonsilicon), GPL-3.0-or-later.

When you adapt a theme from somewhere else, name its author in `author`, put the
source, licence and your changes in a comment at the top of `theme.css`, and add
it here.
