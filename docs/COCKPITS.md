# Building a maker's cockpit

Every ship maker has a cockpit of its own on the touch screens. A cockpit is two files, and building one changes nothing else:

| File | Holds |
|---|---|
| `public/makers/<file>.js` | The definition: colours, fonts, shapes, the drawing of a craft, and which pieces go where |
| `public/makers/<file>.css` | The style sheet. It is loaded when somebody sits in a ship of this maker |

All 19 makers have a definition already, listed in `makers/index.js`. The ones without a cockpit have `cockpit: null` and
`finished: false`, and use standard pages in their own colours. As soon as `cockpit` is filled in it appears on the screens.

## The rules

- **Original art only.** No artwork, logos, fonts or screenshots of the game. Shapes and colours may follow the general feel of a maker.
- **Nothing is pressed for the player.** Buttons come from `kit.key(kit.control(...))`, which sends only on a press and asks again for a risky one. Never call `fire` or `post`, and never change `isDangerous`.
- **Nothing invented.** A reading that is `null` was not sent (`docs/READING.md`). Show nothing, or a dash in a ship's gauge. Never a zero, never a guess.
- **Old numbers never look live.** `update(null)` means there is nothing to show: clear every value.
- Only your two files. If a shared piece needs a change, say so instead of making it. No new libraries. Both files use CRLF.
- Every selector starts with `[data-deck=<file>]`, also inside `@media`, and also in each part between commas. Name keyframes `<file>-something`.

## The definition

One object, `export default { ... }`, with no imports. The first part, the look, is there already:

| Key | Meaning |
|---|---|
| `code`, `file`, `name`, `title`, `makers`, `match` | Who it is. Do not change these |
| `finished` | `true` once the checklist below is done |
| `surround` | Picture frame in `public/frames`, and where its clear middle begins |
| `shape`, `frame`, `rail`, `tex`, `sides`, `dial`, `dash`, `ds` | Keys, screen outline, casing and dials of the **standard pages**; `ds` is the size of the title font |
| `scene`, `boot`, `tone` | Moving picture behind the glass (`scenes.js`), power-up effect, key sound in Hz |
| `font`, `display`, `style`, `caps`, `scale` | Fonts from `fonts.css`: `display` is for titles only |
| `bg glass line ink dim accent onAccent glow glow2 crit` | Colours. A test checks that text is readable on them |
| `hull`, `arrow` | The turning model, and the arrow on the title bars: parts of `[path, line width, strength, filled]` pointing right in a 32 by 24 box |

Then `cockpit`:

