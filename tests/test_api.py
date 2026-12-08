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
