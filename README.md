# maykthewessen.github.io

Source for my personal site at <https://maykthewessen.github.io/>.

Static HTML, no build step. The `.nojekyll` file tells GitHub Pages to serve
files as-is instead of running Jekyll.

| File | Content |
|---|---|
| `index.html` | Home: energy markets, modelling, career, projects |
| `power-electronics.html` | PV optimiser, V2G on-board charger, EV drivetrain |
| `renewables.html` | Energy-system modelling stack, research influences |
| `photography.html` | Portfolio categories and gear |
| `404.html` | Not-found page |
| `assets/css/style.css` | All styling, light and dark |
| `sitemap.xml`, `robots.txt` | Search engine files |

## Editing

Push to `main` and GitHub Pages redeploys in about a minute. When you add a
page, add it to `sitemap.xml` and to the nav in every HTML file.

To preview locally:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

The photography index uses six of Mayk's WebP previews from the Treehouse
gallery. Check each link against the corresponding `#cat-…` heading on
the gallery when changing a series. On desktop, hover or tab through all
six links to check the large preview. On touch screens each link shows
the full photograph. Both layouts work with JavaScript disabled.
