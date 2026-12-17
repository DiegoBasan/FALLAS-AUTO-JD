# JD Fallas — contexto del proyecto

App (PWA, español) para que operadores, técnicos e ingenieros de las líneas de cámaras John Deere
resuelvan fallas: **Kasalis Pixid 500** (alineación activa) y estaciones de línea (**Gecko, Moose, Scorpion**, hornos).
Dueño / admin: Diego (ingeniero). Copia independiente de las apps `buscador-kasalis/` y `fallas-linea/` del repo
experimental `DiegoBasan/JD-AUTOMATION` (GitHub Pages). Este repo es privado y se publica en **Netlify**.

## Reglas de trabajo
- **NO hacer deploy a Netlify por cada cambio.** Se juntan los cambios en `main` y se publica **una sola vez** cuando Diego diga "smn" (cada deploy gasta 15 de 300 créditos del mes; en nov-2026 se acabaron). Antes de publicar, probar todo con `netlify dev`.
- Push directo a `main`. Mensajes de commit claros; sin identificadores de modelo.
- **Probar sin gastar créditos:** los deploys de rama / preview cuestan 0. En esos deploys (y en `netlify dev`) los datos van a stores con `-prueba` (`netlify/lib/entorno.mts`; se comparten solo `usuarios` y `config`) y la app muestra el aviso "MODO PRUEBA". Producción (`context.deploy.context === "production"`) usa los stores reales.
- UI en español, "operator friendly": directo, sin show, pasos completos visibles, iconos y separadores, funciona en celular con guantes y en compu.
- Nunca inventar datos técnicos como si fueran de piso: lo que complementa Claude va marcado `{{…}}` (se ve en morado).
- Validar con Playwright (Chromium en /opt/pw-browsers) a 390 px y 1280 px antes de subir; subir la versión de `CACHE` en `public/sw.js` cuando cambie algo.

## Estructura
- `public/` — lo que se publica.
  - Es **una sola app instalable** (iPhone: Safari → Compartir → Agregar a inicio): `manifest.webmanifest` (scope `/`), `sw.js` único (al instalar guarda todo lo de texto para usar la app sin señal; imágenes/PDF se guardan al abrirlos; archivos: lo guardado al instante y se actualiza por detrás; páginas: red con límite de 2.5 s; al volver la señal baja lo que falte; la API no se guarda), iconos en `icons/` + `apple-touch-icon.png` (mira de Kasalis; azul sin fondo en manifest/favicon; en `apple-touch-icon` y maskable: mira clara sobre negro, para que en iOS 26 modo transparente se vea la mira y el fondo quede de vidrio). Los `sw.js` de `buscador-kasalis/` y `fallas-linea/` solo desinstalan la versión vieja.
  - `shared/app.js` (en todas las páginas): barra de pestañas flotante estilo iOS 26 (cápsula de vidrio casi de lado a lado: Inicio · Kasalis · Línea · Docs · Cuenta), modo standalone, registro del service worker. Estilos de app en `shared/ui.css` (`.gnav`, `.seg`, `--nav-h`/`--pad-b`/`--fab-b`).
  - `index.html` Inicio: búsqueda general; arriba las 5 secciones principales (Fallas Kasalis, Fallas de línea, Inventario, MRB, Mantenimientos); atajos por línea; hasta abajo "Consulta y administración" (Documentos, Guías, Procesos, Panel admin). `cuenta/` Cuenta (mis aportaciones, notas, atajos, instalar). `login/` entrar.
  - `instrucciones/` **Instrucciones** (documentos paso a paso hechos por la gente: pasos, notas y fotos de cámara o galería). Rutas `#lista/<app>`, `#i/<id>`, `#editar/<id>`, `#nueva/<app>` (app = kasalis | linea). Editor de bloques con barra flotante (Texto · Cámara · Galería) que reemplaza al menú mientras se edita; borrador automático en el celular. Se abren desde el botón "＋ Instrucción" y la sección "Instrucciones de la gente" (`shared/instr.js`) en el inicio de Kasalis y de Línea. Pasan por revisión (pestaña Instrucciones del panel admin); si el autor edita una aprobada, regresa a revisión.
  - Sin zoom en toda la app (viewport + gestos bloqueados en `shared/app.js`). El color de la barra de estado sigue al tema elegido (`theme.js`).
  - Dentro de Kasalis y Línea las sub-secciones van en un control segmentado arriba (Kasalis: Fallas · Códigos · Guías; Línea: Fallas · Procesos). En Kasalis los iconos llevan el color de su estación (`ESTACIONES` en `app.js`: Alineación `#12A594`, Dispensado `#D6409F`, Software/MES `#3E63DD`, General `#5E6B78`); en Línea el color de la línea.
  - `buscador-kasalis/` Fallas Kasalis: `app.js`, `data/fallas.js` (modos de falla con `flujo`, `causas`, `tips`), `data/procedimientos.js` (guías del programa), `data/imagenes.js` (fotos por paso, separadas de los textos), `data/debug.js` (material en revisión, p. ej. desglose de videos de entrenamiento), `data/docs.js` (texto del manual para búsqueda), `fotos/`.
  - `fallas-linea/` Fallas de línea: `data/lineas.js` (`MAQ` colores, `FALLAS`, `PROCESOS`).
  - `shared/` — `txt.js` (marcas de fuente), `flow.js` (flujo fijo `flowFijo`), `procs.js` (guías inline), `explica.js` (explicador de líneas ARC/VIS/PRE del KsDispense), `kasalis.js` + `kasalis-codes.js` (códigos PLC/KSvision y HINTS), `theme.js`, `ui.css`.
  - PDFs/txt del manual y parámetros (referencias de `docs.js`).
