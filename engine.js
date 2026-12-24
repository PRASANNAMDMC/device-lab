import * as pw from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickDevices, resolveBrowser, profile, BROWSERS } from './devices.js';
import { findCovered } from './covered.js';
import { baselineDir, readBaseline, saveBaseline, difference, changedSheet } from './compare.js';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const RUNS = path.join(process.env.DEVICE_LAB_DATA ?? ROOT, 'runs');
const LOCALE = process.env.DEVICE_LAB_LOCALE ?? Intl.DateTimeFormat().resolvedOptions().locale;   // the visitor's language
const KEEP_RUNS = 40, PARALLEL = 3, MAX_COMPARE = 12_000;

export function cleanUrl(raw) {
  let s = String(raw ?? '').trim();
  if (!s) throw new Error('Enter a website address.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (/^(localhost|127\.|\[::1\]|192\.168\.|10\.)/i.test(s) ? 'http://' : 'https://') + s;
  let u; try { u = new URL(s); } catch { throw new Error('That is not a valid website address.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses can be tested.');
  return u;
}

let versions;
async function getVersions() {
  if (versions) return versions;
  const major = async n => { const b = await pw[n].launch(); const v = b.version().split('.')[0]; await b.close(); return v; };
  const [chromium, firefox] = await Promise.all([major('chromium'), major('firefox')]);
  return versions = { chromium, firefox };
}

async function launch(p, headless) {
  if (p.channel) {
    try { return await pw.chromium.launch({ channel: p.channel, headless }); } catch { /* not installed: use bundled Chromium */ }
  }
  return pw[p.engine].launch({ headless });
}

function contextOptions(device, p, url, o) {
  const touch = !['windows', 'mac'].includes(device.os);
  const turn = touch && o.landscape;
  const [w, h] = turn ? [device.h, device.w] : [device.w, device.h];
  const bars = turn ? Math.min(device.bars, 80) : device.bars;
  return {
    viewport: { width: w, height: h - bars }, screen: { width: w, height: h },
    deviceScaleFactor: device.dpr, userAgent: p.userAgent, hasTouch: touch,
    ...(p.engine === 'firefox' ? {} : { isMobile: touch }),   // Firefox has no mobile mode in Playwright
    colorScheme: o.dark ? 'dark' : 'light', locale: LOCALE,
    ignoreHTTPSErrors: ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
  };
}

async function slowDown(page, p, o) {
  if (!o.slow || p.engine !== 'chromium') return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 });
}

// Runs inside the page.
function inspect({ touch, ios, width }) {
  const out = [];
  const root = document.documentElement;
  const add = (level, code, text, where = []) => out.push({ level, code, text, where });
  const label = e => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(c => '.' + c).join('') : '';
    const t = (e.innerText || e.getAttribute('aria-label') || e.alt || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + cls + (t ? ` "${t}"` : '');
  };
  const visible = e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0;
  };
  const uniq = els => [...new Set(els.map(label))].slice(0, 5);

  if (touch && !document.querySelector('meta[name=viewport]'))
    add('problem', 'no-viewport', 'The page has no mobile viewport tag, so phones show a shrunken desktop page.');

  const clips = e => getComputedStyle(e).overflowX !== 'visible';
  const locked = [root, document.body].some(e => e && ['hidden', 'clip'].includes(getComputedStyle(e).overflowX));
  const limit = root.clientWidth, extra = root.scrollWidth - limit;
  if (extra > 1 && !locked) {
    const wide = [...document.body.querySelectorAll('*')].filter(e => {
      if (!visible(e) || e.getBoundingClientRect().right + scrollX <= limit + 1) return false;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (clips(p)) return false;
      return true;
    });
    add('problem', 'sideways-scroll', `The page scrolls sideways by ${extra}px.`, uniq(wide.filter(e => !wide.includes(e.parentElement))));
  }

  const broken = [...document.images].filter(i => i.complete && !i.naturalWidth && (i.currentSrc || i.src) && visible(i));
  if (broken.length) add('problem', 'broken-image', `${broken.length} image(s) did not load.`, broken.slice(0, 5).map(i => (i.currentSrc || i.src).slice(0, 120)));

  if (touch) {
    const small = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,[role=button]')].filter(e => {
      if (!visible(e) || (e.tagName === 'A' && getComputedStyle(e).display === 'inline')) return false; // links inside sentences are fine
      if (e.closest('label')) return false;
      const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24;
    });
    if (small.length) add('warning', 'small-tap', `${small.length} button(s) or link(s) are smaller than 24px and hard to tap.`, uniq(small));
  }
  const tiny = [...document.querySelectorAll('body *')].filter(e =>
    [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim().length > 2) && parseFloat(getComputedStyle(e).fontSize) < 11 && visible(e));
  if (tiny.length) add('warning', 'tiny-text', `${tiny.length} piece(s) of text are smaller than 11px.`, uniq(tiny));
  if (ios) {
    const z = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=submit]):not([type=button]),select,textarea')]
      .filter(e => visible(e) && parseFloat(getComputedStyle(e).fontSize) < 16);
    if (z.length) add('warning', 'ios-zoom', `${z.length} form box(es) use text under 16px, so an iPhone zooms in when tapped.`, uniq(z));
  }
  return out;
}

