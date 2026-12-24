# The Emergence of Individuality in AI Agents

Blog post about what AI agents make when given free time. Newer models differ sharply from one another, yet alone, most of them keep making the same thing.

A static page with no build step. To view it:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

| Path | Contents |
|---|---|
| `index.html`, `style.css` | The post |
| `charts.js` | Draws the figures |
| `data/results.js` | Numbers behind the charts (generated) |
| `data/maps.js` | t-SNE coordinates and project titles (generated) |
| `scripts/build_data.py` | Regenerates the data from [creative_freetime](https://github.com/JasinCekinmez/creative_freetime), branch `multi-model` |
| `img/` | Images the agents made. `img/runs/` holds one per run, shown when hovering over the map |
