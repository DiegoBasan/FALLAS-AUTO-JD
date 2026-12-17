/* Inventario de spare (JD Fallas → /inventario/). Todo bajo /api/inv/*.
   Blobs, store "inventario" (consistencia fuerte):
     doc      → { seq, items: { <id>: Item } }   (un solo documento; se escribe con etag para no pisar cambios)
     config   → { categorias, lineas, gavetas }   (gaveta = {id, n, tipo: piso | reja | maquina}; dibujo fijo, sin niveles)
     interposers / puntas → { <tipo>: {b, m} }  (b = buenos, m = malos; contadores que se suman o restan)
     m/<YYYY-MM>/<t36>-<r>  → movimiento (alta, entrada, retiro, edicion, baja, deshacer)
   Permisos: ver, retirar, entrada y agregar material (con fotos) = cualquiera con cuenta · editar / lotes = técnico o más · configuración = ingeniero o más · eliminar = ingeniero o más. */
import { getStore } from "@netlify/blobs";
import { rango, type Sesion } from "./auth.mts";

type Item = {
  id: string; pn: string; auto: boolean; desc: string; cant: number; min: number;
  cat: string; lineas: string[]; marca: string; equipo: string;
  gaveta: string; caja?: string; lugar: string; foto: string; fotos?: string[]; creado: string; act: string; por: string;
};
type Doc = { seq: number; items: Record<string, Item> };

const TIPOS_GAV = ["piso", "reja", "maquina"];
const GRUPOS: Record<string, { key: string; tipos: string[]; titulo: string; nombre: (t: string) => string }> = {
  interposers: { key: "interposers", titulo: "Interposer", tipos: ["elk", "scorpion", "moose", "gecko"],
    nombre: t => ({ elk: "ELK", scorpion: "Scorpion", moose: "Moose", gecko: "Gecko" } as Record<string, string>)[t] },
  puntas: { key: "puntas", titulo: "Punta Gecko", tipos: ["t5", "t8", "t9", "t20"],
    nombre: t => ({ t5: "Torx T5 · Bot / Led", t8: "Torx T8 · Led", t9: "Torx T9 · Moinsture", t20: "Torx T20 · Final" } as Record<string, string>)[t] },
};
const base = (tipos: string[]) => Object.fromEntries(tipos.map(t => [t, { b: 0, m: 0 }]));
export const CONFIG_BASE = {
  categorias: ["Sensores", "Neumática", "Control (PLC / drivers)", "Cables", "PC / cómputo", "Fixtura", "Torque", "Keyence / visión",
    "Pogos e interposers", "Dispensado (DELO, agujas, motor)", "UV / óptica", "Mecánica (tornillería, rodamientos)", "Otros"],
  lineas: ["Gecko", "ELK", "Scorpion", "Moose", "Infurrow", "Spare"],
  gavetas: [
    { id: "g1", n: "Gaveta Piso", tipo: "piso" },
    { id: "g2", n: "Gaveta de reja", tipo: "reja" },
    { id: "kasalis-scorpion", n: "Kasalis Scorpion", tipo: "maquina" },
    { id: "kasalis-elk", n: "Kasalis ELK", tipo: "maquina" },
  ],
};

import { store } from "./entorno.mts";
const st = () => store("inventario");
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (m: string, s = 400) => json({ error: m }, s);
const txt = (v: unknown, max = 300) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const num = (v: unknown, def = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : def; };
const rid = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
const mes = (d = new Date()) => new Date(d.getTime() - 6 * 3600e3).toISOString().slice(0, 7);

