"""Chart rendering. Import a module here to make its charts available in the UI."""

import io

import matplotlib

matplotlib.use("Agg")  # headless rendering, no GUI windows

from matplotlib.figure import Figure  # noqa: E402

from . import matplotlib_basic  # noqa: E402,F401  (registers charts)
from .registry import CHARTS  # noqa: E402
from .theme import PALETTE, SURFACE, draw_empty, shade_series, style_axes  # noqa: E402

__all__ = ["CHARTS", "PALETTE", "PlotError", "parse_points", "parse_size", "render_svg"]

# The browser sends the chart area's size in CSS pixels. Treating 100 px as one inch keeps
# text the same on-screen size whatever the window size (11 pt font ≈ 15 px).
PX_PER_INCH = 100
DEFAULT_SIZE = (800, 500)
MIN_SIZE, MAX_SIZE = (320, 200), (3000, 2000)


class PlotError(ValueError):
    """Bad user input. The message is shown in the UI."""


def parse_points(rows):
    """Turn [{x, y}, ...] from the UI into two float lists, skipping blank rows."""
    xs, ys = [], []
    for i, row in enumerate(rows, start=1):
        x_raw = str(row.get("x", "")).strip()
        y_raw = str(row.get("y", "")).strip()
        if not x_raw and not y_raw:
            continue
        if not x_raw or not y_raw:
            raise PlotError(f"Row {i} needs both an X and a Y value.")
        try:
            xs.append(float(x_raw))
            ys.append(float(y_raw))
        except ValueError:
            raise PlotError(f"Row {i} has a value that isn't a number.") from None
    return xs, ys  # may be empty: the chart then starts blank


def parse_size(width, height):
    """Chart size in px from the UI, clamped to a sane range. Bad values fall back to default."""
    try:
        w, h = float(width), float(height)
    except (TypeError, ValueError):
        return DEFAULT_SIZE
    if not (w > 0 and h > 0):  # also rejects NaN
        return DEFAULT_SIZE
    w = min(max(w, MIN_SIZE[0]), MAX_SIZE[0])
    h = min(max(h, MIN_SIZE[1]), MAX_SIZE[1])
    return w, h


def render_svg(kind, xs, ys, *, color, title="", x_label="", y_label="", size=DEFAULT_SIZE):
    """Draw a chart and return it as SVG text. size is (width, height) in CSS px."""
    figsize = (size[0] / PX_PER_INCH, size[1] / PX_PER_INCH)
    fig = Figure(figsize=figsize, facecolor=SURFACE, layout="constrained")
    ax = fig.add_subplot()
    if xs:
        CHARTS[kind].draw(ax, xs, ys, color)
    else:
        draw_empty(ax)
    style_axes(ax, title=title, x_label=x_label, y_label=y_label)
    buf = io.StringIO()
    fig.savefig(buf, format="svg", facecolor=SURFACE)
    return shade_series(buf.getvalue(), color)
