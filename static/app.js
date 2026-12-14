// ---------- State ----------
// Each chart type declares the data it needs as table columns (plots/registry.py, sent in
// #chartSpecs): a line chart asks for X and Y, a bar chart for a category and a value. The table, the text view and the request follow those columns; the
// rest of the controls (title, axis names, color) are the same for every chart.
// rows always ends with one empty "ghost" row, so there's always somewhere to type.
const SPECS = Object.fromEntries(JSON.parse(document.querySelector("#chartSpecs").textContent).map((s) => [s.key, s]));

const state = {
  kind: document.querySelector("#chartType").value,
  color: "blue",
  mode: "table",
  rows: [], // [{column key: text}], starts blank: the chart forms as the user types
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

// Colors: [[name, hex], ...] in PALETTE order. The chosen color (colorIndex) outlines the panels;
// for a chart with a color per row (bar, pie) it is also the first row's color, and the other rows
// follow it in palette order unless the user picked one for that row (row._color, a palette name).
const palette = JSON.parse($(".color-picker").dataset.palette);
let colorIndex = 0; // the chosen color's place in the palette
const paletteIndex = (name) => palette.findIndex(([n]) => n === name);
const rowColor = (i) => state.rows[i]?._color ?? palette[(colorIndex + i) % palette.length][0];
const hexOf = (name) => palette[paletteIndex(name)][1];

// The table's columns, in order
const columns = () => spec().columns;
// The first two columns are headed by the axis names
const AXIS_FIELDS = ["#xLabel", "#yLabel"];
function headingOf(col) {
  const field = AXIS_FIELDS[spec().columns.findIndex((c) => c.key === col.key)];
  return (field && $(field).value.trim()) || col.name;
}

const isBlank = (row) => columns().every((c) => !filled(row[c.key]));
const filledRows = () => state.rows.filter((r) => !isBlank(r));
// A row is sent once every column has something in it, so half-typed rows don't flash an error
const isComplete = (row) => columns().every((c) => filled(row[c.key]));

// Fresh table for the current chart type: its starting axis names, no rows
function resetTable() {
  const s = spec();
  $("#xLabel").value = s.axes[0];
  $("#yLabel").value = s.axes[1];
  $("#axisFields").hidden = !s.hasAxes; // a pie has no axes
  $("#colorLabel").textContent = s.colorPerRow ? "First color" : "Color";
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

// The table's grid: row number, a color square (charts with a color per row), one track per
// column, and the remove column
function layoutGrid() {
  const n = columns().length;
  const swatch = spec().colorPerRow ? "36px " : "";
  $("#tableView").style.setProperty("--tracks", `40px ${swatch}repeat(${n}, minmax(96px, 1fr)) 34px`);
}

// X / Y headings show the axis names, edited in the fields above
function renderHead() {
  headEl.innerHTML =
    '<span class="idx">#</span>' +
    (spec().colorPerRow ? '<span class="color-head" title="Color"></span>' : "") +
    columns()
      .map((c) => {
        const badge = c.tag ? `<span class="axis-tag">${c.tag}</span>` : "";
        return `<span class="col-head">${badge}<span class="col-name" data-col="${c.key}">${esc(headingOf(c))}</span></span>`;
      })
      .join("") +
    "<span></span>";
}

function rowHtml(i) {
  const cols = columns();
  return (
    `<span class="idx">${i + 1}</span>` +
    (spec().colorPerRow
      ? `<span class="row-color-cell"><button type="button" class="row-color" data-i="${i}" title="Change this color"
          aria-haspopup="dialog"></button></span>`
      : "") +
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
  adoptFirstColor();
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
    const chip = row.querySelector(".row-color");
    if (chip) {
      chip.style.setProperty("--c", hexOf(rowColor(i)));
      chip.setAttribute("aria-label", `Color of row ${i + 1}: ${rowColor(i)}. Change`);
    }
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
  if (e.target.classList.contains("row-color")) return openColorMenu(Number(e.target.dataset.i), e.target);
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
  const start = Number(i);
  const rows = keepColors(applyText(text), state.rows.slice(start));
  if (!rows.length) return;
  state.rows.splice(start, rows.length, ...rows);
  renderTable();
  focusCell(Math.min(start + rows.length, state.rows.length - 1));
  schedule(0);
});

// The X / Y column headings show the axis names as they're typed
function syncHeads() {
  headEl.querySelectorAll(".col-name").forEach((el) => {
    el.textContent = headingOf(columns().find((c) => c.key === el.dataset.col));
  });
}

// ---------- Text view ----------
// One row per line, cells in column order. Separators: comma, tab or semicolon; or spaces when a
// line has none of those (then a text first column takes every word but the numbers at the end).
// A line of just one value is that row's last number, with the first column counting 1, 2, 3...
// A first line whose number cells aren't numbers (a CSV header) names the axes.
function splitLine(line, fixedCols) {
  if (/[,;\t]/.test(line)) return line.split(/\s*[,;\t]\s*/);
  const words = line.split(/\s+/);
  if (fixedCols[0]?.type !== "text" || words.length < 2) return words;
  let n = words.length;
  while (n > 1 && isNumber(words[n - 1])) n--; // trailing numbers are the other cells
  return [words.slice(0, n).join(" "), ...words.slice(n)];
}

// Parse text into rows for the current chart, adopting a header line's names as the axis names
function applyText(text) {
  const cols = columns();
  let lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => splitLine(l, cols));
  const header = lines[0];
  if (header && header.length > 1 && cols.every((c, j) => c.type !== "number" || !isNumber(header[j] ?? ""))) {
    cols.forEach((c, j) => {
      if (header[j] !== undefined && AXIS_FIELDS[j]) $(AXIS_FIELDS[j]).value = header[j];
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
  state.rows = keepColors(applyText(textEl.value), state.rows);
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
      (spec().colorPerRow ? '<span class="hint-item">Click a color square to change it</span>' : "")
    );
  }
  const names = columns().map(headingOf).join(", ");
  return `<span class="hint-item">One row per line: <kbd>${esc(names)}</kbd></span>` +
    '<span class="hint-item">A first line of names labels the columns</span>';
}

// Rows rebuilt from text keep the colors picked for the rows they replace, by position
function keepColors(rows, old) {
  rows.forEach((row, j) => {
    if (old[j]?._color) row._color = old[j]._color;
  });
  return rows;
}

function textPlaceholder() {
  const s = spec();
  if (s.key === "bar") return "Apples, 12\nPears, 7\nPlums, 9";
  if (s.key === "pie") return "Rent, 900\nFood, 400\nFun, 150";
  if (s.key === "histogram") return "7\n6.5\n8\n7";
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
function stepColor(step) {
  setColor((colorIndex + step + palette.length) % palette.length);
}
function setColor(index) {
  colorIndex = index;
  const [name, hex] = palette[colorIndex];
  state.color = name;
  $("#colorChip").style.setProperty("--c", hex);
  $("#colorName").textContent = name.charAt(0).toUpperCase() + name.slice(1);
  $("#colorPos").textContent = `${colorIndex + 1} / ${palette.length}`;
  document.documentElement.style.setProperty("--accent", hex);
  refreshRowMarks(); // row color squares that follow the chosen color
  schedule(0);
}

// The first row's color is the chosen color. If a row with its own color becomes the first (the
// one above it was removed), its color becomes the chosen color, so nothing changes color.
function adoptFirstColor() {
  const first = state.rows[0];
  if (!first?._color) return;
  const index = paletteIndex(first._color);
  delete first._color;
  if (index !== colorIndex) setColor(index);
}

// ---------- A row's color (charts with a color per row) ----------
// Its square in the table opens a menu of every color; picking one colors that row. Picking for
// the first row changes the chosen color (and the panel outlines), like the arrows above.
const colorMenu = $("#colorMenu");
const colorOptions = [...colorMenu.querySelectorAll(".color-option")];
let menuRow = null;
let menuOpener = null;

function openColorMenu(i, opener) {
  menuRow = i;
  menuOpener = opener;
  const name = state.rows[i][columns()[0].key]?.trim();
  $("#colorMenuTitle").textContent = name ? `Color for ${name}` : `Color for row ${i + 1}`;
  const current = rowColor(i);
  colorOptions.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.color === current)));
  colorMenu.hidden = false;
  // Beside the square, kept inside the window
  const box = opener.getBoundingClientRect();
  const { width, height } = colorMenu.getBoundingClientRect();
  colorMenu.style.left = `${Math.min(box.right + 8, innerWidth - width - 8)}px`;
  colorMenu.style.top = `${Math.max(8, Math.min(box.top - 12, innerHeight - height - 8))}px`;
  colorOptions[paletteIndex(current)].focus();
}

