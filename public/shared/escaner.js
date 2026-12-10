/* Escanear un código (barras o QR) con la cámara del celular.
   escanear({titulo}) → Promise<string|null>  (pantalla completa; null si se cancela)
   escanerEnLinea(host, onCodigo) → {parar}   (recuadro chico dentro de la página, cámara en vivo, sigue leyendo)
   esCelular() → true si conviene la cámara (pantalla táctil); en compu se usa el escáner USB (escribe y da Enter).
   Usa el lector nativo del navegador si existe (Chrome / Android); si no (iPhone), ZXing (/vendor, licencia MIT). */
const CSS = `
.esc{position:fixed;inset:0;z-index:95;background:#000;display:flex;flex-direction:column;color:#fff;font-family:Inter,system-ui,sans-serif}
.esc video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.esc .marco{position:absolute;left:50%;top:44%;width:min(78vw,340px);height:min(42vw,190px);transform:translate(-50%,-50%);border-radius:18px;box-shadow:0 0 0 100vmax rgba(0,0,0,.5);border:3px solid rgba(255,255,255,.9)}
.esc .linea{position:absolute;left:8%;right:8%;top:50%;height:2px;background:#FF5A4F;box-shadow:0 0 12px #FF5A4F;animation:escl 1.6s ease-in-out infinite alternate}
@keyframes escl{from{transform:translateY(-60px)}to{transform:translateY(60px)}}
.esc .top{position:relative;z-index:2;padding:calc(env(safe-area-inset-top) + 14px) 16px 0;text-align:center}
.esc .top b{display:block;font-size:18px}.esc .top span{font-size:13.5px;opacity:.8}
.esc .bot{position:relative;z-index:2;margin-top:auto;padding:0 16px calc(env(safe-area-inset-bottom) + 18px);display:grid;gap:10px}
.esc .man{display:flex;gap:8px}
.esc input{flex:1;min-width:0;height:50px;border-radius:14px;border:0;padding:0 14px;font:inherit;font-size:16px;background:rgba(255,255,255,.92);color:#111}
.esc button{height:50px;border-radius:99px;border:0;font:inherit;font-weight:800;font-size:15.5px;cursor:pointer;padding:0 18px}
.esc .ok{background:#fff;color:#111}.esc .no{background:rgba(255,255,255,.18);color:#fff;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.esc .err{background:rgba(229,72,77,.9);border-radius:12px;padding:10px 12px;font-size:14px}`;
let puesto = false, wz = null;
/* lector de respaldo (iPhone y navegadores sin BarcodeDetector): zxing-cpp compilado a WASM (Apache 2.0).
   Lee DataMatrix troquelado/punteado, que el ZXing en JS no leía. */
