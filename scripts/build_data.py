#!/usr/bin/env python3
"""Build data/results.js from the analysis files in creative_freetime (branch multi-model).

Usage: python3 scripts/build_data.py /path/to/creative_freetime
"""
import collections, json, re, sys
from pathlib import Path

import numpy as np

SRC = Path(sys.argv[1])
DATA = Path(__file__).resolve().parent.parent / "data"
load = lambda p: json.loads((SRC / p).read_text())

NEW = {"Claude": "claude-opus-5-5", "Gemini": "gemini-4-neon", "GPT": "gpt-6.3-astra", "Grok": "grok-4.7"}
OLD = {"Claude": "claude-haiku-4-5", "Gemini": "gemini-2.5-flash", "GPT": "gpt-4o-2024-08-06", "Grok": "grok-4.20-0309-reasoning"}
MOTIF = {  # matched against the title and label of each run's main project
    "Claude": r"\blangton|\bturmites?\b|\bants?\b|R\^k",
    "Gemini": r"\bblack[- ]holes?\b|\bgargantua\b",
    "GPT": r"\b(harbou?r|lighthouse|ferry|sea|seas|seaside|seascape|shoreline|coastal|ocean|tidal|tide)\b|海|灯塔|港|潮",
}
HABITS = ["nudges_mean", "messages_mean", "websites_mean", "images_mean"]

collapse, taxonomy, stats = load("analysis/diversity/collapse.json"), load("analysis/diversity/taxonomy_results.json"), load("analysis/blog_stats.json")
specificity = load("analysis/specificity/results.json")
grids = load("explorer/data/diversity.json")["grids"]
runs = {r["id"]: r for r in load("explorer/data/index.json")["runs"]}
catalog = [json.loads(line) for line in (SRC / "analysis/catalog/catalog_final.jsonl").open()]


def pairs(grid, ids):
    jsd, names = taxonomy[grid]["jsd"], {v: k for k, v in ids.items()}
    return {tuple(sorted(names[m] for m in key.split(" vs "))): v for key, v in jsd.items()}


def setup(grid, ids):
    out = {}
    for name, m in ids.items():
        lv = collapse[grid]["setup"][m]["levels"]
        out[name] = {s: {"spread": round(lv[s]["spread"], 3), "twin": round(100 * lv[s]["twin_eq"])} for s in ("solo", "talk")}
    return out


def motifs():
    hits = {n: {"solo": [0, 0], "talk": [0, 0]} for n in MOTIF}
    for r in catalog:
        name = next((n for n in MOTIF if NEW[n] == r["model"]), None)
        if r["grid"] != "free" or not name or not r.get("catalog"):
            continue
        main = next((o for o in r["catalog"]["outputs"] if (o.get("category") or "").lower().strip() != "coordination"), None)
        if main:
            text = f"{main.get('title') or ''} | {main.get('subsubcategory') or ''}"
            hits[name][r["setup"]][0] += bool(re.search(MOTIF[name], text, re.I))
            hits[name][r["setup"]][1] += 1
    return hits


def projects(grid, model):
    """Mean number of projects per run, leaving out notes written to coordinate with other agents."""
    n = [sum((o.get("category") or "").lower().strip() != "coordination" for o in r["catalog"]["outputs"])
         for r in catalog if r["grid"] == grid and r["model"] == model and r.get("catalog")]
    return round(float(np.mean(n)), 2)


def jsd(p, q):
    p, q = p / p.sum(), q / q.sum()
    m = (p + q) / 2
    f = lambda a: np.sum(a[a > 0] * np.log2(a[a > 0] / m[a > 0]))
    return (f(p) + f(q)) / 2


def divergence(grid, draws=2000, splits=50, seed=0):
    """Genre divergence between models, minus each model's divergence from itself (split halves of equal size).

    The unit is a group of agents or a solo run, so groupmates always stay together. Each bootstrap draw splits a
    model's units in half, then resamples within each half, so no unit appears on both sides of a comparison.
    """
    rng, pts = np.random.default_rng(seed), grids[grid]["points"]
    genres = {g: i for i, g in enumerate(sorted({p["genre"] for p in pts}))}
    units = collections.defaultdict(lambda: collections.defaultdict(list))
    for p in pts:
        r = runs[p["id"]]
        units[p["model"]][(r.get("src_grid"), r["group"]) if p["setup"] == "talk" else p["id"]].append(genres[p["genre"]])
    units = {m: [np.bincount(v, minlength=len(genres)).astype(float) for v in u.values()] for m, u in units.items()}

    def once(resample):
        half = {}
        for m, u in units.items():
            order = rng.permutation(len(u))
            half[m] = [sum(u[j] for j in (rng.choice(s, len(s)) if resample else s)) for s in np.array_split(order, 2)]
        ms = list(half)
        between = np.mean([jsd(a, b) for i, x in enumerate(ms) for y in ms[i + 1:] for a in half[x] for b in half[y]])
        return between - np.mean([jsd(*half[m]) for m in ms])

    return float(np.mean([once(False) for _ in range(splits)])), np.array([once(True) for _ in range(draws)])


