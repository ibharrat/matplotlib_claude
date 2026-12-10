import html
import json
import re

import pytest

from app import app
from plots import CHARTS
from plots.theme import PALETTE, SERIES_LINE, SERIES_MARKERS, SERIES_SHAPES


@pytest.fixture
def client():
    return app.test_client()


POINTS = [{"x": "1", "y": "2"}, {"x": "3", "y": "1"}, {"x": "2", "y": "5"}]

# Three rows of sample data for each chart, keyed by its own columns
SAMPLES = {
    "line": POINTS,
    "scatter": POINTS,
    "stem": POINTS,
    "bar": [
        {"label": "Apples", "value": "12"},
        {"label": "Pears", "value": "7"},
        {"label": "Plums", "value": "-3"},
    ],
    "stack": [
        {"x": "2022", "l0": "900", "l1": "400"},
        {"x": "2024", "l0": "1000", "l1": ""},  # a blank layer cell counts as 0
        {"x": "2023", "l0": "950", "l1": "420"},
    ],
}


def plot(client, kind="line", rows=None, **extra):
    rows = SAMPLES[kind] if rows is None else rows
    return client.post("/api/plot", json={"kind": kind, "rows": rows, **extra})


def test_every_chart_has_sample_data():
    assert set(SAMPLES) == set(CHARTS)


def test_index_lists_every_chart(client):
    page = client.get("/").get_data(as_text=True)
    # Every chart is an option in the chart-type dropdown
    for chart in CHARTS.values():
        assert f'<option value="{chart.key}" data-name="{chart.name}">{chart.name}</option>' in page
    # The page is for end users: no plotting-library names in what they see
    assert "<optgroup" not in page
    for chart in CHARTS.values():
        assert chart.library not in page
    assert 'id="resetDialog"' in page
    # The header tag starts on the first chart's full name
    first = next(iter(CHARTS.values()))
    assert f'<span id="chartName" class="tag">{first.name}</span>' in page


def test_page_describes_each_charts_table(client):
    # app.js builds the data table from these specs: each chart's columns, and its layers
    page = client.get("/").get_data(as_text=True)
    raw = re.search(r'<script id="chartSpecs" type="application/json">(.*?)</script>', page, re.S)
    specs = {s["key"]: s for s in json.loads(raw.group(1))}
    assert list(specs) == list(CHARTS)
    assert [c["name"] for c in specs["bar"]["columns"]] == ["Category", "Value"]
    assert specs["bar"]["columns"][0]["type"] == "text"
    assert specs["bar"]["axes"] == ["Category", "Value"]  # starting axis names
    assert specs["line"]["layers"] is None
    assert specs["stack"]["layers"]["start"] == 2 and specs["stack"]["axes"] == ["X", "Value"]
    # Every column shows an example of what goes in it
    for spec in specs.values():
        assert all(col["hint"].startswith("e.g. ") for col in spec["columns"])


def test_chart_fields_are_the_same_for_every_chart(client):
    # Only the data table differs between charts: title, axis names and color are always there
    page = client.get("/").get_data(as_text=True)
    for field in ('id="title"', 'id="xLabel"', 'id="yLabel"', 'class="color-picker"'):
        assert field in page
    assert " hidden" not in page.split('id="title"')[1].split('<section class="data-section">')[0]


@pytest.mark.parametrize("kind", list(CHARTS))
def test_every_chart_renders_svg(client, kind):
    r = plot(client, kind, title="T")
    assert r.status_code == 200, r.json
    assert r.json["count"] == 3
    assert r.json["svg"].lstrip().startswith("<?xml")


def test_robots_txt_blocks_crawlers(client):
    r = client.get("/robots.txt")
    assert r.status_code == 200
    assert r.mimetype == "text/plain"
    assert "Disallow: /" in r.get_data(as_text=True)


def _svg_size(svg):
    """(width, height) in pt from the SVG's root attributes."""
    w = re.search(r'<svg[^>]*\swidth="([\d.]+)pt"', svg).group(1)
    h = re.search(r'<svg[^>]*\sheight="([\d.]+)pt"', svg).group(1)
    return float(w), float(h)


def test_chart_is_drawn_at_requested_shape(client):
    r = plot(client, width=1200, height=400)
    w, h = _svg_size(r.json["svg"])
    assert w / h == pytest.approx(3, rel=0.01)


@pytest.mark.parametrize(
    "width, height",
    [(None, None), ("abc", 400), (-5, 400), ("nan", "nan"), (1e9, 1e9)],
)
def test_bad_size_still_renders(client, width, height):
    r = plot(client, width=width, height=height)
    assert r.status_code == 200
    w, h = _svg_size(r.json["svg"])
    assert w <= 3000 * 0.72 + 1 and h <= 2000 * 0.72 + 1  # 100 px per inch, 72 pt per inch


def test_blank_rows_are_skipped(client):
    r = plot(client, rows=POINTS + [{"x": "", "y": ""}, {}])
    assert r.json["count"] == 3


@pytest.mark.parametrize(
    "kind, rows, message",
    [
        ("line", [{"x": "a", "y": "2"}], "Row 1: X should be a number"),
        ("line", [{"x": "1", "y": ""}], "Row 1 needs a value for Y"),
        ("line", [{"x": "1", "y": "nan"}], "ordinary number"),
        ("bar", [{"label": "Apples", "value": "lots"}], "Value should be a number"),
        ("bar", [{"label": "", "value": "3"}], "needs a value for Category"),
        ("stack", [{"x": "1", "l0": "", "l1": ""}], "at least one layer"),
        ("stack", [{"x": "1", "l0": "x"}], "Layer 1 should be a number"),
    ],
)
def test_bad_input_returns_friendly_error(client, kind, rows, message):
    r = plot(client, kind, rows)
    assert r.status_code == 400
    assert message in r.json["error"]


