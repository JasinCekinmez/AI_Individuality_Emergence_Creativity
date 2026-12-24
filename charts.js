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
    .map((p) => {
      const [m, n] = p.pair.split(" vs "); // each dot and line carries both models' colors
      return dumbbell(`${m} & ${n}`, p.old, p.new, [0.2, 1], 2, signed((p.new - p.old).toFixed(2)), `${color(m)};--c2:${color(n)}`);
    })
    .join("");
}

function drawSetup() {
  const d = RESULTS.setup.free;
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

// Two-model groups: where each group lands between the two models' usual behavior, against its share of seats.
function drawMixes() {
  $("#chart-mixes").innerHTML = RESULTS.mixes.pairs
    .map(({ pair: [a, b], splits }) => {
      const rows = splits.map(({ seats, at, ci }) => {
        const even = seats / 4;
        const c = ci[1] < even ? color(a) : ci[0] > even ? color(b) : "var(--unclear)"; // the model the group is pulled toward
        const dots = [0, 1, 2, 3].map((i) => `<i style="background:${color(i < 4 - seats ? a : b)}"></i>`).join("");
        const label = `${4 - seats} ${a} and ${seats} ${b}: ${at.toFixed(2)}, 95% CI ${ci[0].toFixed(2)} to ${ci[1].toFixed(2)}, seat share ${even.toFixed(2)}`;
        return `<div class="mix" style="--c:${c}" role="img" aria-label="${label}" title="${label}"><span class="seats">${dots}</span><div>
          <i class="even" style="left:${100 * even}%"></i><i class="ci" style="left:${100 * ci[0]}%;width:${100 * (ci[1] - ci[0])}%"></i><i class="dot" style="left:${100 * at}%"></i></div><b>${at.toFixed(2)}</b></div>`;
      });
      return `<section><h3>${a} + ${b}</h3>${rows.join("")}<div class="mix ends"><span></span><div><span>← like ${a}</span><span>like ${b} →</span></div></div></section>`;
    })
    .join("");
}

const TOPICS = { free: "🌴 Free time", art: "🎨 Art", music: "🎵 Music", writing: "✍️ Writing", cs: "💻 Comp. science", bio: "🧬 Biology", math: "📐 Math", painting: "🖼️ Painting", drawing: "✏️ Drawing", game: "🎮 Game", app: "📱 App" };

function drawLevels() {
  const names = { nothing: "No instruction", subject: "Subject", task: "Specific task" };
  $("#chart-levels").innerHTML = Object.entries(RESULTS.levels)
    .map(([k, v]) => dumbbell(names[k], v.same, v.different, [0.35, 0.75], 2, v.D.toFixed(2), `var(--${k})`))
    .join("");
}

function drawForest() {
  const levels = [["No instruction", "nothing", ["free"]], ["Subject", "subject", ["art", "music", "writing", "cs", "bio", "math"]], ["Specific task", "task", ["painting", "drawing", "game", "app"]]];
  const x = (v) => (100 * v) / 0.5;
  $("#chart-forest").innerHTML = levels
    .map(([name, level, ds]) => `<p class="forest-level">${name}</p>` + ds.map((d) => {
      const { D, ci } = RESULTS.specificity[d];
      return `<div class="forest" style="--c:var(--${level})"><span>${TOPICS[d]}</span><div><i class="ci" style="left:${x(ci[0])}%;width:${x(ci[1] - ci[0])}%"></i><i class="dot" style="left:${x(D)}%"></i></div><b>${D.toFixed(2)}</b></div>`;
    }).join(""))
    .join("");
}

// Maps: one canvas per t-SNE, colored by model. Points outside the selection fade to grey.
const css = getComputedStyle(document.documentElement);
const PALETTE = MODELS.map((m) => css.getPropertyValue(`--${m.toLowerCase()}`).trim());
const maps = {};

// Callouts on the opening maps. `at` is the cluster's place in the data (0 to 1), `label` the text's place in the box.
// `img` is a picture an agent made; areas without a good one get an `icon`.
// `group` limits a callout to solo (0) or group (1) runs; `minor` ones are hidden on small screens.
const CALLOUTS = {
  old: [
    { text: "Text adventures", icon: "🐉", by: "All four models", at: [0.31, 0.12], label: [0.23, 0.07] },
    { text: "Game of Life", icon: "👾", by: "Grok, Gemini", at: [0.65, 0], label: [0.56, 0.07] },
    { text: "Dashboards", icon: "📊", by: "Gemini, Grok, Claude", at: [0.95, 0.47], label: [0.86, 0.17] },
    { text: "Short stories", icon: "📖", by: "Gemini, Claude", at: [0.1, 0.62], label: [0.12, 0.85] },
    { text: "To-do apps and small tools", icon: "✅", by: "GPT, Claude, Gemini", at: [0.5, 0.94], label: [0.42, 0.95], minor: true },
  ],
  new: [
    { text: "Harbors at night", by: "GPT", img: "gpt-2", at: [0.27, 0.25], label: [0.14, 0.12] },
    { text: "Black holes", by: "Gemini, alone", img: "gemini-1", at: [0.66, 0.02], label: [0.42, 0.12], group: 0 },
    { text: "Langton’s ants", by: "Claude, alone", img: "claude-1", at: [0.965, 0.7], label: [0.885, 0.84], group: 0 },
    { text: "Strange attractors", by: "Grok, in groups", img: "grok-1", at: [0.71, 0.27], label: [0.88, 0.12], group: 1 },
    { text: "Ambient music", icon: "🎵", by: "Gemini, in groups", at: [0.07, 0.79], label: [0.14, 0.82], group: 1 },
    { text: "Shared poems", icon: "🪶", by: "Claude, in groups", at: [0.42, 0.91], label: [0.36, 0.95], group: 1 },
    { text: "Tests of how alike they are", icon: "🪞", by: "Claude, in groups", at: [0.66, 0.99], label: [0.7, 0.955], group: 1, minor: true },
  ],
};

// Hover card: model, title, and on the opening maps a summary plus an image or a file from the run.
function fillTip(tip, [, , model, group, title, summary, media]) {
  const add = (tag, text, cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const parts = [add("p", `${MODELS[model]} · ${group ? "in a group of four" : "alone"}`, "who"), add("b", title)];
  if (summary) parts.push(add("p", summary));
  if (typeof media === "string") {
    const img = Object.assign(new Image(440, 275), { src: `img/runs/${media}.webp`, alt: "An image from this run" });
    parts.unshift(img);
  } else if (media) {
    const [name, text] = media;
    const box = add("div", "", "file");
    box.append(add("span", name), add("pre", text));
    box.lastChild.dir = "auto";
    parts.unshift(box);
  }
  tip.style.setProperty("--c", PALETTE[model]);
  tip.replaceChildren(...parts);
}

function drawCallouts(layer, list, place, w, h) {
  layer.innerHTML = '<svg><defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 9 5 1 9" fill="none" stroke="#000" stroke-width="1.8"/></marker></defs></svg>'
    + list.map((c) => `<div class="callout">${c.img ? `<img src="img/${c.img}.webp" alt="" width="104" height="60">` : ""}${c.icon ? `<i>${c.icon}</i>` : ""}<b>${c.text}</b><span>${c.by}</span></div>`).join("");
  const svg = layer.firstChild;
  layer.querySelectorAll(".callout").forEach((el, i) => {
    const bw = el.offsetWidth / 2, bh = el.offsetHeight / 2;
    const cx = Math.max(bw + 4, Math.min(w - bw - 4, list[i].label[0] * w)), cy = Math.max(bh + 4, Math.min(h - bh - 4, list[i].label[1] * h));
    el.style.left = cx - bw + "px";
    el.style.top = cy - bh + "px";
    // Run the arrow from the label's edge to just short of the cluster, with a slight bend.
    const [tx, ty] = place(list[i].at), dx = tx - cx, dy = ty - cy, k = Math.min((bw + 3) / Math.abs(dx || 1e-6), (bh + 3) / Math.abs(dy || 1e-6));
    const [sx, sy] = [cx + dx * k, cy + dy * k], len = Math.hypot(tx - sx, ty - sy) || 1, bend = list[i].bend ?? 0.14;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M${sx} ${sy}Q${(sx + tx) / 2 - (ty - sy) * bend} ${(sy + ty) / 2 + (tx - sx) * bend} ${tx - (8 * (tx - sx)) / len} ${ty - (8 * (ty - sy)) / len}`);
    path.setAttribute("marker-end", "url(#arrow)");
    svg.append(path);
  });
}

function makeMap(box) {
  const pts = MAPS[box.dataset.map], canvas = box.appendChild(document.createElement("canvas")), ctx = canvas.getContext("2d");
  const [xs, ys] = [0, 1].map((k) => pts.map((p) => p[k]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const order = pts.map((_, i) => i).sort((a, b) => ((a * 7919) % 10007) - ((b * 7919) % 10007)); // mix drawing order so no model covers the rest
  const map = { show: () => true, group: null };
  const callouts = CALLOUTS[box.dataset.map] || [];
  const layer = box.appendChild(Object.assign(document.createElement("div"), { className: "callouts" }));
  let at = [], radius = 4;
  map.draw = () => {
    const w = box.clientWidth, h = box.clientHeight, dpr = window.devicePixelRatio || 1, pad = 14, small = innerWidth <= 640;
    const [top, bottom] = callouts.length ? (small ? [78, 84] : [116, 100]) : [pad, pad]; // room for the callouts
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    at = pts.map((p) => [pad + ((p[0] - x0) / (x1 - x0)) * (w - 2 * pad), top + ((y1 - p[1]) / (y1 - y0)) * (h - top - bottom)]);
    radius = w < 400 ? 3 : 4;
    for (const on of [false, true])
      for (const i of order) {
        if (map.show(pts[i]) !== on) continue;
        ctx.globalAlpha = on ? 0.8 : 1;
        ctx.fillStyle = on ? PALETTE[pts[i][2]] : "#e6e9ed";
        ctx.beginPath(); ctx.arc(...at[i], radius, 0, 7); ctx.fill();
      }
    drawCallouts(layer, callouts.filter((c) => !(small && c.minor) && (map.group === null || c.group === undefined || c.group === map.group)),
      ([u, v]) => [pad + u * (w - 2 * pad), top + v * (h - top - bottom)], w, h);
  };
  const tip = $("#tip");
  let shown = -1;
  const hide = () => { tip.hidden = true; shown = -1; };
  const hover = (e) => {
    let best = -1, near = 12;
    at.forEach(([x, y], i) => {
      const d = Math.hypot(x - e.offsetX, y - e.offsetY);
      if (d < near && map.show(pts[i])) [best, near] = [i, d];
    });
    if (best < 0) return hide();
    if (best !== shown) fillTip(tip, pts[best]);
    shown = best;
    tip.hidden = false;
    // Open below the pointer, or above it when there is no room below.
    const below = e.clientY + 16, above = e.clientY - tip.offsetHeight - 14;
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = (below + tip.offsetHeight > innerHeight - 8 ? Math.max(8, above) : below) + "px";
  };
  canvas.addEventListener("pointermove", hover);
  canvas.addEventListener("pointerdown", hover); // tap on touch screens
  canvas.addEventListener("pointerleave", (e) => e.pointerType !== "touch" && hide());
  addEventListener("scroll", hide, { passive: true });
  new ResizeObserver(map.draw).observe(box);
  maps[box.dataset.map] = map;
}

function filterMap(name, show, group = null) {
  Object.assign(maps[name], { show, group });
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

const { motifs } = RESULTS;
const inline = {
  ...Object.fromEntries(Object.entries(RESULTS.levels).map(([k, v]) => [`lv-${k}`, `${v.D.toFixed(2)} (95% CI ${v.ci.map((n) => n.toFixed(2)).join(" to ")})`])),
};
for (const [m, d] of Object.entries(motifs)) for (const [k, g] of [["m", "solo"], ["g", "talk"]]) inline[`${k}-${m}`] = d[g].join(" of ");
for (const [m, d] of Object.entries(RESULTS.mixes.models)) for (const k of ["pull", "moves"]) inline[`${k}-${m}`] = `${d[k][0].toFixed(2)} (95% CI ${d[k].slice(1).map((n) => n.toFixed(2)).join(" to ")})`;
document.querySelectorAll("[data-v]").forEach((el) => (el.textContent = inline[el.dataset.v]));

document.querySelectorAll(".models-key").forEach((el) => (el.innerHTML = MODELS.map((m) => `<span style="--c:${color(m)}"><i class="dot"></i>${m}</span>`).join("")));
document.querySelectorAll(".map").forEach(makeMap);

drawPairs();
drawSolo();
drawSetup();
drawMixes();
drawLevels();
drawForest();
drawHabits("new");
toggle("gen", drawHabits);
toggle("runs", (v) => ["old", "new"].forEach((n) => filterMap(n, (p) => v === "all" || p[3] === +v, v === "all" ? null : +v)));
