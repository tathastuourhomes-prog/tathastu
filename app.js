/* TATHASTU — phone app (works in any browser; installs to the home screen) */
(function () {
'use strict';

const CFG = self.TATHASTU_CONFIG || {};
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('tt_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('tt_' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('tt_' + k); } catch (e) {} }
};

/* ------------------------------------------------------------------ state */
const S = {
  token: store.get('token', ''), data: store.get('data', null), lang: store.get('lang', 'en'),
  sub: store.get('sub', 'all'), busy: 0, lastSync: 0
};
const T = s => (S.lang === 'hi' && self.TT_HI && self.TT_HI[s]) || s;
const D = () => S.data || {};
const me = () => D().me || {};
const isOwner = () => me().role === 'owner';
const isRole = r => me().role === r;
const approver = () => (D().settings || {}).approvingOwner || '';
const isApprover = () => approver() ? approver() === me().id : isOwner();
const U = id => (D().users || []).find(u => u.id === id) || { name: '—', role: '' };
const SP = id => { const s = (D().subprojects || []).find(x => x.id === id); return s ? s.name : T('Whole project'); };
const MAT = id => (D().materials || []).find(m => m.id === id) || { name: '—', unit: '' };
const ROLE = { owner: 'Owner', architect: 'Architect', builder: 'Builder', vastu: 'Vastu consultant', plumber: 'Plumber', electrician: 'Electrician', interior: 'Interior designer', other: 'Other' };
/* Drawing types: who sees them besides owners, architect and vastu (who see all). Builder: after owner approval. */
const DKIND = {
  architectural: ['Architectural', 'blue', []], structural: ['Structural', 'gray', []], plumbing: ['Plumbing', 'purple', ['plumber']],
  electrical: ['Electrical', 'orange', ['electrician']], interior: ['Interior', 'amber', ['interior']], landscape: ['Landscape / lawn', 'green', []],
  moodboard: ['Mood board', 'purple', ['interior']], view3d: ['3D view', 'purple', ['interior']], other: ['Other', 'gray', []]
};
const kindOf = d => DKIND[d && d.kind] ? d.kind : 'architectural';
const isRefK = k => k === 'moodboard' || k === 'view3d';
const kindOptions = () => Object.entries(DKIND).map(([k, v]) => [k, v[0]]);
const viewerOptions = () => [['plumber', 'All plumbers'], ['electrician', 'All electricians'], ['interior', 'Interior designer'], ['other', 'All others']]
  .concat((D().users || []).filter(u => u.active !== false && !['owner', 'architect', 'vastu', 'builder'].includes(u.role)).map(u => [u.id, u.name]));
const viewerNames = d => (d.viewers || []).map(v => ({ plumber: T('All plumbers'), electrician: T('All electricians'), interior: T('Interior designer'), other: T('All others') })[v] || U(v).name).filter(Boolean);
const inSub = rec => S.sub === 'all' || !rec.sub || rec.sub === S.sub;

/* ------------------------------------------------------------------ dates */
const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fdate(s) {
  if (!s) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00') : new Date(s);
  if (isNaN(d)) return s;
  return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
}
function ftime(s) { const d = new Date(s); return isNaN(d) ? '' : fdate(s) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function ago(s) {
  if (!s) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00') : new Date(s);
  const m = Math.round((Date.now() - d) / 60000);
  if (m < 1) return T('just now');
  if (m < 60) return m + ' ' + T('min ago');
  const h = Math.round(m / 60); if (h < 24) return h + ' ' + T('h ago');
  const dd = Math.round(h / 24); return dd + ' ' + (dd === 1 ? T('day') : T('days'));
}
const daysSince = s => s ? (Date.now() - new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00:00' : s)) / 864e5 : 0;
const daysTo = s => (new Date(s + 'T00:00:00') - new Date(localDate() + 'T00:00:00')) / 864e5;

/* ------------------------------------------------------------------ ui helpers */
function toast(msg, ms) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), ms || 2600);
}
function busy(on) {
  S.busy += on ? 1 : -1;
  let el = $('#busy');
  if (S.busy > 0 && !el) { el = document.createElement('div'); el.id = 'busy'; el.className = 'busy'; el.setAttribute('role', 'status'); el.innerHTML = '<span class="spinner sm"></span>' + esc(T('Saving…')); document.body.appendChild(el); }
  if (S.busy <= 0 && el) { el.remove(); S.busy = 0; }
}
const tag = (txt, tone) => `<span class="tag t-${tone || 'gray'}">${esc(T(txt))}</span>`;
const icon = {
  home: '<path d="M3 11 12 4l9 7v9H3z"/>', down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', report: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  box: '<path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  draw: '<path d="M4 4h16v16H4zM4 10h16M10 10v10"/>', check: '<path d="M5 12l4 4 10-10"/>', warn: '<path d="M12 3l9 17H3zM12 10v4M12 17v.5"/>',
  q: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3 2.5c-.5.2-.5.8-.5 1.5M12 16.5v.5"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3 11v2h6v-2a6 6 0 0 0-3-11z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', swap: '<path d="M4 7h11l-3-3M20 17H9l3 3"/>', list: '<path d="M4 6h16v12H4zM4 9h16"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .7 3 2.8 3 6"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>', send: '<path d="M4 12l16-8-6 16-2-7z"/>', cam: '<path d="M4 7h4l2-3h4l2 3h4v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'
};
const ic = (n, s, c) => `<svg width="${s || 22}" height="${s || 22}" viewBox="0 0 24 24" fill="none" stroke="${c || 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[n] || ''}</svg>`;
const logo = s => `<svg width="${s}" height="${s}" viewBox="0 0 30 30" aria-hidden="true"><path d="M4 15 L15 5 L26 15 V26 H4 Z" fill="none" stroke="#F2B233" stroke-width="2.5" stroke-linejoin="round"/><rect x="12" y="17" width="6" height="9" fill="#F2B233"/></svg>`;
const driveThumb = (id, w) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w || 600}`;
const driveView = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
const VIEWSETS = {}; let viewSetN = 0;
function thumbs(files) {
  if (!files || !files.length) return '';
  const set = 'v' + (++viewSetN); VIEWSETS[set] = files; if (viewSetN % 400 === 0) Object.keys(VIEWSETS).slice(0, 300).forEach(k => delete VIEWSETS[k]);
  return `<div class="thumbs">${files.map((f, i) => `<a href="#" data-vs="${set}" data-vi="${i}" title="${esc(f.name)}">${
    /image|pdf/.test(f.type || '') || !f.type ? `<img loading="lazy" src="${driveThumb(f.id, 300)}" alt="${esc(f.name)}" onerror="this.replaceWith(document.createTextNode('${esc(T('Open file'))}'))">` : esc(f.name)}</a>`).join('')}</div>`;
}

/* ------------------------------------------------------------------ IN-APP VIEWER (photos and PDFs; pinch to zoom; no redirect) */
const PDFJS = (CFG.PDFJS || 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/legacy/build/');
let pdfLib = null; const fileCache = {};
async function loadPdfLib() {
  if (pdfLib) return pdfLib;
  const lib = await import(PDFJS + 'pdf.min.mjs');
  try {  // run the PDF worker from a local copy (a worker cannot start straight from another website)
    const src = await (await fetch(PDFJS + 'pdf.worker.min.mjs')).text();
    lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), { type: 'module' });
  } catch (e) { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; }
  return (pdfLib = lib);
}
async function fileBytes(id) {
  if (fileCache[id]) return fileCache[id];
  const r = await api('file_get', { id }, { quiet: true });
  const bin = atob(r.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const keys = Object.keys(fileCache); if (keys.length > 6) delete fileCache[keys[0]];
  return (fileCache[id] = { bytes: u8, type: r.type, name: r.name });
}
const isPdf = f => /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
const isImg = f => /^image\//i.test(f.type || '') || (!f.type && !isPdf(f));
function openViewer(files, start) {
  let idx = start || 0, zoom = 1, pdfDoc = null, renderToken = 0;
  let host = document.getElementById('viewer-root'); if (!host) { host = document.createElement('div'); host.id = 'viewer-root'; document.body.appendChild(host); }
  const lastFocus = document.activeElement;
  host.innerHTML = `<div class="vw" role="dialog" aria-modal="true" aria-label="${esc(T('Viewer'))}">
    <div class="vw-top"><button type="button" class="vw-b vw-x" aria-label="${esc(T('Close'))}">×</button><span class="vw-name"></span><span class="vw-n"></span>
      <button type="button" class="vw-b vw-dl" aria-label="${esc(T('Save to phone'))}">${ic('down', 20)}</button></div>
    <div class="vw-stage" tabindex="0"><div class="vw-body"></div></div>
    <button type="button" class="vw-b vw-prev" aria-label="${esc(T('Previous'))}">‹</button><button type="button" class="vw-b vw-next" aria-label="${esc(T('Next'))}">›</button>
    <div class="vw-zoom"><button type="button" class="vw-b" data-z="-" aria-label="${esc(T('Zoom out'))}">−</button><button type="button" class="vw-b" data-z="1">${T('Fit')}</button><button type="button" class="vw-b" data-z="+" aria-label="${esc(T('Zoom in'))}">+</button></div></div>`;
  const vw = $('.vw', host), stage = $('.vw-stage', host), body = $('.vw-body', host);
  document.body.style.overflow = 'hidden';
  const close = () => { renderToken++; host.innerHTML = ''; document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); if (lastFocus && lastFocus.focus) lastFocus.focus(); };
  const onKey = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', onKey);
  const applyZoom = (z, cx, cy) => {
    const old = zoom; zoom = Math.max(1, Math.min(6, z));
    const rect = stage.getBoundingClientRect(); cx = cx == null ? rect.width / 2 : cx - rect.left; cy = cy == null ? rect.height / 2 : cy - rect.top;
    const sx = (stage.scrollLeft + cx) / old, sy = (stage.scrollTop + cy) / old;
    body.style.width = (zoom * 100) + '%';
    stage.scrollLeft = sx * zoom - cx; stage.scrollTop = sy * zoom - cy;
    vw.classList.toggle('zoomed', zoom > 1.01);
  };
  const show = async () => {
    const f = files[idx], token = ++renderToken; zoom = 1; body.style.width = '100%'; vw.classList.remove('zoomed'); pdfDoc = null;
    $('.vw-name', host).textContent = f.name || '';
    $('.vw-n', host).textContent = files.length > 1 ? (idx + 1) + ' / ' + files.length : '';
    $('.vw-prev', host).hidden = files.length < 2; $('.vw-next', host).hidden = files.length < 2;
    body.innerHTML = `<div class="vw-msg">${T('Loading…')}</div>`; stage.scrollTop = 0; stage.scrollLeft = 0;
    try {
      if (isPdf(f)) {
        const [lib, file] = await Promise.all([loadPdfLib(), fileBytes(f.id)]);
        if (token !== renderToken) return;
        pdfDoc = await lib.getDocument({ data: file.bytes.slice() }).promise;
        body.innerHTML = '';
        const w = stage.clientWidth || 360, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let p = 1; p <= pdfDoc.numPages && token === renderToken; p++) {
          const page = await pdfDoc.getPage(p), base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (w / base.width) * dpr * 2 });  // drawn sharp enough to zoom in
          const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; c.className = 'vw-page'; c.setAttribute('aria-label', T('Page') + ' ' + p);
          body.appendChild(c);
          await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
        }
      } else if (isImg(f)) {
        const img = new Image(); img.className = 'vw-img'; img.alt = f.name || '';
        img.onerror = async () => { try { const file = await fileBytes(f.id); if (token === renderToken) img.src = URL.createObjectURL(new Blob([file.bytes], { type: file.type })); } catch (e) { body.innerHTML = `<div class="vw-msg">${esc(e.message)}</div>`; } img.onerror = null; };
        img.src = driveThumb(f.id, 2400);
        body.innerHTML = ''; body.appendChild(img);
      } else {
        body.innerHTML = `<div class="vw-msg">${esc(f.name || '')}<br><br>${T('This file type cannot be shown in the app. Use the save button above.')}</div>`;
      }
    } catch (e) { if (token === renderToken) body.innerHTML = `<div class="vw-msg">${T('Could not open this file')}: ${esc(e.message || e)}</div>`; }
  };
  const go = d => { if (files.length < 2) return; idx = (idx + d + files.length) % files.length; show(); };
  $('.vw-x', host).onclick = close; $('.vw-prev', host).onclick = () => go(-1); $('.vw-next', host).onclick = () => go(1);
  $$('[data-z]', host).forEach(b => b.onclick = () => applyZoom(b.dataset.z === '1' ? 1 : zoom * (b.dataset.z === '+' ? 1.6 : 1 / 1.6)));
  $('.vw-dl', host).onclick = async () => {
    try { const f = files[idx], file = await fileBytes(f.id), blob = new Blob([file.bytes], { type: file.type }), name = file.name || f.name || 'file';
      const asFile = new File([blob], name, { type: file.type });
      if (navigator.canShare && navigator.canShare({ files: [asFile] })) await navigator.share({ files: [asFile] });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    } catch (e) { if (e && e.name !== 'AbortError') toast(e.message, 4000); }
  };
  // pinch to zoom, double tap, swipe between files
  let pinch = null, pinchedAt = 0, lastTap = 0, swipe = null;
  const tdist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const startAt = (x, y) => { swipe = Date.now() - pinchedAt > 400 ? { x, y, t: Date.now() } : null; };
  const endAt = (x, y) => {
    if (!swipe || Date.now() - pinchedAt < 400) { swipe = null; return; }
    const dx = x - swipe.x, dy = y - swipe.y, fast = Date.now() - swipe.t < 600; swipe = null;
    if (zoom <= 1.01 && fast && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !pdfDoc) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { const now = Date.now(); if (now - lastTap < 300) { applyZoom(zoom > 1.01 ? 1 : 2.5, x, y); lastTap = 0; } else lastTap = now; }
  };
  stage.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch = { d: tdist(e.touches) || 1, z: zoom }; swipe = null; } else if (e.touches.length === 1) startAt(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  stage.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); pinchedAt = Date.now();
    applyZoom(pinch.z * tdist(e.touches) / pinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); } }, { passive: false });
  stage.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; if (!e.touches.length && e.changedTouches[0]) endAt(e.changedTouches[0].clientX, e.changedTouches[0].clientY); }, { passive: true });
  stage.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') startAt(e.clientX, e.clientY); });
  stage.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') endAt(e.clientX, e.clientY); });
  stage.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); applyZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX, e.clientY); } }, { passive: false });
  stage.focus();
  show();
}
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-vs]'); if (!a || !VIEWSETS[a.dataset.vs]) return; e.preventDefault(); openViewer(VIEWSETS[a.dataset.vs], Number(a.dataset.vi) || 0); });

/* ------------------------------------------------------------------ server calls */
async function api(action, payload, opts) {
  opts = opts || {};
  if (!CFG.API_URL || /PASTE_/.test(CFG.API_URL)) throw new Error(T('The app is not connected yet. Put the Apps Script address in config.js.'));
  if (!opts.quiet) busy(true);
  try {
    const res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: S.token, payload: payload || {} }) });
    const j = await res.json();
    if (!j.ok) {
      if (j.error === 'LOGIN') { logout(true); throw new Error(T('Please log in again.')); }
      throw new Error(j.error || 'Error');
    }
    if (j.renew) { S.token = j.renew; saveToken(j.renew); }
    if (j.data) setData(j.data);
    return j;
  } catch (e) {
    if (e instanceof TypeError) throw new Error(T('No internet connection. Please try again.'));
    throw e;
  } finally { if (!opts.quiet) busy(false); }
}
function setData(d) {
  const sig = JSON.stringify(d); S.changed = sig !== S.sig; S.sig = sig;
  S.data = d; S.lastSync = Date.now(); if (S.changed) store.set('data', d);
  if (d.me && d.me.lang && !store.get('langSet', false)) S.lang = d.me.lang;
  updateBadge();
}
// Keep a second copy of the login so the phone stays logged in even if the browser clears normal storage.
function saveToken(t) {
  try { if (t) store.set('token', t); } catch (e) {}
  try { caches.open('tathastu-login').then(c => t ? c.put('token', new Response(t)) : c.delete('token')); } catch (e) {}
}
async function restoreToken() {
  if (S.token) { saveToken(S.token); return; }
  try { const r = await (await caches.open('tathastu-login')).match('token'); const t = r && await r.text(); if (t) { S.token = t; store.set('token', t); render(); } } catch (e) {}
}
async function refresh(quiet) {
  if (!S.token) return;
  try { await api('bootstrap', {}, { quiet: true }); if (S.changed) render(); }
  catch (e) { if (!quiet) toast(e.message); }
}
// Show a new item straight away, then let the server confirm it; undo if saving fails.
function optimistic(table, rec, send) {
  const tmp = Object.assign({ id: 'tmp' + Date.now(), by: me().id, photos: [], createdAt: new Date().toISOString(), pending: true }, rec);
  (D()[table] = D()[table] || []).push(tmp); render();
  return send().then(() => render()).catch(e => {
    D()[table] = (D()[table] || []).filter(x => x.id !== tmp.id); render(); toast(e.message, 4000); throw e;
  });
}
const inFlight = new Set();
/* ---- Instant actions: show the result on the phone at once, then let the server confirm.
   If saving fails, the change is undone (back to the last server copy) and the person is told. */
const nowIso = () => new Date().toISOString();
const findIn = (t, id) => (D()[t] || []).find(x => x.id === id);
const dropPending = (type, id) => { D().pending = (D().pending || []).filter(p => !(p.type === type && p.id === id)); updateBadge(); };
const pushTemp = (t, rec) => { (D()[t] = D()[t] || []).push(Object.assign({ id: 'tmp' + Date.now(), by: me().id, createdAt: nowIso(), updatedAt: nowIso(), photos: [], files: [] }, rec)); };
const LOCAL = {
  job_create: p => pushTemp('jobs', { sub: p.sub || '', title: p.title, details: p.details || '', due: p.due || '', priority: p.priority || 'Normal', status: 'open', donePhotos: [] }),
  job_done: p => { const j = findIn('jobs', p.id); if (j) Object.assign(j, { status: 'done', doneBy: me().id, doneAt: nowIso(), doneNote: p.note || '', updatedAt: nowIso() }); dropPending('job', p.id); },
  job_check: p => { const j = findIn('jobs', p.id); if (j) Object.assign(j, { status: { ok: 'closed', reopen: 'reopened', cancel: 'cancelled' }[p.decision] || j.status, updatedAt: nowIso() },
    p.decision === 'reopen' ? {} : { checkedBy: me().id, checkedAt: nowIso(), checkNote: p.note || '' }); dropPending('job', p.id); },
  drawing_vote: p => { const d = findIn('drawings', p.id); if (!d) return;
    if (isRole('vastu') && d.vastu === 'pending') Object.assign(d, { vastu: p.decision, vastuBy: me().id, vastuAt: nowIso(), vastuNote: p.note || '' });
    else Object.assign(d, { owner: p.decision, ownerBy: me().id, ownerAt: nowIso(), ownerNote: p.note || '' });
    if (d.vastu === 'rejected' || d.owner === 'rejected') d.status = 'rejected';
    else if ((d.vastu === 'approved' || d.vastu === 'na') && d.owner === 'approved') d.status = 'approved';
    dropPending('drawing', p.id); },
  drawing_push: p => { const d = findIn('drawings', p.id); if (d) Object.assign(d, { status: 'pushed', builder: 'pending', pushedAt: nowIso() }); dropPending('drawing', p.id); },
  drawing_builder: p => { const d = findIn('drawings', p.id); if (d) Object.assign(d, p.decision === 'accepted'
    ? { status: 'gfc', builder: 'accepted', builderBy: me().id, builderAt: nowIso(), builderNote: p.note || '' }
    : { status: 'objection', builder: 'objected', builderBy: me().id, builderAt: nowIso(), builderNote: p.note || '' }); dropPending('drawing', p.id); },
  drawing_clarify: p => { const d = findIn('drawings', p.id); if (d) Object.assign(d, { status: 'pushed', builder: 'pending' }); dropPending('drawing', p.id); },
  drawing_vastu: p => { const d = findIn('drawings', p.id); if (!d) return; d.vastu = p.need ? 'pending' : 'na'; if (!p.need && d.owner === 'approved') d.status = 'approved'; },
  issue_create: p => pushTemp('issues', { kind: p.kind || 'defect', sub: p.sub || '', title: p.title, body: p.body || '', severity: p.severity || 'Medium', location: p.location || '', assignee: p.assignee || '', status: 'open', fixPhotos: [] }),
  issue_status: p => { const i = findIn('issues', p.id); if (!i) return;
    if (p.status === 'assign') i.assignee = p.assignee; else { i.status = p.status; if (p.status === 'fixed') i.fixNote = p.note || ''; }
    i.updatedAt = nowIso(); if (p.status !== 'working' && p.status !== 'assign') dropPending('issue', p.id); },
  query_create: p => pushTemp('queries', { sub: p.sub || '', to: p.to, title: p.title, body: p.body || '', status: 'open', refType: p.refType || '', refId: p.refId || '' }),
  query_answer: p => { const q = findIn('queries', p.id); if (q) Object.assign(q, { answer: p.answer, status: 'answered', answeredAt: nowIso() }); dropPending('query', p.id); },
  query_close: p => { const q = findIn('queries', p.id); if (q) q.status = p.reopen ? 'open' : 'closed'; dropPending('query', p.id); },
  suggestion_create: p => pushTemp('suggestions', { sub: p.sub || '', title: p.title, body: p.body || '', status: 'new' }),
  suggestion_decide: p => { const x = findIn('suggestions', p.id); if (x) Object.assign(x, { status: p.status, decidedBy: me().id, decidedAt: nowIso(), decisionNote: p.note || '' }); dropPending('suggestion', p.id); },
  approval_vote: p => { const a = findIn('approvals', p.id); if (a) { a.votes = Object.assign({}, a.votes || {}, { [me().id]: { v: p.decision, note: p.note || '', at: nowIso() } }); } dropPending('approval', p.id); },
  extra_decide: p => dropPending('extrawork', p.id),
  change_decide: p => dropPending('change', p.id),
  delivery_decide: p => dropPending('delivery', p.id),
  usage_create: p => pushTemp('usage', { date: p.date || localDate(), material: p.material, qty: String(p.qty), sub: p.sub || '', note: p.note || '', report: '' }),
  report_save: p => { const list = D().reports = D().reports || []; let r = list.find(x => x.date === p.date);
    if (!r) { r = { id: 'tmp' + Date.now(), date: p.date, workers: {}, tasks: [], photos: [], used: [], subconsOnSite: [] }; list.push(r); }
    if (p.part === 'morning') Object.assign(r, { workers: p.workers || {}, tasks: p.tasks || [], subconsOnSite: p.subconsOnSite || [], morningAt: r.morningAt || nowIso(), by: me().id });
    else Object.assign(r, { workers: p.workers || r.workers, tasks: p.tasks || r.tasks, achieved: p.achieved || '', pending: p.pending || '', attention: p.attention || '', used: p.used || [], eveningAt: nowIso(), by: me().id });
    dropPending('report', p.date); }
};
async function act(action, payload, okMsg) {
  const key = action + JSON.stringify(payload || {}).slice(0, 400);
  if (inFlight.has(key)) return; // ignore a double tap while the first one is saving
  inFlight.add(key);
  let local = false;
  if (LOCAL[action] && S.data) { try { LOCAL[action](payload || {}); local = true; render(); if (okMsg) toast(T(okMsg)); } catch (e) { local = false; } }
  try { const r = await api(action, payload); if (okMsg && !local) toast(T(okMsg)); render(); return r; }
  catch (e) {
    if (local && S.sig) { try { S.data = JSON.parse(S.sig); updateBadge(); render(); } catch (x) {} }  // undo the on-screen change
    toast((local ? T('Not saved') + ': ' : '') + e.message, 5000); throw e;
  }
  finally { inFlight.delete(key); }
}
function logout(silent) {
  S.token = ''; S.data = null; store.del('token'); store.del('data'); saveToken('');
  if (!silent) toast(T('Logged out'));
  location.hash = ''; render();
}

/* ------------------------------------------------------------------ pending & counts */
function myPending() { return (D().pending || []).filter(p => p.waiting.includes(me().id)); }
function unreadNotifs() { return (D().notifications || []).filter(n => !n.read).length; }
function chatUnread() {
  const seen = store.get('seen', {});
  return (D().channels || []).reduce((s, c) => s + (D().messages || []).filter(m => m.channel === c.id && m.by !== me().id && m.createdAt > (seen[c.id] || '')).length, 0);
}
function updateBadge() {
  const n = myPending().length;
  try { if (navigator.setAppBadge) n ? navigator.setAppBadge(n) : navigator.clearAppBadge(); } catch (e) {}
}
const PTYPE = {
  drawing: ['Drawing', 'blue'], extrawork: ['Extra work', 'orange'], delivery: ['Material', 'red'], issue: ['Issue', 'red'],
  query: ['Query', 'blue'], suggestion: ['Suggestion', 'purple'], change: ['Change', 'amber'], approval: ['Approval', 'green'], report: ['Daily report', 'gray'], job: ['Job', 'orange']
};
function pendingRow(p, showWho) {
  const [lbl, tone] = PTYPE[p.type] || ['Item', 'gray'];
  const age = daysSince(p.since);
  const ageTone = age >= 4 ? 't-red' : age >= 2 ? 't-amber' : 't-gray';
  const link = p.type === 'report' ? '#report/' + p.id : '#' + p.type + '/' + p.id;
  const who = showWho ? p.waiting.map(id => U(id).name).join(', ') : '';
  return `<a class="row" href="${link}"><span class="bar b-${tone}"></span><span class="grow">
    <span class="s" style="font-weight:600;color:var(--ink2)">${esc(T(lbl)).toUpperCase()} · ${esc(T(p.action))}</span>
    <span class="t" style="display:block">${esc(p.title)}</span>
    <span class="s">${esc(SP(p.sub))}${p.done && p.done.length ? ' · ' + esc(p.done.join(', ')) + ' ✓' : ''}${who ? ' · ' + T('waiting on') + ' <b>' + esc(who) + '</b>' : ''}</span>
  </span><span class="tag ${ageTone}">${esc(ago(p.since))}</span></a>`;
}

/* ------------------------------------------------------------------ stock */
function stockFor(mid) {
  const dels = (D().deliveries || []).filter(d => d.material === mid && d.decision !== 'rejected');
  const use = (D().usage || []).filter(u => u.material === mid);
  const inn = dels.reduce((s, d) => s + Number(d.qty || 0), 0), used = use.reduce((s, u) => s + Number(u.qty || 0), 0);
  const bySub = {}; use.forEach(u => { bySub[u.sub || ''] = (bySub[u.sub || ''] || 0) + Number(u.qty || 0); });
  // FIFO by expiry (or date) to know which batches are left
  let left = used; const batches = dels.slice().sort((a, b) => (a.expiry || a.date).localeCompare(b.expiry || b.date)).map(d => {
    const q = Number(d.qty || 0), take = Math.min(q, left); left -= take; return Object.assign({}, d, { remaining: q - take });
  });
  return { inn, used, left: inn - used, bySub, batches };
}
function expiryAlerts() {
  const out = [];
  (D().materials || []).filter(m => m.needExpiry).forEach(m => stockFor(m.id).batches.forEach(b => {
    if (b.expiry && b.remaining > 0 && daysTo(b.expiry) <= 15) out.push({ m, b, days: daysTo(b.expiry) });
  }));
  return out;
}

/* ------------------------------------------------------------------ files */
function compressImage(file, maxW) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, (maxW || 1600) / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const data = c.toDataURL('image/jpeg', 0.72);
      resolve({ name: (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', data: data.split(',')[1], preview: data });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(T('Could not read this photo.'))); };
    img.src = url;
  });
}
function readFile(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 15 * 1024 * 1024) return reject(new Error(T('File is larger than 15 MB.')));
    const r = new FileReader();
    r.onload = () => resolve({ name: file.name, type: file.type || 'application/octet-stream', data: String(r.result).split(',')[1], preview: '' });
    r.onerror = () => reject(new Error(T('Could not read this file.')));
    r.readAsDataURL(file);
  });
}

/* ------------------------------------------------------------------ speech (mic) */
const SR = self.SpeechRecognition || self.webkitSpeechRecognition;
function micButton(target) {
  if (!SR) return '';
  return `<button type="button" class="mic" data-mic="${esc(target)}" aria-label="${esc(T('Speak instead of typing'))}">${ic('mic', 20)}</button>`;
}
function bindMics(root) {
  $$('[data-mic]', root).forEach(b => b.addEventListener('click', () => {
    const el = $('#' + b.dataset.mic, root) || $('#' + b.dataset.mic);
    if (!el) return;
    if (b._rec) { b._rec.stop(); return; }
    const rec = new SR(); rec.lang = S.lang === 'hi' ? 'hi-IN' : 'en-IN'; rec.interimResults = false;
    rec.onresult = e => { const txt = Array.from(e.results).map(r => r[0].transcript).join(' '); el.value = (el.value ? el.value + ' ' : '') + txt; el.dispatchEvent(new Event('input')); };
    rec.onend = () => { b.classList.remove('on'); b._rec = null; };
    rec.onerror = () => { b.classList.remove('on'); b._rec = null; toast(T('Could not hear. Use the keyboard mic instead.')); };
    b._rec = rec; b.classList.add('on'); rec.start();
  }));
}

/* ------------------------------------------------------------------ form sheet */
/* fields: {k,label,type,options:[[v,l]],req,help,placeholder,min,step,show:(vals)=>bool} */
function openForm(cfg) {
  const vals = Object.assign({}, cfg.values || {});
  const files = {};
  const root = $('#sheet-root');
  const fieldHtml = f => {
    const id = 'f_' + f.k, v = vals[f.k] == null ? '' : vals[f.k];
    const lab = `<label class="f" for="${id}">${esc(T(f.label))}${f.req ? ' <span class="req">*</span>' : ''}</label>`;
    let inp = '';
    if (f.type === 'textarea') inp = `<div class="with-mic"><textarea class="in" id="${id}" placeholder="${esc(T(f.placeholder || ''))}">${esc(v)}</textarea>${micButton(id)}</div>`;
    else if (f.type === 'select') inp = `<select class="in" id="${id}">${(f.options || []).map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(v) ? ' selected' : ''}>${esc(T(o[1]))}</option>`).join('')}</select>`;
    else if (f.type === 'seg') inp = `<div class="seg" id="${id}" role="radiogroup">${(f.options || []).map(o => `<button type="button" role="radio" aria-checked="${String(o[0]) === String(v)}" class="${String(o[0]) === String(v) ? 'on' : ''}" data-v="${esc(o[0])}">${esc(T(o[1]))}</button>`).join('')}</div>`;
    else if (f.type === 'multi') inp = `<div class="seg" id="${id}">${(f.options || []).map(o => `<button type="button" aria-pressed="${(v || []).includes(o[0])}" class="${(v || []).includes(o[0]) ? 'on' : ''}" data-v="${esc(o[0])}">${esc(T(o[1]))}</button>`).join('')}</div>`;
    else if (f.type === 'photos' || f.type === 'files') inp = `<div class="filepick" id="${id}"><button type="button" class="add" aria-label="${esc(T('Add'))}">+</button><input type="file" hidden ${f.type === 'photos' ? 'accept="image/*"' : 'accept="image/*,application/pdf,.dwg,.dxf"'} multiple></div>`;
    else if (f.type === 'check') inp = `<label style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="checkbox" id="${id}" ${v ? 'checked' : ''} style="width:22px;height:22px"> ${esc(T(f.checkLabel || ''))}</label>`;
    else if (f.type === 'lines') inp = `<div class="lines" id="${id}"></div><button type="button" class="btn ghost small" data-addline="${f.k}">+ ${esc(T(f.addLabel || 'Add line'))}</button>`;
    else if (f.type === 'note') return `<div class="field" data-k="${f.k}"><div class="alert ${f.tone || 'info'}">${f.html || esc(T(f.label))}</div></div>`;
    else inp = `<input class="in" id="${id}" type="${f.type || 'text'}" value="${esc(v)}" placeholder="${esc(T(f.placeholder || ''))}"${f.min != null ? ` min="${f.min}"` : ''}${f.step ? ` step="${f.step}"` : ''}${f.list ? ` list="${id}_l"` : ''} inputmode="${f.type === 'number' ? 'decimal' : 'text'}">${f.list ? `<datalist id="${id}_l">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
    return `<div class="field" data-k="${f.k}">${f.type === 'check' ? '' : lab}${inp}${f.help ? `<div class="help">${esc(T(f.help))}</div>` : ''}</div>`;
  };
  root.innerHTML = `<div class="sheet-back"><form class="sheet" novalidate role="dialog" aria-modal="true" aria-label="${esc(T(cfg.title))}">
    <div class="sheet-head"><h2>${esc(T(cfg.title))}</h2><button type="button" class="close" aria-label="${esc(T('Close'))}">×</button></div>
    ${cfg.intro ? `<div class="alert ${cfg.introTone || 'info'}" style="margin-bottom:12px">${cfg.intro}</div>` : ''}
    <div class="fields">${cfg.fields.map(fieldHtml).join('')}</div>
    <div class="btns" style="margin-top:6px">${cfg.extraButtons || ''}<button type="submit" class="btn ${cfg.submitTone || ''}">${esc(T(cfg.submit || 'Save'))}</button></div>
  </form></div>`;
  const form = $('form', root);
  const close = () => { root.innerHTML = ''; };
  $('.close', root).onclick = close;
  $('.sheet-back', root).addEventListener('click', e => { if (e.target.classList.contains('sheet-back')) close(); });
  bindMics(root);
  const applyShow = () => cfg.fields.forEach(f => { if (f.show) { const el = $(`.field[data-k="${f.k}"]`, root); if (el) el.style.display = f.show(collect(true)) ? '' : 'none'; } });
  // segmented & multi
  cfg.fields.filter(f => f.type === 'seg' || f.type === 'multi').forEach(f => {
    $$('#f_' + f.k + ' button', root).forEach(b => b.addEventListener('click', () => {
      if (f.type === 'seg') { $$('#f_' + f.k + ' button', root).forEach(x => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); }); b.classList.add('on'); b.setAttribute('aria-checked', 'true'); }
      else { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); }
      if (f.onChange) f.onChange(collect(true), root);
      applyShow();
    }));
  });
  cfg.fields.forEach(f => { const el = $('#f_' + f.k, root); if (el && f.onChange && (el.tagName === 'SELECT' || el.tagName === 'INPUT')) el.addEventListener('change', () => { f.onChange(collect(true), root); applyShow(); }); else if (el && (el.tagName === 'SELECT' || el.tagName === 'INPUT')) el.addEventListener('change', applyShow); });
  // files
  cfg.fields.filter(f => f.type === 'photos' || f.type === 'files').forEach(f => {
    files[f.k] = [];
    const wrap = $('#f_' + f.k, root), input = $('input', wrap);
    const draw = () => {
      $$('.fp', wrap).forEach(x => x.remove());
      files[f.k].forEach((x, i) => {
        const d = document.createElement('div'); d.className = 'fp';
        d.innerHTML = (x.preview ? `<img src="${x.preview}" alt="">` : esc(x.name)) + `<button type="button" aria-label="${esc(T('Remove'))}">×</button>`;
        $('button', d).onclick = () => { files[f.k].splice(i, 1); draw(); };
        wrap.insertBefore(d, $('.add', wrap));
      });
    };
    $('.add', wrap).onclick = () => input.click();
    input.onchange = async () => {
      for (const file of Array.from(input.files)) {
        try { files[f.k].push(/^image\//.test(file.type) && !/svg|gif/.test(file.type) ? await compressImage(file) : await readFile(file)); }
        catch (e) { toast(e.message); }
      }
      input.value = ''; draw();
    };
  });
  // lines
  cfg.fields.filter(f => f.type === 'lines').forEach(f => {
    const wrap = $('#f_' + f.k, root);
    const add = (val) => {
      const d = document.createElement('div'); d.className = 'line';
      d.innerHTML = f.line(val || {}) + `<button type="button" class="close" style="width:36px;height:36px;flex:none" aria-label="${esc(T('Remove'))}">×</button>`;
      $('.close', d).onclick = () => d.remove();
      wrap.appendChild(d);
    };
    (vals[f.k] && vals[f.k].length ? vals[f.k] : (f.startEmpty ? [] : [{}])).forEach(add);
    $(`[data-addline="${f.k}"]`, root).onclick = () => add({});
  });
  function collect(loose) {
    const o = Object.assign({}, cfg.values || {});
    cfg.fields.forEach(f => {
      const el = $('#f_' + f.k, root); if (!el) return;
      if (f.type === 'seg') { const b = $('button.on', el); o[f.k] = b ? b.dataset.v : ''; }
      else if (f.type === 'multi') o[f.k] = $$('button.on', el).map(b => b.dataset.v);
      else if (f.type === 'photos' || f.type === 'files') o[f.k] = (files[f.k] || []).map(x => ({ name: x.name, type: x.type, data: x.data }));
      else if (f.type === 'check') o[f.k] = el.checked;
      else if (f.type === 'lines') o[f.k] = $$('.line', el).map(l => f.read(l)).filter(Boolean);
      else if (f.type !== 'note') o[f.k] = el.value.trim();
    });
    return o;
  }
  applyShow();
  if (cfg.onOpen) cfg.onOpen(root, collect);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = collect();
    for (const f of cfg.fields) {
      const hidden = f.show && !f.show(v);
      const empty = v[f.k] == null || v[f.k] === '' || v[f.k] === false || (Array.isArray(v[f.k]) && !v[f.k].length);
      if (f.req && !hidden && empty) { toast(f.type === 'check' ? T(f.reqMsg || 'Please tick the box to continue.') : T(f.label) + ': ' + T('required')); const el = $('#f_' + f.k, root); if (el && el.focus) el.focus(); return; }
    }
    // Close straight away so the phone feels instant; bring the form back (with everything typed) if saving fails.
    const back = $('.sheet-back', root); back.style.display = 'none';
    try { await cfg.onSubmit(v); if (back.isConnected) close(); }
    catch (err) { if (back.isConnected) back.style.display = ''; }
  });
  const first = $('input:not([type=file]):not([type=checkbox]),textarea,select', root); if (first && !cfg.noFocus) setTimeout(() => first.focus(), 50);
}
const subOptions = (withWhole) => (withWhole ? [['', 'Whole project']] : []).concat((D().subprojects || []).map(s => [s.id, s.name]));
const peopleOptions = (filter) => (D().users || []).filter(u => u.active && u.id !== me().id && (!filter || filter(u))).map(u => [u.id, u.name + ' · ' + T(ROLE[u.role] || u.role)]);
const defSub = () => S.sub !== 'all' ? S.sub : '';

