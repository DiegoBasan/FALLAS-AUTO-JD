/* MRB: registro del scrap que se manda. Todo bajo /api/mrb/*.
   Blobs, store "mrb" (consistencia fuerte):
     r/<YYYY-MM>/<t36>-<r>  → registro { key, t, fecha, dia, turno, num, nombre, linea, modelo, falla, enfoque, foco, target,
                               etiqueta, piezas:[{tipo, serie}], dinero, papeleta }
   Flujo del registro:
     línea (Moose, Scorpion, ELK, Gecko, Infurrow, Badger) → si Scorpion: modelo 76 / 95 / 131 / 133.4
     → falla (SFR, 131/161/162, Lente rayado, Sensor comunicación, DELO curado, Midpointing, Blemish, Otro)
     → si SFR: Scorpion = enfoque NF (solo Mid Value) o FF / IF (TL, TR, BL, BR, CE);
               Moose = foco RGB o NRG → BF → target (TL, TR, BL, BR, CE)
     → piezas que se usan (lente, lens adapter, sensor, otro: se marcan antes de escanear), escaneadas; en ELK lente y lens adapter
       van solo por cantidad (sin código). Falla "Otro" lleva el texto. Foto de la papeleta (obligatoria).
   Midpointing NO se registra: es mal centrado, no Active Alignment.
   Turno (hora de la planta, UTC-6): 420 = L–J 6:00–18:00 · 421 = L–J 18:00–6:00 · 422 = V–D, día y noche.
   Permisos: registrar y ver = cualquiera con cuenta · editar = el autor en las primeras 24 h, o el admin (no se borra: se corrige). */
import { getStore } from "@netlify/blobs";
import type { Sesion } from "./auth.mts";
import { store } from "./entorno.mts";

const st = () => store("mrb");
/* precios: los de código son el respaldo; el admin los cambia (registro "precios" en el almacén mrb) */
const precios = async (): Promise<Record<string, number>> => ({ ...PRECIO, ...((await st().get("precios", { type: "json" })) as any || {}) });
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (m: string, s = 400) => json({ error: m }, s);
const txt = (v: unknown, max = 300) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const rid = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
const OFFSET = 6 * 3600e3;   // planta: UTC-6 todo el año
const local = (t: number) => new Date(t - OFFSET);

export const TIPOS_PIEZA = ["Lente", "Lens adapter", "Sensor", "Housing", "Serializer", "Otro"];
export const PRECIO: Record<string, number> = { Lente: 8.7, "Lens adapter": 1.3 };   // $ por pieza tirada (tabla de Diego)
export const LINEAS = ["Moose", "Scorpion", "ELK", "Gecko", "Infurrow", "Badger"];
export const SUBMODELOS: Record<string, string[]> = { Scorpion: ["76", "95", "131", "133.4"] };
export const FALLAS = ["SFR", "131/161/162", "Lente rayado", "Sensor comunicación", "DELO curado", "Midpointing", "Blemish", "Otro"];
export const TARGETS = ["TL", "TR", "BL", "BR", "CE"];

export function turnoDe(t: number): { turno: string; dia: string } {
  const d = local(t), h = d.getUTCHours();
  const inicio = h < 6 ? new Date(d.getTime() - 864e5) : d;   // antes de las 6 am es la noche del día anterior
  const dow = inicio.getUTCDay();
  const semana = dow >= 1 && dow <= 4;   // lunes a jueves
  const dia = inicio.toISOString().slice(0, 10);
  if (h >= 6 && h < 18) return { turno: semana ? "420" : "422", dia };
  return { turno: semana ? "421" : "422", dia };
}
const mesDe = (t: number) => local(t).toISOString().slice(0, 7);
/* opciones del admin: registro opcional sin serie (con justificación). Se prende y apaga en configuración. */
const opciones = async (): Promise<{ sinSerie: boolean }> => ({ sinSerie: false, ...((await st().get("opciones", { type: "json" })) as any || {}) });

