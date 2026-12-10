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
        "columns": [vars(col) for col in chart.columns],
        "layers": vars(chart.layers) if chart.layers else None,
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
    layer_names = data.get("layers")
    rows = [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []
    if chart.layers:
        if not isinstance(layer_names, list) or not layer_names:
            layer_names = [""] * chart.layers.start
        layer_names = layer_names[: chart.layers.max]
    else:
        layer_names = []
    x_label, y_label = (str(data.get(k, ""))[:80] for k in ("xLabel", "yLabel"))
    # Errors name the first two columns as the axes are named, as the user sees them
    headings = dict(zip((col.key for col in chart.columns), (x_label, y_label), strict=False))
    try:
        values = parse_rows(chart, rows, layer_names, headings)
    except PlotError as e:
        return jsonify(error=str(e)), 400

    svg = render_svg(
        chart.key,
        values,
        color=PALETTE.get(data.get("color"), PALETTE["blue"]),
        title=str(data.get("title", ""))[:120],
        x_label=x_label,
        y_label=y_label,
        size=parse_size(data.get("width"), data.get("height")),
    )
    return jsonify(svg=svg, count=count_rows(values))


if __name__ == "__main__":
    app.run(debug=True)