// Runs inside the page: draws a numbered line where each visible screen ends, for the full-page picture.
function markScreens(h) {
  const root = document.documentElement, total = root.scrollHeight, w = root.clientWidth;
  const size = Math.max(12, Math.round(w / 90)), top0 = root.getBoundingClientRect().top + scrollY;
  const fixed = getComputedStyle(root).position === 'static' ? 0 : top0;
  for (let n = 1; n * h < total - 4; n++) {
    const line = document.createElement('div'), tag = document.createElement('span');
    line.style.cssText = `all:initial;position:absolute;left:0;top:${n * h - fixed - 2}px;width:${w}px;height:0;border-top:3px dashed #e6007e;z-index:2147483647;pointer-events:none`;
    tag.style.cssText = `all:initial;position:absolute;right:0;bottom:3px;background:#e6007e;color:#fff;font:700 ${size}px/1.5 system-ui,sans-serif;padding:0 .6em;white-space:nowrap`;
    tag.textContent = n === 1 ? 'First screen ends here' : `Screen ${n} ends`;
    line.append(tag); root.append(line);
  }
}

/** A file that was blocked or never got an answer. Files the page itself stopped loading are normal, so they do not count. */
export function deadFile(request) {
  const why = request.failure()?.errorText ?? '';
  if (request.resourceType() === 'document' || !/^https?:/.test(request.url()) || /abort|cancel/i.test(why)) return null;
  return `blocked or no answer: ${request.url().slice(0, 140)}`;
}

async function testOne(browser, target, url, o, dir, compare) {
  const { device, p } = target, started = Date.now();
  const res = { id: target.id, device: device.id, deviceName: device.name, group: device.group, browser: target.browser.name, engine: p.engine, issues: [] };
  const ctxOpts = contextOptions(device, p, url, o);
  res.width = ctxOpts.viewport.width; res.height = ctxOpts.viewport.height;
  const ctx = await browser.newContext(ctxOpts);
  const errors = new Set(), failed = new Set();
  try {
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.add(String(e.message).split('\n')[0].slice(0, 200)));
    page.on('response', r => { if (r.status() >= 400 && r.request().resourceType() !== 'document') failed.add(`${r.status()} ${r.url().slice(0, 140)}`); });
    page.on('requestfailed', r => { const f = deadFile(r); if (f) failed.add(f); });
    await slowDown(page, p, o);
    const t = Date.now();
    const reply = await page.goto(url.href, { waitUntil: 'load', timeout: 45_000 });
    res.loadMs = Date.now() - t; res.finalUrl = page.url(); res.title = await page.title();
    if (reply && reply.status() >= 400) res.issues.push({ level: 'problem', code: 'http', text: `The site answered with error ${reply.status()}.`, where: [] });
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    // Scroll through once so lazy images and scroll-in sections appear.
    await page.evaluate(async () => {
      for (let i = 0; i < 20; i++) {
        const before = scrollY; scrollBy({ top: innerHeight * .8, behavior: 'instant' });
        await new Promise(r => setTimeout(r, 120));
        if (scrollY === before) break;
      }
      scrollTo({ top: 0, left: 0, behavior: 'instant' });
      await new Promise(r => setTimeout(r, 300));
    });
    const touch = ctxOpts.hasTouch;
    res.issues.push(...await page.evaluate(inspect, { touch, ios: device.os === 'ios', width: res.width }));
    const covered = await page.evaluate(findCovered);
    if (covered.length) res.issues.push({ level: 'warning', code: 'covered-text', text: `${covered.length} piece(s) of text are covered by something on top.`, where: covered.slice(0, 5) });
    if (errors.size) res.issues.push({ level: 'problem', code: 'script-error', text: `${errors.size} script error(s) on the page.`, where: [...errors].slice(0, 5) });
    if (failed.size) res.issues.push({ level: 'warning', code: 'failed-file', text: `${failed.size} file(s) failed to load.`, where: [...failed].slice(0, 5) });
    res.shot = `${target.id}.jpg`;
    await page.screenshot({ path: path.join(dir, res.shot), type: 'jpeg', quality: 78, scale: 'css', timeout: 20_000 });
    res.screens = Math.round(await page.evaluate(() => document.documentElement.scrollHeight) / res.height * 10) / 10;
    await compare(res, page);
    if (o.full) {
      await page.evaluate(markScreens, res.height);
      const f = `${target.id}-full.jpg`;
      try { await page.screenshot({ path: path.join(dir, f), type: 'jpeg', quality: 72, scale: 'css', fullPage: true, timeout: 30_000 }); res.full = f; }
      catch { res.issues.push({ level: 'warning', code: 'no-full', text: 'The full-page picture could not be taken (page may be too long).', where: [] }); }
    }
  } catch (e) {
    res.issues.push({ level: 'problem', code: 'could-not-test', text: 'The page could not be tested here.', where: [String(e.message).split('\n')[0].slice(0, 200)] });
  } finally { await ctx.close().catch(() => {}); }
  res.status = res.issues.some(i => i.level === 'problem') ? 'problem' : res.issues.length ? 'warning' : 'ok';
  res.ms = Date.now() - started;
  return res;
}