- `public/docs/` — página Documentos (manual, códigos de error, parámetros, NPI, layout, equipos). `public/docs/confidencial/` (guía de fixtura Pixid 300 + imágenes) está en `.gitignore` mientras el repo sea público: se publica en Netlify desde una copia local (si un contenedor nuevo no la tiene: antes de publicar, bajarla del deploy anterior `https://<deployId>--jd-fallas.netlify.app/docs/confidencial/...` con una cookie de sesión válida y ponerla en `public/docs/confidencial/`; el deploy del MCP sí sube esa carpeta aunque esté en `.gitignore`); cuando el repo sea privado, quitarlo de `.gitignore` y subirlo. La sección Confidencial de la página solo aparece si el PDF existe en el sitio.
- `privado/` — **no está en el repo (repo público)**. Ahí iría material confidencial (p. ej. guía de diseño de fixtura Pixid 300, Kasalis Proprietary & Confidential); Diego lo tiene aparte. Nunca subirlo a un repo público; si el repo se vuelve privado, servirlo solo detrás del login.
- `netlify.toml` — publish `public`, funciones en `netlify/functions`.

## Marcas de fuente en los textos (shared/txt.js)
`{{…}}` Claude (morado, sin confirmar) · `[[d:…]]` Diego · `[[m:…]]` Téc. M. · `[[l:…]]` Téc. L. ·
`[[j:…]]` entrenador Kasalis · `[[e:…]]` equipo (chats) · sin marca = manual/documentación.
Se muestran como un puntito con la inicial al final del dato (la leyenda del pie se quitó; `LEYENDA` quedó vacía).

## Colores por máquina
Kasalis `#FF7F66` · Gecko `#8B5CF6` · Moose `#F08C00` · Scorpion `#2F6BFF` · Hornos `#8A8A90` · General `#5E6B78`.

