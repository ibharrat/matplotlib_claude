"""Registry of chart kinds. Each chart module registers its draw functions here.

A chart also declares the data it needs, as table columns. The page builds its data table from
them, so each chart asks for what makes sense for it (a bar chart wants a category and a value,
a stacked area chart an X value and several layers), and the server parses rows to match.
"""

from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Column:
    key: str  # key in each row the page sends
    name: str  # starting heading; the user can rename it, and it labels the axis
    type: str = "number"  # "number" or "text"
    tag: str = ""  # small badge in the heading: "X" or "Y" says which axis the column is on
    hint: str = ""  # placeholder in the empty row, e.g. "e.g. Apples"


@dataclass(frozen=True)
class Layers:
    """Repeating number columns, one per series (keys l0, l1, ...). Blank cells count as 0."""

    name: str = "Layer"  # headings start as "Layer 1", "Layer 2", ...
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
    # The y-axis name is the second column's heading; charts with layers have no such column,
    # so they get a separate "Y axis name" field instead.
    y_field: bool = field(default=False)


CHARTS: dict[str, ChartKind] = {}

XY = (Column("x", "X", tag="X"), Column("y", "Y", tag="Y"))


def register(key, *, label, library, name=None, columns=XY, layers=None, unit="point"):
    """Register a draw function. name defaults to "<label> chart"."""

    def decorator(fn):
        if key in CHARTS:
            raise ValueError(f"Chart kind {key!r} registered twice")
        CHARTS[key] = ChartKind(
            key, label, name or f"{label} chart", library, fn, tuple(columns), layers, unit,
            y_field=layers is not None,
        )  # fmt: skip
        return fn

    return decorator