/* ------------------------------------------------------------------ comments */
function commentsBlock(refType, refId) {
  const list = (D().comments || []).filter(c => c.refType === refType && c.refId === refId);
  return `<div class="card"><h3 style="font-size:17px;margin-bottom:8px">${T('Discussion')}</h3>
    <div class="stack" style="gap:8px">${list.length ? list.map(c => `<div class="comment${c.pending ? ' pending' : ''}"><div class="who">${esc(U(c.by).name)} · <span style="font-weight:400;color:var(--muted)">${esc(ftime(c.createdAt))}</span></div>${esc(c.text)}${thumbs(c.photos)}</div>`).join('') : `<div class="sub">${T('No comments yet.')}</div>`}</div>
    <button class="btn ghost small" style="margin-top:10px" data-comment="${esc(refType)}|${esc(refId)}">+ ${T('Add comment / photo')}</button></div>`;
}
function bindComments(root) {
  $$('[data-comment]', root).forEach(b => b.onclick = () => {
    const [refType, refId] = b.dataset.comment.split('|');
    openForm({ title: 'Add comment', fields: [{ k: 'text', label: 'Comment', type: 'textarea' }, { k: 'photos', label: 'Photos', type: 'photos' }],
      submit: 'Post', onSubmit: v => optimistic('comments', { refType, refId, text: v.text + ((v.photos || []).length ? ' (' + v.photos.length + ' ' + T('photos uploading…') + ')' : '') },
        () => api('comment_add', { refType, refId, text: v.text, photos: v.photos }, { quiet: true })) });
  });
}
function waLink(text) { return 'https://wa.me/?text=' + encodeURIComponent(text); }
function waButton(text) { return `<a class="btn ghost small" href="${waLink(text)}" target="_blank" rel="noopener">${T('Copy for WhatsApp')}</a>`; }

/* ------------------------------------------------------------------ shell */
const NAV = [
  ['home', 'My work', 'home'], ['reports', 'Reports', 'report'], ['materials', 'Materials', 'box'], ['chat', 'Messages', 'chat'], ['more', 'More', 'menu']
];
const SECTIONS = [
  ['jobs', 'Jobs for builder', 'check'], ['drawings', 'Drawings', 'draw'], ['approvals', 'Approvals', 'check'], ['issues', 'Issues & objections', 'warn'], ['queries', 'Queries', 'q'],
  ['suggestions', 'Suggestions', 'bulb'], ['extrawork', 'Extra work', 'plus'], ['changes', 'Change register', 'swap'], ['approved', 'Approved materials', 'list'],
  ['contacts', 'Contacts', 'people'], ['documents', 'Documents', 'doc'], ['progress', 'Progress report', 'chart'], ['assistant', 'Assistant', 'spark'],
  ['settings', 'Settings', 'gear']
];
function sectionCount(key) {
  const mine = myPending();
  const map = { jobs: 'job', drawings: 'drawing', approvals: 'approval', issues: 'issue', queries: 'query', suggestions: 'suggestion', extrawork: 'extrawork', changes: 'change', approved: 'delivery' };
  return map[key] ? mine.filter(p => p.type === map[key]).length : 0;
}
function shell(route, inner, opts) {
  opts = opts || {};
  const base = route.split('/')[0];
  const navOn = k => (k === base || (k === 'more' && SECTIONS.some(s => s[0] === base)) || (k === 'reports' && base === 'report') || (k === 'materials' && base === 'delivery')) ? 'on' : '';
  const nNotif = unreadNotifs(), nChat = chatUnread(), nMine = myPending().length;
  const chips = opts.chips ? `<div class="chips" role="tablist" aria-label="${esc(T('Sub-projects'))}">${[['all', 'All']].concat((D().subprojects || []).map(s => [s.id, s.name])).map(([id, n]) =>
    `<button class="chip-btn ${S.sub === id ? 'on' : ''}" data-sub="${esc(id)}" role="tab" aria-selected="${S.sub === id}">${esc(T(n))}</button>`).join('')}</div>` : '';
  const initials = (me().name || '?').trim().charAt(0).toUpperCase();
  return `<div class="shell">
  <header class="top"><div class="top-row">
    <a class="brand" href="#home">${logo(26)}<span>Tathastu</span></a>
    <div class="top-actions">
      <button class="lang" data-lang aria-label="${esc(T('Language'))}">${S.lang === 'hi' ? 'EN' : 'हिं'}</button>
      <a class="icon-btn" href="#assistant" aria-label="${esc(T('Assistant'))}">${ic('spark', 22)}</a>
      <a class="icon-btn" href="#notifications" aria-label="${esc(T('Notifications'))}">${ic('bell', 22)}${nNotif ? `<span class="dot">${nNotif}</span>` : ''}</a>
      <a class="avatar" href="#settings" aria-label="${esc(T('Settings'))}">${esc(initials)}</a>
    </div></div>${chips}</header>
  <div class="body">
    <nav class="side" aria-label="${esc(T('Sections'))}">${NAV.slice(0, 4).concat(SECTIONS).map(([k, l]) => {
      const n = k === 'home' ? nMine : k === 'chat' ? nChat : sectionCount(k);
      return `<a href="#${k}" class="${navOn(k)}">${esc(T(l))}${n ? `<span class="tag t-red">${n}</span>` : ''}</a>`; }).join('')}</nav>
    <main class="main" id="main">${inner}</main>
  </div>
  <nav class="nav" aria-label="${esc(T('Main'))}">${NAV.map(([k, l, i]) => {
    const n = k === 'home' ? nMine : k === 'chat' ? nChat : k === 'more' ? SECTIONS.reduce((s, x) => s + sectionCount(x[0]), 0) : 0;
    return `<a href="#${k}" class="${navOn(k)}">${ic(i, 22)}${esc(T(l))}${n ? `<span class="dot">${n}</span>` : ''}</a>`; }).join('')}</nav>
</div>`;
}

/* ------------------------------------------------------------------ router */
const ROUTES = {};
function render() {
  document.documentElement.lang = S.lang === 'hi' ? 'hi' : 'en';
  const app = $('#app');
  if (!S.token || !S.data) { app.innerHTML = loginView(); bindLogin(); return; }
  const route = (location.hash || '#home').slice(1) || 'home';
  const [base, ...rest] = route.split('/');
  const fn = ROUTES[base] || ROUTES.home;
  let view;
  try { view = fn(rest.join('/')); } catch (e) { console.error(e); view = { html: `<div class="alert bad">${esc(T('Something went wrong on this screen.'))} ${esc(e.message)}</div>` }; }
  const scroll = window.scrollY, sameRoute = render._last === route;
  // Remember anything typed on this screen so a background update never wipes it.
  const keep = {}, ae = document.activeElement, focusId = sameRoute && ae && ae.id && app.contains(ae) ? ae.id : '';
  if (sameRoute) $$('#main input[id]:not([type=file]),#main textarea[id],#main select[id]', app).forEach(el => { keep[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
  const sel = focusId && ae.setSelectionRange ? [ae.selectionStart, ae.selectionEnd] : null;
  app.innerHTML = shell(route, view.html, view);
  render._last = route;
  bindShell(app);
  if (view.bind) view.bind($('#main'));
  bindComments(app); bindMics(app);
  Object.keys(keep).forEach(id => { const el = document.getElementById(id); if (el && app.contains(el)) { if (el.type === 'checkbox') el.checked = keep[id]; else if (keep[id] !== '') el.value = keep[id]; } });
  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) {} } }
  if (sameRoute) window.scrollTo(0, scroll); else { window.scrollTo(0, 0); const m = $('#main'); if (m) m.classList.add('enter'); }
}
function bindShell(app) {
  $$('[data-sub]', app).forEach(b => b.onclick = () => { S.sub = b.dataset.sub; store.set('sub', S.sub); render(); });
  const lb = $('[data-lang]', app);
  if (lb) lb.onclick = () => { S.lang = S.lang === 'hi' ? 'en' : 'hi'; store.set('lang', S.lang); store.set('langSet', true); render(); api('me_save', { lang: S.lang }, { quiet: true }).catch(() => {}); };
  $$('[data-go]', app).forEach(b => b.onclick = () => { location.hash = b.dataset.go; });
}
window.addEventListener('hashchange', () => { $('#sheet-root').innerHTML = ''; render(); });

/* ------------------------------------------------------------------ login */
function loginView() {
  const step = S.loginEmail ? 2 : 1;
  return `<div class="login"><div class="box">
    ${logo(56)}<h1>Tathastu</h1><p style="color:#B9C0CC;margin:0 0 20px">${T('Our new homes, one place for everyone.')}</p>
    <form id="login" class="stack" novalidate>
      ${step === 1 ? `<label class="f" for="em">${T('Your email')}</label><input class="in" id="em" type="email" autocomplete="email" inputmode="email" required placeholder="name@gmail.com">
        <button class="btn gold block" type="submit">${T('Send me a login code')}</button>`
      : `<div>${T('We sent a 6-digit code to')} <b>${esc(S.loginEmail)}</b></div>
        <label class="f" for="cd">${T('Login code')}</label><input class="in" id="cd" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required style="font-size:24px;letter-spacing:6px">
        <button class="btn gold block" type="submit">${T('Log in')}</button>
        <button class="btn ghost block" type="button" id="back" style="background:transparent;color:#fff;border-color:#4A5468">${T('Use a different email')}</button>`}
      <div style="display:flex;gap:8px;justify-content:center"><button type="button" class="lang" data-lang>${S.lang === 'hi' ? 'English' : 'हिंदी'}</button></div>
    </form></div></div>`;
}
function bindLogin() {
  const f = $('#login');
  $('[data-lang]').onclick = () => { S.lang = S.lang === 'hi' ? 'en' : 'hi'; store.set('lang', S.lang); store.set('langSet', true); render(); };
  if ($('#back')) $('#back').onclick = () => { S.loginEmail = ''; render(); };
  f.onsubmit = async e => {
    e.preventDefault();
    try {
      if (!S.loginEmail) {
        const em = $('#em').value.trim().toLowerCase(); if (!em.includes('@')) return toast(T('Enter your email.'));
        await api('auth_request', { email: em }); S.loginEmail = em; render(); toast(T('Code sent. Check your email.'));
      } else {
        const j = await api('auth_verify', { email: S.loginEmail, code: $('#cd').value.trim() });
        S.token = j.token; saveToken(j.token); S.loginEmail = ''; location.hash = '#home'; render();
        setTimeout(maybeAskPush, 1500);
      }
    } catch (err) { toast(err.message, 4000); }
  };
  const first = $('#em') || $('#cd'); if (first) first.focus();
}

