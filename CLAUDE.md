# LivePlot

A web app where the user enters data in the browser and gets Python-rendered visualizations back.
Built incrementally: currently a single X/Y series rendered as a line or scatter plot.

**Main goal: showcase matplotlib and other Python libraries.** Charts must be produced by Python
(matplotlib, seaborn, plotly-python, etc.), not by a JS charting library. The frontend's job is
input and display.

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
  - `registry.py`: `@register(key, label=, library=)` decorator and the `CHARTS` dict. The UI's plot-type buttons are generated from `CHARTS`.
  - `theme.py`: colors, `PALETTE`, rcParams, `style_axes()`, `draw_empty()` (the blank starting chart), and the `SERIES_LINE` / `SERIES_MARKERS` element ids.
  - `matplotlib_basic.py`: `line`, `scatter`. Each draw function has the signature `draw(ax, xs, ys, color)`, sorts points by x, and tags its artists with `set_gid(SERIES_LINE)` / `set_gid(SERIES_MARKERS)` so the browser can animate them.
- `templates/index.html`: controls panel (labels, plot type, color swatches, data table) and the chart stage.
- `static/app.js`: a `state` object (`kind`, `color`, `points`, starting empty). Redraws are debounced (300 ms) and the newest request wins; only rows with both cells filled are sent. The table is edited spreadsheet-style.
  - **Animation:** JS never draws chart content; it only moves what matplotlib drew. From blank, `#series-line` draws on like a pen stroke and each `#series-markers` `<use>` pops in. On later renders, `morph()` slides each line vertex and marker from its old to its new position (matched by index in x order; new points start at the old last point). Skipped on resize and under `prefers-reduced-motion`. `path.simplify` is off in `theme.py` so every vertex survives.
- `static/style.css`: dark theme tokens in `:root`.
- `tests/test_api.py`: every registered chart is tested automatically (parametrized over `CHARTS`).

### Adding a chart
1. Create a new module, or extend one, in `plots/`, and decorate the draw function with `@register(...)`.
2. Import the module in `plots/__init__.py`.
3. Run the tests. The new chart is tested and appears in the UI with no other changes.
4. To get the draw-on/morph animation, tag the series artists with `SERIES_LINE` / `SERIES_MARKERS` (see `matplotlib_basic.py`). Untagged charts still work; they just swap without animating.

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
- Series colors are vivid values stepped for a dark background (blue `#338ced`, orange `#e76624`, aqua `#00a888`, yellow `#d28e05`, magenta `#e24d8b`, violet `#9887ef`). When there are several series, assign them in this fixed order and never cycle colors. Never use a dual y-axis.
- Chart styling: 2px lines, 8px markers with a 2px ring in the surface color, no top or right spines, faint grid, gray tick labels, left-aligned bold title.
- Text in SVGs stays as real text (`svg.fonttype = none`).
- Font is Roboto Slab, loaded from Google Fonts in `index.html`. It is not installed on the server: `theme.py` lists it first so the SVG names it, and matplotlib measures with DejaVu Serif.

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
