# LivePlot

A web app where the user enters data in the browser and gets Python-rendered visualizations back.
Built incrementally: currently line, scatter, bar, stem, pie and histogram charts, each with its own data table.

**Audience: everyday users who want to see their data as a chart.** The UI talks about charts and
data, never about plotting libraries: no "matplotlib", "seaborn" or "plotly" in anything a user sees.
**Under the hood, charts must be produced by Python** (matplotlib, seaborn, plotly-python, etc.), not by
a JS charting library. The frontend's job is input and display.

**Many chart types, each easy to fill in.** The goal is a wide variety of charts, but every one must be
as obvious to enter data for as a line chart: a few fixed, plainly named columns, one row per point or
bar, nothing to explain. A chart whose input would confuse an average user (several value columns per
row, series that stack, columns to add and remove, matrices) doesn't go in, however useful it is; that
is why the stacked area chart was removed. When adding a chart, ask "would someone get this right on
their first try without reading anything?"

## Stack
- **Backend:** Python 3.14, Flask, served by gunicorn in production. Virtualenv in `.venv/`.
- **Charts:** matplotlib (Agg backend, headless) renders SVG on the server. Planned: seaborn, pandas, scipy, plotly-python.
- **Frontend:** Jinja templates, plain CSS with theme variables, plain JS. No framework and no build step (deliberate; keeps the focus on Python).
- **Tooling:** pytest, ruff (config in `pyproject.toml`), pip with `requirements.txt` / `requirements-dev.txt`.
- **Hosting:** https://liveplot.up.railway.app on Railway free plan ($1/month of usage credit), deployed from GitHub on push to `main`. Start command in `railway.json`; Python version in `.python-version`. Kept inside the free credit by: 1 gunicorn worker (~100 MB), App Sleeping enabled in the Railway service settings, and `/robots.txt` disallowing crawlers, since every request wakes the app. Don't add keep-alive pings or uptime monitors.
- **Repo:** GitHub `ibharrat/matplotlib_claude` (private), branch `main`.

## Commands
```
.venv\Scripts\python app.py                         # dev server, http://127.0.0.1:5000, auto-reload
.venv\Scripts\pip install -r requirements-dev.txt   # deps + dev tools
.venv\Scripts\python -m pytest -q                   # tests
.venv\Scripts\python -m ruff check --fix . ; .venv\Scripts\python -m ruff format .
```
gunicorn doesn't run on Windows, so use `python app.py` locally; Railway uses gunicorn.

