"""Chart rendering. Import a module here to make its charts available in the UI."""

import io

import matplotlib

matplotlib.use("Agg")  # headless rendering, no GUI windows

from matplotlib.figure import Figure  # noqa: E402

from . import matplotlib_basic  # noqa: E402,F401  (registers charts)
from .registry import CHARTS  # noqa: E402
from .theme import PALETTE, SURFACE, draw_empty, shade_series, style_axes  # noqa: E402

__all__ = ["CHARTS", "PALETTE", "PlotError", "count_rows", "parse_rows", "parse_size", "render_svg"]

# The browser sends the chart area's size in CSS pixels. Treating 100 px as one inch keeps
# text the same on-screen size whatever the window size (11 pt font ≈ 15 px).
PX_PER_INCH = 100
DEFAULT_SIZE = (800, 500)
MIN_SIZE, MAX_SIZE = (320, 200), (3000, 2000)


class PlotError(ValueError):
    """Bad user input. The message is shown in the UI."""


def parse_rows(chart, rows, layer_names=(), headings=None):
    """Turn the page's table rows into the data chart.draw() takes, skipping blank rows.

    rows: [{column key: text}, ...]. layer_names: the headings of the layer columns, for
    charts with layers; their cells are keyed l0, l1, ... and a blank one counts as 0.
    Returns {column key: [values], ..., "layers": [(name, [values]), ...]}, where number
    columns hold floats and text columns strings. Raises PlotError on bad input; its message
    names columns by their headings ({column key: heading}), as the user sees them.
    """
    headings = headings or {}
    heading = lambda col: str(headings.get(col.key, "")).strip() or col.name  # noqa: E731
    data = {col.key: [] for col in chart.columns}
    layer_keys = chart.layers.keys()[: len(layer_names)] if chart.layers else []
    names = [
        str(name).strip()[:40] or f"{chart.layers.name} {k + 1}"
        for k, name in enumerate(layer_names[: len(layer_keys)])
    ]
    layer_values = [[] for _ in layer_keys]
    cell = lambda row, key: str(row.get(key, "")).strip()  # noqa: E731

    for i, row in enumerate(rows, start=1):
        if not any(cell(row, key) for key in [*data, *layer_keys]):
            continue
        for col in chart.columns:
            raw = cell(row, col.key)
            if not raw:
                raise PlotError(f"Row {i} needs a value for {heading(col)}.")
            data[col.key].append(raw[:40] if col.type == "text" else _number(raw, i, heading(col)))
        if layer_keys and not any(cell(row, key) for key in layer_keys):
            raise PlotError(f"Row {i} needs a value in at least one layer.")
        for key, name, values in zip(layer_keys, names, layer_values, strict=True):
            raw = cell(row, key)
            values.append(_number(raw, i, name) if raw else 0.0)

    data["layers"] = list(zip(names, layer_values, strict=True))
    return data


def _number(raw, row, column):
    try:
        value = float(raw)
    except ValueError:
        raise PlotError(f"Row {row}: {column} should be a number, not \u201c{raw}\u201d.") from None
    if value != value or value in (float("inf"), float("-inf")):
        raise PlotError(f"Row {row}: {column} should be an ordinary number.")
    return value


def count_rows(data):
    """How many rows made it into the chart."""
    return len(next(iter(data.values()), []))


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


def render_svg(kind, data, *, color, title="", x_label="", y_label="", size=DEFAULT_SIZE):
    """Draw a chart from parse_rows() data and return it as SVG text. size is (width, height)
    in CSS px."""
    figsize = (size[0] / PX_PER_INCH, size[1] / PX_PER_INCH)
    fig = Figure(figsize=figsize, facecolor=SURFACE, layout="constrained")
    ax = fig.add_subplot()
    # Styled first, so a chart can adjust the theme (a bar chart drops its vertical grid lines)
    style_axes(ax, title=title, x_label=x_label, y_label=y_label)
    if count_rows(data):
        CHARTS[kind].draw(ax, data, color)
    else:
        draw_empty(ax)
    buf = io.StringIO()
    fig.savefig(buf, format="svg", facecolor=SURFACE)
    return shade_series(buf.getvalue(), color)