/* ------------------------------------------------------------------ HOME / MY WORK */
/* ------------------------------------------------------------------ JOBS (work assigned to the builder) */
const JSTAT = { open: ['To do', 'amber'], reopened: ['Reopened: not complete', 'red'], done: ['Done: to check', 'blue'], closed: ['Checked & closed', 'green'], cancelled: ['Cancelled', 'gray'] };
const canAssignJob = () => !isRole('builder');
const jobOpen = j => j.status === 'open' || j.status === 'reopened';
const jobLate = j => jobOpen(j) && j.due && j.due < localDate();
function jobRow(j, quick) {
  const [sl, st] = JSTAT[j.status] || [j.status, 'gray'];
  return `<div class="row" style="align-items:center"><span class="bar b-${j.priority === 'Urgent' || jobLate(j) ? 'red' : jobOpen(j) ? 'orange' : st}"></span>
    <a class="grow" href="#job/${j.id}" style="text-decoration:none;color:inherit"><span class="t" style="display:block">${esc(j.title)}</span>
      <span class="s">${esc(SP(j.sub))} · ${T('from')} ${esc(U(j.by).name)}${j.due ? ' · ' + T('due by') + ' ' + esc(fdate(j.due)) : ''}</span><br>
      ${tag(sl, st)}${j.priority === 'Urgent' ? ' ' + tag('Urgent', 'red') : ''}${jobLate(j) ? ' ' + tag('Overdue', 'red') : ''}</a>
    ${quick && isRole('builder') && jobOpen(j) ? `<button class="btn green small" data-jobdone="${j.id}">${T('Done')} ✓</button>` : ''}</div>`;
}
function jobsCard() {
  const open = (D().jobs || []).filter(inSub).filter(jobOpen).sort((a, b) => (b.priority === 'Urgent') - (a.priority === 'Urgent') || String(a.due || '9').localeCompare(String(b.due || '9')));
  const toCheck = (D().jobs || []).filter(inSub).filter(j => j.status === 'done');
  return `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <div><h2 style="font-size:19px">${T('Jobs for builder')}</h2><div class="sub">${open.length} ${T('to do')}${toCheck.length ? ' · ' + toCheck.length + ' ' + T('done, to check') : ''}</div></div>
      <div class="btns" style="margin:0">${canAssignJob() ? `<button class="btn small" data-newjob>+ ${T('Assign job')}</button>` : ''}<a class="btn ghost small" href="#jobs">${T('All jobs')}</a></div></div>
    ${open.length ? open.slice(0, 8).map(j => jobRow(j, true)).join('') : `<div class="empty">${T('No open jobs.')}</div>`}</section>`;
}
function bindJobs(root) {
  $$('[data-newjob]', root).forEach(b => b.onclick = () => jobForm());
  $$('[data-jobdone]', root).forEach(b => b.onclick = ev => { ev.preventDefault(); jobDoneForm(b.dataset.jobdone); });
}
function jobForm() {
  openForm({ title: 'Assign job to builder', values: { sub: defSub(), priority: 'Normal' },
    intro: esc(T('It shows on the builder\'s dashboard. He marks it done when finished, and you check it.')),
    fields: [{ k: 'sub', label: 'Where', type: 'select', options: subOptions(true) }, { k: 'title', label: 'Job', req: true, placeholder: 'e.g. Shift kitchen window 1 ft to the left' },
      { k: 'details', label: 'Details', type: 'textarea' }, { k: 'due', label: 'Complete by (optional)', type: 'date' },
      { k: 'priority', label: 'Priority', type: 'seg', options: [['Low', 'Low'], ['Normal', 'Normal'], ['Urgent', 'Urgent']] },
      { k: 'files', label: 'Sketch, drawing or photo (optional)', type: 'files' }],
    submit: 'Assign to builder', onSubmit: v => act('job_create', v, 'Job sent to builder') });
}
function jobDoneForm(id) {
  const j = (D().jobs || []).find(x => x.id === id); if (!j) return;
  openForm({ title: 'Mark job done', intro: '<b>' + esc(j.title) + '</b>',
    fields: [{ k: 'agree', type: 'check', req: true, reqMsg: 'Tick the box to confirm the job is completed.', checkLabel: T('This job is completed as asked.') },
      { k: 'photos', label: 'Photo of the finished work', type: 'photos' }, { k: 'note', label: 'Note (optional)', type: 'textarea' }],
    submit: 'Mark done', submitTone: 'green', onSubmit: v => act('job_done', { id, agree: v.agree === true, photos: v.photos, note: v.note }, 'Marked done') });
}
ROUTES.jobs = (arg) => {
  const tab = arg === '~done' ? 'done' : arg === '~closed' ? 'closed' : 'open';
  const all = (D().jobs || []).filter(inSub);
  const pick = t => all.filter(j => t === 'open' ? jobOpen(j) : t === 'done' ? j.status === 'done' : j.status === 'closed' || j.status === 'cancelled');
  return { chips: true, html: listPage({ route: 'jobs', title: 'Jobs for builder', sub: 'Work assigned to the builder by owners, architect or vastu consultant',
    tabs: [['open', T('To do') + ' ' + pick('open').length], ['done', T('Done, to check') + ' ' + pick('done').length], ['closed', 'Closed']], tab,
    add: canAssignJob() ? `<button class="btn" data-newjob>+ ${T('Assign job')}</button>` : '', rows: newest(pick(tab)).map(j => jobRow(j, true)), empty: 'No jobs here.' }),
    bind: bindJobs };
};
ROUTES.job = (id) => {
  const j = (D().jobs || []).find(x => x.id === id); if (!j) return notFound();
  const [sl, st] = JSTAT[j.status] || [j.status, 'gray'];
  const checker = (me().id === j.by || isOwner());
  return { html: `<div class="stack">${header(j.title, tag(sl, st) + ' ' + tag(SP(j.sub)) + (j.priority === 'Urgent' ? ' ' + tag('Urgent', 'red') : '') + (jobLate(j) ? ' ' + tag('Overdue', 'red') : ''), T('Job for builder') + ' · ' + T('from') + ' ' + esc(U(j.by).name) + ' · ' + esc(ftime(j.createdAt)))}
    <section class="card"><div class="kv"><div><div class="k">${T('Complete by')}</div>${j.due ? esc(fdate(j.due)) : '—'}</div><div><div class="k">${T('Priority')}</div>${esc(T(j.priority || 'Normal'))}</div><div><div class="k">${T('Updated')}</div>${esc(ago(j.updatedAt))}</div></div>
      ${j.details ? `<p style="margin:10px 0">${esc(j.details)}</p>` : ''}${thumbs(j.files)}</section>
    ${j.doneAt ? `<section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Marked done by')} ${esc(U(j.doneBy).name)} · ${esc(ftime(j.doneAt))}</h3>${j.doneNote ? `<p style="margin:0 0 8px">${esc(j.doneNote)}</p>` : ''}${thumbs(j.donePhotos)}</section>` : ''}
    ${j.status === 'closed' ? `<div class="alert good"><b>${T('Checked & closed')}</b> · ${esc(U(j.checkedBy).name)} · ${esc(ftime(j.checkedAt))}${j.checkNote ? '<br>' + esc(j.checkNote) : ''}</div>` : ''}
    ${j.status === 'cancelled' ? `<div class="alert info">${T('Cancelled')} · ${esc(U(j.checkedBy).name)}${j.checkNote ? ': ' + esc(j.checkNote) : ''}</div>` : ''}
    <div class="btns">
      ${isRole('builder') && jobOpen(j) ? `<button class="btn green" data-jobdone="${j.id}">${T('Mark done')} ✓</button>` : ''}
      ${checker && j.status === 'done' ? `<button class="btn red" id="jreopen">${T('Not complete')}</button><button class="btn green" id="jok">${T('Checked, close')}</button>` : ''}
      ${checker && jobOpen(j) ? `<button class="btn ghost small" id="jcancel">${T('Cancel job')}</button>` : ''}
    </div>
    <div class="btns">${waButton('Tathastu job for builder (' + SP(j.sub) + '): ' + j.title + (j.due ? ' — by ' + j.due : '') + '. ' + T('Status') + ': ' + T(sl))}</div>
    ${commentsBlock('job', j.id)}</div>`,
    bind(root) {
      bindJobs(root);
      const on = (sel, fn) => { const el = $(sel, root); if (el) el.onclick = fn; };
      on('#jok', () => act('job_check', { id, decision: 'ok' }, 'Closed'));
      on('#jreopen', () => openForm({ title: 'Not complete', fields: [{ k: 'note', label: 'What is still pending', type: 'textarea', req: true }, { k: 'photos', label: 'Photos', type: 'photos' }], submit: 'Send back to builder', submitTone: 'redfill', onSubmit: v => act('job_check', { id, decision: 'reopen', note: v.note, photos: v.photos }, 'Sent back to builder') }));
      on('#jcancel', () => openForm({ title: 'Cancel job', fields: [{ k: 'note', label: 'Reason (optional)', type: 'textarea' }], submit: 'Cancel job', submitTone: 'redfill', onSubmit: v => act('job_check', { id, decision: 'cancel', note: v.note }, 'Job cancelled') }));
    } };
};
ROUTES.home = () => {
  const d = D(), mine = myPending().filter(inSub), all = (d.pending || []).filter(inSub);
  const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const rep = (d.reports || []).find(r => r.date === localDate());
  const workers = rep ? Object.values(rep.workers || {}).reduce((s, n) => s + (Number(n) || 0), 0) : 0;
  const openIssues = (d.issues || []).filter(i => i.status !== 'closed' && inSub(i)).length;
  const exp = expiryAlerts(), offList = (d.deliveries || []).filter(x => !x.onList && x.decision === 'pending');
  const iosBanner = isIOS() && !isStandalone() ? `<a class="alert info" href="#help" style="display:block;text-decoration:none">${T('Install Tathastu on this iPhone to get notifications: tap here for 3 easy steps.')}</a>` : '';
  const pushBanner = isStandalone() || !isIOS() ? pushPrompt() : '';
  const others = all.filter(p => !p.waiting.includes(me().id));
  return { chips: true, html: `<div class="stack">
    ${iosBanner}${pushBanner}
    <div class="page-head"><div><div class="sub">${esc(fdate(localDate()))} · ${esc(T(ROLE[me().role] || ''))}${isApprover() && approver() ? ' · ' + T('Approving owner') : ''}</div>
      <h1>${esc(T(greet))}, ${esc(me().name)}.</h1><div class="sub">${mine.length ? mine.length + ' ' + T(mine.length === 1 ? 'thing is waiting on you' : 'things are waiting on you') : T('Nothing is waiting on you right now.')}</div></div>
      <button class="btn" data-go="queries/new">+ ${T('Raise a query')}</button></div>
    <div class="grid3">
      <a class="stat" href="#report/${localDate()}" style="text-decoration:none;color:inherit"><b style="color:#B7791F">${rep ? workers : '—'}</b><span>${T('workers today')}</span></a>
      <a class="stat" href="#issues" style="text-decoration:none;color:inherit"><b style="color:#C2410C">${openIssues}</b><span>${T('open issues')}</span></a>
      <a class="stat" href="#approvals" style="text-decoration:none;color:inherit"><b>${all.length}</b><span>${T('pending in project')}</span></a>
    </div>
    ${exp.map(x => `<a class="alert ${x.days < 0 ? 'bad' : 'warn'}" style="display:block;text-decoration:none;color:inherit" href="#materials"><b>${T('Expiry alert')}:</b> ${esc(x.b.remaining)} ${esc(x.m.unit)} ${esc(x.m.name)} ${esc(x.b.make)} ${x.days < 0 ? T('expired on') : T('expire on')} ${esc(fdate(x.b.expiry))}${x.days >= 0 ? ' (' + x.days + ' ' + T('days') + ')' : ''}</a>`).join('')}
    ${offList.length ? `<a class="alert bad" style="display:block;text-decoration:none;color:inherit" href="#delivery/${offList[0].id}"><b>${T('Not on approved list')}:</b> ${offList.length} ${T('deliveries waiting for owner decision')}</a>` : ''}
    ${isRole('builder') ? todayCard(rep) + jobsCard() : ''}
    <div class="cols">
      <section class="card"><h2 style="font-size:19px">${T('Waiting on you')}</h2>
        ${mine.length ? mine.map(p => pendingRow(p, false)).join('') : `<div class="empty">${T('All clear.')} ✓</div>`}</section>
      <section class="card"><h2 style="font-size:19px">${T('Pending approvals & pendencies')}</h2><div class="sub">${T('Everything open in the project and who it is waiting on')}</div>
        ${others.length ? others.slice(0, 25).map(p => pendingRow(p, true)).join('') : `<div class="empty">${T('Nothing else pending.')}</div>`}</section>
    </div>
    ${isRole('builder') ? '' : jobsCard()}
    <div class="cols">
      ${isRole('builder') ? '' : todayCard(rep)}
      <section class="card"><h2 style="font-size:19px;margin-bottom:6px">${T('Sub-projects')}</h2>
        ${(d.subprojects || []).map(s => { const iss = (d.issues || []).filter(i => i.sub === s.id && i.status !== 'closed').length;
          const ap = (d.pending || []).filter(p => p.sub === s.id).length;
          return `<a class="row" href="#" data-pick="${s.id}"><span class="grow"><span class="t">${esc(s.name)}</span><span class="s" style="display:block">${T('Stage')}: ${esc(s.stage || '—')}</span></span><span class="s"><b style="color:#C2410C">${iss}</b> ${T('issues')} · <b>${ap}</b> ${T('pending')}</span></a>`; }).join('')}
      </section>
    </div>
    <section class="card"><h2 style="font-size:19px;margin-bottom:6px">${T('Recent activity')}</h2>
      ${(d.activity || []).slice(-12).reverse().map(a => `<div class="row"><span class="grow"><b>${esc(U(a.by).name)}</b> ${esc(a.text)}</span><span class="sub">${esc(ago(a.createdAt))}</span></div>`).join('') || `<div class="empty">${T('No activity yet.')}</div>`}
    </section></div>`,
    bind(root) {
      $$('[data-pick]', root).forEach(a => a.onclick = e => { e.preventDefault(); S.sub = a.dataset.pick; store.set('sub', S.sub); render(); });
      bindPush(root);
      bindJobs(root);
      const rm = $('#morning', root), re = $('#evening', root);
      if (rm) rm.onclick = () => reportSheet(localDate(), 'morning');
      if (re) re.onclick = () => reportSheet(localDate(), 'evening');
    } };
};
function todayCard(rep) {
  if (isRole('builder')) {
    const btns = reportButtons(rep);
    return `<section class="card"><h2 style="font-size:19px;margin-bottom:8px">${T("Today's site report")}</h2>${btns}</section>`;
  }
  if (!rep) return `<section class="card"><h2 style="font-size:19px">${T("Today's site report")}</h2><div class="empty">${T('Not filed yet.')}${isRole('builder') ? `<br><br><button class="btn gold" data-go="report/${localDate()}">${T('File morning plan')}</button>` : ''}</div></section>`;
  const w = Object.values(rep.workers || {}).reduce((s, n) => s + (Number(n) || 0), 0);
  const done = (rep.tasks || []).filter(t => t.status === 'done').length;
  return `<a class="card" href="#report/${rep.date}" style="background:var(--ink);color:#fff;text-decoration:none;display:block">
    <div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="font-size:19px">${T("Today's site report")}</h2><span style="font-size:13px;color:#B9C0CC">${rep.eveningAt ? T('evening filed') : T('morning plan only')}</span></div>
    <div style="display:flex;gap:18px;margin:10px 0"><div><div style="font-size:32px;font-weight:700;line-height:1;color:var(--gold)">${w}</div><div style="font-size:13px;color:#B9C0CC">${T('workers')}</div></div>
    <div><div style="font-size:32px;font-weight:700;line-height:1">${done}/${(rep.tasks || []).length}</div><div style="font-size:13px;color:#B9C0CC">${T('tasks done')}</div></div>
    <div><div style="font-size:32px;font-weight:700;line-height:1">${(rep.photos || []).length}</div><div style="font-size:13px;color:#B9C0CC">${T('photos')}</div></div></div>
    ${rep.pending ? `<div style="font-size:14px;color:#E5E7EB">${T('Pending')}: ${esc(rep.pending)}</div>` : ''}${rep.attention ? `<div style="font-size:14px;color:#FCD34D">${T('Attention')}: ${esc(rep.attention)}</div>` : ''}</a>`;
}

/* ------------------------------------------------------------------ PUSH NOTIFICATIONS */
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'Notification' in self && 'serviceWorker' in navigator && 'PushManager' in self && !!(S.data && S.data.vapidPublic);
const b64uBytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
function pushPrompt() {
  if (!pushSupported() || !D().pushReady) return '';
  if (Notification.permission === 'granted' && store.get('pushOk', false)) return '';
  if (Notification.permission === 'denied') return store.get('pushDeniedSeen', false) ? '' : `<div class="alert warn">${T('Notifications are blocked. Turn them on in your phone Settings → Notifications → Tathastu.')}</div>`;
  return `<div class="alert info" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 200px">${T('Get a phone alert when something needs you.')}</span><button class="btn small" data-push>${T('Turn on notifications')}</button></div>`;
}
function bindPush(root) { $$('[data-push]', root).forEach(b => b.onclick = () => enablePush(true)); }
let fbLoaded = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
async function enablePush(fromTap, showErrors) {
  try {
    if (!pushSupported()) { if (fromTap) toast(isIOS() && !isStandalone() ? T('First add Tathastu to the Home Screen, then open it from the icon.') : T('Notifications are not available on this phone.'), 4000); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { store.set('pushDeniedSeen', false); if (fromTap) toast(T('Notifications not allowed.')); render(); return; }
    // Tathastu's own push (standard web push, no Firebase): the phone subscribes with the server's key.
    const reg = await navigator.serviceWorker.ready, key = D().vapidPublic;
    let sub = await reg.pushManager.getSubscription();
    if (sub && store.get('pushKey', '') !== key) { try { await sub.unsubscribe(); } catch (e) {} sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(key) });
    await api('push_register', { sub: sub.toJSON() }, { quiet: true });
    store.set('pushOk', true); store.set('pushKey', key);
    if (fromTap) toast(T('Notifications are on.'));
    render();
  } catch (e) { if (fromTap) toast((showErrors ? T('Could not turn on notifications') + ': ' : '') + (e && e.message || e), 6000); }
}
function maybeAskPush() { if (pushSupported() && Notification.permission === 'granted') enablePush(false); }

ROUTES.help = () => ({ html: `<div class="stack"><div class="page-head"><h1>${T('Install Tathastu')}</h1></div>
  <section class="card"><h2 style="font-size:19px;margin-bottom:8px">iPhone / iPad</h2><ol style="margin:0;padding-left:20px;line-height:1.8">
    <li>${T('Open this page in Safari.')}</li><li>${T('Tap the Share button (square with an arrow), then "Add to Home Screen".')}</li>
    <li>${T('Open Tathastu from the new icon on your home screen and log in.')}</li><li>${T('Tap "Turn on notifications" and then Allow.')}</li></ol>
    <p class="sub">${T('Needs iOS 16.4 or newer. If you tapped "Don\'t Allow" by mistake: Settings → Notifications → Tathastu.')}</p></section>
  <section class="card"><h2 style="font-size:19px;margin-bottom:8px">Android</h2><ol style="margin:0;padding-left:20px;line-height:1.8">
    <li>${T('Open this page in Chrome.')}</li><li>${T('Tap ⋮ (three dots) → "Install app" or "Add to Home screen".')}</li><li>${T('Open Tathastu from the icon and tap "Turn on notifications".')}</li></ol></section>
  <section class="card"><h2 style="font-size:19px;margin-bottom:8px">${T('Voice typing')}</h2><p style="margin:0">${T('Tap the mic on your phone keyboard to speak in Hindi or English in any box. On Android the yellow mic button in forms also works.')}</p></section></div>` });

/* ------------------------------------------------------------------ NOTIFICATIONS */
ROUTES.notifications = () => {
  const list = (D().notifications || []).slice().reverse();
  return { html: `<div class="stack"><div class="page-head"><h1>${T('Notifications')}</h1>${list.some(n => !n.read) ? `<button class="btn ghost small" id="readall">${T('Mark all read')}</button>` : ''}</div>
    <section class="card">${list.length ? list.map(n => `<a class="row" href="#${esc(n.link || 'home')}" data-nid="${n.id}"><span class="bar ${n.read ? 'b-gray' : 'b-orange'}"></span><span class="grow"><span class="t" style="display:block">${esc(n.title)}</span><span class="s">${esc(n.body)}</span></span><span class="sub">${esc(ago(n.createdAt))}</span></a>`).join('') : `<div class="empty">${T('No notifications yet.')}</div>`}</section></div>`,
    bind(root) {
      const ra = $('#readall', root); if (ra) ra.onclick = () => { (D().notifications || []).forEach(n => { n.read = true; }); updateBadge(); render(); api('notif_read', { all: true }, { quiet: true }).catch(e => toast(e.message)); };
      $$('[data-nid]', root).forEach(a => a.addEventListener('click', () => api('notif_read', { ids: [a.dataset.nid] }, { quiet: true }).catch(() => {})));
    } };
};

/* ------------------------------------------------------------------ MORE */
ROUTES.more = () => ({ html: `<div class="stack"><div class="page-head"><div><h1>${esc(me().name)}</h1><div class="sub">${esc(T(ROLE[me().role]))}${me().title ? ' · ' + esc(me().title) : ''}</div></div></div>
  <div class="tiles">${SECTIONS.map(([k, l, i]) => { const n = sectionCount(k); return `<a class="tile" href="#${k}">${ic(i, 26)}${esc(T(l))}${n ? `<span class="dot">${n}</span>` : ''}</a>`; }).join('')}
  <a class="tile" href="#help">${ic('shield', 26)}${T('Install & help')}</a></div>${pushCard()}</div>`, bind: bindPushCard });
// Status of phone notifications on this device, with a button that shows any error instead of failing quietly.
function pushStatus() {
  if (!('Notification' in self) || !('serviceWorker' in navigator) || !('PushManager' in self)) return isIOS() && !isStandalone() ? ['Open Tathastu from the home-screen icon to use notifications.', 'warn'] : ['This phone or browser cannot show notifications.', 'warn'];
  if (Notification.permission === 'denied') return ['Blocked. Turn on in phone Settings → Notifications → Tathastu.', 'bad'];
  if (Notification.permission === 'granted' && store.get('pushKey', '') === D().vapidPublic) return ['On for this phone.', 'good'];
  return ['Off for this phone.', 'warn'];
}
function pushCard() {
  const [msg, tone] = pushStatus();
  return `<section class="card"><h2 style="font-size:19px;margin-bottom:6px">${ic('bell', 20)} ${T('Phone notifications')}</h2>
    <div class="alert ${tone}" id="pushst">${esc(T(msg))}</div>
    <div class="btns" style="margin-top:8px"><button class="btn gold" id="pushon">${T(tone === 'good' ? 'Turn on again' : 'Turn on notifications')}</button><button class="btn ghost" id="pushtest">${T('Send me a test')}</button></div></section>`;
}
function bindPushCard(root) {
  const on = $('#pushon', root), tst = $('#pushtest', root);
  if (on) on.onclick = async () => { on.disabled = true; store.set('pushKey', ''); await enablePush(true, true); on.disabled = false; render(); };
  if (tst) tst.onclick = async () => { try { const r = await api('push_test', {}); toast(r.phones ? T('Test sent. It should appear in a few seconds.') + ' (' + r.phones + ')' : T('No phone is turned on yet. Tap Turn on notifications first.'), 5000); } catch (e) { toast(e.message, 5000); } };
}

/* ------------------------------------------------------------------ list helper */
function listPage(o) {
  const tabs = o.tabs ? `<div class="tabs">${o.tabs.map(([k, l]) => `<a href="#${o.route}${k === o.tabs[0][0] ? '' : '/~' + k}" class="${o.tab === k ? 'on' : ''}">${esc(T(l))}</a>`).join('')}</div>` : '';
  return `<div class="stack"><div class="page-head"><div><h1>${esc(T(o.title))}</h1>${o.sub ? `<div class="sub">${esc(T(o.sub))}</div>` : ''}</div>${o.add || ''}</div>${tabs}${o.before || ''}
    <section class="card">${o.rows.length ? o.rows.join('') : `<div class="empty">${esc(T(o.empty || 'Nothing here yet.'))}</div>`}</section>${o.after || ''}</div>`;
}
const itemRow = (href, tone, label, title, sub, right) => `<a class="row" href="${href}"><span class="bar b-${tone}"></span><span class="grow">${label ? `<span class="s" style="font-weight:600">${label}</span>` : ''}<span class="t" style="display:block">${esc(title)}</span><span class="s">${sub}</span></span>${right || ''}</a>`;
const newest = arr => arr.slice().sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)));
const notFound = () => ({ html: `<div class="empty">${T('Not found. It may have been removed.')}</div>` });
const tl = (cls, txt) => `<div class="${cls}">${txt}</div>`;
const header = (title, chipsHtml, sub) => `<div class="page-head"><div>${sub ? `<div class="sub">${sub}</div>` : ''}<h1>${esc(title)}</h1><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">${chipsHtml || ''}</div></div></div>`;