## Cuentas, aportaciones y admin (YA FUNCIONA)
- **Se entra solo con el número de control** (sin contraseña; sesión de 180 días). Solo el panel `/admin/` pide la contraseña del admin (`/api/admin-login` → sesión con `adm:true`).
- `netlify/edge-functions/puerta.ts`: todo el sitio pide sesión (cookie firmada `jdf_s`), salvo `/login/`, `/api/*`, manifest, iconos y `sw.js`. `/admin/` solo admin con contraseña confirmada (si no, manda a `/login/?admin=1`).
- `netlify/functions/api.mts` (todo bajo `/api/*`): login con número, admin-login (contraseña del panel; la primera vez se crea), logout, cambiar contraseña del panel, aportaciones (crear, listar por `ref`, mías, de un usuario; admin: aprobar, rechazar, borrar), fotos, actividad (vistas y búsquedas por usuario y por día), stats, usuarios, accesos por nivel, tema ntfy.
- `netlify/lib/auth.mts` (HMAC + PBKDF2, Web Crypto) y `netlify/lib/secreto.mts` (llave de sesión y tema ntfy generados por el servidor y guardados en Blobs `config`; nunca en el código).
- Blobs: `instrucciones` (`<id>` → {app, titulo, desc, bloques:[{t:paso|nota|foto, txt|foto+cap}], num, nombre, estado…}; fotos aparte en `fotos` vía `POST /api/foto`), `usuarios`, `aportaciones` (clave `<ref>/<id>`, ref = `kasalis:<falla>`, `kasalis-p:<guía>`, `linea:<falla>`, `linea-p:<proceso>`), `fotos`, `actividad` (`<YYYY-MM-DD>/<num>`), `config`.
- Panel → Usuarios: alta, nivel, activar/desactivar, **corregir el número de control** y **quitar** usuarios. `/api/yo` corta la sesión de alguien borrado o desactivado.
- Admin inicial (Diego) ya activado. Si se perdiera, poner la variable de entorno `ADMIN_NUM` con su número: ese usuario reaparece sin contraseña y la primera que capture en el panel queda. Niveles: operador, tecnico, ingeniero, admin.
- Cliente: `public/shared/cuenta.js` (sesión, `track`, botón flotante ＋ Aportar, tarjetas de aportación, "Mis aportaciones"). Panel: `public/admin/index.html` (Aportaciones · Actividad · Usuarios · Accesos por nivel · Notificaciones).
- Notificaciones: push con ntfy (tema en el panel → Notificaciones) y correo con Netlify Forms (formulario oculto `aportacion` en `public/index.html`; activar en Netlify → Notifications).
- Aviso "Powered by Netlify" (plan gratis): se apaga en Netlify → Project configuration → General → Powered by Netlify badge (lo inyecta el servidor). Además `ui.css` oculta su iframe `#nl-badge-frame` con CSS.
- Deploy: hoy se publica con el comando del MCP de Netlify (`deploy-site`) con `NODE_USE_ENV_PROXY=1`. Cuando el repo esté en GitHub, conectarlo en Netlify para publicar al hacer push.

## Ideas siguientes
- Integrar aportaciones confirmadas al contenido base (pasar a `fallas.js` con la marca del autor).
- Borrar usuarios, exportar actividad a CSV, búsqueda en el panel.

## Pendientes de contenido
- Videos de entrenamiento (entrenador Kasalis): Diego los sube a Google Drive; hacer GIFs por sección del desglose en `data/debug.js`.
- Validar si el manual que mande Diego es el mismo Rev 022.
- Fotos que faltan: Parameters/LensPlaceZ, config Moose con `#`, switch MIU + icono warmstart, Index station + Open camera, alineación manual/ZPlace, parámetros prefocus, modo Engineer, mantenimiento de dispensado, UVCureTime, place X/Y/Z, teach Z, purga, ARC, enfoque VIS.
- Notas de Téc. M. de más fallas (242, 606 más allá de comunicación).
- Dudas abiertas: ZPlace (¿cuánto más arriba?), orden MIU vs módulo de pogos, nombres exactos MTFExpected*, frecuencia del mantenimiento de dispensado, ajuste de VIS de la junta de entrenamiento.

