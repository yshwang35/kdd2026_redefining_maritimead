# Project page: Redefining Maritime Anomaly Detection via Equation-Grounded Synthetic Anomalies

Project page for the KDD 2026 paper (AI for Science Track, Oral): https://yshwang35.github.io/kdd2026_redefining_maritimead/

- Paper: https://arxiv.org/abs/2606.29721
- Code and data: https://github.com/snudial/open-maritime-anomaly-detection

The page is static HTML. It needs no build step and is served as is by GitHub Pages.

## Layout

```
index.html                 the page
static/css/site.css        page styles (Bulma 0.9.4 from a CDN underneath)
static/js/site.js          results table, recall slider, BibTeX copy, iframe sizing, math rendering
static/images/             figures from the paper
anim/teaser.html           animated Figure 1 (rarity-based versus equation-grounded labels)
anim/a1.html               A1 unexpected AIS activity, step by step
anim/a2.html               A2 route deviation, step by step
anim/a3.html               A3 close approach, step by step
anim/common.js, common.css shared drawing helpers and the step player
anim/data.js               the OMTAD segments used by the animations
```

## Animations

Each animation is a standalone HTML file embedded in `index.html` with an `<iframe>`.
They draw SVG with plain JavaScript and use KaTeX for equations. There are no other dependencies.

- The A1, A2 and A3 figures have six steps each. The dots jump to a step, the arrow keys move between steps, and play/pause toggles autoplay. Playback starts when the figure scrolls into view and stays off when the reader prefers reduced motion.
- On narrow screens (container width 620 px or less) the side panel moves under the map. Each frame reports its height-to-width ratio to the page with `postMessage`, and the page sizes the iframe to match.
- The trajectories are real cargo segments from OMTAD (T = 12, hourly). The A1 and A2 scores are the Qwen3-8B outputs for those segments. The A3 score profile is illustrative.
- The anomalies are synthesized in the browser with the equations from the paper (θ_p = 3 for A1, θ_v = θ_h = 2 for A2, the DANGEROUS DCPA band for A3).

## Local preview

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` from disk also works, but some browsers block the iframes from reporting their height.

## Credits

The page layout follows [Nerfies](https://github.com/nerfies/nerfies.github.io), licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The trajectories come from OMTAD (Masek et al., 2021).