async function leerDoc(): Promise<{ doc: Doc; etag?: string }> {
  const r = await st().getWithMetadata("doc", { type: "json" });
  return r ? { doc: r.data as Doc, etag: r.etag } : { doc: { seq: 0, items: {} } };
}
/* lee-modifica-escribe con etag; reintenta si alguien escribió al mismo tiempo */
async function mutar<T>(fn: (doc: Doc) => T | Promise<T>): Promise<T> {
  for (let i = 0; i < 6; i++) {
    const { doc, etag } = await leerDoc();
    const out = await fn(doc);
    // INV_SIN_ETAG=1 solo para probar con `netlify dev` (el simulador local de Blobs no respeta onlyIfMatch)
    const r = Netlify.env.get("INV_SIN_ETAG") === "1" ? await st().setJSON("doc", doc)
      : etag ? await st().setJSON("doc", doc, { onlyIfMatch: etag }) : await st().setJSON("doc", doc, { onlyIfNew: true });
    if (r.modified) return out;
    await new Promise(res => setTimeout(res, 80 + Math.random() * 200));
  }
  throw new Error("Otra persona estaba guardando al mismo tiempo. Intenta otra vez.");
}
async function getConfig(): Promise<typeof CONFIG_BASE> {
  const c = (await st().get("config", { type: "json" })) as any;
  if (!c) return CONFIG_BASE;
  // configuraciones viejas (con áreas y gavetas "alta" por niveles) se leen con el formato nuevo
  return { categorias: c.categorias || CONFIG_BASE.categorias, lineas: c.lineas || CONFIG_BASE.lineas,
    gavetas: (c.gavetas || CONFIG_BASE.gavetas).map((g: any) => ({ id: g.id, n: g.n, tipo: TIPOS_GAV.includes(g.tipo) ? g.tipo : "piso" })) };
}

/* cajas: dibujo de cada caja dentro de su gaveta (secciones de la gaveta de piso, áreas, etc.). Solo el admin las cambia. */
const DISENOS = ["carton", "toolbox", "separador", "gris", "grande", "personal", "area"];
const cfgGavetaIds = (c: { gavetas: { id: string }[] }) => c.gavetas.map(g => g.id);
async function getCajas(): Promise<any[]> { return ((await st().get("cajas", { type: "json" })) as any[]) || []; }
function limpiarCaja(x: any, prev?: any) {
  const n = (v: unknown, a: number, b: number, def: number) => { const k = Number(v); return Number.isFinite(k) ? Math.min(b, Math.max(a, k)) : def; };
  return { id: prev?.id || txt(x?.id, 30).replace(/[^\w-]/g, "") || "c" + rid(), gaveta: txt(x?.gaveta, 40),
    nombre: txt(x?.nombre, 60), diseno: DISENOS.includes(x?.diseno) ? x.diseno : "carton",
    color: /^#[0-9a-fA-F]{6}$/.test(String(x?.color)) ? String(x.color) : "#C9A46A",
    x: n(x?.x, 0, 100, 5), y: n(x?.y, 0, 100, 5), w: n(x?.w, 4, 100, 20), h: n(x?.h, 4, 100, 14) };
}
async function movimiento(m: Record<string, unknown>, s: Sesion) {
  const t = Date.now(), key = `m/${mes()}/${t.toString(36)}-${rid()}`;
  const mv = { key, t, fecha: new Date(t).toISOString(), num: s.num, nombre: s.nombre, ...m };
  await st().setJSON(key, mv);
  return mv;
}
async function movs({ meses = 2, item, limite = 500 }: { meses?: number; item?: string; limite?: number }) {
  const out: any[] = [];
  for (let i = 0; i < meses && out.length < limite; i++) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const { blobs } = await st().list({ prefix: `m/${mes(d)}/` });
    const keys = blobs.map(b => b.key).sort().reverse();
    const vals = await Promise.all(keys.slice(0, limite * 2).map(k => st().get(k, { type: "json" })));
    for (const v of vals as any[]) if (v && (!item || v.id === item)) out.push(v);
  }
  return out.sort((a, b) => b.t - a.t).slice(0, limite);
}