def test_errors_use_the_users_column_names(client):
    r = plot(client, "bar", [{"label": "Apples", "value": "?"}], xLabel="Fruit", yLabel="Sales")
    assert "Sales should be a number" in r.json["error"]


def test_axis_names_label_the_axes(client):
    r = plot(client, xLabel="Month", yLabel="Rainfall")
    svg = r.json["svg"]
    assert ">Month<" in svg and ">Rainfall<" in svg


def test_stacked_area_names_its_layers_in_a_legend(client):
    r = plot(client, "stack", xLabel="Year", layers=["Rent", ""], yLabel="Spending")
    svg = r.json["svg"]
    assert ">Year<" in svg and ">Spending<" in svg
    assert ">Rent<" in svg and ">Layer 2<" in svg  # a blank layer name falls back


def test_bars_keep_the_order_typed_with_category_labels(client):
    svg = plot(client, "bar").json["svg"]
    labels = re.findall(r">(Apples|Pears|Plums)<", svg)
    assert labels == ["Apples", "Pears", "Plums"]


@pytest.mark.parametrize("kind", list(CHARTS))
def test_no_rows_draws_a_blank_chart(client, kind):
    r = plot(client, kind, [])
    assert r.status_code == 200
    assert r.json["count"] == 0
    assert "Enter a point to start" in r.json["svg"]
    assert SERIES_MARKERS not in r.json["svg"]


# The browser animates these tagged elements (static/app.js)
@pytest.mark.parametrize(
    "kind, tags",
    [
        ("line", [SERIES_LINE, SERIES_MARKERS]),
        ("scatter", [SERIES_MARKERS]),
        ("stem", [SERIES_SHAPES, SERIES_MARKERS]),
    ],
)
def test_series_are_tagged_for_animation(client, kind, tags):
    svg = plot(client, kind).json["svg"]
    for tag in tags:
        assert f'id="{tag}"' in svg
    # one marker per point, in x order
    markers = svg[svg.index(f'id="{SERIES_MARKERS}"') :]
    xs = [float(x) for x in re.findall(r'<use [^>]*\bx="([\d.]+)"', markers)][: len(POINTS)]
    assert len(xs) == len(POINTS) and xs == sorted(xs)


@pytest.mark.parametrize("kind", list(CHARTS))
def test_series_is_shaded_like_print(client, kind):
    svg = plot(client, kind, color="orange").json["svg"]
    assert '<radialGradient id="series-ink-e76624"' in svg
    assert 'filter id="series-paper-e76624"' in svg
    if f'id="{SERIES_MARKERS}"' in svg:
        markers = svg[svg.index(f'id="{SERIES_MARKERS}"') :]
        assert "fill: url(#series-ink-e76624)" in markers
        assert "fill: #e76624" not in markers


def test_blank_chart_still_renders_with_shading_defs(client):
    r = plot(client, rows=[])
    assert r.status_code == 200
    assert r.json["svg"].rstrip().endswith("</svg>")


def test_color_picker_keeps_palette_order(client):
    # The arrows step through data-palette; it must match PALETTE's order (JSON objects
    # get their keys sorted, so it is sent as a list of pairs) and start on the shown color.
    page = client.get("/").get_data(as_text=True)
    sent = json.loads(html.unescape(re.search(r"data-palette='([^']*)'", page).group(1)))
    assert sent == [list(item) for item in PALETTE.items()]
    first = next(iter(PALETTE))
    assert f'id="colorName" class="color-name">{first.capitalize()}<' in page


def _shape_paths(svg):
    """The d attribute of every path in a SERIES_SHAPES group, in document order."""
    groups = re.findall(rf'<g id="{SERIES_SHAPES}[^"]*"[^>]*>(.*?)</g>', svg, re.S)
    return [d for g in groups for d in re.findall(r'<path d="([^"]*)"', g)]


def _xs_of(d):
    return [float(n) for n in re.findall(r"[ML] ([-\d.]+)", d)]


@pytest.mark.parametrize("kind", ["bar", "stem"])
def test_one_shape_per_row_left_to_right(client, kind):
    # The browser slides bars and stems by position, so there is one per row, left to right
    svg = plot(client, kind).json["svg"]
    shapes = _shape_paths(svg)
    assert len(shapes) == 3
    lefts = [min(_xs_of(d)) for d in shapes]
    assert lefts == sorted(lefts)
    assert 'filter="url(#series-paper-' in svg[svg.index(f'id="{SERIES_SHAPES}') - 20 :]


def test_stacked_area_draws_one_shape_per_layer(client):
    svg = plot(client, "stack", layers=["Rent", "Food", "Fun"]).json["svg"]
    assert len(_shape_paths(svg)) == 3
    for i in range(3):
        assert f'<g id="{SERIES_SHAPES}-{i}" filter=' in svg


def test_layers_are_capped_at_six(client):
    r = plot(client, "stack", layers=[f"L{i}" for i in range(9)])
    assert r.status_code == 200
    assert len(_shape_paths(r.json["svg"])) == 6


def test_layers_start_at_the_chosen_color(client):
    svg = plot(client, "stack", color="aqua", layers=["A", "B"]).json["svg"]
    colors = list(PALETTE.values())
    first = colors.index(PALETTE["aqua"])
    for hex_ in colors[first : first + 2]:
        assert f"fill: {hex_}" in svg
