// ---------- State ----------
// Each chart type declares the data it needs as table columns (plots/registry.py, sent in
// #chartSpecs): a bar chart asks for a category and a value, a stacked area chart for an X value
// and one column per layer. The table, the text view and the request follow those columns; the
// rest of the controls (title, axis names, color) are the same for every chart.
// rows always ends with one empty "ghost" row, so there's always somewhere to type.
const SPECS = Object.fromEntries(JSON.parse(document.querySelector("#chartSpecs").textContent).map((s) => [s.key, s]));

const state = {
  kind: document.querySelector("#chartType").value,
  color: "blue",
  mode: "table",
  rows: [], // [{column key: text}], starts blank: the chart forms as the user types
  layers: [], // layer names, for charts with layers; their cells are keyed l0, l1, ...
};

const $ = (sel) => document.querySelector(sel);
const rowsEl = $("#rows");
const headEl = $("#gridHead");
const chartEl = $("#chart");
const errorEl = $("#error");
const textEl = $("#dataText");

const spec = () => SPECS[state.kind];
const isNumber = (v) => v.trim() !== "" && Number.isFinite(Number(v));
const filled = (v) => (v ?? "").trim() !== "";

// Layer n takes the color n steps after the chosen one in the palette (plots layer_colors())
const PALETTE_HEX = JSON.parse($(".color-picker").dataset.palette).map(([, hex]) => hex);
const layerColor = (n) => PALETTE_HEX[(colorIndex + n) % PALETTE_HEX.length];
let colorIndex = 0; // the chosen color's place in the palette

// Every column of the table, in order: the chart's own, then one per layer
function columns() {
  const s = spec();
  const fixed = s.columns.map((c) => ({ ...c }));
  const layers = state.layers.map((name, i) => ({
    key: `l${i}`, name: `${s.layers.name} ${i + 1}`, type: "number", layer: i, hint: "e.g. 12",
  }));
  return [...fixed, ...layers];
}
// The first two columns are headed by the axis names; a layer by its own name
const AXIS_FIELDS = ["#xLabel", "#yLabel"];
function headingOf(col) {
  if (col.layer !== undefined) return state.layers[col.layer] || col.name;
  const field = AXIS_FIELDS[spec().columns.findIndex((c) => c.key === col.key)];
  return (field && $(field).value.trim()) || col.name;
}

const isBlank = (row) => columns().every((c) => !filled(row[c.key]));
const filledRows = () => state.rows.filter((r) => !isBlank(r));
// A row is sent once every column it needs has something in it (for layers, any one of them),
// so half-typed rows don't flash an error
function isComplete(row) {
  const cols = columns();
  const fixed = cols.filter((c) => c.layer === undefined);
  const layers = cols.filter((c) => c.layer !== undefined);
  return fixed.every((c) => filled(row[c.key])) && (!layers.length || layers.some((c) => filled(row[c.key])));
}

// Fresh table for the current chart type: its starting axis names and layers, no rows
function resetTable() {
  const s = spec();
  $("#xLabel").value = s.axes[0];
  $("#yLabel").value = s.axes[1];
  state.layers = s.layers ? Array.from({ length: s.layers.start }, (_, i) => `${s.layers.name} ${i + 1}`) : [];
  state.rows = [];
  textEl.value = "";
}

function ensureGhostRow() {
  // Drop extra trailing blanks, then keep exactly one empty row at the end
  while (state.rows.length > 1 && isBlank(state.rows.at(-1)) && isBlank(state.rows.at(-2))) state.rows.pop();
  if (state.rows.length === 0 || !isBlank(state.rows.at(-1))) state.rows.push({});
}

// ---------- Table view ----------
const esc = (v) => String(v).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

// The table's grid: row number, one track per column, and the remove / add-layer column
function layoutGrid() {
  const n = columns().length;
  const tracks = `40px repeat(${n}, minmax(96px, 1fr)) 34px`;
  $("#tableView").style.setProperty("--tracks", tracks);
  $("#tableView").style.setProperty("--min-width", `${74 + n * 96}px`);
}

// X / Y headings show the axis names (edited in the fields above); layer names are edited here
function renderHead() {
  const s = spec();
  const cols = columns();
  headEl.innerHTML =
    '<span class="idx">#</span>' +
    cols
      .map((c) => {
        const badge =
          c.layer !== undefined
            ? `<span class="layer-chip" style="--c: ${layerColor(c.layer)}"></span>`
            : c.tag
              ? `<span class="axis-tag">${c.tag}</span>`
              : "";
        const remove =
          c.layer !== undefined && state.layers.length > 1
            ? `<button type="button" class="remove-layer" data-layer="${c.layer}" aria-label="Remove ${esc(headingOf(c))}">×</button>`
            : "";
        const name =
          c.layer !== undefined
            ? `<input class="layer-name" data-col="${c.key}" value="${esc(state.layers[c.layer])}" placeholder="${esc(c.name)}"
                autocomplete="off" spellcheck="false" aria-label="Name of ${esc(c.name)}" title="Rename this layer">`
            : `<span class="col-name" data-col="${c.key}">${esc(headingOf(c))}</span>`;
        return `<span class="col-head">${badge}${name}${remove}</span>`;
      })
      .join("") +
    (s.layers && state.layers.length < s.layers.max
      ? `<button type="button" class="add-layer" title="Add a layer" aria-label="Add a layer">+</button>`
      : "<span></span>");
}

