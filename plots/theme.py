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

# Vivid series colors stepped for a dark surface, in fixed assignment order. The first six are
# the series order; the rest widen the choice in the color picker. Names are common color names.
PALETTE = {
    "blue": "#338ced",
    "orange": "#e76624",
    "aqua": "#00a888",
    "yellow": "#d28e05",
    "magenta": "#e24d8b",
    "violet": "#9887ef",
    "red": "#e5484d",
    "green": "#46a758",
    "purple": "#b65fd6",
    "coral": "#f47c6e",
    "cyan": "#1cb8d6",
    "indigo": "#5b6cf0",
    "lime": "#8db600",
    "gold": "#e8c22e",
    "pink": "#f27bb5",
    "crimson": "#d0284a",
    "olive": "#a3a332",
    "tan": "#c49a6c",
    "mint": "#5fd3a3",
    "peach": "#f6a77c",
}

matplotlib.rcParams.update(
    {
        "svg.fonttype": "none",  # keep text as text so the page font applies
        # Jost is a web font, loaded by the page, not installed on the server.
        # It is written into the SVG first, so the browser draws text with it; matplotlib
        # falls back to DejaVu Sans only for measuring text while laying out the chart.
        "font.family": ["Jost", "DejaVu Sans", "sans-serif"],
        "font.size": 11,
        # Keep every data vertex in the SVG path. The browser animates the line by matching
        # vertices between renders, and simplification would drop collinear ones.
        "path.simplify": False,
        # Downloaded PDFs embed TrueType fonts, so their text can be selected and edited
        "pdf.fonttype": 42,
    }
)

# Element ids the browser animates (static/app.js). A draw function tags its artists with
# artist.set_gid(...): the connecting line with SERIES_LINE, the point markers with SERIES_MARKERS.
SERIES_LINE = "series-line"
SERIES_MARKERS = "series-markers"
# Filled or stroked shapes (bars, stems, an area): every <path> inside an element whose id starts
# with SERIES_SHAPES is one shape, in x order. Tag a collection SERIES_SHAPES, or separate
# patches f"{SERIES_SHAPES}-{i}".
SERIES_SHAPES = "series-shapes"
# Pie slices: each wedge f"{SERIES_SLICES}-{i}". They don't morph (their outlines are curves);
# the browser sweeps them in around the pie's center.
SERIES_SLICES = "series-slices"
TEXT_MUTED = "#6b6b6b"
# Without this, every render logs "findfont: Font family 'Jost' not found".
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
    """Give the series a printed, cut-out look, like the logo (static/favicon.svg, .brand-dot).

    matplotlib has no gradients or filters, so this edits the finished SVG. Markers are filled
    with a dark, matte radial gradient (a faint highlight up-left, deepening to the rim), and the
    line and markers go through a "paper" filter: a fine grain like printed ink, a shaded lower
    edge, and a tight dark shadow below, as if cut from a magazine page and pasted on. No glow.
    Only the series groups (SERIES_LINE, SERIES_MARKERS, SERIES_SHAPES*, SERIES_SLICES*) change.
    """
    viewbox = re.search(r'viewBox="([\d.\s-]+)"', svg).group(1)
    # The filter region is the whole figure in user units: a box relative to the series would be
    # empty for a flat line (zero height) and too tight around a single marker.
    x, y, w, h = viewbox.split()
    # ids carry the color, so an old and a new chart never share one while both are on the page
    ink, paper = f"series-ink-{color[1:]}", f"series-paper-{color[1:]}"
    defs = f"""<defs>
  <radialGradient id="{ink}" cx="38%" cy="32%" r="70%">
   <stop offset="0" stop-color="{_mix(color, "#ffffff", 0.08)}"/>
   <stop offset="0.45" stop-color="{_mix(color, "#000000", 0.18)}"/>
   <stop offset="1" stop-color="{_mix(color, "#000000", 0.6)}"/>
  </radialGradient>
  <filter id="{paper}" filterUnits="userSpaceOnUse" x="{x}" y="{y}" width="{w}" height="{h}"
   color-interpolation-filters="sRGB">
   <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise"/>
   <feColorMatrix in="noise" type="matrix" result="gray"
    values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 1"/>
   <feComposite in="SourceGraphic" in2="gray" operator="arithmetic" k2="0.85" k3="0.24" k4="-0.1"
    result="grainy"/>
   <feComposite in="grainy" in2="SourceAlpha" operator="in" result="inked"/>
   <feOffset in="SourceAlpha" dy="-1.2" result="raised"/>
   <feComposite in="SourceAlpha" in2="raised" operator="out" result="lowerEdge"/>
   <feFlood flood-color="#000000" flood-opacity="0.35"/>
   <feComposite in2="lowerEdge" operator="in" result="edgeShade"/>
   <feGaussianBlur in="SourceAlpha" stdDeviation="1.4"/>
   <feOffset dy="2.2"/>
   <feComponentTransfer result="shadow"><feFuncA type="linear" slope="0.8"/></feComponentTransfer>
   <feMerge>
    <feMergeNode in="shadow"/><feMergeNode in="inked"/><feMergeNode in="edgeShade"/>
   </feMerge>
  </filter>
 </defs>
"""
    for gid in (SERIES_LINE, SERIES_MARKERS):
        svg = svg.replace(f'<g id="{gid}">', f'<g id="{gid}" filter="url(#{paper})">', 1)
    svg = re.sub(
        rf'<g id="((?:{SERIES_SHAPES}|{SERIES_SLICES})[^"]*)">',
        rf'<g id="\1" filter="url(#{paper})">',
        svg,
    )
    start = svg.find(f'<g id="{SERIES_MARKERS}"')
    if start != -1:
        head, tail = svg[:start], svg[start:]
        svg = head + tail.replace(f"fill: {color}", f"fill: url(#{ink})")
    return svg.replace("</svg>", defs + "</svg>", 1)
