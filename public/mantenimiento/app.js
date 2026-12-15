/* Mantenimientos por estación.
   Inicio: estaciones por familia (Kasalis, Gecko, luego las demás), con fechas de último mantenimiento, etiqueta y backup
   (en rojo: mantenimiento de hace más de 3 semanas, etiqueta a 7 días o menos de vencer, backup de hace más de 4 meses).
   Estación: flujo paso a paso, como la resolución de fallas: un paso a la vez, "✓ Hecho" avanza al siguiente.
   Ingeniería edita el checklist (pasos, notas, fotos y clips de video que se reproducen en bucle).
   Datos en /api/mant/* (netlify/lib/mant.mts). */
import {track, yo, toast} from '/shared/cuenta.js';
import {comprimirImagen, comprimirVideo} from '/shared/comprimir.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function api(path, opt = {}){
  const r = await fetch('/api/mant/' + path, {credentials:'same-origin', ...opt, headers:{'content-type':'application/json'}});
  if(r.status === 401){ location.href = '/login/?next=' + encodeURIComponent(location.pathname + location.hash); throw new Error('Sesión vencida'); }
  const j = await r.json().catch(() => ({})); if(!r.ok) throw new Error(j.error || 'Error'); return j;
}
const fotoUrl = id => `/api/foto/${encodeURIComponent(id)}`;

/* familias (color del icono); el orden de aparición es el de ORDEN_FAM */
const FAM = {
  kasalis:{n:'Kasalis (dispensado y alineación)', c:'#FF7F66'},
  gecko:{n:'Gecko', c:'#8B5CF6'},
  scorpion:{n:'Scorpion', c:'#2F6BFF'},
  ms:{n:'Moose / Scorpion', c:'linear-gradient(135deg,#F08C00 0 50%,#2F6BFF 50% 100%)'},
  moose:{n:'Moose', c:'#F08C00'},
  elk:{n:'ELK', c:'#12A594'},
  infurrow:{n:'Infurrow', c:'#8A8A90'},
};
const ORDEN_FAM = ['kasalis', 'gecko', 'scorpion', 'ms', 'moose', 'elk', 'infurrow'];
import {EST} from '/shared/estaciones.js';
const est = id => EST.find(e => e[0] === id);
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>';
const icono = fam => `<span class="ic" style="background:${FAM[fam].c}">${ICON}</span>`;

