// ---------- State ----------
// points always ends with one empty "ghost" row, so there's always somewhere to type.
const state = {
  kind: document.querySelector("#chartType").value,
  color: "blue",
  mode: "table",
  points: [], // starts blank: the chart forms as the user types
};

const $ = (sel) => document.querySelector(sel);
const rowsEl = $("#rows");
const chartEl = $("#chart");
const errorEl = $("#error");
const textEl = $("#dataText");

const isBlank = (p) => p.x.trim() === "" && p.y.trim() === "";
const isNumber = (v) => v.trim() !== "" && Number.isFinite(Number(v));
const filledPoints = () => state.points.filter((p) => !isBlank(p));

function ensureGhostRow() {
  // Drop extra trailing blanks, then keep exactly one empty row at the end
  while (state.points.length > 1 && isBlank(state.points.at(-1)) && isBlank(state.points.at(-2))) {
    state.points.pop();
  }
  if (state.points.length === 0 || !isBlank(state.points.at(-1))) {
    state.points.push({ x: "", y: "" });
  }
}

// ---------- Table view ----------
function rowHtml(i) {
  return `
    <span class="idx">${i + 1}</span>
    <input inputmode="decimal" autocomplete="off" data-i="${i}" data-k="x" aria-label="X, row ${i + 1}">
    <input inputmode="decimal" autocomplete="off" data-i="${i}" data-k="y" aria-label="Y, row ${i + 1}">
    <button type="button" class="remove" data-i="${i}" tabindex="-1" aria-label="Remove row ${i + 1}">×</button>`;
}

function renderRows() {
  ensureGhostRow();
  rowsEl.innerHTML = "";
  state.points.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = rowHtml(i);
    row.querySelector('[data-k="x"]').value = p.x;
    row.querySelector('[data-k="y"]').value = p.y;
    rowsEl.appendChild(row);
  });
  refreshRowMarks();
}

// Ghost-row styling, placeholders, invalid cells, and the point count
function refreshRowMarks() {
  const last = state.points.length - 1;
  rowsEl.querySelectorAll(".row").forEach((row, i) => {
    const ghost = i === last && isBlank(state.points[i]);
    row.classList.toggle("ghost", ghost);
    row.querySelectorAll("input").forEach((inp) => {
      inp.placeholder = ghost ? `Add ${inp.dataset.k}` : "";
      inp.classList.toggle("invalid", inp.value.trim() !== "" && !isNumber(inp.value));
    });
  });
  const n = filledPoints().length;
  $("#count").textContent = n ? `${n} point${n === 1 ? "" : "s"}` : "";
}

function cell(i, k) {
  return rowsEl.querySelector(`[data-i="${i}"][data-k="${k}"]`);
}

function focusCell(i, k) {
  const el = cell(i, k);
  if (!el) return;
  el.focus();
  el.select();
  el.scrollIntoView({ block: "nearest" });
}

rowsEl.addEventListener("input", (e) => {
  const { i, k } = e.target.dataset;
  if (i === undefined) return;
  state.points[i][k] = e.target.value;

  // Typing into the ghost row: append a fresh ghost row below it, without a full re-render
  if (Number(i) === state.points.length - 1 && !isBlank(state.points[i])) {
    state.points.push({ x: "", y: "" });
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = rowHtml(state.points.length - 1);
    rowsEl.appendChild(row);
  }
  refreshRowMarks();
  schedule();
});

rowsEl.addEventListener("keydown", (e) => {
  const { i: iStr, k } = e.target.dataset;
  if (iStr === undefined) return;
  const i = Number(iStr);
  const last = state.points.length - 1;

  if (e.key === "Enter") {
    e.preventDefault();
    if (e.shiftKey) return focusCell(Math.max(0, i - 1), k);
    if (k === "x") return focusCell(i, "y");
    return focusCell(Math.min(i + 1, last), "x");
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    return focusCell(Math.min(i + 1, last), k);
  }
  if (e.key === "ArrowUp") {
    e.preventDefault();
    return focusCell(Math.max(0, i - 1), k);
  }
  // Backspace in an empty row removes it and jumps back up
  if (e.key === "Backspace" && isBlank(state.points[i]) && i > 0) {
    e.preventDefault();
    state.points.splice(i, 1);
    renderRows();
    focusCell(i - 1, "y");
    schedule();
  }
});

