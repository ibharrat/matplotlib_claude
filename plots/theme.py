"""Shared dark theme for every chart. Keep in step with static/style.css."""

import logging
import re

import matplotlib
from matplotlib.colors import to_hex, to_rgb

SURFACE = "#141414"  # must equal --surface in style.css
TEXT_PRIMARY = "#efefef"
TEXT_SECONDARY = "#9c9c9c"
GRID = "#262626"
AXIS = "#3a3a3a"

# Vivid series colors stepped for a dark surface, in fixed assignment order
PALETTE = {
    "blue": "#338ced",
    "orange": "#e76624",
    "aqua": "#00a888",
    "yellow": "#d28e05",
    "magenta": "#e24d8b",
    "violet": "#9887ef",
}

matplotlib.rcParams.update(
    {
        "svg.fonttype": "none",  # keep text as text so the page font applies
        # Roboto Slab is a web font, loaded by the page, not installed on the server.
        # It is written into the SVG first, so the browser draws text with it; matplotlib
        # falls back to DejaVu Serif only for measuring text while laying out the chart.
        "font.family": ["Roboto Slab", "DejaVu Serif", "serif"],
        "font.size": 11,
        # Keep every data vertex in the SVG path. The browser animates the line by matching
        # vertices between renders, and simplification would drop collinear ones.
        "path.simplify": False,
    }
)

# Element ids the browser animates (static/app.js). A draw function tags its artists with
# artist.set_gid(...): the connecting line with SERIES_LINE, the point markers with SERIES_MARKERS.
SERIES_LINE = "series-line"
SERIES_MARKERS = "series-markers"
TEXT_MUTED = "#6b6b6b"
# Without this, every render logs "findfont: Font family 'Roboto Slab' not found".
logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)


def draw_empty(ax):
    """Blank starting chart: empty axes with a quiet prompt in the middle."""
    ax.text(
        0.5, 0.5, "Enter a point to start", transform=ax.transAxes,
        ha="center", va="center", color=TEXT_MUTED, fontsize=13,
    )  # fmt: skip


def style_axes(ax, *, title="", x_label="", y_label=""):
    """Recessive axes and grid so the data carries the color."""
    ax.set_facecolor(SURFACE)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(AXIS)
    ax.tick_params(colors=TEXT_SECONDARY, length=0, pad=8)
    ax.grid(True, color=GRID, linewidth=1)
    ax.set_axisbelow(True)
    if title:
        ax.set_title(title, color=TEXT_PRIMARY, fontsize=19, loc="left", pad=16, fontweight="bold")
    if x_label:
        ax.set_xlabel(x_label, color=TEXT_SECONDARY, labelpad=10)
    if y_label:
        ax.set_ylabel(y_label, color=TEXT_SECONDARY, labelpad=10)


def _mix(color, other, share):
    """color with `share` (0-1) of other mixed in, like CSS color-mix()."""
    a, b = to_rgb(color), to_rgb(other)
    return to_hex([x + (y - x) * share for x, y in zip(a, b, strict=True)])


def shade_series(svg, color):
    """Give the series the logo's look (static/favicon.svg, .brand-dot in style.css).

    matplotlib has no radial gradients, so this edits the finished SVG: each marker is filled
    with the orb gradient (lit from up-left, darker at the rim) and the line and markers get a
    soft glow in the series color. Only the series groups (SERIES_LINE, SERIES_MARKERS) change.
    """
    viewbox = re.search(r'viewBox="([\d.\s-]+)"', svg).group(1)
    # The glow region is the whole figure in user units: a box relative to the series would be
    # empty for a flat line (zero height) and too tight around a single marker.
    x, y, w, h = viewbox.split()
    # ids carry the color, so an old and a new chart never share one while both are on the page
    orb, glow = f"series-orb-{color[1:]}", f"series-glow-{color[1:]}"
    defs = f"""<defs>
  <radialGradient id="{orb}" cx="40%" cy="38%" r="65%">
   <stop offset="0" stop-color="{_mix(color, "#ffffff", 0.4)}"/>
   <stop offset="0.55" stop-color="{color}"/>
   <stop offset="1" stop-color="{_mix(color, "#000000", 0.2)}"/>
  </radialGradient>
  <filter id="{glow}" filterUnits="userSpaceOnUse" x="{x}" y="{y}" width="{w}" height="{h}">
   <feGaussianBlur in="SourceAlpha" stdDeviation="2.5" result="blur"/>
   <feFlood flood-color="{color}" flood-opacity="0.6"/>
   <feComposite in2="blur" operator="in" result="glow"/>
   <feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
 </defs>
"""
    for gid in (SERIES_LINE, SERIES_MARKERS):
        svg = svg.replace(f'<g id="{gid}">', f'<g id="{gid}" filter="url(#{glow})">', 1)
    start = svg.find(f'<g id="{SERIES_MARKERS}"')
    if start != -1:
        head, tail = svg[:start], svg[start:]
        svg = head + tail.replace(f"fill: {color}", f"fill: url(#{orb})")
    return svg.replace("</svg>", defs + "</svg>", 1)