export async function plan({ devices = ['quick'], browsers = ['default'] }) {
  for (const b of browsers) if (!BROWSERS.some(x => x.id === b)) throw new Error(`Unknown browser "${b}".`);
  const v = await getVersions(), seen = new Map();
  for (const device of pickDevices(devices)) for (const b of browsers) {
    const browser = resolveBrowser(device, b); if (!browser) continue;
    const id = `${device.id}--${browser.id}`;
    seen.set(id, { id, device, browser, p: profile(device, browser, v) });
  }
  if (!seen.size) throw new Error('None of the chosen devices has the chosen browser.');
  return [...seen.values()];
}

/** Browsers shared by everything in one command. */
export function browserPool() {
  const pool = new Map();
  return {
    get: p => { const k = p.channel ?? p.engine; if (!pool.has(k)) pool.set(k, launch(p, true)); return pool.get(k); },
    close: async () => { for (const b of pool.values()) await b.then(x => x.close()).catch(() => {}); },
  };
}

async function newRunDir() {
  await fs.mkdir(RUNS, { recursive: true });
  for (;;) {   // two pages can start in the same millisecond
    const id = new Date().toISOString().replace(/[:.]/g, '-'), dir = path.join(RUNS, id);
    try { await fs.mkdir(dir); return { id, dir }; } catch (e) { if (e.code !== 'EEXIST') throw e; await new Promise(r => setTimeout(r, 2)); }
  }
}

/** Tests several pages of one website, two at a time. */
export async function runPages(urls, o = {}, onUpdate = () => {}) {
  const pool = browserPool(), runs = [], changed = [], queue = urls.map((u, i) => [cleanUrl(u).href, i]);
  try {
    await plan(o);
    await Promise.all([0, 1].map(async () => {
      for (let q; (q = queue.shift());) { const [u, i] = q; runs[i] = await runTest(u, { ...o, pool, changed }, r => onUpdate(i, r)); }
    }));
    let sheet = null;
    if (changed.length) {
      const file = path.join(RUNS, runs[0].id, 'changed.jpg');
      const shown = await changedSheet(await pool.get({ engine: 'chromium' }), changed, file);
      sheet = { file, shown, of: changed.length };
      runs[0].changed = 'changed.jpg';
      await fs.writeFile(path.join(RUNS, runs[0].id, 'report.json'), JSON.stringify(runs[0], null, 2));
    }
    await prune(runs.length);   // only now, so a long page list never loses its own pictures
    return { runs, sheet };
  } finally { await pool.close(); }
}