function closeColorMenu({ refocus = true } = {}) {
  if (colorMenu.hidden) return;
  colorMenu.hidden = true;
  if (refocus) menuOpener?.focus();
  menuRow = menuOpener = null;
}

colorMenu.addEventListener("click", (e) => {
  const name = e.target.dataset.color;
  if (!name || menuRow === null) return;
  if (menuRow === 0) {
    setColor(paletteIndex(name));
  } else {
    state.rows[menuRow]._color = name;
    refreshRowMarks();
    schedule(0);
  }
  closeColorMenu();
});

// Arrow keys move around the grid of colors; Esc closes; Tab stays inside
const MENU_COLS = 5;
colorMenu.addEventListener("keydown", (e) => {
  const at = colorOptions.indexOf(document.activeElement);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -MENU_COLS, ArrowDown: MENU_COLS }[e.key];
  if (step && at !== -1) {
    e.preventDefault();
    colorOptions[(at + step + colorOptions.length) % colorOptions.length].focus();
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeColorMenu();
  } else if (e.key === "Tab") {
    e.preventDefault();
  }
});

document.addEventListener("pointerdown", (e) => {
  if (!colorMenu.hidden && !colorMenu.contains(e.target) && e.target !== menuOpener) {
    closeColorMenu({ refocus: false });
  }
});
addEventListener("resize", () => closeColorMenu({ refocus: false }));
rowsEl.addEventListener("scroll", () => closeColorMenu({ refocus: false }));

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
// "series-shapes" is a bar or stem. The first points draw on like a pen stroke (shapes grow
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
const slicePaths = (svg) => [...svg.querySelectorAll('[id^="series-slices"] path')];
const isEmpty = (geo) => !geo || (!geo.line.length && !geo.marks.length && !geo.shapes.length && !geo.slices);

