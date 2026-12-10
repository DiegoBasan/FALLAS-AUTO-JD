/* Mantenimientos por estación: checklist (pasos, notas y fotos) que hace ingeniería, la gente lo sigue y lo marca,
   al terminar queda la fecha del último mantenimiento (no cambia la etiqueta, que se pone aparte). También el último backup, con fecha elegida.
   Todo bajo /api/mant/*. Blobs "mant" (con "-prueba" fuera de producción, ver entorno.mts):
     est/<id>      → { checklist:{bloques, act, por}, ultimo:{t, num, nombre, hechos, total, nota}, etiqueta (t de vencimiento), backup:{t, num, nombre} }
     h/<id>/<t36>  → historial { tipo: mant | backup | checklist, t, num, nombre, ... }
   Permisos: ver, marcar, terminar, registrar backup y agregar notas con foto o video = cualquiera con cuenta · editar checklist = técnico o más (EDITA). */
import { rango, type Sesion } from "./auth.mts";
import { store } from "./entorno.mts";

export const ESTACIONES = [
  "front-assy-scorpion", "final-assy-scorpion", "lens-adapter-moose-scorpion", "back-assy-moose-scorpion",
  "front-assy-moose", "final-assy-moose", "brackets-assy-moose",
  "lens-adapter-gecko", "ampseal-attach-gecko", "bottom-attach-gecko", "leds-attach-gecko", "moisture-absorber-gecko", "final-assy-gecko", "cartridge-attach-gecko", "gasket-attach-gecko",
  "lens-adapter-elk", "front-assy-elk", "final-assy-elk",
  "housing-attach-infurrow", "camera-attach-infurrow", "brackets-assy-infurrow",
  "dispensing-alignment-1", "dispensing-alignment-2", "dogbone-scorpion",
];
const st = () => store("mant");
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (m: string, s = 400) => json({ error: m }, s);
const txt = (v: unknown, max = 300) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, max);

/* rutina base de mantenimiento Gecko (de Diego): aplica a todas las de Gecko menos cartridge y gasket.
   Se muestra mientras nadie haya guardado un checklist propio; al guardar, se reemplaza. */
export const RUTINA_GECKO = [
  "Recoger todos los tornillos tirados dentro y fuera de la estación, incluyendo los que puedan estar desfasados o estorbando en el feeder de tornillos.",
  "Con una toalla con alcohol, limpiar toda la superficie: el feeder, el gantry, la fixtura, láminas, etc.",
  "Validar que los sensores de los clamps hagan buen contacto y que sus tuercas estén bien apretadas, correspondientes a las marcas de apriete.",
  "Revisar que el filtro de aire no esté sucio; si está sucio, cambiar el filtro.",
  "Revisar el ruteo de los cables que pasan por la oruga: que ninguno se esté ahorcando, que todos estén bien acomodados, que ninguna corbata esté cortando el cable, y que los conectores de la cámara y del torque estén bien apretados.",
  "Revisar las marcas de la fixtura: que no se hayan recorrido, dañado o aflojado. La pieza debe quedar fija, sin margen de movimiento, y debe poderse colocar y retirar sin problema.",
];
const GECKO_RUTINA = ["lens-adapter-gecko", "ampseal-attach-gecko", "bottom-attach-gecko", "leds-attach-gecko", "moisture-absorber-gecko", "final-assy-gecko"];
async function leer(id: string) {
  const d = ((await st().get(`est/${id}`, { type: "json" })) as any) || { checklist: { bloques: [] } };
  if (!(d.checklist?.bloques || []).length && GECKO_RUTINA.includes(id))
    d.checklist = { bloques: RUTINA_GECKO.map(txt => ({ t: "paso", txt })), act: null, por: "Rutina base Gecko", plantilla: true };
  return d;
}
async function historial(id: string, tipo: string, d: Record<string, unknown>, s: Sesion) {
  const t = Date.now(); await st().setJSON(`h/${id}/${t.toString(36)}`, { tipo, t, num: s.num, nombre: s.nombre, ...d });
}

/* Nivel mínimo para editar checklists (pasos, notas, fotos y videos). Cambiar aquí si vuelve a ser solo ingeniería. */
const EDITA = "tecnico";

