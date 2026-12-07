import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  eps, DEFAULTS, SENS_Q, SENS_AB, APP_MP, APP_M, QLABEL, PH,
  todayStr, toN, fromN, fmtShortY, dLong, tFmt, round05,
  quality, tempCorr, effTemp, analyzeAll, demoData
} from './rules.js';

const $ = s => document.querySelector(s);
const KEY = 'sintotermico-v1';
const KEY_DEMO = 'sintotermico-demo-off';
const KEY_ACK = 'sintotermico-aviso-ok';
const native = Capacitor.isNativePlatform();

const state = { settings: { ...DEFAULTS }, days: {}, loaded: false, demo: false, view: null, sel: todayStr(), tab: 'hoy' };
let real = { settings: { ...DEFAULTS }, days: {} };

/* ---------- almacenamiento en el dispositivo ---------- */
async function pget(key) { try { return (await Preferences.get({ key })).value; } catch (e) { return null; } }
async function pset(key, value) { await Preferences.set({ key, value }); }
let saving = Promise.resolve();
function persist() {
  const snapshot = JSON.stringify(real);
  saving = saving.catch(() => {}).then(() => pset(KEY, snapshot));
  return saving;
}
async function loadAll() {
  const raw = await pget(KEY);
  if (raw) {
    try { const o = JSON.parse(raw); real = { settings: { ...DEFAULTS, ...(o.settings || {}) }, days: o.days || {} }; } catch (e) { /* copia dañada: empieza vacío */ }
  }
  const demoOff = (await pget(KEY_DEMO)) === '1';
  state.demo = Object.keys(real.days).length === 0 && !demoOff;
  if (state.demo) { const d = demoData(); state.settings = d.settings; state.days = d.days; }
  else { state.settings = real.settings; state.days = real.days; }
  state.loaded = true;
  if ((await pget(KEY_ACK)) !== '1') $('#welcome').hidden = false;
}
$('#wOk').addEventListener('click', async () => { $('#welcome').hidden = true; try { await pset(KEY_ACK, '1'); } catch (e) {} });

/* ---------- utilidades de interfaz ---------- */
let toastT = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3000); }
function segSet(el, v) { el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === (v || '')))); }
function segGet(el) { const b = el.querySelector('button[aria-pressed="true"]'); return b ? b.dataset.v : ''; }
function bindSeg(el, cb) { el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; segSet(el, b.dataset.v); cb && cb(b.dataset.v); }); }
function chipsSet(el, vals, single) { el.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', String(single ? b.dataset.v === vals : (vals || []).includes(b.dataset.v)))); }
function chipsGet(el) { return [...el.querySelectorAll('.chip[aria-pressed="true"]')].map(b => b.dataset.v); }

/* ---------- pestañas ---------- */
const TAB_TITLES = { hoy: 'Hoy', grafica: 'Gráfica', ajustes: 'Ajustes' };
function goTab(t, keepScroll) {
  state.tab = t;
  document.querySelectorAll('.tab').forEach(s => { s.hidden = s.dataset.tab !== t; });
  document.querySelectorAll('.tabbar button').forEach(b => { if (b.dataset.go === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#tabTitle').textContent = TAB_TITLES[t];
  if (!keepScroll) window.scrollTo(0, 0);
  if (t === 'grafica') scrollChartToToday();
}
document.querySelectorAll('.tabbar button').forEach(b => b.addEventListener('click', () => goTab(b.dataset.go)));

/* ---------- formulario ---------- */
function parseTemp(s) { const t = String(s || '').trim().replace(',', '.'); if (t === '' || isNaN(+t)) return null; return Math.round(+t * 100) / 100; }
function loadForm(date) {
  state.sel = date; $('#fDate').value = date;
  const d = state.days[date] || {};
  segSet($('#fBleed'), d.bleed || '');
  $('#fStart').checked = !!d.start;
  $('#fTemp').value = d.temp != null && d.temp !== '' ? String(d.temp).replace('.', ',') : '';
  $('#fTime').value = d.time || (state.days[date] ? '' : state.settings.usualTime || '');
  $('#fExcl').checked = !!d.excl;
  chipsSet($('#fSens'), d.sens || '', true);
  chipsSet($('#fApp'), d.app || []);
  segSet($('#fCx'), d.cervix || '');
  segSet($('#fLh'), d.lh || '');
  $('#fRel').checked = !!d.rel;
  $('#fNote').value = d.note || '';
  $('#delBtn').hidden = state.demo || !real.days[date];
  $('#cxField').hidden = !state.settings.useCervix;
  updateClassLine();
}
function formRecord() {
  return {
    date: $('#fDate').value, start: $('#fStart').checked, bleed: segGet($('#fBleed')),
    temp: parseTemp($('#fTemp').value), time: $('#fTime').value || '', excl: $('#fExcl').checked,
    sens: chipsGet($('#fSens'))[0] || '', app: chipsGet($('#fApp')), cervix: segGet($('#fCx')), lh: segGet($('#fLh')),
    rel: $('#fRel').checked, note: $('#fNote').value.trim().slice(0, 300)
  };
}
function updateClassLine() {
  const r = formRecord(); const q = quality(r); const el = $('#classLine'); el.textContent = '';
  const add = (label, val) => { const s = document.createElement('span'); s.textContent = label + ' '; const b = document.createElement('strong'); b.textContent = val; s.appendChild(b); el.appendChild(s); };
  add('Moco:', q == null ? 'sin anotar' : QLABEL[q]);
  if (r.temp != null) {
    const c = tempCorr(r, state.settings); const e = round05(r.temp + c);
    add('Temperatura usada:', tFmt(e) + ' °C');
    $('#fTempNote').textContent = c ? ('Corregida ' + (c > 0 ? '+' : '−') + tFmt(Math.abs(c)) + ' °C por tomarla a otra hora que la habitual (' + state.settings.usualTime + ').') : '';
  } else $('#fTempNote').textContent = '';
}
$('#fDate').addEventListener('change', e => { if (e.target.value) loadForm(e.target.value); });
bindSeg($('#fBleed'), v => {
  if (v === 'regla' && !state.days[state.sel]) { const prev = state.days[fromN(toN(state.sel) - 1)]; $('#fStart').checked = !(prev && prev.bleed === 'regla'); }
  if (v !== 'regla') $('#fStart').checked = false;
  updateClassLine();
});
bindSeg($('#fCx')); bindSeg($('#fLh'));
$('#fSens').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; const on = b.getAttribute('aria-pressed') === 'true'; chipsSet($('#fSens'), on ? '' : b.dataset.v, true); updateClassLine(); });
$('#fApp').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); updateClassLine(); });
['#fTemp', '#fTime'].forEach(s => $(s).addEventListener('input', updateClassLine));

