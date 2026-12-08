"""Matplotlib starter: draws a few example charts and saves them to output/."""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

OUT = Path(__file__).parent.parent / "output"
OUT.mkdir(exist_ok=True)

x = np.linspace(0, 2 * np.pi, 200)
rng = np.random.default_rng(42)

fig, axes = plt.subplots(2, 2, figsize=(10, 8), constrained_layout=True)
fig.suptitle("Matplotlib starter")

# Line plot
ax = axes[0, 0]
ax.plot(x, np.sin(x), label="sin(x)")
ax.plot(x, np.cos(x), label="cos(x)")
ax.set_title("Line")
ax.legend()

# Bar chart
ax = axes[0, 1]
labels = ["A", "B", "C", "D"]
ax.bar(labels, [5, 7, 3, 6])
ax.set_title("Bar")

# Scatter
ax = axes[1, 0]
pts = rng.normal(size=(2, 150))
ax.scatter(pts[0], pts[1], alpha=0.6)
ax.set_title("Scatter")

# Histogram
ax = axes[1, 1]
ax.hist(rng.normal(size=1000), bins=30)
ax.set_title("Histogram")

out_file = OUT / "starter.png"
fig.savefig(out_file, dpi=120)
print(f"Saved {out_file}")

plt.show()
