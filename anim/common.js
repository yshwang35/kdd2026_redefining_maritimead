/* Shared code for the animated figures: math, local ENU coordinates, a zooming camera,
   SVG drawing helpers, the per-timestamp strip, and a step player with dot navigation.
   Every frame is a pure function of time, so the dots can jump to any step. */
(function () {
  'use strict';
  const R = 6371000, NM = 1852, KN = 0.514444, DEG = Math.PI / 180;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const ph = (u, a, b) => smooth((u - a) / (b - a));      // eased progress of u inside [a, b]
  const lin = (u, a, b) => clamp((u - a) / (b - a));
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const fmt = (v, d = 0) => Number(v).toFixed(d);
  const wrap180 = a => ((a + 540) % 360) - 180;

  function minmax(a) {
    const lo = Math.min(...a), hi = Math.max(...a);
    return a.map(v => (hi > lo ? (v - lo) / (hi - lo) : 0));
  }
  function topK(a, K, allowed) {
    return a.map((v, i) => [v, i]).filter(x => !allowed || allowed(x[1]))
      .sort((x, y) => y[0] - x[0] || x[1] - y[1]).slice(0, K).map(x => x[1]);
  }
  function argmax(a) { let b = 0; a.forEach((v, i) => { if (v > a[b]) b = i; }); return b; }

  /* Local east-north frame (metres) centred on the segment. */
  function prep(seg) {
    const lat0 = mean(seg.lat), lon0 = mean(seg.lon);
    const P = seg.lat.map((la, i) => [
      (seg.lon[i] - lon0) * DEG * Math.cos(lat0 * DEG) * R,
      (la - lat0) * DEG * R]);
    return { P, sog: seg.sog.slice(), cog: seg.cog.slice(), lat0, lon0, T: P.length };
  }
  /* Signed perpendicular distance of b from the line a -> c, and the unit normal (left of a -> c). */
  function pedSigned(a, b, c) {
    const dx = c[0] - a[0], dy = c[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
    const n = [-dy / L, dx / L];
    return { d: (b[0] - a[0]) * n[0] + (b[1] - a[1]) * n[1], n };
  }
  const bearing = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) / DEG + 360) % 360;
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const headingVec = h => [Math.sin(h * DEG), Math.cos(h * DEG)];
  const rot = (v, deg) => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG); return [c * v[0] - s * v[1], s * v[0] + c * v[1]]; };

  /* Position and heading at fractional time tau along a polyline of hourly fixes. */
  function along(P, tau) {
    const n = P.length - 1, t = clamp(tau, 0, n), i = Math.min(Math.floor(t), n - 1), f = t - i;
    return { p: vlerp(P[i], P[i + 1], f), h: bearing(P[i], P[i + 1]) };
  }

  /* Camera: centre (x, y) in metres and view width w in metres. */
  function fit(pts, W, H, pad = 0.12) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = Math.max(x1 - x0, (y1 - y0) * W / H, 1) * (1 + 2 * pad);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w };
  }
  /* Zoom in log scale; the centre moves in step with the width so the target stays in view. */
  function camLerp(c1, c2, t) {
    const e = smooth(t), w = Math.exp(lerp(Math.log(c1.w), Math.log(c2.w), e));
    if (Math.abs(c1.w - c2.w) / Math.max(c1.w, c2.w) < 1e-3) return { x: lerp(c1.x, c2.x, e), y: lerp(c1.y, c2.y, e), w };
    const f = (w - c2.w) / (c1.w - c2.w);
    return { x: c2.x + (c1.x - c2.x) * f, y: c2.y + (c1.y - c2.y) * f, w };
  }
  function proj(cam, W, H) {
    const k = W / cam.w;
    const f = p => [W / 2 + (p[0] - cam.x) * k, H / 2 - (p[1] - cam.y) * k];
    f.k = k; return f;
  }
  function nice(x) {
    const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e;
  }

  /* ---------- SVG string helpers (screen coordinates) ---------- */
  const n2 = v => (Math.round(v * 100) / 100);
  function pl(pts, o = {}) {
    if (pts.length < 2) return '';
    return `<polyline points="${pts.map(p => n2(p[0]) + ',' + n2(p[1])).join(' ')}" fill="none" stroke="${o.c || '#000'}" stroke-width="${o.w || 1.5}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''} stroke-linecap="round" stroke-linejoin="round" opacity="${o.op == null ? 1 : n2(o.op)}"/>`;
  }
  function line(a, b, o = {}) { return pl([a, b], o); }
  function dot(p, r, fill, o = {}) {
    return `<circle cx="${n2(p[0])}" cy="${n2(p[1])}" r="${n2(r)}" fill="${fill}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ''} opacity="${o.op == null ? 1 : n2(o.op)}"/>`;
  }
  function ring(p, r, color, o = {}) {
    return `<circle cx="${n2(p[0])}" cy="${n2(p[1])}" r="${n2(Math.max(r, 0))}" fill="${o.fill || 'none'}" stroke="${color}" stroke-width="${o.w || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''} opacity="${o.op == null ? 1 : n2(o.op)}"/>`;
  }
  function cross(p, r, color, o = {}) {
    const [x, y] = p, w = o.w || 2.6;
    return `<g opacity="${o.op == null ? 1 : n2(o.op)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"><line x1="${n2(x - r)}" y1="${n2(y - r)}" x2="${n2(x + r)}" y2="${n2(y + r)}"/><line x1="${n2(x - r)}" y1="${n2(y + r)}" x2="${n2(x + r)}" y2="${n2(y - r)}"/></g>`;
  }
  function arrow(a, b, color, o = {}) {
    const w = o.w || 1.6, hs = o.head || 7, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1) return '';
    const ux = dx / L, uy = dy / L, bx = b[0] - ux * hs * 0.6, by = b[1] - uy * hs * 0.6;
    const h1 = [b[0] - ux * hs - uy * hs * 0.5, b[1] - uy * hs + ux * hs * 0.5], h2 = [b[0] - ux * hs + uy * hs * 0.5, b[1] - uy * hs - ux * hs * 0.5];
    return `<g opacity="${o.op == null ? 1 : n2(o.op)}"><line x1="${n2(a[0])}" y1="${n2(a[1])}" x2="${n2(bx)}" y2="${n2(by)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/><path d="M${n2(b[0])},${n2(b[1])} L${n2(h1[0])},${n2(h1[1])} L${n2(h2[0])},${n2(h2[1])} Z" fill="${color}"/></g>`;
  }
  function text(p, s, o = {}) {
    return `<text x="${n2(p[0])}" y="${n2(p[1])}" font-size="${o.size || 13}" fill="${o.c || '#1f2430'}" text-anchor="${o.anchor || 'start'}"${o.bold ? ' font-weight="bold"' : ''}${o.italic ? ' font-style="italic"' : ''} opacity="${o.op == null ? 1 : n2(o.op)}"${o.halo ? ' paint-order="stroke" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"' : ''} dominant-baseline="${o.base || 'alphabetic'}">${s}</text>`;
  }
  /* A hull pointing along heading h (degrees clockwise from north). */
  function ship(p, h, size, fill, o = {}) {
    return `<g transform="translate(${n2(p[0])},${n2(p[1])}) rotate(${n2(h)}) scale(${n2(size)})" opacity="${o.op == null ? 1 : n2(o.op)}"><path d="M0,-1 C0.42,-0.58 0.46,0.05 0.42,0.86 L-0.42,0.86 C-0.46,0.05 -0.42,-0.58 0,-1 Z" fill="${fill}" stroke="${o.stroke || 'rgba(0,0,0,.35)'}" stroke-width="${n2((o.sw || 1) / size)}"/></g>`;
  }
  function sea(W, H) { return `<rect x="0" y="0" width="${W}" height="${H}" fill="#eaf5f9"/>`; }
  function grid(cam, W, H, op = 1) {
    const P = proj(cam, W, H), step = nice(cam.w / 5);
    const xL = cam.x - cam.w / 2, xR = cam.x + cam.w / 2, hh = cam.w * H / W / 2, yB = cam.y - hh, yT = cam.y + hh;
    let s = '';
    for (let x = Math.ceil(xL / step) * step; x <= xR; x += step) { const a = P([x, 0])[0]; s += `<line x1="${n2(a)}" y1="0" x2="${n2(a)}" y2="${H}" stroke="#d2e8f0" stroke-width="1" opacity="${op}"/>`; }
    for (let y = Math.ceil(yB / step) * step; y <= yT; y += step) { const b = P([0, y])[1]; s += `<line x1="0" y1="${n2(b)}" x2="${W}" y2="${n2(b)}" stroke="#d2e8f0" stroke-width="1" opacity="${op}"/>`; }
    return s;
  }
  function scalebar(cam, W, H, unit = 'km', o = {}) {
    const k = W / cam.w, m = unit === 'NM' ? NM : 1000;
    const len = nice(cam.w * 0.2 / m), px = len * m * k, x = o.x || 16, y = H - (o.y || 16);
    const lab = (len < 1 && unit === 'km') ? `${fmt(len * 1000)} m` : `${len >= 1 ? fmt(len) : len} ${unit}`;
    return `<g><line x1="${x}" y1="${y}" x2="${n2(x + px)}" y2="${y}" stroke="#1f2430" stroke-width="2"/><line x1="${x}" y1="${y - 5}" x2="${x}" y2="${y + 1}" stroke="#1f2430" stroke-width="2"/><line x1="${n2(x + px)}" y1="${y - 5}" x2="${n2(x + px)}" y2="${y + 1}" stroke="#1f2430" stroke-width="2"/>${text([x + px / 2, y - 7], lab, { size: 12, anchor: 'middle', halo: true })}</g>`;
  }
  function north(W, o = {}) {
    const x = W - (o.x || 22), y = o.y || 24;
    return `<g opacity=".75"><path d="M${x},${y - 12} L${x + 5},${y + 3} L${x},${y} L${x - 5},${y + 3} Z" fill="#1f2430"/>${text([x, y + 15], 'N', { size: 11, anchor: 'middle' })}</g>`;
  }
  /* Width of one text line in the figure font (markup such as subscripts is dropped, so it errs on the wide side). */
  const measureCtx = document.createElement('canvas').getContext('2d'), widthCache = new Map();
  function textWidth(s, size, bold) {
    const key = `${bold ? 1 : 0}|${size}|${s}`;
    if (!widthCache.has(key)) {
      measureCtx.font = `${bold ? 'bold ' : ''}${size}px ${getComputedStyle(document.body).fontFamily}`;
      widthCache.set(key, measureCtx.measureText(String(s).replace(/<[^>]*>/g, '')).width);
    }
    return widthCache.get(key);
  }
  /* A small box of text lines in the map corner. It widens to fit its longest line. */
  function hud(p, lines, o = {}) {
    const lh = o.lh || 17, h = lines.length * lh + 10;
    const need = Math.max(...lines.concat(o.also || []).map(L => textWidth(L.t, L.size || 13, L.bold))) + 20;   // o.also: lines that take turns with these, so the box keeps one width
    const w = Math.min(Math.max(o.w || 190, need), 620 - p[0] - 8);
    let s = `<g opacity="${o.op == null ? 1 : n2(o.op)}"><rect x="${p[0]}" y="${p[1]}" width="${w}" height="${h}" rx="5" fill="#fff" fill-opacity=".92" stroke="#d9dee5"/>`;
    lines.forEach((L, i) => { s += text([p[0] + 9, p[1] + 5 + lh * (i + 0.78)], L.t, { size: L.size || 13, c: L.c, bold: L.bold }); });
    return s + '</g>';
  }
  /* Draw a scene into a round lens at screen point c with radius r. */
  let lensId = 0;
  function lens(c, r, drawScene, cam, o = {}) {
    const id = 'lens' + (lensId++);
    const inner = drawScene(cam, 2 * r, 2 * r);
    return `<g opacity="${o.op == null ? 1 : n2(o.op)}"><defs><clipPath id="${id}"><circle cx="${r}" cy="${r}" r="${r}"/></clipPath></defs><g transform="translate(${n2(c[0] - r)},${n2(c[1] - r)})"><g clip-path="url(#${id})">${sea(2 * r, 2 * r)}${grid(cam, 2 * r, 2 * r)}${inner}</g><circle cx="${r}" cy="${r}" r="${r}" fill="none" stroke="#1f2430" stroke-width="1.5"/>${o.label ? text([r, 2 * r + 15], o.label, { size: 12, anchor: 'middle', halo: true }) : ''}</g></g>`;
  }

  /* ---------- The per-timestamp strip (viewBox 620 x 130) ---------- */
  function strip(cfg) {
    const T = cfg.T || 12, x0 = 70, x1 = 612, cw = (x1 - x0) / T, top = (cfg.bars && cfg.bars.brackets) ? 22 : 6, base = 62;
    let s = cfg.noBg ? '' : `<rect x="0" y="0" width="620" height="130" fill="#fff"/>`;
    const sublab = (y, main, subs, o = {}) => `<text x="${x0 - 10}" y="${y}" font-size="${o.size || 14}" text-anchor="end" fill="${o.c || '#1f2430'}" font-style="italic" opacity="${o.op == null ? 1 : o.op}">${main}<tspan baseline-shift="sub" font-size="${(o.size || 14) * 0.68}">${subs}</tspan></text>`;
    // top row: bars
    if (cfg.bars) {
      const b = cfg.bars, op = b.op == null ? 1 : b.op;
      s += `<g opacity="${n2(op)}">`;
      s += `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="#c9d0d9"/>`;
      s += sublab(base - 22, b.label[0], b.label[1], { size: 15 });
      if (b.unit) s += text([x0 - 10, base - 6], b.unit, { size: 10, anchor: 'end', c: '#5f6673' });
      b.vals.forEach((v, i) => {
        if (v == null) return;
        const pr = b.prog ? b.prog[i] : 1, h = (base - top - 4) * clamp(v) * pr;
        s += `<rect x="${n2(x0 + i * cw + cw * 0.18)}" y="${n2(base - h)}" width="${n2(cw * 0.64)}" height="${n2(h)}" rx="1.5" fill="${b.colors ? b.colors[i] : '#9aa1ad'}"/>`;
        if (b.texts && b.texts[i] != null && pr > 0.6) s += text([x0 + (i + 0.5) * cw, base - h - 3], b.texts[i], { size: 10, anchor: 'middle', c: '#5f6673', op: (pr - 0.6) / 0.4 });
      });
      if (b.ref != null) {
        const y = base - (base - top - 4) * clamp(b.ref.v);
        s += `<line x1="${x0}" y1="${n2(y)}" x2="${x1}" y2="${n2(y)}" stroke="${b.ref.c || '#1f2430'}" stroke-dasharray="5 4" stroke-width="1.3" opacity="${n2(b.ref.op == null ? 1 : b.ref.op)}"/>`;
        if (b.ref.label) s += text([x1 - 2, y - 4], b.ref.label, { size: 11, anchor: 'end', c: b.ref.c || '#1f2430', op: b.ref.op == null ? 1 : b.ref.op, halo: true });
      }
      if (b.brackets) b.brackets.forEach(br => {
        const xa = x0 + br.from * cw + 3, xb = x0 + (br.to + 1) * cw - 3, y = 14;
        s += `<g opacity="${n2(br.op == null ? 1 : br.op)}"><path d="M${n2(xa)},${y + 5} L${n2(xa)},${y} L${n2(xb)},${y} L${n2(xb)},${y + 5}" fill="none" stroke="${br.c}" stroke-width="1.4"/>${text([(xa + xb) / 2, y - 3], br.label, { size: 10.5, anchor: 'middle', c: br.c, halo: true })}</g>`;
      });
      s += '</g>';
    }
    // label rows
    const rows = cfg.rows || [];
    rows.forEach((r, k) => {
      const y = 70 + k * 20, op = r.op == null ? 1 : r.op;
      s += `<g opacity="${n2(op)}">` + sublab(y + 12.5, r.label[0], r.label[1], { size: 14 });
      if (r.note) s += text([x0 - 10, y + 24], '', {});
      for (let i = 0; i < T; i++) {
        const v = r.vals[i], pr = r.prog ? r.prog[i] : 1, on = v === 1 && pr > 0;
        const fill = on ? (r.color || '#d7261e') : '#eef1f4';
        s += `<rect x="${n2(x0 + i * cw + 1.5)}" y="${y}" width="${n2(cw - 3)}" height="16" rx="2" fill="#eef1f4"/>`;
        if (on) s += `<rect x="${n2(x0 + i * cw + 1.5)}" y="${y}" width="${n2(cw - 3)}" height="16" rx="2" fill="${fill}" opacity="${n2(pr)}"/>`;
        if (v != null && pr > 0) s += text([x0 + (i + 0.5) * cw, y + 12.2], String(v), { size: 11, anchor: 'middle', c: on && pr > 0.5 ? '#fff' : '#5f6673', op: Math.min(1, pr * 1.5) });
      }
      if (r.side) s += text([x1 + 2, y + 12], '', {});
      s += '</g>';
    });
    // time axis
    if (cfg.noAxis) return s;
    const ty = rows.length ? 70 + rows.length * 20 + 10 : base + 16;
    for (let i = 0; i < T; i++) {
      const hi = cfg.hi && cfg.hi.includes(i);
      s += text([x0 + (i + 0.5) * cw, ty], String(i), { size: 11, anchor: 'middle', c: hi ? '#d7261e' : '#9aa1ad', bold: hi });
    }
    s += text([x0 - 10, ty], 't', { size: 12, anchor: 'end', c: '#9aa1ad', italic: true });
    if (cfg.cursor != null) {
      const x = x0 + (cfg.cursor + 0.5) * cw;
      s += `<line x1="${n2(x)}" y1="${top}" x2="${n2(x)}" y2="${ty - 10}" stroke="#173f5f" stroke-width="1.2" stroke-dasharray="3 3" opacity=".6"/>`;
    }
    return s;
  }

  /* ---------- Step player ---------- */
  const ICON = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15.5 5 8.5 12l7 7 1.4-1.4L11.3 12l5.6-5.6z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M8.5 5 7.1 6.4l5.6 5.6-5.6 5.6L8.5 19l7-7z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
  };
  function tex(s) {
    try { return window.katex ? katex.renderToString(s, { displayMode: true, throwOnError: false }) : `<code>${s}</code>`; }
    catch (e) { return `<code>${s}</code>`; }
  }
  function player(opt) {
    const steps = opt.steps, starts = []; let total = 0;
    steps.forEach(s => { starts.push(total); total += s.dur; });
    const box = document.getElementById('steps'), ctr = document.getElementById('controls'), prog = document.querySelector('.progress i');
    const els = steps.map((s, i) => {
      const d = document.createElement('div'); d.className = 'step';
      d.innerHTML = `<div class="kicker">Step ${i + 1} of ${steps.length} &middot; ${s.kicker}</div><h3>${s.title}</h3>${s.html || ''}${(s.eq || []).map(e => `<div class="eq">${tex(e)}</div>`).join('')}${s.note ? `<div class="note">${s.note}</div>` : ''}`;
      box.appendChild(d); return d;
    });
    const mk = (cls, html, label) => { const b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls; b.innerHTML = html; b.setAttribute('aria-label', label); return b; };
    const bPrev = mk('', ICON.prev, 'Previous step'), bNext = mk('', ICON.next, 'Next step'), bPlay = mk('', ICON.pause, 'Pause');
    const dotsBox = document.createElement('div'); dotsBox.className = 'dots';
    const dots = steps.map((s, i) => { const b = mk('', `<i></i><span>${s.kicker}</span>`, `Step ${i + 1}: ${s.kicker}`); b.onclick = () => jump(i); dotsBox.appendChild(b); return b; });
    ctr.append(bPrev, dotsBox, bNext, bPlay);
    let t = 0, playing = false, userPaused = false, visible = false, last = null, cur = -1, dirty = true;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function stepAt(x) { let i = steps.length - 1; while (i > 0 && x < starts[i]) i--; return i; }
    function setPlaying(p) { playing = p; bPlay.innerHTML = p ? ICON.pause : ICON.play; bPlay.setAttribute('aria-label', p ? 'Pause' : 'Play'); }
    function jump(i) { i = (i + steps.length) % steps.length; t = starts[i] + 1e-3; dirty = true; if (!userPaused && !reduce) setPlaying(true); }
    bPrev.onclick = () => jump(stepAt(t) - 1);
    bNext.onclick = () => jump(stepAt(t) + 1);
    bPlay.onclick = () => { userPaused = playing; setPlaying(!playing); };
    document.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') jump(stepAt(t) + 1);
      else if (e.key === 'ArrowLeft') jump(stepAt(t) - 1);
      else if (e.key === ' ') { e.preventDefault(); bPlay.click(); }
    });
    function draw() {
      const i = stepAt(t);
      if (i !== cur) { els.forEach((e, k) => e.classList.toggle('on', k === i)); dots.forEach((d, k) => d.classList.toggle('on', k === i)); cur = i; }
      const te = t - starts[i];
      opt.render({ i, te, u: te / steps[i].dur, dur: steps[i].dur, t });
      if (prog) prog.style.width = (100 * t / total).toFixed(2) + '%';
    }
    function frame(now) {
      if (playing) {
        if (last != null) { t += Math.min(0.1, (now - last) / 1000); if (t >= total) t -= total; }
        last = now; dirty = true;
      } else last = null;
      if (dirty) { draw(); dirty = false; }
      requestAnimationFrame(frame);
    }
    window.addEventListener('resize', () => { dirty = true; });
    if (reduce) { t = starts[0] + steps[0].dur * 0.999; }
    setPlaying(false);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => {
        es.forEach(en => {
          visible = en.isIntersecting && en.intersectionRatio > 0.3;
          if (!reduce && !userPaused) setPlaying(visible);
        });
      }, { threshold: [0, 0.3, 0.6] }).observe(document.querySelector('.fig'));
    } else if (!reduce) setPlaying(true);
    requestAnimationFrame(frame);
    const api = { jump, redraw: () => { dirty = true; } };
    window.__player = api;   // used by the screenshot checks
    window.__seek = x => { t = x; dirty = true; draw(); };
    window.__starts = starts;
    return api;
  }

  /* Tell the embedding page the figure's height-to-width ratio (it changes on phones). */
  function reportSize() {
    const f = document.querySelector('.fig'); if (!f || window.parent === window) return;
    const r = f.offsetHeight / Math.max(1, f.offsetWidth);
    try { window.parent.postMessage({ type: 'ais-fig-size', ratio: r }, '*'); } catch (e) { /* ignore */ }
  }
  window.addEventListener('load', reportSize);
  window.addEventListener('resize', reportSize);

  window.AIS = {
    R, NM, KN, DEG, clamp, smooth, lerp, ph, lin, mean, fmt, wrap180, minmax, topK, argmax,
    prep, pedSigned, bearing, add, sub, dist, vlerp, headingVec, rot, along,
    fit, camLerp, proj, nice, pl, line, dot, ring, cross, arrow, text, ship, sea, grid, scalebar, north, hud, lens,
    strip, player, tex
  };
})();
