import re
from itertools import pairwise

import pytest

from app import app
from plots import CHARTS
from plots.theme import PALETTE, SERIES_LINE, SERIES_MARKERS, SERIES_SHAPES


@pytest.fixture
def client():
    return app.test_client()


POINTS = [{"x": "1", "y": "2"}, {"x": "3", "y": "1"}, {"x": "2", "y": "5"}]


def test_index_lists_every_chart(client):
    html = client.get("/").get_data(as_text=True)
    # Every chart is an option in the chart-type dropdown
    for chart in CHARTS.values():
        assert f'<option value="{chart.key}" data-name="{chart.name}">{chart.name}</option>' in html
    # The page is for end users: no plotting-library names in what they see
    assert "<optgroup" not in html
    for chart in CHARTS.values():
        assert chart.library not in html
    assert 'id="resetDialog"' in html
    # The header tag starts on the first chart's full name
    first = next(iter(CHARTS.values()))
    assert f'<span id="chartName" class="tag">{first.name}</span>' in html


@pytest.mark.parametrize("kind", list(CHARTS))
def test_every_chart_renders_svg(client, kind):
    r = client.post("/api/plot", json={"points": POINTS, "kind": kind, "title": "T"})
    assert r.status_code == 200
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
    r = client.post("/api/plot", json={"points": POINTS, "width": 1200, "height": 400})
    w, h = _svg_size(r.json["svg"])
    assert w / h == pytest.approx(3, rel=0.01)


@pytest.mark.parametrize(
    "width, height",
    [(None, None), ("abc", 400), (-5, 400), ("nan", "nan"), (1e9, 1e9)],
)
def test_bad_size_still_renders(client, width, height):
    r = client.post("/api/plot", json={"points": POINTS, "width": width, "height": height})
    assert r.status_code == 200
    w, h = _svg_size(r.json["svg"])
    assert w <= 3000 * 0.72 + 1 and h <= 2000 * 0.72 + 1  # 100 px per inch, 72 pt per inch


def test_blank_rows_are_skipped(client):
    r = client.post("/api/plot", json={"points": POINTS + [{"x": "", "y": ""}]})
    assert r.json["count"] == 3


@pytest.mark.parametrize(
    "points, message",
    [
        ([{"x": "a", "y": "2"}], "isn't a number"),
        ([{"x": "1", "y": ""}], "needs both"),
    ],
)
def test_bad_input_returns_friendly_error(client, points, message):
    r = client.post("/api/plot", json={"points": points})
    assert r.status_code == 400
    assert message in r.json["error"]


@pytest.mark.parametrize("kind", list(CHARTS))
def test_no_points_draws_a_blank_chart(client, kind):
    r = client.post("/api/plot", json={"points": [], "kind": kind})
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
        ("stack", [SERIES_SHAPES, SERIES_LINE, SERIES_MARKERS]),
    ],
)
def test_series_are_tagged_for_animation(client, kind, tags):
    svg = client.post("/api/plot", json={"points": POINTS, "kind": kind}).json["svg"]
    for tag in tags:
        assert f'id="{tag}"' in svg
    # one marker per point, in x order
    markers = svg[svg.index(f'id="{SERIES_MARKERS}"') :]
    xs = [float(x) for x in re.findall(r'<use [^>]*\bx="([\d.]+)"', markers)][: len(POINTS)]
    assert len(xs) == len(POINTS) and xs == sorted(xs)


@pytest.mark.parametrize("kind", list(CHARTS))
def test_series_is_shaded_like_print(client, kind):
    r = client.post("/api/plot", json={"points": POINTS, "kind": kind, "color": "orange"})
    svg = r.json["svg"]
    assert '<radialGradient id="series-ink-e76624"' in svg
    assert 'filter id="series-paper-e76624"' in svg
    if f'id="{SERIES_MARKERS}"' in svg:
        markers = svg[svg.index(f'id="{SERIES_MARKERS}"') :]
        assert "fill: url(#series-ink-e76624)" in markers
        assert "fill: #e76624" not in markers


def test_blank_chart_still_renders_with_shading_defs(client):
    r = client.post("/api/plot", json={"points": []})
    assert r.status_code == 200
    assert r.json["svg"].rstrip().endswith("</svg>")


def test_color_picker_keeps_palette_order(client):
    # The arrows step through data-palette; it must match PALETTE's order (JSON objects
    # get their keys sorted, so it is sent as a list of pairs) and start on the shown color.
    import html
    import json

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
def test_one_shape_per_point_in_x_order(client, kind):
    # The browser slides bars and stems by position, so there is one per point, left to right
    svg = client.post("/api/plot", json={"points": POINTS, "kind": kind}).json["svg"]
    shapes = _shape_paths(svg)
    assert len(shapes) == len(POINTS)
    lefts = [min(_xs_of(d)) for d in shapes]
    assert lefts == sorted(lefts)
    assert 'filter="url(#series-paper-' in svg[svg.index(f'id="{SERIES_SHAPES}') - 20 :]


def test_bars_fit_any_x_spacing(client):
    # Bars are 80% of the closest gap between x values, so they never overlap
    points = [{"x": "0.1", "y": "1"}, {"x": "0.2", "y": "2"}, {"x": "0.4", "y": "3"}]
    svg = client.post("/api/plot", json={"points": points, "kind": "bar"}).json["svg"]
    spans = sorted((min(xs), max(xs)) for xs in map(_xs_of, _shape_paths(svg)))
    assert all(a[1] < b[0] for a, b in pairwise(spans))


def test_stacked_area_starts_with_its_baseline(client):
    # The fill polygon begins with its two baseline corners and then follows the points,
    # so adding a point only appends vertices (the browser morphs it vertex by vertex)
    svg = client.post("/api/plot", json={"points": POINTS, "kind": "stack"}).json["svg"]
    (area,) = _shape_paths(svg)
    n_vertices = len(re.findall(r"[ML] ", area))
    assert n_vertices == len(POINTS) + 2
