# LivePlot

A web app where the user enters data in the browser and gets Python-rendered visualizations back.
Built incrementally: currently a single X/Y series rendered as a line, scatter, bar, stem or stacked area chart.

**Audience: everyday users who want to see their data as a chart.** The UI talks about charts and
data, never about plotting libraries: no "matplotlib", "seaborn" or "plotly" in anything a user sees.
**Under the hood, charts must be produced by Python** (matplotlib, seaborn, plotly-python, etc.), not by
a JS charting library. The frontend's job is input and display.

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
- `app.py`: Flask routes only. `GET /` renders the page; `POST /api/plot` returns `{svg, count}` or `{error}` with status 400; `GET /robots.txt` blocks crawlers.
- `plots/`: all chart code.
  - `__init__.py`: `parse_points()` (validation; raises `PlotError` with a message the user sees) and `render_svg()` (creates the figure, calls the chart's draw function, applies the theme, saves SVG). **Import each new chart module here.**
  - `registry.py`: `@register(key, label=, library=, name=)` decorator and the `CHARTS` dict. The UI's chart-type dropdown is generated from `CHARTS`, in registration order: `label` is a short name ("Line"), `name` the full name shown in the dropdown and the header tag next to LivePlot ("Line chart"; defaults to "<label> chart").
  - `theme.py`: colors, `PALETTE`, rcParams, `style_axes()`, `draw_empty()` (the blank starting chart), `shade_series()` (dark matte gradient, paper grain and cut-out shadow on the series), and the `SERIES_LINE` / `SERIES_MARKERS` / `SERIES_SHAPES` element ids.
  - `matplotlib_basic.py`: `line`, `scatter`, `bar`, `stem`, `stack` (stacked area). Each draw function has the signature `draw(ax, xs, ys, color)`, sorts points by x (`_sorted()`), and tags its artists so the browser can animate them: `SERIES_LINE` on the line, `SERIES_MARKERS` on the point markers, `SERIES_SHAPES` on a collection (stems) or one shape (the area), and `f"{SERIES_SHAPES}-{i}"` on each separate patch (bars). Bars are 80% of the closest x gap wide. The area's polygon starts with its two baseline corners, then follows the points, so adding a point only appends vertices.
- `templates/index.html`: controls panel (chart-type dropdown, title and X/Y axis-name fields, color picker with prev/next arrows, data table whose read-only column headings mirror the axis names), the chart stage, and `#resetDialog`.
- **Switching chart type clears the data.** If there are points, `app.js` snaps the dropdown back and opens `#resetDialog` ("Keep current chart" is focused; Esc cancels). Only on confirm does it apply the new type and call `clearData()`. Title and axis names are kept. With no data it switches straight away.
- `static/app.js`: a `state` object (`kind`, `color`, `points`, starting empty). Redraws are debounced (300 ms) and the newest request wins; only rows with both cells filled are sent. The table is edited spreadsheet-style.
  - **Animation:** JS never draws chart content; it only moves what matplotlib drew. From blank, `#series-line` draws on like a pen stroke and each `#series-markers` `<use>` pops in. Each shape (every `<path>` under an id starting `series-shapes`) grows up from its first vertex, the baseline, left to right. On later renders, `morph()` slides each line vertex, marker and shape vertex from its old to its new position (matched by index in x order; new points, bars and stems start at the old last one). Skipped on resize and under `prefers-reduced-motion`. `path.simplify` is off in `theme.py` so every vertex survives.
- `static/style.css`: dark theme tokens in `:root`.
- `tests/test_api.py`: every registered chart is tested automatically (parametrized over `CHARTS`).

### Adding a chart
1. Create a new module, or extend one, in `plots/`, and decorate the draw function with `@register(...)`.
2. Import the module in `plots/__init__.py`.
3. Run the tests. The new chart is tested and appears in the dropdown with no other changes. `library` is internal bookkeeping only; a test fails if it shows up in the page.
4. To get the draw-on/morph animation, tag the series artists with `SERIES_LINE` / `SERIES_MARKERS` / `SERIES_SHAPES` (see `matplotlib_basic.py`). Shapes morph vertex by vertex, so keep each shape's vertex order stable as points are added. Untagged charts still work; they just swap without animating.

## API contract
`POST /api/plot`
```json
{ "points": [{"x": "1", "y": "2"}], "kind": "<CHARTS key>", "color": "<PALETTE key>",
  "title": "", "xLabel": "", "yLabel": "", "width": 900, "height": 560 }
```
Values arrive as strings and are parsed on the server. Points are sorted by x. An empty `points` list returns a blank chart (`count: 0`), not an error.
`width`/`height` are the chart area in CSS px. `parse_size()` clamps them (bad values fall back to 800×500)
and the figure is drawn at that shape with 100 px = 1 inch, so text stays the same on-screen size.
On wide screens the page fits the window and `app.js` redraws when the chart area is resized.

## Design rules (keep these)
- **UI is black/dark gray, and only the data has color.** Page bg `#0a0a0a`, panels `#141414`, inputs `#1b1b1b`, borders `#262626`/`#353535`, text `#efefef` / `#9c9c9c` / `#6b6b6b`.
- The chart surface must equal the panel color (`SURFACE` in `plots/theme.py` = `--surface` in CSS). Change both together.
- Series colors are vivid values stepped for a dark background (blue `#338ced`, orange `#e76624`, aqua `#00a888`, yellow `#d28e05`, magenta `#e24d8b`, violet `#9887ef`, then 14 more in `PALETTE`, 20 in all, each a common color name and at least 3:1 contrast on the surface). The color control shows one color at a time with prev/next arrows (Left/Right keys too), wrapping around; don't lay out every swatch. When there are several series, assign them in this fixed order and never cycle colors. Never use a dual y-axis.
- Chart styling: bold 3.5px lines (3px stems), 13px markers with no ring, bars with no edge, area fill at 35% under its line (the series should feel substantial, like the user is making it), no top or right spines, faint grid, gray tick labels, left-aligned bold title.
- **The series looks printed and cut out, not glowing.** `shade_series()` in `plots/theme.py` edits the finished SVG (matplotlib has no gradients or filters): markers get a dark, matte radial gradient (8% white at 38%/32%, 18% black at 45%, 60% black at the rim), and the line and markers a "paper" filter: fine ink grain, everything ~15% darker, a shaded lower edge and a tight dark shadow below, like a shape cut from a dark magazine page and pasted on. No glows. Keep it in step with `static/favicon.svg` and `.brand-dot` in `style.css`.
- **Squared-off, strong look:** `--radius` 4px for panels, `--radius-sm` 2px for inputs, buttons, table and swatches (square color chip; only the brand dot is round). Panel and input borders use `#353535`. The `LivePlot` wordmark is 24px weight 800; section headings (CHART, DATA) are bold uppercase in the primary text color, field labels one step quieter. The chart title is 19pt bold. Keep the controls generously spaced (24px section padding, 42px table rows).
- Text in SVGs stays as real text (`svg.fonttype = none`).
- Font is Jost, loaded from Google Fonts in `index.html`. It is not installed on the server: `theme.py` lists it first so the SVG names it, and matplotlib measures with DejaVu Sans.

## Roadmap
1. "View Python" panel showing the code that produced each chart (top priority for the showcase goal)
2. seaborn charts (distribution, regression, heatmap)
3. Several series per chart, with a legend
4. CSV upload or paste, via pandas
5. Trend lines and curve fitting with numpy/scipy
6. Interactive charts with plotly-python
7. Download as PNG or SVG
8. ~~Deploy to Railway~~ Done: https://liveplot.up.railway.app

## Conventions
- Keep it dependency-light; add libraries when a feature needs them.
- Validate input on the server and return friendly `error` messages.
- Run ruff and pytest before committing.
