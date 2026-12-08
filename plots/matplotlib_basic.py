"""Basic X/Y charts drawn with plain matplotlib."""

from .registry import register
from .theme import SURFACE


@register("line", label="Line", library="matplotlib")
def line(ax, xs, ys, color):
    lx, ly = zip(*sorted(zip(xs, ys, strict=True)), strict=True)
    ax.plot(lx, ly, color=color, linewidth=2, solid_capstyle="round", zorder=2)
    ax.plot(
        lx, ly, "o", color=color, markersize=8, markeredgecolor=SURFACE, markeredgewidth=2, zorder=3
    )


@register("scatter", label="Scatter", library="matplotlib")
def scatter(ax, xs, ys, color):
    ax.scatter(xs, ys, s=64, color=color, edgecolors=SURFACE, linewidths=2, zorder=3)