function limpiarItem(d: any, cfg: typeof CONFIG_BASE, base?: Item): Omit<Item, "id" | "pn" | "auto" | "creado" | "act" | "por"> {
  const g = cfg.gavetas.find(x => x.id === d.gaveta);
  /* varias fotos por material: `fotos` es la lista completa; `foto` queda como la primera (compatibilidad) */
  const fb: unknown[] = Array.isArray(d.fotos) ? d.fotos : d.foto != null ? [d.foto] : (base?.fotos ?? (base?.foto ? [base.foto] : []));
  const fotos = fb.map(x => txt(x, 60).replace(/[^\w-]/g, "")).filter(Boolean).slice(0, 12);
  return {
    desc: txt(d.desc ?? base?.desc, 300), cant: Math.max(0, num(d.cant ?? base?.cant)),
    min: Math.max(0, num(d.min ?? base?.min)), cat: txt(d.cat ?? base?.cat, 80),
    lineas: (Array.isArray(d.lineas) ? d.lineas : base?.lineas || []).map((x: unknown) => txt(x, 30)).filter(Boolean).slice(0, 10),
    marca: txt(d.marca ?? base?.marca, 80), equipo: txt(d.equipo ?? base?.equipo, 120),
    gaveta: g ? g.id : txt(base?.gaveta, 40),
    /* caja dentro de la gaveta; si cambian de gaveta y no mandan caja, se quita (la caja era de la otra gaveta) */
    caja: d.caja !== undefined ? txt(d.caja, 40).replace(/[^\w-]/g, "") : (g && base && g.id !== base.gaveta ? "" : txt(base?.caja, 40)),
    lugar: txt(d.lugar ?? base?.lugar, 120),
    foto: fotos[0] || "", fotos,
  };
}
const CAMPOS: (keyof Item)[] = ["pn", "desc", "cant", "min", "cat", "lineas", "caja", "marca", "equipo", "gaveta", "lugar", "foto", "fotos"];

