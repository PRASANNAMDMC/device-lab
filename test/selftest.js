// Checks the lab on its own small website. Leaves your saved runs and comparison pictures alone.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), data = await fs.mkdtemp(path.join(os.tmpdir(), 'device-lab-'));
// An address where nothing answers, and a file the page stops loading by itself.
const gone = http.createServer(); await new Promise(ok => gone.listen(0, '127.0.0.1', ok)); const dead = `127.0.0.1:${gone.address().port}`; await new Promise(ok => gone.close(ok));
const stopped = '<script>const c = new AbortController(); fetch("/hang", { signal: c.signal }).catch(() => {}); setTimeout(() => c.abort(), 200);</script>';
const page = body => `<!doctype html><title>t</title><meta name=viewport content="width=device-width"><style>body{margin:0;font:18px sans-serif}</style>${body}`;
const pages = {
  '/good.html': page('<h1>Good page</h1><p style="margin-top:1400px">The end</p>' + stopped),
  '/bad.html': page('<h1>Bad</h1><div style="width:2000px;background:red">wide</div><img src=/nope.png width=50 height=50><p style="font-size:9px">tiny text</p><script>throw new Error("boom")</script>' + `<script src="http://${dead}/dead.js"></script>`),
  '/covered.html': page('<h1>Title</h1><p>This sentence is partly hidden by a badge</p><b style="position:absolute;left:0;top:70px;width:90px;height:70px;background:#c00"></b>' + stopped),
};
const site = http.createServer((q, r) => { if (q.url === '/hang') return; const b = pages[q.url]; r.writeHead(b ? 200 : 404, { 'content-type': 'text/html' }); r.end(b ?? ''); });
await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const base = `127.0.0.1:${site.address().port}`;
const lab = (...a) => new Promise(done => {
  const p = spawn(process.execPath, ['lab.js', ...a], { cwd: root, env: { ...process.env, DEVICE_LAB_DATA: data } }); let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => done({ code, out }));
});
let failed = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) { failed++; if (more) console.log(more); } };
const D = ['--devices', 'iphone-se,pixel-9,laptop-1366'];
try {
  const [bad, covered, first, wrong] = await Promise.all([lab(`${base}/bad.html`, ...D), lab(`${base}/covered.html`, ...D, '--browsers', 'default,firefox'), lab(`${base}/good.html`, ...D, '--full'), lab('nosuchsite')]);
  check('finds sideways scrolling, broken images, script errors and tiny text', bad.code === 1 && ['scrolls sideways', 'did not load', 'boom', 'smaller than 11px'].every(t => bad.out.includes(t)), bad.out);
  check('finds files that never answer', bad.out.includes(`blocked or no answer: http://${dead}/dead.js`), bad.out);
  check('ignores files the page stopped by itself, in every engine', !covered.out.includes('failed to load') && !first.out.includes('failed to load'), covered.out + first.out);
  check('finds covered text in every engine', covered.code === 0 && /covered by something[^]*on: all/.test(covered.out), covered.out);
  check('passes a good page', first.code === 0 && /3 ok; 3 first time/.test(first.out), first.out);
  check('explains an unknown website', wrong.code === 2 && wrong.out.includes('nosuchsite'), wrong.out);
  const same = await lab(`${base}/good.html`, ...D);
  check('says nothing changed', /no picture to open/.test(same.out), same.out);
  pages['/good.html'] = pages['/good.html'].replace('The end', '<b style="background:red">A new ending</b>');
  const now = await lab(`${base}/good.html`, ...D), sheet = now.out.match(/open: (.*changed\.jpg)/)?.[1];
  check('shows what changed', /3 changed/.test(now.out) && !!sheet && (await fs.stat(sheet)).size > 1000, now.out);
} finally { site.close(); await fs.rm(data, { recursive: true, force: true }); }
console.log(failed ? `${failed} failed` : 'All passed'); process.exitCode = failed ? 1 : 0;
