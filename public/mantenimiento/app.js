/* Mantenimientos por estación.
   Inicio: todas las estaciones agrupadas por familia, con la fecha del último mantenimiento, la de vencimiento de la etiqueta y la del último backup
   (en rojo: mantenimiento de hace más de 3 semanas, etiqueta a 7 días o menos de vencer, backup de hace más de 4 meses).
   Estación (#e/<id>): checklist que se va marcando, "Terminar mantenimiento" (la etiqueta vence al mes), "Registrar backup", historial.
   Ingeniería edita el checklist con pasos, notas y fotos (cámara o galería). Datos en /api/mant/* (netlify/lib/mant.mts). */
import {track, yo, toast} from '/shared/cuenta.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function api(path, opt = {}){
  const r = await fetch('/api/mant/' + path, {credentials:'same-origin', ...opt, headers:{'content-type':'application/json'}});
  if(r.status === 401){ location.href = '/login/?next=' + encodeURIComponent(location.pathname + location.hash); throw new Error('Sesión vencida'); }
  const j = await r.json().catch(() => ({})); if(!r.ok) throw new Error(j.error || 'Error'); return j;
}
const fotoUrl = id => `/api/foto/${encodeURIComponent(id)}`;

/* familias (color del icono) y estaciones en el orden de Diego */
const FAM = {
  scorpion:{n:'Scorpion', c:'#2F6BFF'},
  ms:{n:'Moose / Scorpion', c:'linear-gradient(135deg,#F08C00 0 50%,#2F6BFF 50% 100%)'},
  moose:{n:'Moose', c:'#F08C00'},
  gecko:{n:'Gecko', c:'#8B5CF6'},
  elk:{n:'ELK', c:'#12A594'},
  infurrow:{n:'Infurrow', c:'#8A8A90'},
  kasalis:{n:'Kasalis (dispensado y alineación)', c:'#FF7F66'},
};
const EST = [
  ['front-assy-scorpion','Front Assy Scorpion','scorpion'], ['final-assy-scorpion','Final Assy Scorpion','scorpion'],
  ['lens-adapter-moose-scorpion','Lens Adapter Moose/Scorpion','ms'], ['back-assy-moose-scorpion','Back Assy Moose/Scorpion','ms'],
  ['front-assy-moose','Front Assy Moose','moose'], ['final-assy-moose','Final Assy Moose','moose'], ['brackets-assy-moose','Brackets Assy Moose','moose'],
  ['lens-adapter-gecko','Lens Adapter Gecko','gecko'], ['ampseal-attach-gecko','Ampseal Attach Gecko','gecko'], ['bottom-attach-gecko','Bottom Attach Gecko','gecko'],
  ['leds-attach-gecko','Leds Attach Gecko','gecko'], ['moisture-absorber-gecko','Moisture Absorber Attach Gecko','gecko'], ['final-assy-gecko','Final Assy Gecko','gecko'],
  ['cartridge-attach-gecko','Cartridge Attach Gecko','gecko'], ['gasket-attach-gecko','Gasket Attach Gecko','gecko'],
  ['lens-adapter-elk','Lens Adapter ELK','elk'], ['front-assy-elk','Front Assy ELK','elk'], ['final-assy-elk','Final Assy ELK','elk'],
  ['housing-attach-infurrow','Housing Attach Infurrow / ST4','infurrow'], ['camera-attach-infurrow','Camera Attach Infurrow / ST6','infurrow'], ['brackets-assy-infurrow','Brackets Assy Infurrow','infurrow'],
  ['dispensing-alignment-1','Dispensing and alignment 1','kasalis'], ['dispensing-alignment-2','Dispensing and alignment 2','kasalis'],
  ['dogbone-scorpion','Dogbone Scorpion','scorpion'],
];
const est = id => EST.find(e => e[0] === id);
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>';
const icono = fam => `<span class="ic" style="background:${FAM[fam].c}">${ICON}</span>`;