## Inventario de spare (`/inventario/`)
- App dentro de JD Fallas (mismo login y usuarios). Front: `public/inventario/index.html` + `app.js`. Servidor: `netlify/lib/inv.mts`, colgado de `api.mts` (`/api/inv/*`).
- Blobs `inventario`: `doc` = {seq, items} (un documento, escritura con etag + reintentos), `config` = categorías, líneas, gavetas {id, n, tipo piso|reja|maquina}, `m/<YYYY-MM>/<t>` = movimientos. Sin carga de Excel: el inventario empieza **en 0** (decisión de Diego, dic-2026; el Excel viejo se descartó porque confundía).
- Material: No. de parte (único; vacío → `AUT-00001…`), descripción, cantidad, mínimo, categoría, línea(s) (varias), marca, equipo, gaveta, lugar dentro, foto. **Sin área, sin SN y sin notas** (se quitaron a pedido de Diego).
- Gavetas dibujadas (no interactivas, solo para reconocerlas): **Gaveta Piso** (gris alta, 2 puertas), **Gaveta de reja** (3 niveles con cajas), **Kasalis Scorpion** (máquina). Se elige una u otra al agregar.
- Foto por material (cámara o galería), comprimida en el celular a 1024 px JPEG 70 % y subida a `/api/foto`.
- Búsqueda: texto, **escáner** de código de barras/QR (`shared/escaner.js`: lector nativo si existe, si no ZXing en `public/vendor/`, MIT) y **por foto** (eliges gaveta → mosaico de fotos → tocas y abre el detalle). El escáner también sirve al retirar / dar entrada y para capturar el No. de parte.
- Permisos: retirar = cualquiera; agregar / entrada / editar / lote = técnico o más; eliminar y configuración = admin con contraseña confirmada.
- Pruebas locales: `env -u NODE_OPTIONS INV_SIN_ETAG=1 ADMIN_NUM=9999 npx netlify-cli dev --offline` (el simulador local de Blobs no respeta `onlyIfMatch`; la puerta edge no carga por el certificado del proxy, la API sí).

## Pines de edición (Kasalis) y escáner
- Pines solo en las **tarjetas** de fallas y de instrucciones (no en guías ni en encabezados): cámara = falta foto, círculo con "i" = info pendiente. Los marca solo el admin con contraseña (`POST /api/fotofalta` con `tipo: "foto" | "info"`; listas en Blobs `config` → `fotoFalta` / `infoFalla`). Helper: `public/shared/pines.js`. Switch "Mostrar pines de edición" arriba del inicio de Kasalis (admin): apagado → solo se ven los activos, sin tocarlos.
- Escáner (`public/shared/escaner.js`): lector nativo (BarcodeDetector) si existe; si no, zxing-cpp en WASM (`public/vendor/zxing-wasm-reader.js` + `zxing_reader.wasm`, Apache 2.0). Lee DataMatrix punteado (el ZXing en JS no lo leía). Los cuadros se amplían ×2 y se pasan a gris con contraste antes de leer.
- Inventario: foto **general** de gaveta (una por gaveta; la nueva reemplaza a la anterior, `general: true` en `gfotos`) y fotos por sección.
- Contraseña del panel: se cambia en Cuenta → "Contraseña del panel" y en el encabezado de `/admin/` ("Cambiar contraseña"); ambos llaman `POST /api/cambiar-pin`.

## Créditos de Netlify (plan gratis: 300 al mes, si se acaban el sitio se pausa)
- Cada deploy a producción = **15 créditos** → juntar cambios y publicar una sola vez; probar antes con `netlify dev`.
- Ancho de banda 20 créditos/GB · cómputo 10 créditos/GB-hora · 2 créditos por cada 10,000 peticiones · formularios gratis.

