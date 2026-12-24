// Remembers how each page last looked on each device, and finds what changed since.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const BASELINES = path.join(process.env.DEVICE_LAB_DATA ?? path.dirname(fileURLToPath(import.meta.url)), 'baselines');
const SHOW = 6;   // most device pairs in one "changed" picture

const safe = s => s.replace(/[^a-z0-9.-]+/gi, '_').replace(/^_+|[_.]+$/g, '').slice(0, 60);
/** One folder for each website, and inside it one for each page and view. */
export function baselineDir(url, o) {
  const view = (o.landscape ? '-landscape' : '') + (o.dark ? '-dark' : '');
  const hash = createHash('sha1').update(url.pathname + url.search).digest('hex').slice(0, 6);
  return path.join(BASELINES, safe(url.host), `${safe(url.pathname) || 'home'}-${hash}${view}`);
}
export const readBaseline = (dir, id) => fs.readFile(path.join(dir, `${id}.jpg`)).catch(() => null);
export async function saveBaseline(dir, id, jpg) {
  await fs.mkdir(dir, { recursive: true });
  const f = path.join(dir, `${id}.jpg`);
  await fs.writeFile(f + '.new', jpg); await fs.rename(f + '.new', f);
}

/** Compares two full-page pictures. Returns null when they look the same. */
export async function difference(browser, before, now) {
  if (before.equals(now)) return null;
  const page = await browser.newPage();
  try {
    return await page.evaluate(async ([a, b]) => {
      const load = async s => createImageBitmap(await (await fetch('data:image/jpeg;base64,' + s)).blob());
      const [A, B] = [await load(a), await load(b)], w = Math.min(A.width, B.width), h = Math.min(A.height, B.height), S = 16, BAND = S * 100;
      const cv = [0, 1].map(() => new OffscreenCanvas(w, BAND).getContext('2d', { willReadFrequently: true }));
      let blocks = 0, top = Infinity, bottom = 0;
      for (let y0 = 0; y0 < h; y0 += BAND) {
        const bh = Math.min(BAND, h - y0);
        const [p, q] = [A, B].map((im, i) => { cv[i].drawImage(im, 0, y0, w, bh, 0, 0, w, bh); return cv[i].getImageData(0, 0, w, bh).data; });
        for (let by = 0; by < bh; by += S) for (let bx = 0; bx < w; bx += S) {
          // Averages 4x4 cells first, so invisible differences in how a picture was smoothed do not count.
          let n = 0;
          for (let cy = by; cy < Math.min(by + S, bh); cy += 4) for (let cx = bx; cx < Math.min(bx + S, w); cx += 4) {
            const t = [0, 0, 0]; let c = 0;
            for (let y = cy; y < Math.min(cy + 4, bh); y++) for (let x = cx; x < Math.min(cx + 4, w); x++) { const i = (y * w + x) * 4; for (let z = 0; z < 3; z++) t[z] += p[i + z] - q[i + z]; c++; }
            if (Math.max(...t.map(Math.abs)) / c > 28) n++;
          }
          if (n >= 2) { blocks++; top = Math.min(top, y0 + by); bottom = Math.max(bottom, y0 + by + S); }
        }
      }
      const taller = B.height - A.height;
      if (!blocks && A.width === B.width && Math.abs(taller) <= 2) return null;
      return { top: blocks ? top : h, bottom: Math.max(bottom, blocks ? 0 : Math.max(A.height, B.height)), taller, percent: Math.max(1, Math.round(blocks * S * S / (w * h) * 100)) };
    }, [before.toString('base64'), now.toString('base64')]);
  } finally { await page.close(); }
}

/** Picture with "before" beside "now" for a few changed devices, starting where the change starts. */
export async function changedSheet(browser, items, file) {
  // One of each kind of device on each page first, then the rest.
  const seen = new Set(), first = [], rest = [];
  for (const it of items) { const k = it.page + it.group; (seen.has(k) ? rest : first).push(it); seen.add(k); }
  const show = [...first, ...rest].slice(0, SHOW);
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const cell = it => {
    const w = it.width > 1000 ? 480 : it.width > 560 ? 300 : 210, k = w / it.width, y = Math.max(0, it.diff.top - 70), h = Math.round(it.height * k);
    const pic = (jpg, t) => `<div><i>${t}</i><div class="p" style="width:${w}px;height:${h}px"><img style="width:${w}px;margin-top:${-y * k}px" src="data:image/jpeg;base64,${jpg.toString('base64')}"></div></div>`;
    return `<figure><figcaption><b>${esc(it.device)}</b> ${esc(it.page)}<br>change starts ${it.diff.top}px down</figcaption><section>${pic(it.before, 'before')}${pic(it.now, 'now')}</section></figure>`;
  };
  const page = await browser.newPage({ viewport: { width: 1500, height: 600 } });
  try {
    await page.setContent(`<style>body{margin:20px;font:14px/1.35 system-ui;background:#dfe4e9;color:#14202b;display:flex;flex-wrap:wrap;gap:26px;align-items:flex-start}figure{margin:0}section{display:flex;gap:8px;margin-top:4px}i{font-style:normal;font-size:12px}.p{overflow:hidden;outline:1px solid #8995a1;background:#fff}img{display:block}</style>${show.map(cell).join('')}`);
    await page.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 75 });
  } finally { await page.close(); }
  return show.length;
}
