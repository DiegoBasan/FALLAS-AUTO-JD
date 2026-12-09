/* MRB · un solo tablero: 1) agregar scrap (se despliega paso a paso), 2) gráficas históricas, 3) pivote, 4) registros, 5) cómo funciona.
   Datos en /api/mrb/* (netlify/lib/mrb.mts). Escaneo con escanerEnLinea (cámara en una ventanita; QR, DataMatrix y barras). */
import {track, yo} from '/shared/cuenta.js';
import {escanerEnLinea} from '/shared/escaner.js';
import {comprimirImagen} from '/shared/comprimir.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const toast = t => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
const fotoUrl = id => `/api/foto/${encodeURIComponent(id)}`;
const money = n => '$' + (+n || 0).toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
async function api(path, opt = {}){
  const r = await fetch('/api/mrb/' + path, {credentials:'same-origin', ...opt, headers:{'content-type':'application/json'}});
  if(r.status === 401){ location.href = '/login/?next=/mrb/'; throw new Error('Sesión vencida'); }
  const j = await r.json().catch(() => ({})); if(!r.ok) throw new Error(j.error || 'Error'); return j;
}
const SCAN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>';
const TURNO_TXT = {'420':'L–J día','421':'L–J noche','422':'V–D día y noche'};
const COL_TURNO = {'420':'var(--t420)','421':'var(--t421)','422':'var(--t422)'};

let REG = [], CAT = null, PER = 30, ACTIVO = null;
document.querySelectorAll('button.sc').forEach(b => { b.innerHTML = SCAN_SVG; });

/* ---------- 1 · formulario ---------- */
let F = nuevoF();
function nuevoF(){ return {linea:'', modelo:'', falla:'', enfoque:'', foco:'', target:'', slots:{'Lente':'', 'Lens adapter':'', 'Sensor':''}, extra:[], fotoData:''}; }
const chipHTML = (lista, sel, data) => lista.map(x => `<button type="button" class="${sel === x ? 'on' : ''}" data-${data}="${esc(x)}">${esc(x)}</button>`).join('');

