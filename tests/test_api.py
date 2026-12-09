import re

import pytest

from app import app
from plots import CHARTS


@pytest.fixture
def client():
    return app.test_client()


POINTS = [{"x": "1", "y": "2"}, {"x": "3", "y": "1"}, {"x": "2", "y": "5"}]


def test_index_lists_every_chart(client):
    html = client.get("/").get_data(as_text=True)
    for chart in CHARTS.values():
        assert f'data-kind="{chart.key}"' in html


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
        ([], "at least one point"),
    ],
)
def test_bad_input_returns_friendly_error(client, points, message):
    r = client.post("/api/plot", json={"points": points})
    assert r.status_code == 400
    assert message in r.json["error"]