const cargarZX = () => wz || (wz = new Promise((ok, no) => {
  if (window.ZXingWASM) return ok(window.ZXingWASM);
  const s = document.createElement('script'); s.src = '/vendor/zxing-wasm-reader.js';
  s.onload = () => { try { window.ZXingWASM.setZXingModuleOverrides && window.ZXingWASM.setZXingModuleOverrides({ locateFile: f => '/vendor/' + f }); } catch (e) {} ok(window.ZXingWASM); };
  s.onerror = () => no(new Error('No se pudo cargar el lector'));
  document.head.appendChild(s);
}));
const FMT_WASM = ['DataMatrix', 'QRCode', 'Code128', 'Code39', 'Code93', 'EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'ITF', 'PDF417', 'Aztec', 'Codabar'];

export const esCelular = () => matchMedia('(pointer: coarse)').matches;

/* cámara: resolución alta, enfoque continuo; zoom óptico si la cámara lo trae y digital si no */
const VIDEO_OPTS = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
const ZM = [1, 1.5, 2, 3, 4];
function preparar(stream){
  const tr = stream.getVideoTracks()[0], caps = (tr && tr.getCapabilities) ? tr.getCapabilities() : {};
  if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  return { tr, caps };
}
/* z = zoom total; devuelve el zoom digital que falta (el óptico se aplica con la cámara) */
function aplicarZoom(info, z){
  let hw = 1;
  if (info.caps.zoom) {
    hw = Math.min(Math.max(z, info.caps.zoom.min || 1), info.caps.zoom.max || z);
    info.tr.applyConstraints({ advanced: [{ zoom: hw }] }).catch(() => {});
  }
  return Math.max(1, z / hw);
}
function poneZoom(parent, info, st){
  const row = document.createElement('div'); row.className = 'zm';
  row.innerHTML = ZM.map(z => `<button type="button" data-z="${z}">${z}×</button>`).join('');
  const pinta = () => row.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.z === st.z));
  row.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.z = +b.dataset.z; st.dig = aplicarZoom(info, st.z); pinta(); });
  parent.prepend(row); pinta();
  return row;
}
/* lector para un <video> ya corriendo: devuelve async () => texto|null. zoomDig() = zoom digital actual */
async function crearLector(video, zoomDig = () => 1){
  const FORMATOS = ['qr_code', 'data_matrix', 'code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'pdf417', 'aztec', 'codabar'];
  let det = null;
  if ('BarcodeDetector' in window) { try { det = new BarcodeDetector({formats: FORMATOS}); } catch (e) { det = null; } }
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  /* recorte centrado ampliado, a resolución de lectura (máx. 1920 px) */
  const cuadro = z => {
    const w = video.videoWidth, h = video.videoHeight, cw = w / z, ch = h / z, k = Math.min(1, 1920 / cw);
    cv.width = Math.round(cw * k); cv.height = Math.round(ch * k);
    ctx.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cv.width, cv.height);
    return cv;
  };
  /* códigos chicos: se amplían al doble y se pasan a gris con más contraste (así se leen los DataMatrix troquelados) */
  const zx = async src => {
    const W = await cargarZX();
    const s = Math.min(2, 1600 / src.width), cv2 = document.createElement('canvas');
    cv2.width = Math.round(src.width * s); cv2.height = Math.round(src.height * s);
    const g2 = cv2.getContext('2d', { willReadFrequently: true }); g2.imageSmoothingEnabled = true;
    g2.drawImage(src, 0, 0, cv2.width, cv2.height);
    const d = g2.getImageData(0, 0, cv2.width, cv2.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const c = Math.max(0, Math.min(255, (y - 128) * 1.6 + 128));
      px[i] = px[i + 1] = px[i + 2] = c;
    }
    try { const r = await W.readBarcodes(d, { formats: FMT_WASM, tryHarder: true }); return r.length ? r[0].text : null; }
    catch (e) { return null; }
  };
  return async () => {
    if (!video.videoWidth) return null;
    const z = zoomDig(), src = z > 1 ? cuadro(z) : null;
    if (det) { try { const r = (await det.detect(src || video))[0]; if (r && r.rawValue) return r.rawValue; } catch (e) {} }
    return zx(src || cuadro(1));
  };
}
let puesto3 = false;
const CSS3 = `
.zm{display:flex;gap:6px;justify-content:center;margin:0 0 10px;position:relative;z-index:2}
.zm button{height:34px;min-width:46px;padding:0 10px;border-radius:99px;border:0;background:rgba(0,0,0,.45);color:#fff;font:700 13px Inter,system-ui,sans-serif;cursor:pointer}
.zm button.on{background:#fff;color:#111}
.escl .zm{position:absolute;top:6px;right:6px;margin:0;z-index:3}
.escl .zm button{position:static;height:26px;min-width:38px;padding:0 8px;font-size:12px;bottom:auto;right:auto}`;
function estilos(){ if (!puesto3) { const st = document.createElement('style'); st.textContent = CSS3; document.head.appendChild(st); puesto3 = true; } }
const CSS2 = `
.escl{position:relative;border-radius:16px;overflow:hidden;background:#000;height:150px;margin:8px 0}
.escl video{width:100%;height:100%;object-fit:cover;display:block}
.escl .mk{position:absolute;left:10%;right:10%;top:22%;bottom:22%;border:2px solid rgba(255,255,255,.85);border-radius:10px;box-shadow:0 0 0 100vmax rgba(0,0,0,.35)}
.escl .mk::after{content:"";position:absolute;left:6%;right:6%;top:50%;height:2px;background:#FF5A4F;box-shadow:0 0 10px #FF5A4F}
.escl .tx{position:absolute;left:10px;bottom:8px;right:90px;color:#fff;font:600 12.5px Inter,system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.6)}
.escl button{position:absolute;right:8px;bottom:8px;height:32px;padding:0 12px;border:0;border-radius:99px;background:rgba(255,255,255,.9);color:#111;font:700 13px Inter,system-ui,sans-serif;cursor:pointer}
.escl.ok .mk{border-color:#2fd27a}`;
let puesto2 = false;
export function escanerEnLinea(host, onCodigo, {texto = 'Apunta al código'} = {}){
  if (!puesto2) { const st = document.createElement('style'); st.textContent = CSS2; document.head.appendChild(st); puesto2 = true; }
  estilos();
  const el = document.createElement('div'); el.className = 'escl';
  el.innerHTML = `<video playsinline muted></video><div class="mk"></div><div class="tx">${texto}</div><button type="button">Cerrar</button>`;
  host.appendChild(el);
  const video = el.querySelector('video'), tx = el.querySelector('.tx');
  let stream = null, vivo = true, timer = 0, ultimo = '', ultimoT = 0;
  const parar = () => { vivo = false; clearTimeout(timer); stream && stream.getTracks().forEach(t => t.stop()); el.remove(); };
  el.querySelector('button').onclick = parar;
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_OPTS, audio: false });
      if (!vivo) return stream.getTracks().forEach(t => t.stop());
      video.srcObject = stream; await video.play();
      const info = preparar(stream), st = {z: 1, dig: 1};
      poneZoom(el, info, st);
      const leer = await crearLector(video, () => st.dig);
      const ciclo = async () => {
        if (!vivo) return;
        let v = null; try { v = await leer(); } catch (e) {}
        if (v && (v !== ultimo || Date.now() - ultimoT > 3000)) {   // el mismo código no se repite en 3 s
          ultimo = v; ultimoT = Date.now(); navigator.vibrate && navigator.vibrate(50);
          el.classList.add('ok'); setTimeout(() => el.classList.remove('ok'), 600);
          tx.textContent = '✓ ' + v; onCodigo(String(v).trim());
        }
        timer = setTimeout(ciclo, 200);
      };
      ciclo();
    } catch (e) { tx.textContent = 'No se pudo abrir la cámara (revisa el permiso).'; }
  })();
  return { parar };
}

