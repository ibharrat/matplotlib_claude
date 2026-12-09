// ---------- State ----------
// points always ends with one empty "ghost" row, so there's always somewhere to type.
const state = {
  kind: document.querySelector(".segmented button.active")?.dataset.kind ?? "line",
  color: "blue",
  mode: "table",
  points: [
    { x: "1", y: "2" },
    { x: "2", y: "3.5" },
    { x: "3", y: "3" },
    { x: "4", y: "5.2" },
    { x: "5", y: "4.6" },
    { x: "6", y: "7.1" },
  ],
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
      inp.placeholder = ghost ? (inp.dataset.k === "x" ? "x" : "y") : "";
      inp.classList.toggle("invalid", inp.value.trim() !== "" && !isNumber(inp.value));
    });
  });
  const n = filledPoints().length;
  $("#count").textContent = n ? `· ${n}` : "";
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
  table: "<kbd>Enter</kbd> next · <kbd>↑↓</kbd> move · paste from Excel",
  text: "One per line: <kbd>x, y</kbd> · or just y values",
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

$("#clearRows").addEventListener("click", () => {
  state.points = [];
  textEl.value = "";
  renderRows();
  if (state.mode === "table") focusCell(0, "x");
  else textEl.focus();
  schedule(0);
});

// ---------- Chart type & color ----------
function selectIn(groupSel, btn) {
  document.querySelectorAll(groupSel).forEach((b) => {
    b.classList.toggle("active", b === btn);
    b.setAttribute("aria-checked", b === btn);
  });
}

document.querySelectorAll(".segmented button").forEach((btn) =>
  btn.addEventListener("click", () => {
    selectIn(".segmented button", btn);
    state.kind = btn.dataset.kind;
    schedule(0);
  })
);

document.querySelectorAll(".swatch").forEach((sw) =>
  sw.addEventListener("click", () => {
    selectIn(".swatch", sw);
    state.color = sw.dataset.color;
    document.documentElement.style.setProperty("--accent", getComputedStyle(sw).getPropertyValue("--c"));
    schedule(0);
  })
);

["#title", "#xLabel", "#yLabel"].forEach((id) => $(id).addEventListener("input", () => schedule()));

// Enter in the title or an axis label jumps straight into the data
$("#title").addEventListener("keydown", (e) => {
  if (e.key === "Enter") focusCell(0, "x");
});
["#xLabel", "#yLabel"].forEach((id) =>
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      focusCell(0, id === "#xLabel" ? "x" : "y");
    }
  })
);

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
  chartEl.classList.add("loading");
  try {
    const res = await fetch("/api/plot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        points: state.points,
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
    chartEl.innerHTML = data.svg;
  } catch {
    if (id !== requestId) return;
    errorEl.textContent = "Couldn't reach the server. Is app.py running?";
    errorEl.hidden = false;
  } finally {
    if (id === requestId) chartEl.classList.remove("loading");
  }
}

setMode("table");
draw();