/* ------------------------------------------------------------------ DRAWINGS */
const DSTAT = {
  review: ['Waiting for approval', 'amber'], rejected: ['Rejected: architect to revise', 'red'], approved: ['Approved: architect to push to builder', 'blue'],
  pushed: ['With builder: acknowledge or object', 'blue'], objection: ['Builder objection', 'red'], gfc: ['Good for construction', 'green'],
  superseded: ['Superseded', 'gray'], replaced: ['Replaced by newer revision', 'gray']
};
const dstat = d => isRefK(kindOf(d)) && d.status === 'approved' ? ['Approved', 'green'] : (DSTAT[d.status] || [d.status, 'gray']);
ROUTES.drawings = (arg) => {
  const tab = arg === '~old' ? 'old' : 'current';
  const groups = {}, kf = S.dkind || '';
  (D().drawings || []).filter(inSub).filter(d => !kf || kindOf(d) === kf).forEach(d => { (groups[d.group] = groups[d.group] || []).push(d); });
  const kinds = [...new Set((D().drawings || []).map(kindOf))];
  const filter = kinds.length > 1 ? `<div class="chips2" style="margin:0 0 8px">${[['', 'All types']].concat(kinds.map(k => [k, DKIND[k][0]])).map(([k, l]) => `<button type="button" class="chip2 ${kf === k ? 'on' : ''}" data-dk="${k}">${esc(T(l))}</button>`).join('')}</div>` : '';
  const rows = Object.values(groups).map(revs => revs.sort((a, b) => b.rev - a.rev)).filter(revs => tab === 'old' || true)
    .flatMap(revs => tab === 'current' ? [revs.find(r => r.status !== 'superseded' && r.status !== 'replaced') || revs[0]] : revs.filter(r => r.status === 'superseded' || r.status === 'replaced'))
    .filter(Boolean).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .map(d => { const [lbl, tone] = dstat(d);
      return `<a class="row" href="#drawing/${d.id}"><span style="width:56px;height:56px;flex:none;border-radius:8px;overflow:hidden;background:#E8EEF7;border:1px solid #C7D2E3">${d.files && d.files[0] ? `<img loading="lazy" src="${driveThumb(d.files[0].id, 160)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ''}</span>
      <span class="grow"><span class="t" style="display:block">${esc(SP(d.sub))} · ${esc(d.title)}</span><span class="s">${T('Rev')} ${esc(d.rev)} · ${esc(fdate(d.updatedAt))}</span><br>${tag(DKIND[kindOf(d)][0], DKIND[kindOf(d)][1])} ${tag(lbl, tone)}</span></a>`; });
  if (filter) rows.unshift(filter);
  if (filter && rows.length === 1) rows.push(`<div class="empty">${T('No drawings of this type.')}</div>`);
  return { chips: true, html: listPage({ route: 'drawings', title: 'Drawings', sub: 'Architect issues → owner (and vastu if needed) approve → pushed to builder → builder acknowledges', tabs: [['current', 'Current'], ['old', 'Old revisions']], tab,
    add: (isRole('architect') ? `<button class="btn" id="newdwg">+ ${T('Issue drawing')}</button>` : '') + (isApprover() ? `<button class="btn ghost" id="finaldwg">+ ${T('Add finalised drawing')}</button>` : ''), rows, empty: 'No drawings yet.' }),
    bind(root) { const b = $('#newdwg', root); if (b) b.onclick = () => drawingForm(); const f = $('#finaldwg', root); if (f) f.onclick = () => finalDrawingForm();
      $$('[data-dk]', root).forEach(x => x.onclick = () => { S.dkind = x.dataset.dk; render(); }); } };
};
function drawingForm(group) {
  const prev = group ? (D().drawings || []).filter(d => d.group === group).sort((a, b) => b.rev - a.rev)[0] : null;
  const k0 = prev ? kindOf(prev) : 'architectural';
  openForm({ title: prev ? 'Issue new revision' : 'Issue drawing', values: { sub: prev ? prev.sub : defSub(), title: prev ? prev.title : '', needVastu: prev ? prev.vastu !== 'na' : !['plumbing', 'electrical', 'structural'].includes(k0), kind: k0, viewers: prev ? (prev.viewers || []) : DKIND[k0][2] },
    intro: prev ? esc(T('Current')) + ': ' + esc(prev.title) + ' · Rev ' + esc(prev.rev) + '. ' + esc(T('The new revision goes for approval again.')) : esc(T('It goes to the approving owner (and the vastu consultant if ticked). After approval, you push it to the builder.')),
    fields: [{ k: 'kind', label: 'Type', type: 'select', options: kindOptions(), onChange: (v, root) => setViewerButtons(root, DKIND[v.kind][2]) },
      { k: 'sub', label: 'For', type: 'select', options: subOptions(true) }, { k: 'title', label: 'Drawing name', req: true, placeholder: 'e.g. Ground floor plan' },
      { k: 'note', label: prev ? 'What changed in this revision' : 'Note', type: 'textarea', req: !!prev }, { k: 'files', label: 'Drawing file (PDF or photo)', type: 'files', req: true },
      { k: 'viewers', label: 'Who else can see it', type: 'multi', options: viewerOptions(), help: 'Owners, architect and vastu consultant always see every drawing. The builder sees it only after the owner approves it.' },
      { k: 'needVastu', type: 'check', checkLabel: 'Needs vastu consultant approval', help: 'Untick for drawings vastu does not need to approve, e.g. structural, electrical or plumbing.' }],
    submit: 'Send for approval', onSubmit: v => act('drawing_upload', Object.assign(v, { group: group || '' }), 'Drawing sent for approval') });
}
function setViewerButtons(root, list) {
  $$('#f_viewers button', root).forEach(b => { const on = list.includes(b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
// Approving owner adds a drawing that is already final: approved straight away, no approval round.
function finalDrawingForm(group) {
  const prev = group ? (D().drawings || []).filter(d => d.group === group).sort((a, b) => b.rev - a.rev)[0] : null;
  openForm({ title: prev ? 'Add finalised revision' : 'Add finalised drawing', introTone: 'info',
    intro: esc(T('For drawings that are already final. It is recorded as approved by you, with no approval round.')),
    values: { sub: prev ? prev.sub : defSub(), title: prev ? prev.title : '', directTo: 'builder', kind: prev ? kindOf(prev) : 'architectural', viewers: prev ? (prev.viewers || []) : [], share: 'no' },
    fields: [{ k: 'kind', label: 'Type', type: 'select', options: kindOptions(), onChange: (v, root) => setViewerButtons(root, DKIND[v.kind][2]) },
      { k: 'sub', label: 'For', type: 'select', options: subOptions(true) }, { k: 'title', label: 'Drawing name', req: true, placeholder: 'e.g. Ground floor plan' },
      { k: 'note', label: 'Note', type: 'textarea' }, { k: 'files', label: 'Drawing file (PDF or photo)', type: 'files', req: true },
      { k: 'viewers', label: 'Who else can see it', type: 'multi', options: viewerOptions(), help: 'Owners, architect and vastu consultant always see every drawing.' },
      { k: 'directTo', label: 'Next step', type: 'seg', options: [['builder', 'Send to builder to accept'], ['site', 'Already in use at site']],
        help: 'Already in use at site marks it Good for construction straight away.', show: v => !isRefK(v.kind) },
      { k: 'share', label: 'Show to the builder?', type: 'seg', options: [['no', 'No'], ['yes', 'Yes']], show: v => isRefK(v.kind) }],
    submit: 'Approve and add', submitTone: 'green', onSubmit: v => act('drawing_upload', Object.assign(v, { group: group || '', direct: true, builderShare: v.share === 'yes' }), 'Finalised drawing added') });
}
ROUTES.drawing = (id) => {
  const d = (D().drawings || []).find(x => x.id === id); if (!d) return notFound();
  const [lbl, tone] = dstat(d), kd = kindOf(d), ref = isRefK(kd);
  const revs = (D().drawings || []).filter(x => x.group === d.group).sort((a, b) => b.rev - a.rev);
  const vt = d.vastu === 'approved' || d.vastu === 'na' ? 'done' : d.vastu === 'rejected' ? 'bad' : 'now', ot = d.owner === 'approved' ? 'done' : d.owner === 'rejected' ? 'bad' : 'now';
  const canVote = d.status === 'review' && ((isRole('vastu') && d.vastu === 'pending') || (isApprover() && d.owner === 'pending'));
  const btns = [];
  if (canVote) btns.push(`<button class="btn red" data-vote="rejected">${T('Reject')}</button><button class="btn green" data-vote="approved">${T('Approve')}</button>`);
  if (isRole('architect') && d.status === 'approved' && !ref) btns.push(`<button class="btn gold" id="push">${T('Push to builder')}</button>`);
  if (isRole('builder') && d.status === 'pushed' && d.builder === 'pending') btns.push(`<button class="btn red" id="object">${T('Raise objection')}</button><button class="btn green" id="accept">${T('Acknowledge & accept')}</button>`);
  if ((isOwner() || isRole('architect')) && d.status === 'review' && (d.vastu === 'pending' || d.vastu === 'na')) btns.push(`<button class="btn ghost small" id="vtog">${d.vastu === 'na' ? T('Also ask vastu approval') : T('Vastu not needed')}</button>`);
  if (d.direct && isApprover() && d.rev === revs[0].rev && ['pushed', 'objection', 'gfc'].includes(d.status)) btns.push(`<button class="btn ghost" id="finalrev">${T('Add finalised revision')}</button>`);
  if (isRole('architect') && d.status === 'objection') btns.push(`<button class="btn ghost" id="clarify">${T('Clarify (no change)')}</button>`);
  if (isRole('architect') && ['review', 'rejected', 'approved', 'objection', 'pushed', 'gfc'].includes(d.status) && d.rev === revs[0].rev) btns.push(`<button class="btn" id="newrev">${T('Issue new revision')}</button>`);
  const canEditAccess = isOwner() || isRole('architect');
  const accessCard = `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="font-size:17px">${ic('people', 18)} ${T('Who can see this')}</h3>${canEditAccess ? `<button class="btn ghost small" id="access">${T('Change')}</button>` : ''}</div>
    <div class="sub" style="margin-top:6px">${T('Owners, architect, vastu consultant')}${viewerNames(d).length ? ', ' + viewerNames(d).map(esc).join(', ') : ''}</div>
    <div class="sub">${T('Builder')}: ${ref ? (d.builderShare ? T('yes, shared by owner') + (d.status === 'approved' ? '' : ' (' + T('after approval') + ')') : T('no')) : T('after owner approval and push')}</div></section>`;
  return { html: `<div class="stack">${header(d.title, tag(lbl, tone) + ' ' + tag(DKIND[kd][0], DKIND[kd][1]) + ' ' + tag(SP(d.sub), 'gray'), T(ref ? DKIND[kd][0] : 'Drawing') + ' · Rev ' + esc(d.rev))}
    ${d.status === 'superseded' || d.status === 'replaced' ? `<div class="alert bad"><b>${T('Do not build from this revision.')}</b> ${T('A newer revision exists.')}</div>` : ''}
    ${d.status === 'gfc' ? (d.builderBy ? `<div class="alert good"><b>${T('Good for construction.')}</b> ${T('Approved, and acknowledged by the builder as agreed and accepted')} · ${esc(U(d.builderBy).name)} · ${esc(ftime(d.builderAt))}</div>`
      : `<div class="alert good"><b>${T('Good for construction.')}</b> ${T('Finalised drawing, marked final by owner (already in use at site)')} · ${esc(U(d.ownerBy).name)} · ${esc(ftime(d.ownerAt))}</div>`) : ''}
    ${d.direct ? `<div class="alert info">${T('Finalised drawing: approved directly by the owner, without an approval round.')}</div>` : ''}
    <section class="card">${thumbs(d.files)}${d.note ? `<p style="margin:10px 0 0"><b>${T('Note')}:</b> ${esc(d.note)}</p>` : ''}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:10px">${T('Approval trail')}</h3><div class="timeline">
      ${tl('done', `<b>${T(d.direct ? 'Added as finalised by' : 'Issued by')} ${esc(U(d.createdBy).name)}</b> · ${esc(ftime(d.createdAt))}`)}
      ${tl(vt, `<b>${T('Vastu consultant')}:</b> ${esc(T(d.direct ? 'not asked (finalised drawing)' : d.vastu === 'na' ? 'not needed for this drawing' : d.vastu || 'pending'))}${d.vastuBy ? ' · ' + esc(U(d.vastuBy).name) + ' · ' + esc(ftime(d.vastuAt)) : ''}${d.vastuNote ? `<br>"${esc(d.vastuNote)}"` : ''}`)}
      ${tl(ot, `<b>${T('Approving owner')}:</b> ${esc(T(d.owner || 'pending'))}${d.ownerBy ? ' · ' + esc(U(d.ownerBy).name) + ' · ' + esc(ftime(d.ownerAt)) : ''}${d.ownerNote ? `<br>"${esc(d.ownerNote)}"` : ''}`)}
      ${ref ? '' : tl(d.pushedAt || (d.direct && d.status === 'gfc') ? 'done' : '', `<b>${T('Pushed to builder')}</b>${d.pushedAt ? ' · ' + esc(ftime(d.pushedAt)) : d.direct ? ' — ' + T('not needed, already in use at site') : ' — ' + T('after both approve')}`)}
      ${tl(d.builder === 'accepted' ? 'done' : d.builder === 'objected' ? 'bad' : d.builder === 'pending' ? 'now' : '', `<b>${T('Builder acknowledgement')}:</b> ${esc(T(d.builder === 'accepted' ? 'agreed and accepted for construction' : d.builder || 'not yet'))}${d.builderBy ? ' · ' + esc(U(d.builderBy).name) + ' · ' + esc(ftime(d.builderAt)) : ''}${d.builderNote ? `<br>"${esc(d.builderNote)}"` : ''}`)}
    </div></section>
    ${btns.length ? `<div class="btns">${btns.join('')}</div>` : ''}
    ${accessCard}
    <div class="btns"><button class="btn ghost small" data-go="queries/new?ref=drawing:${d.id}">${T('Ask a query on this drawing')}</button>${waButton('Tathastu · ' + d.title + ' Rev ' + d.rev + ' (' + SP(d.sub) + '): ' + T(lbl))}</div>
    ${commentsBlock('drawing', d.id)}
    ${revs.length > 1 ? `<section class="card"><h3 style="font-size:17px;margin-bottom:4px">${T('All revisions')}</h3>${revs.map(r => `<a class="row" href="#drawing/${r.id}"><span class="grow">Rev ${esc(r.rev)} · ${esc(fdate(r.createdAt))}${r.note ? ' · ' + esc(r.note) : ''}</span>${tag(dstat(r)[0], dstat(r)[1])}</a>`).join('')}</section>` : ''}
  </div>`, bind(root) {
    $$('[data-vote]', root).forEach(b => b.onclick = () => { const dec = b.dataset.vote;
      const shareQ = dec === 'approved' && ref && isOwner();
      openForm({ title: dec === 'approved' ? 'Approve drawing' : 'Reject drawing', values: { share: d.builderShare ? 'yes' : 'no' },
        fields: [{ k: 'note', label: dec === 'approved' ? 'Remark (optional)' : 'Reason for rejecting', type: 'textarea', req: dec !== 'approved' }]
          .concat(shareQ ? [{ k: 'share', label: 'Show to the builder?', type: 'seg', options: [['no', 'No'], ['yes', 'Yes']] }] : []),
        submit: dec === 'approved' ? 'Approve' : 'Reject', submitTone: dec === 'approved' ? 'green' : 'redfill',
        onSubmit: v => act('drawing_vote', Object.assign({ id, decision: dec, note: v.note }, shareQ ? { builderShare: v.share === 'yes' } : {}), 'Saved') }); });
    const on = (sel, fn) => { const el = $(sel, root); if (el) el.onclick = fn; };
    on('#push', () => act('drawing_push', { id }, 'Pushed to builder'));
    on('#accept', () => openForm({ title: 'Acknowledge & accept drawing', introTone: 'warn',
      intro: '<b>' + esc(d.title) + ' · Rev ' + esc(d.rev) + '</b><br>' + esc(T('This is your formal acknowledgement. It is recorded with your name and time and cannot be undone.')),
      fields: [{ k: 'agree', type: 'check', req: true, reqMsg: 'Tick the box to confirm you agree to and accept this drawing.', checkLabel: T('I have received and understood this drawing, and I agree to and accept it for construction.') },
        { k: 'note', label: 'Remark (optional)', type: 'textarea' }],
      submit: 'Acknowledge & accept', submitTone: 'green', onSubmit: v => act('drawing_builder', { id, decision: 'accepted', agree: v.agree === true, note: v.note }, 'Acknowledged and accepted') }));
    on('#vtog', () => act('drawing_vastu', { id, need: d.vastu === 'na' }, 'Saved'));
    on('#object', () => openForm({ title: 'Raise objection on drawing', fields: [{ k: 'note', label: 'What is the problem?', type: 'textarea', req: true }, { k: 'photos', label: 'Site photos (optional)', type: 'photos' }], submit: 'Send objection', submitTone: 'redfill', onSubmit: v => act('drawing_builder', { id, decision: 'objected', note: v.note, photos: v.photos }, 'Objection sent') }));
    on('#clarify', () => openForm({ title: 'Clarify objection', intro: esc(T('Use this when no drawing change is needed. To change the drawing, issue a new revision instead.')), fields: [{ k: 'note', label: 'Clarification', type: 'textarea', req: true }, { k: 'photos', label: 'Sketch or photo (optional)', type: 'photos' }], submit: 'Send to builder', onSubmit: v => act('drawing_clarify', { id, note: v.note, photos: v.photos }, 'Sent') }));
    on('#newrev', () => drawingForm(d.group));
    on('#finalrev', () => finalDrawingForm(d.group));
    on('#access', () => openForm({ title: 'Who can see this', values: { viewers: d.viewers || [], share: d.builderShare ? 'yes' : 'no' },
      intro: esc(T('Owners, architect and vastu consultant always see every drawing.')),
      fields: [{ k: 'viewers', label: 'Also show to', type: 'multi', options: viewerOptions() }]
        .concat(ref && isOwner() ? [{ k: 'share', label: 'Show to the builder?', type: 'seg', options: [['no', 'No'], ['yes', 'Yes']] }] : []),
      submit: 'Save', onSubmit: v => act('drawing_access', Object.assign({ id, viewers: v.viewers || [] }, ref && isOwner() ? { builderShare: v.share === 'yes' } : {}), 'Saved') }));
  } };
};

/* ------------------------------------------------------------------ APPROVALS */
const AKIND = { general: ['Approval', 'green'], hold: ['Hold point · before casting', 'red'], cover: ['Check before covering', 'purple'] };
ROUTES.approvals = (arg) => {
  const tab = arg === '~done' ? 'done' : 'open';
  const pend = (D().pending || []).filter(inSub).filter(p => ['drawing', 'extrawork', 'change', 'approval', 'delivery'].includes(p.type));
  const items = newest((D().approvals || []).filter(inSub).filter(a => tab === 'open' ? a.status === 'pending' : a.status !== 'pending'));
  const rows = tab === 'open' ? pend.map(p => pendingRow(p, true)) : items.map(a => itemRow('#approval/' + a.id, a.status === 'approved' ? 'green' : 'red', esc(T(AKIND[a.kind][0])), a.title, esc(SP(a.sub)) + ' · ' + esc(fdate(a.createdAt)), tag(a.status, a.status === 'approved' ? 'green' : 'red')));
  return { chips: true, html: listPage({ route: 'approvals', title: 'Approvals', sub: 'Drawings, extra work, changes, sign-offs and materials waiting for a decision', tabs: [['open', 'Pending'], ['done', 'Decided sign-offs']], tab,
    add: ['owner', 'architect', 'builder'].includes(me().role) ? `<button class="btn" id="newap">+ ${T('Ask for sign-off')}</button>` : '', rows, empty: tab === 'open' ? 'Nothing pending.' : 'No decided sign-offs yet.' }),
    bind(root) { const b = $('#newap', root); if (b) b.onclick = approvalForm; } };
};
function approvalForm() {
  openForm({ title: 'Ask for sign-off', values: { kind: isRole('builder') ? 'hold' : 'general', sub: defSub() },
    fields: [{ k: 'kind', label: 'Type', type: 'seg', options: [['hold', 'Before casting'], ['cover', 'Before covering pipes/wires'], ['general', 'Other approval']] },
      { k: 'sub', label: 'For', type: 'select', options: subOptions(true) }, { k: 'title', label: 'What needs sign-off', req: true, placeholder: 'e.g. First-floor slab ready to cast' },
      { k: 'body', label: 'Details', type: 'textarea' }, { k: 'files', label: 'Photos / files', type: 'files', help: 'Required for checks before covering' },
      { k: 'required', label: 'Who must approve', type: 'multi', options: peopleOptions(), show: v => v.kind === 'general' },
      { k: 'n', type: 'note', label: 'Architect and approving owner will be asked automatically.', show: v => v.kind !== 'general' }],
    submit: 'Send', onSubmit: v => act('approval_create', v, 'Sent for sign-off') });
}
ROUTES.approval = (id) => {
  const a = (D().approvals || []).find(x => x.id === id); if (!a) return notFound();
  const [kl, kt] = AKIND[a.kind] || AKIND.general, votes = a.votes || {};
  const mine = a.status === 'pending' && (a.required || []).includes(me().id) && !votes[me().id];
  return { html: `<div class="stack">${header(a.title, tag(kl, kt) + ' ' + tag(a.status, a.status === 'approved' ? 'green' : a.status === 'rejected' ? 'red' : 'amber') + ' ' + tag(SP(a.sub)), T('Asked by') + ' ' + esc(U(a.by).name) + ' · ' + esc(ftime(a.createdAt)))}
    ${a.kind === 'hold' && a.status !== 'approved' ? `<div class="alert bad"><b>${T('Do not cast concrete until everyone signs.')}</b></div>` : ''}
    <section class="card">${a.body ? `<p style="margin:0 0 10px">${esc(a.body)}</p>` : ''}${thumbs(a.files)}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:8px">${T('Sign-offs')}</h3>${(a.required || []).map(uid => { const v = votes[uid];
      return `<div class="row"><span class="grow">${esc(U(uid).name)} <span class="sub">· ${esc(T(ROLE[U(uid).role] || ''))}</span>${v && v.note ? `<br><span class="s">"${esc(v.note)}"</span>` : ''}</span>${v ? tag(v.v, v.v === 'approved' ? 'green' : 'red') + ` <span class="sub">${esc(fdate(v.at))}</span>` : tag('pending', 'amber')}</div>`; }).join('')}</section>
    ${mine ? `<div class="btns"><button class="btn red" data-v="rejected">${T('Reject')}</button><button class="btn green" data-v="approved">${T('Approve')}</button></div>` : ''}
    ${commentsBlock('approval', a.id)}</div>`,
    bind(root) { $$('[data-v]', root).forEach(b => b.onclick = () => { const dec = b.dataset.v;
      openForm({ title: dec === 'approved' ? 'Approve' : 'Reject', fields: [{ k: 'note', label: dec === 'approved' ? 'Remark (optional)' : 'Reason', type: 'textarea', req: dec !== 'approved' }], submit: dec === 'approved' ? 'Approve' : 'Reject', submitTone: dec === 'approved' ? 'green' : 'redfill', onSubmit: v => act('approval_vote', { id, decision: dec, note: v.note }, 'Saved') }); }); } };
};

/* ------------------------------------------------------------------ ISSUES */
const ISTAT = { open: ['Open', 'red'], working: ['Working', 'amber'], fixed: ['Fixed – to check', 'blue'], reopened: ['Reopened', 'red'], closed: ['Closed', 'green'] };
ROUTES.issues = (arg) => {
  const tab = arg === '~fixed' ? 'fixed' : arg === '~closed' ? 'closed' : 'open';
  const list = newest((D().issues || []).filter(inSub).filter(i => tab === 'open' ? ['open', 'working', 'reopened'].includes(i.status) : i.status === tab));
  const rows = list.map(i => `<a class="row" href="#issue/${i.id}">${i.photos && i.photos[0] ? `<span style="width:60px;height:60px;flex:none;border-radius:8px;overflow:hidden;background:#E7E3DA"><img loading="lazy" src="${driveThumb(i.photos[0].id, 160)}" alt="" style="width:100%;height:100%;object-fit:cover"></span>` : `<span class="bar b-${i.kind === 'objection' ? 'red' : 'orange'}"></span>`}
    <span class="grow">${i.kind === 'objection' ? tag('Architect objection', 'red') : tag(T('Defect') + ' · ' + T(i.severity), i.severity === 'High' ? 'orange' : 'amber')} <span class="sub">${esc(SP(i.sub))} · ${esc(ago(i.createdAt))}</span>
    <span class="t" style="display:block">${esc(i.title)}</span><span class="s">${T('Assigned to')} ${esc(U(i.assignee).name)}${i.subcon ? ' · ' + esc(subconName(i.subcon)) : ''} · ${esc(T(ISTAT[i.status][0]))}</span></span></a>`);
  const n = s => (D().issues || []).filter(inSub).filter(i => s === 'open' ? ['open', 'working', 'reopened'].includes(i.status) : i.status === s).length;
  return { chips: true, html: listPage({ route: 'issues', title: 'Issues & objections', tabs: [['open', T('Open') + ' ' + n('open')], ['fixed', T('Fixed, to check') + ' ' + n('fixed')], ['closed', 'Closed']], tab,
    add: `<button class="btn" id="newiss">+ ${T('Report issue')}</button>`, rows, empty: 'No issues here.' }),
    bind(root) { $('#newiss', root).onclick = () => issueForm(); } };
};
const subconName = id => { const s = (D().subcons || []).find(x => x.id === id); return s ? s.trade + ' · ' + s.name : ''; };
function issueForm(pre) {
  const assignees = peopleOptions(u => ['builder', 'other', 'architect'].includes(u.role));
  const builder = (D().users || []).find(u => u.role === 'builder' && u.active);
  openForm({ title: 'Report an issue', values: Object.assign({ kind: 'defect', sub: defSub(), severity: 'Medium', assignee: builder ? builder.id : '' }, pre || {}),
    fields: [
      ...(isRole('architect') || isOwner() ? [{ k: 'kind', label: 'Type', type: 'seg', options: [['defect', 'Quality defect'], ['objection', 'Architect objection']] }] : []),
      { k: 'sub', label: 'Where', type: 'select', options: subOptions(true) }, { k: 'location', label: 'Floor / room', placeholder: 'e.g. GF kitchen, east wall' },
      { k: 'title', label: 'What is wrong', req: true }, { k: 'body', label: 'Details', type: 'textarea' },
      { k: 'severity', label: 'How serious', type: 'seg', options: [['Low', 'Low'], ['Medium', 'Medium'], ['High', 'High']] },
      { k: 'photos', label: 'Photos', type: 'photos' }, { k: 'assignee', label: 'Responsible', type: 'select', options: assignees },
      { k: 'subcon', label: 'Sub-contractor (optional)', type: 'select', options: [['', '—']].concat((D().subcons || []).map(s => [s.id, s.trade + ' · ' + s.name])) }],
    submit: 'Report', onSubmit: v => act('issue_create', v, 'Issue reported') });
}
ROUTES.issue = (id) => {
  const i = (D().issues || []).find(x => x.id === id); if (!i) return notFound();
  const [sl, st] = ISTAT[i.status] || [i.status, 'gray'];
  const mineToFix = i.assignee === me().id && ['open', 'working', 'reopened'].includes(i.status);
  const checker = (me().id === i.by || isOwner() || isRole('architect')) && i.status === 'fixed';
  const steps = ['open', 'working', 'fixed', 'closed'], idx = steps.indexOf(i.status === 'reopened' ? 'open' : i.status);
  return { html: `<div class="stack">${header(i.title, (i.kind === 'objection' ? tag('Architect objection', 'red') : tag(T('Defect') + ' · ' + T(i.severity), 'orange')) + ' ' + tag(sl, st) + ' ' + tag(SP(i.sub)), T('Raised by') + ' ' + esc(U(i.by).name) + ' · ' + esc(ftime(i.createdAt)))}
    <section class="card"><div class="meter" aria-label="${esc(T('Progress'))}">${steps.map((s, k) => `<span style="flex:1;margin-right:3px;background:${k <= idx ? 'var(--ink)' : '#E2DED5'}"></span>`).join('')}</div>
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:3px">${steps.map(s => `<span>${esc(T(ISTAT[s][0].split(' ')[0]))}</span>`).join('')}</div></section>
    ${i.kind === 'objection' && i.status !== 'closed' ? `<div class="alert bad">${T('Builder must reply to this objection before the work goes ahead.')}</div>` : ''}
    <section class="card"><div class="kv"><div><div class="k">${T('Location')}</div>${esc(i.location || '—')}</div><div><div class="k">${T('Assigned to')}</div>${esc(U(i.assignee).name)}</div>
      ${i.subcon ? `<div><div class="k">${T('Sub-contractor')}</div>${esc(subconName(i.subcon))}</div>` : ''}<div><div class="k">${T('Updated')}</div>${esc(ago(i.updatedAt))}</div></div>
      ${i.body ? `<p style="margin:10px 0">${esc(i.body)}</p>` : ''}${thumbs(i.photos)}</section>
    ${i.fixPhotos && i.fixPhotos.length || i.fixNote ? `<section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Fix')}</h3>${i.fixNote ? `<p style="margin:0 0 8px">${esc(i.fixNote)}</p>` : ''}${thumbs(i.fixPhotos)}</section>` : ''}
    <div class="btns">
      ${mineToFix && i.status !== 'working' ? `<button class="btn ghost" data-st="working">${T('Working on it')}</button>` : ''}
      ${mineToFix ? `<button class="btn green" data-st="fixed">${T('Mark fixed (with photo)')}</button>` : ''}
      ${checker ? `<button class="btn red" data-st="reopened">${T('Not fixed')}</button><button class="btn green" data-st="closed">${T('Checked, close')}</button>` : ''}
      ${(isOwner() || isRole('architect') || isRole('builder')) && i.status !== 'closed' ? `<button class="btn ghost small" data-st="assign">${T('Reassign')}</button>` : ''}
    </div>
    <div class="btns">${waButton('Tathastu issue (' + SP(i.sub) + '): ' + i.title + (i.location ? ' — ' + i.location : '') + '. ' + T('Status') + ': ' + T(sl))}</div>
    ${commentsBlock('issue', i.id)}</div>`,
    bind(root) { $$('[data-st]', root).forEach(b => b.onclick = () => {
      const s = b.dataset.st;
      if (s === 'working') return act('issue_status', { id, status: s }, 'Updated');
      if (s === 'closed') return act('issue_status', { id, status: s }, 'Closed');
      if (s === 'fixed') return openForm({ title: 'Mark fixed', fields: [{ k: 'photos', label: 'Photo of the fix', type: 'photos' }, { k: 'note', label: 'What was done', type: 'textarea' }], submit: 'Mark fixed', submitTone: 'green', onSubmit: v => act('issue_status', { id, status: s, photos: v.photos, note: v.note }, 'Marked fixed') });
      if (s === 'reopened') return openForm({ title: 'Not fixed', fields: [{ k: 'note', label: 'What is still wrong', type: 'textarea', req: true }, { k: 'photos', label: 'Photos', type: 'photos' }], submit: 'Reopen', submitTone: 'redfill', onSubmit: v => act('issue_status', { id, status: s, photos: v.photos, note: v.note }, 'Reopened') });
      if (s === 'assign') return openForm({ title: 'Reassign', values: { assignee: i.assignee, subcon: i.subcon }, fields: [{ k: 'assignee', label: 'Responsible', type: 'select', options: peopleOptions(u => u.role !== 'vastu').concat([[me().id, me().name]]) }, { k: 'subcon', label: 'Sub-contractor', type: 'select', options: [['', '—']].concat((D().subcons || []).map(x => [x.id, x.trade + ' · ' + x.name])) }], onSubmit: v => act('issue_status', { id, status: 'assign', assignee: v.assignee, subcon: v.subcon }, 'Reassigned') });
    }); } };
};

/* ------------------------------------------------------------------ QUERIES */
const QSTAT = { open: ['Waiting for answer', 'amber'], answered: ['Answered', 'blue'], closed: ['Closed', 'green'] };
ROUTES.queries = (arg) => {
  const opening = arg && arg.indexOf('new') === 0 ? arg : '';
  if (opening) { try { history.replaceState(null, '', '#queries'); } catch (e) {} arg = ''; }
  const tab = arg === '~mine' ? 'mine' : arg === '~all' ? 'all' : 'tome';
  const list = newest((D().queries || []).filter(inSub).filter(q => tab === 'tome' ? q.to === me().id : tab === 'mine' ? q.by === me().id : true));
  const rows = list.map(q => itemRow('#query/' + q.id, QSTAT[q.status][1], esc(U(q.by).name) + ' → ' + esc(U(q.to).name), q.title, esc(SP(q.sub)) + ' · ' + esc(ago(q.createdAt)), tag(QSTAT[q.status][0], QSTAT[q.status][1])));
  return { chips: true, html: listPage({ route: 'queries', title: 'Queries', tabs: [['tome', 'To me'], ['mine', 'Asked by me'], ['all', 'All']], tab,
    add: `<button class="btn" id="newq">+ ${T('Raise a query')}</button>`, rows, empty: 'No queries here.' }), bind(root) { $('#newq', root).onclick = () => queryForm(''); if (opening) setTimeout(() => queryForm(opening), 0); } };
};
function queryForm(arg, pre) {
  const ref = /ref=([a-z]+):([\w]+)/.exec(arg || '');
  const refRec = ref && ref[1] === 'drawing' ? (D().drawings || []).find(d => d.id === ref[2]) : null;
  const arch = (D().users || []).find(u => u.role === 'architect' && u.active);
  openForm({ title: 'Raise a query', values: Object.assign({ sub: refRec ? refRec.sub : defSub(), to: refRec && arch ? arch.id : '', title: refRec ? refRec.title + ' Rev ' + refRec.rev + ': ' : '' }, pre || {}),
    intro: refRec ? esc(T('About drawing')) + ': ' + esc(refRec.title) + ' · Rev ' + esc(refRec.rev) : '',
    fields: [{ k: 'to', label: 'To', type: 'select', req: true, options: [['', T('Choose person')]].concat(peopleOptions()) }, { k: 'sub', label: 'About', type: 'select', options: subOptions(true) },
      { k: 'title', label: 'Question', req: true }, { k: 'body', label: 'Details', type: 'textarea' }, { k: 'photos', label: 'Photos', type: 'photos' }],
    submit: 'Send query', onSubmit: v => act('query_create', Object.assign(v, refRec ? { refType: 'drawing', refId: refRec.id } : {}), 'Query sent') });
}
ROUTES.query = (id) => {
  const q = (D().queries || []).find(x => x.id === id); if (!q) return notFound();
  const [sl, st] = QSTAT[q.status];
  const ref = q.refType === 'drawing' ? (D().drawings || []).find(d => d.id === q.refId) : null;
  return { html: `<div class="stack">${header(q.title, tag(sl, st) + ' ' + tag(SP(q.sub)), esc(U(q.by).name) + ' → ' + esc(U(q.to).name) + ' · ' + esc(ftime(q.createdAt)))}
    ${ref ? `<a class="alert info" style="display:block;text-decoration:none" href="#drawing/${ref.id}">${T('About drawing')}: ${esc(ref.title)} · Rev ${esc(ref.rev)} →</a>` : ''}
    <section class="card">${q.body ? `<p style="margin:0 0 8px">${esc(q.body)}</p>` : ''}${thumbs(q.photos)}${!q.body && !(q.photos || []).length ? `<div class="sub">${T('No details.')}</div>` : ''}</section>
    ${q.answer ? `<section class="card" style="background:#EFF6FF"><div class="sub"><b>${esc(U(q.to).name)}</b> ${T('answered')} · ${esc(ftime(q.answeredAt))}</div><p style="margin:6px 0">${esc(q.answer)}</p>${thumbs(q.answerPhotos)}</section>` : ''}
    <div class="btns">${q.to === me().id && q.status === 'open' ? `<button class="btn" id="ans">${T('Answer')}</button>` : ''}
      ${q.by === me().id && q.status === 'answered' ? `<button class="btn ghost" id="follow">${T('Still unclear')}</button><button class="btn green" id="close">${T('Satisfied, close')}</button>` : ''}</div>
    ${commentsBlock('query', q.id)}</div>`,
    bind(root) {
      const on = (s, f) => { const e = $(s, root); if (e) e.onclick = f; };
      on('#ans', () => openForm({ title: 'Answer query', fields: [{ k: 'answer', label: 'Answer', type: 'textarea', req: true }, { k: 'photos', label: 'Photos / sketch', type: 'photos' }], submit: 'Send answer', onSubmit: v => act('query_answer', { id, answer: v.answer, photos: v.photos }, 'Answer sent') }));
      on('#close', () => act('query_close', { id }, 'Query closed'));
      on('#follow', () => openForm({ title: 'Still unclear', fields: [{ k: 'note', label: 'What is still unclear', type: 'textarea', req: true }], submit: 'Send', onSubmit: v => act('query_close', { id, reopen: true, note: v.note }, 'Sent') }));
    } };
};

/* ------------------------------------------------------------------ SUGGESTIONS */
const SSTAT = { new: ['New', 'purple'], discuss: ['Discuss', 'amber'], accepted: ['Accepted', 'green'], rejected: ['Rejected', 'red'] };
ROUTES.suggestions = () => {
  const rows = newest((D().suggestions || []).filter(inSub)).map(s => itemRow('#suggestion/' + s.id, SSTAT[s.status][1], esc(U(s.by).name) + ' · ' + esc(T(ROLE[U(s.by).role] || '')), s.title, esc(SP(s.sub)) + ' · ' + esc(ago(s.createdAt)), tag(SSTAT[s.status][0], SSTAT[s.status][1])));
  return { chips: true, html: listPage({ route: 'suggestions', title: 'Suggestions', sub: 'From the vastu consultant, builder or anyone. Owners decide.', add: `<button class="btn" id="news">+ ${T('Suggest')}</button>`, rows, empty: 'No suggestions yet.' }),
    bind(root) { $('#news', root).onclick = () => suggestionForm(); } };
};
function suggestionForm(pre) {
  openForm({ title: 'New suggestion', values: Object.assign({ sub: defSub() }, pre || {}), fields: [{ k: 'sub', label: 'For', type: 'select', options: subOptions(true) }, { k: 'title', label: 'Suggestion', req: true }, { k: 'body', label: 'Details / reason', type: 'textarea' }, { k: 'photos', label: 'Photos / sketch', type: 'photos' }],
    submit: 'Send to owners', onSubmit: v => act('suggestion_create', v, 'Suggestion sent') });
}
ROUTES.suggestion = (id) => {
  const s = (D().suggestions || []).find(x => x.id === id); if (!s) return notFound();
  return { html: `<div class="stack">${header(s.title, tag(SSTAT[s.status][0], SSTAT[s.status][1]) + ' ' + tag(SP(s.sub)), esc(U(s.by).name) + ' · ' + esc(T(ROLE[U(s.by).role] || '')) + ' · ' + esc(ftime(s.createdAt)))}
    <section class="card">${s.body ? `<p style="margin:0 0 8px">${esc(s.body)}</p>` : ''}${thumbs(s.photos)}</section>
    ${s.decidedBy ? `<section class="card"><b>${esc(T(SSTAT[s.status][0]))}</b> ${T('by')} ${esc(U(s.decidedBy).name)} · ${esc(ftime(s.decidedAt))}${s.decisionNote ? `<p style="margin:6px 0 0">"${esc(s.decisionNote)}"</p>` : ''}</section>` : ''}
    ${isOwner() && (s.status === 'new' || s.status === 'discuss') ? `<div class="btns"><button class="btn red" data-d="rejected">${T('Reject')}</button><button class="btn ghost" data-d="discuss">${T('Discuss')}</button><button class="btn green" data-d="accepted">${T('Accept')}</button></div>` : ''}
    ${commentsBlock('suggestion', s.id)}</div>`,
    bind(root) { $$('[data-d]', root).forEach(b => b.onclick = () => openForm({ title: T(SSTAT[b.dataset.d][0]), fields: [{ k: 'note', label: 'Note', type: 'textarea' }], submit: 'Save', onSubmit: v => act('suggestion_decide', { id, status: b.dataset.d, note: v.note }, 'Decision saved') })); } };
};

/* ------------------------------------------------------------------ EXTRA WORK */
const XSTAT = { pending: ['Waiting for approval', 'amber'], approved: ['Approved – may start', 'green'], rejected: ['Rejected – do not start', 'red'] };
ROUTES.extrawork = (id) => {
  if (id) return extraDetail(id);
  const rows = newest((D().extrawork || []).filter(inSub)).map(x => itemRow('#extrawork/' + x.id, XSTAT[x.status][1], esc(SP(x.sub)), x.title, T('Architect') + ': ' + esc(T(x.arch)) + ' · ' + T('Owner') + ': ' + esc(T(x.owner)) + ' · ' + esc(ago(x.createdAt)), tag(XSTAT[x.status][0], XSTAT[x.status][1])));
  return { chips: true, html: listPage({ route: 'extrawork', title: 'Extra work', sub: 'Work not in the drawing or agreement. Locked until the architect and the approving owner both approve.',
    add: ['builder', 'owner', 'architect'].includes(me().role) ? `<button class="btn redfill" id="newx">+ ${T('Flag extra work')}</button>` : '', rows, empty: 'No extra work flagged.' }),
    bind(root) { const b = $('#newx', root); if (b) b.onclick = () => extraForm(); } };
};
function extraForm(pre) {
  openForm({ title: 'Flag extra work', introTone: 'bad', intro: '<b>' + esc(T('Work not in the drawing or agreement.')) + '</b> ' + esc(T('It cannot start until the architect and the approving owner both say yes.')),
    values: Object.assign({ sub: defSub() }, pre || {}),
    fields: [{ k: 'sub', label: 'Where', type: 'select', options: subOptions(true) }, { k: 'title', label: 'What extra work', req: true }, { k: 'why', label: 'Why / who asked', type: 'textarea', req: true },
      { k: 'days', label: 'Extra days', type: 'number', min: 0 }, { k: 'material', label: 'Extra material', placeholder: 'e.g. 6 bags cement, 90 kg steel' }, { k: 'photos', label: 'Photo or rough sketch', type: 'photos' },
      { k: 'n', type: 'note', html: `1. ${esc(T('Architect (technical check)'))}<br>2. ${esc(T('Approving owner (final yes)'))}: <b>${esc(approver() ? U(approver()).name : T('To be decided'))}</b>` }],
    submit: 'Send to architect & owner', submitTone: 'redfill', onSubmit: v => act('extra_create', v, 'Sent for approval') });
}
function extraDetail(id) {
  const x = (D().extrawork || []).find(e => e.id === id); if (!x) return notFound();
  const canArch = isRole('architect') && x.status === 'pending' && x.arch === 'pending';
  const canOwn = isApprover() && x.status === 'pending' && x.arch === 'approved' && x.owner === 'pending';
  const at = x.arch === 'approved' ? 'done' : x.arch === 'rejected' ? 'bad' : 'now', ot = x.owner === 'approved' ? 'done' : x.owner === 'rejected' ? 'bad' : x.arch === 'approved' ? 'now' : '';
  return { html: `<div class="stack">${header(x.title, tag(XSTAT[x.status][0], XSTAT[x.status][1]) + ' ' + tag(SP(x.sub)), T('Extra work') + ' · ' + T('flagged by') + ' ' + esc(U(x.by).name) + ' · ' + esc(ago(x.createdAt)))}
    ${x.status === 'pending' ? `<div class="alert bad"><b>${T('Locked.')}</b> ${T('Work must not start until both approve.')}</div>` : ''}
    <section class="card">${thumbs(x.photos)}<div class="kv" style="margin-top:10px"><div style="grid-column:1/-1"><div class="k">${T('Why')}</div>${esc(x.why)}</div>
      <div><div class="k">${T('Extra days')}</div><b>${esc(x.days || '—')}</b></div><div><div class="k">${T('Extra material')}</div><b>${esc(x.material || '—')}</b></div></div></section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:10px">${T('Approvals')}</h3><div class="timeline">
      ${tl(at, `<b>1. ${T('Architect')}:</b> ${esc(T(x.arch))}${x.archBy ? ' · ' + esc(U(x.archBy).name) + ' · ' + esc(ftime(x.archAt)) : ''}${x.archNote ? `<br>"${esc(x.archNote)}"` : ''}`)}
      ${tl(ot, `<b>2. ${T('Approving owner')}:</b> ${esc(T(x.owner))}${x.ownerBy ? ' · ' + esc(U(x.ownerBy).name) + ' · ' + esc(ftime(x.ownerAt)) : ' · ' + esc(approver() ? U(approver()).name : T('To be decided'))}${x.ownerNote ? `<br>"${esc(x.ownerNote)}"` : ''}`)}
    </div></section>
    ${canArch || canOwn ? `<div class="btns"><button class="btn red" data-x="rejected">${T('Reject')}</button><button class="btn green" data-x="approved">${T('Approve')}</button></div>` : ''}
    ${commentsBlock('extrawork', x.id)}</div>`,
    bind(root) { $$('[data-x]', root).forEach(b => b.onclick = () => { const dec = b.dataset.x;
      openForm({ title: dec === 'approved' ? 'Approve extra work' : 'Reject extra work', fields: [{ k: 'note', label: dec === 'approved' ? (canArch ? 'Technical remark' : 'Remark (optional)') : 'Reason (required)', type: 'textarea', req: dec !== 'approved' }],
        submit: dec === 'approved' ? 'Approve' : 'Reject', submitTone: dec === 'approved' ? 'green' : 'redfill', onSubmit: v => act('extra_decide', { id, decision: dec, note: v.note }, 'Saved') }); }); } };
}

/* ------------------------------------------------------------------ CHANGE REGISTER */
const CSTAT = { pending: ['Waiting for approving owner', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'] };
ROUTES.changes = () => {
  const rows = newest((D().changes || []).filter(inSub)).map(c => itemRow('#change/' + c.id, CSTAT[c.status][1], esc(SP(c.sub)) + ' · ' + T('asked by') + ' ' + esc(c.askedBy), c.title, (c.days ? '+' + esc(c.days) + ' ' + T('days') + ' · ' : '') + esc(ago(c.createdAt)), tag(CSTAT[c.status][0], CSTAT[c.status][1])));
  return { chips: true, html: listPage({ route: 'changes', title: 'Change register', sub: 'Any change after a drawing is approved, with time impact. The approving owner decides before work starts.', add: `<button class="btn" id="newc">+ ${T('Request change')}</button>`, rows, empty: 'No changes yet.' }),
    bind(root) { $('#newc', root).onclick = () => changeForm(); } };
};
function changeForm(pre) {
  openForm({ title: 'Request change', values: Object.assign({ sub: defSub(), askedBy: me().name }, pre || {}), fields: [{ k: 'sub', label: 'Where', type: 'select', options: subOptions(true) }, { k: 'title', label: 'What changes', req: true }, { k: 'why', label: 'Why', type: 'textarea' }, { k: 'askedBy', label: 'Asked by' }, { k: 'days', label: 'Extra days', type: 'number', min: 0 }],
    submit: 'Send for approval', onSubmit: v => act('change_create', v, 'Change sent for approval') });
}
ROUTES.change = (id) => {
  const c = (D().changes || []).find(x => x.id === id); if (!c) return notFound();
  return { html: `<div class="stack">${header(c.title, tag(CSTAT[c.status][0], CSTAT[c.status][1]) + ' ' + tag(SP(c.sub)), T('Change') + ' · ' + esc(ftime(c.createdAt)))}
    <section class="card"><div class="kv"><div><div class="k">${T('Asked by')}</div>${esc(c.askedBy)}</div><div><div class="k">${T('Extra days')}</div>${esc(c.days || '0')}</div><div style="grid-column:1/-1"><div class="k">${T('Why')}</div>${esc(c.why || '—')}</div></div></section>
    ${c.decidedBy ? `<section class="card"><b>${esc(T(c.status))}</b> ${T('by')} ${esc(U(c.decidedBy).name)} · ${esc(ftime(c.decidedAt))}${c.decisionNote ? `<p style="margin:6px 0 0">"${esc(c.decisionNote)}"</p>` : ''}</section>` : ''}
    ${isApprover() && c.status === 'pending' ? `<div class="btns"><button class="btn red" data-c="rejected">${T('Reject')}</button><button class="btn green" data-c="approved">${T('Approve')}</button></div>` : ''}
    ${commentsBlock('change', c.id)}</div>`,
    bind(root) { $$('[data-c]', root).forEach(b => b.onclick = () => openForm({ title: b.dataset.c === 'approved' ? 'Approve change' : 'Reject change', fields: [{ k: 'note', label: 'Note', type: 'textarea', req: b.dataset.c !== 'approved' }], onSubmit: v => act('change_decide', { id, status: b.dataset.c, note: v.note }, 'Saved') })); } };
};

/* ------------------------------------------------------------------ DAILY REPORTS */
const WORKER_TYPES = ['Mason', 'Helper', 'Carpenter', 'Bar bender', 'Plumber', 'Electrician', 'Painter', 'Other'];
ROUTES.reports = () => {
  const list = (D().reports || []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const todayRep = list.find(r => r.date === localDate());
  const rows = list.map(r => { const w = Object.values(r.workers || {}).reduce((s, n) => s + (Number(n) || 0), 0);
    const tasks = (r.tasks || []).filter(t => S.sub === 'all' || t.sub === S.sub);
    if (S.sub !== 'all' && !tasks.length) return '';
    return itemRow('#report/' + r.date, r.eveningAt ? 'green' : 'amber', esc(fdate(r.date)), tasks.map(t => t.text).slice(0, 2).join(' · ') || T('Report'), w + ' ' + T('workers') + ' · ' + (r.photos || []).length + ' ' + T('photos') + (r.attention ? ' · ⚠ ' + esc(r.attention) : ''), r.eveningAt ? '' : tag('Morning only', 'amber')); }).filter(Boolean);
  return { chips: true, html: listPage({ route: 'reports', title: 'Daily site reports', sub: 'Filed by the builder: morning plan and evening update',
    add: `<div class="btns">${isRole('builder') || isOwner() ? `<button class="btn gold" data-go="report/${localDate()}">${todayRep ? T("Update today's report") : T("File today's report")}</button>` : ''}<button class="btn ghost" data-go="progress">${T('Progress report')}</button></div>`, rows, empty: 'No reports yet.' }) };
};
ROUTES.report = (date) => {
  date = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDate();
  const r = (D().reports || []).find(x => x.date === date);
  const canEdit = (isRole('builder') || isOwner()) && daysSince(date) < 3;
  const w = r ? Object.entries(r.workers || {}).filter(([, n]) => Number(n) > 0) : [];
  const total = w.reduce((s, [, n]) => s + Number(n), 0);
  const tStat = TSTAT;
  return { html: `<div class="stack">${header(T('Site report') + ' · ' + fdate(date), r ? (r.eveningAt ? tag('Evening filed', 'green') : tag('Morning plan only', 'amber')) : tag('Not filed', 'red'), r && r.by ? T('by') + ' ' + esc(U(r.by).name) : '')}
    ${canEdit ? reportButtons(r) : ''}
    ${!r ? `<div class="empty">${T('No report for this day.')}</div>` : `
    <section class="card"><h3 style="font-size:17px;margin-bottom:8px">${T('Workers on site')}: ${total}</h3>
      <div class="grid3">${w.map(([k, n]) => `<div class="stat"><b>${esc(n)}</b><span>${esc(T(k))}</span></div>`).join('')}</div>
      ${(r.subconsOnSite || []).length ? `<div class="sub" style="margin-top:8px">${T('Sub-contractors on site')}: ${(r.subconsOnSite || []).map(subconName).map(esc).join(', ')}</div>` : ''}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:4px">${T("Today's tasks")}</h3>${(r.tasks || []).map(t => `<div class="row"><span class="grow"><b>${esc(SP(t.sub))}</b> · ${esc(T(t.text))}</span>${tag(tStat[t.status || ''][0], tStat[t.status || ''][1])}</div>`).join('') || `<div class="sub">—</div>`}</section>
    ${r.attention ? `<div class="alert warn"><b>${T('Needs attention')}:</b> ${esc(r.attention)}</div>` : ''}
    ${r.achieved || r.pending ? `<section class="card stack" style="gap:8px">${r.achieved ? `<div><div class="sub">${T('Achieved')}</div><div style="white-space:pre-line">${esc(r.achieved)}</div></div>` : ''}${r.pending ? `<div><div class="sub">${T('Pending work')}</div><div style="white-space:pre-line">${esc(r.pending)}</div></div>` : ''}</section>` : ''}
    <div class="btns">${waButton(reportText(r))}</div>
    ${(r.used || []).length ? `<section class="card"><h3 style="font-size:17px;margin-bottom:4px">${T('Material used today')}</h3>${r.used.map(u => `<div class="row"><span class="grow">${esc(MAT(u.material).name)} · ${esc(SP(u.sub))}</span><b>${esc(u.qty)} ${esc(MAT(u.material).unit)}</b></div>`).join('')}</section>` : ''}
    ${(r.photos || []).length ? `<section class="card"><h3 style="font-size:17px;margin-bottom:8px">${T('Site photos')}</h3>${thumbs(r.photos)}</section>` : ''}
    ${commentsBlock('report', r.date)}`}</div>`,
    bind(root) {
      const m = $('#morning', root), e = $('#evening', root);
      if (m) m.onclick = ev => { ev.preventDefault(); reportSheet(date, 'morning'); };
      if (e) e.onclick = ev => { ev.preventDefault(); reportSheet(date, 'evening'); };
    } };
};
// Two big buttons: morning plan, then evening update. The next one to do is highlighted.
function reportButtons(r) {
  const m = r && r.morningAt, e = r && r.eveningAt;
  return `<div class="rbtns"><button type="button" id="morning" class="rbtn ${m ? 'done' : 'next'}"><span class="ri">${m ? '✓' : '1'}</span><span><b>${T('Morning plan')}</b><small>${T(m ? 'Sent · tap to change' : 'Workers and today\'s work')}</small></span></button>
    <button type="button" id="evening" class="rbtn ${e ? 'done' : m ? 'next' : ''}"><span class="ri">${e ? '✓' : '2'}</span><span><b>${T('Evening update')}</b><small>${T(e ? 'Sent · tap to change' : 'Work done, photos, material')}</small></span></button></div>`;
}
function reportText(r) {
  const tStat = { done: '✓', half: '½', not: '✗', '': '•' };
  return 'Tathastu site report ' + r.date + '\n' + T('Workers') + ': ' + sumW(r.workers) + '\n' + (r.tasks || []).map(t => tStat[t.status || ''] + ' ' + SP(t.sub) + ': ' + T(t.text)).join('\n')
    + (r.attention ? '\n⚠ ' + r.attention : '') + ((r.photos || []).length ? '\n' + (r.photos || []).length + ' ' + T('photos') : '');
}
/* ------------------------------------------------------------------ DAILY REPORT (guided, mostly taps) */
const COMMON_TASKS = ['Excavation', 'PCC', 'Steel binding', 'Shuttering', 'RCC casting', 'Brickwork', 'Plaster', 'Curing', 'Electrical conduit',
  'Plumbing lines', 'Waterproofing', 'Flooring / tiles', 'Painting', 'Material unloading', 'Site cleaning'];
const PROBLEMS = ['Material short', 'Labour short', 'Rain', 'Drawing or decision needed', 'Power cut', 'Water shortage', 'Machine breakdown', 'Quality concern'];
const TSTAT = { done: ['Done', 'green'], half: ['Half', 'amber'], not: ['Not done', 'red'], '': ['Planned', 'gray'] };
const sumW = w => Object.values(w || {}).reduce((s, n) => s + (Number(n) || 0), 0);
function prevReport(date) { return (D().reports || []).filter(x => x.date < date).sort((a, b) => b.date.localeCompare(a.date))[0] || null; }
function morningForm(date, r) { reportSheet(date, 'morning'); }
function eveningForm(date, r) { reportSheet(date, 'evening'); }
function reportSheet(date, part) {
  const r = (D().reports || []).find(x => x.date === date) || null, prev = prevReport(date);
  const key = 'rdraft:' + date + ':' + part, draft = store.get(key, null);
  const subs = D().subprojects || [], subcons = D().subcons || [];
  const carried = (!r || !r.morningAt) && prev ? (prev.tasks || []).filter(t => t.status !== 'done').map(t => ({ sub: t.sub, text: t.text, status: '', carried: true })) : [];
  const st = draft || {
    workers: Object.assign({}, r && sumW(r.workers) ? r.workers : {}), tasks: (r && r.tasks && r.tasks.length ? r.tasks : carried).map(t => Object.assign({}, t)),
    subcons: (r && r.subconsOnSite) || [], used: (r && r.used || []).map(u => Object.assign({}, u)), probs: [], note: '', extra: '', home: defSub() || ((r && r.tasks || []).map(t => t.sub).filter(Boolean)[0]) || (subs[0] ? subs[0].id : ''), editW: false
  };
  if (draft && part === 'evening' && r && r.tasks && !st.tasks.length) st.tasks = r.tasks.map(t => Object.assign({}, t));
  let photos = [];
  const root = $('#sheet-root');
  const save = () => { const c = Object.assign({}, st); store.set(key, c); };
  const homeChips = () => `<div class="seg" role="radiogroup" aria-label="${esc(T('Which house'))}">${[['', T('Whole project')]].concat(subs.map(x => [x.id, x.name])).map(([id, n]) =>
    `<button type="button" role="radio" aria-checked="${st.home === id}" class="${st.home === id ? 'on' : ''}" data-home="${esc(id)}">${esc(n)}</button>`).join('')}</div>`;
  const workersBlock = () => {
    const total = sumW(st.workers), prevW = prev ? sumW(prev.workers) : 0;
    if (part === 'evening' && !st.editW) return `<div class="rq"><div class="rq-h">${T('Workers today')}: <b>${total}</b></div><button type="button" class="btn ghost small" data-editw>${T('Change')}</button></div>`;
    return `<div class="rq-h">${T('Who is on site today?')} <span class="tot">${T('Total')}: <b>${total}</b></span></div>
      ${prevW && !total ? `<button type="button" class="btn gold" data-samew style="width:100%;margin:6px 0">${T('Same as yesterday')} (${prevW})</button>` : ''}
      <div class="steps">${WORKER_TYPES.map(k => `<div class="stp"><span>${esc(T(k))}</span><button type="button" aria-label="${esc(T('Less'))} ${esc(T(k))}" data-w="${esc(k)}" data-d="-1">−</button><b>${Number(st.workers[k]) || 0}</b><button type="button" aria-label="${esc(T('More'))} ${esc(T(k))}" data-w="${esc(k)}" data-d="1">+</button></div>`).join('')}</div>
      ${subcons.length ? `<div class="rq-h" style="margin-top:10px">${T('Sub-contractors on site')}</div><div class="chips2">${subcons.map(x => `<button type="button" class="chip2 ${st.subcons.includes(x.id) ? 'on' : ''}" data-sc="${x.id}">${esc(x.trade)} · ${esc(x.name)}</button>`).join('')}</div>` : ''}`;
  };
  const taskList = () => st.tasks.length ? st.tasks.map((t, i) => `<div class="tk">
      <div class="tk-t"><span class="grow"><span class="tk-h">${esc(SP(t.sub))}</span>${esc(T(t.text))}${t.carried ? ` <span class="tag t-amber">${T('from yesterday')}</span>` : ''}</span><button type="button" class="tk-x" data-rmt="${i}" aria-label="${esc(T('Remove'))}">×</button></div>
      ${part === 'evening' ? `<div class="tk-s">${['done', 'half', 'not'].map(v => `<button type="button" class="ts ts-${v} ${t.status === v ? 'on' : ''}" data-ts="${i}" data-v="${v}">${v === 'done' ? '✓ ' : v === 'half' ? '½ ' : '✗ '}${T(TSTAT[v][0])}</button>`).join('')}</div>` : ''}</div>`).join('')
    : `<div class="sub" style="padding:6px 0">${T(part === 'morning' ? 'Tap the work below to add it.' : 'No plan this morning. Tap the work that was done.')}</div>`;
  const addTasks = () => `<div class="rq-h" style="margin-top:12px">${T(part === 'morning' ? 'Add work for' : 'Add work done at')}</div>${homeChips()}
    <div class="chips2" style="margin-top:8px">${COMMON_TASKS.map(t => `<button type="button" class="chip2" data-addt="${esc(t)}">+ ${esc(T(t))}</button>`).join('')}</div>
    <div class="with-mic" style="margin-top:8px"><input class="in" id="rtask" placeholder="${esc(T('Other work (type or speak)'))}">${micButton('rtask')}<button type="button" class="btn small" data-addtype>${T('Add')}</button></div>`;
  const usedBlock = () => {
    const mats = (D().materials || []).slice().sort((a, b) => a.sort - b.sort);
    return `${st.used.map((u, i) => `<div class="tk"><div class="tk-t"><span class="grow"><span class="tk-h">${esc(SP(u.sub))}</span><b>${esc(MAT(u.material).name)}</b></span><button type="button" class="tk-x" data-rmu="${i}" aria-label="${esc(T('Remove'))}">×</button></div>
        <div class="stp" style="margin-top:6px"><span>${esc(MAT(u.material).unit)}</span><button type="button" data-u="${i}" data-d="-1" aria-label="${esc(T('Less'))}">−</button><input class="in qty" type="number" inputmode="decimal" min="0" data-uq="${i}" value="${esc(u.qty || '')}" aria-label="${esc(T('Qty'))}"><button type="button" data-u="${i}" data-d="1" aria-label="${esc(T('More'))}">+</button></div></div>`).join('')}
      <div class="chips2" style="margin-top:6px">${mats.map(m => `<button type="button" class="chip2" data-addm="${m.id}">+ ${esc(m.name)}</button>`).join('')}</div>`;
  };
  const photoBlock = () => `<div class="ph-row">${photos.map((p, i) => `<span class="ph"><img src="${p.preview}" alt=""><button type="button" data-rmp="${i}" aria-label="${esc(T('Remove'))}">×</button></span>`).join('')}</div>
    <div class="btns" style="margin-top:6px"><label class="btn gold">${ic('cam', 20)} ${T('Take photo')}<input type="file" accept="image/*" capture="environment" hidden data-pick></label><label class="btn ghost">${T('From gallery')}<input type="file" accept="image/*" multiple hidden data-pick></label></div>
    ${r && (r.photos || []).length ? `<div class="sub">${(r.photos || []).length} ${T('photos already sent today')}</div>` : ''}`;
  const probBlock = () => `<div class="chips2">${PROBLEMS.map(p => `<button type="button" class="chip2 ${st.probs.includes(p) ? 'on bad' : ''}" data-prob="${esc(p)}">${esc(T(p))}</button>`).join('')}</div>
    <div class="with-mic" style="margin-top:8px"><textarea class="in" id="rnote" rows="2" placeholder="${esc(T('Explain the problem (type or speak)'))}">${esc(st.note)}</textarea>${micButton('rnote')}</div>`;
  const draw = () => {
    const step = (n, title, body, hint) => `<section class="rcard"><div class="rnum">${n}</div><div class="grow"><h3>${T(title)}</h3>${hint ? `<div class="sub">${T(hint)}</div>` : ''}${body}</div></section>`;
    const body = part === 'morning'
      ? step(1, 'Workers (optional)', workersBlock()) + step(2, "Today's work (optional)", taskList() + addTasks()) + step(3, 'Photos (optional)', photoBlock())
      : step(1, 'How did the work go? (optional)', taskList() + addTasks(), st.tasks.length ? 'Tap one for each' : '') + step(2, 'Site photos (optional)', photoBlock(), 'Show the work done today')
        + step(3, 'Material used today (optional)', usedBlock(), 'Tap the material, then set the quantity') + step(4, 'Any problem? (optional)', probBlock(), 'Only if there is one')
        + step(5, 'Workers (optional)', workersBlock()) + step(6, 'Anything else? (optional)', `<div class="with-mic"><textarea class="in" id="rextra" rows="2" placeholder="${esc(T('Type or speak'))}">${esc(st.extra)}</textarea>${micButton('rextra')}</div>`);
    const existing = root.querySelector('.rsheet .rbody');
    if (existing) { existing.innerHTML = body; bind(); return; }  // taps only refresh the content: no flicker, scroll stays put
    const html = `<div class="sheet-back"><div class="sheet rsheet" role="dialog" aria-modal="true" aria-label="${esc(T(part === 'morning' ? 'Morning plan' : 'Evening update'))}">
      <div class="sheet-head"><div><h2>${T(part === 'morning' ? 'Morning plan' : 'Evening update')}</h2><div class="sub">${esc(fdate(date))}${draft ? ' · ' + T('draft restored') : ''}</div></div><button type="button" class="close" aria-label="${esc(T('Close'))}">×</button></div>
      <div class="rbody">${body}</div>
      <div class="rfoot"><button type="button" class="btn ${part === 'morning' ? '' : 'green'}" id="rsend" style="width:100%;min-height:52px;font-size:18px">${T(part === 'morning' ? 'Send morning plan' : 'Send evening report')}</button>
      <div class="sub" style="text-align:center;margin-top:4px">${T('Saved on this phone as you go. You can close and come back.')}</div></div></div></div>`;
    root.innerHTML = html;
    bindFrame(); bind();
  };
  const bindFrame = () => {
    $('.close', root).onclick = () => { root.innerHTML = ''; };
    $('.sheet-back', root).addEventListener('click', e => { if (e.target.classList.contains('sheet-back')) root.innerHTML = ''; });
    $('#rsend', root).onclick = send;
  };
  const bind = () => {
    const body = $('.rbody', root);
    const on = (sel, fn) => $$(sel, body).forEach(b => b.onclick = ev => { ev.preventDefault(); fn(b); save(); draw(); });
    on('[data-home]', b => { st.home = b.dataset.home; });
    on('[data-w]', b => { const k = b.dataset.w; st.workers[k] = Math.max(0, (Number(st.workers[k]) || 0) + Number(b.dataset.d)); });
    on('[data-samew]', () => { st.workers = Object.assign({}, prev.workers); });
    on('[data-editw]', () => { st.editW = true; });
    on('[data-sc]', b => { const id = b.dataset.sc; st.subcons = st.subcons.includes(id) ? st.subcons.filter(x => x !== id) : st.subcons.concat(id); });
    on('[data-addt]', b => { st.tasks.push({ sub: st.home, text: b.dataset.addt, status: part === 'evening' ? 'done' : '' }); });
    on('[data-addtype]', () => { const el = $('#rtask', root); const t = el.value.trim(); if (t) st.tasks.push({ sub: st.home, text: t, status: part === 'evening' ? 'done' : '' }); });
    on('[data-rmt]', b => { st.tasks.splice(Number(b.dataset.rmt), 1); });
    on('[data-ts]', b => { const t = st.tasks[Number(b.dataset.ts)]; t.status = t.status === b.dataset.v ? '' : b.dataset.v; });
    on('[data-addm]', b => { const subsUsed = st.tasks.map(t => t.sub).filter(Boolean); st.used.push({ material: b.dataset.addm, qty: 1, sub: st.home || subsUsed[0] || '' }); });
    on('[data-u]', b => { const u = st.used[Number(b.dataset.u)]; u.qty = Math.max(0, (Number(u.qty) || 0) + Number(b.dataset.d)); });
    on('[data-rmu]', b => { st.used.splice(Number(b.dataset.rmu), 1); });
    on('[data-prob]', b => { const p = b.dataset.prob; st.probs = st.probs.includes(p) ? st.probs.filter(x => x !== p) : st.probs.concat(p); });
    on('[data-rmp]', b => { photos.splice(Number(b.dataset.rmp), 1); });
    $$('[data-uq]', root).forEach(el => el.oninput = () => { st.used[Number(el.dataset.uq)].qty = Number(el.value) || 0; save(); });
    const ta = (id, k) => { const el = $('#' + id, root); if (el) el.oninput = () => { st[k] = el.value; save(); }; };
    ta('rnote', 'note'); ta('rextra', 'extra');
    const rt = $('#rtask', root); if (rt) rt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-addtype]', root).click(); } };
    $$('[data-pick]', root).forEach(inp => inp.onchange = async () => {
      for (const f of Array.from(inp.files)) { try { photos.push(await compressImage(f)); } catch (e) { toast(e.message); } }
      draw();
    });
    bindMics(body);
  };
  const send = async () => {
      const btn = $('#rsend', root);
      if (part === 'morning') {
        btn.disabled = true;
        const payload = { date, part, workers: st.workers, tasks: st.tasks.map(t => ({ sub: t.sub, text: t.text, status: t.status || '' })), subconsOnSite: st.subcons, photos: photos.map(p => ({ name: p.name, type: p.type, data: p.data })) };
        root.querySelector('.sheet-back').style.display = 'none';
        try { await act('report_save', payload, 'Morning plan sent'); store.del(key); root.innerHTML = ''; }
        catch (e) { btn.disabled = false; const b = root.querySelector('.sheet-back'); if (b) b.style.display = ''; }
        return;
      }
      const line = t => SP(t.sub) + ': ' + t.text;  // saved in English; each reader sees their own language on screen
      const doneT = st.tasks.filter(t => t.status === 'done'), leftT = st.tasks.filter(t => t.status !== 'done');
      const payload = { date, part, workers: st.workers, tasks: st.tasks.map(t => ({ sub: t.sub, text: t.text, status: t.status || '' })),
        achieved: doneT.map(line).join('\n') + (st.extra ? (doneT.length ? '\n' : '') + st.extra : ''),
        pending: leftT.map(t => line(t) + ' (' + TSTAT[t.status || ''][0].toLowerCase() + ')').join('\n'),
        attention: st.probs.join(', ') + (st.note ? (st.probs.length ? ': ' : '') + st.note : ''),
        used: st.used.filter(u => Number(u.qty) > 0), photos: photos.map(p => ({ name: p.name, type: p.type, data: p.data })) };
      btn.disabled = true; root.querySelector('.sheet-back').style.display = 'none';
      try { await act('report_save', payload, 'Evening report sent'); store.del(key); root.innerHTML = ''; }
      catch (e) { btn.disabled = false; const b = root.querySelector('.sheet-back'); if (b) b.style.display = ''; }
  };
  draw();
}

/* ------------------------------------------------------------------ MATERIALS */
ROUTES.materials = (arg) => {
  // Stock-left view is switched off (material is in the builder's scope); deliveries and usage stay.
  let tab = (arg || '').replace('~', '') || 'deliveries'; if (tab === 'stock') tab = 'deliveries';
  let body = '';
  const mats = (D().materials || []).slice().sort((a, b) => a.sort - b.sort);
  if (tab === 'stock') {
    const cards = mats.map(m => { const s = stockFor(m.id); if (!s.inn && !s.used) return '';
      const parts = (D().subprojects || []).map((sp, k) => [sp.name, s.bySub[sp.id] || 0, ['#1D2433', '#F2B233', '#94A3B8', '#15803D', '#7C3AED'][k % 5]]).filter(x => x[1] > 0);
      return `<section class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>${esc(m.name)}</b><span class="sub">${T('unit')}: ${esc(m.unit)}</span></div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;margin:4px 0 6px;font-size:15px"><span>${T('In')} <b>${fmtN(s.inn)}</b></span><span>${T('Used')} <b>${fmtN(s.used)}</b></span><span>${T('Left')} <b style="color:${s.left < 0 ? 'var(--red)' : 'var(--green)'}">${fmtN(s.left)}</b></span></div>
        ${s.inn ? `<div class="meter">${parts.map(([, q, c]) => `<span style="width:${Math.min(100, q / s.inn * 100)}%;background:${c}"></span>`).join('')}</div><div class="sub" style="margin-top:4px">${parts.map(([n, q]) => esc(n) + ': ' + fmtN(q)).join(' · ') || T('No usage recorded yet')}</div>` : ''}</section>`; }).filter(Boolean);
    body = cards.length ? cards.join('') : `<div class="card empty">${T('No deliveries yet.')}</div>`;
    body = `<div class="sub">${T('Received in bulk or direct, minus what the builder reports as used. Each material keeps its own unit.')}</div>` + body;
  } else if (tab === 'deliveries') {
    const list = newest((D().deliveries || []).filter(x => S.sub === 'all' || x.mode === 'bulk' || x.sub === S.sub));
    body = `<section class="card">${list.map(x => { const m = MAT(x.material);
      const st = !x.onList ? (x.decision === 'pending' ? tag('Not on list – waiting', 'red') : x.decision === 'allowed' ? tag('Allowed once', 'amber') : tag('Rejected', 'red')) : '';
      return itemRow('#delivery/' + x.id, x.onList ? 'green' : 'red', esc(fdate(x.date)) + ' · ' + (x.mode === 'bulk' ? T('Bulk – common stock') : esc(SP(x.sub))), m.name + ' · ' + x.make + (x.grade ? ' ' + x.grade : ''), '<b>' + esc(fmtN(x.qty)) + ' ' + esc(x.unit) + '</b>' + (x.expiry ? ' · ' + T('expiry') + ' ' + esc(fdate(x.expiry)) : '') + (x.supplier ? ' · ' + esc(x.supplier) : ''), st); }).join('') || `<div class="empty">${T('No deliveries yet.')}</div>`}</section>`;
  } else {
    const list = (D().usage || []).filter(inSub).slice().sort((a, b) => b.date.localeCompare(a.date));
    body = `<section class="card">${list.map(u => `<div class="row"><span class="grow"><span class="t">${esc(MAT(u.material).name)} · ${esc(SP(u.sub))}</span><span class="s" style="display:block">${esc(fdate(u.date))} · ${esc(U(u.by).name)}${u.note ? ' · ' + esc(T(u.note)) : ''}</span></span><b>${esc(fmtN(u.qty))} ${esc(MAT(u.material).unit)}</b></div>`).join('') || `<div class="empty">${T('No usage recorded yet.')}</div>`}</section>`;
  }
  const canAdd = isRole('builder') || isOwner();
  return { chips: true, html: `<div class="stack"><div class="page-head"><h1>${T('Materials')}</h1>${canAdd ? `<div class="btns"><button class="btn" id="newdel">+ ${T('New delivery')}</button><button class="btn ghost" id="newuse">${T('Record usage')}</button></div>` : ''}</div>
    <div class="tabs">${[['deliveries', 'Deliveries'], ['used', 'Used']].map(([k, l]) => `<a href="#materials${k === 'deliveries' ? '' : '/~' + k}" class="${tab === k ? 'on' : ''}">${T(l)}</a>`).join('')}</div>
    ${body}<a class="card" href="#approved" style="display:flex;justify-content:space-between;text-decoration:none"><span><b>${T('Approved materials list')}</b><br><span class="sub">${T('Makes and grades the owners allow')}</span></span><span style="font-size:22px">›</span></a></div>`,
    bind(root) { const a = $('#newdel', root), b = $('#newuse', root); if (a) a.onclick = deliveryForm; if (b) b.onclick = usageForm; } };
};
const fmtN = n => { const x = Number(n || 0); return x.toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
function deliveryForm() {
  const mats = (D().materials || []).slice().sort((a, b) => a.sort - b.sort);
  const m0 = mats[0] || {};
  const makeList = m => (m.makes || []).map(x => x.make).filter((x, i, a) => a.indexOf(x) === i);
  const gradeList = m => (m.makes || []).map(x => x.grade).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
  const mOf = v => mats.find(m => m.id === v.material) || m0;
  openForm({ title: 'New delivery', values: { material: m0.id, mode: 'bulk', sub: defSub(), date: localDate() },
    fields: [
      { k: 'material', label: 'Material', type: 'seg', options: mats.map(m => [m.id, m.name]), onChange: (v, root) => updateMakeHints(v, root) },
      { k: 'mode', label: 'Delivered for', type: 'seg', options: [['bulk', 'Bulk – common stock'], ['direct', 'One home / lawn']] },
      { k: 'sub', label: 'Which', type: 'select', options: subOptions(false), show: v => v.mode === 'direct' },
      { k: 'date', label: 'Date', type: 'date', req: true },
      { k: 'make', label: 'Make', list: makeList(m0), show: v => true, help: '' },
      { k: 'grade', label: 'Grade', list: gradeList(m0) },
      { k: 'qty', label: 'Quantity', type: 'number', req: true, min: 0, step: 'any' },
      { k: 'expiry', label: 'Expiry date', type: 'date', show: v => !!mOf(v).needExpiry },
      { k: 'supplier', label: 'Supplier' },
      { k: 'files', label: 'Purchase bill & photos', type: 'files' },
      { k: 'n', type: 'note', label: ' ' }],
    onOpen(root) { updateMakeHints({ material: m0.id }, root); },
    submit: 'Save delivery', onSubmit: async v => {
      const m = mOf(v);
      if (m.needMake && !v.make) { toast(T('Make') + ': ' + T('required')); throw new Error('x'); }
      if (m.needGrade && !v.grade) { toast(T('Grade') + ': ' + T('required')); throw new Error('x'); }
      if (m.needExpiry && !v.expiry) { toast(T('Expiry date') + ': ' + T('required')); throw new Error('x'); }
      const r = await act('delivery_create', v);
      toast(r.onList ? T('Delivery saved') : T('Saved. Not on approved list – owners are asked to decide.'), 4000);
    } });
  function updateMakeHints(v, root) {
    const m = mOf(v);
    const lab = (k, txt, req) => { const l = $(`.field[data-k="${k}"] label`, root); if (l) l.innerHTML = esc(T(txt)) + (req ? ' <span class="req">*</span>' : ''); };
    lab('make', 'Make', m.needMake); lab('grade', 'Grade', m.needGrade); lab('expiry', 'Expiry date', m.needExpiry); lab('qty', T('Quantity') + ' (' + m.unit + ')', true);
    const dl = $('#f_make_l', root); if (dl) dl.innerHTML = makeList(m).map(x => `<option value="${esc(x)}">`).join('');
    const gl = $('#f_grade_l', root); if (gl) gl.innerHTML = gradeList(m).map(x => `<option value="${esc(x)}">`).join('');
    const list = (m.makes || []).map(x => x.make + (x.grade ? ' ' + x.grade : ''));
    const nn = $('.field[data-k="n"] .alert', root);
    if (nn) nn.innerHTML = list.length ? esc(T('Approved for')) + ' ' + esc(m.name) + ': <b>' + list.map(esc).join(', ') + '</b>. ' + esc(T('Anything else is flagged red for the owners.')) : esc(T('No approved list set for this material yet.'));
  }
}
function usageForm() {
  openForm({ title: 'Record usage', values: { date: localDate(), sub: defSub() }, fields: [{ k: 'material', label: 'Material', type: 'select', options: (D().materials || []).map(m => [m.id, m.name + ' (' + m.unit + ')']) }, { k: 'qty', label: 'Quantity', type: 'number', req: true, step: 'any' }, { k: 'sub', label: 'Used for', type: 'select', options: subOptions(true) }, { k: 'date', label: 'Date', type: 'date' }, { k: 'note', label: 'Note' }],
    submit: 'Save', onSubmit: v => act('usage_create', v, 'Usage saved') });
}
ROUTES.delivery = (id) => {
  const x = (D().deliveries || []).find(d => d.id === id); if (!x) return notFound();
  const m = MAT(x.material);
  return { html: `<div class="stack">${header(m.name + ' · ' + x.make + (x.grade ? ' ' + x.grade : ''), (x.onList ? tag('On approved list', 'green') : x.decision === 'pending' ? tag('Not on approved list', 'red') : tag(x.decision === 'allowed' ? 'Allowed once' : 'Rejected', x.decision === 'allowed' ? 'amber' : 'red')) + ' ' + tag(x.mode === 'bulk' ? 'Bulk – common stock' : SP(x.sub)), T('Delivery') + ' · ' + esc(fdate(x.date)))}
    <section class="card"><div class="kv"><div><div class="k">${T('Quantity')}</div><b>${esc(fmtN(x.qty))} ${esc(x.unit)}</b></div><div><div class="k">${T('Supplier')}</div>${esc(x.supplier || '—')}</div>
      ${x.expiry ? `<div><div class="k">${T('Expiry date')}</div><b>${esc(fdate(x.expiry))}</b> (${daysTo(x.expiry)} ${T('days')})</div>` : ''}<div><div class="k">${T('Entered by')}</div>${esc(U(x.by).name)}</div></div>
      <div style="margin-top:10px">${thumbs(x.files)}</div></section>
    ${x.decidedBy ? `<section class="card">${esc(T(x.decision === 'allowed' ? 'Allowed once' : 'Rejected'))} ${T('by')} ${esc(U(x.decidedBy).name)}${x.decisionNote ? ': "' + esc(x.decisionNote) + '"' : ''}</section>` : ''}
    ${isOwner() && x.decision === 'pending' ? `<div class="alert bad">${T('This make is not on your approved list.')}</div><div class="btns"><button class="btn red" data-dd="rejected">${T('Reject')}</button><button class="btn green" data-dd="allowed">${T('Allow once')}</button></div>` : ''}
    ${commentsBlock('delivery', x.id)}</div>`,
    bind(root) { $$('[data-dd]', root).forEach(b => b.onclick = () => openForm({ title: b.dataset.dd === 'allowed' ? 'Allow once' : 'Reject material', fields: [{ k: 'note', label: 'Note to builder', type: 'textarea' }], onSubmit: v => act('delivery_decide', { id, decision: b.dataset.dd, note: v.note }, 'Saved') })); } };
};
ROUTES.approved = () => {
  const mats = (D().materials || []).slice().sort((a, b) => a.sort - b.sort);
  const off = (D().deliveries || []).filter(x => !x.onList && x.decision === 'pending');
  return { html: `<div class="stack"><div class="page-head"><div><h1>${T('Approved materials')}</h1><div class="sub">${T('The builder can only pick makes from this list. Anything else is flagged red and needs owner approval.')}</div></div>${isOwner() ? `<button class="btn" id="addm">+ ${T('Add material')}</button>` : ''}</div>
    ${off.map(x => `<a class="alert bad" style="display:block;text-decoration:none;color:inherit" href="#delivery/${x.id}"><b>${T('Not on list · waiting for owner')}</b><br>${esc(MAT(x.material).name)}: ${esc(x.make)} ${esc(x.grade)}, ${esc(fmtN(x.qty))} ${esc(x.unit)} · ${esc(fdate(x.date))}</a>`).join('')}
    ${mats.map(m => `<section class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><b>${esc(m.name)}</b><span class="sub">${esc(m.unit)}${m.needExpiry ? ' · ' + T('expiry required') : ''}</span></div>
      <div class="seg" style="margin-top:6px">${(m.makes || []).map(x => `<span class="tag t-green" style="font-weight:500">${esc(x.make)}${x.grade ? ' · ' + esc(x.grade) : ''}</span>`).join('') || `<span class="sub">${T('No list yet: any make accepted')}</span>`}</div>
      ${isOwner() ? `<button class="btn ghost small" style="margin-top:8px" data-edit="${m.id}">${T('Edit')}</button>` : ''}</section>`).join('')}</div>`,
    bind(root) {
      const form = m => openForm({ title: m ? T('Edit') + ' ' + m.name : 'Add material', values: m ? { name: m.name, unit: m.unit, needMake: m.needMake, needGrade: m.needGrade, needExpiry: m.needExpiry, makes: m.makes } : { needMake: true },
        fields: [{ k: 'name', label: 'Material', req: true }, { k: 'unit', label: 'Unit', req: true, list: ['bags', 'kg', 'ton', 'nos', 'cft', 'brass', 'sq ft', 'boxes', 'litres', 'm', 'coils'] },
          { k: 'makes', label: 'Approved makes & grades', type: 'lines', addLabel: 'Add make', line: x => `<input class="in" placeholder="${esc(T('Make'))}" value="${esc(x.make || '')}"><input class="in" placeholder="${esc(T('Grade (optional)'))}" value="${esc(x.grade || '')}">`, read: l => { const [a, b] = $$('input', l); return a.value.trim() ? { make: a.value.trim(), grade: b.value.trim() } : null; } },
          { k: 'needMake', type: 'check', checkLabel: 'Make is required' }, { k: 'needGrade', type: 'check', checkLabel: 'Grade is required' }, { k: 'needExpiry', type: 'check', checkLabel: 'Expiry date is required' }],
        onSubmit: v => act('material_save', Object.assign(v, { id: m ? m.id : '' }), 'Saved') });
      const a = $('#addm', root); if (a) a.onclick = () => form(null);
      $$('[data-edit]', root).forEach(b => b.onclick = () => form((D().materials || []).find(x => x.id === b.dataset.edit)));
    } };
};

/* ------------------------------------------------------------------ MESSAGES */
ROUTES.chat = (id) => {
  const chans = (D().channels || []).filter(c => !(c.members || []).length || c.members.includes(me().id) || isOwner());
  if (!id) {
    const seen = store.get('seen', {});
    return { html: `<div class="stack"><div class="page-head"><div><h1>${T('Messages')}</h1><div class="sub">${T('Every message stays on record. Keep private family talk on WhatsApp.')}</div></div>${isOwner() ? `<button class="btn" id="newch">+ ${T('New conversation')}</button>` : ''}</div>
      <section class="card">${chans.map(c => { const ms = (D().messages || []).filter(m => m.channel === c.id); const last = ms[ms.length - 1];
        const un = ms.filter(m => m.by !== me().id && m.createdAt > (seen[c.id] || '')).length;
        return `<a class="row" href="#chat/${c.id}"><span class="avatar" style="background:#E2DED5">${esc(c.name.charAt(0))}</span><span class="grow"><span class="t" style="display:block">${esc(c.name)}</span><span class="s">${last ? esc(U(last.by).name) + ': ' + esc((last.text || T('Photo')).slice(0, 70)) : T('No messages yet')}</span></span>${un ? `<span class="tag t-orange">${un}</span>` : last ? `<span class="sub">${esc(ago(last.createdAt))}</span>` : ''}</a>`; }).join('')}</section></div>`,
      bind(root) { const b = $('#newch', root); if (b) b.onclick = () => openForm({ title: 'New conversation', fields: [{ k: 'name', label: 'Name', req: true, placeholder: 'e.g. Architect + Builder' }, { k: 'members', label: 'Members (owners are always included)', type: 'multi', options: peopleOptions(u => u.role !== 'owner') }], onSubmit: v => act('channel_create', v, 'Created') }); } };
  }
  const c = chans.find(x => x.id === id); if (!c) return notFound();
  const seen = store.get('seen', {}); seen[c.id] = new Date().toISOString(); store.set('seen', seen);
  const ms = (D().messages || []).filter(m => m.channel === c.id);
  const members = (c.members || []).length ? c.members.concat((D().users || []).filter(u => u.role === 'owner').map(u => u.id)).filter((x, i, a) => a.indexOf(x) === i).length : (D().users || []).filter(u => u.active).length;
  return { html: `<div class="stack" style="gap:8px"><div class="page-head" style="margin:0"><div><a href="#chat" class="sub">‹ ${T('Messages')}</a><h1 style="font-size:21px">${esc(c.name)}</h1><div class="sub">${members} ${T('people')}</div></div></div>
    <div class="chat">${ms.map(m => `<div class="bub ${m.by === me().id ? 'me' : ''}${m.pending ? ' pending' : ''}">${m.by !== me().id ? `<div class="who">${esc(U(m.by).name)}</div>` : ''}${esc(m.text)}${thumbs(m.photos)}${m.localPics && m.localPics.length ? `<div class="thumbs">${m.localPics.map(p => `<span class="ph"><img src="${p}" alt=""></span>`).join('')}</div>` : ''}
      <div class="when">${m.pending ? T('Sending…') + ' · ' : ''}${esc(ftime(m.createdAt))} · <a href="#" data-issue="${m.id}">${T('Turn into issue')}</a> · <a href="${waLink(U(m.by).name + ': ' + m.text)}" target="_blank" rel="noopener">WhatsApp</a></div></div>`).join('') || `<div class="empty">${T('Start the conversation.')}</div>`}</div>
    <form class="composer" id="send"><button type="button" class="mic" id="att" aria-label="${esc(T('Add photo'))}" style="background:#E2DED5">${ic('cam', 20)}</button><input type="file" id="attf" accept="image/*" multiple hidden>
      <textarea class="in" id="msg" rows="1" placeholder="${esc(T('Message…'))}"></textarea>${micButton('msg')}<button class="mic" type="submit" aria-label="${esc(T('Send'))}" style="background:var(--ink);color:#fff">${ic('send', 20)}</button></form><div id="attprev" class="thumbs"></div></div>`,
    bind(root) {
      let pics = [];
      $('#att', root).onclick = () => $('#attf', root).click();
      $('#attf', root).onchange = async e => { for (const f of Array.from(e.target.files)) { try { pics.push(await compressImage(f)); } catch (er) { toast(er.message); } } $('#attprev', root).innerHTML = pics.map(p => `<span class="ph"><img src="${p.preview}" alt=""></span>`).join(''); };
      $('#send', root).onsubmit = async e => { e.preventDefault(); const box = $('#msg', root), t = box.value.trim(); if (!t && !pics.length) return;
        const sending = pics; pics = []; box.value = '';
        const send = () => api('message_send', { channel: c.id, text: t, photos: sending.map(p => ({ name: p.name, type: p.type, data: p.data })) }, { quiet: true });
        optimistic('messages', { channel: c.id, text: t, localPics: sending.map(p => p.preview) }, send).then(() => window.scrollTo(0, document.body.scrollHeight))
          .catch(() => { const b = $('#msg'); if (b && !b.value) b.value = t; });
        window.scrollTo(0, document.body.scrollHeight); };
      $$('[data-issue]', root).forEach(a => a.onclick = ev => { ev.preventDefault(); const m = ms.find(x => x.id === a.dataset.issue); issueForm({ title: (m.text || '').slice(0, 150), body: U(m.by).name + ': ' + m.text }); });
      setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 30);
    } };
};

/* ------------------------------------------------------------------ CONTACTS */
ROUTES.contacts = () => {
  const users = (D().users || []).filter(u => u.active || isOwner());
  const group = (title, list) => list.length ? `<div class="sub" style="font-weight:700;margin:6px 2px 2px">${esc(T(title)).toUpperCase()}</div><section class="card">${list.map(u => `<div class="row"><span class="avatar" style="background:${u.role === 'owner' ? 'var(--gold)' : '#E2DED5'}">${esc((u.name || '?').charAt(0))}</span>
    <span class="grow"><span class="t" style="display:block">${esc(u.name)}${!u.active ? ' ' + tag('inactive', 'gray') : ''}${approver() === u.id ? ' ' + tag('Approving owner', 'amber') : ''}</span><span class="s">${esc(T(ROLE[u.role]))}${u.title ? ' · ' + esc(u.title) : ''}${(u.homes || []).length ? ' · ' + u.homes.map(SP).map(esc).join(', ') : ''}</span>
    ${u.phone ? `<br><a class="s" href="tel:${esc(u.phone)}">${esc(u.phone)}</a>` : ''}${u.email ? ` <span class="s">· ${esc(u.email)}</span>` : ''}</span>${isOwner() ? `<button class="btn ghost small" data-u="${u.id}">${T('Edit')}</button>` : ''}</div>`).join('')}</section>` : '';
  const subs = D().subcons || [];
  return { html: `<div class="stack"><div class="page-head"><h1>${T('Parties & contacts')}</h1>${isOwner() ? `<button class="btn" id="addu">+ ${T('Add person')}</button>` : ''}</div>
    ${group('Owners', users.filter(u => u.role === 'owner'))}${group('Parties', users.filter(u => ['architect', 'builder', 'vastu'].includes(u.role)))}${group('Others', users.filter(u => u.role === 'other'))}
    <div style="display:flex;justify-content:space-between;align-items:center;margin:6px 2px 2px"><span class="sub" style="font-weight:700">${T('SUB-CONTRACTORS · added by builder')}</span>${isRole('builder') || isOwner() ? `<button class="btn ghost small" id="adds">+ ${T('Add')}</button>` : ''}</div>
    <section class="card">${subs.map(s => `<div class="row"><span class="grow"><b>${esc(s.trade)}</b> · ${esc(s.name)}${s.phone ? ` · <a href="tel:${esc(s.phone)}">${esc(s.phone)}</a>` : ''}<br><span class="s">${(s.subs || []).length ? s.subs.map(SP).map(esc).join(', ') : T('Whole project')} · ${T('added by')} ${esc(U(s.addedBy).name)}</span></span>${isRole('builder') || isOwner() ? `<button class="btn ghost small" data-s="${s.id}">${T('Edit')}</button>` : ''}</div>`).join('') || `<div class="empty">${T('No sub-contractors added yet.')}</div>`}</section></div>`,
    bind(root) {
      const uform = u => openForm({ title: u ? T('Edit') + ' ' + u.name : 'Add person', values: u ? Object.assign({}, u, { active: u.active !== false }) : { role: 'other', active: true },
        intro: u ? '' : esc(T('They get an email invite and log in with a code sent to this email.')),
        fields: [{ k: 'name', label: 'Name', req: true }, { k: 'email', label: 'Email', type: 'email', req: true }, { k: 'role', label: 'Role', type: 'seg', options: Object.entries(ROLE) },
          { k: 'title', label: 'Title / firm', placeholder: 'e.g. Plumber, Interior designer' }, { k: 'phone', label: 'Phone', type: 'tel' },
          { k: 'homes', label: 'Homes / lawn', type: 'multi', options: subOptions(false) }, { k: 'active', type: 'check', checkLabel: 'Can log in (active)' }],
        onSubmit: v => act('user_save', Object.assign(v, { id: u ? u.id : '' }), u ? 'Saved' : 'Invite sent') });
      const sform = s => openForm({ title: s ? 'Edit sub-contractor' : 'Add sub-contractor', values: s || {},
        fields: [{ k: 'trade', label: 'Trade', req: true, list: ['Shuttering', 'Bar bending', 'Excavation', 'Masonry', 'Plastering', 'Waterproofing', 'Tiling', 'Plumbing labour', 'Electrical labour', 'Painting', 'Fabrication'] },
          { k: 'name', label: 'Name / team', req: true }, { k: 'phone', label: 'Phone', type: 'tel' }, { k: 'subs', label: 'Works on', type: 'multi', options: subOptions(false) }],
        onSubmit: v => act('subcon_save', Object.assign(v, { id: s ? s.id : '' }), 'Saved') });
      const a = $('#addu', root); if (a) a.onclick = () => uform(null);
      const b = $('#adds', root); if (b) b.onclick = () => sform(null);
      $$('[data-u]', root).forEach(x => x.onclick = () => uform((D().users || []).find(u => u.id === x.dataset.u)));
      $$('[data-s]', root).forEach(x => x.onclick = () => sform((D().subcons || []).find(s => s.id === x.dataset.s)));
    } };
};

/* ------------------------------------------------------------------ DOCUMENTS */
ROUTES.documents = () => {
  const list = newest((D().documents || []).filter(inSub));
  return { chips: true, html: listPage({ route: 'documents', title: 'Documents', sub: 'Sanctioned plan, agreements, soil test, NOCs, warranties', add: isOwner() || isRole('architect') ? `<button class="btn" id="newdoc">+ ${T('Upload')}</button>` : '',
    rows: list.map(x => `<div class="row"><span class="grow"><span class="t" style="display:block">${esc(x.title)}</span><span class="s">${esc(x.category || '')} · ${esc(SP(x.sub))} · ${esc(fdate(x.createdAt))}</span>${thumbs(x.files)}</span></div>`), empty: 'No documents yet.' }),
    bind(root) { const b = $('#newdoc', root); if (b) b.onclick = () => openForm({ title: 'Upload document', values: { sub: defSub() }, fields: [{ k: 'title', label: 'Title', req: true }, { k: 'category', label: 'Category', list: ['Sanctioned plan', 'Agreement', 'Soil test', 'NOC', 'Warranty', 'Bill', 'Other'] }, { k: 'sub', label: 'For', type: 'select', options: subOptions(true) }, { k: 'files', label: 'File', type: 'files', req: true }], onSubmit: v => act('doc_upload', v, 'Uploaded') }); } };
};

/* ------------------------------------------------------------------ PROGRESS REPORT */
ROUTES.progress = (arg) => {
  const saved = newest(D().progress || []);
  const q = new URLSearchParams((arg || '').replace(/^\?/, ''));
  if (q.get('from')) return progressView(q.get('from'), q.get('to'), (q.get('subs') || '').split(',').filter(Boolean), q.get('saved'));
  const first = new Date(); first.setDate(1);
  return { html: `<div class="stack"><div class="page-head"><div><h1>${T('Progress report')}</h1><div class="sub">${T('Choose any dates and sub-projects. Includes work done, workers, materials, drawings, issues and photos.')}</div></div></div>
    <form class="card" id="pf"><div class="grid2"><div class="field"><label class="f" for="pfrom">${T('From')}</label><input class="in" type="date" id="pfrom" value="${localDate(first)}"></div>
      <div class="field"><label class="f" for="pto">${T('To')}</label><input class="in" type="date" id="pto" value="${localDate()}"></div></div>
      <div class="field"><div class="f">${T('Sub-projects')}</div><div class="seg" id="psubs">${(D().subprojects || []).map(s => `<button type="button" class="on" data-v="${s.id}" aria-pressed="true">${esc(s.name)}</button>`).join('')}</div></div>
      <div class="btns"><button class="btn" type="submit">${T('Make report')}</button></div>
      <div class="seg" style="margin-top:10px">${[['This week', 7], ['Last 15 days', 15], ['This month', 0]].map(([l, n]) => `<button type="button" data-quick="${n}">${T(l)}</button>`).join('')}</div></form>
    ${saved.length ? `<section class="card"><h3 style="font-size:17px;margin-bottom:4px">${T('Saved reports')}</h3>${saved.map(p => `<a class="row" href="#progress/?from=${p.from}&to=${p.to}&subs=${(p.subs || []).join(',')}&saved=${p.id}"><span class="grow"><span class="t">${esc(fdate(p.from))} – ${esc(fdate(p.to))}</span><span class="s" style="display:block">${(p.subs || []).map(SP).map(esc).join(', ') || T('All')} · ${T('by')} ${esc(U(p.by).name)}</span></span><span style="font-size:22px">›</span></a>`).join('')}</section>` : ''}</div>`,
    bind(root) {
      $$('#psubs button', root).forEach(b => b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); });
      $$('[data-quick]', root).forEach(b => b.onclick = () => { const n = Number(b.dataset.quick), f = new Date(); if (n) f.setDate(f.getDate() - n + 1); else f.setDate(1); $('#pfrom', root).value = localDate(f); $('#pto', root).value = localDate(); });
      $('#pf', root).onsubmit = e => { e.preventDefault(); const subs = $$('#psubs button.on', root).map(b => b.dataset.v);
        location.hash = `#progress/?from=${$('#pfrom', root).value}&to=${$('#pto', root).value}&subs=${subs.join(',')}`; };
    } };
};
function progressFacts(from, to, subs) {
  const inRange = s => { const d = String(s || '').slice(0, 10); return d >= from && d <= to; };
  const inS = rec => !subs.length || !rec.sub || subs.includes(rec.sub);
  const reps = (D().reports || []).filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const workerDays = reps.reduce((s, r) => s + Object.values(r.workers || {}).reduce((a, n) => a + (Number(n) || 0), 0), 0);
  const byType = {}; reps.forEach(r => Object.entries(r.workers || {}).forEach(([k, n]) => { byType[k] = (byType[k] || 0) + Number(n || 0); }));
  const busiest = reps.slice().sort((a, b) => Object.values(b.workers || {}).reduce((s, n) => s + Number(n || 0), 0) - Object.values(a.workers || {}).reduce((s, n) => s + Number(n || 0), 0))[0];
  const tasks = reps.flatMap(r => (r.tasks || []).filter(t => !subs.length || !t.sub || subs.includes(t.sub)).map(t => Object.assign({ date: r.date }, t)));
  const mats = (D().materials || []).map(m => {
    const rec = (D().deliveries || []).filter(d => d.material === m.id && inRange(d.date) && d.decision !== 'rejected' && (d.mode === 'bulk' || inS(d))).reduce((s, d) => s + Number(d.qty || 0), 0);
    const used = (D().usage || []).filter(u => u.material === m.id && inRange(u.date) && inS(u)).reduce((s, u) => s + Number(u.qty || 0), 0);
    return { name: m.name, unit: m.unit, received: rec, used };
  }).filter(x => x.received || x.used);
  const dw = (D().drawings || []).filter(inS);
  const drawings = { issued: dw.filter(d => inRange(d.createdAt)), approved: dw.filter(d => inRange(d.ownerAt) && d.owner === 'approved' && (d.vastu === 'approved' || d.vastu === 'na')), pushed: dw.filter(d => inRange(d.pushedAt)), gfc: dw.filter(d => d.builder === 'accepted' && inRange(d.builderAt)), objections: dw.filter(d => d.builder === 'objected' && inRange(d.builderAt)) };
  const iss = (D().issues || []).filter(inS);
  const issues = { raised: iss.filter(i => inRange(i.createdAt)), closed: iss.filter(i => inRange(i.closedAt)), open: iss.filter(i => i.status !== 'closed') };
  const extra = (D().extrawork || []).filter(x => inS(x) && inRange(x.createdAt));
  const changes = (D().changes || []).filter(x => inS(x) && inRange(x.createdAt));
  const photos = [];
  reps.forEach(r => (r.photos || []).forEach(p => photos.push({ id: p.id, cap: fdate(r.date) + ' · ' + T('Site') })));
  iss.forEach(i => { if (inRange(i.createdAt)) (i.photos || []).forEach(p => photos.push({ id: p.id, cap: fdate(i.createdAt) + ' · ' + SP(i.sub) + ' · ' + T('Issue') })); if (inRange(i.closedAt) || inRange(i.updatedAt)) (i.fixPhotos || []).forEach(p => photos.push({ id: p.id, cap: SP(i.sub) + ' · ' + T('Fix') })); });
  (D().approvals || []).filter(a => inS(a) && inRange(a.createdAt)).forEach(a => (a.files || []).filter(f => /image/.test(f.type)).forEach(p => photos.push({ id: p.id, cap: fdate(a.createdAt) + ' · ' + SP(a.sub) + ' · ' + a.title })));
  return { from, to, subs, reps, workerDays, byType, busiest, tasks, mats, drawings, issues, extra, changes, photos };
}
function progressView(from, to, subs, savedId) {
  const F = progressFacts(from, to, subs);
  const saved = savedId ? (D().progress || []).find(p => p.id === savedId) : null;
  const summaryKey = 'sum_' + from + '_' + to + '_' + subs.join(',');
  const summary = saved ? saved.summary : store.get(summaryKey, '');
  const subsTxt = subs.length ? subs.map(SP).join(', ') : T('All');
  const done = F.tasks.filter(t => t.status === 'done');
  return { html: `<div class="stack">
    <div class="page-head"><div><a href="#progress" class="sub noprint">‹ ${T('Progress report')}</a><h1>${T('Progress report')}</h1><div class="sub">${esc(fdate(from))} – ${esc(fdate(to))} · ${esc(subsTxt)} · ${T('made by')} ${esc(me().name)}</div></div>
      <div class="btns noprint"><button class="btn ghost small" id="print">${T('Download PDF / Print')}</button>${!saved ? `<button class="btn ghost small" id="save">${T('Save report')}</button>` : ''}</div></div>
    <section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h3 style="font-size:17px">${T('Summary')}</h3>${D().assistantReady && !saved ? `<button class="btn gold small noprint" id="sum">${ic('spark', 18)} ${summary ? T('Rewrite summary') : T('Write summary with assistant')}</button>` : ''}</div>
      <p id="sumtxt" style="margin:8px 0 0;white-space:pre-wrap">${summary ? esc(summary) : `<span class="sub">${D().assistantReady ? T('Tap the button to have the assistant write a summary.') : T('Assistant is not switched on.')}</span>`}</p>
      ${summary ? `<div class="noprint" style="margin-top:8px">${waButton('Tathastu progress ' + fdate(from) + ' – ' + fdate(to) + ' (' + subsTxt + '):\n' + summary)}</div>` : ''}</section>
    <div class="grid3"><div class="stat"><b>${F.reps.length}</b><span>${T('days reported')}</span></div><div class="stat"><b>${F.workerDays}</b><span>${T('worker-days')}</span></div><div class="stat"><b>${done.length}/${F.tasks.length}</b><span>${T('tasks done')}</span></div></div>
    <section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Workforce')}</h3><div class="sub">${Object.entries(F.byType).map(([k, n]) => esc(T(k)) + ': ' + n).join(' · ') || '—'}${F.busiest ? ' · ' + T('busiest day') + ' ' + esc(fdate(F.busiest.date)) : ''}</div></section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Work done')}</h3>${F.tasks.length ? `<div class="scroll"><table class="t"><thead><tr><th>${T('Date')}</th><th>${T('Where')}</th><th>${T('Task')}</th><th>${T('Status')}</th></tr></thead><tbody>${F.tasks.map(t => `<tr><td style="white-space:nowrap">${esc(fdate(t.date))}</td><td>${esc(SP(t.sub))}</td><td>${esc(t.text)}</td><td>${esc(T({ done: 'Done', half: 'Half', not: 'Not done' }[t.status] || 'Planned'))}</td></tr>`).join('')}</tbody></table></div>` : `<div class="sub">${T('No tasks in this period.')}</div>`}
      ${F.reps.filter(r => r.attention).map(r => `<div class="alert warn" style="margin-top:8px"><b>${esc(fdate(r.date))}:</b> ${esc(r.attention)}</div>`).join('')}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Materials')}</h3>${F.mats.length ? `<table class="t"><thead><tr><th>${T('Material')}</th><th class="num">${T('Received')}</th><th class="num">${T('Used')}</th></tr></thead><tbody>${F.mats.map(m => `<tr><td>${esc(m.name)}</td><td class="num">${fmtN(m.received)} ${esc(m.unit)}</td><td class="num">${fmtN(m.used)} ${esc(m.unit)}</td></tr>`).join('')}</tbody></table>` : `<div class="sub">—</div>`}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Drawings & approvals')}</h3><div class="kv"><div><div class="k">${T('Issued')}</div><b>${F.drawings.issued.length}</b></div><div><div class="k">${T('Approved')}</div><b>${F.drawings.approved.length}</b></div><div><div class="k">${T('Pushed to builder')}</div><b>${F.drawings.pushed.length}</b></div><div><div class="k">${T('Good for construction')}</div><b>${F.drawings.gfc.length}</b></div><div><div class="k">${T('Builder objections')}</div><b>${F.drawings.objections.length}</b></div><div><div class="k">${T('Extra work flagged')}</div><b>${F.extra.length}</b></div></div></section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:6px">${T('Issues')}</h3><div class="kv"><div><div class="k">${T('Raised')}</div><b>${F.issues.raised.length}</b></div><div><div class="k">${T('Closed')}</div><b>${F.issues.closed.length}</b></div><div><div class="k">${T('Still open')}</div><b>${F.issues.open.length}</b></div></div>
      ${F.issues.open.slice(0, 10).map(i => `<div class="row"><span class="grow">${esc(SP(i.sub))} · ${esc(i.title)}</span>${tag(i.severity, i.severity === 'High' ? 'red' : 'amber')}</div>`).join('')}</section>
    <section class="card"><h3 style="font-size:17px;margin-bottom:8px">${T('Photos')} (${F.photos.length})</h3>${F.photos.length ? `<div class="gallery">${F.photos.map(p => `<figure><a href="${driveView(p.id)}" target="_blank" rel="noopener"><img loading="lazy" src="${driveThumb(p.id, 500)}" alt=""></a><figcaption>${esc(p.cap)}</figcaption></figure>`).join('')}</div>` : `<div class="sub">${T('No photos in this period.')}</div>`}</section>
  </div>`,
    bind(root) {
      $('#print', root).onclick = () => window.print();
      const sv = $('#save', root); if (sv) sv.onclick = () => act('progress_save', { from, to, subs, summary: store.get(summaryKey, '') }, 'Report saved');
      const sb = $('#sum', root); if (sb) sb.onclick = async () => {
        const facts = { subProjects: subsTxt, daysReported: F.reps.length, workerDays: F.workerDays, workersByType: F.byType,
          tasks: F.tasks.map(t => fdate(t.date) + ' ' + SP(t.sub) + ': ' + t.text + ' (' + (t.status || 'planned') + ')'),
          achieved: F.reps.map(r => r.achieved).filter(Boolean), attention: F.reps.map(r => r.attention).filter(Boolean), pending: F.reps.slice(-3).map(r => r.pending).filter(Boolean),
          materials: F.mats, drawings: { issued: F.drawings.issued.map(d => d.title + ' Rev ' + d.rev), goodForConstruction: F.drawings.gfc.map(d => d.title + ' Rev ' + d.rev), builderObjections: F.drawings.objections.map(d => d.title) },
          issues: { raised: F.issues.raised.map(i => i.title), closed: F.issues.closed.length, stillOpen: F.issues.open.map(i => i.title + ' (' + i.severity + ')') },
          extraWork: F.extra.map(x => x.title + ' – ' + x.status), changes: F.changes.map(c => c.title + ' – ' + c.status) };
        try { const r = await api('assistant_summary', { from, to, facts, lang: S.lang }); store.set(summaryKey, r.summary); render(); } catch (e) { toast(e.message, 4000); }
      };
    } };
}