function rowHtml(i) {
  const cols = columns();
  return (
    `<span class="idx">${i + 1}</span>` +
    cols
      .map(
        (c) => `<input ${c.type === "number" ? 'inputmode="decimal"' : ""} autocomplete="off" data-i="${i}" data-k="${c.key}"
          aria-label="${esc(headingOf(c))}, row ${i + 1}">`
      )
      .join("") +
    `<button type="button" class="remove" data-i="${i}" tabindex="-1" aria-label="Remove row ${i + 1}">×</button>`
  );
}

function addRowEl(i) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = rowHtml(i);
  row.querySelectorAll("input").forEach((inp) => (inp.value = state.rows[i][inp.dataset.k] ?? ""));
  rowsEl.appendChild(row);
}

function renderTable() {
  ensureGhostRow();
  layoutGrid();
  renderHead();
  rowsEl.innerHTML = "";
  state.rows.forEach((_, i) => addRowEl(i));
  refreshRowMarks();
}

// Ghost-row styling, placeholders, invalid cells, and the row count
function refreshRowMarks() {
  const last = state.rows.length - 1;
  const cols = Object.fromEntries(columns().map((c) => [c.key, c]));
  rowsEl.querySelectorAll(".row").forEach((row, i) => {
    const ghost = i === last && isBlank(state.rows[i]);
    row.classList.toggle("ghost", ghost);
    row.querySelector(".idx").textContent = ghost ? "+" : i + 1; // the next row to fill
    row.querySelectorAll("input").forEach((inp) => {
      const col = cols[inp.dataset.k];
      inp.placeholder = ghost ? col.hint : "";
      inp.classList.toggle("invalid", col.type === "number" && filled(inp.value) && !isNumber(inp.value));
    });
  });
  const n = filledRows().length;
  const unit = spec().unit;
  $("#count").textContent = n ? `${n} ${unit}${n === 1 ? "" : "s"}` : "";
}

function cell(i, k) {
  return rowsEl.querySelector(`[data-i="${i}"][data-k="${k}"]`);
}

function focusCell(i, k) {
  const el = cell(i, k ?? columns()[0].key);
  if (!el) return;
  el.focus();
  el.select();
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}

rowsEl.addEventListener("input", (e) => {
  const { i, k } = e.target.dataset;
  if (i === undefined) return;
  state.rows[i][k] = e.target.value;

  // Typing into the ghost row: append a fresh ghost row below it, without a full re-render
  if (Number(i) === state.rows.length - 1 && !isBlank(state.rows[i])) {
    state.rows.push({});
    addRowEl(state.rows.length - 1);
  }
  refreshRowMarks();
  schedule();
});

rowsEl.addEventListener("keydown", (e) => {
  const { i: iStr, k } = e.target.dataset;
  if (iStr === undefined) return;
  const i = Number(iStr);
  const last = state.rows.length - 1;
  const keys = columns().map((c) => c.key);
  const col = keys.indexOf(k);

  // Enter moves across the row, then to the start of the next one (Shift+Enter goes up)
  if (e.key === "Enter") {
    e.preventDefault();
    if (e.shiftKey) return focusCell(Math.max(0, i - 1), k);
    if (col < keys.length - 1) return focusCell(i, keys[col + 1]);
    return focusCell(Math.min(i + 1, last), keys[0]);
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
  if (e.key === "Backspace" && isBlank(state.rows[i]) && i > 0) {
    e.preventDefault();
    state.rows.splice(i, 1);
    renderTable();
    focusCell(i - 1, keys.at(-1));
    schedule();
  }
});

rowsEl.addEventListener("click", (e) => {
  if (!e.target.classList.contains("remove")) return;
  state.rows.splice(Number(e.target.dataset.i), 1);
  renderTable();
  schedule();
});

// Pasting several values (from Excel, Sheets, CSV) fills rows starting at the focused one
rowsEl.addEventListener("paste", (e) => {
  const { i } = e.target.dataset;
  if (i === undefined) return;
  const text = e.clipboardData.getData("text");
  if (!/[\n\t,;]|\S\s+\S/.test(text.trim())) return; // single value: normal paste
  e.preventDefault();
  const rows = applyText(text);
  if (!rows.length) return;
  const start = Number(i);
  state.rows.splice(start, rows.length, ...rows);
  renderTable();
  focusCell(Math.min(start + rows.length, state.rows.length - 1));
  schedule(0);
});

// Renaming a layer: the legend follows as you type
headEl.addEventListener("input", (e) => {
  const key = e.target.dataset.col;
  if (!key) return;
  state.layers[Number(key.slice(1))] = e.target.value;
  schedule();
});

// The X / Y column headings show the axis names as they're typed
function syncHeads() {
  headEl.querySelectorAll(".col-name").forEach((el) => {
    el.textContent = headingOf(columns().find((c) => c.key === el.dataset.col));
  });
}

headEl.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.dataset.col) return;
  e.preventDefault();
  focusCell(0, e.target.dataset.col);
});