rowsEl.addEventListener("click", (e) => {
  if (!e.target.classList.contains("remove")) return;
  state.points.splice(Number(e.target.dataset.i), 1);
  renderRows();
  schedule();
});

// Pasting several values (from Excel, Sheets, CSV) fills rows starting at the focused one
rowsEl.addEventListener("paste", (e) => {
  const { i } = e.target.dataset;
  if (i === undefined) return;
  const text = e.clipboardData.getData("text");
  if (!/[\n\t,;]|\S\s+\S/.test(text.trim())) return; // single value: normal paste
  e.preventDefault();
  const { points, labels } = parseText(text);
  if (!points.length) return;
  const start = Number(i);
  state.points.splice(start, points.length, ...points);
  applyLabels(labels);
  renderRows();
  focusCell(Math.min(start + points.length, state.points.length - 1), "x");
  schedule(0);
});

// ---------- Text view ----------
// One point per line. Separators: comma, tab, semicolon, or spaces.
// A single number per line is treated as y, with x counting 1, 2, 3...
// A first line with no numbers (a CSV header) becomes the axis labels.
function parseText(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let labels = null;
  if (lines.length) {
    const first = lines[0].split(/\s*[,;\t]\s*|\s+/).filter(Boolean);
    if (first.length && first.every((v) => !isNumber(v))) {
      labels = first;
      lines.shift();
    }
  }
  const points = lines.map((line, n) => {
    const parts = line.split(/\s*[,;\t]\s*|\s+/).filter(Boolean);
    if (parts.length === 1) return { x: String(n + 1), y: parts[0] };
    return { x: parts[0], y: parts[1] };
  });
  return { points, labels };
}

function applyLabels(labels) {
  if (!labels) return;
  if (labels.length >= 2) {
    $("#xLabel").value = labels[0];
    $("#yLabel").value = labels[1];
  } else {
    $("#yLabel").value = labels[0];
  }
  syncColumnHeads();
}

// The table's column headings mirror the axis names (shown as the axis letter when blank)
function syncColumnHeads() {
  $("#xHead").textContent = $("#xLabel").value.trim() || "x";
  $("#yHead").textContent = $("#yLabel").value.trim() || "y";
}

function pointsToText() {
  return filledPoints().map((p) => `${p.x}, ${p.y}`).join("\n");
}

textEl.addEventListener("input", () => {
  const { points, labels } = parseText(textEl.value);
  state.points = points;
  applyLabels(labels);
  ensureGhostRow();
  refreshRowMarks();
  schedule();
});

// ---------- Mode toggle ----------
const HINTS = {
  table:
    '<span class="hint-item"><kbd>Enter</kbd> next</span>' +
    '<span class="hint-item"><kbd>↑↓</kbd> move</span>' +
    '<span class="hint-item">Paste from Excel</span>',
  text:
    '<span class="hint-item">One per line: <kbd>x, y</kbd></span>' +
    '<span class="hint-item">or just y values</span>',
};

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-toggle button").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on);
  });
  $("#tableView").hidden = mode !== "table";
  $("#textView").hidden = mode !== "text";
  $("#hint").innerHTML = HINTS[mode];
  if (mode === "text") {
    textEl.value = pointsToText();
    textEl.focus();
  } else {
    renderRows();
  }
}

document.querySelectorAll(".mode-toggle button").forEach((b) =>
  b.addEventListener("click", () => setMode(b.dataset.mode))
);

