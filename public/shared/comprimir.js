/* Compresión en el celular ANTES de subir: se baja el tamaño y la calidad hasta quedar bajo el peso pedido.
   comprimirImagen(file, {max, kb}) → dataURL JPEG.   comprimirVideo(file, {max, kb}) → dataURL (WebM/MP4 en bucle). */
import {grabarClip} from './video.js';

function leerImagen(file){
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('No se pudo leer la imagen.')); i.src = URL.createObjectURL(file); });
}
export async function comprimirImagen(file, {max = 1200, kb = 220} = {}){
  const img = await leerImagen(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
  // baja la calidad hasta que pese menos de kb (mínimo 0.4); si aún pesa, baja el tamaño una vez más
  const aBlob = q => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
  let q = 0.8, b = await aBlob(q);
  while(b.size > kb * 1024 && q > 0.4){ q -= 0.1; b = await aBlob(q); }
  if(b.size > kb * 1024 && c.width > 800){
    const c2 = document.createElement('canvas'); c2.width = Math.round(c.width * .75); c2.height = Math.round(c.height * .75);
    c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height);
    b = await new Promise(ok => c2.toBlob(ok, 'image/jpeg', .6));
  }
  return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
}
/* video: se regraba a menor tamaño; si aún pesa más de kb, se vuelve a regrabar con menos bits y menos píxeles */
export async function comprimirVideo(file, {max = 20, kb = 900} = {}){
  let d = await grabarClip(file, {max, ancho: 360, kbps: 300});
  if(d.length * .75 > kb * 1024) d = await grabarClip(file, {max, ancho: 320, kbps: 180});
  return d;
}