/** Tests one page. `onUpdate(run)` is called as results arrive. */
export async function runTest(rawUrl, o = {}, onUpdate = () => {}) {
  const url = cleanUrl(rawUrl), targets = await plan(o);
  const { id, dir } = await newRunDir();
  const run = { id, url: url.href, started: new Date().toISOString(), options: { landscape: !!o.landscape, dark: !!o.dark, slow: !!o.slow, full: !!o.full }, total: targets.length, done: false, results: [] };
  onUpdate(run);
  const pool = o.pool ?? browserPool(), last = baselineDir(url, o), changed = o.changed ?? [];
  // Compares the whole page with the last run that had no problem on this device.
  const compare = async (res, page) => {
    try {
      const height = Math.min(MAX_COMPARE, await page.evaluate(() => document.documentElement.scrollHeight));
      const shoot = () => page.screenshot({ type: 'jpeg', quality: 60, scale: 'css', fullPage: true, animations: 'disabled', clip: { x: 0, y: 0, width: res.width, height },
        mask: (o.ignore ?? []).map(s => page.locator(s)), timeout: 30_000 });
      let now = await shoot();
      const before = await readBaseline(last, res.id), chrome = await pool.get({ engine: 'chromium' });
      let diff = before && await difference(chrome, before, now);
      if (diff) { await page.waitForTimeout(400); now = await shoot(); diff = await difference(chrome, before, now); }   // a real change is still there on a second look
      res.change = !before ? 'new' : diff ? 'changed' : 'same';
      if (diff) { res.diff = diff; changed.push({ page: url.pathname + url.search, device: res.deviceName, group: res.group, width: res.width, height: res.height, diff, before, now }); }
      if (!res.issues.some(i => i.level === 'problem')) await saveBaseline(last, res.id, now);
    } catch (e) { res.change = 'unknown'; res.changeError = String(e.message).split('\n')[0].slice(0, 200); }
  };
  const queue = [...targets];
  try {
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let t; (t = queue.shift());) { run.results.push(await testOne(await pool.get(t.p), t, url, o, dir, compare)); onUpdate(run); }
    }));
  } finally { if (!o.pool) await pool.close(); }
  const order = new Map(targets.map((t, i) => [t.id, i]));
  run.results.sort((a, b) => order.get(a.id) - order.get(b.id));
  await contactSheet(run, dir).catch(e => { run.sheetError = e.message; });
  run.done = true;
  await fs.writeFile(path.join(dir, 'report.json'), JSON.stringify(run, null, 2));
  if (!o.pool) await prune();
  onUpdate(run);
  return run;
}

/** One picture with every device on it, so a person or Claude can look at them all at once. */
async function contactSheet(run, dir) {
  const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const cells = await Promise.all(run.results.filter(r => r.shot).map(async r => {
    const b64 = (await fs.readFile(path.join(dir, r.shot))).toString('base64');
    const w = r.width > 1000 ? 520 : r.width > 560 ? 330 : 230;
    const c = { ok: '#1a7f4b', warning: '#a86400', problem: '#c2271b' }[r.status];
    return `<figure style="width:${w}px"><figcaption><b>${esc(r.deviceName)}</b><br>${esc(r.browser)}, ${r.width}x${r.height} <b style="color:${c}">${r.status}</b></figcaption><img src="data:image/jpeg;base64,${b64}"></figure>`;
  }));
  if (!cells.length) return;
  const b = await pw.chromium.launch();
  try {
    const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
    await page.setContent(`<style>body{margin:24px;font:14px/1.35 system-ui;background:#dfe4e9;color:#14202b;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}figure{margin:0}img{width:100%;display:block;margin-top:6px;outline:1px solid #8995a1}</style>${cells.join('')}`);
    await page.screenshot({ path: path.join(dir, 'all-devices.jpg'), fullPage: true, type: 'jpeg', quality: 75 });
    run.sheet = 'all-devices.jpg';
  } finally { await b.close(); }
}

export async function listRuns() {
  const names = (await fs.readdir(RUNS).catch(() => [])).filter(n => /^\d{4}-\d\d-\d\dT/.test(n)).sort().reverse();
  const all = await Promise.all(names.map(n => fs.readFile(path.join(RUNS, n, 'report.json'), 'utf8').then(JSON.parse).catch(() => null)));
  return all.filter(Boolean);
}
async function prune(atLeast = 0) {
  const names = (await fs.readdir(RUNS)).filter(n => /^\d{4}-\d\d-\d\dT[\d-]+Z$/.test(n)).sort().reverse();
  for (const n of names.slice(Math.max(KEEP_RUNS, atLeast))) await fs.rm(path.join(RUNS, n), { recursive: true, force: true });
}

/** Opens a real, clickable browser window that behaves like the chosen device. */
export async function openLive(rawUrl, deviceId, browserId, o = {}, headless = false) {
  const url = cleanUrl(rawUrl);
  const [t] = await plan({ devices: [deviceId], browsers: [browserId] });
  const browser = await launch(t.p, headless);
  try {
    const ctx = await browser.newContext(contextOptions(t.device, t.p, url, o));
    const page = await ctx.newPage();
    page.on('close', () => { if (!ctx.pages().length) browser.close().catch(() => {}); });
    await slowDown(page, t.p, o);
    page.goto(url.href).catch(() => {});
    return { device: t.device.name, browser: t.browser.name, close: () => browser.close() };
  } catch (e) { await browser.close(); throw e; }
}