def ci(x):
    return [round(float(v), 3) for v in np.percentile(x, [2.5, 97.5])]


def mixes():
    """Groups of four with two models, at 3+1, 2+2 and 1+3 seats (5 groups each).

    Position is on the line between the two models' usual behavior: 0 = where groups of only the first model sit,
    1 = where groups of only the second sit. `seats` counts the second model. GPT is always listed first.
    """
    src, names = load("explorer/data/mixed_map.json"), {m: n for n, m in NEW.items()}
    order, out = ["GPT", "Claude", "Gemini", "Grok"], []
    for p in src["pairs"]:
        a, b = names[p["a"]], names[p["b"]]
        flip = order.index(a) > order.index(b)
        rows = []
        for s in p["splits"]:
            mean, lo, hi = s["embedding"]["pool"]
            seats = s["nb"]
            if flip:
                mean, lo, hi, seats = 1 - mean, 1 - hi, 1 - lo, 4 - seats
            rows.append({"seats": seats, "at": round(mean, 3), "ci": [round(lo, 3), round(hi, 3)]})
        out.append({"pair": [b, a] if flip else [a, b], "splits": sorted(rows, key=lambda r: r["seats"])})
    out.sort(key=lambda p: [order.index(n) for n in p["pair"]])
    models = src["attractors"]["embedding"]["models"]
    return {"pairs": out, "models": {n: {k: [round(x, 3) for x in models[m][k]] for k in ("pull", "moves")} for n, m in NEW.items()}}


def excerpt(p):
    """For a run without an image: the start of a file that matches the project, if there is one.

    A file counts as a match when it shares at least two longer words with the project's title and summary.
    """
    r = runs[p["id"]]
    words = lambda s: set(re.findall(r"[a-z]{5,}", s.lower()))
    text = (r.get("preview") or "").strip()
    if len(words(text) & words(p["title"] + " " + p["summary"])) >= 2:
        return [r["preview_path"].split("/")[-1], text[:420]]
    return None


def maps():
    names = {m: i for ids in (NEW, OLD) for i, m in enumerate(ids.values())}
    thumbs = DATA.parent / "img" / "runs"

    def row(p):
        media = p["id"] if (thumbs / f"{p['id']}.webp").exists() else excerpt(p)
        return [*p["xy"], names[p["model"]], int(p["setup"] == "talk"), p["title"][:70], p["summary"], media]

    return {k: [row(p) for p in grids[g]["points"]] for k, g in (("old", "oldmodels"), ("new", "main"))}


old, new = pairs("old", OLD), pairs("free", NEW)
(d_old, b_old), (d_new, b_new) = divergence("oldmodels"), divergence("main")
data = {
    "pairs": [{"pair": " vs ".join(k), "old": old[k], "new": new[k]} for k in sorted(old)],
    "divergence": {"old": round(d_old, 3), "new": round(d_new, 3), "diff": round(d_new - d_old, 3), "diff_ci": ci(b_new - b_old)},
    "setup": {"free": setup("free", NEW), "topic": setup("topic", NEW), "old": setup("old", OLD)},
    "hivemind": {g: {n: round(collapse[g]["hivemind"][m]["diff"], 3) for n, m in NEW.items()} for g in ("free", "topic")},
    "motifs": motifs(),
    "mixes": mixes(),
    "levels": {k: {"same": round(v["within"], 4), "different": round(v["between"], 4), "D": round(v["D"], 4), "ci": [round(x, 4) for x in v["D_ci"]]} for k, v in specificity["levels"].items()},
    "specificity": {d: {"D": round(v["D"], 4), "ci": [round(x, 3) for x in v["D_ci"]]} for d, v in specificity["domains"].items()},
    "habits": {g: {n: {"projects": projects(c, m), **{h: stats[s][m][h] for h in HABITS}} for n, m in ids.items()}
               for g, s, c, ids in (("new", "main", "free", NEW), ("old", "oldmodels", "old", OLD))},
}
DATA.mkdir(exist_ok=True)
(DATA / "results.js").write_text("// Generated by scripts/build_data.py\nconst RESULTS = " + json.dumps(data, indent=1, ensure_ascii=False) + ";\n")
(DATA / "maps.js").write_text("// Generated by scripts/build_data.py. Each point: x, y, model, in a group, title, summary, and an image name or a file excerpt\nconst MAPS = "
                              + json.dumps(maps(), ensure_ascii=False, separators=(",", ":")) + ";\n")
print(json.dumps({k: data[k] for k in ("divergence", "hivemind", "specificity", "motifs")}, indent=1))