// Empty the data (table and text view); the chart goes back to blank
function clearData() {
  state.points = [];
  textEl.value = "";
  renderRows();
  schedule(0);
}

$("#clearRows").addEventListener("click", () => {
  clearData();
  if (state.mode === "table") focusCell(0, "x");
  else textEl.focus();
});

// ---------- Chart type & color ----------
function selectIn(groupSel, btn) {
  document.querySelectorAll(groupSel).forEach((b) => {
    b.classList.toggle("active", b === btn);
    b.setAttribute("aria-checked", b === btn);
  });
}

// Chart type dropdown. Switching type clears the data, so if there is any, confirm first:
// the dropdown snaps back to the current type until the user agrees in the dialog.
const typeSelect = $("#chartType");
const resetDialog = $("#resetDialog");
let pendingKind = null;

const chartNameOf = (kind) => typeSelect.querySelector(`option[value="${kind}"]`).dataset.name;

function applyKind(kind) {
  state.kind = kind;
  typeSelect.value = kind;
  $("#chartName").textContent = chartNameOf(kind);
}

typeSelect.addEventListener("change", () => {
  const next = typeSelect.value;
  if (!filledPoints().length) {
    applyKind(next);
    schedule(0);
    return;
  }
  typeSelect.value = state.kind;
  pendingKind = next;
  $("#resetTo").textContent = chartNameOf(next).toLowerCase();
  resetDialog.showModal(); // focus starts on "Keep current chart"; Esc also cancels
});

resetDialog.addEventListener("close", () => {
  if (resetDialog.returnValue === "confirm") {
    applyKind(pendingKind);
    clearData();
  }
  pendingKind = null;
  resetDialog.returnValue = "";
  typeSelect.focus();
});

// Color picker: shows one color (the first in PALETTE to start); the arrows (or Left/Right keys) step through the palette, wrapping.
const picker = $(".color-picker");
const palette = JSON.parse(picker.dataset.palette); // [[name, hex], ...] in PALETTE order
let colorIndex = 0;

function stepColor(step) {
  colorIndex = (colorIndex + step + palette.length) % palette.length;
  const [name, hex] = palette[colorIndex];
  state.color = name;
  $("#colorChip").style.setProperty("--c", hex);
  $("#colorName").textContent = name.charAt(0).toUpperCase() + name.slice(1);
  $("#colorPos").textContent = `${colorIndex + 1} / ${palette.length}`;
  document.documentElement.style.setProperty("--accent", hex);
  schedule(0);
}

picker.querySelectorAll(".color-step").forEach((btn) =>
  btn.addEventListener("click", () => stepColor(Number(btn.dataset.step)))
);
picker.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step) {
    e.preventDefault();
    stepColor(step);
  }
});

["#title", "#xLabel", "#yLabel"].forEach((id) =>
  $(id).addEventListener("input", () => {
    syncColumnHeads();
    schedule();
  })
);

// Enter walks down the setup fields: title -> X axis name -> Y axis name -> first data cell
const NEXT_ON_ENTER = { "#title": () => $("#xLabel"), "#xLabel": () => $("#yLabel") };
["#title", "#xLabel", "#yLabel"].forEach((id) =>
  $(id).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = NEXT_ON_ENTER[id]?.();
    if (next) {
      next.focus();
      next.select();
    } else {
      focusCell(0, "x");
    }
  })
);

// ---------- Animation ----------
// matplotlib draws every frame's chart; JS only moves what it drew between two renders.
// plots/theme.py tags the series: #series-line is one <path> through the points (sorted by x),
// #series-markers holds one <use x y> per point, and each <path> under an id starting
// "series-shapes" is a bar, stem or area. The first points draw on like a pen stroke (shapes grow
// up from their baseline); after that everything morphs vertex by vertex, and new points, bars
// or stems grow out of the last old one.
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const DRAW_MS = 900;
const MORPH_MS = 550;
let morphFrame = null;

const easeOutCubic = (t) => 1 - (1 - t) ** 3;