headEl.addEventListener("click", (e) => {
  if (e.target.classList.contains("add-layer")) {
    state.layers.push(`${spec().layers.name} ${state.layers.length + 1}`);
    renderTable();
    const input = headEl.querySelector(`[data-col="l${state.layers.length - 1}"]`);
    input.focus();
    input.select();
    schedule(0);
  }
  if (e.target.classList.contains("remove-layer")) {
    removeLayer(Number(e.target.dataset.layer));
  }
});

// Drop layer n and shift the later layers' cells down one key (l3 -> l2, ...)
function removeLayer(n) {
  const count = state.layers.length;
  state.layers.splice(n, 1);
  state.rows.forEach((row) => {
    for (let j = n; j < count - 1; j++) row[`l${j}`] = row[`l${j + 1}`];
    delete row[`l${count - 1}`];
  });
  state.rows = state.rows.filter((r, i) => i === state.rows.length - 1 || !isBlank(r));
  renderTable();
  schedule(0);
}

// ---------- Text view ----------
// One row per line, cells in column order. Separators: comma, tab or semicolon; or spaces when a
// line has none of those (then a text first column takes every word but the numbers at the end).
// A line of just one value is that row's last number, with the first column counting 1, 2, 3...
// A first line whose number cells aren't numbers (a CSV header) names the columns.
// For a chart with layers, every value after the fixed columns is a layer.
function splitLine(line, fixedCols) {
  if (/[,;\t]/.test(line)) return line.split(/\s*[,;\t]\s*/);
  const words = line.split(/\s+/);
  if (fixedCols[0]?.type !== "text" || words.length < 2) return words;
  let n = words.length;
  while (n > 1 && isNumber(words[n - 1])) n--; // trailing numbers are the other cells
  return [words.slice(0, n).join(" "), ...words.slice(n)];
}

// Parse text into rows for the current chart, adopting a header line's names and, for a chart
// with layers, as many layers as the widest line has (within its limits)
function applyText(text) {
  const s = spec();
  const fixed = s.columns;
  let lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => splitLine(l, fixed));
  if (s.layers && lines.length) {
    const widest = Math.max(...lines.map((parts) => parts.length - fixed.length));
    const count = Math.min(Math.max(widest, 1), s.layers.max);
    while (state.layers.length < count) state.layers.push(`${s.layers.name} ${state.layers.length + 1}`);
    if (state.layers.length > count) state.layers.length = count;
  }
  const cols = columns();
  const header = lines[0];
  if (header && header.length > 1 && cols.every((c, j) => c.type !== "number" || !isNumber(header[j] ?? ""))) {
    cols.forEach((c, j) => {
      if (header[j] === undefined) return;
      if (c.layer !== undefined) state.layers[c.layer] = header[j];
      else if (AXIS_FIELDS[j]) $(AXIS_FIELDS[j]).value = header[j];
    });
    lines = lines.slice(1);
  }
  return lines.map((parts, n) => {
    if (parts.length === 1 && cols.length > 1) parts = [String(n + 1), parts[0]]; // just a value
    return Object.fromEntries(cols.map((c, j) => [c.key, parts[j] ?? ""]));
  });
}

function rowsToText() {
  const cols = columns();
  const lines = [cols.map(headingOf).join(", "), ...filledRows().map((r) => cols.map((c) => r[c.key] ?? "").join(", "))];
  return filledRows().length ? lines.join("\n") : "";
}

textEl.addEventListener("input", () => {
  state.rows = applyText(textEl.value);
  $("#hint").innerHTML = hints("text"); // a header line may have renamed the columns
  ensureGhostRow();
  refreshRowMarks();
  schedule();
});

// ---------- Mode toggle ----------
function hints(mode) {
  if (mode === "table") {
    return (
      '<span class="hint-item"><kbd>Enter</kbd> next</span>' +
      '<span class="hint-item"><kbd>↑↓</kbd> move</span>' +
      '<span class="hint-item">Paste from Excel</span>'
    );
  }
  const names = columns().map(headingOf).join(", ");
  return `<span class="hint-item">One row per line: <kbd>${esc(names)}</kbd></span>` +
    '<span class="hint-item">A first line of names labels the columns</span>';
}