/* fechas y reglas de color (hora de la planta, UTC-6) */
const DIA = 864e5;
const f = t => t ? new Date(t).toLocaleDateString('es-MX', {day:'numeric', month:'short', timeZone:'America/Chihuahua'}) : '—';
const fAnio = t => t ? new Date(t).toLocaleDateString('es-MX', {day:'numeric', month:'short', year:'numeric', timeZone:'America/Chihuahua'}) : '—';
const hace = t => { const d = Math.floor((Date.now() - t) / DIA); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
const faltan = t => { const d = Math.ceil((t - Date.now()) / DIA); return d < 0 ? `venció hace ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'vence hoy' : `faltan ${d} día${d === 1 ? '' : 's'}`; };
const isoDe = t => new Date(t - 6 * 3600e3).toISOString().slice(0, 10);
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
  for(const fam of ORDEN_FAM.filter(x => EST.some(e => e[2] === x))){
    h += `<h3 class="fam" style="--c:${FAM[fam].c.startsWith('linear') ? '#F08C00' : FAM[fam].c}"><i style="background:${FAM[fam].c}"></i>${esc(FAM[fam].n)}</h3><div class="lista">`;
    for(const [id, n] of EST.filter(e => e[2] === fam)){
      const e = ESTADO[id] || {};
      h += `<a class="est" href="#e/${id}">${icono(fam)}<span><b>${esc(n)}</b><small>${e.pasos ? `${e.pasos} pasos` : 'Sin checklist todavía'}</small></span>
        <span class="fechas"><span class="${malMant(e) ? 'rojo' : ''}">Mant. <em>${e.ultimo ? f(e.ultimo.t) : '—'}</em></span>
        <span class="${malEtiq(e) ? 'rojo' : ''}">Etiqueta <em>${e.etiqueta ? f(e.etiqueta) : '—'}</em></span>
        <span class="${malBack(e) ? 'rojo' : ''}">Backup <em>${e.backup ? f(e.backup.t) : '—'}</em></span></span></a>`;
    }
    h += `</div>`;
  }
  h += `<p class="faint" style="font-size:12.5px;margin:16px 4px 0">En rojo: mantenimiento de hace más de 3 semanas · etiqueta a 7 días o menos de vencer · backup de hace más de 4 meses.</p>`;
  return h;
}

/* ---------- estación: flujo paso a paso ---------- */
let D = null, ID = null, CHK = new Set(), CUR = 0, GO = false, NFOTO = null, NVID = false;
const llaveGo = () => `jd_mant_go_${ID}_${D?.checklist?.act || ''}`;
function guardarGo(){ try{ localStorage.setItem(llaveGo(), GO ? '1' : ''); }catch(e){} }
function leerGo(){ try{ GO = localStorage.getItem(llaveGo()) === '1'; }catch(e){ GO = false; } }
const llaveChk = () => `jd_mant_${ID}_${D?.checklist?.act || ''}`;
const llaveCur = () => `jd_mant_cur_${ID}_${D?.checklist?.act || ''}`;
function guardarChk(){ try{ localStorage.setItem(llaveChk(), JSON.stringify([...CHK])); }catch(e){} }
function leerChk(){ try{ CHK = new Set(JSON.parse(localStorage.getItem(llaveChk()) || '[]')); }catch(e){ CHK = new Set(); } }
function guardarCur(){ try{ localStorage.setItem(llaveCur(), String(CUR)); }catch(e){} }
function leerCur(){ try{ CUR = +localStorage.getItem(llaveCur()) || 0; }catch(e){ CUR = 0; } }
/* pasos: cada "paso" arranca un paso y se lleva sus notas y fotos hasta el siguiente; lo de antes del primero es la introducción */
function pasosDe(bl){
  const pasos = [], intro = []; let cur = null;
  let nv = 0; bl.forEach(b => { b.vn = b.t === 'foto' && b.video ? ++nv : 0; });   /* número de video según el orden del flujo */
  bl.forEach((b, i) => { if(b.t === 'paso'){ cur = {i, b, extras: []}; pasos.push(cur); } else (cur ? cur.extras : intro).push({b, i}); });
  return {pasos, intro};
}
function bloqueHTML({b}){
  if(b.t === 'nota') return `<div class="nota">${esc(b.txt)}</div>`;
  const media = b.video
    ? `<video class="vloop" data-pausa src="${fotoUrl(b.foto)}" autoplay muted loop playsinline preload="auto"></video>`
    : `<img loading="lazy" src="${fotoUrl(b.foto)}" alt="" data-zoom="${esc(b.foto)}">`;
  const num = b.vn ? `<span class="vnum" aria-label="Video ${b.vn}">${b.vn}</span>` : '';
  return `<figure class="fg"><div class="fgw">${num}${media}</div>${b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : ''}</figure>`;
}
/* notas van en su lista; fotos y videos van en una fila (2 o 3 lado a lado; más de 3 se deslizan) */
function mediosHTML(extras){
  const notas = extras.filter(x => x.b.t === 'nota'), med = extras.filter(x => x.b.t !== 'nota'), n = med.length;
  return notas.map(bloqueHTML).join('') + (n ? `<div class="medios ${n > 3 ? 'many' : 'n' + n}">${med.map(bloqueHTML).join('')}</div>` : '');
}
function htmlEst(){
  const [, n, fam] = est(ID), bl = D.checklist?.bloques || [];
  const {pasos, intro} = pasosDe(bl);
  const total = pasos.length, hechos = pasos.filter(p => CHK.has(p.i)).length;
  CUR = Math.min(Math.max(0, CUR), Math.max(0, total - 1));
  const s = {ultimo: D.ultimo, etiqueta: D.etiqueta, backup: D.backup};
  let cuerpo;
  if(!bl.length) cuerpo = `<div class="vacio">Todavía no hay checklist para esta estación.${EDITOR ? '<button class="btn dk" data-editar>＋ Crear checklist</button>' : '<span style="font-size:13px">Ingeniería lo va a agregar.</span>'}</div>`;
  else if(!total) cuerpo = intro.map(bloqueHTML).join('');
  else if(!GO){
    cuerpo = `${intro.length ? `<div class="intro">${intro.map(bloqueHTML).join('')}</div>` : ''}
      <div class="prog"><span>${hechos} de ${total}</span><span class="bar"><i style="width:${hechos / total * 100}%"></i></span></div>
      <div class="inicio-m"><b>${total} pasos</b><span>Toca iniciar y avanza paso por paso, como en el metro. Cada paso puede tener fotos y videos.</span><button class="btn dk big" data-iniciar>▶ Iniciar mantenimiento</button></div>
      <h3 class="lb">Pasos</h3>
      <div class="ck">${pasos.map((q, k) => `<div class="paso ${CHK.has(q.i) ? 'hecho' : ''}" data-goto="${k}"><span class="bx">${CHK.has(q.i) ? '✓' : k + 1}</span><div><span class="n">Paso ${k + 1}</span><div class="tx">${esc(q.b.txt)}</div></div></div>`).join('')}</div>`;
  }
  else {
    const p = pasos[CUR], listo = CHK.has(p.i);
    cuerpo = `${intro.length ? `<div class="intro">${intro.map(bloqueHTML).join('')}</div>` : ''}
      <div class="prog"><span>${hechos} de ${total}</span><span class="bar"><i style="width:${hechos / total * 100}%"></i></span></div>
      <div class="metro" aria-label="Pasos">${pasos.map((q, k) => `<button class="mp ${CHK.has(q.i) ? 'ok' : ''} ${k === CUR ? 'on' : ''}" data-goto="${k}" aria-label="Paso ${k + 1}">${CHK.has(q.i) ? '✓' : k + 1}</button>`).join('')}</div>
      <div class="stepcard ${listo ? 'hecho' : ''}">
        <div class="sn">Paso ${CUR + 1} de ${total}${listo ? ' · ✓ hecho' : ''}</div>
        <div class="stx">${esc(p.b.txt)}</div>
        ${mediosHTML(p.extras)}
        <div class="btnrow">
          <button class="btn" data-prev ${CUR === 0 ? 'disabled' : ''}>← Anterior</button>
          ${listo ? '<button class="btn" data-desmarcar>Desmarcar</button>' : '<button class="btn ok" data-hecho>✓ Hecho</button>'}
          <button class="btn" data-next ${CUR >= total - 1 ? 'disabled' : ''}>Siguiente →</button>
        </div>
      </div>
      ${hechos === total ? '<div class="listo">✓ Todos los pasos están listos. Ya puedes terminar el mantenimiento.</div>' : ''}
      <h3 class="lb">Todos los pasos</h3>
      <div class="ck">${pasos.map((q, k) => `<div class="paso ${CHK.has(q.i) ? 'hecho' : ''} ${k === CUR ? 'actual' : ''}" data-goto="${k}"><span class="bx">${CHK.has(q.i) ? '✓' : k + 1}</span><div><span class="n">Paso ${k + 1}</span><div class="tx">${esc(q.b.txt)}</div></div></div>`).join('')}</div>`;
  }
  return `<div class="top"><button class="round" data-volver aria-label="Regresar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg></button><h1 style="font-size:21px">${esc(n)}<small>${esc(FAM[fam].n)}</small></h1>${EDITOR ? '<button class="btn" data-editar>✎ Editar</button>' : ''}</div>
    <div class="tiles">
      <div class="tile ${malMant(s) ? 'rojo' : ''}"><span>Último mant.</span><b>${s.ultimo ? f(s.ultimo.t) : '—'}</b><small>${s.ultimo ? hace(s.ultimo.t) + ' · ' + esc(s.ultimo.nombre) : 'sin registro'}</small></div>
      <button class="tile tbtn ${malEtiq(s) ? 'rojo' : ''}" data-etiq><span>Etiqueta vence ✎</span><b>${s.etiqueta ? f(s.etiqueta) : '—'}</b><small>${s.etiqueta ? faltan(s.etiqueta) : 'toca para poner la fecha'}</small></button>
      <div class="tile ${malBack(s) ? 'rojo' : ''}"><span>Último backup</span><b>${s.backup ? f(s.backup.t) : '—'}</b><small>${s.backup ? hace(s.backup.t) : 'sin registro'}</small></div>
    </div>
    ${cuerpo}
    <h3 class="lb">Notas y fotos del mantenimiento</h3>
    <div class="notasec">
      <textarea id="nTxt" rows="2" placeholder="Qué se encontró, cambios, pendientes…"></textarea>
      <div class="nfila"><label class="btn"><input type="file" id="nFoto" accept="image/*,video/*" hidden>📷 Foto o video</label>${NFOTO ? (NVID ? `<video class="nprev" src="${NFOTO}" muted loop autoplay playsinline></video>` : `<img class="nprev" src="${NFOTO}" alt="">`) + '<button class="chip" data-nofoto>Quitar</button>' : ''}<button class="btn dk" data-nota>Guardar nota</button></div>
      <div class="err" id="nErr"></div>
    </div>
    <div class="acciones">${total && hechos === total
      ? '<button class="btn dk" data-terminar>✓ Terminar mantenimiento</button>'
      : `<button class="btn" data-terminar>${total ? `Terminar con ${total - hechos} paso${total - hechos === 1 ? '' : 's'} sin hacer` : 'Terminar mantenimiento'}</button>`}
      <button class="btn" data-backup>💾 Registrar backup</button></div>
    ${D.checklist?.plantilla ? '<p class="faint" style="font-size:12.5px;margin:10px 4px 0">Rutina base de Gecko (de Diego). Al guardar un checklist propio, reemplaza esta.</p>' : ''}
    ${D.checklist?.act ? `<p class="faint" style="font-size:12px;margin:10px 4px 0">Checklist actualizado por ${esc(D.checklist.por)} el ${fAnio(D.checklist.act)}</p>` : ''}
    <h3 class="lb">Historial</h3><div class="hist">${(D.historial || []).map(x => `<div>${x.tipo === 'nota' && x.foto ? (x.video ? `<video class="hfoto vloop" src="${fotoUrl(x.foto)}" muted loop autoplay playsinline></video>` : `<img class="hfoto" src="${fotoUrl(x.foto)}" alt="" data-zoom="${esc(x.foto)}">`) : ''}<b>${x.tipo === 'nota' ? '📝 ' + esc(x.txt || 'Foto') : x.tipo === 'mant' ? `✓ Mantenimiento (${x.hechos}/${x.total})` : x.tipo === 'backup' ? '💾 Backup' : x.tipo === 'etiqueta' ? `🏷 Etiqueta: vence ${x.fecha}` : '✎ Checklist editado'}${x.nota ? ' · ' + esc(x.nota) : ''}</b><span>${esc(x.nombre)} · ${fAnio(x.t)}</span></div>`).join('') || '<div><span>Sin registros todavía.</span></div>'}</div>`;
}
/* botón de "ver videos en orden" (solo si el checklist tiene videos) */
function secBar(){
  return (D.checklist?.bloques || []).some(b => b.t === 'foto' && b.video) ? `<div class="secbar"><button type="button" class="btn dk" data-secuencia>▶ Ver los videos en orden</button></div>` : '';
}
/* reproduce todos los videos del checklist uno tras otro, en el orden del flujo; al acabar, "Volver a reproducir" los deja en bucle */
function abrirSecuencia(){
  const vs = (D.checklist?.bloques || []).filter(b => b.t === 'foto' && b.video);
  if(!vs.length) return;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:95;background:#000;color:#fff;display:grid;grid-template-rows:auto minmax(0,1fr) auto';
  d.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px"><b class="sl" style="font-size:15px"></b><button type="button" data-cerrar aria-label="Cerrar" style="width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,.9);font-size:20px;font-weight:800;color:#111">✕</button></div>
    <div style="display:grid;place-items:center;min-height:0;padding:0 12px"><video playsinline muted autoplay style="max-width:100%;max-height:100%;border-radius:14px"></video></div>
    <div style="padding:12px 14px calc(18px + env(safe-area-inset-bottom));text-align:center"><div class="cp" style="font-size:14px;min-height:20px;margin-bottom:10px;color:#ddd"></div><button type="button" class="btn big" data-bucle hidden style="background:#fff;color:#111;border-color:#fff">↻ Volver a reproducir (en bucle)</button></div>`;
  const v = d.querySelector('video'), sl = d.querySelector('.sl'), cp = d.querySelector('.cp'), re = d.querySelector('[data-bucle]');
  const poner = (k, bucle) => { const b = vs[k]; sl.textContent = `Video ${b.vn} · ${k + 1} de ${vs.length}`; cp.textContent = b.cap || ''; v.loop = !!bucle; re.hidden = true;
    v.src = fotoUrl(b.foto); v.play().catch(() => {}); };
  let k = 0;
  v.addEventListener('ended', () => { if(v.loop) return; if(k < vs.length - 1){ k++; poner(k, false); } else { re.hidden = false; } });
  re.onclick = () => { k = 0; poner(0, true); };
  d.addEventListener('click', e => { if(e.target.closest('[data-cerrar]')){ v.pause(); d.remove(); } });
  document.body.appendChild(d);
  poner(0, false);
}
function repintar(){ $('out').innerHTML = htmlEst() + secBar(); guardarCur(); }
async function vEstacion(id){
  if(!est(id)) return vInicio();
  ID = id; D = await api('est/' + id); EDITOR = D.editor; leerChk(); leerCur(); leerGo();
  return htmlEst() + secBar();
}
/* siguiente paso sin hacer, a partir del actual (y si no hay, desde el principio) */
function siguienteSinHacer(pasos, k){
  for(let j = k + 1; j < pasos.length; j++) if(!CHK.has(pasos[j].i)) return j;
  for(let j = 0; j < pasos.length; j++) if(!CHK.has(pasos[j].i)) return j;
  return k;
}

/* ---------- editor del checklist ---------- */
let ED = null, kk = 0, INS = null;
/* agrega un bloque donde toca el editor: después del bloque marcado con "＋ después" (o al final) */
function meter(b){ const at = INS == null || INS >= ED.length ? ED.length : INS + 1; ED.splice(at, 0, b); INS = at; return b; }
function editar(){
  INS = null; ED = (D.checklist?.bloques || []).map(b => ({k: ++kk, ...b}));
  if(!ED.length) ED.push({k: ++kk, t:'paso', txt:''});
  document.body.classList.add('editing'); $('addbar').hidden = false; pintarEditor();
}
/* el bloque donde se toca define dónde cae lo siguiente que se agrega (sin volver a pintar, para no cerrar el teclado) */
function setIns(i){
  if(INS === i) return; INS = i;
  const box = $('out'); const ins = box.querySelector('.insbar'); if(ins) ins.innerHTML = insTxt();
  box.querySelectorAll('.blk').forEach(el => { const idx = ED.findIndex(b => b.k === +el.dataset.k); el.classList.toggle('ins', idx === INS); const bt = el.querySelector('[data-ins]'); if(bt) bt.textContent = idx === INS ? '✓ aquí' : '＋ después'; });
}
function salirEditor(){ ED = null; INS = null; document.body.classList.remove('editing'); $('addbar').hidden = true; }
const insTxt = () => INS == null ? 'Usa los <b>+</b> para agregar texto, foto o video arriba o abajo de cualquier bloque.' : `Lo siguiente se agrega <b>después del bloque ${INS + 1}</b>. <button class="chip" data-ins-clr>Volver al final</button>`;
let CAMB = null;   // bloque de foto al que se le cambia la imagen
let SEP = null;    // separador abierto (posición donde se va a agregar)
/* "+" entre bloques, como en Instrucciones: arriba, abajo y entre cada uno. Abre: Texto · Foto · Video · Galería */
const sepHTML = i => `<div class="sepw ${SEP === i ? 'open' : ''}" data-sep="${i}"><button class="sepb" data-sepadd="${i}" aria-label="Agregar aquí">+</button>${SEP === i
  ? '<div class="sepm"><button data-addat="txt">Texto</button><button data-addat="cam">📷 Foto</button><button data-addat="vid">🎬 Video</button><button data-addat="lib">🖼 Galería</button></div>' : ''}</div>`;
function pintarEditor(){
  const [, n] = est(ID); let k = 0;
  $('out').innerHTML = `<div class="top"><button class="btn" data-cancelar>Cancelar</button><h1 style="font-size:18px">Checklist<small>${esc(n)}</small></h1><button class="btn dk" data-guardar>Guardar</button></div>
    <div class="faint" style="font-size:13px;margin:0 4px 12px">Cada <b>paso</b> es algo que se hace y se marca con ✓. Las <b>notas</b>, <b>fotos</b> y <b>videos</b> van debajo del paso al que pertenecen.</div>
    <div class="insbar">${insTxt()}</div>
    ${ED.map((b, i) => sepHTML(i) + `<div class="blk ${b.t === 'nota' ? 'nota2' : ''} ${INS === i ? 'ins' : ''}" data-k="${b.k}"><div class="bh"><span class="btag">${b.t === 'paso' ? 'Paso ' + (++k) : b.t === 'nota' ? 'Nota' : b.video ? 'Video (bucle)' : 'Foto'}</span>${b.t !== 'foto' ? `<button class="chip" data-tg>${b.t === 'paso' ? 'Hacer nota' : 'Hacer paso'}</button>` : ''}${b.t === 'foto' ? '<button class="chip" data-cambiar>Cambiar foto</button>' + (b.video ? '' : '<button class="chip" data-senal>✎ Señalar</button>') : ''}
      <div class="bact"><button data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button data-mv="1" ${i === ED.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button data-del aria-label="Borrar">🗑</button></div></div>
      ${b.t === 'foto' ? (b.video ? `<video src="${b.prev || fotoUrl(b.foto)}" autoplay muted loop playsinline></video>` : `<img src="${b.prev || fotoUrl(b.foto)}" alt="">`) + (b.sub ? `<div class="up">${b.sub === 'error' ? 'No se subió · <button class="chip" data-retry>Reintentar</button>' : 'Subiendo…'}</div>` : '') + `<input data-cap placeholder="Pie de foto (opcional)" value="${esc(b.cap || '')}">`
        : `<textarea data-txt rows="2" placeholder="${b.t === 'paso' ? 'Qué se hace: ej. Limpiar los pogos con alcohol isopropílico' : 'Algo importante: cuidado, valor, herramienta…'}">${esc(b.txt || '')}</textarea>`}</div>`).join('')}${sepHTML(ED.length)}
    <div class="err" id="eErr"></div>`;
  $('out').querySelectorAll('textarea').forEach(crecer);
}
const crecer = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
const bloque = el => { const w = el.closest('[data-k]'); return w && ED.find(b => b.k === +w.dataset.k); };
async function subir(b){
  b.sub = 'subiendo'; if(ED) pintarEditor();
  try{ const r = await fetch('/api/foto', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({foto: b.prev})}); const j = await r.json(); if(!r.ok) throw new Error(j.error); b.foto = j.id; b.sub = null; }
  catch(e){ b.sub = 'error'; toast(e.message || 'No se subió'); }
  if(ED) pintarEditor();
}
/* un archivo de la galería o de la cámara: foto se comprime; video se graba en bucle (tarda lo que dura el clip, máx. 20 s) */
async function agregarArchivo(file){
  if(file.type.startsWith('video/')){
    toast('Comprimiendo el video en bucle… tarda lo que dura el clip');
    const data = await comprimirVideo(file);
    const b = meter({k: ++kk, t:'foto', video: true, prev: data, cap: ''}); pintarEditor(); await subir(b);
  } else {
    const b = meter({k: ++kk, t:'foto', prev: await comprimirImagen(file, {max: 1100, kb: 200}), cap: ''}); await subir(b);
  }
}
async function guardar(){
  if(ED.some(b => b.sub === 'subiendo')) return $('eErr').textContent = 'Espera a que terminen de subir las fotos.';
  if(ED.some(b => b.sub === 'error')) return $('eErr').textContent = 'Hay fotos que no se subieron: reintenta o bórralas.';
  const bloques = ED.map(({t, txt, foto, cap, video}) => t === 'foto' ? {t, foto, cap, video: !!video} : {t, txt: (txt || '').trim()}).filter(b => b.t === 'foto' ? b.foto : b.txt);
  try{ await api('checklist/' + ID, {method:'POST', body: JSON.stringify({bloques})}); salirEditor(); ESTADO = null; CHK = new Set(); CUR = 0; toast('Checklist guardado: ya lo ve todo mundo'); ruta(); }
  catch(err){ $('eErr').textContent = err.message; }
}

/* ---------- señalar una foto: flechas y círculos con el dedo (se guarda la foto ya marcada) ---------- */
const COLORES_SENAL = ['#E5484D', '#FFD60A', '#FFFFFF'];
function abrirSenal(b){
  const ov = document.createElement('div'); ov.className = 'senal';
  ov.innerHTML = `<div class="sh"><button class="chip" data-sx>Cancelar</button><b>Señalar</b><button class="btn dk" data-sok>Listo</button></div>
    <div class="scv"><canvas></canvas></div>
    <div class="stb">
      <button data-tool="arrow" class="on" aria-label="Flecha">↗ Flecha</button>
      <button data-tool="circle" aria-label="Círculo">◯ Círculo</button>
      ${COLORES_SENAL.map((c, k) => `<button class="cdot ${k === 0 ? 'on' : ''}" data-col="${c}" style="background:${c}" aria-label="Color"></button>`).join('')}
      <button data-undo>↶ Deshacer</button>
    </div>`;
  document.body.appendChild(ov);
  const cv = ov.querySelector('canvas'), cx = cv.getContext('2d');
  const img = new Image(); img.crossOrigin = 'anonymous';
  const formas = []; let cur = null, tool = 'arrow', color = COLORES_SENAL[0];
  const W = () => cv.width, H = () => cv.height;
  function trazar(f){
    const x1 = f.x1 * W(), y1 = f.y1 * H(), x2 = f.x2 * W(), y2 = f.y2 * H(), lw = Math.max(4, W() * .011);
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    [[lw * 2.2, '#000000aa'], [lw, f.c]].forEach(([w, col]) => {
      cx.lineWidth = w; cx.strokeStyle = col; cx.fillStyle = col;
      if(f.t === 'arrow'){
        cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke();
        const ang = Math.atan2(y2 - y1, x2 - x1), hl = lw * 4.2;
        cx.beginPath(); cx.moveTo(x2, y2);
        cx.lineTo(x2 - hl * Math.cos(ang - .45), y2 - hl * Math.sin(ang - .45));
        cx.moveTo(x2, y2);
        cx.lineTo(x2 - hl * Math.cos(ang + .45), y2 - hl * Math.sin(ang + .45));
        cx.stroke();
      } else {
        cx.beginPath(); cx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.max(1, Math.abs(x2 - x1) / 2), Math.max(1, Math.abs(y2 - y1) / 2), 0, 0, Math.PI * 2); cx.stroke();
      }
    });
  }
  function pintar(){
    cx.clearRect(0, 0, W(), H()); cx.drawImage(img, 0, 0, W(), H());
    formas.forEach(trazar); if(cur) trazar(cur);
  }
  const punto = e => { const r = cv.getBoundingClientRect(); return {x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))}; };
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); const p = punto(e); cur = {t: tool, c: color, x1: p.x, y1: p.y, x2: p.x, y2: p.y}; pintar(); });
  cv.addEventListener('pointermove', e => { if(!cur) return; const p = punto(e); cur.x2 = p.x; cur.y2 = p.y; pintar(); });
  const soltar = () => { if(!cur) return; if(Math.hypot(cur.x2 - cur.x1, cur.y2 - cur.y1) > .02) formas.push(cur); cur = null; pintar(); };
  cv.addEventListener('pointerup', soltar); cv.addEventListener('pointercancel', () => { cur = null; pintar(); });
  ov.addEventListener('click', async e => {
    const t = e.target;
    if(t.closest('[data-sx]')) return ov.remove();
    if(t.closest('[data-undo]')){ formas.pop(); return pintar(); }
    if(x = t.closest('[data-tool]')){ tool = x.dataset.tool; ov.querySelectorAll('[data-tool]').forEach(bt => bt.classList.toggle('on', bt === x)); return; }
    if(x = t.closest('[data-col]')){ color = x.dataset.col; ov.querySelectorAll('[data-col]').forEach(bt => bt.classList.toggle('on', bt === x)); return; }
    if(t.closest('[data-sok]')){
      if(!formas.length){ ov.remove(); return; }
      b.prev = cv.toDataURL('image/jpeg', .88); b.video = false; delete b.foto;
      ov.remove(); pintarEditor(); subir(b);
    }
  });
  let x;
  img.onload = () => {
    const k = Math.min(1, 1200 / img.naturalWidth);
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    pintar();
  };
  img.onerror = () => { toast('No se pudo abrir la foto para señalarla'); ov.remove(); };
  img.src = b.prev || fotoUrl(b.foto);
}