/* fechas y reglas de color */
const DIA = 864e5;
const f = t => t ? new Date(t).toLocaleDateString('es-MX', {day:'numeric', month:'short', timeZone:'America/Chihuahua'}) : '—';
const fAnio = t => t ? new Date(t).toLocaleDateString('es-MX', {day:'numeric', month:'short', year:'numeric', timeZone:'America/Chihuahua'}) : '—';
const hace = t => { const d = Math.floor((Date.now() - t) / DIA); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
const faltan = t => { const d = Math.ceil((t - Date.now()) / DIA); return d < 0 ? `venció hace ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'vence hoy' : `faltan ${d} día${d === 1 ? '' : 's'}`; };
const malMant = e => !e.ultimo || Date.now() - e.ultimo.t > 21 * DIA;          // más de 3 semanas
const malEtiq = e => !e.etiqueta || e.etiqueta - Date.now() <= 7 * DIA;        // a 7 días o menos de vencer (o vencida)
const malBack = e => !e.backup || Date.now() - e.backup.t > 122 * DIA;         // más de 4 meses

let ESTADO = null, EDITOR = false;

/* ---------- inicio ---------- */
async function vInicio(){
  if(!ESTADO){ const r = await api('estado'); ESTADO = Object.fromEntries(r.estaciones.map(e => [e.id, e])); EDITOR = r.editor; }
  const conMal = EST.filter(([id]) => { const e = ESTADO[id] || {}; return malMant(e) || malEtiq(e) || malBack(e); }).length;
  let h = `<div class="top"><h1>Mantenimientos<small>Checklist por estación, etiqueta y backup</small></h1><button class="round" data-theme-toggle></button></div>
    <div class="resumen"><span>${EST.length} estaciones</span>${conMal ? `<span class="mal">● ${conMal} con algo pendiente</span>` : '<span>✓ Todo al día</span>'}</div>`;
  const fams = [...new Set(EST.map(e => e[2]))];
  for(const fam of fams){
    h += `<h3 class="fam" style="--c:${FAM[fam].c.startsWith('linear') ? '#F08C00' : FAM[fam].c}"><i style="background:${FAM[fam].c}"></i>${esc(FAM[fam].n)}</h3><div class="lista">`;
    for(const [id, n] of EST.filter(e => e[2] === fam)){
      const e = ESTADO[id] || {};
      h += `<a class="est" href="#e/${id}">${icono(fam)}<span><b>${esc(n)}</b><small>${e.pasos ? `${e.pasos} tareas` : 'Sin checklist todavía'}</small></span>
        <span class="fechas"><span class="${malMant(e) ? 'rojo' : ''}">Mant. <em>${e.ultimo ? f(e.ultimo.t) : '—'}</em></span>
        <span class="${malEtiq(e) ? 'rojo' : ''}">Etiqueta <em>${e.etiqueta ? f(e.etiqueta) : '—'}</em></span>
        <span class="${malBack(e) ? 'rojo' : ''}">Backup <em>${e.backup ? f(e.backup.t) : '—'}</em></span></span></a>`;
    }
    h += `</div>`;
  }
  h += `<p class="faint" style="font-size:12.5px;margin:16px 4px 0">En rojo: mantenimiento de hace más de 3 semanas · etiqueta a 7 días o menos de vencer (vence al mes del mantenimiento) · backup de hace más de 4 meses.</p>`;
  return h;
}

/* ---------- estación ---------- */
let D = null, ID = null, CHK = new Set();
const llaveChk = () => `jd_mant_${ID}_${D?.checklist?.act || ''}`;
function guardarChk(){ try{ localStorage.setItem(llaveChk(), JSON.stringify([...CHK])); }catch(e){} }
function leerChk(){ try{ CHK = new Set(JSON.parse(localStorage.getItem(llaveChk()) || '[]')); }catch(e){ CHK = new Set(); } }
async function vEstacion(id){
  const e0 = est(id); if(!e0) return vInicio();
  ID = id; D = await api('est/' + id); EDITOR = D.editor; leerChk();
  const [, n, fam] = e0, bl = D.checklist?.bloques || [];
  const pasos = bl.map((b, i) => [b, i]).filter(([b]) => b.t === 'paso'), hechos = pasos.filter(([, i]) => CHK.has(i)).length;
  let k = 0;
  const lista = bl.map((b, i) => b.t === 'paso' ? `<div class="paso${CHK.has(i) ? ' hecho' : ''}" data-ck="${i}"><span class="bx">✓</span><div><span class="n">Tarea ${++k}</span><div class="tx">${esc(b.txt)}</div></div></div>`
    : b.t === 'nota' ? `<div class="nota">${esc(b.txt)}</div>`
    : `<figure class="fg"><img loading="lazy" src="${fotoUrl(b.foto)}" alt="" data-zoom="${esc(b.foto)}">${b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : ''}</figure>`).join('');
  const s = {ultimo: D.ultimo, etiqueta: D.etiqueta, backup: D.backup};
  return `<div class="top"><button class="round" data-go="" aria-label="Regresar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg></button><h1 style="font-size:21px">${esc(n)}<small>${esc(FAM[fam].n)}</small></h1>${EDITOR ? '<button class="btn" data-editar>✎ Editar</button>' : ''}</div>
    <div class="tiles">
      <div class="tile ${malMant(s) ? 'rojo' : ''}"><span>Último mant.</span><b>${s.ultimo ? f(s.ultimo.t) : '—'}</b><small>${s.ultimo ? hace(s.ultimo.t) + ' · ' + esc(s.ultimo.nombre) : 'sin registro'}</small></div>
      <div class="tile ${malEtiq(s) ? 'rojo' : ''}"><span>Etiqueta vence</span><b>${s.etiqueta ? f(s.etiqueta) : '—'}</b><small>${s.etiqueta ? faltan(s.etiqueta) : 'sin etiqueta'}</small></div>
      <div class="tile ${malBack(s) ? 'rojo' : ''}"><span>Último backup</span><b>${s.backup ? f(s.backup.t) : '—'}</b><small>${s.backup ? hace(s.backup.t) : 'sin registro'}</small></div>
    </div>
    ${pasos.length ? `<div class="prog"><span>${hechos} de ${pasos.length}</span><span class="bar"><i style="width:${pasos.length ? hechos / pasos.length * 100 : 0}%"></i></span>${hechos ? '<button class="chip" data-limpiar>Desmarcar</button>' : ''}</div>` : ''}
    ${bl.length ? `<div class="ck">${lista}</div>` : `<div class="vacio">Todavía no hay checklist para esta estación.${EDITOR ? '<button class="btn dk" data-editar>＋ Crear checklist</button>' : '<span style="font-size:13px">Ingeniería lo va a agregar.</span>'}</div>`}
    <div class="acciones"><button class="btn dk" data-terminar>✓ Terminar mantenimiento</button><button class="btn" data-backup>💾 Registrar backup de hoy</button></div>
    ${D.checklist?.act ? `<p class="faint" style="font-size:12px;margin:10px 4px 0">Checklist actualizado por ${esc(D.checklist.por)} el ${fAnio(D.checklist.act)}</p>` : ''}
    <h3 class="lb">Historial</h3><div class="hist">${(D.historial || []).map(x => `<div><b>${x.tipo === 'mant' ? `✓ Mantenimiento (${x.hechos}/${x.total})` : x.tipo === 'backup' ? '💾 Backup' : '✎ Checklist editado'}${x.nota ? ' · ' + esc(x.nota) : ''}</b><span>${esc(x.nombre)} · ${fAnio(x.t)}</span></div>`).join('') || '<div><span>Sin registros todavía.</span></div>'}</div>`;
}

/* ---------- editor del checklist ---------- */
let ED = null, kk = 0;
function editar(){
  ED = (D.checklist?.bloques || []).map(b => ({k: ++kk, ...b}));
  if(!ED.length) ED.push({k: ++kk, t:'paso', txt:''});
  document.body.classList.add('editing'); $('addbar').hidden = false; pintarEditor();
}
function salirEditor(){ ED = null; document.body.classList.remove('editing'); $('addbar').hidden = true; }
function pintarEditor(){
  const [, n] = est(ID); let k = 0;
  $('out').innerHTML = `<div class="top"><button class="btn" data-cancelar>Cancelar</button><h1 style="font-size:18px">Checklist<small>${esc(n)}</small></h1><button class="btn dk" data-guardar>Guardar</button></div>
    <div class="faint" style="font-size:13px;margin:0 4px 12px">Cada <b>tarea</b> es algo que se marca con ✓. Las <b>notas</b> y <b>fotos</b> son para explicar.</div>
    ${ED.map((b, i) => `<div class="blk ${b.t === 'nota' ? 'nota2' : ''}" data-k="${b.k}"><div class="bh"><span class="btag">${b.t === 'paso' ? 'Tarea ' + (++k) : b.t === 'nota' ? 'Nota' : 'Foto'}</span>${b.t !== 'foto' ? `<button class="chip" data-tg>${b.t === 'paso' ? 'Hacer nota' : 'Hacer tarea'}</button>` : ''}
      <div class="bact"><button data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button data-mv="1" ${i === ED.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button data-del aria-label="Borrar">🗑</button></div></div>
      ${b.t === 'foto' ? `<img src="${b.prev || fotoUrl(b.foto)}" alt="">${b.sub ? `<div class="up">${b.sub === 'error' ? 'No se subió · <button class="chip" data-retry>Reintentar</button>' : 'Subiendo…'}</div>` : ''}<input data-cap placeholder="Pie de foto (opcional)" value="${esc(b.cap || '')}">`
        : `<textarea data-txt rows="2" placeholder="${b.t === 'paso' ? 'Qué se hace: ej. Limpiar los pogos con alcohol isopropílico' : 'Algo importante: cuidado, valor, herramienta…'}">${esc(b.txt || '')}</textarea>`}</div>`).join('')}
    <div class="err" id="eErr"></div>`;
  $('out').querySelectorAll('textarea').forEach(crecer);
}
const crecer = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
const bloque = el => { const w = el.closest('[data-k]'); return w && ED.find(b => b.k === +w.dataset.k); };
async function comprimir(file){
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); return c.toDataURL('image/jpeg', .72);
}
async function subir(b){
  b.sub = 'subiendo'; pintarEditor();
  try{ const r = await fetch('/api/foto', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({foto: b.prev})}); const j = await r.json(); if(!r.ok) throw new Error(j.error); b.foto = j.id; b.sub = null; }
  catch(e){ b.sub = 'error'; }
  if(ED) pintarEditor();
}
async function guardar(){
  if(ED.some(b => b.sub === 'subiendo')) return $('eErr').textContent = 'Espera a que terminen de subir las fotos.';
  if(ED.some(b => b.sub === 'error')) return $('eErr').textContent = 'Hay fotos que no se subieron: reintenta o bórralas.';
  const bloques = ED.map(({t, txt, foto, cap}) => t === 'foto' ? {t, foto, cap} : {t, txt: (txt || '').trim()}).filter(b => b.t === 'foto' ? b.foto : b.txt);
  try{ await api('checklist/' + ID, {method:'POST', body: JSON.stringify({bloques})}); salirEditor(); ESTADO = null; toast('Checklist guardado: ya lo ve todo mundo'); ruta(); }
  catch(err){ $('eErr').textContent = err.message; }
}

/* ---------- eventos ---------- */
function verFoto(src){ const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:96;background:rgba(0,0,0,.94);display:grid;place-items:center;padding:16px'; d.innerHTML = `<img src="${src}" style="max-width:100%;max-height:100%;border-radius:10px">`; d.onclick = () => d.remove(); document.body.appendChild(d); }
$('out').addEventListener('click', async e => {
  const t = e.target, g = s => t.closest(s); let x;
  if(ED){
    if(g('[data-cancelar]')){ if(confirm('¿Salir sin guardar los cambios del checklist?')){ salirEditor(); ruta(); } return; }
    if(g('[data-guardar]')) return guardar();
    const b = bloque(t); if(!b) return; const i = ED.indexOf(b);
    if(x = g('[data-mv]')){ const j = i + +x.dataset.mv; [ED[i], ED[j]] = [ED[j], ED[i]]; return pintarEditor(); }
    if(g('[data-tg]')){ b.t = b.t === 'paso' ? 'nota' : 'paso'; return pintarEditor(); }
    if(g('[data-retry]')) return subir(b);
    if(x = g('[data-del]')){ const vacio = b.t !== 'foto' && !(b.txt || '').trim();
      if(!vacio && !x.classList.contains('sure')){ x.classList.add('sure'); x.textContent = '¿Borrar?'; setTimeout(() => { if(x.isConnected){ x.classList.remove('sure'); x.textContent = '🗑'; } }, 3000); return; }
      ED.splice(i, 1); return pintarEditor(); }
    return;
  }
  if(x = g('[data-go]')){ location.hash = x.dataset.go; return; }
  if(x = g('[data-ck]')){ const i = +x.dataset.ck; CHK.has(i) ? CHK.delete(i) : CHK.add(i); guardarChk(); x.classList.toggle('hecho', CHK.has(i));
    const tot = $('out').querySelectorAll('[data-ck]').length, h = CHK.size; const p = $('out').querySelector('.prog');
    if(p){ p.querySelector('span').textContent = `${h} de ${tot}`; p.querySelector('.bar i').style.width = (h / tot * 100) + '%'; } return; }
  if(g('[data-limpiar]')){ CHK = new Set(); guardarChk(); ruta(); return; }
  if(x = g('[data-zoom]')) return verFoto(fotoUrl(x.dataset.zoom));
  if(g('[data-editar]')) return editar();
  if(x = g('[data-terminar]')){
    const tot = (D.checklist?.bloques || []).filter(b => b.t === 'paso').length, h = CHK.size;
    let nota = '';
    if(tot && h < tot){ nota = prompt(`Faltan ${tot - h} de ${tot} tareas. ¿Por qué se termina así? (se guarda como nota)`); if(nota === null) return; }
    else if(!confirm('¿Terminar el mantenimiento? La etiqueta vencerá en un mes.')) return;
    x.disabled = true;
    try{ const r = await api('realizar/' + ID, {method:'POST', body: JSON.stringify({hechos: h, nota})}); CHK = new Set(); guardarChk(); ESTADO = null; toast(`Mantenimiento registrado · etiqueta vence ${f(r.etiqueta)}`); track('mant', {ruta:'mantenimiento/' + ID}); ruta(); }
    catch(err){ alert(err.message); x.disabled = false; } return;
  }
  if(x = g('[data-backup]')){
    if(!confirm('¿Registrar que hoy se hizo el backup de esta estación?')) return;
    try{ await api('backup/' + ID, {method:'POST', body: '{}'}); ESTADO = null; toast('Backup registrado'); ruta(); }catch(err){ alert(err.message); } return;
  }
});
$('out').addEventListener('input', e => {
  if(!ED) return; const b = bloque(e.target); if(!b) return;
  if(e.target.matches('[data-txt]')){ b.txt = e.target.value; crecer(e.target); }
  if(e.target.matches('[data-cap]')) b.cap = e.target.value;
});
$('addbar').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if(!b) return;
  if(b.dataset.add === 'txt'){ ED.push({k: ++kk, t:'paso', txt:''}); pintarEditor(); const ts = $('out').querySelectorAll('textarea'); const tl = ts[ts.length - 1]; tl && (tl.focus(), tl.scrollIntoView({block:'center', behavior:'smooth'})); }
  else $(b.dataset.add === 'cam' ? 'camIn' : 'libIn').click();
});
['camIn', 'libIn'].forEach(id => $(id).addEventListener('change', async e => {
  const fs = [...e.target.files]; e.target.value = '';
  for(const file of fs){ try{ const b = {k: ++kk, t:'foto', prev: await comprimir(file), cap:''}; ED.push(b); subir(b); }catch(err){ toast('No se pudo leer una foto'); } }
}));
addEventListener('beforeunload', e => { if(ED){ e.preventDefault(); e.returnValue = ''; } });

async function ruta(){
  if(ED) return;
  const h = decodeURIComponent(location.hash.slice(1));
  try{
    $('out').innerHTML = h.startsWith('e/') ? await vEstacion(h.slice(2)) : await vInicio();
    window.JDTheme?.paint?.();
  }catch(err){ $('out').innerHTML = `<div class="vacio">${esc(err.message)}</div>`; }
  window.scrollTo(0, 0);
  track('vista', {ruta:'mantenimiento/' + (h || 'inicio'), titulo: h.startsWith('e/') ? 'Mant. ' + (est(h.slice(2))?.[1] || '') : 'Mantenimientos'});
}
addEventListener('hashchange', ruta);
yo().catch(() => {});
ruta();
