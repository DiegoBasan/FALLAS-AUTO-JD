/* MRB · tablero de una pantalla: periodo, línea y acciones arriba; KPIs; gráficas, pareto, mapa de targets, pivote y registros.
   Agregar scrap está en una hoja con el botón flotante. Datos en /api/mrb/* (netlify/lib/mrb.mts).
   Escaneo con escanerEnLinea (cámara dentro del renglón de la pieza; QR, DataMatrix y barras). */
import {track, yo} from '/shared/cuenta.js';
import {escanerEnLinea} from '/shared/escaner.js';
import {comprimirImagen} from '/shared/comprimir.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* copiar un número de serie (toque en el registro) */
function copiar(v){
  const ok = () => toast('Copiado: ' + v);
  if(navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(v).then(ok, () => fallbackCopiar(v, ok));
  fallbackCopiar(v, ok);
}
function fallbackCopiar(v, ok){ const t = document.createElement('textarea'); t.value = v; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); try{ document.execCommand('copy'); ok(); }catch(err){ toast('No se pudo copiar'); } t.remove(); }
/* visor de la papeleta: cabe en la pantalla; pellizco para acercar, arrastrar para mover, doble toque para acercar/alejar */
function abrirVisor(src){
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:96;background:rgba(0,0,0,.94);overflow:hidden;touch-action:none;user-select:none';
  d.innerHTML = `<img alt="Papeleta" draggable="false" src="${src}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform-origin:center;-webkit-user-drag:none;pointer-events:none"><button type="button" aria-label="Cerrar" style="position:absolute;top:12px;right:12px;z-index:2;width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,.9);font-size:20px;font-weight:800;color:#111">✕</button><div style="position:absolute;left:0;right:0;bottom:12px;text-align:center;color:#fff;font:600 12px system-ui">Pellizca para acercar · doble toque para acercar / alejar</div>`;
  const img = d.querySelector('img'); let z = 1, px = 0, py = 0, ptr = new Map(), base = null, last = 0;
  const pinta = () => { img.style.transform = `translate(${px}px,${py}px) scale(${z})`; };
  const dist = () => { const [a, b] = [...ptr.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  d.addEventListener('pointerdown', e => { ptr.set(e.pointerId, {x: e.clientX, y: e.clientY}); d.setPointerCapture?.(e.pointerId);
    if(ptr.size === 2) base = {z, d: dist()}; const now = Date.now(); if(ptr.size === 1 && now - last < 300){ z = z > 1 ? 1 : 2.5; px = py = 0; pinta(); } last = now; });
  d.addEventListener('pointermove', e => { if(!ptr.has(e.pointerId)) return; const p = ptr.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if(ptr.size === 2 && base){ z = Math.max(1, Math.min(5, base.z * dist() / base.d)); }
    else if(z > 1){ px += dx; py += dy; }
    pinta(); });
  const fin = e => { ptr.delete(e.pointerId); if(ptr.size < 2) base = null; if(ptr.size === 0 && z <= 1){ px = py = 0; pinta(); } };
  d.addEventListener('pointerup', fin); d.addEventListener('pointercancel', fin);
  d.addEventListener('wheel', e => { e.preventDefault(); z = Math.max(1, Math.min(5, z * (e.deltaY < 0 ? 1.15 : 1/1.15))); if(z === 1){ px = py = 0; } pinta(); }, {passive: false});
  d.addEventListener('touchmove', e => e.stopPropagation(), {passive: false});
  d.addEventListener('click', e => { if(e.target.closest('button')) d.remove(); });   /* cierra con ✕ (un toque en el fondo no cierra: no estorba al doble toque) */
  document.body.appendChild(d);
}
const toast = t => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
const fotoUrl = id => `/api/foto/${encodeURIComponent(id)}`;
const money = n => '$' + (+n || 0).toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
async function api(path, opt = {}){
  const r = await fetch('/api/mrb/' + path, {credentials:'same-origin', ...opt, headers:{'content-type':'application/json'}});
  if(r.status === 401){ location.href = '/login/?next=/mrb/'; throw new Error('Sesión vencida'); }
  const j = await r.json().catch(() => ({})); if(!r.ok) throw new Error(j.error || 'Error'); return j;
}
const SCAN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>';
const COL_TURNO = {'420':'var(--t420)','421':'var(--t421)','422':'var(--t422)'};
const TIPOS_MAIN = [['Lente','/mrb/img/pieza-lente.png'], ['Lens adapter','/mrb/img/pieza-lens-adapter.png'], ['Sensor','/mrb/img/pieza-sensor.png']];
const OTROS_TIPOS = ['Housing', 'Serializer', 'Otro'];
const MAPA_ORDEN = ['TL', 'TR', 'CE', 'BL', 'BR'];
const PIEZAS_BASE = ['Lente', 'Lens adapter', 'Sensor'];
const SIN_COD = {ELK:['Lente','Lens adapter'], Scorpion:['Lens adapter'], Gecko:['Lens adapter']};   // sin código: solo cantidad
const USA_TIPOS = [['Lente', '/mrb/img/pieza-lente.png'], ['Lens adapter', '/mrb/img/pieza-lens-adapter.png'], ['Sensor', '/mrb/img/pieza-sensor.png'], ['Otro', '']];
let STREAM = null;

let REG = [], CAT = null, PER = 'sem', VISTA = 'scrap', LIN = '', YO = null, ACTIVO = null, PV = {fila:'falla', col:'linea', val:'piezas'}, OK_PREV = false;

/* ---------- formulario (hoja) ---------- */
function nuevoF(){
  return {linea:'', modelo:'', falla:'', fallaTxt:'', enfoque:'', foco:'', target:'', fotoData:'', papeletaId:'', editKey:'',
    usa:{'Lente':true, 'Lens adapter':true, 'Sensor':false, 'Otro':false},   // qué piezas se usan (se marcan antes de escanear)
    qty:{'Lente':1, 'Lens adapter':1, 'Sensor':1}, ser:{'Lente':[''], 'Lens adapter':[''], 'Sensor':['']},
    otros:[], fotoT:0, sinSerie:false, just:''};
}
let F = nuevoF();
const chipHTML = (lista, sel, data) => lista.map(x => `<button type="button" class="${sel === x ? 'on' : ''}" data-${data}="${esc(x)}">${esc(x)}</button>`).join('');
/* "otras piezas" son varias: la clave de cada una es o0, o1… (índice en F.otros) */
const esOtro = key => /^o\d+$/.test(key);
const arrOf = key => esOtro(key) ? F.otros[+key.slice(1)].ser : F.ser[key];
const ajustar = (arr, n) => { while(arr.length < n) arr.push(''); arr.length = n; return arr; };
function setQty(key, n){
  n = Math.max(0, Math.min(30, Math.floor(+n) || 0));
  if(esOtro(key)){ const o = F.otros[+key.slice(1)]; if(o){ o.qty = n; ajustar(o.ser, n); } }
  else { F.qty[key] = n; ajustar(F.ser[key], n); }
}
/* completo(): true si el registro ya tiene todo lo necesario para escanear y guardar */
function completo(){
  if(!F.linea || !F.falla || F.falla === 'Midpointing') return false;
  if(F.falla === 'Otro' && F.fallaTxt.trim().length < 3) return false;
  if(F.linea === 'Scorpion' && !F.modelo) return false;
  if(F.falla === 'SFR'){
    if(F.linea === 'Scorpion'){ if(!F.enfoque) return false; if(F.enfoque === 'FF' && !F.target) return false; }
    if(F.linea === 'Moose'){ if(!F.foco || !F.target) return false; }
  }
  return true;
}
/* etiqueta igual que el servidor: "Scorpion - 95 - SFR - NF - Mid Value", "Scorpion - 95 - SFR - FF - TR", "Moose - RGB - BF - BR" */
function etiquetaF(){
  if(!F.linea) return '';
  const p = [F.linea]; if(F.linea === 'Scorpion' && F.modelo) p.push(F.modelo);
  if(F.falla === 'SFR' && F.linea === 'Scorpion' && F.enfoque){ p.push('SFR', F.enfoque); if(F.enfoque === 'FF') p.push(F.target || '…'); else if(F.enfoque === 'NF') p.push('Mid Value'); return p.join(' - '); }
  if(F.falla === 'SFR' && F.linea === 'Moose' && F.foco){ return ['Moose', F.foco, 'BF', F.target || '…'].join(' - '); }
  if(F.falla === 'Otro') p.push(F.fallaTxt.trim() ? 'Otro: ' + F.fallaTxt.trim() : 'Otro');
  else if(F.falla) p.push(F.falla);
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
  $('cEnfoque').innerHTML = chipHTML(['NF', 'FF', 'Mid Value'], F.enfoque, 'enfoque');
  $('sFoco').classList.toggle('hide', !(sfr && F.linea === 'Moose'));
  $('cFoco').innerHTML = chipHTML(['RGB', 'NRG'], F.foco, 'foco');
  $('sBF').classList.toggle('hide', !(sfr && F.linea === 'Moose' && F.foco));
  const targetVisible = (sfr && F.linea === 'Scorpion' && F.enfoque === 'FF') || (sfr && F.linea === 'Moose' && F.foco);
  $('sTarget').classList.toggle('hide', !targetVisible);
  $('cTarget').innerHTML = chipHTML(CAT.targets, F.target, 'target');
  $('sMid').classList.toggle('hide', !(sfr && F.linea === 'Scorpion' && F.enfoque === 'NF'));
  $('etqBox').classList.toggle('hide', !F.linea);
  $('etqTxt').textContent = etiquetaF();
  $('fallaBox').classList.toggle('hide', F.falla !== 'Otro');
  if($('fallaTxt').value !== F.fallaTxt) $('fallaTxt').value = F.fallaTxt;
  $('sinBox').innerHTML = CAT?.opciones?.sinSerie ? `<label class="opc"><input type="checkbox" id="sinSerie" ${F.sinSerie ? 'checked' : ''}> Sin número de serie (opcional)</label>${F.sinSerie ? `<textarea id="sinJust" rows="2" placeholder="Justificación: por qué no tiene serie (mínimo 10 letras)">${esc(F.just)}</textarea>` : ''}` : '';
  $('shAddT').textContent = F.editKey ? 'Editar scrap' : 'Agregar scrap';
  $('fOk').textContent = F.editKey ? 'Guardar cambios' : 'Registrar scrap';
  $('fErr').classList.add('hide');
  pintarOk();
}
/* lo que aparece al completar la línea, la falla y el enfoque/target */
function pintarOk(){
  const ok = completo();
  $('sPiezas').classList.toggle('hide', !ok);
  $('sFoto').classList.toggle('hide', !ok);
  $('fOk').classList.toggle('hide', !ok);
  if(ok && !OK_PREV){
    if(!F.editKey) F.usa = usaDefault();   // SFR: se desarma el sensor para reutilizarlo; lente y lens adapter se van a scrap
    pintarPiezas(); setTimeout(focusPrimera, 30);   // al completar, el cursor cae en la primera pieza marcada
  }
  OK_PREV = ok;
}
const usaDefault = () => ({'Lente':true, 'Lens adapter':true, 'Sensor': F.falla !== 'SFR', 'Otro':false});
const soloCant = k => F.sinSerie || !!(SIN_COD[F.linea] && SIN_COD[F.linea].includes(k));   // ELK: lente y lens adapter; Scorpion y Gecko: lens adapter
const cardHTML = (key, img, qty, arr) => `<div class="pc"><div class="ph"><div class="im"><img src="${img}" alt=""></div>
    <div><b>${esc(key)}</b><label>Cant. <input type="number" min="0" max="30" inputmode="numeric" value="${qty}" data-qty="${esc(key)}"></label></div></div>
    <div class="rows">${soloCant(key) ? `<div class="hint" style="margin:0">${F.sinSerie ? 'Solo cantidad: sin número de serie.' : `En ${esc(F.linea)} no tiene código: solo cantidad.`}</div>` : rowsHTML(arr, key, key)}</div></div>`;
function usaHTML(){
  return USA_TIPOS.map(([k, img]) => `<label class="uc ${F.usa[k] ? 'on' : ''}"><input type="checkbox" data-usa="${esc(k)}" ${F.usa[k] ? 'checked' : ''}>
    ${img ? `<img src="${img}" alt="">` : '<span class="otro-ic">OTRA</span>'}<b>${k === 'Otro' ? 'Otra pieza' : esc(k)}</b></label>`).join('');
}
const rowsHTML = (arr, tipo, key) => arr.map((v, i) => `<div class="pr" data-row="${esc(key)}:${i}"><span class="n">${i + 1}</span>
    <input data-k="${esc(key)}" data-i="${i}" value="${esc(v)}" placeholder="Escanea o escribe" autocapitalize="characters" autocomplete="off" enterkeyhint="next" class="${v ? 'ok' : ''}" aria-label="${esc(tipo)} ${i + 1}">
    <button class="sc" type="button" data-scan="${esc(key)}" data-i="${i}" aria-label="Escanear ${esc(tipo)} ${i + 1}">${SCAN_SVG}</button></div>`).join('') || '<div class="hint" style="margin:0">Pon cuántas son arriba.</div>';
function pintarPiezas(){
  $('usaBox').innerHTML = usaHTML();
  const otro = F.usa.Otro ? F.otros.map((o, j) => `<div class="pc"><div class="ph"><div class="im"><span style="font-size:11px;color:var(--ink3);font-weight:700">OTRA</span></div>
      <div><b>Otra pieza${F.otros.length > 1 ? ' ' + (j + 1) : ''}</b><div style="display:flex;gap:6px;align-items:center;margin-top:4px;flex-wrap:wrap">
        <input list="tiposOtra" data-otrotipo="${j}" value="${esc(o.tipo)}" maxlength="40" placeholder="¿Qué pieza es?" aria-label="Tipo de otra pieza" style="width:160px">
        <label>Cant. <input type="number" min="0" max="30" inputmode="numeric" value="${o.qty}" data-qty="o${j}"></label>
        <button type="button" class="qdel" data-otrodel="${j}" aria-label="Quitar esta pieza">✕</button></div></div></div>
      <div class="rows">${F.sinSerie ? '<div class="hint" style="margin:0">Solo cantidad: sin número de serie.</div>' : rowsHTML(o.ser, o.tipo || 'Otra pieza', 'o' + j)}</div></div>`).join('')
      + `<button type="button" class="btn" id="otroAdd" style="margin:4px 0 8px">＋ Otra pieza</button><datalist id="tiposOtra">${OTROS_TIPOS.map(x => `<option value="${x}">`).join('')}</datalist>` : '';
  $('piezas').innerHTML = TIPOS_MAIN.filter(([k]) => F.usa[k]).map(([k, img]) => cardHTML(k, img, F.qty[k], F.ser[k])).join('') + otro
    || '<div class="hint">Marca arriba qué piezas se usan.</div>';
  $('fFoto').innerHTML = F.fotoData ? `<div class="foto"><img src="${F.fotoData}" alt="Papeleta"><button type="button" id="fQuitar">Quitar</button></div>`
    : F.papeletaId ? `<div class="foto"><img src="${fotoUrl(F.papeletaId)}" alt="Papeleta actual"></div><div class="hint">Papeleta actual. Toma otra si quieres cambiarla.</div>` : '';
}
function piezasF(){
  const out = [];
  if(F.sinSerie){   // registro opcional: una pieza por unidad, sin serie
    for(const k of PIEZAS_BASE) if(F.usa[k]) for(let i = 0; i < F.qty[k]; i++) out.push({tipo: k, serie: ''});
    if(F.usa.Otro) F.otros.forEach(o => { for(let i = 0; i < o.qty; i++) out.push({tipo: o.tipo || 'Otro', serie: ''}); });
    return out;
  }
  for(const k of PIEZAS_BASE){
    if(!F.usa[k]) continue;
    if(soloCant(k)){ for(let i = 0; i < F.qty[k]; i++) out.push({tipo: k, serie: '', sinCod: true}); continue; }
    F.ser[k].forEach(s => { if(s) out.push({tipo: k, serie: s}); });
  }
  if(F.usa.Otro) F.otros.forEach(o => o.ser.forEach(s => { if(s) out.push({tipo: o.tipo || 'Otro', serie: s}); }));
  return out;
}
const yaEsta = serie => piezasF().some(p => p.serie === serie);
const entradas = () => [...document.querySelectorAll('#piezas [data-k]')];
function focusPrimera(){
  const libre = entradas().find(i => !i.value) || entradas()[0];
  if(libre){ libre.focus(); libre.scrollIntoView({block:'center', behavior:'smooth'}); }
}
/* Enter: pasa al siguiente renglón; al terminar, el cursor va a la foto de la papeleta */
function avanzar(inp){
  const lista = entradas(), n = lista.indexOf(inp);
  if(n >= 0 && n + 1 < lista.length){ lista[n + 1].focus(); return; }
  const foto = document.querySelector('[data-foto="cam"]'); if(foto && !$('sFoto').classList.contains('hide')) foto.focus();
}
/* un solo escáner abierto a la vez; se cierra al leer; la lectura llena el renglón y el cursor sigue a la siguiente pieza */
function abrirEscaner(key, i){
  if(ACTIVO){ ACTIVO.parar(); ACTIVO = null; }
  const host = document.querySelector(`[data-row="${key}:${i}"]`)?.closest('.pc') || $('piezas');
  ACTIVO = escanerEnLinea(host, codigo => {
    if(yaEsta(codigo)) return toast('Esa pieza ya está en la lista');
    arrOf(key)[i] = codigo;
    if(ACTIVO){ ACTIVO.parar(); ACTIVO = null; }
    pintarPiezas(); toast(`${key} ${i + 1}: ${codigo}`);
    const lista = entradas(), pos = lista.findIndex(x => x.dataset.k === key && +x.dataset.i === i);
    const sig = lista.slice(pos + 1).find(x => !x.value) || lista.find(x => !x.value);
    if(sig) sig.focus();
  }, {texto: `Apunta al código: ${key} ${i + 1}`});
}
async function enviar(){
  const e = $('fErr'); e.classList.add('hide');
  const piezas = piezasF(), fallos = [];
  if(!completo()) fallos.push('Completa la línea, la falla y el enfoque o target.');
  if(F.sinSerie && F.just.trim().length < 10) fallos.push('Escribe la justificación (mínimo 10 letras).');
  if(!piezas.length) fallos.push('Marca las piezas que se usan y escanea o escribe al menos una.');
  if(!F.fotoData && !F.papeletaId) fallos.push('Falta la foto de la papeleta llena.');
  if(fallos.length){ e.textContent = fallos.join(' '); e.classList.remove('hide'); return; }
  const b = $('fOk'); b.disabled = true;
  const etiquetaBoton = F.editKey ? 'Guardar cambios' : 'Registrar scrap';
  try{
    let papeleta = F.papeletaId;
    if(F.fotoData){
      b.textContent = 'Subiendo foto…';
      const up = await fetch('/api/foto', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({foto: F.fotoData})});
      const uj = await up.json(); if(!up.ok) throw new Error(uj.error || 'No se subió la foto');
      papeleta = uj.id;
    }
    b.textContent = 'Guardando…';
    const cuerpo = {linea:F.linea, modelo:F.modelo, falla:F.falla, fallaTexto:F.fallaTxt.trim(), enfoque:F.enfoque, foco:F.foco, target:F.target, piezas, papeleta, papeletaT: F.fotoData ? F.fotoT : undefined, sinSerie: F.sinSerie, justificacion: F.just};
    if(F.editKey){
      const {registro} = await api('editar', {method:'POST', body: JSON.stringify({...cuerpo, key: F.editKey})});
      REG = REG.map(x => x.key === F.editKey ? registro : x);
      toast(`Cambios guardados: ${registro.etiqueta}`);
    }else{
      const {registro} = await api('registro', {method:'POST', body: JSON.stringify(cuerpo)});
      REG.unshift(registro);
      toast(`Registrado: ${registro.etiqueta} · ${piezas.length} pieza${piezas.length === 1 ? '' : 's'}`);
      track('mrb', {ruta:'mrb/registro', n: piezas.length});
    }
    F = nuevoF(); OK_PREV = false; pintarForm(); pintarPiezas();
    pararCam(); $('shAdd').hidden = true;
    pintarTodo();
  }catch(err){ e.textContent = err.message; e.classList.remove('hide'); }
  finally{ b.disabled = false; b.textContent = etiquetaBoton; }
}
/* editar un registro: abre la misma hoja con lo que tenía; la papeleta se conserva si no toman una nueva */
function abrirEditar(key){
  const r = REG.find(x => x.key === key); if(!r) return;
  stopEscaner();
  F = nuevoF();
  F.editKey = r.key; F.papeletaId = r.papeleta || '';
  F.linea = r.linea; F.modelo = r.modelo || ''; F.falla = r.falla;
  F.fallaTxt = r.falla === 'Otro' ? (r.fallaTexto || String(r.etiqueta || '').split(' - ').pop().replace(/^Otro:?\s*/, '')) : '';
  F.enfoque = r.enfoque || ''; F.foco = r.foco || ''; F.target = r.target || '';
  F.sinSerie = !!r.sinSerie; F.just = r.justificacion || '';
  for(const k of PIEZAS_BASE){
    const ps = r.piezas.filter(p => p.tipo === k);
    setQty(k, ps.length); F.ser[k] = ps.map(p => p.serie || ''); F.usa[k] = ps.length > 0;
  }
  const otras = r.piezas.filter(p => !PIEZAS_BASE.includes(p.tipo));
  F.usa.Otro = otras.length > 0;
  for(const p of otras){ let o = F.otros.find(x => x.tipo === p.tipo); if(!o){ o = {tipo: p.tipo, qty: 0, ser: []}; F.otros.push(o); } o.ser.push(p.serie || ''); o.qty = o.ser.length; }
  OK_PREV = false;
  abrirHoja('shAdd'); pintarForm(); pintarPiezas();
}
/* ---------- datos del periodo ---------- */
const enRango = (r, dias) => !dias || (Date.now() - r.t) <= dias * 864e5;
const enPer = r => PER === 'sem' ? (r.dia >= semSel() && r.dia <= sumaDias(semSel(), 6)) : enRango(r, PER);   // PER: 'sem' = semana (desde el lunes) o días (número)
const enLinea = r => !LIN || r.linea === LIN;
/* vista: 'scrap' = piezas tiradas validadas de MRB; 'falla' = solo fallas SFR de las máquinas (análisis, no scrap) */
function periodo(){ return REG.filter(r => enPer(r) && enLinea(r) && (VISTA === 'scrap' ? r.vista !== 'falla' : r.falla === 'SFR')); }   // 'falla' y 'todo' son SFR (todo = EOL + scrap)
/* registros viejos: 'falla' solo sale en el análisis de falla; sin serie se marcan en la lista */
async function guardarOpcion(){
  try{ const r = await api('opciones', {method:'POST', body: JSON.stringify({sinSerie: $('optSin').checked})}); CAT.opciones = r.opciones; toast('Opción guardada'); pintarTodo(); }
  catch(err){ toast(err.message); }
}
async function importar(){
  const msg = $('impMsg'); msg.textContent = '';
  let data; try{ data = JSON.parse($('impTxt').value); }catch(e){ msg.textContent = 'El texto no es JSON válido.'; return; }
  const registros = Array.isArray(data) ? data : data.registros;
  try{
    const r = await api('importar', {method:'POST', body: JSON.stringify({registros})});
    msg.textContent = `Listo: ${r.nuevos} nuevos, ${r.actualizados} actualizados.${r.errores?.length ? ' Revisar: ' + r.errores.slice(0, 5).join(' ') : ''}`;
    await cargar();
  }catch(err){ msg.textContent = err.message; }
}
document.addEventListener('change', e => {
  if(e.target.id === 'impFile' && e.target.files[0]) e.target.files[0].text().then(t => { $('impTxt').value = t; });
  if(e.target.id === 'sinSerie'){ F.sinSerie = e.target.checked; pintarPiezas(); pintarForm(); }
});
document.addEventListener('input', e => {
  if(e.target.id === 'sinJust') F.just = e.target.value;
  if(e.target.id === 'fallaTxt'){ F.fallaTxt = e.target.value; $('etqTxt').textContent = etiquetaF(); pintarOk(); }
});
/* periodo anterior de igual largo, para comparar la tendencia */
function anterior(){
  if(!PER || typeof PER !== 'number') return [];
  return REG.filter(r => { const edad = Date.now() - r.t; return edad > PER * 864e5 && edad <= 2 * PER * 864e5 && enLinea(r); });
}
function semanaISO(dia){
  const d = new Date(dia + 'T12:00:00Z'); const dn = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dn + 3);
  const f = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return {n: 1 + Math.round(((d - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7), y: d.getUTCFullYear()};
}
const SEM = dia => { const s = semanaISO(dia); return `WK${String(s.n).padStart(2, '0')}`; };
function cuenta(lst, fn){ const c = {}; lst.forEach(r => [].concat(fn(r)).forEach(([k, n]) => { if(k) c[k] = (c[k] || 0) + n; })); return Object.entries(c).sort((a, b) => b[1] - a[1]); }
function barras(datos, {max = 8} = {}){
  if(!datos.length) return '<div class="hint">Sin datos en este periodo.</div>';
  let d = datos;
  if(d.length > max){ const resto = d.slice(max - 1).reduce((a, x) => a + x[1], 0); d = [...d.slice(0, max - 1), ['Otros', resto]]; }
  const tope = Math.max(...d.map(x => x[1]));
  return `<div class="hb">${d.map(([k, n]) => `<div class="r"><span title="${esc(k)}">${esc(k)}</span><div class="tr"><i style="width:${Math.max(2, n / tope * 100)}%"></i></div><b>${n}</b></div>`).join('')}</div>`;
}
/* pareto: piezas por falla de mayor a menor, con el porcentaje acumulado (la regla 80/20 se ve en la columna de la derecha) */
function pareto(lst){
  const c = cuenta(lst, r => [[r.falla, r.piezas.length]]);
  if(!c.length) return '<div class="hint">Sin datos en este periodo.</div>';
  const tot = c.reduce((a, [, n]) => a + n, 0), tope = c[0][1]; let acc = 0;
  return `<div class="pare">${c.map(([k, n]) => { acc += n; return `<div class="r"><span title="${esc(k)}">${esc(k)}</span><div class="tr"><i style="width:${n / tope * 100}%"></i></div><b>${n}</b><em>${Math.round(acc / tot * 100)}%</em></div>`; }).join('')}</div>`;
}
/* mapa de targets: el cuadro es el lugar del target; cuanto más fuerte el color, más se repite; la flecha compara con el periodo anterior */
function mapaTargets(lst){
  const cur = Object.fromEntries(MAPA_ORDEN.map(t => [t, 0])), prev = Object.fromEntries(MAPA_ORDEN.map(t => [t, 0]));
  lst.forEach(r => { if(r.target in cur) cur[r.target] += r.piezas.length; });
  anterior().forEach(r => { if(r.target in prev) prev[r.target] += r.piezas.length; });
  const max = Math.max(1, ...Object.values(cur)), tot = Object.values(cur).reduce((a, b) => a + b, 0);
  if(!tot) return '<div class="hint">Sin targets en este periodo (NF de Scorpion y Midpointing no tienen target).</div>';
  const celdas = MAPA_ORDEN.map(t => {
    const n = cur[t], k = Math.round(n / max * 70), fuerte = n / max >= .6;
    const d = n - prev[t];
    const flecha = !PER || (!prev[t] && !n) ? '' : !prev[t] ? '<span class="up">nuevo</span>' : d > 0 ? `<span class="up">▲ ${d}</span>` : d < 0 ? `<span class="dn">▼ ${-d}</span>` : '<span>= igual</span>';
    return `<div class="tc ${fuerte ? 'fuerte' : ''}" style="--k:${k}%"><b>${t}</b><strong>${n}</strong><small>${Math.round(n / tot * 100)}% ${flecha}</small></div>`;
  }).join('');
  return `<div class="tmap">${celdas}</div><div class="hint">${tot} piezas con target en el periodo${typeof PER === 'number' && PER ? `. Flecha: contra los ${PER} días anteriores.` : '.'}</div>`;
}
const PRECIO_LENTE = () => (CAT?.precio?.Lente) ?? 8.7;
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
  const H = 200, B = 26, sc = v => v / tope * (H - B - 10);
  const W = Math.max(keys.length * 64, 320);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="trend" role="img" aria-label="Piezas por semana">`;
  keys.forEach((k, i) => {
    const g = grupos[k], x = 14 + i * ((W - 24) / keys.length), bw = Math.min(40, (W - 24) / keys.length - 12);
    let y = H - B;
    [['sc', '#ED6D4A'], ['mo', '#2F5D8C'], ['ot', '#C9CDD3']].forEach(([c, col]) => { const h = sc(g[c]); if(h > 0){ y -= h; s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${col}"><title>${c === 'sc' ? 'Scorpion SFR' : c === 'mo' ? 'Moose SFR' : 'Otras'}: ${g[c]}</title></rect>`; } });
    s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${k}</text><text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" style="fill:var(--ink)">${g.sc + g.mo + g.ot}</text>`;
  });
  s += `</svg>`;
  const dm = Math.max(...keys.map(k => grupos[k].dinero), 1);
  const dinero = `<div class="dinero">${keys.map(k => `<div class="r"><b>${k}</b><div class="tr"><i style="width:${Math.max(grupos[k].dinero ? 2 : 0, grupos[k].dinero / dm * 100)}%"></i></div><b>${money(grupos[k].dinero)}</b></div>`).join('')}</div>`;
  return {barras: s + `<div class="leg" style="margin-top:4px"><span><i style="background:#ED6D4A"></i>Scorpion SFR</span><span><i style="background:#2F5D8C"></i>Moose SFR</span><span><i style="background:#C9CDD3"></i>Otras</span></div>`, dinero};
}
/* día y turno: barras apiladas, un solo eje */
/* gráfica por día: muestra una semana (lunes a domingo) y se mueve con ‹ › */
let SEMSEL = null;   // lunes (YYYY-MM-DD) de la semana que se ve
const sumaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const lunesDe = d => sumaDias(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const semSel = () => SEMSEL || (SEMSEL = lunesDe(new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10)));
function tendenciaDias(){
  semSel();
  const n = PER === 'sem' ? 7 : (PER ? Math.min(PER, 90) : 60);
  const dias = PER === 'sem' ? [...Array(7)].map((_, i) => sumaDias(semSel(), i)) : [...Array(n)].map((_, i) => sumaDias(new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10), i - (n - 1)));
  const lst = REG.filter(r => enLinea(r) && (VISTA === 'scrap' || r.falla === 'SFR'));
  const T = ['420', '421', '422'], val = {}; dias.forEach(d => val[d] = Object.fromEntries(T.map(t => [t, 0])));
  lst.forEach(r => { if(val[r.dia]) val[r.dia][r.turno] = (val[r.dia][r.turno] || 0) + r.piezas.length; });
  const tot = d => T.reduce((a, t) => a + val[d][t], 0), max = Math.max(1, ...dias.map(tot));
  const paso = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10, tope = Math.ceil(max / paso) * paso;
  const W = Math.max(320, Math.min(1000, ($('cTend').clientWidth || 760) - 28)), H = W < 500 ? 190 : 200, L = 28, B = 22, Tp = 8, cw = (W - L) / n, bw = Math.max(2, Math.min(26, cw - 3));
  const y = v => H - B - (v / tope) * (H - B - Tp);
  let s = `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Piezas por día y turno">`;
  for(let v = 0; v <= tope; v += paso) s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const cada = Math.ceil(n / (W < 500 ? 5 : 10));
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