## Layout
- `app.py`: Flask routes only. `GET /` renders the page (with each chart's table spec, `chart_spec()`, as JSON in `#chartSpecs`); `POST /api/plot` returns `{svg, count}` or `{error}` with status 400; `POST /api/download` returns the chart as a file (see API contract); `GET /robots.txt` blocks crawlers. `chart_request()` reads the request both share.
- `plots/`: all chart code.
  - `__init__.py`: `parse_rows()` (turns table rows into the chart's data, keyed by its column keys; validation raises `PlotError` with a message the user sees, naming the first two columns by the user's axis names) and `render_svg()` (creates the figure, applies the theme, then calls the chart's draw function so it can adjust the theme, saves SVG) and `render_file()` (the same chart as a PNG, SVG or PDF download, listed in `DOWNLOADS`). **Import each new chart module here.**
  - `registry.py`: `@register(key, label=, library=, name=, columns=, unit=, color_per_row=, axes=)` decorator and the `CHARTS` dict. The UI's chart-type dropdown is generated from `CHARTS`, in registration order: `label` is a short name ("Line"), `name` the full name shown in the dropdown and the header tag next to LivePlot ("Line chart"; defaults to "<label> chart"). **Each chart declares the data it needs** as `Column`s (key, starting heading, `number`/`text`, optional X/Y badge, placeholder hint and `nonnegative`; default `XY`); `unit` names a row in the count ("3 bars"). Every column has an `e.g.` example `hint`, shown in the empty row; `axes()` gives the chart's starting X/Y axis names (the first two headings, or `axes=` when the axes aren't the columns, like a histogram's Value/Count; `axes=None` for a chart without axes, like a pie, hides the axis-name fields). `color_per_row=True` gives every row its own color (bar, pie): see "Colors per row" below.
  - `theme.py`: colors, `PALETTE`, rcParams, `style_axes()`, `draw_empty()` (the blank starting chart), `shade_series()` (dark matte gradient, paper grain and cut-out shadow on the series), and the `SERIES_LINE` / `SERIES_MARKERS` / `SERIES_SHAPES` / `SERIES_SLICES` element ids.
  - `matplotlib_basic.py`: `line`, `scatter`, `stem` (X | Y numbers), `bar` (Category text | Value; bars stay in the order typed), `pie` (Category | Amount, no negatives; slices clockwise from 12 o'clock in the order typed, labelled "Name  40%", axes off, title kept at the left via `adjustable="datalim"`), `histogram` (one Value column; whole numbers within 40 of each other get one bar per number, otherwise `bins="auto"`). Each draw function has the signature `draw(ax, data, color)`. Charts with an x axis sort by x (`_sorted()`) and use whole-number ticks when every x is whole (`_whole_number_ticks()`). Artists are tagged so the browser can animate them: `SERIES_LINE` on the line, `SERIES_MARKERS` on the point markers, `SERIES_SHAPES` on a collection (stems), and `f"{SERIES_SHAPES}-{i}"` on each separate patch (bars, histogram bars), and `f"{SERIES_SLICES}-{i}"` on each pie wedge.
- **Downloading:** the Download button at the right of the top bar (`#downloadBtn`, disabled until the chart shows data) opens `#downloadMenu`: PNG (drawn at 2× for sharpness), SVG (the page's own, shading included) and PDF (vector, selectable text). PNG and PDF don't carry the SVG-only shading. Files are drawn at the chart's on-screen shape with a 20px margin (`FILE_MARGIN`, = the stage padding) and named after the title (`file_stem()`, "chart" if none). Up/Down move through the menu, Esc closes.
- `templates/index.html`: controls panel (chart-type dropdown, title, X/Y axis-name fields, color picker with prev/next arrows, data table built by `app.js`), the chart stage, and `#resetDialog`.
- **Minimizing the panel:** the minimize button at the right of the Chart heading (`#hidePanel`, a white dash on a square chip filled with the chosen color, shaded like the panel outline) rolls the controls up like a window blind (the panel's bottom edge rises, animated in `app.js`) to a 72px bar at the top of its column (`#showPanel`): exactly the Chart heading row, so "Chart & data" sits where CHART was, in the same style, and the expand chip (a white down chevron on the same colored chip) lands exactly where the minimize chip was, and the chart panel glides (lifted out of the grid with `position: fixed`, `glideStage()`) to span the full width below it. Restoring glides the chart back first, then pulls the blind down. Redraws are held while things move (`layoutMoving`) and done once at the end; any redraw at a new size crossfades over the old render (`crossfade()`) instead of snapping. No animation under `prefers-reduced-motion`. `.layout.minimized` in CSS; remembered in `localStorage` (`liveplot.minimized`).
- **Only the data table differs between charts.** The Chart section (type, title, X/Y axis names, color) is the same for every chart (a pie hides the axis names, having no axes); switching sets the axis fields to the new chart's starting names. The table's columns come from the chart's spec. X/Y headings are read-only and show the axis-name fields (badges tie them together). The empty row at the bottom is where the next value goes: "+" for its number and an "e.g." example in each cell. The panel is 390px.
- **Colors per row** (bar, pie): the table has a color square in each row; clicking it opens `#colorMenu`, a 5×4 grid of every color (arrow keys move, Esc closes). The main color control is labelled "First color": it is row 1's color and the panel outline, and the other rows follow it in palette order unless the user picked one for that row (`row._color` in `app.js`, a palette name). Picking a color for row 1 changes the main color. If a row with its own color becomes row 1 (the one above was removed), its color becomes the main color. The page sends `colors` (one palette name per sent row); `row_colors()` in `app.py` checks them, falls back to palette order, and passes hex values to the draw function as `data["colors"]`.
- **Switching chart type clears the data.** If there are points, `app.js` snaps the dropdown back and opens `#resetDialog` ("Keep current chart" is focused; Esc cancels). Only on confirm does it apply the new type, with a fresh table (its columns) and its starting axis names. The title is kept. With no data it switches straight away.
- `static/app.js`: a `state` object (`kind`, `color`, `rows` keyed by column, starting empty). Redraws are debounced (300 ms) and the newest request wins; a row is sent once every column is filled. The table is edited spreadsheet-style (Enter moves across, then down). The Text view and pasting take one row per line in column order; a first line of names fills in the axis names.
  - **Animation:** JS never draws chart content; it only moves what matplotlib drew. From blank, `#series-line` draws on like a pen stroke and each `#series-markers` `<use>` pops in. Each shape (every `<path>` under an id starting `series-shapes`) grows up from its first vertex, the baseline, left to right. Pie slices (`series-slices`) turn in from a quarter turn back and grow out of the center; they don't morph (curved outlines), so later renders just swap. On later renders, `morph()` slides each line vertex, marker and shape vertex from its old to its new position (matched by index in x order; new points, bars and stems start at the old last one; an outline whose vertex count changed is stretched from the old one). Skipped on resize and under `prefers-reduced-motion`. `path.simplify` is off in `theme.py` so every vertex survives.
- `static/style.css`: dark theme tokens in `:root`.
- `tests/test_api.py`: every registered chart is tested automatically (parametrized over `CHARTS`).

### Adding a chart
1. Create a new module, or extend one, in `plots/`, and decorate the draw function with `@register(...)`. Give it the `columns` a user would naturally fill in for that chart; don't force X/Y on data that isn't X/Y. It must pass the "easy to fill in" rule at the top: if the input needs explaining, pick a different chart.
2. Import the module in `plots/__init__.py`.
3. Add sample rows for it to `SAMPLES` in `tests/test_api.py` (a test fails without them) and run the tests. The new chart is tested and appears in the dropdown, with its own table, with no other changes. `library` is internal bookkeeping only; a test fails if it shows up in the page.
4. To get the draw-on/morph animation, tag the series artists with `SERIES_LINE` / `SERIES_MARKERS` / `SERIES_SHAPES` (see `matplotlib_basic.py`). Shapes morph vertex by vertex, so keep each shape's vertex order stable as rows are added. Untagged charts still work; they just swap without animating.

## API contract
`POST /api/plot`
```json
{ "kind": "<CHARTS key>", "rows": [{"<column key>": "1"}],
  "color": "<PALETTE key>", "title": "", "xLabel": "", "yLabel": "", "width": 900, "height": 560 }
```
Cells arrive as strings and are parsed on the server per the chart's columns; blank rows are skipped. `xLabel`/`yLabel` name the axes, and errors name the first two columns by them. An empty `rows` list returns a blank chart (`count: 0`), not an error.
`POST /api/download` takes the same body plus `"format"`: `"png"`, `"svg"` or `"pdf"`. It returns the file with `Content-Disposition: attachment; filename="<title>.<format>"`, or `{error}` with status 400 (unknown format, bad data, or no rows).
`width`/`height` are the chart area in CSS px. `parse_size()` clamps them (bad values fall back to 800×500)
and the figure is drawn at that shape with 100 px = 1 inch, so text stays the same on-screen size.
On wide screens the page fits the window and `app.js` redraws when the chart area is resized.

## Design rules (keep these)
- **UI is black/dark gray, and only the data has color**, apart from the chosen color as an accent (focus rings, brand dot, the minimize button) and the outline of the two main panels. Page bg `#0a0a0a`, panels `#141414`, inputs `#1b1b1b`, borders `#262626`/`#353535`, text `#efefef` / `#9c9c9c` / `#6b6b6b`.
- The data and chart panels have a 3px outline in the chosen color (`--accent`), printed like the brand dot but stronger: a deep matte gradient from lit (25% white) at the top left to near-black (78% black) at the bottom right, a dark inner edge, and a tight dark shadow below. No glow. Keep it in step with `.brand-dot`.
- The chart surface must equal the panel color (`SURFACE` in `plots/theme.py` = `--surface` in CSS). Change both together.
- Series colors are vivid values stepped for a dark background (blue `#338ced`, orange `#e76624`, aqua `#00a888`, yellow `#d28e05`, magenta `#e24d8b`, violet `#9887ef`, then 14 more in `PALETTE`, 20 in all, each a common color name and at least 3:1 contrast on the surface). The main color control shows one color at a time with prev/next arrows (Left/Right keys too), wrapping around; don't lay out every swatch there (the per-row color menu is the one place every swatch shows). When a chart has several colors, assign them in this fixed order starting from the chosen color, and let the user change any of them. Never use a dual y-axis.
- Chart styling: bold 3.5px lines (3px stems), 13px markers with no ring, bars with no edge and no vertical grid (the series should feel substantial, like the user is making it), no top or right spines, faint grid, gray tick labels, left-aligned bold title.
- **The series looks printed and cut out, not glowing.** `shade_series()` in `plots/theme.py` edits the finished SVG (matplotlib has no gradients or filters): markers get a dark, matte radial gradient (8% white at 38%/32%, 18% black at 45%, 60% black at the rim), and the line and markers a "paper" filter: fine ink grain, everything ~15% darker, a shaded lower edge and a tight dark shadow below, like a shape cut from a dark magazine page and pasted on. No glows. Keep it in step with `static/favicon.svg`, `.brand-dot` and the `.panel` outline in `style.css`.
- **Squared-off, strong look:** `--radius` 4px for panels, `--radius-sm` 2px for inputs, buttons, table and swatches (square color chip; only the brand dot is round). Input borders and the lines inside panels use `#353535`. The `LivePlot` wordmark is 24px weight 800; section headings (CHART, DATA) are bold uppercase in the primary text color, field labels one step quieter. The chart title is 19pt bold. Keep the controls generously spaced (24px section padding, 42px table rows).
- Text in SVGs stays as real text (`svg.fonttype = none`).
- Font is Jost, loaded from Google Fonts in `index.html`. It is not installed on the server: `theme.py` lists it first so the SVG names it, and matplotlib measures with DejaVu Sans.

## Roadmap
1. "View Python" panel showing the code that produced each chart (top priority for the showcase goal)
2. seaborn charts (distribution, regression, heatmap)
3. More easy-to-fill-in charts (horizontal bar, step line, box plot, ...), each passing the rule at the top
4. CSV upload or paste, via pandas
5. Trend lines and curve fitting with numpy/scipy
6. Interactive charts with plotly-python
7. ~~Download as PNG, SVG or PDF~~ Done
8. ~~Deploy to Railway~~ Done: https://liveplot.up.railway.app

## Conventions
- Keep it dependency-light; add libraries when a feature needs them.
- Validate input on the server and return friendly `error` messages.
- Run ruff and pytest before committing.