/* ------------------------------------------------------------------ ASSISTANT */
ROUTES.assistant = () => {
  const chat = store.get('ai', []);
  const examples = isRole('builder') ? ['What is pending with me?', 'How much cement is left?', 'Report an issue: crack in Home 3 kitchen wall'] :
    ['What is pending with the builder?', 'How much cement is left, and when does it expire?', "Summarise this week's work for Home 2", 'Draft a WhatsApp message to the architect about the sill height'];
  const AT = { issue: 'Report an issue', query: 'Raise a query', suggestion: 'New suggestion', extrawork: 'Flag extra work', change: 'Request change' };
  return { html: `<div class="stack" style="gap:8px"><div class="page-head" style="margin:0"><div><h1>${T('Tathastu Assistant')}</h1><div class="sub">${T('Ask in Hindi or English. It only sees Tathastu data.')}</div></div>${chat.length ? `<button class="btn ghost small" id="clr">${T('New chat')}</button>` : ''}</div>
    ${!D().assistantReady ? `<div class="alert warn">${T('The assistant is not switched on yet. An owner adds the Gemini key in the Apps Script settings (see setup guide).')}</div>` : ''}
    <div class="chat">${chat.length ? chat.map((m, i) => `<div class="bub ${m.role === 'user' ? 'me' : ''}">${esc(m.text)}${m.action && AT[m.action.type] ? `<div style="margin-top:8px"><button class="btn small gold" data-act="${i}">${esc(T(AT[m.action.type]))} →</button></div>` : ''}${m.role !== 'user' ? `<div class="when"><a href="${waLink(m.text)}" target="_blank" rel="noopener">WhatsApp</a></div>` : ''}</div>`).join('')
      : `<div class="card"><div class="sub" style="margin-bottom:6px">${T('Try asking')}:</div>${examples.map(e => `<button class="btn ghost small" style="margin:3px" data-ex="${esc(T(e))}">${esc(T(e))}</button>`).join('')}</div>`}</div>
    <form class="composer" id="ask"><textarea class="in" id="q" rows="1" placeholder="${esc(T('Ask anything about the project…'))}"></textarea>${micButton('q')}<button class="mic" type="submit" aria-label="${esc(T('Send'))}" style="background:var(--ink);color:#fff">${ic('send', 20)}</button></form></div>`,
    bind(root) {
      const send = async text => {
        if (!text.trim()) return;
        const c = store.get('ai', []); c.push({ role: 'user', text: text.trim() }); store.set('ai', c); render();
        try {
          const r = await api('assistant_ask', { messages: c.map(m => ({ role: m.role, text: m.text })) });
          const c2 = store.get('ai', []); c2.push({ role: 'assistant', text: r.reply, action: r.action }); store.set('ai', c2.slice(-30)); render();
        } catch (e) { toast(e.message, 4500); }
        window.scrollTo(0, document.body.scrollHeight);
      };
      $('#ask', root).onsubmit = e => { e.preventDefault(); send($('#q', root).value); };
      $$('[data-ex]', root).forEach(b => b.onclick = () => send(b.dataset.ex));
      const clr = $('#clr', root); if (clr) clr.onclick = () => { store.set('ai', []); render(); };
      $$('[data-act]', root).forEach(b => b.onclick = () => {
        const a = store.get('ai', [])[Number(b.dataset.act)].action, f = a.fields || {};
        ({ issue: () => issueForm(f), query: () => queryForm('', f), suggestion: () => suggestionForm(f), extrawork: () => extraForm(f), change: () => changeForm(f) }[a.type] || (() => {}))();
      });
      setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 30);
    } };
};