## MRB · registro de scrap (`/mrb/`)
- Un solo tablero: 1) agregar scrap (hoja; se despliega paso a paso), 2) gráficas históricas (KPIs, por día y turno, por semana, dinero), 3) pivote, 4) registros, 5) cómo funciona. Selector de vista: **Scrap validado** · **Análisis de falla · SFR** · **Combinado EOL → scrap** (por línea: falladas por EOL vs mandadas a scrap y el % = scrap / EOL).
- Flujo: línea (Moose, Scorpion, ELK, Gecko, Otro) → si Scorpion: modelo 76 / 95 / 131 / 133.4 → falla → si SFR: Scorpion = enfoque NF (Mid Value) o FF / IF + target; Moose = RGB o NRG → BF → target. Etiqueta: "Scorpion - 95 - SFR - FF - TR", "Moose - RGB - BF - BR".
- **Midpointing no se registra** (aviso: mal centrado, no Active Alignment); el servidor también lo rechaza.
- Piezas: antes de escanear se marcan con checkbox cuáles se usan (lente, lens adapter, sensor, otra). Por defecto en SFR: lente y lens adapter (el sensor se desarma y se reutiliza); en otras fallas: lente, lens adapter y sensor. Escaneo con cámara en ventanita (QR, DataMatrix, barras). **En ELK lente y lens adapter no tienen código**: se capturan solo por cantidad (`sinCod`). Falla **Otro** pide el texto (`fallaTexto`, etiqueta "Otro: …"). Foto de papeleta obligatoria: cámara dentro de la hoja (medio tamaño, `getUserMedia`; si no hay cámara, galería), comprimida en el celular (`shared/comprimir.js`).
- Dinero: precio por pieza en `PRECIO` (lente $8.70, lens adapter $1.30, tomados de la tabla de Diego). Blobs `mrb`: `r/<YYYY-MM>/<t>`. Turnos: 420 L–J día · 421 L–J noche · 422 V–D día y noche.
- **No se borra: se edita.** Editar (`POST /api/mrb/editar`): el autor en las primeras 24 h o el admin; conserva fecha, turno y quién lo registró; la papeleta cambia solo si se toma una nueva. Se guarda `editado` con quién y cuándo.

## Mantenimientos (`/mantenimiento/`)
- Front: `public/mantenimiento/index.html` + `app.js` (lista de estaciones `EST`, familias `FAM` y su orden `ORDEN_FAM`). Icono del inicio en morado (`#7A4BD8`). Servidor: `netlify/lib/mant.mts` (`/api/mant/*`, lista `ESTACIONES` con los mismos ids). Blobs `mant`: `est/<id>` = {checklist:{bloques, act, por}, ultimo, etiqueta, backup}; `h/<id>/<t>` = historial (mant, backup, checklist).
- 24 estaciones, agrupadas por familia en este orden: **Kasalis** (coral), **Gecko** (morado), luego Scorpion (azul), Moose/Scorpion, Moose (naranja), ELK (verde azulado) e Infurrow (gris). Las dos de "Dispensing and alignment" son **Kasalis Scorpion** y **Kasalis ELK** (ids `dispensing-alignment-1` / `-2`).
- Cada estación es un **flujo paso a paso** (como la resolución de fallas): un paso a la vez, "✓ Hecho" avanza al siguiente, con Anterior/Siguiente y puntos para saltar. Cada paso lleva sus notas, fotos y **videos** debajo. "Terminar mantenimiento" (si faltan pasos pide el motivo) → solo registra el último mantenimiento = hoy; **no cambia la etiqueta** (la etiqueta física es fija, una vez al mes, y se pone aparte). "Registrar backup" abre una hoja con **fecha** (hoy o una pasada, no futura). La **fecha de la etiqueta** se pone tocando su recuadro (`POST /api/mant/etiqueta/<id>`, 23:59 de ese día); historial.
- **Videos:** se graban de nuevo en el celular a 480 px ~500 kbps (máx. 20 s, en tiempo real) con `shared/video.js` y se muestran con autoplay + muted + loop (sin botón de play). Se eligió esto y no GIF: un GIF del mismo clip pesa mucho más y el límite de subida es de 4 MB.
- Rojo: mantenimiento de hace más de 3 semanas · etiqueta a 7 días o menos de vencer · backup de hace más de 4 meses (o sin registro).
- Editor del checklist: **+** entre cada bloque (arriba, abajo y entre medio) abre Texto · Foto · Video · Galería justo en ese lugar; la barra de abajo agrega al final. Cada foto tiene **✎ Señalar** (flechas y círculos con el dedo, color rojo/amarillo/blanco, deshacer; se guarda la foto ya marcada), **Cambiar foto**, pie de foto, ↑ ↓ y borrar. Técnico o más (constante `EDITA` en `netlify/lib/mant.mts`; sin revisión). Notas con foto o video al final del mantenimiento: cualquiera con cuenta. Ver, marcar, terminar y backup: cualquiera con cuenta.