/* validación del flujo y etiqueta: "Scorpion - 95 - SFR - NF - Mid Value", "Scorpion - 95 - SFR - FF - TR", "Moose - RGB - BF - BR" */
export function validar(d: any): { ok: true; v: any } | { ok: false; error: string } {
  const linea = txt(d.linea, 20), falla = txt(d.falla, 40);
  if (!LINEAS.includes(linea)) return { ok: false, error: "Elige la línea (Moose, Scorpion, ELK, Gecko, Infurrow o Badger)." };
  if (!FALLAS.includes(falla)) return { ok: false, error: "Elige la falla." };
  if (falla === "Midpointing") return { ok: false, error: "La falla de Midpoint es por mal centrado, no por Active Alignment." };
  const fallaTexto = falla === "Otro" ? txt(d.fallaTexto, 80) : "";
  if (falla === "Otro" && fallaTexto.length < 3) return { ok: false, error: "Escribe cuál es la falla (mínimo 3 letras)." };
  const sub = txt(d.modelo, 10);
  if (SUBMODELOS[linea] && !SUBMODELOS[linea].includes(sub)) return { ok: false, error: `Elige el modelo de ${linea}.` };
  const v: any = { linea, modelo: SUBMODELOS[linea] ? sub : "", falla, fallaTexto, enfoque: "", foco: "", target: "", etiqueta: "" };
  const partes: string[] = [linea];
  if (v.modelo) partes.push(v.modelo);
  if (falla === "SFR" && linea === "Scorpion") {
    const enf = txt(d.enfoque, 4);
    if (!["NF", "FF", "Mid Value"].includes(enf)) return { ok: false, error: "Elige el enfoque: NF, FF o Mid Value." };
    v.enfoque = enf;
    if (enf !== "FF") { v.target = "Mid Value"; }
    else { const t = txt(d.target, 3); if (!TARGETS.includes(t)) return { ok: false, error: "Elige el target: TL, TR, BL, BR o CE." }; v.target = t; }
    partes.push("SFR", enf);
    if (enf === "FF") partes.push(v.target);
    else if (enf === "NF") partes.push("Mid Value");
  } else if (falla === "SFR" && linea === "Moose") {
    const foco = txt(d.foco, 4);
    if (!["RGB", "NRG"].includes(foco)) return { ok: false, error: "Elige RGB o NRG." };
    const t = txt(d.target, 3); if (!TARGETS.includes(t)) return { ok: false, error: "Elige el target: TL, TR, BL, BR o CE." };
    v.foco = foco; v.target = t;
    partes.splice(0, partes.length, "Moose", foco, "BF", t);
  } else {
    partes.push(falla === "Otro" ? `Otro: ${fallaTexto}` : falla);
  }
  v.etiqueta = partes.join(" - ");
  return { ok: true, v };
}

/* hora en que se tomó la papeleta (la manda el celular al capturarla); si no viene o no es creíble, queda vacía */
function papeletaTDe(x: unknown, ref: number): string {
  const n = Number(x); if (!Number.isFinite(n) || n < ref - 7 * 864e5 || n > ref + 60e3) return "";
  return new Date(n).toISOString();
}
/* piezas: con serie (escaneada) o, en ELK, lente y lens adapter sin código (solo cantidad, sinCod).
   Una pieza sin serie y sin sinCod se descarta. */
/* piezas sin código por línea: ELK lente y lens adapter; Scorpion y Gecko solo lens adapter */
const SIN_COD = { ELK: ["Lente", "Lens adapter"], Scorpion: ["Lens adapter"], Gecko: ["Lens adapter"] } as Record<string, string[]>;
/* tipo de pieza: uno de la lista, o un nombre libre (otra pieza) de hasta 40 letras */
const tipoPieza = (x: unknown) => { if (TIPOS_PIEZA.includes(x as string)) return x as string; const t = txt(x, 40); return t.length >= 2 ? t : "Otro"; };
function piezasDe(d: any, linea: string, sin: boolean) {
  const lista = Array.isArray(d.piezas) ? d.piezas.slice(0, 100) : [];
  if (sin) return lista.map((p: any) => ({ tipo: tipoPieza(p?.tipo), serie: "" }));
  return lista.map((p: any) => ({ tipo: tipoPieza(p?.tipo), serie: txt(p?.serie, 80), sinCod: p?.sinCod === true && !!SIN_COD[linea]?.includes(p?.tipo) }))
    .filter((p: any) => p.serie || p.sinCod);
}
/* lo que se puede cambiar de un registro (linea, falla, piezas…): valida y arma el registro sin tocar la fecha, la persona ni el turno */
function armar(d: any, base: any) {
  const v = validar(d);
  if (!v.ok) return v;
  const sin = d.sinSerie === true;
  const just = txt(d.justificacion, 300);
  const piezas = piezasDe(d, v.v.linea, sin);
  return { ok: true as const, v: v.v, sin, just, piezas };
}