/* ---------- fecha de la etiqueta ---------- */
/* backup: puede ser de hoy o de una fecha pasada (cuando se hizo y no se registró a tiempo) */
function abrirBackup(){
  const hoy = isoDe(Date.now());
  const el = document.createElement('div'); el.className = 'hoja';
  el.innerHTML = `<div class="hpp"><h2>Registrar backup</h2><div class="sub">¿Cuándo se hizo el backup? Puede ser de hoy o de una fecha pasada.</div>
    <input type="date" id="bkF" value="${hoy}" min="2015-01-01" max="${hoy}"><div class="err" id="bkE"></div>
    <div class="acts"><button class="btn" data-x>Cancelar</button><button class="btn dk" data-ok>Guardar backup</button></div></div>`;
  el.addEventListener('click', async e => {
    if(e.target === el || e.target.closest('[data-x]')) return el.remove();
    if(e.target.closest('[data-ok]')){
      const fecha = el.querySelector('#bkF').value; if(!fecha) return el.querySelector('#bkE').textContent = 'Pon la fecha del backup.';
      try{ await api('backup/' + ID, {method:'POST', body: JSON.stringify({fecha})}); ESTADO = null; el.remove(); toast('Backup registrado'); ruta(); }
      catch(err){ el.querySelector('#bkE').textContent = err.message; }
    }
  });
  document.body.appendChild(el);
}

