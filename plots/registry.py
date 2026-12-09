"""Registry of chart kinds. Each chart module registers its draw functions here."""

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class ChartKind:
    key: str
    label: str  # short, for the plot-type button ("Line")
    name: str  # full name, for the header tag ("Line chart")
    library: str
    draw: Callable  # draw(ax, xs, ys, color) -> None


CHARTS: dict[str, ChartKind] = {}


def register(key, *, label, library, name=None):
    """Register a draw function. name defaults to "<label> chart"."""

    def decorator(fn):
        if key in CHARTS:
            raise ValueError(f"Chart kind {key!r} registered twice")
        CHARTS[key] = ChartKind(key, label, name or f"{label} chart", library, fn)
        return fn

    return decorator
