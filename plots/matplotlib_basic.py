"""Basic charts drawn with plain matplotlib.

Each draw function takes (ax, data, color), where data comes from plots.parse_rows(): a list of
values per column of the chart's data table, keyed as in its `columns`.
"""

from matplotlib.ticker import MaxNLocator

from .registry import XY, Column, Layers, register
from .theme import AXIS, PALETTE, SERIES_LINE, SERIES_MARKERS, SERIES_SHAPES, TEXT_SECONDARY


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
    "bar", label="Bar", library="matplotlib", unit="bar",
    columns=[
        Column("label", "Category", type="text", tag="X", hint="e.g. Apples"),
        Column("value", "Value", tag="Y", hint="e.g. 12"),
    ],
)  # fmt: skip
def bar(ax, data, color):
    # Bars stay in the order the categories were typed, one per row
    labels, values = data["label"], data["value"]
    bars = ax.bar(range(len(values)), values, width=0.7, color=color, linewidth=0, zorder=2)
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


COLORS = list(PALETTE.values())


def layer_colors(first, n):
    """n layer colors: the chosen color, then the ones after it in the palette (no repeats)."""
    start = COLORS.index(first) if first in COLORS else 0
    return [COLORS[(start + i) % len(COLORS)] for i in range(n)]


@register(
    "stack", label="Stacked area", library="matplotlib", name="Stacked area chart", unit="row",
    columns=[Column("x", "X", tag="X", hint="e.g. 2020")],
    layers=Layers(name="Layer", start=2, max=6),
)  # fmt: skip
def stack(ax, data, color):
    _whole_number_ticks(ax, data["x"])
    # Each layer sits on top of the ones before it. The first takes the chosen color.
    order = sorted(range(len(data["x"])), key=lambda i: data["x"][i])
    xs = [data["x"][i] for i in order]
    names = [name for name, _ in data["layers"]]
    values = [[vals[i] for i in order] for _, vals in data["layers"]]
    areas = ax.stackplot(
        xs, values, labels=names, colors=layer_colors(color, len(values)), linewidth=0, zorder=2
    )
    for i, area in enumerate(areas):
        area.set_gid(f"{SERIES_SHAPES}-{i}")
    # Legend to the right of the chart, listed in the order the layers stack (top first)
    handles, labels = ax.get_legend_handles_labels()
    ax.legend(
        handles[::-1], labels[::-1], loc="upper left", bbox_to_anchor=(1.02, 1), frameon=False,
        labelcolor=TEXT_SECONDARY, handlelength=1, handleheight=1, borderaxespad=0,
    )  # fmt: skip