async function leaveDemo() {
  state.demo = false; try { await pset(KEY_DEMO, '1'); } catch (e) {}
  state.settings = real.settings; state.days = real.days; state.view = null;
}
$('#entry').addEventListener('submit', async e => {
  e.preventDefault();
  const r = formRecord(); if (!r.date) { toast('Elige una fecha.'); return; }
  if ($('#fTemp').value.trim() !== '' && r.temp == null) { toast('Escribe la temperatura con números, por ejemplo 36,45.'); return; }
  if (r.temp != null && (r.temp < 34 || r.temp > 39)) { toast('Revisa la temperatura: debe estar entre 34 y 39 °C.'); return; }
  if (state.demo) await leaveDemo();
  real.days[r.date] = r; state.days = real.days;
  render(); loadForm(r.date);
  $('#saveBtn').disabled = true;
  try { await persist(); toast('Día guardado'); }
  catch (err) { toast('No se pudo guardar. Inténtalo de nuevo.'); }
  finally { $('#saveBtn').disabled = false; }
});
$('#delBtn').addEventListener('click', async () => {
  const date = state.sel; if (state.demo || !real.days[date]) return;
  delete real.days[date]; render(); loadForm(date);
  try { await persist(); toast('Día borrado'); } catch (err) { toast('No se pudo borrar.'); }
});
$('#startOwn').addEventListener('click', async () => { await leaveDemo(); render(); loadForm(todayStr()); });

/* ---------- modo ---------- */
function setMode(m) { $('#modePos').setAttribute('aria-pressed', String(m === 'posponer')); $('#modeBus').setAttribute('aria-pressed', String(m === 'buscar')); }
async function changeMode(m) {
  if (state.demo) { state.settings.mode = m; render(); return; }
  real.settings = { ...real.settings, mode: m }; state.settings = real.settings; render();
  try { await persist(); } catch (e) { toast('No se pudo guardar el ajuste.'); }
}
$('#modePos').addEventListener('click', () => changeMode('posponer'));
$('#modeBus').addEventListener('click', () => changeMode('buscar'));

