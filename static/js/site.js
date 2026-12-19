/* Interactive parts of the project page: the results table, the rarity recall slider,
   the BibTeX copy button, math rendering, and iframe sizing for the animated figures. */
(function () {
  'use strict';

  /* Table 6 of the paper: timestamp-level detection at a 5% anomaly ratio.
     Each row: [AUROC, AUPRC, Best F1] for A1 T=12, A1 T=24, A2 T=12, A2 T=24, A3 T=12, A3 T=24. */
  const GROUPS = [
    ['Classical', [
      ['LOF', [[50.16, 2.41, 4.78], [50.13, 2.40, 4.69], [83.88, 12.63, 20.47], [78.10, 10.39, 18.79], [55.67, 2.77, 5.53], [54.39, 1.29, 2.71]]],
      ['OCSVM', [[49.42, 2.31, 4.80], [47.33, 2.14, 4.63], [79.74, 18.13, 27.19], [82.88, 20.66, 29.68], [49.45, 2.20, 4.46], [49.49, 1.07, 2.31]]],
      ['IForest', [[49.71, 2.32, 4.86], [48.34, 2.20, 4.65], [85.52, 10.19, 19.93], [88.81, 13.51, 23.22], [52.44, 2.35, 4.78], [51.38, 1.13, 2.44]]]]],
    ['Time-series anomaly detection', [
      ['LSTM-VAE', [[49.60, 2.33, 4.79], [47.52, 2.16, 4.64], [90.96, 19.55, 31.35], [93.36, 23.11, 34.56], [64.13, 4.67, 11.04], [62.38, 1.97, 5.11]]],
      ['OmniAnomaly', [[45.63, 2.12, 4.75], [44.13, 1.98, 4.61], [93.07, 20.76, 31.35], [94.70, 25.53, 34.80], [54.69, 3.00, 5.67], [55.59, 1.46, 3.41]]],
      ['USAD', [[49.84, 2.35, 4.79], [48.48, 2.19, 4.65], [81.81, 14.57, 20.21], [83.68, 16.75, 22.77], [50.09, 2.24, 4.48], [50.81, 1.12, 2.38]]],
      ['TranAD', [[49.33, 2.36, 4.80], [48.41, 2.24, 4.66], [72.74, 9.65, 14.24], [78.42, 11.83, 16.54], [50.63, 2.30, 4.59], [52.11, 1.18, 2.51]]],
      ['Anomaly Transformer', [[51.49, 2.48, 4.99], [51.75, 2.39, 4.89], [54.74, 6.94, 16.86], [40.56, 4.29, 9.39], [75.42, 7.88, 16.12], [49.88, 1.09, 2.30]]]]],
    ['Forecasting (prediction-error score)', [
      ['LSTM', [[54.42, 2.80, 5.76], [53.09, 2.58, 5.19], [92.95, 26.35, 36.60], [92.15, 22.13, 32.48], [66.07, 4.57, 10.98], [66.59, 2.47, 6.71]]],
      ['VanillaTransformer', [[54.34, 2.80, 5.79], [53.46, 2.60, 5.27], [94.39, 28.84, 38.85], [92.64, 23.60, 33.56], [66.77, 4.84, 12.14], [66.26, 2.47, 6.89]]],
      ['Informer', [[54.59, 2.83, 5.81], [53.25, 2.60, 5.25], [91.91, 25.45, 35.87], [91.84, 22.14, 32.27], [65.45, 4.49, 10.91], [66.13, 2.43, 6.70]]],
      ['Autoformer', [[50.55, 2.58, 5.22], [49.41, 2.33, 4.84], [65.30, 7.61, 13.15], [76.62, 12.86, 19.44], [49.32, 2.39, 4.86], [48.75, 1.12, 2.39]]],
      ['FEDformer', [[50.84, 2.61, 5.23], [49.53, 2.34, 4.87], [58.72, 5.50, 9.84], [71.34, 11.24, 17.38], [48.40, 2.33, 4.85], [49.14, 1.14, 2.41]]],
      ['Pyraformer', [[51.34, 2.62, 5.32], [51.33, 2.47, 4.96], [83.70, 12.26, 22.47], [88.84, 17.60, 28.65], [57.46, 3.03, 6.59], [58.36, 1.55, 3.63]]],
      ['PatchTST', [[46.25, 2.31, 5.09], [46.73, 2.19, 4.76], [86.42, 8.93, 19.44], [89.03, 10.51, 21.98], [54.54, 2.62, 6.16], [56.60, 1.41, 3.39]]],
      ['DLinear', [[48.75, 2.48, 5.19], [50.34, 2.44, 4.92], [66.11, 5.28, 12.08], [64.94, 4.22, 9.62], [63.73, 3.37, 8.38], [56.56, 1.35, 3.38]]]]]
  ];
  const METRICS = ['AUROC', 'AUPRC', 'Best F1'];

  function buildResults(metric) {
    const tb = document.querySelector('#results-table tbody');
    if (!tb) return;
    const all = GROUPS.flatMap(g => g[1]);
    // Best and second-best distinct values per column, as in the paper.
    const marks = [0, 1, 2, 3, 4, 5].map(c => {
      const vals = [...new Set(all.map(r => r[1][c][metric]))].sort((a, b) => b - a);
      return { best: vals[0], second: vals[1] };
    });
    let h = '';
    GROUPS.forEach(([name, rows]) => {
      h += `<tr class="group"><td colspan="7">${name}</td></tr>`;
      rows.forEach(([model, cells]) => {
        h += `<tr><td>${model}</td>` + cells.map((c, j) => {
          const v = c[metric], cls = [j % 2 === 0 ? 'sep' : ''];
          if (v === marks[j].best) cls.push('best'); else if (v === marks[j].second) cls.push('second');
          if (metric === 0 && v < 52) cls.push('lo');
          return `<td class="${cls.join(' ')}">${v.toFixed(2)}</td>`;
        }).join('') + '</tr>';
      });
    });
    tb.innerHTML = h;
    const cap = document.getElementById('results-metric');
    if (cap) cap.textContent = METRICS[metric];
  }
  function initResults() {
    const tabs = document.querySelectorAll('.metric-tabs button');
    tabs.forEach((b, i) => b.addEventListener('click', () => {
      tabs.forEach(x => x.classList.toggle('on', x === b));
      tabs.forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      buildResults(i);
    }));
    buildResults(0);
  }

  /* Table 5 of the paper: recall of equation-grounded anomalies when the top p% rarest timestamps are flagged. */
  const RECALL = {
    p: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
    A1: [3.31, 6.01, 8.89, 13.23, 18.36, 23.84, 28.71, 34.14, 38.74, 44.40],
    A2: [22.96, 47.82, 69.78, 83.54, 91.33, 96.31, 98.48, 99.36, 99.80, 99.85],
    A3: [4.42, 10.36, 16.57, 23.11, 31.12, 39.02, 46.81, 54.04, 60.06, 65.21]
  };
  function initRecall() {
    const box = document.getElementById('recall');
    if (!box) return;
    const input = box.querySelector('input'), out = box.querySelector('.pval'), msg = box.querySelector('.msg');
    const upd = () => {
      const i = Number(input.value), p = RECALL.p[i];
      out.textContent = p + '%';
      ['A1', 'A2', 'A3'].forEach(k => {
        const v = RECALL[k][i];
        box.querySelector(`.bar.${k}`).style.width = v + '%';
        box.querySelector(`.val.${k}`).textContent = v.toFixed(1) + '%';
      });
      msg.innerHTML = `Flagging the rarest <b>${p}%</b> of timestamps catches <b>${RECALL.A1[i].toFixed(1)}%</b> of position spikes (A1) and <b>${RECALL.A3[i].toFixed(1)}%</b> of close approaches (A3).`;
      input.setAttribute('aria-valuetext', p + ' percent');
    };
    input.addEventListener('input', upd);
    upd();
  }

  function initCopy() {
    document.querySelectorAll('.copy-btn').forEach(b => b.addEventListener('click', () => {
      const code = b.parentElement.querySelector('code').innerText;
      const done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, () => {});
      else { const r = document.createRange(); r.selectNodeContents(b.parentElement.querySelector('code')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    }));
  }

  /* The animated figures report their height-to-width ratio, which grows on phones. */
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d.type !== 'ais-fig-size' || !(d.ratio > 0)) return;
    document.querySelectorAll('.anim-box iframe').forEach(f => {
      if (f.contentWindow === e.source) f.parentElement.style.aspectRatio = `1000 / ${Math.round(1000 * d.ratio)}`;
    });
  });

  function initMath() {
    if (window.renderMathInElement) {
      renderMathInElement(document.body, {
        delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
        throwOnError: false
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => { initResults(); initRecall(); initCopy(); initMath(); });
})();