/* completo(): true si el registro ya tiene todo lo necesario para escanear y guardar */
function completo(){
  if(!F.linea || !F.falla || F.falla === 'Midpointing') return false;
  if(F.linea === 'Scorpion' && !F.modelo) return false;
  if(F.falla === 'SFR'){
    if(F.linea === 'Scorpion'){ if(!F.enfoque) return false; if(F.enfoque !== 'NF' && !F.target) return false; }
    if(F.linea === 'Moose'){ if(!F.foco || !F.target) return false; }
  }
  return true;
}
/* etiqueta igual que el servidor: "Scorpion - 95 - SFR - NF - Mid Value", "Scorpion - 95 - SFR - FF - TR", "Moose - RGB - BF - BR" */
function etiquetaF(){
  if(!F.linea) return '';
  const p = [F.linea]; if(F.linea === 'Scorpion' && F.modelo) p.push(F.modelo);
  if(F.falla === 'SFR' && F.linea === 'Scorpion' && F.enfoque){ p.push('SFR', F.enfoque, F.enfoque === 'NF' ? 'Mid Value' : (F.target || '…')); return p.join(' - '); }
  if(F.falla === 'SFR' && F.linea === 'Moose' && F.foco){ return ['Moose', F.foco, 'BF', F.target || '…'].join(' - '); }
  if(F.falla) p.push(F.falla);
  return p.join(' - ');
}
function pintarForm(){
  const ok = completo();
  $('cLinea').innerHTML = chipHTML(CAT.lineas, F.linea, 'linea');
  $('sModelo').classList.toggle('hide', F.linea !== 'Scorpion');
  if(F.linea === 'Scorpion') $('cModelo').innerHTML = chipHTML(CAT.submodelos.Scorpion, F.modelo, 'modelo');
  $('sFalla').classList.toggle('hide', !F.linea || (F.linea === 'Scorpion' && !F.modelo));
  $('cFalla').innerHTML = chipHTML(CAT.fallas, F.falla, 'falla');
  const mid = F.falla === 'Midpointing';
  $('avMid').classList.toggle('hide', !mid);
  const sfr = F.falla === 'SFR' && !mid;
  $('sEnfoque').classList.toggle('hide', !(sfr && F.linea === 'Scorpion'));
  $('cEnfoque').innerHTML = chipHTML(['NF', 'FF', 'IF'], F.enfoque, 'enfoque');
  $('sFoco').classList.toggle('hide', !(sfr && F.linea === 'Moose'));
  $('cFoco').innerHTML = chipHTML(['RGB', 'NRG'], F.foco, 'foco');
  $('sBF').classList.toggle('hide', !(sfr && F.linea === 'Moose' && F.foco));
  const targetVisible = (sfr && F.linea === 'Scorpion' && F.enfoque && F.enfoque !== 'NF') || (sfr && F.linea === 'Moose' && F.foco);
  $('sTarget').classList.toggle('hide', !targetVisible);
  $('cTarget').innerHTML = chipHTML(CAT.targets, F.target, 'target');
  $('sMid').classList.toggle('hide', !(sfr && F.linea === 'Scorpion' && F.enfoque === 'NF'));
  const mostrarPiezas = !!F.falla && !mid && (ok || (sfr && F.linea === 'Scorpion' && F.enfoque === 'NF'));
  const listo = !!ok;
  $('etqBox').classList.toggle('hide', !F.linea);
  $('etqTxt').textContent = etiquetaF();
  $('sPiezas').classList.toggle('hide', !listo);
  $('sFoto').classList.toggle('hide', !listo);
  $('fOk').classList.toggle('hide', !listo);
  $('fErr').classList.add('hide');
  void mostrarPiezas;
}
function pintarPiezas(){
  document.querySelectorAll('.pz[data-slot]').forEach(pz => {
    const k = pz.dataset.slot, inp = pz.querySelector('input'), okEl = pz.querySelector('.ok');
    if(document.activeElement !== inp) inp.value = F.slots[k] || '';
    okEl.hidden = !F.slots[k]; okEl.textContent = F.slots[k] ? '✓ leída' : '';
  });
  $('xLista').innerHTML = F.extra.map((p, i) => `<div class="reg" style="grid-template-columns:1fr auto;padding:8px 12px;margin-bottom:6px"><span><b>${esc(p.tipo)}</b> · <span style="font-family:ui-monospace,Menlo,monospace">${esc(p.serie)}</span></span><button class="del" type="button" data-qx="${i}">Quitar</button></div>`).join('');
  $('fFoto').innerHTML = F.fotoData ? `<div class="foto"><img src="${F.fotoData}" alt="Papeleta"><button type="button" id="fQuitar">Quitar</button></div>` : '';
}
function piezasF(){
  const out = [];
  for(const k of ['Lente', 'Lens adapter', 'Sensor']) if(F.slots[k]) out.push({tipo: k, serie: F.slots[k]});
  return out.concat(F.extra);
}
function yaEsta(serie){ return piezasF().some(p => p.serie === serie); }
/* un solo escáner abierto a la vez; se cierra al leer un código */
function abrirEscaner(pz, k){
  if(ACTIVO){ ACTIVO.parar(); ACTIVO = null; }
  const host = pz.querySelector('.row').parentElement;
  ACTIVO = escanerEnLinea(host, codigo => {
    if(yaEsta(codigo)) return toast('Esa pieza ya está en la lista');
    F.slots[k] = codigo; ACTIVO && ACTIVO.parar(); ACTIVO = null; pintarPiezas(); toast(`${k}: ${codigo}`);
  }, {texto: `Apunta al código de ${k.toLowerCase()}`});
}
async function enviar(){
  const e = $('fErr'); e.classList.add('hide');
  const piezas = piezasF();
  const fallos = [];
  if(!completo()) fallos.push('Completa la línea, la falla y el enfoque o target.');
  if(!piezas.length) fallos.push('Escanea al menos una pieza.');
  if(!F.fotoData) fallos.push('Falta la foto de la papeleta llena.');
  if(fallos.length){ e.textContent = fallos.join(' '); e.classList.remove('hide'); return; }
  const b = $('fOk'); b.disabled = true;
  try{
    b.textContent = 'Subiendo foto…';
    const up = await fetch('/api/foto', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({foto: F.fotoData})});
    const uj = await up.json(); if(!up.ok) throw new Error(uj.error || 'No se subió la foto');
    b.textContent = 'Guardando…';
    const {registro} = await api('registro', {method:'POST', body: JSON.stringify({linea:F.linea, modelo:F.modelo, falla:F.falla, enfoque:F.enfoque, foco:F.foco, target:F.target, piezas, papeleta: uj.id})});
    REG.unshift(registro);
    F = nuevoF(); pintarForm(); pintarPiezas();
    toast(`Registrado: ${registro.etiqueta} · ${piezas.length} pieza${piezas.length === 1 ? '' : 's'}`);
    track('mrb', {ruta:'mrb/registro', n: piezas.length});
    pintarTodo();
    document.querySelector('#formCard').scrollIntoView({behavior:'smooth', block:'start'});
  }catch(err){ e.textContent = err.message; e.classList.remove('hide'); }
  finally{ b.disabled = false; b.textContent = 'Registrar scrap'; }
}