/* ---------- hoy ---------- */
function li(label, text) { const l = document.createElement('li'); const b = document.createElement('b'); b.textContent = label; const s = document.createElement('span'); s.textContent = text; l.append(b, s); return l; }
function guidance(st, a) {
  const bus = state.settings.mode === 'buscar';
  if (st === 'menses') return a.experienced ? 'Durante la regla estos días no cuentan como infértiles: ' + a.mensReasons.join('; ') + '.' : 'Hasta conocer 6 ciclos, los días de regla no se consideran infértiles.';
  if (st === 'pre-menses') return bus ? 'Regla. La ventana fértil aún no se ha abierto.' : 'Se cumplen las condiciones para contar la regla como fase relativamente infértil, siempre que no haya moco.';
  if (st === 'pre' || st === 'pre-pending') {
    if (bus) return 'Aún no se ha abierto la ventana fértil.';
    const base = a.experienced ? 'Relaciones por la noche en días secos. Si no sabes distinguir el líquido seminal del moco, en noches alternas.' : 'Usuaria nueva: relaciones en noches alternas, siempre que haya sequedad.';
    return (st === 'pre-pending' ? 'Confírmalo esta noche al anotar: cualquier moco o sensación de humedad abre la ventana fértil. ' : '') + base;
  }
  if (st === 'fertile') return bus ? 'Ventana fértil. Los mejores días son los de moco M+ (transparente, elástico, lubricado).' : 'Ventana fértil: abstinencia si estáis posponiendo. Ante la duda, considera el día fértil y consulta con tu monitora.';
  if (st === 'post-night') return bus ? 'Termina la ventana fértil esta noche.' : 'Esta noche se completa el doble chequeo: desde la noche, fase infértil hasta la próxima regla.';
  if (st === 'post') return bus ? 'Fase postovulatoria. Si la temperatura sigue alta más de 16 días, puede indicar embarazo.' : 'Fase infértil hasta la próxima regla. Ya puedes dejar de anotar si quieres.';
  return '';
}
function renderToday(an) {
  const tN = toN(todayStr());
  $('#todaySub').textContent = state.demo ? 'ejemplo' : dLong(tN);
  const box = $('#statusBox'), ul = $('#checks'); ul.textContent = '';
  if (!state.loaded) return;
  const cur = an.length ? an[an.length - 1] : null;
  if (!cur || tN < cur.cy.startN) {
    box.style.setProperty('--st', 'var(--accent)');
    $('#stEyebrow').textContent = 'Para empezar';
    $('#stBig').textContent = 'Marca el primer día de tu regla';
    $('#stText').textContent = 'En el registro, elige ese día, marca «Regla» y «Primer día de regla». Si ya conoces la duración de tus ciclos anteriores, añádela en Ajustes.';
    return;
  }
  const n = tN - cur.cy.startN + 1; const st = cur.status(n); const ph = PH[st];
  box.style.setProperty('--st', ph.c);
  $('#stEyebrow').textContent = 'Día ' + n + ' del ciclo';
  $('#stBig').textContent = ph.t;
  $('#stText').textContent = guidance(st, cur);
  if (cur.calc) ul.appendChild(li('Cálculo', cur.calc.rule + ': último día relativamente infértil, el día ' + cur.calc.day + ' (' + cur.calc.why + ').'));
  else ul.appendChild(li('Cálculo', cur.useCx ? 'Sin cálculo todavía: el doble chequeo se hace con moco y cuello.' : 'Sin cálculo todavía: hacen falta 6 ciclos conocidos. Mientras tanto, normas de usuaria nueva.'));
  let m = cur.firstMucus ? 'Primer cambio el día ' + cur.firstMucus + '. ' : 'Sin moco ni sensación de humedad tras la regla. ';
  if (cur.peak) { m += 'Día pico: ' + cur.peak + '. '; m += cur.mucusClose ? 'Infertilidad por moco desde la noche del día ' + cur.mucusClose + '.' : 'Días post‑pico anotados: ' + cur.postPeakSeen + ' de 3.'; }
  else if (cur.lastMP) m += 'Último M+ el día ' + cur.lastMP + '; el pico se reconoce cuando cambie.';
  ul.appendChild(li('Moco', m));
  const t = cur.temp; let tm;
  if (t.status === 'ok') tm = '1.ª temperatura alta el día ' + t.firstHighN + ', línea base ' + tFmt(t.base) + ' °C. Confirmada la mañana del día ' + t.confirmN + ' (' + t.rule + ').';
  else if (t.status === 'pending') tm = '1.ª temperatura alta el día ' + t.firstHighN + ', línea base ' + tFmt(t.base) + ' °C. ' + t.note;
  else tm = cur.L.length < 7 ? 'Hacen falta al menos 7 temperaturas para aplicar 3 sobre 6 (' + cur.L.length + ' anotadas).' : 'Aún no hay una temperatura por encima de las 6 anteriores.';
  ul.appendChild(li('Temperatura', tm));
  if (cur.useCx) { let c = cur.firstCx ? 'Primer cambio el día ' + cur.firstCx + '. ' : 'Sin cambios anotados. '; if (cur.cxClose) c += 'Tercera noche de cuello infértil: día ' + cur.cxClose + '.'; else if (cur.lastCxF) c += 'Último día fértil: ' + cur.lastCxF + '.'; ul.appendChild(li('Cuello', c)); }
  if (cur.post) { const by = cur.post.by.map(c => c.k + ' (día ' + c.n + ')').join(', '); ul.appendChild(li('Doble chequeo', by + '. Se hace caso al más tardío: día ' + cur.post.n + (cur.post.night ? ' desde la noche.' : '.'))); }
  if (cur.firstSpot) ul.appendChild(li('Aviso', 'Manchado fuera de la regla el día ' + cur.firstSpot + '. Se trata como posible fertilidad: espera y observa, y coméntalo con tu monitora.'));
  if (n > 35 && !cur.post) ul.appendChild(li('Aviso', 'Ciclo de más de 35 días sin confirmar ovulación. En estos ciclos son habituales los parches de moco: tras uno, hacen falta 4 días secos seguidos y se reanuda la cuarta noche.'));
}