function abrirEtiqueta(){
  const hoy = D.etiqueta ? isoDe(D.etiqueta) : isoDe(Date.now() + 30 * DIA);
  const el = document.createElement('div'); el.className = 'hoja';
  el.innerHTML = `<div class="hpp"><h2>Fecha de la etiqueta</h2><div class="sub">Pon la fecha que dice la etiqueta de mantenimiento (vence ese día).</div>
    <input type="date" id="etF" value="${hoy}"><div class="err" id="etE"></div>
    <div class="acts"><button class="btn" data-x>Cancelar</button><button class="btn dk" data-ok>Guardar fecha</button></div></div>`;
  el.addEventListener('click', async e => {
    if(e.target === el || e.target.closest('[data-x]')) return el.remove();
    if(e.target.closest('[data-ok]')){
      const fecha = el.querySelector('#etF').value; if(!fecha) return el.querySelector('#etE').textContent = 'Pon una fecha.';
      try{ const r = await api('etiqueta/' + ID, {method:'POST', body: JSON.stringify({fecha})}); D.etiqueta = r.etiqueta; ESTADO = null; el.remove(); toast('Fecha de la etiqueta guardada'); ruta(); }
      catch(err){ el.querySelector('#etE').textContent = err.message; }
    }
  });
  document.body.appendChild(el);
}

