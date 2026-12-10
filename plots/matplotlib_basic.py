"""Basic X/Y charts drawn with plain matplotlib."""

from .registry import register
from .theme import SERIES_LINE, SERIES_MARKERS


@register("line", label="Line", library="matplotlib")
def line(ax, xs, ys, color):
    lx, ly = zip(*sorted(zip(xs, ys, strict=True)), strict=True)
    (path,) = ax.plot(lx, ly, color=color, linewidth=3.5, solid_capstyle="round", zorder=2)
    # Markers have no ring: theme.shade_series() shades each one like a printed dot
    (markers,) = ax.plot(lx, ly, "o", color=color, markersize=13, markeredgewidth=0, zorder=3)
    path.set_gid(SERIES_LINE)
    markers.set_gid(SERIES_MARKERS)


@register("scatter", label="Scatter", library="matplotlib", name="Scatter plot")
def scatter(ax, xs, ys, color):
    # Sorted by x like the line, so markers keep the same order between renders and when
    # switching chart type (the browser animates them by position in that order).
    sx, sy = zip(*sorted(zip(xs, ys, strict=True)), strict=True)
    points = ax.scatter(sx, sy, s=169, color=color, linewidths=0, zorder=3)
    points.set_gid(SERIES_MARKERS)
