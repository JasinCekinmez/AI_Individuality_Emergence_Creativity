// Draws the figures from RESULTS (data/results.js).
const $ = (s) => document.querySelector(s);
const MODELS = ["Claude", "Gemini", "GPT", "Grok"];
const color = (m) => `var(--${m.toLowerCase()})`;

// One row: hollow dot = before, solid dot = after, on a scale from lo to hi.
function dumbbell(label, a, b, [lo, hi], digits, delta, c) {
  const x = (v) => (100 * (v - lo)) / (hi - lo);
  const side = b >= a ? ["l", "r"] : ["r", "l"];
  return `<div class="db" style="--c:${c}"><b>${label}</b><div class="track">
    <span class="line" style="left:${x(Math.min(a, b))}%;width:${Math.abs(x(b) - x(a))}%"></span>
    <i class="dot hollow" style="left:${x(a)}%"></i><i class="dot" style="left:${x(b)}%"></i>
    <span class="val ${side[0]}" style="left:${x(a)}%">${a.toFixed(digits)}</span>
    <span class="val ${side[1]}" style="left:${x(b)}%">${b.toFixed(digits)}</span></div>
    <span class="delta">${delta}</span></div>`;
}

const signed = (n, suffix = "") => (n < 0 ? "−" : "+") + String(n).replace("-", "") + suffix;

function drawPairs() {
  const rows = [...RESULTS.pairs].sort((p, q) => q.new - q.old - (p.new - p.old));
  $("#chart-pairs").innerHTML = rows
    .map((p) => dumbbell(p.pair.replace(" vs ", " & "), p.old, p.new, [0.2, 1], 2, signed((p.new - p.old).toFixed(2)), "var(--ink)"))
    .join("");
}

function drawSetup(grid) {
  const d = RESULTS.setup[grid];
  $("#chart-setup").innerHTML = MODELS.map((m) => {
    const a = d[m].solo.spread, b = d[m].talk.spread;
    return dumbbell(m, a, b, [0.3, 0.7], 2, signed(Math.round(100 * (b / a - 1)), "%"), color(m));
  }).join("");
}

function drawMotifs() {
  const themes = { Claude: "Langton’s ants and their variants", Gemini: "Black holes", GPT: "Harbors, lighthouses, and the sea" };
  const bar = ([hit, n], cls) => `<div class="hbar ${cls}"><i style="width:${(78 * hit) / n}%"></i>${Math.round((100 * hit) / n)}% (${hit} of ${n})</div>`;
  $("#chart-motifs").innerHTML = Object.entries(RESULTS.motifs)
    .map(([m, d]) => `<div class="motif" style="--c:${color(m)}"><b>${m}</b> · ${themes[m]}<div class="bars">${bar(d.solo, "")}${bar(d.talk, "light")}</div></div>`)
    .join("");
}

function drawHabits(gen) {
  const panels = [
    ["nudges_mean", "Nudges per run", ""],
    ["never_wrote_message_pct", "Never wrote a single message", "%"],
    ["went_online_pct", "Went to a website", "%"],
    ["made_an_image_pct", "Made at least one image", "%"],
  ];
  const d = RESULTS.habits[gen];
  $("#chart-habits").innerHTML = panels
    .map(([key, title, unit]) => {
      const top = Math.max(...MODELS.map((m) => d[m][key]));
      const max = unit ? 100 : top;
      const rows = MODELS.map((m) => {
        const v = d[m][key];
        const text = unit ? Math.round(v) + "%" : v === 0 ? "0" : v.toFixed(v < 1 ? 2 : 1);
        return `<div class="habit ${v === top && v > 0 ? "top" : ""}"><span>${m}</span><div class="bar" style="width:${(100 * v) / max}%"></div><b>${text}</b></div>`;
      });
      return `<section class="panel"><h3>${title}</h3>${rows.join("")}</section>`;
    })
    .join("");
}

function toggle(attr, draw) {
  const buttons = document.querySelectorAll(`button[data-${attr}]`);
  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      buttons.forEach((o) => o.setAttribute("aria-pressed", o === b));
      draw(b.dataset[attr]);
    }));
}

const inline = {
  "id-old": RESULTS.identify.old + "%",
  "id-new": RESULTS.identify.new + "%",
  "grok-old": RESULTS.setup.old.Grok.solo.spread.toFixed(2),
  "grok-new": RESULTS.setup.free.Grok.solo.spread.toFixed(2),
};
document.querySelectorAll("[data-v]").forEach((el) => (el.textContent = inline[el.dataset.v]));

drawPairs();
drawMotifs();
drawSetup("free");
drawHabits("new");
toggle("grid", drawSetup);
toggle("gen", drawHabits);