// The vertices of a matplotlib path ("M x y L x y ... [z]"), as [x, y] pairs
function vertices(path) {
  const nums = (path?.getAttribute("d").match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return pts;
}

const shapePaths = (svg) => [...svg.querySelectorAll('[id^="series-shapes"] path')];
const isEmpty = (geo) => !geo || (!geo.line.length && !geo.marks.length && !geo.shapes.length);

function readGeometry(svg) {
  if (!svg) return null;
  const line = vertices(svg.querySelector("#series-line path"));
  const marks = [...svg.querySelectorAll("#series-markers use")].map((u) => [
    Number(u.getAttribute("x")),
    Number(u.getAttribute("y")),
  ]);
  const shapes = shapePaths(svg).map(vertices);
  return { viewBox: svg.getAttribute("viewBox"), line, marks, shapes };
}

function showChart(svgText) {
  const before = readGeometry(chartEl.querySelector("svg")); // mid-morph positions, if any
  cancelAnimationFrame(morphFrame);
  chartEl.innerHTML = svgText;
  const svg = chartEl.querySelector("svg");
  if (reduceMotion.matches || !svg) return;
  const after = readGeometry(svg);
  if (isEmpty(after)) return; // blank chart
  if (isEmpty(before)) return drawOn(svg, after);
  if (before.viewBox !== after.viewBox) return; // chart area resized: just swap
  morph(svg, before, after);
}

// A marker pops in with a little overshoot
function pop(el, delay) {
  el.animate(
    [
      { transform: "scale(0)", opacity: 0 },
      { transform: "scale(1.3)", opacity: 1, offset: 0.6 },
      { transform: "scale(1)", opacity: 1 },
    ],
    { duration: 420, delay, easing: "ease-out", fill: "backwards" }
  );
}

// From blank: the line draws itself left to right and each marker pops as the pen reaches it
function drawOn(svg, geo) {
  const path = svg.querySelector("#series-line path");
  const marks = [...svg.querySelectorAll("#series-markers use")];
  if (path && geo.line.length > 1) {
    const len = path.getTotalLength();
    path.animate(
      [
        { strokeDasharray: `${len} ${len}`, strokeDashoffset: len },
        { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0 },
      ],
      { duration: DRAW_MS, easing: "linear" }
    );
    // Delay each marker by how far along the line it sits
    let run = 0;
    const along = geo.line.map((p, i) => (i ? (run += Math.hypot(p[0] - geo.line[i - 1][0], p[1] - geo.line[i - 1][1])) : 0));
    marks.forEach((m, i) => pop(m, ((along[i] ?? run) / (run || 1)) * DRAW_MS - 120));
  } else {
    marks.forEach((m, i) => pop(m, Math.min(i * 40, 600)));
  }
  // Each shape grows out of its baseline (its first vertex), one after another left to right
  const shapes = shapePaths(svg);
  shapes.forEach((el, i) => {
    el.style.transformBox = "view-box";
    el.style.transformOrigin = `0 ${geo.shapes[i][0]?.[1] ?? 0}px`;
    el.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
      duration: shapes.length > 1 ? 520 : DRAW_MS,
      delay: shapes.length > 1 ? (i / shapes.length) * DRAW_MS * 0.6 : 0,
      easing: "cubic-bezier(.2, .9, .3, 1.15)", // slight overshoot, like the markers' pop
      fill: "backwards",
    });
  });
}

// "M x y L x y ..." through pts, closed if the original path was
const toPath = (pts, closed) => pts.map((p, i) => `${i ? "L" : "M"} ${p.join(" ")}`).join(" ") + (closed ? " z" : "");