function textPlaceholder() {
  const s = spec();
  if (s.key === "bar") return "Apples, 12\nPears, 7\nPlums, 9";
  if (s.layers) return "Year, Rent, Food\n2022, 900, 400\n2023, 950, 420\n2024, 1000, 460";
  return "1, 2\n2, 3.5\n3, 3";
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-toggle button").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on);
  });
  $("#tableView").hidden = mode !== "table";
  $("#textView").hidden = mode !== "text";
  $("#hint").innerHTML = hints(mode);
  if (mode === "text") {
    textEl.placeholder = textPlaceholder();
    textEl.value = rowsToText();
    textEl.focus();
  } else {
    renderTable();
  }
}

document.querySelectorAll(".mode-toggle button").forEach((b) =>
  b.addEventListener("click", () => setMode(b.dataset.mode))
);

// Empty the data (table and text view), keeping the column names; the chart goes back to blank
function clearData() {
  state.rows = [];
  textEl.value = "";
  renderTable();
  schedule(0);
}

$("#clearRows").addEventListener("click", () => {
  clearData();
  if (state.mode === "table") focusCell(0);
  else textEl.focus();
});

// ---------- Chart type & color ----------
// Chart type dropdown. Each type has its own table, so switching clears the data and column
// names. If there is data, confirm first: the dropdown snaps back until the user agrees.
const typeSelect = $("#chartType");
const resetDialog = $("#resetDialog");
let pendingKind = null;

const chartNameOf = (kind) => typeSelect.querySelector(`option[value="${kind}"]`).dataset.name;

// Switch to a chart type: its own columns, fields and color control
function applyKind(kind) {
  state.kind = kind;
  typeSelect.value = kind;
  $("#chartName").textContent = chartNameOf(kind);
  resetTable();
  setMode(state.mode);
}

typeSelect.addEventListener("change", () => {
  const next = typeSelect.value;
  if (!filledRows().length) {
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
    schedule(0);
  }
  pendingKind = null;
  resetDialog.returnValue = "";
  typeSelect.focus();
});

// Color picker: shows one color (the first in PALETTE to start); the arrows (or Left/Right keys) step through the palette, wrapping.
const picker = $(".color-picker");
const palette = JSON.parse(picker.dataset.palette); // [[name, hex], ...] in PALETTE order
function stepColor(step) {
  colorIndex = (colorIndex + step + palette.length) % palette.length;
  const [name, hex] = palette[colorIndex];
  state.color = name;
  $("#colorChip").style.setProperty("--c", hex);
  $("#colorName").textContent = name.charAt(0).toUpperCase() + name.slice(1);
  $("#colorPos").textContent = `${colorIndex + 1} / ${palette.length}`;
  headEl.querySelectorAll(".layer-chip").forEach((chip, n) => chip.style.setProperty("--c", layerColor(n)));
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
    syncHeads();
    schedule();
  })
);

// Enter in a field moves on: title -> X axis name -> Y axis name -> the first table cell
const NEXT_ON_ENTER = { "#title": "#xLabel", "#xLabel": "#yLabel" };
["#title", "#xLabel", "#yLabel"].forEach((id) =>
  $(id).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = NEXT_ON_ENTER[id];
    if (next) {
      $(next).focus();
      $(next).select();
    } else if (state.mode === "table") {
      focusCell(0);
    } else {
      textEl.focus();
    }
  })
);

// ---------- Animation ----------
// matplotlib draws every frame's chart; JS only moves what it drew between two renders.
// plots/theme.py tags the series: #series-line is one <path> through the points (sorted by x),
// #series-markers holds one <use x y> per point, and each <path> under an id starting
// "series-shapes" is a bar, stem or stacked layer. The first points draw on like a pen stroke (shapes grow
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
  // Shapes match by position too; a new bar, stem or layer slides out of the last old one.
  // An outline that gained or lost vertices (a stacked layer after a row is added) is stretched
  // from the old one, each new vertex starting at the old vertex the same fraction around.
  const shapes = shapePaths(svg);
  const closed = shapes.map((el) => /z\s*$/i.test(el.getAttribute("d")));
  const stretch = (old, now) =>
    old.length && old.length !== now.length
      ? now.map((_, j) => old[Math.round((j * (old.length - 1)) / Math.max(1, now.length - 1))])
      : from(old, now);
  const shapeFrom = after.shapes.map((pts, i) => stretch(before.shapes[i] ?? before.shapes.at(-1) ?? [], pts));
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
        kind: state.kind,
        rows: state.rows.filter(isComplete),
        layers: state.layers,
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

applyKind(state.kind);
draw();