export async function mrb(req: Request, ruta: string[], s: Sesion, admin: boolean): Promise<Response> {
  const [a] = ruta; const M = req.method;
  const body = async () => { try { return await req.json(); } catch { return {}; } };
  try {
    if (a === "registro" && M === "POST") {
      const d = await body();
      const a1 = armar(d, null);
      if (!a1.ok) return err(a1.error);
      const { v, sin, just, piezas } = a1;
      if (sin && !(await opciones()).sinSerie) return err("El registro sin serie no está activado (lo activa el administrador en Configuración).", 403);
      if (sin && just.length < 10) return err("Escribe la justificación del registro sin serie (mínimo 10 letras).");
      if (!piezas.length) return err(sin ? "Indica cuántas piezas son." : "Escanea al menos una pieza.");
      const papeleta = txt(d.papeleta, 60).replace(/[^\w-]/g, "");
      if (!papeleta) return err("Falta la foto de la papeleta llena.");
      const t = Date.now(), { turno, dia } = turnoDe(t);
      const pr = await precios();
      const dinero = Math.round(piezas.reduce((acc: number, p: any) => acc + (pr[p.tipo] || 0), 0) * 100) / 100;
      const key = `r/${mesDe(t)}/${t.toString(36)}-${rid()}`;
      const pT = papeletaTDe(d.papeletaT, t);
      const r = { key, t, fecha: new Date(t).toISOString(), dia, turno, num: s.num, nombre: s.nombre, ...v, piezas, dinero, papeleta, papeletaT: pT,
                  sinSerie: sin, justificacion: sin ? just : "", vista: "scrap", origen: "captura" };
      await st().setJSON(key, r);
      return json({ ok: true, registro: r }, 201);
    }
    if (a === "registros" && M === "GET") {
      const u = new URL(req.url);
      const meses = Math.min(24, Math.max(1, Number(u.searchParams.get("meses")) || 6));
      const out: any[] = [];
      for (let i = 0; i < meses; i++) {
        const d = local(Date.now()); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i);
        const { blobs } = await st().list({ prefix: `r/${d.toISOString().slice(0, 7)}/` });
        const vals = await Promise.all(blobs.map(b => st().get(b.key, { type: "json" })));
        vals.forEach(v => v && out.push(v));
      }
      out.sort((x, y) => y.t - x.t);
      return json({ registros: out, turnoAhora: turnoDe(Date.now()), catalogo: { lineas: LINEAS, submodelos: SUBMODELOS, fallas: FALLAS, targets: TARGETS, tipos: TIPOS_PIEZA, precio: await precios(), opciones: await opciones() }, admin });
    }
    if (a === "precios" && M === "POST") {
      if (!admin) return err("Solo el administrador (con su contraseña) cambia los precios.", 403);
      const { precio } = await body();
      const limpio: Record<string, number> = {};
      for (const t of TIPOS_PIEZA) { const n = Number(precio?.[t]); if (precio?.[t] !== undefined) { if (!Number.isFinite(n) || n < 0 || n > 1000) return err(`Precio no válido para ${t}.`); limpio[t] = Math.round(n * 100) / 100; } }
      await st().setJSON("precios", limpio);
      return json({ ok: true, precio: await precios() });
    }
    if (a === "opciones" && M === "POST") {
      if (!admin) return err("Solo el administrador (con su contraseña) cambia las opciones.", 403);
      const b = await body();
      await st().setJSON("opciones", { sinSerie: b.sinSerie === true });
      return json({ ok: true, opciones: await opciones() });
    }
    /* importación de registros viejos (scrap o fallas). Repetir el mismo id actualiza el registro: sirve para ir corrigiendo. */
    if (a === "importar" && M === "POST") {
      if (!admin) return err("Solo el administrador (con su contraseña) importa registros.", 403);
      const b = await body();
      const lista = Array.isArray(b.registros) ? b.registros.slice(0, 2000) : [];
      if (!lista.length) return err("No hay registros en el archivo.");
      let nuevos = 0, actualizados = 0; const errores: string[] = [];
      const pr = await precios();
      for (const [i, x] of lista.entries()) {
        const t = typeof x?.t === "number" ? x.t : Date.parse(String(x?.fecha || ""));
        const linea = txt(x?.linea, 20);
        if (!Number.isFinite(t) || !LINEAS.includes(linea)) { errores.push(`Renglón ${i + 1}: falta la fecha o la línea.`); continue; }
        const vista = x?.vista === "falla" ? "falla" : "scrap";
        const falla = txt(x?.falla, 40) || "Otro";
        const modelo = txt(x?.modelo, 10), enfoque = txt(x?.enfoque, 4), foco = txt(x?.foco, 4), target = txt(x?.target, 12);
        const tipo = TIPOS_PIEZA.includes(x?.tipo) ? x.tipo : "Lente";
        const n = Math.min(100, Math.max(0, Math.round(Number(x?.piezas) || 0)));
        const piezas = Array.from({ length: n }, () => ({ tipo, serie: "" }));
        const partes = [linea, modelo, falla === "SFR" ? "SFR" : falla, enfoque, target].filter(Boolean);
        const id = txt(x?.id, 80).replace(/[^\w-]/g, "") || `${t}-${i}`;
        const key = `r/${mesDe(t)}/imp-${id}`;
        const previo = await st().get(key, { type: "json" });
        const dinero = Math.round(piezas.reduce((acc, p) => acc + (pr[p.tipo] || 0), 0) * 100) / 100;
        const { turno, dia } = turnoDe(t);
        const papeleta = txt(x?.papeleta, 60).replace(/[^\w-]/g, "");
        const r = { key, t, fecha: new Date(t).toISOString(), dia, turno, num: txt(x?.num, 20) || "importado", nombre: txt(x?.nombre, 80) || "Importado",
          linea, modelo, falla, enfoque, foco, target, etiqueta: partes.join(" - "), piezas, dinero, papeleta,
          sinSerie: true, justificacion: txt(x?.justificacion, 300) || "Registros viejos (importados, sin número de serie)", vista, origen: "importado", texto: txt(x?.texto, 200) };
        await st().setJSON(key, r);
        previo ? actualizados++ : nuevos++;
      }
      return json({ ok: true, nuevos, actualizados, errores });
    }
    if (a === "turno" && M === "GET") return json(turnoDe(Date.now()));
    /* editar: el autor (primeras 24 h) o el admin corrigen un registro. No se borra: se corrige.
       Se conservan la fecha, el turno, la persona que lo registró y el origen. La papeleta cambia solo si mandan una nueva. */
    if (a === "editar" && M === "POST") {
      const d = await body();
      const previo = (await st().get(txt(d.key, 120), { type: "json" })) as any;
      if (!previo) return err("No existe.", 404);
      if (!admin && !(previo.num === s.num && Date.now() - previo.t < 864e5)) return err("Solo quien lo registró (en las primeras 24 h) o el administrador pueden editarlo.", 403);
      const a1 = armar(d, previo);
      if (!a1.ok) return err(a1.error);
      const { v, sin, just, piezas } = a1;
      if (sin && !(await opciones()).sinSerie) return err("El registro sin serie no está activado (lo activa el administrador en Configuración).", 403);
      if (sin && just.length < 10) return err("Escribe la justificación del registro sin serie (mínimo 10 letras).");
      if (!piezas.length) return err(sin ? "Indica cuántas piezas son." : "Escanea al menos una pieza.");
      const nueva = txt(d.papeleta, 60).replace(/[^\w-]/g, "");
      const pr = await precios();
      const dinero = Math.round(piezas.reduce((acc: number, p: any) => acc + (pr[p.tipo] || 0), 0) * 100) / 100;
      const r = { ...previo, ...v, piezas, dinero, papeleta: nueva || previo.papeleta, papeletaT: nueva ? papeletaTDe(d.papeletaT, Date.now()) : (previo.papeletaT || ""), sinSerie: sin, justificacion: sin ? just : "",
                  editado: { t: Date.now(), num: s.num, nombre: s.nombre } };
      await st().setJSON(previo.key, r);
      return json({ ok: true, registro: r });
    }
    return err("Ruta no encontrada.", 404);
  } catch (e: any) { return err(e?.message || "Error"); }
}
