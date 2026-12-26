/* Writes the chalk text of a new screen stroke by stroke, over the real text. */
(function () {
  'use strict';

  const { ascent, descent, letters } = window.CHALK;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs) => {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };
  let count = 0;

  /* Where each letter stands, in the units of the view. */
  function measure(span, view, scale) {
    const base = view.getBoundingClientRect(), size = parseFloat(getComputedStyle(span).fontSize), list = [];
    const node = span.firstChild, range = document.createRange();
    [...node.data].forEach((char, i) => {
      if (!char.trim()) return;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      const top = (r.top - base.top) / scale, height = r.height / scale;
      list.push({ char, size, x: (r.left - base.left) / scale, y: top + (height - (ascent + descent) * size) / 2 + ascent * size });
    });
    return list;
  }

  function writeText(view, svg, spans, start, limit) {
    const scale = view.getBoundingClientRect().width / view.offsetWidth;
    const color = getComputedStyle(spans[0]).color;
    const plan = [];
    let at = 0;
    for (const span of spans) {
      const chars = measure(span, view, scale);
      if (chars.some((c) => !letters[c.char])) continue;     // A sign without strokes keeps the plain text.
      span.classList.add('drawn');
      for (const c of chars) {
        const [outline, strokes] = letters[c.char], id = `ink${count += 1}`, k = c.size / 1000;
        const g = el('g', { transform: `translate(${c.x} ${c.y}) scale(${k})`, fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
        const clip = el('clipPath', { id });
        clip.append(el('path', { d: outline }));
        const pen = el('g', { 'clip-path': `url(#${id})` });
        g.append(clip, pen);
        strokes.forEach(([width, d], n) => {
          const path = el('path', { d, 'stroke-width': width, visibility: 'hidden' });
          pen.append(path);
          const length = Math.max(20, path.getTotalLength());
          plan.push({ path, length, from: at += n ? 90 : 60, to: at += length, last: n === strokes.length - 1 && { g, outline, color } });
        });
        svg.append(g);
      }
      at += 160;
    }
    // A hand writes long text faster, so the family never waits for the board.
    const speed = Math.max(1.5, at / limit);
    return plan.map((s) => ({ ...s, from: start + s.from / speed, to: start + s.to / speed }));
  }

  window.writeChalk = function (view) {
    const svg = el('svg', { class: 'chalk-layer', 'aria-hidden': 'true' });
    view.append(svg);
    let plan = [], start = 250;
    for (const h of view.querySelectorAll('h1')) {
      const spans = [...h.querySelectorAll('.write, .word')].filter((s) => s.childNodes.length === 1 && s.firstChild.nodeType === 3);
      if (!spans.length) continue;
      const part = writeText(view, svg, spans, start, h.closest('.sentence') ? 3400 : 1500);
      if (!part.length) continue;
      plan = plan.concat(part);
      start = part[part.length - 1].to + 100;
    }
    if (!plan.length) return svg.remove();

    const t0 = performance.now();
    let next = 0;

    function frame(now) {
      if (!svg.isConnected) return;
      const t = now - t0;
      while (next < plan.length && plan[next].from <= t) {
        const s = plan[next];
        const done = Math.min(1, (t - s.from) / (s.to - s.from));
        s.path.setAttribute('visibility', 'visible');
        if (done < 1) {
          s.path.setAttribute('stroke-dasharray', `${done * s.length} 99999`);
          break;
        }
        s.path.removeAttribute('stroke-dasharray');
        if (s.last) {
          // The strokes cover almost all of the letter. The outline fills the last corners.
          s.last.g.replaceChildren(el('path', { d: s.last.outline, fill: s.last.color, stroke: 'none' }));
        }
        next += 1;
      }
      if (next < plan.length) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };
})();