/* ---------- 2 · gráficas ---------- */
const enRango = (r, dias) => !dias || (Date.now() - r.t) <= dias * 864e5;
function periodo(){ return REG.filter(r => enRango(r, PER)); }
function semanaISO(dia){
  const d = new Date(dia + 'T12:00:00Z'); const dn = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dn + 3);
  const f = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return {n: 1 + Math.round(((d - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7), y: d.getUTCFullYear()};
}
const SEM = dia => { const s = semanaISO(dia); return `WK${String(s.n).padStart(2, '0')}`; };
function barras(datos, {max = 9, color} = {}){
  if(!datos.length) return '<div class="hint">Sin datos en este periodo.</div>';
  let d = datos;
  if(d.length > max){ const resto = d.slice(max - 1).reduce((a, x) => a + x[1], 0); d = [...d.slice(0, max - 1), ['Otros', resto]]; }
  const tope = Math.max(...d.map(x => x[1]));
  return `<div class="hb">${d.map(([k, n]) => `<div class="r"><span title="${esc(k)}">${esc(k)}</span><div class="tr"><i style="width:${Math.max(2, n / tope * 100)}%;${color ? `--c:${color(k)}` : ''}"></i></div><b>${n}</b></div>`).join('')}</div>`;
}
function cuenta(lst, fn){ const c = {}; lst.forEach(r => [].concat(fn(r)).forEach(([k, n]) => { if(k) c[k] = (c[k] || 0) + n; })); return Object.entries(c).sort((a, b) => b[1] - a[1]); }
/* barras apiladas por día y turno (un solo eje) */
function tendenciaDias(lst){
  const hoy = new Date(Date.now() - 6 * 3600e3); hoy.setUTCHours(0, 0, 0, 0);
  const n = PER ? Math.min(PER, 90) : 60, dias = [...Array(n)].map((_, i) => new Date(hoy.getTime() - (n - 1 - i) * 864e5).toISOString().slice(0, 10));
  const T = ['420', '421', '422'], val = {}; dias.forEach(d => val[d] = Object.fromEntries(T.map(t => [t, 0])));
  lst.forEach(r => { if(val[r.dia]) val[r.dia][r.turno] = (val[r.dia][r.turno] || 0) + r.piezas.length; });
  const tot = d => T.reduce((a, t) => a + val[d][t], 0), max = Math.max(1, ...dias.map(tot));
  const paso = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10, tope = Math.ceil(max / paso) * paso;
  const W = Math.max(320, Math.min(760, ($('graficas').clientWidth || 760) - 34)), H = W < 500 ? 190 : 220, L = 28, B = 22, Tp = 8, cw = (W - L) / n, bw = Math.max(2, Math.min(26, cw - 3));
  const y = v => H - B - (v / tope) * (H - B - Tp);
  let s = `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Piezas por día y turno">`;
  for(let v = 0; v <= tope; v += paso) s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const cada = Math.ceil(n / (W < 500 ? 5 : 8));
  dias.forEach((d, i) => {
    const x = L + i * cw + (cw - bw) / 2; let acc = 0; const segs = T.filter(t => val[d][t]);
    segs.forEach((t, k) => { const v = val[d][t], y1 = y(acc + v), y0 = y(acc), h = Math.max(0, y0 - y1 - (k < segs.length - 1 ? 2 : 0));
      s += `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" rx="2" fill="${COL_TURNO[t]}"/>`; acc += v; });
    if((i % cada === 0 && n - 1 - i >= cada * .6) || i === n - 1) s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${+d.slice(8)}/${+d.slice(5, 7)}</text>`;
    s += `<rect class="hit" x="${L + i * cw}" y="${Tp}" width="${cw}" height="${H - B - Tp}" data-dia="${d}"/>`;
  });
  s += `<line x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="var(--ink3)" stroke-width="1"/></svg>`;
  window.__val = val;
  return s;
}
/* semanas: piezas de Scorpion SFR, Moose SFR y otras, apiladas; y dinero de Scorpion SFR por semana */
function semanal(lst){
  const grupos = {};
  lst.forEach(r => {
    const w = SEM(r.dia); grupos[w] ||= {sc: 0, mo: 0, ot: 0, dinero: 0};
    const n = r.piezas.length;
    if(r.linea === 'Scorpion' && r.falla === 'SFR'){ grupos[w].sc += n; grupos[w].dinero += +r.dinero || 0; }
    else if(r.linea === 'Moose' && r.falla === 'SFR') grupos[w].mo += n;
    else grupos[w].ot += n;
  });
  const keys = Object.keys(grupos).sort();
  if(!keys.length) return {barras: '<div class="hint">Sin datos en este periodo.</div>', dinero: '<div class="hint">Sin datos.</div>'};
  const tope = Math.max(...keys.map(k => grupos[k].sc + grupos[k].mo + grupos[k].ot), 1);
  const H = 240, B = 28, sc = v => v / tope * (H - B - 10);
  const W = Math.max(keys.length * 70, 320);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="trend" role="img" aria-label="Piezas por semana">`;
  keys.forEach((k, i) => {
    const g = grupos[k], x = 20 + i * ((W - 30) / keys.length), bw = Math.min(46, (W - 30) / keys.length - 14);
    let y = H - B;
    [['sc', '#ED6D4A'], ['mo', '#2F5D8C'], ['ot', '#C9CDD3']].forEach(([c, col]) => { const h = sc(g[c]); if(h > 0){ y -= h; s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${col}"><title>${c === 'sc' ? 'Scorpion SFR' : c === 'mo' ? 'Moose SFR' : 'Otras'}: ${g[c]}</title></rect>`; } });
    s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${k}</text><text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" style="fill:var(--ink)">${g.sc + g.mo + g.ot}</text>`;
  });
  s += `</svg>`;
  const dm = Math.max(...keys.map(k => grupos[k].dinero), 1);
  const dinero = `<div class="dinero">${keys.map(k => `<div class="r"><b>${k}</b><div class="tr"><i style="width:${Math.max(grupos[k].dinero ? 2 : 0, grupos[k].dinero / dm * 100)}%"></i></div><b>${money(grupos[k].dinero)}</b></div>`).join('')}</div>`;
  s = s.replace('<svg viewBox', '<svg style="max-width:560px;max-height:260px;margin:0 auto;display:block" viewBox');
  return {barras: s + `<div class="leg" style="margin-top:6px"><span><i style="background:#ED6D4A"></i>Scorpion SFR</span><span><i style="background:#2F5D8C"></i>Moose SFR</span><span><i style="background:#C9CDD3"></i>Otras fallas</span></div>`, dinero};
}
function pintarGraficas(){
  const lst = periodo();
  const piezas = lst.reduce((a, r) => a + r.piezas.length, 0);
  const sfr = lst.filter(r => r.falla === 'SFR').reduce((a, r) => a + r.piezas.length, 0);
  const sc = lst.filter(r => r.linea === 'Scorpion').reduce((a, r) => a + r.piezas.length, 0);
  const dinero = lst.reduce((a, r) => a + (+r.dinero || 0), 0);
  const dScSfr = lst.filter(r => r.linea === 'Scorpion' && r.falla === 'SFR').reduce((a, r) => a + (+r.dinero || 0), 0);
  $('perTxt').textContent = PER ? `últimos ${PER} días` : 'todo el histórico';
  $('per').innerHTML = [[7, '7 días'], [30, '30 días'], [90, '90 días'], [180, '6 meses'], [0, 'Todo']].map(([d, t]) => `<button type="button" data-per="${d}" class="${PER === d ? 'on' : ''}">${t}</button>`).join('');
  if(!lst.length){ $('graficas').innerHTML = '<div class="card"><div class="hint">Todavía no hay scrap registrado en este periodo. Cuando registres, aquí aparecen las gráficas.</div></div>'; $('pivote').innerHTML = ''; return; }
  const sem = semanal(lst);
  $('graficas').innerHTML = `<div class="kpis">
      <div class="kpi"><span>Piezas tiradas</span><b>${piezas}</b><small>${lst.length} registros</small></div>
      <div class="kpi ${sfr / piezas > .5 ? 'mal' : ''}"><span>Por SFR</span><b>${piezas ? Math.round(sfr / piezas * 100) : 0}%</b><small>${sfr} piezas</small></div>
      <div class="kpi"><span>De Scorpion</span><b>${piezas ? Math.round(sc / piezas * 100) : 0}%</b><small>${sc} piezas</small></div>
      <div class="kpi ${dinero ? 'mal' : ''}"><span>Dinero tirado</span><b>${money(dinero)}</b><small>Scorpion SFR: ${money(dScSfr)}</small></div></div>
    <div class="graf">
      <div class="card ancho"><h3>Piezas por día y turno</h3><div class="sub">Cada barra es un día de turno. La noche cuenta para el día en que empezó.</div>
        <div class="leg"><span><i style="background:var(--t420)"></i>Turno 420 (L–J día)</span><span><i style="background:var(--t421)"></i>Turno 421 (L–J noche)</span><span><i style="background:var(--t422)"></i>Turno 422 (V–D)</span></div>${tendenciaDias(lst)}</div>
      <div class="card ancho"><h3>Piezas por semana</h3><div class="sub">Scorpion SFR, Moose SFR y otras fallas</div>${sem.barras}</div>
      <div class="card"><h3>Dinero en Scorpion SFR por semana</h3><div class="sub">Lente ${money(PRECIO_LENTE())} por pieza</div>${sem.dinero}</div>
      <div class="card"><h3>Piezas por línea</h3><div class="sub">Moose, Scorpion, ELK, Gecko u otro</div>${barras(cuenta(lst, r => [[r.linea, r.piezas.length]]))}</div>
      <div class="card"><h3>Piezas por falla</h3><div class="sub">Qué tipo de falla es</div>${barras(cuenta(lst, r => [[r.falla, r.piezas.length]]))}</div>
      <div class="card"><h3>Scorpion: enfoque y target</h3><div class="sub">Solo SFR de Scorpion</div>${barras(cuenta(lst.filter(r => r.linea === 'Scorpion' && r.falla === 'SFR'), r => [[`${r.enfoque} · ${r.target}`, r.piezas.length]]))}</div>
      <div class="card"><h3>Moose: foco y target</h3><div class="sub">Solo SFR de Moose (siempre BF)</div>${barras(cuenta(lst.filter(r => r.linea === 'Moose' && r.falla === 'SFR'), r => [[`${r.foco} · ${r.target}`, r.piezas.length]]))}</div>
      <div class="card"><h3>¿Quién lo registró?</h3><div class="sub">Piezas por persona</div>${barras(cuenta(lst, r => [[r.nombre, r.piezas.length]]))}</div>
    </div>`;
  pintarPivote(lst);
}
const PRECIO_LENTE = () => (CAT?.precio?.Lente) ?? 8.7;

/* ---------- 3 · pivote ---------- */
const DIMS = {linea:'Línea', modelo:'Modelo', falla:'Falla', enfoque:'Enfoque', target:'Target', turno:'Turno', persona:'Persona', semana:'Semana', tipo:'Tipo de pieza'};
const VALS = {piezas:'Piezas', registros:'Registros', dinero:'Dinero $'};
let PV = {fila:'falla', col:'linea', val:'piezas'};
function valorDe(r, dim, p){
  switch(dim){
    case 'linea': return r.linea; case 'modelo': return r.modelo || '—'; case 'falla': return r.falla;
    case 'enfoque': return r.enfoque || '—'; case 'target': return r.target || '—'; case 'turno': return 'Turno ' + r.turno;
    case 'persona': return r.nombre; case 'semana': return SEM(r.dia); case 'tipo': return p ? p.tipo : '—';
  }
  return '—';
}
function pintarPivote(lst){
  const sel = (k, v) => `<label>${v}<select data-pv="${k}">${Object.entries(k === 'val' ? VALS : DIMS).map(([x, t]) => `<option value="${x}" ${PV[k] === x ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const filas = {}, cols = new Set(), cellP = {}, cellR = {}, cellD = {};
  const tot = {piezas:0, registros:0, dinero:0};
  lst.forEach(r => {
    const pz = r.piezas.length ? r.piezas : [null];
    const rk = new Set();
    pz.forEach(p => {
      const a = valorDe(r, PV.fila, p), b = valorDe(r, PV.col, p);
      const k = a + '\u0001' + b; cols.add(b); filas[a] = (filas[a] || 0) + 1;
      cellP[k] = (cellP[k] || 0) + 1; cellD[k] = (cellD[k] || 0) + (p ? (CAT?.precio?.[p.tipo] || 0) : 0);
      if(!rk.has(a + '\u0001' + b)){ rk.add(a + '\u0001' + b); cellR[k] = (cellR[k] || 0) + 1; }
      tot.piezas++; tot.dinero += p ? (CAT?.precio?.[p.tipo] || 0) : 0;
    });
  });
  tot.registros = lst.length;
  const colsArr = [...cols].sort(), filasArr = Object.keys(filas).sort((a, b) => filas[b] - filas[a]).slice(0, 40);
  const valor = (k) => PV.val === 'dinero' ? cellD[k] || 0 : PV.val === 'registros' ? cellR[k] || 0 : cellP[k] || 0;
  const fmt = v => PV.val === 'dinero' ? money(v) : v;
  const sumaFila = a => colsArr.reduce((s, b) => s + valor(a + '\u0001' + b), 0);
  const sumaCol = b => filasArr.reduce((s, a) => s + valor(a + '\u0001' + b), 0);
  const totalG = PV.val === 'dinero' ? tot.dinero : PV.val === 'registros' ? tot.registros : tot.piezas;
  $('pivote').innerHTML = `<div class="pvt">${sel('fila', 'Filas')}${sel('col', 'Columnas')}${sel('val', 'Valor')}</div>
    <div class="tbl"><table><tr><th>${DIMS[PV.fila]} \\ ${DIMS[PV.col]}</th>${colsArr.map(b => `<th>${esc(b)}</th>`).join('')}<th>Total</th></tr>
    ${filasArr.map(a => `<tr><td>${esc(a)}</td>${colsArr.map(b => `<td class="n">${valor(a + '\u0001' + b) ? fmt(valor(a + '\u0001' + b)) : '·'}</td>`).join('')}<td class="n"><b>${fmt(sumaFila(a))}</b></td></tr>`).join('')}
    <tr class="tot"><td>Total</td>${colsArr.map(b => `<td class="n">${fmt(sumaCol(b))}</td>`).join('')}<td class="n">${fmt(totalG)}</td></tr></table></div>
    <div class="hint">Cambia filas, columnas o valor. Usa el periodo de arriba (Gráficas). Filas limitadas a las 40 más grandes.</div>`;
}

/* ---------- 4 · registros ---------- */
function regHTML(r){
  const borrar = YO && (YO.adm || (YO.num === r.num && Date.now() - r.t < 864e5));
  return `<div class="reg"><img loading="lazy" src="${fotoUrl(r.papeleta)}" alt="Papeleta" data-zoom="${esc(r.papeleta)}">
    <div><div class="h"><span class="tchip" style="--c:${COL_TURNO[r.turno] || 'var(--ink3)'}">Turno ${esc(r.turno)}</span><span>${new Date(r.t).toLocaleString('es-MX', {timeZone:'America/Chihuahua', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}</span><span>${esc(r.nombre)}</span></div>
    <b class="m">${esc(r.etiqueta || r.falla)}</b>
    <div class="h">${r.dinero ? `<span>${money(r.dinero)}</span>` : ''}${borrar ? `<button class="del" data-del="${esc(r.key)}">Borrar</button>` : ''}</div>
    <div class="pzs">${r.piezas.map(p => `<span>${esc(p.tipo)} <em>${esc(p.serie)}</em></span>`).join('')}</div></div></div>`;
}
function pintarRegistros(){
  $('regs').innerHTML = REG.length ? REG.slice(0, 30).map(regHTML).join('') + (REG.length > 30 ? `<div class="hint">Mostrando 30 de ${REG.length}. Usa el pivote para ver todo.</div>` : '') : '<div class="hint">Todavía no hay registros.</div>';
}

/* ---------- 5 · explicación ---------- */
function pintarExplica(){
  $('explica').innerHTML = `
    <div class="card"><h3>1 · Agregar scrap</h3><p>Lo primero que haces. Eliges en orden la <b>línea</b>, luego (si es Scorpion) el <b>modelo</b>, la <b>falla</b> y, si es SFR, el <b>enfoque</b> o <b>foco</b> y el <b>target</b>. Cada paso aparece cuando lo necesitas. Arriba ves cómo va quedando el registro, por ejemplo <i>Scorpion - 95 - SFR - FF - TR</i>.</p>
      <ul><li><b>Scorpion:</b> NF solo deja <i>Mid Value</i>. FF e IF piden target (TL, TR, BL, BR, CE).</li><li><b>Moose:</b> RGB o NRG, luego siempre BF, y después el target.</li><li><b>Midpointing</b> no se registra: es mal centrado, no Active Alignment.</li></ul></div>
    <div class="card"><h3>2 · Piezas escaneadas</h3><p>Escaneas el lente, el lens adapter y el sensor (PCBA). No hace falta que sean las tres: con una basta, y puedes agregar otra pieza (housing, serializer u otro). Puedes escanear código de barras, QR o DataMatrix con la cámara, o escribirlo.</p></div>
    <div class="card"><h3>3 · Foto de la papeleta</h3><p>Es obligatoria. Se comprime en el celular antes de subirla para que pese poco y se lea bien.</p></div>
    <div class="card"><h3>Gráficas históricas</h3><ul><li><b>KPIs:</b> piezas tiradas, porcentaje por SFR, porcentaje de Scorpion y dinero tirado.</li><li><b>Por día y turno:</b> cuántas piezas por turno. Turnos: 420 (L–J 6:00–18:00), 421 (L–J 18:00–6:00), 422 (V–D, día y noche).</li><li><b>Por semana:</b> Scorpion SFR, Moose SFR y otras fallas, con el dinero de Scorpion SFR por semana. El dinero usa el precio por pieza: lente ${money(PRECIO_LENTE())}, lens adapter $1.30.</li></ul></div>
    <div class="card"><h3>Pivote</h3><p>Cruza dos cosas: por ejemplo <i>Falla</i> contra <i>Línea</i>, o <i>Target</i> contra <i>Persona</i>. El valor puede ser piezas, registros o dinero. Sirve para encontrar patrones (qué target se cae más en Scorpion FF, quién registra más, etc.).</p></div>
    <div class="card"><h3>Registros</h3><p>Lista de los registros recientes con su papeleta. Puedes borrar tu registro en las primeras 24 horas; el administrador puede borrar cualquiera.</p></div>`;
}

function pintarTodo(){ pintarGraficas(); pintarRegistros(); }

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const t = e.target, g = s => t.closest(s); let x;
  if(x = g('[data-linea]')){ F = nuevoF(); F.linea = x.dataset.linea; if(ACTIVO){ ACTIVO.parar(); ACTIVO = null; } pintarForm(); pintarPiezas(); return; }
  if(x = g('[data-modelo]')){ F.modelo = x.dataset.modelo; pintarForm(); return; }
  if(x = g('[data-falla]')){ F.falla = x.dataset.falla; F.enfoque = ''; F.foco = ''; F.target = ''; pintarForm(); return; }
  if(x = g('[data-enfoque]')){ F.enfoque = x.dataset.enfoque; F.target = F.enfoque === 'NF' ? 'Mid Value' : ''; pintarForm(); return; }
  if(x = g('[data-foco]')){ F.foco = x.dataset.foco; F.target = ''; pintarForm(); return; }
  if(x = g('[data-target]')){ F.target = x.dataset.target; pintarForm(); return; }
  if(x = g('[data-scan]')){ const pz = x.closest('.pz'); abrirEscaner(pz, x.dataset.scan); return; }
  if(x = g('[data-qx]')){ F.extra.splice(+x.dataset.qx, 1); pintarPiezas(); return; }
  if(g('#xAdd')){ const serie = $('xSerie').value.trim(); if(!serie) return; if(yaEsta(serie)) return toast('Esa pieza ya está en la lista'); F.extra.push({tipo: $('xTipo').value, serie}); $('xSerie').value = ''; pintarPiezas(); return; }
  if(x = g('[data-foto]')){ $(x.dataset.foto === 'cam' ? 'camIn' : 'libIn').click(); return; }
  if(g('#fQuitar')){ F.fotoData = ''; pintarPiezas(); return; }
  if(g('#fOk')) return enviar();
  if(x = g('[data-per]')){ PER = +x.dataset.per; pintarGraficas(); return; }
  if(x = g('[data-zoom]')){ const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:96;background:rgba(0,0,0,.94);display:grid;place-items:center;padding:16px'; d.innerHTML = `<img src="${fotoUrl(x.dataset.zoom)}" style="max-width:100%;max-height:100%;border-radius:10px">`; d.onclick = () => d.remove(); document.body.appendChild(d); return; }
  if(x = g('[data-del]')){ if(!confirm('¿Borrar este registro de scrap?')) return; try{ await api('borrar', {method:'POST', body: JSON.stringify({key: x.dataset.del})}); REG = REG.filter(r => r.key !== x.dataset.del); toast('Borrado'); pintarTodo(); }catch(err){ alert(err.message); } return; }
  if(x = g('[data-dia]')) return tip(e, x.dataset.dia);
});
document.addEventListener('change', e => { const s = e.target.closest('[data-pv]'); if(s){ PV[s.dataset.pv] = s.value; pintarPivote(periodo()); } });
document.addEventListener('input', e => {
  if(e.target.dataset.serie){ const k = e.target.dataset.serie; F.slots[k] = e.target.value.trim(); }
});
document.addEventListener('keydown', e => { if(e.key === 'Enter' && e.target.dataset && e.target.dataset.serie){ e.preventDefault(); e.target.blur(); pintarPiezas(); } });
document.querySelectorAll('input[data-serie]').forEach(i => i.addEventListener('change', () => pintarPiezas()));
['camIn', 'libIn'].forEach(id => $(id).addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  try{ F.fotoData = await comprimirImagen(f, {max: 1400, kb: 260}); pintarPiezas(); }catch(err){ toast('No se pudo leer la foto'); }
}));
let tipEl = null;
function tip(e, d){
  const v = window.__val?.[d]; if(!v) return;
  tipEl = tipEl || Object.assign(document.createElement('div'), {className:'tip'}); document.body.appendChild(tipEl);
  const tot = Object.values(v).reduce((a, b) => a + b, 0);
  tipEl.innerHTML = `<b>${new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'})} · ${tot} pzas</b>${Object.entries(v).filter(([, n]) => n).map(([t, n]) => `<br>Turno ${t}: ${n}`).join('')}`;
  tipEl.style.left = Math.min(innerWidth - 230, e.clientX + 12) + 'px'; tipEl.style.top = Math.max(10, e.clientY - 70) + 'px';
}
document.addEventListener('pointerdown', e => { if(tipEl && !e.target.closest('[data-dia]')) tipEl.remove(); });

let YO = null;
(async () => {
  try{
    const r = await api('registros?meses=6');
    REG = r.registros; CAT = r.catalogo;
    yo().then(y => { YO = y.yo; }).catch(() => {});
    $('fOk').textContent = 'Registrar scrap';
    pintarForm(); pintarPiezas(); pintarExplica(); pintarTodo();
    track('vista', {ruta:'mrb', titulo:'MRB'});
  }catch(err){ $('formCard').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
})();
