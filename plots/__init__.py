"""Chart rendering. Import a module here to make its charts available in the UI."""

import io

import matplotlib

matplotlib.use("Agg")  # headless rendering, no GUI windows

from matplotlib.figure import Figure  # noqa: E402

from . import matplotlib_basic  # noqa: E402,F401  (registers charts)
from .registry import CHARTS  # noqa: E402
from .theme import PALETTE, SURFACE, style_axes  # noqa: E402

__all__ = ["CHARTS", "PALETTE", "PlotError", "parse_points", "render_svg"]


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
    if not xs:
        raise PlotError("Add at least one point to draw a plot.")
    return xs, ys


def render_svg(kind, xs, ys, *, color, title="", x_label="", y_label=""):
    fig = Figure(figsize=(8, 5), facecolor=SURFACE, layout="constrained")
    ax = fig.add_subplot()
    CHARTS[kind].draw(ax, xs, ys, color)
    style_axes(ax, title=title, x_label=x_label, y_label=y_label)
    buf = io.StringIO()
    fig.savefig(buf, format="svg", facecolor=SURFACE)
    return buf.getvalue()
