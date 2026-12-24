const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const WORD = { ok: 'Looks fine', warning: 'Small issues', problem: 'Has problems' };
let devices = [], shown = null, filter = 'all', history = [];

const getJson = async (url, data) => {
  const r = await fetch(url, data && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
    .catch(() => { throw new Error('Device Lab is not running. Start it again, then reload this page.'); });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const say = (text, bad = false) => { $('#status').textContent = text; $('#status').classList.toggle('bad', bad); };
const picked = box => [...document.querySelectorAll(`${box} input:checked`)].map(i => i.value);
const options = () => Object.fromEntries([...document.querySelectorAll('#opts input')].map(i => [i.name, i.checked]));

function counts() {
  $('#count').textContent = `${picked('#devices').length} chosen`;
  document.querySelectorAll('#devices details').forEach(d => {
    const all = d.querySelectorAll('input'); d.querySelector('summary span').textContent = ` ${[...all].filter(i => i.checked).length} of ${all.length}`;
  });
}
function choose(test) { document.querySelectorAll('#devices input').forEach(i => { i.checked = test(devices.find(d => d.id === i.value)); }); counts(); }

async function openLive(device, browser, button) {
  const url = $('#url').value.trim();
  if (!url) { say('Enter a website address first.', true); return $('#url').focus(); }
  button.disabled = true;
  try { const w = await getJson('/api/live', { url, device, browser, ...options() }); say(`Opened ${w.device} in ${w.browser}, in a new window.`); }
  catch (e) { say(e.message, true); } finally { button.disabled = false; }
}

function card(run, r) {
  const wide = r.width > 1000, a = el('article', { className: wide ? 'desk' : '' });
  a.style.setProperty('--w', (wide ? 460 : r.width > 560 ? 320 : Math.round(r.width * .56)) + 'px');
  if (r.shot) {
    const b = el('button', { className: 'shot', title: 'Enlarge' }, el('img', { src: `/runs/${run.id}/${r.shot}`, alt: `${r.deviceName} in ${r.browser}`, loading: 'lazy' }));
    b.onclick = () => enlarge(`${r.deviceName}, ${r.browser}`, `/runs/${run.id}/${r.full ?? r.shot}`);
    a.append(b);
  }
  a.append(el('h3', { textContent: r.deviceName }), el('p', { textContent: `${r.browser}, ${r.width} x ${r.height}${r.loadMs ? `, loaded in ${(r.loadMs / 1000).toFixed(1)}s` : ''}` }), ...(r.screens > 1 ? [el('p', { textContent: `Page is ${r.screens} screens long` })] : []), el('p', { className: r.status, textContent: WORD[r.status] }));
  if (r.change === 'changed') a.append(el('p', { className: 'changed', textContent: 'Looks different from last time' }));
  if (r.issues.length) a.append(el('ul', {}, ...r.issues.map(i => {
    const li = el('li', { textContent: i.text });
    if (i.where.length) li.append(el('details', {}, el('summary', { textContent: 'Show where' }), ...i.where.map(w => el('code', { textContent: w }))));
    return li;
  })));
  return a;
}
function enlarge(title, src) { $('#viewer h2').textContent = title; $('#big').replaceChildren(el('img', { src, alt: '' })); $('#viewer').showModal(); }
function show(run) {
  shown = run; $('#heading').textContent = run.url ?? 'Results';
  const n = k => run.results.filter(r => r.status === k).length;
  $('#filters').hidden = !run.results.length;
  $('#filters').replaceChildren(...[['all', 'All', run.results.length], ['problem', WORD.problem, n('problem')], ['warning', WORD.warning, n('warning')], ['ok', WORD.ok, n('ok')]].map(([k, t, c]) => {
    const b = el('button', { type: 'button', textContent: `${t} (${c})` }); b.setAttribute('aria-pressed', filter === k); b.onclick = () => { filter = k; show(shown); }; return b;
  }));
  if (run.changed) {
    const b = el('button', { type: 'button', textContent: 'See before and now' });
    b.onclick = () => enlarge('What changed since last time', `/runs/${run.id}/${run.changed}`); $('#filters').append(b);
  }
  $('#grid').replaceChildren(...run.results.filter(r => filter === 'all' || r.status === filter).map(r => card(run, r)));
}
async function loadHistory() {
  history = await getJson('/api/runs'); $('#history').hidden = !history.length;
  $('#history').replaceChildren(...history.map(r => el('option', { value: r.id, textContent: `${new Date(r.started).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, ${new URL(r.url).host}` })));
}
async function follow() {
  $('#run').disabled = true; $('#progress').hidden = false; let last = -1;
  try {
    for (;;) {
      const { busy, run } = await getJson('/api/current');
      if (run) {
        $('#progress').max = run.total || 1; $('#progress').value = run.results.length;
        if (run.results.length !== last) { last = run.results.length; show(run); say(`Testing: ${last} of ${run.total} done.`); }
      }
      if (!busy) {
        if (run) show(run);
        if (run?.error) say(run.error, true); else say(`Finished. ${run.results.filter(r => r.status === 'problem').length} of ${run.total} have problems. ${run.results.filter(r => r.change === 'changed').length} look different from last time.`);
        break;
      }
      await new Promise(r => setTimeout(r, 700));
    }
    await loadHistory();
  } catch (e) { say(e.message, true); }
  $('#run').disabled = false; $('#progress').hidden = true;
}

$('#form').onsubmit = async e => {
  e.preventDefault();
  const d = picked('#devices'), b = picked('#browsers');
  if (!d.length || !b.length) return say(d.length ? 'Choose at least one browser.' : 'Choose at least one device.', true);
  $('#run').disabled = true; filter = 'all'; say('Starting the browsers.');
  localStorage.setItem('url', $('#url').value);
  try { await getJson('/api/run', { url: $('#url').value, devices: d, browsers: b, ...options() }); await follow(); }
  catch (x) { say(x.message, true); $('#run').disabled = false; }
};
$('#history').onchange = e => { filter = 'all'; const r = history.find(x => x.id === e.target.value); show(r); say(`Tested ${new Date(r.started).toLocaleString()}.`); };
$('#close').onclick = () => $('#viewer').close();
$('#viewer').onclick = e => { if (e.target === $('#viewer')) $('#viewer').close(); };

(async () => {
  const info = await getJson('/api/info'); devices = info.devices;
  $('#url').value = localStorage.getItem('url') ?? '';
  for (const g of new Set(devices.map(d => d.group))) {
    const box = el('details', { open: g === 'iPhone' && innerWidth > 820 }, el('summary', { textContent: g }, el('span')));
    for (const d of devices.filter(x => x.group === g)) {
      const open = el('button', { type: 'button', textContent: 'Open', ariaLabel: `Open ${d.name} in a window` });
      open.onclick = () => openLive(d.id, picked('#browsers')[0] ?? 'default', open);
      box.append(el('div', { className: 'dev' }, el('label', {}, el('input', { type: 'checkbox', value: d.id, checked: d.quick }), el('span', {}, d.name, el('small', { textContent: `${d.w} x ${d.h}` }))), open));
    }
    $('#devices').append(box);
  }
  $('#devices').onchange = counts;
  for (const [t, f] of [['Key devices', d => d.quick], ['All', () => true], ['Phones', d => /phone|fold/i.test(d.group)], ['Tablets', d => d.group === 'Tablet'], ['Computers', d => /desktop/.test(d.group)], ['None', () => false]]) {
    const b = el('button', { type: 'button', textContent: t }); b.onclick = () => choose(f); $('#presets').append(b);
  }
  for (const b of info.browsers) $('#browsers').append(el('label', {}, el('input', { type: 'checkbox', value: b.id, checked: b.id === 'default' }), b.name));
  counts(); await loadHistory();
  const { busy } = await getJson('/api/current');
  if (busy) follow(); else if (history[0]) { show(history[0]); say('Showing your latest test.'); }
})().catch(e => say(e.message, true));
