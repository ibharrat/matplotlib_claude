"""Basic X/Y charts drawn with plain matplotlib."""

from itertools import pairwise

from .registry import register
from .theme import AXIS, SERIES_LINE, SERIES_MARKERS, SERIES_SHAPES


def _sorted(xs, ys):
    """Points sorted by x, as two tuples. Every chart keeps x order so the browser can match
    points between renders by position."""
    return zip(*sorted(zip(xs, ys, strict=True)), strict=True)


@register("line", label="Line", library="matplotlib")
def line(ax, xs, ys, color):
    lx, ly = _sorted(xs, ys)
    (path,) = ax.plot(lx, ly, color=color, linewidth=3.5, solid_capstyle="round", zorder=2)
    # Markers have no ring: theme.shade_series() shades each one like a printed dot
    (markers,) = ax.plot(lx, ly, "o", color=color, markersize=13, markeredgewidth=0, zorder=3)
    path.set_gid(SERIES_LINE)
    markers.set_gid(SERIES_MARKERS)


@register("scatter", label="Scatter", library="matplotlib", name="Scatter plot")
def scatter(ax, xs, ys, color):
    # Sorted by x like the line, so markers keep the same order between renders and when
    # switching chart type (the browser animates them by position in that order).
    sx, sy = _sorted(xs, ys)
    points = ax.scatter(sx, sy, s=169, color=color, linewidths=0, zorder=3)
    points.set_gid(SERIES_MARKERS)


@register("bar", label="Bar", library="matplotlib")
def bar(ax, xs, ys, color):
    bx, by = _sorted(xs, ys)
    # Bars fill 80% of the closest gap between x values, so any x spacing works
    gaps = [b - a for a, b in pairwise(bx) if b > a]
    bars = ax.bar(bx, by, width=0.8 * min(gaps, default=1), color=color, linewidth=0, zorder=2)
    # One group per bar, in x order, so the browser can slide each one (static/app.js)
    for i, rect in enumerate(bars):
        rect.set_gid(f"{SERIES_SHAPES}-{i}")


@register("stem", label="Stem", library="matplotlib", name="Stem plot")
def stem(ax, xs, ys, color):
    sx, sy = _sorted(xs, ys)
    container = ax.stem(sx, sy)
    container.stemlines.set(color=color, linewidth=3, capstyle="round", zorder=2)
    container.markerline.set(color=color, markersize=13, markeredgewidth=0, zorder=3)
    container.baseline.set(color=AXIS, linewidth=1, zorder=1)
    container.stemlines.set_gid(SERIES_SHAPES)
    container.markerline.set_gid(SERIES_MARKERS)


@register("stack", label="Stacked area", library="matplotlib", name="Stacked area chart")
def stack(ax, xs, ys, color):
    # One series stacked on zero. The fill is drawn as one polygon that starts with its two
    # baseline corners and then follows the points, so adding a point only appends vertices
    # and the browser can slide the shape like the line (ax.stackplot's polygon reorders).
    sx, sy = _sorted(xs, ys)
    (area,) = ax.fill([sx[-1], sx[0], *sx], [0, 0, *sy], color=color, alpha=0.35, linewidth=0)
    area.set_gid(SERIES_SHAPES)
    (path,) = ax.plot(sx, sy, color=color, linewidth=3.5, solid_capstyle="round", zorder=2)
    (markers,) = ax.plot(sx, sy, "o", color=color, markersize=13, markeredgewidth=0, zorder=3)
    path.set_gid(SERIES_LINE)
    markers.set_gid(SERIES_MARKERS)
