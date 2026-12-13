"""LivePlot: a web UI that turns user-entered data into Python-rendered charts."""

from flask import Flask, jsonify, render_template, request

from plots import CHARTS, PALETTE, PlotError, count_rows, parse_rows, parse_size, render_svg

app = Flask(__name__)


@app.get("/")
def index():
    return render_template(
        "index.html",
        palette=PALETTE,
        charts=CHARTS.values(),
        specs=[chart_spec(c) for c in CHARTS.values()],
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
    data = request.get_json(silent=True) or {}
    chart = CHARTS.get(data.get("kind")) or CHARTS["line"]
    rows = data.get("rows")
    rows = [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []
    x_label, y_label = (str(data.get(k, ""))[:80] for k in ("xLabel", "yLabel"))
    # Errors name the first two columns as the axes are named, as the user sees them
    headings = dict(zip((col.key for col in chart.columns), (x_label, y_label), strict=False))
    try:
        values = parse_rows(chart, rows, headings)
    except PlotError as e:
        return jsonify(error=str(e)), 400

    color = PALETTE.get(data.get("color"), PALETTE["blue"])
    if chart.color_per_row:
        values["colors"] = row_colors(color, data.get("colors"), count_rows(values))
    svg = render_svg(
        chart.key,
        values,
        color=color,
        title=str(data.get("title", ""))[:120],
        x_label=x_label,
        y_label=y_label,
        size=parse_size(data.get("width"), data.get("height")),
    )
    return jsonify(svg=svg, count=count_rows(values))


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
