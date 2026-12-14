"""LivePlot: a web UI that turns user-entered data into Python-rendered charts."""

import re

from flask import Flask, Response, jsonify, render_template, request

from plots import (
    CHARTS,
    DOWNLOADS,
    PALETTE,
    PlotError,
    count_rows,
    parse_rows,
    parse_size,
    render_file,
    render_svg,
)

app = Flask(__name__)


@app.get("/")
def index():
    return render_template(
        "index.html",
        palette=PALETTE,
        charts=CHARTS.values(),
        specs=[chart_spec(c) for c in CHARTS.values()],
        downloads=[(fmt, desc) for fmt, (_, desc) in DOWNLOADS.items()],
    )


def chart_spec(chart):
    """What the page needs to build a chart's data table (static/app.js)."""
    return {
        "key": chart.key,
        "unit": chart.unit,
        "axes": chart.axes(),
        "hasAxes": chart.start_axes is not None,
        "colorPerRow": chart.color_per_row,
        "columns": [vars(col) for col in chart.columns],
    }


@app.get("/robots.txt")
def robots():
    # Ask crawlers to stay away: on Railway's free plan every request wakes the sleeping app.
    return "User-agent: *\nDisallow: /\n", 200, {"Content-Type": "text/plain"}


@app.post("/api/plot")
def plot():
    try:
        chart, values, args = chart_request()
    except PlotError as e:
        return jsonify(error=str(e)), 400
    return jsonify(svg=render_svg(chart.key, values, **args), count=count_rows(values))


@app.post("/api/download")
def download():
    """The chart as a file: the same request as /api/plot plus "format" (a DOWNLOADS key)."""
    fmt = (request.get_json(silent=True) or {}).get("format")
    if fmt not in DOWNLOADS:
        return jsonify(error="Choose PNG, SVG or PDF."), 400
    try:
        chart, values, args = chart_request()
    except PlotError as e:
        return jsonify(error=str(e)), 400
    if not count_rows(values):
        return jsonify(error="Add some data first, then download the chart."), 400
    body = render_file(fmt, chart.key, values, **args)
    name = f"{file_stem(args['title'])}.{fmt}"
    return Response(
        body,
        mimetype=DOWNLOADS[fmt][0],
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


def chart_request():
    """Read a chart request (see the API contract in CLAUDE.md): the chart, its parsed data, and
    the drawing options. Raises PlotError on bad data."""
    data = request.get_json(silent=True) or {}
    chart = CHARTS.get(data.get("kind")) or CHARTS["line"]
    rows = data.get("rows")
    rows = [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []
    x_label, y_label = (str(data.get(k, ""))[:80] for k in ("xLabel", "yLabel"))
    # Errors name the first two columns as the axes are named, as the user sees them
    headings = dict(zip((col.key for col in chart.columns), (x_label, y_label), strict=False))
    values = parse_rows(chart, rows, headings)

    color = PALETTE.get(data.get("color"), PALETTE["blue"])
    if chart.color_per_row:
        values["colors"] = row_colors(color, data.get("colors"), count_rows(values))
    args = {
        "color": color,
        "title": str(data.get("title", ""))[:120],
        "x_label": x_label,
        "y_label": y_label,
        "size": parse_size(data.get("width"), data.get("height")),
    }
    return chart, values, args


def file_stem(title):
    """A safe file name from the chart title: "Sales / 2026" -> "Sales-2026"; "chart" if none."""
    stem = re.sub(r"[^\w-]+", "-", title, flags=re.ASCII).strip("-")[:60]
    return stem or "chart"


def row_colors(first, chosen, n):
    """One color per row for charts like bar and pie: the user's choice for that row (a PALETTE
    name) if valid, else palette order starting from the chart's color."""
    order = list(PALETTE.values())
    start = order.index(first)
    chosen = chosen if isinstance(chosen, list) else []
    return [
        PALETTE.get(chosen[i]) if i < len(chosen) and chosen[i] in PALETTE
        else order[(start + i) % len(order)]
        for i in range(n)
    ]  # fmt: skip


if __name__ == "__main__":
    app.run(debug=True)