## Contadores de puntas e interposers (en `/inventario/`)
- Arriba de la búsqueda, dos tarjetas de buenos / malos: **Puntas Gecko** (Torx T5 Bot/Led, T8 Led, T9 Moinsture, T20 Final; solo se cuentan **buenas**, sin malas; un solo icono de la punta, sin cuadro de fondo) y **Interposers** (ELK, Scorpion, Moose, Gecko). Blobs `inventario` → `puntas` y `interposers` = `{tipo: {b, m}}`. Endpoint `POST /api/inv/contador` con `grupo`, `tipo`, `delta`/`campo` o `mover: "b2m"`; técnico o más; cada cambio queda en el historial (tipo `contador`). Iconos en `public/inventario/img/` con fondo transparente (Moose y Scorpion usan el mismo); sin cuadro de fondo.

## Rediseño corporativo, modo Test y Inicio (dic-2026)
- **Modo de diseño** (Cuenta → "Modo de diseño"): `Test` (por defecto) o `Normal`. **Lo cambia solo el administrador con su contraseña** (sesión `adm`): se guarda en Blobs `config` → `diseno` = {modo} (`POST /api/diseno`) y lo devuelve `/api/yo` como `diseno`. `shared/theme.js` aplica una copia en `localStorage` `jd_modo` (sin valor = Test) y se sincroniza con el servidor en cada carga (recarga una vez si cambió). Test: barra superior gris claro (`--jb:#E6E9ED`) en claro y gris oscuro (`#1c1c1c`) en oscuro, logo blanco (en claro se invierte a oscuro), menú flotante de vidrio abajo, apps con vidrio y sombra de color solo debajo del cuadro del icono, radios más chicos. En oscuro, Test va en grises neutros. `shared/app.js` arma la barra (`barraTest`); el logo va embebido en base64.
- **Escritorio:** `shared/ui.css` tiene un bloque compacto para ≥900 px (texto 13 px, tarjetas más chicas).
- **Inicio** (`public/index.html`): 3 columnas en ≥1000 px: apps + líneas + consulta (izq.), Inventario (puntas, interposers), MRB (3 meses y semana), tendencia de fallas (centro); Mantenimientos (etiquetas por vencer) y últimas aportaciones (der.). Cada widget carga por su cuenta y muestra error si falla.
- **Mantenimientos:** la lista de estaciones vive en `public/shared/estaciones.js` (la importan Inicio y `mantenimiento/app.js`).
- **Inventario:** configuración solo para **ingeniero o más** (sin contraseña de admin), como vista (botón ⚙ arriba junto al de tema). Búsqueda por foto a un lado del escáner.
- **MRB:** tablero de una sola pantalla (KPIs, pareto, tendencias, mapa de targets, dinero, Excel, Actualizar); "＋ Agregar scrap" abre el formulario en hoja; "¿Cómo funciona?" solo al pulsar el botón. Líneas: Moose, Scorpion, ELK, Gecko, Infurrow, Badger. Cantidad por tipo de pieza y escaneo una por una; Enter pasa al siguiente campo.
- Service worker: `CACHE = 'jdf-v21'`.
- Escáner (`shared/escaner.js`): QR y DataMatrix (y barras) con el lector nativo cuando existe y con ZXing si no (iPhone). Cámara 1080p, enfoque continuo y zoom 1×–4× (óptico si la cámara lo trae; si no, digital sobre el centro del cuadro).
- MRB: selector de vista arriba: **Scrap validado** (tablero de siempre) o **Análisis de falla · SFR** (solo fallas SFR por máquina y tendencias; no es scrap). Pendiente: integrar el Compilado EOL/Kasalis como fuente de la vista de análisis.
- Vista previa sin deploy: harness local en la carpeta de trabajo de Claude (sirve `public/` desde disco y simula `/api`); no requiere netlify dev.