export async function inv(req: Request, ruta: string[], s: Sesion, admin: boolean): Promise<Response> {
  const [a] = ruta; const M = req.method;
  const puede = (n: "operador" | "tecnico" | "ingeniero") => admin || rango(s.nivel) >= rango(n);
  const body = async () => { try { return await req.json(); } catch { return {}; } };
  try {
    if (a === "estado" && M === "GET") {
      const [{ doc }, config, ultimos, ip, pu] = await Promise.all([leerDoc(), getConfig(), movs({ meses: 2, limite: 15 }), st().get("interposers", { type: "json" }), st().get("puntas", { type: "json" })]);
      return json({ config, cajas: await getCajas(), items: Object.values(doc.items), ultimos, interposers: { ...base(GRUPOS.interposers.tipos), ...(ip as any || {}) }, puntas: { ...base(GRUPOS.puntas.tipos), ...(pu as any || {}) }, gfotos: (await st().get("gfotos", { type: "json" })) || {}, permisos: { agregar: true, cajas: admin, editar: puede("tecnico"), config: puede("ingeniero"), admin, nivelAdmin: s.nivel === "admin", num: s.num } });
    }
    /* fotos de gaveta: una general o por sección (varias piezas en una foto); técnico o más */
    if (a === "gfoto" && M === "POST") {
      if (!puede("tecnico")) return err("Solo técnico o más sube fotos de gaveta.", 403);
      const d = await body(); const cfg = await getConfig();
      const gid = txt(d.gaveta, 40);
      if (!cfg.gavetas.some(g => g.id === gid)) return err("Gaveta no válida.");
      const all: any = (await st().get("gfotos", { type: "json" })) || {};
      const lista: any[] = Array.isArray(all[gid]) ? all[gid] : [];
      if (d.quitar) all[gid] = lista.filter(x => x.id !== txt(d.quitar, 60));
      else {
        const foto = txt(d.foto, 60).replace(/[^\w-]/g, "");
        if (!foto) return err("Falta la foto.");
        const general = !!d.general;   /* la foto general de la gaveta es una sola: la nueva reemplaza a la anterior */
        const base2 = general ? lista.filter(x => !x.general) : lista;
        base2.push({ id: foto, nombre: general ? "General" : (txt(d.nombre, 60) || "Sección"), general, t: Date.now(), por: s.nombre });
        all[gid] = base2.slice(-40);
      }
      await st().setJSON("gfotos", all);
      return json({ ok: true, fotos: all[gid] || [] });
    }
    if (a === "movs" && M === "GET") {
      const u = new URL(req.url);
      return json({ movs: await movs({ meses: Math.min(24, num(u.searchParams.get("meses"), 3) || 3), item: u.searchParams.get("item") || undefined, limite: 2000 }) });
    }
    if (a === "cajas" && M === "POST") {
      if (!admin) return err("Solo el admin cambia las cajas (con su contraseña).", 403);
      const d = await body(); const lista = await getCajas();
      if (d.op === "borrar") {
        const quitada = lista.find(x => x.id === d.id); if (!quitada) return err("Esa caja ya no existe.", 404);
        await st().setJSON("cajas", lista.filter(x => x.id !== d.id));
        await mutar(doc => { for (const it of Object.values(doc.items)) if (it.caja === d.id) it.caja = ""; });
        return json({ ok: true, cajas: lista.filter(x => x.id !== d.id) });
      }
      if (d.op === "guardar" || d.op === "mover") {
        const prev = lista.find(x => x.id === d.caja?.id || x.id === d.id);
        const c = limpiarCaja(d.caja || { ...prev, ...d }, prev);
        if (!c.gaveta || !(cfgGavetaIds(await getConfig())).includes(c.gaveta)) return err("Esa gaveta no existe.");
        const nueva = prev ? lista.map(x => x.id === prev.id ? { ...x, ...c } : x) : [...lista, c];
        await st().setJSON("cajas", nueva);
        return json({ ok: true, cajas: nueva, caja: c });
      }
      return err("Operación inválida.");
    }
    if (a === "config") {
      if (M === "GET") return json({ config: await getConfig() });
      if (!puede("ingeniero")) return err("La configuración la cambia un ingeniero o admin.", 403);
      const d = await body(), c = d.config || {};
      const cfg = {
        categorias: (c.categorias || []).map((x: unknown) => txt(x, 60)).filter(Boolean),
        lineas: (c.lineas || []).map((x: unknown) => txt(x, 30)).filter(Boolean),
        gavetas: (c.gavetas || []).map((x: any) => ({ id: txt(x.id, 30).replace(/[^\w-]/g, "") || "g" + rid(), n: txt(x.n, 80), tipo: TIPOS_GAV.includes(x.tipo) ? x.tipo : "piso" })).filter((x: any) => x.n),
      };
      if (!cfg.gavetas.length) return err("Debe quedar al menos una gaveta.");
      await st().setJSON("config", cfg);
      await movimiento({ tipo: "config", desc: "Configuración actualizada" }, s);
      return json({ ok: true, config: cfg });
    }
    /* contadores de buenos / malos: interposers y puntas Gecko (técnico o más) */
    if (a === "contador" && M === "POST") {
      if (!puede("tecnico")) return err("Tu nivel no puede cambiar este conteo.", 403);
      const d = await body(); const g = GRUPOS[String(d.grupo)]; const tipo = String(d.tipo || "");
      if (!g || !g.tipos.includes(tipo)) return err("Tipo de conteo inválido.");
      const MOV = ["b2m", "m2r", "r2b"];
      if (g.key === "puntas" && (d.campo === "m" || d.campo === "r" || MOV.includes(d.mover))) return err("Las puntas solo se cuentan como buenas (surtir o retirar).");
      let antes: any, despues: any;
      for (let i = 0; i < 6; i++) {
        const r = await st().getWithMetadata(g.key, { type: "json" });
        const c: any = { ...base(g.tipos), ...((r?.data as any) || {}) }; antes = { ...c[tipo] };
        if (MOV.includes(d.mover)) {   /* mover piezas entre buenos, en reparación y malos */
          const n = Math.max(1, Math.round(Number(d.cant) || 1));
          const [de, a2] = d.mover === "b2m" ? ["b", "m"] : d.mover === "m2r" ? ["m", "r"] : ["r", "b"];
          const hay = Number(c[tipo][de]) || 0;
          if (hay < n) return err(`Solo hay ${hay} ${de === "b" ? "buenos" : de === "m" ? "malos" : "en reparación"}.`);
          c[tipo] = { b: c[tipo].b || 0, m: c[tipo].m || 0, r: c[tipo].r || 0, [de]: hay - n, [a2]: (Number(c[tipo][a2]) || 0) + n };
        } else { const campo = d.campo === "m" ? "m" : d.campo === "r" ? "r" : "b", delta = Math.round(Number(d.delta) || 0); if (!delta) return err("Cantidad inválida.");
          c[tipo] = { b: c[tipo].b || 0, m: c[tipo].m || 0, r: c[tipo].r || 0, [campo]: Math.max(0, (Number(c[tipo][campo]) || 0) + delta) }; }
        despues = { ...c[tipo] };
        const w = Netlify.env.get("INV_SIN_ETAG") === "1" ? await st().setJSON(g.key, c)
          : r?.etag ? await st().setJSON(g.key, c, { onlyIfMatch: r.etag }) : await st().setJSON(g.key, c, { onlyIfNew: true });
        if (w.modified) break;
        if (i === 5) return err("Otra persona estaba guardando al mismo tiempo. Intenta otra vez.");
      }
      const nota = txt(d.nota, 300);
      await movimiento({ tipo: "contador", desc: `${g.titulo} ${g.nombre(tipo)}`, nota: `Buenos ${antes.b}→${despues.b} · Reparación ${antes.r || 0}→${despues.r || 0} · Malos ${antes.m}→${despues.m}${nota ? " · " + nota : ""}` }, s);
      const fin = await st().get(g.key, { type: "json" });
      return json({ ok: true, valores: { ...base(g.tipos), ...((fin as any) || {}) } });
    }
    if (a === "op" && M === "POST") {
      const d = await body(); const op = d.op; const cfg = await getConfig();
      if (op === "retiro") {
        const cant = num(d.cant); if (cant < 1) return err("Cantidad inválida.");
        const r = await mutar(doc => {
          const it = doc.items[d.id]; if (!it) throw new Error("No existe ese material.");
          if (it.cant < cant) throw new Error(`Solo hay ${it.cant}.`);
          const antes = it.cant; it.cant -= cant; it.act = new Date().toISOString(); it.por = s.nombre;
          return { it: { ...it }, antes };
        });
        const mv = await movimiento({ tipo: "retiro", id: d.id, pn: r.it.pn, desc: r.it.desc, delta: -cant, antes: r.antes, despues: r.it.cant, destino: txt(d.destino, 120), nota: txt(d.nota, 500) }, s);
        return json({ ok: true, item: r.it, mov: mv });
      }
      if (op === "deshacer") {
        const mios = (await movs({ meses: 2, limite: 300 })).filter(m => m.num === s.num && m.tipo === "retiro" && !m.deshecho);
        const m = mios[0]; if (!m) return err("No tienes retiros para deshacer.");
        const r = await mutar(doc => { const it = doc.items[m.id]; if (!it) throw new Error("Ese material ya no existe."); const antes = it.cant; it.cant += -m.delta; it.act = new Date().toISOString(); it.por = s.nombre; return { it: { ...it }, antes }; });
        await st().setJSON(m.key, { ...m, deshecho: true });
        const mv = await movimiento({ tipo: "deshacer", id: m.id, pn: r.it.pn, desc: r.it.desc, delta: -m.delta, antes: r.antes, despues: r.it.cant, nota: `Deshizo el retiro del ${new Date(m.t).toLocaleString("es-MX", { timeZone: "America/Chihuahua" })}` }, s);
        return json({ ok: true, item: r.it, mov: mv });
      }
      if (op === "entrada") {
        const cant = num(d.cant); if (cant < 1) return err("Cantidad inválida.");
        const r = await mutar(doc => { const it = doc.items[d.id]; if (!it) throw new Error("No existe ese material."); const antes = it.cant; it.cant += cant; it.act = new Date().toISOString(); it.por = s.nombre; return { it: { ...it }, antes }; });
        const mv = await movimiento({ tipo: "entrada", id: d.id, pn: r.it.pn, desc: r.it.desc, delta: cant, antes: r.antes, despues: r.it.cant, nota: txt(d.nota, 500) }, s);
        return json({ ok: true, item: r.it, mov: mv });
      }
      /* operadores pueden dar de alta material y agregar fotos; editar datos, lotes y el resto = técnico o más */
      const soloFotos = op === "editar" && Object.keys(d.cambios || {}).every(k => k === "fotos" || k === "foto");
      if (op !== "alta" && !soloFotos && !puede("tecnico")) return err("Tu nivel solo permite sacar y meter material.", 403);
      if (op === "alta") {
        const base = limpiarItem(d.item || {}, cfg);
        if (!base.desc) return err("Escribe la descripción.");
        const r = await mutar(doc => {
          let pn = txt(d.item?.pn, 80).toUpperCase(), auto = false;
          if (!pn) { doc.seq = (doc.seq || 0) + 1; pn = `AUT-${String(doc.seq).padStart(5, "0")}`; auto = true; }
          if (Object.values(doc.items).some(x => x.pn.toUpperCase() === pn)) throw new Error(`Ya existe ${pn}. Usa "Entrada" para sumar cantidad.`);
          const now = new Date().toISOString(), id = `${Date.now().toString(36)}${rid()}`;
          const it: Item = { id, pn, auto, ...base, creado: now, act: now, por: s.nombre };
          doc.items[id] = it; return it;
        });
        const mv = await movimiento({ tipo: "alta", id: r.id, pn: r.pn, desc: r.desc, delta: r.cant, antes: 0, despues: r.cant, nota: txt(d.nota, 500) }, s);
        return json({ ok: true, item: r, mov: mv }, 201);
      }
      if (op === "editar") {
        const r = await mutar(doc => {
          const it = doc.items[d.id]; if (!it) throw new Error("No existe ese material.");
          const viejo = { ...it }; const nuevo = limpiarItem(d.cambios || {}, cfg, it);
          const pn = txt(d.cambios?.pn ?? it.pn, 80).toUpperCase() || it.pn;
          Object.assign(it, nuevo, { pn, auto: pn === it.pn ? it.auto : false, act: new Date().toISOString(), por: s.nombre });
          const cambios = CAMPOS.filter(k => JSON.stringify(viejo[k]) !== JSON.stringify(it[k])).map(k => ({ campo: k, antes: viejo[k], despues: it[k] }));
          return { it: { ...it }, cambios, antes: viejo.cant };
        });
        if (!r.cambios.length) return json({ ok: true, item: r.it });
        const mv = await movimiento({ tipo: "edicion", id: d.id, pn: r.it.pn, desc: r.it.desc, delta: r.it.cant - r.antes, antes: r.antes, despues: r.it.cant, cambios: r.cambios, nota: txt(d.nota, 500) }, s);
        return json({ ok: true, item: r.it, mov: mv });
      }
      if (op === "lote") {
        const ids: string[] = (d.ids || []).slice(0, 500), c = d.cambios || {};
        const r = await mutar(doc => { let n = 0; for (const id of ids) { const it = doc.items[id]; if (!it) continue;
          Object.assign(it, limpiarItem({ ...it, ...c }, cfg, it), { act: new Date().toISOString(), por: s.nombre }); n++; } return n; });
        await movimiento({ tipo: "edicion", desc: `Edición en lote de ${r} materiales`, cambios: Object.keys(c).map(k => ({ campo: k, despues: c[k] })) }, s);
        return json({ ok: true, n: r });
      }
      if (op === "eliminar") {
        if (!puede("ingeniero")) return err("Solo ingeniero o admin puede eliminar.", 403);
        const r = await mutar(doc => { const it = doc.items[d.id]; if (!it) throw new Error("No existe ese material."); delete doc.items[d.id]; return it; });
        const mv = await movimiento({ tipo: "baja", id: r.id, pn: r.pn, desc: r.desc, delta: -r.cant, antes: r.cant, despues: 0, nota: txt(d.nota, 500) }, s);
        return json({ ok: true, mov: mv });
      }
      return err("Operación desconocida.");
    }
    return err("Ruta no encontrada.", 404);
  } catch (e: any) { return err(e?.message || "Error"); }
}
