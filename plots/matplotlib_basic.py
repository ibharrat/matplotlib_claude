"""Basic charts drawn with plain matplotlib.

Each draw function takes (ax, data, color), where data comes from plots.parse_rows(): a list of
values per column of the chart's data table, keyed as in its `columns`.
"""

import numpy as np
from matplotlib.ticker import MaxNLocator

from .registry import XY, Column, register
from .theme import (
    AXIS,
    SERIES_LINE,
    SERIES_MARKERS,
    SERIES_SHAPES,
    SERIES_SLICES,
    SURFACE,
    TEXT_MUTED,
    TEXT_PRIMARY,
)


def _whole_number_ticks(ax, xs):
    """If every x is a whole number (years, counts), don't put ticks between them (2021.5)."""
    if all(float(x).is_integer() for x in xs):
        ax.xaxis.set_major_locator(MaxNLocator(integer=True))


def _sorted(xs, ys):
    """Points sorted by x, as two tuples. Charts with an x axis keep x order so the browser can
    match points between renders by position."""
    return zip(*sorted(zip(xs, ys, strict=True)), strict=True)


@register("line", label="Line", library="matplotlib", columns=XY)
def line(ax, data, color):
    _whole_number_ticks(ax, data["x"])
    lx, ly = _sorted(data["x"], data["y"])
    (path,) = ax.plot(lx, ly, color=color, linewidth=3.5, solid_capstyle="round", zorder=2)
    # Markers have no ring: theme.shade_series() shades each one like a printed dot
    (markers,) = ax.plot(lx, ly, "o", color=color, markersize=13, markeredgewidth=0, zorder=3)
    path.set_gid(SERIES_LINE)
    markers.set_gid(SERIES_MARKERS)


@register("scatter", label="Scatter", library="matplotlib", name="Scatter plot", columns=XY)
def scatter(ax, data, color):
    _whole_number_ticks(ax, data["x"])
    # Sorted by x like the line, so markers keep the same order between renders
    # (the browser animates them by position in that order).
    sx, sy = _sorted(data["x"], data["y"])
    points = ax.scatter(sx, sy, s=169, color=color, linewidths=0, zorder=3)
    points.set_gid(SERIES_MARKERS)


@register(
    "bar", label="Bar", library="matplotlib", unit="bar", color_per_row=True,
    columns=[
        Column("label", "Category", type="text", tag="X", hint="e.g. Apples"),
        Column("value", "Value", tag="Y", hint="e.g. 12"),
    ],
)  # fmt: skip
def bar(ax, data, color):
    # Bars stay in the order the categories were typed, one per row, each in its own color
    labels, values = data["label"], data["value"]
    bars = ax.bar(
        range(len(values)), values, width=0.7, color=data["colors"], linewidth=0, zorder=2
    )
    ax.set_xticks(range(len(labels)), labels)
    ax.grid(False, axis="x")
    ax.axhline(0, color=AXIS, linewidth=1, zorder=1)
    # One group per bar, in row order, so the browser can slide each one (static/app.js)
    for i, rect in enumerate(bars):
        rect.set_gid(f"{SERIES_SHAPES}-{i}")


@register(
    "stem", label="Stem", library="matplotlib", name="Stem plot", unit="stem",
    columns=[
        Column("x", "Position", tag="X", hint="e.g. 1"),
        Column("y", "Value", tag="Y", hint="e.g. 3"),
    ],
)  # fmt: skip
def stem(ax, data, color):
    _whole_number_ticks(ax, data["x"])
    sx, sy = _sorted(data["x"], data["y"])
    container = ax.stem(sx, sy)
    container.stemlines.set(color=color, linewidth=3, capstyle="round", zorder=2)
    container.markerline.set(color=color, markersize=13, markeredgewidth=0, zorder=3)
    container.baseline.set(color=AXIS, linewidth=1, zorder=1)
    container.stemlines.set_gid(SERIES_SHAPES)
    container.markerline.set_gid(SERIES_MARKERS)


@register(
    "pie", label="Pie", library="matplotlib", unit="slice", color_per_row=True, axes=None,
    columns=[
        Column("label", "Category", type="text", hint="e.g. Rent"),
        Column("value", "Amount", hint="e.g. 900", nonnegative=True),
    ],
)  # fmt: skip
def pie(ax, data, color):
    # Slices go clockwise from 12 o'clock in the order typed, each in its own color, labelled
    # with its name and share. There are no axes, so only the title is left of the theme.
    ax.set_axis_off()
    labels, values = data["label"], data["value"]
    total = sum(values)
    if not total:
        ax.text(
            0.5, 0.5, "Enter an amount above 0", transform=ax.transAxes,
            ha="center", va="center", color=TEXT_MUTED, fontsize=13,
        )  # fmt: skip
        return
    wedges, texts = ax.pie(
        values, labels=[f"{name}  {v / total:.0%}" for name, v in zip(labels, values, strict=True)],
        colors=data["colors"], startangle=90, counterclock=False, labeldistance=1.12,
        wedgeprops={"linewidth": 2, "edgecolor": SURFACE}, textprops={"color": TEXT_PRIMARY},
    )  # fmt: skip
    # Keep the axes the full width so the title stays at the left, like every other chart
    ax.set_autoscale_on(True)  # pie() fixes the limits; let the equal aspect widen them
    ax.set_aspect("equal", adjustable="datalim")
    for i, wedge in enumerate(wedges):
        wedge.set_gid(f"{SERIES_SLICES}-{i}")


@register(
    "histogram", label="Histogram", library="matplotlib", name="Histogram", unit="value",
    axes=("Value", "Count"),
    columns=[Column("x", "Value", tag="X", hint="e.g. 7")],
)  # fmt: skip
def histogram(ax, data, color):
    # How many values fall in each range. Whole numbers close together get one bar per number,
    # centered on it; otherwise matplotlib picks the ranges.
    xs = data["x"]
    lo, hi = min(xs), max(xs)
    if all(float(x).is_integer() for x in xs) and hi - lo <= 40:
        bins = np.arange(lo - 0.5, hi + 1.5)
        _whole_number_ticks(ax, xs)
    else:
        bins = "auto"
    _, _, bars = ax.hist(xs, bins=bins, color=color, rwidth=0.92, linewidth=0, zorder=2)
    ax.yaxis.set_major_locator(MaxNLocator(integer=True))
    ax.grid(False, axis="x")
    ax.axhline(0, color=AXIS, linewidth=1, zorder=1)
    for i, rect in enumerate(bars):
        rect.set_gid(f"{SERIES_SHAPES}-{i}")