function readGeometry(svg) {
  if (!svg) return null;
  const line = vertices(svg.querySelector("#series-line path"));
  const marks = [...svg.querySelectorAll("#series-markers use")].map((u) => [
    Number(u.getAttribute("x")),
    Number(u.getAttribute("y")),
  ]);
  const shapes = shapePaths(svg).map(vertices);
  return { viewBox: svg.getAttribute("viewBox"), line, marks, shapes, slices: slicePaths(svg).length };
}

function showChart(svgText) {
  const oldSvg = chartEl.querySelector("svg:not(.fading)");
  const before = readGeometry(oldSvg); // mid-morph positions, if any
  cancelAnimationFrame(morphFrame);
  chartEl.innerHTML = svgText;
  const svg = chartEl.querySelector("svg");
  if (reduceMotion.matches || !svg) return;
  const after = readGeometry(svg);
  if (before && before.viewBox !== after.viewBox) return crossfade(oldSvg); // chart area resized
  if (isEmpty(after)) return; // blank chart
  if (isEmpty(before)) return drawOn(svg, after);
  morph(svg, before, after);
}

// The chart area was resized: the old render (stretched to the new box) fades out over the
// new, sharp one, so the redraw doesn't snap
function crossfade(oldSvg) {
  oldSvg.classList.add("fading");
  chartEl.append(oldSvg);
  oldSvg
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" })
    .finished.then(() => oldSvg.remove(), () => oldSvg.remove());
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
  sweepIn(svg);
}

// Pie slices (curved outlines, so they don't morph): from blank, the pie turns in from a quarter
// turn back and grows out of its center, each slice a moment after the one before it
function sweepIn(svg) {
  const slices = slicePaths(svg);
  if (!slices.length) return;
  const boxes = slices.map((el) => el.getBBox());
  const cx = (Math.min(...boxes.map((b) => b.x)) + Math.max(...boxes.map((b) => b.x + b.width))) / 2;
  const cy = (Math.min(...boxes.map((b) => b.y)) + Math.max(...boxes.map((b) => b.y + b.height))) / 2;
  slices.forEach((el, i) => {
    el.style.transformBox = "view-box";
    el.style.transformOrigin = `${cx}px ${cy}px`;
    el.animate(
      [
        { transform: "rotate(-90deg) scale(0.2)", opacity: 0 },
        { transform: "rotate(0deg) scale(1)", opacity: 1 },
      ],
      { duration: 700, delay: (i / slices.length) * 350, easing: "cubic-bezier(.2, .9, .3, 1.05)", fill: "backwards" }
    );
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
  // Shapes match by position too; a new bar or stem slides out of the last old one.
  // An outline that gained or lost vertices is stretched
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

// True while the panel is minimizing or restoring: the chart box changes every frame then, so
// it is redrawn once, at its final size, when the motion stops (setMinimized).
let layoutMoving = false;

function redrawIfResized(delay = 150) {
  if (layoutMoving) return;
  const { width, height } = chartSize();
  if (!drawnSize || Math.abs(width - drawnSize.width) > 2 || Math.abs(height - drawnSize.height) > 2) {
    schedule(delay);
  }
}
new ResizeObserver(() => redrawIfResized()).observe(chartEl);

// The chart as the page shows it: the API request (see CLAUDE.md), for drawing or downloading
function postChart(url, size, extra = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: state.kind,
      rows: state.rows.filter(isComplete),
      colors: state.rows.map((row, i) => [row, i]).filter(([row]) => isComplete(row)).map(([, i]) => rowColor(i)),
      color: state.color,
      title: $("#title").value,
      xLabel: $("#xLabel").value,
      yLabel: $("#yLabel").value,
      ...size,
      ...extra,
    }),
  });
}

