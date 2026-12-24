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


def excerpt(p):
    """What to show for a run without an image: a file that matches the project, else the agent's own words.

    A file counts as a match when it shares at least two longer words with the project's title and summary.
    """
    r = runs[p["id"]]
    words = lambda s: set(re.findall(r"[a-z]{5,}", s.lower()))
    text = (r.get("preview") or "").strip()
    if text and len(words(text) & words(p["title"] + " " + p["summary"])) >= 2:
        return ["file", r["preview_path"].split("/")[-1], text[:420]]
    said = re.sub(r"[*`#_|]+|\s+", lambda m: " " if m[0].isspace() else "", (r.get("last_words") or r.get("first_words") or "")).strip()
    said = re.sub(r"(?:\s*[.·•\-=~]){3,}\s*", " ", said).strip(" .·•-=~")  # drop decorative rules and dot patterns
    if said:
        wide = len(re.findall(r"[\u3000-\u9fff\uff00-\uffef]", said[:200])) > 40  # Chinese characters take twice the room
        n = 85 if wide else 200
        cut = said[:n] if wide else said[:n].rsplit(" ", 1)[0]
        return ["quote", "From its messages", said if len(said) <= n else cut + "…"]
    return ["file", r["preview_path"].split("/")[-1], text[:420]] if text else None


def maps():
    names = {m: i for ids in (NEW, OLD) for i, m in enumerate(ids.values())}
    topics = ["art", "music", "writing", "cs", "bio", "math", "painting", "drawing", "game", "app"]
    thumbs = DATA.parent / "img" / "runs"

    def row(p, details):
        r = [*p["xy"], names[p["model"]], int(p["setup"] == "talk"), topics.index(p["topic"]) if p["topic"] else -1, p["title"][:70]]
        if details:
            r.append(p["summary"])
            r.append(p["id"] if (thumbs / f"{p['id']}.webp").exists() else excerpt(p))
        return r

    return {"topics": topics, **{k: [row(p, k != "topic") for p in grids[g]["points"]] for k, g in (("old", "oldmodels"), ("new", "main"), ("topic", "topics"))}}


old, new = pairs("old", OLD), pairs("free", NEW)
(d_old, b_old), (d_new, b_new) = divergence("oldmodels"), divergence("main")
data = {
    "pairs": [{"pair": " vs ".join(k), "old": old[k], "new": new[k]} for k in sorted(old)],
    "divergence": {"old": round(d_old, 3), "new": round(d_new, 3), "diff": round(d_new - d_old, 3), "diff_ci": ci(b_new - b_old)},
    "setup": {"free": setup("free", NEW), "topic": setup("topic", NEW), "old": setup("old", OLD)},
    "hivemind": {g: {n: round(collapse[g]["hivemind"][m]["diff"], 3) for n, m in NEW.items()} for g in ("free", "topic")},
    "motifs": motifs(),
    "specificity": {d: {"D": round(v["D"], 4), "ci": [round(x, 3) for x in v["D_ci"]]} for d, v in specificity["domains"].items()},
    "habits": {g: {n: {"projects": projects(c, m), **{h: stats[s][m][h] for h in HABITS}} for n, m in ids.items()}
               for g, s, c, ids in (("new", "main", "free", NEW), ("old", "oldmodels", "old", OLD))},
}
DATA.mkdir(exist_ok=True)
(DATA / "results.js").write_text("// Generated by scripts/build_data.py\nconst RESULTS = " + json.dumps(data, indent=1, ensure_ascii=False) + ";\n")
(DATA / "maps.js").write_text("// Generated by scripts/build_data.py. Each point: x, y, model, in a group, topic, title, summary, and an image name or an excerpt\nconst MAPS = "
                              + json.dumps(maps(), ensure_ascii=False, separators=(",", ":")) + ";\n")
print(json.dumps({k: data[k] for k in ("divergence", "hivemind", "specificity", "motifs")}, indent=1))