/* ---------- notas y fotos del mantenimiento ---------- */
async function guardarNota(){
  const txt = ($('nTxt')?.value || '').trim();
  if(!txt && !NFOTO) return ($('nErr').textContent = 'Escribe una nota o agrega una foto.');
  try{
    let foto = '';
    if(NFOTO){ const r = await fetch('/api/foto', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({foto: NFOTO})}); const j = await r.json(); if(!r.ok) throw new Error(j.error || 'No se subió la foto'); foto = j.id; }
    await api('nota/' + ID, {method:'POST', body: JSON.stringify({txt, foto, video: NVID && !!foto})});
    NFOTO = null; NVID = false; ESTADO = null; toast('Nota guardada'); D = await api('est/' + ID); repintar();
  }catch(err){ $('nErr').textContent = err.message; }
}
$('out').addEventListener('change', async e => {
  if(e.target.id !== 'nFoto' || !e.target.files[0]) return;
  const f = e.target.files[0];
  if(f.type.startsWith('video/')){ toast('Comprimiendo el video en bucle… tarda lo que dura el clip'); NFOTO = await comprimirVideo(f); NVID = true; }
  else { NFOTO = await comprimirImagen(f, {max: 1100, kb: 200}); NVID = false; }
  repintar();
});

/* ---------- eventos ---------- */
function verFoto(src){ const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:96;background:rgba(0,0,0,.94);display:grid;place-items:center;padding:16px'; d.innerHTML = `<img src="${src}" style="max-width:100%;max-height:100%;border-radius:10px">`; d.onclick = () => d.remove(); document.body.appendChild(d); }
$('out').addEventListener('click', async e => {
  const t = e.target, g = s => t.closest(s); let x;
  if(x = g('video[data-pausa]')){ x.paused ? x.play() : x.pause(); return; }
  if(g('[data-secuencia]')) return abrirSecuencia();
  if(ED){
    if(g('[data-cancelar]')){ if(confirm('¿Salir sin guardar los cambios del checklist?')){ salirEditor(); ruta(); } return; }
    if(g('[data-guardar]')) return guardar();
    if(g('[data-ins-clr]')){ INS = null; return pintarEditor(); }
    if(x = g('[data-sepadd]')){ const i = +x.dataset.sepadd; SEP = SEP === i ? null : i; return pintarEditor(); }
    if(x = g('[data-addat]')){
      const k = x.dataset.addat, i = SEP; SEP = null; INS = i - 1;   // lo nuevo cae justo antes del separador tocado
      if(k === 'txt'){ const nb = meter({k: ++kk, t:'paso', txt:''}); pintarEditor(); const tl = $('out').querySelector(`[data-k="${nb.k}"] textarea`); tl && (tl.focus(), tl.scrollIntoView({block:'center', behavior:'smooth'})); return; }
      pintarEditor(); return $({cam:'camIn', vid:'vidIn', lib:'libIn'}[k]).click();
    }
    if(g('[data-senal]')){ const bl = bloque(t); return bl && abrirSenal(bl); }
    const b = bloque(t); if(!b) return; const i = ED.indexOf(b);
    if(g('[data-ins]')){ INS = INS === i ? null : i; return pintarEditor(); }
    if(g('[data-cambiar]')){ CAMB = b.k; return cambIn.click(); }
    if(x = g('[data-mv]')){ const j = i + +x.dataset.mv; [ED[i], ED[j]] = [ED[j], ED[i]]; INS = null; return pintarEditor(); }
    if(g('[data-tg]')){ b.t = b.t === 'paso' ? 'nota' : 'paso'; return pintarEditor(); }
    if(g('[data-retry]')) return subir(b);
    if(x = g('[data-del]')){ const vacio = b.t !== 'foto' && !(b.txt || '').trim();
      if(!vacio && !x.classList.contains('sure')){ x.classList.add('sure'); x.textContent = '¿Borrar?'; setTimeout(() => { if(x.isConnected){ x.classList.remove('sure'); x.textContent = '🗑'; } }, 3000); return; }
      ED.splice(i, 1); return pintarEditor(); }
    return;
  }
  if(g('[data-volver]')){ location.hash = ''; return; }
  if(g('[data-editar]')) return editar();
  if(g('[data-iniciar]')){ GO = true; guardarGo(); return repintar(); }
  if(g('[data-nota]')) return guardarNota();
  if(g('[data-nofoto]')){ NFOTO = null; NVID = false; return repintar(); }
  if(g('[data-hecho]')){ const {pasos} = pasosDe(D.checklist.bloques); const p = pasos[CUR]; if(!p) return;
    CHK.add(p.i); guardarChk(); CUR = siguienteSinHacer(pasos, CUR); return repintar(); }
  if(g('[data-desmarcar]')){ const {pasos} = pasosDe(D.checklist.bloques); const p = pasos[CUR]; if(!p) return;
    CHK.delete(p.i); guardarChk(); return repintar(); }
  if(g('[data-prev]')){ CUR = Math.max(0, CUR - 1); return repintar(); }
  if(g('[data-next]')){ const {pasos} = pasosDe(D.checklist.bloques); CUR = Math.min(pasos.length - 1, CUR + 1); return repintar(); }
  if(x = g('[data-goto]')){ GO = true; guardarGo(); CUR = +x.dataset.goto; return repintar(); }
  if(x = g('[data-zoom]')) return verFoto(fotoUrl(x.dataset.zoom));
  if(g('[data-etiq]')) return abrirEtiqueta();
  if(g('[data-terminar]')){
    const {pasos} = pasosDe(D.checklist?.bloques || []), tot = pasos.length, h = pasos.filter(p => CHK.has(p.i)).length;
    let nota = '';
    if(tot && h < tot){ nota = prompt(`Faltan ${tot - h} de ${tot} pasos. ¿Por qué se termina así? (se guarda como nota)`); if(nota === null) return; }
    else if(!confirm('¿Terminar el mantenimiento de hoy? La etiqueta no cambia (se pone aparte).')) return;
    x = t.closest('[data-terminar]'); x.disabled = true;
    try{ const r = await api('realizar/' + ID, {method:'POST', body: JSON.stringify({hechos: h, nota})}); CHK = new Set(); CUR = 0; GO = false; guardarChk(); guardarCur(); guardarGo(); ESTADO = null; toast('Mantenimiento registrado · la etiqueta no cambió'); track('mant', {ruta:'mantenimiento/' + ID}); ruta(); }
    catch(err){ alert(err.message); x.disabled = false; } return;
  }
  if(g('[data-backup]')) return abrirBackup();
});
$('out').addEventListener('input', e => {
  if(!ED) return; const b = bloque(e.target); if(!b) return;
  if(e.target.matches('[data-txt]')){ b.txt = e.target.value; crecer(e.target); }
  if(e.target.matches('[data-cap]')) b.cap = e.target.value;
});
/* tocar cualquier bloque lo marca para agregar debajo (no con los botones ni los campos) */
$('out').addEventListener('pointerdown', e => {
  if(!ED || e.target.closest('button,input,textarea,a')) return;
  const w = e.target.closest('.blk'); if(!w) return;
  const i = ED.findIndex(b => b.k === +w.dataset.k); if(i >= 0) setIns(i);
});
$('out').addEventListener('focusin', e => {
  if(!ED) return; const w = e.target.closest('.blk'); if(!w) return;
  const i = ED.findIndex(b => b.k === +w.dataset.k); if(i >= 0) setIns(i);
});
/* cambiar la imagen o el video de un bloque: el nuevo archivo reemplaza al anterior y vuelve a subir */
const cambIn = Object.assign(document.createElement('input'), {type: 'file', accept: 'image/*,video/*', hidden: true});
document.body.appendChild(cambIn);
cambIn.addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; const b = ED && ED.find(x => x.k === CAMB); if(!file || !b) return;
  try{
    if(file.type.startsWith('video/')){ toast('Comprimiendo el video en bucle… tarda lo que dura el clip'); b.prev = await comprimirVideo(file); b.video = true; }
    else { b.prev = await comprimirImagen(file, {max: 1100, kb: 200}); b.video = false; }
    delete b.foto; await subir(b);
  }catch(err){ toast(err.message || 'No se pudo usar el archivo'); }
});
$('addbar').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if(!b) return;
  if(b.dataset.add !== 'txt') INS = null;   // la barra de abajo agrega al final, salvo que se haya tocado un bloque (ver abajo)
  if(b.dataset.add === 'txt'){ const nb = meter({k: ++kk, t:'paso', txt:''}); pintarEditor(); const tl = $('out').querySelector(`[data-k="${nb.k}"] textarea`); tl && (tl.focus(), tl.scrollIntoView({block:'center', behavior:'smooth'})); }
  else $({cam:'camIn', vid:'vidIn', lib:'libIn'}[b.dataset.add]).click();
});
['camIn', 'vidIn', 'libIn'].forEach(id => $(id).addEventListener('change', async e => {
  const fs = [...e.target.files]; e.target.value = '';
  for(const file of fs){ try{ await agregarArchivo(file); }catch(err){ toast(err.message || 'No se pudo usar el archivo'); } }
}));
/* en el editor se pueden pegar fotos o videos copiados (portapapeles): se agregan en el lugar de + */
document.addEventListener('paste', async e => {
  if(!ED) return;
  const fs = [...(e.clipboardData?.files || [])].filter(f => /^(image|video)\//.test(f.type));
  if(!fs.length) return;
  e.preventDefault();
  for(const f of fs){ try{ await agregarArchivo(f); }catch(err){ toast(err.message || 'No se pudo pegar el archivo'); } }
});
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
