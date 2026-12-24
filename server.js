import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEVICES, BROWSERS } from './devices.js';
import { runPages, openLive, listRuns, plan, cleanUrl, ROOT, RUNS } from './engine.js';

const PORT = Number(process.env.PORT) || 8230;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };
let current = null, busy = false;

const send = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
async function body(req) {
  let s = ''; for await (const c of req) { s += c; if (s.length > 20_000) throw new Error('Request too large.'); }
  return JSON.parse(s || '{}');
}
async function file(res, base, rel) {
  const f = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  if (!f.startsWith(base + path.sep)) return send(res, 404, { error: 'Not found' });
  try { const data = await fs.readFile(f); res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); res.end(data); }
  catch { send(res, 404, { error: 'Not found' }); }
}

http.createServer(async (req, res) => {
  try {
    // Only this computer's own page may use the lab: other websites must not be able to drive it.
    if (!HOSTS.has(req.headers.host)) return send(res, 403, { error: 'Not allowed' });
    const { pathname } = new URL(req.url, 'http://x');
    if (req.method === 'POST') {
      if (!HOSTS.has((req.headers.origin ?? '').replace('http://', '')) || !req.headers['content-type']?.startsWith('application/json')) return send(res, 403, { error: 'Not allowed' });
      const b = await body(req);
      if (pathname === '/api/run') {
        if (busy) return send(res, 409, { error: 'A test is already running. Wait for it to finish.' });
        busy = true;
        try { cleanUrl(b.url); await plan(b); } catch (e) { busy = false; throw e; }
        current = null;
        runPages([cleanUrl(b.url).href], b, (_, r) => { current = r; }).catch(e => { current = { ...(current ?? { results: [], total: 0 }), done: true, error: e.message }; }).finally(() => { busy = false; });
        return send(res, 202, { ok: true });
      }
      if (pathname === '/api/live') { const w = await openLive(b.url, b.device, b.browser ?? 'default', b); return send(res, 200, { device: w.device, browser: w.browser }); }
      return send(res, 404, { error: 'Not found' });
    }
    if (pathname === '/api/info') return send(res, 200, { devices: DEVICES, browsers: BROWSERS });
    if (pathname === '/api/current') return send(res, 200, { busy, run: current });
    if (pathname === '/api/runs') return send(res, 200, await listRuns());
    if (pathname.startsWith('/runs/')) return file(res, RUNS, decodeURIComponent(pathname.slice(6)));
    return file(res, path.join(ROOT, 'public'), pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  } catch (e) { send(res, 400, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Device Lab is ready: http://localhost:${PORT}`))
  .on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Device Lab is already running at http://localhost:${PORT}` : e.message); process.exit(1); });