| Key | Meaning |
|---|---|
| `craft` | `plates`: four shield plates (front, back, left, right). `at`: where their numbers go. `body`: two outlines, the ship from above and its details. The drawing is about 220 by 200 with 0,0 in the middle, nose up. It shows when there is no outline of the real ship |
| `ship` | `middle`: a piece, or `[piece, options]`. `extras`: pieces between the strip and the displays. `dash`: HTML behind everything, only `<i>` and `<svg>`, or `''`. `compass`: see [The Compass view](#the-compass-view) |
| `ground`, `hover` | The same keys, and `craft`, to differ from the shared layout. `{}` is a good answer |
| `signature` | `name`: the touch nobody else has. `css`: the class or selector that draws it |
| `pieces` | Pieces of your own: `name: (kit, options) => ({ node, update })`. Optional |

## Layouts

`layouts.js` has three. What the player is in decides which one is used, not the maker.

| Layout | Top strip | Middle | Extras | Displays at first |
|---|---|---|---|---|
| `ship` | `strip` | yours, or `dial` | yours | Two for each page, `PRESETS` in `mfd.js` |
| `ground` | `driveStrip` | `driveMiddle` | `lampRow` | Weapons and Self Status |
| `hover` | `driveStrip` | `driveMiddle` with the height | `lampRow` | Weapons and Self Status |

A layout must have a strip of readings, warning lights, a middle with four buttons, and two displays the player can change.
The places the player can change carry `data-slot`: `left` and `right` hold a view, `middle` is fixed. On a numbered screen
the last two readings of a view are `a` and `b`, and its last two keys are `c` and `d`: "Edit gauges" in the menu swaps them
(`slots.js`). A piece of your own that makes its keys with `kit.key(...)` from the `keys` it is given gets this for free.
Do not remove or rename them.

The page is `#deck`, and inside it: `.dash`, the strip (`.hud` or `.dstrip`), one node for each extra, then `.decks` with
`.mfd.left`, `.centre` and `.mfd.right`. Move them with `order` and `grid-template-rows` on `#deck`, and only for ships:
ground and hover vehicles use a column, so they need no rows from you.

**Ground vehicles today send no readings.** Those screens then show what the game does send (place, contract, vitals, guns),
and change to the full version by themselves once readings arrive. You get both for free. Check that both look right in your colours.

### The Compass view

A screen with one display (a 7 inch panel, or a screen that shows one view) has no strip, extras or whole cockpit. So that your
touch is not missing there, your `ship.middle` also stands in the Compass view, as the piece `view.compass` in `.lone`. Warning
lights, readings and keys are pieces of their own. Its message, lights and keys are hidden, because the view has them already.
`ship.compass` changes this:

| Key | Meaning |
|---|---|
| `middle` | Another piece, or `null` for the shared round compass. Without it: `ship.middle`, unless that is `dial` |
| `top` | A piece with your own warning lights in place of the shared row: `lampRow` or `workbar`, which have room in four squares. Others are ignored here. A tap on a lamp opens its view |

These pieces get an empty `keys`, and must cope with that. Rules that hide your pieces under `[data-compact]` need an exception:
`html[data-deck=<file>][data-compact] #deck .lone>.yourpiece`. Look at 1024x600 and 800x1280.

## Pieces

| Piece | Options | Smallest size in rem | Main classes |
|---|---|---|---|
| `strip` | | 60 x 4 | `.hud .flags .pair .hbar` |
| `dial` | `keys` | 18 x 26 | `.centre .amber .message .panel .lamp .compass .ckeys` |
| `ring` | `flat` 0.5 to 1, `sides`: lights on both sides | 18 x 22 | `.centre .message .compass .reads .ckeys` |
| `lampRow` | | 40 x 2.4 | `.lamprow .panel .lamp` |
| `guns` | | 22 x 14 | `.guns .cms` |
| `self` | `craft` | 22 x 20 | `.self .plate .ptext .hullbox .facts` |
| `driveStrip` | | 40 x 3.4 | `.dstrip .dfact` |
| `driveMiddle` | `height`, `keys` | 18 x 22 | `.dmid .dname .sdial .dpic .ckeys` |
| `speedDial` | `height` | 14 x 11 | `.sdial .st .sv` |
| `known` | `keys` | 22 x 16 | `.known .dname .dfacts .dmeters` |
| `drive` | `height`, `keys` | 30 x 22 | `.drive .dfull .dlamps .dkeys` |

The displays hold views, which are shared: `.mfd .mbody .mtitle .mtabs .row .switch .mkeys .mkey .line .mbar .pcol .headline`.
A lamp is `.lamp` plus `off`, `minor`, `major` and `flash`. A key is `.mkey` plus `on`, `risk` and `armed`; `armed` means
"press again" and must stand out clearly. An armed key can also be `.on`: say `.on.armed` too when your rule for `.on` is stronger.

**`data-kind`** is on every key: `switch`, `mode` or `action` (`public/kinds.js`). `kinds.css` draws the sign of each, `.km`: a round light, a bar, or
none, and joins modes that stand side by side. Players learn these signs once, so do not draw a light of your own on `.mkey`. You may move
`.km` when your keys are round. Readings (`.tl`) have no box: only what can be pressed looks raised. `.opens-view` is the corner of a warning light that opens a view.

**`unsent`** is on everything whose value the game did not send: `.lamp .mkey .row .pcol .tl .hbar .flags span .card`. It has a
look of its own in `deck.css` (hatched, no lever, no colour), which must not look like on, off or normal. A style that draws
its own lamp, switch or bar has to leave it alone, for example `.lamp:not(.off,.unsent)`. `--hatch` holds the pattern.
**`data-level`** (`warn` or `crit`) is on low values, also on boost and hydrogen in the strip. There `--g1` and `--g2` are for the normal
state only: no red or amber bands in them.

### A piece of your own

`kit` has all it may use: `el svg set show list clamp`, `format` (all of `format.js`), `level(name, value)` and `low`
(`limits.js`), `HARD_G`, `group`, `line`, `piece(name, options)`, `control(action, label)`, `key(control, class)`, `craft` and `layout`.
`lamp(name, { label, base, tag })` makes a warning lamp that also speaks to screen readers; `lampClass(state)` gives only its classes. `shieldFaces(shields)` gives
the four sides in the order of `craft.plates`.
`control` accepts only commands the screens use already. `update(reading, alert)` runs many times a second, so change only
what is different: `set` and `list` do that. Text from the game goes in with `set`, never as HTML.

## The style sheet

`deck.css` draws every piece in the colours of the look, so a cockpit works before it has a style sheet. Yours comes
after it and changes three things: the values on `#deck`, the placement, and the touches that make it this maker.

Set all of these on `[data-deck=<file>] #deck`:

| Values | For |
|---|---|
| `--edge --cell --halo --fl --f1 --f2 --ont` | Keys: border, fill, glow, border when on, the two colours of on, text when on |
| `--sw --knob` | Switches |
| `--p1 --p2 --pg --rule` | Panels: top, bottom, inner glow, thin lines |
| `--b --t1 --t2` | Title bars: border, top, bottom |
| `--hi --low --val --org` | Text: strong, quiet, readings, lamps that are off |
| `--c1 --c2 --g1 --g2 --chip` | Bars, the two gauges of the strip, the small state boxes |
| `--plate --platel --box --box2` | Shield plates and the hull box |
| `--ringc --tickc` | Compass |
| `--hud --hudl --hudg --flag --flagon --lampt` | The strip and the lamps |

Many rules in `deck.css` start with `#deck`, so yours need it too. The page carries what you can select on:
`[data-compact]` one display (small screens and single views), `[data-only]` a single view that fills the screen,
`[data-layout=ship|ground|hover]`, `[data-back]` a background picture of the player, `[data-surround]` a picture frame,
`[data-motion=off]` no movement.

**Signature touches.** At least one thing nobody else has: Drake hangs its monitors from a beam, Mirai has toggle switches,
Kruger a cowl. Things that only decorate go in `dash` and are drawn by the style sheet. Things that show a reading or can be
pressed are a piece of your own. Hide them under `[data-compact]` if they take room.

Four things that surprise people:

- `.dash` is hidden while a picture frame is on (`[data-surround]`), which is the normal state. Do not put your only signature there.
- `screen.css` uses `--cut` and `--round` on `.lamp`. Give your own variables other names.
- The `project` animation of `.mfd` runs on `clip-path`, so a `clip-path` of your own on `.mfd` is lost while it runs. Put it on something inside.
- `[data-compact]` is also set on large screens that show one view.

### Sizes

| Size | What |
|---|---|
| 1920x1080, 1280x800 | Whole cockpit |
| 1024x600 | A 7 inch panel: one display, with the menu on top |
| 800x1280 | Upright: the middle on top, the two displays below |
| `?only=<view>` at all four | One view fills the screen |

Text is never smaller than about 11 pixels, and anything to press is at least 38 pixels high on a small panel. Sizes are in
`rem`: the page sets the size of a rem from the screen.

## A complete example

A made-up maker, `example`. This passes the check, and works on every size, because it changes little. The best real ones to
read are `kruger` (one glass, simple) and `mirai` (a piece of its own).

`public/makers/example.js`:

```js
// Example: quiet blue glass with a brass rail under the lights.
export default {
  code: 'EXMP', file: 'example', finished: true,
  name: 'Example', surround: ['rsi', 500, 500, 78, 44, 107], title: 'Example Shipyards', makers: ['EXMP'], match: /example/i, shape: 'round', frame: 'round', rail: 'left', tex: 'brushed', sides: 0, dial: 'ring', dash: '', scene: 'stars', boot: 'sweep', tone: 520,
  font: '"Saira Condensed"', display: '"Oxanium"', style: 'normal', caps: true, scale: 1, bg: '#070b12', glass: '#0b1420', line: '#6f93bd', ink: '#f2f7ff', dim: '#a9bdd6', accent: '#ffd28a', onAccent: '#241500', glow: '#3f7fd0', glow2: '#ffb347',
  hull: { n: 6, body: [[-1, .04, .04], [-.4, .16, .12], [.5, .22, .16], [.9, .14, .12]], wings: [[[.2, 0, 0], [.8, 0, .6], [.8, 0, .8], [.2, 0, .7]]], pods: [[.3, 0, .7, .09, .4]] },
  arrow: [['M10 3L22 12L10 21', 2.5]],
  cockpit: {
    craft: {
      plates: ['M-60 -92 H60 L48 -70 H-48 Z', 'M-60 92 H60 L48 70 H-48 Z', 'M-100 -56 L-78 -44 V44 L-100 56 Z', 'M100 -56 L78 -44 V44 L100 56 Z'],
      at: [[0, -77], [0, 85], [-89, 4], [89, 4]],
      body: ['M0 -48 L9 -20 L42 18 V28 L12 22 L8 40 H-8 L-12 22 L-42 28 V18 L-9 -20 Z', 'M0 -34 L4 -18 H-4 Z M-10 0 H10 M-10 14 H10'],
    },
    ship: { middle: ['ring', { flat: 0.8 }], extras: ['lampRow', 'fuel'], dash: '<i class="rail"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'A brass rail with the fuel in it', css: '.fuelrail' },
    pieces: {
      /** The hydrogen level as a long brass bar. It is empty and silent when the game sends no level. */
      fuel(kit) {
        const node = kit.el('div', 'fuelrail'); const bar = kit.el('i'); const text = kit.el('b'); node.append(bar, text);
        return { node, update(f) {
          const v = f?.vehicle?.hydrogen ?? null;
          bar.style.setProperty('--v', kit.clamp(v)); kit.set(text, v == null ? '' : `Hydrogen ${kit.format.pct(v)}%`); node.dataset.level = kit.level('hydrogen', v);
        } };
      },
    },
  },
};
```

`public/makers/example.css`:

```css
/* The Example cockpit: quiet blue glass with a brass rail under the lights. */
[data-deck=example] #deck{--edge:#6f93bd;--cell:#0d1a2ad9;--halo:#3f7fd040;--fl:#ffe9c2;--f1:#ffd28a;--f2:#c98f3a;--ont:#241500;--sw:#6f93bd;--knob:#c9dcf5;--p1:#0b1420e6;--p2:#070d16e6;--pg:#1b3a6440;--rule:#6f93bd4d;--b:#6f93bd;--t1:#1b3150;--t2:#0f1e33;--hi:#fff;--low:#a9bdd6;--val:#ffd28a;--org:#a9bdd6;--c1:#b97f2e;--c2:#ffd28a;--chip:#16283f;--plate:#6f93bd;--platel:#cfe2ff;--box:#1b3150;--box2:#070d16;--ringc:#6f93bd;--tickc:#a9bdd6;--hud:#cfe2ff;--hudl:#6f93bd;--hudg:#17365f;--flag:#1b315099;--flagon:#ffd28a;--lampt:#f2f7ff;--g1:linear-gradient(90deg,#6f93bd,#ffd28a);--g2:linear-gradient(90deg,#c98f3a,#ffd28a);grid-template-rows:auto auto auto minmax(0,1fr);gap:.6rem}

/* dash and signature */
[data-deck=example] #deck .dash{background:radial-gradient(ellipse 70% 40% at 50% 0,#17365f99,transparent),#070b12}
[data-deck=example] .rail{position:absolute;left:4%;right:4%;bottom:0;height:.5rem;background:linear-gradient(#ffe2ae,#a8732a)}
[data-deck=example] .fuelrail{position:relative;height:1.7rem;margin:0 1rem;border:1.5px solid #c98f3a;border-radius:.3rem;overflow:hidden}
[data-deck=example] .fuelrail i{position:absolute;inset:0;background:linear-gradient(90deg,#7a5019,#c98f3a);clip-path:inset(0 calc(100% - var(--v,0)*100%) 0 0)}
[data-deck=example] .fuelrail b{position:relative;display:block;text-align:center;line-height:1.5rem;text-shadow:0 0 .4rem #000,0 0 .4rem #000}
[data-deck=example] .fuelrail[data-level=crit]{border-color:#ff5c4a}

/* the ring needs a row for its readings, and the four buttons two columns */
[data-deck=example] .centre{grid-template:"m" auto "d" minmax(0,1fr) "r" auto "k" auto/minmax(0,1fr)}
[data-deck=example] .centre .message{grid-area:m}[data-deck=example] #deck .centre .compass{grid-area:d}[data-deck=example] #deck .centre .ckeys{grid-area:k;--n:2}

/* upright screens and small panels */
@media(orientation:portrait){[data-deck=example] .decks .centre{grid-template:"m m" auto "d r" minmax(0,1fr) "d k" minmax(0,1.2fr)/minmax(0,1.2fr) minmax(0,1fr)}[data-deck=example] .lamprow{gap:.4rem;padding:0 .2rem}[data-deck=example] #deck .lamprow .lamp{font-size:.92rem}}
html[data-deck=example][data-compact] #deck{grid-template-rows:minmax(0,1fr)}[data-deck=example][data-compact] :is(.lamprow,.fuelrail){display:none}
```

## Checking

```
node tools/cockpit-check.js rsi                     what is still missing
npm run screens -- rsi                              pictures of every view, layout and size, with page errors and faults
npm run screens -- rsi --kind=ship --view=flight    just one view while you work
npm run screens -- rsi --kind=alert,silent          with everything lit, low and armed; and after the game has gone quiet
npm run screens -- rsi --art=picture.png            with a background picture of the player
npm run demo                                        try it by hand; ?only=power fills the screen with one view
node --test                                         everything else
```

It lists text that is cut off, overlaps or is under 11 pixels, keys under 38 pixels or behind something, and anything that sticks out of its
display. `npm run screens` needs Edge, and playwright-core in a folder of its own named in `PLAYWRIGHT_CORE`. To prove that nothing else
changed, take pictures before and after and use `--compare=folder`. The words "Match ship" in the list at the bottom can differ by some
150 pixels between two runs of the same code: that is the browser, not you.

### Checklist for a finished cockpit

- [ ] `node tools/cockpit-check.js <file>` says complete, and `node --test` passes with `finished: true`
- [ ] `npm run screens -- <file>` reports no page errors, and no faults of your own
- [ ] You looked at the pictures: all four sizes, ship, ground with and without readings, hover, `alert` and `silent`
- [ ] It is recognisable without its name, next to the other cockpits
- [ ] There is a signature touch, and it is original
- [ ] Alerts, armed keys, warning lamps and low bars stand out in your colours
- [ ] Text stays readable with `--art`, also on a white picture
- [ ] With motion off nothing moves
- [ ] Only your two files changed
