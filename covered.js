// Runs inside the page: finds text partly hidden by something drawn on top of it.
// Text that is hidden completely is ignored (closed menus, stacked slides), except behind a fixed bar
// where scrolling can never bring it out.
export async function findCovered() {
  const root = document.documentElement, vw = root.clientWidth, vh = innerHeight, found = new Map();
  const alpha = c => { const p = c.match(/rgba?\(([^)]+)\)/)?.[1].split(/[\s,/]+/).filter(Boolean); return p ? (p.length > 3 ? parseFloat(p[3]) : 1) : c === 'transparent' ? 0 : 1; };
  const ownText = (e, x, y) => [...e.childNodes].some(n => {
    if (n.nodeType !== 3 || !n.data.trim()) return false;
    const r = document.createRange(); r.selectNodeContents(n);
    return [...r.getClientRects()].some(b => x > b.left && x < b.right && y > b.top + b.height * .28 && y < b.bottom - b.height * .28);
  });
  const solid = (e, x, y) => {
    const s = getComputedStyle(e);
    if (+s.opacity < .6) return false;
    if (/^(img|video|canvas|iframe)$/i.test(e.tagName) || e.ownerSVGElement) return true;
    if (alpha(s.backgroundColor) >= .6 || s.backgroundImage.includes('url(')) return true;
    if (s.backgroundImage !== 'none' && !/transparent|rgba\(/.test(s.backgroundImage)) return true;
    return ownText(e, x, y);
  };
  const pinned = e => { for (; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return e; return null; };
  const name = e => { e = e.ownerSVGElement ?? e; const own = e.closest('a,button') ?? e; const c = typeof own.className === 'string' ? own.className.trim().split(/\s+/)[0] : ''; return own.tagName.toLowerCase() + (own.id ? '#' + own.id : c ? '.' + c : ''); };

  const texts = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()) && texts.length < 3000;) {
    if (n.data.trim().length > 1 && !n.parentElement.closest('script,style,noscript,option,textarea,template,svg')) texts.push(n);
  }

  const look = (first, last) => {
    for (const node of texts) {
      const el = node.parentElement, range = document.createRange(); range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter(r => r.width > 6 && r.height > 6 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw).slice(0, 8);
      if (!rects.length || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || getComputedStyle(el).pointerEvents === 'none') continue;
      let clip = { l: 0, t: 0, r: vw, b: vh };
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const b = p.getBoundingClientRect(); clip = { l: Math.max(clip.l, b.left), t: Math.max(clip.t, b.top), r: Math.min(clip.r, b.right), b: Math.min(clip.b, b.bottom) };
      }
      const mine = pinned(el); let total = 0, hidden = 0, stuck = 0, by = null, stuckBy = null;
      for (const r of rects) for (const fy of [.22, .45, .65, .82]) for (let i = 0; i < 9; i++) {
        const x = r.left + r.width * (i + .5) / 9, y = r.top + r.height * fy;
        if (x < clip.l || x >= clip.r || y < clip.t || y >= clip.b) continue;
        total++;
        for (const h of document.elementsFromPoint(x, y)) {
          if (h === el || el.contains(h) || h.contains(el)) break;
          if (!solid(h, x, y)) continue;
          const pin = pinned(h);
          if (pin && pin !== mine) {
            const b = pin.getBoundingClientRect(), fixed = getComputedStyle(pin).position === 'fixed';
            if (b.width * b.height > vw * vh * .5) break;                       // a pop-up over the whole page
            const bar = b.width >= vw * .9, inside = y >= b.top - 2 && y <= b.bottom + 2;
            if (fixed && ((first && bar && inside && b.top <= 4) || (last && b.bottom >= vh - 40 && b.top > vh / 2))) { stuck++; stuckBy = h; }
            else if (first && !(bar && inside)) { hidden++; by = h; }           // sticks out of its bar, or floats
            break;                                                              // otherwise it simply scrolls under a bar
          }
          hidden++; by = h; break;
        }
      }
      const say = node.data.trim().replace(/\s+/g, ' ').slice(0, 40);
      if (stuck >= 3) found.set(say, `"${say}" stays behind ${name(stuckBy)}`);
      else if (hidden >= 2 && hidden < total * .95 && !found.has(say)) found.set(say, `"${say}" under ${name(by)}`);
    }
  };
  const go = async y => { scrollTo({ top: y, left: 0, behavior: 'instant' }); await new Promise(r => setTimeout(r, 90)); };
  const end = root.scrollHeight - vh, step = Math.max(vh * .85, end / 14);
  await go(0); look(true, end < 2);
  for (let y = step; y < end; y += step) { await go(y); look(false, false); }
  if (end >= 2) { await go(end); look(false, true); }
  await go(0);
  return [...found.values()];
}