function showError(message) {
  errorEl.textContent = message || "Something went wrong.";
  errorEl.hidden = false;
}

async function draw() {
  const id = ++requestId;
  drawnSize = chartSize();
  // Dim the chart only if the server is slow, so quick redraws don't flicker
  const dim = setTimeout(() => chartEl.classList.add("loading"), 250);
  try {
    const res = await postChart("/api/plot", drawnSize);
    const data = await res.json();
    if (id !== requestId) return;
    if (!res.ok) {
      showError(data.error);
      setDownloadable(false);
      return;
    }
    errorEl.hidden = true;
    showChart(data.svg);
    setDownloadable(data.count > 0);
  } catch {
    if (id !== requestId) return;
    showError("Couldn't reach the server. Is app.py running?");
    setDownloadable(false);
  } finally {
    clearTimeout(dim);
    if (id === requestId) chartEl.classList.remove("loading");
  }
}

// ---------- Download ----------
// The top bar's Download button opens a menu of file formats (PNG, SVG, PDF). The server draws
// the file at the chart's on-screen shape, and the browser saves it, named after the title.
// The button is enabled only while the chart shows data.
const downloadBtn = $("#downloadBtn");
const downloadMenu = $("#downloadMenu");
const downloadOptions = [...downloadMenu.querySelectorAll(".download-option")];

function setDownloadable(ok) {
  downloadBtn.disabled = !ok;
  downloadBtn.title = ok ? "Save your chart as a file" : "Add some data to download your chart";
  if (!ok) closeDownloadMenu({ refocus: false });
}

function openDownloadMenu() {
  downloadMenu.hidden = false;
  downloadBtn.setAttribute("aria-expanded", "true");
  downloadOptions[0].focus();
}

function closeDownloadMenu({ refocus = true } = {}) {
  if (downloadMenu.hidden) return;
  downloadMenu.hidden = true;
  downloadBtn.setAttribute("aria-expanded", "false");
  if (refocus) downloadBtn.focus();
}

