/* Clip en bucle sin botón de play: el video se vuelve a grabar en el celular a 480 px y ~500 kbps (pesa poco),
   y se muestra con autoplay + muted + loop. Se graba en tiempo real: un clip de 15 s tarda 15 s.
   grabarClip(file, {max}) → Promise<dataURL>  (usa WebM si el navegador lo graba, si no MP4). */
export async function grabarClip(file, {max = 20, ancho = 480, kbps = 500} = {}){
  if(!window.MediaRecorder) throw new Error('Este navegador no puede grabar video. Usa una foto.');
  const tipos = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const mime = tipos.find(t => MediaRecorder.isTypeSupported(t));
  if(!mime) throw new Error('Este navegador no puede grabar video. Usa una foto.');
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  try{
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('No se pudo leer el video.')); });
    const k = Math.min(1, ancho / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(v.videoWidth * k) & ~1); c.height = Math.max(2, Math.round(v.videoHeight * k) & ~1);
    const ctx = c.getContext('2d');
    const stream = c.captureStream(24);
    const rec = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: kbps * 1000});
    const partes = []; rec.ondataavailable = e => { if(e.data && e.data.size) partes.push(e.data); };
    const parado = new Promise(ok => { rec.onstop = ok; });
    let raf = 0;
    const dibuja = () => { ctx.drawImage(v, 0, 0, c.width, c.height); raf = requestAnimationFrame(dibuja); };
    rec.start(250);
    await v.play();
    dibuja();
    await new Promise(ok => { const chk = () => { if(v.ended || v.currentTime >= max) return ok(); setTimeout(chk, 80); }; chk(); });
    cancelAnimationFrame(raf); rec.stop(); await parado;
    const blob = new Blob(partes, {type: mime.split(';')[0]});
    return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  } finally {
    v.remove(); URL.revokeObjectURL(url);
  }
}
