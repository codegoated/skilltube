// Element builder, icons and small formatters.
export const $ = (s, r = document) => r.querySelector(s);
export const h = (tag, props, ...kids) => {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'tip') { el.dataset.tip = v; if (!props['aria-label'] && !kids.flat().some((x) => typeof x === 'string')) el.setAttribute('aria-label', v); }
    else if (k in el && !k.startsWith('aria') && k !== 'role' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
};
const ICONS = {
  ai: 'M7 2.5l1.3 3.7L12 7.5 8.3 8.8 7 12.5 5.7 8.8 2 7.5l3.7-1.3L7 2.5ZM12.5 10.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4', auto: 'M9 1.5L3.5 9H8l-1 5.5L12.5 7H8l1-5.5Z', human: 'M8 7.5a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4ZM2.8 14c.5-2.8 2.5-4.3 5.2-4.3s4.7 1.5 5.2 4.3',
  minus: 'M3 8h10', info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 7.5v3.3M8 5.2h.01', stack: 'M8 2l6 3-6 3-6-3 6-3ZM2 8l6 3 6-3M2 11l6 3 6-3', merge: 'M3 3c0 4 5 3 5 7v3.5M13 3c0 4-5 3-5 7M5.8 11.3L8 13.5l2.2-2.2', up2: 'M8 13V3M4 7l4-4 4 4', heart: 'M8 13.5S2 10 2 5.9A3 3 0 0 1 8 4.5a3 3 0 0 1 6 1.4C14 10 8 13.5 8 13.5Z', bug: 'M5 6.5a3 3 0 0 1 6 0v3.5a3 3 0 0 1-6 0V6.5ZM5 8H2.5M13.5 8H11M5.5 5L3.5 3M10.5 5l2-2M5.5 11.5l-2 2M10.5 11.5l2 2', book: 'M3 2.5h4a1.5 1.5 0 0 1 1 1.5v9.5A1.5 1.5 0 0 0 6.5 12H3V2.5ZM13 2.5H9A1.5 1.5 0 0 0 8 4M13 2.5V12H9.5A1.5 1.5 0 0 0 8 13.5', scale: 'M8 2v12M4 14h8M3 4h10M3 4L1.5 9h3L3 4ZM13 4l-1.5 5h3L13 4Z', fit: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10', tidy: 'M2.5 3h4v4h-4zM9.5 3h4v4h-4zM2.5 10h4v3.5h-4zM9.5 10h4v3.5h-4z', undo: 'M3 8a5 5 0 1 0 1.5-3.5L3 6M3 2.5V6h3.5', video: 'M2 4h8.5v8H2zM10.5 7l3.5-2v6l-3.5-2', text: 'M3 4h10M3 8h10M3 12h6', eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6', files: 'M4 1.5h5l3 3V14H4zM9 1.5v3h3',
  plus: 'M8 3v10M3 8h10', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM11 11l3 3', gear: 'M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4', plug: 'M6 1.5v3M10 1.5v3M4 4.5h8V8a4 4 0 0 1-8 0V4.5ZM8 12v2.5',
  down: 'M4 6l4 4 4-4', check: 'M3 8.5l3.5 3.5L13 4.5', x: 'M4 4l8 8M12 4l-8 8', dots: 'M3 8h.01M8 8h.01M13 8h.01', load: 'M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10', install: 'M2.5 9.5v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3M8 2v7.5M5 7l3 3 3-3',
  play: 'M5 3l8 5-8 5V3Z', hand: 'M5.5 8V3.5a1 1 0 0 1 2 0V7M7.5 7V2.5a1 1 0 0 1 2 0V7M9.5 7V3.5a1 1 0 0 1 2 0V10a4 4 0 0 1-4 4c-2 0-2.8-1-3.5-2.2L2.3 9.2a1 1 0 0 1 1.7-1L5.5 10', edit: 'M10.5 2.8l2.7 2.7L5.7 13H3v-2.7l7.5-7.5Z', up: 'M4 10l4-4 4 4', trash: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.5 9h6l.5-9', copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3', folder: 'M2 4.5a1 1 0 0 1 1-1h3l1.5 2H13a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-7Z', warn: 'M8 2.5l6 11H2l6-11ZM8 6.5v3.5M8 12h.01', redo: 'M13 8a5 5 0 1 1-1.5-3.5L13 6M13 2.5V6H9.5', open: 'M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5',
};
export const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', `i i-${n}`); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
export const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const H = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return H ? `${H}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