// Data changed: slide every vertex and marker from where it was to where it now is
function morph(svg, before, after) {
  const path = svg.querySelector("#series-line path");
  const marks = [...svg.querySelectorAll("#series-markers use")];
  const oldLine = before.line.length ? before.line : before.marks;
  const oldMarks = before.marks.length ? before.marks : before.line;
  const from = (old, now) => now.map((p, i) => old[i] ?? old.at(-1) ?? p); // new ones start at the old end
  const lineFrom = from(oldLine, after.line);
  const markFrom = from(oldMarks, after.marks);
  // Shapes match by position too; a new bar or stem slides out of the last old one
  const shapes = shapePaths(svg);
  const closed = shapes.map((el) => /z\s*$/i.test(el.getAttribute("d")));
  const shapeFrom = after.shapes.map((pts, i) => from(before.shapes[i] ?? before.shapes.at(-1) ?? [], pts));
  marks.forEach((m, i) => {
    if (i >= oldMarks.length) pop(m, MORPH_MS * 0.35);
  });

  const t0 = performance.now();
  const lerp = (a, b, e) => [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
  const frame = (now) => {
    const t = Math.min(1, (now - t0) / MORPH_MS);
    const e = easeOutCubic(t);
    if (path && after.line.length) {
      path.setAttribute("d", toPath(after.line.map((p, i) => lerp(lineFrom[i], p, e))));
    }
    shapes.forEach((el, s) => {
      el.setAttribute("d", toPath(after.shapes[s].map((p, i) => lerp(shapeFrom[s][i], p, e)), closed[s]));
    });
    marks.forEach((m, i) => {
      const [x, y] = lerp(markFrom[i], after.marks[i], e);
      m.setAttribute("x", x);
      m.setAttribute("y", y);
    });
    if (t < 1) morphFrame = requestAnimationFrame(frame);
  };
  frame(t0);
}

// ---------- Rendering ----------
// Debounced, latest-request-wins
let timer = null;
let requestId = 0;
function schedule(delay = 300) {
  clearTimeout(timer);
  timer = setTimeout(draw, delay);
}

// The chart is drawn at the exact shape of the space it has.
// Wide screens: the CSS gives .chart a fixed box, so measure it.
// Narrow screens: the chart's height follows its content, so use 8:5 from the width.
const fitsWindow = matchMedia("(min-width: 901px)");
let drawnSize = null; // size of the last chart requested, to skip redundant redraws

function chartSize() {
  const width = chartEl.clientWidth;
  const height = fitsWindow.matches ? chartEl.clientHeight : Math.round((width * 5) / 8);
  return { width, height };
}

new ResizeObserver(() => {
  const { width, height } = chartSize();
  if (!drawnSize || Math.abs(width - drawnSize.width) > 2 || Math.abs(height - drawnSize.height) > 2) {
    schedule(150);
  }
}).observe(chartEl);

// A row is sent once both cells have something in them, so half-typed rows don't flash an error
const completePoints = () => state.points.filter((p) => p.x.trim() !== "" && p.y.trim() !== "");

async function draw() {
  const id = ++requestId;
  drawnSize = chartSize();
  // Dim the chart only if the server is slow, so quick redraws don't flicker
  const dim = setTimeout(() => chartEl.classList.add("loading"), 250);
  try {
    const res = await fetch("/api/plot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        points: completePoints(),
        kind: state.kind,
        color: state.color,
        title: $("#title").value,
        xLabel: $("#xLabel").value,
        yLabel: $("#yLabel").value,
        ...drawnSize,
      }),
    });
    const data = await res.json();
    if (id !== requestId) return;
    if (!res.ok) {
      errorEl.textContent = data.error || "Something went wrong.";
      errorEl.hidden = false;
      return;
    }
    errorEl.hidden = true;
    showChart(data.svg);
  } catch {
    if (id !== requestId) return;
    errorEl.textContent = "Couldn't reach the server. Is app.py running?";
    errorEl.hidden = false;
  } finally {
    clearTimeout(dim);
    if (id === requestId) chartEl.classList.remove("loading");
  }
}

syncColumnHeads();
applyKind(state.kind);
setMode("table");
draw();
