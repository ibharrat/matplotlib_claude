"""LivePlot: a web UI that turns user-entered data into Python-rendered charts."""

from flask import Flask, jsonify, render_template, request

from plots import CHARTS, PALETTE, PlotError, parse_points, parse_size, render_svg

app = Flask(__name__)


@app.get("/")
def index():
    return render_template("index.html", palette=PALETTE, charts=CHARTS.values())


@app.get("/robots.txt")
def robots():
    # Ask crawlers to stay away: on Railway's free plan every request wakes the sleeping app.
    return "User-agent: *\nDisallow: /\n", 200, {"Content-Type": "text/plain"}


@app.post("/api/plot")
def plot():
    data = request.get_json(silent=True) or {}
    try:
        xs, ys = parse_points(data.get("points", []))
    except PlotError as e:
        return jsonify(error=str(e)), 400

    kind = data.get("kind") if data.get("kind") in CHARTS else "line"
    svg = render_svg(
        kind,
        xs,
        ys,
        color=PALETTE.get(data.get("color"), PALETTE["blue"]),
        title=str(data.get("title", ""))[:120],
        x_label=str(data.get("xLabel", ""))[:80],
        y_label=str(data.get("yLabel", ""))[:80],
        size=parse_size(data.get("width"), data.get("height")),
    )
    return jsonify(svg=svg, count=len(xs))


if __name__ == "__main__":
    app.run(debug=True)
