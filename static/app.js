const state = {
  kind: "line",
  color: "blue",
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

function renderRows() {
  rowsEl.innerHTML = "";
  state.points.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <span class="idx">${i + 1}</span>
      <input inputmode="decimal" data-i="${i}" data-k="x" aria-label="X value, row ${i + 1}">
      <input inputmode="decimal" data-i="${i}" data-k="y" aria-label="Y value, row ${i + 1}">
      <button type="button" class="remove" data-i="${i}" aria-label="Remove row ${i + 1}">×</button>`;
    row.querySelector('[data-k="x"]').value = p.x;
    row.querySelector('[data-k="y"]').value = p.y;
    rowsEl.appendChild(row);
  });
  markInvalid();
}

function markInvalid() {
  rowsEl.querySelectorAll("input").forEach((inp) => {
    const v = inp.value.trim();
    inp.classList.toggle("invalid", v !== "" && !Number.isFinite(Number(v)));
  });
}

function addRow(focus = true) {
  const last = state.points[state.points.length - 1];
  const nextX = last && Number.isFinite(Number(last.x)) && last.x !== "" ? String(Number(last.x) + 1) : "";
  state.points.push({ x: nextX, y: "" });
  renderRows();
  if (focus) rowsEl.querySelector(`[data-i="${state.points.length - 1}"][data-k="y"]`).focus();
  schedule();
}

rowsEl.addEventListener("input", (e) => {
  const { i, k } = e.target.dataset;
  if (i === undefined) return;
  state.points[i][k] = e.target.value;
  markInvalid();
  schedule();
});

// Enter in the last Y cell adds a new row, spreadsheet-style
rowsEl.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const { i, k } = e.target.dataset;
  if (k === "x") {
    rowsEl.querySelector(`[data-i="${i}"][data-k="y"]`).focus();
  } else if (Number(i) === state.points.length - 1) {
    addRow();
  } else {
    rowsEl.querySelector(`[data-i="${Number(i) + 1}"][data-k="x"]`).focus();
  }
});

rowsEl.addEventListener("click", (e) => {
  if (!e.target.classList.contains("remove")) return;
  state.points.splice(Number(e.target.dataset.i), 1);
  if (state.points.length === 0) state.points.push({ x: "", y: "" });
  renderRows();
  schedule();
});

$("#addRow").addEventListener("click", () => addRow());
$("#clearRows").addEventListener("click", () => {
  state.points = [{ x: "", y: "" }];
  renderRows();
  schedule();
});

document.querySelectorAll(".segmented button").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".segmented button").forEach((b) => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-checked", b === btn);
    });
    state.kind = btn.dataset.kind;
    schedule(0);
  })
);

document.querySelectorAll(".swatch").forEach((sw) =>
  sw.addEventListener("click", () => {
    document.querySelectorAll(".swatch").forEach((s) => {
      s.classList.toggle("active", s === sw);
      s.setAttribute("aria-checked", s === sw);
    });
    state.color = sw.dataset.color;
    document.documentElement.style.setProperty("--accent", getComputedStyle(sw).getPropertyValue("--c"));
    schedule(0);
  })
);

["#title", "#xLabel", "#yLabel"].forEach((id) => $(id).addEventListener("input", () => schedule()));

// Debounced, latest-request-wins rendering
let timer = null;
let requestId = 0;
function schedule(delay = 300) {
  clearTimeout(timer);
  timer = setTimeout(draw, delay);
}

async function draw() {
  const id = ++requestId;
  const filled = state.points.filter((p) => p.x.trim() !== "" || p.y.trim() !== "").length;
  $("#count").textContent = `${filled} point${filled === 1 ? "" : "s"}`;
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

renderRows();
draw();
