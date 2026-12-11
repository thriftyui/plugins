# Setting the app's theme in words: `.thrifty-builder/theme.json`

When the person asks for a look in words -- "warm desert colours", "rounder
and softer", "a serif" -- set it in `.thrifty-builder/theme.json`, the file
Thrifty Builder's theme columns keep, with this skill's script, from the
app's folder:

```
node .claude/skills/thriftyui/skills/thriftyui/scripts/theme.mjs set '{"picks":{"accent":"amber"},"style":{"font":"serif"}}'
```

Give only the keys the request is about: the script merges them in and keeps
every other key. Never edit theme.json with the file tools -- they are
refused there -- so Claude Code's undo (`/rewind`) cannot take back a pick
the person made in the columns afterwards; their own Undo in the columns
takes back theirs. Never write a stylesheet of colours of your own, and never
edit `src/theme.css`: Builder writes it from theme.json within a moment while
the app is open in Builder, and the columns then open on the same theme, so a
pick there changes only what it picks. If the app is not open in Builder,
theme.css is written the next time it is.

When the person changes the theme in the columns themselves, you are told
what changed at your next prompt or tool result. Their picks stand: build to
them.

Use only the values below: Builder checks each, and one it does not know is
left at the columns' start and named to the person. Then tell the person, in
one line, that they can fine-tune it in the theme columns (App, then Theme).

## The palette

`"palette"`: one of `radix`, `tailwind`, `shadcn` -- which colours the app
uses. Set the keys of that palette; the other two stay as they are.

- **radix** -- `"picks"`, Radix's colour scales by job:
  - `neutral`: gray, mauve, slate, sage, olive, sand
  - `accent`, `success`, `warning`: tomato, red, ruby, crimson, pink, plum,
    purple, violet, iris, indigo, blue, cyan, teal, jade, green, grass,
    bronze, gold, brown, orange, amber, yellow, lime, mint, sky
  - `danger` (its text must stay readable): red, ruby, crimson, pink, plum,
    purple, violet, iris, indigo, grass, bronze, gold, brown, mint, sky
- **tailwind** -- `"tailwind": { "families": {...} }`, Tailwind's colour
  families by the same five jobs:
  - `neutral`: slate, gray, zinc, neutral, stone, mauve, olive, mist, taupe
  - `accent`, `danger`, `success`, `warning`: red, orange, amber, yellow,
    lime, green, emerald, teal, cyan, sky, blue, indigo, violet, purple,
    fuchsia, pink, rose
  - The accent must show on the neutral: one too light for it is refused.
  - `shades`, `parts` and `bands` are the columns' fine-tuning: leave them.
- **shadcn** -- `"shadcn"`, shadcn's two choices:
  - `base`: neutral, stone, zinc, mauve, olive, mist, taupe
  - `theme`, a colour over the base, or `null` for the base's own: amber,
    blue, cyan, emerald, fuchsia, green, indigo, lime, orange, pink, purple,
    red, rose, sky, teal, violet, yellow
  - `own` and `bands` are the columns' fine-tuning: leave them.

## The style

`"style"`, whatever the palette:

- `radius` (corners): none, small, medium, large
- `shadow`: none, small, medium, large
- `scaling` (density): 90%, 95%, 100%, 105%, 110%
- `finish` (the bars' pattern): none, metal, zebra, leopard, tiger,
  funfetti (shown as Sprinkles), sky, fishtank
- `motion` (a moving finish, the fish tank: on hover, or all the time):
  hover, loop
- `font`: system, serif, mono

## An example

The person: "make it feel like a bakery -- warm, soft corners, a serif".

```
node .claude/skills/thriftyui/skills/thriftyui/scripts/theme.mjs set '{"palette":"radix","picks":{"neutral":"sand","accent":"amber"},"style":{"radius":"large","shadow":"small","font":"serif"}}'
```

What theme.json does not have takes the columns' start. A component's own layout and spacing stay in the component, as
always; only colours, corners, shadows, density, finish and font are the
theme's.