export async function mant(req: Request, ruta: string[], s: Sesion, admin: boolean): Promise<Response> {
  const [a, id] = ruta; const M = req.method;
  const body = async () => { try { return await req.json(); } catch { return {}; } };
  const editor = admin || rango(s.nivel) >= rango(EDITA);
  try {
    if (a === "estado" && M === "GET") {   // resumen de todas las estaciones para la pantalla principal
      const est = await Promise.all(ESTACIONES.map(async e => { const d = await leer(e);
        return { id: e, pasos: (d.checklist?.bloques || []).filter((b: any) => b.t === "paso").length, ultimo: d.ultimo || null, etiqueta: d.etiqueta || null, backup: d.backup || null }; }));
      return json({ estaciones: est, editor });
    }
    if (!ESTACIONES.includes(id)) return err("Estación desconocida.", 404);
    if (a === "est" && M === "GET") {
      const d = await leer(id);
      const { blobs } = await st().list({ prefix: `h/${id}/` });
      const keys = blobs.map(b => b.key).sort().reverse().slice(0, 30);
      const hist = (await Promise.all(keys.map(k => st().get(k, { type: "json" })))).filter(Boolean);
      return json({ ...d, historial: hist, editor });
    }
    if (a === "checklist" && M === "POST") {
      if (!editor) return err("Tu nivel no puede editar el checklist.", 403);
      const b = await body();
      const bloques = (Array.isArray(b.bloques) ? b.bloques : []).slice(0, 150).map((x: any) => {
        const t = ["paso", "nota", "foto"].includes(x?.t) ? x.t : "paso";
        return t === "foto" ? { t, foto: txt(x.foto, 60).replace(/[^\w-]/g, ""), cap: txt(x.cap, 300), video: !!x.video } : { t, txt: txt(x.txt, 2000) };
      }).filter((x: any) => (x.t === "foto" ? x.foto : x.txt));
      const d = await leer(id);
      d.checklist = { bloques, act: new Date().toISOString(), por: s.nombre };
      await st().setJSON(`est/${id}`, d);
      await historial(id, "checklist", { pasos: bloques.filter((x: any) => x.t === "paso").length }, s);
      return json({ ok: true, checklist: d.checklist });
    }
    if (a === "realizar" && M === "POST") {
      const b = await body();
      const d = await leer(id), total = (d.checklist?.bloques || []).filter((x: any) => x.t === "paso").length;
      const hechos = Math.max(0, Math.min(total, Math.round(Number(b.hechos) || 0)));
      const t = Date.now();
      /* terminar el mantenimiento NO cambia la etiqueta: esa fecha se pone aparte, cuando se cambia la etiqueta física (una vez al mes) */
      d.ultimo = { t, num: s.num, nombre: s.nombre, hechos, total, nota: txt(b.nota, 500) };
      await st().setJSON(`est/${id}`, d);
      await historial(id, "mant", { hechos, total, nota: d.ultimo.nota }, s);
      return json({ ok: true, ultimo: d.ultimo, etiqueta: d.etiqueta || null });
    }
    if (a === "backup" && M === "POST") {
      const b = await body();
      /* el backup puede ser de hoy o de una fecha pasada (cuando se hizo y no se registró a tiempo) */
      const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b.fecha || ""));
      const t = f ? Date.UTC(+f[1], +f[2] - 1, +f[3], 18) : Date.now();   // mediodía de la planta
      if (f && (Number.isNaN(t) || t > Date.now() + 864e5)) return err("La fecha del backup no puede ser futura.");
      if (f && t < Date.UTC(2015, 0, 1)) return err("Revisa la fecha del backup.");
      const d = await leer(id);
      d.backup = { t, num: s.num, nombre: s.nombre, nota: txt(b.nota, 300), fecha: f ? String(b.fecha) : "" };
      await st().setJSON(`est/${id}`, d);
      await historial(id, "backup", { nota: d.backup.nota, fecha: d.backup.fecha }, s);
      return json({ ok: true, backup: d.backup });
    }
    if (a === "etiqueta" && M === "POST") {   // la fecha que dice la etiqueta (cualquiera con cuenta de técnico o más)
      if (!admin && rango(s.nivel) < rango("tecnico")) return err("Tu nivel no puede cambiar la etiqueta.", 403);
      const b = await body(); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b.fecha || ""));
      if (!m) return err("Fecha inválida.");
      const t = Date.UTC(+m[1], +m[2] - 1, +m[3] + 1, 5, 59);   // 23:59 del día, hora de la planta (UTC-6)
      const d = await leer(id); d.etiqueta = t;
      await st().setJSON(`est/${id}`, d);
      await historial(id, "etiqueta", { fecha: String(b.fecha) }, s);
      return json({ ok: true, etiqueta: t });
    }
    if (a === "nota" && M === "POST") {   // notas y fotos al final del mantenimiento (cualquiera con cuenta)
      const b = await body();
      const txt = String(b.txt || "").trim().slice(0, 1000);
      const foto = /^[\w-]{4,80}$/.test(String(b.foto || "")) ? String(b.foto) : "";
      if (!txt && !foto) return err("Escribe una nota o agrega una foto.");
      await historial(id, "nota", { txt, foto, video: !!b.video && !!foto }, s);
      return json({ ok: true });
    }
    return err("Ruta no encontrada.", 404);
  } catch (e: any) { return err(e?.message || "Error"); }
}