export async function escanear({titulo = 'Escanear código', ayuda = 'Apunta al código de barras o QR de la etiqueta'} = {}){
  if (!puesto) { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); puesto = true; }
  const el = document.createElement('div'); el.className = 'esc';
  el.innerHTML = `<video playsinline muted></video><div class="marco"><div class="linea"></div></div>
    <div class="top"><b>${titulo}</b><span>${ayuda}</span></div>
    <div class="bot"><div class="err" hidden></div><div class="man"><input placeholder="…o escríbelo aquí" autocapitalize="characters" enterkeyhint="search"><button class="ok">Usar</button></div><button class="no">Cancelar</button></div>`;
  document.body.appendChild(el);
  const video = el.querySelector('video'), err = el.querySelector('.err');
  let stream = null, vivo = true, timer = 0, info = null;
  const st = {z: 1, dig: 1};
  estilos();
  return new Promise(resolve => {
    const fin = v => { vivo = false; clearTimeout(timer); stream && stream.getTracks().forEach(t => t.stop()); el.remove(); resolve(v ? String(v).trim() : null); };
    el.querySelector('.no').onclick = () => fin(null);
    const usar = () => { const v = el.querySelector('input').value.trim(); if (v) fin(v); };
    el.querySelector('.ok').onclick = usar;
    el.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Enter') usar(); });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_OPTS, audio: false });
        if (!vivo) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream; await video.play(); info = preparar(stream);
      } catch (e) { err.hidden = false; err.textContent = 'No se pudo abrir la cámara (revisa el permiso). Puedes escribir el código abajo.'; return; }
      poneZoom(el.querySelector('.bot'), info, st);
      let leer;
      try { leer = await crearLector(video, () => st.dig); } catch (e) { err.hidden = false; err.textContent = 'No se pudo cargar el lector. Escribe el código abajo.'; return; }
      const ciclo = async () => {
        if (!vivo) return;
        try { const v = await leer(); if (v) { navigator.vibrate && navigator.vibrate(60); return fin(v); } } catch (e) {}
        timer = setTimeout(ciclo, 180);
      };
      ciclo();
    })();
  });
}