/* ---------- gráfica ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
let todayX = null;
function scrollChartToToday() {
  const sc = $('#chartScroll'); if (!sc || todayX == null) return;
  requestAnimationFrame(() => { sc.scrollLeft = Math.max(0, (todayX - 78) - (sc.clientWidth - 78) * 0.7); });
}
function renderChart(an) {
  const svg = $('#chart'); const lsvg = $('#chartLabels'); svg.textContent = ''; lsvg.textContent = ''; todayX = null;
  if (!an.length) { $('#cyTitle').textContent = 'Sin ciclos todavía'; $('#prevCy').disabled = $('#nextCy').disabled = true; [svg, lsvg].forEach(s => { s.setAttribute('width', 0); s.setAttribute('height', 0); }); return; }
  if (state.view == null || state.view >= an.length) state.view = an.length - 1;
  const a = an[state.view]; const S = state.settings;
  $('#prevCy').disabled = state.view <= 0; $('#nextCy').disabled = state.view >= an.length - 1;
  $('#cyTitle').textContent = 'Ciclo ' + (state.view + 1) + ' · ' + fmtShortY.format(new Date(a.cy.startN * 864e5)).replace('.', '') + (a.cy.closed ? ' · ' + a.cy.len + ' días' : '');
  const tN = toN(todayStr());
  const ncols = a.cy.closed ? a.cy.len : Math.max(a.lastN + 4, 30);
  const LW = 78, CW = 26;
  const temps = a.L.map(x => x.t);
  for (let n = 1; n <= a.lastN; n++) { const d = a.rec(n); if (d && d.excl) { const t = effTemp(d, S); if (t != null) temps.push(t); } }
  const tmin = Math.min(36.0, temps.length ? Math.floor((Math.min(...temps) - 0.1) * 10) / 10 : 36), tmax = Math.max(37.0, temps.length ? Math.ceil((Math.max(...temps) + 0.1) * 10) / 10 : 37);
  const steps = Math.round((tmax - tmin) / 0.05); const SH = 9;
  let y = 0;
  const PHH = 16; y += PHH; const yDate = y; y += 20; const yDay = y; y += 20; const yPk = y; y += 18;
  const yT = y + 8; const TH = steps * SH; y = yT + TH + 10;
  const lineRows = [['Sangrado', 'bleed'], ['Sensación', 'sens'], ['Apariencia', 'app'], ['Moco', 'q']];
  if (a.useCx) lineRows.push(['Cuello', 'cx']);
  lineRows.push(['Test LH', 'lh'], ['Relación', 'rel']);
  const RH = 22; const yRows = y; y += lineRows.length * RH + 4;
  const W = LW + ncols * CW + 8, H = y;
  svg.setAttribute('width', W - LW); svg.setAttribute('height', H); svg.setAttribute('viewBox', LW + ' 0 ' + (W - LW) + ' ' + H);
  lsvg.setAttribute('width', LW); lsvg.setAttribute('height', H); lsvg.setAttribute('viewBox', '0 0 ' + LW + ' ' + H);
  const yOf = t => yT + TH - ((t - tmin) / 0.05) * SH;
  const X = n => LW + (n - 1) * CW;
  for (let n = 1; n <= ncols; n++) {
    const dN = a.cy.startN + n - 1; if (n > a.lastN && dN > tN) continue;
    const st = a.status(n); const c = PH[st].c;
    svg.appendChild(el('rect', { x: X(n), y: 0, width: CW, height: PHH, style: 'fill:' + c }));
    if (st === 'post-night') svg.appendChild(el('rect', { x: X(n) + CW / 2, y: 0, width: CW / 2, height: PHH, style: 'fill:var(--post)' }));
    if (st !== 'nodata' && st !== 'pre-pending') svg.appendChild(el('rect', { x: X(n), y: yT, width: CW, height: TH, style: 'fill:color-mix(in srgb,' + c + ' 9%,transparent)' }));
  }
  for (let i = 0; i <= steps; i++) {
    const t = tmin + i * 0.05; const yy = yOf(t); const major = Math.abs(Math.round(t * 10) - t * 10) < 1e-6;
    svg.appendChild(el('line', { x1: LW, x2: X(ncols) + CW, y1: yy, y2: yy, style: 'stroke:' + (major ? 'var(--grid2)' : 'var(--grid)') + ';stroke-width:1' }));
    if (major) lsvg.appendChild(el('text', { x: LW - 8, y: yy + 3.5, 'text-anchor': 'end', class: 'tlbl' }, t.toFixed(1).replace('.', ',')));
  }
  for (let n = 1; n <= ncols + 1; n++) svg.appendChild(el('line', { x1: X(n), x2: X(n), y1: PHH, y2: H - 4, style: 'stroke:var(--grid);stroke-width:1' }));
  [['Fecha', yDate], ['Día', yDay], ['Pico', yPk]].forEach(([t, yy]) => lsvg.appendChild(el('text', { x: 8, y: yy + 14, class: 'lbl' }, t)));
  lsvg.appendChild(el('text', { x: 8, y: yT + 12, class: 'lbl' }, 'Temp.'));
  lsvg.appendChild(el('text', { x: 8, y: yT + 26, class: 'lbl' }, '°C'));
  lineRows.forEach(([t], i) => { const yy = yRows + i * RH; lsvg.appendChild(el('text', { x: 8, y: yy + 15, class: 'lbl' }, t)); [lsvg, svg].forEach(s => s.appendChild(el('line', { x1: 0, x2: W, y1: yy, y2: yy, style: 'stroke:var(--grid);stroke-width:1' }))); });
  lsvg.appendChild(el('line', { x1: LW - .5, x2: LW - .5, y1: 0, y2: H, style: 'stroke:var(--line);stroke-width:1' }));
  svg.appendChild(el('line', { x1: 0, x2: W, y1: yT - 8, y2: yT - 8, style: 'stroke:var(--line);stroke-width:1' }));
  for (let n = 1; n <= ncols; n++) {
    const dN = a.cy.startN + n - 1; const d = a.rec(n); const cx = X(n) + CW / 2;
    const isToday = dN === tN; if (isToday) todayX = X(n);
    const dt = new Date(dN * 864e5);
    svg.appendChild(el('text', { x: cx, y: yDate + 14, 'text-anchor': 'middle', class: 'small', style: isToday ? 'fill:var(--accent);font-weight:600' : '' }, String(dt.getUTCDate())));
    svg.appendChild(el('text', { x: cx, y: yDay + 14, 'text-anchor': 'middle', class: 'small', style: 'fill:var(--muted)' }, String(n)));
    if (a.peak) {
      if (n === a.peak) { svg.appendChild(el('rect', { x: X(n) + 3, y: yPk + 1, width: CW - 6, height: 15, rx: 3, style: 'fill:var(--fertile)' })); svg.appendChild(el('text', { x: cx, y: yPk + 12.5, 'text-anchor': 'middle', class: 'small', style: 'fill:var(--surface);font-weight:600' }, 'P')); }
      else if (n > a.peak && n <= a.peak + a.postPeakSeen && n <= a.peak + 3) svg.appendChild(el('text', { x: cx, y: yPk + 12.5, 'text-anchor': 'middle', class: 'small', style: 'fill:var(--fertile);font-weight:600' }, String(n - a.peak)));
    }
    if (d) {
      lineRows.forEach(([, k], i) => {
        const yy = yRows + i * RH + 15; let txt = '', sty = '';
        if (k === 'bleed' && d.bleed) { if (d.bleed === 'regla') svg.appendChild(el('rect', { x: X(n) + 4, y: yRows + i * RH + 5, width: CW - 8, height: RH - 10, rx: 2, style: 'fill:var(--menses)' })); else svg.appendChild(el('circle', { cx, cy: yRows + i * RH + RH / 2, r: 3.5, style: 'fill:var(--menses)' })); }
        if (k === 'sens' && d.sens) { txt = SENS_AB[d.sens]; if (SENS_Q[d.sens] === 4) sty = 'fill:var(--fertile);font-weight:600'; }
        if (k === 'app' && d.app && d.app.length) { const fer = d.app.find(x => APP_MP.has(x)); txt = fer || d.app[0]; if (fer) sty = 'fill:var(--fertile);font-weight:600'; }
        if (k === 'q') { const q = quality(d); if (q != null) { txt = QLABEL[q]; if (q >= 3) sty = 'fill:var(--fertile);font-weight:600'; } }
        if (k === 'cx' && d.cervix) { txt = d.cervix === 'fer' ? 'F' : d.cervix === 'cambio' ? 'c' : '·'; if (d.cervix !== 'inf') sty = 'fill:var(--fertile);font-weight:600'; }
        if (k === 'lh' && d.lh) { txt = d.lh === 'pos' ? '+' : '−'; if (d.lh === 'pos') sty = 'fill:var(--accent);font-weight:600'; }
        if (k === 'rel' && d.rel) svg.appendChild(el('circle', { cx, cy: yRows + i * RH + RH / 2, r: 4, style: 'fill:var(--ink)' }));
        if (txt) svg.appendChild(el('text', { x: cx, y: yy, 'text-anchor': 'middle', class: 'small', style: sty }, txt));
      });
    }
    if (isToday) svg.appendChild(el('rect', { x: X(n) + .5, y: PHH + .5, width: CW - 1, height: H - PHH - 5, style: 'fill:none;stroke:var(--accent);stroke-width:1.5', rx: 2 }));
  }
  const t = a.temp;
  if (t.status === 'ok' || t.status === 'pending') {
    const yb = yOf(t.base);
    svg.appendChild(el('line', { x1: X(t.startN), x2: X(Math.min(ncols, (t.confirmN || t.firstHighN + 2) + 2)) + CW, y1: yb, y2: yb, style: 'stroke:var(--accent);stroke-width:1.5;stroke-dasharray:5 3' }));
    svg.appendChild(el('text', { x: X(t.startN) + 2, y: yb - 4, class: 'small', style: 'fill:var(--accent)' }, 'línea base ' + tFmt(t.base)));
    t.six.forEach((n, i) => { const tt = a.L.find(x => x.n === n); if (tt) svg.appendChild(el('text', { x: X(n) + CW / 2, y: yOf(tt.t) + 15, 'text-anchor': 'middle', class: 'small', style: 'fill:var(--muted)' }, String(6 - i))); });
    (t.seq || []).forEach((p, i) => { const isLow = !(p.t > t.base + eps); svg.appendChild(el('text', { x: X(p.n) + CW / 2, y: yOf(p.t) - 8, 'text-anchor': 'middle', class: 'small', style: 'fill:var(--accent);font-weight:600' }, isLow ? '(' + (i + 1) + ')' : String(i + 1))); });
    const f = a.L.find(x => x.n === t.firstHighN); if (f) svg.appendChild(el('circle', { cx: X(f.n) + CW / 2, cy: yOf(f.t), r: 7, style: 'fill:none;stroke:var(--accent);stroke-width:1.5' }));
  }
  let pts = [];
  const flush = () => { if (pts.length > 1) svg.appendChild(el('polyline', { points: pts.join(' '), style: 'fill:none;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round' })); pts = []; };
  for (let n = 1; n <= a.lastN; n++) {
    const d = a.rec(n); const tt = effTemp(d, S); if (tt == null) continue;
    const cx = X(n) + CW / 2, cy = yOf(tt);
    if (d.excl) { flush(); svg.appendChild(el('circle', { cx, cy, r: 3.5, style: 'fill:var(--surface);stroke:var(--muted);stroke-width:1.5' })); continue; }
    pts.push(cx + ',' + cy);
  }
  flush();
  for (let n = 1; n <= a.lastN; n++) { const d = a.rec(n); const tt = effTemp(d, S); if (tt == null || d.excl) continue; svg.appendChild(el('circle', { cx: X(n) + CW / 2, cy: yOf(tt), r: 3.2, style: 'fill:var(--ink)' })); }
  for (let n = 1; n <= ncols; n++) {
    const r = el('rect', { x: X(n), y: 0, width: CW, height: H, class: 'colhit' });
    const date = fromN(a.cy.startN + n - 1);
    r.appendChild(el('title', {}, 'Día ' + n + ' · ' + dLong(a.cy.startN + n - 1)));
    r.addEventListener('click', () => { loadForm(date); goTab('hoy'); requestAnimationFrame(() => $('#entry').scrollIntoView({ block: 'start' })); });
    svg.appendChild(r);
  }
  if (state.tab === 'grafica') scrollChartToToday();
}
$('#prevCy').addEventListener('click', () => { if (state.view > 0) { state.view--; render(); } });
$('#nextCy').addEventListener('click', () => { state.view++; render(); });

/* ---------- historial ---------- */
function renderHistory(an) {
  const tb = $('#histBody'); tb.textContent = '';
  if (!an.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 7; td.textContent = 'Cuando marques el primer día de una regla aparecerá aquí tu primer ciclo.'; td.style.color = 'var(--muted)'; td.style.whiteSpace = 'normal'; tr.appendChild(td); tb.appendChild(tr); return; }
  an.slice().reverse().forEach((a, ri) => {
    const idx = an.length - 1 - ri;
    const tr = document.createElement('tr'); if (idx === state.view) tr.className = 'sel';
    const cells = [String(idx + 1), fmtShortY.format(new Date(a.cy.startN * 864e5)).replace('.', ''), a.cy.closed ? a.cy.len + ' días' : 'en curso (' + a.lastN + ')',
      a.temp.status === 'ok' ? 'día ' + a.temp.firstHighN : '—', a.peak ? 'día ' + a.peak : '—', a.post ? 'día ' + a.post.n + (a.post.night ? ' (noche)' : '') : '—'];
    let lut = '—', flag = false;
    if (a.cy.closed && a.temp.status === 'ok') { const l = a.cy.len - a.temp.firstHighN + 1; lut = l + ' días'; flag = l < 11 || l > 16; }
    cells.push(lut);
    cells.forEach((c, i) => {
      const td = document.createElement('td'); td.textContent = c; if (i >= 2) td.className = 'num';
      if (i === 6 && flag) { td.classList.add('flag'); td.title = 'Fuera del rango habitual de 11 a 16 días'; }
      if (i === 2 && a.cy.closed && (a.cy.len < 23 || a.cy.len > 35)) { td.classList.add('flag'); td.title = a.cy.len < 23 ? 'Ciclo corto' : 'Ciclo largo'; }
      tr.appendChild(td);
    });
    tr.addEventListener('click', () => { state.view = idx; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    tb.appendChild(tr);
  });
}

/* ---------- ajustes y recordatorios ---------- */
const parseList = (s, lo, hi) => s.split(/[\s,;]+/).map(x => parseInt(x, 10)).filter(x => x >= lo && x <= hi);
function renderSettings() {
  const S = state.settings;
  $('#sTime').value = S.usualTime || ''; $('#sRoute').value = S.route || 'oral'; $('#sCx').checked = !!S.useCervix;
  $('#sLens').value = (S.prevLengths || []).join(', '); $('#sHighs').value = (S.prevHighs || []).join(', '); $('#sOvu').checked = !!S.lastOvulatory;
  $('#rMorning').checked = !!S.remMorning; $('#rEvening').checked = !!S.remEvening; $('#rEveningTime').value = S.eveningTime || '22:00';
}
async function scheduleReminders(S) {
  try {
    const pending = await LocalNotifications.getPending();
    const ids = pending.notifications.filter(n => n.id === 1 || n.id === 2).map(n => ({ id: n.id }));
    if (ids.length) await LocalNotifications.cancel({ notifications: ids });
    if (!S.remMorning && !S.remEvening) { $('#rNote').textContent = ''; return true; }
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') { $('#rNote').textContent = 'Los avisos están desactivados. Actívalos en Ajustes del iPhone > Notificaciones > Sintotérmico.'; return false; }
    const list = [];
    const hm = t => { const [h, m] = (t || '07:30').split(':').map(Number); return { hour: h, minute: m }; };
    if (S.remMorning) list.push({ id: 1, title: 'Temperatura basal', body: 'Tómate la temperatura antes de levantarte y anótala.', schedule: { on: hm(S.usualTime), allowWhileIdle: true } });
    if (S.remEvening) list.push({ id: 2, title: 'Registro del día', body: 'Anota la sensación y la apariencia del moco de hoy.', schedule: { on: hm(S.eveningTime), allowWhileIdle: true } });
    await LocalNotifications.schedule({ notifications: list });
    $('#rNote').textContent = 'Avisos programados cada día.';
    return true;
  } catch (e) {
    $('#rNote').textContent = native ? 'No se pudieron programar los avisos.' : 'Los avisos solo funcionan en la app del iPhone.';
    return false;
  }
}
$('#saveSettings').addEventListener('click', async () => {
  const ns = {
    ...state.settings, usualTime: $('#sTime').value || '07:30', route: $('#sRoute').value, useCervix: $('#sCx').checked,
    prevLengths: parseList($('#sLens').value, 10, 90).slice(-12), prevHighs: parseList($('#sHighs').value, 5, 60).slice(-12), lastOvulatory: $('#sOvu').checked,
    remMorning: $('#rMorning').checked, remEvening: $('#rEvening').checked, eveningTime: $('#rEveningTime').value || '22:00'
  };
  if (state.demo) await leaveDemo();
  real.settings = ns; state.settings = ns; render(); loadForm(state.sel);
  try { await persist(); toast('Ajustes guardados'); } catch (e) { toast('No se pudieron guardar los ajustes.'); }
  await scheduleReminders(ns);
});

/* ---------- copia de seguridad ---------- */
function exportJSON() { return JSON.stringify({ app: 'grafica-sintotermica', version: 1, exported: new Date().toISOString(), settings: real.settings, days: Object.values(real.days).sort((a, b) => a.date < b.date ? -1 : 1) }, null, 1); }
$('#exportBtn').addEventListener('click', async () => {
  const data = exportJSON(); const filename = 'grafica-sintotermica-' + todayStr() + '.json';
  try {
    if (native) {
      const r = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: 'Copia de la gráfica sintotérmica', files: [r.uri] });
    } else {
      const file = new File([data], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Copia de la gráfica sintotérmica' }); return; }
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  } catch (e) { if (!(e && (e.name === 'AbortError' || /cancel/i.test(String(e.message))))) toast('No se pudo exportar la copia.'); }
});
function cleanDay(d) {
  return { date: d.date, start: !!d.start, bleed: ['regla', 'manchado'].includes(d.bleed) ? d.bleed : '', temp: d.temp == null || isNaN(+d.temp) ? null : +d.temp, time: typeof d.time === 'string' ? d.time.slice(0, 5) : '', excl: !!d.excl,
    sens: d.sens in SENS_Q ? d.sens : '', app: Array.isArray(d.app) ? d.app.filter(a => APP_MP.has(a) || APP_M.has(a)) : [], cervix: ['inf', 'cambio', 'fer'].includes(d.cervix) ? d.cervix : '',
    lh: ['neg', 'pos'].includes(d.lh) ? d.lh : '', rel: !!d.rel, note: typeof d.note === 'string' ? d.note.slice(0, 300) : '' };
}
async function importText(txt) {
  let o; try { o = JSON.parse(txt); } catch (e) { toast('El archivo no es una copia válida.'); return; }
  const list = Array.isArray(o.days) ? o.days : (o.days && typeof o.days === 'object' ? Object.values(o.days) : []);
  const clean = list.filter(d => d && typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).map(cleanDay);
  if (!clean.length && !o.settings) { toast('La copia no tiene días.'); return; }
  if (state.demo) await leaveDemo();
  if (o.settings) {
    const s = o.settings;
    real.settings = { ...DEFAULTS, ...real.settings, usualTime: typeof s.usualTime === 'string' ? s.usualTime : '07:30', route: ['oral', 'vaginal', 'rectal'].includes(s.route) ? s.route : 'oral', useCervix: !!s.useCervix,
      prevLengths: Array.isArray(s.prevLengths) ? s.prevLengths.map(Number).filter(x => x > 0).slice(-12) : [], prevHighs: Array.isArray(s.prevHighs) ? s.prevHighs.map(Number).filter(x => x > 0).slice(-12) : [],
      lastOvulatory: !!s.lastOvulatory, mode: s.mode === 'buscar' ? 'buscar' : 'posponer' };
  }
  clean.forEach(d => { real.days[d.date] = d; });
  state.settings = real.settings; state.days = real.days; state.view = null; render(); loadForm(state.sel);
  try { await persist(); toast(clean.length + ' días importados'); } catch (e) { toast('No se pudo guardar la importación.'); }
}
$('#importFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const r = new FileReader(); r.onload = () => { importText(String(r.result)); e.target.value = ''; }; r.onerror = () => toast('No se pudo leer el archivo.'); r.readAsText(f);
});
$('#wipeBtn').addEventListener('click', () => { $('#wipeConfirm').hidden = false; });
$('#wipeNo').addEventListener('click', () => { $('#wipeConfirm').hidden = true; });
$('#wipeYes').addEventListener('click', async () => {
  $('#wipeConfirm').hidden = true;
  real = { settings: { ...DEFAULTS }, days: {} }; state.settings = real.settings; state.days = real.days; state.view = null; state.demo = false;
  render(); loadForm(todayStr());
  try { await persist(); await scheduleReminders(real.settings); toast('Datos borrados'); } catch (e) { toast('No se pudo borrar todo. Vuelve a intentarlo.'); }
});

/* ---------- render ---------- */
function render() {
  $('#demoBanner').hidden = !state.demo;
  setMode(state.settings.mode || 'posponer');
  const an = state.loaded ? analyzeAll(state.settings, state.days) : [];
  renderToday(an); renderChart(an); renderHistory(an); renderSettings();
  $('#cxField').hidden = !state.settings.useCervix;
  $('#delBtn').hidden = state.demo || !real.days[state.sel];
}

// Al volver a la app otro día, actualiza "hoy"
let lastDay = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayStr() !== lastDay) { lastDay = todayStr(); render(); loadForm(lastDay); }
});

/* ---------- app web: sin conexión e instalación ---------- */
if (!native) {
  $('#remCard').hidden = true;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  $('#installCard').hidden = standalone;
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

(async function start() {
  $('#fDate').value = state.sel;
  render();
  await loadAll();
  render(); loadForm(state.sel);
})();
