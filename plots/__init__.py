"""Chart rendering. Import a module here to make its charts available in the UI."""

import io

import matplotlib

matplotlib.use("Agg")  # headless rendering, no GUI windows

from matplotlib.figure import Figure  # noqa: E402

from . import matplotlib_basic  # noqa: E402,F401  (registers charts)
from .registry import CHARTS  # noqa: E402
from .theme import PALETTE, SURFACE, draw_empty, shade_series, style_axes  # noqa: E402

__all__ = [
    "CHARTS", "DOWNLOADS", "PALETTE", "PlotError",
    "count_rows", "parse_rows", "parse_size", "render_file", "render_svg",
]  # fmt: skip

# The browser sends the chart area's size in CSS pixels. Treating 100 px as one inch keeps
# text the same on-screen size whatever the window size (11 pt font ≈ 15 px).
PX_PER_INCH = 100
DEFAULT_SIZE = (800, 500)
MIN_SIZE, MAX_SIZE = (320, 200), (3000, 2000)


class PlotError(ValueError):
    """Bad user input. The message is shown in the UI."""


def parse_rows(chart, rows, headings=None):
    """Turn the page's table rows into the data chart.draw() takes, skipping blank rows.

    rows: [{column key: text}, ...]. Returns {column key: [values]}, where number columns hold
    floats and text columns strings. Raises PlotError on bad input; its message
    names columns by their headings ({column key: heading}), as the user sees them.
    """
    headings = headings or {}
    heading = lambda col: str(headings.get(col.key, "")).strip() or col.name  # noqa: E731
    data = {col.key: [] for col in chart.columns}
    cell = lambda row, key: str(row.get(key, "")).strip()  # noqa: E731

    for i, row in enumerate(rows, start=1):
        if not any(cell(row, key) for key in data):
            continue
        for col in chart.columns:
            raw = cell(row, col.key)
            if not raw:
                raise PlotError(f"Row {i} needs a value for {heading(col)}.")
            if col.type == "text":
                data[col.key].append(raw[:40])
                continue
            value = _number(raw, i, heading(col))
            if col.nonnegative and value < 0:
                raise PlotError(f"Row {i}: {heading(col)} can\u2019t be below 0.")
            data[col.key].append(value)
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
    return len(next((v for k, v in data.items() if k != "colors"), []))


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


def _figure(kind, data, *, title, x_label, y_label, color, size, margin=None):
    """Draw a chart from parse_rows() data on a new figure. size is (width, height) in CSS px;
    margin, in CSS px, is space kept clear around the edges (default: matplotlib's few px)."""
    figsize = (size[0] / PX_PER_INCH, size[1] / PX_PER_INCH)
    fig = Figure(figsize=figsize, facecolor=SURFACE, layout="constrained")
    if margin is not None:
        fig.get_layout_engine().set(w_pad=margin / PX_PER_INCH, h_pad=margin / PX_PER_INCH)
    ax = fig.add_subplot()
    # Styled first, so a chart can adjust the theme (a bar chart drops its vertical grid lines)
    style_axes(ax, title=title, x_label=x_label, y_label=y_label)
    if count_rows(data):
        CHARTS[kind].draw(ax, data, color)
    else:
        draw_empty(ax)
    return fig


def render_svg(
    kind, data, *, color, title="", x_label="", y_label="", size=DEFAULT_SIZE, margin=None
):
    """Draw a chart from parse_rows() data and return it as SVG text. size is (width, height)
    in CSS px."""
    fig = _figure(
        kind,
        data,
        title=title,
        x_label=x_label,
        y_label=y_label,
        color=color,
        size=size,
        margin=margin,
    )
    buf = io.StringIO()
    fig.savefig(buf, format="svg", facecolor=SURFACE)
    return shade_series(buf.getvalue(), color)


# File formats a chart can be downloaded in: {format: (MIME type, description for the page)}
DOWNLOADS = {
    "png": ("image/png", "Picture for slides, documents and messages"),
    "svg": ("image/svg+xml", "Stays sharp at any size, for the web"),
    "pdf": ("application/pdf", "For printing and reports"),
}
PNG_SCALE = 2  # PNG pixels per CSS px, so the picture stays sharp on high-density screens
# On the page the chart panel's padding frames the chart; a file keeps the same space itself
FILE_MARGIN = 20  # CSS px, = .stage padding in style.css


def render_file(fmt, kind, data, *, color, title="", x_label="", y_label="", size=DEFAULT_SIZE):
    """The chart as a downloadable file in one of DOWNLOADS' formats, as bytes. It is drawn just
    as on screen, at the same shape. The SVG is the page's own, shading included; PNG and PDF are
    drawn without the shading, which only an SVG can carry."""
    labels = {"title": title, "x_label": x_label, "y_label": y_label}
    args = {**labels, "color": color, "size": size, "margin": FILE_MARGIN}
    if fmt == "svg":
        return render_svg(kind, data, **args).encode()
    fig = _figure(kind, data, **args)
    buf = io.BytesIO()
    dpi = PX_PER_INCH * PNG_SCALE if fmt == "png" else PX_PER_INCH
    fig.savefig(buf, format=fmt, dpi=dpi, facecolor=SURFACE)
    return buf.getvalue()