async function downloadChart(format) {
  closeDownloadMenu();
  try {
    const res = await postChart("/api/download", chartSize(), { format });
    if (!res.ok) {
      showError((await res.json()).error);
      return;
    }
    const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `chart.${format}`;
    const url = URL.createObjectURL(await res.blob());
    const link = Object.assign(document.createElement("a"), { href: url, download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    showError("Couldn't reach the server to download the chart.");
  }
}

downloadBtn.addEventListener("click", () => (downloadMenu.hidden ? openDownloadMenu() : closeDownloadMenu()));
downloadMenu.addEventListener("click", (e) => {
  const option = e.target.closest(".download-option");
  if (option) downloadChart(option.dataset.format);
});
// Up/Down move between formats; Esc or Tab closes
downloadMenu.addEventListener("keydown", (e) => {
  const at = downloadOptions.indexOf(document.activeElement);
  const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (step) {
    e.preventDefault();
    downloadOptions[(at + step + downloadOptions.length) % downloadOptions.length].focus();
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeDownloadMenu();
  } else if (e.key === "Tab") {
    closeDownloadMenu({ refocus: false });
  }
});
document.addEventListener("pointerdown", (e) => {
  if (!downloadMenu.contains(e.target) && !downloadBtn.contains(e.target)) closeDownloadMenu({ refocus: false });
});

// ---------- Minimizing the panel ----------
// Minimizing rolls the panel up like a window blind: its bottom edge rises until only a short
// bar is left at the top, and as it finishes the chart panel glides up and across to fill the
// full width below it. Restoring runs the other way: the chart glides back to its column, then
// the blind is pulled down. The chart is only redrawn at its new size once everything has
// stopped moving (see layoutMoving), and the sharp new render crossfades in (showChart).
// Remembered between visits.
const layoutEl = $("#layout");
const controlsEl = $("#controls");
const stageEl = $(".stage");
const hidePanelBtn = $("#hidePanel");
const showPanelBtn = $("#showPanel");
const BLIND_BAR_HEIGHT = 72; // the rolled-up bar (= the Chart heading row), outline included; .panel-rail in style.css
const BLIND_MS = 340;
const GLIDE_MS = 440;
const EASE = "cubic-bezier(.65, 0, .35, 1)"; // ease in and out: starts and stops gently
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Animates the panel's height between two values, clipping its contents as the edge moves.
function rollBlind(from, to) {
  controlsEl.style.overflow = "hidden";
  const anim = controlsEl.animate([{ height: `${from}px` }, { height: `${to}px` }], {
    duration: BLIND_MS,
    easing: EASE,
  });
  return anim.finished.finally(() => (controlsEl.style.overflow = ""));
}

// Moves the chart panel from one on-screen box to another. While it moves it is lifted out of
// the grid (position: fixed), so the grid can change underneath without the chart jumping; the
// chart inside scales with it until it is redrawn sharp at the end.
const box = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
async function glideStage(first, last, delay = 0) {
  Object.assign(stageEl.style, { position: "fixed", margin: "0", zIndex: "2", ...box(first) });
  const anim = stageEl.animate([box(first), box(last)], { duration: GLIDE_MS, delay, easing: EASE, fill: "both" });
  try {
    await anim.finished;
  } finally {
    for (const prop of ["position", "margin", "zIndex", "left", "top", "width", "height"]) stageEl.style[prop] = "";
    anim.cancel();
  }
}

// The layout itself: rolled-up bar or full panel
function setLayout(min) {
  layoutEl.classList.toggle("minimized", min);
  showPanelBtn.hidden = !min;
  hidePanelBtn.setAttribute("aria-expanded", String(!min));
  showPanelBtn.setAttribute("aria-expanded", String(!min));
}

// The chart panel's box in the minimized or full layout, measured without painting either
function stageRectIn(min) {
  const now = layoutEl.classList.contains("minimized");
  setLayout(min);
  const rect = stageEl.getBoundingClientRect();
  const controlsHeight = controlsEl.offsetHeight;
  setLayout(now);
  return { rect, controlsHeight };
}

async function setMinimized(min, { focus = false, animate = false } = {}) {
  if (layoutMoving) return;
  try {
    localStorage.setItem("liveplot.minimized", min ? "1" : "");
  } catch {} // storage blocked: just don't remember
  if (!animate || reduceMotion.matches) {
    setLayout(min);
    if (focus) (min ? showPanelBtn : hidePanelBtn).focus({ preventScroll: true });
    return;
  }

  layoutMoving = true;
  // Narrow screens stack the chart under the panel, so it just follows the blind's edge
  const glide = fitsWindow.matches;
  const first = stageEl.getBoundingClientRect();
  const target = stageRectIn(min);
  try {
    if (min) {
      // Roll up; the chart sets off just before the blind stops, into the space it frees
      const fromHeight = controlsEl.offsetHeight;
      const moves = [
        rollBlind(fromHeight, BLIND_BAR_HEIGHT).then(() => {
          setLayout(true);
          showPanelBtn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
        }),
      ];
      if (glide) moves.push(glideStage(first, target.rect, BLIND_MS * 0.7));
      await Promise.all(moves);
    } else {
      // The chart glides back to its column first, then the blind comes down beside it
      const moves = [];
      if (glide) moves.push(glideStage(first, target.rect));
      moves.push(
        wait(glide ? GLIDE_MS * 0.55 : 0).then(() => {
          setLayout(false);
          return rollBlind(BLIND_BAR_HEIGHT, target.controlsHeight);
        })
      );
      await Promise.all(moves);
    }
  } catch {
    setLayout(min); // an animation was interrupted: settle in the end state
  } finally {
    layoutMoving = false;
    if (focus) (min ? showPanelBtn : hidePanelBtn).focus({ preventScroll: true });
    redrawIfResized(0);
  }
}
hidePanelBtn.addEventListener("click", () => setMinimized(true, { focus: true, animate: true }));
showPanelBtn.addEventListener("click", () => setMinimized(false, { focus: true, animate: true }));
try {
  if (localStorage.getItem("liveplot.minimized")) setMinimized(true);
} catch {}

applyKind(state.kind);
draw();
