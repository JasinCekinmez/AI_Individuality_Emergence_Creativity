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

const signed = (n) => (n < 0 ? "−" : "+") + String(n).replace("-", "");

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
    return dumbbell(m, a, b, [0.3, 0.7], 2, signed((b - a).toFixed(2)), color(m));
  }).join("");
}

function drawSolo() {
  const { old, free } = RESULTS.setup;
  $("#chart-solo").innerHTML = MODELS.map((m) => {
    const a = old[m].solo.spread, b = free[m].solo.spread;
    return dumbbell(m, a, b, [0.3, 0.7], 2, signed((b - a).toFixed(2)), color(m));
  }).join("");
}

const TOPICS = { free: "Free time", art: "Art", music: "Music", writing: "Writing", cs: "Comp. science", bio: "Biology", math: "Math", painting: "Painting", drawing: "Drawing", game: "Game", app: "App" };

function drawForest() {
  const levels = [["Nothing", ["free"]], ["Subject", ["art", "music", "writing", "cs", "bio", "math"]], ["Task", ["painting", "drawing", "game", "app"]]];
  const x = (v) => (100 * v) / 0.5;
  $("#chart-forest").innerHTML = levels
    .map(([name, ds]) => `<p class="forest-level">${name}</p>` + ds.map((d) => {
      const { D, ci } = RESULTS.specificity[d];
      return `<div class="forest"><span>${TOPICS[d]}</span><div><i class="ci" style="left:${x(ci[0])}%;width:${x(ci[1] - ci[0])}%"></i><i class="dot" style="left:${x(D)}%"></i></div><b>${D.toFixed(2)}</b></div>`;
    }).join(""))
    .join("");
}

// Maps: one canvas per t-SNE, colored by model. Points outside the selection fade to grey.
const css = getComputedStyle(document.documentElement);
const PALETTE = MODELS.map((m) => css.getPropertyValue(`--${m.toLowerCase()}`).trim());
const maps = {};

function makeMap(box) {
  const pts = MAPS[box.dataset.map], canvas = box.appendChild(document.createElement("canvas")), ctx = canvas.getContext("2d");
  const [xs, ys] = [0, 1].map((k) => pts.map((p) => p[k]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const order = pts.map((_, i) => i).sort((a, b) => ((a * 7919) % 10007) - ((b * 7919) % 10007)); // mix drawing order so no model covers the rest
  const map = { show: () => true };
  let at = [], radius = 4;
  map.draw = () => {
    const w = box.clientWidth, h = box.clientHeight, dpr = window.devicePixelRatio || 1, pad = 14;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    at = pts.map((p) => [pad + ((p[0] - x0) / (x1 - x0)) * (w - 2 * pad), pad + ((y1 - p[1]) / (y1 - y0)) * (h - 2 * pad)]);
    radius = pts.length > 1000 ? 2.6 : w < 400 ? 3 : 4;
    for (const on of [false, true])
      for (const i of order) {
        if (map.show(pts[i]) !== on) continue;
        ctx.globalAlpha = on ? 0.8 : 1;
        ctx.fillStyle = on ? PALETTE[pts[i][2]] : "#e6e9ed";
        ctx.beginPath(); ctx.arc(...at[i], radius, 0, 7); ctx.fill();
      }
  };
  const tip = $("#tip");
  canvas.addEventListener("pointermove", (e) => {
    let best = -1, near = 12;
    at.forEach(([x, y], i) => {
      const d = Math.hypot(x - e.offsetX, y - e.offsetY);
      if (d < near && map.show(pts[i])) [best, near] = [i, d];
    });
    tip.hidden = best < 0;
    if (best < 0) return;
    const name = document.createElement("b");
    name.textContent = MODELS[pts[best][2]];
    tip.replaceChildren(name, " " + pts[best][5]);
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = e.clientY + 16 + "px";
  });
  canvas.addEventListener("pointerleave", () => (tip.hidden = true));
  new ResizeObserver(map.draw).observe(box);
  maps[box.dataset.map] = map;
}

function filterMap(name, show) {
  maps[name].show = show;
  maps[name].draw();
}

function drawHabits(gen) {
  const panels = [
    ["projects", "Projects per run"],
    ["nudges_mean", "Nudges per run"],
    ["messages_mean", "Messages per run"],
    ["websites_mean", "Websites per run"],
    ["images_mean", "Images per run"],
  ];
  const d = RESULTS.habits[gen];
  $("#chart-habits").innerHTML = panels
    .map(([key, title]) => {
      const top = Math.max(...MODELS.map((m) => d[m][key]));
      const rows = MODELS.map((m) => {
        const v = d[m][key];
        const text = v === 0 ? "0" : v.toFixed(v < 1 ? 2 : 1);
        return `<div class="habit ${v === top && v > 0 ? "top" : ""}"><span>${m}</span><div class="bar" style="width:${(100 * v) / top}%"></div><b>${text}</b></div>`;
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

const { divergence: dv, hivemind, motifs } = RESULTS;
const inline = {
  "div-old": dv.old.toFixed(2),
  "div-new": dv.new.toFixed(2),
  "div-diff": signed(dv.diff.toFixed(2)),
  "div-ci": dv.diff_ci.map((v) => v.toFixed(2)).join(" to "),
};
for (const [m, d] of Object.entries(motifs)) inline["m-" + m] = d.solo[0];
for (const [m, d] of Object.entries(hivemind.free)) inline["h-" + m] = signed(d.toFixed(3));
document.querySelectorAll("[data-v]").forEach((el) => (el.textContent = inline[el.dataset.v]));

document.querySelectorAll(".models-key").forEach((el) => (el.innerHTML = MODELS.map((m) => `<span style="--c:${color(m)}"><i class="dot"></i>${m}</span>`).join("")));
$(".topics").innerHTML = ["all", ...MAPS.topics].map((t) => `<button type="button" data-topic="${t}" aria-pressed="${t === "all"}">${TOPICS[t] || "All"}</button>`).join("");
document.querySelectorAll(".map").forEach(makeMap);

drawPairs();
drawSolo();
drawSetup("free");
drawForest();
drawHabits("new");
toggle("grid", drawSetup);
toggle("gen", drawHabits);
toggle("runs", (v) => ["old", "new"].forEach((n) => filterMap(n, (p) => v === "all" || p[3] === +v)));
toggle("topic", (v) => filterMap("topic", (p) => v === "all" || MAPS.topics[p[4]] === v));
