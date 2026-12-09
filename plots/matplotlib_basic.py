"""Basic X/Y charts drawn with plain matplotlib."""

from .registry import register
from .theme import SERIES_LINE, SERIES_MARKERS, SURFACE


@register("line", label="Line", library="matplotlib")
def line(ax, xs, ys, color):
    lx, ly = zip(*sorted(zip(xs, ys, strict=True)), strict=True)
    (path,) = ax.plot(lx, ly, color=color, linewidth=2, solid_capstyle="round", zorder=2)
    (markers,) = ax.plot(
        lx, ly, "o", color=color, markersize=8, markeredgecolor=SURFACE, markeredgewidth=2, zorder=3
    )
    path.set_gid(SERIES_LINE)
    markers.set_gid(SERIES_MARKERS)


@register("scatter", label="Scatter", library="matplotlib", name="Scatter plot")
def scatter(ax, xs, ys, color):
    # Sorted by x like the line, so markers keep the same order between renders and when
    # switching chart type (the browser animates them by position in that order).
    sx, sy = zip(*sorted(zip(xs, ys, strict=True)), strict=True)
    points = ax.scatter(sx, sy, s=64, color=color, edgecolors=SURFACE, linewidths=2, zorder=3)
    points.set_gid(SERIES_MARKERS)