/* ---------- pintado del tablero ---------- */
const etPer = () => PER === 'sem' ? 'semana ' + SEM(semSel()) : PER ? 'últimos ' + PER + ' días' : 'todo';
function pintarPeriodos(){
  const chips = [['sem', 'Semana'], [30, '30 días'], [90, '90 días'], [180, '6 meses'], [0, 'Todo']];
  $('per').innerHTML = chips.map(([d, t]) => `<button type="button" data-per="${d}" class="${String(PER) === String(d) ? 'on' : ''}">${t}</button>`).join('');
  pintarPeriodosOld();
}
function pintarPeriodosOld(){
  $('vista').innerHTML = [['scrap', 'Scrap validado'], ['falla', 'Análisis de falla · SFR'], ['todo', 'Combinado EOL → scrap']].map(([k, t]) => `<button type="button" data-vista="${k}" class="${VISTA === k ? 'on' : ''}">${t}</button>`).join('');
    $('linF').innerHTML = '<option value="">Todas las líneas</option>' + CAT.lineas.map(l => `<option ${l === LIN ? 'selected' : ''}>${esc(l)}</option>`).join('');
}
function pintarKpis(lst){
  if(VISTA === 'todo'){
    const pz = l => l.reduce((a, r) => a + r.piezas.length, 0);
    const eol = lst.filter(r => r.vista === 'falla'), sc = lst.filter(r => r.vista !== 'falla');
    const pe = pz(eol), ps = pz(sc);
    $('kpis').innerHTML = `
      <div class="kpi"><span>Falladas por EOL</span><b>${pe}</b><small>${eol.length} registros · SFR · ${etPer()}</small></div>
      <div class="kpi"><span>Mandadas a scrap</span><b>${ps}</b><small>${sc.length} registros de SFR</small></div>
      <div class="kpi ${pe && ps / pe > .5 ? 'mal' : ''}"><span>Scrap contra EOL</span><b>${pe ? Math.round(ps / pe * 100) : 0}%</b><small>piezas mandadas a scrap / falladas</small></div>`;
    return;
  }
  if(VISTA === 'falla'){
    const pz = r => r.piezas.length, tot = lst.reduce((a, r) => a + pz(r), 0), por = l => lst.filter(r => r.linea === l).reduce((a, r) => a + pz(r), 0);
    $('kpis').innerHTML = `
      <div class="kpi"><span>Fallas SFR</span><b>${tot}</b><small>${lst.length} registros · ${etPer()}</small></div>
      <div class="kpi"><span>Scorpion</span><b>${tot ? Math.round(por('Scorpion') / tot * 100) : 0}%</b><small>${por('Scorpion')} piezas</small></div>
      <div class="kpi"><span>Moose</span><b>${tot ? Math.round(por('Moose') / tot * 100) : 0}%</b><small>${por('Moose')} piezas</small></div>
      <div class="kpi"><span>Otras máquinas</span><b>${tot ? Math.round((tot - por('Scorpion') - por('Moose')) / tot * 100) : 0}%</b><small>ELK, Gecko, Infurrow, Badger</small></div>`;
    return;
  }
  const piezas = lst.reduce((a, r) => a + r.piezas.length, 0);
  const sfr = lst.filter(r => r.falla === 'SFR').reduce((a, r) => a + r.piezas.length, 0);
  const sc = lst.filter(r => r.linea === 'Scorpion').reduce((a, r) => a + r.piezas.length, 0);
  const dinero = lst.reduce((a, r) => a + (+r.dinero || 0), 0);
  const dScSfr = lst.filter(r => r.linea === 'Scorpion' && r.falla === 'SFR').reduce((a, r) => a + (+r.dinero || 0), 0);
  $('kpis').innerHTML = `
    <div class="kpi"><span>Piezas tiradas</span><b>${piezas}</b><small>${lst.length} registros · ${etPer()}</small></div>
    <div class="kpi ${piezas && sfr / piezas > .5 ? 'mal' : ''}"><span>Por SFR</span><b>${piezas ? Math.round(sfr / piezas * 100) : 0}%</b><small>${sfr} piezas</small></div>
    <div class="kpi"><span>De Scorpion</span><b>${piezas ? Math.round(sc / piezas * 100) : 0}%</b><small>${sc} piezas</small></div>
    <div class="kpi ${dinero ? 'mal' : ''}"><span>Dinero tirado</span><b>${money(dinero)}</b><small>Scorpion SFR: ${money(dScSfr)}</small></div>`;
}
/* combinado: solo las tarjetas de relación EOL → scrap, el pivote y los registros */
const TABLERO_NORMAL = ['cTend', 'cPare', 'cMapa', 'cSem', 'cDin', 'cLin', 'cSc', 'cMo', 'cPers'];
function pintarCombi(lst){
  const pz = l => l.reduce((a, r) => a + r.piezas.length, 0);
  const filas = CAT.lineas.map(l => {
    const eol = pz(lst.filter(r => r.linea === l && r.vista === 'falla')), sc = pz(lst.filter(r => r.linea === l && r.vista !== 'falla'));
    return {l, eol, sc};
  }).filter(f => f.eol || f.sc);
  const tot = filas.reduce((a, f) => ({eol: a.eol + f.eol, sc: a.sc + f.sc}), {eol: 0, sc: 0});
  $('cCombi').innerHTML = `<h3>Falladas por EOL → mandadas a scrap</h3>
    <div class="sub">Por línea: piezas de SFR que salieron fallando en EOL y las que al final se mandaron a scrap${LIN ? ' · ' + esc(LIN) : ''}</div>
    ${filas.length ? `<div class="tbl"><table><tr><th>Línea</th><th class="n">Falladas EOL</th><th class="n">Mandadas a scrap</th><th class="n">Scrap / EOL</th></tr>
      ${filas.map(f => `<tr><td>${esc(f.l)}</td><td class="n">${f.eol}</td><td class="n">${f.sc}</td><td class="n"><b>${f.eol ? Math.round(f.sc / f.eol * 100) + '%' : '—'}</b></td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="n">${tot.eol}</td><td class="n">${tot.sc}</td><td class="n">${tot.eol ? Math.round(tot.sc / tot.eol * 100) + '%' : '—'}</td></tr></table></div>`
      : '<div class="hint">Sin fallas SFR en este periodo.</div>'}
    <div class="hint">Falladas EOL = registros importados de falla. Mandadas a scrap = registros capturados o importados como scrap. Más de 100 % significa que llegaron más piezas a scrap de las que se registraron como falla.</div>`;
}
function pintarTablero(){
  const lst = periodo();
  const combi = VISTA === 'todo';
  TABLERO_NORMAL.forEach(id => { const sec = $(id).closest('section'); sec.style.display = combi ? 'none' : ''; });
  $('cCombi').style.display = combi ? '' : 'none';
  pintarPeriodos(); pintarKpis(lst);
  if(!lst.length){
    ['cCombi', ...TABLERO_NORMAL].forEach(id => $(id).innerHTML = '<div class="hint">Sin scrap registrado en este periodo.</div>');
    $('cReg').innerHTML = '<div class="hint">Todavía no hay registros. Toca <b>＋ Agregar scrap</b> para el primero.</div>';
    $('cPiv').innerHTML = '';
    return;
  }
  if(combi){ pintarCombi(lst); pintarRegistros(lst); pintarPivote(lst); return; }
  const sem = semanal(lst);
  semSel(); const fin = sumaDias(SEMSEL, 6);
  const cab = PER === 'sem' ? `<button type="button" data-semsel="-7" aria-label="Semana anterior">‹</button><b>${SEM(SEMSEL)} · ${+SEMSEL.slice(8)}/${+SEMSEL.slice(5, 7)} al ${+fin.slice(8)}/${+fin.slice(5, 7)}</b><button type="button" data-semsel="7" aria-label="Semana siguiente">›</button>` : `<b>${etPer()}</b>`;
  $('cTend').innerHTML = `<h3>Piezas por día y turno</h3><div class="wkn">${cab}</div>
    <div class="sub">Cada barra es un día. La noche cuenta para el día en que empezó.</div>
    <div class="leg"><span><i style="background:var(--t420)"></i>420 (L–J día)</span><span><i style="background:var(--t421)"></i>421 (L–J noche)</span><span><i style="background:var(--t422)"></i>422 (V–D)</span></div>${tendenciaDias()}`;
  $('cPare').innerHTML = VISTA === 'falla'
    ? `<h3>SFR por línea y modelo</h3><div class="sub">Piezas de SFR por máquina</div>${barras(cuenta(lst, r => [[r.linea + (r.modelo ? ' ' + r.modelo : ''), r.piezas.length]]))}`
    : `<h3>Pareto de fallas</h3><div class="sub">Piezas por falla y % acumulado</div>${pareto(lst)}`;
  $('cMapa').innerHTML = `<h3>Mapa de targets</h3><div class="sub">Dónde cae la lente${LIN ? ' · ' + esc(LIN) : ''}</div>${mapaTargets(lst)}`;
  $('cSem').innerHTML = `<h3>Piezas por semana</h3><div class="sub">Scorpion SFR, Moose SFR y otras</div>${sem.barras}`;
  $('cDin').innerHTML = `<h3>Dinero por semana</h3><div class="sub">Scorpion SFR · lente ${money(PRECIO_LENTE())} por pieza</div>${sem.dinero}`;
  $('cLin').innerHTML = `<h3>${VISTA === 'falla' ? 'SFR por máquina' : 'Piezas por línea'}</h3><div class="sub">Moose, Scorpion, ELK, Gecko, Infurrow, Badger</div>${barras(cuenta(lst, r => [[r.linea, r.piezas.length]]))}`;
  $('cSc').innerHTML = `<h3>Scorpion: enfoque y target</h3><div class="sub">Solo SFR de Scorpion</div>${barras(cuenta(lst.filter(r => r.linea === 'Scorpion' && r.falla === 'SFR'), r => [[`${r.enfoque} · ${r.target}`, r.piezas.length]]))}`;
  $('cMo').innerHTML = `<h3>Moose: foco y target</h3><div class="sub">Solo SFR de Moose (siempre BF)</div>${barras(cuenta(lst.filter(r => r.linea === 'Moose' && r.falla === 'SFR'), r => [[`${r.foco} · ${r.target}`, r.piezas.length]]))}`;
  $('cPers').innerHTML = `<h3>¿Quién lo registró?</h3><div class="sub">Piezas por persona</div>${barras(cuenta(lst, r => [[r.nombre, r.piezas.length]]))}`;
  pintarRegistros(lst);
  pintarPivote(lst);
}

/* ---------- pivote ---------- */
const DIMS = {linea:'Línea', modelo:'Modelo', falla:'Falla', enfoque:'Enfoque', target:'Target', turno:'Turno', persona:'Persona', semana:'Semana', tipo:'Tipo de pieza'};
const VALS = {piezas:'Piezas', registros:'Registros', dinero:'Dinero $'};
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
      if(!rk.has(k)){ rk.add(k); cellR[k] = (cellR[k] || 0) + 1; }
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
  $('cPiv').innerHTML = `<h3>Pivote</h3><div class="sub">Cruza lo que quieras: filas, columnas y valor. Usa el periodo de arriba.</div>
    <div class="pvt">${sel('fila', 'Filas')}${sel('col', 'Columnas')}${sel('val', 'Valor')}</div>
    <div class="tbl"><table><tr><th>${DIMS[PV.fila]} \\ ${DIMS[PV.col]}</th>${colsArr.map(b => `<th>${esc(b)}</th>`).join('')}<th>Total</th></tr>
    ${filasArr.map(a => `<tr><td>${esc(a)}</td>${colsArr.map(b => `<td class="n">${valor(a + '\u0001' + b) ? fmt(valor(a + '\u0001' + b)) : '·'}</td>`).join('')}<td class="n"><b>${fmt(sumaFila(a))}</b></td></tr>`).join('')}
    <tr class="tot"><td>Total</td>${colsArr.map(b => `<td class="n">${fmt(sumaCol(b))}</td>`).join('')}<td class="n">${fmt(totalG)}</td></tr></table></div>
    <div class="hint">Filas limitadas a las 40 más grandes.</div>`;
}

/* ---------- registros ---------- */
function regHTML(r){
  const editar = YO && (YO.adm || (YO.num === r.num && Date.now() - r.t < 864e5));
  return `<div class="reg"><img loading="lazy" src="${fotoUrl(r.papeleta)}" alt="Papeleta" data-zoom="${esc(r.papeleta)}">
    <div><div class="h"><span class="tchip" style="--c:${COL_TURNO[r.turno] || 'var(--ink3)'}">Turno ${esc(r.turno)}</span><span title="Hora de registro">Reg. ${new Date(r.t - 6 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')}</span>${r.papeletaT ? `<span title="Hora de la foto de la papeleta">📷 ${new Date(Date.parse(r.papeletaT) - 6 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')}</span>` : ''}<span>${esc(r.nombre)}</span>${r.dinero ? `<span>${money(r.dinero)}</span>` : ''}${editar ? `<button class="ed" data-edit="${esc(r.key)}">Editar</button>` : ''}</div>
    <b class="m">${esc(r.etiqueta || r.falla)}</b>
    <div class="pzs">${r.piezas.map(p => `<span>${esc(p.tipo)} <em ${p.serie ? `data-copiar="${esc(p.serie)}" title="Toca para copiar"` : ''}>${esc(p.serie)}</em></span>`).join('')}</div></div></div>`;
}
function pintarRegistros(lst){
  const ult = [...lst].sort((a, b) => b.t - a.t);
  $('cReg').innerHTML = `<div style="display:flex;align-items:center;gap:8px"><h3 style="flex:1">Registros recientes</h3><span class="hint" style="margin:0">${lst.length} en el periodo · ⤓ Excel para bajarlos</span></div>
    <div class="scroll" style="margin-top:6px">${ult.slice(0, 40).map(regHTML).join('') || '<div class="hint">Sin registros en este periodo.</div>'}</div>`;
}

/* ---------- Excel (CSV con BOM: Excel lo abre con acentos bien) ---------- */
function bajarExcel(){
  const lst = periodo().slice().sort((a, b) => a.t - b.t);
  const filas = [['Fecha', 'Hora', 'Día', 'Turno', 'Línea', 'Modelo', 'Falla', 'Enfoque', 'Foco', 'Target', 'Etiqueta', 'Piezas', 'Detalle de piezas', 'Dinero', 'Registró', 'No. de control', 'Papeleta']];
  lst.forEach(r => {
    const h = new Date(r.t - 6 * 3600e3).toISOString();
    filas.push([h.slice(0, 10), h.slice(11, 16), r.dia, r.turno, r.linea, r.modelo, r.falla, r.enfoque, r.foco, r.target, r.etiqueta, r.piezas.length,
      r.piezas.map(p => `${p.tipo}: ${p.serie}`).join('; '), r.dinero, r.nombre, r.num, r.papeleta]);
  });
  const s = filas.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + s], {type: 'text/csv;charset=utf-8'}));
  a.download = `mrb-${PER ? PER + 'dias' : 'todo'}${LIN ? '-' + LIN.toLowerCase() : ''}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

/* ---------- foto de la papeleta: cámara dentro de la hoja (medio tamaño), galería como respaldo ---------- */
async function abrirCam(){
  if(!navigator.mediaDevices?.getUserMedia){ $('camIn').click(); return; }
  try{
    STREAM = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}, width:{ideal:1280}}, audio:false});
    $('camVid').srcObject = STREAM; $('camBox').classList.remove('hide'); $('fBtns').classList.add('hide');
  }catch(err){ toast('No se pudo abrir la cámara. Revisa el permiso o usa Galería.'); }
}
function pararCam(){
  if(STREAM){ STREAM.getTracks().forEach(t => t.stop()); STREAM = null; }
  const v = $('camVid'); if(v) v.srcObject = null;
  $('camBox')?.classList.add('hide'); $('fBtns')?.classList.remove('hide');
}
async function capturarCam(){
  const v = $('camVid'); if(!v || !v.videoWidth) return;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92));
  pararCam();
  try{ F.fotoData = await comprimirImagen(new File([blob], 'papeleta.jpg', {type: 'image/jpeg'}), {max: 1400, kb: 260}); F.fotoT = Date.now(); F.papeletaId = ''; pintarPiezas(); }
  catch(err){ toast('No se pudo leer la foto'); }
}

/* ---------- hojas ---------- */
function abrirHoja(id){ $(id).hidden = false; }
function cerrarHoja(id){
  $(id).hidden = true; stopEscaner(); pararCam();
  if(id === 'shAdd' && F.editKey){ F = nuevoF(); OK_PREV = false; pintarForm(); pintarPiezas(); }
}
function stopEscaner(){ if(ACTIVO){ ACTIVO.parar(); ACTIVO = null; } }

function pintarTodo(){ pintarTablero(); }
async function cargar(){
  const r = await api('registros?meses=6');
  REG = r.registros; CAT = r.catalogo; $('btnCfg').hidden = !r.admin;
  pintarForm(); pintarTodo();
}

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const t = e.target, g = s => t.closest(s); let x;
  if(x = g('[data-cerrar]')){ cerrarHoja(x.dataset.cerrar); return; }
  if(t.classList && t.classList.contains('sheet')){ cerrarHoja(t.id); return; }
  if(g('#fabAdd')){ if(F.editKey){ F = nuevoF(); OK_PREV = false; pintarForm(); pintarPiezas(); } abrirHoja('shAdd'); return; }
  if(g('#btnComo')){ abrirHoja('shComo'); return; }
  if(g('#btnRef')){ const b = g('#btnRef'); b.disabled = true; try{ await cargar(); toast('Tablero actualizado'); }catch(err){ toast(err.message); } finally{ b.disabled = false; } return; }
  if(g('#btnXls')){ bajarExcel(); return; }
  if(x = g('[data-semsel]')){ SEMSEL = sumaDias(semSel(), +x.dataset.semsel); pintarTodo(); return; }
  if(x = g('[data-per]')){ const v = x.dataset.per; PER = v === 'sem' ? 'sem' : +v; pintarTodo(); return; }
  if(x = g('#btnCfg')){ pintarCfg(); $('optSin').checked = !!CAT?.opciones?.sinSerie; $('impMsg').textContent = ''; abrirHoja('shCfg'); return; }
  if(g('#cfgOk')) return guardarPrecios();
  if(g('#optOk')) return guardarOpcion();
  if(g('#impOk')) return importar();
  if(x = g('[data-vista]')){ VISTA = x.dataset.vista; pintarTodo(); return; }
  if(x = g('[data-linea]')){ F = nuevoF(); F.linea = x.dataset.linea; pintarForm(); return; }
  if(x = g('[data-modelo]')){ F.modelo = x.dataset.modelo; pintarForm(); return; }
  if(x = g('[data-falla]')){ F.falla = x.dataset.falla; F.enfoque = ''; F.foco = ''; F.target = ''; pintarForm(); return; }
  if(x = g('[data-enfoque]')){ F.enfoque = x.dataset.enfoque; F.target = F.enfoque === 'FF' ? '' : 'Mid Value'; pintarForm(); return; }
  if(x = g('[data-foco]')){ F.foco = x.dataset.foco; F.target = ''; pintarForm(); return; }
  if(x = g('[data-target]')){ F.target = x.dataset.target; pintarForm(); return; }
  if(x = g('[data-scan]')){ abrirEscaner(x.dataset.scan, +x.dataset.i); return; }
  if(x = g('[data-foto]')){ if(x.dataset.foto === 'cam') abrirCam(); else $('libIn').click(); return; }
  if(g('#camCap')) return capturarCam();
  if(g('#camNo')){ pararCam(); return; }
  if(g('#fQuitar')){ F.fotoData = ''; F.papeletaId = ''; pintarPiezas(); return; }
  if(x = g('[data-edit]')) return abrirEditar(x.dataset.edit);
  if(g('#fOk')) return enviar();
  if(x = g('[data-zoom]')) return abrirVisor(fotoUrl(x.dataset.zoom));
  if(x = g('[data-copiar]')) return copiar(x.dataset.copiar);
  if(g('#otroAdd')){ F.otros.push({tipo: '', qty: 1, ser: ['']}); pintarPiezas(); return; }
  if(x = g('[data-otrodel]')){ F.otros.splice(+x.dataset.otrodel, 1); if(!F.otros.length) F.usa.Otro = false; pintarPiezas(); pintarOk(); return; }
  if(x = g('[data-dia]')) return tip(e, x.dataset.dia);
});
document.addEventListener('change', e => {
  const s = e.target.closest('[data-pv]'); if(s){ PV[s.dataset.pv] = s.value; pintarPivote(periodo()); return; }
  if(e.target.id === 'linF'){ LIN = e.target.value; pintarTodo(); return; }
  if(e.target.dataset && e.target.dataset.otrotipo !== undefined){ F.otros[+e.target.dataset.otrotipo].tipo = e.target.value.trim(); return; }
  if(e.target.dataset && e.target.dataset.usa){ F.usa[e.target.dataset.usa] = e.target.checked; if(e.target.dataset.usa === 'Otro' && e.target.checked && !F.otros.length) F.otros.push({tipo: '', qty: 1, ser: ['']}); if(!e.target.checked) F.otros = []; pintarPiezas(); pintarOk(); return; }
  if(e.target.dataset && e.target.dataset.qty){ setQty(e.target.dataset.qty, e.target.value); pintarPiezas(); return; }
});
document.addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.k;
  if(k !== undefined && e.target.dataset.i !== undefined){ arrOf(k)[+e.target.dataset.i] = e.target.value.trim(); }
});
document.addEventListener('keydown', e => {
  if(e.key === 'Enter' && e.target.dataset && e.target.dataset.k !== undefined){ e.preventDefault(); avanzar(e.target); }
});
['camIn', 'libIn'].forEach(id => $(id).addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  try{ F.fotoData = await comprimirImagen(f, {max: 1400, kb: 260}); F.fotoT = Date.now(); F.papeletaId = ''; pintarPiezas(); }catch(err){ toast('No se pudo leer la foto'); }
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

(async () => {
  try{
    yo().then(y => { YO = y.yo; }).catch(() => {});
    await cargar();
    pintarForm(); pintarPiezas();
    track('vista', {ruta:'mrb', titulo:'MRB'});
  }catch(err){ document.querySelector('main').insertAdjacentHTML('afterbegin', `<div class="aviso">${esc(err.message)}</div>`); }
})();

/* ---------- configuración (solo admin): precios por pieza ---------- */
function pintarCfg(){
  const pr = CAT?.precio || {};
  $('cfgPrecios').innerHTML = (CAT?.tipos || []).map(t => `<label class="cf"><span>${esc(t)}</span><input type="number" min="0" step="0.01" inputmode="decimal" data-precio="${esc(t)}" value="${pr[t] ?? 0}"></label>`).join('');
}
async function guardarPrecios(){
  const precio = {}; document.querySelectorAll('[data-precio]').forEach(i => precio[i.dataset.precio] = +i.value || 0);
  try{ const r = await api('precios', {method:'POST', body: JSON.stringify({precio})}); CAT.precio = r.precio; cerrarHoja('shCfg'); toast('Precios guardados. Aplican a los registros nuevos.'); pintarTodo(); }
  catch(err){ toast(err.message); }
}
