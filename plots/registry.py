"""Registry of chart kinds. Each chart module registers its draw functions here.

A chart also declares the data it needs, as table columns. The page builds its data table from
them, so each chart asks for what makes sense for it (a line chart wants X and Y, a bar chart a
category and a value), and the server parses rows to match. Keep it simple: one row per point or
bar, with a fixed set of columns a non-expert can fill in without explanation.
"""

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Column:
    key: str  # key in each row the page sends
    name: str  # heading, and the starting axis name for the first two columns
    type: str = "number"  # "number" or "text"
    tag: str = ""  # small badge in the heading: "X" or "Y" says which axis the column is on
    hint: str = "e.g. 12"  # example in the empty row, where the next value goes
    nonnegative: bool = False  # numbers only: refuse values below 0 (a pie slice's amount)


@dataclass(frozen=True)
class ChartKind:
    key: str
    label: str  # short name ("Line")
    name: str  # full name, for the dropdown and the header tag ("Line chart")
    library: str
    draw: Callable  # draw(ax, data, color) -> None; data from plots.parse_rows()
    columns: tuple[Column, ...]
    unit: str = "point"  # what one row is called in the count ("3 points", "4 bars")
    # Each row gets its own color (bars, slices): the chosen color first, then palette order,
    # and the user can change any row's color. data["colors"] holds one hex per row.
    color_per_row: bool = False
    # Starting X and Y axis names, if not the first two columns' headings. None: the chart has
    # no axes (a pie), and the page hides the axis-name fields.
    start_axes: tuple[str, str] | None = ()

    def axes(self):
        """Starting X and Y axis names: the first two columns' headings, unless given."""
        if self.start_axes:
            return self.start_axes
        return self.columns[0].name, self.columns[1].name if len(self.columns) > 1 else ""


CHARTS: dict[str, ChartKind] = {}

XY = (Column("x", "X", tag="X", hint="e.g. 1"), Column("y", "Y", tag="Y", hint="e.g. 4.5"))


def register(
    key, *, label, library, name=None, columns=XY, unit="point", color_per_row=False, axes=()
):
    """Register a draw function. name defaults to "<label> chart". axes: starting X and Y axis
    names (default: the first two column headings), or None for a chart without axes."""

    def decorator(fn):
        if key in CHARTS:
            raise ValueError(f"Chart kind {key!r} registered twice")
        CHARTS[key] = ChartKind(
            key,
            label,
            name or f"{label} chart",
            library,
            fn,
            tuple(columns),
            unit,
            color_per_row,
            axes,
        )
        return fn

    return decorator
