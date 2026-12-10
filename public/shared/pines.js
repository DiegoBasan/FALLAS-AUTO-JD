/* Pines de edición: cámara (falta foto) e info (pendiente de información).
   Los marca solo el admin con su contraseña. Un switch (solo admin, en Kasalis) oculta los pines
   marcados como editables: con el switch apagado solo se ven los que están activos, sin poder tocarlos. */

export const CAM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
export const INFO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/></svg>';

export const PINES = { foto: new Set(), info: new Set(), adm: false };

export function setPines(ids = [], infoIds = []) { PINES.foto = new Set(ids); PINES.info = new Set(infoIds); }

export function swOn() { try { return localStorage.getItem('jd_pines') !== '0'; } catch (e) { return true; } }
export function setSw(v) { try { localStorage.setItem('jd_pines', v ? '1' : '0'); } catch (e) {} }

/* Interruptor para el admin (arriba del inicio de Kasalis). */
export function swHTML() {
  if (!PINES.adm) return '';
  return `<label class="pinsw"><input type="checkbox" id="pinSw" ${swOn() ? 'checked' : ''}><span><b>Mostrar pines de edición</b><small>${swOn() ? 'Puedes marcar falta de foto e info' : 'Solo se ven los pines activos'}</small></span></label>`;
}

/* Grupo de pines de una tarjeta, fila o encabezado. `key` es la falla, 'ins:<id>' o 'p:<guía>'. */
export function pinesHTML(key, cls = '') {
  const ed = PINES.adm && swOn();
  const f = PINES.foto.has(key), i = PINES.info.has(key);
  if (!ed && !f && !i) return '';
  const boton = (tipo, on, svg, texto) => ed
    ? `<button type="button" class="pin ${tipo} ${on ? 'on' : 'off'}" data-pin="${tipo}|${key}" aria-pressed="${on}" aria-label="${on ? 'Quitar marca: ' : 'Marcar: '}${texto}">${svg}</button>`
    : (on ? `<span class="pin ${tipo} on" aria-label="${texto}">${svg}</span>` : '');
  return `<span class="pins ${cls}">${boton('foto', f, CAM_SVG, 'falta foto')}${boton('info', i, INFO_SVG, 'info pendiente')}</span>`;
}

/* Quién responde al clic: devuelve true si fue un pin (se maneja aquí). */
export async function clicPin(el, api, route) {
  const [tipo, key] = String(el.dataset.pin || '').split('|');
  if (!key) return false;
  const set = tipo === 'info' ? PINES.info : PINES.foto;
  const on = !set.has(key);
  try {
    const r = await api('fotofalta', { method: 'POST', body: JSON.stringify({ id: key, on, tipo }) });
    setPines(r.ids, r.infoIds);
    route();
  } catch (e) { alert(e.message); }
  return true;
}
