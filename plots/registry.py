"""Registry of chart kinds. Each chart module registers its draw functions here.

A chart also declares the data it needs, as table columns. The page builds its data table from
them, so each chart asks for what makes sense for it (a bar chart wants a category and a value,
a stacked area chart an X value and several layers), and the server parses rows to match.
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


@dataclass(frozen=True)
class Layers:
    """Repeating number columns, one per series (keys l0, l1, ...). Blank cells count as 0."""

    name: str = "Layer"  # headings start as "Layer 1", "Layer 2", ...
    axis: str = "Value"  # starting y-axis name: there is no y column to take it from
    start: int = 2
    max: int = 6

    def keys(self):
        return [f"l{i}" for i in range(self.max)]


@dataclass(frozen=True)
class ChartKind:
    key: str
    label: str  # short name ("Line")
    name: str  # full name, for the dropdown and the header tag ("Line chart")
    library: str
    draw: Callable  # draw(ax, data, color) -> None; data from plots.parse_rows()
    columns: tuple[Column, ...]
    layers: Layers | None = None
    unit: str = "point"  # what one row is called in the count ("3 points", "4 bars")

    def axes(self):
        """Starting X and Y axis names: the first two columns' headings."""
        y = self.columns[1].name if len(self.columns) > 1 else self.layers.axis
        return self.columns[0].name, y


CHARTS: dict[str, ChartKind] = {}

XY = (Column("x", "X", tag="X", hint="e.g. 1"), Column("y", "Y", tag="Y", hint="e.g. 4.5"))


def register(key, *, label, library, name=None, columns=XY, layers=None, unit="point"):
    """Register a draw function. name defaults to "<label> chart"."""

    def decorator(fn):
        if key in CHARTS:
            raise ValueError(f"Chart kind {key!r} registered twice")
        CHARTS[key] = ChartKind(
            key, label, name or f"{label} chart", library, fn, tuple(columns), layers, unit
        )
        return fn

    return decorator