## Iteración dic-2026 (inventario, MRB, mantenimiento, inicio)
- **Versión en la esquina:** `VERSION` en `public/shared/app.js` (clase `.jver`). Subirla junto con `CACHE` de `sw.js` (hoy `v36` / `jdf-v36`).
- **Inventario:** operadores pueden dar de alta material (`alta` sin gate de técnico) y agregar fotos (`editar` solo con `fotos`); editar datos, lotes y configuración siguen en técnico / ingeniero. Varias fotos por material: campo `fotos` (lista; `foto` = la primera). Galería en el detalle y formulario con varias fotos. Búsqueda tolerante a una letra de error (`tokOk` / `lev`). Puntas e interposers salen en la búsqueda y abren su menú de conteo. Contadores en orden OK-RP-NG. Botones de acción sólidos; Agregar / Retirar / Entrada en fila. `/inventario/?q=…` abre la búsqueda ya escrita.
- **MRB:** enfoque Scorpion = NF, FF o Mid Value (IF quitado). NF y Mid Value fijan target Mid Value; la etiqueta de Mid Value es "Scorpion - 95 - SFR - Mid Value". Sin código: ELK lente y lens adapter; Scorpion y Gecko solo lens adapter (`SIN_COD` en servidor y cliente). "Otra pieza" puede repetirse y el tipo es texto libre (hasta 40 letras). La hora de la foto de la papeleta se guarda en `papeletaT` (la manda el celular al capturarla). Toque en un número de serie lo copia. El visor de la papeleta cabe en pantalla y tiene pellizco y arrastre.
- **Mantenimiento:** los videos se numeran en el orden del flujo (`vn`, badge arriba a la izquierda). "▶ Ver los videos en orden" reproduce uno tras otro; al acabar, "↻ Volver a reproducir" los deja en bucle. Se pueden pegar fotos y videos del portapapeles en el editor.
- **Inicio:** buscador en vivo que también busca en el inventario (y puntas / interposers); widget "Últimos movimientos" en la columna de inventario.
- **Pendiente (no hecho en esta iteración):** mover flechas y círculos ya puestos en la anotación; editar y borrar entradas del historial (solo Diego); mejora de escaneo en MRB (falta el archivo de referencia); velocidad general de búsqueda y menús.

## Cajas, búsqueda en vivo y menú más rápido (dic-2026, v37)
- **Cajas dentro de las gavetas** (`/inventario/`): blob `cajas` = [{id, gaveta, nombre, diseno, color, x, y, w, h}] (x/y/w/h en % de la gaveta). Diseños: `carton`, `toolbox`, `separador`, `gris`, `grande`, `personal` (color libre), `area` (zona punteada). Solo el **admin** (con contraseña) las crea, mueve y borra: `POST /api/inv/cajas` con `op: guardar | mover | borrar`. Borrar una caja deja sin caja a sus materiales. `estado` devuelve `cajas` y `permisos.cajas`.
- **Gaveta de piso** se dibuja abierta con 5 secciones (la de abajo es la más grande); las cajas se acomodan arrastrándolas en el editor de Configuración. Reja y máquina solo muestran la lista de cajas.
- **Material:** campo `caja` (id). Al elegir la gaveta en el formulario aparecen sus cajas para escoger; "Sin caja / a granel" es opcional. Si cambia la gaveta y no se elige caja, la caja se quita.
- **Inicio:** la búsqueda en vivo muestra fallas de Kasalis (`/buscador-kasalis/#f/<id>`), fallas de línea (`/fallas-linea/#f/<id>`), inventario y contadores, sin Enter. Las fallas se cargan al enfocar el buscador.
- **Menú flotante:** al tocar un botón se precarga la sección; el service worker muestra la página guardada al instante y la actualiza por detrás (la siguiente visita sale actualizada).
- **Pendiente:** sección "Equipos John Deere" en Consulta y administración (falta la tabla de equipos).
