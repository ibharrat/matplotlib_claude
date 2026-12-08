"""Registry of chart kinds. Each chart module registers its draw functions here."""

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class ChartKind:
    key: str
    label: str
    library: str
    draw: Callable  # draw(ax, xs, ys, color) -> None


CHARTS: dict[str, ChartKind] = {}


def register(key, *, label, library):
    def decorator(fn):
        if key in CHARTS:
            raise ValueError(f"Chart kind {key!r} registered twice")
        CHARTS[key] = ChartKind(key, label, library, fn)
        return fn

    return decorator
