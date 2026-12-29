# maykthewessen.github.io

Source for my personal site at <https://maykthewessen.github.io/>.

Static HTML, no build step, no dependencies. The `.nojekyll` file tells GitHub
Pages to serve files as they are instead of running Jekyll.

| File | Content |
|---|---|
| `index.html` | Home: from weather to revenue, real day-ahead prices, projects, career, toolbox |
| `power-electronics.html` | PV optimiser, V2G on-board charger, EV drivetrain |
| `renewables.html` | Energy-system modelling stack, research influences |
| `photography.html` | Four photographs, six series with a preview, and gear |
| `404.html` | Not-found page |
| `assets/css/style.css` | Shared by every page: type, colour, navigation, reading parts |
| `assets/css/flow.css` | Pages with a moving picture: scenes, first screen, reading parts |
| `assets/css/home.css`, `pages.css`, `photography.css` | What only the homepage, the two technical pages or the photo page needs |
| `assets/js/home.js`, `electronics.js`, `renewables.js`, `photography.js` | Entry point per page |
| `assets/js/stills.js` | Chooses between the moving picture and the stills, and falls back to the stills |
| `assets/js/flow/` | The moving picture, hand-written WebGL2 |
| `assets/js/dayahead/` | The real day-ahead prices on the homepage |
| `assets/js/photos/` | The photo page: photographs that fall apart into points |
| `assets/img/scenes/` | Stills of every scene |
| `assets/img/photos/` | The photographs in every width a screen may need, as AVIF and WebP, made by `tools/make_photos.sh` |
| `assets/img/photography/` | One preview per series, from the Treehouse gallery |
| `assets/img/share/` | 1200 x 630 pictures for shared links |
| `sitemap.xml`, `robots.txt` | Search engine files |

## Editing

Push to `main` and GitHub Pages redeploys in about a minute. When you add a
page, add it to `sitemap.xml` and to the nav in every HTML file. After a change
in content, renew `lastmod` in `sitemap.xml`.

To preview locally:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## The moving picture

One fixed canvas sits behind the page. On a wide screen it holds 365 x 96
points, one for every quarter-hour of a year. Every section with a
`data-scene` attribute is a stop, and the same points travel from stop to stop
while you scroll.

- A scene is a function in `assets/js/flow/scenes/` that fills buffers with
  points, lines and faces once, and returns a camera and labels. The homepage
  lists its scenes in `scenes/index.js`, power electronics in
  `scenes/electronics.js` and renewables in `scenes/field.js`.
- `geometry.js` names the ways a vertex can move. `shaders.js` implements them
  in `pose()`, so the GPU does the animation.
- `timeline.js` turns the scroll position into two scenes and a mix.
- A change of scene is a front that runs over the picture from left to right.
  The old scene stands on one side of it, the new one on the other, and points
  fly only in the strip between them. For that, `Points.finish()` sorts the
  points of every scene the same way: columns from left to right, and each
  column from bottom to top. A scene says where its points stand with `side`
  and `rise`.
- Two layouts: text next to the picture, or below it on a narrow, upright
  window. The media query for that is `STACKED` in `engine.js`, and the same
  one in `flow.css` and `home.css`. A test compares them.
- `[data-quiet]` marks text the picture has to dim behind. `[data-dawn]` marks
  the stretch where night turns into the light reading colours.
- To use it on another page, copy the `.stage` element and the two script
  tags from `renewables.html`, add `data-scene` sections and call `startFlow` from
  `start.js` with a function that imports the scenes.

The photo page has its own small module. It draws the photographs that are on
the page already, and sleeps while nobody scrolls. The browser picks the width
that fits the screen, up to 3840 pixels, and the smallest one stands in until
that has arrived. `tools/make_photos.sh` makes the widths from an original and
prints the `srcset`. The barge on the Maas still waits for its original. Shade for the text falls in
from one edge of the photograph. A section with the class `pale` gets dark text
and a light haze instead.

Each preview in the list of series links to a `#cat-` heading on the gallery at
treehouseenergy.nl. Check those links when a series changes there.

Network, prices, dispatch, waveforms and weather are invented for the picture.
The battery follows a schedule that `market.js` solves in the browser.

## The real prices

`#day-ahead` on the homepage shows the Dutch day-ahead price per quarter-hour
for yesterday, today and tomorrow. The browser asks SMARD for it when the
section comes near the screen. SMARD needs no key.

- `prices.js` loads the week files and cuts them into days on the clock of
  Amsterdam. SMARD files the Netherlands as filter 256 under the region `DE`.
- `chart.js` fills in the `<template>` in the section, once per day. It moves
  along every quarter-hour, and asks for tomorrow again until it is there.
- A price that is missing stays missing. If SMARD does not answer, the section
  says so and the rest of the page carries on.

## Tests

The tests check that schedule, build every scene, cut days with a clock change
or missing prices, and look for dead links, missing files and structured data
that disagrees with the pages:

```sh
node --test tests/*.test.mjs
```

Readers with reduced motion, data saving, no WebGL2 or no JavaScript get the
stills. So does everybody whose browser cannot load the script, or loses the
picture halfway. After changing a scene, renew them with `tools/capture_stills.mjs`, and
the pictures for shared links with `tools/capture_share.mjs`.

## Credits

- Outline of the Netherlands: CBS / Kadaster provincial boundaries via PDOK,
  CC BY 4.0, merged and simplified.
- Day-ahead prices: [Bundesnetzagentur | SMARD.de](https://www.smard.de/en),
  CC BY 4.0.
- Photographs: Mayk Thewessen, all rights reserved.
- Typefaces: Smooch Sans and National Park, SIL Open Font License. The licence
  texts are next to the files in `assets/fonts/`.
