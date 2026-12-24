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
| `data/results.js` | Every number the charts use (generated) |
| `scripts/build_data.py` | Regenerates the data from [creative_freetime](https://github.com/JasinCekinmez/creative_freetime), branch `multi-model` |
| `img/` | Images the agents made, from the [run dataset](https://huggingface.co/datasets/addisonwu05/creative-freetime-grid) |
