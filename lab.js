#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { DEVICES, BROWSERS, PRESETS } from './devices.js';
import { runPages, openLive, cleanUrl, ROOT, RUNS } from './engine.js';

const HELP = `Device Lab
  node lab.js <address or website name> [options]
  A website name reads sites/<name>.json: { "address": "https://...", "pages": ["", "about.html"], "ignore": [".slider"] }
  --pages     comma list of pages of that website, instead of the ones in its file
  --devices   comma list of device ids or groups: ${Object.keys(PRESETS).join(', ')}  (default quick)
  --browsers  comma list: ${BROWSERS.map(b => b.id).join(', ')}  (default default)
  --landscape --dark --slow   turn sideways / dark mode / slow 4G (slow: Chrome-type browsers only)
  --all-pictures  show the picture of all devices even when nothing changed
  --full      also take full-page pictures
  --open      open a clickable window instead of testing (one device)
  --json      print the full report
  --list      show every device
Exit code: 0 no problems, 1 problems found, 2 could not run.`;

const some = (list, max) => list.slice(0, max).join(', ') + (list.length > max ? ` +${list.length - max} more` : '');
const short = r => r.id.replace(/--(safari|chrome)$/, '');

// Short on purpose: one line per page, then one entry per kind of issue however many pages and devices share it.
function report(runs, sheet, base, allPictures) {
  const all = runs.flatMap(r => r.results), of = (list, f, k) => list.filter(r => r[f] === k).length;
  console.log(`${base.host}: ${runs.length} page(s) on ${runs[0].total} device(s)`);
  const name = r => { const u = new URL(r.url); return u.pathname + u.search; };
  for (const r of runs) {
    const c = ['ok', 'warning', 'problem'].map(k => [of(r.results, 'status', k), k]).filter(([n]) => n).map(([n, k]) => `${n} ${k}`).join(', ');
    const fresh = of(r.results, 'change', 'new'), diff = r.results.filter(x => x.change === 'changed'), lost = of(r.results, 'change', 'unknown');
    const look = [diff.length && `${diff.length} changed (${some(diff.map(short), 3)})`, fresh && `${fresh} first time`, lost && `${lost} not compared`].filter(Boolean).join(', ') || 'looks the same as last time';
    console.log(`  ${name(r)}: ${c}; ${look}`);
  }
  const kinds = new Map();
  for (const run of runs) for (const r of run.results) for (const i of r.issues) {
    if (!kinds.has(i.code)) kinds.set(i.code, { ...i, size: -1, on: new Set(), pages: new Set(), seen: new Set() });
    const k = kinds.get(i.code), size = parseInt(i.text.match(/\d+/)?.[0] ?? 0);
    if (k.size >= 0 && size !== k.size) k.varies = true;
    if (size > k.size) { k.size = size; k.text = i.text; }
    k.on.add(short(r)); k.pages.add(name(run)); i.where.forEach(w => k.seen.add(w));
  }
  for (const k of [...kinds.values()].sort((a, b) => (a.level > b.level ? 1 : -1))) {
    console.log(`${k.level}: ${k.text}${k.varies ? ' (worst case)' : ''}\n  on: ${k.on.size === runs[0].total ? 'all' : some([...k.on], 8)}${runs.length > 1 ? `   pages: ${k.pages.size === runs.length ? 'all' : some([...k.pages], 4)}` : ''}`);
    if (k.seen.size) console.log('  where: ' + [...k.seen].slice(0, 4).map(w => w.slice(0, 110)).join(' | '));
  }
  if (sheet) console.log(`open: ${sheet.file}   (before and now, ${sheet.shown} of ${sheet.of} changed)`);
  const pics = runs.filter(r => r.sheet && (allPictures || r.results.some(x => x.change === 'new' || x.change === 'unknown')));
  for (const r of pics) console.log(`open: ${path.join(RUNS, r.id, r.sheet)}   (${allPictures ? 'all devices' : 'first time'}, ${name(r)})`);
  if (!sheet && !pics.length) console.log(all.some(r => r.status !== 'ok') ? 'Nothing changed. Open a picture only for the issues above.' : 'Nothing changed: no picture to open.');
  if (runs.length === 1 || all.some(r => r.status !== 'ok')) for (const r of runs) if (runs.length === 1 || r.results.some(x => x.status !== 'ok')) console.log(`folder: ${path.join(RUNS, r.id)}${runs.length > 1 ? `   (${name(r)})` : ''}`);
}

const bool = { type: 'boolean' };
try {
  const { values: v, positionals: [url] } = parseArgs({ allowPositionals: true, options: {
    pages: { type: 'string' }, 'all-pictures': bool, devices: { type: 'string', default: 'quick' }, browsers: { type: 'string', default: 'default' },
    landscape: bool, dark: bool, slow: bool, full: bool, open: bool, json: bool, list: bool, help: bool } });
  if (v.list) { for (const d of DEVICES) console.log(`${d.id.padEnd(20)} ${`${d.w}x${d.h}`.padEnd(10)} ${d.group.padEnd(17)} ${d.name}${d.quick ? '  [quick]' : ''}`); process.exit(0); }
  if (v.help || !url) { console.log(HELP); process.exit(url || v.help ? 0 : 2); }
  const split = s => s.split(',').map(x => x.trim()).filter(Boolean);
  const o = { ...v, devices: split(v.devices), browsers: split(v.browsers) };
  // A plain name is a file in sites/. Anything with a dot or port is an address.
  const named = /^[\w-]+$/.test(url) && url !== 'localhost';
  let site = {};
  if (named) {
    try { site = JSON.parse(await fs.readFile(path.join(ROOT, 'sites', `${url}.json`), 'utf8')); }
    catch (e) { throw new Error(e.code === 'ENOENT' ? `There is no sites/${url}.json. Give the full address, or make that file.` : `sites/${url}.json is not valid: ${e.message}`); }
    if (!site.address) throw new Error(`sites/${url}.json has no "address".`);
  }
  const base = cleanUrl(site.address ?? url);
  const list = v.pages !== undefined ? v.pages.split(',').map(x => x.trim()) : site.pages ?? [''];
  const urls = [...new Set(list.map(p => new URL(p || base.href, base).href))];
  if (urls.some(u => new URL(u).origin !== base.origin)) throw new Error('Every page must belong to the same website.');
  if (!urls.length) throw new Error('No pages to test.');
  o.ignore = site.ignore ?? [];
  if (v.open) {
    const w = await openLive(urls[0], o.devices[0] === 'quick' ? 'iphone-16' : o.devices[0], o.browsers[0], o);
    console.log(`Opened ${w.device} in ${w.browser}. Close the window to finish.`);
  } else {
    const live = process.stderr.isTTY && !v.json, n = [];
    const { runs, sheet } = await runPages(urls, o, (i, r) => { n[i] = r.results.length; if (live) process.stderr.write(`\r${n.reduce((a, b) => a + (b ?? 0), 0)}/${r.total * urls.length} tested`); });
    if (live) process.stderr.write('\n');
    if (v.json) console.log(JSON.stringify({ runs: runs.map(r => ({ ...r, dir: path.join(RUNS, r.id) })), changed: sheet }, null, 2));
    else report(runs, sheet, base, v['all-pictures']);
    process.exitCode = runs.some(r => r.results.some(x => x.status === 'problem')) ? 1 : 0;
  }
} catch (e) { console.error(e.message); process.exitCode = 2; }