/* ------------------------------------------------------------------ SETTINGS */
ROUTES.settings = () => {
  const s = D().settings || {}, owners = (D().users || []).filter(u => u.role === 'owner' && u.active);
  const pushState = !pushSupported() ? T('Not available here') : Notification.permission === 'granted' && store.get('pushOk', false) ? T('On') : Notification.permission === 'denied' ? T('Blocked in phone settings') : T('Off');
  return { html: `<div class="stack"><div class="page-head"><div><h1>${T('Settings')}</h1><div class="sub">${esc(me().name)} · ${esc(me().email || '')} · ${esc(T(ROLE[me().role]))}</div></div></div>
    <section class="card stack"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>${T('Language')}</b></span><div class="seg"><button class="${S.lang === 'en' ? 'on' : ''}" data-l="en">English</button><button class="${S.lang === 'hi' ? 'on' : ''}" data-l="hi">हिंदी</button></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span><b>${T('Phone notifications')}</b><br><span class="sub">${esc(pushState)}${!D().pushReady ? ' · ' + T('not set up on the server yet') : ''}</span></span>${pushSupported() && D().pushReady ? `<button class="btn small" data-push>${T('Turn on / refresh')}</button>` : `<a class="btn ghost small" href="#help">${T('How to install')}</a>`}</div>
      <div class="sub">${T('Every evening at 8 pm you also get an email listing anything waiting on you.')}</div></section>
    ${isOwner() ? `<section class="card stack"><h3 style="font-size:17px">${T('Project')}</h3>
      <div class="field" style="margin:0"><label class="f" for="appr">${T('Approving owner')}</label><select class="in" id="appr"><option value="">${T('Not chosen yet (any owner can approve)')}</option>${owners.map(o => `<option value="${o.id}"${s.approvingOwner === o.id ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
        <div class="help">${T('Gives final yes for drawings, extra work, changes and sign-offs.')}</div></div>
      <div class="field" style="margin:0"><label class="f" for="pname">${T('Project name')}</label><input class="in" id="pname" value="${esc(s.projectName || '')}"></div>
      <button class="btn" id="saveset">${T('Save')}</button></section>` : ''}
    <section class="card"><h3 style="font-size:17px;margin-bottom:4px">${T('Sub-projects')}</h3>${(D().subprojects || []).map(p => `<div class="row"><span class="grow"><b>${esc(p.name)}</b><br><span class="s">${T('Stage')}: ${esc(p.stage || '—')}</span></span>${isOwner() || isRole('builder') ? `<button class="btn ghost small" data-sp="${p.id}">${T('Edit')}</button>` : ''}</div>`).join('')}
      ${isOwner() ? `<button class="btn ghost small" style="margin-top:8px" id="addsp">+ ${T('Add sub-project')}</button>` : ''}</section>
    <section class="card stack"><a href="#help">${T('Install & help')}</a><a href="#contacts">${T('Parties & contacts')}</a><button class="btn ghost" id="logout">${T('Log out')}</button><div class="sub">Tathastu ${esc(D().version || '')}</div></section></div>`,
    bind(root) {
      bindPush(root);
      $$('[data-l]', root).forEach(b => b.onclick = () => { S.lang = b.dataset.l; store.set('lang', S.lang); store.set('langSet', true); render(); api('me_save', { lang: S.lang }, { quiet: true }).catch(() => {}); });
      const ss = $('#saveset', root); if (ss) ss.onclick = () => act('settings_save', { approvingOwner: $('#appr', root).value, projectName: $('#pname', root).value }, 'Saved');
      $('#logout', root).onclick = () => logout();
      const spf = p => openForm({ title: p ? T('Edit') + ' ' + p.name : 'Add sub-project', values: p || {}, fields: (isOwner() ? [{ k: 'name', label: 'Name', req: true }] : []).concat(p ? [{ k: 'stage', label: 'Current stage', placeholder: 'e.g. First-floor slab' }] : []), onSubmit: v => act('subproject_save', Object.assign(v, { id: p ? p.id : '' }), 'Saved') });
      const a = $('#addsp', root); if (a) a.onclick = () => spf(null);
      $$('[data-sp]', root).forEach(b => b.onclick = () => spf((D().subprojects || []).find(x => x.id === b.dataset.sp)));
    } };
};

/* ------------------------------------------------------------------ start */
function start() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
  restoreToken().then(() => { if (S.token) { refresh(true); setTimeout(maybeAskPush, 3000); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - S.lastSync > 20000) refresh(true); });
  setInterval(() => { if (document.visibilityState === 'visible' && !$('#sheet-root').innerHTML && !S.busy) refresh(true); }, 120000);
  setInterval(() => { if (document.visibilityState === 'visible' && /^#chat\//.test(location.hash) && !S.busy && Date.now() - S.lastSync > 7000) refresh(true); }, 4000);
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', () => refresh(true));
}
start();
})();
